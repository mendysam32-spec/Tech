import { json, publicUser } from "./_utils.js";

export async function onRequestGet({ env }) {
  try {
    const result = await env.DB.prepare(
      `SELECT * FROM students
       ORDER BY best_score DESC, xp DESC, total_quizzes DESC, updated_at ASC
       LIMIT 10`
    ).all();

    const users = (result.results || []).map(row => {
      const user = publicUser(row);
      return {
        id: user.id,
        name: user.name,
        class: user.class,
        xp: user.xp,
        level: user.level,
        bestScore: user.bestScore,
        totalQuizzes: user.totalQuizzes,
        avatar: user.avatar,
        streak: user.streak,
        allowedSubjects: user.allowedSubjects,
        profile: { nickname: user.profile?.nickname || "", avatar: user.avatar, accent: user.profile?.accent || "blue" }
      };
    });
    return json({ users });
  } catch (error) {
    return json({ error: "Could not load Hall of Fame." }, 500);
  }
}
