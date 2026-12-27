// Spirit houses (ศาลพระภูมิ, ศาลตายาย), incense pots, the three-coloured cloth and the tray of rice and red water;
// roof pieces shared with the temple and the sala.
import * as THREE from 'three';
import { bmat } from './lib/buildings.js';
import { Kit, bevelBox, bbox, lathe, cyl, tube, sphere, extrude, smoothPath, blob } from './lib/kit.js';

import { mat, glowMat } from './lib/materials.js';
import { lightSpec } from './lib/lights.js';
import { G, RED, candleFlame, incensePot, redDrink, redFill, riceBowl, strawGeo } from './lib/small.js';
import { goodsMat, shrineParts, whenShrines } from './lib/goods.js';
import { Drape, drapeMesh } from './lib/drape.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function anchor(parent, name, x, y, z, yaw = 0) {
  const a = new THREE.Object3D();
  a.name = name;
  a.position.set(x, y, z);
  a.rotation.y = yaw;
  parent.add(a);
  return a;
}

// ---------------------------------------------------------------------------
// Thai roof pieces
// ---------------------------------------------------------------------------
/** Chofa: the hooked bird-beak finial at a gable apex. Origin at apex, faces +Z. */
export function chofa(k, p, s = 1, color = 0xd8a840, yaw = 0) {
  // swan-neck finial: blade-like (flattened sideways), thick socle tapering to a hooked beak
  const g = G('chofa2', () => {
    const t = tube(smoothPath([V(0, 0, 0.004), V(0, 0.035, 0.01), V(0, 0.08, 0.006), V(0, 0.12, -0.012), V(0, 0.148, -0.042), V(0, 0.152, -0.07), V(0, 0.138, -0.088), V(0, 0.12, -0.084), V(0, 0.114, -0.07)], 28), (u) => 0.017 * Math.pow(1 - u, 0.75) + 0.0022, 8, true);
    t.scale(0.6, 1, 1);
    return t;
  });
  k.add(mat('gold'), g, { p, s, r: yaw, color, w: { grime: 0, vary: 0.2 } });
  k.add(mat('gold'), G('chofaSocle', () => lathe([[0, 0], [0.022, 0], [0.024, 0.008], [0.016, 0.014], [0.014, 0.022], [0, 0.022]], 10)), { p, s, color, w: false });
}
/** Hang hong: curled end at the bottom of a bargeboard. */
function hangHong(k, p, s, color, side) {
  const g = G('hanghong', () => tube(smoothPath([V(0, 0, 0), V(0.03, -0.01, 0), V(0.05, 0.02, 0), V(0.035, 0.05, 0), V(0.02, 0.035, 0)], 12), (t) => 0.012 * (1 - t * 0.6), 5, true));
  k.add(mat('gold'), g, { p, s: [s * side, s, s], color, w: false });
}

/**
 * Thai gable roof tier: ridge along Z, gable faces ±Z. Origin at eave level centre.
 * o {w, d, h, thick, roofColor, borderColor, trim, chofa, front}
 */
export function thaiRoofTier(k, o) {
  const w = o.w, d = o.d, h = o.h, t = o.thick ?? 0.025;
  const ang = Math.atan2(h, w / 2);
  const slope = Math.hypot(w / 2, h);
  for (const s of [-1, 1]) {
    k.add(mat(o.mat ?? 'tiles'), bevelBox(slope + 0.04, t, d, 0.006, 0.12), {
      p: [(s * w) / 4, h / 2 + t * 0.5, 0], r: [0, 0, -s * ang], color: o.roofColor ?? 0x9a2a1c,
      // slight concave sweep + green glazed border band
      deform: (p) => { const u = p.x / (slope / 2); p.y -= 0.018 * (1 - u * u); },
      colorFn: (p, n, c, lp) => {
        if (o.borderColor != null) {
          const edge = Math.min(d / 2 - Math.abs(lp.z), (slope + 0.04) / 2 - lp.x * s);
          if (edge < 0.035) c.lerp(_bc.set(o.borderColor), 0.85);
        }
      },
    });
  }
  // ridge cap
  k.add(mat('gold'), G('ridge:' + d, () => cyl(0.012, 0.012, d + 0.02, 6, 0.002).rotateX(Math.PI / 2).translate(0, 0, -(d + 0.02) / 2)), { p: [0, h + t + 0.008, 0], color: o.trim ?? 0xd8a840, w: false });
  // bargeboards + bai raka + chofa + hang hong at both gables (or front only)
  const ends = o.backGable === false ? [1] : [1, -1];
  for (const zs of ends) {
    const z = zs * (d / 2 + 0.008);
    for (const s of [-1, 1]) {
      k.add(mat('gold'), bevelBox(slope + 0.03, 0.035, 0.016, 0.005, 0.1), { p: [(s * w) / 4, h / 2 + t + 0.01, z], r: [0, 0, -s * ang], color: o.trim ?? 0xd8a840, w: { grime: 0, vary: 0.2 } });
      // serrated blades (bai raka)
      const nb = Math.max(3, Math.round(slope / 0.045));
      for (let i = 1; i < nb; i++) {
        const u = i / nb;
        const x = s * (w / 2) * (1 - u), y = h * u + t + 0.03;
        k.add(mat('gold'), G('blade', () => cyl(0.0, 0.012, 0.035, 4, 0, 1, true)), { p: [x, y, z], r: [0, 0, -s * ang + s * 0.4], color: o.trim ?? 0xd8a840, w: false });
      }
      hangHong(k, [s * (w / 2 + 0.01), t + 0.005, z], (o.scale ?? 1) * 0.9, o.trim ?? 0xd8a840, s);
    }
    if (o.chofa !== false) chofa(k, [0, h + t + 0.02, z], (o.scale ?? 1) * 0.9, o.trim ?? 0xd8a840, zs > 0 ? Math.PI : 0);
    // gable triangle panel (หน้าจั่ว) with a painted pattern
    if (o.gablePanel !== false) {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2 + 0.04, 0.0);
      shape.lineTo(w / 2 - 0.04, 0.0);
      shape.lineTo(0, h - 0.02);
      shape.closePath();
      k.add(mat('gold'), G(`gable:${w}:${h}`, () => extrude(shape, 0.012, 0)), {
        p: [0, t * 0.5, zs * (d / 2 - 0.02)], color: o.panel ?? 0xc89a40, w: { grime: 0, vary: 0.25 },
        colorFn: (p, n, c, lp) => {
          const r = Math.hypot(lp.x, lp.y - h * 0.38);
          if (Math.abs(Math.sin(r * 90)) > 0.7 || Math.abs(Math.sin(lp.x * 70) * Math.sin(lp.y * 70)) > 0.8) c.multiplyScalar(0.55);
        },
      });
    }
  }
}
const _bc = new THREE.Color();

// ---------------------------------------------------------------------------
// Spirit houses
// ---------------------------------------------------------------------------
// ศาลพระภูมิ: a little temple hall and its railed terrace on ONE slim post. ศาลตายาย: a small wooden Thai house on
// four thin legs, with a ladder. Both are modelled in tools/blender/shrines.py with their offerings on them; drinks,
// flames, the three-coloured cloth and the garland are added here. Everything is built once and shared.
const HOUSES = {
  phum: {
    deck: 1.5, front: 0.345, half: [0.48, 0.42], candles: [[0.115, 0.1, 0.372], [-0.115, 0.085, 0.372]], offering: [-0.1, 0.012, 0.262],
    drinks: [['glass', -0.215, 0.335, 0.9], ['bottle', 0.3, 0.325, 0.8], ['bottle', -0.385, 0.33, 1]],
    drape(d) {
      d.cloth({ r: 0.0635, y: 1.07, h: 0.13, tails: 5, len: 0.42, w: 0.062 });
      d.garland(V(0.185, 1.6, 0.418), { L: 0.14, r: 0.0135, wide: 0.036, front: 0.055, tassel: 0.062 });
      return { cols: [{ x: 0, z: 0, r: 0.066, y0: 0, y1: 1.29 }, { x: 0, z: 0, hx: 0.456, hz: 0.437, y0: 1.38, y1: 1.5 }, { x: 0.185, z: 0.4, hx: 0.018, hz: 0.018, y0: 1.5, y1: 1.59 }] };
    },
  },
  yai: {
    deck: 1, front: 0.3, half: [0.42, 0.4], candles: [[0.11, 0.06, 0.325], [-0.11, 0.075, 0.325]], offering: [-0.1, 0.012, 0.225],
    drinks: [['glass', -0.225, 0.27, 0.95], ['glass', -0.31, 0.24, 0.6], ['bottle', 0.335, 0.27, 0.85]],
    drape(d) {
      d.cloth({ r: 0.030, y: 0.8, h: 0.085, tails: 5, len: 0.3, w: 0.05 });
      return { cols: [{ x: 0, z: 0, r: 0.032, y0: 0, y1: 0.95 }] };
    },
    at: [-0.303, 0, 0.262], // the front leg the cloth is tied to
    drape2(d) {
      d.garland(V(0.17, 1.09, 0.388), { L: 0.13, r: 0.0135, wide: 0.034, front: 0.02, tassel: 0.06 });
      return { cols: [{ x: 0, z: 0, hx: 0.42, hz: 0.392, y0: 0.94, y1: 1.0 }] };
    },
  },
};
const NEAR = 14, GONE = 84; // metres: full model; nothing at all
const models = new Map();

/** Shared by every shrine of a kind: finished meshes near by, one plain mesh further off. */
function houseModel(id) {
  let M = models.get(id);
  if (M) return M;
  const H = HOUSES[id], k = new Kit(3, {}), g = new Kit(4, {}), raw = { w: false, uv: 'keep' };
  for (const { geo, key } of shrineParts(id + '|near')) {
    const [name, two] = key.split('|');
    if (name === 'goods') g.add(goodsMat(), geo, raw);
    else k.add(bmat(name, !!two), geo, raw);
  }
  for (const [kind, x, z, level] of H.drinks) redDrink(g, { kind, lean: true, p: [x, H.deck, z], level, s: kind === 'glass' ? 0.85 : 0.9, strawYaw: x * 9 + 1, strawColor: x > 0 ? 0xd8d4cc : 0xe0708e });
  for (const [x, h, z] of H.candles) g.add(glowMat('candle'), candleFlame(), { p: [x, H.deck + h + 0.004, z], s: 0.8, w: false });
  const meshes = (kit) => {
    const root = kit.build({ name: 'spiritHouse' }), out = [...root.children];
    for (const m of out) m.geometry.attributes.position.needsUpdate = true; // shared: its arrays must stay (render/slimGeometry.js)
    return out;
  };
  const d = new Drape(id === 'phum' ? 5 : 8), first = H.drape(d);
  if (H.at) { // built round the post at the origin, then moved to its leg
    for (let i = 0; i < d.p.length; i += 3) (d.p[i] += H.at[0]), (d.p[i + 1] += H.at[1]), (d.p[i + 2] += H.at[2]);
    for (const c of first.cols) (c.x += H.at[0]), (c.z += H.at[2]);
  }
  if (H.drape2) first.cols.push(...H.drape2(d).cols);
  const f = new Kit(5, {});
  for (const { geo } of shrineParts(id + '|far')) f.add(mat('far'), geo, raw);
  M = { house: meshes(k), goods: meshes(g), far: meshes(f), drape: d.build(first) };
  models.set(id, M);
  return M;
}

/**
 * A spirit house. opts { style: 'thai' (ศาลพระภูมิ) | 'twin' | 'chinese' (both ศาลตายาย), size=1, seed, offerings=true }
 * -> { object, incenseAnchor, candleAnchor, offeringAnchor, smokeAnchor, candleAnchors[], groundOfferingAnchor,
 *      lights (candle glows), lightSpec, colliders }
 * offeringAnchor: a free strip of the deck left of the censer.
 */
export function createSpiritHouse(opts = {}) {
  const style = opts.style ?? 'thai', S = opts.size ?? 1, id = style === 'thai' ? 'phum' : 'yai', H = HOUSES[id];
  const group = new THREE.Group();
  group.name = 'spiritHouse_' + style;
  const out = { object: group, lights: [], candleAnchors: [], colliders: [] };
  whenShrines(() => {
    const M = houseModel(id), lod = new THREE.LOD(), near = new THREE.Group(), far = new THREE.Group();
    const put = (m, to) => {
      const c = new THREE.Mesh(m.geometry, m.material);
      c.name = m.name;
      c.castShadow = m.castShadow && !/gilt/.test(m.material.name);
      c.receiveShadow = true;
      c.matrixAutoUpdate = false;
      to.add(c);
    };
    for (const m of M.house) put(m, near);
    if (opts.offerings !== false) {
      near.add(drapeMesh(M.drape)); // before the glass: same place, drawn in this order
      for (const m of M.goods) put(m, near);
    }
    for (const m of M.far) put(m, far);
    lod.name = 'spiritHouse:LOD';
    lod.scale.setScalar(S);
    lod.addLevel(near, 0);
    lod.addLevel(far, NEAR, 0.06);
    lod.addLevel(new THREE.Object3D(), GONE);
    group.add(lod);
  });
  const a = (name, x, y, z) => anchor(group, name, x * S, y * S, z * S), D = H.deck, F = H.front;
  out.incenseAnchor = a('incense', 0, D + 0.075, F);
  out.smokeAnchor = a('smoke', 0, D + 0.2, F);
  H.candles.forEach(([x, h, z], i) => out.candleAnchors.push(a(i ? 'candle2' : 'candle', x, D + h + 0.02, z)));
  out.candleAnchor = out.candleAnchors[0];
  out.offeringAnchor = a('offering', H.offering[0], D + H.offering[1], H.offering[2]);
  out.groundOfferingAnchor = a('groundOffering', 0, 0, 0.6);
  // no halo sprite: the light sits in front of the flame, a halo there would hang in the air
  for (const c of out.candleAnchors) out.lights.push(lightSpec('candle', c, { intensity: 0.5, glow: false, offset: new THREE.Vector3(0, 0.05, 0.08) }));
  out.lightSpec = out.lights[0];
  out.colliders.push({ x: 0, z: 0, hx: H.half[0] * S, hz: H.half[1] * S, yaw: 0 });
  return out;
}

/** Chinese style roof: ridge along X (width w), slopes to ±Z (depth d), upturned corners. Origin eave centre. */
export function chineseRoof(k, o) {
  const w = o.w, d = o.d, h = o.h;
  const color = o.color ?? 0x2a6a4a;
  const slope = Math.hypot(d / 2, h) + 0.08;
  const L = slope / 2;
  for (const s of [-1, 1]) {
    k.add(mat(o.mat ?? 'tiles'), bevelBox(w + 0.1, 0.03, slope, 0.008, [Math.max(0.05, (w + 0.1) / 30), 1, Math.max(0.05, slope / 12)]), {
      p: [0, h / 2 + 0.02, (s * d) / 4], r: [s * Math.atan2(h, d / 2), 0, 0], color,
      deform: (p) => {
        const u = (p.z * s) / L; // -1 ridge .. +1 eave
        const x = p.x / ((w + 0.1) / 2);
        p.y += -0.03 * (1 - u * u) + 0.07 * Math.pow(Math.abs(x), 4) * Math.max(0, u);
      },
      colorFn: (p, n, c, lp) => {
        if (Math.abs(Math.sin(lp.x * 110)) > 0.85) c.multiplyScalar(0.7);
        if (lp.z * s > L - 0.05) c.lerp(_bc.set(o.edge ?? 0xd8a040), 0.6);
      },
    });
  }
  // ridge beam with curled ends + flaming pearl
  k.add(mat('ceramic'), G('cridge:' + w, () => bevelBox(w + 0.16, 0.05, 0.05, 0.01, 0.06)), { p: [0, h + 0.05, 0], color: o.ridge ?? 0xd8a040, w: false, deform: (p) => { const x = p.x / ((w + 0.16) / 2); p.y += 0.05 * Math.pow(Math.abs(x), 5); } });
  for (const s of [-1, 1]) k.add(mat('ceramic'), G('ccurl', () => tube(smoothPath([V(0, 0, 0), V(0, 0.05, 0.02), V(0, 0.08, -0.01), V(0, 0.06, -0.035)], 10), 0.014, 5, true)), { p: [s * (w / 2 + 0.07), h + 0.09, 0], r: s < 0 ? -Math.PI / 2 : Math.PI / 2, color: o.ridge ?? 0xd8a040, w: false });
  k.add(mat('gold'), G('pearl', () => sphere(0.03, 10, 8)), { p: [0, h + 0.12, 0], color: 0xe0b050, w: false });
}

// ---------------------------------------------------------------------------
// Incense pot (stand-alone, e.g. in front of a sacred tree)
// ---------------------------------------------------------------------------
/** opts {seed, size=1, stand=false, sticks=30, metal=false} -> { object, smokeAnchor, colliders } */
export function createIncensePot(opts = {}) {
  const S = opts.size ?? 1;
  const group = new THREE.Group();
  group.name = 'incensePot';
  const k = new Kit(opts.seed ?? 1, { grime: 0.4, grimeH: 0.2, mossLow: 0.5, mossH: 0.15 });
  let y = 0;
  k.push(null, null, S);
  if (opts.stand) {
    k.add(mat('concrete'), bbox(0.4, 0.5, 0.4, 0.02, 0.15), { color: 0xb8b0a0, w: { mossLow: 0.7, mossH: 0.3 } });
    y = 0.5;
  }
  incensePot(k, { p: [0, y, 0], rad: 0.16, metal: opts.metal, color: opts.metal ? 0x8a6a30 : 0x8a2418, sticks: opts.sticks ?? 34, seed: opts.seed ?? 1, lit: 0.5, burnt: 0.65, legs: true });
  // spilled ash ring + a couple of fallen sticks
  k.add(mat('ash'), G('ashspill', () => blob(0.28, 0.24, 3)), { p: [0, y + 0.002, 0], color: 0x9a948a, w: false });
  k.pop();
  group.add(k.build({ name: 'incensePot' }));
  return { object: group, smokeAnchor: anchor(group, 'smoke', 0, (y + 0.32) * S, 0), colliders: [{ x: 0, z: 0, r: 0.2 * S }], lights: [] };
}

// ---------------------------------------------------------------------------
// Three-coloured cloth and what is laid out with it
// ---------------------------------------------------------------------------
/**
 * ผ้าสามสี round a trunk of radius r between heights y0..y1: gathered cloth, a knot in front, torn ends that hang and move.
 * opts {seed, colors, garland=true (a string of marigolds under the knot), tails=2, tailLen=1} -> Object3D
 */
export function createClothWrap(radius = 0.8, y0 = 0.8, y1 = 1.6, opts = {}) {
  const obj = new THREE.Group(), r = radius * 1.03 + 0.012, h = Math.min(y1 - y0, 0.55), y = y0 + (y1 - y0) * 0.6;
  obj.name = 'clothWrap';
  whenShrines(() => {
    const d = new Drape((opts.seed ?? 1) * 5 + 2);
    d.cloth({ r, y, h, colors: opts.colors, tails: 3 + (opts.tails ?? 2), len: Math.min(y - 0.25, 0.62 * (opts.tailLen ?? 1)), w: 0.1 + 0.03 * h, knot: 0.05 });
    if (opts.garland !== false) {
      const pts = [], n = 20, a1 = Math.min(1.1, 0.42 / r); // pinned at the cloth's upper edge left and right, hanging in front
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * 2 - 1, a = t * a1, q = r + 0.008 + 0.055 * Math.min(1, (1 - t * t) * 2) + 0.03 * (1 - t * t) ** 6; // its ends are tucked into the cloth
        pts.push(V(Math.sin(a) * q, y + h * 0.36 - (1 - t * t) * 0.36, Math.cos(a) * q));
      }
      d.marigolds(pts, { size: 0.052, white: true, over: 0.045 });
    }
    obj.add(drapeMesh(d.build({ cols: [{ x: 0, z: 0, r: r + 0.012, y0: 0, y1: 9 }], wind: 1, hide: 45 })));
  });
  return obj;
}

/**
 * A loose three-coloured cloth, knotted at the origin, ends hanging down local -Y: for a hand, a mirror, a rail. Tilted
 * so that local +Z points up it lies on whatever is at local z = 0 and never sinks into it. o { len, tails, w } -> Mesh
 */
/** Cloth tied round a square sawn post (hw: half its width) at height y, and a garland on a nail above it. One mesh. */
export function createPostCloth(o = {}) {
  const obj = new THREE.Group(), hw = o.hw ?? 0.06, y = o.y ?? 1.2, r = hw + 0.004;
  obj.name = 'postCloth';
  whenShrines(() => {
    const d = new Drape(o.seed ?? 3);
    d.cloth({ r, y, h: 0.17, square: true, colors: o.colors, tails: 5, len: o.len ?? 0.5, w: 0.07, knot: 0.026 });
    d.garland(V(o.side ? o.side * 0.012 : 0, y + 0.4, hw + 0.012), { L: 0.2, r: 0.0135, wide: 0.044, front: 0.012, tassel: 0.07 });
    obj.add(drapeMesh(d.build({ cols: [{ x: 0, z: 0, hx: hw + 0.006, hz: hw + 0.006, y0: 0, y1: 2.3 }], wind: 1, hide: 45 })));
  });
  return obj;
}

export function createThreeColourCloth(o = {}) {
  const obj = new THREE.Group();
  obj.name = 'threeColourCloth';
  whenShrines(() => {
    const d = new Drape(o.seed ?? 7);
    d.cloth({ colors: o.colors, tails: o.tails ?? 6, len: o.len ?? 0.175, w: o.w ?? 0.019, knot: o.knot ?? 0.014, flat: true, lift: 0.0105 });
    const m = drapeMesh(d.build({ free: true, flat: true, wind: 0.3, settle: 60 }));
    m.castShadow = true;
    obj.add(m);
  });
  return obj;
}

/** ข้าวกับน้ำแดง on a small tin tray (0.27 m): what is left out for the spirits. -> { object, liquid, straw, level(0..1) } */
export function createOfferingTray() {
  const k = new Kit(31, { grime: 0.25, vary: 0.15 }), grp = new THREE.Group();
  k.add(mat('inox'), G('tinTray', () => lathe([[0, 0.0012], [0.112, 0.001], [0.1165, 0.0022], [0.124, 0.0092], [0.1315, 0.0125], [0.1335, 0.0118], [0.134, 0.0134], [0.1325, 0.0146], [0.1305, 0.0142], [0.1225, 0.011], [0.1145, 0.0038], [0.11, 0.0024], [0, 0.0024]], 48)), { color: 0xb0aca0, w: { grime: 0.35, grimeH: 0.01, vary: 0.2 } });
  riceBowl(k, { p: [-0.052, 0.0024, 0.01], s: 1.02 });
  redDrink(k, { p: [0.05, 0.0024, 0], parts: false });
  const body = k.build({ name: 'offeringTray', shadows: true });
  const water = new THREE.Mesh(redFill(), mat('redwater')), straw = new THREE.Mesh(strawGeo(), goodsMat());
  for (const [m, c] of [[water, RED], [straw, [0.72, 0.17, 0.27]]]) {
    const n = m.geometry.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set(c, i * 3);
    m.geometry.setAttribute('color', new THREE.BufferAttribute(a, 3));
    m.position.set(0.05, 0.0024, 0);
  }
  straw.position.y += 0.01;
  straw.rotation.y = 0.7;
  grp.add(straw, water, ...body.children);
  const colour = water.geometry.attributes.color;
  const level = (f) => {
    const g = redFill(0.013 + 0.075 * f);
    g.setAttribute('color', colour);
    water.geometry.dispose();
    water.geometry = g;
  };
  return { object: grp, liquid: water, straw, level };
}
