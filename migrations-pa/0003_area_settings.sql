-- Settings of one protected area: its sealed ZENTRA key, map and boundary.
CREATE TABLE area_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Deleted records wait here for 30 days.
CREATE TABLE recycle (id INTEGER PRIMARY KEY, tbl TEXT NOT NULL, row TEXT NOT NULL, deleted_by TEXT, deleted_at INTEGER NOT NULL);
