// Roadside set pieces: noodle stall, bridge, guardrail, sign posts, convex traffic mirror,
// accident memorial, ghost (mist) gate, village stop.
import * as THREE from 'three';
import { Kit, bevelBox, bbox, lathe, cyl, tube, torus, sphere, quad, extrude, sweep, smoothPath, sagCurve, blob, steelSection, makeRng, noise } from './lib/kit.js';
import { mat, glowMat, signMat, signInfo, texMat, photoTex, nightEnvTex, stainTex, crackTex, noticeTex } from './lib/materials.js';
import { lightSpec } from './lib/lights.js';
import { hasBuilding, addBuilding, mutedKit, photo } from './lib/buildings.js';
import { paintedMaterial } from '../render/index.js';
import {
  G, PAL, bottle, can, cup, bowl, plate, plasticChair, plasticStool, foldTable, candle, incensePot, garland, flowerString, fruitPlate, zebras,
  dancers, wreath, shoes, helmet, hangingBulb, lantern, crate, trashBag, coil, mossCap, forkPlank, useAsset,
} from './lib/small.js';
import { brokenScooter } from './dressing.js';
import { chineseRoof, thaiRoofTier } from './shrines.js';
import { posterStack, litter, card, findPrint, missingPoster, snackBag, noodleCup, jossPaper } from './lib/print.js';
import { hangCloth } from './lib/cloth.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function anchor(parent, name, x, y, z, yaw = 0) {
  const a = new THREE.Object3D();
  a.name = name;
  a.position.set(x, y, z);
  a.rotation.y = yaw;
  parent.add(a);
  return a;
}

// ===========================================================================
// Noodle stall
// ===========================================================================
function condimentCaddy(k, p, r = 0) {
  k.at(p, r, null, () => {
    k.add(mat('galv'), G('caddy', () => bbox(0.26, 0.02, 0.18, 0.004, 0.1)), { color: 0xb0b0a8, w: false });
    k.add(mat('galv'), G('caddyH', () => torus(0.05, 0.005, 3, 10, Math.PI)), { p: [0, 0.12, 0], color: 0xb0b0a8, w: false });
    k.add(mat('galv'), G('caddyP', () => cyl(0.005, 0.005, 0.12, 4, 0)), { p: [0, 0.02, 0], color: 0xb0b0a8, w: false });
    const cols = [0xb02a14, 0xe8e4d8, 0x6a3a14, 0xd8d0a0];
    let i = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.add(mat('glass_bottle'), G('cjar', () => cyl(0.032, 0.03, 0.075, 10, 0.004)), { p: [sx * 0.065, 0.02, sz * 0.045], color: cols[i], w: false });
      k.add(mat('galv'), G('cjarlid', () => cyl(0.033, 0.033, 0.01, 10, 0.002)), { p: [sx * 0.065, 0.095, sz * 0.045], color: 0xa8a8a0, w: false });
      i++;
    }
  });
}

/**
 * Night noodle stall (ก๋วยเตี๋ยวเรือ cart, tarp roof, tables, stools, hanging bulbs).
 * -> { object, vendorSpot, customerSpots, counterAnchor, lampAnchor, lampAnchors, steamAnchor,
 *      tables: Object3D[], lights, colliders }
 */
export function createNoodleStall(opts = {}) {
  const seed = opts.seed ?? 3;
  const rng = makeRng(seed * 19 + 4);
  const group = new THREE.Group();
  group.name = 'noodleStall';
  const k = new Kit(seed, { grime: 0.55, grimeH: 0.5, streak: 0.4, vary: 0.2, mossLow: 0.2 });
  const out = { object: group, customerSpots: [], tables: [], lights: [], lampAnchors: [], colliders: [] };
  // modelled stall (tools/blender/buildings/salas.py) when loaded, else the procedural one
  const M = hasBuilding('noodle'), kp = M ? mutedKit(k) : k;
  if (M) addBuilding(k, 'noodle');
  // packed-dirt + old concrete pad
  kp.add(mat('concrete'), bbox(6.2, 0.05, 5.0, 0.02, 0.6), { p: [0, -0.03, 0.2], color: 0x7a766c, jitter: 0.004, w: { grime: 0.2, moss: 0.3, dust: 0.3 } });
  const stm = texMat('stain_noodle', () => stainTex(seed, '30,24,16'), { transparent: true, decal: true });
  for (let i = 0; i < 3; i++) kp.add(stm, G('nstain', () => quad(1.6, 1.6)), { p: [(rng() - 0.5) * 4, 0.025, (rng() - 0.5) * 3], r: [-Math.PI / 2, 0, rng() * 6], color: 0xffffff, uv: 'keep', w: false });
  // ---- the cart ----------------------------------------------------------------------
  const cz = -1.1;
  k.at([-0.4, 0, cz], 0, null, () => {
    // body: stainless counter on a wooden cabinet
    kp.add(mat('wood'), bbox(1.7, 0.72, 0.72, 0.015, 0.25), { p: [0, 0.12, 0], color: 0x7a3a24, w: { grime: 0.6, grimeH: 0.4, ground: 0.12, streak: 0.4 }, colorFn: (p, n, c, lp) => { if (n.z > 0.5 && (Math.abs(lp.y - 0.36) < 0.02 || Math.abs(lp.x) < 0.01)) c.multiplyScalar(0.4); } });
    kp.add(mat('galv'), bbox(1.78, 0.03, 0.78, 0.006, 0.3), { p: [0, 0.84, 0], color: 0xc0c0b8, w: { grime: 0, dust: 0.2 } });
    // wheels (two bicycle-like + a small front castor)
    for (const sx of [-1, 1]) {
      kp.add(mat('rubber'), G('cartwheel', () => torus(0.26, 0.022, 5, 22).rotateY(Math.PI / 2)), { p: [sx * 0.6, 0.27, -0.42], color: 0x1a1a1a, w: false });
      for (let i = 0; i < 8; i++) kp.add(mat('galv'), G('spoke', () => cyl(0.003, 0.003, 0.5, 3, 0).translate(0, -0.25, 0)), { p: [sx * 0.6, 0.27, -0.42], r: [(i / 8) * Math.PI, 0, 0], color: 0x9a9a94, w: false });
    }
    // glass display case
    k.at([0.2, 0.87, 0.0], null, null, () => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) kp.add(mat('galv'), G('casepost', () => bbox(0.02, 0.62, 0.02, 0.003, 0.2)), { p: [sx * 0.6, 0, sz * 0.3], color: 0xc8c8c0, w: false });
      kp.add(mat('galv'), bbox(1.24, 0.03, 0.64, 0.004, 0.2), { p: [0, 0.62, 0], color: 0xc8c8c0, w: false });
      kp.add(mat('glass'), G('caseglassF', () => quad(1.18, 0.6)), { p: [0, 0.31, 0.31], color: 0xc8d8d0, uv: 'keep', w: false });
      kp.add(mat('glass'), G('caseglassS', () => quad(0.6, 0.6)), { p: [0.61, 0.31, 0], r: [0, Math.PI / 2, 0], color: 0xc8d8d0, uv: 'keep', w: false });
      kp.add(mat('glass'), G('caseglassS', () => quad(0.6, 0.6)), { p: [-0.61, 0.31, 0], r: [0, Math.PI / 2, 0], color: 0xc8d8d0, uv: 'keep', w: false });
      kp.add(mat('galv'), bbox(1.18, 0.015, 0.58, 0.003, 0.2), { p: [0, 0.3, 0], color: 0xb8b8b0, w: false });
      k.details(() => {
        // noodles (pale tangles), meatballs, greens, sliced pork, bean sprouts
        for (let i = 0; i < 4; i++) k.add(mat('flower'), G('noodlenest', () => sphere(0.07, 8, 6).scale(1, 0.45, 0.8)), { p: [-0.42 + i * 0.12, 0.03, 0.05], color: i % 2 ? 0xe8d890 : 0xf0ecd8, jitter: 0.012, jitterFreq: 40, w: false });
        for (let i = 0; i < 14; i++) k.add(mat('ceramic'), G('meatball', () => sphere(0.016, 6, 5)), { p: [0.1 + (rng() - 0.5) * 0.2, 0.03 + rng() * 0.02, (rng() - 0.5) * 0.25], color: 0x9a7a60, w: false });
        for (let i = 0; i < 6; i++) k.add(mat('flower'), G('greens', () => sphere(0.04, 6, 4).scale(1, 0.5, 1)), { p: [0.35 + (rng() - 0.5) * 0.15, 0.32 + 0.03, (rng() - 0.5) * 0.3], color: 0x3a7a2a, jitter: 0.012, jitterFreq: 50, w: false });
        k.add(mat('ceramic'), G('porkplate', () => bbox(0.2, 0.02, 0.14, 0.01, 0.1)), { p: [-0.25, 0.33, 0], color: 0xa83a2a, w: false });
        for (let i = 0; i < 5; i++) bowl(k, { p: [-0.45, 0.32 + i * 0.035, -0.1], rad: 0.07, color: 0xe8e2d0 });
      });
    });
    // boiling pot on the burner (right end)
    kp.add(mat('metal'), G('burner', () => cyl(0.2, 0.22, 0.12, 14, 0.01)), { p: [-0.55, 0.87, 0.05], color: 0x2a2a2a, w: false });
    kp.add(mat('galv'), G('noodlepot', () => cyl(0.24, 0.24, 0.42, 18, 0.01, 3)), { p: [-0.55, 0.99, 0.05], color: 0xc8c8c0, w: { grime: 0.2, grimeH: 0.15, ground: 0.99, streak: 0.4, streakColor: 0x6a5030 } });
    kp.add(mat('galv'), G('potrim', () => torus(0.24, 0.012, 4, 22)), { p: [-0.55, 1.41, 0.05], r: [Math.PI / 2, 0, 0], color: 0xb8b8b0, w: false });
    kp.add(mat('galv'), G('potlid', () => lathe([[0, 0.04], [0.12, 0.03], [0.24, 0.0], [0.25, -0.01]], 16)), { p: [-0.55, 1.47, -0.15], r: [-0.7, 0, 0], color: 0xb8b8b0, w: false });
    kp.add(mat('ceramic'), G('broth', () => cyl(0.225, 0.225, 0.005, 18, 0)), { p: [-0.55, 1.36, 0.05], color: 0x4a2a14, w: false });
    kp.add(mat('galv'), tube([V(0, 0, 0), V(0.05, 0.2, 0.05), V(0.1, 0.38, 0.1)], 0.007, 4), { p: [-0.4, 1.3, 0.1], color: 0xa8a8a0, w: false }); // ladle
    // LPG tank under the cart
    if (!useAsset(k, 'small_lpg_tank', { p: [-1.08, 0, 0.15], r: 2.4 }, { fit: { h: 0.58 }, w: { grime: 0.5, streak: 0.4 } })) k.add(mat('metal'), G('lpg', () => cyl(0.16, 0.16, 0.55, 14, 0.06, 2)), { p: [-1.05, 0, 0.15], color: 0xb02a1a, w: { grime: 0.6, streak: 0.5 } });
    k.add(mat('dark'), tube(smoothPath([V(-1.05, 0.58, 0.15), V(-0.95, 0.75, 0.25), V(-0.75, 0.8, 0.2), V(-0.62, 0.9, 0.1)], 8), 0.008, 4), { color: 0x1a1a1a, w: false });
    // dish rack + cooler + water bucket at the side
    k.add(mat('plastic'), G('cooler', () => bbox(0.6, 0.42, 0.4, 0.03, 0.1)), { p: [1.25, 0, -0.1], r: 0.2, color: 0x2a5a9a, w: { grime: 0.5 } });
    k.add(mat('plastic'), G('coolerlid', () => bbox(0.62, 0.06, 0.42, 0.02, 0.1)), { p: [1.25, 0.42, -0.1], r: 0.2, color: 0xe8e4dc, w: { grime: 0.2 } });
  });
  out.vendorSpot = anchor(group, 'vendor', -0.4, 0, cz - 0.75, 0);
  out.counterAnchor = anchor(group, 'counter', -0.2, 0.88, cz + 0.3);
  out.steamAnchor = anchor(group, 'steam', -0.95, 1.45, cz + 0.05);
  out.colliders.push({ x: -0.4, z: cz, hx: 0.95, hz: 0.45, yaw: 0 });
  // ---- tarp roof on bamboo/steel poles, hanging bulbs -----------------------------------------
  const tw = 5.6, td = 4.4, th = 2.45;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    kp.add(mat('galv'), G('tarppole', () => cyl(0.025, 0.025, th + 0.1, 6, 0.003)), { p: [sx * tw / 2, 0, 0.1 + sz * td / 2], r: [sz * 0.03, 0, -sx * 0.02], color: 0x8a8a84, w: { grime: 0.6, grimeH: 0.6 } });
    out.colliders.push({ x: sx * tw / 2, z: 0.1 + sz * td / 2, r: 0.06 });
  }
  const tarp = bevelBox(tw + 0.3, 0.01, td + 0.3, 0.003, 0.25);
  kp.add(mat('cloth_static'), tarp, {
    p: [0, th + 0.08, 0.1], color: 0x2a5a8a, w: { grime: 0, vary: 0.25, streak: 0 },
    deform: (p) => { const u = p.x / ((tw + 0.3) / 2), v = p.z / ((td + 0.3) / 2); p.y += 0.25 * (1 - v * v) * 0.6 - 0.12 * (1 - u * u) * (1 - v * v) + Math.sin(p.x * 3) * 0.015; },
    colorFn: (p, n, c, lp) => { if (Math.abs(lp.z) > (td + 0.3) / 2 - 0.15) c.multiplyScalar(0.8); if (noise.noise2D(lp.x * 2, lp.z * 2) > 0.5) c.lerp(_fade, 0.4); },
  });
  for (const sz of [-1, 1]) kp.add(mat('galv'), bbox(tw, 0.03, 0.03, 0.004, 0.4), { p: [0, th, 0.1 + sz * td / 2], color: 0x8a8a84, w: false });
  kp.add(mat('galv'), bbox(0.03, 0.03, td, 0.004, 0.4), { p: [0, th + 0.1, 0.1], color: 0x8a8a84, w: false });
  const bulbs = [[-1.6, 0.1], [0.4, -0.9], [1.6, 0.9]];
  bulbs.forEach(([x, z], i) => {
    const L = 0.45 + rng() * 0.25;
    hangingBulb(k, { p: [x, th + 0.08, z], len: L });
    const a = anchor(group, 'bulb' + i, x, th + 0.08 - L - 0.12, z);
    out.lampAnchors.push(a);
    out.lights.push(lightSpec('bulb', a, { intensity: 5 }));
  });
  // power cord running along the tarp frame
  k.add(mat('dark'), tube(smoothPath([V(-tw / 2, th - 0.05, 0.1 - td / 2), V(-1.6, th + 0.05, 0.1), V(0.4, th + 0.06, -0.9), V(1.6, th + 0.06, 0.9), V(tw / 2, th - 0.1, 0.1 + td / 2)], 30), 0.005, 3), { color: 0x151515, w: false });
  out.lampAnchor = out.lampAnchors[1];
  out.lightSpec = out.lights[1];
  // ---- tables + stools + condiments -----------------------------------------------------------
  const tables = [[-1.3, 1.0, 0.1], [1.2, 1.2, -0.15]];
  tables.forEach(([x, z, r], ti) => {
    foldTable(k, { p: [x, 0, z], r, w: 0.9, d: 0.6, h: 0.68, color: ti ? 0xd8a8a0 : 0xa8c8b8, top: 'plastic' });
    out.tables.push(anchor(group, 'table' + ti, x, 0.69, z, r));
    out.colliders.push({ x, z, hx: 0.48, hz: 0.33, yaw: r });
    k.details(() => {
      condimentCaddy(k, [x + 0.15, 0.68, z - 0.05], r);
      k.add(mat('plastic'), G('chopcup', () => cyl(0.04, 0.035, 0.12, 10, 0.004)), { p: [x - 0.2, 0.68, z - 0.12], color: 0xd0c8b0, w: false });
      for (let i = 0; i < 10; i++) k.add(mat('wood'), G('chopstick', () => cyl(0.003, 0.004, 0.22, 3, 0)), { p: [x - 0.2 + (rng() - 0.5) * 0.04, 0.7, z - 0.12 + (rng() - 0.5) * 0.04], r: [(rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3], color: 0xd8c8a0, w: false });
      // napkin box: a thin plastic lid over the tray, two sheets pulled half out of the slot
      k.at([x - 0.05, 0.68, z + 0.15], r + 0.2, null, () => {
        k.add(mat('plastic'), G('napkins', () => bbox(0.14, 0.055, 0.1, 0.012, 0.03)), { color: 0x9a4a56, w: { grime: 0.5, grimeH: 0.03, vary: 0.2 } });
        k.add(mat('plastic'), G('napkinlid', () => bbox(0.146, 0.022, 0.106, 0.01, 0.03)), { p: [0, 0.056, 0], color: 0x8a3e4a, w: { dust: 0.4, vary: 0.2 } });
        for (const s of [0, 1]) k.add(mat('cloth_static'), G('napkinsheet' + s, () => { const g = quad(0.085, 0.05, 8, 5); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const px = p.getX(i), t = p.getY(i) / 0.05 + 0.5; p.setZ(i, (s ? -1 : 1) * t * t * 0.022 + Math.sin(px * 90 + s * 2) * 0.006 * t); p.setX(i, px * (0.55 + 0.45 * t)); } g.computeVertexNormals(); return g; }), { p: [0.004, 0.096, 0], color: 0xd8cfc4, uv: 'keep', w: false });
      });
      if (ti === 0) {
        bowl(k, { p: [x - 0.25, 0.68, z + 0.12], rad: 0.08, color: 0xe8e0d0 });
        k.add(mat('ceramic'), G('soup', () => cyl(0.07, 0.07, 0.004, 12, 0)), { p: [x - 0.25, 0.73, z + 0.12], color: 0x5a2a14, w: false });
        cup(k, { p: [x + 0.32, 0.68, z + 0.15], color: 0xc8d0d0 });
      }
    });
    const ns = 3 + (ti % 2);
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * Math.PI * 2 + 0.4 + r;
      const sx = x + Math.cos(a) * 0.62, sz = z + Math.sin(a) * 0.48;
      // the second table has old round metal stools (CC0 model when loaded)
      if (!(ti === 1 && useAsset(k, 'metal_stool_02', { p: [sx, 0, sz], r: a * 1.7 }, { fit: { h: 0.46 }, w: { grime: 0.45, dust: 0.2 } }))) plasticStool(k, { p: [sx, 0, sz], color: i % 2 ? PAL.chairRed : PAL.chairBlue });
      out.customerSpots.push(anchor(group, 'cust' + ti + '_' + i, sx, 0.44, sz, Math.atan2(sx - x, sz - z)));
    }
  });
  // ---- packaging + printed matter: snack strips hanging from the frame, noodle cups stacked on
  //      the case, drinks on the tables, receipts / wrappers / napkins under the tables -----------
  k.details(() => {
    const zb = 0.1 - td / 2 + 0.05;
    for (const [sx, n] of [[0.95, 5], [1.22, 4]]) {
      k.add(mat('plastic'), G('snackstrip:' + n, () => quad(0.035, n * 0.19 + 0.08, 1, 4).translate(0, -(n * 0.19 + 0.08) / 2, 0)), { p: [sx, th - 0.02, zb], color: 0xd8d0c0, uv: 'keep', w: false });
      for (let i = 0; i < n; i++) snackBag(k, { p: [sx, th - 0.22 - i * 0.19, zb + 0.02], r: [0.06 * (i % 2 ? 1 : -1), (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.12], w: 0.13, seed: seed * 13 + i + Math.round(sx * 10) });
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3 - (i % 2); j++) noodleCup(k, { p: [-0.25 + i * 0.11, 1.52 + j * 0.1, cz + (i % 2 ? 0.06 : -0.05)], r: rng() * 6, seed: i });
    tables.forEach(([x, z], ti) => {
      bottle(k, { p: [x + 0.3, 0.68, z - 0.18], kind: ti ? 'water' : 'soda', straw: !ti, labelYaw: rng() * 6 });
      if (!ti) bottle(k, { p: [x + 0.38, 0.68, z - 0.05], kind: 'beer', labelYaw: rng() * 6 });
      litter(k, x, z, 0.85, { n: 6, y: 0, seed: seed * 3 + ti });
    });
    litter(k, -0.4, cz + 0.9, 1.0, { n: 5, y: 0, seed: seed + 41 });
    // a price sticker sheet + lottery stub taped to the cooler lid
    const st = findPrint([['sticker']], rng);
    if (st) card(k, st.kind, st.opts, { p: [1.25 + Math.sin(0.2) * 0.1, 0.481, -0.1 + Math.cos(0.2) * 0.1], r: [-Math.PI / 2, 0, 0.2 + 0.3, 'XYZ'], scale: 1.4, curl: 0.004, seed: 3 });
  });
  // ---- clutter: crates, trash bag, bucket, broom, a sleeping dog's mat ----------------------------
  k.details(() => {
    crate(k, { p: [2.4, 0, -1.6], kind: 'plastic', color: 0xa82a1a, r: 0.3 });
    crate(k, { p: [2.4, 0.3, -1.6], kind: 'plastic', color: 0x2a6a3a, r: 0.1, alt: true });
    trashBag(k, { p: [-2.6, 0, -1.5], s: 0.7 });
    k.add(mat('plastic'), G('bucketN', () => lathe([[0, 0], [0.13, 0], [0.15, 0.28], [0.145, 0.28], [0.125, 0.01], [0, 0.01]], 14)), { p: [-1.75, 0, -1.4], color: 0x2a8a9a, w: { grime: 0.5 } });
    k.add(mat('cloth_static'), G('dogmat', () => bevelBox(0.7, 0.03, 0.5, 0.015, 0.1)), { p: [2.3, 0, 0.6], r: 0.3, color: 0x6a5a48, jitter: 0.01, jitterFreq: 12, w: { grime: 0.4 } });
    // prep: cutting board + limes on the counter end, an enamel pot, drinking-water gallons
    k.at([-0.4, 0, cz], 0, null, () => {
      useAsset(k, 'wooden_cutting_board', { p: [0.72, 0.87, 0.18], r: 0.2 }, { fit: { w: 0.32 }, w: { grime: 0.2 } });
      for (let i = 0; i < 4; i++) useAsset(k, 'food_lime_01', { p: [0.68 + (rng() - 0.5) * 0.12, 0.9, 0.12 + (rng() - 0.5) * 0.08], r: rng() * 6 }, { w: false });
      useAsset(k, 'pot_enamel_01', { p: [1.0, 0.0, -0.58], r: 0.4 }, { fit: { h: 0.22 }, w: { grime: 0.4 } });
      for (let i = 0; i < 2; i++) useAsset(k, 'plastic_bottle_gallon', { p: [-1.35 + i * 0.28, 0, -0.35], r: rng() * 6 }, { fit: { h: 0.32 }, w: { grime: 0.3 } });
    });
    // wicker baskets of greens / limes on a crate, a big glazed pot of pickled chillies
    useAsset(k, 'wicker_basket_02', { p: [2.4, 0.6, -1.6], r: 0.5 }, { fit: { w: 0.4 }, w: { grime: 0.2 } });
    useAsset(k, 'wicker_basket_01', { p: [0.95, 0.0, -1.75], r: -0.3 }, { fit: { w: 0.42 }, w: { grime: 0.3 } });
    useAsset(k, 'ceramic_pot', { p: [-2.2, 0, -0.8], r: 1.1 }, { fit: { h: 0.42 }, w: { grime: 0.4, moss: 0.2 } });
  });
  group.add(k.build({ name: 'noodleStall', detailDistance: 40 }));
  return out;
}
const _fade = new THREE.Color(0x8aa0b0);

// ===========================================================================
// Bridge
// ===========================================================================
/**
 * Mossy old concrete bridge. Deck runs along local Z (length) and is `width` wide in X;
 * the deck top is at y=0 (the world's road surface lies on it). Place at the road centre
 * with yaw = travel yaw. opts {width=7.4, length=26, depth=3.6 (to the creek bed), seed, broken=true}
 * -> { object, colliders, deckY:0, railAnchors, nameAnchor }
 */
export function createBridge(opts = {}) {
  const seed = opts.seed ?? 4;
  const rng = makeRng(seed * 23 + 2);
  const W = opts.width ?? 7.4, L = opts.length ?? 26, Dp = opts.depth ?? 3.6;
  const group = new THREE.Group();
  group.name = 'bridge';
  const k = new Kit(seed, { grime: 0.0, moss: 0.65, mossLow: 0.0, streak: 0.7, streakColor: 0x2a2a1e, vary: 0.22 });
  const out = { object: group, colliders: [], railAnchors: [], deckY: 0 };
  // deck slab + edge beams
  k.add(mat('concrete'), bbox(W + 0.6, 0.55, L, 0.04, [0.5, 0.3, 0.6]), { p: [0, -0.6, 0], color: 0x7a766a, w: { streak: 0.9, moss: 0.3, cavity: 0.4 } });
  // kerbs / walkways
  for (const s of [-1, 1]) {
    k.add(mat('concrete'), bbox(0.6, 0.22, L, 0.03, [0.3, 0.3, 0.5]), { p: [s * (W / 2 - 0.0), -0.05, 0], color: 0x86827a, jitter: 0.004, w: { moss: 0.7, grime: 0, streak: 0.4 }, colorFn: (p, n, c, lp) => { if (n.y < 0.5 && Math.abs(lp.z % 4) < 0.04) c.multiplyScalar(0.6); } });
  }
  // railings: posts every 2 m + two rails, some broken
  const nP = Math.floor(L / 2);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.12);
    for (let i = 0; i <= nP; i++) {
      const z = -L / 2 + (i * L) / nP;
      const missing = !(opts.broken === false) && rng() < 0.06 && i > 0 && i < nP;
      if (missing) {
        k.add(mat('concrete'), G('stump', () => bbox(0.2, 0.25, 0.2, 0.02, 0.1)), { p: [x, 0.17, z], color: 0x9a968a, jitter: 0.02, jitterFreq: 10 });
        continue;
      }
      const end = i === 0 || i === nP;
      k.add(mat('concrete'), G(end ? 'bpostE' : 'bpost', () => bbox(end ? 0.32 : 0.2, end ? 1.2 : 0.95, end ? 0.32 : 0.2, 0.025, 0.2)), {
        p: [x, 0.17, z], r: [(rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.04], color: 0x7a766c, jitter: 0.006, jitterFreq: 6,
        w: { ground: 0.17, grime: 0.6, grimeH: 0.5, mossLow: 0.9, mossH: 0.6, moss: 0.95, streak: 0.7 },
        colorFn: end ? (p, n, c, lp) => { if (Math.floor((lp.y + lp.x * 0.5) / 0.2) % 2 === 0) c.multiplyScalar(0.18); } : null,
      });
    }
    for (const ry of [0.55, 0.95]) {
      // rail segments (one broken & sagging)
      const brokenSeg = Math.floor(rng() * nP);
      for (let i = 0; i < nP; i++) {
        const z0 = -L / 2 + (i * L) / nP, z1 = -L / 2 + ((i + 1) * L) / nP;
        if (ry > 0.9 && i === brokenSeg && opts.broken !== false) {
          k.add(mat('concrete'), G('railhalf', () => bbox(0.12, 0.12, (z1 - z0) * 0.45, 0.02, 0.2)), { p: [x, ry - 0.06 + 0.17, z0 + (z1 - z0) * 0.25], r: [0.4, 0, 0], color: 0xa8a498, jitter: 0.01, jitterFreq: 12 });
          continue;
        }
        k.add(mat('concrete'), G('railseg:' + (z1 - z0).toFixed(2), () => bbox(0.13, 0.12, z1 - z0, 0.02, [0.2, 0.2, 0.3])), { p: [x, ry - 0.06 + 0.17, (z0 + z1) / 2], color: 0x767268, jitter: 0.005, jitterFreq: 5, w: { moss: 1.0, grime: 0, streak: 0.8, cavity: 0.4 } });
        if (ry > 0.9 && rng() < 0.55) mossCap(k, 0.15, (z1 - z0) * (0.4 + rng() * 0.5), { p: [x, ry + 0.17 + 0.06, (z0 + z1) / 2 + (rng() - 0.5) * 0.4], seed: i * 7 + s });
      }
    }
    out.colliders.push({ x, z: 0, hx: 0.15, hz: L / 2, yaw: 0 });
    out.railAnchors.push(anchor(group, 'rail' + s, x, 1.1, 0));
  }
  // moss cushions on the kerbs
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) mossCap(k, 0.45, 0.6 + rng() * 2.5, { p: [s * W / 2, 0.17, -L / 2 + rng() * L], seed: i * 3 + s * 11 });
  // name plate on the first end post
  // name plaque on the first end post, facing the oncoming traffic (+Z)
  k.add(mat('concrete'), G('bplaque', () => bbox(0.74, 0.27, 0.06, 0.01, 0.2)), { p: [-(W / 2 + 0.12), 1.06, L / 2 + 0.17], r: [-0.08, 0, 0], color: 0x9a968a, w: { moss: 0.6, streak: 0.6 } });
  k.add(signMat('shop_sign', { th: 'สะพานห้วยเงียบ', en: 'Huai Ngiap Bridge' }), G('bridgeplate', () => quad(0.68, 0.213)), { p: [-(W / 2 + 0.12), 1.195, L / 2 + 0.2 + 0.012], r: [-0.08, 0, 0], color: 0xc8c0a8, uv: 'keep', w: { vary: 0.3, streak: 0.4 } });
  out.nameAnchor = anchor(group, 'name', -(W / 2 + 0.12), 1.2, L / 2 + 0.25);
  // piers + abutments
  for (const z of [-L / 6, L / 6]) {
    k.add(mat('concrete'), bbox(W - 0.6, Dp, 0.7, 0.05, 0.5), { p: [0, -Dp - 0.6, z], color: 0x8a867a, w: { ground: -Dp - 0.6, mossLow: 0.9, mossH: 1.2, moss: 0.6, streak: 0.9, grime: 0.7, grimeH: 0.8 } });
    k.add(mat('concrete'), bbox(W + 0.2, 0.4, 0.9, 0.04, 0.4), { p: [0, -1.0, z], color: 0x928e82, w: { streak: 0.8 } });
  }
  for (const s of [-1, 1]) {
    k.add(mat('stone'), bbox(W + 1.6, Dp + 0.4, 1.2, 0.05, 0.5), { p: [0, -Dp - 0.6, s * (L / 2 + 0.2)], color: 0x7a766a, jitter: 0.03, jitterFreq: 2, w: { ground: -Dp - 0.6, mossLow: 0.9, mossH: 1.5, moss: 0.8 } });
  }
  // drain spouts with rust/algae streaks below
  for (let i = 0; i < 6; i++) {
    const z = -L / 2 + 2 + i * ((L - 4) / 5);
    for (const s of [-1, 1]) k.add(mat('galv'), G('spout2', () => cyl(0.04, 0.04, 0.25, 6, 0.004).rotateZ(Math.PI / 2)), { p: [s * (W / 2 + 0.3), -0.45, z], s: [s, 1, 1], color: 0x5a4a3a, w: false });
  }
  // dangling vines / roots from the deck edge (simple strands)
  for (let i = 0; i < 14; i++) {
    const s = rng() < 0.5 ? -1 : 1, z = (rng() - 0.5) * L;
    const len = 0.6 + rng() * 1.8;
    k.add(mat('flower'), tube(smoothPath([V(s * (W / 2 + 0.3), -0.35, z), V(s * (W / 2 + 0.36), -0.35 - len * 0.5, z + 0.05), V(s * (W / 2 + 0.34), -0.35 - len, z + 0.1)], 6), (t) => 0.012 * (1 - t * 0.6), 3), { color: 0x2a4a1e, w: false });
  }
  group.add(k.build({ name: 'bridge' }));
  return out;
}

// ===========================================================================
// Guardrail (W-beam)
// ===========================================================================
const WBEAM = (() => {
  const prof = [];
  // W-beam: two crests, 0.31 m tall, ~0.08 deep (front face x>0), closed thin profile
  const pts = [[0, -0.155], [0.035, -0.135], [0.07, -0.095], [0.075, -0.075], [0.045, -0.03], [0.025, 0], [0.045, 0.03], [0.075, 0.075], [0.07, 0.095], [0.035, 0.135], [0, 0.155]];
  for (const p of pts) prof.push(p);
  for (let i = pts.length - 1; i >= 0; i--) prof.push([pts[i][0] - 0.006, pts[i][1]]);
  return prof;
})();
/**
 * Guardrail along points (Vector3[], world or common space, in order).
 * opts {delineators=true, damaged=false, seed, postSpacing=4, height=0.72, faceSide=+1
 *   (+1: the beam faces the RIGHT of the polyline direction, i.e. the road is on the right),
 *   lampEvery=2 (posts per delineator lamp)}
 * -> { object, lampAnchors: Object3D[], lights, colliders (in the points' space) }
 */
export function createGuardrail(points, opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed * 41 + 3);
  const group = new THREE.Group();
  group.name = 'guardrail';
  const out = { object: group, lampAnchors: [], lights: [], colliders: [] };
  if (!points || points.length < 2) return out;
  const fs = opts.faceSide ?? 1;
  const H = opts.height ?? 0.72;
  const k = new Kit(seed, { grime: 0.5, grimeH: 0.4, mossLow: 0.6, mossH: 0.35, streak: 0.5, streakColor: 0x6a3a18, vary: 0.2 });
  // resample polyline every ~0.5 m
  const path = [];
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = cum[cum.length - 1];
  const at = (s, outv = new THREE.Vector3()) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return outv.lerpVectors(points[i - 1], points[i], Math.min(1, Math.max(0, t)));
  };
  const n = Math.max(2, Math.ceil(total / 0.5));
  const dentS = opts.damaged ? total * (0.3 + rng() * 0.4) : -100;
  const side = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const sideAt = (s) => {
    const a = at(Math.max(0, s - 0.3)), b = at(Math.min(total, s + 0.3));
    tan.subVectors(b, a).normalize();
    side.set(-tan.z, 0, tan.x).multiplyScalar(-fs); // right of travel (x fs)
    return side;
  };
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * total;
    const p = at(s).clone();
    p.y += H;
    // dent: pushed back + twisted downward
    const dd = Math.abs(s - dentS);
    if (dd < 1.6) {
      const k2 = (1 - dd / 1.6) ** 2;
      p.addScaledVector(sideAt(s), -0.22 * k2);
      p.y -= 0.12 * k2;
    }
    path.push(p);
  }
  // terminal flares (fish-tail) at both ends: bend the last 0.6 m away from the road
  const flare = (idx, dir) => {
    for (let j = 0; j < 2; j++) {
      const i = dir > 0 ? j : path.length - 1 - j;
      const s = (i / n) * total;
      path[i].addScaledVector(sideAt(s), -0.12 * (2 - j));
    }
  };
  flare(0, 1);
  flare(0, -1);
  const prof = WBEAM.map(([x, y]) => [x * fs, y]);
  // uv 'keep': u = across the profile (m), v = along the rail (m) so the galvanised texture
  // runs with the beam instead of box-projecting into diagonal stripes on the curve
  const zinc = photo('zinc', 'galv', true);
  k.add(zinc.m, sweep(path, prof, {}), {
    uv: 'keep', uvScale: 0.8, ...zinc.o,
    color: 0x9a9890, w: { grime: 0.2, grimeH: 0.9, streak: 0.6, vary: 0.3 },
    colorFn: (p, nn, c) => {
      const sc = noise.noise3D(p.x * 1.5, p.y * 4, p.z * 1.5);
      if (sc > 0.35) c.lerp(_rustC, Math.min(1, (sc - 0.35) * 2.5) * 0.85); // rust patches
      const sm = noise.noise3D(p.x * 0.3, 7, p.z * 0.3);
      if (sm > 0.55) c.multiplyScalar(0.7); // road grime
    },
  });
  // posts, spacer blocks, reflectors and delineator lamps
  const spacing = opts.postSpacing ?? 4;
  const np = Math.max(1, Math.floor(total / spacing));
  const missing = opts.damaged ? 1 + Math.floor(rng() * (np - 1)) : -1;
  for (let i = 0; i <= np; i++) {
    const s = (i / np) * total;
    const b = at(s).clone();
    const sd = sideAt(s).clone();
    const yaw = Math.atan2(sd.x, sd.z);
    const off = sd.clone().multiplyScalar(-0.12);
    const bent = opts.damaged && Math.abs(s - dentS) < 1.6;
    if (i === missing) {
      k.add(mat('galv'), G('gpstump', () => bbox(0.1, 0.18, 0.1, 0.01, 0.1)), { p: [b.x + off.x, b.y, b.z + off.z], r: yaw, color: 0x8a8a80, w: { streak: 0.8 } });
      continue;
    }
    k.at([b.x + off.x, b.y, b.z + off.z], [bent ? -0.35 : (rng() - 0.5) * 0.04, yaw, (rng() - 0.5) * 0.05, 'YXZ'], null, () => {
      // C-channel steel post (rolled section), bolted to a timber spacer block behind the beam
      k.add(mat('galv'), G('gpostC', () => steelSection(H + 0.12, 0.15, 0.1, 0.008, 0.006)), { color: 0x7a7c76, w: { grime: 0.7, grimeH: 0.5, streak: 0.8, mossLow: 0.7, mossH: 0.25 } });
      k.add(mat('wood'), G('gspacer', () => bbox(0.12, 0.32, 0.12, 0.01, 0.1)), { p: [0, H - 0.16, 0.12], color: 0x5a4a3a, w: { moss: 0.5 } });
      for (const by of [H - 0.08, H - 0.24]) k.add(mat('galv'), G('gbolt', () => cyl(0.014, 0.014, 0.02, 6, 0.003).rotateX(Math.PI / 2)), { p: [0, by, 0.185], color: 0x8a8a80, w: false });
      // solar delineator lamp on every post (reference 4): black body + solar panel cap +
      // tall amber prismatic lens that glows; real lights only every lampEvery posts
      if (opts.delineators !== false) {
        k.add(mat('plastic'), G('dlbody', () => lathe([[0, 0], [0.05, 0], [0.052, 0.03], [0.045, 0.04], [0, 0.04]], 14)), { p: [0, H + 0.12, 0.0], color: 0x1e1e1e, w: { dust: 0.4 } });
        k.add(glowMat('amber'), G('dllens', () => {
          const g = lathe([[0.042, 0], [0.046, 0.02], [0.046, 0.075], [0.042, 0.09]], 12);
          const pa = g.attributes.position; // faceted prism ridges
          for (let j = 0; j < pa.count; j++) { const a = Math.atan2(pa.getZ(j), pa.getX(j)); const f = 1 + 0.06 * Math.abs(Math.sin(a * 6)); pa.setX(j, pa.getX(j) * f); pa.setZ(j, pa.getZ(j) * f); }
          g.computeVertexNormals();
          return g;
        }), { p: [0, H + 0.16, 0.0], color: 0xffffff, w: false });
        k.add(mat('plastic'), G('dlcap', () => lathe([[0, 0], [0.056, 0], [0.058, 0.012], [0.05, 0.022], [0, 0.026]], 14)), { p: [0, H + 0.25, 0.0], color: 0x1a1a1a, w: { dust: 0.5, moss: 0.3 } });
        k.add(mat('dark'), G('dlsolar2', () => bbox(0.07, 0.004, 0.07, 0.002, 0.05)), { p: [0, H + 0.275, 0.0], color: 0x18223a, w: false });
      }
      // amber reflector on the beam face
      k.add(mat('plastic'), G('refl', () => bbox(0.07, 0.1, 0.012, 0.004, 0.05)), { p: [0, H - 0.02, 0.21], color: 0xe0901a, w: false });
    });
    if (opts.delineators !== false && i % (opts.lampEvery ?? 2) === 0 && i !== missing) {
      const lp = V(b.x + off.x, b.y + H + 0.2, b.z + off.z);
      const a = anchor(group, 'delineator' + i, lp.x, lp.y, lp.z);
      out.lampAnchors.push(a);
      out.lights.push(lightSpec('delineator', a, { height: H + 0.24 }));
    }
    out.colliders.push({ x: b.x + off.x, z: b.z + off.z, hx: Math.min(spacing / 2, 2), hz: 0.08, yaw, rail: true });
  }
  // scraped paint debris + rubble at the dent
  if (opts.damaged) {
    const p = at(dentS);
    for (let i = 0; i < 6; i++) k.add(mat('plastic'), G('shard', () => bbox(0.06, 0.006, 0.04, 0.002, 0.05)), { p: [p.x + (rng() - 0.5) * 1.2, p.y + 0.01, p.z + (rng() - 0.5) * 1.2], r: rng() * 6, color: rng() < 0.5 ? 0xd8c040 : 0x9a1a14, w: false });
  }
  group.add(k.build({ name: 'guardrail' }));
  return out;
}
const _rustC = new THREE.Color(0x7a4220);

// ===========================================================================
// Sign posts
// ===========================================================================
// Mounting style per kind. The FACE always comes from signTex's userData (aspect, size, shape,
// alpha): an upright, axis-aligned quad with alpha-test. Diamonds are drawn upright inside the
// texture (transparent corners), so the quad is never rotated 45 degrees; only the steel backing
// plate behind it is a rotated square.
const SIGN_MOUNT = {
  km_marker: 'stone', fork_sign: 'arrow', bus_stop_sign: 'plate', warning_sign: 'wide2',
  village_sign: 'wide2', temple_sign: 'wide2', shop_sign: 'wide2', garage_sign: 'wide2', shrine_board: 'wide2',
  noodle_menu: 'board', poster: 'board', calendar: 'board',
};
// fork_sign plank silhouette in canvas pixels (768 x 256, arrow pointing right), from src/textures/signs.js

/**
 * A W-beam rail section torn off a guardrail (destruction debris): `len` m of beam, crumpled in the
 * middle (bend m) with a twisted, ragged end. Origin at the beam's centre line, along +X, face +Z.
 */
export function createRailPiece(len = 3.8, opts = {}) {
  const rng = makeRng((opts.seed ?? 1) * 17 + 5);
  const bend = opts.bend ?? 0.3;
  const k = new Kit(opts.seed ?? 1, { grime: 0.4, grimeH: 0.4, streak: 0.5, streakColor: 0x6a3a18, vary: 0.2 });
  const path = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (t - 0.5) * len;
    const z = -bend * Math.exp(-((t - 0.5) ** 2) / 0.02) + (rng() - 0.5) * 0.02;
    const y = (t > 0.88 ? (t - 0.88) * 0.6 : 0) + Math.sin(t * 9) * 0.01;
    path.push(new THREE.Vector3(x, y, z));
  }
  const zinc = photo('zinc', 'galv', true);
  k.add(zinc.m, sweep(path, WBEAM, { up: new THREE.Vector3(0, 1, 0) }), {
    uv: 'keep', uvScale: 0.8, ...zinc.o, color: 0x8a8c86, w: { grime: 0.3, streak: 0.7, vary: 0.35 },
    colorFn: (p, nn, c) => {
      if (Math.abs(p.x) < 0.5 || noise.noise3D(p.x * 1.5, p.y * 4, p.z * 1.5) > 0.3) c.lerp(_rustC, 0.5); // scraped bare
    },
  });
  // the bolts it tore through
  for (const sx of [-1, 1]) k.add(mat('galv'), G('rbolt', () => cyl(0.014, 0.014, 0.03, 6, 0.003).rotateX(Math.PI / 2)), { p: [sx * len * 0.45, 0, 0.03], color: 0x7a7a72, w: false });
  const group = new THREE.Group();
  group.name = 'railPiece';
  group.add(k.build({ name: 'railPiece' }));
  return { object: group };
}

/**
 * Any signTex kind on a proper post/plate. Mounting by kind (see SIGN_MOUNT; diamonds/circles
 * on a galvanised pipe, wide boards on two posts, KM stone, arrow plank, notice board).
 * opts: passed to signTex (km, dir, th, en, kmh, side ...) + {seed, bent=auto, age=0.7,
 *   scale=1 (multiplies the texture's suggested physical size), height (bottom of the face, m)}
 * -> { object, signAnchor (face centre, just in front), colliders, faceSize:[w,h] }
 */
export function createSignPost(kind, opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed * 13 + kind.length);
  const group = new THREE.Group();
  group.name = 'sign_' + kind;
  const age = opts.age ?? 0.7;
  const k = new Kit(seed, { grime: 0.5 * age, grimeH: 0.5, mossLow: 0.8 * age, mossH: 0.45, streak: 0.5 * age, vary: 0.2 });
  let texOpts = { ...opts };
  for (const key of ['seed', 'bent', 'age', 'scale', 'height', 'lights']) delete texOpts[key];
  // printed road signs come from the photo catalogue (road_sign / km_marker variants)
  if (kind === 'elephant_crossing' && !Object.keys(texOpts).length) {
    kind = 'road_sign';
    texOpts = { variant: 'elephant' };
  }
  // speed limits: the drawn sign (FONTS.sign, Sarabun) so the numerals match every other sign
  if (kind === 'speed_sign') texOpts.photo = false;
  const sm = signMat(kind, texOpts);
  const info = signInfo(kind, texOpts);
  const sc = opts.scale ?? 1;
  let fw = info.size[0] * sc, fh = info.size[1] * sc;
  const shape = info.shape;
  const mount = SIGN_MOUNT[kind] || (shape === 'diamond' || shape === 'diamond_plate' || shape === 'circle' ? 'pipe' : shape === 'arrow' ? 'arrow' : fw >= 1.1 ? 'wide2' : 'board');
  const out = { object: group, colliders: [] };
  const bent = opts.bent ?? rng() < 0.3;
  const lean = bent ? [(rng() - 0.5) * 0.1, 0, (rng() - 0.5) * 0.1] : [(rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.02];
  const faceW = { vary: 0.22, grime: 0.15, grimeH: 0.12, streak: 0.25, mossLow: 0 };
  const face = (w, h, p, extra = {}) => k.add(sm, G(`signface:${w.toFixed(3)}:${h.toFixed(3)}`, () => quad(w, h, 2, 2)), { p, color: 0xffffff, uv: 'keep', w: faceW, ...extra });
  const pipe = (x, h, r = 0.03) => {
    k.add(mat('galv'), cyl(r, r, h, 10, 0.004, 3), { p: [x, 0, 0], r: lean, color: 0x9a9a94, w: { grime: 0.6, streak: 0.6 } });
    k.add(mat('plastic'), G('pipecap:' + r, () => new THREE.SphereGeometry(r * 1.05, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), { p: [x - lean[2] * h, h, lean[0] * h], color: 0x2a2a2a, w: false });
    k.add(mat('concrete'), G('footing', () => cyl(0.1, 0.12, 0.08, 10, 0.01)), { p: [x, -0.04, 0], color: 0x8a867a, w: { mossLow: 0.9 } });
  };
  // U-bolt clamp + bracket holding a plate to a pipe (behind the plate at z<0)
  const clamp = (x, y, z) => {
    k.add(mat('galv'), G('sbracket', () => bbox(0.1, 0.045, 0.035, 0.005, 0.05)), { p: [x, y - 0.022, z - 0.03], color: 0x7a7a72, w: { streak: 0.5 } });
    k.add(mat('galv'), G('ubolt', () => torus(0.034, 0.005, 4, 10, Math.PI).rotateX(Math.PI / 2)), { p: [x, y, z - 0.05], r: [0, Math.PI, 0], color: 0x8a8a80, w: { streak: 0.5 } });
    for (const sx of [-1, 1]) k.add(mat('galv'), G('boltnut', () => cyl(0.009, 0.009, 0.012, 6, 0.001).rotateX(Math.PI / 2)), { p: [x + sx * 0.034, y, z + 0.004], color: 0x6a6a64, w: false });
  };
  let sy = 0;
  if (mount === 'stone') {
    // Thai KM stone: rounded-top concrete post, red cap, painted face both sides
    const sw = Math.max(0.34, fw * 0.8);
    const sh = new THREE.Shape();
    sh.moveTo(-sw / 2, 0);
    sh.lineTo(sw / 2, 0);
    sh.lineTo(sw / 2, 0.62);
    sh.absarc(0, 0.62, sw / 2, 0, Math.PI, false);
    sh.lineTo(-sw / 2, 0);
    k.add(mat('concrete'), G('kmstone:' + sw.toFixed(2), () => extrude(sh, 0.16, 0.015)), { p: [0, -0.06, -0.08], r: lean, color: 0xd8d4c8, w: { grime: 0.7, grimeH: 0.35, mossLow: 0.9, mossH: 0.3, streak: 0.4 }, colorFn: (p, n, c, lp) => { if (lp.y > 0.6) c.lerp(_kmTop, 0.85); } });
    const qw = sw - 0.05, qh = qw / info.aspect;
    sy = 0.06 + qh / 2 + 0.02;
    for (const side of [1, -1]) face(qw, qh, [0, sy, side * 0.0965], { r: [lean[0], side > 0 ? 0 : Math.PI, lean[2]], w: { ...faceW, grime: 0.35, grimeH: 0.2, ground: 0.0 } });
    fw = qw; fh = qh;
    out.colliders.push({ x: 0, z: 0, hx: sw / 2 + 0.01, hz: 0.1, yaw: 0 });
  } else if (mount === 'pipe') {
    const bottom = opts.height ?? 1.75;
    const top = bottom + fh;
    pipe(0, top + 0.06);
    sy = bottom + fh / 2;
    const tx = -lean[2] * sy, tz = lean[0] * sy;
    const tilt = bent ? (rng() - 0.5) * 0.2 : 0;
    k.at([tx, sy, tz + 0.045], [lean[0], 0, lean[2] + tilt], null, () => {
      const plate = { color: 0x8a8a84, w: { streak: 0.6, grime: 0.2, vary: 0.25 } };
      if (shape === 'circle') {
        const r = Math.min(fw, fh) * 0.49;
        // (cyl is bottom-origin: after the X rotation it spans z 0..0.012, so sit it fully behind the face)
        k.add(mat('metal'), G('discback:' + r.toFixed(3), () => cyl(r * 0.985, r * 0.985, 0.012, 32, 0.003).rotateX(Math.PI / 2)), { p: [0, 0, -0.015], ...plate });
      } else {
        // diamond plate (+ sub plate for 'diamond_plate'): square side = half-diagonal * sqrt2
        const sq = fw;
        const dy = shape === 'diamond_plate' ? fh / 2 - sq / 2 : 0;
        const side = (sq * 0.49 * 2) / Math.SQRT2 * 0.985;
        k.add(mat('metal'), G('diamondback:' + side.toFixed(3), () => bevelBox(side, side, 0.012, 0.012, 0.2).rotateZ(Math.PI / 4)), { p: [0, dy, -0.009], ...plate });
        if (shape === 'diamond_plate') {
          const pw = fw * (432 / 512), ph = fw * (160 / 512), py = -fh / 2 + fw * (80 / 512) + fw * (20 / 512);
          k.add(mat('metal'), G(`subplate:${pw.toFixed(3)}`, () => bevelBox(pw * 0.985, ph * 0.98, 0.012, 0.01, 0.2)), { p: [0, py, -0.009], ...plate });
          clamp(0, py, -0.016);
        }
      }
      face(fw, fh, [0, 0, 0.0], { deform: bent ? (p) => { p.z += Math.max(0, p.x / fw - 0.15) * 0.06; } : null });
      clamp(0, shape === 'diamond_plate' ? fh / 2 - fw / 2 + fw * 0.22 : fh * 0.28, -0.016);
      if (shape !== 'diamond_plate') clamp(0, -fh * 0.28, -0.016);
    });
    out.colliders.push({ x: 0, z: 0, r: 0.06 });
  } else if (mount === 'plate') {
    // rectangular steel plate (rounded corners in the texture) on one pipe
    const bottom = opts.height ?? 1.7;
    pipe(0, bottom + fh + 0.08);
    sy = bottom + fh / 2;
    k.at([-lean[2] * sy, sy, lean[0] * sy + 0.045], [lean[0], 0, lean[2]], null, () => {
      k.add(mat('metal'), G(`rplate:${fw.toFixed(3)}:${fh.toFixed(3)}`, () => bevelBox(fw - 0.03, fh - 0.03, 0.012, 0.012, 0.2)), { p: [0, 0, -0.009], color: 0x8a8a84, w: { streak: 0.6 } });
      face(fw, fh, [0, 0, 0]);
      clamp(0, fh * 0.3, -0.016);
      clamp(0, -fh * 0.3, -0.016);
    });
    out.colliders.push({ x: 0, z: 0, r: 0.06 });
  } else if (mount === 'wide2') {
    // wide board on two posts (galvanised pipes; old wood for the temple)
    const bottom = opts.height ?? (fh > 0.6 ? 1.45 : 1.6);
    const h = bottom + fh + 0.1;
    const px = fw / 2 - Math.min(0.22, fw * 0.14);
    const wooden = kind === 'temple_sign' || kind === 'shrine_board';
    for (const s of [-1, 1]) {
      if (wooden) k.add(mat('wood'), bbox(0.12, h, 0.12, 0.015, 0.3), { p: [s * px, 0, -0.08], color: 0x6a5440, w: { mossLow: 0.9 } });
      else {
        k.at([s * px, 0, -0.06], null, null, () => pipe(0, h, 0.035));
      }
      out.colliders.push({ x: s * px, z: -0.07, r: 0.07 });
    }
    sy = bottom + fh / 2;
    if (wooden) {
      k.add(mat('wood'), bbox(fw + 0.1, fh + 0.1, 0.05, 0.012, 0.3), { p: [0, sy - fh / 2 - 0.05, -0.02], color: 0x5a4430, w: { streak: 0.6, moss: 0.4 } });
      k.add(mat('wood'), G(`wroof:${fw.toFixed(2)}`, () => bevelBox(fw + 0.3, 0.04, 0.24, 0.01, 0.2)), { p: [0, sy + fh / 2 + 0.08, 0.0], r: [0.12, 0, 0], color: 0x4a3828, w: { moss: 0.9 } });
    } else {
      k.add(mat('metal'), G(`wback:${fw.toFixed(2)}:${fh.toFixed(2)}`, () => bevelBox(fw - 0.04, fh - 0.04, 0.02, 0.012, 0.25)), { p: [0, sy, -0.014], color: 0x6a6a64, w: { streak: 0.7 } });
      for (const s of [-1, 1]) for (const yy of [-0.3, 0.3]) k.add(mat('galv'), G('wclamp', () => bbox(0.09, 0.05, 0.05, 0.005, 0.1)), { p: [s * px, sy + yy * fh, -0.045], color: 0x7a7a72 });
    }
    face(fw, fh, [0, sy, wooden ? 0.008 : 0.0]);
  } else if (mount === 'arrow') {
    // hand-painted wooden arrow plank: thickness extruded from the texture's own silhouette
    k.add(mat('wood'), bbox(0.11, 2.3, 0.11, 0.015, 0.3), { r: lean, color: 0x6a5440, w: { mossLow: 0.9, streak: 0.5 } });
    k.add(mat('wood'), G('postcap', () => cyl(0.0, 0.085, 0.07, 4, 0).rotateY(Math.PI / 4)), { p: [-lean[2] * 2.3, 2.3, lean[0] * 2.3], color: 0x5a4430, w: { moss: 0.8 } });
    const dir = (opts.side ?? 'left') === 'left' ? -1 : 1;
    sy = opts.height ?? 1.85;
    forkPlank(k, sm, { p: [dir * (fw / 2 - 0.12) - lean[2] * sy, sy, 0.065 + lean[0] * sy], w: fw, h: fh, dir });
    out.colliders.push({ x: 0, z: 0, r: 0.08 });
  } else {
    // notice board: wooden frame on a single post, face sized by the texture aspect
    const maxW = 0.8;
    if (fw > maxW) { fh *= maxW / fw; fw = maxW; }
    sy = (opts.height ?? 1.15) + fh / 2;
    k.add(mat('wood'), bbox(0.1, sy + fh / 2 + 0.12, 0.1, 0.012, 0.3), { r: lean, p: [0, 0, -0.06], color: 0x6a5440, w: { mossLow: 0.9 } });
    k.add(mat('wood'), G(`bframe:${fw.toFixed(2)}:${fh.toFixed(2)}`, () => bbox(fw + 0.08, fh + 0.08, 0.03, 0.008, 0.2)), { p: [0, sy - fh / 2 - 0.04, 0.0], color: 0x5a4430, w: { streak: 0.4 } });
    face(fw, fh, [0, sy, 0.018]);
    for (const [x, y] of [[-1, 1], [1, 1]]) k.add(mat('rust'), G('tack', () => cyl(0.008, 0.008, 0.006, 6, 0.001).rotateX(Math.PI / 2)), { p: [x * (fw / 2 - 0.03), sy + y * (fh / 2 - 0.03), 0.022], color: 0x8a6a40, w: false });
    out.colliders.push({ x: 0, z: -0.06, r: 0.08 });
  }
  group.add(k.build({ name: 'sign_' + kind }));
  out.signAnchor = anchor(group, 'sign', 0, sy, 0.12);
  out.faceSize = [fw, fh];
  return out;
}
const _kmTop = new THREE.Color(0xc0302a);

// ===========================================================================
// Convex traffic mirror
// ===========================================================================
let _mirrorMat = null;
function mirrorMaterial() {
  if (_mirrorMat) return _mirrorMat;
  _mirrorMat = paintedMaterial({ color: 0xb8c0c0, metalness: 1.0, roughness: 0.12, brush: 0.15, name: 'props_convexMirror' });
  _mirrorMat.envMap = nightEnvTex();
  _mirrorMat.envMapIntensity = 1.4;
  _mirrorMat.userData.uvMode = 'keep';
  _mirrorMat.userData.shadows = false;
  return _mirrorMat;
}
/** Orange-pole convex mirror at a blind curve. opts {seed, height=2.8, size=0.8} -> { object, mirrorAnchor, colliders } */
export function createConvexMirror(opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed * 7 + 9);
  const H = opts.height ?? 2.8, R = (opts.size ?? 0.8) / 2;
  const group = new THREE.Group();
  group.name = 'convexMirror';
  const k = new Kit(seed, { grime: 0.5, grimeH: 0.6, mossLow: 0.7, mossH: 0.4, streak: 0.4, vary: 0.2 });
  const lean = [(rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.04];
  k.add(mat('concrete'), G('cmfoot', () => cyl(0.14, 0.16, 0.12, 10, 0.02)), { p: [0, -0.05, 0], color: 0x8a867a, w: { mossLow: 1 } });
  k.add(mat('metal'), cyl(0.038, 0.038, H, 10, 0.004, 4), {
    r: lean, color: 0xe0601a, w: { grime: 0.6, grimeH: 0.8, streak: 0.4 },
    colorFn: (p, n, c, lp) => { if (lp.y < 0.9 && Math.floor(lp.y / 0.18) % 2 === 1) c.setRGB(0.82, 0.8, 0.76); const f = noise.noise3D(p.x * 9, p.y * 3, p.z * 9); if (f > 0.4) c.lerp(_fadeOr, 0.6); },
  });
  const top = V(-lean[2] * H, H, lean[0] * H);
  const tilt = -0.18;
  k.at([top.x, top.y, top.z + 0.12], [tilt, 0, 0], null, () => {
    // orange rim + hood + back shell
    k.add(mat('plastic'), G('cmrim', () => torus(R, 0.035, 6, 32)), { color: 0xe0601a, w: { grime: 0, vary: 0.3, dust: 0.4 } });
    k.add(mat('plastic'), G('cmback', () => new THREE.SphereGeometry(R, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI * 0.18).rotateX(Math.PI / 2)), { p: [0, 0, -0.01], color: 0xd85a18, w: { grime: 0, streak: 0.4 } });
    k.add(mat('plastic'), G('cmhood', () => new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.12, 24, 1, true, -Math.PI * 0.45, Math.PI * 0.9).rotateX(Math.PI / 2).translate(0, 0, 0.06)), { color: 0xe0601a, w: false });
    k.add(mat('galv'), G('cmclamp', () => bbox(0.1, 0.12, 0.12, 0.01, 0.1)), { p: [0, -R - 0.02, -0.08], color: 0x8a8a84 });
  });
  group.add(k.build({ name: 'convexMirror' }));
  // the mirror itself: convex cap, reflective
  const cap = new THREE.SphereGeometry(R * 2.2, 28, 10, 0, Math.PI * 2, 0, Math.asin(R / (R * 2.2)));
  cap.rotateX(Math.PI / 2);
  cap.translate(0, 0, -R * 2.2 * Math.cos(Math.asin(1 / 2.2)) + 0.012);
  const mirror = new THREE.Mesh(cap, mirrorMaterial());
  mirror.position.set(top.x, top.y, top.z + 0.12);
  mirror.rotation.x = tilt;
  mirror.name = 'convexMirrorGlass';
  group.add(mirror);
  const out = { object: group, mirrorAnchor: anchor(group, 'mirror', top.x, top.y, top.z + 0.16), mirror, colliders: [{ x: 0, z: 0, r: 0.08 }] };
  return out;
}
const _fadeOr = new THREE.Color(0xc89a70);

// ===========================================================================
// Accident memorial (โค้งร้อยศพ)
// ===========================================================================
/**
 * Roadside accident memorial: little shrine with photos, wreaths, a crashed old motorbike,
 * a cracked helmet (memory m_helmet), shoes, candles, zebras.
 * -> { object, waitSpot, helmetAnchor, helmet (Object3D: the helmet mesh group, for
 *      interaction/pick-up), candleAnchors, smokeAnchor, lights, colliders }
 */
export function createAccidentMemorial(opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed * 59 + 1);
  const group = new THREE.Group();
  group.name = 'accidentMemorial';
  const k = new Kit(seed, { grime: 0.5, grimeH: 0.4, mossLow: 0.6, mossH: 0.3, streak: 0.4, vary: 0.22 });
  const out = { object: group, candleAnchors: [], lights: [], colliders: [] };
  // muddy patch
  k.add(mat('soil'), G('mempatch', () => blob(1.9, 1.3, seed + 3, 22, 0.3)), { p: [0, 0.01, -0.2], color: 0x4a3c2e, w: false });
  // little shrine: a concrete stand + a box shelter with a tin roof
  k.add(mat('concrete'), bbox(0.7, 0.75, 0.45, 0.02, 0.2), { p: [0, 0, -0.6], color: 0xb0aa9c, w: { mossLow: 0.9, mossH: 0.4 } });
  k.add(mat('wood'), bbox(0.66, 0.5, 0.38, 0.01, 0.15), { p: [0, 0.75, -0.65], color: 0x7a5a3a, w: { streak: 0.5 }, colorFn: (p, n, c) => { if (n.z > 0.5) c.multiplyScalar(0.35); } });
  k.add(mat('corrugated'), bevelBox(0.82, 0.015, 0.56, 0.004, 0.1), { p: [0, 1.29, -0.62], r: [0.18, 0, 0], color: 0x8a6a50, w: { moss: 0.5 }, deform: (p) => { p.y += Math.sin(p.x * 80) * 0.006; } });
  out.colliders.push({ x: 0, z: -0.6, hx: 0.38, hz: 0.26, yaw: 0 });
  // framed photos (faded) inside + on the stand
  for (let i = 0; i < 3; i++) {
    const pm = texMat('mphoto' + i, () => photoTex(i), {});
    const x = -0.18 + i * 0.18;
    k.add(mat('wood'), G('pframe', () => bbox(0.13, 0.17, 0.015, 0.004, 0.05)), { p: [x, 0.8, -0.5], r: [-0.15, (i - 1) * 0.2, 0], color: [0x2a2018, 0xc8a050, 0x1a1a1a][i], w: false });
    k.add(pm, G('pphoto', () => quad(0.1, 0.13)), { p: [x + Math.sin((i - 1) * 0.2) * 0.009, 0.885, -0.49 + 0.009], r: [-0.15, (i - 1) * 0.2, 0], color: 0xffffff, uv: 'keep', w: false });
  }
  k.details(() => {
    // offerings on the stand
    for (const s of [-1, 1]) {
      candle(k, { p: [s * 0.27, 0.75, -0.43], h: 0.08 + rng() * 0.06, color: 0xe8e0c8 });
      bottle(k, { p: [s * 0.18, 0.75, -0.42], straw: true, color: PAL.sodaRed, s: 0.85 });
    }
    incensePot(k, { p: [0, 0.75, -0.42], rad: 0.05, color: 0x8a2418, sticks: 12, seed: seed + 2 });
    garland(k, { p: [0, 1.2, -0.44], len: 0.16 });
    // zebras crowding in front (traffic deaths)
    zebras(k, { p: [0.05, 0, -0.05], n: 7, spread: 1.1, seed: seed + 5, yaw: Math.PI * 0.1, moss: 0.3 });
    // drinks, a toy car, shoes
    for (let i = 0; i < 4; i++) bottle(k, { p: [-0.6 + rng() * 1.2, 0, 0.3 + rng() * 0.3], straw: rng() < 0.5, color: rng() < 0.7 ? PAL.sodaRed : PAL.sodaGreen });
    shoes(k, { p: [0.75, 0, 0.1], r: 0.6, color: 0x2a2a3a, messy: true });
    // printed things people leave: a yellowed newspaper clipping pinned inside the shelter,
    // amulet cards and lottery tickets on the stand, joss paper, a wet crumpled page
    const news = findPrint([['newspaper']], rng);
    if (news) card(k, news.kind, news.opts, { p: [0.334, 1.0, -0.64], r: [0, Math.PI / 2, 0.06], w: 0.2, curl: 0.012, seed: seed + 3, wt: { vary: 0.35, grime: 0.3, ground: 0.8 } });
    const bc = findPrint([['amulet_card']], rng);
    if (bc) for (const s of [-1, 1]) card(k, bc.kind, bc.opts, { p: [s * 0.07, 0.752, -0.41], r: [-Math.PI / 2 + 0.25, 0, s * 0.2, 'XYZ'], scale: 1.3, seed: seed + 4 + s, wt: false });
    const lot = findPrint([['lottery']], rng);
    if (lot) for (let i = 0; i < 3; i++) card(k, lot.kind, lot.opts, { p: [-0.3 + i * 0.04, 0.0045, 0.05 + i * 0.05], r: [-Math.PI / 2, 0, rng() * 6, 'XYZ'], curl: 0.006, crumple: 0.002, seed: seed + 8 + i, wt: { grime: 0.5, ground: -0.4 } });
    jossPaper(k, { p: [0.5, 0, -0.35], r: 0.8, n: 4, loose: 3, seed: seed + 12 });
    if (news) card(k, news.kind, news.opts, { p: [1.05, 0.006, 0.55], r: [-Math.PI / 2, 0, 2.2, 'XYZ'], scale: 0.7, fold: 0.1, crumple: 0.006, seed: seed + 13, wt: { grime: 0.7, grimeH: 0.3, ground: -0.3, vary: 0.4 } });
  });
  // wreaths (faded, one fallen)
  wreath(k, { p: [-0.95, 0, -0.75], r: 0.35, seed: seed + 7, faded: 0.45, palette: [0xe8e4dc, 0x6a4a8a] });
  wreath(k, { p: [0.95, 0, -0.8], r: -0.3, seed: seed + 8, faded: 0.5, palette: [0xe0b830, 0xe8e4dc], ribbon: 0x241a20 });
  k.at([1.5, 0.08, 0.3], [-Math.PI / 2 + 0.15, 0.8, 0], 0.9, () => wreath(k, { seed: seed + 9, faded: 0.9, accent: 0x8a8a6a }));
  out.colliders.push({ x: -0.95, z: -0.75, r: 0.45 }, { x: 0.95, z: -0.8, r: 0.45 });
  // crashed old motorbike on its side in the grass behind
  // (the machine lies along local z and falls toward -x; kept clear of the 1.5 m strip beside the road)
  k.at([-2.45, 0, -0.65], [0, 0.9, 0], null, () => brokenScooter(k, { seed: seed + 11, fallen: true }));
  out.colliders.push({ x: -2.57, z: -0.49, hx: 0.5, hz: 0.92, yaw: 0.9 });
  // scattered plastic shards / broken indicator glass
  for (let i = 0; i < 12; i++) k.add(mat('plastic'), G('mshard', () => bbox(0.05, 0.005, 0.03, 0.002, 0.05)), { p: [-0.8 + rng() * 2.4, 0.012, 0.2 + rng() * 1.0], r: rng() * 6, color: [0xe0801a, 0xd8d0c0, 0x9a1a14, 0x1a1a1a][Math.floor(rng() * 4)], w: false });
  group.add(k.build({ name: 'accidentMemorial', detailDistance: 35 }));
  // the cracked helmet: its own small group (memory pickup)
  const hk = new Kit(seed + 3, { grime: 0.5, grimeH: 0.15, mossLow: 0.4, mossH: 0.08, vary: 0.25 });
  helmet(hk, { cracked: true, color: 0x6a1a16 });
  const helmetObj = hk.build({ name: 'helmet' });
  helmetObj.position.set(0.32, 0.0, 0.05);
  helmetObj.rotation.set(-0.35, 2.4, 0.25);
  group.add(helmetObj);
  out.helmet = helmetObj;
  out.helmetAnchor = anchor(group, 'helmet', 0.32, 0.15, 0.05);
  // candle lights + smoke
  for (const s of [-1, 1]) {
    const a = anchor(group, 'mcandle' + s, s * 0.27, 0.9, -0.43);
    out.candleAnchors.push(a);
    out.lights.push(lightSpec('candle', a, { intensity: 0.5 }));
  }
  out.smokeAnchor = anchor(group, 'smoke', 0, 0.95, -0.42);
  out.waitSpot = anchor(group, 'wait', 0.5, 0, 0.9);
  return out;
}

// ===========================================================================
// Ghost gate (ประตูหมอก) — spans the ghost road
// ===========================================================================
/**
 * Old wooden archway across the ghost road with white cloth strips, sacred thread and paper
 * lanterns. Spans local X (road width), road runs along Z; ghosts walk through toward −Z.
 * opts {seed, width=9.5, height=5} -> { object, walkTarget, gateCenter, lanternAnchors, lights, colliders }
 */
export function createGhostGate(opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed * 71 + 5);
  // posts at least 5.05 m from the centre line: their footings stay out of the 1.5 m strip beside the asphalt
  const Wd = Math.max(opts.width ?? 9.5, 10.1), Hh = opts.height ?? 5.0;
  const group = new THREE.Group();
  group.name = 'ghostGate';
  const k = new Kit(seed, { grime: 0.6, grimeH: 0.9, mossLow: 0.8, mossH: 0.9, moss: 0.5, streak: 0.6, vary: 0.25 });
  const out = { object: group, lanternAnchors: [], lights: [], colliders: [] };
  const px = Wd / 2;
  // two thick old posts on stone footings, slightly leaning inward
  for (const s of [-1, 1]) {
    k.add(mat('stone'), bbox(0.75, 0.4, 0.75, 0.05, 0.3), { p: [s * px, 0, 0], color: 0x6a665c, jitter: 0.02, jitterFreq: 6, w: { mossLow: 1, mossH: 0.5 } });
    k.add(mat('wood'), cyl(0.2, 0.24, Hh, 18, 0.01, 10), {
      p: [s * px, 0.35, 0], r: [0, 0, -s * 0.02], color: 0x4a3c30, jitter: 0.012, jitterFreq: 3, w: { ground: 0.35, grime: 0.6, mossLow: 0.8, mossH: 1.2, streak: 0.4 },
      // weather checks: dark vertical splits running up the old timber
      colorFn: (p, n, c, lp) => { const a = Math.atan2(lp.z, lp.x); if (Math.abs(Math.sin(a * 5 + Math.sin(lp.y * 1.3) * 0.4)) > 0.985) c.multiplyScalar(0.35); },
    });
    // sacred cloth wrapped round each post
    k.add(mat('cloth_static'), G('postcloth', () => cyl(0.235, 0.235, 0.5, 14, 0, 2, false)), { p: [s * px, 1.2, 0], color: 0x948a78, w: { vary: 0.5, grime: 0.7, grimeH: 1.4, streak: 0.6 }, jitter: 0.012, jitterFreq: 20 });
    // stone drum base (lathe) the post sits in, carved cap where it meets the tie beam
    k.add(mat('stone'), G('gdrum', () => lathe([[0, 0], [0.36, 0], [0.37, 0.05], [0.33, 0.09], [0.34, 0.16], [0.3, 0.22], [0.27, 0.26], [0, 0.26]], 18)), { p: [s * px, 0.38, 0], color: 0x7a766a, jitter: 0.01, jitterFreq: 7, w: { moss: 0.8, mossLow: 0.6, grime: 0.4 } });
    k.add(mat('wood'), G('gcap', () => lathe([[0.21, 0], [0.25, 0.04], [0.25, 0.08], [0.22, 0.1], [0.27, 0.16], [0.27, 0.2], [0, 0.2]], 14)), { p: [s * px, Hh - 0.78, 0], color: 0x3e3228, w: { moss: 0.5 } });
    // curved knee braces from the post up to the lintel (hand-adzed, square-ish section)
    for (const zs of [-1, 1]) {
      const pts = smoothPath([V(s * px - s * 0.12, Hh - 1.45, zs * 0.05), V(s * px - s * 0.35, Hh - 0.75, zs * 0.06), V(s * px - s * 0.95, Hh + 0.03, zs * 0.06)], 14);
      k.add(mat('wood'), tube(pts, (t) => 0.07 - t * 0.02, 4), { color: 0x45382c, jitter: 0.006, jitterFreq: 9, w: { moss: 0.5, streak: 0.4 } });
    }
    out.colliders.push({ x: s * px, z: 0, r: 0.4 });
  }
  // lintel (curved slightly, cracked) + lower tie beam + small roof
  const lint = bevelBox(Wd + 1.4, 0.32, 0.36, 0.03, [0.4, 0.2, 0.2]);
  k.add(mat('wood'), lint, { p: [0, Hh + 0.2, 0], color: 0x3e3228, w: { moss: 0.8, streak: 0.5, grime: 0 }, deform: (p) => { const u = p.x / ((Wd + 1.4) / 2); p.y += Math.pow(Math.abs(u), 3) * 0.25; } });
  k.add(mat('wood'), bevelBox(Wd + 0.2, 0.2, 0.22, 0.02, [0.4, 0.2, 0.2]), { p: [0, Hh - 0.55, 0], r: [0, 0, 0.015], color: 0x46382c, w: { moss: 0.6, grime: 0 } });
  k.push([0, Hh + 0.36, 0], Math.PI / 2);
  thaiRoofTier(k, { w: 1.2, d: Wd + 1.8, h: 0.55, mat: 'wood', roofColor: 0x3a2e24, trim: 0x5a4a38, chofa: false, gablePanel: false, scale: 2, eaveY: 0, backGable: true });
  k.pop();
  // old name board in the middle (blank, worn — the text has faded away)
  k.add(mat('wood'), bbox(1.6, 0.6, 0.06, 0.01, 0.2), { p: [0, Hh - 0.35, 0.16], color: 0x5a4a3a, w: { moss: 0.5, streak: 0.6 } });
  // sacred white thread (sai sin) zig-zagging between the posts
  k.add(mat('cloth_static'), tube(sagCurve(V(-px + 0.2, Hh - 0.9, 0.2), V(px - 0.2, Hh - 0.9, 0.2), 0.5, 24), 0.006, 3), { color: 0xa69e8c, w: false });
  // white cloth strips hanging from the lintel (ragged lengths): verlet cloth swaying in the wind
  // tied up over many years: bunched where people could reach, gathered at the knot, folded along
  // their length, grey with road dust and brown with rain toward the torn ends
  const nStrips = 34;
  const cloths = [0xb8b0a0, 0xa89e8c, 0xc4beb2, 0x8e8474, 0xaa9674];
  for (let i = 0; i < nStrips; i++) {
    const cl = Math.floor(i / 4), cx = -Wd / 2 + 0.9 + (cl / Math.floor((nStrips - 1) / 4)) * (Wd - 1.8) + Math.sin(cl * 5.3) * 0.25;
    const x = i % 5 === 4 ? -Wd / 2 + 0.4 + rng() * (Wd - 0.8) : cx + (rng() - 0.5) * 0.62;
    const L = 0.7 + Math.pow(rng(), 1.5) * 2.2;
    const w = 0.09 + rng() * 0.13;
    const ph = rng() * 6, tw = (rng() - 0.5) * 1.6;
    hangCloth(k, mat('cloth_static'), w, L, {
      nu: 4, nv: Math.round(6 + L * 3), wind: 1, hide: 150,
      p: [x, Hh + 0.02, 0.2 + (rng() - 0.5) * 0.08], r: [(rng() - 0.5) * 0.08, (rng() - 0.5) * 1.1, (rng() - 0.5) * 0.06], color: cloths[Math.floor(rng() * cloths.length)],
      w: { grime: 0.5, grimeH: 0.8, ground: Hh - L, vary: 0.5 },
      colorFn: (pp, n, c, lp) => {
        const t = Math.min(1, Math.max(0, -lp.y / L));
        const st = noise.noise3D(lp.x * 9 + ph, lp.y * 2.2, i * 3.1) * 0.5 + 0.5;
        const f = (1 - 0.5 * t * t) * (0.72 + 0.34 * st);
        c.r *= f; c.g *= f * (1 - 0.05 * t); c.b *= f * (1 - 0.16 * t);
      },
      deform: (q) => {
        const u = q.x / w, t = Math.min(1, -q.y / L);
        const open = 0.32 + 0.68 * Math.min(1, t * 2.4); // gathered at the knot
        const a = tw * t; // the strip turns as it hangs
        const fold = Math.sin(u * 7 + ph) * w * 0.26 * (1.15 - 0.5 * t) + Math.sin(q.y * 4 + x) * 0.035;
        const fx = u * w * open;
        // torn, frayed ends: a long bite out of one side
        if (t > 0.7) q.y += (0.5 + 0.5 * Math.sin(u * 9 + ph * 3)) * Math.min(0.26, L * 0.2) * ((t - 0.7) / 0.3);
        q.x = fx * Math.cos(a) - fold * Math.sin(a) + Math.sin(q.y * 7 + x * 3) * 0.012 * t;
        q.z = fx * Math.sin(a) + fold * Math.cos(a);
      },
    });
  }
  // shorter strips from the lower tie beam + a few torn ones lying on the road
  for (let i = 0; i < 14; i++) {
    const x = -Wd / 2 + 0.6 + (i / 13) * (Wd - 1.2) + (rng() - 0.5) * 0.2;
    const L = 0.35 + rng() * 0.6;
    hangCloth(k, mat('cloth_static'), 0.06, L, {
      nu: 2, nv: 6, wind: 1, hide: 150,
      p: [x, Hh - 0.65, 0.12], r: [(rng() - 0.5) * 0.1, (rng() - 0.5) * 0.8, (rng() - 0.5) * 0.1], color: cloths[i % cloths.length], w: { vary: 0.5, grime: 0.4 },
      deform: (p) => { const t = -p.y / L; p.z += Math.sin(p.y * 6 + x) * 0.03 + Math.abs(p.x) * 0.5; p.x *= 0.5 + 0.5 * t; if (t > 0.8) p.y += Math.sin(p.x * 60 + i) * 0.03; },
    });
  }
  for (let i = 0; i < 4; i++) k.add(mat('cloth_static'), G('stripfallen', () => quad(0.08, 0.9, 1, 4).rotateX(-Math.PI / 2)), { p: [(rng() - 0.5) * Wd * 0.7, 0.012, (rng() - 0.5) * 2.5], r: rng() * 6, color: 0xb8b2a4, uv: 'keep', w: { grime: 0.6, grimeH: 0.1 }, deform: (p) => { p.y += Math.max(0, Math.sin(p.z * 9)) * 0.015; } });
  // sacred threads crisscrossing between the posts
  for (let i = 0; i < 2; i++) k.add(mat('cloth_static'), tube(sagCurve(V(-px + 0.2, Hh - 1.6 - i * 0.8, 0.22), V(px - 0.2, Hh - 1.0 - i * 1.1, 0.22), 0.4, 20), 0.005, 3), { color: 0xa69e8c, w: false });
  // white paper lanterns hanging (dim)
  const nl = 4;
  for (let i = 0; i < nl; i++) {
    const x = (-1.5 + i) * (Wd / 4.5);
    const drop = 0.4 + rng() * 0.5;
    k.add(mat('dark'), G('lcord:' + drop.toFixed(2), () => cyl(0.004, 0.004, drop, 3, 0)), { p: [x, Hh - 0.45 - drop, 0.05], color: 0x222222, w: false });
    lantern(k, { p: [x, Hh - 0.45 - drop, 0.05], white: true, s: 1.2, tassel: true, r: rng() });
    const a = anchor(group, 'glantern' + i, x, Hh - 0.45 - drop - 0.2, 0.05);
    out.lanternAnchors.push(a);
    if (i % 2 === 0) out.lights.push(lightSpec('lantern_white', a));
  }
  // offerings at the foot of the posts (old, rotten)
  k.details(() => {
    for (const s of [-1, 1]) {
      incensePot(k, { p: [s * (px - 0.6), 0, 0.4], rad: 0.07, color: 0x6a5a4a, sticks: 8, burnt: 1, lit: 0, seed: seed + s });
      garland(k, { p: [s * (px - 0.3), 0.01, 0.55], r: [-Math.PI / 2 + 0.1, rng() * 3, 0], len: 0.15, color: 0x7a6a50, accent: 0x5a4a30, rose: 0x3a1a14 });
    }
  });
  group.add(k.build({ name: 'ghostGate', detailDistance: 40 }));
  out.walkTarget = anchor(group, 'walk', 0, 0, -9);
  out.gateCenter = anchor(group, 'center', 0, 0, 0);
  return out;
}

// ===========================================================================
// Village stop (บ้านห้วยทราย) — humans get off here
// ===========================================================================
/**
 * Village sign on two posts, a tiny shelter, a bamboo fence and a stilt house far behind
 * with one warm lit window. opts {seed, houseDistance=24}
 * -> { object, walkTarget, waitSpot, windowAnchor, lampAnchor, lights, colliders, seats }
 */
export function createVillageStop(opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed * 83 + 7);
  const group = new THREE.Group();
  group.name = 'villageStop';
  const k = new Kit(seed, { grime: 0.5, grimeH: 0.5, mossLow: 0.6, mossH: 0.4, streak: 0.4, vary: 0.22 });
  const out = { object: group, lights: [], colliders: [], seats: [] };
  const M = hasBuilding('village'), kp = M ? mutedKit(k) : k;
  if (M) addBuilding(k, 'village');
  // village sign (big green-blue plate on two concrete posts)
  const sx0 = -2.4;
  for (const s of [-1, 1]) {
    k.add(mat('concrete'), bbox(0.16, 2.5, 0.16, 0.02, 0.3), { p: [sx0 + s * 1.2, 0, -0.3], color: 0xd8d4c8, w: { mossLow: 0.9, mossH: 0.6 }, colorFn: (p, n, c, lp) => { if (lp.y < 1.2 && Math.floor(lp.y / 0.2) % 2 === 0) c.multiplyScalar(0.2); } });
    out.colliders.push({ x: sx0 + s * 1.2, z: -0.3, r: 0.1 });
  }
  k.add(mat('metal'), bbox(2.7, 1.05, 0.04, 0.01, 0.3), { p: [sx0, 1.35, -0.32], color: 0x6a6a64, w: { streak: 0.6 } });
  k.add(signMat('village_sign', { th: 'บ้านห้วยทราย', en: 'Ban Huai Sai' }), G('vsign', () => quad(2.52, 0.98, 2, 2)), { p: [sx0, 1.87, -0.295], color: 0xffffff, uv: 'keep', w: { vary: 0.3, streak: 0.4 } });
  // tiny shelter: concrete bench + tin roof on 4 pipes
  const shx = 1.6;
  for (const s of [-1, 1]) for (const z of [-0.5, 0.4]) kp.add(mat('galv'), G('vshpost', () => cyl(0.03, 0.03, 2.25, 6, 0.003)), { p: [shx + s * 0.9, 0, z], color: 0x8a8a84, w: { grime: 0.6, streak: 0.6 } });
  kp.add(mat('corrugated'), bevelBox(2.2, 0.02, 1.4, 0.005, 0.2), { p: [shx, 2.3, -0.05], r: [-0.1, 0, 0], color: 0x8a6a50, w: { moss: 0.4 }, deform: (p) => { p.y += Math.sin(p.x * 2 * Math.PI / 0.076) * 0.01; } });
  kp.add(mat('concrete'), bbox(1.6, 0.06, 0.4, 0.015, 0.3), { p: [shx, 0.42, -0.3], color: 0xb0aa9c, w: { moss: 0.5 } });
  for (const s of [-1, 1]) kp.add(mat('concrete'), G('vbleg', () => bbox(0.1, 0.42, 0.35, 0.01, 0.2)), { p: [shx + s * 0.6, 0, -0.3], color: 0xa29c8e });
  out.seats.push(anchor(group, 'seat0', shx - 0.3, 0.48, -0.3), anchor(group, 'seat1', shx + 0.35, 0.48, -0.3));
  out.colliders.push({ x: shx, z: -0.3, hx: 0.85, hz: 0.25, yaw: 0 });
  // a bare bulb under the shelter roof (dim) = lampAnchor
  hangingBulbK(k, [shx, 2.27, -0.05]);
  out.lampAnchor = anchor(group, 'lamp', shx, 1.95, -0.05);
  out.lights.push(lightSpec('bulb', out.lampAnchor, { intensity: 3, flicker: 'candle' }));
  // bamboo fence along the property line behind
  const fenceZ = -2.2;
  for (let i = 0; i < 26; i++) {
    const x = -6 + i * 0.5;
    if (x > -0.6 && x < 0.6) continue; // gap / path to the house
    kp.add(mat('wood'), G('fpost', () => cyl(0.035, 0.04, 1.2, 6, 0.004)), { p: [x, 0, fenceZ + (rng() - 0.5) * 0.06], r: [(rng() - 0.5) * 0.08, 0, (rng() - 0.5) * 0.08], color: 0x8a7a50, w: { mossLow: 0.8 } });
  }
  for (const y of [0.45, 0.95]) for (const s of [-1, 1]) kp.add(mat('wood'), tube([V(s * 0.6, y, fenceZ), V(s * 6, y + (rng() - 0.5) * 0.1, fenceZ)], 0.022, 5), { color: 0x9a8a5a, w: { moss: 0.4 } });
  // dirt path toward the house
  k.add(mat('soil'), G('vpath', () => blob(0.9, 6, seed + 1, 20, 0.15)), { p: [0, 0.008, fenceZ - 6], color: 0x5a4a38, w: false });
  // the stilt house far behind with one warm window
  const hz = -(opts.houseDistance ?? 24);
  k.at([1.0, 0, hz], 0.15, null, () => {
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) k.add(mat('wood'), G('stilt', () => bbox(0.16, 1.6, 0.16, 0.02, 0.4)), { p: [sx * 2.4, 0, sz * 1.8], color: 0x4a3a2c, w: { mossLow: 0.7, mossH: 0.5 } });
    k.add(mat('wood'), bbox(5.4, 0.12, 4.2, 0.015, 0.4), { p: [0, 1.6, 0], color: 0x4a3a2c });
    k.add(mat('wood'), bbox(5.0, 2.3, 3.8, 0.02, 0.5), {
      p: [0, 1.72, 0], color: 0x5a4632, w: { grime: 0.4, streak: 0.5, ground: 1.72 },
      colorFn: (p, n, c, lp) => { if (Math.abs(n.y) < 0.5 && Math.abs(Math.sin((Math.abs(n.x) > 0.5 ? lp.z : lp.x) * 14)) < 0.12) c.multiplyScalar(0.6); },
    });
    k.add(mat('dark'), bbox(0.9, 1.8, 0.03, 0.005, 0.2), { p: [-1.4, 1.75, 1.9], color: 0x0a0806, w: false });
    k.push([0, 4.0, 0]);
    thaiRoofTier(k, { w: 6.4, d: 4.8, h: 2.0, mat: 'corrugated', roofColor: 0x5a4a3c, trim: 0x4a3a2c, chofa: false, gablePanel: false, scale: 1, eaveY: 0 });
    k.pop();
    // stairs
    for (let i = 0; i < 6; i++) k.add(mat('wood'), G('hstep', () => bbox(0.9, 0.05, 0.28, 0.008, 0.2)), { p: [-1.4, 0.25 + i * 0.25, 2.4 + (5 - i) * 0.22], color: 0x5a4632 });
  });
  // the lit window (emissive) + warm light spilling out
  const wx = 1.0 + 0.8, wy = 2.8, wz = hz + 1.92;
  k.at([wx, wy, wz], 0.15, null, () => {
    k.add(glowMat('window'), G('vwindow', () => quad(0.8, 0.6, 1, 1)), { color: 0xffffff, uv: 'keep', w: false, colorFn: (p, n, c, lp) => { if (Math.abs(lp.x) < 0.02 || Math.abs(lp.y) < 0.02) c.multiplyScalar(0.15); else if (lp.x < -0.1) c.multiplyScalar(0.7); } });
    k.add(mat('wood'), G('vwinframe', () => bbox(0.92, 0.72, 0.04, 0.01, 0.1)), { p: [0, -0.36, -0.03], color: 0x3a2a1c, w: false });
    hangCloth(k, mat('cloth_static'), 0.3, 0.55, { p: [-0.24, 0.275, 0.01], color: 0xc89a6a, w: false, nu: 4, nv: 5, wind: 0.3, back: 0.004, deform: (p) => { p.z += Math.sin(p.x * 30) * 0.01; } });
  });
  out.windowAnchor = anchor(group, 'window', wx, wy, wz + 0.3);
  out.lights.push(lightSpec('window', out.windowAnchor, { intensity: 3.5 }));
  // clutter: a parked bicycle silhouette, sandals at the shelter, a mailbox on a post
  k.details(() => {
    k.add(mat('galv'), cyl(0.025, 0.025, 1.2, 6, 0.003), { p: [-0.9, 0, -0.6], color: 0x6a6a64 });
    k.add(mat('metal'), bbox(0.3, 0.22, 0.24, 0.01, 0.1), { p: [-0.9, 1.2, -0.6], color: 0xb02a1a, w: { streak: 0.6 } });
    shoes(k, { p: [shx + 0.2, 0, 0.0], r: 0.4, color: 0x7a3a2a });
  });
  group.add(k.build({ name: 'villageStop', detailDistance: 40 }));
  out.waitSpot = anchor(group, 'wait', 0.4, 0, 0.6);
  out.walkTarget = anchor(group, 'walk', 0.1, 0, hz + 3.5);
  return out;
}
function hangingBulbK(k, p) {
  hangingBulb(k, { p, len: 0.25 });
}
