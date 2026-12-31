const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Preview clips only load and run while they are on screen. */
if (!calm) {
  const io = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting }) =>
    isIntersecting ? v.play().catch(() => {}) : v.pause()));
  document.querySelectorAll('.shot video').forEach(v => io.observe(v));
}

/* Screenshot strips. The first button is always the promo; the others carry data-full.
   Hiding the promo clip also pauses it, through the observer above. */
document.querySelectorAll('.strip').forEach(strip => {
  const frame = strip.previousElementSibling, promo = frame.firstElementChild, buttons = [...strip.children];
  const still = Object.assign(new Image(), { className: 'still', alt: '', hidden: true });
  frame.append(still);
  let wanted = buttons[0];
  buttons.forEach(b => b.addEventListener('click', async () => {
    wanted = b;
    buttons.forEach(o => o.setAttribute('aria-pressed', o === b));
    b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    const src = b.dataset.full;
    if (src) {
      const next = new Image(); next.src = src;
      await next.decode().catch(() => {});       // keep the old picture up until the new one is ready
      if (wanted !== b) return;                  // another one was clicked meanwhile
      still.src = src;
    }
    still.hidden = !src;
    promo.hidden = !!src;
  }));
});

/* Filter: each game lists where it runs in data-where. */
const games = [...document.querySelectorAll('.games li')];
document.querySelectorAll('[name=where]').forEach(r => {
  const fits = li => !r.value || li.dataset.where.split(' ').includes(r.value);
  r.nextElementSibling.append(` (${games.filter(fits).length})`);
  r.addEventListener('change', apply);
  if (r.checked) apply();                       // the browser may restore an old choice
  function apply() { games.forEach(li => { li.hidden = !fits(li); }); }
});

/* Sort: the list is written newest first in index.html. Pressing the chosen button again flips it. */
const list = document.getElementById('games'), title = li => li.querySelector('h2 img').alt;
const sorts = {
  date: { order: [...games], labels: ['Newest first', 'Oldest first'] },
  name: { order: [...games].sort((a, b) => title(a).localeCompare(title(b))), labels: ['A to Z', 'Z to A'] },
};
const sortButtons = document.querySelectorAll('[data-sort]');
sortButtons.forEach(b => b.addEventListener('click', () => {
  const sort = sorts[b.dataset.sort];
  sort.flipped = b.getAttribute('aria-pressed') === 'true' && !sort.flipped;
  b.textContent = sort.labels[+sort.flipped];
  sortButtons.forEach(o => o.setAttribute('aria-pressed', o === b));
  list.append(...(sort.flipped ? [...sort.order].reverse() : sort.order));
}));

/* The sign: the site name in blocks, shot down with the ship from Blocks. */
const FONT = {
  m: ['11111', '10101', '10101', '10101', '10101'], o: ['0110', '1001', '1001', '1001', '0110'],
  i: ['1', '0', '1', '1', '1'], s: ['0111', '1000', '0110', '0001', '1110'],
  t: ['010', '111', '010', '010', '011'], a: ['0110', '1001', '1111', '1001', '1001'],
  p: ['1110', '1001', '1110', '1000', '1000'],
};
const cv = document.querySelector('#arcade canvas'), c = cv.getContext('2d'), hint = document.getElementById('hint');
const ship = { x: 0, to: 0 };
let W = 0, H, unit, blocks = [], shots = [], bits = [], keys = {}, cooldown = 0, onScreen = true, last = 0, refill = 0;
if (matchMedia('(pointer:coarse)').matches) hint.textContent = 'Tap to shoot the sign';

function resize() {
  const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio, 2);
  if (r.width === W && Math.abs(r.height - H) < 120 && blocks.length) return;   // phone address bars resize the page
  W = r.width; H = r.height;
  cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
  ship.x = ship.to = W / 2;
  build();
}
function build() {
  clearTimeout(refill);
  const wide = W > 800, lines = wide ? [['moist', 'apps']] : [['moist'], ['apps']];
  unit = Math.min(W * .88 / (wide ? 41 : 21), H * .5 / (wide ? 5 : 11));
  blocks = []; shots = [];
  lines.forEach((words, row) => {
    const cells = []; let x = 0;
    words.forEach(word => {
      for (const ch of word) {
        FONT[ch].forEach((bitsRow, y) => [...bitsRow].forEach((b, k) => { if (b === '1') cells.push([x + k, y, word]); }));
        x += FONT[ch][0].length + 1;
      }
      x += 2;
    });
    x -= 3;
    cells.forEach(([cx, cy, word]) => blocks.push({
      x: (W - x * unit) / 2 + cx * unit, y: H * (wide ? .23 : .17) + (cy + row * 6) * unit,
      color: word === 'moist' ? '#9beafc' : '#ffab00',
    }));
  });
}
function shoot() {
  if (cooldown > 0) return;
  cooldown = .16; hint.style.opacity = 0;
  shots.push({ x: ship.x, y: H - 76 });
}
function smash(b) {
  blocks.splice(blocks.indexOf(b), 1);
  if (!calm) for (let i = 0; i < 4; i++) bits.push({
    x: b.x + (i % 2) * unit / 2, y: b.y + (i >> 1) * unit / 2, color: b.color, life: 1,
    vx: (i % 2 - .5) * 260 + Math.random() * 80 - 40, vy: -160 * Math.random() - 60,
  });
  if (!blocks.length) refill = setTimeout(build, 900);
}
const aim = e => { ship.to = e.clientX - cv.getBoundingClientRect().left; };
cv.addEventListener('pointermove', aim);
cv.addEventListener('pointerdown', e => { aim(e); if (e.pointerType !== 'mouse') ship.x = ship.to; shoot(); });
cv.addEventListener('keydown', e => { if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) { e.preventDefault(); keys[e.key] = true; } });
cv.addEventListener('keyup', e => { keys[e.key] = false; });
cv.addEventListener('blur', () => { keys = {}; });
document.getElementById('again').addEventListener('click', build);
new ResizeObserver(resize).observe(cv);
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(cv);

requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.033, (now - last) / 1000); last = now;
  if (!onScreen || !W) return;
  cooldown -= dt;
  if (keys.ArrowLeft) ship.to -= 620 * dt;
  if (keys.ArrowRight) ship.to += 620 * dt;
  if (keys[' ']) shoot();
  ship.to = Math.max(24, Math.min(W - 24, ship.to));
  ship.x += (ship.to - ship.x) * Math.min(1, dt * 22);
  shots = shots.filter(s => {
    const from = s.y; s.y -= 900 * dt;
    const hit = blocks.filter(b => s.x > b.x - 4 && s.x < b.x + unit + 4 && b.y < from && b.y + unit > s.y).sort((a, b) => b.y - a.y)[0];
    if (hit) smash(hit);
    return !hit && s.y > -20;
  });
  bits = bits.filter(b => { b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt * 1.2; return b.life > 0; });

  c.clearRect(0, 0, W, H);
  const gap = Math.max(2, unit * .1);
  blocks.forEach(b => { c.fillStyle = b.color; c.fillRect(b.x, b.y, unit - gap, unit - gap); });
  bits.forEach(b => { c.globalAlpha = b.life; c.fillStyle = b.color; c.fillRect(b.x, b.y, unit * .4, unit * .4); });
  c.globalAlpha = 1;
  c.fillStyle = '#fff'; c.fillRect(ship.x - 24, H - 62, 48, 14); c.fillRect(ship.x - 5, H - 72, 10, 10);
  c.fillStyle = '#ffe34d'; shots.forEach(s => c.fillRect(s.x - 2.5, s.y, 5, 14));
});
