// The floor as seen so far, drawn small on the overlay and large in the journal.
const THING = { door: '#cc8e4c', chest: '#f7c439', shop: '#4dd464', camp: '#ff880b', stairs: '#5fb7f3', entrance: '#f3e2b1' };
export const LEGEND = [['You', 'you'], ['Way out', 'entrance'], ['Stairs down', 'stairs'], ['Door', 'door'], ['Chest', 'chest'], ['Shop', 'shop'], ['Camp', 'camp'], ['Goblins', 'pack']];
const wallAt = (f, x, y) => (f.cells[y]?.[x] ?? '#') === '#';
export const seenAt = (f, x, y) => { const c = f.seen?.[y]?.[x]; return c === '1' || c === 1 || c === true; };

// 5x5 marks, so that no thing on the map is told by colour alone.
const MARK = {
  door: ['.###.', '.#.#.', '.#.#.', '.#.#.', '.###.'], chest: ['.....', '#####', '#.#.#', '#####', '.....'], shop: ['.###.', '#.#..', '.###.', '..#.#', '.###.'],
  camp: ['..#..', '.##..', '.###.', '#####', '.###.'], stairs: ['#....', '##...', '###..', '####.', '#####'], entrance: ['.###.', '#####', '#...#', '#...#', '#...#'],
  pack: ['#...#', '#####', '#.#.#', '#####', '.###.'], you: ['..#..', '.###.', '#####', '..#..', '..#..'],
};
const turn = (m, d) => { for (; d > 0; d--) m = m[0].split('').map((_, i) => m.map(r => r[i]).reverse().join('')); return m; };
export function mark(g, kind, x, y, px, colour, d = 0) {
  g.fillStyle = colour; turn(MARK[kind], d).forEach((r, j) => [...r].forEach((v, i) => v === '#' && g.fillRect(x + i * px, y + j * px, px, px)));
}
const markUrls = {};
export function markUrl(kind, paper) {
  return markUrls[kind + paper] ??= (() => { const c = document.createElement('canvas'); c.width = c.height = 7; const g = c.getContext('2d'); g.fillStyle = paper ? '#21110b' : '#0000'; g.fillRect(0, 0, 7, 7);
    mark(g, kind, 1, 1, 1, kind === 'you' ? '#ffffff' : kind === 'pack' ? '#ff5036' : THING[kind]); return c.toDataURL(); })();
}
// cell: whole pixels per cell. 7 is the smallest that has room for a mark.
export function drawMap(cv, state, cell = 7) {
  const f = state.floor, p = state.player, g = cv.getContext('2d'), W = f.w * cell, H = f.h * cell;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } else g.clearRect(0, 0, W, H);
  const px = Math.max(1, Math.floor(cell / 7)), off = Math.floor((cell - 5 * px) / 2), known = (x, y) => seenAt(f, x, y) || (x === p.x && y === p.y);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    if (wallAt(f, x, y)) { let near = false; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!wallAt(f, x + i, y + j) && known(x + i, y + j)) near = true;
      if (near) { g.fillStyle = '#929992'; g.fillRect(x * cell, y * cell, cell, cell); g.fillStyle = '#625e56'; g.fillRect(x * cell, y * cell + cell - px, cell, px); }
    } else if (known(x, y)) { g.fillStyle = '#2e2823'; g.fillRect(x * cell, y * cell, cell, cell); }
  }
  const at = (kind, x, y, colour, d) => mark(g, kind, x * cell + off, y * cell + off, px, colour, d);
  for (const t of f.things) if (known(t.x, t.y) && THING[t.kind]) at(t.kind, t.x, t.y, (t.kind === 'chest' && t.open) || (t.kind === 'camp' && t.used) || (t.kind === 'door' && t.open) ? '#714e34' : THING[t.kind]);
  for (const k of f.packs) if (known(k.x, k.y) && k.gobs.some(b => b.alive) && (k.awake || Math.abs(k.x - p.x) + Math.abs(k.y - p.y) <= 4)) at('pack', k.x, k.y, '#ff5036');
  at('you', p.x, p.y, '#ffffff', p.d);
}
