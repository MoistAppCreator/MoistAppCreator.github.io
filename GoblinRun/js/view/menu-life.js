// Quiet corners for the main menu: a few plants at the foot of the page, a snail, a spider on its thread, a rat that pops by.
// Draws on a transparent canvas and only repaints ~20 times a second.
import * as Sprites from '../sprites.js';
import { hash } from './util.js';
import { spr, VINES, MUSHROOMS } from './art.js';
import { FAUNA } from './critters.js';

export async function createMenuLife(canvas, opts = {}) {
  await Sprites.load(); const g = canvas.getContext('2d'), reduced = opts.reducedMotion || (() => matchMedia('(prefers-reduced-motion: reduce)').matches), art = new Map();
  let W = 0, H = 0, k = 3, dpr = 1, t = 0, last = 0, raf = 0, plants = [], rat = null, spider = { el: .16, scared: 0 }, snail = 0, shell = 0;
  // Sprite data to a small canvas without the outline.
  function pic(s) { let c = art.get(s); if (!c) { c = document.createElement('canvas'); c.width = s.w; c.height = s.h; const x = c.getContext('2d'), im = x.createImageData(s.w, s.h), d = new Uint32Array(im.data.buffer); for (let i = 0; i < d.length; i++) if (s.m[i] === 1) d[i] = s.c[i]; x.putImageData(im, 0, 0); art.set(s, c); } return c; }
  function put(s, x, y, o = {}) { // x centre, y foot; rows are shifted one by one so stems bend
    const c = pic(s), q = o.k || k, last = s.h - 1; g.globalAlpha = o.a ?? 1; for (let r = 0; r < s.h; r++) { const up = o.hang ? r / last : 1 - r / last, sh = Math.round((o.wave || 0) * Math.sin((o.wt || 0) + r * .7) * up + (o.shear || 0) * up) * q, dx = Math.round(x - s.w * q / 2) + sh, dy = Math.round(o.hang ? y + r * q : y - (last - r) * q * (o.sq || 1)); if (o.flip) { g.save(); g.translate(dx + s.w * q, dy); g.scale(-1, 1); g.drawImage(c, 0, r, s.w, 1, 0, 0, s.w * q, q); g.restore(); } else g.drawImage(c, 0, r, s.w, 1, dx, dy, s.w * q, q); } g.globalAlpha = 1;
  }
  function resize() {
    dpr = Math.min(3, devicePixelRatio || 1); const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } W = w; H = h; k = Math.max(2, Math.round(Math.min(w, h * 1.4) / 330));
    plants = []; const n = Math.max(5, Math.min(12, W / (k * 34) | 0)); for (let i = 0; i < n; i++) { const e = (i + .5) / n, x = (e < .5 ? e * .62 : 1 - (1 - e) * .62) + (hash(i, 3) - .5) * .05; plants.push({ x: x * W, v: hash(i, 7) * 5 | 0, ph: hash(i, 9) * 20, poked: 9 }); } // thicker towards the corners
    draw();
  }
  function draw() {
    g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = false; const still = reduced(), T = still ? 2 : t;
    [[.03, 0], [.075, 1], [.93, 1], [.975, 0]].forEach(([x, v], i) => put(VINES[v], x * W, 0, { hang: 1, wave: still ? 0 : 1, wt: T * 1.1 + i * 2, a: .7 }));
    for (const p of plants) {
      const rec = p.poked < 1.2 && !still ? Math.exp(-p.poked * 3.4) * Math.sin(p.poked * 17) * 2.5 : 0, tw = !still && hash(T * 2 | 0, p.ph * 10 | 0) > .93 ? Math.sin(T * 40) * .6 : 0; let s;
      if (p.v === 4) s = MUSHROOMS[still ? 0 : (T * .7 + p.ph | 0) & 1]; else if (p.v === 3) s = spr('natural', 13 + (still ? 5 : Math.min(5, (T * .2 + p.ph) % 12 | 0)), 13); else s = spr('natural', [14, 16, 13][p.v], 11);
      put(s, p.x, H, { wave: still || p.v > 2 ? 0 : 1, wt: T * 1.5 + p.ph, shear: rec + tw, a: .85 }); }
    const S = FAUNA; const sx = W * .88, sy = spider.el * H; g.fillStyle = 'rgba(190,196,187,.35)'; g.fillRect(Math.round(sx), 0, Math.max(1, k >> 1), Math.max(0, sy)); put(spr('creatures', 0, 33, S.spider.tint), sx, sy + k * 8, { k: Math.max(1, k - 1), shear: still ? 0 : Math.sin(T) * .6 });
    const nx = W * (.18 + .1 * Math.sin(T * .03)); snail = nx; put(spr('creatures', shell > 0 ? 0 : T * 1.2 & 1, 10, S.snail.tint), nx, H, { k: Math.max(1, k - 1), sq: shell > 0 ? .65 : 1, flip: Math.cos(T * .03) < 0 });
    if (rat) put(spr('creatures', rat.go ? T * 10 & 1 : 0, 25, S.rat.tint), rat.x, H, { k: Math.max(1, k - 1), flip: rat.d < 0 });
  }
  function step(dt) {
    t += dt; for (const p of plants) p.poked += dt; shell = Math.max(0, shell - dt); spider.scared = Math.max(0, spider.scared - dt); const to = spider.scared > 0 ? -.1 : .16 + .07 * Math.sin(t * .3); spider.el += Math.max(-dt * .7, Math.min(dt * .12, to - spider.el));
    if (reduced()) { rat = null; return; } if (!rat && hash(t | 0, 5) > .93) rat = { d: Math.random() < .5 ? 1 : -1, x: 0, n: 0, go: true, w: 0 }, rat.x = rat.d > 0 ? -k * 8 : W + k * 8;
    if (rat) { rat.w -= dt; if (rat.w < 0) { rat.go = !rat.go || rat.flee; rat.w = rat.go ? .3 + Math.random() * .5 : .6 + Math.random() * 1.6; } if (rat.go) rat.x += rat.d * dt * k * (rat.flee ? 150 : 75); if (rat.x < -k * 12 || rat.x > W + k * 12) rat = null; }
  }
  function frame(now) { raf = requestAnimationFrame(frame); if (now - last < 48) return; const dt = Math.min(.1, (now - last) / 1000); last = now; step(dt); draw(); }
  const ro = globalThis.ResizeObserver ? new ResizeObserver(resize) : null; ro?.observe(canvas); resize(); raf = requestAnimationFrame(frame);
  return {
    resize, pause(on) { cancelAnimationFrame(raf); raf = on ? 0 : requestAnimationFrame(frame); }, destroy() { cancelAnimationFrame(raf); ro?.disconnect(); }, step(dt) { step(dt); draw(); },
    // Startles whatever is under the pointer; returns its kind or null.
    poke(clientX, clientY) { const r = canvas.getBoundingClientRect(), x = (clientX - r.left) * dpr, y = (clientY - r.top) * dpr, m = 9 * k; if (rat && Math.abs(x - rat.x) < m && y > H - m * 1.6) { rat.flee = 1; rat.go = true; rat.w = 9; return 'rat'; } if (Math.abs(x - W * .88) < m && Math.abs(y - spider.el * H) < m) { spider.scared = 9; return 'spider'; } if (Math.abs(x - snail) < m && y > H - m * 1.4) { shell = 5; return 'snail'; } const p = plants.find(p => Math.abs(x - p.x) < m * .7 && y > H - m * 1.4); if (p) { p.poked = 0; return 'plant'; } return null; },
  };
}
