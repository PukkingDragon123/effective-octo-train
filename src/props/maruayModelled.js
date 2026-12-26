// The wishing shrine at the fork as a small old Thai viharn (geometry: tools/blender/buildings/maruay.py):
// limewashed walls black with rain, telescoped clay-tile roofs with gilded gables, zebra figures brought by
// winners, strings of bare bulbs. Same plan, anchors, colliders and lights contract as createShrineMaRuay.
import * as THREE from 'three';
import { Kit, blob, cyl, lathe, tube, sagCurve, sphere, bbox, smoothPath, makeRng } from './lib/kit.js';
import { mat, glowMat } from './lib/materials.js';
import { lightSpec } from './lib/lights.js';
import { G, PAL, candle, incensePot, incenseSticks, fruitPlate, garland, flowerString, bottle, useAsset } from './lib/small.js';
import { flowerHead } from './lib/flowers.js';
import { litter } from './lib/print.js';
import { deityHeadGeo, deityBodyGeo, robeOverLap } from './lib/figures.js';
import { addBuilding, bmat } from './lib/buildings.js';
import { forkSignpost } from './maruay.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function anchor(parent, name, x, y, z, yaw = 0) {
  const a = new THREE.Object3D();
  a.name = name;
  a.position.set(x, y, z);
  a.rotation.y = yaw;
  parent.add(a);
  return a;
}

/** Bare bulbs on a sagging twin flex between a and b, some dead. Returns the bulb centres. */
export function bulbString(k, a, b, o = {}) {
  const n = o.count ?? 6, sag = o.sag ?? 0.5, rng = makeRng(o.seed ?? 3);
  k.add(mat('dark'), tube(sagCurve(a, b, sag, 18), 0.0065, 4), { color: 0x1c1816, w: false });
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= 4 * t * (1 - t) * sag;
    const dead = rng() < 0.18, sw = (rng() - 0.5) * 0.16, drop = 0.1 + rng() * 0.12;
    k.at([p.x, p.y, p.z], [sw, rng() * 6, sw * 0.6], null, () => {
      k.add(mat('dark'), G('bsdrop:' + drop.toFixed(2), () => cyl(0.0035, 0.0035, drop, 4, 0, 1, false)), { p: [0, -drop, 0], color: 0x1c1816, w: false });
      k.add(mat('plastic'), G('bssocket', () => lathe([[0, 0], [0.02, 0], [0.021, 0.012], [0.018, 0.016], [0.018, 0.045], [0.012, 0.055], [0, 0.056]].map(([x, y]) => [x, y]), 10)), { p: [0, -drop - 0.05, 0], color: 0x26201c, w: false });
      k.add(dead ? mat('glass_bottle') : glowMat('bulb'), G('bsbulb', () => lathe([[0, 0], [0.018, 0.004], [0.03, 0.018], [0.034, 0.036], [0.03, 0.054], [0.018, 0.074], [0.014, 0.09], [0, 0.09]], 14)), { p: [0, -drop - 0.13, 0], color: dead ? 0x8a8478 : 0xffffff, w: false });
    });
    out.push(new THREE.Vector3(p.x, p.y - drop - 0.09, p.z));
  }
  return out;
}

const _c = new THREE.Color();
/** Gilt over plaster: keeps only the sculpt's shading from its vertex colours */
const giltFn = (p, n, c) => {
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  const v = 0.42 + 0.5 * Math.min(1, l * 1.6);
  c.copy(_c.setRGB(v, v, v));
};
const GILT = { uv: 'box', uvScale: 1.25, w: false, color: 0xffffff };

function figureHead(k) {
  const g = bmat('gilt');
  k.add(g, deityHeadGeo(), { ...GILT, colorFn: giltFn });
  // hermit's crown (ชฎาฤๅษี): stepped lathe with a turned finial, leaning back a little
  k.add(g, G('hermitcap', () => lathe([[0.09, 0], [0.1, 0.004], [0.101, 0.02], [0.092, 0.026], [0.094, 0.034], [0.086, 0.04], [0.08, 0.075], [0.085, 0.08], [0.085, 0.09], [0.068, 0.096], [0.06, 0.125], [0.064, 0.13], [0.062, 0.14], [0.042, 0.146], [0.034, 0.175], [0.038, 0.18], [0.02, 0.19], [0.014, 0.23], [0.006, 0.26], [0, 0.262]], 30)), { ...GILT, p: [0, 0.05, -0.012], r: [-0.1, 0, 0], s: [1, 1, 1.05] });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(g, tube(smoothPath([V(s * 0.012, 0.032 + i * 0.003, 0.084), V(s * 0.04, 0.036 + i * 0.002, 0.082), V(s * 0.062, 0.022 - i * 0.004, 0.07), V(s * 0.074, -0.005 - i * 0.01, 0.06)], 10), (t) => 0.0055 * (1 - t * 0.8), 6), GILT);
  for (const s of [-1, 1]) k.add(g, tube(smoothPath([V(s * 0.004, -0.034, 0.104), V(s * 0.03, -0.04, 0.098), V(s * 0.05, -0.065, 0.085), V(s * 0.056, -0.11, 0.07)], 12), (t) => 0.009 * (1 - t * 0.85) + 0.001, 7), GILT);
  const rng = makeRng(77);
  for (let i = 0; i < 13; i++) {
    const u = (i / 12) * 2 - 1, len = 0.16 + (1 - Math.abs(u)) * 0.11 + rng() * 0.03;
    k.add(g, tube(smoothPath([V(u * 0.04, -0.07, 0.08 - Math.abs(u) * 0.02), V(u * 0.05, -0.11, 0.1), V(u * 0.048 + (rng() - 0.5) * 0.01, -0.07 - len * 0.6, 0.1), V(u * 0.03, -0.07 - len, 0.085)], 12), (t) => (0.014 - Math.abs(u) * 0.004) * (1 - t * 0.8), 7), GILT);
  }
}

export function modelledMaRuay(opts = {}) {
  const seed = opts.seed ?? 9;
  const rng = makeRng(seed * 131 + 7);
  const SB = opts.setback ?? 14, noseZ = opts.noseZ ?? -6;
  const group = new THREE.Group();
  group.name = 'shrineMaRuay';
  const k = new Kit(seed, { grime: 0.5, grimeH: 0.6, mossLow: 0.6, mossH: 0.5, moss: 0.3, streak: 0.45, vary: 0.18 });
  const out = { object: group, lanternAnchors: [], incenseAnchors: [], smokeAnchors: [], colliders: [], lights: [] };
  const PH = 0.42, PW = 10.5, PD = 8.2, HW = 6.2, HD = 4.6, WH = 3.4, doorW = 2.4;
  const pz0 = -SB, pzc = pz0 - PD / 2, y0 = PH;
  const hz = pz0 - 2.2 - HD / 2, hf = hz + HD / 2, pzCol = pz0 - 0.9;
  addBuilding(k, 'maruay', { p: [0, 0, pz0] });
  for (const x of [-2.6, -1.1, 1.1, 2.6]) out.colliders.push({ x, z: pzCol, r: 0.26 });

  // ---- the gilded old man on his lotus seat ------------------------------------------------
  const dz = hz - HD / 2 + 0.75, DAIS = 0.55, SS = 1.3, seatH = 0.5;
  k.push([0, y0 + DAIS, dz], null, SS);
  k.add(bmat('gilt'), deityBodyGeo(), { ...GILT, p: [0, seatH, -0.02], colorFn: giltFn });
  // the villagers dress him: a faded saffron robe from the breast over his hands and lap
  k.add(mat('cloth_static'), G('ruayLapCloth', () => robeOverLap()), {
    p: [0, seatH, -0.02], uvScale: 5, color: 0xc8980e, w: { grime: 0.35, grimeH: 0.25, ground: y0 + DAIS, dust: 0.3, vary: 0.25 },
    colorFn: (p, n, c, lp) => { const hem = Math.abs(((lp.y + 0.36) * 24) % 1 - 0.5); if (lp.y < -0.22) c.multiplyScalar(hem < 0.18 ? 0.55 : 0.85); },
  });
  // garlands hung round his neck by winners: fresh marigold and jasmine over an old brown one
  k.details(() => {
    for (const [w, dy, dz2, rad, color, accent] of [[0.155, -0.07, 0.0, 0.026, 0x8a6a3a, null], [0.13, 0, 0.012, 0.024, PAL.marigold, 0xe8e4dc], [0.095, 0.075, 0.016, 0.016, PAL.jasmine, 0xb01a2a]]) {
      const L = (s) => [V(s * w * 0.72, 0.63, 0.03), V(s * w * 0.95, 0.53 + dy * 0.2, 0.155 + dz2), V(s * w, 0.44 + dy * 0.4, 0.3 + dz2), V(s * w * 0.72, 0.31 + dy * 0.8, 0.345 + dz2)];
      flowerString(k, [...L(-1), V(0, 0.235 + dy, 0.362 + dz2), ...L(1).reverse()].map((p) => p.add(V(0, seatH, 0))), { color, accent, rad });
    }
  });
  k.add(bmat('wood'), tube(smoothPath([V(0.2, -seatH + 0.05, 0.44), V(0.17, 0.3, 0.33), V(0.25, 0.9, 0.27), V(0.3, 1.12, 0.24)], 10), 0.015, 8), { p: [0, seatH, 0], uv: 'box', uvScale: 0.6, color: 0x8a6a50, w: false });
  k.pop();
  const headPos = V(0, seatH + 0.82, 0.005);
  // a garland over each arm of the throne (his knees are under the robe)
  k.details(() => {
    for (let i = 0; i < 5; i++) (i % 4 ? () => {} : garland)(k, { p: [-0.34 + i * 0.17, y0 + DAIS + 0.98 - Math.abs(i - 2) * 0.05, dz + 0.5], len: 0.3 + rng() * 0.12, color: [PAL.jasmine, PAL.marigold, 0xd8c8a0][i % 3], r: [0.1, (rng() - 0.5) * 0.6, 0] });
  });

  // ---- altar ---------------------------------------------------------------------------------
  const az = dz + 1.35, at = y0 + 0.95;
  k.details(() => {
    incensePot(k, { p: [0, at, az + 0.05], rad: 0.13, metal: true, color: 0xa88838, legs: true, sticks: 30, seed: seed + 2 });
    for (const s of [-1, 1]) {
      candle(k, { p: [s * 0.42, at, az + 0.12], h: 0.3, rad: 0.026, color: 0xd8b060 });
      candle(k, { p: [s * 0.52, at, az + 0.05], h: 0.18, rad: 0.022, color: 0xd8b060, flame: s < 0 });
      fruitPlate(k, { p: [s * 0.85, at, az], kind: s < 0 ? 'orange' : 'pear', seed: seed + 3 + s, s: 1.05 });
      if (!useAsset(k, s < 0 ? 'ceramic_vase_03' : 'ceramic_vase_01', { p: [s * 1.12, at, az - 0.2], r: s }, { fit: { h: 0.3 }, color: 0xc8c8c4, w: false })) k.add(mat('ceramic'), G('mrvase', () => lathe([[0, 0], [0.05, 0], [0.07, 0.08], [0.04, 0.18], [0.05, 0.24], [0.045, 0.24], [0.03, 0.18]], 18)), { p: [s * 1.12, at, az - 0.2], color: 0xb8c0c0, w: false });
      for (let i = 0; i < 9; i++) {
        const a = rng() * Math.PI * 2, r = 0.03 + rng() * 0.06;
        const tip = [s * 1.12 + Math.cos(a) * r * 1.4, at + 0.34 + rng() * 0.14, az - 0.2 + Math.sin(a) * r];
        k.add(mat('flower'), tube([V(s * 1.12, at + 0.2, az - 0.2), V(tip[0], tip[1] - 0.03, tip[2])], 0.003, 3), { color: 0x3a5a2a, w: false });
        flowerHead(k, ['marigold', 'chrys_yellow', 'chrys_white'][i % 3], { p: tip, dir: [Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6], size: 0.06, wilted: rng() < 0.35, spin: rng() * 6 });
      }
      for (let i = 0; i < 4; i++) flowerHead(k, 'leaves', { p: [s * 1.12 + (rng() - 0.5) * 0.1, at + 0.3, az - 0.2 + (rng() - 0.5) * 0.08], dir: [rng() - 0.5, 0.6, rng() - 0.5], size: 0.1, face: false, sides: 1 });
      bottle(k, { p: [s * 0.66, at, az + 0.24], straw: true, color: PAL.sodaRed, labelYaw: rng() * 6 });
    }
    // shaken fortune sticks in a bamboo joint
    k.add(bmat('wood'), G('siamsi2', () => cyl(0.058, 0.055, 0.21, 16, 0.006)), { p: [0.24, at, az + 0.24], uv: 'box', uvScale: 0.7, color: 0xb09060, w: false });
    for (let i = 0; i < 30; i++) {
      const a = rng() * 6.28, r = Math.sqrt(rng()) * 0.043;
      k.add(mat('wood'), G('fstick', () => bbox(0.008, 0.32, 0.003, 0.001, 0.4)), { p: [0.24 + Math.cos(a) * r, at + 0.05, az + 0.24 + Math.sin(a) * r], r: [(rng() - 0.5) * 0.15, rng() * 3, (rng() - 0.5) * 0.15], color: 0xc89a5a, w: false });
    }
    useAsset(k, 'brass_pot_01', { p: [-0.3, at, az - 0.14], r: 0.4 }, { fit: { w: 0.2 }, w: false });
    useAsset(k, 'brass_vase_01', { p: [0.32, at, az - 0.16], r: -0.4 }, { fit: { h: 0.26 }, w: false });
    // caretaker's corner: stool, broom, bucket, a stack of zebras nobody has room for
    useAsset(k, 'wooden_broom', { p: [HW / 2 - 0.35, y0, hz + 1.5], r: [0.12, 0.6, 0.1] }, { w: { dust: 0.3 } });
    useAsset(k, 'planter_pot_clay', { p: [-HW / 2 + 0.6, y0, hf + 0.5], r: 0.4 }, { w: { moss: 0.5 } });
  });
  // oil-lamp stands of turned brass at the porch
  for (const s of [-1, 1]) {
    k.add(mat('bronze'), G('mrstand', () => lathe([[0, 0], [0.17, 0], [0.18, 0.015], [0.16, 0.04], [0.07, 0.07], [0.035, 0.12], [0.03, 0.2], [0.045, 0.24], [0.045, 0.27], [0.028, 0.31], [0.024, 0.62], [0.04, 0.66], [0.04, 0.69], [0.024, 0.73], [0.03, 0.86], [0.09, 0.93], [0.125, 0.97], [0.13, 1.0], [0.12, 1.0], [0, 0.975]], 24)), { p: [s * 1.7, y0, pzCol + 0.4], color: 0x7a5c30, w: { grime: 0.4, streak: 0.4 } });
    candle(k, { p: [s * 1.7, y0 + 0.97, pzCol + 0.4], h: 0.34, rad: 0.045, color: 0xd8a850 });
    k.details(() => {
      candle(k, { p: [s * 1.7 + 0.07, y0 + 0.97, pzCol + 0.42], h: 0.1, rad: 0.014, color: 0xc89040, flame: false });
      candle(k, { p: [s * 1.7 - 0.06, y0 + 0.97, pzCol + 0.35], h: 0.14, rad: 0.014, color: 0xc89040 });
    });
    out.lights.push(lightSpec('candle', anchor(group, 'bigCandle' + s, s * 1.7, y0 + 1.42, pzCol + 0.4), { intensity: 1.4, distance: 5 }));
  }

  // ---- zebras: two old plaster ones on plinths, dozens of small ones in ranks ----------------------
  const zeb = (p, yaw, sc, big, tint) => useAsset(k, big ? 'zebra_statue' : 'zebra_statue_lo', { p, r: [0, yaw, (rng() - 0.5) * 0.02], s: sc }, { w: { grime: 0.5, grimeH: 0.25 * sc, ground: p[1], dust: 0.35, moss: big ? 0.35 : 0.12, vary: 0.25 }, color: tint });
  for (const s of [-1, 1]) {
    zeb([s * 2.2, 0.88, pz0 + 0.6], s * -0.08, 0.78, true, 0xe8e0d0);
    k.details(() => garland(k, { p: [s * 2.2, 0.88 + 0.6, pz0 + 0.6 + 0.36], len: 0.32, color: s < 0 ? PAL.jasmine : PAL.marigold }));
    out.colliders.push({ x: s * 2.2, z: pz0 + 0.6, hx: 0.45, hz: 0.45, yaw: 0 });
  }
  const sizes = [0.42, 0.34, 0.26, 0.2];
  for (const s of [-1, 1]) {
    // ranks in front of the platform, tallest at the back; one has fallen, a gap where one was taken
    for (let row = 0; row < 4; row++) {
      const sc = sizes[row], n = [4, 5, 7, 8][row];
      for (let i = 0; i < n; i++) {
        if (rng() < 0.09) continue;
        const x = s * (3.05 + (i + 0.5) * (2.0 / n)) + (rng() - 0.5) * 0.05, z = pz0 + 0.42 + row * 0.42 + (rng() - 0.5) * 0.06;
        if (s > 0 && x > 3.6 && row > 1) continue; // the stove stands here
        const fallen = s < 0 && row === 2 && i === 3;
        if (fallen) useAsset(k, 'zebra_statue_lo', { p: [x, 0.09 * 0.9, z], r: [0.05, 0.7, 1.52], s: sc }, { w: { grime: 0.6, dust: 0.4 }, color: 0xd8d0c0 });
        else zeb([x, 0, z], (rng() - 0.5) * 0.5, sc * (0.9 + rng() * 0.2), false, [0xf0e8dc, 0xd8cfbf, 0xe4d8c4][(i + row) % 3]);
      }
    }
    // along the porch, against the wall
    for (let i = 0; i < 5; i++) zeb([s * (1.55 + i * 0.33), y0, hf + 0.42 + (i % 2) * 0.16], (rng() - 0.5) * 0.4, 0.24 + rng() * 0.12, false, 0xe4dccc);
    for (let i = 0; i < 4; i++) zeb([s * (1.2 + i * 0.36), y0, dz + 0.1 + (i % 2) * 0.3], s * -0.35 + (rng() - 0.5) * 0.3, 0.3 + rng() * 0.2, false, 0xe4dccc);
  }

  // ---- incense basin, stove, candle rack ----------------------------------------------------------
  const bz = pz0 + 2.3;
  k.details(() => incenseSticks(k, { p: [0, 1.39, bz], n: 110, radius: 0.55, seed: seed + 11, burnt: 0.6, lit: 0.6 }));
  out.burnerAnchor = anchor(group, 'burner', 0, 1.45, bz);
  out.incenseAnchors.push(out.burnerAnchor);
  out.colliders.push({ x: 0, z: bz, hx: 0.85, hz: 0.85, yaw: 0 });
  const fx = 4.3, fz = pz0 + 1.8;
  k.at([fx, 0, fz], -0.4, null, () => {
    k.add(glowMat('ember'), G('furnaceEmber2', () => blob(0.17, 0.05, 4, 16, 0.5)), { p: [0, 0.35, 0.36], color: 0xffffff, w: false });
  });
  k.details(() => {
    // twelve candles on the rack, most of them out
    k.at([-3.5, 0, pz0 + 1.75], 0.22, null, () => {
      for (let i = 0; i < 16; i++) candle(k, { p: [-0.56 + (i % 8) * 0.16 + (rng() - 0.5) * 0.03, 0.96, i < 8 ? -0.09 : 0.09], h: 0.03 + rng() * rng() * 0.2, rad: 0.011, color: rng() < 0.75 ? 0xd8a850 : 0xb8442a, flame: rng() < 0.35 });
    });
    litter(k, 0, pz0 + 2.2, 2.6, { n: 7, y: 0, seed: seed + 33 });
    flowerString(k, sagCurve(V(-1.0, y0 + 2.6, pzCol + 0.17), V(1.0, y0 + 2.6, pzCol + 0.17), 0.22, 12), { color: 0xd8901a, accent: 0xe8e4dc, rad: 0.018 });
    for (const s of [-1, 1]) for (const x of [1.1, 2.6]) garland(k, { p: [s * x, y0 + 1.5, pzCol + 0.2], len: 0.3, color: rng() < 0.5 ? PAL.jasmine : PAL.marigold });
    for (let i = 0; i < 7; i++) bottle(k, { p: [-1.5 + i * 0.12 + (rng() - 0.5) * 0.03, y0, pz0 - 0.42 + (i % 2) * 0.1], straw: true, color: i % 3 ? PAL.sodaRed : PAL.sodaGreen, labelYaw: rng() * 6 });
  });
  out.furnaceAnchor = anchor(group, 'furnace', fx, 0.5, fz + 0.45);
  out.lights.push(lightSpec('candle', anchor(group, 'furnaceGlow', fx + 0.15, 0.45, fz + 0.5), { color: 0xff5a1a, intensity: 1.2, distance: 3.5 }));
  out.colliders.push({ x: fx, z: fz, hx: 0.55, hz: 0.5, yaw: -0.4 });

  // ---- bulb strings on the two poles ------------------------------------------------------------------
  const pts = [...bulbString(k, V(-3.25, y0 + 3.36, pzCol + 0.42), V(3.25, y0 + 3.36, pzCol + 0.42), { count: 6, sag: 0.12, seed })];
  const poleX = 5.2, poleZ = pz0 + 4.2, poleH = 5.2;
  for (const s of [-1, 1]) out.colliders.push({ x: s * poleX, z: poleZ, r: 0.15 });
  pts.push(...bulbString(k, V(-poleX + 0.1, poleH - 0.3, poleZ), V(poleX - 0.1, poleH - 0.3, poleZ), { count: opts.lanternCount ?? 9, sag: 0.9, seed: seed + 1 }));
  for (const s of [-1, 1]) {
    pts.push(...bulbString(k, V(s * (poleX - 0.1), poleH - 0.35, poleZ), V(s * 3.3, y0 + 3.6, pzCol + 0.2), { count: 4, sag: 0.45, seed: seed + 3 + s }));
    pts.push(...bulbString(k, V(s * (poleX - 0.1), poleH - 0.4, poleZ), V(s * 0.85, 2.28, noseZ - 1.44), { count: 5, sag: 0.6, seed: seed + 6 + s }));
  }
  pts.forEach((p, i) => out.lanternAnchors.push(anchor(group, 'lantern' + i, p.x, p.y, p.z)));
  out.lanternAnchors.forEach((a, i) => { if (i % 4 === 1) out.lights.push(lightSpec('lantern_white', a, { color: 0xffbe78, intensity: 2.0, distance: 6 })); });
  // hall: one bulb over the altar, two small red votive lamps kept from the old set
  for (const s of [-1, 1]) k.at([s * 0.75, y0 + DAIS, dz + 0.42], null, null, () => {
    k.add(mat('bronze'), G('mrvotive', () => lathe([[0, 0], [0.05, 0], [0.052, 0.01], [0.02, 0.025], [0.018, 0.05], [0.05, 0.07], [0.055, 0.1], [0.05, 0.1], [0, 0.08]], 18)), { color: 0x8a6a38, w: false });
    candle(k, { p: [0, 0.085, 0], h: 0.05, rad: 0.025, color: 0xb8442a });
  });
  k.at([0.35, y0 + WH - 0.05, hz + 0.6], null, null, () => {
    k.add(mat('dark'), G('mrcord', () => cyl(0.004, 0.004, 0.45, 4, 0)), { p: [0, -0.45, 0], color: 0x1a1614, w: false });
    k.add(glowMat('bulb'), G('bsbulb', () => sphere(0.03, 12, 10)), { p: [0, -0.57, 0], color: 0xffffff, w: false });
  });
  out.lights.push(lightSpec('lantern_white', anchor(group, 'hallLantern', 0.35, y0 + WH - 0.62, hz + 0.6), { color: 0xffb060, intensity: 5, distance: 7 }));
  for (const s of [-1, 1]) out.lights.push(lightSpec('altar', anchor(group, 'altarRed' + s, s * 0.75, y0 + DAIS + 0.25, dz + 0.55), { color: 0xff8a40, intensity: 2.2, distance: 4, flicker: 'candle', glow: false }));
  // warm fill from the forecourt (reference 2) and under the porch roof
  out.lights.unshift(lightSpec('shrine_gold', anchor(group, 'shrineGlow', 0, 2.4, pz0 + 1.4), { intensity: 26, distance: 16, pool: true, poolIntensity: 0.6, priority: 4, glow: false }));
  out.lights.push(lightSpec('shrine_gold', anchor(group, 'porchLamp', 0, y0 + 3.0, pzCol + 0.75), { intensity: 12, distance: 9, pool: false, glow: false, flicker: 'candle' }));

  // ---- the nose of the wedge -----------------------------------------------------------------------------
  k.add(mat('soil'), G('nose', () => blob(2.0, 1.0, 5, 20, 0.25)), { p: [0, 0.02, noseZ - 0.4], color: 0x4a4434, w: { mossLow: 0.6, mossH: 0.1 } });
  // the posts stand back from the tip: about 1.5 m of clear ground to the asphalt of both branches
  const sgX = 0.85, sgZ = noseZ - 1.5;
  forkSignpost(k, [-sgX, 0, sgZ], -1, rng);
  forkSignpost(k, [sgX, 0, sgZ], 1, rng);
  out.leftSignAnchor = anchor(group, 'signL', -sgX, 1.82, sgZ + 0.1, 0);
  out.rightSignAnchor = anchor(group, 'signR', sgX, 1.82, sgZ + 0.1, 0);
  out.colliders.push({ x: -sgX, z: sgZ, r: 0.12 }, { x: sgX, z: sgZ, r: 0.12 });
  for (let i = 0; i < 9; i++) zeb([-0.9 + i * 0.225 + (rng() - 0.5) * 0.06, 0.05, noseZ - 0.25 - (i % 3) * 0.3], (rng() - 0.5) * 0.6, 0.2 + rng() * 0.2, false, 0xdcd4c4);
  k.details(() => {
    for (const s of [-1, 1]) {
      bottle(k, { p: [s * 0.95, 0.02, noseZ + 0.35], straw: true, color: PAL.sodaRed });
      garland(k, { p: [s * sgX + 0.06, 1.3, sgZ + 0.08], len: 0.18, color: s < 0 ? 0xe8e4dc : PAL.jasmine });
    }
    incensePot(k, { p: [0, 0.02, noseZ + 0.45], rad: 0.09, color: 0x8a7a68, sticks: 14, seed: seed + 21 });
  });
  group.add(k.build({ name: 'shrineMaRuay', detailDistance: 45 }));

  // ---- head as its own swappable group ---------------------------------------------------------------------
  const hw = headPos.clone().multiplyScalar(SS).add(V(0, y0 + DAIS, dz));
  const hk = new Kit(seed + 5, { grime: 0.15, grimeH: 0.05, vary: 0.08 });
  figureHead(hk);
  const head = hk.build({ name: 'deityHead' });
  head.position.copy(hw);
  head.scale.setScalar(SS * 1.14);
  head.name = 'statueHead';
  group.add(head);
  out.statueHead = head;
  out.statueAnchor = anchor(group, 'statue', 0, y0 + DAIS, dz);
  out.statueFaceAnchor = anchor(group, 'statueFace', hw.x, hw.y + 0.01, hw.z + 0.16);
  out.altarAnchor = anchor(group, 'altar', 0, at, az + 0.25);
  const pot = anchor(group, 'altarIncense', 0, at + 0.2, az + 0.05);
  out.incenseAnchors.unshift(pot);
  out.incenseAnchors.push(anchor(group, 'noseIncense', 0, 0.15, noseZ + 0.45));
  out.smokeAnchors = [pot, out.burnerAnchor, anchor(group, 'furnaceSmoke', fx - 0.1, 2.5, fz - 0.1)];
  out.lights.push(lightSpec('shrine_gold', anchor(group, 'statueLight', 0, hw.y + 0.2, dz + 1.1), { intensity: 3.0, distance: 4.5, pool: false, glow: false, color: 0xffb070, flicker: 'candle' }));
  out.forecourtAnchor = anchor(group, 'forecourt', 0, 0, pz0 + 4.5);
  out.handSpawnAnchor = anchor(group, 'hand', opts.handSpawn?.[0] ?? -11, 0, opts.handSpawn?.[1] ?? -26);
  out.colliders.push(
    { x: 0, z: hz - HD / 2, hx: HW / 2, hz: 0.15, yaw: 0 },
    { x: -HW / 2, z: hz, hx: 0.15, hz: HD / 2, yaw: 0 },
    { x: HW / 2, z: hz, hx: 0.15, hz: HD / 2, yaw: 0 },
    { x: -(doorW / 2 + (HW - doorW) / 4), z: hf, hx: (HW - doorW) / 4, hz: 0.15, yaw: 0 },
    { x: doorW / 2 + (HW - doorW) / 4, z: hf, hx: (HW - doorW) / 4, hz: 0.15, yaw: 0 },
    { x: 0, z: az, hx: 1.3, hz: 0.4, yaw: 0 },
  );
  out.footprint = { x: 0, z: pzc + 1.5, hx: PW / 2 + 1.0, hz: PD / 2 + 4.5 };
  out.walkSurfaces = [{ x: 0, z: pzc, hx: PW / 2, hz: PD / 2, yaw: 0, y: PH }];
  return out;
}
