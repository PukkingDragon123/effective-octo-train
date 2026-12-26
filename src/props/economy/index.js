// Money and the wallet as real objects (held in the hand, 0.3 m from the eye).
//   loadMoneyAssets() -> Promise   notes.webp, coins.webp, leather*.webp (tools/economy/build_notes.py; docs/credits/props.md)
//   createNote(kind, {seed, crumple 0..1, wet 0..1, hair}) -> Group   kind: NOTE_CELLS; origin = centre, front +Z, 15 x 7 cm
//     .userData.setKind(kind) prints another sheet on the same paper (what you took for a note); mark: false = no watermark
//   createCoin(1|5|10|'salung') -> Mesh   lying flat (+Y up)
//   createLeaf({dry}) -> Mesh             a leaf where a note should be
//   createWallet() -> Group   open bifold facing +Z, spine on Y; userData: open(0..1), setStack(kinds), slotTop, size [w, h]
//   LAMP.value (Vector4: world position of the lamp, strength): paper lets it through; only real notes have a watermark
import * as THREE from 'three';
import { makeRng, noise } from '../../core/math.js';
import { paintedMaterial } from '../../render/index.js';

export const NOTE_W = 0.15, NOTE_H = 0.07;
export const NOTE_CELLS = { 20: 0, 50: 1, 100: 2, 500: 3, 1000: 4, joss: 5, bloody: 6, burnt: 7, slip: 8 };
const ROWS = 9, GAP = 0.00011;
export const LAMP = { value: new THREE.Vector4(0, 0, 0, 0) };

const T = {};
let loading = null;
export function loadMoneyAssets(base = 'assets/props/economy/') {
  return (loading ||= Promise.all(['notes', 'coins', 'leather', 'leather_normal'].map(async (n) => {
    const t = await new THREE.TextureLoader().loadAsync(new URL(`${base}${n}.webp`, document.baseURI).href);
    t.colorSpace = n === 'notes' || n === 'leather' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    if (n.startsWith('leather')) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    T[n] = t;
  })));
}

// ------------------------------------------------------------------------------ paper
const PAPER = {
  vHead: `attribute vec2 aOther; varying vec2 vOther; varying vec3 vMoneyW; uniform float uFold;\n`,
  // in the wallet the sheets fold with it, about the spine
  vert: `vOther = aOther; float mx = transformed.x; transformed.z += abs(mx) * sin(uFold); transformed.x = mx * cos(uFold);\n`,
  fHead: `varying vec2 vOther; varying vec3 vMoneyW; uniform vec4 uLampM; uniform float uWetM; uniform float uNoMark; float moneyThin;\n`,
  map: `
    moneyThin = sampledDiffuseColor.a;
    if (moneyThin < 0.25) discard;
    moneyThin = mix(moneyThin, 0.72, uNoMark);
    diffuseColor.a = 1.0;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.49, 0.47), uWetM);
    vec3 moneyInk = diffuseColor.rgb;
    diffuseColor.rgb *= 1.0 - 0.72 * clamp(uLampM.w, 0.0, 1.0); // held against the lamp: its face is in its own shadow`,
  light: `{
    vec3 L = normalize(uLampM.xyz - vMoneyW), E = normalize(vMoneyW - cameraPosition);
    float thru = smoothstep(0.35, 0.97, dot(L, E)) * uLampM.w;
    float thin = pow(moneyThin, 6.0) * 2.4;
    vec3 other = texture2D(map, vOther).rgb; // the print on the far side shows through
    totalEmissiveRadiance += moneyInk * mix(vec3(1.0), other, 0.55) * vec3(1.0, 0.86, 0.66) * thin * thru;
  }`,
};
function paperMaterial(fold) {
  const m = paintedMaterial({ map: T.notes, roughness: 0.86, brush: 0, wet: 0, puddles: 0, atmoRim: 0, name: 'banknote' });
  const u = { uFold: fold, uLampM: LAMP, uWetM: { value: 0 }, uNoMark: { value: 0 } };
  const base = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = PAPER.vHead + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PAPER.vert)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMoneyW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = PAPER.fHead + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + PAPER.map)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + PAPER.light);
  };
  m.customProgramCacheKey = () => key() + '|money';
  m.userData.money = u;
  return m;
}
const NOFOLD = { value: 0 };

/** One sheet with two printed sides: bent by the hand, creased where it was folded, crushed by `crumple`. */
function sheetGeometry(seed, crumple, flat) {
  const rng = makeRng(seed), nx = 48, ny = 24;
  const folds = [[0, 0.0012 + crumple * 0.003], [(rng() < 0.5 ? -1 : 1) * 0.5, 0.0005 + crumple * 0.002]];
  const bow = 0.004 + rng() * 0.004, lift = (rng() - 0.5) * 0.012, off = seed * 3.7;
  const at = (u, v) => { // u, v = -1..1
    let z = -bow * u * u + lift * Math.max(0, u * v - 0.35) ** 2 * 3;
    for (const [c, h] of folds) z += h * Math.max(0, 1 - Math.abs(u - c) / 0.16);
    z += (0.0006 + crumple * 0.002) * Math.max(0, 1 - Math.abs(v + 0.02 * u) / 0.2);
    if (crumple) { // facets: folded noise makes sharp ridges, not waves
      const n = noise.noise3D(u * 2.6 + off, v * 1.5, 3.1), n2 = noise.noise3D(u * 6.5, v * 3.4 + off, 9.7);
      z += crumple * (0.0045 * (0.5 - Math.abs(n)) + 0.0018 * (0.5 - Math.abs(n2)));
    } else z += 0.0005 * noise.noise3D(u * 2 + off, v * 2, 1);
    return z * (flat ? 0.1 : 1);
  };
  const pos = [], uv = [], uv2 = [], idx = [], k = 1 - crumple * 0.05;
  for (const side of [1, -1]) {
    const b = pos.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1, v = (j / ny) * 2 - 1;
      pos.push(u * NOTE_W * 0.5 * k, v * NOTE_H * 0.5 * k, at(u, v) + side * GAP);
      const f = [i / nx / 2, j / ny], r = [1 - i / nx / 2, j / ny];
      uv.push(...(side > 0 ? f : r));
      uv2.push(...(side > 0 ? r : f));
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = b + j * (nx + 1) + i, c = a + nx + 1;
      side > 0 ? idx.push(a, a + 1, c + 1, a, c + 1, c) : idx.push(a, c + 1, a + 1, a, c, c + 1);
    }
  }
  const N = (nx + 1) * (ny + 1); // the cut edge
  const rim = [];
  for (let i = 0; i < nx; i++) rim.push([i, i + 1]);
  for (let j = 0; j < ny; j++) rim.push([j * (nx + 1) + nx, (j + 1) * (nx + 1) + nx]);
  for (let i = nx; i > 0; i--) rim.push([ny * (nx + 1) + i, ny * (nx + 1) + i - 1]);
  for (let j = ny; j > 0; j--) rim.push([j * (nx + 1), (j - 1) * (nx + 1)]);
  for (const [a, b] of rim) idx.push(a, a + N, b, b, a + N, b + N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aOther', new THREE.Float32BufferAttribute(uv2, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData = { uv, uv2 };
  return g;
}
function printCell(geo, kind) {
  const row = NOTE_CELLS[kind] ?? 0;
  for (const [n, src] of [['uv', geo.userData.uv], ['aOther', geo.userData.uv2]]) {
    const a = geo.attributes[n];
    for (let i = 0; i < a.count; i++) a.setXY(i, src[i * 2], 1 - (row + 1 - (src[i * 2 + 1] * 0.976 + 0.012)) / ROWS);
    a.needsUpdate = true;
  }
}

export function createNote(kind = 100, { seed = 1, crumple = 0, wet = 0, hair = false, mark = true, fold = NOFOLD, flat = false } = {}) {
  const g = new THREE.Group();
  const geo = sheetGeometry(seed, crumple, flat);
  const mesh = new THREE.Mesh(geo, paperMaterial(fold));
  mesh.castShadow = true; // (a sheet thinner than a shadow texel: it takes no shadow of its own)
  g.name = 'banknote';
  g.add(mesh);
  const D = g.userData;
  D.setMark = (on) => { mesh.material.userData.money.uNoMark.value = on ? 0 : 1; };
  D.setWet = (w) => { mesh.material.userData.money.uWetM.value = w; mesh.material.roughness = 0.86 - 0.62 * w; };
  D.setKind = (k) => { D.kind = k; printCell(geo, k); };
  D.setHair = (on) => {
    if (on && !D.hair) g.add((D.hair = hairStrands(seed + 5)));
    if (D.hair) D.hair.visible = !!on;
  };
  D.dispose = () => { geo.dispose(); mesh.material.dispose(); D.hair?.geometry.dispose(); };
  D.setKind(kind);
  D.setWet(wet);
  D.setMark(mark);
  if (hair) D.setHair(true);
  return g;
}

/** A few long black hairs, wet, stuck across the paper and hanging off its edge. */
function hairStrands(seed) {
  const rng = makeRng(seed), geos = [];
  for (let i = 0; i < 9; i++) {
    const x = (rng() - 0.3) * 0.07, pts = [], sway = (rng() - 0.5) * 0.05, w = rng() * 6;
    for (let j = 0; j <= 7; j++) {
      const t = j / 7, y = 0.02 + rng() * 0.004 - t * (0.07 + rng() * 0.01);
      pts.push(new THREE.Vector3(x + sway * t * t + Math.sin(t * 5 + w) * 0.006, y, 0.0028 + (y < -0.034 ? -0.004 * t : 0) + Math.sin(t * 9 + w) * 0.0009));
    }
    geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, 0.00016, 3));
  }
  const pos = [], nor = [], idx = [];
  for (const q of geos) {
    const b = pos.length / 3;
    pos.push(...q.attributes.position.array);
    nor.push(...q.attributes.normal.array);
    for (const i of q.index.array) idx.push(i + b);
    q.dispose();
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  m.setIndex(idx);
  return new THREE.Mesh(m, paintedMaterial({ color: 0x0b0908, roughness: 0.32, brush: 0, puddles: 0, name: 'strayHair' }));
}

// ------------------------------------------------------------------------------ coins
const COIN = { 1: [0.0205, 0.0016, 0, 0xd2d0c8], 5: [0.024, 0.0019, 1, 0xc8c6be], 10: [0.026, 0.002, 2, 0xd0a860], salung: [0.018, 0.0014, 3, 0xa88660] };
const coinCache = new Map();
export function createCoin(v = 1) {
  const [d, h, cell, color] = COIN[v] || COIN[1], r = d / 2;
  let c = coinCache.get(v);
  if (!c) {
    const seg = 72, pos = [], nor = [], uv = [], idx = [];
    const ring = (rad, y, n, map, reed = 0) => {
      const b = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), q = rad * (1 - (reed && i % 2 ? reed : 0));
        pos.push(x * q, y, z * q);
        nor.push(x * n[0], n[1], z * n[0]);
        const k = (rad / r) * 0.485 * map;
        uv.push((cell + 0.5 + x * k) / 4, 0.75 - (z * k) / 2);
      }
      return b;
    };
    const wall = (a, b) => { for (let i = 0; i < seg; i++) idx.push(a + i, a + i + 1, b + i, a + i + 1, b + i + 1, b + i); };
    for (const s of [1, -1]) {
      const y = (s * h) / 2, c0 = ring(0, y, [0, s], 1), c1 = ring(r * 0.955, y, [0, s], 1), c2 = ring(r, y * 0.8, [0.7, s * 0.7], 0.985);
      const face = (a, b) => (s > 0 ? wall(a, b) : wall(b, a));
      face(c0, c1);
      face(c1, c2);
    }
    wall(ring(r, h * 0.4, [1, 0], 0.97, 0.012), ring(r, -h * 0.4, [1, 0], 0.97, 0.012));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    // colour: the grime half of the sheet (one step down); the relief above it
    const map = T.coins.clone();
    map.offset.y = -0.5;
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    const old = v === 'salung';
    const m = paintedMaterial({ color, map, normalMap: T.coins, normalScale: old ? 0.6 : 1.2, roughness: old ? 0.68 : 0.58, metalness: old ? 0.6 : 0.8, moss: old ? 0.08 : 0, brush: old ? 0.6 : 0.3, puddles: 0, envMapIntensity: 1.3, name: 'coin' });
    coinCache.set(v, (c = { g, m }));
  }
  const mesh = new THREE.Mesh(c.g, c.m);
  mesh.name = 'coin';
  mesh.castShadow = true;
  return mesh;
}

let leafTex = null;
/** The leaf that lay in the hand instead of a note (CC0 leaf scan, src foliage). */
export function createLeaf({ dry = 1 } = {}) {
  leafTex ||= Object.assign(new THREE.TextureLoader().load(new URL('assets/textures/foliage/leaf_tropical.webp', document.baseURI).href), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
  const g = new THREE.PlaneGeometry(0.062, 0.135, 10, 20), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, Math.abs(x) * (0.2 + 0.5 * dry) - y * y * (0.8 + dry) + 0.002 * Math.sin(y * 90 + x * 60) * dry);
    uv.setXY(i, 0.13 + uv.getX(i) * 0.225, 0.608 + uv.getY(i) * 0.385);
  }
  g.rotateZ(Math.PI / 2);
  g.computeVertexNormals();
  return new THREE.Mesh(g, paintedMaterial({ map: leafTex, color: dry ? 0xb08a58 : 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, brush: 0.1, puddles: 0, translucency: 0.3, name: 'leafNote' }));
}

// ------------------------------------------------------------------------------ wallet
const WW = 0.112, WH = 0.092, R = 0.007;
/** Leather panel: rounded outline, edges turned over, worn soft (no sharp box). notch: thumb cut in the top edge. */
function panel(x0, x1, y0, y1, t, { notch = 0, puff = 0.0006, seed = 1 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(x0 + R, y0);
  s.lineTo(x1 - R, y0); s.quadraticCurveTo(x1, y0, x1, y0 + R);
  s.lineTo(x1, y1 - R); s.quadraticCurveTo(x1, y1, x1 - R, y1);
  if (notch) { const c = (x0 + x1) / 2, w = 0.013; s.lineTo(c + w, y1); s.bezierCurveTo(c + w * 0.6, y1 - notch, c - w * 0.6, y1 - notch, c - w, y1); }
  s.lineTo(x0 + R, y1); s.quadraticCurveTo(x0, y1, x0, y1 - R);
  s.lineTo(x0, y0 + R); s.quadraticCurveTo(x0, y0, x0 + R, y0);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0002, t - 0.0008), bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0005, bevelOffset: -0.0005, bevelSegments: 3, curveSegments: 8 });
  const p = g.attributes.position, uv = g.attributes.uv, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const m = (1 - ((x - cx) / (x1 - x0) * 2) ** 2) * (1 - ((y - cy) / (y1 - y0) * 2) ** 2);
    p.setZ(i, p.getZ(i) + m * puff + noise.noise3D(x * 34 + seed, y * 34, seed) * 0.0005);
    uv.setXY(i, x * 8.5 + seed * 0.37, y * 8.5 + seed * 0.61);
  }
  g.computeVertexNormals();
  return g;
}
/** A real stitch: waxed thread, dipping into the leather at both ends. */
function stitches(paths, z) {
  const pts = [new THREE.Vector3(0, 0, -0.0004), new THREE.Vector3(0.0006, 0, 0.0002), new THREE.Vector3(0.0019, 0, 0.0002), new THREE.Vector3(0.0025, 0, -0.0004)];
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.00028, 5);
  const M = [], q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
  for (const [ax, ay, bx, by] of paths) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.floor(L / 0.0033), a = Math.atan2(by - ay, bx - ax);
    for (let i = 0; i < n; i++) M.push(new THREE.Matrix4().compose(new THREE.Vector3(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, z), q.setFromAxisAngle(Z, a + Math.sin(i * 7.3 + ax * 900) * 0.05).clone(), one));
  }
  const m = new THREE.InstancedMesh(geo, paintedMaterial({ color: 0x9c8a66, roughness: 0.8, brush: 0.2, puddles: 0, instanced: true, name: 'thread' }), M.length);
  M.forEach((x, i) => m.setMatrixAt(i, x));
  m.frustumCulled = false;
  return m;
}
let leather = null, card = null;
export function createWallet() {
  leather ||= paintedMaterial({ map: T.leather, normalMap: T.leather_normal, normalScale: 0.8, color: 0x7d5a48, roughness: 0.55, brush: 0.15, puddles: 0, name: 'walletLeather' });
  const root = new THREE.Group(), fold = { value: 0 };
  root.name = 'wallet';
  const add = (par, geo, z, mat = leather) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    m.castShadow = m.receiveShadow = true;
    par.add(m);
    return m;
  };
  const L = new THREE.Group(), Rr = new THREE.Group();
  root.add(L, Rr);
  const b = -WH / 2;
  for (const [G, s] of [[L, -1], [Rr, 1]]) {
    const x = (a, c) => (s < 0 ? [-c, -a] : [a, c]);
    add(G, panel(...x(0.001, WW), b, WH / 2, 0.0016, { seed: 2 + s }), -0.004); // cover
    add(G, panel(...x(0.003, WW - 0.002), b + 0.001, 0.0245, 0.0013, { seed: 5 + s, puff: 0.0016 }), 0.0014); // the inner wall of the note pocket
    // card slots, each lower one in front
    const tops = s < 0 ? [0.0125, 0.001, -0.0105] : [0.0065];
    tops.forEach((y, i) => add(G, panel(...x(0.0065, WW - 0.006), b + 0.0025, y, 0.001, { notch: s < 0 ? 0 : 0.008, seed: 9 + i * 3 + s, puff: 0.0008 }), 0.0034 + i * 0.0012));
    const e = 0.0034, X = x(e, WW - e + 0.001);
    G.add(stitches([[X[0], b + 0.003, X[1], b + 0.003], [s < 0 ? X[0] : X[1], b + 0.003, s < 0 ? X[0] : X[1], 0.022]], 0.0034 + (s < 0 ? 0.0012 : 0)));
  }
  // the spine: a soft roll of leather between the halves
  const sp = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.0045, 0, -0.0032), new THREE.Vector3(-0.002, 0, -0.0042), new THREE.Vector3(0.002, 0, -0.0042), new THREE.Vector3(0.0045, 0, -0.0032)]).getPoints(8);
  const sg = new THREE.PlaneGeometry(1, WH - 0.002, 8, 1), spos = sg.attributes.position;
  for (let i = 0; i < spos.count; i++) spos.setXYZ(i, sp[i % 9].x, spos.getY(i), sp[i % 9].z);
  sg.computeVertexNormals();
  const spine = add(root, sg, 0, leather.clone());
  spine.material.side = THREE.DoubleSide;
  // an amulet card behind the slot's edge (scan already in the game)
  if (!card) {
    const t = new THREE.TextureLoader().load(new URL('assets/textures/printed/amulet_card__luangpho.webp', document.baseURI).href);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    card = paintedMaterial({ map: t, roughness: 0.35, brush: 0, puddles: 0, name: 'amuletCard' });
  }
  const cg = new THREE.PlaneGeometry(0.036, 0.052, 4, 6);
  const cm = add(Rr, cg, 0.0031, card);
  cm.position.set(0.057, -0.003, 0.0031);
  cm.rotation.z = -0.03;
  const stack = new THREE.Group();
  root.add(stack);
  const D = root.userData;
  D.size = [WW * 2, WH];
  D.fold = fold;
  D.open = (k) => {
    const a = (1 - k) * 1.5; // each half swings toward the reader
    fold.value = a;
    L.rotation.y = a;
    Rr.rotation.y = -a;
    spine.scale.x = Math.max(0.35, Math.cos(a));
    root.updateMatrixWorld(true);
  };
  /** what sticks out of the note pocket: [{kind, seed, crumple, wet, hair}] back to front */
  D.setStack = (list) => {
    for (const n of [...stack.children]) { n.userData.dispose(); n.removeFromParent(); }
    const n = Math.min(12, list.length);
    for (let i = 0; i < n; i++) {
      const o = list[i], rng = makeRng((o.seed || 1) * 31 + 7);
      const m = createNote(o.kind, { ...o, crumple: Math.min(0.25, o.crumple || 0), fold, flat: true });
      m.position.set((rng() - 0.5) * 0.03, 0.002 + rng() * 0.007 - i * 0.0004, -0.0018 + (i / 12) * 0.0026);
      m.rotation.z = (rng() - 0.5) * 0.045;
      stack.add(m);
    }
    D.stack = stack.children;
  };
  D.open(1);
  return root;
}
