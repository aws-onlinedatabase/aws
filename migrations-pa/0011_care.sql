-- What to clean or check at a station, how often, and what was done. `told` is the due date people were already reminded of.
CREATE TABLE care_tasks (id INTEGER PRIMARY KEY, station_id TEXT NOT NULL, name TEXT NOT NULL, months INTEGER NOT NULL, next_on TEXT NOT NULL, told TEXT);
CREATE TABLE care_visits (id INTEGER PRIMARY KEY, station_id TEXT NOT NULL, date TEXT NOT NULL, done TEXT NOT NULL, note TEXT, by_name TEXT);
CREATE INDEX care_visits_date ON care_visits (station_id, date);
