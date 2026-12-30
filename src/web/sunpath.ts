import type { Sun } from './sun.ts';

/** One round, in seconds: fall, hit, land again, jump, arrive in the logo, leave it, out of sight. */
export const ROUND = 14, FALL = 0.3, HIT = 1.4, AGAIN = 2.05, JUMP = 2.2, HOME = 3.25, LEAVE = 11.6, GONE = 13;
// The exact curves of something thrown up and of something falling.
const UP = 'cubic-bezier(.333,.667,.667,1)', DOWN = 'cubic-bezier(.333,0,.667,.333)', SOFT = 'cubic-bezier(.45,0,.55,1)';
export type Aim = { dx: number; dy: number; k: number; size: number; above: number; logoAbove: number };
/** The path of the sun. Sideways and up-down are separate, so together they draw one round arc. */
export function path(a: Aim, once: boolean) {
  // As high as looks good, but never out of the screen, and always a little above both ends.
  const at = (s: number) => s / ROUND, low = Math.min(0, a.dy), peak = Math.min(low - 12 * a.k, Math.max(low - 74 * a.k, 58 * a.k - a.above)), up = Math.sqrt(-peak), top = JUMP + (HOME - JUMP) * (up / (up + Math.sqrt(a.dy - peak)));
  const y = (v: number) => `translateY(${v.toFixed(2)}px)`, x = (v: number) => `translateX(${v.toFixed(2)}px)`, end = a.dy - a.logoAbove;
  return {
    x: [{ offset: 0, transform: x(0) }, { offset: at(JUMP), transform: x(0) }, { offset: at(HOME), transform: x(a.dx) }, { offset: 1, transform: x(a.dx) }] as Keyframe[],
    y: [{ offset: 0, transform: y(-a.above) }, { offset: at(FALL), transform: y(-a.above), easing: DOWN }, { offset: at(HIT), transform: y(0), easing: UP }, { offset: at((HIT + AGAIN) / 2), transform: y(-26 * a.k), easing: DOWN }, { offset: at(AGAIN), transform: y(0) },
      { offset: at(JUMP), transform: y(0), easing: UP }, { offset: at(top), transform: y(peak), easing: DOWN }, { offset: at(HOME), transform: y(a.dy) }, { offset: at(LEAVE), transform: y(a.dy), easing: DOWN }, { offset: at(GONE), transform: y(end) }, { offset: 1, transform: y(end) }] as Keyframe[],
    // It flattens a little on the station and gathers itself before the jump.
    drop: [{ offset: 0, transform: 'scale(1)' }, { offset: at(HIT), transform: 'scale(1)', easing: 'ease-out' }, { offset: at(HIT + 0.07), transform: 'scale(1.1,.88)', easing: SOFT }, { offset: at(HIT + 0.24), transform: 'scale(1)' }, { offset: at(AGAIN), transform: 'scale(1)', easing: SOFT },
      { offset: at((AGAIN + JUMP) / 2), transform: 'scale(1.14,.84)', easing: SOFT }, { offset: at(JUMP + 0.06), transform: 'scale(1)', easing: SOFT }, { offset: at(HOME), transform: `scale(${a.size.toFixed(4)})` }, { offset: 1, transform: `scale(${a.size.toFixed(4)})` }] as Keyframe[],
    seen: (once ? [[0, 1], [HOME, 1], [HOME + 0.2, 0], [ROUND, 0]] : [[0, 1], [HOME + 0.1, 1], [HOME + 0.1, 0], [LEAVE - 0.05, 0], [LEAVE - 0.05, 1], [GONE, 1], [GONE, 0], [ROUND, 0]]).map(([s, opacity]) => ({ offset: at(s), opacity })) as Keyframe[],
    ring: [{ offset: 0, opacity: 0, transform: 'scale(.2)' }, { offset: at(HIT), opacity: 0, transform: 'scale(.2)' }, { offset: at(HIT), opacity: 0.9, transform: 'scale(.2)', easing: 'cubic-bezier(.1,.6,.3,1)' }, { offset: at(HIT + 1), opacity: 0, transform: 'scale(1)' }, { offset: 1, opacity: 0, transform: 'scale(1)' }] as Keyframe[],
    hole: [[0, '100%'], [HOME, '100%'], [HOME, '0%'], [LEAVE, '0%'], [LEAVE, '100%'], [ROUND, '100%']].map(([s, v]) => ({ offset: at(s as number), '--hole': v })) as Keyframe[],
    logo: [[0, 1, 'linear'], [HOME, 1, 'ease-out'], [HOME + 0.14, 1.07, SOFT], [HOME + 0.6, 1, 'linear'], [ROUND, 1, 'linear']].map(([s, v, easing]) => ({ offset: at(s as number), scale: String(v), easing })) as Keyframe[],
  };
}
const every = { duration: ROUND * 1000, fill: 'both' } as const;
/** Start the sun on its way between the sky, the station and the logo. Returns how to stop it. */
export function fly(scene: HTMLElement, img: HTMLImageElement, sun: Sun | null) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const q = (s: string) => scene.querySelector<HTMLElement>(s)!, spot = q('.fly'), brand = img.parentElement!, loop = { ...every, iterations: sun ? Infinity : 1 };
  let run: Animation[] = [], was = '';
  const start = () => {
    const top = scene.getBoundingClientRect(), b = brand.getBoundingClientRect(), w = img.offsetWidth, d = q('.orb').offsetWidth, at = sun ?? { x: 0.5, y: 0.5, r: 0.15 };
    const X = spot.offsetLeft, Y = spot.offsetTop, lx = b.left - top.left + img.offsetLeft + w * at.x, ly = b.top - top.top + img.offsetTop + w * at.y, key = [X, Y, lx, ly, w, d].map(Math.round).join();
    if (!w || key === was) return;
    was = key; const time = run[0]?.currentTime ?? 0; run.forEach((r) => r.cancel());
    const p = path({ dx: lx - X, dy: ly - Y, k: d / 34, size: (w * at.r * 2) / d, above: Y + d, logoAbove: ly + d }, !sun);
    run = [spot.animate(p.x, loop), q('.fly-y').animate(p.y, loop), q('.orb').animate(p.drop, loop), q('.fly-y').animate(p.seen, loop), q('.hit').animate(p.ring, loop)];
    if (sun) run.push(img.animate(p.hole, loop), img.animate(p.logo, loop));
    else run.push(img.animate([{ offset: 0, opacity: 0, scale: '.72' }, { offset: HOME / ROUND, opacity: 0, scale: '.72', easing: 'ease-out' }, { offset: (HOME + 0.3) / ROUND, opacity: 1, scale: '1.05' }, { offset: (HOME + 0.6) / ROUND, opacity: 1, scale: '1' }, { offset: 1, opacity: 1, scale: '1' }], loop));
    run.forEach((r) => { r.currentTime = time; });
  };
  start(); const o = new ResizeObserver(start); [scene, brand, img].forEach((e) => o.observe(e));
  return () => { o.disconnect(); run.forEach((r) => r.cancel()); };
}
