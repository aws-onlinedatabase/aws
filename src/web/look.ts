/** The colour and theme each person chose in Settings, kept on this device only. */
export const ACCENTS: [name: string, hex: string][] = [['Logo', ''], ['Blue', '#2563eb'], ['Green', '#1d6b43'], ['Purple', '#6d4bd8'], ['Pink', '#d0427f'], ['Red', '#d23b3b'], ['Orange', '#e0701a'], ['Slate', '#475569']];
export type Mode = 'light' | 'dark' | 'system';
const VARS = ['--blue', '--deep', '--tint', '--tint-ink', '--tint2', '--tint-line', '--quiet', '--hover'], device = matchMedia('(prefers-color-scheme: dark)');
type Rgb = [number, number, number];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb, hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, p: number) => a.map((v, i) => v * p + b[i] * (1 - p)) as Rgb, WHITE: Rgb = [255, 255, 255], BLACK: Rgb = [0, 0, 0], NIGHT = rgb('#141d20');
const light = (c: Rgb) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Move a colour towards black or white until it can be read on `on`. */
const until = (c: Rgb, to: Rgb, on: Rgb, min: number) => { for (let p = 1; p > 0; p -= 0.03) { const x = mix(c, to, p); if (contrast(x, on) >= min) return x; } return to; };
/** Every shade of the app from one colour, readable whatever was chosen. */
export function shades(accent: string, dark: boolean): Record<string, string> {
  const a = rgb(accent), page = dark ? NIGHT : WHITE, tint = mix(a, page, dark ? 0.24 : 0.12), v = dark
    ? [until(a, WHITE, page, 5.5), until(a, BLACK, WHITE, 4.6), tint, until(a, WHITE, tint, 6), mix(a, page, 0.14), mix(a, page, 0.5), mix(a, page, 0.05), mix(a, page, 0.13)]
    : [until(a, BLACK, WHITE, 4.6), until(mix(a, BLACK, 0.78), BLACK, WHITE, 7), tint, until(a, BLACK, tint, 6), mix(a, page, 0.07), mix(a, page, 0.42), mix(a, page, 0.035), mix(a, page, 0.09)];
  return Object.fromEntries(VARS.map((k, i) => [k, hex(v[i])]));
}
export const mode = () => (localStorage.getItem('look-theme') as Mode | null) ?? 'light', accent = () => { const a = localStorage.getItem('look-accent') ?? ''; return /^#[0-9a-f]{6}$/.test(a) ? a : ''; };
export const isDark = () => (mode() === 'system' ? device.matches : mode() === 'dark');
export function applyLook() {
  const r = document.documentElement, dark = isDark(), a = accent();
  r.dataset.theme = dark ? 'dark' : 'light';
  VARS.forEach((k) => r.style.removeProperty(k)); if (a) Object.entries(shades(a, dark)).forEach(([k, v]) => r.style.setProperty(k, v));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#141d20' : '#ffffff');
  dispatchEvent(new Event('look'));
}
export function setLook(k: 'look-accent' | 'look-theme', v: string) { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); applyLook(); }
device.addEventListener('change', () => { if (mode() === 'system') applyLook(); });
applyLook();
