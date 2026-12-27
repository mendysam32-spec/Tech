// Study Groups + Live Events — shared schema, scoring, settlement and state
// builders. Every helper is defensive: a missing migration must never break
// quiz saving, and payouts are claimed with conditional updates so two
// requests can never pay the same pool twice.
import {
  parseJson,
  cleanDisplay,
  normalizeCosmetics,
  GROUP_COSTS,
  GROUP_SEASON_DAYS,
  GROUP_MAX_MEMBERS,
  payoutSplitsFor
} from "./_utils.js";

export function pointsForScore(score) {
  const clean = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  return clean + (clean >= 100 ? 10 : 0);
}

export function splitPool(total, splits) {
  const pool = Math.max(0, Math.floor(Number(total) || 0));
  const parts = Array.isArray(splits) ? splits : [];
  if (!pool || !parts.length) return [];
  const amounts = parts.map(pct => Math.floor((pool * Number(pct || 0)) / 100));
  const distributed = amounts.reduce((sum, value) => sum + value, 0);
  amounts[0] += pool - distributed;
  return amounts;
}

export function liveEventPhase(event, nowIso) {
  if (!event) return "ended";
  if (event.status === "cancelled") return "cancelled";
  if (event.status === "settled" || event.settled_at) return "settled";
  if (nowIso < event.starts_at) return "upcoming";
  if (nowIso < event.ends_at) return "live";
  return "ended";
}

// Self-heal deployments where cloudflare/upgrade_groups_events.sql has not
// been run yet. Mirrors the migration file; safe to run alongside it.
let schemaPromise = null;
export function ensureGroupsEventsSchema(env) {
  if (!env?.DB) return Promise.reject(new Error("Database unavailable."));
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = env.DB;
      // Older databases may lack the diamond/cosmetic columns. Duplicate
      // column errors are expected once the migration has been applied.
      const alters = [
        "ALTER TABLE students ADD COLUMN diamonds INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE students ADD COLUMN cosmetics TEXT NOT NULL DEFAULT '{}'"
      ];
      for (const sql of alters) {
        try { await db.prepare(sql).run(); } catch (_) {}
      }
      await db.batch([
        db.prepare(
          `CREATE TABLE IF NOT EXISTS groups (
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
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS group_members (
            group_id TEXT NOT NULL,
            student_id TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'member',
            points INTEGER NOT NULL DEFAULT 0,
            attempts INTEGER NOT NULL DEFAULT 0,
            joined_at TEXT NOT NULL,
            PRIMARY KEY (group_id, student_id),
            FOREIGN KEY(group_id) REFERENCES groups(id),
            FOREIGN KEY(student_id) REFERENCES students(id)
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS group_invites (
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
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS group_attempts (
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
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS group_payouts (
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
          )`
        ),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_group_members_student ON group_members(student_id)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_group_invites_invitee ON group_invites(invitee_id, status)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_group_invites_group ON group_invites(group_id, status)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_group_attempts_group ON group_attempts(group_id, season)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_group_payouts_group ON group_payouts(group_id, season)"),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS live_events (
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
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS live_event_participants (
            event_id TEXT NOT NULL,
            student_id TEXT NOT NULL,
            points INTEGER NOT NULL DEFAULT 0,
            attempts INTEGER NOT NULL DEFAULT 0,
            joined_at TEXT NOT NULL,
            PRIMARY KEY (event_id, student_id),
            FOREIGN KEY(event_id) REFERENCES live_events(id),
            FOREIGN KEY(student_id) REFERENCES students(id)
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS live_event_attempts (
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
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS live_event_payouts (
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
          )`
        ),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_live_events_status ON live_events(status, ends_at)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_live_event_participants_event ON live_event_participants(event_id)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_live_event_attempts_event ON live_event_attempts(event_id, student_id)"),
        db.prepare("CREATE INDEX IF NOT EXISTS idx_live_event_payouts_event ON live_event_payouts(event_id, rank)")
      ]);
    })().catch(error => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

/* ===================== Quiz score hooks ===================== */

// Records a server-verified quiz attempt for a study group. Only members of
// an active group whose season is still running can score points.
export async function applyQuizToGroup(env, user, attempt) {
  const groupId = String(attempt?.groupId || "").trim().slice(0, 64);
  if (!groupId) return null;
  await ensureGroupsEventsSchema(env);
  const now = attempt.now instanceof Date ? attempt.now : new Date();
  const nowIso = now.toISOString();
  const fail = error => ({ applied: false, context: "group", groupId, error });

  const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ?").bind(groupId).first();
  if (!group) return fail("Group not found.");
  if (group.status !== "active") return fail("This group is no longer active.");
  const member = await env.DB.prepare(
    "SELECT * FROM group_members WHERE group_id = ? AND student_id = ?"
  ).bind(groupId, user.id).first();
  if (!member) return fail("Join this group before playing its challenges.");
  if (group.season_ends_at && nowIso >= group.season_ends_at) {
    return fail("This season has ended. Ask the owner to settle the prize pool and start a new season.");
  }

  const score = Math.max(0, Math.min(100, Math.round(Number(attempt.score) || 0)));
  const points = pointsForScore(score);
  const season = Number(group.season || 1);
  const attemptId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO group_attempts (id, group_id, student_id, season, subject, score, points, attempted_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(attemptId, groupId, user.id, season, String(attempt.subject || group.subject || "").slice(0, 60), score, points, nowIso, nowIso),
    env.DB.prepare(
      "UPDATE group_members SET points = points + ?, attempts = attempts + 1 WHERE group_id = ? AND student_id = ?"
    ).bind(points, groupId, user.id),
    env.DB.prepare("UPDATE groups SET total_points = total_points + ?, updated_at = ? WHERE id = ?").bind(points, nowIso, groupId)
  ]);
  const updated = await env.DB.prepare(
    "SELECT points, attempts FROM group_members WHERE group_id = ? AND student_id = ?"
  ).bind(groupId, user.id).first();
  const standing = await env.DB.prepare(
    "SELECT COUNT(*) AS ahead FROM group_members WHERE group_id = ? AND (points > ? OR (points = ? AND attempts < ?))"
  ).bind(groupId, Number(updated?.points || 0), Number(updated?.points || 0), Number(updated?.attempts || 0)).first();
  return {
    applied: true,
    context: "group",
    groupId,
    groupName: group.name,
    score,
    points,
    totalPoints: Number(updated?.points || 0),
    attempts: Number(updated?.attempts || 0),
    rank: Number(standing?.ahead || 0) + 1
  };
}

// Records a server-verified quiz attempt for an admin live event. The event
// must be live right now and the attempt must fit in the event's attempt cap.
export async function applyQuizToLiveEvent(env, user, attempt) {
  const eventId = String(attempt?.eventId || "").trim().slice(0, 64);
  if (!eventId) return null;
  await ensureGroupsEventsSchema(env);
  const now = attempt.now instanceof Date ? attempt.now : new Date();
  const nowIso = now.toISOString();
  const fail = error => ({ applied: false, context: "event", eventId, error });

  const event = await env.DB.prepare("SELECT * FROM live_events WHERE id = ?").bind(eventId).first();
  if (!event) return fail("Live event not found.");
  if (event.status === "cancelled") return fail("This live event was cancelled.");
  if (event.status === "settled" || event.status === "settling" || event.settled_at) {
    return fail("This live event has already ended.");
  }
  if (nowIso < event.starts_at) return fail("This live event has not started yet.");
  if (nowIso >= event.ends_at) return fail("This live event has ended.");

  await env.DB.prepare(
    `INSERT INTO live_event_participants (event_id, student_id, points, attempts, joined_at)
     VALUES (?, ?, 0, 0, ?)
     ON CONFLICT(event_id, student_id) DO NOTHING`
  ).bind(eventId, user.id, nowIso).run();

  const maxAttempts = Math.max(1, Number(event.max_attempts || 1));
  const score = Math.max(0, Math.min(100, Math.round(Number(attempt.score) || 0)));
  const points = pointsForScore(score);
  const update = await env.DB.prepare(
    `UPDATE live_event_participants
     SET points = points + ?, attempts = attempts + 1
     WHERE event_id = ? AND student_id = ? AND attempts < ?`
  ).bind(points, eventId, user.id, maxAttempts).run();
  if (!update.meta || !update.meta.changes) {
    return fail(`You have used all ${maxAttempts} attempt${maxAttempts === 1 ? "" : "s"} for this event.`);
  }
  try {
    await env.DB.prepare(
      `INSERT INTO live_event_attempts (id, event_id, student_id, subject, score, points, attempted_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), eventId, user.id, String(attempt.subject || event.subject || "").slice(0, 60), score, points, nowIso, nowIso).run();
  } catch (_) {}

  const updated = await env.DB.prepare(
    "SELECT points, attempts FROM live_event_participants WHERE event_id = ? AND student_id = ?"
  ).bind(eventId, user.id).first();
  const standing = await env.DB.prepare(
    "SELECT COUNT(*) AS ahead FROM live_event_participants WHERE event_id = ? AND (points > ? OR (points = ? AND attempts < ?))"
  ).bind(eventId, Number(updated?.points || 0), Number(updated?.points || 0), Number(updated?.attempts || 0)).first();
  const attempts = Number(updated?.attempts || 0);
  return {
    applied: true,
    context: "event",
    eventId,
    eventTitle: event.title,
    score,
    points,
    totalPoints: Number(updated?.points || 0),
    attempts,
    attemptsLeft: Math.max(0, maxAttempts - attempts),
    rank: Number(standing?.ahead || 0) + 1,
    rewardType: event.reward_type === "coins" ? "coins" : "diamonds",
    rewardPool: Math.max(0, Number(event.reward_pool || 0))
  };
}

/* ===================== Settlement ===================== */

// Ends the current group season and pays the prize pool to the top scorers.
// The status flip to "settling" is conditional on the season number so only
// one request can ever execute the payout for a given season.
export async function settleGroupSeason(env, groupId, options = {}) {
  await ensureGroupsEventsSchema(env);
  const now = options.now instanceof Date ? options.now : new Date();
  const nowIso = now.toISOString();
  const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ?").bind(groupId).first();
  if (!group) return { ok: false, error: "Group not found." };
  if (group.status !== "active") return { ok: false, error: "This group is not active." };
  const season = Number(group.season || 1);
  const seasonEnded = Boolean(group.season_ends_at && nowIso >= group.season_ends_at);
  if (!seasonEnded && options.allowEarly !== true) {
    return { ok: false, error: "The season is still running. Wait for it to end before settling." };
  }

  const claim = await env.DB.prepare(
    "UPDATE groups SET status = 'settling', updated_at = ? WHERE id = ? AND season = ? AND status = 'active'"
  ).bind(nowIso, groupId, season).run();
  if (!claim.meta || !claim.meta.changes) {
    return { ok: false, error: "This season was just settled. Refresh to see the new season." };
  }

  try {
    const attemptCountRow = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM group_attempts WHERE group_id = ? AND season = ?"
    ).bind(groupId, season).first();
    const totalAttempts = Number(attemptCountRow?.total || 0);
    if (totalAttempts === 0) {
      await env.DB.prepare("UPDATE groups SET status = 'active', updated_at = ? WHERE id = ? AND season = ?")
        .bind(nowIso, groupId, season).run();
      return { ok: false, error: "No group challenge attempts yet this season — nothing to settle." };
    }

    const rows = await env.DB.prepare(
      `SELECT gm.student_id, gm.points, gm.attempts, s.name AS student_name, s.profile_settings
       FROM group_members gm JOIN students s ON s.id = gm.student_id
       WHERE gm.group_id = ? AND gm.points > 0
       ORDER BY gm.points DESC, gm.attempts ASC, gm.joined_at ASC
       LIMIT 3`
    ).bind(groupId).all();
    const winners = rows.results || [];
    const pool = Math.max(0, Math.floor(Number(group.prize_pool || 0)));
    const amounts = splitPool(pool, payoutSplitsFor(winners.length));
    const nextSeason = season + 1;
    const nextEndsAt = new Date(now.getTime() + GROUP_SEASON_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const statements = [];
    const payouts = [];
    winners.forEach((row, index) => {
      const amount = amounts[index] || 0;
      payouts.push({
        studentId: row.student_id,
        name: displayName(row.student_name, row.profile_settings),
        rank: index + 1,
        points: Number(row.points || 0),
        amount
      });
      if (amount > 0) {
        statements.push(env.DB.prepare("UPDATE students SET coins = coins + ?, updated_at = datetime('now') WHERE id = ?").bind(amount, row.student_id));
      }
      statements.push(env.DB.prepare(
        `INSERT INTO group_payouts (id, group_id, student_id, season, rank, points, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(crypto.randomUUID(), groupId, row.student_id, season, index + 1, Number(row.points || 0), amount, nowIso));
    });
    statements.push(env.DB.prepare("UPDATE group_members SET points = 0, attempts = 0 WHERE group_id = ?").bind(groupId));
    statements.push(env.DB.prepare(
      `UPDATE groups
       SET prize_pool = 0, total_points = 0, season = ?, season_ends_at = ?, settled_at = NULL, status = 'active', updated_at = ?
       WHERE id = ? AND season = ?`
    ).bind(nextSeason, nextEndsAt, nowIso, groupId, season));
    await env.DB.batch(statements);
    return {
      ok: true,
      groupId,
      season,
      nextSeason,
      newSeasonEndsAt: nextEndsAt,
      prizePool: pool,
      totalAttempts,
      payouts
    };
  } catch (error) {
    try {
      await env.DB.prepare("UPDATE groups SET status = 'active', updated_at = ? WHERE id = ? AND status = 'settling' AND season = ?")
        .bind(nowIso, groupId, season).run();
    } catch (_) {}
    throw error;
  }
}

// Pays out a finished live event. Safe to call repeatedly: the first caller
// flips status to "settling", later callers see it is already settled.
export async function settleLiveEvent(env, eventId, now = new Date()) {
  await ensureGroupsEventsSchema(env);
  const nowIso = now.toISOString();
  const event = await env.DB.prepare("SELECT * FROM live_events WHERE id = ?").bind(eventId).first();
  if (!event) return { ok: false, error: "Live event not found." };
  if (event.status === "cancelled") return { ok: false, error: "This event was cancelled." };
  if (event.status === "settled" || event.status === "settling" || event.settled_at) {
    return { ok: true, alreadySettled: true, payouts: [] };
  }
  if (nowIso < event.ends_at) return { ok: false, error: "This event is still running." };

  const claim = await env.DB.prepare(
    "UPDATE live_events SET status = 'settling', updated_at = ? WHERE id = ? AND settled_at IS NULL AND status NOT IN ('settled','settling','cancelled')"
  ).bind(nowIso, eventId).run();
  if (!claim.meta || !claim.meta.changes) return { ok: true, alreadySettled: true, payouts: [] };

  try {
    const rows = await env.DB.prepare(
      `SELECT p.student_id, p.points, p.attempts, s.name AS student_name, s.profile_settings
       FROM live_event_participants p JOIN students s ON s.id = p.student_id
       WHERE p.event_id = ? AND p.points > 0
       ORDER BY p.points DESC, p.attempts ASC, p.joined_at ASC
       LIMIT 3`
    ).bind(eventId).all();
    const winners = rows.results || [];
    const rewardType = event.reward_type === "coins" ? "coins" : "diamonds";
    const pool = Math.max(0, Math.floor(Number(event.reward_pool || 0)));
    const amounts = splitPool(pool, payoutSplitsFor(winners.length));
    const column = rewardType === "coins" ? "coins" : "diamonds";
    const statements = [];
    const payouts = [];
    winners.forEach((row, index) => {
      const amount = amounts[index] || 0;
      payouts.push({
        studentId: row.student_id,
        name: displayName(row.student_name, row.profile_settings),
        rank: index + 1,
        points: Number(row.points || 0),
        amount
      });
      if (amount > 0) {
        statements.push(env.DB.prepare(`UPDATE students SET ${column} = ${column} + ?, updated_at = datetime('now') WHERE id = ?`).bind(amount, row.student_id));
      }
      statements.push(env.DB.prepare(
        `INSERT INTO live_event_payouts (id, event_id, student_id, rank, points, reward_type, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(crypto.randomUUID(), eventId, row.student_id, index + 1, Number(row.points || 0), rewardType, amount, nowIso));
    });
    statements.push(env.DB.prepare("UPDATE live_events SET status = 'settled', settled_at = ?, updated_at = ? WHERE id = ?").bind(nowIso, nowIso, eventId));
    await env.DB.batch(statements);
    return { ok: true, eventId, rewardType, rewardPool: pool, payouts };
  } catch (error) {
    try {
      await env.DB.prepare("UPDATE live_events SET status = 'active', updated_at = ? WHERE id = ? AND status = 'settling'").bind(nowIso, eventId).run();
    } catch (_) {}
    throw error;
  }
}

// Auto-settles any live event whose end time has passed. Best-effort: callers
// wrap this in try/catch so listing events never fails on a payout error.
export async function settleDueLiveEvents(env, now = new Date()) {
  await ensureGroupsEventsSchema(env);
  const nowIso = now.toISOString();
  const due = await env.DB.prepare(
    "SELECT id FROM live_events WHERE ends_at <= ? AND settled_at IS NULL AND status NOT IN ('settled','settling','cancelled') ORDER BY ends_at ASC LIMIT 20"
  ).bind(nowIso).all();
  const results = [];
  for (const row of due.results || []) {
    try {
      results.push(await settleLiveEvent(env, row.id, now));
    } catch (_) {}
  }
  return results;
}

/* ===================== View builders ===================== */

function displayName(name, profileSettings) {
  const profile = parseJson(profileSettings, {});
  return cleanDisplay(profile.nickname || name || "Student", 40) || "Student";
}

function memberView(row) {
  const profile = parseJson(row.profile_settings, {});
  const cosmetics = normalizeCosmetics(row.cosmetics);
  return {
    studentId: row.student_id,
    name: displayName(row.student_name, row.profile_settings),
    avatar: profile.avatar || "avatar1",
    frame: cosmetics.frame,
    title: cosmetics.title,
    role: row.role || "member",
    points: Number(row.points || 0),
    attempts: Number(row.attempts || 0),
    joinedAt: row.joined_at || ""
  };
}

export async function buildGroupsState(env, user, now = new Date()) {
  await ensureGroupsEventsSchema(env);
  const nowIso = now.toISOString();
  const groupRows = await env.DB.prepare(
    `SELECT g.*, s.name AS owner_name, s.profile_settings AS owner_profile,
            (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) AS member_count
     FROM groups g JOIN students s ON s.id = g.owner_id
     WHERE g.status = 'active'
     ORDER BY g.created_at DESC LIMIT 60`
  ).all();
  const inviteRows = await env.DB.prepare(
    `SELECT gi.id, gi.group_id, gi.created_at, g.name AS group_name, g.subject, g.entry_fee, g.prize_pool, g.season, g.season_ends_at,
            s.name AS inviter_name, s.profile_settings AS inviter_profile
     FROM group_invites gi
     JOIN groups g ON g.id = gi.group_id
     JOIN students s ON s.id = gi.inviter_id
     WHERE gi.invitee_id = ? AND gi.status = 'pending' AND g.status = 'active'
     ORDER BY gi.created_at DESC LIMIT 30`
  ).bind(user.id).all();
  const pendingInviteGroups = new Set((inviteRows.results || []).map(row => row.group_id));

  const groups = [];
  for (const g of groupRows.results || []) {
    const memberRows = await env.DB.prepare(
      `SELECT gm.student_id, gm.role, gm.points, gm.attempts, gm.joined_at,
              s.name AS student_name, s.profile_settings, s.cosmetics
       FROM group_members gm JOIN students s ON s.id = gm.student_id
       WHERE gm.group_id = ?
       ORDER BY gm.points DESC, gm.attempts ASC, gm.joined_at ASC`
    ).bind(g.id).all();
    const members = (memberRows.results || []).map(memberView);
    members.sort((a, b) => b.points - a.points || a.attempts - b.attempts || String(a.joinedAt).localeCompare(String(b.joinedAt)));
    const leaderboard = members.map((m, index) => ({ ...m, rank: index + 1 }));
    const mine = members.find(m => m.studentId === user.id) || null;
    const isMember = Boolean(mine);
    const isPublic = Boolean(Number(g.is_public || 0));
    if (!isMember && !isPublic) continue; // private groups stay hidden

    let payouts = [];
    if (isMember) {
      const payoutRows = await env.DB.prepare(
        `SELECT gp.season, gp.rank, gp.points, gp.amount, gp.created_at, s.name AS student_name, s.profile_settings
         FROM group_payouts gp JOIN students s ON s.id = gp.student_id
         WHERE gp.group_id = ? ORDER BY gp.created_at DESC, gp.rank ASC LIMIT 6`
      ).bind(g.id).all();
      payouts = (payoutRows.results || []).map(row => ({
        season: Number(row.season || 1),
        rank: Number(row.rank || 1),
        points: Number(row.points || 0),
        amount: Number(row.amount || 0),
        name: displayName(row.student_name, row.profile_settings),
        createdAt: row.created_at || ""
      }));
    }

    const myEntry = mine ? leaderboard.find(m => m.studentId === user.id) : null;
    groups.push({
      id: g.id,
      name: g.name,
      description: g.description || "",
      subject: g.subject || "Technical Drawing",
      ownerId: g.owner_id,
      ownerName: displayName(g.owner_name, g.owner_profile),
      entryFee: Number(g.entry_fee || GROUP_COSTS.entryFee),
      prizePool: Number(g.prize_pool || 0),
      isPublic,
      status: g.status,
      season: Number(g.season || 1),
      seasonEndsAt: g.season_ends_at || "",
      seasonEnded: Boolean(g.season_ends_at && nowIso >= g.season_ends_at),
      totalPoints: Number(g.total_points || 0),
      memberCount: members.length,
      maxMembers: GROUP_MAX_MEMBERS,
      myRole: mine ? mine.role : "",
      isMember,
      myPoints: mine ? mine.points : 0,
      myAttempts: mine ? mine.attempts : 0,
      myRank: myEntry ? myEntry.rank : 0,
      hasPendingInvite: pendingInviteGroups.has(g.id),
      leaderboard,
      payouts,
      createdAt: g.created_at || "",
      updatedAt: g.updated_at || ""
    });
  }
  groups.sort((a, b) => Number(b.isMember) - Number(a.isMember) || String(b.createdAt).localeCompare(String(a.createdAt)));

  const invites = (inviteRows.results || []).map(row => ({
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    subject: row.subject || "Technical Drawing",
    entryFee: Number(row.entry_fee || GROUP_COSTS.entryFee),
    prizePool: Number(row.prize_pool || 0),
    season: Number(row.season || 1),
    seasonEndsAt: row.season_ends_at || "",
    inviterName: displayName(row.inviter_name, row.inviter_profile),
    createdAt: row.created_at || ""
  }));

  return {
    costs: {
      create: GROUP_COSTS.create,
      invite: GROUP_COSTS.invite,
      makePublic: GROUP_COSTS.makePublic,
      entryFee: GROUP_COSTS.entryFee,
      seasonDays: GROUP_SEASON_DAYS,
      maxMembers: GROUP_MAX_MEMBERS
    },
    groups,
    invites,
    serverNow: nowIso
  };
}

function liveEventBase(event, nowIso) {
  return {
    id: event.id,
    title: event.title || "Live event",
    description: event.description || "",
    subject: event.subject || "Technical Drawing",
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    rewardType: event.reward_type === "coins" ? "coins" : "diamonds",
    rewardPool: Math.max(0, Math.floor(Number(event.reward_pool || 0))),
    maxAttempts: Math.max(1, Number(event.max_attempts || 1)),
    status: event.status || "active",
    phase: liveEventPhase(event, nowIso),
    settledAt: event.settled_at || "",
    createdAt: event.created_at || "",
    updatedAt: event.updated_at || ""
  };
}

function participantView(row, index) {
  const profile = parseJson(row.profile_settings, {});
  const cosmetics = normalizeCosmetics(row.cosmetics);
  return {
    studentId: row.student_id,
    name: displayName(row.student_name, row.profile_settings),
    avatar: profile.avatar || "avatar1",
    frame: cosmetics.frame,
    title: cosmetics.title,
    points: Number(row.points || 0),
    attempts: Number(row.attempts || 0),
    joinedAt: row.joined_at || "",
    rank: index + 1
  };
}

async function payoutsForEvent(env, eventId) {
  const payoutRows = await env.DB.prepare(
    `SELECT lp.event_id, lp.student_id, lp.rank, lp.points, lp.reward_type, lp.amount, lp.created_at,
            s.name AS student_name, s.profile_settings
     FROM live_event_payouts lp JOIN students s ON s.id = lp.student_id
     WHERE lp.event_id = ? ORDER BY lp.rank ASC LIMIT 10`
  ).bind(eventId).all();
  return (payoutRows.results || []).map(row => ({
    studentId: row.student_id,
    name: displayName(row.student_name, row.profile_settings),
    rank: Number(row.rank || 1),
    points: Number(row.points || 0),
    rewardType: row.reward_type === "coins" ? "coins" : "diamonds",
    amount: Number(row.amount || 0),
    createdAt: row.created_at || ""
  }));
}

export async function buildLiveEventsState(env, user, now = new Date()) {
  await ensureGroupsEventsSchema(env);
  const nowIso = now.toISOString();
  const rows = await env.DB.prepare(
    "SELECT * FROM live_events WHERE status != 'cancelled' ORDER BY created_at DESC LIMIT 40"
  ).all();
  const events = [];
  for (const event of rows.results || []) {
    const participantRows = await env.DB.prepare(
      `SELECT p.student_id, p.points, p.attempts, p.joined_at,
              s.name AS student_name, s.profile_settings, s.cosmetics
       FROM live_event_participants p JOIN students s ON s.id = p.student_id
       WHERE p.event_id = ?
       ORDER BY p.points DESC, p.attempts ASC, p.joined_at ASC`
    ).bind(event.id).all();
    const participants = (participantRows.results || []).map(participantView);
    const payouts = await payoutsForEvent(env, event.id);
    const payoutByStudent = new Map(payouts.map(p => [p.studentId, p.amount]));
    const leaderboard = participants.slice(0, 10).map(p => ({
      ...p,
      payout: payoutByStudent.get(p.studentId) || 0
    }));
    const mine = participants.find(p => p.studentId === user.id) || null;
    const base = liveEventBase(event, nowIso);
    events.push({
      ...base,
      participantCount: participants.length,
      leaderboard,
      payouts,
      myEntry: mine ? {
        points: mine.points,
        attempts: mine.attempts,
        rank: mine.rank,
        payout: payoutByStudent.get(user.id) || 0
      } : null
    });
  }
  // Running events first, then upcoming, then ended/settled.
  const order = { live: 0, upcoming: 1, ended: 2, settled: 3, cancelled: 4 };
  events.sort((a, b) => (order[a.phase] ?? 9) - (order[b.phase] ?? 9) || String(a.startsAt).localeCompare(String(b.startsAt)));
  return { events, serverNow: nowIso };
}

export async function buildAdminLiveEventsState(env, now = new Date()) {
  await ensureGroupsEventsSchema(env);
  const nowIso = now.toISOString();
  const rows = await env.DB.prepare("SELECT * FROM live_events ORDER BY created_at DESC LIMIT 100").all();
  const events = [];
  for (const event of rows.results || []) {
    const participantRows = await env.DB.prepare(
      `SELECT p.student_id, p.points, p.attempts, p.joined_at,
              s.name AS student_name, s.profile_settings, s.cosmetics
       FROM live_event_participants p JOIN students s ON s.id = p.student_id
       WHERE p.event_id = ?
       ORDER BY p.points DESC, p.attempts ASC, p.joined_at ASC`
    ).bind(event.id).all();
    const participants = (participantRows.results || []).map(participantView);
    const payouts = await payoutsForEvent(env, event.id);
    const payoutByStudent = new Map(payouts.map(p => [p.studentId, p.amount]));
    events.push({
      ...liveEventBase(event, nowIso),
      createdBy: event.created_by || "",
      participantCount: participants.length,
      leaderboard: participants.slice(0, 20).map(p => ({
        ...p,
        payout: payoutByStudent.get(p.studentId) || 0
      })),
      payouts
    });
  }
  return { events, serverNow: nowIso };
}
