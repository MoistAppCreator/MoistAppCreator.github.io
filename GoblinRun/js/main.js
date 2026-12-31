// Joins the parts: rules (engine), picture (view), overlay and menus (ui), sound, input and saving.
import { newRun, act, actions, turnOrder, compare, describe, summary } from './engine/index.js';
import { createView, createMenuLife } from './view/index.js';
import { createUI, loadSettings } from './ui/index.js';
import { load as loadSprites } from './sprites.js';
import { createSounds } from './sounds.js';
import { playSplash } from './splash.js';

const SAVE = 'goblinrun.save';
const ENDING = { won: 'won', escaped: 'escaped', died: 'over' };
const DIALOGS = ['shop', 'loot', 'rest', 'level'];
const LOW_HP = 0.25;

const settings = loadSettings();
const sounds = createSounds(settings);
let state = null, view, ui, menuLife, playing = false, nextStep = null;

// ---------------------------------------------------------------- saving
const store = {
  read() {
    try { const s = JSON.parse(localStorage.getItem(SAVE)); return s?.v === 1 && s.player && s.floor && s.mode !== 'over' ? s : null; } catch { return null; }
  },
  write() { try { localStorage.setItem(SAVE, JSON.stringify(state)); } catch { /* storage full or blocked: the run goes on */ } },
  clear() { try { localStorage.removeItem(SAVE); } catch { /* nothing to clear */ } },
};

// ---------------------------------------------------------------- showing the state
const refresh = (s = state) => ui.update(s, actions(s), s.mode === 'combat' ? turnOrder(s, 8) : []);

function settle() { // everything the player should see once an action has played out
  view.sync(state);
  refresh();
  const { mode, player } = state;
  if (mode === 'over') { store.clear(); ui.open(ENDING[state.ending], summary(state)); } else {
    store.write();
    if (DIALOGS.includes(mode)) ui.open(mode); else if (DIALOGS.includes(ui.screen())) ui.close();
  }
  if (mode === 'combat') sounds.music('combat'); else if (mode !== 'over') sounds.music('explore');
  sounds.heartbeat(mode === 'combat' && player.hp > 0 && player.hp <= player.maxHp * LOW_HP);
  cover();
}
const cover = () => { // no need to draw the dungeon behind a menu
  view.pause(ui.isOpen());
  menuLife?.pause(ui.screen() !== 'main');
};

// The engine is already at the end of the turn while its events play. `shown` follows them one by one,
// so a health bar drops when the blow lands and not before.
const gobIn = (s, id) => { for (const p of s.floor.packs) for (const g of p.gobs) if (g.id === id) return g; return null; };
const FOLLOW = {
  hit(s, e) { const g = gobIn(s, e.id); if (g) { g.hp = Math.max(0, g.hp - e.dmg); if (e.killed) { g.hp = 0; g.alive = false; } } },
  gobAttack(s, e) { s.player.hp = Math.max(0, s.player.hp - (e.dmg || 0)); },
  drank(s, e) { if (e.type === 'health') s.player.hp = Math.min(s.player.maxHp, s.player.hp + e.amount); },
};
function follow(s, e) { if (s && FOLLOW[e.t]) { FOLLOW[e.t](s, e); refresh(s); } }

function whereIs(id) { // for sound: kind, side and distance of a goblin or a pack
  const pack = state.floor.packs.find((p) => p.id === id || p.gobs.some((g) => g.id === id));
  if (!pack) return {};
  const gob = pack.gobs.find((g) => g.id === id) || pack.gobs.find((g) => g.alive) || pack.gobs[0], { x, y, d } = state.player;
  const dx = pack.x - x, dy = pack.y - y, side = [dx, dy, -dx, -dy][d], distance = Math.hypot(dx, dy);
  return { kind: gob?.kind, distance, pan: distance ? side / Math.max(1, distance) * 0.8 : 0 };
}
function floorSound(x, y) {
  if (state.floor.things.some((t) => t.kind === 'door' && t.x === x && t.y === y)) return 'step_wood';
  return state.floor.zone === 'grey' && (x * 7 + y * 13) % 5 === 0 ? 'step_wet' : 'step_stone';
}

// ---------------------------------------------------------------- one action
async function perform(action) {
  if (!state || playing || state.mode === 'over') return;
  playing = true;
  ui.busy(true);
  const run = state, shown = state.mode === 'combat' ? structuredClone(state) : null;
  try {
    const events = act(state, action), ctx = { at: whereIs, floor: floorSound, steps: state.steps };
    for (const e of events) {
      if (state !== run) return; // left for the main menu meanwhile
      if (e.t === 'log') { ui.log(e.text, e.kind); continue; }
      if (e.t === 'refused') ui.log(e.why, 'hurt');
      if (e.t === 'combatStart') sounds.music('combat');
      sounds.event(e, ctx);
      const done = view.play(e, state);
      follow(shown, e);
      await done;
    }
  } catch (err) {
    console.error('Action failed', action, err);
  } finally {
    playing = false;
    view.hurry(false);
    if (state === run) settle();
    ui.busy(false); // may send on a step tapped meanwhile
    const kept = nextStep;
    nextStep = null;
    if (kept && !playing && state?.mode === 'explore' && !ui.isOpen()) perform(kept);
  }
}

// ---------------------------------------------------------------- runs and menus
function begin(s) {
  state = s;
  ui.reset();
  ui.close();
  settle();
}
function newGame() {
  begin(newRun({ seed: crypto.getRandomValues(new Uint32Array(1))[0], difficulty: settings.difficulty }));
  ui.log('You wake in a goblin den. Find the Goblin King, or find a way out.');
}
function mainMenu() {
  state = null;
  sounds.heartbeat(false);
  sounds.music('menu');
  const s = store.read();
  ui.open('main', { saved: s && { floor: s.floor.n, level: s.player.level } });
  cover();
}
const MENU = {
  new: newGame,
  continue() { const s = store.read(); if (s) { begin(s); ui.log('You pick up your torch again.'); } else newGame(); },
  quit: mainMenu, // the save stays
  abandon() { store.clear(); mainMenu(); },
  setting: ({ key }) => { if (key === 'music' || key === 'effects') sounds.volumes(); },
  open: () => view && cover(),
  close: () => view && cover(),
  sfx: (name) => sounds.ui(name),
};

// ---------------------------------------------------------------- input
function ahead() { // the thing in the cell in front of the player
  const { x, y, d } = state.player, [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][d];
  return state.floor.things.find((t) => t.x === x + dx && t.y === y + dy);
}
const step = (action) => { if (playing) nextStep = action; else perform(action); }; // a held key walks without gaps

function tapDungeon(e) {
  if (!state || ui.isOpen()) return;
  const hit = view.pick(e.clientX, e.clientY);
  if (hit && ['pot', 'critter', 'plant'].includes(hit.kind)) return sounds.poked(view.poke(hit.id));
  if (playing) return view.hurry(true);
  if (state.mode === 'combat') { if (hit?.kind === 'gob') perform({ a: 'attack', id: hit.id }); return; }
  if (state.mode !== 'explore') return;
  if (hit?.kind === 'thing' && ahead()?.id === hit.id) return ui.use();
  const box = ui.canvas.getBoundingClientRect(), at = (e.clientX - box.left) / box.width; // edges turn, the middle walks
  perform(at < 0.22 ? { a: 'turn', dir: 'left' } : at > 0.78 ? { a: 'turn', dir: 'right' } : { a: 'move', dir: 'fwd' });
}

const KEYS = {
  ArrowUp: { a: 'move', dir: 'fwd' }, KeyW: { a: 'move', dir: 'fwd' }, ArrowDown: { a: 'move', dir: 'back' }, KeyS: { a: 'move', dir: 'back' },
  ArrowLeft: { a: 'turn', dir: 'left' }, KeyA: { a: 'turn', dir: 'left' }, ArrowRight: { a: 'turn', dir: 'right' }, KeyD: { a: 'turn', dir: 'right' },
  KeyQ: { a: 'move', dir: 'strafeL' }, KeyE: { a: 'move', dir: 'strafeR' },
};
function onKey(e) {
  if (!state || ui.isOpen() || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  const button = e.target.closest?.('button');
  if (KEYS[e.code]) { e.preventDefault(); if (state.mode === 'explore') { if (playing) view.hurry(true); step(KEYS[e.code]); } return; }
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'Enter') {
    if (button) return; // a focused button does its own thing
    e.preventDefault();
    if (playing) return view.hurry(true);
    if (state.mode === 'explore') ui.use(); else if (state.mode === 'combat') { const [id] = actions(state).attack; if (id != null) perform({ a: 'attack', id }); }
  } else if (/^Digit[1-6]$/.test(e.code)) perform({ a: 'item', slot: e.code.slice(5) - 1 });
  else if (e.code === 'KeyR' && state.mode === 'combat') perform({ a: 'run' });
  else if (e.code === 'KeyB' && !playing) ui.open('bag');
  else if (e.code === 'KeyM' && !playing) ui.open('map');
}

// ---------------------------------------------------------------- start
async function start() {
  const splash = playSplash({ onGesture: sounds.unlock, reducedMotion: settings.reducedMotion });
  for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, sounds.unlock, { capture: true, passive: true });
  await loadSprites();
  const viewBox = (id) => { const b = view?.gobBox(id), c = ui.canvas.getBoundingClientRect(); return b && { x: b.x + c.left, y: b.y + c.top, w: b.w, h: b.h }; };
  ui = createUI(document.getElementById('game'), { onAction: perform, onMenu: (id, arg) => MENU[id]?.(arg), settings, describe, compare, viewBox });
  await ui.ready;
  const calm = () => settings.reducedMotion;
  view = await createView(ui.canvas, { reducedMotion: calm, shake: () => (calm() ? 0 : settings.shake) });
  view.onAmbient = (name, at) => { if (state && !ui.isOpen()) sounds.ambient(name, at); };
  menuLife = await createMenuLife(ui.menuCanvas, { reducedMotion: calm });
  ui.canvas.addEventListener('click', tapDungeon);
  ui.menuCanvas.addEventListener('click', (e) => sounds.poked(menuLife.poke(e.clientX, e.clientY)));
  addEventListener('keydown', onKey);
  const saved = store.read();
  ui.open('main', { saved: saved && { floor: saved.floor.n, level: saved.player.level } });
  cover();
  await splash;
  if (!state) sounds.music('menu');
}

start().catch((err) => {
  console.error(err);
  const p = document.createElement('p');
  p.className = 'noscript';
  p.textContent = 'Goblin Run could not start. Reload the page to try again.';
  document.body.append(p);
});

// For tests from the console: goblinrun.state, goblinrun.perform({a:'move',dir:'fwd'})
window.goblinrun = { perform, get state() { return state; }, get view() { return view; }, get ui() { return ui; }, get playing() { return playing; }, load: begin };
