// One match: turns, waves, unit bank, score. No drawing and no sound, it only emits events.
import { RACES, UNITS, LADDER } from '../data.js';
import { Board } from './board.js';
import { Battle } from './battle.js';
import { makeRng } from './rng.js';

export const TUNING = {
  matching: 35, battle: 20, settleFirst: 4, settle: 4, payout: 1,
  waveBase: 4, waveGrow: 0.5, waveCurve: 1.1,      // enemies per battle = waveBase + waveGrow * (wave-1)^waveCurve
  typeEvery: 2, eliteFrom: 12, eliteStep: 0.08,     // a new enemy type every second wave, then tougher versions
  minResources: 25, overlapScore: 25, enemyCastleX: 14,
};
// A mode says who controls each side. Add an entry here for a duel or for multiplayer.
export const MODES = { endless: { id: 'endless', name: 'Endless', sides: ['local', 'waves'], enemyInvulnerable: true } };

export class Match {
  constructor({ race = 'stone', mode = 'endless', seed, tuning } = {}, emit = () => {}) {
    this.tune = { ...TUNING, ...tuning }; this.mode = MODES[mode]; this.race = RACES[race]; this.rng = makeRng(seed); this.emit = emit;
    this.board = new Board(race, this.rng, (e, ...a) => this.onBoard(e, ...a));
    this.battle = new Battle([{ x: -3, y: 10, hp: this.race.hp, armor: this.race.armor, race }, { x: this.tune.enemyCastleX, y: 10, hp: 200, armor: 1, invulnerable: this.mode.enemyInvulnerable }], this.rng, (e, ...a) => this.onBattle(e, ...a));
    this.bank = Object.fromEntries(this.race.units.map(u => [u, 0])); this.score = 0; this.wave = 1; this.turn = 'matching'; this.sub = 'settle'; this.t = 0; this.over = false; this.kills = 0; this.made = 0; this.plan = []; this.first = true;
    this.board.startSettle();
  }
  get left() { return Math.max(0, (this.turn === 'matching' ? this.tune.matching : this.tune.battle) - this.t); }
  onBoard(e, ...a) {
    if (e === 'unit') { this.bank[a[0]]++; this.made++; } else if (e === 'overlapScore') this.score += a[0] * this.tune.overlapScore;
    this.emit('board:' + e, ...a);
  }
  onBattle(e, ...a) {
    if (e === 'die' && a[0].side === 1) { this.score += a[0].d.score; this.kills++; }
    if (e === 'castleDead' && a[0].side === 0) { this.over = true; }
    this.emit('battle:' + e, ...a);
    if (e === 'castleDead') this.emit('over', { won: a[0].side === 1, score: this.score, wave: this.wave, kills: this.kills });
  }
  waveSize(w) { const t = this.tune; return Math.round(t.waveBase + t.waveGrow * Math.pow(w - 1, t.waveCurve)); }
  planWave() {
    const w = this.wave, t = this.tune, n = this.waveSize(w), top = Math.min(LADDER.length, 1 + Math.floor((w - 1) / t.typeEvery)), elite = 1 + Math.max(0, w - t.eliteFrom) * t.eliteStep;
    this.plan.length = 0;
    for (let i = 0; i < n; i++) {
      // Later types are a little more likely, and pressure rises towards the end of each battle as in the original.
      const k = Math.min(top - 1, Math.floor(Math.pow(this.rng.next(), 0.8) * top)), at = Math.pow((i + this.rng.next()) / n, 0.8) * (t.battle - 4) + 0.3;
      this.plan.push({ at, unit: LADDER[k], elite });
    }
    this.plan.sort((a, b) => b.at - a.at);
  }
  deploy(name) {
    if (this.turn !== 'battle' || this.over || !(this.bank[name] > 0)) return false;
    if (!this.battle.spawnFromCastle(name, 0)) return false;
    this.bank[name]--; this.emit('deploy', name); return true;
  }
  step(dt) {
    if (this.over) { this.battle.step(dt); return; }
    this.t += dt; const T = this.tune;
    if (this.turn === 'matching') {
      if (this.sub === 'settle' && this.t >= (this.first ? T.settleFirst : T.settle)) { this.sub = 'play'; this.first = false; this.board.startPlay(); this.emit('go'); }
      else if (this.sub === 'play' && this.t >= T.matching) { this.sub = 'payout'; this.board.startPayout(); this.emit('payout'); }
      else if (this.sub === 'payout' && this.t >= T.matching + T.payout) { this.board.finish(T.minResources); this.turn = 'battle'; this.sub = 'fight'; this.t = 0; this.planWave(); this.emit('battle', this.wave); }
    } else {
      while (this.plan.length && this.plan[this.plan.length - 1].at <= this.t) { const p = this.plan.pop(); this.battle.spawnFromCastle(p.unit, 1, p.elite); }
      this.battle.step(dt);
      if (this.t >= T.battle && !this.over) { this.wave++; this.turn = 'matching'; this.sub = 'settle'; this.t = 0; this.board.startSettle(); this.emit('matching', this.wave); }
    }
    this.board.update(dt);
  }
}
export { UNITS, RACES };
