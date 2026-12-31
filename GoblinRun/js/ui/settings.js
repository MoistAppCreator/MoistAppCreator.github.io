// Player settings, kept in localStorage. Storage can be missing or blocked, so every use is guarded.
const KEY = 'goblinrun.settings';
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const LIMITS = { music: 10, effects: 10, shake: 2, textSize: 2 };

export function loadSettings() {
  const s = { music: 6, effects: 8, shake: 1, reducedMotion: calm(), textSize: 1, difficulty: 'normal' };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const [k, max] of Object.entries(LIMITS)) if (Number.isInteger(saved[k])) s[k] = Math.min(max, Math.max(0, saved[k]));
    if (typeof saved.reducedMotion === 'boolean') s.reducedMotion = saved.reducedMotion;
    if (['easy', 'normal', 'hard'].includes(saved.difficulty)) s.difficulty = saved.difficulty;
  } catch { /* first visit, or storage blocked */ }
  return s;
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* the choice still holds for this visit */ }
}
