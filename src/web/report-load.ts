import { periodRange, type Daily } from '../shared/analysis.ts';
import type { Draft } from '../shared/ai.ts';
import { api, type Row } from './api.ts';
import type { Care } from './care.tsx';
import type { Input } from './content.ts';
export interface Loaded { period: string; input: Input; saved: Record<string, string>; ai: { ready: boolean; drafts: Draft[] } }
/** Everything a report is made of */
export async function loadReport(s: Row, stations: Row[], period: string): Promise<Loaded> {
  const r = periodRange(period), st = `station=${s.id}`, rest = stations.filter((x) => x.id !== s.id && x.ts);
  const [ai, care, all, instruments, ev, rq, own, perm, ...oth] = await Promise.all([api<Loaded['ai']>(`ai/report?${st}&period=${period}`), api<Care>(`care?${st}`), api<Daily[]>(`stations/${s.id}/daily?from=2020-01-01&to=${r.to}`), api<Row[]>(`instruments?${st}`), api<Row[]>(`events?${st}`), api<Row[]>(`data_requests?${st}`), api<Row[]>(`report-texts?${st}&period=${period}`), api<Row[]>(`report-texts?${st}&period=all`), ...rest.map((x) => api<Daily[]>(`stations/${x.id}/daily?from=${r.from}&to=${r.to}`))]);
  return { period, ai, saved: Object.fromEntries([...own, ...perm].map((t) => [t.section, t.body])), input: { station: s, period, all, daily: all.filter((d) => d.day >= r.from), instruments, events: ev.filter((e) => e.date_from <= r.to && (e.date_to || e.date_from) >= r.from), requests: rq.filter((x) => x.date >= r.from && x.date <= r.to), visits: care.visits.filter((v) => v.date >= r.from && v.date <= r.to), others: rest.map((x, i) => ({ name: x.name, daily: oth[i] })) } as Input };
}
