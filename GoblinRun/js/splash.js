// Moist Apps startup splash. The game loads behind it.
//   await playSplash({ onGesture })   resolves once the splash is gone
// Browsers block sound until the player taps. If this one does, "Tap to start" comes first, so the
// splash is heard, and onGesture is the moment to unlock the game's own audio.
// A tap, Escape, Enter or Space during the video skips it. Skipped entirely with reduced motion.

const SRC = new URL('../assets/splash/moistapps-splash-1080p.mp4', import.meta.url).href;
const STALL_MS = 5000; // never trap anyone on a slow connection

const CSS = `
#splash{position:fixed;inset:0;z-index:9999;background:#000;opacity:1;transition:opacity .4s ease;cursor:pointer;touch-action:manipulation}
#splash.done{opacity:0;pointer-events:none}
#splash video{position:absolute;inset:0;margin:auto;width:min(92vw,86vh);height:min(92vw,86vh);object-fit:cover}
#splash button{position:absolute;inset:0;width:100%;height:100%;border:0;background:none;text-align:center;color:#f3e2b1;font:22px/1.4 "Jacquard 12",serif;cursor:pointer}
#splash button span{display:inline-block;padding:14px 26px;border:2px solid #cc8e4c}
#splash button:focus-visible{outline:none}
#splash button:focus-visible span{outline:3px solid #f7c439;outline-offset:3px}
#splash [hidden]{display:none}`;

export function playSplash({ onGesture = () => {}, reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  if (reducedMotion) return Promise.resolve('skipped');
  return new Promise((resolve) => {
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    const css = make('style', { textContent: CSS });
    const box = make('div', { id: 'splash' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Moist Apps intro. Tap to skip.');
    const video = make('video', { playsInline: true, preload: 'auto', src: SRC });
    const start = make('button', { type: 'button', hidden: true });
    start.append(make('span', { textContent: 'Tap to start' }));
    box.append(video, start);
    document.head.append(css);
    document.body.append(box);

    let finished = false, waiting = false, stall;
    const watch = () => { clearTimeout(stall); stall = setTimeout(() => finish('stalled'), STALL_MS); };
    function finish(how) {
      if (finished) return;
      finished = true;
      clearTimeout(stall);
      removeEventListener('keydown', onKey, true);
      box.classList.add('done');
      setTimeout(() => { video.pause(); video.removeAttribute('src'); box.remove(); css.remove(); }, 420);
      resolve(how);
    }
    function begin() { // inside a tap or key press, so sound is allowed
      waiting = false;
      start.hidden = true;
      onGesture();
      watch();
      video.play().catch(() => finish('failed'));
    }
    function tapped() {
      if (waiting) return begin();
      onGesture();
      finish('tapped');
    }
    function onKey(e) {
      if (!['Escape', 'Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) tapped();
    }
    box.addEventListener('click', tapped);
    addEventListener('keydown', onKey, true);
    video.addEventListener('playing', () => clearTimeout(stall));
    video.addEventListener('ended', () => finish('ended'));
    video.addEventListener('error', () => finish('failed'));

    watch();
    video.play().catch((err) => {
      if (finished) return;
      if (err.name !== 'NotAllowedError') return finish('failed');
      clearTimeout(stall); // the wait is now for the player, not the network
      waiting = true;
      start.hidden = false;
      start.focus({ preventScroll: true });
    });
  });
}
