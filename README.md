# AWS Monitor

Monitors the Automated Weather Stations (METER ZL6 with ATMOS 41 G2, ECRN-100 and TEROS 12), sends alerts when something is wrong, and creates the quarterly or annual report, with a live preview and a Word file, in the DENR Region 1 format (Memorandum of September 15, 2025).

## How it works

A Cloudflare Worker checks the state of each station in ZENTRA Cloud, every 5 minutes at most, and saves new readings in a Cloudflare D1 database, every 15 minutes at most. Each has its own switch and schedule in Settings > ZENTRA. Data can also be imported from a ZENTRA CSV file.

| Folder | Content |
|---|---|
| `src/shared` | Units, CSV import, statistics, alert rules. No network or database code. |
| `src/worker` | API, sync, alerts, accounts and sign-in. All ZENTRA-specific code is in `zentra.ts`. |
| `src/web` | Web interface and Word report |
| `migrations` | Central database: accounts and the list of protected areas |
| `migrations-pa` | Database of one protected area. The same tables are made in each of them |

## Protected areas

Each protected area has its own database, bound as `PA_<CODE>` in `wrangler.jsonc` (for example `PA_LBPL` is `aws-lbpl`). It holds the stations, readings, alerts, contacts, records and report texts of that area. Encoders and viewers belong to one area, and the server gives them only that database. Administrators choose the area in the top bar.

To add an area: add a line to `d1_databases` in `wrangler.jsonc` (for example `PA_ABC`, `aws-abc`), create that database, run `npm run db:migrate`, then push. The new database is then a spare, and **Settings > ZENTRA > Add ZENTRA** gives it to the area typed there. The free Cloudflare plan allows 10 databases.

## Run on your computer

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

The setup code on your computer is `local-setup`.

Tests: `npm test` and `npm run typecheck`.

## Put it online

Cloudflare builds and deploys every push to `main`.

1. After a change in `migrations/` or `migrations-pa/`, run `npm run db:migrate` with a Cloudflare token that can edit D1. The build token Cloudflare makes by itself does not list that permission.
2. Add a secret named `SETUP_CODE` with a long random value in **Settings > Variables and Secrets**. Open the app, enter the code and create the first administrator. The code stops working after that, and you can delete it.
3. In the same place add a secret named `SETTINGS_KEY` with a long random value. It encrypts the keys that administrators type in the app, so keep it: if it changes, those keys must be entered again. For alerts, also add `TELEGRAM_BOT_TOKEN` or `RESEND_API_KEY` (email also needs the variable `ALERT_EMAIL_FROM`). Never write keys in a file.
4. In the app, choose the protected area, open Settings to add its station, the instruments installed there and its ZENTRA API key, import the CSV history under Database > Zentra, add contacts and send a test, then switch on automatic sync for each station.

## Accounts

Administrators add accounts in **Settings > Users**, and **Settings > Role Manager** sets what encoders and viewers may do. The table shows the defaults. Encoders and viewers need a protected area. A new user gets a temporary password and must choose their own.

| Account type | May do |
|---|---|
| Admin | Everything, with accounts, stations and alert contacts |
| Encoder | In their own protected area: import data, keep records, edit and download reports, notify the team of a problem, mark the rain gauge as cleaned |
| Viewer | In their own protected area: look at the data and download reports |

## Alerts

Sensor faults reported by ZENTRA, offline, weak signal, low battery, tilt, a sensor with no values, stuck or impossible values, clogged rain gauge (the two gauges disagree by more than half on a day of 10 mm or more), solar sensor failure, PAGASA rainfall levels, dangerous heat index, and ZENTRA subscription ending. A message is sent when a problem starts, becomes critical, or clears. Limits can be changed per station.

**Notify the team** sends the open problems of a station to its contacts at once. **Mark as cleaned** closes the clogged gauge alert; it returns if the gauges disagree again on a later day. A station without automatic sync is checked from its imported data for rain gauge and solar sensor faults only.

These alerts support, and do not replace, official PAGASA warnings.

## Calculation notes

- Rain is reported as daily totals. Wind direction is a vector mean. Pressure is stored in hPa at station elevation.
- Heat index uses the Rothfusz equation in °C, from 27 °C and 40 % humidity.
- Days with a failed solar sensor are left out of solar averages, graphs and correlations.
- The report uses the rain gauge that under-read on fewer days, and says so.

## Staying inside the free plan

Cloudflare's free plan allows 5 million database rows read and 100,000 written a day.

- `days` keeps one summary row per station and day, saved together with the readings. Pages, reports and checks read it instead of the 96 readings of each day. Every change to `readings` must also run `summarise()` in `src/worker/db.ts`.
- The ranges on the Analysis page and what they mean are in `src/shared/ranges.ts`. One week of 15-minute detail reads at most 672 rows.
- A reading that is already stored with the same values is not written again.
- The Worker wakes every 5 minutes and reads up to 3 stations that are due, or by turns when there are more than 3. A status check reads the last 3 hours from ZENTRA and saves no readings. The Overview page asks for the current state once a minute while it is open. Cleaning runs once a day.
- **Settings > Usage** shows today's use and the look-ups that read the most.

## Installed app and notifications

The site can be installed as an app (`public/manifest.webmanifest`, `public/sw.js`). Alerts reach phones and computers by Web Push, without an outside account. The key pair is made on first use and its private half is sealed with `SETTINGS_KEY`. Each person switches alerts on per device in Settings > App and notifications, and receives those of their own protected area.
