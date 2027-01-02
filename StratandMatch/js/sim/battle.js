// The battlefield. Distances are world units, times are seconds. Rules: docs/mechanics/combat.md and decisions.md.
import { UNITS } from '../data.js';
import { Pool } from '../engine/pool.js';

export const FIELD = { left: -8, right: 9.6, hold: 6.9, y0: 9, y1: 10 };
const BINS = 20, X0 = -9, CHIP = 0.2, CHILD_LIMIT = 250;                // a hit always does at least 20% of its raw damage
const bin = x => x < X0 ? 0 : x >= X0 + BINS ? BINS - 1 : (x - X0) | 0;
let uid = 1;
const blank = () => ({ _i: -1, id: 0, d: null, side: 0, x: 0, y: 0, lane: 0, hp: 0, maxHp: 0, dmg: 0, size: 1, face: 1, alive: false, wake: 0, state: 'walk', walked: 0, gapLeft: 0, wind: 0, windMax: 1, charge: 0, target: null, targetId: 0, think: 0, rooted: false, held: null, made: 0, grown: false, fuse: 0, flash: 0, anim: 0, frame: 0, locked: false, destX: 0, destY: 0, elite: 1, bornX: 0 });
const shot = () => ({ _i: -1, kind: '', x: 0, y: 0, x0: 0, y0: 0, t: 0, dur: 1, lob: 0, target: null, targetId: 0, castle: null, tx: 0, ty: 0, dmg: 0, side: 0, px: 0, py: 0, id: 0 });

export class Battle {
  // castles: [{x, y, hp, armor, invulnerable}], index = side. Side 0 walks right, side 1 walks left.
  constructor(castles, rng, emit = () => {}, max = 3000) {
    this.rng = rng; this.emit = emit; this.units = new Pool(blank, 256, max); this.shots = new Pool(shot, 128, max);
    this.castles = castles.map((c, side) => ({ maxHp: c.hp, flash: 0, ...c, side })); this.time = 0; this.dead = [];
    this.bins = [0, 1].map(() => Array.from({ length: BINS }, () => []));
  }
  count(side) { let n = 0; for (const u of this.units.live) if (u.side === side) n++; return n; }
  spawn(name, side, x, y, elite = 1) {
    const d = UNITS[name], u = this.units.get(); if (!u) return null;
    Object.assign(u, { id: uid++, d, side, x, y, lane: y, bornX: x, hp: d.hp * elite, maxHp: d.hp * elite, dmg: d.dmg * (1 + (elite - 1) * 0.5), size: d.scale, face: side ? -1 : 1, alive: true, wake: 0.1, state: d.move === 'walk' ? 'fight' : d.move, walked: 0, gapLeft: d.gap || 0, wind: 0, windMax: d.wind || d.every || 1, charge: 0, target: null, targetId: 0, think: this.rng.next() * 0.1, rooted: false, held: null, made: 0, grown: false, fuse: 0, flash: 0, anim: this.rng.next(), frame: 0, locked: false, elite });
    this.emit('spawn', u); return u;
  }
  spawnFromCastle(name, side, elite) { const c = this.castles[side]; return this.spawn(name, side, side ? 9 : c.x - 2, this.rng.range(FIELD.y0, FIELD.y1), elite); }
  // Nests and mine layers stop at a limit, so one side can never use up all the room on the field.
  spawnChild(name, side, x, y, elite) { return this.count(side) < CHILD_LIMIT ? this.spawn(name, side, x, y, elite) : null; }
  valid(u) { return u.target && u.target.alive && u.target.id === u.targetId && u.target.fuse === 0; }
  nearest(u, r, side = 1 - u.side) {
    let best = null, bd = r * r; const B = this.bins[side];
    for (let b = bin(u.x - r), e = bin(u.x + r); b <= e; b++) for (const o of B[b]) {
      if (!o.alive || o.fuse > 0 || o.state === 'fly') continue;
      const dx = o.x - u.x, dy = o.y - u.y, q = dx * dx + dy * dy; if (q < bd) { bd = q; best = o; }
    }
    return best;
  }
  around(x, y, r, side, fn) { const B = this.bins[side], r2 = r * r; for (let b = bin(x - r), e = bin(x + r); b <= e; b++) for (const o of B[b]) { if (!o.alive) continue; const dx = o.x - x, dy = o.y - y; if (dx * dx + dy * dy <= r2) fn(o); } }
  hit(o, raw, pierce = false) {
    if (!o.alive || raw <= 0) return 0;
    const d = pierce ? raw : Math.max(raw - o.d.armor, raw * CHIP); o.hp -= d; o.flash = 0.1; this.emit('hit', o, d); return d;
  }
  hitCastle(c, raw) {
    if (c.hp <= 0) return; c.flash = 0.1;
    if (!c.invulnerable) { const before = c.hp; c.hp = Math.max(0, c.hp - Math.max(raw - c.armor, raw * CHIP)); if (before > 0 && c.hp === 0) this.emit('castleDead', c); }
    this.emit('castleHit', c, raw);
  }
  castleGap(u) { const c = this.castles[1 - u.side]; return Math.abs(c.x - u.x) - (c.radius ?? 0.5); }
  step(dt) {
    this.time += dt; const live = this.units.live;
    for (const s of this.bins) for (const b of s) b.length = 0;
    for (const u of live) if (u.alive) this.bins[u.side][bin(u.x)].push(u);
    for (let i = 0, n = live.length; i < n; i++) { const u = live[i]; if (u.alive) this.think(u, dt); }
    for (const u of live) if (u.alive && u.hp <= 0 && u.fuse === 0) this.fall(u);
    for (let i = live.length - 1; i >= 0; i--) if (!live[i].alive) this.units.release(live[i]);
    for (const c of this.castles) if (c.flash > 0) c.flash -= dt;
    this.fly(dt);
  }
  walk(u, tx, ty, dt) {
    const dx = tx - u.x, dy = ty - u.y, l = Math.hypot(dx, dy), s = u.d.speed * dt; if (l < 1e-4) return 0;
    const k = Math.min(1, s / l); u.x += dx * k; u.y += dy * k; if (Math.abs(dx) > 0.02) u.face = dx < 0 ? -1 : 1; return Math.min(s, l);
  }
  think(u, dt) {
    const d = u.d, dir = u.side ? -1 : 1;
    if (u.flash > 0) u.flash -= dt;
    if (u.wake > 0) { u.wake -= dt; return; }
    u.anim += dt;
    if (u.fuse > 0) { u.fuse -= dt; u.charge = 1 - Math.max(0, u.fuse) / d.boom.fuse; if (u.fuse <= 0) this.explode(u); return; }
    if (u.hp <= 0) return;                                                     // handled after everyone has acted
    let moving = false, acting = false;
    switch (u.state) {
      case 'fly': {                                                            // the Firebird strafes across the field and leaves
        if (!u.locked) { u.locked = true; u.destX = u.side ? FIELD.left - 1 : FIELD.right + 1; u.destY = u.y + 0.5; }
        this.walk(u, u.destX, u.destY, dt); moving = true; acting = this.attack(u, dt, null, true);
        if (Math.abs(u.x - u.destX) < 0.1) { u.alive = false; this.emit('leave', u); } break;
      }
      case 'friend': {
        if (!this.valid(u) || u.target.d.name !== d.friend.unit) { u.target = null; for (const b of this.bins[u.side]) for (const o of b) if (!u.target && o.alive && o.fuse === 0 && o.d.name === d.friend.unit) { u.target = o; u.targetId = o.id; } }
        if (!u.target) { const home = this.castles[u.side].x + dir * 1.5; if (Math.abs(home - u.x) > 0.1) { this.walk(u, home, u.lane, dt); moving = true; } break; }   // waits at home for an Elder Tree
        if (Math.hypot(u.target.x - u.x, u.target.y - u.y) > d.melee) { this.walk(u, u.target.x, u.target.y, dt); moving = true; }
        else { const t = u.target; t.hp += d.friend.heal; t.maxHp = Math.max(t.maxHp, t.hp); t.dmg += d.friend.buff; t.size += d.friend.grow; this.emit('buff', t); u.alive = false; }
        break;
      }
      case 'dropper': case 'dozer': case 'plant': case 'post': {
        const foe = u.state === 'post' && d.act !== 'none' ? this.acquire(u, dt) : null;
        if (foe && this.inReach(u, foe)) { acting = this.attack(u, dt, foe); break; }
        const s = this.walk(u, u.x + dir, u.lane, dt); moving = true; u.walked += s;
        if (u.state === 'dropper') { u.gapLeft -= s; if (u.gapLeft <= 0) { u.gapLeft += d.gap; this.spawnChild(d.spawn, u.side, u.x, u.y, u.elite); this.emit('lay', u); } }
        if (u.state === 'dozer') this.around(u.x, u.y, d.dozer, 1 - u.side, o => { if (!o.held && o.state !== 'fly') { o.held = u; this.emit('caught', o); } });
        if (u.walked >= d.dist) { if (u.state === 'dropper') u.hp = 0; else u.state = u.state === 'dozer' ? 'parked' : 'hold'; } break;
      }
      case 'parked': break;
      case 'hold': case 'fight': {
        if (d.act === 'heal' || d.act === 'nest' || d.act === 'layer' || d.act === 'area') { acting = this.attack(u, dt, null, true); break; }
        if (d.act === 'none') break;
        const foe = this.acquire(u, dt);
        if (u.locked || (foe ? this.inReach(u, foe) : this.castleGap(u) <= Math.max(d.melee, d.range))) { acting = this.attack(u, dt, foe); break; }
        if (u.wind > 0) u.wind = Math.max(0, u.wind - dt * 2);
        if (u.state === 'hold' || u.rooted || u.held) break;
        if (foe) { this.walk(u, foe.x, foe.y, dt); moving = true; }
        else {
          const c = this.castles[1 - u.side], tx = c.invulnerable && dir > 0 ? Math.min(FIELD.hold - (u.id % 12) * 0.12, c.x) : c.x;
          if (Math.abs(tx - u.x) > 0.05) { this.walk(u, tx, u.lane, dt); moving = true; } else u.face = dir;
        }
      }
    }
    if (u.held) { const h = u.held; if (!h.alive) u.held = null; else if (u.state !== 'hold') { u.x += (h.x + dir * -0.35 - u.x) * Math.min(1, dt * 8); } }
    const warn = d.warn && acting; u.charge = warn ? Math.min(1, u.wind / u.windMax) : Math.max(0, u.charge - dt * 6);
    u.acting = acting; u.moving = moving;
    if (u.x <= FIELD.left || u.x >= FIELD.right + 1.2) { u.alive = false; this.emit('leave', u); }
  }
  acquire(u, dt) {
    u.think -= dt;
    if (!this.valid(u)) { u.target = null; }
    if (u.think <= 0 && !u.locked) { u.think = 0.12; const n = this.nearest(u, u.d.search); u.target = n; u.targetId = n ? n.id : 0; }
    return u.target;
  }
  inReach(u, o) { const r = Math.max(u.d.melee, u.d.range) + 0.02, dx = o.x - u.x, dy = o.y - u.y; return dx * dx + dy * dy <= r * r; }
  // Coming into range starts the wind-up. The strike lands when it is full, then the next wind-up begins.
  attack(u, dt, foe, free = false) {
    const d = u.d;
    if (foe) u.face = foe.x < u.x ? -1 : 1;
    if (d.act === 'explode') u.locked = true;                                  // once lit, a bomb always goes off
    u.wind += dt; if (u.wind < u.windMax) return true;
    u.wind -= u.windMax; const raw = u.dmg * d.mult, castle = this.castles[1 - u.side];
    switch (d.act) {
      case 'strike': this.emit('strike', u, foe); if (foe) this.hit(foe, raw); else this.hitCastle(castle, u.dmg * d.castleMult); break;
      case 'shoot': this.shoot(u, foe, foe ? raw : u.dmg * d.castleMult, castle); break;
      case 'area': this.around(u.x, u.y, d.radius, 1 - u.side, o => this.hit(o, raw, true)); this.emit('aura', u); break;
      case 'explode': this.emit('boom', u.x, u.y, d.radius, u); this.around(u.x, u.y, d.radius, 1 - u.side, o => this.hit(o, raw)); if (this.castleGap(u) <= d.radius) this.hitCastle(castle, u.dmg * d.castleMult); u.hp = 0; u.silent = true; break;
      case 'root': if (foe) { foe.rooted = true; this.emit('root', foe); u.alive = false; } else this.hitCastle(castle, u.dmg * d.castleMult); break;
      case 'heal': if (u.hp < d.max * u.elite) u.hp = Math.min(d.max * u.elite, u.hp + raw); u.maxHp = d.max * u.elite; break;
      case 'nest': {
        const max = d.max * u.elite; u.maxHp = max;
        if (u.hp < max) { u.hp = Math.min(max, u.hp + raw); u.windMax = d.every; }
        else { u.windMax = d.spawnEvery; if (u.grown) { this.spawnChild(d.spawn, u.side, u.x + (u.side ? -0.3 : 0.3), u.y, u.elite); this.emit('nest', u); } u.grown = true; } break;
      }
      case 'layer': if (u.made < d.count) { const x = u.x + (u.side ? -1 : 1) * (d.dmg + u.made); this.spawnChild(d.spawn, u.side, x, u.y, u.elite); this.emit('layshot', u, x); u.made++; } else u.hp = 0; break;
    }
    return true;
  }
  shoot(u, foe, raw, castle) {
    const s = this.shots.get(); this.emit('shoot', u); if (!s) { if (foe) this.hit(foe, raw); return; }
    const tx = foe ? foe.x : castle.x, ty = foe ? foe.y : u.y, l = Math.abs(tx - u.x);
    Object.assign(s, { id: uid++, kind: u.d.shot || 'FireProj', x: u.x, y: u.y + 0.1, x0: u.x, y0: u.y + 0.1, px: u.x, py: u.y, t: 0, dur: Math.max(0.12, l / 9 + (u.d.lob ? 0.2 : 0)), lob: u.d.lob ? 0.5 + l * 0.22 : 0.05, target: foe, targetId: foe ? foe.id : 0, castle: foe ? null : castle, tx, ty, dmg: raw, side: u.side });
  }
  fly(dt) {
    const S = this.shots.live;
    for (let i = S.length - 1; i >= 0; i--) {
      const s = S[i]; s.t += dt; const k = Math.min(1, s.t / s.dur), o = s.target, ok = o && o.alive && o.id === s.targetId;
      if (ok) { s.tx = o.x; s.ty = o.y; }
      s.px = s.x; s.py = s.y; s.x = s.x0 + (s.tx - s.x0) * k; s.y = s.y0 + (s.ty - s.y0) * k + Math.sin(k * Math.PI) * s.lob;
      if (k >= 1) { if (ok) this.hit(o, s.dmg); else if (s.castle) this.hitCastle(s.castle, s.dmg); this.emit('impact', s); this.shots.release(s); }
    }
  }
  fall(u) {
    if (u.d.boom && !u.silent) { u.fuse = u.d.boom.fuse; u.charge = 0; u.hp = 0; this.emit('fuse', u); return; }
    u.silent = false; u.alive = false; this.emit('die', u);
  }
  explode(u) {
    const b = u.d.boom; this.emit('boom', u.x, u.y, b.radius, u); this.around(u.x, u.y, b.radius, 1 - u.side, o => { if (o !== u) this.hit(o, b.dmg * (1 + (u.elite - 1) * 0.5)); });
    if (this.castleGap(u) <= b.radius) this.hitCastle(this.castles[1 - u.side], b.dmg);
    u.alive = false; this.emit('die', u);
  }
}
