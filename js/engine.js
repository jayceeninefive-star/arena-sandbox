// Arena Sandbox battle engine. Pure logic, no DOM. Runs in browser and Node (for tests).
// Coordinates: x 0..18 (left->right), y 0..32. Side 0 (you) owns y<15, side 1 owns y>17. River y 15..17.
(function (root) {
const D = (typeof module !== 'undefined') ? require('./cards.js') : root.ArenaData;
const REFILL = 1.0; // hand refill delay (s): a card that just came into the hand can't be played for a moment, so cheap cycle cards can't be chained instantly
const W = 18, H = 32, RIVER0 = 15, RIVER1 = 17;
const BACK_ROW = [6, 12]; // back row: only x 6..12 (behind the command bunker) is placeable (tile guide: rakda3.net)
const BRIDGES = [3.5, 14.5], BRIDGE_HALF = 1.5;
const DT = 1 / 30;
const ENERGY_PER = 2.8, ENERGY_MAX = 10, ENERGY_START = 5;
const REG_TIME = 180, OT_TIME = 120;
const KEEP_WAKE = 3.3, KEEP_FIRST = 0.7, LOG_AIR_SPEED = 360; // audit: keep wake-up, Timber Roll airborne speed (tiles/min)
const TILE_PER_MIN = 1 / 60; // speed units -> tiles per second

// Deterministic math (v1.4 online play): only + - * / and sqrt, which IEEE 754 makes bit-identical on every JS engine
// (V8, JavaScriptCore on iOS, Android WebView). Math.sin/cos/atan2/hypot may differ in the last bit between engines.
const PI = Math.PI, TAU = 2 * Math.PI, HALF_PI = Math.PI / 2;
function dsinCore(x) { const x2 = x * x; return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800 + x2 * (-1 / 1307674368000)))))))); }
function dsin(x) { x = x - TAU * Math.round(x / TAU); if (x > HALF_PI) x = PI - x; else if (x < -HALF_PI) x = -PI - x; return dsinCore(x); }
function dcos(x) { return dsin(x + HALF_PI); }
function datanCore(x) { // |x| <= tan(pi/12)
  const x2 = x * x; return x * (1 + x2 * (-1 / 3 + x2 * (1 / 5 + x2 * (-1 / 7 + x2 * (1 / 9 + x2 * (-1 / 11 + x2 * (1 / 13 + x2 * (-1 / 15)))))))); }
const SQ3 = 1.7320508075688772, T15 = 0.2679491924311227;
function datan(x) { let neg = false, inv = false, add = 0; if (x < 0) { neg = true; x = -x; } if (x > 1) { inv = true; x = 1 / x; }
  if (x > T15) { x = (x * SQ3 - 1) / (x + SQ3); add = PI / 6; } let r = add + datanCore(x); if (inv) r = HALF_PI - r; return neg ? -r : r; }
function datan2(y, x) { if (x > 0) return datan(y / x); if (x < 0) return y >= 0 ? datan(y / x) + PI : datan(y / x) - PI; return y > 0 ? HALF_PI : y < 0 ? -HALF_PI : 0; }
function dhypot(a, b) { return Math.sqrt(a * a + b * b); }
const DM = { sin: dsin, cos: dcos, atan2: datan2, hypot: dhypot };

function dist(a, b) { return DM.hypot(a.x - b.x, a.y - b.y); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function mirrorY(y) { return H - y; }


// Snapshot codec: the battle is an object graph (targets, sources and card/unit stat references). Static data from
// cards.js is referenced by path; everything else is serialised once by index, so shared references survive.
let STATIC = null;
function staticMap() { if (STATIC) return STATIC; const toPath = new Map(), fromPath = new Map(); const walk = (o, p) => { if (!o || typeof o !== 'object' || toPath.has(o)) return; toPath.set(o, p); fromPath.set(p, o); for (const k of Object.keys(o)) walk(o[k], p + '.' + k); };
  walk(D, 'D'); STATIC = { toPath, fromPath }; return STATIC; }
function snapEncode(root) {
  const { toPath } = staticMap(), idx = new Map(), nodes = [];
  const enc = v => {
    if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { $n: Object.is(v, -0) ? '-0' : String(v) };
    if (v === null || typeof v !== 'object') return v === undefined ? { $u: 1 } : v;
    if (toPath.has(v)) return { $s: toPath.get(v) };
    if (idx.has(v)) return { $r: idx.get(v) };
    const i = nodes.length; idx.set(v, i); nodes.push(null);
    if (v instanceof Set) nodes[i] = { $set: [...v].map(enc) };
    else if (v instanceof Map) nodes[i] = { $map: [...v].map(([a, b]) => [enc(a), enc(b)]) };
    else if (Array.isArray(v)) nodes[i] = { $arr: v.map(enc) };
    else { const o = {}; for (const k of Object.keys(v)) o[k] = enc(v[k]); nodes[i] = { $obj: o }; }
    return { $r: i };
  };
  const top = {}; for (const k of Object.keys(root)) top[k] = enc(root[k]);
  return JSON.stringify({ v: 1, top, nodes });
}
function snapDecode(str) {
  const { fromPath } = staticMap(), d = typeof str === 'string' ? JSON.parse(str) : str, out = new Array(d.nodes.length);
  for (let i = 0; i < d.nodes.length; i++) { const n = d.nodes[i]; out[i] = n.$set ? new Set() : n.$map ? new Map() : n.$arr ? [] : {}; }
  const dec = v => { if (v === null || typeof v !== 'object') return v; if (v.$n !== undefined) return v.$n === '-0' ? -0 : Number(v.$n); if (v.$u) return undefined; if (v.$s) return fromPath.get(v.$s); return out[v.$r]; };
  d.nodes.forEach((n, i) => { const t = out[i]; if (n.$set) n.$set.forEach(x => t.add(dec(x))); else if (n.$map) n.$map.forEach(([a, b]) => t.set(dec(a), dec(b))); else if (n.$arr) n.$arr.forEach(x => t.push(dec(x))); else for (const k of Object.keys(n.$obj)) t[k] = dec(n.$obj[k]); });
  const top = {}; for (const k of Object.keys(d.top)) top[k] = dec(d.top[k]); return top;
}
class Battle {
  constructor(opts = {}) {
    this.opts = Object.assign({ decks: [D.DEFAULT_DECKS.tusker, D.DEFAULT_DECKS.colossus], seed: 1, tripleOT: true }, opts);
    if (!Array.isArray(this.opts.decks)) this.opts.decks = [D.DEFAULT_DECKS.tusker, D.DEFAULT_DECKS.colossus];
    this.reset();
  }
  rng() { // mulberry32
    let t = (this._seed += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  reset() {
    this._seed = this.opts.seed >>> 0;
    this.t = 0; this.clock = 0; this.ents = []; this.projs = []; this.effects = []; this.fx = []; this.nextId = 1;
    this.over = false; this.winner = -1; this.overtime = false; this.events = [];
    this.players = [0, 1].map(s => this.makePlayer(s, this.opts.decks[s]));
    this.towers = [[], []];
    for (const s of [0, 1]) {
      const fy = y => s === 0 ? y : mirrorY(y);
      this.towers[s].push(this.spawnUnit('keep', s, 9, fy(3.0), { towerKind: 'keep', active: false }));
      this.towers[s].push(this.spawnUnit('guard', s, 3.5, fy(6.5), { towerKind: 'guard', lane: 0 }));
      this.towers[s].push(this.spawnUnit('guard', s, 14.5, fy(6.5), { towerKind: 'guard', lane: 1 }));
    }
    for (const e of this.ents) { e.deploy = 0; }
  }
  makePlayer(side, deck) {
    deck = (deck || []).filter((id, i, a) => D.CARD[id] && a.indexOf(id) === i).slice(0, 8); if (!deck.length) deck = D.DEFAULT_DECKS.tusker.slice();
    const order = deck.slice();
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    return { side, deck, hand: order.slice(0, 4), queue: order.slice(4), energy: ENERGY_START, infinite: false, crowns: 0, spent: 0, played: 0, ready: [0, 0, 0, 0] };
  }
  setDeck(side, deck) { const p = this.players[side]; const keep = { energy: p.energy, infinite: p.infinite, crowns: p.crowns }; this.players[side] = Object.assign(this.makePlayer(side, deck), keep); }
  // ---------- time / energy
  get timeLeft() { return this.overtime ? Math.max(0, REG_TIME + OT_TIME - this.clock) : Math.max(0, REG_TIME - this.clock); }
  energyMult() {
    if (this.clock >= REG_TIME + OT_TIME - 60 && this.opts.tripleOT) return 3;
    return this.clock >= REG_TIME - 60 ? 2 : 1;
  }
  jumpTo(sec) { // sandbox: jump the clock
    this.clock = Math.max(0, sec); const tied = this.players[0].crowns === this.players[1].crowns; this.overtime = sec >= REG_TIME && tied; // past regulation with a crown lead: the next step ends the match
  }
  // ---------- entities
  spawnUnit(uid, side, x, y, extra = {}) {
    const s = D.UNITS[uid]; if (!s) throw new Error('unknown unit ' + uid);
    const e = Object.assign({ id: this.nextId++, uid, s, side, x, y, home: x < W / 2 ? 0 : 1, hp: s.hp, maxHp: s.hp, deploy: 1.0, target: null, atkTimer: 0, attacking: false,
      stun: 0, freeze: 0, slow: 0, slowT: 0, born: this.t, life: s.life || 0, spawnTimer: s.spawn ? s.spawn.start : 0, chargeDist: 0, charging: false,
      rampT: 0, tower: !!s.tower, hidden: !!s.hides, hideTimer: 0, dead: false, path: null, lastTarget: null }, extra);
    this.ents.push(e); return e;
  }
  canDeployAt(side, card, x, y) {
    if (x < 0 || x > W || y < 0 || y > H) return false;
    if (card.type === 'spell' && card.sp.kind === 'spawn' && y > RIVER0 && y < RIVER1) return false; // keg: no river drops
    if (card.type === 'spell' && card.sp.kind !== 'roll') return true;
    if (card.anywhere) return !this.blockedTile(x, y);
    const ly = side === 0 ? y : mirrorY(y);
    if (this.blockedTile(x, y)) return false;
    if (this.deadCorner(side, x, y)) return false;
    if (ly < RIVER0) return true;
    // pocket: if an enemy guard tower on that lane is down, can deploy up to the guard tower line
    if (card.type === 'spell') return false;
    const enemy = this.towers[1 - side];
    const lane = x < W / 2 ? 0 : 1;
    const g = enemy.find(t => t.towerKind === 'guard' && t.lane === lane);
    if (g && g.dead && ly >= RIVER1 && ly < RIVER1 + 6) return true;
    return false;
  }
  // the two back-row corners beside the command bunker are not placeable (only the 6 tiles behind it are)
  deadCorner(side, x, y) { const ly = side === 0 ? y : mirrorY(y); return ly < 1 && (x < BACK_ROW[0] || x >= BACK_ROW[1]); }
  blockedTile(x, y) {
    for (const t of this.towers[0].concat(this.towers[1])) {
      if (t.dead) continue; const h = t.s.foot / 2;
      if (Math.abs(x - t.x) < h && Math.abs(y - t.y) < h) return true;
    }
    if (y > RIVER0 && y < RIVER1) return true;
    return false;
  }
  // play a card from hand (index) or, with force, any card by id (sandbox placement)
  play(side, cardId, x, y, opt = {}) {
    const p = this.players[side]; const card = D.CARD[cardId]; if (!card || this.over) return { ok: false, why: 'bad' };
    const free = opt.free || p.infinite;
    if (!opt.anyCard) { const hi = p.hand.indexOf(cardId); if (hi < 0) return { ok: false, why: 'not in hand' }; if (p.ready && p.ready[hi] > this.t + 1e-9) return { ok: false, why: 'refill' }; }
    if (!opt.anySpot && !this.canDeployAt(side, card, x, y)) return { ok: false, why: 'bad spot' };
    if (!free && p.energy < card.cost) return { ok: false, why: 'energy' };
    if (!free) p.energy -= card.cost;
    p.spent += card.cost; p.played++;
    if (!opt.anyCard) { const hi = p.hand.indexOf(cardId); p.queue.push(cardId); p.hand[hi] = p.queue.shift(); if (!p.ready) p.ready = [0, 0, 0, 0]; p.ready[hi] = this.t + REFILL; } // push first: a deck of 4 or fewer cards just keeps its cards (never an empty slot)
    x = clamp(x, 0.5, W - 0.5); y = clamp(y, 0.5, H - 0.5);
    this.events.push({ t: this.t, type: 'play', side, card: cardId, x, y });
    if (card.type === 'spell') this.castSpell(side, card, x, y);
    else if (card.tunnel) {
      const k = this.towers[side][0]; const d = DM.hypot(x - k.x, y - k.y);
      this.effects.push({ kind: 'tunnel', side, card, x, y, sx: k.x, sy: k.y, t: d / card.tunnel, t0: d / card.tunnel });
    } else this.deployCard(side, card, x, y);
    return { ok: true };
  }
  deployCard(side, card, x, y, delayBase = 0) {
    const n = card.n || 1; const out = [];
    for (let i = 0; i < n; i++) {
      let ox = 0, oy = 0;
      if (n > 1) { const ring = n > 7 ? (i < 6 ? 0.9 : 1.7) : (n <= 3 ? 0.6 : 0.9); const k = n > 7 ? (i < 6 ? 6 : n - 6) : n; const a = (i % k) / k * Math.PI * 2 + (n > 7 && i >= 6 ? 0.3 : 0);
        ox = DM.cos(a) * ring; oy = DM.sin(a) * ring; if (n > 7 && i === n - 1) { ox = oy = 0; } }
      let px = clamp(x + ox, 0.5, W - 0.5), py = clamp(y + oy, 0.5, H - 0.5);
      if (n > 1) { const us = D.UNITS[card.unit]; if (us && !us.air) for (const t of this.towers[0].concat(this.towers[1])) { // B6 (So): a swarm offset never lands inside a tower footprint (it used to pop out 1.3-1.6 tiles on the first tick)
        if (t.dead) continue; const h = t.s.foot / 2 + (us.cr || .4) * 0.6 + 0.05, dx = px - t.x, dy = py - t.y;
        if (Math.abs(dx) < h && Math.abs(dy) < h) { if (h - Math.abs(dx) < h - Math.abs(dy)) px = t.x + (dx < 0 ? -h : h); else py = t.y + (dy < 0 ? -h : h); px = clamp(px, 0.5, W - 0.5); py = clamp(py, 0.5, H - 0.5); } } }
      const e = this.spawnUnit(card.unit, side, px, py);
      e.deploy = card.dt + delayBase; e.cardId = card.id; out.push(e);
    }
    // swarm stagger: units appear one after another, left-most to right-most, then front to back (from the deployer's view)
    if (card.stag && out.length > 1) { const fwd = side === 0 ? 1 : -1, lr = side === 0 ? 1 : -1;
      out.slice().sort((a, b) => (a.x - b.x) * lr || (b.y - a.y) * fwd).forEach((e, i) => { e.deploy += i * card.stag; }); }
    return out;
  }
  castSpell(side, card, x, y) {
    const sp = card.sp; const k = this.towers[side][0];
    const travel = sp.speed ? DM.hypot(x - k.x, y - k.y) / (sp.speed * TILE_PER_MIN) : 0;
    if (sp.kind === 'instant') this.effects.push({ kind: 'blast', side, card, x, y, t: 0.05 });
    else if (sp.kind === 'proj') this.effects.push({ kind: 'blast', side, card, x, y, t: travel, t0: travel, sx: k.x, sy: k.y });
    else if (sp.kind === 'waves') for (let w = 0; w < sp.waves; w++) this.effects.push({ kind: 'blast', side, card, x, y, t: travel + w * sp.gap, t0: travel, sx: k.x, sy: k.y, wave: w });
    else if (sp.kind === 'storm') this.effects.push({ kind: 'storm', side, card, x, y, t: 0.2, left: sp.strikes, hit: new Set() });
    else if (sp.kind === 'dot') this.effects.push({ kind: 'dot', side, card, x, y, t: sp.dur, tick: 0 });
    else if (sp.kind === 'roll') { const dir = side === 0 ? 1 : -1; const air = DM.hypot(x - k.x, y - k.y) / (LOG_AIR_SPEED * TILE_PER_MIN); this.effects.push({ kind: 'roll', side, card, x, y, y0: y, dir, t: sp.len / (sp.speed * TILE_PER_MIN), hit: new Set(), air, air0: air, sx: k.x, sy: k.y }); }
    else if (sp.kind === 'spawn') this.effects.push({ kind: 'keg', side, card, x, y, t: travel, t0: travel, sx: k.x, sy: k.y });
  }
  // ---------- damage
  damage(e, amt, src) {
    if (e.dead || amt <= 0) return;
    if (e.tower && e.towerKind === 'keep') this.wakeKeep(e);
    e.hp -= amt; e.lastHitT = this.t;
    if (e.hp <= 0) this.kill(e, src);
  }
  // keep activation: ~3.3 s to aim, then 0.7 s to the first shot (audit #2)
  wakeKeep(k) { if (!k.active) { k.active = true; k.wake = KEEP_WAKE; } }
  kill(e) {
    if (e.dead) return; e.dead = true; e.hp = 0;
    const s = e.s;
    if (s.deathDmg) { if (s.deathDelay) this.effects.push({ kind: 'deathbomb', side: e.side, x: e.x, y: e.y, t: s.deathDelay, dmg: s.deathDmg, r: s.deathR });
      else this.areaDamage(e.side, e.x, e.y, s.deathR, s.deathDmg, s.deathDmg, { ground: true, air: !!s.air || true, slow: s.deathSlow }); this.fx.push({ k: 'ring', x: e.x, y: e.y, r: s.deathR, t: 0.4, c: '#fff' }); }
    if (s.deathSpawn) { const n = s.deathSpawn.n; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; const u = this.spawnUnit(s.deathSpawn.u, e.side, clamp(e.x + DM.cos(a) * 0.7, 0.5, W - .5), clamp(e.y + DM.sin(a) * 0.7, 0.5, H - .5)); u.deploy = 0.4; } }
    if (e.tower) {
      const opp = this.players[1 - e.side];
      if (e.towerKind === 'keep' && !this.opts.noEnd) { opp.crowns = 3; for (const t of this.towers[e.side]) if (!t.dead) { t.dead = true; t.hp = 0; } this.finish(1 - e.side); }
      else if (e.towerKind === 'keep') { opp.crowns = 3; }
      else { opp.crowns = Math.min(3, opp.crowns + 1); this.wakeKeep(this.towers[e.side][0]); if (this.overtime) this.finish(1 - e.side); }
      this.events.push({ t: this.t, type: 'tower', side: e.side, kind: e.towerKind });
    }
  }
  finish(w) { if (this.opts.noEnd) { this.events.push({ t: this.t, type: 'end-ignored', winner: w }); return; }
    // a second result in the same tick (e.g. both command bunkers fall to one spell exchange) is a draw, never a silent overwrite
    if (this.over) { if (this.endT === this.t && w !== this.winner) { this.winner = -1; const ev = this.events.find(q => q.type === 'end' && q.t === this.t); if (ev) ev.winner = -1; } return; }
    this.over = true; this.winner = w; this.endT = this.t; this.events.push({ t: this.t, type: 'end', winner: w }); }
  areaDamage(side, x, y, r, dmg, ct, o = {}) {
    for (const e of this.ents) {
      if (e.dead || e.side === side) continue;
      if (e.s.air ? !o.air : !o.ground) continue;
      if (DM.hypot(e.x - x, e.y - y) > r + e.s.cr) continue;
      this.damage(e, e.tower ? ct : dmg);
      if (o.stun) this.applyStun(e, o.stun);
      if (o.freeze) { e.freeze = Math.max(e.freeze, o.freeze); e.lastAtk = null; e.attacking = false; }
      if (o.slow) { e.slow = o.slow.pct; e.slowT = Math.max(e.slowT, o.slow.t); }
      if (o.knock && !e.s.bldg && !e.s.noPush && e.s.mass < 18) { const a = DM.atan2(e.y - y, e.x - x); this.push(e, DM.cos(a) * o.knock, DM.sin(a) * o.knock); }
    }
  }
  applyStun(e, t) { e.stun = Math.max(e.stun, t); e.rampT = 0; e.chargeDist = 0; e.charging = false; e.atkTimer = Math.max(e.atkTimer, e.s.fhs || 0); e.lastAtk = null; e.attacking = false; }
  push(e, dx, dy) { e.x = clamp(e.x + dx, 0.5, W - 0.5); e.y = clamp(e.y + dy, 0.5, H - 0.5); }
  // ---------- targeting
  canTarget(a, b) {
    if (b.dead || b.side === a.side) return false;
    if (b.hidden && !b.tower) return false;
    if (b.underground) return false;
    const tg = a.s.tg;
    if (tg === 'b') return !!b.s.bldg;
    if (b.s.air) return tg === 'ag';
    return true;
  }
  edgeDist(a, b) { return DM.hypot(a.x - b.x, a.y - b.y) - a.s.cr - b.s.cr; }
  // range check distance: circle edge distance, except a ground troop pressed against a tower block is in reach
  // (the block is a square, so the circle test leaves troops at its face/corners just out of range)
  rangeDist(a, b) { const d = this.edgeDist(a, b); if (!b.tower || a.s.air || a.s.bldg) return d;
    const hf = b.s.foot / 2, gx = Math.max(Math.abs(a.x - b.x) - hf, 0), gy = Math.max(Math.abs(a.y - b.y) - hf, 0);
    return DM.hypot(gx, gy) - a.s.cr * 0.6 <= 0.15 ? Math.min(d, 0) : d; }
  defaultTarget(e) { // nearest enemy guard tower in lane, else keep
    const ts = this.towers[1 - e.side];
    if (e.s.tg === 'b' || true) {
      const lane = this.laneOf(e);
      const g = ts.find(t => t.towerKind === 'guard' && t.lane === lane && !t.dead);
      if (g) return g;
      const best = ts.filter(t => !t.dead).sort((a, b) => dist(a, e) - dist(b, e))[0];
      return best || null;
    }
  }
  // lanes: a troop belongs to the lane it was placed in (or is clearly standing in now); it only takes a target in the other lane
  // when that target is within its aggro range (attack range + 1 tile) or its own lane has nothing left (that lane's enemy guard is down).
  // Center band (|x - mid| < 1.5) and the keep belong to both lanes. Pure function of sim state: deterministic for lockstep.
  laneOf(e) { const m = W / 2; if (Math.abs(e.x - m) >= 1.5) return e.x < m ? 0 : 1; return e.home !== undefined ? e.home : (e.x < m ? 0 : 1); }
  tgtLane(o) { if (o.tower) return o.towerKind === 'keep' ? -1 : o.lane; const m = W / 2; return Math.abs(o.x - m) < 1.5 ? -1 : (o.x < m ? 0 : 1); }
  pickTarget(e) {
    const s = e.s; let best = null, bd = 1e9;
    const lane = s.bldg ? -1 : this.laneOf(e), laneOpen = lane >= 0 && this.towers[1 - e.side].some(t => t.towerKind === 'guard' && t.lane === lane && !t.dead);
    for (const o of this.ents) {
      if (!this.canTarget(e, o) || o.deploy > 0 && !o.tower) { if (!(o.deploy > 0 && this.canTarget(e, o))) continue; }
      const d = this.edgeDist(e, o);
      const lim = s.bldg ? s.rng : s.sight;
      if (d > lim) continue;
      if (laneOpen) { const ol = this.tgtLane(o); if (ol >= 0 && ol !== lane && d > s.rng + 1) continue; } // stay in lane
      if (s.tg !== 'b' && !s.bldg && !s.air && !s.jump && o.tower === undefined && this.crossesRiver(e, o) && d > s.rng) { /* allowed: troops chase across bridges */ }
      if (d < bd) { bd = d; best = o; }
    }
    if (!best && !s.bldg) best = this.defaultTarget(e);
    return best;
  }
  crossesRiver(a, b) { return (a.y < RIVER0) !== (b.y < RIVER0) && (a.y > RIVER1) !== (b.y > RIVER1); }
  // ---------- movement
  waypoint(e, tgt) {
    if (e.s.air || e.s.jump) return tgt;
    const below = e.y < RIVER0 + 0.01, above = e.y > RIVER1 - 0.01;
    const tBelow = tgt.y < RIVER0, tAbove = tgt.y > RIVER1;
    const onBridge = !below && !above;
    if (onBridge) { const bx = BRIDGES.reduce((a, b) => Math.abs(b - e.x) < Math.abs(a - e.x) ? b : a); return { x: bx, y: tgt.y > e.y ? RIVER1 + 0.3 : RIVER0 - 0.3, bridge: true }; }
    if ((below && tAbove) || (above && tBelow)) {
      const bx = BRIDGES.reduce((a, b) => (Math.abs(b - e.x) + Math.abs(b - tgt.x)) < (Math.abs(a - e.x) + Math.abs(a - tgt.x)) ? b : a);
      const yy = below ? RIVER0 + 0.2 : RIVER1 - 0.2;
      if (Math.abs(e.x - bx) < BRIDGE_HALF - 0.3 && Math.abs(e.y - yy) < 2.2) return { x: bx, y: below ? RIVER1 + 0.3 : RIVER0 - 0.3, bridge: true };
      return { x: bx, y: yy };
    }
    return tgt;
  }
  // ground troops path around tower blocks (towers are solid squares): if the straight line to the waypoint
  // crosses a tower that is not the target, head for the cheapest visible corner of that block instead.
  steer(e, wp, tgt) {
    if (e.s.air) return wp;
    const segHits = (x0, y0, x1, y1, cx, cy, h) => { let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
      for (const [p, q] of [[-dx, x0 - (cx - h)], [dx, (cx + h) - x0], [-dy, y0 - (cy - h)], [dy, (cy + h) - y0]]) {
        if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; } const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
      return t0 <= t1; };
    let best = null, bestD = 1e9;
    for (const T of this.ents) {
      if (T.dead || T === tgt || !T.s.bldg || T.s.air) continue;
      if (e.ghost > 0 && !T.tower && T.side === e.side) continue; // squeezing through our own buildings: head straight on
      if (!T.tower) { // round building: go past it on the tangent side (alternate side when stalled)
        const R = T.s.cr + e.s.cr - 0.15, dx = wp.x - e.x, dy = wp.y - e.y, dl = DM.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
        const px = T.x - e.x, py = T.y - e.y, along = px * ux + py * uy; if (along < -R || along > Math.min(dl, 3) + R) continue;
        const cross = ux * py - uy * px; if (Math.abs(cross) >= R - 0.02) continue;
        const dT = DM.hypot(px, py); if (dT >= bestD) continue;
        let sd = cross > 0 ? -1 : 1; if (e.alt > 0) sd = -sd;
        let q = { x: T.x - uy * sd * (R + 0.35) + ux * 0.2, y: T.y + ux * sd * (R + 0.35) + uy * 0.2 };
        if (q.x < 0.5 || q.x > W - 0.5) q = { x: T.x + uy * sd * (R + 0.35) + ux * 0.2, y: T.y - ux * sd * (R + 0.35) + uy * 0.2 };
        best = q; bestD = dT; continue; }
      const h = T.s.foot / 2 + e.s.cr * 0.6; // towers: solid squares
      const L = Math.min(1, 3 / (DM.hypot(wp.x - e.x, wp.y - e.y) || 1)); // look ~3 tiles ahead
      const lx = e.x + (wp.x - e.x) * L, ly = e.y + (wp.y - e.y) * L;
      if (!segHits(e.x, e.y, lx, ly, T.x, T.y, h - 0.02)) continue;
      const dT = DM.hypot(T.x - e.x, T.y - e.y) * (e.alt > 0 && T.tower ? 0.5 : 1); if (dT >= bestD) continue;
      const hc = h + 0.3; let pick = null; const cands = [];
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const cx = clamp(T.x + sx * hc, 0.5, W - 0.5), cy = T.y + sy * hc;
        if (DM.hypot(cx - e.x, cy - e.y) < 0.35 || segHits(e.x, e.y, cx, cy, T.x, T.y, h - 0.12)) continue;
        const c = DM.hypot(cx - e.x, cy - e.y) + DM.hypot(wp.x - cx, wp.y - cy) + (segHits(cx, cy, wp.x, wp.y, T.x, T.y, h - 0.05) ? hc * 2 : 0); cands.push([c, cx, cy, sx]); }
      cands.sort((p, q) => p[0] - q[0]); const ch = e.alt > 0 && cands.length > 1 ? (cands.find(c => c[3] !== cands[0][3]) || cands[0]) : cands[0]; if (ch) pick = { x: ch[1], y: ch[2] }; // stalled: go round the other side, consistently
      if (!pick) { // touching the face: slide along it toward the side nearer the waypoint
        const dx = e.x - T.x, dy = e.y - T.y;
        pick = Math.abs(dx) > Math.abs(dy) ? { x: e.x, y: T.y + (wp.y >= T.y ? hc : -hc) } : { x: clamp(T.x + (wp.x >= T.x ? hc : -hc), 0.5, W - 0.5), y: e.y };
        if (pick.x === e.x && Math.abs(pick.y - e.y) < 0.05 || pick.y === e.y && Math.abs(pick.x - e.x) < 0.05) pick = null; }
      if (pick) { // pressed against a face: never aim into it, slide along the face until past the corner
        const dx = e.x - T.x, dy = e.y - T.y, gx = Math.abs(dx) - h, gy = Math.abs(dy) - h;
        if (gy > -0.12 && gy < 0.3 && gx < 0.05 && Math.sign(pick.y - e.y) === -Math.sign(dy)) { const sx = Math.abs(pick.x - e.x) > 0.05 ? Math.sign(pick.x - e.x) : (wp.x >= T.x ? 1 : -1); pick = { x: clamp(T.x + sx * hc, 0.5, W - 0.5), y: e.y }; }
        else if (gx > -0.12 && gx < 0.3 && gy < 0.05 && Math.sign(pick.x - e.x) === -Math.sign(dx)) { const sy = Math.abs(pick.y - e.y) > 0.05 ? Math.sign(pick.y - e.y) : (wp.y >= T.y ? 1 : -1); pick = { x: e.x, y: T.y + sy * hc }; }
        best = pick; bestD = dT; }
    }
    return best || wp;
  }
  // close to the target but a friendly is already fighting in our way: walk to the nearest free spot around it
  slot(e, t, d) {
    if (e.s.air || d > 2.2 || !t || e.s.rng > 2) return null;
    const busy = (x, y) => this.ents.some(o => o !== e && !o.dead && o.side === e.side && !o.s.air && o.attacking && DM.hypot(o.x - x, o.y - y) < (o.s.cr + e.s.cr) * 0.8);
    const ang0 = DM.atan2(e.y - t.y, e.x - t.x);
    const at = a => { const c = DM.cos(a), sn = DM.sin(a);
      if (t.tower) { const h = t.s.foot / 2 + e.s.cr * 0.6 + 0.05, k = h / Math.max(Math.abs(c), Math.abs(sn)); return { x: t.x + c * k, y: t.y + sn * k }; }
      const r = t.s.cr + e.s.cr + Math.min(e.s.rng, 0.3); return { x: t.x + c * r, y: t.y + sn * r }; };
    const p0 = at(ang0); if (!busy(p0.x, p0.y) && !busy((p0.x + e.x) / 2, (p0.y + e.y) / 2)) return null; // straight in is free
    for (let i = 1; i <= 6; i++) for (const sg of [1, -1]) { const p = at(ang0 + sg * i * 0.32); if (p.x < 0.5 || p.x > W - 0.5 || p.y < 0.5 || p.y > H - 0.5) continue; if (!busy(p.x, p.y)) return p; }
    return null;
  }
  moveToward(e, p, step) {
    const dx = p.x - e.x, dy = p.y - e.y, d = DM.hypot(dx, dy); if (d < 1e-6) return 0;
    const m = Math.min(step, d); e.x += dx / d * m; e.y += dy / d * m; e.face = DM.atan2(dy, dx); return m;
  }
  // ---------- main tick
  step(dt = DT) {
    if (this.over) return;
    this.t += dt; if (!this.opts.noClock) this.clock += dt;
    // clock
    if (!this.opts.noClock && !this.opts.noEnd && !this.overtime && this.clock >= REG_TIME) { // B5 (So): noEnd must not early-return every tick
      const c0 = this.players[0].crowns, c1 = this.players[1].crowns;
      if (c0 !== c1) { this.finish(c0 > c1 ? 0 : 1); return; }
      this.overtime = true; this.events.push({ t: this.t, type: 'overtime' });
    }
    if (!this.opts.noClock && !this.opts.noEnd && this.overtime && this.clock >= REG_TIME + OT_TIME) { // tiebreak: lowest tower HP loses
      const low = s => Math.min(...this.towers[s].filter(t => !t.dead).map(t => t.hp));
      const l0 = low(0), l1 = low(1); this.finish(l0 === l1 ? -1 : (l0 > l1 ? 0 : 1)); return;
    }
    const em = this.energyMult();
    for (const p of this.players) { if (p.infinite) p.energy = ENERGY_MAX; else p.energy = Math.min(ENERGY_MAX, p.energy + dt * em / ENERGY_PER); }
    this.stepEffects(dt);
    for (const e of this.ents) if (!e.dead) this.stepEnt(e, dt);
    this.stepProjs(dt);
    this.separate();
    this.ents = this.ents.filter(e => !e.dead || e.tower);
    this.fx = this.fx.filter(f => (f.t -= dt) > 0);
  }
  stepEnt(e, dt) {
    const s = e.s;
    if (e.deploy > 0) { e.deploy -= dt; return; }
    if (e.tower && e.towerKind === 'keep' && !e.active) return;
    if (e.wake > 0) { e.wake -= dt; if (e.wake <= 0) { e.attacking = false; e.lastAtk = null; e.fhsOv = KEEP_FIRST; } return; }
    if (e.life) { e.hp -= e.maxHp / e.life * dt; if (e.hp <= 0) { this.kill(e); return; } }
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 0; }
    if (e.freeze > 0) { e.freeze -= dt; return; }
    if (e.stun > 0) { e.stun -= dt; return; }
    const sm = 1 - (e.slow || 0);
    if (s.spawn) { e.spawnTimer -= dt * sm; if (e.spawnTimer <= 0) { e.spawnTimer += s.spawn.every; for (let i = 0; i < s.spawn.n; i++) { const a = i / s.spawn.n * Math.PI * 2 + this.t; const dy = e.side === 0 ? 1 : -1; const u = this.spawnUnit(s.spawn.u, e.side, clamp(e.x + DM.cos(a) * 0.8, .5, W - .5), clamp(e.y + dy * 0.8 + DM.sin(a) * 0.4, .5, H - .5)); u.deploy = 0.5; if (s.bldg) u.ghost = 1.6; } } } // building spawns can walk out of their own base cluster
    if (!s.dmg) return;
    // target validity
    let t = e.target;
    if (t && (t.dead || !this.canTarget(e, t))) t = null;
    if (t && s.bldg && this.edgeDist(e, t) > s.rng) t = null;
    if (t && !e.attacking && !s.bldg) { const nt = this.pickTarget(e); if (nt && nt !== t) t = nt; }
    if (t && e.attacking && this.rangeDist(e, t) > s.rng + 0.3) { e.attacking = false; t = this.pickTarget(e); }
    if (!t) t = this.pickTarget(e);
    if (t !== e.target) { e.target = t; e.rampT = 0; if (e.attacking) e.atkTimer = Math.max(e.atkTimer, 0); }
    if (s.hides) { if (t && this.edgeDist(e, t) <= s.rng) { e.hidden = false; e.hideTimer = s.hides; } else { e.hideTimer -= dt; if (e.hideTimer <= 0) e.hidden = true; } }
    if (!t) { e.attacking = false; return; }
    const d = this.rangeDist(e, t);
    if (d <= s.rng + 0.1) { // B3 (So): same tolerance to start and keep attacking (no flicker at tower faces) // tiny entry tolerance: collision push-back can otherwise hold a unit 0.01 tiles outside range forever
      // first-hit delay only on a fresh engagement; a retarget keeps the hit-speed cooldown (audit #5)
      if (!e.attacking) { e.attacking = true; const fh = e.fhsOv != null ? e.fhsOv : (s.fhs || 0); e.atkTimer = e.lastAtk == null ? fh : Math.max(0, s.hs - (this.t - e.lastAtk)); }
      e.atkTimer -= dt * sm;
      if (e.atkTimer <= 0) { this.attack(e, t); e.atkTimer += s.hs; e.lastAtk = this.t; e.fhsOv = null; }
      e.rampT += dt;
    } else {
      e.attacking = false; e.rampT = 0;
      if (s.spd > 0) {
        let spd = s.spd * TILE_PER_MIN * sm;
        if (s.charge) { if (e.chargeDist >= s.charge.dist) { e.charging = true; spd *= 2; } }
        // stall watch: if a marching unit made <0.15 tiles of progress in 0.8 s (pocket between obstacles), try the other way round for 1 s
        if (!e.pk || e.pk.t > this.t) e.pk = { x: e.x, y: e.y, t: this.t };
        else if (this.t - e.pk.t >= 0.6) { if (DM.hypot(e.x - e.pk.x, e.y - e.pk.y) < 0.12 * Math.max(0.2, sm)) { e.alt = 1.0; e.stalls = (e.stalls || 0) + 1; if (e.stalls >= 2) { e.ghost = 1.0; e.stalls = 0; } } else e.stalls = 0; e.pk = { x: e.x, y: e.y, t: this.t }; }
        if (e.ghost > 0) e.ghost -= dt; // boxed in by our own buildings for 2.4 s: squeeze through them for a second
        if (e.alt > 0) e.alt -= dt;
        const wp = this.steer(e, this.slot(e, t, d) || this.waypoint(e, t), t);
        const moved = this.moveToward(e, wp, spd * dt);
        if (s.charge) e.chargeDist += moved;
      }
    }
  }
  attack(e, t) {
    const s = e.s; let dmg = s.dmg;
    if (s.ramp) { const st = e.rampT < s.stage ? 0 : e.rampT < s.stage * 2 ? 1 : 2; dmg = s.ramp[st]; }
    if (s.charge && e.charging) { dmg = s.charge.dmg; e.charging = false; e.chargeDist = 0; }
    if (t.tower && s.ctDmg) dmg = s.ctDmg;
    if (s.proj) { this.projs.push({ side: e.side, x: e.x, y: e.y, tgt: t, spd: s.proj * TILE_PER_MIN, dmg, splash: s.splash || 0, src: e, air: s.tg === 'ag', freeze: s.freezeOnHit, tx: t.x, ty: t.y, uid: e.uid, tower: !!e.tower, kind: e.towerKind });
      this.fx.push({ k: 'shot', id: e.id, tid: t.id, x: e.x, y: e.y, x2: t.x, y2: t.y, t: 0.12, side: e.side, uid: e.uid, tower: !!e.tower, splash: !!s.splash }); }
    else {
      if (s.splash) { const cx = s.splashSelf ? e.x : t.x, cy = s.splashSelf ? e.y : t.y; this.areaDamage(e.side, cx, cy, s.splash, dmg, dmg, { ground: true, air: s.tg === 'ag' }); this.fx.push({ k: 'ring', x: cx, y: cy, r: s.splash, t: 0.25, c: '#fff', uid: e.uid }); }
      else this.damage(t, dmg, e);
      this.fx.push({ k: 'hit', x: t.x, y: t.y, t: 0.15, side: e.side, uid: e.uid, heavy: s.mass >= 18 || dmg >= 500, tower: !!t.tower });
    }
    if (s.ramp) this.fx.push({ k: 'beam', x: e.x, y: e.y, x2: t.x, y2: t.y, t: s.hs, side: e.side });
    if (s.kamikaze) { e.dead = true; e.hp = 0; }
  }
  stepProjs(dt) {
    for (const p of this.projs) {
      if (p.tgt && !p.tgt.dead) { p.tx = p.tgt.x; p.ty = p.tgt.y; }
      const dx = p.tx - p.x, dy = p.ty - p.y, d = DM.hypot(dx, dy), m = p.spd * dt;
      if (d <= m + 0.05) {
        p.done = true;
        if (p.splash) { this.areaDamage(p.side, p.tx, p.ty, p.splash, p.dmg, p.dmg, { ground: true, air: p.air, freeze: p.freeze }); this.fx.push({ k: 'ring', x: p.tx, y: p.ty, r: p.splash, t: 0.25, c: '#ffd', uid: p.uid }); }
        else if (p.tgt && !p.tgt.dead) { this.damage(p.tgt, p.dmg, p.src); this.fx.push({ k: 'hit', x: p.tx, y: p.ty, t: 0.15, side: p.side, uid: p.uid, proj: true, heavy: p.dmg >= 500, tower: !!p.tgt.tower }); }
      } else { p.x += dx / d * m; p.y += dy / d * m; }
    }
    this.projs = this.projs.filter(p => !p.done);
  }
  stepEffects(dt) {
    for (const f of this.effects) {
      const sp = f.card && f.card.sp;
      if (f.kind === 'dot') {
        f.t -= dt; f.tick -= dt;
        for (const e of this.ents) if (!e.dead && e.side !== f.side && DM.hypot(e.x - f.x, e.y - f.y) <= sp.r + e.s.cr) { e.slow = Math.max(e.slow, sp.slow); e.slowT = Math.max(e.slowT, 0.1); }
        if (f.tick <= 0 && (f.n || 0) < sp.dur) { f.tick += 1.0; f.n = (f.n || 0) + 1; this.areaDamage(f.side, f.x, f.y, sp.r, sp.dps, sp.ctdps, { ground: true, air: true }); }
        if (f.t <= 0) f.done = true; continue;
      }
      if (f.kind === 'roll') {
        if (f.air > 0) { f.air -= dt; continue; } // airborne phase before the roll (audit C5)
        const prog = sp.speed * TILE_PER_MIN * dt; f.y += f.dir * prog; f.t -= dt;
        for (const e of this.ents) {
          if (e.dead || e.side === f.side || e.s.air || f.hit.has(e.id)) continue;
          if (Math.abs(e.x - f.x) <= sp.w / 2 + e.s.cr && Math.abs(e.y - f.y) <= 0.5 + e.s.cr) { f.hit.add(e.id); this.damage(e, e.tower ? sp.ct : sp.dmg); if (!e.s.bldg && !e.s.noPush && e.s.mass < 18) this.push(e, 0, f.dir * sp.knock); }
        }
        if (f.t <= 0) f.done = true; continue;
      }
      f.t -= dt; if (f.t > 0) continue;
      if (f.kind === 'blast') { this.areaDamage(f.side, f.x, f.y, sp.r, sp.dmg, sp.ct, { ground: true, air: true, stun: sp.stun, freeze: sp.freeze, knock: sp.knock }); this.fx.push({ k: 'ring', x: f.x, y: f.y, r: sp.r, t: sp.freeze ? sp.freeze : 0.35, c: f.card.color, spell: f.card.id, wave: f.wave || 0 }); f.done = true; }
      else if (f.kind === 'storm') {
        const cands = this.ents.filter(e => !e.dead && e.side !== f.side && !f.hit.has(e.id) && DM.hypot(e.x - f.x, e.y - f.y) <= sp.r + e.s.cr).sort((a, b) => b.hp - a.hp);
        const v = cands[0];
        if (v) { f.hit.add(v.id); this.damage(v, v.tower ? sp.ct : sp.dmg); this.applyStun(v, sp.stun); this.fx.push({ k: 'bolt', x: v.x, y: v.y, t: 0.3, spell: f.card.id }); }
        f.left--; f.t = sp.gap; if (f.left <= 0) f.done = true;
      } else if (f.kind === 'keg') { for (const g of this.deployCard(f.side, { unit: sp.u, n: sp.n, dt: sp.delay, id: f.card.id }, f.x, f.y)) g.fhsOv = sp.fhs; f.done = true; }
      else if (f.kind === 'tunnel') { const u = this.deployCard(f.side, Object.assign({}, f.card, { dt: 1.0 }), f.x, f.y); f.done = true; }
      else if (f.kind === 'deathbomb') { this.areaDamage(f.side, f.x, f.y, f.r, f.dmg, f.dmg, { ground: true, air: false }); this.fx.push({ k: 'ring', x: f.x, y: f.y, r: f.r, t: 0.35, c: '#f84' }); f.done = true; }
    }
    this.effects = this.effects.filter(f => !f.done);
  }
  separate() {
    const L = this.ents.filter(e => !e.dead);
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (a.deploy > 0 && !a.s.bldg) { /* still collides */ }
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (!!a.s.air !== !!b.s.air) continue;
        if (a.side === b.side && ((a.ghost > 0 && b.s.bldg && !b.tower) || (b.ghost > 0 && a.s.bldg && !a.tower))) continue;
        const r = a.s.cr + b.s.cr - (a.tower || b.tower ? 0 : 0.15); const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 >= r * r || d2 < 1e-9) continue;
        const soft = a.side === b.side && !a.attacking && !b.attacking && !a.s.bldg && !b.s.bldg; // marching friendlies yield softly and can squeeze past ones already fighting (stops crowd gridlock)
        const d = Math.sqrt(d2), ov = (r - d) * (soft ? 0.45 : 1);
        const ma = a.s.bldg ? 1e9 : a.s.mass, mb = b.s.bldg ? 1e9 : b.s.mass, wa = mb / (ma + mb), wb = ma / (ma + mb);
        a.x -= dx / d * ov * wa * 0.5; a.y -= dy / d * ov * wa * 0.5; b.x += dx / d * ov * wb * 0.5; b.y += dy / d * ov * wb * 0.5;
        if (a.side !== b.side && !a.attacking && !b.attacking && !a.s.bldg && !b.s.bldg && a.target !== b && b.target !== a) { // head-on march past each other: slide sideways (deterministic), never a shoving match
          const tx = -dy / d * ov * 0.35, ty = dx / d * ov * 0.35; a.x -= tx * wa; a.y -= ty * wa; b.x += tx * wb; b.y += ty * wb; }
      }
      // towers are solid squares for ground troops
      if (!a.s.air && !a.s.bldg) {
        for (const t of this.towers[0].concat(this.towers[1])) { if (t.dead) continue; const h = t.s.foot / 2 + a.s.cr * 0.6;
          const dx = a.x - t.x, dy = a.y - t.y; if (Math.abs(dx) < h && Math.abs(dy) < h) { if (h - Math.abs(dx) < h - Math.abs(dy)) a.x = t.x + Math.sign(dx || 1) * h; else a.y = t.y + Math.sign(dy || 1) * h; } }
        // river: only on bridges (jumpers may cross)
        if (a.y > RIVER0 - 0.1 && a.y < RIVER1 + 0.1 && !a.s.jump) {
          const bx = BRIDGES.reduce((p, q) => Math.abs(q - a.x) < Math.abs(p - a.x) ? q : p);
          if (Math.abs(a.x - bx) > BRIDGE_HALF - 0.2) {
            if (a.y > RIVER0 && a.y < RIVER1) a.y = (a.y - RIVER0 < RIVER1 - a.y) ? RIVER0 : RIVER1; // B1 (So): push out of the river onto the nearer bank, never teleport sideways onto a bridge
          }
        }
      }
      a.x = clamp(a.x, 0.4, W - 0.4); a.y = clamp(a.y, 0.4, H - 0.4);
    }
  }
  resetTowers() {
    for (const s of [0, 1]) { for (const t of this.towers[s]) { t.dead = false; t.hp = t.maxHp; t.target = null; t.attacking = false; t.stun = t.freeze = 0; if (t.towerKind === 'keep') t.active = false; if (!this.ents.includes(t)) this.ents.push(t); } this.players[s].crowns = 0; }
    this.over = false; this.winner = -1; this.endT = undefined;
  }
  clearUnits() { for (const e of this.ents) if (!e.tower) e.dead = true; this.ents = this.ents.filter(e => e.tower); this.projs = []; this.effects = []; }
  run(sec, hook) { const n = Math.round(sec / DT); for (let i = 0; i < n && !this.over; i++) { if (hook) hook(this); this.step(); } }

  // ---------- online play: state hash + full snapshot (for desync resync and reconnect)
  hash() { // FNV-1a over the gameplay state, quantised so it is cheap; any divergence shows up within a few ticks
    let h = 2166136261 >>> 0; const mix = v => { h ^= v & 0xffff; h = Math.imul(h, 16777619); h ^= (v >>> 16) & 0xffff; h = Math.imul(h, 16777619); };
    const q = v => Math.round(v * 4096) | 0;
    mix(Math.round(this.t * 30)); mix(this._seed | 0); mix(this.ents.length); mix(this.projs.length); mix(this.effects.length);
    for (const p of this.players) { mix(q(p.energy)); mix(p.crowns); for (const c of p.hand) for (let i = 0; i < c.length; i++) mix(c.charCodeAt(i)); }
    for (const e of this.ents) { mix(e.id); mix(q(e.x)); mix(q(e.y)); mix(q(e.hp)); mix(e.target ? e.target.id : 0); mix(e.dead ? 1 : 0); }
    for (const p of this.projs) { mix(q(p.x)); mix(q(p.y)); }
    return h >>> 0;
  }
  snapshot() { return snapEncode(this); }
  restore(snap) { const o = snapDecode(snap); for (const k of Object.keys(this)) delete this[k]; Object.assign(this, o); return this; }
  towerHp(side) { return this.towers[side].map(t => Math.max(0, Math.round(t.hp))); }
}
const api = { DM, Battle, W, H, RIVER0, RIVER1, BRIDGES, DT, REG_TIME, OT_TIME, ENERGY_PER, mirrorY, D };
if (typeof module !== 'undefined') module.exports = api; else root.ArenaEngine = api;
})(this);
