import type { Form } from './monthly.ts';
/** Days after the end of a quarter by which the report is due, until an administrator sets another number. */
export const DUE_DAYS = 15;
/** Submitted, or downloaded with nothing missing. */
export const finished = (r: ReportState) => !!r.submitted || r.downloaded?.left === 0;
export const isQuarter = (p: string) => /^20\d\d-Q[1-4]$/.test(p);
export const quarterOf = (day: string) => `${day.slice(0, 4)}-Q${Math.ceil(+day.slice(5, 7) / 3)}`;
export function moveQuarter(p: string, n: number): string { const k = +p.slice(0, 4) * 4 + +p[6] - 1 + n; return `${Math.floor(k / 4)}-Q${(k % 4) + 1}`; }
/** The last quarter that is over: its report is the one to work on. */
export const lastQuarter = (today: string) => moveQuarter(quarterOf(today), -1);
export function dueDay(p: string, days: number): string { return new Date(Date.UTC(+p.slice(0, 4), +p[6] * 3, days)).toISOString().slice(0, 10); }
export const quarterName = (p: string) => `${['1st', '2nd', '3rd', '4th'][+p[6] - 1]} quarter ${p.slice(0, 4)}`;
/** `left` counts the details still missing when the file was made. */
export interface ReportState { downloaded?: { at: number; by: string; left: number }; submitted?: { at: number; by: string } }
/** The words that start a paragraph in italics */
export const LEAD = /^(Analysis and interpretation|Implication):\s*/;
export type Signers = Pick<Form, 'by' | 'byRole' | 'reviewed' | 'reviewedRole' | 'noted' | 'notedRole'> & { by2: string; by2Role: string };
/** The names of this report. Until they are set, the ones of the monthly report are used. */
export function signers(saved: Record<string, string>): Signers {
  const v = JSON.parse(saved.signs ?? saved.monthly_form ?? '{}') as Partial<Signers>, at = (k: keyof Signers) => v[k] ?? '';
  return { by: at('by'), byRole: at('byRole'), by2: at('by2'), by2Role: at('by2Role'), reviewed: at('reviewed'), reviewedRole: at('reviewedRole'), noted: at('noted'), notedRole: at('notedRole') };
}
