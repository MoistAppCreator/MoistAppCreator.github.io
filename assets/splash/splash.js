/* Moist Apps splash screen.
   Plays once per visit (browser session). Add ?splash to the address to replay it.
   Load it in <head> with a plain <script src>, so the page never flashes first. */
(function () {
  var KEY = 'moist-splash-seen';
  var replay = /[?&]splash\b/.test(location.search);
  var seen = false;
  try { seen = !!sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, '1'); } catch (e) {}
  if (!replay && (seen || matchMedia('(prefers-reduced-motion: reduce)').matches)) return;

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
  var sound = button('Play with sound');
  var skip = button('Skip intro');
  sound.hidden = true;
  bar.append(sound, skip);
  box.append(video, bar);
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
    video.muted = false;
    video.currentTime = 0;
    video.play().catch(finish);
    skip.focus();
  });
  document.addEventListener('keydown', onKey);
  document.addEventListener('DOMContentLoaded', lock);
  if (document.body) lock();

  // Browsers block sound until the visitor interacts, so fall back to a silent
  // play and offer the sound as a button.
  video.play().catch(function (err) {
    if (finished) return;
    if (err.name !== 'NotAllowedError') return finish();
    video.muted = true;
    sound.hidden = false;
    video.play().catch(finish);
  });

  function button(label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    return b;
  }
  function onKey(e) { if (e.key === 'Escape') finish(); }
  function lock() { if (!finished) { document.body.inert = true; skip.focus({ preventScroll: true }); } }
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
