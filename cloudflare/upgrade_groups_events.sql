-- Diamonds (gem balance), cosmetics, study groups and admin live events.
-- Run once on an existing database. SQLite/D1 does not support
-- "ADD COLUMN IF NOT EXISTS": on a database that already has the diamonds /
-- cosmetics columns, ignore the "duplicate column name" error for the two
-- ALTER lines below (the API also self-heals missing columns).

ALTER TABLE students ADD COLUMN diamonds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN cosmetics TEXT NOT NULL DEFAULT '{}';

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
