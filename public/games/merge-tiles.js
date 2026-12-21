// Merge Tiles: an original number-merging puzzle for Kliento.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const board = $("board"), layer = $("tiles");
  const STORE = "kliento.merge.v1";
  let save = { best: { 4: 0, 5: 0 }, top: { 4: 0, 5: 0 }, size: 4, muted: false, game: null };
  try { const s = JSON.parse(localStorage.getItem(STORE)); if (s) Object.assign(save, s); } catch (e) { }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { } };

  let N = save.size, tiles = [], score = 0, undos = 3, history = [], won = false, keepGoing = false, over = false, nextId = 1, pending = [], timer = 0;
  const ANIM = 110;

  // ---------- board ----------
  function grid() { const g = Array.from({ length: N }, () => new Array(N).fill(null)); for (const t of tiles) if (!t.gone) g[t.r][t.c] = t; return g; }
  function empty() { const g = grid(), out = []; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!g[r][c]) out.push([r, c]); return out; }
  function addRandom() {
    const e = empty(); if (!e.length) return;
    const [r, c] = e[Math.floor(Math.random() * e.length)];
    make(r, c, Math.random() < .9 ? 2 : 4, "new");
  }
  function make(r, c, v, cls) {
    const t = { id: nextId++, r, c, v, el: document.createElement("div") };
    t.el.className = "tile" + (cls ? " " + cls : "");
    layer.appendChild(t.el); paint(t); place(t);
    tiles.push(t); return t;
  }
  function paint(t) {
    t.el.textContent = t.v;
    t.el.dataset.v = t.v > 131072 ? "big" : t.v;
    t.el.style.fontSize = (t.v >= 100000 ? .26 : t.v >= 10000 ? .3 : t.v >= 1000 ? .36 : t.v >= 100 ? .44 : .52) * cellPx + "px";
  }
  let cellPx = 80, gapPx = 10;
  function place(t) {
    t.el.style.width = t.el.style.height = cellPx + "px";
    t.el.style.transform = `translate(${gapPx + t.c * (cellPx + gapPx)}px,${gapPx + t.r * (cellPx + gapPx)}px)`;
  }
  function layout() {
    const w = board.clientWidth;
    gapPx = Math.max(6, Math.round(w * (N === 4 ? .028 : .022)));
    cellPx = (w - gapPx * (N + 1)) / N;
    const bg = $("cells"); bg.innerHTML = "";
    for (let i = 0; i < N * N; i++) {
      const d = document.createElement("div"); d.className = "cell";
      d.style.width = d.style.height = cellPx + "px";
      d.style.transform = `translate(${gapPx + (i % N) * (cellPx + gapPx)}px,${gapPx + Math.floor(i / N) * (cellPx + gapPx)}px)`;
      bg.appendChild(d);
    }
    layer.classList.add("still");
    for (const t of tiles) { place(t); paint(t); }
    void layer.offsetWidth; layer.classList.remove("still");
  }

  // ---------- moves ----------
  function settle() { const p = pending; pending = []; for (const f of p) f(); }
  function snapshot() { return { cells: tiles.filter(t => !t.gone).map(t => [t.r, t.c, t.v]), score, won, keepGoing }; }
  function move(dir) {
    if (over || $("msg").dataset.open === "1") return;
    settle();
    const before = snapshot();
    const vec = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] }[dir];
    const g = grid(), order = [...Array(N).keys()];
    if (vec[0] === 1) order.reverse(); const rows = order.slice();
    const cols = [...Array(N).keys()]; if (vec[1] === 1) cols.reverse();
    let moved = false, gained = 0;
    const mergedAt = new Set();
    for (const r of rows) for (const c of cols) {
      const t = g[r][c]; if (!t) continue;
      let nr = r, nc = c;
      while (true) {
        const rr = nr + vec[0], cc = nc + vec[1];
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) break;
        const o = g[rr][cc];
        if (!o) { nr = rr; nc = cc; continue; }
        if (o.v === t.v && !mergedAt.has(rr * N + cc)) {
          // Merge: this tile slides into the other, which doubles once the slide finishes.
          g[r][c] = null; mergedAt.add(rr * N + cc);
          t.r = rr; t.c = cc; t.gone = true; place(t);
          const nv = o.v * 2; gained += nv; o.v = nv;
          pending.push(() => { t.el.remove(); paint(o); o.el.classList.remove("pop"); void o.el.offsetWidth; o.el.classList.add("pop"); });
          moved = true;
          nr = null; break;
        }
        break;
      }
      if (nr === null) continue;
      if (nr !== r || nc !== c) { g[r][c] = null; g[nr][nc] = t; t.r = nr; t.c = nc; place(t); moved = true; }
    }
    if (!moved) { bump(dir); return; }
    history.push(before); if (history.length > 20) history.shift();
    score += gained;
    if (gained) { floatScore(gained); sound.merge(Math.max(...tiles.filter(t => !t.gone).map(t => t.v))); } else sound.slide();
    // The slide finishes after ANIM ms, or at once if another move comes in first.
    pending.push(() => { tiles = tiles.filter(x => !x.gone); addRandom(); after(); });
    clearTimeout(timer); timer = setTimeout(settle, ANIM);
    hud();
  }
  function after() {
    const top = Math.max(...tiles.map(t => t.v));
    if (top > (save.top[N] || 0)) save.top[N] = top;
    if (score > (save.best[N] || 0)) save.best[N] = score;
    if (!won && top >= 2048) { won = true; sound.win(); message("You made 2048!", "Keep going for a bigger tile, or start over.", true); }
    if (!canMove()) { over = true; sound.over(); message("No moves left", "You scored " + score.toLocaleString() + ". Biggest tile: " + top + ".", false); }
    store(); hud();
  }
  function canMove() {
    if (empty().length) return true;
    const g = grid();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const v = g[r][c].v; if ((c + 1 < N && g[r][c + 1].v === v) || (r + 1 < N && g[r + 1][c].v === v)) return true; }
    return false;
  }
  function bump(dir) {
    board.classList.remove("bump-left", "bump-right", "bump-up", "bump-down"); void board.offsetWidth; board.classList.add("bump-" + dir);
  }
  function floatScore(n) {
    const f = document.createElement("div"); f.className = "plus"; f.textContent = "+" + n;
    $("scorebox").appendChild(f); setTimeout(() => f.remove(), 700);
  }

  // ---------- game flow ----------
  function newGame(size) {
    settle();
    if (size) { N = size; save.size = size; }
    tiles.forEach(t => t.el.remove()); tiles = [];
    score = 0; undos = 3; history = []; won = false; over = false; closeMsg();
    layout(); addRandom(); addRandom(); store(); hud();
  }
  function restore(s) {
    tiles.forEach(t => t.el.remove()); tiles = [];
    for (const [r, c, v] of s.cells) make(r, c, v);
    score = s.score; won = s.won; over = false;
  }
  function undo() {
    if (!history.length || undos <= 0) return;
    settle();
    restore(history.pop()); undos--; closeMsg(); store(); hud(); sound.undo();
  }
  function store() { save.game = { N, cells: tiles.filter(t => !t.gone).map(t => [t.r, t.c, t.v]), score, undos, won }; persist(); }
  function message(title, text, canContinue) {
    $("mtitle").textContent = title; $("mtext").textContent = text;
    $("keep").hidden = !canContinue; $("msg").dataset.open = "1"; $("msg").hidden = false;
    (canContinue ? $("keep") : $("again")).focus({ preventScroll: true });
  }
  function closeMsg() { $("msg").hidden = true; $("msg").dataset.open = "0"; }
  function hud() {
    $("score").textContent = score.toLocaleString();
    $("best").textContent = Math.max(save.best[N] || 0, score).toLocaleString();
    $("undo").textContent = "Undo (" + undos + ")"; $("undo").disabled = !history.length || undos <= 0;
    for (const b of document.querySelectorAll("[data-size]")) b.setAttribute("aria-pressed", String(+b.dataset.size === N));
    board.dataset.n = N;
  }

  // ---------- sound ----------
  const sound = (() => {
    let ac = null;
    const ok = () => { if (save.muted) return false; if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return false; } if (ac.state === "suspended") ac.resume(); return true; };
    function tone(f, d, type, v, delay = 0) {
      if (!ok()) return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d);
    }
    return {
      slide() { tone(220, .05, "triangle", .04); },
      merge(top) { tone(330 + Math.log2(top) * 40, .1, "triangle", .09); },
      undo() { tone(440, .08, "sine", .06); tone(330, .1, "sine", .06, .06); },
      win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, .25, "triangle", .1, i * .1)); },
      over() { [392, 330, 262].forEach((f, i) => tone(f, .3, "triangle", .1, i * .15)); }
    };
  })();

  // ---------- input ----------
  const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down" };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.code]) { e.preventDefault(); move(KEYS[e.code]); }
    else if (e.code === "KeyZ" || e.code === "KeyU") undo();
    else if (e.code === "KeyR" && !e.repeat) newGame();
  });
  let sw = null;
  board.addEventListener("pointerdown", e => { sw = { x: e.clientX, y: e.clientY, id: e.pointerId }; try { board.setPointerCapture(e.pointerId); } catch (err) { } });
  board.addEventListener("pointerup", e => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  });
  board.addEventListener("pointercancel", () => { sw = null; });
  $("new").addEventListener("click", () => newGame());
  $("undo").addEventListener("click", undo);
  $("again").addEventListener("click", () => newGame());
  $("keep").addEventListener("click", () => { keepGoing = true; closeMsg(); });
  document.querySelectorAll("[data-size]").forEach(b => b.addEventListener("click", () => { if (+b.dataset.size !== N) newGame(+b.dataset.size); }));
  $("mute").addEventListener("click", () => { save.muted = !save.muted; persist(); $("mute").textContent = save.muted ? "Sound off" : "Sound on"; });
  $("mute").textContent = save.muted ? "Sound off" : "Sound on";
  addEventListener("resize", layout);

  // Pick up where you left off.
  const g = save.game;
  if (g && g.cells && g.cells.length && (g.N === 4 || g.N === 5)) {
    N = g.N; layout(); restore({ cells: g.cells, score: g.score, won: g.won }); undos = g.undos ?? 3; over = !canMove(); hud();
    if (over) message("No moves left", "You scored " + score.toLocaleString() + ".", false);
  } else newGame(save.size);

  if (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    window.__merge = { move, undo, newGame, settle, get s() { return { N, score, over, won, undos, tiles: tiles.filter(t => !t.gone).map(t => [t.r, t.c, t.v]) }; } };
})();
