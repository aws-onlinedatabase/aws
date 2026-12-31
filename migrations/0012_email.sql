-- The address that receives the link when someone forgets the password.
ALTER TABLE users ADD COLUMN email TEXT;
CREATE UNIQUE INDEX users_email ON users(email COLLATE NOCASE);
-- One open link per account. Only a hash of the link is kept, and it works once.
CREATE TABLE password_resets (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL);
