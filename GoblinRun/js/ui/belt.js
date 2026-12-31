// The Belt: everything on screen while you walk and fight. Fixed markup; update() touches only what changed.
import { $, $$, RARE, clamp, esc, ic, itemIc, itemTip, node, plural } from './dom.js';
import { drawMap } from './map.js';

const MOVES = { turnL: ['Turn left', 'turn:left'], fwd: ['Forward', 'move:fwd'], turnR: ['Turn right', 'turn:right'], left: ['Step left', 'move:strafeL'], back: ['Back', 'move:back'], right: ['Step right', 'move:strafeR'] };
const FX = [['strength', 'fxstr', 'Stronger'], ['immune', 'fxmag', 'Magic immune'], ['slow', 'fxslow', 'Slowed'], ['stunned', 'fxstun', 'Stunned']];
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const NTH = ['acts 1st', '2nd', '3rd', '4th'];
const num = v => Math.round(Number(v) || 0);

// The thing in the cell ahead, with the words for the button that uses it.
export function ahead(state) {
  if (!state || state.mode !== 'explore') return null;
  const p = state.player, [dx, dy] = STEP[p.d], t = state.floor.things.find(t => t.x === p.x + dx && t.y === p.y + dy);
  const label = t && { door: !t.open && 'Open door', chest: !t.open && 'Open chest', shop: 'Talk', camp: 'Rest', stairs: 'Go down', entrance: 'Leave the den' }[t.kind];
  return label ? { thing: t, label } : null;
}
// May this belt slot be used now? Gives '' or the reason why not.
export function itemBlock(state, actions, i) {
  const it = state.player.belt[i]; if (!it) return 'Empty slot.';
  if (it.type === 'smoke') return state.mode === 'combat' ? '' : 'Save it for a fight.';
  if (actions?.belt ? actions.belt[i] : actions?.drink !== false) return '';
  return it.type === 'health' && state.player.hp >= state.player.maxHp ? 'You are at full health.' : state.player.drank ? 'One drink per turn.' : 'Not now.';
}

export function createBelt(root, ctx) {
  const view = node(`<section class="view" aria-label="The dungeon"><div class="danger"></div><div class="plates"></div>
    <div class="top"><div class="queue" role="img"></div><div class="fxs"></div></div>
    <button class="minimap" data-do="open:map" aria-label="Open the map"><canvas aria-hidden="true"></canvas></button><div class="ahead"></div></section>`);
  const log = node('<button class="log" data-do="open:log" aria-label="Open the full log"><span class="old"></span><span class="new"></span></button>');
  const live = node('<p class="sr" role="status"></p>');
  const band = node(`<section class="band" aria-label="Your belt">
    <div class="stitch"><i></i></div>
    <button class="flask" data-tip="hp"><canvas width="24" height="26" aria-hidden="true"></canvas><b><span class="hp"></span><small>of <span class="max"></span></small></b></button>
    <div class="gear"><button data-tip="weapon"><i class="slot"></i><span>${ic('str', 2)}<b class="str"></b></span></button>
      <button data-tip="armour"><i class="slot"></i><span>${ic('spd', 2, '#f3e2b1')}<b class="spd"></b></span></button></div>
    <button class="buckle" data-tip="xp"><small>Level</small><b class="lvl"></b><small class="xpt"></small></button>
    <div class="pots" role="group" aria-label="Belt slots">${[0, 1, 2, 3, 4, 5].map(i => `<div class="ps" data-i="${i}"></div>`).join('')}</div>
    <div class="pouch"><button class="sys coin" data-tip="gold">${ic('gold', 3)}<b class="gold"></b></button><button class="sys" data-do="open:bag" aria-label="Open your bag">${ic('bag', 3)}</button><button class="sys" data-do="open:pause" aria-label="Menu">${ic('menu', 3)}</button></div>
    <div class="moves"></div></section>`);
  const canvas = $('#dungeon', root) || Object.assign(document.createElement('canvas'), { id: 'dungeon' });
  canvas.setAttribute('aria-hidden', 'true'); view.prepend(canvas); root.append(view, log, band, live);
  const plates = $('.plates', view), flaskCv = $('.flask canvas', band), miniCv = $('.minimap canvas', view);
  const pad = `<div class="pad" role="group" aria-label="Movement">${Object.entries(MOVES).map(([k, [w, d]]) => `<button class="mv" data-do="${d}" aria-label="${w}">${ic(k, 3, '#f3e2b1')}</button>`).join('')}</div>`;

  let S = null, A = null, shown = null, raf = 0;
  const text = (q, v, r = band) => { const e = $(q, r); v = String(v); if (e.textContent !== v) e.textContent = v; };
  const attr = (e, k, v) => { if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
  const { html } = ctx;

  /* flask: the level slides to its new value */
  const flask = v => {
    const g = flaskCv.getContext('2d'); g.clearRect(0, 0, 24, 26);
    const half = y => y < 3 ? 4 : y < 7 ? 3 : y < 11 ? 3 + (y - 6) * 1.8 : y > 22 ? 11 - (y - 22) * 1.6 : 11, top = 25 - (v > 0 ? Math.max(1, Math.round(v * 20)) : 0);
    for (let y = 0; y < 26; y++) {
      const w = Math.round(half(y)); g.fillStyle = y < 3 ? '#cc8e4c' : '#bec4bb'; g.fillRect(12 - w, y, w * 2, 1);
      if (y >= 3 && y < 25) { g.fillStyle = y >= top ? (y === top ? '#ff5036' : '#ae3737') : '#21110b'; g.fillRect(13 - w, y, w * 2 - 2, 1); }
    }
    g.fillStyle = '#f3e2b1'; g.fillRect(4, 13, 1, 5); g.fillRect(5, 11, 1, 2);
  };
  function pour(to) {
    if (shown === to) return; cancelAnimationFrame(raf);
    if (shown == null || ctx.settings.reducedMotion || document.hidden) return flask(shown = to);
    const from = shown, t0 = performance.now(); let last = -1;
    const step = now => { const t = clamp((now - t0) / 350); shown = t < 1 ? from + (to - from) * (1 - (1 - t) ** 3) : to; const k = Math.round(shown * 20); if (k !== last || t === 1) { flask(shown); last = k; } if (t < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }

  /* name plates follow the goblins */
  let follow = 0; const at = new Map();
  function place() {
    const V = view.getBoundingClientRect(), list = [];
    for (const e of plates.children) {
      const b = ctx.viewBox(e._id); if (!b) { if (at.get(e) !== '-') { e.style.visibility = 'hidden'; at.set(e, '-'); } continue; }
      if (!e._w || e._W !== V.width) { e._w = e.offsetWidth; e._h = e.offsetHeight; e._W = V.width; } // measured once per content or size
      list.push({ e, w: e._w, h: e._h, x: b.x - V.left + b.w / 2 - e._w / 2, y: b.y - V.top - e._h - 6 });
    }
    list.sort((a, b) => a.x - b.x); const gap = 4, total = list.reduce((n, p) => n + p.w + gap, 0);
    if (total <= V.width - 4) { // room in one row: push apart sideways
      let x = 4; for (const p of list) { p.x = Math.max(p.x, x); x = p.x + p.w + gap; }
      x = V.width - 4; for (const p of [...list].reverse()) { p.x = Math.min(p.x, x - p.w); x = p.x - gap; }
    } else list.forEach((p, i) => { p.x = clamp(p.x, 4, V.width - p.w - 4); if (i % 2) p.y -= p.h + gap; });
    const topEdge = $('.top', view).offsetHeight + 12;
    for (const p of list) { const y = Math.max(p.y, total > V.width - 4 && p.y < topEdge ? topEdge : Math.min(topEdge, V.height - p.h - 4));
      const pos = `translate(${Math.round(p.x)}px,${Math.round(y)}px)`; if (at.get(p.e) !== pos) { p.e.style.transform = pos; p.e.style.visibility = ''; at.set(p.e, pos); } }
  }
  const loop = () => { if (!S || S.mode !== 'combat') { follow = 0; return; } if (!document.hidden && !ctx.covered()) place(); follow = requestAnimationFrame(loop); };

  function fight(order) {
    const pack = S.combat && S.floor.packs.find(p => p.id === S.combat.packId), gobs = S.mode === 'combat' && pack ? pack.gobs : [];
    const rank = [...new Set((order || []).map(o => o.who).filter(w => w !== 'player'))];
    const alive = gobs.filter(g => g.alive), keep = new Set(alive.map(g => String(g.id)));
    for (const e of [...plates.children]) if (!keep.has(e.dataset.gob)) { at.delete(e); e.remove(); }
    for (const g of alive) {
      let e = $$('.plate', plates).find(e => e.dataset.gob === String(g.id));
      if (!e) { e = node(`<button class="plate" data-gob="${esc(g.id)}" data-do="attack:${esc(g.id)}"></button>`); e._id = g.id; e.style.visibility = 'hidden'; plates.append(e); } // _id keeps the engine's own type, the view looks it up in a Map
      const n = rank.indexOf(g.id), when = g.stunned > 0 ? 'stunned' : g.windup && g.kind === 'King' ? 'winds up!' : NTH[n] || 'waits', king = g.kind === 'King';
      e.className = `plate${n === 0 && !g.stunned ? ' next' : ''}${king ? ' king' : ''}`;
      attr(e, 'aria-label', `Attack the level ${g.level} ${king ? 'Goblin King' : g.kind + ' goblin'}, ${num(g.hp)} of ${num(g.maxHp)} health, ${when}`);
      if (html(e, `<b>L${g.level} ${king ? 'Goblin King' : esc(g.kind)}</b><span class="mini"><i style="--v:${clamp(g.hp / g.maxHp)}"></i></span><small><span>${num(g.hp)} hp</span><span class="when">${when.replace("acts ", "<i>acts </i>")}</span></small>`)) e._w = 0;
    }
    const by = Object.fromEntries(gobs.map(g => [g.id, g])), q = $('.queue', view), seq = S.mode === 'combat' ? (order || []).slice(0, 7) : [];
    html(q, !seq.length ? '' : `<span class="qh">Turn order</span>` + seq.map(({ who }) => { const g = by[who], a = g && ctx.describe(g);
      return who === 'player' ? `<span class="q you">${ic('you', 2, '#21110b')}</span>` : g ? `<span class="q">${ic(a.spr, 2, a.tint)}</span>` : ''; }).join(''));
    attr(q, 'aria-label', seq.length ? 'Turn order: ' + seq.map(({ who }) => who === 'player' ? 'you' : by[who]?.kind).join(', ') : '');
    if (alive.length) { place(); if (!follow) follow = requestAnimationFrame(loop); }
  }

  function moves() {
    if (S.mode !== 'combat') return pad;
    const r = A?.run || {}, b = A?.bribe || {}, pct = r.chance == null ? '' : `${Math.round(r.chance <= 1 ? r.chance * 100 : r.chance)}%`;
    const one = (k, label, big, ok, tip) => ok === false ? `<p class="esc no" data-tip="${tip}"><b>${label}</b><small>${big}</small></p>` : `<button class="esc" data-do="${k}" data-tip="${tip}"><b>${label}</b><small>${big}</small></button>`;
    return `<div class="flee" role="group" aria-label="Get away">${r.ok === false && !pct ? '' : one('run', 'Run', `${pct} chance`, r.ok, 'run')}${b.cost == null ? '' : one('bribe', 'Drop gold', b.ok === false ? `needs ${b.cost}` : `costs ${b.cost}`, b.ok, 'bribe')}</div>`;
  }

  return {
    canvas, view, place, flask: () => shown,
    log(lines) { const [a, b] = lines.slice(-2).length > 1 ? lines.slice(-2) : [null, lines[lines.length - 1]];
      for (const [q, l] of [['.old', a], ['.new', b]]) { const e = $(q, log); e.textContent = l ? l.text : ''; e.className = q.slice(1) + ' ' + (l?.kind || ''); }
      log.classList.remove('long'); const n = $('.new', log); if (n.scrollWidth > n.clientWidth) log.classList.add('long'); // a long line takes both rows
      live.textContent = b ? b.text : ''; },
    update(state, actions, order) {
      S = state; A = actions; const p = S.player, low = p.hp <= p.maxHp * .25;
      root.classList.toggle('fighting', S.mode === 'combat'); root.classList.toggle('low', low);
      text('.hp', Math.max(0, num(p.hp))); text('.max', num(p.maxHp)); text('.str', num(p.damage ?? p.str)); text('.spd', num(p.speed)); text('.lvl', p.level); text('.xpt', `${num(p.xp)}/${num(p.xpNext)}`); text('.gold', num(p.gold));
      pour(clamp(p.hp / p.maxHp)); $('.stitch i', band).style.setProperty('--v', clamp(p.xp / p.xpNext));
      attr($('.flask', band), 'aria-label', `Health ${num(p.hp)} of ${num(p.maxHp)}`); attr($('.coin', band), 'aria-label', `${num(p.gold)} gold`); attr($('.buckle', band), 'aria-label', `Level ${p.level}, ${num(p.xp)} of ${num(p.xpNext)} experience`);
      const [w, a] = $$('.gear button', band), W = p.weapon && ctx.describe(p.weapon), R = p.armour && ctx.describe(p.armour);
      html($('.slot', w), W ? itemIc(W, 5) : ic('fist', 5, '#cc8e4c')); html($('.slot', a), R ? itemIc(R, 5) : ic('bare', 5, '#714e34'));
      for (const [b, d] of [[w, W], [a, R]]) { b.dataset.rare = d ? d.rare || 0 : 0; }
      attr(w, 'aria-label', `${W ? W.name : 'Bare fists'}, damage ${num(p.damage ?? p.str)}`); attr(a, 'aria-label', `${R ? R.name : 'No armour'}, speed ${num(p.speed)}`); $('.spd', band).classList.toggle('bad', !!p.fx?.slow);
      $$('.ps', band).forEach((e, i) => { const it = p.belt[i], d = it && ctx.describe(it), no = it && itemBlock(S, A, i);
        html(e, d ? `<button class="pot${no ? ' wait' : ''}" data-rare="${d.rare || 0}" data-do="item:${i}" data-tip="belt:${i}" aria-label="${it.type === 'smoke' ? 'Throw' : 'Drink'} ${esc(d.name)}${no ? '. ' + no : ''}">${itemIc(d, 5)}<u style="background:${RARE[d.rare || 0]}"></u>${d.rare >= 3 ? '<i class="glint"></i>' : ''}</button>` : '<span class="pot empty"></span>'); });
      html($('.fxs', view), FX.filter(([k]) => p.fx?.[k]).map(([k, art, name]) => `<button class="fx" data-tip="fx:${k}" aria-label="${name}, ${plural(p.fx[k], 'turn')} left">${ic(art, 3)}<b>${p.fx[k]}</b></button>`).join(''));
      html($('.moves', band), moves());
      const h = ahead(S); html($('.ahead', view), h ? `<button class="use" data-do="use">${ic({ door: 'door', chest: 'chest', shop: 'shop', camp: 'camp', stairs: 'stairs', entrance: 'doorOpen' }[h.thing.kind], 3)}<b>${h.label}</b></button>` : '');
      drawMap(miniCv, S, 7); fight(order);
    },
    tip(key) {
      if (!S) return ''; const p = S.player, [k, i] = key.split(':'), H = (t, ...ps) => `<b>${t}</b>${ps.filter(Boolean).map(x => `<p>${x}</p>`).join('')}`;
      switch (k) {
        case 'hp': return H('Health', `${num(p.hp)} of ${num(p.maxHp)}. At zero you join the bones.`);
        case 'weapon': return p.weapon ? itemTip(ctx.describe(p.weapon), `Each hit does ${num(p.damage)} damage.`) : H('Bare fists', `Each hit does ${num(p.damage)} damage.`);
        case 'armour': return p.armour ? itemTip(ctx.describe(p.armour), `Your speed is ${num(p.speed)}.${p.fx?.slow ? ' Halved by a slow spell.' : ''}`) : H('No armour', `Your speed is ${num(p.speed)}. Faster means more turns.`);
        case 'xp': return H(`Level ${p.level}`, `${num(p.xp)} of ${num(p.xpNext)} experience to the next level.`);
        case 'gold': return H(plural(num(p.gold), 'gold coin'), 'Goblin shops take it. So do goblins, if you drop some and leave.');
        case 'belt': { const it = p.belt[i]; if (!it) return ''; const no = itemBlock(S, A, i); return itemTip(ctx.describe(it), no || (it.type === 'smoke' ? 'Tap to throw.' : 'Tap to drink.')); }
        case 'run': return H('Run', 'If you get away, the goblins stay behind. If not, you lose your turn.');
        case 'bribe': return H('Drop gold', A?.bribe?.ok === false ? (A.bribe.why || `You need ${A.bribe.cost} gold.`) : 'They fight over the coins and you slip away. Always works.');
        case 'fx': { const n = p.fx?.[i], left = plural(n, 'more turn'); return H(FX.find(f => f[0] === i)[2], { strength: `You hit harder for ${left}.`, immune: `Spells do nothing for ${left}.`, slow: `Your speed is halved for ${left}.`, stunned: `You cannot act for ${left}.` }[i]); }
      } return '';
    },
  };
}
