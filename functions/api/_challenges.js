// Daily & Weekly Challenges — shared definitions and server-side progress helpers.
// Keep the challenge definitions, hash and selection logic identical to js/challenges.js.

export const DAY_MS = 24 * 60 * 60 * 1000;

// Each day picks one challenge from each group so every player gets a mix of
// participation, accuracy and effort goals.
const DAILY_GROUPS = [
  [
    { templateId: "warmup", title: "Warm Up", description: "Complete 1 quiz today.", icon: "🔥", metric: "quizzes", target: 1, reward: 10 },
    { templateId: "double_shift", title: "Double Shift", description: "Complete 2 quizzes today.", icon: "⚡", metric: "quizzes", target: 2, reward: 20 },
    { templateId: "triple_threat", title: "Triple Threat", description: "Complete 3 quizzes today.", icon: "🚀", metric: "quizzes", target: 3, reward: 35 }
  ],
  [
    { templateId: "sharp_shooter", title: "Sharp Shooter", description: "Score 70% or higher in any quiz.", icon: "🎯", metric: "high_score", target: 70, reward: 15 },
    { templateId: "ace", title: "Ace It", description: "Score 90% or higher in any quiz.", icon: "🏆", metric: "high_score", target: 90, reward: 30 },
    { templateId: "perfect", title: "Flawless", description: "Score 100% on a quiz.", icon: "💎", metric: "high_score", target: 100, reward: 50 }
  ],
  [
    { templateId: "correct10", title: "Ten Hits", description: "Answer 10 questions correctly today.", icon: "✅", metric: "correct_answers", target: 10, reward: 10 },
    { templateId: "correct25", title: "Sharp Mind", description: "Answer 25 questions correctly today.", icon: "🧠", metric: "correct_answers", target: 25, reward: 20 },
    { templateId: "xp150", title: "XP Hunter", description: "Earn 150 XP today.", icon: "✨", metric: "xp", target: 150, reward: 15 }
  ]
];

const WEEKLY_POOL = [
  { templateId: "weekly_quizzes_5", title: "Weekly Grind", description: "Complete 5 quizzes this week.", icon: "📚", metric: "quizzes", target: 5, reward: 80 },
  { templateId: "weekly_quizzes_10", title: "Weekly Marathon", description: "Complete 10 quizzes this week.", icon: "🏃", metric: "quizzes", target: 10, reward: 150 },
  { templateId: "weekly_correct_100", title: "Century Answers", description: "Answer 100 questions correctly this week.", icon: "💯", metric: "correct_answers", target: 100, reward: 120 },
  { templateId: "weekly_xp_1000", title: "XP Titan", description: "Earn 1,000 XP this week.", icon: "🌟", metric: "xp", target: 1000, reward: 120 },
  { templateId: "weekly_aces", title: "Triple Ace", description: "Score 90% or higher in 3 quizzes this week.", icon: "🎖️", metric: "high_quizzes", minScore: 90, target: 3, reward: 140 }
];

export function dayKey(date = new Date()) {
  return new Date(date).toISOString().slice(0, 10);
}

// ISO-8601 week (Monday start, UTC) used for the weekly challenge.
export function isoWeekInfo(date = new Date()) {
  const d = new Date(date);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  const start = new Date(utc.getTime());
  start.setUTCDate(utc.getUTCDate() - dayNum + 1);
  const end = new Date(start.getTime());
  end.setUTCDate(start.getUTCDate() + 7);
  const thursday = new Date(start.getTime());
  thursday.setUTCDate(start.getUTCDate() + 3);
  const weekYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(weekYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Start = new Date(jan4.getTime());
  week1Start.setUTCDate(jan4.getUTCDate() - jan4Day + 1);
  const week = Math.floor((start.getTime() - week1Start.getTime()) / (7 * DAY_MS)) + 1;
  return { key: `${weekYear}-W${String(week).padStart(2, "0")}`, start, end };
}

export function weekKey(date = new Date()) {
  return isoWeekInfo(date).key;
}

export function hashKey(text) {
  let h = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeDefinition(template, periodType, periodKey) {
  return { ...template, id: `${periodKey}:${template.templateId}`, periodType, periodKey };
}

export function dailyDefinitions(periodKey) {
  return DAILY_GROUPS.map((group, index) => {
    const template = group[hashKey(`daily:${periodKey}:slot:${index}`) % group.length];
    return makeDefinition(template, "daily", periodKey);
  });
}

export function weeklyDefinitions(periodKey) {
  const template = WEEKLY_POOL[hashKey(`weekly:${periodKey}`) % WEEKLY_POOL.length];
  return [makeDefinition(template, "weekly", periodKey)];
}

export function definitionsForPeriod(periodType, periodKey) {
  const key = String(periodKey || "");
  if (periodType === "daily" && /^\d{4}-\d{2}-\d{2}$/.test(key)) return dailyDefinitions(key);
  if (periodType === "weekly" && /^\d{4}-W\d{2}$/.test(key)) return weeklyDefinitions(key);
  return [];
}

export function parseChallengeId(challengeId) {
  const raw = String(challengeId || "").trim();
  const index = raw.indexOf(":");
  if (index <= 0) return null;
  const periodKey = raw.slice(0, index);
  const templateId = raw.slice(index + 1).slice(0, 40);
  let periodType = "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(periodKey)) periodType = "daily";
  else if (/^\d{4}-W\d{2}$/.test(periodKey)) periodType = "weekly";
  else return null;
  if (!templateId) return null;
  return { periodKey, templateId, periodType };
}

export function resolveDefinition(periodType, periodKey, templateId) {
  return definitionsForPeriod(periodType, periodKey).find(def => def.templateId === templateId) || null;
}

// How one saved quiz attempt advances a challenge. Keep identical to js/challenges.js.
export function advanceProgress(def, current, attempt) {
  const value = Math.max(0, Math.floor(Number(current) || 0));
  const score = Math.max(0, Math.min(100, Math.round(Number(attempt?.score) || 0)));
  const correct = Math.max(0, Math.floor(Number(attempt?.correctCount) || 0));
  const xp = Math.max(0, Number.isFinite(Number(attempt?.xpGained)) ? Number(attempt.xpGained) : score);
  switch (def.metric) {
    case "quizzes":
      return value + 1;
    case "correct_answers":
      return value + correct;
    case "xp":
      return value + xp;
    case "high_score":
      return Math.max(value, score);
    case "high_quizzes":
      return value + (score >= Number(def.minScore || 0) ? 1 : 0);
    default:
      return value;
  }
}

export function dailyResetsAt(now = new Date()) {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
}

export function weeklyResetsAt(now = new Date()) {
  return isoWeekInfo(now).end.toISOString();
}

function decorateDefinition(def, row) {
  const progress = Math.min(def.target, Math.max(0, Number(row?.progress || 0)));
  const completed = Boolean(row?.completed_at) || progress >= def.target;
  return {
    ...def,
    progress,
    completed,
    claimed: Boolean(row?.claimed_at),
    completedAt: row?.completed_at || null,
    claimedAt: row?.claimed_at || null
  };
}

function inClause(values) {
  return values.map(() => "?").join(",");
}

// Self-heal deployments where cloudflare/upgrade_challenges.sql has not been
// run yet: create the table and indexes once per worker isolate. Identical to
// the migration file, so running both is safe.
let schemaPromise = null;
export function ensureChallengeSchema(env) {
  if (!schemaPromise) {
    if (!env?.DB) return Promise.reject(new Error("Database unavailable."));
    schemaPromise = env.DB.batch([
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS challenge_progress (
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
        )`
      ),
      env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_challenge_progress_student_period ON challenge_progress(student_id, period_type, period_key)"
      ),
      env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_challenge_progress_student_claim ON challenge_progress(student_id, claimed_at)"
      )
    ]).catch(error => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

// Advances every active daily and weekly challenge for one verified quiz.
// Returns the refreshed current challenges (with justCompleted flags for the
// result screen). Callers catch failures so quiz saving never breaks.
export async function applyQuizToChallenges(env, studentId, attempt, now = new Date()) {
  await ensureChallengeSchema(env);
  const dailyKey = dayKey(now);
  const weeklyKey = weekKey(now);
  const definitions = [...dailyDefinitions(dailyKey), ...weeklyDefinitions(weeklyKey)];
  const ids = definitions.map(def => def.id);
  const existing = await env.DB.prepare(
    `SELECT * FROM challenge_progress WHERE student_id = ? AND challenge_id IN (${inClause(ids)})`
  ).bind(studentId, ...ids).all();
  const byId = new Map((existing.results || []).map(row => [row.challenge_id, row]));
  const nowIso = now.toISOString();
  const statements = [];
  const items = [];

  for (const def of definitions) {
    const row = byId.get(def.id);
    const wasCompleted = Boolean(row?.completed_at);
    const previous = Math.min(def.target, Math.max(0, Number(row?.progress || 0)));
    const nextProgress = Math.min(def.target, advanceProgress(def, previous, attempt));
    const completed = wasCompleted || nextProgress >= def.target;
    const justCompleted = !wasCompleted && completed;
    statements.push(
      env.DB.prepare(
        `INSERT INTO challenge_progress
           (student_id, challenge_id, period_type, period_key, template_id, progress, target, completed_at, claimed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
         ON CONFLICT(student_id, challenge_id) DO UPDATE SET
           progress = excluded.progress,
           target = excluded.target,
           completed_at = COALESCE(challenge_progress.completed_at, excluded.completed_at),
           updated_at = excluded.updated_at`
      ).bind(
        studentId, def.id, def.periodType, def.periodKey, def.templateId,
        nextProgress, def.target, completed ? (row?.completed_at || nowIso) : null, nowIso, nowIso
      )
    );
    items.push({
      ...def,
      progress: nextProgress,
      completed,
      claimed: Boolean(row?.claimed_at),
      completedAt: completed ? (row?.completed_at || nowIso) : null,
      claimedAt: row?.claimed_at || null,
      justCompleted
    });
  }

  if (statements.length) await env.DB.batch(statements);
  return items;
}

export async function buildChallengeState(env, user, now = new Date()) {
  await ensureChallengeSchema(env);
  const dailyKey = dayKey(now);
  const week = isoWeekInfo(now);
  const daily = dailyDefinitions(dailyKey);
  const weekly = weeklyDefinitions(week.key);
  const current = [...daily, ...weekly];
  const ids = current.map(def => def.id);
  const rows = await env.DB.prepare(
    `SELECT * FROM challenge_progress WHERE student_id = ? AND challenge_id IN (${inClause(ids)})`
  ).bind(user.id, ...ids).all();
  const byId = new Map((rows.results || []).map(row => [row.challenge_id, row]));

  const unclaimedRows = await env.DB.prepare(
    `SELECT * FROM challenge_progress
     WHERE student_id = ? AND completed_at IS NOT NULL AND claimed_at IS NULL
     ORDER BY completed_at DESC LIMIT 40`
  ).bind(user.id).all();
  const currentIds = new Set(ids);
  const unclaimed = [];
  for (const row of unclaimedRows.results || []) {
    if (currentIds.has(row.challenge_id)) continue;
    const def = resolveDefinition(row.period_type, row.period_key, row.template_id);
    if (!def) continue;
    unclaimed.push({
      ...def,
      progress: def.target,
      completed: true,
      claimed: false,
      completedAt: row.completed_at || null
    });
    if (unclaimed.length >= 12) break;
  }

  return {
    daily: {
      periodKey: dailyKey,
      resetsAt: dailyResetsAt(now),
      challenges: daily.map(def => decorateDefinition(def, byId.get(def.id)))
    },
    weekly: {
      periodKey: week.key,
      resetsAt: week.end.toISOString(),
      challenges: weekly.map(def => decorateDefinition(def, byId.get(def.id)))
    },
    unclaimed,
    serverNow: now.toISOString()
  };
}
