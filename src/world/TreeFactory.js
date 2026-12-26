// Procedural Thai jungle vegetation. Each species builds a seeded SKELETON (branch tubes + leaf cards),
// then meshes it at several detail levels so LODs keep the same shape.
// Leaf cards come from the baked foliage atlas (tools/foliage: real sprays of scanned leaves at metric
// scale; card table in foliageSlots.js) and are always placed at true size: a card is as large as the
// plant part it shows. Cards are folded along their stem and curved, with crown-bent normals.
// Geometry per variant & LOD: { bark, banyanBark, leaves, stem, bamboo } with position / normal / uv / color.
import * as THREE from 'three';
import { makeRng, SimplexNoise } from '../core/math.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CARDS } from './foliageSlots.js';
import { MORPH_R } from './constants.js';

const TAU = Math.PI * 2;
const GOLDEN = 2.39996323;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// ----------------------------------------------------------------------------------
// Geometry builder
// ----------------------------------------------------------------------------------
const LOD1_GROW = 1.24, LOD1_WIDE = 1.25; // the 60 % of the leaf cards LOD1 keeps make up for the others
export class GeoBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.col = [];
    this.idx = [];
    this.mv = []; // LOD morph per vertex (leaf cards only), see ForestBatch
  }
  /** The last vertex moves to (x, y, z) when its card morphs; w = when (see ForestBatch). */
  m(x, y, z, w) {
    const i = this.pos.length - 3, q = 32767 / MORPH_R;
    this.mv.push(Math.round((x - this.pos[i]) * q), Math.round((y - this.pos[i + 1]) * q), Math.round((z - this.pos[i + 2]) * q), Math.round(w * 32767));
  }
  get count() {
    return this.pos.length / 3;
  }
  v(x, y, z, nx, ny, nz, u, vv, r, g, b) {
    this.pos.push(x, y, z);
    this.nrm.push(nx, ny, nz);
    this.uv.push(u, vv);
    this.col.push(r, g, b);
    return this.pos.length / 3 - 1;
  }
  t(a, b, c) {
    this.idx.push(a, b, c);
  }
  build() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.mv.length === this.count * 4) g.setAttribute('wMorph', new THREE.BufferAttribute(new Int16Array(this.mv), 4, true));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/**
 * Tube along pts [{x,y,z,r}] with parallel-transport frames.
 * o: { radial, uMeters=1.1 (bark tile width), vMeters=1.6, color(i, t, y) -> [r,g,b], rFn(i, ang, r) -> r, yFn(t, ang) -> height offset, cap }
 */
export function addTube(B, pts, o = {}) {
  const n = pts.length;
  if (n < 2) return;
  const radial = Math.max(3, o.radial || 6);
  const r0 = pts[0].r;
  const uRep = Math.max(1, Math.round((TAU * r0) / (o.uMeters ?? 1.1)));
  const vM = o.vMeters ?? 1.6;
  const T = new THREE.Vector3(), N = new THREE.Vector3(), Bn = new THREE.Vector3();
  _a.set(pts[1].x - pts[0].x, pts[1].y - pts[0].y, pts[1].z - pts[0].z).normalize();
  N.set(0, 1, 0);
  if (Math.abs(_a.dot(N)) > 0.9) N.set(1, 0, 0);
  N.sub(_b.copy(_a).multiplyScalar(N.dot(_a))).normalize();
  let vAcc = o.v0 ?? 0;
  const base = B.count;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const pn = pts[Math.min(n - 1, i + 1)], pp = pts[Math.max(0, i - 1)];
    T.set(pn.x - pp.x, pn.y - pp.y, pn.z - pp.z).normalize();
    N.sub(_b.copy(T).multiplyScalar(N.dot(T))).normalize();
    Bn.crossVectors(T, N).normalize();
    if (i > 0) vAcc += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z) / vM;
    const t = i / (n - 1);
    const col = o.color ? o.color(i, t, p.y) : [1, 1, 1];
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const dx = N.x * ca + Bn.x * sa, dy = N.y * ca + Bn.y * sa, dz = N.z * ca + Bn.z * sa;
      const r = o.rFn ? o.rFn(i, ang, p.r, p) : p.r;
      B.v(p.x + dx * r, p.y + dy * r + (o.yFn ? o.yFn(t, ang) : 0), p.z + dz * r, dx, dy, dz, (j / radial) * uRep, vAcc, col[0], col[1], col[2]);
    }
  }
  const row = radial + 1;
  if (o.rFn) {
    // flutes, buttresses and knots light correctly: normals from the displaced surface
    const P = B.pos;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= radial; j++) {
        const jm = base + i * row + (j ? j - 1 : radial - 1), jp = base + i * row + (j < radial ? j + 1 : 1);
        const im = base + Math.max(0, i - 1) * row + j, ip = base + Math.min(n - 1, i + 1) * row + j;
        _a.set(P[jp * 3] - P[jm * 3], P[jp * 3 + 1] - P[jm * 3 + 1], P[jp * 3 + 2] - P[jm * 3 + 2]);
        _b.set(P[ip * 3] - P[im * 3], P[ip * 3 + 1] - P[im * 3 + 1], P[ip * 3 + 2] - P[im * 3 + 2]);
        _c.crossVectors(_a, _b).normalize();
        const k = (base + i * row + j) * 3;
        if (_c.x * B.nrm[k] + _c.y * B.nrm[k + 1] + _c.z * B.nrm[k + 2] < 0) _c.negate();
        if (_c.lengthSq() > 0.5) B.nrm[k] = _c.x, (B.nrm[k + 1] = _c.y), (B.nrm[k + 2] = _c.z);
      }
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1;
      B.t(a, b, c);
      B.t(b, d, c);
    }
  }
  if (o.cap) {
    const p = pts[n - 1];
    const ci = B.v(p.x + T.x * p.r * 0.3, p.y + T.y * p.r * 0.3, p.z + T.z * p.r * 0.3, T.x, T.y, T.z, 0.5, vAcc, 0.6, 0.55, 0.5);
    const last = base + (n - 1) * row;
    for (let j = 0; j < radial; j++) B.t(last + j, last + j + 1, ci);
  }
}

// ----------------------------------------------------------------------------------
// Leaf cards
// ----------------------------------------------------------------------------------
/** Bent normal of a card vertex: its own surface normal turned toward the outside of the crown. */
function cardNormal(n, x, y, z, crownC, bend) {
  if (bend > 0) {
    let rx = x - crownC.x, ry = (y - crownC.y) * 1.25, rz = z - crownC.z;
    const l = Math.hypot(rx, ry, rz) || 1;
    rx /= l; ry /= l; rz /= l;
    const s = n.x * rx + n.y * ry + n.z * rz < 0 ? -1 : 1; // the outward side of the card
    n.set(n.x * s * (1 - bend) + rx * bend, n.y * s * (1 - bend) + ry * bend + 0.12, n.z * s * (1 - bend) + rz * bend);
  }
  return n.normalize();
}

/**
 * One atlas card at true size. o: { p anchor point, d growth direction, n normal hint, card, s scale=1,
 * tint, fold (dihedral along the stem, + = V), droop (rad over the card, bends away from the normal),
 * wrapR (curve around a trunk of this radius), center (anchor in the middle), bend 0..1, ny rows }.
 */
function addCard(B, o, crownC, flat, shade, mw = 0.5) {
  const K = CARDS[o.card];
  const s = o.s ?? 1, w = K[4] * s, h = K[5] * s;
  const ax = o.center ? 0.5 : Math.min(0.85, Math.max(0.15, K[6])), ay = o.center ? 0.5 : K[7];
  const t = _a.copy(o.d).normalize();
  const side = _b.crossVectors(t, o.n).normalize();
  if (side.lengthSq() < 0.5) side.crossVectors(t, Math.abs(t.y) < 0.9 ? UP : _c.set(1, 0, 0)).normalize();
  const nrm = _c.crossVectors(side, t);
  const cols = flat ? [0, 1] : [0, ax, 1], ny = flat ? 1 : o.ny ?? 2;
  const fold = flat ? 0 : o.fold ?? 0, droop = o.droop ?? 0, wr = o.wrapR ?? 0;
  const base = B.count, n = new THREE.Vector3(), grow = o.lod1 === 'keep' ? 1 : LOD1_GROW;
  const tint = o.tint;
  for (let j = 0; j <= ny; j++) {
    const fy = j / ny, a = (fy - ay) * h, ph = (droop * a) / h;
    const ty = a * (1 - (ph * ph) / 6), tz = (-a * ph) / 2, cp = Math.cos(ph), sp = Math.sin(ph);
    for (const fx of cols) {
      const c = (fx - ax) * w;
      let z = tz + fold * Math.abs(c);
      let nx = -fold * Math.sign(c);
      if (wr) {
        z -= (c * c) / (2 * wr);
        nx += c / wr;
      }
      const x = o.p.x + side.x * c + t.x * ty + nrm.x * z, y = o.p.y + side.y * c + t.y * ty + nrm.y * z, zz = o.p.z + side.z * c + t.z * ty + nrm.z * z;
      n.set(side.x * nx + nrm.x * cp + t.x * sp, side.y * nx + nrm.y * cp + t.y * sp, side.z * nx + nrm.z * cp + t.z * sp);
      cardNormal(n, x, y, zz, o.crownC || crownC, o.bend ?? 0.6);
      const k = (shade ? shade(x, y, zz) : 1) * (o.root ? o.root + (1 - o.root) * Math.min(1, fy * 1.6) : 1);
      B.v(x, y, zz, n.x, n.y, n.z, K[0] + (K[2] - K[0]) * fx, K[1] + (K[3] - K[1]) * fy, tint[0] * k, tint[1] * k, tint[2] * k);
      if (mw < 0) {
        // this point on the flat LOD1 quad: between its corner rows (fy 0 and 1), droop and trunk wrap included
        let ta = 0, za = 0;
        for (const e of [0, 1]) {
          const ea = (e - ay) * h * grow, ep = (droop * (e - ay)), q = e ? fy : 1 - fy;
          ta += ea * (1 - (ep * ep) / 6) * q;
          za += ((-ea * ep) / 2) * q;
        }
        const c1 = c * grow;
        if (wr) for (const e of [0, 1]) za -= (((e - ax) * w * grow) ** 2 / (2 * wr)) * (e ? fx : 1 - fx);
        B.m(o.p.x + side.x * c1 + t.x * ta + nrm.x * za, o.p.y + side.y * c1 + t.y * ta + nrm.y * za, o.p.z + side.z * c1 + t.z * ta + nrm.z * za, -1);
      }
      else B.m(o.p.x, o.p.y, o.p.z, mw);
    }
  }
  const nc = cols.length;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nc - 1; i++) {
    const q = base + j * nc + i;
    B.t(q, q + 1, q + nc);
    B.t(q + 1, q + nc + 1, q + nc);
  }
}

/**
 * A long blade / frond swept along a spine: o = { spine [Vector3], sides [Vector3], card, s, fold, tint, shadeFn(t), up }.
 * The card's stem line follows the spine; widths stay at the card's true size.
 */
function addFrond(B, o, skip, mw = 0.5) {
  const K = CARDS[o.card];
  let { spine, sides } = o;
  if (skip && spine.length > 4) {
    const keep = (_, i) => i % 2 === 0 || i === spine.length - 1;
    sides = sides.filter(keep);
    spine = spine.filter(keep);
  }
  const N = spine.length, w = K[4] * (o.s ?? 1) * (o.wk ?? 1), ax = K[6], ay = Math.max(0, K[7]);
  const base = B.count, fold = o.fold ?? 0;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), p = spine[i];
    _a.subVectors(spine[Math.min(N - 1, i + 1)], spine[Math.max(0, i - 1)]).normalize();
    _b.copy(sides[i]).normalize();
    _c.crossVectors(_b, _a).normalize();
    if (_c.y < 0 && !o.keepNormal) _c.negate();
    const k = o.shadeFn ? o.shadeFn(t) : 1, fy = o.lobes ? t : ay + (1 - ay) * t;
    for (const fx of [0, ax, 1]) {
      const c = (fx - ax) * w, z = fold * Math.abs(c), sg = Math.sign(c);
      const nx = _c.x - _b.x * fold * sg, ny = _c.y - _b.y * fold * sg + 0.2, nz = _c.z - _b.z * fold * sg, l = Math.hypot(nx, ny, nz) || 1;
      B.v(p.x + _b.x * c + _c.x * z, p.y + _b.y * c + _c.y * z, p.z + _b.z * c + _c.z * z, nx / l, ny / l, nz / l, K[0] + (K[2] - K[0]) * fx, K[1] + (K[3] - K[1]) * fy, o.tint[0] * k, o.tint[1] * k, o.tint[2] * k);
      if (mw < 0) {
        // onto the LOD1 blade: every second spine point is gone there, a thinned plant has wider blades
        const q = N > 4 && i % 2 && i < N - 1 ? _m.addVectors(spine[i - 1], spine[i + 1]).multiplyScalar(0.5) : p, g = o.lod1 === 'keep' ? 1 : LOD1_WIDE;
        B.m(q.x + (_b.x * c + _c.x * z) * g, q.y + (_b.y * c + _c.y * z) * g, q.z + (_b.z * c + _c.z * z) * g, -1);
      } else B.m(p.x, p.y, p.z, mw);
    }
  }
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < 2; k++) {
    const a = base + i * 3 + k;
    B.t(a, a + 3, a + 1);
    B.t(a + 1, a + 3, a + 4);
  }
}

// ----------------------------------------------------------------------------------
// Skeleton helpers
// ----------------------------------------------------------------------------------
/** Grow a branch path: start {x,y,z}, dir Vector3, length, r0 -> r1, segments, tropism (up +), gravity sag, wobble. */
function growPath(rng, start, dir, len, r0, r1, segs, o = {}) {
  const pts = [{ x: start.x, y: start.y, z: start.z, r: r0 }];
  const d = dir.clone().normalize();
  let x = start.x, y = start.y, z = start.z;
  const step = len / segs;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    d.y += (o.tropism ?? 0) * step * 0.1 - (o.gravity ?? 0) * step * 0.1 * t;
    if (o.outward) {
      // pull toward horizontal outward direction
      d.x += o.outward.x * step * 0.08;
      d.z += o.outward.z * step * 0.08;
    }
    const wob = o.wobble ?? 0.15;
    d.x += (rng() - 0.5) * wob;
    d.y += (rng() - 0.5) * wob * 0.6;
    d.z += (rng() - 0.5) * wob;
    d.normalize();
    x += d.x * step;
    y += d.y * step;
    z += d.z * step;
    const r = r0 + (r1 - r0) * Math.pow(t, o.taperPow ?? 1);
    pts.push({ x, y, z, r });
  }
  return pts;
}

function pointOn(pts, t) {
  const f = t * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const k = f - i;
  const a = pts[i], b = pts[i + 1];
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, r: a.r + (b.r - a.r) * k, dir: new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize() };
}

function randPerp(rng, dir) {
  const v = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5);
  v.sub(dir.clone().multiplyScalar(v.dot(dir))).normalize();
  return v;
}

/**
 * Branch collar: a branch grows out of its parent with a swelling that narrows into the
 * branch (no tube poking out of a tube). Adds a hidden point inside the parent and flares the
 * first ring. Level-0 trunks without an rFn get a lobed root flare instead.
 */
function withCollar(br) {
  const pts = br.pts;
  if (pts.length < 2 || br.noCollar) return br;
  if (br.level === 0) {
    if (br.rFn || br.mat === 'stem' || br.mat === 'bamboo') return br;
    const y0 = pts[0].y + 0.35;
    const lobes = 3 + ((Math.abs(pts[0].r * 997) | 0) % 3);
    const ph = pts[0].r * 31;
    return {
      ...br,
      rFn: (i, ang, r, p) => {
        const k = Math.exp(-Math.max(0, p.y - y0) / 0.45);
        return r * (1 + k * (0.45 + 0.55 * Math.pow(Math.max(0, Math.cos(ang * lobes + ph)), 4)));
      },
    };
  }
  const a = pts[0], b = pts[1];
  let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  const back = Math.min(a.r * 2.2, 0.4);
  const inner = { x: a.x - dx * back, y: a.y - dy * back, z: a.z - dz * back, r: a.r * 1.25 };
  const flare = { ...a, r: a.r * 1.38 };
  const mid = { x: a.x + dx * Math.min(l * 0.5, a.r * 1.5), y: a.y + dy * Math.min(l * 0.5, a.r * 1.5), z: a.z + dz * Math.min(l * 0.5, a.r * 1.5), r: a.r * 1.08 };
  return { ...br, pts: [inner, flare, mid, ...pts.slice(1)] };
}

// ----------------------------------------------------------------------------------
// Skeleton -> mesh
// ----------------------------------------------------------------------------------
/** Occlusion inside the crown: outer leaves full, the heart and the underside dark (from the leaf positions). */
function crownShade(skel) {
  const L = skel.leaves.filter((l) => l.p && !l.free);
  if (L.length < 12) return null;
  const c = V(0, 0, 0);
  for (const l of L) c.add(l.p);
  c.multiplyScalar(1 / L.length);
  let rx = 0, ry = 0;
  for (const l of L) {
    rx += Math.hypot(l.p.x - c.x, l.p.z - c.z);
    ry += Math.abs(l.p.y - c.y);
  }
  rx = (rx / L.length) * 1.5 + 0.4;
  ry = (ry / L.length) * 2 + 0.4;
  if (!skel.crownC) skel.crownC = V(c.x, c.y - ry * 0.35, c.z);
  return (x, y, z) => {
    const k = Math.hypot((x - c.x) / rx, (y - c.y) / ry, (z - c.z) / rx);
    return (0.4 + 0.6 * smooth(0.3, 0.95, k)) * (0.72 + 0.28 * clamp01(((y - c.y) / ry) * 0.5 + 0.6));
  };
}
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * skel: { branches: [{pts, level, mat?, rFn?, color?, radial?}], leaves: [card specs (addCard) | {spine,...} (addFrond)], crownC }
 * lod 0 = full, 1 = reduced. Returns { bark, banyanBark, leaves, stem, bamboo } geometries (null when empty).
 */
export function meshSkeleton(skel, lod = 0, single = false) {
  const builders = { bark: new GeoBuilder(), banyanBark: new GeoBuilder(), leaves: new GeoBuilder(), stem: new GeoBuilder(), bamboo: new GeoBuilder() };
  for (const br0 of skel.branches) {
    if (lod >= 1 && br0.level >= (skel.lod1MaxLevel ?? 3) && br0.pts[0].r < (skel.lod1MinR ?? 0.06)) continue;
    const br = withCollar(br0);
    const r0 = br.pts[0].r;
    let radial = r0 > 0.6 ? 16 : r0 > 0.3 ? 12 : r0 > 0.12 ? 8 : r0 > 0.05 ? 6 : 4;
    if (br.radial) radial = br.radial;
    if (lod >= 1) radial = Math.max(3, Math.round(radial * 0.5));
    let pts = br.pts;
    if (lod >= 1 && (pts.length > 4 || br0.far)) pts = pts.filter((_, i) => i % (br0.far ? 3 : 2) === 0 || i === pts.length - 1);
    // thin stalks stay about a pixel wide in the distance instead of breaking into dashes
    if (lod >= 1 && br.mat === 'stem' && r0 < 0.03) pts = pts.map((q) => ({ ...q, r: Math.max(q.r, 0.017) }));
    addTube(builders[br.mat || 'bark'], pts, { radial, color: br.color, rFn: br.rFn, yFn: br.yFn, uMeters: br.uMeters, vMeters: br.vMeters, cap: br.cap });
  }
  const shade = skel._shade === undefined ? (skel._shade = skel.noShade ? null : crownShade(skel)) : skel._shade;
  const crownC = skel.crownC || V(0, 1, 0);
  let k = 0, n = 0;
  for (const lf of skel.leaves) {
    // far version: 60 % of the cards, a little larger, flat, without the strands hanging from crowns (`near`); up close every card knows
    // how it gets there (ForestBatch morphs it before the switch)
    const thin = lf.lod1 !== 'keep', drop = (thin && k % 5 < 2) || lf.near, ph = ((k + n++ * 0.37) * 0.618034) % 1;
    if (thin) k++;
    if (lod >= 1 && drop) continue;
    const w = lod >= 1 || single ? 0.5 + ph * 0.45 : drop ? ph * 0.45 : -1;
    if (lf.spine) addFrond(builders.leaves, lod >= 1 && thin ? { ...lf, wk: LOD1_WIDE } : lf, lod >= 1, w);
    else addCard(builders.leaves, lod >= 1 && thin ? { ...lf, s: (lf.s ?? 1) * LOD1_GROW } : lf, crownC, lod >= 1, lf.free ? null : shade, w);
  }
  for (const bl of skel.blossoms || []) addBlossom(builders.stem, bl, lod);
  if (!lod) for (const rows of skel.flaps || []) addFlap(builders.stem, rows);
  return {
    bark: builders.bark.build(),
    banyanBark: builders.banyanBark.build(),
    leaves: builders.leaves.build(),
    stem: builders.stem.build(),
    bamboo: builders.bamboo.build(),
  };
}

/** A loose strip of leaf sheath round a stem: rows bottom to top { x, y, z axis, r, a azimuth, w angle, v, col }. Both sides. */
function addFlap(B, rows) {
  const n = 3;
  for (const s of [1, -1]) {
    const base = B.count;
    rows.forEach((q, i) => {
      const lo = rows[Math.max(0, i - 1)], hi = rows[Math.min(rows.length - 1, i + 1)], sl = (hi.r - lo.r) / Math.max(0.02, Math.abs(hi.y - lo.y));
      for (let j = 0; j <= n; j++) {
        const f = j / n - 0.5, a = q.a + f * q.w, r = q.r + 0.018 * Math.abs(f) * (i / rows.length), ca = Math.cos(a), sa = Math.sin(a), l = s / Math.hypot(1, sl), k = s > 0 ? 1 : 0.6;
        B.v(q.x + ca * r, q.y, q.z + sa * r, ca * l, -sl * l, sa * l, (f * q.w * q.r) / 0.3 + q.a, q.v, q.col[0] * k, q.col[1] * k, q.col[2] * k);
      }
    });
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) {
      const a = base + i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1;
      if (s > 0) B.t(a, c, b), B.t(b, c, d);
      else B.t(a, b, c), B.t(b, d, c);
    }
  }
}

/** Banana blossom: a teardrop bud of overlapping maroon bracts (surface of revolution with shingled scales). */
function addBlossom(B, bl, lod) {
  const radial = lod ? 8 : 14, rows = lod ? 8 : 16;
  const ax = bl.axis.clone().normalize();
  const t1 = new THREE.Vector3(1, 0, 0);
  if (Math.abs(ax.x) > 0.9) t1.set(0, 0, 1);
  const u = new THREE.Vector3().crossVectors(ax, t1).normalize();
  const v = new THREE.Vector3().crossVectors(ax, u).normalize();
  const base = B.count;
  const scales = 5;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    // teardrop profile, widest at 35 %
    let r = bl.r * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.75) * (1 - 0.35 * t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      // shingled bracts: each scale bulges then tucks under the next one
      const sc = (t * scales + (Math.floor(a / (TAU / 3)) % 2) * 0.5) % 1;
      const rr = r * (1 + 0.12 * sc - 0.05) * (1 + 0.04 * Math.cos(a * 3));
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = u.x * ca + v.x * sa, ny = u.y * ca + v.y * sa, nz = u.z * ca + v.z * sa;
      const along = t * bl.len;
      const shade = 0.55 + 0.45 * sc;
      B.v(bl.p.x + ax.x * along + nx * rr, bl.p.y + ax.y * along + ny * rr, bl.p.z + ax.z * along + nz * rr, nx - ax.x * 0.2, ny - ax.y * 0.2, nz - ax.z * 0.2, j / radial, t, 0.2 * shade, 0.05 * shade, 0.075 * shade);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < radial; j++) {
      const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1;
      B.t(a, c, b);
      B.t(b, c, d);
    }
  }
}

// ----------------------------------------------------------------------------------
// Species
// ----------------------------------------------------------------------------------
const pick = (rng, list) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
const range = (rng, a, b) => a + rng() * (b - a);
/** Tint for the photo cards / bark: brightness and a touch of hue, never a repaint. */
function shadeTint(rng, base = 1, vary = 0.28, hue = 0.07) {
  const l = base * (1 - vary / 2 + rng() * vary), h = (rng() - 0.5) * 2 * hue;
  return [l * (1 + h), l, l * (1 - h * 1.4)];
}
const BARK_TINT = (rng, base) => {
  const k = 0.88 + rng() * 0.24;
  return [base[0] * k, base[1] * k, base[2] * k];
};
const aoColor = (tint, groundDark = 0.45, h0 = 0, h1 = 3) => (i, t, y) => {
  const m = groundDark + (1 - groundDark) * clamp01((y - h0) / (h1 - h0));
  return [tint[0] * m, tint[1] * m, tint[2] * m];
};
const horiz = (a) => V(Math.cos(a), 0, Math.sin(a));

/** Trunk rings close together at the foot (buttresses, root flare), gentle sweep, eased taper. */
function trunkPath(rng, H, R0, R1, o = {}) {
  const n = o.n ?? 16, pts = [], la = rng() * TAU, lm = (o.lean ?? 0.05) * H, wa = rng() * TAU, wm = (o.sweep ?? 0.015) * H;
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = -0.45 + (H + 0.45) * Math.pow(t, 1.6), f = clamp01(y / H);
    const s = Math.sin(f * Math.PI) * wm;
    pts.push({ x: Math.cos(la) * lm * f * f + Math.cos(wa) * s, y, z: Math.sin(la) * lm * f * f + Math.sin(wa) * s, r: R1 + (R0 - R1) * Math.pow(1 - f, o.taper ?? 0.85) });
  }
  return pts;
}
/** Point on a rising path at height y. */
function atHeight(pts, y) {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1].y < y) i++;
  const a = pts[i], b = pts[i + 1];
  return pointOn(pts, (i + clamp01((y - a.y) / (b.y - a.y || 1))) / (pts.length - 1));
}
/** Living trunk surface: root flare lobes / buttress fins + shallow flutes. fins: [{a, s}] */
function flare(rng, o = {}) {
  const fins = o.fins || [], lobes = 3 + Math.floor(rng() * 3), ph = rng() * TAU, p2 = rng() * TAU, fl = o.flute ?? 0.03, k0 = o.flare ?? 0.35, h0 = o.h ?? 0.5, sharp = o.sharp ?? 18, finH = o.finH ?? 1.5;
  return (i, ang, r, p) => {
    const y = Math.max(0, p.y);
    let f = 1 + Math.exp(-y / h0) * k0 * (0.6 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(ang * lobes + ph), 2));
    f += fl * Math.sin(ang * 7 + p.y * 0.55 + ph) + fl * 0.6 * Math.sin(ang * 12 - p.y * 0.9 + p2);
    for (const fn of fins) f += fn.s * Math.pow(Math.max(0, Math.cos(((ang - fn.a + 9 * Math.PI) % TAU) - Math.PI)), sharp) * Math.pow(Math.max(0, 1 - y / (finH * fn.h)), 1.6);
    return r * f;
  };
}
function buttresses(rng, n, s) {
  const f = [];
  for (let i = 0; i < n; i++) f.push({ a: ((i + (rng() - 0.5) * 0.5) / n) * TAU, s: s * (0.7 + rng() * 0.6), h: 0.7 + rng() * 0.6 });
  return f;
}

/** Leaf cards along the outer part of a branch and at its tip. cards = names. */
function foliate(rng, skel, pts, cards, n, o = {}) {
  let az = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const tip = i === n - 1 && o.tip !== false;
    const q = pointOn(pts, tip ? 0.97 : (o.t0 ?? 0.35) + (0.95 - (o.t0 ?? 0.35)) * ((i + rng() * 0.8) / n));
    az += GOLDEN + (rng() - 0.5) * 0.7;
    const e1 = V(0, 0, 0).crossVectors(q.dir, Math.abs(q.dir.y) < 0.9 ? UP : V(1, 0, 0)).normalize(), e2 = V(0, 0, 0).crossVectors(e1, q.dir);
    const sd = e1.multiplyScalar(Math.cos(az)).addScaledVector(e2, Math.sin(az));
    sd.y *= o.flat ?? 0.6;
    const a = tip ? 0.12 : (o.ang ?? 0.9) * (0.75 + rng() * 0.5);
    const d = q.dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(sd, Math.sin(a));
    d.y += o.up ?? 0.12;
    d.normalize();
    const nh = V(0, 1, 0).addScaledVector(randPerp(rng, d), (o.roll ?? 0.9) * (0.4 + rng()));
    skel.leaves.push({ p: V(q.x, q.y, q.z), d, n: nh, card: pick(rng, cards), s: (o.s ?? 1) * (0.82 + rng() * 0.36), tint: shadeTint(rng, o.lum ?? 1, 0.3), fold: o.fold ?? 0.14, droop: o.droop ?? 0.45, ny: o.ny ?? 1, bend: o.bend ?? 0.6 });
  }
}

/**
 * Recursive branching. S.levels[lv] = {n:[a,b], t0, t1, ang, up, flat, len (of parent), rk, rMax, segs, gravity,
 * tropism, wobble, leaves:{n, t0,...} } ; S.cards; S.leaf (foliate options); S.color.
 */
function ramify(rng, skel, parent, L, lv, S) {
  const D = S.levels[lv];
  if (!D) return;
  const n = Math.round(range(rng, D.n[0], D.n[1]));
  let az = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const t = D.t0 + (D.t1 - D.t0) * ((i + rng() * 0.8) / n), q = pointOn(parent, t);
    az += GOLDEN + (rng() - 0.5) * 0.6;
    const e1 = V(0, 0, 0).crossVectors(q.dir, Math.abs(q.dir.y) < 0.9 ? UP : V(1, 0, 0)).normalize(), e2 = V(0, 0, 0).crossVectors(e1, q.dir);
    const sd = e1.multiplyScalar(Math.cos(az)).addScaledVector(e2, Math.sin(az));
    sd.y *= D.flat ?? 0.7;
    const a = D.ang * (0.8 + rng() * 0.4);
    const d = q.dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(sd.normalize(), Math.sin(a));
    d.y += D.up ?? 0.2;
    d.normalize();
    const len = L * D.len * (0.75 + rng() * 0.5) * (1.15 - 0.5 * t);
    const r0 = Math.min(q.r * (D.rk ?? 0.62), D.rMax ?? 1);
    const br = growPath(rng, q, d, len, r0, Math.max(0.007, r0 * 0.22), D.segs ?? 4, { gravity: D.gravity ?? 0.2, tropism: D.tropism ?? 0.15, wobble: D.wobble ?? 0.28, taperPow: 0.85, outward: D.outward ? V(d.x, 0, d.z).multiplyScalar(D.outward) : null });
    skel.branches.push({ pts: br, level: lv + 2, mat: S.mat, color: S.color });
    if (D.leaves) foliate(rng, skel, br, S.cards, Math.round(D.leaves.n * (0.8 + rng() * 0.4)), { ...S.leaf, ...D.leaves });
    ramify(rng, skel, br, len, lv + 1, S);
  }
}

/** Creeper cards wrapped round a trunk from y0 to y1; rAt(y) = trunk radius there. */
function climber(rng, skel, pts, y0, y1, dens, cards = ['matA', 'matB'], rk = 1.05) {
  let az = rng() * TAU;
  for (let y = y0; y < y1; y += dens * (0.6 + rng() * 0.8)) {
    const q = atHeight(pts, y), k = 1 - (y - y0) / (y1 - y0);
    az += 1.1 + rng() * 1.6;
    const o = horiz(az), r = q.r * rk * (1 + 0.35 * Math.exp(-y / 0.5));
    skel.leaves.push({ p: V(q.x + o.x * (r + 0.05), y, q.z + o.z * (r + 0.05)), d: V((rng() - 0.5) * 0.7, 1, (rng() - 0.5) * 0.7), n: o, card: pick(rng, cards), s: (0.5 + 0.4 * k) * (0.8 + rng() * 0.4), center: true, wrapR: r + 0.12, tint: shadeTint(rng, 0.9, 0.3), bend: 0, free: true, ny: 1, lod1: 'keep' });
  }
}
/** Woody liana hanging from q to the ground beside (gx, gz) with a lazy S-bend. */
function liana(rng, skel, q, gx, gz, r) {
  const n = 12, pts = [], a = rng() * TAU, m = 0.25 + rng() * 0.5;
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = Math.sin(t * Math.PI) * m + Math.sin(t * 7 + a) * 0.08;
    pts.push({ x: q.x + (gx - q.x) * t * t + Math.cos(a) * s, y: q.y * (1 - t) - 0.15 * t, z: q.z + (gz - q.z) * t * t + Math.sin(a) * s, r: r * (1 + 0.25 * Math.sin(i * 2.1)) });
  }
  skel.branches.push({ pts, level: 2, radial: 5, noCollar: true, color: aoColor([0.52, 0.46, 0.38], 0.55, 0, 3) });
}
/** Hanging creeper curtain under a limb; never lower than `floor` above the ground. */
function hangFrom(rng, skel, q, card, s = 1, floor = 5.2) {
  const h = CARDS[card][5], room = q.y - q.r - floor;
  if (room < h * 0.35) return;
  // the curtain hangs along its limb (random on upright stems)
  const k = Math.min(s * (0.8 + rng() * 0.4), room / h), a0 = rng() * TAU, a = q.dir && Math.hypot(q.dir.x, q.dir.z) > 0.35 ? Math.atan2(q.dir.z, q.dir.x) + Math.PI / 2 + (a0 / TAU - 0.5) * 0.4 : a0;
  skel.leaves.push({ p: V(q.x, q.y - q.r * 0.6, q.z), d: V(0, 1, 0), n: horiz(a), card, s: k, tint: shadeTint(rng, 0.95, 0.25), fold: 0.12, bend: 0.25, ny: 1, near: true, free: true });
}
/** Bird's-nest / basket ferns sitting on a limb. */
function epiphyte(rng, skel, q, s = 1) {
  const n = 7 + Math.floor(rng() * 4), a0 = rng() * TAU;
  for (let i = 0; i < n; i++) frond(rng, skel, V(q.x, q.y + q.r * 0.8, q.z), a0 + (i / n) * TAU + rng() * 0.4, pick(rng, ['fernA', 'fernB']), 0.55 * s * (0.8 + rng() * 0.4), 0.9 - rng() * 0.6, 0.5, { segs: 3 });
}
/** Arching frond / blade from p toward azimuth az. elev = start angle, sag = curvature. */
function frond(rng, skel, p0, az, card, s, elev, sag, o = {}) {
  const K = CARDS[card], len = K[5] * (1 - (o.lobes ? 0 : Math.max(0, K[7]))) * s, n = o.segs ?? 5, out = horiz(az);
  const d = out.clone().multiplyScalar(Math.cos(elev)).add(V(0, Math.sin(elev), 0)), side = V(-out.z, 0, out.x), p = p0.clone(), spine = [], sides = [], tw = (rng() - 0.5) * (o.twist ?? 0.5);
  for (let i = 0; i <= n; i++) {
    spine.push(p.clone());
    sides.push(side.clone().applyAxisAngle(d, tw * (i / n)));
    if (o.kink && i === o.kink) d.y -= 1.3;
    d.y -= (sag / n) * (0.6 + (0.8 * i) / n);
    d.normalize();
    p.addScaledVector(d, len / n);
  }
  const lf = { spine, sides, card, s, tint: shadeTint(rng, o.lum ?? 1, o.vary ?? 0.28), fold: o.fold ?? 0.2, shadeFn: o.shadeFn ?? ((t) => 0.6 + 0.4 * Math.min(1, t * 2.2)), lobes: o.lobes, lod1: o.lod1 };
  skel.leaves.push(lf);
  return lf;
}

/** Giant rain tree (จามจุรี, Samanea saman): short massive trunk, spreading limbs, umbrella crown. */
function rainTree(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 4, lod1MinR: 0.05 };
  const sc = opts.scale ?? 1;
  const H0 = range(rng, 3.2, 4.8) * sc, R0 = range(rng, 0.5, 0.74) * sc;
  const tint = BARK_TINT(rng, [0.7, 0.64, 0.57]);
  const trunk = trunkPath(rng, H0, R0, R0 * 0.82, { n: 10, lean: 0.1, sweep: 0.04 });
  skel.branches.push({ pts: trunk, level: 0, radial: 20, color: aoColor(tint, 0.42, 0, 2.6), rFn: flare(rng, { fins: buttresses(rng, 4, 0.5), finH: 0.9, sharp: 8, flare: 0.45, h: 0.45, flute: 0.045 }) });
  const top = trunk[trunk.length - 1], R = range(rng, 8.5, 11) * sc, nL = 5 + Math.floor(rng() * 2), a0 = rng() * TAU;
  const S = {
    cards: ['rainA', 'rainB'], color: aoColor(tint, 0.85, 0, 8), leaf: { s: 1.05 * sc ** 0.3, up: 0.16, flat: 0.45, roll: 0.75, droop: 0.55, bend: 0.62 },
    levels: [
      { n: [5, 7], t0: 0.24, t1: 0.97, ang: 0.8, up: 0.28, flat: 0.5, len: 0.42, rk: 0.6, rMax: 0.17, segs: 5, gravity: 0.3, outward: 0.3, wobble: 0.26, leaves: { n: 4, t0: 0.5 } },
      { n: [3, 4], t0: 0.3, t1: 0.96, ang: 0.8, up: 0.2, len: 0.46, rk: 0.6, rMax: 0.04, segs: 3, wobble: 0.35, leaves: { n: 4, t0: 0.25 } },
    ],
  };
  for (let l = 0; l < nL; l++) {
    const az = a0 + (l / nL) * TAU + (rng() - 0.5) * 0.5, out = horiz(az), el = l === 0 ? 1.15 : range(rng, 0.6, 0.95);
    const d = out.clone().multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0));
    const limb = growPath(rng, { x: top.x, y: top.y - R0 * 0.55 * rng(), z: top.z }, d, R * range(rng, 0.85, 1.15), R0 * range(rng, 0.42, 0.56), 0.05 * sc, 10, { gravity: 0.34, tropism: 0.02, outward: out.clone().multiplyScalar(0.5), wobble: 0.24, taperPow: 0.8 });
    skel.branches.push({ pts: limb, level: 1, color: S.color, rFn: null });
    ramify(rng, skel, limb, R, 0, S);
    foliate(rng, skel, limb, S.cards, 4, { ...S.leaf, t0: 0.78 });
    if (rng() < 0.75) epiphyte(rng, skel, pointOn(limb, range(rng, 0.12, 0.4)), 1);
    if (rng() < 0.6) hangFrom(rng, skel, pointOn(limb, range(rng, 0.3, 0.6)), pick(rng, ['hangA', 'hangB']), 1);
  }
  if (rng() < 0.6) climber(rng, skel, trunk, 0.15, H0 * 0.9, 0.3);
  return { skel, height: H0 + R * 0.8, radius: R, crownY: H0 + R * 0.4, trunkR: R0 * 1.4, kind: 'big' };
}

/** Tall dipterocarp (ยางนา): pale column on buttress roots, high cauliflower crown; variant 2 carries a strangler fig. */
function dipterocarp(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 3, lod1MinR: 0.05 };
  const sc = opts.scale ?? 1;
  const H = range(rng, 21, 29) * sc, R0 = range(rng, 0.4, 0.58) * sc;
  const tint = BARK_TINT(rng, [0.92, 0.88, 0.8]);
  const trunk = trunkPath(rng, H, R0, R0 * 0.3, { n: 20, lean: 0.035, sweep: 0.012, taper: 0.8 });
  skel.branches.push({ pts: trunk, level: 0, radial: 30, color: aoColor(tint, 0.38, 0, 4), rFn: flare(rng, { fins: buttresses(rng, 4 + Math.floor(rng() * 2), 1.9), finH: 2.7, sharp: 22, flare: 0.25, h: 0.4, flute: 0.022 }) });
  const S = {
    cards: ['diptA', 'diptB'], color: aoColor(tint, 0.85, 0, 8), leaf: { s: 1.08, up: 0.3, flat: 0.8, roll: 1.0, droop: 0.4, bend: 0.66 },
    levels: [
      { n: [4, 6], t0: 0.35, t1: 0.98, ang: 0.75, up: 0.3, len: 0.5, rk: 0.6, rMax: 0.08, segs: 4, wobble: 0.3, leaves: { n: 5, t0: 0.3 } },
    ],
  };
  const nB = 9 + Math.floor(rng() * 4), W = range(rng, 5.6, 7.4) * sc;
  let az = rng() * TAU;
  for (let b = 0; b < nB; b++) {
    const t = b / (nB - 1), q = atHeight(trunk, H * (0.62 + 0.37 * t));
    az += GOLDEN + (rng() - 0.5) * 0.5;
    const el = 0.45 + t * 0.75, d = horiz(az).multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0));
    const len = W * (1 - 0.35 * t) * range(rng, 0.8, 1.15);
    const br = growPath(rng, q, d, len, q.r * 0.5, 0.035, 7, { tropism: 0.18, gravity: 0.2, wobble: 0.3, taperPow: 0.8 });
    skel.branches.push({ pts: br, level: 1, color: S.color });
    ramify(rng, skel, br, len, 0, S);
    foliate(rng, skel, br, S.cards, 4, { ...S.leaf, t0: 0.6 });
  }
  if (opts.look === 2) strangler(rng, skel, trunk, H * 0.42, 9);
  else climber(rng, skel, trunk, 0.2, range(rng, 4, 9), 0.34);
  for (let i = 0; i < 2; i++) {
    const q = atHeight(trunk, H * range(rng, 0.6, 0.7)), a = rng() * TAU;
    liana(rng, skel, { x: q.x + Math.cos(a) * 1.2, y: q.y, z: q.z + Math.sin(a) * 1.2 }, Math.cos(a) * (R0 * 2 + 0.8), Math.sin(a) * (R0 * 2 + 0.8), range(rng, 0.018, 0.036));
  }
  return { skel, height: H + W * 0.5, radius: W, crownY: H * 0.84, trunkR: R0 * 1.4, kind: 'big' };
}

/** Strangler fig on a host trunk: a net of fusing roots down to the ground and its own leafy head. */
function strangler(rng, skel, trunk, yTop, n) {
  const tint = [0.86, 0.82, 0.74], paths = [];
  for (let i = 0; i < n; i++) {
    let a = (i / n) * TAU + rng() * 0.4;
    const pts = [], m = 16, w = (rng() - 0.5) * 0.16;
    for (let k = 0; k <= m; k++) {
      const t = k / m, y = yTop * (1 - t) - 0.2 * t, q = atHeight(trunk, Math.max(0, y));
      a += w + (rng() - 0.5) * 0.24;
      const r = q.r * (1.05 + 0.5 * Math.exp(-Math.max(0, y) / 0.8)) + 0.02;
      pts.push({ x: q.x + Math.cos(a) * r, y, z: q.z + Math.sin(a) * r, r: 0.035 + 0.075 * t * (0.6 + rng() * 0.5) });
    }
    paths.push(pts);
    skel.branches.push({ pts, level: 1, mat: 'banyanBark', radial: 6, noCollar: true, color: aoColor(tint, 0.5, 0, 3) });
  }
  for (let i = 0; i < n * 2; i++) { // cross roots fusing neighbours
    const A = paths[i % n], B2 = paths[(i + 1) % n], k = 2 + Math.floor(rng() * 11), p = A[k], q = B2[k + 1], c = atHeight(trunk, p.y);
    const mx = (p.x + q.x) / 2 - c.x, mz = (p.z + q.z) / 2 - c.z, l = Math.hypot(mx, mz) || 1, r = (Math.hypot(p.x - c.x, p.z - c.z) + 0.01) / l;
    skel.branches.push({ pts: [{ ...p, r: 0.03 }, { x: c.x + mx * r, y: (p.y + q.y) / 2, z: c.z + mz * r, r: 0.026 }, { ...q, r: 0.034 }], level: 2, mat: 'banyanBark', radial: 5, noCollar: true, color: aoColor(tint, 0.5, 0, 3) });
  }
  const S = { cards: ['figA', 'figB'], mat: 'banyanBark', color: aoColor(tint, 0.9, 0, 8), leaf: { s: 1, roll: 1, up: 0.25 }, levels: [] };
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng(), q = atHeight(trunk, yTop - rng() * 1.2);
    const br = growPath(rng, { x: q.x + Math.cos(a) * q.r, y: q.y, z: q.z + Math.sin(a) * q.r }, horiz(a).add(V(0, 0.8, 0)), range(rng, 2, 3.4), 0.07, 0.02, 5, { wobble: 0.35, tropism: 0.2, gravity: 0.2 });
    skel.branches.push({ pts: br, level: 2, mat: 'banyanBark', color: S.color });
    foliate(rng, skel, br, S.cards, 7, { ...S.leaf, t0: 0.2 });
    if (rng() < 0.6) hangFrom(rng, skel, pointOn(br, 0.5), 'roots', 0.8);
  }
}

/** Banyan (ไทร): fused root trunk, long level limbs, curtains of aerial roots, pillar roots. */
function banyan(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 4, lod1MinR: 0.045 };
  const sc = opts.scale ?? 1;
  const Ht = range(rng, 4.6, 6.4) * sc, tint = BARK_TINT(rng, [0.84, 0.8, 0.72]);
  const core = trunkPath(rng, Ht, 0.52 * sc, 0.5 * sc, { n: 10, lean: 0.03 });
  skel.branches.push({ pts: core, level: 0, mat: 'banyanBark', radial: 18, color: aoColor(tint, 0.35, 0, 3), rFn: flare(rng, { flute: 0.1, flare: 0.8, h: 0.6 }) });
  const nT = 11 + Math.floor(rng() * 4), dirn = rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < nT; i++) {
    let a = (i / nT) * TAU + (rng() - 0.5) * 0.4;
    const pts = [], m = 13, foot = range(rng, 0.5, 1.5) * sc, r = range(rng, 0.09, 0.21) * sc, tw = dirn * range(rng, 0.02, 0.12);
    for (let k = 0; k <= m; k++) {
      const t = k / m, y = -0.25 + t * (Ht + 0.3);
      a += tw + (rng() - 0.5) * 0.16;
      const rr = 0.5 * sc + foot * Math.exp(-Math.max(0, y) / 0.42);
      pts.push({ x: core[0].x + Math.cos(a) * rr, y, z: core[0].z + Math.sin(a) * rr, r: r * (1.1 - 0.45 * t) * (0.9 + 0.2 * Math.sin(k * 1.7 + i)) });
    }
    skel.branches.push({ pts, level: 0, mat: 'banyanBark', radial: 7, noCollar: true, color: aoColor(tint, 0.42, 0, 2.6) });
  }
  const R = range(rng, 8.5, 11) * sc, nL = 6 + Math.floor(rng() * 2), a0 = rng() * TAU;
  const S = {
    cards: ['figA', 'figB'], mat: 'banyanBark', color: aoColor(tint, 0.8, 0, 8), leaf: { s: 1.05, up: 0.2, flat: 0.6, roll: 0.9, droop: 0.5, bend: 0.62 },
    levels: [
      { n: [5, 7], t0: 0.22, t1: 0.96, ang: 0.85, up: 0.4, flat: 0.6, len: 0.4, rk: 0.55, rMax: 0.13, segs: 5, gravity: 0.2, wobble: 0.26, leaves: { n: 5, t0: 0.35 } },
      { n: [2, 3], t0: 0.3, t1: 0.9, ang: 0.8, up: 0.25, len: 0.5, rk: 0.6, rMax: 0.04, segs: 3, wobble: 0.35, leaves: { n: 4, t0: 0.25 } },
    ],
  };
  for (let l = 0; l < nL; l++) {
    const az = a0 + (l / nL) * TAU + (rng() - 0.5) * 0.5, out = horiz(az), el = range(rng, 0.35, 0.85);
    const limb = growPath(rng, { x: out.x * 0.25, y: Ht * range(rng, 0.82, 1), z: out.z * 0.25 }, out.clone().multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), R * range(rng, 0.8, 1.1), range(rng, 0.24, 0.34) * sc, 0.05, 10, { gravity: 0.26, tropism: 0.05, outward: out.clone().multiplyScalar(0.5), wobble: 0.22, taperPow: 0.8 });
    skel.branches.push({ pts: limb, level: 1, mat: 'banyanBark', color: S.color });
    ramify(rng, skel, limb, R, 0, S);
    foliate(rng, skel, limb, S.cards, 4, { ...S.leaf, t0: 0.75 });
    for (let k = 0; k < 4; k++) hangFrom(rng, skel, pointOn(limb, 0.14 + k * 0.18 + rng() * 0.1), 'roots', 1.05, k === 0 ? 1.4 : 4.9);
    if (rng() < 0.55) { // pillar root: a second trunk under the limb
      const q = pointOn(limb, range(rng, 0.26, 0.42)), pts = [], m = 9;
      for (let k = 0; k <= m; k++) {
        const t = k / m;
        pts.push({ x: q.x + Math.sin(t * 4 + l) * 0.07, y: q.y * (1 - t) - 0.25 * t, z: q.z + Math.cos(t * 5 + l) * 0.07, r: (0.05 + 0.05 * t + 0.1 * Math.pow(t, 6)) * sc });
      }
      skel.branches.push({ pts, level: 1, mat: 'banyanBark', radial: 7, noCollar: true, color: aoColor(tint, 0.5, 0, 2.6) });
    }
    if (rng() < 0.6) epiphyte(rng, skel, pointOn(limb, range(rng, 0.12, 0.4)), 1.1);
  }
  return { skel, height: Ht + R * 0.8, radius: R, crownY: Ht + R * 0.4, trunkR: 1.2 * sc, kind: 'big' };
}

/** Teak (สัก): straight fluted trunk, open tiers of steep branches with big leaves. */
function teak(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 3, lod1MinR: 0.05 };
  const sc = opts.scale ?? 1, H = range(rng, 12, 17) * sc, R0 = range(rng, 0.19, 0.27) * sc, tint = BARK_TINT(rng, [0.8, 0.74, 0.64]);
  const trunk = trunkPath(rng, H, R0, R0 * 0.2, { n: 15, lean: 0.03, sweep: 0.02 });
  skel.branches.push({ pts: trunk, level: 0, radial: 16, color: aoColor(tint, 0.45, 0, 3), rFn: flare(rng, { fins: buttresses(rng, 5, 0.6), finH: 1.1, sharp: 8, flute: 0.05, flare: 0.3 }) });
  const S = { cards: ['teakA', 'teakB'], color: aoColor(tint, 0.85, 0, 8), leaf: { s: 0.95, up: 0.1, flat: 0.7, roll: 0.8, droop: 0.7, bend: 0.55 }, levels: [{ n: [2, 3], t0: 0.3, t1: 0.85, ang: 0.8, up: 0.35, len: 0.45, rMax: 0.035, segs: 3, leaves: { n: 3, t0: 0.4 } }] };
  let az = rng() * TAU;
  const n = 13 + Math.floor(rng() * 4);
  for (let b = 0; b < n; b++) {
    const t = b / (n - 1), q = atHeight(trunk, H * (0.42 + 0.57 * t)), len = (3.6 * (1 - 0.6 * t) + 0.5) * sc * range(rng, 0.8, 1.15);
    az += GOLDEN + (rng() - 0.5) * 0.4;
    const el = 0.35 + 0.7 * t, br = growPath(rng, q, horiz(az).multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), len, Math.min(0.09, q.r * 0.5), 0.018, 5, { tropism: 0.25, gravity: 0.15, wobble: 0.3 });
    skel.branches.push({ pts: br, level: 1, color: S.color });
    if (rng() < 0.9) ramify(rng, skel, br, len, 0, S);
    foliate(rng, skel, br, S.cards, 4, { ...S.leaf, t0: 0.45 });
  }
  climber(rng, skel, trunk, 0.15, range(rng, 2, 6), 0.4);
  return { skel, height: H + 1, radius: 3.8 * sc, crownY: H * 0.72, trunkR: R0 * 1.3, kind: 'big' };
}

/** Kapok (งิ้ว / นุ่น): columnar trunk, level whorls of branches, palmate leaves. */
function kapok(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 3, lod1MinR: 0.05 };
  const sc = opts.scale ?? 1, H = range(rng, 17, 23) * sc, R0 = range(rng, 0.3, 0.42) * sc, tint = BARK_TINT(rng, [0.84, 0.84, 0.76]);
  const trunk = trunkPath(rng, H, R0, R0 * 0.2, { n: 18, lean: 0.02, sweep: 0.01 });
  skel.branches.push({ pts: trunk, level: 0, radial: 26, color: aoColor(tint, 0.4, 0, 3.5), rFn: flare(rng, { fins: buttresses(rng, 5, 1.7), finH: 2.0, sharp: 20, flare: 0.2, flute: 0.02 }) });
  const S = { cards: ['kapok'], color: aoColor(tint, 0.9, 0, 8), leaf: { s: 1, up: 0.25, flat: 0.5, roll: 0.7, droop: 0.4, bend: 0.58 }, levels: [{ n: [3, 5], t0: 0.3, t1: 0.95, ang: 0.85, up: 0.25, flat: 0.4, len: 0.36, rMax: 0.045, segs: 3, leaves: { n: 5, t0: 0.25 } }] };
  const tiers = 6;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = H * (0.42 + 0.56 * t), a0 = rng() * TAU, m = k === tiers - 1 ? 3 : 4;
    for (let i = 0; i < m; i++) {
      const q = atHeight(trunk, y + rng() * 0.5), el = 0.12 + 0.6 * t * t + rng() * 0.12, len = (5.4 * (1 - 0.62 * t) + 0.6) * sc * range(rng, 0.8, 1.1);
      const br = growPath(rng, q, horiz(a0 + (i / m) * TAU + rng() * 0.4).multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), len, Math.min(0.12, q.r * 0.45), 0.022, 6, { tropism: 0.22, gravity: 0.1, wobble: 0.2 });
      skel.branches.push({ pts: br, level: 1, color: S.color });
      ramify(rng, skel, br, len, 0, S);
      foliate(rng, skel, br, S.cards, 4, { ...S.leaf, t0: 0.55 });
    }
  }
  climber(rng, skel, trunk, 0.2, range(rng, 3, 6), 0.4);
  return { skel, height: H + 1.5, radius: 6 * sc, crownY: H * 0.72, trunkR: R0 * 1.4, kind: 'big' };
}

/** Understory trees. look 0 fig sapling, 1 multi-stem small tree, 2 leaning light-seeker, 3 young teak. */
function understory(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 3, lod1MinR: 0.025 };
  const look = opts.look ?? Math.floor(rng() * 4), sc = opts.scale ?? 1;
  const cards = [['figA', 'figB'], ['smallA', 'smallB'], ['diptA', 'lush'], ['teakA', 'teakB']][look];
  const tint = BARK_TINT(rng, [0.72, 0.66, 0.57]), color = aoColor(tint, 0.6, 0, 2);
  const stems = look === 1 ? 3 : 1, H = [6.5, 4, 7, 5][look] * range(rng, 0.8, 1.2) * sc;
  const a0 = rng() * TAU;
  for (let i = 0; i < stems; i++) {
    const a = a0 + (i / stems) * TAU, h = H * range(rng, 0.8, 1.1), r = [0.075, 0.05, 0.085, 0.06][look] * sc * range(rng, 0.85, 1.2);
    const lean = look === 2 ? 0.55 : stems > 1 ? 0.35 : 0.1;
    const stem = growPath(rng, { x: Math.cos(a) * 0.1 * (stems - 1), y: -0.2, z: Math.sin(a) * 0.1 * (stems - 1) }, V(Math.cos(a) * lean, 1, Math.sin(a) * lean), h, r, r * 0.25, 9, { wobble: 0.16, tropism: 0.25 });
    skel.branches.push({ pts: stem, level: 0, color, radial: 8 });
    const S = { cards, color, leaf: { s: [0.72, 0.78, 0.66, 0.68][look], up: 0.2, roll: 0.9, droop: look === 3 ? 0.8 : 0.5, bend: 0.5, ny: 2 }, levels: [{ n: look === 1 ? [4, 6] : [7, 10], t0: 0.32, t1: 0.97, ang: 1.0, up: 0.2, len: look === 1 ? 0.34 : 0.27, rMax: 0.03, segs: 4, leaves: { n: 4, t0: 0.35 } }] };
    ramify(rng, skel, stem, h, 0, S);
    foliate(rng, skel, stem, cards, 3, { ...S.leaf, t0: 0.85 });
  }
  return { skel, height: H + 1, radius: 2.4 * sc, crownY: H * 0.7, trunkR: 0.12 * sc, kind: 'mid' };
}

/** Dead tree: weathered bole, broken crown, bare twig sprays, a few creepers. look 1 = snapped snag. */
function deadTree(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 3, lod1MinR: 0.03, noShade: true };
  const sc = opts.scale ?? 1, snag = opts.look === 1, H = range(rng, 9, 14) * sc * (snag ? 0.7 : 1), R0 = range(rng, 0.24, 0.36) * sc;
  const tint = [0.5, 0.46, 0.41], color = aoColor(tint, 0.5, 0, 3);
  const trunk = trunkPath(rng, H, R0, R0 * (snag ? 0.62 : 0.3), { n: 15, lean: 0.09, sweep: 0.05 });
  skel.branches.push({ pts: trunk, level: 0, radial: 16, color, rFn: flare(rng, { fins: buttresses(rng, 4, 0.7), finH: 0.9, sharp: 8, flute: 0.09, flare: 0.5 }) });
  const top = trunk[trunk.length - 1];
  for (let i = 0; i < (snag ? 9 : 4); i++) { // splintered break
    const a = (i / (snag ? 9 : 4)) * TAU + rng() * 0.4, r = top.r * (0.55 + rng() * 0.3), h = range(rng, 0.25, 1.0) * (snag ? 1 : 0.5);
    skel.branches.push({ pts: [{ x: top.x + Math.cos(a) * r, y: top.y - 0.3, z: top.z + Math.sin(a) * r, r: top.r * 0.42 }, { x: top.x + Math.cos(a) * r * 0.95, y: top.y + h * 0.5, z: top.z + Math.sin(a) * r * 0.95, r: top.r * 0.24 }, { x: top.x + Math.cos(a) * r * 1.05, y: top.y + h, z: top.z + Math.sin(a) * r * 1.05, r: 0.006 }], level: 1, radial: 4, noCollar: true, color: () => [0.66, 0.56, 0.44] });
  }
  const S = { cards: ['twigsA', 'twigsB'], color: aoColor(tint, 1, 0, 3), leaf: { s: 0.95, roll: 1.4, up: 0.1, droop: 0.2, fold: 0.1, bend: 0.1 }, levels: [{ n: [3, 5], t0: 0.25, t1: 0.95, ang: 0.8, up: 0.2, len: 0.45, rMax: 0.06, segs: 5, wobble: 0.5, leaves: { n: 3, t0: 0.4 } }] };
  let az = rng() * TAU;
  const n = snag ? 4 : 8;
  for (let b = 0; b < n; b++) {
    const t = b / (n - 1), q = atHeight(trunk, H * (0.4 + 0.58 * t)), len = range(rng, 2.2, 4.8) * sc * (1 - 0.4 * t);
    az += GOLDEN + (rng() - 0.5) * 0.7;
    const el = range(rng, 0.2, 0.9), br = growPath(rng, q, horiz(az).multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), len, q.r * 0.5, 0.02, 7, { wobble: 0.5, tropism: 0.2, gravity: 0.1 });
    skel.branches.push({ pts: br, level: 1, color: S.color });
    ramify(rng, skel, br, len, 0, S);
    if (rng() < 0.45) hangFrom(rng, skel, pointOn(br, 0.4), 'hangB', 0.9);
  }
  if (rng() < 0.8) climber(rng, skel, trunk, 0.1, H * 0.35, 0.35);
  return { skel, height: H + 1, radius: 4 * sc, crownY: H * 0.7, trunkR: R0 * 1.5, kind: 'big' };
}

/** Palms. look 0 coconut (มะพร้าว), 1 areca clump (หมาก), 2 sugar palm (ตาลโตนด). */
function palm(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 9, noShade: true };
  const look = opts.look ?? 0, sc = opts.scale ?? 1;
  if (look === 2) {
    const H = range(rng, 9, 14) * sc, R = range(rng, 0.2, 0.26) * sc, tr = trunkPath(rng, H, R, R * 0.85, { n: 22, lean: 0.02, sweep: 0.01 });
    skel.branches.push({ pts: tr, level: 0, radial: 14, vMeters: 0.7, uMeters: 0.9, color: aoColor([0.5, 0.47, 0.43], 0.55, 0, 2), rFn: (i, a, r, p) => r * (1 + 0.5 * Math.exp(-Math.max(0, p.y) / 0.5) + 0.03 * Math.sin(p.y * 21) + 0.02 * Math.sin(a * 5 + p.y)) });
    const top = tr[tr.length - 1], n = 30;
    for (let i = 0; i < n; i++) {
      const t = i / n, az = i * GOLDEN, dead = i < 6, el = dead ? -1.15 + rng() * 0.2 : -0.45 + 1.75 * Math.pow((i - 6) / (n - 6), 1.1);
      const d = horiz(az).multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), L = (dead ? 0.6 : range(rng, 0.9, 1.25)) * sc, b = V(top.x, top.y - 0.5 + 0.7 * t, top.z);
      const pet = growPath(rng, { x: b.x, y: b.y, z: b.z }, d, L, 0.032, 0.018, 3, { gravity: 0.5, wobble: 0.04 }), e = pet[3], pd = pointOn(pet, 1).dir;
      skel.branches.push({ pts: pet, level: 2, mat: 'stem', radial: 4, noCollar: true, color: () => (dead ? [0.42, 0.33, 0.22] : [0.42, 0.44, 0.26]) });
      const up = V(0, 1, 0).addScaledVector(horiz(az), -0.35);
      skel.leaves.push({ p: V(e.x, e.y, e.z), d: pd.clone().add(V(0, dead ? -0.3 : -0.12, 0)), n: dead ? horiz(az) : up, card: dead ? 'fanDead' : 'fan', s: (dead ? 1.15 : range(rng, 1.15, 1.4)) * sc, tint: shadeTint(rng, dead ? 0.9 : 0.75 + 0.3 * t, 0.2), fold: dead ? 0.5 : -0.28, droop: 0.7, ny: 3, bend: 0.25, crownC: V(top.x, top.y - 0.4, top.z), lod1: 'keep' });
    }
    skel.crownC = V(top.x, top.y - 0.5, top.z);
    return { skel, height: H + 2, radius: 2.8 * sc, crownY: H, trunkR: R * 1.4, kind: 'mid' };
  }
  const areca = look === 1, stems = areca ? 4 : 1;
  let H = 0;
  for (let st = 0; st < stems; st++) {
    const h = (areca ? range(rng, 3.5, 7.5) : range(rng, 8, 13)) * sc, R0 = (areca ? 0.055 : 0.15) * sc, la = rng() * TAU, lm = areca ? 0.12 : range(rng, 0.14, 0.32), bx = areca ? Math.cos(st * 1.7) * 0.35 : 0, bz = areca ? Math.sin(st * 1.7) * 0.35 : 0;
    const pts = [], n = areca ? 9 : 20;
    for (let k = 0; k <= n; k++) {
      const t = k / n, off = lm * h * (areca ? t * t : 0.75 * Math.sin(t * 1.45) * t);
      pts.push({ x: bx + Math.cos(la) * off, y: -0.3 + t * (h + 0.3), z: bz + Math.sin(la) * off, r: R0 * (1.02 - t * 0.3) * (1 + (areca ? 0.2 : 0.85) * Math.exp(-t * h / 0.45)) });
    }
    skel.branches.push({ pts, level: 0, radial: areca ? 7 : 12, vMeters: 0.45, uMeters: 0.8, mat: areca ? 'bamboo' : 'bark', color: aoColor(areca ? [0.7, 0.8, 0.62] : [0.78, 0.72, 0.64], 0.55, 0, 2), rFn: areca ? null : (i, a, r, p) => r * (1 + 0.025 * Math.sin(p.y * 26) + 0.02 * Math.sin(a * 3 + p.y * 2)) });
    const top = pts[n];
    H = Math.max(H, h);
    const nF = areca ? 8 : 24, s0 = (areca ? 0.44 : 0.98) * sc, dead = areca ? 0 : 4;
    for (let f = 0; f < nF; f++) {
      const t = f / (nF - 1), dd = f < dead, el = dd ? -1.2 : -0.35 + 1.7 * Math.pow(t, 0.9);
      frond(rng, skel, V(top.x, top.y - 0.25 + 0.35 * t, top.z), f * GOLDEN + rng() * 0.3, dd ? 'cocoDead' : 'coco', s0 * range(rng, 0.86, 1.08) * (dd ? 0.8 : 1), el, dd ? 0.1 : 1.35 - 0.6 * t, { segs: 7, fold: dd ? 0.5 : -0.42, twist: 0.9, lum: dd ? 0.9 : 0.72 + 0.34 * t, shadeFn: (u) => 0.55 + 0.45 * Math.min(1, u * 2.5), lod1: 'keep' });
    }
    if (!areca) for (let k = 0; k < 9; k++) { // nuts under the crown
      const a = k * 2.1 + rng(), r = 0.2 + (k % 3) * 0.07, y = top.y - 0.35 - (k % 3) * 0.16, L = 0.25, ax = horiz(a).multiplyScalar(0.35).add(V(0, -1, 0)).normalize(), nut = [];
      for (let j = 0; j <= 6; j++) nut.push({ x: top.x + Math.cos(a) * r + ax.x * L * (j / 6), y: y + ax.y * L * (j / 6), z: top.z + Math.sin(a) * r + ax.z * L * (j / 6), r: 0.012 + 0.092 * Math.sin((0.06 + 0.88 * (j / 6)) * Math.PI) ** 0.7 });
      const c = rng() < 0.6 ? [0.36, 0.4, 0.2] : [0.46, 0.36, 0.2];
      skel.branches.push({ pts: nut, level: 2, mat: 'stem', radial: 8, noCollar: true, cap: true, color: () => c });
    }
  }
  skel.crownC = V(0, H, 0);
  return { skel, height: H + 2.5, radius: areca ? 2.2 : 4.6 * sc, crownY: H, trunkR: areca ? 0.4 : 0.3, kind: 'mid' };
}

/** Thorny bamboo clump (ไผ่ป่า): crowded arching culms, leaf sprays at the nodes, dead canes leaning in it. */
function bamboo(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 9 };
  const sc = opts.scale ?? 1, n = 20 + Math.floor(rng() * 9);
  for (let c = 0; c < n; c++) {
    const a = c * GOLDEN, rr = 0.95 * Math.sqrt((c + 0.5) / n) * sc, dead = rng() < 0.14, len = range(rng, 7, 11.5) * sc * (dead ? 0.6 : 1), r = range(rng, 0.03, 0.05) * sc, out = horiz(a + (rng() - 0.5) * 0.8);
    const tilt = 0.06 + (rr / sc) * 0.24 + (dead ? 0.45 * rng() : 0);
    const pts = growPath(rng, { x: Math.cos(a) * rr, y: -0.15, z: Math.sin(a) * rr }, out.clone().multiplyScalar(tilt).add(UP), len, r, r * 0.2, 12, { gravity: dead ? 0.1 : range(rng, 0.35, 0.75), outward: out.clone().multiplyScalar(0.25), wobble: 0.035 });
    const l = range(rng, 0.75, 1.05), dry = rng() < 0.25;
    skel.branches.push({ pts, level: 1, mat: 'bamboo', radial: 6, vMeters: 0.4, uMeters: 0.3, noCollar: true, color: (i, t, y) => { const g = l * (0.5 + 0.5 * clamp01(y / 1.6)); return dead ? [0.95 * g, 0.8 * g, 0.55 * g] : dry ? [0.95 * g, 0.92 * g, 0.62 * g] : [0.78 * g, 0.9 * g, 0.66 * g]; } });
    if (dead) continue;
    const m = 11 + Math.floor(rng() * 4);
    for (let k = 0; k < m; k++) {
      const q = pointOn(pts, 0.26 + 0.72 * ((k + rng() * 0.6) / m)), d = horiz(k * GOLDEN + c).add(out.clone().multiplyScalar(0.5)).add(V(0, -0.05 - 0.5 * (k / m), 0)).normalize();
      skel.leaves.push({ p: V(q.x, q.y, q.z), d, n: V(0, 1, 0).addScaledVector(randPerp(rng, d), 0.8), card: pick(rng, ['bambooA', 'bambooB']), s: range(rng, 0.8, 1.12) * sc, tint: shadeTint(rng, 1, 0.3), fold: -0.15, droop: 0.9, ny: 2, bend: 0.5 });
    }
  }
  return { skel, height: 11 * sc, radius: 5 * sc, crownY: 6.5 * sc, trunkR: 1.0 * sc, kind: 'mid' };
}

/**
 * Roadside "reach" tree: a slender trunk that forks low into 2-4 stems, long branches that spread wide
 * and arch toward the light over the road, dense masses of small leaves. Local +X is the reach side.
 */
function reachTree(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 4, lod1MinR: 0.018 };
  const sc = opts.scale ?? 1, tint = BARK_TINT(rng, [0.56, 0.52, 0.46]), R0 = range(rng, 0.17, 0.24) * sc, h = range(rng, 0.7, 1.5) * sc;
  const base = trunkPath(rng, h, R0 * 1.05, R0, { n: 7, lean: 0.06, sweep: 0.03 });
  skel.branches.push({ pts: base, level: 0, radial: 16, uMeters: 0.8, color: aoColor(tint, 0.42, 0, 2.2), rFn: flare(rng, { fins: buttresses(rng, 5, 0.8), finH: 0.55, sharp: 6, flare: 0.5, h: 0.3, flute: 0.05 }) });
  const top = base[base.length - 1], nS = 2 + Math.floor(rng() * 2.6), S = {
    cards: ['smallA', 'smallB', 'shrubA'], color: aoColor(tint, 0.75, 0, 5), leaf: { s: 0.76, up: 0.1, flat: 0.6, roll: 0.95, droop: 0.6, bend: 0.58, ny: 1 },
    levels: [
      { n: [4, 6], t0: 0.3, t1: 0.96, ang: 0.85, up: 0.3, flat: 0.55, len: 0.52, rk: 0.6, rMax: 0.09, segs: 7, gravity: 0.38, outward: 0.45, wobble: 0.34, leaves: { n: 7, t0: 0.35 } },
      { n: [3, 4], t0: 0.3, t1: 0.95, ang: 0.85, up: 0.2, len: 0.4, rMax: 0.022, segs: 3, gravity: 0.3, wobble: 0.35, leaves: { n: 5, t0: 0.25 } },
    ],
  };
  const reach = (rng() - 0.5) * 0.5;
  for (let k = 0; k < nS; k++) {
    const az = reach + (k - (nS - 1) / 2) * (0.75 + rng() * 0.35) + (rng() - 0.5) * 0.3, out = horiz(az), el = range(rng, 1.0, 1.35) - Math.abs(k - (nS - 1) / 2) * 0.12, len = range(rng, 5.2, 8.2) * sc;
    const stem = growPath(rng, { x: top.x, y: top.y - 0.08, z: top.z }, out.clone().multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), len, R0 * range(rng, 0.58, 0.74), 0.04 * sc, 13, { gravity: 0.16, tropism: 0.03, outward: out.clone().multiplyScalar(0.3), wobble: 0.3, taperPow: 0.85 });
    skel.branches.push({ pts: stem, level: 1, color: S.color, uMeters: 0.7 });
    ramify(rng, skel, stem, len, 0, S);
    foliate(rng, skel, stem, S.cards, 4, { ...S.leaf, t0: 0.75 });
    if (rng() < 0.4) hangFrom(rng, skel, pointOn(stem, range(rng, 0.6, 0.85)), 'hangB', 0.8);
  }
  if (rng() < 0.5) climber(rng, skel, base, 0.1, h, 0.22);
  let H = 0, W = 0;
  for (const l of skel.leaves) H = Math.max(H, l.p?.y ?? 0), (W = Math.max(W, Math.hypot(l.p?.x ?? 0, l.p?.z ?? 0)));
  return { skel, height: H + 1.2, radius: W + 1, crownY: H * 0.65, trunkR: R0 * 1.5, kind: 'big' };
}

/** Banana (กล้วย): layered leaf-sheath pseudostem, big torn drooping blades, dead hanging leaves, some with a หัวปลี. */
function banana(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 9, noShade: true };
  const sc = opts.scale ?? 1;
  const H = (2.1 + rng() * 1.5) * sc, R = (0.115 + rng() * 0.045) * sc;
  const lean = V((rng() - 0.5) * 0.18, 1, (rng() - 0.5) * 0.18).normalize();
  const core = growPath(rng, { x: 0, y: -0.25, z: 0 }, lean, H + 0.25, R, R * 0.6, 14, { wobble: 0.025 });
  const blot = rng() * 100, nSh = 5;
  // pseudostem: leaf sheaths wrapped round each other. Each one is a sleeve on the same axis, a little wider than
  // the next, with an overlapping edge running up it (a step in the radius) and a loose, curling upper lip; the
  // outer ones are short, papery and brown, the inner ones green with purple-black blotches.
  for (let k = 0; k < nSh; k++) {
    const top = k === nSh - 1 ? H : H * Math.min(0.93, 0.2 + 0.72 * (k / (nSh - 1)) + (rng() - 0.5) * 0.1), rk = 1.3 - k * 0.075, seam = rng() * TAU, dry = clamp01(1.12 - k * 0.3), m = k < 2 ? 4 : 6, pts = [];
    for (let i = 0; i <= m; i++) {
      const q = atHeight(core, -0.25 + (top + 0.25) * (i / m));
      pts.push({ x: q.x, y: q.y, z: q.z, r: q.r * rk * (1 + 0.3 * Math.exp(-Math.max(0, q.y) / 0.2)) });
    }
    const lip = k < nSh - 1 ? 0.06 + 0.1 * dry : 0, slant = Math.min(0.42, (1.5 * (top + 0.25)) / m);
    skel.branches.push({
      pts, level: 0, mat: 'stem', radial: 10, vMeters: 0.55, uMeters: 0.3, noCollar: true,
      yFn: lip ? (t, ang) => -slant * t * t * t * (0.5 + 0.5 * Math.cos(ang - seam)) : null, // the rim runs obliquely round the stem
      rFn: (i, ang, r, q) => {
        const f = (((ang - seam) / TAU) % 1 + 1) % 1, t = i / m;
        return r * (1 + 0.13 * f + 0.02 * Math.sin(ang * 5 + q.y * 4 + k) + (dry > 0.3 ? 0.035 * Math.sin(ang * 11 + q.y * 9) : 0) + lip * Math.pow(t, 8) * (0.4 + f));
      },
      color: (i, t, y) => {
        const nb = Math.sin(y * 7.1 + blot + k) * Math.sin(y * 3.3 + k * 1.7 + blot * 0.3), sh = (0.62 + 0.38 * t) * (0.5 + 0.5 * clamp01(y / 0.5));
        const g = [0.13 + 0.03 * t, 0.15 + 0.05 * t, 0.05], b = [0.17, 0.105, 0.055], d = clamp01(dry * (0.75 + 0.5 * Math.abs(nb)) + (t > 0.9 && lip ? 0.6 : 0)), z = nb > 0.35 ? 0.45 : 1;
        return [0, 1, 2].map((c) => (g[c] * (1 - d) + b[c] * d) * z * sh);
      },
    });
  }
  // strips of dead sheath that have come loose at the top, curl away from the stem and droop
  skel.flaps = [];
  for (let k = 0; k < 6; k++) {
    const az = k * GOLDEN + rng() * 0.6, y0 = H * (0.05 + 0.62 * (k / 6)) + rng() * 0.1, len = Math.min(H * 0.92 - y0, range(rng, 0.45, 0.85) * sc), w0 = range(rng, 0.7, 1.15), curl = range(rng, 0.03, 0.11), droop = range(rng, 0.05, 0.3), c = range(rng, 0.7, 1.15), rows = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5, y = y0 + len * (t - droop * t * t * t), q = atHeight(core, y);
      rows.push({ x: q.x, y, z: q.z, r: q.r * (1.34 - 0.2 * (y / H)) + 0.004 + curl * t * t * t, a: az + 0.12 * Math.sin(t * 4 + k), w: w0 * (1 - 0.7 * t * t) * (0.85 + rng() * 0.3), v: (len * t) / 0.4, col: [(0.2 + 0.05 * t) * c, (0.125 + 0.03 * t) * c, (0.066 + 0.015 * t) * c] });
    }
    skel.flaps.push(rows);
  }
  const top = core[core.length - 1], nL = 7 + Math.floor(rng() * 3), nD = 2 + Math.floor(rng() * 2);
  for (let l = 0; l < nL + nD; l++) {
    const deadL = l < nD, young = l === nL + nD - 1, t = (l - nD) / (nL - 1), az = l * GOLDEN + rng() * 0.5, o = horiz(az);
    // the stalk leaves the stem as a sheath, climbs with it, then arches over into the blade's midrib;
    // on a dead leaf it has buckled and the brown blade hangs down along the stem
    const el1 = deadL ? -1.3 : young ? 1.35 : 0.25 + 0.75 * t, L = (deadL ? 0.34 : 0.5 + rng() * 0.25) * sc, y0 = H * (deadL ? 0.72 + rng() * 0.16 : 0.9 + 0.08 * t), q = atHeight(core, y0), n = 5;
    const p = V(q.x + o.x * q.r * 0.7, q.y, q.z + o.z * q.r * 0.7), pts = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      pts.push({ x: p.x, y: p.y, z: p.z, r: sc * (0.05 * (1 - f) ** 1.5 + (deadL ? 0.011 : 0.017)) });
      const e = 1.42 + (el1 - 1.42) * (deadL ? smooth(0.25, 0.6, f) : smooth(0, 1, f));
      if (i < n) p.addScaledVector(V(o.x * Math.cos(e), Math.sin(e), o.z * Math.cos(e)), L / n);
    }
    skel.branches.push({ pts, level: 2, far: true, mat: 'stem', radial: 4, noCollar: true, vMeters: 0.5, color: (i, f) => (deadL ? [0.15, 0.095, 0.05] : [0.15 + 0.03 * f, 0.18 + 0.06 * f, 0.06]) });
    if (deadL) {
      const len = Math.min(p.y - 0.12, range(rng, 1.3, 1.9) * sc), spine = [], sides = [], tw = (rng() - 0.5) * 1.4;
      for (let i = 0; i <= 6; i++) {
        const f = i / 6, k = q.r * 1.6 + 0.05 + (Math.hypot(p.x - q.x, p.z - q.z) - q.r * 1.6 - 0.05) * (1 - f) + 0.05 * Math.sin(f * 5 + az);
        spine.push(V(q.x + o.x * k, p.y - len * f, q.z + o.z * k));
        sides.push(V(-o.z, 0, o.x).applyAxisAngle(UP, tw * f));
      }
      skel.leaves.push({ spine, sides, card: 'bananaDead', s: range(rng, 0.42, 0.6) * sc, tint: shadeTint(rng, 0.62, 0.35), fold: 1.3, keepNormal: true, lod1: 'keep' });
      continue;
    }
    const old = t < 0.3;
    frond(rng, skel, p, az, pick(rng, ['bananaA', 'bananaB']), ((1.9 + rng() * 0.8) * sc) / 2.35, el1, young ? 0.35 : old ? 1.8 : 1.4, { segs: 9, fold: young ? 0.5 : old ? -0.35 : 0.18, twist: 0.9, kink: old && rng() < 0.5 ? 5 + Math.floor(rng() * 3) : 0, lum: old ? 0.8 : 0.9, shadeFn: (f) => 0.75 + 0.25 * Math.min(1, f * 3), lod1: 'keep' });
  }
  // the blossom (หัวปลี) on a drooping peduncle, a few hands of green fingers above it
  if (opts.flower ?? opts.look === 1) {
    const az = rng() * TAU;
    const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const ped = growPath(rng, { x: top.x, y: top.y - 0.1, z: top.z }, out.clone().add(new THREE.Vector3(0, 0.9, 0)).normalize(), (1.3 + rng() * 0.4) * sc, 0.035 * sc, 0.028 * sc, 8, { gravity: 1.9, wobble: 0.04 });
    skel.branches.push({ pts: ped, level: 2, mat: 'stem', radial: 6, color: (i, t) => [0.17 - t * 0.03, 0.19 - t * 0.06, 0.07 - t * 0.02] });
    const tip = ped[ped.length - 1];
    const prev = ped[ped.length - 2];
    const axis = new THREE.Vector3(tip.x - prev.x, tip.y - prev.y, tip.z - prev.z).normalize();
    skel.blossoms = skel.blossoms || [];
    skel.blossoms.push({ p: new THREE.Vector3(tip.x, tip.y, tip.z), axis, len: 0.34 * sc, r: 0.1 * sc, seed: rng() });
    // fingers: tiers along the last third of the peduncle
    for (let tier = 0; tier < 3; tier++) {
      const q = pointOn(ped, 0.55 + tier * 0.11);
      const nf = 5 + Math.floor(rng() * 3);
      for (let f = 0; f < nf; f++) {
        const a = (f / nf) * Math.PI * 1.3 - 0.65 + az;
        const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const pts = [];
        const L = (0.13 + rng() * 0.04) * sc;
        for (let j = 0; j <= 3; j++) {
          const t = j / 3;
          const rr = 0.035 * sc + t * L * 0.75;
          pts.push({ x: q.x + radial.x * rr, y: q.y - 0.02 + t * t * L * 0.9, z: q.z + radial.z * rr, r: (0.016 + 0.006 * Math.sin(t * Math.PI)) * sc * (t > 0.85 ? 0.6 : 1) });
        }
        skel.branches.push({ pts, level: 3, far: true, mat: 'stem', radial: 4, noCollar: true, color: () => [0.17 + rng() * 0.04, 0.24, 0.07] });
      }
    }
  }
  skel.crownC = new THREE.Vector3(0, H, 0);
  return { skel, height: H + 2, radius: 2.6 * sc, crownY: H, trunkR: R * 1.3, kind: 'small' };
}

/** Fern clumps (look 0) and tree ferns (look 1): fronds arching from one crown. */
function fernPlant(rng, opts) {
  const skel = { branches: [], leaves: [], lod1MaxLevel: 9, noShade: true };
  const tree = opts.look === 1, sc = opts.scale ?? 1;
  if (tree) {
    // fibrous trunk: a shaggy mantle of matted roots that swells at the foot, studded with the broken bases of old
    // fronds in a spiral, a skirt of dead fronds under the crown
    const H = range(rng, 1.1, 2.7) * sc, core = trunkPath(rng, H, 0.085 * sc, 0.07 * sc, { n: 9, lean: 0.08, sweep: 0.03 }), m = Math.round(H / 0.11), tr = [], n = 11;
    for (let i = 0; i <= m; i++) {
      const q = atHeight(core, -0.3 + (H + 0.3) * (i / m));
      tr.push({ x: q.x, y: q.y, z: q.z, r: q.r * (1 + 0.8 * Math.exp(-Math.max(0, q.y) / 0.35)) });
    }
    const top = tr[m], ph = rng() * TAU;
    skel.branches.push({ pts: tr, level: 0, mat: 'bark', radial: 12, uMeters: 0.2, vMeters: 0.42, color: (i, t, y) => { const k = (0.45 + 0.55 * clamp01(y / 0.7)) * (0.7 + 0.5 * Math.abs(Math.sin(i * 2.4 + ph))); return [0.36 * k, 0.25 * k, 0.17 * k]; }, rFn: (i, a, r) => r * (1 + 0.13 * Math.sin(a * 5 + i * 2.1) + 0.12 * Math.sin(a * 7 - i * 1.3 + ph) + 0.1 * Math.sin(i * 2.7 + a * 2)) });
    for (let i = 0, k = Math.round(H * 40); i < k; i++) { // frond bases, broken off short
      const t = (i + 0.5) / k, q = atHeight(tr, 0.04 + (H - 0.06) * t), a = i * GOLDEN + ph, o = horiz(a), l = range(rng, 0.05, 0.12) * (0.7 + 0.5 * t) * sc, r = range(rng, 0.013, 0.024) * sc, c = range(rng, 0.6, 1.3), z = q.r * 0.8;
      const e = range(rng, 0.75, 1.2), b = V(q.x + o.x * z, q.y, q.z + o.z * z), d = V(o.x * Math.cos(e), Math.sin(e), o.z * Math.cos(e));
      skel.branches.push({ pts: [{ x: b.x, y: b.y, z: b.z, r: r * 1.6 }, { x: b.x + d.x * l, y: b.y + d.y * l, z: b.z + d.z * l, r: r * 0.7 }], level: 9, mat: 'stem', radial: 4, noCollar: true, cap: true, uMeters: 0.06, vMeters: 0.2, color: (j) => (j ? [0.15 * c, 0.1 * c, 0.055 * c] : [0.06 * c, 0.038 * c, 0.022 * c]) });
    }
    for (let i = 0, k = Math.round(H * 7); i < k; i++) { // the mantle of root fibres (scanned roots), over and between them
      const y = Math.max(0.3, H * ((i + 0.6) / k)), q = atHeight(tr, y), o = horiz(i * GOLDEN * 1.7 + ph), s2 = range(rng, 0.24, 0.34) * sc, z = q.r * 1.08 + 0.012;
      skel.leaves.push({ p: V(q.x + o.x * z, y, q.z + o.z * z), d: V((rng() - 0.5) * 0.16, 1, (rng() - 0.5) * 0.16), n: o.clone(), card: 'roots', s: Math.min(s2, (y + 0.05) / CARDS.roots[5]), wrapR: q.r + 0.03, tint: shadeTint(rng, 0.42, 0.4), bend: 0.2, free: true, near: true });
    }
    for (let i = 0; i < n + 8; i++) {
      const dead = i >= n, t = i / n, dt = (i - n) / 8;
      if (dead) {
        const b = 0.8 + rng() * 0.5;
        const lf = frond(rng, skel, V(top.x, top.y - 0.08 - 0.2 * dt, top.z), i * GOLDEN + rng() * 0.4, 'treefern', range(rng, 0.45, 0.75) * Math.min(1, H / 1.7) * sc, -0.75 - 0.35 * rng(), 0.75, { segs: 5, fold: -0.5, twist: 1.6 });
        lf.tint = [1.15 * b, 0.5 * b, 0.85 * b]; // the green scan turned to dead brown
      } else frond(rng, skel, V(top.x, top.y - 0.04, top.z), i * GOLDEN, 'treefern', range(rng, 0.8, 1.05) * sc, 0.25 + 0.85 * t, 1.15, { segs: 6, fold: -0.12, lum: 0.85 + 0.2 * t });
    }
    return { skel, height: H + 1.2, radius: 1.8 * sc, crownY: H, trunkR: 0.13, kind: 'small' };
  }
  const n = 9 + Math.floor(rng() * 5), big = rng() < 0.45, L = range(rng, 0.75, 1.1) * sc * (big ? 1.25 : 1), card = pick(rng, ['fernA', 'fernB']);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    frond(rng, skel, V((rng() - 0.5) * 0.06, 0.02, (rng() - 0.5) * 0.06), i * GOLDEN + rng() * 0.5, card, L * range(rng, 0.7, 1.05), 0.35 + 0.95 * t, 1.2 - 0.3 * t, { segs: 4, fold: 0.12, twist: 0.9 });
  }
  return { skel, height: 0.8 * sc, radius: 0.8 * sc, crownY: 0.4, trunkR: 0.05, kind: 'ground' };
}

/** Grass clumps from scanned blades: look 0 knee-high verge tuft, look 1 cogon / elephant grass. */
function grassClump(rng, opts) {
  const skel = { branches: [], leaves: [], noShade: true, crownC: V(0, -0.6, 0) };
  const tall = opts.look === 1, sc = opts.scale ?? 1, n = tall ? 3 : 4, a0 = rng() * Math.PI;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI + (rng() - 0.5) * 0.5, o = horiz(a + Math.PI / 2), r = (rng() - 0.5) * (tall ? 0.24 : 0.3);
    skel.leaves.push({ p: V(o.x * r + (rng() - 0.5) * 0.12, -0.03, o.z * r + (rng() - 0.5) * 0.12), d: V(o.x * r * 1.6, 1, o.z * r * 1.6), n: o, card: tall ? 'cogon' : pick(rng, ['tuftA', 'tuftB']), s: (tall ? range(rng, 0.62, 0.95) : range(rng, 0.75, 1.15)) * sc, tint: shadeTint(rng, 0.95, 0.3), droop: 0.3 * Math.sign(r || 1), bend: 0.35, ny: 2, root: 0.35, free: true, lod1: 'keep' });
  }
  return { skel, height: tall ? 1.4 : 0.6, radius: 0.6 * sc, crownY: 0.3, trunkR: 0.05, kind: 'ground' };
}

/** Taro / elephant ear (บอน): fleshy petioles, big heart leaves hanging from the notch. */
function elephantEar(rng, opts) {
  const skel = { branches: [], leaves: [], noShade: true };
  const sc = opts.scale ?? 1, n = 6 + Math.floor(rng() * 5);
  for (let i = 0; i < n; i++) {
    const az = i * GOLDEN + rng() * 0.5, out = horiz(az), k = 1 - (0.55 * i) / n, ph = range(rng, 0.55, 1.05) * sc * k, lean = range(rng, 0.25, 0.55);
    const pet = growPath(rng, { x: out.x * 0.04, y: -0.05, z: out.z * 0.04 }, out.clone().multiplyScalar(lean).add(UP), ph, 0.018 * sc, 0.008 * sc, 5, { gravity: 0.9, wobble: 0.05 }), e = pet[5];
    skel.branches.push({ pts: pet, level: 1, mat: 'stem', radial: 5, noCollar: true, color: (j, t) => [0.3 + 0.1 * t, 0.36 + 0.12 * t, 0.2 + 0.06 * t] });
    const s = range(rng, 0.62, 1.0) * sc * (0.6 + 0.4 * k), L = 0.62 * s, d = out.clone().multiplyScalar(0.8).add(V(0, -0.15 - rng() * 0.5, 0)).normalize(), side = V(-out.z, 0, out.x);
    const spine = [], sides = [], p = V(e.x, e.y, e.z).addScaledVector(d, -L * 0.2);
    for (let j = 0; j <= 4; j++) {
      spine.push(p.clone());
      sides.push(side);
      d.y -= 0.16;
      d.normalize();
      p.addScaledVector(d, L / 4);
    }
    skel.leaves.push({ spine, sides, card: pick(rng, ['taroA', 'taroB']), s, lobes: true, tint: shadeTint(rng, 0.95, 0.3), fold: 0.12, lod1: 'keep' });
  }
  return { skel, height: 1.4 * sc, radius: 1 * sc, crownY: 0.8, trunkR: 0.1, kind: 'ground' };
}

/** Wild ginger / galangal stand (ข่าป่า): leafy canes from a creeping rhizome, two ranks of long blades. */
function gingerStand(rng, opts) {
  const skel = { branches: [], leaves: [], noShade: true };
  const sc = opts.scale ?? 1, n = 8 + Math.floor(rng() * 6), la0 = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const az = i * GOLDEN, rr = 0.55 * Math.sqrt((i + 0.5) / n) * sc, H = range(rng, 0.9, 1.9) * sc * (1 - rr * 0.35), la = la0 + (rng() - 0.5) * 1.8;
    const pts = growPath(rng, { x: Math.cos(az) * rr, y: -0.06, z: Math.sin(az) * rr }, V(Math.cos(la) * 0.16 + Math.cos(az) * 0.22, 1, Math.sin(la) * 0.16 + Math.sin(az) * 0.22), H, 0.012 * sc, 0.005 * sc, 5, { wobble: 0.08, gravity: 0.35 });
    skel.branches.push({ pts, level: 2, mat: 'stem', radial: 4, noCollar: true, color: () => [0.3, 0.34, 0.18] });
    const nl = 8 + Math.floor(rng() * 5), rank = rng() * TAU;
    for (let j = 0; j < nl; j++) {
      const t = 0.22 + (j / nl) * 0.78, q = pointOn(pts, t);
      frond(rng, skel, V(q.x, q.y, q.z), rank + (j % 2 ? Math.PI : 0) + (rng() - 0.5) * 0.6, 'ginger', range(rng, 0.75, 1.1) * sc * (0.6 + 0.8 * Math.sin(t * 2.6)), 0.75 - rng() * 0.35, 1.3, { segs: 3, fold: 0.22, lum: rng() < 0.07 ? 0.6 : 0.95 });
    }
  }
  return { skel, height: 2 * sc, radius: 1 * sc, crownY: 0.9 * sc, trunkR: 0.12, kind: 'ground' };
}

/** Leafy shrub: whole scanned-leaf sprays fanning out of one stool. */
function shrub(rng, opts) {
  const skel = { branches: [], leaves: [] };
  const sc = opts.scale ?? 1, n = 13 + Math.floor(rng() * 4), cards = pick(rng, [['shrubA', 'shrubB'], ['shrubB', 'lush'], ['lush', 'smallA'], ['shrubA', 'shrubA', 'smallB']]);
  for (let i = 0; i < n; i++) {
    // a dome: outer sprays lie low, inner ones rise from the middle on short stems
    const t = i / n, a = i * GOLDEN + rng() * 0.4, el = 0.3 + 1.1 * t, o = horiz(a), up = 0.42 * t * (0.5 + 0.5 * rng()), r = 0.24 * (1 - t) + 0.04;
    const d = o.clone().multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0));
    skel.leaves.push({ p: V(o.x * r * sc, up * sc - 0.02, o.z * r * sc), d, n: V(0, 1, 0).addScaledVector(o, -0.8).addScaledVector(randPerp(rng, d), 0.5), card: pick(rng, cards), s: range(rng, 0.52, 0.8) * sc, tint: shadeTint(rng, 0.95, 0.32), fold: 0.16, droop: 0.6, bend: 0.55, ny: 2 });
  }
  skel.crownC = V(0, 0.1, 0);
  return { skel, height: 1.4 * sc, radius: 1.1 * sc, crownY: 0.6, trunkR: 0.15, kind: 'ground' };
}

/** Creeper mat (look 0 broad heart leaves, 1 small leaves, 2 low herbs): covers banks and verges. */
function creeperMat(rng, opts) {
  const skel = { branches: [], leaves: [], noShade: true };
  if (opts.look === 3) { // creepers trailing down a bank: local +X points downhill
    for (let i = 0; i < 6; i++) {
      const y = (i / 5 - 0.5) * 1.9 + (rng() - 0.5) * 0.3, l = pick(rng, ['hangA', 'hangA', 'hangB']);
      skel.leaves.push({ p: V(-0.7 + (rng() - 0.5) * 0.8, 0.12 + rng() * 0.12, y), d: V(-1, 0, (rng() - 0.5) * 0.35), n: V((rng() - 0.5) * 0.3, 1, (rng() - 0.5) * 0.4), card: l, s: range(rng, 0.7, 1), tint: shadeTint(rng, 0.95, 0.32), droop: 0.12, fold: -0.12, bend: 0, ny: 2, lod1: 'keep', free: true });
    }
    return { skel, height: 0.4, radius: 1.8, crownY: 0.2, trunkR: 0, kind: 'ground' };
  }
  const sc = opts.scale ?? 1, look = opts.look ?? 0, cards = [['matA', 'matA', 'matB'], ['matB', 'matB', 'herb'], ['herb']][look], n = [8, 8, 9][look], W = [1.15, 1.05, 0.7][look] * sc;
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + rng(), r = W * Math.sqrt((i + 0.3) / n), o = horiz(a), d = horiz(rng() * TAU);
    d.y = (rng() - 0.5) * 0.35;
    const hump = 0.1 + 0.2 * (1 - r / W) * (0.5 + rng());
    skel.leaves.push({ p: V(o.x * r, hump * (look === 2 ? 0.6 : 1), o.z * r), d, n: V(o.x * 0.45 * (r / W), 1, o.z * 0.45 * (r / W)).addScaledVector(randPerp(rng, UP), 0.22), card: pick(rng, cards), s: range(rng, 0.8, 1.1) * sc * (look === 2 ? 0.95 : 0.85), center: true, tint: shadeTint(rng, 0.95, 0.32), droop: 0.5, fold: -0.1, bend: 0, ny: 2, lod1: 'keep', free: true });
  }
  return { skel, height: 0.4, radius: W + 0.5, crownY: 0.2, trunkR: 0, kind: 'ground' };
}

/** Drift of dead leaves (scanned litter) lying on the soil. */
function litterDrift(rng, opts) {
  const skel = { branches: [], leaves: [], noShade: true };
  const sc = opts.scale ?? 1, n = 4;
  for (let i = 0; i < n; i++) {
    const o = horiz(i * GOLDEN + rng()), r = 0.6 * Math.sqrt(i / n) * sc;
    skel.leaves.push({ p: V(o.x * r, 0.018 + i * 0.006, o.z * r), d: horiz(rng() * TAU), n: V((rng() - 0.5) * 0.05, 1, (rng() - 0.5) * 0.05), card: pick(rng, ['litterA', 'litterB', 'litterB']), s: range(rng, 0.7, 1) * sc, center: true, tint: shadeTint(rng, 0.8, 0.35, 0.05), droop: -0.12, fold: 0.03, bend: 0, ny: 2, lod1: 'keep', free: true });
  }
  return { skel, height: 0.1, radius: 1.1 * sc, crownY: 0, trunkR: 0, kind: 'ground' };
}

/** Rotting log: split bark, moss mats and ferns along its back. */
function fallenLog(rng, opts) {
  const skel = { branches: [], leaves: [], noShade: true };
  const sc = opts.scale ?? 1, len = range(rng, 3.5, 7.5) * sc, R = range(rng, 0.2, 0.36) * sc, pts = [], ph = rng() * 6;
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    pts.push({ x: (t - 0.5) * len, y: R * 0.55 + Math.sin(t * 3 + ph) * 0.05, z: Math.sin(t * 2.5 + ph) * 0.25, r: R * (1 - t * 0.35) });
  }
  skel.branches.push({ pts, level: 0, cap: true, radial: 14, noCollar: true, color: () => [0.52, 0.48, 0.4], rFn: (i, a, r, p) => r * (1 + 0.06 * Math.sin(a * 5 + p.x * 2 + ph) + 0.05 * Math.sin(a * 9 - p.x * 3.3) + 0.05 * Math.sin(p.x * 5 + ph)) });
  for (let k = 0; k < 5; k++) { // broken limb stubs
    const q = pointOn(pts, 0.1 + rng() * 0.8), a = (rng() - 0.5) * 2.4, d = V(rng() - 0.5, Math.cos(a), Math.sin(a) * 1.2).normalize();
    skel.branches.push({ pts: growPath(rng, q, d, range(rng, 0.35, 0.9) * sc, R * 0.24, R * 0.09, 3, { wobble: 0.4 }), level: 1, radial: 6, color: () => [0.5, 0.45, 0.37], cap: true });
  }
  for (let k = 0; k < 6; k++) {
    const q = pointOn(pts, 0.06 + (k / 6) * 0.88 + rng() * 0.05);
    skel.leaves.push({ p: V(q.x, q.y + q.r + 0.03, q.z), d: V(1, 0, rng() - 0.5), n: V(0, 1, (rng() - 0.5) * 0.8), card: pick(rng, ['herb', 'matB', 'litterB']), s: range(rng, 0.55, 0.8), center: true, wrapR: q.r + 0.1, tint: shadeTint(rng, 0.85, 0.3), bend: 0, free: true, ny: 1 });
  }
  for (let k = 0; k < 2; k++) {
    const q = pointOn(pts, 0.15 + rng() * 0.7), a0 = rng() * TAU, card = pick(rng, ['fernA', 'fernB']);
    for (let i = 0; i < 6; i++) frond(rng, skel, V(q.x, q.y + q.r * 0.8, q.z), a0 + i * GOLDEN, card, range(rng, 0.45, 0.7), 0.4 + 0.15 * i, 1.1, { segs: 3 });
  }
  return { skel, height: 1.2, radius: len / 2, crownY: 0.5, trunkR: R, kind: 'ground' };
}

/** Hanging creeper curtain (origin at the TOP, hangs down). */
function vineCurtain(rng) {
  const skel = { branches: [], leaves: [], noShade: true }, n = 3 + Math.floor(rng() * 3), h = CARDS.hangA[5];
  for (let i = 0; i < n; i++) {
    const card = pick(rng, ['hangA', 'hangB', 'hangB']);
    skel.leaves.push({ p: V((rng() - 0.5) * 2.4, -rng() * 0.3, (rng() - 0.5) * 1.1), d: UP.clone(), n: horiz(rng() * TAU), card, s: range(rng, 0.8, 1.05), tint: shadeTint(rng, 0.95, 0.3), fold: 0.12, bend: 0.2, free: true, lod1: 'keep' });
  }
  skel.crownC = V(0, -h * 0.5, 0);
  return { skel, height: h, radius: 1.8, crownY: -h / 2, trunkR: 0, kind: 'vine' };
}

/**
 * Sculpted mossy boulder: fractured planes (crisp facet edges) + fBm displacement + pitting,
 * moss tint on the up-facing surfaces, darker crevices. ~2000 tris (LOD0) / ~500 (LOD1), same shape.
 * Returns the LOD0 geometry; geometry.userData.lod1 = reduced version.
 */
export function rockGeometry(rng, sc = 1) {
  const shape = {
    sx: (0.75 + rng() * 0.75) * sc, sy: (0.5 + rng() * 0.45) * sc, sz: (0.7 + rng() * 0.6) * sc,
    seed: rng() * 100,
    planes: Array.from({ length: 6 + Math.floor(rng() * 4) }, () => {
      const n = new THREE.Vector3(rng() - 0.5, (rng() - 0.25) * 1.1, rng() - 0.5).normalize();
      return { n, d: 0.55 + rng() * 0.3 };
    }),
  };
  const g0 = sculptRock(shape, 9);
  g0.userData.lod1 = sculptRock(shape, 4);
  return g0;
}

function sculptRock(S, detail) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const nz = rockNoise();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // fBm + ridged detail on the unit sphere
    const f = nz.fbm3(v.x * 1.4 + S.seed, v.y * 1.4, v.z * 1.4, 4) * 0.22;
    const rdg = (1 - Math.abs(nz.noise3D(v.x * 4.5, v.y * 4.5 + S.seed, v.z * 4.5))) * 0.05;
    v.multiplyScalar(1 + f + rdg);
    // fracture planes: clamp into flat facets with a slightly rounded edge
    for (const pl of S.planes) {
      const d = v.dot(pl.n) - pl.d;
      if (d > 0) v.addScaledVector(pl.n, -d * 0.94);
    }
    v.set(v.x * S.sx, v.y * S.sy, v.z * S.sz);
    if (v.y < -0.2 * S.sy) v.y = -0.2 * S.sy + (v.y + 0.2 * S.sy) * 0.25; // sits in the soil
    // fine pitting
    v.multiplyScalar(1 + nz.noise3D(v.x * 9, v.y * 9, v.z * 9) * 0.012);
    p.setXYZ(i, v.x, v.y + 0.12 * S.sy, v.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const ny = nrm.getY(i);
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const crev = 0.75 + 0.25 * nz.noise3D(x * 3 + S.seed, y * 3, z * 3);
    const moss = Math.max(0, Math.min(1, (ny - 0.35) * 2.2 + nz.noise3D(x * 1.7, y * 1.7, z * 1.7 + S.seed) * 0.5));
    const low = Math.max(0, Math.min(1, 1 - (y / S.sy) * 2.5));
    const r = (0.66 * (1 - moss) + 0.36 * moss) * crev * (1 - low * 0.3);
    const gg = (0.64 * (1 - moss) + 0.5 * moss) * crev * (1 - low * 0.25);
    const b = (0.6 * (1 - moss) + 0.2 * moss) * crev * (1 - low * 0.3);
    cols[i * 3] = r;
    cols[i * 3 + 1] = gg;
    cols[i * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  // triplanar rock material needs no uv, but keep the layout uniform for merging
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  g.computeBoundingSphere();
  return g;
}

let _rockNoise = null;
function rockNoise() {
  if (!_rockNoise) _rockNoise = new SimplexNoise(4242);
  return _rockNoise;
}

/** Gnarled surface roots running from a trunk base toward local +X (the road), half buried. */
function surfaceRoots(rng, opts) {
  const skel = { branches: [], leaves: [] };
  const sc = opts.scale ?? 1;
  const tint = BARK_TINT(rng, [0.55, 0.5, 0.43]);
  const n = 4 + Math.floor(rng() * 3);
  for (let k = 0; k < n; k++) {
    const a = (rng() - 0.5) * 2.2;
    const L = (1.6 + rng() * 2.8) * sc;
    const pts = [];
    const segs = 9;
    let x = Math.cos(a) * 0.18, z = Math.sin(a) * 0.18, ang = a;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      pts.push({ x, y: 0.12 - t * 0.2 + Math.sin(t * 9 + k) * 0.025, z, r: (0.11 * (1 - t) + 0.014) * sc });
      ang += (rng() - 0.5) * 0.7;
      x += Math.cos(ang) * (L / segs);
      z += Math.sin(ang) * (L / segs);
    }
    skel.branches.push({ pts, level: 1, radial: 6, noCollar: true, color: (i, t) => [tint[0] * (0.7 + 0.3 * t), tint[1] * (0.72 + 0.3 * t), tint[2] * (0.7 + 0.3 * t)] });
    // a side root or two
    if (rng() < 0.6) {
      const q = pointOn(pts, 0.4 + rng() * 0.3);
      const b = [];
      let bx = q.x, bz = q.z, ba = ang + (rng() < 0.5 ? 1 : -1) * (0.8 + rng() * 0.5);
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        b.push({ x: bx, y: q.y - t * 0.06, z: bz, r: q.r * 0.6 * (1 - t * 0.8) });
        ba += (rng() - 0.5) * 0.8;
        bx += Math.cos(ba) * 0.25;
        bz += Math.sin(ba) * 0.25;
      }
      skel.branches.push({ pts: b, level: 2, radial: 5, color: () => tint });
    }
  }
  return { skel, height: 0.4, radius: 4 * sc, crownY: 0.2, trunkR: 0.2, kind: 'small' };
}

export const SPECIES = {
  reachTree: { fn: reachTree, variants: 5, lods: 2, impostor: true },
  rainTree: { fn: rainTree, variants: 3, lods: 2, impostor: true },
  dipterocarp: { fn: dipterocarp, variants: 3, lods: 2, impostor: true, looks: [0, 1, 2] },
  banyan: { fn: banyan, variants: 2, lods: 2, impostor: true },
  teak: { fn: teak, variants: 2, lods: 2, impostor: true },
  kapok: { fn: kapok, variants: 1, lods: 2, impostor: true },
  understory: { fn: understory, variants: 4, lods: 2, impostor: true, looks: [0, 1, 2, 3] },
  deadTree: { fn: deadTree, variants: 3, lods: 2, impostor: true, looks: [0, 1, 0] },
  palm: { fn: palm, variants: 4, lods: 2, impostor: true, looks: [0, 1, 2, 0] },
  bamboo: { fn: bamboo, variants: 3, lods: 2, impostor: true },
  banana: { fn: banana, variants: 4, lods: 2, impostor: false, looks: [0, 1, 0, 1] },
  treeFern: { fn: fernPlant, variants: 2, lods: 2, impostor: false, looks: [1, 1] },
  fern: { fn: fernPlant, variants: 5, lods: 2, impostor: false, looks: [0, 0, 0, 0, 0] },
  grass: { fn: grassClump, variants: 6, lods: 1, impostor: false, looks: [0, 0, 1, 0, 1, 0] },
  elephantEar: { fn: elephantEar, variants: 3, lods: 1, impostor: false },
  ginger: { fn: gingerStand, variants: 3, lods: 2, impostor: false },
  shrub: { fn: shrub, variants: 6, lods: 2, impostor: false },
  mat: { fn: creeperMat, variants: 8, lods: 2, impostor: false, looks: [0, 1, 2, 0, 1, 2, 3, 3] },
  litter: { fn: litterDrift, variants: 4, lods: 1, impostor: false },
  log: { fn: fallenLog, variants: 2, lods: 1, impostor: false },
  vine: { fn: vineCurtain, variants: 3, lods: 1, impostor: false },
  roots: { fn: surfaceRoots, variants: 3, lods: 1, impostor: false },
};

/** Build one variant: { lods: [meshSkeleton(...)...], info } */
export function buildVariant(name, variant, seed, opts = {}) {
  const sp = SPECIES[name];
  const rng = makeRng(seed);
  const look = sp.looks ? sp.looks[variant % sp.looks.length] : variant;
  const res = sp.fn(rng, { scale: opts.scale ?? 1, look, ...opts });
  const lods = [];
  for (let l = 0; l < sp.lods; l++) lods.push(meshSkeleton(res.skel, l, sp.lods === 1));
  return { name, variant, lods, height: res.height, radius: res.radius, crownY: res.crownY, trunkR: res.trunkR, kind: res.kind, skel: res.skel };
}
