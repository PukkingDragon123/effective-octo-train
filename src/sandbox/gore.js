// Gore sandbox: the driver's eye in the dark taxi.
//   ?view=glass     blood on the windshield; window.__run(seconds) advances the liquid without drawing
//   ?view=decals    stains on seats, dash and road      ?view=head   the wounded head (light=1: studio light)
//   &speed=0 &rain=0 &fog=0.25 &hour=23 &gore=full|reduced &yaw= &pitch= &fov=
import * as THREE from 'three';
import { bloodDecalMaterial, bloodRunMesh, loadBloodScans } from '../render/index.js';
import { loadCharacterAssets } from '../characters/index.js';
import { Taxi, loadVehicleAssets } from '../vehicle/index.js';
import { buildTestSet, addStreetlight, applyEnv } from './vehicle-common.js';

export default async function ({ engine, cameraRig, params, settings }) {
  const P = (k, d) => Number(params.get(k) ?? d);
  await Promise.all([loadCharacterAssets(), loadVehicleAssets(), loadBloodScans()]);
  if (params.get('gore')) settings.set('gore', params.get('gore'));
  applyEnv(params, { hour: 23, rain: 0, fog: 0.25 });
  const { world, road } = buildTestSet(engine.scene);
  for (let i = 0; i < 4; i++) addStreetlight(engine.scene, road.sample(42 + i * 40).pos.clone().add(new THREE.Vector3(i % 2 ? 4.8 : -4.8, 0, 0)), i % 2 ? -1 : 1, 28);
  const taxi = new Taxi({ world });
  engine.scene.add(taxi.root);
  taxi.state.headlights = 'low';
  taxi.state.keyInserted = taxi.state.engineOn = true;
  taxi.setPose(road.sample(20).pos.clone().add(new THREE.Vector3(-1.55, 0, 0)), 0);
  if (P('speed', 0)) taxi.autopilot({ splineId: 'main', speedKmh: P('speed', 0), lane: -1.55, place: true, s: 20 });
  cameraRig.attach(taxi.anchors.driverEye, taxi.bodyInner, { yaw: P('yaw', 0), pitch: P('pitch', -0.02) });
  if (params.get('fov')) cameraRig.fovBase = P('fov');
  window.__taxi = taxi;
  window.__THREE = THREE;
  window.__run = (s) => {
    for (let i = 0; i < Math.round(s * 30); i++) taxi.blood.update(1 / 30);
  };
  // the wipers: n seconds of the real taxi update
  window.__wipe = (s) => {
    taxi.state.wipers = 1;
    for (let i = 0; i < Math.round(s * 30); i++) taxi.update(1 / 30);
    taxi.state.wipers = 0;
  };
  const V = (x, y) => new THREE.Vector2(x, y);
  const view = params.get('view') || 'glass';
  if (view === 'glass') {
    window.__hit = () => {
      taxi.addGlassMark('windshield', 'blood_impact', V(0.7, 0.74), { size: 1.1, seed: 5 });
      taxi.addGlassMark('windshield', 'blood_handprint', V(0.5, 0.45), { size: 1, drag: true, seed: 3 });
    };
  }
  if (view === 'decals') {
    taxi.setInteriorBlood('frontPassenger', 1);
    taxi.blood.stains.frontPassenger.amount = 0.98;
    const eye = taxi.anchorLocal('driverEye');
    const at = (x, y, z) => new THREE.Vector3(x, y, z);
    taxi.blood.spatterAt(eye.clone().add(at(-0.25, 0.05, 0)), at(0, -0.45, -1), { tile: 'spatter0', size: 0.5, seed: 1 });
    taxi.blood.spatterAt(eye.clone().add(at(-0.1, 0.05, 0)), at(0, -0.6, -1), { tile: 'pool', size: 0.22 });
    const road1 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2), bloodDecalMaterial({ tile: 'pool' }));
    road1.position.copy(taxi.root.position).add(at(0.2, 0.03, -7));
    engine.scene.add(road1);
  }
  void bloodRunMesh;
}
