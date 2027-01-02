import { useMemo } from 'react';
import { pickGauge, type Daily, type Gauge } from '../shared/analysis.ts';
import { dataFaults, DEFAULT_LIMITS, late, type Limits } from '../shared/rules.ts';
import { addDays, today, useApi, type Row } from './api.ts';
import type { IconName } from './icons.tsx';

export interface Problem { rule: string; severity: string; title: string; detail: string }
export const dayOf = (ts: number) => new Date((ts + 28800) * 1000).toISOString().slice(0, 10);
/** The newest time, battery and signal known: from the last status check, or from the saved readings. */
export const latest = (s: Row): { ts: number | null; batt: number | null; signal: number | null; limits: string } => { const l = s.live ? JSON.parse(s.live) : null, use = l && l.ts >= (s.ts ?? 0) ? l : s; return { ts: use.ts ?? null, batt: use.batt ?? null, signal: use.signal ?? null, limits: s.limits }; };
/** Is the logger sending? Only stations with the status check on can be called online, and only a recent check can call one offline. */
export const state = (s: Row): 'none' | 'manual' | 'paused' | 'online' | 'late' | 'offline' => { const { ts } = latest(s), now = Date.now() / 1000; return !ts ? 'none' : !s.auto_check ? 'manual' : s.paused ? 'paused' : now - ts < limits(s).offlineMin * 60 ? 'online' : late(s, now) ? 'late' : 'offline'; };
const limits = (s: Row): Limits => ({ ...DEFAULT_LIMITS, ...JSON.parse(s.limits || '{}') });
/** Signal and battery in one word, by the limits that also open alerts. */
export const level = (s: Row, k: 'signal' | 'batt'): { word: string; tone: Tone } => { const v = s[k], l = limits(s), [warn, crit] = k === 'signal' ? [l.signalWarn, l.signalCrit] : [l.battWarn, l.battCrit]; return v == null ? { word: 'No data', tone: 'off' } : v < crit ? { word: k === 'signal' ? 'Very weak' : 'Very low', tone: 'bad' } : v < warn ? { word: k === 'signal' ? 'Weak' : 'Low', tone: 'warn' } : { word: 'Good', tone: 'ok' }; };
export type Tone = 'ok' | 'warn' | 'bad' | 'off';
const part = (t: string) => (/ecrn/i.test(t) ? 'ecrn' : /teros/i.test(t) ? 'teros' : /zl6|logger/i.test(t) ? 'zl6' : /atmos/i.test(t) ? 'atmos' : '');
const from = (p: Problem) => (/^(signal|battery|offline)$/.test(p.rule) ? 'zl6' : /^(solar|tilt|stuck_|range_(temp|rh|press|solar|wspd))/.test(p.rule) ? 'atmos' : /^range_/.test(p.rule) ? 'teros' : /^(heavy_rain|heat|subscription)$/.test(p.rule) ? '-' : part(p.title));
/** The kind of an instrument, and its open problem if there is one. */
export const check = (name: string, problems: Problem[]) => { const kind = part(name); return { kind, problem: kind ? problems.find((p) => from(p) === kind) : undefined }; };
export const STATE = { none: 'No data yet', manual: 'Status check off', paused: 'Paused until 8:00 AM', online: 'Online', late: 'Waiting for a check', offline: 'Offline' };

/** Open problems of one station: the server's alerts, or a check of the imported data when nothing runs automatically. */
export function useProblems(s: Row | undefined, alerts: Row[]): { problems: Problem[]; gauge: Gauge } {
  const last = s?.ts ? dayOf(s.ts) : null;
  const { data } = useApi<Daily[]>(s && last ? `stations/${s.id}/daily?from=${addDays(last, -13)}&to=${last}` : null);
  return useMemo(() => {
    const own = alerts.filter((a) => a.station_id === s?.id) as unknown as Problem[];
    return { problems: s?.auto_check ? own : dataFaults(data ?? [], s?.gauge_cleaned_on), gauge: pickGauge(data ?? []) };
  }, [data, alerts, s]);
}

export const KIT: Record<string, IconName> = { ecrn: 'drop', teros: 'soil', zl6: 'logger', atmos: 'rain' };
interface Port { n: number; name: string; serial: string | null; fw: number | null; pos: number | null; cal: string | null }
interface Device { firmware?: number | null; module?: string | null; every?: number | null; upload?: number | null; hours?: number | null; plan?: string | null; high?: boolean; ends?: number | null; lat?: number | null; lon?: number | null; elev?: number | null; since?: number | null; ports?: Port[] }
export const deviceOf = (s: Row): Device => (s.device ? JSON.parse(s.device) : {});
/** The ZENTRA plan and its last day. ZENTRA tells only that a plan is active, which is Standard, and whether High Data comes with it. */
export function planOf(s: Row) {
  const d = deviceOf(s), ends = s.subscription_ends as string | null, left = ends ? Math.round((Date.parse(ends) - Date.parse(today())) / 864e5) : null, over = left != null && left < 0;
  const name = over || d.plan === 'inactive' ? '' : d.plan === 'exempt' ? 'Free of charge' : d.plan === 'active' ? `Standard${d.high ? ' + High Data' : ''}` : '';
  return ends ? { name, ends, over, tone: over ? 'bad' : left! <= 60 ? 'warn' : '' } : null;
}
