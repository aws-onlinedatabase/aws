import { dropBadSolar, pickGauge } from '../shared/analysis.ts';
import { compareFacts, VARS, type VarId } from '../shared/compare.ts';
import { oddNumbers, PAID, SERVICE_NAME, SERVICES, tidy, type AiAnswer, type AiSettings, type Draft, type Service, type Written } from '../shared/ai.ts';
import { AI_PARTS, STYLES, type Style } from '../shared/report-facts.ts';
import type { Note } from './audit.ts';
import { daily } from './db.ts';
import type { Env, PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { hintOf, seal, unseal } from './secrets.ts';

/** Free limit of one day for the whole Cloudflare account, and what each model costs per million tokens, read and written. */
const FREE_NEURONS = 10_000, CF: [id: string, name: string, tin: number, tout: number][] = [
  ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', 'Llama 3.3 70B, best writing', 26668, 204805],
  ['@cf/mistralai/mistral-small-3.1-24b-instruct', 'Mistral Small 3.1, uses less', 31876, 50488],
  ['@cf/aisingapore/gemma-sea-lion-v4-27b-it', 'SEA-LION v4, made for Southeast Asia', 31876, 50488],
];
type Model = [id: string, name: string];
interface Saved { order?: Service[]; auto?: boolean; model?: Partial<Record<Service, string>>; models?: Partial<Record<Service, Model[]>> }
const read = async (env: Env) => { const r = (await env.DB.prepare("SELECT key, value FROM site_settings WHERE key IN ('ai','ai_key_gm','ai_key_cl','ai_key_oa')").all<{ key: string; value: string }>()).results, of = (k: string) => r.find((x) => x.key === k)?.value; return { s: JSON.parse(of('ai') ?? '{}') as Saved, key: (p: Service) => of(`ai_key_${p}`) }; };
const put = (env: Env, k: string, v: string) => env.DB.prepare('INSERT INTO site_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(k, v).run();
const orderOf = (s: Saved) => [...new Set([...(s.order ?? []), ...SERVICES])].filter((p) => SERVICES.includes(p));
const modelsOf = (s: Saved, p: Service): Model[] => (p === 'cf' ? CF.map(([a, b]) => [a, b]) : s.models?.[p] ?? []);
const modelOf = (s: Saved, p: Service) => { const all = modelsOf(s, p), m = s.model?.[p]; return all.some(([id]) => id === m) ? m! : all[0]?.[0] ?? ''; };
const today = () => new Date().toISOString().slice(0, 10);
const hasCf = (env: Env) => !!(env.AI || env.AI_TEST_URL);

/** A failure in plain words. `next` is true when another service may do better. */
class Fail extends Error {}
interface Out { text: string; tin: number; tout: number }
async function ask(env: Env, p: Service, url: string, headers: Record<string, string>, body?: unknown): Promise<any> {
  let r: Response;
  try { r = await fetch(env.AI_TEST_URL ? env.AI_TEST_URL + new URL(url).pathname : url, { method: body ? 'POST' : 'GET', headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(75_000) }); }
  catch (e) { throw new Fail(/timeout|abort/i.test(String(e)) ? `${SERVICE_NAME[p]} took too long.` : `${SERVICE_NAME[p]} could not be reached.`); }
  const j = await r.json<any>().catch(() => null);
  if (r.ok && j) return j;
  const m = String(j?.error?.message ?? '').slice(0, 160), s = r.status, n = SERVICE_NAME[p];
  if (s === 401 || s === 403 || /api key/i.test(m)) throw new Fail(`${n} did not accept the key. Check it in Settings, AI Assistant.`);
  if (s === 402 || /quota|credit|billing/i.test(m)) throw new Fail(p === 'gm' ? `${n} reached its free limit for now.` : `The ${n} account has no credit left, or reached its spending limit.`);
  if (s === 429) throw new Fail(`${n} reached its limit for now.`);
  if (s === 404) throw new Fail(`${n} no longer has this model. Choose another one in Settings, AI Assistant.`);
  throw new Fail(s >= 500 ? `${n} is busy right now.` : `${n} answered: ${m || `HTTP ${s}`}`);
}
const claude = (key: string) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' });
/** One request to one service. Some models think before they write and count that as writing, so the paid ones get room. */
async function run(env: Env, p: Service, model: string, key: string, system: string, user: string, max: number): Promise<Out> {
  if (p === 'cf') {
    const body = { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: max, temperature: 0.3 }; let r: any;
    try { r = env.AI_TEST_URL ? (await ask(env, p, `https://x/cf/${model}`, {}, body)) : await env.AI!.run(model as any, body as any); }
    catch (e) {
      if (e instanceof Fail) throw e;
      const m = String((e as Error).message ?? e);
      console.error('ai', m.slice(0, 300));
      throw new Fail(/3036|neuron|daily free/i.test(m) ? 'Cloudflare AI reached its free limit of today. It starts again at 8:00 AM, Philippine time.' : /5028|5007|3042|deprecat|no such model/i.test(m) ? 'Cloudflare no longer has this model. Choose another one in Settings, AI Assistant.' : /5035|paid plan/i.test(m) ? 'This Cloudflare model needs a paid plan. Choose another one in Settings, AI Assistant.' : 'Cloudflare AI is busy right now.');
    }
    return { text: r?.response ?? r?.choices?.[0]?.message?.content ?? '', tin: r?.usage?.prompt_tokens ?? 0, tout: r?.usage?.completion_tokens ?? 0 };
  }
  if (p === 'gm') {
    const r = await ask(env, p, `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': key }, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.3, maxOutputTokens: Math.max(max, 8192) } });
    return { text: (r.candidates?.[0]?.content?.parts ?? []).filter((x: any) => !x.thought).map((x: any) => x.text ?? '').join(''), tin: r.usageMetadata?.promptTokenCount ?? 0, tout: (r.usageMetadata?.candidatesTokenCount ?? 0) + (r.usageMetadata?.thoughtsTokenCount ?? 0) };
  }
  if (p === 'cl') {
    const r = await ask(env, p, 'https://api.anthropic.com/v1/messages', claude(key), { model, max_tokens: Math.max(max, 8000), system, messages: [{ role: 'user', content: user }] });
    if (r.stop_reason === 'refusal') throw new Fail('Anthropic Claude declined to write this text.');
    return { text: (r.content ?? []).filter((x: any) => x.type === 'text').map((x: any) => x.text).join(''), tin: r.usage?.input_tokens ?? 0, tout: r.usage?.output_tokens ?? 0 };
  }
  const r = await ask(env, p, 'https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${key}` }, { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_completion_tokens: Math.max(max, 8000) });
  return { text: r.choices?.[0]?.message?.content ?? '', tin: r.usage?.prompt_tokens ?? 0, tout: r.usage?.completion_tokens ?? 0 };
}
/** The writing models a key may use, the suggested one first. Asking for them also shows that the key works. */
async function list(env: Env, p: Service, key: string): Promise<Model[]> {
  const first = (m: Model[], best: RegExp): Model[] => { const i = m.findIndex(([id]) => best.test(id)); if (i > 0) m.unshift(...m.splice(i, 1)); return m.slice(0, 30); };
  if (p === 'gm') return first(((await ask(env, p, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { 'x-goog-api-key': key })).models ?? []).filter((m: any) => m.supportedGenerationMethods?.includes('generateContent') && /gemini/.test(m.name) && !/image|tts|live|audio|embed|robot|computer|exp/i.test(m.name)).map((m: any) => [m.name.replace('models/', ''), m.displayName ?? m.name]), /^gemini-flash-latest$/);
  if (p === 'cl') return first(((await ask(env, p, 'https://api.anthropic.com/v1/models?limit=100', claude(key))).data ?? []).map((m: any) => [m.id, m.display_name ?? m.id]), /sonnet/);
  return first(((await ask(env, p, 'https://api.openai.com/v1/models', { Authorization: `Bearer ${key}` })).data ?? []).filter((m: any) => /^gpt-/.test(m.id) && !/audio|image|realtime|transcribe|tts|search|instruct|codex|\d{4}-\d{2}-\d{2}/.test(m.id)).sort((a: any, b: any) => (b.created ?? 0) - (a.created ?? 0)).map((m: any) => [m.id, m.id]), /-mini$/);
}
const count = (env: Env, p: Service, ok: boolean, o?: Out, model?: string) => { const c = p === 'cf' ? CF.find(([id]) => id === model) : undefined, used = c && o ? (o.tin * c[2] + o.tout * c[3]) / 1e6 : 0;
  return env.DB.prepare('INSERT INTO ai_usage VALUES (?,?,?,?,?,?,?) ON CONFLICT (day, service) DO UPDATE SET n=n+excluded.n, fails=fails+excluded.fails, tin=tin+excluded.tin, tout=tout+excluded.tout, neurons=neurons+excluded.neurons').bind(today(), p, ok ? 1 : 0, ok ? 0 : 1, o?.tin ?? 0, o?.tout ?? 0, used).run().catch((e) => console.error('ai usage', String(e))); };
async function once(env: Env, s: Saved, p: Service, sealed: string | undefined, system: string, user: string, max: number) {
  const model = modelOf(s, p);
  try {
    if (!model) throw new Fail(`Choose a model for ${SERVICE_NAME[p]} in Settings, AI Assistant.`);
    const o = await run(env, p, model, sealed ? await unseal(env, `ai:${p}`, sealed) : '', system, user, max), text = tidy(String(o.text ?? ''));
    await count(env, p, !!text, o, model);
    if (!text) throw new Fail(`${SERVICE_NAME[p]} gave an empty answer.`);
    return text;
  } catch (e) { if (e instanceof Fail && !/empty answer/.test(e.message)) await count(env, p, false); throw e; }
}
/** The services in the chosen order. The next one is used when one fails; a paid one only after a person agrees, unless it was put first. */
export async function write(env: Env, system: string, user: string, max: number, agreed?: unknown): Promise<{ text: string; service: Service } | { ask: Service; why: string }> {
  const { s, key } = await read(env), ready = orderOf(s).filter((p) => (p === 'cf' ? hasCf(env) : key(p)));
  if (!ready.length) throw new Bad('No AI service is set up yet. An administrator can do this in Settings, AI Assistant.');
  const from = Math.max(0, ready.findIndex((p) => p === agreed)); let why = '';
  for (const [i, p] of ready.entries()) {
    if (i < from) continue;
    if (i > from && PAID.includes(p)) return { ask: p, why };
    try { return { text: await once(env, s, p, key(p), system, user, max), service: p }; }
    catch (e) { if (!(e instanceof Fail || e instanceof Bad)) throw e; why = why ? `${why} ${e.message}` : e.message; if (s.auto === false) break; }
  }
  throw new Bad(`${why} Try again later.`, 503);
}

/** /api/ai-settings : administrators only. A key is never sent back. */
export async function aiSettings(req: Request, env: Env, id: string | undefined, note: Note): Promise<unknown> {
  const { s, key } = await read(env), m = req.method;
  if (m === 'GET') {
    const u = (await env.DB.prepare('SELECT service, n, fails, neurons FROM ai_usage WHERE day=?').bind(today()).all<{ service: string; n: number; fails: number; neurons: number }>()).results;
    return { auto: s.auto !== false, services: orderOf(s).map((p) => { const x = u.find((q) => q.service === p), k = key(p); return { id: p, ready: p === 'cf' ? hasCf(env) : !!k, hint: k ? hintOf(k) : null, model: modelOf(s, p), models: modelsOf(s, p), n: x?.n ?? 0, fails: x?.fails ?? 0, share: p === 'cf' ? Math.min(1, (x?.neurons ?? 0) / FREE_NEURONS) : null }; }) } satisfies AiSettings;
  }
  const b = await req.json<{ service?: Service; key?: unknown; model?: unknown; order?: unknown; auto?: unknown }>().catch(() => ({}) as any), p = b.service as Service;
  if ('service' in b && !SERVICES.includes(p)) throw new Bad('Unknown AI service.');
  if (m === 'POST' && id === 'test') {
    const t = Date.now();
    try { await once(env, s, p, key(p), 'Answer with one short sentence.', 'Say that the weather station is connected.', 60); } catch (e) { throw e instanceof Fail ? new Bad(e.message) : e; }
    return { ms: Date.now() - t };
  }
  if (m !== 'PUT') return undefined;
  if ('order' in b) { if (!Array.isArray(b.order) || b.order.length !== SERVICES.length || !SERVICES.every((x) => b.order.includes(x))) throw new Bad('The order is not valid.'); s.order = b.order; }
  if (typeof b.auto === 'boolean') s.auto = b.auto;
  if ('model' in b) { if (!modelsOf(s, p).some(([x]) => x === b.model)) throw new Bad('Choose one of the listed models.'); s.model = { ...s.model, [p]: b.model as string }; }
  if ('key' in b) {
    if (p === 'cf') throw new Bad('Cloudflare AI needs no key.');
    if (!b.key) { await env.DB.prepare('DELETE FROM site_settings WHERE key=?').bind(`ai_key_${p}`).run(); delete s.models?.[p]; delete s.model?.[p]; note.detail = `removed the ${SERVICE_NAME[p]} key`; }
    else {
      const k = String(b.key).trim();
      if (!/^[\x21-\x7e]{16,300}$/.test(k)) throw new Bad('This does not look like an API key. Copy it again, without spaces.');
      let got: Model[]; try { got = await list(env, p, k); } catch (e) { throw e instanceof Fail ? new Bad(e.message.replace(' Check it in Settings, AI Assistant.', ' Copy it again.')) : e; }
      if (!got.length) throw new Bad(`${SERVICE_NAME[p]} accepted the key, but it has no model that can write text.`);
      s.models = { ...s.models, [p]: got }; await put(env, `ai_key_${p}`, await seal(env, `ai:${p}`, k)); note.detail = `saved the ${SERVICE_NAME[p]} key`;
    }
  }
  await put(env, 'ai', JSON.stringify(s)); note.action = 'settings'; note.detail ??= 'AI Assistant';
  return { ok: true };
}

export const mark = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
export const aiReady = async (env: Env) => { if (hasCf(env)) return true; const { key } = await read(env); return SERVICES.some((p) => key(p)); };
interface Kept { facts: string; body: string; service: Service; made_by: string | null; made_at: number }
export const keptText = (env: PaEnv, st: string, period: string, section: string) => env.DB.prepare('SELECT facts, body, service, made_by, made_at FROM ai_texts WHERE station_id=? AND period=? AND section=?').bind(st, period, section).first<Kept>();
export const written = (k: Kept, data: string): Written => ({ body: k.body, service: k.service, by: k.made_by, at: k.made_at, odd: oddNumbers(k.body, data) });

const COMPARE_RULES = `You explain weather station results to the staff of a protected area in the Philippines. They are not statisticians.
Rules:
- Use only what is in DATA. Copy every number exactly as it is written there, with its unit. Never calculate a new number.
- Give a cause only when it is in KNOWN REASONS. Never say that this data proves a cause.
- Do not repeat the finding. Explain what it means, what the other numbers in DATA add to it, and what the unusual days suggest.
- If the relationship is weak, unclear or based on few days, say so plainly.
- Simple English and short sentences. Two short paragraphs, at most 110 words in total. No headings, no lists, no markdown.`;
const REPORT_RULES = `You write one part of the quarterly weather station report of a protected area of the DENR, Philippines.
Rules:
- Use only what is in DATA. Copy every number and date exactly as it is written there. Never calculate a new number.
- Never invent places, people, species, damage, events or causes. Give a reason only when DATA has it under SEASON or KNOWN REASONS.
- Say "the station" and "the protected area". Do not make up names.
- When data are missing or a sensor failed, say so where it matters.
- No headings, no title, no lists with bullets, no markdown. Write only the text of the part.`;
const PERIOD = /^\d{4}(-Q[1-4]|-\d{2}-\d{2}_\d{4}-\d{2}-\d{2})?$/;
/** /api/ai/report : drafts of the report parts. GET lists them, POST writes one, PUT saves a change, or removes it when empty. */
async function reportRoute(req: Request, env: PaEnv, central: Env, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  const db = env.DB, m = req.method;
  if (m === 'GET') return { ready: await aiReady(central), drafts: (await db.prepare("SELECT substr(section, 8) section, body, service, made_by, made_at, approved_by, approved_at FROM ai_texts WHERE station_id=? AND period=? AND section LIKE 'report %'").bind(q.get('station'), q.get('period')).all<Draft>()).results };
  const b = await req.json<Record<string, any>>(), at = [String(b.station ?? ''), String(b.period ?? ''), `report ${b.section}`] as const;
  if (!Object.hasOwn(AI_PARTS, String(b.section)) || !PERIOD.test(at[1]) || !(await db.prepare('SELECT 1 FROM stations WHERE id=?').bind(at[0]).first())) throw new Bad('This part of the report cannot be drafted.');
  if (m === 'PUT') {
    if (typeof b.body !== 'string' || b.body.length > 20_000) throw new Bad('The text is too long.');
    await (b.body.trim() ? db.prepare('UPDATE ai_texts SET body=? WHERE station_id=? AND period=? AND section=? AND approved_at IS NULL').bind(b.body, ...at) : db.prepare('DELETE FROM ai_texts WHERE station_id=? AND period=? AND section=? AND approved_at IS NULL').bind(...at)).run();
    return { ok: true };
  }
  if (m !== 'POST') return undefined;
  const data = b.data, style = STYLES[b.style as Style] ?? STYLES.formal, more = typeof b.more === 'string' ? b.more.trim().slice(0, 600) : '';
  if (typeof data !== 'string' || data.length < 50 || data.length > 15_000) throw new Bad('There is not enough data to write from.');
  const got = await write(central, `${REPORT_RULES}\n- Style: ${style[1]}\n\nYour task: ${AI_PARTS[b.section]}${more ? `\n\nThe person who asks adds this. Follow it unless it breaks a rule above: ${more}` : ''}`, data, 700, b.agreed);
  if ('ask' in got) return got;
  const now = Math.floor(Date.now() / 1000);
  await db.prepare('INSERT INTO ai_texts (station_id, period, section, facts, body, service, made_by, made_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET facts=excluded.facts, body=excluded.body, service=excluded.service, made_by=excluded.made_by, made_at=excluded.made_at, approved_by=NULL, approved_at=NULL').bind(...at, await mark(data), got.text, got.service, by, now).run();
  Object.assign(note, { action: 'ai', record: `${at[0]} ${at[1]}`, detail: `Report, ${b.section}, ${SERVICE_NAME[got.service]}` });
  return { ready: true, text: { body: got.text, service: got.service, by, at: now, odd: oddNumbers(got.text, data) } } satisfies AiAnswer;
}
/** /api/ai/compare : more about two measurements. The numbers are worked out here, so nobody can send others. */
export async function aiRoute(req: Request, env: PaEnv, central: Env, what: string | undefined, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  if (what === 'report') return reportRoute(req, env, central, q, by, note);
  if (what !== 'compare') return undefined;
  const b: Record<string, any> = req.method === 'GET' ? Object.fromEntries(q) : await req.json(), day = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), id = String(b.station ?? '');
  if (!day(b.from) || !day(b.to) || b.x === b.y || ![b.x, b.y].every((v) => VARS.some((k) => k.id === v))) throw new Bad('Choose two measurements and a period.');
  // The same answer for both orders of the two.
  const pair = [b.x, b.y].sort() as [VarId, VarId], period = `${b.from}_${b.to}`, section = `compare ${pair.join(' ')}`, old = await keptText(env, id, period, section);
  if (req.method === 'GET' && !old) return { ready: await aiReady(central), text: null };
  const d = dropBadSolar(await daily(env.DB, id, b.from, b.to)), data = compareFacts(d, pair[0], pair[1], pickGauge(d));
  if (!data) throw new Bad('There is not enough data to explain.');
  const facts = await mark(data), fresh = old?.facts === facts ? old : null;
  if (req.method === 'GET') return { ready: await aiReady(central), text: fresh && written(fresh, data) };
  if (fresh && !b.again) return { ready: true, text: written(fresh, data) };
  const got = await write(central, COMPARE_RULES, data, 320, b.agreed);
  if ('ask' in got) return got;
  const k: Kept = { facts, body: got.text, service: got.service, made_by: by, made_at: Math.floor(Date.now() / 1000) };
  await env.DB.prepare('INSERT INTO ai_texts (station_id, period, section, facts, body, service, made_by, made_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET facts=excluded.facts, body=excluded.body, service=excluded.service, made_by=excluded.made_by, made_at=excluded.made_at').bind(id, period, section, k.facts, k.body, k.service, k.made_by, k.made_at).run();
  Object.assign(note, { action: 'ai', record: id, detail: `${pair.map((v) => VARS.find((x) => x.id === v)!.name).join(' and ')}, ${SERVICE_NAME[got.service]}` });
  return { ready: true, text: written(k, data) };
}
