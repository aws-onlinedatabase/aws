/** The promotional video is kept in the central database in parts, because a database row holds at most 2 MB. */
export const PART = 768 * 1024, MAX_VIDEO = 40 * 1024 * 1024;
export type Kind = 'wide' | 'tall';
export interface Video { at: number; size: number; type: string; name: string }
export type Videos = Partial<Record<Kind, Video>>;
export const partsOf = (size: number) => Math.ceil(size / PART);
/** What to send for a Range header: at most to the end of one part, so each request reads one row. null = the whole file. */
export function slice(range: string | null, size: number): { from: number; to: number } | 'bad' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec((range ?? '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? +m[1] : Math.max(0, size - +m[2]), last = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  return from >= size || from > last ? 'bad' : { from, to: Math.min(last, (Math.floor(from / PART) + 1) * PART - 1) };
}
