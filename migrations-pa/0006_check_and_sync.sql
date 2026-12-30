-- The status check (alerts, no readings saved) and the data sync (readings saved) each have a switch and a schedule.
ALTER TABLE stations ADD COLUMN auto_check INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stations ADD COLUMN check_every INTEGER NOT NULL DEFAULT 5;
ALTER TABLE stations ADD COLUMN sync_every INTEGER NOT NULL DEFAULT 15;
ALTER TABLE stations ADD COLUMN last_check_at INTEGER;
ALTER TABLE stations ADD COLUMN last_check_error TEXT;
-- Time, battery and signal seen by the last check, as JSON.
ALTER TABLE stations ADD COLUMN live TEXT;
-- 1 while older readings are still arriving.
ALTER TABLE stations ADD COLUMN behind INTEGER NOT NULL DEFAULT 0;
UPDATE stations SET auto_check=auto_sync;
