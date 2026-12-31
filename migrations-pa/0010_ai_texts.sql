-- What an AI wrote, kept so opening it again does not use the daily limit. facts marks the numbers it was written from.
-- A report draft stays here until a person approves it; only then it goes to report_texts.
CREATE TABLE ai_texts (station_id TEXT NOT NULL, period TEXT NOT NULL, section TEXT NOT NULL, facts TEXT NOT NULL, body TEXT NOT NULL, service TEXT NOT NULL, made_by TEXT, made_at INTEGER NOT NULL, approved_by TEXT, approved_at INTEGER, PRIMARY KEY (station_id, period, section));
