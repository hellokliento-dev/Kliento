// Nova Sweep: an original arcade space shooter for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const TAU = Math.PI * 2;

  // The playfield is a fixed 600 x 900 box, scaled to fit the screen.
  const PW = 600, PH = 900;
  const STORE = "kliento.nova.v1";
  let save = { best: 0, bestWave: 0, muted: false };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let state = "menu", ship, foes, shots, bad, drops, parts, rings, texts, score, mult, multT, wave, queue, queueT, bannerT, shake, flashT, boss, time, over_t;
  const keys = {};

  // ---------- setup ----------
  function reset() {
    ship = { x: PW / 2, y: PH - 120, lives: 3, bombs: 2, gun: 1, shield: 0, safe: 2, cool: 0, missile: 0, dead: 0, tilt: 0 };
    foes = []; shots = []; bad = []; drops = []; parts = []; rings = []; texts = [];
    score = 0; mult = 1; multT = 0; wave = 0; queue = []; queueT = 0; bannerT = 0; shake = 0; flashT = 0; boss = null; time = 0; over_t = 0;
    nextWave();
  }

  // ---------- enemies ----------
  const TYPES = {
    drifter: { r: 17, hp: 2, pts: 100, col: "#4be08a" },
    diver: { r: 15, hp: 2, pts: 150, col: "#ff5468" },
    gunner: { r: 21, hp: 7, pts: 300, col: "#b27bff" },
    splitter: { r: 19, hp: 5, pts: 250, col: "#ff9d3a" },
    mini: { r: 11, hp: 1, pts: 60, col: "#ffc27a" },
    tank: { r: 30, hp: 26, pts: 800, col: "#4fa3ff" },
    mine: { r: 15, hp: 3, pts: 120, col: "#ff4dc4" }
  };
  const tough = () => 1 + wave * .09;
  function foe(type, x, y, o = {}) {
    const T = TYPES[type], hp = Math.ceil(T.hp * tough());
    const f = Object.assign({ type, x, y, vx: 0, vy: 0, r: T.r, hp, max: hp, pts: T.pts, col: T.col, t: 0, flash: 0, gun: rand(1, 2.2), ph: rand(0, TAU) }, o);
    foes.push(f); return f;
  }
  const GROUPS = {
    line(n) { const k = 4 + Math.min(4, n >> 1); for (let i = 0; i < k; i++) foe("drifter", 80 + i * (440 / (k - 1)), -30 - i * 18, { vy: 95, amp: 60, base: 80 + i * (440 / (k - 1)) }); },
    vee() { const s = Math.random() < .5 ? -1 : 1; for (let i = 0; i < 5; i++) foe("diver", PW / 2 + s * (i * 55), -40 - i * 45, { vy: 170, dive: 0 }); },
    flank() { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) foe("diver", s < 0 ? -30 : PW + 30, 120 + i * 60, { vx: -s * 220, vy: 40, dive: 0, side: s }); },
    gunners(n) { const k = Math.min(4, 2 + (n > 6 ? 1 : 0) + (n > 12 ? 1 : 0)); for (let i = 0; i < k; i++) foe("gunner", (i + .5) * PW / k, -40 - i * 30, { stop: rand(110, 260), stay: rand(7, 10) }); },
    split() { for (let i = 0; i < 3; i++) foe("splitter", rand(80, PW - 80), -40 - i * 70, { vy: 80, vx: rand(-60, 60) }); },
    tank() { foe("tank", rand(150, PW - 150), -50, { vy: 40, stop: 170 }); },
    mines() { for (let i = 0; i < 5; i++) foe("mine", rand(40, PW - 40), -30 - i * 60, { vy: rand(60, 100), spin: rand(-2, 2) }); }
  };
  function nextWave() {
    wave++; bannerT = 2.4;
    if (wave % 5 === 0) { queue = [{ t: 2.4, g: "boss" }]; sound.alarm(); return; }
    const pool = ["line", "vee"];
    if (wave >= 2) pool.push("gunners", "flank");
    if (wave >= 3) pool.push("split");
    if (wave >= 4) pool.push("tank");
    if (wave >= 6) pool.push("mines");
    const cost = { line: 2, vee: 2, flank: 2, gunners: 3, split: 3, tank: 4, mines: 2 };
    let budget = 6 + wave * 2.2, t = 2.2;
    queue = [];
    while (budget > 0) { const g = pick(pool); queue.push({ t, g }); budget -= cost[g]; t += rand(1.6, 2.6) * Math.max(.55, 1 - wave * .03); }
  }
  function spawnBoss() {
    const k = wave / 5, hp = Math.round(420 + 260 * (k - 1) + wave * 20);
    boss = foe("tank", PW / 2, -140, { boss: true, r: 70, hp, max: hp, pts: 5000 * k, col: "#ff4d6a", vy: 60, stop: 170, phase: 0, spin: 0 });
  }

  function aim(f, sp, spread = 0, n = 1, r = 6, col = "#ff6f8a") {
    const a = Math.atan2(ship.y - f.y, ship.x - f.x);
    for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * spread; bad.push({ x: f.x, y: f.y, vx: Math.cos(b) * sp, vy: Math.sin(b) * sp, r, col }); }
  }
  function ringShot(f, n, sp, off = 0, col = "#ffb84a", r = 6) {
    for (let i = 0; i < n; i++) { const a = off + i / n * TAU; bad.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r, col }); }
  }
  function think(f, dt) {
    f.t += dt; f.flash = Math.max(0, f.flash - dt);
    const bs = 1 + wave * .025;
    switch (f.boss ? "boss" : f.type) {
      case "drifter":
        f.y += f.vy * dt; f.x = f.base + Math.sin(f.t * 2 + f.ph) * f.amp;
        if (wave >= 3 && (f.gun -= dt) <= 0) { f.gun = rand(2.5, 4.5); if (f.y > 0 && f.y < PH * .6) aim(f, 220 * bs); }
        break;
      case "diver":
        if (f.side) { f.x += f.vx * dt; f.y += f.vy * dt; if (f.t > 1.2 && !f.dive) f.dive = 1; }
        else f.y += f.vy * dt;
        if (!f.dive && f.y > 160) f.dive = 1;
        if (f.dive === 1) { const a = Math.atan2(ship.y - f.y, ship.x - f.x); f.vx = Math.cos(a) * 300 * bs; f.vy = Math.sin(a) * 300 * bs; f.dive = 2; }
        break;
      case "gunner":
        if (f.y < f.stop && f.t < f.stay) f.y += 110 * dt;
        if (f.t > f.stay) f.y -= 90 * dt;
        f.x += Math.sin(f.t * .8 + f.ph) * 40 * dt;
        if ((f.gun -= dt) <= 0 && f.y > 0) { f.gun = rand(1.3, 2) / bs; aim(f, 250 * bs, .18, wave > 8 ? 3 : 2, 6, "#d1a0ff"); sound.zap(); }
        if (f.t > f.stay && f.y < -60) f.gone = true;
        break;
      case "splitter": case "mini":
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (f.x < 20 || f.x > PW - 20) f.vx *= -1;
        break;
      case "tank":
        if (f.y < f.stop) f.y += f.vy * dt; else f.x += Math.sin(f.t * .5) * 50 * dt;
        if ((f.gun -= dt) <= 0 && f.y > 40) { f.gun = rand(1.6, 2.4) / bs; ringShot(f, 10 + Math.min(8, wave >> 1), 150 * bs, f.t, "#7fc4ff"); sound.zap(); }
        break;
      case "mine":
        f.y += f.vy * dt; f.ph += f.spin * dt;
        if (f.y > PH * .72) { f.hp = 0; kill(f, false); }
        break;
      case "boss": {
        if (f.y < f.stop) { f.y += f.vy * dt; break; }
        f.x = PW / 2 + Math.sin(f.t * .45) * 170;
        const life = f.hp / f.max; f.phase = life > .66 ? 0 : life > .33 ? 1 : 2;
        f.gun -= dt; f.spin += dt * (1.4 + f.phase * .5);
        if (f.gun <= 0) {
          if (f.phase === 0) { f.gun = .9 / bs; aim(f, 260 * bs, .14, 5, 7, "#ff6f8a"); }
          else if (f.phase === 1) { f.gun = .16; ringShot(f, 4, 190 * bs, f.spin, "#ffb84a"); }
          else { f.gun = .2; ringShot(f, 5, 210 * bs, f.spin, "#ff6ad5"); ringShot(f, 5, 210 * bs, -f.spin, "#ffb84a"); }
          sound.zap();
        }
        if (f.phase === 2 && (f.call = (f.call || 4) - dt) <= 0) { f.call = 5; GROUPS.vee(); }
        if (f.phase >= 1 && (f.side = (f.side || 2) - dt) <= 0) { f.side = 2.2; for (const s of [-1, 1]) aim({ x: f.x + s * 60, y: f.y + 30 }, 300 * bs, .1, 2, 6, "#ff9db0"); }
      }
    }
    if (!f.boss && (f.y > PH + 60 || f.x < -80 || f.x > PW + 80) && f.t > 1) f.gone = true;
  }

  // ---------- combat ----------
  function hurt(f, n) {
    f.hp -= n; f.flash = .06;
    if (f.hp <= 0) kill(f, true);
  }
  function kill(f, byYou) {
    if (f.dead) return;
    f.dead = true;
    const big = f.boss ? 3 : f.type === "tank" ? 1.8 : 1;
    boom(f.x, f.y, f.col, big);
    if (byYou) {
      mult = Math.min(8, mult + (f.boss ? 2 : .25)); multT = 2;
      const p = Math.round(f.pts * Math.floor(mult)); score += p;
      texts.push({ x: f.x, y: f.y, s: "+" + p, t: .9 });
      const roll = Math.random(), chance = f.boss ? 1 : f.type === "tank" ? .9 : f.type === "gunner" ? .3 : .07;
      if (roll < chance) drops.push({ x: f.x, y: f.y, kind: f.boss ? "gun" : pick(["gun", "gun", "shield", "bomb", "life", "rapid"].filter(k => k !== "life" || Math.random() < .3)), t: 0 });
    }
    if (f.type === "splitter" && byYou) for (const s of [-1, 1]) foe("mini", f.x + s * 12, f.y, { vx: s * 140, vy: 150 });
    if (f.type === "mine") ringShot(f, 10, 170, Math.random(), "#ff70d8", 6);
    if (f.boss) { boss = null; shake = 30; flashT = .6; bad = []; sound.bigBoom(); setTimeout(() => sound.win(), 300); }
  }
  function boom(x, y, col, big = 1) {
    for (let i = 0; i < 22 * big; i++) { const a = rand(0, TAU), s = rand(40, 300) * Math.sqrt(big); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(.3, .8) * big, life: .8 * big, c: Math.random() < .4 ? "#fff3c4" : col, r: rand(1.5, 3.5) * Math.sqrt(big) }); }
    rings.push({ x, y, r: 6, max: 60 * big, t: .4 });
    shake = Math.min(18, shake + 4 * big);
    sound.boom(big);
  }
  function fire(dt) {
    ship.cool -= dt;
    const rate = ship.rapid > 0 ? .055 : .09;
    if (ship.cool > 0) return;
    ship.cool = rate;
    const g = ship.gun, x = ship.x, y = ship.y - 22;
    const add = (ox, a, dmg = 1) => shots.push({ x: x + ox, y, vx: Math.sin(a) * 900, vy: -Math.cos(a) * 900, dmg });
    if (g === 1) { add(-6, 0); add(6, 0); }
    else if (g === 2) { add(-8, 0, 1.2); add(0, 0, 1.2); add(8, 0, 1.2); }
    else if (g === 3) { add(-6, 0, 1.2); add(6, 0, 1.2); add(-10, -.14); add(10, .14); }
    else { add(-6, 0, 1.3); add(6, 0, 1.3); add(-10, -.13); add(10, .13); add(-14, -.26); add(14, .26); }
    sound.shot();
    if (g >= 4 && (ship.missile -= rate) <= 0) {
      ship.missile = g >= 5 ? .35 : .55;
      for (const s of [-1, 1]) shots.push({ x: x + s * 18, y: y + 14, vx: s * 140, vy: -260, dmg: 3, homing: true });
    }
  }
  function bomb() {
    if (state !== "play" || ship.bombs <= 0 || ship.dead) return;
    ship.bombs--; flashT = .5; shake = 20; bad = [];
    rings.push({ x: ship.x, y: ship.y, r: 10, max: 900, t: .7, bomb: true });
    for (const f of foes) if (f.y > -20) hurt(f, f.boss ? 40 : 30);
    sound.bigBoom();
  }
  function hitShip() {
    if (ship.safe > 0 || ship.dead) return;
    if (ship.shield > 0) { ship.shield = 0; ship.safe = 1; rings.push({ x: ship.x, y: ship.y, r: 20, max: 120, t: .4 }); sound.shieldPop(); return; }
    boom(ship.x, ship.y, "#7cc4ff", 1.6);
    ship.lives--; ship.dead = 1.4; ship.gun = Math.max(1, ship.gun - 1); mult = 1;
    bad = bad.filter(b => Math.hypot(b.x - ship.x, b.y - ship.y) > 260);
    if (ship.lives < 0) { ship.lives = 0; over_t = 1.6; }
  }

  // ---------- step ----------
  function step(dt) {
    time += dt;
    if (over_t > 0) { over_t -= dt; if (over_t <= 0) { over(); return; } }
    // Waves.
    queueT += dt;
    while (queue.length && queue[0].t <= queueT) { const q = queue.shift(); q.g === "boss" ? spawnBoss() : GROUPS[q.g](wave); }
    if (!queue.length && !foes.length && over_t <= 0) { queueT = 0; nextWave(); }
    bannerT = Math.max(0, bannerT - dt);
    // Ship.
    if (ship.dead > 0) {
      ship.dead -= dt;
      if (ship.dead <= 0 && ship.lives >= 0 && over_t <= 0) { ship.dead = 0; ship.x = PW / 2; ship.y = PH - 120; ship.safe = 2.5; }
    } else if (over_t <= 0) {
      const slow = keys.ShiftLeft || keys.ShiftRight ? .45 : 1, sp = 430 * slow;
      let mx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), my = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
      if (mx || my) { const m = Math.hypot(mx, my); ship.x += mx / m * sp * dt; ship.y += my / m * sp * dt; }
      if (drag.on) { const dx = drag.tx - ship.x, dy = drag.ty - ship.y, m = Math.hypot(dx, dy), s = Math.min(m, 900 * dt); if (m > .5) { ship.x += dx / m * s; ship.y += dy / m * s; } mx = clamp(dx / 30, -1, 1); }
      ship.x = clamp(ship.x, 20, PW - 20); ship.y = clamp(ship.y, 60, PH - 30);
      ship.tilt += (mx - ship.tilt) * Math.min(1, dt * 10);
      ship.safe = Math.max(0, ship.safe - dt); ship.rapid = Math.max(0, (ship.rapid || 0) - dt);
      fire(dt);
    }
    multT -= dt; if (multT <= 0) mult = Math.max(1, mult - dt * 2);
    // Player shots.
    for (const s of shots) {
      if (s.homing) {
        let tg = null, bd = 1e9;
        for (const f of foes) { if (f.dead || f.y < 0) continue; const d = Math.hypot(f.x - s.x, f.y - s.y); if (d < bd) { bd = d; tg = f; } }
        if (tg) { const a = Math.atan2(tg.y - s.y, tg.x - s.x), sp = Math.hypot(s.vx, s.vy) + 900 * dt; s.vx += (Math.cos(a) * sp - s.vx) * Math.min(1, dt * 6); s.vy += (Math.sin(a) * sp - s.vy) * Math.min(1, dt * 6); }
        parts.push({ x: s.x, y: s.y, vx: 0, vy: 0, t: .25, life: .25, c: "#ffb36b", r: 2 });
      }
      s.x += s.vx * dt; s.y += s.vy * dt;
      for (const f of foes) {
        if (f.dead || s.hit) continue;
        if (Math.hypot(f.x - s.x, f.y - s.y) < f.r + 4) { s.hit = true; hurt(f, s.dmg); parts.push({ x: s.x, y: s.y, vx: rand(-60, 60), vy: rand(-80, 20), t: .15, life: .15, c: "#fff", r: 2 }); }
      }
    }
    shots = shots.filter(s => !s.hit && s.y > -30 && s.y < PH + 30 && s.x > -30 && s.x < PW + 30);
    // Enemies.
    for (const f of foes) {
      if (f.dead) continue;
      think(f, dt);
      if (!ship.dead && Math.hypot(f.x - ship.x, f.y - ship.y) < f.r + 8) { hitShip(); if (!f.boss) hurt(f, 99); }
    }
    foes = foes.filter(f => !f.dead && !f.gone);
    // Enemy shots. The ship's hitbox is the small core, not the whole hull.
    for (const b of bad) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (!ship.dead && Math.hypot(b.x - ship.x, b.y - ship.y) < b.r + 4) { b.hit = true; hitShip(); }
    }
    bad = bad.filter(b => !b.hit && b.y > -40 && b.y < PH + 40 && b.x > -40 && b.x < PW + 40);
    // Pickups drift down and are pulled in when you're close.
    for (const d of drops) {
      d.t += dt; d.y += 70 * dt;
      const dx = ship.x - d.x, dy = ship.y - d.y, m = Math.hypot(dx, dy);
      if (!ship.dead && m < 130) { d.x += dx / m * 260 * dt; d.y += dy / m * 260 * dt; }
      if (!ship.dead && m < 26) { d.got = true; collect(d.kind); }
    }
    drops = drops.filter(d => !d.got && d.y < PH + 30);
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 2; p.vy *= 1 - dt * 2; p.t -= dt; }
    parts = parts.filter(p => p.t > 0);
    for (const r of rings) { r.t -= dt; r.r += (r.max - r.r) * Math.min(1, dt * 8); }
    rings = rings.filter(r => r.t > 0);
    for (const t of texts) { t.t -= dt; t.y -= 40 * dt; }
    texts = texts.filter(t => t.t > 0);
    shake = Math.max(0, shake - dt * 40); flashT = Math.max(0, flashT - dt);
  }
  function collect(k) {
    const msg = { gun: "Weapon up!", shield: "Shield!", bomb: "+1 Bomb", life: "+1 Life", rapid: "Rapid fire!" }[k];
    if (k === "gun") { if (ship.gun < 5) ship.gun++; else score += 1000; }
    if (k === "shield") ship.shield = 1;
    if (k === "bomb") ship.bombs = Math.min(5, ship.bombs + 1);
    if (k === "life") ship.lives = Math.min(6, ship.lives + 1);
    if (k === "rapid") ship.rapid = 8;
    texts.push({ x: ship.x, y: ship.y - 40, s: msg, t: 1.1, big: true });
    sound.power();
  }

  // ---------- drawing ----------
  let W = 0, H = 0, dpr = 1, S = 1, OX = 0, OY = 0, nebula = null;
  const stars = [0, 1, 2].map(l => Array.from({ length: 70 - l * 15 }, () => ({ x: Math.random() * PW, y: Math.random() * PH, s: .6 + l * .7 + Math.random() * .6 })));
  const planets = [{ x: 120, y: 200, r: 70, c1: "#3b4a8f", c2: "#0e1330", sp: 6, ring: true }, { x: 470, y: 700, r: 36, c1: "#8f4a6a", c2: "#200d18", sp: 9 }];
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    S = Math.min(W / PW, H / PH); OX = (W - PW * S) / 2; OY = (H - PH * S) / 2;
    // Nebula clouds are painted once into a tall strip that scrolls.
    nebula = document.createElement("canvas"); nebula.width = 600; nebula.height = 1800;
    const n = nebula.getContext("2d");
    for (let i = 0; i < 16; i++) {
      const x = rand(0, 600), y = rand(0, 1800), r = rand(120, 320), c = pick([[90, 60, 200], [200, 50, 140], [40, 120, 200], [30, 160, 140]]);
      for (const dy of [0, 1800, -1800]) { const g = n.createRadialGradient(x, y + dy, 0, x, y + dy, r); g.addColorStop(0, `rgba(${c},.16)`); g.addColorStop(1, `rgba(${c},0)`); n.fillStyle = g; n.fillRect(x - r, y + dy - r, r * 2, r * 2); }
    }
  }
  function background(dt) {
    ctx.fillStyle = "#05060d"; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(OX, OY); ctx.scale(S, S);
    const ny = (time * 14) % 1800;
    ctx.drawImage(nebula, 0, ny - 1800, PW, 1800); ctx.drawImage(nebula, 0, ny, PW, 1800);
    for (const p of planets) {
      p.y += p.sp * dt; if (p.y - p.r > PH) { p.y = -p.r * 2; p.x = rand(60, PW - 60); }
      const g = ctx.createRadialGradient(p.x - p.r * .4, p.y - p.r * .4, p.r * .1, p.x, p.y, p.r);
      g.addColorStop(0, p.c1); g.addColorStop(1, p.c2);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      if (p.ring) { ctx.strokeStyle = "rgba(170,180,255,.35)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * 1.7, p.r * .35, -.3, 0, TAU); ctx.stroke(); }
    }
    stars.forEach((layer, l) => {
      ctx.fillStyle = `rgba(220,230,255,${.35 + l * .25})`;
      for (const s of layer) { s.y += (20 + l * 45) * dt * (state === "play" ? 1 : .3); if (s.y > PH) { s.y = 0; s.x = Math.random() * PW; } ctx.fillRect(s.x, s.y, s.s, s.s * (l === 2 ? 3 : 1)); }
    });
    ctx.restore();
  }
  function drawShip() {
    if (ship.dead) return;
    if (ship.safe > 0 && Math.floor(time * 14) % 2) return;
    const { x, y } = ship;
    ctx.save(); ctx.translate(x, y); ctx.scale(1 - Math.abs(ship.tilt) * .18, 1);
    // Engine flames.
    const fl = 14 + Math.random() * 10;
    ctx.globalCompositeOperation = "lighter";
    for (const s of [-9, 9]) { const g = ctx.createLinearGradient(0, 14, 0, 14 + fl); g.addColorStop(0, "rgba(140,200,255,.95)"); g.addColorStop(1, "rgba(60,90,255,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(s - 5, 14); ctx.lineTo(s + 5, 14); ctx.lineTo(s, 14 + fl); ctx.fill(); }
    ctx.globalCompositeOperation = "source-over";
    // Hull.
    const g = ctx.createLinearGradient(-24, 0, 24, 0);
    g.addColorStop(0, "#5a6b8c"); g.addColorStop(.5, "#e8eefc"); g.addColorStop(1, "#5a6b8c");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(7, -8); ctx.lineTo(24, 8); ctx.lineTo(22, 16); ctx.lineTo(9, 12); ctx.lineTo(6, 18); ctx.lineTo(-6, 18); ctx.lineTo(-9, 12); ctx.lineTo(-22, 16); ctx.lineTo(-24, 8); ctx.lineTo(-7, -8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#1c2438"; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = "#3f7bff"; ctx.fillRect(-23, 7, 3, 7); ctx.fillRect(20, 7, 3, 7);
    const c = ctx.createLinearGradient(0, -16, 0, 2); c.addColorStop(0, "#bff3ff"); c.addColorStop(1, "#1f6fb0");
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, -7, 4, 9, 0, 0, TAU); ctx.fill();
    ctx.restore();
    // The hitbox core, so you know what actually has to dodge.
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#ff4d6a"; ctx.lineWidth = 1.2; ctx.stroke();
    if (ship.shield > 0) {
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(110,220,255,${.5 + .3 * Math.sin(time * 8)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 34, 0, TAU); ctx.stroke();
      ctx.fillStyle = "rgba(80,180,255,.08)"; ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
  }
  function drawFoe(f) {
    ctx.save(); ctx.translate(f.x, f.y);
    const hit = f.flash > 0, c = hit ? "#ffffff" : f.col;
    const glow = (r, col) => { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.globalCompositeOperation = "source-over"; };
    const dark = "#14141f";
    if (f.boss) {
      glow(140, "rgba(255,60,100,.25)");
      ctx.fillStyle = hit ? "#4a2f52" : "#2a1a2e";
      ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(95, 10); ctx.lineTo(120, -30); ctx.lineTo(60, -50); ctx.lineTo(0, -30); ctx.lineTo(-60, -50); ctx.lineTo(-120, -30); ctx.lineTo(-95, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = hit ? "#ffb3c2" : f.col; ctx.lineWidth = 3; ctx.stroke();
      for (const s of [-1, 1]) { ctx.fillStyle = hit ? "#6a3d60" : "#4a2b45"; ctx.beginPath(); ctx.arc(s * 60, 25, 16, 0, TAU); ctx.fill(); ctx.strokeStyle = "#ff9db0"; ctx.lineWidth = 2; ctx.stroke(); }
      const core = ctx.createRadialGradient(0, 5, 2, 0, 5, 26); core.addColorStop(0, "#fff"); core.addColorStop(.4, ["#ff4d6a", "#ffb84a", "#ff6ad5"][f.phase || 0]); core.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 5, 26, 0, TAU); ctx.fill();
      ctx.rotate(f.spin || 0); ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { ctx.rotate(TAU / 4); ctx.beginPath(); ctx.arc(0, 0, 36, 0, .6); ctx.stroke(); }
      ctx.restore(); return;
    }
    switch (f.type) {
      case "drifter":
        glow(30, "rgba(75,224,138,.25)");
        ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, 0, 17, 9, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, -3, 7, 6, 0, Math.PI, 0); ctx.fill();
        for (let i = -1; i <= 1; i++) { ctx.fillStyle = Math.sin(f.t * 8 + i) > 0 ? "#fff" : c; ctx.fillRect(i * 8 - 1.5, 3, 3, 2); }
        break;
      case "diver":
        glow(26, "rgba(255,84,104,.25)");
        ctx.rotate(Math.atan2(f.vy, f.vx) - Math.PI / 2);
        ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(13, -12); ctx.lineTo(0, -5); ctx.lineTo(-13, -12); ctx.closePath(); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 4, 3.5, 0, TAU); ctx.fill();
        break;
      case "gunner":
        glow(38, "rgba(178,123,255,.25)");
        ctx.fillStyle = dark; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; ctx.lineTo(Math.cos(a) * 21, Math.sin(a) * 21); } ctx.closePath(); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
        ctx.rotate(Math.atan2(ship.y - f.y, ship.x - f.x) - Math.PI / 2);
        ctx.fillStyle = c; ctx.fillRect(-3, 0, 6, 22); ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
        break;
      case "splitter": case "mini": {
        const r = f.r;
        glow(r * 1.8, "rgba(255,157,58,.25)");
        ctx.rotate(f.t * 2);
        ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
        if (f.type === "splitter") { ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke(); }
        ctx.fillStyle = c; ctx.fillRect(-3, -3, 6, 6);
        break;
      }
      case "tank":
        glow(52, "rgba(79,163,255,.22)");
        ctx.fillStyle = dark; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-30, -24, 60, 48, 10) : ctx.rect(-30, -24, 60, 48); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = "#1d2a44"; ctx.fillRect(-36, -14, 8, 28); ctx.fillRect(28, -14, 8, 28);
        ctx.rotate(f.t); ctx.strokeStyle = c; ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) { ctx.rotate(TAU / 4); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(18, 0); ctx.stroke(); }
        ctx.fillStyle = hit ? "#fff" : "#9fd0ff"; ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
        break;
      case "mine":
        glow(30, `rgba(255,77,196,${.2 + .15 * Math.sin(f.t * 10)})`);
        ctx.rotate(f.ph); ctx.strokeStyle = c; ctx.lineWidth = 2.5;
        for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(16, 0); ctx.stroke(); }
        ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = Math.sin(f.t * 10) > 0 ? "#fff" : c; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
        break;
    }
    ctx.restore();
    // Health bar for the sturdy ones once they're damaged.
    if (f.max >= 7 && f.hp < f.max) { ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(f.x - 20, f.y - f.r - 10, 40, 4); ctx.fillStyle = f.col; ctx.fillRect(f.x - 20, f.y - f.r - 10, 40 * f.hp / f.max, 4); }
  }
  const DROP = { gun: ["P", "#ffd34a"], shield: ["S", "#6fd8ff"], bomb: ["B", "#ff6ad5"], life: ["♥", "#ff5468"], rapid: ["R", "#7dff8f"] };
  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    background(dt);
    ctx.save();
    ctx.translate(OX + rand(-shake, shake) * S * .4, OY + rand(-shake, shake) * S * .4); ctx.scale(S, S);
    ctx.beginPath(); ctx.rect(0, 0, PW, PH); ctx.clip();
    for (const d of drops) {
      const [s, c] = DROP[d.kind], pulse = 1 + Math.sin(d.t * 6) * .08;
      ctx.save(); ctx.translate(d.x, d.y); ctx.scale(pulse, pulse);
      ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 26); g.addColorStop(0, c + "66"); g.addColorStop(1, c + "00"); ctx.fillStyle = g; ctx.fillRect(-26, -26, 52, 52); ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#11131c"; ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = c; ctx.font = "800 14px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(s, 0, 1);
      ctx.restore();
    }
    for (const f of foes) drawFoe(f);
    ctx.globalCompositeOperation = "lighter";
    for (const s of shots) {
      if (s.homing) { ctx.fillStyle = "#ffb36b"; ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU); ctx.fill(); continue; }
      ctx.fillStyle = "rgba(120,200,255,.35)"; ctx.fillRect(s.x - 3, s.y - 9, 6, 18);
      ctx.fillStyle = "#e8f6ff"; ctx.fillRect(s.x - 1.2, s.y - 8, 2.4, 16);
    }
    ctx.globalCompositeOperation = "source-over";
    drawShip();
    ctx.globalCompositeOperation = "lighter";
    for (const p of parts) { ctx.globalAlpha = clamp(p.t / p.life, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
    ctx.globalAlpha = 1;
    for (const r of rings) { ctx.strokeStyle = r.bomb ? `rgba(255,140,230,${r.t})` : `rgba(255,220,170,${r.t * 1.5})`; ctx.lineWidth = r.bomb ? 10 : 3; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke(); }
    // Enemy bullets: a bright core inside a coloured halo, so they stay readable on any background.
    for (const b of bad) { ctx.fillStyle = b.col + "55"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.9, 0, TAU); ctx.fill(); }
    ctx.globalCompositeOperation = "source-over";
    for (const b of bad) { ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * .45, 0, TAU); ctx.fill(); }
    ctx.textAlign = "center";
    for (const t of texts) { ctx.globalAlpha = clamp(t.t * 2, 0, 1); ctx.font = t.big ? "800 22px system-ui,sans-serif" : "700 14px system-ui,sans-serif"; ctx.fillStyle = t.big ? "#ffe27a" : "#fff"; ctx.fillText(t.s, t.x, t.y); }
    ctx.globalAlpha = 1;
    if (bannerT > 0 && state === "play") {
      ctx.globalAlpha = clamp(bannerT, 0, 1);
      ctx.font = "800 48px system-ui,sans-serif"; ctx.fillStyle = wave % 5 === 0 ? "#ff6f8a" : "#fff";
      ctx.fillText(wave % 5 === 0 ? "WARNING" : "Wave " + wave, PW / 2, PH * .4);
      if (wave % 5 === 0) { ctx.font = "700 20px system-ui,sans-serif"; ctx.fillText("Mothership approaching", PW / 2, PH * .4 + 36); }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Frame the playfield on wide screens.
    if (OX > 2) { ctx.strokeStyle = "rgba(120,140,200,.25)"; ctx.lineWidth = 1; ctx.strokeRect(OX + .5, OY + .5, PW * S - 1, PH * S - 1); }
    if (flashT > 0) { ctx.fillStyle = `rgba(255,255,255,${flashT * .5})`; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- HUD and screens ----------
  function hud() {
    $("score").textContent = score.toLocaleString();
    $("mult").textContent = mult >= 2 ? "×" + Math.floor(mult) : "";
    $("wave").textContent = "Wave " + wave;
    $("lives").textContent = "♥".repeat(Math.max(0, ship.lives)) || "—";
    $("bombs").textContent = "Bombs " + ship.bombs;
    $("gun").textContent = "Weapon " + ship.gun + (ship.rapid > 0 ? " · Rapid" : "");
    $("bossbar").hidden = !boss || state !== "play";
    if (boss) $("bosshp").style.width = Math.max(0, boss.hp / boss.max * 100) + "%";
    $("bombbtn").textContent = "Bomb " + ship.bombs;
  }
  function screen(title, text, btn) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = save.best ? "Best: " + save.best.toLocaleString() + " points · wave " + save.bestWave : "";
    $("panel").hidden = false; $("pause").hidden = true; $("stage").classList.remove("playing"); $("go").focus({ preventScroll: true });
  }
  function play() {
    if (state === "menu" || state === "over") reset();
    state = "play"; $("panel").hidden = true; $("pause").hidden = false; $("stage").classList.add("playing"); sound.wake(); last = performance.now();
  }
  function pause() { if (state === "play") { state = "pause"; drag.on = false; screen("Paused", "Catch your breath.", "Keep flying"); } }
  function over() {
    state = "over";
    const rec = score > save.best;
    if (rec) save.best = score;
    save.bestWave = Math.max(save.bestWave, wave); persist(); hud();
    screen("Game over", (rec ? "New best! " : "") + score.toLocaleString() + " points, reached wave " + wave + ".", "Fly again");
  }

  // ---------- sound ----------
  const sound = (() => {
    let ac = null, lastShot = 0;
    const ok = () => ac && !save.muted;
    function wake() { if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } if (ac && ac.state === "suspended") ac.resume(); }
    function tone(f, d, type, v, to, delay = 0) {
      if (!ok()) return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
      o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d);
    }
    function noise(d, v, f = 1200) {
      if (!ok()) return;
      const b = ac.createBuffer(1, ac.sampleRate * d, ac.sampleRate), x = b.getChannelData(0);
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 2;
      const s = ac.createBufferSource(), g = ac.createGain(), fl = ac.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = f;
      s.buffer = b; g.gain.value = v; s.connect(fl); fl.connect(g); g.connect(ac.destination); s.start();
    }
    return {
      wake,
      shot() { if (!ac || ac.currentTime - lastShot < .08) return; lastShot = ac.currentTime; tone(880, .05, "square", .025, 440); },
      zap() { tone(520, .12, "sawtooth", .03, 260); },
      boom(b) { noise(.25 + b * .15, .22 * Math.min(b, 2), 900); },
      bigBoom() { noise(1, .5, 600); tone(90, .8, "sine", .3, 30); },
      power() { tone(660, .1, "triangle", .12); tone(990, .16, "triangle", .1, 0, .08); },
      shieldPop() { tone(300, .3, "triangle", .2, 900); },
      alarm() { for (let i = 0; i < 3; i++) tone(440, .25, "square", .06, 330, i * .35); },
      win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, .25, "triangle", .12, 0, i * .12)); }
    };
  })();
  function mute() { save.muted = !save.muted; persist(); $("mute").textContent = save.muted ? "Sound off" : "Sound on"; }

  // ---------- input ----------
  const drag = { on: false, id: null, sx: 0, sy: 0, ox: 0, oy: 0, tx: 0, ty: 0 };
  const toField = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left - OX) / S, (e.clientY - b.top - OY) / S]; };
  cv.addEventListener("pointerdown", e => {
    if (state !== "play" || ship.dead) return;
    const [x, y] = toField(e);
    // Relative drag: the ship moves with your finger without hiding under it.
    drag.on = true; drag.id = e.pointerId; drag.sx = x; drag.sy = y; drag.ox = ship.x; drag.oy = ship.y; drag.tx = ship.x; drag.ty = ship.y;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { }
  });
  cv.addEventListener("pointermove", e => {
    if (!drag.on || e.pointerId !== drag.id) return;
    const [x, y] = toField(e);
    drag.tx = clamp(drag.ox + (x - drag.sx) * 1.3, 20, PW - 20); drag.ty = clamp(drag.oy + (y - drag.sy) * 1.3, 60, PH - 30);
  });
  for (const n of ["pointerup", "pointercancel"]) cv.addEventListener(n, e => { if (e.pointerId === drag.id) drag.on = false; });
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Arrow|Key[WASD]$|Shift)/.test(e.code)) { keys[e.code] = true; if (e.code.startsWith("Arrow")) e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === "KeyM") mute();
    else if (e.code === "KeyP" || e.code === "Escape") { if (state === "play") pause(); else if (state === "pause") play(); }
    else if ((e.code === "KeyX" || e.code === "KeyB" || e.code === "Space") && state === "play") { e.preventDefault(); bomb(); }
    else if ((e.code === "Space" || e.code === "Enter") && state !== "play" && document.activeElement !== $("go")) { e.preventDefault(); play(); }
  });
  addEventListener("keyup", e => { keys[e.code] = false; });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; pause(); });
  addEventListener("resize", resize);
  $("go").addEventListener("click", play);
  $("pause").addEventListener("click", pause);
  $("mute").addEventListener("click", mute);
  $("bombbtn").addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); bomb(); });
  $("mute").textContent = save.muted ? "Sound off" : "Sound on";

  // ---------- loop ----------
  let last = performance.now(), acc = 0;
  const DT = 1 / 120;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (state === "play") { acc += dt; while (acc >= DT) { step(DT); acc -= DT; } } else acc = 0;
    draw(state === "play" ? dt : dt * .3); hud();
    requestAnimationFrame(frame);
  }
  resize(); reset();
  screen("Nova Sweep", "Clear wave after wave of raiders, grab power-ups and take down the mothership every fifth wave. Your ship fires on its own. Only the small glowing core in its middle can be hit.", "Launch");
  requestAnimationFrame(frame);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__nova = { step, reset, bomb, keys, drag, play, get s() { return { state, ship, foes, bad, shots, drops, wave, score, boss, queue }; } };
})();
