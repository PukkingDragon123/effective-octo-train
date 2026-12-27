// The garage between two rides, on both sides: Ah Kong at the roadside, at the friend's window, two cups on the console between them.
// Each player's own cup is always full and steaming; the partner's is full, or was set down empty (docs/COOP.md, clues).
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { wait, during } from '../../game/util.js';
import { roadPoint, roadYaw, taxiPoint, ground, yawTo, garageTaxiPose, lm } from '../../game/opening/common.js';
import { kongAway } from '../../game/opening/kong.js';
import { CHARACTERS } from '../../game/data/characters.js';
import { createCup } from '../../props/congee/Food.js';
import { steam } from '../../props/congee/index.js';
import { setLampOn } from '../../props/index.js';
import { startPrograms, warmDraws } from '../../render/programs.js';

const sfx = (id, o) => g.audio?.play?.(id, o);
const _v = new THREE.Vector3();

/** Where the taxi stops for him (main road, metres). */
export const garageS = () => garageTaxiPose().s;

// ---------------------------------------------------------------------------------------------- Ah Kong
const KONG = {
  // gone back in (out of sight)
  0: () => kongAway(),
  // at the edge of the road, waving them in (1) or only looking (4)
  1: (h, s) => {
    roadside(h);
    wave(h, s);
  },
  4: (h) => roadside(h),
  // the taxi has stopped: a few steps to the friend's window
  async 2(h) {
    h.stop?.('wave');
    const to = taxiPoint(-1.36, 0, -0.12, new THREE.Vector3());
    to.y = ground(to.x, to.z);
    await Promise.race([h.walkTo(to, { speed: 1.3 }), wait(5)]);
    h.stopWalking?.();
    const from = h.root.rotation.y, d = Math.atan2(Math.sin(yawTo(to, g.taxi.root.position) - from), Math.cos(yawTo(to, g.taxi.root.position) - from));
    await during(0.5, (dt, t, k) => void (h.root.rotation.y = from + d * k));
    h.lookAt?.(g.taxi.anchors.driverEye, { speed: 3 });
  },
  // a step back; he stays there and watches them go
  async 3(h) {
    const to = taxiPoint(-2.5, 0, 0.5, new THREE.Vector3());
    to.y = ground(to.x, to.z);
    await Promise.race([h.walkTo(to, { speed: 1 }), wait(3)]);
    h.stopWalking?.();
    h.root.rotation.y = yawTo(h.root.position, g.taxi.root.position);
  },
};
function roadside(h) {
  h.stopWalking?.();
  if (h._seated || h.root.parent !== g.engine.scene) {
    h.detach?.(g.engine.scene);
    if (h.root.parent !== g.engine.scene) g.engine.scene.attach(h.root);
    h._seated = false;
  }
  h.setGroundFn?.((x, z) => ground(x, z));
  h.setMode?.('stand');
  h.setOpacity?.(1);
  const at = garageS() + 0.6;
  roadPoint('main', at, -3.85, h.root.position);
  h.root.rotation.set(0, yawTo(h.root.position, roadPoint('main', at - 16, -1.5, _v)), 0);
  h.root.visible = true;
  h.lookAt?.(g.taxi.anchors.driverEye, { speed: 2 });
}
function wave(h, s) {
  let next = 0;
  const off = g.engine.onUpdate((dt) => {
    if (h.walk || !h.root.visible || h.root.position.distanceTo(g.taxi.root.position) < 6) return void queueMicrotask(off);
    if ((next -= dt) > 0) return;
    next = 3.4;
    h.play?.('wave', { side: 'R' })?.catch?.(() => {});
  }, 20);
  s.offs.push(off);
}

// ---------------------------------------------------------------------------------------------- tea
function cupAt(t, x, z) {
  const ray = new THREE.Raycaster(), q = t.bodyInner.getWorldQuaternion(new THREE.Quaternion());
  t.root.updateMatrixWorld(true);
  ray.set(t.bodyInner.localToWorld(new THREE.Vector3(x, 0.8, z)), new THREE.Vector3(0, -1, 0).applyQuaternion(q));
  ray.far = 0.8;
  const hit = ray.intersectObjects(t.cabinSurfaces(), false)[0];
  return new THREE.Vector3(x, hit ? t.bodyInner.worldToLocal(hit.point.clone()).y + 0.001 : 0.423, z);
}
// before the gear lever, where one looks down into them: each on its owner's side
const CUPS = { driver: [0.044, -0.295], friend: [-0.042, -0.285] };

/** Built and drawn once before they are needed. */
export function prepareTea(s) {
  if (s.cups) return s.cups;
  s.cups = {};
  for (const who in CUPS) {
    const c = createCup('coffee');
    c.mix = 0.45; // tea, not coffee
    c.object.position.copy(cupAt(g.taxi, ...CUPS[who]));
    c.object.visible = false;
    g.taxi.bodyInner.add(c.object);
    s.cups[who] = c;
  }
  s.offs.push(() => {
    tea(s, 0, 0);
    for (const c of Object.values(s.cups)) c.dispose();
  });
  const roots = Object.values(s.cups).map((c) => c.object);
  roots.forEach((r) => startPrograms(r));
  warmDraws(roots, { wait: 2, limit: 2 });
  return s.cups;
}
/** 1: two cups stand there · 0: he has taken them back. A blink of black covers his hands. */
export async function tea(s, v, secs = 0.45) {
  if (secs) await g.cine.fade(1, secs);
  const cups = prepareTea(s), me = s.guest ? 'friend' : 'driver';
  for (const e of s.steam || []) e.dispose?.();
  s.steam = [];
  if (v) {
    sfx('coins', { object: g.taxi.anchors.driverEye, volume: 0.12, rate: 0.6 }); // enamel on plastic
    sfx('splash', { object: g.taxi.anchors.driverEye, volume: 0.14, rate: 1.9 }); // poured
    if (secs) await wait(1.3);
  }
  for (const [who, c] of Object.entries(cups)) {
    c.object.visible = !!v;
    if (!v) continue;
    c.level = who === me || !s.mate ? 0.9 : 0;
    c.update(0.01);
    if (c.level > 0) s.steam.push(steam(c.object.getWorldPosition(new THREE.Vector3()).add(_v.set(0, 0.06, 0)), { radius: 0.02, h: 0.24, puff: 0.05, intensity: 0.3 }));
  }
  if (secs) await g.cine.fade(0, secs);
}

export const GARAGE_EVENTS = {
  async kong(s, v) {
    const h = g.ahKong;
    if (!h || !KONG[v]) return;
    if (!s.kong) {
      s.kong = true;
      s.offs.push(() => kongAway());
      const c = CHARACTERS.ahKong;
      g.dialogue.setSpeaker('ahKong', { nameTH: c.nameTH, nameEN: c.nameEN, voice: c.voice, humanoid: h, object: h.root });
    }
    await KONG[v](h, s);
  },
  tea: (s, v) => tea(s, v),
  /** The tube in the garage: 0 dark, 1 lit. */
  lamp(s, v) {
    const P = lm('garage')?.prop;
    if (!P) return;
    setLampOn(P, !!v);
    if (!v && !s._lampBack) s.offs.push((s._lampBack = () => setLampOn(P, true)));
  },
};
