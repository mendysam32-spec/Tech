import {
  json,
  publicUser,
  getUserFromToken,
  parseJson,
  levelFromXP,
  levelRewardCoins,
  normalizeFeatureUnlocks,
  FEATURE_PRICES,
  DAY_MS
} from "./_utils.js";

// Coins a player could legitimately have earned from level rewards alone.
// Migration uses this as a ceiling so a forged local balance cannot mint
// unlimited coins on an otherwise empty account.
function historicalCoinAllowance(user) {
  const level = levelFromXP(user.xp || 0);
  let total = 0;
  for (let nextLevel = 2; nextLevel <= level; nextLevel++) total += levelRewardCoins(nextLevel);
  return Math.max(0, total);
}

function validatedLegacyUnlocks(value, now) {
  const source = normalizeFeatureUnlocks(value);
  const unlocks = {};
  const latest = now + 400 * DAY_MS;
  Object.entries(source).forEach(([id, expiry]) => {
    if (!Object.prototype.hasOwnProperty.call(FEATURE_PRICES, id)) return;
    const when = Math.min(Number(expiry), latest);
    if (when > now) unlocks[id] = when;
  });
  return unlocks;
}

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);
    return json({
      coins: Math.max(0, Number(user.coins || 0)),
      featureUnlocks: normalizeFeatureUnlocks(user.feature_unlocks)
    });
  } catch (_) {
    return json({ error: "Could not load coin balance." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getUserFromToken(env, request);
    if (!user) return json({ error: "Please login again." }, 401);

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "unlock");

    // One-time migration for coins earned by versions that kept the economy
    // only in localStorage. The balance is capped by the rewards the account
    // could have earned at its server-validated level, and a profile marker
    // prevents the same account from being migrated twice.
    if (action === "migrate") {
      const profile = parseJson(user.profile_settings, {});
      if (profile.economyMigrated) {
        return json({ user: publicUser(user), migrated: false });
      }

      const now = Date.now();
      const allowance = historicalCoinAllowance(user);
      const legacyCoins = Math.max(0, Math.min(allowance, Math.floor(Number(body.coins || 0))));
      const legacyUnlocks = validatedLegacyUnlocks(body.featureUnlocks, now);
      const migratedProfile = { ...profile, economyMigrated: true };
      const result = await env.DB.prepare(
        `UPDATE students
         SET coins = ?, feature_unlocks = ?, profile_settings = ?, updated_at = datetime('now')
         WHERE id = ? AND coins = 0 AND feature_unlocks = '{}'`
      ).bind(legacyCoins, JSON.stringify(legacyUnlocks), JSON.stringify(migratedProfile), user.id).run();
      const updated = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
      return json({
        user: publicUser(updated),
        migrated: Boolean(result.meta && result.meta.changes)
      });
    }

    if (action !== "unlock") return json({ error: "Unknown economy action." }, 400);

    const featureId = String(body.featureId || "").trim().slice(0, 40);
    const priceMap = FEATURE_PRICES[featureId];
    const price = Number(body.coins);
    if (!priceMap || !Object.prototype.hasOwnProperty.call(priceMap, price)) {
      return json({ error: "Unknown feature or coin amount." }, 400);
    }
    if (Number(user.coins || 0) < price) {
      return json({ error: "Not enough gold coins." }, 400);
    }

    const unlocks = normalizeFeatureUnlocks(user.feature_unlocks);
    const now = Date.now();
    const days = Number(priceMap[price]);
    const expiry = Math.max(now, Number(unlocks[featureId] || 0)) + days * DAY_MS;
    unlocks[featureId] = expiry;

    const update = await env.DB.prepare(
      `UPDATE students
       SET coins = coins - ?, feature_unlocks = ?, updated_at = datetime('now')
       WHERE id = ? AND coins >= ?`
    ).bind(price, JSON.stringify(unlocks), user.id, price).run();
    if (!update.meta || !update.meta.changes) {
      return json({ error: "Not enough gold coins." }, 400);
    }

    const updated = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(user.id).first();
    return json({
      success: true,
      days,
      expiry,
      user: publicUser(updated)
    });
  } catch (_) {
    return json({ error: "Could not update coin balance." }, 500);
  }
}
