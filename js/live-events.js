/* =====================================================
   TECH MONSTER — LIVE EVENTS (admin-created timed events)
   Cloud mode: /api/live-events + /api/score (eventId context).
   Offline/Electron mode: API.handleLocal -> Storage.localLiveEventAction.
   Reward pools are paid out by the server; the client never grants
   points or rewards on its own in cloud mode.
   ===================================================== */
let liveState = null;
let liveUser = null;
let liveOffsetMs = 0;
let liveNoticeTimer = null;
let liveReloading = false;
let liveTickTimer = null;

document.addEventListener("DOMContentLoaded", () => {
    liveUser = Storage.getCurrentUser();
    if (!liveUser) {
        window.location.href = "index.html";
        return;
    }
    document.body.dataset.accent = (liveUser.profile || {}).accent || "blue";
    renderLiveBalances(liveUser);

    const app = document.getElementById("liveEventsApp");
    if (app) app.addEventListener("click", handleLiveEventsClick);

    loadLiveEvents();
    liveTickTimer = setInterval(tickLiveEvents, 30000);
});

document.addEventListener("tm:user-updated", () => {
    const user = Storage.getCurrentUser();
    if (!user) return;
    liveUser = user;
    renderLiveBalances(user);
});

function escLive(value) {
    return Storage.escapeHTML(String(value ?? ""));
}

function renderLiveBalances(user) {
    const gemsEl = document.getElementById("liveDiamonds");
    if (gemsEl) gemsEl.textContent = String(Number(user?.diamonds || 0));
    const coinsEl = document.getElementById("liveCoins");
    if (coinsEl) coinsEl.textContent = String(Number(user?.coins || 0));
}

function showLiveNotice(text, isError) {
    const box = document.getElementById("liveEventsNotice");
    if (!box) return;
    clearTimeout(liveNoticeTimer);
    box.textContent = text || "";
    box.style.display = text ? "block" : "none";
    box.classList.toggle("is-error", Boolean(isError));
    box.classList.toggle("is-success", !isError && Boolean(text));
    box.style.background = isError ? "#fee2e2" : "#dcfce7";
    box.style.color = isError ? "#991b1b" : "#166534";
    if (text && !isError) {
        liveNoticeTimer = setTimeout(() => { box.style.display = "none"; }, 8000);
    }
}

function liveNowMs() {
    return Date.now() + liveOffsetMs;
}

function liveNowIso() {
    return new Date(liveNowMs()).toISOString();
}

function applyLiveState(data) {
    if (!data) return;
    if (data.user) {
        Storage.adoptServerUser(data.user);
        liveUser = Storage.getCurrentUser() || data.user;
    }
    if (Array.isArray(data.events)) {
        liveState = data;
        const serverNow = Date.parse(data.serverNow || "");
        liveOffsetMs = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
    }
    renderLiveBalances(liveUser || Storage.getCurrentUser());
}

async function loadLiveEvents(silent = false) {
    if (liveReloading) return;
    liveReloading = true;
    try {
        const data = await API.liveEvents();
        if (data?.error) throw new Error(data.error);
        applyLiveState(data);
        renderLiveEvents();
    } catch (error) {
        if (!silent) {
            const app = document.getElementById("liveEventsApp");
            if (app) {
                app.innerHTML = `<div class="glass-card p-4 text-center">
                    <h5>Could not load live events</h5>
                    <p class="small text-muted mb-3">${escLive(error?.message || "Check your connection and try again.")}</p>
                    <button type="button" class="glass-btn nav-action" id="liveRetryBtn">Try again</button>
                </div>`;
                const retry = document.getElementById("liveRetryBtn");
                if (retry) retry.addEventListener("click", () => loadLiveEvents());
            }
        }
    } finally {
        liveReloading = false;
    }
}

function tickLiveEvents() {
    if (!liveState) return;
    const nowIso = liveNowIso();
    const justEnded = (liveState.events || []).some(ev => {
        if (ev.status === "settled" || ev.status === "cancelled" || ev.settledAt) return false;
        return ev.endsAt && nowIso >= ev.endsAt && ev.startsAt && ev.startsAt <= ev.endsAt;
    });
    // When an event's timer runs out, ask the server to settle it and refresh.
    const hasUnsettledEnded = (liveState.events || []).some(ev => currentEventPhase(ev) === "ended");
    if (justEnded && hasUnsettledEnded) loadLiveEvents(true);
    else renderLiveEvents();
}

async function enterLiveEvent(eventId, button) {
    if (button && button.classList.contains("is-busy")) return;
    if (button) {
        button.classList.add("is-busy");
        button.disabled = true;
        button.dataset.label = button.textContent;
        button.textContent = "Entering…";
    }
    try {
        const data = await API.enterLiveEvent(eventId);
        if (!data || data.error || data.success === false) {
            showLiveNotice((data && (data.error || data.message)) || "Could not enter this event.", true);
            return;
        }
        applyLiveState(data);
        showLiveNotice(data.message || "You're in!", false);
        renderLiveEvents();
    } catch (error) {
        showLiveNotice(error?.message || "Could not reach the server. Try again when online.", true);
    } finally {
        if (button && button.isConnected) {
            button.classList.remove("is-busy");
            button.disabled = false;
            if (button.dataset.label) button.textContent = button.dataset.label;
        }
    }
}

function handleLiveEventsClick(event) {
    const btn = event.target.closest("[data-event-action]");
    if (!btn) return;
    const action = btn.dataset.eventAction;
    if (action === "enter") {
        enterLiveEvent(btn.dataset.eventId || "", btn);
    } else if (action === "refresh") {
        loadLiveEvents(true);
    }
}

function currentEventPhase(ev) {
    if (!ev) return "ended";
    if (ev.status === "cancelled") return "cancelled";
    if (ev.status === "settled" || ev.settledAt) return "settled";
    const nowIso = liveNowIso();
    if (ev.startsAt && nowIso < ev.startsAt) return "upcoming";
    if (ev.endsAt && nowIso < ev.endsAt) return "live";
    return "ended";
}

function rewardIcon(rewardType) {
    return rewardType === "coins" ? "🪙" : "💎";
}

function rewardWord(rewardType) {
    return rewardType === "coins" ? "coins" : "diamonds";
}

function formatLiveDate(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function liveCountdown(iso) {
    const target = Date.parse(iso || "");
    if (!Number.isFinite(target)) return "";
    const ms = target - liveNowMs();
    if (ms <= 0) return "ending now";
    const totalMinutes = Math.floor(ms / 60000);
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return minutes > 0 ? `${minutes}m` : "less than 1m";
}

function liveInitial(name) {
    const text = String(name || "?").trim();
    return (text.charAt(0) || "?").toUpperCase();
}

function liveTitleBadge(titleId) {
    if (!titleId) return "";
    const name = Storage.cosmeticName ? Storage.cosmeticName(titleId) : "";
    return name ? `<span class="tm-cosmetic-title">${escLive(name)}</span>` : "";
}

const LIVE_PHASE_LABEL = {
    live: "🔴 Live now",
    upcoming: "⏳ Upcoming",
    ended: "⌛ Ended",
    settled: "🏁 Settled",
    cancelled: "Cancelled"
};

function renderEventLeaderboard(ev, phase) {
    const rows = Array.isArray(ev.leaderboard) ? ev.leaderboard : [];
    if (!rows.length) {
        return `<div class="empty-state small text-muted">No participants yet — be the first to enter!</div>`;
    }
    const me = liveUser?.id;
    const icon = rewardIcon(ev.rewardType);
    return `<div class="group-leaderboard" aria-label="Leaderboard for ${escLive(ev.title)}">
        ${rows.map(p => {
            const isMe = p.studentId === me;
            const frame = p.frame ? ` data-frame="${escLive(p.frame)}"` : "";
            const payout = Number(p.payout || 0);
            const right = payout > 0
                ? `<span class="lb-payout">+${payout} ${icon}</span>`
                : `<span class="lb-attempts">${Number(p.attempts || 0)} attempt${Number(p.attempts || 0) === 1 ? "" : "s"}</span>`;
            return `<div class="lb-row ${isMe ? "is-me" : ""}">
                <span class="lb-rank">#${Number(p.rank || 0) || "-"}</span>
                <span class="lb-member">
                    <span class="member-avatar"${frame} aria-hidden="true">${escLive(liveInitial(p.name))}</span>
                    <span class="lb-name"><strong>${escLive(p.name)}</strong>${isMe ? ` <span class="group-pill you">You</span>` : ""}${liveTitleBadge(p.title)}</span>
                </span>
                <span class="lb-points"><strong>${Number(p.points || 0)}</strong> pts</span>
                ${right}
            </div>`;
        }).join("")}
    </div>`;
}

function renderEventPayouts(ev) {
    const payouts = Array.isArray(ev.payouts) ? ev.payouts : [];
    if (!payouts.length) return "";
    const icon = rewardIcon(ev.rewardType);
    return `<div class="live-payouts">
        <strong>🏆 Prize payouts</strong>
        <span>${payouts.map(p => `#${Number(p.rank || 1)} ${escLive(p.name)} <strong>+${Number(p.amount || 0)} ${icon}</strong>`).join(" · ")}</span>
    </div>`;
}

function renderLiveEventCard(ev) {
    const phase = currentEventPhase(ev);
    const icon = rewardIcon(ev.rewardType);
    const word = rewardWord(ev.rewardType);
    const maxAttempts = Math.max(1, Number(ev.maxAttempts || 1));
    const mine = ev.myEntry || null;
    const attempts = Number(mine?.attempts || 0);
    const myStrip = mine
        ? `<div class="group-my-stats">
               <span>Your points: <strong>${Number(mine.points || 0)}</strong></span>
               <span>Attempts used: <strong>${attempts}/${maxAttempts}</strong></span>
               <span>Your rank: <strong>${mine.rank ? "#" + Number(mine.rank) : "-"}</strong></span>
               ${Number(mine.payout || 0) > 0 ? `<span>Prize won: <strong>+${Number(mine.payout)} ${icon}</strong></span>` : ""}
           </div>`
        : "";

    let actions = "";
    let statusNote = "";
    if (phase === "live") {
        statusNote = `<span class="group-pill ${liveCountdown(ev.endsAt) === "less than 1m" ? "danger" : "live-countdown"}">⏳ ${escLive(liveCountdown(ev.endsAt))} left</span>`;
        if (mine && attempts < maxAttempts) {
            actions = `<div class="group-actions">
                <a class="glass-btn nav-action tm-nav-keep" href="quiz.html?mode=event&eventId=${encodeURIComponent(ev.id)}&subject=${encodeURIComponent(ev.subject || "Technical Drawing")}">▶ Play Event Quiz</a>
                <span class="small text-muted align-self-center">Every score counts: points = quiz score (+10 bonus for a perfect 100%). ${maxAttempts - attempts} attempt${maxAttempts - attempts === 1 ? "" : "s"} left.</span>
            </div>`;
        } else if (mine) {
            actions = `<div class="group-actions">
                <span class="group-pill">✅ All ${maxAttempts} attempts used — waiting for the event to end</span>
            </div>`;
        } else {
            actions = `<div class="group-actions">
                <button type="button" class="glass-btn nav-action" data-event-action="enter" data-event-id="${escLive(ev.id)}">🎟️ Enter Live Event (free)</button>
                <span class="small text-muted align-self-center">Entry is free. You get up to ${maxAttempts} attempt${maxAttempts === 1 ? "" : "s"} in the ${escLive(ev.subject)} quiz.</span>
            </div>`;
        }
    } else if (phase === "upcoming") {
        statusNote = `<span class="group-pill">⏳ Starts in ${escLive(liveCountdown(ev.startsAt))}</span>`;
        actions = `<div class="group-actions"><span class="group-pill">📅 Opens ${escLive(formatLiveDate(ev.startsAt))} — enter when the event goes live</span></div>`;
    } else if (phase === "ended") {
        actions = `<div class="group-actions">
            <span class="group-pill">⌛ Event ended — finalising payouts…</span>
            <button type="button" class="secondary-btn nav-action" data-event-action="refresh">Refresh</button>
        </div>`;
    } else if (phase === "settled") {
        actions = `${renderEventPayouts(ev)}<div class="group-actions"><button type="button" class="secondary-btn nav-action" data-event-action="refresh">Refresh</button></div>`;
    }

    return `<article class="group-card live-event-card phase-${escLive(phase)}" id="event-${escLive(ev.id)}">
        <div class="group-card-head">
            <div>
                <h5 class="mb-1">${escLive(ev.title)} <span class="live-phase-badge ${escLive(phase)}">${LIVE_PHASE_LABEL[phase] || phase}</span></h5>
                <div class="group-meta">
                    <span class="group-pill">📘 ${escLive(ev.subject)}</span>
                    <span class="group-pill pool">${icon} Prize pool: ${Number(ev.rewardPool || 0)} ${word}</span>
                    <span class="group-pill">🎯 ${maxAttempts} attempt${maxAttempts === 1 ? "" : "s"}</span>
                    <span class="group-pill">👥 ${Number(ev.participantCount || 0)} joined</span>
                    <span class="group-pill">🕒 ${escLive(formatLiveDate(ev.startsAt))} → ${escLive(formatLiveDate(ev.endsAt))}</span>
                    ${statusNote}
                </div>
            </div>
        </div>
        ${ev.description ? `<p class="group-desc mb-0">${escLive(ev.description)}</p>` : ""}
        ${myStrip}
        ${actions}
        <div class="group-section-label">Leaderboard · top 3 share the pool 60% / 25% / 15%</div>
        ${renderEventLeaderboard(ev, phase)}
    </article>`;
}

function renderLiveSection(title, subtitle, events) {
    return `<section class="challenge-section">
        <div class="challenge-section-head"><h5>${title}</h5><span class="group-pill">${events.length}</span></div>
        ${events.length
            ? `<div class="group-grid">${events.map(renderLiveEventCard).join("")}</div>`
            : `<div class="glass-card p-4 text-center text-muted">${subtitle}</div>`}
    </section>`;
}

function renderLiveEvents() {
    const app = document.getElementById("liveEventsApp");
    if (!app || !liveState) return;
    const events = Array.isArray(liveState.events) ? liveState.events : [];
    const live = events.filter(ev => currentEventPhase(ev) === "live");
    const upcoming = events.filter(ev => currentEventPhase(ev) === "upcoming");
    const past = events.filter(ev => ["ended", "settled", "cancelled"].includes(currentEventPhase(ev)));

    app.innerHTML = `
        ${renderLiveSection("🔴 Live Now", "No live events right now. Check back soon — or scroll down for upcoming events.", live)}
        ${renderLiveSection("⏳ Upcoming", "No upcoming events scheduled yet. Your admin will announce new events here.", upcoming)}
        ${renderLiveSection("🏁 Past Events", "Finished events and their prize winners will appear here.", past)}
    `;
}
