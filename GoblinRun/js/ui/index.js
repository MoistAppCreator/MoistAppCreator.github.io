// The UI: the belt overlay, the journal menus, options and tooltips. It never changes the game state:
// it sends actions and menu choices out, and is redrawn from what comes back. See docs/design.md section 6.
import { $, $$, textures } from './dom.js';
import { loadSettings, saveSettings } from './settings.js';
import { createTips } from './tips.js';
import { ahead, createBelt, itemBlock } from './belt.js';
import { createJournal } from './journal.js';
import { createScreens } from './screens.js';

const OWN = new Set(['options', 'credits', 'pause', 'bag', 'map', 'log', 'confirm']); // opened and closed by the UI itself
const KEEP = 300;

export function createUI(root, { onAction = () => {}, onMenu = () => {}, settings = loadSettings(), describe, compare, viewBox = () => null }) {
  let pressed = null, late = new Map(), busy = false, kept = null, stack = []; // stack: [{ name, data }], the top one is shown
  const lines = [];

  /* Redraw one region only if its HTML changed, never while a finger is down on it, and keep the focus in it. */
  function html(el, str) {
    if (el._html === str) { late.delete(el); return false; }
    if (pressed && el.contains(pressed)) { late.set(el, str); return false; }
    late.delete(el); const f = document.activeElement, key = f && f !== el && el.contains(f) && (f.dataset.k || f.dataset.do), top = el.scrollTop;
    el.innerHTML = el._html = str; el.scrollTop = top;
    if (key) { const again = $$('[data-do],[data-k]', el).find(b => b.dataset.k === key || b.dataset.do === key) || $('button', el) || el.closest('.scr'); again?.focus({ preventScroll: true }); }
    return true;
  }
  const ctx = { root, settings, describe, compare, viewBox, html, lines, state: null, actions: null, inRun: false, covered: () => stack.length > 0 };
  textures(root); root.classList.add('gr');
  const belt = createBelt(root, ctx), journal = createJournal(root, ctx), screens = createScreens(ctx), { S, U } = screens;
  const tips = createTips(root, key => key.startsWith('item:') ? screens.tip(key.slice(5)) : belt.tip(key));
  const dress = () => { for (let i = 0; i < 3; i++) root.classList.toggle('fs' + i, settings.textSize === i); root.classList.toggle('calm', !!settings.reducedMotion); };
  dress();

  const sfx = name => onMenu('sfx', name);
  const top = () => stack[stack.length - 1];
  const model = s => S[s.name](s.data || {});

  /* ---------- screens ---------- */
  function show(s, dir) { tips.hide(); U.armed = ''; U.say = ''; journal.go(s.name, model(s), dir); }
  function push(name, data) { const was = top(); if (was?.name === name) return; if (name === 'bag') U.sel = ''; const s = { name, data }; stack.push(s); show(s, 1); sfx('page'); onMenu('open', name); }
  function open(name, data) {
    if (!S[name]) return; const s = { name, data }, was = top();
    if (was?.name === name) { stack = [s]; return journal.refresh(model(s)); }
    if (LIVE[name] && stack.some(x => x.name === name)) return refresh(); // the bag lies open on top of the shop or the loot: leave it there
    if (name === 'shop') { U.tab = 'buy'; U.pick = ''; } if (name === 'loot') U.loot = 0; if (name === 'bag') U.sel = '';
    stack = [s]; show(s, name === 'main' ? -1 : 1); sfx(name === 'shop' || name === 'level' ? 'deal' : 'page'); onMenu('open', name);
  }
  function close() { if (!stack.length) return; const was = top().name; stack = []; tips.hide(); journal.close(); belt.place(); onMenu('close', was); if (root.contains(document.activeElement)) document.activeElement.blur(); }
  // One step back. True if there was something to go back from.
  function back() {
    const s = top(); if (!s) return false;
    if (stack.length > 1) { stack.pop(); show(top(), -1); sfx('page'); onMenu('close', s.name); return true; }
    if (OWN.has(s.name)) { close(); sfx('page'); return true; }
    if (['shop', 'loot', 'rest'].includes(s.name)) { send({ a: 'leave' }); return true; }
    return s.name === 'level';
  }
  const LIVE = { shop: 1, loot: 1, rest: 1, level: 1 };
  const refresh = () => { if (stack.length && !(LIVE[top().name] && ctx.state?.mode !== top().name)) journal.refresh(model(top())); };

  /* ---------- actions ---------- */
  function send(action) {
    if (busy) { if (action.a === 'move' || action.a === 'turn') kept = action; return; } // walking stays fluent; nothing else is kept
    onAction(action);
  }
  function use() { const h = ahead(ctx.state); if (!h) return false; h.thing.kind === 'entrance' ? push('confirm', { kind: 'escape' }) : send({ a: 'use' }); return true; }
  const fighting = () => ctx.state?.mode === 'combat';
  const inBag = action => { if (fighting()) close(); send(action); }; // in a fight this takes the turn, so let the player see it
  const ref = (k, i) => i == null ? { from: k, i: 0 } : { from: k, i: +i };
  const DO = {
    move: dir => send({ a: 'move', dir }), turn: dir => send({ a: 'turn', dir }), use, attack: id => send({ a: 'attack', id: gobId(id) }), run: () => send({ a: 'run' }), bribe: () => send({ a: 'bribe' }),
    item(i) { const no = itemBlock(ctx.state, ctx.actions, +i); if (!no) { tips.hide(); return send({ a: 'item', slot: +i }); } sfx('error'); const e = $(`.pot[data-do="item:${i}"]`, root); if (e) tips.show(e); },
    open: (name, kind) => { sfx('click'); push(name, kind && { kind }); }, back,
    new() { stack.some(s => s.data?.saved) ? push('confirm', { kind: 'fresh' }) : onMenu('new'); }, 'new!': () => onMenu('new'), again: () => onMenu('new'),
    continue: () => onMenu('continue'), quit: () => onMenu('quit'), home: () => onMenu('quit'), abandon: () => onMenu('abandon'), escape: () => { close(); send({ a: 'escape' }); },
    opt(k, v) { settings[k] = k === 'difficulty' ? v : k === 'reducedMotion' ? v === 'true' : +v; saveSettings(settings); dress(); sfx('click'); refresh(); onMenu('setting', { key: k, value: settings[k] }); },
    sel(k, i) { const key = i == null ? k : `${k}:${i}`; if (k === 'loot') U.loot = +i; else U.sel = key; U.armed = ''; U.say = ''; sfx('click'); refresh(); reveal(); },
    pick(k, i) { U.pick = i == null ? k : `${k}:${i}`; U.say = ''; sfx('click'); refresh(); reveal(); },
    tab(t) { U.tab = t; U.pick = ''; U.say = ''; sfx('deal'); journal.go('shop', model(top()), 1); },
    arm(k, i) { U.armed = !k ? '' : i == null ? k : `${k}:${i}`; sfx('click'); refresh(); },
    use_(i) { inBag({ a: 'item', slot: +i }); }, equip: (from, i) => (from === 'pack' ? inBag : send)({ a: 'equip', from, i: +i }), unequip: slot => inBag({ a: 'unequip', slot }),
    drop(k, i) { U.armed = ''; send({ a: 'drop', ...ref(k, i) }); }, take: i => send({ a: 'take', i: +i }), leave: () => send({ a: 'leave' }),
    buy: i => send({ a: 'buy', i: +i }), sell: (k, i) => send({ a: 'sell', ...ref(k, i) }), rest: () => send({ a: 'rest' }), level: stat => send({ a: 'levelup', stat }),
  };
  const reveal = () => $('.da', journal.el)?.scrollIntoView({ block: 'nearest' }); // on a phone the details can be below the fold
  const gobId = id => { for (const p of ctx.state?.floor.packs || []) for (const g of p.gobs) if (String(g.id) === id) return g.id; return id; };

  /* ---------- input ---------- */
  root.addEventListener('pointerdown', e => {
    pressed = e.target.closest('button,input,a'); journal.finish(); // an impatient tap ends the turn
  }, true);
  const lift = () => setTimeout(() => { pressed = null; for (const [el, str] of [...late]) if (el.isConnected) html(el, str); late.clear(); });
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift); addEventListener('blur', lift);
  root.addEventListener('click', e => {
    const b = e.target.closest('button,[data-tip]'); if (tips.click(b, e.pointerType)) return e.preventDefault();
    if (!b?.dataset.do) return; const [verb, ...args] = b.dataset.do.split(':');
    // The bag's "use" carries a slot; the overlay's "use" is the thing ahead.
    (verb === 'use' && args.length ? DO.use_ : DO[verb])?.(...args); tips.refresh();
  });
  root.addEventListener('input', e => { const k = e.target.dataset?.range; if (!k) return; const i = e.target; settings[k] = +i.value; i.nextElementSibling.textContent = i.value; i.style.setProperty('--v', i.value * 10 + '%'); saveSettings(settings); onMenu('setting', { key: k, value: settings[k] }); });
  root.addEventListener('change', e => { if (e.target.dataset?.range) { const r = e.target.closest('[data-r]'); r._html = model(top()).right; sfx('click'); } });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (e.repeat) return; if (!$('#tip', root).hidden) return tips.hide(); if (stack.length ? back() : ctx.state && ctx.state.mode !== 'over' && (push('pause'), true)) e.preventDefault(); return; }
    const scr = journal.el; if (!stack.length || !scr) return;
    if (/^[1-9]$/.test(e.key)) { const b = $$('.toc button', scr)[e.key - 1]; if (b) { e.preventDefault(); journal.finish(); b.click(); } return; }
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d || e.target.classList?.contains('full') || (e.target.type === 'range' && !/Up|Down/.test(e.key))) return;
    const f = $$('button,input,a', scr); if (!f.length) return; e.preventDefault(); const i = f.indexOf(document.activeElement); f[i < 0 ? (d > 0 ? 0 : f.length - 1) : (i + d + f.length) % f.length].focus();
  });
  // Keep Tab inside an open menu. (The rest of the page is made inert as well.)
  const cover = () => { for (const e of root.children) if (e !== journal.layer && e.id !== 'tip') e.inert = stack.length > 0; };
  new MutationObserver(cover).observe(root, { attributes: true, attributeFilter: ['class'] });

  // The browser's or phone's back button works like Esc. One spare history entry is kept while there is something to go back from.
  let spare = false; const arm = () => { if (!spare) { try { history.pushState({ goblinrun: 1 }, ''); spare = true; } catch { /* sandboxed page */ } } };
  root.addEventListener('click', () => { if (stack.length > 1 || (ctx.state && top()?.name !== 'main')) arm(); });
  addEventListener('popstate', () => { if (!spare) return; spare = false; if (stack.length ? back() : ctx.state && ctx.state.mode !== 'over' ? (push('pause'), true) : false) arm(); });

  let size = ''; const measure = () => `${root.clientWidth},${root.clientHeight}`; size = measure();
  new ResizeObserver(() => { if (measure() === size) return; size = measure(); tips.hide(); journal.finish(); journal.resize(); if (ctx.state) belt.place(); }).observe(root);

  return {
    canvas: belt.canvas, menuCanvas: journal.life, settings, ready: document.fonts.load('16px "Jacquard 12"').catch(() => {}),
    update(state, actions, order) { ctx.state = state; ctx.actions = actions; ctx.inRun = state.mode !== 'over'; belt.update(state, actions, order); refresh(); tips.refresh(); },
    log(text, kind = '') { lines.push({ text: String(text), kind }); if (lines.length > KEEP) lines.splice(0, lines.length - KEEP); belt.log(lines); if (stack.length) { U.say = String(text); refresh(); } },
    reset() { lines.length = 0; belt.log([{ text: '' }]); },
    open, close, back, use, isOpen: () => stack.length > 0, screen: () => top()?.name || null,
    busy(on) { busy = !!on; root.classList.toggle('busy', busy); if (!busy && kept) { const k = kept; kept = null; if (!stack.length && ctx.state?.mode === 'explore') onAction(k); } },
  };
}
export { loadSettings, saveSettings };
