-- The kinds of alerts a device does not want, as a JSON list. Empty means all.
ALTER TABLE push_subs ADD COLUMN muted TEXT NOT NULL DEFAULT '[]';
