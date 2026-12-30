# AWS Monitor

Monitors the Automated Weather Stations (METER ZL6 with ATMOS 41 G2, ECRN-100 and TEROS 12), sends alerts when something is wrong, and creates the quarterly or annual report, with a live preview and a Word file, in the DENR Region 1 format (Memorandum of September 15, 2025).

## How it works

Every 15 minutes a Cloudflare Worker gets new readings from ZENTRA Cloud, stores them in a Cloudflare D1 database and checks each station. Data can also be imported from a ZENTRA CSV file.

| Folder | Content |
|---|---|
| `src/shared` | Units, CSV import, statistics, alert rules. No network or database code. |
| `src/worker` | API, sync, alerts, accounts and sign-in. All ZENTRA-specific code is in `zentra.ts`. |
| `src/web` | Web interface and Word report |
| `migrations` | Database tables and the first two stations |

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

1. After a change in `migrations/`, run `npm run db:migrate` with a Cloudflare token that can edit D1. The build token Cloudflare makes by itself does not list that permission.
2. Add a secret named `SETUP_CODE` with a long random value in **Settings > Variables and Secrets**. Open the app, enter the code and create the first administrator. The code stops working after that, and you can delete it.
3. In the same place add the keys as type **Secret**: `ZENTRA_API_KEY`, and `TELEGRAM_BOT_TOKEN` or `RESEND_API_KEY` (email also needs the variable `ALERT_EMAIL_FROM`). Never write keys in a file.
4. In the app, import the CSV history, add contacts in Settings and send a test, then switch on automatic sync for each station.

## Accounts

Administrators add accounts in **Settings**. A new user gets a temporary password and must choose their own.

| Account type | May do |
|---|---|
| Admin | Everything, with accounts, stations and alert contacts |
| Encoder | Import data, keep records, edit and download reports |
| Viewer | Look at the data and download reports |

## Alerts

Sensor faults reported by ZENTRA, offline, weak signal, low battery, tilt, a sensor with no values, stuck or impossible values, clogged rain gauge (the two gauges disagree by more than half on a day of 10 mm or more), solar sensor failure, PAGASA rainfall levels, dangerous heat index, and ZENTRA subscription ending. A message is sent when a problem starts, becomes critical, or clears. Limits can be changed per station.

These alerts support, and do not replace, official PAGASA warnings.

## Calculation notes

- Rain is reported as daily totals. Wind direction is a vector mean. Pressure is stored in hPa at station elevation.
- Heat index uses the Rothfusz equation in °C, from 27 °C and 40 % humidity.
- Days with a failed solar sensor are left out of solar averages, graphs and correlations.
- The report uses the rain gauge that under-read on fewer days, and says so.
