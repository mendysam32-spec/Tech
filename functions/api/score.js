import {
  json,
  publicUser,
  getUserFromToken,
  parseJson,
  todayKey,
  yesterdayKey,
  mergeTopicStats,
  unlockedBadges,
  normalizeUnlockedAvatars,
  levelFromXP,
  levelRewardCoins,
  isFeatureActive
} from "./_utils.js";
import { STATIC_QUESTION_KEYS } from "./_staticQuestionKey.js";
import { applyQuizToChallenges, DAY_MS } from "./_challenges.js";
import { applyQuizToGroup, applyQuizToLiveEvent } from "./_groups_events.js";

// Offline attempts are replayed later; attribute their challenge progress to
// the UTC day/week they were completed in. Bounded to a recent window and
// never in the future so old periods cannot be farmed.
function challengeAttemptTime(value, now) {
  const ts = Number(value);
  if (!Number.isFinite(ts) || ts <= 0) return now;
  const nowMs = now.getTime();
  if (ts < nowMs - 14 * DAY_MS || ts > nowMs + 5 * 60 * 1000) return now;
  return new Date(ts);
}

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);

    const { topicResults, subject, attemptedAt, groupId, eventId } = await request.json();
    // Optional quiz context: a group challenge or an admin live event. Only
    // one context is applied per attempt, using the server-verified score.
    const contextGroupId = !eventId && groupId ? String(groupId).trim().slice(0, 64) : "";
    const contextEventId = eventId ? String(eventId).trim().slice(0, 64) : "";
    const submitted = Array.isArray(topicResults) ? topicResults.slice(0, 200) : [];
    if (!submitted.length) return json({ error: "Quiz results are required." }, 400);

    const results = submitted.map(item => ({
      questionId: String(item?.questionId || "").trim().slice(0, 100),
      questionKey: String(item?.questionKey || "").trim().slice(0, 64).toLowerCase(),
      answer: Number(item?.answer),
      subject: String(item?.subject || subject || "Technical Drawing").replace(/\s+/g, " ").trim().slice(0, 60) || "Technical Drawing",
      topic: String(item?.topic || "General").replace(/\s+/g, " ").trim().slice(0, 40) || "General"
    }));

    const ids = [...new Set(results.map(item => item.questionId).filter(Boolean))];
    const answerRows = ids.length
      ? await env.DB.prepare(
          `SELECT id, correct FROM questions WHERE id IN (${ids.map(() => "?").join(",")})`
        ).bind(...ids).all()
      : { results: [] };
    const keyById = new Map((answerRows.results || []).map(row => [String(row.id), Number(row.correct)]));

    const verifiedResults = [];
    for (const item of results) {
      // A quiz can legitimately contain the same bundled question twice, so
      // duplicates are scored independently rather than rejected.
      const identity = item.questionId || item.questionKey;
      if (!identity) {
        return json({ error: "Quiz results could not be verified. Please refresh and try again." }, 400);
      }

      let answerKey = null;
      if (item.questionId && keyById.has(item.questionId)) {
        answerKey = keyById.get(item.questionId);
      } else if (item.questionKey && Object.prototype.hasOwnProperty.call(STATIC_QUESTION_KEYS, item.questionKey)) {
        answerKey = Number(STATIC_QUESTION_KEYS[item.questionKey]);
      }
      if (!Number.isInteger(answerKey)) {
        return json({ error: "Quiz results could not be verified. Please refresh and try again." }, 400);
      }

      const correct = Number.isInteger(item.answer) && item.answer === answerKey;
      verifiedResults.push({ subject: item.subject, topic: item.topic, correct });
    }

    const quizSubject = String(subject || verifiedResults[0]?.subject || "Technical Drawing").slice(0, 60);
    // Recompute the score from server-verified answers. The client's claimed
    // score and its per-question "correct" flags are deliberately ignored.
    const correctCount = verifiedResults.reduce((sum, item) => sum + (item.correct ? 1 : 0), 0);
    const cleanScore = Math.max(0, Math.min(100, Math.round((correctCount / verifiedResults.length) * 100)));

    const now = new Date();
    const nowMs = now.getTime();
    // Coin-unlocked boosts: 2x XP while active, and Streak Shield keeps a
    // streak alive when at least one day was missed.
    const doubleXp = isFeatureActive(user, "double_xp", nowMs);
    const xpGained = cleanScore * (doubleXp ? 2 : 1);
    const previousLevel = levelFromXP(user.xp || 0);
    const xp = Number(user.xp || 0) + xpGained;
    const level = levelFromXP(xp);
    let coinsAwarded = 0;
    for (let nextLevel = previousLevel + 1; nextLevel <= level; nextLevel++) {
      coinsAwarded += levelRewardCoins(nextLevel);
    }
    const coins = Math.max(0, Number(user.coins || 0)) + coinsAwarded;
    const bestScore = Math.max(Number(user.best_score || 0), cleanScore);
    const totalQuizzes = Number(user.total_quizzes || 0) + 1;

    const today = todayKey();
    const playedToday = user.last_played_date === today;
    const playedYesterday = user.last_played_date === yesterdayKey();
    const shieldActive = isFeatureActive(user, "streak_shield", nowMs);
    let streak;
    if (playedToday) streak = Number(user.streak || 0);
    else if (playedYesterday) streak = Number(user.streak || 0) + 1;
    else if (shieldActive && Number(user.streak || 0) > 0) streak = Number(user.streak || 0) + 1;
    else streak = 1;
    const dailyQuizCount = playedToday ? Number(user.daily_quiz_count || 0) + 1 : 1;
    const topicStats = mergeTopicStats(parseJson(user.topic_stats, {}), verifiedResults, quizSubject);

    const badgeUser = {
      ...user,
      xp,
      level,
      best_score: bestScore,
      total_quizzes: totalQuizzes,
      streak
    };
    const badges = unlockedBadges(badgeUser, parseJson(user.badges, []));
    const profile = { ...parseJson(user.profile_settings, {}) };
    profile.unlockedAvatars = normalizeUnlockedAvatars(profile.unlockedAvatars, { ...user, profile });
    profile.successfulQuizzes = Number(profile.successfulQuizzes || 0);
    let passingScore = 70;
    try {
      const configRow = await env.DB.prepare("SELECT value FROM app_config WHERE key='main'").first();
      const config = parseJson(configRow?.value, {});
      passingScore = Number(config.passingScore || 70);
    } catch (_) {}
    if (cleanScore >= passingScore) {
      profile.successfulQuizzes += 1;
      const nextAvatar = ["avatar1","avatar2","avatar3","avatar4","avatar5","avatar6","avatar7","avatar8","avatar9","avatar10"].find(id => !profile.unlockedAvatars.includes(id));
      if (nextAvatar) profile.unlockedAvatars.push(nextAvatar);
    }

    await env.DB.prepare(
      `UPDATE students
       SET xp = ?, level = ?, best_score = ?, total_quizzes = ?,
           streak = ?, daily_quiz_count = ?, last_played_date = ?,
           badges = ?, topic_stats = ?, profile_settings = ?, coins = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).bind(
      xp,
      level,
      bestScore,
      totalQuizzes,
      streak,
      dailyQuizCount,
      today,
      JSON.stringify(badges),
      JSON.stringify(topicStats),
      JSON.stringify(profile),
      coins,
      user.id
    ).run();

    // Challenge progress is derived only from the server-verified score above.
    // A missing challenges table must never block saving a quiz score.
    let challengeProgress = [];
    try {
      challengeProgress = await applyQuizToChallenges(env, user.id, {
        score: cleanScore,
        correctCount,
        total: verifiedResults.length,
        xpGained
      }, challengeAttemptTime(attemptedAt, now));
    } catch (_) {}

    // Group / live-event points also come only from the verified score above.
    // Missing tables, timing issues or membership errors must never block the
    // quiz save; they are returned as a non-applied result for the result page.
    let groupResult = null;
    if (contextGroupId) {
      try {
        groupResult = await applyQuizToGroup(env, user, {
          groupId: contextGroupId,
          score: cleanScore,
          subject: quizSubject,
          now
        });
      } catch (_) {
        groupResult = { applied: false, context: "group", groupId: contextGroupId, error: "Could not record group points." };
      }
    }
    let eventResult = null;
    if (contextEventId) {
      try {
        eventResult = await applyQuizToLiveEvent(env, user, {
          eventId: contextEventId,
          score: cleanScore,
          subject: quizSubject,
          now
        });
      } catch (_) {
        eventResult = { applied: false, context: "event", eventId: contextEventId, error: "Could not record live event points." };
      }
    }

    const updated = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
    return json({
      user: publicUser(updated),
      levelUp: coinsAwarded > 0 ? { from: previousLevel, to: level, coins: coinsAwarded } : null,
      xpGained,
      boosted: doubleXp,
      challengeProgress,
      groupResult,
      eventResult
    });
  } catch (error) {
    return json({ error: "Could not save score." }, 500);
  }
}
