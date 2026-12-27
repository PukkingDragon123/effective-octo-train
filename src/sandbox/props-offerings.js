// Spirit houses, offerings, three-coloured cloth and garlands close up. window.__v(name) picks a view.
import * as THREE from 'three';
import { Kit } from '../props/lib/kit.js';
import * as S from '../props/lib/small.js';
import { flowerHead } from '../props/lib/flowers.js';
import * as P from '../props/index.js';
import { createPostCloth } from '../props/shrines.js';
import { Garland, GARLAND_UNIFORMS } from '../vehicle/Garland.js';
import { preloadTextures } from '../textures/index.js';

export default async function ({ engine }) {
  await Promise.all([preloadTextures(), P.loadPropAssets()]);
  const s = engine.scene;
  s.background = new THREE.Color(0x14161a);
  s.fog = null;
  s.add(new THREE.HemisphereLight(0x9aa0aa, 0x3a322a, 1.2));
  const key = new THREE.SpotLight(0xffe2bc, 14, 7, 0.9, 0.6, 1.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  s.add(key, key.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a342c }));
  ground.receiveShadow = true;
  s.add(ground);
  const put = (o, x, y = 0, z = 0) => (o.position.set(x, y, z), s.add(o), o);
  const box = (w, h, d, x, y) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0x57493a })), x, y);
  put(P.createSpiritHouse({ style: 'thai' }).object, 0);
  put(P.createSpiritHouse({ style: 'twin' }).object, 4);
  put(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 3, 24), new THREE.MeshStandardMaterial({ color: 0x6a5a48 })), 8, 1.5);
  put(P.createClothWrap(0.26, 0.8, 1.6, { seed: 3 }), 8);
  box(1.4, 0.04, 0.7, 12, 0.72); // a table: top at 0.74
  const tray = P.createOfferingTray();
  put(tray.object, 11.7, 0.74, 0.05);
  const lying = put(P.createThreeColourCloth(), 12.2, 0.744, -0.1);
  lying.rotation.set(-Math.PI / 2, 0, 0.6);
  const k = new Kit(5);
  S.garland(k, { p: [0, 1.4, 0], len: 0.2 });
  S.garland(k, { p: [0.22, 1.4, 0], len: 0.2, color: S.PAL.marigold });
  put(k.build({ name: 'garlands' }), 16);
  const k2 = new Kit(6);
  for (const [i, n] of [['marigold'], ['rose_red'], ['marigold_s'], ['crown_white']].entries()) flowerHead(k2, n[0], { p: [i * 0.055, 0, 0], dir: [0, 0.25, 1], size: 0.05 });
  put(k2.build({ name: 'heads' }), 20, 1.4);
  const held = put(P.createThreeColourCloth(), 16.5, 1.4);
  const cab = put(new THREE.Group(), 24, 1.4), dash = put(new THREE.Group(), 25, 1.4);
  const g1 = new Garland({}, cab, { mode: 'hang', at: new THREE.Vector3(), seed: 11 }), g2 = new Garland({}, dash, { mode: 'dash', at: new THREE.Vector3(), floorY: 0.004, scale: 1.25, seed: 31, yaw: 0.25, tassels: 2 });
  box(0.4, 0.04, 0.3, 25, 1.38);
  engine.onUpdate((dt) => (g1.step(dt, 0, 0), g2.step(dt, 0, 0)));
  put(new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), new THREE.MeshStandardMaterial({ color: 0x5a4a38 })), 28, 1.15);
  put(createPostCloth({ seed: 9 }), 28);
  put(new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), new THREE.MeshStandardMaterial({ color: 0x5a4a38 })), 29, 1.15);
  put(createPostCloth({ seed: 4, colors: [0xe0dacb, 0xd3cbb9, 0xc6bca6] }), 29);
  const V = {
    post: [[28.75, 1.45, 1.6], [28.5, 1.15, 0]], postNear: [[28.25, 1.35, 0.6], [28, 1.25, 0]],
    taxi: [[24.02, 1.36, 0.27], [24, 1.32, 0]], taxiFar: [[24.1, 1.45, 0.6], [24, 1.33, 0]], dash: [[25.03, 1.62, 0.26], [25, 1.4, 0.02]],
    thai: [[1.35, 1.75, 2.1], [0, 1.25, 0]], thaiTop: [[0.35, 1.95, 1.2], [0, 1.68, 0.1]], thaiPost: [[0.35, 1.2, 0.95], [0, 1.0, 0]], thaiAll: [[1.7, 1.6, 3.2], [0, 1.15, 0]],
    twin: [[5.3, 1.6, 2.0], [4, 0.95, 0]], twinTop: [[4.3, 1.45, 1.1], [4, 1.12, 0.1]], wrap: [[8.4, 1.35, 1.5], [8, 1.15, 0]], tray: [[11.75, 0.98, 0.42], [11.7, 0.79, 0.05]], lying: [[12.25, 1.05, 0.35], [12.2, 0.74, -0.02]],
    heads: [[20.08, 1.43, 0.24], [20.08, 1.4, 0]], garland: [[16.1, 1.36, 0.6], [16.1, 1.27, 0]], held: [[16.5, 1.4, 0.45], [16.5, 1.3, 0]],
  };
  let v = V.thai;
  Object.assign(window, { __views: V, __props: { tray, lying, held, g1, g2, GARLAND_UNIFORMS }, __v: (n) => {
    v = V[n];
    key.position.set(v[1][0] - 0.8, v[1][1] + 1.3, 1.7);
    key.target.position.set(...v[1]);
  } });
  window.__v('thai');
  engine.onUpdate((dt) => {
    const c = engine.camera;
    c.position.set(...v[0]);
    c.fov = 42;
    c.near = 0.02;
    c.updateProjectionMatrix();
    c.lookAt(...v[1]);
    P.updateCloth(dt, c.position);
  }, 999);
}
