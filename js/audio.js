// Arena Sandbox audio + haptics. Sounds and music by xKronos (contrib-edi), synthesized from scratch.
// Files are loaded with XHR (works for file:// in tests and the in-app asset origin), decoded with Web Audio,
// music loops gaplessly with an AudioBufferSourceNode (loop = true).
(function (root) {
'use strict';
const SFX = ['arrow_impact', 'arrow_shot', 'cannon', 'crown', 'defeat', 'deploy', 'energy_tick', 'fireball', 'fireball_cast', 'fireball_explode',
  'footstep_01', 'footstep_02', 'footsteps_run', 'freeze', 'lightning_storm', 'lightning_strike', 'melee_hit_01', 'melee_hit_02', 'melee_hit_03',
  'overtime_sting', 'tower_destroy', 'tower_hit', 'ui_back', 'ui_confirm', 'ui_error', 'ui_tap', 'victory',
  'rotor_loop', 'drone_buzz_loop', 'tank_tread_loop', 'turret_servo_loop', 'bike_engine_loop', 'jet_flyby', 'turret_servo', 'mech_stomp_01', 'mech_stomp_02', 'ui_friend_added', 'ui_invite_received', 'ui_match_found'];
const MUSIC = ['battle_loop', 'menu_loop'];
// v1.2 loudness match: per-file gain to a common -12 dBFS short-term RMS (50 ms window), never past -1 dBFS peak (tools measured with ffmpeg)
const NORM = {"arrow_impact": 0.802, "arrow_shot": 1.684, "cannon": 0.659, "crown": 1.048, "defeat": 0.86, "deploy": 0.94, "energy_tick": 1.959, "fireball": 0.8, "fireball_cast": 1.719, "fireball_explode": 0.785, "footstep_01": 1.55, "footstep_02": 1.571, "footsteps_run": 1.791, "freeze": 1.341, "lightning_storm": 0.864, "lightning_strike": 0.843, "melee_hit_01": 0.931, "melee_hit_02": 0.878, "melee_hit_03": 0.878, "overtime_sting": 1.008, "tower_destroy": 0.732, "tower_hit": 0.894, "ui_back": 1.631, "ui_confirm": 1.641, "ui_error": 1.68, "ui_tap": 1.088, "victory": 0.96};
const store = { get(k, d) { try { const v = localStorage.getItem('as_' + k); return v === null ? d : v === '1'; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('as_' + k, v ? '1' : '0'); } catch (e) { } } };
let ctx = null, master, sfxBus, musicBus, voices = 0, wantMusic = null, curMusic = null, curSrc = null, curGain = null;
const bufs = {}, loading = {}, last = {};
// iOS Safari cannot decode Ogg Vorbis everywhere: use the AAC (.m4a) copies there
const EXT = (() => { try { const a = root.document && root.document.createElement('audio'); return a && a.canPlayType && a.canPlayType('audio/ogg; codecs="vorbis"') ? '.ogg' : '.m4a'; } catch (e) { return '.ogg'; } })();
const A = { muted: store.get('muted', false), musicOn: store.get('music', true), hapticsOn: store.get('haptics', true), ready: false };
function load(name) {
  if (bufs[name] || loading[name] || !ctx) return; loading[name] = true;
  const x = new XMLHttpRequest(); x.open('GET', 'audio/' + name + EXT); x.responseType = 'arraybuffer';
  x.onload = () => { if (!x.response || (x.status && x.status !== 200 && x.status !== 0)) return; ctx.decodeAudioData(x.response, b => { bufs[name] = b; if (name === wantMusic) startMusic(name); }, () => { }); };
  x.onerror = () => { }; try { x.send(); } catch (e) { }
}
function unlock() {
  if (!ctx) { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return; try { ctx = new AC(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = A.muted ? 0 : 1;
    // gentle bus limiter so stacked explosions don't clip or jump in level
    try { const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 6; lim.attack.value = .003; lim.release.value = .2; master.connect(lim); lim.connect(ctx.destination); } catch (e) { master.connect(ctx.destination); }
    sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = A.musicOn ? 0.5 : 0; musicBus.connect(master);
    MUSIC.forEach(load); SFX.forEach(load); A.ready = true; }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') { const p = ctx.resume(); if (p && p.catch) p.catch(() => { }); }
  if (!A.primed) { A.primed = true; try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } catch (e) { } } // iOS: a silent buffer inside the first gesture unlocks output
}
// iOS 17+: play game audio even with the ring/silent switch set to ring (like other games); ignored elsewhere
try { if (root.navigator && root.navigator.audioSession) root.navigator.audioSession.type = 'playback'; } catch (e) { }
// opts: vol, rate, gap (min seconds between starts of this sound), jitter (pitch +/-)
function play(name, o = {}) {
  if (!ctx || A.muted) return; const b = bufs[name]; if (!b) return;
  const now = ctx.currentTime, gap = o.gap == null ? 0.06 : o.gap; if (last[name] != null && now - last[name] < gap) return;
  if (voices >= 14 && !o.force) return; last[name] = now;
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = (o.rate || 1) * (1 + ((Math.random() * 2 - 1) * (o.jitter == null ? 0.04 : o.jitter)));
  const g = ctx.createGain(); g.gain.value = (o.vol == null ? 1 : o.vol) * (NORM[name] || 1); s.connect(g); g.connect(sfxBus);
  voices++; s.onended = () => { voices--; g.disconnect(); }; s.start();
}
// positional-ish unit loops (rotors, engines): key -> { src, gain }; the UI decides which few are audible and how loud
const loops = new Map();
function loop(key, name, gain, rate) {
  if (!ctx || !bufs[name]) return; let L = loops.get(key);
  if (!L) { const s = ctx.createBufferSource(); s.buffer = bufs[name]; s.loop = true; s.loopStart = 0; s.loopEnd = bufs[name].duration; s.playbackRate.value = rate || 1;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); s.connect(g); g.connect(sfxBus); s.start(0, Math.random() * bufs[name].duration); L = { s, g, name }; loops.set(key, L); }
  L.g.gain.setTargetAtTime(A.muted ? 0 : gain * (NORM[name] || 1), ctx.currentTime, .06);
}
function loopStop(key) { const L = loops.get(key); if (!L || !ctx) return; loops.delete(key); const t = ctx.currentTime; L.g.gain.setTargetAtTime(0, t, .03); try { L.s.stop(t + .12); } catch (e) { } setTimeout(() => { try { L.g.disconnect(); } catch (e) { } }, 300); }
function loopKeys() { return [...loops.keys()]; }
function startMusic(name) {
  if (!ctx || !bufs[name] || curMusic === name) return;
  stopMusic(0.6); const s = ctx.createBufferSource(); s.buffer = bufs[name]; s.loop = true;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.8);
  s.connect(g); g.connect(musicBus); s.start(); curSrc = s; curGain = g; curMusic = name;
}
function stopMusic(fade = 0.4) { if (!curSrc || !ctx) return; const s = curSrc, g = curGain; g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(g.gain.value, ctx.currentTime); g.gain.linearRampToValueAtTime(0, ctx.currentTime + fade); try { s.stop(ctx.currentTime + fade + 0.05); } catch (e) { } curSrc = null; curMusic = null; }
function music(name) { wantMusic = name; if (!name) { stopMusic(); return; } if (bufs[name]) startMusic(name); else load(name); }
function duck(sec = 2.5) { if (!ctx || !musicBus || !A.musicOn) return; const t = ctx.currentTime; musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(0.35, t); musicBus.gain.linearRampToValueAtTime(0.5, t + sec); }
function setMuted(m) { A.muted = !!m; store.set('muted', A.muted); if (master) master.gain.value = A.muted ? 0 : 1; }
function setMusic(m) { A.musicOn = !!m; store.set('music', A.musicOn); if (musicBus) { musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.setValueAtTime(A.musicOn ? 0.5 : 0, ctx.currentTime); } } // cancel any duck ramp, or it would bring muted music back
function setHaptics(m) { A.hapticsOn = !!m; store.set('haptics', A.hapticsOn); }
// kind: 0 light tick, 1 medium, 2 heavy
function haptic(kind = 0) { if (!A.hapticsOn) return; try { if (root.ArenaHaptics && root.ArenaHaptics.tap) root.ArenaHaptics.tap(kind); else if (root.navigator && navigator.vibrate) navigator.vibrate(kind === 2 ? 35 : kind === 1 ? 18 : 8); } catch (e) { } }
function suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); }
function stopAllLoops() { for (const k of [...loops.keys()]) loopStop(k); }
function resume() { if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) { const p = ctx.resume(); if (p && p.catch) p.catch(() => { }); } }
['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach(ev => root.addEventListener && root.addEventListener(ev, unlock, { passive: true, capture: true }));
if (root.document) root.document.addEventListener('visibilitychange', () => { if (root.document.hidden) suspend(); else resume(); });
Object.assign(A, { stopAllLoops, loop, loopStop, loopKeys, play, music, duck, setMuted, setMusic, setHaptics, haptic, unlock, suspend, resume, SFX, MUSIC, _bufs: bufs });
root.ArenaAudio = A;
})(this);
