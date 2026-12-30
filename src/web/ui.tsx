import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, mayEdit, useApi, type Row } from './api.ts';

export const Err = ({ e }: { e: string | null }) => (e ? <p className="err" role="alert">{e}</p> : null);
export const Head = ({ t, sub }: { t: string; sub?: string }) => <div className="head"><div><h1>{t}</h1>{sub && <p className="soft">{sub}</p>}</div></div>;
export const Tbl = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => { el.current!.showModal(); }, []);
  return <dialog ref={el} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }}><div className="row"><h2>{title}</h2><button onClick={close}>Close</button></div>{children}</dialog>;
}

export type Field = [name: string, label: string, type?: 'date' | 'long' | 'number' | 'check' | string[]];
export function Form({ fields, init = {}, onSave, button = 'Add' }: { fields: Field[]; init?: Row; onSave: (v: Row) => Promise<void>; button?: string }) {
  const [v, set] = useState<Row>(init), [err, setErr] = useState<string | null>(null), [ok, setOk] = useState(false);
  return <form onSubmit={async (e) => { e.preventDefault(); setErr(null); setOk(false); try { await onSave(v); setOk(true); if (button === 'Add') set(init); } catch (x: any) { setErr(x.message); } }}><div className="form">{fields.map(([n, l, t]) => { const on = (x: any) => set({ ...v, [n]: x });
    return <label key={n} className={t === 'long' ? 'wide' : ''}>{l}{Array.isArray(t) ? <select value={v[n] ?? t[0]} onChange={(e) => on(e.target.value)}>{t.map((o) => <option key={o}>{o}</option>)}</select> : t === 'long' ? <textarea rows={2} value={v[n] ?? ''} onChange={(e) => on(e.target.value)} /> : t === 'check' ? <input type="checkbox" checked={!!v[n]} onChange={(e) => on(e.target.checked ? 1 : 0)} /> : <input type={t ?? 'text'} step="any" value={v[n] ?? ''} onChange={(e) => on(t === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />}</label>; })}</div><button className="primary">{button}</button> {ok && <span role="status">Saved</span>}<Err e={err} /></form>;
}
export function List({ table, station, fields, extra = {}, only, show, onChange }: { table: string; station?: string; fields: Field[]; extra?: Row; only?: (r: Row) => boolean; show: (r: Row) => ReactNode; onChange?: () => void }) {
  const { data, error, reload } = useApi<Row[]>(table + (station ? `?station=${station}` : '')), [msg, setMsg] = useState(''), [adding, setAdding] = useState(false), edit = mayEdit(table);
  return <><Err e={error} />{data && !data.some(only ?? (() => true)) && <p className="soft">Nothing recorded yet.</p>}<ul className="list">{(data ?? []).filter(only ?? (() => true)).map((r) => <li key={r.id}><span>{show(r)}</span>{edit && <span>{table === 'contacts' && <button onClick={() => api(`test-contact/${r.id}`, 'POST', {}).then(() => setMsg('Test sent'), (e) => setMsg(e.message))}>Send test</button>} <button onClick={() => confirm('Remove this entry?') && api(`${table}/${r.id}`, 'DELETE').then(() => { reload(); onChange?.(); }, (e) => setMsg(e.message))}>Remove</button></span>}</li>)}</ul>{msg && <p role="status">{msg}</p>}
    {edit && !adding && <p><button onClick={() => setAdding(true)}>Add an entry</button></p>}{edit && adding && <Form fields={fields} init={extra} onSave={async (v) => { await api(table, 'POST', { ...v, ...extra }); reload(); onChange?.(); }} />}</>;
}

const EVENT: Field[] = [['name', 'Name'], ['date_from', 'From', 'date'], ['date_to', 'To', 'date'], ['location', 'Location'], ['description', 'Description', 'long']];
const when = (r: Row) => `${r.date_from}${r.date_to ? ' to ' + r.date_to : ''}`;
export type RecordKind = 'disasters' | 'programs' | 'requests' | 'instruments';
export const RECORD_TITLES: Record<RecordKind, string> = { disasters: 'Natural and human-induced disasters', programs: 'Programs, activities and projects', requests: 'Data requests', instruments: 'Instruments' };
/** One editor per record type, used by the Records page and by the report page. */
export function RecordEditor({ kind, station, onChange }: { kind: RecordKind; station: string; onChange?: () => void }) {
  const p = { station, onChange };
  if (kind === 'disasters') return <List {...p} table="events" extra={{ station_id: station, kind: 'disaster' }} only={(r) => r.kind === 'disaster'} show={(r) => <><b>{r.name}</b> {when(r)}</>} fields={[...EVENT, ['affected', 'Individuals affected'], ['cost', 'Estimated cost of damages']]} />;
  if (kind === 'programs') return <List {...p} table="events" extra={{ station_id: station, kind: 'program' }} only={(r) => r.kind === 'program'} show={(r) => <><b>{r.name}</b> {when(r)}</>} fields={[...EVENT, ['organizer', 'Organizer'], ['status', 'Status']]} />;
  if (kind === 'requests') return <List {...p} table="data_requests" extra={{ station_id: station }} show={(r) => <><b>{r.requester}</b> {r.date}: {r.data}</>} fields={[['date', 'Date', 'date'], ['requester', 'Agency, office or person'], ['data', 'Data requested'], ['purpose', 'Use of the data']]} />;
  return <List {...p} table="instruments" extra={{ station_id: station }} show={(r) => <><b>{r.name}</b> {r.status}</>} fields={[['name', 'Instrument'], ['location', 'Location'], ['installed_on', 'Date installed', 'date'], ['status', 'Status'], ['purpose', 'Purpose', 'long']]} />;
}
