import { useState } from 'react';
import { api, useApi } from './api.ts';
import { Icon } from './icons.tsx';
import { count, useRun } from './settings.tsx';
import { Err } from './ui.tsx';
import type { DriveState } from '../shared/photos.ts';

const TREE = `LBPL
└ Station Care
  └ 2026
    └ 12 December
      ├ Lidlidda_2026-12-04_1.jpg
      └ Lidlidda_2026-12-04_2.jpg`;
/** Settings, Google Drive: where the photos of station visits are kept */
export function DriveSet() {
  const { data, error, reload } = useApi<DriveState>('drive'), [root, setRoot] = useState<string | null>(null), [file, setFile] = useState<{ name: string; text: string } | null>(null), [change, setChange] = useState(false), r = useRun(), s = useRun();
  if (!data) return <><Err e={error} />{!error && <p className="soft">Loading…</p>}</>;
  const on = !!data.email && !!data.root, form = !on || change, link = root ?? data.root;
  const save = () => r.run(async () => { const d = await api<DriveState>('drive', 'PUT', { root: link, ...(file ? { key: file.text } : {}) }); setFile(null); setRoot(null); setChange(false); reload(); return `Connected to ${d.name}. Photos can be added now.`; });
  const scan = () => s.run(async () => { const x = await api<{ added: number; removed: number; noVisit: number; noDate: number; full: number }>('drive/scan', 'POST', {}), out = [x.added && `${count(x.added, 'photo')} added`, x.removed && `${count(x.removed, 'photo')} deleted in Drive removed`, x.noVisit && `${count(x.noVisit, 'photo')} skipped, no visit recorded on that date`, x.noDate && `${count(x.noDate, 'photo')} skipped, no date in the name`, x.full && `${count(x.full, 'photo')} skipped, the visit is full`].filter(Boolean); return out.length ? `${out.join('. ')}.` : 'Everything is up to date.'; });
  return <><p className="soft">Photos of station visits are kept in a shared drive of your office, not in the database.</p>
    {on && <section className="zlog"><div className="line-r"><span><b><i className="dot-ok" />{data.name}</b><small>{data.email}</small></span>{!change && <button onClick={() => setChange(true)}>Change</button>}</div></section>}
    {form && <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="f"><span className="lb">Key file{data.email && !file ? ', saved' : ''}</span><span className="acts"><label className="btn">{file || data.email ? 'Choose another file' : 'Choose file'}<input type="file" accept=".json,application/json" aria-label="Key file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) r.run(async () => { if (f.size > 20000) throw new Error('This is not the key file. It ends in .json and comes from Google Cloud.'); setFile({ name: f.name, text: await f.text() }); return 'File ready. Select Save and test.'; }); }} /></label></span><small>{file ? file.name : 'The .json file from step 3. Stored encrypted and never shown again.'}</small></div>
      <label className="f"><span>Link of the shared drive</span><input value={link} placeholder="drive.google.com/drive/folders/…" autoComplete="off" onChange={(e) => setRoot(e.target.value)} /></label>
      <details className="how" open={!data.email}><summary>How do I connect it?</summary><ol><li>In Google Drive, open <b>Shared drives</b>, select <b>New</b> and name it AWS.</li><li>In <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noreferrer">Google Cloud, Service Accounts</a>, open the account that BMS already uses. Without one, create a project, turn on the <b>Google Drive API</b> and create a service account with no role.</li><li>Open <b>Keys</b>, <b>Add key</b>, <b>Create new key</b>, <b>JSON</b>. A file downloads. Keep it private.</li><li>In the shared drive AWS, open <b>Manage members</b> and add the email of that account as <b>Content manager</b>.</li><li>Choose the file above, paste the link of the shared drive and select <b>Save and test</b>. Then delete the downloaded file.</li></ol></details>
      <Err e={r.err} /><div className="end">{r.msg && <span role="status">{r.msg}</span>}{change && <><button type="button" className="danger" disabled={r.busy} onClick={() => confirm('Disconnect Google Drive? The photos stay in the drive, but the app cannot show them until it is connected again.') && r.run(async () => { await api('drive', 'DELETE'); setChange(false); setRoot(null); reload(); return 'Disconnected'; })}>Disconnect</button><button type="button" onClick={() => { setChange(false); setFile(null); setRoot(null); }}>Cancel</button></>}<button className="primary" disabled={r.busy || !link.trim() || (!file && !data.email)}>{r.busy ? 'Testing…' : 'Save and test'}</button></div></form>}
    {!form && r.msg && <p role="status">{r.msg}</p>}
    {on && !change && <><section className="zlog"><div className="line-r"><span><b>Check Drive</b><small>Adds photos copied straight into the shared drive, and removes those deleted there.</small></span><button disabled={s.busy} onClick={scan}>{s.busy ? 'Checking…' : 'Check now'}</button></div>{!s.busy && s.note}</section>
      <h3 className="seth"><Icon n="box" s={16} />Folders and names</h3><pre className="dtree">{TREE}</pre><p className="soft">The app makes the folders and names by itself. To copy old photos in, record the visit first, then put the date of the visit in the name of each file.</p></>}</>;
}
