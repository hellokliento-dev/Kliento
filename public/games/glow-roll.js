// Glow Roll: an original endless downhill ball game for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const irand = (a, b) => Math.floor(rand(a, b + 1));

  // World units: a lane is LW wide, a row is L long. The ball rolls toward +z, and the track falls away in y.
  const L = 2, LW = 1.3, R = .36, G = 32, AHEAD = 170, GATE = 500;
  const speedAt = z => Math.min(46, 15 + z * .011);

  const THEMES = [
    { name: "Emerald", edge: [57, 255, 136], top: [5, 20, 12], skyA: [2, 6, 5], skyB: [10, 40, 26], sun: [140, 255, 190] },
    { name: "Ice", edge: [60, 220, 255], top: [4, 14, 24], skyA: [2, 4, 10], skyB: [12, 30, 60], sun: [150, 230, 255] },
    { name: "Magenta", edge: [255, 70, 210], top: [22, 5, 22], skyA: [8, 2, 10], skyB: [48, 10, 52], sun: [255, 150, 230] },
    { name: "Amber", edge: [255, 170, 50], top: [24, 12, 4], skyA: [10, 4, 2], skyB: [60, 24, 8], sun: [255, 210, 120] },
    { name: "Violet", edge: [150, 110, 255], top: [10, 6, 26], skyA: [4, 2, 12], skyB: [26, 16, 64], sun: [205, 180, 255] }
  ];
  const STORE = "kliento.glowroll.v1";
  let save = { best: 0, bestGems: 0, muted: false };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let state = "menu", rows, gems, gz, gy, gcx, gw, slope, ball, cam, deadT, parts, popups, nextMile, flashT, clock, got, combo, comboT;
  const keys = { l: false, r: false }, touch = { l: false, r: false };

  // ---------- track ----------
  function addRow(o = {}) {
    const y0 = gy, y1 = y0 + (o.rise !== undefined ? o.rise : -slope * L);
    const r = { z0: gz, y0, y1, cx: gcx, w: gw, t: o.gap ? null : new Array(gw).fill(1), b: [], mv: [], ramp: !!o.ramp, gate: Math.floor(gz / GATE) !== Math.floor((gz + L) / GATE) && gz > 0 };
    rows.push(r); gz += L; gy = y1; return r;
  }
  const plain = n => { for (let i = 0; i < n; i++) addRow(); };
  const laneX = (r, j) => r.cx - r.w * LW / 2 + j * LW;
  const gem = (x, y, z) => gems.push({ x, y, z, got: false, spin: Math.random() * 6 });
  function section() {
    const v = speedAt(gz), hard = clamp(gz / 2600, 0, 1), sp = Math.ceil(v * .7 / L) + 1, lead = () => plain(Math.ceil(sp * .6));
    const roll = Math.random();
    if (roll < .12) { // width change
      gw = irand(hard > .45 ? 2 : 3, hard > .7 ? 5 : 6); plain(3);
    } else if (roll < .26) { // drift sideways, with a line of gems to follow
      const n = irand(6, 12), total = (Math.random() < .5 ? -1 : 1) * rand(2, 4.5) * LW, j = irand(0, gw - 1);
      for (let i = 0; i < n; i++) { gcx += total / n; const r = addRow(); if (i % 2) gem(laneX(r, j) + LW / 2, r.y0 + .55, r.z0 + L / 2); }
    } else if (roll < .41 && gw >= 3) { // a hole you have to steer around
      const k = Math.ceil(v * .34 / L) + 1, mid = gw >= 5 && Math.random() < .35;
      const keep = clamp(irand(2, gw - 1) - (hard > .6 ? 1 : 0), 1, gw - 1), a = irand(0, gw - keep);
      lead();
      for (let i = 0; i < (mid ? k * 2 : k); i++) {
        const r = addRow();
        for (let j = 0; j < gw; j++) if (mid ? j > 0 && j < gw - 1 : j < a || j >= a + keep) r.t[j] = 0;
        if (!mid && i === (k >> 1)) gem(laneX(r, a + (keep >> 1)) + LW / 2, r.y0 + .55, r.z0 + L / 2);
      }
      plain(sp);
    } else if (roll < .58 && gw >= 2) { // rows of red blocks
      let last = -1;
      lead();
      for (let n = irand(2, 2 + Math.round(hard * 3)); n > 0; n--) {
        const free = gw >= 4 && hard < .6 ? 2 : 1;
        let a; do a = irand(0, gw - free); while (gw - free > 0 && (a === last || last >= 0 && Math.abs(a - last) > 3));
        last = a;
        const r = addRow();
        for (let j = 0; j < gw; j++) if (j < a || j >= a + free) r.b.push(j);
        if (Math.random() < .5) gem(laneX(r, a) + LW * free / 2, r.y0 + .55, r.z0 + L / 2);
        plain(sp);
      }
    } else if (roll < .68 && gz > 300 && gw >= 3) { // blocks that slide across the track
      if (gw < 4) { gw = 4; plain(2); }
      lead();
      // Each one sweeps all but one edge lane, and the free edge swaps sides from one to the next.
      let side = irand(0, 1);
      for (let n = irand(2, 3 + Math.round(hard * 2)); n > 0; n--, side ^= 1) {
        const r = addRow();
        r.mv.push({ c: side + (gw - 2) / 2, amp: (gw - 2) / 2, sp: rand(1, 1.5) + hard * .5, ph: rand(0, 6.3) });
        plain(sp);
      }
    } else if (roll < .8 && gz > 120) { // ramp and jump, with gems along the arc
      plain(1);
      addRow({ rise: .9, ramp: true }); const top = addRow({ rise: .9, ramp: true });
      const vy = .45 * v, drop = 2.5, t = (vy + Math.sqrt(vy * vy + 2 * G * drop)) / G, dist = v * t;
      const g = Math.max(2, Math.floor(dist * .5 / L)), zT = top.z0 + L, yT = top.y1, x = gcx;
      for (let i = 0; i < g; i++) {
        const r = addRow({ gap: true, rise: -drop / g }), zc = r.z0 + L / 2, tt = (zc - zT) / v;
        gem(x, yT + vy * tt - G * tt * tt / 2 + .45, zc);
      }
      gw = Math.max(gw, 4); plain(Math.ceil(dist * 1.3 / L) + 4);
    } else if (roll < .88) { // steep drop
      slope = .42; plain(irand(6, 10)); slope = .18; plain(2);
    } else { // a quiet stretch with a few gems
      const n = irand(5, 9), j = irand(0, gw - 1);
      for (let i = 0; i < n; i++) { const r = addRow(); if (i > 1 && i < n - 1) gem(laneX(r, j) + LW / 2, r.y0 + .55, r.z0 + L / 2); }
    }
  }
  function rowAt(z) { const i = Math.floor((z - rows[0].z0) / L); return rows[clamp(i, 0, rows.length - 1)]; }
  const groundAt = (r, z) => r.y0 + (r.y1 - r.y0) * clamp((z - r.z0) / L, 0, 1);
  function tileAt(r, x) {
    if (!r.t) return false;
    const j = Math.floor((x - laneX(r, 0)) / LW);
    return j >= 0 && j < r.w && r.t[j] === 1;
  }
  // Every block on a row as a lane position, sliding ones included.
  function blocksOf(r, t = clock) {
    const out = r.b.slice();
    for (const m of r.mv) out.push(m.c + m.amp * Math.sin(t * m.sp + m.ph));
    return out;
  }

  // ---------- game ----------
  function reset() {
    rows = []; gems = []; gz = -12; gy = 0; gcx = 0; gw = 5; slope = .18; clock = 0;
    plain(30);
    while (gz < AHEAD) section();
    ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, ground: true, spin: 0, dead: null, trail: [], tick: 0 };
    ball.y = groundAt(rowAt(0), 0);
    cam = { x: 0, y: ball.y + 2.4, roll: 0, shake: 0 };
    deadT = 0; parts = []; popups = []; nextMile = GATE; flashT = 0; got = 0; combo = 0; comboT = 0;
  }
  function burst(x, y, z, n, c, power) {
    for (let i = 0; i < n; i++) parts.push({ x, y, z, vx: rand(-1, 1) * power, vy: rand(.2, 1) * power, vz: rand(-.3, 1) * power, t: rand(.4, 1), c });
  }
  function die(how) {
    if (ball.dead) return;
    ball.dead = how; deadT = 0;
    if (how === "crash") { burst(ball.x, ball.y + R, ball.z, 60, 1, 9); cam.shake = .5; sound.crash(); }
    else sound.fall();
  }
  function step(dt) {
    clock += dt;
    for (const p of parts) { p.vy -= G * .5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.t -= dt; }
    if (parts.length > 300 || clock % 1 < dt) parts = parts.filter(p => p.t > 0);
    if (ball.dead) {
      deadT += dt;
      if (ball.dead === "fall") { ball.vy -= G * dt; ball.y += ball.vy * dt; ball.z += speedAt(ball.z) * .5 * dt; }
      if (deadT > 1.4) over();
      return;
    }
    const v = speedAt(ball.z);
    ball.z += v * dt; ball.spin += v * dt / R;
    const steer = (keys.r || touch.r ? 1 : 0) - (keys.l || touch.l ? 1 : 0);
    ball.vx += (steer * (8 + v * .13) - ball.vx) * Math.min(1, dt * (ball.ground ? 9 : 4));
    ball.x += ball.vx * dt;
    const r = rowAt(ball.z), g = groundAt(r, ball.z), gs = (r.y1 - r.y0) / L, tile = tileAt(r, ball.x);
    if (ball.ground) {
      if (tile) { ball.y = g; ball.vy = gs * v; } else ball.ground = false;
    }
    if (!ball.ground) {
      const was = ball.y;
      ball.vy -= G * dt; ball.y += ball.vy * dt;
      if (tile && ball.y <= g && was >= g - .45) {
        const hit = gs * v - ball.vy;
        if (hit > 6) { sound.land(); cam.shake = Math.min(.35, hit * .02); burst(ball.x, g + .05, ball.z, 14, 0, 4); }
        ball.y = g; ball.vy = gs * v; ball.ground = true;
      }
      if (ball.y < g - 1) { die("fall"); return; }
    }
    if (++ball.tick % 2 === 0) { ball.trail.push({ x: ball.x, y: ball.y + R, z: ball.z }); if (ball.trail.length > 16) ball.trail.shift(); }
    // Red blocks, standing and sliding.
    for (const o of [rowAt(ball.z - L), r, rowAt(ball.z + L)]) for (const j of blocksOf(o)) {
      const bx = laneX(o, j) + LW / 2, bz = o.z0 + L / 2, by = groundAt(o, bz);
      if (Math.abs(ball.x - bx) < LW * .45 + R * .7 && Math.abs(ball.z - bz) < LW * .45 + R * .7 && ball.y < by + .95) { die("crash"); return; }
    }
    // Gems. Picking them up in quick succession builds a streak.
    comboT -= dt; if (comboT <= 0) combo = 0;
    for (const m of gems) {
      if (m.got || Math.abs(m.z - ball.z) > 1) continue;
      if (Math.abs(m.x - ball.x) < .75 && Math.abs(m.y - (ball.y + R)) < 1) {
        m.got = true; combo++; comboT = 2.2; got += 1;
        burst(m.x, m.y, m.z, 12, 2, 5); sound.gem(combo);
        if (combo > 1 && combo % 5 === 0) { got += 5; popups.push({ s: combo + " in a row! +5", t: 1.2 }); }
      }
    }
    if (ball.z >= nextMile) { popups.push({ s: nextMile + " m", t: 1.6 }); nextMile += GATE; flashT = .5; sound.ping(); }
    // Keep the track ahead and drop what is behind.
    while (gz < ball.z + AHEAD) section();
    while (rows.length > 2 && rows[1].z0 < ball.z - 12) rows.shift();
    if (gems.length && gems[0].z < ball.z - 12) gems = gems.filter(m => m.z > ball.z - 12);
    sound.roll(ball.ground ? v : 0);
  }

  // ---------- drawing ----------
  let W = 0, H = 0, F0 = 0, F = 0, HZ = 0, dpr = 1, vign = null;
  const PITCH = .3, CP = Math.cos(PITCH), SP = Math.sin(PITCH);
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    F0 = Math.min(H * .9, W * 1.15); HZ = H * (W < H ? .36 : .4);
    vign = ctx.createRadialGradient(W / 2, H * .45, Math.min(W, H) * .35, W / 2, H * .45, Math.max(W, H) * .8);
    vign.addColorStop(0, "rgba(0,0,0,0)"); vign.addColorStop(1, "rgba(0,0,0,.55)");
  }
  const cz = () => ball.z - 5.5;
  // Project a world point to the screen, or null if it is behind the camera.
  function P(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cz();
    const zc = dz * CP - dy * SP;
    if (zc < .25) return null;
    const yc = dy * CP + dz * SP;
    return [W / 2 + dx * F / zc, HZ - yc * F / zc, zc];
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const WHITE = [255, 255, 255];
  function theme(z) {
    const p = Math.max(0, z) / 1000, i = Math.floor(p), f = clamp((p - i - .9) / .1, 0, 1);
    const A = THEMES[i % THEMES.length], B = THEMES[(i + 1) % THEMES.length], o = {};
    for (const k in A) if (k !== "name") o[k] = mix(A[k], B[k], f);
    return o;
  }
  const stars = Array.from({ length: 120 }, () => [Math.random(), Math.random() * .75, Math.random() * 1.5 + .3, Math.random() * 6]);
  function poly(pts, fill, stroke, lw) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }
  function line(a, b) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }

  function drawSky(T) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, css(T.skyA)); g.addColorStop(HZ / H, css(T.skyB)); g.addColorStop(1, css(T.skyA));
    ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
    for (const s of stars) { ctx.fillStyle = `rgba(255,255,255,${(.2 + s[2] * .25) * (.7 + .3 * Math.sin(clock * 2 + s[3]))})`; ctx.fillRect(s[0] * W, s[1] * HZ, s[2], s[2]); }
    // A ribbon of aurora high in the sky.
    ctx.globalCompositeOperation = "lighter";
    for (let b = 0; b < 2; b++) {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) { const x = i / 24 * W, y = HZ * (.18 + b * .12) + Math.sin(i * .5 + clock * .3 + b * 2) * HZ * .06; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = css(T.edge, .05); ctx.lineWidth = HZ * .09; ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    // A striped sun sitting on the horizon, drifting with your sideways position.
    const sy = HZ - F * Math.tan(PITCH) * .55, sx = W / 2 - cam.x * 4, sr = Math.min(W, H) * .17;
    const glow = ctx.createRadialGradient(sx, sy, sr * .8, sx, sy, sr * 2.6);
    glow.addColorStop(0, css(T.sun, .3)); glow.addColorStop(1, css(T.sun, 0));
    ctx.fillStyle = glow; ctx.fillRect(sx - sr * 2.7, sy - sr * 2.7, sr * 5.4, sr * 5.4);
    const sg = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
    sg.addColorStop(0, css(mix(T.sun, WHITE, .4))); sg.addColorStop(1, css(T.edge, .7));
    ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = sg; ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.fillStyle = css(T.skyB);
    for (let i = 0; i < 6; i++) { const y = sy + sr * (.1 + i * .16) - (clock * 6 % (sr * .16)); ctx.fillRect(sx - sr, y, sr * 2, 2 + i * 1.6); }
    ctx.restore();
    // Two layers of mountains, the nearer one drifting faster.
    for (const [k, h, a] of [[1, .5, .75], [2.2, .32, .95]]) {
      ctx.fillStyle = css(mix(T.skyA, T.skyB, a === .75 ? .5 : 0), a); ctx.beginPath(); ctx.moveTo(-W, sy + sr * .9);
      const step = W / (14 * k);
      for (let i = -4; i <= 14 * k * 2 + 4; i++) { const x = i * step - (cam.x * 2 * k) % step; ctx.lineTo(x, sy + sr * .9 - (Math.sin(i * 2.7 + k) * .5 + .7) * sr * h); }
      ctx.lineTo(W * 2, sy + sr * .9); ctx.lineTo(W * 2, H * 2); ctx.lineTo(-W, H * 2); ctx.fill();
    }
  }
  // A glowing grid far below the track, for a sense of height and speed.
  function drawFloor(T) {
    const fy = cam.y - 36, z0 = cz() + 6, z1 = cz() + 230, xs = 12;
    ctx.beginPath();
    for (let z = Math.ceil(z0 / 12) * 12; z < z1; z += 12) { const a = P(cam.x - 220, fy, z), b = P(cam.x + 220, fy, z); if (a && b) line(a, b); }
    for (let x = Math.floor((cam.x - 220) / xs) * xs; x < cam.x + 220; x += xs) { const a = P(x, fy, z0), b = P(x, fy, z1); if (a && b) line(a, b); }
    ctx.strokeStyle = css(T.edge, .16); ctx.lineWidth = 1; ctx.stroke();
    // Fade the far grid into the haze at the horizon.
    const hz = P(cam.x, fy, z1);
    if (hz) {
      const g = ctx.createLinearGradient(0, hz[1] - 2, 0, hz[1] + H * .18);
      g.addColorStop(0, css(T.skyB)); g.addColorStop(1, css(T.skyB, 0));
      ctx.fillStyle = g; ctx.fillRect(-W, hz[1] - 2, W * 3, H * .18 + 2);
    }
  }

  function drawRow(r, T, z0, z1) {
    const dz = z1 - cz(), fog = clamp(1 - (dz - 70) / (AHEAD - 75), 0, 1);
    if (fog <= 0) return;
    ctx.globalAlpha = fog;
    if (r.t) {
      const y0 = groundAt(r, z0), y1 = groundAt(r, z1);
      // Tiles near the ball pick up its light.
      const lit = clamp(1 - Math.abs(r.z0 + L / 2 - ball.z) / 7, 0, 1) * (ball.dead ? 0 : 1);
      const top = css(mix(mix(T.top, T.edge, r.ramp ? .2 : 0), T.edge, lit * .16));
      const side = css(mix(T.top, T.edge, .12)), front = css(mix(T.top, T.edge, .22));
      const edge = css(mix(T.edge, WHITE, lit * .5)), soft = css(T.edge, .3 + lit * .3);
      let j = 0;
      while (j < r.w) {
        if (!r.t[j]) { j++; continue; }
        let k = j; while (k < r.w && r.t[k]) k++;
        const xa = laneX(r, j), xb = laneX(r, k), D = .55;
        const A = P(xa, y0, z0), B = P(xb, y0, z0), C = P(xb, y1, z1), Dd = P(xa, y1, z1);
        if (A && B && C && Dd) {
          const A2 = P(xa, y0 - D, z0), B2 = P(xb, y0 - D, z0), C2 = P(xb, y1 - D, z1), D2 = P(xa, y1 - D, z1);
          if (A2 && D2 && cam.x < xa) poly([A, Dd, D2, A2], side);
          if (B2 && C2 && cam.x > xb) poly([B, C, C2, B2], side);
          if (A2 && B2) poly([A, B, B2, A2], front);
          poly([A, B, C, Dd], top);
          if (r.ramp) { // chevrons on ramps
            ctx.beginPath();
            for (let q = j; q < k; q++) { const xm = laneX(r, q) + LW / 2, a = P(xm - .4, y0 + .02, z0 + .5), m = P(xm, (y0 + y1) / 2 + .02, z0 + 1.2), b = P(xm + .4, y0 + .02, z0 + .5); if (a && m && b) { ctx.moveTo(a[0], a[1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(b[0], b[1]); } }
            ctx.strokeStyle = css(mix(T.edge, WHITE, .5)); ctx.lineWidth = 2; ctx.stroke();
          }
          ctx.beginPath();
          for (let q = j + 1; q < k; q++) { const x = laneX(r, q); const a = P(x, y0, z0), b = P(x, y1, z1); if (a && b) line(a, b); }
          ctx.strokeStyle = soft; ctx.lineWidth = 1; ctx.stroke();
          const lw = clamp(F / A[2] * .035, 1, 3.5);
          ctx.beginPath(); line(A, B); line(A, Dd); line(B, C);
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = css(T.edge, .13 + lit * .15); ctx.lineWidth = lw * 4; ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
          ctx.strokeStyle = edge; ctx.lineWidth = lw; ctx.stroke();
        }
        j = k;
      }
    }
    for (const b of r.b) drawBlock(r, b, false);
    for (const b of blocksOf(r).slice(r.b.length)) drawBlock(r, b, true);
    if (r.gate) drawGate(r, T);
    ctx.globalAlpha = 1;
  }
  function drawBlock(r, j, moving) {
    const bx = laneX(r, j) + LW / 2, bz = r.z0 + L / 2, by = groundAt(r, bz), s = LW * .42, h = .95;
    const p = (x, y, z) => P(bx + x, by + y, bz + z);
    const f = [p(-s, 0, -s), p(s, 0, -s), p(s, h, -s), p(-s, h, -s)], t = [p(-s, h, -s), p(s, h, -s), p(s, h, s), p(-s, h, s)];
    if (f.some(q => !q) || t.some(q => !q)) return;
    const pulse = .5 + .5 * Math.sin(clock * 8 + bx);
    const dark = moving ? "#5c2a0b" : "#5c0b18", face = moving ? "#b0480f" : "#a3122c", lineC = moving ? "#ffb04a" : "#ff3a5c", topC = moving ? "#ff9b3d" : "#ff4d6a";
    if (cam.x < bx - s) { const q = [p(-s, 0, -s), p(-s, 0, s), p(-s, h, s), p(-s, h, -s)]; if (q.every(Boolean)) poly(q, dark); }
    if (cam.x > bx + s) { const q = [p(s, 0, -s), p(s, 0, s), p(s, h, s), p(s, h, -s)]; if (q.every(Boolean)) poly(q, dark); }
    poly(f, face, lineC, 1.5);
    // A glowing core stripe on the face.
    const c1 = p(-s * .7, h * .45, -s - .01), c2 = p(s * .7, h * .45, -s - .01);
    if (c1 && c2) { ctx.beginPath(); line(c1, c2); ctx.strokeStyle = `rgba(255,230,200,${.4 + pulse * .5})`; ctx.lineWidth = Math.max(1, F / f[0][2] * .06); ctx.stroke(); }
    poly(t, topC, "#ffd0b0", 1);
    const g = ctx.globalCompositeOperation; ctx.globalCompositeOperation = "lighter";
    const m = p(0, h * .5, -s), rr = F / f[0][2] * 1.1;
    if (m) { const gg = ctx.createRadialGradient(m[0], m[1], 0, m[0], m[1], rr); gg.addColorStop(0, moving ? "rgba(255,140,40,.28)" : "rgba(255,40,80,.28)"); gg.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = gg; ctx.fillRect(m[0] - rr, m[1] - rr, rr * 2, rr * 2); }
    ctx.globalCompositeOperation = g;
  }
  function drawGate(r, T) {
    if (!r.t) return;
    const z = Math.floor((r.z0 + L) / GATE) * GATE, y = groundAt(r, z), xa = laneX(r, 0) - .3, xb = laneX(r, r.w) + .3, h = 3.4;
    const a = P(xa, y, z), b = P(xa, y + h, z), c = P(xb, y + h, z), d = P(xb, y, z);
    if (!a || !b || !c || !d) return;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
    const lw = clamp(F / a[2] * .12, 1.5, 14);
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = css(T.edge, .25); ctx.lineWidth = lw * 3; ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = css(mix(T.edge, WHITE, .6)); ctx.lineWidth = lw; ctx.stroke();
    const s = F / a[2] * .9;
    if (s > 6) { ctx.fillStyle = css(mix(T.edge, WHITE, .7)); ctx.font = `800 ${Math.round(s)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.fillText(z + " m", (b[0] + c[0]) / 2, b[1] + s * 1.1); }
  }
  function drawGems(T, zFrom, zTo) {
    for (const m of gems) {
      if (m.got || m.z < zFrom || m.z >= zTo) continue;
      const bob = Math.sin(clock * 3 + m.spin) * .08, p = P(m.x, m.y + bob, m.z);
      if (!p) continue;
      const s = .32 * F / p[2], w = s * (.35 + .65 * Math.abs(Math.cos(clock * 3 + m.spin)));
      if (s < .8) continue;
      ctx.globalAlpha = clamp(1 - (p[2] - 70) / 90, 0, 1);
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], s * 2.2);
      g.addColorStop(0, "rgba(255,240,140,.45)"); g.addColorStop(1, "rgba(255,200,60,0)");
      ctx.fillStyle = g; ctx.fillRect(p[0] - s * 2.2, p[1] - s * 2.2, s * 4.4, s * 4.4);
      ctx.globalCompositeOperation = "source-over";
      poly([[p[0], p[1] - s], [p[0] + w, p[1]], [p[0], p[1] + s], [p[0] - w, p[1]]], "#ffd84a", "#fff6c8", 1);
      poly([[p[0], p[1] - s], [p[0] + w * .4, p[1]], [p[0], p[1] + s * .2]], "#fff3b0");
      ctx.globalAlpha = 1;
    }
  }
  function drawBall(T) {
    const p = P(ball.x, ball.y + R, ball.z);
    if (!p) return;
    const rad = R * F / p[2];
    // Shadow on the tile below.
    const r = rowAt(ball.z);
    if (!ball.dead && tileAt(r, ball.x)) {
      const g = groundAt(r, ball.z), s = P(ball.x, g + .01, ball.z);
      if (s) { const k = clamp(1 - (ball.y - g) / 6, .2, 1); ctx.fillStyle = `rgba(0,0,0,${.45 * k})`; ctx.beginPath(); ctx.ellipse(s[0], s[1], rad * 1.1 * k, rad * .35 * k, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    if (ball.dead === "crash") return;
    // A light trail behind the ball.
    ctx.globalCompositeOperation = "lighter";
    ball.trail.forEach((t, i) => {
      const q = P(t.x, t.y, t.z); if (!q) return;
      const k = (i + 1) / ball.trail.length, rr = R * F / q[2] * (.3 + .6 * k);
      ctx.fillStyle = css(T.edge, .09 * k); ctx.beginPath(); ctx.arc(q[0], q[1], rr, 0, Math.PI * 2); ctx.fill();
    });
    const glow = ctx.createRadialGradient(p[0], p[1], rad * .6, p[0], p[1], rad * 2.8);
    glow.addColorStop(0, css(T.edge, .4)); glow.addColorStop(1, css(T.edge, 0));
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p[0], p[1], rad * 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    const g = ctx.createRadialGradient(p[0] - rad * .35, p[1] - rad * .4, rad * .1, p[0], p[1], rad);
    g.addColorStop(0, "#ffffff"); g.addColorStop(.35, css(mix(T.edge, WHITE, .55))); g.addColorStop(1, css(mix(T.edge, [0, 0, 0], .5)));
    ctx.save(); ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.clip();
    // Glowing seams that roll with the ball.
    ctx.lineWidth = Math.max(1, rad * .12);
    for (let i = 0; i < 3; i++) {
      const a = ball.spin + i * Math.PI * 2 / 3, y = p[1] + Math.cos(a) * rad;
      if (Math.sin(a) > 0) { ctx.strokeStyle = css(mix(T.edge, WHITE, .3), .55 * Math.sin(a)); ctx.beginPath(); ctx.ellipse(p[0], y, rad, rad * .3 * Math.sin(a) + 1, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    ctx.beginPath(); ctx.moveTo(p[0], p[1] - rad); ctx.lineTo(p[0], p[1] + rad); ctx.strokeStyle = "rgba(0,0,0,.18)"; ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = css(mix(T.edge, WHITE, .6), .7); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p[0], p[1], rad, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
  }

  function draw() {
    const T = theme(ball.z), v = speedAt(ball.z);
    F = F0 * (1 - (v - 15) / 31 * .12);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    const sh = cam.shake * 18;
    ctx.translate(W / 2 + rand(-sh, sh), H / 2 + rand(-sh, sh)); ctx.rotate(cam.roll); ctx.translate(-W / 2, -H / 2);
    drawSky(T);
    drawFloor(T);
    // Far to near, with the ball slotted in where it sits along the track.
    const near = cz() + .6;
    let ballDone = false;
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i], z1 = r.z0 + L;
      if (z1 <= near) break;
      drawRow(r, T, Math.max(r.z0, near), z1);
      drawGems(T, r.z0, z1);
      if (!ballDone && r.z0 <= ball.z) { drawBall(T); ballDone = true; }
    }
    if (!ballDone) drawBall(T);
    ctx.globalCompositeOperation = "lighter";
    for (const b of parts) {
      if (b.t <= 0) continue;
      const p = P(b.x, b.y, b.z); if (!p) continue;
      const s = Math.max(1.5, .12 * F / p[2]);
      ctx.fillStyle = b.c === 2 ? `rgba(255,220,90,${clamp(b.t, 0, 1)})` : css(mix(T.edge, WHITE, .4), clamp(b.t, 0, 1)); ctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s);
    }
    // Speed streaks.
    const n = Math.round((v - 16) / 1.5);
    ctx.strokeStyle = css(T.edge, .14); ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i * 2.39996 + ball.z * .02) % (Math.PI * 2), d0 = .55 + ((ball.z * .9 + i * 37) % 60) / 60 * .6;
      const x = W / 2 + Math.cos(a) * W * d0, y = HZ + Math.sin(a) * H * d0 * .8;
      line([x, y], [x + Math.cos(a) * 50, y + Math.sin(a) * 40]);
    }
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
    ctx.restore();
    ctx.fillStyle = vign; ctx.fillRect(0, 0, W, H);
    if (flashT > 0) { ctx.fillStyle = css(T.edge, flashT * .25); ctx.fillRect(0, 0, W, H); }
  }

  // ---------- HUD and screens ----------
  function hud() {
    $("dist").textContent = Math.max(0, Math.floor(ball.z)) + " m";
    $("speed").textContent = Math.round(speedAt(ball.z) * 3.6) + " km/h";
    $("gems").textContent = "◆ " + got + (combo > 1 ? "  ×" + combo : "");
    $("hbest").textContent = save.best ? "Best " + save.best + " m" : "";
    const p = popups[0];
    $("mile").textContent = p ? p.s : ""; $("mile").style.opacity = p ? clamp(p.t, 0, 1) : 0;
  }
  function screen(title, text, btn) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = save.best ? "Your best: " + save.best + " m · most gems: " + save.bestGems : "";
    $("panel").hidden = false; $("pause").hidden = true; $("go").focus({ preventScroll: true });
  }
  function play() {
    if (state === "menu" || state === "over") reset();
    state = "play"; $("panel").hidden = true; $("pause").hidden = false; sound.wake(); last = performance.now();
  }
  function pause() {
    if (state !== "play") return;
    state = "pause"; sound.roll(0); screen("Paused", "Take a breather.", "Keep rolling");
  }
  function over() {
    state = "over"; sound.roll(0);
    const d = Math.floor(ball.z), rec = d > save.best, recG = got > save.bestGems;
    if (rec) save.best = d;
    if (recG) save.bestGems = got;
    persist(); hud();
    screen(ball.dead === "crash" ? "Smashed!" : "You fell off!", (rec ? "New best! " : recG ? "Most gems yet! " : "") + "You rolled " + d + " m and picked up " + got + " gems.", "Roll again");
  }

  // ---------- sound ----------
  const sound = (() => {
    let ac = null, hum = null, humG = null;
    const ok = () => ac && !save.muted;
    function wake() {
      if (!ac) {
        try {
          ac = new (window.AudioContext || window.webkitAudioContext)();
          hum = ac.createOscillator(); humG = ac.createGain(); const f = ac.createBiquadFilter();
          hum.type = "sawtooth"; f.type = "lowpass"; f.frequency.value = 260; humG.gain.value = 0;
          hum.connect(f); f.connect(humG); humG.connect(ac.destination); hum.start();
        } catch (e) { ac = null; }
      }
      if (ac && ac.state === "suspended") ac.resume();
    }
    function tone(freq, dur, type, vol, to) {
      if (!ok()) return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
    }
    function noise(dur, vol) {
      if (!ok()) return;
      const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
      const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol;
      s.connect(g); g.connect(ac.destination); s.start();
    }
    return {
      wake,
      roll(v) { if (!ac || !humG) return; humG.gain.setTargetAtTime(save.muted || !v ? 0 : .035, ac.currentTime, .05); hum.frequency.setTargetAtTime(40 + v * 2.2, ac.currentTime, .1); },
      crash() { noise(.5, .5); tone(160, .4, "square", .12, 40); },
      fall() { tone(520, .9, "sine", .14, 70); },
      land() { tone(110, .12, "triangle", .2, 60); },
      gem(n) { tone(660 * Math.pow(1.06, Math.min(n, 12)), .12, "triangle", .09); },
      ping() { tone(880, .18, "sine", .1); setTimeout(() => tone(1320, .25, "sine", .08), 90); }
    };
  })();
  function mute() { save.muted = !save.muted; persist(); $("mute").textContent = save.muted ? "Sound off" : "Sound on"; if (save.muted) sound.roll(0); }

  // ---------- input ----------
  const MAP = { ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r" };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === "KeyM") mute();
    else if (e.code === "KeyP" || e.code === "Escape") { if (state === "play") pause(); else if (state === "pause") play(); }
    else if ((e.code === "Space" || e.code === "Enter") && state !== "play" && document.activeElement !== $("go")) { e.preventDefault(); play(); }
  });
  addEventListener("keyup", e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
  const stage = $("stage"), held = new Map();
  const sync = () => { touch.l = touch.r = false; for (const s of held.values()) touch[s] = true; };
  stage.addEventListener("pointerdown", e => {
    if (state !== "play" || e.target.closest("button")) return;
    const b = stage.getBoundingClientRect();
    held.set(e.pointerId, e.clientX - b.left < b.width / 2 ? "l" : "r"); sync();
  });
  for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => { held.delete(e.pointerId); sync(); });
  $("go").addEventListener("click", play);
  $("pause").addEventListener("click", pause);
  $("mute").addEventListener("click", mute);
  $("mute").textContent = save.muted ? "Sound off" : "Sound on";
  addEventListener("blur", () => { keys.l = keys.r = false; held.clear(); sync(); pause(); });
  addEventListener("resize", resize);

  // ---------- loop ----------
  let last = performance.now(), acc = 0;
  const DT = 1 / 120;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (state === "play") {
      acc += dt;
      while (acc >= DT) { step(DT); acc -= DT; }
      const r = rowAt(ball.z), g = groundAt(r, ball.z);
      const k = Math.min(1, dt * 6);
      cam.x += (ball.x - cam.x) * Math.min(1, dt * 5);
      cam.y += ((ball.dead === "fall" ? g : Math.max(ball.y, g - 1)) + 2.4 - cam.y) * k;
      cam.roll += (-ball.vx * .012 - cam.roll) * k;
      cam.shake = Math.max(0, cam.shake - dt * 1.5);
      for (const p of popups) p.t -= dt;
      popups = popups.filter(p => p.t > 0);
      flashT = Math.max(0, flashT - dt);
    } else { acc = 0; cam.shake = 0; }
    draw(); hud();
    requestAnimationFrame(frame);
  }
  resize(); reset();
  screen("Glow Roll", "Steer the ball down an endless neon track. Stay on the tiles, dodge the red and orange blocks, grab the gems and fly off the ramps. It keeps getting faster.", "Start rolling");
  requestAnimationFrame(frame);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__glow = { step, reset, keys, rowAt, tileAt, speedAt, blocksOf, play, get s() { return { state, ball, rows, gems, cam, got, clock }; } };
})();
