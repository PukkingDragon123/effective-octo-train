// อู่ กม.9 — Ah Kong's garage (intro + every loop restart). Open-front shophouse
// workshop: corrugated roof, cluttered shelves, workbench, tyres, calendar, painting,
// transistor radio, standing fan, ONE hanging fluorescent tube, a plastic table where the
// old man sits, the 'อู่ กม.9' sign, a dog bowl.
// Front (open side) faces +Z toward the road.
import * as THREE from 'three';
import { Kit, bevelBox, bbox, lathe, cyl, tube, torus, sphere, quad, extrude, smoothPath, blob, steelSection, makeRng, noise } from './lib/kit.js';
import { mat, glowMat, signMat, texMat, stainTex, crackTex, noticeTex } from './lib/materials.js';
import { lightSpec, attachFlicker, LIGHT_PRESETS } from './lib/lights.js';
import { G, PAL, rag, bottle, can, oilCan, cup, teacup, bowl, plate, plasticChair, plasticStool, foldTable, shelfUnit, tire, oilDrum, crate, coil, candle, garland, waterJar } from './lib/small.js';
import { addAsset, hasAsset, assetShelves, assetSize } from './lib/assets.js';
import { useAsset } from './lib/small.js';
import { hasBuilding } from './lib/buildings.js';
import { modelledGarage } from './garageModelled.js';
import { card, findPrint, snackBag, noodleCup, posterStack, litter, printedPack } from './lib/print.js';
import { hangingFluorescent } from './sala.js';
import { hangCloth } from './lib/cloth.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sagCurveG = (a, b) => { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; const p = new THREE.Vector3().lerpVectors(a, b, t); p.y -= 4 * t * (1 - t) * 0.12; pts.push(p); } return pts; };
export function anchor(parent, name, x, y, z, yaw = 0) {
  const a = new THREE.Object3D();
  a.name = name;
  a.position.set(x, y, z);
  a.rotation.y = yaw;
  parent.add(a);
  return a;
}

/**
 * A loose prop the world can knock about (LooseProps): built in its own small kit at the origin,
 * placed at p / r in the garage and listed in out.looseProps.
 */
export function looseItem(out, group, seed, p, r, build, cls = 'nudge') {
  const lk = new Kit(seed, { grime: 0.5, grimeH: 0.4, vary: 0.25, dust: 0.3 });
  if (build(lk) === false) return null;
  const obj = lk.build({ name: 'garageLoose' });
  obj.position.set(p[0], p[1], p[2]);
  if (Array.isArray(r)) obj.rotation.set(r[0], r[1], r[2], r[3] || 'XYZ');
  else obj.rotation.set(0, r || 0, 0);
  obj.traverse((o) => {
    if (o.isMesh) o.userData.noMerge = true;
  });
  obj.userData.looseCls = cls;
  group.add(obj);
  out.looseProps.push(obj);
  return obj;
}

/**
 * Put a hand-tool scan down the way it would really lie: models authored standing up (pliers,
 * screwdrivers, ratchets) are laid on their side, resting on the surface at p.
 */
export function layTool(k, id, p, yaw, extra = {}) {
  const sz = assetSize(id);
  if (sz && sz.y > Math.max(sz.x, sz.z) * 1.2) return useAsset(k, id, { p: [p[0], p[1] + sz.z / 2, p[2]], r: [Math.PI / 2, yaw, 0, 'YXZ'] }, extra);
  return useAsset(k, id, { p, r: yaw }, extra);
}

/** Fill a shelf (kit space: x0..x0+w at height y, depth z0±d/2) with random garage stuff. */
export function fillShelf(k, x0, y, z0, w, d, rng, theme = 'mixed') {
  let x = x0 + 0.04;
  while (x < x0 + w - 0.08) {
    const r = rng();
    const zj = z0 + (rng() - 0.5) * d * 0.4;
    // packaging: snack bags standing and noodle cups (printed, photobashed wrappers)
    const rp = rng();
    if (theme !== 'parts' && rp < 0.16 && x < x0 + w - 0.18) {
      if (rp < 0.09 ? snackBag(k, { p: [x + 0.07, y, zj], r: (rng() - 0.5) * 0.6, w: 0.13, seed: Math.round(x * 100 + y * 10) }) : noodleCup(k, { p: [x + 0.05, y, zj], r: rng() * 6 }) && noodleCup(k, { p: [x + 0.05, y + 0.1, zj], r: rng() * 6 })) {
        x += 0.16;
        continue;
      }
    }
    // real (CC0) tins / cleaner bottles / rusty cans when the models are loaded
    const ra = rng();
    if (ra < 0.3 && x < x0 + w - 0.24) {
      let pick = ['can_rusted', 'oil_tin', 'cleaner_tin_01', 'multi_cleaner_5_litre', 'jug_01', 'multi_cleaner_bottle', 'plastic_bottle_gallon'][Math.floor(rng() * (theme === 'parts' ? 3 : 7))];
      if (pick === 'plastic_bottle_gallon' && x > x0 + w - 0.3) pick = 'multi_cleaner_bottle';
      const fit = { can_rusted: { h: 0.12 + rng() * 0.05 }, oil_tin: { h: 0.2 }, cleaner_tin_01: { h: 0.13 }, multi_cleaner_5_litre: { h: 0.26 }, jug_01: { h: 0.17 }, multi_cleaner_bottle: { h: 0.26 }, plastic_bottle_gallon: { h: 0.28 } }[pick];
      const wid = { can_rusted: 0.12, oil_tin: 0.13, cleaner_tin_01: 0.1, multi_cleaner_5_litre: 0.21, jug_01: 0.24, multi_cleaner_bottle: 0.1, plastic_bottle_gallon: 0.18 }[pick];
      if (useAsset(k, pick, { p: [x + wid / 2, y, zj], r: [(rng() - 0.5) * 0.05, (rng() - 0.5) * 1.6, (rng() - 0.5) * 0.05] }, { fit, w: { dust: 0.5, grime: 0.15 } })) {
        x += wid * (0.75 + rng() * 0.35); // hand-placed: things crowd and overlap
        continue;
      }
    }
    if (theme !== 'parts' && r < 0.32) {
      const kind = rng() < 0.5 ? 'whisky' : rng() < 0.5 ? 'beer' : 'water';
      bottle(k, { p: [x + 0.04, y, zj], kind, label: rng() < 0.8, color: kind === 'whisky' ? (rng() < 0.5 ? 0x7a4a1a : 0x3a5a2a) : undefined, labelColor: rng() < 0.5 ? 0xd8c8a0 : 0xc84a2a });
      x += 0.06 + rng() * 0.05;
    } else if (r < 0.5) {
      oilCan(k, { p: [x + 0.06, y, zj], color: [0x2a5a8a, 0xc8a020, 0x8a2a1a, 0x2a6a3a][Math.floor(rng() * 4)], r: (rng() - 0.5) * 0.3 });
      x += 0.1 + rng() * 0.06;
    } else if (r < 0.64) {
      can(k, { p: [x + 0.05, y, zj], h: 0.1 + rng() * 0.12, rad: 0.04 + rng() * 0.03, color: [0xb0a080, 0x6a6a6a, 0xa03020, 0x2a4a6a][Math.floor(rng() * 4)], rust: rng() < 0.4, spout: rng() < 0.3 });
      x += 0.11;
    } else if (r < 0.82) {
      // cardboard parts box
      const bw = 0.12 + rng() * 0.2, bh = 0.08 + rng() * 0.15;
      k.add(mat('paper'), G(`pbox:${bw.toFixed(2)}:${bh.toFixed(2)}`, () => bbox(bw, bh, d * 0.7, 0.006, 0.2)), { p: [x + bw / 2, y, z0], r: (rng() - 0.5) * 0.15, color: rng() < 0.5 ? 0xa8845a : 0x9a7a50, w: { dust: 0.5, grime: 0.2, grimeH: 0.05, ground: y } });
      x += bw + 0.02;
    } else {
      // spare parts / hand tools: real 2K CC0 scans (ratchet, groove pliers, multimeter, torch,
      // hacksaw, lighter, bulb, propane torch) at their true size; a turned brake disc otherwise
      const tools = ['ratchet_wrench', 'tongue_groove_pliers', 'retro_multimeter', 'small_plastic_torch', 'rusted_hacksaw', 'vintage_lighter', 'lightbulb_01', 'propane_torch'];
      const tid = tools[Math.floor(rng() * tools.length)];
      const tsz = assetSize(tid);
      const tw = tsz ? Math.max(tsz.x, 0.04) : 0;
      if (tsz && x + tw < x0 + w - 0.02 && layTool(k, tid, [x + tw / 2, y, zj], (rng() - 0.5) * 0.5, { w: { dust: 0.45, grime: 0.15 } })) {
        x += tw + 0.03 + rng() * 0.04;
      } else if (rng() < 0.5) {
        // brake disc leaning on the back: turned hat section, vented rotor faces
        k.add(mat('rust'), G('disc2', () => lathe([[0.03, 0], [0.11, 0], [0.11, 0.011], [0.108, 0.012], [0.108, 0.013], [0.11, 0.014], [0.11, 0.025], [0.07, 0.025], [0.068, 0.045], [0.03, 0.045]], 40)), { p: [x + 0.11, y + 0.11, zj], r: [Math.PI / 2 - 0.2, 0, 0], color: 0x7a5a40, w: { grime: 0.4, streak: 0.3 } });
        x += 0.24;
      } else {
        k.add(mat('metal'), G('gear', () => torus(0.06, 0.025, 6, 16)), { p: [x + 0.06, y + 0.025, zj], r: [Math.PI / 2, 0, 0], color: 0x6a6a64, jitter: 0.004, jitterFreq: 60 });
        x += 0.14;
      }
    }
  }
}

/** Wrench / screwdriver / hammer silhouettes hung on a pegboard (kit space, board facing +Z). */
export function pegTools(k, x0, y0, z, rng) {
  // real (CC0) hand tools hung flat on the pegboard when the models are loaded
  if (hasAsset('cross_pein_hammer') && hasAsset('combination_wrench')) {
    const hang = [
      ['handsaw_wood', [x0 + 0.62, y0 + 0.02, z + 0.01], [0, Math.PI / 2, 0], 0.62],
      ['cross_pein_hammer', [x0 + 0.02, y0 - 0.3, z + 0.02], [0, 0, 0.05], 1],
      ['flathead_screwdriver', [x0 + 0.17, y0 - 0.28, z + 0.015], [0, 0, 0], 1],
      ['flathead_screwdriver', [x0 + 0.24, y0 - 0.3, z + 0.015], [0, 0.6, 0.04], 0.85],
      ['combination_wrench', [x0 + 0.36, y0 - 0.36, z + 0.012], [Math.PI / 2, 0, 0], 1],
      ['combination_wrench', [x0 + 0.44, y0 - 0.33, z + 0.012], [Math.PI / 2, 0, 0.03], 0.85],
      ['combination_wrench', [x0 + 0.51, y0 - 0.3, z + 0.012], [Math.PI / 2, 0, -0.02], 0.7],
      ['cross_pein_hammer', [x0 + 1.25, y0 - 0.32, z + 0.02], [0, 0, -0.04], 0.85],
      ['crowbar_01', [x0 + 1.4, y0 - 0.5, z + 0.02], [0, 0, 0.02], 1],
    ];
    for (const [id, p, r, s] of hang) useAsset(k, id, { p, r, s }, { w: { dust: 0.3, grime: 0.1 } });
    return;
  }
  for (let i = 0; i < 9; i++) {
    const x = x0 + i * 0.13 + (rng() - 0.5) * 0.02, y = y0 + (rng() - 0.5) * 0.15;
    const t = i % 3;
    if (t === 0) {
      k.add(mat('galv'), G('wrench', () => bevelBox(0.025, 0.24, 0.008, 0.004, 0.1)), { p: [x, y - 0.12, z], color: 0xa8a8a0, w: false });
      k.add(mat('galv'), G('wrenchhead', () => torus(0.022, 0.008, 4, 10)), { p: [x, y + 0.01, z], color: 0xa8a8a0, w: false });
    } else if (t === 1) {
      k.add(mat('plastic'), G('sdhandle', () => cyl(0.014, 0.014, 0.1, 6, 0.003)), { p: [x, y - 0.02, z + 0.01], color: rng() < 0.5 ? 0xc0302a : 0xd8b030, w: false });
      k.add(mat('galv'), G('sdshaft', () => cyl(0.004, 0.004, 0.14, 4, 0)), { p: [x, y - 0.16, z + 0.01], color: 0x9a9a94, w: false });
    } else {
      k.add(mat('wood'), G('hammerh', () => bbox(0.025, 0.25, 0.025, 0.004, 0.1)), { p: [x, y - 0.22, z + 0.01], color: 0x8a6a40, w: false });
      k.add(mat('metal'), G('hammerhead', () => bevelBox(0.11, 0.035, 0.035, 0.006, 0.1)), { p: [x, y + 0.04, z + 0.01], color: 0x3a3a3a, w: false });
    }
  }
}

/** Inline-four engine (~0.6 x 0.55 x 0.45 m), front pulley toward +X. Built into kit k at p, yaw r. */
function engine(k, p, r) {
  const oily = { grime: 0.35, grimeH: 0.2, streak: 0.6, streakColor: 0x1a1410, vary: 0.25 };
  k.at(p, r, null, () => {
    // oil pan (tapered), block with ribs, head, ribbed valve cover
    k.add(mat('metal'), G('epan', () => cyl(0.2, 0.15, 0.12, 4, 0.01).rotateY(Math.PI / 4).scale(1.5, 1, 0.75)), { color: 0x3a3a38, w: oily });
    k.add(mat('rust'), G('eblock', () => bevelBox(0.56, 0.26, 0.3, 0.02, 0.1, 2, { bottom: true })), { p: [0, 0.12, 0], color: 0x5e5a56, jitter: 0.004, jitterFreq: 22, w: oily });
    for (let i = 0; i < 5; i++) k.add(mat('rust'), G('erib', () => bbox(0.02, 0.22, 0.32, 0.004, 0.1)), { p: [-0.24 + i * 0.12, 0.13, 0], color: 0x56524e, w: oily });
    k.add(mat('metal'), G('ehead', () => bevelBox(0.54, 0.1, 0.27, 0.012, 0.1, 2, { bottom: true })), { p: [0, 0.38, 0], color: 0x8a8680, w: oily });
    k.add(mat('metal'), G('evalve', () => {
      const g = bevelBox(0.5, 0.07, 0.2, 0.03, 0.05, 3, { bottom: true });
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) if (pa.getY(i) > 0.06) pa.setY(i, pa.getY(i) + Math.max(0, Math.cos(pa.getX(i) * 60)) * 0.006);
      g.computeVertexNormals();
      return g;
    }), { p: [0, 0.48, 0], color: 0x2a3a5a, w: { grime: 0.3, dust: 0.4 } });
    k.add(mat('metal'), G('eoilcap', () => cyl(0.025, 0.025, 0.02, 10, 0.004)), { p: [-0.12, 0.555, 0.03], color: 0xb8a030, w: false });
    // plug leads looping to a distributor
    k.add(mat('metal'), G('edist', () => cyl(0.035, 0.04, 0.08, 10, 0.01)), { p: [0.3, 0.42, -0.1], r: [0, 0, -0.5], color: 0x2a2a2a, w: false });
    for (let i = 0; i < 4; i++) k.add(mat('dark'), tube(smoothPath([V(-0.18 + i * 0.12, 0.52, 0.11), V(-0.15 + i * 0.12, 0.6, 0.16), V(0.15, 0.58, 0.05), V(0.33, 0.5, -0.08)], 10), 0.005, 4), { color: [0x1a1a1a, 0x8a1a12][i % 2], w: false });
    // exhaust manifold: four runners sweeping into one pipe (front side)
    for (let i = 0; i < 4; i++) k.add(mat('rust'), tube(smoothPath([V(-0.21 + i * 0.14, 0.33, 0.15), V(-0.19 + i * 0.13, 0.28, 0.21), V(0.0, 0.2, 0.24), V(0.12, 0.08, 0.24)], 10), 0.016, 6), { color: 0x6a3a1e, w: { streak: 0.5 } });
    // front: crank + water pump pulleys, belt, alternator
    const pulley = G('epulley', () => lathe([[0, 0], [0.07, 0], [0.07, 0.008], [0.062, 0.014], [0.062, 0.022], [0.07, 0.028], [0.07, 0.036], [0, 0.036]], 20).rotateZ(-Math.PI / 2));
    k.add(mat('metal'), pulley, { p: [0.28, 0.12, 0.0], color: 0x5a5a56, w: false });
    k.add(mat('metal'), pulley, { p: [0.28, 0.36, 0.02], s: 0.8, color: 0x5a5a56, w: false });
    k.add(mat('metal'), G('ealt', () => cyl(0.06, 0.06, 0.13, 14, 0.012).rotateZ(Math.PI / 2)), { p: [0.3, 0.3, 0.17], color: 0x8a8a84, w: { grime: 0.4 } });
    k.add(mat('rubber'), tube(smoothPath([V(0.3, 0.05, 0), V(0.3, 0.12, 0.08), V(0.3, 0.33, 0.2), V(0.3, 0.42, 0.04), V(0.3, 0.2, -0.07), V(0.3, 0.05, 0)], 24), 0.006, 4), { color: 0x141414, w: false });
    // intake runners on the back + carburettor
    for (let i = 0; i < 4; i++) k.add(mat('metal'), tube(smoothPath([V(-0.21 + i * 0.14, 0.42, -0.13), V(-0.15 + i * 0.1, 0.42, -0.22), V(0.0, 0.4, -0.26)], 8), 0.018, 6), { color: 0x9a968c, w: { grime: 0.3 } });
    k.add(mat('metal'), G('ecarb', () => cyl(0.06, 0.07, 0.1, 12, 0.01)), { p: [0, 0.4, -0.29], color: 0x8a8680, w: { grime: 0.4 } });
  });
}

/** Table, chairs, tea things, fan and mosquito coil of the old man (+ their anchors and colliders). */
export function oldManCorner(k, group, out, seed, rng, tx, tz) {
  k.at([tx, 0, tz], 0.12, null, () => {
    foldTable(k, { w: 0.9, d: 0.62, h: 0.72, color: 0xd8b8a0 });
    k.details(() => {
      // tea set + glass ashtray with butts + newspaper + a pack of cigarettes
      k.at([0.25, 0.72, -0.1], 0.5, null, () => { // brown clay pot, its glaze worn at the handle
        const clay = { color: 0x5a3422, w: { grime: 0.15, vary: 0.12 } }, m = mat('glaze');
        k.add(m, G('teapot3', () => lathe([[0, 0.003], [0.033, 0.0026], [0.036, 0], [0.041, 0.0006], [0.043, 0.004], [0.056, 0.018], [0.064, 0.036], [0.0655, 0.05], [0.061, 0.067], [0.049, 0.081], [0.036, 0.0875], [0.0345, 0.0905], [0.0372, 0.0918], [0.0362, 0.0945], [0.026, 0.1005], [0.012, 0.1045], [0.007, 0.1062], [0.0064, 0.1092], [0.0102, 0.114], [0.0104, 0.1185], [0.006, 0.1218], [0, 0.1224]], 60)), clay);
        k.add(m, G('teapotSpout3', () => tube(smoothPath([V(0.052, 0.034, 0), V(0.078, 0.042, 0), V(0.091, 0.064, 0), V(0.1, 0.086, 0), V(0.112, 0.094, 0)], 18), (t) => 0.0165 - 0.0105 * Math.min(1, t * 1.35) + 0.0008 * t, 16)), clay);
        k.add(m, G('teapotEar3', () => tube(smoothPath([V(-0.05, 0.078, 0), V(-0.075, 0.088, 0), V(-0.097, 0.074, 0), V(-0.096, 0.048, 0), V(-0.078, 0.03, 0), V(-0.058, 0.028, 0)], 22), (t) => 0.0056 - 0.0012 * Math.sin(t * Math.PI), 12)), clay);
      });
      teacup(k, { p: [0.08, 0.72, -0.05] });
      useAsset(k, 'vintage_electric_kettle', { p: [0.36, 0.72, 0.16], r: -2.3 }, { fit: { h: 0.22 }, w: { grime: 0.2, dust: 0.3 } });
      teacup(k, { p: [0.12, 0.72, 0.12] });
      k.add(mat('glass'), G('ashtray3', () => { // pressed glass, four rests in the rim
        const g = lathe([[0, 0.0015], [0.046, 0], [0.056, 0.0012], [0.0605, 0.006], [0.0645, 0.022], [0.0642, 0.0262], [0.061, 0.028], [0.0535, 0.0278], [0.0505, 0.0255], [0.047, 0.013], [0.042, 0.0085], [0, 0.0075]], 72), q = g.attributes.position;
        for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i), y = q.getY(i); if (y > 0.018) q.setY(i, y - 0.0075 * Math.exp(-((Math.sin(Math.atan2(z, x) * 2) * 5.5) ** 2)) * ((y - 0.018) / 0.01)); }
        g.computeVertexNormals();
        return g;
      }), { p: [-0.2, 0.72, 0.05], color: 0x9aa8a0, w: false });
      k.add(mat('ash'), G('ashbed3', () => lathe([[0, 0.0105], [0.02, 0.0112], [0.034, 0.0092], [0.0425, 0.0088]], 28)), { p: [-0.2, 0.72, 0.05], color: 0x6a665e, w: false });
      for (let i = 0; i < 6; i++) k.at([-0.2 + (rng() - 0.5) * 0.06, 0.7345, 0.05 + (rng() - 0.5) * 0.06], [Math.sin(i * 5.1) * 0.15, rng() * 6, Math.sin(i * 3.7) * 0.2], null, () => k.add(mat('paper'), G('butt3', () => lathe([[0, 0], [0.0036, 0.0002], [0.0039, 0.001], [0.0039, 0.018], [0.0036, 0.0212], [0.0028, 0.0238], [0, 0.0245]], 12).rotateZ(Math.PI / 2).translate(0.012, 0, 0)), { color: rng() < 0.5 ? 0xb08a50 : 0xc8c0ae, w: false, colorFn: (p, n, c, lp) => { if (Math.abs(lp.x) > 0.0105 && lp.x < 0) c.setHex(0x14100c); } }));
      const news = findPrint([['newspaper']], rng);
      if (!(news && card(k, news.kind, news.opts, { p: [-0.18, 0.727, -0.15], r: [-Math.PI / 2, 0, -0.3, 'XYZ'], scale: 0.8, fold: 0.08, seed: 4, wt: { vary: 0.3, dust: 0.2 } })))
        k.add(mat('paper'), G('newspaper', () => bevelBox(0.38, 0.012, 0.28, 0.003, 0.1)), { p: [-0.18, 0.725, -0.15], r: -0.3, color: 0xc8c0a8, w: { vary: 0.3 }, colorFn: (p, n, c, lp) => { if (n.y > 0.5 && Math.abs(Math.sin(lp.z * 120)) > 0.7 && Math.abs(lp.x) < 0.16) c.multiplyScalar(0.55); } });
      // lottery tickets fanned by the ashtray (Ah Kong never wins)
      const lot = findPrint([['lottery']], rng);
      if (lot) for (let i = 0; i < 3; i++) card(k, lot.kind, lot.opts, { p: [0.05 + i * 0.03, 0.7215 + i * 0.0012, 0.05 + i * 0.012], r: [-Math.PI / 2, 0, 0.5 + i * 0.25, 'XYZ'], curl: 0.006, seed: 9 + i, wt: false });
      // a real printed cigarette pack lying on the table
      if (!printedPack(k, 'cigarette_pack', { p: [0.0, 0.7305, 0.18], r: [-Math.PI / 2, 0, 0.5, 'XYZ'], d: 0.021, seed: 11 }))
        k.add(mat('paper'), G('cigpack', () => bbox(0.055, 0.02, 0.085, 0.003, 0.05)), { p: [0.0, 0.725, 0.18], r: 0.5, color: 0xc83a2a, w: false });
      useAsset(k, 'vintage_lighter', { p: [-0.07, 0.72, 0.25], r: 0.9 }, { w: { grime: 0.1 } }); // his old flip lighter (CC0 scan)
    });
  });
  out.tableAnchor = anchor(group, 'table', tx, 0.721, tz);
  out.ashtrayAnchor = anchor(group, 'ashtray', tx - 0.18, 0.738, tz + 0.07);
  out.keysAnchor = anchor(group, 'keys', tx + 0.02, 0.721, tz + 0.05);
  out.colliders.push({ x: tx, z: tz, hx: 0.5, hz: 0.36, yaw: 0.12 });
  // the old man's chair (front-left of the table, facing the road/entrance) + a spare chair
  looseItem(out, group, seed + 41, [tx - 0.12, 0, tz + 0.62], Math.PI + 0.12, (lk) => plasticChair(lk, { color: PAL.chairRed, dust: 0.3 }));
  out.oldManSeat = anchor(group, 'oldManSeat', tx - 0.12, 0.44, tz + 0.66, 0.12);
  looseItem(out, group, seed + 42, [tx + 0.75, 0, tz - 0.25], -Math.PI / 2 + 0.4, (lk) => plasticChair(lk, { color: PAL.chairBlue, dust: 0.5 }));
  out.guestSeat = anchor(group, 'guestSeat', tx + 0.75, 0.44, tz - 0.25, -Math.PI / 2 + 0.4 + Math.PI);
  looseItem(out, group, seed + 43, [tx - 0.75, 0, tz - 0.55], 0.3, (lk) => plasticStool(lk, { color: PAL.chairGreen }));
  // standing fan (blades spin in their own little group)
  const fx = tx - 1.0, fz = tz - 0.9;
  k.at([fx, 0, fz], 0.9, null, () => {
    k.add(mat('plastic'), G('fanbase', () => cyl(0.18, 0.2, 0.05, 16, 0.01)), { color: 0xd8d0c0, w: { dust: 0.5, grime: 0.4 } });
    k.add(mat('galv'), G('fanpole', () => cyl(0.018, 0.018, 1.05, 8, 0.002)), { p: [0, 0.05, 0], color: 0xb8b8b0, w: false });
    k.add(mat('plastic'), G('fanmotor', () => cyl(0.07, 0.08, 0.16, 12, 0.02).rotateX(Math.PI / 2)), { p: [0, 1.15, -0.08], color: 0xd8d0c0, w: { dust: 0.5 } });
    // cage: rings + spokes
    for (const [z, r] of [[0.06, 0.2], [0.0, 0.21]]) k.add(mat('galv'), G('fanring:' + r, () => torus(r, 0.004, 3, 28)), { p: [0, 1.15, z], color: 0xc8c8c0, w: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      k.add(mat('galv'), tube([V(0, 0, 0.09), V(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.085), V(Math.cos(a) * 0.205, Math.sin(a) * 0.205, 0.04)], 0.0025, 3), { p: [0, 1.15, 0], color: 0xc8c8c0, w: false });
    }
  });
  const fanKit = new Kit(seed + 1, { grime: 0, dust: 0.3 });
  for (let i = 0; i < 3; i++) fanKit.add(mat('plastic'), G('fanblade', () => sphere(0.5, 10, 4).scale(0.1, 0.17, 0.012).translate(0, 0.1, 0)), { r: [0, 0, (i / 3) * Math.PI * 2], color: 0x6a9ab0, w: false });
  const blades = fanKit.build({ name: 'fanBlades', shadows: false });
  const fanPivot = new THREE.Group();
  fanPivot.name = 'fanPivot';
  fanPivot.position.set(fx, 1.15, fz);
  fanPivot.rotation.y = 0.9;
  const spin = new THREE.Group();
  spin.position.z = 0.035;
  spin.add(blades);
  fanPivot.add(spin);
  group.add(fanPivot);
  out.fanAnchor = fanPivot;
  out.fanBlades = spin;
  out.fanOn = true;
  let lastT = -1;
  blades.children[0].onBeforeRender = () => {
    const t = performance.now() * 0.001;
    if (lastT >= 0 && out.fanOn) spin.rotation.z -= Math.min(0.1, t - lastT) * 14;
    lastT = t;
  };
  // mosquito coil near the table
  k.details(() => {
    k.add(mat('ash'), G('mcoil', () => torus(0.045, 0.004, 4, 20).rotateX(Math.PI / 2)), { p: [tx - 0.4, 0.01, tz + 0.95], color: 0x3a5a2a, w: false });
    k.add(glowMat('ember'), G('mcoilember', () => sphere(0.005, 5, 4)), { p: [tx - 0.4 + 0.045, 0.012, tz + 0.95], color: 0xffffff, w: false });
  });
  out.dogBowlAnchor = anchor(group, 'dogBowl', tx + 0.6, 0.0, tz + 0.75);
  out.mosquitoCoilAnchor = anchor(group, 'mosquitoCoil', tx - 0.4 + 0.045, 0.03, tz + 0.95);
}

/**
 * อู่ กม.9 (intro garage).
 * -> { object, oldManSeat (sit facing the anchor's −Z), taxiSpot (taxi origin; yaw so the
 *      taxi faces the road), bikeSpot, playerArrive, tableAnchor, lampAnchor, lightSpec,
 *      lights, colliders, radioAnchor, fanAnchor, fanBlades (Object3D, spins),
 *      calendarAnchor, dogBowlAnchor, keysAnchor, ashtrayAnchor,
 *      lampControllers, walkSurfaces }
 */
export function createGarage(opts = {}) {
  return hasBuilding('garage') ? modelledGarage(opts) : proceduralGarage(opts);
}

/** Fallback when the modelled building could not be loaded. */
function proceduralGarage(opts = {}) {
  const seed = opts.seed ?? 9;
  const rng = makeRng(seed * 37 + 11);
  const group = new THREE.Group();
  group.name = 'garageKM9';
  const k = new Kit(seed, { grime: 0.6, grimeH: 0.8, mossLow: 0.35, mossH: 0.4, streak: 0.55, vary: 0.2, dust: 0.2 });
  const W = 8.4, D = 7.2;
  const HF = 3.7, HB = 3.15; // roof height front/back
  const zF = D / 2, zB = -D / 2;
  const xL = -W / 2, xR = W / 2;
  const out = { object: group, colliders: [], lights: [], lampControllers: [], looseProps: [], looseFloor: 0 };
  const roofY = (z) => HB + ((z - zB) / D) * (HF - HB);

  // ---- floor: oil-stained concrete with a sloped apron to the road ----------------------
  k.add(mat('concrete'), bbox(W + 0.4, 0.12, D + 0.2, 0.02, 0.6), { p: [0, -0.1, 0], color: 0x8e8a80, jitter: 0.004, w: { grime: 0, dust: 0.3, moss: 0.15 } });
  k.add(mat('concrete'), bbox(W + 0.4, 0.1, 1.6, 0.02, 0.6), { p: [0, -0.12, zF + 0.85], r: [0.05, 0, 0], color: 0x88847a, w: { grime: 0.3, moss: 0.5, mossLow: 0.5, mossH: 0.05 } });
  const oil = texMat('oilstain', () => stainTex(seed + 1, '12,10,8'), { transparent: true, decal: true });
  for (let i = 0; i < 6; i++) k.add(oil, G('oilq', () => quad(1.6, 1.6)), { p: [0.4 + (rng() - 0.5) * 3.5, 0.022, (rng() - 0.5) * 4.5], r: [-Math.PI / 2, 0, rng() * 6], s: 0.6 + rng() * 0.8, color: 0xffffff, uv: 'keep', w: false });
  const cr = texMat('crack_g', () => crackTex(seed + 2), { transparent: true, decal: true });
  for (let i = 0; i < 3; i++) k.add(cr, G('crq', () => quad(1.5, 1.5)), { p: [(rng() - 0.5) * 6, 0.023, (rng() - 0.5) * 5], r: [-Math.PI / 2, 0, rng() * 6], color: 0xffffff, uv: 'keep', w: false });

  // ---- walls ---------------------------------------------------------------------------------
  const wallMat = mat('concrete');
  const wallW = { grime: 0.75, grimeH: 1.1, streak: 0.8, streakColor: 0x3a3020, mossLow: 0.4, mossH: 0.5 };
  const paintFn = (axis) => (p, n, c) => {
    if ((axis === 'z' ? n.z : n.x) > 0.5) {
      c.lerp(p.y < 1.05 ? _teal : _cream, 0.75);
      if (Math.abs(p.y - 1.05) < 0.025) c.multiplyScalar(0.6);
      const pn = noise.noise3D(p.x * 2.5, p.y * 2.5, p.z * 2.5);
      if (pn > 0.45) c.lerp(_bare, (pn - 0.45) * 2.5);
    }
  };
  k.add(wallMat, bbox(W, HB + 0.1, 0.2, 0.02, 0.3), { p: [0, 0, zB], color: 0xb8b4a0, w: wallW, colorFn: paintFn('z') });
  k.add(wallMat, bbox(D, HB + 0.1, 0.2, 0.02, 0.3), { p: [xL, 0, 0], r: Math.PI / 2, color: 0xb8b4a0, w: wallW, deform: (p) => { p.y *= 1 + ((p.x + D / 2) / D) * ((HF - HB) / HB) * 1.0; }, colorFn: paintFn('x') });
  // right side: half block wall + rusty corrugated sheet above
  k.add(wallMat, bbox(D, 1.3, 0.2, 0.02, 0.4), { p: [xR, 0, 0], r: Math.PI / 2, color: 0xa8a490, w: wallW });
  k.add(mat('corrugated'), bevelBox(D - 0.3, HB - 1.3, 0.02, 0.005, 0.15), {
    p: [xR + 0.02, 1.3 + (HB - 1.3) / 2, -0.15], r: Math.PI / 2, color: 0x7a6250, w: { grime: 0, streak: 0.4, vary: 0.3 },
    deform: (p) => { p.z += Math.sin(p.x * 2 * Math.PI / 0.076) * 0.012; },
    colorFn: (p, n, c, lp) => { const r = noise.noise2D(lp.x * 3, lp.y * 0.5); c.lerp(_rust, Math.max(0, r) * 0.9); },
  });
  out.colliders.push({ x: 0, z: zB, hx: W / 2, hz: 0.12, yaw: 0 }, { x: xL, z: 0, hx: 0.12, hz: D / 2, yaw: 0 }, { x: xR, z: 0, hx: 0.12, hz: D / 2, yaw: 0 });

  // ---- front frame: steel columns, beam, sign, folded accordion gate --------------------------
  // rolled H-section steel columns on bolted base plates + an I-beam lintel (painted teal-grey)
  for (const x of [xL + 0.1, xR - 0.1]) {
    k.add(mat('metal'), G('hcol:' + HF, () => steelSection(HF - 0.02, 0.16, 0.15, 0.012, 0.008)), { p: [x, 0.02, zF - 0.1], r: Math.PI / 2, color: 0x3a4a52, w: { grime: 0.7, grimeH: 0.9, streak: 0.8, streakColor: 0x6a3a1a } });
    k.add(mat('metal'), G('hbase', () => bbox(0.26, 0.02, 0.26, 0.004, 0.2)), { p: [x, 0, zF - 0.1], color: 0x2e3a40, w: { grime: 0.8, streak: 0.5 } });
    for (const [bx, bz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add(mat('rust'), G('hbolt', () => cyl(0.012, 0.012, 0.03, 6, 0.003)), { p: [x + bx * 0.1, 0.02, zF - 0.1 + bz * 0.1], color: 0x5a3a20, w: false });
    out.colliders.push({ x, z: zF - 0.1, r: 0.12 });
  }
  k.add(mat('metal'), G('ibeam:' + W, () => steelSection(W + 0.3, 0.26, 0.14, 0.012, 0.008).rotateZ(Math.PI / 2).translate((W + 0.3) / 2, 0, 0)), { p: [0, HF - 0.1 + 0.13, zF - 0.1], r: [Math.PI / 2, 0, 0], color: 0x3a4a52, w: { grime: 0, streak: 0.7, streakColor: 0x6a3a1a } });
  // accordion folding gate bunched on the left
  for (let i = 0; i < 9; i++) {
    k.add(mat('metal'), G('gatebar', () => bbox(0.03, HF - 0.3, 0.03, 0.004, 0.4)), { p: [xL + 0.32 + i * 0.045, 0.02, zF - 0.05 + (i % 2) * 0.05], color: 0x4a5a5a, w: { grime: 0.6, streak: 0.6 } });
  }
  k.add(mat('metal'), bbox(0.5, 0.06, 0.12, 0.005, 0.2), { p: [xL + 0.5, HF - 0.32, zF - 0.03], color: 0x3a4a4a });

  // ---- roof: corrugated sheets on steel purlins, mono-pitch to the back -----------------------
  const slope = Math.atan2(HF - HB, D);
  const rlen = Math.hypot(D + 0.9, HF - HB);
  k.add(mat('corrugated'), bevelBox(W + 0.6, 0.02, rlen, 0.005, [0.2, 1, 0.3]), {
    p: [0, (HF + HB) / 2 + 0.05, 0.2], r: [slope, 0, 0], color: 0x7a5e4a, w: { grime: 0, moss: 0.35, vary: 0.25 },
    deform: (p) => { p.y += Math.sin(p.x * 2 * Math.PI / 0.076) * 0.012 + noise.noise2D(p.x * 0.6, p.z * 0.6) * 0.03; },
    colorFn: (p, n, c, lp) => {
      const r = noise.noise2D(lp.x * 2.6, 0.5) * 0.6 + noise.noise2D(lp.x * 9, lp.z * 0.5) * 0.4;
      c.lerp(_rust, Math.max(0, r) * 0.95);
      // translucent fibreglass skylight sheets (pale)
      if (Math.floor((lp.x + 10) / 0.9) % 4 === 1 && n.y < 0) c.lerp(_fibre, 0.55);
    },
  });
  for (let i = 0; i < 5; i++) {
    const z = zB + 0.3 + i * ((D - 0.4) / 4);
    k.add(mat('metal'), G('purlin', () => bbox(W + 0.5, 0.1, 0.05, 0.005, 0.5)), { p: [0, roofY(z) - 0.12, z], color: 0x4a4a46, w: { grime: 0, streak: 0.6, dust: 0.6 } });
  }
  for (const x of [-W / 4, W / 4]) {
    k.add(mat('metal'), bbox(0.08, 0.12, D, 0.005, 0.5), { p: [x, (HF + HB) / 2 - 0.2, 0], r: [slope, 0, 0], color: 0x4a4a46, w: { grime: 0, dust: 0.5 } });
  }

  // ---- the single fluorescent tube, hanging from the middle purlin ------------------------------
  const lampZ = -0.2;
  k.push([0.3, roofY(lampZ) - 0.2, lampZ]);
  const fl = hangingFluorescent(k, group, { broken: false, dying: false, chain: 0.55, seed: seed + 4 });
  k.pop();
  out.lampControllers.push(...fl.controllers);
  out.lampAnchor = anchor(group, 'lamp', fl.anchorPos.x, fl.anchorPos.y, fl.anchorPos.z);
  out.lightSpec = lightSpec('fluorescent', out.lampAnchor, { intensity: 16, distance: 13, beam: false });
  out.lights.push(out.lightSpec);

  // ---- left wall: tall shelving units crammed with stuff -----------------------------------------
  for (let u = 0; u < 2; u++) {
    const sz = -2.6 + u * 1.35;
    k.at([xL + 0.35, 0, sz], Math.PI / 2, null, () => {
      const ys = shelfUnit(k, { w: 1.25, d: 0.45, h: 2.1, n: 5, color: 0x5a6a68 });
      k.details(() => ys.forEach((y, i) => { if (i > 0) fillShelf(k, -0.6, y, 0, 1.2, 0.4, rng, i < 2 ? 'parts' : 'mixed'); }));
    });
    out.colliders.push({ x: xL + 0.35, z: sz, hx: 0.25, hz: 0.65, yaw: 0 });
  }
  // ---- back wall: workbench, pegboard, calendar, painting, wall altar ------------------------------
  const bx = -1.6, bz = zB + 0.42;
  k.add(mat('wood'), bbox(2.6, 0.07, 0.7, 0.01, 0.3), { p: [bx, 0.86, bz], color: 0x5a4430, w: { dust: 0.2, grime: 0.0 }, colorFn: (p, n, c) => { if (n.y > 0.5 && noise.noise2D(p.x * 4, p.z * 4) > 0.3) c.multiplyScalar(0.55); } });
  for (const sx of [-1.2, 1.2]) for (const sz of [-0.28, 0.28]) k.add(mat('metal'), G('wbleg', () => bbox(0.06, 0.86, 0.06, 0.006, 0.3)), { p: [bx + sx, 0, bz + sz], color: 0x3a3a38, w: { grime: 0.7 } });
  // vise
  if (!useAsset(k, 'bench_vice_01', { p: [bx - 1.05, 0.93, bz + 0.18], r: 0 }, { fit: { d: 0.38 }, w: { grime: 0.2, dust: 0.2 } })) {
    k.add(mat('metal'), G('vise', () => bbox(0.12, 0.12, 0.28, 0.01, 0.1)), { p: [bx - 1.1, 0.93, bz + 0.2], color: 0x2a4a6a, w: { grime: 0.2 } });
    k.add(mat('metal'), G('vise2', () => bbox(0.16, 0.06, 0.06, 0.008, 0.1)), { p: [bx - 1.1, 1.05, bz + 0.33], color: 0x2a4a6a });
  }
  // pegboard + tools
  k.add(mat('wood'), bbox(1.8, 0.9, 0.02, 0.004, 0.3), { p: [bx, 1.25, zB + 0.11], color: 0x8a7458, w: { grime: 0, streak: 0.5, dust: 0.3 }, colorFn: (p, n, c, lp) => { if (Math.sin(lp.x * 160) * Math.sin(lp.y * 160) > 0.92) c.multiplyScalar(0.3); } });
  k.details(() => pegTools(k, bx - 0.75, 1.85, zB + 0.13, rng));
  // stuff on the bench: radio-cassette, a tin
  k.details(() => {
    // radio-cassette player (CC0 Poly Haven) on the right end of the bench: the radio anchor
    useAsset(k, 'portable_cassette_player', { p: [bx + 0.9, 0.93, bz + 0.05], r: -0.25 }, { fit: { w: 0.24 }, w: { dust: 0.4, grime: 0.1 } });
    if (!useAsset(k, 'cleaner_tin_01', { p: [bx - 0.5, 0.93, bz - 0.1], r: 0.6 }, { fit: { h: 0.13 }, w: { dust: 0.3 } })) can(k, { p: [bx - 0.5, 0.93, bz - 0.1], h: 0.14, rad: 0.05, color: 0x9a9080 }); // on the bench top (0.93)
    // more of Ah Kong's hand tools on the bench (2K CC0 scans, true size)
    useAsset(k, 'retro_multimeter', { p: [bx - 0.2, 0.93, bz - 0.2], r: 0.25 }, { w: { dust: 0.3, grime: 0.1 } });
    layTool(k, 'ratchet_wrench', [bx + 0.62, 0.93, bz + 0.22], -0.6, { w: { grime: 0.2 } });
    useAsset(k, 'small_plastic_torch', { p: [bx + 1.15, 0.93, bz + 0.12], r: 1.2 }, { w: { dust: 0.3 } });
    layTool(k, 'tongue_groove_pliers', [bx - 0.62, 0.93, bz - 0.22], 2.6, { w: { grime: 0.2 } });
    // groceries Ah Kong keeps by the radio + a storage bin under the bench (CC0 Poly Haven)
    useAsset(k, 'oil_tin', { p: [bx - 0.72, 0.93, bz + 0.15], r: 0.1 }, { fit: { h: 0.2 }, w: { dust: 0.3, grime: 0.1 } });
    useAsset(k, 'plastic_container', { p: [bx + 0.35, 0, bz + 0.02], r: 0.04 }, { fit: { w: 0.7 }, w: { dust: 0.6, grime: 0.3 } });
  });
  // calendar (signTex) + framed painting + family photo on the back wall
  k.add(signMat('calendar', { variant: 'buddha' }), G('calendarq', () => quad(0.5, 0.708, 2, 3)), { p: [0.9, 1.75, zB + 0.11], r: [0, 0, 0.02], color: 0xe0d8c8, uv: 'keep', w: { vary: 0.3, grime: 0 }, deform: (p) => { p.z += Math.max(0, -p.y - 0.2) * 0.12; } });
  out.calendarAnchor = anchor(group, 'calendar', 0.9, 1.75, zB + 0.13);
  // ornate gold frame + abstract flame painting (reference 5)
  k.at([xL + 0.11, 1.75, 0.6], Math.PI / 2, null, () => {
    const fr = new THREE.Shape();
    fr.moveTo(-0.42, -0.52); fr.lineTo(0.42, -0.52); fr.lineTo(0.42, 0.52); fr.lineTo(-0.42, 0.52); fr.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-0.33, -0.43); hole.lineTo(0.33, -0.43); hole.lineTo(0.33, 0.43); hole.lineTo(-0.33, 0.43); hole.closePath();
    fr.holes.push(hole);
    k.add(mat('gold'), G('frame', () => extrude(fr, 0.06, 0.015)), { color: 0xb88a3a, w: { grime: 0, dust: 0.5, vary: 0.3 }, colorFn: (p, n, c, lp) => { if (Math.sin(lp.x * 60 + lp.y * 60) > 0.6) c.multiplyScalar(0.6); } });
    k.add(signMat('picture', { variant: 'temple' }), G('paintq', () => quad(0.67, 0.87)), { p: [0, 0, 0.012], color: 0xffffff, uv: 'keep', w: false });
  });
  // old photo of a young man with a taxi, tucked into the frame corner
  k.add(signMat('picture', { variant: 'snapshot' }), G('photoq', () => quad(0.09, 0.12)), { p: [xL + 0.15, 1.35, 0.95], r: [0, Math.PI / 2, 0.15], color: 0xffffff, uv: 'keep', w: false });
  // wall clock (stopped): CC0 Poly Haven model
  useAsset(k, 'wall_clock', { p: [2.3, 2.19, zB + 0.135], r: 0 }, { fit: { w: 0.32 }, w: { dust: 0.5, grime: 0.1 } });
  // an older calendar left behind the new one
  {
    card(k, 'calendar', { variant: 'buddha_2' }, { p: [0.84, 1.72, zB + 0.106], r: [0, 0, -0.04], w: 0.48, torn: 0.5, curl: 0.03, seed: 77, wt: { vary: 0.4, grime: 0.3, ground: 1.2 } });
  }
  // layered wall dressing (reference 5: every wall covered): old posters, notices, water stains
  const posterAt = (v, x, y, z, ry, w = 0.42, rz = 0) => k.add(signMat('poster', { variant: v }), G('gposter2', () => quad(0.42, 0.594, 2, 3)), { p: [x, y, z], r: [0, ry, rz], s: w / 0.42, color: 0xc8c0b0, uv: 'keep', w: { vary: 0.35, grime: 0.15, grimeH: 0.2, ground: y - 0.3 }, deform: (p) => { p.z += Math.max(0, -p.y - 0.18) * 0.1 + Math.sin(p.x * 20) * 0.003; } });
  posterAt(0, 1.0, 2.05, zB + 0.112, 0, 0.42, 0.03);
  posterAt(3, -3.1, 2.75, zB + 0.112, 0, 0.36, -0.04);
  posterAt(4, 2.75, 2.45, zB + 0.112, 0, 0.4, 0.02);
  posterAt(5, xL + 0.112, 2.55, -0.35, Math.PI / 2, 0.38, -0.03);
  posterAt(2, xL + 0.112, 2.6, 1.55, Math.PI / 2, 0.42, 0.04);
  for (const [i, x, y, z, ry, rz] of [[4, 1.35, 1.55, zB + 0.113, 0, 0.08], [5, -3.4, 1.15, zB + 0.113, 0, -0.04], [6, 2.2, 1.0, zB + 0.113, 0, 0.03], [7, xL + 0.113, 1.25, -0.6, Math.PI / 2, 0.05]]) {
    k.add(texMat('noticeG' + i, () => noticeTex(i), { decal: true }), G('noticeq', () => quad(0.21, 0.29)), { p: [x, y, z], r: [0, ry, rz], color: 0xffffff, uv: 'keep', w: { vary: 0.3, grime: 0 } });
  }
  const wstain = texMat('wallstain', () => stainTex(seed + 9, '42,38,32'), { transparent: true, decal: true });
  for (const [x, y, z, ry, sw, sh] of [[-0.9, 2.7, zB + 0.105, 0, 1.6, 1.4], [2.9, 1.0, zB + 0.105, 0, 1.4, 1.8], [xL + 0.105, 2.4, -1.9, Math.PI / 2, 2.0, 1.5], [xL + 0.105, 0.5, 1.0, Math.PI / 2, 1.8, 1.0]]) {
    k.add(wstain, G('wstainq', () => quad(1, 1)), { p: [x, y, z], r: [0, ry, 0], s: [sw, sh, 1], color: 0xffffff, uv: 'keep', w: false });
  }
  // notices + a little graffiti/tally marks
  k.add(texMat('notice3', () => noticeTex(3), { decal: true }), G('noticeq', () => quad(0.21, 0.29)), { p: [1.5, 1.6, zB + 0.11], r: [0, 0, -0.05], color: 0xffffff, uv: 'keep', w: false });
  k.add(signMat('poster', { variant: 1 }), G('gposter', () => quad(0.45, 0.643)), { p: [xR - 0.11, 2.05, -1.6], r: [0, -Math.PI / 2, 0.03], color: 0xc8c0b0, uv: 'keep', w: { vary: 0.35, grime: 0 } });

  // (no wall altar: the garage's shrine is the spirit house outside)

  // ---- old man's corner: plastic table + chairs, ashtray, tea, newspaper, fan -------
  const tx = -2.35, tz = 1.35;
  oldManCorner(k, group, out, seed, rng, tx, tz);
  waterJar(k, { p: [xL + 0.55, 0, zF - 0.7], size: 1.05, lid: true, moss: 0.4 });
  out.colliders.push({ x: xL + 0.55, z: zF - 0.7, r: 0.4 });

  // ---- right side / back-right: tyres, drums, hose, engine parts --------------
  k.details(() => {
    for (let i = 0; i < 5; i++) tire(k, { p: [xR - 0.55 + (rng() - 0.5) * 0.05, i * 0.19, zB + 0.7], r: rng() * 6 });
    for (let i = 0; i < 3; i++) tire(k, { p: [xR - 1.35, i * 0.19, zB + 0.6], r: rng() * 6, rad: 0.3 });
    tire(k, { p: [xR - 0.4, 0, zB + 1.55], upright: true, r: Math.PI / 2 - 0.25, rad: 0.31 });
    // blue plastic water barrel (CC0) instead of a second steel drum
    if (!useAsset(k, 'Barrel_02', { p: [xR - 0.5, 0, 0.6], r: 0.5 }, { fit: { h: 0.88 }, w: { grime: 0.4, grimeH: 0.3, dust: 0.3 } })) oilDrum(k, { p: [xR - 0.5, 0, 0.6], color: 0x2a4a7a });
    oilDrum(k, { p: [xR - 0.5, 0, 1.25], rusty: true, color: 0x7a3a1a });
    crate(k, { p: [xR - 0.5, 0.88, 0.9], kind: 'plastic', color: 0x2a6a3a });
    coil(k, { p: [xR - 0.13, 1.75, 2.4], r: [0, Math.PI / 2, 0], rad: 0.3, thick: 0.014, loops: 5, color: 0x2a6a3a, mat: 'plastic', seed: 8 });
    // jerry can
    if (!useAsset(k, 'plastic_jerrycan', { p: [xR - 1.0, 0, -0.9], r: -0.2 }, { fit: { h: 0.4 }, color: 0xb83a24, w: { grime: 0.5 } })) k.add(mat('plastic'), G('jerry', () => bbox(0.34, 0.42, 0.16, 0.03, 0.1)), { p: [xR - 1.0, 0, -0.9], r: -0.2, color: 0xa82a1a, w: { grime: 0.5 } });
    // pallet (slatted) + an inline-four engine pulled from a taxi, waiting to be rebuilt
    for (let i = 0; i < 5; i++) k.add(mat('wood'), G('palslat', () => bbox(0.9, 0.022, 0.13, 0.004, 0.2)), { p: [-0.2, 0.098, zB + 1.15 + i * 0.175], r: [0, 0, (i % 2 ? 1 : -1) * 0.004], color: 0x8a6a48, w: { grime: 0.5 } });
    for (const x of [-0.6, -0.2, 0.2]) k.add(mat('wood'), G('palrun', () => bbox(0.09, 0.098, 0.8, 0.006, 0.2)), { p: [x, 0, zB + 1.5], color: 0x7a5a3a, w: { grime: 0.6 } });
    engine(k, [-0.2, 0.12, zB + 1.5], 0.25);
    // scattered small parts on the floor + rags
    for (let i = 0; i < 6; i++) k.add(mat('galv'), G('bolt', () => cyl(0.008, 0.008, 0.05, 6, 0.002).rotateZ(Math.PI / 2)), { p: [0.8 + rng() * 1.5, 0.01, -1 + rng() * 2], r: rng() * 6, color: 0x8a8a84, w: false });
  });
  out.colliders.push({ x: xR - 0.6, z: zB + 0.9, hx: 0.6, hz: 0.6, yaw: 0 }, { x: xR - 0.5, z: 0.95, hx: 0.35, hz: 0.7, yaw: 0 }, { x: -0.2, z: zB + 1.5, hx: 0.45, hz: 0.4, yaw: 0 }, { x: bx, z: bz, hx: 1.3, hz: 0.38, yaw: 0 });

  // ---- extra clutter: wall shelf of bottles over the bench, boxes, hubcaps,
  //      fan belts, buckets, cardboard on the floor -----------------------------
  k.add(mat('wood'), bbox(2.2, 0.04, 0.28, 0.006, 0.3), { p: [bx, 2.25 - 0.55, zB + 0.24], color: 0x6a5038, w: { dust: 0.7 } });
  for (const sx of [-1, 1]) k.add(mat('metal'), G('wsbr', () => bbox(0.03, 0.2, 0.22, 0.004, 0.1)), { p: [bx + sx * 1.0, 1.5, zB + 0.21], color: 0x3a3a38, w: false });
  k.details(() => {
    fillShelf(k, bx - 1.05, 1.74, zB + 0.24, 1.0, 0.24, rng, 'mixed');
    for (let i = 0; i < 4; i++) bottle(k, { p: [bx + 0.55 + i * 0.1, 1.74, zB + 0.24], kind: i % 2 ? 'whisky' : 'small', color: [0x7a4a1a, 0x2a5a2a, 0xa83a1a, 0xc8c0a0][i] });
    // cardboard boxes (CC0) stacked on the floor back-right
    if (hasAsset('cardboard_box_01')) {
      const bs = assetSize('cardboard_box_01');
      for (let i = 0; i < 2; i++) addAsset(k, 'cardboard_box_01', { p: [1.6 + (rng() - 0.5) * 0.12, i * bs.y * 0.82, zB + 0.33], r: Math.PI / 2 + (rng() - 0.5) * 0.3, s: 0.82, w: { dust: 0.8, grime: 0.1 } });
    }
    // hubcaps + fan belts on the back wall
    for (let i = 0; i < 3; i++) k.add(mat('galv'), G('hubcap', () => lathe([[0, 0.03], [0.1, 0.025], [0.17, 0.01], [0.18, 0]], 18).rotateX(Math.PI / 2)), { p: [2.5 + i * 0.4, 1.4 + (i % 2) * 0.35, zB + 0.11], color: 0xb0b0a8, w: { grime: 0, dust: 0.4, streak: 0.4 } });
    for (let i = 0; i < 4; i++) k.add(mat('rubber'), G('belt' + i, () => torus(0.12 + i * 0.03, 0.008, 3, 20).scale(0.6, 1.3, 1)), { p: [3.55, 1.95 - i * 0.03, zB + 0.13], color: 0x1a1a1a, w: false });
    // buckets + broom + cardboard on the floor
    const chest = useAsset(k, 'metal_tool_chest', { p: [0.55, 0, zB + 0.34], r: 0 }, { fit: { h: 0.66 }, w: { grime: 0.4, dust: 0.4, streak: 0.3 } });
    if (chest) {
      out.colliders.push({ x: 0.55, z: zB + 0.34, hx: 0.36, hz: 0.24, yaw: 0 });
      // an old wood-cased TV on the chest (muay thai on Sunday nights)
      useAsset(k, 'Television_01', { p: [0.55, 0.66, zB + 0.36], r: 0.12 }, { fit: { w: 0.56 }, w: { dust: 0.6, grime: 0 } });
    }
    const bucket = (color) => (lk) => lk.add(mat('plastic'), G('bucket', () => lathe([[0, 0], [0.13, 0], [0.15, 0.28], [0.145, 0.28], [0.125, 0.01], [0, 0.01]], 14)), { color, w: { grime: 0.5 } });
    looseItem(out, group, seed + 44, chest ? [1.3, 0, zB + 0.85] : [0.6, 0, zB + 0.45], 0.4, bucket(0x2a5a9a), 'light');
    looseItem(out, group, seed + 45, chest ? [1.7, 0.15, zB + 1.0] : [0.95, 0.15, zB + 0.6], [Math.PI / 2, 0.9, 0, 'YXZ'], bucket(0xd8b030), 'light'); // knocked over
    // (no broom: the leaning one floated off the floor)
    k.add(mat('paper'), G('cardboardfloor', () => bbox(0.9, 0.01, 1.6, 0.002, 0.3)), { p: [1.3, 0.0, 2.3], r: 0.35, color: 0x9a7a52, w: { grime: 0.8, grimeH: 0.05 } });
    // clothesline with rags across the back-left corner
    k.add(mat('dark'), tube(sagCurveG(V(xL + 0.15, 2.5, zB + 0.8), V(xL + 2.2, 2.5, zB + 0.15)), 0.004, 3), { color: 0x2a2a2a, w: false });
    // rags pegged by their corners: verlet cloth, swaying in the draught from the open front
    for (let i = 0; i < 3; i++) hangCloth(k, mat('cloth_static'), 0.3, 0.42, { p: [xL + 0.55 + i * 0.6, 2.47 - i * 0.02, zB + 0.68 - i * 0.2], r: [0, 0.32, 0], color: [0x6a7a8a, 0xb8a888, 0x8a3a2a][i], w: { vary: 0.3 }, nu: 3, nv: 5, pin: 'corners', wind: 0.35, deform: (p) => { p.z += Math.sin(p.x * 12) * 0.02; } });
  });

  // ---- real (CC0) models when loaded: steel rack on the right wall, propane tank by the bench,
  //      hand truck by the right column, a metal stool at the bench --------------------------
  if (hasAsset('worn_metal_rack')) {
    const rx = xR - 0.44, rz = -0.62;
    addAsset(k, 'worn_metal_rack', { p: [rx, 0, rz], r: -Math.PI / 2, w: { dust: 0.6, grime: 0.5, streak: 0.4 } });
    const sz = assetSize('worn_metal_rack');
    const shelves = assetShelves('worn_metal_rack').filter((y) => y > 0.2 && y < sz.y - 0.05);
    // clutter on each shelf: rack local +X = garage -Z after the yaw; fillShelf works in world X,
    // so push a frame turned back to rack space
    k.details(() => k.at([rx, 0, rz], -Math.PI / 2, null, () => shelves.forEach((y, i) => fillShelf(k, -sz.x / 2 + 0.03, y, 0, sz.x - 0.06, sz.z * 0.8, rng, i % 2 ? 'parts' : 'mixed'))));
    out.colliders.push({ x: rx, z: rz, hx: sz.z / 2, hz: sz.x / 2, yaw: 0 });
  }
  // second steel shelf on the left wall by the entrance, loaded with tins and boxes
  if (hasAsset('steel_frame_shelves_02')) {
    const sx2 = xL + 0.36, sz2 = 2.15;
    addAsset(k, 'steel_frame_shelves_02', { p: [sx2, 0, sz2], r: Math.PI / 2, w: { dust: 0.6, grime: 0.5, streak: 0.4 } });
    const ss = assetSize('steel_frame_shelves_02');
    const sh2 = assetShelves('steel_frame_shelves_02').filter((y) => y > 0.15 && y < ss.y - 0.05);
    k.details(() => k.at([sx2, 0, sz2], Math.PI / 2, null, () => sh2.forEach((y, i) => fillShelf(k, -ss.x / 2 + 0.03, y, 0, ss.x - 0.06, ss.z * 0.8, rng, i % 2 ? 'mixed' : 'parts'))));
    out.colliders.push({ x: sx2, z: sz2, hx: ss.z / 2, hz: ss.x / 2, yaw: 0 });
  }
  // ---- wall electrics: breaker box, conduits to the tube and the switch, an extension cord ------
  const pbx = xL + 0.12, pby = 1.55, pbz = 3.0;
  if (!useAsset(k, 'power_box_01', { p: [pbx + 0.2, pby, pbz], r: Math.PI / 2 }, { fit: { h: 0.42 }, w: { grime: 0.4, streak: 0.6, dust: 0.3 } })) {
    k.add(mat('metal'), bbox(0.06, 0.42, 0.34, 0.008, 0.1), { p: [pbx + 0.03, pby, pbz], color: 0x8a8a80, w: { streak: 0.6 } });
  }
  const conduit = (pts, r = 0.012) => k.add(mat('plastic'), tube(pts, r, 5), { color: 0xc8c4b4, w: { dust: 0.5, grime: 0.3, streak: 0.3 } });
  conduit([V(pbx, pby + 0.44, pbz - 0.05), V(pbx, HB + 0.05, pbz - 0.05)]);
  conduit([V(pbx, HB - 0.12, pbz - 0.05), V(pbx, HB - 0.12, zB + 0.12), V(-0.6, HB - 0.12, zB + 0.12)]);
  conduit([V(xL + 0.12, 1.32, zF - 0.45), V(xL + 0.12, pby - 0.02, zF - 0.45), V(pbx, pby - 0.02, pbz - 0.2)], 0.01);
  for (let i = 0; i < 6; i++) k.add(mat('galv'), G('cclip', () => bbox(0.03, 0.02, 0.035, 0.003, 0.05)), { p: [xL + 0.115, 0.6 + i * 0.45 > HB ? HB - 0.13 : pby + 0.5 + i * 0.25, pbz - 0.05], color: 0x8a8a84, w: false });
  k.add(mat('plastic'), G('switchbox', () => bbox(0.03, 0.12, 0.08, 0.006, 0.05)), { p: [xL + 0.115, 1.25, zF - 0.45], color: 0xd8d0c0, w: { grime: 0.6, dust: 0.3 } });
  k.add(mat('plastic'), G('switchrocker', () => bbox(0.012, 0.035, 0.025, 0.003, 0.03)), { p: [xL + 0.135, 1.29, zF - 0.45], color: 0x3a3a3a, w: false });
  k.details(() => {
    // orange extension cord from the switch box sagging down to a power strip on the floor
    k.add(mat('plastic'), tube(smoothPath([V(xL + 0.14, 1.25, zF - 0.42), V(xL + 0.3, 0.7, zF - 0.5), V(xL + 0.45, 0.05, zF - 0.7), V(xL + 1.0, 0.012, zF - 1.1), V(tx - 0.5, 0.012, tz + 1.0)], 24), 0.007, 4), { color: 0xd8701a, w: { grime: 0.4 } });
    k.add(mat('plastic'), G('powerstrip', () => bbox(0.28, 0.035, 0.06, 0.008, 0.05)), { p: [tx - 0.5, 0, tz + 1.0], r: 0.4, color: 0xe0dcd0, w: { grime: 0.5 } });
    looseItem(out, group, seed + 46, [tx + 0.55, 0, tz + 0.95], -0.7, (lk) => useAsset(lk, 'folding_wooden_stool', { p: [0, 0, 0] }, { fit: { h: 0.44 }, w: { grime: 0.3, dust: 0.3 } }));
    useAsset(k, 'dustpan', { p: [xL + 0.3, 0, zF - 0.95], r: [0, 1.2, 0] }, { w: { grime: 0.5 } });
  });
  k.details(() => {
    useAsset(k, 'propane_tank', { p: [bx + 1.55, 0, bz + 0.05], r: 0.6 }, { fit: { h: 0.55 }, w: { grime: 0.5, streak: 0.5 } });
    looseItem(out, group, seed + 47, [bx - 0.2, 0, bz + 0.72], 0.3, (lk) => useAsset(lk, 'metal_stool_02', { p: [0, 0, 0] }, { fit: { h: 0.62 }, w: { dust: 0.3, grime: 0.4 } }));
    if (useAsset(k, 'hand_truck', { p: [xR - 0.75, 0, zF - 0.85], r: [-0.18, -0.5, 0, 'YXZ'] }, { w: { grime: 0.5, streak: 0.5 } })) out.colliders.push({ x: xR - 0.75, z: zF - 0.85, r: 0.3 });
    useAsset(k, 'cement_bag', { p: [0.75, 0, zB + 1.35], r: 0.3 }, { fit: { w: 0.42 }, w: { dust: 0.8 } });
    // more workshop gear: tyre pump + rusty rim by the tyre stacks, toolbox under the bench,
    // pliers / screwdrivers / oil can on the bench, a metal jerrycan, Ah Kong's electric kettle
    looseItem(out, group, seed + 48, [xR - 1.0, 0, zB + 1.45], [0.25, -0.8, 0.1, 'YXZ'], (lk) => useAsset(lk, 'tire_pump', { p: [0, 0, 0] }, { w: { grime: 0.4, dust: 0.3 } }), 'light');
    useAsset(k, 'rusted_wheel_rim_01', { p: [xR - 0.2, 0, zB + 2.25], r: [0, -Math.PI / 2, 0.12] }, { fit: { h: 0.4 }, w: { streak: 0.4 } });
    looseItem(out, group, seed + 49, [bx - 0.75, 0, bz + 0.05], 0.15, (lk) => useAsset(lk, 'metal_toolbox', { p: [0, 0, 0] }, { fit: { w: 0.45 }, w: { grime: 0.4, dust: 0.4 } }));
    // tools left where they were dropped: on the bench at odd angles, a few spilt on the floor
    // (bench tools are static: the loose-prop solver has one floor, they would drop through the bench)
    layTool(k, 'pliers', [bx - 0.35, 0.93, bz + 0.2], 0.7 + rng() * 0.4, { w: false });
    layTool(k, 'screwdrivers_02', [bx + 0.05, 0.93, bz + 0.22], -0.4 + rng() * 0.5, { w: false });
    looseItem(out, group, seed + 52, [bx - 0.48, 0.0, bz + 0.62], 1.9 + rng(), (lk) => useAsset(lk, 'adjustable_wrench', { p: [0, 0, 0] }, { w: false }), 'light');
    useAsset(k, 'small_oil_can_01', { p: [bx + 0.55, 0.93, bz - 0.12], r: 2.2 }, { w: { grime: 0.3 } });
    looseItem(out, group, seed + 54, [bx + 0.35, 0.0, bz + 0.85], 0.6 + rng(), (lk) => useAsset(lk, 'combination_wrench', { p: [0, 0, 0] }, { w: { grime: 0.3 } }), 'light');
    looseItem(out, group, seed + 55, [bx - 0.9, 0.0, bz + 0.95], -0.3 + rng(), (lk) => useAsset(lk, 'flathead_screwdriver', { p: [0, 0, 0] }, { w: false }), 'light');
    // rags: one draped over the bench front, one over the oil drum, one thrown on the floor
    rag(k, { p: [bx + 0.2, 0.935, bz + 0.05], r: 0.15, w: 0.34, d: 0.5, edge: 0.18, color: 0x5a4a3a, seed: 3 });
    rag(k, { p: [xR - 0.5, 0.885, 0.45], r: 2.4, w: 0.3, d: 0.48, edge: 0.12, color: 0x8a3a2a, seed: 5 });
    rag(k, { p: [bx - 0.1, 0.0, bz + 1.05], r: 0.9, w: 0.32, d: 0.4, color: 0x6a7a8a, seed: 7 });
    looseItem(out, group, seed + 56, [xR - 1.45, 0, -1.25], 1.3, (lk) => useAsset(lk, 'metal_jerrycan', { p: [0, 0, 0] }, { fit: { h: 0.45 }, w: { grime: 0.5, streak: 0.5 } }));
  });

  group.add(k.build({ name: 'garage', detailDistance: 45 }));
  // ---- gameplay anchors -------------------------------------------------------------------------
  out.taxiSpot = anchor(group, 'taxiSpot', 1.25, 0, 0.3, Math.PI); // taxi faces the road (+Z)
  out.bikeSpot = anchor(group, 'bikeSpot', -2.6, 0, zF + 1.7, Math.PI * 0.8);
  out.playerArrive = anchor(group, 'arrive', -1.4, 0, zF + 1.2, 0);
  out.radioAnchor = anchor(group, 'radio', bx + 0.9, 1.0, bz + 0.05);
  out.walkSurfaces = [{ x: 0, z: 0, hx: W / 2, hz: D / 2, yaw: 0, y: 0.02 }];
  return out;
}
const _teal = new THREE.Color(0x4a7a74);
const _cream = new THREE.Color(0xd8d0b0);
const _bare = new THREE.Color(0x8a8478);
const _rust = new THREE.Color(0x6a3418);
const _fibre = new THREE.Color(0xc8c8a0);
