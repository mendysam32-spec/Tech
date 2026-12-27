const DEFAULT_PROFILE = {
  avatar: "avatar1", accent: "blue", motivationStyle: "balanced", quizLength: 15,
  timerMode: "standard", feedbackMode: "end", dailyGoal: 1, soundEnabled: false,
  profilePhoto: "",
  unlockedAvatars: ["avatar1"],
  successfulQuizzes: 0,
  tipsEnabled: true,
  tutorialDone: false
};

// Coin economy is server-owned. Keep these values in sync with js/storage.js.
// Feature -> { coin price: duration in days }.
// Exam Prep is always free for Technical Drawing (handled in the client); the
// other features are app-wide unlocks. Coins can only be earned for now, so the
// same table is ready for paid coin packs later without changing entitlements.
export const DAY_MS = 24 * 60 * 60 * 1000;
export const MONTH_MS = 30 * DAY_MS;
export const FEATURE_PRICES = Object.freeze({
  exam_prep: Object.freeze({ 25: 30, 50: 60, 75: 150, 100: 365 }),
  double_xp: Object.freeze({ 40: 1, 150: 7, 400: 30 }),
  streak_shield: Object.freeze({ 50: 7, 150: 30 }),
  premium_themes: Object.freeze({ 100: 30, 250: 90, 500: 365 })
});
// Diamond-funded cosmetics (avatar frames and profile titles). Prices are in
// diamonds ("gems"). Keep identical to TM_COSMETIC_CATALOG in js/storage.js.
export const COSMETIC_CATALOG = Object.freeze({
  frame_bronze: Object.freeze({ id: "frame_bronze", type: "frame", name: "Bronze Frame", price: 30 }),
  frame_silver: Object.freeze({ id: "frame_silver", type: "frame", name: "Silver Frame", price: 60 }),
  frame_gold: Object.freeze({ id: "frame_gold", type: "frame", name: "Gold Frame", price: 120 }),
  frame_neon: Object.freeze({ id: "frame_neon", type: "frame", name: "Neon Frame", price: 180 }),
  frame_flame: Object.freeze({ id: "frame_flame", type: "frame", name: "Flame Frame", price: 240 }),
  frame_galaxy: Object.freeze({ id: "frame_galaxy", type: "frame", name: "Galaxy Frame", price: 320 }),
  title_scholar: Object.freeze({ id: "title_scholar", type: "title", name: "Scholar", price: 20 }),
  title_quiz_master: Object.freeze({ id: "title_quiz_master", type: "title", name: "Quiz Master", price: 50 }),
  title_td_pro: Object.freeze({ id: "title_td_pro", type: "title", name: "TD Pro", price: 80 }),
  title_streak_legend: Object.freeze({ id: "title_streak_legend", type: "title", name: "Streak Legend", price: 100 }),
  title_monster: Object.freeze({ id: "title_monster", type: "title", name: "Tech Monster", price: 180 })
});
export function normalizeCosmetics(value) {
  const source = typeof value === "string" ? parseJson(value, {}) : value;
  const data = source && typeof source === "object" && !Array.isArray(source) ? source : {};
  const owned = [...new Set((Array.isArray(data.owned) ? data.owned : []).map(id => String(id || "").trim()).filter(id => COSMETIC_CATALOG[id]))];
  const frameItem = COSMETIC_CATALOG[data.frame];
  const titleItem = COSMETIC_CATALOG[data.title];
  return {
    owned,
    frame: frameItem && frameItem.type === "frame" && owned.includes(frameItem.id) ? frameItem.id : "",
    title: titleItem && titleItem.type === "title" && owned.includes(titleItem.id) ? titleItem.id : ""
  };
}

// Study groups + admin live events constants (server-owned costs and payouts).
export const GROUP_COSTS = Object.freeze({ create: 100, invite: 15, makePublic: 50, entryFee: 25 });
export const GROUP_SEASON_DAYS = 14;
export const GROUP_MAX_MEMBERS = 30;
export const LIVE_EVENT_REWARD_TYPES = Object.freeze(["diamonds", "coins"]);
// Share of the prize pool paid to the top 1 / 2 / 3 scorers (percent).
export function payoutSplitsFor(count) {
  if (count <= 1) return [100];
  if (count === 2) return [70, 30];
  return [60, 25, 15];
}
export function levelRewardCoins(nextLevel) {
  return Math.round(75 * Number(nextLevel || 0));
}
export function normalizeFeatureUnlocks(value) {
  const source = typeof value === "string" ? parseJson(value, {}) : value;
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  const unlocks = {};
  Object.entries(source).forEach(([id, expiry]) => {
    const when = Number(expiry);
    if (id && Number.isFinite(when) && when > 0) unlocks[String(id).slice(0, 40)] = when;
  });
  return unlocks;
}
export function isFeatureActive(user, featureId, now = Date.now()) {
  if (!user) return false;
  const raw = user.feature_unlocks !== undefined ? user.feature_unlocks : user.featureUnlocks;
  const unlocks = normalizeFeatureUnlocks(raw);
  return Number(unlocks[featureId] || 0) > now;
}

const BADGES = [
  { id: "first_quiz", rule: user => Number(user.total_quizzes || 0) >= 1 },
  { id: "sharp_70", rule: user => Number(user.best_score || 0) >= 70 },
  { id: "elite_90", rule: user => Number(user.best_score || 0) >= 90 },
  { id: "level_5", rule: user => Number(user.level || 1) >= 5 },
  { id: "streak_3", rule: user => Number(user.streak || 0) >= 3 },
  { id: "ultimate_gold", rule: user => canUseUltimate(user) }
];

export function json(data, status = 200, request) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
  };
  // Reflect same-origin/.pages.dev origin instead of wildcard (*).
  if (request) {
    const origin = request.headers.get("Origin") || "";
    if (origin && origin.endsWith(".pages.dev")) {
      headers["Access-Control-Allow-Origin"] = origin;
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}
export function parseJson(value, fallback) { if (!value) return fallback; try { return JSON.parse(value); } catch (_) { return fallback; } }
// Password hashing: PBKDF2-HMAC-SHA-256 with a random per-password salt.
// Cloudflare Workers rejects PBKDF2 above 100,000 iterations, so that is the
// current maximum. The stored format is:
//   pbkdf2_sha256$<iterations>$<base64 salt>$<base64 derived key>
// Legacy unsalted SHA-256 hashes (64 hex chars) still verify once and are
// upgraded by the login endpoints after a successful sign-in.
export const PASSWORD_HASH_SCHEME = "pbkdf2_sha256";
export const PASSWORD_HASH_ITERATIONS = 100000;
export const PASSWORD_HASH_MAX_ITERATIONS = 100000;
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_KEY_BITS = 256;

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}
function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
export function constantTimeEqual(a, b) {
  const left = String(a == null ? "" : a);
  const right = String(b == null ? "" : b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
async function derivePbkdf2(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password == null ? "" : password)),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    keyMaterial,
    PASSWORD_KEY_BITS
  );
  return new Uint8Array(bits);
}
async function legacySha256(password) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(password == null ? "" : password)));
  return [...new Uint8Array(hashBuffer)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(PASSWORD_SALT_BYTES));
  const derived = await derivePbkdf2(password, salt, PASSWORD_HASH_ITERATIONS);
  return `${PASSWORD_HASH_SCHEME}$${PASSWORD_HASH_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}
// Returns { ok, needsRehash }. `needsRehash` is true when a legacy hash or an
// older iteration count verified correctly, so the caller can upgrade it.
export async function verifyPassword(password, stored) {
  const value = String(stored == null ? "" : stored);
  if (!value) return { ok: false, needsRehash: false };
  if (value.startsWith(PASSWORD_HASH_SCHEME + "$")) {
    try {
      const parts = value.split("$");
      if (parts.length !== 4) return { ok: false, needsRehash: false };
      const iterations = Number(parts[1]);
      if (!Number.isInteger(iterations) || iterations < 1000 || iterations > PASSWORD_HASH_MAX_ITERATIONS) {
        return { ok: false, needsRehash: false };
      }
      const salt = base64ToBytes(parts[2]);
      if (!salt.length) return { ok: false, needsRehash: false };
      const actual = bytesToBase64(await derivePbkdf2(password, salt, iterations));
      const ok = constantTimeEqual(actual, parts[3]);
      return { ok, needsRehash: ok && iterations < PASSWORD_HASH_ITERATIONS };
    } catch (_) {
      return { ok: false, needsRehash: false };
    }
  }
  if (/^[a-f0-9]{64}$/i.test(value)) {
    try {
      const ok = constantTimeEqual(await legacySha256(password), value.toLowerCase());
      return { ok, needsRehash: ok };
    } catch (_) {
      return { ok: false, needsRehash: false };
    }
  }
  return { ok: false, needsRehash: false };
}
export function usernameFrom(value) { return String(value || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 50); }
// Plain-text display values only (names, nicknames, titles). Prevents stored
// HTML/script payloads from ever reaching a renderer.
export function cleanDisplay(value, max = 120) {
  return String(value == null ? "" : value)
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
// Keep this identical to js/storage.js levelFromXP / totalXPForLevel.
export function xpPerLevel(baseLevel) {
  const l = Math.max(1, Number(baseLevel || 1));
  return Math.round(100 * Math.pow(1.4, l - 1));
}
export function totalXPForLevel(targetLevel) {
  const t = Math.max(1, Number(targetLevel || 1));
  let total = 0;
  for (let l = 1; l < t; l++) total += xpPerLevel(l);
  return total;
}
export function levelFromXP(xp) {
  const total = Number(xp || 0);
  let level = 1;
  while (totalXPForLevel(level + 1) <= total) level++;
  return level;
}
export function getAdminRecoveryEmail(env) {
  return String(env.ADMIN_RECOVERY_EMAIL || env.RECOVERY_EMAIL || "mendysam32@gmail.com").trim().toLowerCase();
}
export function isRecoveryEmail(value, env) {
  return String(value || "").trim().toLowerCase() === getAdminRecoveryEmail(env);
}
export function normalizeEmail(value) { return String(value || "").trim().toLowerCase(); }
export function isValidEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim()); }
export function parseEmailFrom(value) {
  // Extract email like "Name <email@domain>" -> email@domain, else raw
  const s = String(value || "").trim();
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim().toLowerCase();
}

export function normalizeUnlockedAvatars(value, user = {}) {
  // Never trust a client-supplied unlock list. Avatars are derived only from
  // server-owned progress (successful quizzes) and earned badges.
  const unlocked = ["avatar1"];
  const successCount = Number(user.successful_quizzes || user.successfulQuizzes || user.profile?.successfulQuizzes || 0);
  for (let i = 2; i <= Math.min(10, successCount + 1); i++) {
    const id = `avatar${i}`;
    if (!unlocked.includes(id)) unlocked.push(id);
  }
  const badges = Array.isArray(user.badges) ? user.badges : parseJson(user.badges, []);
  if (badges.includes("legendary_winner") && !unlocked.includes("avatar10")) unlocked.push("avatar10");
  return [...new Set(unlocked)];
}
export function canUseAvatar(user, avatar, profile = null) {
  const p = profile || { ...DEFAULT_PROFILE, ...parseJson(user.profile_settings, {}) };
  if (avatar === "custom-photo") return canUseUltimate(user) && Boolean(p.profilePhoto);
  return normalizeUnlockedAvatars(p.unlockedAvatars, { ...user, profile: p }).includes(avatar);
}

export function normalizeAllowedSubjects(value) {
  if (value == null || value === "") return null;
  let list = Array.isArray(value) ? value : [];
  if (typeof value === "string") { try { const p = JSON.parse(value); return normalizeAllowedSubjects(p); } catch (_) { list = value.split(","); } }
  list = list.map(s => String(s).trim()).filter(Boolean);
  return list.length ? [...new Set(list)] : null;
}
export function publicUser(row) {
  const profile = { ...DEFAULT_PROFILE, ...parseJson(row.profile_settings, {}) };
  profile.nickname = cleanDisplay(profile.nickname, 24);
  profile.successfulQuizzes = Number(profile.successfulQuizzes || 0);
  profile.unlockedAvatars = normalizeUnlockedAvatars(profile.unlockedAvatars, { ...row, profile });
  if (!canUseUltimate(row)) {
    profile.profilePhoto = "";
    if (profile.avatar === "custom-photo") profile.avatar = "avatar1";
  }
  if (!canUseAvatar(row, profile.avatar || row.avatar || "avatar1", profile)) profile.avatar = "avatar1";
  return { id: row.id, username: row.username || usernameFrom(row.name), name: cleanDisplay(row.name, 80), class: row.student_class || "General", xp: row.xp || 0, level: levelFromXP(row.xp || 0), bestScore: row.best_score || 0, totalQuizzes: row.total_quizzes || 0, avatar: profile.avatar || row.avatar || "avatar1", profile, streak: row.streak || 0, dailyQuizCount: row.daily_quiz_count || 0, lastPlayedDate: row.last_played_date || "", badges: parseJson(row.badges, []), topicStats: parseJson(row.topic_stats, {}), coins: Math.max(0, Math.floor(Number(row.coins || 0))), diamonds: Math.max(0, Math.floor(Number(row.diamonds || 0))), featureUnlocks: normalizeFeatureUnlocks(row.feature_unlocks), cosmetics: normalizeCosmetics(row.cosmetics), allowedSubjects: normalizeAllowedSubjects(row.allowed_subjects), createdAt: row.created_at || "", updatedAt: row.updated_at || "" };
}
export function publicStaff(row) { return { id: row.id, role: row.role, name: cleanDisplay(row.name, 80), username: cleanDisplay(row.username, 50), subject: cleanDisplay(row.subject || "All Subjects", 80) }; }
export function canUseUltimate(user) { return Number(user.best_score || user.bestScore || 0) >= 95 || levelFromXP(user.xp || 0) >= 10 || Number(user.level || 1) >= 10; }
export function todayKey() { return new Date().toISOString().slice(0, 10); }
export function yesterdayKey() { const date = new Date(); date.setUTCDate(date.getUTCDate() - 1); return date.toISOString().slice(0, 10); }
function isPerSubjectStats(stats) { const values = Object.values(stats || {}); if (!values.length) return false; return values.some(v => v && typeof v === "object" && !("correct" in v || "total" in v)); }
export function topicStatsForSubject(topicStats, subject) { const stats = topicStats || {}; if (!subject) return {}; if (isPerSubjectStats(stats)) return { ...(stats[subject] || {}) }; if (String(subject).toLowerCase() === "technical drawing") return { ...stats }; return {}; }
export function mergeTopicStats(existing, topicResults, defaultSubject = "") { const stats = { ...(existing || {}) }; const perSubject = isPerSubjectStats(stats); let base = {}; if (perSubject) { Object.entries(stats).forEach(([subj, topics]) => { base[subj] = { ...(topics || {}) }; }); } else if (Object.keys(stats).length) { base = { "Technical Drawing": { ...stats } }; } (topicResults || []).forEach(result => { const subject = String(result.subject || defaultSubject || "Technical Drawing").slice(0, 60); const topic = String(result.topic || "General").slice(0, 40); if (!base[subject]) base[subject] = {}; const current = base[subject][topic] || { correct: 0, total: 0 }; current.correct = Number(current.correct || 0) + (result.correct ? 1 : 0); current.total = Number(current.total || 0) + 1; base[subject][topic] = current; }); return base; }
export function unlockedBadges(user, existingBadges = []) { const earned = BADGES.filter(badge => badge.rule(user)).map(badge => badge.id); return [...new Set([...existingBadges, ...earned])]; }
export async function getUserFromToken(env, request) { const auth = request.headers.get("Authorization") || ""; const token = auth.replace("Bearer ", "").trim(); if (!token) return null; const session = await env.DB.prepare("SELECT student_id FROM sessions WHERE token = ? AND expires_at > datetime('now')").bind(token).first(); if (!session) return null; await env.DB.prepare("UPDATE sessions SET expires_at = datetime('now', '+3650 days') WHERE token = ? AND expires_at < datetime('now', '+90 days')").bind(token).run(); return env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(session.student_id).first(); }
export async function getStaffFromToken(env, request) { const auth = request.headers.get("Authorization") || ""; const token = auth.replace("Bearer ", "").trim(); if (!token) return null; const session = await env.DB.prepare("SELECT staff_id FROM staff_sessions WHERE token = ? AND expires_at > datetime('now')").bind(token).first(); if (!session) return null; return env.DB.prepare("SELECT * FROM staff_users WHERE id = ?").bind(session.staff_id).first(); }
export async function requireStaff(env, request, adminOnly = false) { const staff = await getStaffFromToken(env, request); if (!staff) return { error: json({ error: "Staff login required." }, 401) }; if (adminOnly && staff.role !== "admin") return { error: json({ error: "Admin permission required." }, 403) }; return { staff }; }
export async function ensureDefaultSubjects(env) {
  const defaults = ["Technical Drawing", "English", "Maths", "Science", "SES"];
  for (const name of defaults) {
    const row = await env.DB.prepare("SELECT id FROM subjects WHERE lower(name)=lower(?)").bind(name).first();
    if (!row) await env.DB.prepare("INSERT INTO subjects (id, name, created_at, updated_at) VALUES (?, ?, datetime('now'), datetime('now'))").bind(crypto.randomUUID(), name).run();
  }
}
export async function ensureDefaultSubject(env) { await ensureDefaultSubjects(env); }
export async function createStudentSession(env, user) { const token = crypto.randomUUID() + crypto.randomUUID(); await env.DB.prepare("INSERT INTO sessions (token, student_id, expires_at, created_at) VALUES (?, ?, datetime('now', '+3650 days'), datetime('now'))").bind(token, user.id).run(); return token; }
export async function createStaffSession(env, staff) { const token = crypto.randomUUID() + crypto.randomUUID(); await env.DB.prepare("INSERT INTO staff_sessions (token, staff_id, expires_at, created_at) VALUES (?, ?, datetime('now', '+12 hours'), datetime('now'))").bind(token, staff.id).run(); return token; }
