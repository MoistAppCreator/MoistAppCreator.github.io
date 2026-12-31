// Pixel art as {w, h, m, c}: m is 0 empty, 1 art, 2 dark outline; c is the colour. Sizes include a one-pixel margin for the outline.
import * as Sprites from '../sprites.js';
import { rgb, hash } from './util.js';

export function outline(w, h, col) {
  const W = w + 2, H = h + 2, m = new Uint8Array(W * H), c = new Uint32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (col[y * w + x]) { const i = (y + 1) * W + x + 1; m[i] = 1; c[i] = col[y * w + x]; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x] !== 1)
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!i || !j) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X] === 1) m[y * W + x] = 2; }
  return { w: W, h: H, m, c };
}
const cache = new Map();
function cell(sheet, c, r, tint) {
  const d = new Uint32Array(Sprites.get(sheet, c, r, tint).getContext('2d').getImageData(0, 0, 10, 10).data.buffer), col = new Uint32Array(100);
  for (let i = 0; i < 100; i++) if (d[i] >>> 24 > 99) col[i] = d[i];
  return col;
}
export function spr(sheet, c, r, tint) {
  const k = `${sheet},${c},${r},${tint || ''}`;
  let s = cache.get(k); if (!s) cache.set(k, s = outline(10, 10, cell(sheet, c, r, tint)));
  return s;
}

const INK = { Y: '#f7c439', W: '#f3e2b1', O: '#ff880b', R: '#ff5036', B: '#714e34', G: '#929992', g: '#35b23a', l: '#4dd464', d: '#22561f', p: '#e05ad1', b: '#5fb7f3', s: '#6a5850', S: '#929992', k: '#21110b', t: '#cc8e4c', n: '#a26134', K: '#140a08', c: '#ae3737', P: '#bec4bb' };
const text = rows => { const w = Math.max(...rows.map(r => r.length)), col = new Uint32Array(w * rows.length); rows.forEach((r, y) => [...r].forEach((ch, x) => { if (INK[ch]) col[y * w + x] = rgb(INK[ch]); })); return outline(w, rows.length, col); };

// The holder sits on the same pixels in every frame; only the flame moves.
export const FLAMES = [
  ['...Y......', '...YY.....', '...YWY....', '...YWWO...', '...OYYO...', '....RO....', '...GGGG...', '....BB....', '....BB....', '....BB....'],
  ['.....Y....', '...YY.....', '..OYY.....', '..OYWY....', '..OWWYO...', '...RYO....', '...GGGG...', '....BB....', '....BB....', '....BB....'],
  ['..........', '....YY....', '...YYY....', '..OYWYO...', '..RYWWO...', '...OYO....', '...GGGG...', '....BB....', '....BB....', '....BB....'],
].map(text);
export const CAMP = [
  ['.....Y......', '.....YY.....', '...Y.YWY....', '...YYYWYO...', '..OYWWWYO...', '..OYWWWWYO..', '..RYYWWYYR..', '..RROYYORR..', '.BBRROORBB..', 'BnnBBBBBBnnB', '.BBnnnnnnBB.', 'BnBB....BBnB'],
  ['......Y.....', '....Y.Y.....', '....YYYY....', '...OYWYY.Y..', '..OYYWWYYO..', '..OYWWWWYO..', '..RYWWWYYR..', '..ROYYYOOR..', '.BBRROORBB..', 'BnnBBBBBBnnB', '.BBnnnnnnBB.', 'BnBB....BBnB'],
  ['............', '...Y..Y.....', '...YY.YY....', '....YYWYY...', '...OYWWYO...', '..OYWWWYYO..', '..RYYWWWYR..', '..RROYYYOR..', '.BBRROORBB..', 'BnnBBBBBBnnB', '.BBnnnnnnBB.', 'BnBB....BBnB'],
].map(text);
export const EYES = text(['..........', 'YY..YY....', 'YY..YY....']);
export const EYES_HALF = text(['..........', '..........', 'YY..YY....']);
export const HOLE = text(['..KKK..', '.KKKKK.', 'KKKKKKK', 'KKKKKKK']);
export const MUSHROOMS = [
  ['...bbb....', '..bbWbb...', '..bbbbb...', '....W.....', 'bb..W..bbb', '.W..W...W.'],
  ['...bbb....', '..bWbbb...', '..bbbbb...', '....W.....', '.bb.W..bb.', '..W.W..W..'],
].map(text);
export const VINES = [
  ['.g..d.', '.g..g.', 'lg..g.', '.g.lg.', '.gl.g.', '.g..gl', 'lg..g.', '.g..g.', '.gl.d.', '.g.ld.', '.d....', 'ld....', '.d....', '.d....'],
  ['..g..', '.lg..', '..gl.', '..g..', '.lg..', '..g..', '..gl.', '..d..', '.ld..', '..d..', '..d..'],
].map(text);
export const WEB = text(['s.s..s..s', '.sssssss.', 'ss.s.s...', '.ssss....', 's.s.s....', '.s.s.....', 's.s......', '.s.......', 's........']);

// Arches for the way in (daylight) and the way down (steps fading into the dark).
function arch(inside) {
  const w = 18, h = 19, col = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = x - 8.5, r = Math.hypot(cx, Math.min(0, y - 8)), i = y * w + x;
    if (r > 8.7) continue;
    if (r > 6) { const joint = y > 8 ? (y % 3 === 2) : (Math.atan2(y - 8, cx) * 3.2 + 30) % 1 < .2; col[i] = rgb(joint ? '#4e374e' : r > 7.8 ? '#7e7a74' : hash(x, y) > .7 ? '#929992' : '#bec4bb'); }
    else col[i] = rgb(inside(cx, y, x));
  }
  return outline(w, h, col);
}
export const buildArches = () => ({
  entrance: [0, 1].map(f => arch((cx, y) => {
    if (y > 15) return (y + cx * .5) % 3 < 1 ? '#a26134' : '#cc8e4c';
    if (y > 12.4 + Math.cos(cx * .6) * 1.4) return hash(cx * 2, y, f) > .7 ? '#4dd464' : '#35b23a';
    const s = Math.hypot(cx - 2, y - 5); return s < 2 ? '#fff6d0' : s < 3.4 + f * .5 ? '#f7e39a' : y < 7 ? '#8fd0f3' : '#c4e8f0';
  })),
  stairs: [arch((cx, y) => {
    const st = (18 - y) / 3 | 0, lip = (18 - y) % 3 === 2, half = 6 - st * .75; // each step further down is narrower and darker
    if (y < 5 || Math.abs(cx) > half) return y > 4 && Math.abs(cx) < half + 1.2 ? '#21110b' : '#140a08';
    return (lip ? ['#f3e2b1', '#bec4bb', '#7e7a74', '#4e374e', '#331b0b'] : ['#929992', '#6a5850', '#4e374e', '#2e2823', '#21110b'])[Math.min(4, st)];
  })],
});

// Copies the pixels of a sheet cell into a larger picture.
const paste = (col, w, src, ox, oy, from = 0, to = 10) => { for (let y = from; y < to; y++) for (let x = 0; x < 10; x++) { const c = src[y * 10 + x]; if (c) col[(y + oy) * w + x + ox] = c; } };
// The shopkeeper: a friendly goblin with a hat behind a striped stall.
export function buildShop() {
  return [0, 1].map(f => {
    const w = 22, h = 20, col = new Uint32Array(w * h), put = (x, y, c) => { col[y * w + x] = rgb(c); };
    for (let y = 5; y < 14; y++) { put(1, y, '#714e34'); put(20, y, '#714e34'); }
    paste(col, w, cell('creatures', 2, 18, '#7be08a'), 6, 5 + f);
    for (let x = 9; x < 14; x++) put(x, 6 + f, '#e05ad1'); for (let x = 10; x < 13; x++) put(x, 5 + f, '#e05ad1'); put(12, 4 + f, '#f7c439');
    for (let y = 0; y < 5; y++) for (let x = 0; x < 22; x++) if (y < 4 ? x >= 2 - y / 2 && x <= 19 + y / 2 : (x >> 1) % 2 === 0) put(x, y, (x >> 1) % 2 ? '#f3e2b1' : '#cf4a3c');
    for (let y = 14; y < 20; y++) for (let x = 0; x < 22; x++) if (y < 18 || x < 3 || x > 18) put(x, y, y === 14 ? '#cc8e4c' : x % 4 === 3 ? '#331b0b' : '#714e34');
    [[3, '#ff5036'], [6, '#5fb7f3'], [16, '#f7c439'], [18, '#4dd464']].forEach(([x, c]) => { put(x, 13, c); put(x + 1, 13, c); put(x, 12, c); put(x + 1, 12, c); put(x, 11, '#f3e2b1'); });
    return outline(w, h, col);
  });
}

export const KINDS = {
  Normal: { tint: '#4dd464', pose: 0, rate: 5, h: .47 }, Fast: { tint: '#ff880b', pose: 0, rate: 9, h: .43 }, Tough: { tint: '#ff5036', pose: 1, rate: 4, h: .53 },
  Slow: { tint: '#bec4bb', pose: 3, rate: 1.8, h: .49 }, Slimy: { tint: '#5fb7f3', pose: 2, attack: 1, rate: 4, h: .44, squash: 1 }, Dumb: { tint: '#e05ad1', pose: 2, attack: 1, rate: 3.2, h: .49, tilt: 1.8 },
  King: { tint: '#35b23a', pose: 1, rate: 2.6, h: .64 },
};
let king;
// One held pose per kind; only the unarmed kinds have another one, for the moment of attack.
export function goblin(kind, attacking) {
  const k = KINDS[kind] || KINDS.Normal;
  if (kind !== 'King') return spr('creatures', attacking && k.attack !== undefined ? k.attack : k.pose, 18, k.tint);
  if (!king) {
    const w = 10, col = new Uint32Array(w * 13), g = cell('creatures', 1, 18, k.tint), cr = cell('clothing', 15, 0);
    paste(col, w, g, 0, 3);
    for (let y = 3; y < 7; y++) for (let x = 0; x < 9; x++) if (cr[y * 10 + x]) col[(y - 2) * w + x + 1] = y === 5 && x === 4 ? rgb('#ff5036') : rgb('#f7c439');
    for (let x = 3; x < 8; x++) col[4 * w + x] = rgb(x === 5 ? '#ff5036' : '#ffd95e');
    king = outline(w, 13, col);
  }
  return king;
}

// Weapon in the player's hand, by type and tier.
const HAND = { dagger: [[2, 1], [1, 1], [5, 1], [4, 1], [12, 1]], sword: [[4, 0], [2, 0], [3, 0], [5, 0], [12, 0]], axe: [[2, 9], [4, 9], [6, 9], [10, 9], [12, 9]], spear: [[9, 5], [3, 5], [8, 5], [5, 5], [2, 5]] };
export const TIER = ['#a26134', '#929992', '#f3e2b1', '#5fb7f3', '#f7c439'];
export const hand = (type, tier = 1) => HAND[type] ? spr('weapons', ...HAND[type][Math.max(0, Math.min(4, tier))], tier === 1 ? '#bec4bb' : undefined) : null;
export const FIST = text(['..tttt..', '.ttttttt', 'tttktktk', 'tttttttt', '.ttttttt', '..ttttt.', '...ttt..', '...ttt..', '...nnn..', '...nnn..']);
