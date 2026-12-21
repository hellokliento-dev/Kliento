// Rooftop Run: an original endless runner for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const TAU = Math.PI * 2;

  // The world is 540 units tall; how wide you see depends on the screen.
  const VH = 540, GRAV = 2600, JUMP = 900, JUMP2 = 800, STAND = 62, SLIDE = 30, PW = 26;
  const STORE = "kliento.rooftop.v1";
  let save = { best: 0, bestCoins: 0, muted: false };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let state = "menu", me, roofs, things, coins, parts, texts, camX, speed, dist, got, genX, genY, time, shake, dead, rain, flashT;

  // ---------- world ----------
  function reset() {
    me = { x: 0, y: 0, vy: 0, ground: null, jumps: 0, hold: 0, slide: 0, run: 0, land: 0, stomp: 0, alive: true };
    roofs = []; things = []; coins = []; parts = []; texts = [];
    speed = 430; dist = 0; got = 0; time = 0; shake = 0; dead = 0; flashT = 0;
    genX = -300; genY = 380;
    roof(1400, 380, true);
    me.x = 0; me.y = 380; me.ground = roofs[0];
    while (genX < 3000) next();
    camX = me.x - viewW() * .28;
    rain = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), l: rand(8, 18) }));
  }
  let seed = 1;
  const srand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  function roof(w, y, first) {
    const r = { x: genX, w, y, hue: pick([220, 230, 250, 200, 270]), seed: Math.floor(Math.random() * 1e6), sign: !first && Math.random() < .25 ? pick(["#ff4d8d", "#38d9f5", "#ffd43b", "#7dff8f"]) : null, ant: Math.random() < .5 ? rand(.2, .8) : -1, tower: Math.random() < .2 ? rand(.15, .85) : -1 };
    roofs.push(r); genX += w; return r;
  }
  function next() {
    // A gap you can clear with one jump, sometimes one that needs the double jump.
    const air = 2 * JUMP / GRAV, big = dist > 600 && Math.random() < .22;
    const gap = clamp(speed * air * (big ? rand(.75, .95) : rand(.25, .55)), 70, 520);
    const up = big ? rand(-40, 30) : rand(-90, 70);
    const y = clamp(genY - up, 250, 470);
    genX += gap; genY = y;
    // Coins along the jump arc over the gap.
    if (Math.random() < .55) { const x0 = genX - gap, n = Math.max(3, Math.round(gap / 45)); for (let i = 1; i < n; i++) { const t = i / n; coins.push({ x: x0 + gap * t, y: Math.min(y, roofs[roofs.length - 1].y) - 70 - Math.sin(t * Math.PI) * (big ? 150 : 90) }); } }
    const w = rand(500, 1100) + speed * .4;
    const r = roof(w, y);
    // Obstacles on the roof, with room to land before the first and to take off after the last.
    let x = r.x + Math.max(220, speed * air * (big ? 1.5 : 1.1));
    while (x < r.x + r.w - Math.max(160, speed * .35)) {
      const roll = Math.random(), hard = clamp(dist / 4000, 0, 1);
      if (roll < .38) { const n = Math.random() < .3 + hard * .3 ? 2 : 1; for (let i = 0; i < n; i++) things.push({ k: "crate", x: x + i * 44, y: r.y, w: 42, h: 42 * (i === 1 && Math.random() < .5 ? 2 : 1) }); x += n * 44; }
      else if (roll < .62 && dist > 150) { const w2 = rand(70, 150); things.push({ k: "pipe", x, y: r.y, w: w2 }); x += w2; }
      else if (roll < .8 && dist > 300) things.push({ k: "drone", x, y: r.y - 72, base: r.y - 72, ph: rand(0, TAU), w: 34 });
      else { for (let i = 0; i < 5; i++) coins.push({ x: x + i * 36, y: r.y - 40 - (Math.random() < .5 ? 0 : 60) }); x += 180; }
      x += rand(1.15, 1.7) * Math.max(240, speed * .8);
    }
  }
  const viewW = () => W / S;
  function roofAt(x) { for (const r of roofs) if (x >= r.x && x <= r.x + r.w) return r; return null; }

  // ---------- step ----------
  function step(dt) {
    time += dt; flashT = Math.max(0, flashT - dt);
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.g || 0) * dt; p.t -= dt; }
    parts = parts.filter(p => p.t > 0);
    for (const t of texts) { t.t -= dt; t.y -= 40 * dt; }
    texts = texts.filter(t => t.t > 0);
    shake = Math.max(0, shake - dt * 30);
    if (!me.alive) {
      dead += dt; me.vy += GRAV * dt; me.y += me.vy * dt; me.x += speed * .3 * dt;
      if (dead > 1.2) over();
      return;
    }
    speed = Math.min(980, 430 + time * 7.5);
    const ox = me.x, oy = me.y;
    me.x += speed * dt; dist = me.x / 10;
    me.run += speed * dt * .028;
    // Jumping: holding the button keeps the jump going a little longer.
    const holding = input.jump;
    me.vy += GRAV * (holding && me.vy < 0 && me.hold > 0 ? .45 : 1) * dt * (input.down && !me.ground ? 2.2 : 1);
    me.hold = Math.max(0, me.hold - dt);
    me.y += me.vy * dt;
    me.slide = me.ground ? (input.down ? Math.max(me.slide, .12) : Math.max(0, me.slide - dt)) : 0;
    const h = me.slide > 0 ? SLIDE : STAND;
    // Roofs: land from above, or crash into a wall that's taller than you are.
    me.ground = null;
    for (const r of roofs) {
      if (me.x + PW / 2 < r.x || me.x - PW / 2 > r.x + r.w) continue;
      if (oy <= r.y + 1 && me.y >= r.y) { me.y = r.y; if (me.vy > 900) dust(me.x, r.y, 10); if (me.vy > 300) sound.land(); me.vy = 0; me.ground = r; me.jumps = 0; }
      else if (me.y > r.y + 12 && ox + PW / 2 <= r.x + 2) { die("wall"); return; }
    }
    // Crates are solid: you can run along the top of them.
    for (const t of things) {
      if (t.dead || me.x + PW / 2 < t.x || me.x - PW / 2 > t.x + (t.w || 34)) continue;
      if (t.k === "crate") {
        const top = t.y - t.h;
        if (oy <= top + 1 && me.y >= top) { me.y = top; me.vy = 0; me.ground = t; me.jumps = 0; }
        else if (me.y > top + 4 && me.y - h < t.y) { die("crate"); return; }
      } else if (t.k === "pipe") {
        // You can slide under a pipe, or land on top of it and run along it.
        const bottom = t.y - 36, topY = t.y - 52;
        if (oy <= topY + 1 && me.y >= topY) { me.y = topY; me.vy = 0; me.ground = t; me.jumps = 0; }
        else if (me.y - h < bottom && me.y > topY + 2) { die("pipe"); return; }
      } else if (t.k === "drone") {
        t.y = t.base + Math.sin(time * 3 + t.ph) * 8;
        const dy = me.y - (t.y - 10);
        if (me.vy > 0 && dy > -6 && dy < 16 && oy <= t.y - 8) { t.dead = true; me.vy = -JUMP * .8; me.jumps = 1; score(50, t.x, t.y, "Stomp! +5"); burst(t.x + 17, t.y, "#ff6a6a", 18); sound.stomp(); continue; }
        if (me.y > t.y - 12 && me.y - h < t.y + 22) { die("drone"); return; }
      }
    }
    if (me.ground && input.jumpPressed) jump();
    else if (!me.ground && input.jumpPressed && me.jumps < 2) jump();
    input.jumpPressed = false;
    if (me.y > VH + 200) { die("fall"); return; }
    // Coins.
    for (const c of coins) if (!c.got && Math.abs(c.x - me.x) < 22 && c.y > me.y - h - 14 && c.y < me.y + 8) { c.got = true; got++; sound.coin(); burst(c.x, c.y, "#ffd43b", 6); }
    if (me.slide > 0 && me.ground && Math.random() < .5) parts.push({ x: me.x - 12, y: me.y - 2, vx: rand(-120, -40), vy: rand(-60, -10), t: .3, life: .3, c: "rgba(200,210,230,.6)", s: 3 });
    // Keep the city going and clear what's behind.
    while (genX < me.x + viewW() * 1.5 + 600) next();
    const behind = me.x - viewW();
    roofs = roofs.filter(r => r.x + r.w > behind); things = things.filter(t => t.x > behind && !t.dead); coins = coins.filter(c => c.x > behind && !c.got);
    camX += (me.x - viewW() * .28 - camX) * Math.min(1, dt * 12);
  }
  function jump() {
    me.vy = me.ground ? -JUMP : -JUMP2; me.hold = .2; me.jumps = me.ground ? 1 : 2; me.ground = null; me.slide = 0;
    if (me.jumps === 2) { burst(me.x, me.y, "#9fd8ff", 10); sound.jump2(); } else { dust(me.x, me.y, 6); sound.jump(); }
  }
  function die(how) {
    me.alive = false; dead = 0; shake = 12; flashT = .3; sound.hit();
    if (how !== "fall") { me.vy = -500; burst(me.x, me.y - 30, "#ff8aa0", 20); }
  }
  function score(n, x, y, s) { got += n / 10; texts.push({ x, y, s, t: 1 }); }
  function dust(x, y, n) { for (let i = 0; i < n; i++) parts.push({ x: x + rand(-10, 10), y, vx: rand(-140, 40), vy: rand(-90, -20), t: rand(.25, .5), life: .5, c: "rgba(190,200,220,.7)", s: rand(2, 4) }); }
  function burst(x, y, c, n) { for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(60, 260); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(.3, .7), life: .7, c, s: rand(2, 4), g: 500 }); } }

  // ---------- drawing ----------
  let W = 0, H = 0, S = 1, OY = 0, dpr = 1, layers = [];
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    // Always show at least 520 units of road ahead; on tall phones the extra height becomes sky.
    S = Math.min(H / VH, W / 520); OY = H - VH * S;
    // Far skyline layers are painted once and scrolled.
    layers = [[.12, 190, "#1a1f3d", "#ffd98a22"], [.3, 140, "#141831", "#ffd98a44"], [.55, 90, "#0f1226", "#ffe2a066"]].map(([sp, base, col, win]) => {
      const c = document.createElement("canvas"); c.width = 2400; c.height = VH;
      const g = c.getContext("2d"); let x = 0;
      while (x < 2400) {
        const w = rand(60, 160), h = rand(80, 260) + base * .2, y = VH - base - h * .6;
        g.fillStyle = col; g.fillRect(x, y, w, VH - y);
        if (Math.random() < .3) { g.fillRect(x + w * .45, y - 30, 3, 30); }
        g.fillStyle = win;
        for (let wy = y + 10; wy < VH - 20; wy += 14) for (let wx = x + 6; wx < x + w - 8; wx += 12) if (Math.random() < .35) g.fillRect(wx, wy, 5, 7);
        x += w + rand(0, 20);
      }
      return { c, sp };
    });
  }
  function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967295; }
  function drawRoof(r) {
    const x = r.x - camX, y = r.y, w = r.w;
    if (x > viewW() + 50 || x + w < -50) return;
    // Facade with lit windows.
    const g = ctx.createLinearGradient(0, y, 0, VH);
    g.addColorStop(0, `hsl(${r.hue},22%,17%)`); g.addColorStop(1, `hsl(${r.hue},26%,8%)`);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, VH - y + 10);
    let i = 0;
    for (let wy = y + 26; wy < VH; wy += 34) for (let wx = x + 18; wx < x + w - 24; wx += 30) {
      i++;
      if (wx < -30 || wx > viewW() + 30) continue;
      const v = hash(r.seed + i);
      ctx.fillStyle = v < .3 ? `rgba(255,214,140,${.55 + v})` : v < .38 ? "rgba(150,200,255,.55)" : "rgba(0,0,0,.35)";
      ctx.fillRect(wx, wy, 14, 18);
    }
    // Ledge.
    ctx.fillStyle = `hsl(${r.hue},18%,30%)`; ctx.fillRect(x - 4, y - 2, w + 8, 8);
    ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(x - 4, y - 2, w + 8, 2);
    if (r.sign) {
      const sx = x + w * .5 - 60, sy = y + 40, on = Math.sin(time * 3 + r.seed) > -.8;
      ctx.fillStyle = "#0b0c14"; ctx.fillRect(sx, sy, 120, 34);
      ctx.strokeStyle = on ? r.sign : "#333"; ctx.lineWidth = 2; ctx.strokeRect(sx + 3, sy + 3, 114, 28);
      if (on) { ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = r.sign + "33"; ctx.fillRect(sx - 20, sy - 20, 160, 74); ctx.globalCompositeOperation = "source-over"; }
      ctx.fillStyle = on ? r.sign : "#444"; ctx.font = "800 16px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillText(pick2(r.seed), sx + 60, sy + 23);
    }
    if (r.ant >= 0) { const ax = x + w * r.ant; ctx.fillStyle = "#2a2f45"; ctx.fillRect(ax, y - 60, 3, 60); ctx.fillRect(ax - 8, y - 44, 19, 2); ctx.fillStyle = Math.sin(time * 4 + r.seed) > 0 ? "#ff3b4e" : "#5a1a20"; ctx.beginPath(); ctx.arc(ax + 1.5, y - 62, 3, 0, TAU); ctx.fill(); }
    if (r.tower >= 0) { const tx = x + w * r.tower; ctx.fillStyle = "#232842"; ctx.fillRect(tx - 2, y - 40, 3, 40); ctx.fillRect(tx + 30, y - 40, 3, 40); ctx.fillStyle = "#2c3352"; ctx.beginPath(); ctx.ellipse(tx + 15, y - 62, 22, 26, 0, 0, TAU); ctx.fill(); ctx.fillStyle = "#3a4268"; ctx.beginPath(); ctx.moveTo(tx - 9, y - 80); ctx.lineTo(tx + 15, y - 100); ctx.lineTo(tx + 39, y - 80); ctx.fill(); }
  }
  const WORDS = ["NOODLES", "OPEN 24", "HOTEL", "ARCADE", "KLIENTO", "DINER", "RADIO", "TAXI"];
  const pick2 = s => WORDS[s % WORDS.length];
  function drawThing(t) {
    const x = t.x - camX;
    if (x > viewW() + 60 || x < -200) return;
    if (t.k === "crate") {
      const y = t.y - t.h;
      ctx.fillStyle = "#8a5a2b"; ctx.fillRect(x, y, t.w, t.h);
      ctx.strokeStyle = "#5c3a17"; ctx.lineWidth = 3; ctx.strokeRect(x + 1.5, y + 1.5, t.w - 3, t.h - 3);
      ctx.beginPath(); for (let k = 0; k < t.h; k += 42) { ctx.moveTo(x + 3, y + k + 3); ctx.lineTo(x + t.w - 3, y + k + 39); } ctx.stroke();
      ctx.fillStyle = "rgba(255,220,160,.25)"; ctx.fillRect(x, y, t.w, 3);
    } else if (t.k === "pipe") {
      // A steam pipe at head height, held up on two legs: slide under it.
      const top = t.y - 52;
      ctx.fillStyle = "#3b4259"; ctx.fillRect(x + 4, top, 6, 52); ctx.fillRect(x + t.w - 10, top, 6, 52);
      const g = ctx.createLinearGradient(0, top, 0, top + 16); g.addColorStop(0, "#c9d1e6"); g.addColorStop(1, "#5d6684");
      ctx.fillStyle = g; ctx.fillRect(x, top, t.w, 16);
      ctx.fillStyle = "#ffcf3b"; for (let k = 0; k < t.w; k += 24) ctx.fillRect(x + k, top + 6, 12, 4);
      if (Math.random() < .3) parts.push({ x: t.x + rand(0, t.w), y: top, vx: rand(-20, 20), vy: rand(-60, -30), t: .6, life: .6, c: "rgba(220,230,255,.25)", s: rand(4, 8) });
    } else if (t.k === "drone") {
      const y = t.y;
      ctx.fillStyle = "#1c2033"; ctx.fillRect(x + 4, y - 8, 26, 12);
      ctx.fillStyle = "#ff4d6a"; ctx.beginPath(); ctx.arc(x + 17, y - 2, 4, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(x + 17, y - 2, 0, x + 17, y - 2, 30); g.addColorStop(0, "rgba(255,77,106,.4)"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(x - 13, y - 32, 60, 60); ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "#9aa3c0"; ctx.lineWidth = 2; const sp = Math.sin(time * 60) * 9;
      for (const px of [x + 2, x + 32]) { ctx.beginPath(); ctx.moveTo(px - sp, y - 12); ctx.lineTo(px + sp, y - 12); ctx.stroke(); }
      ctx.fillStyle = "#2a3048"; ctx.fillRect(x + 1, y - 11, 3, 4); ctx.fillRect(x + 30, y - 11, 3, 4);
    }
  }
  function drawRunner() {
    const x = me.x - camX, y = me.y, slide = me.slide > 0 && me.ground, air = !me.ground;
    ctx.save(); ctx.translate(x, y);
    if (!me.alive) ctx.rotate(dead * 6);
    const ph = me.run, sw = Math.sin(ph), sw2 = Math.sin(ph + Math.PI);
    const limb = (x1, y1, a1, l1, a2, l2, w, col) => {
      const kx = x1 + Math.sin(a1) * l1, ky = y1 + Math.cos(a1) * l1, fx = kx + Math.sin(a2) * l2, fy = ky + Math.cos(a2) * l2;
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
    };
    if (slide) {
      // Sliding: low, leaning back, one leg forward.
      limb(-2, -14, 1.9, 15, 1.6, 14, 6, "#2a3a6a");
      ctx.fillStyle = "#ff5468"; ctx.beginPath(); ctx.ellipse(-8, -16, 14, 8, -.3, 0, TAU); ctx.fill();
      ctx.fillStyle = "#f1c7a6"; ctx.beginPath(); ctx.arc(-20, -24, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = "#1d1d2b"; ctx.beginPath(); ctx.arc(-21, -26, 7, Math.PI, TAU); ctx.fill();
      limb(-12, -18, -1.2, 10, -1.5, 9, 4, "#ff5468");
    } else {
      const lean = air ? .05 : .18;
      ctx.rotate(lean);
      const a = air ? [.9, -.4] : [sw * .9, sw2 * .9], kneeBend = air ? 1.4 : .9;
      // Back leg and arm first, so the front ones draw on top.
      limb(0, -30, a[1], 15, a[1] - Math.max(0, -Math.sin(ph + Math.PI)) * kneeBend - .2, 15, 6, "#22305a");
      limb(0, -50, -a[1] * .8, 11, -a[1] * .8 - .9, 10, 4, "#c83b4e");
      // Scarf streaming behind.
      ctx.strokeStyle = "#ffd43b"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-2, -52);
      for (let i = 1; i <= 4; i++) ctx.lineTo(-2 - i * 7, -52 + Math.sin(time * 18 + i) * 3 + i * 1.5); ctx.stroke();
      const tg = ctx.createLinearGradient(-8, -54, 8, -28); tg.addColorStop(0, "#ff6a7c"); tg.addColorStop(1, "#c83b4e");
      ctx.fillStyle = tg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-8, -56, 16, 28, 6) : ctx.rect(-8, -56, 16, 28); ctx.fill();
      limb(0, -30, a[0], 15, a[0] - Math.max(0, -Math.sin(ph)) * kneeBend - .2, 15, 6, "#2a3a6a");
      ctx.fillStyle = "#f1c7a6"; ctx.beginPath(); ctx.arc(2, -64, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = "#1d1d2b"; ctx.beginPath(); ctx.arc(1, -66, 8.5, Math.PI * 1.05, Math.PI * 2.1); ctx.fill();
      ctx.fillStyle = "#38d9f5"; ctx.fillRect(4, -67, 6, 3);
      limb(0, -50, a[0] * .8, 11, a[0] * .8 - .9, 10, 4, "#ff6a7c");
    }
    ctx.restore();
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#070a1c"); sky.addColorStop(.6, "#1d1640"); sky.addColorStop(1, "#3a1d4a");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(0, OY); ctx.scale(S, S);
    if (shake) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    const vw = viewW();
    // Moon and stars.
    for (let i = 0; i < 70; i++) { const x = (hash(i * 7) * vw * 1.2 - camX * .02) % (vw * 1.2), y = hash(i * 13) * 260; ctx.fillStyle = `rgba(255,255,255,${.3 + hash(i) * .5})`; ctx.fillRect((x + vw * 1.2) % (vw * 1.2), y, 1.5, 1.5); }
    const mx = vw * .78, my = 90, mg = ctx.createRadialGradient(mx, my, 20, mx, my, 120); mg.addColorStop(0, "rgba(255,240,210,.35)"); mg.addColorStop(1, "rgba(255,240,210,0)");
    ctx.fillStyle = mg; ctx.fillRect(mx - 120, my - 120, 240, 240);
    ctx.fillStyle = "#fff4dc"; ctx.beginPath(); ctx.arc(mx, my, 34, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(200,190,170,.35)"; ctx.beginPath(); ctx.arc(mx - 10, my - 6, 7, 0, TAU); ctx.arc(mx + 12, my + 10, 5, 0, TAU); ctx.fill();
    for (const L of layers) { const off = -(camX * L.sp) % 2400; ctx.drawImage(L.c, off, 0); ctx.drawImage(L.c, off + 2400, 0); if (off + 4800 < vw) ctx.drawImage(L.c, off + 4800, 0); }
    // Haze between the far city and the rooftops.
    const hz = ctx.createLinearGradient(0, 300, 0, VH); hz.addColorStop(0, "rgba(60,30,90,0)"); hz.addColorStop(1, "rgba(60,30,90,.35)"); ctx.fillStyle = hz; ctx.fillRect(0, 300, vw, VH);
    for (const r of roofs) drawRoof(r);
    for (const t of things) if (!t.dead) drawThing(t);
    // Coins.
    for (const c of coins) {
      const x = c.x - camX; if (x < -20 || x > vw + 20) continue;
      const w = Math.abs(Math.cos(time * 4 + c.x * .01)) * 9 + 1.5;
      ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(x, c.y, 0, x, c.y, 18); g.addColorStop(0, "rgba(255,212,59,.35)"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(x - 18, c.y - 18, 36, 36); ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#ffd43b"; ctx.beginPath(); ctx.ellipse(x, c.y, w, 10, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff2a8"; ctx.beginPath(); ctx.ellipse(x - w * .3, c.y - 3, w * .3, 3, 0, 0, TAU); ctx.fill();
    }
    drawRunner();
    for (const p of parts) { ctx.globalAlpha = clamp(p.t / p.life, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(p.x - camX - p.s / 2, p.y - p.s / 2, p.s, p.s); }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center"; ctx.font = "800 16px system-ui,sans-serif";
    for (const t of texts) { ctx.globalAlpha = clamp(t.t * 2, 0, 1); ctx.fillStyle = "#ffe27a"; ctx.fillText(t.s, t.x - camX, t.y); }
    ctx.globalAlpha = 1;
    // Light rain and speed streaks.
    ctx.strokeStyle = "rgba(170,190,255,.22)"; ctx.lineWidth = 1; ctx.beginPath();
    for (const d of rain) { d.y += .012 * (1 + speed / 900); d.x -= .002 * speed / 400; if (d.y > 1) { d.y = 0; d.x = Math.random() * 1.2; } if (d.x < -.1) d.x = 1.1; const x = d.x * vw, y = d.y * VH; ctx.moveTo(x, y); ctx.lineTo(x - d.l * .4, y + d.l); }
    ctx.stroke();
    ctx.restore();
    if (flashT > 0) { ctx.fillStyle = `rgba(255,80,100,${flashT})`; ctx.fillRect(0, 0, W, H); }
    $("dist").textContent = Math.floor(dist) + " m";
    $("coins").textContent = "● " + Math.floor(got);
    $("hbest").textContent = save.best ? "Best " + save.best + " m" : "";
  }

  // ---------- screens ----------
  function screen(title, text, btn) {
    $("ptitle").textContent = title; $("ptext").textContent = text; $("go").textContent = btn;
    $("best").textContent = save.best ? "Best: " + save.best + " m · most coins: " + save.bestCoins : "";
    $("panel").hidden = false; $("pause").hidden = true; $("go").focus({ preventScroll: true });
  }
  function play() {
    if (state === "menu" || state === "over") reset();
    state = "play"; $("panel").hidden = true; $("pause").hidden = false; sound.wake(); last = performance.now();
    input.jump = input.down = input.jumpPressed = false;
  }
  function pause() { if (state === "play") { state = "pause"; screen("Paused", "Catch your breath.", "Keep running"); } }
  function over() {
    if (state !== "play") return;
    state = "over";
    const d = Math.floor(dist), c = Math.floor(got), rec = d > save.best;
    if (rec) save.best = d;
    save.bestCoins = Math.max(save.bestCoins, c); persist();
    screen("Wiped out!", (rec ? "New best! " : "") + "You ran " + d + " m and grabbed " + c + " coins.", "Run again");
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
      jump() { tone(300, .14, "square", .05, 600); }, jump2() { tone(500, .16, "square", .05, 1000); },
      land() { tone(120, .06, "triangle", .1); }, coin() { tone(988, .06, "square", .04); tone(1319, .1, "square", .04, 0, .05); },
      stomp() { tone(200, .15, "square", .1, 80); }, hit() { tone(220, .5, "sawtooth", .12, 50); }
    };
  })();
  function mute() { save.muted = !save.muted; persist(); $("mute").textContent = save.muted ? "Sound off" : "Sound on"; }

  // ---------- input ----------
  const input = { jump: false, down: false, jumpPressed: false };
  const JUMPK = ["Space", "ArrowUp", "KeyW"], DOWNK = ["ArrowDown", "KeyS"];
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (JUMPK.includes(e.code) || DOWNK.includes(e.code)) e.preventDefault();
    if (state !== "play") { if (!e.repeat && (e.code === "Space" || e.code === "Enter") && document.activeElement !== $("go")) play(); else if (!e.repeat && (e.code === "KeyP" || e.code === "Escape") && state === "pause") play(); return; }
    if (JUMPK.includes(e.code)) { if (!e.repeat) input.jumpPressed = true; input.jump = true; }
    else if (DOWNK.includes(e.code)) input.down = true;
    else if (!e.repeat && (e.code === "KeyP" || e.code === "Escape")) pause();
    else if (!e.repeat && e.code === "KeyM") mute();
  });
  addEventListener("keyup", e => { if (JUMPK.includes(e.code)) input.jump = false; if (DOWNK.includes(e.code)) input.down = false; });
  // Touch: the right side jumps (hold for higher), the left side slides.
  const touches = new Map();
  cv.addEventListener("pointerdown", e => {
    if (state !== "play") return;
    const b = cv.getBoundingClientRect(), right = e.pointerType === "mouse" || e.clientX - b.left > b.width * .4;
    touches.set(e.pointerId, right ? "jump" : "down");
    if (right) { input.jumpPressed = true; input.jump = true; } else input.down = true;
  });
  const lift = e => { const k = touches.get(e.pointerId); touches.delete(e.pointerId); if (k === "jump") input.jump = [...touches.values()].includes("jump"); if (k === "down") input.down = [...touches.values()].includes("down"); };
  addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
  addEventListener("blur", () => { input.jump = input.down = false; touches.clear(); pause(); });
  addEventListener("resize", resize);
  $("go").addEventListener("click", play);
  $("pause").addEventListener("click", pause);
  $("mute").addEventListener("click", mute);
  $("mute").textContent = save.muted ? "Sound off" : "Sound on";

  // ---------- loop ----------
  let last = performance.now(), acc = 0;
  const DT = 1 / 120;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (state === "play") { acc += dt; while (acc >= DT && state === "play") { step(DT); acc -= DT; } } else { acc = 0; time += dt * .2; }
    draw();
    requestAnimationFrame(frame);
  }
  resize(); reset();
  screen("Rooftop Run", "Race across the city rooftops at night. Jump the gaps, slide under pipes, hop over crates and stomp the drones. It gets faster the longer you last.", "Start running");
  requestAnimationFrame(frame);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__roof = { step, reset, play, input, get s() { return { state, me, roofs, things, coins, speed, dist, got }; } };
})();
