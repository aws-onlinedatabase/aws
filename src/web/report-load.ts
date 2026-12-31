import { periodRange, type Daily } from '../shared/analysis.ts';
import type { Draft } from '../shared/ai.ts';
import { api, type Row } from './api.ts';
import type { Input } from './content.ts';
export interface Loaded { period: string; input: Input; saved: Record<string, string>; ai: { ready: boolean; drafts: Draft[] } }
/** Everything a report is made of. `pa` names another protected area than the open one; its AI drafts are then not asked for. */
export async function loadReport(s: Row, stations: Row[], period: string, pa = ''): Promise<Loaded> {
  const r = periodRange(period), st = `station=${s.id}`, at = pa && `&pa=${pa}`, rest = stations.filter((x) => x.id !== s.id && x.ts), get = <T,>(p: string) => api<T>(p + at);
  const [ai, all, instruments, ev, rq, own, perm, ...oth] = await Promise.all([pa ? { ready: false, drafts: [] } : api<Loaded['ai']>(`ai/report?${st}&period=${period}`), get<Daily[]>(`stations/${s.id}/daily?from=2020-01-01&to=${r.to}`), get<Row[]>(`instruments?${st}`), get<Row[]>(`events?${st}`), get<Row[]>(`data_requests?${st}`), get<Row[]>(`report-texts?${st}&period=${period}`), get<Row[]>(`report-texts?${st}&period=all`), ...rest.map((x) => get<Daily[]>(`stations/${x.id}/daily?from=${r.from}&to=${r.to}`))]);
  return { period, ai, saved: Object.fromEntries([...own, ...perm].map((t) => [t.section, t.body])), input: { station: s, period, all, daily: all.filter((d) => d.day >= r.from), instruments, events: ev.filter((e) => e.date_from <= r.to && (e.date_to || e.date_from) >= r.from), requests: rq.filter((x) => x.date >= r.from && x.date <= r.to), others: rest.map((x, i) => ({ name: x.name, daily: oth[i] })) } as Input };
}
