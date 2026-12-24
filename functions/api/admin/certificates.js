import { json, requireStaff, cleanDisplay } from "../_utils.js";

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;
  const result = await env.DB.prepare(`
    SELECT c.id, c.student_id, c.subject, c.approved, c.approved_by, c.updated_at,
           s.name AS student_name, s.username AS student_username, s.student_class AS student_class
    FROM certificate_approvals c
    LEFT JOIN students s ON s.id = c.student_id
    ORDER BY c.updated_at DESC
    LIMIT 500
  `).all();
  return json({ approvals: result.results || [] });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;
  const { studentId, subject, approved } = await request.json();
  const student = String(studentId || "").trim();
  const cleanSubject = cleanDisplay(subject, 80);
  if (!student || !cleanSubject) return json({ error: "Student and subject are required." }, 400);
  await env.DB.prepare(
    "INSERT INTO certificate_approvals (id, student_id, subject, approved, approved_by, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now')) ON CONFLICT(student_id, subject) DO UPDATE SET approved=excluded.approved, approved_by=excluded.approved_by, updated_at=datetime('now')"
  ).bind(crypto.randomUUID(), student, cleanSubject, approved ? 1 : 0, auth.staff.name).run();
  return json({ ok: true });
}
