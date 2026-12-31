// The dungeon view. Contract: docs/design.md section 5. Reads engine state, never changes it.
import * as Sprites from '../sprites.js';
import { DIRS, clamp, rgb, hash, BAYER, PAL } from './util.js';
import * as Art from './art.js';
import { createLight, TINT } from './light.js';
import { createRenderer } from './render.js';
import { createParticles, K } from './particles.js';
import { createCritters } from './critters.js';
import { createSmear, HITS_AT } from './smear.js';
import { decorate } from './decor.js';

export { createMenuLife } from './menu-life.js';
const BACK = .4, PIXELS = 72000; // the eye sits this far behind the cell centre; target number of drawn pixels
const TYPES = ['dagger', 'sword', 'axe', 'spear'];

export async function createView(canvas, opts = {}) {
  await Sprites.load();
  const reduced = opts.reducedMotion || (() => false), shakeLevel = opts.shake || (() => 1);
  const ctx = canvas.getContext('2d', { alpha: false }), low = document.createElement('canvas'), lctx = low.getContext('2d', { alpha: false });
  const R = createRenderer(), { V } = R, arches = Art.buildArches(), shop = Art.buildShop(), smear = createSmear(R);
  const FLOOR = { key: '', w: 0, h: 0 }, broken = new Map(); // which pots are already in pieces, per floor
  let cells = [], doors = new Map(), light = null, ents = [], things = new Map(), packs = new Map(), gobs = new Map(), torches = [], drips = [], decor = null, player = { x: .5, y: .5, dx: 0, dy: -1, d: 0 };
  let WT = 0, last = 0, raf = 0, paused = false, freeze = 0, rate = 1, gain = 1, gainTo = 1, gainRate = 3, shake = 0, shakeT = 0, eyeH = .5, eyeTo = .5, combat = null, lean = 0, nudge = 0, nudgeT = 1, glow = 0, still = false, lastHit = -1, lastSwing = null, lastSpot = null, moteT = 0, emberT = 0, ms = 0, scale = 3, dpr = 1, cssW = 1, cssH = 1;
  const vig = { c: 0, k: 0, fade: 2 }, timers = [], drawn = [], cam = { x: .5, y: .5, a: 0, vx: 0, vy: 0, va: 0 }; let tw = null;
  const parts = createParticles(R, (x, y) => { parts.burst('splash', { x, y, h: 0 }); ambient('drip', { x, y }); });

  // ---- floor ------------------------------------------------------------------------------------------
  const grid = {
    w: 0, h: 0, solid: (x, y) => x < 0 || y < 0 || x >= grid.w || y >= grid.h || cells[y * grid.w + x] === 1,
    door: (x, y) => cells[y * grid.w + x] === 2 ? doors.get(x + y * 64) : null,
    shut: (x, y) => { const d = grid.door(x, y); return d && d.want < 1 && d.open <= 0 ? d : null; },
    blocked(x0, y0, x1, y1) { const d = grid.door(x0 | 0, y0 | 0); if (!d || d.open > .5) return false; const m = d.vert ? d.x + .5 : d.y + .5; return d.vert ? (x0 - m) * (x1 - m) <= 0 : (y0 - m) * (y1 - m) <= 0; },
  };
  const isOpen = t => !!(t.open || t.kind === 'chest' && t.used);
  const THING = {
    chest: t => ({ h: .4, rows: 10, light: { r: 2, i: .5, tint: TINT.gold } }), shop: () => ({ h: .88, rows: 20, light: { r: 3.4, i: .7, tint: TINT.warm, fl: 1 } }), camp: () => ({ h: .52, rows: 12, light: { r: 4.2, i: .95, tint: TINT.warm, fl: 1 } }),
    stairs: () => ({ h: .94, rows: 19, light: { r: 2.2, i: .42, tint: TINT.day } }), entrance: () => ({ h: .94, rows: 19, light: { r: 3.6, i: .85, tint: TINT.day } }),
  };
  function setFloor(state) {
    const f = state.floor, t0 = performance.now(); FLOOR.key = `${state.seed}:${f.n}`; FLOOR.w = grid.w = f.w; FLOOR.h = grid.h = f.h; still = !!reduced();
    cells = new Uint8Array(f.w * f.h); for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) cells[y * f.w + x] = (f.cells[y] || '')[x] === '#' || !(f.cells[y] || '')[x] ? 1 : 0;
    doors = new Map(); things = new Map(); packs = new Map(); gobs = new Map(); ents = []; combat = null; smear.step(9);
    for (const t of f.things || []) if (t.kind === 'door') { const o = t.open ? 1 : 0, d = { id: t.id, x: t.x, y: t.y, vert: grid.solid(t.x, t.y - 1) && grid.solid(t.x, t.y + 1), open: o, want: o }; doors.set(t.x + t.y * 64, d); cells[t.y * f.w + t.x] = 2; }
    light = createLight(grid); R.setFloor(grid, light, f.zone); parts.setGrid(grid);
    decor = decorate(grid, f, state.seed); torches = decor.torches; drips = decor.drips;
    for (const t of torches) { ents.push({ ...t, type: 'torch', h: .36, el: .4, bias: .3 }); light.add({ x: t.x, y: t.y, r: 3.6, i: .85, fl: 1, ph: t.ph * 7 }); }
    for (const p of decor.props) ents.push({ ...p, type: 'prop', bias: p.face ? .16 : 0 });
    const gone = broken.get(FLOOR.key) || broken.set(FLOOR.key, new Set()).get(FLOOR.key);
    decor.pots.forEach((p, i) => { if (!gone.has(i)) ents.push({ ...p, type: 'pot', id: 'p' + i, i }); });
    decor.plants.forEach((p, i) => ents.push({ ...p, type: 'plant', id: 'f' + i, poked: 9, bias: .06 }));
    for (const e of decor.eyes) ents.push({ ...e, type: 'eyes', h: .09 });
    critters.set(decor.critters); for (const c of critters.list) { ents.push(c); if (c.hole) ents.push({ type: 'hole', x: c.hole[0], y: c.hole[1], h: .1, face: c.face, bias: .12 }); }
    for (const t of f.things || []) if (THING[t.kind]) { const e = { ...THING[t.kind](t), type: 'thing', kind: t.kind, id: t.id, x: t.x + .5 - (t.kind !== 'camp' && t.facing != null ? DIRS[t.facing][0] * .2 : 0), y: t.y + .5 - (t.kind !== 'camp' && t.facing != null ? DIRS[t.facing][1] * .2 : 0), open: isOpen(t), used: !!t.used, ph: t.x }; things.set(t.id, e); ents.push(e); e.lamp = light.add({ x: e.x, y: e.y, ph: t.x * 3 + t.y, ...e.light }); if (e.kind === 'chest' && e.open) e.lamp.gain = .15; }
    for (const r of f.rooms || []) if (/king|boss/.test(r.kind)) light.add({ x: r.x + r.w / 2, y: r.y + r.h / 2, r: Math.max(r.w, r.h) * .9 + 1, i: .55, tint: TINT.menace, ts: 1.6, ph: 0 });
    for (const p of f.packs || []) addPack(p);
    tw = null; const p = state.player; Object.assign(cam, { x: p.x + .5, y: p.y + .5, a: p.d * Math.PI / 2, vx: 0, vy: 0, va: 0 }); player.d = p.d; pose(0);
    if (state.mode === 'combat' && state.combat) { combat = packs.get(state.combat.packId) || null; settle(); }
    gain = still ? 1 : 0; gainTo = 1; gainRate = 2.4; eyeH = eyeTo = .5; vig.k = 0; shake = freeze = lean = glow = 0;
    api.debug.floorMs = performance.now() - t0; if (paused) frame(0);
  }
  function addPack(p) {
    if (packs.has(p.id)) return packs.get(p.id);
    const live = p.gobs.filter(g => g.alive !== false && g.hp > 0), k = { id: p.id, x: p.x + .5, y: p.y + .5, tx: p.x + .5, ty: p.y + .5, walk: 0, boss: !!p.boss, gobs: [], n: live.length };
    live.forEach((g, i) => { const e = { type: 'gob', id: g.id, kind: g.kind, pack: k, slot: g.slot ?? i, i, ph: hash(i, p.x * 7 + p.y) * 6, x: k.x, y: k.y, ox: 0, oy: 0, h: 0, stun: g.stunned || 0, hurt: 0, wind: 0, windTo: g.windup ? 1 : 0, lunge: 9, knock: 0, dead: 0, hop: 9, rows: 10 }; k.gobs.push(e); gobs.set(g.id, e); ents.push(e); });
    k.gobs.sort((a, b) => a.slot - b.slot); k.gobs.forEach((g, i) => { g.i = i; });
    k.lamp = light.add({ x: k.x, y: k.y, r: k.boss ? 3.4 : 2.4, i: k.boss ? .4 : .26, tint: TINT.menace, ts: k.boss ? 2.2 : 1.7, ph: p.x }); if (!k.n) k.lamp.gain = 0;
    packs.set(p.id, k); form(k, 1); return k;
  }

  // ---- camera -----------------------------------------------------------------------------------------
  function glide(x, y, d, dirName, dur) {
    let a = d * Math.PI / 2, da = a - cam.a; da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI; if (Math.abs(Math.abs(da) - Math.PI) < .01) da = dirName === 'left' ? -Math.PI : Math.PI;
    player.d = d; if (Math.hypot(x - cam.x, y - cam.y) < .01 && Math.abs(da) < .01) { tw = null; return false; }
    if (still) { Object.assign(cam, { x, y, a, vx: 0, vy: 0, va: 0 }); tw = null; return false; }
    tw = { t: 0, dur, x0: cam.x, y0: cam.y, a0: cam.a, vx: cam.vx, vy: cam.vy, va: cam.va, x1: x, y1: y, a1: cam.a + da, step: Math.hypot(x - cam.x, y - cam.y) > .3 }; return true;
  }
  function pose(dt) {
    let bob = 0;
    if (tw) {
      tw.t += dt; const s = Math.min(1, tw.t / tw.dur), s2 = s * s, s3 = s2 * s, h0 = 2 * s3 - 3 * s2 + 1, h1 = s3 - 2 * s2 + s, h2 = 1 - h0, d = tw.dur, ox = cam.x, oy = cam.y, oa = cam.a;
      cam.x = h0 * tw.x0 + h1 * d * tw.vx + h2 * tw.x1; cam.y = h0 * tw.y0 + h1 * d * tw.vy + h2 * tw.y1; cam.a = h0 * tw.a0 + h1 * d * tw.va + h2 * tw.a1;
      if (dt > 0) { cam.vx = clamp((cam.x - ox) / dt, -5, 5); cam.vy = clamp((cam.y - oy) / dt, -5, 5); cam.va = clamp((cam.a - oa) / dt, -9, 9); }
      if (tw.step) bob = Math.sin(s * Math.PI) * .02; if (s >= 1) { cam.vx = cam.vy = cam.va = 0; tw = null; }
    }
    const a = cam.a; V.dx = Math.sin(a); V.dy = -Math.cos(a); if (Math.abs(V.dx) < 1e-6) V.dx = 1e-6; if (Math.abs(V.dy) < 1e-6) V.dy = 1e-6;
    let n = 0; if (nudgeT < 1) { nudgeT = Math.min(1, nudgeT + dt / .15); n = Math.sin(nudgeT * Math.PI) * nudge; }
    V.ex = cam.x - V.dx * (BACK - n) - V.dy * lean; V.ey = cam.y - V.dy * (BACK - n) + V.dx * lean; V.EH = eyeH - bob; V.moving = !!tw || nudgeT < 1;
    player.x = cam.x; player.y = cam.y; player.dx = V.dx; player.dy = V.dy;
  }

  // ---- goblins ----------------------------------------------------------------------------------------
  // Where each member of a pack stands. In a fight they make one row across the picture, sized so that nobody covers anybody.
  const row = { h: 0 };
  function form(k, q) {
    const n = k.gobs.length; if (!n) return;
    if (k === combat) {
      const d = player.d, [i, j] = DIRS[d], rx = -j, ry = i, cx = Math.floor(k.tx), cy = Math.floor(k.ty), px = Math.round(cam.x - .5), py = Math.round(cam.y - .5), F = V.F;
      const open = s => { const a = grid.solid(cx + rx * s, cy + ry * s) || grid.door(cx + rx * s, cy + ry * s), b = grid.solid(px + rx * s, py + ry * s); return [a, b]; };
      const cap = Math.max(3, Math.round(V.H * .033)), L = open(-1), M = open(1), kings = k.gobs.filter(g => g.kind === 'King').length; let best = null;
      for (const D of [1, .86, .72, .6, .55]) {
        const z = D + BACK, lim = o => Math.min(o[0] ? .5 : 1.25, o[1] ? .5 * z / .9 : 9, V.W / 2 / F * z * .97), l = lim(L), r = lim(M), avail = (l + r) * F / z; let p = 0;
        for (let q = 1; q < 16; q++) { const kq = Math.round(q * 1.4), w = (n - kings) * 9.5 * q + kings * 12 * kq; if (w > avail || q > cap || kings && 14 * kq > F * .97 / z) break; p = q; }
        if (p && (!best || p > best.p)) best = { p, z, D, l, r, avail };
      }
      if (!best) best = { p: 2, z: 1.4, D: 1, l: .5, r: .5, avail: F / 1.4 };
      const kq = Math.round(best.p * 1.4), widths = (n - kings) * 9.5 * best.p + kings * 12 * kq, gap = Math.min(best.p * 3, (best.avail - widths) / Math.max(1, n)), toW = best.z / F, room = widths + gap * (n - 1); let at = clamp(0, -best.l / toW + room / 2, best.r / toW - room / 2) - room / 2;
      if (best.l / toW + best.r / toW < room) at = (best.r - best.l) / 2 / toW - room / 2;
      for (const g of k.gobs) {
        const p = g.kind === 'King' ? kq : best.p, w = g.kind === 'King' ? 12 * kq : 9.5 * best.p, lat = (at + w / 2) * toW, bx = px + .5 + i * best.D - k.x, by = py + .5 + j * best.D - k.y; at += w + gap;
        g.ox += (bx + rx * lat - g.ox) * q; g.oy += (by + ry * lat - g.oy) * q; g.h += (p * 10 * toW - g.h) * q;
      }
      row.h = best.p; return;
    }
    const dx = cam.x - k.x, dy = cam.y - k.y, ax = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy) || 1], rx = -ax[1], ry = ax[0], spread = [0, .19, .25, .29][Math.min(3, n - 1)];
    k.gobs.forEach((g, i) => { const lat = n > 1 ? (i / (n - 1) * 2 - 1) * spread : 0, dep = n > 1 ? (i & 1 ? .13 : -.1) : 0, h = (Art.KINDS[g.kind] || Art.KINDS.Normal).h * [1, .9, .8, .74][Math.min(3, n - 1)]; g.ox += (rx * lat + ax[0] * dep - g.ox) * q; g.oy += (ry * lat + ax[1] * dep - g.oy) * q; g.h += (h - g.h) * q; });
  }
  const settle = () => { for (const k of packs.values()) { k.x = k.tx; k.y = k.ty; form(k, 1); for (const g of k.gobs) { g.x = k.x + g.ox; g.y = k.y + g.oy; } light.move(k.lamp, k.x, k.y); } };
  function stepPacks(dt) {
    const q = still ? 1 : 1 - Math.exp(-dt * 13);
    for (const k of packs.values()) {
      const dx = k.tx - k.x, dy = k.ty - k.y, d = Math.hypot(dx, dy), v = dt * 3.1; k.walk = d > .01 ? 1 : Math.max(0, k.walk - dt * 5); if (d <= v || still) { k.x = k.tx; k.y = k.ty; } else { k.x += dx / d * v; k.y += dy / d * v; }
      if (d > .01 && Math.hypot(k.x - k.lamp.x, k.y - k.lamp.y) > (d <= v ? .01 : .3)) light.move(k.lamp, k.x, k.y);
      if (dt > 0 || still) form(k, q);
      for (let i = k.gobs.length - 1; i >= 0; i--) {
        const g = k.gobs[i]; g.hurt = Math.max(0, g.hurt - dt); g.wind += clamp(g.windTo - g.wind, -dt * 9, dt * 9); g.lunge += dt; g.hop += dt; g.knock *= Math.exp(-dt * 9);
        const l = g.lunge < .24 && !still ? Math.sin(g.lunge / .24 * Math.PI) : 0, tox = cam.x - (k.x + g.ox), toy = cam.y - (k.y + g.oy), m = Math.hypot(tox, toy) || 1, push = l * .3 - g.knock - g.wind * .05; g.push = push; g.x = k.x + g.ox + tox / m * push; g.y = k.y + g.oy + toy / m * push; g.l = l;
        if (g.dead && (g.dead += dt) > .42) { gobs.delete(g.id); ents.splice(ents.indexOf(g), 1); k.gobs.splice(i, 1); if (!k.gobs.length) k.lamp.gain = 0; }
      }
    }
  }

  // ---- drawing ----------------------------------------------------------------------------------------
  const o = { z: 0, cx: 0, base: 0, px: 1, py: 1, shear: 0, wave: 0, wt: 0, hang: 0, flip: false, face: null, bias: 0, light: 1, flash: 0, fade: 0, plain: 0 };
  function drawEnt(e) {
    let s, h = e.h, el = e.el || 0, rows = e.rows || 10, sq = 1, side = 0; o.shear = 0; o.wave = 0; o.hang = 0; o.flip = false; o.flash = 0; o.fade = 0; o.plain = 0; o.face = e.face || null; o.bias = e.bias || 0; let bright = 0;
    switch (e.type) {
      case 'gob': {
        const k = Art.KINDS[e.kind] || Art.KINDS.Normal, walk = e.pack.walk, r = k.rate * (1 + walk * 1.3), w = still ? 0 : Math.sin(WT * r + e.ph) * (e.stun ? .4 : 1), amp = 1 + walk * 1.5;
        s = Art.goblin(e.kind, e.wind > .3 || e.l > .1); o.shear = w * .95 * (k.tilt || 1) * amp + (still ? 0 : e.wind * 1.6 - e.l * 1.4); el = still ? 0 : Math.abs(w) * .02 * (1 + walk * 2.4) + (e.hop < .3 ? Math.sin(e.hop / .3 * Math.PI) * .1 : 0) + e.l * .04; side = w * .03 * amp * h;
        if (k.squash) sq = 1 + w * .08; sq *= 1 + e.wind * .06 - e.l * .06; if (e.hurt > 0) { o.shear = still ? 0 : 2.2; sq *= .88; if (e.hurt > .1) o.flash = PAL.cream; }
        if (e.dead) { const q = Math.min(1, e.dead / .42); sq *= 1 - q * .75; o.fade = q > .45 ? (q - .45) / .55 : 0; o.shear = still ? 0 : q * 4; } bright = .12; break;
      }
      case 'thing': s = e.kind === 'chest' ? Art.spr('civilized', e.open ? 4 : 3, 25, e.open ? '#a26134' : '#cc8e4c') : e.kind === 'shop' ? shop[still ? 0 : WT * 1.6 & 1] : e.kind === 'camp' ? Art.CAMP[still ? 0 : (WT * 7 | 0) % 3] : e.kind === 'entrance' ? arches.entrance[still ? 0 : WT * 1.1 & 1] : arches.stairs[0]; bright = e.kind === 'camp' || e.kind === 'entrance' ? 9 : .25; break;
      case 'torch': s = Art.FLAMES[still ? 0 : (WT * 7 + e.ph | 0) % 3]; bright = 9; break;
      case 'eyes': { const q = (WT + e.ph) % 4.3; s = q < .1 || q > 4.2 ? Art.EYES_HALF : Art.EYES; rows = 3; h = .05; bright = 9; o.plain = 1; break; }
      case 'prop': s = e.web ? Art.WEB : Art.spr(...e.s, e.tint); if (e.web) rows = 9; if (e.hang && !still) { o.wave = .5; o.wt = WT * 1.3 + e.x; o.hang = 1; } break;
      case 'hole': s = Art.HOLE; rows = 4; o.plain = 1; bright = 9; break;
      case 'pot': s = Art.spr('civilized', 2, 27, e.tint); break;
      case 'plant': {
        const q = e.poked; o.plain = 1; o.wt = WT * 1.7 + e.ph; const twitch = !still && hash(WT * 2 | 0, e.ph * 10 | 0) > .86 ? Math.sin(WT * 42) * .35 : 0, rec = q < 1.2 && !still ? Math.exp(-q * 3.4) * Math.sin(q * 17) : 0;
        if (e.kind === 'vine') { s = Art.VINES[e.v]; rows = s.h - 2; o.hang = 1; o.wave = still ? 0 : .8 * e.sway + rec * 2; } else {
          if (e.kind === 'mushroom') { s = Art.MUSHROOMS[still ? 0 : (WT * .9 + e.ph | 0) & 1]; rows = 6; bright = .55 + (still ? 0 : .12 * Math.sin(WT * 1.4 + e.ph)); } else { const n = e.f.length, g = e.grow ? still ? n - 1 : Math.min(n - 1, (WT * .22 + e.ph) % (n + 7) | 0) : 0; s = Art.spr('natural', ...e.f[g]); if (!e.grow && !still) h *= .94 + .06 * Math.sin(WT * .7 + e.ph); }
          o.wave = still ? 0 : e.sway * .9; o.shear = twitch + rec * 2.6; if (q < .5) sq = 1 - Math.exp(-q * 9) * .4;
        } break;
      }
      default: s = critters.sprite(e, WT, still); o.flip = e.flip; sq = e.sq; o.shear = e.shear * 10; bright = .1;
    }
    let px = V.F * h / e.z / rows; if (!V.moving || e.type === 'gob' && !e.pack.walk && !tw) px = px >= .8 ? Math.max(1, Math.round(px)) : px; if (px < .55) px = .55; if (e.type !== 'gob' && e.type !== 'thing') px = Math.min(px, V.H / 21 | 0);
    o.z = e.z; o.px = px; o.py = px * sq; const cx = V.CX + V.F * (e.lat + side) / e.z, base = V.HY + V.F * (V.EH - el) / e.z; o.cx = Math.round(cx); o.base = Math.round(base) + (o.plain ? 1 : 0);
    if (e.type === 'critter' && e.kind === 'spider') { const x = Math.round(cx), top = R.topAt(x, e.z, null, 0), y1 = Math.min(V.H, o.base - px * 7); for (let y = top; y < y1; y++) if (x >= 0 && x < V.W && (y & 1)) V.px[y * V.W + x] = PAL.plum; }
    o.light = bright > 5 ? 9 : R.hand(e.z * .8) + light.at(e.x, e.y) * 1.3 + bright;
    if (e.type === 'torch') R.halo(o.cx, o.base - px * 7, px * 11 * (still ? 1 : 1 + .06 * Math.sin(WT * 13 + e.ph)), e.z, e.face, e.bias); else if (e.kind === 'camp') R.halo(o.cx, o.base - px * 5, px * 15 * (still ? 1 : 1 + .04 * Math.sin(WT * 12)), e.z, null, 0); else if (e.kind === 'entrance') R.halo(o.cx, o.base - px * 9, px * 14, e.z, null, 0, 90, 150, 190); else if (e.kind === 'mushroom') R.halo(o.cx, o.base - px * 4, px * 8, e.z, null, 0, 30, 110, 190);
    e.shown = R.blit(s, o);
    const bw = px * (s.w - 2), bh = px * (s.h - 2); e.bx = o.cx - bw / 2; e.by = V.HY + V.F * (V.EH - (e.type === 'gob' ? 0 : el)) / e.z - bh; e.bw = bw; e.bh = bh;
    if (e.type === 'gob' && e.stun && !e.dead) for (let i = 0; i < 3; i++) { const a = (still ? 0 : WT * 5) + i * 2.09, x = Math.round(o.cx + Math.cos(a) * px * 4.5), y = Math.round(o.base - o.py * 9.5 + Math.sin(a) * px * 1.2), n = Math.max(2, px >> 1); for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) if (R.visible(x + c, y + b, e.z)) V.px[(y + b) * V.W + x + c] = i & 1 ? PAL.cream : PAL.gold; }
  }
  function render() {
    const { W, H, F } = V, lvl = still ? 0 : shakeLevel(), a = shake * lvl * H / 160;
    V.CX = W / 2 + Math.round(Math.sin(shakeT * 71) * a * 1.6); V.HY = Math.round(H * .5) + Math.round(Math.sin(shakeT * 93 + 1) * a * 1.3); V.gain = gain; V.still = still; V.hand = 1 + glow * .7;
    light.mix(WT, still); R.cast(); R.world(WT);
    drawn.length = 0;
    for (const e of ents) {
      e.shown = 0; if (e.vis === false) continue; const rx = e.x - V.ex, ry = e.y - V.ey, z = rx * V.dx + ry * V.dy; if (z < .3 || z > 11) continue;
      if (e.type === 'eyes' && (z < 2.4 || (WT + e.ph) % 13 > 8 || light.at(e.x, e.y) > .22)) continue; if (e.type === 'critter' && z > 6) continue;
      const lat = -rx * V.dy + ry * V.dx; if (Math.abs(lat) - .6 > z * W / 2 / F) continue; e.z = z; e.lat = lat; const k = e.k = combat && z < 1.7 && e.type !== 'gob' && !e.face ? 1.7 : z; // in a fight nothing small may cover a goblin
      let j = drawn.length; drawn.push(e); while (j > 0 && drawn[j - 1].k < k) { drawn[j] = drawn[j - 1]; j--; } drawn[j] = e;
    }
    const n = parts.sort(); let p = 0;
    for (const e of drawn) { while (p < n && parts.Z[parts.order[p]] > e.k) parts.draw(p++, light); drawEnt(e); } while (p < n) parts.draw(p++, light);
    smear.draw(); if (vig.k > .01) R.vignette(vig.c, vig.k);
    lctx.putImageData(V.img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(low, 0, 0, W * scale, H * scale);
  }

  // ---- time -------------------------------------------------------------------------------------------
  function step(real) {
    still = !!reduced(); let dt = real * rate; shakeT += real; shake = Math.max(0, shake - real * 3.2); if (freeze > 0) { freeze -= dt; dt = freeze < 0 ? -freeze : 0; if (freeze < 0) freeze = 0; }
    WT += dt; gain += clamp(gainTo - gain, -dt * gainRate, dt * gainRate); if (still) gain = gainTo; eyeH += clamp(eyeTo - eyeH, -dt * .9, dt * .9); lean *= Math.exp(-dt * 7); glow = Math.max(0, glow - dt * 1.6); vig.k = Math.max(0, vig.k - dt * vig.fade);
    pose(dt); stepPacks(dt); critters.step(WT, dt, still); smear.step(dt);
    for (const d of doors.values()) if (d.open !== d.want) d.open = still ? d.want : clamp(d.open + Math.sign(d.want - d.open) * dt * 2.6, 0, 1);
    for (const e of ents) if (e.type === 'plant') e.poked += dt;
    if (dt > 0 && !still) scenery(dt); parts.step(dt);
    for (let i = 0; i < timers.length; i++) if (WT >= timers[i].at) { timers[i].go(); timers.splice(i--, 1); }
  }
  function scenery(dt) {
    if ((moteT -= dt) < 0) { moteT = .16; const a = Math.random() * 6.28, r = Math.random() * 2.6, x = cam.x + V.dx * 1.6 + Math.cos(a) * r, y = cam.y + V.dy * 1.6 + Math.sin(a) * r; if (!grid.solid(x | 0, y | 0) && light.at(x, y) > .12) parts.emit(K.mote, x, y, .15 + Math.random() * .75, (Math.random() - .5) * .07, (Math.random() - .5) * .07, (Math.random() - .5) * .05, rgb(Math.random() < .5 ? '#8a745c' : '#cc8e4c'), .004, 5); }
    if ((emberT -= dt) < 0) {
      emberT = .22; const t = torches[Math.random() * torches.length | 0]; if (t && Math.hypot(t.x - cam.x, t.y - cam.y) < 6) parts.burst('ember', { x: t.x, y: t.y, h: .72 });
      for (const e of things.values()) if (Math.hypot(e.x - cam.x, e.y - cam.y) < 6) { if (e.kind === 'camp') { parts.burst('ember', { x: e.x, y: e.y, h: .3 }); if (Math.random() < .05) ambient('campfire', e); } else if (e.kind === 'chest' && !e.open && Math.random() < .3) parts.burst('sparkle', { x: e.x, y: e.y, h: .12 }, { n: 1, r: .22 }); }
    }
    for (const d of drips) if ((d.t -= dt) < 0) { d.t = 2.5 + Math.random() * 5; if (Math.hypot(d.x - cam.x, d.y - cam.y) < 5) parts.emit(K.drip, d.x, d.y, .98, 0, 0, 0, rgb('#9ad0f0'), .012, 3); }
  }
  const wait = s => paused ? Promise.resolve() : new Promise(go => timers.push({ at: WT + s * (still ? .6 : 1), go }));
  function frame(now) {
    raf = paused ? 0 : requestAnimationFrame(frame); if (!light) return; const dt = clamp(last ? (now - last) / 1000 : 0, 0, .05); last = now; const t0 = performance.now(); step(dt); render(); const q = performance.now() - t0; ms = ms ? ms * .95 + q * .05 : q;
  }
  function ambient(name, p) { if (!api.onAmbient) return; const d = Math.hypot(p.x - cam.x, p.y - cam.y); if (d < 7) api.onAmbient(name, { pan: clamp((-(p.x - V.ex) * V.dy + (p.y - V.ey) * V.dx) / Math.max(.6, d), -1, 1), distance: d }); }
  const critters = createCritters({ grid, player: () => player, ambient, seen(x, y) { const q = R.project(x, y, .1); return q.z > .3 && q.x > -20 && q.x < V.W + 20 && R.topAt(clamp(q.x | 0, 0, V.W - 1), q.z, null, 0) < 9999; } });

  // ---- events -----------------------------------------------------------------------------------------
  const quake = k => { shake = Math.max(shake, k); }, hold = s => { if (!still) freeze = Math.max(freeze, s); }, tint = (c, k, fade = 2) => { vig.c = rgb(c); vig.k = k; vig.fade = fade; };
  const ahead = (d, h = .35, side = 0) => ({ x: cam.x + V.dx * d - V.dy * side, y: cam.y + V.dy * d + V.dx * side, h });
  const body = g => { const m = Math.hypot(cam.x - g.x, cam.y - g.y) || 1; return { x: g.x + (cam.x - g.x) / m * .08, y: g.y + (cam.y - g.y) / m * .08, h: g.h * .5 }; };
  const front = (d = .45) => ahead(d, .1), away = (g, k) => { const m = Math.hypot(g.x - cam.x, g.y - cam.y) || 1; return { dx: (g.x - cam.x) / m * k, dy: (g.y - cam.y) / m * k }; };
  const rare = list => (list || []).filter(Boolean).reduce((a, i) => Math.max(a, i.tier || 0), -1);
  const shine = (items, p) => { const t = rare(items); if (t >= 3) { parts.burst('sparkle', p, { n: t > 3 ? 46 : 28, tint: Art.TIER[t], r: .3 }); glow = .6; } };
  const PLAY = {
    moved(e) { return glide(e.x + .5, e.y + .5, e.d ?? player.d, null, .27) ? wait(.18) : null; },
    turned(e) { return glide(tw ? tw.x1 : cam.x, tw ? tw.y1 : cam.y, e.d, e.dir, .23) ? wait(.17) : null; },
    bumped(e) { nudge = still ? 0 : .09; nudgeT = 0; if (e.by === 'wall' && !still) parts.burst('dust', { x: cam.x + (e.x + .5 - cam.x) * .46, y: cam.y + (e.y + .5 - cam.y) * .46, h: .3 }, { n: 4 }); return wait(.09); },
    doorOpened(e) { for (const d of doors.values()) if (d.id === e.id) { d.want = 1; light.refresh(d.x + .5, d.y + .5); for (let i = -1; i < 2; i++) parts.burst('dust', { x: d.x + .5 + (d.vert ? 0 : i * .28), y: d.y + .5 + (d.vert ? i * .28 : 0), h: .02 }, { n: 4 }); return wait(.24); } },
    packMoved(e) { const k = packs.get(e.id); if (k) { k.tx = e.x + .5; k.ty = e.y + .5; } },
    packWoke(e) { const k = packs.get(e.id); if (k) k.gobs.forEach((g, i) => { g.hop = -.05 * i; }); },
    combatStart(e) { combat = packs.get(e.packId) || null; if (combat) combat.gobs.forEach((g, i) => { g.hop = -.04 * i; }); if (e.boss) { quake(1); tint('#ae3737', .5, .8); parts.burst('ring', { ...ahead(1), h: 0 }); } return wait(e.boss ? .55 : .26); },
    turn: () => null,
    swing(e, state) {
      const w = e.weapon, type = w && typeof w === 'object' ? w.type : TYPES.find(t => String(w || '').toLowerCase().includes(t)) || 'fists', list = (e.ids || []).map(i => gobs.get(i)).filter(Boolean), g = list[0] || combat?.gobs[0]; let x = V.W / 2, y = V.H * .55, s = V.H * .4;
      if (g) { const q = R.project(g.x, g.y, g.h * .5); x = q.x; y = q.y; s = V.F * g.h / q.z * 1.05; if (type === 'sword' && list.length > 1) x = list.reduce((a, b) => a + R.project(b.x, b.y, 0).x, 0) / list.length; }
      lastSwing = { type, first: true }; smear.start(type, w?.tier ?? e.tier ?? state?.player.weapon?.tier ?? 1, x, y, s); if (type === 'axe') wait(HITS_AT.axe).then(() => { parts.burst('ring', g ? { x: g.x, y: g.y, h: 0 } : { ...ahead(1), h: 0 }); quake(.5); });
      return wait(HITS_AT[type]);
    },
    hit(e) {
      const g = gobs.get(e.id); if (!g) return; const big = e.big || e.killed, multi = lastSwing && !lastSwing.first, type = lastSwing?.type; if (lastSwing) lastSwing.first = false;
      g.hurt = .2; g.knock = still ? 0 : type === 'spear' ? .3 : big ? .16 : .09; parts.burst('blood', body(g), { big, slime: g.kind === 'Slimy', n: still ? 8 : 0, ...away(g, .5) }); lastSpot = { x: g.x, y: g.y, h: .2 };
      if (e.killed) { g.dead = .001; g.wind = g.windTo = 0; g.stun = 0; }
      if (!multi) hold(big ? .14 : .07); else if (big) hold(.06); quake(e.big ? 1.2 : e.killed ? .9 : .45); lastHit = WT; return wait(type === 'dagger' ? .07 : multi ? .035 : big ? .09 : .06);
    },
    glance(e) { const g = gobs.get(e.id); if (g) parts.burst('chips', body(g), { n: 9 }); return wait(.04); },
    stunned(e) { const g = gobs.get(e.id); if (g) { if (e.turns > 0 && !g.stun && !still) g.knock = .3; g.stun = e.turns || 0; g.windTo = 0; } return wait(.06); },
    gobWindup(e) { // a heavy one is the King drawing back for a double blow: he stays like that until his next turn
      const g = gobs.get(e.id); if (!g) return; g.windTo = 1; if (e.heavy) { quake(.5); tint('#ae3737', .45, .9); parts.burst('ring', { x: g.x, y: g.y, h: 0 }, { n: 22 }); return wait(.3); }
      return wait(g.kind === 'Fast' ? .08 : g.kind === 'Slow' || g.kind === 'King' ? .14 : .1);
    },
    async gobAttack(e) {
      const g = gobs.get(e.id); if (g) { g.lunge = 0; g.windTo = 0; g.stun = 0; } await wait(.07); const sd = g ? clamp((g.lat || 0), -.3, .3) : 0;
      if (e.dodged) { if (!still) lean = sd > 0 ? -.16 : .16; parts.burst('dust', ahead(.4, .05), { n: 6 }); }
      else {
        if (e.blocked > 0 || e.blocked === true) { parts.burst('chips', ahead(.35, .4, sd * .4), { n: e.dmg > 0 ? 7 : 14, tint: '#bec4bb' }); quake(.3); }
        if (e.dmg > 0) { hold(e.heavy ? .12 : .06); quake(Math.min(1.4, .55 + e.dmg * .015 + (e.heavy ? .5 : 0))); tint('#ae3737', e.heavy ? 1 : .75, e.heavy ? 1.5 : 2.4); parts.burst('blood', ahead(.3, .3, sd * .3), { n: 7 }); }
      }
      return wait(.06);
    },
    async spell(e) {
      const g = gobs.get(e.id), a = g ? body(g) : ahead(1), b = ahead(.05, .42), T = .2; if (g) { g.windTo = 1; } const c = [rgb('#e05ad1'), rgb('#7a3c92'), PAL.cream];
      for (let i = 0; i < 22; i++) { const s = i / 22 * .12; parts.emit(K.mote, a.x, a.y, a.h, (b.x - a.x) / T + (Math.random() - .5) * .35, (b.y - a.y) / T + (Math.random() - .5) * .35, (b.h - a.h) / T + (Math.random() - .5) * .4, c[i % 3], .016 + Math.random() * .02, T * .95, s); }
      await wait(T); if (g) g.windTo = 0; if (e.result === 'hit') { tint('#7a3c92', .9, .9); parts.burst('slow', front(.5), { n: 18 }); quake(.3); } else parts.burst(e.result === 'immune' ? 'immune' : 'chips', ahead(.4, .4), { n: 16, tint: '#8fe8ff' }); return wait(.12);
    },
    playerDown() { eyeTo = .14; gainTo = .3; gainRate = 1; tint('#ae3737', 1, .35); quake(1.3); return wait(still ? .4 : .9); },
    drank(e) { const k = /str/.test(e.type) ? 'strength' : /imm/.test(e.type) ? 'immune' : 'heal'; parts.burst(k, front(.5)); glow = .5; return wait(.2); },
    fx(e) { if (e.on) { if (/slow/.test(e.kind)) tint('#7a3c92', .7, .9); } else parts.burst('dust', front(.5), { n: 5 }); return wait(.05); },
    smoke() { parts.burst('smoke', ahead(.75, .12)); glow = .8; return wait(.3); },
    fled(e, state) {
      if (e.how === 'bribe') parts.burst('coins', ahead(.6, .35), { n: 22 }); if (!e.ok) { nudge = still ? 0 : -.09; nudgeT = 0; parts.burst('dust', front(.3), { n: 6 }); return wait(.16); }
      combat = null; const p = state?.player; parts.burst('dust', { ...ahead(.1), h: .02 }, { n: 10 }); return p && glide(p.x + .5, p.y + .5, p.d, null, .3) ? wait(.26) : wait(.1);
    },
    combatEnd() { combat = null; return wait(.1); },
    loot(e) { const p = lastSpot || ahead(.9, .15); if (e.gold) parts.burst('coins', { ...p, h: .15 }, { n: Math.min(26, 6 + e.gold / 4) }); shine(e.items, p); return wait(.18); },
    chestOpened(e) { const t = things.get(e.id); if (!t) return; t.open = true; t.lamp.gain = .15; const p = lastSpot = { x: t.x, y: t.y, h: .25 }; if (e.gold) parts.burst('coins', p, { n: 18 }); parts.burst('sparkle', p, { n: 16 }); shine(e.items, p); glow = .4; return wait(.3); },
    took(e) { shine([e.item], front(.5)); }, equipped(e) { shine([e.item], front(.5)); }, bought(e) { parts.burst('sparkle', ahead(.8, .4), { n: 6 }); shine([e.item], ahead(.8, .4)); }, sold() { parts.burst('coins', ahead(.8, .4), { n: 8 }); },
    levelUp() { parts.burst('level', front(.55), { n: 44 }); parts.burst('ring', { ...front(.6), h: 0 }, { n: 20 }); glow = 1.2; tint('#f7c439', .55, .8); return wait(.36); },
    statUp() { parts.burst('level', front(.5), { n: 14 }); glow = .6; return wait(.1); },
    healed(e) { if (e.amount) { parts.burst('heal', front(.5)); glow = .5; } return wait(.2); },
    stairs() { gainTo = 0; gainRate = 2.6; eyeTo = still ? .5 : .3; return wait(.42); },
    ended(e) { if (e.ending === 'died') return; glow = 1; if (e.ending === 'won') parts.burst('sparkle', ahead(1, .4), { n: 60, r: .7 }); else { gainTo = 0; gainRate = 1.6; } return wait(.6); },
  };

  // ---- public -----------------------------------------------------------------------------------------
  function resize() {
    const r = canvas.getBoundingClientRect(); cssW = canvas.clientWidth || r.width || 640; cssH = canvas.clientHeight || r.height || 360; dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr); scale = Math.max(1, Math.round(Math.sqrt(w * h / PIXELS))); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const W = Math.ceil(w / scale), H = Math.ceil(h / scale), F = Math.min(Math.max(H * .95, W * .36), W * .64); if (W !== V.W || H !== V.H) { R.resize(W, H, F); low.width = W; low.height = H; } if (light) { settle(); render(); }
  }
  const toView = (x, y) => { const r = canvas.getBoundingClientRect(); return [(x - r.left) * (cssW / (r.width || 1)) * dpr / scale, (y - r.top) * (cssH / (r.height || 1)) * dpr / scale]; };
  const CAT = { gob: 'gob', thing: 'thing', pot: 'pot', critter: 'critter', plant: 'plant' };
  function pick(clientX, clientY) {
    if (!light) return null; const [x, y] = toView(clientX, clientY); if (x < 0 || y < 0 || x >= V.W || y >= V.H) return null; const min = 15 * dpr / scale, xi = x | 0, yi = y | 0; let best = null, score = 1e9;
    for (let i = drawn.length - 1; i >= 0; i--) {
      const e = drawn[i]; if (!CAT[e.type] || !e.shown || e.dead || e.shown < 3) continue; const cx = e.bx + e.bw / 2, cy = e.by + e.bh / 2, hx = Math.max(e.bw / 2, min), hy = Math.max(e.bh / 2, min), dx = Math.abs(x - cx), dy = Math.abs(y - cy); if (dx > hx || dy > hy) continue;
      if (!R.visible(clamp(xi, Math.ceil(e.bx), Math.max(Math.ceil(e.bx), e.bx + e.bw - 1 | 0)), clamp(yi, Math.ceil(e.by), Math.max(Math.ceil(e.by), e.by + e.bh - 1 | 0)), e.z - (e.bias || 0))) continue;
      const inside = dx <= e.bw / 2 && dy <= e.bh / 2, q = (e.type === 'gob' ? 0 : 100) + (inside ? 0 : 50) + e.z * 2 + Math.hypot(dx / hx, dy / hy); if (q < score) { score = q; best = e; }
    }
    if (best) return { kind: CAT[best.type], id: best.id };
    if (V.KIND[xi] === 1) { const z = V.Z[xi]; if (y > V.HY - V.F * (1 - V.EH) / z && y < V.HY + V.F * V.EH / z) { const d = doors.get(V.WX[xi] + V.WY[xi] * 64); if (d) return { kind: 'thing', id: d.id }; } }
    return null;
  }
  function poke(id) {
    const e = ents.find(q => q.id === id && ['pot', 'plant', 'critter'].includes(q.type)); if (!e) return null;
    if (e.type === 'critter') return critters.startle(id);
    if (e.type === 'plant') { e.poked = 0; parts.burst('leaves', { x: e.x, y: e.y, h: e.el ? e.el + .2 : e.h * .8 }, e.kind === 'mushroom' ? { n: 9, tint: '#5fb7f3' } : {}); return 'plant'; }
    ents.splice(ents.indexOf(e), 1); broken.get(FLOOR.key).add(e.i); const p = { x: e.x, y: e.y, h: e.h }; parts.burst('shards', p, { tint: e.tint }); parts.burst('cloud', { ...p, h: .05 }, { n: 6 }); parts.burst('dust', { ...p, h: .08 }, { n: 12 }); R.stain(e.x, e.y, .09, 3, e.i); return 'pot';
  }
  const api = {
    onAmbient: null, setFloor, resize, pick, poke,
    sync(state) {
      if (`${state.seed}:${state.floor.n}` !== FLOOR.key) return setFloor(state); const p = state.player;
      for (const q of state.floor.packs || []) {
        const k = packs.get(q.id) || addPack(q); if (Math.hypot(k.tx - q.x - .5, k.ty - q.y - .5) > .01) { k.x = k.tx = q.x + .5; k.y = k.ty = q.y + .5; light.move(k.lamp, k.x, k.y); }
        for (const g of q.gobs) { const e = gobs.get(g.id); if (!e) continue; e.stun = g.stunned || 0; e.windTo = g.windup ? 1 : 0; if ((g.alive === false || g.hp <= 0) && !e.dead) e.dead = .3; }
      }
      for (const k of packs.values()) if (!(state.floor.packs || []).some(q => q.id === k.id)) for (const g of k.gobs) if (!g.dead) g.dead = .3;
      for (const t of state.floor.things || []) { if (t.kind === 'door') { const d = doors.get(t.x + t.y * 64); if (d && (t.open ? 1 : 0) !== d.want) { d.want = d.open = t.open ? 1 : 0; light.refresh(d.x + .5, d.y + .5); } } else { const e = things.get(t.id); if (e) { e.used = !!t.used; if (e.open !== isOpen(t)) { e.open = isOpen(t); if (e.kind === 'chest') e.lamp.gain = e.open ? .15 : 1; } } } }
      combat = state.mode !== 'explore' && state.combat ? packs.get(state.combat.packId) || combat : null; if (state.mode === 'explore') { eyeTo = .5; gainTo = 1; }
      const x = p.x + .5, y = p.y + .5; if (!tw || Math.hypot(tw.x1 - x, tw.y1 - y) > .01 || Math.abs(Math.sin((tw.a1 - p.d * Math.PI / 2) / 2)) > .01) { tw = null; Object.assign(cam, { x, y, a: p.d * Math.PI / 2, vx: 0, vy: 0, va: 0 }); player.d = p.d; }
      if (paused) { pose(0); render(); }
    },
    play(e, state) { const f = PLAY[e.t]; if (!f || !light) return Promise.resolve(); return Promise.resolve(f(e, state)).then(() => {}); },
    gobBox(id) { const g = gobs.get(id); if (!g || !g.shown || g.dead) return null; const k = scale / dpr; return { x: g.bx * k, y: g.by * k, w: g.bw * k, h: g.bh * k }; },
    particles(kind, pos, o) { parts.burst(kind, { h: .2, ...pos }, o); },
    pause(on) { paused = !!on; if (paused) { cancelAnimationFrame(raf); raf = 0; for (const t of timers.splice(0)) t.go(); } else if (!raf) { last = 0; raf = requestAnimationFrame(frame); } },
    hurry(on = true) { rate = on ? 2.4 : 1; }, get busy() { return timers.length > 0 || !!tw; },
    destroy() { cancelAnimationFrame(raf); paused = true; ro?.disconnect(); },
    debug: { V, R, cam, parts, grid, doors, gobs, critters, get light() { return light; }, get ents() { return ents; }, get drawn() { return drawn; }, get ms() { return ms; }, get size() { return [V.W, V.H, scale]; }, floorMs: 0, step(s, n = 1) { for (let i = 0; i < n; i++) step(s / n); render(); }, get timers() { return timers.length; } },
  };
  resize(); const ro = globalThis.ResizeObserver ? new ResizeObserver(() => resize()) : null; ro?.observe(canvas);
  raf = requestAnimationFrame(frame); return api;
}
