// The โจ๊ก shop, the meal and the tired eyes.  ?sandbox=congee&view=road|taxi|counter|table|bowl|owner
//   __cg.view(name), __cg.press(kind), __cg.meal.hold, __cg.eyes(close, double) for contact sheets (tools/shot.mjs --shots --evalEach)
import * as THREE from 'three';
import { g } from '../game/context.js';
import { sky, lightPool, paintedMaterial } from '../render/index.js';
import { tex, preloadTextures } from '../textures/index.js';
import * as P from '../props/index.js';
import { createShopLife } from '../props/congee/index.js';
import { createHumanoid, PlayerBody, loadCharacterAssets } from '../characters/index.js';
import { CHARACTERS } from '../game/data/characters.js';
import { Meal } from '../game/congee/Eating.js';
import { sleepPose, sleepUpdate } from '../game/congee/index.js';
import { eyelids } from '../ui/Eyelids.js';

export default async function ({ engine, cameraRig, params }) {
  const scene = engine.scene;
  g.engine = engine;
  g.cameraRig = cameraRig;
  await Promise.all([preloadTextures(), P.loadPropAssets(), loadCharacterAssets()]);
  sky.setHour(Number(params.get('hour') ?? 23));
  sky.setWetness?.(0.4);
  const flat = (w, d, map, rep, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), paintedMaterial({ color: 0xffffff, map: tex(map, { repeat: rep }) }));
    m.position.set(0, y, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  flat(160, 160, 'soil', [50, 50], -0.02, 0);
  flat(160, 6.2, 'asphalt', [40, 2], 0, 9.6);
  const shop = P.createCongeeShop({ seed: 3 });
  scene.add(shop.object);
  P.addPropLights(shop, lightPool);
  const life = createShopLife(shop);
  eyelids.install(engine);
  const ch = CHARACTERS.auntieLek, lek = createHumanoid({ id: 'auntieLek', ...ch.appearance });
  scene.add(lek.root);
  sleepPose(lek, shop, true);
  let t = 0;
  engine.onUpdate((dt) => { t += dt; life.update(dt); sleepUpdate(lek, t, dt); }, 14);
  // headlights of a parked taxi across the pad
  const hl = new THREE.SpotLight(0xffe9c8, 260, 40, 0.5, 0.7, 2);
  hl.position.set(-1.5, 0.7, 4);
  hl.target.position.set(-14, 0.2, 4);
  scene.add(hl, hl.target);

  let meal = null, ton = null;
  const seat = () => {
    if (meal) return meal;
    ton = new PlayerBody(CHARACTERS.player?.appearance || {});
    scene.add(ton.root);
    ton.setGroundFn(() => 0);
    g.player = ton;
    cameraRig.release?.(0);
    meal = new Meal(shop, { player: ton });
    meal.sit();
    for (const k of ['congee', 'water', 'coffee']) meal.serve(k);
    engine.onUpdate((dt) => meal.update(dt), 14);
    return meal;
  };
  const cam = (p, l, fov = 60) => cameraRig.cinematic({ position: new THREE.Vector3(...p), lookAt: new THREE.Vector3(...l), cut: true, fov });
  const VIEWS = {
    road: () => cam([13, 1.35, 9.4], [0, 1.1, -0.5], 58),
    taxi: () => cam([0.4, 1.2, 5.0], [-0.3, 1.05, -2], 66),
    counter: () => cam([-0.3, 1.52, -1.05], [-0.25, 0.86, -2.3], 66),
    owner: () => cam([0.75, 1.35, 0.05], [1.62, 0.85, -1.3], 58),
    table: () => { seat(); cameraRig.pitch = -0.62; cameraRig.yaw = 0.0; },
    look: () => { seat(); cameraRig.pitch = -0.08; cameraRig.yaw = -0.25; },
  };
  window.__cg = { shop, lek, VIEWS, seat, get meal() { return meal; }, cam, view: (n) => VIEWS[n](), press: (k) => { meal.hold = true; return meal.press(k, k === 'congee' ? shop.bowlSpot.localToWorld(new THREE.Vector3(0.012, 0.05, -0.012)) : null); }, eyes: (c, d = 0) => { eyelids.close = c; eyelids.double = d; } };
  VIEWS[params.get('view') || 'road']();
}
