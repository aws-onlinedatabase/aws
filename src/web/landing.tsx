import { useEffect, useRef, useState } from 'react';
import './landing.css';
import { Icon, type IconName } from './icons.tsx';
import { session, type Videos } from './api.ts';
import { isDark } from './look.ts';
import { LAND_TEXT, type Land } from '../shared/landing.ts';
import { DEV, GetApp, ModeButton, Privacy, Stage } from './login.tsx';

const READS: [where: string, by: string, what: [IconName, string][]][] = [
  ['In the air', 'ATMOS 41 G2 weather station', [['temp', 'Temperature'], ['drop', 'Humidity'], ['wind', 'Wind and gusts'], ['gauge', 'Air pressure'], ['sun', 'Sunlight'], ['bolt', 'Lightning']]],
  ['In the rain', 'ECRN-100 rain gauge', [['rain', 'Rainfall'], ['drop', 'Two gauges, compared']]],
  ['In the soil', 'TEROS 12 soil sensor', [['soil', 'Soil moisture'], ['temp', 'Soil temperature'], ['flask', 'Soil salinity']]],
];
const ALERTS: [IconName, string][] = [['signal', 'Weak signal'], ['batt', 'Low battery'], ['gauge', 'Tilted sensor'], ['rain', 'Clogged rain gauge']];
const NOTICES: [string, string][] = [['Weak cellular signal', 'Check the antenna and any new obstruction.'], ['Low battery', 'Clean the solar panel, clear shade and check the batteries.'], ['Station offline', 'Check cellular signal, battery and the logger.']];
/** The edge of a soil layer. */
const wave = (k: number) => { let d = 'M0 41'; for (let x = 0; x <= 1200; x += 20) d += `L${x} ${(20 + 12 * Math.sin(x / 190 + k * 2) + 5 * Math.sin(x / 70 + k)).toFixed(1)}`; return `${d}L1200 41Z`; };
const pic = (n: string) => `/landing/${n}.jpg`;
/** "Tirad Pass Protected Landscape" as a name and what kind of area it is. */
export const split = (n: string) => { const m = /^(.+?) ((?:Protected|Natural|National|Wildlife|Marine|Resource|Strict|Watershed)\b.*)$/.exec(n); return m ? [m[1], m[2]] : [n, '']; };

/** The vertical video on a phone or tablet held upright, the horizontal one on everything else. */
const fits = (v: Videos): 'wide' | 'tall' => { const up = innerHeight > innerWidth && (innerWidth <= 900 || matchMedia('(pointer: coarse)').matches); return (up && v.tall) || !v.wide ? 'tall' : 'wide'; };
const start = (f: HTMLVideoElement) => { f.play().catch((e) => { if (e.name === 'NotAllowedError') { f.muted = true; f.play().catch(() => {}); } }); };
/** Always on the page, so the beginning of the video is there before anyone asks for it and it starts within the tap. */
function useFilm(videos: Videos) {
  const box = useRef<HTMLDialogElement>(null), film = useRef<HTMLVideoElement>(null), [kind, setKind] = useState(() => fits(videos)), at = useRef(0);
  useEffect(() => { const f = () => { if (box.current?.open) at.current = film.current?.currentTime ?? 0; setKind(fits(videos)); }; addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const v = videos[kind];
  // Turning the phone changes to the other video and goes on from the same second.
  const view = v && <dialog className="lp-show" ref={box} onClose={() => { film.current?.pause(); at.current = 0; }} aria-label="Video"><button type="button" aria-label="Close video" onClick={() => box.current!.close()}><Icon n="x" s={24} /></button>
    <video key={kind} ref={film} src={`/api/video/${kind}?v=${v.at}`} preload="auto" controls playsInline onLoadedMetadata={(e) => { if (!box.current?.open) return; if (at.current) e.currentTarget.currentTime = at.current; start(e.currentTarget); }} onEnded={() => box.current!.close()} /></dialog>;
  return { view, show: () => { const f = film.current!; box.current!.showModal(); if (f.currentTime) f.currentTime = 0; start(f); } };
}

/** `back` is there for someone already signed in. `still`: the preview in Settings, where Sign in does nothing. */
export default function Landing({ areas, videos, land = session.site.land, back, still }: { areas: string[]; videos: Videos; land?: Land; back?: { label: string; go: () => void }; still?: boolean }) {
  const film = useFilm(videos), [privacy, setPrivacy] = useState(false), [, redraw] = useState(0), dark = isDark(), night = dark ? '-dark' : '';
  useEffect(() => { const f = () => redraw((n) => n + 1); addEventListener('look', f); return () => removeEventListener('look', f); }, []);
  const go = (id: string) => () => document.getElementById(id)!.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const enter = still ? <button type="button" className="lp-btn">Sign in</button> : back ? <button type="button" className="lp-btn" onClick={back.go}>{back.label}</button> : <a className="lp-btn" href="#/login">Sign in</a>, cover = <img src={pic(`cover${night}`)} alt="The app on a computer" width="1280" height="720" />;
  return <div className="lp">
    <nav aria-label="Main"><button type="button" onClick={go('reads')}>What it measures</button><button type="button" onClick={go('does')}>What it does</button><ModeButton dark={dark} />{enter}</nav>
    <Stage h1={land.h1} h2={land.h2} land={<div className="lp-acts"><GetApp /></div>}>{videos.wide || videos.tall ? <button type="button" className="lp-play" onClick={film.show}>{cover}<span><i />Watch the video</span></button> : <div className="lp-play">{cover}</div>}</Stage>
    <main>
      <section id="reads" className="lp-reads">{READS.map(([where, by, what], k) => <div key={where} className={`lay l${k}`}>
        {k ? <svg className="wv" viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden="true"><path d={wave(k)} /></svg> : <div className="lp-w head"><h2>It reads the air, the rain and the soil</h2><p>{land.intro || LAND_TEXT.intro}</p></div>}
        <div className="lp-w cols"><div><h3>{where}</h3><p>{by}</p></div><ul>{what.map(([i, n]) => <li key={n}><Icon n={i} s={26} />{n}</li>)}</ul></div></div>)}</section>
      <section id="does" className="lp-w lp-one"><div className="lp-top"><h2>One page tells you how the station is doing</h2><p>Open it on a computer or a phone. The latest reading, the battery, the signal and every instrument are on the first screen.</p></div>
        <picture><source media="(max-width:900px)" srcSet={pic(`m-ov${night}`)} /><img src={pic(`d-ov${night}`)} alt="The Overview page" loading="lazy" width="1800" height="1125" /></picture></section>
      <section className="lp-means"><div className="lp-w lp-two"><div><h2>Numbers that explain themselves</h2><p>Each reading falls in a range. You see what it does to the community, the protected area and farms, and a suggested action.</p></div>
        <div className="crop"><picture><source media="(max-width:760px)" srcSet={pic('m-wind')} /><img src={pic('d-wind')} alt="A strong gust, shown as Signal 2 strength with its effects and a suggested action" loading="lazy" /></picture></div></div></section>
      <section className="lp-first"><div className="lp-w lp-two"><div className="phones"><div className="lp-ph lock" role="img" aria-label="Alerts on the lock screen of a phone"><time>6:47</time>{NOTICES.map(([t, d]) => <p key={t}><img src={session.site.logo || '/logo.png'} alt="" /><span><b>{t}</b>{d}</span></p>)}</div><div className="lp-ph"><img src={pic('m-not-on')} alt="Choosing which alerts to receive" loading="lazy" /></div></div>
        <div><h2>It tells you first</h2><p>The station is checked every 15 minutes. You choose which problems reach your phone.</p><ul>{ALERTS.map(([i, t]) => <li key={t}><Icon n={i} s={22} />{t}</li>)}</ul></div></div></section>
      <section className="lp-report"><div className="lp-w lp-two"><div><h2>The quarterly report, already drafted</h2><p>Tables, graphs, trends and recommendations in the prescribed format. Check it, then download it in Word.</p></div><div className="pages" aria-hidden="true">{['sheet15', 'sheet4', 'sheet0'].map((n) => <img key={n} src={pic(n)} alt="" loading="lazy" />)}</div></div></section>
      {land.areas && <section className="lp-areas"><div className="lp-w"><div className="lp-top"><h2>Each protected area sees only its own data</h2>{enter}</div><ul>{areas.map((n) => { const [a, b] = split(n); return <li key={n}><b>{a}</b>{b}</li>; })}</ul></div></section>}
    </main>
    <footer><div className="lp-w"><span>{DEV}</span><button type="button" onClick={() => setPrivacy(true)}>Privacy Notice</button></div></footer>
    {film.view}{privacy && <Privacy close={() => setPrivacy(false)} />}
  </div>;
}
