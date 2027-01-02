/** The kinds of alerts a person can switch on or off for a device. `match` finds the rules of rules.ts and the faults of ZENTRA. */
export const KINDS: { id: string; group: 'Logger' | 'Instruments' | 'Weather' | 'Reminders'; name: string; note: string; match: RegExp }[] = [
  { id: 'offline', group: 'Logger', name: 'Station offline', note: 'No new data is arriving.', match: /^offline$/ },
  { id: 'signal', group: 'Logger', name: 'Weak signal', note: 'The cellular signal is below your limit.', match: /^signal$/ },
  { id: 'battery', group: 'Logger', name: 'Low battery', note: 'The battery is below your limit.', match: /^battery$/ },
  { id: 'subscription', group: 'Logger', name: 'ZENTRA subscription', note: 'It ends within 60 days.', match: /^subscription$/ },
  { id: 'tilt', group: 'Instruments', name: 'Tilt angle', note: 'The station is not level, so rain and sunlight are measured wrongly.', match: /^tilt$/ },
  { id: 'gauge', group: 'Instruments', name: 'Clogged rain gauge', note: 'The two rain gauges disagree.', match: /^rain_gauge$/ },
  { id: 'solar', group: 'Instruments', name: 'Sunlight sensor', note: 'It records no sunlight at midday.', match: /^solar$/ },
  { id: 'sensor', group: 'Instruments', name: 'Sensor fault', note: 'A sensor stopped sending, or ZENTRA reports an error.', match: /^(missing|zentra)_/ },
  { id: 'value', group: 'Instruments', name: 'Wrong or stuck values', note: 'A reading is impossible, or stays the same for 12 hours.', match: /^(range|stuck)_/ },
  { id: 'wet', group: 'Weather', name: 'Rain started', note: 'Once for each rain, after the logger sends its data.', match: /^rain_start$/ },
  { id: 'rain', group: 'Weather', name: 'Heavy rain', note: 'The last hour reached a PAGASA rainfall warning level.', match: /^heavy_rain$/ },
  { id: 'heat', group: 'Weather', name: 'Dangerous heat', note: 'The heat index is 42 °C or more.', match: /^heat$/ },
  { id: 'care', group: 'Reminders', name: 'Maintenance', note: 'No visit is recorded yet this month. The day and time are set in Maintenance.', match: /^care$/ },
  { id: 'report', group: 'Reminders', name: 'Quarterly report', note: 'The report is due soon.', match: /^report$/ },
];
export const kindOf = (rule: string) => KINDS.find((k) => k.match.test(rule))?.id;
