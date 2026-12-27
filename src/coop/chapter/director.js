// The night of กะคู่ as the driver's game runs it: rides, talk, scares, the last fork. Nothing here runs at the friend's.
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { wait, until } from '../../game/util.js';
import { taxiRoad, foldBack, forkSide, mainS, driveToStop } from '../../game/ride/fx.js';
import { dropOff } from '../../game/fork/Fork.js';
import { RIDE } from './index.js';

const _v = new THREE.Vector3(), _m = new THREE.Vector3();

export async function runChapter(host) {
  const t = g.taxi, dead = () => !host.active;
  const stopped = new Promise((r) => (host.offs.push(r))); // (leaving ends every wait below)
  const step = async (p) => {
    await Promise.race([p, stopped]);
    if (dead()) throw new Error('left');
  };
  await step(until(() => host.ready));
  g.cine.fade(0, 2);
  g.ui.chapter({ time: '21:00', th: 'กะคู่' });
  host.tell('wait');
  await step(wait(3.5));
  host.later('start');

  // ---- pickup: hail, pull in, a word at the window, get in
  const lm = host.pax.landmark, stopS = mainS(lm.stopPos);
  let hailed = false;
  for (;;) {
    await step(wait(0));
    const r = taxiRoad();
    if (r?.id !== 'main') continue;
    const ahead = stopS - r.s, d = t.root.position.distanceTo(lm.stopPos);
    if (!hailed && ahead < 85 && ahead > -20) {
      hailed = true;
      host.tell('hail');
      host.later('hail');
    }
    if (!t.assist && d < 25 && ahead > 1 && t.speedKmh < 50) t.assist = { target: lm.stopPos.clone() };
    else if (t.assist && (d > 40 || ahead < -3)) t.assist = null;
    if (t.speedKmh < 8 && (d < 10 || t.root.position.distanceTo(host.pax.root.position) < 13)) break;
    if (ahead < -60) await step(host._foldBack(150 - ahead)); // drove past her: the road brings them back
  }
  t.assist = null;
  t.setControlsEnabled(false);
  const brake = g.engine.onUpdate(() => Object.assign(t.physicsSim.input, { brake: 1, throttle: 0 }), 11);
  try {
    await step(Promise.race([host.tell('curb'), wait(6)]));
    await step(Promise.race([host.say('ask'), wait(16)]));
    await step(host.tell('board'));
  } finally {
    brake();
    if (host.active) t.setControlsEnabled(true);
  }
  host.tell('aboard');

  // ---- the ride: what she knows, spread over the road to the fork
  const forkS = g.world.fork.decisionS;
  const part = (at, ...blocks) => blocks.map((b, i) => ({ at: stopS + (forkS - stopS) * at + i, b }));
  const beats = [...part(0.02, 'greet'), ...part(0.24, 'two'), ...part(0.42, 'last'), ...part(0.6, 'morning')];
  for (const b of beats) {
    await step(until(() => taxiRoad()?.id === 'main' && taxiRoad().s > b.at));
    await step(host.later(b.b));
  }
  let side = null, near = false;
  while (side !== RIDE.fork) {
    await step(until(() => forkSide() || (!near && taxiRoad()?.s > forkS - 190)));
    if (!near) {
      near = true;
      host.tell('near');
      host.later('near');
    }
    side = forkSide();
    if (side && side !== RIDE.fork) {
      await step(Promise.race([host.say('wrong'), wait(9)]));
      await step(host._foldBack(0, forkS - 170));
      side = null;
    }
  }

  // ---- there
  const drop = dropOff(RIDE.fork);
  host.say('right');
  await step(driveToStop(drop.id, drop.s, () => host.active));
  await step(Promise.race([host.say('arrive'), wait(24)]));
  await step(host.tell('alight'));
  await step(wait(6.5));
  t.setControlsEnabled(true);
  host.tell('gone');
  await step(host.say('after'));
  await step(wait(1.5));
  host.tell('end');
}

/** The two halves of the paper: a driver who turns round, a friend who stares into the mirror (once each). */
export function watchPapers(host, dt) {
  if (!['aboard', 'near'].includes(host.scene) || g.dialogue.busy) return;
  const W = (host._w ||= { turned: 0, mirror: 0, done: {} });
  const { yaw, pitch } = host.puppet.at;
  const m = g.taxi.anchorLocal('rearviewMirror', _m).sub(g.taxi.anchorLocal('driverEye', _v).setX(-0.37)).normalize();
  const look = _v.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  W.turned = Math.abs(g.cameraRig.yaw) > 1.95 ? W.turned + dt : 0;
  W.mirror = look.dot(m) > 0.985 ? W.mirror + dt : 0;
  for (const [k, secs] of [['turned', 0.6], ['mirror', 1.4]]) {
    if (W.done[k] || W[k] < secs) continue;
    W.done[k] = true;
    return void host.later(k);
  }
}
