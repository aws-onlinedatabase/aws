/** The promotional video is kept in the central database in parts, because a database row holds at most 2 MB. */
export const PART = 768 * 1024, MAX_VIDEO = 40 * 1024 * 1024;
export type Kind = 'wide' | 'tall';
export interface Video { at: number; size: number; type: string; name: string }
export type Videos = Partial<Record<Kind, Video>>;
export const partsOf = (size: number) => Math.ceil(size / PART);
/** The videos that come with the app, in files of 1 MB. They are sent from the Cloudflare location nearest to the visitor; a video uploaded in Settings comes from the database, which is far away. `at` is the upload they replace. */
export const FILE_PART = 1024 * 1024;
export const WITH_APP: Record<Kind, { at: number; size: number }> = { wide: { at: 1798642090647, size: 14608933 }, tall: { at: 1798642093098, size: 15513729 } };
/** What to send for a Range header: at most `most` parts. null = the whole file. */
export function slice(range: string | null, size: number, part = PART, most = Infinity): { from: number; to: number } | 'bad' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec((range ?? '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? +m[1] : Math.max(0, size - +m[2]), last = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  return from >= size || from > last ? 'bad' : { from, to: Math.min(last, (Math.floor(from / part) + most) * part - 1) };
}
