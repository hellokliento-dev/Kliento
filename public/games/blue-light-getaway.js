// Blue Light Getaway: an original Kliento game. No libraries, no external assets.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d"), stage = $("stage");
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- cars and saved progress ----------
  const CARS = [
    { name: "Rustbucket", cost: 0, color: "#e8a13c", top: 430, turn: 3.2, grip: 5.0, armor: 1 },
    { name: "Corner Cat", cost: 150, color: "#4fd1a5", top: 445, turn: 3.8, grip: 6.5, armor: 1 },
    { name: "Brickhouse", cost: 400, color: "#d9656b", top: 430, turn: 3.1, grip: 5.5, armor: 1.8 },
    { name: "Night Comet", cost: 900, color: "#b58cff", top: 510, turn: 3.6, grip: 6.0, armor: 1.3 }
  ];
  const KEY = "kliento.getaway.v1";
  const save = { best: 0, cash: 0, owned: [0], car: 0, mute: false };
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    if (Number.isFinite(s.best)) save.best = Math.max(0, s.best);
    if (Number.isFinite(s.cash)) save.cash = Math.max(0, s.cash);
    if (Array.isArray(s.owned)) save.owned = [...new Set([0, ...s.owned.filter(i => CARS[i])])];
    if (save.owned.includes(s.car)) save.car = s.car;
    save.mute = !!s.mute;
  } catch (e) { /* storage blocked or damaged: start fresh */ }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* play on without saving */ } };

  // ---------- city: an endless grid, generated from block coordinates ----------
  const P = 440, HALF = 80, R = 17;
  const hash = (x, y, n) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(n + 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // Roadworks close just over half of some streets, so nobody can simply drive straight forever.
  function barrier(i, j, across) {
    if (Math.abs(i) < 2 && Math.abs(j) < 2 || hash(i, j, across ? 51 : 50) > .24) return null;
    const off = hash(i, j, across ? 53 : 52) < .5 ? -HALF : HALF - 94, mid = P / 2 - 8;
    return across ? { x: i * P + mid, y: j * P + off, w: 16, h: 94 } : { x: i * P + off, y: j * P + mid, w: 94, h: 16 };
  }
  const ROOFS = ["#3d4a63", "#5a4a5e", "#4b5b58", "#665548", "#3f5570", "#544f6b"];
  const blocks = new Map();
  function block(i, j) {
    const k = i + "," + j;
    let b = blocks.get(k);
    if (b) return b;
    if (blocks.size > 900) blocks.clear();
    const t = hash(i, j, 0), x = i * P + HALF, y = j * P + HALF;
    b = { x, y, type: t < .64 ? "build" : t < .84 ? "park" : "lot", rects: [], trees: [] };
    b.bars = [barrier(i, j, false), barrier(i + 1, j, false), barrier(i, j, true), barrier(i, j + 1, true)].filter(Boolean);
    if (b.type === "build") {
      const add = (rx, ry, w, h, n) => b.rects.push({
        x: x + rx, y: y + ry, w, h, lift: .07 + hash(i, j, n) * .15,
        color: ROOFS[Math.floor(hash(i, j, n + 9) * ROOFS.length)]
      });
      const s = hash(i, j, 1);
      if (s < .4) add(22, 22, 236, 236, 2);
      else if (s < .6) { add(22, 22, 82, 236, 2); add(176, 22, 82, 236, 3); }
      else if (s < .8) { add(22, 22, 236, 82, 2); add(22, 176, 236, 82, 3); }
      else { add(22, 22, 82, 82, 2); add(176, 22, 82, 82, 3); add(22, 176, 82, 82, 4); add(176, 176, 82, 82, 5); }
    } else if (b.type === "park") {
      for (let n = 0; n < 5; n++) b.trees.push({
        x: x + 45 + hash(i, j, 20 + n) * 190, y: y + 45 + hash(i, j, 30 + n) * 190, r: 11, crown: 22 + hash(i, j, 40 + n) * 12
      });
    }
    b.solid = b.rects.concat(b.bars);
    blocks.set(k, b);
    return b;
  }
  const blockAt = (x, y) => block(Math.floor(x / P), Math.floor(y / P));
  function solidAt(x, y, pad) {
    const b = blockAt(x, y);
    for (const r of b.solid) if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) return true;
    for (const t of b.trees) if (Math.hypot(x - t.x, y - t.y) < t.r + pad) return true;
    return false;
  }
  function clearLine(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 30);
    if (d > 700) return false;
    for (let i = 1; i < n; i++) if (solidAt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 14)) return false;
    return true;
  }

  // ---------- state ----------
  let state = "menu", player, cops, pickups, parts, skids, popups;
  let time, score, runCash, wrecks, bust, boost, shake, spawnT, level, cam = { x: 0, y: 0 };
  let W = 0, H = 0, Z = 1, dpr = 1;
  const keys = { left: false, right: false, brake: false, boost: false };
  const touch = { left: false, right: false, brake: false, boost: false };

  const mkCar = (x, y, a, o) => Object.assign({ x, y, a, vx: 0, vy: 0, hp: 100, mass: 1, steer: 0 }, o);

  function reset() {
    const c = CARS[save.car];
    player = mkCar(0, 0, -Math.PI / 2, { color: c.color, top: c.top, turn: c.turn, grip: c.grip, armor: c.armor, accel: 1.5, mass: 1.2 });
    player.vy = -200;
    cops = []; pickups = []; parts = []; skids = []; popups = [];
    time = score = runCash = wrecks = bust = shake = 0;
    boost = 100; spawnT = 2; level = 1;
    cam.x = cam.y = 0;
  }

  function spawnCop() {
    const far = Math.hypot(W, H) / 2 / Z + 60;
    const heading = Math.atan2(player.vy, player.vx);
    let best = null, bestScore = -1e9;
    for (let n = 0; n < 14; n++) {
      const a = heading + rand(-2.4, 2.4), d = far + rand(0, 420);
      let x = player.x + Math.cos(a) * d, y = player.y + Math.sin(a) * d;
      if (n % 2) x = Math.round(x / P) * P; else y = Math.round(y / P) * P;
      const real = Math.hypot(x - player.x, y - player.y);
      if (real < far || solidAt(x, y, R + 6) || cops.some(c => Math.hypot(c.x - x, c.y - y) < 70)) continue;
      const s = -real + rand(0, 200);
      if (s > bestScore) { bestScore = s; best = { x, y }; }
    }
    if (!best) return;
    const roll = Math.random();
    const kind = level >= 4 && roll < .25 ? "van" : level >= 3 && roll < .6 ? "fast" : "cruiser";
    const spec = {
      cruiser: { top: 395 + level * 8, turn: 2.7, grip: 4.6, accel: 1.3, hp: 55, mass: 1, color: "#e9ebef" },
      fast: { top: 455 + level * 6, turn: 2.9, grip: 4.4, accel: 1.5, hp: 45, mass: .9, color: "#2b3140" },
      van: { top: 390 + level * 5, turn: 2.2, grip: 5, accel: 1.1, hp: 130, mass: 2.2, color: "#3b5bb8" }
    }[kind];
    cops.push(mkCar(best.x, best.y, Math.atan2(player.y - best.y, player.x - best.x),
      Object.assign({ kind, cop: true, stuck: 0, rev: 0, think: 0, tx: player.x, ty: player.y, lead: rand(.1, .6), dead: 0 }, spec)));
  }

  function spawnPickup() {
    const a = rand(0, TAU), d = rand(350, 1100);
    let x = player.x + Math.cos(a) * d, y = player.y + Math.sin(a) * d;
    if (Math.random() < .5) x = Math.round(x / P) * P + rand(-45, 45); else y = Math.round(y / P) * P + rand(-45, 45);
    if (solidAt(x, y, 30)) return;
    const roll = Math.random();
    pickups.push({ x, y, kind: roll < .74 ? "cash" : roll < .88 ? "fix" : "fuel", t: rand(0, 6) });
  }

  // ---------- physics ----------
  function drive(c, steer, target, k, dt) {
    const cs = Math.cos(c.a), sn = Math.sin(c.a);
    let f = c.vx * cs + c.vy * sn, l = -c.vx * sn + c.vy * cs;
    // A little steering even when slow, so nobody stays pinned nose-first to a wall.
    const bite = clamp(Math.abs(f) / 170, .35, 1) * (f < -20 ? -1 : 1);
    c.steer += (steer - c.steer) * Math.min(1, dt * 12);
    c.a += c.steer * c.turn * bite * dt;
    f += (target - f) * k * dt;
    l *= Math.exp(-c.grip * dt);
    const c2 = Math.cos(c.a), s2 = Math.sin(c.a), keep = .25;
    // Most of the old direction is kept through a turn, which gives the slide.
    const ox = f * cs - l * sn, oy = f * sn + l * cs;
    const g = 1 - Math.exp(-c.grip * dt);
    const of = ox * c2 + oy * s2, ol = -ox * s2 + oy * c2;
    const nl = ol * (1 - g * keep);
    c.vx = of * c2 - nl * s2; c.vy = of * s2 + nl * c2;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.slide = Math.abs(ol); c.fwd = of;
  }

  function bounce(c, nx, ny, depth) {
    c.x += nx * depth; c.y += ny * depth;
    const vn = c.vx * nx + c.vy * ny;
    if (vn >= 0) return;
    c.vx -= vn * 1.35 * nx; c.vy -= vn * 1.35 * ny;
    // Nudge the nose along the wall on glancing hits.
    const fx = Math.cos(c.a), fy = Math.sin(c.a), along = fx * -ny + fy * nx;
    if (Math.abs(along) > .3 && fx * nx + fy * ny < 0)
      c.a += angDiff(Math.atan2(nx * Math.sign(along), -ny * Math.sign(along)), c.a) * .12;
    const hit = -vn;
    if (c === player) { if (hit > 120) hurt((hit - 120) * .05, hit); }
    else if (hit > 190) hurtCop(c, (hit - 190) * .14);
    if (hit > 130) sparks(c.x - nx * R, c.y - ny * R, 5);
  }

  function walls(c) {
    const b = blockAt(c.x, c.y);
    for (const r of b.solid) {
      const px = clamp(c.x, r.x, r.x + r.w), py = clamp(c.y, r.y, r.y + r.h);
      const dx = c.x - px, dy = c.y - py, d = Math.hypot(dx, dy);
      if (d >= R) continue;
      if (d > .001) bounce(c, dx / d, dy / d, R - d);
      else {
        const e = [[c.x - r.x, -1, 0], [r.x + r.w - c.x, 1, 0], [c.y - r.y, 0, -1], [r.y + r.h - c.y, 0, 1]].sort((p, q) => p[0] - q[0])[0];
        bounce(c, e[1], e[2], e[0] + R);
      }
    }
    for (const t of b.trees) {
      const dx = c.x - t.x, dy = c.y - t.y, d = Math.hypot(dx, dy) || .01;
      if (d < t.r + R) bounce(c, dx / d, dy / d, t.r + R - d);
    }
  }

  function carHit(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01;
    if (d >= R * 2) return;
    const nx = dx / d, ny = dy / d, ma = a.mass, mb = b.dead ? b.mass * 3 : b.mass, over = R * 2 - d;
    a.x -= nx * over * mb / (ma + mb); a.y -= ny * over * mb / (ma + mb);
    b.x += nx * over * ma / (ma + mb); b.y += ny * over * ma / (ma + mb);
    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (rel <= 0) return;
    const j = 1.4 * rel / (1 / ma + 1 / mb);
    a.vx -= j * nx / ma; a.vy -= j * ny / ma;
    b.vx += j * nx / mb; b.vy += j * ny / mb;
    if (rel < 50) return;
    sparks(a.x + nx * R, a.y + ny * R, 6);
    if (a === player) {
      hurt((rel - 50) * .05, rel);
      if (!b.dead) hurtCop(b, (rel - 50) * .2);
    } else {
      if (!a.dead) hurtCop(a, (rel - 50) * .2);
      if (!b.dead) hurtCop(b, (rel - 50) * .2);
    }
  }

  function hurt(n, force) {
    player.hp -= n / player.armor;
    if (!calm) shake = Math.min(14, shake + force * .025);
    sound.crash(force);
  }
  function hurtCop(c, n) {
    c.hp -= n;
    if (c.hp > 0 || c.dead) return;
    c.dead = 5; wrecks++;
    const near = Math.hypot(c.x - player.x, c.y - player.y) < 900;
    score += 100;
    if (near) { popups.push({ x: c.x, y: c.y, t: 1.2, s: "+100 wreck" }); sound.crash(420); }
    for (let i = 0; i < 18; i++) parts.push({ x: c.x, y: c.y, vx: rand(-160, 160), vy: rand(-160, 160), t: rand(.4, .9), life: .9, r: rand(5, 13), c: i % 3 ? "#ff9a3c" : "#ffd76b" });
  }
  function sparks(x, y, n) {
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: rand(-220, 220), vy: rand(-220, 220), t: rand(.15, .4), life: .4, r: rand(1.5, 3), c: "#ffe2a0" });
  }

  // ---------- police driving ----------
  function copThink(c, dt) {
    if (c.rev > 0) { c.rev -= dt; drive(c, c.revDir, -170, 3, dt); return; }
    c.think -= dt;
    if (c.think <= 0) {
      c.think = .15;
      const px = player.x + player.vx * c.lead, py = player.y + player.vy * c.lead;
      if (clearLine(c.x, c.y, player.x, player.y)) {
        const ok = !solidAt(px, py, 14);
        c.tx = ok ? px : player.x; c.ty = ok ? py : player.y;
      } else {
        // Out of sight: route by the street corners around this car.
        let best = 1e9;
        const i = Math.floor(c.x / P), j = Math.floor(c.y / P);
        for (let m = 0; m < 4; m++) {
          const wx = (i + (m & 1)) * P, wy = (j + (m >> 1)) * P, d = Math.hypot(wx - c.x, wy - c.y);
          if (d < 65) continue;
          const cost = d + Math.abs(wx - player.x) + Math.abs(wy - player.y) + (clearLine(c.x, c.y, wx, wy) ? 0 : 500);
          if (cost < best) { best = cost; c.tx = wx; c.ty = wy; }
        }
      }
    }
    let diff = angDiff(Math.atan2(c.ty - c.y, c.tx - c.x), c.a);
    const look = 45 + Math.hypot(c.vx, c.vy) * .22;
    const feel = o => solidAt(c.x + Math.cos(c.a + o) * look, c.y + Math.sin(c.a + o) * look, 12);
    if (feel(0)) {
      const l = feel(-.6), r = feel(.6);
      if (l !== r) diff = l ? 1 : -1;
    }
    const sharp = Math.abs(diff) > 1;
    drive(c, clamp(diff * 2.5, -1, 1), sharp ? c.top * .55 : c.top, sharp ? 2.2 : c.accel, dt);
    c.stuck = Math.hypot(c.vx, c.vy) < 45 && Math.hypot(c.x - player.x, c.y - player.y) > 55 ? c.stuck + dt : 0;
    if (c.stuck > .7) { c.stuck = 0; c.rev = .7; c.revDir = diff > 0 ? -1 : 1; }
  }

  // ---------- one simulation step ----------
  function step(dt) {
    time += dt;
    score += dt * 10;
    level = 1 + (time > 20) + (time > 45) + (time > 80) + (time > 125);
    const left = keys.left || touch.left, right = keys.right || touch.right;
    const brake = keys.brake || touch.brake;
    const boosting = (keys.boost || touch.boost) && boost > 0 && !brake && !player.dry;
    boost = clamp(boost + (boosting ? -42 : 11) * dt, 0, 100);
    if (boost <= 0) player.dry = true; else if (boost > 20) player.dry = false;
    player.boosting = boosting;
    const onGrass = blockAt(player.x, player.y).type === "park" && inBlock(player);
    const top = player.top * (boosting ? 1.42 : 1) * (onGrass ? .82 : 1);
    drive(player, (right ? 1 : 0) - (left ? 1 : 0), brake ? -170 : top, brake ? 2.8 : boosting ? 2.4 : player.accel, dt);
    if (boosting) parts.push({ x: player.x - Math.cos(player.a) * 22, y: player.y - Math.sin(player.a) * 22, vx: -player.vx * .1 + rand(-30, 30), vy: -player.vy * .1 + rand(-30, 30), t: .25, life: .25, r: rand(3, 6), c: "#7cc4ff" });

    for (const c of cops) {
      if (c.dead) {
        c.dead -= dt;
        c.vx *= Math.exp(-3 * dt); c.vy *= Math.exp(-3 * dt); c.x += c.vx * dt; c.y += c.vy * dt;
        if (Math.random() < dt * 14) parts.push({ x: c.x, y: c.y, vx: rand(-15, 15), vy: rand(-45, -15), t: 1, life: 1, r: rand(6, 12), c: "#59606d" });
      } else copThink(c, dt);
    }
    for (let i = 0; i < cops.length; i++) {
      carHit(player, cops[i]);
      for (let j = i + 1; j < cops.length; j++) carHit(cops[i], cops[j]);
    }
    walls(player);
    for (const c of cops) walls(c);
    cops = cops.filter(c => !(c.dead < 0) && Math.hypot(c.x - player.x, c.y - player.y) < 1700);

    spawnT -= dt;
    if (spawnT <= 0) {
      if (cops.filter(c => !c.dead).length < [0, 3, 5, 7, 9, 11][level]) spawnCop();
      spawnT = [0, 2.2, 1.6, 1.2, .9, .7][level];
    }

    for (const p of pickups) {
      p.t += dt;
      const d = Math.hypot(p.x - player.x, p.y - player.y);
      if (d > 1400) p.gone = true;
      else if (d < 42) {
        p.gone = true; sound.coin();
        let s;
        if (p.kind === "cash") { runCash += 10; save.cash += 10; score += 25; persist(); s = "+$10"; }
        else if (p.kind === "fix") { player.hp = Math.min(100, player.hp + 30); s = "Repaired"; }
        else { boost = 100; player.dry = false; s = "Boost full"; }
        popups.push({ x: p.x, y: p.y, t: 1, s });
      }
    }
    pickups = pickups.filter(p => !p.gone);
    if (pickups.length < 12) spawnPickup();

    if (player.slide > 70) for (const s of [-8, 8]) skids.push({ x: player.x - Math.cos(player.a) * 14 - Math.sin(player.a) * s, y: player.y - Math.sin(player.a) * 14 + Math.cos(player.a) * s, a: Math.atan2(player.vy, player.vx) });
    if (skids.length > 700) skids.splice(0, skids.length - 700);
    for (const p of parts) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    parts = parts.filter(p => p.t > 0);
    if (parts.length > 400) parts.splice(0, parts.length - 400);
    for (const p of popups) { p.t -= dt; p.y -= 35 * dt; }
    popups = popups.filter(p => p.t > 0);

    const boxed = Math.hypot(player.vx, player.vy) < 60 && cops.some(c => !c.dead && Math.hypot(c.x - player.x, c.y - player.y) < 75);
    bust = clamp(bust + (boxed ? dt / 1.6 : -dt * .9), 0, 1);
    shake *= Math.exp(-7 * dt);
    cam.x += (player.x + player.vx * .22 - cam.x) * Math.min(1, dt * 5);
    cam.y += (player.y + player.vy * .22 - cam.y) * Math.min(1, dt * 5);
    if (player.hp <= 0) end("wrecked"); else if (bust >= 1) end("busted");
  }
  const inBlock = c => { const b = blockAt(c.x, c.y); return c.x > b.x && c.x < b.x + 280 && c.y > b.y && c.y < b.y + 280; };

  // ---------- drawing ----------
  function resize() {
    const r = stage.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    Z = clamp(Math.min(W, H) / 760, .56, 1.25);
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${(n >> 16) * k | 0},${(n >> 8 & 255) * k | 0},${(n & 255) * k | 0})`;
  }
  function drawCar(c) {
    ctx.save();
    ctx.translate(c.x, c.y); ctx.rotate(c.a);
    const L = c.kind === "van" ? 25 : 22, w = c.kind === "van" ? 13 : 11;
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.roundRect(-L + 3, -w + 4, L * 2, w * 2, 6); ctx.fill();
    ctx.fillStyle = "#0b0d11";
    for (const x of [-L + 7, L - 14]) for (const y of [-w - 2, w - 2]) ctx.fillRect(x, y, 8, 4);
    const col = c.dead ? "#3a3d44" : c.color;
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-L, -w, L * 2, w * 2, 6); ctx.fill();
    if (c.kind === "cruiser" && !c.dead) { ctx.fillStyle = "#222837"; ctx.fillRect(L - 14, -w, 10, w * 2); ctx.fillRect(-L + 2, -w, 8, w * 2); }
    ctx.fillStyle = "#121722"; ctx.beginPath(); ctx.roundRect(-L * .55, -w + 2.5, L * 1.05, w * 2 - 5, 4); ctx.fill();
    ctx.fillStyle = shade(c.dead ? "#3a3d44" : c.color, .85); ctx.beginPath(); ctx.roundRect(-L * .32, -w + 3, L * .52, w * 2 - 6, 3); ctx.fill();
    if (!c.dead) {
      ctx.fillStyle = "#fff3c4"; ctx.fillRect(L - 3, -w + 2, 3, 5); ctx.fillRect(L - 3, w - 7, 3, 5);
      ctx.fillStyle = "#ff4b4b"; ctx.fillRect(-L, -w + 2, 2.5, 5); ctx.fillRect(-L, w - 7, 2.5, 5);
    }
    if (c.cop && !c.dead) {
      const on = Math.floor(time * (calm ? 2 : 6) + c.lead * 10) % 2;
      ctx.fillStyle = on ? "#ff3b4e" : "#5b1c26"; ctx.fillRect(-3, -8, 6, 7);
      ctx.fillStyle = on ? "#1d2f6b" : "#4d83ff"; ctx.fillRect(-3, 1, 6, 7);
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .13;
      ctx.fillStyle = on ? "#ff3b4e" : "#4d83ff"; ctx.beginPath(); ctx.arc(0, on ? -5 : 5, 52, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function beam(c) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a);
    const g = ctx.createRadialGradient(20, 0, 5, 20, 0, 210);
    g.addColorStop(0, "rgba(255,240,190,.26)"); g.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(18, -8); ctx.lineTo(215, -75); ctx.lineTo(215, 75); ctx.lineTo(18, 8); ctx.fill(); ctx.restore();
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#23272f"; ctx.fillRect(0, 0, W, H);
    const sx = shake ? rand(-shake, shake) : 0, sy = shake ? rand(-shake, shake) : 0;
    ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(Z, Z); ctx.translate(-cam.x, -cam.y);
    const hw = W / 2 / Z + 30, hh = H / 2 / Z + 30;
    const x0 = cam.x - hw, x1 = cam.x + hw, y0 = cam.y - hh, y1 = cam.y + hh;
    const i0 = Math.floor(x0 / P), i1 = Math.floor(x1 / P), j0 = Math.floor(y0 / P), j1 = Math.floor(y1 / P);

    // lane lines
    ctx.strokeStyle = "#c9a94e"; ctx.globalAlpha = .55; ctx.lineWidth = 3; ctx.setLineDash([22, 22]);
    ctx.beginPath();
    for (let i = i0; i <= i1 + 1; i++) for (let j = j0; j <= j1; j++) { ctx.moveTo(i * P, j * P + HALF + 22); ctx.lineTo(i * P, (j + 1) * P - HALF - 18); }
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0; i <= i1; i++) { ctx.moveTo(i * P + HALF + 22, j * P); ctx.lineTo((i + 1) * P - HALF - 18, j * P); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    // crossings
    ctx.fillStyle = "rgba(220,225,235,.2)";
    for (let i = i0; i <= i1 + 1; i++) for (let j = j0; j <= j1 + 1; j++) for (let n = -3; n <= 3; n++) {
      ctx.fillRect(i * P + n * 21 - 5, j * P - HALF - 14, 10, 14); ctx.fillRect(i * P + n * 21 - 5, j * P + HALF, 10, 14);
      ctx.fillRect(i * P - HALF - 14, j * P + n * 21 - 5, 14, 10); ctx.fillRect(i * P + HALF, j * P + n * 21 - 5, 14, 10);
    }
    const seen = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = block(i, j); seen.push(b);
      ctx.fillStyle = "#3b414d"; ctx.beginPath(); ctx.roundRect(b.x, b.y, 280, 280, 16); ctx.fill();
      ctx.fillStyle = b.type === "park" ? "#24442f" : b.type === "lot" ? "#2a2f38" : "#30353f";
      ctx.beginPath(); ctx.roundRect(b.x + 12, b.y + 12, 256, 256, 8); ctx.fill();
      if (b.type === "lot") {
        ctx.fillStyle = "rgba(230,235,245,.28)";
        for (let n = 0; n < 7; n++) { ctx.fillRect(b.x + 32 + n * 35, b.y + 24, 3, 58); ctx.fillRect(b.x + 32 + n * 35, b.y + 198, 3, 58); }
      } else if (b.type === "park") {
        ctx.strokeStyle = "#57604e"; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(b.x + 12, b.y + 12); ctx.lineTo(b.x + 268, b.y + 268); ctx.stroke();
      }
    }
    ctx.fillStyle = "rgba(8,9,12,.4)";
    for (const s of skids) {
      if (s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.fillRect(-4, -2, 8, 4); ctx.restore();
    }
    for (const p of pickups) {
      const r = 15 + Math.sin(p.t * 4) * 1.5;
      const col = p.kind === "cash" ? "#58d68d" : p.kind === "fix" ? "#ff7b7b" : "#7cc4ff";
      ctx.globalAlpha = .2; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, r + 11, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = "#0e1014"; ctx.font = "800 18px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(p.kind === "cash" ? "$" : p.kind === "fix" ? "+" : "B", p.x, p.y + 1);
    }
    for (const b of seen) for (const r of b.bars) {
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(r.x + 4, r.y + 5, r.w, r.h);
      const long = Math.max(r.w, r.h), n = 6, q = long / n;
      for (let m = 0; m < n; m++) {
        ctx.fillStyle = m % 2 ? "#f4f1ea" : "#f08a32";
        if (r.w > r.h) ctx.fillRect(r.x + m * q, r.y, q + .5, r.h); else ctx.fillRect(r.x, r.y + m * q, r.w, q + .5);
      }
    }
    beam(player);
    for (const c of cops) if (!c.dead) beam(c);
    for (const c of cops) drawCar(c);
    drawCar(player);
    for (const p of parts) {
      ctx.globalAlpha = clamp(p.t / p.life, 0, 1) * .85; ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Buildings lean away from the camera centre, farthest first.
    const tall = [];
    for (const b of seen) {
      for (const r of b.rects) tall.push({ r, d: Math.hypot(r.x + r.w / 2 - cam.x, r.y + r.h / 2 - cam.y) });
      for (const t of b.trees) {
        const k = 1.06, tx = cam.x + (t.x - cam.x) * k, ty = cam.y + (t.y - cam.y) * k;
        ctx.fillStyle = "#1c3524"; ctx.beginPath(); ctx.arc(t.x, t.y, t.crown, 0, TAU); ctx.fill();
        ctx.globalAlpha = .9; ctx.fillStyle = "#3c7a4c"; ctx.beginPath(); ctx.arc(tx, ty, t.crown * .9, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    tall.sort((a, b) => b.d - a.d);
    for (const { r } of tall) {
      const k = 1 + r.lift, ax = r.x, ay = r.y, bx = r.x + r.w, by = r.y + r.h;
      const X = v => cam.x + (v - cam.x) * k, Y = v => cam.y + (v - cam.y) * k;
      const quad = (p, q, u, v, s) => { ctx.fillStyle = shade(r.color, s); ctx.beginPath(); ctx.moveTo(p, q); ctx.lineTo(u, v); ctx.lineTo(X(u), Y(v)); ctx.lineTo(X(p), Y(q)); ctx.fill(); };
      if (ay > cam.y) quad(ax, ay, bx, ay, .55);
      if (by < cam.y) quad(ax, by, bx, by, .7);
      if (ax > cam.x) quad(ax, ay, ax, by, .48);
      if (bx < cam.x) quad(bx, ay, bx, by, .62);
      const rx = X(ax), ry = Y(ay), rw = X(bx) - rx, rh = Y(by) - ry;
      ctx.fillStyle = r.color; ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = shade(r.color, 1.25); ctx.lineWidth = 3; ctx.strokeRect(rx + 7, ry + 7, rw - 14, rh - 14);
      ctx.fillStyle = shade(r.color, .75); ctx.fillRect(rx + rw * .2, ry + rh * .22, 26, 20); ctx.fillRect(rx + rw * .62, ry + rh * .6, 18, 18);
    }
    ctx.font = "800 18px system-ui,sans-serif"; ctx.textAlign = "center";
    for (const p of popups) { ctx.globalAlpha = clamp(p.t * 2, 0, 1); ctx.fillStyle = "#fff"; ctx.fillText(p.s, p.x, p.y - 28); }
    ctx.globalAlpha = 1;

    // Edge markers for police you can't see yet.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state === "play") for (const c of cops) {
      if (c.dead) continue;
      const px = (c.x - cam.x) * Z, py = (c.y - cam.y) * Z;
      const m = Math.max(Math.abs(px) / (W / 2 - 18), Math.abs(py) / (H / 2 - 18));
      if (m <= 1.05 || m > 3) continue;
      ctx.fillStyle = Math.floor(time * (calm ? 2 : 6)) % 2 ? "#ff3b4e" : "#4d83ff";
      ctx.beginPath(); ctx.arc(W / 2 + px / m, H / 2 + py / m, 7, 0, TAU); ctx.fill();
    }
  }

  // ---------- sound (made in the browser, starts on first click) ----------
  const sound = (() => {
    let ac, master, eng, engG, sir, sirG, noise, last = 0;
    return {
      start() {
        if (ac) { ac.resume(); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC(); master = ac.createGain(); master.gain.value = save.mute ? 0 : .5; master.connect(ac.destination);
        const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420; lp.connect(master);
        engG = ac.createGain(); engG.gain.value = 0; engG.connect(lp);
        eng = ac.createOscillator(); eng.type = "sawtooth"; eng.connect(engG); eng.start();
        sirG = ac.createGain(); sirG.gain.value = 0; sirG.connect(master);
        sir = ac.createOscillator(); sir.type = "triangle"; sir.connect(sirG); sir.start();
        noise = ac.createBuffer(1, ac.sampleRate * .3, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
      },
      tick() {
        if (!ac) return;
        const on = state === "play", t = ac.currentTime;
        engG.gain.setTargetAtTime(on ? .16 : 0, t, .08);
        let near = 1e9;
        if (on) {
          eng.frequency.setTargetAtTime(45 + Math.hypot(player.vx, player.vy) * .2, t, .06);
          for (const c of cops) if (!c.dead) near = Math.min(near, Math.hypot(c.x - player.x, c.y - player.y));
          sir.frequency.setTargetAtTime(720 + Math.sin(time * 5) * 230, t, .03);
        }
        sirG.gain.setTargetAtTime(on ? clamp(1 - near / 900, 0, 1) * .055 : 0, t, .1);
      },
      crash(force) {
        if (!ac || ac.currentTime - last < .07) return;
        last = ac.currentTime;
        const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = noise; s.playbackRate.value = rand(.5, .9);
        g.gain.value = clamp(force / 600, .1, .7); s.connect(g); g.connect(master); s.start();
      },
      coin() {
        if (!ac) return;
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = "square";
        o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1320, t + .06);
        g.gain.setValueAtTime(.07, t); g.gain.exponentialRampToValueAtTime(.001, t + .2);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + .21);
      },
      mute(m) { if (master) master.gain.value = m ? 0 : .5; }
    };
  })();

  // ---------- screens ----------
  const fmt = n => Math.floor(n).toLocaleString("en-US");
  function hud() {
    $("score").textContent = fmt(score);
    $("cash").textContent = "$" + fmt(save.cash);
    $("stars").textContent = "★".repeat(level) + "☆".repeat(5 - level);
    $("stars").setAttribute("aria-label", "Wanted level " + level + " of 5");
    $("hp").style.width = clamp(player.hp, 0, 100) + "%";
    $("hp").style.background = player.hp < 30 ? "#ff5d5d" : "#58d68d";
    $("bo").style.width = boost + "%";
    $("bust").style.opacity = bust > .05 ? 1 : 0;
    $("bustbar").style.width = bust * 100 + "%";
  }
  function garage() {
    const g = $("garage"); g.textContent = "";
    CARS.forEach((c, i) => {
      const own = save.owned.includes(i), b = document.createElement("button");
      b.type = "button"; b.className = "carbtn" + (save.car === i ? " on" : "");
      b.disabled = !own && save.cash < c.cost;
      b.setAttribute("aria-pressed", String(save.car === i));
      const sw = document.createElement("i"); sw.style.background = c.color;
      const n = document.createElement("b"); n.textContent = c.name;
      const s = document.createElement("span"); s.textContent = save.car === i ? "Selected" : own ? "Owned" : "$" + c.cost;
      b.append(sw, n, s);
      b.onclick = () => {
        if (!own) { save.cash -= c.cost; save.owned.push(i); }
        save.car = i; persist(); reset(); hud(); garage(); g.children[i].focus();
      };
      g.append(b);
    });
  }
  function screen(title, text, btn, showCars) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = "Best " + fmt(save.best) + "  ·  Cash $" + fmt(save.cash);
    $("garage").hidden = $("how").hidden = !showCars;
    if (showCars) garage();
    $("panel").hidden = false; $("pause").hidden = true; stage.classList.remove("playing");
    $("go").focus({ preventScroll: true });
  }
  function release() { for (const o of [keys, touch]) for (const k in o) o[k] = false; document.querySelectorAll(".pad.down").forEach(p => p.classList.remove("down")); }
  function play() {
    sound.start();
    if (state !== "pause") reset();
    release(); state = "play"; $("panel").hidden = true; $("pause").hidden = false; stage.classList.add("playing");
    $("go").blur(); lastT = performance.now(); acc = 0;
  }
  function pause() { if (state !== "play") return; state = "pause"; release(); screen("Paused", "The cops are waiting too.", "Keep driving", false); }
  function end(how) {
    state = "over"; release();
    const s = Math.floor(score), rec = s > save.best;
    if (rec) save.best = s;
    persist(); hud();
    screen(how === "busted" ? "Busted!" : "Wrecked!",
      (rec ? "New best! " : "") + fmt(s) + " points. You lasted " + Math.floor(time) + "s, wrecked " + wrecks + " police car" + (wrecks === 1 ? "" : "s") + " and grabbed $" + runCash + ".", "Try again", true);
  }

  // ---------- input ----------
  const MAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowDown: "brake", KeyS: "brake", Space: "boost", ArrowUp: "boost", KeyW: "boost" };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "KeyM" && !e.repeat) return mute();
    if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) { if (state === "play") pause(); else if (state === "pause") play(); return; }
    if (state === "play" && MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); }
  });
  addEventListener("keyup", e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
  document.querySelectorAll(".pad").forEach(p => {
    const set = v => e => { e.preventDefault(); touch[p.dataset.k] = v && state === "play"; p.classList.toggle("down", v); };
    p.addEventListener("pointerdown", e => { p.setPointerCapture(e.pointerId); set(true)(e); });
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) p.addEventListener(n, set(false));
    p.addEventListener("contextmenu", e => e.preventDefault());
  });
  function mute() { save.mute = !save.mute; persist(); sound.mute(save.mute); label(); }
  const label = () => { $("mute").textContent = save.mute ? "Sound off" : "Sound on"; };
  $("mute").onclick = e => { mute(); e.currentTarget.blur(); };
  $("pause").onclick = pause;
  $("go").onclick = play;
  addEventListener("blur", pause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  new ResizeObserver(() => { resize(); if (player) draw(); }).observe(stage);

  // ---------- loop ----------
  const DT = 1 / 120;
  let lastT = performance.now(), acc = 0;
  function frame(now) {
    if (state === "play") {
      acc += clamp((now - lastT) / 1000, 0, .1);
      while (acc >= DT && state === "play") { step(DT); acc -= DT; }
      draw(); if (state === "play") hud();
    }
    lastT = now; sound.tick();
    requestAnimationFrame(frame);
  }

  resize(); reset(); label(); hud(); draw();
  screen("Blue Light Getaway", "Outrun the police for as long as you can. Stop moving and you're busted.", "Start driving", true);
  requestAnimationFrame(frame);

  // Local play-testing only.
  if (location.hostname === "localhost") window.__getaway = {
    step, draw, keys, reset, solidAt, play,
    get s() { return { state, time, score, level, wrecks, bust, boost, runCash, hp: player.hp, player, cops, parts: parts.length, pickups }; }
  };
})();
