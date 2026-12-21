// Brick Blitz: an original brick-breaking game for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const TAU = Math.PI * 2;

  const FW = 600, FH = 820, COLS = 12, BW = 46, BH = 20, GAP = 2, BX0 = (FW - COLS * (BW + GAP)) / 2 + 1, BY0 = 92;
  const PY = 770, BR = 7;
  const ROWCOL = ["#ff5468", "#ff8a3d", "#ffd43b", "#51e07a", "#38d9f5", "#4f7dff", "#b06cff", "#ff6ad5"];

  // Level layouts. 1-3 = hits needed, M = metal (unbreakable), X = explodes, P = always drops a power-up.
  const LEVELS = [
    ["............", "111111111111", "111111111111", "11111PP11111", "111111111111", "111111111111"],
    ["1.1.1.1.1.1.", ".1.1.1.1.1.1", "2.2.2P2.2.2.", ".2.2.2.2.2.2", "1.1.1.1.1.1.", ".1.1.1.1.1.1"],
    ["....2222....", "...222222...", "..22X11X22..", ".2211PP1122.", "..22X11X22..", "...222222...", "....2222...."],
    ["MMM......MMM", "1111111111111", "2222P22P2222", "333333333333", "MMMM....MMMM", "111111111111"],
    ["X1X1X1X1X1X1", "1X1X1X1X1X1X", "222222222222", "1P11111111P1", "333333333333"],
    ["11........11", "221......122", "3321....1233", "M3321PP1233M", "3321....1233", "221......122", "11........11"],
    ["2M2M2M2M2M2M", "............", "1P1111111P11", "XXXXXXXXXXXX", "111111111111", "2M2M2M2M2M2M"],
    ["...3....3...", "..3P3..3P3..", ".3333333333.", "33M333333M33", "33X333333X33", ".3333333333.", "..33....33.."]
  ];
  const POWERS = {
    wide: { c: "#51e07a", s: "W", good: true }, multi: { c: "#38d9f5", s: "3", good: true }, laser: { c: "#ff5468", s: "L", good: true },
    slow: { c: "#ffd43b", s: "S", good: true }, sticky: { c: "#b06cff", s: "C", good: true }, fire: { c: "#ff8a3d", s: "F", good: true },
    life: { c: "#ff6ad5", s: "+", good: true }, shrink: { c: "#8a8fa6", s: "−", good: false }
  };
  const STORE = "kliento.brickblitz.v1";
  let save = { best: 0, bestLevel: 0, muted: false };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let state = "menu", bricks, balls, caps, bolts, parts, texts, pad, score, lives, level, shake, bannerT, time, combo, lostT;

  // ---------- setup ----------
  function reset() { score = 0; lives = 3; level = 1; time = 0; loadLevel(); }
  function loadLevel() {
    const L = LEVELS[(level - 1) % LEVELS.length], extra = Math.floor((level - 1) / LEVELS.length);
    bricks = [];
    L.forEach((row, r) => [...row].slice(0, COLS).forEach((ch, c) => {
      if (ch === ".") return;
      const b = { r, c, x: BX0 + c * (BW + GAP), y: BY0 + r * (BH + GAP), kind: "n", hp: 1, max: 1, col: ROWCOL[r % ROWCOL.length], hit: 0, pop: 0 };
      if (ch === "M") { b.kind = "m"; b.hp = Infinity; }
      else if (ch === "X") { b.kind = "x"; b.col = "#ff3b3b"; }
      else if (ch === "P") { b.kind = "p"; }
      else b.hp = b.max = Math.min(5, +ch + extra);
      bricks.push(b);
    }));
    pad = { x: FW / 2, w: 104, target: 104, wide: 0, shrink: 0, laser: 0, sticky: 0, fire: 0, gun: 0 };
    balls = []; caps = []; bolts = []; parts = []; texts = [];
    newBall(); shake = 0; bannerT = 2; combo = 0; lostT = 0;
  }
  const speed = () => Math.min(760, 430 + level * 18);
  function newBall() { balls.push({ x: pad.x, y: PY - BR - 1, vx: 0, vy: 0, stuck: true, off: 0, stuckT: 0, slow: 0, trail: [] }); }

  // ---------- physics ----------
  function launch(b) {
    if (!b.stuck) return;
    const a = clamp(b.off / (pad.w / 2), -1, 1) * .9 + rand(-.05, .05), s = speed();
    b.vx = Math.sin(a) * s; b.vy = -Math.cos(a) * s; b.stuck = false; sound.bounce(1);
  }
  function launchAll() { if (state !== "play") return; for (const b of balls) launch(b); }
  function stepBall(b, dt) {
    if (b.stuck) {
      b.x = clamp(pad.x + b.off, BR, FW - BR); b.y = PY - BR - 1;
      if ((b.stuckT += dt) > 3) launch(b);
      return;
    }
    b.slow = Math.max(0, b.slow - dt);
    // Keep the speed where it should be, slowed for a while by the Slow power-up.
    const want = speed() * (b.slow > 0 ? .68 : 1), cur = Math.hypot(b.vx, b.vy);
    b.vx *= want / cur; b.vy *= want / cur;
    // Never let the ball settle into a near-flat path.
    if (Math.abs(b.vy) < want * .22) { b.vy = Math.sign(b.vy || -1) * want * .22; const k = Math.sqrt(want * want - b.vy * b.vy); b.vx = Math.sign(b.vx || 1) * k; }
    const n = Math.ceil(Math.hypot(b.vx, b.vy) * dt / 4);
    for (let i = 0; i < n && !b.gone; i++) sub(b, dt / n);
    if (time % .02 < dt) { b.trail.push([b.x, b.y]); if (b.trail.length > 10) b.trail.shift(); }
  }
  function sub(b, dt) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx); sound.wall(); }
    if (b.x > FW - BR) { b.x = FW - BR; b.vx = -Math.abs(b.vx); sound.wall(); }
    if (b.y < BR + 50) { b.y = BR + 50; b.vy = Math.abs(b.vy); sound.wall(); }
    if (b.y > FH + 20) { b.gone = true; return; }
    // The paddle: where it hits decides the angle it leaves at.
    if (b.vy > 0 && b.y + BR >= PY && b.y + BR <= PY + 16 && Math.abs(b.x - pad.x) <= pad.w / 2 + BR) {
      const off = clamp((b.x - pad.x) / (pad.w / 2), -1, 1), a = off * 1.05, s = Math.hypot(b.vx, b.vy);
      b.vx = Math.sin(a) * s; b.vy = -Math.cos(a) * s; b.y = PY - BR;
      combo = 0;
      if (pad.sticky > 0) { b.stuck = true; b.off = b.x - pad.x; b.stuckT = 0; }
      sound.bounce(.8);
      return;
    }
    for (const k of bricks) {
      if (k.dead) continue;
      const nx = clamp(b.x, k.x, k.x + BW), ny = clamp(b.y, k.y, k.y + BH), dx = b.x - nx, dy = b.y - ny;
      if (dx * dx + dy * dy > BR * BR) continue;
      const fire = pad.fire > 0 && k.kind !== "m";
      if (!fire) {
        // Bounce off whichever side the ball went in least far.
        const ox = Math.min(b.x + BR - k.x, k.x + BW - (b.x - BR)), oy = Math.min(b.y + BR - k.y, k.y + BH - (b.y - BR));
        if (ox < oy) { b.vx = b.x < k.x + BW / 2 ? -Math.abs(b.vx) : Math.abs(b.vx); b.x += Math.sign(b.vx) * ox; }
        else { b.vy = b.y < k.y + BH / 2 ? -Math.abs(b.vy) : Math.abs(b.vy); b.y += Math.sign(b.vy) * oy; }
      }
      hitBrick(k, fire ? 99 : 1);
      return;
    }
  }
  function hitBrick(k, dmg) {
    k.hit = .12;
    if (k.kind === "m") { sound.metal(); spark(k.x + BW / 2, k.y + BH / 2, "#cfd6e6", 4); return; }
    k.hp -= dmg;
    if (k.hp > 0) { sound.tough(); spark(k.x + BW / 2, k.y + BH / 2, k.col, 5); return; }
    breakBrick(k);
  }
  function breakBrick(k) {
    if (k.dead) return;
    k.dead = true;
    combo++;
    const pts = (k.kind === "x" ? 30 : 10 * k.max) * Math.min(8, combo);
    score += pts;
    if (combo >= 3) texts.push({ x: k.x + BW / 2, y: k.y, s: "×" + Math.min(8, combo), t: .7 });
    for (let i = 0; i < 14; i++) parts.push({ x: k.x + rand(0, BW), y: k.y + rand(0, BH), vx: rand(-160, 160), vy: rand(-220, 60), t: rand(.4, .9), life: .9, c: k.col, s: rand(2, 5), g: true });
    sound.brick(combo);
    if (k.kind === "p" || (k.kind === "n" && Math.random() < .11)) {
      const roll = Math.random(), kind = roll < .1 ? "shrink" : roll < .16 ? "life" : pick(["wide", "multi", "laser", "slow", "sticky", "fire", "multi", "wide"]);
      caps.push({ x: k.x + BW / 2, y: k.y + BH / 2, kind, t: 0 });
    }
    if (k.kind === "x") {
      shake = Math.min(14, shake + 8); sound.boom();
      parts.push({ ring: true, x: k.x + BW / 2, y: k.y + BH / 2, r: 10, t: .35, life: .35 });
      // Exploding bricks take their neighbours with them, which can chain.
      setTimeout(() => { for (const o of bricks) if (!o.dead && o.kind !== "m" && Math.abs(o.r - k.r) <= 1 && Math.abs(o.c - k.c) <= 1) { o.hp = 0; breakBrick(o); } }, 70);
    }
  }
  function spark(x, y, c, n) { for (let i = 0; i < n; i++) parts.push({ x, y, vx: rand(-120, 120), vy: rand(-120, 120), t: .25, life: .25, c, s: 2 }); }
  function power(kind) {
    const msg = { wide: "Wide paddle", multi: "Multi-ball", laser: "Lasers", slow: "Slow ball", sticky: "Catch", fire: "Fireball", life: "+1 life", shrink: "Tiny paddle" }[kind];
    texts.push({ x: pad.x, y: PY - 30, s: msg, t: 1.1, big: true });
    if (kind === "wide") { pad.wide = 14; pad.shrink = 0; }
    if (kind === "shrink") { pad.shrink = 10; pad.wide = 0; }
    if (kind === "laser") pad.laser = 10;
    if (kind === "sticky") pad.sticky = 12;
    if (kind === "fire") pad.fire = 8;
    if (kind === "slow") for (const b of balls) b.slow = 10;
    if (kind === "life") lives = Math.min(9, lives + 1);
    if (kind === "multi") {
      const add = [];
      for (const b of balls) {
        if (b.stuck) launch(b);
        for (const da of [-.35, .35]) { if (balls.length + add.length >= 12) break; const a = Math.atan2(b.vy, b.vx) + da, s = Math.hypot(b.vx, b.vy); add.push({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, stuck: false, off: 0, stuckT: 0, slow: b.slow, trail: [] }); }
      }
      balls.push(...add);
    }
    POWERS[kind].good ? sound.power() : sound.bad();
  }

  // ---------- step ----------
  function step(dt) {
    time += dt;
    bannerT = Math.max(0, bannerT - dt);
    // Paddle.
    const kd = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    if (kd) aimX = clamp(pad.x + kd * 760 * dt, 0, FW);
    for (const k of ["wide", "shrink", "laser", "sticky", "fire"]) pad[k] = Math.max(0, pad[k] - dt);
    pad.target = pad.wide > 0 ? 164 : pad.shrink > 0 ? 64 : 104;
    pad.w += (pad.target - pad.w) * Math.min(1, dt * 10);
    pad.x = clamp(aimX, pad.w / 2, FW - pad.w / 2);
    if (pad.laser > 0 && (pad.gun -= dt) <= 0) { pad.gun = .32; for (const s of [-1, 1]) bolts.push({ x: pad.x + s * (pad.w / 2 - 8), y: PY - 6 }); sound.laser(); }
    // Balls.
    for (const b of balls) stepBall(b, dt);
    balls = balls.filter(b => !b.gone);
    if (!balls.length && lostT <= 0) {
      lives--; lostT = 1; sound.lose(); shake = 10;
      if (lives < 0) { lives = 0; setTimeout(over, 600); }
    }
    if (lostT > 0) { lostT -= dt; if (lostT <= 0 && lives >= 0 && state === "play" && !balls.length) { Object.assign(pad, { wide: 0, shrink: 0, laser: 0, sticky: 0, fire: 0 }); newBall(); } }
    // Laser bolts.
    for (const l of bolts) {
      l.y -= 900 * dt;
      for (const k of bricks) if (!k.dead && !l.hit && l.x > k.x && l.x < k.x + BW && l.y > k.y && l.y < k.y + BH) { l.hit = true; hitBrick(k, 1); }
    }
    bolts = bolts.filter(l => !l.hit && l.y > 40);
    // Falling capsules.
    for (const c of caps) {
      c.y += 150 * dt; c.t += dt;
      if (c.y > PY - 8 && c.y < PY + 18 && Math.abs(c.x - pad.x) < pad.w / 2 + 14) { c.got = true; power(c.kind); }
    }
    caps = caps.filter(c => !c.got && c.y < FH + 20);
    for (const p of parts) { p.t -= dt; if (p.ring) p.r += 500 * dt; else { p.x += p.vx * dt; p.y += p.vy * dt; if (p.g) p.vy += 600 * dt; } }
    parts = parts.filter(p => p.t > 0);
    for (const t of texts) { t.t -= dt; t.y -= 30 * dt; }
    texts = texts.filter(t => t.t > 0);
    for (const k of bricks) k.hit = Math.max(0, k.hit - dt);
    shake = Math.max(0, shake - dt * 30);
    // Level cleared when every breakable brick is gone.
    if (!bricks.some(k => !k.dead && k.kind !== "m")) {
      score += 500 * level; level++; sound.win();
      save.bestLevel = Math.max(save.bestLevel, level); persist();
      loadLevel();
    }
  }

  // ---------- drawing ----------
  let W = 0, H = 0, dpr = 1, S = 1, OX = 0, OY = 0;
  const motes = Array.from({ length: 40 }, () => ({ x: Math.random() * FW, y: Math.random() * FH, r: rand(10, 40), s: rand(6, 20), c: pick(ROWCOL) }));
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    S = Math.min(W / FW, H / FH); OX = (W - FW * S) / 2; OY = (H - FH * S) / 2;
  }
  function shadeHex(hex, f) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255;
    const m = v => clamp(Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f), 0, 255);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawBrick(k) {
    const { x, y } = k;
    let col = k.col;
    if (k.kind === "m") col = "#8d95ab";
    if (k.kind === "p") col = `hsl(${(time * 120 + k.c * 30) % 360},85%,62%)`;
    const g = ctx.createLinearGradient(x, y, x, y + BH);
    const base = col;
    g.addColorStop(0, col.startsWith("#") ? shadeHex(col, .35) : base); g.addColorStop(.5, base); g.addColorStop(1, col.startsWith("#") ? shadeHex(col, -.35) : base);
    rr(x, y, BW, BH, 4); ctx.fillStyle = g; ctx.fill();
    if (k.hit > 0) { ctx.fillStyle = `rgba(255,255,255,${k.hit * 5})`; ctx.fill(); }
    ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fillRect(x + 4, y + 3, BW - 8, 3);
    if (k.kind === "m") { ctx.fillStyle = "#5b6275"; for (const [a, b] of [[5, 5], [BW - 5, 5], [5, BH - 5], [BW - 5, BH - 5]]) { ctx.beginPath(); ctx.arc(x + a, y + b, 1.8, 0, TAU); ctx.fill(); } const sx = (time * 60 + k.c * 20) % 140 - 40; ctx.save(); rr(x, y, BW, BH, 4); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.moveTo(x + sx, y); ctx.lineTo(x + sx + 10, y); ctx.lineTo(x + sx, y + BH); ctx.lineTo(x + sx - 10, y + BH); ctx.fill(); ctx.restore(); }
    if (k.kind === "x") { const p = .5 + .5 * Math.sin(time * 8 + k.c); ctx.fillStyle = `rgba(255,240,180,${.5 + p * .5})`; ctx.beginPath(); ctx.arc(x + BW / 2, y + BH / 2, 4 + p * 2, 0, TAU); ctx.fill(); ctx.strokeStyle = "#3a0b0b"; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.moveTo(x + BW / 2 + Math.cos(a) * 7, y + BH / 2 + Math.sin(a) * 7); ctx.lineTo(x + BW / 2 + Math.cos(a) * 9.5, y + BH / 2 + Math.sin(a) * 7.5); } ctx.stroke(); }
    if (k.kind === "p") { ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.font = "800 13px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("★", x + BW / 2, y + BH / 2 + 1); }
    if (k.kind === "n" && k.max > 1) {
      // Cracks show how much damage a tough brick has taken; dots show the hits left.
      const dmg = k.max - k.hp;
      ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1.2; ctx.beginPath();
      if (dmg >= 1) { ctx.moveTo(x + 12, y); ctx.lineTo(x + 18, y + 9); ctx.lineTo(x + 14, y + BH); }
      if (dmg >= 2) { ctx.moveTo(x + 32, y); ctx.lineTo(x + 28, y + 8); ctx.lineTo(x + 36, y + 14); ctx.lineTo(x + 33, y + BH); }
      if (dmg >= 3) { ctx.moveTo(x, y + 10); ctx.lineTo(x + BW, y + 11); }
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.85)";
      for (let i = 0; i < k.hp; i++) ctx.fillRect(x + BW / 2 - (k.hp * 5) / 2 + i * 5 + 1, y + BH - 5, 3, 2);
    }
  }
  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#120c24"); bg.addColorStop(1, "#06070f");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(OX + rand(-shake, shake) * S * .4, OY + rand(-shake, shake) * S * .4); ctx.scale(S, S);
    // Playfield: soft floating lights and a perspective grid.
    ctx.fillStyle = "rgba(8,8,20,.7)"; ctx.fillRect(0, 0, FW, FH);
    ctx.globalCompositeOperation = "lighter";
    for (const m of motes) { m.y -= m.s * dt; if (m.y < -40) { m.y = FH + 40; m.x = Math.random() * FW; } const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r); g.addColorStop(0, m.c + "22"); g.addColorStop(1, m.c + "00"); ctx.fillStyle = g; ctx.fillRect(m.x - m.r, m.y - m.r, m.r * 2, m.r * 2); }
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = "rgba(120,110,255,.08)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i <= 12; i++) { ctx.moveTo(FW / 2 + (i - 6) * 20, FH * .55); ctx.lineTo(FW / 2 + (i - 6) * 140, FH); }
    for (let i = 0; i < 8; i++) { const y = FH * .55 + Math.pow(((i + time * .5) % 8) / 8, 2) * FH * .45; ctx.moveTo(0, y); ctx.lineTo(FW, y); }
    ctx.stroke();
    ctx.strokeStyle = "rgba(160,150,255,.35)"; ctx.lineWidth = 2; ctx.strokeRect(1, 50, FW - 2, FH - 49);
    for (const k of bricks) if (!k.dead) drawBrick(k);
    // Capsules.
    for (const c of caps) {
      const P = POWERS[c.kind];
      ctx.save(); ctx.translate(c.x, c.y);
      rr(-17, -8, 34, 16, 8); const g = ctx.createLinearGradient(0, -8, 0, 8); g.addColorStop(0, shadeHex(P.c, .4)); g.addColorStop(1, shadeHex(P.c, -.3)); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = "#101018"; ctx.font = "900 12px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(P.s, Math.sin(c.t * 4) * 6, 1);
      ctx.restore();
    }
    // Laser bolts.
    ctx.fillStyle = "#ff8a9a"; for (const l of bolts) ctx.fillRect(l.x - 1.5, l.y - 10, 3, 14);
    // Paddle.
    const pw = pad.w, px = pad.x - pw / 2;
    ctx.globalCompositeOperation = "lighter";
    const pg = ctx.createRadialGradient(pad.x, PY + 7, 0, pad.x, PY + 7, pw * .8); pg.addColorStop(0, pad.fire > 0 ? "rgba(255,140,60,.25)" : "rgba(120,170,255,.2)"); pg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pg; ctx.fillRect(pad.x - pw, PY - 40, pw * 2, 80);
    ctx.globalCompositeOperation = "source-over";
    rr(px, PY, pw, 14, 7); const g2 = ctx.createLinearGradient(0, PY, 0, PY + 14); g2.addColorStop(0, "#f2f5ff"); g2.addColorStop(.5, "#9aa6c8"); g2.addColorStop(1, "#4b5470"); ctx.fillStyle = g2; ctx.fill();
    ctx.fillStyle = pad.sticky > 0 ? "#b06cff" : "#38d9f5"; rr(px, PY, 14, 14, 7); ctx.fill(); rr(px + pw - 14, PY, 14, 14, 7); ctx.fill();
    if (pad.laser > 0) { ctx.fillStyle = "#ff5468"; ctx.fillRect(px + 5, PY - 7, 6, 8); ctx.fillRect(px + pw - 11, PY - 7, 6, 8); }
    // Balls with light trails.
    for (const b of balls) {
      const fire = pad.fire > 0;
      ctx.globalCompositeOperation = "lighter";
      b.trail.forEach((t, i) => { const a = (i + 1) / b.trail.length; ctx.fillStyle = fire ? `rgba(255,120,40,${a * .35})` : `rgba(140,200,255,${a * .25})`; ctx.beginPath(); ctx.arc(t[0], t[1], BR * a, 0, TAU); ctx.fill(); });
      const gl = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, BR * 3.2); gl.addColorStop(0, fire ? "rgba(255,150,60,.5)" : "rgba(160,210,255,.45)"); gl.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gl; ctx.fillRect(b.x - BR * 3.2, b.y - BR * 3.2, BR * 6.4, BR * 6.4);
      ctx.globalCompositeOperation = "source-over";
      const bg2 = ctx.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, BR); bg2.addColorStop(0, "#fff"); bg2.addColorStop(1, fire ? "#ff7a2a" : "#8fc8ff");
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.arc(b.x, b.y, BR, 0, TAU); ctx.fill();
      if (b.stuck && state === "play") { ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.setLineDash([4, 5]); ctx.beginPath(); const a = clamp(b.off / (pad.w / 2), -1, 1) * .9; ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + Math.sin(a) * 80, b.y - Math.cos(a) * 80); ctx.stroke(); ctx.setLineDash([]); }
    }
    // Particles.
    for (const p of parts) {
      ctx.globalAlpha = clamp(p.t / p.life, 0, 1);
      if (p.ring) { ctx.strokeStyle = "#ffb070"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.stroke(); }
      else { ctx.fillStyle = p.c; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    for (const t of texts) { ctx.globalAlpha = clamp(t.t * 2, 0, 1); ctx.font = t.big ? "800 18px system-ui,sans-serif" : "800 13px system-ui,sans-serif"; ctx.fillStyle = t.big ? "#ffe27a" : "#fff"; ctx.fillText(t.s, t.x, t.y); }
    ctx.globalAlpha = 1;
    // Top bar inside the playfield.
    ctx.fillStyle = "#fff"; ctx.font = "800 22px system-ui,sans-serif"; ctx.textAlign = "left"; ctx.fillText(score.toLocaleString(), 12, 34);
    ctx.textAlign = "center"; ctx.fillStyle = "#c9c3ff"; ctx.font = "700 15px system-ui,sans-serif"; ctx.fillText("Level " + level, FW / 2, 32);
    ctx.textAlign = "right"; ctx.fillStyle = "#ff6ad5"; ctx.font = "700 17px system-ui,sans-serif"; ctx.fillText("♥".repeat(Math.min(lives, 9)), FW - 12, 33);
    const active = [["wide", "Wide"], ["laser", "Laser"], ["sticky", "Catch"], ["fire", "Fire"], ["shrink", "Tiny"]].filter(([k]) => pad[k] > 0);
    ctx.font = "700 11px system-ui,sans-serif"; ctx.textAlign = "left";
    active.forEach(([k, n], i) => { const x = 12 + i * 62, y = FH - 22; ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(x, y, 56, 12); ctx.fillStyle = POWERS[k].c; ctx.fillRect(x, y, 56 * Math.min(1, pad[k] / 12), 12); ctx.fillStyle = "#0b0b14"; ctx.fillText(n, x + 4, y + 10); });
    if (bannerT > 0 && state === "play") {
      ctx.globalAlpha = clamp(bannerT, 0, 1); ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "900 46px system-ui,sans-serif";
      ctx.fillText("Level " + level, FW / 2, FH * .58); ctx.font = "600 16px system-ui,sans-serif"; ctx.fillStyle = "#c9c3ff";
      ctx.fillText(touchy ? "Tap to launch" : "Click or press Space to launch", FW / 2, FH * .58 + 30); ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (OX > 2) { ctx.strokeStyle = "rgba(160,150,255,.2)"; ctx.strokeRect(OX + .5, OY + .5, FW * S - 1, FH * S - 1); }
  }

  // ---------- screens ----------
  function screen(title, text, btn) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = save.best ? "Best: " + save.best.toLocaleString() + " points · level " + Math.max(1, save.bestLevel) : "";
    $("panel").hidden = false; $("pause").hidden = true; $("go").focus({ preventScroll: true });
  }
  function play() {
    if (state === "menu" || state === "over") reset();
    state = "play"; $("panel").hidden = true; $("pause").hidden = false; sound.wake(); last = performance.now();
  }
  function pause() { if (state === "play") { state = "pause"; screen("Paused", "Ready when you are.", "Keep playing"); } }
  function over() {
    if (state !== "play") return;
    state = "over";
    const rec = score > save.best; if (rec) save.best = score;
    save.bestLevel = Math.max(save.bestLevel, level); persist();
    screen("Game over", (rec ? "New best! " : "") + score.toLocaleString() + " points, reached level " + level + ".", "Play again");
  }

  // ---------- sound ----------
  const sound = (() => {
    let ac = null;
    const ok = () => ac && !save.muted;
    function wake() { if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } if (ac && ac.state === "suspended") ac.resume(); }
    function tone(f, d, type, v, to, delay = 0) {
      if (!ok()) return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
      o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d);
    }
    function noise(d, v) {
      if (!ok()) return;
      const b = ac.createBuffer(1, ac.sampleRate * d, ac.sampleRate), x = b.getChannelData(0);
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 2;
      const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = v; s.connect(g); g.connect(ac.destination); s.start();
    }
    return {
      wake,
      bounce(v) { tone(300, .06, "triangle", .1 * v); }, wall() { tone(220, .03, "square", .02); },
      brick(c) { tone(500 * Math.pow(1.06, Math.min(c, 14)), .07, "square", .05); },
      tough() { tone(260, .06, "square", .05); }, metal() { tone(1400, .05, "triangle", .05); },
      boom() { noise(.4, .3); }, laser() { tone(900, .05, "sawtooth", .02, 500); },
      power() { tone(660, .08, "triangle", .1); tone(990, .12, "triangle", .1, 0, .07); }, bad() { tone(300, .25, "sawtooth", .06, 120); },
      lose() { tone(330, .4, "triangle", .14, 90); },
      win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, .2, "triangle", .1, 0, i * .1)); }
    };
  })();
  function mute() { save.muted = !save.muted; persist(); $("mute").textContent = save.muted ? "Sound off" : "Sound on"; }

  // ---------- input ----------
  const keys = {};
  let aimX = FW / 2, touchy = matchMedia("(pointer:coarse)").matches;
  const toField = e => { const b = cv.getBoundingClientRect(); return (e.clientX - b.left - OX) / S; };
  cv.addEventListener("pointermove", e => { if (state === "play") aimX = toField(e); });
  cv.addEventListener("pointerdown", e => {
    if (state !== "play") return;
    touchy = e.pointerType !== "mouse";
    aimX = toField(e);
    // On touch, lifting the finger launches, so you can line up the shot first.
    if (!touchy) launchAll();
  });
  cv.addEventListener("pointerup", e => { if (state === "play" && e.pointerType !== "mouse") launchAll(); });
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD"].includes(e.code)) { keys[e.code] = true; e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === "Space" || e.code === "ArrowUp") { e.preventDefault(); if (state === "play") launchAll(); else if (document.activeElement !== $("go")) play(); }
    else if (e.code === "KeyP" || e.code === "Escape") { if (state === "play") pause(); else if (state === "pause") play(); }
    else if (e.code === "KeyM") mute();
  });
  addEventListener("keyup", e => { keys[e.code] = false; });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; pause(); });
  addEventListener("resize", resize);
  $("go").addEventListener("click", play);
  $("pause").addEventListener("click", pause);
  $("mute").addEventListener("click", mute);
  $("mute").textContent = save.muted ? "Sound off" : "Sound on";

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.033, (now - last) / 1000); last = now;
    if (state === "play") step(dt);
    draw(state === "play" ? dt : dt * .3);
    requestAnimationFrame(frame);
  }
  resize(); reset();
  screen("Brick Blitz", "Bounce the ball off your paddle to smash every brick. Where it hits the paddle sets its angle. Catch the falling capsules for power-ups.", "Start");
  requestAnimationFrame(frame);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__brick = { step, reset, play, launchAll, power, setAim: x => aimX = x, get s() { return { state, bricks, balls, pad, score, lives, level, caps }; } };
})();
