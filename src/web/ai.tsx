import { useState, type ReactNode } from 'react';
import { STYLES, type Style } from '../shared/report-facts.ts';
import { markOdd, oddNumbers, PAID, SERVICE_NAME, type AiAnswer, type AiService, type AiSettings, type Draft, type Service, type Written } from '../shared/ai.ts';
import { api, may, shortDay, useApi } from './api.ts';
import { Icon } from './icons.tsx';
import { Secret, useRun } from './settings.tsx';
import { Err } from './ui.tsx';

/** The text of an AI, with the numbers that are not in the data marked. */
export const Marked = ({ w }: { w: Pick<Written, 'body' | 'odd'> }) => <>{w.body.split(/\n+/).map((p, i) => <p key={i}>{markOdd(p, w.odd).map((x, k) => (x.odd ? <mark key={k} className="odd">{x.t}</mark> : x.t))}</p>)}</>;
export const OddNote = ({ n, what }: { n: number; what: string }) => (n ? <p className="oddn"><Icon n="info" s={16} /><span>{n === 1 ? '1 number is' : `${n} numbers are`} not in the data. {what}</span></p> : null);
/** Asks for a text, and asks the person first when only a paid service is left. */
export function useWriter(path: string, body: object, done: (w: Written) => void) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [paid, setPaid] = useState<{ ask: Service; why: string } | null>(null);
  const go = async (o: { again?: boolean; agreed?: Service } = {}) => { setBusy(true); setErr(null); setPaid(null); try { const r = await api<AiAnswer>(path, 'POST', { ...body, ...o, again: o.again || !!o.agreed }); if ('ask' in r) setPaid(r); else if (r.text) done(r.text); } catch (e: any) { setErr(e.message); } setBusy(false); };
  return { busy, go, note: <><Err e={err} />{paid && <div className="note paid"><span>{paid.why} {SERVICE_NAME[paid.ask]} is ready, but it is paid.</span><button onClick={() => go({ agreed: paid.ask })}>Use {SERVICE_NAME[paid.ask]}</button></div>}</> };
}
/** Under "Why this happens" in Compare. */
export function ExplainMore({ station, from, to, x, y }: { station: string; from: string; to: string; x: string; y: string }) {
  const { data } = useApi<{ ready: boolean; text: Written | null }>(`ai/compare?station=${encodeURIComponent(station)}&from=${from}&to=${to}&x=${x}&y=${y}`), [mine, setMine] = useState<Written | null>(null), w = mine ?? data?.text, can = may('POST', 'ai') && !!data?.ready;
  const { busy, go, note } = useWriter('ai/compare', { station, from, to, x, y }, setMine);
  if (!w && !can) return null;
  return <div className="aix">{w && <div className={busy ? 'aibox busy' : 'aibox'} aria-live="polite"><h3><Icon n="ai" s={17} />AI explanation</h3><div key={w.at} className="swap"><Marked w={w} /></div><OddNote n={w.odd.length} what={`Do not use ${w.odd.length === 1 ? 'it' : 'them'}.`} />
      <div className="aif"><small>Written by {SERVICE_NAME[w.service]} from the numbers of this page, {shortDay(new Date((w.at + 28800) * 1000).toISOString().slice(0, 10))}. Check it before using it in a report.</small>{can && <button className="text" disabled={busy} onClick={() => go({ again: true })}>{busy ? 'Writing…' : 'Write again'}</button>}</div></div>}
    {!w && <button className="aib" disabled={busy} onClick={() => go()}><Icon n="ai" s={17} />{busy ? 'Writing…' : 'Explain more with AI'}</button>}{note}</div>;
}

/** Kept while moving between the parts of a report. */
let wish: { style: Style; more: string } = { style: 'formal', more: '' };
const dayOf = (at: number) => shortDay(new Date((at + 28800) * 1000).toISOString().slice(0, 10));
/** In the text window of a report part: write with AI, then check, change and approve. `children` is the normal text form. */
export function DraftBox({ station, period, section, data, ready, first, approve, changed, children }: { station: string; period: string; section: string; data: string; ready: boolean; first?: Draft; approve: (body: string) => Promise<void>; changed: () => void; children: (ai: ReactNode) => ReactNode }) {
  const at = { station, period, section }, [d, setD] = useState<Pick<Draft, 'body' | 'service'> | null>(first && !first.approved_at ? first : null), [v, setV] = useState(d?.body ?? ''), [w, setW] = useState(wish), [saved, setSaved] = useState(''), [err, setErr] = useState<string | null>(null);
  const { busy, go, note } = useWriter('ai/report', { ...at, data, ...w }, (t) => { setD({ body: t.body, service: t.service }); setV(t.body); setSaved(''); changed(); }), odd = oddNumbers(v, data);
  const set = (o: Partial<typeof wish>) => setW((wish = { ...w, ...o })), run = (f: () => Promise<void>) => { setErr(null); setSaved(''); f().catch((e) => setErr(`Not saved: ${e.message}`)); };
  const how = <details className="aihow"><summary>Change instructions</summary><div><label><span>Style</span><select value={w.style} onChange={(e) => set({ style: e.target.value as Style })}>{Object.entries(STYLES).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></label><label><span>Add your own instructions</span><textarea rows={3} maxLength={600} value={w.more} placeholder="For example: give more attention to the soil. Do not write names here." onChange={(e) => set({ more: e.target.value })} /></label></div></details>;
  if (!d) return children(<div className="aiw">{first?.approved_at ? <p className="soft">AI text, approved by {first.approved_by}, {dayOf(first.approved_at)}.</p> : null}{ready && <><button className="aib" disabled={busy} onClick={() => go()}><Icon n="ai" s={17} />{busy ? 'Writing…' : 'Write with AI'}</button>{how}</>}{note}</div>);
  return <><div className="aichip"><span><Icon n="ai" s={14} />AI draft</span><small>Not in the report until you approve it</small></div>
    <div className={busy ? 'aied busy' : 'aied'}><div aria-hidden="true">{markOdd(v, odd).map((x, i) => (x.odd ? <mark key={i} className="odd">{x.t}</mark> : x.t))}{'\n '}</div><textarea aria-label="AI draft" value={v} disabled={busy} onChange={(e) => { setV(e.target.value); setSaved(''); }} /></div>
    <OddNote n={odd.length} what={`Correct ${odd.length === 1 ? 'it or remove it' : 'them or remove them'} before you approve.`} />{ready && how}{note}<Err e={err} />{saved && <p role="status">{saved}</p>}
    <div className="row aiact">{ready && <button disabled={busy} onClick={() => (v === d.body || confirm('Write a new draft? Your changes to this one are lost.')) && go({ again: true })}><Icon n="ai" s={16} />{busy ? 'Writing…' : 'Write again'}</button>}<span><button disabled={busy || !v.trim()} onClick={() => run(async () => { await api('ai/report', 'PUT', { ...at, body: v }); setD({ ...d, body: v }); setSaved('Draft saved'); changed(); })}>Save draft</button><button className="primary" disabled={busy || !v.trim()} onClick={() => (!odd.length || confirm(`${odd.length === 1 ? '1 number is' : `${odd.length} numbers are`} not in the data: ${odd.join(', ')}. Approve anyway?`)) && run(() => approve(v))}><Icon n="check" s={16} />Approve</button></span></div>
    <div className="aiby"><span className="soft">Written by {SERVICE_NAME[d.service]}. Your name and the date are saved when you approve.</span><button className="text" disabled={busy} onClick={() => confirm('Remove this AI draft?') && run(async () => { await api('ai/report', 'PUT', { ...at, body: '' }); setD(null); changed(); })}>Remove draft</button></div></>;
}

const HELP: Record<Exclude<Service, 'cf'>, [string, string]> = {
  gm: ['Get a free key at aistudio.google.com, API keys. On the free plan, Google may use what is sent to improve its products.', 'Google Gemini API key'],
  cl: ['Get a key at console.anthropic.com, API keys. Anthropic charges for each text, so set a spending limit there.', 'Claude API key'],
  oa: ['Get a key at platform.openai.com, API keys. OpenAI charges for each text, so set a spending limit there.', 'OpenAI API key'],
};
/** Settings, AI Assistant: the services in the order they are tried. */
export function AiSet() {
  const { data, error, reload } = useApi<AiSettings>('ai-settings'), r = useRun(), [spot, setSpot] = useState(''), [open, setOpen] = useState<Service | ''>(''), [key, setKey] = useState('');
  if (!data) return <><Err e={error} />{!error && <p className="soft">Loading…</p>}</>;
  const go = (at: string, f: () => Promise<string | void>) => { setSpot(at); return r.run(f); }, put = (b: object) => api('ai-settings', 'PUT', b).then(reload), ids = data.services.map((s) => s.id), on = data.services.filter((s) => s.ready);
  const move = (i: number, by: number) => { const o = [...ids]; [o[i], o[i + by]] = [o[i + by], o[i]]; go('order', async () => { await put({ order: o }); return 'Order saved'; }); };
  const row = (s: AiService, i: number) => { const n = on.indexOf(s), paid = PAID.includes(s.id), edit = open === s.id;
    return <section className="zlog ais" key={s.id}><div className="line-r"><span><b>{SERVICE_NAME[s.id]}{(paid || n >= 0) && <em className={n >= 0 && !paid ? 'on' : ''}>{paid ? 'Paid' : n === 0 ? 'First' : 'Backup'}</em>}</b><small><i className={s.ready ? 'dot-ok' : ''} />{!s.ready ? (s.id === 'cf' ? 'Not connected yet' : 'Not set up') : s.id === 'cf' ? 'Ready. Free, no key needed.' : `Ready. Key saved, ending in ${s.hint}.`}</small></span>
        {s.ready ? <span className="mv"><button className="iconb" disabled={!i || r.busy} aria-label={`Move ${SERVICE_NAME[s.id]} up`} onClick={() => move(i, -1)}><Icon n="chev" s={17} /></button><button className="iconb" disabled={i === ids.length - 1 || r.busy} aria-label={`Move ${SERVICE_NAME[s.id]} down`} onClick={() => move(i, 1)}><Icon n="chev" s={17} /></button></span> : s.id !== 'cf' && <button onClick={() => { setOpen(edit ? '' : s.id); setKey(''); }}>{edit ? 'Cancel' : 'Set up'}</button>}</div>
      {s.ready && <div className="line-r aim"><select aria-label={`${SERVICE_NAME[s.id]}: model`} value={s.model} disabled={r.busy} onChange={(e) => { const model = e.target.value; go(s.id, async () => { await put({ service: s.id, model }); return 'Model saved'; }); }}>{s.models.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>{s.id !== 'cf' && <button onClick={() => { setOpen(edit ? '' : s.id); setKey(''); }}>{edit ? 'Cancel' : 'Change key'}</button>}<button disabled={r.busy} onClick={() => go(s.id, async () => { try { const { ms } = await api('ai-settings/test', 'POST', { service: s.id }); return `It works. Answered in ${(ms / 1000).toFixed(1)} seconds.`; } finally { reload(); } })}>Test</button></div>}
      {edit && s.id !== 'cf' && <form onSubmit={(e) => { e.preventDefault(); go(s.id, async () => { await put({ service: s.id, key }); setKey(''); setOpen(''); return 'Key saved. It works.'; }); }}><Secret label={HELP[s.id][1]} auto="off" value={key} set={setKey} hint={HELP[s.id][0]} /><div className="end">{s.ready && <button type="button" className="danger" disabled={r.busy} onClick={() => confirm(`Remove the ${SERVICE_NAME[s.id]} key?`) && go(s.id, async () => { await put({ service: s.id, key: '' }); setOpen(''); return 'Key removed'; })}>Remove key</button>}<button className="primary" disabled={r.busy || !key.trim()}>Save key</button></div></form>}
      {s.ready && (s.share != null ? <div className="aiu"><span><small>Used today, {s.n} {s.n === 1 ? 'text' : 'texts'}</small><small>{s.share > 0 && s.share < 0.01 ? 'less than 1' : Math.round(s.share * 100)}% of the free limit</small></span><div className={`meter sm${s.share >= 1 ? ' bad' : s.share >= 0.8 ? ' warn' : ''}`}><i style={{ width: `${s.share * 100}%` }} /></div></div> : s.n > 0 && <small className="aiu">Used today, {s.n} {s.n === 1 ? 'text' : 'texts'}</small>)}
      {spot === s.id && (r.busy ? <p role="status" className="soft">Working…</p> : r.note)}</section>; };
  return <><p className="soft">Writes the first draft from the numbers of this system. A person always checks it.</p>{data.services.map(row)}{spot === 'order' && !r.busy && r.note}
    <section className="zlog"><label className="line-r sw-r"><span><b>Use the backup by itself</b><small>When the first one fails or reaches its limit. It asks before using a paid one.</small></span><input className="sw" type="checkbox" checked={data.auto} disabled={r.busy} onChange={(e) => { const auto = e.target.checked; go('auto', async () => { await put({ auto }); }); }} /></label>{spot === 'auto' && !r.busy && r.note}</section>
    <ul className="airules">{['The system works out all the numbers', 'Only totals, dates and types of events are sent', 'Numbers not in your data are highlighted', 'Only approved text goes into the report'].map((t) => <li key={t}><Icon n="check" s={16} />{t}</li>)}</ul></>;
}
