// The browser took the graphics context away (driver reset, too many tabs, a phone short of memory).
// Textures come back only from images, and some pictures were baked on the GPU, so the page starts again
// and goes straight on from the last checkpoint: no menu, no loading ritual. Losing it a third time
// within a few minutes stops at the menu instead of going round in circles.
import { g } from '../context.js';

const KEY = 'dlb.recover';
const read = () => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || 'null');
  } catch (e) {
    return null;
  }
};

/** At boot: true when this start should carry on from the last checkpoint. (Once per reload.) */
export function takeRecovery() {
  const r = read();
  if (!r?.resume || Date.now() - r.at > 120000) return false;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...r, resume: false }));
  } catch (e) {
    return false;
  }
  return r.n <= 2;
}

export function installContextRecovery() {
  const canvas = g.engine?.renderer?.domElement;
  if (!canvas) return;
  let going = false;
  const restart = () => {
    if (going) return;
    going = true;
    const last = read();
    const n = last && Date.now() - last.at < 300000 ? (last.n || 0) + 1 : 1;
    const st = g.fsm?.currentName;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), n, resume: !!g.save && !!st && st !== 'menu' && !g.coop }));
    } catch (e) {
      /* private mode: the menu's own Continue still works */
    }
    location.reload();
  };
  canvas.addEventListener('webglcontextlost', () => {
    console.warn('[game] graphics context lost: starting again from the last checkpoint');
    // a hidden tab (a phone that switched apps) waits until it is looked at again
    if (document.hidden) document.addEventListener('visibilitychange', () => !document.hidden && restart());
    else setTimeout(restart, 1200);
  });
}
