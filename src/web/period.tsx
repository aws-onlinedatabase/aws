import { useState, type ReactNode } from 'react';
import { dayOf } from './station.ts';
import { periodRange } from '../shared/analysis.ts';
import type { Row } from './api.ts';

/** The period filter of Analysis and Report. It starts at the quarter of the last reading. */
export function usePeriod(s: Row, start = '', /** before the year */ cy = '', /** chosen dates to start with */ dates0: { from: string; to: string } | null = null) {
  const last = s.ts ? dayOf(s.ts) : new Date().toISOString().slice(0, 10), top = Math.max(new Date().getFullYear(), +last.slice(0, 4), +start.slice(0, 4));
  const [year, setYear] = useState(+(start || last).slice(0, 4)), [q, setQ] = useState(start ? +start[6] : Math.ceil(+last.slice(5, 7) / 3)), [own, setOwn] = useState<{ from: string; to: string } | null>(dates0);
  const p = periodRange(q ? `${year}-Q${q}` : `${year}`), from = own ? own.from : p.from, to = own ? own.to : p.to, ok = !!from && !!to && from <= to;
  const pick = (k: number) => { setQ(k); setOwn(null); };
  const bar: ReactNode = <><select aria-label="Year" value={year} onChange={(e) => { setYear(+e.target.value); setOwn(null); }}>{Array.from({ length: Math.max(1, top - 2024) }, (_, i) => <option key={i} value={top - i}>{cy}{top - i}</option>)}</select>
    <div className="seg" role="group" aria-label="Period">{[1, 2, 3, 4].map((k) => <button key={k} aria-label={`Quarter ${k}`} aria-pressed={!own && q === k} onClick={() => pick(k)}>Q{k}</button>)}<button aria-pressed={!own && !q} onClick={() => pick(0)}>Year</button><button aria-pressed={!!own} onClick={() => setOwn({ from, to })}>Dates</button></div></>;
  const dates: ReactNode = own && <div className="tools dates"><label>From <input type="date" value={from} max={to} onChange={(e) => setOwn({ from: e.target.value, to })} /></label><label>To <input type="date" value={to} min={from} onChange={(e) => setOwn({ from, to: e.target.value })} /></label></div>;
  /** "2025-Q4", "2025" or "2025-10-05_2025-11-20": also the key of the texts saved for a report. */
  return { from, to, ok, own: !!own, last, label: p.label, key: own ? `${from}_${to}` : q ? `${year}-Q${q}` : `${year}`, bar, dates, setOwn };
}
