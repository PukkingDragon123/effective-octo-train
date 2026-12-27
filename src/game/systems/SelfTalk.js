// Ton talks to himself: when, and how often. One voice for everything he mutters (the lines: data/tonTalk.js), so nothing
// piles up: one remark at a time, a long silence after it, never over somebody else, never in a struggle or at the fork.
//   say(key, { pool, urgent })     tries MOOD[key]; true when he says something
//   react(ev)                      REACT[ev]: the gasp when the car does something
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { GLOBAL_UNIFORMS } from '../../render/index.js';
import { REACT, PLACE, MOOD } from '../data/tonTalk.js';
import { resolveLines } from '../data/logic.js';

const GAP = 42, GAP_ABOARD = 80, HUSH = 7; // s between two remarks (alone / with somebody in the car), s of silence before one
const PLACE_M = 75;
let nextAt = 0, reactAt = 0, fillAt = 45, fillN = 0;
const night = () => g.save?.loops || 0;

/** The next thing of a pool he has not said tonight (another one first each night). */
function pick(pool) {
  const said = g.dialogue.said, n = pool.length, from = night();
  for (let i = 0; i < n; i++) {
    const e = pool[(from + i) % n];
    if (!said.has(e[0].who + '|' + e[0].th)) return e;
  }
  return null;
}
function calm() {
  const r = g.ride;
  return !!g.dialogue?.idle && !g.dialogue._choiceOpen && !g.monster && !g.qte?.active && !g.isDying?.() && !g.stamina?.out && !g.cameraRig.inCinematic
    && !g.economy?.busy && !g.actions?.paper?.up && !(r && (r.playing || r.queue?.length || ['boarding', 'forkApproach', 'resolving', 'gate', 'lastFork'].includes(r.phase)));
}
export function say(key, opts = {}) {
  const pool = opts.pool || MOOD[key];
  if (!pool || !g.dialogue || !calm()) return false;
  const now = g.engine.time, aboard = !!g.ride?.passenger?.aboard;
  if (!opts.urgent && now < nextAt) return false;
  if (g.dialogue.quietFor < (opts.urgent ? 1.2 : aboard ? HUSH + 5 : HUSH)) return false;
  const e = pick(pool);
  if (!e) return false;
  const lines = resolveLines(e, { save: g.save, hour: g.clock?.hour });
  if (!lines.length) return false;
  nextAt = now + (aboard ? GAP_ABOARD : GAP) * (0.85 + Math.random() * 0.4);
  g.dialogue.play(lines);
  return true;
}
export function react(ev) {
  const now = g.engine.time;
  if (now < reactAt || !g.dialogue?.idle || g.stamina?.out) return false;
  const e = pick(REACT[ev] || []) || (now > reactAt + 60 ? REACT[ev]?.[0] : null);
  if (!e) return false;
  reactAt = now + 18;
  nextAt = Math.max(nextAt, now + 16);
  g.dialogue.play(e);
  return true;
}

// ---------------------------------------------------------------- what happens around him
const later = []; // { key, at, until }: things to remark on once it is quiet
const soon = (key, delay = 3, keep = 25) => {
  if (!g.engine || later.some((l) => l.key === key)) return;
  later.push({ key, at: g.engine.time + delay, until: g.engine.time + delay + keep });
};
const NOISES = [['branch_crack', 0.5, 1], ['gear_shift', 0.5, 0.45], ['bush_scrape', 0.5, 0.9]]; // (never a knock: that is a rule)
let noiseAt = 150, wasRain = false, wasFog = false, T = 0;

function tick(dt) {
  if (!(dt > 0) || !g.fsm?.is('shift') || !g.save || !g.actions?.inTaxi || !g.taxi?.controlsEnabled) return;
  T += dt;
  if (T < 0.5) return;
  const step = T, now = g.engine.time;
  T = 0;
  // 1. what has just happened
  for (let i = later.length - 1; i >= 0; i--) {
    const l = later[i];
    if (now > l.until || (now >= l.at && say(l.key))) later.splice(i, 1);
  }
  if (now < nextAt || !calm()) return;
  const t = g.taxi, r = g.ride, aboard = !!r?.passenger?.aboard, kmh = Math.abs(t.speedKmh);
  // 2. the place he drives through (once a night each, only alone: with somebody in the car it is theirs to remark on)
  if (!aboard && kmh > 12) {
    const L = g.world.landmarks, f = g.save.flags;
    for (const k in PLACE) {
      const lm = L[k];
      if (!lm?.pos || f['night.passed.' + k] || lm.pos.distanceTo(t.root.position) > PLACE_M) continue;
      f['night.passed.' + k] = true;
      if (say(k, { pool: PLACE[k] })) return;
    }
  }
  // 3. weather
  const rain = (GLOBAL_UNIFORMS?.uRain?.value || 0) > 0.3, fog = (g.sky?.fogBoost ?? 1) > 1.9;
  if (rain && !wasRain) soon('rain', 4);
  if (fog && !wasFog && !aboard) soon('fog', 3);
  wasRain = rain;
  wasFog = fog;
  // 4. the long quiet: his eyes, a noise, his father, the money, the road; one kind after the other
  fillAt -= step * (aboard ? 0.45 + (g.rules?.threat || 0) * 0.8 : kmh > 8 ? 1 : 0.4);
  if (fillAt > 0 || g.dialogue.quietFor < 16) return;
  fillAt = 55 + Math.random() * 35;
  if (aboard) {
    if ((g.rules?.threat || 0) > 0.25) say('whisperAboard');
    return;
  }
  if ((g.stamina?.stage || 0) >= 1 && fillN % 2 === 0 && say('tired')) return void fillN++;
  if (now > noiseAt && now > (g.calmUntil || 0) && fillN % 3 === 2) {
    noiseAt = now + 220;
    const [id, volume, rate] = NOISES[(fillN + night()) % NOISES.length];
    g.audio?.play?.(id, { object: t.anchors.trunk || t.root, volume, rate });
    fillN++;
    return soon('noise', 1.4, 8);
  }
  const clean = g.economy?.purse?.clean ?? 100;
  const order = ['father', 'alone', clean < 60 ? 'poor' : clean > 420 ? 'rich' : 'alone', 'father', 'alone'];
  for (let i = 0; i < order.length; i++) if (say(order[(fillN + i) % order.length])) break;
  fillN++;
}

let installed = false;
bus.on('game:state', ({ state } = {}) => {
  later.length = 0;
  if (state === 'garage') fillAt = 45;
  if (installed || !g.engine) return;
  installed = true;
  g.engine.onUpdate(tick, 39);
  bus.on('encounter:end', () => soon('scared', 5, 30));
  bus.on('death:averted', () => soon('scared', 4, 25));
  bus.on('game:hour', ({ hour } = {}) => MOOD['hour' + hour] && soon('hour' + hour, 6, 90));
  bus.on('ride:dropped', ({ human } = {}) => soon(human ? 'sentHuman' : 'sentGhost', 2, 30));
  bus.on('road:folded', () => soon('fold', 3, 20));
  bus.on('taxi:collision', (e) => (e?.speed || 0) > 5 && soon('dented', 14, 40));
  bus.on('congee:rested', () => soon('full', 6, 60));
});
