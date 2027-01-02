// Draws a match, or the battle behind the main menu. Reads the simulation, never changes it.
import { UNITS, RES_SPRITES, ART } from '../data.js';
import { W, H } from '../sim/board.js';
import { TEAMS } from '../engine/fxmodes.js';
const LIT = { coal: [1, .5, .2], gold: [1, .85, .3], souls: [.75, .35, 1], stone: [.75, .8, .95], water: [.3, .5, 1], wood: [.85, .6, .35] };
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const WARM = [1, .55, .22], COOL = [.55, .75, 1], GREEN = [.5, 1, .45];
// The Firebird's frames differ in size. `at` is the middle of its body in each one (pixels from the top left), so the body stays put while the wings beat.
const BIRD = { at: [[80, 56], [79, 35], [80, 35], [81, 35]], beat: .26, y: .8 };
export const VIEWS = { board: { x: 2, y: 3.12, half: 4.1 }, battle: { x: 2, y: 12, half: 3.5 }, menu: { x: 2, y: 12, half: 3.5 } };
export class Scene {
  constructor(renderer, frames, fx, settings) {
    this.R = renderer; this.F = frames; this.fx = fx; this.s = settings; this.cam = { ...VIEWS.battle }; this.from = { ...this.cam }; this.to = VIEWS.battle; this.ct = 1; this.art = 0; this.order = []; this.cells = new Map(); this.time = 0; this.o = { color: null, alpha: 1, flash: 0, glow: 0, occ: 0, rot: 0, charge: 0, chargeColor: null }; this.wait = 0; this.go = 0; this.red = [1, .25, .2];
    this.unitFrames = {}; for (const u of Object.values(UNITS)) this.unitFrames[u.name] = { walk: u.walk.map(n => frames[n]).filter(Boolean), atk: u.atk.map(n => frames[n]).filter(Boolean), grow: u.grow?.map(n => frames[n]).filter(Boolean) };
  }
  look(view, instant = false) { this.from = { ...this.cam }; this.to = VIEWS[view]; this.view = view; this.ct = instant ? 1 : 0; if (instant) Object.assign(this.cam, this.to); }
  reset(art) { this.art = art; this.cells.clear(); this.fx.clear(); this.go = 0; }
  opt(p) { const o = this.o; o.color = null; o.alpha = 1; o.flash = o.glow = o.occ = o.rot = o.charge = 0; o.chargeColor = null; return Object.assign(o, p); }
  update(dt, real) {
    this.time += dt; this.dt = dt; if (this.ct < 1) { this.ct = Math.min(1, this.ct + real / .45); const k = ease(this.ct); for (const a of ['x', 'y', 'half']) this.cam[a] = this.from[a] + (this.to[a] - this.from[a]) * k; }
    if (this.go > 0) this.go -= dt; this.fx.update(dt);
  }
  draw(battle, board, race) {
    const R = this.R, c = this.cam; R.team = race; R.fx.ao = this.s.ao; R.fx.light = this.s.light; R.fx.grade = this.s.grade; R.fx.charge = this.s.charge; R.fx.bloom = this.s.bloom; R.fx.brightness = this.s.brightness; R.fx.gradeAmount = this.s.gradeAmount;
    R.begin({ x: c.x + this.fx.ox, y: c.y + this.fx.oy, half: c.half }, this.time);
    if (c.y - c.half < 8) { if (board) this.board(board); }
    if (c.y + c.half > 8.2) this.battle(battle, race);
    this.fx.draw(R, this.fx.top); this.fx.lights(R); R.end();
  }
  board(b) {
    const R = this.R, F = this.F, o = this.o, t = this.time, turn = Math.PI / 2;
    R.sprite(F['board-wall'], 1.86, 3.1, 2.12, 2.12);
    R.sprite(F.lb17tqo, -2.55, 3, .96, 1.4);
    const bs = b.sorted ||= []; if (bs.length !== b.buildings.length || bs.v !== b.buildings[b.buildings.length - 1]) { bs.length = 0; bs.push(...b.buildings); bs.v = b.buildings[b.buildings.length - 1]; bs.sort((p, q) => q.y - p.y); }
    for (const k of bs) { const s = 2 * (11 - k.y) / 7, age = (k.age = (k.age || 0) + this.dt), pop = age < .3 ? .6 + Math.sin(age / .3 * 2.2) * .5 : 1, pulse = k.t < .25 ? 1 + Math.sin(k.t / .25 * Math.PI) * .12 : 1; R.sprite(F[k.sprite], k.x, k.y, s * pop, s * pop * pulse, this.opt({ occ: .8 })); }
    R.sprite(F.lb17tqoFG, -2.55, 3, .96, 1.4);
    R.sprite(F.matchingboardbackground, 2, 3.14, 1.58, 2, this.opt({ rot: turn }));
    const race = b.race, seen = this.cells, k = 1 - Math.exp(-this.dt * 22);
    for (let i = 0; i < b.cells.length; i++) {
      const c = b.cells[i]; if (!c) continue; const x = i % W, y = (i / W) | 0;
      if (c.vx === undefined) { c.vx = x; c.vy = y >= H ? 7.6 : y; }
      c.vx += (x - c.vx) * k; c.vy += (y - c.vy) * k; if (y >= H) { c.vy = 7.6; continue; }
      const res = race.res[c.type], f = F[RES_SPRITES[res]], sel = b.sel === i, uses = b.canSwap || b.phase === 'payout' ? b.uses[i] : 0, p = uses ? .5 + .5 * Math.sin(t * 7 + x + y) : 0;
      if (uses) { const q = LIT[res]; R.shape(1, c.vx, c.vy, 1.35 + p * .2, 1.35 + p * .2, q[0], q[1], q[2], .55 + p * .3, .8); R.light(c.vx, c.vy, 1.4, q[0], q[1], q[2], .55); if (uses > 1) R.shape(1, c.vx, c.vy, 1.7, 1.7, 1, .95, .6, .35 + p * .4, 1); }
      const s = (sel ? 3.45 + Math.sin(t * 9) * .12 : 2.8 + p * .22) ; R.sprite(f, c.vx, c.vy, s, s, this.opt({ occ: 1, glow: uses ? .25 + p * .3 : sel ? .35 : 0, rot: sel ? Math.sin(t * 6) * .06 : 0 }));
      if (sel) R.light(c.vx, c.vy, 1.8, 1, 1, .9, .7);
    }
    R.sprite(F.matchingboard, 2, 3.14, 1.58, 2, this.opt({ rot: turn, occ: .5 })); const dark = this.s.light === 2 || this.s.light === 5 ? 2.6 : 1;   // the board stays readable in the dark lighting styles
    R.light(2, 3, 7, 1, .86, .68, .55 * dark); R.light(2, 3, 4.5, 1, .9, .75, .25 * dark); R.light(-2.55, 3.4, 3.6, .9, 1, .85, .6 * dark);
    this.fx.draw(R);
    if (this.wait) R.sprite(F.ParticleSpriteSheet_6, 2, 3, 5.5 + Math.sin(t * 5) * .15, 5.5 + Math.sin(t * 5) * .15, this.opt({ glow: .4, rot: Math.sin(t * 2.3) * .05 }));
    if (this.go > 0) for (let i = 0; i < 3; i++) { const g = 1 - this.go; R.sprite(F.ParticleSpriteSheet_3, 1 + i, 4.6 - i * 1.3 + g * .6, 3.4, 3.4, this.opt({ rot: (i - 1) * .4, alpha: Math.min(1, this.go * 2.5), glow: .5 })); }
  }
  battle(b, race) {
    const R = this.R, F = this.F, A = ART[this.art], fx = this.fx, t = this.time;
    R.sprite(F[A.bg], 2, 12, .7, .7); R.sprite(F[A.fg], 2, 10.55, .727, 1);
    R.light(5.5, 15, 7, 1, .95, .8, .35);
    if (this.s.light === 2 || this.s.light === 5) for (let i = 0; i < 7; i++) R.light(-4.5 + i * 2.2, 9.4, 3.8, 1, .82, .6, .36);   // a low glow on the field, so units without fire can be seen
    for (const c of b.castles) { if (!c.race || c.x > 10) continue; const r = c.hp / c.maxHp, n = r > .75 ? 0 : r > .5 ? 1 : r > 0 ? 2 : 3, f = F[c.sprites[n]], base = 9.88, dir = c.side ? -1 : 1;
      R.sprite(f, c.x - .14 * dir, base + f.h * .7 / 2, .7 * dir, .7, this.opt({ occ: 1, color: c.flash > 0 && this.s.flash ? this.red : null })); R.sprite(F[A.border], c.x - .14 * dir, base + F[A.border].h * .35 - .06, .72 * dir, .7);
      if (c.race === 'fire' && r > 0) R.light(c.x, base + 1, 3, 1, .5, .2, .8 + Math.sin(t * 7) * .1); else if (r > 0) R.light(c.x, base + .9, 2.4, 1, .84, .62, .75); }
    const L = this.order; L.length = 0; for (const u of b.units.live) if (u.wake <= 0 && R.visible(u.x, u.y, 1)) L.push(u); else if (u.wake <= 0) R.stats.culled++; L.sort((p, q) => q.y - p.y || p.id - q.id);
    // Everything on the field is drawn from back to front by where it stands: a unit in front of a fire hides its sparks.
    for (const u of L) u._z = u.y;
    for (const s of b.shots.live) { s._z = s.y0 + (s.ty - s.y0) * Math.min(1, s.t / s.dur) - .1; L.push(s); }
    for (const q of fx.p.live) { q._z = q.z - 1e-4; L.push(q); }
    L.sort((p, q) => q._z - p._z || p.id - q.id || 0);
    fx.draw(R, fx.under); for (const e of L) e.d ? this.unit(e, race) : e.kind ? this.shot(e) : fx.one(R, e);
  }
  shot(s) {
    const R = this.R, fx = this.fx, t = this.time, [n, c, g] = fx.shotFrame(s.kind), f = this.F[n], an = Math.atan2(s.y - s.py, s.x - s.px);
    if (this.dt > 0) fx.trail(s.px, s.py, s.x, s.y, c, { f, rot: an, scale: 1.3, id: s.id, glow: g, w: s.lob > .2 ? .17 : .12 });
    R.sprite(f, s.x, s.y, 1.3, 1.3, this.opt({ rot: s.kind === 'StoneProj' ? t * 9 : an, glow: g * .8 })); if (g > .3) R.light(s.x, s.y, 1.1, c[0], c[1], c[2], .9);
  }
  unit(u, race) {
    const R = this.R, d = u.d, f = this.unitFrames[d.name], bird = u.state === 'fly', wing = bird ? (u.anim / BIRD.beat | 0) % 4 : 0; let im;
    if (bird) im = f.walk[wing];
    else if (f.grow && u.state === 'hold') { const r = u.hp / (d.max * u.elite); im = f.grow[r >= 1 ? 3 : r > .5 ? 2 : r > .25 ? 1 : 0] || f.grow[0]; }
    else { const A = u.acting && f.atk.length ? f.atk : f.walk, per = (u.acting ? u.windMax * .25 : d.speed / 120 + .14) * d.anim; im = A[u.acting || u.moving ? (u.acting ? Math.min(A.length - 1, (u.wind / u.windMax * A.length) | 0) : (u.anim / per | 0) % A.length) : 0]; }
    if (!im) return; const boss = /Boss/.test(d.name), s = u.size * (1 + (9.5 - u.y) * .12), lunge = u.acting && d.act === 'strike' && u.wind < .12 ? .12 * u.face : 0, PX = s / 100, x = bird ? u.x + (im.w * 50 - BIRD.at[wing][0]) * PX * u.face : u.x + lunge, y = bird ? u.y + BIRD.y + (BIRD.at[wing][1] - im.h * 50) * PX : u.y + im.h * s / 2 - .24, team = TEAMS[u.side ? 'enemy' : race] || TEAMS.none;
    const fire = /^Fire|^fighter[34]|^shooter[12]$/.test(d.name);
    R.sprite(im, x, y, s * (u.face < 0 ? -1 : 1), s, this.opt({ occ: 1, color: u.flash > 0 ? this.red : null, glow: fire ? .35 : 0, charge: d.warn ? u.charge : 0, chargeColor: team.main, rot: u.fuse > 0 ? Math.sin(this.time * 40) * .06 : 0 }));
    if (u.rooted) R.sprite(this.F.TreeVineball_4, u.x, u.y - .1, 1.8, 1.8, this.opt());
    if (this.R.fx.light) { if (d.act === 'area') R.light(x, y, boss ? 2.6 : 1.5, 1, .5, .18, 1); else if (fire) R.light(x, y, 1, 1, .5, .2, .45); if (u.charge > .5 && d.warn) R.light(x, y, .9, team.main[0], team.main[1], team.main[2], (u.charge - .5) * 1.2); }
    if (bird && this.dt > 0) {   // follow the real path
      const ghost = this.s.trail === 2, tx = ghost ? x : u.x - .45 * u.face, ty = ghost ? y : u.y + BIRD.y;
      if (u.trailId !== u.id) { u.trailId = u.id; u.trailX = tx; u.trailY = ty; }
      if (Math.abs(tx - u.trailX) > (ghost ? .22 : .03)) { this.fx.trail(u.trailX, u.trailY, tx, ty, WARM, { f: im, scale: s, flip: u.face < 0, id: u.id, w: .2, k: 2.6, glow: .8 }); u.trailX = tx; u.trailY = ty; }
    }
    if (d.act === 'area' && this.dt > 0 && Math.random() < .5 * this.s.particles) { const up = d.name === 'FireWaller'; this.fx.add({ z: u.y, x: x + (Math.random() - .5) * d.radius, y: up ? u.y - .1 : y - .2, vx: (Math.random() - .5) * .5, vy: up ? 1.5 : -2.6, f: this.F.FireParticles_3, life: .45, s0: 1.3, s1: .2, glow: .9 }); }
    if (u.hp < u.maxHp && u.hp > 0 && u.maxHp >= 20) { const w = .55; R.shape(2, u.x, y + im.h * s / 2 + .09, w, .06, .05, .05, .07, .8); R.shape(2, u.x - w / 2 * (1 - u.hp / u.maxHp), y + im.h * s / 2 + .09, w * u.hp / u.maxHp, .04, team.main[0], team.main[1], team.main[2], 1, .2); }
  }
}
