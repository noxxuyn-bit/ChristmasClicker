const $ = id => document.getElementById(id);
let balance = 0, clicks = 0, busy = false, lastChatId = 0;

function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    setTimeout(() => $("toast").classList.remove("show"), 2200);
}

async function api(url, method="GET", body=null) {
    const options = {method, headers: {}};
    if (body !== null) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok) throw data;
    return data;
}

function update(data) {
    balance = data.balance;
    clicks = data.clicks;
    $("balance").textContent = balance.toLocaleString();
    $("clicks").textContent = clicks.toLocaleString();
    $("profileBalance").textContent = balance.toLocaleString();
    $("profileClicks").textContent = clicks.toLocaleString();
    if ($("cc6-diamonds")) {
        $("cc6-diamonds").textContent =
            Number(data.diamonds || 0).toLocaleString();
    }
    if (typeof data.boost_until === "number") {
        window.cc6BoostUntil = data.boost_until * 1000;
    }
    updateProgress();
}

async function loadGame() {
    try { update(await api("/api/state")); }
    catch { toast("Server bilan aloqa yo‘q!"); }
}

let combo = 0;
let comboTimeout = null;

async function doClick() {
    if (busy) return;
    busy = true;
    try {
        const result = await api("/api/click", "POST", {});
        window.__cc6Multiplier = result.multiplier || 1;
        update(result);
        combo++;
        showCombo();
        snowBurst();
        window.__cc6Multiplier = 1;
    } catch (e) {
        if (e.error !== "Too fast") toast(e.error || "Xatolik");
    } finally {
        setTimeout(() => busy = false, 80);
    }
}

function showCombo() {
    const label = $("comboLabel");
    if (!label) return;
    label.textContent = "⚡ COMBO: " + combo;
    label.classList.remove("combo-pop");
    void label.offsetWidth;
    label.classList.add("combo-pop");
    clearTimeout(comboTimeout);
    comboTimeout = setTimeout(() => {
        combo = 0;
        label.textContent = "⚡ COMBO: 0";
    }, 2200);
}

function snowBurst() {
    const rect = $("santa").getBoundingClientRect();
    const symbols = ["❄", "❅", "✦", "✧", "💠"];
    for (let i = 0; i < 12; i++) {
        const particle = document.createElement("span");
        particle.className = "burst-particle";
        particle.textContent = symbols[Math.floor(Math.random() * symbols.length)];
        particle.style.left = (rect.left + rect.width / 2) + "px";
        particle.style.top = (rect.top + rect.height / 2) + "px";
        particle.style.setProperty("--dx", (Math.random() * 180 - 90) + "px");
        particle.style.setProperty("--dy", (Math.random() * 180 - 90) + "px");
        document.body.appendChild(particle);
        setTimeout(() => particle.remove(), 850);
    }
    const score = document.createElement("div");
    score.className = "score-pop";
    score.textContent = "+" + (window.__cc6Multiplier || 1) + " ⭐";
    score.style.left = (rect.left + rect.width / 2) + "px";
    score.style.top = (rect.top + 15) + "px";
    document.body.appendChild(score);
    setTimeout(() => score.remove(), 900);
}

function updateProgress() {
    const levels = [
        {name:"❄️ QOR ODAMI", max:50},
        {name:"🎁 SOVG‘A YIG‘UVCHI", max:150},
        {name:"🦌 QOR BUG‘USI", max:300},
        {name:"🎅 SANTA YORDAMCHISI", max:600},
        {name:"👑 QISH AFSONASI", max:1000},
        {name:"🌟 YULDUZLAR QIROLI", max:2000}
    ];
    let level = levels.findIndex(item => clicks < item.max);
    if (level === -1) level = levels.length - 1;
    const previous = level === 0 ? 0 : levels[level - 1].max;
    const next = levels[level].max;
    const progress = Math.min(100, ((clicks - previous) / (next - previous)) * 100);
    $("levelName").textContent = levels[level].name + " · LEVEL " + (level + 1);
    $("levelCount").textContent = clicks.toLocaleString() + " / " + next.toLocaleString();
    $("levelProgress").style.width = progress + "%";
}

function updateCountdown() {
    const target = new Date(2027, 0, 1, 0, 0, 0);
    const diff = Math.max(0, target.getTime() - Date.now());
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor(diff / 3600000) % 24;
    const minutes = Math.floor(diff / 60000) % 60;
    const seconds = Math.floor(diff / 1000) % 60;
    $("countdown").textContent =
        String(days).padStart(2, "0") + " kun " +
        [hours, minutes, seconds].map(v => String(v).padStart(2, "0")).join(":");
}

async function gift() {
    try {
        const d = await api("/api/gift", "POST", {});
        await loadGame();
        toast("🎁 +" + d.bonus + " yulduz!");
    } catch(e) { toast("🎁 Yana " + (e.remaining || 60) + " soniya kuting"); }
}

async function loadProfile() {
    try {
        const p = await api("/api/profile");
        $("profileName").textContent = p.username;
        $("nameInput").value = p.username;
        $("profileBalance").textContent = p.balance.toLocaleString();
        $("profileClicks").textContent = p.clicks.toLocaleString();
        $("profileRank").textContent = "#" + p.rank;
        $("profilePlayers").textContent = p.players;
    } catch(e) { toast(e.error || "Profil yuklanmadi"); }
}

async function saveName(e) {
    e?.preventDefault();
    try {
        const d = await api("/api/profile/name", "POST", {
            username: $("nameInput").value
        });
        $("profileName").textContent = d.profile.username;
        toast("Nickname saqlandi!");
        await loadChat();
        await loadTop();
    } catch(e) { toast(e.error || "Nickname xato"); }
}

async function claimBonus(type) {
    const btn = $(type + "Btn");
    btn.disabled = true;
    try {
        const d = await api("/api/bonus/" + type, "POST", {});
        await loadGame();
        await loadProfile();
        toast("🎉 +" + d.bonus + " yulduz!");
    } catch(e) {
        toast(e.error || "Bonusni olib bo‘lmadi");
    } finally { btn.disabled = false; }
}

function switchTab(tab) {
    document.querySelectorAll(".tab-panel").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach(x => x.classList.remove("active"));
    $(tab).classList.add("active");
    document.querySelector('[data-tab="' + tab + '"]').classList.add("active");
    if (tab === "profile") loadProfile();
    if (tab === "chat") loadChat();
    if (tab === "top") loadTop();
}

document.querySelectorAll(".nav-btn").forEach(btn =>
    btn.addEventListener("click", () => switchTab(btn.dataset.tab))
);

$("clickBtn").addEventListener("click", doClick);
$("santa").addEventListener("click", doClick);
$("santa").addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        doClick();
    }
});
$("giftBtn").addEventListener("click", gift);
$("saveName").addEventListener("click", saveName);
$("dailyBtn").addEventListener("click", () => claimBonus("daily"));
$("weeklyBtn").addEventListener("click", () => claimBonus("weekly"));

async function loadChat() {
    try {
        const d = await api("/api/chat?after=" + lastChatId);
        const box = $("chatMessages");
        if (!d.messages.length && lastChatId === 0) {
            box.innerHTML = '<div class="empty-chat">🎄 Hali xabar yo‘q. Birinchi bo‘lib yozing!</div>';
        }
        d.messages.forEach(m => {
            if (m.id <= lastChatId) return;
            const item = document.createElement("div");
            item.className = "chat-message";
            const name = document.createElement("strong");
            name.textContent = m.username;
            const message = document.createElement("p");
            message.textContent = m.message;
            const time = document.createElement("small");
            time.textContent = new Date(m.created_at * 1000).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"});
            item.append(name, message, time);
            box.appendChild(item);
            lastChatId = Math.max(lastChatId, m.id);
        });
        box.scrollTop = box.scrollHeight;
    } catch(e) {}
}

$("chatForm").addEventListener("submit", async e => {
    e.preventDefault();
    const input = $("chatInput");
    const message = input.value.trim();
    if (!message) return;
    try {
        await api("/api/chat", "POST", {message});
        input.value = "";
        await loadChat();
    } catch(e) { toast(e.error || "Xabar yuborilmadi"); }
});

async function loadTop() {
    try {
        const d = await api("/api/leaderboard");
        const box = $("leaderboard");
        box.replaceChildren();
        if (!d.players.length) {
            box.textContent = "Hali o‘yinchilar yo‘q";
            return;
        }
        d.players.forEach((p, i) => {
            const row = document.createElement("div");
            row.className = "rank-row";
            const rank = document.createElement("strong");
            rank.textContent = ["🥇","🥈","🥉"][i] || ("#" + (i+1));
            const name = document.createElement("span");
            name.textContent = p.username;
            const stars = document.createElement("b");
            stars.textContent = "⭐ " + p.balance.toLocaleString();
            row.append(rank, name, stars);
            box.appendChild(row);
        });
    } catch(e) { $("leaderboard").textContent = "Reyting yuklanmadi"; }
}

function makeSnow() {
    const flake = document.createElement("div");
    flake.className = "snowflake-particle";
    flake.textContent = ["❄","❅","❆"][Math.floor(Math.random()*3)];
    flake.style.left = Math.random()*100 + "vw";
    flake.style.opacity = .3 + Math.random()*.6;
    flake.style.fontSize = 10 + Math.random()*14 + "px";
    flake.style.animationDuration = 5 + Math.random()*7 + "s";
    document.body.appendChild(flake);
    setTimeout(() => flake.remove(), 13000);
}

setInterval(makeSnow, 350);
setInterval(() => {
    if ($("chat").classList.contains("active")) loadChat();
}, 3000);
setInterval(loadTop, 30000);

loadGame();
loadProfile();
loadTop();

updateCountdown();
setInterval(updateCountdown, 1000);

/* CHRISTMAS WORLD 4.0 MEGA PATCH */

(() => {
    if (document.getElementById("christmas-world")) return;

    const hero = document.querySelector(".hero");
    if (!hero) return;

    const world = document.createElement("section");
    world.id = "christmas-world";
    world.setAttribute("aria-label", "Christmas World");

    world.innerHTML = `
        <div class="world-object snowman">
            <div class="world-emoji" aria-hidden="true">⛄</div>
            <div class="world-caption">QOR ODAM</div>
        </div>
        <div class="world-object tree">
            <div class="tree-lights" aria-hidden="true">✦<br>✧<br>✦<br>✧</div>
            <div class="world-emoji" aria-hidden="true">🎄</div>
            <div class="world-caption">YANGI YIL ARCHASI</div>
        </div>
    `;

    const frost = document.createElement("div");
    frost.id = "world-frost";
    frost.setAttribute("aria-hidden", "true");
    document.body.prepend(frost);
    document.body.classList.add("world-active");

    const intro = hero.querySelector(":scope > p");
    if (intro) intro.insertAdjacentElement("afterend", world);
    else hero.prepend(world);

    function iceBurst() {
        const rect = world.getBoundingClientRect();
        const symbols = ["❄", "✧", "✦", "❅", "💎"];

        for (let i = 0; i < 9; i++) {
            const particle = document.createElement("span");
            particle.className = "burst-particle world-ice";
            particle.textContent = symbols[Math.floor(Math.random() * symbols.length)];
            particle.style.left = (rect.left + Math.random() * rect.width) + "px";
            particle.style.top = (rect.top + rect.height / 2) + "px";
            particle.style.setProperty("--dx", (Math.random() * 160 - 80) + "px");
            particle.style.setProperty("--dy", (Math.random() * 130 - 65) + "px");
            document.body.appendChild(particle);
            setTimeout(() => particle.remove(), 900);
        }
    }

    document.getElementById("clickBtn")?.addEventListener("click", iceBurst);
    document.getElementById("santa")?.addEventListener("click", iceBurst);

    console.log("CHRISTMAS WORLD 4.0 READY");
})();

/* CHRISTMAS CLICKER 5.0 ULTIMATE WORLD */

(() => {
    if (document.getElementById("cc50-world")) return;

    const world = document.getElementById("christmas-world");
    if (!world) return;

    const storageKey = "christmas_clicker_50_save";

    const defaults = {
        crystals: 30,
        boxes: 0,
        helper: 0,
        decor: [],
        aurora: true,
        lastBox: 0
    };

    let state = { ...defaults };

    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
        state = { ...defaults, ...saved };
        if (!Array.isArray(state.decor)) state.decor = [];
    } catch (e) {
        state = { ...defaults };
    }

    const save = () => {
        try {
            localStorage.setItem(storageKey, JSON.stringify(state));
        } catch (e) {}
    };

    const section = document.createElement("section");
    section.id = "cc50-world";

    section.innerHTML = `
      <div class="cc50-heading">
        <span>❄️ CHRISTMAS WORLD</span>
        <strong>5.0 ULTIMATE</strong>
      </div>

      <div class="cc50-village">
        <div class="cc50-aurora"></div>
        <div class="cc50-stars">✦　✧　✦　❄　✧</div>
        <div class="cc50-moon">🌙</div>
        <div class="cc50-mountains">🏔️　🏔️　🏔️</div>
        <div class="cc50-houses">
          <span>🏠</span><span>🏡</span><span>🏠</span>
        </div>
        <div class="cc50-ground"></div>
        <div class="cc50-characters">
          <span>⛄</span><span>🦌</span><span>🎅</span>
        </div>
        <div class="cc50-village-title">MAGICAL SNOW VILLAGE</div>
      </div>

      <div class="cc50-crystal-card">
        <div>
          <small>💎 MAGIC KRISTALLAR</small>
          <strong id="cc50-crystals">30</strong>
        </div>
        <span>VIRTUAL WORLD CURRENCY</span>
      </div>

      <div class="cc50-box-card">
        <div class="cc50-box-art" id="cc50-box-art">🎁</div>
        <h3>MAXFIY SOVG‘A</h3>
        <p>Qutini oching va tasodifiy kristallar yuting!</p>
        <button id="cc50-open-box">🎁 SOVG‘ANI OCHISH · 10 💎</button>
        <small id="cc50-box-status">Sizni sirli sovg‘a kutmoqda!</small>
      </div>

      <div class="cc50-section-title">🦌 SANTA YORDAMCHILARI</div>
      <div class="cc50-helper-card">
        <div class="cc50-helper-art">🧝‍♂️　🦌</div>
        <div>
          <strong>QORLI YORDAMCHI</strong>
          <small id="cc50-helper-level">Daraja: 0</small>
          <small>Har daraja uchun +1 kristall / daqiqa</small>
        </div>
        <button id="cc50-helper-buy">OLISH · 20 💎</button>
      </div>

      <div class="cc50-section-title">🛍️ CHRISTMAS SHOP</div>
      <div class="cc50-shop-grid">
        <button class="cc50-shop-item" data-decor="crown" data-cost="25">
          <span>👑</span><strong>QOR TOJI</strong><small>25 💎</small>
        </button>
        <button class="cc50-shop-item" data-decor="lantern" data-cost="50">
          <span>🏮</span><strong>FONAR</strong><small>50 💎</small>
        </button>
        <button class="cc50-shop-item" data-decor="star" data-cost="75">
          <span>🌟</span><strong>MAGIC YULDUZ</strong><small>75 💎</small>
        </button>
      </div>

      <div class="cc50-section-title">🏆 YUTUQLAR</div>
      <div class="cc50-achievements" id="cc50-achievements"></div>

      <button id="cc50-aurora-toggle" class="cc50-aurora-toggle">
        🌌 SHIMOL YOG‘DUSINI YOQISH / O‘CHIRISH
      </button>

      <div class="cc50-message" id="cc50-message">
        ✨ Christmas World sizni kutmoqda!
      </div>
    `;

    world.insertAdjacentElement("afterend", section);

    const $50 = id => document.getElementById("cc50-" + id);

    function message(text) {
        $50("message").textContent = text;
    }

    function hasDecor(id) {
        return state.decor.includes(id);
    }

    function achievements() {
        const items = [
            ["box1", "🎁", "BIRINCHI SOVG‘A", state.boxes >= 1],
            ["box5", "🎄", "SOVG‘A USTASI", state.boxes >= 5],
            ["helper", "🦌", "SANTA YORDAMCHISI", state.helper >= 1],
            ["shop", "👑", "QIROLLIK BEZAGI", state.decor.length >= 1],
            ["collector", "💎", "KRISTALL YIG‘UVCHI", state.crystals >= 100]
        ];

        $50("achievements").innerHTML = items.map(item => `
          <div class="cc50-achievement ${item[3] ? "unlocked" : ""}">
            <span>${item[1]}</span>
            <strong>${item[2]}</strong>
            <small>${item[3] ? "✓ OCHILDI" : "🔒 YOPIQ"}</small>
          </div>
        `).join("");
    }

    function render() {
        $50("crystals").textContent = state.crystals;
        $50("helper-level").textContent = "Daraja: " + state.helper;

        const helperCost = [20, 45, 80][state.helper];
        $50("helper-buy").textContent =
            state.helper >= 3 ? "MAX LEVEL" : "OLISH · " + helperCost + " 💎";
        $50("helper-buy").disabled = state.helper >= 3;

        document.querySelectorAll(".cc50-shop-item").forEach(button => {
            const owned = hasDecor(button.dataset.decor);
            button.classList.toggle("owned", owned);
            button.disabled = owned;
            button.querySelector("small").textContent =
                owned ? "✓ OLINGAN" : button.dataset.cost + " 💎";
        });

        $50("aurora-toggle").classList.toggle("off", !state.aurora);
        section.classList.toggle("aurora-off", !state.aurora);
        achievements();
        save();
    }

    function openBox() {
        const now = Date.now();

        if (now - state.lastBox < 15000) {
            message("⏳ Keyingi sovg‘a uchun biroz kuting!");
            return;
        }

        if (state.crystals < 10) {
            message("💎 Kristallar yetarli emas!");
            return;
        }

        state.crystals -= 10;
        state.lastBox = now;
        state.boxes++;

        const rewards = [5, 12, 20, 30, 50];
        const reward = rewards[Math.floor(Math.random() * rewards.length)];

        state.crystals += reward;
        $50("box-art").classList.remove("opening");
        void $50("box-art").offsetWidth;
        $50("box-art").classList.add("opening");

        message("🎉 TABRIKLAYMIZ! +" + reward + " KRISTALL!");
        render();
    }

    function buyHelper() {
        if (state.helper >= 3) return;

        const costs = [20, 45, 80];
        const cost = costs[state.helper];

        if (state.crystals < cost) {
            message("💎 Kristallar yetarli emas!");
            return;
        }

        state.crystals -= cost;
        state.helper++;
        message("🦌 Yangi yordamchi sizning jamoangizga qo‘shildi!");
        render();
    }

    function buyDecor(id, cost) {
        if (hasDecor(id)) return;

        if (state.crystals < cost) {
            message("💎 Kristallar yetarli emas!");
            return;
        }

        state.crystals -= cost;
        state.decor.push(id);
        message("✨ Yangi Christmas bezagi sotib olindi!");
        render();
    }

    $50("open-box").addEventListener("click", openBox);
    $50("helper-buy").addEventListener("click", buyHelper);

    section.querySelectorAll(".cc50-shop-item").forEach(button => {
        button.addEventListener("click", () => {
            buyDecor(button.dataset.decor, Number(button.dataset.cost));
        });
    });

    $50("aurora-toggle").addEventListener("click", () => {
        state.aurora = !state.aurora;
        message(state.aurora
            ? "🌌 Shimol yog‘dusi yoqildi!"
            : "🌙 Shimol yog‘dusi o‘chirildi!");
        render();
    });

    setInterval(() => {
        if (state.helper > 0) {
            state.crystals += state.helper;
            render();
        }
    }, 60000);

    render();
    console.log("CHRISTMAS CLICKER 5.0 ULTIMATE READY");
})();

/* CHRISTMAS CLICKER 5.1 WORLD TAB */

(() => {
    if (document.querySelector('[data-tab="world"]')) return;

    const content = document.getElementById("cc50-world");
    const main = document.querySelector("main");
    const nav = document.querySelector(".main-nav");

    if (!content || !main || !nav) {
        console.error("5.1 WORLD TAB: required elements missing");
        return;
    }

    // Alohida WORLD oynasi
    const panel = document.createElement("section");
    panel.id = "world";
    panel.className = "tab-panel";
    panel.setAttribute("aria-label", "Christmas World");

    main.appendChild(panel);
    panel.appendChild(content);

    // Menyuga WORLD tugmasi
    const button = document.createElement("button");
    button.className = "nav-btn world-nav-btn";
    button.dataset.tab = "world";
    button.textContent = "🎄 WORLD";
    button.type = "button";

    nav.appendChild(button);

    button.addEventListener("click", () => switchTab("world"));

    console.log("CHRISTMAS CLICKER 5.1 WORLD TAB READY");
})();


/* CHRISTMAS CLICKER 6.0.2 — POWER + 6/6 LIVE EVENTS */
(() => {
    if (document.getElementById("cc6-panel")) return;

    const balanceCard = document.querySelector(".balance-card");
    const clickBtn = document.getElementById("clickBtn");
    if (!balanceCard || !clickBtn) return;

    const panel = document.createElement("section");
    panel.id = "cc6-panel";
    panel.innerHTML = `
      <div class="cc6-wallet">
        <span>💎 SERVER OLMOSLARI</span>
        <strong id="cc6-diamonds">0</strong>
      </div>
      <div class="cc6-event-card" id="cc6-event-card">
        <span id="cc6-countdown">06:00</span>
        <span id="cc6-count-label">EVENT BOSHLANISHIGA</span>
      </div>
      <div id="cc6-event-sub" hidden></div>
      <div id="cc6-event-message" hidden></div>
      <div id="cc6-boxes"></div>
    `;
    balanceCard.insertAdjacentElement("afterend", panel);

    const power = document.createElement("button");
    power.id = "cc6-power";
    power.type = "button";
    power.innerHTML = '<span>⚡ 2× POWER</span><small>1.5 SONIYA</small>';
    clickBtn.insertAdjacentElement("afterend", power);

    const $6 = id => document.getElementById("cc6-" + id);
    const names = {
        normal: "🎄 CHRISTMAS EVENT",
        cosmic: "🌌 COSMIC EVENT",
        mega: "👑 MEGA EVENT"
    };

    let currentEvent = null;
    let currentBox = null;
    let claiming = false;
    let powerBusy = false;
    let nextPowerAt = Number(localStorage.getItem("cc6_next_power_at") || 0);
    let eventCountdown = 360;
    let eventDeadline = Date.now() + 360000;
    let eventIsActive = false;
    let eventClockReady = true;

    function setTheme(type) {
        document.body.classList.remove("cc6-normal", "cc6-cosmic", "cc6-mega");
        document.body.classList.add("cc6-" + type);
        
    }

    function updatePower() {
        const now = Date.now();
        const cooldown = Math.max(0, nextPowerAt - now);
        const boost = Math.max(0, (window.cc6BoostUntil || 0) - now);

        power.style.display = cooldown > 0 ? "none" : "block";
        power.disabled = powerBusy;
        power.classList.toggle("active", boost > 0);
        power.querySelector("small").textContent =
            boost > 0 ? (boost / 1000).toFixed(1) + "s QOLDI" : "1.5 SONIYA · 2×";
    }

    power.addEventListener("click", async () => {
        if (powerBusy || Date.now() < nextPowerAt) return;
        powerBusy = true;
        updatePower();

        try {
            const result = await api("/api/power", "POST", {});
            window.cc6BoostUntil = result.boost_until * 1000;
            nextPowerAt = result.next_power_at * 1000;
            localStorage.setItem("cc6_next_power_at", String(nextPowerAt));
            toast("⚡ 2× POWER FAOL!");
        } catch (e) {
            if (e.next_power_at) {
                nextPowerAt = e.next_power_at * 1000;
                localStorage.setItem("cc6_next_power_at", String(nextPowerAt));
            }
            toast(e.error || "POWER yoqilmadi");
        } finally {
            powerBusy = false;
            updatePower();
        }
    });

    async function claimBox(eventId, index, button) {
        if (claiming) return;
        claiming = true;
        button.disabled = true;

        try {
            const result = await api("/api/event/claim", "POST", {
                event_id: eventId,
                box_index: index
            });
            const reward = result.reward;
            await loadGame();

            const label = reward.type === "diamonds" ? "💎" : "⭐";
            const title = reward.mega ? "👑 MEGA JACKPOT!" : "🎉 SOVG‘A OCHILDI!";
            $6("event-message").textContent =
                title + " +" + Number(reward.value).toLocaleString() + " " + label;
            toast(title + " +" + Number(reward.value).toLocaleString() + " " + label);
            currentBox = null;
            renderBox(null);
        } catch (e) {
            toast(e.error || "Bu qutini ochib bo‘lmadi");
        } finally {
            claiming = false;
        }
    }

    function renderBox(index) {
        const holder = $6("boxes");

        if (index === null || index === undefined) {
            holder.replaceChildren();
            return;
        }

        if (currentBox === index && holder.querySelector("button")) return;

        currentBox = index;
        holder.replaceChildren();

        const positions = [
            { left: "9%", top: "18%" },
            { left: "76%", top: "23%" },
            { left: "48%", top: "48%" },
            { left: "13%", top: "70%" },
            { left: "78%", top: "72%" }
        ];

        const pos = positions[index % positions.length];
        const button = document.createElement("button");
        button.className = "cc6-mystery-box";
        button.type = "button";
        button.innerHTML = '<span>🎁</span>';
        button.setAttribute("aria-label", "Sirli sovg‘ani ochish");
        button.style.left = pos.left;
        button.style.top = pos.top;

        button.addEventListener("click", () => {
            if (currentEvent !== null) {
                claimBox(currentEvent, index, button);
            }
        });

        holder.appendChild(button);

        setTimeout(() => {
            if (currentBox === index && !claiming) {
                currentBox = null;
                renderBox(null);
            }
        }, 2600);
    }

    async function refreshEvent() {
        try {
            const data = await api("/api/event/state");
            currentEvent = data.event_id;
            setTheme(data.event_type || "normal");

            if (!eventClockReady || eventIsActive !== !!data.event_active) {
                eventIsActive = !!data.event_active;
                eventCountdown = Math.max(0, Number(data.next_event_in) || 0);
                eventDeadline = Date.now() + eventCountdown * 1000;
                eventClockReady = true;
            } else {
                const serverRemaining = Math.max(0, Number(data.next_event_in) || 0);
                const localRemaining = Math.max(0, Math.ceil((eventDeadline - Date.now()) / 1000));
                if (Math.abs(serverRemaining - localRemaining) > 2) {
                    eventDeadline = Date.now() + serverRemaining * 1000;
                }
            }

            const seconds = Math.max(0, Math.ceil((eventDeadline - Date.now()) / 1000));
            const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
            const ss = String(seconds % 60).padStart(2, "0");
            $6("countdown").textContent = mm + ":" + ss;

            if (data.event_active) {
                $6("count-label").textContent = "EVENT TUGASHIGA";
                $6("event-sub").textContent = "🔥 EVENT FAOL! Sirli sovg‘alarni kuzating!";
            } else {
                $6("count-label").textContent = "EVENT BOSHLANISHIGA";
                $6("event-sub").textContent =
                    data.event_soon
                    ? "✨ YAQINLASHMOQDA: " + (names[data.event_type] || "")
                    : "Keyingi event boshlanishiga vaqt qoldi.";
            }

            if (data.active_box === null || data.active_box === undefined) {
                if (currentBox !== null) {
                    currentBox = null;
                    renderBox(null);
                }
            } else {
                renderBox(data.active_box);
            }

            if (data.event_id !== currentEvent) currentBox = null;
            if (data.event_active && data.elapsed < 365) {
                $6("event-message").textContent = "🎁 5 ta sirli quti navbat bilan paydo bo‘ladi!";
            }
        } catch (e) {
            $6("event-sub").textContent = "Event serveriga ulanmoqda...";
        }
    }

    setInterval(refreshEvent, 1000);
    setInterval(() => {
        if (!eventClockReady) return;
        const seconds = Math.max(0, Math.ceil((eventDeadline - Date.now()) / 1000));
        $6("countdown").textContent =
            String(Math.floor(seconds / 60)).padStart(2, "0") + ":" +
            String(seconds % 60).padStart(2, "0");
    }, 200);
    setInterval(updatePower, 100);
    refreshEvent();
    updatePower();

    console.log("CHRISTMAS CLICKER 6.0.2 READY");
})();
