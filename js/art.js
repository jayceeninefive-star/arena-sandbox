// Placeholder original art: flat card icons drawn from simple shapes. If art/cards/<id>.png exists it is used instead.
(function (root) {
const D = root.ArenaData;
const cache = {}, files = {};
function shade(hex, f) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = n >> 8 & 255, b = n & 255; r = Math.round(r * f); g = Math.round(g * f); b = Math.round(b * f); return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`; }
function glyph(c, g, s) { // draw glyph g centered at 0,0 in a box of size s (white)
  c.save(); c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = s * 0.08; c.lineCap = 'round'; c.lineJoin = 'round';
  const P = (pts, fill = true) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x * s, y * s) : c.moveTo(x * s, y * s)); if (fill) { c.closePath(); c.fill(); } else c.stroke(); };
  const O = (x, y, r, fill = true) => { c.beginPath(); c.arc(x * s, y * s, r * s, 0, 7); fill ? c.fill() : c.stroke(); };
  switch (g) {
    case 'shield': P([[-.3, -.32], [.3, -.32], [.3, .02], [0, .36], [-.3, .02]]); break;
    case 'bow': c.beginPath(); c.arc(-.1 * s, 0, .32 * s, -1.2, 1.2); c.stroke(); P([[.12, -.3], [.12, .3]], false); P([[-.28, 0], [.32, 0]], false); break;
    case 'dagger': case 'spear': P([[-.25, .3], [.25, -.3]], false); P([[.25, -.3], [.12, -.26], [.2, -.18]]); if (g === 'spear') O(-.25, .3, .05); break;
    case 'fist': c.beginPath(); c.roundRect(-.26 * s, -.22 * s, .52 * s, .44 * s, .1 * s); c.fill(); break;
    case 'visor': P([[-.28, .3], [-.28, -.1], [0, -.32], [.28, -.1], [.28, .3]]); c.fillStyle = '#0006'; c.fillRect(-.2 * s, -.06 * s, .4 * s, .08 * s); break;
    case 'wing': case 'wings': P([[0, .05], [-.34, -.22], [-.22, .12]]); P([[0, .05], [.34, -.22], [.22, .12]]); O(0, .06, .09); if (g === 'wings') { O(-.22, .26, .05); O(.22, .26, .05); } break;
    case 'blimpg': O(0, -.08, .25); P([[-.1, .2], [.1, .2], [.08, .34], [-.08, .34]]); break;
    case 'skull': O(0, -.06, .25); c.fillRect(-.14 * s, .1 * s, .28 * s, .16 * s); c.fillStyle = '#0007'; O(-.09, -.06, .06); O(.09, -.06, .06); break;
    case 'axe': P([[-.2, .32], [.12, -.2]], false); P([[.02, -.32], [.32, -.12], [.18, .02], [.0, -.12]]); break;
    case 'rock': P([[-.3, .22], [-.24, -.14], [-.04, -.3], [.24, -.18], [.32, .14], [.08, .3]]); break;
    case 'bone': case 'bones': P([[-.22, .22], [.22, -.22]], false); O(-.26, .18, .07); O(-.18, .26, .07); O(.26, -.18, .07); O(.18, -.26, .07); if (g === 'bones') { P([[-.22, -.22], [.22, .22]], false); } break;
    case 'spin': for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0, 0, .26 * s, i * 2.09, i * 2.09 + 1.3); c.stroke(); } O(0, 0, .08); break;
    case 'bomb': O(0, .05, .24); P([[.12, -.16], [.24, -.3]], false); break;
    case 'rifle': P([[-.32, .14], [.32, -.14]], false); c.fillRect(-.3 * s, .08 * s, .14 * s, .14 * s); break;
    case 'flame': P([[0, -.34], [.22, .02], [.16, .26], [0, .32], [-.16, .26], [-.22, .02]]); break;
    case 'lance': P([[-.3, .3], [.3, -.3]], false); P([[.3, -.3], [.1, -.22], [.22, -.1]]); break;
    case 'orb': O(0, 0, .2); c.globalAlpha = .4; O(0, 0, .32); break;
    case 'hammer': P([[-.2, .3], [.1, -.1]], false); c.save(); c.rotate(-.78); c.fillRect(-.1 * s, -.38 * s, .32 * s, .18 * s); c.restore(); break;
    case 'gun': O(-.08, .1, .2); c.fillRect(-.05 * s, -.1 * s, .38 * s, .16 * s); break;
    case 'ash': O(0, 0, .28); c.fillStyle = '#0005'; O(-.1, -.06, .07); O(.12, .08, .06); O(-.02, .16, .05); break;
    case 'pick': c.beginPath(); c.arc(0, .1 * s, .3 * s, -2.6, -.5); c.stroke(); P([[0, -.2], [0, .34]], false); break;
    case 'beam': P([[-.3, .3], [.3, -.3]], false); O(.3, -.3, .08); O(-.3, .3, .1); break;
    case 'flutterg': P([[0, -.05], [-.34, -.2], [-.24, .02], [-.34, .14], [0, .1], [.34, .14], [.24, .02], [.34, -.2]]); break;
    case 'ice': P([[-.28, .26], [-.2, -.2], [.06, -.3], [.28, -.06], [.24, .26]]); break;
    case 'flake': for (let i = 0; i < 3; i++) { const a = i * 1.047; P([[Math.cos(a) * -.32, Math.sin(a) * -.32], [Math.cos(a) * .32, Math.sin(a) * .32]], false); } break;
    case 'coil': c.fillRect(-.06 * s, -.1 * s, .12 * s, .4 * s); O(0, -.18, .14); break;
    case 'tomb': c.beginPath(); c.moveTo(-.2 * s, .3 * s); c.lineTo(-.2 * s, -.1 * s); c.arc(0, -.1 * s, .2 * s, Math.PI, 0); c.lineTo(.2 * s, .3 * s); c.fill(); break;
    case 'siegeg': P([[-.3, -.2], [0, .0], [.3, -.2]], false); P([[0, .32], [0, -.3]], false); break;
    case 'volleyg': for (const dx of [-.18, 0, .18]) { P([[dx, .3], [dx, -.2]], false); P([[dx - .08, -.14], [dx, -.3], [dx + .08, -.14]]); } break;
    case 'bolt': P([[.06, -.34], [-.2, .04], [-.02, .04], [-.08, .34], [.2, -.06], [.02, -.06]]); break;
    case 'comet': O(.12, -.12, .16); c.globalAlpha = .5; P([[-.32, .32], [.02, -.18], [.22, .02]]); break;
    case 'drop': c.beginPath(); c.moveTo(0, -.32 * s); c.quadraticCurveTo(.3 * s, .06 * s, 0, .3 * s); c.quadraticCurveTo(-.3 * s, .06 * s, 0, -.32 * s); c.fill(); break;
    case 'timberg': c.save(); c.rotate(-.3); c.fillRect(-.3 * s, -.11 * s, .56 * s, .22 * s); c.fillStyle = '#0005'; O(.26, 0, .1); c.restore(); break;
    case 'barrel': c.beginPath(); c.ellipse(0, 0, .22 * s, .3 * s, 0, 0, 7); c.fill(); c.fillStyle = '#0005'; c.fillRect(-.22 * s, -.14 * s, .44 * s, .05 * s); c.fillRect(-.22 * s, .1 * s, .44 * s, .05 * s); break;
    default: O(0, 0, .25);
  }
  c.restore();
}
function drawCard(card, w = 120, h = 146) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
  c.fillStyle = shade(card.color, 0.55); c.fillRect(0, 0, w, h);
  c.fillStyle = card.color; c.beginPath(); c.arc(w / 2, h * 0.44, w * 0.36, 0, 7); c.fill();
  c.translate(w / 2, h * 0.44); glyph(c, card.glyph, w * 0.62);
  return cv.toDataURL();
}
const icons = {};
function compose(card, im, w = 120, h = 146) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
  c.fillStyle = shade(card.color, 0.55); c.fillRect(0, 0, w, h);
  c.fillStyle = shade(card.color, 0.8); c.beginPath(); c.arc(w / 2, h * 0.44, w * 0.4, 0, 7); c.fill();
  const s = w * 0.86; c.drawImage(im, (w - s) / 2, h * 0.44 - s / 2, s, s);
  return cv.toDataURL();
}
function artFile(base) { const L = root.ARENA_ART || []; return ['.webp', '.png', '.jpg'].map(e => base + e).find(f => L.indexOf(f) >= 0); }
function cardHtml(card) { // DOM card face; file icons are layered with CSS (canvas export of file images is blocked in WebView)
  const pf = artFile('portraits/' + card.id); // pre-framed portrait (tools/card_portraits.py): centered, common feet baseline, same scale
  if (pf) return `<div class="face hero port" style="background:radial-gradient(circle at 50% 30%, ${shade(card.color, 1.15)} 0, ${shade(card.color, .75)} 45%, ${shade(card.color, .4)} 100%)"><img src="art/${pf}" alt=""></div>`;
  const uf = card.unit && artFile('units/' + card.unit);
  if (uf) return `<div class="face hero" style="background:radial-gradient(circle at 50% 30%, ${shade(card.color, 1.15)} 0, ${shade(card.color, .75)} 45%, ${shade(card.color, .4)} 100%)"><img src="art/${uf}" alt="" style="margin-top:${(-((root.ARENA_ART_TOP || {})[card.unit] || 0) * 150 - 2).toFixed(1)}%"></div>`;
  const sf = (card.type === 'building' && artFile('bld/' + card.unit)) || (card.type === 'spell' && artFile('spells/' + card.id));
  if (sf) return `<div class="face hero obj" style="background:radial-gradient(circle at 50% 35%, ${shade(card.color, 1.15)} 0, ${shade(card.color, .75)} 45%, ${shade(card.color, .4)} 100%)"><img src="art/${sf}" alt=""></div>`;
  if (icons[card.id]) return `<div class="face" style="background:radial-gradient(circle at 50% 44%, ${shade(card.color, .8)} 0 40%, ${shade(card.color, .55)} 41%)"><img src="art/cards/${card.id}.png" alt=""></div>`;
  return `<img src="${cardImg(card)}" alt="">`;
}
function cardImg(card) {
  if (!cache[card.id]) cache[card.id] = drawCard(card);
  return cache[card.id];
}
// probe for optional art files (from the art pack)
function probe(onDone) {
  const list = new Set(root.ARENA_ART || []); const extra = root.ArenaArt.extra; let left = 0; let total = 0; const done = () => { left--; try { root.ArenaArt.onProgress && root.ArenaArt.onProgress(total - left, total); } catch (e) { } if (left <= 0 && onDone) onDone(); };
  D.CARDS.forEach(c => { const f = 'cards/' + c.id + '.png'; if (!list.has(f)) return; left++; const im = new Image(); im.onload = () => { icons[c.id] = im; done(); }; im.onerror = done; im.src = 'art/' + f; });
  list.forEach(f => { if (f.startsWith('cards/') || f.startsWith('units-back/') || f.startsWith('spells/') || f.startsWith('portraits/') || f.startsWith('rb_sty/') || f === 'app_icon.png') return; /* rb_sty: loaded on demand per match (ui.js styLoad) */ const n = f.replace(/\.(png|webp|jpg)$/, ''); left++; const im = new Image(); im.onload = () => { extra[n] = im; done(); }; im.onerror = done; im.src = 'art/' + f; });
  total = left; if (!left && onDone) onDone();
}
root.ArenaArt = { cardImg, cardHtml, glyph, shade, probe, icons, extra: {} };
})(this);
