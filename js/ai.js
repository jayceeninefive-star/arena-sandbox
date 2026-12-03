// Arena Sandbox opponent AI (levels 1-5) and drill pushes.
(function (root) {
const E = (typeof module !== 'undefined') ? require('./engine.js') : root.ArenaEngine;
const D = E.D;
const WINCON = new Set(['colossus', 'blimp', 'titan', 'tusker', 'bombcol', 'ashwyrm', 'tunneler', 'siegebow', 'keg', 'warden', 'lancer']);

class AI {
  constructor(battle, side = 1, level = 3) { this.b = battle; this.side = side; this.setLevel(level); this.cool = 1.5; this.r = mulberry(battle.opts.seed * 7 + 13); }
  setLevel(l) { this.level = Math.max(1, Math.min(5, l | 0)); this.react = [1.8, 1.3, 0.9, 0.6, 0.35][this.level - 1]; this.noise = [2.5, 1.6, 1.0, 0.5, 0.2][this.level - 1]; this.smart = [0.35, 0.55, 0.75, 0.9, 1][this.level - 1]; }
  ly(y) { return this.side === 0 ? y : E.mirrorY(y); } // local y: 0 = my back line
  wy(ly) { return this.side === 0 ? ly : E.mirrorY(ly); }
  tick(dt) {
    const b = this.b; if (b.over) return; this.cool -= dt; if (this.cool > 0) return; this.cool = this.react * (0.7 + this.r() * 0.6);
    const me = b.players[this.side];
    const foes = b.ents.filter(e => !e.dead && e.side !== this.side && !e.s.tower);
    const threats = foes.filter(e => this.ly(e.y) < 19);
    if (threats.length && this.r() < 0.35 + this.smart * 0.65) { if (this.defend(threats, me)) return; }
    const leak = me.energy >= 9.6;
    const want = this.level >= 4 ? 7 : 6 + this.r() * 3;
    if (me.energy >= want || leak) this.attackPlay(me, leak);
  }
  tryPlay(card, x, y) {
    const n = this.noise * (this.r() - 0.5); x += n; y += n * 0.5;
    x = Math.max(0.6, Math.min(17.4, x));
    for (let k = 0; k < 6; k++) {
      const wy = this.wy(Math.min(Math.max(this.ly(y), 0.6), card.type === 'spell' ? 31 : 14.4));
      const yy = card.type === 'spell' || card.anywhere ? y : wy;
      if (this.b.play(this.side, card.id, x, yy).ok) return true;
      x += (this.r() - 0.5) * 2; y = this.wy(this.ly(y) - 0.7);
    }
    return false;
  }
  defend(threats, me) {
    const hand = me.hand.map(id => D.CARD[id]).filter((c, i) => c.cost <= me.energy && !(me.ready && me.ready[i] > this.b.t));
    if (!hand.length) return false;
    const lead = threats.slice().sort((a, b) => this.ly(a.y) - this.ly(b.y))[0];
    const air = threats.some(e => e.s.air), swarm = threats.filter(e => e.s.hp < 400).length, bigHp = threats.reduce((m, e) => Math.max(m, e.hp), 0);
    const bldgT = threats.some(e => e.s.tg === 'b'); const value = threats.reduce((s, e) => s + (e.s.hp < 400 ? 0.5 : 2), 0);
    let best = null, bs = -1e9;
    for (const c of hand) {
      let s = 0; const u = c.unit && D.UNITS[c.unit];
      if (c.type === 'spell') {
        const sp = c.sp; if (sp.kind === 'spawn' || sp.kind === 'roll' && air) continue;
        const near = threats.filter(e => Math.hypot(e.x - lead.x, e.y - lead.y) < (sp.r || 2) && (!e.s.air || sp.kind !== 'roll'));
        const kill = near.filter(e => e.hp <= (sp.dmg || (sp.dps * sp.dur) || 0)).length;
        s = kill * 1.6 + near.length * 0.3 - c.cost; if (kill < 2 && !(sp.kind === 'roll' && kill >= 1)) s -= 3;
      } else if (u) {
        if (air && u.tg !== 'ag' && !threats.some(e => !e.s.air)) continue;
        if (air && u.tg === 'ag') s += 3;
        if (swarm >= 3 && u.splash) s += 3;
        if (bigHp > 1800 && (u.ramp || u.dmg >= 500)) s += 4;
        if (bldgT && c.type === 'building') s += 3;
        if (u.tg === 'b') s -= 4; // don't defend with win conditions
        s += Math.min(c.cost, value) * 0.5 - c.cost * 0.25;
      }
      s += (this.r() - 0.5) * (1 - this.smart) * 8;
      if (s > bs) { bs = s; best = c; }
    }
    if (!best || bs < -2) return false;
    let x = lead.x, y;
    if (best.type === 'spell') { const off = best.sp.kind === 'roll' ? 4 : 0; return this.tryPlay(best, lead.x, best.sp.kind === 'roll' ? this.wy(Math.max(this.ly(lead.y) - off, 7)) : lead.y); }
    if (best.type === 'building') { x = lead.x < 9 ? 7.5 : 10.5; y = this.wy(9.5); if (this.level < 3) x = lead.x; }
    else { const u = D.UNITS[best.unit]; const ly = this.ly(lead.y); const back = u.rng > 3 ? 5 : 2.5; y = this.wy(Math.max(1.5, Math.min(13.5, ly - back))); x = lead.x + (u.rng > 3 ? (lead.x < 9 ? 1.5 : -1.5) : 0); }
    return this.tryPlay(best, x, y);
  }
  attackPlay(me, leak) {
    const hand = me.hand.map(id => D.CARD[id]).filter((c, i) => c.cost <= me.energy && !(me.ready && me.ready[i] > this.b.t));
    if (!hand.length) return;
    const lane = this.laneChoice();
    const bx = lane === 0 ? 3.5 : 14.5;
    let pick = hand.find(c => WINCON.has(c.id));
    if (!pick || this.r() > this.smart) pick = hand.filter(c => c.type !== 'spell')[Math.floor(this.r() * hand.length)] || hand[0];
    if (!pick) return;
    if (pick.type === 'spell') {
      if (pick.sp.kind === 'spawn') { const t = this.targetTower(lane); return this.tryPlay(pick, t.x, t.y); }
      if (!leak) return; const t = this.targetTower(lane); return this.tryPlay(pick, t.x, t.y);
    }
    if (pick.anywhere) { const t = this.targetTower(lane); return this.tryPlay(pick, t.x + (lane ? -1 : 1), this.wy(this.ly(t.y) - 1.5)); }
    const u = D.UNITS[pick.unit];
    let y;
    if (pick.id === 'siegebow') y = this.wy(13.5);
    else if (u.spd <= 45 && u.hp > 3000) y = this.wy(1.5);   // heavy tank from the back
    else if (u.tg === 'b' || u.spd >= 90) y = this.wy(14.0); // fast win con at the bridge
    else y = this.wy(this.level >= 3 ? 11 : 13);
    this.tryPlay(pick, bx + (this.r() - 0.5), y);
  }
  laneChoice() { const ts = this.b.towers[1 - this.side]; const l = ts[1], r = ts[2]; if (l.dead !== r.dead) return l.dead ? 0 : 1; if (this.level >= 3) return l.hp <= r.hp ? 0 : 1; return this.r() < 0.5 ? 0 : 1; }
  targetTower(lane) { const ts = this.b.towers[1 - this.side]; const g = ts[1 + lane]; return g.dead ? ts[0] : g; }
}
function mulberry(a) { a = a >>> 0; return function () { let t = (a += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Drill pushes: card list with (dx, localY) placement relative to the lane bridge, and delay.
const DRILLS = [
  { id: 'colossus-rifler', name: 'Juggernaut + Sniper', every: 20, seq: [['colossus', 0, 13.5, 0], ['rifler', 0, 11, 2.5]] },
  { id: 'tusker-wisp', name: 'ATV Raider + Cryo Charge', every: 12, seq: [['tusker', 0, 14, 0], ['frostwisp', 0.5, 14, 0.1]] },
  { id: 'hound-blimp', name: 'Gunship + Bomber Drone', every: 25, seq: [['ashwyrm', 0, 1.5, 0], ['blimp', 0, 13.5, 9]] },
  { id: 'titan', name: 'Siege Mech beatdown', every: 30, seq: [['titan', 0, 1.5, 0], ['emberdrake', 0, 1.0, 5], ['beamdrake', 0.8, 4, 9]] },
  { id: 'keg', name: 'K9 Drop on tower', every: 10, seq: [['keg', 0, 25.5, 0]], spellOnTower: true },
  { id: 'siege', name: 'Railgun lock', every: 32, seq: [['siegebow', 0.8, 13.5, 0], ['squire', 0, 14, 0.5]] },
  { id: 'brawlers', name: 'Riot Squad bridge spam', every: 14, seq: [['brawlers', 0, 14, 0]] },
  { id: 'warden-bc', name: 'Exo Trooper + Drone Commander', every: 28, seq: [['warden', 0, 13.5, 0], ['bonecaller', 0, 11, 1.5]] },
  { id: 'bombcol', name: 'Siege Tank at bridge', every: 18, seq: [['bombcol', 0, 14, 0]] },
  { id: 'gargswarm', name: 'Drone Swarm', every: 12, seq: [['gargswarm', 0, 13.5, 0]] },
  // drills from contrib-expert/AUDIT.md section 4 (pushes the sandbox can script today)
  { id: 'kite', name: 'Kite it: Juggernaut with no support', every: 16, seq: [['colossus', 0, 14, 0]], tip: 'Pull it with Sentry Gun or Pop-up Turret within 1 tile of the centre; take < 1 tower hit' },
  { id: 'king-wake', name: 'Command Bunker wake: ATV Raider + K9 Drop', every: 18, seq: [['tusker', 0, 14, 0], ['keg', 0, 25.5, 1.0]], spellOnTower: true, tip: 'Pull a unit into keep range so it wakes (3.3 s + 0.7 s) before the first guard hit' },
  { id: 'spell-value', name: 'Spell value: clumped support push', every: 22, seq: [['colossus', 0, 13.5, 0], ['twinbows', 0, 11, 2.0], ['pyromancer', 0, 10.5, 2.5]], tip: 'One spell should hit 2+ units or 1.5x its cost' },
  { id: 'defend-plus', name: 'Defend positive: 8-supply push', every: 26, seq: [['lancer', 0, 14, 0], ['brawlers', 0, 12, 1.0], ['grinlings', 0.6, 14, 2.5]], tip: 'Finish the defence at +2 supply or better' },
];
class Drill {
  constructor(battle, drillId, side = 1, lane = 'alt') { this.b = battle; this.side = side; this.d = DRILLS.find(d => d.id === drillId) || DRILLS[0]; this.lane = lane; this.timer = 2; this.n = 0; this.pending = []; this.log = []; this.cur = null; }
  tick(dt) {
    const b = this.b; this.timer -= dt;
    if (this.timer <= 0) { this.timer += this.d.every; this.launch(); }
    for (const p of this.pending) { p.t -= dt; if (p.t <= 0) { b.play(this.side, p.c, p.x, p.y, { anyCard: true, free: true, anySpot: true }); p.done = true; } }
    this.pending = this.pending.filter(p => !p.done);
  }
  launch() {
    const b = this.b; const lane = this.lane === 'alt' ? (this.n % 2) : (this.lane === 'left' ? 0 : 1); this.n++;
    if (this.cur) this.close();
    const def = 1 - this.side;
    this.cur = { n: this.n, lane, hp0: b.towerHp(def).reduce((a, c) => a + c, 0), spent0: b.players[def].spent, t0: b.t };
    const bx = lane === 0 ? 3.5 : 14.5;
    for (const [c, dx, ly, delay] of this.d.seq) {
      const yy = this.side === 0 ? ly : E.mirrorY(ly);
      let x = bx + (lane === 0 ? dx : -dx), y = yy;
      if (this.d.spellOnTower) { const g = b.towers[def][1 + lane]; const t = g.dead ? b.towers[def][0] : g; x = t.x; y = t.y; }
      this.pending.push({ c, x, y, t: delay });
    }
  }
  close() { const b = this.b, def = 1 - this.side; const c = this.cur; c.towerDmg = c.hp0 - b.towerHp(def).reduce((a, v) => a + v, 0); c.spent = b.players[def].spent - c.spent0; c.cost = this.d.seq.reduce((s, q) => s + D.CARD[q[0]].cost, 0); this.log.push(c); this.cur = null; }
}
const api = { AI, Drill, DRILLS };
if (typeof module !== 'undefined') module.exports = api; else root.ArenaAI = api;
})(this);
