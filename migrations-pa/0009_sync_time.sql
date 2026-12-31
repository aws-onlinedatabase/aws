-- The time of the daily sync, in minutes after midnight in Manila. Used only when the sync runs once a day. 360 is 6:00 AM.
ALTER TABLE stations ADD COLUMN sync_at INTEGER NOT NULL DEFAULT 360;
