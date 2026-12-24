import { json, requireStaff, cleanDisplay } from "../_utils.js";

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  const sql = auth.staff.role === "teacher"
    ? "SELECT a.*, (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id=a.id) submissions_count FROM assignments a WHERE a.subject=? ORDER BY a.created_at DESC"
    : "SELECT a.*, (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id=a.id) submissions_count FROM assignments a ORDER BY a.created_at DESC";
  const res = auth.staff.role === "teacher"
    ? await env.DB.prepare(sql).bind(auth.staff.subject).all()
    : await env.DB.prepare(sql).all();
  const assignments = res.results || [];
  for (const a of assignments) {
    const sub = await env.DB.prepare(
      "SELECT student_name, answer, submitted_at FROM assignment_submissions WHERE assignment_id=? ORDER BY submitted_at DESC LIMIT 20"
    ).bind(a.id).all();
    a.submissions = sub.results || [];
  }
  return json({ assignments });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  const { assignment } = await request.json();
  const subject = auth.staff.role === "teacher"
    ? auth.staff.subject
    : cleanDisplay(assignment.subject, 80) || "Technical Drawing";
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO assignments (id,title,subject,instructions,active,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,datetime('now'),datetime('now'))"
  ).bind(id, cleanDisplay(assignment.title, 140), subject, cleanDisplay(assignment.instructions, 5000), 1, auth.staff.name).run();
  return json({ ok: true, id });
}

export async function onRequestPut({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  let body = {};
  try { body = await request.json(); } catch (_) {}
  const id = String(body.id || "").trim();
  const assignment = body.assignment || {};
  if (!id) return json({ error: "Assignment id is required." }, 400);
  const existing = await env.DB.prepare("SELECT * FROM assignments WHERE id = ?").bind(id).first();
  if (!existing) return json({ error: "Assignment not found." }, 404);
  if (auth.staff.role === "teacher" && existing.subject !== auth.staff.subject) {
    return json({ error: "You can only manage assignments for your subject." }, 403);
  }
  const subject = auth.staff.role === "teacher"
    ? auth.staff.subject
    : cleanDisplay(assignment.subject, 80) || existing.subject || "Technical Drawing";
  const title = cleanDisplay(assignment.title, 140) || existing.title;
  const instructions = assignment.instructions === undefined
    ? existing.instructions
    : cleanDisplay(assignment.instructions, 5000) || existing.instructions;
  const active = assignment.active === undefined ? existing.active : (Number(assignment.active) ? 1 : 0);
  await env.DB.prepare(
    "UPDATE assignments SET title=?, subject=?, instructions=?, active=?, updated_at=datetime('now') WHERE id=?"
  ).bind(title, subject, instructions, active, id).run();
  return json({ ok: true, id });
}

export async function onRequestDelete({ request, env }) {
  const auth = await requireStaff(env, request);
  if (auth.error) return auth.error;
  const { id } = await request.json();
  if (auth.staff.role === "teacher") {
    await env.DB.prepare("UPDATE assignments SET active=0 WHERE id=? AND subject=?").bind(id, auth.staff.subject).run();
  } else {
    await env.DB.prepare("UPDATE assignments SET active=0 WHERE id=?").bind(id).run();
  }
  return json({ ok: true });
}
