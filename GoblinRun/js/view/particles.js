// World-space particles: position, velocity, gravity, floor and walls. They stay where they happened while the camera moves.
// h is height (0 floor, 1 ceiling). Fixed pool, no allocation while running.
import { clamp, rgb, dim, BAYER, PAL } from './util.js';

const MAX = 900;
// g gravity, drag per second, floor: what happens on landing, glow: ignores darkness, shape: 0 square, 1 twinkling cross, 2 soft puff
const KIND = [
  { n: 'drop', g: 5, drag: 0, floor: 'stain' }, { n: 'dust', g: .25, drag: 2.6, floor: 'stop' }, { n: 'spark', g: .5, drag: 1.2, floor: 'stop', glow: 1, shape: 1 },
  { n: 'shard', g: 5.5, drag: .2, floor: 'rest' }, { n: 'coin', g: 5, drag: .1, floor: 'bounce', glow: 1 }, { n: 'puff', g: -.12, drag: 2.2, floor: 'stop', shape: 2 },
  { n: 'mote', g: 0, drag: 0, floor: 'stop', glow: 1 }, { n: 'leaf', g: .9, drag: 2.4, floor: 'fade' }, { n: 'ember', g: -.35, drag: .8, floor: 'stop', glow: 1 },
  { n: 'chip', g: 4, drag: .3, floor: 'bounce', glow: 1 }, { n: 'drip', g: 6, drag: 0, floor: 'splash' },
];
export const K = Object.fromEntries(KIND.map((k, i) => [k.n, i]));

export function createParticles(R, onLand) {
  const { V } = R, f = () => new Float32Array(MAX);
  const X = f(), Y = f(), H = f(), VX = f(), VY = f(), VH = f(), AGE = f(), LIFE = f(), SIZE = f(), Z = f(), kind = new Uint8Array(MAX), on = new Uint8Array(MAX), rest = new Uint8Array(MAX), stain = new Uint8Array(MAX), col = new Uint32Array(MAX), order = new Int16Array(MAX);
  let grid = null, next = 0, count = 0;
  function emit(k, x, y, h, vx, vy, vh, c, size = .02, life = .8, delay = 0, mark = 1) {
    let i = next; for (let n = 0; n < MAX && on[i] && (rest[i] || n < MAX / 2); n++) i = (i + 1) % MAX; // take a free place, else the oldest moving one
    next = (i + 1) % MAX; X[i] = x; Y[i] = y; H[i] = h; VX[i] = vx; VY[i] = vy; VH[i] = vh; col[i] = c; SIZE[i] = size; LIFE[i] = life; AGE[i] = -delay; kind[i] = k; on[i] = 1; rest[i] = 0; stain[i] = mark; return i;
  }
  function step(dt) {
    for (let i = 0; i < MAX; i++) if (on[i] && !rest[i]) {
      if ((AGE[i] += dt) < 0) continue; if (AGE[i] > LIFE[i]) { on[i] = 0; continue; }
      const k = KIND[kind[i]], d = Math.max(0, 1 - k.drag * dt); VX[i] *= d; VY[i] *= d; VH[i] = VH[i] * (k.g > 2 ? 1 : d) - k.g * dt;
      const nx = X[i] + VX[i] * dt, ny = Y[i] + VY[i] * dt;
      if (grid.solid(nx | 0, Y[i] | 0) || grid.blocked(X[i], Y[i], nx, Y[i])) { if (k.floor === 'stain') { VY[i] *= .15; VX[i] = 0; } else VX[i] *= -.35; } else X[i] = nx;
      if (grid.solid(X[i] | 0, ny | 0) || grid.blocked(X[i], Y[i], X[i], ny)) { if (k.floor === 'stain') { VX[i] *= .15; VY[i] = 0; } else VY[i] *= -.35; } else Y[i] = ny;
      H[i] += VH[i] * dt; if (H[i] > .985) { H[i] = .985; VH[i] = Math.min(0, VH[i]); }
      if (H[i] <= 0) {
        H[i] = 0;
        if (k.floor === 'stain') { R.stain(X[i], Y[i], SIZE[i] * 1.5, stain[i], i); on[i] = 0; }
        else if (k.floor === 'splash') { on[i] = 0; onLand && onLand(X[i], Y[i]); }
        else if (k.floor === 'stop') VH[i] = 0;
        else if (k.floor === 'fade') { VX[i] = VY[i] = VH[i] = 0; }
        else if (VH[i] < -.5) { VH[i] *= -.38; VX[i] *= .6; VY[i] *= .6; }
        else if (k.floor === 'rest') { rest[i] = 1; VX[i] = VY[i] = VH[i] = 0; }
        else { VH[i] = 0; VX[i] *= .5; VY[i] *= .5; }
      }
    }
  }
  // Collects what is in front of the camera, farthest first.
  function sort() {
    let n = 0; const { ex, ey, dx, dy } = V, lim = (V.W + 40) / V.F * .5 + Math.abs(V.CX - V.W / 2) / V.F;
    for (let i = 0; i < MAX; i++) if (on[i] && AGE[i] >= 0) {
      const rx = X[i] - ex, ry = Y[i] - ey, z = rx * dx + ry * dy; if (z < .12 || z > 11 || Math.abs(-rx * dy + ry * dx) > z * lim) continue;
      Z[i] = z; let j = n++; while (j > 0 && Z[order[j - 1]] < z) { order[j] = order[j - 1]; j--; } order[j] = i;
    }
    count = n; return n;
  }
  function draw(q, light) {
    const i = order[q], z = Z[i], k = KIND[kind[i]], { W, H: SH, F, px } = V, p = R.project(X[i], Y[i], H[i]), life = AGE[i] / LIFE[i]; let c = col[i];
    const cx = Math.round(p.x), cy = Math.round(p.y);
    if (k.shape === 2) {
      const r = Math.min(70, F * SIZE[i] * (.45 + Math.min(1, life * 2.2) * .75) / z), al = life > .35 ? 1 - (life - .35) / .65 : 1, lit = clamp(R.hand(z) * 1.3 + light.at(X[i], Y[i]) + .25, .3, 1), c1 = dim(c, lit), c2 = dim(c, lit * .72), zz = Math.max(.12, z - .1);
      for (let x = Math.max(0, cx - r | 0); x < Math.min(W, cx + r + 1); x++) { const top = R.topAt(x, zz, null, 0); for (let y = Math.max(top, cy - r | 0); y < Math.min(SH, cy + r + 1); y++) { const u = (x - cx) / r, v = (y - cy) / r, d = u * u + v * v; if (d > 1) continue; if ((1.25 - d) * al > BAYER[(y & 3) << 2 | x & 3]) px[y * W + x] = u * .5 + v > .25 ? c2 : c1; } }
      return;
    }
    if (!k.glow) { const l = (R.hand(z) + light.at(X[i], Y[i]) * 1.3) * 2.6; if (l < 1.6) c = dim(c, l < .7 ? .4 : .68); }
    if (!rest[i] && life > .7 && k.floor !== 'stain' && (AGE[i] * 30 | 0) & 1) return; // flickers out
    let n = Math.max(1, Math.round(F * SIZE[i] / z)); if (n > 9) n = 9;
    if (k.shape === 1) {
      const a = (AGE[i] * 9 + i) % 3 | 0, s = Math.max(1, n >> 1), r = a === 0 ? 0 : a * s;
      for (let j = -r; j <= r; j++) { if (R.visible(cx + j, cy, z)) px[cy * W + cx + j] = c; if (R.visible(cx, cy + j, z)) px[(cy + j) * W + cx] = c; } if (!r && R.visible(cx, cy, z)) px[cy * W + cx] = PAL.cream; return;
    }
    const x0 = cx - (n >> 1), y0 = cy - n + 1, tall = k.floor === 'stain' && VH[i] < -1 ? n + 1 : n; // falling drops stretch a little
    for (let x = x0; x < x0 + n; x++) { if (x < 0 || x >= W) continue; const top = R.topAt(x, z, null, 0); for (let y = Math.max(top, y0); y < Math.min(SH, y0 + tall); y++) px[y * W + x] = c; }
    if (rest[i] && n > 2) for (let x = x0; x < x0 + n; x++) if (R.visible(x, y0 + n - 1, z)) px[(y0 + n - 1) * W + x] = dim(c, .55);
  }
  const rnd = (a, b) => a + Math.random() * (b - a), C = a => { const l = a.map(rgb); return () => l[Math.random() * l.length | 0]; };
  const BLOOD = C(['#ff5036', '#ae3737', '#ae3737', '#c23a34']), SLIME = C(['#4dd464', '#35b23a', '#2b842c', '#7be08a']), DUST = C(['#8a745c', '#b59a7a', '#6a5850', '#cc8e4c']), GOLD = C(['#f7c439', '#f3e2b1', '#f7c439', '#ff880b']);
  const TINTED = { heal: ['#ff5036', '#ff9f8a', '#f3e2b1'], strength: ['#ff880b', '#f7c439', '#f3e2b1'], immune: ['#5fb7f3', '#8fe8ff', '#f3e2b1'], slow: ['#e05ad1', '#7a3c92', '#4e374e'], level: ['#f7c439', '#f3e2b1', '#4dd464'] };
  const around = (n, fn) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; fn(Math.cos(a), Math.sin(a), i); } };
  // Named bursts at a world position {x, y, h}. o: {n, dx, dy (a push), big, tint, life}
  const bursts = {
    blood(p, o) { const c = o.slime ? SLIME : BLOOD, b = o.big; around(o.n || (b ? 46 : 20), (a, s) => { const v = rnd(.2, b ? 1.7 : 1.1); emit(K.drop, p.x, p.y, p.h, a * v + (o.dx || 0), s * v + (o.dy || 0), rnd(.2, b ? 2 : 1.5), c(), rnd(.012, b ? .042 : .03), 3, 0, o.slime ? 2 : 1); }); if (b) R.stain(p.x + (o.dx || 0) * .1, p.y + (o.dy || 0) * .1, .15, o.slime ? 2 : 1, Math.random() * 99 | 0); },
    slime(p, o) { bursts.blood(p, { ...o, slime: 1 }); },
    dust(p, o) { around(o.n || 12, (a, s) => { const v = rnd(.1, .7); emit(K.dust, p.x, p.y, p.h + rnd(0, .06), a * v, s * v, rnd(.05, .5), o.tint ? rgb(o.tint) : DUST(), rnd(.012, .03), rnd(.5, 1.1)); }); },
    cloud(p, o) { around(o.n || 5, (a, s) => emit(K.puff, p.x + a * .05, p.y + s * .05, p.h + rnd(0, .08), a * .4, s * .4, rnd(.05, .3), o.tint ? rgb(o.tint) : DUST(), rnd(.07, .13), rnd(.45, .8))); },
    smoke(p, o) { const g = C(['#bec4bb', '#929992', '#6a5f5c']); around(o.n || 26, (a, s, i) => { const v = rnd(.1, 1.3); emit(K.puff, p.x, p.y, p.h + rnd(0, .1), a * v, s * v, rnd(0, .8), g(), rnd(.16, .34), rnd(.9, 1.9), i * .008); }); bursts.chips(p, { n: 10, tint: '#f7c439' }); },
    shards(p, o) { const t = o.tint || '#cc8e4c', c = [rgb(t), dim(rgb(t), .7), rgb('#714e34')]; around(o.n || 13, (a, s, i) => { const v = rnd(.1, .65); emit(K.shard, p.x + a * .05, p.y + s * .05, p.h * rnd(.2, 1), a * v, s * v, rnd(.1, 1.3), c[i % 3], rnd(.02, .05), 1e9); }); },
    sparkle(p, o) { const r = o.r || .18; around(o.n || 14, (a, s) => emit(K.spark, p.x + a * r * Math.random(), p.y + s * r * Math.random(), p.h + rnd(0, .15), a * .08, s * .08, rnd(.25, .8), o.tint && Math.random() < .6 ? rgb(o.tint) : GOLD(), rnd(.012, .03), rnd(.6, 1.2), rnd(0, .5))); },
    coins(p, o) { around(o.n || 12, (a, s) => { const v = rnd(.15, .7); emit(K.coin, p.x, p.y, p.h, a * v, s * v, rnd(.9, 1.8), GOLD(), rnd(.02, .03), rnd(.7, 1.3)); }); },
    chips(p, o) { around(o.n || 12, (a, s) => { const v = rnd(.4, 1.5); emit(K.chip, p.x, p.y, p.h, a * v, s * v, rnd(.1, 1.3), o.tint ? rgb(o.tint) : PAL.cream, rnd(.008, .018), rnd(.25, .5)); }); },
    leaves(p, o) { const g = C([o.tint || '#35b23a', '#4dd464', '#2b842c']); around(o.n || 7, (a, s) => emit(K.leaf, p.x, p.y, p.h * rnd(.5, 1), a * .5, s * .5, rnd(.2, .8), g(), rnd(.014, .024), rnd(.8, 1.5))); },
    ring(p, o) { const n = o.n || 34; for (let i = 0; i < n; i++) { const a = i / n * 6.283, v = rnd(1.5, 2.1); emit(K.dust, p.x + Math.cos(a) * .06, p.y + Math.sin(a) * .06, .015, Math.cos(a) * v, Math.sin(a) * v, rnd(.05, .3), i % 3 ? DUST() : PAL.cream, rnd(.018, .034), rnd(.35, .6)); } },
    splash(p) { around(5, (a, s) => emit(K.drop, p.x, p.y, .01, a * .22, s * .22, rnd(.5, .9), rgb('#9ad0f0'), .01, .5, 0, 4)); },
    ember(p) { emit(K.ember, p.x + rnd(-.05, .05), p.y + rnd(-.05, .05), p.h, rnd(-.06, .06), rnd(-.06, .06), rnd(.1, .3), rgb(Math.random() < .5 ? '#ff880b' : '#f7c439'), .009, rnd(.6, 1.4)); },
  };
  for (const [k, t] of Object.entries(TINTED)) { const c = C(t); bursts[k] = (p, o) => around(o.n || 26, (a, s, i) => { const r = rnd(.12, .42); emit(K.spark, p.x + a * r, p.y + s * r, rnd(.02, .3), -s * .5, a * .5, rnd(.3, .9), c(), rnd(.012, .026), rnd(.5, 1.1), i * .012); }); }
  return {
    emit, step, sort, draw, bursts, order, Z, X, Y, H, on, rest, AGE,
    setGrid(g) { grid = g; on.fill(0); rest.fill(0); }, burst(name, p, o = {}) { (bursts[name] || bursts.dust)(p, o); },
    get live() { let n = 0; for (let i = 0; i < MAX; i++) n += on[i]; return n; },
  };
}
