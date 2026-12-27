/* =====================================================
   TECH MONSTER API
   Works in browser (Cloudflare Functions), Electron and
   the Capacitor Android app (offline-first via localStorage
   + bundled data files, cloud when connected).
   Staff credentials stay on the server, never in browser JS.
   ===================================================== */
const TM_NATIVE_APP = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
const TM_CLOUD_BASE = (window.TM_CONFIG && window.TM_CONFIG.cloudBase)
    ? String(window.TM_CONFIG.cloudBase).replace(/\/+$/, "")
    : "";
const TM_CLOUD_API = TM_NATIVE_APP && TM_CLOUD_BASE ? `${TM_CLOUD_BASE}/api` : "";

const API = {
    base: TM_CLOUD_API || "/api",
    remoteBase: TM_CLOUD_API,
    isElectron: !!window.electronAPI,
    isNative: TM_NATIVE_APP,

    // Map subject keys to window globals exposed by data/*.js
    NOTES_GLOBALS: {
        english: "englishNotes",
        maths: "mathsNotes",
        science: "scienceNotes",
        "technical drawing": "technicalDrawingNotes",
        foundationscience: "foundationScienceNotes",
        ses: "sesFullNotes",
    },

    async request(path, options = {}) {
        const method = (options.method || "GET").toUpperCase();
        const token = localStorage.getItem("tm_sessionToken");
        const staffToken = localStorage.getItem("tm_staffToken");
        const headers = {
            "Content-Type": "application/json",
            ...(options.headers || {})
        };

        if (options.staff && staffToken) headers.Authorization = `Bearer ${staffToken}`;
        else if (token) headers.Authorization = `Bearer ${token}`;

        const cleanOptions = { ...options };
        delete cleanOptions.staff;

        const isWrite = method === "POST" || method === "PUT" || method === "DELETE";
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;

        const parseBody = () => {
            if (!cleanOptions.body) return null;
            try { return JSON.parse(cleanOptions.body); } catch (_) { return null; }
        };

        // --- Electron, and Android offline, use local data directly ---
        if ((this.isElectron || (this.isNative && offline)) && !method.startsWith("OPTIONS")) {
            const localResult = this.handleLocal(path, method, parseBody());
            if (localResult !== null) {
                if (isWrite && navigator.onLine === false && window.Sync) {
                    try {
                        window.Sync.enqueue({
                            path,
                            method,
                            body: cleanOptions.body,
                            headers: { "Content-Type": "application/json", ...(options.headers || {}) }
                        });
                    } catch (_) {}
                } else if (isWrite && this.remoteBase && navigator.onLine) {
                    this.remoteRequest(path, cleanOptions).catch(() => {});
                }
                return localResult;
            }
            // Fall through to network for reads not handled locally
        }

        // --- Network path (browser or Electron with remote) ---
        const fetchUrl = this.remoteBase ? this.remoteBase + path : this.base + path;
        let status = 0;
        try {
            const response = await fetch(fetchUrl, { ...cleanOptions, headers });
            status = response.status;
            let data = {};
            try { data = await response.json(); } catch (_) {}
            if (!response.ok) {
                const error = new Error(data.error || "Request failed");
                error.status = response.status;
                throw error;
            }

            // Cache public GET responses for offline use. Never cache staff or
            // admin responses: they are user-specific and can leak between accounts.
            const isAdminPath = /^\/admin(\/|$)/.test(path) || /^\/api\/admin(\/|$)/.test(path);
            if (method === "GET" && response.ok && !isAdminPath && !options.staff) {
                try { localStorage.setItem("tm_api_" + path.replace(/\W/g, "_"), JSON.stringify(data)); } catch (_) {}
                const subject = this.extractSubject(path);
                if (path.startsWith("/questions") && Array.isArray(data.questions)) {
                    localStorage.setItem("tm_api_questions" + (subject ? "_" + subject : ""), JSON.stringify(data.questions));
                } else if (path.startsWith("/notes") && Array.isArray(data.notes)) {
                    localStorage.setItem("tm_api_notes" + (subject ? "_" + subject : ""), JSON.stringify(data.notes));
                } else if (path.startsWith("/events") && Array.isArray(data.events)) {
                    localStorage.setItem("tm_api_events" + (subject ? "_" + subject : ""), JSON.stringify(data.events));
                } else if (path.startsWith("/assignments") && Array.isArray(data.assignments)) {
                    localStorage.setItem("tm_api_assignments" + (subject ? "_" + subject : ""), JSON.stringify(data.assignments));
                }
            }
            return data;
        } catch (err) {
            const isNetworkError = err instanceof TypeError || /network|failed to fetch|Failed to fetch/i.test(String(err));
            const isServerError = status >= 500;
            if ((isNetworkError || isServerError) && isWrite) {
                try {
                    if (window.Sync) {
                        window.Sync.enqueue({
                            path,
                            method,
                            body: cleanOptions.body,
                            headers: { "Content-Type": "application/json", ...(options.headers || {}) }
                        });
                    }
                } catch (_) {}
            }
            // For Electron and the Android app, fall back to bundled/local data
            if (this.isElectron || this.isNative) {
                const localResult = this.handleLocal(path, method, parseBody());
                if (localResult !== null) return localResult;
            }
            if (!(err instanceof Error)) {
                const error = new Error(String(err || "Request failed"));
                error.status = status;
                throw error;
            }
            if (err.status === undefined) err.status = status;
            throw err;
        }
    },

    // Serve API-like data from localStorage cache or window globals (Electron offline)
    handleLocal(path, method, body) {
        const cleanPath = path.replace(/\?.*$/, "");

        // --- GET endpoints ---
        if (method === "GET") {
            if (cleanPath === "/config") {
                return typeof Storage !== "undefined" ? Storage.getAppConfig() : { appName: "Tech Monster", passingScore: 70 };
            }
            if (cleanPath === "/leaderboard") {
                // Match the cloud shape (and never expose local passwords or
                // extra profile fields to anything that renders this list).
                const users = (typeof Storage !== "undefined" ? Storage.getUsers() : [])
                    .filter(user => user && !user.staff)
                    .map(user => {
                        const normalized = typeof Storage !== "undefined" ? Storage.normalizeUser(user) : user;
                        return {
                            id: normalized.id,
                            name: normalized.name,
                            class: normalized.class,
                            xp: normalized.xp,
                            level: normalized.level,
                            bestScore: normalized.bestScore,
                            totalQuizzes: normalized.totalQuizzes,
                            avatar: normalized.avatar,
                            streak: normalized.streak,
                            allowedSubjects: normalized.allowedSubjects,
                            profile: {
                                nickname: normalized.profile?.nickname || "",
                                avatar: normalized.avatar,
                                accent: normalized.profile?.accent || "blue"
                            }
                        };
                    })
                    .sort((a, b) => (b.bestScore || 0) - (a.bestScore || 0))
                    .slice(0, 10);
                return { users };
            }
            if (cleanPath === "/subjects") {
                // The cloud endpoint returns [{ id, name }]. Keeping the same
                // shape locally matters because every caller reads `subject.name`.
                const names = new Set(["Technical Drawing", "English", "Maths", "Science", "SES"]);
                let allowed = null;
                if (typeof Storage !== "undefined") {
                    const user = Storage.getCurrentUser();
                    if (user?.allowedSubjects) user.allowedSubjects.forEach(s => names.add(s));
                    allowed = Storage.normalizeAllowedSubjects(user?.allowedSubjects);
                }
                let list = Array.from(names);
                if (Array.isArray(allowed) && allowed.length) {
                    const lower = allowed.map(s => String(s).toLowerCase());
                    list = list.filter(name => lower.includes(String(name).toLowerCase()));
                }
                const subjects = list.map(name => ({
                    id: String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
                    name
                }));
                return { subjects };
            }
            if (cleanPath === "/economy") {
                const user = typeof Storage !== "undefined" ? Storage.getCurrentUser() : null;
                return {
                    coins: Number(user?.coins || 0),
                    diamonds: Number(user?.diamonds || 0),
                    featureUnlocks: user?.featureUnlocks || {},
                    cosmetics: user?.cosmetics || { owned: [], frame: "", title: "" }
                };
            }
            if (cleanPath === "/groups") {
                if (typeof Storage !== "undefined" && Storage.getLocalGroupsState) {
                    const user = Storage.getCurrentUser();
                    return { user, ...Storage.getLocalGroupsState() };
                }
                return { groups: [], invites: [] };
            }
            if (cleanPath === "/live-events") {
                if (typeof Storage !== "undefined" && Storage.getLocalLiveEventsState) {
                    const user = Storage.getCurrentUser();
                    return { user, ...Storage.getLocalLiveEventsState() };
                }
                return { events: [] };
            }
            if (cleanPath === "/challenges") {
                if (typeof TMChallenges !== "undefined" && TMChallenges.localState) return TMChallenges.localState();
                return { error: "Challenges unavailable." };
            }
            if (cleanPath === "/questions") {
                const subject = this.extractSubject(path);
                return this.getQuestions(subject);
            }
            if (cleanPath === "/notes") {
                const subject = this.extractSubject(path);
                return this.getNotes(subject);
            }
            if (cleanPath === "/events") {
                const subject = this.extractSubject(path);
                return this.getLocalData("events", subject, []);
            }
            if (cleanPath === "/assignments") {
                const subject = this.extractSubject(path);
                return this.getLocalData("assignments", subject, []);
            }
        }

        // --- POST endpoints ---
        if (method === "POST") {
            if (cleanPath === "/login" || cleanPath === "/unified-login") {
                return this.localLogin(body);
            }
            if (cleanPath === "/score") {
                if (typeof Storage !== "undefined" && Storage.updateLocalStats) {
                    const user = Storage.updateLocalStats(body.score, body.topicResults, body.subject);
                    const reward = (typeof TMChallenges !== "undefined" && TMChallenges.getLastReward)
                        ? TMChallenges.getLastReward()
                        : null;
                    const contextResults = Storage.applyLocalQuizContext
                        ? Storage.applyLocalQuizContext(body)
                        : { groupResult: null, eventResult: null };
                    const refreshed = Storage.getCurrentUser() || user;
                    return {
                        success: true,
                        local: true,
                        user: refreshed,
                        xpGained: Number(reward?.xpGained ?? body.score ?? 0),
                        boosted: Boolean(reward?.boosted),
                        challengeProgress: Array.isArray(reward?.challenges) ? reward.challenges : [],
                        groupResult: contextResults.groupResult || null,
                        eventResult: contextResults.eventResult || null
                    };
                }
                return { success: true, local: true };
            }
            if (cleanPath === "/challenges") {
                if (body?.action !== "claim") return { error: "Unknown challenge action." };
                if (typeof TMChallenges === "undefined" || !TMChallenges.localClaim) return { error: "Challenges unavailable." };
                return TMChallenges.localClaim(body.challengeId);
            }
            if (cleanPath === "/profile") {
                if (typeof Storage !== "undefined" && Storage.applyProfile) {
                    const user = Storage.applyProfile(body.profile);
                    return { success: true, user };
                }
                return { success: true };
            }
            if (cleanPath === "/economy") {
                if (typeof Storage === "undefined") return { success: false, error: "Storage unavailable" };
                if (body?.action === "migrate") {
                    return { success: true, local: true, migrated: false, user: Storage.getCurrentUser() };
                }
                if (body?.action === "unlock") {
                    const result = Storage.unlockFeatureLocal(body.featureId, body.coins);
                    return result.success
                        ? { success: true, local: true, days: result.days, expiry: result.expiry, user: result.user }
                        : result;
                }
                if (body?.action === "buy_cosmetic") {
                    const result = Storage.buyCosmeticLocal(body.cosmeticId);
                    return result.success ? { ...result, local: true } : result;
                }
                if (body?.action === "equip_cosmetic") {
                    const result = Storage.equipCosmeticLocal(body.cosmeticId, body.slot);
                    return result.success ? { ...result, local: true } : result;
                }
                return { success: false, error: "Unknown economy action." };
            }
            if (cleanPath === "/groups") {
                if (typeof Storage === "undefined" || !Storage.localGroupAction) {
                    return { success: false, error: "Groups unavailable on this device." };
                }
                return Storage.localGroupAction(body || {});
            }
            if (cleanPath === "/live-events") {
                if (typeof Storage === "undefined" || !Storage.localLiveEventAction) {
                    return { success: false, error: "Live events unavailable on this device." };
                }
                return Storage.localLiveEventAction(body || {});
            }
            if (cleanPath === "/assignments") {
                // Save assignment submission locally
                const submissions = JSON.parse(localStorage.getItem("tm_assignments_submissions") || "[]");
                submissions.push({ ...body, at: Date.now() });
                localStorage.setItem("tm_assignments_submissions", JSON.stringify(submissions));
                return { success: true };
            }
        }

        return null; // not handled locally
    },

    extractSubject(path) {
        const m = path.match(/[?&]subject=([^&]+)/);
        return m ? decodeURIComponent(m[1]) : "";
    },

    getQuestions(subject) {
        const key = "tm_api_questions" + (subject ? "_" + subject : "");
        const cached = localStorage.getItem(key);
        if (cached) {
            try { return { questions: JSON.parse(cached) }; } catch (_) {}
        }

        const keyName = subject ? String(subject).trim().toLowerCase() : "technical drawing";
        const banks = {
            "technical drawing": typeof Questions !== "undefined" ? Questions : null,
            english: typeof EnglishQuestions !== "undefined" ? EnglishQuestions : null,
            maths: typeof MathsQuestions !== "undefined" ? MathsQuestions : null,
            science: typeof ScienceQuestions !== "undefined" ? ScienceQuestions : null,
            ses: typeof SESQuestions !== "undefined" ? SESQuestions : null
        };
        const bank = banks[keyName] || (typeof Questions !== "undefined" ? Questions : null);
        const questions = Array.isArray(bank) ? bank : [];
        return { questions };
    },

    getNotes(subject) {
        const key = "tm_api_notes" + (subject ? "_" + subject : "");
        const cached = localStorage.getItem(key);
        if (cached) {
            try { return { notes: JSON.parse(cached) }; } catch (_) {}
        }

        let notes = [];
        const normalized = String(subject || "").trim().toLowerCase();
        const globalName = this.NOTES_GLOBALS[normalized] || this.NOTES_GLOBALS[normalized.replace(/\s+/g, "")];
        if (globalName && window[globalName]) {
            const g = window[globalName];
            if (Array.isArray(g)) notes = g;
            else if (Array.isArray(g.notes)) notes = g.notes;
            else if (g && typeof g === "object") {
                notes = Object.entries(g).map(([id, value]) => ({
                    title: value?.chapter || value?.title || id,
                    content: value?.text || ""
                })).filter(note => note.content);
            }
        }
        return { notes };
    },

    getLocalData(type, subject, def) {
        const key = `tm_api_${type}${subject ? "_" + subject : ""}`;
        const cached = localStorage.getItem(key);
        if (cached) {
            try { return { [type]: JSON.parse(cached) }; } catch (_) {}
        }
        return { [type]: def };
    },

    async localLogin(body) {
        if (typeof Storage === "undefined") return { error: "Storage unavailable" };
        const users = Storage.getUsers();
        const name = String(body.name || body.username || "").trim();
        const password = String(body.password || "");
        const studentClass = String(body.studentClass || "").trim();
        const key = Storage.accountKey(name);
        // Local login failures throw like the network path so the login form
        // shows the real reason instead of treating an error object as a user.
        const fail = (message, status = 401) => { const err = new Error(message); err.status = status; throw err; };

        const existing = users.find(u => Storage.accountKey(u) === key);
        if (existing) {
            if (existing.password) {
                const check = await Storage.verifyPassword(password, existing.password);
                if (!check.ok) {
                    fail("Wrong password for this account.");
                }
                if (check.needsRehash) {
                    const newHash = await Storage.hashPassword(password);
                    if (newHash) {
                        existing.password = newHash;
                        Storage.saveUsers(users);
                    }
                }
            }
            Storage.setCurrentUser(existing);
            const token = "tm_" + Date.now() + "_" + Math.random().toString(36).slice(2);
            Storage.setSession(token);
            return { success: true, user: Storage.normalizeUser(existing), sessionToken: token };
        }

        // New local account (only when the username does not exist yet).
        const passwordHash = await Storage.hashPassword(password);
        if (!passwordHash) {
            fail("This device cannot securely store passwords. Please update your browser or app.", 400);
        }
        const user = {
            name,
            username: name,
            studentClass: studentClass || "General",
            class: studentClass || "General",
            password: passwordHash,
            xp: 0,
            level: 1,
            coins: 0,
            diamonds: 0,
            cosmetics: { owned: [], frame: "", title: "" },
            bestScore: 0,
            totalQuizzes: 0,
            streak: 0,
            badges: [],
            topicStats: {},
            allowedSubjects: null,
            profile: { ...Storage.TM_DEFAULT_PROFILE },
            createdAt: Date.now()
        };
        users.push(user);
        Storage.saveUsers(users);
        Storage.setCurrentUser(user);
        const token = "tm_" + Date.now() + "_" + Math.random().toString(36).slice(2);
        Storage.setSession(token);
        return { success: true, user: Storage.normalizeUser(user), sessionToken: token };
    },

    // --- Background remote sync (when remoteBase configured) ---
    async remoteRequest(path, cleanOptions) {
        try {
            const headers = { "Content-Type": "application/json", ...(cleanOptions.headers || {}) };
            const token = localStorage.getItem("tm_sessionToken");
            const staffToken = localStorage.getItem("tm_staffToken");
            const isStaffPath = /^\/admin(\/|$)/.test(path) || /^\/api\/admin(\/|$)/.test(path);
            if (isStaffPath && staffToken) headers.Authorization = `Bearer ${staffToken}`;
            else if (token) headers.Authorization = `Bearer ${token}`;
            await fetch(this.remoteBase + path, { ...cleanOptions, headers });
        } catch (_) {}
    },

    setRemoteBase(url) {
        this.remoteBase = url.replace(/\/+$/, "");
    },

    async unifiedLogin(username, password) {
        return this.request("/unified-login", { method: "POST", body: JSON.stringify({ username, password }) });
    },
    async login(name, studentClass, password) {
        return this.request("/login", { method: "POST", body: JSON.stringify({ name, username: name, studentClass, password }) });
    },
    async saveScore(score, topicResults = [], subject = "", attemptedAt = Date.now(), context = {}) {
        const payload = { score, topicResults, subject, attemptedAt };
        if (context && context.groupId) payload.groupId = String(context.groupId);
        if (context && context.eventId) payload.eventId = String(context.eventId);
        return this.request("/score", { method: "POST", body: JSON.stringify(payload) });
    },
    async economy() { return this.request("/economy"); },
    async buyCosmetic(cosmeticId) {
        return this.request("/economy", { method: "POST", body: JSON.stringify({ action: "buy_cosmetic", cosmeticId }) });
    },
    async equipCosmetic(cosmeticId, slot = "") {
        return this.request("/economy", { method: "POST", body: JSON.stringify({ action: "equip_cosmetic", cosmeticId, slot }) });
    },
    async groups() { return this.request("/groups"); },
    async groupAction(action, payload = {}) {
        return this.request("/groups", { method: "POST", body: JSON.stringify({ action, ...(payload || {}) }) });
    },
    async liveEvents() { return this.request("/live-events"); },
    async enterLiveEvent(eventId) {
        return this.request("/live-events", { method: "POST", body: JSON.stringify({ action: "enter", eventId }) });
    },
    async unlockFeature(featureId, coins) {
        return this.request("/economy", { method: "POST", body: JSON.stringify({ action: "unlock", featureId, coins }) });
    },
    async migrateEconomy(coins, featureUnlocks) {
        return this.request("/economy", { method: "POST", body: JSON.stringify({ action: "migrate", coins, featureUnlocks }) });
    },
    async challenges() { return this.request("/challenges"); },
    async claimChallenge(challengeId) {
        return this.request("/challenges", { method: "POST", body: JSON.stringify({ action: "claim", challengeId }) });
    },
    async saveProfile(profile) {
        return this.request("/profile", { method: "POST", body: JSON.stringify({ profile }) });
    },
    async leaderboard() { return this.request("/leaderboard"); },
    async subjects() { return this.request("/subjects"); },
    async questions(subject = "") { return this.request(`/questions${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`); },
    async notes(subject = "") { return this.request(`/notes${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`); },
    async config() { return this.request("/config"); },
    async events(subject = "") { return this.request(`/events${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`); },
    async assignments(subject = "") { return this.request(`/assignments${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`); },
    async submitAssignment(assignmentId, answer) { return this.request("/assignments", { method: "POST", body: JSON.stringify({ assignmentId, answer }) }); },
    async adminConfig(method = "GET", body = null) {
        return this.request("/admin/config", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminSubjects(method = "GET", body = null) {
        return this.request("/admin/subjects", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminTeachers(method = "GET", body = null) {
        return this.request("/admin/teachers", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminQuestions(method = "GET", body = null) {
        return this.request("/admin/questions", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminNotes(method = "GET", body = null) {
        return this.request("/admin/notes", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminStudents(options = {}) {
        let query = "";
        if (typeof options === "string") {
            query = options ? `?${options.replace(/^\?/, "")}` : "";
        } else if (options && typeof options === "object") {
            const params = new URLSearchParams();
            if (options.search) params.set("search", String(options.search));
            if (options.class) params.set("class", String(options.class));
            if (options.limit) params.set("limit", String(options.limit));
            if (options.offset) params.set("offset", String(options.offset));
            const qs = params.toString();
            query = qs ? `?${qs}` : "";
        }
        return this.request(`/admin/students${query}`, { staff: true });
    },
    async adminStudentAccess(studentId, allowedSubjects = []) {
        return this.request("/admin/students/access", { method: "POST", staff: true, body: JSON.stringify({ studentId, allowedSubjects }) });
    },
    async adminEvents(method = "GET", body = null) {
        return this.request("/admin/events", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminLiveEvents(method = "GET", body = null) {
        return this.request("/admin/live-events", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async adminAssignments(method = "GET", body = null) {
        return this.request("/admin/assignments", { method, staff: true, ...(body ? { body: JSON.stringify(body) } : {}) });
    },
    async approveCertificate(studentId, subject, approved = true) {
        return this.request("/admin/certificates", { method: "POST", staff: true, body: JSON.stringify({ studentId, subject, approved }) });
    },
    async adminCertificates() { return this.request("/admin/certificates", { staff: true }); },
    async adminRecover(email) {
        return this.request("/admin/recover", { method: "POST", body: JSON.stringify({ email }) });
    },
    async adminRecoverVerify(token) {
        return this.request("/admin/recover-verify", { method: "POST", body: JSON.stringify({ token }) });
    }
};
