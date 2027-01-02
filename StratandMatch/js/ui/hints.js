// The tutorial rock, one hint at a time. Each hint shows once, the first time its system comes up.
import { settings, setSetting } from '../settings.js';
import { el, ui } from './dom.js';
const KEY = 'stratmatch.hints.v1';
export const HINTS = {
  hello: { text: "Hi, I'm your tutorial rock, and your friend.", at: [38, 30] },
  swap: { text: 'Click on two resources and swap them. Any two, as often as you like.', at: [1, 26], spot: [29.5, 1, 41, 98] },
  sheet: { text: 'This button will show you what you can make.', at: [40, 34], spot: '.b-sheet' },
  pattern: { text: 'You made a pattern! It pays out when the timer runs out. Now set up some more.', at: [1, 26], spot: [29.5, 1, 41, 98] },
  overlap: { text: 'Two patterns share that resource. It pays for both, and you score extra!', at: [1, 26] },
  timer: { text: 'Once the timer runs out we will go to combat mode.', at: [18, 20], spot: '.timer' },
  remove: { text: 'With a resource selected, the furnace deletes it. The fire above deletes everything!', at: [22, 50], spot: '.tools' },
  building: { text: 'You made a building. It will make more resources.', at: [32, 40], spot: [1, 1, 26, 98] },
  unbuild: { text: 'The hammer button deletes the building of the resource you selected.', at: [22, 20], spot: '.b-unbuild' },
  battle: { text: 'This is the combat area! Keep them away from your castle.', at: [30, 40] },
  deploy: { text: 'Up here is how you deploy troops. Hold a button to send many.', at: [26, 30], spot: '.bank' },
  speed: { text: 'This button speeds up the game while you hold it.', at: [40, 44], spot: '.b-speed' },
  warning: { text: 'A glowing border means that creature is about to strike.', at: [34, 18] },
  castle: { text: 'Ouch! When your castle falls, the game is over.', at: [20, 46], spot: '.info' },
  survive: { text: 'Troops you keep are saved for the next battle. See how long you can survive!', at: [34, 34] },
};
export class Hints {
  constructor(root) { this.root = root; this.queue = []; this.open = null; try { this.seen = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { this.seen = new Set(); } }
  reset() { this.seen.clear(); this.save(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify([...this.seen])); } catch { /* hints may repeat next time */ } }
  // spot: a function that says what to light up when the hint opens, as [left, top, width, height] in percent.
  show(id, spot) { if (!settings.hints || this.seen.has(id) || this.queue.some(q => q.id === id)) return; this.queue.push({ id, spot }); }
  drop() { this.queue.length = 0; this.close(); }
  close() { this.open?.forEach(e => e.remove()); this.open = null; }
  // Returns true while a hint is on screen, and the game waits.
  update(play) {
    if (this.open) return true; const next = this.queue.shift(), id = next?.id; if (!id || !settings.hints || this.seen.has(id)) return false;
    const h = { ...HINTS[id] }; if (next.spot) h.spot = next.spot() || h.spot; this.seen.add(id); this.save(); play(id === 'hello' ? 'starttutsound' : 'nexttutsound'); const r = this.root.getBoundingClientRect(); let spot = null;
    const t = typeof h.spot === 'string' ? this.root.querySelector(h.spot)?.getBoundingClientRect() : null;
    if (t && t.width) spot = el('div', { class: 'spot', style: { left: `${t.left - r.left - 6}px`, top: `${t.top - r.top - 6}px`, width: `${t.width + 12}px`, height: `${t.height + 12}px` } });
    else if (Array.isArray(h.spot)) spot = el('div', { class: 'spot', style: { left: h.spot[0] + '%', top: h.spot[1] + '%', width: h.spot[2] + '%', height: h.spot[3] + '%' } });
    const ok = el('button', { textContent: 'Got it', onclick: () => this.close() });
    const box = el('div', { class: h.at[0] > 5 ? 'hint wide' : 'hint', role: 'dialog', 'aria-label': 'Hint', style: { left: h.at[0] + '%', top: h.at[1] + '%' } }, el('img', { src: ui('StoneGuy_0'), alt: '' }), el('div', { class: 'bubble' }, el('p', { textContent: h.text }), el('div', { class: 'acts' }, ok, el('button', { class: 'quiet', textContent: 'Turn hints off', onclick: () => { setSetting('hints', false); this.drop(); } }))));
    const dim = el('div', { class: 'dim', style: { background: spot ? 'none' : '' }, onclick: () => this.close() }); this.open = [dim, spot, box].filter(Boolean); this.root.append(...this.open);
    const over = box.getBoundingClientRect().bottom - (r.bottom - 8); if (over > 0) box.style.top = `${Math.max(8, box.offsetTop - over)}px`;   // long hints move up to stay on screen
    ok.focus({ preventScroll: true }); return true;
  }
}
