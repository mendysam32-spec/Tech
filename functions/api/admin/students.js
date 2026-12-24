import { json, requireStaff, publicUser } from "../_utils.js";

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  const auth = await requireStaff(env, request, true);
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const search = String(url.searchParams.get("search") || "").trim().toLowerCase().slice(0, 80);
  const studentClass = String(url.searchParams.get("class") || "").trim().slice(0, 60);
  const requestedLimit = Number(url.searchParams.get("limit") || 1000);
  const limit = Math.max(1, Math.min(2000, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 1000));
  const requestedOffset = Number(url.searchParams.get("offset") || 0);
  const offset = Math.max(0, Number.isFinite(requestedOffset) ? Math.floor(requestedOffset) : 0);

  const clauses = [];
  const binds = [];
  if (search) {
    clauses.push("(lower(name) LIKE ? OR lower(username) LIKE ? OR lower(student_class) LIKE ?)");
    binds.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (studentClass) {
    clauses.push("student_class = ?");
    binds.push(studentClass);
  }
  const where = clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";

  const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM students${where}`).bind(...binds).first();
  const result = await env.DB.prepare(
    `SELECT * FROM students${where} ORDER BY best_score DESC, xp DESC LIMIT ? OFFSET ?`
  ).bind(...binds, limit, offset).all();

  return json({
    students: (result.results || []).map(publicUser),
    total: Number(totalRow?.total || 0),
    limit,
    offset
  });
}
