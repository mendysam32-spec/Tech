document.addEventListener("DOMContentLoaded", async () => {
    const user = Storage.getCurrentUser();
    if (!user) {
        window.location.href = "index.html";
        return;
    }

    applyTheme(user.profile?.accent);
    renderUser(user);
    renderMission(user);
    renderPreferences(user);
    renderBadges(user);
    renderBadgeChest(user);
    renderTopicRadar(user);
    renderProgressMap(user);
    showMotivation(user.profile?.motivationStyle);
    await loadSubjects();
    loadDashboardHall();
    loadLiveEventsAndAssignments(user);
});

// Refresh coins/unlocks when a challenge reward or server sync updates the user.
document.addEventListener("tm:user-updated", () => {
    const user = Storage.getCurrentUser();
    if (!user) return;
    applyTheme(user.profile?.accent);
    renderUser(user);
    const select = document.getElementById("subjectSelect");
    if (select && select.value) renderExamPrep(user, select.value);
});

function renderUser(user) {
    Storage.renderIdentity(document.getElementById("currentAvatar"), user);
    document.getElementById("rankTitle").textContent = user.rankTitle;
    document.getElementById("userName").textContent = user.profile?.nickname || user.name;
    document.getElementById("userClass").textContent = user.class || user.studentClass || "General";
    document.getElementById("totalQuizzes").textContent = user.totalQuizzes || 0;
    document.getElementById("bestScore").textContent = user.bestScore || 0;
    document.getElementById("userLevel").textContent = user.level || 1;
    document.getElementById("userStreak").textContent = user.streak || 0;
    const coins = Number(user.coins || 0);
    const diamonds = Number(user.diamonds || 0);
    document.querySelectorAll("[data-coin-balance]").forEach(el => { el.textContent = String(coins); });
    document.querySelectorAll("[data-gem-balance]").forEach(el => { el.textContent = String(diamonds); });
    const dashboardCoins = document.getElementById("dashboardCoins");
    if (dashboardCoins) dashboardCoins.textContent = String(coins);
    const coinBalance = document.getElementById("coinBalance");
    if (coinBalance) coinBalance.textContent = String(coins);
    const gemBalance = document.getElementById("gemBalance");
    if (gemBalance) gemBalance.textContent = String(diamonds);
    renderFeatureUnlocks(user);
    updateXPBar(user);
}

const LOCAL_SUBJECTS = TMSubjects.listDefault();

async function loadSubjects() {
    const select = document.getElementById("subjectSelect");
    if (!select) return;
    const user = Storage.getCurrentUser();

    let subjects = LOCAL_SUBJECTS.map(name => ({ name }));
    if (TMSubjects.isOnline()) {
        try {
            const data = await API.subjects();
            const cloud = data.subjects?.length ? data.subjects : [];
            for (const s of cloud) {
                if (!subjects.some(x => x.name.toLowerCase() === String(s.name).toLowerCase())) subjects.push(s);
            }
        } catch (_) {}
    }

    subjects = subjects.filter(s => TMSubjects.isAvailable(s.name));
    subjects = Storage.filterAllowedSubjects(user, subjects);
    if (!subjects.length) {
        select.innerHTML = `<option value="">No subjects available</option>`;
        localStorage.setItem("tm_selectedSubject", "");
        return;
    }

    const saved = localStorage.getItem("tm_selectedSubject") || subjects[0].name;
    select.innerHTML = subjects.map(s => `<option value="${Storage.escapeHTML(s.name)}">${Storage.escapeHTML(TMSubjects.label(s.name))}</option>`).join("");
    select.value = subjects.some(s => s.name === saved) ? saved : subjects[0].name;
    localStorage.setItem("tm_selectedSubject", select.value);
    renderTopicRadar(Storage.getCurrentUser() || user);
    renderExamPrep(Storage.getCurrentUser() || user, select.value);
    renderProgressMap(Storage.getCurrentUser() || user);
    select.onchange = () => {
        const subj = select.value;
        if (!TMSubjects.isAvailable(subj)) {
            TMSubjects.promptOnline(subj);
            select.value = localStorage.getItem("tm_selectedSubject") || subjects[0].name;
            return;
        }
        localStorage.setItem("tm_selectedSubject", subj);
        renderTopicRadar(Storage.getCurrentUser());
        renderExamPrep(Storage.getCurrentUser(), subj);
        renderProgressMap(Storage.getCurrentUser());
    };
}

if (!window.__tmDashboardNetworkBound) {
    window.__tmDashboardNetworkBound = true;
    TMSubjects.onChange(() => loadSubjects());
}

function updateXPBar(user) {
    const level = Number(user.level || 1);
    const xp = Number(user.xp || 0);
    const currentLevelStart = Storage.totalXPForLevel ? Storage.totalXPForLevel(level) : (level - 1) * 100;
    const xpIntoLevel = Math.max(0, xp - currentLevelStart);
    const needed = Storage.xpPerLevel ? Storage.xpPerLevel(level) : 100;
    const percentage = Math.min(100, Math.round((xpIntoLevel / Math.max(1, needed)) * 100));
    const xpBar = document.getElementById("xpBar");
    xpBar.style.width = percentage + "%";
    xpBar.textContent = `${xpIntoLevel}/${needed} XP`;
}

function renderMission(user) {
    const goal = Number(user.profile?.dailyGoal || 1);
    const done = Number(user.dailyQuizCount || 0);
    const percent = Math.min(100, Math.round((done / goal) * 100));
    document.getElementById("dailyMissionText").textContent = `Complete ${goal} quiz${goal === 1 ? "" : "zes"} today.`;
    document.getElementById("dailyMissionBar").style.width = percent + "%";
    document.getElementById("dailyMissionBar").textContent = `${Math.min(done, goal)}/${goal}`;
    document.getElementById("dailyMissionHint").textContent = done >= goal ? "Mission complete. Come back tomorrow to keep the streak alive." : "One focused round moves your account forward.";
}

function renderPreferences(user) {
    const profile = user.profile || {};
    document.getElementById("prefQuizLength").textContent = profile.quizLength || 15;
    document.getElementById("prefTimer").textContent = profile.timerMode || "standard";
    document.getElementById("prefFeedback").textContent = profile.feedbackMode === "instant" ? "instant" : "after quiz";
}

/* ============================================================
   PREPARE FOR EXAM — coin-funded, time-limited unlock
   Technical Drawing is always free.
   ============================================================ */
function formatExpiry(expiry) {
    return Storage.formatExpiryDate ? Storage.formatExpiryDate(expiry) : new Date(Number(expiry)).toLocaleDateString();
}

function formatDays(days) {
    return Storage.formatDaysLabel ? Storage.formatDaysLabel(days) : `${days} days`;
}

function renderExamPrep(user, subject) {
    const card = document.getElementById("examPrepLockBadge");
    const subjEl = document.getElementById("examPrepSubject");
    const locked = document.getElementById("examPrepLocked");
    const unlocked = document.getElementById("examPrepUnlocked");
    const optionsBox = document.getElementById("examPrepCoinOptions");
    const coinsEl = document.getElementById("examPrepCoins");
    const expiryEl = document.getElementById("examPrepExpiry");
    const startBtn = document.getElementById("startExamPrepBtn");
    if (!card || !subjEl || !locked || !unlocked) return;

    const subjectName = subject || "English";
    subjEl.textContent = subjectName;
    const coins = Storage.getCoins ? Storage.getCoins() : 0;
    if (coinsEl) coinsEl.textContent = coins;

    const isFree = Storage.isFeatureFreeForSubject("exam_prep", subjectName);
    const isUnlocked = isFree || Storage.isFeatureUnlocked(user, "exam_prep");
    if (isFree) {
        card.textContent = "Free";
        card.className = "badge bg-success text-white ms-2";
    } else {
        card.textContent = isUnlocked ? "Unlocked" : "Locked";
        card.className = isUnlocked ? "badge bg-success text-white ms-2" : "badge bg-warning text-dark ms-2";
    }
    card.style.fontSize = "0.75rem";

    locked.style.display = isUnlocked ? "none" : "";
    unlocked.style.display = isUnlocked ? "" : "none";

    if (isUnlocked) {
        const unlocks = Storage.getFeatureUnlocks(user);
        const expiry = unlocks["exam_prep"];
        if (isFree) expiryEl.textContent = "Free for Technical Drawing — always included.";
        else if (expiry) expiryEl.textContent = "Active until " + formatExpiry(expiry) + ".";
        startBtn.onclick = () => {
            localStorage.setItem("tm_examPrepSubject", subjectName);
            window.location.href = "quiz.html?mode=exam_prep&subject=" + encodeURIComponent(subjectName);
        };
        return;
    }

    optionsBox.innerHTML = "";
    Storage.featurePriceEntries("exam_prep").forEach(opt => {
        const btn = document.createElement("button");
        btn.className = "secondary-btn nav-action";
        const label = `Unlock ${formatDays(opt.days)} (${opt.coins} coins)`;
        btn.textContent = label;
        btn.onclick = async () => {
            const res = await Storage.unlockFeature("exam_prep", opt.coins);
            if (res.success) {
                btn.textContent = "Unlocked!";
                btn.disabled = true;
                btn.classList.replace("secondary-btn", "glass-btn");
                renderExamPrep(Storage.getCurrentUser(), subjectName);
            } else {
                btn.textContent = (res && res.error) || "Could not unlock";
                setTimeout(() => { btn.textContent = label; }, 1500);
            }
        };
        optionsBox.appendChild(btn);
    });
}

/* ============================================================
   COIN PERKS — Double XP, Streak Shield, Premium Themes
   ============================================================ */
const COIN_FEATURES = [
    { id: "double_xp", title: "Double XP", icon: "⚡", description: "Every quiz gives 2× XP while active." },
    { id: "streak_shield", title: "Streak Shield", icon: "🛡️", description: "Keeps your daily streak alive if you miss a day." },
    { id: "premium_themes", title: "Premium Themes", icon: "🎨", description: "Unlock Sunset Pro and Galaxy Pro accents in Settings." }
];

function renderFeatureUnlocks(user) {
    const box = document.getElementById("featureUnlocks");
    if (!box) return;
    const coins = Number(user?.coins || 0);
    const esc = v => Storage.escapeHTML(v);
    box.innerHTML = "";
    COIN_FEATURES.forEach(feature => {
        const unlocks = Storage.getFeatureUnlocks(user);
        const expiry = Number(unlocks[feature.id] || 0);
        const active = Storage.isFeatureUnlocked(user, feature.id);
        const card = document.createElement("div");
        card.className = `feature-card ${active ? "is-active" : ""}`;
        card.dataset.feature = feature.id;

        const head = document.createElement("div");
        head.className = "feature-head";
        head.innerHTML = `<span class="feature-icon" aria-hidden="true">${feature.icon}</span>
            <div><strong>${esc(feature.title)}</strong>${active
                ? `<span class="feature-active-badge">Active until ${esc(formatExpiry(expiry))}</span>`
                : `<span class="feature-sub">Locked</span>`}</div>`;

        const desc = document.createElement("p");
        desc.className = "feature-desc";
        desc.textContent = feature.description;

        const prices = document.createElement("div");
        prices.className = "feature-prices";
        Storage.featurePriceEntries(feature.id).forEach(opt => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "feature-price-btn";
            const affordable = coins >= opt.coins;
            btn.disabled = !affordable;
            btn.title = affordable
                ? `${active ? "Extend" : "Unlock"} for ${opt.coins} coins`
                : `Need ${opt.coins - coins} more coins`;
            btn.innerHTML = `<strong>${esc(formatDays(opt.days))}</strong><span>${opt.coins} 🪙</span>`;
            btn.addEventListener("click", async () => {
                btn.disabled = true;
                btn.innerHTML = `<span>Unlocking…</span>`;
                const res = await Storage.unlockFeature(feature.id, opt.coins);
                const updated = Storage.getCurrentUser();
                if (res && res.success) {
                    applyTheme(updated?.profile?.accent);
                    renderUser(updated);
                    const sel = document.getElementById("subjectSelect");
                    if (sel && sel.value) renderExamPrep(updated, sel.value);
                    renderFeatureMessage(feature.id, `Unlocked for ${formatDays(res.days || opt.days)}!`, false);
                } else {
                    renderFeatureUnlocks(Storage.getCurrentUser());
                    renderFeatureMessage(feature.id, (res && res.error) || "Could not unlock this perk.", true);
                }
            });
            prices.appendChild(btn);
        });

        const msg = document.createElement("div");
        msg.className = "feature-msg";
        msg.dataset.featureMsg = feature.id;

        card.append(head, desc, prices, msg);
        box.appendChild(card);
    });
}

function renderFeatureMessage(featureId, text, isError) {
    const el = document.querySelector(`[data-feature-msg="${featureId}"]`);
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("text-danger", Boolean(isError));
    el.classList.toggle("text-success", !isError && Boolean(text));
}

function renderBadges(user) {
    const shelf = document.getElementById("badgeShelf");
    shelf.innerHTML = "";
    if (!user.badges.length) {
        shelf.innerHTML = `<span class="empty-state">No unlocks yet. Start a quiz.</span>`;
        return;
    }
    user.badges.forEach(id => {
        const badge = document.createElement("span");
        badge.className = "tm-badge";
        badge.textContent = Storage.badgeName(id);
        shelf.appendChild(badge);
    });
}

function renderBadgeChest(user) {
    const chest = document.getElementById("badgeChest");
    if (!chest) return;
    const all = TM_BADGES || [];
    const earned = new Set(user.badges || []);
    chest.innerHTML = `<h6>Badge Chest</h6><div class="chest-grid"></div><div class="chest-empty"></div>`;
    const grid = chest.querySelector(".chest-grid");
    const empty = chest.querySelector(".chest-empty");
    let lockedShown = 0;
    all.forEach(b => {
        const isEarned = earned.has(b.id);
        // Show every earned badge + the next 2 locked badges as goals.
        if (!isEarned) {
            if (lockedShown >= 2) return;
            lockedShown++;
        }
        const badge = document.createElement("span");
        badge.className = `tm-badge ${isEarned ? "" : "locked"} ${isEarned ? "new" : ""}`;
        badge.textContent = b.name;
        if (isEarned) badge.title = "Earned";
        else badge.title = "Locked — keep playing";
        grid.appendChild(badge);
    });
    empty.textContent = earned.size >= all.length ? "Chest complete — you've earned them all!" : `Earned ${earned.size} of ${all.length} badges.`;
}

function renderProgressMap(user) {
    const container = document.getElementById("progressMap");
    if (!container) return;
    const subject = localStorage.getItem("tm_selectedSubject") || "Technical Drawing";
    // Ordered topic map per subject
    const topicOrder = {
        "Technical Drawing": [
            "Introduction to Technical Drawing",
            "Drawing Instruments, Equipment & Materials",
            "Lettering & Numerals",
            "Types of Lines & Line Work",
            "Layout of Drawing Sheet (Border, Title Block, Paper Sizes)",
            "Geometric Construction",
            "Triangles & Angles",
            "Quadrilaterals & Polygons",
            "Circles & Tangents",
            "Conic Sections (Ellipse, Parabola, Hyperbola)",
            "Plane & Solid Geometry",
            "Pictorial Drawing (Isometric, Oblique)",
            "Orthographic Projection",
            "Dimensioning & Measurement",
            "Sectional Views & Hatching",
            "Freehand Sketching & Visualization"
        ],
        "English": [
            "Prepositions", "Lexis & Structure", "Grammar", "Concord / Subject-Verb Agreement",
            "Articles: A, An, The", "Determiners", "Tenses", "Verb Forms", "Sentence Structure",
            "Active and Passive Voice", "Direct and Reported Speech", "Question Tags",
            "Word Order & Arrangement", "Punctuation", "Spelling", "Synonyms", "Antonyms",
            "Lexis", "Confusable Words", "Homophones", "Idioms", "Figures of Speech",
            "Prefixes and Suffixes", "Contractions", "Correct and Incorrect Usage",
            "Essay and Letter Writing", "Comprehension", "Summary Writing"
        ],
        "SES": [
            "What is SES?", "Importance of Studying SES", "Importance of Studying History",
            "Sources of History", "Periods and Terms Used in History",
            "Trans-Saharan Trade: Causes and Organisation", "Routes, Centres and Commodities",
            "Effects of Trans-Saharan Trade", "Ghana Empire", "Mali Empire and Mansa Musa",
            "Songhai Empire and Askia Muhammad", "Kaabu Kingdom (1537–1867)", "Fulladu Kingdom",
            "Jollof Kingdom", "Coming and Spread of Islam", "Coming and Effects of Christianity",
            "Mandinko and Fula", "Wollof and Jola", "Sarahuleh, Serer, Aku and Minor Groups",
            "Mandinko, Wollof and Fula Politics", "Jola, Serer and Stateless Groups",
            "Social Hierarchy, Kinship and Work Groups", "Acculturation, Toleration and Joking Relations",
            "Language, Dialect and Official Language", "Taboo, Totem, Superstition and Libation",
            "Traditional Religion and Sacred Places", "Culture, Ceremonies, Proverbs and Masquerades",
            "Types of Families", "Marriage, Dowry and Divorce",
            "Traditional and Modern Economy, Tax and Budget", "Vegetable Gardening and Rice Cultivation",
            "Livestock, Cotton and Fishing", "Industry, Trade and Banking", "Population, Census and Migration",
            "Health, Teenage Pregnancy and Drug Abuse", "Tourism in The Gambia", "Weather, Climate and Environment"
        ],
        "Maths": [], "Science": []
    };
    const order = topicOrder[subject] || [];
    const subjectStats = Storage.topicStatsForSubject(user.topicStats, subject);
    const examDone = new Set(Storage.examPrepDone(subject));
    container.innerHTML = `<h6>${Storage.escapeHTML(subject)} Syllabus Map</h6><div class="map-line"><div class="map-fill" id="mapFill" style="width:0%"></div></div>`;
    if (!order.length) {
        container.innerHTML += `<p class="empty-state">No syllabus map available for ${Storage.escapeHTML(subject)} yet.</p>`;
        return;
    }
    let done = 0, currentShown = false;
    order.forEach((topic, i) => {
        const stat = subjectStats[topic] || { correct: 0, total: 0 };
        const pct = Math.round((Number(stat.correct || 0) / Math.max(1, Number(stat.total || 0))) * 100);
        const isDone = examDone.has(topic) || (pct >= 80 && stat.total >= 3);
        if (isDone) done++;
        const node = document.createElement("div");
        node.className = `map-node ${isDone ? "done" : (currentShown ? "locked" : "current")}`;
        if (!isDone && !currentShown) currentShown = true;
        const num = document.createElement("div");
        num.className = "map-dot";
        num.textContent = i + 1;
        if (isDone) num.innerHTML = "✔";
        const label = document.createElement("span");
        label.className = "map-label";
        label.textContent = topic;
        const pctSpan = document.createElement("span");
        pctSpan.className = "map-pct";
        pctSpan.textContent = pct + "%";
        node.appendChild(num);
        node.appendChild(label);
        node.appendChild(pctSpan);
        if (isDone) {
            const lock = document.createElement("span");
            lock.className = "map-lock-icon";
            lock.textContent = "🔓";
            node.appendChild(lock);
        } else if (!currentShown) {
            const lock = document.createElement("span");
            lock.className = "map-lock-icon";
            lock.textContent = "🔒";
            node.appendChild(lock);
        }
        container.appendChild(node);
    });
    const overall = Math.round((done / order.length) * 100);
    document.getElementById("mapFill").style.width = overall + "%";
    container.insertAdjacentHTML("beforeend", `<div class="map-node" style="margin-top:4px;justify-content:space-between;"><span class="map-label">Overall Progress</span><span class="map-pct fw-bold">${overall}%</span></div>`);
}

function renderTopicRadar(user) {
    const subject = localStorage.getItem("tm_selectedSubject") || "Technical Drawing";
    const subjectStats = Storage.topicStatsForSubject(user.topicStats, subject);
    const summary = Storage.topicSummary(user.topicStats, subject);
    document.getElementById("strongestTopic").textContent = summary.strongest;
    document.getElementById("focusTopic").textContent = summary.focus;
    const bars = document.getElementById("topicBars");
    bars.innerHTML = `<small class="text-muted d-block mb-2">Showing ${Storage.escapeHTML(subject)} only</small>`;
    Object.entries(subjectStats || {}).forEach(([topic, stat]) => {
        const percent = Math.round((Number(stat.correct || 0) / Math.max(1, Number(stat.total || 0))) * 100);
        const row = document.createElement("div");
        row.className = "topic-row";
        row.innerHTML = `<div class="d-flex justify-content-between"><small>${Storage.escapeHTML(topic)}</small><small>${percent}%</small></div><div class="progress mini-progress"><div class="progress-bar" style="width:${percent}%"></div></div>`;
        bars.appendChild(row);
    });
    if (!Object.keys(subjectStats || {}).length) bars.innerHTML += `<span class="empty-state">No ${Storage.escapeHTML(subject)} progress yet. Take a ${Storage.escapeHTML(subject)} quiz.</span>`;
}

async function loadDashboardHall() {
    const list = document.getElementById("dashboardHall");
    list.innerHTML = `<li class="list-group-item">Loading...</li>`;
    try {
        const data = await API.leaderboard();
        renderDashboardHall(data.users || []);
    } catch (_) {
        const users = Storage.getUsers().sort((a, b) => b.bestScore - a.bestScore).slice(0, 10);
        renderDashboardHall(users);
    }
}

function renderDashboardHall(users) {
    const list = document.getElementById("dashboardHall");
    list.innerHTML = "";
    if (!users.length) {
        list.innerHTML = `<li class="list-group-item">No legends yet</li>`;
        return;
    }
    users.slice(0, 10).forEach((user, index) => {
        const normalized = Storage.normalizeUser(user);
        const li = document.createElement("li");
        li.className = `list-group-item hall-item ${index < 3 ? "top-three" : ""}`;
        const identity = document.createElement("span");
        identity.className = "hall-identity";
        const bubble = document.createElement("span");
        bubble.className = "hall-avatar";
        Storage.renderIdentity(bubble, normalized);
        const name = document.createElement("span");
        const esc = v => Storage.escapeHTML(v);
        name.innerHTML = `<strong>${index + 1}. ${esc(normalized.profile?.nickname || normalized.name)}</strong><small>${esc(normalized.class || "")}</small>`;
        identity.appendChild(bubble);
        identity.appendChild(name);
        const score = document.createElement("strong");
        score.textContent = `${normalized.bestScore || 0}%`;
        li.appendChild(identity);
        li.appendChild(score);
        list.appendChild(li);
    });
}

function applyTheme(accent = "blue") { document.body.dataset.accent = accent; }
function logout() { Storage.clearSession(); window.location.href = "index.html"; }

async function loadLiveEventsAndAssignments(user) {
    const subject = localStorage.getItem("tm_selectedSubject") || "Technical Drawing";
    const eventsBox = document.getElementById("liveEvents");
    const assignmentsBox = document.getElementById("assignmentStack");
    try {
        const data = await API.events(subject);
        const events = data.events || [];
        const esc = v => Storage.escapeHTML(v);
        eventsBox.innerHTML = events.length ? events.map(e => `<div class="event-card ${esc(e.type)}"><strong>${esc(e.title)}</strong><p>${esc(e.description || "")}</p><small>${esc(e.subject)} ${esc(String(e.type || "").replace("_", " "))}</small></div>`).join("") : `<span class="empty-state">No live event for this subject.</span>`;
    } catch (_) { eventsBox.innerHTML = `<span class="empty-state">No live event for this subject.</span>`; }
    try {
        const data = await API.assignments(subject);
        const assignments = data.assignments || [];
        const esc = v => Storage.escapeHTML(v);
        assignmentsBox.innerHTML = assignments.length ? assignments.map(a => `<form class="assignment-card" data-id="${esc(a.id)}"><strong>${esc(a.title)}</strong><p>${esc(a.instructions || "")}</p><textarea class="form-control mt-2" rows="3" placeholder="Write your answer here"></textarea><button class="glass-btn nav-action mt-2" type="submit">Submit Assignment</button><small class="assignment-msg d-block mt-2"></small></form>`).join("") : `<span class="empty-state">No assignment yet.</span>`;
        assignmentsBox.querySelectorAll("form.assignment-card").forEach(form => form.addEventListener("submit", async ev => {
            ev.preventDefault();
            const answer = form.querySelector("textarea").value.trim();
            const msg = form.querySelector(".assignment-msg");
            if (!answer) { msg.textContent = "Write your answer first."; return; }
            msg.textContent = "Submitting...";
            try { await API.submitAssignment(form.dataset.id, answer); msg.textContent = "Submitted. Your teacher/admin will receive it."; form.querySelector("button").disabled = true; }
            catch (_) { msg.textContent = "Could not submit online. Try again when cloud is active."; }
        }));
    } catch (_) { assignmentsBox.innerHTML = `<span class="empty-state">No assignment yet.</span>`; }
}
