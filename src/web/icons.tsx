/** One set of thin line icons for the whole app. */
const PATHS = {
  temp: 'M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0zM12 9v8',
  drop: 'M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z',
  wind: 'M3 9h11a2.5 2.5 0 1 0-2.4-3.2M3 13h15a2.5 2.5 0 1 1-2.4 3.2M3 17h7a2 2 0 1 1-1.9 2.6',
  gauge: 'M12 14l4-5M4.6 18a9 9 0 1 1 14.8 0',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  soil: 'M12 20v-8M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2.500-5 6.500-5 0 3.500-2.500 5-6.500 5zM4 20h16',
  rain: 'M7 15a4.500 4.500 0 0 1-.4-9A6 6 0 0 1 18 7.500a3.800 3.800 0 0 1-.500 7.500M8 18l-1 3M12.500 16l-1.500 4.500M17 18l-1 3',
  gust: 'M4 8h9a3 3 0 1 0-3-3M4 12h15M4 16h12a3 3 0 1 1-3 3',
  signal: 'M4 20v-3M9 20v-7M14 20V9M19 20V4',
  batt: 'M3 8h15v8H3zM21 11v2M6 11v2M9 11v2M12 11v2',
  moon: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  chart: 'M4 4v16h16M8 15l4-5 3 3 5-6',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  table: 'M4 5h16v14H4zM4 10h16M10 10v9',
  bell: 'M6 17v-6a6 6 0 0 1 12 0v6zM4 17h16M10 20.500h4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  up: 'M12 20V9M7 13l5-5 5 5M5 4h14',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeoff: 'M17.9 17.9A10 10 0 0 1 12 20C5 20 1 12 1 12a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2M1 1l22 22',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ n, s = 20, w = 1.6 }: { n: IconName; s?: number; w?: number }) => <svg className="ic" viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>;
