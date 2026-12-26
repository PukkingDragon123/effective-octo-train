// The beasts doing what the encounters ask of them, with a real taxi: ?sandbox=monsters-beasts&who=kongKoi|khwaiThanu|sueaSaming&car=1
//   window.__b (the creature), __taxi, __cam([x,y,z], [lx,ly,lz], fov, inCar?)  __b.clingWindow(__taxi, 'fl'); __b.burst(); ...
import * as THREE from 'three';
import { buildTestSet, addStreetlight, applyEnv } from './vehicle-common.js';
import { Taxi, loadVehicleAssets } from '../vehicle/index.js';
import * as C from '../creatures/index.js';
import { paneFrame } from '../creatures/taxiGeo.js';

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
  // signed distance of every body vertex to a pane (negative = through the glass): [nearest, how many are through, face]
  window.__dist = (id) => {
    const f = paneFrame(window.__taxi, id), v = new THREE.Vector3(), out = { min: 9, through: 0, n: 0 };
    b.root.updateMatrixWorld(true);
    b.root.traverse((o) => {
      if (!o.isSkinnedMesh || /lod1/.test(o.name) || /hair|fur/.test(o.material.name)) return;
      for (let i = 0; i < o.geometry.attributes.position.count; i += 5) {
        o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).sub(f.center);
        if (Math.abs(v.dot(f.right)) > f.w / 2 || Math.abs(v.dot(f.up)) > f.h / 2) continue;
        const d = v.dot(f.normal);
        out.n++;
        if (d < 0) out.through++;
        if (d < out.min) out.min = d;
      }
    });
    out.frame = [f.w, f.h, ...f.normal.toArray(), ...f.up.toArray(), ...f.center.toArray()];
    out.face = v.copy(b.headPosition).sub(f.center).dot(f.normal);
    return out;
  };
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
