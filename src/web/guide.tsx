import { useState, type ReactNode } from 'react';
import { mayEdit, session } from './api.ts';
import { Modal } from './ui.tsx';

type Step = [title: string, text: ReactNode];
interface Part { id: string; name: string; ok: () => boolean; steps: Step[] }
const admin = () => session.me?.role === 'admin';
/** The steps name the buttons as they are written in the app. Change them together. */
export const GUIDE: Part[] = [
  { id: 'start', name: 'Basics', ok: () => true, steps: [
    ['Look at the station', <><b>Overview</b> shows if the station is online, its battery and signal, the latest weather and the best time for field work. The small lines show the last 24 hours.</>],
    ['Check what needs attention', <>Tap the <b>bell</b> at the top. It lists the open problems of the station, such as a weak signal or low battery.</>],
    ['Get alerts on your phone', <><b>Settings</b>, <b>Notifications</b>. Turn on alerts for this device and choose the kinds you want. Do this on each phone or computer.</>],
    ['Study the data', <><b>Analysis</b>. Choose the period, then a measurement. Each graph says what the values mean. The download icon saves it as a picture.</>],
    ['See the month at a glance', <>Open <b>Calendar</b>. On a phone it is under <b>More</b>. Each day shows its rain and its highest and lowest temperature. Marks show a dangerous heat index or a strong wind. Tap a day for the rest.</>],
    ['Check unusual readings', <><b>Analysis</b>. An amber dot marks a measurement with a reading that looks wrong. <b>Leave out</b> takes it out of the graphs and the report, and <b>It is real</b> keeps it. You can undo both. The value is never deleted.</>],
    ['Compare two measurements', <><b>Analysis</b>, <b>Compare</b>. It shows how strongly the two move together, when it happened and what it means.</>],
    ['Install the app', <>Tap your initials at the top, then <b>Install app</b>. It opens from your home screen like other apps.</>],
  ] },
  { id: 'data', name: 'Data and report', ok: () => mayEdit('events') || mayEdit('report-texts'), steps: [
    ['Bring in the readings', <>Where the ZENTRA sync is on, the readings arrive by themselves. If not, open <b>Database</b>, <b>Zentra</b>, then the <b>Import CSV</b> icon and choose the file from ZENTRA Cloud. Importing the same file twice does not create duplicates.</>],
    ['Care for the station', <>Open <b>Maintenance</b>. The table shows what was done in each month of a quarter, and what was missed. Tap the circle of a task when it is done, or <b>Record a visit</b>. Under <b>Reminder</b>, set the days and the time, like an alarm clock. It stops for the month once a visit is recorded. Photos can be added to each visit.</>],
    ['Record the events', <><b>Database</b>. Add the disasters, the programs, activities and projects, and the data requests of the quarter. They go into the report.</>],
    ['Open the report', <><b>Report</b>. Choose the year and the quarter, or <b>Year</b>. The tables and graphs are filled in from the readings.</>],
    ['Complete what is missing', <>Under <b>Report parts</b>, a yellow dot marks a detail that is left. Tap it to write it. Each graph has its own analysis and implication, and you can change the text. Set the names under <b>Signatures</b> once. Photos of the visits in <b>Maintenance</b> are added by themselves. If the AI Assistant is on, it can write a draft for some parts. Read and correct the draft before you approve it.</>],
    ['Download the report', <>Untick the parts you do not need, then <b>Generate Word</b>. Check the file before you submit it, then tap <b>Mark as submitted</b>.</>],
    ['Send the monthly report', <><b>Report</b>, <b>Monthly</b>. The visit from <b>Maintenance</b>, the condition of the station and the weather of the month before are filled in. Set the names once, tap <b>Generate Word</b>, then check the file. Photos of the visit are added by themselves. Without Google Drive, paste them on the last page.</>],
  ] },
  { id: 'admin', name: 'Admin', ok: admin, steps: [
    ['Choose the protected area', <>Choose it when the app opens. To change it, click its name at the top on a computer, or the <b>Area</b> button on a phone.</>],
    ['Change the protected area', <>For accounts that see all of them. On a phone, tap <b>More</b>, then the name at the top. On a computer, click its name at the top of the page. The app opens the last one you used.</>],
    ['Connect the logger', <><b>Settings</b>, <b>ZENTRA</b>. Type the logger serial and the ZENTRA Cloud API key, then <b>Connect</b>. The status check and the data sync have their own schedule.</>],
    ['Set the alerts', <><b>Settings</b>, <b>Alerts</b>. Choose when a battery, signal or tilt becomes a problem, and who receives the message.</>],
    ['Add the boundary', <><b>Settings</b>, <b>Map</b>. Upload the GeoJSON or KML file of the protected area.</>],
    ['Add the users', <><b>Settings</b>, <b>Users</b>. Give each one an account type and a protected area, then send the invitation link. They open it and set their own password. The link works once, for 7 days. <b>Role Manager</b> sets what each type can do.</>],
    ['Keep a backup', <><b>Settings</b>, <b>Backup & Restore</b>. Download a copy of each protected area, best after every quarterly report.</>],
    ['Watch the free limits', <><b>Settings</b>, <b>Usage</b> shows how much of the free daily limit is used.</>],
  ] },
];
export function Guide({ close }: { close: () => void }) {
  const parts = GUIDE.filter((p) => p.ok()), [at, setAt] = useState('start'), p = parts.find((x) => x.id === at) ?? parts[0];
  return <Modal title="User guide" close={close}>{parts.length > 1 && <div className="utabs" role="tablist">{parts.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x === p} onClick={() => setAt(x.id)}>{x.name}</button>)}</div>}
    <ol className="gsteps" key={p.id}>{p.steps.map(([t, d]) => <li key={t}><div><b>{t}</b><p>{d}</p></div></li>)}</ol></Modal>;
}
