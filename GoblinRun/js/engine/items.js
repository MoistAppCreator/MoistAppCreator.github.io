import * as D from './data.js';
import { int, weighted } from './rng.js';

const TABLE = { w: D.WEAPONS, a: D.ARMOURS, c: D.CONSUMABLES };

export function makeItem(s, cat, type, tier) {
  const t = TABLE[cat][type];
  if (t.flat) tier = 0;
  tier = Math.max(0, Math.min(D.TIERS.length - 1, tier | 0));
  const it = { id: s.nextId++, cat, type, tier, name: t.flat ? t.name : `${D.TIERS[tier]} ${t.name}`,
    value: Math.round(t.value * D.VALUE_TIER[tier]) };
  if (cat === 'w') {
    Object.assign(it, { special: t.special, dmg: t.dmg[tier], spd: t.spd, pierce: t.pierce, hits: t.hits || 1,
      power: t.power || 100, splash: t.splash || 0, stun: t.stun || 0 });
  } else if (cat === 'a') {
    Object.assign(it, { block: t.block[tier], dodge: Math.min(D.DODGE_CAP, t.dodge[tier]),
      absorb: Math.min(D.ABSORB_CAP, t.absorb[tier]), mult: t.mult, immune: !!t.immune });
  } else {
    Object.assign(it, { power: t.power ? t.power[tier] : 0, turns: t.turns ? t.turns[tier] : 0 });
  }
  return it;
}

export function rollTier(s, floor) {
  const row = D.FLOORS[Math.max(1, Math.min(D.FLOORS.length, floor)) - 1].tiers;
  return Number(weighted(s, Object.assign({}, row)));
}
const typeWeights = (cat) => Object.fromEntries(Object.entries(TABLE[cat]).map(([k, v]) => [k, v.weight || 1]));
export function rollItem(s, floor, cat = weighted(s, D.LOOT_KIND)) {
  return makeItem(s, cat, weighted(s, typeWeights(cat)), rollTier(s, floor));
}
export const sellPrice = (item) => Math.floor(item.value / D.SELL_SHARE);

// ---- derived player numbers: the only place speed and damage are worked out
export function speedOf(p, slowed = p.fx.slow > 0) {
  const base = (p.agl + (p.weapon ? p.weapon.spd : 0)) * (p.armour ? p.armour.mult : 100) / 100;
  return Math.max(1, Math.round(base * (slowed ? D.SLOW_FACTOR : 1)));
}
export function refresh(p) {
  p.speed = speedOf(p);
  p.damage = p.str + (p.weapon ? p.weapon.dmg : 0) + (p.fx.strength > 0 ? p.boost : 0);
}
export const isImmune = (p) => p.fx.immune > 0 || !!(p.armour && p.armour.immune);
export const perHit = (damage, weapon) => Math.max(1, Math.round(damage * (weapon ? weapon.power : 100) / 100));

// ---- what the UI shows
const pct = (n) => `${n}%`;
const turns = (n) => `${n} turns`;
function itemRows(it) {
  if (it.cat === 'w') {
    const r = [['Damage', `+${it.dmg}`], ['Speed', `+${it.spd}`], ['Pierce', pct(it.pierce)]];
    if (it.hits > 1) r.push(['Stabs', `${it.hits} at ${pct(it.power)}`]);
    if (it.splash) r.push(['Others hit for', pct(it.splash)]);
    if (it.stun) r.push(['Pushes back', `${it.stun} turn`]);
    return r;
  }
  if (it.cat === 'a') return [['Block', pct(it.block)], ['Dodge', pct(it.dodge)], ['Speed', pct(it.mult)], ['Spells', it.immune ? 'Immune' : `${pct(it.absorb)} absorbed`]];
  if (it.type === 'health') return [['Heals', it.power]];
  if (it.type === 'strength') return [['Damage', `+${it.power}`], ['Lasts', turns(it.turns)]];
  if (it.type === 'immune') return [['Lasts', turns(it.turns)]];
  return [['Escape', 'Certain']];
}
export function describe(it) {
  if (it.kind) { // a goblin
    const g = it.kind === 'King' ? D.KING : D.GOBLINS[it.kind];
    return { name: it.kind === 'King' ? 'The Goblin King' : `${it.kind} goblin`, spr: ['creatures', ...g.spr], tint: g.tint, desc: g.desc,
      rows: [['Level', it.level], ['Health', `${it.hp}/${it.maxHp}`], ['Damage', it.damage], ['Speed', it.speed], ['Toughness', pct(it.toughness)]], rare: 0 };
  }
  const t = TABLE[it.cat][it.type];
  const sheet = t.sheet || { w: 'weapons', a: 'clothing', c: 'potions' }[it.cat];
  return { name: it.name, spr: [sheet, ...(it.cat === 'w' ? t.spr[it.tier] : t.spr)],
    tint: it.cat === 'c' ? t.tint || null : D.TIER_TINT[it.tier], desc: t.desc, rows: [...itemRows(it), ['Value', it.value]], rare: it.tier };
}
export function compare(state, item) {
  const p = state.player, slot = item.cat;
  if (slot === 'c') return { slot, now: null, next: item, rows: itemRows(item).map(([label, next]) => ({ label, now: null, next, better: 0 })) };
  const now = slot === 'w' ? p.weapon : p.armour;
  const q = { ...p, weapon: slot === 'w' ? item : p.weapon, armour: slot === 'a' ? item : p.armour };
  refresh(q);
  const row = (label, a, b, show = (x) => x) => ({ label, now: show(a), next: show(b), better: Math.sign(b - a) });
  const n = now || (slot === 'w' ? { pierce: 0, hits: 1, splash: 0, stun: 0 } : { block: 0, dodge: 0, absorb: 0 });
  const yes = (x) => (x ? 'Yes' : 'No');
  const rows = slot === 'w' ? [
    row(n.hits > 1 || item.hits > 1 ? 'Damage per hit' : 'Damage', perHit(p.damage, now), perHit(q.damage, item)),
    row('Hits', n.hits, item.hits), row('Speed', p.speed, q.speed), row('Pierce', n.pierce, item.pierce, pct),
    row('Others hit for', n.splash, item.splash, pct), row('Pushes back', n.stun, item.stun, yes),
  ].filter((r) => r.better || !['Hits', 'Others hit for', 'Pushes back'].includes(r.label)) : [
    row('Block', n.block, item.block, pct), row('Dodge', n.dodge, item.dodge, pct), row('Speed', p.speed, q.speed),
    row('Spells absorbed', n.immune ? 100 : n.absorb, item.immune ? 100 : item.absorb, pct),
  ];
  return { slot, now, next: item, rows };
}

export function makeGob(s, kind, level, slot) {
  const m = D.DIFFICULTY[s.difficulty];
  let g;
  if (kind === 'King') g = { hp: D.KING.hp, dmg: D.KING.dmg, spd: D.KING.spd, tough: D.KING.tough };
  else {
    const t = D.GOBLINS[kind], at = ([a, b]) => a + b * level;
    g = { hp: at(t.hp), dmg: at(t.dmg), spd: at(t.spd), tough: t.tough };
  }
  const hp = Math.max(1, Math.round(g.hp * m.hp));
  return { id: s.nextId++, kind, level, hp, maxHp: hp, speed: Math.max(1, Math.round(g.spd)), damage: Math.max(1, Math.round(g.dmg * m.dmg)),
    toughness: g.tough, stunned: 0, resist: false, windup: false, turns: 0, alive: true, slot };
}
export const randomKind = (s) => Object.keys(D.GOBLINS)[int(s, 0, Object.keys(D.GOBLINS).length - 1)];
