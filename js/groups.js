/* =====================================================
   TECH MONSTER — STUDY GROUPS
   Cloud mode: /api/groups (D1). Offline/Electron mode:
   API.handleLocal -> Storage.localGroupAction (localStorage mirror).
   Costs, membership and payouts are always decided by the server
   in cloud mode; the client only renders state and sends actions.
   ===================================================== */
let groupsState = null;
let groupsUser = null;
let groupsNoticeTimer = null;

document.addEventListener("DOMContentLoaded", () => {
    groupsUser = Storage.getCurrentUser();
    if (!groupsUser) {
        window.location.href = "index.html";
        return;
    }
    document.body.dataset.accent = (groupsUser.profile || {}).accent || "blue";
    renderGroupBalances(groupsUser);

    const app = document.getElementById("groupsApp");
    if (app) {
        app.addEventListener("click", handleGroupsClick);
        app.addEventListener("submit", handleGroupsSubmit);
    }

    const params = new URLSearchParams(location.search);
    if (params.get("group")) groupsFocusId = params.get("group");

    loadGroups();
});

document.addEventListener("tm:user-updated", () => {
    const user = Storage.getCurrentUser();
    if (!user) return;
    groupsUser = user;
    renderGroupBalances(user);
});

let groupsFocusId = "";

function escGroups(value) {
    return Storage.escapeHTML(String(value ?? ""));
}

function renderGroupBalances(user) {
    const coinsEl = document.getElementById("groupsCoins");
    if (coinsEl) coinsEl.textContent = String(Number(user?.coins || 0));
    const gemsEl = document.getElementById("groupsDiamonds");
    if (gemsEl) gemsEl.textContent = String(Number(user?.diamonds || 0));
}

function showGroupsNotice(text, isError) {
    const box = document.getElementById("groupsNotice");
    if (!box) return;
    clearTimeout(groupsNoticeTimer);
    box.textContent = text || "";
    box.style.display = text ? "block" : "none";
    box.classList.toggle("is-error", Boolean(isError));
    box.classList.toggle("is-success", !isError && Boolean(text));
    box.style.background = isError ? "#fee2e2" : "#dcfce7";
    box.style.color = isError ? "#991b1b" : "#166534";
    if (text && !isError) {
        groupsNoticeTimer = setTimeout(() => { box.style.display = "none"; }, 8000);
    }
}

async function loadGroups() {
    try {
        const data = await API.groups();
        if (data?.error) throw new Error(data.error);
        if (data.user) {
            Storage.adoptServerUser(data.user);
            groupsUser = Storage.getCurrentUser() || data.user;
        }
        groupsState = data;
        renderGroupBalances(groupsUser || Storage.getCurrentUser());
        renderGroups();
    } catch (error) {
        const app = document.getElementById("groupsApp");
        if (app) {
            app.innerHTML = `<div class="glass-card p-4 text-center">
                <h5>Could not load groups</h5>
                <p class="small text-muted mb-3">${escGroups(error?.message || "Check your connection and try again.")}</p>
                <button type="button" class="glass-btn nav-action" id="groupsRetryBtn">Try again</button>
            </div>`;
            const retry = document.getElementById("groupsRetryBtn");
            if (retry) retry.addEventListener("click", loadGroups);
        }
    }
}

async function runGroupAction(action, payload, button) {
    if (button && button.classList.contains("is-busy")) return;
    if (button) {
        button.classList.add("is-busy");
        button.disabled = true;
        button.dataset.label = button.textContent;
        button.textContent = "Working…";
    }
    try {
        const data = await API.groupAction(action, payload);
        if (!data || data.error || data.success === false) {
            showGroupsNotice((data && (data.error || data.message)) || "Could not complete that action.", true);
            return;
        }
        if (data.user) {
            Storage.adoptServerUser(data.user);
            groupsUser = Storage.getCurrentUser() || data.user;
        }
        if (Array.isArray(data.groups)) groupsState = data;
        renderGroupBalances(groupsUser || Storage.getCurrentUser());
        showGroupsNotice(data.message || "Done!", false);
        renderGroups();
    } catch (error) {
        showGroupsNotice(error?.message || "Could not reach the server. Try again when online.", true);
    } finally {
        if (button && button.isConnected) {
            button.classList.remove("is-busy");
            button.disabled = false;
            if (button.dataset.label) button.textContent = button.dataset.label;
        }
    }
}

function handleGroupsClick(event) {
    const btn = event.target.closest("[data-group-action]");
    if (!btn) return;
    const action = btn.dataset.groupAction;
    const groupId = btn.dataset.groupId || "";
    const inviteId = btn.dataset.inviteId || "";
    const group = (groupsState?.groups || []).find(g => g.id === groupId);
    const invite = (groupsState?.invites || []).find(i => i.id === inviteId);

    if (action === "accept_invite") {
        const label = invite ? `"${invite.groupName}"` : "this group";
        const fee = Number(invite?.entryFee ?? groupsState?.costs?.entryFee ?? 25);
        if (!window.confirm(`Accept the invitation and join ${label}?\n\nEntry fee: ${fee} gold coins (added to the ${invite ? invite.prizePool : 0}-coin prize pool).`)) return;
        runGroupAction("accept_invite", { inviteId }, btn);
        return;
    }
    if (action === "decline_invite") {
        if (!window.confirm("Decline this invitation?")) return;
        runGroupAction("decline_invite", { inviteId }, btn);
        return;
    }
    if (action === "join") {
        const fee = Number(group?.entryFee ?? groupsState?.costs?.entryFee ?? 25);
        if (!window.confirm(`Join "${group?.name || "this group"}"?\n\nEntry fee: ${fee} gold coins (added to the prize pool).`)) return;
        runGroupAction("join", { groupId }, btn);
        return;
    }
    if (action === "make_public") {
        const cost = Number(groupsState?.costs?.makePublic ?? 50);
        if (!window.confirm(`Make "${group?.name || "this group"}" public for ${cost} gold coins?\n\nAny student will then be able to join by paying the entry fee.`)) return;
        runGroupAction("make_public", { groupId }, btn);
        return;
    }
    if (action === "leave") {
        if (!window.confirm(`Leave "${group?.name || "this group"}"?\n\nEntry fees already paid stay in the group prize pool.`)) return;
        runGroupAction("leave", { groupId }, btn);
        return;
    }
    if (action === "settle") {
        const ended = Boolean(group?.seasonEnded);
        const pool = Number(group?.prizePool || 0);
        const warning = ended
            ? `Settle Season ${group?.season || 1} and pay the ${pool}-coin prize pool to the top scorers?`
            : `End Season ${group?.season || 1} early and pay the ${pool}-coin prize pool to the top scorers? A new season starts immediately.`;
        if (!window.confirm(warning)) return;
        runGroupAction("settle", { groupId }, btn);
        return;
    }
}

function handleGroupsSubmit(event) {
    const form = event.target.closest("form[data-group-form]");
    if (!form) return;
    event.preventDefault();
    const kind = form.dataset.groupForm;
    const btn = form.querySelector('button[type="submit"]');
    if (kind === "create") {
        const name = (form.querySelector('[name="name"]')?.value || "").trim();
        const subject = form.querySelector('[name="subject"]')?.value || "Technical Drawing";
        const description = (form.querySelector('[name="description"]')?.value || "").trim();
        if (name.length < 3) {
            showGroupsNotice("Group name must be at least 3 characters.", true);
            return;
        }
        const cost = Number(groupsState?.costs?.create ?? 100);
        const coins = Number(Storage.getCurrentUser()?.coins || 0);
        if (coins < cost) {
            showGroupsNotice(`Creating a group costs ${cost} gold coins. You need ${cost - coins} more.`, true);
            return;
        }
        runGroupAction("create", { name, subject, description }, btn);
        return;
    }
    if (kind === "invite") {
        const groupId = form.dataset.groupId || "";
        const username = (form.querySelector('[name="username"]')?.value || "").trim();
        if (!username) {
            showGroupsNotice("Enter the username of the student you want to invite.", true);
            return;
        }
        const cost = Number(groupsState?.costs?.invite ?? 15);
        const coins = Number(Storage.getCurrentUser()?.coins || 0);
        if (coins < cost) {
            showGroupsNotice(`Inviting a student costs ${cost} gold coins. You need ${cost - coins} more.`, true);
            return;
        }
        runGroupAction("invite", { groupId, username }, btn);
    }
}

function groupDaysLeft(iso) {
    if (!iso) return 0;
    const now = Date.parse(groupsState?.serverNow || new Date().toISOString());
    const end = Date.parse(iso);
    if (!Number.isFinite(now) || !Number.isFinite(end)) return 0;
    const ms = end - now;
    if (ms <= 0) return 0;
    return Math.max(1, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

function groupFormatDate(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function groupInitial(name) {
    const text = String(name || "?").trim();
    return (text.charAt(0) || "?").toUpperCase();
}

function groupTitleBadge(titleId) {
    if (!titleId) return "";
    const name = Storage.cosmeticName ? Storage.cosmeticName(titleId) : "";
    return name ? `<span class="tm-cosmetic-title">${escGroups(name)}</span>` : "";
}

function groupAvatarHTML(member) {
    const frame = member.frame ? ` data-frame="${escGroups(member.frame)}"` : "";
    return `<span class="member-avatar"${frame} aria-hidden="true">${escGroups(groupInitial(member.name))}</span>`;
}

function renderLeaderboard(group) {
    const rows = Array.isArray(group.leaderboard) ? group.leaderboard : [];
    if (!rows.length) {
        return `<div class="empty-state small text-muted">No members yet. Be the first to join!</div>`;
    }
    const me = groupsUser?.id;
    return `<div class="group-leaderboard" aria-label="Leaderboard for ${escGroups(group.name)}">
        ${rows.map(m => {
            const isMe = m.studentId === me;
            const roleTag = m.role === "owner" ? `<span class="group-pill owner" title="Group owner">👑 Owner</span>` : "";
            const frame = m.frame ? ` data-frame="${escGroups(m.frame)}"` : "";
            return `<div class="lb-row ${isMe ? "is-me" : ""}">
                <span class="lb-rank">#${Number(m.rank || 0) || "-"}</span>
                <span class="lb-member">
                    <span class="member-avatar"${frame} aria-hidden="true">${escGroups(groupInitial(m.name))}</span>
                    <span class="lb-name"><strong>${escGroups(m.name)}</strong>${isMe ? ` <span class="group-pill you">You</span>` : ""}${roleTag}${groupTitleBadge(m.title)}</span>
                </span>
                <span class="lb-points"><strong>${Number(m.points || 0)}</strong> pts</span>
                <span class="lb-attempts">${Number(m.attempts || 0)} quiz${Number(m.attempts || 0) === 1 ? "" : "zes"}</span>
            </div>`;
        }).join("")}
    </div>`;
}

function renderPayouts(group) {
    const payouts = Array.isArray(group.payouts) ? group.payouts : [];
    if (!payouts.length) return "";
    return `<details class="group-payouts">
        <summary>🏅 Past podiums (${payouts.length})</summary>
        <ul class="group-payout-list">
            ${payouts.map(p => `<li><span class="group-pill">Season ${Number(p.season || 1)}</span> <strong>#${Number(p.rank || 1)}</strong> ${escGroups(p.name)} — ${Number(p.points || 0)} pts · <strong>+${Number(p.amount || 0)} 🪙</strong></li>`).join("")}
        </ul>
    </details>`;
}

function renderGroupCard(group) {
    const costs = groupsState?.costs || { create: 100, invite: 15, makePublic: 50, entryFee: 25 };
    const me = groupsUser?.id;
    const isOwner = group.ownerId === me || group.myRole === "owner";
    const isMember = Boolean(group.isMember);
    const daysLeft = groupDaysLeft(group.seasonEndsAt);
    const endedText = group.seasonEnded ? "Season ended — settle to pay winners" : `Season ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"} (${groupFormatDate(group.seasonEndsAt)})`;
    const visibility = group.isPublic
        ? `<span class="group-pill public">🌍 Public</span>`
        : `<span class="group-pill private">🔒 Private</span>`;
    const myStrip = isMember
        ? `<div class="group-my-stats">
               <span>Your points: <strong>${Number(group.myPoints || 0)}</strong></span>
               <span>Your quizzes: <strong>${Number(group.myAttempts || 0)}</strong></span>
               <span>Your rank: <strong>${group.myRank ? "#" + Number(group.myRank) : "-"}</strong></span>
           </div>`
        : "";

    const actions = [];
    if (isMember) {
        actions.push(`<a class="glass-btn nav-action tm-nav-keep" href="quiz.html?mode=group&groupId=${encodeURIComponent(group.id)}&subject=${encodeURIComponent(group.subject || "Technical Drawing")}">▶ Play Group Quiz</a>`);
        if (isOwner && !group.isPublic) {
            actions.push(`<button type="button" class="secondary-btn nav-action" data-group-action="make_public" data-group-id="${escGroups(group.id)}">🌍 Make Public · ${Number(costs.makePublic)} 🪙</button>`);
        }
        if (group.seasonEnded) {
            actions.push(`<button type="button" class="glass-btn nav-action" data-group-action="settle" data-group-id="${escGroups(group.id)}">🏁 Settle Season &amp; Pay Winners</button>`);
        } else if (isOwner && Number(group.totalPoints || 0) > 0) {
            actions.push(`<button type="button" class="secondary-btn nav-action" data-group-action="settle" data-group-id="${escGroups(group.id)}">🏁 Settle Season Early</button>`);
        }
        if (!isOwner) {
            actions.push(`<button type="button" class="secondary-btn nav-action danger" data-group-action="leave" data-group-id="${escGroups(group.id)}">Leave Group</button>`);
        }
    } else if (group.isPublic) {
        if (group.hasPendingInvite) {
            actions.push(`<span class="group-pill invite-pending">✉️ Invitation pending — check your invitations above</span>`);
        } else {
            actions.push(`<button type="button" class="glass-btn nav-action" data-group-action="join" data-group-id="${escGroups(group.id)}">🎟️ Join for ${Number(group.entryFee || costs.entryFee)} 🪙</button>`);
        }
    }

    return `<article class="group-card ${group.seasonEnded ? "is-ended" : ""}" id="group-${escGroups(group.id)}">
        <div class="group-card-head">
            <div>
                <h5 class="mb-1">${escGroups(group.name)} ${visibility}</h5>
                <div class="group-meta">
                    <span class="group-pill">📘 ${escGroups(group.subject)}</span>
                    <span class="group-pill">👑 ${escGroups(group.ownerName)}${isOwner ? " (you)" : ""}</span>
                    <span class="group-pill">👥 ${Number(group.memberCount || 0)}/${Number(group.maxMembers || 30)}</span>
                    <span class="group-pill pool">🪙 Prize pool: ${Number(group.prizePool || 0)}</span>
                    <span class="group-pill">🎟️ Entry fee: ${Number(group.entryFee || costs.entryFee)} 🪙</span>
                    <span class="group-pill ${group.seasonEnded ? "danger" : ""}">Season ${Number(group.season || 1)} · ${escGroups(endedText)}</span>
                </div>
            </div>
        </div>
        ${group.description ? `<p class="group-desc mb-0">${escGroups(group.description)}</p>` : ""}
        ${myStrip}
        <div class="group-section-label">Leaderboard · points from verified quiz scores</div>
        ${renderLeaderboard(group)}
        ${renderPayouts(group)}
        ${actions.length ? `<div class="group-actions">${actions.join("")}</div>` : ""}
        ${isMember ? `<form class="group-invite-form" data-group-form="invite" data-group-id="${escGroups(group.id)}">
            <input class="form-control form-control-sm" name="username" placeholder="Invite a student by username" maxlength="50" autocomplete="off" required>
            <button type="submit" class="secondary-btn nav-action">✉️ Invite · ${Number(costs.invite)} 🪙</button>
        </form>` : ""}
    </article>`;
}

function renderInvitations(invites) {
    if (!invites.length) return "";
    return `<section class="challenge-section">
        <div class="challenge-section-head"><h5>✉️ Invitations waiting for you</h5><span class="group-pill">${invites.length} pending</span></div>
        <div class="group-grid">
            ${invites.map(inv => {
                const fee = Number(inv.entryFee || 25);
                const daysLeft = groupDaysLeft(inv.seasonEndsAt);
                return `<article class="group-card invite-card">
                    <div>
                        <h5 class="mb-1">${escGroups(inv.groupName)}</h5>
                        <div class="group-meta">
                            <span class="group-pill">📘 ${escGroups(inv.subject)}</span>
                            <span class="group-pill">Invited by ${escGroups(inv.inviterName)}</span>
                            <span class="group-pill pool">🪙 Prize pool: ${Number(inv.prizePool || 0)}</span>
                            <span class="group-pill">🎟️ Entry fee: ${fee} 🪙</span>
                            <span class="group-pill">Season ${Number(inv.season || 1)} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left</span>
                        </div>
                    </div>
                    <p class="small text-muted mb-0">Accepting pays the ${fee}-coin entry fee into the prize pool and adds you to the leaderboard.</p>
                    <div class="group-actions">
                        <button type="button" class="glass-btn nav-action" data-group-action="accept_invite" data-invite-id="${escGroups(inv.id)}">✅ Accept &amp; Pay ${fee} 🪙</button>
                        <button type="button" class="secondary-btn nav-action" data-group-action="decline_invite" data-invite-id="${escGroups(inv.id)}">Decline</button>
                    </div>
                </article>`;
            }).join("")}
        </div>
    </section>`;
}

function renderGroups() {
    const app = document.getElementById("groupsApp");
    if (!app || !groupsState) return;
    const state = groupsState;
    const costs = state.costs || { create: 100, invite: 15, makePublic: 50, entryFee: 25, seasonDays: 14, maxMembers: 30 };
    const groups = Array.isArray(state.groups) ? state.groups : [];
    const invites = Array.isArray(state.invites) ? state.invites : [];
    const user = Storage.getCurrentUser() || groupsUser;
    const myGroups = groups.filter(g => g.isMember);
    const publicGroups = groups.filter(g => g.isPublic && !g.isMember);

    const subjectOptions = (() => {
        const defaults = (typeof TMSubjects !== "undefined" && TMSubjects.listDefault) ? TMSubjects.listDefault() : ["Technical Drawing", "English", "Maths", "Science", "SES"];
        const allowed = Storage.filterAllowedSubjects(user, defaults.map(name => ({ name }))).map(s => s.name);
        const list = allowed.length ? allowed : defaults;
        return list.map(name => `<option value="${escGroups(name)}">${escGroups((typeof TMSubjects !== "undefined" && TMSubjects.label) ? TMSubjects.label(name) : name)}</option>`).join("");
    })();

    app.innerHTML = `
        <form class="glass-card group-create-card" data-group-form="create">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <h5 class="mb-0">➕ Create a Group</h5>
                <span class="coins-pill" title="Creation cost">${Number(costs.create)} 🪙</span>
            </div>
            <div class="row g-2">
                <div class="col-md-4">
                    <label class="form-label small fw-bold" for="newGroupName">Group name</label>
                    <input id="newGroupName" class="form-control" name="name" maxlength="40" minlength="3" placeholder="e.g. TD Squad" required autocomplete="off">
                </div>
                <div class="col-md-3">
                    <label class="form-label small fw-bold" for="newGroupSubject">Subject</label>
                    <select id="newGroupSubject" class="form-select" name="subject">${subjectOptions}</select>
                </div>
                <div class="col-md-5">
                    <label class="form-label small fw-bold" for="newGroupDesc">Description <span class="text-muted fw-normal">(optional)</span></label>
                    <input id="newGroupDesc" class="form-control" name="description" maxlength="240" placeholder="What is your group about?" autocomplete="off">
                </div>
            </div>
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3">
                <small class="text-muted">Costs: create ${Number(costs.create)} 🪙 · invite ${Number(costs.invite)} 🪙 · make public ${Number(costs.makePublic)} 🪙 · entry fee ${Number(costs.entryFee)} 🪙 (goes to the prize pool). Each season lasts ${Number(costs.seasonDays || 14)} days; top 3 scorers share the pool 60% / 25% / 15%.</small>
                <button type="submit" class="glass-btn nav-action">Create Group · ${Number(costs.create)} 🪙</button>
            </div>
        </form>

        ${renderInvitations(invites)}

        <section class="challenge-section">
            <div class="challenge-section-head"><h5>⭐ My Groups</h5><span class="group-pill">${myGroups.length}</span></div>
            ${myGroups.length
                ? `<div class="group-grid">${myGroups.map(renderGroupCard).join("")}</div>`
                : `<div class="glass-card p-4 text-center text-muted">You're not in a group yet. Create one above, accept an invitation, or join a public group below.</div>`}
        </section>

        <section class="challenge-section">
            <div class="challenge-section-head"><h5>🌍 Public Groups</h5><span class="group-pill">${publicGroups.length}</span></div>
            ${publicGroups.length
                ? `<div class="group-grid">${publicGroups.map(renderGroupCard).join("")}</div>`
                : `<div class="glass-card p-4 text-center text-muted">No public groups to join right now. Private groups only appear when a member invites you.</div>`}
        </section>
    `;

    if (groupsFocusId) {
        const target = document.getElementById(`group-${groupsFocusId}`);
        if (target) {
            target.classList.add("is-focus");
            target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        groupsFocusId = "";
    }
}
