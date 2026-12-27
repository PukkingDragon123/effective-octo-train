// The garage as modelled in tools/blender/buildings/garage.py (walls, timber roof, zinc, bench,
// shelves, bed, hoist ...) dressed with real scanned tools and furniture. Same outputs as the
// procedural fallback in garage.js.
import * as THREE from 'three';
import { Kit, bbox, tube, smoothPath, quad, makeRng } from './lib/kit.js';
import { mat, signMat } from './lib/materials.js';
import { lightSpec } from './lib/lights.js';
import { G, rag, tire, crate, oilDrum } from './lib/small.js';
import { addAsset, assetShelves, assetSize } from './lib/assets.js';
import { addBuilding } from './lib/buildings.js';
import { card } from './lib/print.js';
import { hangingFluorescent } from './sala.js';
import { anchor, looseItem, layTool, fillShelf, pegTools, oldManCorner } from './garage.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FY = 0.02; // floor
const SHELF_Y = [0.139, 0.559, 0.979, 1.399, 1.819]; // garage.py shelves()
const BENCH = 0.897;

export function modelledGarage(opts = {}) {
  const seed = opts.seed ?? 9;
  const rng = makeRng(seed * 37 + 11);
  const group = new THREE.Group();
  group.name = 'garageKM9';
  const k = new Kit(seed, { grime: 0.35, grimeH: 0.5, streak: 0.3, vary: 0.2, dust: 0.35 });
  const W = 8.4, D = 7.2, HF = 3.7, HB = 3.15;
  const zF = D / 2, zB = -D / 2, xL = -W / 2, xR = W / 2;
  const roofY = (z) => HB + ((z - zB) / D) * (HF - HB);
  const out = { object: group, colliders: [], lights: [], lampControllers: [], looseProps: [], looseFloor: FY };
  const put = (id, o) => addAsset(k, id, { w: { grime: 0.25, dust: 0.3 }, ...o });

  addBuilding(k, 'garage');
  out.colliders.push({ x: 0, z: zB, hx: W / 2, hz: 0.12, yaw: 0 }, { x: xL, z: 0, hx: 0.12, hz: D / 2, yaw: 0 }, { x: xR, z: 0, hx: 0.12, hz: D / 2, yaw: 0 }, { x: xL + 0.1, z: zF - 0.1, r: 0.16 }, { x: xR - 0.1, z: zF - 0.1, r: 0.14 },
    { x: xL + 0.55, z: zF - 0.18, hx: 0.36, hz: 0.06, yaw: 0 }, { x: xL - 0.62, z: zF + 0.46, r: 0.36 }, { x: xL + 0.6, z: zF - 0.62, r: 0.34 });

  // ---- the single tube on its chains ------------------------------------------------------------
  const lampZ = -0.2;
  k.push([0.3, roofY(lampZ) - 0.2, lampZ]);
  const fl = hangingFluorescent(k, group, { broken: false, dying: false, chain: 0.55, seed: seed + 4, noDiffuser: true });
  k.pop();
  out.lampControllers.push(...fl.controllers);
  out.lampAnchor = anchor(group, 'lamp', fl.anchorPos.x, fl.anchorPos.y, fl.anchorPos.z);
  out.lightSpec = lightSpec('fluorescent', out.lampAnchor, { intensity: 16, distance: 13, beam: false });
  out.lights.push(out.lightSpec);

  // ---- left wall: plank shelves crammed with parts, ladder, steel shelf by the door --------------
  k.details(() => {
    for (const [u, sz] of [[0, -2.6], [1, -1.25]]) {
      k.at([xL + 0.33, 0, sz], Math.PI / 2, null, () => SHELF_Y.forEach((y, i) => fillShelf(k, -0.6, y, 0.01, 1.2, 0.36, rng, i < 2 + u ? 'parts' : 'mixed')));
      out.colliders.push({ x: xL + 0.33, z: sz, hx: 0.25, hz: 0.68, yaw: 0 });
    }
    put('wooden_ladder', { p: [xL + 0.5, FY, -0.12], r: 1.45 });
    out.colliders.push({ x: xL + 0.5, z: -0.12, hx: 0.3, hz: 0.3, yaw: 0 });
    // broom leaning on the wall: foot 0.42 m out, tip on the render
    const lean = Math.asin(0.36 / 1.45);
    put('wooden_broom', { p: [xL + 0.52, FY + 0.015, 0.92], r: [0, 0, lean], w: { grime: 0.3, dust: 0.1 } });
    put('steel_frame_shelves_02', { p: [xL + 0.36, FY, 2.02], r: Math.PI / 2, w: { dust: 0.6, grime: 0.5, streak: 0.4 } });
    const ss = assetSize('steel_frame_shelves_02');
    if (ss) {
      const ys = assetShelves('steel_frame_shelves_02').filter((y) => y > 0.15 && y < ss.y - 0.05);
      k.at([xL + 0.36, FY, 2.02], Math.PI / 2, null, () => ys.forEach((y, i) => fillShelf(k, -ss.x / 2 + 0.03, y, 0, ss.x - 0.06, ss.z * 0.8, rng, i % 2 ? 'mixed' : 'parts')));
      out.colliders.push({ x: xL + 0.36, z: 2.02, hx: ss.z / 2, hz: ss.x / 2, yaw: 0 });
    }
  });

  // ---- bench ------------------------------------------------------------------------------------
  const bx = -1.6, bz = zB + 0.42, b = BENCH;
  out.colliders.push({ x: bx, z: bz + 0.05, hx: 1.3, hz: 0.4, yaw: 0 });
  k.details(() => {
    pegTools(k, bx - 0.75, 1.53, zB + 0.14, rng);
    put('bench_vice_01', { p: [bx - 1.05, b, bz + 0.2], fit: { d: 0.38 } });
    put('portable_cassette_player', { p: [bx + 0.9, b, bz + 0.05], r: -0.25, fit: { w: 0.24 }, w: { dust: 0.4, grime: 0.1 } });
    put('cleaner_tin_01', { p: [bx - 0.5, b, bz - 0.14], r: 0.6, fit: { h: 0.13 } });
    put('retro_multimeter', { p: [bx - 0.2, b, bz - 0.2], r: 0.25 });
    layTool(k, 'ratchet_wrench', [bx + 0.36, b, bz - 0.2], -0.6, { w: { grime: 0.2 } });
    put('small_plastic_torch', { p: [bx + 1.15, b, bz + 0.12], r: 1.2 });
    layTool(k, 'tongue_groove_pliers', [bx - 0.62, b, bz - 0.22], 2.6, { w: { grime: 0.2 } });
    layTool(k, 'pliers', [bx - 0.35, b, bz + 0.2], 0.7 + rng() * 0.4, { w: false });
    layTool(k, 'screwdrivers_02', [bx + 0.05, b, bz + 0.22], -0.4 + rng() * 0.5, { w: false });
    put('small_oil_can_01', { p: [bx + 0.5, b, bz - 0.16], r: 2.2 });
    put('can_rusted', { p: [bx - 0.78, b, bz - 0.18], r: 1, fit: { h: 0.12 } });
    rag(k, { p: [bx + 0.2, b + 0.006, bz + 0.12], r: 0.15, w: 0.34, d: 0.5, edge: 0.18, color: 0x5a4a3a, seed: 3 });
    // under the bench
    put('plastic_container', { p: [bx + 0.45, 0.25, bz + 0.04], r: 0.04, fit: { w: 0.6 }, w: { dust: 0.6, grime: 0.3 } });
    put('metal_jerrycan', { p: [bx - 0.2, 0.25, bz], r: 0.2, fit: { h: 0.4 }, w: { grime: 0.5, streak: 0.5 } });
    put('propane_tank', { p: [bx + 1.62, FY, bz + 0.05], r: 0.6, fit: { h: 0.55 }, w: { grime: 0.5, streak: 0.5 } });
    // bottle shelf over the tools
    fillShelf(k, bx - 1.08, 1.733, zB + 0.23, 2.1, 0.22, rng, 'mixed');
  });
  // ---- back wall: tool chest with the TV, drill press on a crate, compressor under the window -----
  k.details(() => {
    if (put('metal_tool_chest', { p: [0.72, FY, zB + 0.38], fit: { h: 0.66 }, w: { grime: 0.4, dust: 0.4, streak: 0.3 } })) put('Television_01', { p: [0.72, 0.68, zB + 0.4], r: 0.12, fit: { w: 0.56 }, w: { dust: 0.6, grime: 0 } });
    const cs = assetSize('wooden_crate_01');
    if (cs) {
      const h = 0.52;
      put('wooden_crate_01', { p: [1.52, FY, zB + 0.45], r: 0.08, fit: { h }, w: { grime: 0.5, dust: 0.4 } });
      put('old_drill_press', { p: [1.52, FY + h, zB + 0.46], r: 0.1 });
    }
    put('old_military_compressor', { p: [2.72, FY, zB + 0.62], r: Math.PI / 2 + 0.12, w: { grime: 0.45, dust: 0.45 } });
    for (let i = 0; i < 4; i++) tire(k, { p: [xR - 0.42 + (rng() - 0.5) * 0.05, FY + i * 0.19, zB + 1.42 + (rng() - 0.5) * 0.04], r: rng() * 6 });
    tire(k, { p: [xR - 0.32, FY, zB + 2.02], upright: true, r: Math.PI / 2 - 0.22, rad: 0.31 });
    put('rusted_wheel_rim_02', { p: [xR - 0.62, FY, zB + 2.0], r: [0.25, 1.9, 0, 'YXZ'], w: { streak: 0.4 } });
    put('rusted_wheel_rim_01', { p: [xR - 0.42, FY + 0.78, zB + 1.42], r: [Math.PI / 2, 0.4, 0, 'YXZ'], fit: { h: 0.38 } });
    // the engine he will never finish, on its skid under the hoist
    put('old_engine', { p: [-0.2, FY + 0.13, zB + 1.5], r: 0.3, w: { grime: 0.2, dust: 0.35, streak: 0.3, streakColor: 0x1a1410 } });
    put('cement_bag', { p: [0.95, FY, zB + 1.15], r: 0.3, fit: { w: 0.42 }, w: { dust: 0.8 } });
    put('hand_truck', { p: [xR - 0.55, FY, zF - 0.55], r: [-0.18, -0.7, 0, 'YXZ'], w: { grime: 0.5, streak: 0.5 } });
  });
  out.colliders.push({ x: 0.72, z: zB + 0.38, hx: 0.36, hz: 0.28, yaw: 0 }, { x: 1.52, z: zB + 0.45, hx: 0.34, hz: 0.32, yaw: 0 }, { x: 2.72, z: zB + 0.62, hx: 0.85, hz: 0.36, yaw: 0 }, { x: xR - 0.42, z: zB + 1.42, r: 0.36 },
    { x: xR - 0.36, z: zB + 2.02, r: 0.3 }, { x: -0.2, z: zB + 1.5, hx: 0.55, hz: 0.42, yaw: 0 }, { x: xR - 0.55, z: zF - 0.55, r: 0.3 });

  // ---- right wall: steel rack, gas cart, bamboo bed, water drum under the tap ---------------------
  const rz = -0.72, rs = assetSize('worn_metal_rack');
  if (rs) {
    k.details(() => {
      put('worn_metal_rack', { p: [xR - 0.44, FY, rz], r: -Math.PI / 2, w: { dust: 0.6, grime: 0.5, streak: 0.4 } });
      const ys = assetShelves('worn_metal_rack').filter((y) => y > 0.2 && y < rs.y - 0.05);
      k.at([xR - 0.44, FY, rz], -Math.PI / 2, null, () => ys.forEach((y, i) => fillShelf(k, -rs.x / 2 + 0.03, y, 0, rs.x - 0.06, rs.z * 0.8, rng, i % 2 ? 'parts' : 'mixed')));
    });
    out.colliders.push({ x: xR - 0.44, z: rz, hx: rs.z / 2, hz: rs.x / 2, yaw: 0 });
  }
  k.details(() => {
    put('portable_welding_cart', { p: [xR - 0.5, FY, 0.18], r: -Math.PI / 2 + 0.15 });
    if (!put('Barrel_02', { p: [xR - 0.42, FY, 2.82], r: 0.5, fit: { h: 0.88 }, w: { grime: 0.5, grimeH: 0.3, dust: 0.3 } })) oilDrum(k, { p: [xR - 0.42, FY, 2.82], color: 0x2a4a7a });
    crate(k, { p: [xR - 1.0, FY, -1.9], r: 0.5, kind: 'plastic', color: 0x7a3a2a });
  });
  out.colliders.push({ x: xR - 0.5, z: 0.18, hx: 0.36, hz: 0.42, yaw: 0 }, { x: xR - 0.56, z: 1.55, hx: 0.42, hz: 0.88, yaw: 0 }, { x: xR - 0.42, z: 2.82, r: 0.32 });

  // ---- walls: calendar, his picture, a clock that stopped ------------------------------------------
  k.add(signMat('calendar', { variant: 'buddha' }), G('calendarq', () => quad(0.5, 0.708, 2, 3)), { p: [0.9, 1.75, zB + 0.118], r: [0, 0, 0.02], color: 0xd8ccb4, uv: 'keep', w: { vary: 0.3, grime: 0 }, deform: (p) => { p.z += Math.max(0, -p.y - 0.1) * 0.06; } });
  out.calendarAnchor = anchor(group, 'calendar', 0.9, 1.75, zB + 0.13);
  card(k, 'calendar', { variant: 'buddha_2' }, { p: [0.84, 1.72, zB + 0.108], r: [0, 0, -0.04], w: 0.48, torn: 0.5, curl: 0.03, seed: 77, wt: { vary: 0.4, grime: 0.3, ground: 1.2 } });
  k.add(signMat('picture', { variant: 'snapshot' }), G('photoq', () => quad(0.09, 0.12)), { p: [bx + 1.24, 1.42, zB + 0.108], r: [0, 0, 0.09], color: 0xd8d0c0, uv: 'keep', w: false });
  put('wall_clock', { p: [1.62, 2.22, zB + 0.125], fit: { w: 0.32 }, color: 0x8a7c62, w: { dust: 0.2, grime: 0.1, vary: 0.4 } });

  // ---- old man's corner ---------------------------------------------------------------------------
  const tx = -2.35, tz = 1.35;
  k.push([0, FY, 0]);
  oldManCorner(k, group, out, seed, rng, tx, tz);
  k.pop();
  for (const a of [out.tableAnchor, out.ashtrayAnchor, out.keysAnchor]) a.position.y += FY; // what is laid on the table must not sink into it
  k.details(() => {
    // extension cord from the switch board to a strip on the floor
    k.add(mat('plastic'), tube(smoothPath([V(xL + 0.13, 1.3, 3.05), V(xL + 0.3, 0.7, 2.62), V(xL + 0.72, 0.05, 2.5), V(xL + 1.0, 0.03, zF - 1.1), V(tx - 0.5, 0.03, tz + 1.0)], 24), 0.006, 5), { color: 0x4a4038, w: false });
    k.add(mat('plastic'), G('powerstrip', () => bbox(0.28, 0.035, 0.06, 0.008, 0.05)), { p: [tx - 0.5, FY, tz + 1.0], r: 0.4, color: 0xb8b0a0, w: { grime: 0.5 } });
    rag(k, { p: [bx - 0.1, FY, bz + 1.05], r: 0.9, w: 0.32, d: 0.4, color: 0x5a6068, seed: 7 });
    k.add(mat('dark'), tube(smoothPath([V(xL + 0.12, 2.5, -0.5), V(-3.0, 2.38, -1.9), V(-1.9, 2.5, zB + 0.12)], 14), 0.004, 4), { color: 0x2a2a2a, w: false });
  });

  // ---- things that can be knocked about -------------------------------------------------------------
  const loose = (n, p, r, id, extra, cls) => looseItem(out, group, seed + n, [p[0], FY, p[1]], r, (lk) => addAsset(lk, id, { p: [0, 0, 0], ...extra }), cls);
  loose(46, [tx + 0.55, tz + 0.95], -0.7, 'folding_wooden_stool', { fit: { h: 0.44 }, w: { grime: 0.3, dust: 0.3 } });
  loose(47, [bx - 0.2, bz + 0.78], 0.3, 'metal_stool_02', { fit: { h: 0.62 }, w: { dust: 0.3, grime: 0.4 } });
  loose(48, [xR - 1.15, -0.2], [0.25, -0.8, 0.1, 'YXZ'], 'tire_pump', { w: { grime: 0.4, dust: 0.3 } }, 'light');
  loose(49, [bx + 0.55, bz + 0.78], 0.35, 'metal_toolbox', { fit: { w: 0.45 }, w: { grime: 0.4, dust: 0.4 } });
  loose(52, [bx - 0.62, bz + 0.72], 1.9 + rng(), 'adjustable_wrench', { w: false }, 'light');
  loose(54, [0.55, zB + 1.75], 0.6 + rng(), 'combination_wrench', { w: { grime: 0.3 } }, 'light');
  loose(55, [bx - 0.9, bz + 0.95], -0.3 + rng(), 'flathead_screwdriver', { w: false }, 'light');

  group.add(k.build({ name: 'garage', detailDistance: 45 }));
  out.taxiSpot = anchor(group, 'taxiSpot', 1.25, 0, 0.3, Math.PI);
  out.bikeSpot = anchor(group, 'bikeSpot', -2.6, 0, zF + 1.7, Math.PI * 0.8);
  out.playerArrive = anchor(group, 'arrive', -1.4, 0, zF + 1.2, 0);
  out.radioAnchor = anchor(group, 'radio', bx + 0.9, 1.0, bz + 0.05);
  out.walkSurfaces = [{ x: 0, z: 0, hx: W / 2, hz: D / 2, yaw: 0, y: FY }];
  return out;
}
