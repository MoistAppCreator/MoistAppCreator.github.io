// Pooled particles, trails, lights and screen shake.
import { Pool } from '../engine/pool.js';
import { TEAMS } from '../engine/fxmodes.js';
const blank = () => ({ _i: -1, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, t: 0, life: 1, s0: 1, s1: 0, f: null, shape: 0, r: 1, gr: 1, b: 1, a: 1, glow: 0, rot: 0, vr: 0, sx: 1, sy: 1, step: 0, z: 0, _z: 0 });
const glow = () => ({ _i: -1, x: 0, y: 0, rad: 1, r: 1, g: 1, b: 1, p: 1, t: 0, life: 1 });
const rnd = (a, b) => a + Math.random() * (b - a);
const SHOT = { FireProj: ['FireParticles_2', [1, .5, .15], 1], StoneProj: ['Stone_ParticleSpriteSheet_1', [.72, .76, .84], 0], TreeVineProj: ['TreePart_1', [.5, .9, .35], .15], TreeCannonProj: ['TreePart_2', [.75, .5, .3], 0], MineLayerProj: ['FireParticles_4', [1, .35, .2], .5] };
export class Effects {
  constructor(frames, settings) { this.F = frames; this.s = settings; this.p = new Pool(blank, 512, 2600); this.top = new Pool(blank, 64, 400); this.under = new Pool(blank, 256, 1600);   // under: trails, drawn behind the units
    this.l = new Pool(glow, 32, 96); this.z = 0; this.trauma = 0; this.time = 0; this.ox = 0; this.oy = 0; this.rate = 0; }
  clear() { this.p.clear(); this.top.clear(); this.under.clear(); this.l.clear(); this.trauma = 0; }
  add(o, pool = this.p) { const q = pool.get(); if (!q) return null; q.x = q.y = q.vx = q.vy = q.g = q.drag = q.t = q.glow = q.rot = q.vr = q.shape = q.step = 0; q.f = null; q.life = 1; q.s0 = 1; q.s1 = 0; q.r = q.gr = q.b = q.a = q.sx = q.sy = 1; q.z = this.z; return Object.assign(q, o); }
  n(c) { return Math.max(1, Math.round(c * this.s.particles)); }
  flashLight(x, y, rad, c, p, life) { const q = this.l.get(); if (q) Object.assign(q, { x, y, rad, r: c[0], g: c[1], b: c[2], p, t: 0, life }); }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  burst(f, x, y, count, speed, o = {}) { for (let i = this.n(count); i--;) { const an = Math.random() * 6.283, v = speed * rnd(.35, 1); this.add({ x, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v + (o.up || 0), f: f ? this.F[f] : null, life: rnd(.35, .75) * (o.k || 1), g: 5, drag: 1.5, s0: 1, s1: .2, rot: an, vr: rnd(-7, 7), ...o.p }, o.top ? this.top : this.p); } }
  boom(x, y, r, kind) {
    const fire = kind !== 'stone', c = fire ? [1, .55, .18] : [.9, .85, .75], big = r / 3;
    if (this.s.flash) this.add({ x, y, shape: 1, s0: r * .7, s1: r * 2, life: .22, r: 1, gr: .92, b: .7, a: .7, glow: 1 });
    for (let i = this.n(10 + r * 9); i--;) { const an = Math.random() * 6.283, v = rnd(.4, 1) * r * 2.4; this.add({ x, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, drag: 4.5, f: this.F[i % 3 ? 'FireParticles_3' : 'FireParticles_2'], rot: an, life: rnd(.3, .7), s0: 1.5 + big, s1: .3, glow: .9 }); }
    for (let i = this.n(5 + r * 3); i--;) { const an = Math.random() * 6.283; this.add({ x: x + Math.cos(an) * r * .3, y: y + Math.sin(an) * r * .25, vx: Math.cos(an) * r * .5, vy: Math.sin(an) * .5 + .7, shape: 1, drag: 1.5, life: rnd(.6, 1.2), s0: .3 * r, s1: .8 * r, r: .2, gr: .18, b: .19, a: .32 }); }
    this.flashLight(x, y, r * 2.2, c, 1.6, .5); this.shake(.16 + big * .3);
  }
  death(u) {
    const n = u.d.name, k = /^Fire/.test(n) ? 'FireParticles_3' : /^Tree|^weakling1|^spawner1/.test(n) ? 'TreePart_0' : /weakling2/.test(n) ? null : 'Stone_ParticleSpriteSheet_1', big = u.d.hp >= 28 || /Boss/.test(n);
    if (k) this.burst(k, u.x, u.y, big ? 26 : 9, big ? 3.4 : 2.2, { up: 1, p: { s0: big ? 2.4 : 1.5, glow: k === 'FireParticles_3' ? .8 : 0 } }); else this.burst(null, u.x, u.y, 9, 2, { up: 1, p: { shape: 1, s0: .16, s1: .04, r: .35, gr: .6, b: 1, a: .9 } });
    if (big) this.shake(.35);
  }
  shotFrame(kind) { return SHOT[kind] || SHOT.FireProj; }
  // One call per moving thing per frame. Modes match FX_MODES.trail.
  trail(x0, y0, x1, y1, c, o = {}) {
    const m = this.s.trail; if (!m) return; const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l < 1e-3 || l > 2) return;
    const w = o.w || .12, gl = o.glow ?? .5, [r, gr, b] = c;
    if (m === 1) this.add({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, shape: 2, sx: l, sy: w, s0: 1, s1: 1, step: 2, rot: Math.atan2(dy, dx), life: .34 * (o.k || 1), r, gr, b, a: .6, glow: gl }, this.under);
    else if (m === 2) { if ((o.k ? true : this.fresh && (this.tick + (o.id || 0)) % 3 === 0) && o.f) this.add({ x: x1, y: y1, f: o.f, rot: o.rot || 0, sx: o.flip ? -1 : 1, s0: o.scale || 1, s1: o.scale || 1, life: .32 * (o.k || 1), r, gr, b, a: .5, glow: gl * .5 }, this.under); }
    else if (m === 3) { if ((this.fresh || o.k) && Math.random() < .75 * this.s.particles) this.add({ x: x1, y: y1, shape: 2, vx: rnd(-.5, .5), vy: rnd(-.1, .7), g: 1.6, s0: rnd(.035, .075), s1: .01, life: rnd(.35, .8), r, gr, b, a: 1, glow: gl }, this.under); }
    else if (m === 4) { if (o.k || this.fresh && (this.tick + (o.id || 0)) % 2 === 0) this.add({ x: Math.round(x1 * 24) / 24, y: Math.round(y1 * 24) / 24, shape: 2, step: 1, s0: w * 1.15, s1: .02, life: .42, r, gr, b, a: .9, glow: gl }, this.under); }
    else if (o.k || this.fresh && (this.tick + (o.id || 0)) % 2 === 0) this.add({ x: x1, y: y1, shape: 1, vx: rnd(-.12, .12), vy: rnd(.15, .5), drag: 1, s0: w * 1.3, s1: w * 4.5, life: rnd(.5, .9), r: .35 + r * .35, gr: .35 + gr * .35, b: .35 + b * .35, a: .28, glow: gl * .2 }, this.under);
  }
  update(dt) {
    this.time += dt; const tick = Math.floor(this.time * 60); this.fresh = tick !== this.tick; this.tick = tick;   // trails space out by time, not by frame rate
    for (const pool of [this.p, this.top, this.under]) for (let i = pool.live.length - 1; i >= 0; i--) { const q = pool.live[i]; q.t += dt; if (q.t >= q.life) { pool.release(q); continue; } const d = Math.max(0, 1 - q.drag * dt); q.vx *= d; q.vy = q.vy * d - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; }
    for (let i = this.l.live.length - 1; i >= 0; i--) { const q = this.l.live[i]; q.t += dt; if (q.t >= q.life) this.l.release(q); }
    this.trauma = Math.max(0, this.trauma - dt * 1.7); const k = this.trauma ** 2 * this.s.shake * .28; this.ox = Math.sin(this.time * 61) * k + Math.sin(this.time * 97) * k * .5; this.oy = Math.sin(this.time * 73 + 2) * k;
  }
  draw(R, pool = this.p) { for (const q of pool.live) this.one(R, q); }
  one(R, q) {
    const o = this._o ||= { color: [1, 1, 1], alpha: 1, glow: 0, rot: 0 };
    {
      let k = q.t / q.life; if (q.step === 1) k = Math.floor(k * 5) / 5; const s = q.s0 + (q.s1 - q.s0) * k, a = q.a * (q.step === 1 ? 1 - k * .5 : 1 - k * k);
      if (q.f) { o.color[0] = q.r; o.color[1] = q.gr; o.color[2] = q.b; o.alpha = a; o.glow = q.glow; o.rot = q.rot; R.sprite(q.f, q.x, q.y, s * q.sx, s, o); }
      else R.shape(q.shape || 1, q.x, q.y, s * q.sx, s * q.sy * (q.step === 2 ? 1 - k : 1), q.r, q.gr, q.b, a, q.glow, q.shape === 2 ? q.rot : 0);
    }
  }
  lights(R) { for (const q of this.l.live) { const k = 1 - q.t / q.life; R.light(q.x, q.y, q.rad, q.r, q.g, q.b, q.p * k * k); } }
}
export { TEAMS };
