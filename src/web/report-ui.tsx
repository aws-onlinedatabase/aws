import { useState, type ReactNode } from 'react';
import { type Row } from './api.ts';
import { Icon } from './icons.tsx';

/** One thing inside a part: what it is, its state, and what a tap does */
export interface Line { id: string; label: string; note: string; todo?: boolean; /** opens an editor */ edit?: () => void; /** shows it in the preview */ show?: () => void }
export interface Section { id: string; label: string; /** hidden until the part is opened, except what is left to fill in */ fold?: boolean; lines: Line[] }
type View = 'Parts' | 'Preview';
let kept: View = 'Parts';

/** Quarterly or monthly, beside the title */
const Kinds = ({ at }: { at: 'quarterly' | 'monthly' }) => <div className="seg rkind" role="group" aria-label="Kind of report">{([['quarterly', 'Quarterly', '#/report'], ['monthly', 'Monthly', '#/report/monthly']] as const).map(([k, l, h]) => <button key={k} aria-pressed={at === k} onClick={() => { location.hash = h; }}>{l}</button>)}</div>;

/** The page of every report: what and when at the top, the parts on the left, the preview on the right. On a phone the parts and the preview take turns. */
export function ReportShell(p: {
  at: 'quarterly' | 'monthly'; title: string; about: string; s: Row; period: ReactNode; /** under the bar: due date, errors */ under?: ReactNode; busy: boolean; word: (() => void) | null;
  /** shown in place of the parts and the preview */ empty?: ReactNode; sections: Section[]; on: Set<string>; setOn: (x: Set<string>) => void; label: string; badge: string; children: ReactNode;
}) {
  const [view, setView] = useState<View>(kept), [open, setOpen] = useState(''), go = (v: View) => { kept = v; setView(v); };
  const flip = (id: string) => { const x = new Set(p.on); if (!x.delete(id)) x.add(id); p.setOn(x); };
  // The preview has no size while it is hidden, so it is shown first.
  const tap = (l: Line) => { if (l.edit) { l.show?.(); l.edit(); } else if (l.show) { go('Preview'); requestAnimationFrame(() => requestAnimationFrame(l.show!)); } };
  return <><div className="head rhead"><div><h1>{p.title}</h1><p className="soft">{p.about}</p></div><Kinds at={p.at} /></div>
    <section className="rbar"><div className="rpa"><Icon n="pin" s={20} /><span><small>Protected area</small><b>{p.s.protected_area || p.s.name}</b></span></div><div className="rper"><small>Report period</small>{p.period}</div>
      <button className="primary" disabled={!p.word || p.busy} onClick={() => p.word?.()}><Icon n="down" s={18} />{p.busy ? 'Creating…' : 'Generate Word (.docx)'}</button></section>
    {p.under}{p.empty ?? <><div className="seg rview" role="group" aria-label="Show">{(['Parts', 'Preview'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => go(v)}>{v}</button>)}</div>
      <div className="rgrid" data-view={view}><aside className="rcard rside"><div className="rsh"><h2>Report parts</h2><button onClick={() => p.setOn(new Set(p.sections.map((x) => x.id)))}>Select all</button><button onClick={() => p.setOn(new Set())}>Clear all</button></div>
        {p.sections.map((x) => { const left = x.lines.filter((l) => l.todo).length, hid = x.fold && x.lines.length > left, show = x.fold && open !== x.id ? x.lines.filter((l) => l.todo) : x.lines;
          return <div className={`rit${p.on.has(x.id) ? '' : ' off'}`} key={x.id}><div className="rrow"><label><input type="checkbox" checked={p.on.has(x.id)} onChange={() => flip(x.id)} /><span>{x.label}</span></label>{left > 0 && p.on.has(x.id) && <em>{left} to fill in</em>}{hid && <button className="iconb" aria-expanded={open === x.id} aria-label={`${open === x.id ? 'Close' : 'Open'} ${x.label}`} title={open === x.id ? 'Close' : 'See all'} onClick={() => setOpen(open === x.id ? '' : x.id)}><Icon n="chev" s={16} /></button>}</div>
            {show.map((l) => { const inner = <><i className={l.todo ? 'no' : ''} /><span>{l.label}</span><small>{l.note}</small>{l.edit && <Icon n="edit" s={14} />}</>; return l.edit || l.show ? <button className="rsrc" key={l.id} disabled={!p.on.has(x.id)} onClick={() => tap(l)}>{inner}</button> : <div className="rsrc" key={l.id}>{inner}</div>; })}</div>; })}</aside>
        <section className="rcard rprev"><div className="rpbar"><b>Preview</b><span>{p.label}</span><em>{p.badge}</em></div>{p.children}</section></div></>}</>;
}
