// Arena Sandbox UI: menus (DOM) + arena (canvas).
(function () {
const D = ArenaData, E = ArenaEngine, A = ArenaAI, ART = ArenaArt;
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const UNIT_COLOR = {}; D.CARDS.forEach(c => { if (c.unit && !UNIT_COLOR[c.unit]) UNIT_COLOR[c.unit] = { color: c.color, glyph: c.glyph, cid: c.id }; });
UNIT_COLOR.titanling = { color: '#8a7f6e', glyph: 'rock', cid: 'titan' }; UNIT_COLOR.ashling = { color: '#b8402a', glyph: 'ash', cid: 'ashwyrm' }; UNIT_COLOR.grinling = UNIT_COLOR.grinling || { color: '#6cc46c', glyph: 'dagger', cid: 'grinlings' }; UNIT_COLOR.rattler.cid = 'rattlers'; UNIT_COLOR.garg.cid = 'gargs';
const SIDE_COL = ['#3fd0e0', '#ff7a45'];
function validDecks(d) { const ok = a => Array.isArray(a) && a.length >= 1 && a.length <= 8 && new Set(a).size === a.length && a.every(id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(D.CARD, id));
  return Array.isArray(d) && d.length === 2 && ok(d[0]) && ok(d[1]) ? d : [D.DEFAULT_DECKS.tusker.slice(), D.DEFAULT_DECKS.colossus.slice()]; }
const UNIT_SCALE = 1.32; // render-only troop scale so troops read well next to towers
const store = { get(k, d) { try { const v = localStorage.getItem('as_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('as_' + k, JSON.stringify(v)); } catch (e) { } } };

const S = {
  mode: 'match', b: null, ai: null, drill: null, speed: 1, acc: 0, sel: -1, drag: null, pointer: null,
  spawn: null, spawnSide: 1, spawnAny: false, showRanges: false, showTargets: false, aiOn: true, aiLevel: store.get('aiLevel', 3), effects: store.get('effects', 'high'),
  decks: validDecks(store.get('decks', null)), triple: true, deckSide: 0, handKey: '', me: 0, net: null, viewing: false,
};

function newBattle(mode, o = {}) { S.advAcc = 0;
  S.mode = mode; const online = mode === 'online';
  S.b = new E.Battle({ decks: o.decks || S.decks, seed: o.seed || ((Date.now() & 0xffff) || 1), tripleOT: true });
  styPreload(S.b); S.ai = new A.AI(S.b, 1, S.aiLevel); S.aiOn = !online; S.me = online ? o.me : 0; S.net = null;
  cv.classList.remove('ending'); S.drill = null; S.demo = null; S.inspect = 0; S.hover = 0; S.sel = -1; S.spawn = null; S.speed = 1; S.handKey = ''; S.resultShown = false; S.lastEn = -1; S.prevHand = null; S.supKey = ''; S.chipKey = ''; S.acc = 0; clearTimeout(S.resT);
  document.body.classList.toggle('online', online);
}
// ---------- layout
const FRAME = { mx: 1.5, my: 2.5 };
let L = { ts: 20, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
const AB = {}; function arenaBack(img) { // cached once per size/art: cover-fit, blurred, darkened copy of the arena art
  const k = img.src + L.w + 'x' + L.h; if (AB.k === k) return AB.c; const w = Math.max(64, Math.round(L.w / 4)), h = Math.max(64, Math.round(L.h / 4)), cc = AB.c || document.createElement('canvas'); cc.width = w; cc.height = h; const g = cc.getContext('2d');
  const sc = Math.max(w / img.width, h / img.height); g.filter = 'blur(6px) brightness(.55) saturate(1.1)'; g.drawImage(img, (w - img.width * sc) / 2, (h - img.height * sc) / 2, img.width * sc, img.height * sc); g.filter = 'none';
  const gr = g.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, w * .7); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); AB.k = k; AB.c = cc; return cc; }
function resize() {
  const r = cv.getBoundingClientRect(); L.dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * L.dpr); cv.height = Math.round(r.height * L.dpr); L.w = r.width; L.h = r.height;
  // fill the viewport: the arena art bleeds 1.5/2.5 tiles past the board, so only a thin rim is reserved
  L.ts = Math.min(r.width / (E.W + .7), r.height / (E.H + 1.6)); L.ox = (r.width - L.ts * E.W) / 2; L.oy = (r.height - L.ts * E.H) / 2;
}
const sx = x => L.ox + x * L.ts, sy = y => L.oy + (E.H - y) * L.ts;
const MUZ = () => window.ARENA_MUZZLE || {};
// pseudo-3D camera tilt: things further up the board draw a touch smaller (visual only; hit-tests untouched)
const depthK = y => 1.035 - .07 * Math.max(0, Math.min(1, y / E.H));
const FXHI = () => S.effects !== 'low';
const ANDROID = /Android/i.test(navigator.userAgent); // no runtime offscreen-canvas art passes on Android (they came back as streaks)
function setMuzzle(st, X, Y) { st.mz = [wx(X), wy(Y)]; st.mzT = VFX.t; }
function setTorso(st, X, Y) { st.tor = [wx(X), wy(Y)]; st.torT = VFX.t; }
function muzzleOf(id, fx, fy) { const st = id != null && RS.get(id); return st && st.mz && VFX.t - st.mzT < .6 ? st.mz : [fx, fy]; }
function torsoOf(id, fx, fy) { const st = id != null && RS.get(id); return st && st.tor && VFX.t - st.torT < .6 ? st.tor : [fx, fy]; }
const wx = px => (px - L.ox) / L.ts, wy = py => E.H - (py - L.oy) / L.ts;

// ---------- online: the guest sees the board turned 180 degrees so its own side is at the bottom. This only swaps
// a temporary view for drawing/HUD; every original value is restored afterwards, so the lockstep sim is never touched.
const MX = ['x', 'x2', 'tx', 'sx'], MY = ['y', 'y2', 'ty', 'sy', 'y0'];
function withView(fn) {
  const b = S.b; if (!b || S.me !== 1) { S.viewing = true; try { return fn(); } finally { S.viewing = false; } }
  const saved = [], seen = new Set();
  const set = (o, k, v) => { saved.push(o, k, o[k]); o[k] = v; };
  const flip = o => { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o);
    for (const k of MX) if (typeof o[k] === 'number') set(o, k, E.W - o[k]);
    for (const k of MY) if (typeof o[k] === 'number') set(o, k, E.H - o[k]);
    if (o.side === 0 || o.side === 1) set(o, 'side', 1 - o.side);
    if (typeof o.dir === 'number') set(o, 'dir', -o.dir);
    if (o.tower && (o.lane === 0 || o.lane === 1)) set(o, 'lane', 1 - o.lane);
    if ((o.type === 'end' || o.type === 'end-ignored') && (o.winner === 0 || o.winner === 1)) set(o, 'winner', 1 - o.winner); };
  for (const list of [b.ents, b.projs, b.effects, b.fx, b.events]) for (const o of list) flip(o);
  for (const p of b.players) flip(p);
  const P = b.players, T = b.towers, w = b.winner; b.players = [P[1], P[0]]; b.towers = [T[1], T[0]]; if (w === 0 || w === 1) b.winner = 1 - w;
  S.viewing = true;
  try { return fn(); } finally { S.viewing = false; b.players = P; b.towers = T; b.winner = w; for (let i = saved.length - 3; i >= 0; i -= 3) saved[i][saved[i + 1]] = saved[i + 2]; }
}
const meP = () => S.b.players[S.viewing ? 0 : S.me];
const toActual = q => S.me === 1 ? { x: E.W - q.x, y: E.H - q.y } : q;

// ---------- VFX: per-entity render state, particles, damage numbers, shake
const RS = new Map(), FALL = new Map();
const VFX = { parts: [], chunks: [], nums: [], dead: [], shake: 0, t: 0, seen: new WeakSet(), battle: null };
const rnd = (a, b) => a + Math.random() * (b - a);
function chunks(x, y, n, side) { const cols = ['#8a7f6c', '#b5a88e', '#6b6253', side ? '#c8463c' : '#3a7fd0', '#d9b26a'];
  for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(1.2, 4.2); VFX.chunks.push({ x: x + rnd(-.4, .4), y: y + rnd(-.3, .3), z: rnd(.4, 1.4), vx: Math.cos(a) * v * 1.25, vy: Math.sin(a) * v * .85, vz: rnd(3, 7.5), r: rnd(0, 6.283), vr: rnd(-12, 12), s: rnd(.24, .48), c: cols[i % cols.length], t: rnd(1.8, 2.8), b: 0 }); } }
function drawChunks() { const c = ctx, ts = L.ts; for (const q of VFX.chunks) { const a = Math.min(1, q.t * 1.5), w = q.s * ts;
    c.globalAlpha = a * .35; c.fillStyle = '#000'; c.beginPath(); c.ellipse(sx(q.x), sy(q.y), w * .7, w * .35, 0, 0, 7); c.fill();
    c.globalAlpha = a; c.save(); c.translate(sx(q.x), sy(q.y + q.z * .5)); c.rotate(q.r); c.fillStyle = q.c; c.strokeStyle = '#2a160c'; c.lineWidth = Math.max(1, w * .16); c.fillRect(-w / 2, -w * .35, w, w * .7); c.strokeRect(-w / 2, -w * .35, w, w * .7); c.fillStyle = '#fff3'; c.fillRect(-w / 2, -w * .35, w, w * .2); c.restore(); } c.globalAlpha = 1; }
function burst(x, y, n, cols, spd, life, size, up) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(.3, 1) * spd; VFX.parts.push({ x, y, z: rnd(0, .3), vx: Math.cos(a) * v, vy: Math.sin(a) * v * .7, vz: rnd(.5, 1) * (up || 3), t: life * rnd(.6, 1), t0: life, c: cols[i % cols.length], r: size * rnd(.6, 1.2) }); } }
function vfxUpdate(dt) {
  const b = S.b; VFX.newTick = VFX.lastSimT !== b.t; VFX.lastSimT = b.t; if (VFX.battle !== b) { VFX.battle = b; RS.clear(); FALL.clear(); VFX.parts.length = 0; VFX.nums.length = 0; VFX.dead = []; VFX.shake = 0; VFX.fresh = true; for (const k of ['chunks', 'smoke', 'decals', 'flashes', 'waves', 'tracers', 'jets', 'arcs', 'streaks', 'burning']) VFX[k] = []; VFX.effPrev = new Set(); VFX.hitstop = 0; }
  VFX.t += dt; VFX.shake *= Math.pow(.03, dt); if (VFX.shake < .01) VFX.shake = 0;
  const live = new Set();
  for (const e of b.ents) { if (e.dead) continue; live.add(e.id);
    let st = RS.get(e.id);
    if (!st) { st = { x: e.x, y: e.y, px: e.x, py: e.y, tx: e.x, ty: e.y, mvA: 0, lastMv: -9, hp: e.hp, face: 1, flash: 0, walk: rnd(0, 6), ph: rnd(0, 6), born: VFX.t, side: e.side, uid: e.uid, air: !!e.s.air, tower: !!e.tower, col: (UNIT_COLOR[e.uid] || {}).color || '#ccc' }; RS.set(e.id, st);
      if (!e.tower && !VFX.fresh) burst(e.x, e.y, 10, ['#fff', SIDE_COL[e.side], '#ffe9a8'], 2.2, .45, .09, 1.5); }
    // render interpolation (render-only, never touches the sim): keep the last two tick positions and draw between them by the frame alpha RA
    if (VFX.newTick) { st.px = st.tx; st.py = st.ty; st.tx = e.x; st.ty = e.y; if (Math.hypot(st.tx - st.px, st.ty - st.py) > 1.5) { st.px = st.tx; st.py = st.ty; } }
    const ix = st.px + (st.tx - st.px) * RA, iy = st.py + (st.ty - st.py) * RA;
    const dx = ix - st.x, dy = iy - st.y, mv = Math.hypot(dx, dy);
    if (Math.abs(st.vx || 0) > .008) st.face = st.vx > 0 ? 1 : -1; else if (e.target && !e.target.dead && e.attacking) st.face = e.target.x >= e.x ? 1 : -1;
    if (st.up === undefined) st.up = e.side === 0;
    if (e.attacking && e.target && !e.target.dead) { if (Math.abs(e.target.y - e.y) > .25) st.up = e.target.y > e.y; } else if ((st.vy || 0) > .01) st.up = true; else if ((st.vy || 0) < -.01) st.up = false;
    { const kv = dt > 0 ? 1 - Math.pow(.85, dt * 60) : 0; // frame-rate independent smoothing
      st.vx = (st.vx || 0) * (1 - kv) + (dt > 0 ? Math.max(-.15, Math.min(.15, dx / Math.max(dt, .001) * .04)) : 0) * kv; st.vy = (st.vy || 0) * (1 - kv) + (dt > 0 ? Math.max(-.15, Math.min(.15, dy / Math.max(dt, .001) * .04)) : 0) * kv; }
    if (dt > 0 && mv / dt > .05) st.lastMv = VFX.t; // moving with a short hold, so a frame without a sim tick never flips walk <-> idle
    st.moving = !e.attacking && VFX.t - st.lastMv < .12; st.walk += mv * 11 * ((e.s && e.s.spd >= 90) ? 1.3 : 1); // walk cycle driven by distance travelled (11 rad per tile = one stride pair per ~0.57 tiles): no foot sliding
    st.mvA += ((st.moving ? 1 : 0) - st.mvA) * (dt > 0 ? 1 - Math.pow(.001, dt) : 0); // eased start/stop for bob + squash
    if (e.hp < st.hp - .5) { const d = st.hp - e.hp; st.flash = .14; if (!e.tower) st.kx = -st.face * Math.min(.18, .05 + d / Math.max(1, e.maxHp) * .6); const n = VFX.nums.find(q => q.id === e.id && q.t > .55 && (q.age || 0) < .45); if (n) { n.v += d; n.t = Math.max(n.t, .75); } else VFX.nums.push({ dx: rnd(-.5, .5), big: d > Math.max(1, e.maxHp) * .15, id: e.id, x: e.x + rnd(-.25, .25), y: e.y + (e.s.air ? .55 : 0) + (e.tower ? e.s.foot * .55 : .9), v: d, t: .9, tower: !!e.tower }); }
    st.flash = Math.max(0, st.flash - dt); st.kx = (st.kx || 0) * Math.pow(.0005, dt); st.x = ix; st.y = iy; st.hp = e.hp; st.e = e;
    // render smoothing: the sim moves in 30 Hz steps; ease the drawn position toward it (snap on teleports: deploy, tunnel, knockback > 1.5 tiles)
    if (st.rx === undefined || Math.hypot(e.x - st.rx, e.y - st.ry) > 1.5) { st.rx = e.x; st.ry = e.y; } else { const k = Math.min(1, dt * 16); st.rx += (e.x - st.rx) * k; st.ry += (e.y - st.ry) * k; }
  }
  for (const [id, st] of RS) if (!live.has(id)) { RS.delete(id);
    if (st.tower) { FALL.set(id, VFX.t); chunks(st.x, st.y, FXHI() ? 22 : 10, st.side); burst(st.x, st.y, 46, ['#8d8577', '#b9ad97', '#5f584c', '#ffd27a', '#ff8a3a'], 5, 1.1, .2, 6); explode(st.x, st.y + .5, 2.6, { silent: true }); VFX.burning.push({ x: st.x, y: st.y, t: 9 }); VFX.shake = Math.max(VFX.shake, 1); VFX.hitstop = Math.max(VFX.hitstop, .12); sfx('tower_destroy', { vol: 1, force: true }); buzz(2); if (st.side === 0) VFX.vig = 1; }
    else { if (st.rbI) VFX.dead.push({ x: st.rx ?? st.x, y: st.ry ?? st.y, rb: st.rb, rbI: st.rbI, dir: st.rbDir || 'S', face: st.face, t: 0 }); else if (st.sh) VFX.dead.push({ x: st.x, y: st.y, up: st.up, face: st.face, sh: st.sh, w: st.sw, h: st.shh, air: st.air, nf: st.nf, t: 0 }); if (VEHICLE.has(st.uid) || st.air) explode(st.x, st.y + (st.air ? .55 : 0), st.air ? .7 : .9, { noDecal: !!st.air }); burst(st.x, st.y + (st.air ? .55 : 0), 16, ['#fff', '#d9d9d9', st.col, SIDE_COL[st.side]], 2.6, .55, .12, 2.5); if (!VEHICLE.has(st.uid) && !st.air) addSmoke(st.x, st.y + .1, FXHI() ? 6 : 3, { spread: .45, r: .42, life: .7, c: [246, 238, 226], a: .55, vz: .5 }); } }
  for (const f of b.fx) if (!VFX.seen.has(f)) { VFX.seen.add(f); if (!VFX.fresh) onFx(f); }
  for (const q of VFX.chunks) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 14 * dt; q.r += q.vr * dt; if (q.z < 0) { q.z = 0; q.vz *= -.38; q.vx *= .55; q.vy *= .55; q.vr *= .5; } }
  VFX.chunks = VFX.chunks.filter(q => q.t > 0);
  for (const q of VFX.parts) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 9 * dt; if (q.z < 0) { q.z = 0; q.vz *= -.35; q.vx *= .6; q.vy *= .6; } }
  VFX.parts = VFX.parts.filter(q => q.t > 0); if (VFX.parts.length > 600) VFX.parts.splice(0, VFX.parts.length - 600);
  for (const d of VFX.dead) d.t += dt; VFX.dead = VFX.dead.filter(d => d.t < 1.4);
  for (const n of VFX.nums) { n.t -= dt; n.age = (n.age || 0) + dt; if (n.age > 1.6) n.t = Math.min(n.t, 0); n.y += dt * .9; n.x += (n.dx || 0) * dt; } VFX.nums = VFX.nums.filter(n => n.t > 0);
  vfxUpdate2(dt);
  VFX.fresh = false;
}
function drawParts() { const c = ctx, ts = L.ts; for (const q of VFX.parts) { c.globalAlpha = Math.min(1, q.t / q.t0 * 1.6); c.fillStyle = q.c; c.beginPath(); c.arc(sx(q.x), sy(q.y + q.z * .5), Math.max(1, q.r * ts), 0, 7); c.fill(); } c.globalAlpha = 1; }
function drawNums() { const c = ctx, ts = L.ts; c.textAlign = 'center'; c.lineJoin = 'round';
  for (const n of VFX.nums) { const k = n.t / .9, p = 1 - k, pop = p < .1 ? .55 + p * 9 : 1.45 - Math.min(.45, (p - .1) * 3), sz = Math.round(ts * (n.tower ? .62 : .5) * (n.big ? 1.25 : 1) * pop); c.font = `700 ${sz}px "Chakra Petch", system-ui, sans-serif`; c.globalAlpha = Math.min(1, k * 2.5); c.lineWidth = Math.max(2, sz * .18); c.strokeStyle = '#2a0a00'; const tx = String(Math.round(n.v)); c.strokeText(tx, sx(n.x), sy(n.y)); c.fillStyle = n.big ? '#ff8a3a' : n.tower ? '#ffd23a' : '#fff'; c.fillText(tx, sx(n.x), sy(n.y)); } c.globalAlpha = 1; }

let DECOR = null;
function buildDecor() {
  const ts = L.ts, W = Math.ceil(ts * E.W * L.dpr), H = Math.ceil(ts * E.H * L.dpr); const cv2 = document.createElement('canvas'); cv2.width = W; cv2.height = H; const c = cv2.getContext('2d'); const k = ts * L.dpr;
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inRiver = y => y > E.RIVER0 - .3 && y < E.RIVER1 + .3;
  // soft grass mottling
  for (let i = 0; i < 260; i++) { const x = R() * E.W, y = R() * E.H; if (inRiver(y)) continue; const g = c.createRadialGradient(x * k, (E.H - y) * k, 0, x * k, (E.H - y) * k, k * (1 + R() * 1.8)); const lt = R() < .5; g.addColorStop(0, lt ? 'rgba(255,255,200,.09)' : 'rgba(20,60,10,.06)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  // grass tufts, flowers, pebbles (kept off tower pads by low density + small size)
  for (let i = 0; i < 520; i++) { const x = R() * E.W, y = R() * E.H; if (inRiver(y)) continue; const px = x * k, py = (E.H - y) * k, t = R();
    if (t < .7) { c.strokeStyle = R() < .5 ? 'rgba(40,110,30,.55)' : 'rgba(150,210,90,.6)'; c.lineWidth = Math.max(1, k * .04); c.beginPath(); for (let b = -1; b <= 1; b++) { c.moveTo(px + b * k * .05, py); c.quadraticCurveTo(px + b * k * .09, py - k * .12, px + b * k * .14, py - k * (.16 + R() * .08)); } c.stroke(); }
    else if (t < .86) { const col = ['#fff6d8', '#ffd84a', '#ff9ac0', '#c7a6ff'][Math.floor(R() * 4)]; c.fillStyle = col; for (let p = 0; p < 5; p++) { const a = p * 1.2566; c.beginPath(); c.arc(px + Math.cos(a) * k * .045, py + Math.sin(a) * k * .045, k * .035, 0, 7); c.fill(); } c.fillStyle = '#e8a020'; c.beginPath(); c.arc(px, py, k * .025, 0, 7); c.fill(); }
    else { c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(px + k * .03, py + k * .03, k * .09, k * .05, 0, 0, 7); c.fill(); c.fillStyle = R() < .5 ? '#b9b2a2' : '#9d968a'; c.beginPath(); c.ellipse(px, py, k * .08, k * .05, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(px - k * .02, py - k * .015, k * .035, k * .018, 0, 0, 7); c.fill(); } }
  // sunlight from the top-left + edge vignette for depth
  let g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(255,240,190,.14)'); g.addColorStop(.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(10,30,20,.16)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .45, W / 2, H / 2, Math.max(W, H) * .72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,15,10,.42)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  DECOR = { cv: cv2, ts, dpr: L.dpr };
}
function drawChasmFx() { const c = ctx, ts = L.ts, t = VFX.t; c.save(); c.beginPath(); c.rect(sx(0), sy(E.RIVER1 - .25), ts * E.W, ts * (E.RIVER1 - E.RIVER0 - .5)); c.clip();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) { const x = ((i * 2.3 + t * (.35 + (i % 3) * .15)) % (E.W + 3)) - 1.5, y = E.RIVER0 + .55 + (i % 3) * .3; const g = c.createRadialGradient(sx(x), sy(y), 0, sx(x), sy(y), ts * 1.4); g.addColorStop(0, `rgba(90,255,230,${.10 + .07 * Math.sin(t * 1.7 + i)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(sx(x - 1.5), sy(y + 1.5), ts * 3, ts * 3); }
  c.restore(); }
function drawRiverShimmer() { const c = ctx, ts = L.ts, t = VFX.t; c.save(); c.beginPath(); c.rect(sx(0), sy(E.RIVER1), ts * E.W, ts * (E.RIVER1 - E.RIVER0)); c.clip();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = Math.max(1, ts * .05); c.lineCap = 'round';
  for (let i = 0; i < 14; i++) { const y = E.RIVER0 + .25 + ((i * .37) % 1) * (E.RIVER1 - E.RIVER0 - .5), x = ((i * 2.9 + t * (.5 + (i % 3) * .2)) % (E.W + 2)) - 1; c.globalAlpha = .4 + .4 * Math.sin(t * 2 + i); c.beginPath(); c.moveTo(sx(x), sy(y)); c.lineTo(sx(x + .6 + (i % 2) * .4), sy(y)); c.stroke(); }
  c.restore(); c.globalAlpha = 1; }
// ---------- combat VFX (v1.1): explosions, smoke, decals, tracers, jets and per-spell visuals (render only, never touches the sim)
const AU = window.ArenaAudio || { play() { }, music() { }, duck() { }, haptic() { }, suspend() { }, resume() { }, setMuted() { }, setMusic() { }, setHaptics() { } };
function sfx(name, o) { if (S.demo) return; AU.play(name, o); }
function buzz(k) { if (S.demo) return; AU.haptic(k); }
Object.assign(VFX, { smoke: [], decals: [], flashes: [], waves: [], tracers: [], jets: [], arcs: [], streaks: [], burning: [], hitstop: 0, vig: 0, effPrev: new Set() });
function addSmoke(x, y, n, o = {}) { if (!FXHI()) { if (n <= 1 && Math.random() < .5) return; n = Math.ceil(n / 2); } const sp = o.spread == null ? .4 : o.spread;
  for (let i = 0; i < n; i++) { const t = (o.life || 1.6) * rnd(.7, 1.1); VFX.smoke.push({ x: x + rnd(-1, 1) * sp, y: y + rnd(-1, 1) * sp * .7, z: o.z || 0, vx: rnd(-.3, .3) + (o.vx || 0), vy: rnd(-.15, .15) + (o.vy || 0), vz: o.vz == null ? rnd(.4, 1) : o.vz * rnd(.6, 1.2), r: (o.r || .5) * rnd(.7, 1.2), gr: o.gr == null ? .9 : o.gr, t, t0: t, c: o.c || [60, 60, 62], a: o.a == null ? .5 : o.a, add: !!o.add }); }
  if (VFX.smoke.length > 320) VFX.smoke.splice(0, VFX.smoke.length - 320); }
function explode(x, y, size = 1, o = {}) {
  VFX.flashes.push({ x, y, r: 1.8 * size, t: .24, t0: .24, c: o.flash || '255,190,90' });
  VFX.waves.push({ x, y, r0: .2, r1: 2 * size, t: .32, t0: .32, d: 0, c: o.wave || '255,230,190', w: .14 * size });
  burst(x, y, Math.round(12 * size), ['#ffd27a', '#ff8a3a', '#fff3c4'], 3.2 * size, .45, .06 * Math.sqrt(size), 4);
  burst(x, y, Math.round(9 * size), ['#3b3631', '#5a5249', '#2a2622', '#7a6e60'], 2.4 * size, .9, .08 * Math.sqrt(size), 5);
  addSmoke(x, y, Math.round(5 + 5 * size), { spread: .45 * size, r: .42 * size, life: 1.3 + size * .5, c: [62, 58, 54], a: .55 });
  addSmoke(x, y, Math.round(4 + 4 * size), { spread: .3 * size, r: .5 * size, life: .55, c: [255, 130, 40], a: .85, vz: 1.6, gr: 2, add: true });
  addSmoke(x, y, Math.round(2 + 2 * size), { spread: .15 * size, r: .35 * size, life: .3, c: [255, 230, 160], a: .9, vz: 1, gr: 2.4, add: true });
  if (!o.noDecal) VFX.decals.push({ x, y, r: .85 * size, t: 9, t0: 9, k: 'scorch', rot: rnd(0, 6) });
  if (size >= .9) VFX.shake = Math.max(VFX.shake, Math.min(.85, (size - .5) * .42)); // small pops don't shake the screen
  if (size >= 1.6) VFX.hitstop = Math.max(VFX.hitstop, .06 + (size - 1.6) * .03);
  if (!o.silent) sfx(size >= 1.4 ? 'fireball_explode' : 'cannon', { vol: Math.min(1, .4 + size * .25), rate: size >= 1.4 ? .92 : 1.2, gap: .05 });
}
function empBlast(x, y, r) {
  VFX.flashes.push({ x, y, r: r * 1.1, t: .25, t0: .25, c: '150,235,255' });
  for (let k = 0; k < 3; k++) VFX.waves.push({ x, y, r0: .2, r1: r * (1 + k * .15), t: .45, t0: .45, d: k * .09, c: '120,230,255', w: .12 });
  VFX.arcs.push({ x, y, r, t: .55, t0: .55 });
  burst(x, y, 22, ['#e8fbff', '#7fe8ff', '#3fd0e0'], r * 1.6, .45, .05, 3);
  VFX.shake = Math.max(VFX.shake, .45); sfx('lightning_strike', { vol: .8, rate: 1.25 }); buzz(1);
}
function cryoBlast(x, y, r, dur) {
  VFX.flashes.push({ x, y, r: r * 1.1, t: .3, t0: .3, c: '210,245,255' });
  VFX.waves.push({ x, y, r0: .3, r1: r, t: .4, t0: .4, d: 0, c: '220,250,255', w: .22 });
  burst(x, y, 26, ['#ffffff', '#e8fbff', '#9fe0ff', '#6fc8f0'], r * 1.5, .7, .07, 3.5);
  addSmoke(x, y, 10, { spread: r * .6, r: .7, life: 1.8, c: [215, 240, 255], a: .3, vz: .15, gr: .6 });
  VFX.decals.push({ x, y, r, t: (dur || 2) + 1.5, t0: (dur || 2) + 1.5, k: 'frost', rot: rnd(0, 6) });
  sfx('freeze', { vol: .8 }); buzz(1);
}
function jetPass(x, y, dir, delay, big) { // flies the whole arena along the lane, crossing (x, y) at `delay` + 0.55 s
  VFX.jets.push({ x: x + rnd(-.4, .4), y, dir, t: 1.1, t0: 1.1, d: Math.max(0, delay), big: !!big, snd: false });
}
function strafeHits(x, y, r) {
  for (let i = 0; i < 6; i++) { const a = rnd(0, 6.283), d = Math.sqrt(Math.random()) * r, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * .8;
    VFX.tracers.push({ x: px - .8, y: py - 5, x2: px, y2: py, t: .1, t0: .1, w: .07, c: '255,236,170' });
    burst(px, py, 3, ['#fff2b0', '#ffb347', '#6b5a48'], 1.6, .3, .045, 2); addSmoke(px, py, 1, { r: .25, life: .7, c: [120, 110, 95], a: .4, vz: .3 }); }
  VFX.decals.push({ x, y, r: r * .7, t: 5, t0: 5, k: 'pock', rot: rnd(0, 6) });
  VFX.shake = Math.max(VFX.shake, .25); sfx('cannon', { vol: .45, rate: 1.6, gap: .03 });
}
function onFx(f) {
  if (f.k === 'ring') {
    if (f.spell === 'comet') { explode(f.x, f.y, 2.1); for (let k = 0; k < 3; k++) addSmoke(f.x, f.y, 3, { spread: .8, r: .9, life: 3, c: [40, 38, 36], a: .45, vz: .7 }); AU.duck(2.5); buzz(2); }
    else if (f.spell === 'blazeorb') { explode(f.x, f.y, 1.35); buzz(1); }
    else if (f.spell === 'volley') strafeHits(f.x, f.y, f.r);
    else if (f.spell === 'jolt') empBlast(f.x, f.y, f.r);
    else if (f.spell === 'rime') cryoBlast(f.x, f.y, f.r, f.t);
    else if (f.spell) explode(f.x, f.y, Math.max(.8, f.r * .5));
    else if (f.c === '#f84') explode(f.x, f.y, Math.max(.9, f.r * .6));
    else if (f.uid === 'frostlump') cryoBlast(f.x, f.y, f.r, 2.5);
    else if (f.uid === 'spinmaiden') { VFX.waves.push({ x: f.x, y: f.y, r0: .2, r1: f.r, t: .25, t0: .25, d: 0, c: '120,230,255', w: .08 }); VFX.arcs.push({ x: f.x, y: f.y, r: f.r, t: .2, t0: .2 }); sfx('lightning_strike', { vol: .3, rate: 1.8, gap: .15 }); }
    else if (['pyromancer', 'bombcol', 'shellkeep', 'blimp', 'emberdrake', 'fusebones', 'bonecaller', 'ashwyrm'].includes(f.uid) || f.r >= 1.2) explode(f.x, f.y, Math.min(1.3, .55 + f.r * .3), { noDecal: f.r < 1 });
    else { burst(f.x, f.y, 8, ['#d9d2c4', '#a89f90'], f.r * 1.5, .35, .07, 2); addSmoke(f.x, f.y, 2, { r: .3, life: .6, c: [150, 140, 125], a: .35, vz: .2 }); }
  } else if (f.k === 'bolt') { VFX.streaks.push({ x: f.x, y: f.y, t: .14, t0: .14 }); explode(f.x, f.y, 1.4); buzz(1); }
  else if (f.k === 'shot') { if (!f.tower && SHOOTERS.has(f.uid)) burst(f.x, f.y + .55, 1, ['#e6c25a', '#b98a2e'], 1.4, .55, .045, 2.6); // spent brass
    const z = f.tower ? 1.5 : .55, m = muzzleOf(f.id, f.x, f.y + z), h = torsoOf(f.tid, f.x2, f.y2 + .5); // barrel tip -> target's chest
    if (!f.splash) VFX.tracers.push({ x: m[0], y: m[1], x2: m[0] + (h[0] - m[0]) * .4, y2: m[1] + (h[1] - m[1]) * .4, t: .07, t0: .07, w: f.tower ? .1 : .06, c: '255,230,150' });
    VFX.flashes.push({ x: m[0], y: m[1] - .2, r: f.tower ? .7 : .38, t: .07, t0: .07, c: '255,200,120' });
    if (f.tower) sfx('cannon', { vol: .22, rate: 1.5, gap: .09 });
    else { burst(f.x, f.y + .3, 1, ['#d9a441'], 1.1, .5, .03, 2.2); sfx('arrow_shot', { vol: .22, rate: 1.7, gap: .06 }); }
  } else if (f.k === 'hit') {
    if (f.tower) { burst(f.x, f.y + 1, 5, ['#fff2b0', '#ffb347', '#9a948a'], 2, .3, .05, 2); sfx('tower_hit', { vol: .28, gap: .12 }); }
    else if (f.proj) { burst(f.x, f.y + .3, 4, ['#fff2b0', '#ffb347'], 1.8, .2, .04, 1.5); sfx('arrow_impact', { vol: .2, rate: 1.3, gap: .06 }); }
    else { burst(f.x, f.y + .3, 5, ['#fff', '#ffe9a8', '#b8ad9a'], 1.6, .25, .05, 1.8); sfx('melee_hit_0' + (1 + Math.floor(Math.random() * 3)), { vol: f.heavy ? .55 : .32, gap: .05 }); }
    if (f.heavy) { VFX.shake = Math.max(VFX.shake, .3); VFX.hitstop = Math.max(VFX.hitstop, .035); }
  }
}
function onEffectStart(f) { const id = f.card && f.card.id, dir = f.side ? -1 : 1;
  if (id === 'comet') jetPass(f.x, f.y, dir, (f.t0 || 1) - 1.0, true);
  else if (id === 'volley' && !f.wave) jetPass(f.x, f.y, dir, (f.t0 || .5) - .7, false);
  else if (id === 'thunder') sfx('lightning_storm', { vol: .5, rate: .8 });
  else if (id === 'blight') { explode(f.x, f.y, .5, { noDecal: true, silent: true }); sfx('fireball_cast', { vol: .4, rate: 1.4 }); }
  else if (id === 'keg' || id === 'blazeorb' || id === 'timber') sfx('fireball_cast', { vol: .5, rate: id === 'keg' ? .8 : 1.1 });
}
function onEffectEnd(f) {
  if (f.kind === 'keg') { VFX.waves.push({ x: f.x, y: f.y, r0: .2, r1: 1.6, t: .3, t0: .3, d: 0, c: '230,220,200', w: .12 }); addSmoke(f.x, f.y, 8, { spread: .7, r: .5, life: 1, c: [150, 140, 120], a: .45, vz: .3 }); burst(f.x, f.y, 10, ['#6b5a48', '#9a8a70', '#ffb347'], 2.5, .5, .06, 3); VFX.shake = Math.max(VFX.shake, .35); sfx('cannon', { vol: .5, rate: .8 }); }
  else if (f.kind === 'tunnel') { burst(f.x, f.y, 14, ['#6b5a48', '#8a7a62', '#4a3f33'], 2.2, .6, .08, 3.5); addSmoke(f.x, f.y, 4, { r: .4, life: .9, c: [120, 105, 85], a: .45 }); }
  else if (f.kind === 'roll') addSmoke(f.x, f.y, 4, { spread: f.card.sp.w * .4, r: .45, life: .8, c: [140, 130, 115], a: .4 });
}
function vfxUpdate2(dt) {
  const b = S.b;
  // spell effect lifecycle
  const now = new Set(b.effects); for (const f of b.effects) if (!VFX.effPrev.has(f)) onEffectStart(f);
  for (const f of VFX.effPrev) if (!now.has(f)) onEffectEnd(f); VFX.effPrev = now;
  for (const f of b.effects) {
    if (f.kind === 'dot' && Math.random() < dt * 24) { const a = rnd(0, 6.283), d = Math.sqrt(Math.random()) * f.card.sp.r * .85; addSmoke(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d * .8, 1, { spread: .1, r: .8, life: 1.8, c: [155, 205, 60], a: .36, vz: .12, gr: .5 }); }
    if (f.kind === 'blast' && f.t0 && f.card.id === 'blazeorb') { const k = 1 - Math.max(0, f.t) / f.t0, px = f.sx + (f.x - f.sx) * k, py = f.sy + (f.y - f.sy) * k, arc = Math.sin(k * Math.PI) * 2.2; if (Math.random() < .8) addSmoke(px, py, 1, { z: arc, spread: .05, r: .16, life: .7, c: [175, 170, 160], a: .4, vz: 0, gr: .6 }); }
    if (f.kind === 'keg' && f.t0) { const k = 1 - Math.max(0, f.t) / f.t0, px = f.sx + (f.x - f.sx) * k, py = f.sy + (f.y - f.sy) * k, arc = Math.sin(k * Math.PI) * 2.6; if (Math.random() < .7) addSmoke(px, py, 1, { z: arc, spread: .05, r: .14, life: .5, c: [255, 170, 80], a: .5, vz: 0, add: true }); }
    if (f.kind === 'roll' && !(f.air > 0) && Math.random() < dt * 18) addSmoke(f.x + rnd(-1, 1) * f.card.sp.w * .45, f.y - f.dir * .5, 1, { spread: .1, r: .3, life: .7, c: [140, 130, 115], a: .35, vz: .2 });
    if (f.kind === 'roll' && !(f.air > 0) && !f._snd) { f._snd = true; sfx('cannon', { vol: .4, rate: .6 }); VFX.shake = Math.max(VFX.shake, .3); }
  }
  // damaged towers smoke, burning wrecks
  for (const t of b.towers[0].concat(b.towers[1])) { if (t.dead) continue; const fr = t.hp / t.maxHp; if (fr < .5 && Math.random() < dt * (fr < .25 ? 6 : 3)) addSmoke(t.x + rnd(-.6, .6), t.y + t.s.foot * .35, 1, { z: 1.2, spread: .1, r: .3, life: 2.2, c: [55, 55, 58], a: .4, vz: .8, gr: .7 }); if (fr < .25 && Math.random() < dt * 2) burst(t.x + rnd(-.8, .8), t.y + 1.2, 3, ['#fff2b0', '#ffb347'], 1.5, .3, .035, 2.5); }
  for (const w of VFX.burning) { w.t -= dt; if (Math.random() < dt * 8 * Math.min(1, w.t / 2)) addSmoke(w.x + rnd(-.7, .7), w.y + rnd(-.3, .5), 1, { z: .4, spread: .1, r: .45, life: 2.6, c: [40, 39, 38], a: .45, vz: .9, gr: .8 }); if (Math.random() < dt * 5 * Math.min(1, w.t / 3)) addSmoke(w.x + rnd(-.6, .6), w.y, 1, { z: .2, spread: .1, r: .2, life: .4, c: [255, 140, 50], a: .7, vz: .6, add: true }); }
  VFX.burning = VFX.burning.filter(w => w.t > 0);
  for (const q of VFX.smoke) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz *= Math.pow(.6, dt); q.r += q.gr * dt * .5; }
  VFX.smoke = VFX.smoke.filter(q => q.t > 0);
  for (const L2 of [VFX.decals, VFX.flashes, VFX.tracers, VFX.arcs, VFX.streaks]) for (const q of L2) q.t -= dt;
  for (const w of VFX.waves) { if (w.d > 0) w.d -= dt; else w.t -= dt; }
  for (const j of VFX.jets) { if (j.d > 0) { j.d -= dt; continue; } j.t -= dt; if (!j.snd) { j.snd = true; sfx('fireball', { vol: .55, rate: .6 }); } }
  VFX.decals = VFX.decals.filter(q => q.t > 0); if (VFX.decals.length > 40) VFX.decals.splice(0, VFX.decals.length - 40);
  VFX.flashes = VFX.flashes.filter(q => q.t > 0); VFX.tracers = VFX.tracers.filter(q => q.t > 0); VFX.arcs = VFX.arcs.filter(q => q.t > 0); VFX.streaks = VFX.streaks.filter(q => q.t > 0); VFX.waves = VFX.waves.filter(q => q.t > 0); VFX.jets = VFX.jets.filter(q => q.d > 0 || q.t > 0);
  VFX.vig = Math.max(0, VFX.vig - dt * .8);
  // visual-only crowd spread so big fights do not stack sprites on one spot (sim positions are untouched)
  const arr = []; for (const st of RS.values()) if (!st.tower && st.e && !st.e.dead && !st.e.s.bldg) arr.push(st);
  for (const st of arr) { st.tox = 0; st.toy = 0; }
  for (let i = 0; i < arr.length; i++) { const a = arr[i], ra = Math.max(.55, a.e.s.cr * 1.4);
    for (let j = i + 1; j < arr.length; j++) { const c2 = arr[j]; if (a.air !== c2.air) continue; const rb = Math.max(.55, c2.e.s.cr * 1.4), need = ra + rb;
      let dx = c2.x - a.x, dy = c2.y - a.y; const d = Math.hypot(dx, dy); if (d >= need) continue;
      if (d < 1e-3) { const g = (a.e.id * 2.39996) % 6.283; dx = Math.cos(g); dy = Math.sin(g); } else { dx /= d; dy /= d; }
      const push = (need - d) * .5, ma = a.e.s.mass || 1, mb = c2.e.s.mass || 1, wa = mb / (ma + mb), wb = ma / (ma + mb);
      a.tox -= dx * push * wa; a.toy -= dy * push * wa * .7; c2.tox += dx * push * wb; c2.toy += dy * push * wb * .7; } }
  const kk = Math.min(1, dt * 6);
  for (const st of arr) { const lim = .75; st.tox = Math.max(-lim, Math.min(lim, st.tox)); st.toy = Math.max(-lim, Math.min(lim, st.toy)); st.ox = (st.ox || 0) + (st.tox - (st.ox || 0)) * kk; st.oy = (st.oy || 0) + (st.toy - (st.oy || 0)) * kk; }
}
function drawDecals() { const c = ctx, ts = L.ts;
  for (const d of VFX.decals) { const a = Math.min(1, d.t / Math.min(2, d.t0)), px = sx(d.x), py = sy(d.y), r = d.r * ts;
    c.save(); c.translate(px, py); c.rotate(d.rot); c.scale(1, .62);
    if (d.k === 'frost') { const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(235,250,255,${.55 * a})`); g.addColorStop(.7, `rgba(170,225,255,${.35 * a})`); g.addColorStop(1, 'rgba(170,225,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
      c.strokeStyle = `rgba(255,255,255,${.6 * a})`; c.lineWidth = Math.max(1, ts * .04); for (let k = 0; k < 9; k++) { const an = k * .698; c.beginPath(); c.moveTo(Math.cos(an) * r * .15, Math.sin(an) * r * .15); c.lineTo(Math.cos(an) * r * .85, Math.sin(an) * r * .85); c.stroke(); } }
    else { const g = c.createRadialGradient(0, 0, 0, 0, 0, r); const s = d.k === 'pock' ? .35 : .6; g.addColorStop(0, `rgba(12,10,8,${s * a})`); g.addColorStop(.55, `rgba(25,20,16,${s * .7 * a})`); g.addColorStop(1, 'rgba(25,20,16,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
      if (d.k === 'scorch') { c.fillStyle = `rgba(255,120,40,${.35 * Math.max(0, (d.t - d.t0 + 1.5) / 1.5)})`; c.beginPath(); c.arc(0, 0, r * .35, 0, 7); c.fill(); } }
    c.restore(); } }
function drawSpellFx() { const c = ctx, ts = L.ts, b = S.b;
  for (const f of b.effects) { const sp = f.card && f.card.sp, id = f.card && f.card.id;
    if (f.kind === 'dot') { const g = c.createRadialGradient(sx(f.x), sy(f.y), 0, sx(f.x), sy(f.y), sp.r * ts); g.addColorStop(0, 'rgba(170,210,70,.18)'); g.addColorStop(1, 'rgba(170,210,70,0)'); c.fillStyle = g; c.beginPath(); c.arc(sx(f.x), sy(f.y), sp.r * ts, 0, 7); c.fill();
      c.fillStyle = '#3a3f36'; c.beginPath(); c.ellipse(sx(f.x), sy(f.y), ts * .16, ts * .1, 0, 0, 7); c.fill(); c.fillStyle = `rgba(190,255,90,${.6 + .4 * Math.sin(VFX.t * 9)})`; c.beginPath(); c.arc(sx(f.x), sy(f.y + .08), ts * .05, 0, 7); c.fill(); }
    else if (f.kind === 'storm') reticle(f.x, f.y, sp.r, '255,140,60');
    else if (f.kind === 'roll') drawRoller(f);
    else if (f.kind === 'tunnel') { const k = 1 - f.t / f.t0, x = f.sx + (f.x - f.sx) * k, y = f.sy + (f.y - f.sy) * k; c.fillStyle = 'rgba(60,45,30,.55)'; c.beginPath(); c.ellipse(sx(x), sy(y), ts * .35, ts * .2, 0, 0, 7); c.fill(); if (Math.random() < .5) burst(x, y, 1, ['#6b5a48', '#8a7a62'], 1, .4, .05, 1.5); }
    else if (f.kind === 'deathbomb') { const bl = Math.sin(VFX.t * 20) > 0; c.fillStyle = '#2a2d30'; c.beginPath(); c.arc(sx(f.x), sy(f.y), ts * .25, 0, 7); c.fill(); c.fillStyle = bl ? '#ff4a2a' : '#5a1a10'; c.beginPath(); c.arc(sx(f.x), sy(f.y + .12), ts * .07, 0, 7); c.fill(); }
    else if (f.kind === 'blast' || f.kind === 'keg') {
      const r = (sp && sp.r) || 1.5; if (f.kind === 'blast' && !f.wave) reticle(f.x, f.y, r, id === 'jolt' ? '120,230,255' : id === 'rime' ? '200,240,255' : '255,140,60');
      if (!f.t0) continue; const k = 1 - Math.max(0, f.t) / f.t0, px = f.sx + (f.x - f.sx) * k, py = f.sy + (f.y - f.sy) * k;
      if (id === 'comet') { if (f.t < .5) { const z = f.t / .5 * 7; drawBomb(f.x, f.y, z, 1.25); } }
      else if (id === 'volley') { }
      else if (id === 'keg') { const arc = Math.sin(k * Math.PI) * 2.6, k2 = Math.min(1, k + .03), ang = Math.atan2(-((f.sy + (f.y - f.sy) * k2) - py + (Math.sin(k2 * Math.PI) - Math.sin(k * Math.PI)) * 2.6) * ts, ((f.sx + (f.x - f.sx) * k2) - px) * ts); shadow(px, py, .45); drawPod(px, py + arc, ang); }
      else { const arc = Math.sin(k * Math.PI) * 2.2, k2 = Math.min(1, k + .03), ang = Math.atan2(-((f.sy + (f.y - f.sy) * k2) - py + (Math.sin(k2 * Math.PI) - Math.sin(k * Math.PI)) * 2.2) * ts, ((f.sx + (f.x - f.sx) * k2) - px) * ts); shadow(px, py, .35); drawMissile(px, py + arc, ang); }
    } } }
const ZONE = {}; ['valid', 'invalid'].forEach(n => { const im = new Image(); im.onload = () => { ZONE[n] = im; }; im.src = `hud/v3/2x/zone/zone_${n}.png`; });
function ghostOffsets(n) { const out = []; for (let i = 0; i < n; i++) { let ox = 0, oy = 0; // mirrors Battle.deployCard formation
    if (n > 1) { const ring = n > 7 ? (i < 6 ? 0.9 : 1.7) : (n <= 3 ? 0.6 : 0.9); const k = n > 7 ? (i < 6 ? 6 : n - 6) : n; const a = (i % k) / k * Math.PI * 2 + (n > 7 && i >= 6 ? 0.3 : 0); ox = Math.cos(a) * ring; oy = Math.sin(a) * ring; if (n > 7 && i === n - 1) { ox = oy = 0; } }
    out.push([ox, oy]); } return out; }
function drawGhost(card, p) { const c = ctx, ts = L.ts, u = D.UNITS[card.unit], side = S.spawn ? S.spawnSide : 0;
  const ok = S.spawn && S.spawnAny ? true : S.b.canDeployAt(side, card, p.x, p.y), col = ok ? '63,208,224' : '255,90,60', pulse = .5 + .5 * Math.sin(VFX.t * 8);
  if (u.rng) { c.save(); c.globalAlpha = .8; rangeRing(p.x, p.y, u.rng + u.cr, ok ? 'neutral' : 'red'); c.restore(); }
  const im = ART.extra['units/' + card.unit] || null, n = Math.min(card.n || 1, 15);
  { const g = ZONE[ok ? 'valid' : 'invalid'], R = ts * (1.15 + Math.max(.42, u.cr) + (n > 1 ? .7 : 0)) * (1 + .06 * pulse); if (g) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .75 + .25 * pulse; c.drawImage(g, sx(p.x) - R, sy(p.y) - R * .5, R * 2, R); c.restore(); } } // HUD-v3 placement glow
  for (const [ox, oy] of ghostOffsets(n)) { const x = p.x + ox, y = p.y + oy, r = Math.max(.42, u.cr);
    c.fillStyle = `rgba(${col},${.18 + .12 * pulse})`; c.strokeStyle = `rgba(${col},.9)`; c.lineWidth = Math.max(1.5, ts * .07); c.beginPath(); c.ellipse(sx(x), sy(y), r * ts, r * ts * .46, 0, 0, 7); c.fill(); c.stroke();
    if (im) { const H = Math.max(1.75, r * 3.9) * (u.air ? 1.1 : 1) * UNIT_SCALE * ts * (n > 3 ? .8 : 1), W = H * im.width / im.height; c.globalAlpha = .55; c.drawImage(im, sx(x) - W / 2, sy(y + (u.air ? .55 : 0)) - H * .92, W, H); c.globalAlpha = 1; } }
  c.fillStyle = `rgba(${col},.95)`; c.font = `700 ${Math.round(ts * .42)}px system-ui,sans-serif`; c.textAlign = 'center'; c.fillText(ok ? card.name.toUpperCase() : 'NO DEPLOY', sx(p.x), sy(p.y) + ts * 1.1); }
function shadow(x, y, r) { const c = ctx; c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(sx(x), sy(y), r * L.ts, r * L.ts * .45, 0, 0, 7); c.fill(); }
function reticle(x, y, r, col) { const c = ctx, ts = L.ts, px = sx(x), py = sy(y), p = .5 + .5 * Math.sin(VFX.t * 10);
  c.save(); c.strokeStyle = `rgba(${col},${.5 + .3 * p})`; c.lineWidth = Math.max(1.5, ts * .06); c.setLineDash([ts * .4, ts * .25]); c.lineDashOffset = -VFX.t * ts * 2; c.beginPath(); c.arc(px, py, r * ts, 0, 7); c.stroke(); c.setLineDash([]);
  c.fillStyle = `rgba(${col},.08)`; c.fill(); const q = ts * .35; c.beginPath(); c.moveTo(px - q, py); c.lineTo(px + q, py); c.moveTo(px, py - q); c.lineTo(px, py + q); c.stroke(); c.restore(); }
function drawMissile(x, y, ang) { const c = ctx, ts = L.ts; c.save(); c.translate(sx(x), sy(y)); c.rotate(ang); const l = ts * .7, w = ts * .14;
  const g = c.createRadialGradient(-l * .6, 0, 0, -l * .6, 0, ts * .45); g.addColorStop(0, 'rgba(255,240,200,.95)'); g.addColorStop(.3, 'rgba(255,150,50,.7)'); g.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(-l * .6, 0, ts * .45, 0, 7); c.fill();
  c.fillStyle = '#c9ced2'; c.beginPath(); c.moveTo(l * .5, 0); c.lineTo(l * .25, -w); c.lineTo(-l * .45, -w); c.lineTo(-l * .45, w); c.lineTo(l * .25, w); c.closePath(); c.fill(); c.fillStyle = '#ff8a2a'; c.fillRect(l * .05, -w, l * .08, w * 2);
  c.fillStyle = '#5a6168'; c.beginPath(); c.moveTo(-l * .25, -w); c.lineTo(-l * .48, -w * 2.3); c.lineTo(-l * .48, -w); c.moveTo(-l * .25, w); c.lineTo(-l * .48, w * 2.3); c.lineTo(-l * .48, w); c.fill(); c.restore(); }
function drawBomb(x, y, z, s) { const c = ctx, ts = L.ts, px = sx(x), py = sy(y + z); shadow(x, y, .5 * s * (1 - z / 9));
  c.save(); c.strokeStyle = 'rgba(255,240,210,.5)'; c.lineWidth = ts * .06; c.beginPath(); c.moveTo(px, py - ts * 1.6); c.lineTo(px, py - ts * .3); c.stroke();
  c.translate(px, py); c.fillStyle = '#3d4247'; c.beginPath(); c.ellipse(0, 0, ts * .17 * s, ts * .42 * s, 0, 0, 7); c.fill(); c.fillStyle = '#ffb347'; c.fillRect(-ts * .17 * s, -ts * .05 * s, ts * .34 * s, ts * .07 * s);
  c.fillStyle = '#2a2e32'; c.fillRect(-ts * .26 * s, -ts * .5 * s, ts * .52 * s, ts * .08 * s); c.restore(); }
function drawPod(x, y, ang) { const c = ctx, ts = L.ts; c.save(); c.translate(sx(x), sy(y)); c.rotate(ang);
  const g = c.createRadialGradient(-ts * .5, 0, 0, -ts * .5, 0, ts * .5); g.addColorStop(0, 'rgba(255,240,200,.9)'); g.addColorStop(.4, 'rgba(255,140,40,.6)'); g.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(-ts * .5, 0, ts * .5, 0, 7); c.fill();
  c.fillStyle = '#4d5a52'; rr(c, -ts * .4, -ts * .22, ts * .8, ts * .44, ts * .18); c.fill(); c.fillStyle = '#ff8a2a'; c.fillRect(-ts * .05, -ts * .22, ts * .1, ts * .44); c.fillStyle = '#9ee7f0'; c.fillRect(ts * .15, -ts * .08, ts * .12, ts * .16); c.restore(); }
function drawRoller(f) { const c = ctx, ts = L.ts, sp = f.card.sp, w = sp.w * ts, h = ts * .85;
  let x = f.x, y = f.y, z = 0; if (f.air > 0) { const k = 1 - f.air / f.air0; x = f.sx + (f.x - f.sx) * k; y = f.sy + (f.y0 - f.sy) * k; z = Math.sin(k * Math.PI) * 3 + (1 - k) * .5; }
  shadow(x, y, sp.w * .5 * (z > 0 ? .7 : 1)); const px = sx(x), py = sy(y + z) - h * .45, ph = ((f.y - f.y0) * 2.2) % 1;
  c.save(); c.translate(px, py); const g = c.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, '#8e979e'); g.addColorStop(.45, '#4a5258'); g.addColorStop(1, '#22272b'); c.fillStyle = g; rr(c, -w / 2, -h / 2, w, h, h * .3); c.fill();
  c.fillStyle = 'rgba(255,170,40,.85)'; for (let k = 0; k < 4; k++) { const yy = ((k / 4 + ph * (f.dir > 0 ? 1 : -1)) % 1 + 1) % 1; c.fillRect(-w / 2 + 4, -h / 2 + yy * h, w - 8, h * .07); }
  c.fillStyle = '#c8cdd1'; for (let k = 0; k < 9; k++) { const xx = -w / 2 + (k + .5) * w / 9; c.beginPath(); c.moveTo(xx - ts * .08, -h / 2); c.lineTo(xx, -h / 2 - ts * .2); c.lineTo(xx + ts * .08, -h / 2); c.fill(); c.beginPath(); c.moveTo(xx - ts * .08, h / 2); c.lineTo(xx, h / 2 + ts * .15); c.lineTo(xx + ts * .08, h / 2); c.fill(); }
  c.fillStyle = '#1a1e21'; c.fillRect(-w / 2 - ts * .12, -h * .3, ts * .14, h * .6); c.fillRect(w / 2 - ts * .02, -h * .3, ts * .14, h * .6); c.restore(); }
function drawJet(j) { if (j.d > 0) return; const c = ctx, ts = L.ts, k = 1 - j.t / j.t0, y = j.y + j.dir * (k - .5) * 46, x = j.x + (k - .5) * 1.5, s = j.big ? 1.25 : 1;
  c.save(); c.globalAlpha = .3; c.translate(sx(x + 1.2), sy(y - 1.2)); c.rotate(j.dir > 0 ? 0 : Math.PI); jetShape(c, ts * s, '#000'); c.restore();
  c.save(); c.translate(sx(x), sy(y + 3)); c.rotate(j.dir > 0 ? 0 : Math.PI); const g = c.createRadialGradient(0, ts * 1.3 * s, 0, 0, ts * 1.3 * s, ts * .6 * s); g.addColorStop(0, 'rgba(255,220,160,.9)'); g.addColorStop(1, 'rgba(255,120,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, ts * 1.3 * s, ts * .6 * s, 0, 7); c.fill(); jetShape(c, ts * s, null); c.restore(); }
function jetShape(c, u, col) { c.beginPath(); c.moveTo(0, -u * 1.6); c.lineTo(u * .22, -u * .7); c.lineTo(u * 1.25, u * .45); c.lineTo(u * 1.2, u * .7); c.lineTo(u * .25, u * .45); c.lineTo(u * .45, u * 1.15); c.lineTo(u * .4, u * 1.3); c.lineTo(0, u * 1.15); c.lineTo(-u * .4, u * 1.3); c.lineTo(-u * .45, u * 1.15); c.lineTo(-u * .25, u * .45); c.lineTo(-u * 1.2, u * .7); c.lineTo(-u * 1.25, u * .45); c.lineTo(-u * .22, -u * .7); c.closePath();
  if (col) { c.fillStyle = col; c.fill(); return; } const g = c.createLinearGradient(-u, 0, u, 0); g.addColorStop(0, '#5d666d'); g.addColorStop(.5, '#a7b0b6'); g.addColorStop(1, '#4a5258'); c.fillStyle = g; c.fill(); c.strokeStyle = '#2a2f33'; c.lineWidth = 1; c.stroke(); c.fillStyle = '#2fd6e6'; c.beginPath(); c.ellipse(0, -u * .8, u * .1, u * .28, 0, 0, 7); c.fill(); }
function drawAirFx() { const c = ctx, ts = L.ts;
  for (const q of VFX.smoke) { const a = q.a * Math.min(1, q.t / q.t0 * 1.4) * Math.min(1, (q.t0 - q.t) * 8 + .3), px = sx(q.x), py = sy(q.y + q.z * .6), r = Math.max(1, q.r * ts);
    if (q.add) c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(${q.c[0]},${q.c[1]},${q.c[2]},${a})`); g.addColorStop(1, `rgba(${q.c[0]},${q.c[1]},${q.c[2]},0)`); c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over'; }
  c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  for (const t of VFX.tracers) { const a = t.t / t.t0; c.strokeStyle = `rgba(${t.c},${a})`; c.lineWidth = Math.max(1, t.w * ts); c.beginPath(); c.moveTo(sx(t.x), sy(t.y)); c.lineTo(sx(t.x2), sy(t.y2)); c.stroke(); }
  for (const s of VFX.streaks) { const a = s.t / s.t0; c.strokeStyle = `rgba(255,220,160,${a})`; c.lineWidth = ts * .12; c.beginPath(); c.moveTo(sx(s.x + 1.2), sy(s.y + 8)); c.lineTo(sx(s.x), sy(s.y)); c.stroke(); }
  for (const w of VFX.waves) { if (w.d > 0) continue; const k = 1 - w.t / w.t0, r = (w.r0 + (w.r1 - w.r0) * (1 - (1 - k) * (1 - k))) * ts; c.strokeStyle = `rgba(${w.c},${(1 - k) * .85})`; c.lineWidth = Math.max(1, w.w * ts * (1 - k * .6)); c.beginPath(); c.ellipse(sx(w.x), sy(w.y), r, r * .7, 0, 0, 7); c.stroke(); }
  for (const a of VFX.arcs) { const al = a.t / a.t0; c.strokeStyle = `rgba(170,240,255,${al})`; c.lineWidth = Math.max(1, ts * .05);
    for (let n = 0; n < 7; n++) { let an = rnd(0, 6.283), x = a.x, y = a.y; c.beginPath(); c.moveTo(sx(x), sy(y)); const steps = 5; for (let s2 = 1; s2 <= steps; s2++) { const d = a.r * s2 / steps; an += rnd(-.5, .5); c.lineTo(sx(a.x + Math.cos(an) * d), sy(a.y + Math.sin(an) * d * .7)); } c.stroke(); } }
  const hi = FXHI(); for (const f of VFX.flashes) { const a = f.t / f.t0, r = f.r * L.ts * (1.2 - a * .2), px = sx(f.x), py = sy(f.y + .2); const g = c.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(255,255,240,${a})`); g.addColorStop(.3, `rgba(${f.c},${a * .8})`); g.addColorStop(1, `rgba(${f.c},0)`); c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill();
    if (hi) { const R = r * 2.4, b = c.createRadialGradient(px, py, 0, px, py, R); b.addColorStop(0, `rgba(${f.c},${a * .22})`); b.addColorStop(1, `rgba(${f.c},0)`); c.fillStyle = b; c.beginPath(); c.arc(px, py, R, 0, 7); c.fill(); } } // cheap bloom: one wide additive halo (High only)
  c.globalCompositeOperation = 'source-over';
  for (const j of VFX.jets) drawJet(j);
  if (VFX.vig > 0) { const g = c.createRadialGradient(L.w / 2, L.h / 2, Math.min(L.w, L.h) * .35, L.w / 2, L.h / 2, Math.max(L.w, L.h) * .7); g.addColorStop(0, 'rgba(255,40,20,0)'); g.addColorStop(1, `rgba(255,40,20,${VFX.vig * .5})`); c.fillStyle = g; c.fillRect(0, 0, L.w, L.h); } }
const PV = new WeakMap();
function projView(p) { let v = PV.get(p); const z = p.tower ? 1.2 : .45;
  if (!v) { const d0 = Math.hypot(p.tx - p.x, p.ty - p.y) || 1, m = muzzleOf(p.src && p.src.id, p.x, p.y + z), h = torsoOf(p.tgt && p.tgt.id, p.tx, p.ty + .5);
    v = { ox: m[0] - p.x, oy: m[1] - p.y, ex: h[0] - p.tx, ey: h[1] - p.ty, d0, arc: p.splash ? Math.min(2.6, .6 + d0 * .3) : 0 }; PV.set(p, v); }
  const d = Math.hypot(p.tx - p.x, p.ty - p.y), k = Math.max(0, Math.min(1, d / v.d0)), q = 1 - k; // k: 1 at the muzzle -> 0 at impact
  const lift = v.arc * 4 * q * k; return { x: p.x + v.ox * k + v.ex * q, y: p.y + v.oy * k + v.ey * q + lift, gx: p.x + v.ox * k + v.ex * q, gy: p.y + (v.oy * k + v.ey * q) * .15, lift, k }; }
function drawProj(p) { const c = ctx, ts = L.ts, dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, P = projView(p);
  if (p.splash) { const px = sx(P.x), py = sy(P.y), gs = Math.max(.35, 1 - P.lift / 3); // lobbed shell: body up on its arc, shadow on the ground
    c.fillStyle = `rgba(0,0,0,${.28 * gs})`; c.beginPath(); c.ellipse(sx(P.gx + P.lift * .18), sy(P.gy), ts * .16 * gs, ts * .08 * gs, 0, 0, 7); c.fill();
    c.fillStyle = '#2a2e32'; c.beginPath(); c.arc(px, py, ts * .13, 0, 7); c.fill(); c.fillStyle = 'rgba(255,170,60,.9)'; c.beginPath(); c.arc(px, py, ts * .05, 0, 7); c.fill(); if (Math.random() < (FXHI() ? .5 : .15)) addSmoke(P.x, P.y, 1, { z: 0, spread: 0, r: .12, life: .4, c: [170, 165, 155], a: .35, vz: 0, gr: .4 }); return; }
  const l = p.tower ? 1.1 : .75; c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  const g = c.createLinearGradient(sx(P.x - ux * l), sy(P.y - uy * l), sx(P.x), sy(P.y)); g.addColorStop(0, 'rgba(255,200,90,0)'); g.addColorStop(1, p.side ? 'rgba(255,190,120,1)' : 'rgba(200,250,255,1)');
  c.strokeStyle = g; c.lineWidth = Math.max(1.5, ts * (p.tower ? .11 : .075)); c.beginPath(); c.moveTo(sx(P.x - ux * l), sy(P.y - uy * l)); c.lineTo(sx(P.x), sy(P.y)); c.stroke();
  c.fillStyle = 'rgba(255,255,230,.95)'; c.beginPath(); c.arc(sx(P.x), sy(P.y), Math.max(1.5, ts * .06), 0, 7); c.fill(); c.restore(); }
// ---------- drawing
// directional key light from the upper left (matches the shadows falling to the lower right): one cached overlay per size
let LIGHT = null;
function drawLight() { const c = ctx, w = L.w, h = L.h;
  if (!LIGHT || LIGHT.w !== w || LIGHT.h !== h || LIGHT.dpr !== L.dpr) { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w / 4)); cv.height = Math.max(1, Math.round(h / 4)); const g = cv.getContext('2d');
    const lg = g.createLinearGradient(0, 0, cv.width, cv.height); lg.addColorStop(0, 'rgba(255,236,200,.10)'); lg.addColorStop(.45, 'rgba(255,236,200,0)'); lg.addColorStop(1, 'rgba(0,12,30,.16)'); g.fillStyle = lg; g.fillRect(0, 0, cv.width, cv.height);
    const rg = g.createRadialGradient(cv.width / 2, cv.height / 2, Math.min(cv.width, cv.height) * .35, cv.width / 2, cv.height / 2, Math.max(cv.width, cv.height) * .75); rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,.22)'); g.fillStyle = rg; g.fillRect(0, 0, cv.width, cv.height);
    LIGHT = { cv, w, h, dpr: L.dpr }; }
  c.drawImage(LIGHT.cv, 0, 0, w, h); }
function draw() {
  const c = ctx, b = S.b, ts = L.ts; c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  c.fillStyle = '#0d1117'; c.fillRect(0, 0, L.w, L.h);
  if (VFX.shake > .01 && !S.noShake) { const a = VFX.shake * VFX.shake * ts * .3, t = VFX.t; c.translate(a * (Math.sin(t * 53) * .6 + Math.sin(t * 31.7) * .4), a * (Math.sin(t * 47.3) * .6 + Math.sin(t * 23.9) * .4) * .8); } // smooth (not per-frame random) shake
  const sunset = !S.classicArena && ART.extra.arena_sunset, arena = sunset || ART.extra.arena_combat || ART.extra.arena_desert;
  if (arena) { c.fillStyle = sunset ? '#9a5a34' : '#3a2614'; c.fillRect(0, 0, L.w, L.h); if (L.w > ts * (E.W + 3.2)) c.drawImage(arenaBack(arena), 0, 0, L.w, L.h); /* wide screens: soft blurred backdrop of the same art, not flat side bars */ c.drawImage(arena, sx(-FRAME.mx), sy(E.H + FRAME.my), ts * (E.W + 2 * FRAME.mx), ts * (E.H + 2 * FRAME.my)); if (sunset) { if (FXHI()) drawRiverShimmer(); } else drawChasmFx(); drawDecals(); }
  if (FXHI()) drawLight();
  const bg = !arena && ART.extra.arena_bg;
  if (arena) { } else if (bg) { c.drawImage(bg, sx(0), sy(E.H), ts * E.W, ts * E.H); if (!DECOR || DECOR.ts !== ts || DECOR.dpr !== L.dpr) buildDecor(); c.drawImage(DECOR.cv, sx(0), sy(E.H), ts * E.W, ts * E.H); drawRiverShimmer(); } else {
  for (let j = 0; j < E.H; j++) for (let i = 0; i < E.W; i++) { c.fillStyle = (i + j) % 2 ? '#4f8a55' : '#4a8350'; c.fillRect(sx(i), sy(j + 1), ts + .5, ts + .5); }
  c.fillStyle = '#3c78b4'; c.fillRect(sx(0), sy(E.RIVER1), ts * E.W, ts * 2);
  c.fillStyle = '#4a86c0'; for (let i = 0; i < E.W; i += 2) c.fillRect(sx(i + .3), sy(16.2), ts * 1.2, ts * .12);
  for (const bx of E.BRIDGES) { c.fillStyle = '#9a7650'; c.fillRect(sx(bx - 1.5), sy(E.RIVER1 + .25), ts * 3, ts * 2.5); c.fillStyle = '#86643f'; for (let k = 0; k < 5; k++) c.fillRect(sx(bx - 1.5), sy(E.RIVER0 - .25 + k * .55 + .5), ts * 3, ts * .08); }
  c.strokeStyle = '#ffffff22'; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(sx(9), sy(0)); c.lineTo(sx(9), sy(E.RIVER0)); c.moveTo(sx(9), sy(E.RIVER1)); c.lineTo(sx(9), sy(E.H)); c.stroke(); c.setLineDash([]);
  }
  // deploy zone overlay
  const card = currentCard();
  if (card && (!S.spawn || !S.spawnAny)) {
    const side = S.spawn ? S.spawnSide : 0;
    if (!(card.type === 'spell' && card.sp.kind !== 'roll') && !card.anywhere) {
      // soft no-deploy tint + a thin dashed edge where it meets the legal zone (no hard red slab)
      const no = (i, j) => i >= 0 && i < E.W && j >= 0 && j < E.H && !b.canDeployAt(side, card, i + .5, j + .5);
      const pulse = .85 + .15 * Math.sin(VFX.t * 3); c.fillStyle = `rgba(190,45,35,${(.13 * pulse).toFixed(3)})`;
      for (let j = 0; j < E.H; j++) for (let i = 0; i < E.W; i++) if (no(i, j)) c.fillRect(sx(i), sy(j + 1), ts + .5, ts + .5);
      c.save(); c.strokeStyle = 'rgba(255,120,90,.42)'; c.lineWidth = Math.max(1, ts * .05); c.setLineDash([ts * .28, ts * .2]); c.beginPath();
      for (let j = 0; j < E.H; j++) for (let i = 0; i < E.W; i++) { if (!no(i, j)) continue;
        if (j + 1 < E.H && !no(i, j + 1)) { c.moveTo(sx(i), sy(j + 1)); c.lineTo(sx(i + 1), sy(j + 1)); }
        if (j - 1 >= 0 && !no(i, j - 1)) { c.moveTo(sx(i), sy(j)); c.lineTo(sx(i + 1), sy(j)); }
        if (i + 1 < E.W && !no(i + 1, j)) { c.moveTo(sx(i + 1), sy(j)); c.lineTo(sx(i + 1), sy(j + 1)); }
        if (i - 1 >= 0 && !no(i - 1, j)) { c.moveTo(sx(i), sy(j)); c.lineTo(sx(i), sy(j + 1)); } }
      c.stroke(); c.restore();
    }
  }
  // effects under units
  drawSpellFx();
  // towers + units sorted far-to-near
  const oy = e => e.y + ((RS.get(e.id) || {}).oy || 0) + (e.s.air ? -1 : 0); const ents = b.ents.filter(e => !e.dead).sort((a, b2) => oy(b2) - oy(a));
  drawDead();
  for (const e of b.towers[0].concat(b.towers[1])) if (e.dead) drawRubble(e); // rubble is ground: draw it under units/huts (it used to cover anything standing on a fallen tower)
  for (const e of ents) if (!e.s.air) drawEntSafe(e);
  { // units standing right behind a tall tower are covered by its art: draw them again as a see-through silhouette (Many: 'tower died to one visible unit')
    const tw = b.towers[0].concat(b.towers[1]).filter(t => !t.dead), hid = e => !e.tower && !e.s.bldg && tw.some(T => { const h = T.s.foot / 2; return Math.abs(e.x - T.x) < h && e.y > T.y + .25 && e.y < T.y + h + 1.8; /* strictly behind (screen-above) the tower body */ });
    XR = .5; try { for (const e of ents) if (!e.s.air && hid(e)) drawEntSafe(e); } finally { XR = 1; } }
  for (const e of ents) if (e.s.air) drawEntSafe(e);
  for (const p of b.projs) drawProj(p);
  for (const f of b.fx) if (f.k === 'beam') { c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; const fl = .7 + .3 * Math.sin(VFX.t * 40);
    c.strokeStyle = `rgba(255,60,40,${.35 * fl})`; c.lineWidth = ts * .28; line(f.x, f.y + .9, f.x2, f.y2 + .4); c.strokeStyle = `rgba(255,190,170,${fl})`; c.lineWidth = ts * .07; line(f.x, f.y + .9, f.x2, f.y2 + .4); c.restore(); if (Math.random() < .4) burst(f.x2, f.y2 + .3, 1, ['#ff6a4a', '#ffd0c0'], 1.2, .2, .04, 1.5); }
  drawChunks(); drawParts();
  drawAirFx();
  if (S.showRanges) drawRelevantRanges(ents, card);
  if (S.showTargets) { c.lineWidth = 1.5; for (const e of ents) if (e.target && !e.target.dead && (e.attacking || !e.tower)) { c.strokeStyle = e.side ? '#ff9a9a' : '#9ac0ff'; c.globalAlpha = e.attacking ? .9 : .4; line(e.x, e.y, e.target.x, e.target.y); } c.globalAlpha = 1; }
  // pointer preview
  if (card && S.pointer && inArena(S.pointer)) {
    const p = snap(card, wx(S.pointer.x), wy(S.pointer.y));
    if (card.type === 'spell') { const r = card.sp.r || (card.sp.kind === 'roll' ? 1 : 1.5); if (card.sp.kind === 'roll') { c.fillStyle = 'rgba(255,255,255,.25)'; const dir = (S.spawn ? S.spawnSide : 0) ? -1 : 1; const y2 = p.y + dir * card.sp.len; c.fillRect(sx(p.x - card.sp.w / 2), sy(Math.max(p.y, y2)), card.sp.w * ts, card.sp.len * ts); } else circle(p.x, p.y, r, 'rgba(255,255,255,.18)', '#fff'); }
    else drawGhost(card, p);
  }
  drawNums();
}
function circle(x, y, r, fill, stroke) { const c = ctx; c.beginPath(); c.arc(sx(x), sy(y), r * L.ts, 0, 7); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1.5; c.stroke(); } }
function dot(x, y, r, col) { const c = ctx; c.beginPath(); c.arc(sx(x), sy(y), r * L.ts, 0, 7); c.fillStyle = col; c.fill(); }
function line(x, y, x2, y2) { const c = ctx; c.beginPath(); c.moveTo(sx(x), sy(y)); c.lineTo(sx(x2), sy(y2)); c.stroke(); }
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const HUDIMG = {}; ['tower_track', 'unit_track', 'tower_fill_blue', 'tower_fill_red', 'unit_fill_blue', 'unit_fill_red', 'marker_blue', 'marker_red'].forEach(n => { const im = new Image(); im.onload = () => { HUDIMG[n] = im; }; im.src = 'hud/cv/hpbar_' + n + '.png'; });
['blue', 'red', 'neutral'].forEach(n => { const im = new Image(); im.onload = () => { HUDIMG['ring_' + n] = im; }; im.src = 'hud/range/range_ring_' + n + '_512.png'; });
const HPG = { tower: { w: 120, h: 22, f: [23.33, 5.67, 92, 9.33] }, unit: { w: 48, h: 10, f: [2.33, 3, 43.33, 3.33] } };
function hpBar(x, y, w, frac, col, big, hit) { const c = ctx, ts = L.ts, kind = big ? 'tower' : 'unit', team = col === '#ff7a45' ? 'red' : 'blue', g = HPG[kind];
  const tr = HUDIMG[kind + '_track'], fl = HUDIMG[kind + '_fill_' + team]; frac = Math.max(0, Math.min(1, frac));
  const W0 = (big ? w + .9 : Math.max(1.1, w * 1.15)) * ts, H0 = W0 * g.h / g.w, X0 = sx(x) - W0 / 2, Y0 = sy(y) - H0 * .2, k = W0 / g.w;
  if (!tr || !fl) { c.fillStyle = '#0a0d11'; c.fillRect(X0, Y0, W0, H0); c.fillStyle = team === 'red' ? '#F03A4F' : '#3C8CFF'; c.fillRect(X0 + 2, Y0 + 2, (W0 - 4) * frac, H0 - 4); return; }
  c.drawImage(tr, X0, Y0, W0, H0);
  const fx = X0 + g.f[0] * k, fy = Y0 + g.f[1] * k, fw = g.f[2] * k, fh = g.f[3] * k, low = frac < .3;
  if (frac > 0) { c.drawImage(fl, 0, 0, fl.width * frac, fl.height, fx, fy, fw * frac, fh);
    if (hit) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .7; c.fillStyle = '#fff'; c.fillRect(fx, fy, fw * frac, fh); c.restore(); } }
  if (low) { c.save(); c.globalAlpha = .55 + .45 * Math.sin(VFX.t * 10); c.strokeStyle = '#FF8A1E'; c.lineWidth = Math.max(1, k * 1.5); c.strokeRect(X0 + k, Y0 + k, W0 - 2 * k, H0 - 2 * k); c.restore(); } }
// range overlay: only what matters right now -- the inspected / hovered unit (or the card being placed) and the towers that reach it;
// with nothing in focus, only towers that are currently engaging. Faint, true ground-space circles.
function canShoot(e) { return e.s.rng && (e.s.dmg || e.tower) && !(e.towerKind === 'keep' && !e.active); }
function towersReaching(x, y, cr, side) { const out = []; for (const s of [0, 1]) for (const t of S.b.towers[s]) if (!t.dead && (side === undefined || t.side !== side) && canShoot(t) && Math.hypot(t.x - x, t.y - y) <= t.s.rng + t.s.cr + cr) out.push(t); return out; }
function focusEnt() { const id = S.inspect || S.hover; if (!id) return null; const e = S.b.ents.find(q => q.id === id && !q.dead); if (!e && S.inspect === id) S.inspect = 0; return e || null; }
function drawRelevantRanges(ents, card) { const c = ctx; c.save();
  const f = focusEnt();
  if (card && S.pointer && inArena(S.pointer) && card.type !== 'spell') { const p = snap(card, wx(S.pointer.x), wy(S.pointer.y)); const side = S.spawn ? S.spawnSide : 0;
    c.globalAlpha = .38; for (const t of towersReaching(p.x, p.y, 0, side)) rangeRing(t.x, t.y, t.s.rng + t.s.cr, t.side ? 'red' : 'blue'); }
  else if (f) { c.globalAlpha = .55; if (canShoot(f)) rangeRing(f.x, f.y, f.s.rng + f.s.cr, f.side ? 'red' : 'blue');
    c.globalAlpha = .32; for (const t of towersReaching(f.x, f.y, f.s.cr || 0, f.side)) if (t !== f) rangeRing(t.x, t.y, t.s.rng + t.s.cr, t.side ? 'red' : 'blue');
    c.globalAlpha = .9; c.strokeStyle = f.side ? '#F03A4F' : '#3C8CFF'; c.lineWidth = 2; c.beginPath(); c.arc(sx(f.x), sy(f.y), (f.s.cr || .5) * L.ts + 4, 0, Math.PI * 2); c.stroke(); }
  else { c.globalAlpha = .28; for (const s of [0, 1]) for (const t of S.b.towers[s]) if (!t.dead && canShoot(t) && t.target && !t.target.dead) rangeRing(t.x, t.y, t.s.rng + t.s.cr, t.side ? 'red' : 'blue'); }
  c.restore(); }
function pickEnt(p) { let best = null, bd = 1.3; const m = S.me === 1 && !S.viewing; for (const e of S.b.ents) { if (e.dead) continue; const d = Math.hypot((m ? E.W - e.x : e.x) - p.x, (m ? E.H - e.y : e.y) - p.y) - (e.s.cr || .5); if (d < bd) { bd = d; best = e; } } return best; }
function rangeRing(x, y, r, team) { const im = HUDIMG['ring_' + team]; if (!im) { circle(x, y, r, null, team === 'red' ? '#F03A4F' : team === 'blue' ? '#3C8CFF' : '#fff'); return; } const h = r * L.ts / .46875 / 2; ctx.drawImage(im, sx(x) - h, sy(y) - h, h * 2, h * 2); }
function levelBadge(x, y, side) { const c = ctx, ts = L.ts, r = ts * .36, px = sx(x), py = sy(y); c.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; c.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r); } c.closePath();
  const g = c.createRadialGradient(px - r * .3, py - r * .3, 0, px, py, r); g.addColorStop(0, side ? '#ffb27a' : '#9cf2fa'); g.addColorStop(1, side ? '#a8400f' : '#0e6f7c'); c.fillStyle = g; c.fill(); c.lineWidth = Math.max(1.5, ts * .06); c.strokeStyle = '#11171b'; c.stroke();
  c.fillStyle = '#fff'; c.font = `900 ${Math.round(r * 1.05)}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('11', px, py + 1); c.textBaseline = 'alphabetic'; }
function drawRubble(e) { const c = ctx, h = e.s.foot / 2; const f0 = FALL.get(e.id), k = f0 === undefined ? 1 : Math.min(1, (VFX.t - f0) / .7);
  if (k < 1) { const im0 = ART.extra[`towers3d/${e.towerKind === 'keep' ? 'keep' : 'guard'}_${e.side ? 'red' : 'blue'}_damaged`] || ART.extra[`towers/tower_${e.towerKind === 'keep' ? 'beacon' : 'pylon'}_${e.side ? 'red' : 'blue'}_damaged`]; if (im0) { const wd = h * 2 * 1.28, ht = wd * im0.height / im0.width, sink = k * k * ht * .6; c.save(); c.globalAlpha = 1 - k; c.beginPath(); c.rect(sx(e.x - wd), sy(e.y - h + ht + 1), wd * 2 * L.ts, (ht + 1) * L.ts + L.ts * .1); c.clip(); c.drawImage(im0, sx(e.x - wd / 2) + rnd(-2, 2), sy(e.y - h + ht - sink) + L.ts * .1, wd * L.ts, ht * L.ts); c.restore(); } c.globalAlpha = k; }
  try { drawRubble0(e, h); } finally { c.globalAlpha = 1; } }
function drawRubble0(e, h) { const c = ctx; const col = e.side ? 'red' : 'blue', img = (e.towerKind === 'keep' && ART.extra[`towers3d/rubble_keep_${col}`]) || ART.extra[`towers3d/rubble_${col}`] || /* Des rubble v2: keep (foot 4) has its own ruin */ ART.extra[`towers/tower_${e.towerKind === 'keep' ? 'beacon' : 'pylon'}_${e.side ? 'red' : 'blue'}_destroyed`]; if (img) { const wd = h * 2 * 1.28, ht = wd * img.height / img.width * 1.1; const X0 = sx(e.x - wd / 2), Y0 = sy(e.y - h + ht) + L.ts * .1; c.drawImage(img, X0, Y0, wd * L.ts, ht * L.ts);
    const sm = img.width === 384 && ART.extra['towers3d/smoke_loop']; if (sm) { const kx = wd * L.ts / 384, ky = ht * L.ts / 384, f = Math.floor((VFX.t + (e.x * 7 % 1)) * 10) % 8; // Des smoke loop (8 f, 10 fps), pivot (124.62,229.16) on the rubble pivot (192,303)
      c.save(); c.globalAlpha *= .7; c.drawImage(sm, f * 256, 0, 256, 256, X0 + (192 - 124.62) * kx, Y0 + (303 - 229.16) * ky, 256 * kx, 256 * ky); c.restore(); } return; } c.fillStyle = '#5a5a55'; c.fillRect(sx(e.x - h * .8), sy(e.y + h * .5), h * 1.6 * L.ts, h * L.ts); }
const SHOOTERS = new Set(['bowman', 'bonecaller', 'rifler', 'pyromancer', 'dartling']);
const VEHICLE = new Set(['tusker', 'lancer', 'bombcol', 'frostlump', 'fusebones']), ROTOR = new Set(['emberdrake', 'ashwyrm', 'garg', 'biggarg', 'beamdrake', 'ashling', 'flutter']);
// route-B rig sheets (art/rb): pick anim + frame from sim state so the shot frame lands exactly on the sim's attack tick
// stylized roster (Des units_sty) only behind a dev flag until the infantry set is complete: ?sty=1 or localStorage arena.sty=1
const STY_ON = !!window.ARENA_DEV && (/[?&]sty=1/.test(location.search) || (() => { try { return localStorage.getItem('arena.sty') === '1'; } catch (e) { return false; } })());
const RBM = Object.assign({}, window.ARENA_RB || {}, STY_ON ? (window.ARENA_RB_STY || {}) : {});
const rbKey = (m, uid) => (m.sty ? 'rb_sty/' : 'rb/') + uid;
// stylized atlases are big (~45 MB decoded each): load only the units a match uses, half-size (_m) on phones / DPR>=2; source rects scale by im._k
const STY_MOB = (() => { try { return matchMedia('(pointer:coarse)').matches || (window.devicePixelRatio || 1) >= 2; } catch (e) { return true; } })(), STY_REQ = new Set();
function styLoad(uid) { const m = STY_ON && RBM[uid]; if (!m || !m.sty || STY_REQ.has(uid)) return; STY_REQ.add(uid);
  for (const col of ['blue', 'red']) { const im = new Image(); im.onload = () => { im._k = STY_MOB ? .5 : 1; ART.extra['rb_sty/' + uid + '_' + col] = im; }; im.src = 'art/rb_sty/' + uid + '_' + col + (STY_MOB ? '_m' : '') + '.webp'; } }
function styPreload(b) { try { if (!STY_ON || !b) return; } catch (e) { return; } for (const p of b.players) for (const id of p.deck || []) { const c = D.CARD[id]; if (!c || !c.unit) continue; styLoad(c.unit); const us = D.UNITS[c.unit]; if (us && us.spawn) styLoad(us.spawn.u); if (us && us.deathSpawn) styLoad(us.deathSpawn.u); } }
const RB_BACK = (d, m) => !(m && m.sty) && (d === 'N' || d === 'NE'); // painted back-view rows are drawn mirrored (that art faces the other way); stylized @2 sets are authored true to their names
function rbFrame(e, s, st, m) {
  const A = m.anims; let dir = st.up ? 'N' : 'S';
  if (A.idle.n.SE) { // schema @2: 4 view sets; E/W and the diagonals use the 3/4 turn (flipX comes from st.face)
    let vx, vy; if (e.attacking && e.target && !e.target.dead) { vx = e.target.x - e.x; vy = e.target.y - e.y; } else { vx = st.vx || 0; vy = st.vy || 0; }
    const ax = Math.abs(vx), ay = Math.abs(vy); if (ax + ay > 1e-4) { if (ax > ay * .41) dir = (ay > ax * .41 ? (st.up ? 'NE' : 'SE') : 'SE'); } }
  if (st.rdir && dir !== st.rdir && !(e.attacking && e.target && !e.target.dead)) { if (!st.rdC || st.rdC.d !== dir) st.rdC = { d: dir, t: VFX.t }; if (VFX.t - st.rdC.t < .14) dir = st.rdir; } // facing hysteresis: no flicker between view sets
  st.rdir = dir;
  if (A.aim && !(e.stun > 0) && !(e.freeze > 0)) { const fighting = e.attacking && e.target && !e.target.dead && s.hs;
    if (fighting && !st.aimOn) { st.aimOn = true; st.aimAt = VFX.t; } else if (!fighting && st.aimOn) { st.aimOn = false; st.aimAt = VFX.t; }
    const ag = VFX.t - (st.aimAt || -9), an = A.aim.n[dir], ad = an / A.aim.fps;
    if (!fighting && st.flash > 0 && A.hit) { const h = A.hit; return { dir, row: h.row[dir], fr: Math.min(h.n[dir] - 1, Math.floor((1 - st.flash / .14) * h.n[dir])) }; }
    if (ag < ad && (fighting ? (e.lastAtk == null || S.b.t - e.lastAtk > ad) : true)) { const q = Math.min(an - 1, Math.floor(ag * A.aim.fps)); return { dir, row: A.aim.row[dir], fr: fighting ? q : an - 1 - q }; } } // raise before the first shot, lower after the last
  if (e.attacking && e.target && !e.target.dead && s.hs && !(e.stun > 0) && !(e.freeze > 0)) { const a = A.attack, n = a.n[dir], hf = a.hit[dir] || 0;
    const since = e.lastAtk != null ? S.b.t - e.lastAtk : 99, wind = hf / a.fps; let fr = 0;
    if (since < (n - hf) / a.fps) fr = Math.min(n - 1, hf + Math.floor(since * a.fps)); // fire + recoil after the shot
    else if (e.atkTimer <= wind) fr = Math.max(0, Math.min(hf - 1, Math.floor(hf - e.atkTimer * a.fps))); // raise / aim wind-up
    return { dir, row: a.row[dir], fr }; }
  if (st.moving) { const a = A.walk, n = a.n[dir]; return { dir, row: a.row[dir], fr: ((Math.floor(st.walk / (Math.PI * 2) * n * (a.fps || 14) / 14) % n) + n) % n }; } // clips.walk.fps per unit (14 = the stride-matched default; scout runs at 20)
  const a = A.idle, n = a.n[dir]; return { dir, row: a.row[dir], fr: Math.floor((VFX.t + st.ph) * a.fps) % n };
}
function drawDead() { const c = ctx;
  for (const d of VFX.dead) { if (d.rb) { const a = d.rb.anims.death, n = a.n[d.dir], fr = Math.floor(d.t * a.fps); if (fr >= n) continue; const k = L.ts / d.rb.tile, cw = d.rb.cw, ch = d.rb.ch;
      c.save(); c.translate(sx(d.x), sy(d.y) + d.rb.py * k * 0 + L.ts * .1); c.scale(d.face * (RB_BACK(d.dir, d.rb) ? -1 : 1), 1); c.drawImage(d.rbI, fr * cw * (d.rbI._k || 1), a.row[d.dir] * ch * (d.rbI._k || 1), cw * (d.rbI._k || 1), ch * (d.rbI._k || 1), -d.rb.px * k, -d.rb.py * k, cw * k, ch * k); c.restore(); continue; } const fr = Math.min((d.nf || 6) - 1, Math.floor(d.t / .085)), a = d.t < .9 ? 1 : Math.max(0, 1 - (d.t - .9) / .5);
    const px = sx(d.x), py = sy(d.y + (d.air ? .55 * Math.max(0, 1 - d.t * 2) : 0)) + ctx.canvas.height * 0;
    c.save(); c.globalAlpha = a; c.translate(px, py + d.h * .08); c.scale(d.face, 1); c.rotate(Math.min(1, d.t * 3) * .25); c.drawImage(d.sh, fr * 128, 256, 128, 128, -d.w / 2, -d.h * .903, d.w, d.h); c.restore(); }
  c.globalAlpha = 1; }
// cached per-sprite overlays (built once per image): 'rimL'/'rimR' = top-left key-light edge (R for mirrored sprites), 'dark' = silhouette for the side face
let TINT = new WeakMap();
// Android Chrome can drop or scramble the pixels of offscreen 2D canvases under GPU memory pressure or after the tab is backgrounded
// (seen live: blue towers drawn as streaky shuffled slices). Cached sprite canvases are copied into plain <img> elements as soon as
// possible; images are decoded from encoded bytes, so the browser can always re-decode them, and the big canvas is released.
function persist(cv, put) { try { if (cv && cv.toBlob) cv.toBlob(b => { if (!b) return; const im = new Image(); im.onload = () => { if (cv.__k !== undefined) im.__k = cv.__k; put(im); cv.width = cv.height = 0; }; im.src = URL.createObjectURL(b); }, 'image/png'); } catch (e) { } return cv; }
function dropCaches() { TINT = new WeakMap(); STY_T = new WeakMap(); DECOR = null; LIGHT = null; }
function tint(img, kind, cell) { if (ANDROID) return null; let m = TINT.get(img); if (!m) { m = {}; TINT.set(img, m); } const key = kind + (cell ? '@' + Math.round(cell) : ''); if (m[key] !== undefined) return m[key];
  let cv = null; try { const w = img.width, h = img.height; if (w && h && w * h <= 4096 * 4096) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
    g.drawImage(img, 0, 0); const k = Math.max(1.5, (cell || Math.min(w, h)) / 42); // rim width scales with one frame, not the whole sheet
    if (kind === 'dark') { g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(14,18,22,.9)'; g.fillRect(0, 0, w, h); }
    else { g.globalCompositeOperation = 'destination-out'; g.drawImage(img, kind === 'rimL' ? k : -k, k); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(255,238,205,.55)'; g.fillRect(0, 0, w, h); } } } catch (e) { cv = null; }
  m[key] = cv; if (cv) persist(cv, im => { if (m[key] === cv) m[key] = im; }); return cv; }
// chunky stylized tower pass (cached once per sprite): warm + saturated colour push and a dark ink outline. Pixel-level, since ctx.filter is unreliable on Safari.
let STY_T = new WeakMap();
function styTower(img) { if (!img || !img.width || ANDROID) return img; let o = STY_T.get(img); if (o !== undefined) return o || img; o = null;
  try { const w = img.width, h = img.height, k = Math.max(2, Math.round(Math.min(w, h) / 90)), cv = document.createElement('canvas'); cv.width = w + k * 2; cv.height = h + k * 2; const x = cv.getContext('2d');
    const src = document.createElement('canvas'); src.width = w; src.height = h; const sc = src.getContext('2d'); sc.drawImage(img, 0, 0); const d = sc.getImageData(0, 0, w, h), p = d.data;
    for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; let r = p[i], g = p[i + 1], b = p[i + 2]; const l = .3 * r + .59 * g + .11 * b; r = l + (r - l) * 1.35; g = l + (g - l) * 1.35; b = l + (b - l) * 1.35;
      r = (r - 128) * 1.08 + 136; g = (g - 128) * 1.08 + 130; b = (b - 128) * 1.08 + 118; p[i] = r < 0 ? 0 : r > 255 ? 255 : r; p[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g; p[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b; }
    sc.putImageData(d, 0, 0);
    const ink = document.createElement('canvas'); ink.width = w; ink.height = h; const ic = ink.getContext('2d'); ic.drawImage(src, 0, 0); ic.globalCompositeOperation = 'source-in'; ic.fillStyle = '#2a160c'; ic.fillRect(0, 0, w, h);
    for (let a = 0; a < 12; a++) x.drawImage(ink, k + Math.cos(a * Math.PI / 6) * k, k + Math.sin(a * Math.PI / 6) * k);
    x.drawImage(src, k, k); o = cv; o.__k = k / w; src.width = src.height = 0; ink.width = ink.height = 0; } catch (e) { o = null; }
  STY_T.set(img, o); if (o) { const map = STY_T; persist(o, im => { if (map.get(img) === o) map.set(img, im); }); } return o || img; }
cv.addEventListener('contextlost', dropCaches); cv.addEventListener('contextrestored', dropCaches);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { DECOR = null; LIGHT = null; } }); // rebuild the board caches after backgrounding
function rimDraw(c, img, face, ...a) { if (!FXHI()) return; const r = tint(img, face < 0 ? 'rimR' : 'rimL', a.length >= 8 ? Math.min(a[2], a[3]) : 0); if (r) c.drawImage(r, ...a); }
function sideFace(c, img, dx, dy, ...a) { const d = tint(img, 'dark'); if (!d) return; c.save(); c.globalAlpha *= .75; c.translate(dx, dy); c.drawImage(d, ...a); c.restore(); }
function muzzleFlash(c, mx, my, W, a, back) { const R = W * .17; c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, a);
  const g = c.createRadialGradient(mx, my, 0, mx, my, R); g.addColorStop(0, '#fff6d0'); g.addColorStop(.35, '#ffb347'); g.addColorStop(1, 'rgba(255,120,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(mx, my, R, 0, 7); c.fill();
  c.fillStyle = '#fff2b0'; c.translate(mx, my); c.rotate(back ? -Math.PI / 2 : .5); c.beginPath(); c.moveTo(0, -W * .025); c.lineTo(W * .22, 0); c.lineTo(0, W * .025); c.fill(); // flame cone along the barrel
  c.restore(); }
function drawMuzzleDebug() { if (!window.ARENA_DEV || !S.muzzleDebug) return; const c = ctx; c.save();
  for (const [id, st] of RS) { if (st.mz && VFX.t - st.mzT < .2) { c.fillStyle = '#ff2bd6'; c.beginPath(); c.arc(sx(st.mz[0]), sy(st.mz[1]), 3.5, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1; c.stroke(); }
    if (st.tor && VFX.t - st.torT < .2) { c.strokeStyle = '#39ff6a'; c.lineWidth = 1.5; const X = sx(st.tor[0]), Y = sy(st.tor[1]); c.beginPath(); c.moveTo(X - 4, Y); c.lineTo(X + 4, Y); c.moveTo(X, Y - 4); c.lineTo(X, Y + 4); c.stroke(); } }
  c.restore(); }
// engine / rotor loops for the few closest vehicles and aircraft (Edi v14 SFX), plus heavy mech stomps
const TURRET = new Set(['bombcol']);
const LOOP_OF = { emberdrake: 'rotor_loop', ashwyrm: 'rotor_loop', garg: 'drone_buzz_loop', biggarg: 'drone_buzz_loop', flutter: 'drone_buzz_loop', beamdrake: 'drone_buzz_loop', ashling: 'drone_buzz_loop', blimp: 'drone_buzz_loop',
  bombcol: 'tank_tread_loop', frostlump: 'tank_tread_loop', fusebones: 'tank_tread_loop', tusker: 'tank_tread_loop', lancer: 'bike_engine_loop' }, MECH = new Set(['colossus', 'titan', 'titanling']);
function unitAudio() { const A2 = window.ArenaAudio; if (!A2 || !A2.loop) return; const b = S.b, want = new Map();
  if (b && !S.demo && !b.over && S.speed > 0) { const cand = [];
    for (const e of b.ents) { if (e.dead || e.deploy > 0) continue; const nm = LOOP_OF[e.uid], st = RS.get(e.id); if (!st) continue;
      if (nm && (e.s.air || st.moving)) cand.push([Math.abs(e.y - 8) + Math.abs(e.x - 9) * .5, e, nm]);
      if (MECH.has(e.uid) && st.moving) { const k = Math.floor(st.walk / Math.PI); if (st.stomp !== undefined && k !== st.stomp) { sfx(k % 2 ? 'mech_stomp_01' : 'mech_stomp_02', { vol: e.uid === 'titanling' ? .18 : .32, gap: .12 }); if (e.uid !== 'titanling') VFX.shake = Math.max(VFX.shake, .18); } st.stomp = k; } }
    cand.sort((a, c) => a[0] - c[0]); for (const [d, e, nm] of cand.slice(0, 4)) want.set('u' + e.id, [nm, Math.max(.04, .26 - d * .012)]); }
  for (const k of A2.loopKeys()) if (!want.has(k)) A2.loopStop(k);
  for (const [k, [nm, g]] of want) A2.loop(k, nm, g, .94 + (parseInt(k.slice(1), 10) % 13) * .01); }
// never let one unit's draw error (or a NaN transform) blank the rest of the frame: isolate each draw, fall back to a team-colored token
const DRAW_ERR = new Set(); let XR = 1; // x-ray alpha for units hidden behind a tower sprite
function drawEntSafe(e) { const c = ctx; c.save(); try { drawEnt(e); } catch (err) { if (!DRAW_ERR.has(e.uid)) { DRAW_ERR.add(e.uid); console.warn('drawEnt', e.uid, err); } c.restore(); c.save(); try { drawToken(e); } catch (_) { } } c.restore(); }
function drawToken(e) { if (!Number.isFinite(e.x + e.y)) return; const c = ctx, ts = L.ts, r = Math.max(.35, (e.s.cr || .5)); c.globalAlpha = 1;
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(sx(e.x), sy(e.y), r * ts, r * ts * .5, 0, 0, 7); c.fill(); c.fillStyle = SIDE_COL[e.side]; c.strokeStyle = '#fff'; c.lineWidth = Math.max(1.5, ts * .07); c.beginPath(); c.arc(sx(e.x), sy(e.y + r * .9), r * ts * .8, 0, 7); c.fill(); c.stroke(); }
function drawEnt(e) {
  const c = ctx, ts = L.ts, s = e.s;
  if (e.tower) {
    const h = s.foot / 2, col = SIDE_COL[e.side];
    const tn = `towers3d/${e.towerKind === 'keep' ? 'keep' : 'guard'}_${e.side ? 'red' : 'blue'}`, img = (e.hp < e.maxHp * 0.5 && ART.extra[tn + '_damaged']) || ART.extra[tn] || ART.extra[`towers/tower_${e.towerKind === 'keep' ? 'beacon' : 'pylon'}_${e.side ? 'red' : 'blue'}_${e.hp < e.maxHp * 0.5 ? 'damaged' : 'idle'}`];
    if (img) { const _bk = !S.classicArena && ART.extra[(img === ART.extra[tn + '_damaged'] ? tn + '_damaged' : tn) + '_sty']; if (_bk && _bk.__k === undefined) _bk.__k = (_bk.width - img.width) / 2 / img.width; // pre-baked stylized tower (build time): Android Chrome corrupted the runtime offscreen copy into streaks
      const _st = S.classicArena ? img : (_bk || (ANDROID ? img : styTower(img))); const wd = h * 2 * 1.28, ht = wd * img.height / img.width * 1.1; c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(sx(e.x + .3), sy(e.y - h + .2), wd * ts * .55, ts * h * .5, 0, 0, 7); c.fill(); if (!ANDROID) sideFace(c, img, ts * .1, ts * .22, sx(e.x - wd / 2), sy(e.y - h + ht) + ts * .1, wd * ts, ht * ts); { const ek = _st !== img ? (_st.__k || 0) * wd * ts : 0; c.drawImage(_st, sx(e.x - wd / 2) - ek, sy(e.y - h + ht) + ts * .1 - ek * 1.1, wd * ts + ek * 2, ht * ts + ek * 2.2); } if (!ANDROID) rimDraw(c, img, 1, sx(e.x - wd / 2), sy(e.y - h + ht) + ts * .1, wd * ts, ht * ts); { const st = RS.get(e.id); if (st) { const top = sy(e.y - h + ht) + ts * .1, t = e.target && !e.target.dead ? e.target : null, ang = t ? Math.atan2(-(t.y - e.y), t.x - e.x) : (e.side ? Math.PI / 2 : -Math.PI / 2); setMuzzle(st, sx(e.x) + Math.cos(ang) * ts * .55, top + ht * ts * (e.towerKind === 'keep' ? .3 : .22) + Math.sin(ang) * ts * .25); setTorso(st, sx(e.x), top + ht * ts * .5); } } const ft = (RS.get(e.id) || {}).flash || 0; if (ft > 0) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = ft / .14 * .35; c.drawImage(img, sx(e.x - wd / 2), sy(e.y - h + ht) + ts * .1, wd * ts, ht * ts); c.restore(); } }
    else {
      c.fillStyle = '#2a2f3a'; c.fillRect(sx(e.x - h), sy(e.y + h), h * 2 * ts, h * 2 * ts);
      c.fillStyle = col; c.fillRect(sx(e.x - h + .2), sy(e.y + h - .2), (h * 2 - .4) * ts, (h * 2 - .4) * ts);
      c.fillStyle = ART.shade(col, .7); c.fillRect(sx(e.x - h + .55), sy(e.y + h - .55), (h * 2 - 1.1) * ts, (h * 2 - 1.1) * ts);
      if (e.towerKind === 'keep') { c.fillStyle = '#f5c542'; c.beginPath(); const yy = e.y + .2; c.moveTo(sx(e.x - .7), sy(yy - .3)); c.lineTo(sx(e.x - .7), sy(yy + .3)); c.lineTo(sx(e.x - .35), sy(yy)); c.lineTo(sx(e.x), sy(yy + .4)); c.lineTo(sx(e.x + .35), sy(yy)); c.lineTo(sx(e.x + .7), sy(yy + .3)); c.lineTo(sx(e.x + .7), sy(yy - .3)); c.closePath(); c.fill(); }
      else { c.fillStyle = '#ffffffcc'; c.beginPath(); c.arc(sx(e.x), sy(e.y), ts * .35, 0, 7); c.fill(); }
    }
    if (e.towerKind === 'keep' && !e.active) { c.fillStyle = '#000a'; c.font = `${Math.round(ts * .6)}px sans-serif`; c.textAlign = 'center'; c.fillText('z', sx(e.x + 1.1), sy(e.y + 1.1)); }
    const yb = e.y - h - .05;
    hpBar(e.x, yb, h * 2 - .2, e.hp / e.maxHp, e.side ? '#ff7a45' : '#3fd0e0', true, ((RS.get(e.id) || {}).flash || 0) > 0);
    c.font = `700 ${Math.max(9, Math.round(ts * .46))}px 'Chakra Petch',system-ui,sans-serif`; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = '#0A0D11'; c.strokeText(Math.ceil(e.hp), sx(e.x), sy(yb) - 3); c.fillStyle = '#EEF3F7'; c.fillText(Math.ceil(e.hp), sx(e.x), sy(yb) - 3);
    return;
  }
  const info = UNIT_COLOR[e.uid] || { color: '#999', glyph: 'orb' };
  const r = Math.max(.42, s.cr) * (s.bldg ? 1.1 : 1.0), styAir = s.air && RBM[e.uid] && RBM[e.uid].sty, lift = s.air && !styAir ? .55 : 0; // stylized air art (drone/heli) has its pivot and shadow at the ground point: no extra lift or code shadow
  const st = RS.get(e.id) || { face: 1, flash: 0, walk: 0, ph: 0, born: 0 };
  const base = e.uid;
  const shF = !s.bldg && ART.extra['sheets/' + base], shB = shF && ART.extra['sheets/' + base + '_back'];
  if (shF) {
    const ex = (st.rx === undefined ? e.x : st.rx) + (st.ox || 0), ey = (st.ry === undefined ? e.y : st.ry) + (st.oy || 0);
    const sh = st.up && shB ? shB : shF, NF = Math.max(1, Math.round(sh.width / 128)), veh = VEHICLE.has(e.uid);
    const hgt = Math.max(1.75, r * 3.9) * (e.uid === 'titanling' ? .8 : 1) * (s.air ? 1.1 : 1) * (veh ? 1.12 : 1) * UNIT_SCALE, H = hgt * 1.24 * ts * depthK(ey);
    let row = 0, fr = 0, blend = 0, since = -1, kick = 0;
    const SW = NF >= 8 ? 4 : 3;  // strike frame index
    if (e.attacking && e.target && !e.target.dead && s.hs) { row = 1; since = s.hs - e.atkTimer; const wu = SHOOTERS.has(e.uid) ? Math.min(.25, s.hs * .3) : .4; // ranged: ~0.2 s raise-to-shoulder wind-up
      if (since >= 0 && since < .4) { const q = since / .1; fr = Math.min(NF - 1, SW + Math.floor(q)); blend = fr < NF - 1 ? q % 1 : 0; kick = Math.max(0, 1 - since / .16); }
      else if (e.atkTimer < wu) { const q = (wu - e.atkTimer) / wu * (SW - 1); fr = Math.min(SW - 1, Math.floor(q)); blend = q % 1; } }
    else if ((st.moving || s.air) && !veh) { const q = ((s.air ? VFX.t * 9 + st.ph : st.walk) / (Math.PI * 2)) * NF; fr = ((Math.floor(q) % NF) + NF) % NF; blend = ((q % 1) + 1) % 1; }
    if (veh && row === 0) fr = 0;
    const fr2 = row === 1 ? Math.min(NF - 1, fr + 1) : (fr + 1) % NF;
    const pop = Math.min(1, (VFX.t - st.born) / .3), pk = pop < 1 ? .5 + .5 * Math.sin(pop * 1.9) / Math.sin(1.9) : 1, drop = pop < 1 ? (1 - pop) * (1 - pop) * 2.2 : 0;
    const idle = !st.moving && row === 0 && !s.air;
    const breathe = idle ? 1 + Math.sin(VFX.t * 2.4 + st.ph) * .022 : 1;
    const fidget = idle ? Math.sin(VFX.t * .9 + st.ph * 3) * Math.max(0, Math.sin(VFX.t * .37 + st.ph)) * .05 : 0;
    const hov = s.air && !styAir ? Math.sin(VFX.t * 3 + st.ph) * .1 : 0;
    const bounce = veh && st.moving ? Math.abs(Math.sin(VFX.t * 17 + st.ph)) * .045 : 0;
    const hit = st.flash > 0 ? st.flash / .14 : 0;
    const gw = !s.air && !veh && !RBM[e.uid] ? (st.mvA || 0) : 0, hop = Math.abs(Math.sin(st.walk)) * .14 * gw, sway = Math.sin(st.walk) * .075 * gw; // procedural walk: the sheet walk rows barely move (audit 2-6% px), so drive a step hop + rock from the distance-based walk phase
    const lean = (st.moving ? (st.vx || 0) * 2.6 : 0) + (s.air ? (st.vx || 0) * 1.6 : 0) + fidget + sway * st.face - (row === 1 ? kick * .1 * st.face : 0);
    st.sh = sh; st.sw = H; st.shh = H; st.nf = NF;
    if (!styAir) { const alt = s.air ? 1 + hov : 0; c.fillStyle = 'rgba(0,0,0,' + (s.air ? .2 - hov * .3 : .38) + ')'; c.beginPath(); c.ellipse(sx(ex + .1 + alt * .35), sy(ey - .05 - alt * .3), r * ts * (s.air ? .85 - hov * .4 : 1.1) * pk, r * ts * (s.air ? .38 - hov * .2 : .5) * pk, 0, 0, 7); c.fill(); } // air: the shadow sits off to the light's far side by altitude
    if (!s.air) { c.strokeStyle = e.side ? 'rgba(255,110,60,.9)' : 'rgba(60,210,230,.9)'; c.lineWidth = Math.max(1.5, ts * .08); c.beginPath(); c.ellipse(sx(ex), sy(ey - .02), r * ts * .95, r * ts * .44, 0, 0, 7); c.stroke(); }
    const popSq = pop < 1 ? Math.sin(pop * Math.PI) * .2 : 0, step = !s.air && !veh ? (RBM[e.uid] ? Math.sin(st.walk * 2) * .04 * (st.mvA || 0) : -Math.cos(st.walk * 2) * .055 * gw) : 0; // juice: landing squash, per-step squash/stretch
    const W = H * pk * (1 + hit * .09 + popSq - step * .6), HH = H * pk * breathe * (1 - hit * .1 - popSq * .8 + step) * (1 - bounce * .3), px = sx(ex) - st.face * kick * ts * .1 + (st.kx || 0) * ts, py = sy(ey + lift + hov + drop + bounce + hop) + r * ts * .35;
    if (e.deploy > 0) { const dt0 = (D.CARD[e.cardId] || {}).dt || 1, k = Math.max(0, Math.min(1, e.deploy / dt0)); c.save(); c.strokeStyle = e.side ? 'rgba(255,122,69,.95)' : 'rgba(63,208,224,.95)'; c.lineWidth = Math.max(2, ts * .1); c.beginPath(); c.ellipse(sx(ex), sy(ey), r * ts * 1.05, r * ts * .5, 0, -Math.PI / 2, -Math.PI / 2 + (1 - k) * Math.PI * 2); c.stroke(); c.restore(); }
    const rot = Math.max(-.22, Math.min(.22, lean)), cR = Math.cos(rot), sR = Math.sin(rot), toScr = (lx, ly) => [px + lx * st.face * cR - ly * sR, py + lx * st.face * sR + ly * cR];
    setTorso(st, ...toScr(0, -HH * .45));
    c.save(); c.globalAlpha = e.deploy > 0 ? .45 + .25 * Math.sin(VFX.t * 14) : (e.hidden ? .45 : 1) * XR; const ga = c.globalAlpha; c.translate(px, py); c.rotate(rot); c.scale(st.face, 1);
    const rbm = RBM[e.uid]; if (rbm && rbm.sty) styLoad(e.uid); const rbI = rbm && (ART.extra[rbKey(rbm, e.uid) + (e.side ? '_red' : '_blue')] || ART.extra[rbKey(rbm, e.uid) + '_blue']);
    if (rbI) { const f = rbFrame(e, s, st, rbm), k = ts / rbm.tile * pk, cw = rbm.cw, ch = rbm.ch; st.rb = rbm; st.rbI = rbI; st.rbDir = f.dir;
      { const ma = MUZ()[e.uid], mr = ma && (rbm.sty ? ma.rbs : ma.rb), ar = mr && mr[f.dir], a = ar && (f.row === rbm.anims.attack.row[f.dir] ? ar[Math.min(ar.length - 1, f.fr)] : ar[rbm.anims.attack.hit[f.dir] || 0]);
        if (a) { const mx = a[0] * cw * k * (RB_BACK(f.dir, rbm) ? -1 : 1), my = a[1] * ch * k * breathe; setMuzzle(st, ...toScr(mx, my)); st.mzL = [mx, my]; } setTorso(st, ...toScr(0, -rbm.py * k * .55)); }
      if (RB_BACK(f.dir, rbm)) c.scale(-1, 1); // back view art faces the other way
      { const popSq = pop < 1 ? Math.sin(pop * Math.PI) * .2 : 0, step = !s.air ? Math.sin(st.walk * 2) * .04 * (st.mvA || 0) : 0; c.scale(1 + hit * .09 + popSq - step * .6, (1 - hit * .1 - popSq * .8 + step) * breathe); }
      const q = rbI._k || 1; c.drawImage(rbI, f.fr * cw * q, f.row * ch * q, cw * q, ch * q, -rbm.px * k, -rbm.py * k, cw * k, ch * k); if (!rbm.sty) rimDraw(c, rbI, st.face * (RB_BACK(f.dir, rbm) ? -1 : 1), f.fr * cw, f.row * ch, cw, ch, -rbm.px * k, -rbm.py * k, cw * k, ch * k);
      if (rbm.tm) { const tu = e.uid + '_tur', tmm = RBM[tu]; styLoad(tu); const tI = tmm && (ART.extra['rb_sty/' + tu + (e.side ? '_red' : '_blue')] || ART.extra['rb_sty/' + tu + '_blue']); // layered vehicle (Des tank): turret drawn on the hull's turret_mount, same set + clip + frame (the hull set already faces the target while attacking)
        const clip = Object.keys(rbm.anims).find(an => rbm.anims[an].row[f.dir] === f.row), mt = clip && rbm.tm[f.dir] && rbm.tm[f.dir][clip], mp = mt && mt[Math.min(mt.length - 1, f.fr)];
        if (tI && mp && tmm.tp && tmm.anims[clip]) { let td = f.dir, tface = st.face; const tg = e.target && !e.target.dead ? e.target : null; // render-only: the turret turns toward its target on its own (the sim never reads this)
          if (tg) { const dx = tg.x - e.x, dy = tg.y - e.y, ax = Math.abs(dx), ay = Math.abs(dy); td = ax > ay * .41 ? (ay > ax * .41 ? (dy > 0 ? 'NE' : 'SE') : 'SE') : (dy > 0 ? 'N' : 'S'); if (ax > .05) tface = dx > 0 ? 1 : -1; }
          if (!tmm.anims[clip].row[td] && tmm.anims[clip].row[td] !== 0) td = f.dir;
          const tq = tI._k || 1, tcw = tmm.cw, tch = tmm.ch, tp = tmm.tp[td], tr = tmm.anims[clip].row[td], tf = Math.min(tmm.anims[clip].n[td] - 1, f.fr);
          c.save(); c.translate((mp[0] - rbm.px) * k, (mp[1] - rbm.py) * k); c.scale(st.face * tface, 1); c.drawImage(tI, tf * tcw * tq, tr * tch * tq, tcw * tq, tch * tq, -tp[0] * k, -tp[1] * k, tcw * k, tch * k); c.restore(); } } // stylized art has baked rim light (and a tinted rim copy would triple its memory)
      if (st.flash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, hit) * .55; c.drawImage(rbI, f.fr * cw * q, f.row * ch * q, cw * q, ch * q, -rbm.px * k, -rbm.py * k, cw * k, ch * k); c.globalCompositeOperation = 'source-over'; }
      if (RB_BACK(f.dir, rbm)) c.scale(-1, 1);
      { const since = e.lastAtk != null ? S.b.t - e.lastAtk : 99; if (since < .09 && st.mzL) muzzleFlash(c, st.mzL[0], st.mzL[1], cw * k * .9, 1 - since / .09, RB_BACK(f.dir, rbm)); }
      c.restore(); c.globalAlpha = 1;
      if (e.freeze > 0) { c.fillStyle = 'rgba(160,220,255,.4)'; c.beginPath(); c.ellipse(px, py - ch * k * .35, cw * k * .3, ch * k * .36, 0, 0, 7); c.fill(); }
      if (e.hp < e.maxHp) hpBar(ex, ey + lift + rbm.py / rbm.tile * .82 + .15, Math.max(.8, r * 2), e.hp / e.maxHp, e.side ? '#ff7a45' : '#3fd0e0', false, st.flash > 0);
      return; }
    { const ma = MUZ()[e.uid], ar = ma && (st.up && shB ? ma.back : ma.front), a = ar && ar[Math.min(ar.length - 1, row === 1 ? fr : SW)];
      if (a) { st.mzL = [a[0] * W, a[1] * HH]; setMuzzle(st, ...toScr(st.mzL[0], st.mzL[1])); }
      if (TURRET.has(e.uid) && e.target && !e.target.dead) { const t = e.target, X0 = px, Y0 = py - HH * .5, ang = Math.atan2(sy(t.y) - Y0 + HH * .3, sx(t.x) - X0); // turret ring -> barrel tip along the aim
        setMuzzle(st, X0 + Math.cos(ang) * W * .4, Y0 + Math.sin(ang) * W * .22); st.mzL = null; } }
    c.drawImage(sh, fr * 128, row * 128, 128, 128, -W / 2, -HH * .903, W, HH); rimDraw(c, sh, st.face, fr * 128, row * 128, 128, 128, -W / 2, -HH * .903, W, HH);
    if (blend > .05 && fr2 !== fr) { c.globalAlpha = ga * blend; c.drawImage(sh, fr2 * 128, row * 128, 128, 128, -W / 2, -HH * .903, W, HH); c.globalAlpha = ga; }
    if (st.flash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, hit) * .6; c.drawImage(sh, fr * 128, row * 128, 128, 128, -W / 2, -HH * .903, W, HH); c.globalCompositeOperation = 'source-over'; }
    if (row === 1 && kick > 0 && (s.rng || 0) >= 2 && st.mzL) muzzleFlash(c, st.mzL[0], st.mzL[1], W, kick, st.up && shB); // on this frame's barrel tip
    c.restore(); c.globalAlpha = 1;
    if (s.air && ROTOR.has(e.uid)) { c.save(); c.globalAlpha = .18; c.strokeStyle = '#dfe8ee'; c.lineWidth = Math.max(1, ts * .05); const ry = py - HH * .7; for (let k = 0; k < 2; k++) { const a = VFX.t * 40 + k * 1.6; c.beginPath(); c.ellipse(px, ry, W * .42, W * .12, 0, a, a + 1.1); c.stroke(); } c.restore(); }
    if (e.freeze > 0) { c.fillStyle = 'rgba(160,220,255,.4)'; c.beginPath(); c.ellipse(px, py - HH * .42, W * .36, HH * .42, 0, 0, 7); c.fill(); }
    else if (e.stun > 0) { c.strokeStyle = '#7fe8ff'; c.lineWidth = Math.max(1.5, ts * .05); for (let k = 0; k < 3; k++) { const a = VFX.t * 11 + k * 2.1; c.beginPath(); let x0 = px + Math.cos(a) * W * .25, y0 = py - HH * .6 + Math.sin(a) * HH * .2; c.moveTo(x0, y0); for (let q = 0; q < 3; q++) { x0 += rnd(-6, 6); y0 += rnd(-6, 6); c.lineTo(x0, y0); } c.stroke(); } }
    if (e.hp < e.maxHp) hpBar(ex, ey + lift + hgt * .95 + .15, Math.max(.8, r * 2), e.hp / e.maxHp, e.side ? '#ff7a45' : '#3fd0e0', false, ((RS.get(e.id) || {}).flash || 0) > 0);
    return;
  }
  const bim = s.bldg && ART.extra['bld/' + e.uid];
  if (bim) {
    const wd = Math.max(2.1, r * 3.5), ht = wd * bim.height / bim.width, pop = Math.min(1, (VFX.t - st.born) / .3), pk = pop < 1 ? .5 + .5 * Math.sin(pop * 1.9) / Math.sin(1.9) : 1;
    c.fillStyle = 'rgba(0,0,0,.32)'; c.beginPath(); c.ellipse(sx(e.x + .15), sy(e.y - r * .45), wd * ts * .5, wd * ts * .22, 0, 0, 7); c.fill();
    c.strokeStyle = e.side ? 'rgba(255,90,95,.85)' : 'rgba(75,139,255,.9)'; c.lineWidth = Math.max(1.5, ts * .09); c.beginPath(); c.ellipse(sx(e.x), sy(e.y - r * .45), wd * ts * .46, wd * ts * .2, 0, 0, 7); c.stroke();
    const W = wd * ts * pk * depthK(e.y), HH = ht * ts * pk * depthK(e.y), px = sx(e.x), py = sy(e.y - r * .45) + wd * ts * .1;
    { const t = e.target && !e.target.dead ? e.target : null, ang = t ? Math.atan2(-(t.y - e.y), t.x - e.x) : -Math.PI / 2; setMuzzle(st, px + Math.cos(ang) * W * .22, py - HH * .62 + Math.sin(ang) * HH * .12); setTorso(st, px, py - HH * .45); }
    c.save(); c.globalAlpha = e.deploy > 0 ? .65 : 1; sideFace(c, bim, ts * .07, ts * .16, px - W / 2, py - HH, W, HH); c.drawImage(bim, px - W / 2, py - HH, W, HH); rimDraw(c, bim, 1, px - W / 2, py - HH, W, HH);
    if (st.flash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, st.flash / .14) * .5; c.drawImage(bim, px - W / 2, py - HH, W, HH); }
    c.restore(); c.globalAlpha = 1;
    hpBar(e.x, e.y - r * .45 + ht * .95, Math.max(1, r * 2), e.hp / e.maxHp, e.side ? '#ff7a45' : '#3fd0e0', false, ((RS.get(e.id) || {}).flash || 0) > 0);
    return;
  }
  const spr = !s.bldg && (ART.extra['units/' + e.uid] || (e.uid === 'titanling' && ART.extra['units/titan']));
  if (spr) {
    const hgt = Math.max(1.75, r * 3.9) * (e.uid === 'titanling' ? .8 : 1) * (s.air ? 1.1 : 1);
    const bob = s.air ? Math.sin(VFX.t * 3 + st.ph) * .08 : Math.abs(Math.sin(st.walk)) * .11 * (st.mvA || 0);
    let sq = 1 - Math.abs(Math.sin(st.walk)) * .05 * (st.mvA || 0) + Math.sin(VFX.t * 2.4 + st.ph) * .018 * (1 - (st.mvA || 0));
    let lx = 0, ly = 0;
    if (e.attacking && e.target && !e.target.dead && s.hs) { const k = Math.max(0, Math.min(1, (e.atkTimer - (s.hs - .2)) / .2)); const d = Math.hypot(e.target.x - e.x, e.target.y - e.y) || 1; const amp = s.rng > 2 ? -.1 : .3; lx = (e.target.x - e.x) / d * k * amp; ly = (e.target.y - e.y) / d * k * amp; sq *= 1 + k * .06; }
    const pop = Math.min(1, (VFX.t - st.born) / .25), pk = pop < 1 ? .6 + .4 * Math.sin(pop * 1.9) / Math.sin(1.9) : 1;
    // ground shadow + team ring
    c.fillStyle = 'rgba(0,0,0,.32)'; c.beginPath(); c.ellipse(sx(e.x + .08), sy(e.y - .05), r * ts * (s.air ? .8 : 1.05), r * ts * (s.air ? .36 : .48), 0, 0, 7); c.fill();
    if (!s.air) { c.strokeStyle = e.side ? 'rgba(255,90,95,.85)' : 'rgba(75,139,255,.9)'; c.lineWidth = Math.max(1.5, ts * .09); c.beginPath(); c.ellipse(sx(e.x), sy(e.y - .02), r * ts * .95, r * ts * .44, 0, 0, 7); c.stroke(); }
    const w = hgt * spr.width / spr.height * ts * pk, hh = hgt * ts * sq * pk;
    const px = sx(e.x + lx), py = sy(e.y + ly + lift + bob) + r * ts * .35;
    c.save(); c.globalAlpha = e.deploy > 0 ? .6 : (e.hidden ? .45 : 1) * XR; c.translate(px, py); c.scale(st.face * (e.side ? 1 : 1), 1);
    c.drawImage(spr, -w / 2, -hh, w, hh);
    if (st.flash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, st.flash / .14) * .7; c.drawImage(spr, -w / 2, -hh, w, hh); c.globalCompositeOperation = 'source-over'; }
    c.restore(); c.globalAlpha = 1;
    if (e.freeze > 0) { c.fillStyle = 'rgba(160,220,255,.4)'; c.beginPath(); c.ellipse(px, py - hh / 2, w * .45, hh * .52, 0, 0, 7); c.fill(); }
    else if (e.stun > 0) { c.fillStyle = '#ffe96a'; for (let k = 0; k < 3; k++) { const a = VFX.t * 5 + k * 2.1; c.beginPath(); c.arc(px + Math.cos(a) * w * .3, py - hh - 3 + Math.sin(a) * 3, Math.max(2, ts * .08), 0, 7); c.fill(); } }
    if (e.hp < e.maxHp) hpBar(e.x, e.y + lift + hgt * .95 + .15, Math.max(.8, r * 2), e.hp / e.maxHp, e.side ? '#ff7a45' : '#3fd0e0', false, ((RS.get(e.id) || {}).flash || 0) > 0);
    return;
  }
  if (s.air) { c.fillStyle = '#0004'; c.beginPath(); c.ellipse(sx(e.x), sy(e.y), r * ts * .9, r * ts * .45, 0, 0, 7); c.fill(); }
  else { c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(sx(e.x + .08), sy(e.y - .1), r * ts * 1.1, r * ts * .55, 0, 0, 7); c.fill(); }
  c.globalAlpha = e.deploy > 0 ? .55 : (e.hidden ? .45 : 1) * XR;
  const ic = ART.icons[info.cid];
  if (s.bldg) { c.fillStyle = SIDE_COL[e.side]; c.fillRect(sx(e.x - r), sy(e.y + r), r * 2 * ts, r * 2 * ts); c.fillStyle = info.color; c.fillRect(sx(e.x - r + .12), sy(e.y + r - .12), (r * 2 - .24) * ts, (r * 2 - .24) * ts); if (ic) { const d2 = r * ts * 2.2; c.drawImage(ic, sx(e.x) - d2 / 2, sy(e.y) - d2 / 2, d2, d2); } }
  else { c.beginPath(); c.arc(sx(e.x), sy(e.y + lift), r * ts, 0, 7); c.fillStyle = info.color; c.fill(); c.lineWidth = Math.max(2, ts * .12); c.strokeStyle = SIDE_COL[e.side]; c.stroke(); if (ic) { const d2 = r * ts * 1.9; c.drawImage(ic, sx(e.x) - d2 / 2, sy(e.y + lift) - d2 / 2, d2, d2); } else if (r * ts > 9) { c.save(); c.translate(sx(e.x), sy(e.y + lift)); ART.glyph(c, info.glyph, r * ts * 1.5); c.restore(); } }
  if (st.flash > 0) { c.globalAlpha = st.flash / .14 * .6; c.fillStyle = '#fff'; c.beginPath(); c.arc(sx(e.x), sy(e.y + lift), r * ts, 0, 7); c.fill(); }
  c.globalAlpha = 1;
  if (e.freeze > 0) circle(e.x, e.y + lift, r + .1, 'rgba(160,220,255,.45)', '#bfe8ff');
  else if (e.stun > 0) circle(e.x, e.y + lift, r + .1, null, '#ffe96a');
  if (e.hp < e.maxHp || s.bldg) hpBar(e.x, e.y + lift + r + .35, Math.max(.8, r * 2), e.hp / e.maxHp, e.side ? '#ff7a45' : '#3fd0e0', false, ((RS.get(e.id) || {}).flash || 0) > 0);
}
// ---------- cards / hand
function currentCard() { if (S.spawn) return D.CARD[S.spawn]; if (S.sel >= 0) return D.CARD[meP().hand[S.sel]]; if (S.drag) return D.CARD[S.drag.card]; return null; }
const tierOf = c => c.cost <= 2 ? 'standard' : c.cost <= 4 ? 'veteran' : c.cost <= 6 ? 'specops' : 'prototype';
function cardEl(card, cls = '') { const d = document.createElement('div'); d.className = 'card hc ' + cls; const t = tierOf(card); d.dataset.tier = t;
  d.innerHTML = `<div class="hcIn"><span class="hud-s hud-card-portrait-bg pbg"></span><div class="portrait">${ART.cardHtml(card)}</div><span class="hud-s frame hud-card-frame-${t}-normal"></span><span class="chg"><i></i></span><span class="cost">${card.cost}</span><span class="nm">${card.name}</span></div>`;
  d.dataset.id = card.id; d.setAttribute('aria-label', `${card.name}, ${card.cost} supply`); setCardState(d, /\bsel\b/.test(cls) ? 'selected' : 'normal'); return d; }
function setCardState(el, st) { if (el._st === st) return; el._st = st; const f = el.querySelector('.frame'); if (f) f.className = `hud-s frame hud-card-frame-${el.dataset.tier}-${st.replace("_", "-")}`; }
function renderHand(force) {
  const p = S.b.players[0], key = p.hand.join() + '|' + p.queue[0] + '|' + S.sel;
  if (key !== S.handKey || force) {
    S.handKey = key; const h = $('hand'); h.innerHTML = '';
    const prev = S.prevHand || []; S.prevHand = p.hand.slice();
    p.hand.forEach((id, i) => { const el = cardEl(D.CARD[id], (i === S.sel ? 'sel' : '') + (prev.length && prev[i] !== id ? ' fresh' : '')); el.addEventListener('pointerdown', ev => { ev.preventDefault(); S.spawn = null; S.sel = S.sel === i ? -1 : i; S.drag = { card: id, idx: i, moved: false }; S.handKey = ''; }); h.appendChild(el); });
    const nx = $('nextCard'); nx.innerHTML = ''; const nc = D.CARD[p.queue[0]]; if (nc) nx.appendChild(cardEl(nc, 'small'));
  }
  [...$('hand').children].forEach((el, i) => { const rf = p.ready ? Math.max(0, p.ready[i] - S.b.t) : 0; el.classList.toggle('refill', rf > 0); el.style.setProperty('--rf', (rf / 1.0).toFixed(3)); const poor = rf > 0 || D.CARD[p.hand[i]].cost > p.energy + 1e-9; el.classList.toggle('poor', poor); setCardState(el, i === S.sel ? 'selected' : poor ? 'low_supply' : 'normal'); if (poor) { const k = Math.max(0, Math.min(1, p.energy / D.CARD[p.hand[i]].cost)); const bar = el.querySelector('.chg i'); if (bar) bar.style.transform = `scaleX(${k.toFixed(3)})`; } });
}
function hud() {
  const b = S.b, p0 = b.players[0], p1 = b.players[1];
  const en0 = p0.infinite ? 10 : Math.max(0, Math.min(10, p0.energy)), key0 = (p0.infinite ? 'inf' : Math.floor(en0 + 1e-9)) + '|' + Math.floor(en0 * 4 + 1e-9);
  if (key0 !== S.supKey) { S.supKey = key0; $('supBadge').className = 'hud-s hud-supply-badge-' + (p0.infinite ? 'inf' : Math.floor(en0 + 1e-9)); $('energyNum').textContent = p0.infinite ? '∞' : Math.floor(en0 + 1e-9);
    [...$('supCells').children].forEach((el, i) => { const f = Math.max(0, Math.min(1, en0 - i)), full = f >= 1 - 1e-9; const pop = full && el._full === false && !p0.infinite;
      el._full = full; el.className = 'hud-s ' + (full ? 'hud-supply-seg-full' : f >= .75 ? 'hud-supply-seg-filling-75' : f >= .5 ? 'hud-supply-seg-filling-50' : f >= .25 ? 'hud-supply-seg-filling-25' : 'hud-supply-seg-depleted') + (pop || el._pop > performance.now() ? ' pop' : '');
      if (pop) el._pop = performance.now() + 320; }); }
  $('eEnergy').style.width = (p1.energy * 10) + '%'; $('eEnergyN').textContent = Math.floor(p1.energy + 1e-9);
  $('yCrowns').textContent = p0.crowns; $('eCrowns').textContent = p1.crowns;
  const tl = b.timeLeft, m = Math.floor(tl / 60), s = Math.floor(tl % 60);
  $('time').textContent = (b.opts.noClock ? '' : '') + `${m}:${String(s).padStart(2, '0')}`; $('clock').classList.toggle('ot', !!b.overtime); $('clock').classList.toggle('last10', !b.overtime && b.clock > 170);
  const em = b.energyMult(); $('mult').textContent = (b.overtime ? 'Overtime ' : '') + (em > 1 ? em + 'x supply' : '') + (b.opts.noClock ? (em > 1 || b.overtime ? ' · ' : '') + 'clock paused' : '') + (S.speed !== 1 ? ` · ${S.speed === 0 ? 'paused' : S.speed + 'x'}` : '');
}
function banner(t, ms = 1400) { const el = $('banner'); el.textContent = t; el.classList.add('show'); clearTimeout(banner._t); banner._t = setTimeout(() => el.classList.remove('show'), ms); }
// ---------- input
function inArena(p) { const x = wx(p.x), y = wy(p.y); return x >= 0 && x <= E.W && y >= 0 && y <= E.H; }
function snap(card, x, y) { if (card.type === 'spell') return { x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2 }; return { x: Math.min(17.5, Math.max(.5, Math.floor(x) + .5)), y: Math.min(31.5, Math.max(.5, Math.floor(y) + .5)) }; }
function local(ev) { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
function tryPlace(p) {
  const card = currentCard(); if (!card || !inArena(p)) return false;
  const q = snap(card, wx(p.x), wy(p.y));
  if (S.spawn) { const r = S.b.play(S.spawnSide, card.id, q.x, q.y, { anyCard: true, free: true, anySpot: S.spawnAny }); if (!r.ok) banner(r.why === 'bad spot' ? "Can't place there" : r.why, 700); return r.ok; }
  const hel = $('hand').children[S.sel]; if (hel) S.lastPlay = { id: card.id, r: hel.getBoundingClientRect(), g: hel.cloneNode(true), at: performance.now() };
  let r;
  if (S.net) { const a = toActual(q), p = S.b.players[S.me]; const ok = !S.b.over && p.hand.includes(card.id) && p.energy + 1e-9 >= card.cost && S.b.canDeployAt(S.me, card, a.x, a.y);
    r = ok ? { ok: true } : { ok: false, why: p.energy + 1e-9 < card.cost ? 'energy' : 'bad spot' }; if (ok) { S.net.queue(card.id, a.x, a.y); OL.marks.push({ x: q.x, y: q.y, t: 0 }); sfx('ui_tap', { vol: .4 }); } }
  else r = S.b.play(0, card.id, q.x, q.y);
  if (!r.ok) { banner(r.why === 'energy' ? 'Not enough supply' : r.why === 'bad spot' ? "Can't deploy there" : r.why === 'refill' ? 'Card not ready yet' : r.why, 700); sfx('ui_error', { vol: .6 }); buzz(1); }
  else { S.sel = -1; S.handKey = ''; }
  return r.ok;
}
cv.addEventListener('pointerdown', ev => { S.pointer = local(ev); });
window.addEventListener('pointermove', ev => { S.pointer = local(ev); if (ev.pointerType === 'mouse' && S.b && !currentCard() && S.showRanges) { const p = S.pointer; const e = inArena(p) ? pickEnt({ x: wx(p.x), y: wy(p.y) }) : null; S.hover = e ? e.id : 0; } if (S.drag) { S.drag.moved = true; dragCard(ev); } });
// drag ghost: the lifted card follows the finger over the hand; over the board it shrinks away and the canvas preview + glow take over
function dragCard(ev) { let g = $('dragCard'); if (!ev || !S.drag) { if (g) g.remove(); return; } const c = D.CARD[S.drag.card]; if (!c) return;
  if (!g || g.dataset.id !== c.id) { if (g) g.remove(); g = cardEl(c, 'dragG'); g.id = 'dragCard'; document.body.appendChild(g); }
  const over = inArena(local(ev)); g.style.transform = `translate(${ev.clientX}px,${ev.clientY}px) translate(-50%,-70%) rotate(${over ? 0 : -5}deg) scale(${over ? .45 : 1.1})`; g.style.opacity = over ? '0' : '1'; }
window.addEventListener('pointerup', ev => {
  const p = local(ev);
  if (S.drag) { dragCard(null); const d = S.drag; S.drag = null; if (inArena(p) && d.moved) { S.sel = d.idx; tryPlace(p); } S.pointer = null; return; }
  if (ev.target === cv) { if (currentCard()) tryPlace(p); else if (S.b && inArena(p)) { const e = pickEnt({ x: wx(p.x), y: wy(p.y) }); S.inspect = e && e.id !== S.inspect ? e.id : 0; } }
  S.pointer = null;
});
// ---------- loop
let last = performance.now(), RA = 1;
// draw with interpolated unit positions: swap e.x/e.y for the render state only for the duration of the draw, then restore (sim untouched)
function drawLerp(fn) { const b = S.b, sw = []; if (b && !S.classicMotion) for (const e of b.ents) { if (e.tower) continue; const st = RS.get(e.id); if (!st || st.e !== e) continue; sw.push(e, e.x, e.y); e.x = st.x; e.y = st.y; }
  try { fn(); } finally { for (let i = 0; i < sw.length; i += 3) { sw[i].x = sw[i + 1]; sw[i].y = sw[i + 2]; } } }
function frame(now) {
  const rawDt = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, rawDt); last = now; // dt drives effects; the sim catches up on up to 0.25 s per frame so the clock keeps real time under frame drops
  if (S.demo && !S.net && !$('home').classList.contains('hidden')) { requestAnimationFrame(frame); return; } // the lobby art covers the board: don't simulate/draw the background skirmish
  if (S.fxFrozen) { if (S.b) withView(() => { drawLerp(() => { draw(); drawMuzzleDebug(); }); hud(); }); requestAnimationFrame(frame); return; }
  if (S.net) { OL.pump(dt); if (VFX.hitstop > 0) VFX.hitstop -= dt; }
  else if (VFX.hitstop > 0) VFX.hitstop -= dt; else if (S.b && !S.b.over) { S.acc += Math.min(.25, rawDt) * S.speed; let n = 0; while (S.acc >= E.DT && n < 12) { tick(); S.acc -= E.DT; n++; } if (n === 12) S.acc = 0; }
  RA = S.classicMotion ? 1 : Math.max(0, Math.min(1, S.acc / E.DT));
  if (S.b) withView(() => { vfxUpdate(dt); unitAudio(); drawLerp(() => { draw(); drawMuzzleDebug(); }); drawMarks(dt); renderHand(); hud(); checkEvents(); });
  requestAnimationFrame(frame);
}
function tick() { if (S.net) return; if (S.demo) S.demo.tick(E.DT); if (S.aiOn) S.ai.tick(E.DT); S.b.step(E.DT); }
let evSeen = 0, evB = null;
function crownPop(id) { const el = $(id); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
function cardFly(e) { const lp = S.lastPlay; S.lastPlay = null; if (S.demo || !lp || lp.id !== e.card || performance.now() - lp.at > 500) return;
  const r = lp.r, cr = cv.getBoundingClientRect(); if (!r.width) return; const g = lp.g; g.classList.add('fly'); g.classList.remove('sel');
  Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', margin: 0, zIndex: 30, pointerEvents: 'none' }); document.body.appendChild(g);
  const tx = cr.left + sx(e.x) - r.left - r.width / 2, ty = cr.top + sy(e.y) - r.top - r.height / 2;
  const an = g.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${tx * .55}px,${ty * .55}px) scale(.8)`, opacity: .95, offset: .55 }, { transform: `translate(${tx}px,${ty}px) scale(.25)`, opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.3,.7,.4,1)' });
  an.onfinish = an.oncancel = () => g.remove(); setTimeout(() => g.remove(), 600); }
function checkEvents() {
  const b = S.b, ev = b.events; if (evB !== b || evSeen > ev.length) { evB = b; evSeen = 0; } for (; evSeen < ev.length; evSeen++) { const e = ev[evSeen];
    if (e.type === 'play') { const cd = D.CARD[e.card]; if (cd && cd.type !== 'spell') { sfx('deploy', { vol: e.side ? .35 : .6, gap: .04 }); addSmoke(e.x, e.y, 4, { spread: .5, r: .35, life: .6, c: [150, 140, 125], a: .35, vz: .2 }); } if (e.side === 0) { buzz(1); cardFly(e); } }
    if (e.type === 'tower') { if (e.side === 1) { banner(e.kind === 'keep' ? 'COMMAND BUNKER DOWN' : 'BUNKER DESTROYED', 1600); crownPop('yCrowns'); sfx('crown', { vol: .9, force: true }); const t = b.towers[1].find(q => q.towerKind === e.kind && q.dead) || {}; burst(t.x || 9, t.y || 26, 40, ['#3fd0e0', '#ff8a2a', '#ffffff', '#ffe08a'], 5, 1.4, .09, 9); }
      else { banner(e.kind === 'keep' ? 'COMMAND LOST' : 'BUNKER LOST', 1600); crownPop('eCrowns'); } }
    if (e.type === 'overtime') { banner('OVERTIME · NEXT CROWN WINS', 1800); sfx('overtime_sting', { vol: .9, force: true }); AU.duck(3); buzz(1); }
    if (e.type === 'end-ignored') banner(e.winner === 0 ? 'Enemy command down (sandbox)' : 'Your command fell (sandbox)');
  }
  if (ev.length > 400) { ev.splice(0, evSeen); evSeen = 0; } // long sessions (home demo, sandbox) would otherwise grow the event log forever
  const en = Math.floor(b.players[0].energy + 1e-9);
  if (en !== S.lastEn) { if (S.lastEn >= 0 && en > S.lastEn && !b.players[0].infinite && S.inGame) { const n = $('energyN'); n.classList.remove('tick'); void n.offsetWidth; n.classList.add('tick'); if (en === 10) sfx('energy_tick', { vol: .25, gap: .3 }); } $('energyBar').classList.toggle('full', en >= 10); S.lastEn = en; }
  if (b.over && !S.resultShown) { S.resultShown = true; const w = b.winner; AU.duck(4); clearTimeout(S.resT); cv.classList.add('ending'); $('result').classList.toggle('win', w === 0); $('result').classList.toggle('lose', w === 1);
    S.resT = setTimeout(() => { const p = b.players; const R = $('result'); R.classList.toggle('win', w === 0); R.classList.toggle('lose', w === 1);
      $('resAgain').textContent = S.mode === 'online' ? 'Rematch' : 'Play again'; $('resTag').textContent = w === 0 ? 'MISSION COMPLETE' : w === 1 ? 'MISSION FAILED' : 'STALEMATE'; $('resTitle').textContent = w === 0 ? 'Victory' : w === 1 ? 'Defeat' : 'Draw';
      $('resBanner').src = w === 0 ? 'ui3/banner_victory.webp' : w === 1 ? 'ui3/banner_defeat.webp' : ''; if (w !== 0 && w !== 1) $('resBanner').removeAttribute('src');
      { const mine = b.events.filter(e => e.type === 'play' && e.side === 0).length, secs = Math.round(b.t || 0); S.resStats = `<div><b>${mine}</b>cards played</div><div><b>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</b>match time</div><div><b>${p[0].crowns}–${p[1].crowns}</b>crowns</div>`; }
      $('resCrowns').innerHTML = [0, 1, 2].map(i => `<span class="cr ${i < p[0].crowns ? 'on' : ''}" style="animation-delay:${.25 + i * .18}s"></span>`).join('');
      const left = s2 => b.towers[s2].reduce((q, t) => q + Math.max(0, Math.round(t.dead ? 0 : t.hp)), 0);
      $('resSub').innerHTML = `Crowns <b>${p[0].crowns}</b> – <b>${p[1].crowns}</b><br><span class="muted">Your bunker HP left ${left(0)} · enemy ${left(1)}</span>`;
      { let st = $('resStats'); if (!st) { st = document.createElement('div'); st.id = 'resStats'; st.className = 'resStats'; $('resSub').after(st); } st.innerHTML = S.resStats; } show('result'); sfx(w === 0 ? 'victory' : 'defeat', { vol: 1, force: true }); buzz(w === 0 ? 2 : 1); AU.music(null); }, 1300); }
}
// ---------- screens
function toast(html, cls) { let w = $('toasts'); if (!w) { w = document.createElement('div'); w.id = 'toasts'; document.body.appendChild(w); }
  const t = document.createElement('div'); t.className = 'toast' + (cls ? ' ' + cls : ''); t.innerHTML = html; w.appendChild(t); while (w.children.length > 3) w.firstChild.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600); }
$('olCopy') && $('olCopy').addEventListener('click', () => { const code = $('olShowCode').textContent.trim(), chip = $('olCopy'), lbl = $('olCopyLbl');
  const done = ok => { chip.classList.toggle('done', ok); lbl.textContent = ok ? 'COPIED ✓' : 'COPY FAILED'; AU.haptic && AU.haptic(0); setTimeout(() => { chip.classList.remove('done'); lbl.textContent = 'TAP TO COPY'; }, 1600); };
  if (!/^[A-Z0-9]{4,6}$/.test(code)) return; try { navigator.clipboard.writeText(code).then(() => done(true), () => done(false)); } catch (e) { done(false); } });
function show(id) { ['home', 'decks', 'online', 'settings', 'about', 'result'].forEach(s => $(s).classList.toggle('hidden', s !== id)); if (id === 'home') AU.music('menu_loop'); else if (id === 'none') AU.music('battle_loop'); syncAudioUi(); }
function hideAll() { show('none'); }
function closeOverlays() { }
document.addEventListener('click', ev => { const t = ev.target.closest && ev.target.closest('button,.card,input[type=checkbox]'); if (!t) return; AU.play(t.matches('.x,[data-close],#resHome') ? 'ui_back' : t.matches('.big') ? 'ui_confirm' : 'ui_tap', { vol: .5, gap: .03 }); AU.haptic(0); }, true);
function syncAudioUi() { const A2 = window.ArenaAudio; if (!A2) return; const m = A2.muted; $('btnSound').textContent = m ? '\u{1F507}' : '\u{1F50A}'; $('btnSound').classList.toggle('off', m);
  [['optSound', !m], ['optMusic', A2.musicOn], ['optHaptics', A2.hapticsOn]].forEach(([id, on]) => { const el = $(id); if (el) el.classList.toggle('on', !!on); });
  [['tSound', !m], ['tMusic', A2.musicOn], ['tHaptics', A2.hapticsOn]].forEach(([id, on]) => { const el = $(id); if (el) el.checked = !!on; }); }
$('btnSound').addEventListener('click', () => { AU.setMuted(!AU.muted); syncAudioUi(); });
$('optSound').addEventListener('click', () => { AU.setMuted(!AU.muted); syncAudioUi(); });
$('optMusic').addEventListener('click', () => { AU.setMusic(!AU.musicOn); syncAudioUi(); });
$('optHaptics').addEventListener('click', () => { AU.setHaptics(!AU.hapticsOn); syncAudioUi(); AU.haptic(1); });
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
  const g = b.dataset.go;
  if (g === 'match') { OL.leave(); newBattle(g); evSeen = 0; hideAll(); banner('Battle vs AI · level ' + S.aiLevel, 1400); }
  else if (g === 'online') { needProfile(() => OL.open()); }
  else if (g === 'settings') { syncSettings(); show('settings'); }
  else if (g === 'decks') { renderDecks(); show('decks'); }
  else if (g === 'about') show('about');
}));
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.close; if (id === 'online') { OL.cancel(); show('home'); } else if (S.b && S.inGame && !S.demo && !S.b.over && id !== 'settings' && id !== 'about') hideAll(); else show('home'); }));
$('btnMenu').addEventListener('click', () => { if (S.net && !S.b.over) { if (!confirm('Leave the online match? It counts as a loss.')) return; OL.leave(true); } show('home'); });
$('resAgain').addEventListener('click', () => { if (S.mode === 'online') { OL.rematch(); return; } newBattle(S.mode); evSeen = 0; hideAll(); });
$('resHome').addEventListener('click', () => { if (S.mode === 'online') OL.leave(); show('home'); });
function handW() { const h = document.getElementById('hand'), w = h && h.getBoundingClientRect().width; return w > 120 ? w : window.innerWidth - 72; } // 4 cards must fit the hand's real width (it varies with the Next column, insets and browser zoom)
function handScale() { const land = window.innerWidth > window.innerHeight && window.innerWidth >= 700; // ~25% smaller hand in portrait; side hand (2x2) in landscape sized by height
  const k = land ? Math.max(.55, Math.min(1.05, (window.innerHeight - 150) / 2 / 125, (window.innerHeight - 250) / 215)) /* short landscape: keep the 2x2 hand above the energy bar */ : Math.max(.5, Math.min(.8, (handW() - 3 * 4 - 4) / 4 / 76)); document.documentElement.style.setProperty('--hk', k.toFixed(3)); }
handScale(); requestAnimationFrame(handScale);
if (/Android/i.test(navigator.userAgent)) document.documentElement.classList.add('android');
// ---------- settings
function syncSettings() { document.body.classList.toggle('fxLow', S.effects === 'low'); [...$('aiSeg').children].forEach(x => x.classList.toggle('on', +x.dataset.lv === S.aiLevel)); [...$('fxSeg').children].forEach(x => x.classList.toggle('on', x.dataset.fx === (S.effects || 'high'))); syncAudioUi(); }
$('fxSeg').addEventListener('click', e => { const v = e.target.dataset.fx; if (!v) return; S.effects = v; store.set('effects', v); LIGHT = null; syncSettings(); });
$('aiSeg').addEventListener('click', e => { const v = e.target.dataset.lv; if (!v) return; S.aiLevel = +v; store.set('aiLevel', S.aiLevel); if (S.ai && !S.demo) S.ai.setLevel(S.aiLevel); syncSettings(); });
// ---------- online 1v1 (lockstep: see js/net.js)
const N = window.ArenaNet;
function drawMarks(dt) { const c = ctx; for (const m of OL.marks) { m.t += dt; const k = m.t / .45; c.save(); c.globalAlpha = Math.max(0, 1 - k); c.strokeStyle = '#3fd0e0'; c.lineWidth = 2; c.beginPath(); c.arc(sx(m.x), sy(m.y), L.ts * (.35 + k * .5), 0, 7); c.stroke(); c.restore(); } OL.marks = OL.marks.filter(m => m.t < .45); }
const OL = {
  tr: null, code: '', isHost: false, state: 'idle', rtt: 0, lastHeard: 0, marks: [], want: false, peerWants: false, lostAt: 0, pingT: 0, uiT: 0, peerDeck: null,
  link(code) { const web = /^https?:$/.test(location.protocol) && location.host !== 'appassets.androidplatform.net'; const base = web ? location.origin + location.pathname : (window.ARENA_SITE || ''); return base ? base + '#room=' + code : ''; },
  open(prefill) { this.cancel(); FR.render(); $('olMain').classList.remove('hidden'); $('olRoom').classList.add('hidden'); $('olErr').textContent = ''; if (prefill) $('olCode').value = prefill; show('online'); },
  status(t) { $('olStatus').textContent = t; }, err(t) { $('olErr').textContent = t || ''; },
  host() { this.cancel(); this.peerCode = null; this.isHost = true; this.code = N.code5(); this.room(); this.connect(); },
  join(code) { code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) { this.err('Enter the 5-character room code'); return; } this.cancel(); this.peerCode = null; this.isHost = false; this.code = code; this.room(); this.connect(); },
  room() { this.err(''); $('olMain').classList.add('hidden'); $('olRoom').classList.remove('hidden'); $('olShowCode').textContent = this.code; $('olShare').classList.toggle('hidden', !this.isHost); this.status(this.isHost ? 'Opening room…' : 'Joining room…'); },
  connect() { const t = this.tr = N.makeTransport(this.code, this.isHost); this.state = 'lobby'; this.lastHeard = 0; this.lostAt = 0; $('olRetry').classList.add('hidden');
    clearTimeout(this.cto); if (!this.isHost) this.cto = setTimeout(() => { if (this.tr === t && this.state === 'lobby' && !this.lastHeard) { this.status("Can't reach the room. Check the code, or the network may block direct links (common on mobile data). Try Wi-Fi, then Retry."); $('olRetry').classList.remove('hidden'); } }, 15000);
    t.onready = () => { if (this.tr === t && this.state === 'lobby') this.status('Waiting for an opponent. Send them the code or link.'); };
    t.onopen = () => this.chanOpen(t);
    t.onmsg = m => { if (this.tr === t) this.onmsg(m); };
    t.onlost = () => this.chanLost(t);
    t.onerror = e => { if (this.tr !== t) return; if (/Retry/.test(e) && !this.isHost) { this.status(e); $('olRetry').classList.remove('hidden'); clearTimeout(this.cto); return; } if (this.state === 'lobby') { this.cancel(); $('olMain').classList.remove('hidden'); $('olRoom').classList.add('hidden'); this.err(e); } else banner(e, 2000); };
    t.start(); },
  chanOpen(t) { if (this.tr !== t) return; this.lastHeard = performance.now(); if (this.lostAt) { this.lostAt = 0; this.netUi(); }
    if (!this.isHost && S.net && !S.b.over) S.net.expectSync(); if (!this.isHost) this.send({ k: 'hello', v: N.PROTO, name: (FR.me && FR.me.name) || '', deck: S.decks[0], resume: !!(S.net && !S.b.over), T: S.net ? S.net.T : 0 }); else if (this.state === 'lobby') this.status('Opponent found. Starting…'); },
  chanLost(t) { if (this.tr !== t) return; if (this.state === 'ready') { clearInterval(this.preI); $('olPre').classList.add('hidden'); $('olRoom').classList.remove('isPre'); this.state = 'lobby'; } if (this.state === 'lobby') this.status(this.isHost ? 'Opponent left. Waiting for an opponent…' : 'Connection lost. Retrying…'); else if (!this.lostAt && this.state === 'match') { this.lostAt = performance.now(); this.netUi(); } },
  // friend match: the match rides on the friends hub link to that friend
  friendMatch(code, host, deck) { this.cancel(); if (this.tr) this.leave(); this.isHost = host; this.code = 'friend'; this.peerCode = code; this.tr = new N.HubChannel(FR.hub, code); this.state = 'lobby'; this.lastHeard = performance.now(); this.lostAt = 0;
    if (host) { this.peerDeck = validDecks([deck, D.DEFAULT_DECKS.colossus])[0]; this.rtt = 0; this.probe(() => this.begin()); } },
  probe(then) { const t = this.tr; let n = 0; const go = () => { if (this.tr !== t || this.state !== 'lobby') return; if (n++ < 4) { this.send({ k: 'ping', ts: performance.now() }); setTimeout(go, 280); } else then(); }; go(); }, // a few pings first, so the input delay fits this link
  send(m) { if (this.tr) this.tr.send(m); },
  onmsg(m) { this.lastHeard = performance.now(); if (this.lostAt) { this.lostAt = 0; this.netUi(); }
    if (m.k === 'ping') { this.send({ k: 'pong', ts: m.ts }); return; }
    if (m.k === 'pong') { this.rtt = this.rtt ? this.rtt * .7 + (performance.now() - m.ts) * .3 : performance.now() - m.ts; return; }
    if (m.k === 'hello' && this.isHost) { if (m.v !== N.PROTO) { this.send({ k: 'bye', why: 'version' }); return; }
      if (m.resume && S.net && !S.b.over && this.state === 'match') { S.net.sendSync('reconnect'); return; }
      if (this.state === 'match' && S.net && !S.b.over) return;
      if (this.state === 'ready') { this.sendPre(); return; } // R3-2: a replayed hello re-announces, it never resets the ready countdown
      this.peerDeck = validDecks([m.deck, D.DEFAULT_DECKS.colossus])[0]; this.peerName = String(m.name || '').slice(0, 16); this.sendPre(); this.pre(this.peerDeck); return; }
    if (m.k === 'pre') { this.peerName = String(m.name || '').slice(0, 16); if (this.state === 'ready') $('preOpp').textContent = this.peerName || 'Opponent'; if (!this.isHost && this.state === 'lobby') { this.sendPre(); this.hostDeck = validDecks([String(m.d1 || '').split(',').concat(String(m.d2 || '').split(',')).filter(Boolean), D.DEFAULT_DECKS.colossus])[0]; this.pre(this.hostDeck); } return; }
    if (m.k === 'rdy') { this.peerReady = true; this.preUi(); if (this.isHost && this.meReady && this.state === 'ready') this.begin(); return; }
    if (m.k === 'start' && !this.isHost) { // R3-1: a start must match the ready check and can't restart a running match
      if (S.net && S.b && !S.b.over && this.state === 'match') return;
      { const dk = validDecks(m.decks), same = (a, b) => !!a && !!b && a.length === b.length && a.every((c, i) => c === b[i]);
        if (!same(dk[1], validDecks([S.decks[0], D.DEFAULT_DECKS.colossus])[0])) { console.warn('start: wrong guest deck'); return; }
        if (this.hostDeck && !same(dk[0], this.hostDeck)) { console.warn('start: host deck differs from the ready check'); return; } }
      this.hostDeck = null; this.start(m.seed, validDecks(m.decks), 1, Number.isInteger(m.delay) ? m.delay : ((m.seed & 15) >= N.DELAY ? m.seed & 15 : undefined)); return; }
    if (m.k === 'rematch') { this.peerWants = true; if (this.isHost && this.want) this.begin(); else if (!this.want) { $('resAgain').textContent = 'Accept rematch'; banner('Opponent wants a rematch', 1800); } return; }
    if (m.k === 'bye') { this.peerLeft(); return; }
    if (S.net) { S.net.onMessage(m); if (m.k === 'sync') { evSeen = S.b.events.length; S.handKey = ''; } }
  },
  // ready check: both players see the opponent's deck and tap Ready (auto-ready after 10 s); the host starts once both are ready
  sendPre() { const d = S.decks[0]; this.send({ k: 'pre', name: (FR.me && FR.me.name) || '', d1: d.slice(0, 4).join(','), d2: d.slice(4).join(',') }); },
  pre(deck) { this.state = 'ready'; this.meReady = false; this.peerReady = false; clearTimeout(this.cto); const box = $('olPre'); box.classList.remove('hidden'); $('olRoom').classList.add('isPre'); $('olRetry').classList.add('hidden'); this.status('');
    $('preMe').textContent = (FR.me && FR.me.name) || 'You'; $('preOpp').textContent = this.peerName || 'Opponent'; const dk = $('preDeck'); dk.innerHTML = ''; for (const id of deck || []) { const c = D.CARD[id]; if (c) dk.appendChild(cardEl(c, 'mini')); } this.preSeen = dk.children.length;
    this.preEnd = performance.now() + (/[?&]fastready=1/.test(location.search) && window.ARENA_DEV ? 1500 : 10000); clearInterval(this.preI); this.preI = setInterval(() => this.preUi(), 250); this.preUi(); try { AU.sfx && AU.sfx('ready'); } catch (e) { } },
  ready() { if (this.state !== 'ready' || this.meReady) return; this.meReady = true; this.send({ k: 'rdy' }); this.preUi(); if (this.isHost && this.peerReady) this.begin(); },
  preUi() { if (this.state !== 'ready') { clearInterval(this.preI); $('olPre').classList.add('hidden'); $('olRoom').classList.remove('isPre'); return; } const nw = performance.now(); if (nw - (this.pingT || 0) > 500) { this.pingT = nw; this.send({ k: 'ping', ts: nw }); } const left = Math.max(0, Math.ceil((this.preEnd - performance.now()) / 1000));
    if (!left && !this.meReady) this.ready(); const b = $('olReady'); b.textContent = this.meReady ? (this.peerReady ? 'Starting…' : 'Waiting for opponent…') : `Ready (${left})`; b.disabled = this.meReady; b.classList.toggle('on', this.meReady);
    $('preT').textContent = this.peerReady ? 'Opponent is ready' : 'Opponent is choosing…'; },
  begin() { let seed = ((Math.random() * 0x7fffffff) | 0) || 1; const decks = [S.decks[0].slice(), this.peerDeck || D.DEFAULT_DECKS.colossus.slice()];
    const delay = N.pickDelay(this.rtt); seed = ((seed & ~15) | delay) || 16 + delay; this.send({ k: 'start', seed, decks, delay }); this.start(seed, decks, 0, delay); },
  start(seed, decks, me, delay) { clearInterval(this.preI); $('olPre').classList.add('hidden'); $('olRoom').classList.remove('isPre'); this.state = 'match'; this.want = false; this.peerWants = false; newBattle('online', { seed, decks, me }); evSeen = 0;
    S.net = new N.Lockstep({ battle: S.b, me, isHost: this.isHost, delay, send: m => this.send(m) }); hideAll(); banner(this.peerCode ? 'Friend match vs ' + FR.nameOf(this.peerCode) : 'Online 1v1 · room ' + this.code, 1600); this.netUi(); },
  rematch() { if (this.state === 'done') { show('home'); return; } this.want = true; this.send({ k: 'rematch' }); $('resAgain').textContent = 'Waiting for opponent…'; if (this.isHost && this.peerWants) this.begin(); },
  peerLeft() { if (S.net && !S.b.over) { S.b.over = true; S.b.winner = S.me; S.b.endT = S.b.t; S.b.events.push({ t: S.b.t, type: 'end', winner: S.me }); banner('Opponent left the match', 2000); }
    this.state = 'done'; $('resAgain').textContent = 'Opponent left'; this.netUi(); },
  leave() { if (this.tr) { this.send({ k: 'bye' }); const t = this.tr; setTimeout(() => t.close(), 250); } this.tr = null; this.peerCode = null; this.state = 'idle'; S.net = null; this.lostAt = 0;
    if (S.mode === 'online') { S.me = 0; document.body.classList.remove('online'); } this.netUi(); },
  cancel() { if (this.state === 'ready') { clearInterval(this.preI); $('olPre').classList.add('hidden'); $('olRoom').classList.remove('isPre'); this.state = 'lobby'; } if (this.state === 'lobby') { if (this.tr) this.tr.close(); this.tr = null; this.state = 'idle'; this.peerCode = null; } },
  pump(dt) { const Ls = S.net, now = performance.now();
    if (this.tr && now - this.pingT > 1000) { this.pingT = now; this.send({ k: 'ping', ts: now }); }
    if (this.tr && this.lastHeard && now - this.lastHeard > 5000 && !this.lostAt && !S.b.over) { this.lostAt = now; this.netUi(); if (this.tr.reconnectNow) this.tr.reconnectNow(); }
    if (this.lostAt && now - this.lostAt > 60000 && !S.b.over) this.peerLeft();
    if (now - this.uiT > 500) { this.uiT = now; this.netUi(); }
    if (S.b.over) return;
    const fast = (window.ARENA_DEV && S.netSpeed) || 1; S.acc += dt * fast; if (Ls.behind() > 1) S.acc += E.DT; let n = 0;
    while (S.acc >= E.DT && n < 8 * fast) { if (!Ls.canStep()) { Ls.waiting++; S.acc = Math.min(S.acc, E.DT * 2); break; } Ls.step(); S.acc -= E.DT; n++; }
    if (S.acc > .5 * fast) S.acc = .5 * fast; },
  netUi() { const el = $('netInfo'), on = S.mode === 'online' && !!S.net; el.classList.toggle('hidden', !on); if (!on) { $('netOverlay').classList.add('hidden'); return; }
    const lost = !!this.lostAt, r = Math.round(this.rtt); const bars = lost ? 0 : !r ? 2 : r < 90 ? 4 : r < 160 ? 3 : r < 260 ? 2 : 1; el.innerHTML = `<i class="bars b${bars}"><b></b><b></b><b></b><b></b></i>${lost ? 'offline' : r ? r + ' ms' : '· · ·'}`; el.title = 'Connection quality'; el.className = 'net ' + (lost ? 'bad' : r > 180 ? 'mid' : 'good');
    const Ls = S.net, stall = !lost && !S.b.over && Ls && ((Ls.stuckAt && Date.now() - Ls.stuckAt > 10000) || Ls.stallMs > 8000), broken = !S.b.over && Ls && Ls.broken; // N2: peer answers pings but sends no frames
    if (stall !== this.stallShown || broken !== this.brokenShown) { this.stallShown = stall; this.brokenShown = broken; const box = $('netOverlay');
      box.querySelector('b').textContent = broken ? 'Match out of sync' : stall ? 'Opponent not responding' : 'Connection lost';
      box.querySelector('span').textContent = broken ? 'The two games drifted apart and could not be repaired. Leave and start a rematch.' : stall ? 'They are connected but not playing. Wait, claim the win, or leave.' : 'Reconnecting to your opponent… the match resumes where it stopped.';
      $('netClaim').classList.toggle('hidden', !stall); }
    if (lost && !stall && !broken) { const left = Math.max(0, 60 - Math.floor((performance.now() - this.lostAt) / 1000)); $('netOverlay').querySelector('span').innerHTML = `Reconnecting to your opponent… the match resumes where it stopped.<em class="cd">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</em>`; }
    $('netOverlay').classList.toggle('hidden', !(lost || stall || broken) || S.b.over); },
};
$('olCreate').addEventListener('click', () => OL.host());
$('olRetry').addEventListener('click', () => { const c = OL.code; if (c && c.length === 5) OL.join(c); });
// iOS/Android tab backgrounding: rAF stops while hidden; on return, nudge the link and ask the peer to resend frames so lockstep catches up at once
document.addEventListener('visibilitychange', () => { if (document.hidden || !S.net || !OL.tr || S.b.over) return; last = performance.now();
  try { S.net.send({ k: 'rs', t: S.net.T }); } catch (e) { } if (OL.lastHeard && performance.now() - OL.lastHeard > 3000 && OL.tr.reconnectNow) OL.tr.reconnectNow(); });
$('olJoinBtn').addEventListener('click', () => OL.join($('olCode').value));
$('olCode').addEventListener('keydown', e => { if (e.key === 'Enter') OL.join($('olCode').value); });
$('olCode').addEventListener('input', e => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); if (v !== e.target.value) e.target.value = v; OL.err(''); });
$('olCancel').addEventListener('click', () => OL.open());
$('olReady').addEventListener('click', () => OL.ready());
$('olShare').addEventListener('click', async () => { const url = OL.link(OL.code), text = `Join my Arena 1v1 · room code ${OL.code}`;
  try { if (navigator.share) { await navigator.share(url ? { title: 'Arena 1v1', text, url } : { title: 'Arena 1v1', text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url ? text + '\n' + url : text); banner('Invite copied', 1200); } catch (e) { banner('Code: ' + OL.code, 2000); } });
$('netLeave').addEventListener('click', () => { OL.leave(); show('home'); });
$('netClaim').addEventListener('click', () => { OL.peerLeft(); OL.send({ k: 'bye' }); });

// ---------- profile + friends (no accounts: a call sign and a random friend code, stored on this device only)
const PROFILE_RE = /^[\p{L}\p{N} _.\-]{2,16}$/u;
const FR = {
  me: store.get('profile', null), list: store.get('friends', []), blocked: store.get('blocked', []), reqs: [], hub: null, inv: null, out: null,
  save() { store.set('friends', this.list.map(f => ({ code: f.code, name: f.name, ok: !!f.ok }))); },
  nameOf(code) { const f = this.list.find(f => f.code === code) || this.reqs.find(f => f.code === code); return f && f.name ? f.name : code; },
  start() { if (!this.me || this.hub) return; this.hub = N.makeHub(); const h = this.hub;
    h.onstate = st => this.render(); h.onpresence = (code, on) => this.presence(code, on); h.onmsg = (code, m) => this.msg(code, m);
    h.start(this.me.code); h.watch(this.list.map(f => f.code)); this.render(); },
  presence(code, on) { const f = this.list.find(f => f.code === code); if (f && on && !f.on && f.ok) toast(`<i class="dot on"></i>${esc(f.name)} is online`); if (f) f.on = on;
    if (on && f) this.hub.send(code, f.ok ? { k: 'hi', name: this.me.name } : { k: 'fr-req', name: this.me.name });
    if (code === OL.peerCode && OL.tr) { if (on) OL.chanOpen(OL.tr); else OL.chanLost(OL.tr); }
    if (!on && this.out && this.out.code === code) { this.out = null; banner(this.nameOf(code) + ' went offline', 1500); }
    this.render(); },
  msg(code, m) { const f = this.list.find(f => f.code === code), nm = typeof m.name === 'string' && PROFILE_RE.test(m.name) ? m.name : null;
    if (code === OL.peerCode && OL.tr && !/^(fr-|inv|hi$)/.test(m.k)) { OL.onmsg(m); return; }
    if (m.k === 'hi') { if (f && nm) { f.name = nm; f.on = true; if (!f.ok) { f.ok = true; } this.save(); this.render(); } else if (!f) this.hub.send(code, { k: 'fr-gone' }); return; }
    if (m.k === 'fr-req') { if (f) { f.ok = true; if (nm) f.name = nm; f.on = true; this.save(); this.hub.send(code, { k: 'fr-ok', name: this.me.name }); }
      else if (!this.blocked.includes(code) && !this.reqs.find(r => r.code === code) && this.reqs.length < 20) { this.reqs.push({ code, name: nm || code }); banner((nm || code) + ' wants to add you', 2000); }
      this.render(); return; }
    if (m.k === 'fr-ok') { if (f) { f.ok = true; f.on = true; if (nm) f.name = nm; this.save(); this.render(); banner('You and ' + f.name + ' are now friends', 1600); sfx('ui_friend_added', { vol: .7 }); } return; }
    if (m.k === 'fr-gone') { if (f && f.ok) { f.ok = false; this.save(); this.render(); } return; }
    if (m.k === 'inv') { if (!f || !f.ok) return; if ((S.net && !S.b.over) || this.inv) { this.hub.send(code, { k: 'inv-no', id: m.id, why: 'busy' }); return; }
      this.inv = { code, id: m.id, at: performance.now() }; $('invText').textContent = `${f.name} (${code}) invites you to a 1v1`; toast(`⚔ ${esc(f.name)} invites you to a 1v1`, 'inv'); $('invite').classList.remove('hidden'); sfx('ui_invite_received', { vol: .7 }); AU.haptic(1);
      clearTimeout(this.invT); this.invT = setTimeout(() => this.answer(false, 'timeout'), 30000); return; }
    if (m.k === 'inv-cancel') { if (this.inv && this.inv.code === code) { this.inv = null; $('invite').classList.add('hidden'); } return; }
    if (m.k === 'inv-ok') { if (this.out && this.out.code === code && this.out.id === m.id) { this.out = null; this.render(); OL.friendMatch(code, true, m.deck); } return; }
    if (m.k === 'inv-no') { if (this.out && this.out.code === code && this.out.id === m.id) { this.out = null; this.render(); banner(this.nameOf(code) + (m.why === 'busy' ? ' is busy right now' : ' declined'), 1800); } return; }
  },
  add(code) { code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); const e = $('frErr');
    if (!N.FRIEND_RE.test(code)) { e.textContent = 'Friend codes are 6 letters/numbers'; return false; }
    if (code === this.me.code) { e.textContent = "That's your own code"; return false; }
    if (this.list.find(f => f.code === code)) { e.textContent = 'Already in your list'; return false; }
    if (this.list.length >= 100) { e.textContent = 'Friend list is full'; return false; }
    if (this.blocked.includes(code)) { this.blocked = this.blocked.filter(c => c !== code); store.set('blocked', this.blocked); }
    const r = this.reqs.find(r => r.code === code); this.reqs = this.reqs.filter(r => r.code !== code);
    this.list.push({ code, name: r ? r.name : code, ok: false }); this.save(); this.hub && this.hub.watch(this.list.map(f => f.code));
    const t = performance.now(); this.reqT = (this.reqT || []).filter(x => t - x < 60000); if (this.reqT.length >= 6 && !r) { this.list.pop(); this.save(); e.textContent = 'Too many requests, wait a minute'; return false; } this.reqT.push(t);
    if (this.hub) this.hub.send(code, { k: r ? 'fr-ok' : 'fr-req', name: this.me.name }); if (r) { this.list[this.list.length - 1].ok = true; this.save(); }
    e.textContent = r ? '' : 'Request sent. It reaches them when they are online.'; this.render(); return true; },
  remove(code) { this.list = this.list.filter(f => f.code !== code); this.save(); this.hub && this.hub.watch(this.list.map(f => f.code)); this.render(); },
  invite(code) { if (!this.hub || !this.hub.online(code)) { banner('Friend is offline', 1200); return; } const id = N.code5(); this.out = { code, id };
    this.hub.send(code, { k: 'inv', id }); this.render(); clearTimeout(this.outT); this.outT = setTimeout(() => { if (this.out && this.out.id === id) { this.hub.send(code, { k: 'inv-cancel', id }); this.out = null; this.render(); banner('No answer', 1400); } }, 30000); },
  cancelInvite() { if (this.out) { this.hub.send(this.out.code, { k: 'inv-cancel', id: this.out.id }); this.out = null; this.render(); } },
  answer(yes, why) { const v = this.inv; if (!v) return; this.inv = null; clearTimeout(this.invT); $('invite').classList.add('hidden');
    if (yes && this.hub.online(v.code)) { if (S.mode === 'online') OL.leave(); this.hub.send(v.code, { k: 'inv-ok', id: v.id, deck: S.decks[0] }); OL.friendMatch(v.code, false); $('olStatus').textContent = 'Starting…'; }
    else this.hub.send(v.code, { k: 'inv-no', id: v.id, why: why || 'declined' }); },
  link() { const b = OL.link('X'); return b ? b.replace('#room=X', '#friend=' + this.me.code) : ''; },
  render() { const box = $('frList'); if (!box || !this.me) return; $('meName').textContent = this.me.name; $('meCode').textContent = this.me.code;
    const st = this.hub ? this.hub.state : 'off'; $('frState').textContent = st === 'on' ? '' : st === 'taken' ? 'Your friend code is signed in on another device' : st === 'replaced' ? 'Friends opened in another tab. Reload to use them here' : st === 'error' ? 'Friends service unavailable, retrying…' : 'Connecting to friends…';
    const rows = [];
    for (const r of this.reqs) rows.push(`<div class="fr req"><i class="dot on"></i><span class="nm">${esc(r.name)}<small>wants to be friends · ${r.code}</small></span><button class="frb ok" data-acc="${r.code}">Accept</button><button class="frb" data-ign="${r.code}">Ignore</button></div>`);
    const sorted = this.list.slice().sort((a, b) => (b.on && b.ok ? 1 : 0) - (a.on && a.ok ? 1 : 0) || String(a.name).localeCompare(b.name));
    for (const f of sorted) { const on = !!f.on && this.hub && this.hub.online(f.code); const inviting = this.out && this.out.code === f.code;
      rows.push(`<div class="fr${on && f.ok ? ' isOn' : ''}"><i class="dot ${on ? 'on' : ''}"></i><span class="nm">${esc(f.name)}<small>${f.ok ? (on ? 'online' : 'offline') : 'request pending'} · ${f.code}</small></span>`
        + (inviting ? `<button class="frb" data-cancel="1">Cancel</button>` : `<button class="frb ok" data-inv="${f.code}" ${on && f.ok && !this.out ? '' : 'disabled'}>Invite</button>`) + `<button class="frb x2" data-rm="${f.code}" aria-label="Remove">×</button></div>`); }
    box.innerHTML = rows.join('') || '<p class="muted">No friends yet. Share your friend code, or add theirs below.</p>';
    $('frOut').textContent = this.out ? `Inviting ${this.nameOf(this.out.code)}…` : ''; },
};
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
$('frList').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.inv) FR.invite(d.inv); else if (d.cancel) FR.cancelInvite(); else if (d.rm) { if (confirm('Remove ' + FR.nameOf(d.rm) + '?')) FR.remove(d.rm); }
  else if (d.acc) FR.add(d.acc); else if (d.ign) { FR.reqs = FR.reqs.filter(r => r.code !== d.ign); FR.blocked = [...FR.blocked.filter(c => c !== d.ign), d.ign].slice(-200); store.set('blocked', FR.blocked); FR.render(); } }); // ignore = stop hearing from that code
$('frAdd').addEventListener('click', () => { if (FR.add($('frCode').value)) $('frCode').value = ''; });
$('frCode').addEventListener('input', e => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (v !== e.target.value) e.target.value = v; $('frErr').textContent = ''; });
$('invYes').addEventListener('click', () => FR.answer(true)); $('invNo').addEventListener('click', () => FR.answer(false));
$('meShare').addEventListener('click', async () => { const url = FR.link(), text = `Add me in Arena · friend code ${FR.me.code}`;
  try { if (navigator.share) { await navigator.share(url ? { title: 'Arena', text, url } : { title: 'Arena', text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url ? text + '\n' + url : text); banner('Friend code copied', 1200); } catch (e) { banner('Your code: ' + FR.me.code, 2000); } });
function saveProfile() { const n = $('pfName').value.trim().replace(/\s+/g, ' '); if (!PROFILE_RE.test(n)) { $('pfErr').textContent = '2–16 letters, numbers, spaces, _ . -'; return; }
  FR.me = Object.assign({ code: (FR.me && FR.me.code) || N.friendCode() }, FR.me || {}, { name: n }); store.set('profile', FR.me); $('profile').classList.add('hidden'); FR.start(); FR.render();
  for (const f of FR.list) if (FR.hub && FR.hub.online(f.code)) FR.hub.send(f.code, { k: 'hi', name: n });
  if (FR.after) { const a = FR.after; FR.after = null; a(); } }
$('pfGo').addEventListener('click', saveProfile); $('pfName').addEventListener('keydown', e => { if (e.key === 'Enter') saveProfile(); });
$('meEdit').addEventListener('click', () => { $('pfName').value = FR.me ? FR.me.name : ''; $('pfErr').textContent = ''; $('profile').classList.remove('hidden'); });
function needProfile(then) { if (FR.me) { then && then(); return true; } FR.after = then; $('profile').classList.remove('hidden'); setTimeout(() => $('pfName').focus(), 50); return false; }
function friendFromHash() { const m = /friend=([A-Za-z0-9]{6})/.exec(location.hash || ''); return m ? m[1].toUpperCase() : ''; }
function handleHash() { const r = roomFromHash(), f = friendFromHash();
  if (f) needProfile(() => { OL.open(); if (f !== FR.me.code && !FR.list.find(x => x.code === f)) { $('frCode').value = f; $('frErr').textContent = 'Tap Add to send a friend request'; } try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } });
  else if (r && !S.net) needProfile(() => { OL.open(r); $('olErr').textContent = 'Tap Join to enter room ' + r; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } }); }
function roomFromHash() { const m = /room=([A-Za-z0-9]{5})/.exec(location.hash || ''); return m ? m[1].toUpperCase() : ''; }
window.addEventListener('hashchange', handleHash);
// decks
function renderDecks() { deckDragInit();
  $('deckTitle').textContent = S.deckSide ? 'AI deck' : 'Your deck';
  [...$('deckSide').children].forEach(x => x.classList.toggle('on', +x.dataset.side === S.deckSide));
  const deck = S.decks[S.deckSide];
  const cur = $('deckCur'); cur.innerHTML = '';
  deck.forEach(id => { const el = cardEl(D.CARD[id]); el.addEventListener('click', () => { if (deck.length > 1) { deck.splice(deck.indexOf(id), 1); saveDecks(); } }); cur.appendChild(el); });
  $('deckAvg').textContent = `${deck.length}/8 cards · average supply ${(deck.reduce((s, id) => s + D.CARD[id].cost, 0) / deck.length).toFixed(1)}` + (deck.length < 8 ? ' · add cards below' : '');
  const all = $('deckAll'); all.innerHTML = '';
  D.CARDS.forEach(c => { const el = cardEl(c, deck.includes(c.id) ? 'on' : ''); el.addEventListener('click', () => { info(c); if (deck.includes(c.id)) return; if (deck.length >= 8) { banner('Deck full: tap a deck card to remove', 900); return; } deck.push(c.id); saveDecks(); }); all.appendChild(el); });
  const ps = $('presetSel'); if (!ps.options.length) ps.innerHTML = Object.keys(D.DEFAULT_DECKS).map(k => `<option>${k}</option>`).join('');
}
// Decks: drag a collection card onto a deck card to swap it in, or drag deck cards to reorder (tap still adds/removes)
const DKD = { src: null }; if (window.ARENA_DEV) window.__DKD = DKD;
function deckDragInit() { const root = $('decks'); if (!root || root._dk) return; root._dk = true;
  root.addEventListener('pointerdown', ev => { const el = ev.target.closest('.card'); if (!el || !(el.parentElement.id === 'deckCur' || el.parentElement.id === 'deckAll')) return; DKD.src = { el, id: el.dataset.id, fromDeck: el.parentElement.id === 'deckCur', x: ev.clientX, y: ev.clientY, moved: false }; if (ev.pointerType === 'mouse') ev.preventDefault(); try { el.setPointerCapture(ev.pointerId); } catch (e) { } });
  root.addEventListener('dragstart', ev => { if (ev.target.closest && ev.target.closest('#deckCur,#deckAll')) ev.preventDefault(); }); // native image drag would cancel the pointer stream
  window.addEventListener('pointermove', ev => { const d = DKD.src; if (!d) return; if (!d.moved && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) return;
    if (!d.moved) { d.moved = true; const r = d.el.getBoundingClientRect(); d.g = d.el.cloneNode(true); d.g.classList.add('dkGhost'); d.g.style.width = r.width + 'px'; d.g.style.height = r.height + 'px'; document.body.appendChild(d.g); d.el.classList.add('dkSrc'); d.w = r.width; d.h = r.height; try { navigator.vibrate && navigator.vibrate(8); } catch (e) { } }
    d.g.style.transform = `translate(${ev.clientX - d.w / 2}px,${ev.clientY - d.h * .6}px) rotate(-4deg) scale(1.08)`;
    const t = document.elementFromPoint(ev.clientX, ev.clientY), tc = t && t.closest && t.closest('#deckCur .card'); document.querySelectorAll('#deckCur .card.dkOver').forEach(x => x !== tc && x.classList.remove('dkOver')); if (tc && tc !== d.el) tc.classList.add('dkOver'); }, { passive: true });
  const end = ev => { const d = DKD.src; DKD.src = null; if (!d || !d.moved) return; d.g.remove(); d.el.classList.remove('dkSrc'); document.querySelectorAll('.dkOver').forEach(x => x.classList.remove('dkOver')); DKD.justDragged = performance.now();
    const t = ev.type === 'pointerup' && document.elementFromPoint(ev.clientX, ev.clientY), tc = t && t.closest && t.closest('#deckCur .card'); const deck = S.decks[S.deckSide]; if (!tc || tc === d.el) return;
    const ti = deck.indexOf(tc.dataset.id); if (ti < 0) return;
    if (d.fromDeck) { const si = deck.indexOf(d.id); if (si < 0) return; [deck[si], deck[ti]] = [deck[ti], deck[si]]; }
    else { if (deck.includes(d.id)) { banner('Already in your deck', 800); return; } deck[ti] = d.id; banner(D.CARD[d.id].name + ' swapped in', 800); }
    try { AU.click && AU.click(); } catch (e) { } saveDecks(); };
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  root.addEventListener('click', ev => { if (DKD.justDragged && performance.now() - DKD.justDragged < 350) { ev.stopPropagation(); ev.preventDefault(); } }, true); }
function saveDecks() { store.set('decks', S.decks); renderDecks(); if (S.b) S.b.setDeck(S.deckSide, S.decks[S.deckSide]), S.handKey = ''; }
$('deckSide').addEventListener('click', e => { const v = e.target.dataset.side; if (v === undefined) return; S.deckSide = +v; renderDecks(); });
$('presetLoad').addEventListener('click', () => { S.decks[S.deckSide] = D.DEFAULT_DECKS[$('presetSel').value].slice(); saveDecks(); });
function info(c) {
  let t = `<b>${c.name}</b> · ${c.cost} supply · ${c.role}<br>`;
  if (c.unit) { const u = D.UNITS[c.unit]; t += `${c.n > 1 ? c.n + '× ' : ''}HP ${u.hp} · dmg ${u.ramp ? u.ramp.join('→') : u.dmg}${u.ctDmg ? ' (' + u.ctDmg + ' vs towers)' : ''} · hit ${u.hs}s · range ${u.rng}`
    + (u.spd ? ` · speed ${u.spd}` : '') + ` · targets ${u.tg === 'b' ? 'buildings' : u.tg === 'ag' ? 'air & ground' : 'ground'}` + (u.air ? ' · flying' : '') + (u.splash ? ` · splash ${u.splash}` : '') + (u.life ? ` · lifetime ${u.life}s` : '') + ` · deploy ${c.dt}s`; }
  else { const s = c.sp; t += Object.entries({ radius: s.r, damage: s.dmg, 'tower dmg': s.ct, 'dmg/s': s.dps, 'tower dmg/s': s.ctdps, duration: s.dur, stun: s.stun, freeze: s.freeze, waves: s.waves, strikes: s.strikes, length: s.len, width: s.w, units: s.n }).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · '); }
  $('cardInfo').innerHTML = t;
}
$('licFonts').addEventListener('click', () => { const pre = $('licText'); if (!pre.classList.contains('hidden')) { pre.classList.add('hidden'); return; } let out = ''; let n = 0; ['ChakraPetch-OFL.txt', 'BarlowCondensed-OFL.txt'].forEach((f, i) => { const x = new XMLHttpRequest(); x.open('GET', 'hud/fonts/' + f); x.onload = () => { out += (i ? '\n\n' : '') + x.responseText; if (++n === 2) { pre.textContent = out; pre.classList.remove('hidden'); } }; x.onerror = () => { if (++n === 2) { pre.textContent = out || 'Licence files are in hud/fonts/.'; pre.classList.remove('hidden'); } }; x.send(); }); });
// ---------- boot
window.addEventListener('resize', () => { resize(); handScale(); });
window.addEventListener('pointercancel', () => { if (S.drag) { dragCard(null); S.drag = null; S.sel = -1; S.handKey = ''; } S.pointer = null; }); // B2 (So): a cancelled touch (edge swipe, notification pull) drops the drag; the next tap won't place the card
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { resize(); handScale(); });
{ const sp = $('splash'), fill = $('splashFill'), off = () => { if (sp && !sp.classList.contains('out')) { sp.classList.add('out'); setTimeout(() => sp.remove(), 450); } }; // loading splash: art progress, never blocks more than 6 s
  ART.onProgress = (d, t) => { if (fill) fill.style.width = Math.round(100 * d / Math.max(1, t)) + '%'; }; setTimeout(off, 6000);
  ART.probe(() => { S.handKey = ''; if (fill) fill.style.width = '100%'; setTimeout(off, 150); }); }
newBattle('match'); S.b.opts.noClock = true; S.b.opts.noEnd = true; S.aiOn = true; S.ai.setLevel(2); S.demo = new A.AI(S.b, 0, 2); // AI-vs-AI skirmish behind the home screen
document.body.classList.toggle('fxLow', S.effects === 'low'); resize(); requestAnimationFrame(frame);
if (document.fonts && document.fonts.load) ['700 16px "Chakra Petch"', '700 16px "Barlow Condensed"', '600 16px "Barlow Condensed"'].forEach(f => document.fonts.load(f).catch(() => { }));
show('home');
S.inGame = true;
if (FR.me) FR.start(); if (/(room|friend)=/.test(location.hash)) handleHash(); else if (!FR.me) needProfile();
// native bridge (always) + test hooks (dev builds only: release sets ARENA_DEV = false in js/env.js)
const bridge = { back() { const open = ['decks', 'online', 'settings', 'about', 'result'].find(id => !$(id).classList.contains('hidden'));
    if (open === 'online') { OL.cancel(); show('home'); return 'ok'; }
    if (open) { show('home'); return 'ok'; } if ($('home').classList.contains('hidden')) { if (S.net && !S.b.over) return 'ok'; show('home'); return 'ok'; } return 'exit'; },
  onPause() { if (S.mode === 'match' && $('home').classList.contains('hidden') && !S.b.over) { S.speed = 0; S.autoPaused = true; } AU.suspend(); return 'ok'; },
  onResume() { if (S.autoPaused) { S.autoPaused = false; S.speed = 1; S.acc = 0; } AU.resume(); return 'ok'; } };
if (window.ARENA_DEV) { Object.assign(bridge, { advance(sec) { S.fxFrozen = true; let acc = S.advAcc || 0; for (let i = 0; i < Math.round(sec * 60); i++) { acc += 1 / 60; while (acc >= E.DT - 1e-9) { if (S.net) { if (S.net.canStep() && !S.b.over) S.net.step(); } else tick(); acc -= E.DT; } RA = S.classicMotion ? 1 : Math.max(0, Math.min(1, acc / E.DT)); withView(() => vfxUpdate(1 / 60)); } S.advAcc = acc; withView(() => { drawLerp(() => { draw(); drawMuzzleDebug(); }); renderHand(); hud(); checkEvents(); }); }, show, live() { S.fxFrozen = false; }, S, newBattle, tick, hideAll, renderDecks, VFX, OL, FR, withView, RS, sxy: (x, y) => [sx(x), sy(y)] }); window.ArenaUI = S; }
bridge.toast = toast; window.__arena = bridge;

})();
