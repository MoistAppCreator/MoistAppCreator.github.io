import { Renderer } from './engine/renderer.js';
import { loadAssets } from './engine/assets.js';
import { Audio } from './engine/audio.js';
import { settings, setSetting, onSetting } from './settings.js';
import { Match } from './sim/match.js';
import { Battle } from './sim/battle.js';
import { makeRng } from './sim/rng.js';
import { RACES, UNITS, ART } from './data.js';
import { Scene } from './view/scene.js';
import { Effects } from './view/effects.js';
import { Hud } from './ui/hud.js';
import { Hints } from './ui/hints.js';
import { openOptions } from './ui/options.js';
import { el, ui } from './ui/dom.js';

const STEP = 1 / 60, BEST = 'stratmatch.best.v1', $ = s => document.querySelector(s), Q = new URLSearchParams(location.search);
const ABOUT = { stone: ['Stone', 'Tough walls, mines and a giant. Slow and hard to break.'], fire: ['Fire', 'Bombs, flame walls and a firebird. Hits hard and fast.'], tree: ['Tree', 'Units that grow and heal. Strong if you give them time.'] };
class Game {
  constructor() { this.canvas = $('#view'); this.root = $('#ui'); this.state = 'load'; this.fast = false; this.acc = 0; this.frames = []; this.modal = 0; }
  async start() {
    const bar = el('i'), load = el('div', { class: 'load' }, el('div', { class: 'big', textContent: 'Loading' }), bar); this.root.append(load);
    try {
      this.R = new Renderer(this.canvas); this.F = await loadAssets(this.R, p => bar.style.backgroundSize = p * 100 + '% 100%'); await document.fonts?.load?.('20px JFS').catch(() => {});
    } catch (e) { load.replaceChildren(el('div', { class: 'big', textContent: 'The game could not start' }), el('p', { textContent: /WebGL2/.test(e.message) ? 'This game needs WebGL 2. Please try a current version of Chrome, Edge, Firefox or Safari.' : 'A file failed to load. Check your connection and reload the page.' })); console.error(e); return; }
    this.audio = new Audio(settings); this.fx = new Effects(this.F, settings); this.scene = new Scene(this.R, this.F, this.fx, settings); this.hud = new Hud(this.root, this); this.hints = new Hints(this.root);
    onSetting((id, v) => { this.audio.apply(); this.hud.keys(); if (id === 'resolution') this.resize(); if (id === 'hints' && !v) this.hints.drop(); this.sample(id); }); new ResizeObserver(() => this.resize()).observe($('#stage')); this.resize(); this.input(); load.remove();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.setFast(false); if (this.state === 'play' && !this.match.over) this.pause(true); } this.audio.suspend(document.hidden); });
    Q.get('race') in RACES ? this.play(Q.get('race'), +Q.get('seed') || undefined) : this.menu(); this.then = performance.now(); requestAnimationFrame(t => this.frame(t));
  }
  resize() { const r = $('#stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2) * settings.resolution, k = Math.min(1, 2560 / (r.width * d)); this.R.resize(r.width * d * k, r.height * d * k); }
  sfx(n, g, x) { this.audio.play(n, g, x === undefined ? 0 : (x - 2) / 8); }
  // Lets the player hear a volume slider while moving it.
  sample(id) {
    const list = { volume: ['swapres', 'hit1'], uiVolume: ['swapres', 'highlightres'], battleVolume: ['hit1', 'proj1'] }[id], now = performance.now(); if (!this.closeOptions || !list || now - (this.sampleAt || 0) < 170) return;
    this.sampleAt = now; this.sampleN = (this.sampleN || 0) + 1; this.sfx(list[this.sampleN % list.length]);
  }
  clearUi() { clearTimeout(this.overT); for (const e of this.root.querySelectorAll('.menu,.overlay,.pick,.banner,.float')) e.remove(); this.layer(); }
  // Only the top box takes clicks and keys: options first, then pause or game over, then a hint.
  layer() {
    const all = [...this.root.children], top = all.findLast(e => e.classList.contains('om')) || all.findLast(e => e.classList.contains('overlay')) || all.findLast(e => e.classList.contains('hint')) || null;
    for (const e of all) { const off = !!top && e !== top && !(e.classList.contains('dim') && top.classList.contains('hint')); if (e.inert !== off) e.inert = off; }
    if (top && top !== this.topBox && !top.contains(document.activeElement)) top.querySelector('button')?.focus({ preventScroll: true }); this.topBox = top;
  }
  // ---- screens
  menu() {
    this.clearUi(); this.hints.drop(); this.hud.hide(); this.state = 'menu'; this.match = null; this.setFast(false); this.scene.reset(0); this.scene.look('menu', true);
    this.demo = new Battle([{ x: -12, y: 10, hp: 9999, armor: 0, radius: 0 }, { x: 16, y: 10, hp: 9999, armor: 0, radius: 0 }], makeRng(), (e, ...a) => this.demoOn && this.onBattle(e, ...a), 120); this.demoT = 0; this.demoOn = false; for (let i = 0; i < 1500; i++) this.demoStep(STEP); this.demoOn = true;
    const click = f => () => { this.sfx('click'); f(); };
    this.root.append(el('div', { class: 'menu' }, el('img', { class: 'logo', src: ui('Logo'), alt: 'Strat and Match' }), el('div', { class: 'col' }, el('button', { class: 'btn', textContent: 'Play', onclick: click(() => this.pick()) }), el('button', { class: 'btn', textContent: 'Options', onclick: click(() => this.options()) }), el('button', { class: 'btn', textContent: 'Credits', onclick: click(() => this.credits()) }))));
  }
  credits() { const o = el('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Credits' }, el('div', { class: 'panel' }, el('h2', { textContent: 'Credits' }), ...[['Most of the game', 'Mitchell G'], ['Some of the art', 'Amy G'], ['Programming help', 'Aaron M'], ['Gameplay suggestions', 'Discord Buddies']].map(([a, b]) => el('p', { textContent: `${a}: ${b}` })), el('p', { textContent: 'Updated for web and modern effects added by Opus 5.6' }), el('button', { class: 'btn', textContent: 'Back', onclick: () => { this.sfx('click'); o.remove(); } }))); this.root.append(o); o.querySelector('button').focus(); }
  best(r) { try { return (JSON.parse(localStorage.getItem(BEST)) || {})[r]; } catch { return null; } }
  pick() {
    this.clearUi(); this.state = 'pick'; let chosen = null; const go = el('button', { class: 'btn', textContent: 'Start', disabled: true, onclick: () => { this.sfx('startgame'); this.play(chosen); } });
    const cards = Object.keys(RACES).map(r => { const b = this.best(r), c = el('button', { class: 'castle frame', 'aria-pressed': 'false', onclick: () => { chosen = r; this.sfx('castleselect'); go.disabled = false; this.scene.team = r; for (const x of cards) x.setAttribute('aria-pressed', x === c); } }, el('img', { src: ui(RACES[r].castle[0]), alt: '' }), el('strong', { textContent: ABOUT[r][0] }), el('span', { textContent: ABOUT[r][1] }), el('span', { textContent: b ? `Best: ${b.score}, wave ${b.wave}` : 'No games yet' })); return c; });
    this.root.append(el('div', { class: 'pick' }, el('h2', { textContent: 'Select a castle' }), el('div', { class: 'row' }, ...cards), el('div', { class: 'row' }, go, el('button', { class: 'btn', textContent: 'Options', onclick: () => { this.sfx('click'); this.options(); } }), el('button', { class: 'btn', textContent: 'Back', onclick: () => { this.sfx('click'); this.menu(); } })))); cards[0].focus();
  }
  play(race, seed) {
    this.clearUi(); this.hints.drop(); this.buildHint = false; this.state = 'play'; this.demo = null; this.race = race; this.setFast(false); this.scene.reset(Math.floor(Math.random() * ART.length));
    this.match = new Match({ race, seed }, (e, ...a) => this.onEvent(e, ...a)); this.match.battle.castles[0].sprites = RACES[race].castle; this.scene.look('board', true); this.scene.wait = 1; this.hud.start(race); this.hints.show('hello');
  }
  pause(on) {
    if (this.state !== 'play' || this.match.over || on === this.paused) return; this.sfx('click'); this.paused = on; this.setFast(false); this.pauseBox?.remove(); if (!on) return;
    this.pauseBox = el('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Paused' }, el('div', { class: 'panel' }, el('h2', { textContent: 'Paused' }), el('p', { textContent: `Wave ${this.match.wave}. Score ${this.match.score}.` }), ...[['Continue', () => this.pause(false)], ['Options', () => this.options()], ['Restart', () => { this.paused = false; this.play(this.race); }], ['Quit to menu', () => { this.paused = false; this.menu(); }]].map(([t, f]) => el('button', { class: 'btn', textContent: t, onclick: f })))); this.root.append(this.pauseBox); this.layer();
  }
  // Options can be opened from every screen. The game waits while they are open.
  options() { if (this.closeOptions) return; this.setFast(false); const back = document.activeElement; this.closeOptions = openOptions(this.root, { onClose: () => { this.closeOptions = null; this.layer(); if (back?.isConnected && !back.closest('[inert]')) back.focus({ preventScroll: true }); }, actions: { resetHints: () => { this.hints.reset(); setSetting('hints', true); } } }); this.layer(); }
  gameOver(r) {
    const old = this.best(this.race), rec = r.score > (old?.score || 0); if (rec) try { const a = JSON.parse(localStorage.getItem(BEST)) || {}; a[this.race] = { score: r.score, wave: r.wave }; localStorage.setItem(BEST, JSON.stringify(a)); } catch { /* not saved */ }
    this.overT = setTimeout(() => { if (this.match?.over !== true) return; this.hud.hide(); this.root.append(el('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Game over' }, el('div', { class: 'panel' }, el('h2', { textContent: rec ? 'New best score!' : 'Your castle fell' }), el('p', { textContent: `Score ${r.score}. You reached wave ${r.wave} and beat ${r.kills} enemies.` }), old?.score && !rec ? el('p', { textContent: `Your best is ${old.score}, wave ${old.wave}.` }) : null, el('div', { class: 'row' }, el('button', { class: 'btn', textContent: 'Restart', onclick: () => this.play(this.race) }), el('button', { class: 'btn', textContent: 'Options', onclick: () => this.options() }), el('button', { class: 'btn', textContent: 'Menu', onclick: () => this.menu() }))))); this.layer(); }, 2200);
  }
  // ---- actions
  setFast(on) { if (this.fast === on) return; this.fast = on; this.hud?.speed.classList.toggle('on', on); if (this.state === 'play') this.sfx(on ? 'speedup' : 'slowdown', .6); }
  toggleSheet() { this.sfx('click'); this.hud.sheet.hidden = !this.hud.sheet.hidden; }
  tool(n) { if (this.busy || this.match.over) return; const b = this.match.board; this.sfx('click'); if (!b[n]() && b.canSwap && n !== 'deleteAll') this.hud.toast(n === 'deleteBuilding' ? 'Select a resource that a building makes' : 'Select a resource first', 70, 50); }
  deploy(u) { return !this.busy && !!this.match?.deploy(u); }
  get busy() { return this.paused || this.closeOptions || this.hints.open; }
  input() {
    this.canvas.addEventListener('pointerdown', e => { if (this.state !== 'play' || this.busy || e.button) return; const r = this.canvas.getBoundingClientRect(), c = this.scene.cam, x = c.x + ((e.clientX - r.left) / r.width * 2 - 1) * c.half * r.width / r.height, y = c.y + (1 - (e.clientY - r.top) / r.height * 2) * c.half; if (this.match.turn === 'matching') this.match.board.click(Math.round(x), Math.round(y)); });
    addEventListener('keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') { if (this.closeOptions) this.closeOptions(); else if (this.paused) this.pause(false); else if (this.hints.open) this.hints.close(); else if (this.state === 'play') this.pause(true); return; }
      if (e.code === settings.keyOptions) { e.preventDefault(); this.closeOptions ? this.closeOptions() : this.options(); return; }
      if (this.state !== 'play' || this.closeOptions || this.match.over) return;
      if (e.code === settings.keyPause) { this.pause(!this.paused); return; } if (this.busy) return;
      if (e.code === settings.keyPatterns) { e.preventDefault(); this.toggleSheet(); } else if (e.code === settings.keySpeed) { e.preventDefault(); document.activeElement?.blur?.(); this.setFast(settings.speedToggle ? !this.fast : true); } else if (e.code === settings.keyDelete) this.tool('deleteSelected');
      else if (/^Digit[1-9]$/.test(e.code)) { const u = this.hud.units[+e.code[5] - 1]; if (u) this.deploy(u); }
    });
    addEventListener('keyup', e => { if (e.code === settings.keySpeed && !settings.speedToggle) this.setFast(false); }); addEventListener('blur', () => { if (!settings.speedToggle) this.setFast(false); });
  }
  // ---- events from the simulation
  pos(x, y) { const c = this.scene.cam; return [50 + (x - c.x) / (c.half * 16 / 9) * 50, 50 - (y - c.y) / c.half * 50]; }
  spot(x, y, r) { const c = this.scene.cam, [l, t] = this.pos(x - r, y + r); return [l, t, r / (c.half * 16 / 9) * 100, r / c.half * 100]; }   // a square in the world, in percent of the screen
  onEvent(e, ...a) {
    const fx = this.fx, m = this.match, H = this.hints;
    if (e.startsWith('battle:')) return this.onBattle(e.slice(7), ...a);
    switch (e) {
      case 'board:land': this.sfx('resdrop', .5); break;
      case 'board:select': this.sfx('highlightres'); if (m.made + m.board.buildings.length > 0) H.show('remove'); if (m.board.buildings.length) H.show('unbuild'); break;
      case 'board:swap': this.sfx('swapres'); H.show('sheet'); break;
      case 'board:pattern': this.sfx('patternloop'); H.show('pattern'); if (a[0].some(k => k.cells.some(i => m.board.uses[i] > 1))) H.show('overlap', () => { const i = m.board.uses.findIndex(n => n > 1); return i < 0 ? null : this.spot(i % 5, (i / 5) | 0, .62); }); break;
      case 'board:destroy': this.sfx('destroyres'); fx.burst(null, a[0], a[1], 8, 2.4, { up: .5, p: { shape: 2, s0: .11, s1: .02, ...this.resColor(a[2]), glow: .6, life: .5 } }); break;
      case 'board:unit': { const [u, x, y] = a, p = this.pos(x + .6, y + .6); this.hud.toast(UNITS[u].label, p[0], p[1]); break; }
      case 'board:build': { const b = a[0]; fx.burst(null, b.x, b.y, 18, 2, { up: 1, p: { shape: 1, s0: .22, s1: .04, r: 1, gr: .9, b: .5, glow: .8 } }); this.buildHint = true; break; }
      case 'board:unbuild': fx.burst('Stone_ParticleSpriteSheet_1', a[0].x, a[0].y, 14, 2.4, { up: 1, p: { s0: 1.4 } }); this.sfx('hit2'); break;
      case 'board:produce': if (m.turn === 'matching') fx.add({ x: a[0].x, y: a[0].y + .3, vy: .9, shape: 1, s0: .3, s1: .08, life: .9, ...this.resColor(a[0].res), glow: .8 }); break;
      case 'board:overlap': { const p = this.pos(a[0], a[1]); this.hud.toast(`${a[2]}x`, p[0], p[1]); fx.boomLite?.(a[0], a[1]); fx.add({ x: a[0], y: a[1], shape: 1, s0: .6, s1: 2.6, life: .5, r: 1, gr: .9, b: .4, a: .7, glow: 1 }); fx.flashLight(a[0], a[1], 2.4, [1, .9, .4], 1.2, .5); break; }
      case 'board:overlapScore': this.hud.toast(`Overlap bonus +${a[0] * m.tune.overlapScore}`, 50, 14); break;
      case 'go': this.scene.wait = 0; this.scene.go = 1; this.sfx('gosound'); H.show('swap'); break;
      case 'payout': this.sfx('patternloop', .7); break;
      case 'battle': this.scene.look('battle'); this.hud.banner('Wave ' + m.wave); this.sfx('changegamemode'); this.battleT = 0; H.show('battle'); if (Object.values(m.bank).some(Boolean)) H.show('deploy'); break;
      case 'matching': this.scene.look('board'); this.scene.wait = 1; this.sfx('changegamemode'); H.show('survive'); if (this.buildHint) H.show('building'); this.setFast(false); break;
      case 'deploy': this.sfx('spawnunit', .7); break;
      case 'over': this.sfx('castledead'); this.setFast(false); fx.shake(1); this.gameOver(a[0]); break;
    }
  }
  resColor(t) { const c = { coal: [.45, .4, .38], gold: [1, .85, .3], souls: [.75, .35, 1], stone: [.75, .8, .85], water: [.3, .5, 1], wood: [.7, .45, .22] }[this.match.board.race.res[t]]; return { r: c[0], gr: c[1], b: c[2] }; }
  onBattle(e, ...a) {
    const fx = this.fx, u = a[0]; if (u && u.y !== undefined) fx.z = u.y - (e === 'impact' ? .12 : 0);   // effects stand where their unit stands
    const quiet = this.state !== 'play' ? .25 : 1;
    if (e === 'hit') { if (Math.random() < .5) fx.burst(null, u.x, u.y + .15, 3, 1.6, { p: { shape: 2, s0: .06, s1: .01, r: 1, gr: .9, b: .7, life: .25, glow: .5 } }); }
    else if (e === 'strike') { this.sfx(u.d.snd[0] || 'hit1', .6 * quiet, u.x); if (u.d.name === 'FireLancer') fx.burst('FireParticles_3', u.x + u.face * .4, u.y + .1, 5, 1.4, { p: { vx: u.face * 3, g: 0, glow: .9 } }); if (u.d.name === 'stoneBoss') { fx.shake(.3); fx.burst('Stone_ParticleSpriteSheet_1', u.x + u.face * .5, u.y - .2, 10, 2.5, { up: 1.5, p: { s0: 1.5 } }); } }
    else if (e === 'shoot') this.sfx(u.d.snd[1] || 'proj1', .6 * quiet, u.x);
    else if (e === 'impact') { const c = fx.shotFrame(u.kind)[1]; fx.burst(null, u.x, u.y, 5, 1.8, { p: { shape: 2, s0: .07, s1: .01, r: c[0], gr: c[1], b: c[2], life: .3, glow: .5 } }); if (u.kind === 'TreeCannonProj') { fx.shake(.08); this.sfx('hit3', .4 * quiet, u.x); } }
    else if (e === 'boom') { fx.boom(u, a[1], a[2], 'fire'); this.sfx('explo1', .7 * quiet, u); }
    else if (e === 'die') { if (u.d.name !== 'FireMine' && u.d.name !== 'stoneMine') { fx.death(u); this.sfx('death1', .4 * quiet, u.x); this.sfx(u.side ? 'enemydeath' : 'friendlydeath', .5 * quiet, u.x); } }
    else if (e === 'castleHit' && u.side === 0 && this.state === 'play') { fx.shake(.12); this.sfx('hit3', .7); this.hints.show('castle'); }
    else if (e === 'buff' || e === 'root') fx.burst('TreePart_0', u.x, u.y, 8, 1.2, { up: 1.4, p: { g: 1, glow: .5 } });
    else if (e === 'layshot') fx.burst('FireParticles_3', a[1], u.y, 6, 1.2, { p: { glow: .7 } });
  }
  // The armies fighting behind the main menu: one new unit per side every two seconds, as in the original.
  demoStep(dt) { this.demoT -= dt; if (this.demoT <= 0) { this.demoT = 2; const all = Object.values(RACES).flatMap(r => r.units); for (const s of [0, 1]) this.demo.spawn(all[Math.random() * all.length | 0], s, s ? 9.3 : -5.3, 9 + Math.random()); } this.demo.step(dt); }
  // ---- loop
  frame(t) {
    requestAnimationFrame(t => this.frame(t)); const real = Math.min(.1, (t - this.then) / 1000); this.then = t; let dt = 0;
    if (this.state === 'play') {
      if (!this.paused && !this.closeOptions) { if (this.hints.update(n => this.sfx(n))) this.setFast(false); else dt = real * (this.fast ? 3 : 1) * (this.match.over ? .35 : 1); }
      const m = this.match; for (this.acc = Math.min(this.acc + dt, STEP * 12); this.acc >= STEP; this.acc -= STEP) m.step(STEP);
      if (m.turn === 'matching' && m.sub === 'play' && m.left < 10) this.hints.show('timer');
      if (m.turn === 'battle') { if (m.t > 5) this.hints.show('speed'); const w = m.battle.units.live.find(u => u.d.warn && u.charge > .6 && u.x > -2.5 && u.x < 7); if (w) this.hints.show('warning', () => this.spot(w.x, w.y + .15, .6)); }
      this.hud.update(m); this.hud.shares(m.board, (x, y) => this.pos(x, y));
    } else if (this.demo) { dt = this.closeOptions ? 0 : real; for (this.acc = Math.min(this.acc + dt, STEP * 6); this.acc >= STEP; this.acc -= STEP) this.demoStep(STEP); }
    this.layer(); this.scene.update(dt, real); const b = this.match?.battle || this.demo; if (b) this.scene.draw(b, this.match?.board, this.match ? this.race : this.scene.team || 'none');
    const f = this.frames; f.push(t); while (f[0] < t - 1000) f.shift(); this.hud.fps.hidden = !settings.fps; if (settings.fps && f.length % 10 === 0) { const s = this.R.stats; this.hud.fps.textContent = `${f.length} fps\n${b.units.live.length} units\n${s.drawn} drawn, ${s.culled} culled, ${s.draws} batches`; }
  }
}
window.game = new Game(); window.game.start();
