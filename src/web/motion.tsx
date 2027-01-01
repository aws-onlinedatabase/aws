import { useCallback, useLayoutEffect, useRef } from 'react';

/** False when the computer or phone is set to show fewer animations. */
export const moving = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
const NUMBER = /-?\d[\d,]*(\.\d+)?/, read = (s: string) => { const m = NUMBER.exec(s); return m ? +m[0].replace(/,/g, '') : null; };

/** Text whose first number counts up, from zero or from the number shown before. The page itself always holds the final text. */
export function Count({ children: v }: { children: string }) {
  const el = useRef<HTMLSpanElement>(null), old = useRef(0);
  useLayoutEffect(() => {
    const to = read(v), from = old.current, node = el.current?.firstChild;
    if (to == null || !node || to === from || document.hidden || !moving()) { old.current = to ?? 0; return; }
    const m = NUMBER.exec(v)![0], dec = m.split('.')[1]?.length ?? 0, begin = performance.now();
    let id = 0;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, now - begin) / 800), x = from + (to - from) * (1 - (1 - p) ** 3);
      old.current = p < 1 ? x : to;
      node.nodeValue = p < 1 ? v.replace(NUMBER, x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m.includes(',') })) : v;
      if (p < 1) id = requestAnimationFrame(step);
    };
    step(begin);
    return () => cancelAnimationFrame(id);
  }, [v]);
  return <span ref={el} className="num">{v}</span>;
}

/** A menu at the bottom of a phone that closes when it is pulled down. Put the result in `ref`. */
export function usePull(close: () => void) {
  const end = useRef(close); end.current = close;
  return useCallback((el: HTMLElement | null) => {
    if (!el) return;
    let x0 = 0, y0 = 0, t0 = 0, dy = 0, on: boolean | null = false;
    const fixed = () => getComputedStyle(el).position === 'fixed';
    const start = (e: TouchEvent) => { on = e.touches.length === 1 && el.scrollTop <= 0 && fixed() ? null : false; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = e.timeStamp; dy = 0; };
    const move = (e: TouchEvent) => {
      if (on === false) return;
      const y = e.touches[0].clientY - y0;
      // The first movement tells a pull from a scroll up or to the side.
      if (on === null) { if (Math.abs(y) < 6 && Math.abs(e.touches[0].clientX - x0) < 6) return; on = y > Math.abs(e.touches[0].clientX - x0); if (!on) return; el.style.animation = 'none'; el.style.transition = 'none'; }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, y); el.style.transform = `translateY(${dy}px)`;
    };
    const stop = (e: TouchEvent) => {
      if (!on) return;
      on = false;
      const shut = e.type === 'touchend' && (dy > Math.min(110, el.offsetHeight / 3) || (dy > 24 && dy / (e.timeStamp - t0) > 0.5)), clean = () => { el.style.transition = el.style.transform = ''; };
      if (shut && !moving()) { end.current(); clean(); return; }
      el.style.transition = 'transform .2s ease-out'; el.style.transform = shut ? 'translateY(100%)' : 'none';
      setTimeout(() => { if (shut) { end.current(); el.style.animation = ''; } clean(); }, 200);
    };
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', stop); el.addEventListener('touchcancel', stop);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', stop); el.removeEventListener('touchcancel', stop); };
  }, []);
}
/** The bar at the top of such a menu. A tap closes it too. */
export const Grab = ({ close }: { close: () => void }) => <button type="button" className="grab" aria-label="Close" onClick={close} />;
