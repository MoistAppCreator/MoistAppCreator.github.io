import * as D from './data.js';
import { chance, int } from './rng.js';
import { isImmune, perHit, refresh, rollItem, speedOf } from './items.js';
import { DIRS, packAt, walkable } from './floor.js';

const say = (ev, text, kind = '') => ev.push({ t: 'log', text, kind });
const s_ = (n) => (n === 1 ? '' : 's');
export const nameOf = (g) => (g.kind === 'King' ? 'Goblin King' : `level ${g.level} ${g.kind} one`);
const Cap = (t) => t[0].toUpperCase() + t.slice(1);
export const packOf = (s) => s.floor.packs.find((p) => p.id === s.combat.packId);
export const living = (pack) => pack.gobs.filter((g) => g.alive);

// ---- turn order -------------------------------------------------------
// Everybody fills a gauge at a rate set by speed and acts when it is full; ties go to the player. Rates are kept
// within half and double the player's, and nobody takes more than MAX_ACTS turns before the other side gets one.
const rateOf = (speed, own) => Math.max(own, Math.min(own * 4, speed * 2));
function pickNext(c, gobs, own) {
  const G = D.GAUGE, all = [{ who: 'player', rate: own * 2 }, ...gobs.map((g) => ({ who: g.id, rate: rateOf(g.speed, own) }))];
  for (const a of all) a.wait = Math.max(0, Math.ceil((G - (a.who === 'player' ? c.gauge.player : c.gauge[a.who])) / a.rate));
  const free = all.filter((a) => (a.who === 'player' ? c.streak < D.MAX_ACTS || !gobs.length : c.acts[a.who] < D.MAX_ACTS));
  let best = free[0];
  for (const a of free) if (a.wait < best.wait) best = a;
  for (const a of all) c.gauge[a.who] = Math.min(G * 2, c.gauge[a.who] + a.rate * best.wait);
  for (const a of all) if (a !== best) c.gauge[a.who] = Math.min(c.gauge[a.who], G + a.rate); // held back, does not bank turns
  c.gauge[best.who] -= G;
  if (best.who === 'player') { c.streak++; for (const k in c.acts) c.acts[k] = 0; } else { c.acts[best.who]++; c.streak = 0; }
  return best.who;
}
export function turnOrder(state, n = 8) {
  if (state.mode !== 'combat') return [];
  const c = { gauge: { ...state.combat.gauge }, acts: { ...state.combat.acts }, streak: state.combat.streak };
  const gobs = living(packOf(state)), stun = Object.fromEntries(gobs.map((g) => [g.id, g.stunned])), out = [{ who: 'player' }];
  let slow = state.player.fx.slow;
  const own = () => speedOf(state.player, slow > 0);
  if (slow) slow--;
  while (out.length < n) {
    const who = pickNext(c, gobs, own());
    if (who === 'player') { if (slow) slow--; out.push({ who }); } else if (stun[who] > 0) { stun[who]--; out.push({ who, skip: true }); } else out.push({ who });
  }
  return out.slice(0, n);
}

// ---- starting and leaving ---------------------------------------------
export function startFight(s, pack, ev) {
  const p = s.player, f = s.floor, d = DIRS.findIndex(([x, y]) => p.x + x === pack.x && p.y + y === pack.y);
  if (d >= 0 && d !== p.d) { p.d = d; ev.push({ t: 'turned', d, dir: 'face' }); }
  if (!pack.awake) { pack.awake = true; ev.push({ t: 'packWoke', id: pack.id }); }
  pack.winded = 0;
  const back = s.prev, clear = walkable(f, back.x, back.y) && !packAt(f, back.x, back.y);
  const gobs = living(pack), c = { packId: pack.id, round: 1, cameFrom: clear ? { ...back } : { x: p.x, y: p.y }, gauge: { player: 0 }, acts: {}, streak: 1 };
  for (const g of gobs) { c.gauge[g.id] = 0; c.acts[g.id] = 0; g.stunned = 0; g.resist = false; }
  s.combat = c; s.mode = 'combat'; p.drank = false;
  ev.push({ t: 'combatStart', packId: pack.id, boss: !!pack.boss });
  if (pack.boss && gobs[0].kind === 'King') say(ev, 'The Goblin King rises from his seat!', 'hurt');
  else say(ev, `There is movement up ahead! Goblins! There ${gobs.length === 1 ? 'is' : 'are'} ${gobs.length} goblin${s_(gobs.length)}.`);
  const names = gobs.map((g) => (g.kind === 'King' ? 'the Goblin King' : `a ${nameOf(g)}`));
  say(ev, Cap(names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]) + '.');
  ev.push({ t: 'turn', who: 'player' });
}
function endFight(s) {
  for (const g of packOf(s).gobs) { g.stunned = 0; g.resist = false; }
  s.combat = null; s.mode = 'explore';
  const p = s.player;
  p.fx.slow = 0; p.drank = false; refresh(p);
}
function getAway(s, how, gold, ev) {
  const p = s.player, pack = packOf(s), to = s.combat.cameFrom;
  ev.push({ t: 'fled', ok: true, how, gold });
  pack.winded = D.WINDED;
  endFight(s);
  if (to.x !== p.x || to.y !== p.y) { p.x = to.x; p.y = to.y; ev.push({ t: 'moved', x: p.x, y: p.y, d: p.d, dir: 'back' }); }
  s.prev = { x: p.x, y: p.y };
  ev.push({ t: 'combatEnd', won: false, xp: 0 });
}
export const runChance = (s) => {
  const top = Math.max(...living(packOf(s)).map((g) => g.speed));
  return Math.max(D.RUN.min, Math.min(D.RUN.max, Math.round(D.RUN.base * s.player.speed / top)));
};
export const bribeCost = (s) => Math.max(D.FLOORS[s.floor.n - 1].bribeMin, Math.ceil(s.player.gold * D.BRIBE_SHARE / 100));

export function run(s, ev) {
  if (chance(s, runChance(s))) { say(ev, 'You run back the way you came.', 'good'); getAway(s, 'run', 0, ev); return; }
  ev.push({ t: 'fled', ok: false, how: 'run', gold: 0 });
  say(ev, 'You try to run, but the goblins cut you off.', 'hurt');
  afterPlayer(s, ev);
}
export function bribe(s, ev) {
  const cost = bribeCost(s);
  s.player.gold -= cost;
  say(ev, `You lose ${cost} gold coin${s_(cost)}. The goblins dive for them and you slip away.`);
  getAway(s, 'bribe', cost, ev);
}
export function smoke(s, ev) {
  ev.push({ t: 'smoke' });
  say(ev, 'You throw the Smoke Bomb and vanish in the cloud.', 'good');
  getAway(s, 'smoke', 0, ev);
}

// ---- the player's attack ----------------------------------------------
function strike(s, g, share, ev) {
  const p = s.player, w = p.weapon, bare = g.toughness, left = bare < 0 ? bare : Math.max(0, bare - (w ? w.pierce : 0));
  const base = Math.round(perHit(p.damage, w) * share / 100), dmg = Math.max(1, Math.round(base * (100 - left) / 100)), before = g.hp;
  g.hp = Math.max(0, before - dmg);
  const killed = g.hp === 0, big = (killed && dmg > before) || dmg * 100 >= g.maxHp * D.BIG_SHARE;
  ev.push({ t: 'hit', id: g.id, dmg, big, killed });
  if (left >= D.GLANCE_AT) ev.push({ t: 'glance', id: g.id });
  say(ev, `${g.kind === 'King' ? 'The Goblin King' : 'That goblin'} takes ${dmg} damage.`);
  if (killed) {
    g.alive = false; g.windup = false; g.stunned = 0; s.slain++;
    delete s.combat.gauge[g.id]; delete s.combat.acts[g.id];
    say(ev, 'You killed it!', 'good');
  }
}
export function attack(s, id, ev) {
  const p = s.player, w = p.weapon, gobs = living(packOf(s)), g = gobs.find((x) => x.id === id), special = w ? w.special : null, at = `the ${nameOf(g)}`;
  const also = special === 'sweep' ? gobs.filter((x) => x !== g && x.level <= g.level) : special === 'heavy' ? gobs.filter((x) => x !== g && x.level >= g.level) : [];
  ev.push({ t: 'swing', weapon: w ? w.type : 'fists', ids: [id, ...also.map((x) => x.id)] });
  const dmg = perHit(p.damage, w);
  const verb = { quick: 'stab', sweep: 'sweep', heavy: 'smash', long: 'spear' }[special];
  say(ev, w ? `You ${verb} ${at} with your ${w.name}.` : `You punch ${at} with your fists.`);
  if (p.fx.strength > 0) say(ev, `Your damage is boosted by ${p.boost} points.`, 'good');
  if (special === 'quick') say(ev, `You combo for ${dmg} potential damage each hit!`);
  else if (special === 'long') say(ev, `You hit it for ${dmg} potential damage!`);
  else say(ev, `You strike ${w ? 'it ' : ''}for ${dmg} potential damage!`);
  for (let i = 0; i < (w ? w.hits : 1) && g.alive; i++) strike(s, g, 100, ev);
  for (const x of also) {
    say(ev, `${x.kind === 'King' ? 'The Goblin King' : `A ${x.kind} goblin`} is caught in the ${special === 'sweep' ? 'sweep' : 'shockwave'}!`);
    strike(s, x, w.splash, ev);
  }
  if (special === 'long' && g.alive) {
    if (g.resist) { g.resist = false; say(ev, 'It braces itself and holds its ground.'); }
    else {
      g.stunned = w.stun; g.resist = true;
      if (g.windup) { g.windup = false; g.turns = 0; }
      ev.push({ t: 'stunned', id: g.id, turns: g.stunned });
      say(ev, 'It is pushed back!', 'good');
    }
  }
  afterPlayer(s, ev);
}

// ---- everybody else ----------------------------------------------------
export function tickEffects(s, ev) {
  const p = s.player, names = { strength: 'damage boost', immune: 'magic immune', slow: 'slow' };
  for (const k of Object.keys(names)) if (p.fx[k] > 0 && --p.fx[k] === 0) {
    if (k === 'strength') p.boost = 0;
    ev.push({ t: 'fx', kind: k, on: false });
    say(ev, `The ${names[k]} effect has worn off.`);
  }
  refresh(p);
}
export function afterPlayer(s, ev) {
  const pack = packOf(s), p = s.player;
  tickEffects(s, ev);
  if (!living(pack).length) return victory(s, pack, ev);
  for (;;) {
    const gobs = living(pack), who = pickNext(s.combat, gobs, p.speed);
    ev.push({ t: 'turn', who });
    if (who === 'player') { s.combat.round++; p.drank = false; return; }
    gobTurn(s, gobs.find((g) => g.id === who), ev);
    if (p.hp <= 0) return;
  }
}
function gobTurn(s, g, ev) {
  const p = s.player, king = g.kind === 'King', the = `The ${nameOf(g)}`;
  if (g.stunned > 0) {
    g.stunned--;
    ev.push({ t: 'stunned', id: g.id, turns: g.stunned });
    return say(ev, `${the} is still stunned.`, 'good');
  }
  g.turns++;
  if (king && !g.windup && g.turns % D.KING.every === D.KING.every - 1) {
    g.windup = true;
    ev.push({ t: 'gobWindup', id: g.id, heavy: true });
    return say(ev, 'The Goblin King raises his arms for a heavy blow!', 'hurt');
  }
  const heavy = g.windup;
  g.windup = false;
  if (!heavy) ev.push({ t: 'gobWindup', id: g.id });
  const spell = !king && D.GOBLINS[g.kind].spell;
  if (spell && !p.fx.slow) {
    say(ev, `${the} tries a ${spell} spell.`);
    const result = isImmune(p) ? 'immune' : p.armour && chance(s, p.armour.absorb) ? 'absorbed' : 'hit';
    ev.push({ t: 'spell', id: g.id, kind: spell, result });
    if (result === 'hit') {
      p.fx.slow = D.SLOW_TURNS; refresh(p);
      ev.push({ t: 'fx', kind: 'slow', on: true });
      say(ev, 'You are slowed!', 'hurt');
    } else say(ev, result === 'immune' ? 'You are immune to spells.' : 'Your armor absorbs the spell! No effect on you!', 'good');
  }
  const raw = Math.round(g.damage * (heavy ? D.KING.heavy : 1)), a = p.armour, extra = heavy ? { heavy: true } : {};
  if (a && chance(s, a.dodge)) {
    ev.push({ t: 'gobAttack', id: g.id, dmg: 0, blocked: 0, dodged: true, ...extra });
    return say(ev, `You dodge the ${king ? "Goblin King's" : "goblin's"} attack!`, 'good');
  }
  const dmg = Math.max(1, Math.round(raw * (100 - (a ? a.block : 0)) / 100));
  p.hp = Math.max(0, p.hp - dmg);
  ev.push({ t: 'gobAttack', id: g.id, dmg, blocked: Math.max(0, raw - dmg), dodged: false, ...extra });
  say(ev, a ? `${the} hits your armor but still does ${dmg} damage!` : `${the} hits you for ${dmg} damage!`, 'hurt');
  if (p.hp > 0) return say(ev, `You have ${p.hp} health left.`);
  s.killer = g.kind;
  ev.push({ t: 'playerDown' });
  say(ev, `${the} strikes you with a final blow.`, 'hurt');
  say(ev, 'Your bones are added to the pile of other adventurers. Maybe in the next life you will get farther.', 'hurt');
  s.combat = null; s.mode = 'over'; s.ending = 'died';
  ev.push({ t: 'ended', ending: 'died' });
}

// ---- winning a fight ---------------------------------------------------
function victory(s, pack, ev) {
  const p = s.player, f = s.floor, xp = pack.gobs.reduce((n, g) => n + (g.kind === 'King' ? D.KING.xp : g.level), 0);
  endFight(s);
  f.packs = f.packs.filter((x) => x !== pack);
  ev.push({ t: 'combatEnd', won: true, xp });
  say(ev, 'You killed them all!', 'good');
  say(ev, `You gained ${xp} experience point${s_(xp)}!`);
  if (pack.boss) {
    s.mode = 'over'; s.ending = 'won';
    say(ev, 'The Goblin King is dead. The den is yours!', 'rare');
    ev.push({ t: 'ended', ending: 'won' });
    return;
  }
  let gold = 0;
  const spec = D.FLOORS[f.n - 1];
  for (const g of pack.gobs) gold += int(s, 0, g.level) + int(s, 0, spec.gold);
  const items = chance(s, D.LOOT.fightItem) ? [rollItem(s, f.n)] : [];
  p.gold += gold;
  ev.push({ t: 'loot', gold, items });
  say(ev, `You find ${gold} gold coin${s_(gold)}.`);
  if (items.length) say(ev, `You also find ${items.length} item${s_(items.length)}.`, items.some((i) => i.tier >= 3) ? 'rare' : 'good');
  const next = items.length ? { kind: 'loot', from: 'pack', gold, items } : null;
  gainXp(s, xp, next, ev);
}
export function gainXp(s, xp, next, ev) {
  const p = s.player;
  let left = 0;
  p.xp += xp;
  while (p.xp >= p.xpNext) {
    p.xp -= p.xpNext; p.level++; p.xpNext += D.PLAYER.xpStep; left++;
    ev.push({ t: 'levelUp', level: p.level });
    say(ev, 'You have leveled up!', 'rare');
    heal(s, Math.round(p.maxHp * D.LEVEL_HEAL / 100), ev);
  }
  if (left) { s.mode = 'level'; s.pending = { kind: 'level', left, gains: { ...D.LEVEL_GAIN }, next }; } else openPending(s, next);
}
export function openPending(s, next) { s.pending = next; s.mode = next ? next.kind : 'explore'; }
export function heal(s, amount, ev) {
  const p = s.player, n = Math.min(amount, p.maxHp - p.hp);
  if (n <= 0) return 0;
  p.hp += n;
  ev.push({ t: 'healed', amount: n });
  say(ev, p.hp === p.maxHp ? 'Full health!' : `Healed ${n} health.`, 'good');
  return n;
}
export { say };
