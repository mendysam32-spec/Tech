/* Tech Monster — Level-Up Celebration System */
window.LevelUp = (function () {
    const LEVEL_EMOJI = ["👾", "🐉", "🦁", "🐯", "🦊", "🐺", "🐻", "🐘", "🦄", "👑"];
    const METALLIC = ["#ffd700", "#c0c0c0", "#e5e4e2", "#b87333", "#ffd700"];
    // Safety net: the celebration must never trap the user on a locked screen.
    const AUTO_DISMISS_MS = 20000;

    let audioCtx = null;
    let confettiStop = null;

    function levelColor(level) {
        const hue = ((level - 1) * 47) % 360;
        return `hsl(${hue}, 85%, 55%)`;
    }
    function confettiPalette(level) {
        const p = levelColor(level);
        return [p, levelColor(level + 2), ...METALLIC];
    }

    // One shared AudioContext: the old code opened (and closed) a new one for
    // every coin tick, which browsers throttle and can leave silent.
    function audioContext() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            if (!audioCtx || audioCtx.state === "closed") audioCtx = new AC();
            if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
            return audioCtx;
        } catch (_) { return null; }
    }

    function playChime() {
        try {
            const ctx = audioContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const notes = [523.25, 659.25, 783.99, 1046.50];
            notes.forEach((f, i) => {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = "triangle";
                o.frequency.value = f;
                g.gain.setValueAtTime(0, now);
                g.gain.linearRampToValueAtTime(0.12, now + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
                o.connect(g);
                g.connect(ctx.destination);
                o.start(now + i * 0.07);
                o.stop(now + i * 0.07 + 0.5);
            });
        } catch (_) {}
    }

    function playCoin() {
        try {
            const ctx = audioContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = "square";
            o.frequency.setValueAtTime(900, now);
            o.frequency.exponentialRampToValueAtTime(2200, now + 0.08);
            g.gain.setValueAtTime(0.1, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            o.connect(g);
            g.connect(ctx.destination);
            o.start(now);
            o.stop(now + 0.15);
        } catch (_) {}
    }

    function stopConfetti() {
        if (typeof confettiStop === "function") {
            try { confettiStop(); } catch (_) {}
        }
        confettiStop = null;
    }

    // Draws on the canvas that already lives inside the overlay. Creating a
    // second canvas here used to duplicate the #tmLuConfetti id, so the visible
    // canvas was never the one being painted on (no confetti) and the level
    // palette was lost.
    function runConfetti(canvas, durationMs, level) {
        if (!canvas) return;
        canvas.dataset.level = level || 1;
        canvas.classList.add("tm-show");
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        let w, h;
        function resize() { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; }
        resize();
        window.addEventListener("resize", resize);

        const palette = confettiPalette(parseInt(canvas.dataset.level, 10) || 1);
        const particles = [];
        const particleCount = 140;

        for (let i = 0; i < particleCount; i++) {
            const left = i % 2 === 0;
            const x = left ? w * 0.10 : w * 0.90;
            const vx = left ? (2 + Math.random() * 4) : -(2 + Math.random() * 4);
            particles.push({
                x, y: h + 20,
                vx: vx + (Math.random() - 0.5),
                vy: -(6 + Math.random() * 6),
                size: Math.random() * 7 + 3,
                color: palette[Math.floor(Math.random() * palette.length)],
                rot: Math.random() * 360,
                vrot: (Math.random() - 0.5) * 10,
                gravity: 0.15 + Math.random() * 0.15,
                life: 1.0,
                decay: 0.004 + Math.random() * 0.006
            });
        }

        let stopped = false;
        let cleaned = false;
        const stopTimer = setTimeout(() => { stopped = true; }, durationMs);

        function cleanup() {
            if (cleaned) return;
            cleaned = true;
            clearTimeout(stopTimer);
            window.removeEventListener("resize", resize);
            canvas.classList.remove("tm-show");
            if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        }

        confettiStop = () => { stopped = true; cleanup(); };

        function draw() {
            ctx.clearRect(0, 0, w, h);
            let alive = 0;
            for (const p of particles) {
                if (p.life <= 0) continue;
                alive++;
                p.x += p.vx;
                p.y += p.vy;
                p.vy += p.gravity;
                p.rot += p.vrot;
                p.life -= p.decay;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate((p.rot * Math.PI) / 180);
                ctx.globalAlpha = p.life;
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
                ctx.restore();
            }
            if (alive > 0 && !stopped) requestAnimationFrame(draw);
            else cleanup();
        }
        requestAnimationFrame(draw);
    }

    function flyCoins(targetBadge, count) {
        const card = document.getElementById("tmLuCard");
        if (!card || !targetBadge || !count) return;
        const rect = card.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        for (let i = 0; i < Math.min(count, 8); i++) {
            const coin = document.createElement("div");
            coin.textContent = "🪙";
            coin.style.position = "fixed";
            coin.style.left = cx + "px";
            coin.style.top = cy + "px";
            coin.style.fontSize = "18px";
            coin.style.pointerEvents = "none";
            coin.style.zIndex = "100001";
            document.body.appendChild(coin);
            const br = targetBadge.getBoundingClientRect();
            const tx = br.left + br.width / 2 + (Math.random() - 0.5) * 10;
            const ty = br.top + br.height / 2 + (Math.random() - 0.5) * 10;
            coin.animate([
                { transform: "translate(0,0) scale(1)", opacity: 1 },
                { transform: `translate(${tx - cx}px, ${ty - cy}px) scale(0.35)`, opacity: 0 }
            ], {
                duration: 600 + i * 60,
                easing: "cubic-bezier(0.34, 1.56, 0.64, 1)"
            });
            setTimeout(() => coin.remove(), 700 + i * 60);
        }
    }

    function ensureCoinBadge() {
        let badge = document.querySelector(".tm-coin-badge");
        if (!badge) {
            const nav = document.querySelector(".navbar .container");
            if (nav) {
                badge = document.createElement("span");
                badge.className = "tm-coin-badge";
                badge.textContent = "0";
                nav.appendChild(badge);
            }
        }
        return badge;
    }

    function updateCoinBadge(badge, value) {
        if (!badge) return;
        badge.textContent = Number(value || 0);
    }

    function unlocksHTML(level) {
        const unlocks = Storage.featureUnlocksForLevel ? Storage.featureUnlocksForLevel(level) : [];
        if (!unlocks.length) return `<li class="tm-none">No new features this level.</li>`;
        return unlocks.map(u => `<li>${u.title}<span class="small d-block" style="color:#94a3b8;font-weight:400;">${u.body}</span></li>`).join("");
    }

    function show(opts = {}) {
        const from = Number(opts.from || 1);
        const to = Number(opts.to || from + 1);
        const coins = Number(opts.coins || 0);
        const user = Storage.getCurrentUser ? Storage.getCurrentUser() : null;

        return new Promise((resolve) => {
            playChime();

            const overlay = document.createElement("div");
            overlay.id = "tmLevelUpOverlay";
            overlay.className = "tm-show";
            const fromEmoji = LEVEL_EMOJI[Math.min(Math.max(from - 1, 0), 9)];
            const toEmoji = LEVEL_EMOJI[Math.min(Math.max(to - 1, 0), 9)];

            overlay.innerHTML = `
                <canvas id="tmLuConfetti"></canvas>
                <div id="tmLuCard" role="dialog" aria-modal="true" aria-labelledby="tmLuTitle">
                    <div id="tmLuStage">
                        <div id="tmLuAvatar">${fromEmoji}</div>
                        <div id="tmLuGlow"></div>
                    </div>
                    <div id="tmLuTitle">LEVEL ${from} COMPLETED!</div>
                    <div id="tmLuSub">Unlocked Level ${to}!</div>
                    <div id="tmLuCoins">+${coins} Tech Coins</div>
                    <div id="tmLuCoinCounter">0</div>
                    <h6 id="tmLuUnlocksTitle">Newly Unlocked</h6>
                    <ul id="tmLuUnlockList">
                        ${unlocksHTML(to)}
                    </ul>
                    <button id="tmLuClaim" class="tm-glowing" type="button">CLAIM &amp; CONTINUE</button>
                </div>
            `;
            document.body.appendChild(overlay);

            const confettiCanvas = document.getElementById("tmLuConfetti");
            runConfetti(confettiCanvas, 3500, to);

            const avatar = document.getElementById("tmLuAvatar");
            const title = document.getElementById("tmLuTitle");
            const badge = ensureCoinBadge();
            updateCoinBadge(badge, Storage.getCoins ? Storage.getCoins() : 0);
            const counter = document.getElementById("tmLuCoinCounter");

            let t = 0;
            const total = 25;
            const counterTimer = setInterval(() => {
                t++;
                const v = Math.floor((coins / total) * t);
                if (counter) counter.textContent = "+" + v;
                playCoin();
                if (t >= total) {
                    if (counter) counter.textContent = "+" + coins;
                    clearInterval(counterTimer);
                }
            }, 32);

            setTimeout(() => {
                flyCoins(badge, coins);
            }, 500);

            setTimeout(() => {
                if (!avatar) return;
                avatar.classList.add("tm-pulse");
                setTimeout(() => {
                    avatar.classList.remove("tm-pulse");
                    avatar.classList.add("tm-swap");
                    overlay.classList.add("tm-swapped");
                }, 600);
                setTimeout(() => {
                    avatar.textContent = toEmoji;
                    avatar.classList.remove("tm-swap");
                    avatar.classList.add("tm-swap-back");
                    title.textContent = "UNLOCKED LEVEL " + to + "!";
                }, 1100);
            }, 900);

            // Dismissal: the claim button, the Escape key, a click on the
            // backdrop, or the auto-dismiss timer. Whichever fires first
            // removes the overlay and resolves, so the page is never locked.
            let settled = false;
            let autoTimer = null;
            function finish() {
                if (settled) return;
                settled = true;
                clearInterval(counterTimer);
                if (autoTimer) clearTimeout(autoTimer);
                document.removeEventListener("keydown", onKey);
                stopConfetti();
                try { overlay.remove(); } catch (_) {}
                resolve();
            }
            function onKey(e) {
                if (e.key === "Escape" || e.key === "Enter") finish();
            }
            autoTimer = setTimeout(finish, AUTO_DISMISS_MS);
            document.addEventListener("keydown", onKey);
            overlay.addEventListener("click", (e) => {
                if (e.target === overlay) finish();
            });
            const claim = document.getElementById("tmLuClaim");
            if (claim) {
                claim.addEventListener("click", finish);
                try { claim.focus({ preventScroll: true }); } catch (_) { claim.focus(); }
            }
        });
    }

    function pending() {
        try {
            const raw = JSON.parse(localStorage.getItem("tm_pendingLevelUp") || "null");
            if (!raw) return null;
            // Never replay another account's level-up on a shared device.
            try {
                if (typeof Storage !== "undefined" && Storage.getCurrentUser && Storage.accountKey) {
                    const currentKey = Storage.accountKey(Storage.getCurrentUser());
                    if (raw.account && currentKey && raw.account !== currentKey) return null;
                }
            } catch (_) {}
            return raw;
        } catch (_) {
            return null;
        }
    }
    function clearPending() {
        try { localStorage.removeItem("tm_pendingLevelUp"); } catch (_) {}
    }

    return { show, pending, clearPending, ensureCoinBadge, updateCoinBadge };
})();
