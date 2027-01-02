/** The colour and theme each person chose in Settings, kept on this device only. */
/** Colors of a boundary that stand out on a satellite picture. The first is the usual one. */
export const EDGES: [name: string, hex: string][] = [['Yellow', '#ffd400'], ['White', '#ffffff'], ['Orange', '#ff8a1f'], ['Red', '#ff3b30'], ['Pink', '#ff4fa3'], ['Blue', '#2f8bff'], ['Light blue', '#3fd8ff'], ['Green', '#4cf06a']], EDGE = EDGES[0][1];
export const ACCENTS: [name: string, hex: string][] = [['Logo', ''], ['Blue', '#2563eb'], ['Teal', '#048294'], ['Green', '#1d6b43'], ['Purple', '#6d4bd8'], ['Pink', '#d0427f'], ['Red', '#d23b3b'], ['Orange', '#e0701a'], ['Slate', '#475569']];
/** Opened from the home screen, as an app. */
export const installed = () => matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
export type Mode = 'light' | 'dark' | 'system';
const VARS = ['--blue', '--deep', '--tint', '--tint-ink', '--tint2', '--tint-line', '--quiet', '--hover'], device = matchMedia('(prefers-color-scheme: dark)');
type Rgb = [number, number, number];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb, hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, p: number) => a.map((v, i) => v * p + b[i] * (1 - p)) as Rgb, WHITE: Rgb = [255, 255, 255], BLACK: Rgb = [0, 0, 0], NIGHT = rgb('#121b27');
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
/** The colours of the graphs from one colour: the main line, the second and the third series, and five steps from few to many. */
export function graph(accent: string, dark: boolean) {
  const page = dark ? NIGHT : WHITE, to = dark ? WHITE : BLACK, a = until(rgb(accent), to, page, dark ? 5.5 : 4.6); let n = a;
  // Leave room on both sides of a colour that is almost black or white.
  for (let p = 1; p > 0 && contrast(n, page) > 8; p -= 0.03) n = mix(a, page, p);
  const [r, g, b] = rgb(accent), hi = Math.max(r, g, b), warm = r === hi && hi - Math.min(r, g, b) > 40;
  const ramp = dark ? [mix(n, page, 0.25), mix(n, page, 0.42), mix(n, page, 0.68), n, mix(n, to, 0.6), mix(n, to, 0.2)] : [mix(n, page, 0.18), mix(n, page, 0.44), mix(n, page, 0.74), n, mix(n, to, 0.74), mix(n, to, 0.48)];
  return { s: [hex(mix(n, to, 0.46)), hex(until(mix(n, page, 0.82), to, page, 3.1)), warm ? (dark ? '#2f8fd0' : '#1079bd') : dark ? '#e0802a' : '#e06c00'], ramp: ramp.map(hex), rain: hex(mix(n, page, dark ? 0.55 : 0.5)), rim: hex(ramp[dark ? 5 : 4]) };
}
export const mode = () => (localStorage.getItem('look-theme') as Mode | null) ?? 'light', accent = () => { const a = localStorage.getItem('look-accent') ?? ''; return /^#[0-9a-f]{6}$/.test(a) ? a : ''; };
export const isDark = () => (mode() === 'system' ? device.matches : mode() === 'dark');
const LINES = ['--main', '--rain', '--r0', '--r1', '--r2', '--r3', '--r4', '--r5'], lines = (a: string, dark: boolean) => { const g = graph(a, dark); return Object.fromEntries([g.s[0], g.rain, ...g.ramp].map((v, i) => [LINES[i], v])); };
export function applyLook() {
  const r = document.documentElement, dark = isDark(), a = accent();
  r.dataset.theme = dark ? 'dark' : 'light';
  [...VARS, ...LINES].forEach((k) => r.style.removeProperty(k)); if (a) Object.entries({ ...shades(a, dark), ...lines(a, dark) }).forEach(([k, v]) => r.style.setProperty(k, v));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#121b27' : '#ffffff');
  dispatchEvent(new Event('look'));
}
export function setLook(k: 'look-accent' | 'look-theme', v: string) { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); applyLook(); }
device.addEventListener('change', () => { if (mode() === 'system') applyLook(); });
applyLook();
