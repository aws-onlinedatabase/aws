-- The link with which a new person sets the first password. It is a row of its own, so asking for a password reset does not replace it.
-- It stays until the password is set: an expired one tells the administrator to make a new link. Only the hash of the secret part is kept.
CREATE TABLE invites (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL);
