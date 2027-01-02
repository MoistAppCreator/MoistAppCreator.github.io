/* Moist Apps splash screen.
   Plays every time the page loads, except for visitors who ask for reduced motion.
   Add ?splash to the address to play it for them too.
   It always plays with sound. Browsers only allow that after a click or key press, so when
   there has been none yet it waits behind a "Click to start" button.
   Load it in <head> with a plain <script src>, so the page never flashes first. */
(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && !/[?&]splash\b/.test(location.search)) return;

  var root = document.documentElement;
  var base = document.currentScript.src.replace(/[^/]*$/, '');
  var css = document.createElement('style');
  css.textContent =
    'html.splash-on{overflow:hidden!important;background:#000}' +
    '#splash{position:fixed;inset:0;z-index:2147483647;background:#000;transition:opacity .45s ease;' +
      'font:600 16px/1 system-ui,sans-serif}' +
    '#splash.done{opacity:0;pointer-events:none}' +
    '#splash video{position:absolute;inset:0;margin:auto;width:min(92vw,82vh);height:min(92vw,82vh);object-fit:contain}' +
    '#splash div{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));display:flex;gap:8px}' +
    '#splash button{min-height:44px;padding:0 18px;border:2px solid #0d7bf7;border-radius:22px;background:#000;color:#fff;font:inherit;cursor:pointer}' +
    '#splash button:hover{background:#0d7bf7}' +
    '#splash button:focus-visible{outline:3px solid #ffaa00;outline-offset:2px}' +
    '#splash .start{position:absolute;inset:0;width:100%;border:0;border-radius:0;font-size:clamp(24px,5vmin,44px)}' +
    '#splash .start:hover{background:#000;color:#7fc0ff}' +
    '#splash .start:focus-visible{outline:0;text-decoration:underline;text-underline-offset:.35em}' +
    '#splash [hidden]{display:none}';

  var box = document.createElement('div');
  box.id = 'splash';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Moist Apps intro');
  var video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.src = base + 'splash.mp4';
  var bar = document.createElement('div');
  var sound = button(matchMedia('(pointer: coarse)').matches ? 'Tap to start' : 'Click to start');
  var skip = button('Skip intro');
  sound.hidden = true;
  sound.className = 'start';
  bar.append(skip);
  box.append(video, sound, bar);
  root.append(css, box);
  root.classList.add('splash-on');

  var finished = false;
  var stall = setTimeout(finish, 5000);            // never trap anyone on a slow connection

  video.addEventListener('playing', function () { clearTimeout(stall); });
  video.addEventListener('ended', finish);
  video.addEventListener('error', finish);
  skip.addEventListener('click', finish);
  sound.addEventListener('click', function () {
    sound.hidden = true;
    stall = setTimeout(finish, 5000);
    video.currentTime = 0;
    video.play().catch(finish);
    skip.focus();
  });
  document.addEventListener('keydown', onKey);
  document.addEventListener('DOMContentLoaded', lock);
  if (document.body) lock();

  // Blocked until the visitor interacts: wait for that, never play silently.
  video.play().catch(function (err) {
    if (finished) return;
    if (err.name !== 'NotAllowedError') return finish();
    clearTimeout(stall);
    sound.hidden = false;
    sound.focus({ preventScroll: true });
  });

  function button(label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    return b;
  }
  function onKey(e) { if (e.key === 'Escape') finish(); }
  function lock() { if (!finished) { document.body.inert = true; (sound.hidden ? skip : sound).focus({ preventScroll: true }); } }
  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(stall);
    document.removeEventListener('keydown', onKey);
    if (document.body) document.body.inert = false;
    root.classList.remove('splash-on');
    box.classList.add('done');
    setTimeout(function () { video.pause(); box.remove(); css.remove(); }, 500);
    window.dispatchEvent(new Event('splashdone'));
  }
})();
