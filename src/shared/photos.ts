/** Photos that one visit can have */
export const MAX_PHOTOS = 10;
/** Photo boxes on one page of the monthly report */
export const ON_PAGE = 6;
export const MAX_PHOTO = 8 * 1024 * 1024;
export interface Photo { uid: string; visit_id: number; caption: string | null }
export interface DriveState { /** of the service account */ email: string | null; root: string; name: string }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Safe for a file name: no slashes or hidden characters, single spaces */
export const clean = (s: string, n = 80) => s.replace(/[/\\:*?"<>|\x00-\x1f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, n).trim();
/** LBPL / Station Care / 2026 / 12 December */
export const folderOf = (pa: string, date: string) => [pa, 'Station Care', date.slice(0, 4), `${date.slice(5, 7)} ${MONTHS[+date.slice(5, 7) - 1]}`];
export const fileOf = (station: string, date: string, n: number) => `${clean(station)}_${date}_${n}.jpg`;
/** What the name of a file says: "Lidlidda_2026-12-04_2.jpg" is photo 2 of the visit of December 4. The number may be left out. */
export function readName(name: string): { station: string; date: string; n: number | null } | null {
  const m = /^(?:(.*?)[ _-]+)?(20\d\d-\d\d-\d\d)(?:[ _-]+\(?(\d{1,2})\)?)?\.[a-z]{3,4}$/i.exec(name.trim());
  return m && !Number.isNaN(Date.parse(m[2])) ? { station: m[1] ?? '', date: m[2], n: m[3] ? +m[3] : null } : null;
}
/** The ID in a link of Google Drive, or the ID itself */
export const driveId = (v: string) => { const id = v.trim().replace(/^.*\/folders\//, '').replace(/[/?#].*$/, ''); return /^[\w-]{10,80}$/.test(id) ? id : null; };
