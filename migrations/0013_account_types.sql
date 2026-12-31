-- Five account types: Admin, Chief, PASu, Encoder (stored as 'user') and Viewer.
-- The column is replaced, not the table: rebuilding the table would delete the sessions and notification devices that belong to each account.
ALTER TABLE users ADD COLUMN role_new TEXT NOT NULL DEFAULT 'viewer' CHECK (role_new IN ('admin','chief','pasu','user','viewer'));
UPDATE users SET role_new=role;
ALTER TABLE users DROP COLUMN role;
ALTER TABLE users RENAME COLUMN role_new TO role;
-- A Chief may oversee every protected area. Always an explicit choice, never the result of an empty area.
ALTER TABLE users ADD COLUMN all_pa INTEGER NOT NULL DEFAULT 0;
