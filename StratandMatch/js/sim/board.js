// The match board: 5 columns, 7 rows, plus an entry row above. Rules: docs/mechanics/board.md and decisions.md.
import { RACES, SHAPES } from '../data.js';
export const W = 5, H = 7, CAP = W * H;
export const TICK = 0.1;

export class Board {
  constructor(race, rng, emit = () => {}) {
    this.race = RACES[race]; this.rng = rng; this.emit = emit;
    this.cells = new Array(W * (H + 1)).fill(null);           // index = y * W + x, row H is the entry row
    this.queue = [...this.race.start].map(Number);            // plain resource numbers, first in first out
    this.buildings = []; this.patterns = this.race.patterns.map(p => ({ ...p, off: SHAPES[p.shape] }));
    this.byRes = this.race.res.map((_, r) => this.patterns.filter(p => p.res[0] === r));   // only try patterns whose anchor fits
    this.sel = -1; this.canSwap = false; this.phase = 'settle'; this.t = 0; this.col = 0; this.nextId = 1;
    this.matches = []; this.uses = new Uint8Array(W * H);
  }
  at(x, y) { return this.cells[y * W + x]; }
  get count() { let n = 0; for (const c of this.cells) if (c) n++; return n; }
  // Called once per simulation step, in both turns: buildings never stop working.
  update(dt) {
    for (const b of this.buildings) {
      b.t += dt;
      if (b.t >= b.every) { b.t -= b.every; if (this.queue.length < CAP) { this.queue.push(b.res); this.emit('produce', b); } }
    }
    this.t += dt;
    while (this.t >= TICK) { this.t -= TICK; this.tick(); }
  }
  tick() {
    if (this.phase === 'idle') return;
    if (this.phase !== 'payout' && this.queue.length) {
      const i = H * W + this.col;
      if (!this.cells[i]) this.cells[i] = { id: this.nextId++, type: this.queue.shift(), landed: false };
      this.col = (this.col + 1) % W;
    }
    if (this.phase === 'payout') this.payout();
    const moved = this.fall(this.phase === 'payout' ? H : H + 1);
    if (moved && this.phase === 'play') this.check();
  }
  fall(rows) {
    let moved = false;
    for (let x = 0; x < W; x++) {
      let to = 0;
      for (let y = 0; y < rows; y++) {
        const i = y * W + x, c = this.cells[i];
        if (!c) continue;
        if (to !== y && to < H) {
          this.cells[to * W + x] = c; this.cells[i] = null; moved = true;
          if (this.sel === i) this.sel = to * W + x;
          if (!c.landed) { c.landed = true; this.emit('land', x, to); }
        }
        to++;
      }
    }
    return moved;
  }
  // Finds every complete pattern. `uses` counts how many patterns share each cell.
  check() {
    const m = this.matches; m.length = 0; this.uses.fill(0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = this.cells[y * W + x]; if (!a) continue;
      next: for (const p of this.byRes[a.type]) {
        for (let i = 1; i < p.off.length; i++) {
          const cx = x + p.off[i][0], cy = y + p.off[i][1];
          if (cx < 0 || cx >= W || cy < 0 || cy >= H) continue next;
          const c = this.cells[cy * W + cx]; if (!c || c.type !== p.res[i]) continue next;
        }
        m.push({ p, cells: p.off.map(o => (y + o[1]) * W + x + o[0]) });
      }
    }
    for (const k of m) for (const i of k.cells) this.uses[i]++;
    return m;
  }
  click(x, y) {
    if (!this.canSwap || x < 0 || x >= W || y < 0 || y >= H) return false;
    const i = y * W + x; if (!this.cells[i]) return false;
    if (this.sel < 0) { this.sel = i; this.emit('select', x, y); return true; }
    if (this.sel === i) { this.sel = -1; this.emit('deselect'); return true; }
    const before = this.matches.length, a = this.sel, t = this.cells[a]; this.cells[a] = this.cells[i]; this.cells[i] = t; this.sel = -1;
    this.emit('swap', a, i); this.check();
    if (this.matches.length > before) this.emit('pattern', this.matches);
    return true;
  }
  remove(i) { const c = this.cells[i]; if (!c) return; this.cells[i] = null; if (this.sel === i) this.sel = -1; this.emit('destroy', i % W, (i / W) | 0, c.type); }
  deleteSelected() { if (!this.canSwap || this.sel < 0) return false; this.remove(this.sel); this.check(); return true; }
  deleteAll() { if (!this.canSwap) return false; for (let i = 0; i < CAP; i++) this.remove(i); this.sel = -1; this.check(); return true; }
  // Removes the oldest building that makes the selected resource.
  deleteBuilding() {
    if (!this.canSwap || this.sel < 0) return false;
    const r = this.cells[this.sel].type, k = this.buildings.findIndex(b => b.res === r); this.sel = -1;
    if (k < 0) return false;
    this.emit('unbuild', this.buildings[k]); this.buildings.splice(k, 1); return true;
  }
  payout() {
    if (!this.check().length) return;
    let shared = 0; const gone = new Set();
    for (const m of this.matches) for (const i of m.cells) gone.add(i);
    for (const i of gone) if (this.uses[i] > 1) { shared++; this.emit('overlap', i % W, (i / W) | 0, this.uses[i]); }
    for (const m of this.matches) this.produce(m);
    for (const i of gone) this.remove(i);
    if (shared) this.emit('overlapScore', shared);
    this.check();
  }
  produce({ p, cells }) {
    const c = cells[0], x = c % W, y = (c / W) | 0;
    if (p.type === 'unit') this.emit('unit', p.product, x, y);
    else {
      const b = { ...this.race.buildings[p.product], t: 0, x: this.rng.range(-3.45, -1.75), y: this.rng.range(0.5, 4.5) };
      this.buildings.push(b); this.emit('build', b, x, y);
    }
  }
  startSettle() { this.phase = 'settle'; this.canSwap = false; this.sel = -1; }
  startPlay() { this.phase = 'play'; this.canSwap = true; this.check(); }
  startPayout() { this.phase = 'payout'; this.canSwap = false; this.sel = -1; }
  // End of the matching turn: everything left goes back to the queue, bottom row first, so it returns in the same layout.
  finish(minimum = 0) {
    this.payout();
    const left = [];
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i]) { left.push(this.cells[i].type); this.cells[i] = null; }
    this.queue.push(...left);
    while (this.queue.length < minimum) this.queue.push(this.rng.int(this.race.res.length));
    this.matches.length = 0; this.uses.fill(0); this.col = 0; this.sel = -1; this.phase = 'idle'; this.canSwap = false;
  }
}
