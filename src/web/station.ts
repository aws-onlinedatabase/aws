import { useMemo } from 'react';
import { pickGauge, type Daily, type Gauge } from '../shared/analysis.ts';
import { dataFaults } from '../shared/rules.ts';
import { addDays, useApi, type Row } from './api.ts';

export interface Problem { rule: string; severity: string; title: string; detail: string }
export const dayOf = (ts: number) => new Date((ts + 28800) * 1000).toISOString().slice(0, 10);
/** Is the logger sending? Only stations with automatic sync can be called online. */
export const state = (s: Row): 'none' | 'manual' | 'online' | 'offline' => (!s.ts ? 'none' : !s.auto_sync ? 'manual' : Date.now() / 1000 - s.ts < 5400 ? 'online' : 'offline');
export const STATE = { none: 'No data yet', manual: 'Imported data', online: 'Online', offline: 'Offline' };

/** Open problems of one station: the server's alerts, or a check of the imported data when nothing runs automatically. */
export function useProblems(s: Row | undefined, alerts: Row[]): { problems: Problem[]; gauge: Gauge } {
  const last = s?.ts ? dayOf(s.ts) : null;
  const { data } = useApi<Daily[]>(s && last ? `stations/${s.id}/daily?from=${addDays(last, -13)}&to=${last}` : null);
  return useMemo(() => {
    const own = alerts.filter((a) => a.station_id === s?.id) as unknown as Problem[];
    return { problems: s?.auto_sync ? own : [...own, ...dataFaults(data ?? [], s?.gauge_cleaned_on).filter((f) => !own.some((a) => a.rule === f.rule))], gauge: pickGauge(data ?? []) };
  }, [data, alerts, s]);
}
