-- Phones and computers that receive alerts from the app itself.
CREATE TABLE push_subs (endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, critical_only INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX push_subs_user ON push_subs(user_id);
-- The key pair that identifies this system to the push services. The private half is sealed.
CREATE TABLE push_key (id INTEGER PRIMARY KEY CHECK (id=1), public TEXT NOT NULL, sealed TEXT NOT NULL);
