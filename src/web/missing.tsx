import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { longDay, manila, mayEdit, shortDay, useApi, type Row } from './api.ts';
import { Icon } from './icons.tsx';
import { LoadingRows } from './loading.tsx';
import { Err } from './ui.tsx';
import { byMonth, FULL, INSTRUMENTS, percent, STEP, type Complete, type Gap, type Month } from '../shared/gaps.ts';

const title = (m: string, o: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(Date.parse(`${m}-01`));
const tone = (p: number | null) => (p == null ? 't-off' : p >= 100 ? 't-full' : p >= 95 ? 't-near' : p >= 80 ? 't-some' : 't-low');
const pct = (p: number | null) => (p == null ? '–' : `${p}%`);
const long = (n: number) => { const m = n * (STEP / 60); return m < 60 ? `${m} min` : m < 1440 ? `${+(m / 60).toFixed(1)} h` : `${+(m / 1440).toFixed(1)} days`; };
const clock = (ts: number) => manila(ts, { timeStyle: 'short' });
/** One run of missing readings, in words. */
function When({ g }: { g: Gap }) {
  const a = manila(g.from, { dateStyle: 'medium' }), b = manila(g.to, { dateStyle: 'medium' });
  return <>{g.from === g.to ? `${a}, ${clock(g.from)}` : a === b ? `${a}, ${clock(g.from)} to ${clock(g.to)}` : `${a}, ${clock(g.from)} to ${b}, ${clock(g.to)}`}</>;
}
function Detail({ s, m, open, add }: { s: Row; m: Month; open: (day: string) => void; add?: () => void }) {
  const miss = m.whole < m.want, { data, error } = useApi<Gap[]>(miss ? `stations/${s.id}/gaps?month=${m.month}` : null), list = (data ?? []).filter((g) => g.part == null || m.due[g.part + 1] > 0), [all, setAll] = useState(false);
  const pad = new Date(Date.parse(m.list[0].day)).getUTCDate() - 1;
  return <div className="mdet"><div className="mdays">{Array.from({ length: m.of }, (_, i) => { const d = m.list[i - pad], on = d && Math.min(...d.have.filter((_, k) => m.due[k] > 0), d.want), p = d?.want ? percent(on!, d.want) : null; return d?.want ? <button key={i} className={tone(p)} title={`${longDay(d.day)}: ${on} of ${d.want} readings complete`} aria-label={`${longDay(d.day)}, ${pct(p)}. Show its readings`} onClick={() => open(d.day)}>{i + 1}</button> : <i key={i} aria-hidden="true">{i + 1}</i>; })}</div>
    <Err e={error} />{!miss ? <p className="mok"><Icon n="check" s={16} />Nothing is missing in this month.</p> : !data ? !error && <p className="soft">Looking for the missing times…</p> : <>
      <ul className="mgaps">{(all ? list : list.slice(0, 8)).map((g) => <li key={`${g.from} ${g.part}`}><b>{g.part == null ? 'No reading' : `No ${INSTRUMENTS[g.part]} data`}</b><span><When g={g} /></span><small>{g.n.toLocaleString()} {g.n === 1 ? 'reading' : 'readings'}, {long(g.n)}</small></li>)}</ul>
      {list.length > 8 && !all && <button className="tlink" onClick={() => setAll(true)}>Show all {list.length}</button>}
      {list.length > 0 && <p className="soft mfix"><span>To fill this, download the CSV of these dates from ZENTRA Cloud, then import it here. If ZENTRA has nothing for these dates either, the station did not send it.</span>{add && <button onClick={add}><Icon n="upload" s={16} />Import CSV</button>}</p>}</>}</div>;
}
/** How much of the 15-minute data is stored, month by month. It reads the daily summaries; the exact times only when a month is opened. */
export function Missing({ s, open, add, head }: { s: Row; open: (day: string) => void; add: () => void; head: (note: ReactNode, tools: ReactNode) => ReactNode }) {
  const { data, error } = useApi<Complete>(`stations/${s.id}/complete`), months = useMemo(() => data && byMonth(data), [data]), years = [...new Set((months ?? []).map((m) => m.month.slice(0, 4)))], [year, setYear] = useState(''), [at, setAt] = useState<string | null>(null);
  const rows = (months ?? []).filter((m) => !year || m.month.startsWith(year)), parts = [1, 2, 3].filter((k) => (months ?? []).some((m) => m.due[k] > 0));
  const lost = rows.reduce((a, m) => a + m.want - m.whole, 0), all = rows.reduce((a, m) => a + m.want, 0), bad = rows.filter((m) => m.whole < m.want).length;
  const note = !months ? 'Counting the readings…' : !all ? 'No readings yet.' : lost ? <><b className="ink">{pct(percent(all - lost, all))} complete.</b> {lost.toLocaleString()} of {all.toLocaleString()} readings are missing or only partly saved, in {bad} {bad === 1 ? 'month' : 'months'}.</> : <><b className="ink">100% complete.</b> All {all.toLocaleString()} readings are saved.</>;
  const cell = (have: number, want: number) => { const p = percent(have, want); return <td className="n mi"><span className={`mp ${tone(p)}`}>{pct(p)}</span></td>; };
  return <div className="dbpage mpg">{head(<>{note}{data?.last != null && <> Newest reading: {manila(data.last)}.</>}</>, years.length > 1 && <select aria-label="Year" value={year} onChange={(e) => { setYear(e.target.value); setAt(null); }}><option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</select>)}<Err e={error} />
    <div className="tscroll mtab" tabIndex={0} role="region" aria-label="Missing data by month"><table><thead><tr><th>Month</th><th className="n">Days</th><th className="n">Complete</th>{parts.map((k) => <th key={k} className="n mi">{INSTRUMENTS[k - 1]}</th>)}<th className="n">Missing</th><th aria-label="Open" /></tr></thead>
      <tbody>{rows.map((m) => { const on = at === m.month, flip = () => setAt(on ? null : m.month); return <Fragment key={m.month}><tr className={on ? 'go on' : 'go'} onClick={flip}><td><b className="wide">{title(m.month)}</b><b className="slim">{title(m.month, { month: 'short', year: 'numeric' })}</b></td><td className="n">{m.days} / {m.of}</td><td className="n"><span className="mbar" aria-hidden="true"><i className={tone(percent(m.whole, m.want))} style={{ width: `${(m.whole / (m.want || 1)) * 100}%` }} /></span><span className={`mp ${tone(percent(m.whole, m.want))}`}>{pct(percent(m.whole, m.want))}</span></td>{parts.map((k) => <Fragment key={k}>{cell(m.have[k], m.due[k])}</Fragment>)}<td className="n">{m.want - m.whole ? (m.want - m.whole).toLocaleString() : <span className="soft">0</span>}</td><td className="mgo"><button aria-expanded={on} aria-label={`${on ? 'Close' : 'Open'} ${title(m.month)}`} onClick={(e) => { e.stopPropagation(); flip(); }}><Icon n="chev" s={15} /></button></td></tr>
        {on && <tr className="mopen"><td colSpan={5 + parts.length}><Detail s={s} m={m} open={open} add={mayEdit('stations', 'readings') ? add : undefined} /></td></tr>}</Fragment>; })}{!months && !error && <LoadingRows cols={8} />}</tbody></table></div>
    <p className="soft mkey">Complete means that every instrument sent its part. The logger writes {FULL} readings a day, one every 15 minutes. Counted from {data?.first ? shortDay(new Date((data.first + 28800) * 1000).toISOString().slice(0, 10)) : 'the first reading'} to the newest reading.</p></div>;
}
