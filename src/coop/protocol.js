// What the two games may say to each other, and nothing else. Everything that arrives is untrusted:
// unknown types, unknown names, wrong kinds, long or too frequent messages are dropped; numbers are clamped.
// No text is ever sent: lines and replies travel as numbers into the chapter both games already have.

/** Same build or no join: the hashed file name of this chunk is different in every build. */
export const BUILD = '1/' + new URL(import.meta.url).pathname.split('/').pop();

const MAX_CHARS = 2048;
const MAX_PER_SECOND = 90;

const bool = (v) => (typeof v === 'boolean' ? v : null);
const num = (a, b) => (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : null);
const int = (a, b) => (v) => (Number.isInteger(v) && v >= a && v <= b ? v : null);
const one = (...list) => (v) => (list.includes(v) ? v : null);
const text = (max) => (v) => (typeof v === 'string' && v.length <= max ? v : null);
const tuple = (...fns) => (v) => {
  if (!Array.isArray(v) || v.length !== fns.length) return null;
  const out = fns.map((f, i) => f(v[i]));
  return out.includes(null) ? null : out;
};
const opt = (f) => Object.assign((v) => (v === undefined ? undefined : f(v)), { optional: true });

/** The taxi's state that the friend's game follows (host.js reads it, guest.js sets it). */
export const STATE = {
  keyInserted: bool, ignition: one('off', 'acc', 'on', 'start'), engineOn: bool, handbrake: bool,
  gear: one('P', 'R', 'N', 'D', '2', 'L', '1', '3', '4', '5'),
  headlights: one('off', 'low', 'high'), cabinLight: bool, indicator: one('off', 'left', 'right', 'hazard'),
  wipers: int(0, 2), radioOn: bool, radioStation: int(0, 9), meterOn: bool, vacantLamp: bool, horn: bool,
  glovebox: bool, visor: bool, locked: bool, torch: bool, fuel: num(0, 60), temp: num(0, 150),
  'w.fl': num(0, 1), 'w.fr': num(0, 1), 'w.rl': num(0, 1), 'w.rr': num(0, 1),
  'd.fl': num(0, 1), 'd.fr': num(0, 1), 'd.rl': num(0, 1), 'd.rr': num(0, 1), 'd.trunk': num(0, 1),
};
const state = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const k of Object.keys(STATE)) {
    if (v[k] === undefined) continue;
    const x = STATE[k](v[k]);
    if (x !== null) out[k] = x;
  }
  return out;
};

/** Controls the friend may ask the driver's car to change. */
export const FRIEND_CONTROLS = { wipers: int(0, 2), radio: bool, radioTune: one('next'), window: one(0, 1), lock: bool, torch: bool };
export const GESTURES = ['point', 'nod', 'shake'];
const REACH = one('key', 'ignition', 'gear', 'handbrake', 'headlights', 'indicator', 'wipers', 'cabinLight', 'radio', 'radioTune', 'meter', 'window', 'lock', 'glovebox', 'visor');
const look = tuple(num(-3.2, 3.2), num(-1.6, 1.6), num(-1, 1)); // yaw, pitch, lean
const spot = tuple(num(-1, 1), num(0.3, 1.7), num(-1.4, 1.8)); // a point on the glass, in the cab's own frame
const lineId = int(0, 999);
const SCENE = one('drive', 'wait', 'hail', 'curb', 'board', 'aboard', 'near', 'alight', 'gone', 'end');

const FROM_HOST = {
  welcome: { s: state, r: SCENE, h: num(0, 48), m: tuple(num(0, 9999), num(0, 999), num(0, 9999)) },
  no: { r: one('full', 'build') },
  again: {},
  snap: {
    p: tuple(num(-1e4, 1e4), num(-1e4, 1e4)), y: num(-1e4, 1e4), v: tuple(num(-60, 60), num(-6, 6)), // x z, yaw, speed, yaw rate
    u: tuple(num(-0.3, 0.3), num(-0.3, 0.3), num(-0.4, 0.4)), e: tuple(num(0, 9000), num(0, 2), num(0, 1), num(-1, 1), num(-1, 1)), // springs; rpm load brake steer wheels
    l: look, h: num(0, 48), n: num(0, 1e12),
  },
  set: { s: state },
  reach: { c: REACH },
  scene: { r: SCENE },
  line: { n: lineId },
  hush: {},
  ask: { n: lineId },
  pick: { n: lineId, k: int(0, 3) },
  fold: {},
  wipe: { p: spot },
  pause: { on: bool },
  pong: { n: num(0, 1e12) },
};
const FROM_GUEST = {
  hello: { b: text(80), in: bool }, // in: already in the seat (not at the menu)
  look: { l: look },
  act: { c: one(...Object.keys(FRIEND_CONTROLS)), v: opt((v) => (['number', 'boolean', 'string'].includes(typeof v) && String(v).length < 8 ? v : null)) },
  wipe: { p: spot },
  sug: { n: lineId, k: int(0, 3) },
  sign: { g: one(...GESTURES) },
  ping: { n: num(0, 1e12) },
};
const BOTH = { here: {}, bye: {} };

/** A raw string from the other side -> a clean new object, or null. */
export function readMessage(raw, fromHost) {
  if (typeof raw !== 'string' || raw.length > MAX_CHARS) return null;
  let m;
  try {
    m = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return null;
  const table = fromHost ? FROM_HOST : FROM_GUEST;
  const spec = Object.hasOwn(table, m.t) ? table[m.t] : Object.hasOwn(BOTH, m.t) ? BOTH[m.t] : null;
  if (!spec) return null;
  const out = { t: m.t };
  for (const [k, f] of Object.entries(spec)) {
    const v = f(m[k]);
    if (v === null || (v === undefined && !f.optional)) return null;
    out[k] = v;
  }
  if (m.t === 'act') {
    out.v = FRIEND_CONTROLS[out.c](out.v);
    if (out.v === null) return null;
  }
  return out;
}

/** At most MAX_PER_SECOND messages a second from one side; the rest are dropped. */
export function rateLimit() {
  let t0 = -Infinity, n = 0;
  return () => {
    const t = performance.now();
    if (t - t0 > 1000) {
      t0 = t;
      n = 0;
    }
    return ++n <= MAX_PER_SECOND;
  };
}
