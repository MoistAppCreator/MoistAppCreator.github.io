// Small helpers shared by the view modules. Colours are packed ABGR, as canvas pixels are.
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const rgb = h => (0xff000000 | parseInt(h.slice(5, 7), 16) << 16 | parseInt(h.slice(3, 5), 16) << 8 | parseInt(h.slice(1, 3), 16)) >>> 0;
export const dim = (c, k) => (0xff000000 | ((c >> 16 & 255) * k) << 16 | ((c >> 8 & 255) * k) << 8 | (c & 255) * k) >>> 0;
export const mix = (a, b, k) => (0xff000000 | ((a >> 16 & 255) * (1 - k) + (b >> 16 & 255) * k) << 16 | ((a >> 8 & 255) * (1 - k) + (b >> 8 & 255) * k) << 8 | (a & 255) * (1 - k) + (b & 255) * k) >>> 0;
export const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export const BAYER = new Float32Array([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16));
export function seedOf(...parts) { let h = 2166136261; for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
export function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const PAL = Object.fromEntries(Object.entries({
  cream: '#f3e2b1', grey: '#929992', tan: '#cc8e4c', brown: '#a26134', gold: '#f7c439', pale: '#bec4bb', rust: '#b24f2d', red: '#ff5036', crim: '#ae3737',
  green: '#4dd464', orange: '#ff880b', umber: '#714e34', leaf: '#35b23a', plum: '#4e374e', soot: '#2e2823', bark: '#331b0b', dark: '#21110b', black: '#140a08',
  blue: '#5fb7f3', water: '#639bff', magenta: '#e05ad1',
}).map(([k, v]) => [k, rgb(v)]));
