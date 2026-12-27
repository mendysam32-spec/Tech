let selectedAvatar = "avatar1";
let selectedAccent = "blue";
let selectedPhoto = "";
let settingsUser = null;
let premiumPanelOpen = false;

document.addEventListener("DOMContentLoaded", () => {
    settingsUser = Storage.getCurrentUser();
    if (!settingsUser) {
        window.location.href = "index.html";
        return;
    }

    selectedAvatar = settingsUser.profile?.avatar || "avatar1";
    selectedAccent = settingsUser.profile?.accent || "blue";
    if (!Storage.isThemeUnlocked(settingsUser, selectedAccent)) selectedAccent = "blue";
    selectedPhoto = settingsUser.profile?.profilePhoto || "";
    renderAvatarPicker();
    renderThemePicker();
    hydrateForm(settingsUser);
    renderCosmeticShop();
    renderDeviceAccounts();

    document.getElementById("profilePhoto").addEventListener("change", handlePhotoUpload);
    document.getElementById("removePhoto").addEventListener("click", () => {
        selectedPhoto = "";
        if (selectedAvatar === "custom-photo") selectedAvatar = "avatar1";
        document.getElementById("profilePhoto").value = "";
        renderAvatarPicker();
        document.getElementById("photoHint").textContent = "Photo removed from your avatar choices. Save your account to finish.";
    });
    document.getElementById("settingsForm").addEventListener("submit", saveSettings);

    const tipsToggle = document.getElementById("tipsEnabled");
    if (tipsToggle) {
        tipsToggle.addEventListener("change", async () => {
            const enabled = tipsToggle.checked;
            const msg = document.getElementById("tipsMessage");
            if (msg) {
                msg.className = "small mt-2 text-muted";
                msg.textContent = "Saving...";
            }
            const user = Storage.getCurrentUser() || settingsUser;
            const profile = { ...(user.profile || {}), tipsEnabled: enabled };
            try {
                const data = await API.saveProfile(profile);
                Storage.adoptServerUser(data.user);
                settingsUser = Storage.getCurrentUser() || settingsUser;
                if (msg) {
                    msg.className = "small mt-2 text-success";
                    msg.textContent = enabled
                        ? "Tips enabled. New accounts will see the welcome tour and dashboard tips."
                        : "Tips turned off. The welcome tour will not start automatically.";
                }
            } catch (_) {
                Storage.applyProfile({ tipsEnabled: enabled });
                settingsUser = Storage.getCurrentUser() || settingsUser;
                if (msg) {
                    msg.className = "small mt-2 text-success";
                    msg.textContent = enabled
                        ? "Tips enabled (saved on this device)."
                        : "Tips turned off (saved on this device).";
                }
            }
        });
    }
});

function hydrateForm(user) {
    const profile = { ...TM_DEFAULT_PROFILE, ...(user.profile || {}) };
    document.getElementById("nickname").value = profile.nickname || "";
    document.getElementById("motivationStyle").value = profile.motivationStyle;
    document.getElementById("quizLength").value = String(profile.quizLength);
    document.getElementById("timerMode").value = profile.timerMode;
    document.getElementById("feedbackMode").value = profile.feedbackMode;
    document.getElementById("dailyGoal").value = String(profile.dailyGoal);
    document.getElementById("soundEnabled").checked = Boolean(profile.soundEnabled);
    const tipsToggle = document.getElementById("tipsEnabled");
    if (tipsToggle) tipsToggle.checked = profile.tipsEnabled !== false;
    document.body.dataset.accent = selectedAccent;

    const ultimate = Storage.canUseUltimate(user);
    document.getElementById("profilePhoto").disabled = !ultimate;
    document.getElementById("removePhoto").disabled = !ultimate || !selectedPhoto;
    document.getElementById("photoHint").textContent = ultimate
        ? (selectedPhoto ? "Photo active. You can replace or delete it." : "Unlocked. Upload a small square photo for your profile and certificate.")
        : "Locked until 95% best score or Level 10.";
}

function renderAvatarPicker() {
    const picker = document.getElementById("avatarPicker");
    picker.innerHTML = "";

    const safePhoto = /^(?:data:image\/|https?:\/\/)/i.test(selectedPhoto)
        ? Storage.escapeHTML(selectedPhoto)
        : "";
    if (Storage.canUseUltimate(settingsUser) && safePhoto) {
        const photoButton = document.createElement("button");
        photoButton.type = "button";
        photoButton.className = `avatar-choice ${selectedAvatar === "custom-photo" ? "selected" : ""}`;
        photoButton.innerHTML = `<img src="${safePhoto}" alt="My uploaded photo"><small>My Photo</small>`;
        photoButton.title = "Use my uploaded photo as profile picture";
        photoButton.addEventListener("click", () => { selectedAvatar = "custom-photo"; renderAvatarPicker(); });
        picker.appendChild(photoButton);
    }

    TM_AVATARS.forEach(choice => {
        const unlocked = Storage.isAvatarUnlocked(settingsUser, choice.id);
        const button = document.createElement("button");
        button.type = "button";
        button.className = `avatar-choice ${choice.id === selectedAvatar ? "selected" : ""} ${unlocked ? "" : "locked"}`;
        button.innerHTML = unlocked ? `<img src="${choice.image}" alt="${choice.name}"><small>${choice.name}</small>` : "LOCK";
        button.title = unlocked ? choice.name : `${choice.name} is locked`;
        button.disabled = !unlocked;
        button.addEventListener("click", () => { selectedAvatar = choice.id; renderAvatarPicker(); });
        picker.appendChild(button);
    });
}

function formatDays(days) {
    return Storage.formatDaysLabel ? Storage.formatDaysLabel(days) : `${days} days`;
}

function formatExpiry(expiry) {
    return Storage.formatExpiryDate ? Storage.formatExpiryDate(expiry) : new Date(Number(expiry)).toLocaleDateString();
}

function isPremiumTheme(themeId) {
    return themeId === "sunset" || themeId === "galaxy";
}

function renderThemePicker() {
    const picker = document.getElementById("themePicker");
    if (!picker) return;
    picker.innerHTML = "";
    settingsUser = Storage.getCurrentUser() || settingsUser;

    TM_THEMES.forEach(theme => {
        const unlocked = Storage.isThemeUnlocked(settingsUser, theme.id);
        const premium = isPremiumTheme(theme.id);
        const button = document.createElement("button");
        button.type = "button";
        button.className = `accent-swatch ${theme.id} ${premium ? "premium" : ""} ${theme.id === selectedAccent ? "selected" : ""} ${unlocked ? "" : "locked"}`;
        button.textContent = unlocked ? "" : (premium ? "🪙" : "x");
        button.title = unlocked ? theme.name : (premium ? `${theme.name} — unlock with coins` : `${theme.name} is locked`);
        button.setAttribute("aria-label", theme.name);
        button.disabled = !unlocked && !premium;
        button.addEventListener("click", () => {
            if (!unlocked) {
                renderPremiumThemePanel(true);
                return;
            }
            selectedAccent = theme.id;
            document.body.dataset.accent = selectedAccent;
            renderThemePicker();
        });
        picker.appendChild(button);
    });
    renderPremiumThemePanel(premiumPanelOpen);
}

function renderPremiumThemePanel(open = premiumPanelOpen) {
    premiumPanelOpen = Boolean(open);
    const panel = document.getElementById("premiumThemePanel");
    if (!panel) return;
    if (!premiumPanelOpen) {
        panel.style.display = "none";
        panel.innerHTML = "";
        return;
    }
    const user = Storage.getCurrentUser() || settingsUser;
    const active = Storage.isFeatureUnlocked(user, "premium_themes");
    const unlocks = Storage.getFeatureUnlocks(user);
    const expiry = Number(unlocks.premium_themes || 0);
    const coins = Number(user?.coins || 0);
    panel.style.display = "";
    panel.innerHTML = `
        <div class="premium-theme-head">
            <strong>${active ? "🎨 Premium Themes active" : "🔒 Unlock Premium Themes"}</strong>
            <button type="button" class="premium-close" aria-label="Close">✕</button>
        </div>
        <p class="small mb-2">${active
            ? `Sunset Pro and Galaxy Pro are available until ${Storage.escapeHTML(formatExpiry(expiry))}.`
            : "Spend your gold coins to unlock the Sunset Pro and Galaxy Pro accents."}</p>
        <div class="premium-options d-flex flex-wrap gap-2"></div>
        <div class="small text-muted mt-2">Your coins: <strong>${coins}</strong> 🪙 · <a href="challenges.html" class="tm-link tm-nav-keep">Earn coins from challenges</a></div>
        <div class="small mt-1" id="premiumThemeMessage"></div>`;
    panel.querySelector(".premium-close").addEventListener("click", () => renderPremiumThemePanel(false));

    const options = panel.querySelector(".premium-options");
    Storage.featurePriceEntries("premium_themes").forEach(opt => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "feature-price-btn";
        const affordable = coins >= opt.coins;
        btn.disabled = !affordable;
        btn.title = affordable ? `${active ? "Extend" : "Unlock"} for ${opt.coins} coins` : `Need ${opt.coins - coins} more coins`;
        btn.innerHTML = `<strong>${Storage.escapeHTML(formatDays(opt.days))}</strong><span>${opt.coins} 🪙</span>`;
        btn.addEventListener("click", async () => {
            btn.disabled = true;
            const res = await Storage.unlockFeature("premium_themes", opt.coins);
            if (res && res.success) {
                settingsUser = Storage.getCurrentUser() || settingsUser;
                if (!isPremiumTheme(selectedAccent)) {
                    selectedAccent = "sunset";
                    document.body.dataset.accent = selectedAccent;
                }
                renderThemePicker();
                renderPremiumThemePanel(true);
                const msg = document.getElementById("premiumThemeMessage");
                if (msg) {
                    msg.className = "small mt-1 text-success";
                    msg.textContent = `Premium themes unlocked for ${formatDays(res.days || opt.days)}! Pick Sunset Pro or Galaxy Pro above.`;
                }
                const settingsMsg = document.getElementById("settingsMessage");
                if (settingsMsg) settingsMsg.textContent = "Premium themes unlocked. Save your account to keep your new accent.";
            } else {
                renderPremiumThemePanel(true);
                const msg = document.getElementById("premiumThemeMessage");
                if (msg) {
                    msg.className = "small mt-1 text-danger";
                    msg.textContent = (res && res.error) || "Could not unlock premium themes.";
                }
            }
        });
        options.appendChild(btn);
    });
}

/* ============================================================
   COSMETIC SHOP — spend diamonds on avatar frames & titles
   ============================================================ */
function renderCosmeticShop() {
    const frameGrid = document.getElementById("frameShopGrid");
    const titleGrid = document.getElementById("titleShopGrid");
    if (!frameGrid || !titleGrid) return;
    const user = Storage.getCurrentUser() || settingsUser;
    settingsUser = user;
    const esc = Storage.escapeHTML;
    const diamonds = Number(user?.diamonds || 0);
    const coins = Number(user?.coins || 0);
    const diamondsEl = document.getElementById("shopDiamonds");
    if (diamondsEl) diamondsEl.textContent = String(diamonds);
    const coinsEl = document.getElementById("shopCoins");
    if (coinsEl) coinsEl.textContent = String(coins);
    const cosmetics = Storage.getCosmetics(user);
    const equippedTitle = Storage.getEquippedTitle(user);

    const buildItem = (item) => {
        const owned = cosmetics.owned.includes(item.id);
        const equipped = item.type === "frame" ? cosmetics.frame === item.id : cosmetics.title === item.id;
        const card = document.createElement("div");
        card.className = `cosmetic-card ${owned ? "is-owned" : ""} ${equipped ? "is-equipped" : ""}`;
        card.dataset.cosmetic = item.id;

        const preview = document.createElement("div");
        preview.className = "cosmetic-preview";
        if (item.type === "frame") {
            preview.innerHTML = `<span class="cosmetic-frame-demo avatar-bubble" data-frame="${esc(item.id)}">TM</span>`;
        } else {
            preview.innerHTML = `<span class="tm-cosmetic-title">${esc(item.name)}</span>`;
        }

        const info = document.createElement("div");
        info.className = "cosmetic-info";
        info.innerHTML = `<strong>${esc(item.name)}</strong><span class="cosmetic-price">${owned ? "Owned" : `💎 ${Number(item.price)}`}</span>`;

        const actions = document.createElement("div");
        actions.className = "cosmetic-actions";
        const msg = document.getElementById("cosmeticShopMessage");
        const say = (text, isError) => {
            if (!msg) return;
            msg.className = `small mb-2 ${isError ? "text-danger" : "text-success"}`;
            msg.textContent = text;
        };

        if (!owned) {
            const affordable = diamonds >= Number(item.price);
            const buyBtn = document.createElement("button");
            buyBtn.type = "button";
            buyBtn.className = "glass-btn nav-action cosmetic-btn";
            buyBtn.innerHTML = `Buy <span>💎 ${Number(item.price)}</span>`;
            buyBtn.disabled = !affordable;
            buyBtn.title = affordable ? `Buy ${item.name} for ${item.price} diamonds` : `Need ${Number(item.price) - diamonds} more diamonds`;
            buyBtn.addEventListener("click", async () => {
                buyBtn.disabled = true;
                buyBtn.textContent = "Buying…";
                const res = await Storage.buyCosmetic(item.id);
                if (res && res.success) {
                    settingsUser = Storage.getCurrentUser() || settingsUser;
                    say(`${item.name} unlocked and equipped! ${res.diamondsRemaining ?? Storage.getDiamonds()} gems left.`, false);
                } else {
                    say((res && res.error) || "Could not buy this item.", true);
                }
                renderCosmeticShop();
            });
            actions.appendChild(buyBtn);
        } else if (equipped) {
            const offBtn = document.createElement("button");
            offBtn.type = "button";
            offBtn.className = "secondary-btn nav-action cosmetic-btn";
            offBtn.textContent = "Unequip";
            offBtn.addEventListener("click", async () => {
                const res = await Storage.equipCosmetic("", item.type);
                settingsUser = Storage.getCurrentUser() || settingsUser;
                if (res && res.success) say(`${item.name} unequipped.`, false);
                else say((res && res.error) || "Could not update cosmetics.", true);
                renderCosmeticShop();
            });
            actions.appendChild(offBtn);
        } else {
            const equipBtn = document.createElement("button");
            equipBtn.type = "button";
            equipBtn.className = "glass-btn nav-action cosmetic-btn";
            equipBtn.textContent = "Equip";
            equipBtn.addEventListener("click", async () => {
                const res = await Storage.equipCosmetic(item.id);
                settingsUser = Storage.getCurrentUser() || settingsUser;
                if (res && res.success) say(`${item.name} equipped.`, false);
                else say((res && res.error) || "Could not update cosmetics.", true);
                renderCosmeticShop();
            });
            actions.appendChild(equipBtn);
        }

        card.append(preview, info, actions);
        return card;
    };

    frameGrid.innerHTML = "";
    titleGrid.innerHTML = "";
    Storage.cosmeticList().forEach(item => {
        (item.type === "frame" ? frameGrid : titleGrid).appendChild(buildItem(item));
    });
    if (equippedTitle) {
        const msg = document.getElementById("cosmeticShopMessage");
        if (msg && !msg.textContent) {
            msg.className = "small mb-2 text-muted";
            msg.textContent = `Currently equipped title: ${equippedTitle}`;
        }
    }
}

function resizeImage(file, maxSize = 420, quality = 0.82) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const reader = new FileReader();
        reader.onload = () => { img.src = reader.result; };
        reader.onerror = reject;
        img.onload = () => {
            const canvas = document.createElement("canvas");
            const size = Math.min(maxSize, Math.max(img.width, img.height));
            const scale = size / Math.max(img.width, img.height);
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function handlePhotoUpload(event) {
    const file = event.target.files?.[0];
    if (!file || !Storage.canUseUltimate(settingsUser)) return;
    document.getElementById("photoHint").textContent = "Preparing photo...";
    try {
        selectedPhoto = await resizeImage(file);
        selectedAvatar = "custom-photo";
        document.getElementById("removePhoto").disabled = false;
        renderAvatarPicker();
        document.getElementById("photoHint").textContent = "Photo ready and added beside your avatars. Save your account to use it.";
    } catch (_) {
        document.getElementById("photoHint").textContent = "Could not prepare this photo. Try a smaller image.";
    }
}

async function saveSettings(event) {
    event.preventDefault();
    const msg = document.getElementById("settingsMessage");
    const profile = {
        nickname: document.getElementById("nickname").value.trim(),
        avatar: selectedAvatar,
        accent: selectedAccent,
        motivationStyle: document.getElementById("motivationStyle").value,
        quizLength: Number(document.getElementById("quizLength").value),
        timerMode: document.getElementById("timerMode").value,
        feedbackMode: document.getElementById("feedbackMode").value,
        dailyGoal: Number(document.getElementById("dailyGoal").value),
        soundEnabled: document.getElementById("soundEnabled").checked,
        profilePhoto: selectedPhoto,
        unlockedAvatars: settingsUser.profile?.unlockedAvatars || ["avatar1"],
        successfulQuizzes: Number(settingsUser.profile?.successfulQuizzes || 0),
        tipsEnabled: document.getElementById("tipsEnabled") ? document.getElementById("tipsEnabled").checked : (settingsUser.profile?.tipsEnabled !== false),
        tutorialDone: Boolean(settingsUser.profile?.tutorialDone)
    };

    msg.textContent = "Saving your account...";
    try {
        const data = await API.saveProfile(profile);
        Storage.adoptServerUser(data.user);
        settingsUser = Storage.getCurrentUser();
        selectedAccent = settingsUser.profile?.accent || selectedAccent;
        renderThemePicker();
        hydrateForm(settingsUser);
        msg.textContent = "Saved. Your account behavior has been updated.";
    } catch (_) {
        Storage.applyProfile(profile);
        settingsUser = Storage.getCurrentUser();
        selectedAccent = settingsUser.profile?.accent || selectedAccent;
        renderThemePicker();
        hydrateForm(settingsUser);
        msg.textContent = "Saved locally. Cloud sync will work when the API is available.";
    }
}

function renderDeviceAccounts() {
    const list = document.getElementById("deviceAccountsList");
    const countEl = document.getElementById("deviceAccountsCount");
    const message = document.getElementById("deviceAccountsMessage");
    if (!list) return;

    const accounts = Storage.getSavedAccounts();
    const current = Storage.getCurrentUser();
    const currentKey = current ? Storage.accountKey(current) : "";
    const max = typeof TM_MAX_SAVED_ACCOUNTS !== "undefined" ? TM_MAX_SAVED_ACCOUNTS : 3;
    if (countEl) countEl.textContent = `${accounts.length} of ${max}`;
    list.innerHTML = "";

    accounts.forEach((account) => {
        const key = account.accountKey || Storage.accountKey(account);
        const isCurrent = key === currentKey;
        const label = account.profile?.nickname || account.name || account.username || "Student";

        const row = document.createElement("div");
        row.className = "d-flex align-items-center justify-content-between gap-2 border rounded-3 p-2 px-3 bg-white";

        const info = document.createElement("div");
        info.style.minWidth = "0";
        const name = document.createElement("strong");
        name.textContent = label;
        const meta = document.createElement("div");
        meta.className = "small text-muted text-truncate";
        meta.textContent = `@${account.username || account.name || "student"} · ${account.class || account.studentClass || "General"}`;
        info.appendChild(name);
        info.appendChild(meta);

        const actions = document.createElement("div");
        actions.className = "d-flex gap-2 flex-shrink-0 align-items-center";

        if (isCurrent) {
            const badge = document.createElement("span");
            badge.className = "badge text-bg-primary";
            badge.textContent = "Active";
            actions.appendChild(badge);
        } else {
            const switchBtn = document.createElement("button");
            switchBtn.type = "button";
            switchBtn.className = "btn btn-sm btn-outline-primary";
            switchBtn.textContent = "Switch";
            switchBtn.addEventListener("click", () => {
                if (Storage.activateSavedAccount(key)) window.location.href = "dashboard.html";
            });
            actions.appendChild(switchBtn);
        }

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-sm btn-outline-danger";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", () => {
            if (!window.confirm(`Remove "${label}" from this device? You can log back in with its username and password.`)) return;
            Storage.removeSavedAccount(key);
            if (isCurrent) {
                window.location.href = "index.html";
                return;
            }
            renderDeviceAccounts();
        });
        actions.appendChild(removeBtn);

        row.appendChild(info);
        row.appendChild(actions);
        list.appendChild(row);
    });

    if (accounts.length >= max) {
        if (message) message.textContent = `Limit reached: ${max} accounts on this device. Remove one to add another.`;
        return;
    }
    if (message) message.textContent = "";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "secondary-btn nav-action mt-2 align-self-start";
    addBtn.textContent = "＋ Add another account";
    addBtn.addEventListener("click", () => { window.location.href = "index.html?add=1"; });
    list.appendChild(addBtn);
}
