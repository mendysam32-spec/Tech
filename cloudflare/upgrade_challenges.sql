-- Daily & Weekly Challenges: server-tracked progress and one-time coin claims
CREATE TABLE IF NOT EXISTS challenge_progress (
  student_id TEXT NOT NULL,
  challenge_id TEXT NOT NULL,
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  template_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  target INTEGER NOT NULL DEFAULT 1,
  completed_at TEXT,
  claimed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, challenge_id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE INDEX IF NOT EXISTS idx_challenge_progress_student_period ON challenge_progress(student_id, period_type, period_key);
CREATE INDEX IF NOT EXISTS idx_challenge_progress_student_claim ON challenge_progress(student_id, claimed_at);
