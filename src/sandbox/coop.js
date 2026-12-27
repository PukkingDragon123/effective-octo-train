// The two front seats of a two-player night without the game around them: hands, torch, passing things (src/coop).
//   window.__coop.view('friend' | 'driver' | 'out', yaw, pitch)   whose eyes (the other one is a puppet; 'out': both are)
//   window.__coop.go(name), __coop.run(seconds)                   start a job, step the clock
import * as THREE from 'three';
import { Taxi, loadVehicleAssets } from '../vehicle/index.js';
import { loadPropAssets } from '../props/index.js';
import { buildTestSet, addStreetlight, applyEnv } from './vehicle-common.js';
import { loadCharacterAssets, PlayerBody } from '../characters/index.js';
import { CHARACTERS } from '../game/data/characters.js';
import { g } from '../game/context.js';
import { bus } from '../core/Events.js';
import { Stage } from '../game/opening/common.js';
import { createChips } from '../game/opening/chips.js';
import { CAST } from '../coop/chapter/index.js';
import { makePuppet, sitBeside, Torch } from '../coop/cab.js';
import { Work } from '../coop/hands.js';

export default async function ({ engine, cameraRig, interact, params }) {
  await Promise.all([loadVehicleAssets(), loadCharacterAssets(), loadPropAssets()]);
  applyEnv(params, { hour: 22, rain: 0, fog: 0.2 });
  const { world } = buildTestSet(engine.scene);
  addStreetlight(engine.scene, new THREE.Vector3(-5, 0, -14), 1, 40);
  addStreetlight(engine.scene, new THREE.Vector3(5.2, 0, 12), -1, 40);
  const taxi = new Taxi({ world });
  engine.scene.add(taxi.root);
  taxi.setPose(new THREE.Vector3(-1.55, 0, 0), 0);
  Object.assign(taxi.state, { keyInserted: true, ignition: 'on', engineOn: true, handbrake: false, gear: 'D', headlights: 'low', cabinLight: params.get('cabin') !== '0' });
  taxi.setFog('fl', 0.5);
  taxi.glass.fillFog('fl', 0.5);
  const spot = new THREE.SpotLight(0xffffff, 0);
  engine.scene.add(spot);
  Object.assign(g, { engine, taxi, cameraRig, interact, bus, world, bike: { spot }, save: { flags: {} }, audio: null, colliders: { resolve() {} } });
  const eye = new THREE.Object3D();
  taxi.bodyInner.add(eye);
  const place = new THREE.Object3D();
  place.position.set(0, 0.6, 0.1);
  taxi.bodyInner.add(place);
  const chips = createChips(new Stage(), { parent: place, position: new THREE.Vector3(), back: true, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0.35, 0.05, 'YXZ')) });
  g.snacks = { chips, place };
  const C = (window.__coop = { taxi, g, THREE });
  C.clear = () => {
    C.pass?.dispose();
    C.torch?.dispose();
    for (const b of [C.friend, C.driver]) if (b) b.remove ? b.remove() : (b.work.dispose(), b.dispose());
    C.pass = C.torch = C.friend = C.driver = null;
  };
  C.view = async (who, yaw = 0, pitch = -0.1) => {
    C.who = who;
    C.clear();
    const own = (look, seat) => {
      const b = (g.player = new PlayerBody({ ...look }));
      engine.scene.add(b.root);
      if (seat) sitBeside(b, taxi);
      else b.enterVehicle(taxi);
      b.work = new Work(b, { friend: seat });
      return b;
    };
    const ton = { ...CHARACTERS.player.appearance, id: 'coopTon' };
    C.friend = who === 'friend' ? own(CAST.nat.appearance, true) : makePuppet(CAST.nat.appearance, false);
    C.driver = who === 'driver' ? own(ton, false) : makePuppet(ton, true);
    C.torch = new Torch(C.friend.work);
    const P = await import('../coop/pass.js');
    C.pass = new P.Pass({ friend: C.friend, driver: C.driver });
    if (who === 'friend') {
      taxi.anchorLocal('driverEye', eye.position).x *= -1;
      cameraRig.attach(eye, taxi.bodyInner, { yaw, pitch });
    } else if (who === 'driver') cameraRig.attach(C.driver.eye, C.driver.base, { yaw, pitch });
    C.look(yaw, pitch);
    C.run(1.6);
  };
  C.look = (yaw, pitch) => {
    cameraRig.yaw = yaw;
    cameraRig.pitch = pitch;
    for (const b of [C.friend, C.driver]) b.aim?.([yaw * 0.6, pitch * 0.4, 0]);
  };
  /** both puppets from outside: a camera in the cab's space */
  C.out = (p, t) => {
    eye.position.set(...p);
    const d = new THREE.Vector3(...t).sub(eye.position);
    cameraRig.attach(eye, taxi.bodyInner, { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), limits: { yawMin: -9, yawMax: 9, pitchMin: -1.6, pitchMax: 1.6 } });
  };
  C.run = (s, fn) => {
    for (let i = 0; i < s * 60; i++) {
      fn?.(i / 60);
      engine.step(1 / 60);
    }
  };
  if (params.get('fov')) cameraRig.fovBase = +params.get('fov');
}
