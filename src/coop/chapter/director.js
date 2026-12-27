// The night of กะคู่ as the driver's game runs it: five customers, the garage between them, the last fork, the ending.
// Nothing here runs at the friend's. What the two may be (alive or dead) is rolled here and never written on a screen.
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { wait, until } from '../../game/util.js';
import { taxiRoad, forkSide, mainS, driveToStop, placeTaxi } from '../../game/ride/fx.js';
import { dropOff } from '../../game/fork/Fork.js';
import { BLOCKS, RIDES } from './index.js';
import { ACTS } from './scares.js';
import { ENDINGS, closing } from './endings.js';
import { garageS } from './garage.js';

const _v = new THREE.Vector3(), _m = new THREE.Vector3();
const onMain = () => (taxiRoad()?.id === 'main' ? taxiRoad().s : -1);
const LASTS = ['fate', 'night', 'prep', 'kong', 'tea', 'lamp', 'lamps', 'cold', 'radio', 'dad', 'hum', 'set', 'shot', 'cut']; // what stays as it is until the next one

export async function runChapter(host) {
  const stopped = new Promise((r) => host.offs.push(r)); // (leaving ends every wait below)
  const step = async (p) => {
    const r = await Promise.race([p, stopped]);
    if (!host.active) throw new Error('left');
    return r;
  };
  const N = (host.night = { host, step, say: (b) => host.later(b), first: Math.random() < 0.5 ? 'driver' : 'friend', named: false, told: false, busy: false });

  // a friend who comes back finds everything as it is now
  const ev = host.ev.bind(host), now = new Map();
  host.ev = (name, v = 0, to = 'both') => {
    if (LASTS.includes(name) && to !== 'driver') now.set(name, v);
    return ev(name, v, to);
  };
  host.onBack = () => {
    for (const k of LASTS) if (now.has(k)) ev(k, now.get(k), 'friend');
  };

  await step(until(() => host.ready));
  const dead = (N.dead = host.roll || { driver: Math.random() < 0.5, friend: Math.random() < 0.5 });
  if (host.first) N.first = host.first;
  host.ev('fate', +dead.friend, 'driver');
  host.ev('fate', +dead.driver, 'friend');
  host.ev('night', 0);
  g.cine.fade(0, 2);
  g.ui.chapter({ time: '21:00', th: 'กะคู่' });
  host.tell('wait');
  await step(wait(3.5));
  N.say('start');

  for (let i = host.from || 0; i < 5; i++) {
    const R = i < 4 ? i : N.first === 'driver' ? 4 : 5;
    if (host.rideIndex !== R) await step(host.nextRide(R)); // (only when the garage was driven past)
    await ride(N, RIDES[R]);
    if (i < 4) await between(N, i, i < 3 ? i + 1 : N.first === 'driver' ? 4 : 5);
  }
  const v = await lastFork(N);
  await ENDINGS[v](N);
  await closing(N, v);
  host.tell('end');
}

// ---------------------------------------------------------------------------------------------- one customer
async function ride(N, R) {
  const { host, step, say } = N, t = g.taxi, n = R.n;
  const lm = host.pax.landmark, stopS = mainS(lm.stopPos);
  if (n > 1) {
    host.tell('wait');
    if (BLOCKS['road' + n]) say('road' + n);
  }
  // ---- hail, pull in, a word at the window, get in
  let hailed = false;
  for (;;) {
    await step(wait(0));
    const s = onMain();
    if (s < 0) continue;
    const ahead = stopS - s, d = t.root.position.distanceTo(lm.stopPos);
    if (!hailed && ahead < 85 && ahead > -20) {
      hailed = true;
      if (n === 4) host.ev('prints', 1);
      if (n < 5) host.tell('hail');
      host.say('hail' + n);
    }
    if (!t.assist && d < 25 && ahead > 1 && t.speedKmh < 50) t.assist = { target: lm.stopPos.clone() };
    else if (t.assist && (d > 40 || ahead < -3)) t.assist = null;
    if (t.speedKmh < 8 && (d < 10 || t.root.position.distanceTo(host.pax.root.position) < 13)) break;
    if (ahead < -60) { // drove past: the road brings them back
      say('passed');
      await step(host._foldBack(150 - ahead));
      say('fold');
      hailed = false;
    }
  }
  t.assist = null;
  await standStill(N, async () => {
    await step(Promise.race([host.tell('curb'), wait(6)]));
    await step(Promise.race([host.say('ask' + n), wait(24)]));
    await step(Promise.race([host.tell('board'), wait(30)]));
    await step(wait(0.7)); // (at the friend's everything is a little later)
  });
  host.tell('aboard');
  t.state.vacantLamp = false;
  if (n === 5) say('shirt5_' + N.first[0]);

  // ---- what he has to tell and what happens on the way, spread over the road to the fork
  const forkS = g.world.fork.decisionS, end = forkS - 230;
  const T = { done: false, scare: false, stop: false };
  const talk = (async () => {
    for (const [k, b] of R.beats) {
      await step(until(() => T.stop || onMain() > stopS + 15 + (end - stopS) * k));
      if (T.stop) return;
      T.scare = N.busy = !!ACTS[b];
      if (ACTS[b]) await ACTS[b](N);
      else if (b === 'hello' + n) await hello(N, R);
      else await step(say(b));
      T.scare = N.busy = false;
    }
    T.done = true;
  })();
  talk.catch(() => {});

  // ---- the fork (it comes no sooner than the story allows)
  let side = null, near = false;
  for (;;) {
    await step(wait(0));
    const s = onMain();
    if (!T.done && s > (T.scare ? forkS - 55 : end)) {
      if (!T.scare) say('longer');
      await step(host._foldBack(0, Math.max(stopS + 40, end - 620)));
      continue;
    }
    if (!T.done) continue;
    if (R.fork === null) {
      await talk;
      t.state.vacantLamp = true;
      return; // he is not there any more
    }
    if (!near && s > forkS - 190) {
      near = true;
      host.tell('near');
      say('near' + n);
    }
    side = forkSide();
    if (!side) continue;
    if (side === R.fork) break;
    await step(Promise.race([host.say('wrong' + n), wait(9)]));
    await step(host._foldBack(0, forkS - 170));
  }

  // ---- there
  const drop = dropOff(R.fork);
  if (n === 4) host.ev('dad', 1);
  host.say('right' + n);
  await step(driveToStop(drop.id, drop.s, () => host.active));
  if (n === 4) host.ev('wave', 1);
  await step(Promise.race([host.say('arrive' + n), wait(26)]));
  if (n === 3 && N.named) await step(Promise.race([host.say('arrive3n'), wait(9)]));
  await step(Promise.race([host.tell('alight'), wait(8)]));
  if (n === 4) {
    await step(wait(4.6));
    host.ev('wave', 2);
    await step(wait(4.2));
  } else await step(wait(R.identity === 'human' ? 6.5 : 7.5));
  if (R.identity !== 'human') {
    host.ev('vanish');
    await step(wait(1.6));
  }
  t.setControlsEnabled(true);
  host.tell('gone');
  t.state.vacantLamp = true;
  await step(say('after' + n));
}

/** Greetings, each into one ear only. Everybody is greeted himself; whether the other one is, is for the two to compare. */
async function hello({ host, step, dead }, R) {
  const n = R.n, living = R.identity === 'human';
  await step(until(() => !g.dialogue.busy, 40));
  const one = async (who, other) => {
    const k = who[0], about = living ? (dead[other] ? 'one' : 'two') : dead[other] ? 'too' : '';
    for (const b of [`hi${n}_${k}`, `${about}${n}_${k}`]) if (BLOCKS[b]) await host.whisper(who, b);
  };
  await step(Promise.all([one('driver', 'friend'), one('friend', 'driver')]));
  await step(wait(0.8));
}

async function standStill({ host }, fn) {
  const t = g.taxi;
  t.setControlsEnabled(false);
  const off = g.engine.onUpdate(() => Object.assign(t.physicsSim.input, { brake: 1, throttle: 0 }), 11);
  try {
    return await fn();
  } finally {
    off();
    if (host.active) t.setControlsEnabled(true);
  }
}

// ---------------------------------------------------------------------------------------------- the garage in between
const STOPS = [
  { kong: 1, tea: true, n: 1 }, // the first cup
  { dark: true, n: 2 }, // nobody there: the sheet is already on their knees
  { kong: 4, tea: true, n: 3 }, // the second cup
  { kong: 4, n: 4 }, // the last sheet, no tea
];
async function between(N, i, next) {
  const { host, step, say } = N, t = g.taxi, S = STOPS[i], at = garageS();
  host.ev('night', i + 1);
  host.ev('kong', S.kong || 0);
  if (S.dark) host.ev('lamp', 0);
  // the side road runs out into the mist, and the mist lets go of them where the night began
  for (let r = null; r?.id !== 'main'; r = taxiRoad()) {
    await step(wait(0));
    if (r && r.id !== 'spur' && r.s > Math.min(dropOff(RIDES[i].fork).s + 55, g.world.road.length(r.id) - 25)) {
      behindFog(host, next);
      await step(host._foldBack(0, 14));
      break;
    }
  }
  if (S.dark) {
    await step(until(() => onMain() > at - 70));
    await step(host.nextRide(next));
    await step(say('empty2'));
    host.ev('prep', next);
    host.ev('lamp', 1);
    return;
  }
  await step(until(() => onMain() > at - 120));
  say('see' + S.n);
  const spot = _v.copy(g.world.road.sample('main', at).pos).addScaledVector(g.world.road.sample('main', at).right, -1.75).clone();
  let in_ = false;
  await step(until(() => {
    const ahead = at - onMain();
    if (!t.assist && ahead < 25 && ahead > 1 && t.speedKmh < 50) t.assist = { target: spot.clone() };
    else if (t.assist && ahead < -3) t.assist = null;
    in_ = t.speedKmh < 6 && Math.abs(ahead) < 10;
    return in_ || ahead < -26;
  }));
  t.assist = null;
  if (!in_) {
    host.nextRide(next).then(() => host.active && host.ev('prep', next));
    await step(say('miss' + S.n));
    away(host);
    return;
  }
  N.busy = true;
  await standStill(N, async () => {
    t.setControl('window', { window: 'fl', amount: 0.8 }, { reach: false });
    await step(Promise.race([host.ev('kong', 2), wait(7)]));
    if (S.tea) {
      host.ev('tea', 1);
      await step(wait(2.4));
      host.tire?.(-0.3);
    }
    await step(Promise.race([host.say('stop' + S.n), wait(45)]));
    await step(Promise.race([host.nextRide(next), wait(9)]));
    if (BLOCKS[`kong${S.n}_d`]) await step(Promise.all([host.whisper('driver', `kong${S.n}_d`), host.whisper('friend', `kong${S.n}_f`)]));
    host.ev('prep', next);
    if (S.tea) {
      await step(host.ev('tea', 0));
      await step(wait(0.4));
    }
    host.ev('kong', 3);
    t.setControl('window', { window: 'fl', amount: 0 }, { reach: false });
  });
  N.busy = false;
  if (BLOCKS['bye' + S.n]) await step(Promise.race([host.say('bye' + S.n), wait(8)]));
  away(host);
}
/** Build what comes next while the road is folding and nobody can see a frame go missing. */
const behindFog = (host, i) => host.after(0.8, () => host.ev('prep', i));
/** He stays at the roadside until they are out of sight. */
function away(host) {
  const h = g.ahKong;
  until(() => !host.active || g.taxi.root.position.distanceTo(h.root.position) > 90).then(() => host.active && host.ev('kong', 0));
}

// ---------------------------------------------------------------------------------------------- the last fork
/** Which ending: endings.js. The fork itself: left for the dead, right for the living, each for the other one. */
export function endingOf(dead, picks) {
  if (!picks.driver || !picks.friend) return 5;
  if ((picks.driver === 'left') !== dead.friend || (picks.friend === 'left') !== dead.driver) return 2;
  return dead.driver && dead.friend ? 1 : dead.friend ? 3 : dead.driver ? 4 : 0;
}
async function lastFork(N) {
  const { host, step, say } = N, t = g.taxi, forkS = g.world.fork.decisionS;
  // the fork is not where it was
  await step(until(() => onMain() > forkS - 170 || onMain() < 0, 20));
  behindFog(host, 6);
  await step(host._foldBack(0, forkS - 1250));
  if (g.stamina) g.stamina.value = Math.max(g.stamina.value, 0.75); // wide awake now: nothing comes between them on this stretch
  host.nextRide(6);
  host.ev('night', 5);
  let said = false;
  step(say('road6')).then(() => (said = true)).catch(() => {});
  for (;;) {
    await step(wait(0));
    const s = onMain();
    if (s < 0 || s < forkS - 150) continue;
    if (said) break;
    await step(host._foldBack(0, forkS - 700));
  }
  host.tell('near');
  N.busy = true;
  await step(driveToStop('main', forkS - 13, () => host.active, { takeover: 90 }));
  t.setControlsEnabled(false); // from here on nobody drives but the ending
  t.state.handbrake = true;
  await step(host.say('fork6'));
  const picks = (N.picks = await step(host.pick('fork')));
  if (picks.driver && picks.friend) await step(host.say('chosen6'));
  return endingOf(N.dead, picks);
}

// ---------------------------------------------------------------------------------------------- every frame, on the driver's side
/** Ride 1's halves of the paper (a driver who turns round, a friend who stares into the mirror), and a driver who goes nowhere. */
export function watchPapers(host, dt) {
  const t = g.taxi, W = (host._w ||= { turned: 0, mirror: 0, still: 0, wrong: 0, stood: 0, done: {} });
  if (host.night && !host.night.busy && t.controlsEnabled && !t.autopilotSpec && !t.assist && !g.engine.paused) wayward(host, W, dt);
  if (host.rideIndex !== 0 || !['aboard', 'near'].includes(host.scene) || g.dialogue.busy) return;
  const { yaw, pitch } = host.puppet.at;
  const m = t.anchorLocal('rearviewMirror', _m).sub(t.anchorLocal('driverEye', _v).setX(-0.37)).normalize();
  const look = _v.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  W.turned = Math.abs(g.cameraRig.yaw) > 1.95 ? W.turned + dt : 0;
  W.mirror = look.dot(m) > 0.985 ? W.mirror + dt : 0;
  for (const [k, secs] of [['turned', 0.6], ['mirror', 1.4]]) {
    if (W.done[k] || W[k] < secs) continue;
    W.done[k] = true;
    return void host.later(k);
  }
}
/** Standing about, or driving the wrong way: the friend says a word, the road sets them right. */
function wayward(host, W, dt) {
  const t = g.taxi, r = taxiRoad(), road = g.world.road;
  if (!r) return;
  W.still = t.speedKmh < 3 && !g.dialogue.busy ? W.still + dt : 0;
  if (W.still > 24 && W.stood < 3) {
    W.still = 0;
    host.later('still' + ++W.stood);
  }
  const back = t.speedKmh > 8 && t.forward.dot(road.sample(r.id, r.s).tangent) * Math.sign(t.physicsSim.v || 1) < -0.5;
  W.wrong = back || r.id === 'spur' ? W.wrong + dt : 0;
  if (W.wrong < 6) return;
  W.wrong = -8;
  const id = r.id === 'spur' ? 'main' : r.id, s = r.id === 'spur' ? mainS(t.root.position) : r.s;
  host.link.send({ t: 'fold' });
  host.fold(() => placeTaxi(id, s, 25)).then(() => host.active && host.later('fold'));
}
