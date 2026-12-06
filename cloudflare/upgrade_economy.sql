-- D1-backed coin balance and time-limited feature unlocks
ALTER TABLE students ADD COLUMN coins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN feature_unlocks TEXT NOT NULL DEFAULT '{}';
