// Money and wallet sheet.  ?sandbox=economy&view=notes|ghost|lamp|wallet|coins|shop&keepImages=1
import * as THREE from 'three';
import { loadMoneyAssets, createNote, createCoin, createWallet, createLeaf, LAMP } from '../props/economy/index.js';
import { paintedMaterial } from '../render/index.js';

export default async function ({ engine, params }) {
  await loadMoneyAssets();
  const s = engine.scene, cam = engine.camera, view = params.get('view') || 'notes';
  s.background = new THREE.Color(0x0c0b0a);
  s.fog = null;
  s.add(new THREE.HemisphereLight(0x8a8f98, 0x2a221c, 0.35));
  const key = new THREE.SpotLight(0xffe2be, 1.5, 3, 0.7, 0.6, 1.6);
  key.position.set(-0.35, 0.55, 0.45);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 0.1;
  key.shadow.bias = -0.0004;
  s.add(key, key.target);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paintedMaterial({ color: 0x3a332c, roughness: 0.95, triplanar: 'fabric_seat', triplanarScale: 3 }));
  cloth.position.z = -0.02;
  if (view !== 'lamp') s.add(cloth);
  const put = (o, x, y, z = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.z = rz; s.add(o); return o; };
  let dist = 0.46;
  if (view === 'notes') {
    [20, 50, 100, 500, 1000].forEach((k, i) => {
      put(createNote(k, { seed: i + 3, crumple: [0.1, 0, 0.9, 0.05, 0.15][i] }), -0.085, 0.154 - i * 0.077);
      const b = put(createNote(k, { seed: i + 13, crumple: 0.08 }), 0.085, 0.154 - i * 0.077);
      b.rotation.y = Math.PI;
    });
    dist = 0.52;
  } else if (view === 'ghost') {
    put(createNote('bloody', { seed: 2, wet: 0.9, crumple: 0.3 }), -0.082, 0.085);
    put(createNote('burnt', { seed: 4, crumple: 0.3 }), 0.082, 0.085);
    put(createNote('joss', { seed: 5, crumple: 0.15 }), -0.082, 0);
    put(createNote(100, { seed: 6, wet: 1, crumple: 0.2, hair: true }), 0.082, 0);
    put(createNote('slip', { seed: 7, crumple: 0.3 }), -0.082, -0.085);
    put(createLeaf({ dry: 1 }), 0.082, -0.085, 0.004);
    dist = 0.38;
  } else if (view === 'lamp') {
    put(createNote(100, { seed: 3, crumple: 0.1 }), -0.08, 0.04);
    put(createNote('bloody', { seed: 2, crumple: 0.2, wet: 0.6 }), 0.08, 0.04);
    put(createNote(1000, { seed: 8 }), -0.08, -0.04);
    put(createNote('joss', { seed: 5 }), 0.08, -0.04);
    LAMP.value.set(0, 0.02, -0.35, 2.4);
    key.intensity = 0.4;
    dist = 0.32;
  } else if (view === 'coins') {
    [1, 5, 10, 'salung'].forEach((v, i) => { const c = put(createCoin(v), -0.045 + i * 0.03, 0); c.rotation.x = Math.PI / 2 - 0.35; });
    dist = 0.12;
  } else if (view === 'shop') {
    const { loadPropAssets } = await import('../props/index.js');
    const { createShopRack, createBurnTin } = await import('../props/economy/shop.js');
    await loadPropAssets({ ids: ['oil_tin', 'plastic_bottle_gallon', 'metal_jerrycan', 'lightbulb_01', 'wooden_crate_01', 'ceramic_pot'] });
    s.remove(cloth);
    const a = createShopRack().object, b = createBurnTin().object, w = new THREE.Group();
    a.position.x = -0.3;
    b.position.set(1.1, 0, 0.1);
    w.add(a, b);
    s.add(w);
    w.position.y = -0.3;
    w.rotation.x = 0.35;
    key.position.set(-0.8, 1.6, 1.6);
    key.distance = 8;
    key.intensity = 9;
    dist = 2.1;
  } else {
    const w = createWallet();
    w.userData.setStack([{ kind: 100, seed: 3 }, { kind: 50, seed: 4 }, { kind: 20, seed: 5, crumple: 0.2 }, { kind: 20, seed: 6 }]);
    w.userData.open(Number(params.get('open') ?? 0.86));
    put(w, 0, 0, 0.02);
    w.rotation.x = -0.25;
    dist = 0.4;
  }
  engine.onUpdate(() => { cam.position.set(0, -0.02, dist); cam.fov = 44; cam.near = 0.02; cam.updateProjectionMatrix(); cam.lookAt(0, 0, 0); }, 999);
}
