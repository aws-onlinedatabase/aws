-- Who did what, and when. The name is kept as text, so an entry stays readable after the account is deleted.
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, who TEXT, action TEXT NOT NULL, tbl TEXT, record TEXT, pa TEXT, detail TEXT, n INTEGER NOT NULL DEFAULT 1);
-- Errors of this system, one row per page and day.
CREATE TABLE server_errors (day TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 1, last INTEGER NOT NULL, msg TEXT, PRIMARY KEY (day, method, path)) WITHOUT ROWID;
