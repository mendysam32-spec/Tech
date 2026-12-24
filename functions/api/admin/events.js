import { json, requireStaff, cleanDisplay } from "../_utils.js";

const EVENT_TYPES = ["test_week", "exam", "competition", "announcement"];

function normalizeType(value, fallback = "announcement") {
  const type = String(value || "").trim();
  return EVENT_TYPES.includes(type) ? type : fallback;
}

function normalizeQuestionIds(value, fallback = "[]") {
  if (value === undefined || value === null) return fallback;
  let list = value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      list = Array.isArray(parsed) ? parsed : value.split(",");
    } catch (_) {
      list = value.split(",");
    }
  }
  if (!Array.isArray(list)) return fallback;
  const clean = list.map(item => String(item || "").trim().slice(0, 120)).filter(Boolean).slice(0, 200);
  return JSON.stringify(clean);
}

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  const res = auth.staff.role === "teacher"
    ? await env.DB.prepare("SELECT * FROM events WHERE subject=? ORDER BY created_at DESC").bind(auth.staff.subject).all()
    : await env.DB.prepare("SELECT * FROM events ORDER BY created_at DESC").all();
  return json({ events: res.results || [] });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  const { event } = await request.json();
  const subject = auth.staff.role === "teacher" ? auth.staff.subject : cleanDisplay(event.subject, 80) || "Technical Drawing";
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO events (id,title,type,subject,description,prize,question_ids,active,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))"
  ).bind(
    id,
    cleanDisplay(event.title, 140),
    normalizeType(event.type),
    subject,
    cleanDisplay(event.description, 2000),
    cleanDisplay(event.prize, 120),
    normalizeQuestionIds(event.question_ids),
    1,
    auth.staff.name
  ).run();
  return json({ ok: true, id });
}

export async function onRequestPut({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  let body = {};
  try { body = await request.json(); } catch (_) {}
  const id = String(body.id || "").trim();
  const event = body.event || {};
  if (!id) return json({ error: "Event id is required." }, 400);
  const existing = await env.DB.prepare("SELECT * FROM events WHERE id=?").bind(id).first();
  if (!existing) return json({ error: "Event not found." }, 404);
  if (auth.staff.role === "teacher" && existing.subject !== auth.staff.subject) {
    return json({ error: "You can only manage events for your subject." }, 403);
  }
  const subject = auth.staff.role === "teacher"
    ? auth.staff.subject
    : cleanDisplay(event.subject, 80) || existing.subject || "Technical Drawing";
  const title = cleanDisplay(event.title, 140) || existing.title;
  const type = event.type === undefined ? existing.type : normalizeType(event.type, existing.type);
  const description = event.description === undefined ? existing.description : cleanDisplay(event.description, 2000);
  const prize = event.prize === undefined ? existing.prize : cleanDisplay(event.prize, 120);
  const questionIds = normalizeQuestionIds(event.question_ids, existing.question_ids || "[]");
  const active = event.active === undefined ? existing.active : (Number(event.active) ? 1 : 0);
  await env.DB.prepare(
    "UPDATE events SET title=?, type=?, subject=?, description=?, prize=?, question_ids=?, active=?, updated_at=datetime('now') WHERE id=?"
  ).bind(title, type, subject, description, prize, questionIds, active, id).run();
  return json({ ok: true, id });
}

export async function onRequestDelete({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  const { id } = await request.json();
  if (auth.staff.role === "teacher") {
    await env.DB.prepare("UPDATE events SET active=0 WHERE id=? AND subject=?").bind(id, auth.staff.subject).run();
  } else {
    await env.DB.prepare("UPDATE events SET active=0 WHERE id=?").bind(id).run();
  }
  return json({ ok: true });
}
