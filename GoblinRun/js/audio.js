// GoblinRun sound engine. Plain ES module, Web Audio, no libraries.
// Every sound is a "recipe": layers of Kenney samples (plus, in a few marked places,
// synthesised noise or tone). Nothing runs until init() is called from a user gesture.
//
//   init()                      call inside a click/tap handler
//   preload(names?)             decode the files those recipes use (all recipes if omitted)
//   play(name, {volume, pan, intensity, distance, kind})
//   startLoop(name, {volume, fade}) / stopLoop(name, fade)     stopLoop() with no name stops all
//   setVolume('music'|'effects', 0..1) / setMuted(bool) / isMuted()

const ASSETS = new URL('../assets/', import.meta.url);
const DIRS = { i: 'Impacts-Audio', f: 'Interface-Audio', r: 'RPG-Audio', u: 'UI-Audio' };
const MAX_VOICES = 16, MAX_PER_NAME = 4, MIN_GAP = 0.03;

// ---------------------------------------------------------------- file groups
const range = (prefix, from, to, pad = 0) =>
  Array.from({ length: to - from + 1 }, (_, k) => prefix + String(from + k).padStart(pad, '0'));
const imp = (name) => range(`i:${name}_`, 0, 4, 3);

const concrete = imp('footstep_concrete'), wood = imp('footstep_wood'), grass = imp('footstep_grass');
const carpet = imp('footstep_carpet'), soft = imp('impactSoft_medium'), softH = imp('impactSoft_heavy');
const punch = imp('impactPunch_medium'), punchH = imp('impactPunch_heavy'), mining = imp('impactMining');
const plate = imp('impactPlate_medium'), plateH = imp('impactPlate_heavy'), plank = imp('impactPlank_medium');
const metalL = imp('impactMetal_light'), metalM = imp('impactMetal_medium'), woodH = imp('impactWood_heavy');
const woodL = imp('impactWood_light'), generic = imp('impactGeneric_light');
const uiClick = range('u:click', 1, 5), rpgStep = range('r:footstep', 0, 9, 2);
const cloth = range('r:cloth', 1, 4), creak = range('r:creak', 1, 3), knife = ['r:knifeSlice', 'r:knifeSlice2'];
const drops = range('f:drop_', 1, 4, 3), glitch = range('f:glitch_', 1, 4, 3), tick = ['f:tick_001', 'f:tick_002'];
const bookFlip = range('r:bookFlip', 1, 3);

// Measured fundamental (Hz) of the samples used as musical instruments.
const INSTR = {
  celesta: { file: 'f:glass_001', hz: 1920 },
  musicbox: { file: 'i:impactGlass_medium_004', hz: 898 },
  tin: { file: 'i:impactTin_medium_004', hz: 690 },
  thumb: { file: 'f:bong_001', hz: 222 },
  reed: { file: 'f:question_004', hz: 497 },
};

// ---------------------------------------------------------------- recipe helpers
const NOTE = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
export function hz(note) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(note);
  return 440 * 2 ** ((NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)) / 12 + (+m[3] - 4));
}
// One note on a sampled instrument.
function note(inst, name, at, gain = 0.5, extra = {}) {
  const i = INSTR[inst];
  return { s: [i.file], ratio: hz(name) / i.hz, at, gain, ...extra };
}
// A held note: a seamless tone cut from the reed sample (see sustainTone), so it can last any length.
// The slow, tiny vibrato keeps it from sounding like a test signal.
function pad(name, at, dur, gain = 0.2, extra = {}) {
  return note('reed', name, at, gain * 0.72, { sustain: true, vib: [4.6, 0.07], dur, env: [Math.min(0.35, dur / 3), Math.min(0.6, dur / 2)], ...extra });
}
// A goblin syllable: a few milliseconds of a creak looped fast enough to become a voice,
// then shaped by two "mouth" filters. `f0` is the voice pitch in Hz.
function syl(at, f0, dur, vowel, bend = [0, 0], gain = 0.5, extra = {}) {
  const [a, b] = VOWELS[vowel];
  const base = { s: creak, grain: [f0 * 0.94, f0 * 1.06], at, dur, bend, env: [0.012, dur * 0.45], voice: true, ...extra };
  return [
    { ...base, gain: [gain * 0.85, gain], filt: ['bandpass', a, 3.5] },
    { ...base, gain: [gain * 0.5, gain * 0.65], filt: ['bandpass', b, 5] },
  ];
}
const VOWELS = { a: [800, 1350], e: [520, 2000], i: [340, 2500], o: [480, 900], u: [330, 800], ae: [700, 1750] };
const VOWEL_KEYS = Object.keys(VOWELS);
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
const between = (v, r) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * r() : v);

export const GOBLIN_KINDS = {
  Normal: { pitch: 1, tempo: 1 },
  Slimy: { pitch: 0.9, tempo: 0.92, wet: true },
  Tough: { pitch: 0.6, tempo: 0.9, drive: 5 },
  Dumb: { pitch: 0.74, tempo: 0.62, vib: [5.5, 2.6] },
  Slow: { pitch: 0.44, tempo: 0.5 },
  Fast: { pitch: 1.65, tempo: 1.8 },
};

function goblinKind(layers, kindName, r) {
  const k = GOBLIN_KINDS[kindName] || GOBLIN_KINDS.Normal;
  const out = layers.map((l) => {
    const c = { ...l, at: between(l.at || 0, r) / k.tempo };
    if (l.dur) c.dur = l.dur / k.tempo;
    if (l.env) c.env = [l.env[0] / k.tempo, l.env[1] / k.tempo];
    if (l.voice) {
      c.grain = [l.grain[0] * k.pitch, l.grain[1] * k.pitch];
      const formant = k.pitch ** 0.75; // small goblin, small mouth
      c.filt = [l.filt[0], l.filt[1] * formant, l.filt[2]];
      if (k.drive) c.drive = k.drive;
      if (k.vib) c.vib = k.vib;
    } else {
      c.semi = between(l.semi || 0, r) + 12 * Math.log2(k.pitch);
    }
    return c;
  });
  if (k.wet) {
    const end = Math.max(...out.map((l) => l.at + (l.dur || 0.15)));
    for (let t = 0.02; t < end; t += 0.09) {
      out.push({ s: drops, at: t + r() * 0.04, semi: [3, 12], gain: [0.1, 0.22], bend: [-3, 6] });
    }
    out.push({ s: soft, at: 0, semi: -3, gain: 0.3, filt: ['bandpass', 600, 2, 2200] });
  }
  return out;
}

// ---------------------------------------------------------------- recipes
// Layer fields: s (files, one picked at random) | synth ('noise','sine','triangle','sawtooth')
// semi (semitones, number or [min,max]) | ratio (exact rate) | gain | at (s) | from (s or 'peak')
// dur | rev (reverse) | filt/filt2 [type, Hz, Q, sweepToHz] | env [attack, release] | xfade
// bend [fromSemi, toSemi] | vib [Hz, semitones] | trem [Hz, depth] | drive | verb | echo (sends)
// rep [count, gap, gainMul, semiStep] | pan (-1..1 or range) | grain (Hz) | sustain (loop the reed tone)
// min (only when intensity >= min)
export const RECIPES = {};
function R(name, group, desc, layers, opts = {}) {
  RECIPES[name] = { group, desc, layers, ...opts };
}

// ---- movement
R('step_stone', 'Movement', 'Concrete footstep with a UI click dropped two octaves as the heel thud', [
  { s: [...concrete, ...rpgStep], semi: [-3, 1], gain: [0.6, 0.85] },
  { s: uiClick, semi: [-28, -22], gain: [0.45, 0.65], filt: ['lowpass', 900, 0.7], verb: 0.25 },
], { vary: 0.04 });
R('step_wet', 'Movement', 'Soft impact with a sweeping filter (squelch) and a tiny menu "drop" blip', [
  { s: concrete, semi: [-5, -2], gain: 0.45 },
  { s: soft, semi: [-2, 3], gain: 0.55, filt: ['bandpass', 500, 2.5, 2600] },
  { s: drops, at: [0.03, 0.07], semi: [5, 11], gain: [0.12, 0.25], bend: [-4, 7], verb: 0.4 },
]);
R('step_wood', 'Movement', 'Wooden footstep, low UI click thud, and a sliver of door creak', [
  { s: wood, semi: [-3, 1], gain: 0.8 },
  { s: uiClick, semi: [-22, -18], gain: 0.3, filt: ['lowpass', 700, 0.7] },
  { s: creak, from: 'peak', dur: 0.09, semi: [-9, -4], gain: [0, 0.07], env: [0.02, 0.05], filt: ['lowpass', 900, 0.7] },
]);
R('turn', 'Movement', 'Short cloth rustle swept through a filter, with a boot scrape', [
  { s: cloth, from: 0.05, dur: 0.2, semi: [1, 5], gain: 0.55, filt: ['bandpass', 900, 0.8, 2400], env: [0.07, 0.11], pan: [-0.3, 0.3] },
  { s: rpgStep, at: 0.11, semi: [3, 7], gain: 0.22, filt: ['highpass', 500, 0.7] },
]);
R('bump', 'Movement', 'Heavy soft thud and a low wood knock: face meets wall', [
  { s: softH, semi: [-6, -3], gain: 0.8, dur: 0.3, env: [0.002, 0.18] },
  { s: woodL, semi: [-14, -10], gain: 0.5, dur: 0.25, env: [0.002, 0.15], verb: 0.3 },
  { s: woodL, semi: [-4, -1], gain: 0.4, dur: 0.16, env: [0.001, 0.1] },
]);
R('door_open', 'Movement', 'Latch, a creak slowed to half speed, then the RPG door', [
  { s: ['r:metalLatch'], semi: [-4, 0], gain: 0.5 },
  { s: creak, at: 0.1, semi: [-11, -7], gain: 0.5, verb: 0.35 },
  { s: ['r:doorOpen_1', 'r:doorOpen_2'], at: 0.2, semi: [-3, 0], gain: 0.7, verb: 0.3 },
]);
R('door_close', 'Movement', 'RPG door close with a low plank boom echoing down the corridor', [
  { s: range('r:doorClose_', 1, 4), semi: [-3, 0], gain: 0.75, verb: 0.35 },
  { s: plank, at: 0.3, semi: [-12, -9], gain: 0.45, filt: ['lowpass', 800, 0.7], verb: 0.5 },
]);
R('door_locked', 'Movement', 'Metal click rattled three times against a wood knock', [
  { s: ['r:metalClick'], semi: [-5, -2], gain: 0.7, rep: [3, 0.11, 0.85, 1] },
  { s: woodH, semi: [-4, -1], gain: 0.4, rep: [2, 0.13, 0.8, 0] },
  { s: ['r:metalLatch'], at: 0.34, semi: -8, gain: 0.4 },
]);
R('stairs_down', 'Movement', 'Five footsteps, each lower, quieter and more echoey, into a deep "bong"', [
  { s: concrete, semi: -2, gain: 0.8, verb: 0.15 },
  { s: concrete, at: 0.22, semi: -5, gain: 0.66, verb: 0.3 },
  { s: concrete, at: 0.44, semi: -8, gain: 0.54, verb: 0.5 },
  { s: concrete, at: 0.66, semi: -11, gain: 0.43, verb: 0.7 },
  { s: concrete, at: 0.88, semi: -14, gain: 0.34, verb: 0.9 },
  note('thumb', 'A1', 0.95, 0.35, { verb: 0.9 }),
]);

// ---- combat
R('swing_fist', 'Combat', 'Cloth rustle reversed and sped up into a whoosh', [
  { s: cloth, rev: true, from: 'peak', dur: 0.16, semi: [4, 8], gain: 0.7, filt: ['bandpass', 700, 1, 1800], env: [0.08, 0.06] },
]);
R('swing_dagger', 'Combat', 'Three rapid knife slices, each higher than the last', [
  { s: knife, from: 0.04, dur: 0.11, semi: [4, 6], gain: 0.55, env: [0.005, 0.07], pan: -0.25 },
  { s: knife, at: [0.09, 0.11], from: 0.04, dur: 0.11, semi: [7, 9], gain: 0.62, env: [0.005, 0.07], pan: 0.25 },
  { s: knife, at: [0.19, 0.22], from: 0.04, dur: 0.14, semi: [10, 12], gain: 0.75, env: [0.005, 0.09] },
]);
R('swing_sword', 'Combat', 'Slowed knife slice plus reversed cloth, panned across the screen', [
  { s: cloth, rev: true, from: 'peak', dur: 0.3, semi: [-5, -2], gain: 0.55, filt: ['bandpass', 350, 1, 1600], env: [0.2, 0.08], pan: -0.7 },
  { s: knife, at: 0.2, semi: [-8, -5], gain: 0.75, bend: [2, -5], pan: 0.5, verb: 0.25 },
  { s: ['r:drawKnife2'], at: 0.22, semi: [-7, -4], gain: 0.2, pan: 0.7 },
]);
R('swing_axe', 'Combat', 'Wood chop, a slow heavy whoosh and a synth sine dropping as the shockwave', [
  { s: cloth, rev: true, from: 'peak', dur: 0.32, semi: [-9, -7], gain: 0.55, filt: ['lowpass', 500, 1, 1400], env: [0.25, 0.05] },
  { s: ['r:chop'], at: 0.3, semi: [-5, -2], gain: 0.9 },
  { s: mining, at: 0.3, semi: [-9, -6], gain: 0.55, dur: 0.6, env: [0.003, 0.4], verb: 0.4 },
  { synth: 'sine', freq: [105, 115], at: 0.31, dur: 0.55, bend: [0, -22], gain: 0.55, env: [0.008, 0.4] },
  { s: plank, at: 0.3, semi: [0, 3], gain: 0.5 },
  { synth: 'noise', at: 0.31, dur: 0.45, gain: 0.3, filt: ['lowpass', 1800, 0.7, 120], env: [0.01, 0.35] },
]);
R('swing_spear', 'Combat', 'Fast thin slice, a shove thud, then boots skidding away (push-back)', [
  { s: ['r:knifeSlice2'], from: 0.02, dur: 0.18, semi: [1, 3], gain: 0.6, bend: [-4, 3], env: [0.02, 0.08] },
  { s: woodH, at: 0.14, semi: [-3, 0], gain: 0.55 },
  { s: punch, at: 0.14, semi: [-4, -2], gain: 0.6 },
  { s: rpgStep, at: 0.26, semi: [-4, -1], gain: 0.45, rep: [3, 0.09, 0.65, -2] },
  { synth: 'noise', at: 0.22, dur: 0.32, gain: 0.14, filt: ['bandpass', 1400, 1, 500], env: [0.03, 0.2] },
]);
R('hit', 'Combat', 'Punch impact with a low click underneath', [
  { s: punch, semi: [-2, 2], gain: 0.85 },
  { s: uiClick, semi: [-20, -17], gain: 0.35 },
], { vary: 0.05 });
R('big_hit', 'Combat', 'Two heavy punches an octave apart, mining crack and a synth sub drop', [
  { s: punchH, semi: [-4, -2], gain: 0.9 },
  { s: punchH, at: 0.015, semi: [-14, -12], gain: 0.7, verb: 0.35 },
  { s: mining, semi: [0, 3], gain: 0.75, dur: 0.45, env: [0.002, 0.28] },
  { s: plank, semi: [2, 5], gain: 0.55, dur: 0.3, env: [0.002, 0.2] },
  { s: punch, semi: [3, 5], gain: 0.6 },
  { synth: 'sine', freq: 95, dur: 0.4, bend: [0, -18], gain: 0.45, env: [0.004, 0.3] },
]);
R('block', 'Combat', 'Heavy plate clang with a tin ring', [
  { s: plate, semi: [-2, 2], gain: 0.75, verb: 0.2 },
  { s: imp('impactTin_medium'), semi: [2, 6], gain: 0.35 },
  { s: metalM, at: 0.02, semi: [3, 7], gain: 0.25 },
]);
R('armour_absorb', 'Combat', 'Muffled plate hit and leather creak: the blow soaks in', [
  { s: plateH, semi: [-7, -4], gain: 0.8, filt: ['lowpass', 1200, 0.8] },
  { s: ['r:dropLeather'], semi: [-4, 0], gain: 0.5 },
  { s: soft, semi: -5, gain: 0.4 },
]);
R('dodge', 'Combat', 'Two cloth whooshes passing left to right, high and fast', [
  { s: cloth, from: 'peak', dur: 0.12, semi: [6, 9], gain: 0.6, filt: ['highpass', 900, 0.8], env: [0.04, 0.07], pan: -0.6, bend: [-3, 4] },
  { s: cloth, rev: true, from: 'peak', at: 0.08, dur: 0.14, semi: [9, 12], gain: 0.5, filt: ['highpass', 1500, 0.8], env: [0.06, 0.06], pan: 0.6 },
  { s: carpet, at: 0.2, gain: 0.3 },
]);
R('hit_dagger', 'Combat', 'Three quick light stabs: soft impacts with slice edges', [
  { s: soft, semi: [1, 4], gain: 0.7, rep: [3, 0.095, 1.08, 2] },
  { s: knife, from: 'peak', dur: 0.05, semi: [3, 8], gain: 0.4, rep: [3, 0.095, 1, 1] },
]);
R('hit_sword', 'Combat', 'Punch, sword-length slice and a plate shimmer', [
  { s: punch, semi: [-5, -3], gain: 0.8 },
  { s: knife, semi: [-4, -2], gain: 0.6, dur: 0.35, env: [0.002, 0.2] },
  { s: plate, semi: [4, 7], gain: 0.2, verb: 0.3 },
]);
R('hit_axe', 'Combat', 'Chop into wood and meat, ground crack, synth shockwave', [
  { s: ['r:chop'], semi: [-4, -1], gain: 0.9 },
  { s: punchH, semi: [-7, -5], gain: 0.7 },
  { s: mining, at: 0.04, semi: [-12, -10], gain: 0.5, verb: 0.5 },
  { synth: 'sine', freq: 80, dur: 0.6, bend: [0, -20], gain: 0.5, env: [0.005, 0.45] },
  { s: mining, semi: [1, 4], gain: 0.55, dur: 0.4, env: [0.002, 0.25] },
  { s: ['r:chop'], at: 0.012, semi: [2, 4], gain: 0.6 },
]);
R('hit_spear', 'Combat', 'Sharp tin-and-wood jab, then a scrape as the target slides back', [
  { s: imp('impactTin_medium'), semi: [-7, -4], gain: 0.45 },
  { s: punch, semi: [1, 3], gain: 0.7 },
  { s: rpgStep, at: 0.12, semi: [-6, -3], gain: 0.45, rep: [3, 0.1, 0.7, -2] },
]);

// ---- goblins (play with {kind: 'Slimy'|'Tough'|'Dumb'|'Normal'|'Slow'|'Fast'})
R('goblin_chatter', 'Goblins', 'Door creak looped into a voice: random babbling syllables', (r) => {
  const out = [];
  let t = 0;
  for (let n = 3 + Math.floor(r() * 3); n > 0; n--) {
    const d = 0.07 + r() * 0.09;
    out.push({ s: uiClick, at: t, semi: [-8, 2], gain: 0.12 });
    out.push(...syl(t + 0.01, 190 + r() * 110, d, pick(VOWEL_KEYS, r), [r() * 4 - 2, r() * 6 - 3], 0.45));
    t += d + 0.02 + r() * 0.05;
  }
  return out;
}, { goblin: true });
R('goblin_notice', 'Goblins', 'Creak-voice "eh? HEY!" rising sharply', [
  ...syl(0, 190, 0.13, 'e', [-1, 3], 0.4),
  ...syl(0.22, 280, 0.3, 'ae', [-3, 6], 0.65),
  { s: uiClick, at: 0.21, semi: -6, gain: 0.3 },
], { goblin: true });
R('goblin_attack', 'Goblins', 'Short creak-voice "hyah!" with a cloth lunge', [
  ...syl(0, 250, 0.2, 'a', [4, -4], 0.65),
  { s: cloth, from: 'peak', dur: 0.1, semi: [2, 5], gain: 0.25, env: [0.02, 0.06] },
], { goblin: true });
R('goblin_hurt', 'Goblins', 'Falling creak-voice yelp over a soft impact', [
  { s: soft, semi: [-1, 3], gain: 0.4 },
  ...syl(0.01, 360, 0.09, 'i', [0, -3], 0.55),
  ...syl(0.1, 270, 0.17, 'ae', [1, -7], 0.45),
], { goblin: true });
R('goblin_death', 'Goblins', 'Long sliding creak-voice wail, then the body thumps down', [
  ...syl(0, 340, 0.16, 'i', [2, -2], 0.55),
  ...syl(0.15, 300, 0.55, 'o', [0, -17], 0.6, { vib: [11, 1.2] }),
  { s: softH, at: 0.68, semi: [-4, -1], gain: 0.65 },
  { s: ['r:dropLeather'], at: 0.72, semi: -4, gain: 0.35 },
], { goblin: true });
R('king_roar', 'Goblins', 'Two creak-voices an octave down and distorted, reversed bell swell, cave rumble', [
  { s: ['i:impactBell_heavy_000'], rev: true, from: 0.8, semi: -10, gain: 0.45, dur: 0.6, env: [0.4, 0.1] },
  ...syl(0.4, 78, 1.25, 'a', [-4, 3], 0.7, { drive: 8, vib: [17, 1.4], verb: 0.5 }),
  ...syl(0.42, 59, 1.3, 'o', [3, -6], 0.6, { drive: 8, vib: [13, 1.8], verb: 0.5 }),
  ...syl(1.3, 96, 0.5, 'ae', [3, -8], 0.45, { drive: 10, verb: 0.6 }),
  { s: mining, at: 0.42, semi: [-16, -14], gain: 0.6, verb: 0.6 },
  { synth: 'noise', at: 0.4, dur: 1.4, gain: 0.3, filt: ['lowpass', 260, 1, 90], env: [0.15, 0.7], trem: [21, 0.6] },
]);

// ---- player
R('player_hurt', 'Player', 'Soft body blow and a low creak-voice "oof"', [
  { s: softH, semi: [-3, 0], gain: 0.7 },
  ...syl(0.02, 135, 0.24, 'u', [2, -6], 0.6),
]);
R('player_death', 'Player', 'Long falling groan, cloth and leather collapse, one low bell toll', [
  { s: punchH, semi: -6, gain: 0.7 },
  ...syl(0.05, 150, 0.8, 'o', [1, -12], 0.55, { vib: [6, 0.8], verb: 0.4 }),
  { s: cloth, at: 0.55, semi: -7, gain: 0.45 },
  { s: softH, at: 0.85, semi: -7, gain: 0.8, verb: 0.4 },
  { s: ['r:dropLeather'], at: 0.95, semi: -6, gain: 0.4 },
  { s: ['i:impactBell_heavy_001'], at: 1.15, semi: -12, gain: 0.45, dur: 2.2, env: [0.01, 1.4], verb: 0.6 },
]);
R('heartbeat', 'Player', 'Loop: menu "bong" slowed two octaves, lub-dub, for low health', [
  { s: ['f:bong_001'], ratio: 0.3, at: 0.02, gain: 0.9, filt: ['lowpass', 260, 0.8] },
  { s: carpet, semi: -12, at: 0.02, gain: 0.55, filt: ['lowpass', 300, 0.8] },
  { s: ['f:bong_001'], ratio: 0.25, at: 0.24, gain: 0.65, filt: ['lowpass', 220, 0.8] },
  { s: carpet, semi: -14, at: 0.24, gain: 0.4, filt: ['lowpass', 260, 0.8] },
  { s: carpet, semi: -3, at: 0.02, gain: 0.3, filt: ['lowpass', 1100, 0.8] },
  { s: carpet, semi: -5, at: 0.24, gain: 0.22, filt: ['lowpass', 1000, 0.8] },
], { loop: 0.95, bus: 'effects', tail: 0.6 });

// ---- magic
R('spell_cast', 'Magic', 'Reversed bell and glass swelling up, synth tone rising under glitch sparks', [
  { s: ['i:impactBell_heavy_000'], rev: true, semi: [1, 3], gain: 0.5, dur: 1.0, from: 0.5, env: [0.6, 0.05], verb: 0.5 },
  { s: ['f:glass_004'], rev: true, semi: -17, gain: 0.3, at: 0.2, env: [0.5, 0.05], verb: 0.6 },
  { synth: 'triangle', freq: 165, dur: 1.0, bend: [0, 19], gain: 0.22, vib: [9, 0.6], env: [0.5, 0.15] },
  { s: glitch, at: 0.5, semi: [-7, 5], gain: 0.25, rep: [7, 0.075, 1.05, 2] },
  note('celesta', 'E5', 1.0, 0.45, { verb: 0.8, echo: 0.4 }),
  note('celesta', 'A#5', 1.02, 0.35, { verb: 0.8 }),
  { s: punch, at: 1.0, semi: -10, gain: 0.4 },
]);
R('spell_absorbed', 'Magic', 'Falling glass arpeggio sucked into a soft "bloop"', [
  note('celesta', 'B6', 0, 0.3, { verb: 0.5 }),
  note('celesta', 'F#6', 0.07, 0.3, { verb: 0.5 }),
  note('celesta', 'D6', 0.14, 0.3, { verb: 0.5 }),
  { s: ['i:impactBell_heavy_003'], rev: true, semi: 7, gain: 0.35, at: 0.02, dur: 0.4, from: 0.25, env: [0.3, 0.03], filt: ['lowpass', 5000, 1, 400] },
  { s: ['f:drop_004'], at: 0.42, semi: -7, gain: 0.7, bend: [6, -6] },
]);
R('stunned', 'Magic', 'Wobbling plucks circling the head, like cartoon stars', [
  { s: punch, semi: -5, gain: 0.4 },
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => note('tin', ['E5', 'G5', 'F5', 'G#5'][i % 4], 0.08 + i * 0.115, 0.42 * (1 - i * 0.09), {
    pan: Math.sin(i * 1.6) * 0.8, vib: [13, 1.4], verb: 0.25,
  })),
]);

// ---- loot and potions
R('chest_open', 'Loot', 'Latch, creak, then a cooking pot knock for the heavy lid', [
  { s: ['r:metalLatch'], semi: [-3, 1], gain: 0.7 },
  { s: creak, at: 0.14, semi: [-8, -5], gain: 0.55, verb: 0.2 },
  { s: ['r:metalPot1'], at: 0.55, from: 0.15, dur: 0.3, semi: -10, gain: 0.3, filt: ['lowpass', 900, 0.8], env: [0.003, 0.2] },
  { s: woodH, at: 0.55, semi: -5, gain: 0.45 },
]);
R('coins_small', 'Loot', 'Short coin handling with two bright metal ticks', [
  { s: ['r:handleCoins2'], semi: [-1, 3], gain: 0.8 },
  { s: metalL, at: 0.05, semi: [9, 14], gain: [0.1, 0.22], rep: [2, 0.07, 0.8, 2] },
]);
R('coins_large', 'Loot', 'Two coin handfuls plus a shower of pitched-up metal hits', [
  { s: ['r:handleCoins'], semi: [-3, 0], gain: 0.85 },
  { s: ['r:handleCoins2'], at: 0.28, semi: [-2, 2], gain: 0.7 },
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ s: metalL, at: [0.05 + i * 0.07, 0.11 + i * 0.07], semi: [6, 16], gain: [0.1, 0.28], pan: [-0.6, 0.6] })),
  { s: ['r:metalPot2'], at: 0.1, from: 'peak', dur: 0.5, semi: 3, gain: 0.12, env: [0.01, 0.35] },
]);
R('item_common', 'Loot', 'Leather handling and one plain tin note', [
  { s: ['r:handleSmallLeather', 'r:handleSmallLeather2'], semi: [-2, 2], gain: 0.7 },
  note('tin', 'A5', 0.12, 0.3),
]);
R('item_rare', 'Loot', 'Glass "celesta" arpeggio with tick sparkles', [
  { s: ['r:handleSmallLeather'], gain: 0.4 },
  note('celesta', 'E6', 0.05, 0.4, { verb: 0.5 }),
  note('celesta', 'G#6', 0.14, 0.4, { verb: 0.5 }),
  note('celesta', 'B6', 0.23, 0.4, { verb: 0.5 }),
  note('celesta', 'E7', 0.32, 0.45, { verb: 0.7, echo: 0.4 }),
  { s: tick, at: 0.35, semi: [8, 16], gain: [0.08, 0.2], rep: [6, 0.06, 0.85, 1], pan: [-0.5, 0.5] },
]);
R('item_legendary', 'Loot', 'Reversed bell into a held reed chord, music-box run and sparkle shower', [
  { s: ['i:impactBell_heavy_000'], rev: true, from: 0.7, dur: 0.75, semi: 3, gain: 0.45, env: [0.6, 0.05] },
  pad('C4', 0.65, 1.7, 0.2, { verb: 0.5 }), pad('E4', 0.67, 1.7, 0.16, { verb: 0.5 }), pad('G4', 0.69, 1.7, 0.16, { verb: 0.5 }),
  note('thumb', 'C3', 0.65, 0.5),
  ...['C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7'].map((n, i) => note('musicbox', n, 0.7 + i * 0.09, 0.42, { verb: 0.6, echo: 0.3 })),
  { s: tick, at: 1.1, semi: [6, 18], gain: [0.08, 0.2], rep: [14, 0.075, 0.9, 0], pan: [-0.8, 0.8] },
]);
R('drink', 'Potions', 'Cork pop (menu "drop" sped up) then three slowed drops as gulps', [
  { s: ['f:drop_002'], semi: 9, gain: 0.45 },
  { s: drops, at: 0.2, semi: [-9, -7], gain: 0.75, bend: [-3, 5] },
  { s: drops, at: 0.38, semi: [-11, -9], gain: 0.7, bend: [-3, 5] },
  { s: drops, at: 0.57, semi: [-13, -11], gain: 0.65, bend: [-3, 6] },
  { s: ['f:glass_002'], at: 0.82, semi: -10, gain: 0.18 },
]);
R('potion_heal', 'Potions', 'Warm rising music-box chord over a soft reed pad', [
  pad('F4', 0, 1.1, 0.18, { verb: 0.5 }), pad('A4', 0.12, 1.0, 0.14, { verb: 0.5 }),
  ...['F5', 'A5', 'C6', 'F6'].map((n, i) => note('musicbox', n, 0.1 + i * 0.13, 0.35, { verb: 0.7 })),
]);
R('potion_strength', 'Potions', 'Creak-voice growl swelling upward, ending on a metal slam', [
  ...syl(0, 90, 0.65, 'a', [-5, 9], 0.6, { drive: 6 }),
  { synth: 'sawtooth', freq: 55, dur: 0.65, bend: [0, 12], gain: 0.2, filt: ['lowpass', 200, 3, 1600], env: [0.3, 0.1] },
  { s: plateH, at: 0.6, semi: [-5, -3], gain: 0.7, verb: 0.3 },
  { s: punchH, at: 0.6, semi: -5, gain: 0.6 },
]);
R('potion_magic', 'Potions', 'Glass shimmer and a fast-trembling synth tone: a bubble closing', [
  { s: ['f:glass_004'], semi: -19, gain: 0.35, verb: 0.6 },
  { synth: 'sine', freq: 660, dur: 1.0, bend: [-5, 0], gain: 0.2, trem: [14, 0.8], env: [0.3, 0.45], verb: 0.5 },
  { synth: 'sine', freq: 990, dur: 1.0, bend: [-5, 0], gain: 0.12, trem: [11, 0.8], env: [0.4, 0.45], verb: 0.5 },
  { s: ['f:drop_003'], semi: -5, at: 0.02, gain: 0.45, bend: [-8, 8] },
  note('celesta', 'D6', 0.5, 0.25, { verb: 0.8 }),
]);
R('effect_off', 'Potions', 'Two falling notes and a deflating filter sweep', [
  note('tin', 'E5', 0, 0.35), note('tin', 'A4', 0.17, 0.35, { verb: 0.3 }),
  { s: ['f:bong_001'], ratio: 1, at: 0.17, gain: 0.3, bend: [0, -10] },
  { synth: 'noise', dur: 0.5, gain: 0.1, filt: ['lowpass', 3000, 1, 200], env: [0.05, 0.3] },
]);

// ---- escape
R('smoke_bomb', 'Escape', 'Glass smash, soft thud and a long synth-noise hiss', [
  { s: imp('impactGlass_light'), semi: [-6, -3], gain: 0.5 },
  { s: softH, semi: -6, gain: 0.7 },
  { synth: 'noise', at: 0.05, dur: 1.2, gain: 0.45, filt: ['bandpass', 4200, 0.6, 600], env: [0.02, 0.9], verb: 0.3 },
  { synth: 'noise', at: 0.05, dur: 0.5, gain: 0.3, filt: ['lowpass', 500, 0.7], env: [0.01, 0.4] },
]);
R('flee_success', 'Escape', 'Footsteps speeding away into the echo, then a relieved two-note chirp', [
  ...[0, 1, 2, 3, 4, 5, 6].map((i) => ({ s: concrete, at: i * (0.13 - i * 0.005), semi: [-1, 2], gain: 0.85 * 0.8 ** i, verb: i * 0.12, pan: -i * 0.1 })),
  note('musicbox', 'E5', 0.75, 0.35, { verb: 0.4 }), note('musicbox', 'A5', 0.88, 0.4, { verb: 0.4 }),
]);
R('flee_fail', 'Escape', 'Two hurried steps, a stumble thud, and a sour falling pair of notes', [
  { s: concrete, gain: 0.7 }, { s: concrete, at: 0.12, gain: 0.75 },
  { s: softH, at: 0.24, semi: -3, gain: 0.75 }, { s: woodL, at: 0.26, semi: -9, gain: 0.35 },
  note('tin', 'D#5', 0.45, 0.35), note('tin', 'A4', 0.62, 0.4, { bend: [0, -2] }),
]);
R('gold_dropped', 'Escape', 'Coins scattering: pitched metal pings bouncing away from each other', [
  { s: softH, semi: -2, gain: 0.7, dur: 0.25, env: [0.002, 0.15] },
  { s: ['r:dropLeather'], semi: -3, gain: 0.6 },
  { s: ['r:handleCoins2'], at: 0.08, semi: -2, gain: 0.45 },
  ...[0.12, 0.2, 0.31, 0.38, 0.47, 0.52, 0.61, 0.67, 0.77, 0.9, 0.99].map((t, i) => ({
    s: metalL, at: [t, t + 0.05], semi: [13 - i, 16 - i], gain: 0.45 * 0.9 ** i, pan: [-0.8, 0.8], verb: 0.3,
  })),
]);

// ---- shop and rest
R('shop_greet', 'Shop', 'Door-chime from two glass notes, then a cheery creak-voice "hel-lo!"', [
  note('musicbox', 'G5', 0, 0.3, { verb: 0.4 }), note('musicbox', 'E5', 0.16, 0.3, { verb: 0.4 }),
  ...syl(0.4, 200, 0.13, 'e', [0, 2], 0.45), ...syl(0.56, 245, 0.28, 'o', [1, 4], 0.55),
]);
R('buy', 'Shop', 'Coins on the counter and a rising two-note "ka-ching"', [
  { s: ['r:handleCoins2'], semi: [-1, 2], gain: 0.7 },
  { s: ['r:bookPlace1'], at: 0.05, gain: 0.45 },
  note('celesta', 'B5', 0.2, 0.3), note('celesta', 'E6', 0.29, 0.35, { verb: 0.3 }),
]);
R('sell', 'Shop', 'Leather pouch set down, coins sliding back to you, falling-then-up pluck', [
  { s: ['r:dropLeather'], gain: 0.55 },
  { s: ['r:handleCoins'], at: 0.14, semi: [1, 4], dur: 0.45, gain: 0.7, env: [0.005, 0.2] },
  note('tin', 'E6', 0.42, 0.28), note('tin', 'A5', 0.5, 0.28),
]);
R('cannot_afford', 'Shop', 'Goblin creak-voice "nuh-uh" with two dull bongs', [
  note('thumb', 'D#3', 0, 0.55), note('thumb', 'C3', 0.18, 0.6),
  ...syl(0, 180, 0.13, 'u', [1, -1], 0.35), ...syl(0.18, 140, 0.2, 'u', [0, -3], 0.4),
]);
R('campfire', 'Rest', 'Loop: low synth-noise flame, snapping UI clicks and wood ticks as crackle', (r) => {
  const out = [
    { synth: 'noise', at: 0, dur: 9, gain: 0.16, filt: ['lowpass', 420, 0.7], env: [1, 1], xfade: true },
    { synth: 'noise', at: 0, dur: 9, gain: 0.035, filt: ['bandpass', 2600, 0.6], env: [1, 1], xfade: true, trem: [3.25, 0.5] },
  ];
  for (let i = 0; i < 64; i++) {
    const big = r() < 0.14;
    out.push(big
      ? { s: woodL, at: r() * 8, semi: [6, 14], gain: [0.12, 0.3], dur: 0.07, env: [0.001, 0.05], pan: [-0.4, 0.4] }
      : { s: uiClick, at: r() * 8, semi: [-6, 12], gain: [0.05, 0.3], filt: ['highpass', 900, 0.7], pan: [-0.4, 0.4] });
  }
  return out;
}, { loop: 8, bus: 'effects', tail: 1 });
R('heal', 'Rest', 'Slow glass notes rising over a breath of reed pad', [
  pad('C5', 0, 1.0, 0.12, { verb: 0.6 }),
  ...['G5', 'C6', 'D6', 'G6'].map((n, i) => note('celesta', n, i * 0.17, 0.25 + i * 0.04, { verb: 0.8 })),
]);
R('xp_gain', 'Progress', 'Quick rising tick-and-pluck run', [
  ...['C6', 'E6', 'G6'].map((n, i) => note('tin', n, i * 0.06, 0.4)),
  { s: tick, semi: 5, gain: 0.25, rep: [3, 0.06, 1, 4] },
]);
R('level_up', 'Progress', 'Music-box fanfare over a reed chord and a low bong', [
  ...['G4', 'C5', 'E5'].map((n, i) => note('musicbox', n, i * 0.11, 0.45)),
  note('musicbox', 'G5', 0.36, 0.5, { verb: 0.5 }), note('musicbox', 'E5', 0.5, 0.35),
  note('musicbox', 'C6', 0.62, 0.55, { verb: 0.6, echo: 0.3 }),
  pad('C4', 0.62, 0.9, 0.18), pad('E4', 0.62, 0.9, 0.14), pad('G4', 0.62, 0.9, 0.14),
  note('thumb', 'C3', 0.62, 0.5), { s: plank, at: 0.62, semi: -6, gain: 0.25 },
]);

// ---- menus
R('hover', 'Menus', 'Soft UI rollover', [
  { s: ['u:rollover1', 'u:rollover3', 'u:rollover6'], semi: [-2, 1], gain: 0.5 },
]);
R('click', 'Menus', 'UI click with a little wood body', [
  { s: uiClick, semi: [-3, 1], gain: 0.75 },
  { s: woodL, semi: [2, 5], gain: 0.25, dur: 0.07, env: [0.001, 0.05] },
]);
R('back', 'Menus', 'Two falling clicks', [
  { s: ['u:mouserelease1'], semi: -3, gain: 0.7 },
  note('thumb', 'G3', 0.05, 0.35),
]);
R('page_flip', 'Menus', 'Book page flip, three takes', [
  { s: bookFlip, semi: [-2, 3], gain: 0.8 },
]);
R('book_open', 'Menus', 'Book open with a cloth swell behind it', [
  { s: ['r:bookOpen'], semi: [-3, 0], gain: 0.8 },
  { s: cloth, at: 0.03, semi: -3, gain: 0.3, dur: 0.3, env: [0.05, 0.2] },
  { s: ['r:bookFlip3'], at: 0.14, gain: 0.45 },
]);
R('book_close', 'Menus', 'Book close and a thump on the table', [
  { s: ['r:bookClose'], semi: [-3, 0], gain: 0.8 },
  { s: range('r:bookPlace', 1, 3), at: 0.13, semi: -3, gain: 0.6 },
]);

// ---- jingles
R('jingle_win', 'Jingles', 'Victory tune played on music-box glass, reed chords, bong bass and drums', [
  ...[['C5', 0], ['C5', 0.15], ['C5', 0.3], ['E5', 0.45], ['G5', 0.75], ['E5', 1.05], ['G5', 1.2], ['C6', 1.5]]
    .map(([n, t]) => note('musicbox', n, t, 0.55, { verb: 0.35 })),
  ...[['C4', 0.45], ['E4', 0.45], ['F4', 1.05], ['A4', 1.05]].map(([n, t]) => pad(n, t, 0.5, 0.17)),
  ...['C4', 'E4', 'G4', 'C5'].map((n) => pad(n, 1.5, 1.5, 0.15, { verb: 0.5 })),
  ...[['C3', 0], ['C3', 0.45], ['F3', 1.05], ['G3', 1.2], ['C3', 1.5]].map(([n, t]) => note('thumb', n, t, 0.6)),
  { s: punch, at: 0.45, semi: -8, gain: 0.35 }, { s: punch, at: 1.5, semi: -10, gain: 0.5 },
  { s: plate, at: 1.5, semi: 3, gain: 0.2, verb: 0.6 },
  ...[0, 1, 2, 3].map((i) => note('celesta', ['G6', 'C7', 'E7', 'G7'][i], 1.65 + i * 0.11, 0.18, { verb: 0.8 })),
]);
R('jingle_escaped', 'Jingles', 'Lighter, sneaky tune: tin plucks tiptoeing up, ending on a soft chord', [
  ...[['A4', 0], ['C5', 0.18], ['E5', 0.36], ['D5', 0.6], ['F5', 0.78], ['E5', 1.02], ['A5', 1.3]]
    .map(([n, t]) => note('tin', n, t, 0.5, { verb: 0.3, env: [0.008, 0.05] })),
  ...[['A2', 0], ['D3', 0.6], ['E3', 1.02], ['A2', 1.3]].map(([n, t]) => note('thumb', n, t, 0.55)),
  pad('A3', 1.3, 1.1, 0.16), pad('E4', 1.3, 1.1, 0.12), pad('C#5', 1.35, 1.05, 0.08, { verb: 0.5 }),
  { s: carpet, at: 0.09, gain: 0.35 }, { s: carpet, at: 0.69, gain: 0.35 }, { s: carpet, at: 1.16, gain: 0.35 },
  { s: ['r:doorClose_2'], at: 1.75, gain: 0.35, verb: 0.5 },
]);
R('jingle_gameover', 'Jingles', 'Slow descending reed dirge with a tolling bell and a last low thud', [
  ...[['A4', 0, 0.55], ['G4', 0.55, 0.55], ['F4', 1.1, 0.55], ['E4', 1.65, 1.6]]
    .map(([n, t, d]) => pad(n, t, d, 0.3, { verb: 0.45, vib: d > 1 ? [5, 0.25] : undefined })),
  ...[['C4', 0, 1.1], ['A3', 1.1, 0.55], ['G#3', 1.65, 1.6]].map(([n, t, d]) => pad(n, t, d, 0.2)),
  ...[['F2', 0], ['D2', 1.1], ['E2', 1.65]].map(([n, t]) => note('thumb', n, t, 0.6)),
  { s: ['i:impactBell_heavy_001'], at: 0, semi: -5, gain: 0.35, dur: 1.6, env: [0.005, 1], verb: 0.5 },
  { s: ['i:impactBell_heavy_001'], at: 1.65, semi: -12, gain: 0.4, dur: 2.2, env: [0.005, 1.4], verb: 0.6 },
  { s: softH, at: 2.7, semi: -9, gain: 0.5, verb: 0.6 },
]);

// ---- critters and dungeon details
R('rat_skitter', 'Critters', 'Footsteps sped up two octaves in a scurrying burst, plus two squeaks', (r) => {
  const dir = r() < 0.5 ? 1 : -1;
  const out = [];
  let t = 0;
  const n = 9 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    out.push({ s: concrete, at: t, semi: [15, 22], gain: [0.3, 0.65], pan: dir * (-0.8 + (1.6 * i) / n) });
    t += 0.03 + r() * 0.035;
  }
  out.push({ s: creak, from: 'peak', dur: 0.06, at: t * 0.6, semi: [17, 21], gain: 0.25, bend: [0, 4], env: [0.005, 0.03], pan: dir * 0.3 });
  out.push({ s: creak, from: 'peak', dur: 0.05, at: t * 0.6 + 0.09, semi: [19, 23], gain: 0.2, env: [0.005, 0.03], pan: dir * 0.4 });
  return out;
});
R('bat_flutter', 'Critters', 'Tiny slices of cloth flapping fast from one side to the other', (r) => {
  const dir = r() < 0.5 ? 1 : -1;
  return Array.from({ length: 11 }, (_, i) => ({
    s: cloth, from: 'peak', rev: i % 2 === 1, at: i * 0.065 + r() * 0.012, dur: 0.045, semi: [-2, 3],
    gain: 0.3 + 0.45 * Math.sin((i / 10) * Math.PI), filt: ['bandpass', 1100, 1], env: [0.01, 0.025], pan: dir * (-0.9 + i * 0.18),
  })).concat([{ s: tick, at: 0.3, semi: 17, gain: 0.15 }]);
});
R('drip', 'Critters', 'A glass "tink" with a quick upward bend and cave echo', [
  { s: ['f:glass_002', 'f:glass_005'], semi: [-14, -6], gain: 0.55, bend: [-5, 4], verb: 0.8, echo: 0.45, pan: [-0.7, 0.7] },
  { s: ['f:drop_001'], semi: [6, 12], gain: 0.18, verb: 0.6 },
]);
R('plant_rustle', 'Critters', 'Grass footstep and cloth, thinned out and trembling', [
  { s: grass, semi: [2, 7], dur: 0.45, gain: 0.8, filt: ['highpass', 500, 0.7], env: [0.03, 0.25], trem: [17, 0.7], pan: [-0.5, 0.5] },
  { s: cloth, at: 0.08, semi: [5, 9], gain: 0.2, filt: ['highpass', 2000, 0.7], env: [0.05, 0.2], dur: 0.3 },
]);

R('pot_break', 'Critters', 'Glass hits dropped an octave until they sound like clay, a hollow knock, then small shards settling', (r) => [
  { s: imp('impactGlass_heavy'), semi: [-13, -9], gain: 0.7, filt: ['lowpass', 3200, 0.7] },
  { s: woodL, semi: [-9, -5], gain: 0.45, dur: 0.12, env: [0.001, 0.08] },
  ...Array.from({ length: 5 }, (_, i) => ({ s: imp('impactGlass_light'), at: 0.07 + i * 0.05 + r() * 0.05, semi: [-9, -1], gain: 0.28 - i * 0.04, filt: ['lowpass', 4500, 0.7], pan: r() * 1.2 - 0.6 })),
  { s: soft, at: 0.03, semi: [-2, 2], gain: 0.25, filt: ['highpass', 900, 0.7], env: [0.02, 0.2] },
]);
R('spider', 'Critters', 'Menu ticks played very fast and high: eight tiny feet', (r) => Array.from({ length: 14 }, (_, i) => ({
  s: tick, at: i * 0.028 + r() * 0.012, semi: [12, 19], gain: 0.18 + r() * 0.2, pan: -0.5 + i * 0.07, filt: ['highpass', 1800, 0.7],
})));
R('snake', 'Critters', 'Filtered noise as a hiss, over cloth dragged across the floor', [
  { synth: 'noise', dur: 0.5, gain: 0.22, filt: ['bandpass', 5200, 1.2, 7000], env: [0.06, 0.3] },
  { s: cloth, semi: [-5, -2], gain: 0.4, dur: 0.45, env: [0.08, 0.25], filt: ['lowpass', 1800, 0.7] },
]);
R('snail', 'Critters', 'A menu drop squashed down low: a small wet pop', [
  { s: drops, semi: [-10, -6], gain: 0.5, bend: [3, -4], filt: ['lowpass', 1600, 1] },
  { s: soft, semi: [6, 9], gain: 0.15, filt: ['bandpass', 700, 3, 1600] },
]);

// ---- music and ambience loops (rendered once, then looped seamlessly)
R('amb_dungeon', 'Loops', 'Synth-noise draught and drone, with far-off creaks, drips and a bell from the deep', (r) => [
  { synth: 'noise', at: 0, dur: 24, gain: 0.09, filt: ['lowpass', 900, 0.7], env: [4, 4], xfade: true, trem: [0.15, 0.5] },
  { synth: 'noise', at: 0, dur: 23, gain: 0.04, filt: ['bandpass', 650, 9], env: [3, 3], xfade: true, trem: [0.1, 0.9] },
  { synth: 'sine', freq: 55, at: 0, dur: 23, gain: 0.07, env: [3, 3], trem: [0.2, 0.4] },
  { synth: 'triangle', freq: 164.8, at: 0, dur: 23, gain: 0.022, env: [3, 3], trem: [0.15, 0.6] },
  { s: ['f:glass_002'], at: 2.4, semi: -10, gain: 0.14, bend: [-5, 4], verb: 1, echo: 0.6, pan: -0.6 },
  { s: creak, at: 6.1, semi: [-15, -11], gain: 0.13, verb: 1, pan: 0.6, filt: ['lowpass', 900, 0.7] },
  { s: ['f:glass_005'], at: 9.3, semi: -14, gain: 0.12, bend: [-5, 4], verb: 1, echo: 0.6, pan: 0.5 },
  { s: ['i:impactBell_heavy_000'], rev: true, at: 10.5, from: 0, semi: -19, gain: 0.1, env: [1.5, 0.2], verb: 1 },
  { s: mining, at: 14.2, semi: [-19, -16], gain: 0.16, verb: 1, filt: ['lowpass', 500, 0.7], pan: -0.4 },
  { s: ['f:glass_002'], at: 16.8, semi: -7, gain: 0.1, bend: [-5, 4], verb: 1, echo: 0.6, pan: 0.2 },
  { s: rpgStep, at: 18.4, semi: -8, gain: 0.09, rep: [3, 0.55, 0.75, -1], verb: 1, pan: 0.7, filt: ['lowpass', 700, 0.7] },
], { loop: 20, bus: 'music', tail: 4.5 });

R('music_combat', 'Loops', 'Combat: bong bass ostinato, punch war-drum, tick hats and a tin motif', (r) => {
  const B = 0.5, out = []; // 120 bpm, 8 bars of 4
  const roots = ['A2', 'A2', 'F2', 'G2'];
  for (let bar = 0; bar < 8; bar++) {
    const t = bar * 4 * B, root = roots[bar % 4];
    const up = root.replace(/\d/, (d) => +d + 1);
    [root, root, up, root, root, up, root, root].forEach((n, i) => {
      out.push(note('thumb', n, t + i * B * 0.5, i % 2 ? 0.28 : 0.42));
    });
    for (const b of [0, 1.5, 2]) out.push({ s: [punch[1]], semi: -12, at: t + b * B, gain: b ? 0.3 : 0.45, filt: ['lowpass', 900, 0.7], verb: 0.25 });
    out.push({ s: [woodH[0]], semi: -5, at: t + 3 * B, gain: 0.18 });
    for (let i = 0; i < 8; i++) out.push({ s: [tick[i % 2]], semi: 3, at: t + i * B * 0.5 + 0.25 * B, gain: 0.12, pan: 0.3 });
    out.push(pad(root.replace(/\d/, (d) => +d + 1), t, 4 * B, 0.075, { verb: 0.3 }));
  }
  const motif = [[0, 'A4'], [0.75, 'C5'], [1.5, 'B4'], [4, 'A4'], [4.75, 'E5'], [5.5, 'D#5'],
    [8, 'F4'], [8.75, 'A4'], [9.5, 'C5'], [12, 'G4'], [12.75, 'B4'], [13.5, 'D5']];
  for (const half of [0, 16]) {
    for (const [b, n] of motif) out.push(note('tin', n, (half + b) * B, 0.36, { verb: 0.35, pan: -0.2, env: [0.008, 0.05] }));
  }
  out.push({ s: ['i:impactBell_heavy_003'], semi: -7, at: 0, gain: 0.12, verb: 0.6 });
  return out;
}, { loop: 16, bus: 'music', tail: 2 });

R('music_menu', 'Loops', 'Menu: slow music-box melody over reed pads and bong bass, like an old storybook', (r) => {
  const B = 2 / 3, out = []; // 90 bpm, 8 bars of 3
  const chords = [['A2', 'A3', 'C4', 'E4'], ['F2', 'A3', 'C4', 'F4'], ['C3', 'G3', 'C4', 'E4'], ['G2', 'G3', 'B3', 'D4'],
    ['A2', 'A3', 'C4', 'E4'], ['D2', 'A3', 'D4', 'F4'], ['E2', 'G#3', 'B3', 'E4'], ['A2', 'A3', 'C4', 'E4']];
  chords.forEach(([bass, ...notes], bar) => {
    const t = bar * 3 * B;
    out.push(note('thumb', bass, t, 0.34));
    out.push(note('thumb', bass, t + 2 * B, 0.16));
    for (const n of notes) out.push(pad(n, t, 3 * B + 0.4, 0.05, { verb: 0.4 }));
  });
  const tune = [['E5', 0], ['A5', 1], ['C6', 2], ['A5', 3], ['F5', 5], ['G5', 6], ['E5', 7], ['C5', 8], ['D5', 9], ['B4', 11],
    ['E5', 12], ['A5', 13], ['B5', 14], ['C6', 15], ['A5', 16], ['F5', 17], ['G#5', 18], ['B5', 19.5], ['A5', 21]];
  for (const [n, b] of tune) out.push(note('musicbox', n, b * B, 0.2, { verb: 0.55, echo: 0.2 }));
  return out;
}, { loop: 16, bus: 'music', tail: 3 });

// ---------------------------------------------------------------- engine
// Loudness trim per recipe, calibrated from offline renders (see mockups/sounds.html).
export const LEVEL = {
  step_stone: 1.381, step_wet: 2.246, step_wood: 1.206, turn: 0.726, bump: 2.304,
  door_open: 0.625, door_close: 0.846, door_locked: 0.813, stairs_down: 2.607, swing_fist: 2.008,
  swing_dagger: 1.019, swing_sword: 0.384, swing_axe: 0.988, swing_spear: 0.862, hit: 1.734,
  big_hit: 3.67, block: 4.532, armour_absorb: 2.923, dodge: 1.497, hit_dagger: 2.842,
  hit_sword: 1.824, hit_axe: 2.637, hit_spear: 2.477, goblin_chatter: 0.998, goblin_notice: 0.786,
  goblin_attack: 1.472, goblin_hurt: 1.073, goblin_death: 0.552, king_roar: 0.55, player_hurt: 1.209,
  player_death: 2.272, heartbeat: 0.304, spell_cast: 1.091, spell_absorbed: 1.034, stunned: 1.768,
  chest_open: 0.508, coins_small: 0.834, coins_large: 1.488, item_common: 1.209, item_rare: 0.948,
  item_legendary: 1.368, drink: 0.801, potion_heal: 1.152, potion_strength: 0.932, potion_magic: 0.769,
  effect_off: 1.173, smoke_bomb: 0.692, flee_success: 1.393, flee_fail: 1.834, gold_dropped: 1.046,
  shop_greet: 1.235, buy: 0.922, sell: 1.485, cannot_afford: 0.777, campfire: 1.103,
  heal: 0.922, xp_gain: 1.934, level_up: 1.173, hover: 0.673, click: 2.513,
  back: 1.212, page_flip: 1.029, book_open: 1.53, book_close: 0.777, jingle_win: 1.245,
  jingle_escaped: 1.166, jingle_gameover: 1.11, rat_skitter: 0.751, bat_flutter: 0.886, drip: 1.421,
  plant_rustle: 2.805, pot_break: 1.3, spider: 4, snake: 0.35, snail: 2.4, amb_dungeon: 0.719, music_combat: 0.742, music_menu: 1.194,
};

let ctx = null, rig = null, muted = false, failed = false;
const volume = { music: 0.6, effects: 0.8 };
const raw = new Map();      // file key -> Promise<{buf,norm,lead,peakAt}|null>
const ready = new Map();    // file key -> decoded entry or null
const voices = [];
const loops = new Map();    // name -> {token, src, gain}
const lastPick = new Map(), lastPlay = new Map(), loopCache = new Map();
let decodeFails = 0, decodeOk = 0, noiseData = null;

function fileURL(key) {
  const [p, name] = key.split(':');
  return new URL(`${DIRS[p]}/${name}.ogg`, ASSETS).href;
}

function rng(seed) { // mulberry32, for repeatable loops
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function layersOf(recipe, r, kind) {
  const l = typeof recipe.layers === 'function' ? recipe.layers(r) : recipe.layers;
  return recipe.goblin ? goblinKind(l, kind, r) : l;
}

export function filesFor(names = Object.keys(RECIPES)) {
  const set = new Set();
  for (const n of names) {
    const rec = RECIPES[n];
    if (!rec) continue;
    const kinds = rec.goblin ? ['Normal', 'Slimy'] : [undefined];
    for (const k of kinds) for (const l of layersOf(rec, rng(1), k)) if (l.s) l.s.forEach((f) => set.add(f));
  }
  return [...set];
}

function analyse(buf) {
  const d = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  let lead = 0;
  while (lead < d.length && Math.abs(d[lead]) < peak * 0.03) lead++;
  const win = Math.floor(buf.sampleRate * 0.02);
  let best = 0, bestAt = 0;
  for (let s = 0; s + win <= d.length; s += win >> 1) {
    let e = 0;
    for (let i = s; i < s + win; i++) e += d[i] * d[i];
    if (e > best) { best = e; bestAt = s; }
  }
  return {
    buf, rev: null,
    norm: peak > 0 ? Math.min(6, 0.8 / peak) : 1,
    lead: Math.max(0, lead / buf.sampleRate - 0.002),
    peakAt: bestAt / buf.sampleRate,
  };
}

function loadFile(key, ac) {
  if (!raw.has(key)) {
    raw.set(key, (async () => {
      let data;
      try {
        const res = await fetch(fileURL(key));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await res.arrayBuffer();
      } catch (e) {
        console.warn('[audio] missing file', key, e.message);
        return null;
      }
      try {
        // Callback form too: older Safari has no promise-returning decodeAudioData.
        const buf = await new Promise((ok, no) => {
          const p = ac.decodeAudioData(data, ok, no);
          if (p && p.catch) p.catch(no);
        });
        decodeOk++;
        return analyse(buf);
      } catch {
        if (++decodeFails >= 3 && !decodeOk && !failed) {
          failed = true;
          console.warn('[audio] this browser cannot decode OGG; running silent');
        }
        return null;
      }
    })().then((e) => { ready.set(key, e); return e; }));
  }
  return raw.get(key);
}

// ---- per-context plumbing: buses, reverb, echo, compressor, limiter
function impulse(ac) {
  const n = Math.floor(ac.sampleRate * 1.3), ir = ac.createBuffer(2, n, ac.sampleRate);
  const r = rng(7);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      lp += ((r() * 2 - 1) - lp) * (0.7 - 0.55 * t); // darker as it dies away
      d[i] = i < ac.sampleRate * 0.012 ? 0 : lp * Math.pow(1 - t, 3);
    }
  }
  return ir;
}

function makeRig(ac) {
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 8;
  comp.attack.value = 0.003; comp.release.value = 0.2;
  const trim = ac.createGain(); trim.gain.value = 0.75; // offsets the compressor's make-up gain
  const limit = ac.createWaveShaper(); // transparent below 0.8, never reaches 1
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 1024 - 1, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17));
  }
  limit.curve = curve;
  const master = ac.createGain();
  master.connect(comp).connect(trim).connect(limit).connect(ac.destination);
  const ir = impulse(ac);
  const bus = (vol) => {
    const input = ac.createGain();
    input.gain.value = vol;
    input.connect(master);
    const verb = ac.createConvolver(); verb.buffer = ir;
    verb.connect(input);
    const echo = ac.createDelay(1); echo.delayTime.value = 0.23;
    const fb = ac.createGain(); fb.gain.value = 0.3;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    echo.connect(lp).connect(fb).connect(echo);
    lp.connect(input);
    return { input, verb, echo };
  };
  return { master, effects: bus(1), music: bus(1) };
}

function noiseBuffer(ac) {
  if (!noiseData) {
    noiseData = new Float32Array(44100 * 3);
    const r = rng(99);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = r() * 2 - 1;
  }
  const b = ac.createBuffer(1, noiseData.length, 44100);
  b.getChannelData(0).set(noiseData);
  return b;
}

const curves = new Map();
function driveCurve(k) {
  if (!curves.has(k)) {
    const c = new Float32Array(1025);
    for (let i = 0; i < c.length; i++) c[i] = Math.tanh(k * (i / 512 - 1)) / Math.tanh(k) * 0.7;
    curves.set(k, c);
  }
  return curves.get(k);
}

// How loud one looped period will come out of its mouth filter, from its harmonics.
function grainRms(buf, offset, f0, filt) {
  const d = buf.getChannelData(0);
  const from = Math.floor(offset * buf.sampleRate), n = Math.max(8, Math.round(buf.sampleRate / f0));
  let sum = 0;
  for (let k = 1; k <= 40 && k < n / 2; k++) {
    const f = k * f0, ratio = filt ? f / filt[1] - filt[1] / f : 0;
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) {
      const w = (2 * Math.PI * k * i) / n, v = d[from + i] || 0;
      re += v * Math.cos(w);
      im += v * Math.sin(w);
    }
    const mag = (2 * Math.hypot(re, im)) / n;
    sum += (mag * mag) / 2 / (1 + (filt ? (filt[2] * ratio) ** 2 : 0));
  }
  return Math.sqrt(sum);
}

// One clean period of a pitched sample, averaged over many and resampled to a whole number of
// samples, so that looping it has no jump. Looping a raw slice clicks at every repeat.
function sustainTone(ac, e) {
  if (e.tone) return e.tone;
  const d = e.buf.getChannelData(0), sr = e.buf.sampleRate;
  const from = Math.floor(sr * 0.05), span = Math.floor(sr * 0.1);
  const at = (x) => { const i = Math.floor(x), f = x - i; return (d[i] || 0) * (1 - f) + (d[i + 1] || 0) * f; };
  const match = (lag) => {
    let c = 0, a = 0, b = 0;
    for (let i = 0; i < span; i += 2) { const x = d[from + i], y = at(from + i + lag); c += x * y; a += x * x; b += y * y; }
    return c / Math.sqrt(a * b || 1);
  };
  let period = sr / INSTR.reed.hz, best = -1;
  const guess = period;
  for (let lag = guess * 0.94; lag < guess * 1.06; lag += 0.02) { const m = match(lag); if (m > best) { best = m; period = lag; } }
  const n = Math.round(period), cycles = Math.floor(span / period), one = new Float32Array(n);
  for (let k = 0; k < cycles; k++) {
    let peak = 1e-6; // level each period first: the sample fades while it sounds
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(at(from + (k + i / n) * period)));
    for (let i = 0; i < n; i++) one[i] += at(from + (k + i / n) * period) / peak;
  }
  const mean = one.reduce((a, b) => a + b, 0) / n;
  const top = one.reduce((m, v) => Math.max(m, Math.abs(v - mean)), 1e-6);
  const buf = ac.createBuffer(1, n * 64, sr), out = buf.getChannelData(0);
  for (let i = 0; i < out.length; i++) out[i] = (one[i % n] - mean) / top * 0.8;
  e.tone = { buf, hz: sr / n };
  return e.tone;
}

function reversed(ac, e) {
  if (!e.rev) {
    const b = ac.createBuffer(e.buf.numberOfChannels, e.buf.length, e.buf.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c).set(e.buf.getChannelData(c).slice().reverse());
    e.rev = b;
  }
  return e.rev;
}

function panner(ac, value) {
  if (!ac.createStereoPanner || !value) return null;
  const p = ac.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, value));
  return p;
}

// Builds one layer's nodes, starting at time t0. Returns the source(s) started.
function playLayer(ac, out, bus, l, t0, r, mods, started) {
  const [count = 1, gap = 0, gainMul = 1, semiStep = 0] = l.rep || [];
  for (let n = 0; n < count; n++) {
    let entry = null, file;
    if (l.s) {
      const pool = l.s.filter((f) => ready.get(f));
      if (!pool.length) return;
      file = pick(pool, r);
      const key = l.s[0] + l.s.length;
      if (pool.length > 1 && file === lastPick.get(key)) file = pool[(pool.indexOf(file) + 1) % pool.length];
      lastPick.set(key, file);
      entry = ready.get(file);
    }
    const start = t0 + between(l.at || 0, r) + n * gap;
    const semi = between(l.semi || 0, r) + n * semiStep + mods.semi;
    const rate = (l.ratio || 1) * 2 ** (semi / 12);
    let src, rateParam, baseRate, offset = 0, dur = l.dur, norm = 1;
    let level = between(l.gain ?? 0.6, r) * gainMul ** n;

    if (l.synth === 'noise') {
      src = ac.createBufferSource();
      src.buffer = noiseBuffer(ac);
      src.loop = true;
      offset = r() * 2;
      rateParam = src.playbackRate; baseRate = 1;
      dur = dur || 0.5;
    } else if (l.synth) {
      src = ac.createOscillator();
      src.type = l.synth;
      rateParam = src.frequency; baseRate = between(l.freq, r) * 2 ** (mods.semi / 12);
      dur = dur || 0.5;
    } else {
      src = ac.createBufferSource();
      const tone = l.sustain && sustainTone(ac, entry);
      const buf = tone ? tone.buf : l.rev ? reversed(ac, entry) : entry.buf;
      src.buffer = buf;
      rateParam = src.playbackRate; baseRate = rate;
      norm = entry.norm;
      // Reversed + 'peak': the swell ends on the loudest moment of the original.
      if (l.from === 'peak') offset = Math.max(0, l.rev ? buf.duration - entry.peakAt - (dur || 0.2) * rate * 0.85 : entry.peakAt - 0.01);
      else if (l.from !== undefined) offset = l.from;
      else if (!l.rev) offset = entry.lead;
      offset = Math.min(offset, Math.max(0, buf.duration - 0.02));
      if (l.grain) {
        baseRate = 2 ** (mods.semi / 12);
        offset = Math.max(0, Math.min(buf.duration - 0.05, entry.peakAt + (r() - 0.5) * 0.02));
        src.loop = true;
        const f0 = between(l.grain, r);
        src.loopStart = offset;
        src.loopEnd = offset + 1 / f0;
        norm = Math.min(60, 0.16 / Math.max(1e-4, grainRms(buf, offset, f0, l.filt)));
        if (l.drive) norm = Math.min(60, norm * 1.5);
      } else if (l.sustain) {
        src.loop = true;
        offset = 0;
        norm = 1;
        baseRate = rate * INSTR.reed.hz / tone.hz;
      } else {
        const full = (buf.duration - offset) / (rate * 2 ** (((l.bend ? (l.bend[0] + l.bend[1]) / 2 : 0)) / 12));
        dur = dur ? Math.min(dur, full) : full;
      }
    }
    const end = start + dur;

    rateParam.setValueAtTime(baseRate * 2 ** ((l.bend ? l.bend[0] : 0) / 12), start);
    if (l.bend) rateParam.exponentialRampToValueAtTime(baseRate * 2 ** (l.bend[1] / 12), end);
    const extra = [];
    if (l.vib) {
      const lfo = ac.createOscillator(), depth = ac.createGain();
      lfo.frequency.value = l.vib[0];
      depth.gain.value = baseRate * (2 ** (l.vib[1] / 12) - 1);
      lfo.connect(depth).connect(rateParam);
      extra.push(lfo);
    }

    let node = src;
    const chain = (next) => { node.connect(next); node = next; };
    if (norm !== 1) { const pre = ac.createGain(); pre.gain.value = norm; chain(pre); }
    for (const f of [l.filt, l.filt2]) {
      if (!f) continue;
      const bq = ac.createBiquadFilter();
      bq.type = f[0];
      bq.Q.value = f[2] ?? 1;
      bq.frequency.setValueAtTime(f[1], start);
      if (f[3]) bq.frequency.exponentialRampToValueAtTime(f[3], end);
      chain(bq);
      if (f[0] === 'bandpass' && !l.grain) level *= Math.min(2.2, 1 + f[2] * 0.25); // bandpass loses energy
    }
    if (l.drive) {
      const pre = ac.createGain(); pre.gain.value = 3;
      const ws = ac.createWaveShaper(); ws.curve = driveCurve(l.drive);
      chain(pre); chain(ws);
      level *= 0.4; // the shaper lifts everything towards 0.7
    }
    const g = ac.createGain();
    const [a, rel] = l.env || [0.002, 0.012];
    const att = Math.min(a, dur * 0.9), release = Math.min(rel, dur - att);
    g.gain.value = 0;
    if (l.xfade) { // equal-power fades so a wrapped noise bed keeps a steady level
      const steps = 33, up = new Float32Array(steps), down = new Float32Array(steps);
      for (let i = 0; i < steps; i++) {
        up[i] = level * Math.sin((i / (steps - 1)) * Math.PI / 2);
        down[i] = level * Math.cos((i / (steps - 1)) * Math.PI / 2);
      }
      g.gain.setValueCurveAtTime(up, start, att);
      g.gain.setValueCurveAtTime(down, end - release, release);
    } else {
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(level, start + att);
      g.gain.setValueAtTime(level, Math.max(start + att, end - release));
      g.gain.linearRampToValueAtTime(0, end);
    }
    chain(g);
    if (l.trem) {
      const amp = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain();
      amp.gain.value = 1 - l.trem[1] / 2;
      depth.gain.value = l.trem[1] / 2;
      lfo.frequency.value = l.trem[0];
      lfo.connect(depth).connect(amp.gain);
      extra.push(lfo);
      chain(amp);
    }
    const p = panner(ac, between(l.pan || 0, r));
    if (p) chain(p);
    node.connect(out);
    for (const [send, dest] of [[l.verb, bus.verb], [l.echo, bus.echo]]) {
      if (!send) continue;
      const s = ac.createGain();
      s.gain.value = send * 0.6 * mods.outGain;
      node.connect(s).connect(dest);
    }
    if (mods.verb) {
      const s = ac.createGain(); s.gain.value = mods.verb * mods.outGain;
      node.connect(s).connect(bus.verb);
    }

    if (l.synth && l.synth !== 'noise') src.start(start);
    else src.start(start, offset);
    src.stop(end + 0.02);
    for (const lfo of extra) { lfo.start(start); lfo.stop(end + 0.02); }
    started.push({ src, extra, end });
  }
}

// Schedules a whole recipe into `rigged` and returns {out, sources, end}.
function schedule(ac, rigged, name, t0, opts = {}, r = Math.random) {
  const rec = RECIPES[name];
  const bus = rigged[rec.bus || 'effects'];
  const intensity = Math.max(0, Math.min(1, opts.intensity ?? 0.5));
  const distance = Math.max(0, Math.min(1, opts.distance ?? 0));
  const outGain = (opts.volume ?? 1) * (rec.level ?? LEVEL[name] ?? 1)
    * (0.7 + 0.6 * intensity) * (1 - 0.75 * distance);
  const mods = {
    semi: (0.5 - intensity) * 3 + (rec.group === 'Jingles' ? 0 : (r() - 0.5) * 24 * (rec.vary ?? 0.03)),
    verb: distance * 0.6,
    outGain,
  };
  if (rec.loop) mods.semi = 0;
  const out = ac.createGain();
  out.gain.value = outGain;
  let node = out;
  if (distance > 0) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 12000 * (1 - distance) ** 2 + 600;
    node.connect(lp); node = lp;
  }
  const p = panner(ac, opts.pan);
  if (p) { node.connect(p); node = p; }
  node.connect(bus.input);
  const sources = [];
  for (const l of layersOf(rec, r, opts.kind)) {
    if (l.min !== undefined && intensity < l.min) continue;
    playLayer(ac, out, bus, l, t0, r, mods, sources);
  }
  const end = sources.reduce((m, s) => Math.max(m, s.end), t0);
  return { out, sources, end };
}

// ---------------------------------------------------------------- public API
export function init() {
  if (typeof window === 'undefined') return false;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      rig = makeRig(ctx);
    } catch (e) {
      console.warn('[audio] unavailable', e.message);
      ctx = null;
      return false;
    }
    applyVolumes();
    const wake = () => { if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'visibilitychange']) {
      document.addEventListener(ev, wake, { passive: true });
    }
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return true;
}

export const isSupported = () => !failed;

export async function preload(names) {
  if (!ctx) return;
  await Promise.all(filesFor(names).map((f) => loadFile(f, ctx)));
}

function applyVolumes() {
  if (!rig) return;
  const now = ctx.currentTime;
  rig.effects.input.gain.setTargetAtTime(volume.effects, now, 0.02);
  rig.music.input.gain.setTargetAtTime(volume.music, now, 0.02);
  rig.master.gain.setTargetAtTime(muted ? 0 : 1, now, 0.02);
}

export function setVolume(kind, v) {
  if (!(kind in volume)) return;
  volume[kind] = Math.max(0, Math.min(1, +v || 0));
  applyVolumes();
}
export const getVolume = (kind) => volume[kind];
export function setMuted(m) { muted = !!m; applyVolumes(); }
export const isMuted = () => muted;

function dropVoice(v, fade = 0.03) {
  const i = voices.indexOf(v);
  if (i >= 0) voices.splice(i, 1);
  const now = ctx.currentTime;
  v.out.gain.setTargetAtTime(0, now, fade / 3);
  for (const s of v.sources) {
    try { s.src.stop(now + fade); s.extra.forEach((x) => x.stop(now + fade)); } catch { /* already stopped */ }
  }
}

export function play(name, opts = {}) {
  const rec = RECIPES[name];
  if (!ctx || failed || muted || !rec) return;
  if (rec.loop) { startLoop(name, opts); return; }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const asked = performance.now();
  const go = () => {
    if (failed || performance.now() - asked > 400) return; // too late to be useful
    const now = ctx.currentTime;
    if (now - (lastPlay.get(name) ?? -1) < MIN_GAP) return;
    lastPlay.set(name, now);
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < now) voices.splice(i, 1);
    const same = voices.filter((v) => v.name === name);
    if (same.length >= MAX_PER_NAME) dropVoice(same[0]);
    if (voices.length >= MAX_VOICES) dropVoice(voices[0]);
    try {
      const v = schedule(ctx, rig, name, now + 0.005, opts);
      v.name = name;
      voices.push(v);
    } catch (e) {
      console.warn('[audio] could not play', name, e.message);
    }
  };
  const files = filesFor([name]);
  if (files.every((f) => ready.has(f))) go();
  else preload([name]).then(go);
}

export function stopAll() {
  if (!ctx) return;
  [...voices].forEach((v) => dropVoice(v));
}

// Renders a loop once; the tail past the loop point is added back onto the start.
async function renderLoop(name, sampleRate) {
  const rec = RECIPES[name];
  const key = `${name}@${sampleRate}`;
  if (!loopCache.has(key)) {
    loopCache.set(key, (async () => {
      const full = await renderRaw(name, rec.loop + rec.tail, sampleRate, { seed: 11, dry: true });
      const n = Math.round(rec.loop * sampleRate);
      const out = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, sampleRate)
        .createBuffer(2, n, sampleRate);
      for (let c = 0; c < 2; c++) {
        const s = full.getChannelData(c), d = out.getChannelData(c);
        for (let i = 0; i < s.length; i++) d[i % n] += s[i];
      }
      return out;
    })());
  }
  return loopCache.get(key);
}

// Offline render. dry = no compressor/limiter (used for loop buffers, which pass through them live).
async function renderRaw(name, seconds, sampleRate, { seed, dry, opts = {} }) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ac = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
  await Promise.all(filesFor([name]).map((f) => loadFile(f, ac)));
  const rigged = makeRig(ac);
  if (dry) { rigged.master.disconnect(); rigged.master.connect(ac.destination); }
  schedule(ac, rigged, name, 0, opts, seed === undefined ? Math.random : rng(seed));
  return new Promise((ok, no) => {
    ac.oncomplete = (e) => ok(e.renderedBuffer);
    const p = ac.startRendering();
    if (p && p.catch) p.catch(no);
  });
}

// For testing and tooling: the finished AudioBuffer of one playing of a sound, as it would be heard
// at full bus volume. Loops return their seamless loop buffer (before compression).
export async function renderOffline(name, opts = {}, sampleRate = 44100) {
  const rec = RECIPES[name];
  if (rec.loop) return renderLoop(name, sampleRate);
  return renderRaw(name, 5.5, sampleRate, { seed: opts.seed, dry: false, opts });
}

export async function startLoop(name, opts = {}) {
  const rec = RECIPES[name];
  if (!ctx || failed || !rec || !rec.loop || loops.has(name)) return;
  const token = {};
  loops.set(name, { token });
  try {
    const buf = await renderLoop(name, ctx.sampleRate);
    if (failed || loops.get(name)?.token !== token) return;
    const bus = rig[rec.bus || 'effects'];
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf;
    src.loop = true;
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(opts.volume ?? 1, now + (opts.fade ?? 0.6));
    src.connect(gain).connect(bus.input);
    src.start(now);
    loops.set(name, { token, src, gain });
  } catch (e) {
    console.warn('[audio] loop failed', name, e.message);
    loops.delete(name);
  }
}

export function stopLoop(name, fade = 0.6) {
  if (name === undefined) { [...loops.keys()].forEach((n) => stopLoop(n, fade)); return; }
  const l = loops.get(name);
  loops.delete(name);
  if (!l || !l.src) return;
  const now = ctx.currentTime;
  l.gain.gain.cancelScheduledValues(now);
  l.gain.gain.setValueAtTime(l.gain.gain.value, now);
  l.gain.gain.linearRampToValueAtTime(0, now + Math.max(0.02, fade));
  l.src.stop(now + Math.max(0.02, fade) + 0.02);
}

export const isLooping = (name) => loops.has(name);
export const debugStats = () => ({
  voices: voices.length, decoded: decodeOk, decodeFailures: decodeFails, state: ctx?.state,
});
