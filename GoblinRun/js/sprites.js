// VEXED sprite sheets. Cells are 10x10 px; address a sprite as (sheet, col, row).
export const SHEETS = {
  creatures: 'Characters/Creatures', people: 'Characters/People',
  civilized: 'Environment/Civilized', natural: 'Environment/Natural',
  clothing: 'Items/Clothing', food: 'Items/Food', gems: 'Items/Gems-Jewels-and-Money',
  instruments: 'Items/Instruments', jewelry: 'Items/Jewelry', misc: 'Items/Misc',
  potions: 'Items/Potions', resources: 'Items/Resources', tools: 'Items/Tools', weapons: 'Items/Weapons',
  icons: 'UI/Icons',
};
const img = {}, cache = new Map();
let loading = null;

// Loads every sheet once; later calls return the same promise.
export function load(base = new URL('../assets/Visuals/', import.meta.url).href) {
  return loading ||= Promise.all(Object.entries(SHEETS).map(async ([k, p]) => {
    const i = new Image(); i.src = `${base}${p}.png`; await i.decode(); img[k] = i;
  })).catch(e => { loading = null; throw e; });
}

// A 10x10 canvas, recoloured to `tint` when given. Cached: do not draw on it.
export function get(sheet, col, row, tint) {
  const key = `${sheet},${col},${row},${tint || ''}`;
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 10;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img[sheet], col * 10, row * 10, 10, 10, 0, 0, 10, 10);
    if (tint) { g.globalCompositeOperation = 'source-in'; g.fillStyle = tint; g.fillRect(0, 0, 10, 10); }
    cache.set(key, c);
  }
  return c;
}

export function draw(g, sheet, col, row, x, y, scale = 1, tint) {
  g.imageSmoothingEnabled = false;
  g.drawImage(get(sheet, col, row, tint), x, y, 10 * scale, 10 * scale);
}
