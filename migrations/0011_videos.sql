-- The promotional video of the landing page, in parts of 768 KB. kind: wide (computers) or tall (phones held upright).
CREATE TABLE videos (kind TEXT NOT NULL, at INTEGER NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, at, n));
