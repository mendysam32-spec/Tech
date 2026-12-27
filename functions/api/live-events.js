import { json, publicUser, getUserFromToken } from "./_utils.js";
import {
  ensureGroupsEventsSchema,
  buildLiveEventsState,
  settleDueLiveEvents,
  liveEventPhase
} from "./_groups_events.js";

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  try {
    await ensureGroupsEventsSchema(env);
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);
    const now = new Date();
    try { await settleDueLiveEvents(env, now); } catch (_) {}
    const fresh = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
    const state = await buildLiveEventsState(env, fresh || user, now);
    return json({ user: publicUser(fresh || user), ...state });
  } catch (_) {
    return json({ error: "Could not load live events." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    await ensureGroupsEventsSchema(env);
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "").trim();

    if (action === "enter") {
      const eventId = String(body.eventId || "").trim().slice(0, 64);
      const now = new Date();
      const nowIso = now.toISOString();
      const event = await env.DB.prepare("SELECT * FROM live_events WHERE id = ?").bind(eventId).first();
      if (!event) return json({ error: "Live event not found." }, 404);
      const phase = liveEventPhase(event, nowIso);
      if (phase === "upcoming") return json({ error: "This live event has not started yet." }, 400);
      if (phase === "cancelled") return json({ error: "This live event was cancelled." }, 400);
      if (phase !== "live") return json({ error: "This live event has ended." }, 400);

      await env.DB.prepare(
        `INSERT INTO live_event_participants (event_id, student_id, points, attempts, joined_at)
         VALUES (?, ?, 0, 0, ?)
         ON CONFLICT(event_id, student_id) DO NOTHING`
      ).bind(eventId, user.id, nowIso).run();

      const fresh = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
      const state = await buildLiveEventsState(env, fresh || user, now);
      return json({
        success: true,
        message: `You're in "${event.title}"! Up to ${Math.max(1, Number(event.max_attempts || 1))} attempts count toward the leaderboard.`,
        eventId,
        user: publicUser(fresh || user),
        ...state
      });
    }

    return json({ error: "Unknown live event action." }, 400);
  } catch (_) {
    return json({ error: "Could not update live events right now. Please try again." }, 500);
  }
}
