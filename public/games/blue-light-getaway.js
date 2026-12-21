// Blue Light Getaway: an original Kliento game. No libraries, no external assets.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d"), stage = $("stage");
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- cars and saved progress ----------
  const CARS = [
    { name: "Rustbucket", cost: 0, color: "#e8a13c", kind: "sedan", top: 430, turn: 3.2, grip: 5.0, armor: 1 },
    { name: "Corner Cat", cost: 150, color: "#35c493", kind: "sports", top: 445, turn: 3.8, grip: 6.5, armor: 1 },
    { name: "Brickhouse", cost: 400, color: "#d9525a", kind: "pickup", top: 430, turn: 3.1, grip: 5.5, armor: 1.8 },
    { name: "Night Comet", cost: 900, color: "#9a6bff", kind: "sports", top: 510, turn: 3.6, grip: 6.0, armor: 1.3 }
  ];
  const STREET = [
    { kind: "sedan", top: 405, turn: 3.1, grip: 5, armor: .9, mass: 1, colors: ["#7d8ca3", "#a33f3f", "#3e6fa8", "#d8d4c8", "#4b7a5a"] },
    { kind: "taxi", top: 415, turn: 3.2, grip: 5, armor: .95, mass: 1, colors: ["#f2c230"] },
    { kind: "pickup", top: 390, turn: 2.8, grip: 4.8, armor: 1.4, mass: 1.5, colors: ["#8a5a3a", "#51627a", "#7a2f38"] },
    { kind: "van", top: 365, turn: 2.5, grip: 4.8, armor: 1.6, mass: 1.9, colors: ["#e3e5e8", "#6f8f9f"] },
    { kind: "sports", top: 480, turn: 3.6, grip: 6, armor: .8, mass: .95, colors: ["#ff5a36", "#22b8e0", "#f4f4f4"] }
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
  const ROOFS = ["#2f3b55", "#463a50", "#34453f", "#4d3f36", "#2d4560", "#3f3b5c", "#503338"];
  const NEON = ["#ff4fa3", "#3fe0ff", "#ffb13f", "#7dff8a"];
  const blocks = new Map();
  function block(i, j) {
    const k = i + "," + j;
    let b = blocks.get(k);
    if (b) return b;
    if (blocks.size > 900) blocks.clear();
    const t = hash(i, j, 0), x = i * P + HALF, y = j * P + HALF;
    b = { i, j, x, y, type: t < .62 ? "build" : t < .82 ? "park" : "lot", rects: [], trees: [] };
    b.bars = [barrier(i, j, false), barrier(i + 1, j, false), barrier(i, j, true), barrier(i, j + 1, true)].filter(Boolean);
    if (b.type === "build") {
      const add = (rx, ry, w, h, n) => b.rects.push({
        x: x + rx, y: y + ry, w, h, lift: .09 + hash(i, j, n) * .2, seed: Math.floor(hash(i, j, n + 60) * 1e6),
        color: ROOFS[Math.floor(hash(i, j, n + 9) * ROOFS.length)],
        neon: hash(i, j, n + 70) < .3 ? NEON[Math.floor(hash(i, j, n + 80) * NEON.length)] : null
      });
      const s = hash(i, j, 1);
      if (s < .4) add(22, 22, 236, 236, 2);
      else if (s < .6) { add(22, 22, 82, 236, 2); add(176, 22, 82, 236, 3); }
      else if (s < .8) { add(22, 22, 236, 82, 2); add(22, 176, 236, 82, 3); }
      else { add(22, 22, 82, 82, 2); add(176, 22, 82, 82, 3); add(22, 176, 82, 82, 4); add(176, 176, 82, 82, 5); }
    } else if (b.type === "park") {
      for (let n = 0; n < 6; n++) b.trees.push({
        x: x + 40 + hash(i, j, 20 + n) * 200, y: y + 40 + hash(i, j, 30 + n) * 200, r: 11, crown: 26 + hash(i, j, 40 + n) * 14, v: n % 3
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
  function clearLine(x0, y0, x1, y1, pad = 14) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / (pad < 10 ? 14 : 30));
    if (d > 700) return false;
    for (let i = 1; i < n; i++) if (solidAt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, pad)) return false;
    return true;
  }

  // ---------- state ----------
  // `me` is the person. `ride` is the car being driven, or null on foot. `player` is whichever the police chase.
  let state = "menu", me, ride, player, cops, cars, officers, folks, shots, pickups, parts, skids, scorch, popups;
  let time, score, runCash, wrecks, stolen, bust, boost, shake, spawnT, level, ending, flash;
  const cam = { x: 0, y: 0, z: 1 };
  let W = 0, H = 0, Z = 1, base = 1, dpr = 1;
  const keys = { left: false, right: false, up: false, brake: false, boost: false };
  const touch = { left: false, right: false, up: false, brake: false, boost: false, mx: 0, my: 0 };
  const held = k => keys[k] || touch[k];

  const mkCar = (x, y, a, o) => Object.assign({ x, y, a, vx: 0, vy: 0, hp: 100, mass: 1, steer: 0, frail: 1.4, armor: 1, accel: 1.5, dead: 0, id: Math.random() }, o);

  function reset() {
    const c = CARS[save.car];
    ride = mkCar(0, 0, -Math.PI / 2, { kind: c.kind, color: c.color, top: c.top, turn: c.turn, grip: c.grip, armor: c.armor, mass: 1.2 });
    ride.vy = -200;
    me = { x: 0, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, a: -Math.PI / 2, hp: 100, walk: 0, safe: 0 };
    player = ride;
    cops = []; cars = []; officers = []; folks = []; shots = []; pickups = []; parts = []; skids = []; scorch = []; popups = [];
    time = score = runCash = wrecks = stolen = bust = shake = flash = 0;
    boost = 100; spawnT = 2; level = 1; ending = null;
    cam.x = cam.y = 0; cam.z = 1; Z = base;
    for (let n = 0; n < 40 && cars.length < 12; n++) spawnStreetCar(170);
  }

  // ---------- spawning ----------
  const viewR = () => Math.hypot(W, H) / 2 / Z + 60;
  const carsNear = (x, y, d) => cars.some(c => Math.hypot(c.x - x, c.y - y) < d) || cops.some(c => Math.hypot(c.x - x, c.y - y) < d);

  function spawnCop() {
    const far = viewR(), heading = Math.atan2(player.vy, player.vx);
    let best = null, bestScore = -1e9;
    for (let n = 0; n < 14; n++) {
      const a = heading + rand(-2.4, 2.4), d = far + rand(0, 420);
      let x = player.x + Math.cos(a) * d, y = player.y + Math.sin(a) * d;
      if (n % 2) x = Math.round(x / P) * P; else y = Math.round(y / P) * P;
      const real = Math.hypot(x - player.x, y - player.y);
      if (real < far || solidAt(x, y, R + 6) || carsNear(x, y, 60)) continue;
      const s = -real + rand(0, 200);
      if (s > bestScore) { bestScore = s; best = { x, y }; }
    }
    if (!best) return;
    const roll = Math.random();
    const kind = level >= 4 && roll < .25 ? "swat" : level >= 3 && roll < .6 ? "fast" : "cruiser";
    const spec = {
      cruiser: { top: 395 + level * 8, turn: 2.7, grip: 4.6, accel: 1.3, frail: 1.8, mass: 1, color: "#eef1f5" },
      fast: { top: 455 + level * 6, turn: 2.9, grip: 4.4, accel: 1.5, frail: 2.2, mass: .9, color: "#252b3a" },
      swat: { top: 390 + level * 5, turn: 2.2, grip: 5, accel: 1.1, frail: .75, armor: 1.8, mass: 2.2, color: "#2b4a94" }
    }[kind];
    cops.push(mkCar(best.x, best.y, Math.atan2(player.y - best.y, player.x - best.x),
      Object.assign({ kind, cop: true, stuck: 0, rev: 0, think: 0, tx: player.x, ty: player.y, lead: rand(.1, .6), gun: rand(1, 3), out: null }, spec)));
  }

  // Right-hand lanes. Directions: 0 east, 1 south, 2 west, 3 north.
  const laneOff = d => d === 0 || d === 3 ? 34 : -34;
  function spawnStreetCar(min) {
    const a = rand(0, TAU), d = rand(min, Math.max(min + 200, 1150));
    const gx = player.x + Math.cos(a) * d, gy = player.y + Math.sin(a) * d;
    const s = pick(STREET), b = blockAt(gx, gy), roll = Math.random();
    let x, y, h, ai = null;
    if (b.type === "lot" && roll < .6) {
      const n = Math.floor(rand(0, 6)), low = Math.random() < .5;
      x = b.x + 51 + n * 35; y = b.y + (low ? 227 : 53); h = low ? -Math.PI / 2 : Math.PI / 2;
    } else {
      const dir = Math.floor(rand(0, 4)), along = dir % 2 === 0, road = Math.round((along ? gy : gx) / P), parked = roll < .45;
      const side = road * P + (parked ? Math.sign(laneOff(dir)) * 61 : laneOff(dir));
      const spot = Math.floor((along ? gx : gy) / P) * P + rand(125, 315);
      x = along ? spot : side; y = along ? side : spot; h = dir * Math.PI / 2;
      if (!parked) ai = { d: dir, road, last: null, wait: 0, uturn: 0 };
    }
    if (Math.hypot(x - player.x, y - player.y) < min || solidAt(x, y, R + 4) || carsNear(x, y, 34)) return;
    const c = mkCar(x, y, h, { kind: s.kind, color: pick(s.colors), top: s.top, turn: s.turn, grip: s.grip, armor: s.armor, mass: s.mass, ai, hp: rand(75, 100) });
    if (ai) { c.vx = Math.cos(h) * 110; c.vy = Math.sin(h) * 110; }
    cars.push(c);
  }

  function spawnPickup() {
    const a = rand(0, TAU), d = rand(350, 1100);
    let x = player.x + Math.cos(a) * d, y = player.y + Math.sin(a) * d;
    if (Math.random() < .5) x = Math.round(x / P) * P + rand(-45, 45); else y = Math.round(y / P) * P + rand(-45, 45);
    if (solidAt(x, y, 30)) return;
    const roll = Math.random();
    pickups.push({ x, y, kind: roll < .72 ? "cash" : roll < .88 ? "fix" : "fuel", t: rand(0, 6) });
  }

  // ---------- damage ----------
  function finish(how) { if (!ending) ending = { how, t: how === "busted" ? .5 : 1.4 }; }
  function hurtMe(n) {
    if (ending) return;
    me.hp -= n; flash = Math.min(1, flash + n * .04);
    if (me.hp <= 0) { me.hp = 0; finish("shot"); }
  }
  function hurtRide(n, force) {
    if (ending) return;
    ride.hp -= n / ride.armor;
    if (!calm) shake = Math.min(14, shake + force * .025);
    if (force > 60) sound.crash(force);
    if (ride.hp <= 0) { ride.hp = 0; ride.dead = 99; me.hp = 0; finish("wrecked"); boom(ride.x, ride.y, ride); }
  }
  function damage(c, n, force) {
    if (c.dead) return;
    if (c === ride) { hurtRide(n, force); return; }
    c.hp -= n * c.frail;
    if (c.hp > 0) return;
    c.dead = 7; c.ai = null;
    boom(c.x, c.y, c);
    if (c.cop) { wrecks++; if (!ending) score += 100; popups.push({ x: c.x, y: c.y, t: 1.3, s: "+100 wreck" }); }
  }
  function boom(x, y, src) {
    const d = Math.hypot(x - player.x, y - player.y);
    if (d < 1000) { sound.boom(1 - d / 1000); if (!calm) shake = Math.min(20, shake + 16 * (1 - d / 1000)); }
    scorch.push({ x, y, r: rand(34, 46) }); if (scorch.length > 30) scorch.shift();
    parts.push({ x, y, vx: 0, vy: 0, t: .45, life: .45, r: 130, type: "ring" }, { x, y, vx: 0, vy: 0, t: .3, life: .3, r: 190, type: "glow", c: "#ffb15a" });
    for (let i = 0; i < 26; i++) { const a = rand(0, TAU), s = rand(20, 210); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(.4, 1), life: 1, r: rand(9, 22), type: "fire" }); }
    for (let i = 0; i < 12; i++) { const a = rand(0, TAU), s = rand(120, 380); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(.4, .9), life: .9, r: rand(2, 5), c: "#1a1b1f" }); }
    for (let i = 0; i < 10; i++) parts.push({ x: x + rand(-15, 15), y: y + rand(-15, 15), vx: rand(-30, 30), vy: rand(-50, -10), t: rand(1, 2), life: 2, r: rand(12, 24), type: "smoke" });
    for (const c of [...cars, ...cops]) if (c !== src && !c.dead && Math.hypot(c.x - x, c.y - y) < 85) damage(c, 22, 0);
    for (const o of officers) if (Math.hypot(o.x - x, o.y - y) < 95) o.down = 4;
    if (src === ride) return;
    if (ride) { if (d < 85) hurtRide(10, 200); }
    else if (d < 115) hurtMe(48 * (1 - d / 160));
  }
  function sparks(x, y, n) {
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: rand(-240, 240), vy: rand(-240, 240), t: rand(.15, .4), life: .4, r: rand(1, 2.4), type: "spark" });
  }

  // ---------- car physics ----------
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
    const ox = f * cs - l * sn, oy = f * sn + l * cs, g = 1 - Math.exp(-c.grip * dt);
    const of = ox * c2 + oy * s2, ol = -ox * s2 + oy * c2, nl = ol * (1 - g * keep);
    c.vx = of * c2 - nl * s2; c.vy = of * s2 + nl * c2;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.slide = Math.abs(ol);
  }
  function coast(c, dt) {
    if (!c.vx && !c.vy) return;
    const q = Math.exp(-2.2 * dt);
    c.vx *= q; c.vy *= q; c.x += c.vx * dt; c.y += c.vy * dt;
    if (Math.hypot(c.vx, c.vy) < 3) c.vx = c.vy = 0;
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
    if (c === ride) { if (hit > 120) hurtRide((hit - 120) * .05, hit); }
    else if (hit > 190) damage(c, (hit - 190) * .14, hit);
    if (hit > 130) sparks(c.x - nx * R, c.y - ny * R, 6);
  }
  function walls(c, r, hitWall) {
    const b = blockAt(c.x, c.y);
    for (const s of b.solid) {
      const px = clamp(c.x, s.x, s.x + s.w), py = clamp(c.y, s.y, s.y + s.h);
      const dx = c.x - px, dy = c.y - py, d = Math.hypot(dx, dy);
      if (d >= r) continue;
      if (d > .001) hitWall(c, dx / d, dy / d, r - d);
      else {
        const e = [[c.x - s.x, -1, 0], [s.x + s.w - c.x, 1, 0], [c.y - s.y, 0, -1], [s.y + s.h - c.y, 0, 1]].sort((p, q) => p[0] - q[0])[0];
        hitWall(c, e[1], e[2], e[0] + r);
      }
    }
    for (const t of b.trees) {
      const dx = c.x - t.x, dy = c.y - t.y, d = Math.hypot(dx, dy) || .01;
      if (d < t.r + r) hitWall(c, dx / d, dy / d, t.r + r - d);
    }
  }
  const shove = (p, nx, ny, depth) => { p.x += nx * depth; p.y += ny * depth; };

  function carHit(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) > R * 2 || Math.abs(dy) > R * 2) return;
    const d = Math.hypot(dx, dy) || .01;
    if (d >= R * 2) return;
    const nx = dx / d, ny = dy / d, ma = a.mass, mb = b.mass * (b.dead ? 2 : 1), over = R * 2 - d;
    a.x -= nx * over * mb / (ma + mb); a.y -= ny * over * mb / (ma + mb);
    b.x += nx * over * ma / (ma + mb); b.y += ny * over * ma / (ma + mb);
    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (rel <= 0) return;
    const j = 1.4 * rel / (1 / ma + 1 / mb);
    a.vx -= j * nx / ma; a.vy -= j * ny / ma;
    b.vx += j * nx / mb; b.vy += j * ny / mb;
    if (rel < 50) return;
    sparks(a.x + nx * R, a.y + ny * R, 7);
    for (const c of [a, b]) {
      if (c.ai && rel > 90) c.ai = null;
      damage(c, (rel - 50) * (c === ride ? .05 : .11), rel);
    }
  }

  // Cars against people. Police dive clear and get back up; you get hurt.
  function bodyHit(p, c, isMe) {
    const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy) || .01, min = 24;
    if (d >= min) return;
    const nx = dx / d, ny = dy / d, into = (c.vx - p.vx) * nx + (c.vy - p.vy) * ny;
    p.x += nx * (min - d); p.y += ny * (min - d);
    if (into < 90 || Math.hypot(c.vx, c.vy) < 70) return;
    if (!isMe) { p.down = 3.5; p.x += nx * 12; p.y += ny * 12; return; }
    if (me.safe > 0) return;
    me.safe = .7; me.kx = nx * into * .7; me.ky = ny * into * .7;
    hurtMe((into - 60) * .13); sound.crash(into);
  }

  // ---------- getting in and out ----------
  function nearestCar() {
    let best = null, bd = 56;
    for (const c of cars.concat(cops)) {
      if (c.dead || c.cop && !c.out || Math.hypot(c.vx, c.vy) > 150) continue;
      const d = dist(c, me);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function swap() {
    if (state !== "play" || ending) return;
    if (ride) {
      const sp = Math.hypot(ride.vx, ride.vy), c = ride;
      let spot = null;
      // Always get out: try the doors first, then anywhere clear nearby, then climb out where the car is.
      for (const r of [27, 36, 48, 62]) {
        for (const o of [-Math.PI / 2, Math.PI / 2, Math.PI, 0, -Math.PI / 4, Math.PI / 4, -3 * Math.PI / 4, 3 * Math.PI / 4]) {
          const x = c.x + Math.cos(c.a + o) * r, y = c.y + Math.sin(c.a + o) * r;
          if (!solidAt(x, y, 9) && (r > 36 || !carsNear(x, y, 24)) && clearLine(c.x, c.y, x, y, 4)) { spot = { x, y }; break; }
        }
        if (spot) break;
      }
      if (!spot) spot = { x: c.x, y: c.y };
      Object.assign(me, spot, { vx: 0, vy: 0, a: c.a, kx: c.vx * .6, ky: c.vy * .6, safe: .8 });
      c.ai = null; c.frail = 1; c.mine = true; cars.push(c);
      ride = null; player = me; bust = 0;
      if (sp > 220) hurtMe((sp - 220) * .06);
      sound.door();
    } else {
      const c = nearestCar();
      if (!c) return;
      if (c.ai) folks.push({ x: c.x - Math.sin(c.a) * 26, y: c.y + Math.cos(c.a) * 26, vx: 0, vy: 0, a: c.a, walk: 0, t: 5, shirt: pick(["#c9825a", "#6aa57c", "#b7b3d6"]) });
      cars = cars.filter(o => o !== c); cops = cops.filter(o => o !== c);
      if (c.cop) { c.cop = false; if (c.out) c.out.car = null; c.out = null; c.hp = Math.max(c.hp, 45); }
      if (!c.mine) { const pol = c.kind === "cruiser" || c.kind === "fast" || c.kind === "swat"; stolen++; score += pol ? 150 : 50; popups.push({ x: c.x, y: c.y, t: 1.2, s: pol ? "+150 police car!" : "+50 new ride" }); }
      c.ai = null; c.accel = 1.5; c.steer = 0; c.mine = true;
      ride = c; player = c; bust = 0;
      sound.door();
    }
  }

  // ---------- police ----------
  function fire(from, spread, dmgCar, dmgMe) {
    const lead = dist(from, player) / 640;
    const a = Math.atan2(player.y + player.vy * lead * .6 - from.y, player.x + player.vx * lead * .6 - from.x) + rand(-spread, spread);
    const x = from.x + Math.cos(a) * 20, y = from.y + Math.sin(a) * 20;
    shots.push({ x, y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, t: .75, dmgCar, dmgMe });
    parts.push({ x, y, vx: 0, vy: 0, t: .07, life: .07, r: 46, type: "glow", c: "#ffd98a" });
    sound.shot(clamp(1 - dist(from, player) / 700, .1, 1));
  }

  function copThink(c, dt) {
    const d = dist(c, player), sp = Math.hypot(c.vx, c.vy), ps = Math.hypot(player.vx, player.vy);
    if (c.out) { drive(c, 0, 0, 4, dt); return; }
    const sees = d < 330 && clearLine(c.x, c.y, player.x, player.y, 6);
    if (sees && d < 250 && (!ride || ps < 70)) {
      // Close enough for an arrest: stop the car and get out.
      drive(c, 0, 0, 4, dt);
      if (sp < 60 && officers.length < 7) {
        for (const s of [-1, 1]) {
          const x = c.x - Math.sin(c.a) * 27 * s, y = c.y + Math.cos(c.a) * 27 * s;
          if (solidAt(x, y, 9)) continue;
          const o = { x, y, vx: 0, vy: 0, a: c.a, walk: 0, car: c, cool: rand(.5, 1), range: rand(28, 150), down: 0, swat: c.kind === "swat" };
          officers.push(o); c.out = o; break;
        }
      }
      return;
    }
    if (level >= 3 && sees && (c.gun -= dt) <= 0) { c.gun = rand(1.6, 3); fire(c, .16, 4, 8); }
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
          const wx = (i + (m & 1)) * P, wy = (j + (m >> 1)) * P, q = Math.hypot(wx - c.x, wy - c.y);
          if (q < 65) continue;
          const cost = q + Math.abs(wx - player.x) + Math.abs(wy - player.y) + (clearLine(c.x, c.y, wx, wy) ? 0 : 500);
          if (cost < best) { best = cost; c.tx = wx; c.ty = wy; }
        }
      }
    }
    let diff = angDiff(Math.atan2(c.ty - c.y, c.tx - c.x), c.a);
    const look = 45 + sp * .22;
    const feel = o => solidAt(c.x + Math.cos(c.a + o) * look, c.y + Math.sin(c.a + o) * look, 12);
    if (feel(0)) {
      const l = feel(-.6), r = feel(.6);
      if (l !== r) diff = l ? 1 : -1;
    }
    const sharp = Math.abs(diff) > 1, top = !ride && d < 420 ? 170 : c.top;
    drive(c, clamp(diff * 2.5, -1, 1), sharp ? top * .55 : top, sharp || top < 200 ? 2.2 : c.accel, dt);
    c.stuck = sp < 45 && d > 55 ? c.stuck + dt : 0;
    if (c.stuck > .7) { c.stuck = 0; c.rev = .7; c.revDir = diff > 0 ? -1 : 1; }
  }

  function walkTo(p, tx, ty, speed, dt) {
    const a = Math.atan2(ty - p.y, tx - p.x);
    p.vx = Math.cos(a) * speed; p.vy = Math.sin(a) * speed;
    p.x += p.vx * dt; p.y += p.vy * dt; p.walk += speed * dt * .09; p.a = a;
  }
  function officerThink(o, dt) {
    if (o.car && (o.car.dead || !cops.includes(o.car))) o.car = null;
    if (o.down > 0) { o.down -= dt; o.vx = o.vy = 0; return; }
    const d = dist(o, player), ps = Math.hypot(player.vx, player.vy);
    const sees = d < 340 && clearLine(o.x, o.y, player.x, player.y, 2);
    if (o.car && (ride && ps > 130 && d > 190 || d > 480)) {
      // You got away: back to the car and after you.
      walkTo(o, o.car.x, o.car.y, 165, dt);
      if (dist(o, o.car) < 34) { o.car.out = null; o.car.stuck = 0; o.gone = true; }
      return;
    }
    if (d > o.range || !sees) walkTo(o, player.x, player.y, 122, dt); else o.vx = o.vy = 0;
    o.a = Math.atan2(player.y - o.y, player.x - o.x);
    o.cool -= dt;
    if (sees && o.cool <= 0 && !ending) { o.cool = rand(.8, 1.35) * (o.swat ? .6 : 1); fire(o, ride ? .1 : .13, 3.5, 8); }
  }

  // ---------- street traffic ----------
  function traffic(c, others, dt) {
    const ai = c.ai, pos = ai.d % 2 === 0 ? c.x : c.y, idx = Math.round(pos / P);
    if (Math.abs(pos - idx * P) < 30 && idx !== ai.last) {
      const old = ai.road, roll = Math.random(), turn = roll < .28 ? 1 : roll < .45 ? 3 : 0;
      if (turn) { ai.d = (ai.d + turn) % 4; ai.road = idx; ai.last = old; } else ai.last = idx;
    }
    const along = ai.d % 2 === 0, side = ai.road * P + laneOff(ai.d), fwd = ai.d < 2 ? 75 : -75;
    const tx = along ? c.x + fwd : side, ty = along ? side : c.y + fwd;
    const diff = angDiff(Math.atan2(ty - c.y, tx - c.x), c.a), cs = Math.cos(c.a), sn = Math.sin(c.a);
    const wall = solidAt(c.x + cs * 55, c.y + sn * 55, 14) || solidAt(c.x + cs * 90, c.y + sn * 90, 14);
    const inWay = o => { if (o === c) return false; const dx = o.x - c.x, dy = o.y - c.y, f = dx * cs + dy * sn; return f > 0 && f < 85 && Math.abs(-dx * sn + dy * cs) < 24; };
    const stop = wall || inWay(player) || others.some(inWay);
    ai.wait = stop ? ai.wait + dt : 0;
    if (wall && ai.wait > .8 || ai.wait > 4) { ai.d = (ai.d + 2) % 4; ai.wait = 0; ai.last = null; ai.uturn = 1.6; }
    ai.uturn = Math.max(0, ai.uturn - dt);
    drive(c, clamp(diff * 2.2, -1, 1), ai.uturn ? 55 : stop ? 0 : Math.abs(diff) > .5 ? 80 : 135, 2.6, dt);
  }

  // ---------- one simulation step ----------
  const inBlock = c => { const b = blockAt(c.x, c.y); return c.x > b.x && c.x < b.x + 280 && c.y > b.y && c.y < b.y + 280; };
  function step(dt) {
    time += dt;
    if (!ending) score += dt * 10;
    level = 1 + (time > 20) + (time > 45) + (time > 80) + (time > 125);
    me.safe = Math.max(0, me.safe - dt);

    if (ride) {
      if (me.hp < 100 && !ending) me.hp = Math.min(100, me.hp + 1.5 * dt);
      const brake = held("brake");
      const boosting = !ending && (held("boost") || held("up")) && boost > 0 && !brake && !ride.dry;
      boost = clamp(boost + (boosting ? -42 : 11) * dt, 0, 100);
      if (boost <= 0) ride.dry = true; else if (boost > 20) ride.dry = false;
      if (ending) coast(ride, dt);
      else {
        const grass = blockAt(ride.x, ride.y).type === "park" && inBlock(ride);
        const top = ride.top * (boosting ? 1.42 : 1) * (grass ? .82 : 1) * (ride.hp < 18 ? .85 : 1);
        drive(ride, (held("right") ? 1 : 0) - (held("left") ? 1 : 0), brake ? -170 : top, brake ? 2.8 : boosting ? 2.4 : ride.accel, dt);
        if (boosting) parts.push({ x: ride.x - Math.cos(ride.a) * 24, y: ride.y - Math.sin(ride.a) * 24, vx: -ride.vx * .1 + rand(-30, 30), vy: -ride.vy * .1 + rand(-30, 30), t: .22, life: .22, r: rand(5, 9), type: "jet" });
        if (ride.hp < 18) hurtRide(2 * dt * ride.armor, 0); // on fire: get out
      }
      me.x = ride.x; me.y = ride.y;
    } else if (!ending) {
      const mx = (held("right") ? 1 : 0) - (held("left") ? 1 : 0) + touch.mx, my = (held("brake") ? 1 : 0) - (held("up") ? 1 : 0) + touch.my;
      const m = Math.hypot(mx, my), run = held("boost") && boost > 0 && m > .2;
      boost = clamp(boost + (run ? -26 : 13) * dt, 0, 100);
      const sp = m > .2 ? (run ? 215 : 145) : 0;
      me.vx = m ? mx / m * sp : 0; me.vy = m ? my / m * sp : 0;
      if (sp) { me.a += angDiff(Math.atan2(my, mx), me.a) * Math.min(1, dt * 14); me.walk += sp * dt * .09; }
      const q = Math.exp(-5 * dt); me.kx *= q; me.ky *= q;
      me.x += (me.vx + me.kx) * dt; me.y += (me.vy + me.ky) * dt;
    }

    const live = ride ? [ride, ...cars] : cars.slice();
    for (const c of cars) {
      if (c.dead) { c.dead -= dt; if (c.dead <= 0) c.gone = true; }
      if (c.ai) traffic(c, live, dt); else coast(c, dt);
      if (!c.dead && !c.gone && c.hp < 18) damage(c, 4 * dt / c.frail, 0);
    }
    for (const c of cops) if (c.dead) { c.dead -= dt; if (c.dead <= 0) c.gone = true; coast(c, dt); } else copThink(c, dt);
    const all = [...live, ...cops];
    for (const c of all) if (c.dead || c.hp < 38) {
      if (Math.random() < dt * 16) parts.push({ x: c.x + Math.cos(c.a) * 12, y: c.y + Math.sin(c.a) * 12, vx: rand(-14, 14), vy: rand(-46, -18), t: 1.1, life: 1.1, r: rand(6, 13), type: "smoke" });
      if ((c.dead || c.hp < 18) && Math.random() < dt * 34) parts.push({ x: c.x + Math.cos(c.a) * 10 + rand(-6, 6), y: c.y + Math.sin(c.a) * 10 + rand(-6, 6), vx: rand(-12, 12), vy: rand(-50, -15), t: .45, life: .45, r: rand(5, 11), type: "fire" });
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) carHit(all[i], all[j]);
    for (const c of all) walls(c, R, bounce);

    for (const o of officers) {
      officerThink(o, dt);
      walls(o, 9, shove);
      for (const c of all) if (c !== o.car || Math.hypot(c.vx, c.vy) > 60) bodyHit(o, c, false);
      if (dist(o, player) > 1100) { o.gone = true; if (o.car) o.car.out = null; }
    }
    for (const f of folks) { f.t -= dt; walkTo(f, f.x * 2 - player.x, f.y * 2 - player.y, 130, dt); walls(f, 9, shove); }
    if (!ride) { for (const c of all) bodyHit(me, c, true); walls(me, 9, shove); }

    for (const s of shots) {
      s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (solidAt(s.x, s.y, 0)) { s.t = 0; sparks(s.x, s.y, 3); }
      else if (dist(s, player) < (ride ? 20 : 11)) {
        s.t = 0; sparks(s.x, s.y, 4);
        if (ride) { hurtRide(s.dmgCar, 30); sound.ping(); } else if (me.safe <= 0) hurtMe(s.dmgMe);
      }
    }

    cops = cops.filter(c => !c.gone && dist(c, player) < 1700);
    cars = cars.filter(c => !c.gone && dist(c, player) < 1400);
    officers = officers.filter(o => !o.gone); folks = folks.filter(f => f.t > 0); shots = shots.filter(s => s.t > 0);

    spawnT -= dt;
    if (spawnT <= 0) {
      if (cops.filter(c => !c.dead).length < [0, 3, 5, 6, 8, 10][level]) spawnCop();
      spawnT = [0, 2.2, 1.6, 1.3, 1, .8][level];
    }
    if (cars.length < 18) spawnStreetCar(viewR());

    for (const p of pickups) {
      p.t += dt;
      const d = dist(p, player);
      if (d > 1400) p.gone = true;
      else if (d < (ride ? 42 : 30) && !ending) {
        p.gone = true; sound.coin();
        let s;
        if (p.kind === "cash") { runCash += 10; save.cash += 10; score += 25; persist(); s = "+$10"; }
        else if (p.kind === "fix") { me.hp = Math.min(100, me.hp + 40); if (ride) ride.hp = Math.min(100, ride.hp + 35); s = ride ? "Patched up" : "Healed"; }
        else { boost = 100; if (ride) ride.dry = false; s = "Boost full"; }
        popups.push({ x: p.x, y: p.y, t: 1, s });
      }
    }
    pickups = pickups.filter(p => !p.gone);
    if (pickups.length < 12) spawnPickup();

    if (ride && ride.slide > 70) for (const s of [-8, 8]) skids.push({ x: ride.x - Math.cos(ride.a) * 14 - Math.sin(ride.a) * s, y: ride.y - Math.sin(ride.a) * 14 + Math.cos(ride.a) * s, a: Math.atan2(ride.vy, ride.vx) });
    if (skids.length > 700) skids.splice(0, skids.length - 700);
    for (const p of parts) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    parts = parts.filter(p => p.t > 0);
    if (parts.length > 450) parts.splice(0, parts.length - 450);
    for (const p of popups) { p.t -= dt; p.y -= 35 * dt; }
    popups = popups.filter(p => p.t > 0);

    const slow = !ride || Math.hypot(ride.vx, ride.vy) < 60;
    const grabbed = slow && (officers.some(o => !(o.down > 0) && dist(o, player) < (ride ? 62 : 36)) || ride && cops.some(c => !c.dead && !c.out && dist(c, player) < 60));
    bust = ending ? 0 : clamp(bust + (grabbed ? dt / 1.7 : -dt * .9), 0, 1);
    if (bust >= 1) finish("busted");
    shake *= Math.exp(-7 * dt); flash = Math.max(0, flash - dt * 1.6);
    const lead = ride ? .22 : .1;
    cam.x += (player.x + player.vx * lead - cam.x) * Math.min(1, dt * 5);
    cam.y += (player.y + player.vy * lead - cam.y) * Math.min(1, dt * 5);
    cam.z += ((ride ? 1 : 1.35) - cam.z) * Math.min(1, dt * 3); Z = base * cam.z;
    if (ending && (ending.t -= dt) <= 0) over(ending.how);
  }

  // ---------- pre-drawn art ----------
  const tint = (hex, k) => {
    const n = parseInt(hex.slice(1), 16), f = v => Math.min(255, v * k | 0);
    return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`;
  };
  const sheet = (w, h, s, paint) => { const c = document.createElement("canvas"); c.width = w * s; c.height = h * s; const g = c.getContext("2d"); g.scale(s, s); paint(g); return c; };
  const ball = stops => g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [p, c] of stops) r.addColorStop(p, c); g.fillStyle = r; g.fillRect(0, 0, 64, 64); };
  const glows = {};
  const glow = c => glows[c] || (glows[c] = sheet(64, 64, 2, ball([[0, c], [.35, c + "88"], [1, c + "00"]])));
  const puff = sheet(64, 64, 1, ball([[0, "rgba(90,94,106,.75)"], [1, "rgba(50,53,62,0)"]]));
  const flame = sheet(64, 64, 1, ball([[0, "#fff3b8"], [.3, "#ffb030"], [.65, "rgba(240,70,20,.7)"], [1, "rgba(120,20,10,0)"]]));
  const cone = sheet(270, 200, 1, g => {
    // Layered wedges give the beam soft edges in every browser.
    for (let n = 0; n < 8; n++) {
      const r = g.createRadialGradient(0, 100, 4, 0, 100, 262), q = 1 - n / 9;
      r.addColorStop(0, "rgba(255,244,210,.22)"); r.addColorStop(.45, "rgba(255,240,200,.1)"); r.addColorStop(1, "rgba(255,240,200,0)");
      g.fillStyle = r; g.beginPath(); g.moveTo(0, 100 - 10 * q); g.lineTo(270, 100 - 92 * q); g.lineTo(270, 100 + 92 * q); g.lineTo(0, 100 + 10 * q); g.fill();
    }
  });
  const trees = [0, 1, 2].map(v => sheet(100, 100, 2, g => {
    const leaf = [["#16301f", "#1f4a2c", "#2f6a3c", "#478a4c"], ["#1d3320", "#2c4f2a", "#47722f", "#6b9440"], ["#13302b", "#1b4a40", "#2a6a56", "#3f8a6c"]][v];
    leaf.forEach((c, l) => { g.fillStyle = c; for (let n = 0; n < 15; n++) { const a = hash(n, l, v) * TAU, d = hash(n, l, v + 9) * (34 - l * 8); g.beginPath(); g.arc(50 + Math.cos(a) * d - l * 2.5, 50 + Math.sin(a) * d - l * 2.5, 13 - l * 2.6, 0, TAU); g.fill(); } });
  }));
  const asphalt = sheet(160, 160, 1, g => {
    g.fillStyle = "#30343d"; g.fillRect(0, 0, 160, 160);
    for (let n = 0; n < 2600; n++) { g.fillStyle = hash(n, 1, 1) < .5 ? "rgba(0,0,0,.13)" : "rgba(255,255,255,.055)"; g.fillRect(hash(n, 2, 1) * 160, hash(n, 3, 1) * 160, 1.5, 1.5); }
  });

  // Ground for one city cell, painted once and reused.
  const cells = new Map(), CS = 1.25;
  function cell(i, j) {
    const k = i + "," + j;
    let c = cells.get(k);
    if (c) { cells.delete(k); cells.set(k, c); return c; }
    if (cells.size >= 48) cells.delete(cells.keys().next().value);
    const b = block(i, j);
    c = sheet(P, P, CS, g => {
      let n = 100;
      const r = () => hash(i, j, n++);
      g.fillStyle = g.createPattern(asphalt, "repeat"); g.fillRect(0, 0, P, P);
      for (let m = 0; m < 5; m++) { // tar patches and cracks
        const onX = r() < .5, x = onX ? r() * P : r() * 70, y = onX ? r() * 70 : r() * P;
        g.fillStyle = "rgba(0,0,0,.13)"; g.fillRect(x, y, 20 + r() * 40, 12 + r() * 22);
        g.strokeStyle = "rgba(0,0,0,.32)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y);
        let cx = x, cy = y;
        for (let q = 0; q < 6; q++) { cx += (r() - .4) * 22; cy += (r() - .4) * 22; g.lineTo(cx, cy); }
        g.stroke();
      }
      g.fillStyle = "rgba(92,122,180,.2)"; g.beginPath(); g.ellipse(r() * 50 + 15, 120 + r() * 200, 17 + r() * 14, 9 + r() * 8, r() * 3, 0, TAU); g.fill(); // puddle
      g.fillStyle = "#1e2128"; g.beginPath(); g.arc(395, 40, 9, 0, TAU); g.fill(); g.strokeStyle = "#4b505b"; g.lineWidth = 1.5; g.stroke(); // manhole
      g.fillStyle = "#c79f3c"; for (const q of [3, P - 5.5]) { g.fillRect(q, 112, 2.5, 216); g.fillRect(112, q, 216, 2.5); }
      g.fillStyle = "rgba(225,230,240,.6)";
      for (const ex of [0, P]) for (const ey of [0, P]) for (let m = -3; m <= 3; m++) {
        g.fillRect(ex + m * 21 - 5, ey - HALF - 18, 10, 18); g.fillRect(ex + m * 21 - 5, ey + HALF, 10, 18);
        g.fillRect(ex - HALF - 18, ey + m * 21 - 5, 18, 10); g.fillRect(ex + HALF, ey + m * 21 - 5, 18, 10);
      }
      g.translate(HALF, HALF);
      g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.roundRect(-3, -3, 286, 286, 18); g.fill();
      g.fillStyle = "#7c828e"; g.beginPath(); g.roundRect(0, 0, 280, 280, 16); g.fill();
      g.fillStyle = "#5a606c"; g.beginPath(); g.roundRect(3, 3, 274, 274, 14); g.fill();
      g.save(); g.clip(); g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = 1; g.beginPath();
      for (let q = 14; q < 280; q += 14) { g.moveTo(q, 0); g.lineTo(q, 280); g.moveTo(0, q); g.lineTo(280, q); }
      g.stroke(); g.restore();
      if (b.type === "park") {
        g.save(); g.beginPath(); g.roundRect(17, 17, 246, 246, 10); g.clip();
        g.fillStyle = "#2c5334"; g.fillRect(0, 0, 280, 280);
        for (let m = 0; m < 620; m++) { g.fillStyle = r() < .5 ? "rgba(90,150,80,.35)" : "rgba(10,35,18,.35)"; g.fillRect(r() * 280, r() * 280, 1.6, 4 + r() * 4); }
        const path = (w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(120, 60, 90, 215, 280, 215); g.moveTo(215, 0); g.quadraticCurveTo(220, 90, 135, 140); g.stroke(); };
        path(22, "#54503f"); path(18, "#8b8268");
        for (let m = 0; m < 40; m++) { g.fillStyle = ["#e8a0b8", "#f0d878", "#c8b0f0"][m % 3]; g.beginPath(); g.arc((m % 2 ? 195 : 40) + r() * 55, (m % 2 ? 110 : 170) + r() * 60, 2, 0, TAU); g.fill(); }
        g.restore();
        for (const t of b.trees) { g.fillStyle = "rgba(0,0,0,.36)"; g.beginPath(); g.arc(t.x - b.x + 8, t.y - b.y + 10, t.crown * .95, 0, TAU); g.fill(); }
      } else if (b.type === "lot") {
        g.save(); g.beginPath(); g.roundRect(14, 14, 252, 252, 6); g.clip(); g.fillStyle = g.createPattern(asphalt, "repeat"); g.fillRect(0, 0, 280, 280); g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(0, 0, 280, 280); g.restore();
        g.fillStyle = "rgba(235,238,245,.65)"; for (let m = 0; m < 7; m++) { g.fillRect(32 + m * 35, 22, 2.5, 62); g.fillRect(32 + m * 35, 196, 2.5, 62); }
        g.fillStyle = "rgba(235,238,245,.4)"; g.beginPath(); g.moveTo(100, 134); g.lineTo(160, 134); g.lineTo(160, 124); g.lineTo(182, 140); g.lineTo(160, 156); g.lineTo(160, 146); g.lineTo(100, 146); g.fill();
        for (let m = 0; m < 7; m++) { g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(50 + r() * 190, r() < .5 ? 55 : 225, 7, 5, 0, 0, TAU); g.fill(); }
      } else {
        g.fillStyle = "#41464f"; g.fillRect(17, 17, 246, 246);
        g.fillStyle = "rgba(0,0,0,.42)"; for (const q of b.rects) g.fillRect(q.x - b.x + 4, q.y - b.y + 5, q.w + 8, q.h + 10);
        for (let m = 0; m < 4; m++) { g.fillStyle = "#2c5a45"; g.fillRect(112 + r() * 45, 112 + r() * 45, 12, 9); }
      }
      for (const [x, y] of [[9, 9], [271, 9], [9, 271], [271, 271]]) { g.fillStyle = "#20242c"; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); }
    });
    cells.set(k, c);
    return c;
  }

  const DIM = { sedan: [23, 11], taxi: [23, 11], sports: [23, 11.5], pickup: [25, 12], van: [26, 12.5], cruiser: [24, 11.5], fast: [23.5, 11.5], swat: [27, 13.5] };
  const sprites = new Map();
  function carSprite(kind, color, dead) {
    const key = kind + color + dead;
    if (sprites.has(key)) return sprites.get(key);
    const s = sheet(72, 44, 4, g => {
      const [L, w] = DIM[kind], col = dead ? "#2d2b2b" : color, glass = dead ? "#0c0c0e" : "#16202f";
      const police = ["cruiser", "fast", "swat"].includes(kind), van = kind === "van" || kind === "swat";
      const box = (x, y, a, b, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, a, b, r); g.fill(); };
      const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.fill(); };
      const line = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
      g.translate(36, 22);
      for (const x of [-L + 5, L - 14]) for (const y of [-w - 1.6, w - 2.4]) box(x, y, 9, 4, 1.5, "#0a0b0e");
      const shade = g.createLinearGradient(0, -w, 0, w);
      shade.addColorStop(0, tint(col, .62)); shade.addColorStop(.2, tint(col, 1.12)); shade.addColorStop(.5, tint(col, 1)); shade.addColorStop(.82, tint(col, .85)); shade.addColorStop(1, tint(col, .45));
      const nose = kind === "sports" || kind === "fast" ? 7 : van ? 3 : 5, body = new Path2D();
      body.moveTo(-L + 4, -w); body.lineTo(L - 10, -w); body.quadraticCurveTo(L, -w + .5, L, -w + nose); body.lineTo(L, w - nose); body.quadraticCurveTo(L, w - .5, L - 10, w);
      body.lineTo(-L + 4, w); body.quadraticCurveTo(-L, w, -L, w - 4); body.lineTo(-L, -w + 4); body.quadraticCurveTo(-L, -w, -L + 4, -w); body.closePath();
      g.fillStyle = shade; g.fill(body); g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = .8; g.stroke(body);
      if (kind === "cruiser" && !dead) { g.save(); g.clip(body); g.fillStyle = "#1b2130"; g.fillRect(13, -w, 20, w * 2); g.fillRect(-L, -w, 8, w * 2); g.fillStyle = "#2f62d8"; g.fillRect(-16, -w, 29, 1.8); g.fillRect(-16, w - 1.8, 29, 1.8); g.restore(); }
      if (kind === "sports" && !dead) { box(-L + 1, -2.8, L * 2 - 2, 2, 0, "rgba(255,255,255,.75)"); box(-L + 1, .8, L * 2 - 2, 2, 0, "rgba(255,255,255,.75)"); }
      g.strokeStyle = "rgba(0,0,0,.28)"; line(14, -w + 3, L - 4, -w + 4.5); line(14, w - 3, L - 4, w - 4.5);
      const back = van ? -L + 3 : kind === "pickup" ? -8 : -15;
      poly([[back, -w + 2.4], [7, -w + 2], [12, -w + 3.6], [12, w - 3.6], [7, w - 2], [back, w - 2.4]], glass);
      const top = g.createLinearGradient(0, -w, 0, w); top.addColorStop(0, tint(col, 1.25)); top.addColorStop(1, tint(col, .78));
      const r0 = van ? -L + 3.5 : kind === "pickup" ? -6 : -10.5, r1 = van ? 5 : 4;
      box(r0, -w + 3.5, r1 - r0, w * 2 - 7, 2.5, top);
      if (!dead) poly([[6, -w + 4], [10.5, -w + 5], [10.5, -1], [6, 2]], "rgba(190,215,255,.3)");
      if (kind === "pickup") { box(-L + 2.5, -w + 2, 14, w * 2 - 4, 1.5, "#14161b"); g.strokeStyle = "rgba(255,255,255,.12)"; for (let y = -w + 5; y < w - 3; y += 3) line(-L + 4, y, -L + 15, y); }
      if (kind === "sports" || kind === "fast") box(-L - .5, -w + 1, 3.4, w * 2 - 2, 1, tint(col, .5));
      if (kind === "taxi" && !dead) { box(-5, -4, 5, 8, 1, "#fff6c8"); for (let x = -14; x < 12; x += 4) { box(x, -w + .4, 2, 1.5, 0, "#16181d"); box(x + 2, w - 1.9, 2, 1.5, 0, "#16181d"); } }
      if (van) { g.strokeStyle = "rgba(0,0,0,.25)"; for (let x = -L + 9; x < 2; x += 7) line(x, -w + 4, x, w - 4); }
      box(6, -w - 2, 3, 2.4, 1, tint(col, .7)); box(6, w - .4, 3, 2.4, 1, tint(col, .5));
      if (police) { box(L - 1.5, -w + 4, 3, w * 2 - 8, 1, "#0d0f14"); box(-4.5, -8, 6, 16, 1.5, "#11141c"); }
      if (!dead) { for (const y of [-w + 1.6, w - 6]) { box(L - 3.4, y, 3.2, 4.4, 1.2, "#fff8dc"); box(-L + .2, y, 2.2, 4.4, 1, "#ff3535"); } }
      else for (let n = 0; n < 24; n++) { g.fillStyle = n % 3 ? "rgba(0,0,0,.4)" : "rgba(150,70,30,.35)"; g.beginPath(); g.arc((hash(n, 1, 5) - .5) * L * 1.8, (hash(n, 2, 5) - .5) * w * 1.7, 1 + hash(n, 3, 5) * 3, 0, TAU); g.fill(); }
    });
    sprites.set(key, s);
    return s;
  }

  // ---------- drawing ----------
  const dark = document.createElement("canvas"), dk = dark.getContext("2d");
  let vignette = null;
  function resize() {
    const r = stage.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    dark.width = Math.ceil(W / 2); dark.height = Math.ceil(H / 2);
    base = clamp(Math.min(W, H) / 720, .6, 1.3); Z = base * cam.z;
    vignette = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .45, W / 2, H / 2, Math.hypot(W, H) * .56);
    vignette.addColorStop(0, "rgba(4,5,14,0)"); vignette.addColorStop(1, "rgba(4,5,14,.62)");
  }
  const blink = c => Math.floor(time * (calm ? 2 : 6) + c.id * 10) % 2;

  function drawCar(c) {
    const [L, w] = DIM[c.kind];
    ctx.save(); ctx.translate(c.x, c.y);
    ctx.save(); ctx.translate(4, 5); ctx.rotate(c.a); ctx.fillStyle = "rgba(0,0,0,.42)"; ctx.beginPath(); ctx.roundRect(-L, -w, L * 2, w * 2, 6); ctx.fill(); ctx.restore();
    ctx.rotate(c.a); ctx.drawImage(carSprite(c.kind, c.color, !!c.dead), -36, -22, 72, 44);
    if (c.cop && !c.dead) { const on = blink(c); ctx.fillStyle = on ? "#ff3048" : "#571824"; ctx.fillRect(-3.5, -7, 4, 6); ctx.fillStyle = on ? "#182c66" : "#4a86ff"; ctx.fillRect(-3.5, 1, 4, 6); }
    ctx.restore();
  }
  function drawPerson(p, shirt, hat, gun, flat) {
    const limb = (c, w, pts) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); for (const [a, b, x, y] of pts) { ctx.moveTo(a, b); ctx.lineTo(x, y); } ctx.stroke(); };
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.ellipse(3, 4, 9, 8, 0, 0, TAU); ctx.fill();
    ctx.rotate(p.a); ctx.scale(1.15, 1.15); ctx.lineCap = "round";
    const s = p.vx || p.vy ? Math.sin(p.walk) : 0;
    limb("#1b2030", 4.4, flat ? [[-5, -3, -15, -5], [-5, 3, -14, 7]] : [[0, -3, s * 6, -3.4], [0, 3, -s * 6, 3.4]]);
    limb(tint(shirt, .8), 3.6, flat ? [[1, -6, 7, -12], [1, 6, 4, 13]] : gun ? [[0, -7, 9, -2], [0, 7, 9, 1]] : [[0, -7.5, -s * 6, -8], [0, 7.5, s * 6, 8]]);
    if (gun && !flat) { ctx.fillStyle = "#0b0c10"; ctx.fillRect(8, -2, gun === 2 ? 12 : 7, 2.4); }
    ctx.fillStyle = shirt; ctx.beginPath(); ctx.ellipse(0, 0, 5, 8.6, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.4)"; ctx.lineWidth = .8; ctx.stroke();
    ctx.fillStyle = "#c99672"; ctx.beginPath(); ctx.arc(flat ? 8 : 1.5, 0, 4.4, 0, TAU); ctx.fill();
    ctx.fillStyle = hat; ctx.beginPath(); ctx.arc(flat ? 8.6 : .4, 0, 4.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function building(r) {
    const k = 1 + r.lift, ax = r.x, ay = r.y, bx = r.x + r.w, by = r.y + r.h;
    const X = (v, q) => cam.x + (v - cam.x) * q, Y = (v, q) => cam.y + (v - cam.y) * q;
    const warm = new Path2D(), cool = new Path2D(), off = new Path2D();
    const wall = (p, q, u, v, s, side) => {
      ctx.fillStyle = tint(r.color, s); ctx.beginPath(); ctx.moveTo(p, q); ctx.lineTo(u, v); ctx.lineTo(X(u, k), Y(v, k)); ctx.lineTo(X(p, k), Y(q, k)); ctx.fill();
      if ((side < 2 ? Math.abs(q - cam.y) : Math.abs(p - cam.x)) * r.lift < 9) return;
      const cols = Math.round(Math.hypot(u - p, v - q) / 20), rows = 4;
      for (let c = 0; c < cols; c++) for (let w = 0; w < rows; w++) {
        const h = hash(r.seed + c * 7, w + side * 5, 3), t = h < .34 ? warm : h < .46 ? cool : off;
        const f0 = (c + .25) / cols, f1 = (c + .75) / cols, q0 = 1 + r.lift * (w + .28) / rows, q1 = 1 + r.lift * (w + .78) / rows;
        const x0 = p + (u - p) * f0, y0 = q + (v - q) * f0, x1 = p + (u - p) * f1, y1 = q + (v - q) * f1;
        t.moveTo(X(x0, q0), Y(y0, q0)); t.lineTo(X(x1, q0), Y(y1, q0)); t.lineTo(X(x1, q1), Y(y1, q1)); t.lineTo(X(x0, q1), Y(y0, q1)); t.closePath();
      }
    };
    if (ay > cam.y) wall(ax, ay, bx, ay, .5, 0);
    if (by < cam.y) wall(ax, by, bx, by, .68, 1);
    if (ax > cam.x) wall(ax, ay, ax, by, .42, 2);
    if (bx < cam.x) wall(bx, ay, bx, by, .58, 3);
    ctx.fillStyle = "rgba(6,9,18,.6)"; ctx.fill(off); ctx.fillStyle = "#ffcf7a"; ctx.fill(warm); ctx.fillStyle = "#9fd0ff"; ctx.fill(cool);
    const rx = X(ax, k), ry = Y(ay, k), rw = X(bx, k) - rx, rh = Y(by, k) - ry;
    const g = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh); g.addColorStop(0, tint(r.color, 1.18)); g.addColorStop(1, tint(r.color, .72));
    ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = tint(r.color, 1.65); ctx.lineWidth = 2; ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
    ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = 4; ctx.strokeRect(rx + 6, ry + 6, rw - 12, rh - 12);
    const unit = (x, y, w, h) => {
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(x + 4, y + 5, w, h); ctx.fillStyle = "#7d8592"; ctx.fillRect(x, y, w, h); ctx.fillStyle = "#59616e"; ctx.fillRect(x, y + h - 4, w, 4);
      ctx.fillStyle = "#2b3038"; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2 - 2, Math.min(w, h) * .3, 0, TAU); ctx.fill();
    };
    const ux = rx + rw * (.16 + r.seed % 97 / 970), uy = ry + rh * .2;
    unit(ux, uy, 24, 19);
    if (rw > 150 && rh > 150) {
      unit(ux + 34, uy, 24, 19);
      const hx = rx + rw * .64, hy = ry + rh * .63;
      if (r.seed % 3 === 0) { // helipad
        ctx.strokeStyle = "rgba(240,240,245,.6)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 34, 0, TAU); ctx.moveTo(hx - 10, hy - 15); ctx.lineTo(hx - 10, hy + 15); ctx.moveTo(hx + 10, hy - 15); ctx.lineTo(hx + 10, hy + 15); ctx.moveTo(hx - 10, hy); ctx.lineTo(hx + 10, hy); ctx.stroke();
      } else if (r.seed % 3 === 1) { // skylights
        ctx.strokeStyle = "#20242c"; ctx.lineWidth = 1.5;
        for (let n = -1; n < 2; n++) { ctx.fillStyle = "rgba(255,223,158,.55)"; ctx.fillRect(hx + n * 30 - 11, hy - 20, 22, 40); ctx.strokeRect(hx + n * 30 - 11, hy - 20, 22, 40); }
      } else { // water tank
        for (const [dx, rr, c] of [[7, 22, "rgba(0,0,0,.35)"], [0, 22, "#7a5844"], [-3, 14, "#96705a"]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(hx + dx, hy + dx, rr, 0, TAU); ctx.fill(); }
      }
    }
    if (r.neon) {
      ctx.globalCompositeOperation = "lighter"; ctx.strokeStyle = r.neon;
      ctx.globalAlpha = .22; ctx.lineWidth = 11; ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4); ctx.globalAlpha = .9; ctx.lineWidth = 2; ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    }
  }

  function drawPickup(p) {
    const col = p.kind === "cash" ? "#3fc47c" : p.kind === "fix" ? "#f4f6f8" : "#4ea8ff";
    ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + 12, 14, 6, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(p.x, p.y - 3 + Math.sin(p.t * 3.5) * 2.5);
    ctx.fillStyle = tint(col, .6); ctx.beginPath(); ctx.roundRect(-14, -8, 28, 20, 5); ctx.fill(); ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-14, -11, 28, 20, 5); ctx.fill();
    if (p.kind === "fix") { ctx.fillStyle = "#e23b3b"; ctx.fillRect(-2.5, -8, 5, 14); ctx.fillRect(-7, -3.5, 14, 5); }
    else if (p.kind === "cash") { ctx.fillStyle = "#0d3b22"; ctx.font = "900 16px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("$", 0, -.5); }
    else { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(2, -9); ctx.lineTo(-6, 1); ctx.lineTo(-1, 1); ctx.lineTo(-3, 8); ctx.lineTo(6, -3); ctx.lineTo(1, -3); ctx.fill(); }
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#1c1f27"; ctx.fillRect(0, 0, W, H);
    const sx = shake > .3 ? rand(-shake, shake) : 0, sy = shake > .3 ? rand(-shake, shake) : 0;
    const view = (g, s) => g.setTransform(s * Z, 0, 0, s * Z, s * (W / 2 + sx - cam.x * Z), s * (H / 2 + sy - cam.y * Z));
    view(ctx, dpr);
    const hw = W / 2 / Z + 40, hh = H / 2 / Z + 40, x0 = cam.x - hw, x1 = cam.x + hw, y0 = cam.y - hh, y1 = cam.y + hh;
    const seen = [], vis = (o, m = 60) => o.x > x0 - m && o.x < x1 + m && o.y > y0 - m && o.y < y1 + m;
    for (let i = Math.floor(x0 / P); i <= Math.floor(x1 / P); i++) for (let j = Math.floor(y0 / P); j <= Math.floor(y1 / P); j++) {
      seen.push(block(i, j)); ctx.drawImage(cell(i, j), i * P, j * P, P + .6, P + .6);
    }
    const disc = (g, s, x, y, r, a) => { g.globalAlpha = a; g.drawImage(s, x - r, y - r, r * 2, r * 2); };
    for (const s of scorch) if (vis(s)) disc(ctx, glow("#050506"), s.x, s.y, s.r * 1.4, .75);
    ctx.globalAlpha = 1; ctx.fillStyle = "rgba(6,7,10,.42)";
    for (const s of skids) if (vis(s, 0)) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.fillRect(-4, -2, 8, 4); ctx.restore(); }
    for (const b of seen) for (const r of b.bars) {
      ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillRect(r.x + 5, r.y + 6, r.w, r.h);
      const wide = r.w > r.h, q = 94 / 6;
      for (let m = 0; m < 6; m++) { ctx.fillStyle = m % 2 ? "#f4f1ea" : "#f07d22"; if (wide) ctx.fillRect(r.x + m * q, r.y, q + .5, r.h); else ctx.fillRect(r.x, r.y + m * q, r.w, q + .5); }
      ctx.fillStyle = "rgba(0,0,0,.28)"; if (wide) ctx.fillRect(r.x, r.y + 11, r.w, 5); else ctx.fillRect(r.x + 11, r.y, 5, r.h);
    }
    const boxes = pickups.filter(p => vis(p));
    boxes.forEach(drawPickup);
    const all = (ride ? [ride, ...cars] : cars).concat(cops).filter(c => vis(c));
    for (const o of officers) if (o.down > 0 && vis(o)) drawPerson(o, "#26386b", "#141d3a", 0, true);
    all.forEach(drawCar);
    for (const f of folks) drawPerson(f, f.shirt, "#4a3426", 0, false);
    for (const o of officers) if (!(o.down > 0) && vis(o)) drawPerson(o, o.swat ? "#22262f" : "#2b4385", o.swat ? "#0f1116" : "#141d3a", o.swat ? 2 : 1, false);
    if (!ride) {
      if (!ending) { ctx.strokeStyle = "rgba(255,200,90,.85)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(me.x, me.y, 17, 0, TAU); ctx.stroke(); }
      if (me.safe <= 0 || ending || Math.floor(time * 12) % 2) drawPerson(me, "#e8862e", "#3a2619", 0, me.hp <= 0);
    }
    const fade = p => clamp(p.t / p.life, 0, 1);
    for (const p of parts) {
      if (p.type === "smoke") disc(ctx, puff, p.x, p.y, p.r * (2.4 - fade(p)), fade(p));
      else if (!p.type) { ctx.globalAlpha = fade(p); ctx.fillStyle = p.c; ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
    }

    // Night: a dark sheet with holes cut where there is light, laid over the streets.
    dk.setTransform(1, 0, 0, 1, 0, 0); dk.globalCompositeOperation = "source-over"; dk.globalAlpha = 1; dk.clearRect(0, 0, dark.width, dark.height);
    dk.fillStyle = "rgba(6,9,30,.66)"; dk.fillRect(0, 0, dark.width, dark.height); dk.globalCompositeOperation = "destination-out"; view(dk, .5);
    const white = glow("#ffffff"), lamps = [];
    for (const b of seen) lamps.push([b.x, b.y], [b.x + 280, b.y], [b.x, b.y + 280], [b.x + 280, b.y + 280]);
    const lit = all.filter(c => !c.dead && (c === ride || c.ai || c.cop));
    const beams = (g, a) => { for (const c of lit) { g.save(); g.translate(c.x, c.y); g.rotate(c.a); g.globalAlpha = c === ride ? a : a * .7; g.drawImage(cone, 18, -100); g.restore(); } };
    for (const [x, y] of lamps) disc(dk, white, x, y, 165, .8);
    beams(dk, 1); disc(dk, white, player.x, player.y, 120, .75);
    for (const p of boxes) disc(dk, white, p.x, p.y, 55, .8);
    for (const c of all) disc(dk, white, c.x, c.y, c.cop ? 85 : 42, .5);
    for (const p of parts) if (p.type === "fire" || p.type === "glow") disc(dk, white, p.x, p.y, p.r * 3, fade(p) * .5);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(dark, 0, 0, W, H); view(ctx, dpr);

    ctx.globalCompositeOperation = "lighter";
    for (const [x, y] of lamps) { disc(ctx, glow("#ffb765"), x, y, 120, .2); disc(ctx, glow("#fff0cc"), x, y, 12, .9); }
    beams(ctx, .22);
    for (const c of lit) {
      disc(ctx, glow("#ff2a2a"), c.x - Math.cos(c.a) * 24, c.y - Math.sin(c.a) * 24, 17, .5);
      if (c.cop) disc(ctx, glow(blink(c) ? "#ff2040" : "#2f6bff"), c.x, c.y, 100, .3);
    }
    for (const p of boxes) disc(ctx, glow(p.kind === "cash" ? "#3fe08a" : p.kind === "fix" ? "#ff6a6a" : "#4ea8ff"), p.x, p.y, 34, .35 + Math.sin(p.t * 3.5) * .1);
    for (const p of parts) {
      const q = fade(p);
      if (p.type === "fire") disc(ctx, flame, p.x, p.y, p.r * (1.7 - q * .5), q);
      else if (p.type === "jet") disc(ctx, glow("#5ab4ff"), p.x, p.y, p.r * 1.7, q);
      else if (p.type === "glow") disc(ctx, glow(p.c), p.x, p.y, p.r, q);
      else if (p.type === "spark") disc(ctx, glow("#ffd27a"), p.x, p.y, p.r * 3, q);
      else if (p.type === "ring") { ctx.globalAlpha = q * .7; ctx.strokeStyle = "#ffcf8a"; ctx.lineWidth = 10 * q; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - q) + 12, 0, TAU); ctx.stroke(); }
    }
    ctx.globalAlpha = 1; ctx.strokeStyle = "#ffe9a8"; ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.beginPath();
    for (const s of shots) { ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * .03, s.y - s.vy * .03); }
    ctx.stroke(); ctx.globalCompositeOperation = "source-over";

    // Trees and buildings lean away from the camera centre, farthest first.
    for (const b of seen) for (const t of b.trees) { const k = 1.07, r = t.crown * 1.25; ctx.drawImage(trees[t.v], cam.x + (t.x - cam.x) * k - r, cam.y + (t.y - cam.y) * k - r, r * 2, r * 2); }
    const tall = [];
    for (const b of seen) for (const r of b.rects) tall.push([r, Math.hypot(r.x + r.w / 2 - cam.x, r.y + r.h / 2 - cam.y)]);
    tall.sort((a, b) => b[1] - a[1]).forEach(t => building(t[0]));

    ctx.font = "800 17px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round";
    for (const p of popups) {
      ctx.globalAlpha = clamp(p.t * 2, 0, 1); ctx.strokeStyle = "rgba(0,0,0,.75)"; ctx.lineWidth = 4; ctx.strokeText(p.s, p.x, p.y - 28); ctx.fillStyle = "#fff"; ctx.fillText(p.s, p.x, p.y - 28);
    }
    ctx.globalAlpha = 1;
    const near = !ride && !ending && nearestCar();
    if (near) { ctx.strokeStyle = "#ffd25e"; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(near.x, near.y, 34, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
    if (flash > .02) { ctx.fillStyle = `rgba(220,20,30,${flash * .35})`; ctx.fillRect(0, 0, W, H); }
    // Edge markers for police you can't see yet.
    if (state === "play") for (const c of cops) {
      if (c.dead) continue;
      const px = (c.x - cam.x) * Z, py = (c.y - cam.y) * Z, m = Math.max(Math.abs(px) / (W / 2 - 18), Math.abs(py) / (H / 2 - 18));
      if (m <= 1.05 || m > 3) continue;
      ctx.fillStyle = blink(c) ? "#ff3b4e" : "#4d83ff"; ctx.beginPath(); ctx.arc(W / 2 + px / m, H / 2 + py / m, 7, 0, TAU); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }

  // ---------- sound (made in the browser, starts on first click) ----------
  const sound = (() => {
    let ac, master, eng, engG, sir, sirG, noise, last = 0;
    const burst = (rate, gain, freq, len) => {
      if (!ac) return;
      const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(), t = ac.currentTime;
      s.buffer = noise; s.playbackRate.value = rate; f.type = "lowpass"; f.frequency.value = freq;
      g.gain.setValueAtTime(Math.max(.002, gain), t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(t + len);
    };
    const tone = (type, a, b, gain, len) => {
      if (!ac) return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type;
      o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len * .4);
      g.gain.setValueAtTime(Math.max(.002, gain), t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + len);
    };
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
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      },
      tick() {
        if (!ac) return;
        const on = state === "play", t = ac.currentTime;
        engG.gain.setTargetAtTime(on && ride && !ending ? .16 : 0, t, .08);
        let near = 1e9;
        if (on) {
          if (ride) eng.frequency.setTargetAtTime(45 + Math.hypot(ride.vx, ride.vy) * .2, t, .06);
          for (const c of cops) if (!c.dead) near = Math.min(near, dist(c, player));
          sir.frequency.setTargetAtTime(720 + Math.sin(time * 5) * 230, t, .03);
        }
        sirG.gain.setTargetAtTime(on ? clamp(1 - near / 900, 0, 1) * .05 : 0, t, .1);
      },
      crash(force) { if (!ac || ac.currentTime - last < .07) return; last = ac.currentTime; burst(rand(.5, .9), clamp(force / 600, .1, .7), 2600, .28); },
      shot(v) { burst(1.5, .4 * v, 3800, .12); tone("square", 240, 60, .1 * v, .1); },
      ping() { tone("triangle", 1900, 900, .06, .1); },
      boom(v) { burst(.35, .95 * v, 900, .95); tone("sine", 110, 30, .6 * v, .7); },
      door() { burst(.6, .3, 700, .1); },
      coin() { tone("square", 880, 1320, .06, .2); },
      mute(m) { if (master) master.gain.value = m ? 0 : .5; }
    };
  })();

  // ---------- screens ----------
  const fmt = n => Math.floor(n).toLocaleString("en-US");
  const touchy = matchMedia("(hover:none),(pointer:coarse)").matches;
  const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  function hud() {
    set("score", fmt(score)); set("cash", "$" + fmt(save.cash)); set("stars", "★".repeat(level) + "☆".repeat(5 - level));
    $("stars").setAttribute("aria-label", "Wanted level " + level + " of 5");
    const bar = (id, v) => { $(id).style.width = clamp(v, 0, 100) + "%"; $(id).style.background = v < 30 ? "#ff5d5d" : v < 55 ? "#ffb84d" : "#58d68d"; };
    bar("mehp", me.hp); bar("hp", ride ? ride.hp : 0);
    $("carrow").style.opacity = ride ? 1 : .35; $("bo").style.width = boost + "%"; set("bolabel", ride ? "Boost" : "Stamina");
    $("bust").style.opacity = bust > .05 ? 1 : 0; $("bustbar").style.width = bust * 100 + "%";
    const near = ride ? null : nearestCar(), burning = ride && ride.hp < 18;
    let tip = "";
    if (state === "play" && !ending) {
      if (burning) tip = "Your car is on fire! " + (touchy ? "Tap Get out" : "Press Space to get out");
      else if (ride && ride.hp < 38) tip = "Car badly damaged. Find another one!";
      else if (near) tip = (touchy ? "Tap Get in" : "Press Space to get in") + (near.cop ? " the police car" : "");
      else if (!ride) tip = "Run! Find a car to take.";
    }
    set("tip", tip); $("tip").className = burning ? "hot" : "";
    stage.classList.toggle("foot", !ride); set("swap", ride ? "Get out" : "Get in"); $("swap").style.opacity = ride || near ? 1 : .45;
  }
  function garage() {
    const g = $("garage"); g.textContent = "";
    CARS.forEach((c, i) => {
      const own = save.owned.includes(i), b = document.createElement("button");
      b.type = "button"; b.className = "carbtn" + (save.car === i ? " on" : "");
      b.disabled = !own && save.cash < c.cost; b.setAttribute("aria-pressed", String(save.car === i));
      const pic = document.createElement("canvas"); pic.width = 288; pic.height = 176; pic.getContext("2d").drawImage(carSprite(c.kind, c.color, false), 0, 0);
      const n = document.createElement("b"); n.textContent = c.name;
      const s = document.createElement("span"); s.textContent = save.car === i ? "Selected" : own ? "Owned" : "$" + c.cost;
      b.append(pic, n, s);
      b.onclick = () => {
        if (!own) { save.cash -= c.cost; save.owned.push(i); }
        save.car = i; persist(); reset(); hud(); draw(); garage(); g.children[i].focus();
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
  function release() {
    for (const o of [keys, touch]) for (const k in o) o[k] = k === "mx" || k === "my" ? 0 : false;
    document.querySelectorAll(".pad.down").forEach(p => p.classList.remove("down")); $("knob").style.transform = "";
  }
  function play() {
    sound.start();
    if (state !== "pause") reset();
    release(); state = "play"; $("panel").hidden = true; $("pause").hidden = false; stage.classList.add("playing");
    $("go").blur(); lastT = performance.now(); acc = 0;
  }
  function pause() { if (state !== "play") return; state = "pause"; release(); screen("Paused", "The cops are waiting too.", "Keep playing", false); }
  function over(how) {
    state = "over"; release();
    const s = Math.floor(score), rec = s > save.best;
    if (rec) save.best = s;
    persist(); hud();
    screen({ busted: "Busted!", wrecked: "Your car blew up!", shot: "You're down!" }[how],
      (rec ? "New best! " : "") + fmt(s) + " points in " + Math.floor(time) + "s. Police wrecked: " + wrecks + ". Cars taken: " + stolen + ". Cash: $" + runCash + ".", "Try again", true);
  }

  // ---------- input ----------
  const MAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowDown: "brake", KeyS: "brake", ShiftLeft: "boost", ShiftRight: "boost", ArrowUp: "up", KeyW: "up" };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "KeyM" && !e.repeat) { mute(); return; }
    if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) { if (state === "play") pause(); else if (state === "pause") play(); return; }
    if (state !== "play") return;
    if (e.code === "Space" || e.code === "KeyE" || e.code === "KeyF") { e.preventDefault(); if (!e.repeat) swap(); }
    else if (MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); }
  });
  addEventListener("keyup", e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
  document.querySelectorAll(".pad[data-k]").forEach(p => {
    const hold = v => e => { e.preventDefault(); touch[p.dataset.k] = v && state === "play"; p.classList.toggle("down", v); };
    p.addEventListener("pointerdown", e => { p.setPointerCapture(e.pointerId); hold(true)(e); });
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) p.addEventListener(n, hold(false));
  });
  $("swap").addEventListener("pointerdown", e => { e.preventDefault(); swap(); });
  const stick = $("stick");
  const aim = e => {
    const r = stick.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, d = Math.hypot(x, y) || 1, m = Math.min(1, d / 46);
    touch.mx = x / d * m; touch.my = y / d * m; $("knob").style.transform = `translate(${touch.mx * 40}px,${touch.my * 40}px)`;
  };
  const letGo = () => { touch.mx = touch.my = 0; $("knob").style.transform = ""; };
  stick.addEventListener("pointerdown", e => { e.preventDefault(); stick.setPointerCapture(e.pointerId); aim(e); });
  stick.addEventListener("pointermove", e => { if (stick.hasPointerCapture(e.pointerId)) aim(e); });
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) stick.addEventListener(n, letGo);
  document.querySelector(".pads").addEventListener("contextmenu", e => e.preventDefault());
  function mute() { save.mute = !save.mute; persist(); sound.mute(save.mute); label(); }
  function label() { $("mute").textContent = save.mute ? "Sound off" : "Sound on"; }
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
  screen("Blue Light Getaway", "Outrun the police. When your car is nearly wrecked, get out and take another one before it blows up.", "Start driving", true);
  requestAnimationFrame(frame);

  // Local play-testing only.
  if (location.hostname === "localhost") window.__getaway = {
    step, draw, hud, keys, touch, swap, solidAt, play, hurtRide, hurtMe, nearestCar,
    get s() { return { state, time, score, level, wrecks, stolen, bust, boost, runCash, ending, me, ride, player, cops, cars, officers, shots, parts, pickups }; }
  };
})();
