// Ah Kong's stock: two crates with what a taxi drinks, and the pot he burns joss paper in.
// All models are the CC0 Poly Haven scans the garage already loads (docs/credits/polyhaven.md).
//   createShopRack() -> { object, goods: { oil, coolant, fuel, bulb } }  each a Group standing in its place (userData.home, .size)
//   createBurnTin() (after loadMoneyAssets) -> { object, mouth: Object3D }
import * as THREE from 'three';
import { Kit, bbox, lathe, tube, smoothPath } from '../lib/kit.js';
import { mat } from '../lib/materials.js';
import { addAsset, assetParts, assetSize, hasAsset } from '../lib/assets.js';
import { anchor } from '../garage.js';
import { makeRng } from '../../core/math.js';
import { createNote } from './index.js';

const one = (id, o, seed) => {
  const k = new Kit(seed, { grime: 0.35, vary: 0.12 });
  if (!addAsset(k, id, o)) return null;
  if (o.cap) k.add(mat('plastic'), ribbedCap(), { p: o.cap, color: 0x24583c, w: { grime: 0.3, dust: 0.3 } });
  return k.build({ name: 'shop_' + id });
};
/** Screw cap of the coolant bottle: ribbed skirt, tear ring, a sunk top. */
function ribbedCap() {
  const g = lathe([[0.0178, 0.0004], [0.0196, 0], [0.0201, 0.0008], [0.0201, 0.0034], [0.0194, 0.0038], [0.0194, 0.0044], [0.0202, 0.005], [0.02, 0.0165], [0.0193, 0.0188], [0.0176, 0.0194], [0.0166, 0.0186], [0, 0.0184]], 120), q = g.attributes.position;
  for (let i = 0; i < q.count; i++) if (q.getY(i) > 0.0046 && Math.hypot(q.getX(i), q.getZ(i)) > 0.0195) { const f = 1 + 0.018 * Math.cos(Math.atan2(q.getZ(i), q.getX(i)) * 40); q.setX(i, q.getX(i) * f); q.setZ(i, q.getZ(i) * f); }
  g.computeVertexNormals();
  return g;
}
/**
 * A plain card box, opened: four walls of corrugated board and four flaps folded out, each with its own
 * give, a crumple of brown paper and the bulbs standing in it (Poly Haven's, in the game's own glass).
 */
function bulbBox(n, seed) {
  const parts = assetParts('lightbulb_01');
  if (!parts) return null;
  const k = new Kit(seed, { grime: 0.3, vary: 0.15 }), rng = makeRng(seed * 13 + 1);
  const cell = 0.071, nx = Math.ceil(Math.sqrt(n)), nz = Math.ceil(n / nx), W = nx * cell + 0.006, D = nz * cell + 0.006, H = 0.082, T = 0.0024;
  const card = mat('paper'), brown = { color: 0xa9865a, uv: 'box', uvScale: 0.9, uvOffset: [0.33, 0.82], w: { grime: 0.3, grimeH: 0.05, vary: 0.2, dust: 0.1 } }; // (the smooth part of the board's texture)
  k.add(card, bbox(W, T, D, 0.0004, 0.02), brown);
  const flap = (w, yaw, out, len, lean) => k.at([Math.sin(yaw) * out, 0, Math.cos(yaw) * out], [0, yaw, 0], null, () => {
    k.add(card, bbox(w, H, T, 0.0004, 0.02), { ...brown, deform: (p) => { p.z += 0.0016 * Math.cos((p.x / w) * Math.PI) * (p.y / H); } });
    k.at([0, H - 0.0006, 0], [lean, 0, 0], null, () => k.add(card, bbox(w - 0.003, len, T * 0.8, 0.0004, 0.02), { ...brown, shade: 0.92, deform: (p) => { const t = p.y / len; p.z += 0.006 * t * t + 0.002 * Math.sin((p.x / w) * 5 + lean * 9) * t; } }));
  });
  flap(W, 0, D / 2, 0.042, 1.9 + rng() * 0.4);
  flap(W, Math.PI, D / 2, 0.042, 0.9 + rng() * 0.5);
  flap(D, Math.PI / 2, W / 2, 0.036, 2.1 + rng() * 0.4);
  flap(D, -Math.PI / 2, W / 2, 0.036, 1.3 + rng() * 0.5);
  if (n > 1) for (let i = 1; i < nx; i++) k.add(card, bbox(T * 0.7, H * 0.62, D - 0.006, 0.0003, 0.02), { ...brown, shade: 0.8, p: [-W / 2 + (i * W) / nx, T, 0] });
  if (n > 1) for (let i = 1; i < nz; i++) k.add(card, bbox(W - 0.006, H * 0.62, T * 0.7, 0.0003, 0.02), { ...brown, shade: 0.8, p: [0, T, -D / 2 + (i * D) / nz] });
  const wide = (g) => { g.computeBoundingBox(); return g.boundingBox.max.x - g.boundingBox.min.x; }, w0 = Math.max(...parts.map((p) => wide(p.geo)));
  const s = 0.104 / assetSize('lightbulb_01').y;
  for (let i = 0; i < n; i++) k.at([-W / 2 + ((i % nx) + 0.5) * (W / nx), T + 0.002, -D / 2 + (Math.floor(i / nx) + 0.5) * (D / nz)], [(rng() - 0.5) * 0.14, rng() * 6, (rng() - 0.5) * 0.14], null, () => {
    for (const p of parts) k.add(wide(p.geo) >= w0 * 0.98 ? mat('glass') : p.mat, p.geo, { s, uv: 'keep', color: 0xffffff, w: false });
    k.add(mat('dark'), tube(smoothPath([[-0.011, 0.056, 0], [-0.0125, 0.068, 0], [-0.006, 0.0705, 0], [0, 0.069, 0], [0.006, 0.0705, 0], [0.0125, 0.068, 0], [0.011, 0.056, 0]].map((v) => new THREE.Vector3(...v)), 18), 0.00035, 4), { color: 0x4a4640, w: false });
  });
  const g = k.build({ name: 'shop_bulbs' });
  g.userData.size = [W, 0.108, D];
  return g;
}
// two old crates on the floor and what stands on them: model, height (m), colour of a tinted plastic, place (x, crate top or floor, z)
const CRATE_W = 0.62;
const GOODS = {
  oil: { id: 'oil_tin', h: 0.22, color: new THREE.Color(3.2, 2.3, 1.2), x: -0.44, z: 0.07, top: true, more: [[-0.2, 0.06, 0.5], [-0.5, -0.12, -0.2], [-0.27, -0.13, 0.15]] },
  coolant: { id: 'plastic_bottle_gallon', h: 0.27, color: new THREE.Color(0.3, 0.52, 0.44), cap: [0.0537, 0.2535, 0.0025], x: 0.13, z: 0.03, top: true, more: [[0.2, -0.13, 0.9]] },
  bulb: { bulbs: 1, x: 0.33, z: 0.11, top: true, more: [[0.47, -0.03, 0.25, 4]] },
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
    const put = (x, z, yaw, n, bulbs = o.bulbs) => {
      const m = o.bulbs ? bulbBox(bulbs, seed + 30 + n) : one(o.id, { fit: { h: o.h }, color: o.color, cap: o.cap }, seed + 10 + n);
      if (!m) return null;
      m.position.set(x, o.top ? top : 0, z);
      m.rotation.y = yaw;
      g.add(m);
      return m;
    };
    const main = put(o.x, o.z, 0.12, 1);
    o.more.forEach(([x, z, yaw, c], i) => put(x, z, yaw, 2 + i, c)); // stock that stays
    if (!main) continue;
    const a = assetSize(o.id);
    main.userData.size ||= a ? [(a.x / a.y) * o.h, o.h, (a.z / a.y) * o.h] : [0.12, o.h, 0.12];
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
