// Fixed-shape object pool. Live items stay packed in `live`, so loops never skip holes and nothing is garbage collected.
export class Pool {
  constructor(make, size = 64, max = Infinity) {
    this.make = make; this.max = max; this.live = []; this.free = [];
    for (let i = 0; i < size; i++) this.free.push(make());
    this.created = size;
  }
  get() {
    let o = this.free.pop();
    if (!o) {
      if (this.live.length >= this.max) return null;
      o = this.make(); this.created++;
    }
    o._i = this.live.length; this.live.push(o);
    return o;
  }
  release(o) {
    const i = o._i;
    if (i < 0 || this.live[i] !== o) return;      // releasing twice is harmless
    const last = this.live.pop();
    if (last !== o) { this.live[i] = last; last._i = i; }
    o._i = -1; this.free.push(o);
  }
  clear() { while (this.live.length) this.release(this.live[this.live.length - 1]); }
}
