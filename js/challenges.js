/* =====================================================
   TECH MONSTER — DAILY & WEEKLY CHALLENGES
   - Definitions and selection logic mirror functions/api/_challenges.js.
   - Cloud mode: progress is advanced by /api/score and rewards are claimed
     through /api/challenges (server-owned coins).
   - Offline / Electron mode: the same logic runs on localStorage so progress
     and claims keep working, and queued API writes sync when online.
   ===================================================== */
(function () {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const REWARD_KEY = "tm_lastQuizReward";

  // Keep identical to DAILY_GROUPS in functions/api/_challenges.js.
  const DAILY_GROUPS = [
    [
      { templateId: "warmup", title: "Warm Up", description: "Complete 1 quiz today.", icon: "🔥", metric: "quizzes", target: 1, reward: 10 },
      { templateId: "double_shift", title: "Double Shift", description: "Complete 2 quizzes today.", icon: "⚡", metric: "quizzes", target: 2, reward: 20 },
      { templateId: "triple_threat", title: "Triple Threat", description: "Complete 3 quizzes today.", icon: "🚀", metric: "quizzes", target: 3, reward: 35 }
    ],
    [
      { templateId: "sharp_shooter", title: "Sharp Shooter", description: "Score 70% or higher in any quiz.", icon: "🎯", metric: "high_score", target: 70, reward: 15 },
      { templateId: "ace", title: "Ace It", description: "Score 90% or higher in any quiz.", icon: "🏆", metric: "high_score", target: 90, reward: 30 },
      { templateId: "perfect", title: "Flawless", description: "Score 100% on a quiz.", icon: "💎", metric: "high_score", target: 100, reward: 50 }
    ],
    [
      { templateId: "correct10", title: "Ten Hits", description: "Answer 10 questions correctly today.", icon: "✅", metric: "correct_answers", target: 10, reward: 10 },
      { templateId: "correct25", title: "Sharp Mind", description: "Answer 25 questions correctly today.", icon: "🧠", metric: "correct_answers", target: 25, reward: 20 },
      { templateId: "xp150", title: "XP Hunter", description: "Earn 150 XP today.", icon: "✨", metric: "xp", target: 150, reward: 15 }
    ]
  ];

  // Keep identical to WEEKLY_POOL in functions/api/_challenges.js.
  const WEEKLY_POOL = [
    { templateId: "weekly_quizzes_5", title: "Weekly Grind", description: "Complete 5 quizzes this week.", icon: "📚", metric: "quizzes", target: 5, reward: 80 },
    { templateId: "weekly_quizzes_10", title: "Weekly Marathon", description: "Complete 10 quizzes this week.", icon: "🏃", metric: "quizzes", target: 10, reward: 150 },
    { templateId: "weekly_correct_100", title: "Century Answers", description: "Answer 100 questions correctly this week.", icon: "💯", metric: "correct_answers", target: 100, reward: 120 },
    { templateId: "weekly_xp_1000", title: "XP Titan", description: "Earn 1,000 XP this week.", icon: "🌟", metric: "xp", target: 1000, reward: 120 },
    { templateId: "weekly_aces", title: "Triple Ace", description: "Score 90% or higher in 3 quizzes this week.", icon: "🎖️", metric: "high_quizzes", minScore: 90, target: 3, reward: 140 }
  ];

  // ---------- Period + definition helpers (mirror the server) ----------
  function dayKey(date = new Date()) {
    return new Date(date).toISOString().slice(0, 10);
  }

  function isoWeekInfo(date = new Date()) {
    const d = new Date(date);
    const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = utc.getUTCDay() || 7;
    const start = new Date(utc.getTime());
    start.setUTCDate(utc.getUTCDate() - dayNum + 1);
    const end = new Date(start.getTime());
    end.setUTCDate(start.getUTCDate() + 7);
    const thursday = new Date(start.getTime());
    thursday.setUTCDate(start.getUTCDate() + 3);
    const weekYear = thursday.getUTCFullYear();
    const jan4 = new Date(Date.UTC(weekYear, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const week1Start = new Date(jan4.getTime());
    week1Start.setUTCDate(jan4.getUTCDate() - jan4Day + 1);
    const week = Math.floor((start.getTime() - week1Start.getTime()) / (7 * DAY_MS)) + 1;
    return { key: `${weekYear}-W${String(week).padStart(2, "0")}`, start, end };
  }

  function weekKey(date = new Date()) {
    return isoWeekInfo(date).key;
  }

  function hashKey(text) {
    let h = 2166136261;
    const s = String(text || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeDefinition(template, periodType, periodKey) {
    return { ...template, id: `${periodKey}:${template.templateId}`, periodType, periodKey };
  }

  function dailyDefinitions(periodKey) {
    return DAILY_GROUPS.map((group, index) => {
      const template = group[hashKey(`daily:${periodKey}:slot:${index}`) % group.length];
      return makeDefinition(template, "daily", periodKey);
    });
  }

  function weeklyDefinitions(periodKey) {
    const template = WEEKLY_POOL[hashKey(`weekly:${periodKey}`) % WEEKLY_POOL.length];
    return [makeDefinition(template, "weekly", periodKey)];
  }

  function definitionsForPeriod(periodType, periodKey) {
    const key = String(periodKey || "");
    if (periodType === "daily" && /^\d{4}-\d{2}-\d{2}$/.test(key)) return dailyDefinitions(key);
    if (periodType === "weekly" && /^\d{4}-W\d{2}$/.test(key)) return weeklyDefinitions(key);
    return [];
  }

  function parseChallengeId(challengeId) {
    const raw = String(challengeId || "").trim();
    const index = raw.indexOf(":");
    if (index <= 0) return null;
    const periodKey = raw.slice(0, index);
    const templateId = raw.slice(index + 1).slice(0, 40);
    let periodType = "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(periodKey)) periodType = "daily";
    else if (/^\d{4}-W\d{2}$/.test(periodKey)) periodType = "weekly";
    else return null;
    if (!templateId) return null;
    return { periodKey, templateId, periodType };
  }

  function resolveDefinition(periodType, periodKey, templateId) {
    return definitionsForPeriod(periodType, periodKey).find(def => def.templateId === templateId) || null;
  }

  function advanceProgress(def, current, attempt) {
    const value = Math.max(0, Math.floor(Number(current) || 0));
    const score = Math.max(0, Math.min(100, Math.round(Number(attempt?.score) || 0)));
    const correct = Math.max(0, Math.floor(Number(attempt?.correctCount) || 0));
    const xp = Math.max(0, Number.isFinite(Number(attempt?.xpGained)) ? Number(attempt.xpGained) : score);
    switch (def.metric) {
      case "quizzes":
        return value + 1;
      case "correct_answers":
        return value + correct;
      case "xp":
        return value + xp;
      case "high_score":
        return Math.max(value, score);
      case "high_quizzes":
        return value + (score >= Number(def.minScore || 0) ? 1 : 0);
      default:
        return value;
    }
  }

  function dailyResetsAt(now = new Date()) {
    const d = new Date(now);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
  }

  // ---------- Local (offline) storage helpers ----------
  function currentUser() {
    return typeof Storage !== "undefined" && Storage.getCurrentUser ? Storage.getCurrentUser() : null;
  }

  function storeKey() {
    try {
      const user = currentUser();
      return "tm_challenges_" + (user ? Storage.accountKey(user) : "guest");
    } catch (_) {
      return "tm_challenges_guest";
    }
  }

  function readRows() {
    try {
      const raw = localStorage.getItem(storeKey());
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeRows(rows) {
    try { localStorage.setItem(storeKey(), JSON.stringify(rows || {})); } catch (_) {}
  }

  function tsValue(value) {
    if (value === null || value === undefined || value === "") return 0;
    const num = Number(value);
    if (Number.isFinite(num)) return num;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  // Keep the on-device mirror aligned with server-verified challenge state so
  // the offline fallback shows the same progress. Timestamps are normalised to
  // epoch milliseconds for the local store.
  function mirrorItems(items) {
    if (!Array.isArray(items) || !items.length) return;
    const user = currentUser();
    if (!user) return;
    const rows = readRows();
    let changed = false;
    items.forEach(item => {
      if (!item || !item.id) return;
      const prev = rows[item.id] || {};
      const target = Math.max(1, Number(item.target || prev.target || 1));
      const prevProgress = Math.min(target, Math.max(0, Number(prev.progress || 0)));
      const serverProgress = Math.min(target, Math.max(0, Number(item.progress || 0)));
      // A queued offline quiz or claim may not have synced yet, so never lower
      // locally recorded progress/completion while merging the server mirror.
      const progress = Math.max(prevProgress, serverProgress);
      const completed = Boolean(item.completed) || progress >= target || Boolean(prev.completedAt);
      const completedAt = completed
        ? (tsValue(item.completedAt) || tsValue(prev.completedAt) || Date.now())
        : null;
      const claimedAt = item.claimed
        ? (tsValue(item.claimedAt) || tsValue(prev.claimedAt) || Date.now())
        : (tsValue(prev.claimedAt) || null);
      rows[item.id] = {
        periodType: item.periodType || prev.periodType || "",
        periodKey: item.periodKey || prev.periodKey || "",
        templateId: item.templateId || prev.templateId || "",
        progress,
        target,
        completedAt,
        claimedAt
      };
      changed = true;
    });
    if (changed) writeRows(rows);
  }

  function mirrorState(state) {
    if (!state || typeof state !== "object") return;
    const items = [];
    if (state.daily && Array.isArray(state.daily.challenges)) items.push(...state.daily.challenges);
    if (state.weekly && Array.isArray(state.weekly.challenges)) items.push(...state.weekly.challenges);
    if (Array.isArray(state.unclaimed)) items.push(...state.unclaimed);
    mirrorItems(items);
  }

  function localState(now = new Date()) {
    const user = currentUser();
    const rows = readRows();
    const dKey = dayKey(now);
    const week = isoWeekInfo(now);
    const dailyDefs = dailyDefinitions(dKey);
    const weeklyDefs = weeklyDefinitions(week.key);
    const currentIds = new Set([...dailyDefs, ...weeklyDefs].map(def => def.id));

    const decorate = def => {
      const row = rows[def.id];
      const progress = Math.min(def.target, Math.max(0, Number(row?.progress || 0)));
      const completed = Boolean(row?.completedAt) || progress >= def.target;
      return {
        ...def,
        progress,
        completed,
        claimed: Boolean(row?.claimedAt),
        completedAt: row?.completedAt || null,
        claimedAt: row?.claimedAt || null
      };
    };

    const unclaimed = [];
    Object.entries(rows).forEach(([id, row]) => {
      if (!row || !row.completedAt || row.claimedAt || currentIds.has(id)) return;
      const def = resolveDefinition(row.periodType, row.periodKey, row.templateId);
      if (!def) return;
      unclaimed.push({
        ...def,
        progress: def.target,
        completed: true,
        claimed: false,
        completedAt: row.completedAt
      });
    });
    unclaimed.sort((a, b) => tsValue(b.completedAt) - tsValue(a.completedAt));

    return {
      user,
      coins: Number(user?.coins || 0),
      daily: { periodKey: dKey, resetsAt: dailyResetsAt(now), challenges: dailyDefs.map(decorate) },
      weekly: { periodKey: week.key, resetsAt: week.end.toISOString(), challenges: weeklyDefs.map(decorate) },
      unclaimed: unclaimed.slice(0, 12),
      serverNow: now.toISOString(),
      local: true
    };
  }

  function applyQuizResult(attempt = {}) {
    const user = currentUser();
    if (!user) return [];
    const now = new Date();
    const rows = readRows();
    const definitions = [...dailyDefinitions(dayKey(now)), ...weeklyDefinitions(weekKey(now))];
    const items = [];

    definitions.forEach(def => {
      const prev = rows[def.id] || {};
      const wasCompleted = Boolean(prev.completedAt);
      const previous = Math.min(def.target, Math.max(0, Number(prev.progress || 0)));
      const nextProgress = Math.min(def.target, advanceProgress(def, previous, attempt));
      const completed = wasCompleted || nextProgress >= def.target;
      rows[def.id] = {
        periodType: def.periodType,
        periodKey: def.periodKey,
        templateId: def.templateId,
        progress: nextProgress,
        target: def.target,
        completedAt: completed ? (prev.completedAt || Date.now()) : null,
        claimedAt: prev.claimedAt || null
      };
      items.push({
        ...def,
        progress: nextProgress,
        completed,
        claimed: Boolean(prev.claimedAt),
        justCompleted: !wasCompleted && completed
      });
    });

    writeRows(rows);
    storeLastReward({
      xpGained: Number(attempt.xpGained ?? attempt.score ?? 0),
      boosted: Boolean(attempt.boosted),
      challenges: items
    });
    return items;
  }

  function localClaim(challengeId) {
    const user = currentUser();
    if (!user) return { error: "Please login again." };
    const parsed = parseChallengeId(challengeId);
    if (!parsed) return { error: "Unknown challenge." };
    const def = resolveDefinition(parsed.periodType, parsed.periodKey, parsed.templateId);
    if (!def) return { error: "Unknown challenge." };
    const rows = readRows();
    const row = rows[def.id];
    if (!row || !row.completedAt) return { error: "Challenge not completed yet." };
    if (row.claimedAt) return { error: "Reward already claimed." };
    row.claimedAt = Date.now();
    rows[def.id] = row;
    writeRows(rows);
    const updated = Storage.addCoins(def.reward);
    return {
      success: true,
      coinsAwarded: def.reward,
      user: updated,
      ...localState()
    };
  }

  // ---------- Last quiz reward (used by the result screen) ----------
  function storeLastReward(reward) {
    try {
      const user = currentUser();
      localStorage.setItem(REWARD_KEY, JSON.stringify({
        account: user ? Storage.accountKey(user) : "",
        at: Date.now(),
        xpGained: Number(reward?.xpGained || 0),
        boosted: Boolean(reward?.boosted),
        challenges: Array.isArray(reward?.challenges) ? reward.challenges : []
      }));
    } catch (_) {}
  }

  function getLastReward() {
    try {
      const raw = localStorage.getItem(REWARD_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return null;
      const user = currentUser();
      if (user && data.account && data.account !== Storage.accountKey(user)) return null;
      if (data.at && Date.now() - Number(data.at) > 2 * 60 * 60 * 1000) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  function notifyUserUpdated() {
    try { document.dispatchEvent(new CustomEvent("tm:user-updated")); } catch (_) {}
  }

  // ---------- Cloud with offline fallback ----------
  async function getState() {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (!offline && typeof API !== "undefined" && typeof API.challenges === "function") {
      try {
        const data = await API.challenges();
        if (data && !data.local) mirrorState(data);
        if (data?.user && !data.local && typeof Storage !== "undefined" && Storage.adoptServerUser) {
          Storage.adoptServerUser(data.user);
          notifyUserUpdated();
        }
        return data;
      } catch (err) {
        if (Number(err?.status) === 401) throw err;
        // Network error or server not upgraded yet: use on-device progress.
      }
    }
    return localState();
  }

  async function claim(challengeId) {
    if (typeof API !== "undefined" && typeof API.claimChallenge === "function") {
      try {
        const data = await API.claimChallenge(challengeId);
        if (data?.error) return { error: data.error };
        if (data && !data.local) mirrorState(data);
        if (data?.user && typeof Storage !== "undefined" && Storage.adoptServerUser) {
          Storage.adoptServerUser(data.user);
        }
        notifyUserUpdated();
        return data;
      } catch (err) {
        const status = Number(err?.status || 0);
        if (status >= 400 && status < 500) {
          return { error: err.message || "Could not claim reward." };
        }
        // Network failure / server error: claim locally; API.request has
        // already queued the request for replay when the cloud is reachable.
      }
    }
    const result = localClaim(challengeId);
    if (result && result.success) notifyUserUpdated();
    return result;
  }

  // ---------- Page rendering ----------
  let pageState = null;
  let countdownTimer = null;
  let toastTimer = null;
  const claimingIds = new Set();

  function esc(value) {
    if (typeof Storage !== "undefined" && Storage.escapeHTML) return Storage.escapeHTML(value);
    return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function formatRemaining(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return "soon";
    const totalMinutes = Math.floor(ms / 60000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${Math.max(1, minutes)}m`;
  }

  function updateCountdowns() {
    document.querySelectorAll(".js-reset").forEach(el => {
      const ts = Date.parse(el.dataset.reset || "");
      el.textContent = Number.isFinite(ts) ? formatRemaining(ts - Date.now()) : "soon";
    });
  }

  function challengeCardHTML(item) {
    const target = Math.max(1, Number(item.target) || 1);
    const progress = Math.min(target, Math.max(0, Number(item.progress) || 0));
    const percent = Math.min(100, Math.round((progress / target) * 100));
    const claimed = Boolean(item.claimed);
    const completed = Boolean(item.completed) || percent >= 100;
    let action = "";
    if (claimed) {
      action = `<span class="challenge-status is-claimed">✓ Claimed</span>`;
    } else if (completed) {
      const busy = claimingIds.has(item.id);
      action = `<button type="button" class="glass-btn btn-sm challenge-claim-btn" data-claim="${esc(item.id)}" ${busy ? "disabled" : ""}>${busy ? "Claiming…" : `Claim ${Number(item.reward) || 0} 🪙`}</button>`;
    } else {
      action = `<a href="quiz.html" class="secondary-btn btn-sm challenge-go tm-nav-keep">Practice →</a>`;
    }
    return `
      <article class="challenge-card ${completed ? "is-complete" : ""} ${claimed ? "is-claimed" : ""}">
        <div class="challenge-card-top">
          <span class="challenge-icon" aria-hidden="true">${esc(item.icon || "🎯")}</span>
          <span class="challenge-reward">+${Number(item.reward) || 0} 🪙</span>
        </div>
        <h5 class="challenge-title">${esc(item.title || "Challenge")}</h5>
        <p class="challenge-desc">${esc(item.description || "")}</p>
        <div class="progress challenge-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${progress}">
          <div class="progress-bar" style="width:${percent}%"></div>
        </div>
        <div class="challenge-foot">
          <small class="challenge-progress-label">${progress} / ${target}${completed ? " · Complete" : ""}</small>
          ${action}
        </div>
      </article>`;
  }

  function sectionHTML({ icon, title, subtitle, resetsAt, challenges, claimAllKey }) {
    const claimable = (challenges || []).filter(c => c.completed && !c.claimed);
    const claimAll = claimable.length > 1
      ? `<button type="button" class="secondary-btn btn-sm challenge-claim-all" data-claim-all="${esc(claimAllKey)}">Claim all (${claimable.length})</button>`
      : "";
    return `
      <section class="challenge-section">
        <div class="challenge-section-head">
          <div>
            <h4 class="mb-1">${icon} ${esc(title)}</h4>
            <small class="text-muted">${esc(subtitle)} · Resets in <span class="js-reset" data-reset="${esc(resetsAt || "")}">…</span></small>
          </div>
          ${claimAll}
        </div>
        <div class="challenge-grid">${(challenges || []).map(challengeCardHTML).join("")}</div>
      </section>`;
  }

  function renderPage(state) {
    pageState = state;
    const app = document.getElementById("challengesApp");
    if (!app) return;
    const coinsEl = document.getElementById("challengesCoins");
    if (coinsEl) coinsEl.textContent = String(Number(state.coins ?? (Storage.getCoins ? Storage.getCoins() : 0)));

    const notice = document.getElementById("challengesNotice");
    if (notice) {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      if (offline || state.local) {
        notice.style.display = "";
        notice.innerHTML = offline
          ? "📴 You are offline — showing challenges saved on this device. Progress and rewards sync when you reconnect."
          : "💾 Device mode — challenge progress is saved on this device and synced with the cloud when available.";
      } else {
        notice.style.display = "none";
        notice.innerHTML = "";
      }
    }

    const daily = state.daily || { challenges: [] };
    const weekly = state.weekly || { challenges: [] };
    const unclaimed = Array.isArray(state.unclaimed) ? state.unclaimed : [];
    app.innerHTML = [
      sectionHTML({
        icon: "☀️",
        title: "Daily Challenges",
        subtitle: "Fresh every day (UTC)",
        resetsAt: daily.resetsAt,
        challenges: daily.challenges,
        claimAllKey: "daily"
      }),
      sectionHTML({
        icon: "🗓️",
        title: "Weekly Challenge",
        subtitle: "One big goal every week (UTC)",
        resetsAt: weekly.resetsAt,
        challenges: weekly.challenges,
        claimAllKey: "weekly"
      }),
      unclaimed.length ? `
        <section class="challenge-section">
          <div class="challenge-section-head">
            <div>
              <h4 class="mb-1">🎁 Unclaimed Rewards</h4>
              <small class="text-muted">You completed these earlier — claim your coins.</small>
            </div>
          </div>
          <div class="challenge-grid">${unclaimed.map(challengeCardHTML).join("")}</div>
        </section>` : ""
    ].join("");
    updateCountdowns();
  }

  function showToast(message, isError = false) {
    let toast = document.getElementById("tmChallengeToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "tmChallengeToast";
      toast.className = "challenge-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.toggle("is-error", Boolean(isError));
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
  }

  function claimableIds(key) {
    if (!pageState) return [];
    if (key === "unclaimed") return (pageState.unclaimed || []).filter(c => c.completed && !c.claimed).map(c => c.id);
    const section = key === "weekly" ? pageState.weekly : pageState.daily;
    return ((section && section.challenges) || []).filter(c => c.completed && !c.claimed).map(c => c.id);
  }

  async function loadPage() {
    const app = document.getElementById("challengesApp");
    if (!app) return;
    try {
      const state = await TMChallenges.getState();
      renderPage(state);
    } catch (err) {
      if (Number(err?.status) === 401) {
        window.location.href = "index.html";
        return;
      }
      app.innerHTML = `<div class="glass-card p-4 text-center"><p class="mb-2">Could not load challenges right now.</p><button class="glass-btn" type="button" onclick="location.reload()">Try again</button></div>`;
    }
  }

  async function claimOne(id, btn) {
    if (!id || claimingIds.has(id)) return false;
    claimingIds.add(id);
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Claiming…";
    }
    try {
      const result = await TMChallenges.claim(id);
      claimingIds.delete(id);
      if (!result || result.error) {
        showToast((result && result.error) || "Could not claim reward.", true);
        await loadPage();
        return false;
      }
      const awarded = Number(result.coinsAwarded || 0);
      notifyUserUpdated();
      showToast(`🎉 +${awarded} coins claimed!`);
      if (result.daily || result.weekly) {
        renderPage({ ...result, local: Boolean(result.local || pageState?.local) });
      } else {
        await loadPage();
      }
      return true;
    } catch (err) {
      claimingIds.delete(id);
      showToast(err?.message || "Could not claim reward.", true);
      await loadPage();
      return false;
    }
  }

  function bindPageEvents() {
    const app = document.getElementById("challengesApp");
    if (!app || app.dataset.bound === "1") return;
    app.dataset.bound = "1";
    app.addEventListener("click", async (event) => {
      const claimBtn = event.target.closest("[data-claim]");
      if (claimBtn) {
        event.preventDefault();
        await claimOne(claimBtn.dataset.claim, claimBtn);
        return;
      }
      const claimAllBtn = event.target.closest("[data-claim-all]");
      if (claimAllBtn) {
        event.preventDefault();
        const ids = claimableIds(claimAllBtn.dataset.claimAll);
        if (!ids.length) return;
        claimAllBtn.disabled = true;
        claimAllBtn.textContent = "Claiming…";
        let total = 0;
        for (const id of ids) {
          if (claimingIds.has(id)) continue;
          claimingIds.add(id);
          try {
            const result = await TMChallenges.claim(id);
            claimingIds.delete(id);
            if (result && result.error) {
              showToast(result.error, true);
              continue;
            }
            total += Number(result?.coinsAwarded || 0);
          } catch (_) {
            claimingIds.delete(id);
          }
        }
        await loadPage();
        if (total > 0) {
          notifyUserUpdated();
          showToast(`🎉 +${total} coins claimed!`);
        }
      }
    });
  }

  function initPage() {
    const user = currentUser();
    if (!user) {
      window.location.href = "index.html";
      return;
    }
    document.body.dataset.accent = (user.profile || {}).accent || "blue";
    bindPageEvents();
    loadPage();
    if (!countdownTimer) countdownTimer = setInterval(updateCountdowns, 30000);
    window.addEventListener("online", () => loadPage());
  }

  async function renderDashboardWidget() {
    const box = document.getElementById("dashboardChallenges");
    if (!box) return;
    box.innerHTML = `<div class="challenge-mini-loading">Loading challenges…</div>`;
    try {
      const state = await TMChallenges.getState();
      const daily = (state.daily && state.daily.challenges) || [];
      const weekly = (state.weekly && state.weekly.challenges) || [];
      const claimable = [...daily, ...weekly].filter(c => c.completed && !c.claimed).length;
      box.innerHTML = daily.map(item => {
        const target = Math.max(1, Number(item.target) || 1);
        const progress = Math.min(target, Math.max(0, Number(item.progress) || 0));
        const percent = Math.min(100, Math.round((progress / target) * 100));
        const done = Boolean(item.completed) || percent >= 100;
        return `<div class="challenge-mini ${done ? "is-complete" : ""}">
          <span class="challenge-mini-icon" aria-hidden="true">${esc(item.icon || "🎯")}</span>
          <div class="challenge-mini-body">
            <div class="challenge-mini-title">
              <strong>${esc(item.title)}</strong>
              <span>${done ? (item.claimed ? "Claimed ✓" : `Claim +${Number(item.reward) || 0} 🪙`) : `${progress}/${target}`}</span>
            </div>
            <div class="progress challenge-mini-progress"><div class="progress-bar" style="width:${percent}%"></div></div>
          </div>
        </div>`;
      }).join("") + (claimable > 0 ? `<div class="challenge-mini-cta">🎁 ${claimable} reward${claimable === 1 ? "" : "s"} ready to claim!</div>` : "");
    } catch (err) {
      if (Number(err?.status) === 401) return;
      box.innerHTML = `<div class="challenge-mini-loading">Challenges unavailable right now.</div>`;
    }
  }

  const TMChallenges = {
    DAY_MS,
    DAILY_GROUPS,
    WEEKLY_POOL,
    dayKey,
    isoWeekInfo,
    weekKey,
    hashKey,
    dailyDefinitions,
    weeklyDefinitions,
    definitionsForPeriod,
    parseChallengeId,
    resolveDefinition,
    advanceProgress,
    dailyResetsAt,
    localState,
    mirrorItems,
    mirrorState,
    applyQuizResult,
    localClaim,
    storeLastReward,
    getLastReward,
    getState,
    claim,
    loadPage,
    renderDashboardWidget
  };

  window.TMChallenges = TMChallenges;

  document.addEventListener("DOMContentLoaded", () => {
    if (document.getElementById("challengesApp")) initPage();
    else if (document.getElementById("dashboardChallenges")) renderDashboardWidget();
  });
})();
