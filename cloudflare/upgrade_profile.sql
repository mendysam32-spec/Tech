ALTER TABLE students ADD COLUMN IF NOT EXISTS profile_settings TEXT NOT NULL DEFAULT '{"avatar":"TM","accent":"blue","motivationStyle":"balanced","quizLength":15,"timerMode":"standard","feedbackMode":"end","dailyGoal":1,"soundEnabled":false,"profilePhoto":""}';
ALTER TABLE students ADD COLUMN IF NOT EXISTS streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN IF NOT EXISTS daily_quiz_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_played_date TEXT NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS badges TEXT NOT NULL DEFAULT '[]';
ALTER TABLE students ADD COLUMN IF NOT EXISTS topic_stats TEXT NOT NULL DEFAULT '{}';
