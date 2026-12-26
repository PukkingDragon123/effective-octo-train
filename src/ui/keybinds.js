// Keyboard remapping on top of core/Input KEY_BINDINGS.
//   * registers the actions core/Input does not know (pray R, doorLock K, highBeam B, wallet N)
//   * settings.keyBindings = { action: [codes] } holds only what the player changed (saved with settings)
//   * bindKey(action, code) -> { ok, swapped?: action, reason?: 'reserved' }: one key, one action; a key that is
//     already taken swaps places with the old key, so nothing is ever left unbound
//   * resetKeys() back to the defaults
import { KEY_BINDINGS } from '../core/Input.js';
import { settings } from '../core/Settings.js';

KEY_BINDINGS.pray ||= ['KeyR'];
KEY_BINDINGS.doorLock ||= ['KeyK'];
KEY_BINDINGS.highBeam ||= ['KeyB'];
KEY_BINDINGS.wallet ||= ['KeyN'];

export const DEFAULT_KEYS = Object.fromEntries(Object.entries(KEY_BINDINGS).map(([a, c]) => [a, c.slice()]));

/** Menu-only actions keep their keys (a menu must always be usable). */
const FIXED = new Set(['pause', 'skip', 'confirm', 'back_ui', 'debug']);
/** Keys that belong to the menus or the browser. */
const RESERVED = new Set(['Escape', 'Enter', 'NumpadEnter', 'Backspace', 'Backquote', 'MetaLeft', 'MetaRight', 'ContextMenu', 'PrintScreen', 'F5', 'F11', 'F12']);

export const isRemappable = (action) => !!KEY_BINDINGS[action] && !FIXED.has(action);

function save() {
  const out = {};
  for (const [a, codes] of Object.entries(KEY_BINDINGS)) {
    if (DEFAULT_KEYS[a] && codes.join() !== DEFAULT_KEYS[a].join()) out[a] = codes.slice();
  }
  settings.set('keyBindings', Object.keys(out).length ? out : null);
}

/** Read the saved keys into KEY_BINDINGS (boot, and after settings.reset()). */
export function applyKeys() {
  const saved = settings.get('keyBindings') || {};
  for (const [a, codes] of Object.entries(DEFAULT_KEYS)) {
    const s = saved[a];
    const ok = isRemappable(a) && Array.isArray(s) && s.length && s.every((c) => typeof c === 'string' && !RESERVED.has(c));
    KEY_BINDINGS[a] = ok ? s.slice() : codes.slice();
  }
}

export function bindKey(action, code) {
  if (!isRemappable(action) || !code || RESERVED.has(code)) return { ok: false, reason: 'reserved' };
  const mine = KEY_BINDINGS[action];
  if (mine[0] === code) return { ok: true };
  const old = mine[0];
  const own = mine.indexOf(code);
  if (own > 0) {
    mine[0] = code;
    mine[own] = old;
    save();
    return { ok: true };
  }
  let swapped = null;
  for (const [a, codes] of Object.entries(KEY_BINDINGS)) {
    if (a === action || !isRemappable(a)) continue;
    const i = codes.indexOf(code);
    if (i < 0) continue;
    codes[i] = old;
    swapped = a;
  }
  mine[0] = code;
  save();
  return { ok: true, swapped };
}

export function resetKeys() {
  settings.set('keyBindings', null);
  applyKeys();
}
export const keysChanged = () => !!settings.get('keyBindings');

applyKeys();
settings.onChange(({ key }) => (key === '*' || key === 'keyBindings') && applyKeys());
