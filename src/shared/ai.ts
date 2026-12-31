/** The AI services, first the free ones. The system works out every number; the AI only writes the words. */
export const SERVICES = ['cf', 'gm', 'cl', 'oa'] as const;
export type Service = (typeof SERVICES)[number];
export const SERVICE_NAME: Record<Service, string> = { cf: 'Cloudflare AI', gm: 'Google Gemini', cl: 'Anthropic Claude', oa: 'OpenAI' };
export const PAID: readonly Service[] = ['cl', 'oa'];
export interface AiService { id: Service; ready: boolean; /** last characters of the saved key */ hint: string | null; model: string; models: [id: string, name: string][]; /** drafts today */ n: number; fails: number; /** share of the free limit used today, only known for Cloudflare */ share: number | null }
export interface AiSettings { auto: boolean; services: AiService[] }
export interface Written { body: string; service: Service; by: string | null; at: number; /** numbers in the text that are not in the data */ odd: string[] }
/** A draft of one part of the report. It goes into the report only when a person approves it. */
export interface Draft { section: string; body: string; service: Service; made_by: string | null; made_at: number; approved_by: string | null; approved_at: number | null }
/** A text, or the question whether a paid service may be used. */
export type AiAnswer = { ready: boolean; text: Written | null } | { ask: Service; why: string };

const NUM = /\d+(?:,\d{3})*(?:\.\d+)?/g, val = (s: string) => Number(s.replace(/,/g, ''));
/** Numbers of the text that the data does not have. A number of the data that was only rounded is accepted. */
export function oddNumbers(text: string, data: string): string[] {
  const have = (data.match(NUM) ?? []).map(val);
  return [...new Set((text.match(NUM) ?? []).filter((s) => { const v = val(s), dp = (s.split('.')[1] ?? '').length; return !have.some((h) => h === v || Math.abs(h - v) <= 0.5 * 10 ** -dp + 1e-9 && !Number.isInteger(h)); }))];
}
/** The text cut at the numbers to mark. */
export function markOdd(text: string, odd: readonly string[]): { t: string; odd: boolean }[] {
  const out: { t: string; odd: boolean }[] = []; let at = 0;
  for (const m of text.matchAll(NUM)) if (odd.includes(m[0])) { if (m.index > at) out.push({ t: text.slice(at, m.index), odd: false }); out.push({ t: m[0], odd: true }); at = m.index + m[0].length; }
  if (at < text.length) out.push({ t: text.slice(at), odd: false });
  return out;
}
/** Plain paragraphs, whatever the service adds around them. */
export const tidy = (s: string) => s.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\r/g, '').replace(/^\s*(?:here(?:'s| is)|sure|certainly|okay)\b[^\n]*:\s*\n/i, '').replace(/\*\*|__|`/g, '').replace(/^#+[ \t].*\n+/gm, '').replace(/^[ \t]*[-*•][ \t]+/gm, '').replace(/\n{3,}/g, '\n\n').trim();
