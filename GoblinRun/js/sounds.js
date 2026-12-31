// Which sound goes with what: turns game events, menu clicks and dungeon life into calls to js/audio.js.
import * as audio from './audio.js';

const WEAPONS = ['dagger', 'sword', 'axe', 'spear'];
const COMMON = ['step_stone', 'step_wet', 'step_wood', 'turn', 'bump', 'door_open', 'hit', 'big_hit', 'dodge', 'player_hurt', 'armour_absorb',
  'goblin_chatter', 'goblin_notice', 'goblin_attack', 'goblin_hurt', 'goblin_death', 'swing_fist', 'click', 'page_flip', 'drink', 'potion_heal', 'coins_small'];
const MUSIC = { menu: 'music_menu', explore: 'amb_dungeon', combat: 'music_combat' };
const AMBIENT = new Set(['rat_skitter', 'bat_flutter', 'drip', 'spider', 'snake', 'snail', 'campfire']);

export function createSounds(settings) {
  let ready = false, want = null, now = null, weapon = 'fist', heart = 0;

  // Browsers allow sound only after a tap or key press; call this from one.
  function unlock() {
    if (ready) return;
    if (!audio.init()) return;
    ready = true;
    volumes();
    if (want) music(want);
    audio.preload(COMMON).catch(() => {});
  }
  function volumes() { audio.setVolume('music', settings.music / 10); audio.setVolume('effects', settings.effects / 10); }
  function music(name) {
    want = name;
    if (!ready || now === name) return;
    if (now) audio.stopLoop(MUSIC[now], now === 'explore' ? 1.2 : 0.7);
    now = name;
    if (name) audio.startLoop(MUSIC[name], { fade: name === 'combat' ? 0.25 : 1.2 });
  }
  const play = (name, opts) => { if (ready) audio.play(name, opts); };

  const item = (it) => play((it?.tier ?? 0) >= 4 ? 'item_legendary' : it?.tier >= 2 ? 'item_rare' : 'item_common');
  const best = (items) => (items || []).reduce((a, b) => (b && (!a || b.tier > a.tier) ? b : a), null);

  // `at(id)` gives { kind, pan, distance } for a goblin or pack.
  const EVENTS = {
    moved: (e, c) => play(c.floor(e.x, e.y)),
    turned: () => play('turn', { volume: 0.7 }),
    bumped: () => play('bump'),
    doorOpened: () => play('door_open'),
    packWoke: (e, c) => play('goblin_notice', c.at(e.id)),
    packMoved: (e, c) => { if (c.steps % 3 === 0) play('goblin_chatter', c.at(e.id)); },
    combatStart: (e, c) => (e.boss ? play('king_roar') : play('goblin_chatter', c.at(e.packId))),
    swing: (e) => { weapon = WEAPONS.includes(e.weapon) ? e.weapon : 'fist'; play('swing_' + weapon); },
    hit: (e, c) => {
      play(e.big ? 'big_hit' : 'hit');
      if (weapon !== 'fist') play('hit_' + weapon);
      play(e.killed ? 'goblin_death' : 'goblin_hurt', c.at(e.id));
    },
    glance: () => play('block', { volume: 0.6 }),
    stunned: (e) => { if (e.turns > 0) play('stunned', { volume: 0.7 }); },
    gobWindup: (e, c) => (e.heavy ? play('king_roar') : play('goblin_attack', c.at(e.id))),
    gobAttack: (e) => {
      if (e.dodged) return play('dodge');
      if (e.blocked > 0) play(e.dmg > 0 ? 'armour_absorb' : 'block');
      if (e.dmg > 0) play('player_hurt', { intensity: e.heavy ? 1 : 0.6 });
    },
    spell: (e) => { play('spell_cast'); if (e.result !== 'hit') setTimeout(() => play('spell_absorbed'), 200); },
    playerDown: () => { music(null); play('player_death'); },
    drank: (e) => { play('drink'); setTimeout(() => play({ health: 'potion_heal', strength: 'potion_strength' }[e.type] || 'potion_magic'), 260); },
    fx: (e) => { if (!e.on) play('effect_off'); },
    smoke: () => play('smoke_bomb'),
    fled: (e) => { if (e.how === 'bribe') play('gold_dropped'); if (e.how !== 'smoke') play(e.ok ? 'flee_success' : 'flee_fail'); },
    combatEnd: (e) => { if (e.xp) play('xp_gain'); },
    loot: (e) => { if (e.gold) play(e.gold >= 25 ? 'coins_large' : 'coins_small'); const b = best(e.items); if (b?.tier >= 2) item(b); },
    chestOpened: (e) => { play('chest_open'); if (e.gold) setTimeout(() => play('coins_large'), 250); const b = best(e.items); if (b?.tier >= 2) setTimeout(() => item(b), 400); },
    took: (e) => item(e.item),
    equipped: (e) => { if (e.item) item(e.item); },
    dropped: () => play('back'),
    levelUp: () => play('level_up'),
    statUp: () => play('potion_strength'),
    shopOpen: () => play('shop_greet'),
    bought: () => play('buy'),
    sold: () => play('sell'),
    poor: () => play('cannot_afford'),
    restOpen: () => play('campfire'),
    healed: () => play('heal'),
    stairs: () => play('stairs_down'),
    refused: () => play('back', { volume: 0.6 }),
    ended: (e) => { music(null); play({ won: 'jingle_win', escaped: 'jingle_escaped' }[e.ending] || 'jingle_gameover'); },
  };

  return {
    unlock, volumes, music, play,
    event(e, ctx) { EVENTS[e.t]?.(e, ctx); },
    ui(name) { play({ click: 'click', page: 'page_flip', deal: 'page_flip', error: 'back' }[name] || 'click'); },
    ambient(name, { pan = 0, distance = 1 } = {}) { if (AMBIENT.has(name)) play(name, { pan, distance, volume: name === 'drip' ? 0.5 : 0.8 }); },
    poked(what) { if (what === 'pot') play('pot_break'); else if (what === 'plant') play('plant_rustle'); }, // creatures sound through ambient()
    // A quiet heartbeat while the player is close to death.
    heartbeat(on) {
      if (on === !!heart) return;
      if (heart) { clearInterval(heart); heart = 0; return; }
      play('heartbeat');
      heart = setInterval(() => { if (!document.hidden) play('heartbeat'); }, 1500);
    },
  };
}
