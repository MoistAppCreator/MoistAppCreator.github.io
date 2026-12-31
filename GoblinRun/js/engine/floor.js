import * as D from './data.js';
import { int, chance, shuffle, weighted } from './rng.js';
import { makeGob, randomKind, rollItem } from './items.js';

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
const key = (x, y) => y * 100 + x;

// ---- queries on a floor
export const isOpen = (f, x, y) => y >= 0 && y < f.h && x >= 0 && x < f.w && f.cells[y][x] === '.';
export const thingAt = (f, x, y) => f.things.find((t) => t.x === x && t.y === y);
export const packAt = (f, x, y) => f.packs.find((p) => p.x === x && p.y === y);
export const blocks = (t) => !!t && !(t.kind === 'door' && t.open);
export const walkable = (f, x, y) => isOpen(f, x, y) && !blocks(thingAt(f, x, y));
const seesThrough = (f, x, y) => { if (!isOpen(f, x, y)) return false; const t = thingAt(f, x, y); return !(t && t.kind === 'door' && !t.open); };
export function sees(f, ax, ay, bx, by) {
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
  for (let i = 1; i < n; i++) {
    const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n);
    if ((x !== ax || y !== ay) && (x !== bx || y !== by) && !seesThrough(f, x, y)) return false;
  }
  return true;
}
// Distances from a cell. pass(x,y) says which cells can be walked.
export function flood(x0, y0, pass) {
  const dist = new Map([[key(x0, y0), 0]]), q = [[x0, y0]];
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (!dist.has(k) && pass(nx, ny)) { dist.set(k, dist.get(key(x, y)) + 1); q.push([nx, ny]); }
    }
  }
  return dist;
}
export const distAt = (m, x, y) => m.get(key(x, y)) ?? Infinity;

export function reveal(f, px, py) {
  const rows = f.seen.map((r) => r.split(''));
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    if (!isOpen(f, x, y) || Math.max(Math.abs(x - px), Math.abs(y - py)) > D.SIGHT || !sees(f, px, py, x, y)) continue;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const a = x + i, b = y + j;
      if (rows[b] && rows[b][a] !== undefined && ((!i && !j) || !isOpen(f, a, b))) rows[b][a] = '1';
    }
  }
  f.seen = rows.map((r) => r.join(''));
}

// ---- making one
// The map is a lattice of nodes on odd cells with one wall between them. Rooms cover blocks of nodes,
// what is left over becomes corridor. A spanning tree joins everything, a few extra links make loops.
function layout(s, spec) {
  const N = (spec.w - 1) / 2, owner = Array.from({ length: N }, () => Array(N).fill(-1)), units = [];
  const place = (i, j, a, b, room) => {
    if (i + a > N || j + b > N) return;
    for (let y = j; y < j + b; y++) for (let x = i; x < i + a; x++) if (owner[y][x] >= 0) return;
    for (let y = j; y < j + b; y++) for (let x = i; x < i + a; x++) owner[y][x] = units.length;
    units.push({ x: 2 * i + 1, y: 2 * j + 1, w: 2 * a - 1, h: 2 * b - 1, room, links: [] });
  };
  const sizes = [[2, 2], [2, 2], [2, 2], [3, 2], [2, 3]];
  for (let t = 0; t < 40; t++) {
    const [a, b] = sizes[int(s, 0, sizes.length - 1)];
    if (a * b > 4 && units.length > 1) continue;
    place(int(s, 0, N - a), int(s, 0, N - b), a, b, true);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) place(i, j, 1, 1, false);
  const edges = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    if (i + dx >= N || j + dy >= N) continue;
    const a = owner[j][i], b = owner[j + dy][i + dx];
    if (a !== b) edges.push({ a, b, x: 2 * i + 1 + dx, y: 2 * j + 1 + dy, facing: dx ? 1 : 0 });
  }
  shuffle(s, edges);
  const root = units.map((_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const used = new Set(), joined = new Set();
  const link = (e) => { used.add(e); units[e.a].links.push(e); units[e.b].links.push(e); joined.add(Math.min(e.a, e.b) * 1000 + Math.max(e.a, e.b)); };
  for (const e of edges) if (find(e.a) !== find(e.b)) { root[find(e.a)] = find(e.b); link(e); }
  let extra = 3;
  for (const e of edges) if (extra && !used.has(e) && !joined.has(Math.min(e.a, e.b) * 1000 + Math.max(e.a, e.b)) && chance(s, 40)) { link(e); extra--; }
  // corridors that lead nowhere are filled in again
  for (let again = true; again;) {
    again = false;
    for (const u of units) if (!u.room && !u.gone && u.links.length === 1) {
      const e = u.links[0]; used.delete(e); u.gone = true; again = true;
      for (const v of [units[e.a], units[e.b]]) v.links = v.links.filter((k) => k !== e);
    }
  }
  return { units: units.filter((u) => !u.gone), edges: [...used], all: units };
}

function attempt(s, n) {
  const spec = D.FLOORS[n - 1], { units, edges, all } = layout(s, spec), rooms = units.filter((u) => u.room);
  if (rooms.length < spec.rooms) return null;
  const grid = Array.from({ length: spec.h }, () => Array(spec.w).fill('#'));
  for (const u of units) for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) grid[y][x] = '.';
  for (const e of edges) grid[e.y][e.x] = '.';
  const f = { n, w: spec.w, h: spec.h, cells: grid.map((r) => r.join('')), zone: spec.zone, rooms: [], things: [], packs: [],
    seen: Array(spec.h).fill('0'.repeat(spec.w)) };
  const last = n === D.FLOORS.length;

  // the King (or the stairs) goes as far from the start as possible, preferably behind a single door
  shuffle(s, rooms);
  const start = rooms[0], open = (x, y) => isOpen(f, x, y), mid = (u) => [u.x + (u.w >> 1), u.y + (u.h >> 1)];
  const fromStart = flood(...mid(start), open);
  const others = rooms.slice(1).sort((a, b) => distAt(fromStart, ...mid(b)) - distAt(fromStart, ...mid(a)));
  const goal = last ? others.find((u) => u.links.length === 1) || null : others[0];
  if (!goal || distAt(fromStart, ...mid(goal)) < 7) return null;
  const rest = shuffle(s, others.filter((u) => u !== goal));
  start.kind = 'start'; goal.kind = last ? 'king' : 'stairs';

  for (const e of edges) {
    const a = all[e.a], b = all[e.b];
    if (a.kind === 'king' || b.kind === 'king' || ((a.room || b.room) && chance(s, a.room && b.room ? 80 : 45))) {
      f.things.push({ id: s.nextId++, kind: 'door', x: e.x, y: e.y, open: false, facing: e.facing });
    }
  }
  if (!f.things.length) return null; // no doors at all is dull
  const gate = (x, y) => edges.some((e) => Math.abs(e.x - x) + Math.abs(e.y - y) === 1);
  const isFront = (x, y) => f.things.some((t) => t.kind !== 'door' && t.x + DIRS[t.facing][0] === x && t.y + DIRS[t.facing][1] === y);
  const put = (u, kind) => {
    const spots = [];
    for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) {
      if (gate(x, y) || thingAt(f, x, y) || isFront(x, y)) continue;
      for (let d = 0; d < 4; d++) { // back to a wall, front onto a free cell
        const [dx, dy] = DIRS[d];
        if (!isOpen(f, x - dx, y - dy) && isOpen(f, x + dx, y + dy) && !thingAt(f, x + dx, y + dy)) spots.push([x, y, d]);
      }
    }
    if (!spots.length) return null;
    const [x, y, facing] = spots[int(s, 0, spots.length - 1)], t = { id: s.nextId++, kind, x, y, facing, used: false };
    f.things.push(t);
    return t;
  };
  const entrance = put(start, 'entrance');
  if (!entrance || (!last && !put(goal, 'stairs'))) return null;
  const jobs = ['shop', 'camp', ...Array(int(s, ...spec.chests)).fill('chest')];
  for (let i = 0; i < jobs.length; i++) {
    const u = rest[i % rest.length], t = put(u, jobs[i]);
    if (!t) return null;
    if (jobs[i] === 'shop') t.items = [rollItem(s, n, 'c'), rollItem(s, n, chance(s, 50) ? 'w' : 'a'), rollItem(s, n)];
    if (!u.kind) u.kind = jobs[i] === 'chest' ? 'treasure' : jobs[i];
  }

  // packs: one near the stairs, the rest spread out, none close to the start
  const [ex, ey] = DIRS[entrance.facing], px = entrance.x + ex, py = entrance.y + ey;
  const pass = (x, y) => { const t = thingAt(f, x, y); return isOpen(f, x, y) && (!t || t.kind === 'door'); };
  const dist = flood(px, py, pass), inside = (u, x, y) => x >= u.x && x < u.x + u.w && y >= u.y && y < u.y + u.h;
  const cells = [];
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    if (!pass(x, y)) { if (isOpen(f, x, y) && !DIRS.some(([a, b]) => distAt(dist, x + a, y + b) < Infinity)) return null; continue; }
    if (distAt(dist, x, y) === Infinity) return null; // something is walled off
    if (distAt(dist, x, y) >= 5 && !thingAt(f, x, y) && !gate(x, y) && !inside(start, x, y) && !(last && inside(goal, x, y))) cells.push([x, y]);
  }
  const addPack = (x, y, gobs, boss) => f.packs.push({ id: s.nextId++, x, y, awake: false, winded: 0, ...(boss ? { boss: true } : {}), gobs });
  const crew = () => Array.from({ length: Number(weighted(s, spec.size)) }, (_, i) => makeGob(s, randomKind(s), int(s, ...spec.level), i));
  if (last) {
    const g = goal.links[0], [mx, my] = mid(goal), far = [];
    for (let y = goal.y; y < goal.y + goal.h; y++) for (let x = goal.x; x < goal.x + goal.w; x++) far.push([Math.abs(x - g.x) + Math.abs(y - g.y) - (x === mx && y === my ? -0.5 : 0), x, y]);
    far.sort((a, b) => b[0] - a[0]);
    addPack(far[0][1], far[0][2], [makeGob(s, 'King', D.KING.level, 0), ...D.KING.guards.map((l, i) => makeGob(s, randomKind(s), l, i + 1))], true);
  } else {
    const near = shuffle(s, cells.filter(([x, y]) => inside(goal, x, y)));
    if (!near.length) return null;
    addPack(...near[0], crew());
  }
  for (const gap of [5, 4, 3]) for (const [x, y] of shuffle(s, cells)) {
    if (f.packs.filter((p) => !p.boss).length >= spec.packs) break;
    if (f.packs.every((p) => Math.abs(p.x - x) + Math.abs(p.y - y) >= gap)) addPack(x, y, crew());
  }
  if (f.packs.filter((p) => !p.boss).length < spec.packs) return null;

  f.rooms = rooms.map((u) => ({ x: u.x, y: u.y, w: u.w, h: u.h, seen: false,
    kind: u.kind || (f.packs.some((p) => inside(u, p.x, p.y)) ? 'den' : 'plain') }));
  return { floor: f, at: { x: px, y: py, d: entrance.facing } };
}

export function makeFloor(s, n) {
  for (;;) { const r = attempt(s, n); if (r) return r; }
}
