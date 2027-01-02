// Short sound effects. The same clip never stacks more than a few times at once, so big battles stay listenable.
import { SOUNDS } from '../data.js';
import { assetUrl } from './assets.js';
const EXTRA = ['hit1', 'hit2', 'hit3', 'proj1', 'proj2', 'proj3', 'death1', 'explo1'];
export class Audio {
  constructor(settings) {
    this.s = settings; this.buf = {}; this.last = {}; this.voices = 0; this.def = Object.fromEntries(SOUNDS.map(s => [s.name, s]));
    for (const e of EXTRA) this.def[e] = { name: e, clip: e, pitch: 1, rnd: 0.2, battle: true };
    const wake = () => this.unlock(); addEventListener('pointerdown', wake, { once: true }); addEventListener('keydown', wake, { once: true });
  }
  async unlock() {
    if (this.ctx) return; const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    this.ctx = new C(); this.master = this.ctx.createGain(); this.comp = this.ctx.createDynamicsCompressor(); this.master.connect(this.comp); this.comp.connect(this.ctx.destination); this.apply();
    await Promise.all([...new Set(Object.values(this.def).map(d => d.clip))].map(async c => { try { this.buf[c] = await this.ctx.decodeAudioData(await (await fetch(assetUrl(`audio/${c}.mp3`))).arrayBuffer()); } catch { /* a missing clip stays silent */ } }));
  }
  apply() { if (this.master) this.master.gain.value = this.s.mute ? 0 : this.s.volume; }
  play(name, gain = 1, pan = 0) {
    const d = this.def[name], b = d && this.buf[d.clip]; if (!b || this.s.mute || this.voices > 28) return;
    const now = this.ctx.currentTime, gap = d.battle ? 0.07 : 0.03; if (now - (this.last[name] ?? -1) < gap) return; this.last[name] = now;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); src.buffer = b; src.playbackRate.value = Math.max(0.3, d.pitch + (Math.random() * 2 - 1) * (d.rnd ?? 0));
    g.gain.value = 0.5 * gain * (d.battle ? this.s.battleVolume : this.s.uiVolume); src.connect(g);
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); p.connect(this.master); } else g.connect(this.master);
    this.voices++; src.onended = () => this.voices--; src.start();
  }
  suspend(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
}
