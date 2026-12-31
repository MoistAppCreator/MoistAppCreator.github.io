// Small helpers: escaping, sprites as CSS backgrounds, pixel lettering, tooltips' item blocks.
import * as Sprites from '../sprites.js';

export const $ = (q, r = document) => r.querySelector(q);
export const $$ = (q, r = document) => [...r.querySelectorAll(q)];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export function node(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

export const RARE = ['#a26134', '#929992', '#f3e2b1', '#5fb7f3', '#f7c439'];
export const TIER = ['Poor', 'Normal', 'Expert', 'Masterwork', 'Legendary'];

// Named pictures: [sheet, col, row, tint]
export const ART = {
  str: ['icons', 3, 15], spd: ['icons', 0, 2, '#cc8e4c'], gold: ['gems', 1, 1], bag: ['tools', 2, 5], menu: ['tools', 5, 5],
  fxstr: ['icons', 2, 1], fxmag: ['icons', 6, 1, '#5fb7f3'], fxslow: ['icons', 3, 2], fxstun: ['icons', 18, 9],
  fwd: ['icons', 4, 4], back: ['icons', 5, 5], left: ['icons', 4, 5], right: ['icons', 5, 4], you: ['people', 7, 4], skull: ['icons', 10, 7],
  fist: ['icons', 2, 1], bare: ['clothing', 0, 5, '#4e374e'], bones: ['icons', 8, 7], agl: ['icons', 2, 2], hth: ['icons', 9, 9],
  crown: ['clothing', 14, 0], star: ['icons', 18, 9], camp: ['misc', 1, 0], door: ['civilized', 30, 1], doorOpen: ['civilized', 31, 1], den: ['civilized', 25, 1],
  chest: ['civilized', 3, 25], stairs: ['natural', 1, 12], shop: ['creatures', 0, 18],
  goblin: ['creatures', 0, 18], knife: ['creatures', 1, 18], axe: ['creatures', 2, 18], brute: ['creatures', 3, 18],
};
// The icon sheet has no turn arrow, so these two are ours.
const TURN = ['..........', '...#......', '..##......', '.#######..', '.########.', '..##...###', '...#....##', '........##', '.......###', '..........'];

const urls = new Map();
export function url(key, tint) {
  const id = key + ',' + (tint || ''); if (urls.has(id)) return urls.get(id);
  let c = document.createElement('canvas'); c.width = c.height = 10; const g = c.getContext('2d');
  if (key === 'turnL' || key === 'turnR') {
    g.fillStyle = tint || '#f3e2b1';
    TURN.forEach((r, y) => [...r].forEach((p, x) => p === '#' && g.fillRect(key === 'turnL' ? x : 9 - x, y, 1, 1)));
  } else {
    const [s, x, y, t] = Array.isArray(key) ? key : ART[key];
    try { g.drawImage(Sprites.get(s, x, y, tint || t || undefined), 0, 0); } catch { /* a missing sprite stays blank */ }
    if (key === 'spd') g.clearRect(0, 0, 4, 4); // winged boot without its "plus" mark
  }
  const u = c.toDataURL(); urls.set(id, u); return u;
}
export const ic = (key, s = 3, tint, cls = '') => `<i class="ic ${cls}" style="--s:${s};background-image:url(${url(key, tint)})"></i>`;
export const itemIc = (d, s, cls) => ic(d.spr, s, d.tint, cls);

/* ---------- lettering: titles drawn as pixels, kept as pictures so page copies are cheap ---------- */
// 5x7 capitals, one hex byte per column, lowest bit at the top.
const FONT = { A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A',
  H: '7F0808087F', I: '417F41', K: '7F08142241', L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906',
  R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', Y: '0708700807', ' ': '000000' };
// The title alphabet: 9x11, heavy, with goblin eyes (e) looking out of the O.
const BIG = {
  G: '..######.|.########|####..###|###......|###......|###.#####|###..####|###...###|####..###|.########|..####.##',
  O: '#.......#|##.###.##|.#######.|####.####|###...###|##e...e##|###...###|####.####|.#######.|..#####..|...###...',
  B: '#######..|########.|.###..###|.###..###|.######..|.#######.|.###..###|.###..###|.###..###|########.|#######..',
  L: '#####...|.###....|.###....|.###....|.###....|.###....|.###....|.###...#|.###..##|########|#######.',
  I: '#####|#####|.###.|.###.|.###.|.###.|.###.|.###.|.###.|#####|#####',
  N: '###...###|####..###|####...##|#####..##|#####..##|##.###.##|##.###.##|##..#####|##...####|###..####|###...##.',
  R: '#######..|########.|.###..###|.###..###|.###..###|.######..|.#####...|.###.##..|.###.###.|####..###|####...##',
  U: '####.####|###...###|###...###|###...###|###...###|###...###|###...###|###...###|####.####|.#######.|..#####..' };
const glyph = (ch, big) => big ? BIG[ch].split('|') : (() => {
  const cols = (FONT[ch] || FONT[' ']).match(/../g).map(h => parseInt(h, 16));
  return Array.from({ length: 7 }, (_, y) => cols.map(c => c >> y & 1 ? '#' : '.').join('')); })();
const INK = { ink: '#331b0b', first: '#ae3737', eye: '#ae3737', lo: '#cc8e4c' };
const CREAM = { ink: '#f7c439', hi: '#f3e2b1', lo: '#714e34', line: '#21110b' };
const words = new Map();
function lettering(text, big, onDesk) {
  const id = text + big + onDesk; if (words.has(id)) return words.get(id);
  const o = onDesk ? CREAM : INK, gs = [...text].map(c => glyph(c, big)), H = gs[0].length + 3, W = gs.reduce((a, g) => a + g[0].length + 1, 2);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const pass = (dx, dy, fn) => { let x = 1; gs.forEach((gl, n) => { gl.forEach((row, y) => [...row].forEach((v, i) => { if (v !== '.') { g.fillStyle = fn(v, y, n, gl, i); g.fillRect(x + i + dx, 1 + y + dy, 1, 1); } })); x += gl[0].length + 1; }); };
  if (o.line) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, 2], [0, 2]]) pass(a, b, () => o.line);
  pass(0, 1, () => o.lo);
  pass(0, 0, (v, y, n, gl, i) => v === 'e' ? o.eye : o.hi && (y === 0 || gl[y - 1][i] === '.') ? o.hi : n === 0 && o.first ? o.first : o.ink);
  const r = { u: c.toDataURL(), W, H }; words.set(id, r); return r;
}
export function heading(title, { big = false, desk = false } = {}) {
  const parts = big || title.length > 11 ? title.split(' ') : [title];
  return `<h1 class="${big ? 'ttl' : 'hd'}" aria-label="${esc(title)}">${parts.map(w => { const l = lettering(w, big, desk);
    return `<i class="word" style="--w:${l.W};--h:${l.H};background-image:url(${l.u})"></i>`; }).join('')}</h1>`;
}

/* ---------- item blocks shared by tips, bag, loot and shop ---------- */
export const statLine = d => (d.rows || []).map(([a, b]) => `${esc(a)} ${esc(b)}`).join(', ');
export const statRows = d => `<dl class="rows">${(d.rows || []).map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
export const itemTip = (d, extra = '') => `<b style="color:${RARE[d.rare || 0]}">${esc(d.name)}</b>${d.desc ? `<p>${esc(d.desc)}</p>` : ''}${d.rows?.length ? `<p>${statLine(d)}</p>` : ''}${extra ? `<p class="how">${extra}</p>` : ''}`;
// Two columns, what you have beside what you found. Better and worse are arrows as well as colours.
export function comparison(cmp, describe, words = ['You have', 'You found']) {
  if (!cmp) return '';
  const isItem = x => x && typeof x === 'object';
  const col = (x, label) => { const d = isItem(x) ? (x.spr ? x : describe(x)) : null;
    return `<th scope="col"><small>${label}</small>${d ? itemIc(d, 3, 'dark') : ''}<span>${d ? esc(d.name) : 'Nothing'}</span></th>`; };
  return `<table class="cmp"><thead><tr><td></td>${col(cmp.now, words[0])}${col(cmp.next, words[1])}</tr></thead><tbody>${cmp.rows.map(r =>
    `<tr><th scope="row">${esc(r.label)}</th><td>${esc(r.now ?? '-')}</td><td class="${r.better > 0 ? 'up' : r.better < 0 ? 'down' : ''}">${esc(r.next ?? '-')}${r.better ? `<i role="img" aria-label="${r.better > 0 ? 'better' : 'worse'}"></i>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

/* ---------- textures: generated, not downloaded ---------- */
function grain(w, h, f) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); let n = 7;
  const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = f(x, y, rnd()); g.fillRect(x, y, 1, 1); }
  return `url(${c.toDataURL()})`;
}
export function textures(el) {
  el.style.setProperty('--leather', grain(32, 32, (x, y, r) => r < .1 ? '#4b2a18' : r > .92 ? '#6b4128' : '#5a3520'));
}
