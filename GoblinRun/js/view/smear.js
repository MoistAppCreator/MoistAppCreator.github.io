// The player's own weapon: a sprite and its smear, drawn on the screen because they belong to the hand.
import { rgb, clamp, BAYER, PAL, dim } from './util.js';
import { hand, FIST, TIER } from './art.js';

const LEN = { dagger: .27, sword: .24, axe: .27, spear: .22, fists: .24 }; // seconds of view time
export const HITS_AT = { dagger: .05, sword: .09, axe: .11, spear: .08, fists: .07 };

export function createSmear(R) {
  const { V } = R; let s = null;
  const put = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < V.W && y < V.H) V.px[y * V.W + x] = c; };
  // k: 0 tail .. 1 tip, r: 0 cutting edge .. 1 inside
  const shade = (x, y, k, r) => { const b = BAYER[(y & 3) << 2 | x & 3]; return r < .22 ? PAL.cream : k * (1.15 - r * .7) > b ? (r < .5 ? s.c1 : s.c2) : 0; };
  function arc(cx, cy, Rx, Ry, th, a0, a1, lead, tail) {
    const x0 = Math.max(0, cx - Rx - th | 0), x1 = Math.min(V.W, cx + Rx + th), y0 = Math.max(0, cy - Ry - th | 0), y1 = Math.min(V.H, cy + Ry + th), q = Rx / Ry;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const dx = x - cx, dy = (cy - y) * q, a = (Math.atan2(dy, dx) - a0) / (a1 - a0); if (a < tail || a > lead) continue;
      const k = (a - tail) / (lead - tail + .001), r = (Math.hypot(dx, dy) - Rx) / (th * k + .5); if (r > 0 || r < -1) continue; const c = shade(x, y, k, -r); if (c) V.px[y * V.W + x] = c;
    }
  }
  function line(ax, ay, bx, by, th, lead, tail) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, x0 = Math.max(0, Math.min(ax, bx) - th | 0), x1 = Math.min(V.W, Math.max(ax, bx) + th), y0 = Math.max(0, Math.min(ay, by) - th | 0), y1 = Math.min(V.H, Math.max(ay, by) + th);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const a = ((x - ax) * dx + (y - ay) * dy) / L / L; if (a < tail || a > lead) continue; const k = (a - tail) / (lead - tail + .001), d = Math.abs((x - ax) * dy - (y - ay) * dx) / L, w = th * k * (k > .85 ? (1 - k) / .15 : 1) + .5; if (d > w) continue; const c = shade(x, y, k, d / w * .9 + .05); if (c) V.px[y * V.W + x] = c; }
  }
  // The sheet's weapons point up and to the right. ang: where the point goes, y up.
  function weapon(m, x, y, n, ang, grip = 0) {
    const rot = ang - .785, co = Math.cos(rot), si = Math.sin(rot), h = m.h * n, ox = Math.cos(ang) * grip * n, oy = -Math.sin(ang) * grip * n;
    for (let j = -h; j < h; j++) for (let i = -h; i < h; i++) { const u = (i * co - j * si) / n + m.w / 2 | 0, v = (i * si + j * co) / n + m.h / 2 | 0; if (u < 0 || v < 0 || u >= m.w || v >= m.h) continue; const q = m.m[v * m.w + u]; if (q) put(x + ox + i, y + oy + j, q === 2 ? PAL.dark : m.c[v * m.w + u]); }
  }
  return {
    get active() { return !!s; },
    start(type, tier, x, y, size) { const c1 = rgb(TIER[clamp(tier, 0, 4)]), pale = tier < 3; s = { type: LEN[type] ? type : 'fists', m: hand(type, tier) || FIST, t: 0, x, y, s: clamp(size, V.H * .4, V.H * .6), c1: pale ? PAL.gold : c1, c2: pale ? PAL.orange : dim(c1, .7) }; },
    step(dt) { if (s && (s.t += dt / LEN[s.type]) >= 1) s = null; },
    draw() {
      if (!s) return; const { type, m, t, x, y, s: z } = s, n = Math.max(2, Math.round(z / 15)), lead = Math.min(1, t * 1.8), tail = Math.max(0, t * 1.9 - .95);
      if (type === 'sword') { // wide sweep from right to left through the whole row
        const Rx = Math.min(V.W * .46, z * 2), Ry = z * .66, cy = y + z * .4, a = .12 + 2.9 * lead, q = Rx / Ry; arc(x, cy, Rx, Ry, z * .85, .12, 3.02, lead, tail); if (t < .75) weapon(m, x + Math.cos(a) * Rx * .8, cy - Math.sin(a) * Ry * .8, n, Math.atan2(Math.sin(a) / q, Math.cos(a)) + .35);
      } else if (type === 'axe') { // up over the shoulder and straight down
        const cy = y - z * .1, a = 1.75 - 2.9 * lead * lead, l2 = lead * lead, Rx = z * .55, Ry = z * 1.15; arc(x - z * .3, cy, Rx, Ry, z * .55, 1.75, -1.15, l2, tail * tail);
        weapon(m, x - z * .3 + Math.cos(a) * Rx * .75, cy - Math.sin(a) * Ry * .8, n + 1, a + .15);
      } else if (type === 'dagger') { // three quick stabs from below, each at another angle
        for (let i = 0; i < 3; i++) { const u = t * 3 - i; if (u < 0 || u > 1.35) continue; const o = [.42, -.5, .1][i] * z, bx = x + [-.16, .18, 0][i] * z, by = y + [.02, -.12, .14][i] * z, ax = x + o * 2, ay = y + z * 1.05, l = Math.min(1, u * 2.4), e = Math.max(0, u * 1.5 - .5); line(ax, ay, bx, by, z * .13, l, e); if (u < .8) weapon(m, ax + (bx - ax) * l, ay + (by - ay) * l, n, Math.atan2(ay - by, bx - ax), -4); }
      } else if (type === 'spear') { // one long thrust
        const ax = x + z * 1.5, ay = y + z * 1.35, l = Math.min(1, t * 3), back = t > .55 ? (t - .55) * 1.1 : 0; line(ax, ay, x - z * .05, y - z * .05, z * .17, l, Math.max(0, t * 1.7 - .7)); weapon(m, ax + (x - ax) * (l - back), ay + (y - ay) * (l - back), n + 1, Math.atan2(ay - y, x - ax), -4);
      } else { // a jab, then a cross
        for (let i = 0; i < 2; i++) { const u = t * 2 - i; if (u < 0 || u > 1) continue; const sd = i ? -1 : 1, l = Math.min(1, u * 2.6), ax = x + sd * z * .8, ay = y + z * 1.1, bx = x + sd * z * .1, by = y + z * .05; line(ax, ay, bx, by, z * .24, l, Math.max(0, u * 1.6 - .6)); weapon(m, ax + (bx - ax) * l, ay + (by - ay) * l, n, .785 + sd * .25); }
      }
    },
  };
}
