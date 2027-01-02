import type { ReactNode } from 'react';
import { ago, shortDay, type Row } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { check, deviceOf, KIT, latest, level, planOf, state, type Problem, type Tone } from './station.ts';
import type { Area } from './settings.tsx';
import { monthShare } from '../shared/gaps.ts';

interface Fact { k: string; icon: ReactNode; v: string; tone: Tone }
const short = (t: string) => t.replace(/ ago$/, '');
/** Everything the list of areas tells about one station, from what the app already loaded. */
function facts(s: Row | undefined, alerts: Row[]) {
  if (!s) return null;
  const st = state(s), now = latest(s), own = alerts.filter((a) => s.auto_check && a.pa === s.pa && a.station_id === s.id) as unknown as Problem[], top = [...own].sort((a, b) => +(b.severity === 'critical') - +(a.severity === 'critical'))[0], plan = planOf(s), b = level(now as any, 'batt'), g = level(now as any, 'signal'), ports = (deviceOf(s).ports ?? []).map((p) => p.name), got: number[] = s.month_got ? JSON.parse(s.month_got) : [], full = got[0] && s.ts ? monthShare(got, s.first_ts, s.ts, ports) : null;
  const list: Fact[] = [
    { k: 'Battery', icon: <i className="cellb" aria-hidden="true"><i style={{ width: `${now.batt ?? 0}%` }} /></i>, v: now.batt == null ? '–' : `${Math.round(now.batt)}%`, tone: b.tone },
    { k: 'Signal', icon: <i className="bars" aria-hidden="true">{[1, 25, 50, 75].map((x) => <i key={x} className={(now.signal ?? 0) >= x ? 'on' : ''} />)}</i>, v: now.signal == null ? '–' : `${Math.round(now.signal)}%`, tone: g.tone },
    { k: 'Checked', icon: <Icon n="pulse" s={17} />, v: !s.auto_check ? 'Off' : s.last_check_error ? 'Failed' : s.last_check_at ? short(ago(s.last_check_at)) : 'Not yet', tone: s.last_check_error ? 'warn' : 'ok' },
    { k: 'Synced', icon: <Icon n="cloud" s={17} />, v: !s.auto_sync ? 'Off' : s.last_sync_error ? 'Failed' : s.last_sync_at ? short(ago(s.last_sync_at)) : 'Not yet', tone: s.last_sync_error ? 'warn' : 'ok' },
    { k: 'Data saved', icon: <Icon n="table" s={17} />, v: full == null ? '–' : `${full}%`, tone: full != null && full < 95 ? 'warn' : 'ok' },
    { k: 'Plan until', icon: <Icon n="calendar" s={17} />, v: plan ? shortDay(plan.ends).replace(/ \d+,/, '') : '–', tone: plan?.over ? 'bad' : plan?.tone ? 'warn' : 'ok' },
  ];
  const kit = [...ports, 'ZL6'].map((name) => { const { kind, problem } = check(name, own); return { name, icon: (KIT[kind] ?? 'gauge') as IconName, bad: !!problem }; });
  const [tone, icon, word]: [Tone, IconName, string] = top ? [top.severity === 'critical' ? 'bad' : 'warn', 'bell', own.length > 1 ? `${own.length} problems` : top.title] : st === 'online' ? ['ok', 'check', 'All good'] : st === 'offline' ? ['bad', 'signal', 'Offline'] : st === 'manual' ? ['off', 'info', 'Check is off'] : ['off', 'clock', 'Waiting for data'];
  return { list, kit, tone, icon, word, last: now.ts ? ago(now.ts) : '' };
}
type F = NonNullable<ReturnType<typeof facts>>;
const Pill = ({ f }: { f: F }) => <span className={`sp ${f.tone}`}><Icon n={f.icon} s={15} />{f.word}</span>;
const HEAD = ['Battery', 'Signal', 'Checked', 'Synced', 'Data saved', 'Plan until'], TELL: Record<string, string> = { Checked: 'Time since the last status check', Synced: 'Time since the last data sync', 'Data saved': 'Readings of this month that are saved, with every instrument', 'Plan until': 'Last day of the ZENTRA plan' };

/** The state of one area as a small label, for the list of a phone. */
export function AreaPill({ code, stations, alerts }: { code: string; stations: Row[]; alerts: Row[] }) { const f = facts(newest(stations, code), alerts); return f ? <Pill f={f} /> : null; }
const newest = (stations: Row[], code: string) => stations.filter((x) => x.pa === code).reduce<Row | undefined>((a, x) => (!a || (x.ts ?? 0) > (a.ts ?? 0) ? x : a), undefined);
/** Every protected area on one line with all its checks. On a phone each line becomes a small block. */
export function AreaTable({ areas, stations, alerts, open, last, pick, shape }: { areas: Area[]; stations: Row[]; alerts: Row[]; open?: string; last: string; pick: (code: string) => void; shape: (code: string) => ReactNode }) {
  return <div className="atable"><div className="arow ahd" aria-hidden="true"><span>Protected area</span><span>Status</span>{HEAD.map((k) => <span key={k}>{k}</span>)}<span>Instruments</span><span /></div>
    <ul>{areas.map((p) => { const f = facts(newest(stations, p.code), alerts), on = p.code === open, n = stations.filter((x) => x.pa === p.code).length, tag = on ? 'Open now' : p.code === last && !open ? 'Last opened' : '', sub = [n > 1 && `${n} stations`, f?.last && `Last data ${f.last}`].filter(Boolean).join(' · ');
      return <li key={p.code}><button className={`arow${on ? ' on' : ''}`} aria-current={on || undefined} onClick={() => pick(p.code)}><span className="sname">{shape(p.code)}<span><b>{p.name}</b><small>{tag && <em>{tag}</em>}{tag && sub && ' · '}{sub}</small></span></span>
        {f ? <><Pill f={f} />{f.list.map((x) => <span key={x.k} className={`sv ${x.tone}`} title={TELL[x.k]}>{x.icon}<span className="sr">{x.k}</span><b>{x.v}</b></span>)}<span className="skit">{f.kit.map((k) => <span key={k.name} className={k.bad ? 'warn' : ''} title={`${k.name}: ${k.bad ? 'needs attention' : 'no problem found'}`}><Icon n={k.icon} s={17} /><span className="sr">{k.name}{k.bad && ' needs attention'}</span></span>)}</span></> : <span className="anone">No weather station yet. Open to add one.</span>}<Icon n="chev" s={16} /></button></li>; })}</ul></div>;
}
