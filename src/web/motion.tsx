import { useLayoutEffect, useRef } from 'react';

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
