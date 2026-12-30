-- Tables of one protected area. The same file runs on every PA_<CODE> database.
CREATE TABLE stations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, protected_area TEXT, office TEXT, location TEXT,
  lat REAL, lon REAL, elevation_m REAL, installed_on TEXT, background TEXT,
  subscription_ends TEXT, limits TEXT NOT NULL DEFAULT '{}', auto_sync INTEGER NOT NULL DEFAULT 0,
  last_sync_at INTEGER, last_sync_error TEXT, next_reading_id TEXT
);
CREATE TABLE readings (
  station_id TEXT NOT NULL REFERENCES stations(id), ts INTEGER NOT NULL,
  solar REAL, rain_atmos REAL, drops REAL, spoon REAL, rain_ec REAL, ltg REAL, ltg_km REAL, wdir REAL, wspd REAL,
  gust REAL, temp REAL, rh REAL, press REAL, tilt REAL, tmin REAL, tmax REAL, rhtemp REAL, rate_atmos REAL, vpd REAL,
  vp REAL, dew REAL, et0 REAL, rain_ecrn REAL, rate_ecrn REAL, vwc REAL, stemp REAL, bulk_ec REAL, pore_ec REAL,
  sat_ec REAL, batt REAL, batt_mv REAL, ref_press REAL, log_temp REAL, signal REAL,
  PRIMARY KEY (station_id, ts)
) WITHOUT ROWID;
CREATE TABLE alerts (
  id INTEGER PRIMARY KEY, station_id TEXT NOT NULL REFERENCES stations(id), rule TEXT NOT NULL, severity TEXT NOT NULL,
  title TEXT NOT NULL, detail TEXT NOT NULL, opened_at INTEGER NOT NULL, resolved_at INTEGER
);
CREATE UNIQUE INDEX one_open_alert ON alerts(station_id, rule) WHERE resolved_at IS NULL;
CREATE TABLE contacts (id INTEGER PRIMARY KEY, station_id TEXT, name TEXT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('telegram','email')), address TEXT NOT NULL, critical_only INTEGER NOT NULL DEFAULT 0);
CREATE TABLE instruments (id INTEGER PRIMARY KEY, station_id TEXT NOT NULL, name TEXT NOT NULL, purpose TEXT, location TEXT, installed_on TEXT, status TEXT);
CREATE TABLE events (id INTEGER PRIMARY KEY, station_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('disaster','program')), name TEXT NOT NULL, description TEXT, date_from TEXT NOT NULL, date_to TEXT, location TEXT, affected TEXT, cost TEXT, organizer TEXT, status TEXT);
CREATE TABLE data_requests (id INTEGER PRIMARY KEY, station_id TEXT NOT NULL, date TEXT NOT NULL, requester TEXT NOT NULL, data TEXT, purpose TEXT);
CREATE TABLE report_texts (station_id TEXT NOT NULL, period TEXT NOT NULL, section TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (station_id, period, section));
