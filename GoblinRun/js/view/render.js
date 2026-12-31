// The torchlight ray caster: walls, doors, floor and ceiling lit per pixel, then sprites and particles tested against them.
// Heights run from 0 (floor) to 1 (ceiling). Colours come from small ramps, so light fades through the palette.
import { clamp, rgb, mix, hash, dim, BAYER, PAL } from './util.js';
import { spr } from './art.js';
import { LR } from './light.js';

const T = 36, LINTEL = .87, JAMB = .09, LAYERS = 3; // texels per cell, height of a raised door, width of its posts
const ramp = s => s.split(' ').map(h => rgb('#' + h));
const ZONES = {
  tan: { stone: ramp('140a08 21110b 331b0b 4e374e 714e34 a26134 cc8e4c f3e2b1'), floor: ramp('140a08 21110b 2e2823 4e374e 6a5850 7e7a74 929992'), roof: ramp('140a08 21110b 331b0b 4a2c18 714e34 a26134') },
  grey: { stone: ramp('140a08 1d1412 2e2823 4e374e 6a5850 8a7f76 b5a58c f3e2b1'), floor: ramp('140a08 21110b 331b0b 4d3424 714e34 8f6038 b87a40'), roof: ramp('140a08 1a1210 2a2220 403238 5c4c4c 7e7a74') },
  red: { stone: ramp('140a08 260d0d 43161a 6b2329 953034 bd463a e27a4a ffd09a'), floor: ramp('140a08 1d1412 2e2328 4a3540 63505a 7e7078 a59a94'), roof: ramp('140a08 200c0c 381418 552026 7a3030 a24a3a') },
};
const MOSS = ramp('140a08 1b1a10 1f3018 22561f 2b842c 35b23a 4dd464'), WOOD = ramp('140a08 21110b 331b0b 714e34 a26134 b87a40 cc8e4c'), POST = ramp('140a08 21110b 2e2823 4e4448 6a5f5c 929992 bec4bb');
// What can lie on the floor for good: 1 blood, 2 slime, 3 dust, 4 water, 5 violet, 6 scorch.
const STAINS = ['', '140a08 3a0d10 6b1a1e 98282c c23a34 ff5036', '140a08 123018 1c5a24 2b842c 45b84a 7be08a', '140a08 2e2823 5a4a3c 8a745c b59a7a e0cfa8', '140a08 151a24 26364a 3a5876 5a8ab0 9ad0f0', '140a08 2a1636 4e2a66 7a3c92 b050b8 e05ad1', '140a08 140a08 1a100c 21110b 2e2018 40281c'].map(s => s && ramp(s));
const TINTS = [null, rgb('#ff2a1c'), rgb('#ffc83c'), rgb('#ff9a3a'), rgb('#a8dcff')], TINT_K = [0, .42, .5, .22, .5];
// table[tint << 12 | bayer << 8 | brightness]
function table(r) {
  const t = new Uint32Array(5 * 4096);
  for (let k = 0; k < 5; k++) for (let b = 0; b < 16; b++) for (let i = 0; i < 256; i++) {
    let v = i / 110; v = v > .7 ? .7 + (v - .7) * .4 : v; const n = clamp(v * r.length + (BAYER[b] - .5) * .8, 0, r.length - 1) | 0; let c = r[n];
    if (k && n) { const lum = Math.max(c & 255, c >> 8 & 255, c >> 16 & 255) / 255, q = TINTS[k]; c = mix(c, rgb('#000000') | (q & 255) * lum | ((q >> 8 & 255) * lum) << 8 | ((q >> 16 & 255) * lum) << 16, TINT_K[k]); }
    t[k << 12 | b << 8 | i] = c;
  }
  return t;
}

export function createRenderer() {
  const V = { W: 0, H: 0, F: 150, HY: 0, CX: 0, EH: .5, ex: 0, ey: 0, dx: 0, dy: -1, px: null, moving: false, hand: 1, gain: 1, still: false };
  let Z, U, SIDE, WX, WY, HX, HY2, KIND, NL, LZ, LU, LB, LD, VIS, MASK;
  let grid, light, tab, walls, floorT, roofT, decal, DW = 0, fk = 1;
  let wallTex, floorTex, doorTex, postTex;

  function resize(w, h, f) {
    Object.assign(V, { W: w, H: h, F: f }); V.img = new ImageData(w, h); V.px = new Uint32Array(V.img.data.buffer);
    Z = new Float32Array(w); U = new Float32Array(w); HX = new Float32Array(w); HY2 = new Float32Array(w); SIDE = new Uint8Array(w); KIND = new Uint8Array(w); NL = new Uint8Array(w);
    WX = new Int16Array(w); WY = new Int16Array(w); LZ = new Float32Array(w * LAYERS); LU = new Float32Array(w * LAYERS); LB = new Float32Array(w * LAYERS); LD = new Uint8Array(w * LAYERS); VIS = new Int16Array(w);
    MASK = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.abs(x / w * 2 - 1), b = Math.abs(y / h * 2 - 1); MASK[y * w + x] = clamp(Math.hypot(a ** 2.2, b ** 2.2) * 1.05 - .28, 0, 1) * 200; }
    Object.assign(V, { Z, WX, WY, SIDE, HX, HY2, KIND });
  }

  // ---- textures: the VEXED brick and floor tiles, shaded so each stone has a lit edge -----------------
  function buildTextures() {
    const grab = (c, r) => { const s = spr('civilized', c, r); return (x, y) => s.m[(y + 1) * 12 + x + 1] === 1 ? 1 : 0; };
    const B = [[8, 12], [9, 12], [8, 9], [9, 9], [9, 10], [8, 10]].map(b => grab(...b));
    wallTex = [[1, 1, 1, 1], [1, 2, 4, 1], [2, 1, 1, 5], [1, 1, 3, 1], [4, 1, 1, 2]].map((v, n) => {
      const at = (x, y) => { x = (x + T) % T >> 1; y = (y + T) % T >> 1; return B[v[(y > 8) * 2 + (x > 8)]](x % 9 + 1, y % 9 + 1); }, val = new Uint8Array(T * T), moss = new Uint8Array(T * T);
      const run = (x, y) => { let k = x; while (k > x - T && at(k - 1, y)) k--; return (k + T) % T; };
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const o = at(x, y), id = hash(run(x, y) + n * 40, y / 6 | 0, 2), drip = hash(x >> 1, n, 9);
        val[y * T + x] = 100 * (o ? .56 + id * .16 + (!at(x, y - 1) || !at(x - 1, y) ? .2 : !at(x, y + 1) || !at(x + 1, y) ? -.2 : 0) + (hash(x, y, n) > .86 ? -.12 : 0) : .16);
        moss[y * T + x] = (y > 35 - drip * 11 && hash(x, y, 4) > .25) || (n === 1 && y < hash(x >> 1, n, 11) * 9 - 2) ? 1 : 0;
      }
      return { val, moss };
    });
    const f = grab(7, 57), F2 = (x, y) => f(((x + T) % T >> 1) % 9 + 1, ((y + T) % T >> 1) % 9 + 1);
    floorTex = new Uint8Array(T * T); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) floorTex[y * T + x] = 100 * (F2(x, y) ? .5 + hash(x / 9 | 0, y / 9 | 0, 6) * .14 + (!F2(x, y - 1) || !F2(x - 1, y) ? .14 : 0) + (hash(x, y, 8) > .9 ? -.14 : 0) : .14);
    const d = grab(20, 3), D2 = (x, y) => y < 4 || d(clamp(x >> 2, 0, 7) + 1, clamp(y >> 2, 0, 9)) ? 1 : 0;
    doorTex = new Uint8Array(1280); for (let y = 0; y < 40; y++) for (let x = 0; x < 32; x++) {
      let v = D2(x, y) ? .66 - (x % 8 === 7 ? .28 : 0) + (x % 8 === 0 ? .12 : 0) + (hash(x, y >> 3, 3) > .75 ? -.12 : 0) + (!D2(x, y - 1) ? .15 : 0) : .1;
      if (Math.hypot(x - 26, y - 21) < 2.3) v = Math.hypot(x - 26, y - 21) < 1.2 ? .2 : 1.05; doorTex[y * 32 + x] = v * 100;
    }
    postTex = new Uint8Array(4 * T); for (let y = 0; y < T; y++) for (let x = 0; x < 4; x++) postTex[y * 4 + x] = 100 * (y % 9 === 8 ? .18 : (.62 + (x === 0 ? .2 : x === 3 ? -.2 : 0) + (y % 9 === 0 ? .14 : 0) + hash(y / 9 | 0, 3) * .12));
  }

  function setFloor(g, l, zone) {
    if (!wallTex) buildTextures();
    grid = g; light = l; DW = g.w * T; const n = DW * g.h * T, z = ZONES[zone] || ZONES.tan;
    decal = new Uint8Array(n); floorT = new Uint8Array(n); roofT = new Uint8Array(n);
    for (let y = 0; y < g.h * T; y++) for (let x = 0; x < DW; x++) {
      const i = y * DW + x, worn = hash(x / T | 0, y / T | 0, 21); floorT[i] = floorTex[(y % T) * T + x % T] * (.9 + worn * .2);
      roofT[i] = 75 * (hash(x / 3 | 0, y / 3 | 0) * .2 + .3 - ((y / 3 | 0) % 6 === 0 ? .2 : 0) + ((y / 3 | 0) % 6 === 1 ? .1 : 0));
    }
    walls = new Uint8Array(g.w * g.h * 2); for (let i = 0; i < walls.length; i++) walls[i] = hash(i, 5, 3) * 5;
    tab = { stone: table(z.stone), floor: table(z.floor), roof: table(z.roof), moss: table(MOSS), wood: table(WOOD), post: table(POST), stains: STAINS.map(s => s && table(s)) };
  }

  // ---- one ray per column ----------------------------------------------------------------------------
  // KIND: 0 wall, 1 shut door, 2 door post. Doors that are open or moving become layers hanging from the ceiling.
  function cast() {
    const { W, F, CX, ex, ey, dx, dy } = V;
    for (let x = 0; x < W; x++) {
      const k = (x + .5 - CX) / F; let rx = dx - dy * k, ry = dy + dx * k; if (Math.abs(rx) < 1e-7) rx = 1e-7; if (Math.abs(ry) < 1e-7) ry = 1e-7;
      let mx = Math.floor(ex), my = Math.floor(ey), side = 0, t = 0, kind = 0, u = 0, nl = 0; const sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1, ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry);
      let tx = (rx < 0 ? ex - mx : mx + 1 - ex) * ddx, ty = (ry < 0 ? ey - my : my + 1 - ey) * ddy;
      while (!grid.solid(mx, my)) {
        const d = grid.door(mx, my), next = tx < ty ? tx : ty;
        if (d) {
          const td = d.vert ? (mx + .5 - ex) / rx : (my + .5 - ey) / ry;
          if (td > .02 && td >= t && td < next) {
            let p = d.vert ? ey + ry * td - my : ex + rx * td - mx; if (d.vert ? sx < 0 : sy > 0) p = 1 - p;
            if (p < JAMB || p > 1 - JAMB || d.open <= 0) { kind = p < JAMB || p > 1 - JAMB ? 2 : 1; u = kind === 2 ? (p < .5 ? p / JAMB : (1 - p) / JAMB) : (p - JAMB) / (1 - 2 * JAMB); t = td; side = d.vert ? 0 : 1; break; }
            if (nl < LAYERS) { const o = nl++ * W + x; LZ[o] = td; LU[o] = (p - JAMB) / (1 - 2 * JAMB); LB[o] = d.open * LINTEL; LD[o] = d.vert ? 1 : 0; }
          }
        }
        if (tx < ty) { t = tx; tx += ddx; mx += sx; side = 0; } else { t = ty; ty += ddy; my += sy; side = 1; }
      }
      const hx = ex + rx * t, hy = ey + ry * t;
      if (!kind) { u = side ? hx - Math.floor(hx) : hy - Math.floor(hy); if (side ? sy > 0 : sx < 0) u = 1 - u; }
      Z[x] = t; SIDE[x] = side; WX[x] = mx; WY[x] = my; U[x] = u; KIND[x] = kind; NL[x] = nl;
      HX[x] = hx - (side ? 0 : sx * .06); HY2[x] = hy - (side ? sy * .06 : 0); // just off the surface, where its light is sampled
    }
  }
  const hand = z => 1.04 * fk * V.hand / (1 + z * z * .42);
  const liAt = (x, y) => (y * LR | 0) * light.N + (x * LR | 0);

  function world(t) {
    const { W, H, F, HY, CX, EH, ex, ey, dx, dy, px, gain } = V, { LM, TS, TK, N } = light;
    fk = V.still ? 1 : .95 + .05 * Math.sin(t * 11) * Math.sin(t * 4.3); px.fill(PAL.black);
    let far = 0; for (let x = 0; x < W; x++) if (Z[x] > far) far = Z[x];
    // Floor and ceiling, row by row.
    for (let y = 0; y < H; y++) {
      const below = y + .5 > HY, z = below ? F * EH / (y + .5 - HY) : F * (1 - EH) / (HY - y - .5); if (z > far + .02 || z < 0) continue;
      const sx = -dy * z / F, sy = dx * z / F, hl = hand(z) + .03, lm = below ? 1.21 : 1.05, tex = below ? floorT : roofT, base = below ? tab.floor : tab.roof, by = (y & 3) << 2, zz = z - .02, g2 = 1.1 * gain;
      let wx = (ex + dx * z + sx * (.5 - CX)) * T, wy = (ey + dy * z + sy * (.5 - CX)) * T, o = y * W; const ax = sx * T, ay = sy * T;
      for (let x = 0; x < W; x++, wx += ax, wy += ay, o++) {
        if (zz >= Z[x]) continue;
        const ix = wx | 0, iy = wy | 0, i = iy * DW + ix, l = (iy >> 1) * N + (ix >> 1), b = by | x & 3; let v = tex[i], tb = base;
        if (below) { const s = decal[i]; if (s) { tb = tab.stains[s]; v += 14; } }
        v = (v * (hl + LM[l] * lm) * g2 + 3) | 0; px[o] = tb[(TS[l] > BAYER[b] ? TK[l] << 12 : 0) | b << 8 | (v > 255 ? 255 : v)];
      }
    }
    const facing = Math.abs(dy) > .7 ? 1 : 0;
    for (let x = 0; x < W; x++) {
      const z = Z[x], hh = F / z, top = HY - F * (1 - EH) / z, kind = KIND[x], l = liAt(HX[x], HY2[x]), wl = LM[l] * .95, hl = (hand(z) * (SIDE[x] === facing ? 1 : .82) + .03), ts = TS[l], tk = TK[l] << 12;
      const w = wallTex[walls[(WY[x] * grid.w + WX[x]) * 2 + SIDE[x]] || 0], tu = kind === 1 ? Math.min(31, U[x] * 32 | 0) : kind === 2 ? Math.min(3, U[x] * 4 | 0) : Math.min(T - 1, U[x] * T | 0);
      const y0 = Math.max(0, Math.round(top)), y1 = Math.min(H, Math.round(top + hh)), dv = 1 / hh;
      for (let y = y0, v = (y0 + .5 - top) * dv, o = y0 * W + x; y < y1; y++, v += dv, o += W) {
        const vv = v < 0 ? 0 : v > .999 ? .999 : v, b = (y & 3) << 2 | x & 3, L = hl + wl * (1 - Math.abs(vv - .42) * .5); let q, tb;
        if (kind === 0) { const i = (vv * T | 0) * T + tu; q = w.val[i] * L * (vv > .93 || vv < .05 ? .85 : 1.18); tb = w.moss[i] ? tab.moss : tab.stone; }
        else if (kind === 1) { q = doorTex[(vv * 40 | 0) * 32 + tu] * L * 1.22; tb = tab.wood; }
        else { q = postTex[(vv * T | 0) * 4 + tu] * L * 1.1; tb = tab.post; }
        q = (q * 1.1 * gain + 2.5) | 0; px[o] = tb[(ts > BAYER[b] ? tk : 0) | b << 8 | (q > 255 ? 255 : q)];
      }
      // Raised doors, farthest first.
      for (let n = NL[x] - 1; n >= 0; n--) {
        const o2 = n * W + x, q = LZ[o2], dh = F / q, dt = HY - F * (1 - EH) / q, ye = Math.min(H, Math.round(HY + F * (EH - LB[o2]) / q)), du = Math.min(31, LU[o2] * 32 | 0), k = (x + .5 - CX) / F, r = q - .08;
        const L = hand(q) + LM[liAt(ex + (dx - dy * k) * r, ey + (dy + dx * k) * r)] * 1.05 + .03;
        for (let y = Math.max(0, Math.round(dt)); y < ye; y++) { const b = (y & 3) << 2 | x & 3, v = clamp((y + .5 - dt) / dh + LB[o2], 0, .999); px[y * W + x] = y >= ye - 1 ? WOOD[1] : tab.wood[b << 8 | Math.min(255, doorTex[(v * 40 | 0) * 32 + du] * L * 1.3 * gain)]; }
      }
    }
  }

  // ---- things standing in the world -------------------------------------------------------------------
  // First screen row at which something at depth z may show in column x (9999: hidden). A thing hung on a wall
  // names its wall face, and may poke into that one face only.
  function topAt(x, z, face, bias) {
    if (z - .02 > Z[x]) { if (!face || KIND[x] || z - bias > Z[x] || WX[x] !== face[0] || WY[x] !== face[1] || SIDE[x] !== face[2]) return 9999; }
    let y = V.HY - V.F * (1 - V.EH) / z; const n = NL[x];
    for (let i = 0; i < n; i++) { const o = i * V.W + x; if (z > LZ[o]) { const b = V.HY + V.F * (V.EH - LB[o]) / LZ[o]; if (b > y) y = b; } }
    return Math.max(0, Math.ceil(y - .5));
  }
  const visible = (x, y, z) => x >= 0 && y >= 0 && x < V.W && y < V.H && y >= topAt(x, z, null, 0);
  // World point to screen. Result in P: x, y, z.
  const P = { x: 0, y: 0, z: 0 };
  function project(x, y, h) { const rx = x - V.ex, ry = y - V.ey, z = rx * V.dx + ry * V.dy; P.z = z; if (z > .05) { P.x = V.CX + V.F * (-rx * V.dy + ry * V.dx) / z; P.y = V.HY + V.F * (V.EH - h) / z; } return P; }

  // o: {z, cx, base, px, py, shear, wave, wt, flip, face, bias, light, flash, fade, plain, only}. Returns how many pixels showed.
  function blit(s, o) {
    const { W, H, px: buf, gain } = V, { px, py, z } = o, w = Math.round(px * s.w), h = Math.round(py * s.h), x0 = Math.round(o.cx - px * s.w / 2), y0 = Math.round(o.base - py * (s.h - 1)), reach = Math.ceil((Math.abs(o.shear) + Math.abs(o.wave || 0)) * px) + 1;
    let any = false; for (let x = Math.max(0, x0 - reach), e = Math.min(W, x0 + w + reach); x < e; x++) if ((VIS[x] = topAt(x, z, o.face, o.bias || 0)) < 9999) any = true;
    if (!any) return 0;
    const lit = o.light * 3.4 * gain, last = s.h - 1; let shown = 0;
    for (let j = 0; j < h; j++) {
      const y = y0 + j; if (y < 0) continue; if (y >= H) break;
      const r = Math.min(last, j / py | 0), up = 1 - r / last, sh = Math.round((o.shear * up + (o.wave ? o.wave * Math.sin(o.wt + r * .7) * (o.hang ? 1 - up : up) : 0)) * px), x1 = x0 + sh;
      for (let i = Math.max(0, -x1), e = Math.min(w, W - x1); i < e; i++) {
        const x = x1 + i; if (y < VIS[x]) continue;
        let c = i / px | 0; if (c >= s.w) c = s.w - 1; if (o.flip) c = s.w - 1 - c; const q = r * s.w + c, m = s.m[q]; if (!m || (m === 2 && o.plain)) continue;
        const b = BAYER[(y & 3) << 2 | x & 3]; if (o.fade && b < o.fade) continue;
        shown++; const l = lit + b * .5 | 0;
        buf[y * W + x] = m === 2 ? PAL.black : o.flash ? o.flash : l >= 2 ? s.c[q] : dim(s.c[q], l ? .7 : lit > .45 ? .42 : .26);
      }
    }
    return shown;
  }
  // A soft pool of light round a flame, dithered.
  function halo(cx, cy, R, z, face, bias, r = 235, g = 120, b = 30) {
    const { W, H, px } = V, k = V.gain * .13, y0 = Math.max(0, cy - R | 0), y1 = Math.min(H, cy + R);
    for (let x = Math.max(0, cx - R | 0); x < Math.min(W, cx + R); x++) {
      const top = topAt(x, z, face, bias), dx = x - cx;
      for (let y = Math.max(y0, top); y < y1; y++) { const q = 1 - Math.sqrt(dx * dx + (y - cy) * (y - cy)) / R; if (q <= 0) continue; const n = Math.floor(q * 3 + BAYER[(y & 3) << 2 | x & 3]) * k; if (n <= 0) continue; const i = y * W + x, c = px[i]; px[i] = 0xff000000 | Math.min(255, (c >> 16 & 255) + b * n) << 16 | Math.min(255, (c >> 8 & 255) + g * n) << 8 | Math.min(255, (c & 255) + r * n); }
    }
  }
  // Dithered colour creeping in from the edges of the picture.
  function vignette(c, k) { const { px } = V, W = V.W, n = px.length, q = k * .7; for (let i = 0; i < n; i++) if (MASK[i] && MASK[i] * q > BAYER[((i / W | 0) & 3) << 2 | (i % W) & 3] * 160) px[i] = c; }

  // Leaves a ragged patch on the floor for good. r in cells.
  function stain(x, y, r, kind, seed = 0) {
    const cx = x * T | 0, cy = y * T | 0, R = Math.max(.6, r * T), n = Math.ceil(R + 1);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const X = cx + i, Y = cy + j; if (X < 0 || Y < 0 || X >= DW || Y >= grid.h * T || grid.solid(X / T | 0, Y / T | 0)) continue; const a = Math.atan2(j, i); if (Math.hypot(i, j) <= R * (.62 + .38 * hash(a * 3 | 0, seed, 3)) + (hash(X, Y, seed) - .5) * R * .5) decal[Y * DW + X] = kind; }
  }
  return { V, P, resize, setFloor, cast, world, project, visible, topAt, blit, halo, vignette, stain, hand, get decal() { return decal; }, T };
}
