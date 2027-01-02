// The options menu: four resource tokens on a brick board, one per group in SCHEMA. Opens from every screen.
import { SCHEMA, settings, setSetting, resetSettings, onSetting, keyName } from '../settings.js';
import { el } from './dom.js';
const ITEMS = SCHEMA.flatMap(g => g.items);
export function control(item, actions) {
  const v = settings[item.id];
  if (item.type === 'range') { const min = item.min ?? 0, max = item.max ?? 1; return el('input', { type: 'range', min, max, step: 0.01, value: v, 'aria-label': item.label, oninput: e => setSetting(item.id, +e.target.value) }); }
  if (item.type === 'toggle') return el('input', { type: 'checkbox', checked: v, 'aria-label': item.label, onchange: e => setSetting(item.id, e.target.checked) });
  if (item.type === 'choice') { const s = el('select', { 'aria-label': item.label, onchange: e => setSetting(item.id, item.options[e.target.selectedIndex].value) }, ...item.options.map(o => el('option', { textContent: o.label }))); s.selectedIndex = Math.max(0, item.options.findIndex(o => o.value === v)); return s; }
  if (item.type === 'key') {
    const b = el('button', { textContent: keyName(v), 'aria-label': `${item.label}: ${keyName(v)}. Press to change.` });
    b.onclick = () => {
      b.textContent = PENDING;
      const listen = e => {
        e.preventDefault(); e.stopImmediatePropagation(); if (/^(Control|Shift|Alt|Meta)/.test(e.code)) return;   // these never arrive alone in the game
        removeEventListener('keydown', listen, true); const taken = ITEMS.find(k => k.type === 'key' && k !== item && settings[k.id] === e.code), why = taken ? `Used: ${taken.label}` : /^Digit[1-9]$/.test(e.code) ? 'Used: units' : '';
        if (e.code !== 'Escape' && !why) setSetting(item.id, e.code); b.textContent = why || keyName(settings[item.id]); if (why) setTimeout(() => { if (b.textContent === why) b.textContent = keyName(settings[item.id]); }, 1600);
      };
      addEventListener('keydown', listen, true);
    };
    return b;
  }
  return el('button', { textContent: item.label, onclick: () => actions[item.id]?.() });
}
const PENDING = 'Press a key';
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]';

// build(ctx) fills ctx.box. Returns the function that closes the menu.
function shell(root, { onClose, actions = {} }, cls, build) {
  const back = document.activeElement, syncs = new Set(), timers = new Set();
  const acts = { resetAll: () => resetSettings(), ...actions };
  const box = el('div', { class: `om ${cls} hit`, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Options' });
  const sync = () => { for (const f of syncs) f(); };
  // A key binding that is still waiting is cancelled the same way the player would do it.
  const cancelKeys = () => { if ([...box.querySelectorAll('.om-key')].some(b => b.textContent === PENDING)) dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', cancelable: true })); };
  let open = true;
  const close = () => {
    if (!open) return; open = false; cancelKeys(); off(); for (const t of timers) clearTimeout(t); box.remove(); back?.focus?.(); onClose?.();
  };
  const watch = f => { syncs.add(f); f(); };

  const toggle = item => {
    const b = el('button', { type: 'button', class: 'om-switch', role: 'switch', 'aria-label': item.label, onclick: () => setSetting(item.id, !settings[item.id]) }, el('i'), el('span'));
    watch(() => { const on = settings[item.id]; b.setAttribute('aria-checked', on); b.lastChild.textContent = on ? 'On' : 'Off'; });
    return b;
  };
  const range = item => {
    const i = control(item, acts), out = el('output', { class: 'om-val', 'aria-hidden': 'true' }), min = item.min ?? 0, max = item.max ?? 1;
    i.step = 0.05;
    watch(() => { const v = settings[item.id]; i.value = v; i.style.setProperty('--p', (v - min) / (max - min)); out.textContent = Math.round(v * 100) + '%'; i.setAttribute('aria-valuetext', out.textContent); });
    return el('span', { class: 'om-range' }, i, out);
  };
  const index = item => Math.max(0, item.options.findIndex(o => o.value === settings[item.id]));
  const step = (item, d) => setSetting(item.id, item.options[(index(item) + d + item.options.length) % item.options.length].value);
  const stepper = item => {
    const name = el('span', { class: 'om-name', 'aria-live': 'polite' });
    const arrow = (d, text, word) => el('button', { type: 'button', class: 'om-arrow', textContent: text, 'aria-label': `${item.label}: ${word} choice`, onclick: () => step(item, d) });
    const s = el('span', { class: 'om-step', role: 'group', 'aria-label': item.label }, arrow(-1, '<', 'previous'), name, arrow(1, '>', 'next'));
    s.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); step(item, d); } };
    watch(() => { name.textContent = item.options[index(item)].label; });
    return s;
  };
  const select = item => {
    const s = control(item, acts); s.classList.add('om-select'); watch(() => { s.selectedIndex = index(item); });
    return s;
  };
  const key = item => {
    const b = control(item, acts); b.type = 'button'; b.classList.add('om-key');
    watch(() => { if (b.textContent !== PENDING) b.textContent = keyName(settings[item.id]); b.setAttribute('aria-label', `${item.label}: ${keyName(settings[item.id])}. Press to change.`); });
    return b;
  };
  const action = item => {
    const b = control(item, acts), run = b.onclick; b.type = 'button'; b.classList.add('om-action'); b.setAttribute('aria-live', 'polite');
    b.onclick = () => {
      run(); sync(); b.textContent = item.id === 'resetAll' ? 'Settings reset' : item.id === 'resetHints' ? 'Hints will show again' : 'Done';
      const t = setTimeout(() => { b.textContent = item.label; timers.delete(t); }, 1800); timers.add(t);
    };
    return b;
  };

  const ctx = {
    box, close, watch, cancelKeys,
    // The control for one setting. choice: 'select' or 'stepper'.
    field(item, { choice = 'stepper' } = {}) {
      const make = { range, toggle, key, action, choice: choice === 'select' ? select : stepper }[item.type];
      const node = make(item); node.dataset.setting = item.id; return node;
    },
    // One line explaining the current choice; null for settings that have none.
    note(item) {
      if (!item.options?.[0].note) return null;
      const p = el('span', { class: 'om-note' }); watch(() => { p.textContent = item.options[index(item)].note; }); return p;
    },
    step, index,
    closeButton(text = 'Close', extra = '') { return el('button', { type: 'button', class: 'om-close ' + extra, textContent: text, 'aria-label': 'Close options', onclick: close }); },
  };

  box.addEventListener('click', e => { if (e.target.closest('button, input, select')) cancelKeys(); }, true);
  box.addEventListener('keydown', e => {   // keep Tab inside the dialog
    if (e.key !== 'Tab') return;
    const all = [...box.querySelectorAll(FOCUSABLE)].filter(n => n.tabIndex >= 0 && n.checkVisibility({ visibilityProperty: true })), i = all.indexOf(document.activeElement);
    if (all.length && (e.shiftKey ? i <= 0 : i === all.length - 1)) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0).focus(); }
  });
  const off = onSetting(sync);
  const first = build(ctx);
  root.append(box); first?.focus();
  return close;
}

// The round tokens are the ones the game's board uses, cut from its sprite sheet.
const TOKENS = { sound: 'resSpriteSheet_0', visuals: 'resSpriteSheet_7', controls: 'resSpriteSheet_1', help: 'resSpriteSheet_2' };
const FALLBACK = ['resSpriteSheet_4', 'resSpriteSheet_3'];
const assets = new URL('../../assets/', import.meta.url);
let atlas;
const loadAtlas = () => atlas ||= fetch(new URL('atlas.json', assets)).then(r => r.json()).catch(() => null);
const token = name => {
  const i = el('i', { class: 'token', 'aria-hidden': 'true' });
  loadAtlas().then(a => {
    const f = a?.frames[name]; if (!f) return; const s = a.atlases[f.atlas];
    Object.assign(i.style, { backgroundImage: `url(${new URL(f.atlas, assets)})`, backgroundSize: `${s.w / f.w * 100}% ${s.h / f.h * 100}%`, backgroundPosition: `${f.x / (s.w - f.w) * 100}% ${f.y / (s.h - f.h) * 100}%` });
  });
  return i;
};

export const openOptions = (root, opts) => shell(root, opts, 'om-board', ctx => {
    const title = el('h2', { textContent: 'Options' });
    const back = el('button', { type: 'button', class: 'om-btn back', 'data-view': 'home', onclick: () => show(null) }, el('span', { textContent: 'Back' }));
    const name = (g, i) => TOKENS[g.id] || FALLBACK[i % FALLBACK.length];
    const picks = SCHEMA.map((g, i) => {
      return el('button', { type: 'button', class: 'tok', 'data-view': g.id, onclick: () => show(i) }, token(name(g, i)), el('strong', { textContent: g.label }));
    });
    const home = el('div', { class: 'home' }, ...picks);
    home.onkeydown = e => {
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return;
      e.preventDefault(); picks[(picks.indexOf(document.activeElement) + d + picks.length) % picks.length].focus();
    };
    const slab = item => item.type === 'action'
      ? el('div', { class: 'slab act' }, ctx.field(item))
      : el('div', { class: `slab ${item.type}` }, el('span', { class: 'label', textContent: item.label }), ctx.field(item), ctx.note(item));
    const pages = SCHEMA.map(g => el('div', { class: 'page om-scroll', hidden: true, role: 'group', 'aria-label': g.label }, el('div', { class: 'slabs' }, ...g.items.map(slab))));
    const badge = el('span', { class: 'badge' });
    let at = null;
    const show = i => {
      ctx.cancelKeys();
      const from = at; at = i;
      home.hidden = i !== null; back.hidden = i === null;
      pages.forEach((p, j) => { p.hidden = j !== i; p.scrollTop = 0; });
      title.textContent = i === null ? 'Options' : SCHEMA[i].label;
      badge.replaceChildren(...(i === null ? [] : [token(name(SCHEMA[i], i))]));
      (i === null ? picks[from] || picks[0] : back).focus();
    };
    back.hidden = true;
    ctx.box.append(el('div', { class: 'wall' }, el('header', {}, el('div', { class: 'left' }, back), el('div', { class: 'title' }, badge, title), el('div', { class: 'right' }, ctx.closeButton())), home, ...pages));
    return picks[0];
  });
