// Glow Roll: an original endless downhill ball game for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const irand = (a, b) => Math.floor(rand(a, b + 1));

  // World units: a lane is LW wide, a row is L long. The ball rolls toward +z, and the track falls away in y.
  const L = 2, LW = 1.3, R = .36, G = 32, AHEAD = 170;
  const speedAt = z => Math.min(46, 15 + z * .011);

  const THEMES = [
    { edge: [57, 255, 136], top: [5, 20, 12], skyA: [2, 6, 5], skyB: [10, 40, 26], sun: [140, 255, 190] },
    { edge: [60, 220, 255], top: [4, 14, 24], skyA: [2, 4, 10], skyB: [12, 30, 60], sun: [150, 230, 255] },
    { edge: [255, 70, 210], top: [22, 5, 22], skyA: [8, 2, 10], skyB: [48, 10, 52], sun: [255, 150, 230] },
    { edge: [255, 170, 50], top: [24, 12, 4], skyA: [10, 4, 2], skyB: [60, 24, 8], sun: [255, 210, 120] }
  ];
  const STORE = "kliento.glowroll.v1";
  let save = { best: 0, muted: false };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let state = "menu", rows, gz, gy, gcx, gw, slope, ball, cam, deadT, bits, popups, nextMile, flashT;
  const keys = { l: false, r: false }, touch = { l: false, r: false };

  // ---------- track ----------
  function addRow(o = {}) {
    const y0 = gy, y1 = y0 + (o.rise !== undefined ? o.rise : -slope * L);
    const r = { z0: gz, y0, y1, cx: gcx, w: gw, t: o.gap ? null : new Array(gw).fill(1), b: [], ramp: !!o.ramp };
    rows.push(r); gz += L; gy = y1; return r;
  }
  const plain = n => { for (let i = 0; i < n; i++) addRow(); };
  const laneX = (r, j) => r.cx - r.w * LW / 2 + j * LW;
  function section() {
    const v = speedAt(gz), hard = clamp(gz / 2600, 0, 1), sp = Math.ceil(v * .7 / L) + 1, lead = () => plain(Math.ceil(sp * .6));
    const roll = Math.random();
    if (roll < .14) { // width change
      gw = irand(hard > .45 ? 2 : 3, hard > .7 ? 5 : 6); plain(3);
    } else if (roll < .3) { // drift sideways
      const n = irand(6, 12), total = (Math.random() < .5 ? -1 : 1) * rand(2, 4.5) * LW;
      for (let i = 0; i < n; i++) { gcx += total / n; addRow(); }
    } else if (roll < .48 && gw >= 3) { // a hole you have to steer around
      const k = Math.ceil(v * .34 / L) + 1, mid = gw >= 5 && Math.random() < .35;
      const keep = clamp(irand(2, gw - 1) - (hard > .6 ? 1 : 0), 1, gw - 1), a = irand(0, gw - keep);
      lead();
      for (let i = 0; i < (mid ? k * 2 : k); i++) {
        const r = addRow();
        for (let j = 0; j < gw; j++) if (mid ? j > 0 && j < gw - 1 : j < a || j >= a + keep) r.t[j] = 0;
      }
      plain(sp);
    } else if (roll < .7 && gw >= 2) { // rows of red blocks
      let last = -1;
      lead();
      for (let n = irand(2, 2 + Math.round(hard * 3)); n > 0; n--) {
        const free = gw >= 4 && hard < .6 ? 2 : 1;
        let a; do a = irand(0, gw - free); while (gw - free > 0 && (a === last || last >= 0 && Math.abs(a - last) > 3));
        last = a;
        const r = addRow();
        for (let j = 0; j < gw; j++) if (j < a || j >= a + free) r.b.push(j);
        plain(sp);
      }
    } else if (roll < .82 && gz > 120) { // ramp and jump
      plain(1);
      addRow({ rise: .9, ramp: true }); addRow({ rise: .9, ramp: true });
      const vy = .45 * v, drop = 2.5, t = (vy + Math.sqrt(vy * vy + 2 * G * drop)) / G, dist = v * t;
      const g = Math.max(2, Math.floor(dist * .5 / L));
      for (let i = 0; i < g; i++) addRow({ gap: true, rise: -drop / g });
      gw = Math.max(gw, 4); plain(Math.ceil(dist * 1.3 / L) + 4);
    } else if (roll < .9) { // steep drop
      slope = .42; plain(irand(6, 10)); slope = .18; plain(2);
    } else plain(irand(4, 8));
  }
  function rowAt(z) { const i = Math.floor((z - rows[0].z0) / L); return rows[clamp(i, 0, rows.length - 1)]; }
  const groundAt = (r, z) => r.y0 + (r.y1 - r.y0) * clamp((z - r.z0) / L, 0, 1);
  function tileAt(r, x) {
    if (!r.t) return false;
    const j = Math.floor((x - laneX(r, 0)) / LW);
    return j >= 0 && j < r.w && r.t[j] === 1;
  }

  // ---------- game ----------
  function reset() {
    rows = []; gz = -12; gy = 0; gcx = 0; gw = 5; slope = .18;
    plain(30);
    while (gz < AHEAD) section();
    ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, ground: true, spin: 0, dead: null };
    ball.y = groundAt(rowAt(0), 0);
    cam = { x: 0, y: ball.y + 2.4, roll: 0 };
    deadT = 0; bits = []; popups = []; nextMile = 500; flashT = 0;
  }
  function die(how) {
    if (ball.dead) return;
    ball.dead = how; deadT = 0;
    if (how === "crash") {
      for (let i = 0; i < 40; i++) bits.push({ x: ball.x, y: ball.y + R, z: ball.z, vx: rand(-6, 6), vy: rand(1, 9), vz: rand(-2, 12), t: rand(.6, 1.3) });
      sound.crash();
    } else sound.fall();
  }
  function step(dt) {
    if (ball.dead) {
      deadT += dt;
      if (ball.dead === "fall") { ball.vy -= G * dt; ball.y += ball.vy * dt; ball.z += speedAt(ball.z) * .5 * dt; }
      for (const b of bits) { b.vy -= G * .6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.t -= dt; }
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
        if (ball.vy < gs * v - 6) sound.land();
        ball.y = g; ball.vy = gs * v; ball.ground = true;
      }
      if (ball.y < g - 1) { die("fall"); return; }
    }
    // Red blocks.
    for (const o of [rowAt(ball.z - L), r, rowAt(ball.z + L)]) for (const j of o.b) {
      const bx = laneX(o, j) + LW / 2, bz = o.z0 + L / 2, by = groundAt(o, bz);
      if (Math.abs(ball.x - bx) < LW * .45 + R * .7 && Math.abs(ball.z - bz) < LW * .45 + R * .7 && ball.y < by + .95) { die("crash"); return; }
    }
    if (ball.z >= nextMile) { popups.push({ s: nextMile + " m", t: 1.6 }); nextMile += 500; flashT = .5; sound.ping(); }
    // Keep the track ahead and drop what is behind.
    while (gz < ball.z + AHEAD) section();
    while (rows.length > 2 && rows[1].z0 < ball.z - 12) rows.shift();
    sound.roll(ball.ground ? v : 0);
  }

  // ---------- drawing ----------
  let W = 0, H = 0, F = 0, HZ = 0, dpr = 1;
  const PITCH = .3, CP = Math.cos(PITCH), SP = Math.sin(PITCH);
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    F = Math.min(H * .9, W * 1.15); HZ = H * (W < H ? .36 : .4);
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
  function theme(z) {
    const p = Math.max(0, z) / 1000, i = Math.floor(p), f = clamp((p - i - .9) / .1, 0, 1);
    const A = THEMES[i % THEMES.length], B = THEMES[(i + 1) % THEMES.length], o = {};
    for (const k in A) o[k] = mix(A[k], B[k], f);
    return o;
  }
  const stars = Array.from({ length: 90 }, () => [Math.random(), Math.random() * .7, Math.random() * 1.4 + .3]);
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
    for (const s of stars) { ctx.fillStyle = `rgba(255,255,255,${.25 + s[2] * .3})`; ctx.fillRect(s[0] * W, s[1] * HZ, s[2], s[2]); }
    // A striped sun sitting on the horizon, drifting with your sideways position.
    const sy = HZ - F * Math.tan(PITCH) * .55, sx = W / 2 - cam.x * 4, sr = Math.min(W, H) * .17;
    const sg = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
    sg.addColorStop(0, css(T.sun)); sg.addColorStop(1, css(T.edge, .6));
    ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = sg; ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.fillStyle = css(T.skyB);
    for (let i = 0; i < 6; i++) { const y = sy + sr * (.1 + i * .16); ctx.fillRect(sx - sr, y, sr * 2, 2 + i * 1.6); }
    ctx.restore();
    const glow = ctx.createRadialGradient(sx, sy, sr * .8, sx, sy, sr * 2.4);
    glow.addColorStop(0, css(T.sun, .25)); glow.addColorStop(1, css(T.sun, 0));
    ctx.fillStyle = glow; ctx.fillRect(sx - sr * 2.5, sy - sr * 2.5, sr * 5, sr * 5);
    // Far mountains.
    ctx.fillStyle = css(T.skyA, .9); ctx.beginPath(); ctx.moveTo(-W, sy + sr * .9);
    for (let i = -4; i <= 24; i++) { const x = i * W / 18 - (cam.x * 2) % (W / 18); ctx.lineTo(x, sy + sr * .9 - (Math.sin(i * 2.7) * .5 + .7) * sr * .45); }
    ctx.lineTo(W * 2, sy + sr * .9); ctx.lineTo(W * 2, H * 2); ctx.lineTo(-W, H * 2); ctx.fill();
  }

  function drawRow(r, T, z0, z1) {
    if (!r.t) return;
    const y0 = groundAt(r, z0), y1 = groundAt(r, z1), dz = z1 - cz();
    const fog = clamp(1 - (dz - 70) / (AHEAD - 75), 0, 1);
    if (fog <= 0) return;
    ctx.globalAlpha = fog;
    const top = css(mix(T.top, T.edge, r.ramp ? .18 : 0)), edge = css(T.edge), soft = css(T.edge, .35);
    let j = 0;
    while (j < r.w) {
      if (!r.t[j]) { j++; continue; }
      let k = j; while (k < r.w && r.t[k]) k++;
      const xa = laneX(r, j), xb = laneX(r, k), D = .55;
      const A = P(xa, y0, z0), B = P(xb, y0, z0), C = P(xb, y1, z1), Dd = P(xa, y1, z1);
      if (A && B && C && Dd) {
        const A2 = P(xa, y0 - D, z0), B2 = P(xb, y0 - D, z0), C2 = P(xb, y1 - D, z1), D2 = P(xa, y1 - D, z1);
        const side = css(mix(T.top, T.edge, .12));
        if (A2 && D2 && cam.x < xa) poly([A, Dd, D2, A2], side);
        if (B2 && C2 && cam.x > xb) poly([B, C, C2, B2], side);
        if (A2 && B2) poly([A, B, B2, A2], css(mix(T.top, T.edge, .22)));
        poly([A, B, C, Dd], top);
        ctx.beginPath();
        for (let q = j + 1; q < k; q++) { const x = laneX(r, q); const a = P(x, y0, z0), b = P(x, y1, z1); if (a && b) line(a, b); }
        ctx.strokeStyle = soft; ctx.lineWidth = 1; ctx.stroke();
        ctx.beginPath(); line(A, B); line(A, Dd); line(B, C);
        ctx.strokeStyle = edge; ctx.lineWidth = clamp(F / A[2] * .035, 1, 3.5); ctx.stroke();
      }
      j = k;
    }
    for (const b of r.b) drawBlock(r, b, T);
    ctx.globalAlpha = 1;
  }
  function drawBlock(r, j, T) {
    const bx = laneX(r, j) + LW / 2, bz = r.z0 + L / 2, by = groundAt(r, bz), s = LW * .42, h = .95;
    const p = (x, y, z) => P(bx + x, by + y, bz + z);
    const f = [p(-s, 0, -s), p(s, 0, -s), p(s, h, -s), p(-s, h, -s)], t = [p(-s, h, -s), p(s, h, -s), p(s, h, s), p(-s, h, s)];
    if (f.some(q => !q) || t.some(q => !q)) return;
    if (cam.x < bx - s) { const q = [p(-s, 0, -s), p(-s, 0, s), p(-s, h, s), p(-s, h, -s)]; if (q.every(Boolean)) poly(q, "#5c0b18"); }
    if (cam.x > bx + s) { const q = [p(s, 0, -s), p(s, 0, s), p(s, h, s), p(s, h, -s)]; if (q.every(Boolean)) poly(q, "#5c0b18"); }
    poly(f, "#a3122c", "#ff3a5c", 1.5);
    poly(t, "#ff4d6a", "#ffb3c0", 1);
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
    const glow = ctx.createRadialGradient(p[0], p[1], rad * .6, p[0], p[1], rad * 2.4);
    glow.addColorStop(0, css(T.edge, .35)); glow.addColorStop(1, css(T.edge, 0));
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p[0], p[1], rad * 2.4, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(p[0] - rad * .35, p[1] - rad * .4, rad * .1, p[0], p[1], rad);
    g.addColorStop(0, "#ffffff"); g.addColorStop(.35, css(mix(T.edge, [255, 255, 255], .5))); g.addColorStop(1, css(mix(T.edge, [0, 0, 0], .45)));
    ctx.save(); ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.clip();
    // Bands that roll with the ball.
    ctx.strokeStyle = "rgba(0,0,0,.28)"; ctx.lineWidth = Math.max(1, rad * .16);
    for (let i = 0; i < 2; i++) {
      const a = ball.spin + i * Math.PI, y = p[1] + Math.cos(a) * rad;
      if (Math.sin(a) > 0) { ctx.beginPath(); ctx.ellipse(p[0], y, rad, rad * .28 * Math.abs(Math.sin(a)) + 1, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    ctx.restore();
  }

  function draw() {
    const T = theme(ball.z);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate(cam.roll); ctx.translate(-W / 2, -H / 2);
    drawSky(T);
    // Far to near, with the ball slotted in where it sits along the track.
    const near = cz() + .6;
    let ballDone = false;
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i], z1 = r.z0 + L;
      if (z1 <= near) break;
      if (!ballDone && r.z0 <= ball.z) { drawRow(r, T, Math.max(r.z0, near), z1); drawBall(T); ballDone = true; continue; }
      drawRow(r, T, Math.max(r.z0, near), z1);
    }
    if (!ballDone) drawBall(T);
    for (const b of bits) {
      if (b.t <= 0) continue;
      const p = P(b.x, b.y, b.z); if (!p) continue;
      const s = Math.max(1.5, .12 * F / p[2]);
      ctx.fillStyle = css(mix(T.edge, [255, 255, 255], .4), clamp(b.t, 0, 1)); ctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s);
    }
    // Speed streaks.
    const v = speedAt(ball.z), n = Math.round((v - 18) / 2);
    ctx.strokeStyle = css(T.edge, .12); ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i * 2.39996 + ball.z * .02) % (Math.PI * 2), d0 = .55 + ((ball.z * .9 + i * 37) % 60) / 60 * .6;
      const x = W / 2 + Math.cos(a) * W * d0, y = HZ + Math.sin(a) * H * d0 * .8;
      line([x, y], [x + Math.cos(a) * 40, y + Math.sin(a) * 32]);
    }
    ctx.stroke();
    ctx.restore();
    if (flashT > 0) { ctx.fillStyle = css(T.edge, flashT * .25); ctx.fillRect(0, 0, W, H); }
  }

  // ---------- HUD and screens ----------
  function hud() {
    $("dist").textContent = Math.max(0, Math.floor(ball.z)) + " m";
    $("speed").textContent = Math.round(speedAt(ball.z) * 3.6) + " km/h";
    $("hbest").textContent = save.best ? "Best " + save.best + " m" : "";
    const p = popups[0];
    $("mile").textContent = p ? p.s : ""; $("mile").style.opacity = p ? clamp(p.t, 0, 1) : 0;
  }
  function screen(title, text, btn) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = save.best ? "Your best: " + save.best + " m" : "";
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
    const d = Math.floor(ball.z), rec = d > save.best;
    if (rec) { save.best = d; persist(); }
    hud();
    screen(ball.dead === "crash" ? "Smashed!" : "You fell off!", (rec ? "New best! " : "") + "You rolled " + d + " m.", "Roll again");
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
      for (const p of popups) p.t -= dt;
      popups = popups.filter(p => p.t > 0);
      flashT = Math.max(0, flashT - dt);
    } else acc = 0;
    draw(); hud();
    requestAnimationFrame(frame);
  }
  resize(); reset();
  screen("Glow Roll", "Steer the ball down an endless neon track. Stay on the tiles, dodge the red blocks and hit the ramps. It keeps getting faster.", "Start rolling");
  requestAnimationFrame(frame);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__glow = { step, reset, keys, rowAt, tileAt, speedAt, play, get s() { return { state, ball, rows, cam }; } };
})();
