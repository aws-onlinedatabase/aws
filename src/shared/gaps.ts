/** Missing data: the logger writes one reading every 15 minutes, 96 a day. */
export const STEP = 900, FULL = 96, TZ = 28800;
/** Which instrument a count or a gap is about, in the order of the counts of a day. */
export const INSTRUMENTS = ['ATMOS 41 G2', 'ECRN-100', 'TEROS 12'] as const;
export type Counts = [day: string, all: number, atmos: number, ecrn: number, teros: number];
export interface Complete { first: number | null; last: number | null; days: Counts[] }
/** `part` is empty when the whole reading is missing, else the place of the instrument in INSTRUMENTS. */
export interface Gap { from: number; to: number; n: number; part: number | null }
export const nextMonth = (m: string) => { const [y, k] = m.split('-').map(Number); return k === 12 ? `${y + 1}-01-01` : `${y}-${String(k + 1).padStart(2, '0')}-01`; };
const dayOf = (ts: number) => new Date((ts + TZ) * 1000).toISOString().slice(0, 10), start = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000 - TZ;

/** Runs of missing times from `a` up to, not including, `z`. The rows are in order of time. */
export function findGaps(rows: [ts: number, ...has: number[]][], a: number, z: number): Gap[] {
  const out: Gap[] = [], open: (Gap | null)[] = [null, null, null, null], seen = new Map(rows.map((r) => [Math.round(r[0] / STEP) * STEP, r]));
  // An instrument that sent nothing at all in this time was not installed, or its whole absence is one gap.
  for (let t = Math.ceil(a / STEP) * STEP; t < z; t += STEP) {
    const r = seen.get(t);
    for (let k = 0; k < 4; k++) {
      const miss = k === 0 ? !r : !!r && !r[k];
      if (!miss) { if (!(k > 0 && !r)) open[k] = null; continue; }
      const g = open[k];
      if (g) { g.to = t; g.n++; } else out.push((open[k] = { from: t, to: t, n: 1, part: k ? k - 1 : null }));
    }
  }
  return out.sort((x, y) => x.from - y.from);
}

export interface Day { day: string; want: number; have: [number, number, number, number] }
export interface Month { month: string; days: number; of: number; want: number; /** readings with every instrument */ whole: number; have: [number, number, number, number]; /** what each instrument should have; 0 before its first data */ due: [number, number, number, number]; list: Day[] }
/** What should be there and what is, by month, newest first. Nothing is expected before the first reading or after the newest one. */
export function byMonth(c: Complete): Month[] {
  if (c.first == null || c.last == null) return [];
  const at = new Map(c.days.map((d) => [d[0], d])), out = new Map<string, Month>(), begun = [1, 2, 3, 4].map((k) => c.days.find((d) => (d[k] as number) > 0)?.[0]);
  const a = dayOf(c.first), z = dayOf(c.last);
  for (let t = start(a); t <= start(z); t += 86400) {
    const day = dayOf(t), d = at.get(day), from = Math.max(t, c.first), to = Math.min(t + 86400, c.last + STEP), want = Math.max(0, Math.round((to - from) / STEP)), key = day.slice(0, 7);
    let m = out.get(key); if (!m) { const [y, k] = key.split('-').map(Number); out.set(key, (m = { month: key, days: 0, of: new Date(Date.UTC(y, k, 0)).getUTCDate(), want: 0, whole: 0, have: [0, 0, 0, 0], due: [0, 0, 0, 0], list: [] })); }
    const have = [1, 2, 3, 4].map((k) => Math.min(want, (d?.[k] as number) ?? 0)) as Day['have'];
    m.list.push({ day, want, have }); m.want += want; if (have[0]) m.days++;
    have.forEach((n, k) => { const on = begun[k] && begun[k]! <= day; if (on) { m!.due[k] += want; m!.have[k] += n; } });
    m.whole += Math.min(...have.filter((_, k) => begun[k] && begun[k]! <= day), want);
  }
  return [...out.values()].reverse();
}
/** 99.97 is not 100: a percentage is rounded down. */
export const percent = (have: number, want: number) => (want ? Math.floor((have / want) * 1000) / 10 : null);
/** How much of this month is saved, in percent. `got`: readings in total and with each instrument; `kit`: the instruments that are connected. Nothing is expected before the first reading or after the newest one. */
export function monthShare(got: number[], first: number, last: number, kit: string[]): number | null {
  const want = Math.round((last + STEP - Math.max(first, start(`${dayOf(last).slice(0, 7)}-01`))) / STEP), has = ['atmos', 'ecrn', 'teros'].map((k) => kit.some((x) => x.toLowerCase().includes(k)));
  return want > 0 ? percent(Math.min(want, ...got.filter((n, i) => i === 0 || n > 0 || has[i - 1])), want) : null;
}
