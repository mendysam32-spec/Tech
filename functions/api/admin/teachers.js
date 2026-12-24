import { json, requireStaff, hashPassword, usernameFrom, cleanDisplay, publicStaff } from "../_utils.js";

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;
  const result = await env.DB.prepare(
    "SELECT id, role, name, username, subject FROM staff_users WHERE role='teacher' ORDER BY name"
  ).all();
  return json({ teachers: result.results || [] });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;
  const { name, username, subject, password } = await request.json();
  const cleanUsername = usernameFrom(username);
  const cleanName = cleanDisplay(name, 80);
  const cleanSubject = cleanDisplay(subject, 80);
  if (!cleanName || !cleanUsername || !cleanSubject || !password) {
    return json({ error: "Teacher name, username, subject, and password are required." }, 400);
  }
  const clash = await env.DB.prepare("SELECT id FROM staff_users WHERE lower(username) = lower(?)").bind(cleanUsername).first();
  if (clash) return json({ error: "That username is already in use." }, 409);
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(String(password));
  await env.DB.prepare(
    "INSERT INTO staff_users (id, role, name, username, subject, password_hash, created_at, updated_at) VALUES (?, 'teacher', ?, ?, ?, ?, datetime('now'), datetime('now'))"
  ).bind(id, cleanName, cleanUsername, cleanSubject, passwordHash).run();
  return json({ teacher: publicStaff({ id, role: "teacher", name: cleanName, username: cleanUsername, subject: cleanSubject }) });
}

export async function onRequestPut({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;
  let body = {};
  try { body = await request.json(); } catch (_) {}
  const id = String(body.id || "").trim();
  const cleanName = cleanDisplay(body.name, 80);
  const cleanUsername = usernameFrom(body.username);
  const cleanSubject = cleanDisplay(body.subject, 80);
  const password = body.password ? String(body.password) : "";
  if (!id || !cleanName || !cleanUsername || !cleanSubject) {
    return json({ error: "Teacher name, username, and subject are required." }, 400);
  }
  const existing = await env.DB.prepare("SELECT id FROM staff_users WHERE id = ? AND role = 'teacher'").bind(id).first();
  if (!existing) return json({ error: "Teacher not found." }, 404);
  const clash = await env.DB.prepare(
    "SELECT id FROM staff_users WHERE lower(username) = lower(?) AND id != ?"
  ).bind(cleanUsername, id).first();
  if (clash) return json({ error: "That username is already in use." }, 409);

  if (password) {
    const passwordHash = await hashPassword(password);
    await env.DB.prepare(
      "UPDATE staff_users SET name=?, username=?, subject=?, password_hash=?, updated_at=datetime('now') WHERE id=?"
    ).bind(cleanName, cleanUsername, cleanSubject, passwordHash, id).run();
  } else {
    await env.DB.prepare(
      "UPDATE staff_users SET name=?, username=?, subject=?, updated_at=datetime('now') WHERE id=?"
    ).bind(cleanName, cleanUsername, cleanSubject, id).run();
  }
  return json({ teacher: publicStaff({ id, role: "teacher", name: cleanName, username: cleanUsername, subject: cleanSubject }) });
}

export async function onRequestDelete({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;
  const { id } = await request.json();
  await env.DB.prepare("DELETE FROM staff_users WHERE id = ? AND role='teacher'").bind(id).run();
  return json({ ok: true });
}
