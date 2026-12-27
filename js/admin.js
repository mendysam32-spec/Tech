/* ============================================================
   TECH MONSTER — ADMIN CONTROL ROOM
   Section-based, role-aware staff console.
   Preserves offline/local fallbacks and window.TMImpact.
   ============================================================ */
(() => {
    "use strict";

    const PAGE_SIZE = {
        questions: 8,
        notes: 6,
        events: 6,
        assignments: 6,
        certificates: 8,
        students: 10
    };
    const MAX_QUESTION_IMAGE_LENGTH = 600000;
    const THEME_KEY = "tm_adminTheme";
    const IMPACT_MASTERY_THRESHOLD = 60;
    const EVENT_TYPE_LABELS = {
        test_week: "Test Week",
        exam: "Exam",
        competition: "Competition",
        announcement: "Announcement"
    };

    const NAV_GROUPS = [
        {
            label: "Workspace",
            items: [
                { id: "overview", icon: "◈", label: "Overview", subtitle: "A quick snapshot of your workspace." },
                { id: "impact", icon: "📈", label: "Impact snapshot", subtitle: "Anonymous lifetime totals for grant applications and reports.", adminOnly: true }
            ]
        },
        {
            label: "Learning",
            items: [
                { id: "questions", icon: "❓", label: "Questions", subtitle: "Build and curate the question bank." },
                { id: "notes", icon: "📝", label: "Notes", subtitle: "Publish study notes to the student Library." },
                { id: "events", icon: "📅", label: "Events", subtitle: "Schedule test weeks, exams, competitions and announcements." },
                { id: "live-events", icon: "⚡", label: "Live Events", subtitle: "Create timed events that pay diamonds or coins from a prize pool.", adminOnly: true },
                { id: "assignments", icon: "🗂", label: "Assignments", subtitle: "Give work and review student submissions." }
            ]
        },
        {
            label: "People & reports",
            items: [
                { id: "students", icon: "🎓", label: "Students", subtitle: "Browse learner accounts, progress and access.", adminOnly: true },
                { id: "access", icon: "🔐", label: "Access", subtitle: "Control which subjects each student can use.", adminOnly: true },
                { id: "certificates", icon: "🏅", label: "Certificates", subtitle: "Approve, preview and print achievement certificates.", adminOnly: true },
                { id: "staff", icon: "👥", label: "Teachers", subtitle: "Add and manage teacher accounts.", adminOnly: true }
            ]
        },
        {
            label: "System",
            items: [
                { id: "settings", icon: "⚙️", label: "Settings", subtitle: "App behavior, subjects and device sync.", adminOnly: true }
            ]
        }
    ];

    const NAV_ITEMS = NAV_GROUPS.flatMap(group => group.items);
    const SECTION_META = Object.fromEntries(NAV_ITEMS.map(item => [item.id, item]));

    function defaultFilters() {
        return {
            questions: { search: "", subject: "", page: 1 },
            notes: { search: "", subject: "", page: 1 },
            events: { search: "", status: "all", subject: "", page: 1 },
            assignments: { search: "", status: "all", subject: "", page: 1 },
            certificates: { search: "", page: 1 },
            students: { search: "", class: "", sort: "best", page: 1 },
            teachers: { search: "" }
        };
    }

    const state = {
        session: null,
        isAdmin: false,
        active: false,
        currentSection: "overview",
        loading: false,
        sessionExpired: false,
        editing: { question: "", note: "", event: "", liveEvent: "", assignment: "", teacher: "" },
        filters: defaultFilters(),
        accessSelectedId: "",
        studentsTotal: 0,
        sources: {},
        approvalsError: false
    };

    let subjectsCache = [{ id: "technical-drawing", name: "Technical Drawing" }];
    let teachersCache = [];
    let questionsCache = [];
    let notesCache = [];
    let eventsCache = [];
    let liveEventsCache = [];
    let assignmentsCache = [];
    let studentsCache = [];
    let approvalsCache = [];
    let openModalApi = null;

    /* ---------- Small helpers ---------- */

    const $ = id => document.getElementById(id);

    function uid() {
        try {
            if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
        } catch (_) {}
        return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }

    function clampInt(value, min, max, fallback = min) {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, Math.floor(n)));
    }

    function isActiveFlag(value) {
        if (value === undefined || value === null || value === "") return true;
        if (typeof value === "string") return !["0", "false", "no"].includes(value.trim().toLowerCase());
        return Boolean(Number(value)) || value === true;
    }

    function truncate(text, max = 140) {
        const value = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
        return value.length > max ? `${value.slice(0, Math.max(0, max - 1))}…` : value;
    }

    function initials(name) {
        const parts = String(name || "Staff").trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return "?";
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }

    function displayName(user) {
        return String(user?.profile?.nickname || user?.name || user?.username || "Student").trim();
    }

    function debounce(fn, wait = 140) {
        let timer = null;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), wait);
        };
    }

    function setBtnBusy(btn, busy) {
        if (!btn) return;
        btn.classList.toggle("is-busy", Boolean(busy));
        btn.disabled = Boolean(busy);
        if (busy) btn.setAttribute("aria-busy", "true");
        else btn.removeAttribute("aria-busy");
    }

    function setInlineMessage(el, text, type = "muted") {
        if (!el) return;
        el.className = `adm-inline-msg is-${type}`;
        el.textContent = text || "";
    }

    async function tryRequest(promise) {
        try {
            return { ok: true, data: await promise };
        } catch (err) {
            if (handleAuthError(err)) return { ok: false, error: err, auth: true };
            return { ok: false, error: err };
        }
    }

    async function writeRequest(promise) {
        try {
            return { ok: true, data: await promise };
        } catch (err) {
            if (handleAuthError(err)) return { ok: false, error: err, auth: true };
            const status = Number((err && err.status) || 0);
            if (status >= 400 && status < 500) return { ok: false, error: err, clientError: true };
            return { ok: false, error: err, offline: true };
        }
    }

    function describeError(err, fallback = "Something went wrong.") {
        return (err && err.message) ? String(err.message) : fallback;
    }

    function readLocalJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            return parsed == null ? fallback : parsed;
        } catch (_) {
            return fallback;
        }
    }

    function writeLocalJson(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
    }

    /* ---------- Dates, CSV, downloads ---------- */

    function parseDate(value) {
        if (value === null || value === undefined || value === "") return null;
        if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
        if (typeof value === "number") {
            const d = new Date(value);
            return Number.isNaN(d.getTime()) ? null : d;
        }
        const raw = String(value).trim();
        if (!raw) return null;
        let normalized = raw;
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(raw)) normalized = `${raw.replace(" ", "T")}Z`;
        else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) normalized = `${raw}T00:00:00`;
        const d = new Date(normalized);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    function dateValue(value) {
        const d = parseDate(value);
        return d ? d.getTime() : 0;
    }

    function formatDate(value) {
        const d = parseDate(value);
        if (!d) return "—";
        return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    }

    function formatDateTime(value) {
        const d = parseDate(value);
        if (!d) return "—";
        return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    }

    function formatRelative(value) {
        const d = parseDate(value);
        if (!d) return "";
        const diff = Date.now() - d.getTime();
        if (diff < 0) return formatDate(value);
        const sec = Math.floor(diff / 1000);
        if (sec < 60) return "just now";
        const min = Math.floor(sec / 60);
        if (min < 60) return `${min}m ago`;
        const hours = Math.floor(min / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        if (days < 7) return `${days}d ago`;
        return formatDate(value);
    }

    function csvCell(value) {
        let text = String(value == null ? "" : value);
        if (/^[=+\-@]/.test(text)) text = `'${text}`;
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    function buildCsv(rows) {
        return rows.map(row => row.map(csvCell).join(",")).join("\r\n");
    }

    function downloadFile(filename, content, mime = "text/csv;charset=utf-8") {
        try {
            const blob = new Blob([content], { type: mime });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            // Keep the link briefly: some Electron/WebView builds cancel a
            // download if the anchor is removed in the same tick as the click.
            setTimeout(() => link.remove(), 500);
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            return true;
        } catch (_) {
            return false;
        }
    }

    /* ---------- Toasts & modals ---------- */

    const TOAST_ICONS = { success: "✓", error: "!", warning: "!", info: "i" };

    function dismissToast(toast) {
        if (!toast || toast.classList.contains("leaving")) return;
        clearTimeout(toast._timer);
        toast.classList.add("leaving");
        setTimeout(() => toast.remove(), 220);
    }

    function showToast(message, type = "info", title = "") {
        const stack = $("adminToastStack");
        if (!stack) return;
        while (stack.children.length >= 4) stack.firstElementChild.remove();
        const toast = document.createElement("div");
        toast.className = `admin-toast ${type}`;
        toast.setAttribute("role", type === "error" ? "alert" : "status");

        const icon = document.createElement("span");
        icon.className = "admin-toast-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = TOAST_ICONS[type] || "i";

        const body = document.createElement("div");
        body.className = "admin-toast-body";
        if (title) {
            const strong = document.createElement("strong");
            strong.textContent = title;
            body.appendChild(strong);
        }
        const text = document.createElement("span");
        text.textContent = String(message || "");
        body.appendChild(text);

        const close = document.createElement("button");
        close.type = "button";
        close.className = "admin-toast-close";
        close.setAttribute("aria-label", "Dismiss notification");
        close.textContent = "✕";
        close.addEventListener("click", () => dismissToast(toast));

        toast.append(icon, body, close);
        stack.appendChild(toast);
        const ttl = type === "error" ? 6500 : 4200;
        toast._timer = setTimeout(() => dismissToast(toast), ttl);
        toast.addEventListener("mouseenter", () => clearTimeout(toast._timer));
        toast.addEventListener("mouseleave", () => { toast._timer = setTimeout(() => dismissToast(toast), 1800); });
    }

    function modalFocusable(modal) {
        return [...modal.querySelectorAll('a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
            .filter(el => el.getClientRects().length > 0);
    }

    function openModal({ title, subtitle = "", body = "", size = "", actions = [], onClose = null }) {
        const root = $("adminModalRoot");
        if (!root) return null;
        if (openModalApi) {
            try { openModalApi.close(false); } catch (_) {}
        }
        const previousFocus = document.activeElement && typeof document.activeElement.focus === "function" ? document.activeElement : null;
        root.innerHTML = "";

        const backdrop = document.createElement("div");
        backdrop.className = "admin-modal-backdrop";
        const modal = document.createElement("div");
        modal.className = `admin-modal${size === "wide" ? " admin-modal-wide" : size === "sm" ? " admin-modal-sm" : ""}`;
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.tabIndex = -1;
        const titleId = `adminModalTitle_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        modal.setAttribute("aria-labelledby", titleId);

        const head = document.createElement("div");
        head.className = "admin-modal-head";
        head.innerHTML = `<div><h3 id="${titleId}">${Storage.escapeHTML(title || "")}</h3>${subtitle ? `<p>${Storage.escapeHTML(subtitle)}</p>` : ""}</div>`;
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "admin-modal-close";
        closeBtn.setAttribute("aria-label", "Close dialog");
        closeBtn.innerHTML = "&times;";
        head.appendChild(closeBtn);

        const bodyEl = document.createElement("div");
        bodyEl.className = "admin-modal-body";
        if (body instanceof Node) bodyEl.appendChild(body);
        else bodyEl.innerHTML = String(body || "");

        modal.appendChild(head);
        modal.appendChild(bodyEl);

        const api = { root, backdrop, modal, bodyEl, closed: false, close: null };

        const onKeyDown = event => {
            if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                api.close();
                return;
            }
            if (event.key !== "Tab") return;
            const focusables = modalFocusable(modal);
            if (!focusables.length) {
                event.preventDefault();
                modal.focus();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === modal)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        api.close = (restoreFocus = true) => {
            if (api.closed) return;
            api.closed = true;
            document.removeEventListener("keydown", onKeyDown, true);
            if (backdrop.parentNode) backdrop.remove();
            document.body.classList.remove("admin-modal-open");
            if (openModalApi === api) openModalApi = null;
            if (typeof onClose === "function") {
                try { onClose(); } catch (_) {}
            }
            if (restoreFocus && previousFocus && previousFocus.isConnected) {
                try { previousFocus.focus({ preventScroll: true }); } catch (_) {}
            }
        };

        closeBtn.addEventListener("click", () => api.close());
        backdrop.addEventListener("mousedown", event => {
            if (event.target === backdrop) api.close();
        });

        if (actions.length) {
            const foot = document.createElement("div");
            foot.className = "admin-modal-foot";
            actions.forEach(action => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = action.className || "adm-btn adm-btn-ghost";
                btn.textContent = action.label || "OK";
                if (action.disabled) btn.disabled = true;
                if (action.autofocus) btn.dataset.modalAutofocus = "1";
                btn.addEventListener("click", async () => {
                    if (btn.classList.contains("is-busy")) return;
                    if (typeof action.onClick === "function") {
                        const keepBusy = action.closeOnClick === false;
                        if (keepBusy) {
                            btn.classList.add("is-busy");
                            btn.disabled = true;
                        }
                        try {
                            const result = action.onClick(api);
                            if (result && typeof result.then === "function") {
                                if (!keepBusy) {
                                    btn.classList.add("is-busy");
                                    btn.disabled = true;
                                }
                                await result;
                            }
                        } catch (_) {
                            // Keep the dialog usable if an action throws.
                        } finally {
                            if (!api.closed) {
                                btn.classList.remove("is-busy");
                                if (!action.disabled) btn.disabled = false;
                            }
                        }
                    }
                    if (action.closeOnClick !== false) api.close();
                });
                foot.appendChild(btn);
            });
            modal.appendChild(foot);
        }

        root.appendChild(backdrop);
        backdrop.appendChild(modal);
        document.body.classList.add("admin-modal-open");
        openModalApi = api;
        document.addEventListener("keydown", onKeyDown, true);

        setTimeout(() => {
            const auto = modal.querySelector("[data-modal-autofocus]");
            const target = auto || modalFocusable(modal)[0] || modal;
            try { target.focus({ preventScroll: true }); } catch (_) {}
        }, 20);

        return api;
    }

    function confirmDialog({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = true }) {
        return new Promise(resolve => {
            let settled = false;
            const finish = value => {
                if (settled) return;
                settled = true;
                resolve(Boolean(value));
            };
            openModal({
                title,
                size: "sm",
                body: `<p style="margin:0;font-size:.9rem;line-height:1.55;color:var(--adm-text);">${Storage.escapeHTML(message || "")}</p>`,
                actions: [
                    { label: cancelLabel, className: "adm-btn adm-btn-ghost", autofocus: true, onClick: () => finish(false) },
                    { label: confirmLabel, className: `adm-btn ${danger ? "adm-btn-danger" : "adm-btn-primary"}`, onClick: () => finish(true) }
                ],
                onClose: () => finish(false)
            });
        });
    }

    /* ---------- Theme, connection & sync status ---------- */

    function applyTheme(theme) {
        const dark = theme === "dark";
        document.body.classList.toggle("admin-dark", dark);
        const btn = $("adminThemeToggle");
        if (btn) {
            btn.textContent = dark ? "☀️" : "🌙";
            const label = dark ? "Switch to light mode" : "Switch to dark mode";
            btn.title = label;
            btn.setAttribute("aria-label", label);
            btn.setAttribute("aria-pressed", String(dark));
        }
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", dark ? "#070d1b" : "#2563eb");
    }

    function initTheme() {
        let theme = "light";
        try {
            const saved = localStorage.getItem(THEME_KEY);
            if (saved === "dark" || saved === "light") theme = saved;
            else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) theme = "dark";
        } catch (_) {}
        applyTheme(theme);
    }

    function toggleTheme() {
        const dark = !document.body.classList.contains("admin-dark");
        applyTheme(dark ? "dark" : "light");
        try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch (_) {}
    }

    function pendingSyncCount() {
        try {
            return window.Sync && typeof Sync.queue === "function" ? Sync.queue().length : 0;
        } catch (_) {
            return 0;
        }
    }

    function endpointLabel() {
        try {
            const value = String(API.remoteBase || API.base || "/api");
            return /^https?:/i.test(value) ? new URL(value).host : value;
        } catch (_) {
            return "/api";
        }
    }

    function renderSyncTiles() {
        const box = $("adminSyncTiles");
        if (!box) return;
        const online = navigator.onLine !== false;
        const pending = pendingSyncCount();
        let status = {};
        try { status = window.Sync && typeof Sync.getStatus === "function" ? Sync.getStatus() : {}; } catch (_) {}
        const lastAttempt = status.lastAttempt ? formatRelative(status.lastAttempt) : "Never";
        const lastError = status.lastError ? String(status.lastError) : "";
        box.innerHTML = `
            <div class="admin-sync-tile"><span>Connection</span><strong>${online ? "Online" : "Offline"}</strong></div>
            <div class="admin-sync-tile"><span>Pending changes</span><strong>${pending}</strong></div>
            <div class="admin-sync-tile"><span>Last sync attempt</span><strong>${Storage.escapeHTML(lastAttempt)}</strong></div>
            <div class="admin-sync-tile"><span>Cloud endpoint</span><strong>${Storage.escapeHTML(endpointLabel())}</strong></div>`;
        const note = $("settingsSyncNote");
        if (note) {
            note.textContent = lastError
                ? `Last sync error: ${lastError}. Queued changes stay on this device until they can be sent.`
                : (pending
                    ? "Staff edits made offline are queued and sent automatically when a connection returns."
                    : "No pending changes. Staff edits go straight to the cloud while online.");
        }
    }

    function renderOverviewSyncNote() {
        const el = $("overviewSyncNote");
        if (!el) return;
        const pending = pendingSyncCount();
        const online = navigator.onLine !== false;
        if (!online) {
            el.textContent = pending
                ? `You're offline. ${pending} change${pending === 1 ? "" : "s"} waiting to sync when you reconnect.`
                : "You're offline. Edits made now are saved on this device and queued for sync.";
        } else if (pending) {
            el.textContent = `${pending} change${pending === 1 ? "" : "s"} waiting to sync. They'll be sent automatically when the connection allows.`;
        } else {
            el.textContent = "All changes are synced. Use Refresh to pull the latest data from the cloud.";
        }
    }

    function updateConnectionStatus(announce = false) {
        const online = navigator.onLine !== false;
        const pill = $("adminConnection");
        if (pill) {
            pill.textContent = online ? "Online" : "Offline";
            pill.classList.toggle("offline", !online);
            pill.title = online ? "Connected to the internet" : "Offline — changes are queued for sync";
        }
        renderSyncTiles();
        renderOverviewSyncNote();
        if (announce) {
            showToast(
                online ? "You're back online." : "You're offline. Changes will be saved locally and queued.",
                online ? "success" : "warning"
            );
        }
    }

    /* ---------- Mobile sidebar ---------- */

    function openSidebar() {
        document.body.classList.add("admin-sidebar-open");
        const btn = $("adminMenuToggle");
        if (btn) btn.setAttribute("aria-expanded", "true");
        const overlay = $("adminOverlay");
        if (overlay) overlay.setAttribute("aria-hidden", "false");
        const active = document.querySelector(".admin-nav-item.active") || $("adminSidebarClose");
        if (active) setTimeout(() => { try { active.focus({ preventScroll: true }); } catch (_) {} }, 90);
    }

    function closeSidebar(restoreFocus = false) {
        const wasOpen = document.body.classList.contains("admin-sidebar-open");
        document.body.classList.remove("admin-sidebar-open");
        const btn = $("adminMenuToggle");
        if (btn) btn.setAttribute("aria-expanded", "false");
        const overlay = $("adminOverlay");
        if (overlay) overlay.setAttribute("aria-hidden", "true");
        if (restoreFocus && wasOpen && btn) {
            try { btn.focus({ preventScroll: true }); } catch (_) {}
        }
    }

    /* ---------- Session & auth state ---------- */

    function clearSessionCaches() {
        subjectsCache = [{ id: "technical-drawing", name: "Technical Drawing" }];
        teachersCache = [];
        questionsCache = [];
        notesCache = [];
        eventsCache = [];
        liveEventsCache = [];
        assignmentsCache = [];
        studentsCache = [];
        approvalsCache = [];
        state.editing = { question: "", note: "", event: "", liveEvent: "", assignment: "", teacher: "" };
        state.filters = defaultFilters();
        state.accessSelectedId = "";
        state.studentsTotal = 0;
        state.sources = {};
        state.approvalsError = false;
    }

    function handleAuthError(err) {
        if (Number(err && err.status) === 401) {
            expireSession();
            return true;
        }
        return false;
    }

    function expireSession() {
        if (state.sessionExpired) return;
        state.sessionExpired = true;
        state.active = false;
        state.session = null;
        try { localStorage.removeItem("tm_staffToken"); } catch (_) {}
        try { Storage.setAdminSession(null); } catch (_) {}
        clearSessionCaches();
        if (openModalApi) { try { openModalApi.close(false); } catch (_) {} }
        renderAuthState();
        showToast("Your staff session expired. Please sign in again.", "warning");
    }

    function logout() {
        try { localStorage.removeItem("tm_staffToken"); } catch (_) {}
        try { Storage.setAdminSession(null); } catch (_) {}
        clearSessionCaches();
        state.active = false;
        state.session = null;
        window.location.href = "index.html";
    }

    function renderAuthState() {
        const session = Storage.getAdminSession();
        const token = localStorage.getItem("tm_staffToken");
        const active = Boolean(session && token && !state.sessionExpired);
        state.active = active;
        const login = $("adminLoginPanel");
        const shell = $("adminShell");
        if (login) login.hidden = active;
        if (shell) shell.hidden = !active;

        if (!active) {
            state.session = null;
            state.isAdmin = false;
            document.title = "Control Room | Tech Monster";
            const title = $("adminSectionTitle");
            if (title) title.textContent = "Overview";
            const sub = $("adminSectionSubtitle");
            if (sub) sub.textContent = "Staff access required.";
            const nav = $("adminNav");
            if (nav) nav.innerHTML = "";
            closeSidebar(false);
            if (openModalApi) { try { openModalApi.close(false); } catch (_) {} }
            return;
        }

        state.session = session;
        state.isAdmin = session.role === "admin";
        const name = session.name || session.username || "Staff";
        const nameEl = $("adminIdentityName");
        if (nameEl) nameEl.textContent = name;
        const roleEl = $("adminIdentityRole");
        if (roleEl) {
            roleEl.textContent = state.isAdmin ? "Admin" : "Teacher";
            roleEl.classList.toggle("teacher", !state.isAdmin);
        }
        const avatarEl = $("adminIdentityAvatar");
        if (avatarEl) avatarEl.textContent = initials(name);
        document.querySelectorAll("[data-admin-only]:not(.admin-section)").forEach(el => {
            el.hidden = !state.isAdmin;
        });
        buildNav();
        updateSectionChrome();
    }

    /* ---------- Navigation ---------- */

    function isSectionAllowed(id) {
        const meta = SECTION_META[id];
        return Boolean(meta && (!meta.adminOnly || state.isAdmin));
    }

    function buildNav() {
        const nav = $("adminNav");
        if (!nav) return;
        nav.innerHTML = "";
        NAV_GROUPS.forEach(group => {
            const items = group.items.filter(item => !item.adminOnly || state.isAdmin);
            if (!items.length) return;
            const label = document.createElement("div");
            label.className = "admin-nav-group";
            label.textContent = group.label;
            nav.appendChild(label);
            items.forEach(item => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "admin-nav-item";
                btn.dataset.section = item.id;
                btn.innerHTML = `<span class="admin-nav-icon" aria-hidden="true">${item.icon}</span><span class="admin-nav-label">${Storage.escapeHTML(item.label)}</span>`;
                btn.addEventListener("click", () => navigateToSection(item.id));
                nav.appendChild(btn);
            });
        });
    }

    function markActiveNav(sectionId) {
        document.querySelectorAll(".admin-nav-item").forEach(btn => {
            const active = btn.dataset.section === sectionId;
            btn.classList.toggle("active", active);
            if (active) btn.setAttribute("aria-current", "page");
            else btn.removeAttribute("aria-current");
        });
    }

    function overviewSubtitle() {
        if (!state.session) return "";
        return state.isAdmin
            ? "Signed in as admin · full workspace access"
            : `Signed in as ${state.session.name || "teacher"} · ${state.session.subject || "your subject"}`;
    }

    function updateSectionChrome() {
        const id = isSectionAllowed(state.currentSection) ? state.currentSection : "overview";
        const meta = SECTION_META[id] || SECTION_META.overview;
        const title = $("adminSectionTitle");
        if (title) title.textContent = meta.label;
        const sub = $("adminSectionSubtitle");
        if (sub) sub.textContent = id === "overview" ? overviewSubtitle() : meta.subtitle;
        document.title = `${meta.label} | Tech Monster Control Room`;
    }

    function parseHashSection() {
        const hash = String(location.hash || "").replace(/^#\/?/, "").split(/[?&]/)[0];
        return SECTION_META[hash] && isSectionAllowed(hash) ? hash : "overview";
    }

    function navigateToSection(sectionId, options = {}) {
        if (!state.active) return;
        const id = isSectionAllowed(sectionId) ? sectionId : "overview";
        state.currentSection = id;
        markActiveNav(id);
        document.querySelectorAll(".admin-section").forEach(section => {
            const sectionIdValue = section.dataset.section || "";
            section.hidden = sectionIdValue !== id || !isSectionAllowed(sectionIdValue);
        });
        updateSectionChrome();
        try {
            history.replaceState(null, "", `${location.pathname}${location.search}#${id}`);
        } catch (_) {}
        closeSidebar(false);
        renderSection(id);
        if (!options.initial && !options.focusId) {
            // Jump to the top immediately so switching sections never animates
            // past content the user is trying to read.
            try { window.scrollTo(0, 0); } catch (_) {}
        }
        if (options.focusId) {
            const target = $(options.focusId);
            if (target) {
                setTimeout(() => {
                    try { target.focus({ preventScroll: true }); } catch (_) {}
                    const card = target.closest(".admin-card") || target;
                    if (card && typeof card.scrollIntoView === "function") {
                        card.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                }, 50);
            }
        }
    }

    function renderSection(id) {
        switch (id) {
            case "impact": renderImpact(); break;
            case "questions": renderQuestions(); break;
            case "notes": renderNotes(); break;
            case "events": renderEvents(); break;
            case "live-events": {
                if (!state.editing.liveEvent) setDefaultLiveEventTimes();
                renderLiveEvents();
                break;
            }
            case "assignments": renderAssignments(); break;
            case "certificates": renderCertificateControls(); renderApprovals(); break;
            case "students": renderStudentsSection(); break;
            case "access": renderAccessSection(); break;
            case "staff": renderTeachers(); break;
            case "settings": renderSettingsSection(); break;
            case "overview":
            default: renderOverview(); break;
        }
    }

    /* ---------- Data normalization ---------- */

    function inSessionScope(item) {
        if (state.isAdmin) return true;
        const subject = String(state.session?.subject || "").toLowerCase();
        return !subject || String(item?.subject || "").toLowerCase() === subject;
    }

    function scopedQuestions() { return questionsCache.filter(inSessionScope); }
    function scopedNotes() { return notesCache.filter(inSessionScope); }
    function scopedEvents() { return eventsCache.filter(inSessionScope); }
    function scopedAssignments() { return assignmentsCache.filter(inSessionScope); }

    function normalizeQuestion(q) {
        const options = Array.isArray(q?.options) ? q.options.map(option => String(option == null ? "" : option)) : [];
        while (options.length < 4) options.push("");
        return {
            id: q?.id || uid(),
            subject: q?.subject || "Technical Drawing",
            topic: q?.topic || "General",
            question: q?.question || "",
            image: q?.image || "",
            options: options.slice(0, 4),
            correct: clampInt(q?.correct, 0, 3, 0),
            explanation: q?.explanation || "",
            created_by: q?.created_by || "",
            created_at: q?.created_at || q?.createdAt || "",
            updated_at: q?.updated_at || q?.updatedAt || q?.created_at || ""
        };
    }

    function normalizeNote(note) {
        return {
            id: note?.id || uid(),
            subject: note?.subject || "Technical Drawing",
            title: note?.title || "",
            content: note?.content || "",
            created_by: note?.created_by || "",
            created_at: note?.created_at || note?.createdAt || "",
            updated_at: note?.updated_at || note?.updatedAt || note?.created_at || ""
        };
    }

    function normalizeEvent(event) {
        const rawIds = event?.question_ids;
        const questionIds = typeof rawIds === "string" ? rawIds : JSON.stringify(Array.isArray(rawIds) ? rawIds : []);
        return {
            id: event?.id || uid(),
            title: event?.title || "",
            type: EVENT_TYPE_LABELS[event?.type] ? event.type : "announcement",
            subject: event?.subject || "Technical Drawing",
            description: event?.description || "",
            prize: event?.prize || "",
            question_ids: questionIds,
            active: isActiveFlag(event?.active) ? 1 : 0,
            created_by: event?.created_by || "",
            created_at: event?.created_at || event?.createdAt || "",
            updated_at: event?.updated_at || event?.updatedAt || event?.created_at || ""
        };
    }

    function parseQuestionIds(value) {
        if (Array.isArray(value)) return value.map(item => String(item || "").trim()).filter(Boolean);
        const raw = String(value || "").trim();
        if (!raw) return [];
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed.map(item => String(item || "").trim()).filter(Boolean);
        } catch (_) {}
        return raw.split(/[\s,]+/).map(item => item.trim()).filter(Boolean);
    }

    function splitQuestionIdText(value) {
        return String(value || "").split(/[\s,]+/).map(item => item.trim()).filter(Boolean);
    }

    function normalizeAssignment(assignment) {
        const submissions = Array.isArray(assignment?.submissions)
            ? assignment.submissions.map(sub => ({
                student_name: sub?.student_name || "Student",
                answer: sub?.answer || "",
                submitted_at: sub?.submitted_at || sub?.submittedAt || ""
            }))
            : [];
        return {
            id: assignment?.id || uid(),
            title: assignment?.title || "",
            subject: assignment?.subject || "Technical Drawing",
            instructions: assignment?.instructions || "",
            active: isActiveFlag(assignment?.active) ? 1 : 0,
            created_by: assignment?.created_by || "",
            created_at: assignment?.created_at || assignment?.createdAt || "",
            updated_at: assignment?.updated_at || assignment?.updatedAt || assignment?.created_at || "",
            submissions_count: Math.max(Number(assignment?.submissions_count || 0), submissions.length),
            submissions
        };
    }

    function submissionCount(assignment) {
        return Math.max(Number(assignment?.submissions_count || 0), Array.isArray(assignment?.submissions) ? assignment.submissions.length : 0);
    }

    /* ---------- Data loading ---------- */

    async function loadSubjects() {
        const res = await tryRequest(API.adminSubjects());
        if (res.ok && Array.isArray(res.data?.subjects) && res.data.subjects.length) {
            const list = res.data.subjects
                .filter(item => item && item.name)
                .map(item => ({ id: item.id || String(item.name).toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: String(item.name) }));
            if (list.length) subjectsCache = list;
        }
        if (!subjectsCache.some(item => item.name === "Technical Drawing")) {
            subjectsCache.unshift({ id: "technical-drawing", name: "Technical Drawing" });
        }
    }

    async function loadConfig() {
        const res = await tryRequest(API.adminConfig());
        if (res.ok) {
            const config = res.data?.config || Storage.getAppConfig();
            Storage.saveAppConfig(config);
            hydrateConfigForm(config);
        } else {
            hydrateConfigForm(Storage.getAppConfig());
        }
    }

    async function loadTeachers() {
        if (!state.isAdmin) { teachersCache = []; return; }
        const res = await tryRequest(API.adminTeachers());
        if (res.ok) {
            teachersCache = (res.data?.teachers || []).map(teacher => ({
                id: teacher.id || uid(),
                name: teacher.name || "",
                username: teacher.username || "",
                subject: teacher.subject || "Technical Drawing"
            }));
            persistTeachers();
        } else if (!res.auth) {
            teachersCache = (Storage.getTeachers() || []).map(teacher => ({
                id: teacher.id || uid(),
                name: teacher.name || "",
                username: teacher.username || "",
                subject: teacher.subject || "Technical Drawing"
            }));
        }
    }

    async function loadQuestions() {
        const res = await tryRequest(API.adminQuestions());
        if (res.ok) {
            questionsCache = (res.data?.questions || []).map(normalizeQuestion);
            state.sources.questions = "cloud";
        } else if (!res.auth) {
            questionsCache = (Storage.getCustomQuestions() || []).map(normalizeQuestion);
            state.sources.questions = "local";
        }
    }

    async function loadNotes() {
        const res = await tryRequest(API.adminNotes());
        if (res.ok) {
            notesCache = (res.data?.notes || []).map(normalizeNote);
            state.sources.notes = "cloud";
            writeLocalJson("tm_adminNotes", notesCache);
        } else if (!res.auth) {
            const local = readLocalJson("tm_adminNotes", []);
            notesCache = (Array.isArray(local) ? local : []).map(normalizeNote);
            state.sources.notes = "local";
        }
    }

    async function loadStudents() {
        if (!state.isAdmin) { studentsCache = []; return; }
        const res = await tryRequest(API.adminStudents({ limit: 1000 }));
        if (res.ok) {
            const list = Array.isArray(res.data?.students) ? res.data.students : [];
            studentsCache = list.map(student => Storage.normalizeUser(student));
            state.studentsTotal = Math.max(Number(res.data?.total || 0), studentsCache.length);
            state.sources.students = "cloud";
        } else if (!res.auth) {
            const local = (Storage.getUsers() || []).map(user => Storage.normalizeUser(user));
            studentsCache = local;
            state.studentsTotal = local.length;
            state.sources.students = "local";
        }
    }

    async function loadApprovals() {
        if (!state.isAdmin) { approvalsCache = []; return; }
        const res = await tryRequest(API.adminCertificates());
        if (res.ok) {
            approvalsCache = Array.isArray(res.data?.approvals) ? res.data.approvals : [];
            state.sources.approvals = "cloud";
            state.approvalsError = false;
        } else if (!res.auth && state.sources.approvals !== "local") {
            state.sources.approvals = "unavailable";
            state.approvalsError = true;
        }
    }

    async function loadEvents() {
        const res = await tryRequest(API.adminEvents());
        if (res.ok) {
            eventsCache = (res.data?.events || []).map(normalizeEvent);
            state.sources.events = "cloud";
            writeLocalJson("tm_events", eventsCache);
        } else if (!res.auth) {
            const local = readLocalJson("tm_events", []);
            eventsCache = (Array.isArray(local) ? local : []).map(normalizeEvent);
            state.sources.events = "local";
        }
    }

    async function loadAdminLiveEvents() {
        if (!state.isAdmin) { liveEventsCache = []; return; }
        const res = await tryRequest(API.adminLiveEvents());
        if (res.ok) {
            liveEventsCache = (Array.isArray(res.data?.events) ? res.data.events : []).map(normalizeAdminLiveEvent);
            state.sources.liveEvents = "cloud";
        } else if (!res.auth) {
            const local = (Storage.localLiveEventsList ? Storage.localLiveEventsList() : []);
            liveEventsCache = (Array.isArray(local) ? local : []).map(normalizeAdminLiveEvent);
            state.sources.liveEvents = "local";
        }
    }

    async function loadAssignments() {
        const res = await tryRequest(API.adminAssignments());
        if (res.ok) {
            assignmentsCache = (res.data?.assignments || []).map(normalizeAssignment);
            state.sources.assignments = "cloud";
            writeLocalJson("tm_assignments", assignmentsCache);
        } else if (!res.auth) {
            const local = readLocalJson("tm_assignments", []);
            assignmentsCache = (Array.isArray(local) ? local : []).map(normalizeAssignment);
            state.sources.assignments = "local";
        }
    }

    async function loadAllData() {
        if (state.loading) return;
        state.loading = true;
        try {
            const tasks = [loadSubjects(), loadConfig(), loadQuestions(), loadNotes(), loadEvents(), loadAssignments()];
            if (state.isAdmin) tasks.push(loadTeachers(), loadStudents(), loadApprovals(), loadAdminLiveEvents());
            await Promise.allSettled(tasks);
        } finally {
            state.loading = false;
        }
    }

    function renderAll() {
        fillSubjectSelects();
        renderOverview();
        renderImpact();
        renderQuestions();
        renderNotes();
        renderEvents();
        renderLiveEvents();
        renderAssignments();
        renderCertificateControls();
        renderApprovals();
        renderStudentsSection();
        renderAccessSection();
        renderTeachers();
        renderSubjects();
        renderSyncTiles();
    }

    async function refreshData(trigger = null) {
        if (state.loading) return;
        const topBtn = $("adminRefresh");
        if (topBtn) setBtnBusy(topBtn, true);
        if (trigger) setBtnBusy(trigger, true);
        try {
            await loadAllData();
            if (!state.active) return;
            renderAll();
            updateSectionChrome();
            if (state.currentSection === "settings") renderSettingsSection();
            if (state.currentSection === "overview") renderOverview();
            showToast("Dashboard refreshed.", "success");
        } finally {
            if (state.active) {
                if (topBtn) setBtnBusy(topBtn, false);
                if (trigger) setBtnBusy(trigger, false);
            }
        }
    }

    async function flushSyncNow() {
        const btn = $("flushSyncBtn");
        if (!window.Sync || typeof Sync.flush !== "function") {
            showToast("Sync is not available on this device.", "warning");
            return;
        }
        if (navigator.onLine === false) {
            showToast("You're offline. Reconnect before syncing.", "warning");
            renderSyncTiles();
            renderOverviewSyncNote();
            return;
        }
        setBtnBusy(btn, true);
        try {
            const result = await Sync.flush();
            if (result && result.busy) {
                showToast("A sync is already running. Try again in a moment.", "info");
                return;
            }
            const flushed = Number(result?.flushed || 0);
            const pending = Number(result?.pending || 0);
            if (flushed > 0) {
                showToast(`Synced ${flushed} change${flushed === 1 ? "" : "s"}.${pending ? ` ${pending} still pending.` : ""}`, "success");
                await loadAllData();
                if (state.active) {
                    renderAll();
                    updateSectionChrome();
                }
            } else if (pending > 0) {
                showToast(`${pending} change${pending === 1 ? "" : "s"} still waiting to sync. They stay queued for the next attempt.`, "warning");
            } else {
                showToast("Nothing is waiting to sync.", "info");
            }
        } finally {
            if (state.active) setBtnBusy(btn, false);
            renderSyncTiles();
            renderOverviewSyncNote();
        }
    }

    /* ---------- Shared select & config helpers ---------- */

    const FILTER_SUBJECT_KEYS = {
        questionFilterSubject: "questions",
        noteFilterSubject: "notes",
        eventFilterSubject: "events",
        assignmentFilterSubject: "assignments"
    };

    function ensureSelectValue(select, value) {
        if (!select || value === undefined || value === null || value === "") return;
        const text = String(value);
        if (![...select.options].some(option => option.value === text)) {
            const option = document.createElement("option");
            option.value = text;
            option.textContent = text;
            select.appendChild(option);
        }
        select.value = text;
    }

    function fillSubjectSelects() {
        const ids = ["teacherSubject", "questionSubject", "noteSubject", "certificateSubject", "eventSubject", "liveEventSubject", "assignmentSubject", ...Object.keys(FILTER_SUBJECT_KEYS)];
        ids.forEach(id => {
            const select = $(id);
            if (!select) return;
            const isFilter = Boolean(FILTER_SUBJECT_KEYS[id]);
            const current = select.value;
            select.innerHTML = "";
            if (isFilter) {
                const all = document.createElement("option");
                all.value = "";
                all.textContent = "All subjects";
                select.appendChild(all);
            }
            subjectsCache.forEach(subject => {
                const option = document.createElement("option");
                option.value = subject.name;
                option.textContent = subject.name;
                select.appendChild(option);
            });
            if (!select.options.length) {
                const fallback = document.createElement("option");
                fallback.value = "Technical Drawing";
                fallback.textContent = "Technical Drawing";
                select.appendChild(fallback);
            }
            if (current && [...select.options].some(option => option.value === current)) select.value = current;
            else if (!isFilter) ensureSelectValue(select, defaultFormSubject());
        });

        const session = Storage.getAdminSession() || state.session;
        const isTeacher = session?.role === "teacher";
        ["questionSubject", "noteSubject", "eventSubject", "assignmentSubject"].forEach(id => {
            const select = $(id);
            if (!select) return;
            select.disabled = isTeacher;
            if (isTeacher) ensureSelectValue(select, session?.subject || "Technical Drawing");
        });

        const teacherSubject = $("teacherSubject");
        if (teacherSubject) {
            teacherSubject.disabled = false;
            if (!teacherSubject.value && teacherSubject.options.length) teacherSubject.selectedIndex = 0;
        }

        Object.entries(FILTER_SUBJECT_KEYS).forEach(([id, key]) => {
            const select = $(id);
            if (select) state.filters[key].subject = select.value || "";
        });
    }

    function hydrateConfigForm(config = Storage.getAppConfig()) {
        const setValue = (id, value) => {
            const el = $(id);
            if (el) el.value = value;
        };
        setValue("configAppName", config.appName || "Tech Monster");
        setValue("configCertificateTitle", config.certificateTitle || "Certificate of Achievement");
        setValue("configPassingScore", config.passingScore || 70);
        setValue("configAnnouncement", config.announcement || "");
    }

    /* ---------- Overview ---------- */

    function kpiHtml({ icon, label, value, sub, goto }) {
        const esc = Storage.escapeHTML;
        return `<button class="admin-kpi" type="button" data-goto="${esc(goto)}">
            <span class="admin-kpi-top"><span class="admin-kpi-icon" aria-hidden="true">${esc(icon)}</span><span class="admin-kpi-label">${esc(label)}</span></span>
            <span class="admin-kpi-value">${esc(value)}</span>
            <span class="admin-kpi-sub">${esc(sub)}</span>
        </button>`;
    }

    function quickActionHtml({ icon, label, goto, focus = "" }) {
        const esc = Storage.escapeHTML;
        return `<button class="admin-quick-btn" type="button" data-goto="${esc(goto)}"${focus ? ` data-focus="${esc(focus)}"` : ""}>
            <span aria-hidden="true">${esc(icon)}</span><span>${esc(label)}</span>
        </button>`;
    }

    function renderOverview() {
        if (!state.session) return;
        const name = state.session.name || "there";
        const hour = new Date().getHours();
        const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
        const greetingEl = $("overviewGreeting");
        if (greetingEl) greetingEl.textContent = `${greeting}, ${name}`;
        const sub = $("overviewSub");
        if (sub) {
            sub.textContent = state.isAdmin
                ? "You're managing the full Tech Monster workspace. Here's the latest across every subject."
                : `You're managing ${state.session.subject || "your subject"}. Here's the latest in your workspace.`;
        }

        const qs = scopedQuestions();
        const ns = scopedNotes();
        const es = scopedEvents();
        const as = scopedAssignments();
        const liveEvents = es.filter(event => isActiveFlag(event.active));
        const openAssignments = as.filter(assignment => isActiveFlag(assignment.active));
        const totalSubmissions = as.reduce((sum, assignment) => sum + submissionCount(assignment), 0);
        const activeStudents = studentsCache.filter(user => Number(user.totalQuizzes || 0) > 0).length;
        const restrictedStudents = studentsCache.filter(user => Array.isArray(Storage.normalizeAllowedSubjects(user.allowedSubjects))).length;
        const withDiagrams = qs.filter(question => question.image).length;
        const approvedCerts = approvalsCache.filter(approval => isActiveFlag(approval.approved)).length;

        let kpis = "";
        if (state.isAdmin) {
            kpis += kpiHtml({ icon: "🎓", label: "Students", value: String(state.studentsTotal || studentsCache.length), sub: `${activeStudents} active · ${restrictedStudents} restricted`, goto: "students" });
            kpis += kpiHtml({ icon: "❓", label: "Questions", value: String(qs.length), sub: `${withDiagrams} with diagram${withDiagrams === 1 ? "" : "s"}`, goto: "questions" });
            kpis += kpiHtml({ icon: "📝", label: "Notes", value: String(ns.length), sub: "Published notes", goto: "notes" });
            kpis += kpiHtml({ icon: "📅", label: "Live events", value: String(liveEvents.length), sub: `${es.length - liveEvents.length} ended`, goto: "events" });
            kpis += kpiHtml({ icon: "🗂", label: "Open assignments", value: String(openAssignments.length), sub: `${totalSubmissions} submission${totalSubmissions === 1 ? "" : "s"}`, goto: "assignments" });
            kpis += state.approvalsError
                ? kpiHtml({ icon: "🏅", label: "Certificates", value: "-", sub: "Approval history unavailable", goto: "certificates" })
                : kpiHtml({ icon: "🏅", label: "Certificates", value: String(approvedCerts), sub: `${approvalsCache.length} approval record${approvalsCache.length === 1 ? "" : "s"}`, goto: "certificates" });
            kpis += kpiHtml({ icon: "👥", label: "Teachers", value: String(teachersCache.length), sub: "Staff accounts", goto: "staff" });
        } else {
            kpis += kpiHtml({ icon: "❓", label: "Questions", value: String(qs.length), sub: `${withDiagrams} with diagram${withDiagrams === 1 ? "" : "s"}`, goto: "questions" });
            kpis += kpiHtml({ icon: "📝", label: "Notes", value: String(ns.length), sub: "Published notes", goto: "notes" });
            kpis += kpiHtml({ icon: "📅", label: "Live events", value: String(liveEvents.length), sub: `${es.length - liveEvents.length} ended`, goto: "events" });
            kpis += kpiHtml({ icon: "🗂", label: "Open assignments", value: String(openAssignments.length), sub: `${as.length - openAssignments.length} closed`, goto: "assignments" });
            kpis += kpiHtml({ icon: "📥", label: "Submissions", value: String(totalSubmissions), sub: "Across your assignments", goto: "assignments" });
        }
        const kpiBox = $("overviewKpis");
        if (kpiBox) kpiBox.innerHTML = kpis;

        let quick = "";
        quick += quickActionHtml({ icon: "❓", label: "Add question", goto: "questions", focus: "questionTopicInput" });
        quick += quickActionHtml({ icon: "📝", label: "Add note", goto: "notes", focus: "noteTitle" });
        quick += quickActionHtml({ icon: "📅", label: "Publish event", goto: "events", focus: "eventTitle" });
        quick += quickActionHtml({ icon: "🗂", label: "Give assignment", goto: "assignments", focus: "assignmentTitle" });
        if (state.isAdmin) {
            quick += quickActionHtml({ icon: "⚡", label: "Create live event", goto: "live-events", focus: "liveEventTitle" });
            quick += quickActionHtml({ icon: "🎓", label: "Manage students", goto: "students" });
            quick += quickActionHtml({ icon: "🏅", label: "Approve certificate", goto: "certificates" });
            quick += quickActionHtml({ icon: "👥", label: "Add teacher", goto: "staff", focus: "teacherName" });
        } else {
            quick += quickActionHtml({ icon: "📥", label: "Review submissions", goto: "assignments" });
        }
        const quickBox = $("overviewQuickActions");
        if (quickBox) quickBox.innerHTML = quick;

        const activityBox = $("overviewActivity");
        if (activityBox) {
            const esc = Storage.escapeHTML;
            const items = [];
            qs.forEach(question => items.push({ icon: "❓", title: question.topic || truncate(question.question, 60), meta: `Question · ${question.subject}`, date: dateValue(question.updated_at || question.created_at), goto: "questions" }));
            ns.forEach(note => items.push({ icon: "📝", title: note.title, meta: `Note · ${note.subject}`, date: dateValue(note.updated_at || note.created_at), goto: "notes" }));
            es.forEach(event => items.push({ icon: "📅", title: event.title || "Untitled event", meta: `Event · ${event.subject}`, date: dateValue(event.updated_at || event.created_at), goto: "events" }));
            as.forEach(assignment => items.push({ icon: "🗂", title: assignment.title || "Untitled assignment", meta: `Assignment · ${assignment.subject}`, date: dateValue(assignment.updated_at || assignment.created_at), goto: "assignments" }));
            items.sort((a, b) => b.date - a.date);
            const recent = items.slice(0, 6);
            activityBox.innerHTML = recent.length
                ? recent.map(item => `<button class="admin-activity-item" type="button" data-goto="${esc(item.goto)}">
                        <span class="admin-activity-icon" aria-hidden="true">${esc(item.icon)}</span>
                        <span class="admin-activity-copy"><strong>${esc(item.title || "Untitled")}</strong><small>${esc(item.meta)}</small></span>
                        <span class="admin-activity-time">${esc(item.date ? formatRelative(item.date) : "")}</span>
                    </button>`).join("")
                : `<div class="adm-empty" style="grid-column:1/-1"><strong>Nothing here yet</strong>Add a question, note, event or assignment and it will show up here.</div>`;
        }
        renderOverviewSyncNote();
    }

    /* ============================================================
       PILOT IMPACT SNAPSHOT
       Aggregate, anonymous totals from student records for grant
       applications, school reports and funder updates. No names or
       usernames are included in the exports.
       ============================================================ */

    function impactPct(correct, total) {
        return total > 0 ? Math.round((correct / total) * 100) : 0;
    }

    function impactDayDiff(value, now = new Date()) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return null;
        const then = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.round((today - then) / 86400000);
    }

    function topicEntriesForUser(user) {
        const stats = user && user.topicStats;
        const entries = [];
        if (!stats || typeof stats !== "object") return entries;
        const values = Object.values(stats);
        const perSubject = values.some(v => v && typeof v === "object" && !("correct" in v || "total" in v));
        const pushCell = (subject, topic, cell) => {
            const correct = Number(cell && cell.correct || 0);
            const total = Number(cell && cell.total || 0);
            if (total > 0) entries.push({ subject: String(subject || "General"), topic: String(topic || "General"), correct, total });
        };
        if (perSubject) {
            Object.keys(stats).forEach(subject => {
                const topics = stats[subject] || {};
                Object.keys(topics).forEach(topic => pushCell(subject, topic, topics[topic]));
            });
        } else {
            Object.keys(stats).forEach(topic => pushCell("Technical Drawing", topic, stats[topic]));
        }
        return entries;
    }

    function buildImpactModel(students, now = new Date()) {
        const list = (Array.isArray(students) ? students : []).map(student => {
            try { return Storage.normalizeUser(student); } catch (_) { return student || {}; }
        });
        const active = list.filter(user => Number(user.totalQuizzes || 0) > 0);
        const onboarded = list.filter(user => user.profile && user.profile.tutorialDone);
        const sum = (items, getter) => items.reduce((total, item) => total + Number(getter(item) || 0), 0);
        const totalQuizzes = sum(list, user => user.totalQuizzes);
        const totalXp = sum(list, user => user.xp);
        const totalCoins = sum(list, user => user.coins);
        const avgBestScore = active.length ? Math.round(sum(active, user => user.bestScore) / active.length) : 0;
        const avgQuizzesPerActive = active.length ? Math.round((totalQuizzes / active.length) * 10) / 10 : 0;
        const streaks = list.map(user => Number(user.streak || 0));
        const activeInLast = days => list.filter(user => {
            const diff = impactDayDiff(user.lastPlayedDate, now);
            return diff !== null && diff >= 0 && diff < days;
        }).length;

        const subjects = new Map();
        const topics = new Map();
        let answers = 0;
        let correct = 0;
        list.forEach(user => {
            const seenSubjects = new Set();
            const seenTopics = new Set();
            topicEntriesForUser(user).forEach(entry => {
                answers += entry.total;
                correct += entry.correct;
                let subject = subjects.get(entry.subject);
                if (!subject) {
                    subject = { subject: entry.subject, students: 0, correct: 0, total: 0 };
                    subjects.set(entry.subject, subject);
                }
                if (!seenSubjects.has(entry.subject)) {
                    subject.students += 1;
                    seenSubjects.add(entry.subject);
                }
                subject.correct += entry.correct;
                subject.total += entry.total;

                const topicKey = `${entry.subject}::${entry.topic}`;
                let topic = topics.get(topicKey);
                if (!topic) {
                    topic = { subject: entry.subject, topic: entry.topic, students: 0, correct: 0, total: 0 };
                    topics.set(topicKey, topic);
                }
                if (!seenTopics.has(topicKey)) {
                    topic.students += 1;
                    seenTopics.add(topicKey);
                }
                topic.correct += entry.correct;
                topic.total += entry.total;
            });
        });

        const subjectRows = [...subjects.values()]
            .map(row => ({ ...row, accuracy: impactPct(row.correct, row.total) }))
            .sort((a, b) => b.total - a.total || a.subject.localeCompare(b.subject));
        const topicRows = [...topics.values()]
            .map(row => {
                const accuracy = impactPct(row.correct, row.total);
                return {
                    ...row,
                    accuracy,
                    status: accuracy >= IMPACT_MASTERY_THRESHOLD ? "strong" : (accuracy >= 45 ? "developing" : "needs support")
                };
            })
            .sort((a, b) => b.total - a.total || a.topic.localeCompare(b.topic));

        return {
            generatedAt: now,
            dateKey: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
            totalStudents: list.length,
            activeStudents: active.length,
            onboardedStudents: onboarded.length,
            startedPct: list.length ? Math.round((active.length / list.length) * 100) : 0,
            quizzes: totalQuizzes,
            answers,
            correct,
            accuracy: impactPct(correct, answers),
            totalXp,
            totalCoins,
            avgBestScore,
            avgQuizzesPerActive,
            withStreak: streaks.filter(value => value > 0).length,
            longestStreak: streaks.length ? Math.max(...streaks) : 0,
            active7: activeInLast(7),
            active30: activeInLast(30),
            subjects: subjectRows,
            topics: topicRows,
            strongTopics: topicRows.filter(row => row.status === "strong").length,
            supportTopics: topicRows.filter(row => row.status === "needs support").sort((a, b) => a.accuracy - b.accuracy || b.total - a.total).slice(0, 6)
        };
    }

    function buildImpactSummary(model) {
        const m = model;
        const lines = [
            `Tech Monster — Pilot Impact Snapshot (${m.dateKey})`,
            "Operator: S&P Group, The Gambia",
            "",
            `Students on record: ${m.totalStudents}`,
            `Active students (completed at least 1 quiz): ${m.activeStudents} (${m.startedPct}%)`,
            `Students who completed the welcome tour: ${m.onboardedStudents}`,
            `Quizzes completed: ${m.quizzes}`,
            `Questions answered (quiz topic data): ${m.answers} (accuracy ${m.accuracy}%)`,
            `Average best score (active students): ${m.avgBestScore}%`,
            `Average quizzes per active student: ${m.avgQuizzesPerActive}`,
            `Students with an active streak: ${m.withStreak} (longest current streak: ${m.longestStreak} day${m.longestStreak === 1 ? "" : "s"})`,
            `Active in the last 7 days: ${m.active7}`,
            `Active in the last 30 days: ${m.active30}`,
            `Topics practised: ${m.topics.length} (${m.strongTopics} at ${IMPACT_MASTERY_THRESHOLD}%+ accuracy)`,
            `XP earned in total: ${m.totalXp}`,
            `Coins earned in total: ${m.totalCoins}`
        ];
        if (m.subjects.length) {
            lines.push("", "By subject:");
            m.subjects.forEach(s => lines.push(`- ${s.subject}: ${s.students} student${s.students === 1 ? "" : "s"}, ${s.total} answers, ${s.accuracy}% accuracy`));
        }
        if (m.supportTopics.length) {
            lines.push("", "Topics needing support:");
            m.supportTopics.forEach(t => lines.push(`- ${t.subject} — ${t.topic}: ${t.accuracy}% (${t.total} answers)`));
        }
        return lines.join("\n");
    }

    function buildImpactCsv(model) {
        const m = model;
        const rows = [
            ["section", "field", "value"],
            ["summary", "generated_at", m.dateKey],
            ["summary", "students_total", m.totalStudents],
            ["summary", "students_active", m.activeStudents],
            ["summary", "students_onboarded", m.onboardedStudents],
            ["summary", "quizzes_completed", m.quizzes],
            ["summary", "questions_answered", m.answers],
            ["summary", "accuracy_pct", m.accuracy],
            ["summary", "avg_best_score_pct", m.avgBestScore],
            ["summary", "avg_quizzes_per_active_student", m.avgQuizzesPerActive],
            ["summary", "students_with_streak", m.withStreak],
            ["summary", "longest_current_streak_days", m.longestStreak],
            ["summary", "active_last_7_days", m.active7],
            ["summary", "active_last_30_days", m.active30],
            ["summary", "topics_practised", m.topics.length],
            ["summary", "topics_strong", m.strongTopics],
            ["summary", "total_xp", m.totalXp],
            ["summary", "total_coins", m.totalCoins],
            [],
            ["subject", "students", "questions_answered", "accuracy_pct"],
            ...m.subjects.map(s => [s.subject, s.students, s.total, s.accuracy]),
            [],
            ["subject", "topic", "students", "questions_answered", "accuracy_pct", "status"],
            ...m.topics.map(t => [t.subject, t.topic, t.students, t.total, t.accuracy, t.status])
        ];
        return rows.map(row => row.map(csvCell).join(",")).join("\r\n");
    }

    // Preserve the public reporting API used by tests and external tools.
    window.TMImpact = {
        buildModel: buildImpactModel,
        buildSummary: buildImpactSummary,
        buildCsv: buildImpactCsv
    };

    function renderImpact() {
        const body = $("impactBody");
        if (!body) return;
        const esc = Storage.escapeHTML;
        const model = buildImpactModel(studentsCache);
        body.dataset.students = String(model.totalStudents);
        if (!model.totalStudents) {
            body.innerHTML = `<div class="adm-empty"><strong>No student records yet</strong>Once students sign in and complete quizzes, their anonymous totals will appear here for grant applications and school reports.</div>`;
            return;
        }
        const tile = (value, label, sub = "") => `
            <div class="impact-tile">
                <div class="impact-value">${esc(value)}</div>
                <div class="impact-label">${esc(label)}</div>
                ${sub ? `<div class="impact-sub">${esc(sub)}</div>` : ""}
            </div>`;
        const statusClass = status => status === "strong" ? "strong" : (status === "developing" ? "developing" : "support");

        const subjectTable = model.subjects.length
            ? `<div class="impact-table-wrap"><table class="impact-table" id="impactSubjectTable">
                    <thead><tr><th>Subject</th><th class="num">Students</th><th class="num">Answers</th><th class="num">Accuracy</th></tr></thead>
                    <tbody>${model.subjects.map(s => `<tr><td>${esc(s.subject)}</td><td class="num">${s.students}</td><td class="num">${s.total}</td><td class="num">${s.accuracy}%</td></tr>`).join("")}</tbody>
                </table></div>`
            : `<p class="small text-muted mb-0">Subject-level topic data will appear after students complete standard quizzes.</p>`;

        const supportList = model.supportTopics.length
            ? `<div class="impact-table-wrap"><table class="impact-table" id="impactSupportTable">
                    <thead><tr><th>Subject</th><th>Topic</th><th class="num">Answers</th><th class="num">Accuracy</th><th>Status</th></tr></thead>
                    <tbody>${model.supportTopics.map(t => `<tr><td>${esc(t.subject)}</td><td>${esc(t.topic)}</td><td class="num">${t.total}</td><td class="num">${t.accuracy}%</td><td><span class="impact-pill ${statusClass(t.status)}">${esc(t.status)}</span></td></tr>`).join("")}</tbody>
                </table></div>`
            : `<p class="small text-muted mb-0">No topics below 50% accuracy yet.</p>`;

        body.innerHTML = `
            <div class="impact-grid">
                ${tile(model.totalStudents, "Students on record", `${model.onboardedStudents} finished the welcome tour`)}
                ${tile(model.activeStudents, "Active students", `${model.startedPct}% completed at least 1 quiz`)}
                ${tile(model.quizzes, "Quizzes completed", `${model.avgQuizzesPerActive} per active student`)}
                ${tile(`${model.accuracy}%`, "Answer accuracy", `${model.answers} answers recorded`)}
                ${tile(`${model.avgBestScore}%`, "Average best score", "Active students")}
                ${tile(model.withStreak, "Students on a streak", `Longest: ${model.longestStreak} day${model.longestStreak === 1 ? "" : "s"}`)}
                ${tile(model.active7, "Active in last 7 days", `${model.active30} in last 30 days`)}
                ${tile(model.strongTopics, `Topics at ${IMPACT_MASTERY_THRESHOLD}%+`, `${model.topics.length} topics practised`)}
            </div>
            <div class="impact-section-title">By subject</div>
            ${subjectTable}
            <div class="impact-section-title">Topics needing support</div>
            ${supportList}
            <p class="impact-note mb-0">Lifetime totals from synced student records — no names or usernames included. Questions answered and accuracy come from normal quiz topic results (past papers and the welcome tour practice round are not counted).</p>
        `;
    }

    function downloadImpactCsv() {
        const message = $("impactMessage");
        const model = buildImpactModel(studentsCache);
        if (!model.totalStudents) {
            setInlineMessage(message, "No student records to export yet.", "muted");
            return;
        }
        const filename = `tech-monster-impact-${model.dateKey}.csv`;
        const ok = downloadFile(filename, buildImpactCsv(model));
        if (ok) setInlineMessage(message, `CSV ready: ${filename} (anonymous aggregate totals only).`, "success");
        else setInlineMessage(message, "Could not create the CSV on this device.", "error");
    }

    async function copyImpactSummary() {
        const message = $("impactMessage");
        const model = buildImpactModel(studentsCache);
        if (!model.totalStudents) {
            setInlineMessage(message, "No student records to summarise yet.", "muted");
            return;
        }
        const text = buildImpactSummary(model);
        let copied = false;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                copied = true;
            }
        } catch (_) {}
        if (!copied) {
            try {
                const area = document.createElement("textarea");
                area.value = text;
                area.setAttribute("readonly", "");
                area.style.position = "fixed";
                area.style.opacity = "0";
                document.body.appendChild(area);
                area.select();
                copied = document.execCommand("copy");
                area.remove();
            } catch (_) {}
        }
        setInlineMessage(
            message,
            copied ? "Grant summary copied — paste it into your application or report." : "Could not copy automatically. Use Download CSV instead.",
            copied ? "success" : "error"
        );
    }

    /* ---------- Pagination helpers ---------- */

    function paginate(items, page, size) {
        const total = items.length;
        const pages = Math.max(1, Math.ceil(total / size));
        const current = Math.min(Math.max(1, Number(page) || 1), pages);
        const start = (current - 1) * size;
        const slice = items.slice(start, start + size);
        return {
            items: slice,
            total,
            pages,
            page: current,
            from: total ? start + 1 : 0,
            to: total ? start + slice.length : 0
        };
    }

    function renderPager(container, paged, onChange) {
        if (!container) return;
        if (!paged.total) {
            container.innerHTML = "";
            return;
        }
        const esc = Storage.escapeHTML;
        container.innerHTML = `<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-page="prev" ${paged.page <= 1 ? "disabled" : ""} aria-label="Previous page">← Prev</button><span class="adm-pager-info">Page ${paged.page} of ${paged.pages}</span><button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-page="next" ${paged.page >= paged.pages ? "disabled" : ""} aria-label="Next page">Next →</button>`;
        const prev = container.querySelector('[data-page="prev"]');
        const next = container.querySelector('[data-page="next"]');
        if (prev) prev.addEventListener("click", () => onChange(paged.page - 1));
        if (next) next.addEventListener("click", () => onChange(paged.page + 1));
        container.setAttribute("aria-label", `Pagination, page ${esc(paged.page)} of ${paged.pages}`);
    }

    function renderListFooter(container, paged, noun, onChange) {
        if (!container) return;
        if (!paged.total) {
            container.innerHTML = "";
            return;
        }
        const esc = Storage.escapeHTML;
        const plural = paged.total === 1 ? noun : `${noun}s`;
        container.innerHTML = `<span>Showing ${paged.from}–${paged.to} of ${paged.total} ${esc(plural)}</span><div class="adm-pager"></div>`;
        renderPager(container.querySelector(".adm-pager"), paged, onChange);
    }

    /* ---------- Questions ---------- */

    function updateQuestionDiagramPreview(src = "") {
        const preview = $("questionDiagramPreview");
        if (!preview) return;
        const value = String(src || "").trim();
        if (!value) {
            preview.innerHTML = "<span>No diagram</span>";
            return;
        }
        preview.innerHTML = `<img src="${Storage.escapeHTML(value)}" alt="Question diagram preview">`;
        const img = preview.querySelector("img");
        if (img) img.addEventListener("error", () => { preview.innerHTML = "<span>Preview unavailable</span>"; }, { once: true });
    }

    function resizeQuestionDiagram(file, maxSize = 720, quality = 0.82) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const reader = new FileReader();
            reader.onload = () => { img.src = reader.result; };
            reader.onerror = reject;
            img.onload = () => {
                try {
                    const canvas = document.createElement("canvas");
                    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
                    canvas.width = Math.round(img.width * scale);
                    canvas.height = Math.round(img.height * scale);
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    resolve(canvas.toDataURL("image/jpeg", quality));
                } catch (err) {
                    reject(err);
                }
            };
            img.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    async function handleQuestionDiagramUpload(event) {
        const input = event.target;
        const file = input.files && input.files[0];
        if (!file) return;
        const imageInput = $("questionImageInput");
        if (!imageInput) return;
        const originalPlaceholder = imageInput.placeholder;
        imageInput.placeholder = "Preparing uploaded diagram…";
        try {
            let dataUrl = await resizeQuestionDiagram(file);
            if (dataUrl.length > MAX_QUESTION_IMAGE_LENGTH - 8000) {
                dataUrl = await resizeQuestionDiagram(file, 480, 0.68);
            }
            if (dataUrl.length > MAX_QUESTION_IMAGE_LENGTH - 8000) throw new Error("Diagram is still too large after compression.");
            imageInput.value = dataUrl;
            imageInput.placeholder = "Diagram uploaded into this question";
            updateQuestionDiagramPreview(dataUrl);
            showToast("Diagram ready — save the question to keep it.", "info");
        } catch (_) {
            imageInput.placeholder = originalPlaceholder || "Optional: images/2025/q10.png or upload";
            showToast("Could not prepare that diagram. Try a smaller PNG or JPG image.", "error");
        } finally {
            try { input.value = ""; } catch (_) {}
        }
    }

    function collectQuestion() {
        return {
            subject: $("questionSubject").value || "Technical Drawing",
            topic: $("questionTopicInput").value.trim(),
            question: $("questionTextInput").value.trim(),
            image: $("questionImageInput").value.trim(),
            options: [0, 1, 2, 3].map(index => $(`option${index}`).value.trim()),
            correct: Number($("correctOption").value),
            explanation: $("questionExplanation").value.trim()
        };
    }

    async function saveQuestion(event) {
        event.preventDefault();
        const btn = $("questionSubmitBtn");
        if (btn && btn.classList.contains("is-busy")) return;
        const question = collectQuestion();
        if (!question.subject || !question.topic || !question.question || question.options.some(option => !option) || !question.explanation) {
            showToast("Please fill in the subject, topic, question, all four options and the explanation.", "warning");
            return;
        }
        if (question.image.length > MAX_QUESTION_IMAGE_LENGTH) {
            showToast("That diagram is too large. Upload a smaller image or use an image path.", "warning");
            return;
        }
        const editingId = state.editing.question;
        setBtnBusy(btn, true);
        const res = await writeRequest(editingId
            ? API.adminQuestions("PUT", { id: editingId, question })
            : API.adminQuestions("POST", { question }));
        if (!state.active) return;
        setBtnBusy(btn, false);
        if (res.clientError) {
            showToast(describeError(res.error, "Could not save the question."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        const savedId = editingId || res.data?.id || uid();
        if (editingId) {
            questionsCache = questionsCache.map(existing => existing.id === editingId
                ? { ...existing, ...question, id: editingId, updated_at: nowIso }
                : existing);
        } else {
            questionsCache.unshift({
                ...question,
                id: savedId,
                created_by: state.session?.name || "",
                created_at: nowIso,
                updated_at: nowIso
            });
        }
        try { Storage.saveCustomQuestions(questionsCache); } catch (_) {}
        state.filters.questions.page = 1;
        resetQuestionForm();
        renderOverview();
        showToast(
            savedLocally
                ? (editingId ? "Question updated on this device (cloud unavailable)." : "Question added on this device (cloud unavailable).")
                : (editingId ? "Question updated." : "Question added."),
            savedLocally ? "warning" : "success"
        );
    }

    function loadQuestionIntoForm(question) {
        state.editing.question = question.id;
        fillSubjectSelects();
        ensureSelectValue($("questionSubject"), question.subject || "Technical Drawing");
        $("questionTopicInput").value = question.topic || "";
        $("questionTextInput").value = question.question || "";
        $("questionImageInput").value = question.image || "";
        $("questionImageInput").placeholder = "Optional: images/2025/q10.png or upload";
        updateQuestionDiagramPreview(question.image || "");
        (question.options || []).slice(0, 4).forEach((option, index) => {
            const input = $(`option${index}`);
            if (input) input.value = option || "";
        });
        for (let index = (question.options || []).length; index < 4; index++) {
            const input = $(`option${index}`);
            if (input) input.value = "";
        }
        $("correctOption").value = String(clampInt(question.correct, 0, 3, 0));
        $("questionExplanation").value = question.explanation || "";
        const fileInput = $("questionDiagramFile");
        if (fileInput) fileInput.value = "";
        $("questionFormTitle").textContent = "Edit question";
        $("questionSubmitBtn").textContent = "Save Question";
        $("cancelQuestionEdit").hidden = false;
        renderQuestions();
        const form = $("questionForm");
        const card = form ? form.closest(".admin-card") : null;
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
        try { $("questionTopicInput").focus({ preventScroll: true }); } catch (_) {}
    }

    function resetQuestionForm() {
        state.editing.question = "";
        const form = $("questionForm");
        if (form) form.reset();
        const fileInput = $("questionDiagramFile");
        if (fileInput) fileInput.value = "";
        const imageInput = $("questionImageInput");
        if (imageInput) imageInput.placeholder = "Optional: images/2025/q10.png or upload";
        updateQuestionDiagramPreview("");
        fillSubjectSelects();
        ensureSelectValue($("questionSubject"), defaultFormSubject());
        $("questionFormTitle").textContent = "Add a question";
        $("questionSubmitBtn").textContent = "Add Question";
        $("cancelQuestionEdit").hidden = true;
        renderQuestions();
    }

    async function duplicateQuestion(question, btn) {
        setBtnBusy(btn, true);
        const copy = {
            subject: question.subject,
            topic: `${question.topic || "General"} (copy)`.slice(0, 80),
            question: question.question,
            image: question.image || "",
            options: [...(question.options || [])].slice(0, 4),
            correct: Number(question.correct || 0),
            explanation: question.explanation || ""
        };
        const res = await writeRequest(API.adminQuestions("POST", { question: copy }));
        if (!state.active) return;
        setBtnBusy(btn, false);
        if (res.clientError) {
            showToast(describeError(res.error, "Could not duplicate the question."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const newId = res.data?.id || uid();
        const nowIso = new Date().toISOString();
        questionsCache.unshift({
            ...copy,
            id: newId,
            created_by: state.session?.name || "",
            created_at: nowIso,
            updated_at: nowIso
        });
        try { Storage.saveCustomQuestions(questionsCache); } catch (_) {}
        renderQuestions();
        renderOverview();
        showToast(savedLocally ? "Question duplicated on this device (cloud unavailable)." : "Question duplicated.", savedLocally ? "warning" : "success");
    }

    async function deleteQuestion(question, btn) {
        const ok = await confirmDialog({
            title: "Delete this question?",
            message: `"${truncate(question.question || question.topic, 100)}" will be removed from the question bank for every student. This cannot be undone.`,
            confirmLabel: "Delete question",
            danger: true
        });
        if (!ok) return;
        setBtnBusy(btn, true);
        const res = await writeRequest(API.adminQuestions("DELETE", { id: question.id }));
        if (!state.active) return;
        setBtnBusy(btn, false);
        if (res.clientError) {
            showToast(describeError(res.error, "Could not delete the question."), "error");
            return;
        }
        const savedLocally = !res.ok;
        questionsCache = questionsCache.filter(item => item.id !== question.id);
        try { Storage.saveCustomQuestions(questionsCache); } catch (_) {}
        if (state.editing.question === question.id) resetQuestionForm();
        else renderQuestions();
        renderOverview();
        showToast(savedLocally ? "Question removed on this device (cloud unavailable)." : "Question deleted.", savedLocally ? "warning" : "success");
    }

    function handleQuestionListClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const question = questionsCache.find(item => item.id === btn.dataset.id);
        if (!question) return;
        if (btn.dataset.action === "edit") loadQuestionIntoForm(question);
        else if (btn.dataset.action === "duplicate") duplicateQuestion(question, btn);
        else if (btn.dataset.action === "delete") deleteQuestion(question, btn);
    }

    function updateQuestionSearch() {
        state.filters.questions.search = $("questionSearch").value;
        state.filters.questions.page = 1;
        renderQuestions();
    }

    function updateQuestionFilterSubject() {
        state.filters.questions.subject = $("questionFilterSubject").value || "";
        state.filters.questions.page = 1;
        renderQuestions();
    }

    function clearQuestionFilters() {
        state.filters.questions = { search: "", subject: "", page: 1 };
        const search = $("questionSearch");
        if (search) search.value = "";
        const filter = $("questionFilterSubject");
        if (filter) filter.value = "";
        renderQuestions();
    }

    function renderQuestions() {
        const list = $("customQuestionList");
        if (!list) return;
        const esc = Storage.escapeHTML;
        const scoped = scopedQuestions();
        const f = state.filters.questions;
        const search = f.search.trim().toLowerCase();
        const filtered = scoped.filter(question => {
            if (f.subject && question.subject !== f.subject) return false;
            if (!search) return true;
            return [question.topic, question.question, question.explanation, question.subject, ...(question.options || [])]
                .some(value => String(value || "").toLowerCase().includes(search));
        });
        const paged = paginate(filtered, f.page, PAGE_SIZE.questions);
        f.page = paged.page;

        const countPill = $("questionCountPill");
        if (countPill) countPill.textContent = String(scoped.length);
        const bankSub = $("questionBankSub");
        if (bankSub) {
            bankSub.textContent = state.sources.questions === "local"
                ? "Showing the saved device copy — cloud unavailable."
                : (state.isAdmin ? "Cloud questions available to students." : `Questions for ${state.session?.subject || "your subject"} synced from the cloud.`);
        }

        if (!filtered.length) {
            list.innerHTML = scoped.length
                ? `<div class="adm-empty"><strong>No matching questions</strong>Try a different search or clear the filters.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="questions">Clear filters</button></div>`
                : `<div class="adm-empty"><strong>No questions yet</strong>Add your first question with the form to get started.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-goto="questions" data-focus="questionTopicInput">Start a question</button></div>`;
            renderListFooter($("questionListFooter"), paged, "question", page => { f.page = page; renderQuestions(); });
            return;
        }

        list.innerHTML = paged.items.map(question => {
            const correctIndex = clampInt(question.correct, 0, 3, 0);
            const letter = "ABCD"[correctIndex];
            const correctOption = truncate(question.options?.[correctIndex] || "", 46);
            const meta = [];
            if (correctOption) meta.push(`<span>Answer ${letter}: ${esc(correctOption)}</span>`);
            if (question.updated_at || question.created_at) meta.push(`<span>Updated ${esc(formatRelative(question.updated_at || question.created_at))}</span>`);
            if (question.created_by) meta.push(`<span>By ${esc(question.created_by)}</span>`);
            return `<div class="adm-item">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(question.topic || "General")}</span>
                        <span class="adm-pill adm-pill-info">${esc(question.subject)}</span>
                        ${question.image ? `<span class="adm-pill">🖼 Diagram</span>` : ""}
                        ${state.editing.question === question.id ? `<span class="adm-pill adm-pill-warn">Editing</span>` : ""}
                    </div>
                    <p class="adm-item-text">${esc(question.question)}</p>
                    <div class="adm-item-meta">${meta.join("") || "<span>4 options</span>"}</div>
                </div>
                <div class="adm-item-actions">
                    <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="edit" data-id="${esc(question.id)}">Edit</button>
                    <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="duplicate" data-id="${esc(question.id)}">Duplicate</button>
                    <button class="adm-btn adm-btn-danger-ghost adm-btn-sm" type="button" data-action="delete" data-id="${esc(question.id)}">Delete</button>
                </div>
            </div>`;
        }).join("");

        renderListFooter($("questionListFooter"), paged, "question", page => { f.page = page; renderQuestions(); });
    }

    /* ---------- Notes ---------- */

    function collectNote() {
        return {
            subject: $("noteSubject").value || "Technical Drawing",
            title: $("noteTitle").value.trim(),
            content: $("noteContent").value.trim()
        };
    }

    async function saveNote(event) {
        event.preventDefault();
        const btn = $("noteSubmitBtn");
        if (btn && btn.classList.contains("is-busy")) return;
        const note = collectNote();
        if (!note.subject || !note.title || !note.content) {
            showToast("Please choose a subject and fill in the note title and content.", "warning");
            return;
        }
        const editingId = state.editing.note;
        setBtnBusy(btn, true);
        const res = await writeRequest(editingId
            ? API.adminNotes("PUT", { id: editingId, note })
            : API.adminNotes("POST", { note }));
        if (!state.active) return;
        setBtnBusy(btn, false);
        if (res.clientError) {
            showToast(describeError(res.error, "Could not save the note."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        const savedId = editingId || res.data?.id || uid();
        if (editingId) {
            notesCache = notesCache.map(existing => existing.id === editingId
                ? { ...existing, ...note, id: editingId, updated_at: nowIso }
                : existing);
        } else {
            notesCache.unshift({
                ...note,
                id: savedId,
                created_by: state.session?.name || "",
                created_at: nowIso,
                updated_at: nowIso
            });
        }
        state.filters.notes.page = 1;
        resetNoteForm();
        writeLocalJson("tm_adminNotes", notesCache);
        renderOverview();
        showToast(
            savedLocally
                ? "Note saved on this device only (cloud unavailable). It will be queued for sync."
                : (editingId ? "Note updated." : "Note added."),
            savedLocally ? "warning" : "success"
        );
    }

    function loadNoteIntoForm(note) {
        state.editing.note = note.id;
        fillSubjectSelects();
        ensureSelectValue($("noteSubject"), note.subject || "Technical Drawing");
        $("noteTitle").value = note.title || "";
        $("noteContent").value = note.content || "";
        $("noteFormTitle").textContent = "Edit note";
        $("noteSubmitBtn").textContent = "Save Note";
        $("cancelNoteEdit").hidden = false;
        renderNotes();
        const form = $("noteForm");
        const card = form ? form.closest(".admin-card") : null;
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
        try { $("noteTitle").focus({ preventScroll: true }); } catch (_) {}
    }

    function resetNoteForm() {
        state.editing.note = "";
        const form = $("noteForm");
        if (form) form.reset();
        fillSubjectSelects();
        ensureSelectValue($("noteSubject"), defaultFormSubject());
        $("noteFormTitle").textContent = "Add a note";
        $("noteSubmitBtn").textContent = "Add Note";
        $("cancelNoteEdit").hidden = true;
        renderNotes();
    }

    async function deleteNote(note, btn) {
        const ok = await confirmDialog({
            title: "Delete this note?",
            message: `"${truncate(note.title || "This note", 100)}" will be removed from the student Library. This cannot be undone.`,
            confirmLabel: "Delete note",
            danger: true
        });
        if (!ok) return;
        setBtnBusy(btn, true);
        const res = await writeRequest(API.adminNotes("DELETE", { id: note.id }));
        if (!state.active) return;
        setBtnBusy(btn, false);
        if (res.clientError) {
            showToast(describeError(res.error, "Could not delete the note."), "error");
            return;
        }
        const savedLocally = !res.ok;
        notesCache = notesCache.filter(item => item.id !== note.id);
        if (state.editing.note === note.id) resetNoteForm();
        else renderNotes();
        writeLocalJson("tm_adminNotes", notesCache);
        renderOverview();
        showToast(savedLocally ? "Note removed on this device (cloud unavailable)." : "Note deleted.", savedLocally ? "warning" : "success");
    }

    function handleNoteListClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const note = notesCache.find(item => item.id === btn.dataset.id);
        if (!note) return;
        if (btn.dataset.action === "edit") loadNoteIntoForm(note);
        else if (btn.dataset.action === "delete") deleteNote(note, btn);
    }

    function updateNoteSearch() {
        state.filters.notes.search = $("noteSearch").value;
        state.filters.notes.page = 1;
        renderNotes();
    }

    function updateNoteFilterSubject() {
        state.filters.notes.subject = $("noteFilterSubject").value || "";
        state.filters.notes.page = 1;
        renderNotes();
    }

    function clearNoteFilters() {
        state.filters.notes = { search: "", subject: "", page: 1 };
        const search = $("noteSearch");
        if (search) search.value = "";
        const filter = $("noteFilterSubject");
        if (filter) filter.value = "";
        renderNotes();
    }

    function renderNotes() {
        const list = $("noteList");
        if (!list) return;
        const esc = Storage.escapeHTML;
        const scoped = scopedNotes();
        const f = state.filters.notes;
        const search = f.search.trim().toLowerCase();
        const filtered = scoped.filter(note => {
            if (f.subject && note.subject !== f.subject) return false;
            if (!search) return true;
            return [note.title, note.content, note.subject].some(value => String(value || "").toLowerCase().includes(search));
        });
        const paged = paginate(filtered, f.page, PAGE_SIZE.notes);
        f.page = paged.page;

        const countPill = $("noteCountPill");
        if (countPill) countPill.textContent = String(scoped.length);
        const bankSub = $("noteBankSub");
        if (bankSub) bankSub.textContent = state.isAdmin ? "Notes synced to the student Library." : `Notes for ${state.session?.subject || "your subject"} synced to the Library.`;

        if (!filtered.length) {
            list.innerHTML = scoped.length
                ? `<div class="adm-empty"><strong>No matching notes</strong>Try a different search or clear the filters.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="notes">Clear filters</button></div>`
                : `<div class="adm-empty"><strong>No notes yet</strong>Publish your first note with the form to share it in the Library.</div>`;
            renderListFooter($("noteListFooter"), paged, "note", page => { f.page = page; renderNotes(); });
            return;
        }

        list.innerHTML = paged.items.map(note => {
            const isTheory = /^ses-theory-/.test(String(note.id || ""));
            const snippet = truncate(String(note.content || "").replace(/\s+/g, " "), 170);
            const meta = [];
            if (note.updated_at || note.created_at) meta.push(`<span>Updated ${esc(formatRelative(note.updated_at || note.created_at))}</span>`);
            if (note.created_by) meta.push(`<span>By ${esc(note.created_by)}</span>`);
            return `<div class="adm-item">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(note.title || "Untitled note")}</span>
                        <span class="adm-pill adm-pill-info">${esc(note.subject)}</span>
                        ${isTheory ? `<span class="adm-pill">Theory</span>` : ""}
                        ${state.editing.note === note.id ? `<span class="adm-pill adm-pill-warn">Editing</span>` : ""}
                    </div>
                    <p class="adm-item-text">${esc(snippet)}</p>
                    <div class="adm-item-meta">${meta.join("") || "<span>Study note</span>"}</div>
                </div>
                <div class="adm-item-actions">
                    <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="edit" data-id="${esc(note.id)}">Edit</button>
                    <button class="adm-btn adm-btn-danger-ghost adm-btn-sm" type="button" data-action="delete" data-id="${esc(note.id)}">Delete</button>
                </div>
            </div>`;
        }).join("");

        renderListFooter($("noteListFooter"), paged, "note", page => { f.page = page; renderNotes(); });
    }

    function defaultFormSubject() {
        if (!state.isAdmin && state.session?.subject) return state.session.subject;
        return subjectsCache.some(item => item.name === "Technical Drawing")
            ? "Technical Drawing"
            : (subjectsCache[0]?.name || "Technical Drawing");
    }

    /* ---------- Events ---------- */

    function persistEvents() {
        writeLocalJson("tm_events", eventsCache);
    }

    function collectEvent() {
        return {
            title: $("eventTitle").value.trim(),
            type: $("eventType").value || "announcement",
            subject: $("eventSubject").value || "Technical Drawing",
            prize: $("eventPrize").value.trim(),
            description: $("eventDescription").value.trim(),
            question_ids: splitQuestionIdText($("eventQuestionIds").value)
        };
    }

    async function saveEvent(event) {
        event.preventDefault();
        const btn = $("eventSubmitBtn");
        if (btn && btn.classList.contains("is-busy")) return;
        const data = collectEvent();
        if (!data.title || !data.subject) {
            showToast("Please add an event title and choose a subject.", "warning");
            return;
        }
        const editingId = state.editing.event;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(editingId
                ? API.adminEvents("PUT", { id: editingId, event: data })
                : API.adminEvents("POST", { event: data }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not save the event."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        const qids = JSON.stringify(data.question_ids);
        if (editingId) {
            eventsCache = eventsCache.map(existing => existing.id === editingId
                ? { ...existing, ...data, id: editingId, question_ids: qids, updated_at: nowIso }
                : existing);
        } else {
            const savedId = res.data?.id || uid();
            eventsCache.unshift({
                ...data,
                id: savedId,
                question_ids: qids,
                active: 1,
                created_by: state.session?.name || "",
                created_at: nowIso,
                updated_at: nowIso
            });
        }
        persistEvents();
        state.filters.events.page = 1;
        resetEventForm();
        renderOverview();
        showToast(
            savedLocally
                ? (editingId ? "Event updated on this device and queued for sync." : "Event published on this device and queued for sync.")
                : (editingId ? "Event updated." : "Event published."),
            savedLocally ? "warning" : "success"
        );
    }

    function loadEventIntoForm(event) {
        state.editing.event = event.id;
        fillSubjectSelects();
        ensureSelectValue($("eventSubject"), event.subject || "Technical Drawing");
        const typeSelect = $("eventType");
        if (typeSelect) typeSelect.value = EVENT_TYPE_LABELS[event.type] ? event.type : "announcement";
        $("eventTitle").value = event.title || "";
        $("eventPrize").value = event.prize || "";
        $("eventDescription").value = event.description || "";
        $("eventQuestionIds").value = parseQuestionIds(event.question_ids).join(", ");
        $("eventFormTitle").textContent = "Edit event";
        $("eventSubmitBtn").textContent = "Save Changes";
        $("cancelEventEdit").hidden = false;
        renderEvents();
        const form = $("eventForm");
        const card = form ? form.closest(".admin-card") : null;
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
        try { $("eventTitle").focus({ preventScroll: true }); } catch (_) {}
    }

    function resetEventForm() {
        state.editing.event = "";
        const form = $("eventForm");
        if (form) form.reset();
        fillSubjectSelects();
        ensureSelectValue($("eventSubject"), defaultFormSubject());
        $("eventFormTitle").textContent = "Publish an event";
        $("eventSubmitBtn").textContent = "Publish Event";
        $("cancelEventEdit").hidden = true;
        renderEvents();
    }

    async function toggleEvent(item, btn) {
        const nextActive = isActiveFlag(item.active) ? 0 : 1;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminEvents("PUT", { id: item.id, event: { active: nextActive } }));
        } finally {
            if (state.active) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not update the event."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        eventsCache = eventsCache.map(existing => existing.id === item.id
            ? { ...existing, active: nextActive, updated_at: nowIso }
            : existing);
        persistEvents();
        renderEvents();
        renderOverview();
        const ended = !nextActive;
        showToast(
            savedLocally
                ? `Event ${ended ? "ended" : "reopened"} on this device and queued for sync.`
                : (ended ? "Event ended — it is now hidden from students." : "Event reopened — it is live for students again."),
            savedLocally ? "warning" : "success"
        );
    }

    function handleEventListClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const item = eventsCache.find(existing => existing.id === btn.dataset.id);
        if (!item) return;
        if (btn.dataset.action === "edit") loadEventIntoForm(item);
        else if (btn.dataset.action === "toggle") toggleEvent(item, btn);
    }

    function updateEventSearch() {
        state.filters.events.search = $("eventSearch").value;
        state.filters.events.page = 1;
        renderEvents();
    }

    function updateEventStatusFilter() {
        state.filters.events.status = $("eventStatusFilter").value || "all";
        state.filters.events.page = 1;
        renderEvents();
    }

    function updateEventFilterSubject() {
        state.filters.events.subject = $("eventFilterSubject").value || "";
        state.filters.events.page = 1;
        renderEvents();
    }

    function clearEventFilters() {
        state.filters.events = { search: "", status: "all", subject: "", page: 1 };
        const search = $("eventSearch");
        if (search) search.value = "";
        const status = $("eventStatusFilter");
        if (status) status.value = "all";
        const subject = $("eventFilterSubject");
        if (subject) subject.value = "";
        renderEvents();
    }

    function renderEvents() {
        const list = $("eventList");
        if (!list) return;
        const esc = Storage.escapeHTML;
        const scoped = scopedEvents();
        const f = state.filters.events;
        const search = f.search.trim().toLowerCase();
        const filtered = scoped.filter(item => {
            const live = isActiveFlag(item.active);
            if (f.status === "live" && !live) return false;
            if (f.status === "ended" && live) return false;
            if (f.subject && item.subject !== f.subject) return false;
            if (!search) return true;
            return [
                item.title, item.description, item.prize, item.subject,
                EVENT_TYPE_LABELS[item.type] || item.type, item.created_by,
                ...parseQuestionIds(item.question_ids)
            ].some(value => String(value || "").toLowerCase().includes(search));
        });
        const paged = paginate(filtered, f.page, PAGE_SIZE.events);
        f.page = paged.page;

        const countPill = $("eventCountPill");
        if (countPill) countPill.textContent = String(scoped.length);

        if (!filtered.length) {
            list.innerHTML = scoped.length
                ? `<div class="adm-empty"><strong>No matching events</strong>Try another search, status or subject.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="events">Clear filters</button></div>`
                : `<div class="adm-empty"><strong>No events yet</strong>Publish your first event with the form to show it on student dashboards.</div>`;
            renderListFooter($("eventListFooter"), paged, "event", page => { f.page = page; renderEvents(); });
            return;
        }

        list.innerHTML = paged.items.map(item => {
            const live = isActiveFlag(item.active);
            const qids = parseQuestionIds(item.question_ids);
            const meta = [];
            if (item.created_by) meta.push(`<span>By ${esc(item.created_by)}</span>`);
            if (item.created_at) meta.push(`<span>Created ${esc(formatRelative(item.created_at))}</span>`);
            if (item.updated_at && item.updated_at !== item.created_at) meta.push(`<span>Updated ${esc(formatRelative(item.updated_at))}</span>`);
            return `<div class="adm-item">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(item.title || "Untitled event")}</span>
                        <span class="adm-pill adm-pill-info">${esc(EVENT_TYPE_LABELS[item.type] || "Event")}</span>
                        <span class="adm-pill">${esc(item.subject)}</span>
                        <span class="adm-pill ${live ? "adm-pill-ok" : "adm-pill-danger"}">${live ? "Live" : "Ended"}</span>
                        ${item.prize ? `<span class="adm-pill adm-pill-warn">🏆 ${esc(item.prize)}</span>` : ""}
                        ${state.editing.event === item.id ? `<span class="adm-pill adm-pill-warn">Editing</span>` : ""}
                    </div>
                    ${item.description
                        ? `<p class="adm-event-description">${esc(truncate(item.description, 320))}</p>`
                        : `<p class="adm-item-text">No description provided.</p>`}
                    ${qids.length ? `<div class="adm-id-chip-list">${qids.slice(0, 6).map(id => `<span class="adm-pill">${esc(truncate(id, 18))}</span>`).join("")}${qids.length > 6 ? `<span class="adm-pill">+${qids.length - 6} more</span>` : ""}</div>` : ""}
                    <div class="adm-item-meta">${meta.join("") || "<span>Event</span>"}</div>
                </div>
                <div class="adm-item-actions">
                    <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="edit" data-id="${esc(item.id)}">Edit</button>
                    <button class="adm-btn ${live ? "adm-btn-danger-ghost" : "adm-btn-soft"} adm-btn-sm" type="button" data-action="toggle" data-id="${esc(item.id)}">${live ? "End event" : "Reopen"}</button>
                </div>
            </div>`;
        }).join("");

        renderListFooter($("eventListFooter"), paged, "event", page => { f.page = page; renderEvents(); });
    }

    /* ---------- Live Events (admin-created timed events with diamond/coin prizes) ---------- */

    function normalizeAdminLiveEvent(ev) {
        return {
            id: ev?.id || uid(),
            title: ev?.title || "",
            description: ev?.description || "",
            subject: ev?.subject || "Technical Drawing",
            startsAt: ev?.startsAt || ev?.starts_at || "",
            endsAt: ev?.endsAt || ev?.ends_at || "",
            rewardType: (ev?.rewardType || ev?.reward_type) === "coins" ? "coins" : "diamonds",
            rewardPool: Math.max(0, Math.floor(Number(ev?.rewardPool ?? ev?.reward_pool ?? 0))),
            maxAttempts: Math.max(1, Math.floor(Number(ev?.maxAttempts ?? ev?.max_attempts ?? 3))),
            status: ev?.status || "active",
            settledAt: ev?.settledAt || ev?.settled_at || "",
            createdBy: ev?.createdBy || ev?.created_by || "",
            createdAt: ev?.createdAt || ev?.created_at || "",
            updatedAt: ev?.updatedAt || ev?.updated_at || "",
            participantCount: Number(ev?.participantCount || (Array.isArray(ev?.leaderboard) ? ev.leaderboard.length : 0)),
            leaderboard: Array.isArray(ev?.leaderboard) ? ev.leaderboard : [],
            payouts: Array.isArray(ev?.payouts) ? ev.payouts : []
        };
    }

    function liveEventPhase(ev) {
        if (!ev) return "ended";
        if (ev.status === "cancelled") return "cancelled";
        if (ev.status === "settled" || ev.settledAt) return "settled";
        const now = Date.now();
        const starts = dateValue(ev.startsAt);
        const ends = dateValue(ev.endsAt);
        if (starts && now < starts) return "upcoming";
        if (ends && now < ends) return "live";
        return "ended";
    }

    const LIVE_EVENT_PHASE_LABELS = {
        live: "Live now",
        upcoming: "Upcoming",
        ended: "Ended — awaiting payout",
        settled: "Settled",
        cancelled: "Cancelled"
    };

    function toDateTimeLocalValue(iso) {
        if (!iso) return "";
        const d = parseDate(iso);
        if (!d) return "";
        const pad = n => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function fromDateTimeLocalValue(value) {
        if (!value) return "";
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return "";
        return d.toISOString();
    }

    function setDefaultLiveEventTimes() {
        const startsInput = $("liveEventStartsAt");
        const endsInput = $("liveEventEndsAt");
        if (!startsInput || !endsInput) return;
        if (startsInput.value && endsInput.value) return;
        const start = new Date(Date.now() + 5 * 60 * 1000);
        start.setSeconds(0, 0);
        start.setMinutes(Math.ceil(start.getMinutes() / 5) * 5);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        startsInput.value = toDateTimeLocalValue(start.toISOString());
        endsInput.value = toDateTimeLocalValue(end.toISOString());
    }

    function collectLiveEvent() {
        return {
            title: $("liveEventTitle").value.trim(),
            subject: $("liveEventSubject").value || "Technical Drawing",
            description: $("liveEventDescription").value.trim(),
            rewardType: $("liveEventRewardType").value === "coins" ? "coins" : "diamonds",
            rewardPool: clampInt($("liveEventRewardPool").value, 0, 1000000, 50),
            maxAttempts: clampInt($("liveEventMaxAttempts").value, 1, 20, 3),
            startsAt: fromDateTimeLocalValue($("liveEventStartsAt").value),
            endsAt: fromDateTimeLocalValue($("liveEventEndsAt").value)
        };
    }

    function saveLocalAdminLiveEvent(data, editingId) {
        // Offline / device-mode fallback: update the localStorage mirror that
        // Storage.getLocalLiveEventsState reads for students on this device.
        const list = Storage.localLiveEventsList ? Storage.localLiveEventsList() : [];
        const nowIso = new Date().toISOString();
        if (editingId) {
            const index = list.findIndex(ev => ev.id === editingId);
            if (index >= 0) list[index] = { ...list[index], ...data, id: editingId, updatedAt: nowIso };
        } else {
            list.unshift({
                id: uid(),
                ...data,
                status: "active",
                settledAt: "",
                leaderboard: [],
                payouts: [],
                createdAt: nowIso,
                updatedAt: nowIso
            });
        }
        if (Storage.saveLocalLiveEventsList) Storage.saveLocalLiveEventsList(list);
    }

    async function saveLiveEvent(event) {
        event.preventDefault();
        const btn = $("liveEventSubmitBtn");
        if (btn && btn.classList.contains("is-busy")) return;
        const data = collectLiveEvent();
        if (!data.title) { showToast("Please add a live event title.", "warning"); return; }
        if (!data.startsAt || !data.endsAt) { showToast("Choose a valid start and end date/time.", "warning"); return; }
        if (new Date(data.endsAt).getTime() <= new Date(data.startsAt).getTime()) {
            showToast("The end time must be after the start time.", "warning");
            return;
        }
        const editingId = state.editing.liveEvent;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(editingId
                ? API.adminLiveEvents("PUT", { id: editingId, event: data })
                : API.adminLiveEvents("POST", { action: "create", event: data }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not save the live event."), "error");
            return;
        }
        const savedLocally = !res.ok;
        if (!savedLocally && Array.isArray(res.data?.events)) {
            liveEventsCache = res.data.events.map(normalizeAdminLiveEvent);
            state.sources.liveEvents = "cloud";
        } else {
            saveLocalAdminLiveEvent(data, editingId);
            const local = Storage.localLiveEventsList ? Storage.localLiveEventsList() : [];
            liveEventsCache = (Array.isArray(local) ? local : []).map(normalizeAdminLiveEvent);
            state.sources.liveEvents = "local";
        }
        const serverMessage = res.data?.message;
        resetLiveEventForm(true);
        renderLiveEvents();
        renderOverview();
        showToast(
            savedLocally
                ? (editingId ? "Live event updated on this device and queued for sync." : "Live event created on this device and queued for sync.")
                : (serverMessage || (editingId ? "Live event updated." : "Live event created.")),
            savedLocally ? "warning" : "success"
        );
    }

    function loadLiveEventIntoForm(item) {
        state.editing.liveEvent = item.id;
        fillSubjectSelects();
        ensureSelectValue($("liveEventSubject"), item.subject || "Technical Drawing");
        $("liveEventTitle").value = item.title || "";
        $("liveEventRewardType").value = item.rewardType === "coins" ? "coins" : "diamonds";
        $("liveEventRewardPool").value = String(Number(item.rewardPool || 0));
        $("liveEventMaxAttempts").value = String(Number(item.maxAttempts || 3));
        $("liveEventStartsAt").value = toDateTimeLocalValue(item.startsAt);
        $("liveEventEndsAt").value = toDateTimeLocalValue(item.endsAt);
        $("liveEventDescription").value = item.description || "";
        $("liveEventFormTitle").textContent = "Edit live event";
        $("liveEventSubmitBtn").textContent = "Save Changes";
        $("cancelLiveEventEdit").hidden = false;
        renderLiveEvents();
        const form = $("liveEventForm");
        const card = form ? form.closest(".admin-card") : null;
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
        try { $("liveEventTitle").focus({ preventScroll: true }); } catch (_) {}
    }

    function resetLiveEventForm(skipRender = false) {
        state.editing.liveEvent = "";
        const form = $("liveEventForm");
        if (form) form.reset();
        fillSubjectSelects();
        ensureSelectValue($("liveEventSubject"), defaultFormSubject());
        const typeSelect = $("liveEventRewardType");
        if (typeSelect) typeSelect.value = "diamonds";
        const pool = $("liveEventRewardPool");
        if (pool) pool.value = "50";
        const attempts = $("liveEventMaxAttempts");
        if (attempts) attempts.value = "3";
        setDefaultLiveEventTimes();
        const title = $("liveEventFormTitle");
        if (title) title.textContent = "Create a live event";
        const submit = $("liveEventSubmitBtn");
        if (submit) submit.textContent = "Create Live Event";
        const cancel = $("cancelLiveEventEdit");
        if (cancel) cancel.hidden = true;
        if (!skipRender) renderLiveEvents();
    }

    async function settleLiveEventAdmin(item, btn) {
        const ok = await confirmDialog({
            title: "Settle this live event?",
            message: `Pay the ${item.rewardPool} ${item.rewardType === "coins" ? "gold coins" : "diamonds"} prize pool to the top scorers of "${item.title}" now? This cannot be undone.`,
            confirmLabel: "Settle & pay"
        });
        if (!ok) return;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminLiveEvents("POST", { action: "settle", id: item.id }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not settle this event."), "error");
            return;
        }
        if (res.ok) {
            if (Array.isArray(res.data?.events)) {
                liveEventsCache = res.data.events.map(normalizeAdminLiveEvent);
                state.sources.liveEvents = "cloud";
            }
            renderLiveEvents();
            renderOverview();
            showToast(res.data?.message || "Live event settled.", "success");
            return;
        }
        // Offline fallback: settle the local mirror.
        if (Storage.localSettleLiveEvent) {
            const result = Storage.localSettleLiveEvent(item.id);
            if (result.ok) {
                const local = Storage.localLiveEventsList ? Storage.localLiveEventsList() : [];
                liveEventsCache = (Array.isArray(local) ? local : []).map(normalizeAdminLiveEvent);
                renderLiveEvents();
                showToast(`${result.message || "Event settled on this device."} Will sync when online.`, "warning");
            } else {
                showToast(result.error || "Could not settle this event.", "error");
            }
        }
    }

    async function cancelLiveEventAdmin(item, btn) {
        const ok = await confirmDialog({
            title: "Cancel this live event?",
            message: `"${item.title}" will be hidden from students and its ${item.rewardPool} ${item.rewardType === "coins" ? "coin" : "diamond"} prize pool will not be paid out.`,
            confirmLabel: "Cancel event",
            danger: true
        });
        if (!ok) return;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminLiveEvents("POST", { action: "cancel", id: item.id }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not cancel this event."), "error");
            return;
        }
        if (res.ok) {
            if (Array.isArray(res.data?.events)) {
                liveEventsCache = res.data.events.map(normalizeAdminLiveEvent);
                state.sources.liveEvents = "cloud";
            }
            renderLiveEvents();
            showToast(res.data?.message || "Live event cancelled.", "success");
            return;
        }
        const list = Storage.localLiveEventsList ? Storage.localLiveEventsList() : [];
        const index = list.findIndex(ev => ev.id === item.id);
        if (index >= 0) {
            list[index] = { ...list[index], status: "cancelled", updatedAt: new Date().toISOString() };
            if (Storage.saveLocalLiveEventsList) Storage.saveLocalLiveEventsList(list);
            liveEventsCache = list.map(normalizeAdminLiveEvent);
            renderLiveEvents();
            showToast("Live event cancelled on this device and queued for sync.", "warning");
        }
    }

    function handleLiveEventListClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const item = liveEventsCache.find(existing => existing.id === btn.dataset.id);
        if (!item) return;
        const action = btn.dataset.action;
        if (action === "edit") loadLiveEventIntoForm(item);
        else if (action === "settle") settleLiveEventAdmin(item, btn);
        else if (action === "cancel") cancelLiveEventAdmin(item, btn);
    }

    function renderLiveEvents() {
        const list = $("liveEventList");
        if (!list) return;
        const esc = Storage.escapeHTML;
        const countPill = $("liveEventCountPill");
        if (countPill) countPill.textContent = String(liveEventsCache.length);

        if (!liveEventsCache.length) {
            list.innerHTML = `<div class="adm-empty"><strong>No live events yet</strong>Create your first timed event with the form. Students will see it under Live Events as soon as it starts.${state.sources.liveEvents === "local" ? " (Cloud unavailable — showing events saved on this device.)" : ""}</div>`;
            return;
        }

        const order = { live: 0, upcoming: 1, ended: 2, settled: 3, cancelled: 4 };
        const sorted = [...liveEventsCache].sort((a, b) =>
            (order[liveEventPhase(a)] ?? 9) - (order[liveEventPhase(b)] ?? 9)
            || dateValue(b.startsAt) - dateValue(a.startsAt));

        list.innerHTML = sorted.map(item => {
            const phase = liveEventPhase(item);
            const isCoins = item.rewardType === "coins";
            const rewardIcon = isCoins ? "🪙" : "💎";
            const phaseClass = phase === "live" ? "adm-pill-ok" : phase === "upcoming" ? "adm-pill-info" : phase === "settled" ? "adm-pill-info" : phase === "cancelled" ? "adm-pill" : "adm-pill-warn";
            const meta = [];
            meta.push(`<span>${esc(formatDateTime(item.startsAt))} → ${esc(formatDateTime(item.endsAt))}</span>`);
            meta.push(`<span>${Number(item.participantCount || 0)} participant${Number(item.participantCount) === 1 ? "" : "s"}</span>`);
            if (item.createdBy) meta.push(`<span>By ${esc(item.createdBy)}</span>`);
            const podium = (item.leaderboard || []).slice(0, 3).map(p =>
                `<span class="adm-pill">#${Number(p.rank || 0)} ${esc(p.name || "Student")} · ${Number(p.points || 0)} pts${Number(p.payout || 0) > 0 ? ` · +${Number(p.payout)} ${rewardIcon}` : ""}</span>`
            ).join("");
            const actions = [];
            if (phase !== "settled" && phase !== "cancelled") {
                actions.push(`<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="edit" data-id="${esc(item.id)}">Edit</button>`);
            }
            if (phase === "ended") {
                actions.push(`<button class="adm-btn adm-btn-primary adm-btn-sm" type="button" data-action="settle" data-id="${esc(item.id)}">Settle &amp; pay</button>`);
            }
            if (phase === "live" || phase === "upcoming" || phase === "ended") {
                actions.push(`<button class="adm-btn adm-btn-danger-ghost adm-btn-sm" type="button" data-action="cancel" data-id="${esc(item.id)}">Cancel</button>`);
            }
            return `<div class="adm-item">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(item.title || "Untitled live event")}</span>
                        <span class="adm-pill ${phaseClass}">${esc(LIVE_EVENT_PHASE_LABELS[phase] || phase)}</span>
                        <span class="adm-pill">${esc(item.subject)}</span>
                        <span class="adm-pill adm-pill-warn">${rewardIcon} ${Number(item.rewardPool || 0)} ${isCoins ? "coins" : "diamonds"}</span>
                        <span class="adm-pill">${Number(item.maxAttempts || 1)} attempt${Number(item.maxAttempts) === 1 ? "" : "s"}</span>
                        ${state.editing.liveEvent === item.id ? `<span class="adm-pill adm-pill-warn">Editing</span>` : ""}
                    </div>
                    ${item.description
                        ? `<p class="adm-event-description">${esc(truncate(item.description, 320))}</p>`
                        : `<p class="adm-item-text">No description provided.</p>`}
                    ${podium ? `<div class="adm-id-chip-list">${podium}</div>` : ""}
                    <div class="adm-item-meta">${meta.join("")}</div>
                </div>
                <div class="adm-item-actions">
                    ${actions.join("") || `<span class="adm-pill">Paid out</span>`}
                </div>
            </div>`;
        }).join("");
    }

    /* ---------- Assignments ---------- */

    function persistAssignments() {
        writeLocalJson("tm_assignments", assignmentsCache);
    }

    function collectAssignment() {
        return {
            title: $("assignmentTitle").value.trim(),
            subject: $("assignmentSubject").value || "Technical Drawing",
            instructions: $("assignmentInstructions").value.trim()
        };
    }

    async function saveAssignment(event) {
        event.preventDefault();
        const btn = $("assignmentSubmitBtn");
        if (btn && btn.classList.contains("is-busy")) return;
        const data = collectAssignment();
        if (!data.title || !data.subject || !data.instructions) {
            showToast("Please fill in the assignment title, subject and instructions.", "warning");
            return;
        }
        const editingId = state.editing.assignment;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(editingId
                ? API.adminAssignments("PUT", { id: editingId, assignment: data })
                : API.adminAssignments("POST", { assignment: data }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not save the assignment."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        if (editingId) {
            assignmentsCache = assignmentsCache.map(existing => existing.id === editingId
                ? { ...existing, ...data, id: editingId, updated_at: nowIso }
                : existing);
        } else {
            const savedId = res.data?.id || uid();
            assignmentsCache.unshift({
                ...data,
                id: savedId,
                active: 1,
                created_by: state.session?.name || "",
                created_at: nowIso,
                updated_at: nowIso,
                submissions_count: 0,
                submissions: []
            });
        }
        persistAssignments();
        state.filters.assignments.page = 1;
        resetAssignmentForm();
        renderOverview();
        showToast(
            savedLocally
                ? (editingId ? "Assignment updated on this device and queued for sync." : "Assignment given on this device and queued for sync.")
                : (editingId ? "Assignment updated." : "Assignment given."),
            savedLocally ? "warning" : "success"
        );
    }

    function loadAssignmentIntoForm(assignment) {
        state.editing.assignment = assignment.id;
        fillSubjectSelects();
        ensureSelectValue($("assignmentSubject"), assignment.subject || "Technical Drawing");
        $("assignmentTitle").value = assignment.title || "";
        $("assignmentInstructions").value = assignment.instructions || "";
        $("assignmentFormTitle").textContent = "Edit assignment";
        $("assignmentSubmitBtn").textContent = "Save Changes";
        $("cancelAssignmentEdit").hidden = false;
        renderAssignments();
        const form = $("assignmentForm");
        const card = form ? form.closest(".admin-card") : null;
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
        try { $("assignmentTitle").focus({ preventScroll: true }); } catch (_) {}
    }

    function resetAssignmentForm() {
        state.editing.assignment = "";
        const form = $("assignmentForm");
        if (form) form.reset();
        fillSubjectSelects();
        ensureSelectValue($("assignmentSubject"), defaultFormSubject());
        $("assignmentFormTitle").textContent = "Give an assignment";
        $("assignmentSubmitBtn").textContent = "Give Assignment";
        $("cancelAssignmentEdit").hidden = true;
        renderAssignments();
    }

    async function toggleAssignment(item, btn) {
        const nextActive = isActiveFlag(item.active) ? 0 : 1;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminAssignments("PUT", { id: item.id, assignment: { active: nextActive } }));
        } finally {
            if (state.active) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not update the assignment."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        assignmentsCache = assignmentsCache.map(existing => existing.id === item.id
            ? { ...existing, active: nextActive, updated_at: nowIso }
            : existing);
        persistAssignments();
        renderAssignments();
        renderOverview();
        const closed = !nextActive;
        showToast(
            savedLocally
                ? `Assignment ${closed ? "closed" : "reopened"} on this device and queued for sync.`
                : (closed ? "Assignment closed — students can no longer submit." : "Assignment reopened."),
            savedLocally ? "warning" : "success"
        );
    }

    function handleAssignmentListClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const item = assignmentsCache.find(existing => existing.id === btn.dataset.id);
        if (!item) return;
        if (btn.dataset.action === "edit") loadAssignmentIntoForm(item);
        else if (btn.dataset.action === "toggle") toggleAssignment(item, btn);
    }

    function updateAssignmentSearch() {
        state.filters.assignments.search = $("assignmentSearch").value;
        state.filters.assignments.page = 1;
        renderAssignments();
    }

    function updateAssignmentStatusFilter() {
        state.filters.assignments.status = $("assignmentStatusFilter").value || "all";
        state.filters.assignments.page = 1;
        renderAssignments();
    }

    function updateAssignmentFilterSubject() {
        state.filters.assignments.subject = $("assignmentFilterSubject").value || "";
        state.filters.assignments.page = 1;
        renderAssignments();
    }

    function clearAssignmentFilters() {
        state.filters.assignments = { search: "", status: "all", subject: "", page: 1 };
        const search = $("assignmentSearch");
        if (search) search.value = "";
        const status = $("assignmentStatusFilter");
        if (status) status.value = "all";
        const subject = $("assignmentFilterSubject");
        if (subject) subject.value = "";
        renderAssignments();
    }

    function renderAssignments() {
        const list = $("assignmentList");
        if (!list) return;
        const esc = Storage.escapeHTML;
        const scoped = scopedAssignments();
        const f = state.filters.assignments;
        const search = f.search.trim().toLowerCase();
        const filtered = scoped.filter(item => {
            const open = isActiveFlag(item.active);
            if (f.status === "open" && !open) return false;
            if (f.status === "closed" && open) return false;
            if (f.subject && item.subject !== f.subject) return false;
            if (!search) return true;
            return [item.title, item.instructions, item.subject, item.created_by]
                .some(value => String(value || "").toLowerCase().includes(search));
        });
        const paged = paginate(filtered, f.page, PAGE_SIZE.assignments);
        f.page = paged.page;

        const countPill = $("assignmentCountPill");
        if (countPill) countPill.textContent = String(scoped.length);

        if (!filtered.length) {
            list.innerHTML = scoped.length
                ? `<div class="adm-empty"><strong>No matching assignments</strong>Try another search, status or subject.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="assignments">Clear filters</button></div>`
                : `<div class="adm-empty"><strong>No assignments yet</strong>Give your first assignment with the form and students can start submitting answers.</div>`;
            renderListFooter($("assignmentListFooter"), paged, "assignment", page => { f.page = page; renderAssignments(); });
            return;
        }

        list.innerHTML = paged.items.map(item => {
            const open = isActiveFlag(item.active);
            const count = submissionCount(item);
            const subs = Array.isArray(item.submissions) ? item.submissions : [];
            const meta = [];
            if (item.created_by) meta.push(`<span>By ${esc(item.created_by)}</span>`);
            if (item.created_at) meta.push(`<span>Given ${esc(formatRelative(item.created_at))}</span>`);
            if (item.updated_at && item.updated_at !== item.created_at) meta.push(`<span>Updated ${esc(formatRelative(item.updated_at))}</span>`);
            const submissionBlock = count > 0
                ? `<details class="adm-submissions">
                        <summary>${count} submission${count === 1 ? "" : "s"}${count > 20 ? " (showing latest 20)" : ""}</summary>
                        <div class="adm-submission-list">${subs.length
                            ? subs.map(sub => `<div class="adm-submission">
                                    <div class="adm-submission-head"><strong>${esc(sub.student_name || "Student")}</strong><small>${esc(formatRelative(sub.submitted_at) || "Just now")}</small></div>
                                    <p>${esc(sub.answer || "(empty answer)")}</p>
                                </div>`).join("")
                            : `<p class="adm-inline-msg is-muted" style="margin:0">Refresh to load the latest submissions.</p>`}</div>
                    </details>`
                : `<div class="adm-item-meta"><span>No submissions yet</span></div>`;
            return `<div class="adm-item">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(item.title || "Untitled assignment")}</span>
                        <span class="adm-pill adm-pill-info">${esc(item.subject)}</span>
                        <span class="adm-pill ${open ? "adm-pill-ok" : "adm-pill-danger"}">${open ? "Open" : "Closed"}</span>
                        ${state.editing.assignment === item.id ? `<span class="adm-pill adm-pill-warn">Editing</span>` : ""}
                    </div>
                    <p class="adm-item-text">${esc(truncate(item.instructions || "", 260) || "No instructions provided.")}</p>
                    <div class="adm-item-meta">${meta.join("") || "<span>Assignment</span>"}</div>
                    ${submissionBlock}
                </div>
                <div class="adm-item-actions">
                    <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="edit" data-id="${esc(item.id)}">Edit</button>
                    <button class="adm-btn ${open ? "adm-btn-danger-ghost" : "adm-btn-soft"} adm-btn-sm" type="button" data-action="toggle" data-id="${esc(item.id)}">${open ? "Close" : "Reopen"}</button>
                </div>
            </div>`;
        }).join("");

        renderListFooter($("assignmentListFooter"), paged, "assignment", page => { f.page = page; renderAssignments(); });
    }

    /* ---------- Certificates ---------- */

    function studentDisplayName(user) {
        return String(user?.name || user?.username || "Student").trim() || "Student";
    }

    function certificateContext() {
        const studentId = $("certificateStudent")?.value || "";
        const subject = $("certificateSubject")?.value || "";
        const student = studentsCache.find(item => item.id === studentId) || null;
        return { student, subject };
    }

    function approvalFor(studentId, subject) {
        const wanted = String(subject || "").toLowerCase();
        return approvalsCache.find(record =>
            record.student_id === studentId && String(record.subject || "").toLowerCase() === wanted
        ) || null;
    }

    function fillCertificateStudents() {
        const select = $("certificateStudent");
        if (!select) return;
        const current = select.value;
        const signature = studentsCache.map(item => item.id).join("|");
        if (select.dataset.signature !== signature) {
            select.dataset.signature = signature;
            const sorted = [...studentsCache].sort((a, b) =>
                studentDisplayName(a).localeCompare(studentDisplayName(b)) ||
                String(a.username || "").localeCompare(String(b.username || ""))
            );
            select.innerHTML = "";
            if (!sorted.length) {
                const option = document.createElement("option");
                option.value = "";
                option.textContent = "No students yet";
                select.appendChild(option);
                select.disabled = true;
            } else {
                sorted.forEach(item => {
                    const option = document.createElement("option");
                    option.value = item.id;
                    const name = studentDisplayName(item);
                    const cls = item.class ? ` · ${item.class}` : "";
                    const username = item.username ? ` (@${item.username})` : "";
                    option.textContent = `${name}${cls}${username}`;
                    select.appendChild(option);
                });
                select.disabled = false;
            }
        }
        if (current && [...select.options].some(option => option.value === current)) select.value = current;
        else if (!select.disabled && select.options.length) select.selectedIndex = 0;
    }

    function renderCertificatePreview() {
        const box = $("certificatePreview");
        if (!box) return;
        const esc = Storage.escapeHTML;
        const { student, subject } = certificateContext();
        if (!student) {
            box.innerHTML = `<div class="adm-empty" style="background:#fff"><strong>No student selected</strong>Student accounts appear here after they sign up and sync.</div>`;
            return;
        }
        if (!subject) {
            box.innerHTML = `<div class="adm-empty" style="background:#fff"><strong>No subject selected</strong>Add a subject in Settings to issue certificates.</div>`;
            return;
        }
        const config = Storage.getAppConfig();
        const record = approvalFor(student.id, subject);
        const approved = Boolean(record && isActiveFlag(record.approved));
        const name = studentDisplayName(student);
        const photo = typeof Storage.photoFor === "function" ? Storage.photoFor(student) : "";
        const safePhoto = photo && /^(?:data:image\/|https?:\/\/)/i.test(photo) ? photo : "";
        const avatar = safePhoto
            ? `<img class="certificate-avatar" src="${esc(safePhoto)}" alt="${esc(name)}">`
            : `<div class="certificate-avatar" aria-hidden="true">${esc(initials(name))}</div>`;
        const quizCount = Number(student.totalQuizzes || 0);
        const approvalLine = approved
            ? `Approved ${esc(formatDate(record.updated_at))}${record.approved_by ? ` by ${esc(record.approved_by)}` : ""}`
            : "Not yet approved — approve this certificate to enable printing.";
        box.innerHTML = `<div class="certificate">
            <div class="certificate-border">
                <div class="certificate-top">${esc(config.appName || "Tech Monster")} · ${esc(subject)}</div>
                ${avatar}
                <h1>${esc(config.certificateTitle || "Certificate of Achievement")}</h1>
                <p style="margin:0">This certifies that</p>
                <h2 style="margin:0 0 2px">${esc(name)}</h2>
                <p style="margin:0">${esc(student.class || "General")} · has demonstrated dedication and skill in ${esc(subject)}.</p>
                <div class="certificate-stats">
                    <span>Best score ${Number(student.bestScore || 0)}%</span>
                    <span>Level ${Number(student.level || 1)}</span>
                    <span>${quizCount} quiz${quizCount === 1 ? "" : "zes"}</span>
                </div>
                <div class="certificate-date">${approvalLine}</div>
                <div style="margin-top:4px">
                    <div class="signature-mark">S&amp;P Group</div>
                    <div class="signature-line">Tech Monster Signature</div>
                </div>
            </div>
        </div>`;
    }

    function renderCertificateControls() {
        fillSubjectSelects();
        fillCertificateStudents();
        const { student, subject } = certificateContext();
        const record = student ? approvalFor(student.id, subject) : null;
        const approved = Boolean(record && isActiveFlag(record.approved));
        const status = $("certificateStatus");
        if (status) {
            if (!student) {
                status.textContent = "No student selected";
                status.className = "adm-pill";
            } else if (approved) {
                status.textContent = "Approved";
                status.className = "adm-pill adm-pill-ok";
            } else if (record) {
                status.textContent = "Revoked";
                status.className = "adm-pill adm-pill-danger";
            } else {
                status.textContent = "Not approved";
                status.className = "adm-pill";
            }
        }
        const approveBtn = $("approveCertificate");
        if (approveBtn) approveBtn.disabled = !student || !subject || approved;
        const revokeBtn = $("revokeCertificate");
        if (revokeBtn) revokeBtn.disabled = !record || !approved;
        const printBtn = $("printCertificate");
        if (printBtn) {
            printBtn.disabled = !student || !subject || !approved;
            printBtn.title = approved ? "Print this certificate or save it as PDF" : "Approve the certificate before printing";
        }
        renderCertificatePreview();
    }

    function applyLocalApproval(student, subject, approvedValue) {
        const nowIso = new Date().toISOString();
        const existing = approvalFor(student.id, subject);
        const approvedBy = state.session?.name || "Admin";
        if (existing) {
            approvalsCache = approvalsCache.map(record => record.id === existing.id
                ? { ...record, approved: approvedValue, approved_by: approvedBy, updated_at: nowIso }
                : record);
        } else {
            approvalsCache.unshift({
                id: `local-${uid()}`,
                student_id: student.id,
                subject,
                approved: approvedValue,
                approved_by: approvedBy,
                updated_at: nowIso,
                student_name: studentDisplayName(student),
                student_username: student.username || "",
                student_class: student.class || "General"
            });
        }
    }

    async function setCertificateApproval(approved, triggerBtn, options = {}) {
        let student = options.student || null;
        let subject = options.subject || "";
        if (!student) {
            const ctx = certificateContext();
            student = ctx.student;
            subject = ctx.subject;
        }
        const message = $("certificateMessage");
        if (!student || !subject) {
            setInlineMessage(message, "Choose a student and subject first.", "warning");
            return;
        }
        if (!approved && !options.skipConfirm) {
            const ok = await confirmDialog({
                title: "Revoke certificate approval?",
                message: `${studentDisplayName(student)} will no longer have an approved ${subject} certificate. You can approve it again at any time.`,
                confirmLabel: "Revoke approval",
                danger: true
            });
            if (!ok) return;
        }
        const btn = triggerBtn || (approved ? $("approveCertificate") : $("revokeCertificate"));
        if (btn && btn.classList.contains("is-busy")) return;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.approveCertificate(student.id, subject, approved));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            const text = describeError(res.error, "Could not update the certificate approval.");
            setInlineMessage(message, text, "error");
            showToast(text, "error");
            return;
        }
        const savedLocally = !res.ok;
        applyLocalApproval(student, subject, approved ? 1 : 0);
        if (res.ok) {
            await loadApprovals();
        } else if (state.sources.approvals !== "cloud") {
            state.sources.approvals = "local";
            state.approvalsError = false;
        }
        renderApprovals();
        renderCertificateControls();
        const name = studentDisplayName(student);
        setInlineMessage(
            message,
            savedLocally
                ? (approved
                    ? `Approval saved on this device and queued for cloud sync (${subject}).`
                    : `Revocation saved on this device and queued for cloud sync (${subject}).`)
                : (approved
                    ? `Certificate approved for ${name} · ${subject}. You can print it now.`
                    : `Certificate approval revoked for ${name} · ${subject}.`),
            savedLocally ? "warning" : "success"
        );
        showToast(
            savedLocally
                ? (approved ? "Approval queued for cloud sync." : "Revocation queued for cloud sync.")
                : (approved ? "Certificate approved." : "Certificate approval revoked."),
            savedLocally ? "warning" : "success"
        );
    }

    function printSelectedCertificate() {
        const message = $("certificateMessage");
        const { student, subject } = certificateContext();
        const record = student ? approvalFor(student.id, subject) : null;
        if (!student || !subject || !record || !isActiveFlag(record.approved)) {
            setInlineMessage(message, "Approve the certificate before printing.", "warning");
            return;
        }
        setInlineMessage(message, "Opening the print dialog — choose Save as PDF to keep a copy.", "muted");
        setTimeout(() => {
            try { window.print(); } catch (_) {
                setInlineMessage(message, "This device could not open the print dialog.", "error");
            }
        }, 60);
    }

    function updateCertificateSearch() {
        state.filters.certificates.search = $("certificateSearch").value;
        state.filters.certificates.page = 1;
        renderApprovals();
    }

    function clearCertificateFilters() {
        state.filters.certificates = { search: "", page: 1 };
        const search = $("certificateSearch");
        if (search) search.value = "";
        renderApprovals();
    }

    function loadApprovalIntoControls(record) {
        const student = studentsCache.find(item => item.id === record.student_id)
            || studentsCache.find(item => item.username && record.student_username && item.username === record.student_username);
        if (!student) {
            showToast("That student is no longer in the students list.", "warning");
            return;
        }
        fillCertificateStudents();
        const studentSelect = $("certificateStudent");
        if (studentSelect) {
            if (![...studentSelect.options].some(option => option.value === student.id)) {
                const option = document.createElement("option");
                option.value = student.id;
                option.textContent = `${studentDisplayName(student)}${student.class ? ` · ${student.class}` : ""}`;
                studentSelect.appendChild(option);
            }
            studentSelect.value = student.id;
        }
        fillSubjectSelects();
        ensureSelectValue($("certificateSubject"), record.subject || "");
        renderCertificateControls();
        const card = $("certificateStudent")?.closest(".admin-card");
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function handleApprovalClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const record = approvalsCache.find(item => item.id === btn.dataset.id);
        if (!record) return;
        if (btn.dataset.action === "load-approval") {
            loadApprovalIntoControls(record);
        } else if (btn.dataset.action === "revoke-approval") {
            const student = studentsCache.find(item => item.id === record.student_id) || {
                id: record.student_id,
                name: record.student_name || "Student",
                username: record.student_username || "",
                class: record.student_class || "General"
            };
            setCertificateApproval(false, btn, { student, subject: record.subject });
        }
    }

    function renderApprovals() {
        const box = $("certificateApprovals");
        if (!box) return;
        const esc = Storage.escapeHTML;
        const f = state.filters.certificates;
        const search = f.search.trim().toLowerCase();
        const filtered = approvalsCache.filter(record => {
            if (!search) return true;
            const status = isActiveFlag(record.approved) ? "approved" : "revoked";
            return [record.student_name, record.student_username, record.student_class, record.subject, record.approved_by, status]
                .some(value => String(value || "").toLowerCase().includes(search));
        });
        const sorted = [...filtered].sort((a, b) => dateValue(b.updated_at) - dateValue(a.updated_at));
        const paged = paginate(sorted, f.page, PAGE_SIZE.certificates);
        f.page = paged.page;

        const countPill = $("certificateCountPill");
        if (countPill) countPill.textContent = state.approvalsError ? "-" : String(approvalsCache.length);

        if (state.approvalsError) {
            box.innerHTML = `<div class="adm-empty"><strong>Approval history unavailable</strong>The cloud could not be reached. Certificates you approve now are saved on this device and queued for sync.</div>`;
            renderListFooter($("certificateListFooter"), { total: 0 }, "approval", page => { f.page = page; renderApprovals(); });
            return;
        }

        if (!sorted.length) {
            if (!approvalsCache.length) {
                box.innerHTML = `<div class="adm-empty"><strong>No certificate approvals yet</strong>Approve a certificate above and every approval or revocation will be recorded here.</div>`;
            } else {
                box.innerHTML = `<div class="adm-empty"><strong>No matching approvals</strong>Try a different student, subject or approver.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="certificates">Clear search</button></div>`;
            }
            renderListFooter($("certificateListFooter"), paged, "approval", page => { f.page = page; renderApprovals(); });
            return;
        }

        box.innerHTML = paged.items.map(record => {
            const approved = isActiveFlag(record.approved);
            const studentKnown = studentsCache.some(item => item.id === record.student_id);
            const meta = [];
            if (record.student_username) meta.push(`<span>@${esc(record.student_username)}</span>`);
            if (record.student_class) meta.push(`<span>${esc(record.student_class)}</span>`);
            meta.push(`<span>${approved ? "Approved" : "Revoked"}${record.approved_by ? ` by ${esc(record.approved_by)}` : ""}</span>`);
            if (record.updated_at) meta.push(`<span>${esc(formatRelative(record.updated_at))}</span>`);
            return `<div class="adm-item adm-item-compact">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(record.student_name || "Unknown student")}</span>
                        <span class="adm-pill adm-pill-info">${esc(record.subject || "Subject")}</span>
                        <span class="adm-pill ${approved ? "adm-pill-ok" : "adm-pill-danger"}">${approved ? "Approved" : "Revoked"}</span>
                    </div>
                    <div class="adm-item-meta">${meta.join("")}</div>
                </div>
                <div class="adm-item-actions">
                    <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="load-approval" data-id="${esc(record.id)}" ${studentKnown ? "" : `disabled title="Student is no longer listed"`}>Open</button>
                    ${approved ? `<button class="adm-btn adm-btn-danger-ghost adm-btn-sm" type="button" data-action="revoke-approval" data-id="${esc(record.id)}">Revoke</button>` : ""}
                </div>
            </div>`;
        }).join("");

        renderListFooter($("certificateListFooter"), paged, "approval", page => { f.page = page; renderApprovals(); });
    }

    /* ---------- Students ---------- */

    function studentsFiltered() {
        const f = state.filters.students;
        const search = f.search.trim().toLowerCase();
        const list = studentsCache.filter(user => {
            if (f.class && String(user.class || "General") !== f.class) return false;
            if (!search) return true;
            return [user.name, user.username, user.class, user.profile?.nickname, user.id]
                .some(value => String(value || "").toLowerCase().includes(search));
        });
        const sorters = {
            best: (a, b) => Number(b.bestScore || 0) - Number(a.bestScore || 0) || Number(b.xp || 0) - Number(a.xp || 0) || studentDisplayName(a).localeCompare(studentDisplayName(b)),
            xp: (a, b) => Number(b.xp || 0) - Number(a.xp || 0),
            level: (a, b) => Number(b.level || 1) - Number(a.level || 1) || Number(b.xp || 0) - Number(a.xp || 0),
            quizzes: (a, b) => Number(b.totalQuizzes || 0) - Number(a.totalQuizzes || 0),
            recent: (a, b) => dateValue(b.lastPlayedDate) - dateValue(a.lastPlayedDate) || dateValue(b.updatedAt) - dateValue(a.updatedAt),
            name: (a, b) => studentDisplayName(a).localeCompare(studentDisplayName(b))
        };
        list.sort(sorters[f.sort] || sorters.best);
        return { filtered: list };
    }

    function renderStudentsSection() {
        const summary = $("studentsSummary");
        const restricted = studentsCache.filter(user => Array.isArray(Storage.normalizeAllowedSubjects(user.allowedSubjects))).length;
        if (summary) {
            const count = studentsCache.length;
            const source = state.sources.students === "local"
                ? "from this device (cloud unavailable)"
                : "synced from the cloud";
            summary.textContent = `${count} student${count === 1 ? "" : "s"} loaded ${source} · ${restricted} with restricted access.`;
        }

        const classFilter = $("studentsClassFilter");
        if (classFilter) {
            const esc = Storage.escapeHTML;
            const current = state.filters.students.class;
            const classes = [...new Set(studentsCache.map(user => String(user.class || "General").trim() || "General"))]
                .sort((a, b) => a.localeCompare(b));
            if (current && !classes.includes(current)) classes.push(current);
            classFilter.innerHTML = `<option value="">All classes</option>${classes.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join("")}`;
            classFilter.value = current;
        }

        renderStudentsTable();
    }

    function renderStudentsTable() {
        const tbody = $("studentsTableBody");
        if (!tbody) return;
        const esc = Storage.escapeHTML;
        const empty = $("studentsEmpty");
        const wrap = tbody.closest(".adm-table-wrap");
        const countEl = $("studentsCount");
        const pager = $("studentsPager");
        const f = state.filters.students;
        const { filtered } = studentsFiltered();
        const paged = paginate(filtered, f.page, PAGE_SIZE.students);
        f.page = paged.page;

        if (!filtered.length) {
            tbody.innerHTML = "";
            if (wrap) wrap.hidden = true;
            if (empty) {
                empty.hidden = false;
                empty.innerHTML = studentsCache.length
                    ? `<strong>No students match your filters</strong>Try a different search or class.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="students">Clear filters</button>`
                    : `<strong>No students yet</strong>Student accounts appear here after they sign up and sync.${state.sources.students === "local" ? " The cloud is currently unreachable, so only students saved on this device are listed." : ""}`;
            }
            if (countEl) countEl.textContent = "";
            if (pager) pager.innerHTML = "";
            return;
        }

        if (wrap) wrap.hidden = false;
        if (empty) empty.hidden = true;

        tbody.innerHTML = paged.items.map(user => {
            const name = studentDisplayName(user);
            const username = user.username || "";
            const cls = user.class || "General";
            const allowed = Storage.normalizeAllowedSubjects(user.allowedSubjects);
            const restricted = Array.isArray(allowed);
            const accessPill = restricted
                ? `<span class="adm-pill adm-pill-warn" title="Allowed: ${esc(allowed.join(", "))}">${allowed.length} subject${allowed.length === 1 ? "" : "s"}</span>`
                : `<span class="adm-pill adm-pill-ok">Full</span>`;
            const lastPlayed = user.lastPlayedDate ? (formatRelative(user.lastPlayedDate) || formatDate(user.lastPlayedDate)) : "Never";
            return `<tr>
                <td><div class="adm-person"><span class="adm-avatar" aria-hidden="true">${esc(initials(name))}</span><span class="adm-person-copy"><strong>${esc(name)}</strong><small>${esc(username ? `@${username}` : "No username")}</small></span></div></td>
                <td class="hide-sm">${esc(cls)}</td>
                <td class="hide-md">Lv ${Number(user.level || 1)}</td>
                <td><strong>${Number(user.bestScore || 0)}%</strong></td>
                <td class="hide-md">${Number(user.totalQuizzes || 0)}</td>
                <td class="hide-md">${Number(user.streak || 0)}</td>
                <td class="hide-md">${Number(user.coins || 0)}</td>
                <td class="hide-md">${Number(user.diamonds || 0)}</td>
                <td class="hide-sm">${esc(lastPlayed)}</td>
                <td class="hide-md">${accessPill}</td>
                <td class="adm-cell-actions"><button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="view-student" data-id="${esc(user.id)}">View</button> <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="access-student" data-id="${esc(user.id)}">Access</button></td>
            </tr>`;
        }).join("");

        if (countEl) {
            countEl.textContent = `Showing ${paged.from}–${paged.to} of ${filtered.length} student${filtered.length === 1 ? "" : "s"}${filtered.length !== studentsCache.length ? ` (of ${studentsCache.length} loaded)` : ""}`;
        }
        renderPager(pager, paged, page => { f.page = page; renderStudentsTable(); });
    }

    function jumpToAccess(studentId) {
        state.accessSelectedId = studentId;
        const search = $("accessStudentSearch");
        if (search) search.value = "";
        navigateToSection("access", { focusId: "accessStudentSearch" });
    }

    function openStudentModal(student) {
        const esc = Storage.escapeHTML;
        const name = studentDisplayName(student);
        const username = student.username || "";
        const cls = student.class || "General";
        const norm = Storage.normalizeUser(student);
        const nickname = String(student.profile?.nickname || "").trim();
        const level = Number(norm.level || 1);
        const xp = Number(norm.xp || 0);
        const coins = Number(norm.coins || 0);
        const diamonds = Number(norm.diamonds || 0);
        const best = Number(norm.bestScore || 0);
        const quizzes = Number(norm.totalQuizzes || 0);
        const streak = Number(norm.streak || 0);
        const lastPlayed = student.lastPlayedDate ? (formatRelative(student.lastPlayedDate) || formatDate(student.lastPlayedDate)) : "Never";
        const joined = student.createdAt ? formatDate(student.createdAt) : "Unknown";

        const stats = [
            ["Level", `Level ${level}`],
            ["Total XP", xp.toLocaleString()],
            ["Coins", coins.toLocaleString()],
            ["Diamonds", diamonds.toLocaleString()],
            ["Best score", `${best}%`],
            ["Quizzes", String(quizzes)],
            ["Current streak", `${streak} day${streak === 1 ? "" : "s"}`],
            ["Last played", lastPlayed],
            ["Joined", joined]
        ];

        const allowed = Storage.normalizeAllowedSubjects(student.allowedSubjects);
        const subjectNames = subjectsCache.length ? subjectsCache.map(item => item.name) : ["Technical Drawing"];
        let accessHtml = "";
        if (!Array.isArray(allowed)) {
            accessHtml = `<span class="adm-pill adm-pill-ok">Full access</span><span class="adm-inline-msg is-muted" style="margin:0">No subject restrictions on this account.</span>`;
        } else {
            accessHtml = allowed.length
                ? allowed.map(item => `<span class="adm-pill adm-pill-ok">${esc(item)}</span>`).join("")
                : `<span class="adm-pill adm-pill-danger">No subjects allowed</span>`;
            const missing = subjectNames.filter(item => !allowed.some(value => value.toLowerCase() === String(item).toLowerCase()));
            if (missing.length) {
                accessHtml += `<div style="width:100%"></div>${missing.map(item => `<span class="adm-pill">Blocked: ${esc(item)}</span>`).join("")}`;
            }
        }

        const badges = Array.isArray(norm.badges) ? norm.badges : [];
        const badgeHtml = badges.length
            ? `<div class="adm-profile-section"><h5>Badges</h5><div class="adm-id-chip-list" style="margin-top:0">${badges.map(id => `<span class="adm-pill adm-pill-info">${esc(typeof Storage.badgeName === "function" ? Storage.badgeName(id) : id)}</span>`).join("")}</div></div>`
            : "";

        const topics = topicEntriesForUser(student)
            .map(entry => ({ ...entry, accuracy: impactPct(entry.correct, entry.total) }))
            .sort((a, b) => b.total - a.total || a.accuracy - b.accuracy);
        const topicRows = topics.slice(0, 14).map(entry => {
            const pct = Math.max(0, Math.min(100, entry.accuracy));
            return `<div class="adm-topic-row">
                <div class="adm-topic-row-head"><strong>${esc(entry.subject)} — ${esc(entry.topic)}</strong><span>${entry.correct}/${entry.total} · ${pct}%</span></div>
                <div class="adm-topic-bar ${pct >= 50 ? "" : "low"}"><i style="width:${Math.max(2, pct)}%"></i></div>
            </div>`;
        }).join("");
        const topicHtml = topics.length
            ? `${topicRows}${topics.length > 14 ? `<p class="adm-inline-msg is-muted" style="margin:6px 0 0">Showing 14 of ${topics.length} topics, ordered by activity.</p>` : ""}`
            : `<p class="adm-inline-msg is-muted" style="margin:0">No quiz topic results recorded yet.</p>`;

        const body = document.createElement("div");
        body.innerHTML = `
            <div class="adm-profile-head">
                <div class="adm-profile-avatar" aria-hidden="true">${esc(initials(name))}</div>
                <div>
                    <h4>${esc(name)}${nickname && nickname.toLowerCase() !== name.toLowerCase() ? ` <span class="adm-pill">&ldquo;${esc(nickname)}&rdquo;</span>` : ""}</h4>
                    <small>${esc(username ? `@${username}` : "No username")} · ${esc(cls)} · ${esc(norm.rankTitle || "Learner")}</small>
                </div>
            </div>
            <div class="adm-profile-stats">${stats.map(([label, value]) => `<div class="adm-profile-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("")}</div>
            <div class="adm-profile-section">
                <h5>Access</h5>
                <div class="adm-id-chip-list" style="margin-top:0">${accessHtml}</div>
            </div>
            ${badgeHtml}
            <div class="adm-profile-section">
                <h5>Topic performance</h5>
                ${topicHtml}
            </div>`;

        let jumpId = "";
        openModal({
            title: name,
            subtitle: `${cls}${username ? ` · @${username}` : ""}`,
            size: "wide",
            body,
            actions: [
                {
                    label: "Open access settings",
                    className: "adm-btn adm-btn-ghost",
                    onClick: () => { jumpId = student.id; }
                },
                { label: "Close", className: "adm-btn adm-btn-primary", autofocus: true }
            ],
            onClose: () => {
                if (jumpId) {
                    const id = jumpId;
                    jumpId = "";
                    jumpToAccess(id);
                }
            }
        });
    }

    function exportStudentsCsv() {
        const { filtered } = studentsFiltered();
        if (!filtered.length) {
            showToast(
                studentsCache.length ? "No students match the current filters to export." : "No student records to export yet.",
                "warning"
            );
            return;
        }
        const rows = [["Name", "Username", "Class", "Level", "XP", "Best Score (%)", "Quizzes", "Streak (days)", "Coins", "Diamonds", "Last Played", "Access", "Allowed Subjects", "Joined"]];
        filtered.forEach(user => {
            const allowed = Storage.normalizeAllowedSubjects(user.allowedSubjects);
            rows.push([
                studentDisplayName(user),
                user.username || "",
                user.class || "General",
                Number(user.level || 1),
                Number(user.xp || 0),
                Number(user.bestScore || 0),
                Number(user.totalQuizzes || 0),
                Number(user.streak || 0),
                Number(user.coins || 0),
                Number(user.diamonds || 0),
                user.lastPlayedDate || "",
                Array.isArray(allowed) ? "Restricted" : "Full",
                Array.isArray(allowed) ? allowed.join("; ") : "All subjects",
                user.createdAt || ""
            ]);
        });
        const dateKey = new Date().toISOString().slice(0, 10);
        const filename = `tech-monster-students-${dateKey}.csv`;
        if (downloadFile(filename, buildCsv(rows))) {
            const filters = state.filters.students;
            const note = filters.search || filters.class ? " (current search/filter applied)" : "";
            showToast(`Exported ${filtered.length} student${filtered.length === 1 ? "" : "s"} to ${filename}${note}.`, "success");
        } else {
            showToast("Could not create the CSV on this device.", "error");
        }
    }

    function handleStudentsTableClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const student = studentsCache.find(user => user.id === btn.dataset.id);
        if (!student) return;
        if (btn.dataset.action === "view-student") openStudentModal(student);
        else if (btn.dataset.action === "access-student") jumpToAccess(student.id);
    }

    function updateStudentsSearch() {
        state.filters.students.search = $("studentsSearch").value;
        state.filters.students.page = 1;
        renderStudentsTable();
    }

    function updateStudentsClassFilter() {
        state.filters.students.class = $("studentsClassFilter").value || "";
        state.filters.students.page = 1;
        renderStudentsTable();
    }

    function updateStudentsSort() {
        state.filters.students.sort = $("studentsSort").value || "best";
        state.filters.students.page = 1;
        renderStudentsTable();
    }

    function clearStudentFilters() {
        state.filters.students = { search: "", class: "", sort: "best", page: 1 };
        const search = $("studentsSearch");
        if (search) search.value = "";
        const cls = $("studentsClassFilter");
        if (cls) cls.value = "";
        const sort = $("studentsSort");
        if (sort) sort.value = "best";
        renderStudentsSection();
    }

    /* ---------- Access ---------- */

    function selectedAccessStudent() {
        return studentsCache.find(user => user.id === state.accessSelectedId) || null;
    }

    function accessSearchMatched() {
        const query = String($("accessStudentSearch")?.value || "").trim().toLowerCase();
        return studentsCache
            .filter(user => {
                if (!query) return true;
                return [user.name, user.username, user.class, user.profile?.nickname, user.id]
                    .some(value => String(value || "").toLowerCase().includes(query));
            })
            .sort((a, b) => studentDisplayName(a).localeCompare(studentDisplayName(b)));
    }

    function renderAccessEditor(student, options = {}) {
        const { resetMessage = true } = options;
        const esc = Storage.escapeHTML;
        const summary = $("accessSummary");
        const allowAll = $("accessAllowAll");
        const subjectBox = $("accessSubjectList");
        const saveBtn = $("saveAccess");
        const message = $("accessMessage");
        if (resetMessage && message) setInlineMessage(message, "", "muted");

        if (!student) {
            if (summary) {
                summary.innerHTML = `<span class="adm-pill">No student selected</span><span>${studentsCache.length
                    ? "No students match your search. Clear the search to see everyone."
                    : "Student accounts will appear here after they sign up and sync."}</span>`;
            }
            if (allowAll) {
                allowAll.checked = false;
                allowAll.disabled = true;
            }
            if (subjectBox) {
                subjectBox.innerHTML = `<p class="adm-inline-msg is-muted" style="margin:0;grid-column:1/-1">No student selected, so there is nothing to configure yet.</p>`;
            }
            if (saveBtn) saveBtn.disabled = true;
            return;
        }

        const allowed = Storage.normalizeAllowedSubjects(student.allowedSubjects);
        const restricted = Array.isArray(allowed);
        if (allowAll) {
            allowAll.disabled = false;
            allowAll.checked = !restricted;
        }
        if (saveBtn) saveBtn.disabled = false;

        const subjectNames = subjectsCache.map(item => item.name);
        if (restricted) {
            allowed.forEach(name => {
                if (!subjectNames.some(item => item.toLowerCase() === name.toLowerCase())) subjectNames.push(name);
            });
        }
        if (!subjectNames.length) subjectNames.push("Technical Drawing");
        const checkedSet = new Set(restricted ? allowed.map(name => name.toLowerCase()) : []);

        if (subjectBox) {
            subjectBox.innerHTML = subjectNames.map((name, index) => {
                const inputId = `accessSubject_${index}`;
                const checked = !restricted || checkedSet.has(name.toLowerCase());
                const locked = !restricted;
                return `<label class="access-subject-option ${locked ? "is-disabled" : ""}" for="${inputId}">
                    <input class="form-check-input" type="checkbox" id="${inputId}" value="${esc(name)}" ${checked ? "checked" : ""} ${locked ? "disabled" : ""}>
                    <span>${esc(name)}</span>
                </label>`;
            }).join("");
        }

        if (summary) {
            summary.innerHTML = `<span class="adm-avatar" aria-hidden="true" style="width:28px;height:28px;flex-basis:28px;font-size:.62rem">${esc(initials(studentDisplayName(student)))}</span>
                <strong>${esc(studentDisplayName(student))}</strong>
                <span class="adm-pill">${esc(student.class || "General")}</span>
                ${restricted
                    ? `<span class="adm-pill adm-pill-warn">Restricted · ${allowed.length} subject${allowed.length === 1 ? "" : "s"}</span>`
                    : `<span class="adm-pill adm-pill-ok">Full access</span>`}
                <span style="margin-left:auto;font-weight:600;color:var(--adm-muted)">${restricted
                    ? `Can access: ${allowed.length ? allowed.map(esc).join(", ") : "no subjects"}`
                    : "All subjects unlocked"}</span>`;
        }
    }

    function renderAccessSection() {
        const select = $("accessStudent");
        if (!select) return;
        const esc = Storage.escapeHTML;
        const filtered = accessSearchMatched();
        const allowedIds = new Set(filtered.map(user => user.id));
        const selectedId = allowedIds.has(state.accessSelectedId) ? state.accessSelectedId : (filtered[0]?.id || "");
        state.accessSelectedId = selectedId;
        const signature = filtered.map(user => user.id).join("|");

        if (select.dataset.signature !== signature) {
            select.dataset.signature = signature;
            select.innerHTML = "";
            if (!filtered.length) {
                const option = document.createElement("option");
                option.value = "";
                option.textContent = studentsCache.length ? "No matching students" : "No students available";
                select.appendChild(option);
                select.disabled = true;
            } else {
                filtered.forEach(user => {
                    const option = document.createElement("option");
                    option.value = user.id;
                    const cls = user.class ? ` · ${user.class}` : "";
                    const username = user.username ? ` (@${user.username})` : "";
                    option.textContent = `${studentDisplayName(user)}${cls}${username}`;
                    select.appendChild(option);
                });
                select.disabled = false;
            }
        }
        if (selectedId && !select.disabled) select.value = selectedId;
        renderAccessEditor(selectedAccessStudent(), { resetMessage: false });
    }

    function selectAccessStudent(studentId) {
        state.accessSelectedId = studentId || "";
        renderAccessEditor(selectedAccessStudent());
    }

    function onAccessAllowAllChange() {
        const allowAll = $("accessAllowAll");
        const subjectBox = $("accessSubjectList");
        if (!allowAll || !subjectBox) return;
        const locked = allowAll.checked;
        const boxes = [...subjectBox.querySelectorAll('input[type="checkbox"]')];
        const labels = [...subjectBox.querySelectorAll(".access-subject-option")];
        boxes.forEach((box, index) => {
            box.disabled = locked;
            if (locked) box.checked = true;
            if (labels[index]) labels[index].classList.toggle("is-disabled", locked);
        });
        setInlineMessage(
            $("accessMessage"),
            locked
                ? "All subjects will be available to this student after saving."
                : "Uncheck any subjects this student should not access, then save.",
            "muted"
        );
    }

    function applyLocalStudentAccess(studentId, allowed) {
        let updated = null;
        studentsCache = studentsCache.map(user => {
            if (user.id !== studentId) return user;
            updated = { ...user, allowedSubjects: Array.isArray(allowed) && allowed.length ? allowed : null };
            return updated;
        });
        if (updated) {
            try { Storage.saveUserAccess(Storage.normalizeUser(updated), Array.isArray(allowed) ? allowed : []); } catch (_) {}
        }
        return updated;
    }

    async function saveAccessSelection() {
        const student = selectedAccessStudent();
        const btn = $("saveAccess");
        const message = $("accessMessage");
        if (!student) return;
        const allowAll = $("accessAllowAll");
        const subjectBox = $("accessSubjectList");
        if (!allowAll || !subjectBox) return;

        let allowed;
        if (allowAll.checked) {
            allowed = [];
        } else {
            allowed = [...subjectBox.querySelectorAll('input[type="checkbox"]:checked')].map(box => box.value);
            if (!allowed.length) {
                setInlineMessage(message, "Select at least one subject, or turn on Allow all subjects.", "warning");
                return;
            }
            const catalog = subjectsCache.map(item => item.name.toLowerCase());
            const chosen = new Set(allowed.map(name => name.toLowerCase()));
            if (catalog.length && chosen.size === catalog.length && catalog.every(name => chosen.has(name))) allowed = [];
        }

        if (btn && btn.classList.contains("is-busy")) return;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminStudentAccess(student.id, allowed));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            const text = describeError(res.error, "Could not update student access.");
            setInlineMessage(message, text, "error");
            showToast(text, "error");
            return;
        }
        const savedLocally = !res.ok;
        const applied = res.ok && Array.isArray(res.data?.allowedSubjects) ? res.data.allowedSubjects : allowed;
        const normalized = Storage.normalizeAllowedSubjects(applied);
        const updated = applyLocalStudentAccess(student.id, normalized);
        state.accessSelectedId = student.id;
        renderAccessEditor(updated);
        renderStudentsSection();
        renderOverview();
        setInlineMessage(
            message,
            savedLocally ? "Saved on this device and queued for cloud sync." : "Access updated.",
            savedLocally ? "warning" : "success"
        );
        showToast(
            savedLocally ? "Access change queued for cloud sync." : `Access updated for ${studentDisplayName(student)}.`,
            savedLocally ? "warning" : "success"
        );
    }

    function updateAccessSearch() {
        renderAccessSection();
    }

    /* ---------- Teachers (staff) ---------- */

    function persistTeachers() {
        try { Storage.saveTeachers(teachersCache); } catch (_) {}
    }

    function updateStaffAdminInfo() {
        const el = $("staffAdminInfo");
        if (!el) return;
        el.textContent = state.isAdmin
            ? "Only admins can add, edit, reset passwords, or remove teacher accounts. Teachers can manage questions, notes, events and assignments for their assigned subject."
            : "Teacher accounts are managed by admins.";
    }

    function handleTeacherListClick(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const teacher = teachersCache.find(item => item.id === btn.dataset.id);
        if (!teacher) return;
        if (btn.dataset.action === "edit-teacher") loadTeacherIntoForm(teacher);
        else if (btn.dataset.action === "reset-teacher-password") openResetTeacherPassword(teacher);
        else if (btn.dataset.action === "delete-teacher") deleteTeacherAccount(teacher, btn);
    }

    function renderTeachers() {
        const list = $("teacherList");
        if (!list) return;
        updateStaffAdminInfo();
        const esc = Storage.escapeHTML;
        const all = teachersCache;
        const f = state.filters.teachers;
        const search = f.search.trim().toLowerCase();
        const filtered = all
            .filter(teacher => !search || [teacher.name, teacher.username, teacher.subject]
                .some(value => String(value || "").toLowerCase().includes(search)))
            .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

        const countPill = $("teacherCountPill");
        if (countPill) countPill.textContent = String(all.length);

        if (!filtered.length) {
            list.innerHTML = all.length
                ? `<div class="adm-empty"><strong>No matching teachers</strong>Try another name, username or subject.<button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-clear-filters="teachers">Clear search</button></div>`
                : `<div class="adm-empty"><strong>No teachers yet</strong>Add a teacher with the form to give them access to the Control Room.</div>`;
            return;
        }

        list.innerHTML = filtered.map(teacher => `<div class="adm-item adm-item-compact">
            <div class="adm-item-main">
                <div class="adm-item-title-row">
                    <span class="adm-avatar" aria-hidden="true">${esc(initials(teacher.name))}</span>
                    <span class="adm-item-title">${esc(teacher.name || "Teacher")}</span>
                    <span class="adm-pill adm-pill-info">${esc(teacher.subject || "No subject")}</span>
                    ${state.editing.teacher === teacher.id ? `<span class="adm-pill adm-pill-warn">Editing</span>` : ""}
                </div>
                <div class="adm-item-meta"><span>@${esc(teacher.username || "username")}</span><span>Teacher account</span></div>
            </div>
            <div class="adm-item-actions">
                <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="edit-teacher" data-id="${esc(teacher.id)}">Edit</button>
                <button class="adm-btn adm-btn-ghost adm-btn-sm" type="button" data-action="reset-teacher-password" data-id="${esc(teacher.id)}">Reset password</button>
                <button class="adm-btn adm-btn-danger-ghost adm-btn-sm" type="button" data-action="delete-teacher" data-id="${esc(teacher.id)}">Remove</button>
            </div>
        </div>`).join("");
    }

    function loadTeacherIntoForm(teacher) {
        state.editing.teacher = teacher.id;
        fillSubjectSelects();
        ensureSelectValue($("teacherSubject"), teacher.subject || defaultFormSubject());
        $("teacherName").value = teacher.name || "";
        $("teacherUsername").value = teacher.username || "";
        const password = $("teacherPassword");
        if (password) {
            password.value = "";
            password.required = false;
            password.placeholder = "New password (leave blank to keep current)";
            password.autocomplete = "new-password";
        }
        $("teacherFormTitle").textContent = "Edit teacher";
        $("teacherSubmitBtn").textContent = "Save Changes";
        $("cancelTeacherEdit").hidden = false;
        renderTeachers();
        const form = $("teacherForm");
        const card = form ? form.closest(".admin-card") : null;
        if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" });
        try { $("teacherName").focus({ preventScroll: true }); } catch (_) {}
    }

    function resetTeacherForm() {
        state.editing.teacher = "";
        const form = $("teacherForm");
        if (form) form.reset();
        fillSubjectSelects();
        ensureSelectValue($("teacherSubject"), defaultFormSubject());
        const password = $("teacherPassword");
        if (password) {
            password.required = true;
            password.value = "";
            password.placeholder = "Teacher password";
            password.autocomplete = "new-password";
        }
        $("teacherFormTitle").textContent = "Add a teacher";
        $("teacherSubmitBtn").textContent = "Add Teacher";
        $("cancelTeacherEdit").hidden = true;
        renderTeachers();
    }

    async function saveTeacher(event) {
        event.preventDefault();
        const btn = $("teacherSubmitBtn");
        if (btn && btn.classList.contains("is-busy")) return;
        const name = $("teacherName").value.trim();
        const username = $("teacherUsername").value.trim().toLowerCase();
        const subject = $("teacherSubject").value || "";
        const password = $("teacherPassword").value;
        const editingId = state.editing.teacher;

        if (!name || !username || !subject) {
            showToast("Please fill in the teacher name, username, and subject.", "warning");
            return;
        }
        if (!/^[a-z0-9._-]+$/.test(username)) {
            showToast("Username can only use letters, numbers, dots, dashes and underscores.", "warning");
            return;
        }
        if (!editingId && !password) {
            showToast("Add a password for the new teacher account.", "warning");
            return;
        }
        if (password && password.length < 4) {
            showToast("Password must be at least 4 characters.", "warning");
            return;
        }
        const duplicate = teachersCache.some(teacher =>
            String(teacher.username || "").toLowerCase() === username && teacher.id !== editingId
        );
        if (duplicate) {
            showToast("That username is already in use by another teacher.", "warning");
            return;
        }

        const payload = { name, username, subject };
        if (password) payload.password = password;
        setBtnBusy(btn, true);
        let res;
        try {
            res = editingId
                ? await writeRequest(API.adminTeachers("PUT", { id: editingId, ...payload }))
                : await writeRequest(API.adminTeachers("POST", payload));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not save the teacher account."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const nowIso = new Date().toISOString();
        if (editingId) {
            const saved = { ...(res.data?.teacher || {}), id: editingId, name, username, subject, updated_at: nowIso };
            teachersCache = teachersCache.map(teacher => teacher.id === editingId ? saved : teacher);
        } else {
            const saved = {
                ...(res.data?.teacher || {}),
                id: res.data?.teacher?.id || uid(),
                name,
                username,
                subject,
                created_at: nowIso,
                updated_at: nowIso
            };
            teachersCache = [...teachersCache, saved];
        }
        persistTeachers();
        resetTeacherForm();
        renderOverview();
        showToast(
            savedLocally
                ? (editingId ? "Teacher updated on this device and queued for sync." : "Teacher added on this device and queued for sync.")
                : (editingId ? "Teacher account updated." : "Teacher account created."),
            savedLocally ? "warning" : "success"
        );
    }

    function openResetTeacherPassword(teacher) {
        const esc = Storage.escapeHTML;
        const body = document.createElement("div");
        body.innerHTML = `<p style="margin:0 0 10px;font-size:.86rem;line-height:1.5;color:var(--adm-muted)">Set a new password for <strong style="color:var(--adm-text-strong)">${esc(teacher.name || "Teacher")}</strong> (@${esc(teacher.username || "")}). They will use it the next time they sign in.</p>
            <div class="adm-field">
                <label class="form-label" for="teacherResetPassword">New password</label>
                <input id="teacherResetPassword" class="form-control" type="password" autocomplete="new-password" placeholder="At least 4 characters" data-modal-autofocus>
            </div>
            <div id="teacherResetMessage" class="adm-inline-msg" role="status" aria-live="polite"></div>`;

        const dialog = openModal({
            title: "Reset teacher password",
            size: "sm",
            body,
            actions: [
                { label: "Cancel", className: "adm-btn adm-btn-ghost" },
                {
                    label: "Reset password",
                    className: "adm-btn adm-btn-primary",
                    closeOnClick: false,
                    onClick: async () => {
                        const input = $("teacherResetPassword");
                        const message = $("teacherResetMessage");
                        const value = input ? input.value : "";
                        if (!value || value.length < 4) {
                            setInlineMessage(message, "Enter a password of at least 4 characters.", "warning");
                            if (input) { try { input.focus({ preventScroll: true }); } catch (_) {} }
                            return;
                        }
                        let res;
                        try {
                            res = await writeRequest(API.adminTeachers("PUT", {
                                id: teacher.id,
                                name: teacher.name,
                                username: teacher.username,
                                subject: teacher.subject,
                                password: value
                            }));
                        } catch (_) {
                            res = { ok: false, error: new Error("Could not reset the password.") };
                        }
                        if (!state.active) return;
                        if (res.clientError) {
                            const text = describeError(res.error, "Could not reset the password.");
                            setInlineMessage(message, text, "error");
                            showToast(text, "error");
                            return;
                        }
                        const savedLocally = !res.ok;
                        persistTeachers();
                        if (input) input.value = "";
                        if (dialog) dialog.close();
                        showToast(
                            savedLocally
                                ? "Password reset saved on this device and queued for sync."
                                : `Password reset for ${teacher.name || teacher.username || "the teacher"}.`,
                            savedLocally ? "warning" : "success"
                        );
                    }
                }
            ]
        });
    }

    async function deleteTeacherAccount(teacher, btn) {
        const ok = await confirmDialog({
            title: "Remove teacher account?",
            message: `Remove ${teacher.name || "this teacher"} (@${teacher.username || "teacher"})? They will no longer be able to sign in to the Control Room.`,
            confirmLabel: "Remove teacher",
            danger: true
        });
        if (!ok) return;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminTeachers("DELETE", { id: teacher.id }));
        } finally {
            if (state.active) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not remove the teacher account."), "error");
            return;
        }
        const savedLocally = !res.ok;
        teachersCache = teachersCache.filter(item => item.id !== teacher.id);
        persistTeachers();
        if (state.editing.teacher === teacher.id) resetTeacherForm();
        else renderTeachers();
        renderOverview();
        showToast(
            savedLocally ? "Teacher removal queued for cloud sync." : "Teacher account removed.",
            savedLocally ? "warning" : "success"
        );
    }

    function updateTeacherSearch() {
        state.filters.teachers.search = $("teacherSearch").value;
        renderTeachers();
    }

    function clearTeacherSearch() {
        state.filters.teachers.search = "";
        const input = $("teacherSearch");
        if (input) input.value = "";
        renderTeachers();
    }

    /* ---------- Settings (config + subjects) ---------- */

    async function saveConfig(event) {
        event.preventDefault();
        const btn = event.target.querySelector('button[type="submit"]');
        if (btn && btn.classList.contains("is-busy")) return;
        const config = {
            appName: $("configAppName").value.trim() || "Tech Monster",
            certificateTitle: $("configCertificateTitle").value.trim() || "Certificate of Achievement",
            passingScore: clampInt($("configPassingScore").value, 1, 100, 70),
            announcement: $("configAnnouncement").value.trim()
        };
        const message = $("configMessage");
        Storage.saveAppConfig(config);
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminConfig("POST", { config }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            const text = describeError(res.error, "Could not save app settings.");
            setInlineMessage(message, `Saved on this device, but the cloud refused the update: ${text}`, "warning");
            showToast(text, "error");
            return;
        }
        const savedLocally = !res.ok;
        $("configPassingScore").value = String(config.passingScore);
        setInlineMessage(
            message,
            savedLocally ? "App settings saved on this device and queued for cloud sync." : "App settings saved.",
            savedLocally ? "warning" : "success"
        );
        showToast(savedLocally ? "Settings queued for cloud sync." : "App settings saved.", savedLocally ? "warning" : "success");
    }

    async function saveSubject(event) {
        event.preventDefault();
        const btn = event.target.querySelector('button[type="submit"]');
        if (btn && btn.classList.contains("is-busy")) return;
        const input = $("subjectName");
        const name = input ? input.value.trim() : "";
        if (!name) {
            showToast("Enter a subject name first.", "warning");
            return;
        }
        if (subjectsCache.some(item => String(item.name).toLowerCase() === name.toLowerCase())) {
            showToast("That subject already exists.", "warning");
            return;
        }
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminSubjects("POST", { name }));
        } finally {
            if (state.active && btn) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not add the subject."), "error");
            return;
        }
        const savedLocally = !res.ok;
        const saved = { id: res.data?.id || uid(), name: res.data?.name || name };
        subjectsCache = [...subjectsCache.filter(item => String(item.name).toLowerCase() !== saved.name.toLowerCase()), saved];
        if (input) input.value = "";
        renderAll();
        updateSectionChrome();
        showToast(savedLocally ? "Subject added on this device and queued for sync." : `Subject "${saved.name}" added.`, savedLocally ? "warning" : "success");
    }

    async function deleteSubject(subjectId, name, btn) {
        const ok = await confirmDialog({
            title: "Delete subject?",
            message: `"${name}" will be removed from the subject list. Students and content that already reference it are not deleted.`,
            confirmLabel: "Delete subject",
            danger: true
        });
        if (!ok) return;
        setBtnBusy(btn, true);
        let res;
        try {
            res = await writeRequest(API.adminSubjects("DELETE", { id: subjectId, name }));
        } finally {
            if (state.active) setBtnBusy(btn, false);
        }
        if (!state.active) return;
        if (res.clientError) {
            showToast(describeError(res.error, "Could not delete the subject."), "error");
            return;
        }
        const savedLocally = !res.ok;
        subjectsCache = subjectsCache.filter(item =>
            String(item.id) !== String(subjectId) && String(item.name).toLowerCase() !== String(name).toLowerCase()
        );
        renderAll();
        updateSectionChrome();
        showToast(savedLocally ? "Subject removal queued for cloud sync." : `Subject "${name}" deleted.`, savedLocally ? "warning" : "success");
    }

    function handleSubjectListClick(event) {
        const btn = event.target.closest('[data-action="delete-subject"]');
        if (!btn) return;
        deleteSubject(btn.dataset.id, btn.dataset.name, btn);
    }

    function renderSubjects() {
        const list = $("subjectList");
        if (!list) return;
        const esc = Storage.escapeHTML;
        const countPill = $("subjectCountPill");
        if (countPill) countPill.textContent = String(subjectsCache.length);
        const sorted = [...subjectsCache].sort((a, b) => String(a.name).localeCompare(String(b.name)));
        list.innerHTML = sorted.map(subject => {
            const isDefault = String(subject.name).toLowerCase() === "technical drawing";
            return `<div class="adm-item adm-item-compact">
                <div class="adm-item-main">
                    <div class="adm-item-title-row">
                        <span class="adm-item-title">${esc(subject.name)}</span>
                        ${isDefault ? `<span class="adm-pill adm-pill-info">Default subject</span>` : ""}
                    </div>
                    <div class="adm-item-meta"><span>${isDefault ? "Always available · cannot be removed" : "Available to students and staff"}</span></div>
                </div>
                ${isDefault ? "" : `<div class="adm-item-actions"><button class="adm-btn adm-btn-danger-ghost adm-btn-sm" type="button" data-action="delete-subject" data-id="${esc(subject.id)}" data-name="${esc(subject.name)}">Delete</button></div>`}
            </div>`;
        }).join("");
    }

    function renderSettingsSection() {
        renderSubjects();
        renderSyncTiles();
    }

    /* ---------- Bindings & init ---------- */

    function handleGlobalClick(event) {
        const goto = event.target.closest("[data-goto]");
        if (goto && goto.dataset.goto) {
            event.preventDefault();
            navigateToSection(goto.dataset.goto, { focusId: goto.dataset.focus || "" });
            return;
        }
        const clear = event.target.closest("[data-clear-filters]");
        if (clear) {
            const kind = clear.dataset.clearFilters;
            if (kind === "questions") clearQuestionFilters();
            else if (kind === "notes") clearNoteFilters();
            else if (kind === "events") clearEventFilters();
            else if (kind === "assignments") clearAssignmentFilters();
            else if (kind === "certificates") clearCertificateFilters();
            else if (kind === "students") clearStudentFilters();
            else if (kind === "teachers") clearTeacherSearch();
        }
    }

    function bindEvents() {
        const on = (id, type, handler, options) => {
            const el = $(id);
            if (el) el.addEventListener(type, handler, options);
        };

        document.addEventListener("click", handleGlobalClick);

        /* Header, sidebar, session */
        on("adminMenuToggle", "click", () => {
            if (document.body.classList.contains("admin-sidebar-open")) closeSidebar(true);
            else openSidebar();
        });
        on("adminSidebarClose", "click", () => closeSidebar(true));
        on("adminOverlay", "click", () => closeSidebar(true));
        on("adminThemeToggle", "click", toggleTheme);
        on("adminRefresh", "click", () => refreshData($("adminRefresh")));
        on("settingsRefreshBtn", "click", () => refreshData($("settingsRefreshBtn")));
        on("flushSyncBtn", "click", flushSyncNow);
        on("adminLogout", "click", async () => {
            const ok = await confirmDialog({
                title: "Log out of the Control Room?",
                message: "You'll be returned to the main login page. Your saved cloud changes stay synced.",
                confirmLabel: "Log out",
                danger: true
            });
            if (ok) logout();
        });

        /* Forms */
        const bindForm = (id, handler) => {
            const form = $(id);
            if (form) form.addEventListener("submit", handler);
        };
        bindForm("questionForm", saveQuestion);
        bindForm("noteForm", saveNote);
        bindForm("eventForm", saveEvent);
        bindForm("liveEventForm", saveLiveEvent);
        bindForm("assignmentForm", saveAssignment);
        bindForm("teacherForm", saveTeacher);
        bindForm("appConfigForm", saveConfig);
        bindForm("subjectForm", saveSubject);

        /* Cancel edits */
        on("cancelQuestionEdit", "click", resetQuestionForm);
        on("cancelNoteEdit", "click", resetNoteForm);
        on("cancelEventEdit", "click", resetEventForm);
        on("cancelLiveEventEdit", "click", () => resetLiveEventForm());
        on("cancelAssignmentEdit", "click", resetAssignmentForm);
        on("cancelTeacherEdit", "click", resetTeacherForm);

        /* Questions */
        on("questionSearch", "input", debounce(updateQuestionSearch, 160));
        on("questionFilterSubject", "change", updateQuestionFilterSubject);
        on("questionClearFilters", "click", clearQuestionFilters);
        on("questionDiagramFile", "change", handleQuestionDiagramUpload);
        on("questionImageInput", "input", () => updateQuestionDiagramPreview($("questionImageInput").value));
        on("customQuestionList", "click", handleQuestionListClick);

        /* Notes */
        on("noteSearch", "input", debounce(updateNoteSearch, 160));
        on("noteFilterSubject", "change", updateNoteFilterSubject);
        on("noteClearFilters", "click", clearNoteFilters);
        on("noteList", "click", handleNoteListClick);

        /* Events */
        on("eventSearch", "input", debounce(updateEventSearch, 160));
        on("eventStatusFilter", "change", updateEventStatusFilter);
        on("eventFilterSubject", "change", updateEventFilterSubject);
        on("eventClearFilters", "click", clearEventFilters);
        on("eventList", "click", handleEventListClick);

        /* Live Events */
        on("liveEventList", "click", handleLiveEventListClick);

        /* Assignments */
        on("assignmentSearch", "input", debounce(updateAssignmentSearch, 160));
        on("assignmentStatusFilter", "change", updateAssignmentStatusFilter);
        on("assignmentFilterSubject", "change", updateAssignmentFilterSubject);
        on("assignmentClearFilters", "click", clearAssignmentFilters);
        on("assignmentList", "click", handleAssignmentListClick);

        /* Certificates */
        on("certificateStudent", "change", () => { renderCertificateControls(); setInlineMessage($("certificateMessage"), "", "muted"); });
        on("certificateSubject", "change", () => { renderCertificateControls(); setInlineMessage($("certificateMessage"), "", "muted"); });
        on("approveCertificate", "click", () => setCertificateApproval(true, $("approveCertificate")));
        on("revokeCertificate", "click", () => setCertificateApproval(false, $("revokeCertificate")));
        on("printCertificate", "click", printSelectedCertificate);
        on("certificateSearch", "input", debounce(updateCertificateSearch, 160));
        on("certificateClearSearch", "click", clearCertificateFilters);
        on("certificateApprovals", "click", handleApprovalClick);

        /* Students */
        on("studentsSearch", "input", debounce(updateStudentsSearch, 160));
        on("studentsClassFilter", "change", updateStudentsClassFilter);
        on("studentsSort", "change", updateStudentsSort);
        on("studentsClearFilters", "click", clearStudentFilters);
        on("exportStudentsCsv", "click", exportStudentsCsv);
        on("studentsTableBody", "click", handleStudentsTableClick);

        /* Impact */
        on("downloadImpactCsv", "click", downloadImpactCsv);
        on("copyImpactSummary", "click", copyImpactSummary);

        /* Access */
        on("accessStudentSearch", "input", debounce(updateAccessSearch, 180));
        on("accessStudent", "change", () => selectAccessStudent($("accessStudent").value));
        on("accessAllowAll", "change", onAccessAllowAllChange);
        on("saveAccess", "click", saveAccessSelection);

        /* Teachers */
        on("teacherSearch", "input", debounce(updateTeacherSearch, 160));
        on("teacherClearSearch", "click", clearTeacherSearch);
        on("teacherList", "click", handleTeacherListClick);

        /* Subjects */
        on("subjectList", "click", handleSubjectListClick);

        /* Navigation & connectivity */
        window.addEventListener("hashchange", () => {
            if (!state.active) return;
            const target = parseHashSection();
            if (target !== state.currentSection) navigateToSection(target);
        });
        window.addEventListener("online", () => {
            updateConnectionStatus(true);
            setTimeout(() => updateConnectionStatus(false), 1600);
        });
        window.addEventListener("offline", () => updateConnectionStatus(true));
        window.addEventListener("storage", event => {
            if (event.key === "tm_syncQueue" || event.key === "tm_syncStatus") {
                renderSyncTiles();
                renderOverviewSyncNote();
            }
        });
        window.addEventListener("keydown", event => {
            if (event.key === "Escape" && document.body.classList.contains("admin-sidebar-open")) {
                closeSidebar(true);
            }
        });
        window.addEventListener("resize", () => {
            if (window.innerWidth > 991 && document.body.classList.contains("admin-sidebar-open")) closeSidebar(false);
        });
    }

    function init() {
        initTheme();
        updateConnectionStatus(false);
        bindEvents();
        renderAuthState();
        if (!state.active) return;
        const initialSection = parseHashSection();
        navigateToSection(initialSection, { initial: true });
        loadAllData().then(() => {
            if (!state.active) return;
            fillSubjectSelects();
            renderAll();
            updateSectionChrome();
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
