import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons.tsx';
import { api, may, mayEdit, useApi, type Row } from './api.ts';

export const Err = ({ e }: { e: string | null }) => (e ? <p className="err" role="alert">{e}</p> : null);
export const Head = ({ t, sub }: { t: string; sub?: string }) => <div className="head"><div><h1>{t}</h1>{sub && <p className="soft">{sub}</p>}</div></div>;
export const Tbl = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;

/** With `sub`, the window has a line under the title and an X. */
export function Modal({ title, sub, close, children }: { title: string; sub?: string; close: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => { el.current!.showModal(); }, []);
  return <dialog ref={el} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }}>{sub === undefined ? <div className="row"><h2>{title}</h2><button onClick={close}>Close</button></div> : <div className="row mhead"><div><h2>{title}</h2><p className="soft">{sub}</p></div><button className="iconb" aria-label="Close" onClick={close}><Icon n="x" /></button></div>}{children}</dialog>;
}

export type Field = [name: string, label: string, type?: 'date' | 'long' | 'number' | 'check' | string[]];
export function Form({ fields, init = {}, onSave, button = 'Add', cancel }: { fields: Field[]; init?: Row; onSave: (v: Row) => Promise<void>; button?: string; cancel?: () => void }) {
  const [v, set] = useState<Row>(init), [err, setErr] = useState<string | null>(null), [ok, setOk] = useState(false);
  return <form onSubmit={async (e) => { e.preventDefault(); setErr(null); setOk(false); try { await onSave(v); setOk(true); if (button === 'Add') set(init); } catch (x: any) { setErr(x.message); } }}><div className="form">{fields.map(([n, l, t]) => { const on = (x: any) => set({ ...v, [n]: x });
    return <label key={n} className={t === 'long' ? 'wide' : ''}>{l}{Array.isArray(t) ? <select value={v[n] ?? t[0]} onChange={(e) => on(e.target.value)}>{t.map((o) => <option key={o}>{o}</option>)}</select> : t === 'long' ? <textarea rows={2} value={v[n] ?? ''} onChange={(e) => on(e.target.value)} /> : t === 'check' ? <input type="checkbox" checked={!!v[n]} onChange={(e) => on(e.target.checked ? 1 : 0)} /> : <input type={t ?? 'text'} step="any" value={v[n] ?? ''} onChange={(e) => on(t === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />}</label>; })}</div><Err e={err} /><div className="end">{ok && <span role="status">Saved</span>}{cancel && <button type="button" onClick={cancel}>Cancel</button>}<button className="primary">{button}</button></div></form>;
}
export function List({ table, station, fields, extra = {}, only, show, onChange, add = 'Add an entry' }: { add?: string; table: string; station?: string; fields: Field[]; extra?: Row; only?: (r: Row) => boolean; show: (r: Row) => ReactNode; onChange?: () => void }) {
  const { data, error, reload } = useApi<Row[]>(table + (station ? `?station=${station}` : '')), [msg, setMsg] = useState(''), [adding, setAdding] = useState(false), [ed, setEd] = useState<Row | null>(null), edit = mayEdit(table), del = may('DELETE', table);
  return <><Err e={error} />{data && !data.some(only ?? (() => true)) && <p className="soft">Nothing recorded yet.</p>}<ul className="list">{(data ?? []).filter(only ?? (() => true)).map((r) => <li key={r.id}>{ed?.id === r.id ? <Form fields={fields} init={Object.fromEntries(fields.map(([k]) => [k, r[k]]))} button="Save" cancel={() => setEd(null)} onSave={async (v) => { await api(`${table}/${r.id}`, 'PUT', v); setEd(null); reload(); onChange?.(); }} /> : <><span>{show(r)}</span>{(edit || del) && <span className="acts">{table === 'contacts' && <button onClick={() => api(`test-contact/${r.id}`, 'POST', {}).then(() => setMsg('Test sent'), (e) => setMsg(e.message))}>Send test</button>}{edit && <button onClick={() => setEd(r)}>Edit</button>}{del && <button onClick={() => confirm('Remove this entry? An administrator can bring it back from the recycle bin for 30 days.') && api(`${table}/${r.id}`, 'DELETE').then(() => { reload(); onChange?.(); }, (e) => setMsg(e.message))}>Remove</button>}</span>}</>}</li>)}</ul>{msg && <p role="status">{msg}</p>}
    {edit && !adding && <p><button onClick={() => setAdding(true)}>{add}</button></p>}{edit && adding && <Form cancel={() => setAdding(false)} fields={fields} init={extra} onSave={async (v) => { await api(table, 'POST', { ...v, ...extra }); reload(); onChange?.(); }} />}</>;
}

const EVENT: Field[] = [['name', 'Name'], ['date_from', 'From', 'date'], ['date_to', 'To', 'date'], ['location', 'Location'], ['description', 'Description', 'long']];
const when = (r: Row) => `${r.date_from}${r.date_to ? ' to ' + r.date_to : ''}`;
export type RecordKind = 'disasters' | 'programs' | 'requests' | 'instruments';
export const RECORD_TITLES: Record<RecordKind, string> = { disasters: 'Natural and human-induced disasters', programs: 'Programs, activities and projects', requests: 'Data requests', instruments: 'Instruments' };
export const RECORD_FIELDS: Record<RecordKind, Field[]> = {
  disasters: [...EVENT, ['affected', 'Individuals affected'], ['cost', 'Estimated cost of damages']],
  programs: [...EVENT, ['organizer', 'Organizer'], ['status', 'Status']],
  requests: [['date', 'Date', 'date'], ['requester', 'Agency, office or person'], ['data', 'Data requested'], ['purpose', 'Use of the data']],
  instruments: [['name', 'Instrument'], ['location', 'Location'], ['installed_on', 'Date installed', 'date'], ['status', 'Status'], ['purpose', 'Purpose', 'long']],
};
/** One editor per record type, used by Settings and the report page. */
export function RecordEditor({ kind, station, onChange }: { kind: RecordKind; station: string; onChange?: () => void }) {
  const p = { station, onChange };
  if (kind === 'disasters') return <List {...p} table="events" extra={{ station_id: station, kind: 'disaster' }} only={(r) => r.kind === 'disaster'} show={(r) => <><b>{r.name}</b> {when(r)}</>} fields={RECORD_FIELDS.disasters} />;
  if (kind === 'programs') return <List {...p} table="events" extra={{ station_id: station, kind: 'program' }} only={(r) => r.kind === 'program'} show={(r) => <><b>{r.name}</b> {when(r)}</>} fields={RECORD_FIELDS.programs} />;
  if (kind === 'requests') return <List {...p} table="data_requests" extra={{ station_id: station }} show={(r) => <><b>{r.requester}</b> {r.date}: {r.data}</>} fields={RECORD_FIELDS.requests} />;
  return <List {...p} table="instruments" add="Add an instrument" extra={{ station_id: station }} show={(r) => <><b>{r.name}</b><br /><span className="soft">{[r.status, r.location, r.installed_on && `installed ${r.installed_on}`].filter(Boolean).join(' · ')}</span></>} fields={RECORD_FIELDS.instruments} />;
}
