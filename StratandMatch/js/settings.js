// All player settings, described once. Every options menu layout is built from this list.
import { FX_MODES } from './engine/fxmodes.js';
const KEY = 'stratmatch.settings.v2';
const names = k => FX_MODES[k].map((m, i) => ({ value: i, label: m.name, note: m.note }));
export const SCHEMA = [
  { id: 'sound', label: 'Sound', items: [
    { id: 'volume', label: 'Volume', type: 'range', def: 0.6 },
    { id: 'battleVolume', label: 'Battle sounds', type: 'range', def: 0.8 },
    { id: 'uiVolume', label: 'Board and menu sounds', type: 'range', def: 1 },
    { id: 'mute', label: 'Mute everything', type: 'toggle', def: false } ] },
  { id: 'visuals', label: 'Visuals', items: [
    { id: 'shake', label: 'Screen shake', type: 'range', def: 0.6 },
    { id: 'flash', label: 'Bright flashes', type: 'toggle', def: true },
    { id: 'particles', label: 'Particles', type: 'range', def: 1 },
    { id: 'brightness', label: 'Brightness', type: 'range', min: 0.6, max: 1.5, def: 1 },
    { id: 'gradeAmount', label: 'Team colour strength', type: 'range', def: 1 },
    { id: 'bloom', label: 'Glow', type: 'range', def: 0.5 },
    { id: 'ao', label: 'Contact shadows', type: 'choice', options: names('ao'), def: 4 },
    { id: 'light', label: 'Lighting', type: 'choice', options: names('light'), def: 5 },
    { id: 'grade', label: 'Team colours', type: 'choice', options: names('grade'), def: 5 },
    { id: 'trail', label: 'Trails', type: 'choice', options: names('trail'), def: 2 },
    { id: 'charge', label: 'Attack warning', type: 'choice', options: names('charge'), def: 1 },
    { id: 'resolution', label: 'Sharpness', type: 'choice', options: [{ value: 0.5, label: 'Low' }, { value: 0.75, label: 'Medium' }, { value: 1, label: 'Full' }], def: 1 },
    { id: 'fps', label: 'Show frame rate', type: 'toggle', def: false } ] },
  { id: 'controls', label: 'Controls', items: [
    { id: 'speedToggle', label: 'Speed button: press once instead of hold', type: 'toggle', def: false },
    { id: 'keyPause', label: 'Pause', type: 'key', def: 'KeyP' },
    { id: 'keySpeed', label: 'Speed up', type: 'key', def: 'Space' },
    { id: 'keyPatterns', label: 'Pattern sheet', type: 'key', def: 'Tab' },
    { id: 'keyDelete', label: 'Delete resource', type: 'key', def: 'KeyX' },
    { id: 'keyOptions', label: 'Options', type: 'key', def: 'KeyO' } ] },
  { id: 'help', label: 'Help', items: [
    { id: 'hints', label: 'First-time hints', type: 'toggle', def: true },
    { id: 'resetHints', label: 'Show all hints again', type: 'action' },
    { id: 'resetAll', label: 'Reset all settings', type: 'action' } ] },
];
export const DEFAULTS = Object.fromEntries(SCHEMA.flatMap(g => g.items).filter(i => i.type !== 'action').map(i => [i.id, i.def]));
const listeners = new Set();
let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage may be blocked */ }
export const settings = { ...DEFAULTS };
for (const k in DEFAULTS) if (typeof saved[k] === typeof DEFAULTS[k]) settings[k] = saved[k];
if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) { if (saved.shake === undefined) settings.shake = 0; if (saved.flash === undefined) settings.flash = false; }
export function setSetting(id, value) { settings[id] = value; try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* keep playing without saving */ } for (const f of listeners) f(id, value); }
export function resetSettings() { for (const k in DEFAULTS) setSetting(k, DEFAULTS[k]); }
export const onSetting = f => { listeners.add(f); return () => listeners.delete(f); };
export const keyName = c => c.replace(/^Key|^Digit/, '').replace('Space', 'Space bar').replace(/^Arrow/, 'Arrow ');
