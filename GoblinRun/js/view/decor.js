// Dresses a floor from its seed: the same floor always gets the same torches, props, plants and creatures.
import { DIRS, rng, seedOf } from './util.js';

const PROPS = [ // [sheet cell, height, tint, weight]
  { s: ['civilized', 6, 23], h: .42, w: 3 }, { s: ['civilized', 4, 35], h: .3, w: 2 }, { s: ['civilized', 5, 15], h: .36, w: 2 },
  { s: ['natural', 13, 15], h: .24, w: 3 }, { s: ['natural', 1, 15], h: .2, w: 3 }, { s: ['natural', 7, 15], h: .18, w: 2 },
];
const POT_TINTS = ['#cc8e4c', '#b24f2d', '#929992', '#a26134'];
const PLANTS = [ // sway: how much it bends; grow: the frames it grows through
  { k: 'fern', f: [[14, 11]], h: .33, sway: .7 }, { k: 'fern', f: [[16, 11]], h: .36, sway: .9 }, { k: 'fern', f: [[13, 11]], h: .32, sway: .8 },
  { k: 'bush', grow: 1, f: [[13, 13], [14, 13], [15, 13], [16, 13], [17, 13], [18, 13]], h: .34, sway: .25 },
  { k: 'sprout', grow: 1, f: [[11, 3], [12, 3], [9, 3], [10, 3]], h: .26, sway: .4 }, { k: 'mushroom', h: .22, sway: .15 }, { k: 'mushroom', h: .18, sway: .15 },
];

export function decorate(grid, floor, seed) {
  const R = rng(seedOf(seed, floor.n, floor.w, 'decor')), pick = a => a[R() * a.length | 0], shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const things = floor.things || [], busy = new Set(things.map(t => t.x + t.y * 64)), free = (x, y) => !grid.solid(x, y) && !busy.has(x + y * 64);
  const roomAt = (x, y) => (floor.rooms || []).find(r => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
  const out = { torches: [], props: [], pots: [], plants: [], critters: [], drips: [], eyes: [], lights: [] }, faces = [], cells = [];
  for (let y = 0; y < floor.h; y++) for (let x = 0; x < floor.w; x++) if (!grid.solid(x, y)) {
    if (free(x, y)) cells.push([x, y]);
    DIRS.forEach(([i, j], d) => { if (!things.some(t => t.kind === 'door' && t.x === x && t.y === y) && grid.solid(x + i, y + j)) faces.push({ x, y, d, i, j, room: roomAt(x, y), at: R() }); });
  }
  shuffle(faces); shuffle(cells);
  const near = (list, x, y, r) => list.some(o => Math.hypot(o.x - x, o.y - y) < r), wallPos = (f, off, side = 0) => ({ x: f.x + .5 + f.i * off + Math.abs(f.j) * side, y: f.y + .5 + f.j * off + Math.abs(f.i) * side });
  const face = f => [f.x + f.i, f.y + f.j, f.i ? 0 : 1];

  // Torches: first one for every room, then wherever it is still dark, but never everywhere.
  const max = Math.min(13, Math.round(cells.length / 6)), torch = f => { const p = wallPos(f, .37); out.torches.push({ ...p, face: face(f), ph: R() * 9, cell: f }); f.used = 1; };
  for (const r of floor.rooms || []) { if (r.kind === 'camp') continue; const f = faces.find(f => f.room === r && !near(out.torches, f.x + .5, f.y + .5, 2)); if (f) torch(f); }
  for (const f of faces) if (out.torches.length < max && !near(out.torches, f.x + .5, f.y + .5, 3.1)) torch(f);

  // Room corners collect pots, barrels, sacks and bones.
  const take = f => { f.used = 1; };
  for (const [x, y] of cells) {
    const r = roomAt(x, y), wx = grid.solid(x - 1, y) ? -1 : grid.solid(x + 1, y) ? 1 : 0, wy = grid.solid(x, y - 1) ? -1 : grid.solid(x, y + 1) ? 1 : 0;
    if (!r || !wx || !wy) continue;
    const px = x + .5 + wx * .3, py = y + .5 + wy * .3, roll = R();
    if (roll < .5) { const n = 1 + (R() * 2.4 | 0); for (let i = 0; i < n; i++) out.pots.push({ x: px - wx * (i === 1 ? .34 : i === 2 ? .04 : 0), y: py - wy * (i === 2 ? .32 : 0), h: .2 + R() * .1, tint: pick(POT_TINTS) }); }
    else if (roll < .85) { let t = R() * 15; const p = PROPS.find(q => (t -= q.w) < 0) || PROPS[0]; out.props.push({ x: px, y: py, h: p.h, s: p.s }); }
  }
  for (const f of faces) if (out.pots.length < 4 && f.room && free(f.x, f.y) && !f.used) { const p = wallPos(f, .32, R() * .4 - .2); out.pots.push({ ...p, h: .24, tint: pick(POT_TINTS) }); take(f); }

  // Hangings in rooms, webs in high corners.
  let n = 0;
  for (const f of faces) if (f.room && !f.used && n < (floor.rooms || []).length + 2 && R() < (f.room.kind === 'king' ? .9 : .3)) { out.props.push({ ...wallPos(f, .44), face: face(f), el: .36, h: .46, s: ['civilized', f.room.kind === 'king' ? 26 : pick([19, 25, 18]), 33], hang: 1 }); f.used = 1; n++; }
  n = 0;
  for (const f of faces) if (!f.used && n < 4 && R() < .4) { out.props.push({ ...wallPos(f, .4, .3), el: .8, h: .19, web: 1 }); n++; }

  // Plants along the foot of the walls, vines from the ceiling.
  n = 0;
  for (const f of faces) if (n < cells.length / 5 && free(f.x, f.y) && R() < .5) {
    const p = PLANTS[R() * PLANTS.length | 0], q = wallPos(f, .33, R() * .6 - .3); if (near(out.pots, q.x, q.y, .25) || near(out.props, q.x, q.y, .25)) continue;
    out.plants.push({ ...q, kind: p.k, f: p.f, grow: p.grow, sway: p.sway, h: p.h * (.85 + R() * .3), ph: R() * 20, v: R() * 2 | 0 }); n++;
  }
  n = 0;
  for (const f of faces) if (n < 5 && !f.used && R() < .35) { const v = R() * 2 | 0, h = v ? .3 : .42; out.plants.push({ ...wallPos(f, .4, R() * .5 - .25), kind: 'vine', h, el: 1 - h, sway: 1, ph: R() * 20, v }); n++; }

  // Creatures keep apart, so there is one to notice every few steps.
  const along = f => { const tx = Math.abs(f.j), ty = Math.abs(f.i), s = R() < .5 ? 1 : -1, far = free(f.x + tx * s, f.y + ty * s) && grid.solid(f.x + tx * s + f.i, f.y + ty * s + f.j) && !grid.door(f.x + tx * s, f.y + ty * s) ? 1.2 : .6, a = wallPos(f, .36, 0); return { a: [a.x - tx * s * .3, a.y - ty * s * .3], b: [a.x + tx * s * (far - .3), a.y + ty * s * (far - .3)], hole: [f.x + .5 + f.i * .47 - tx * s * .3, f.y + .5 + f.j * .47 - ty * s * .3], face: face(f) }; };
  const want = ['rat', 'spider', 'bat', 'snail', 'snake', 'rat', 'spider', 'rat', 'bat', 'snail'];
  for (const f of faces) {
    if (!want.length) break; if (f.used || !free(f.x, f.y) || near(out.critters, f.x + .5, f.y + .5, 1.9)) continue;
    const kind = want.shift(), c = { kind, ph: R() * 20, x: f.x + .5, y: f.y + .5 };
    if (kind === 'spider') Object.assign(c, wallPos(f, .3, R() * .5 - .25)); else if (kind !== 'bat') Object.assign(c, along(f), { x: 0, y: 0 });
    if (c.a) { c.x = c.a[0]; c.y = c.a[1]; }
    out.critters.push(c);
  }
  for (const [x, y] of cells) { if (out.drips.length < 3 && !near(out.drips, x, y, 3)) out.drips.push({ x: x + .3 + R() * .4, y: y + .3 + R() * .4, t: R() * 5 }); }
  for (const f of faces) if (out.eyes.length < 5 && free(f.x, f.y) && !near(out.torches, f.x + .5, f.y + .5, 1.6) && !near(out.eyes, f.x, f.y, 3)) out.eyes.push({ ...wallPos(f, .3, R() * .4 - .2), el: .05 + R() * .35, ph: R() * 20 });
  return out;
}
