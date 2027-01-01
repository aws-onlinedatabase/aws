import { useState } from 'react';
import { api, longDay, manila, mayEdit, useApi, type Row } from './api.ts';
import { Icon } from './icons.tsx';
import { dayOf } from './station.ts';
import { Err } from './ui.tsx';
import type { Check, CheckKey, State, Why } from '../shared/check.ts';
import { PARAMS } from '../shared/params.ts';

/** The page of Analysis that shows each measurement. */
const TAB: Record<CheckKey, string> = { gust: 'wind', rain_atmos: 'rain', rain_ecrn: 'rain', temp: 'temp', rh: 'rh', press: 'press', solar: 'sun', vwc: 'soil', stemp: 'stemp', sat_ec: 'ec' };
const SAY: Record<Why, string> = {
  calm: 'One strong gust while the wind was calm. A storm stays strong for hours, so this is often water, an insect or a bird on the wind sensor.',
  gauge: 'Only one rain gauge counted rain. This often means it was touched or cleaned.',
  jump: 'One reading is far from the ones before and after it. This is often a short sensor or cable error.',
  limit: 'The value is not possible at this station, so it is a sensor error.',
  night: 'Sunlight was recorded at night, so it is a sensor error.',
  visit: 'Recorded during a maintenance visit, when the instruments are touched or cleaned.',
};
const num = (v: number, k: CheckKey) => { const [, u, dp] = PARAMS[k]; return `${v.toFixed(dp)}${u === '%' ? '' : ' '}${u}`; };
const when = (ts: number) => `${longDay(dayOf(ts))}, ${manila(ts, { timeStyle: 'short' })}`;
function near(c: Check) {
  const n = c.near, a: string[] = [];
  if (c.k === 'rain_atmos' || c.k === 'rain_ecrn') a.push(c.k === 'rain_ecrn' ? 'ECRN-100 gauge.' : 'ATMOS 41 G2 gauge.');
  if (c.why === 'gauge') a.push(`The ${c.k === 'rain_ecrn' ? 'ATMOS 41 G2' : 'ECRN-100'} recorded none.`);
  if (n.rh != null) a.push(`Humidity ${Math.round(n.rh)}%.`);
  if (n.avg != null) a.push(`Average wind ${num(n.avg, 'gust')}.`);
  if (n.before != null && n.after != null) a.push(`Before and after: ${n.before.toFixed(PARAMS[c.k][2])} and ${num(n.after, c.k)}.`);
  return a.join(' ');
}
export const useChecks = (s: Row) => useApi<Check[]>(`stations/${s.id}/checks`);
export const within = (c: Check[] | null, from: string, to: string) => (c ?? []).filter((x) => { const d = dayOf(x.ts); return d >= from && d <= to; });
/** The pages with readings nobody decided on yet. */
export const waiting = (c: Check[]) => new Set(c.filter((x) => x.state === 'check').map((x) => TAB[x.k]));
const many = (n: number) => `${n} ${n === 1 ? 'reading' : 'readings'}`, FEW = 3;

/** Unusual readings of one measurement: a person decides, and can change it later. `open` is kept by the page, because a decision draws the graphs again. */
export function DataCheck({ s, tab, list, open, setOpen, done }: { s: Row; tab: string; list: Check[]; open: boolean; setOpen: (v: boolean) => void; done: () => void }) {
  const edit = mayEdit('stations', 'checks'), mine = list.filter((x) => TAB[x.k] === tab), todo = mine.filter((x) => x.state === 'check'), old = mine.filter((x) => x.state !== 'check'), [all, setAll] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const put = (c: Check, state: State) => { setBusy(true); setErr(null); api(`stations/${s.id}/checks`, 'POST', { ts: c.ts, k: c.k, state }).then(done, (e) => setErr(e.message)).finally(() => setBusy(false)); };
  if (!mine.length) return null;
  const out = old.filter((x) => x.state === 'out').length, real = old.length - out, item = (c: Check, act: React.ReactNode) => <li key={`${c.ts}${c.k}`}><b>{num(c.v, c.k)}</b><span>{when(c.ts)}<small>{c.state === 'check' ? near(c) : `${c.state === 'out' ? 'Left out' : 'Marked as real'}${c.by_name ? ` by ${c.by_name}` : ''}${c.at ? `, ${manila(c.at, { dateStyle: 'long' })}` : ''}`}</small></span>{edit && <div>{act}</div>}</li>;
  return <>{todo.length > 0 && <section className="dchk"><h3><Icon n="alert" s={18} />{many(todo.length)} to check</h3>{[...new Set(todo.map((x) => x.why))].map((w) => <p key={w}>{SAY[w]}</p>)}
      <ul>{(all ? todo : todo.slice(0, FEW)).map((c) => item(c, <><button className="primary" disabled={busy} onClick={() => put(c, 'out')}>Leave out</button><button disabled={busy} onClick={() => put(c, 'real')}>It is real</button></>))}</ul>
      {todo.length > FEW && <button className="tlink" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${todo.length}`}</button>}
      <p className="foot">{edit ? 'Until you choose, the reading still counts in the graphs and the report.' : 'The team of this protected area decides. Until then, the reading still counts.'}</p></section>}
    {old.length > 0 && <section className="dchk done"><p><Icon n="check" s={17} /><span>{out > 0 && <><b>{many(out)} left out</b>, still saved in the Database.</>}{out > 0 && real > 0 && ' '}{real > 0 && <><b>{many(real)}</b> marked as real.</>}</span><button className="tlink" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button></p>
      {open && <ul>{old.map((c) => item(c, <button disabled={busy} onClick={() => put(c, 'check')}>Undo</button>))}</ul>}</section>}<Err e={err} /></>;
}
