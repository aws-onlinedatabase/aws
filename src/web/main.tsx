import { lazy, StrictMode, Suspense, useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { scrollMarks } from './scroll.ts';
import '@fontsource-variable/inter';
import './style.css';
import { installed } from './look.ts';
import { opens } from '../shared/landing.ts';
import { Database, dbPages } from './database.tsx';
import { initials, Settings, type Area } from './settings.tsx';
import { ForcedPassword, Login, ModeButton, NewPassword, Join, Privacy } from './login.tsx';
const Landing = lazy(() => import('./landing.tsx'));
import { Areas, PickStation, Title } from './areas.tsx';
import { CarePage, useDue } from './care.tsx';
import { isQuarter } from '../shared/quarter.ts';
import { Analysis, CalendarPage } from './analysis.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Overview, Problems } from './overview.tsx';
import { useProblems, type Problem } from './station.ts';
import { ROLE_NAME } from '../shared/roles.ts';
import { api, manila, may, mayEdit, openSettings, session, useApi, type Me, type Row, type Site, type Videos } from './api.ts';
import { AskPush, claimDevice, installNow, releaseDevice } from './push.tsx';
import { Grab, usePull } from './motion.tsx';
import { Guide } from './guide.tsx';
import { MonthlyPage } from './monthly.tsx';
import { ReportPage } from './report-page.tsx';
import { Err, Head, Tbl } from './ui.tsx';
import { endSplash, keepSplash, Loading, type Shape } from './loading.tsx';

const Sev = ({ s }: { s: string }) => <span className={'sev ' + s}>{s === 'critical' ? 'Critical' : 'Warning'}</span>;
type Ov = { spare: number; usage: { what: string; share: number; used: number; of: number }[]; areas: Area[]; stations: Row[]; alerts: Row[]; configured: Record<string, boolean> };

function Alerts({ ov, s, problems, reload }: { ov: Ov; s: Row; problems: Problem[]; reload: () => void }) {
  const { data, error, reload: again } = useApi<Row[]>('alerts'), name = (id: string) => ov.stations.find((x) => x.id === id)?.name ?? id;
  return <><Head t="Alerts" sub={s.protected_area || s.name} />
    {ov.usage.map((u) => <p className="note" key={u.what}><Icon n="gauge" /><span>{u.share >= 100 ? `Free limit reached: ${u.what.toLowerCase()}` : `${u.what} are at ${u.share}% of the free daily limit`}. {u.used.toLocaleString()} of {u.of.toLocaleString()} today. The count restarts at 8:00 AM. <a href="#/alerts" onClick={() => openSettings('usage')}>Open Usage</a></span></p>)}
    {!s.auto_check && <p className="note"><Icon n="bell" />The status check is off. Problems below come from the saved readings only. To get alerts, add the ZENTRA API key and switch on the status check in Settings.</p>}
    <section className="narrow"><h2>Open now</h2><Problems s={s} problems={problems} reload={() => { reload(); again(); }} /></section>
    <section><h2 className="gap">History</h2><Err e={error} />{data?.length ? <Tbl head={['Status', 'Station', 'Problem', 'Opened', 'Resolved']} rows={data.map((a) => [a.resolved_at ? 'Resolved' : <Sev s={a.severity} />, name(a.station_id), <><b>{a.title}</b><br /><span className="soft">{a.detail}</span></>, manila(a.opened_at), a.resolved_at ? manila(a.resolved_at) : '–'])} /> : !data ? !error && <Loading as="rows" /> : <p className="soft">No alerts recorded.</p>}</section></>;
}

type Go = [page: string, label: string, icon: IconName];
const NAV: Go[] = [['', 'Overview', 'home'], ['care', 'Maintenance', 'wrench'], ['calendar', 'Calendar', 'calendar'], ['analysis', 'Analysis', 'chart'], ['report', 'Report', 'file']];
const Logo = ({ s = 26 }: { s?: number }) => <img src={session.site.logo || '/logo.png'} alt="" width={s + 10} height={s + 10} />;
const NONE: Row[] = [];
const SHAPE: Record<string, Shape> = { '': 'overview', care: 'care', calendar: 'calendar', analysis: 'charts', report: 'report', database: 'table', alerts: 'rows' };
const DB_ICON: Record<string, IconName> = { zentra: 'rain', disasters: 'bolt', programs: 'leaf', requests: 'file' };
const Due = ({ n }: { n: number }) => (n ? <b className="count" aria-label={`${n} due`}>{n}</b> : null);
// A notification opens the station it is about.
const from = new URLSearchParams(location.search);
let opened = false;
if (from.has('station')) { localStorage.setItem('pa', from.get('pa') ?? ''); localStorage.setItem('station', from.get('station')!); opened = true; history.replaceState(null, '', location.pathname + location.hash); }
function App({ me, out }: { me: Me; out: () => void }) {
  const [hash, setHash] = useState(location.hash), { data: ov, error, reload } = useApi<Ov>('overview'), [sid, setSid] = useState(localStorage.getItem('station') ?? ''), [area, setArea] = useState(localStorage.getItem('pa') ?? '');
  useEffect(() => { if (ov || error) endSplash(); }, [ov, error]);
  useEffect(() => { claimDevice().catch(() => {}); }, []);
  const [info, setInfo] = useState<'' | 'guide' | 'privacy'>(''), [set, setSet] = useState<string | null>(null), [mini, setMini] = useState(localStorage.getItem('menu') === 'mini'), [sheet, setSheet] = useState<'more' | 'station' | null>(null), [, redraw] = useState(0), [chosen, setChosen] = useState(opened || localStorage.getItem('area-by') === me.username), [picking, setPicking] = useState(false);
  useEffect(() => {
    const f = () => { setHash(location.hash); setSheet(null); setPicking(false); scrollTo(0, 0); }, o = (e: Event) => { setSheet(null); setSet((e as CustomEvent<string>).detail); };
    addEventListener('hashchange', f); addEventListener('open-settings', o); const live = () => document.hidden || reload(), t = setInterval(live, 6e4); document.addEventListener('visibilitychange', live);
    return () => { removeEventListener('hashchange', f); removeEventListener('open-settings', o); document.removeEventListener('visibilitychange', live); clearInterval(t); };
  }, []);
  const [, p0 = '', sub0 = ''] = hash.split('/'), pages = dbPages(), nav = NAV.filter(([p]) => p !== 'report' || may('GET', 'report-texts'));
  const inDb = ['database', 'records', 'import'].includes(p0), sub = pages.find(([k]) => k === (p0 === 'records' ? 'disasters' : sub0))?.[0] ?? 'zentra', page = inDb ? 'database' : p0 === 'alerts' || nav.some(([p]) => p === p0) ? p0 : '', [dbOpen, setDbOpen] = useState(inDb);
  useEffect(() => { if (inDb) setDbOpen(true); }, [inDb]);
  // An account of one protected area gets only that area from the server. Administrators choose one here.
  const pa = ov?.areas.find((p) => p.code === area) ?? ov?.areas.find((p) => ov.stations.some((x) => x.pa === p.code)) ?? ov?.areas[0];
  session.pa = pa?.code ?? ''; session.area = pa?.name ?? '';
  // Whoever sees several areas chooses one the first time. After that the app opens the last one, on this device and for this account.
  const many = (ov?.areas.length ?? 0) > 1, asking = many && (!chosen || picking);
  const here: Ov | null = !ov || !pa ? null : { ...ov, areas: [pa], stations: ov.stations.filter((x) => x.pa === pa.code), alerts: ov.alerts.filter((x) => x.pa === pa.code) };
  const s = here?.stations.find((x) => x.id === sid) ?? here?.stations.find((x) => x.ts) ?? here?.stations[0], k = `${pa?.code} ${s?.id}`;
  const { problems, gauge } = useProblems(asking ? undefined : s, here?.alerts ?? NONE), notices = asking ? 0 : problems.length + (ov?.usage.length ?? 0), due = useDue(asking ? undefined : s);
  // Tell the person at the screen about alerts that opened after the page did.
  const known = useRef<Set<string> | null>(null), [news, setNews] = useState<Row[]>(NONE);
  useEffect(() => {
    if (!ov) return;
    const key = (x: Row) => `${x.pa} ${x.id}`, fresh = known.current ? ov.alerts.filter((x) => !known.current!.has(key(x))) : NONE;
    known.current = new Set([...(known.current ?? []), ...ov.alerts.map(key)]);
    setNews((n) => { const m = [...fresh, ...n.filter((x) => ov.alerts.some((y) => key(y) === key(x)))]; return m.length || n.length ? m : n; });
  }, [ov]);
  useEffect(() => { document.title = document.title.replace(/^\(\d+\) /, '').replace(/^/, notices ? `(${notices}) ` : ''); }, [notices]);
  const choose = (code: string, id = '', to = '') => { localStorage.setItem('pa', code); localStorage.setItem('station', id); setArea(code); setSid(id); localStorage.setItem('area-by', me.username); setChosen(true); setPicking(false); if (to) location.hash = to; else scrollTo(0, 0); };
  const pullSheet = usePull(() => setSheet(null));
  const toggle = () => { localStorage.setItem('menu', mini ? '' : 'mini'); setMini(!mini); };
  const away = () => { setSheet(null); setPicking(false); };
  const tab = (p: string, l: string, i: IconName) => <a key={p} href={`#/${p}`} aria-current={!sheet && !asking && page === p ? 'page' : undefined} onClick={away}><Icon n={i} />{l}{p === 'care' && <Due n={due} />}</a>;
  const line = (to: string, l: string, i: IconName, on: boolean) => <a key={to} href={`#/${to}`} aria-current={on && !asking ? 'page' : undefined} onClick={away}><Icon n={i} s={18} /><span>{l}</span></a>;
  const item = ([p, l, i]: Go) => <a key={p} href={`#/${p}`} title={l} aria-current={!asking && page === p ? 'page' : undefined} onClick={away}><Icon n={i} s={16} /><span>{l}</span>{p === 'care' && <Due n={due} />}</a>;
  return <div className={`app${mini ? ' mini' : ''}`}>
    <aside className="sidebar" id="menu"><a className="logo" href="#/" onClick={away}><Logo /><span><b>{session.site.name}</b><small>Developed by John Paul V. Ibo</small></span></a>
      <nav aria-label="Main">{nav.map(item)}
        <button title="Database" aria-expanded={dbOpen} className={inDb && !asking ? 'on' : ''} onClick={() => { if (mini) { setMini(false); localStorage.setItem('menu', ''); setDbOpen(true); } else setDbOpen(!dbOpen); }}><Icon n="db" s={16} /><span>Database</span><Icon n="chev" s={14} /></button>
        <div className={dbOpen ? 'fold2 open' : 'fold2'} inert={!dbOpen}><div><div className="subnav">{pages.map(([p, l]) => <a key={p} href={`#/database/${p}`} title={l} aria-current={inDb && sub === p ? 'page' : undefined}><span>{l}</span></a>)}</div></div></div></nav>
      <button title="Settings" onClick={() => openSettings()}><Icon n="cog" s={16} /><span>Settings</span></button></aside>
    <div className="col"><header className="top"><a className="mlogo" href="#/" aria-label="Overview"><Logo s={24} /></a><button className="iconb burger" aria-label="Menu" aria-controls="menu" onClick={toggle}><Icon n="menu" s={18} /></button>
        <div className="where"><Title />{ov && pa && !asking && <span className="at">{many ? <button className="pa" title="Choose another protected area" onClick={() => { setPicking(true); scrollTo(0, 0); }}>{pa.name}<Icon n="chev" s={14} /></button> : <span className="one">{pa.name}</span>}{here && s && here.stations.length > 1 && <select aria-label="Station" value={s.id} onChange={(e) => choose(pa!.code, e.target.value)}>{here.stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</span>}</div>
        <ModeButton cls="iconb" />{!asking && <a className="iconb" href="#/alerts" aria-label={`Alerts: ${notices} open`} aria-current={page === 'alerts' ? 'page' : undefined}><Icon n="bell" s={18} />{notices > 0 && <b className="count">{notices}</b>}</a>}
        <details className="me" key={hash + set}><summary aria-label={`Account: ${me.name || me.username}`}>{initials(me.name || me.username)}</summary><div onClick={(e) => { if ((e.target as Element).closest('button')) e.currentTarget.parentElement!.removeAttribute('open'); }}><p><b>{me.name || me.username}</b><br /><span className="soft">{me.username}, {ROLE_NAME[me.role]}</span></p><button onClick={() => openSettings()}><Icon n="cog" />Settings</button><button onClick={() => setInfo('guide')}><Icon n="book" />User guide</button><button onClick={() => openSettings('about-read')}><Icon n="info" />About</button><button onClick={async () => { if (installed() || !(await installNow())) openSettings('app'); }}><Icon n="install" />Install app{installed() && <small>Installed</small>}</button><button onClick={() => { location.hash = '#/welcome'; }}><Icon n="screen" />Landing page</button><button onClick={() => setInfo('privacy')}><Icon n="shield" />Privacy notice</button><button className="last" onClick={out}><Icon n="exit" />Sign out</button></div></details></header>
      <main className={page === 'database' ? 'dbm' : undefined}><Err e={error} />{!ov && !error && <Loading bar as={SHAPE[page]} />}{ov && !pa && <p className="note">Your account has no protected area yet. Ask an administrator to choose one.</p>}
        {ov && asking && <Areas areas={ov.areas} stations={ov.stations} alerts={ov.alerts} last={pa?.code === area ? area : ''} to={!page ? '' : page === 'database' ? 'Database' : page === 'alerts' ? 'Alerts' : nav.find(([p]) => p === page)?.[1] ?? ''} choose={(c) => choose(c, c === area ? sid : '')} back={chosen && pa ? () => setPicking(false) : undefined} now={chosen ? pa?.code : undefined} />}
        {ov && here && !asking && (!s ? <section className="empty"><Icon n="rain" s={48} w={1.2} /><h1>{pa!.name}</h1><p className="soft">This protected area has no weather station yet.</p>{mayEdit('stations') && <button className="primary" onClick={() => openSettings('stations')}>Add a station</button>}</section> : page === '' ? <><AskPush /><Overview key={k} s={s} problems={problems} gauge={gauge} reload={reload} all={here.stations} choose={choose} /></> : page === 'analysis' ? <Analysis key={k} s={s} /> : page === 'calendar' ? <CalendarPage key={k} s={s} /> : page === 'care' ? <CarePage key={k} s={s} reload={reload} /> : page === 'report' && sub0 === 'monthly' ? <MonthlyPage key={k} s={s} /> : page === 'report' ? <ReportPage key={k + sub0} s={s} stations={here.stations} start={isQuarter(sub0) ? sub0 : ''} setSite={(x) => { applySite(x); redraw((n) => n + 1); }} /> : page === 'alerts' ? <Alerts key={k} ov={here} s={s} problems={problems} reload={reload} /> : <Database key={k + sub} page={sub} s={s} stations={here.stations} reload={reload} />)}</main></div>
    {news.length > 0 && <div className="toast" role="alert"><Icon n="bell" /><div><b>{news[0].title}</b><p className="soft">{ov?.stations.find((x) => x.pa === news[0].pa && x.id === news[0].station_id)?.name}{news.length > 1 ? `, and ${news.length - 1} more` : ''}</p><p>{news[0].detail}</p><div className="acts"><a className="btn" href="#/alerts" onClick={() => { choose(news[0].pa, news[0].station_id); setNews(NONE); }}>Open alerts</a><button onClick={() => setNews(NONE)}>Close</button></div></div></div>}
    {sheet && <button className="shade" aria-label="Close" onClick={() => setSheet(null)} />}
    {sheet && <div ref={pullSheet} className="sheet" role="dialog" aria-label={sheet === 'station' ? 'Station' : 'More'}><Grab close={() => setSheet(null)} />{sheet === 'more' ? <>{pa && !asking && (many || (here?.stations.length ?? 0) > 1) && <>{many && <button className="parea" aria-label="Choose another protected area" onClick={() => { setSheet(null); setPicking(true); scrollTo(0, 0); }}><Icon n="pin" s={18} /><span><b>{pa.name}</b><small>Protected area</small></span><Icon n="chev" s={15} /></button>}{(here?.stations.length ?? 0) > 1 && <button className="parea" aria-label="Choose another station" onClick={() => setSheet('station')}><Icon n="rain" s={18} /><span><b>{s?.name}</b><small>Station</small></span><Icon n="chev" s={15} /></button>}<hr /></>}
      {line('calendar', 'Calendar', 'calendar', page === 'calendar')}<h2>Database</h2>{pages.map(([p, l]) => line(`database/${p}`, l, DB_ICON[p] ?? 'db', inDb && sub === p))}<hr /><button onClick={() => openSettings()}><Icon n="cog" s={18} /><span>Settings</span></button></> : pa && <PickStation stations={here?.stations ?? NONE} now={s?.id} choose={(id) => { setSheet(null); choose(pa.code, id); }} />}</div>}
    <nav className="bnav" aria-label="Main, phone">{tab('', 'Overview', 'home')}{tab('care', 'Maintenance', 'wrench')}{tab('analysis', 'Analysis', 'chart')}{nav.some(([p]) => p === 'report') && tab('report', 'Report', 'file')}<button aria-expanded={!!sheet} className={sheet || (!asking && (inDb || page === 'calendar')) ? 'on' : ''} onClick={() => setSheet(sheet ? null : 'more')}><Icon n="dots" />More</button></nav>
    {info === 'guide' && <Guide close={() => setInfo('')} />}{info === 'privacy' && <Privacy close={() => setInfo('')} />}
    {set !== null && ov && <Settings start={set} close={() => { setSet(null); reload(); }} c={{ areas: ov.areas, area: pa, stations: here?.stations ?? NONE, all: ov.stations, spare: ov.spare, configured: ov.configured, reload, choose, setSite: (x) => { applySite(x); redraw((n) => n + 1); } }} />}</div>;
}
const applySite = (x: Site) => { session.site = x; keepSplash(x.name, x.logo); document.title = x.subtitle ? `${x.name} · ${x.subtitle}` : x.name; };
/** The landing page opens by itself on the first visit of a device; #/welcome always opens it. The page does not change to the sign-in form while it is being read. */
const first = !localStorage.getItem('landing-seen');
const place = () => opens(location.hash, first, session.site.land.show, installed());
/** The secret part of a password reset link or an invitation link. */
const linkOf = () => { const m = /^#\/(reset|invite)=([\w-]{20,})$/.exec(location.hash); return m ? { join: m[1] === 'invite', token: m[2] } : undefined; };
function Root() {
  const [at, setAt] = useState(place), [link, setLink] = useState(linkOf);
  useEffect(() => { const f = () => { setAt(place()); setLink(linkOf()); if (!session.me || location.hash === '#/welcome') scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [st, setSt] = useState<{ setup_needed: boolean; user: Me | null; areas?: string[]; videos?: Videos; can_reset?: boolean } | null>(null), [err, setErr] = useState<string | null>(null);
  const enter = (user: Me | null) => { if (!user || /^#\/(login$|reset=|invite=)/.test(location.hash)) { history.replaceState(null, '', user ? '#/' : '#/login'); setAt(place()); setLink(undefined); } session.me = user; setErr(null); setSt((s) => ({ ...s, setup_needed: false, user })); };
  useEffect(() => {
    api('auth/state').then((s) => { applySite(s.site); session.videos = s.videos; session.canReset = !!s.can_reset; session.me = s.user; setAt(place()); setSt(s); }, (e) => setErr(e.message));
    const f = () => enter(null); addEventListener('signed-out', f); return () => removeEventListener('signed-out', f);
  }, []);
  const out = () => releaseDevice().catch(() => {}).then(() => api('auth/logout', 'POST', {}).then(() => enter(null), (e) => alert(`Not signed out: ${e.message}`)));
  // The opening screen stays until the first page is ready. With a user, App ends it.
  useEffect(() => { if (err || (st && (!st.user || st.user.must_change || link || location.hash === '#/welcome'))) endSplash(); }, [st, err]);
  if (!st) return <main><Err e={err} /></main>;
  const back = () => { location.hash = st.user ? '#/' : '#/login'; };
  if (link) return link.join ? <Join token={link.token} done={enter} back={back} /> : <NewPassword token={link.token} done={enter} back={back} />;
  if (!st.setup_needed && !st.user?.must_change && (st.user ? location.hash === '#/welcome' : at === 'landing')) {
    localStorage.setItem('landing-seen', '1');
    return <Suspense><Landing areas={st.areas ?? []} videos={session.videos} back={st.user ? { label: 'Open the app', go: () => { location.hash = '#/'; } } : undefined} /></Suspense>;
  }
  if (!st.user) return <Login setup={st.setup_needed} done={enter} />;
  return st.user.must_change ? <ForcedPassword done={enter} out={out} /> : <App key={st.user.id} me={st.user} out={out} />;
}
if (!(window as { retrying?: boolean }).retrying) sessionStorage.removeItem('retry');
// A tab left open during an update asks for a file of the old version: load the new version, once.
addEventListener('vite:preloadError', () => { const at = +(sessionStorage.getItem('reloaded') ?? 0); if (Date.now() - at > 6e4) { sessionStorage.setItem('reloaded', String(Date.now())); location.reload(); } });
scrollMarks();
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
