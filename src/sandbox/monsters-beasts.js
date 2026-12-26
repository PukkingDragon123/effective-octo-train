// The beasts doing what the encounters ask of them, with a real taxi: ?sandbox=monsters-beasts&who=kongKoi|khwaiThanu|sueaSaming&car=1
//   window.__b (the creature), __taxi, __cam([x,y,z], [lx,ly,lz], fov, inCar?)  __b.clingWindow(__taxi, 'fl'); __b.burst(); ...
import * as THREE from 'three';
import { buildTestSet, addStreetlight, applyEnv } from './vehicle-common.js';
import { Taxi, loadVehicleAssets } from '../vehicle/index.js';
import * as C from '../creatures/index.js';

const FACTORY = { sueaSaming: 'createSueaSaming', khwaiThanu: 'createKhwaiThanu', kongKoi: 'createKongKoi' };

export default async function ({ engine, cameraRig, params }) {
  const who = params.get('who') || 'kongKoi', scene = engine.scene;
  applyEnv(params, { hour: 23, rain: 0, fog: 0.15, wet: 0.5 });
  const { world } = buildTestSet(scene);
  addStreetlight(scene, new THREE.Vector3(-4.6, 0, -3), 1, 34);
  addStreetlight(scene, new THREE.Vector3(5.2, 0, -26), -1, 30);
  await C.preloadMonsters([who]);
  if (params.get('car') !== '0') {
    await loadVehicleAssets();
    const t = (window.__taxi = new Taxi({ world }));
    scene.add(t.root);
    t.setPose(new THREE.Vector3(-1.55, 0, 0), 0);
    t.state.headlights = 'low';
  }
  const b = (window.__b = C[FACTORY[who]]());
  if (!b.root.parent) scene.add(b.root);
  b.placeAt(new THREE.Vector3(-1.55, 0, -9), new THREE.Vector3(0, 0, 1));
  window.THREE = THREE;
  const eye = new THREE.Object3D();
  window.__cam = (p, l, fov = 50, inCar = false) => {
    (inCar && window.__taxi ? window.__taxi.bodyInner : scene).add(eye);
    eye.position.set(...p);
    const d = new THREE.Vector3(...l).sub(eye.position);
    cameraRig.attach(eye, null, { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) });
    cameraRig.fovBase = fov;
  };
  window.__cam([1.2, 1.5, -4.5], [-1.5, 1.2, 0], 50);
  return {};
}
