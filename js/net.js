// Arena Sandbox online 1v1: deterministic lockstep over a tiny message transport.
// Only deploy commands travel: every tick T each side sends its commands for tick T+DELAY (usually none), and a tick
// is simulated only when both sides' commands for it are known. State hashes are compared every HASH_EVERY ticks;
// on a mismatch (or after a reconnect) the host sends a full snapshot and the guest resumes from it.
(function (root) {
const E = (typeof module !== 'undefined') ? require('./engine.js') : root.ArenaEngine;
const MAX_RESYNC = 5;
// Decode a resync snapshot into a scratch battle and check its shape and ranges before it may replace ours (Cyber M2)
function saneSnap(b, snap, T) { let o; try { o = Object.create(Object.getPrototypeOf(b)); o.restore(snap); } catch (e) { return false; }
  if (Object.keys(b).sort().join() !== Object.keys(o).sort().join()) return false; // R3-3: same own fields as our battle, no extras
  for (const k of Object.keys(o)) if (typeof Object.getPrototypeOf(b)[k] === 'function') return false; // nothing may shadow step/play/hash
  if (!!o.over !== !!b.over || o.winner !== b.winner) return false; // a resync can't end or un-end the match
  const fin = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
  if (!fin(o.t, 0, 3600) || Math.abs(o.t - T * E.DT) > .2 || o.t < b.t - 3.1) return false; // battle time must match the tick, no big rewind
  if (!Array.isArray(o.players) || o.players.length !== 2 || !o.players.every(p => p && fin(p.energy, 0, 10.001) && fin(p.crowns, 0, 3))) return false;
  if (!Array.isArray(o.towers) || o.towers.length !== 2 || !o.towers.every(a => Array.isArray(a) && a.length === 3)) return false;
  if (!Array.isArray(o.ents) || o.ents.length > 400 || !Array.isArray(o.projs) || o.projs.length > 600) return false;
  for (const e of o.ents) if (!e || !fin(e.x, -4, 22) || !fin(e.y, -4, 36) || !fin(e.hp, -1e5, 2e5) || (e.side !== 0 && e.side !== 1)) return false;
  return true; }
const DELAY = 3, MAX_DELAY = 12, HASH_EVERY = 15, KEEP = 900, PROTO = 1, RELAY_V = 2; // PROTO: game protocol; RELAY_V: relay protocol (server/PROTOCOL-SECURITY.md)

// a frame's command list: at most 4 deploys, each { c: card id, x, y } with finite in-board numbers
function validCmds(c) { if (!Array.isArray(c) || c.length > 4) return false;
  for (const q of c) if (!q || typeof q !== 'object' || typeof q.c !== 'string' || q.c.length > 32 || !Number.isFinite(q.x) || !Number.isFinite(q.y) || q.x < -1 || q.x > 40 || q.y < -1 || q.y > 60) return false; return true; }
// host-side input delay from the measured round trip: one-way latency plus jitter margin, 3..12 ticks (100..400 ms)
function pickDelay(rtt) { if (!(rtt > 0)) return 5; return Math.max(DELAY, Math.min(MAX_DELAY, Math.ceil((rtt * .5 + 70) / (1000 / 30)))); }
class Lockstep {
  constructor({ battle, me, send, isHost, delay }) {
    this.D = Number.isInteger(delay) && delay >= DELAY && delay <= MAX_DELAY ? delay : DELAY; // input delay in ticks, picked by the host from the measured ping and sent in `start`, so both sides agree
    this.b = battle; this.me = me; this.other = 1 - me; this.send = send; this.isHost = !!isHost;
    this.T = 0; this.frames = new Map(); this.sentUpTo = this.D - 1; this.pending = [];
    this.hashes = new Map(); this.remoteHashes = new Map(); this.desyncs = 0; this.resyncs = 0; this.waiting = 0; this.lastRemoteT = -1;
    for (let t = 0; t < this.D; t++) this.frames.set(t, [[], []]);
  }
  frame(t) { let f = this.frames.get(t); if (!f) { f = [undefined, undefined]; this.frames.set(t, f); } return f; }
  queue(card, x, y) { this.pending.push({ c: card, x, y }); }
  // Send our frame for T+this.D once (called at the start of each tick).
  flush() { while (this.sentUpTo < this.T + this.D) { const t = ++this.sentUpTo; const cmds = this.sentUpTo === this.T + this.D ? this.pending.splice(0) : []; this.frame(t)[this.me] = cmds; const r = []; for (let q = t - 1; q >= t - 2; q--) { const f = this.frames.get(q); if (f && f[this.me]) r.push([q, f[this.me]]); } this.send(r.length ? { k: 'f', t, c: cmds, r } : { k: 'f', t, c: cmds }); } }
  canStep() { this.flush(); const f = this.frames.get(this.T); const ok = !!(f && f[0] && f[1]);
    // self-heal lost messages: if we've been stuck on the same tick, ask the peer to resend its frames from there
    const now = Date.now(); { const d = Math.min(1000, now - (this.stT || now)); this.stT = now; this.stallMs = Math.max(0, (this.stallMs || 0) * Math.pow(.995, d / 33) + (ok ? 0 : d)); } // R3-5: decaying total of waiting time
    if (ok) this.stuckAt = 0; else if (!this.stuckAt) this.stuckAt = now; else if (now - this.stuckAt > 450 && now - (this.rsAt || 0) > 600) { this.rsAt = now; this.send({ k: 'rs', t: this.T }); }
    return ok; }
  step() {
    const f = this.frames.get(this.T), b = this.b;
    for (const s of [0, 1]) for (const c of f[s]) { try { b.play(s, c.c, c.x, c.y); } catch (e) { } } // side 0 first, both clients identical order; the engine re-validates
    b.step(E.DT); this.T++; if (b.over && this.finalHash === undefined) this.finalHash = b.hash(); // the deciding tick, before any UI touches the ended battle
    if (this.T % HASH_EVERY === 0) { const h = b.hash(); this.hashes.set(this.T, h); this.send({ k: 'h', t: this.T, h }); this.check(this.T); }
    const old = this.T - KEEP; if (old > 0) { this.frames.delete(old); this.hashes.delete(old); this.remoteHashes.delete(old); }
  }
  check(t) { const a = this.hashes.get(t), r = this.remoteHashes.get(t); if (a === undefined || r === undefined) return;
    this.remoteHashes.delete(t); if (a !== r) { this.desyncs++; if (!this.isHost) { if ((this.needs = (this.needs || 0) + 1) > MAX_RESYNC) { this.broken = true; return; } this.expectSync(); this.send({ k: 'need', t }); } } } // at most MAX_RESYNC resyncs per match (Cyber M2) // only the guest asks; the host never pushes state unasked
  expectSync() { this.syncWanted = Date.now(); }
  sendSync(why) { const now = Date.now(); if (now - (this.syncAt || 0) < 2500) return; this.syncAt = now; this.resyncs++; const fr = []; for (const [t, f] of this.frames) if (t >= this.T) fr.push([t, f[0] || null, f[1] || null]);
    this.send({ k: 'sync', why, T: this.T, snap: this.b.snapshot(), frames: fr, sentUpTo: this.sentUpTo }); }
  applySync(m) { // guest: adopt host state at tick m.T, keep our own not-yet-applied commands and resend them
    // only a snapshot we asked for in the last 10 s, for a nearby tick, that decodes cleanly (Cyber M2)
    if (!this.syncWanted || Date.now() - this.syncWanted > 10000) return; if (!Number.isInteger(m.T) || m.T < 0 || Math.abs(m.T - this.T) > 90 || (this.applied || 0) >= MAX_RESYNC || typeof m.snap !== 'string' || m.snap.length > 120000 || !Array.isArray(m.frames) || m.frames.length > 64) return;
    for (const fr of m.frames) if (!Array.isArray(fr) || !Number.isInteger(fr[0]) || fr[0] < m.T || fr[0] > m.T + 64 || (fr[1] !== null && !validCmds(fr[1])) || (fr[2] !== null && !validCmds(fr[2]))) return;
    if (!saneSnap(this.b, m.snap, m.T)) return; try { this.b.restore(m.snap); } catch (e) { return; } this.applied = (this.applied || 0) + 1; this.syncWanted = 0; this.T = m.T; const mine = new Map(); for (const [t, f] of this.frames) if (t >= m.T && f[this.me]) mine.set(t, f[this.me]);
    this.frames = new Map(); for (const [t, a, b] of m.frames) this.frames.set(t, [a || undefined, b || undefined]);
    for (const [t, c] of mine) { this.frame(t)[this.me] = c; this.send({ k: 'f', t, c }); }
    for (let t = m.T; t <= this.sentUpTo; t++) if (!this.frame(t)[this.me]) { this.frame(t)[this.me] = []; this.send({ k: 'f', t, c: [] }); }
    if (this.sentUpTo < m.T - 1) this.sentUpTo = m.T - 1;
    this.hashes.clear(); this.remoteHashes.clear(); this.resyncs++;
  }
  onMessage(m) { // everything from the peer is untrusted: validate shape and range, drop anything odd (Cyber M3)
    if (!m || typeof m !== 'object') return; const okT = t => Number.isInteger(t) && t >= this.T - 2 && t <= this.T + 240;
    if (m.k === 'f') { if (!okT(m.t) || !validCmds(m.c)) return; const f = this.frame(m.t); if (f[this.other] === undefined) f[this.other] = m.c; if (m.t > this.lastRemoteT) this.lastRemoteT = m.t; this.lastFrameAt = Date.now();
      if (Array.isArray(m.r) && m.r.length <= 2) for (const e of m.r) { if (!Array.isArray(e) || !okT(e[0]) || e[0] >= m.t || e[0] < m.t - 2 || !validCmds(e[1])) continue; const g = this.frame(e[0]); if (g[this.other] === undefined) g[this.other] = e[1]; } }
    else if (m.k === 'h') { if (!Number.isInteger(m.t) || m.t > this.T + 240 || m.t < this.T - KEEP || !Number.isInteger(m.h) || this.remoteHashes.size > 200) return; this.remoteHashes.set(m.t, m.h); this.check(m.t); }
    else if (m.k === 'need' && this.isHost) this.sendSync('requested');
    else if (m.k === 'rs') { // resend our frames from t, capped and rate-limited so it can't be used as an amplifier (Cyber M4)
      const now = Date.now(); if (!Number.isInteger(m.t) || now - (this.rsReplyAt || 0) < 500) return; this.rsReplyAt = now;
      const from = Math.max(m.t, this.T - 30), to = Math.min(this.sentUpTo, from + 40); for (let t = from; t <= to; t++) { const f = this.frames.get(t); if (f && f[this.me]) this.send({ k: 'f', t, c: f[this.me] }); } }
    else if (m.k === 'sync' && !this.isHost) this.applySync(m);
  }
  // how many ticks we may run this frame: real-time budget plus a little catch-up when the peer is ahead of us
  behind() { return Math.max(0, this.lastRemoteT - this.D - this.T); }
}

// ---------- transports: both expose send(obj), close(), and callbacks onopen / onmsg / onlost / onerror
function hex32() { const r = new Uint8Array(16); root.crypto.getRandomValues(r); return [...r].map(b => b.toString(16).padStart(2, '0')).join(''); }
// per-device secret: proves to the relay that this device owns its friend code. Never shown, never sent to other players.
function deviceSecret() { const K = 'arena.deviceSecret.v1'; let s = null; try { s = root.localStorage.getItem(K); } catch (e) { } if (!/^[0-9a-f]{32}$/.test(s || '')) { s = hex32(); try { root.localStorage.setItem(K, s); } catch (e) { } } return s; }
function code5() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; const r = new Uint32Array(5); (root.crypto || {}).getRandomValues ? root.crypto.getRandomValues(r) : r.forEach((_, i) => r[i] = Math.random() * 1e9); for (let i = 0; i < 5; i++) s += A[r[i] % A.length]; return s; }
const PEER_PREFIX = 'arenasbx-v1-';

// several public STUN servers (Google, Cloudflare, Twilio global) so more home/mobile NATs find a direct route; keeps PeerJS's public TURN
// (eu-0/us-0.turn.peerjs.com, its published shared credentials, no sign-up) as the relay of last resort
const ICE_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }], sdpSemantics: 'unified-plan', iceCandidatePoolSize: 2 };
class PeerTransport { // zero-server fallback: public PeerJS signalling (0.peerjs.com) + WebRTC data channel (STUN/TURN from PeerJS defaults)
  constructor(code, isHost) { this.code = code; this.isHost = isHost; this.kind = 'p2p'; this.conn = null; this.dead = false; }
  start() {
    const P = root.Peer; if (!P) { setTimeout(() => this.onerror && this.onerror('PeerJS missing'), 0); return; }
    const opts = Object.assign({ debug: 0, config: ICE_CFG }, root.ARENA_PEER_OPTS || {});
    this.peer = this.isHost ? new P(PEER_PREFIX + this.code, opts) : new P(undefined, opts);
    this.peer.on('open', () => { if (this.isHost) { this.onready && this.onready(); } else this.dial(); });
    this.peer.on('connection', c => { if (!this.isHost) return; if (this.conn && this.conn.open && this.conn !== c) { try { c.close(); } catch (e) { } return; } this.bind(c); }); // a live opponent is never evicted (Cyber M5)
    this.peer.on('disconnected', () => { if (!this.dead) setTimeout(() => { try { if (!this.dead && this.peer.disconnected) this.peer.reconnect(); } catch (e) { } }, 1000); });
    this.peer.on('error', e => { const t = e && e.type; if (t === 'unavailable-id') this.onerror && this.onerror('Room code already in use'); else if (t === 'peer-unavailable') { if (!this.everOpen) this.onerror && this.onerror('Room not found'); else this.retry(); } else if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') { if (!this.everOpen) this.onerror && this.onerror('Cannot reach the match server'); } });
  }
  dial() { if (this.dead) return; const c = this.peer.connect(PEER_PREFIX + this.code, { reliable: true, serialization: 'json' }); this.bind(c); }
  retry() { if (this.dead || this.isHost || (this.tries = (this.tries || 0) + 1) > 40) return; /* R3-4: capped redial */ clearTimeout(this._rt); this._rt = setTimeout(() => { if (this.dead) return; if (this.peer.disconnected) try { this.peer.reconnect(); } catch (e) { } if (!this.conn || !this.conn.open) this.dial(); }, 1500); }
  bind(c) { this.conn = c;
    c.on('open', () => { if (this.conn !== c) return; this.everOpen = true; this.tries = 0; this.onopen && this.onopen(); });
    c.on('data', d => { if (this.conn === c && d && typeof d === 'object') this.onmsg && this.onmsg(d); });
    const lost = () => { if (this.conn !== c || this.dead) return; this.onlost && this.onlost(); this.retry(); };
    c.on('close', lost); c.on('error', lost); this.watchIce(c); }
  // ICE watchdog. PeerJS can't renegotiate a restartIce() on a live data channel, so a failed path is restarted the reliable way:
  // drop that connection and dial again (fresh candidate gathering on every STUN/TURN server). Before the first open, repeated
  // ICE failures mean there is no route between the two networks (symmetric NAT / CGNAT on mobile data): say so instead of hanging.
  watchIce(c) { let tries = 0; const hook = () => { const pc = c.peerConnection; if (!pc) { if (tries++ < 40 && this.conn === c) setTimeout(hook, 100); return; }
      const types = new Set(); pc.addEventListener('icecandidate', ev => { const cd = ev.candidate && ev.candidate.candidate; const m = cd && / typ (\w+)/.exec(cd); if (m) types.add(m[1]); });
      pc.addEventListener('iceconnectionstatechange', () => { if (this.conn !== c || this.dead) return; const st = pc.iceConnectionState;
        if (st === 'disconnected') { clearTimeout(this._iceT); this._iceT = setTimeout(() => { if (this.conn === c && pc.iceConnectionState === 'disconnected' && !this.isHost) { try { c.close(); } catch (e) { } } }, 4000); }
        if (st === 'failed') { this.iceFails = (this.iceFails || 0) + 1;
          if (!this.everOpen && this.iceFails >= 2) { const why = !types.has('srflx') && !types.has('relay') ? 'Your network blocks direct game links (no public route found).' : 'No network route between your two connections (strict NAT, common on mobile data).';
            this.onerror && this.onerror(why + ' Put one phone on Wi-Fi, then tap Retry.'); return; }
          if (!this.isHost) { try { c.close(); } catch (e) { } this.conn = null; this.retry(); } }
        if (st === 'connected' || st === 'completed') this.iceFails = 0; }); };
    hook(); }
  reconnectNow() { if (!this.isHost) { try { if (this.conn) this.conn.close(); } catch (e) { } this.conn = null; this.retry(); } }
  send(m) { if (this.conn && this.conn.open) try { this.conn.send(m); } catch (e) { } }
  get open() { return !!(this.conn && this.conn.open); }
  close() { this.dead = true; try { this.conn && this.conn.close(); } catch (e) { } try { this.peer && this.peer.destroy(); } catch (e) { } }
}

class RelayTransport { // our own tiny Node relay (server/relay.js): plain WebSocket, server only pairs room members and forwards
  constructor(url, code, isHost) { this.url = url; this.code = code; this.isHost = isHost; this.kind = 'relay'; this.ws = null; this.dead = false; this.peerOn = false; }
  start() { this.connect(); }
  connect() { if (this.dead) return; let ws;
    try { if (!this.tok) this.tok = hex32(); ws = new WebSocket(this.url.replace(/\/$/, '') + '/room/' + this.code + '?role=' + (this.isHost ? 'host' : 'guest') + '&v=' + RELAY_V + '&tok=' + this.tok); } catch (e) { this.onerror && this.onerror('Bad relay URL'); return; }
    this.ws = ws;
    ws.onopen = () => { this.everConnected = true; this.backoff = 0; if (this.isHost) this.onready && this.onready(); };
    ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.k === '$peer') { const was = this.peerOn; this.peerOn = m.on; if (m.on) this.onopen && this.onopen(); else if (was) this.onlost && this.onlost(); return; }
      if (m.k === '$hello' || m.k === '$slow') return; // relay info / back-off notice (the lockstep rs self-heal covers dropped frames)
      if (m.k === '$err') { const T = { ROOM_NOT_FOUND: 'Room not found', ROOM_FULL: 'Room is full', ROOM_IN_USE: 'Room code already in use', RATE: 'Too many rooms right now, try again in a minute', BUSY: 'Server busy, try again shortly', IDLE: 'Room closed (idle)', FLOOD: 'Disconnected (too much traffic)', PROTOCOL: 'Disconnected (bad data)' };
        this.onerror && this.onerror(T[m.code] || m.msg || 'Server error'); this.dead = true; try { ws.close(); } catch (e) { } return; }
      this.onmsg && this.onmsg(m); };
    ws.onclose = ev => { if (this.ws !== ws || this.dead) return; const cc = ev && ev.code; if (cc === 4000 || cc === 4003 || cc === 4008 || cc === 4010) { this.dead = true; this.onerror && this.onerror(cc === 4000 ? 'Opened on another tab or device' : cc === 4010 ? 'Room closed (idle)' : 'Disconnected by the server'); return; } if (!this.everConnected) { this.onerror && this.onerror('Cannot reach the match server'); return; } if (this.peerOn) { this.peerOn = false; this.onlost && this.onlost(); } this.backoff = Math.min(15000, (this.backoff || 940) * 1.6); setTimeout(() => this.connect(), this.backoff); }; // R3-4: backoff
  }
  reconnectNow() { try { this.ws && this.ws.close(); } catch (e) { } }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  get open() { return !!(this.ws && this.ws.readyState === 1 && this.peerOn); }
  close() { this.dead = true; try { this.ws && this.ws.close(); } catch (e) { } }
}
function relayUrl() { if (root.ARENA_DEV) { try { const q = new URLSearchParams(root.location.search).get('relay'); if (q && /^wss?:\/\//.test(q)) return q; } catch (e) { } } return root.ARENA_RELAY || ''; } // ?relay= is a dev-only override (Cyber M6)
function makeTransport(code, isHost) { const u = relayUrl(); return u ? new RelayTransport(u, code, isHost) : new PeerTransport(code, isHost); }


// ---------- friends hub: always-on presence + messaging between friend codes while the app is open.
// PeerHub needs no server of ours (public PeerJS signalling); RelayHub uses server/relay.js (/hub/<code>).
// Interface: start(myCode), watch(codes), send(code, msg) -> bool, online(code), redial(code), close();
// callbacks: onstate(state), onpresence(code, on), onmsg(code, msg).
const FRIEND_RE = /^[A-Z2-9]{6}$/;
function friendCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; const r = new Uint32Array(6); root.crypto.getRandomValues(r); for (let i = 0; i < 6; i++) s += A[r[i] % A.length]; return s; }
class PeerHub {
  constructor() { this.kind = 'p2p'; this.conns = new Map(); this.watching = new Set(); this.dead = false; this.state = 'off'; this.dialT = new Map(); }
  setState(s) { if (this.state !== s) { this.state = s; this.onstate && this.onstate(s); } }
  start(me) { this.me = me; const P = root.Peer; if (!P) { this.setState('error'); return; }
    const opts = Object.assign({ debug: 0, config: ICE_CFG }, root.ARENA_PEER_OPTS || {});
    this.peer = new P(PEER_PREFIX + 'u-' + me, opts); this.setState('connecting');
    this.peer.on('open', () => { this.setState('on'); this.dialAll(); });
    this.peer.on('connection', c => this.bind(c, false));
    this.peer.on('disconnected', () => { this.setState('connecting'); if (!this.dead) setTimeout(() => { try { if (!this.dead && this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect(); } catch (e) { } }, 2000); });
    this.peer.on('error', e => { const t = e && e.type;
      if (t === 'peer-unavailable') { const m = /u-([A-Z2-9]{6})/.exec(e.message || ''); if (m) this.markOff(m[1]); }
      else if (t === 'unavailable-id') { this.setState('connecting'); try { this.peer.destroy(); } catch (x) { } if (!this.dead) setTimeout(() => this.start(this.me), 4000); } // an old tab/app still holds our id
      else if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') this.setState('connecting'); });
    clearInterval(this.iv); this.iv = setInterval(() => this.dialAll(), 12000);
  }
  codeOf(c) { const m = /u-([A-Z2-9]{6})$/.exec(c.peer || ''); return m ? m[1] : null; }
  bind(c, outgoing) { const code = this.codeOf(c); if (!code || code === this.me) { try { c.close(); } catch (e) { } return; }
    c.on('open', () => { const cur = this.conns.get(code);
      if (cur && cur !== c && cur.open) { const keepOutgoingOfSmaller = this.me < code; const curOut = cur._out; // deterministic tie-break when both dialled at once
        const keepCur = keepOutgoingOfSmaller ? curOut : !curOut; if (keepCur) { try { c.close(); } catch (e) { } return; } cur._replaced = true; try { cur.close(); } catch (e) { } }
      c._out = outgoing; this.conns.set(code, c); this.onpresence && this.onpresence(code, true); });
    c.on('data', d => { if (this.conns.get(code) === c && d && typeof d === 'object') this.onmsg && this.onmsg(code, d); });
    const lost = () => { if (this.conns.get(code) !== c) return; this.conns.delete(code); this.onpresence && this.onpresence(code, false); if (!this.dead && this.watching.has(code)) setTimeout(() => this.dial(code), 1500); };
    c.on('close', lost); c.on('error', lost); }
  markOff(code) { this.dialT.delete(code); if (!this.conns.has(code)) this.onpresence && this.onpresence(code, false); }
  dial(code) { if (this.dead || !this.peer || this.peer.disconnected || this.conns.has(code) || code === this.me) return; const t = this.dialT.get(code); if (t && Date.now() - t < 8000) return;
    this.dialT.set(code, Date.now()); try { this.bind(this.peer.connect(PEER_PREFIX + 'u-' + code, { reliable: true, serialization: 'json' }), true); } catch (e) { } }
  dialAll() { for (const c of this.watching) this.dial(c); }
  watch(codes) { this.watching = new Set(codes); this.dialAll(); }
  redial(code) { const c = this.conns.get(code); if (c) { this.conns.delete(code); try { c.close(); } catch (e) { } this.onpresence && this.onpresence(code, false); } this.dialT.delete(code); this.dial(code); }
  online(code) { const c = this.conns.get(code); return !!(c && c.open); }
  send(code, m) { const c = this.conns.get(code); if (!c || !c.open) { this.dial(code); return false; } try { c.send(m); return true; } catch (e) { return false; } }
  close() { this.dead = true; clearInterval(this.iv); try { this.peer && this.peer.destroy(); } catch (e) { } this.conns.clear(); }
}
class RelayHub {
  constructor(url) { this.url = url; this.kind = 'relay'; this.on = new Set(); this.watching = new Set(); this.dead = false; this.state = 'off'; }
  setState(s) { if (this.state !== s) { this.state = s; this.onstate && this.onstate(s); } }
  start(me) { this.me = me; this.connect(); }
  connect() { if (this.dead) return; let ws; this.setState('connecting');
    try { ws = new WebSocket(this.url.replace(/\/$/, '') + '/hub/' + this.me + '?v=' + RELAY_V + '&tok=' + deviceSecret()); } catch (e) { this.setState('error'); return; }
    this.ws = ws;
    ws.onopen = () => { this.fails = 0; this.setState('on'); this.raw({ k: '$watch', codes: [...this.watching] }); };
    ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.k === '$hello' || m.k === '$slow') return;
      if (m.k === '$pres') { const was = this.on.has(m.code); if (m.on) this.on.add(m.code); else this.on.delete(m.code); if (was !== !!m.on) this.onpresence && this.onpresence(m.code, !!m.on); }
      else if (m.k === '$from' && m.m && typeof m.m === 'object') { if (!this.on.has(m.from) && this.watching.has(m.from)) { this.on.add(m.from); this.onpresence && this.onpresence(m.from, true); } this.onmsg && this.onmsg(m.from, m.m); } };
    ws.onclose = ev => { if (this.ws !== ws) return; if (ev && ev.code === 4000) { this.setState('replaced'); this.dead = true; return; } const taken = ev && ev.code === 4001; this.fails = (this.fails || 0) + 1; this.setState(taken ? 'taken' : this.fails >= 4 ? 'error' : 'connecting'); for (const c of this.on) this.onpresence && this.onpresence(c, false); this.on.clear();
      if (!this.dead) setTimeout(() => this.connect(), Math.min(30000, 2000 * Math.pow(1.6, Math.min(8, this.fails - 1)))); };
  }
  raw(m) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(m)); return true; } return false; }
  watch(codes) { this.watching = new Set(codes); this.raw({ k: '$watch', codes: [...this.watching] }); }
  redial() { }
  online(code) { return this.on.has(code); }
  send(code, m) { return this.raw({ k: '$to', to: code, m }); } // the relay answers with $pres off if they're gone
  close() { this.dead = true; try { this.ws && this.ws.close(); } catch (e) { } }
}
function makeHub() { const u = relayUrl(); return u ? new RelayHub(u) : new PeerHub(); }
// a match channel riding on the hub (friend matches): same shape as a room transport
class HubChannel {
  constructor(hub, code) { this.hub = hub; this.code = code; this.kind = 'friend'; }
  start() { } send(m) { this.hub.send(this.code, m); } get open() { return this.hub.online(this.code); }
  reconnectNow() { this.hub.redial(this.code); } close() { this.dead = true; }
}

// dev-only network simulation (?lag=150-300&loss=2): every outgoing message is delayed by a random 150-300 ms (so messages also reorder),
// and 2% of lockstep frame/hash packets are dropped to exercise the resend self-heal. Never active in the release build (ARENA_DEV=false).
(function lagSim() { const L = root.location; if (!root.ARENA_DEV || !L) return; const q = new URLSearchParams(L.search), lg = q.get('lag'); if (!lg && !q.get('loss')) return;
  const [a, b] = String(lg || '0').split('-').map(Number), lo = a || 0, hi = b || lo, loss = (+q.get('loss') || 0) / 100; root.__lagSim = { lo, hi, loss, sent: 0, dropped: 0 };
  const wrap = (C, codeArg) => { const o = C.prototype.send; C.prototype.send = function (...args) { const m = args[codeArg ? 1 : 0]; root.__lagSim.sent++;
    if (m && (m.k === 'f' || m.k === 'h') && Math.random() < loss) { root.__lagSim.dropped++; return true; } setTimeout(() => o.apply(this, args), lo + Math.random() * (hi - lo)); return true; }; };
  wrap(PeerTransport); wrap(RelayTransport); wrap(PeerHub, 1); wrap(RelayHub, 1); })();

const api = { validCmds, deviceSecret, hex32, FRIEND_RE, friendCode, PeerHub, RelayHub, makeHub, HubChannel, Lockstep, PeerTransport, RelayTransport, makeTransport, code5, relayUrl, DELAY, MAX_DELAY, pickDelay, HASH_EVERY, PROTO };
if (typeof module !== 'undefined') module.exports = api; else root.ArenaNet = api;
})(this);
