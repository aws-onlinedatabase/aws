import type { CSSProperties } from 'react';

/** The uploaded logo that is the same drawing as the built-in one. Any other upload replaces the moving logo of the opening screen. */
const SAME = /jcLaAQAAAABJRU5ErkJggg==$/;
/** What index.html shows the next time the system opens, before the server has answered. */
export function keepSplash(name: string, logo: string) {
  try { localStorage.setItem('splash-name', name); if (logo && !SAME.test(logo)) localStorage.setItem('splash-logo', logo); else localStorage.removeItem('splash-logo'); } catch { /* storage is full: the built-in logo shows */ }
}
/** Ends the opening screen of index.html. */
export function endSplash() { const el = document.getElementById('splash'); if (!el) return; el.classList.add('off'); setTimeout(() => el.remove(), 300); }

const B = ({ w = '100%', h = 11, r, at }: { w?: number | string; h?: number; r?: number; at?: CSSProperties }) => <i className="sb" style={{ width: w, height: h, borderRadius: r, ...at }} />;
const many = (n: number) => Array.from({ length: n }, (_, i) => i);
const Top = () => <div className="sgap"><B w="min(340px,72%)" h={20} /><B w="min(420px,90%)" /></div>;
const Row = () => <div className="srow2"><B w={34} h={34} r={10} /><span><B w="46%" /><B w="72%" h={9} /></span></div>;
const Report = ({ bar }: { bar?: boolean }) => <>{bar && <div className="rbar sk" aria-hidden="true"><B w={150} h={34} r={9} /><B w="min(340px,100%)" h={38} r={9} /><B w={190} h={38} r={9} at={{ marginLeft: 'auto' }} /></div>}
  <div className="seg rview sk" aria-hidden="true"><B h={36} r={8} /></div>
  <div className="rgrid sk" data-view="Parts" role="status" aria-label="Loading"><div className="rcard rside sgap">{many(5).map((i) => <div className="sgap spart" key={i}><B w="48%" h={14} /><B w="82%" /><B w="70%" /></div>)}</div>
    <div className="rcard rprev"><div className="desk"><div className="paper sgap"><B w="56%" h={16} at={{ margin: '0 auto' }} /><B w="74%" h={16} at={{ margin: '0 auto 18px' }} />{many(4).map((i) => <div className="sgap" key={i}><B /><B w="97%" /><B w="62%" at={{ marginBottom: 12 }} /></div>)}<B h={220} r={6} /></div></div></div></div></>;
export type Shape = 'overview' | 'care' | 'calendar' | 'days' | 'charts' | 'report' | 'table' | 'rows';
/** The shape of a page while its data is on the way. It appears only when the wait is long enough to be seen. `bar` adds the title for a page that is not there yet. */
export function Loading({ as, bar }: { as: Shape; bar?: boolean }) {
  if (as === 'report') return <Report bar={bar} />;
  return <div className={`sk sk-${as}`} role="status" aria-label="Loading">{bar && <Top />}{
    as === 'overview' ? <><B h={48} r={12} /><div className="shero"><B w={48} h={48} r={14} /><B w={130} h={46} r={10} /><span className="sgap"><B w={110} /><B w={160} /></span></div><div className="sgrid">{many(6).map((i) => <div key={i}><B w="44%" /><B w="62%" h={20} /><B w="52%" h={9} /></div>)}</div><B h={220} r={12} /></>
    : as === 'care' ? <div className="carecols"><div><B h={96} r={14} at={{ marginBottom: 20 }} />{many(5).map((i) => <Row key={i} />)}</div><div><B w={90} h={16} at={{ marginBottom: 14 }} />{many(4).map((i) => <Row key={i} />)}</div></div>
    : as === 'calendar' ? <><B w={220} h={38} r={10} at={{ margin: '0 auto 6px' }} /><div className="days">{many(35).map((i) => <B key={i} h={84} r={10} />)}</div></>
    : as === 'days' ? <div className="sgrid two">{many(2).map((i) => <div key={i}><B w="40%" h={14} /><B w="86%" h={18} /><B w="70%" /></div>)}</div>
    : as === 'charts' ? <><div className="mnav">{many(8).map((i) => <B key={i} h={62} r={10} />)}</div><B w={160} h={18} /><B h={330} r={12} /><div className="sgrid">{many(3).map((i) => <div key={i}><B w="44%" /><B w="62%" h={20} /></div>)}</div></>
    : as === 'table' ? <div className="stab2">{many(12).map((i) => <B key={i} w={i ? `${[96, 88, 93, 84][i % 4]}%` : '100%'} h={i ? 12 : 34} />)}</div>
    : many(5).map((i) => <Row key={i} />)}</div>;
}
/** Empty rows of a table whose columns are already known */
export const LoadingRows = ({ cols }: { cols: number }) => <>{many(12).map((i) => <tr key={i} className="skr" aria-hidden="true">{many(cols).map((c) => <td key={c}><B w={`${[70, 52, 84, 60, 76][(i + c) % 5]}%`} /></td>)}</tr>)}</>;
