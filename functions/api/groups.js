import {
  json,
  publicUser,
  getUserFromToken,
  cleanDisplay,
  GROUP_COSTS,
  GROUP_SEASON_DAYS,
  GROUP_MAX_MEMBERS
} from "./_utils.js";
import {
  ensureGroupsEventsSchema,
  buildGroupsState,
  settleGroupSeason
} from "./_groups_events.js";

const DAY_MS = 24 * 60 * 60 * 1000;

async function resolveSubject(env, value) {
  const wanted = cleanDisplay(value, 60);
  if (!wanted) return "Technical Drawing";
  try {
    const row = await env.DB.prepare("SELECT name FROM subjects WHERE lower(name) = lower(?) LIMIT 1").bind(wanted).first();
    if (row?.name) return row.name;
  } catch (_) {}
  return "Technical Drawing";
}

async function spendCoins(env, userId, amount) {
  const price = Math.max(0, Math.floor(Number(amount) || 0));
  if (!price) return true;
  const update = await env.DB.prepare(
    "UPDATE students SET coins = coins - ?, updated_at = datetime('now') WHERE id = ? AND coins >= ?"
  ).bind(price, userId, price).run();
  return Boolean(update.meta && update.meta.changes);
}

async function refundCoins(env, userId, amount) {
  const price = Math.max(0, Math.floor(Number(amount) || 0));
  if (!price) return;
  try {
    await env.DB.prepare("UPDATE students SET coins = coins + ?, updated_at = datetime('now') WHERE id = ?").bind(price, userId).run();
  } catch (_) {}
}

async function freshState(env, userId, now = new Date()) {
  const fresh = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(userId).first();
  const state = await buildGroupsState(env, fresh, now);
  return { user: publicUser(fresh), ...state };
}

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  try {
    await ensureGroupsEventsSchema(env);
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);
    const state = await buildGroupsState(env, user);
    return json({ user: publicUser(user), ...state });
  } catch (_) {
    return json({ error: "Could not load groups." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    await ensureGroupsEventsSchema(env);
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "").trim();
    const now = new Date();
    const nowIso = now.toISOString();

    /* ---------- Create a group (costs coins) ---------- */
    if (action === "create") {
      const name = cleanDisplay(body.name, 40);
      if (name.length < 3) return json({ error: "Group name must be at least 3 characters." }, 400);
      const description = cleanDisplay(body.description, 240);
      const subject = await resolveSubject(env, body.subject);
      const duplicate = await env.DB.prepare(
        "SELECT id FROM groups WHERE lower(name) = lower(?) AND status = 'active' LIMIT 1"
      ).bind(name).first();
      if (duplicate) return json({ error: "A group with that name already exists. Pick another name." }, 400);

      const cost = GROUP_COSTS.create;
      const coins = Math.max(0, Number(user.coins || 0));
      if (coins < cost) {
        return json({ error: `Creating a group costs ${cost} gold coins. You need ${cost - coins} more.` }, 400);
      }
      if (!(await spendCoins(env, user.id, cost))) {
        return json({ error: "Not enough gold coins to create a group." }, 400);
      }
      const groupId = crypto.randomUUID();
      const seasonEndsAt = new Date(now.getTime() + GROUP_SEASON_DAYS * DAY_MS).toISOString();
      try {
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO groups (id, name, description, subject, owner_id, entry_fee, prize_pool, is_public, status, season, season_ends_at, total_points, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, 0, 'active', 1, ?, 0, ?, ?)`
          ).bind(groupId, name, description, subject, user.id, GROUP_COSTS.entryFee, seasonEndsAt, nowIso, nowIso),
          env.DB.prepare(
            "INSERT INTO group_members (group_id, student_id, role, points, attempts, joined_at) VALUES (?, ?, 'owner', 0, 0, ?)"
          ).bind(groupId, user.id, nowIso)
        ]);
      } catch (error) {
        await refundCoins(env, user.id, cost);
        throw error;
      }
      return json({
        success: true,
        message: `Group "${name}" created for ${cost} coins! Invite students or make it public so they can join.`,
        groupId,
        ...(await freshState(env, user.id, now))
      }, 200);
    }

    /* ---------- Invite a student (costs coins) ---------- */
    if (action === "invite") {
      const groupId = String(body.groupId || "").trim().slice(0, 64);
      const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ? AND status = 'active'").bind(groupId).first();
      if (!group) return json({ error: "Group not found." }, 404);
      const member = await env.DB.prepare(
        "SELECT * FROM group_members WHERE group_id = ? AND student_id = ?"
      ).bind(groupId, user.id).first();
      if (!member) return json({ error: "Only group members can invite students." }, 403);

      const identifier = cleanDisplay(body.username, 50);
      if (!identifier) return json({ error: "Enter the username of the student you want to invite." }, 400);
      const target = await env.DB.prepare(
        `SELECT * FROM students
         WHERE lower(username) = lower(?) OR lower(name) = lower(?)
         ORDER BY CASE WHEN lower(username) = lower(?) THEN 0 ELSE 1 END LIMIT 1`
      ).bind(identifier, identifier, identifier).first();
      if (!target) return json({ error: `No student found with username "${identifier}".` }, 404);
      if (target.id === user.id) return json({ error: "You cannot invite yourself." }, 400);

      const existingMember = await env.DB.prepare(
        "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?"
      ).bind(groupId, target.id).first();
      if (existingMember) return json({ error: `${cleanDisplay(target.name, 40)} is already a member of this group.` }, 400);

      const countRow = await env.DB.prepare("SELECT COUNT(*) AS total FROM group_members WHERE group_id = ?").bind(groupId).first();
      if (Number(countRow?.total || 0) >= GROUP_MAX_MEMBERS) {
        return json({ error: `This group is full (${GROUP_MAX_MEMBERS} members max).` }, 400);
      }
      const pending = await env.DB.prepare(
        "SELECT id FROM group_invites WHERE group_id = ? AND invitee_id = ? AND status = 'pending' LIMIT 1"
      ).bind(groupId, target.id).first();
      if (pending) return json({ error: `An invitation is already waiting for ${cleanDisplay(target.name, 40)}.` }, 400);

      const cost = GROUP_COSTS.invite;
      const coins = Math.max(0, Number(user.coins || 0));
      if (coins < cost) {
        return json({ error: `Inviting a student costs ${cost} gold coins. You need ${cost - coins} more.` }, 400);
      }
      if (!(await spendCoins(env, user.id, cost))) {
        return json({ error: "Not enough gold coins to send an invite." }, 400);
      }
      const inviteId = crypto.randomUUID();
      try {
        await env.DB.prepare(
          "INSERT INTO group_invites (id, group_id, inviter_id, invitee_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)"
        ).bind(inviteId, groupId, user.id, target.id, nowIso).run();
      } catch (error) {
        await refundCoins(env, user.id, cost);
        throw error;
      }
      return json({
        success: true,
        message: `Invitation sent to ${cleanDisplay(target.name, 40)}. They pay the ${Number(group.entry_fee || GROUP_COSTS.entryFee)}-coin entry fee when they accept.`,
        inviteId,
        ...(await freshState(env, user.id, now))
      });
    }

    /* ---------- Make a group public (costs coins, owner only) ---------- */
    if (action === "make_public") {
      const groupId = String(body.groupId || "").trim().slice(0, 64);
      const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ?").bind(groupId).first();
      if (!group) return json({ error: "Group not found." }, 404);
      if (group.owner_id !== user.id) {
        return json({ error: "Only the group owner can make the group public." }, 403);
      }
      if (Number(group.is_public || 0)) {
        return json({ success: true, message: "This group is already public.", ...(await freshState(env, user.id, now)) });
      }
      const cost = GROUP_COSTS.makePublic;
      const coins = Math.max(0, Number(user.coins || 0));
      if (coins < cost) {
        return json({ error: `Making a group public costs ${cost} gold coins. You need ${cost - coins} more.` }, 400);
      }
      if (!(await spendCoins(env, user.id, cost))) {
        return json({ error: "Not enough gold coins to make this group public." }, 400);
      }
      const update = await env.DB.prepare(
        "UPDATE groups SET is_public = 1, updated_at = ? WHERE id = ? AND owner_id = ? AND is_public = 0"
      ).bind(nowIso, groupId, user.id).run();
      if (!update.meta || !update.meta.changes) {
        await refundCoins(env, user.id, cost);
        return json({ success: true, message: "This group is already public.", ...(await freshState(env, user.id, now)) });
      }
      return json({
        success: true,
        message: `"${group.name}" is now public! It costs ${cost} coins and any student can join by paying the entry fee.`,
        ...(await freshState(env, user.id, now))
      });
    }

    /* ---------- Accept an invitation (pays the entry fee) ---------- */
    if (action === "accept_invite") {
      const inviteId = String(body.inviteId || "").trim().slice(0, 64);
      const invite = await env.DB.prepare("SELECT * FROM group_invites WHERE id = ?").bind(inviteId).first();
      if (!invite || invite.invitee_id !== user.id) return json({ error: "Invitation not found." }, 404);
      if (invite.status !== "pending") return json({ error: "This invitation has already been handled." }, 400);
      const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ?").bind(invite.group_id).first();
      if (!group || group.status !== "active") return json({ error: "This group is no longer active." }, 400);

      const existing = await env.DB.prepare(
        "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?"
      ).bind(group.id, user.id).first();
      if (existing) {
        await env.DB.prepare("UPDATE group_invites SET status = 'accepted', responded_at = ? WHERE id = ? AND status = 'pending'")
          .bind(nowIso, invite.id).run();
        return json({ success: true, message: `You are already a member of ${group.name}.`, ...(await freshState(env, user.id, now)) });
      }
      const countRow = await env.DB.prepare("SELECT COUNT(*) AS total FROM group_members WHERE group_id = ?").bind(group.id).first();
      if (Number(countRow?.total || 0) >= GROUP_MAX_MEMBERS) {
        return json({ error: `This group is full (${GROUP_MAX_MEMBERS} members max).` }, 400);
      }
      const fee = Math.max(0, Math.floor(Number(group.entry_fee || GROUP_COSTS.entryFee)));
      const coins = Math.max(0, Number(user.coins || 0));
      if (coins < fee) {
        return json({ error: `Joining this group costs ${fee} gold coins (added to the prize pool). You need ${fee - coins} more.` }, 400);
      }
      const claim = await env.DB.prepare(
        "UPDATE group_invites SET status = 'accepted', responded_at = ? WHERE id = ? AND invitee_id = ? AND status = 'pending'"
      ).bind(nowIso, invite.id, user.id).run();
      if (!claim.meta || !claim.meta.changes) {
        return json({ error: "This invitation has already been handled." }, 400);
      }
      try {
        if (!(await spendCoins(env, user.id, fee))) {
          await env.DB.prepare("UPDATE group_invites SET status = 'pending', responded_at = NULL WHERE id = ?").bind(invite.id).run();
          return json({ error: `Joining this group costs ${fee} gold coins. Not enough gold coins.` }, 400);
        }
        await env.DB.batch([
          env.DB.prepare("INSERT INTO group_members (group_id, student_id, role, points, attempts, joined_at) VALUES (?, ?, 'member', 0, 0, ?)")
            .bind(group.id, user.id, nowIso),
          env.DB.prepare("UPDATE groups SET prize_pool = prize_pool + ?, updated_at = ? WHERE id = ?").bind(fee, nowIso, group.id)
        ]);
      } catch (error) {
        try { await env.DB.prepare("UPDATE group_invites SET status = 'pending', responded_at = NULL WHERE id = ?").bind(invite.id).run(); } catch (_) {}
        await refundCoins(env, user.id, fee);
        throw error;
      }
      return json({
        success: true,
        message: `You joined "${group.name}"! Entry fee paid: ${fee} coins added to the prize pool.`,
        groupId: group.id,
        ...(await freshState(env, user.id, now))
      });
    }

    /* ---------- Decline an invitation (free) ---------- */
    if (action === "decline_invite") {
      const inviteId = String(body.inviteId || "").trim().slice(0, 64);
      const update = await env.DB.prepare(
        "UPDATE group_invites SET status = 'declined', responded_at = ? WHERE id = ? AND invitee_id = ? AND status = 'pending'"
      ).bind(nowIso, inviteId, user.id).run();
      if (!update.meta || !update.meta.changes) return json({ error: "Invitation not found." }, 404);
      return json({ success: true, message: "Invitation declined.", ...(await freshState(env, user.id, now)) });
    }

    /* ---------- Join a public group (pays the entry fee) ---------- */
    if (action === "join") {
      const groupId = String(body.groupId || "").trim().slice(0, 64);
      const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ? AND status = 'active'").bind(groupId).first();
      if (!group) return json({ error: "Group not found." }, 404);
      if (!Number(group.is_public || 0)) {
        return json({ error: "This group is private. Ask a member to invite you." }, 403);
      }
      const existing = await env.DB.prepare(
        "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?"
      ).bind(group.id, user.id).first();
      if (existing) return json({ error: "You are already a member of this group." }, 400);
      const countRow = await env.DB.prepare("SELECT COUNT(*) AS total FROM group_members WHERE group_id = ?").bind(group.id).first();
      if (Number(countRow?.total || 0) >= GROUP_MAX_MEMBERS) {
        return json({ error: `This group is full (${GROUP_MAX_MEMBERS} members max).` }, 400);
      }
      const fee = Math.max(0, Math.floor(Number(group.entry_fee || GROUP_COSTS.entryFee)));
      const coins = Math.max(0, Number(user.coins || 0));
      if (coins < fee) {
        return json({ error: `Joining this group costs ${fee} gold coins (added to the prize pool). You need ${fee - coins} more.` }, 400);
      }
      if (!(await spendCoins(env, user.id, fee))) {
        return json({ error: `Joining this group costs ${fee} gold coins. Not enough gold coins.` }, 400);
      }
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO group_members (group_id, student_id, role, points, attempts, joined_at) VALUES (?, ?, 'member', 0, 0, ?)")
            .bind(group.id, user.id, nowIso),
          env.DB.prepare("UPDATE groups SET prize_pool = prize_pool + ?, updated_at = ? WHERE id = ?").bind(fee, nowIso, group.id)
        ]);
      } catch (error) {
        await refundCoins(env, user.id, fee);
        throw error;
      }
      return json({
        success: true,
        message: `You joined "${group.name}"! Entry fee paid: ${fee} coins added to the prize pool.`,
        groupId: group.id,
        ...(await freshState(env, user.id, now))
      });
    }

    /* ---------- Leave a group (no refund, owners stay) ---------- */
    if (action === "leave") {
      const groupId = String(body.groupId || "").trim().slice(0, 64);
      const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ?").bind(groupId).first();
      if (!group) return json({ error: "Group not found." }, 404);
      const member = await env.DB.prepare(
        "SELECT * FROM group_members WHERE group_id = ? AND student_id = ?"
      ).bind(groupId, user.id).first();
      if (!member) return json({ error: "You are not a member of this group." }, 400);
      if (group.owner_id === user.id || member.role === "owner") {
        return json({ error: "Group owners cannot leave their own group." }, 400);
      }
      await env.DB.prepare("DELETE FROM group_members WHERE group_id = ? AND student_id = ?").bind(groupId, user.id).run();
      return json({
        success: true,
        message: `You left "${group.name}". Entry fees already paid stay in the group prize pool.`,
        ...(await freshState(env, user.id, now))
      });
    }

    /* ---------- Settle the season (pay prize pool to top scorers) ---------- */
    if (action === "settle") {
      const groupId = String(body.groupId || "").trim().slice(0, 64);
      const group = await env.DB.prepare("SELECT * FROM groups WHERE id = ?").bind(groupId).first();
      if (!group) return json({ error: "Group not found." }, 404);
      const member = await env.DB.prepare(
        "SELECT * FROM group_members WHERE group_id = ? AND student_id = ?"
      ).bind(groupId, user.id).first();
      if (!member) return json({ error: "Only group members can settle a season." }, 403);
      const result = await settleGroupSeason(env, groupId, { now, allowEarly: member.role === "owner" });
      if (!result.ok) return json({ error: result.error || "Could not settle this season." }, 400);
      const paid = (result.payouts || []).filter(p => p.amount > 0);
      const summary = paid.length
        ? `Season ${result.season} settled: ${paid.map(p => `${p.name} +${p.amount} 🪙`).join(", ")}. Season ${result.nextSeason} has started!`
        : `Season ${result.season} settled. The prize pool was empty. Season ${result.nextSeason} has started!`;
      return json({
        success: true,
        message: summary,
        settlement: result,
        ...(await freshState(env, user.id, now))
      });
    }

    return json({ error: "Unknown group action." }, 400);
  } catch (_) {
    return json({ error: "Could not update groups right now. Please try again." }, 500);
  }
}
