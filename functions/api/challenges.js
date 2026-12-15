import { json, publicUser, getUserFromToken } from "./_utils.js";
import {
  buildChallengeState,
  ensureChallengeSchema,
  dayKey,
  weekKey,
  parseChallengeId,
  resolveDefinition
} from "./_challenges.js";

export async function onRequestOptions() {
  return json({ ok: true });
}

function migrationError(error) {
  const message = String(error?.message || error || "");
  return /no such table/i.test(message);
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);
    const state = await buildChallengeState(env, user, new Date());
    return json({
      user: publicUser(user),
      coins: Math.max(0, Math.floor(Number(user.coins || 0))),
      ...state
    });
  } catch (error) {
    if (migrationError(error)) {
      return json({ error: "Challenges need the latest database upgrade (upgrade_challenges.sql)." }, 503);
    }
    return json({ error: "Could not load challenges." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);
    await ensureChallengeSchema(env);

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "claim");
    if (action !== "claim") return json({ error: "Unknown challenge action." }, 400);

    const parsed = parseChallengeId(body.challengeId);
    if (!parsed) return json({ error: "Unknown challenge." }, 400);

    const now = new Date();
    if (parsed.periodType === "daily" && parsed.periodKey > dayKey(now)) {
      return json({ error: "Challenge is not active yet." }, 400);
    }
    if (parsed.periodType === "weekly" && parsed.periodKey > weekKey(now)) {
      return json({ error: "Challenge is not active yet." }, 400);
    }

    // Reward and target are always resolved from the server definition for
    // that period — never from the client request.
    const def = resolveDefinition(parsed.periodType, parsed.periodKey, parsed.templateId);
    if (!def) return json({ error: "Unknown challenge." }, 400);

    const row = await env.DB.prepare(
      "SELECT * FROM challenge_progress WHERE student_id = ? AND challenge_id = ?"
    ).bind(user.id, def.id).first();
    if (row?.claimed_at) return json({ error: "Reward already claimed." }, 400);
    if (!row || !row.completed_at) return json({ error: "Challenge not completed yet." }, 400);

    // Mark the claim and credit coins in one transaction. The coin update only
    // matches the row that the first statement has just marked as claimed, so a
    // replay or double-click can never pay twice.
    const nowIso = now.toISOString();
    const [claimResult, creditResult] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE challenge_progress SET claimed_at = ?, updated_at = ?
         WHERE student_id = ? AND challenge_id = ? AND completed_at IS NOT NULL AND claimed_at IS NULL`
      ).bind(nowIso, nowIso, user.id, def.id),
      env.DB.prepare(
        `UPDATE students SET coins = coins + ?, updated_at = datetime('now')
         WHERE id = ? AND EXISTS (
           SELECT 1 FROM challenge_progress
           WHERE student_id = ? AND challenge_id = ? AND claimed_at = ?
         )`
      ).bind(def.reward, user.id, user.id, def.id, nowIso)
    ]);

    if (!claimResult?.meta?.changes) return json({ error: "Reward already claimed." }, 400);
    if (!creditResult?.meta?.changes) return json({ error: "Could not credit coins. Please try again." }, 500);

    const updated = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
    const state = await buildChallengeState(env, updated, now);
    return json({
      success: true,
      coinsAwarded: def.reward,
      user: publicUser(updated),
      coins: Math.max(0, Math.floor(Number(updated.coins || 0))),
      ...state
    });
  } catch (error) {
    if (migrationError(error)) {
      return json({ error: "Challenges need the latest database upgrade (upgrade_challenges.sql)." }, 503);
    }
    return json({ error: "Could not claim challenge reward." }, 500);
  }
}
