import { Count } from './motion.tsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, manila, today, useApi, type Row } from './api.ts';
import { ACTIONS, TABLE_NAMES, type LogRow } from '../shared/audit.ts';
import { Icon, type IconName } from './icons.tsx';
import { count, Secret, useRun, type Ctx } from './settings.tsx';
import { Err } from './ui.tsx';
import { Loading } from './loading.tsx';

const f = (n: number) => Math.round(n).toLocaleString('en-US'), GB = 1073741824;
const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : n < GB ? `${(n / 1048576).toFixed(1)} MB` : `${(n / GB).toFixed(2)} GB`);
const pct = (v: number, of: number) => { const p = of ? (v / of) * 100 : 0; return p && p < 0.1 ? '<0.1%' : `${p.toFixed(1)}%`; };
const Top = ({ text, children }: { text: string; children?: ReactNode }) => <div className="stop"><p className="soft">{text}</p><span>{children}</span></div>;
const Tool = ({ i, t, run, bad, off }: { i: IconName; t: string; run: () => void; bad?: boolean; off?: boolean }) => <button className={bad ? 'tbtn bad' : 'tbtn'} disabled={off} onClick={run}><Icon n={i} s={15} />{t}</button>;
const Bar = ({ v, of, sm }: { v: number; of: number; sm?: boolean }) => { const p = Math.min(100, (v / of) * 100); return <div className={`meter${sm ? ' sm' : ''}${p >= 80 ? ' bad' : p >= 50 ? ' warn' : ''}`}><i style={{ width: `${Math.max(p, v ? 0.6 : 0)}%` }} /></div>; };
/** A number against its free allowance. */
function Meter({ n, unit, side, v, of, note }: { n: string; unit: string; side: string; v: number; of: number; note: string }) {
  const p = (v / of) * 100;
  return <div className="scard"><div className="big"><b><Count>{n}</Count></b><span className="soft">{unit}</span><span className="soft lim">{side}</span></div><Bar v={v} of={of} /><div className="srow"><span>{p >= 100 ? 'Free limit reached' : p >= 80 ? 'Close to the free limit' : 'Below the free allowance'}</span><b>{pct(v, of)}</b></div><p>{note}</p></div>;
}
const Table = ({ head, rows, left = 1, bar }: { head: string[]; rows: ReactNode[][]; left?: number; /** the last column is a bar, left out on phones */ bar?: boolean }) => <div className="scroll" tabIndex={0} role="region" aria-label={head[0]}><table className={bar ? 'stab barred' : 'stab'}><thead><tr>{head.map((h, i) => <th key={h} className={i >= left ? 'n' : ''}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, k) => <td key={k} className={k >= left ? 'n' : ''}>{x}</td>)}</tr>)}</tbody></table></div>;
const Wait = ({ e, t, again }: { e: string | null; t: string; again: () => void }) => (e ? <><Err e={e} /><button onClick={again}>Try again</button></> : <><p className="soft">{t}</p><Loading as="rows" /></>);

export function Storage() {
  const { data, error, reload } = useApi<{ checked: number; databases: { code: string | null; name: string; bytes: number; tables: Record<string, number> }[] }>('storage');
  if (!data) return <Wait e={error} t="Checking storage…" again={reload} />;
  const recs = (d: { tables: Record<string, number> }) => Object.values(d.tables).reduce((a, n) => a + n, 0), all = data.databases.reduce((a, d) => a + d.bytes, 0);
  return <><Top text="Space used by the databases in Cloudflare, against its free allowance."><Tool i="refresh" t="Refresh" run={reload} /></Top>
    <h3>D1 databases</h3><Meter n={size(all)} unit="of 5 GB" side={count(data.databases.reduce((a, d) => a + recs(d), 0), 'record')} v={all} of={5 * GB} note="Accounts, settings and activity are in the central database. Each protected area has its own. The free plan allows 500 MB per database and 5 GB in all." />
    <Table bar head={['Database', 'Records', 'Size', 'Of 500 MB']} rows={data.databases.map((d) => [d.name, f(recs(d)), size(d.bytes), <Bar sm v={d.bytes} of={524288000} />])} /><p className="sfoot">Checked {manila(data.checked)}.</p></>;
}

interface Day { requests: number; stopped: number; cpu50: number; cpu99: number; rowsRead: number; rowsWritten: number }
interface Use { connected: boolean; today: string; start: string; checked: number; free: { requests: number; rowsRead: number; rowsWritten: number; cpuMs: number }; days: Record<string, Day>; scripts: Record<string, number>; top: { error?: string; rows: { what: string; q: string; runs: number; read: number }[] }; errors: { day: string; method: string; path: string; n: number; last: number; msg: string }[] }
const ms = (x: number) => `${!x ? '0' : x < 1 ? x.toFixed(2) : x < 10 ? x.toFixed(1) : Math.round(x)} ms`;
export function Usage() {
  const [fresh, setFresh] = useState(0), { data, error, reload } = useApi<Use>(`usage${fresh ? `?fresh=${fresh}` : ''}`), [token, setToken] = useState(''), { err, busy, run } = useRun();
  const again = () => setFresh(Date.now()), form = <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api('usage', 'PUT', { token }); setToken(''); again(); }); }}><Secret label="Cloudflare API token" auto="off" value={token} set={setToken} hint="Stored encrypted and never shown again." /><Err e={err} /><div className="end"><button className="primary" disabled={busy || !token.trim()}>{busy ? 'Checking…' : 'Connect'}</button></div></form>;
  if (!data) return error ? <><Wait e={error} t="" again={fresh ? again : reload} /><h3>Use another token</h3>{form}</> : <Wait e={null} t="Checking usage…" again={reload} />;
  const on = data.connected, t = on ? data.days[data.today] : null, F = data.free, name = (d: string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(data.today) - i * 864e5).toISOString().slice(0, 10)), scripts = Object.entries(data.scripts ?? {}).sort((a, b) => b[1] - a[1]);
  const errDay = (d: string) => data.errors.filter((e) => e.day === d).reduce((a, e) => a + e.n, 0), pages = [...new Set(data.errors.map((e) => `${e.method} ${e.path}`))].map((p) => { const all = data.errors.filter((e) => `${e.method} ${e.path}` === p); return { p, all, last: all.reduce((a, e) => (e.last > a.last ? e : a)) }; });
  return <><Top text="Today's use of the Cloudflare free plan, from Cloudflare's own count, and the errors of this system. Daily limits restart at 8:00 AM Philippine time."><Tool i="refresh" t="Refresh" run={again} /></Top>
    {t ? <><h3>Today, since 8:00 AM</h3>
      <Meter n={f(t.requests)} unit={`of ${f(F.requests)}`} side="Requests" v={t.requests} of={F.requests} note={`Every page and list opened in this system.${scripts.length > 1 ? ` Counts every Worker on this Cloudflare account: ${scripts.map(([k, n]) => `${k} ${f(n)}`).join(', ')}.` : ''}`} />
      <Meter n={f(t.rowsRead)} unit={`of ${f(F.rowsRead)}`} side="Database rows read" v={t.rowsRead} of={F.rowsRead} note="Rows looked at by pages, reports and the 15-minute checks. Over the limit, pages cannot load until 8:00 AM." />
      <Meter n={f(t.rowsWritten)} unit={`of ${f(F.rowsWritten)}`} side="Database rows written" v={t.rowsWritten} of={F.rowsWritten} note="Readings and records saved, and the activity log. Over the limit, nothing can be saved until 8:00 AM." />
      <Meter n={ms(t.cpu50)} unit={`usual, slowest 1%: ${ms(t.cpu99)}`} side="Processing time" v={t.cpu99} of={F.cpuMs} note="Processing time per request against the 10 ms limit, for the slowest 1% of requests. Cloudflare may stop a request that goes over it." />
      <div className={t.stopped ? 'scard bad' : 'scard'}><div className="big"><b>{f(t.stopped)}</b><span className="soft">of {f(t.requests)} requests</span><span className="soft lim">Stopped by Cloudflare</span></div><p>Requests that crashed or went over a limit, such as processing time.</p></div></>
      : <><h3>Today</h3><div className="scard"><div className="big"><b>Not connected</b><span className="soft lim">Cloudflare's usage count</span></div><p>To show the requests and database use, add an API token once. It can only read statistics.</p><ol><li>In Cloudflare, open <b>My Profile</b>, <b>API Tokens</b>, <b>Create Token</b>, then <b>Create Custom Token</b>.</li><li>Permission: <b>Account</b>, <b>Account Analytics</b>, <b>Read</b>.</li><li>Create it, copy the token and save it here.</li></ol></div>{form}</>}
    <h3>Errors in this system</h3>{pages.length ? <Table head={['Page', 'Today', '7 days', 'Last']} rows={pages.map(({ p, all, last }) => [<><code>{p}</code><small className="sub2">{last.msg}</small></>, f(all.filter((e) => e.day === data.today).reduce((a, e) => a + e.n, 0)), f(all.reduce((a, e) => a + e.n, 0)), manila(last.last)])} /> : <div className="scard"><p>No errors in the last 7 days.</p></div>}
    <h3>Last 7 days</h3>{on && <p className="soft">Rows read and written are database rows. Stopped: by Cloudflare. Errors: in this system.</p>}<Table head={['Day', ...(on ? ['Requests', 'Rows read', 'Written', 'Stopped'] : []), 'Errors']} rows={days.map((d) => { const x = on ? data.days[d] : null; return [<>{name(d)}{d === data.today && <span className="soft"> today</span>}</>, ...(on ? [f(x?.requests ?? 0), f(x?.rowsRead ?? 0), f(x?.rowsWritten ?? 0), f(x?.stopped ?? 0)] : []), f(errDay(d))]; })} />
    {t && <><h3>Top database reads today</h3>{data.top.error ? <div className="scard"><p>Could not read Cloudflare's count: {data.top.error}</p></div> : !data.top.rows.length ? <div className="scard"><p>No database reads counted yet today.</p></div> : <><p className="soft">The look-ups that read the most database rows since 8:00 AM. Runs: times it ran. Per run: rows read each time.</p><Table head={['What', 'Runs', 'Rows read', 'Per run', 'Share']} rows={data.top.rows.map((r) => [<><b>{r.what}</b><code className="sub2" title={r.q}>{r.q}</code></>, f(r.runs), f(r.read), f(r.read / Math.max(1, r.runs)), t.rowsRead ? pct(Math.min(r.read, t.rowsRead), t.rowsRead) : '–'])} /></>}</>}
    <p className="sfoot">{on ? `Cloudflare's count can be a few minutes behind and includes every Worker and database on this account. Administrators see a notice in Alerts when anything passes 80% of its free limit. Checked ${manila(data.checked)}.` : 'Days run from 8:00 AM to 8:00 AM Philippine time.'}</p>
    {on && <><Err e={err} /><div className="end left"><Tool i="trash" t="Remove token" off={busy} run={() => confirm('Remove the saved Cloudflare token?') && run(async () => { await api('usage', 'DELETE'); again(); })} /></div></>}</>;
}

const RESTORE = ['stations', 'instruments', 'events', 'data_requests', 'contacts', 'alerts', 'care_tasks', 'care_visits', 'care_photos', 'checks', 'report_texts', 'readings'], label = (t: string) => (TABLE_NAMES[t] ?? t).toLowerCase();
interface File1 { name: string; pa: string; made: string; tables: Record<string, Row[]> }
export function Backup({ c }: { c: Ctx }) {
  const bin = useApi<Row[]>('bin'), made = useApi<{ at: number; by: string; rows: number; bytes: number }[]>('backup?made=1'), b = useRun(), r = useRun(), x = useRun(), [step, setStep] = useState<{ t: string; n: number; of: number } | null>(null), [file, setFile] = useState<File1 | null>(null), [all, setAll] = useState(false);
  const down = () => b.run(async () => {
    const plan = await api<{ pa: string; tables: Record<string, number>; page: Record<string, number> }>('backup'), tables: Record<string, Row[]> = {}, of = Object.values(plan.tables).reduce((a, n) => a + n, 0); let n = 0;
    setStep({ t: 'Making the backup', n, of });
    for (const [t, want] of Object.entries(plan.tables)) {
      const got: Row[] = tables[t] = [];
      for (let p = 0; got.length < want; p++) { const l = got.at(-1), part = await api<Row[]>(t === 'readings' ? `backup?table=readings${l ? `&station=${l.station_id}&ts=${l.ts}` : ''}` : `backup?table=${t}&n=${p}`); if (!part.length) break; got.push(...part); n += part.length; setStep({ t: 'Making the backup', n, of }); }
    }
    const blob = new Blob([JSON.stringify({ kind: 'aws-backup', pa: plan.pa, made: new Date().toISOString(), tables })], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `aws-backup-${plan.pa}-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    await api('backup', 'POST', { pa: plan.pa, made: n, bytes: blob.size }); made.reload(); setStep(null);
    return `Backup downloaded: ${count(n, 'record')}.`;
  });
  const pick = (g?: File) => g && r.run(async () => { setFile(null); let j: any; try { j = JSON.parse(await g.text()); } catch { throw new Error('This is not a backup file of this system.'); } if (j?.kind !== 'aws-backup' || !j.tables) throw new Error('This is not a backup file of this system.'); if (j.pa !== c.area?.code) throw new Error(`This backup is of ${c.areas.find((p) => p.code === j.pa)?.name ?? j.pa}. Choose that protected area first.`); setFile({ name: g.name, ...j }); return ' '; });
  const restore = () => confirm(`Restore ${file!.name} into ${c.area?.name}? Records with the same number or time are replaced by those in the file. Records added since then stay.`) && r.run(async () => {
    const of = RESTORE.reduce((a, t) => a + (file!.tables[t]?.length ?? 0), 0); let n = 0; setStep({ t: 'Restoring', n, of });
    for (const t of RESTORE) { const rows = file!.tables[t] ?? [], by = t === 'report_texts' ? 2 : 1000; for (let i = 0; i < rows.length; i += by) { n += (await api<{ restored: number }>('backup', 'POST', { pa: file!.pa, table: t, rows: rows.slice(i, i + by) })).restored; setStep({ t: 'Restoring', n, of }); } }
    setStep(null); setFile(null); c.reload(); return `Restored ${count(n, 'record')}.`;
  });
  const busy = b.busy || r.busy, pickEl = useRef<HTMLInputElement>(null), list = bin.data ?? [], KIND: Record<string, string> = { events: 'Program', data_requests: 'Data request', contacts: 'Alert contact', instruments: 'Instrument' };
  return <><h3>Recycle bin</h3><p className="soft">Deleted records are kept here for 30 days, then removed for good.</p><Err e={bin.error} />
    <ul className="blist">{(all ? list : list.slice(0, 15)).map((e) => { const o = JSON.parse(e.row), left = Math.max(1, 30 - Math.floor((Date.now() / 1000 - e.deleted_at) / 86400)); return <li key={e.id}><span className="bico"><Icon n="db" s={16} /></span><div><b>{o.name ?? o.requester ?? 'Entry'}</b><small>{o.kind === 'disaster' ? 'Disaster' : KIND[e.tbl] ?? 'Record'}, deleted by {e.deleted_by || 'someone'}, {manila(e.deleted_at)}, {count(left, 'day')} left</small></div>
      <span className="acts"><button className="tbtn" disabled={x.busy} onClick={() => x.run(async () => { await api(`bin/${e.id}`, 'POST', {}); bin.reload(); return 'Record restored.'; })}><Icon n="refresh" s={15} />Restore</button><button className="danger" disabled={x.busy} onClick={() => confirm('Delete this record for good?') && x.run(async () => { await api(`bin/${e.id}`, 'DELETE'); bin.reload(); return 'Deleted for good.'; })}>Delete now</button></span></li>; })}
      {bin.data && !list.length && <li className="none1"><Icon n="trash" s={16} />The recycle bin is empty.</li>}{!all && list.length > 15 && <li><button className="tbtn" onClick={() => setAll(true)}>Show all {list.length}</button></li>}</ul>{x.note}
    <div className="shd"><h3>Backups</h3><span><Tool i="upload" t="Restore from a file" off={busy} run={() => pickEl.current!.click()} /><Tool i="box" t="Back up now" off={busy} run={down} /></span><input ref={pickEl} type="file" accept=".json" hidden aria-label="Backup file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></div>
    <p className="soft">Saves the readings, records, report texts and contacts of this protected area in one file on your computer. Passwords and keys are not included.</p>
    {file && <div className="box"><b>{file.name}</b><p className="soft">Made {manila(Date.parse(file.made) / 1000)}: {Object.entries(file.tables).filter(([, y]) => y.length).map(([t, y]) => `${f(y.length)} ${label(t)}`).join(', ')}</p><button className="primary" disabled={busy} onClick={restore}>Restore</button></div>}
    {b.err || b.msg ? b.note : null}{r.err || r.msg.trim() ? r.note : null}
    <ul className="blist">{busy && step && <li><span className="bico"><Icon n="box" s={16} /></span><div><b>{step.t}</b><small>{f(step.n)} of {f(step.of)} records</small><Bar sm v={step.n} of={step.of || 1} /></div></li>}
      {made.data?.map((m) => <li key={m.at}><span className="bico"><Icon n="box" s={16} /></span><div><b>Backup of {c.area?.name}</b><small>{manila(m.at)}, {count(m.rows, 'record')}, {size(m.bytes)}, by {m.by}</small></div></li>)}{made.data && !made.data.length && !busy && <li className="none1"><Icon n="box" s={16} />No backup has been made yet.</li>}</ul>
    <p className="sfoot">The list shows the last 10 backups of this protected area. The files are where you saved them.</p></>;
}

export function Activity({ c }: { c: Ctx }) {
  const [rows, setRows] = useState<LogRow[] | null>(null), [more, setMore] = useState(false), [q, setQ] = useState(''), [find, setFind] = useState(''), { err, msg, busy, run } = useRun(), turn = useRef(0);
  const get = (limit: number, before = 0) => api<{ rows: LogRow[]; more: boolean }>(`activity?limit=${limit}&q=${encodeURIComponent(find)}${before ? `&before=${before}` : ''}`), area = (p: string | null) => p && (c.areas.find((a) => a.code === p)?.name ?? p);
  const load = (before = 0) => run(async () => { const me = ++turn.current, j = await get(100, before); if (me !== turn.current) return ' '; setRows((old) => (before ? [...(old ?? []), ...j.rows] : j.rows)); setMore(j.more); return ' '; });
  useEffect(() => { const t = setTimeout(() => setFind(q.trim()), 400); return () => clearTimeout(t); }, [q]);
  useEffect(() => { load(); }, [find]);
  const extra = (r: LogRow) => [r.detail, ['import', 'backup_restore'].includes(r.action) ? count(r.n, r.action === 'import' ? 'reading' : 'record') : r.n > 1 ? `${r.n} times` : null].filter(Boolean).join(', ');
  const csv = () => run(async () => {
    const all: LogRow[] = []; for (let m = true, at = 0; m && all.length < 20000;) { const j = await get(500, at); all.push(...j.rows); m = j.more && j.rows.length > 0; at = all.at(-1)?.id ?? 0; }
    const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; }, a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + [['Date', 'Name', 'Action', 'Table', 'Record', 'Protected area', 'Detail'], ...all.map((r) => [new Date((r.at + 28800) * 1000).toISOString().slice(0, 16).replace('T', ' '), r.who, ACTIONS[r.action] ?? r.action, r.tbl && (TABLE_NAMES[r.tbl] ?? r.tbl), r.record, area(r.pa), extra(r)])].map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `aws-activity-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    return `Exported ${count(all.length, 'entry', 'entries')}.`;
  });
  const clear = () => { const t = prompt('This deletes every entry of the activity log for good. Export CSV first if you need a copy.\n\nType DELETE to confirm.'); if (t === null) return; run(async () => { if (t.trim() !== 'DELETE') throw new Error('Nothing was deleted. Type DELETE in capital letters to confirm.'); const j = await api<{ deleted: number }>('activity', 'DELETE', { confirm: 'DELETE' }), k = await get(100); setRows(k.rows); setMore(k.more); return `Deleted ${count(j.deleted, 'entry', 'entries')}.`; }); };
  return <><Top text="Who signed in, added, imported, edited or deleted what, and when. Entries older than 12 months are deleted by themselves. Export them first if you need a copy."><Tool i="download" t="Export CSV" off={busy || !rows?.length} run={csv} /><Tool i="trash" t="Delete all" bad off={busy || !rows?.length} run={clear} /></Top>
    <label className="find"><Icon n="search" s={16} /><input type="search" placeholder="Filter by person, action, table or protected area" aria-label="Filter the activity log" value={q} onChange={(e) => setQ(e.target.value)} /></label><Err e={err} />{msg.trim() && <p role="status">{msg}</p>}
    <ul className="blist alog">{rows?.map((r) => <li key={r.id} className={['delete', 'purge', 'audit_clear', 'pa_delete', 'user_delete'].includes(r.action) ? 'del' : ''}><div><b>{r.who || 'Someone'}</b> {ACTIONS[r.action] ?? r.action}{r.tbl && <> <b>{TABLE_NAMES[r.tbl] ?? r.tbl}</b></>}{r.record && ['import', 'sync', 'station_update', 'station_create', 'station_delete', 'report'].includes(r.action) && <> <b>{r.record}</b></>}{[extra(r), area(r.pa)].filter(Boolean).map((t) => <span className="soft" key={t}> · {t}</span>)}</div><time>{manila(r.at)}</time></li>)}{rows && !rows.length && <li className="none1"><Icon n="clock" s={16} />{find ? 'No activity matches.' : 'No activity yet.'}</li>}{!rows && !err && <li className="none1">Loading…</li>}</ul>
    {more && <div className="end mid"><button disabled={busy} onClick={() => load(rows!.at(-1)!.id)}>Load more</button></div>}</>;
}
