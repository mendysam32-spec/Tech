/* =============================================================
   TECH MONSTER — WELCOME TOUR, TIPS STRIP & HELP HOOKS
   First-run walkthrough for new students, replayable from
   Settings → Help & Tips and from the Help Center.

   Works on the website, the Electron desktop app (file://) and
   the Android app (Capacitor www/) with no external libraries.
   ============================================================= */
(function () {
    "use strict";

    const TOUR_STATE_KEY = "tm_tourState";     // "active" while the tour is running
    const TOUR_RESUME_KEY = "tm_tourResume";   // "review" after the 5-question sample quiz
    const TIPS_DISMISS_KEY = "tm_tipsDismissed";

    const DAILY_TIPS = [
        {
            text: "Open <strong>Review</strong> after every quiz — the explanations are where the marks come from.",
            links: [{ href: "review.html", label: "Open Review" }]
        },
        {
            text: "Earn gold coins from Daily &amp; Weekly Challenges and spend them on Exam Prep, Double XP and premium themes.",
            links: [{ href: "challenges.html", label: "Open Challenges" }]
        },
        {
            text: "Change your accent colour, timer, quiz length and feedback style any time in Settings.",
            links: [{ href: "settings.html", label: "Open Settings" }]
        },
        {
            text: "Past Papers in the Library are untimed and come with full explanations in Review.",
            links: [{ href: "library.html?tab=papers", label: "Browse Past Papers" }]
        },
        {
            text: "Stuck on a topic? Read the notes in the Library first, then practise that topic with a quiz.",
            links: [{ href: "library.html", label: "Open Library" }]
        }
    ];

    let activeIndex = -1;
    let overlay = null;
    let spot = null;
    let card = null;
    let openedNavForStep = false;
    let listenersBound = false;

    function getUser() {
        try {
            return (typeof Storage !== "undefined" && Storage.getCurrentUser) ? Storage.getCurrentUser() : null;
        } catch (_) {
            return null;
        }
    }

    function profileOf(user) {
        return (user && user.profile) || {};
    }

    function isNewUser(user) {
        const p = profileOf(user);
        return p.tipsEnabled !== false && !p.tutorialDone && Number(user.totalQuizzes || 0) === 0;
    }

    function tipsEnabled() {
        const user = getUser();
        return Boolean(user) && profileOf(user).tipsEnabled !== false;
    }

    // Save a profile change locally right away, then push it to the cloud.
    async function syncProfile(patch) {
        const user = getUser();
        if (!user) return null;
        try {
            if (typeof Storage !== "undefined" && Storage.applyProfile) Storage.applyProfile(patch);
        } catch (_) {}
        try {
            const latest = getUser() || user;
            const merged = { ...(latest.profile || {}), ...patch };
            const data = await API.saveProfile(merged);
            if (data && data.user && Storage.adoptServerUser) Storage.adoptServerUser(data.user);
            return data;
        } catch (_) {
            return null;
        }
    }

    function setTips(enabled) {
        return syncProfile({ tipsEnabled: Boolean(enabled) });
    }

    function markTutorialDone() {
        const user = getUser();
        if (!user) return;
        if (profileOf(user).tutorialDone) return;
        syncProfile({ tutorialDone: true });
    }

    /* =========================================================
       TOUR STEPS
       ========================================================= */
    const STEPS = [
        {
            id: "welcome",
            icon: "👋",
            title: "Welcome to Tech Monster!",
            html: () => {
                const user = getUser();
                const name = (user && (profileOf(user).nickname || user.name)) || "there";
                return `Hi <strong>${escapeHtml(name)}</strong>! Let's take a quick 1-minute tour so you know exactly how to earn XP, practise with quizzes and learn from every answer.`;
            },
            target: null,
            actions: [
                { label: "Skip tour", style: "subtle", action: () => finishTour() },
                { label: "Start tour →", style: "primary", action: () => beginTour() }
            ]
        },
        {
            id: "dashboard",
            icon: "🏠",
            title: "Your home base",
            html: "This top panel shows your <strong>level</strong>, <strong>XP bar</strong>, <strong>daily streak</strong> and today's mission. It updates automatically every time you finish a quiz.",
            target: ".hero-panel",
            actions: "nav"
        },
        {
            id: "start-quiz",
            icon: "✏️",
            title: "Pick a subject & start a quiz",
            html: "Choose your subject in the dropdown, then tap <strong>Start Quiz</strong>. You can change quiz length, timer and feedback style in Settings.",
            target: "#startQuizLink",
            actions: "nav"
        },
        {
            id: "nav",
            icon: "🧭",
            title: "Your navigation menu",
            html: "Use the menu to jump between <strong>Dashboard</strong>, <strong>Challenges</strong>, <strong>Library</strong>, <strong>Past Papers</strong>, <strong>Start Quiz</strong>, <strong>Review</strong>, <strong>Settings</strong>, <strong>Help Center</strong> and <strong>Results</strong>.",
            target: () => document.getElementById("tmSidebar"),
            beforeShow: () => {
                // On phones the menu lives in a drawer — open it so the learner sees it.
                if (window.innerWidth < 992 && window.__tmNav && !document.body.classList.contains("tm-sidebar-open")) {
                    window.__tmNav.open();
                    openedNavForStep = true;
                }
            },
            afterHide: () => {
                if (openedNavForStep && window.__tmNav && window.innerWidth < 992) window.__tmNav.close();
                openedNavForStep = false;
            },
            actions: "nav"
        },
        {
            id: "challenges",
            icon: "🎯",
            title: "Daily challenges & coins",
            html: "Complete daily and weekly challenges to earn <strong>gold coins</strong> and keep your streak alive.",
            target: "#dashboardChallenges",
            actions: "nav"
        },
        {
            id: "coins",
            icon: "🪙",
            title: "Spend coins on perks",
            html: "Use your coins on <strong>Exam Prep</strong>, <strong>Double XP</strong>, <strong>Streak Shield</strong> and premium themes. Exam Prep is always free for Technical Drawing.",
            target: "#featureUnlocks",
            actions: "nav"
        },
        {
            id: "themes",
            icon: "🎨",
            title: "Make Tech Monster yours",
            html: "Tap an accent colour below to try it instantly. More themes unlock as you earn XP, level up and complete challenges.",
            target: null,
            mount: mountThemeStep,
            actions: "nav"
        },
        {
            id: "quiz",
            icon: "🎓",
            title: "Try a 5-question sample quiz",
            html: `Let's put it into practice. This short practice round shows you how quizzes work:
                <ul class="tm-tour-list">
                    <li><strong>Instant feedback</strong> as you answer each question</li>
                    <li><strong>Untimed</strong> and stress-free</li>
                    <li><strong>Full explanations</strong> in Review afterwards</li>
                </ul>
                It won't change your XP, coins or streak.`,
            target: null,
            actions: [
                { label: "Skip practice", style: "ghost", action: () => { clearResume(); goTo(stepIndex("review")); } },
                { label: "Try the sample quiz →", style: "primary", action: startSampleQuiz }
            ]
        },
        {
            id: "review",
            icon: "🔍",
            title: "Review makes it stick",
            html: "After every quiz, open <strong>Review</strong> to see the correct answer, your answer and a clear explanation for each question.",
            target: () => document.querySelector('#tmSidebar [data-nav="review"]'),
            actions: "nav"
        },
        {
            id: "review-done",
            icon: "🎉",
            title: "That's how Review works!",
            html: "Every quiz you take has a <strong>Review</strong> page like that one — the correct answer, your answer and a full explanation for every question. Open it any time from the menu.",
            target: () => document.querySelector('#tmSidebar [data-nav="review"]'),
            actions: "nav"
        },
        {
            id: "done",
            icon: "🚀",
            title: "You're ready!",
            html: "You now know the basics: pick a subject, take a quiz, check Review and track your XP. Replay this tour or switch tips on/off any time in <strong>Settings → Help &amp; Tips</strong>.",
            target: null,
            actions: [
                { label: "Back to dashboard", style: "ghost", action: () => finishTour() },
                { label: "Take my first quiz →", style: "primary", action: () => finishTour({ goToQuiz: true }) }
            ]
        }
    ];

    function stepIndex(id) {
        return STEPS.findIndex(step => step.id === id);
    }

    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    /* =========================================================
       OVERLAY BUILD & NAVIGATION
       ========================================================= */
    function ensureOverlay() {
        if (overlay) return overlay;
        overlay = document.createElement("div");
        overlay.id = "tmTourOverlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-labelledby", "tmTourTitle");
        overlay.innerHTML = `
            <div class="tm-tour-backdrop"></div>
            <div class="tm-tour-spot" aria-hidden="true"></div>
            <div class="tm-tour-card" role="document"></div>
        `;
        document.body.appendChild(overlay);
        spot = overlay.querySelector(".tm-tour-spot");
        card = overlay.querySelector(".tm-tour-card");
        return overlay;
    }

    function bindGlobalListeners() {
        if (listenersBound) return;
        listenersBound = true;
        window.addEventListener("resize", () => { if (activeIndex >= 0) requestAnimationFrame(reposition); });
        window.addEventListener("scroll", () => { if (activeIndex >= 0) requestAnimationFrame(reposition); }, true);
        document.addEventListener("keydown", (event) => {
            if (activeIndex < 0) return;
            if (event.key === "Escape") {
                event.preventDefault();
                finishTour();
            } else if (event.key === "ArrowRight") {
                const step = STEPS[activeIndex];
                if (step && step.actions === "nav" && activeIndex < STEPS.length - 1) goTo(activeIndex + 1);
            } else if (event.key === "ArrowLeft") {
                if (activeIndex > 0) goTo(activeIndex - 1);
            }
        });
    }

    function resolveTarget(step) {
        if (!step.target) return null;
        try {
            if (typeof step.target === "function") return step.target();
            return document.querySelector(step.target);
        } catch (_) {
            return null;
        }
    }

    function goTo(index) {
        if (index < 0 || index >= STEPS.length) return;
        const previous = STEPS[activeIndex];
        if (previous && typeof previous.afterHide === "function") {
            try { previous.afterHide(); } catch (_) {}
        }
        activeIndex = index;
        const step = STEPS[index];
        ensureOverlay();
        bindGlobalListeners();

        overlay.classList.add("tm-show");
        try { overlay.querySelector(".tm-tour-backdrop").style.pointerEvents = "auto"; } catch (_) {}

        if (typeof step.beforeShow === "function") {
            try { step.beforeShow(); } catch (_) {}
        }

        renderCard(step, index);
        // Position immediately, then refine on the next frames (after the
        // sidebar drawer opens, fonts settle or smooth scrolling finishes).
        reposition();
        requestAnimationFrame(() => {
            if (activeIndex === index) reposition();
            requestAnimationFrame(() => {
                if (activeIndex === index) reposition();
            });
        });
    }

    function renderCard(step, index) {
        const target = resolveTarget(step);
        const isCenter = !target || target.getClientRects().length === 0;
        card.classList.toggle("tm-tour-center", isCenter);
        overlay.classList.toggle("tm-tour-dim", isCenter);
        if (isCenter) spot.style.display = "none";

        const body = typeof step.html === "function" ? step.html() : (step.html || "");
        const total = STEPS.length;

        let actionsHtml = "";
        if (step.actions === "nav") {
            actionsHtml = `
                <div class="tm-tour-actions">
                    ${index > 0 ? `<button type="button" class="tm-tour-btn ghost" data-tour-action="back">← Back</button>` : ""}
                    <span class="tm-tour-spacer"></span>
                    ${index < total - 1
                        ? `<button type="button" class="tm-tour-btn" data-tour-action="next">Next →</button>`
                        : `<button type="button" class="tm-tour-btn" data-tour-action="finish">Finish</button>`}
                </div>`;
        } else {
            const actions = Array.isArray(step.actions) ? step.actions : [];
            actionsHtml = `<div class="tm-tour-actions">${actions.map((a, i) =>
                `<button type="button" class="tm-tour-btn ${a.style === "primary" ? "" : (a.style === "ghost" ? "ghost" : "subtle")}" data-tour-action="${i}">${a.label}</button>`
            ).join("")}</div>`;
        }

        const dots = `<div class="tm-tour-dots" aria-hidden="true">${STEPS.map((_, i) =>
            `<span class="tm-tour-dot ${i === index ? "active" : ""}"></span>`).join("")}</div>`;

        card.innerHTML = `
            <div class="tm-tour-top">
                <span class="tm-tour-step-label">Step ${index + 1} of ${total}</span>
                <button type="button" class="tm-tour-close" aria-label="Close tour" title="Close tour">✕</button>
            </div>
            ${step.icon ? `<div class="tm-tour-icon" aria-hidden="true">${step.icon}</div>` : ""}
            <h3 class="tm-tour-title" id="tmTourTitle">${step.title}</h3>
            <div class="tm-tour-text">${body}</div>
            ${step.mount ? `<div class="tm-tour-extra"></div>` : ""}
            ${actionsHtml}
            ${dots}
        `;

        card.querySelector(".tm-tour-close").addEventListener("click", () => finishTour());

        if (step.actions === "nav") {
            const back = card.querySelector('[data-tour-action="back"]');
            if (back) back.addEventListener("click", () => goTo(index - 1));
            const next = card.querySelector('[data-tour-action="next"]');
            if (next) next.addEventListener("click", () => {
                // "review" (when the sample quiz was skipped) and "review-done"
                // (after the sample quiz) both lead to the final "You're ready!" step.
                if (step.id === "review") { goTo(stepIndex("done")); return; }
                goTo(index + 1);
            });
            const finish = card.querySelector('[data-tour-action="finish"]');
            if (finish) finish.addEventListener("click", () => finishTour());
        } else {
            const actions = Array.isArray(step.actions) ? step.actions : [];
            card.querySelectorAll("[data-tour-action]").forEach(btn => {
                const i = Number(btn.getAttribute("data-tour-action"));
                const action = actions[i];
                if (!action) return;
                btn.addEventListener("click", () => { try { action.action(); } catch (_) {} });
            });
        }

        if (typeof step.mount === "function") {
            try { step.mount(card.querySelector(".tm-tour-extra"), step, index); } catch (_) {}
        }

        // Keep keyboard users inside the tour.
        const focusTarget = card.querySelector('[data-tour-action="next"], .tm-tour-btn:not(.ghost):not(.subtle), .tm-tour-close');
        if (focusTarget) setTimeout(() => { try { focusTarget.focus({ preventScroll: true }); } catch (_) {} }, 30);
    }

    function mountThemeStep(container) {
        if (!container) return;
        const user = getUser();
        const current = profileOf(user).accent || "blue";
        const themes = (typeof TM_THEMES !== "undefined" && Storage.unlockedThemes)
            ? Storage.unlockedThemes(user)
            : [{ id: "blue", name: "Blue Focus" }];

        container.innerHTML = `
            <div class="tm-tour-themes" role="group" aria-label="Theme accent colours">
                ${themes.map(theme => `
                    <button type="button" class="accent-swatch tm-tour-theme ${escapeHtml(theme.id)} ${theme.id === current ? "selected" : ""}"
                        data-theme="${escapeHtml(theme.id)}" title="${escapeHtml(theme.name)}" aria-label="${escapeHtml(theme.name)}"
                        aria-pressed="${theme.id === current ? "true" : "false"}"></button>
                `).join("")}
            </div>
            <p class="tm-tour-theme-name" data-theme-name>Current accent: <strong>${escapeHtml((themes.find(t => t.id === current) || themes[0]).name)}</strong></p>
        `;

        container.querySelectorAll("[data-theme]").forEach(btn => {
            btn.addEventListener("click", () => {
                const id = btn.getAttribute("data-theme");
                const theme = themes.find(t => t.id === id);
                document.body.dataset.accent = id;
                container.querySelectorAll("[data-theme]").forEach(b => {
                    const on = b === btn;
                    b.classList.toggle("selected", on);
                    b.setAttribute("aria-pressed", on ? "true" : "false");
                });
                const nameEl = container.querySelector("[data-theme-name]");
                if (nameEl) nameEl.innerHTML = `Current accent: <strong>${escapeHtml(theme ? theme.name : id)}</strong>`;
                syncProfile({ accent: id });
            });
        });
    }

    function reposition() {
        if (activeIndex < 0 || !overlay || !card) return;
        const step = STEPS[activeIndex];
        const target = resolveTarget(step);

        if (!target || target.getClientRects().length === 0) {
            card.classList.add("tm-tour-center");
            overlay.classList.add("tm-tour-dim");
            spot.style.display = "none";
            return;
        }

        const isFixed = (() => {
            try {
                if (target.closest("#tmSidebar")) return true;
                const pos = window.getComputedStyle(target).position;
                return pos === "fixed";
            } catch (_) { return false; }
        })();

        if (!isFixed) {
            const rectBefore = target.getBoundingClientRect();
            if (rectBefore.top < 8 || rectBefore.bottom > window.innerHeight - 8) {
                try { target.scrollIntoView({ block: "center", inline: "nearest" }); } catch (_) {}
            }
        }

        const rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
            card.classList.add("tm-tour-center");
            overlay.classList.add("tm-tour-dim");
            spot.style.display = "none";
            return;
        }

        overlay.classList.remove("tm-tour-dim");
        card.classList.remove("tm-tour-center");

        const pad = 6;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const sLeft = Math.max(4, rect.left - pad);
        const sTop = Math.max(4, rect.top - pad);
        const sWidth = Math.min(vw - 8, rect.width + pad * 2);
        const sHeight = Math.min(vh - 8, rect.height + pad * 2);

        spot.style.display = "block";
        spot.style.left = sLeft + "px";
        spot.style.top = sTop + "px";
        spot.style.width = sWidth + "px";
        spot.style.height = sHeight + "px";

        // Card placement: prefer below, then above, then beside, then centred.
        const gap = 16;
        const cw = card.offsetWidth;
        const ch = card.offsetHeight;
        const margin = 10;
        let left;
        let top;
        let placed = false;

        if (rect.bottom + gap + ch <= vh - margin) {
            top = rect.bottom + gap;
            left = rect.left + rect.width / 2 - cw / 2;
            placed = true;
        } else if (rect.top - gap - ch >= margin) {
            top = rect.top - gap - ch;
            left = rect.left + rect.width / 2 - cw / 2;
            placed = true;
        }
        if (!placed) {
            if (rect.right + gap + cw <= vw - margin) {
                left = rect.right + gap;
                top = rect.top + rect.height / 2 - ch / 2;
            } else if (rect.left - gap - cw >= margin) {
                left = rect.left - gap - cw;
                top = rect.top + rect.height / 2 - ch / 2;
            } else {
                // Not enough room around a big target (for example the sidebar on a phone):
                // anchor the card to the bottom of the screen.
                left = vw / 2 - cw / 2;
                top = vh - ch - margin;
            }
        }

        left = Math.max(margin, Math.min(vw - cw - margin, left));
        top = Math.max(margin, Math.min(vh - ch - margin, top));
        card.style.left = left + "px";
        card.style.top = top + "px";
    }

    /* =========================================================
       START / FINISH FLOWS
       ========================================================= */
    function clearResume() {
        try { localStorage.removeItem(TOUR_RESUME_KEY); } catch (_) {}
    }

    function beginTour() {
        try { localStorage.setItem(TOUR_STATE_KEY, "active"); } catch (_) {}
        clearResume();
        // Once the learner has started the tour we never auto-prompt them again;
        // the tour can always be replayed from Settings or the Help Center.
        markTutorialDone();
        goTo(1);
    }

    function startSampleQuiz() {
        try {
            localStorage.setItem(TOUR_STATE_KEY, "active");
            localStorage.setItem(TOUR_RESUME_KEY, "review");
        } catch (_) {}
        markTutorialDone();
        window.location.href = "quiz.html?mode=tutorial";
    }

    function finishTour(options = {}) {
        const previous = STEPS[activeIndex];
        if (previous && typeof previous.afterHide === "function") {
            try { previous.afterHide(); } catch (_) {}
        }
        activeIndex = -1;
        openedNavForStep = false;
        if (overlay) overlay.classList.remove("tm-show");
        try {
            localStorage.removeItem(TOUR_STATE_KEY);
            localStorage.removeItem(TOUR_RESUME_KEY);
        } catch (_) {}
        markTutorialDone();
        refreshTipsStrip();
        if (options.goToQuiz) window.location.href = "quiz.html";
    }

    // Start or resume the tour on the dashboard.
    function startTour(options = {}) {
        const user = getUser();
        if (!user) return;
        if (document.body.dataset.noNav === undefined && !document.querySelector(".hero-panel")) {
            // Not on the dashboard — send the learner there first.
            window.location.href = options.resume ? "dashboard.html?tour=resume" : "dashboard.html?tour=1";
            return;
        }
        const startAt = options.startAt != null ? options.startAt : 0;
        try { localStorage.setItem(TOUR_STATE_KEY, "active"); } catch (_) {}
        goTo(startAt);
    }

    function resumeTour() {
        const idx = stepIndex("review-done");
        goTo(idx >= 0 ? idx : 0);
    }

    function replayTour() {
        if (!getUser()) {
            window.location.href = "index.html";
            return;
        }
        window.location.href = "dashboard.html?tour=1";
    }

    /* =========================================================
       DASHBOARD TIPS STRIP
       ========================================================= */
    function tipForToday() {
        const user = getUser();
        if (user && !profileOf(user).tutorialDone) {
            return {
                label: "New here?",
                html: "Take the 1-minute welcome tour to see how quizzes, Review and themes work.",
                links: [],
                showTourButton: true
            };
        }
        const day = Math.floor(Date.now() / 86400000);
        const tip = DAILY_TIPS[((day % DAILY_TIPS.length) + DAILY_TIPS.length) % DAILY_TIPS.length];
        return { label: "Tip of the day", html: tip.text, links: tip.links || [] };
    }

    function refreshTipsStrip() {
        const container = document.querySelector(".container.mt-4");
        if (!container || !document.querySelector(".hero-panel")) return;
        const existing = document.getElementById("tmTipsStrip");
        let dismissed = false;
        try { dismissed = sessionStorage.getItem(TIPS_DISMISS_KEY) === "1"; } catch (_) {}
        if (!tipsEnabled() || dismissed) {
            if (existing) existing.remove();
            return;
        }
        const tip = tipForToday();
        const strip = existing || document.createElement("div");
        strip.id = "tmTipsStrip";
        strip.className = "tm-tips-strip";
        strip.setAttribute("role", "note");
        strip.innerHTML = `
            <span class="tm-tips-icon" aria-hidden="true">💡</span>
            <div class="tm-tips-body">
                <span class="tm-tips-label">${escapeHtml(tip.label)}</span>
                <span>${tip.html}</span>
                <div class="tm-tips-actions">
                    ${tip.showTourButton ? `<a href="dashboard.html?tour=1" data-tm-tour-start>Start the tour →</a>` : ""}
                    ${(tip.links || []).map(l => `<a href="${escapeHtml(l.href)}" class="tm-nav-keep">${escapeHtml(l.label)} →</a>`).join("")}
                    <a href="help.html" class="tm-nav-keep">Help Center</a>
                </div>
            </div>
            <button type="button" class="tm-tips-dismiss" aria-label="Dismiss tip" title="Dismiss for now">✕</button>
        `;
        strip.querySelector(".tm-tips-dismiss").addEventListener("click", () => {
            try { sessionStorage.setItem(TIPS_DISMISS_KEY, "1"); } catch (_) {}
            strip.remove();
        });
        const tourLink = strip.querySelector("[data-tm-tour-start]");
        if (tourLink) {
            tourLink.addEventListener("click", (event) => {
                if (document.querySelector(".hero-panel")) {
                    event.preventDefault();
                    startTour({ startAt: 0 });
                }
            });
        }
        if (!existing) container.prepend(strip);
    }

    /* =========================================================
       AUTO-START ON DASHBOARD
       ========================================================= */
    function autoStart() {
        const user = getUser();
        if (!user) return;
        const params = new URLSearchParams(window.location.search);
        const wantsReplay = params.get("tour") === "1";
        const wantsResume = params.get("tour") === "resume";

        // Strip the ?tour= flag so a page refresh doesn't replay unexpectedly.
        if (wantsReplay || wantsResume) {
            try {
                window.history.replaceState({}, document.title, window.location.pathname);
            } catch (_) {}
        }

        refreshTipsStrip();

        if (wantsResume) {
            clearResume();
            setTimeout(resumeTour, 350);
            return;
        }
        if (wantsReplay) {
            clearResume();
            setTimeout(() => startTour({ startAt: 0 }), 350);
            return;
        }

        // A sample-quiz attempt in progress returns here via "Continue the tour".
        let resume = "";
        try { resume = localStorage.getItem(TOUR_RESUME_KEY) || ""; } catch (_) {}
        if (resume === "review" && localStorage.getItem(TOUR_STATE_KEY) === "active") {
            clearResume();
            setTimeout(resumeTour, 350);
            return;
        }

        if (isNewUser(user)) {
            // Wait briefly so the dashboard finishes its first paint.
            setTimeout(() => {
                if (activeIndex < 0 && isNewUser(getUser())) startTour({ startAt: 0 });
            }, 650);
        } else {
            try { localStorage.removeItem(TOUR_STATE_KEY); } catch (_) {}
        }
    }

    /* =========================================================
       SETTINGS / HELP PAGE HOOKS & PUBLIC API
       ========================================================= */
    function bindReplayButtons() {
        document.querySelectorAll("#replayTourBtn, [data-tm-tour-replay]").forEach(btn => {
            if (btn.dataset.tmTourBound === "1") return;
            btn.dataset.tmTourBound = "1";
            btn.addEventListener("click", (event) => {
                event.preventDefault();
                replayTour();
            });
        });
        document.querySelectorAll("[data-tm-tour-start]").forEach(link => {
            if (link.dataset.tmTourBound === "1") return;
            link.dataset.tmTourBound = "1";
            link.addEventListener("click", (event) => {
                event.preventDefault();
                if (!getUser()) { window.location.href = "index.html"; return; }
                if (document.querySelector(".hero-panel")) startTour({ startAt: 0 });
                else window.location.href = "dashboard.html?tour=1";
            });
        });
    }

    window.TMOnboarding = {
        isNewUser,
        tipsEnabled,
        setTips,
        startTour,
        resumeTour,
        replayTour,
        finishTour,
        markTutorialDone,
        refreshTipsStrip,
        syncProfile
    };

    function init() {
        bindReplayButtons();
        if (document.querySelector(".hero-panel") && getUser()) autoStart();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
