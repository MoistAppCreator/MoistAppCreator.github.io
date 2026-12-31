// Seedable generator (mulberry32). Its whole state is the integer `state.rng`.
export function next(s) {
  s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (s, lo, hi) => lo + Math.floor(next(s) * (hi - lo + 1)); // both ends included
export const chance = (s, pct) => next(s) * 100 < pct;
export const pick = (s, list) => list[Math.floor(next(s) * list.length)];
export function shuffle(s, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = int(s, 0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
// weights: {key: weight} -> key
export function weighted(s, weights) {
  const keys = Object.keys(weights);
  let r = next(s) * keys.reduce((n, k) => n + weights[k], 0);
  for (const k of keys) if ((r -= weights[k]) < 0) return k;
  return keys[keys.length - 1];
}
export function hashSeed(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}
