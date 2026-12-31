// What each menu screen says and offers. Every function returns plain HTML per region; journal.js puts it on the page.
// A book screen gives { title, left, right }, a card screen { title, cards:true, head, story, hand, detail, acts }.
import { RARE, comparison, esc, heading, ic, itemIc, itemTip, plural, statRows } from './dom.js';
import { itemBlock } from './belt.js';
import { LEGEND, drawMap, markUrl } from './map.js';

export const glint = r => r >= 3 ? '<i class="glint"></i>' : '';
const num = v => Math.round(Number(v) || 0);
const PAPER = '#4e374e';
const ZONE = { grey: 'the stone halls', red: 'the red halls', tan: 'the old tunnels' };
const LEVELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export function createScreens(ctx) {
  const U = { sel: '', armed: '', tab: 'buy', pick: 0, loot: 0, say: '' };
  const st = () => ctx.state, P = () => ctx.state.player, D = it => ctx.describe(it);
  const stock = () => st().pending?.items || st().pending?.stock || [], priceOf = i => st().pending?.prices?.[i] ?? stock()[i]?.value ?? 0, sellOf = it => it.sell ?? Math.floor((it.value ?? 0) / 4);

  /* parts */
  const btn = (c, cls) => `<button class="b ${cls}${c.main ? ' pri' : ''}" data-do="${c.do}"${c.tip ? ` data-tip="${c.tip}"` : ''}${c.pressed != null ? ` aria-pressed="${c.pressed}"` : ''}${c.rare != null ? ` data-rare="${c.rare}"` : ''}>${c.pic || ''}<span class="lb"><b>${c.label}</b>${c.note ? `<small>${c.note}</small>` : ''}</span>${c.dots ? '<i class="dots"></i>' : ''}${c.tag ? `<span class="tag">${c.tag}</span>` : ''}${c.rare ? glint(c.rare) : ''}</button>`;
  const toc = list => `<div class="toc">${list.filter(Boolean).map((c, i) => btn({ ...c, pic: ic(c.spr, 3, c.tint, 'dark'), dots: true, tag: c.tag || String(i + 1) }, 'ln')).join('')}</div>`;
  const ribbon = (d, label) => `<div class="acts">${btn({ do: d, label }, 'rib')}</div>`;
  const plate = (key, tint = PAPER) => `<div class="plate">${ic(key, 9, tint)}</div>`;
  const tx = (...l) => l.filter(Boolean).map(t => `<p class="tx">${t}</p>`).join('');
  const stats = l => `<dl class="stats">${l.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
  const say = () => `<p class="say" role="status">${esc(U.say)}</p>`;
  const purse = () => `<p class="gold">${ic('gold', 2, null, 'dark')}<span>${num(P().gold)} gold</span></p>`;
  const act = (d, label, main) => btn({ do: d, label, main }, 'act');
  const cell = (it, key, on, empty = 'Empty') => { if (!it) return `<span class="cell none" role="img" aria-label="${empty}"></span>`; const d = D(it);
    return `<button class="cell" data-do="sel:${key}" data-tip="item:${key}" data-rare="${d.rare || 0}" aria-pressed="${on}" aria-label="${esc(d.name)}">${itemIc(d, 4)}<u style="background:${RARE[d.rare || 0]}"></u>${glint(d.rare)}</button>`; };
  const worn = it => it.cat === 'w' ? P().weapon : it.cat === 'a' ? P().armour : null;
  const versus = (it, words) => it.cat === 'c' ? '' : comparison(ctx.compare(st(), it), D, words);

  const at = key => { const [k, i] = String(key).split(':'), p = P(), q = st().pending || {};
    return { w: p.weapon, a: p.armour, belt: p.belt[i], pack: p.pack[i], loot: q.items?.[i], stock: stock()[i] }[k] || null; };
  const owned = () => { const p = P(); return [p.weapon && 'w', p.armour && 'a', ...p.belt.map((x, i) => x && 'belt:' + i), ...p.pack.map((x, i) => x && 'pack:' + i)].filter(Boolean); };
  const drop = key => st().mode === 'combat' ? '' : U.armed === key ? act('drop:' + key, 'Yes, drop it', true) + act('arm:', 'Keep it') : act('arm:' + key, 'Drop');

  const ending = (title, s, lines, pic, again) => ({ title,
    left: heading(title) + pic + tx(...lines),
    right: stats([['Score', num(s.score)], ['Floor reached', s.floor ?? '-'], ['Level', s.level ?? '-'], ['Goblins slain', num(s.slain)], ['Rooms', num(s.rooms)], ['Gold', num(s.gold)]]) +
      toc([{ do: 'again', label: again, spr: 'den', main: true }, { do: 'home', label: 'Main menu', spr: 'left' }]) });

  const S = {
    main: ({ saved } = {}) => ({ title: 'GOBLIN RUN',
      left: heading('GOBLIN RUN', { big: true }) + `<div class="plate chase">${ic('you', 8, '#714e34')}${ic('goblin', 8, PAPER)}</div>` + tx('You enter a goblin den. Time to clear them out. See how far you can get.'),
      right: toc([saved && { do: 'continue', label: 'Continue', note: `Floor ${saved.floor}, level ${saved.level}`, spr: 'right', main: true },
        { do: 'new', label: saved ? 'New run' : 'Enter the den', note: `Difficulty: ${LEVELS[ctx.settings.difficulty]}`, spr: 'den', main: !saved }, { do: 'open:options', label: 'Options', spr: 'menu' }, { do: 'open:credits', label: 'Credits', spr: ['misc', 3, 4] }]) }),

    options: () => { const s = ctx.settings;
      const range = (k, label) => `<div class="ctl"><label class="cn" for="c-${k}">${label}</label><span class="rg"><input type="range" min="0" max="10" id="c-${k}" data-range="${k}" value="${s[k]}" style="--v:${s[k] * 10}%"><output>${s[k]}</output></span></div>`;
      const pick = (k, label, of, note = '') => `<div class="ctl"><span class="cn" id="n-${k}">${label}${note ? `<small>${note}</small>` : ''}</span><span class="seg" role="group" aria-labelledby="n-${k}">${of.map(([v, w]) => `<button data-do="opt:${k}:${v}" aria-pressed="${s[k] === v}">${w}</button>`).join('')}</span></div>`;
      return { title: 'OPTIONS', left: heading('OPTIONS') + plate('menu') + tx('Changes are kept right away.'),
        right: range('music', 'Music volume') + range('effects', 'Effects volume') + pick('shake', 'Screen shake', [[0, 'Off'], [1, 'Subtle'], [2, 'Full']]) + pick('textSize', 'Text size', [[0, 'Small'], [1, 'Medium'], [2, 'Large']]) +
          pick('difficulty', 'Difficulty', Object.entries(LEVELS), ctx.inRun ? 'From the next run' : '') +
          `<div class="ctl"><span class="cn" id="n-rm">Reduced motion</span><button class="sw" role="switch" data-do="opt:reducedMotion:${!s.reducedMotion}" data-k="rm" aria-checked="${s.reducedMotion}" aria-labelledby="n-rm"><i></i><span>${s.reducedMotion ? 'On' : 'Off'}</span></button></div>` + ribbon('back', 'Back') }; },

    credits: () => { const link = u => `<span class="nb">(<a href="${u}" target="_blank" rel="noopener">${u}</a>)</span>`;
      return { title: 'CREDITS', left: heading('CREDITS') + plate(['misc', 3, 4]),
        right: ['A game originally programmed by the human MoistApps', 'Updated for web by Claude Opus 5.6', `Visuals by VEXED ${link('https://v3x3d.itch.io/')}`, `Audio by KENNY ${link('https://kenney.nl/')}`].map(t => `<p class="cr">${t}</p>`).join('') + ribbon('back', 'Back') }; },

    pause: () => ({ title: 'PAUSED', left: heading('PAUSED') + plate(['icons', 0, 6]) + tx('The goblins are waiting politely.') + stats([['Floor', `${st().floor.n} of 3`], ['Goblins slain', num(st().slain)]]),
      right: toc([{ do: 'back', label: 'Resume', spr: 'right', main: true }, { do: 'open:bag', label: 'Bag', spr: 'bag' }, { do: 'open:map', label: 'Map', spr: ['misc', 3, 4] }, { do: 'open:options', label: 'Options', spr: 'menu' },
        { do: 'quit', label: 'Save and quit', spr: 'left' }, { do: 'open:confirm:abandon', label: 'Abandon run', spr: 'skull' }]) }),

    confirm: ({ kind } = {}) => { const c = {
      escape: ['LEAVE THE DEN', 'Run back the way you came? The run ends here. You keep your score, but the Goblin King keeps his den.', 'escape', 'Leave the den', 'Stay', 'doorOpen'],
      abandon: ['ABANDON RUN', 'Give up this run? It is lost for good, and so is its score.', 'abandon', 'Abandon run', 'Keep playing', 'skull'],
      fresh: ['NEW RUN', 'Start again from the entrance? Your saved run will be lost.', 'new!', 'Start a new run', 'Keep the saved run', 'den'] }[kind || 'escape'];
      return { title: c[0], left: heading(c[0]) + plate(c[5]), right: `<p class="tx ask">${c[1]}</p>` + toc([{ do: c[2], label: c[3], spr: c[5] }, { do: 'back', label: c[4], spr: 'left', main: true }]) }; },

    bag: () => { const p = P(), all = owned(); if (!at(U.sel)) U.sel = all[0] || '';
      const it = at(U.sel), d = it && D(it), [from, i] = U.sel.split(':');
      let acts = '', why = '';
      if (it && from === 'belt') { why = itemBlock(st(), ctx.actions, i); acts = (why ? '' : act(`use:${i}`, it.type === 'smoke' ? 'Throw' : 'Drink', true)) + drop(U.sel); }
      if (it && from === 'pack') { why = st().mode === 'combat' ? 'Switching takes your turn.' : ''; } if (it && from === 'pack') acts = act(`equip:pack:${i}`, it.cat === 'w' ? 'Wield it' : 'Wear it', true) + drop(U.sel);
      if (it && (from === 'w' || from === 'a')) { const full = p.pack.every(Boolean), fight = st().mode === 'combat'; why = full && !fight ? 'Your backpack is full, so this stays on.' : ''; acts = (full || fight ? '' : act(`unequip:${from}`, from === 'w' ? 'Put away' : 'Take off')) + drop(U.sel); }
      const group = (label, cells) => `<section class="grp"><h2>${label}</h2><div class="cells">${cells}</div></section>`;
      return { title: 'YOUR BAG',
        left: heading('YOUR BAG') + `<section class="det">${d ? `<div class="big" data-rare="${d.rare || 0}">${itemIc(d, 7)}${glint(d.rare)}</div><h2>${esc(d.name)}</h2><p>${esc(d.desc)}</p>${from === 'pack' ? versus(it, ['In use', 'This one']) : statRows(d)}${why ? `<p class="why">${why}</p>` : ''}<div class="da">${acts}</div>` : '<p>Bare fists, bare chest, empty bag.</p>'}</section>`,
        right: purse() + '<div class="groups">' + group('In use', cell(p.weapon, 'w', U.sel === 'w', 'Bare fists') + cell(p.armour, 'a', U.sel === 'a', 'No armour')) + group('Belt', p.belt.map((x, i) => cell(x, 'belt:' + i, U.sel === 'belt:' + i)).join('')) + group('Backpack', p.pack.map((x, i) => cell(x, 'pack:' + i, U.sel === 'pack:' + i)).join('')) + '</div>' + say() + ribbon('back', 'Close bag') }; },

    loot: () => { const q = st().pending || {}, items = (q.items || []).map((x, i) => [x, i]).filter(x => x[0]); if (!at('loot:' + U.loot)) U.loot = items[0]?.[1] ?? 0;
      const it = at('loot:' + U.loot), d = it && D(it), room = it && (it.cat === 'c' ? P().belt : P().pack).some(x => !x), n = items.length;
      return { title: 'TREASURE',
        left: heading('TREASURE') + (d ? `<div class="big${n > 1 ? ' also' : ''}" data-rare="${d.rare || 0}">${itemIc(d, 9)}${glint(d.rare)}</div><h2 class="nm">${esc(d.name)}</h2><p>${esc(d.desc)}</p>` : plate('chest')) + tx(q.gold != null && `You find ${plural(num(q.gold), 'gold coin')}.`, n ? '' : 'There are no more items here.'),
        right: (n > 1 ? `<div class="cells mid">${items.map(([x, i]) => cell(x, 'loot:' + i, i === U.loot)).join('')}</div>` : '') +
          (d ? (it.cat === 'c' ? statRows(d) : versus(it)) + (room ? '' : `<p class="why">Your ${it.cat === 'c' ? 'belt' : 'backpack'} is full. Make room to take it.</p>`) +
            `<div class="da">${it.cat !== 'c' ? act(`equip:loot:${U.loot}`, it.cat === 'w' ? 'Wield it now' : 'Wear it now', true) : ''}${room ? act('take:' + U.loot, it.cat === 'c' ? 'Put on belt' : 'Put in backpack', it.cat === 'c') : ''}${act('open:bag', 'Open bag')}</div>` : '') + say() + ribbon('leave', n ? 'Leave the rest' : 'Move on') }; },

    rest: () => { const p = P(), rested = st().pending?.free === false, full = p.hp >= p.maxHp;
      return { title: 'CAMP', left: heading('CAMP') + `<div class="plate fire">${ic('camp', 9)}</div>` + tx('You find a nice place to rest.'),
        right: `<p class="life"><span>Health</span><span class="ink"><i style="--v:${Math.min(1, p.hp / p.maxHp)}"></i></span><b>${num(p.hp)} of ${num(p.maxHp)}</b></p>` +
          (full ? tx('You are at full health.') : rested ? tx('The fire has burned down. You have already rested here.') : toc([{ do: 'rest', label: 'Sit by the fire', spr: 'camp', tag: `+${num(ctx.actions?.heal)} health`, main: true }])) + say() + ribbon('leave', 'Move on') }; },

    map: () => { const f = st().floor, cv = document.createElement('canvas'); drawMap(cv, st(), 14);
      return { title: 'MAP', left: `<div class="chart" role="img" aria-label="Map of the rooms you have seen" style="aspect-ratio:${cv.width}/${cv.height};background-image:url(${cv.toDataURL()})"></div>`,
        right: heading('MAP') + tx(`Floor ${f.n} of 3, ${ZONE[f.zone] || 'the den'}. ${f.n === 3 ? 'The Goblin King is down here.' : 'Find the stairs down.'}`) + `<ul class="legend">${LEGEND.map(([w, k]) => `<li><i class="ic" style="--s:3;background-image:url(${markUrl(k, true)})"></i>${w}</li>`).join('')}</ul>` + ribbon('back', 'Back') }; },

    log: () => ({ title: 'STORY SO FAR', left: heading('STORY SO FAR') + plate(['misc', 3, 4]) + tx('The newest line is at the bottom.'),
      right: `<div class="full" tabindex="0" role="log" aria-label="All messages">${ctx.lines.length ? ctx.lines.map(l => `<p class="${l.kind || ''}">${esc(l.text)}</p>`).join('') : '<p>Nothing has happened yet.</p>'}</div>` + ribbon('back', 'Back') }),

    won: s => ending('THE DEN FALLS', s, ['The Goblin King drops, and his crown rolls to your feet. His goblins look at it, then at you, and run.', 'You walk out into the daylight.'], `<div class="plate">${ic('crown', 9, '#a26134')}</div>`, 'Play again'),
    escaped: s => ending('ESCAPED', s, ['You run back the way you came. You escape the goblin cave.'], `<div class="plate chase">${ic('you', 9, '#714e34')}</div>`, 'Play again'),
    over: s => ending('GAME OVER', s, [killer(s.killer), 'Your bones are added to the pile of other adventurers. Maybe in the next life you will get farther.'], `<div class="plate">${ic('bones', 9, '#ae3737')}</div>`, 'Try again'),

    level: () => { const n = { agl: 5, hth: 10, str: 5, ...(st().pending?.gains || {}) }, p = P();
      const card = (k, label, note, now) => btn({ do: 'level:' + k, label, note: `${note}<span class="now">${now} <i>to</i> ${now + n[k]}</span>`, pic: `<span class="pic">${ic(k, 7)}</span>`, tag: '+' + n[k] }, 'card');
      return { title: 'LEVEL UP', cards: true, head: heading('LEVEL UP', { desk: true }), story: `<div class="card story">${ic('star', 4, null, 'dark')}<div>${tx(`You have leveled up! Level ${p.level - ((st().pending?.left || 1) - 1)} is yours. Choose what grows.`)}</div></div>`,
        hand: `<div class="hand n3">${card('agl', 'Agility', 'Act before the goblins do.', num(p.agl))}${card('hth', 'Max health', 'Survive more hits.', num(p.maxHp))}${card('str', 'Strength', 'Every blow does more.', num(p.str))}</div>`, detail: '', acts: '' }; },

    shop: () => { const p = P(), buy = U.tab === 'buy', keys = buy ? stock().map((x, i) => x && 'stock:' + i).filter(Boolean) : owned().filter(k => k !== 'w' && k !== 'a'); // what you wear is not for sale
      if (!keys.includes(U.pick)) U.pick = keys[0] || ''; const it = at(U.pick), d = it && D(it), [from, i] = String(U.pick).split(':');
      const cards = keys.map(k => { const x = at(k), e = D(x); return `<button class="b card${buy ? '' : ' sm'}" data-do="pick:${k}" data-tip="item:${k}" data-rare="${e.rare || 0}" aria-pressed="${k === U.pick}"${buy ? '' : ` aria-label="${esc(e.name)}, ${sellOf(x)} gold"`}><span class="pic">${itemIc(e, buy ? 6 : 4)}</span>${buy ? `<span class="lb"><b>${esc(e.name)}</b></span>` : ''}<span class="tag">${buy ? priceOf(k.split(':')[1]) : sellOf(x)}<i> gold</i></span>${glint(e.rare)}</button>`; }).join('');
      let acts = '', why = '';
      if (it && buy) { const cost = priceOf(i), short = cost - num(p.gold), room = (it.cat === 'c' ? p.belt : p.pack).some(x => !x), bare = it.cat === 'w' ? !p.weapon : it.cat === 'a' && !p.armour;
        if (short > 0) why = `You need ${short} more gold.`;
        else { if (!room) why = `Your ${it.cat === 'c' ? 'belt' : 'backpack'} is full.`; acts = (it.cat !== 'c' && (room || bare) ? act(`equip:stock:${i}`, it.cat === 'w' ? 'Buy and wield' : 'Buy and wear', true) : '') + (room ? act('buy:' + i, 'Buy', it.cat === 'c') : ''); } }
      if (it && !buy) acts = act('sell:' + U.pick, `Sell for ${sellOf(it)} gold`, true);
      const line = !keys.length ? (buy ? 'There are no more items for sale.' : 'You have nothing to sell. What you wear and wield stays with you.') : buy ? 'You find a friendly goblin, he seems to have a shop.' : 'The goblin rubs his hands. What will you part with?';
      return { title: 'GOBLIN SHOP', cards: true, head: heading('GOBLIN SHOP', { desk: true }),
        story: `<div class="card story">${ic('shop', 4, '#4dd464', 'dark')}<div role="status">${tx(esc(U.say) || line)}</div>${purse()}</div>`,
        hand: `<div class="hand ${buy ? 'n3' : 'many'}">${cards}</div>`,
        detail: d ? `<div class="card det2"><div class="info"><h2>${esc(d.name)}</h2><p>${esc(d.desc)}</p>${why ? `<p class="why">${why}</p>` : ''}<div class="da">${acts}</div></div>${it.cat === 'c' || from === 'w' || from === 'a' ? statRows({ rows: d.rows.filter(r => r[0] !== 'Value') }) : versus(it, ['In use', buy ? 'For sale' : 'This one'])}</div>` : '',
        acts: btn({ do: 'leave', label: 'Leave' }, 'rib') + btn({ do: 'tab:' + (buy ? 'sell' : 'buy'), label: buy ? 'Sell something' : 'Buy instead' }, 'rib') }; },
  };
  return { S, U, at, tip: key => { const it = at(key); return it ? itemTip(D(it)) : ''; } };
}
function killer(k) {
  if (!k) return '';
  return k === 'King' ? 'The Goblin King strikes you with a final blow.' : `The ${esc(k)} one strikes you with a final blow.`;
}
