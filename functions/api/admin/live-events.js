import {
  json,
  requireStaff,
  cleanDisplay,
  LIVE_EVENT_REWARD_TYPES
} from "../_utils.js";
import {
  ensureGroupsEventsSchema,
  buildAdminLiveEventsState,
  settleDueLiveEvents,
  settleLiveEvent
} from "../_groups_events.js";

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function toIso(value, fallback = "") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

async function resolveSubject(env, value, fallback = "Technical Drawing") {
  const wanted = cleanDisplay(value, 60);
  if (!wanted) return fallback;
  try {
    const row = await env.DB.prepare("SELECT name FROM subjects WHERE lower(name) = lower(?) LIMIT 1").bind(wanted).first();
    if (row?.name) return row.name;
  } catch (_) {}
  return fallback;
}

async function validateEvent(env, input, existing = null) {
  const source = input && typeof input === "object" ? input : {};
  const title = cleanDisplay(source.title !== undefined ? source.title : existing?.title, 80);
  if (!title) return { error: "Event title is required." };
  const description = cleanDisplay(source.description !== undefined ? source.description : existing?.description, 600);
  const subject = await resolveSubject(
    env,
    source.subject !== undefined ? source.subject : existing?.subject,
    existing?.subject || "Technical Drawing"
  );
  const startsAt = toIso(source.startsAt !== undefined ? source.startsAt : (source.starts_at !== undefined ? source.starts_at : existing?.starts_at));
  const endsAt = toIso(source.endsAt !== undefined ? source.endsAt : (source.ends_at !== undefined ? source.ends_at : existing?.ends_at));
  if (!startsAt) return { error: "A valid start date and time is required." };
  if (!endsAt) return { error: "A valid end date and time is required." };
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    return { error: "The end time must be after the start time." };
  }
  const rawType = String((source.rewardType !== undefined ? source.rewardType : source.reward_type) ?? existing?.reward_type ?? "diamonds").trim().toLowerCase();
  const rewardType = LIVE_EVENT_REWARD_TYPES.includes(rawType) ? rawType : null;
  if (!rewardType) return { error: "Reward type must be diamonds or coins." };
  const poolRaw = source.rewardPool !== undefined ? source.rewardPool : (source.reward_pool !== undefined ? source.reward_pool : existing?.reward_pool);
  const rewardPool = clampInt(poolRaw, 0, 1000000, 50);
  const attemptsRaw = source.maxAttempts !== undefined ? source.maxAttempts : (source.max_attempts !== undefined ? source.max_attempts : existing?.max_attempts);
  const maxAttempts = clampInt(attemptsRaw, 1, 20, 3);
  return {
    value: { title, description, subject, startsAt, endsAt, rewardType, rewardPool, maxAttempts }
  };
}

async function currentState(env) {
  const state = await buildAdminLiveEventsState(env);
  return state;
}

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  try {
    const auth = await requireStaff(env, request, true);
    if (auth.error) return auth.error;
    await ensureGroupsEventsSchema(env);
    const now = new Date();
    try { await settleDueLiveEvents(env, now); } catch (_) {}
    const state = await currentState(env);
    return json({ ok: true, ...state });
  } catch (_) {
    return json({ error: "Could not load live events." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const auth = await requireStaff(env, request, true);
    if (auth.error) return auth.error;
    await ensureGroupsEventsSchema(env);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "create").trim().toLowerCase();
    const now = new Date();
    const nowIso = now.toISOString();

    if (action === "settle") {
      const id = String(body.id || "").trim().slice(0, 64);
      if (!id) return json({ error: "Event id is required." }, 400);
      const result = await settleLiveEvent(env, id, now);
      if (!result.ok) return json({ error: result.error || "Could not settle this event." }, 400);
      const paid = (result.payouts || []).filter(p => p.amount > 0);
      const message = result.alreadySettled
        ? "This event was already settled."
        : paid.length
          ? `Event settled: ${paid.map(p => `${p.name} +${p.amount} ${result.rewardType === "coins" ? "coins" : "diamonds"}`).join(", ")}.`
          : "Event settled. No participants scored, so no rewards were paid.";
      return json({ ok: true, message, settlement: result, ...(await currentState(env)) });
    }

    if (action === "cancel") {
      const id = String(body.id || "").trim().slice(0, 64);
      if (!id) return json({ error: "Event id is required." }, 400);
      const event = await env.DB.prepare("SELECT * FROM live_events WHERE id = ?").bind(id).first();
      if (!event) return json({ error: "Live event not found." }, 404);
      if (event.status === "settled" || event.settled_at) {
        return json({ error: "Settled events cannot be cancelled." }, 400);
      }
      await env.DB.prepare(
        "UPDATE live_events SET status = 'cancelled', updated_at = ? WHERE id = ? AND settled_at IS NULL AND status NOT IN ('settled','settling')"
      ).bind(nowIso, id).run();
      return json({ ok: true, message: "Event cancelled — it is hidden from students and will not pay out.", ...(await currentState(env)) });
    }

    if (action === "create") {
      const validated = await validateEvent(env, body.event || {});
      if (validated.error) return json({ error: validated.error }, 400);
      const v = validated.value;
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO live_events (id, title, description, subject, starts_at, ends_at, reward_type, reward_pool, status, max_attempts, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
      ).bind(
        id, v.title, v.description, v.subject, v.startsAt, v.endsAt,
        v.rewardType, v.rewardPool, v.maxAttempts, cleanDisplay(auth.staff.name, 80), nowIso, nowIso
      ).run();
      return json({ ok: true, id, message: `Live event "${v.title}" created.`, ...(await currentState(env)) });
    }

    return json({ error: "Unknown live event action." }, 400);
  } catch (_) {
    return json({ error: "Could not save the live event." }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const auth = await requireStaff(env, request, true);
    if (auth.error) return auth.error;
    await ensureGroupsEventsSchema(env);
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || (body.event && body.event.id) || "").trim().slice(0, 64);
    if (!id) return json({ error: "Event id is required." }, 400);
    const existing = await env.DB.prepare("SELECT * FROM live_events WHERE id = ?").bind(id).first();
    if (!existing) return json({ error: "Live event not found." }, 404);
    if (existing.status === "settled" || existing.status === "settling" || existing.settled_at) {
      return json({ error: "Settled events cannot be edited." }, 400);
    }
    const validated = await validateEvent(env, body.event || {}, existing);
    if (validated.error) return json({ error: validated.error }, 400);
    const v = validated.value;
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE live_events
       SET title = ?, description = ?, subject = ?, starts_at = ?, ends_at = ?, reward_type = ?, reward_pool = ?, max_attempts = ?, updated_at = ?
       WHERE id = ?`
    ).bind(v.title, v.description, v.subject, v.startsAt, v.endsAt, v.rewardType, v.rewardPool, v.maxAttempts, nowIso, id).run();
    return json({ ok: true, id, message: `Live event "${v.title}" updated.`, ...(await currentState(env)) });
  } catch (_) {
    return json({ error: "Could not update the live event." }, 500);
  }
}
