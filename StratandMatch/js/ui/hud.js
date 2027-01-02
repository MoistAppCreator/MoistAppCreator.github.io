import { UNITS, RACES } from '../data.js';
import { settings, keyName } from '../settings.js';
import { el, ui } from './dom.js';
const words = n => UNITS[n]?.label || { Coal: 'Coal', Gold: 'Gold', Souls: 'Souls', Stone: 'Stone' }[n] || n;
export class Hud {
  constructor(root, game) {
    this.root = root; this.g = game; const sq = (cls, img, label, fn, key) => el('button', { class: `sq ${cls}`, 'data-tip': label, 'aria-label': label, style: { backgroundImage: `url(${ui(img)})` }, onclick: fn }, key ? el('kbd', { textContent: keyName(settings[key]), 'data-key': key }) : null), G = n => 'gameboardcontrolSpriteSheet_' + n;
    this.timer = el('div', { class: 'timer', 'aria-label': 'Seconds left' }); this.bank = el('div', { class: 'bank' }); this.sheet = el('div', { class: 'sheet', hidden: true }); this.hp = el('i'); this.hpBox = el('div', { class: 'hp', role: 'img' }, this.hp); this.wave = el('span'); this.score = el('span');
    this.speed = sq('b-speed', G(6), 'Speed up', null, 'keySpeed'); this.speed.onpointerdown = e => { e.preventDefault(); settings.speedToggle ? game.setFast(!game.fast) : game.setFast(true); }; for (const n of ['pointerup', 'pointerleave', 'pointercancel']) this.speed.addEventListener(n, () => { if (!settings.speedToggle) game.setFast(false); });
    this.tools = el('div', { class: 'tools' }, sq('b-unbuild', G(3), 'Delete the building that makes the selected resource', () => game.tool('deleteBuilding')), sq('b-all', G(1), 'Delete all resources', () => game.tool('deleteAll')), sq('b-del', G(0), 'Delete the selected resource', () => game.tool('deleteSelected'), 'keyDelete'));
    this.box = el('div', { hidden: true }, el('div', { class: 'stat' }, this.timer), this.bank, this.tools, this.sheet, el('div', { class: 'side' }, el('button', { class: 'sq frame', textContent: 'Pause', onclick: () => game.pause(true) }), sq('b-sheet', G(5), 'Pattern sheet', () => game.toggleSheet(), 'keyPatterns'), this.speed), el('div', { class: 'info' }, this.hpBox, this.wave, this.score));
    this.fps = el('div', { class: 'fps', hidden: true }); root.append(this.box, this.fps); this.last = {};
    // Names for the picture buttons, under the unit row and to the left of everything else. A mouse only: touch has no hover.
    this.tip = el('div', { class: 'tip', hidden: true, 'aria-hidden': 'true' }); this.box.append(this.tip);
    this.shared = Array.from({ length: 35 }, () => el('b', { class: 'share', hidden: true })); this.box.prepend(...this.shared);
    this.box.addEventListener('pointerover', e => {
      const b = e.pointerType === 'mouse' && e.target.closest('[data-tip]'); this.tip.hidden = !b; if (!b) return; this.tip.textContent = b.dataset.tip;
      const r = root.getBoundingClientRect(), q = b.getBoundingClientRect(), t = this.tip.getBoundingClientRect(), under = b.classList.contains('unit'), x = under ? q.left + q.width / 2 - t.width / 2 : q.left - t.width - 8, y = under ? q.bottom + 8 : q.top + q.height / 2 - t.height / 2;
      this.tip.style.left = Math.max(4, x - r.left) + 'px'; this.tip.style.top = Math.max(4, Math.min(r.height - t.height - 4, y - r.top)) + 'px';
    });
    this.box.addEventListener('pointerleave', () => { this.tip.hidden = true; });
  }
  start(race) {
    this.box.hidden = false; this.last = {}; this.sheet.hidden = true; const r = RACES[race], keep = r.units.filter(u => r.patterns.some(p => p.product === u));   // only units that can really be made
    this.units = keep; this.bank.replaceChildren(...(this.btn = keep.map((u, i) => { const b = el('button', { class: 'unit', 'data-tip': UNITS[u].label, 'aria-label': UNITS[u].label, style: { backgroundImage: `url(${ui(UNITS[u].icon)})` } }, el('kbd', { textContent: i + 1 }), el('b')); let t; const stop = () => { clearInterval(t); t = 0; }; b.onpointerdown = e => { if (e.button) return; this.g.deploy(u); stop(); t = setInterval(() => this.g.deploy(u) || stop(), 130); }; for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, stop); b.onclick = e => { if (e.detail === 0) this.g.deploy(u); }; return b; })));
    // Every card is one thing the player can make: a unit, or a building that makes a resource.
    const makes = new Map([...keep.map(u => [UNITS[u].icon, { id: u, name: UNITS[u].label, text: UNITS[u].label }]), ...Object.values(r.buildings).map(b => [b.card, { id: b.name, name: `Building that makes ${r.res[b.res]}`, text: '' }])]);
    this.cards = new Map(); this.sheet.replaceChildren(...r.cards.filter(c => makes.has(c)).map(c => { const m = makes.get(c), n = el('b', { hidden: true }), f = el('figure', {}, el('img', { src: ui(c), alt: m.name }), n, el('figcaption', { textContent: m.text })); this.cards.set(m.id, [f, n]); return f; }));
  }
  keys() { for (const k of this.box.querySelectorAll('[data-key]')) k.textContent = keyName(settings[k.dataset.key]); }
  hide() { this.box.hidden = true; }
  set(k, v, fn) { if (this.last[k] !== v) { this.last[k] = v; fn(v); } }
  update(m) {
    this.set('t', Math.ceil(m.sub === 'payout' ? 0 : m.left), v => { this.timer.textContent = v; this.timer.classList.toggle('low', v <= 5 && m.turn === 'matching'); });
    this.set('turn', m.turn, v => { this.bank.hidden = v !== 'battle'; this.tools.hidden = v === 'battle'; });
    this.set('play', m.board.canSwap, v => { for (const b of this.tools.children) b.disabled = !v; });
    for (let i = 0; i < this.units.length; i++) this.set('u' + i, m.bank[this.units[i]], v => { this.btn[i].lastChild.textContent = v; this.btn[i].disabled = !v; });
    const c = m.battle.castles[0]; this.set('hp', Math.ceil(c.hp), v => { const r = v / c.maxHp; this.hp.style.width = r * 100 + '%'; this.hpBox.className = 'hp' + (r <= .5 ? ' bad' : r <= .75 ? ' mid' : ''); this.hpBox.setAttribute('aria-label', `Castle health ${v} of ${c.maxHp}`); });
    this.set('w', m.wave, v => this.wave.textContent = 'Wave ' + v); this.set('s', m.score, v => this.score.textContent = 'Score ' + v);
    // Light up what the patterns on the board will make, with how many of each.
    if (!this.sheet.hidden) for (const [id, [f, b]] of this.cards) {
      let n = 0; if (m.turn === 'matching') for (const k of m.board.matches) if (k.p.product === id) n++;
      this.set('c' + id, n, v => { f.classList.toggle('ready', v > 0); b.hidden = !v; b.textContent = 'x' + v; });
    }
  }
  // A badge on each resource that several patterns share: x2 means it pays for two.
  shares(b, pos) {
    for (let i = 0; i < 35; i++) {
      const n = b.canSwap && b.cells[i] ? b.uses[i] : 0, e = this.shared[i]; this.set('x' + i, n > 1 ? n : 0, v => { e.hidden = !v; e.textContent = 'x' + v; });
      if (n > 1) { const c = b.cells[i], p = pos(c.vx + .3, c.vy - .26); e.style.left = p[0] + '%'; e.style.top = p[1] + '%'; }
    }
  }
  toast(text, x, y) { if (this.root.querySelectorAll('.float').length > 12) return; const e = el('div', { class: 'float', textContent: text, style: { left: x + '%', top: y + '%' } }); this.root.append(e); setTimeout(() => e.remove(), 1400); }
  banner(text) { this.root.querySelector('.banner')?.remove(); const e = el('div', { class: 'banner', textContent: text, role: 'status' }); this.root.append(e); setTimeout(() => e.remove(), 1950); }
}
