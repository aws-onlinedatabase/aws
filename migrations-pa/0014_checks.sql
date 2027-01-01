-- Unusual readings. A value that is left out moves from the readings to `vals` here, so it is never lost and can be put back.
CREATE TABLE checks (station_id TEXT NOT NULL, ts INTEGER NOT NULL, k TEXT NOT NULL, v REAL NOT NULL, why TEXT NOT NULL, near TEXT NOT NULL DEFAULT '{}', state TEXT NOT NULL DEFAULT 'check', vals TEXT, by_name TEXT, at INTEGER, PRIMARY KEY (station_id, ts, k)) WITHOUT ROWID;
-- Start and end of the work, as 08:30. Empty when nobody wrote them.
ALTER TABLE care_visits ADD COLUMN t_from TEXT;
ALTER TABLE care_visits ADD COLUMN t_to TEXT;
