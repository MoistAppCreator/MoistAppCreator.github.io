import * as D from './data.js';
import { hashSeed, int, pick } from './rng.js';
import { compare, describe, makeItem, refresh, rollItem, sellPrice } from './items.js';
import { DIRS, isOpen, makeFloor, packAt, reveal, sees, thingAt, blocks, walkable, flood, distAt } from './floor.js';
import { attack, afterPlayer, bribe, bribeCost, heal, living, openPending, packOf, run, runChance, say, smoke, startFight, tickEffects, turnOrder } from './combat.js';

export { compare, describe, sellPrice, turnOrder };

export function newRun({ seed = 1, difficulty = 'normal', start = {} } = {}) {
  if (!D.DIFFICULTY[difficulty]) difficulty = 'normal';
  const s = { v: 1, seed, rng: hashSeed(seed), difficulty, mode: 'explore', ending: null, floor: null, player: null, combat: null, pending: null,
    slain: 0, roomsSeen: 0, steps: 0, killer: null, nextId: 1, prev: { x: 0, y: 0 } };
  const P = D.PLAYER;
  const p = s.player = { x: 0, y: 0, d: 0, hp: P.hp, maxHp: P.hp, level: 1, xp: 0, xpNext: P.xpNext, agl: P.agl, str: P.str, gold: P.gold,
    weapon: makeItem(s, 'w', start.weapon || pick(s, Object.keys(D.WEAPONS)), 0), armour: start.armour ? makeItem(s, 'a', start.armour, 0) : null,
    belt: Array(D.BELT).fill(null), pack: Array(D.PACK).fill(null), fx: { strength: 0, immune: 0, slow: 0, stunned: 0 }, boost: 0, drank: false, speed: 0, damage: 0 };
  p.belt[0] = makeItem(s, 'c', pick(s, ['health', 'strength', 'immune']), 0);
  refresh(p);
  enterFloor(s, 1);
  return s;
}
function enterFloor(s, n) {
  const { floor, at } = makeFloor(s, n);
  s.floor = floor;
  Object.assign(s.player, at);
  s.prev = { x: at.x, y: at.y };
  look(s);
}
function look(s) {
  const p = s.player;
  reveal(s.floor, p.x, p.y);
  const r = s.floor.rooms.find((q) => p.x >= q.x && p.x < q.x + q.w && p.y >= q.y && p.y < q.y + q.h);
  if (r && !r.seen) { r.seen = true; s.roomsSeen++; }
}

// ---- helpers -----------------------------------------------------------
const NO = (why, ...before) => [...before, { t: 'refused', why }];
const at = (list, i) => (Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : null);
const ahead = (p, turn = 0) => { const [x, y] = DIRS[(p.d + turn) % 4]; return { x: p.x + x, y: p.y + y }; };
const MOVES = { fwd: 0, strafeR: 1, back: 2, strafeL: 3 };
const CALM = ['explore', 'loot', 'shop', 'rest'];
const stash = (p, item) => { const list = item.cat === 'c' ? p.belt : p.pack, i = list.indexOf(null); if (i < 0) return false; list[i] = item; return true; };
const POOR = 'You do not have enough gold to afford that.';
const FULL = { belt: 'Your belt is full.', pack: 'Your backpack is full.' };
const noRoom = (item) => { const where = item.cat === 'c' ? 'belt' : 'pack'; return NO(FULL[where], { t: 'full', where }); };
const hasRoom = (p, item) => (item.cat === 'c' ? p.belt : p.pack).includes(null);
const faced = (s) => { const c = ahead(s.player), t = thingAt(s.floor, c.x, c.y); return t && blocks(t) ? t : null; };
// Health a campfire gives: a share of max health set by the difficulty.
const restHeal = (s) => Math.min(s.player.maxHp - s.player.hp, Math.max(1, Math.round(s.player.maxHp * D.DIFFICULTY[s.difficulty].rest / 100)));
const canMove = (s, k) => { const c = ahead(s.player, MOVES[k]); return walkable(s.floor, c.x, c.y); };
const itemUsable = (s, it) => !!it && (it.type === 'smoke' ? s.mode === 'combat' : (s.mode === 'combat' ? !s.player.drank : CALM.includes(s.mode)) && !(it.type === 'health' && s.player.hp >= s.player.maxHp));

export function actions(s) {
  const m = s.mode, p = s.player, ex = m === 'explore', fight = m === 'combat', q = s.pending, t = ex ? faced(s) : null, belt = p.belt.map((i) => itemUsable(s, i));
  return {
    move: { fwd: ex && canMove(s, 'fwd'), back: ex && canMove(s, 'back'), left: ex, right: ex, strafeL: ex && canMove(s, 'strafeL'), strafeR: ex && canMove(s, 'strafeR') },
    use: t ? { id: t.id, kind: t.kind } : null,
    attack: fight ? living(packOf(s)).map((g) => g.id) : [],
    run: fight ? { ok: true, chance: runChance(s) } : { ok: false, chance: 0 },
    bribe: fight ? { ok: p.gold >= bribeCost(s), cost: bribeCost(s) } : { ok: false, cost: 0 },
    drink: belt.some((ok, i) => ok && p.belt[i].type !== 'smoke'),
    belt,
    equip: fight || CALM.includes(m),
    take: m === 'loot' ? q.items.map((i) => hasRoom(p, i)) : [],
    buy: m === 'shop' ? q.items.map((i, k) => ({ ok: p.gold >= q.prices[k] && hasRoom(p, i), price: q.prices[k] })) : [],
    sell: m === 'shop',
    rest: m === 'rest' && q.free,
    heal: m === 'rest' && q.free ? restHeal(s) : 0,
    levelup: m === 'level',
    leave: ['loot', 'shop', 'rest'].includes(m),
    escape: !!t && t.kind === 'entrance',
  };
}

export function summary(s) {
  const p = s.player, S = D.SCORE;
  return { ending: s.ending, level: p.level, slain: s.slain, gold: p.gold, rooms: s.roomsSeen, floor: s.floor.n,
    score: p.gold + s.slain * S.slain + s.floor.n * S.floor + p.level * S.level + (s.ending === 'won' ? S.king : 0), killer: s.killer, steps: s.steps };
}

// ---- walking -----------------------------------------------------------
const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
const spots = (s, pack) => Math.max(Math.abs(pack.x - s.player.x), Math.abs(pack.y - s.player.y)) <= D.SIGHT && sees(s.floor, pack.x, pack.y, s.player.x, s.player.y);
function wake(s, ev) {
  for (const k of s.floor.packs) if (!k.awake && spots(s, k)) {
    k.awake = true;
    ev.push({ t: 'packWoke', id: k.id });
    say(ev, k.boss ? 'The Goblin King has seen you!' : 'Goblins have seen you!', 'hurt');
  }
}
function stepped(s, ev) {
  const p = s.player, f = s.floor;
  s.steps++;
  tickEffects(s, ev);
  look(s);
  const rested = new Set();
  for (const k of f.packs) if (k.winded > 0) { k.winded--; rested.add(k.id); }
  const awake = f.packs.filter((k) => k.awake);
  wake(s, ev);
  if (s.steps % D.PACK_PACE === 0) for (const k of awake) {
    if (k.boss || rested.has(k.id) || near(k, p) || !spots(s, k)) continue;
    const d = flood(p.x, p.y, (x, y) => walkable(f, x, y) && (!packAt(f, x, y) || (x === k.x && y === k.y)));
    let best = null; // shortest way; on a tie the step that closes the wider gap
    for (const [dx, dy] of DIRS) { const x = k.x + dx, y = k.y + dy, n = distAt(d, x, y) + Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) / 100; if (n > 0 && n < distAt(d, k.x, k.y) && (!best || n < best.n)) best = { x, y, n }; }
    if (best) { const from = { x: k.x, y: k.y }; k.x = best.x; k.y = best.y; ev.push({ t: 'packMoved', id: k.id, x: k.x, y: k.y, from }); }
  }
  const foes = f.packs.filter((k) => near(k, p) && !rested.has(k.id)), front = ahead(p);
  const foe = foes.find((k) => k.x === front.x && k.y === front.y) || foes[0];
  if (foe) startFight(s, foe, ev);
}

// ---- actions -----------------------------------------------------------
function slotOf(p, from, i) { // where a carried item sits: {item, clear()}
  if (from === 'w' && p.weapon) return { item: p.weapon, clear: () => { p.weapon = null; } };
  if (from === 'a' && p.armour) return { item: p.armour, clear: () => { p.armour = null; } };
  if (from === 'belt' || from === 'pack') { const item = at(p[from], i); if (item) return { item, clear: () => { p[from][i] = null; } }; }
  return null;
}
function wear(p, item) {
  const k = item.cat === 'w' ? 'weapon' : 'armour', old = p[k];
  p[k] = item; refresh(p);
  return old;
}
const wearLog = (item, does = '') => `You ${does}${item.cat === 'w' ? 'equip' : 'don'} the ${item.name}`;

const DO = {
  move(s, { dir }) {
    if (s.mode !== 'explore') return NO('You cannot walk away now.');
    if (!Object.hasOwn(MOVES, dir)) return NO('Unknown direction.');
    const p = s.player, c = ahead(p, MOVES[dir]);
    if (!isOpen(s.floor, c.x, c.y)) return [{ t: 'bumped', x: c.x, y: c.y, by: 'wall' }];
    if (blocks(thingAt(s.floor, c.x, c.y))) return [{ t: 'bumped', x: c.x, y: c.y, by: 'thing' }];
    const ev = [], pack = packAt(s.floor, c.x, c.y);
    if (pack) { startFight(s, pack, ev); return ev; }
    s.prev = { x: p.x, y: p.y };
    p.x = c.x; p.y = c.y;
    ev.push({ t: 'moved', x: p.x, y: p.y, d: p.d, dir });
    stepped(s, ev);
    return ev;
  },
  turn(s, { dir }) {
    if (s.mode !== 'explore') return NO('You cannot turn away now.');
    if (dir !== 'left' && dir !== 'right') return NO('Unknown direction.');
    s.player.d = (s.player.d + (dir === 'right' ? 1 : 3)) % 4;
    return [{ t: 'turned', d: s.player.d, dir }];
  },
  use(s) {
    if (s.mode !== 'explore') return NO('You are busy.');
    const t = faced(s), f = s.floor, ev = [], p = s.player;
    if (!t) return NO('There is nothing to use here.');
    if (t.kind === 'entrance') return NO('This way leads out of the den. Leave with what you have?');
    if (t.kind === 'door') {
      t.open = true; ev.push({ t: 'doorOpened', id: t.id });
      look(s); wake(s, ev);
    } else if (t.kind === 'chest') {
      if (t.used) return NO('The chest is empty.');
      t.used = t.open = true;
      const gold = int(s, ...D.LOOT.chestGold) * f.n, items = Array.from({ length: int(s, ...D.LOOT.chestItems) }, () => rollItem(s, f.n));
      p.gold += gold;
      ev.push({ t: 'chestOpened', id: t.id, gold, items });
      say(ev, `You find ${gold} gold coin${gold === 1 ? '' : 's'}.`);
      say(ev, `You also find ${items.length} item${items.length === 1 ? '' : 's'}.`, items.some((i) => i.tier >= 3) ? 'rare' : 'good');
      openPending(s, { kind: 'loot', from: 'chest', gold, items });
    } else if (t.kind === 'shop') {
      t.used = true;
      ev.push({ t: 'shopOpen' });
      say(ev, t.items.length ? `You find a friendly goblin, he seems to have a shop. He has ${t.items.length} item${t.items.length === 1 ? '' : 's'}.` : 'There are no more items for sale.');
      openPending(s, { kind: 'shop', id: t.id, items: t.items.slice(), prices: t.items.map((i) => i.value) });
    } else if (t.kind === 'camp') {
      ev.push({ t: 'restOpen' });
      say(ev, 'You find a nice place to rest.');
      openPending(s, { kind: 'rest', id: t.id, free: !t.used });
    } else {
      const n = f.n + 1;
      enterFloor(s, n);
      ev.push({ t: 'stairs', floor: n });
      say(ev, n === D.FLOORS.length ? 'You climb down. Something big is snoring below.' : 'You climb down deeper into the goblin den.');
    }
    return ev;
  },
  attack(s, { id }) {
    if (s.mode !== 'combat') return NO('There is nothing to attack.');
    const g = packOf(s).gobs.find((x) => x.id === id);
    if (!g) return NO('Invalid Target!');
    if (!g.alive) return NO('Target is already dead.');
    const ev = []; attack(s, id, ev); return ev;
  },
  run(s) { if (s.mode !== 'combat') return NO('There is nothing to run from.'); const ev = []; run(s, ev); return ev; },
  bribe(s) {
    if (s.mode !== 'combat') return NO('There is nobody to bribe.');
    if (s.player.gold < bribeCost(s)) return NO(POOR, { t: 'poor' });
    const ev = []; bribe(s, ev); return ev;
  },
  item(s, { slot }) {
    const p = s.player, it = at(p.belt, slot), fight = s.mode === 'combat', ev = [];
    if (!fight && !CALM.includes(s.mode)) return NO('Not now.');
    if (!it) return NO('Invalid Item!');
    if (it.type === 'smoke') {
      if (!fight) return NO('Save it for a fight.');
      p.belt[slot] = null; smoke(s, ev); return ev;
    }
    if (fight && p.drank) return NO('Only one drink each turn.');
    if (it.type === 'health' && p.hp >= p.maxHp) return NO('You are at full health.');
    p.belt[slot] = null;
    p.drank = fight;
    const amount = it.type === 'health' ? Math.min(it.power, p.maxHp - p.hp) : it.type === 'strength' ? it.power : it.turns;
    ev.push({ t: 'drank', type: it.type, amount });
    say(ev, `You drink the ${it.name}.`);
    if (it.type === 'health') heal(s, it.power, ev);
    else if (it.type === 'strength') { p.boost = Math.max(p.boost, it.power); p.fx.strength = Math.max(p.fx.strength, it.turns); ev.push({ t: 'fx', kind: 'strength', on: true }); }
    else { p.fx.immune = Math.max(p.fx.immune, it.turns); ev.push({ t: 'fx', kind: 'immune', on: true }); if (p.fx.slow) { p.fx.slow = 0; ev.push({ t: 'fx', kind: 'slow', on: false }); } }
    refresh(p);
    return ev;
  },
  equip(s, { from, i }) {
    const p = s.player, q = s.pending, fight = s.mode === 'combat', ev = [];
    if (!fight && !CALM.includes(s.mode)) return NO('Not now.');
    const list = from === 'pack' ? p.pack : from === 'loot' && s.mode === 'loot' ? q.items : from === 'stock' && s.mode === 'shop' ? q.items : null;
    if (!list) return NO('Invalid Item!');
    const item = at(list, i);
    if (!item) return NO('Invalid Item!');
    if (item.cat === 'c') return NO('You cannot wear that.');
    if (from === 'stock') {
      if (p.gold < q.prices[i]) return NO(POOR, { t: 'poor' });
      if ((item.cat === 'w' ? p.weapon : p.armour) && !p.pack.includes(null)) return NO(FULL.pack, { t: 'full', where: 'pack' }); // the old piece needs a place
      p.gold -= q.prices[i];
      unstock(s, i);
      ev.push({ t: 'bought', item });
      const old = wear(p, item);
      ev.push({ t: 'equipped', item, old });
      if (old) stash(p, old);
      say(ev, `${wearLog(item, 'buy then ')}.`, 'good');
      return ev;
    }
    const old = wear(p, item);
    ev.push({ t: 'equipped', item, old });
    let left = false;
    if (from === 'pack') list[i] = old;
    else { list.splice(i, 1); if (old && !stash(p, old)) { list.push(old); left = true; } }
    say(ev, `${wearLog(item)}${left ? ` and ${item.cat === 'w' ? 'drop' : 'doff'} the ${old.name}` : ''}.`, 'good');
    if (from === 'loot' && !list.length) openPending(s, null);
    if (fight) afterPlayer(s, ev);
    return ev;
  },
  unequip(s, { slot }) {
    const p = s.player, k = slot === 'w' ? 'weapon' : slot === 'a' ? 'armour' : null;
    if (!CALM.includes(s.mode)) return NO('Not now.');
    if (!k || !p[k]) return NO('There is nothing to take off.');
    const old = p[k];
    if (!stash(p, old)) return noRoom(old);
    p[k] = null; refresh(p);
    const ev = [{ t: 'equipped', item: null, old }];
    say(ev, `You remove your ${old.name}.`);
    return ev;
  },
  drop(s, { from, i }) {
    if (!CALM.includes(s.mode)) return NO('Not now.');
    const c = slotOf(s.player, from, i);
    if (!c) return NO('Invalid Item!');
    c.clear(); refresh(s.player);
    const ev = [{ t: 'dropped', item: c.item }];
    say(ev, `You drop ${c.item.cat === 'c' ? 'the' : 'your'} ${c.item.name}${c.item.cat === 'c' ? ' from your belt' : ''}.`);
    return ev;
  },
  take(s, { i }) {
    if (s.mode !== 'loot') return NO('There is nothing to take.');
    const list = s.pending.items, item = at(list, i);
    if (!item) return NO('Invalid Item!');
    if (!stash(s.player, item)) return noRoom(item);
    list.splice(i, 1);
    const ev = [{ t: 'took', item }];
    if (item.cat === 'c') ev.push({ t: 'belted', item });
    say(ev, `You place the ${item.name} ${item.cat === 'c' ? 'on your belt' : 'in your backpack'}.`, item.tier >= 3 ? 'rare' : '');
    if (!list.length) openPending(s, null);
    return ev;
  },
  leave(s) {
    if (!['loot', 'shop', 'rest'].includes(s.mode)) return NO('There is nothing to leave.');
    const ev = [];
    say(ev, s.mode === 'rest' ? 'You decide to move on.' : 'You continue on.');
    openPending(s, null);
    return ev;
  },
  buy(s, { i }) {
    if (s.mode !== 'shop') return NO('There is no shop here.');
    const p = s.player, q = s.pending, item = at(q.items, i);
    if (!item) return NO('Invalid Item!');
    if (p.gold < q.prices[i]) return NO(POOR, { t: 'poor' });
    if (!hasRoom(p, item)) return noRoom(item);
    p.gold -= q.prices[i];
    unstock(s, i);
    stash(p, item);
    const ev = [{ t: 'bought', item }];
    if (item.cat === 'c') ev.push({ t: 'belted', item });
    say(ev, `You buy the ${item.name} and place it ${item.cat === 'c' ? 'on your belt' : 'in your backpack'}.`, 'good');
    return ev;
  },
  sell(s, { from, i }) {
    if (s.mode !== 'shop') return NO('There is no shop here.');
    if (from === 'w' || from === 'a') return NO('You cannot sell what you have equipped.');
    const p = s.player, c = slotOf(p, from, i);
    if (!c) return NO('Invalid Item!');
    const gold = sellPrice(c.item);
    c.clear(); refresh(p); p.gold += gold;
    const ev = [{ t: 'sold', item: c.item, gold }];
    say(ev, `You sell ${c.item.cat === 'c' ? 'the' : 'your'} ${c.item.name}${c.item.cat === 'c' ? ' from your belt' : ''}. You got ${gold} gold coin${gold === 1 ? '' : 's'}.`);
    return ev;
  },
  rest(s) {
    if (s.mode !== 'rest') return NO('There is no camp here.');
    if (!s.pending.free) return NO('You have already rested here.');
    if (s.player.hp >= s.player.maxHp) return NO('You are at full health.');
    s.pending.free = false;
    s.floor.things.find((t) => t.id === s.pending.id).used = true;
    const ev = [];
    heal(s, restHeal(s), ev);
    return ev;
  },
  levelup(s, { stat }) {
    if (s.mode !== 'level') return NO('You have no level up to spend.');
    const p = s.player, q = s.pending;
    if (!Object.hasOwn(q.gains, stat)) return NO('Try again.');
    const amount = q.gains[stat];
    if (stat === 'agl') p.agl += amount;
    else if (stat === 'str') p.str += amount;
    else { p.maxHp += amount; p.hp += amount; }
    refresh(p);
    const ev = [{ t: 'statUp', stat, amount }];
    say(ev, `Your ${{ agl: 'Agility', hth: 'Max Health', str: 'Strength' }[stat]} goes up by ${amount}.`, 'good');
    if (--q.left === 0) openPending(s, q.next);
    return ev;
  },
  escape(s) {
    const t = s.mode === 'explore' ? faced(s) : null;
    if (!t || t.kind !== 'entrance') return NO('You can only leave at the entrance.');
    s.mode = 'over'; s.ending = 'escaped';
    const ev = [];
    say(ev, 'You run back the way you came. You escape the goblin cave.', 'good');
    ev.push({ t: 'ended', ending: 'escaped' });
    return ev;
  },
};
function unstock(s, i) {
  const q = s.pending;
  q.items.splice(i, 1); q.prices.splice(i, 1);
  s.floor.things.find((t) => t.id === q.id).items.splice(i, 1);
}

export function act(state, action) {
  if (state.mode === 'over') return NO('The run is over.');
  if (!action || !Object.hasOwn(DO, action.a)) return NO('Invalid Command!');
  return DO[action.a](state, action);
}
