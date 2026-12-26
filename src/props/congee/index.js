// Auntie Lek's โจ๊ก (rice congee) shop at the roadside, and what is eaten there.
//   createCongeeShop({ seed }) -> { object, vendorSpot, customerSpots[], counterAnchor, lampAnchor, steamAnchor,
//        seat, sleepSeat, bowlSpot, cupSpot, coffeeSpot, moneySpot, parking, fanAnchor, washSpot, way[], lights[], colliders[] }
//   createShopLife(result) -> { object, update(dt), dispose() }   fan blades, porridge in the pot, steam (not merged by the world)
//   Food.js: Congee, createSpoon, createCup, createServed
// Local frame: +Z faces the road; the taxi's bay is z 3.6..5.6 (parking = its middle, forward along the road).
// Geometry: tools/blender/buildings/congee.py (keep its numbers and these anchors together), scans: congee/goods.glb.
import * as THREE from 'three';
import { Kit, lathe } from '../lib/kit.js';
import { addBuilding } from '../lib/buildings.js';
import { addAsset, assetParts } from '../lib/assets.js';
import { lightSpec } from '../lib/lights.js';
import { mat } from '../lib/materials.js';
import { plasticChair, plasticStool, crate, trashBag, useAsset } from '../lib/small.js';
import { litter } from '../lib/print.js';
import { makeRng } from '../../core/math.js';
import { particles } from '../../render/index.js';
import { tinted, bowlGeometry } from './Food.js';

export * from './Food.js';

/** Thin steam over hot food: the smoke emitter with small puffs. h = height (m), puff = size at the top (m). */
export function steam(position, { radius = 0.04, h = 0.3, puff = 0.07, intensity = 0.2 } = {}) {
  const e = particles.emit('smoke', { position, radius, height: h, intensity, count: 26, color: 0xc9c6c0 }), m = e.object.material;
  m.vertexShader = m.vertexShader.replace('size = 0.04 + age * 0.45;', `size = ${(puff * 0.16).toFixed(4)} + age * ${puff.toFixed(4)};`).replace('(0.02 + hgt * 0.16)', `(${(puff * 0.12).toFixed(4)} + hgt * 0.13)`);
  return e;
}

const CZ = -2.05, TOP = 0.822, TY = 0.722, SHELF = 1.142, PI = Math.PI;
const POT = { x: -0.98, y: 1.15, z: -2.03, r: 0.226 };
const FAN = { x: 2.42, y: 0.62, z: -1.62, yaw: 0.25 };

function anchor(parent, name, x, y, z, yaw = 0) {
  const a = new THREE.Object3D();
  a.name = name;
  a.position.set(x, y, z);
  a.rotation.y = yaw;
  parent.add(a);
  return a;
}

export function createCongeeShop(opts = {}) {
  const seed = opts.seed ?? 3, rng = makeRng(seed * 19 + 4);
  const group = new THREE.Group();
  group.name = 'congeeShop';
  const k = new Kit(seed, { grime: 0.45, grimeH: 0.35, streak: 0.3, vary: 0.15 });
  addBuilding(k, 'congee');
  // ---- seats: small stools at both tables, the owner's chair on its mat
  const tables = [[-1.05, -0.05, 0.06], [1.75, -0.3, -0.1]];
  const spots = [[-1.05, 0.6, 0, 0], [-1.86, -0.12, -1.5, 1], [-0.3, -0.45, 2.6, 0], [1.62, 0.36, 0.1, 1], [2.55, -0.2, 1.7, 0]];
  const red = 0x9a3a2c, blue = 0x3f6386;
  for (const [x, z, yaw, c] of spots) plasticStool(k, { p: [x, 0.02, z], r: yaw + 0.2, color: c ? blue : red });
  plasticStool(k, { p: [2.75, 0.02, 0.75], r: 0.5, color: blue }); // two spare ones, stacked
  plasticStool(k, { p: [2.76, 0.075, 0.755], r: 0.62, color: red });
  plasticChair(k, { p: [1.62, 0.03, -1.3], r: 0.12, color: 0x7f9aa6 });
  k.details(() => {
    const A = (id, p, r = 0, o = {}) => addAsset(k, id, { p, r, w: false, ...o });
    const bowl = bowlGeometry(28);
    // crockery and food on the counter: one egg tray's worth in a bowl, a hand of ginger, crullers in a basket
    for (const [dx, dy, dz, r] of [[0, 0.018, 0, 0.3], [0.055, 0.02, 0.02, 1.9], [-0.05, 0.02, 0.03, 4], [0.01, 0.02, -0.055, 2.6], [0.005, 0.052, 0.0, 5.2]]) A('cg_egg', [0.16 + dx, TOP + dy, CZ - 0.13 + dz], r);
    A('cg_ginger', [0.36, TOP, CZ - 0.16], 0.7);
    A('cg_ginger', [0.42, TOP, CZ - 0.24], 3.4);
    useAsset(k, 'wooden_cutting_board', { p: [0.4, TOP, CZ - 0.18], r: 1.65 }, { fit: { w: 0.24 }, w: { grime: 0.2 } });
    useAsset(k, 'wicker_basket_02', { p: [-0.12, TOP, CZ - 0.18], r: 0.5 }, { fit: { w: 0.27 }, w: { grime: 0.2 } });
    for (let i = 0; i < 9; i++) k.at([-0.12 + (rng() - 0.5) * 0.12, TOP + 0.035 + (i > 4 ? 0.028 : 0) + rng() * 0.01, CZ - 0.18 + (rng() - 0.5) * 0.12], [0.25 * (rng() - 0.5), rng() * 6, (rng() - 0.5) * 0.5], null, () => A('cg_dough', [0, 0, 0]));
    // bowls: a stack by the pot, more on the shelf, one upside down
    for (let i = 0; i < 6; i++) k.add(mat('glaze'), bowl, { p: [-0.72 + (rng() - 0.5) * 0.006, TOP + i * 0.022, CZ + 0.235], r: rng() * 6 });
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5 - j; i++) k.add(mat('glaze'), bowl, { p: [-1.38 + j * 0.2, SHELF + i * 0.022, -3.81 + (j % 2) * 0.02], r: rng() * 6 });
    // the condiment jars: sugar, chilli flakes, chilli in vinegar, fish sauce (jars: tools/blender/buildings/congee.py)
    for (const [x, z, yaw] of [[-1.42, -0.1, 0.2], [1.62, -0.42, -0.3]]) k.at([x, TY + 0.0042, z], yaw, null, () => {
      A('cg_sugar', [-0.04, 0, -0.04], rng() * 6, { s: [1, 1.15, 1], color: 0xb4b0a6 });
      A('cg_chilli', [0.04, 0, -0.04], rng() * 6, { color: 0x9a8078 });
      A('cg_chilli', [-0.04, 0, 0.04], rng() * 6, { s: [0.99, 0.5, 0.99], color: 0x7a5a50 });
      k.add(mat('liquid'), lathe([[0, 0.014], [0.0291, 0.014], [0.0293, 0.036], [0.0286, 0.0353], [0, 0.0353]], 32), { p: [-0.04, 0, 0.04], color: 0x4a2208, w: false });
      k.add(mat('liquid'), lathe([[0, 0.006], [0.0285, 0.006], [0.0293, 0.012], [0.0293, 0.042], [0.0286, 0.0413], [0, 0.0413]], 32), { p: [0.04, 0, 0.04], color: 0x35180a, w: false });
    });
    // minced pork, rolled and waiting
    for (let i = 0; i < 15; i++) { const a = i * 2.4, r = 0.021 * Math.sqrt(i); A('cg_pork', [0.49 + Math.cos(a) * r * 0.95, TOP + 0.052 - r * 0.1, CZ + 0.2 + Math.sin(a) * r * 0.95], rng() * 6, { s: 0.0125 + rng() * 0.003, color: 0xe2b8ac }); }
    // spoons standing in the table's cup, white pepper, a second shaker
    for (const [x, z, n] of [[-0.7, -0.16, 5]]) for (let i = 0; i < n; i++) { const a = rng() * 6; k.at([x + Math.cos(a) * 0.012, TY + 0.082, z + Math.sin(a) * 0.012], [PI / 2 - 0.12 + rng() * 0.1, a, 0, 'YXZ'], null, () => A('cg_spoon', [0, 0, 0])); }
    A('cg_pepper', [-1.2, TY, -0.04], 1.2);
    A('cg_pepper', [1.48, TY, -0.18], 0.2);
    // radio on the shelf, gallons, gas bottle, washing-up tubs with bowls left in them, plate rack
    useAsset(k, 'portable_cassette_player', { p: [0.7, SHELF, -3.8], r: 0.2 }, { fit: { w: 0.3 }, w: { grime: 0.4, dust: 0.3 } });
    useAsset(k, 'small_lpg_tank', { p: [-1.72, 0.02, CZ - 0.25], r: 2.4 }, { fit: { h: 0.58 }, w: { grime: 0.5, streak: 0.4 } });
    for (let i = 0; i < 3; i++) useAsset(k, 'plastic_bottle_gallon', { p: [0.55 + i * 0.22, 0.29, CZ - 0.02 + (i % 2) * 0.06], r: rng() * 6 }, { fit: { h: 0.32 }, w: { grime: 0.3 } });
    useAsset(k, 'pot_enamel_01', { p: [-0.75, 0.29, CZ], r: 0.4 }, { fit: { h: 0.22 }, w: { grime: 0.4 } });
    useAsset(k, 'wicker_basket_01', { p: [-0.2, 0.29, CZ + 0.02], r: -0.3 }, { fit: { w: 0.36 }, w: { grime: 0.3 } });
    A('cg_basin', [-2.45, 0.02, -3.35], 0.4);
    A('cg_basin', [-2.42, 0.02, -2.72], 1.3);
    for (const [x, y, z, rx] of [[-2.5, 0.06, -2.76, 0.5], [-2.36, 0.07, -2.66, -0.7], [-2.44, 0.1, -2.7, 0.2]]) k.at([x, y, z], [rx, rng() * 6, 0.3], null, () => k.add(mat('glaze'), bowl, { p: [0, 0, 0] }));
    // fan on two crates blowing at the sleeper, cooler's crate, rubbish behind
    crate(k, { p: [FAN.x, 0.02, FAN.z], kind: 'plastic', color: 0x6a5648, r: 0.1 });
    crate(k, { p: [FAN.x, 0.32, FAN.z], kind: 'plastic', color: 0x52606a, r: 0.2 });
    crate(k, { p: [2.35, 0.02, CZ - 0.8], kind: 'plastic', color: 0x7a3a2c, r: 0.3 });
    A('cg_fan', [FAN.x, FAN.y, FAN.z], FAN.yaw + PI);
    trashBag(k, { p: [-2.75, 0.02, -1.9], s: 0.7 });
    litter(k, -1.0, 0.7, 0.8, { n: 4, y: 0.024, seed: seed + 41 });
  });
  group.add(k.build({ name: 'congeeShop', detailDistance: 34 }));

  const out = { object: group, tables: tables.map(([x, z, r], i) => anchor(group, 'table' + i, x, TY, z, r)), colliders: [] };
  out.customerSpots = spots.map(([x, z, yaw], i) => anchor(group, 'cust' + i, x, 0.46, z, yaw));
  out.seat = out.customerSpots[0]; // Ton's stool: he faces the counter and the lamp
  out.sleepSeat = anchor(group, 'sleepSeat', 1.62, 0.45, -1.28, PI + 0.12);
  out.vendorSpot = anchor(group, 'vendor', -0.62, 0.02, -2.78, PI);
  out.way = [[1.55, -1.75], [1.42, -2.75]].map(([x, z], i) => anchor(group, 'way' + i, x, 0.02, z)); // her way round the counter
  out.serveSpot = anchor(group, 'serve', -1.0, 0.02, -0.88, PI);
  out.counterAnchor = anchor(group, 'counter', -0.15, TOP, CZ + 0.3);
  out.bowlSpot = anchor(group, 'bowl', -1.05, TY, 0.1);
  out.cupSpot = anchor(group, 'cup', -0.86, TY, 0.06);
  out.coffeeSpot = anchor(group, 'coffee', -1.24, TY, 0.12);
  out.moneySpot = anchor(group, 'money', -0.82, TY, 0.17);
  out.washSpot = anchor(group, 'wash', -2.42, 0.2, -2.72);
  out.parking = anchor(group, 'parking', 0, 0.03, 4.6, PI / 2);
  out.steamAnchor = anchor(group, 'steam', POT.x, POT.y + 0.05, POT.z);
  out.fanAnchor = anchor(group, 'fan', FAN.x, FAN.y + 0.315, FAN.z, FAN.yaw + PI);
  out.lampAnchor = anchor(group, 'bulb', -0.42, 1.9, 0.12);
  out.lampAnchors = [out.lampAnchor];
  out.lights = [lightSpec('bulb', out.lampAnchor, { intensity: 7, distance: 15, priority: 3 })];
  out.lightSpec = out.lights[0];
  // the counter, the tables, the posts' cement feet, the crates, the back wall
  out.colliders.push(
    { x: -0.15, z: CZ, hx: 1.28, hz: 0.4, yaw: 0 }, { x: -1.05, z: -0.05, hx: 0.48, hz: 0.31, yaw: 0.06 }, { x: 1.75, z: -0.3, hx: 0.48, hz: 0.31, yaw: -0.1 },
    { x: 0, z: -4.0, hx: 3.0, hz: 0.12, yaw: 0 }, { x: -2.45, z: -3.05, hx: 0.3, hz: 0.6, yaw: 0 }, { x: 2.42, z: -1.6, hx: 0.3, hz: 0.25, yaw: 0 }, { x: 2.35, z: -2.85, hx: 0.3, hz: 0.25, yaw: 0 },
    ...[[-3, 1.45], [3, 1.45], [-3, -4.05], [3, -4.05]].map(([x, z]) => ({ x, z, r: 0.14 })),
    ...[-3.3, -2.35, 2.35, 3.3].map((x) => ({ x, z: 2.32, r: 0.26 })),
  );
  return out;
}

/** The moving parts, created near the player: the fan turning, porridge blistering in the pot, its steam. */
export function createShopLife(shop) {
  const g = new THREE.Group();
  g.name = 'congeeShopLife';
  shop.object.add(g);
  let blades = null, soup = null, t = 0;
  const b = assetParts('cg_fan_blades');
  if (b) {
    blades = new THREE.Group();
    const mesh = new THREE.Mesh(tinted(b[0].geo), b[0].mat);
    mesh.position.y = -0.176; // the asset stands on its lowest blade tip
    const hub = new THREE.Group();
    hub.add(mesh);
    blades.add(hub);
    blades.position.copy(shop.fanAnchor.position);
    blades.rotation.y = shop.fanAnchor.rotation.y;
    blades.translateX(0.049);
    blades.userData.hub = hub;
    g.add(blades);
  }
  const rice = assetParts('cg_rice');
  if (rice) {
    const N = 40, M = 12, pos = [0, 0, 0], uv = [0, 0], idx = [];
    for (let i = 1; i <= M; i++) for (let j = 0; j < N; j++) { const a = (j / N) * PI * 2, r = (i / M) * POT.r; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); uv.push(Math.cos(a) * r * 7, Math.sin(a) * r * 7); }
    for (let j = 0; j < N; j++) { idx.push(0, 1 + ((j + 1) % N), 1 + j); for (let i = 0; i < M - 1; i++) { const p = 1 + i * N + j, q = 1 + i * N + ((j + 1) % N); idx.push(p, q, p + N, q, q + N, p + N); } }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.78), 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    soup = new THREE.Mesh(geo, rice[0].mat);
    soup.position.set(POT.x, POT.y, POT.z);
    soup.receiveShadow = true;
    g.add(soup);
  }
  shop.object.updateWorldMatrix(true, true);
  const at = shop.steamAnchor.getWorldPosition(new THREE.Vector3());
  const vapour = steam(at, { radius: 0.24, h: 0.75, puff: 0.24, intensity: 0.4 });
  // slow blisters: a few domes that swell and sink
  const bl = Array.from({ length: 5 }, (_, i) => ({ x: 0, z: 0, p: i * 0.7, w: 0.6 + i * 0.13 }));
  return {
    object: g,
    update(dt) {
      if (!(dt > 0)) return;
      t += dt;
      if (blades) blades.userData.hub.rotation.x += dt * (13 + Math.sin(t * 0.7));
      if (!soup) return;
      const P = soup.geometry.attributes.position;
      for (const q of bl) { q.p += dt * q.w; if (q.p > 2) { q.p = 0; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.17; q.x = Math.cos(a) * r; q.z = Math.sin(a) * r; } }
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i);
        let y = 0;
        for (const q of bl) { const d2 = ((x - q.x) ** 2 + (z - q.z) ** 2) / 0.0011; if (d2 < 6) y += Math.exp(-d2) * 0.011 * (q.p < 1.6 ? Math.sin((q.p / 1.6) * 1.9) : Math.max(0, 0.6 - (q.p - 1.6) * 3)); }
        P.setY(i, y);
      }
      P.needsUpdate = true;
      soup.geometry.computeVertexNormals();
    },
    dispose() {
      vapour.dispose();
      soup?.geometry.dispose();
      g.removeFromParent();
    },
  };
}
