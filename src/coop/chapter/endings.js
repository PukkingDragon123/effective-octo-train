// How the night ends. Both sides stage the same place and cut to the same shots at the same moment; the driver's game
// calls the cuts and the lines (ENDINGS), so the two screens show one film.
//   0 dawn    both alive, both chose right: morning at the garage, two full cups
//   1 gate    both dead, both chose right: they get out together at the mist gate
//   2 again   somebody chose wrong: the garage, a new sheet
//   3 friend  the friend is dead and gets out; the driver goes on with an empty seat and one coffee
//   4 driver  the driver is dead and gets out; the friend goes on at the wheel
//   5 on      a choice was left empty: the road simply goes on into the mist
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { wait } from '../../game/util.js';
import { easeInOut, lerp } from '../../core/math.js';
import { CineCam, holdSky, releaseSky, music, taxiPoint, ground, garageTaxiPose, parkTaxi, showPlayerHead } from '../../game/opening/common.js';
import { ahKongSit } from '../../game/opening/garageSet.js';
import { placeTaxi } from '../../game/ride/fx.js';
import { dropOff } from '../../game/fork/Fork.js';
import { steam } from '../../props/congee/index.js';
import { makePuppet } from '../cab.js';
import { CAST } from './index.js';
import { garageS, prepareTea } from './garage.js';
import { mateOf } from './clues.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const sfx = (id, o) => g.audio?.play?.(id, o);

// ---------------------------------------------------------------------------------------------- staging, the same on both sides
const seated = (s, on) => {
  if (g.player?.root) g.player.root.visible = on;
  const p = mateOf(s);
  if (p) p.root.visible = on;
};
/** The words come from whoever is seen: the one standing outside, or the one in the seat. */
function voices(s) {
  for (const [who, key, own] of [['player', 'ton', !s.guest], ['nat', 'nat', s.guest]]) {
    const out = s.made?.[key], h = out?.root.visible ? out : key === 'nat' && s.drives ? s.drives.humanoid : own ? g.player?.humanoid : mateOf(s)?.humanoid;
    if (h) g.dialogue.setSpeaker(who, { humanoid: h, object: h.root });
  }
}
function stand(h, x, z, turn = 0) {
  const p = taxiPoint(x, 0, z, new THREE.Vector3());
  p.y = ground(p.x, p.z);
  h.root.position.copy(p);
  h.root.rotation.set(0, g.taxi.root.rotation.y + turn, 0);
  h.setMode('stand', { instant: true });
  h.setGhost?.({ still: 0 }, 100);
  h.root.visible = true;
}
/** Two full cups on the bonnet, steaming. */
function cupsOnBonnet(s) {
  const t = g.taxi, cups = Object.values(prepareTea(s)), ray = new THREE.Raycaster();
  t.root.updateMatrixWorld(true);
  s.steam ||= [];
  cups.forEach((c, i) => {
    const x = i ? 0.09 : -0.1, z = i ? -1.55 : -1.49;
    ray.set(t.bodyInner.localToWorld(_a.set(x, 1.6, z)), _b.set(0, -1, 0));
    const hit = ray.intersectObject(t.ext.shell, true).find((h) => h.object.visible);
    c.object.position.set(x, hit ? t.bodyInner.worldToLocal(hit.point.clone()).y + 0.001 : 0.92, z);
    c.object.visible = true;
    c.level = 0.9;
    c.update(0.01);
    s.steam.push(steam(c.object.getWorldPosition(new THREE.Vector3()).add(_a.set(0, 0.07, 0)), { radius: 0.02, h: 0.3, puff: 0.06, intensity: 0.4 }));
  });
}
/** One bag of coffee, still tied, on the dash in front of the empty seat. */
function coffeeLeft(s, x) {
  const c = s.made?.coffee?.root;
  if (!c) return;
  c.position.set(x, 0.932, -0.62);
  c.rotation.set(-1.42, x > 0 ? 0.5 : -0.4, 0, 'YXZ');
  c.visible = true;
}
function sunAlong(s, id, at) {
  const t = g.world.road.sample(id, at).tangent;
  if (s._sun === undefined) {
    s._sun = g.sky.sunAzimuth;
    s.offs.push(() => (g.sky.sunAzimuth = s._sun));
  }
  g.sky.sunAzimuth = (Math.atan2(t.x, -t.z) * 180) / Math.PI;
}
function daybreak(s, id, at, hour, fog, mist) {
  sunAlong(s, id, at);
  holdSky(hour, { rain: 0, fog, wind: 0.1 }, 0);
  g.sky.setGroundMist?.(mist, 0.1);
  g.sky.setFogBoost?.(0.6, 0.1);
  s.weather = { rain: 0, fog, wind: 0.1 };
}
const birds = (s) => {
  const h = g.audio?.loop?.('birds_dawn', { volume: 0.7 });
  s.offs.push(() => h?.stop?.(1.5));
};

const SET = {
  // morning at the garage
  0(s) {
    const { ton, nat } = s.made || {};
    seated(s, false);
    daybreak(s, 'main', garageS(), 29.34, 0.2, 0.7);
    birds(s);
    music('dawn', 4);
    ahKongSit();
    if (ton) stand(ton, 0.42, -2.72);
    if (nat) stand(nat, -0.38, -2.66);
    for (const h of [ton, nat]) h?.setExpression?.({ smile: 0.25 });
    cupsOnBonnet(s);
  },
  // before the mist gate, still in their seats
  1(s) {
    s.weather = { rain: 0, fog: 0.6, wind: 0.05 };
    g.sky.setWeather(s.weather, 0);
    g.sky.setGroundMist?.(2, 0.1);
    g.sky.setFogBoost?.(2.2, 0.1);
    music('surreal', 5);
  },
  3(s) {
    SET[1](s);
  },
  4(s) {
    SET[1](s);
  },
  // the garage at night again, he stands there as if they had never left
  2() {
    music('dread', 5);
  },
  5(s) {
    s.weather = { rain: 0, fog: 0.85, wind: 0.05 };
    g.sky.setWeather(s.weather, 3);
    g.sky.setGroundMist?.(2.2, 3);
    g.sky.setFogBoost?.(3.2, 9);
    music('nostalgic', 6);
  },
  // they stand outside before the car, the doors behind them open, two cups on the bonnet
  11(s) {
    const { ton, nat } = s.made || {};
    seated(s, false);
    if (ton) stand(ton, 0.55, -3.1);
    if (nat) stand(nat, -0.5, -3.0);
    cupsOnBonnet(s);
  },
  // only the friend has got out
  13(s) {
    const n = s.made?.nat, own = s.guest ? g.player : mateOf(s);
    if (own?.root) own.root.visible = false;
    if (n) stand(n, -1.35, -0.75, 0.25);
    coffeeLeft(s, -0.32);
  },
  // only the driver has got out; the friend has slid over
  14(s) {
    const n = s.made?.ton;
    seated(s, false);
    s.drives = makePuppet({ ...CAST.nat.appearance, id: 'natDrives' }, true);
    s.offs.push(() => s.drives.remove());
    s.drives.aim([0, 0, 0]);
    if (n) stand(n, 1.35, -0.75, -0.25);
    coffeeLeft(s, 0.1);
  },
  // the road in the morning, one of them at the wheel
  23(s) {
    for (const h of [s.made?.ton, s.made?.nat]) if (h) h.root.visible = false;
    daybreak(s, 'human', 60, 29.2, 0.3, 0.9);
    birds(s);
    music('ending', 4);
  },
};
/** One of the two walks off along the road, into the mist. */
function leave(s, who, x) {
  const h = s.made?.[who], d = dropOff('left'), road = g.world.road;
  if (!h) return;
  const at = road.sample(d.id, Math.min(road.length(d.id) - 3, d.s + 24));
  h.walkTo(at.pos.clone().addScaledVector(at.right, x), { speed: 1.05 })?.catch?.(() => {});
}

// ---- the shots: [seconds, fn(t, k, cam)]
const at = (cam, x, y, z) => taxiPoint(x, y, z, cam.pos);
const to = (cam, x, y, z) => taxiPoint(x, y, z, cam.look);
const heads = (s, out = _b) => out.copy(s.made.ton.headPosition).add(s.made.nat.headPosition).multiplyScalar(0.5);
const SHOT = {
  // 0: from across the road: the taxi, the garage, the two in front of it
  0: (s) => [9, (t, k, cam) => { at(cam, 4.4 - k * 0.8, 1.55, -7.4 + k * 0.5); to(cam, -0.9, 1.15, -0.8); cam.shot.fov = 44; }],
  // 1: their faces, the morning on them
  1: (s) => [30, (t, k, cam) => { at(cam, 0.15 - k * 0.35, 1.5, -4.95 + k * 0.45); cam.look.copy(heads(s)).add(_a.set(0, -0.12, 0)); cam.shot.fov = 34; }],
  // 2: from the side, past one to the other
  2: (s) => [30, (t, k, cam) => { at(cam, 2.15, 1.62, -3.5 - k * 0.25); cam.look.copy(s.made.nat.headPosition).lerp(s.made.ton.headPosition, 0.55).add(_a.set(0, -0.08, 0)); cam.shot.fov = 30; }],
  // 3: the two cups
  3: () => [12, (t, k, cam) => { at(cam, 0.34 - k * 0.1, 1.24, -2.3); to(cam, 0, 0.98, -1.5); cam.shot.fov = 30; }],
  // 10: through the windscreen, both in their seats
  10: () => [40, (t, k, cam) => { at(cam, -0.05 + k * 0.1, 1.28, -2.75 + k * 0.35); to(cam, 0, 1.08, 0.3); cam.shot.fov = 32; }],
  // 11: from the cowl: two backs in the headlights, the gate over the road
  11: () => [20, (t, k, cam) => { at(cam, 0.5 - k * 0.1, 1.42, -0.9); to(cam, -0.05, 1.85, -10); cam.shot.fov = 50; }],
  // 12: from behind the open car
  12: () => [20, (t, k, cam) => { at(cam, 1.0, 1.95 + k * 0.3, 5.6 + k * 0.8); to(cam, -0.1, 1.55, -9); cam.shot.fov = 48; }],
  // 13 / 14: beside the open door, he on the road, the other one still inside
  13: (s) => [20, (t, k, cam) => { at(cam, -2.85, 1.5, 0.55 - k * 0.2); cam.look.copy(s.made.nat.headPosition).lerp(taxiPoint(0.3, 1.1, 0, _a), 0.35); cam.shot.fov = 38; }],
  14: (s) => [20, (t, k, cam) => { at(cam, 2.85, 1.5, 0.55 - k * 0.2); cam.look.copy(s.made.ton.headPosition).lerp(taxiPoint(-0.3, 1.1, 0, _a), 0.35); cam.shot.fov = 38; }],
  // 20: past the bonnet: the two behind the glass, the old man at the window; 21: from across the road, the lamp over the garage
  20: () => [40, (t, k, cam) => { at(cam, 0.95 - k * 0.25, 1.42, -2.75); to(cam, -0.62, 1.2, 0); cam.shot.fov = 40; }],
  21: () => [40, (t, k, cam) => { at(cam, 5.4 - k * 0.6, 1.5, -8.6 + k * 0.6); to(cam, -1.6, 1.35, -0.4); cam.shot.fov = 40; }],
  // 23: from the back seat: a pair of shoulders, an empty seat, one coffee on the dash
  23: () => [30, (t, k, cam) => { at(cam, -0.05, 1.17, 1.02 - k * 0.12); to(cam, 0.02, 1.02, -3); cam.shot.fov = 56; }],
  // 24: it drives on
  24: (s) => [20, (t, k, cam) => { cam.pos.copy(s._cam); taxiPoint(0, 0.9, 0, _a); if (t < 0.03) cam.look.copy(_a); else cam.look.lerp(_a, 0.08); cam.shot.fov = 36; }],
  // 50: between their shoulders into the white; 51: the tail lights going
  50: () => [40, (t, k, cam) => { at(cam, 0, 1.19, 1.0); to(cam, 0, 1.03, -4); cam.shot.fov = 58; }],
  51: (s) => [60, (t, k, cam) => { cam.pos.copy(s._cam); taxiPoint(0, 0.8, 0, _a); if (t < 0.03) cam.look.copy(_a); else cam.look.lerp(_a, 0.05); cam.shot.fov = lerp(40, 34, easeInOut(k)); }],
};

export const ENDING_EVENTS = {
  /** Under black: put everything of ending v in its place. */
  set(s, v) {
    return (s._placed = ENDING_EVENTS._set(s, v));
  },
  async _set(s, v) {
    if (s.guest && (v < 10 || v === 23)) await wait(0.6); // (his car has to arrive first)
    if (!s.active) return;
    if (!s.cam) {
      s.staged = true;
      s.cam = new CineCam();
      s.offs.push(() => {
        s.cam.stop();
        g.cameraRig.release(0.01);
        showPlayerHead(false);
        for (const e of s.steam || []) e.dispose?.();
        releaseSky();
        if (g.player?.root) g.player.root.visible = true;
        g.postfx.params.letterbox = 0;
      });
    }
    SET[v]?.(s);
    voices(s);
  },
  /** Cut to shot v. */
  async shot(s, v) {
    await s._placed; // (never before the place is ready)
    if (!s.cam || !SHOT[v] || (v < 3 || v === 13 || v === 14) && !(s.made?.ton && s.made?.nat)) return;
    showPlayerHead(true);
    g.postfx.params.letterbox = 1;
    // a fixed place beside the road ahead, for the shots that let the car go
    if (v === 24) taxiPoint(-3.3, 0, -16, (s._cam = new THREE.Vector3())).setY(ground(s._cam.x, s._cam.z) + 1.3);
    if (v === 51) taxiPoint(0.4, 0, 6.5, (s._cam = new THREE.Vector3())).setY(ground(s._cam.x, s._cam.z) + 1.5);
    const [secs, fn] = SHOT[v](s);
    s.cam.play((t, k, dt, cam) => fn(t, easeInOut(k), cam), secs, { shake: 0.0015 });
  },
  /** v 1: both walk into the mist; 2: the friend; 3: the driver; 0: nobody is there any more. */
  async walk(s, v) {
    await s._placed;
    if (!v) {
      for (const h of [s.made?.ton, s.made?.nat]) if (h) h.root.visible = false;
      return;
    }
    if (v !== 3) leave(s, 'nat', -0.75);
    if (v !== 2) leave(s, 'ton', 0.45);
  },
  /** The picture: 0 back in, 1 to black, 2 to the colour of the mist, 3 slowly to black. */
  async cut(s, v) {
    if (!v) await s._placed;
    if (v === 2) return g.cine.fade(1, 1.4, g.sky?.fogColor || new THREE.Color(0x2a3030));
    return g.cine.fade(v ? 1 : 0, v === 3 ? 4 : v ? 0.9 : 1.6);
  },
  /** The calm card at the end. */
  card(s, v) {
    const [time, th] = CARDS[v] || CARDS[0];
    g.ui.chapter({ time, th, duration: 7.5 });
  },
};
const CARDS = [['05:58', 'เช้าแล้ว'], ['04:44', 'ลงพร้อมกัน'], ['21:00', 'คืนพรุ่งนี้ มาใหม่นะ'], ['05:41', 'ที่นั่งว่าง'], ['05:41', 'ที่นั่งว่าง'], ['04:44', 'ขับไปเรื่อย ๆ']];

// ---------------------------------------------------------------------------------------------- the driver's game calls the cuts
const doors = (v) => ['fl', 'fr'].forEach((d) => g.taxi.openDoor(d, v, 0.9));

export const ENDINGS = [
  // 0 dawn
  async ({ host, step, say }) => {
    await step(host.ev('cut', 1));
    const p = garageTaxiPose();
    parkTaxi(p.pos, p.yaw);
    g.taxi.state.handbrake = true;
    host.ev('set', 0);
    await step(wait(2.2));
    host.ev('shot', 0);
    host.ev('cut', 0);
    await step(wait(6.5));
    host.ev('shot', 1);
    await step(say('dawnA'));
    host.ev('shot', 2);
    await step(say('dawnB'));
    host.ev('shot', 3);
    await step(wait(4.5));
  },
  // 1 gate
  async (N) => {
    const { host, step, say } = N;
    await atTheGate(N, 1);
    await step(say('gateA'));
    await step(say('gateB'));
    doors(1);
    await step(wait(1.6));
    host.ev('set', 11);
    host.ev('shot', 11);
    await step(wait(2.4));
    host.ev('walk', 1);
    await step(wait(4.2));
    host.ev('shot', 12);
    await step(wait(4));
    host.ev('shot', 3); // two cups, still warm
    await step(wait(3.4));
    g.taxi.state.headlights = 'off';
    await step(wait(0.4));
    host.ev('walk', 0);
    await step(wait(1.6));
  },
  // 2 again
  async ({ host, step, say }) => {
    await step(host.ev('cut', 2));
    host.ev('set', 2);
    placeTaxi('main', garageS(), 0);
    g.taxi.state.handbrake = true;
    host.ev('lamp', 1);
    host.ev('kong', 1);
    await step(wait(1.2));
    await step(host.ev('kong', 2));
    host.ev('shot', 20);
    host.ev('cut', 0);
    await step(wait(1.8));
    await step(say('againA'));
    sfx('paper_rustle', { volume: 0.5, rate: 0.9 });
    host.ev('shot', 21);
    await step(say('againB'));
    await step(wait(0.8));
    host.ev('lamp', 0); // he has put the light out
    await step(wait(1.8));
  },
  // 3 the friend gets out
  (N) => oneLeaves(N, 3, 'fl', 'F'),
  // 4 the driver gets out
  (N) => oneLeaves(N, 4, 'fr', 'D'),
  // 5 on and on
  async ({ host, step, say }) => {
    const t = g.taxi, road = g.world.road;
    host.ev('set', 5);
    await step(wait(0.8));
    t.state.gear = 'D';
    t.state.handbrake = false;
    t.autopilot({ splineId: 'human', s: 2, speedKmh: 16 });
    host.ev('shot', 50);
    await step(say('onA'));
    // far out in the white there is still road under the wheels
    await step(host.ev('cut', 2));
    placeTaxi('human', 14, 14);
    t.autopilot({ splineId: 'human', s: 14, speedKmh: 13, stopAt: road.length('human') - 12 });
    await step(wait(0.8));
    host.ev('shot', 51);
    host.ev('cut', 0);
    await step(wait(1));
    await step(say('onB'));
    await step(wait(1.5));
  },
];

/** Standing before the mist gate, the two seen through the windscreen. */
async function atTheGate({ host, step }, v) {
  const d = dropOff('left'), t = g.taxi;
  await step(host.ev('cut', 1));
  placeTaxi(d.id, d.s, 0);
  t.state.handbrake = true;
  t.state.cabinLight = true;
  t.state.headlights = 'low';
  host.torch.set(false);
  host.ev('set', v);
  await step(wait(1.2));
  host.ev('shot', 10);
  host.ev('cut', 0);
  await step(wait(1.8));
}
async function oneLeaves(N, v, door, who) {
  const { host, step, say } = N, t = g.taxi;
  await atTheGate(N, v);
  await step(say('leave' + who));
  t.openDoor(door, 1, 1);
  await step(wait(1.4));
  host.ev('set', v + 10);
  host.ev('shot', v + 10);
  await step(wait(2.2));
  host.ev('walk', v === 3 ? 2 : 3);
  await step(wait(0.8));
  await step(say('gone' + who));
  await step(wait(1.4));
  host.ev('shot', 12);
  await step(wait(3.4));
  await step(host.ev('cut', 1));
  // morning, somewhere on the way home
  t.state.doors[door] = 0;
  t.state.cabinLight = false;
  t.state.handbrake = false;
  placeTaxi('human', 40, 26);
  host.ev('set', 23);
  t.autopilot({ splineId: 'human', s: 40, speedKmh: 26 });
  await step(wait(1.2));
  host.ev('shot', 23);
  host.ev('cut', 0);
  await step(wait(3.4));
  await step(say('alone' + who));
  await step(wait(1.2));
  host.ev('shot', 24);
  await step(wait(5.5));
}
/** The card, a breath, the menu. */
export async function closing({ host, step }, v) {
  await step(host.ev('cut', 3));
  g.taxi.autopilot(null);
  await step(wait(0.8));
  host.ev('card', v);
  await step(wait(8.5));
}
