const TM_DEFAULT_PROFILE = {
    avatar: "avatar1",
    accent: "blue",
    motivationStyle: "balanced",
    quizLength: 15,
    timerMode: "standard",
    feedbackMode: "end",
    dailyGoal: 1,
    soundEnabled: false,
    profilePhoto: "",
    unlockedAvatars: ["avatar1"],
    successfulQuizzes: 0,
    tipsEnabled: true,
    tutorialDone: false
};

const TM_AVATARS = [
    { id: "avatar1", name: "Rookie Monster", image: "images/avatars/avatar1.svg" },
    { id: "avatar2", name: "Prince Monster", image: "images/avatars/avatar2.svg" },
    { id: "avatar3", name: "Green Genius", image: "images/avatars/avatar3.svg" },
    { id: "avatar4", name: "Princess Monster", image: "images/avatars/avatar4.svg" },
    { id: "avatar5", name: "Dark Engineer", image: "images/avatars/avatar5.svg" },
    { id: "avatar6", name: "King Monster", image: "images/avatars/avatar6.svg" },
    { id: "avatar7", name: "Ocean Brain", image: "images/avatars/avatar7.svg" },
    { id: "avatar8", name: "Fire Builder", image: "images/avatars/avatar8.svg" },
    { id: "avatar9", name: "Forest Master", image: "images/avatars/avatar9.svg" },
    { id: "avatar10", name: "Queen Monster", image: "images/avatars/avatar10.svg" }
];

const TM_THEMES = [
    { id: "blue", name: "Blue Focus", rule: () => true },
    { id: "green", name: "Green Growth", rule: user => Number(user.bestScore || 0) >= 40 },
    { id: "purple", name: "Purple GradeUP", rule: user => Number(user.totalQuizzes || 0) >= 2 },
    { id: "rose", name: "Rose Energy", rule: user => Number(user.bestScore || 0) >= 60 },
    { id: "ocean", name: "Ocean Calm", rule: user => Number(user.streak || 0) >= 2 },
    { id: "fire", name: "Fire Mode", rule: user => Number(user.bestScore || 0) >= 75 },
    { id: "forest", name: "Forest Focus", rule: user => Number(user.level || 1) >= 5 },
    { id: "neon", name: "Neon Arena", rule: user => Number(user.totalQuizzes || 0) >= 10 },
    { id: "dark", name: "Dark Champion", rule: user => Number(user.level || 1) >= 3 || Number(user.bestScore || 0) >= 70 },
    { id: "gold", name: "Gold Ultimate", rule: user => Storage.canUseUltimate(user) || (user.badges || []).includes("legendary_winner") },
    { id: "sunset", name: "Sunset Pro", rule: user => Storage.isFeatureUnlocked(user, "premium_themes") },
    { id: "galaxy", name: "Galaxy Pro", rule: user => Storage.isFeatureUnlocked(user, "premium_themes") }
];

const TM_BADGES = [
    { id: "first_quiz", name: "First Battle", rule: user => Number(user.totalQuizzes || 0) >= 1 },
    { id: "quiz_5", name: "Study Streak", rule: user => Number(user.totalQuizzes || 0) >= 5 },
    { id: "quiz_10", name: "Quiz Collector", rule: user => Number(user.totalQuizzes || 0) >= 10 },
    { id: "quiz_25", name: "Quiz Master", rule: user => Number(user.totalQuizzes || 0) >= 25 },
    { id: "sharp_70", name: "Sharp 70", rule: user => Number(user.bestScore || 0) >= 70 },
    { id: "elite_90", name: "Elite 90", rule: user => Number(user.bestScore || 0) >= 90 },
    { id: "perfect_100", name: "Perfect Score", rule: user => Number(user.bestScore || 0) >= 100 },
    { id: "level_5", name: "Level 5", rule: user => Number(user.level || 1) >= 5 },
    { id: "level_10", name: "Double Digits", rule: user => Number(user.level || 1) >= 10 },
    { id: "streak_3", name: "3 Day Streak", rule: user => Number(user.streak || 0) >= 3 },
    { id: "streak_7", name: "Week Warrior", rule: user => Number(user.streak || 0) >= 7 },
    { id: "ultimate_gold", name: "Ultimate Gold", rule: user => Storage.canUseUltimate(user) },
    { id: "legendary_winner", name: "Legendary Winner", rule: user => (user.badges || []).includes("legendary_winner") },
    { id: "td_pro", name: "TD Pro", rule: user => { const s = Storage.topicStatsForSubject(user.topicStats, "Technical Drawing"); return Object.values(s || {}).filter(v => v && v.total >= 3 && (v.correct / v.total) >= 0.8).length >= 5; } },
    { id: "english_pro", name: "English Pro", rule: user => { const s = Storage.topicStatsForSubject(user.topicStats, "English"); return Object.values(s || {}).filter(v => v && v.total >= 3 && (v.correct / v.total) >= 0.8).length >= 5; } },
    { id: "ses_pro", name: "SES Pro", rule: user => { const s = Storage.topicStatsForSubject(user.topicStats, "SES"); return Object.values(s || {}).filter(v => v && v.total >= 3 && (v.correct / v.total) >= 0.8).length >= 5; } }
];

// Coin cost -> unlock duration (in days) for purchasable features.
// Keep identical to FEATURE_PRICES in functions/api/_utils.js.
// "Prepare for Exam" unlocks a full timed exam simulation for the chosen
// subject (always free for Technical Drawing). The others are app-wide perks.
const FEATURE_PRICES = {
    exam_prep: { 25: 30, 50: 60, 75: 150, 100: 365 },
    double_xp: { 40: 1, 150: 7, 400: 30 },
    streak_shield: { 50: 7, 150: 30 },
    premium_themes: { 100: 30, 250: 90, 500: 365 }
};
// Diamond-priced cosmetics (frames + titles). Prices are in diamonds (gems).
// Keep identical to COSMETIC_CATALOG in functions/api/_utils.js.
const TM_COSMETIC_CATALOG = {
    frame_bronze: { id: "frame_bronze", type: "frame", name: "Bronze Frame", price: 30 },
    frame_silver: { id: "frame_silver", type: "frame", name: "Silver Frame", price: 60 },
    frame_gold: { id: "frame_gold", type: "frame", name: "Gold Frame", price: 120 },
    frame_neon: { id: "frame_neon", type: "frame", name: "Neon Frame", price: 180 },
    frame_flame: { id: "frame_flame", type: "frame", name: "Flame Frame", price: 240 },
    frame_galaxy: { id: "frame_galaxy", type: "frame", name: "Galaxy Frame", price: 320 },
    title_scholar: { id: "title_scholar", type: "title", name: "Scholar", price: 20 },
    title_quiz_master: { id: "title_quiz_master", type: "title", name: "Quiz Master", price: 50 },
    title_td_pro: { id: "title_td_pro", type: "title", name: "TD Pro", price: 80 },
    title_streak_legend: { id: "title_streak_legend", type: "title", name: "Streak Legend", price: 100 },
    title_monster: { id: "title_monster", type: "title", name: "Tech Monster", price: 180 }
};
const TM_COSMETIC_IDS = Object.keys(TM_COSMETIC_CATALOG);
function normalizeCosmeticsData(value) {
    const data = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const owned = [...new Set((Array.isArray(data.owned) ? data.owned : [])
        .map(id => String(id || "").trim())
        .filter(id => Object.prototype.hasOwnProperty.call(TM_COSMETIC_CATALOG, id)))];
    const frameItem = TM_COSMETIC_CATALOG[data.frame];
    const titleItem = TM_COSMETIC_CATALOG[data.title];
    return {
        owned,
        frame: frameItem && frameItem.type === "frame" && owned.includes(frameItem.id) ? frameItem.id : "",
        title: titleItem && titleItem.type === "title" && owned.includes(titleItem.id) ? titleItem.id : ""
    };
}
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_MS = 30 * DAY_MS;
const FREE_FEATURES_BY_SUBJECT = {
    "technical drawing": ["exam_prep"]
};


const TM_MAX_SAVED_ACCOUNTS = 3;

const Storage = {
    TM_DEFAULT_PROFILE,

    // localStorage can be corrupted (partial writes, another script, quota
    // errors). Every read goes through this helper so a bad value can never
    // crash the whole app with an uncaught JSON parse error.
    readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null || raw === undefined || raw === "") return fallback;
            const parsed = JSON.parse(raw);
            if (parsed === null || parsed === undefined) return fallback;
            return parsed;
        } catch (_) {
            return fallback;
        }
    },

    getUsers() {
        const users = this.readJSON("tm_users", []);
        return Array.isArray(users) ? users : [];
    },

    saveUsers(users) {
        localStorage.setItem("tm_users", JSON.stringify(Array.isArray(users) ? users : []));
    },

    // Escape untrusted values before putting them into an HTML template.
    escapeHTML(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[ch]));
    },

    // Stable fingerprint for bundled offline questions. The server keeps the
    // matching answer-key map, so a client cannot award itself marks by only
    // flipping a "correct" flag. Keep this identical to scripts/build-question-key.cjs.
    questionKey(question) {
        const q = question || {};
        const parts = [q.question, ...(Array.isArray(q.options) ? q.options : [])];
        const text = parts
            .map(part => String(part == null ? "" : part).replace(/\s+/g, " ").trim().toLowerCase())
            .join("\u001f");
        let h1 = 0x811c9dc5;
        let h2 = 0x1000193;
        for (let i = 0; i < text.length; i++) {
            const code = text.charCodeAt(i);
            h1 = Math.imul(h1 ^ code, 0x01000193);
            h2 = Math.imul(h2 ^ code, 0x85ebca6b);
        }
        return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
    },

    normalizeFeatureUnlocks(value) {
        if (!value || typeof value !== "object" || Array.isArray(value)) return {};
        const unlocks = {};
        Object.entries(value).forEach(([id, expiry]) => {
            const when = Number(expiry);
            if (id && Number.isFinite(when) && when > 0) unlocks[String(id).slice(0, 40)] = when;
        });
        return unlocks;
    },

    // Adopt a server user while preserving the offline password and any
    // unlocks that were purchased while offline. Coins are server-owned.
    adoptServerUser(serverUser) {
        if (!serverUser) return null;
        const key = this.accountKey(serverUser);
        const current = this.getCurrentUser();
        const existing = key ? this.findUserByAccountKey(key) : null;
        const sameAsCurrent = current && key && this.accountKey(current) === key;
        const local = existing || (sameAsCurrent ? current : null);
        const merged = this.normalizeUser({
            ...(local || {}),
            ...serverUser,
            coins: Number(serverUser.coins ?? local?.coins ?? 0),
            diamonds: Number(serverUser.diamonds ?? local?.diamonds ?? 0),
            cosmetics: serverUser.cosmetics !== undefined
                ? normalizeCosmeticsData(serverUser.cosmetics)
                : normalizeCosmeticsData(local?.cosmetics),
            featureUnlocks: {
                ...this.normalizeFeatureUnlocks(local?.featureUnlocks),
                ...this.normalizeFeatureUnlocks(serverUser.featureUnlocks)
            },
            password: serverUser.password || local?.password || "",
            profile: { ...TM_DEFAULT_PROFILE, ...(local?.profile || {}), ...(serverUser.profile || {}) }
        });
        this.setCurrentUser(merged);
        if (key) {
            const users = this.getUsers();
            const index = users.findIndex(u => this.accountKey(u) === key);
            if (index >= 0) users[index] = merged; else users.push(merged);
            this.saveUsers(users);
        }
        return merged;
    },

    // --- Saved accounts (up to 3 profiles on this device) ---
    accountKey(userOrName, studentClass = "") {
        const source = userOrName && typeof userOrName === "object"
            ? userOrName
            : { username: userOrName, studentClass };
        return String(source.username || source.name || "").trim().toLowerCase();
    },

    getSavedAccountKeys() {
        try {
            const list = JSON.parse(localStorage.getItem("tm_savedAccounts") || "[]");
            if (!Array.isArray(list)) return [];
            return [...new Set(list.map(k => String(k || "").trim().toLowerCase()).filter(Boolean))]
                .slice(0, TM_MAX_SAVED_ACCOUNTS);
        } catch (_) {
            return [];
        }
    },

    saveSavedAccountKeys(keys) {
        const clean = [...new Set((keys || []).map(k => String(k || "").trim().toLowerCase()).filter(Boolean))]
            .slice(0, TM_MAX_SAVED_ACCOUNTS);
        localStorage.setItem("tm_savedAccounts", JSON.stringify(clean));
        return clean;
    },

    // Keep the currently signed-in user as a saved account. This lets builds
    // upgraded from older versions keep the account they were already using.
    syncSavedAccounts() {
        const current = this.getCurrentUser();
        if (!current) return this.getSavedAccountKeys();
        const key = this.accountKey(current);
        if (!key) return this.getSavedAccountKeys();
        const keys = this.getSavedAccountKeys();
        if (!keys.includes(key) && keys.length < TM_MAX_SAVED_ACCOUNTS) {
            keys.push(key);
            return this.saveSavedAccountKeys(keys);
        }
        return keys;
    },

    findUserByAccountKey(key) {
        const wanted = String(key || "").trim().toLowerCase();
        if (!wanted) return null;
        return this.getUsers().find(u => this.accountKey(u) === wanted) || null;
    },

    getSavedAccounts() {
        const current = this.getCurrentUser();
        return this.getSavedAccountKeys()
            .map(key => {
                const user = this.findUserByAccountKey(key)
                    || (current && this.accountKey(current) === key ? current : null);
                if (!user) return { username: key, name: key, class: "General", profile: { ...TM_DEFAULT_PROFILE } };
                const normalized = this.normalizeUser(user);
                normalized.accountKey = key;
                return normalized;
            });
    },

    // Save an account into the device list (max 3). Password is stored locally
    // so the profile can still be opened offline.
    rememberAccount(user, password = "") {
        if (!user) return { success: false, error: "No account supplied." };
        const key = this.accountKey(user);
        if (!key) return { success: false, error: "Account needs a username." };

        const keys = this.getSavedAccountKeys();
        if (!keys.includes(key) && keys.length >= TM_MAX_SAVED_ACCOUNTS) {
            return {
                success: false,
                limitReached: true,
                error: `You can save up to ${TM_MAX_SAVED_ACCOUNTS} accounts on this device. Remove one to add another.`
            };
        }

        // Merge into the local user table so stats/password survive restarts.
        const users = this.getUsers();
        const index = users.findIndex(u => this.accountKey(u) === key);
        const existing = index >= 0 ? users[index] : null;
        const merged = this.normalizeUser({
            ...(existing || {}),
            ...user,
            class: user.class || user.studentClass || existing?.class || existing?.studentClass || "General",
            studentClass: user.studentClass || user.class || existing?.studentClass || existing?.class || "General",
            profile: { ...TM_DEFAULT_PROFILE, ...(existing?.profile || {}), ...(user.profile || {}) }
        });
        merged.password = password || user.password || existing?.password || "";
        if (index >= 0) users[index] = merged;
        else users.push(merged);
        this.saveUsers(users);

        if (!keys.includes(key)) {
            keys.push(key);
            this.saveSavedAccountKeys(keys);
        }
        return { success: true, key, count: this.getSavedAccountKeys().length };
    },

    // One-tap sign in to a saved account (no password needed).
    activateSavedAccount(key) {
        const wanted = String(key || "").trim().toLowerCase();
        const user = this.findUserByAccountKey(wanted);
        if (!user) return null;
        this.setCurrentUser(user);
        this.setSession("tm_" + Date.now() + "_" + Math.random().toString(36).slice(2));
        const keys = this.getSavedAccountKeys();
        if (!keys.includes(wanted) && keys.length < TM_MAX_SAVED_ACCOUNTS) {
            keys.push(wanted);
            this.saveSavedAccountKeys(keys);
        }
        return this.getCurrentUser();
    },

    removeSavedAccount(key) {
        const wanted = String(key || "").trim().toLowerCase();
        this.saveSavedAccountKeys(this.getSavedAccountKeys().filter(k => k !== wanted));
        const current = this.getCurrentUser();
        if (current && this.accountKey(current) === wanted) this.clearSession();
        return this.getSavedAccountKeys();
    },

    savedAccountCount() {
        return this.getSavedAccountKeys().length;
    },

    getCurrentUser() {
        try {
            const user = JSON.parse(localStorage.getItem("tm_currentUser"));
            return user ? this.normalizeUser(user) : null;
        } catch (_) {
            return null;
        }
    },

    setCurrentUser(user) {
        localStorage.setItem("tm_currentUser", JSON.stringify(this.normalizeUser(user)));
    },

    setSession(token) {
        if (token) localStorage.setItem("tm_sessionToken", token);
    },

    clearSession() {
        localStorage.removeItem("tm_currentUser");
        localStorage.removeItem("tm_sessionToken");
        localStorage.removeItem("tm_staffToken");
        localStorage.removeItem("tm_adminSession");
        // Drop per-account API caches so one student cannot see another
        // student's cached notes, questions or dashboard data offline.
        try {
            Object.keys(localStorage)
                .filter(key => key.startsWith("tm_api_"))
                .forEach(key => localStorage.removeItem(key));
        } catch (_) {}
    },

    getAdminSession() {
        const raw = localStorage.getItem("tm_adminSession");
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch (_) {
            return null;
        }
    },

    setAdminSession(session) {
        if (session) localStorage.setItem("tm_adminSession", JSON.stringify(session));
        else localStorage.removeItem("tm_adminSession");
    },

    getAppConfig() {
        const saved = this.readJSON("tm_appConfig", {});
        const config = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
        return {
            appName: "Tech Monster",
            certificateTitle: "Certificate of Achievement",
            passingScore: 70,
            announcement: "Build your account, unlock rewards, and master technical drawing.",
            ...config
        };
    },

    saveAppConfig(config) {
        localStorage.setItem("tm_appConfig", JSON.stringify({ ...this.getAppConfig(), ...config }));
    },

    getTeachers() {
        const teachers = this.readJSON("tm_teachers", []);
        return Array.isArray(teachers) ? teachers : [];
    },

    saveTeachers(teachers) {
        localStorage.setItem("tm_teachers", JSON.stringify(Array.isArray(teachers) ? teachers : []));
    },

    getCustomQuestions() {
        const questions = this.readJSON("tm_customQuestions", []);
        return Array.isArray(questions) ? questions : [];
    },

    saveCustomQuestions(questions) {
        localStorage.setItem("tm_customQuestions", JSON.stringify(Array.isArray(questions) ? questions : []));
    },

    getAllQuestions(baseQuestions = []) {
        return [...baseQuestions, ...this.getCustomQuestions()];
    },

    normalizeUser(user) {
        const profile = { ...TM_DEFAULT_PROFILE, ...(user.profile || {}) };
        profile.unlockedAvatars = Storage.normalizeUnlockedAvatars(profile.unlockedAvatars, user);
        profile.successfulQuizzes = Number(profile.successfulQuizzes || 0);
        const normalized = {
            ...user,
            class: user.class || user.studentClass || "General",
            studentClass: user.studentClass || user.class || "General",
            xp: Number(user.xp || 0),
            level: Storage.levelFromXP(user.xp),
            coins: Number(user.coins || 0),
            diamonds: Math.max(0, Math.floor(Number(user.diamonds || 0))),
            cosmetics: normalizeCosmeticsData(user.cosmetics),
            bestScore: Number(user.bestScore || user.best_score || 0),
            totalQuizzes: Number(user.totalQuizzes || user.total_quizzes || 0),
            streak: Number(user.streak || 0),
            dailyQuizCount: Number(user.dailyQuizCount || 0),
            lastPlayedDate: user.lastPlayedDate || "",
            featureUnlocks: this.normalizeFeatureUnlocks(user.featureUnlocks),
            profile,
            badges: Array.isArray(user.badges) ? user.badges : [],
            topicStats: user.topicStats || {},
            allowedSubjects: Storage.normalizeAllowedSubjects(user.allowedSubjects || user.allowed_subjects)
        };

        if (!this.isThemeUnlocked(normalized, profile.accent)) normalized.profile.accent = "blue";
        if (!this.isAvatarUnlocked(normalized, profile.avatar)) normalized.profile.avatar = "avatar1";
        if (!this.canUseUltimate(normalized)) {
            normalized.profile.profilePhoto = "";
            if (normalized.profile.avatar === "custom-photo") normalized.profile.avatar = "avatar1";
        }

        normalized.avatar = normalized.profile.avatar || "avatar1";
        normalized.rankTitle = this.rankTitle(normalized);
        normalized.badges = this.unlockedBadges(normalized);
        return normalized;
    },

    rankTitle(user) {
        const xp = Number(user?.xp || 0);
        if (xp >= 3000) return "Legend Monster";
        if (xp >= 2000) return "Grand Master";
        if (xp >= 1200) return "Arena Boss";
        if (xp >= 700) return "Rising Champion";
        if (xp >= 300) return "Quiz Warrior";
        return "New Challenger";
    },

    xpPerLevel(baseLevel) {
        const l = Math.max(1, Number(baseLevel || 1));
        return Math.round(100 * Math.pow(1.4, l - 1));
    },

    totalXPForLevel(targetLevel) {
        const t = Math.max(1, Number(targetLevel || 1));
        let total = 0;
        for (let l = 1; l < t; l++) {
            total += this.xpPerLevel(l);
        }
        return total;
    },

    levelFromXP(xp) {
        const total = Number(xp || 0);
        let level = 1;
        while (this.totalXPForLevel(level + 1) <= total) {
            level++;
        }
        return level;
    },

    // Local/offline password hashing: PBKDF2-HMAC-SHA-256 with a random salt.
    // Same stored format as the server so both sides stay easy to reason about.
    passwordIterations: 100000,

    bytesToBase64(bytes) {
        let binary = "";
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        return btoa(binary);
    },

    base64ToBytes(value) {
        const binary = atob(String(value || ""));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
    },

    constantTimeEqual(a, b) {
        const left = String(a == null ? "" : a);
        const right = String(b == null ? "" : b);
        if (left.length !== right.length) return false;
        let diff = 0;
        for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
        return diff === 0;
    },

    async derivePassword(password, salt, iterations) {
        const keyMaterial = await crypto.subtle.importKey(
            "raw",
            new TextEncoder().encode(String(password == null ? "" : password)),
            "PBKDF2",
            false,
            ["deriveBits"]
        );
        const bits = await crypto.subtle.deriveBits(
            { name: "PBKDF2", hash: "SHA-256", salt, iterations },
            keyMaterial,
            256
        );
        return new Uint8Array(bits);
    },

    async legacySha256(password) {
        const encoded = new TextEncoder().encode(String(password == null ? "" : password));
        const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
        return [...new Uint8Array(hashBuffer)].map(b => b.toString(16).padStart(2, "0")).join("");
    },

    async hashPassword(password) {
        try {
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const derived = await this.derivePassword(password, salt, this.passwordIterations);
            return `pbkdf2_sha256$${this.passwordIterations}$${this.bytesToBase64(salt)}$${this.bytesToBase64(derived)}`;
        } catch (_) {
            // Compatibility for very old WebViews without PBKDF2 support.
            try { return await this.legacySha256(password); } catch (_) { return ""; }
        }
    },

    // Verifies a password against the current PBKDF2 format, a legacy SHA-256
    // hash, or an old plain-text fallback. needsRehash tells callers to upgrade
    // the stored value after a successful login.
    async verifyPassword(password, stored) {
        const value = String(stored == null ? "" : stored);
        if (!value) return { ok: false, needsRehash: false };
        if (value.startsWith("pbkdf2_sha256$")) {
            try {
                const parts = value.split("$");
                if (parts.length !== 4) return { ok: false, needsRehash: false };
                const iterations = Number(parts[1]);
                if (!Number.isInteger(iterations) || iterations < 1000 || iterations > this.passwordIterations) {
                    return { ok: false, needsRehash: false };
                }
                const salt = this.base64ToBytes(parts[2]);
                if (!salt.length) return { ok: false, needsRehash: false };
                const actual = this.bytesToBase64(await this.derivePassword(password, salt, iterations));
                const ok = this.constantTimeEqual(actual, parts[3]);
                return { ok, needsRehash: ok && iterations < this.passwordIterations };
            } catch (_) {
                return { ok: false, needsRehash: false };
            }
        }
        if (/^[a-f0-9]{64}$/i.test(value)) {
            try {
                const ok = this.constantTimeEqual(await this.legacySha256(password), value.toLowerCase());
                return { ok, needsRehash: ok };
            } catch (_) {
                return { ok: false, needsRehash: false };
            }
        }
        // Old devices without Web Crypto stored the password as plain text.
        const ok = this.constantTimeEqual(String(password == null ? "" : password), value);
        return { ok, needsRehash: ok };
    },

    canUseUltimate(user) {
        return Number(user?.bestScore || 0) >= 95 || Number(user?.level || 1) >= 10;
    },

    normalizeAllowedSubjects(value) {
        const uniq = list => [...new Set(list.map(s => String(s).trim()).filter(Boolean))];
        if (value === null || value === undefined || value === "") return null;
        if (Array.isArray(value)) {
            const cleaned = uniq(value);
            return cleaned.length ? cleaned : null;
        }
        if (typeof value === "string") {
            try { const parsed = JSON.parse(value); return this.normalizeAllowedSubjects(parsed); } catch (_) {}
            const list = uniq(value.split(","));
            return list.length ? list : null;
        }
        return null;
    },

    canAccessSubject(user, subject) {
        const allowed = user?.allowedSubjects;
        if (!Array.isArray(allowed) || allowed.length === 0) return true;
        return allowed.some(name => String(name).toLowerCase() === String(subject).toLowerCase());
    },

    filterAllowedSubjects(user, subjects) {
        const allowed = user?.allowedSubjects;
        if (!Array.isArray(allowed) || allowed.length === 0) return subjects;
        return subjects.filter(s => allowed.some(a => String(a).toLowerCase() === String(s.name || s).toLowerCase()));
    },

    saveUserAccess(user, allowedSubjects) {
        const list = Array.isArray(allowedSubjects) ? allowedSubjects.filter(Boolean) : [];
        const nextUser = { ...user, allowedSubjects: this.normalizeAllowedSubjects(list) };
        const key = this.accountKey(user);
        const users = this.getUsers().map(u =>
            this.accountKey(u) === key ? nextUser : u
        );
        this.saveUsers(users);
        const current = this.getCurrentUser();
        if (current && this.accountKey(current) === key) {
            this.setCurrentUser({ ...current, allowedSubjects: nextUser.allowedSubjects });
        }
        return nextUser;
    },

    normalizeUnlockedAvatars(value, user = {}) {
        let unlocked = Array.isArray(value) ? value : [];
        unlocked = unlocked.filter(id => /^avatar([1-9]|10)$/.test(String(id)));
        if (!unlocked.includes("avatar1")) unlocked.unshift("avatar1");
        const successCount = Number(user?.successfulQuizzes || user?.profile?.successfulQuizzes || 0);
        for (let i = 1; i <= Math.min(10, successCount + 1); i++) {
            const id = `avatar${i}`;
            if (!unlocked.includes(id)) unlocked.push(id);
        }
        if ((user.badges || []).includes("legendary_winner") && !unlocked.includes("avatar10")) unlocked.push("avatar10");
        return [...new Set(unlocked)];
    },

    nextAvatarToUnlock(user) {
        const unlocked = this.normalizeUnlockedAvatars(user?.profile?.unlockedAvatars, user);
        return TM_AVATARS.find(item => !unlocked.includes(item.id)) || null;
    },

    unlockNextAvatar(user) {
        const profile = { ...TM_DEFAULT_PROFILE, ...(user.profile || {}) };
        profile.unlockedAvatars = this.normalizeUnlockedAvatars(profile.unlockedAvatars, user);
        const next = TM_AVATARS.find(item => !profile.unlockedAvatars.includes(item.id));
        if (next) profile.unlockedAvatars.push(next.id);
        profile.successfulQuizzes = Number(profile.successfulQuizzes || 0) + 1;
        user.profile = profile;
        return next;
    },

    unlockedAvatars(user) {
        const unlocked = this.normalizeUnlockedAvatars(user?.profile?.unlockedAvatars, user);
        return TM_AVATARS.filter(item => unlocked.includes(item.id));
    },

    unlockedThemes(user) {
        return TM_THEMES.filter(item => item.rule(user));
    },

    isAvatarUnlocked(user, avatar) {
        if (avatar === "custom-photo") return this.canUseUltimate(user) && Boolean(user?.profile?.profilePhoto);
        return this.unlockedAvatars(user).some(item => item.id === avatar);
    },

    isThemeUnlocked(user, theme) {
        return this.unlockedThemes(user).some(item => item.id === theme);
    },

    avatarFor(user) {
        const avatar = user?.profile?.avatar || user?.avatar || "avatar1";
        if (avatar === "custom-photo" && this.photoFor(user)) return "custom-photo";
        return avatar === "custom-photo" ? "avatar1" : avatar;
    },

    photoFor(user) {
        return this.canUseUltimate(user) ? (user?.profile?.profilePhoto || "") : "";
    },

    renderIdentity(target, user, sizeClass = "") {
        const photo = this.avatarFor(user) === "custom-photo" ? this.photoFor(user) : "";
        target.className = `${target.className.replace(/has-photo/g, "").trim()} ${sizeClass}`.trim();
        target.style.fontSize = "";
        // Equipped diamond cosmetic frame (CSS keys off data-frame on the bubble).
        const frame = this.getEquippedFrame(user);
        if (frame) target.dataset.frame = frame;
        else delete target.dataset.frame;
        if (photo) {
            const safePhoto = /^(?:data:image\/|https?:\/\/)/i.test(photo) ? this.escapeHTML(photo) : "";
            if (safePhoto) {
                target.classList.add("has-photo");
                target.innerHTML = `<img src="${safePhoto}" alt="${this.escapeHTML(user.name || "Student")} profile photo">`;
                return;
            }
        }
        {
            const avatar = this.avatarFor(user);
            const found = TM_AVATARS.find(a => a.id === avatar) || TM_AVATARS[0];
            target.classList.add("has-photo");
            target.innerHTML = `<img src="${found.image}" alt="${this.escapeHTML(found.name)}">`;
        }
    },

    unlockedBadges(user) {
        const existing = Array.isArray(user.badges) ? user.badges : [];
        const earned = TM_BADGES.filter(badge => badge.rule(user)).map(badge => badge.id);
        return [...new Set([...existing, ...earned])];
    },

    badgeName(id) {
        return TM_BADGES.find(badge => badge.id === id)?.name || id;
    },

    todayKey() {
        return new Date().toISOString().slice(0, 10);
    },

    yesterdayKey() {
        const date = new Date();
        date.setDate(date.getDate() - 1);
        return date.toISOString().slice(0, 10);
    },

    isPerSubjectStats(stats) {
        const values = Object.values(stats || {});
        if (!values.length) return false;
        // New format: { "Technical Drawing": { "Projection": {correct,total} } }
        // Legacy format: { "Projection": {correct,total} }
        return values.some(v => v && typeof v === "object" && !("correct" in v || "total" in v));
    },

    topicStatsForSubject(topicStats, subject) {
        const stats = topicStats || {};
        if (!subject) return {};
        if (this.isPerSubjectStats(stats)) {
            return { ...(stats[subject] || {}) };
        }
        // Legacy flat stats pre-date per-subject tracking (app was
        // TD-only). Attribute them to Technical Drawing so they don't
        // leak into English/Maths/Science radars.
        if (String(subject).toLowerCase() === "technical drawing") return { ...stats };
        return {};
    },

    examPrepDoneKey(subject) {
        const user = this.getCurrentUser();
        return `tm_examPrepDone_${user?.name || "guest"}_${subject || "Technical Drawing"}`;
    },

    examPrepDone(subject) {
        try {
            return JSON.parse(localStorage.getItem(this.examPrepDoneKey(subject))) || [];
        } catch (_) {
            return [];
        }
    },

    markExamPrepTopicDone(subject, topic) {
        if (!topic) return;
        const list = this.examPrepDone(subject);
        if (list.indexOf(topic) === -1) {
            list.push(topic);
            try { localStorage.setItem(this.examPrepDoneKey(subject), JSON.stringify(list)); } catch (_) {}
        }
    },

    mergeTopicStats(existing, topicResults, defaultSubject = "") {
        const stats = { ...(existing || {}) };
        const perSubject = this.isPerSubjectStats(stats);
        // Migrate legacy flat stats under Technical Drawing (the original
        // single-subject app) so old entries don't leak into every subject.
        let base = stats;
        if (!perSubject && Object.keys(stats).length) {
            base = { "Technical Drawing": { ...stats } };
        } else if (perSubject) {
            base = {};
            Object.entries(stats).forEach(([subj, topics]) => { base[subj] = { ...(topics || {}) }; });
        } else {
            base = {};
        }
        (topicResults || []).forEach(result => {
            const subject = String(result.subject || defaultSubject || "Technical Drawing").slice(0, 60);
            const topic = String(result.topic || "General").slice(0, 40);
            if (!base[subject]) base[subject] = {};
            const current = base[subject][topic] || { correct: 0, total: 0 };
            current.correct = Number(current.correct || 0) + (result.correct ? 1 : 0);
            current.total = Number(current.total || 0) + 1;
            base[subject][topic] = current;
        });
        return base;
    },

    topicSummary(topicStats, subject = "") {
        const source = subject ? this.topicStatsForSubject(topicStats, subject) : (topicStats || {});
        const entries = Object.entries(source);
        if (!entries.length) return { strongest: "Not enough data", focus: "Take a quiz first" };

        const ranked = entries
            .map(([topic, stat]) => ({
                topic,
                total: Number(stat.total || 0),
                percent: Math.round((Number(stat.correct || 0) / Math.max(1, Number(stat.total || 0))) * 100)
            }))
            .filter(item => item.total > 0)
            .sort((a, b) => b.percent - a.percent);

        return {
            strongest: ranked[0]?.topic || "Not enough data",
            focus: [...ranked].reverse()[0]?.topic || "Take a quiz first"
        };
    },

    applyProfile(profilePatch) {
        const user = this.getCurrentUser();
        if (!user) return null;

        const nextProfile = { ...TM_DEFAULT_PROFILE, ...(user.profile || {}), ...profilePatch };
        if (!this.isThemeUnlocked(user, nextProfile.accent)) nextProfile.accent = user.profile?.accent || "blue";
        if (!this.isAvatarUnlocked(user, nextProfile.avatar)) nextProfile.avatar = user.profile?.avatar || "avatar1";
        if (!this.canUseUltimate(user)) {
            nextProfile.profilePhoto = "";
            if (nextProfile.avatar === "custom-photo") nextProfile.avatar = "avatar1";
        }

        user.profile = nextProfile;
        user.avatar = user.profile.avatar;
        this.setCurrentUser(user);

        const key = this.accountKey(user);
        const users = this.getUsers();
        const index = users.findIndex(u => this.accountKey(u) === key);
        if (index >= 0) users[index] = user; else users.push(user);
        this.saveUsers(users);
        return user;
    },

    updateLocalStats(score, topicResults = [], subject = "") {
        let users = this.getUsers();
        let currentUser = this.getCurrentUser();
        if (!currentUser) return null;

        const today = this.todayKey();
        const playedYesterday = currentUser.lastPlayedDate === this.yesterdayKey();
        const playedToday = currentUser.lastPlayedDate === today;
        // Mirror the server rules in functions/api/score.js so offline play
        // awards the same XP boost and streak protection.
        const shieldActive = this.isFeatureUnlocked(currentUser, "streak_shield");
        let streak;
        if (playedToday) streak = Number(currentUser.streak || 0);
        else if (playedYesterday) streak = Number(currentUser.streak || 0) + 1;
        else if (shieldActive && Number(currentUser.streak || 0) > 0) streak = Number(currentUser.streak || 0) + 1;
        else streak = 1;

        const cleanScore = Math.max(0, Math.min(100, Number(score) || 0));
        const doubleXp = this.isFeatureUnlocked(currentUser, "double_xp");
        const xpGained = cleanScore * (doubleXp ? 2 : 1);

        currentUser.xp = Number(currentUser.xp || 0) + xpGained;
        currentUser.totalQuizzes = Number(currentUser.totalQuizzes || 0) + 1;
        currentUser.bestScore = Math.max(Number(currentUser.bestScore || 0), cleanScore);
        currentUser.level = this.levelFromXP ? this.levelFromXP(currentUser.xp) : Math.max(1, Math.floor(currentUser.xp / 100) + 1);
        currentUser.streak = streak;
        currentUser.dailyQuizCount = playedToday ? Number(currentUser.dailyQuizCount || 0) + 1 : 1;
        currentUser.lastPlayedDate = today;
        const quizSubject = subject || topicResults?.[0]?.subject || localStorage.getItem("tm_selectedSubject") || "Technical Drawing";
        currentUser.topicStats = this.mergeTopicStats(currentUser.topicStats, topicResults, quizSubject);
        const passScore = Number(this.getAppConfig().passingScore || 70);
        if (cleanScore >= passScore) this.unlockNextAvatar(currentUser);
        currentUser.badges = this.unlockedBadges(currentUser);
        currentUser.rankTitle = this.rankTitle(currentUser);

        const key = this.accountKey(currentUser);
        const index = users.findIndex(u => this.accountKey(u) === key);
        if (index >= 0) users[index] = currentUser; else users.push(currentUser);
        this.saveUsers(users);
        this.setCurrentUser(currentUser);

        // Advance on-device challenge progress using the same attempt data the
        // server receives. The mirror is only used while offline/device mode.
        if (typeof TMChallenges !== "undefined" && TMChallenges.applyQuizResult) {
            try {
                TMChallenges.applyQuizResult({
                    score: cleanScore,
                    correctCount: (topicResults || []).filter(item => item && item.correct).length,
                    xpGained,
                    boosted: doubleXp
                });
            } catch (_) {}
        }
        return currentUser;
    },

    getCoins() {
        const user = this.getCurrentUser();
        return user ? Number(user.coins || 0) : 0;
    },

    addCoins(amount) {
        if (!amount) return this.getCurrentUser();
        const user = this.getCurrentUser();
        if (!user) return null;
        user.coins = Number(user.coins || 0) + Number(amount);
        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? user : u);
        this.saveUsers(users);
        this.setCurrentUser(user);
        return user;
    },

    spendCoins(amount) {
        const user = this.getCurrentUser();
        if (!user) return false;
        const current = Number(user.coins || 0);
        if (current < Number(amount)) return false;
        user.coins = current - Number(amount);
        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? user : u);
        this.saveUsers(users);
        this.setCurrentUser(user);
        return true;
    },

    getDiamonds() {
        const user = this.getCurrentUser();
        return user ? Number(user.diamonds || 0) : 0;
    },

    addDiamonds(amount) {
        if (!amount) return this.getCurrentUser();
        const user = this.getCurrentUser();
        if (!user) return null;
        user.diamonds = Math.max(0, Number(user.diamonds || 0) + Number(amount));
        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? user : u);
        this.saveUsers(users);
        this.setCurrentUser(user);
        return user;
    },

    spendDiamonds(amount) {
        const user = this.getCurrentUser();
        if (!user) return false;
        const current = Number(user.diamonds || 0);
        if (current < Number(amount)) return false;
        user.diamonds = current - Number(amount);
        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? user : u);
        this.saveUsers(users);
        this.setCurrentUser(user);
        return true;
    },

    // --- Diamond cosmetic catalog (frames + titles) ---
    cosmeticCatalog() { return TM_COSMETIC_CATALOG; },
    cosmeticList() { return TM_COSMETIC_IDS.map(id => TM_COSMETIC_CATALOG[id]); },
    cosmeticFor(cosmeticId) { return TM_COSMETIC_CATALOG[cosmeticId] || null; },
    cosmeticName(cosmeticId) { return TM_COSMETIC_CATALOG[cosmeticId]?.name || ""; },
    getCosmetics(user) {
        const u = user || this.getCurrentUser();
        return normalizeCosmeticsData(u?.cosmetics);
    },
    isCosmeticOwned(user, cosmeticId) {
        return this.getCosmetics(user).owned.includes(cosmeticId);
    },
    getEquippedFrame(user) {
        return this.getCosmetics(user).frame || "";
    },
    getEquippedTitle(user) {
        const id = this.getCosmetics(user).title;
        return id ? (TM_COSMETIC_CATALOG[id]?.name || "") : "";
    },
    titleBadgeHTML(user) {
        const title = this.getEquippedTitle(user);
        if (!title) return "";
        return `<span class="tm-cosmetic-title">${this.escapeHTML(title)}</span>`;
    },

    levelRewardCoins(nextLevel) {
        return Math.round(75 * nextLevel);
    },

    featureUnlocksForLevel(level) {
        const unlocks = [];
        if (level >= 2) unlocks.push({ id: "custom_themes", title: "Custom Themes", body: "Unlock rose, ocean, fire, forest, neon and dark accents." });
        if (level >= 3) unlocks.push({ id: "avatar_accessories", title: "Avatar Accessories", body: "Equip frames and badges on your profile avatar." });
        if (level >= 5) unlocks.push({ id: "exclusive_quizzes", title: "Exclusive Quizzes", body: "Championship rounds and boss-level question packs." });
        if (level >= 10) unlocks.push({ id: "gold_profile", title: "Gold Profile", body: "Ultimate theme + custom profile photo unlocked." });
        if (level >= 15) unlocks.push({ id: "legend_badge", title: "Legend Badge", body: "Permanent hall-of-fame badge and crown avatar." });
        return unlocks;
    },

    recordLevelCompletion(fromLevel, toLevel, coins) {
        try {
            const log = JSON.parse(localStorage.getItem("tm_levelLog") || "[]");
            log.push({ from: fromLevel, to: toLevel, coins, at: Date.now() });
            localStorage.setItem("tm_levelLog", JSON.stringify(log.slice(-50)));
            localStorage.setItem("tm_pendingLevelUp", JSON.stringify({
                account: this.accountKey(this.getCurrentUser()),
                from: Number(fromLevel) || 1,
                to: Number(toLevel) || 0,
                coins: Number(coins) || 0
            }));
        } catch (_) {}
    },

    // Returns { leveledUp: boolean, from, to, coins } when the just-saved user
    // reached a new level since the last recorded level-up.
    pendingLevelUp(user) {
        const u = user || this.getCurrentUser();
        if (!u) return null;
        let pending = null;
        try { pending = JSON.parse(localStorage.getItem("tm_pendingLevelUp") || "null"); } catch (_) {}
        if (!pending || Number(pending.to || 0) < 2) return null;
        // Do not show another account's level-up on a shared device.
        const currentKey = this.accountKey(u);
        if (pending.account && currentKey && pending.account !== currentKey) return null;
        return {
            leveledUp: true,
            from: Number(pending.from || Math.max(1, Number(pending.to) - 1)),
            to: Number(pending.to),
            coins: Number(pending.coins || 0)
        };
    },

    // --- Purchasable feature unlocks (coin-funded, time-limited) ---
    getFeatureUnlocks(user) {
        const u = user || this.getCurrentUser();
        return u ? (u.featureUnlocks || {}) : {};
    },

    isFeatureUnlocked(user, featureId) {
        const u = user || this.getCurrentUser();
        if (!u) return false;
        const expiry = Number((u.featureUnlocks || {})[featureId] || 0);
        return expiry > 0 && Date.now() < expiry;
    },

    // Technical Drawing is completely free: Exam Prep never needs coins there.
    isFeatureFreeForSubject(featureId, subject) {
        const key = String(subject || "").trim().toLowerCase();
        const free = FREE_FEATURES_BY_SUBJECT[key] || [];
        return free.includes(String(featureId || ""));
    },

    isFeatureAvailableForSubject(user, featureId, subject) {
        if (this.isFeatureFreeForSubject(featureId, subject)) return true;
        return this.isFeatureUnlocked(user, featureId);
    },

    featurePriceEntries(featureId) {
        const priceMap = FEATURE_PRICES[featureId] || {};
        return Object.keys(priceMap)
            .map(Number)
            .filter(Number.isFinite)
            .sort((a, b) => a - b)
            .map(coins => ({ coins, days: priceMap[coins] }));
    },

    formatDaysLabel(days) {
        const d = Math.max(1, Math.round(Number(days) || 1));
        if (d >= 365 && d % 365 === 0) return `${d / 365} year${d > 365 ? "s" : ""}`;
        if (d >= 30 && d % 30 === 0) return `${d / 30} month${d > 30 ? "s" : ""}`;
        return `${d} day${d === 1 ? "" : "s"}`;
    },

    formatExpiryDate(expiry) {
        const ts = Number(expiry);
        if (!Number.isFinite(ts) || ts <= 0) return "";
        try {
            return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
        } catch (_) {
            return "";
        }
    },

    async unlockFeature(featureId, coins) {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "No user logged in." };
        const priceMap = FEATURE_PRICES[featureId];
        if (!priceMap) return { success: false, error: "Unknown feature." };
        if (!Object.prototype.hasOwnProperty.call(priceMap, coins)) {
            return { success: false, error: "Invalid coin amount." };
        }

        if (typeof API !== "undefined" && typeof API.unlockFeature === "function") {
            try {
                const data = await API.unlockFeature(featureId, coins);
                if (data?.error || data?.success === false) {
                    return { success: false, error: data.error || "Could not unlock this feature." };
                }
                if (data?.user) this.adoptServerUser(data.user);
                return {
                    success: true,
                    days: Number(data?.days || priceMap[coins]),
                    expiry: data?.expiry,
                    coinsRemaining: this.getCoins()
                };
            } catch (error) {
                const status = Number(error?.status || 0);
                if (status >= 400 && status < 500) {
                    return { success: false, error: error.message || "Could not unlock this feature." };
                }
                // Network/offline failure: call the API even while offline so the
                // API layer queues the request via Sync, then apply the purchase
                // locally. The server validates the queued write on replay.
            }
        }
        return this.unlockFeatureLocal(featureId, coins);
    },

    unlockFeatureLocal(featureId, coins) {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "No user logged in." };
        const priceMap = FEATURE_PRICES[featureId];
        if (!priceMap) return { success: false, error: "Unknown feature." };
        if (!Object.prototype.hasOwnProperty.call(priceMap, coins)) {
            return { success: false, error: "Invalid coin amount." };
        }
        const currentCoins = Number(user.coins || 0);
        const price = Number(coins);
        if (currentCoins < price) {
            return { success: false, error: "Not enough gold coins." };
        }
        const days = Number(priceMap[coins]);
        const currentExpiry = Number(this.normalizeFeatureUnlocks(user.featureUnlocks)[featureId] || 0);
        const expiry = Math.max(Date.now(), currentExpiry) + days * DAY_MS;
        user.coins = currentCoins - price;
        user.featureUnlocks = { ...this.normalizeFeatureUnlocks(user.featureUnlocks), [featureId]: expiry };

        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? user : u);
        this.saveUsers(users);
        this.setCurrentUser(user);
        return { success: true, days, expiry, coinsRemaining: user.coins, user };
    },

    // --- Diamond cosmetic purchases + equipping (cloud with offline fallback) ---
    async buyCosmetic(cosmeticId) {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "No user logged in." };
        const item = TM_COSMETIC_CATALOG[cosmeticId];
        if (!item) return { success: false, error: "Unknown cosmetic item." };
        if (this.isCosmeticOwned(user, cosmeticId)) {
            return { success: false, error: "You already own this item." };
        }
        if (Number(user.diamonds || 0) < Number(item.price)) {
            return { success: false, error: "Not enough diamonds." };
        }
        if (typeof API !== "undefined" && typeof API.buyCosmetic === "function") {
            try {
                const data = await API.buyCosmetic(cosmeticId);
                if (data?.error || data?.success === false) {
                    return { success: false, error: data.error || "Could not buy this item." };
                }
                if (data?.user) this.adoptServerUser(data.user);
                return { success: true, cosmeticId, item, user: this.getCurrentUser(), diamondsRemaining: this.getDiamonds() };
            } catch (error) {
                const status = Number(error?.status || 0);
                if (status >= 400 && status < 500) {
                    return { success: false, error: error.message || "Could not buy this item." };
                }
                // Offline/network failure: the API layer queued the request via Sync,
                // so apply the purchase locally; the server re-validates on replay.
            }
        }
        return this.buyCosmeticLocal(cosmeticId);
    },

    buyCosmeticLocal(cosmeticId) {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "No user logged in." };
        const item = TM_COSMETIC_CATALOG[cosmeticId];
        if (!item) return { success: false, error: "Unknown cosmetic item." };
        const cosmetics = normalizeCosmeticsData(user.cosmetics);
        if (cosmetics.owned.includes(cosmeticId)) return { success: false, error: "You already own this item." };
        const price = Number(item.price);
        const currentDiamonds = Number(user.diamonds || 0);
        if (currentDiamonds < price) return { success: false, error: "Not enough diamonds." };
        user.diamonds = currentDiamonds - price;
        user.cosmetics = normalizeCosmeticsData({
            owned: [...cosmetics.owned, cosmeticId],
            frame: item.type === "frame" ? cosmeticId : cosmetics.frame,
            title: item.type === "title" ? cosmeticId : cosmetics.title
        });
        const saved = this.normalizeUser(user);
        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? saved : u);
        this.saveUsers(users);
        this.setCurrentUser(saved);
        return { success: true, cosmeticId, item, diamondsRemaining: saved.diamonds, user: saved };
    },

    async equipCosmetic(cosmeticId, slot = "") {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "No user logged in." };
        if (cosmeticId) {
            const item = TM_COSMETIC_CATALOG[cosmeticId];
            if (!item) return { success: false, error: "Unknown cosmetic item." };
            if (!this.isCosmeticOwned(user, cosmeticId)) return { success: false, error: "Buy this item before equipping it." };
        } else if (slot !== "frame" && slot !== "title") {
            return { success: false, error: "Choose a frame or title to remove." };
        }
        if (typeof API !== "undefined" && typeof API.equipCosmetic === "function") {
            try {
                const data = await API.equipCosmetic(cosmeticId, cosmeticId ? "" : slot);
                if (data?.error || data?.success === false) {
                    return { success: false, error: data.error || "Could not update your cosmetics." };
                }
                if (data?.user) this.adoptServerUser(data.user);
                return { success: true, user: this.getCurrentUser() };
            } catch (error) {
                const status = Number(error?.status || 0);
                if (status >= 400 && status < 500) {
                    return { success: false, error: error.message || "Could not update your cosmetics." };
                }
            }
        }
        return this.equipCosmeticLocal(cosmeticId, slot);
    },

    equipCosmeticLocal(cosmeticId, slot = "") {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "No user logged in." };
        const cosmetics = normalizeCosmeticsData(user.cosmetics);
        let next;
        if (!cosmeticId) {
            if (slot !== "frame" && slot !== "title") return { success: false, error: "Choose a frame or title to remove." };
            next = { owned: cosmetics.owned, frame: slot === "frame" ? "" : cosmetics.frame, title: slot === "title" ? "" : cosmetics.title };
        } else {
            const item = TM_COSMETIC_CATALOG[cosmeticId];
            if (!item) return { success: false, error: "Unknown cosmetic item." };
            if (!cosmetics.owned.includes(cosmeticId)) return { success: false, error: "Buy this item before equipping it." };
            next = { owned: cosmetics.owned, frame: item.type === "frame" ? cosmeticId : cosmetics.frame, title: item.type === "title" ? cosmeticId : cosmetics.title };
        }
        user.cosmetics = normalizeCosmeticsData(next);
        const saved = this.normalizeUser(user);
        const key = this.accountKey(user);
        const users = this.getUsers().map(u => this.accountKey(u) === key ? saved : u);
        this.saveUsers(users);
        this.setCurrentUser(saved);
        return { success: true, user: saved };
    },

    /* =====================================================
       OFFLINE / ELECTRON MIRRORS — study groups + live events
       Cloud mode uses /api/groups and /api/live-events; these
       localStorage mirrors keep the same shapes for device mode.
       ===================================================== */
    localGroupsStore() {
        const raw = this.readJSON("tm_localGroups", null);
        if (!raw || typeof raw !== "object") return { groups: [], invites: [] };
        return {
            groups: Array.isArray(raw.groups) ? raw.groups : [],
            invites: Array.isArray(raw.invites) ? raw.invites : []
        };
    },

    saveLocalGroupsStore(store) {
        localStorage.setItem("tm_localGroups", JSON.stringify({ groups: store.groups || [], invites: store.invites || [] }));
    },

    _localDisplayUser(user) {
        if (!user) return null;
        return { id: user.id, name: user.profile?.nickname || user.name || "Student", username: user.username || user.name || "", avatar: user.profile?.avatar || user.avatar || "avatar1" };
    },

    _localFindUser(identifier) {
        const wanted = String(identifier || "").trim().toLowerCase();
        if (!wanted) return null;
        const all = [this.getCurrentUser(), ...this.getUsers()].filter(Boolean);
        return all.find(u => String(u.username || "").toLowerCase() === wanted)
            || all.find(u => String(u.name || "").toLowerCase() === wanted)
            || null;
    },

    _localFindUserById(userId) {
        const current = this.getCurrentUser();
        if (current && current.id === userId) return current;
        return this.getUsers().find(u => u.id === userId) || null;
    },

    _adjustLocalCoins(userId, delta) {
        const current = this.getCurrentUser();
        const users = this.getUsers();
        const index = users.findIndex(u => u.id === userId);
        if (current && current.id === userId) {
            current.coins = Math.max(0, Number(current.coins || 0) + Number(delta || 0));
            if (index >= 0) users[index] = this.normalizeUser(current); else users.push(this.normalizeUser(current));
            this.saveUsers(users);
            this.setCurrentUser(current);
            return current.coins;
        }
        if (index >= 0) {
            users[index] = this.normalizeUser({ ...users[index], coins: Math.max(0, Number(users[index].coins || 0) + Number(delta || 0)) });
            this.saveUsers(users);
            return users[index].coins;
        }
        return null;
    },

    _creditLocalCurrency(userId, type, amount) {
        const value = Math.max(0, Math.floor(Number(amount) || 0));
        if (!value) return;
        const current = this.getCurrentUser();
        if (current && current.id === userId) {
            if (type === "coins") this.addCoins(value);
            else this.addDiamonds(value);
            return;
        }
        const field = type === "coins" ? "coins" : "diamonds";
        const users = this.getUsers().map(u => u.id === userId
            ? this.normalizeUser({ ...u, [field]: Number(u[field] || 0) + value })
            : u);
        this.saveUsers(users);
    },

    getLocalGroupsState() {
        const user = this.getCurrentUser();
        const store = this.localGroupsStore();
        const nowIso = new Date().toISOString();
        const costs = { create: 100, invite: 15, makePublic: 50, entryFee: 25, seasonDays: 14, maxMembers: 30 };
        const pendingInviteGroups = new Set(store.invites.filter(i => i.inviteeId === user?.id && i.status === "pending").map(i => i.groupId));
        const groups = [];
        (store.groups || []).forEach(g => {
            if (g.status !== "active") return;
            const members = (g.members || []).map(m => {
                const u = this._localFindUserById(m.studentId);
                const display = u ? { name: u.profile?.nickname || u.name || "Student", avatar: u.profile?.avatar || u.avatar || "avatar1" } : { name: m.name || "Student", avatar: m.avatar || "avatar1" };
                return {
                    studentId: m.studentId,
                    name: display.name,
                    avatar: display.avatar,
                    frame: u ? this.getCosmetics(u).frame : (m.frame || ""),
                    title: u ? this.getCosmetics(u).title : (m.title || ""),
                    role: m.role || "member",
                    points: Number(m.points || 0),
                    attempts: Number(m.attempts || 0),
                    joinedAt: m.joinedAt || ""
                };
            });
            members.sort((a, b) => b.points - a.points || a.attempts - b.attempts || String(a.joinedAt).localeCompare(String(b.joinedAt)));
            const leaderboard = members.map((m, index) => ({ ...m, rank: index + 1 }));
            const mine = members.find(m => m.studentId === user?.id) || null;
            const isMember = Boolean(mine);
            const isPublic = Boolean(g.isPublic);
            if (!isMember && !isPublic) return;
            const myEntry = mine ? leaderboard.find(m => m.studentId === user?.id) : null;
            const owner = this._localFindUserById(g.ownerId);
            groups.push({
                id: g.id,
                name: g.name,
                description: g.description || "",
                subject: g.subject || "Technical Drawing",
                ownerId: g.ownerId,
                ownerName: owner ? (owner.profile?.nickname || owner.name) : "Student",
                entryFee: Number(g.entryFee || 25),
                prizePool: Number(g.prizePool || 0),
                isPublic,
                status: g.status,
                season: Number(g.season || 1),
                seasonEndsAt: g.seasonEndsAt || "",
                seasonEnded: Boolean(g.seasonEndsAt && nowIso >= g.seasonEndsAt),
                totalPoints: Number(g.totalPoints || 0),
                memberCount: members.length,
                maxMembers: 30,
                myRole: mine ? mine.role : "",
                isMember,
                myPoints: mine ? mine.points : 0,
                myAttempts: mine ? mine.attempts : 0,
                myRank: myEntry ? myEntry.rank : 0,
                hasPendingInvite: pendingInviteGroups.has(g.id),
                leaderboard,
                payouts: isMember ? (g.payouts || []).slice(0, 6) : [],
                createdAt: g.createdAt || "",
                updatedAt: g.updatedAt || ""
            });
        });
        groups.sort((a, b) => Number(b.isMember) - Number(a.isMember) || String(b.createdAt).localeCompare(String(a.createdAt)));
        const invites = store.invites.filter(i => i.inviteeId === user?.id && i.status === "pending").map(i => {
            const g = store.groups.find(x => x.id === i.groupId);
            if (!g || g.status !== "active") return null;
            const inviter = this._localFindUserById(i.inviterId);
            return {
                id: i.id,
                groupId: g.id,
                groupName: g.name,
                subject: g.subject || "Technical Drawing",
                entryFee: Number(g.entryFee || 25),
                prizePool: Number(g.prizePool || 0),
                season: Number(g.season || 1),
                seasonEndsAt: g.seasonEndsAt || "",
                inviterName: inviter ? (inviter.profile?.nickname || inviter.name) : "Student",
                createdAt: i.createdAt || ""
            };
        }).filter(Boolean);
        return { costs, groups, invites, serverNow: nowIso };
    },

    localGroupAction(body) {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "Please login again." };
        const store = this.localGroupsStore();
        const now = new Date();
        const nowIso = now.toISOString();
        const action = String(body.action || "");
        const costs = { create: 100, invite: 15, makePublic: 50, entryFee: 25 };
        const fail = error => ({ success: false, error });
        const done = (message, extra = {}) => ({
            success: true,
            message,
            user: this.getCurrentUser(),
            ...this.getLocalGroupsState(),
            ...extra
        });
        const findGroup = id => store.groups.find(g => g.id === id);
        const memberOf = (group, userId) => (group.members || []).find(m => m.studentId === userId) || null;
        const addMember = (group, memberUser, role) => {
            const display = this._localDisplayUser(memberUser);
            group.members = group.members || [];
            group.members.push({
                studentId: memberUser.id,
                name: display.name,
                avatar: display.avatar,
                frame: this.getCosmetics(memberUser).frame,
                title: this.getCosmetics(memberUser).title,
                role,
                points: 0,
                attempts: 0,
                joinedAt: nowIso
            });
        };

        if (action === "create") {
            const name = String(body.name || "").replace(/<[^>]*>/g, "").trim().slice(0, 40);
            if (name.length < 3) return fail("Group name must be at least 3 characters.");
            if (store.groups.some(g => g.status === "active" && String(g.name).toLowerCase() === name.toLowerCase())) {
                return fail("A group with that name already exists. Pick another name.");
            }
            if (Number(user.coins || 0) < costs.create) return fail(`Creating a group costs ${costs.create} gold coins. You need ${costs.create - Number(user.coins || 0)} more.`);
            this._adjustLocalCoins(user.id, -costs.create);
            const group = {
                id: "grp-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
                name,
                description: String(body.description || "").trim().slice(0, 240),
                subject: String(body.subject || "Technical Drawing").slice(0, 60),
                ownerId: user.id,
                entryFee: costs.entryFee,
                prizePool: 0,
                isPublic: false,
                status: "active",
                season: 1,
                seasonEndsAt: new Date(now.getTime() + 14 * DAY_MS).toISOString(),
                totalPoints: 0,
                members: [],
                payouts: [],
                createdAt: nowIso,
                updatedAt: nowIso
            };
            addMember(group, this.getCurrentUser() || user, "owner");
            store.groups.push(group);
            this.saveLocalGroupsStore(store);
            return done(`Group "${name}" created for ${costs.create} coins!`, { groupId: group.id });
        }

        if (action === "invite") {
            const group = findGroup(String(body.groupId || ""));
            if (!group || group.status !== "active") return fail("Group not found.");
            if (!memberOf(group, user.id)) return fail("Only group members can invite students.");
            const target = this._localFindUser(body.username);
            if (!target) return fail(`No student found with username "${String(body.username || "").trim()}".`);
            if (target.id === user.id) return fail("You cannot invite yourself.");
            if (memberOf(group, target.id)) return fail(`${target.name} is already a member of this group.`);
            if ((group.members || []).length >= 30) return fail("This group is full (30 members max).");
            if (store.invites.some(i => i.groupId === group.id && i.inviteeId === target.id && i.status === "pending")) {
                return fail(`An invitation is already waiting for ${target.name}.`);
            }
            if (Number(user.coins || 0) < costs.invite) return fail(`Inviting a student costs ${costs.invite} gold coins. You need ${costs.invite - Number(user.coins || 0)} more.`);
            this._adjustLocalCoins(user.id, -costs.invite);
            store.invites.push({ id: "inv-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8), groupId: group.id, inviterId: user.id, inviteeId: target.id, status: "pending", createdAt: nowIso });
            this.saveLocalGroupsStore(store);
            return done(`Invitation sent to ${target.name}. They pay the ${group.entryFee}-coin entry fee when they accept.`);
        }

        if (action === "make_public") {
            const group = findGroup(String(body.groupId || ""));
            if (!group) return fail("Group not found.");
            if (group.ownerId !== user.id) return fail("Only the group owner can make the group public.");
            if (group.isPublic) return done("This group is already public.");
            if (Number(user.coins || 0) < costs.makePublic) return fail(`Making a group public costs ${costs.makePublic} gold coins. You need ${costs.makePublic - Number(user.coins || 0)} more.`);
            this._adjustLocalCoins(user.id, -costs.makePublic);
            group.isPublic = true;
            group.updatedAt = nowIso;
            this.saveLocalGroupsStore(store);
            return done(`"${group.name}" is now public! It costs ${costs.makePublic} coins and any student can join by paying the entry fee.`);
        }

        if (action === "accept_invite") {
            const invite = store.invites.find(i => i.id === String(body.inviteId || ""));
            if (!invite || invite.inviteeId !== user.id) return fail("Invitation not found.");
            if (invite.status !== "pending") return fail("This invitation has already been handled.");
            const group = findGroup(invite.groupId);
            if (!group || group.status !== "active") return fail("This group is no longer active.");
            if (memberOf(group, user.id)) {
                invite.status = "accepted";
                invite.respondedAt = nowIso;
                this.saveLocalGroupsStore(store);
                return done(`You are already a member of ${group.name}.`, { groupId: group.id });
            }
            if ((group.members || []).length >= 30) return fail("This group is full (30 members max).");
            const fee = Math.max(0, Number(group.entryFee || 25));
            if (Number(user.coins || 0) < fee) return fail(`Joining this group costs ${fee} gold coins (added to the prize pool). You need ${fee - Number(user.coins || 0)} more.`);
            this._adjustLocalCoins(user.id, -fee);
            invite.status = "accepted";
            invite.respondedAt = nowIso;
            addMember(group, this.getCurrentUser() || user, "member");
            group.prizePool = Number(group.prizePool || 0) + fee;
            group.updatedAt = nowIso;
            this.saveLocalGroupsStore(store);
            return done(`You joined "${group.name}"! Entry fee paid: ${fee} coins added to the prize pool.`, { groupId: group.id });
        }

        if (action === "decline_invite") {
            const invite = store.invites.find(i => i.id === String(body.inviteId || ""));
            if (!invite || invite.inviteeId !== user.id || invite.status !== "pending") return fail("Invitation not found.");
            invite.status = "declined";
            invite.respondedAt = nowIso;
            this.saveLocalGroupsStore(store);
            return done("Invitation declined.");
        }

        if (action === "join") {
            const group = findGroup(String(body.groupId || ""));
            if (!group || group.status !== "active") return fail("Group not found.");
            if (!group.isPublic) return fail("This group is private. Ask a member to invite you.");
            if (memberOf(group, user.id)) return fail("You are already a member of this group.");
            if ((group.members || []).length >= 30) return fail("This group is full (30 members max).");
            const fee = Math.max(0, Number(group.entryFee || 25));
            if (Number(user.coins || 0) < fee) return fail(`Joining this group costs ${fee} gold coins (added to the prize pool). You need ${fee - Number(user.coins || 0)} more.`);
            this._adjustLocalCoins(user.id, -fee);
            addMember(group, this.getCurrentUser() || user, "member");
            group.prizePool = Number(group.prizePool || 0) + fee;
            group.updatedAt = nowIso;
            this.saveLocalGroupsStore(store);
            return done(`You joined "${group.name}"! Entry fee paid: ${fee} coins added to the prize pool.`, { groupId: group.id });
        }

        if (action === "leave") {
            const group = findGroup(String(body.groupId || ""));
            if (!group) return fail("Group not found.");
            const member = memberOf(group, user.id);
            if (!member) return fail("You are not a member of this group.");
            if (group.ownerId === user.id || member.role === "owner") return fail("Group owners cannot leave their own group.");
            group.members = (group.members || []).filter(m => m.studentId !== user.id);
            group.updatedAt = nowIso;
            this.saveLocalGroupsStore(store);
            return done(`You left "${group.name}". Entry fees already paid stay in the group prize pool.`);
        }

        if (action === "settle") {
            const group = findGroup(String(body.groupId || ""));
            if (!group) return fail("Group not found.");
            const caller = memberOf(group, user.id);
            if (!caller) return fail("Only group members can settle a season.");
            const seasonEnded = Boolean(group.seasonEndsAt && nowIso >= group.seasonEndsAt);
            if (!seasonEnded && caller.role !== "owner") return fail("The season is still running. Wait for it to end before settling.");
            if (!seasonEnded) {
                // Early settlement by the owner is allowed once somebody has actually played.
                const hasAttempts = (group.members || []).some(m => Number(m.attempts || 0) > 0);
                if (!hasAttempts) return fail("No group challenge attempts yet this season — nothing to settle.");
            }
            const season = Number(group.season || 1);
            const ranked = [...(group.members || [])].filter(m => Number(m.points || 0) > 0)
                .sort((a, b) => b.points - a.points || a.attempts - b.attempts || String(a.joinedAt).localeCompare(String(b.joinedAt)))
                .slice(0, 3);
            const pool = Math.max(0, Math.floor(Number(group.prizePool || 0)));
            const splits = ranked.length <= 1 ? [100] : ranked.length === 2 ? [70, 30] : [60, 25, 15];
            const amounts = ranked.length ? splits.map(pct => Math.floor((pool * pct) / 100)) : [];
            if (amounts.length) amounts[0] += pool - amounts.reduce((sum, v) => sum + v, 0);
            const payouts = [];
            ranked.forEach((m, index) => {
                const amount = amounts[index] || 0;
                const who = this._localFindUserById(m.studentId);
                const name = who ? (who.profile?.nickname || who.name) : (m.name || "Student");
                payouts.push({ season, rank: index + 1, points: Number(m.points || 0), amount, name, createdAt: nowIso });
                if (amount > 0) this._creditLocalCurrency(m.studentId, "coins", amount);
            });
            group.payouts = [...payouts, ...(group.payouts || [])].slice(0, 12);
            group.members.forEach(m => { m.points = 0; m.attempts = 0; });
            group.prizePool = 0;
            group.totalPoints = 0;
            group.season = season + 1;
            group.seasonEndsAt = new Date(now.getTime() + 14 * DAY_MS).toISOString();
            group.updatedAt = nowIso;
            this.saveLocalGroupsStore(store);
            const paid = payouts.filter(p => p.amount > 0);
            const summary = paid.length
                ? `Season ${season} settled: ${paid.map(p => `${p.name} +${p.amount} 🪙`).join(", ")}. Season ${group.season} has started!`
                : `Season ${season} settled. The prize pool was empty. Season ${group.season} has started!`;
            return done(summary, { settlement: { ok: true, season, nextSeason: group.season, prizePool: pool, payouts, newSeasonEndsAt: group.seasonEndsAt } });
        }

        return fail("Unknown group action.");
    },

    localLiveEventsList() {
        const list = this.readJSON("tm_liveEvents", []);
        return Array.isArray(list) ? list : [];
    },

    saveLocalLiveEventsList(list) {
        localStorage.setItem("tm_liveEvents", JSON.stringify(Array.isArray(list) ? list : []));
    },

    localLiveEventPhase(event, nowIso = new Date().toISOString()) {
        if (!event) return "ended";
        if (event.status === "cancelled") return "cancelled";
        if (event.status === "settled" || event.settledAt) return "settled";
        const startsAt = event.startsAt || event.starts_at || "";
        const endsAt = event.endsAt || event.ends_at || "";
        if (startsAt && nowIso < startsAt) return "upcoming";
        if (endsAt && nowIso < endsAt) return "live";
        return "ended";
    },

    getLocalLiveEventsState() {
        const user = this.getCurrentUser();
        const nowIso = new Date().toISOString();
        const events = this.localLiveEventsList().filter(e => e && e.status !== "cancelled").map(e => {
            const rewardType = e.rewardType === "coins" || e.reward_type === "coins" ? "coins" : "diamonds";
            const board = (Array.isArray(e.leaderboard) ? e.leaderboard : []).map((p, index) => ({
                studentId: p.studentId,
                name: p.name || "Student",
                avatar: p.avatar || "avatar1",
                frame: p.frame || "",
                title: p.title || "",
                points: Number(p.points || 0),
                attempts: Number(p.attempts || 0),
                joinedAt: p.joinedAt || "",
                rank: index + 1,
                payout: Number(p.payout || 0)
            }));
            const payouts = Array.isArray(e.payouts) ? e.payouts : [];
            const mine = board.find(p => p.studentId === user?.id) || null;
            const phase = this.localLiveEventPhase(e, nowIso);
            return {
                id: e.id,
                title: e.title || "Live event",
                description: e.description || "",
                subject: e.subject || "Technical Drawing",
                startsAt: e.startsAt || e.starts_at || "",
                endsAt: e.endsAt || e.ends_at || "",
                rewardType,
                rewardPool: Math.max(0, Number(e.rewardPool ?? e.reward_pool ?? 0)),
                maxAttempts: Math.max(1, Number(e.maxAttempts ?? e.max_attempts ?? 3)),
                status: e.status || "active",
                phase,
                settledAt: e.settledAt || "",
                createdAt: e.createdAt || "",
                updatedAt: e.updatedAt || "",
                participantCount: board.length,
                leaderboard: board.slice(0, 10),
                payouts,
                myEntry: mine ? {
                    points: mine.points,
                    attempts: mine.attempts,
                    rank: mine.rank,
                    payout: Number((payouts.find(p => p.studentId === user?.id) || {}).amount || 0)
                } : null
            };
        });
        const order = { live: 0, upcoming: 1, ended: 2, settled: 3, cancelled: 4 };
        events.sort((a, b) => (order[a.phase] ?? 9) - (order[b.phase] ?? 9) || String(a.startsAt).localeCompare(String(b.startsAt)));
        return { events, serverNow: nowIso };
    },

    localLiveEventAction(body) {
        const user = this.getCurrentUser();
        if (!user) return { success: false, error: "Please login again." };
        const action = String(body.action || "");
        if (action !== "enter") return { success: false, error: "Unknown live event action." };
        const eventId = String(body.eventId || "");
        const list = this.localLiveEventsList();
        const ev = list.find(e => e.id === eventId);
        if (!ev) return { success: false, error: "Live event not found." };
        const nowIso = new Date().toISOString();
        const phase = this.localLiveEventPhase(ev, nowIso);
        if (phase === "upcoming") return { success: false, error: "This live event has not started yet." };
        if (phase === "cancelled") return { success: false, error: "This live event was cancelled." };
        if (phase !== "live") return { success: false, error: "This live event has ended." };
        if (!Array.isArray(ev.leaderboard)) ev.leaderboard = [];
        if (!ev.leaderboard.some(p => p.studentId === user.id)) {
            ev.leaderboard.push({
                studentId: user.id,
                name: user.profile?.nickname || user.name || "Student",
                avatar: user.profile?.avatar || user.avatar || "avatar1",
                frame: this.getCosmetics(user).frame,
                title: this.getCosmetics(user).title,
                points: 0,
                attempts: 0,
                joinedAt: nowIso,
                payout: 0
            });
        }
        ev.leaderboard.forEach((p, index) => { p.rank = index + 1; });
        ev.participantCount = ev.leaderboard.length;
        ev.updatedAt = nowIso;
        this.saveLocalLiveEventsList(list);
        return {
            success: true,
            message: `You're in "${ev.title}"! Up to ${Math.max(1, Number(ev.maxAttempts || 3))} attempts count toward the leaderboard.`,
            eventId,
            user: this.getCurrentUser(),
            ...this.getLocalLiveEventsState()
        };
    },

    localSettleLiveEvent(eventId) {
        const list = this.localLiveEventsList();
        const ev = list.find(e => e.id === eventId);
        if (!ev) return { ok: false, error: "Live event not found." };
        if (ev.status === "cancelled") return { ok: false, error: "This event was cancelled." };
        if (ev.status === "settled" || ev.settledAt) {
            return { ok: true, alreadySettled: true, message: "This event was already settled.", ...this.getLocalLiveEventsState() };
        }
        const now = new Date();
        const nowIso = now.toISOString();
        const endsAt = ev.endsAt || ev.ends_at || "";
        if (endsAt && nowIso < endsAt) return { ok: false, error: "This event is still running." };
        const rewardType = ev.rewardType === "coins" || ev.reward_type === "coins" ? "coins" : "diamonds";
        const pool = Math.max(0, Math.floor(Number(ev.rewardPool ?? ev.reward_pool ?? 0)));
        const ranked = [...(Array.isArray(ev.leaderboard) ? ev.leaderboard : [])]
            .filter(p => Number(p.points || 0) > 0)
            .sort((a, b) => Number(b.points) - Number(a.points) || Number(a.attempts || 0) - Number(b.attempts || 0) || String(a.joinedAt || "").localeCompare(String(b.joinedAt || "")))
            .slice(0, 3);
        const splits = ranked.length <= 1 ? [100] : ranked.length === 2 ? [70, 30] : [60, 25, 15];
        const amounts = ranked.length ? splits.map(pct => Math.floor((pool * pct) / 100)) : [];
        if (amounts.length) amounts[0] += pool - amounts.reduce((sum, v) => sum + v, 0);
        const payouts = ranked.map((p, index) => {
            const amount = amounts[index] || 0;
            const payout = {
                studentId: p.studentId,
                name: p.name || "Student",
                rank: index + 1,
                points: Number(p.points || 0),
                rewardType,
                amount,
                createdAt: nowIso
            };
            if (amount > 0) this._creditLocalCurrency(p.studentId, rewardType, amount);
            return payout;
        });
        const payoutByStudent = new Map(payouts.map(p => [p.studentId, p.amount]));
        ev.leaderboard = (ev.leaderboard || []).map(p => ({ ...p, payout: payoutByStudent.get(p.studentId) || 0 }));
        ev.payouts = payouts;
        ev.status = "settled";
        ev.settledAt = nowIso;
        ev.updatedAt = nowIso;
        this.saveLocalLiveEventsList(list);
        const paid = payouts.filter(p => p.amount > 0);
        const message = paid.length
            ? `Event settled: ${paid.map(p => `${p.name} +${p.amount} ${rewardType === "coins" ? "coins" : "diamonds"}`).join(", ")}.`
            : "Event settled. No participants scored, so no rewards were paid.";
        return { ok: true, message, payouts, rewardType, ...this.getLocalLiveEventsState() };
    },

    // Applies a locally-saved quiz attempt to a group or live event using the
    // same rules as /api/score. Returns { groupResult, eventResult }.
    applyLocalQuizContext(body) {
        const user = this.getCurrentUser();
        const results = { groupResult: null, eventResult: null };
        if (!user || !body) return results;
        const nowIso = new Date().toISOString();
        const score = Math.max(0, Math.min(100, Math.round(Number(body.score) || 0)));
        const points = score + (score >= 100 ? 10 : 0);

        if (body.eventId) {
            const eventId = String(body.eventId);
            const fail = error => ({ applied: false, context: "event", eventId, error });
            const list = this.localLiveEventsList();
            const ev = list.find(e => e.id === eventId);
            if (!ev) { results.eventResult = fail("Live event not found."); return results; }
            const phase = this.localLiveEventPhase(ev, nowIso);
            if (ev.status === "cancelled") { results.eventResult = fail("This live event was cancelled."); return results; }
            if (ev.status === "settled" || ev.settledAt) { results.eventResult = fail("This live event has already ended."); return results; }
            if (phase === "upcoming") { results.eventResult = fail("This live event has not started yet."); return results; }
            if (phase !== "live") { results.eventResult = fail("This live event has ended."); return results; }
            if (!Array.isArray(ev.leaderboard)) ev.leaderboard = [];
            let entry = ev.leaderboard.find(p => p.studentId === user.id);
            if (!entry) {
                entry = {
                    studentId: user.id,
                    name: user.profile?.nickname || user.name || "Student",
                    avatar: user.profile?.avatar || user.avatar || "avatar1",
                    frame: this.getCosmetics(user).frame,
                    title: this.getCosmetics(user).title,
                    points: 0,
                    attempts: 0,
                    joinedAt: nowIso,
                    payout: 0
                };
                ev.leaderboard.push(entry);
            }
            const maxAttempts = Math.max(1, Number(ev.maxAttempts || 3));
            if (Number(entry.attempts || 0) >= maxAttempts) {
                results.eventResult = fail(`You have used all ${maxAttempts} attempt${maxAttempts === 1 ? "" : "s"} for this event.`);
                return results;
            }
            entry.points = Number(entry.points || 0) + points;
            entry.attempts = Number(entry.attempts || 0) + 1;
            ev.leaderboard.sort((a, b) => Number(b.points || 0) - Number(a.points || 0) || Number(a.attempts || 0) - Number(b.attempts || 0) || String(a.joinedAt || "").localeCompare(String(b.joinedAt || "")));
            ev.leaderboard.forEach((p, index) => { p.rank = index + 1; });
            ev.participantCount = ev.leaderboard.length;
            ev.updatedAt = nowIso;
            this.saveLocalLiveEventsList(list);
            results.eventResult = {
                applied: true,
                context: "event",
                eventId,
                eventTitle: ev.title,
                score,
                points,
                totalPoints: entry.points,
                attempts: entry.attempts,
                attemptsLeft: Math.max(0, maxAttempts - entry.attempts),
                rank: entry.rank || 1,
                rewardType: ev.rewardType === "coins" ? "coins" : "diamonds",
                rewardPool: Math.max(0, Number(ev.rewardPool || 0))
            };
            return results;
        }

        if (body.groupId) {
            const groupId = String(body.groupId);
            const fail = error => ({ applied: false, context: "group", groupId, error });
            const store = this.localGroupsStore();
            const group = store.groups.find(g => g.id === groupId);
            if (!group) { results.groupResult = fail("Group not found."); return results; }
            if (group.status !== "active") { results.groupResult = fail("This group is no longer active."); return results; }
            const member = (group.members || []).find(m => m.studentId === user.id);
            if (!member) { results.groupResult = fail("Join this group before playing its challenges."); return results; }
            if (group.seasonEndsAt && nowIso >= group.seasonEndsAt) {
                results.groupResult = fail("This season has ended. Ask the owner to settle the prize pool and start a new season.");
                return results;
            }
            member.points = Number(member.points || 0) + points;
            member.attempts = Number(member.attempts || 0) + 1;
            group.totalPoints = Number(group.totalPoints || 0) + points;
            group.updatedAt = nowIso;
            const ranked = [...(group.members || [])].sort((a, b) => Number(b.points || 0) - Number(a.points || 0) || Number(a.attempts || 0) - Number(b.attempts || 0) || String(a.joinedAt || "").localeCompare(String(b.joinedAt || "")));
            results.groupResult = {
                applied: true,
                context: "group",
                groupId,
                groupName: group.name,
                score,
                points,
                totalPoints: member.points,
                attempts: member.attempts,
                rank: ranked.findIndex(m => m.studentId === user.id) + 1
            };
            this.saveLocalGroupsStore(store);
        }
        return results;
    }
};
