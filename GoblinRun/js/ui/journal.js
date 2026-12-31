// The Den Journal: puts screens on the desk and turns pages between them. Card screens are dealt and gathered.
import { $, $$, clamp, node, url } from './dom.js';

const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const rnd = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5; return x - Math.floor(x); };
const TURN = 420;

export function createJournal(root, ctx) {
  const layer = node(`<div class="menus" hidden><canvas class="desk" aria-hidden="true"></canvas><canvas class="life" aria-hidden="true"></canvas><i class="ic candle" style="--s:4;background-image:url(${url(['misc', 0, 0])})"></i><div class="holder"></div></div>`);
  root.append(layer); const holder = $('.holder', layer), desk = $('.desk', layer);
  let cur = null, running = null, closing = null;
  const phone = () => layer.clientWidth < 700, calm = () => ctx.settings.reducedMotion;

  function build(name, m) {
    const el = node(`<div class="scr on-${name} ${m.cards ? 'st-cards' : 'st-book'}" role="dialog" aria-modal="true" aria-label="${m.title}" tabindex="-1">${m.cards
      ? '<div class="table"><div data-r="head"></div><div data-r="story"></div><div data-r="hand"></div><div data-r="detail"></div><div class="acts" data-r="acts"></div></div>'
      : `<div class="bookbox"><i class="ic peek" style="--s:4;background-image:url(${url('goblin')})"></i><div class="book"><div class="pg l" data-r="left"></div><div class="pg r" data-r="right"></div></div></div>`}</div>`);
    fill(el, m); return { name, el, cards: !!m.cards };
  }
  const fill = (el, m) => $$('[data-r]', el).forEach(r => ctx.html(r, m[r.dataset.r] || ''));
  const toEnd = s => { const f = $('.full', s.el); if (f) f.scrollTop = f.scrollHeight; };

  function drawDesk() {
    const w = Math.ceil(layer.clientWidth / 4), h = Math.ceil(layer.clientHeight / 4); if (!w || (desk.width === w && desk.height === h)) return;
    desk.width = w; desk.height = h; const g = desk.getContext('2d'); g.fillStyle = '#331b0b'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 22) { g.fillStyle = '#21110b'; g.fillRect(0, y, w, 1); for (let i = 0; i < w / 9; i++) { g.fillStyle = i % 3 ? '#21110b' : '#4a2a14'; g.fillRect(rnd(y + i) * w | 0, y + 2 + rnd(i * 3 + y) * 18 | 0, 6 + rnd(i + y * 2) * 26 | 0, 1); } }
    const candle = $('.candle', layer), cw = candle.offsetWidth; if (!cw) return; // no room for the candle
    const M = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], cx = (candle.offsetLeft + cw / 2) / 4, cy = (candle.offsetTop + cw * .35) / 4, R = cw * .75; g.fillStyle = '#714e34'; // candle light on the wood
    for (let y = Math.max(0, cy - R | 0); y < cy + R; y++) for (let x = Math.max(0, cx - R | 0); x < cx + R; x++) if ((.8 - Math.hypot(x - cx, y - cy) / R) * 16 > M[(y & 3) * 4 + (x & 3)]) g.fillRect(x, y, 1, 1);
  }

  /* ---------- movement ---------- */
  const rel = n => { const a = n.getBoundingClientRect(), s = holder.getBoundingClientRect(); return { x: a.left - s.left, y: a.top - s.top, w: a.width, h: a.height }; };
  function copy(n) {
    const c = n.cloneNode(true), r = n.getBoundingClientRect(); c.style.cssText += `;width:${r.width}px;height:${r.height}px;margin:0`;
    c._from = n; return c;
  }
  const box = (cls, r, ...kids) => { const d = document.createElement('div'); d.className = cls; d.style.cssText = `position:absolute;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`; d.append(...kids); return d; };
  const scrolls = over => $$('*', over).forEach(c => { if (c._from) { c.scrollTop = c._from.scrollTop; const a = $('.full', c), b = $('.full', c._from); if (a && b) a.scrollTop = b.scrollTop; } });

  // Forward turns lift the right page over the spine. A backward turn is the same leaf played in reverse.
  function pageTurn(A, B, dir) {
    const [X, Y] = dir > 0 ? [A, B] : [B, A], ph = phone(), src = $(ph ? '.book' : '.pg.r', X), r = rel(src), b = rel($('.book', X)), N = ph ? 3 : 4, sw = r.w / N;
    const face = (n, i, back) => { const c = n ? copy(n) : node('<div class="pg blank"></div>'), f = document.createElement('div'); f.className = 'face' + (back ? ' rev' : '');
      c.style.cssText += `;position:absolute;left:${-i * sw}px;top:0;width:${r.w}px;height:${r.h}px`; f.append(c, node('<i class="shade"></i>')); return f; };
    const base = box('book flat', b, ...(ph ? [] : [copy($('.pg.l', X)), copy($('.pg.r', Y))])); if (ph) { const c = copy($('.book', Y)); base.className = ''; base.append(c); }
    const leaf = box('leaf', r); let host = leaf; const strips = [];
    for (let i = 0; i < N; i++) { const s = box('strip', { x: i ? sw : 0, y: 0, w: sw + 1, h: r.h }, face(src, i), face(ph ? null : $('.pg.l', Y), N - 1 - i, true)); host.append(s); strips.push(s); host = s; }
    const cast = box('cast', r), persp = node('<div class="persp"></div>'); persp.append(leaf); persp.style.perspectiveOrigin = `${r.x}px 40%`;
    const over = node(`<div class="over" inert aria-hidden="true"></div>`); over.append(base, cast, persp);
    A.style.visibility = B.style.visibility = 'hidden'; holder.append(over); scrolls(over);
    const F = 14, frames = strips.map(() => []), lit = strips.map(() => []), dark = [];
    for (let k = 0; k <= F; k++) {
      const t = k / F, p = ease(dir > 0 ? t : 1 - t), bend = Math.sin(Math.PI * p) * 75, lead = clamp(-180 * p - bend * .45, -180, 0); let sum = 0;
      strips.forEach((s, i) => { const a = i ? bend / (N - 1) * (1.4 - i / N) * .8 : lead; sum += a; frames[i].push({ transform: `rotateY(${a.toFixed(2)}deg)` }); lit[i].push({ opacity: (1 - Math.abs(Math.cos(sum * Math.PI / 180))) * .5 }); });
      dark.push({ opacity: Math.sin(Math.PI * p) * .4 });
    }
    const opt = { duration: TURN, fill: 'both' }, anims = [cast.animate(dark, opt)];
    strips.forEach((s, i) => { anims.push(s.animate(frames[i], opt)); [0, 1].forEach(f => anims.push(s.children[f].lastChild.animate(lit[i], opt))); });
    return { dur: TURN, end() { anims.forEach(a => a.cancel()); over.remove(); A.style.visibility = B.style.visibility = ''; } };
  }

  // Cards fly to and from one deck in the middle, turning over on the way. A book slides off the desk to make room.
  function deal(A, B) {
    const s = holder.getBoundingClientRect(), anims = [], half = 190;
    const spread = (R, inn, delay) => {
      $$('.card', R).forEach((n, i, all) => { const r = n.getBoundingClientRect(), dx = s.left + s.width / 2 - r.left - r.width / 2, dy = s.top + s.height * .5 - r.top - r.height / 2, wait = delay + i / all.length * 60;
        const deck = { transform: `perspective(900px) translate(${dx}px,${dy}px) rotate(${i % 2 ? 5 : -4}deg) scale(.7) rotateY(180deg)` }, up = { transform: 'perspective(900px) translate(0,0) rotate(0) scale(1) rotateY(0)' };
        const o = { duration: half - 40, delay: wait, fill: 'both', easing: 'ease-in-out' };
        anims.push(n.animate(inn ? [deck, up] : [up, deck], o), n.animate(inn ? [{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0, offset: .51 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: .49 }, { opacity: 1, offset: .5 }, { opacity: 1 }], { ...o, pseudoElement: '::after' })); });
      $$('h1, .rib', R).forEach(n => anims.push(n.animate([{ opacity: inn ? 0 : 1 }, { opacity: inn ? 1 : 0 }], { duration: 120, delay: inn ? delay + 80 : 0, fill: 'both' })));
      anims.push(R.animate([{ opacity: inn ? 0 : 1 }, { opacity: inn ? 1 : 0 }], { duration: 1, delay: inn ? delay : half + 20, fill: 'both' }));
    };
    const slide = (R, inn, delay) => anims.push(R.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(60px)', opacity: 0 }], { duration: half, delay, fill: 'both', easing: 'ease-in-out', direction: inn ? 'reverse' : 'normal' }));
    const isCards = R => R.classList.contains('st-cards');
    if (A) isCards(A) ? spread(A, false, 0) : slide(A, false, 0);
    const lag = A ? half : 40; isCards(B) ? spread(B, true, lag) : slide(B, true, lag);
    return { dur: lag + half + 40, end() { anims.forEach(a => a.cancel()); } };
  }
  function fade(A, B, dur = 140) {
    const o = { duration: dur, fill: 'both' }, anims = [B.animate([{ opacity: 0 }, { opacity: 1 }], o)]; if (A) anims.push(A.animate([{ opacity: 1 }, { opacity: 0 }], o));
    return { dur, end() { anims.forEach(a => a.cancel()); } };
  }

  function go(name, model, dir = 1) {
    finish(); closing?.();
    const first = layer.hidden, A = cur; layer.hidden = false; layer.dataset.on = name; ctx.root.classList.add('covered'); drawDesk();
    const B = build(name, model); holder.append(B.el); cur = B; toEnd(B);
    if (A) A.el.inert = true; B.el.inert = false;
    const T = calm() ? fade(A?.el, B.el) : !A ? (B.cards ? deal(null, B.el) : fade(null, B.el, 200)) : A.cards || B.cards ? deal(A.el, B.el) : pageTurn(A.el, B.el, dir);
    if (first) layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: calm() ? 120 : 180 });
    let over = false; layer.classList.add('turning');
    const end = () => { if (over) return; over = true; clearTimeout(timer); running = null; T.end(); A?.el.remove(); layer.classList.remove('turning'); };
    const timer = setTimeout(end, T.dur + 16); running = end;
    B.el.focus({ preventScroll: true });
  }
  const finish = () => running?.();
  function close() {
    if (layer.hidden || closing) return; finish(); const old = cur; cur = null; if (old) old.el.inert = true; ctx.root.classList.remove('covered');
    layer.style.pointerEvents = 'none'; const a = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: calm() ? 80 : 150, fill: 'both' });
    let timer = 0; closing = () => { clearTimeout(timer); closing = null; a.cancel(); old?.el.remove(); layer.hidden = true; layer.style.pointerEvents = ''; };
    timer = setTimeout(() => closing?.(), calm() ? 90 : 160);
  }
  return { layer, life: $('.life', layer), go, close, finish, turning: () => !!running, resize: drawDesk, get name() { return cur?.name || null; }, get el() { return cur?.el || null; },
    refresh(model) { if (cur) { const f = $('.full', cur.el), low = f && f.scrollTop + f.clientHeight >= f.scrollHeight - 4; fill(cur.el, model); if (low) toEnd(cur); } } };
}
