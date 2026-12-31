// Light map: 18 samples per cell, each light baked once with real shadows, then summed every frame so flames can flicker.
export const LR = 18;
export const TINT = { none: 0, menace: 1, gold: 2, warm: 3, day: 4 };

export function createLight(grid) {
  const { w, h } = grid, N = w * LR, M = h * LR, LM = new Float32Array(N * M), TS = new Float32Array(N * M), TK = new Uint8Array(N * M);
  const lights = [];
  // Walks the cells between a sample and the light; walls and shut doors stop it.
  function clear(x, y, lx, ly) {
    let cx = x | 0, cy = y | 0; const ex = lx | 0, ey = ly | 0, dx = lx - x, dy = ly - y, sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    const ax = Math.abs(1 / (dx || 1e-9)), ay = Math.abs(1 / (dy || 1e-9)); let tx = (dx < 0 ? x - cx : cx + 1 - x) * ax, ty = (dy < 0 ? y - cy : cy + 1 - y) * ay;
    for (let n = 0; n < 24; n++) {
      if (grid.solid(cx, cy)) return false;
      const d = grid.shut(cx, cy);
      if (d) { const p = d.vert ? (cx + .5 - x) * (cx + .5 - lx) : (cy + .5 - y) * (cy + .5 - ly); if (p < 0) return false; }
      if (cx === ex && cy === ey) return true;
      if (tx < ty) { tx += ax; cx += sx; } else { ty += ay; cy += sy; }
    }
    return true;
  }
  function bake(l) {
    const x0 = Math.max(0, (l.x - l.r) * LR | 0), y0 = Math.max(0, (l.y - l.r) * LR | 0), x1 = Math.min(N, Math.ceil((l.x + l.r) * LR)), y1 = Math.min(M, Math.ceil((l.y + l.r) * LR)), W = x1 - x0, H = y1 - y0, k = 3.6 / l.r;
    if (!l.a || l.a.length < W * H) l.a = new Float32Array((Math.ceil(l.r * 2 * LR) + 2) ** 2);
    l.x0 = x0; l.y0 = y0; l.W = W; l.H = H;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = (i + x0 + .5) / LR, y = (j + y0 + .5) / LR, d = Math.hypot(x - l.x, y - l.y) * k; let v = 0;
      if (d < 3.6 && !grid.solid(x | 0, y | 0) && clear(x, y, l.x, l.y)) v = Math.max(0, 1 / (1 + d * d * 1.3) - .055) * l.i;
      l.a[j * W + i] = v;
    }
  }
  return {
    N, M, LM, TS, TK, lights,
    add(l) { l.gain = l.gain ?? 1; bake(l); lights.push(l); return l; },
    remove(l) { const i = lights.indexOf(l); if (i >= 0) lights.splice(i, 1); },
    move(l, x, y) { if (Math.abs(x - l.x) + Math.abs(y - l.y) < .02) return; l.x = x; l.y = y; bake(l); },
    refresh(x, y) { for (const l of lights) if (Math.hypot(l.x - x, l.y - y) < l.r + 1) bake(l); },
    mix(t, still) {
      LM.fill(0); TS.fill(0);
      for (const l of lights) {
        const f = l.gain * (still || !l.fl ? 1 : .92 + .08 * Math.sin(t * 9 + l.ph) + .06 * Math.sin(t * 23 + l.ph * 1.7)); if (f <= .001) continue;
        const { a, x0, y0, W, H } = l;
        for (let j = 0; j < H; j++) { let o = (y0 + j) * N + x0, i = j * W; for (const e = i + W; i < e; i++, o++) LM[o] += a[i] * f; }
      }
      for (const l of lights) if (l.tint) {
        const { a, x0, y0, W, H, tint } = l, f = l.gain * (l.ts || 1);
        for (let j = 0; j < H; j++) { let o = (y0 + j) * N + x0, i = j * W; for (const e = i + W; i < e; i++, o++) { const s = a[i] * f / (LM[o] + .12); if (s > TS[o]) { TS[o] = s; TK[o] = tint; } } }
      }
    },
    at(x, y) { const i = x * LR | 0, j = y * LR | 0; return i < 0 || j < 0 || i >= N || j >= M ? 0 : LM[j * N + i]; },
  };
}
