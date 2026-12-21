// Stack Drop: an original falling-block puzzle game for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);

  const COLS = 10, ROWS = 20, HIDDEN = 2;
  const SHAPES = {
    I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
    S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]]
  };
  const COLORS = { I: "#38d9f5", O: "#ffd43b", T: "#b06cff", S: "#51e07a", Z: "#ff5468", J: "#4f7dff", L: "#ff9d3a" };
  // Wall kicks: the offsets tried when a rotation is blocked (the standard set used by modern block games).
  const KICK = {
    "01": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], "10": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "12": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], "21": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "23": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], "32": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "30": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], "03": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
  };
  const KICK_I = {
    "01": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]], "10": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    "12": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]], "21": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    "23": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]], "32": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    "30": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]], "03": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
  };
  function cells(k, rot) {
    const n = k === "I" || k === "O" ? 4 : 3;
    if (k === "O") return SHAPES.O.slice();
    return SHAPES[k].map(([x, y]) => { for (let i = 0; i < rot; i++) [x, y] = [n - 1 - y, x]; return [x, y]; });
  }

  const STORE = "kliento.stackdrop.v1";
  let save = { best: 0, bestLines: 0, muted: false, ghost: true };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let state = "menu", grid, cur, bag, next, hold, held, score, lines, level, combo, b2b, fallT, lockT, lockMoves, clearing, parts, texts, shake, flashRows, time, lowest;

  // ---------- rules ----------
  function reset() {
    grid = Array.from({ length: ROWS + HIDDEN }, () => new Array(COLS).fill(null));
    bag = []; next = []; hold = null; held = false;
    score = 0; lines = 0; level = 1; combo = -1; b2b = false; fallT = 0; lockT = 0; lockMoves = 0;
    clearing = null; parts = []; texts = []; shake = 0; time = 0;
    while (next.length < 5) next.push(draw7());
    spawn();
  }
  function draw7() {
    if (!bag.length) { bag = Object.keys(SHAPES); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
    return bag.pop();
  }
  function spawn(k) {
    k = k || next.shift(); if (next.length < 5) next.push(draw7());
    cur = { k, rot: 0, x: k === "O" ? 3 : 3, y: k === "I" ? 0 : 0 };
    lockT = 0; lockMoves = 0; fallT = 0; lowest = cur.y;
    if (!fits(cur.x, cur.y, cur.rot)) { gameOver(); return; }
    // Spawn a row lower if there's room, so the piece is visible straight away.
    if (fits(cur.x, cur.y + 1, cur.rot)) cur.y++;
  }
  function fits(x, y, rot, k = cur.k) {
    for (const [cx, cy] of cells(k, rot)) {
      const gx = x + cx, gy = y + cy;
      if (gx < 0 || gx >= COLS || gy >= ROWS + HIDDEN) return false;
      if (gy >= 0 && grid[gy][gx]) return false;
    }
    return true;
  }
  const gravity = () => Math.pow(.8 - (level - 1) * .007, level - 1);
  function move(dx) {
    if (!cur || clearing) return false;
    if (fits(cur.x + dx, cur.y, cur.rot)) { cur.x += dx; touched(); sound.move(); return true; }
    return false;
  }
  function rotate(dir) {
    if (!cur || clearing || cur.k === "O") return;
    const to = (cur.rot + dir + 4) % 4, table = cur.k === "I" ? KICK_I : KICK;
    for (const [kx, ky] of table["" + cur.rot + to]) {
      // The kick tables use y-up; our grid is y-down.
      if (fits(cur.x + kx, cur.y - ky, to)) { cur.x += kx; cur.y -= ky; cur.rot = to; touched(); sound.rotate(); return; }
    }
  }
  // Moving or rotating on the ground buys a little more time before the piece locks, up to a limit.
  function touched() { if (!fits(cur.x, cur.y + 1, cur.rot) && lockMoves < 15) { lockT = 0; lockMoves++; } }
  function soft() {
    if (!cur || clearing) return;
    if (fits(cur.x, cur.y + 1, cur.rot)) { cur.y++; score += 1; fallT = 0; }
  }
  function hard() {
    if (!cur || clearing) return;
    let n = 0; while (fits(cur.x, cur.y + 1, cur.rot)) { cur.y++; n++; }
    score += n * 2;
    // A streak of light down the column the piece fell through.
    for (const [cx, cy] of cells(cur.k, cur.rot)) for (let i = 0; i < 6; i++) parts.push({ x: cur.x + cx + Math.random(), y: cur.y + cy - HIDDEN - Math.random() * n, vx: 0, vy: rand(-2, -6), t: rand(.2, .4), c: COLORS[cur.k], s: .12 });
    shake = Math.min(6, 2 + n * .25); sound.drop();
    lock();
  }
  function doHold() {
    if (!cur || clearing || held) return;
    const k = cur.k;
    if (hold) { const h = hold; hold = k; spawn(h); } else { hold = k; spawn(); }
    held = true; sound.hold();
  }
  function lock() {
    let above = true;
    for (const [cx, cy] of cells(cur.k, cur.rot)) { const gy = cur.y + cy; if (gy >= HIDDEN) above = false; if (gy >= 0) grid[gy][cur.x + cx] = cur.k; }
    const tspin = cur.k === "T" && lastWasRotate && corners() >= 3;
    cur = null; held = false;
    if (above) { gameOver(); return; }
    const full = [];
    for (let y = 0; y < ROWS + HIDDEN; y++) if (grid[y].every(Boolean)) full.push(y);
    if (full.length) {
      clearing = { rows: full, t: 0 };
      const n = full.length, base = [0, 100, 300, 500, 800][n], big = n === 4 || tspin;
      combo++;
      let pts = (tspin ? [400, 800, 1200, 1600][n] : base) * level;
      if (big && b2b) pts = Math.round(pts * 1.5);
      if (combo > 0) pts += 50 * combo * level;
      score += pts; b2b = big;
      const label = (tspin ? "T-spin " : "") + ["", "Single", "Double", "Triple", "Quad!"][n];
      texts.push({ s: label, sub: "+" + pts + (combo > 0 ? "  combo ×" + combo : ""), t: 1.4 });
      for (const y of full) for (let x = 0; x < COLS; x++) for (let i = 0; i < 4; i++)
        parts.push({ x: x + Math.random(), y: y - HIDDEN + Math.random(), vx: rand(-6, 6), vy: rand(-8, 2), t: rand(.5, 1), c: COLORS[grid[y][x]], s: rand(.08, .2), g: true });
      flashRows = full; shake = 3 + n * 2;
      n === 4 ? sound.quad() : sound.clear(n);
    } else {
      combo = -1; sound.lock(); spawn();
    }
  }
  let lastWasRotate = false;
  function corners() {
    let n = 0;
    for (const [dx, dy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) { const x = cur.x + dx, y = cur.y + dy; if (x < 0 || x >= COLS || y >= ROWS + HIDDEN || (y >= 0 && grid[y][x])) n++; }
    return n;
  }
  function finishClear() {
    const rows = clearing.rows;
    grid = grid.filter((_, y) => !rows.includes(y));
    while (grid.length < ROWS + HIDDEN) grid.unshift(new Array(COLS).fill(null));
    lines += rows.length;
    const lv = Math.floor(lines / 10) + 1;
    if (lv > level) { level = lv; texts.push({ s: "Level " + level, sub: "Faster!", t: 1.6, lv: true }); sound.level(); }
    clearing = null; spawn();
  }

  // ---------- step ----------
  function step(dt) {
    time += dt;
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; if (p.g) p.vy += 18 * dt; p.t -= dt; }
    parts = parts.filter(p => p.t > 0);
    for (const t of texts) t.t -= dt;
    texts = texts.filter(t => t.t > 0);
    shake = Math.max(0, shake - dt * 25);
    if (clearing) { clearing.t += dt; if (clearing.t > .32) finishClear(); return; }
    if (!cur) return;
    repeat(dt);
    const g = held_soft() ? Math.min(gravity(), .03) : gravity();
    if (fits(cur.x, cur.y + 1, cur.rot)) {
      fallT += dt; lockT = 0;
      while (fallT >= g && fits(cur.x, cur.y + 1, cur.rot)) { fallT -= g; cur.y++; if (held_soft()) score++; if (cur.y > lowest) { lowest = cur.y; lockMoves = 0; } }
    } else {
      lockT += dt;
      if (lockT > .5) lock();
    }
  }

  // ---------- input with auto-repeat ----------
  const keys = {}, rep = { dir: 0, t: 0 }, touchSoft = { on: false };
  const held_soft = () => keys.ArrowDown || keys.KeyS || touchSoft.on;
  function repeat(dt) {
    const d = (keys.ArrowRight || keys.KeyD || pad.r ? 1 : 0) - (keys.ArrowLeft || keys.KeyA || pad.l ? 1 : 0);
    if (d !== rep.dir) { rep.dir = d; rep.t = 0; if (d) { move(d); lastWasRotate = false; } return; }
    if (!d) return;
    rep.t += dt;
    // A short pause, then fast sliding.
    while (rep.t > .17) { rep.t -= .045; if (!move(d)) { rep.t = .17; break; } lastWasRotate = false; }
  }
  const pad = { l: false, r: false };
  const act = {
    rotR() { rotate(1); lastWasRotate = true; }, rotL() { rotate(-1); lastWasRotate = true; },
    hard() { hard(); }, hold() { doHold(); }
  };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code;
    if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "Space"].includes(c)) e.preventDefault();
    if (state !== "play") {
      if (!e.repeat && (c === "Enter" || c === "Space") && document.activeElement !== $("go")) play();
      else if (!e.repeat && (c === "KeyP" || c === "Escape") && state === "pause") play();
      return;
    }
    keys[c] = true;
    if (e.repeat) return;
    if (c === "ArrowUp" || c === "KeyX" || c === "KeyW") act.rotR();
    else if (c === "KeyZ" || c === "ControlLeft" || c === "KeyQ") act.rotL();
    else if (c === "Space") act.hard();
    else if (c === "KeyC" || c === "ShiftLeft" || c === "ShiftRight") act.hold();
    else if (c === "KeyP" || c === "Escape") pause();
    else if (c === "KeyM") mute();
    else if (c === "KeyG") { save.ghost = !save.ghost; persist(); }
  });
  addEventListener("keyup", e => { keys[e.code] = false; });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; pad.l = pad.r = false; touchSoft.on = false; pause(); });
  // On-screen pad for phones.
  document.querySelectorAll("[data-a]").forEach(b => {
    const a = b.dataset.a;
    const down = e => {
      e.preventDefault(); if (state !== "play") return; b.classList.add("down");
      if (a === "l" || a === "r") pad[a] = true; else if (a === "soft") touchSoft.on = true; else act[a]();
    };
    const up = () => { b.classList.remove("down"); if (a === "l" || a === "r") pad[a] = false; if (a === "soft") touchSoft.on = false; };
    b.addEventListener("pointerdown", down);
    for (const n of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(n, up);
  });
  // Gestures on the board: tap to rotate, drag sideways to move, flick down to drop.
  const gest = { id: null };
  cv.addEventListener("pointerdown", e => {
    if (state !== "play" || e.pointerType === "mouse") return;
    Object.assign(gest, { id: e.pointerId, x0: e.clientX, y0: e.clientY, lx: e.clientX, t0: performance.now(), moved: false, ly: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch (err) { }
  });
  cv.addEventListener("pointermove", e => {
    if (e.pointerId !== gest.id) return;
    const step = Math.max(18, cell * .9);
    while (e.clientX - gest.lx > step) { move(1); gest.lx += step; gest.moved = true; }
    while (gest.lx - e.clientX > step) { move(-1); gest.lx -= step; gest.moved = true; }
    while (e.clientY - gest.ly > step) { soft(); gest.ly += step; gest.moved = true; }
  });
  cv.addEventListener("pointerup", e => {
    if (e.pointerId !== gest.id) return;
    gest.id = null;
    const dt = performance.now() - gest.t0, dy = e.clientY - gest.y0, dx = e.clientX - gest.x0;
    if (dy > 60 && dt < 250 && Math.abs(dy) > Math.abs(dx) * 1.5) act.hard();
    else if (dy < -60 && dt < 300) act.hold();
    else if (!gest.moved && dt < 300) act.rotR();
  });
  cv.addEventListener("pointercancel", () => { gest.id = null; });

  // ---------- drawing ----------
  let W = 0, H = 0, dpr = 1, cell = 24, BX = 0, BY = 0, tiles = {}, side = 4.6, compact = false;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    compact = W < 560;
    side = compact ? 3.6 : 5.2;
    cell = Math.floor(Math.min((H - 24) / (ROWS + .6), (W - 16) / (COLS + side * 2 + .8)));
    BX = Math.round((W - COLS * cell) / 2); BY = Math.round((H - ROWS * cell) / 2);
    // Pre-render a glossy tile for each colour.
    tiles = {};
    for (const k in COLORS) tiles[k] = tile(COLORS[k], cell);
    tiles.ghost = null;
  }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255;
    const m = v => clamp(Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f), 0, 255);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }
  function tile(col, s) {
    const c = document.createElement("canvas"); c.width = c.height = Math.max(1, Math.round(s * dpr));
    const g = c.getContext("2d"); g.scale(dpr, dpr);
    const e = Math.max(2, s * .14);
    g.fillStyle = shade(col, -.35); g.fillRect(0, 0, s, s);
    g.fillStyle = shade(col, .35); g.beginPath(); g.moveTo(0, 0); g.lineTo(s, 0); g.lineTo(s - e, e); g.lineTo(e, e); g.lineTo(e, s - e); g.lineTo(0, s); g.fill();
    const gr = g.createLinearGradient(0, e, 0, s - e); gr.addColorStop(0, shade(col, .12)); gr.addColorStop(1, shade(col, -.12));
    g.fillStyle = gr; g.fillRect(e, e, s - e * 2, s - e * 2);
    g.fillStyle = "rgba(255,255,255,.28)"; g.fillRect(e, e, (s - e * 2) * .55, Math.max(1, s * .08));
    g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1; g.strokeRect(.5, .5, s - 1, s - 1);
    return c;
  }
  function drawCell(k, x, y, s = cell, alpha = 1) {
    ctx.globalAlpha = alpha; ctx.drawImage(tiles[k], x, y, s, s); ctx.globalAlpha = 1;
  }
  function panel(x, y, w, h, title) {
    ctx.fillStyle = "rgba(14,16,26,.85)"; ctx.strokeStyle = "rgba(140,150,200,.25)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 10) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#9aa3c0"; ctx.font = `700 ${Math.max(10, cell * .45)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.fillText(title, x + w / 2, y + cell * .7);
  }
  function mini(k, cx, cy, s, alpha = 1) {
    const cs = cells(k, 0), xs = cs.map(c => c[0]), ys = cs.map(c => c[1]);
    const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
    for (const [x, y] of cs) drawCell(k, cx + (x - Math.min(...xs) - w / 2) * s, cy + (y - Math.min(...ys) - h / 2) * s, s, alpha);
  }
  function ghostY() { let y = cur.y; while (fits(cur.x, y + 1, cur.rot)) y++; return y; }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Background: slow drifting coloured light.
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0b0d1a"); bg.addColorStop(1, "#141027"); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      const x = W * (.5 + .4 * Math.sin(time * .1 + i * 1.7)), y = H * (.5 + .4 * Math.cos(time * .08 + i * 2.3)), r = Math.max(W, H) * .35;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, Object.values(COLORS)[i * 2] + "16"); g.addColorStop(1, "#00000000"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.translate(rand(-shake, shake) * .3, shake * .5);
    // Board well.
    ctx.fillStyle = "rgba(5,6,14,.92)"; ctx.fillRect(BX - 3, BY - 3, COLS * cell + 6, ROWS * cell + 6);
    ctx.strokeStyle = "rgba(160,170,255,.35)"; ctx.lineWidth = 2; ctx.strokeRect(BX - 3, BY - 3, COLS * cell + 6, ROWS * cell + 6);
    ctx.strokeStyle = "rgba(255,255,255,.04)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 1; x < COLS; x++) { ctx.moveTo(BX + x * cell + .5, BY); ctx.lineTo(BX + x * cell + .5, BY + ROWS * cell); }
    for (let y = 1; y < ROWS; y++) { ctx.moveTo(BX, BY + y * cell + .5); ctx.lineTo(BX + COLS * cell, BY + y * cell + .5); }
    ctx.stroke();
    // Locked blocks.
    for (let y = HIDDEN; y < ROWS + HIDDEN; y++) for (let x = 0; x < COLS; x++) {
      const k = grid[y][x]; if (!k) continue;
      const px = BX + x * cell, py = BY + (y - HIDDEN) * cell;
      if (clearing && clearing.rows.includes(y)) {
        const f = clearing.t / .32;
        ctx.fillStyle = `rgba(255,255,255,${1 - f})`; ctx.fillRect(px, py + cell * f * .5, cell, cell * (1 - f));
      } else drawCell(k, px, py);
    }
    // Danger glow when the stack is near the top.
    let top = ROWS + HIDDEN; for (let y = 0; y < ROWS + HIDDEN; y++) if (grid[y].some(Boolean)) { top = y; break; }
    if (top - HIDDEN < 5 && state === "play") { const a = (1 - (top - HIDDEN) / 5) * (.25 + .15 * Math.sin(time * 6)); const g = ctx.createLinearGradient(0, BY, 0, BY + cell * 6); g.addColorStop(0, `rgba(255,60,80,${a})`); g.addColorStop(1, "rgba(255,60,80,0)"); ctx.fillStyle = g; ctx.fillRect(BX, BY, COLS * cell, cell * 6); }
    if (cur) {
      if (save.ghost) {
        const gy = ghostY();
        for (const [cx, cy] of cells(cur.k, cur.rot)) {
          const y = gy + cy - HIDDEN; if (y < 0) continue;
          ctx.strokeStyle = COLORS[cur.k]; ctx.globalAlpha = .55; ctx.lineWidth = 2; ctx.strokeRect(BX + (cur.x + cx) * cell + 2, BY + y * cell + 2, cell - 4, cell - 4);
          ctx.globalAlpha = .1; ctx.fillStyle = COLORS[cur.k]; ctx.fillRect(BX + (cur.x + cx) * cell + 2, BY + y * cell + 2, cell - 4, cell - 4); ctx.globalAlpha = 1;
        }
      }
      // Pieces about to lock fade slightly, so you can see the timer.
      const fade = fits(cur.x, cur.y + 1, cur.rot) ? 1 : 1 - lockT * .5;
      for (const [cx, cy] of cells(cur.k, cur.rot)) { const y = cur.y + cy - HIDDEN; if (y >= 0) drawCell(cur.k, BX + (cur.x + cx) * cell, BY + y * cell, cell, fade); }
    }
    // Particles.
    ctx.globalCompositeOperation = "lighter";
    for (const p of parts) { ctx.globalAlpha = clamp(p.t * 2, 0, 1); ctx.fillStyle = p.c; const s = p.s * cell; ctx.fillRect(BX + p.x * cell - s / 2, BY + p.y * cell - s / 2, s, s); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    // Side panels: hold on the left, the next pieces on the right.
    const pw = side * cell - cell * .4, lx = BX - side * cell - cell * .2, rx = BX + COLS * cell + cell * .6;
    panel(lx, BY, pw, cell * 3.4, "HOLD");
    if (hold) mini(hold, lx + pw / 2, BY + cell * 2.1, cell * (compact ? .6 : .8), held ? .35 : 1);
    const nn = compact ? 3 : 5;
    panel(rx, BY, pw, cell * (1.3 + nn * 2.3), "NEXT");
    for (let i = 0; i < nn; i++) mini(next[i], rx + pw / 2, BY + cell * (2.2 + i * 2.3), cell * (i ? (compact ? .5 : .65) : (compact ? .62 : .8)));
    // Stats under the hold box.
    const sy = BY + cell * 4.2, fs = Math.max(11, cell * .5);
    const stat = (label, val, y) => { ctx.textAlign = "left"; ctx.fillStyle = "#9aa3c0"; ctx.font = `700 ${fs * .8}px system-ui,sans-serif`; ctx.fillText(label, lx + 4, y); ctx.fillStyle = "#fff"; ctx.font = `800 ${fs * 1.3}px system-ui,sans-serif`; ctx.fillText(val, lx + 4, y + fs * 1.4); };
    stat("SCORE", score.toLocaleString(), sy);
    stat("LEVEL", level, sy + fs * 3.4);
    stat("LINES", lines, sy + fs * 6.8);
    if (save.best) stat("BEST", save.best.toLocaleString(), sy + fs * 10.2);
    // Line-clear and level messages.
    ctx.textAlign = "center";
    texts.forEach((t, i) => {
      const a = clamp(t.t * 1.5, 0, 1), y = BY + ROWS * cell * .38 + i * cell * 2.4 - (1.4 - t.t) * cell * .8;
      ctx.globalAlpha = a; ctx.font = `900 ${cell * (t.lv ? 1.3 : 1.1)}px system-ui,sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.strokeText(t.s, BX + COLS * cell / 2, y);
      ctx.fillStyle = t.lv ? "#7ce0ff" : t.s.includes("Quad") || t.s.includes("T-spin") ? "#ffd43b" : "#fff"; ctx.fillText(t.s, BX + COLS * cell / 2, y);
      ctx.font = `700 ${cell * .55}px system-ui,sans-serif`; ctx.fillStyle = "#dfe3ea"; ctx.fillText(t.sub, BX + COLS * cell / 2, y + cell * .8);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ---------- screens ----------
  function screen(title, text, btn) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = save.best ? "Best: " + save.best.toLocaleString() + " points · most lines: " + save.bestLines : "";
    $("panel").hidden = false; $("pause").hidden = true; $("stage").classList.remove("playing"); $("go").focus({ preventScroll: true });
  }
  function play() {
    if (state === "menu" || state === "over") reset();
    state = "play"; $("panel").hidden = true; $("pause").hidden = false; $("stage").classList.add("playing"); sound.wake(); last = performance.now();
  }
  function pause() { if (state === "play") { state = "pause"; screen("Paused", "Take your time.", "Keep stacking"); } }
  function gameOver() {
    state = "over"; cur = null; sound.over();
    const rec = score > save.best;
    if (rec) save.best = score;
    save.bestLines = Math.max(save.bestLines, lines); persist();
    setTimeout(() => screen("Stacked out!", (rec ? "New best! " : "") + score.toLocaleString() + " points, " + lines + " lines, level " + level + ".", "Play again"), 500);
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
    return {
      wake,
      move() { tone(320, .03, "square", .02); }, rotate() { tone(520, .05, "triangle", .05); }, hold() { tone(400, .1, "sine", .08, 600); },
      lock() { tone(150, .08, "triangle", .1); }, drop() { tone(220, .12, "triangle", .14, 90); },
      clear(n) { [523, 659, 784].slice(0, n).forEach((f, i) => tone(f, .18, "triangle", .1, 0, i * .06)); },
      quad() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, .25, "square", .06, 0, i * .07)); },
      level() { [440, 554, 659, 880].forEach((f, i) => tone(f, .2, "sine", .1, 0, i * .09)); },
      over() { [392, 330, 262, 196].forEach((f, i) => tone(f, .3, "triangle", .12, 0, i * .18)); }
    };
  })();
  function mute() { save.muted = !save.muted; persist(); $("mute").textContent = save.muted ? "Sound off" : "Sound on"; }
  $("mute").textContent = save.muted ? "Sound off" : "Sound on";
  $("mute").addEventListener("click", mute);
  $("go").addEventListener("click", play);
  $("pause").addEventListener("click", pause);
  addEventListener("resize", resize);

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (state === "play") step(dt); else { time += dt; for (const p of parts) p.t -= dt; parts = parts.filter(p => p.t > 0); }
    draw();
    requestAnimationFrame(frame);
  }
  resize(); reset();
  screen("Stack Drop", "Slide and spin the falling blocks to fill whole rows. Full rows clear and score points; clear four at once for a big bonus. It speeds up every 10 lines.", "Start");
  requestAnimationFrame(frame);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__stack = { step, reset, move, rotate, hard, soft, doHold, fits, cells, play, get s() { return { state, grid, cur, next, hold, score, lines, level, clearing }; } };
})();
