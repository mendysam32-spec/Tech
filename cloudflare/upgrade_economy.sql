-- D1-backed coin balance and time-limited feature unlocks
ALTER TABLE students ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN IF NOT EXISTS feature_unlocks TEXT NOT NULL DEFAULT '{}';
