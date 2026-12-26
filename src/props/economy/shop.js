// Ah Kong's stock: two crates with what a taxi drinks, and the pot he burns joss paper in.
// All models are the CC0 Poly Haven scans the garage already loads (docs/credits/polyhaven.md).
//   createShopRack() -> { object, goods: { oil, coolant, fuel, bulb } }  each a Group standing in its place (userData.home, .size)
//   createBurnTin() (after loadMoneyAssets) -> { object, mouth: Object3D }
import * as THREE from 'three';
import { Kit } from '../lib/kit.js';
import { addAsset, assetSize, hasAsset } from '../lib/assets.js';
import { anchor } from '../garage.js';
import { makeRng } from '../../core/math.js';
import { createNote } from './index.js';

const one = (id, o, seed) => {
  const k = new Kit(seed, { grime: 0.35, vary: 0.12 });
  return addAsset(k, id, o) ? k.build({ name: 'shop_' + id }) : null;
};
// two old crates on the floor and what stands on them: model, height (m), colour of a tinted plastic, place (x, crate top or floor, z)
const CRATE_W = 0.62;
const GOODS = {
  oil: { id: 'oil_tin', h: 0.22, color: new THREE.Color(3.2, 2.3, 1.2), x: -0.44, z: 0.07, top: true, more: [[-0.2, 0.06, 0.5], [-0.5, -0.12, -0.2], [-0.27, -0.13, 0.15]] },
  coolant: { id: 'plastic_jerrycan', h: 0.27, color: 0x3d6f62, x: 0.17, z: 0.0, top: true, more: [] },
  bulb: { id: 'cardboard_box_01', h: 0.075, color: 0xd8c8a8, x: 0.45, z: 0.09, top: true, more: [[0.5, -0.06, 0.4], [0.38, -0.08, 1.7]] },
  fuel: { id: 'metal_jerrycan', h: 0.46, x: 0.92, z: 0.05, more: [[1.0, -0.2, 0.1]] },
};

export function createShopRack(seed = 5) {
  const g = new THREE.Group(), goods = {};
  g.name = 'shopGoods';
  const cs = assetSize('wooden_crate_01'), top = cs ? (cs.y / cs.x) * CRATE_W : 0.3;
  [[-0.35, 0.04], [0.34, -0.05]].forEach(([x, yaw], i) => {
    const c = one('wooden_crate_01', { fit: { w: CRATE_W }, w: { grime: 0.5, dust: 0.4 } }, seed + i);
    if (!c) return;
    c.position.x = x;
    c.rotation.y = yaw + i * Math.PI;
    g.add(c);
  });
  for (const [id, o] of Object.entries(GOODS)) {
    const put = (x, z, yaw, n) => {
      const m = one(o.id, { fit: { h: o.h }, color: o.color }, seed + 10 + n);
      if (!m) return null;
      m.position.set(x, o.top ? top : 0, z);
      m.rotation.y = yaw;
      g.add(m);
      return m;
    };
    const main = put(o.x, o.z, 0.12, 1);
    o.more.forEach(([x, z, yaw], i) => put(x, z, yaw, 2 + i)); // stock that stays
    if (!main) continue;
    const a = assetSize(o.id);
    main.userData.size = a ? [(a.x / a.y) * o.h, o.h, (a.z / a.y) * o.h] : [0.12, o.h, 0.12];
    main.userData.home = { pos: main.position.clone(), quat: main.quaternion.clone(), parent: g };
    goods[id] = main;
  }
  return { object: g, goods, width: 1.3 };
}

/** The clay pot he burns joss paper in: open, sooty, half-burnt sheets sticking out of the ash. */
export function createBurnTin(seed = 9) {
  const g = new THREE.Group();
  g.name = 'burnPot';
  const H = 0.4, pot = one(hasAsset('planter_pot_clay') ? 'planter_pot_clay' : 'ceramic_pot', { fit: { h: H }, w: { grime: 0.8 }, color: 0x9a8a80 }, seed);
  if (pot) g.add(pot);
  const rng = makeRng(seed);
  for (let i = 0; i < 9; i++) {
    const n = createNote(i % 3 === 0 ? 'burnt' : 'joss', { seed: seed + i, crumple: 0.8, mark: false }), a = i * 2.4, r = 0.02 + rng() * 0.05;
    n.position.set(Math.cos(a) * r, H * 0.86 + rng() * 0.03, Math.sin(a) * r);
    n.rotation.set(rng() * 6, rng() * 6, 0.9 + rng() * 0.8);
    n.traverse((o) => { if (o.isMesh) o.material.color.setScalar(i % 3 ? 0.35 : 0.8); });
    g.add(n);
  }
  return { object: g, mouth: anchor(g, 'burnMouth', 0, H + 0.02, 0) };
}
