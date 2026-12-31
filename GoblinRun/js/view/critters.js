// Small background creatures. Each kind idles in its own way and, when startled, gets out of sight in its own way.
import { DIRS, clamp } from './util.js';
import { spr } from './art.js';

export const FAUNA = {
  rat: { f: [[0, 25], [1, 25]], h: .17, tint: '#a2948a', scare: 1.5, away: [22, 40] }, bat: { f: [[0, 11], [1, 11]], h: .19, tint: '#b59a7a', scare: 1.2, away: [25, 45] },
  spider: { f: [[0, 33]], h: .13, tint: '#929992', scare: 1.1, away: [16, 30] }, snake: { f: [[0, 6], [1, 6], [2, 6]], h: .17, tint: '#4dd464', scare: 1.2, away: [25, 45] },
  snail: { f: [[0, 10], [1, 10]], h: .12, tint: '#b59a7a', scare: .7, away: [6, 10] },
};
// Rat: dash, stop, look about, dash. [time, position along its wall]
const DASH = [[0, 0], [.35, .35], [1.8, .35], [2.2, .7], [4.6, .7], [4.9, 1], [8, 1]];

export function createCritters(env) { // env: {grid, player(), ambient(name, c), puff(c)}
  let list = [];
  const make = (d, i) => ({ ...d, id: 'c' + i, type: 'critter', st: 'idle', t: 0, t0: d.ph, el: d.kind === 'spider' ? .55 : d.kind === 'bat' ? .7 : 0, hx: d.x, hy: d.y, h: FAUNA[d.kind].h, flip: false, run: false, sq: 1, shear: 0, vis: true, wait: 0, said: 0, px: d.x, py: d.y });
  const dist = c => { const p = env.player(); return Math.hypot(c.x - p.x, c.y - p.y); };
  function wall(x, y) { // nearest wall face of this cell
    const cx = x | 0, cy = y | 0; let best = 9, r = null;
    for (const [i, j] of DIRS) if (env.grid.solid(cx + i, cy + j)) { const d = i ? Math.abs(x - (cx + .5 + i * .5)) : Math.abs(y - (cy + .5 + j * .5)); if (d < best) { best = d; r = [i ? cx + .5 + i * .62 : x, j ? cy + .5 + j * .62 : y]; } }
    return r;
  }
  // Cells leading away from the player, best end point first.
  function escape(c, depth) {
    const p = env.player(), g = env.grid, sx = c.x | 0, sy = c.y | 0, px = p.x | 0, py = p.y | 0, from = new Map([[sx + sy * 64, null]]), q = [[sx, sy, 0]]; let best = q[0], score = -1;
    for (const n of q) {
      const s = Math.hypot(n[0] + .5 - p.x, n[1] + .5 - p.y) + n[2] * .15; if (s > score) { score = s; best = n; } if (n[2] >= depth) continue;
      for (const [i, j] of DIRS) { const x = n[0] + i, y = n[1] + j, k = x + y * 64; if (from.has(k) || g.solid(x, y) || (x === px && y === py) || g.shut(x, y)) continue; from.set(k, n[0] + n[1] * 64); q.push([x, y, n[2] + 1]); }
    }
    const path = []; for (let k = best[0] + best[1] * 64; k !== null; k = from.get(k)) path.unshift([k % 64 + .5, (k / 64 | 0) + .5]);
    return path;
  }
  function startle(c) {
    if (c.st !== 'idle') return; c.t = 0; c.run = true;
    if (c.kind === 'snail') { c.st = 'shell'; c.run = false; env.ambient('snail', c); return; }
    c.st = 'flee';
    if (c.kind === 'spider') { env.ambient('spider', c); return; }
    if (c.kind === 'snake') { c.path = [wall(c.x, c.y) || [c.x, c.y]]; env.ambient('snake', c); return; }
    const path = escape(c, c.kind === 'bat' ? 5 : 4);
    if (c.kind === 'rat') { // hug the wall it was on, then dive into it
      const ox = clamp(c.x - (c.x | 0) - .5, -.34, .34), oy = clamp(c.y - (c.y | 0) - .5, -.34, .34);
      c.path = path.slice(1).map(([x, y]) => [x + ox, y + oy]); const [lx, ly] = c.path.at(-1) || [c.x, c.y]; c.path.push(wall(lx, ly) || [lx, ly]); env.ambient('rat_skitter', c);
    } else { c.path = path.slice(1); env.ambient('bat_flutter', c); }
  }
  function follow(c, v, dt) {
    let go = v * dt; while (go > 0 && c.path.length) { const [x, y] = c.path[0], d = Math.hypot(x - c.x, y - c.y); if (d <= go) { c.x = x; c.y = y; go -= d; c.path.shift(); } else { c.x += (x - c.x) / d * go; c.y += (y - c.y) / d * go; go = 0; } }
    return !c.path.length;
  }
  const hide = c => { const [a, b] = FAUNA[c.kind].away; c.st = 'away'; c.vis = false; c.t = 0; c.wait = a + Math.random() * (b - a); };
  function idle(c, t, dt, still) {
    const q = t + c.t0; c.sq = 1; c.shear = 0;
    if (c.kind === 'rat') {
      const p = (still ? 1 : q) % 16, back = p >= 8, u = p % 8; let i = 0; while (i < DASH.length - 2 && u >= DASH[i + 1][0]) i++;
      let s = DASH[i][1] + (DASH[i + 1][1] - DASH[i][1]) * (u - DASH[i][0]) / (DASH[i + 1][0] - DASH[i][0]); const run = DASH[i][1] !== DASH[i + 1][1]; if (back) s = 1 - s;
      if (run && !c.run && dist(c) < 4 && t - c.said > 7) { c.said = t; env.ambient('rat_skitter', c); }
      c.run = run; c.x = c.a[0] + (c.b[0] - c.a[0]) * s; c.y = c.a[1] + (c.b[1] - c.a[1]) * s; if (!run && !still && Math.sin(q * 3) > .7) c.sq = 1.08;
    } else if (c.kind === 'snail') { const s = still ? .5 : .5 + .5 * Math.sin(q * .05); c.x = c.a[0] + (c.b[0] - c.a[0]) * s; c.y = c.a[1] + (c.b[1] - c.a[1]) * s; c.sq = still ? 1 : 1 + Math.sin(q * 2) * .05; }
    else if (c.kind === 'snake') { const s = still ? .5 : .5 + .5 * Math.sin(q * .22), w = still ? 0 : Math.sin(q * 5) * .02; c.x = c.a[0] + (c.b[0] - c.a[0]) * s + w; c.y = c.a[1] + (c.b[1] - c.a[1]) * s + w; c.run = !still && Math.abs(Math.cos(q * .22)) > .3; }
    else if (c.kind === 'spider') { c.el = still ? .55 : .56 + .2 * Math.sin(q * .35) + (Math.sin(q * 1.3) > .8 ? Math.sin(q * 18) * .008 : 0); c.shear = still ? 0 : Math.sin(q * 1.1) * .03; }
    else if (!still) { c.x = c.hx + Math.sin(q * .9) * .3; c.y = c.hy + Math.sin(q * 1.37) * .3; c.el = .68 + Math.sin(q * 2.1) * .06 + Math.sin(q * 11) * .012; if (t - c.said > 14 && dist(c) < 3) { c.said = t; env.ambient('bat_flutter', c); } }
  }
  return {
    get list() { return list; },
    set(ds) { list = ds.map(make); },
    startle(id) { const c = list.find(c => c.id === id); if (c) startle(c); return c && c.kind; },
    step(t, dt, still) {
      for (const c of list) {
        c.t += dt; const F = FAUNA[c.kind];
        if (c.st === 'idle') { idle(c, t, dt, still); if (dist(c) < F.scare) startle(c); }
        else if (c.st === 'flee') {
          if (c.kind === 'spider') { c.el += dt * 1.5; if (c.el > 1) hide(c); }
          else if (c.kind === 'bat') { const done = follow(c, 3.2, dt); c.el = clamp(.7 + c.t * .1 + (done ? (c.up = (c.up || 0) + dt) * .8 : 0) + Math.sin(c.t * 16) * .03, 0, 1.1); if (c.el > 1) { c.up = 0; hide(c); } }
          else if (c.kind === 'snake') { if (c.t > .1 && follow(c, 1.1, dt)) hide(c); c.shear = Math.sin(c.t * 22) * .12; }
          else { if (c.t > .08 && follow(c, 3.6, dt)) hide(c); c.sq = c.t < .08 ? 1.35 : 1; }
        } else if (c.st === 'shell') { c.sq = c.t < .12 ? 1 - c.t * 3 : .64; if (c.t > 7) { c.sq = .64 + Math.min(1, c.t - 7) * .36; if (c.t > 8) c.st = 'idle'; } }
        else if (c.t > c.wait && dist(c) > 3 && !env.seen(c.hx, c.hy)) { c.st = 'idle'; c.vis = true; c.x = c.hx; c.y = c.hy; }
        const p = env.player(), lx = (c.x - c.px) * -p.dy + (c.y - c.py) * p.dx; if (Math.abs(lx) > dt * .02) c.flip = lx < 0; c.px = c.x; c.py = c.y;
      }
    },
    sprite(c, t, still) {
      const F = FAUNA[c.kind], fast = c.run || c.kind === 'bat', i = still ? 0 : (t * (c.st === 'flee' ? 16 : fast ? 9 : 1.3) + c.ph | 0) % F.f.length;
      return spr('creatures', ...F.f[c.st === 'shell' ? 0 : i], F.tint);
    },
  };
}
