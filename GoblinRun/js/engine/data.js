// Every number that shapes the game. Tuned with tools/sim.mjs.
// Tier lists run Poor, Normal, Expert, Masterwork, Legendary.
export const TIERS = ['Poor', 'Normal', 'Expert', 'Masterwork', 'Legendary'];
export const TIER_TINT = ['#a26134', '#929992', '#f3e2b1', '#5fb7f3', '#f7c439'];

export const PLAYER = { agl: 10, hp: 50, str: 7, gold: 20, xpNext: 2, xpStep: 2 };
export const LEVEL_GAIN = { agl: 2, hth: 14, str: 2 };
export const LEVEL_HEAL = 15;         // percent of max health
export const BELT = 6, PACK = 4;

// power: percent of your damage per hit. splash: percent dealt to the others a sweep or shockwave catches.
export const WEAPONS = {
  dagger: { name: 'Light Dagger', special: 'quick', dmg: [2, 4, 6, 9, 12], spd: 3, pierce: 15, hits: 3, power: 60, value: 10,
    desc: 'Quick: three fast stabs at one goblin.', spr: [[2, 1], [1, 1], [5, 1], [4, 1], [12, 1]] },
  sword: { name: 'Two-Handed Sword', special: 'sweep', dmg: [6, 8, 11, 14, 18], spd: 2, pierce: 15, splash: 60, value: 10,
    desc: 'Sweep: also hits goblins of the same or a lower level.', spr: [[4, 0], [2, 0], [3, 0], [5, 0], [12, 0]] },
  axe: { name: 'Heavy Axe', special: 'heavy', dmg: [9, 12, 15, 19, 24], spd: 0, pierce: 10, splash: 60, value: 10,
    desc: 'Heavy: the shockwave also hits goblins of the same or a higher level.', spr: [[2, 9], [4, 9], [6, 9], [10, 9], [12, 9]] },
  spear: { name: 'Long Spear', special: 'long', dmg: [5, 7, 10, 13, 17], spd: 1, pierce: 40, stun: 1, value: 10,
    desc: 'Long: pushes the goblin back, so it misses its next turn. It braces against the next push.', spr: [[8, 3], [9, 3], [8, 5], [5, 5], [6, 2]] },
};
// block: percent of damage stopped. mult: percent speed.
export const ARMOURS = {
  leather: { name: 'Leather Vest', block: [10, 14, 18, 22, 26], dodge: [12, 15, 18, 21, 25], absorb: [30, 35, 40, 45, 50], mult: 118, value: 10,
    desc: 'Light: you move faster in it.', spr: [0, 5] },
  plate: { name: 'Chest Plate', block: [37, 43, 49, 55, 61], dodge: [0, 0, 0, 0, 0], absorb: [10, 15, 20, 25, 30], mult: 95, value: 20,
    desc: 'Heavy: stops the most damage, but slows you down.', spr: [11, 5] },
  chain: { name: 'Chain Shirt', block: [22, 27, 32, 37, 42], dodge: [6, 8, 10, 12, 14], absorb: [20, 25, 30, 35, 40], mult: 105, value: 15,
    desc: 'Medium: decent cover and still nimble.', spr: [19, 5] },
  cloth: { name: 'Cloth Tunic', block: [5, 8, 11, 14, 18], dodge: [18, 22, 26, 30, 35], absorb: [75, 75, 75, 75, 75], mult: 105, immune: true, value: 8,
    desc: 'Loose: goblin spells have no effect on you.', spr: [17, 5] },
};
export const CONSUMABLES = {
  health: { name: 'Health Potion', power: [15, 24, 34, 46, 60], value: 10, weight: 45, desc: 'Heals you at once.', spr: [3, 4] },
  strength: { name: 'Strength Potion', power: [6, 8, 11, 14, 18], turns: [4, 4, 5, 5, 6], value: 10, weight: 20, desc: 'You hit harder for a few turns.', spr: [1, 4] },
  immune: { name: 'Magic Immunity Potion', turns: [5, 6, 7, 8, 10], value: 10, weight: 15, desc: 'Goblin spells slide off you for a while.', spr: [3, 0] },
  smoke: { name: 'Smoke Bomb', value: 15, weight: 20, flat: true, desc: 'Throw it to get away from a fight for certain.', spr: [11, 10], sheet: 'weapons', tint: '#929992' },
};
export const VALUE_TIER = [1, 2, 3.5, 5.5, 8];   // price = value x this
export const SELL_SHARE = 4;                     // sell at a quarter

export const DODGE_CAP = 75, ABSORB_CAP = 75;
export const SLOW_TURNS = 3, SLOW_FACTOR = 0.5;
export const BIG_SHARE = 40;                     // percent of max health
export const GLANCE_AT = 20;                     // toughness left after pierce, in percent

// value = base + perLevel x level. tough: percent of damage it shrugs off (negative = takes more).
export const GOBLINS = {
  Slimy: { spd: [6, 1], hp: [28, 10], dmg: [5, 1.8], tough: 15, spell: 'slow', spr: [2, 18], tint: '#5fb7f3', desc: 'Its slime slows you down.' },
  Tough: { spd: [5, 1], hp: [33, 14], dmg: [7, 2.7], tough: 40, spr: [1, 18], tint: '#ff5036', desc: 'Thick skin. Pierce helps.' },
  Dumb: { spd: [5, 0.5], hp: [28, 10], dmg: [3, 1.4], tough: 0, spr: [2, 18], tint: '#e05ad1', desc: 'Barely knows which end to hold.' },
  Normal: { spd: [7, 1.2], hp: [30, 11.5], dmg: [6, 2.3], tough: 0, spr: [0, 18], tint: '#4dd464', desc: 'An ordinary goblin with a spear.' },
  Slow: { spd: [4, 0.5], hp: [35, 13], dmg: [10, 3.5], tough: 10, spr: [3, 18], tint: '#bec4bb', desc: 'Takes its time, then hits hard.' },
  Fast: { spd: [11, 2], hp: [20, 6.5], dmg: [3, 1.5], tough: -20, spr: [0, 18], tint: '#ff880b', desc: 'Strikes often, breaks easily.' },
};
export const KING = { level: 6, spd: 15, hp: 325, dmg: 17, tough: 20, heavy: 2, every: 3, guards: [3], xp: 10,
  spr: [1, 18], tint: '#35b23a', desc: 'Every third turn he winds up, then lands a blow twice as hard.' };

export const FLOORS = [
  { w: 11, h: 11, zone: 'grey', packs: 4, size: { 1: 45, 2: 55 }, level: [1, 2], chests: [1, 2], rooms: 4, bribeMin: 8,
    tiers: [64, 25, 8, 2, 1], gold: 2 },
  { w: 13, h: 13, zone: 'red', packs: 4, size: { 2: 50, 3: 50 }, level: [2, 3], chests: [1, 2], rooms: 5, bribeMin: 15,
    tiers: [25, 45, 21, 7, 2], gold: 4 },
  { w: 13, h: 13, zone: 'tan', packs: 4, size: { 2: 25, 3: 50, 4: 25 }, level: [3, 4], chests: [1, 2], rooms: 5, bribeMin: 25,
    tiers: [8, 27, 38, 19, 8], gold: 6 },
];
export const LOOT = { fightItem: 45, chestItems: [1, 2], chestGold: [8, 16] }; // chestGold is multiplied by the floor
export const LOOT_KIND = { w: 1, a: 1, c: 1.4 };
export const RUN = { base: 55, min: 25, max: 90 };      // base percent at equal speed
export const BRIBE_SHARE = 30;
export const WINDED = 4, SIGHT = 4, PACK_PACE = 2;
export const GAUGE = 1000, MAX_ACTS = 2;
export const SCORE = { slain: 5, floor: 50, level: 20, king: 500 };

// rest: a campfire heals this percent of max health, once per camp.
export const DIFFICULTY = {
  easy: { hp: 0.89, dmg: 0.85, rest: 50 },
  normal: { hp: 0.94, dmg: 0.87, rest: 25 },
  hard: { hp: 0.98, dmg: 0.92, rest: 10 },
};
