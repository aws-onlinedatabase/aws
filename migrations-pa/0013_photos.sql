-- Photos of station visits. The pictures are in Google Drive; here is only where to find them.
CREATE TABLE care_photos (uid TEXT PRIMARY KEY, station_id TEXT NOT NULL, visit_id INTEGER NOT NULL, root TEXT NOT NULL, drive_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, n INTEGER NOT NULL, caption TEXT, at INTEGER NOT NULL, by_name TEXT);
CREATE INDEX care_photos_station ON care_photos (station_id, visit_id, n);
CREATE INDEX care_photos_visit ON care_photos (visit_id);
-- Folders already made or found in Google Drive.
CREATE TABLE drive_folders (root TEXT NOT NULL, path TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (root, path));
