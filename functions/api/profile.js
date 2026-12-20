import { json, publicUser, getUserFromToken, parseJson, canUseUltimate, canUseAvatar, normalizeUnlockedAvatars, cleanDisplay, levelFromXP, isFeatureActive } from "./_utils.js";

const allowedAccents = new Set(["blue", "green", "rose", "gold", "dark", "purple", "ocean", "fire", "forest", "neon", "sunset", "galaxy"]);
const allowedMotivation = new Set(["balanced", "calm", "competitive"]);
const allowedTimers = new Set(["off", "relaxed", "standard", "speed"]);
const allowedFeedback = new Set(["end", "instant"]);
function canUseTheme(user, theme) {
  if (theme === "blue") return true;
  if (theme === "green") return Number(user.best_score || 0) >= 40;
  if (theme === "purple") return Number(user.total_quizzes || 0) >= 2;
  if (theme === "rose") return Number(user.best_score || 0) >= 60;
  if (theme === "ocean") return Number(user.streak || 0) >= 2;
  if (theme === "fire") return Number(user.best_score || 0) >= 75;
  if (theme === "forest") return levelFromXP(user.xp || 0) >= 5;
  if (theme === "neon") return Number(user.total_quizzes || 0) >= 10;
  if (theme === "dark") return levelFromXP(user.xp || 0) >= 3 || Number(user.best_score || 0) >= 70;
  if (theme === "gold") return canUseUltimate(user);
  if (theme === "sunset" || theme === "galaxy") return isFeatureActive(user, "premium_themes");
  return false;
}

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);

    const { profile } = await request.json();
    const existing = parseJson(user.profile_settings, {});
    const ultimate = canUseUltimate(user);
    const requestedAvatar = String(profile?.avatar || existing.avatar || "avatar1").trim().slice(0, 16);
    const requestedAccent = allowedAccents.has(profile?.accent) ? profile.accent : (existing.accent || "blue");
    // Progress fields are server-owned: never accept them from the client.
    const serverProfile = {
      ...existing,
      successfulQuizzes: Number(existing.successfulQuizzes || 0),
      unlockedAvatars: normalizeUnlockedAvatars(existing.unlockedAvatars, { ...user, profile: existing })
    };
    const nextPhoto = ultimate ? String(profile?.profilePhoto || "").slice(0, 350000) : "";
    const avatarProfile = { ...serverProfile, profilePhoto: nextPhoto };
    const hasNickname = profile && Object.prototype.hasOwnProperty.call(profile, "nickname");
    const cleanProfile = {
      ...serverProfile,
      nickname: hasNickname ? cleanDisplay(profile.nickname, 24) : cleanDisplay(existing.nickname, 24),
      unlockedAvatars: serverProfile.unlockedAvatars,
      successfulQuizzes: serverProfile.successfulQuizzes,
      avatar: canUseAvatar(user, requestedAvatar, avatarProfile) ? requestedAvatar : (existing.avatar || "avatar1"),
      accent: canUseTheme(user, requestedAccent) ? requestedAccent : (canUseTheme(user, existing.accent) ? existing.accent : "blue"),
      motivationStyle: allowedMotivation.has(profile?.motivationStyle) ? profile.motivationStyle : (existing.motivationStyle || "balanced"),
      quizLength: [5, 10, 15, 20].includes(Number(profile?.quizLength)) ? Number(profile.quizLength) : Number(existing.quizLength || 15),
      timerMode: allowedTimers.has(profile?.timerMode) ? profile.timerMode : (existing.timerMode || "standard"),
      feedbackMode: allowedFeedback.has(profile?.feedbackMode) ? profile.feedbackMode : (existing.feedbackMode || "end"),
      dailyGoal: [1, 2, 3].includes(Number(profile?.dailyGoal)) ? Number(profile.dailyGoal) : Number(existing.dailyGoal || 1),
      soundEnabled: Boolean(profile?.soundEnabled),
      tipsEnabled: profile && Object.prototype.hasOwnProperty.call(profile, "tipsEnabled")
        ? Boolean(profile.tipsEnabled)
        : existing.tipsEnabled !== false,
      tutorialDone: profile && Object.prototype.hasOwnProperty.call(profile, "tutorialDone")
        ? Boolean(profile.tutorialDone)
        : Boolean(existing.tutorialDone),
      profilePhoto: nextPhoto
    };

    await env.DB.prepare(
      `UPDATE students
       SET avatar = ?, profile_settings = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).bind(cleanProfile.avatar, JSON.stringify(cleanProfile), user.id).run();

    const updated = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
    return json({ user: publicUser(updated) });
  } catch (error) {
    return json({ error: "Could not save profile." }, 500);
  }
}
