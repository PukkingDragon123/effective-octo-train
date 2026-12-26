// The real taxi on the real road at night: headlight beam pattern, night exposure, driver's view.
// Params: u (0..1 along the spline) or lm + ds (landmark + metres), spline, hour, fog, rain, wet,
//   beam=low|high|off, cam=driver|cabin|rear|chase|front|side|tq|road, yaw, pitch (radians), fov, cabin=1,
//   cabin=1 (dome light), condense, radio=0, who=pret,sueaSaming,... (monsters standing in the beams;
//   window.__stand(id, metresAhead, metresRight) shows one of them and hides the others)
import * as THREE from 'three';
import { World } from '../world/World.js';
import { sky, GLOBAL_UNIFORMS, postfx } from '../render/index.js';
import { LAYOUT } from '../world/layout.js';
import { preloadTextures } from '../textures/index.js';
import { Taxi, loadVehicleAssets } from '../vehicle/index.js';

export default async function ({ engine, cameraRig, params }) {
  const num = (k, d) => (params.get(k) != null ? Number(params.get(k)) : d);
  await Promise.all([preloadTextures(), loadVehicleAssets()]);
  const world = new World();
  await world.build({ forest: params.get('forest') !== '0', props: params.get('props') !== '0', onProgress: () => {} });
  engine.scene.add(world.group);
  const hour = num('hour', 23);
  sky.setHour(hour < 12 ? hour + 24 : hour);
  const w = {};
  if (params.get('rain') != null) w.rain = num('rain', 0);
  if (params.get('fog') != null) w.fog = num('fog', 0.2);
  if (Object.keys(w).length) sky.setWeather(w, 0);
  if (params.get('wet') != null) GLOBAL_UNIFORMS.uWetness.value = num('wet', 0.5);

  const taxi = new Taxi({ world });
  engine.scene.add(taxi.root);
  Object.assign(taxi.state, { keyInserted: true, ignition: 'on', engineOn: true, handbrake: false, gear: 'D' });
  taxi.state.headlights = params.get('beam') || 'low';
  taxi.state.cabinLight = params.get('cabin') === '1';
  taxi.state.radioOn = params.get('radio') !== '0';
  taxi.state.vacantLamp = true;
  taxi.setFog('all', num('condense', 0));
  window.__taxi = taxi;

  const cams = {
    front: [[1.6, 1.25, -7.5], [0, 0.7, 0]],
    tq: [[3.4, 1.5, -4.6], [0, 0.65, 0]],
    side: [[7.5, 1.6, -4], [0, 0.8, -7]],
    chase: [[0.6, 2.2, 7.5], [0, 0.7, -8]],
    road: [[0.35, 1.45, -2.6], [0.1, 0.9, -20]],
    top: [[0, 26, -6], [0, 0, -16]],
  };
  const eye = new THREE.Object3D();
  engine.scene.add(eye);
  const place = (o = {}) => {
    const sp = world.road.get(o.spline || params.get('spline') || 'main');
    let s = (o.u ?? num('u', 0.2)) * sp.length;
    const lm = o.lm ?? params.get('lm');
    if (lm && world.landmarks[lm]) s = world.landmarks[lm].roadRef.s + (o.ds ?? num('ds', -25));
    const a = sp.pointAt(s, LAYOUT.laneOffset, new THREE.Vector3());
    const b = sp.pointAt(Math.min(sp.length, s + 3), LAYOUT.laneOffset, new THREE.Vector3());
    a.y = world.getHeight(a.x, a.z);
    taxi.setPose(a, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
    if (o.beam) taxi.state.headlights = o.beam;
    if (o.state) Object.assign(taxi.state, o.state);
    if (o.hour != null) sky.setHour(o.hour < 12 ? o.hour + 24 : o.hour);
    if (o.weather) sky.setWeather(o.weather, 0);
    cameraRig.fovBase = o.fov || num('fov', 72);
    const cam = o.cam || params.get('cam') || 'driver';
    if (o.from || cams[cam]) {
      const [p, t] = o.from ? [o.from, o.to] : cams[cam];
      taxi.root.updateMatrixWorld(true);
      eye.position.copy(taxi.root.localToWorld(new THREE.Vector3(...p)));
      const look = taxi.root.localToWorld(new THREE.Vector3(...t)).sub(eye.position);
      cameraRig.attach(eye, null, { yaw: Math.atan2(-look.x, -look.z), pitch: Math.atan2(look.y, Math.hypot(look.x, look.z)) });
    } else {
      cameraRig.attach(taxi.anchors.driverEye, taxi.bodyInner, { yaw: o.yaw ?? num('yaw', cam === 'cabin' ? 1.25 : 0), pitch: o.pitch ?? num('pitch', cam === 'cabin' ? -0.3 : -0.04) });
    }
    world.update(0.016, taxi.root.position);
  };
  let player = null;
  if (params.get('body') === '1') {
    const { loadCharacterAssets, PlayerBody } = await import('../characters/index.js');
    await loadCharacterAssets();
    player = new PlayerBody({});
    engine.scene.add(player.root);
    player.enterVehicle(taxi);
    window.__player = player;
  }
  const who = (params.get('who') || '').split(',').filter(Boolean);
  if (who.length) {
    const C = await import('../creatures/index.js');
    await C.preloadMonsters(who);
    const cast = {};
    for (const id of who) {
      cast[id] = C[`create${id[0].toUpperCase()}${id.slice(1)}`]();
      if (!cast[id].root.parent) engine.scene.add(cast[id].root);
      cast[id].root.visible = false;
    }
    window.__cast = cast;
    window.__stand = (id, ahead = 10, right = 0) => {
      for (const k of who) cast[k].root.visible = k === id;
      taxi.root.updateMatrixWorld(true);
      const at = taxi.root.localToWorld(new THREE.Vector3(right, 0, -2 - ahead));
      at.y = world.getHeight(at.x, at.z) + (id === 'krasue' ? 1.5 : 0);
      cast[id].placeAt(at, taxi.root.position.clone().sub(at).setY(0).normalize());
      cast[id].appear?.();
    };
  }
  place();
  window.__place = place;
  window.__postfx = postfx;
  if (params.get('fov')) cameraRig.fovBase = engine.camera.fov = num('fov', 72);
  engine.onUpdate((dt) => world.update(dt, engine.camera.position), 40);
  for (let i = 0; i < 30; i++) engine.step(1 / 30);
}
