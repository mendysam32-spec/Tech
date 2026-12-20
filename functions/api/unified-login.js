import { json, hashPassword, verifyPassword, constantTimeEqual, publicUser, publicStaff, usernameFrom, cleanDisplay, createStudentSession, createStaffSession, getAdminRecoveryEmail, normalizeEmail } from "./_utils.js";
const STARTER_PROFILE = JSON.stringify({ avatar: "avatar1", accent: "blue", motivationStyle: "balanced", quizLength: 15, timerMode: "standard", feedbackMode: "end", dailyGoal: 1, soundEnabled: false, profilePhoto: "", unlockedAvatars: ["avatar1"], successfulQuizzes: 0, tipsEnabled: true, tutorialDone: false });
export async function onRequestOptions() { return json({ ok: true }); }
export async function onRequestPost({ request, env }) {
  try {
    const { username, password } = await request.json();
    const cleanUsername = usernameFrom(username);
    if (!cleanUsername || !password) return json({ error: "Username and password are required." }, 400);
    const passwordText = String(password);

    const adminUsername = usernameFrom(env.ADMIN_USERNAME || "");
    const recoveryEmail = getAdminRecoveryEmail(env);
    const inputEmail = normalizeEmail(username);
    const isAdminByUsername = adminUsername && cleanUsername === adminUsername;
    const isAdminByEmail = inputEmail === recoveryEmail;
    if (isAdminByUsername || isAdminByEmail) {
      if (!env.ADMIN_PASSWORD) return json({ error: "Admin password secret is not configured. Set ADMIN_PASSWORD in Cloudflare Dashboard." }, 500);
      const adminSecret = String(env.ADMIN_PASSWORD);
      // The env secret is authoritative, so rotating ADMIN_PASSWORD takes effect
      // immediately even if a hash of the old secret is still stored in D1.
      if (!constantTimeEqual(passwordText, adminSecret)) return json({ error: "Wrong password." }, 401);
      const effectiveUsername = adminUsername || inputEmail;
      const staff = { id: "env-admin", role: "admin", name: env.ADMIN_DISPLAY_NAME || "Admin", username: effectiveUsername, subject: "All Subjects" };

      // Keep the stored hash in sync with the env secret: reuse it when it is a
      // current PBKDF2 hash of the same password, otherwise write a fresh one.
      let adminHash = "";
      const existingAdmin = await env.DB.prepare("SELECT password_hash FROM staff_users WHERE id = 'env-admin'").first().catch(() => null);
      if (existingAdmin && existingAdmin.password_hash) {
        const storedCheck = await verifyPassword(passwordText, existingAdmin.password_hash);
        if (storedCheck.ok && !storedCheck.needsRehash) adminHash = existingAdmin.password_hash;
      }
      if (!adminHash) adminHash = await hashPassword(adminSecret);

      await env.DB.prepare("INSERT OR IGNORE INTO staff_users (id, role, name, username, subject, password_hash, created_at, updated_at) VALUES (?, 'admin', ?, ?, 'All Subjects', ?, datetime('now'), datetime('now'))").bind(staff.id, staff.name, staff.username, adminHash).run();
      // Keep username in sync if admin logged in via email alias
      await env.DB.prepare("UPDATE staff_users SET username = ?, name = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(staff.username, staff.name, adminHash, staff.id).run().catch(()=>{});
      const token = await createStaffSession(env, staff);
      return json({ role: "admin", staff: publicStaff(staff), staffToken: token });
    }

    const staff = await env.DB.prepare("SELECT * FROM staff_users WHERE lower(username)=lower(?)").bind(cleanUsername).first();
    if (staff) {
      const check = await verifyPassword(passwordText, staff.password_hash);
      if (!check.ok) return json({ error: "Wrong password." }, 401);
      if (check.needsRehash) {
        const newHash = await hashPassword(passwordText);
        await env.DB.prepare("UPDATE staff_users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(newHash, staff.id).run().catch(() => {});
      }
      const token = await createStaffSession(env, staff);
      return json({ role: staff.role, staff: publicStaff(staff), staffToken: token });
    }

    // Resolve the account in two steps. An exact username always wins, and a
    // display name is only accepted when it matches exactly one student.
    // Picking an arbitrary row made two students who share a name land on
    // each other's account (and lock each other out with a wrong password).
    let user = await env.DB.prepare("SELECT * FROM students WHERE lower(username)=lower(?) LIMIT 1").bind(cleanUsername).first();
    if (!user) {
      const nameRows = await env.DB.prepare("SELECT * FROM students WHERE lower(name)=lower(?) LIMIT 2").bind(cleanUsername).all();
      const rows = nameRows.results || [];
      if (rows.length > 1) {
        return json({ error: "More than one account uses that name. Please sign in with your username." }, 409);
      }
      user = rows[0] || null;
    }
    if (user) {
      const check = await verifyPassword(passwordText, user.password_hash);
      if (!check.ok) return json({ error: "Wrong password for this student account." }, 401);
      if (check.needsRehash) {
        const newHash = await hashPassword(passwordText);
        await env.DB.prepare("UPDATE students SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(newHash, user.id).run().catch(() => {});
        user.password_hash = newHash;
      }
    }
    if (!user) {
      const id = crypto.randomUUID();
      const displayName = cleanDisplay(username, 80) || cleanUsername;
      const passwordHash = await hashPassword(passwordText);
      await env.DB.prepare(`INSERT INTO students (id, username, name, student_class, password_hash, xp, level, best_score, total_quizzes, avatar, profile_settings, streak, daily_quiz_count, last_played_date, badges, topic_stats, created_at, updated_at) VALUES (?, ?, ?, 'General', ?, 0, 1, 0, 0, 'avatar1', ?, 0, 0, '', '[]', '{}', datetime('now'), datetime('now'))`).bind(id, cleanUsername, displayName, passwordHash, STARTER_PROFILE).run();
      user = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(id).first();
    }
    const sessionToken = await createStudentSession(env, user);
    return json({ role: "student", user: publicUser(user), sessionToken });
  } catch (error) { return json({ error: "Login failed. Run the latest D1 migrations and set ADMIN_USERNAME / ADMIN_PASSWORD secrets." }, 500); }
}
