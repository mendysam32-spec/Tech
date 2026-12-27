CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE,
  name TEXT NOT NULL,
  student_class TEXT NOT NULL DEFAULT 'General',
  password_hash TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  best_score INTEGER NOT NULL DEFAULT 0,
  total_quizzes INTEGER NOT NULL DEFAULT 0,
  avatar TEXT NOT NULL DEFAULT 'TM',
  profile_settings TEXT NOT NULL DEFAULT '{"avatar":"TM","accent":"blue","motivationStyle":"balanced","quizLength":15,"timerMode":"standard","feedbackMode":"end","dailyGoal":1,"soundEnabled":false,"profilePhoto":""}',
  streak INTEGER NOT NULL DEFAULT 0,
  daily_quiz_count INTEGER NOT NULL DEFAULT 0,
  last_played_date TEXT NOT NULL DEFAULT '',
  badges TEXT NOT NULL DEFAULT '[]',
  topic_stats TEXT NOT NULL DEFAULT '{}',
  coins INTEGER NOT NULL DEFAULT 0,
  diamonds INTEGER NOT NULL DEFAULT 0,
  feature_unlocks TEXT NOT NULL DEFAULT '{}',
  cosmetics TEXT NOT NULL DEFAULT '{}',
  allowed_subjects TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(name, student_class)
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(student_id) REFERENCES students(id)
);

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('admin','teacher')),
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL DEFAULT 'All Subjects',
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  token TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(staff_id) REFERENCES staff_users(id)
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  topic TEXT NOT NULL,
  question TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  options TEXT NOT NULL,
  correct INTEGER NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS certificate_approvals (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE(student_id, subject)
);

CREATE INDEX IF NOT EXISTS idx_students_leaderboard ON students(best_score DESC, xp DESC, total_quizzes DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_student ON sessions(student_id);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_staff ON staff_sessions(staff_id);
CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject);
CREATE INDEX IF NOT EXISTS idx_notes_subject ON notes(subject);

INSERT OR IGNORE INTO subjects (id, name, created_at, updated_at)
VALUES ('technical-drawing', 'Technical Drawing', datetime('now'), datetime('now'));

INSERT OR IGNORE INTO subjects (id, name, created_at, updated_at)
VALUES ('english', 'English', datetime('now'), datetime('now'));

INSERT OR IGNORE INTO subjects (id, name, created_at, updated_at)
VALUES ('maths', 'Maths', datetime('now'), datetime('now'));

INSERT OR IGNORE INTO subjects (id, name, created_at, updated_at)
VALUES ('science', 'Science', datetime('now'), datetime('now'));

INSERT OR IGNORE INTO subjects (id, name, created_at, updated_at)
VALUES ('ses', 'SES', datetime('now'), datetime('now'));


-- GradeUP-style control center tables
-- Tech Monster GradeUP-style upgrade: events, assignments, avatar rewards
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'announcement', subject TEXT NOT NULL DEFAULT 'Technical Drawing', description TEXT, prize TEXT, question_ids TEXT DEFAULT '[]', active INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT NOT NULL DEFAULT 'Technical Drawing', instructions TEXT NOT NULL, active INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS assignment_submissions (
  id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL, student_id TEXT NOT NULL, student_name TEXT, answer TEXT NOT NULL, submitted_at TEXT, FOREIGN KEY (assignment_id) REFERENCES assignments(id), FOREIGN KEY (student_id) REFERENCES students(id)
);
CREATE INDEX IF NOT EXISTS idx_events_subject_active ON events(subject, active);
CREATE INDEX IF NOT EXISTS idx_assignments_subject_active ON assignments(subject, active);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_assignment ON assignment_submissions(assignment_id);

-- Admin recovery via email: magic-link tokens for mendysam32@gmail.com
CREATE TABLE IF NOT EXISTS admin_recovery_tokens (
  token TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recovery_tokens_email ON admin_recovery_tokens(email);
CREATE INDEX IF NOT EXISTS idx_recovery_tokens_expires ON admin_recovery_tokens(expires_at);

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

-- ================= STUDY GROUPS =================
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT 'Technical Drawing',
  owner_id TEXT NOT NULL,
  entry_fee INTEGER NOT NULL DEFAULT 25,
  prize_pool INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  season INTEGER NOT NULL DEFAULT 1,
  season_ends_at TEXT NOT NULL,
  settled_at TEXT,
  total_points INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(owner_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  points INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (group_id, student_id),
  FOREIGN KEY(group_id) REFERENCES groups(id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS group_invites (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  inviter_id TEXT NOT NULL,
  invitee_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  responded_at TEXT,
  FOREIGN KEY(group_id) REFERENCES groups(id),
  FOREIGN KEY(inviter_id) REFERENCES students(id),
  FOREIGN KEY(invitee_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS group_attempts (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  season INTEGER NOT NULL DEFAULT 1,
  subject TEXT NOT NULL DEFAULT '',
  score INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  attempted_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(group_id) REFERENCES groups(id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS group_payouts (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  season INTEGER NOT NULL DEFAULT 1,
  rank INTEGER NOT NULL DEFAULT 1,
  points INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY(group_id) REFERENCES groups(id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE INDEX IF NOT EXISTS idx_group_members_student ON group_members(student_id);
CREATE INDEX IF NOT EXISTS idx_group_invites_invitee ON group_invites(invitee_id, status);
CREATE INDEX IF NOT EXISTS idx_group_invites_group ON group_invites(group_id, status);
CREATE INDEX IF NOT EXISTS idx_group_attempts_group ON group_attempts(group_id, season);
CREATE INDEX IF NOT EXISTS idx_group_payouts_group ON group_payouts(group_id, season);

-- ================= LIVE EVENTS (admin-created reward events) =================
CREATE TABLE IF NOT EXISTS live_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT 'Technical Drawing',
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  reward_type TEXT NOT NULL DEFAULT 'diamonds',
  reward_pool INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'active',
  max_attempts INTEGER NOT NULL DEFAULT 3,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  settled_at TEXT
);
CREATE TABLE IF NOT EXISTS live_event_participants (
  event_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (event_id, student_id),
  FOREIGN KEY(event_id) REFERENCES live_events(id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS live_event_attempts (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  score INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  attempted_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(event_id) REFERENCES live_events(id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS live_event_payouts (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  rank INTEGER NOT NULL DEFAULT 1,
  points INTEGER NOT NULL DEFAULT 0,
  reward_type TEXT NOT NULL DEFAULT 'diamonds',
  amount INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY(event_id) REFERENCES live_events(id),
  FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE INDEX IF NOT EXISTS idx_live_events_status ON live_events(status, ends_at);
CREATE INDEX IF NOT EXISTS idx_live_event_participants_event ON live_event_participants(event_id);
CREATE INDEX IF NOT EXISTS idx_live_event_attempts_event ON live_event_attempts(event_id, student_id);
CREATE INDEX IF NOT EXISTS idx_live_event_payouts_event ON live_event_payouts(event_id, rank);
