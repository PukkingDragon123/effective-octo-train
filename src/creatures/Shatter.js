// Breaking taxi glass. A PaneBreak lives on one pane (fl fr rl rr rear) and does it for real:
//   crackAt(uv)  an impact: a crushed star, then radial fractures racing out with concentric
//                spider-web rings: real thin ribbon geometry lying on the pane (mapped through the
//                pane's own uv fit, so it follows the window's exact shape and catches the light)
//   burst()      the tempered pane gives: the glass disappears from the frame except a jagged rim of
//                fragments (the pane's own surface, subdivided and cut by a jagged hole), and ~400
//                small irregular glass nuggets fly in with gravity,
//                bounce off the seats, the dash and the floor (body space, they ride with the car),
//                tinkle and settle where they land for the rest of the night
//   pierce(o)    laminated glass (the windscreen): a head-sized hole, the glass round it crushed white and
//                bulged inward in tilted splinters that still hang together; heal() closes it again
//   smear(p)     blood on the rim (g.blood spray/drip, photo decals; gore-aware)
//   afterwards   wind (and rain, when it rains) comes in through the hole
//   repair()     the next night: the glass is whole again (repairAllPanes(taxi) on a new night)
//   const b = breakPane(taxi, 'rr'); await b.crackAt({x:0.4,y:0.5}); b.burst({ from: worldPoint })
import * as THREE from 'three';
import { audio } from '../audio/index.js';
import { paintedMaterial, particles, GLOBAL_UNIFORMS } from '../render/index.js';
import { settings } from '../core/Settings.js';
import { Entity, rand, clamp, animate, TAU } from './util.js';
import { paneFrame, dirToBody, toBody } from './taxiGeo.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const REGISTRY = new WeakMap(); // taxi -> Map(paneId -> PaneBreak)
let NUGGET = null;

/** An irregular tempered-glass nugget: a jittered, squashed icosahedron, flat-shaded facets. */
export function nuggetGeometry() {
  if (NUGGET) return NUGGET;
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  const key = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const jit = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!jit.has(k)) jit.set(k, [0.75 + Math.random() * 0.5, 0.75 + Math.random() * 0.5, 0.75 + Math.random() * 0.5]);
    const j = jit.get(k);
    p.setXYZ(i, p.getX(i) * j[0] * 1.15, p.getY(i) * j[1] * 0.55, p.getZ(i) * j[2]);
  }
  g.computeVertexNormals();
  g.userData.shared = true;
  NUGGET = g;
  return g;
}

/** Rough cabin collision in taxi body space: the height things land on at (x, z). */
function cabinFloor(x, z) {
  const ax = Math.abs(x);
  if (z < -0.62) return z < -0.95 ? 0.32 : 0.92 + (z + 0.62) * 0.25; // dash top, footwell under it
  if (z > -0.05 && z < 0.55 && ax > 0.1 && ax < 0.68) return 0.52; // front seat cushions
  if (z > 0.72 && z < 1.32 && ax < 0.72) return 0.5; // rear bench
  if (z >= 1.32) return 0.93; // parcel shelf
  return 0.24; // floor
}

// The dash, the wheel, the radio: how high the car's inside stands over each 2 cm square (built once per car from its
// own triangles), so splinters and hair lie on what is really there.
const NX = 82, NZ = 66, X0 = -0.82, Z0 = -1.2, CELL = 0.02;
const MAPS = new WeakMap();
export function prepareSurface(taxi) {
  if (MAPS.has(taxi)) return MAPS.get(taxi);
  const H = new Float32Array(NX * NZ).fill(-9), body = taxi.bodyInner || taxi.root, inv = new THREE.Matrix4(), M = new THREE.Matrix4();
  MAPS.set(taxi, H);
  body.updateWorldMatrix(true, true);
  inv.copy(body.matrixWorld).invert();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const visit = (o) => {
    if (!o.visible || o.isSkinnedMesh || o.isInstancedMesh || o.userData?.humanoid) return;
    const mt = o.isMesh && [].concat(o.material)[0], P = o.isMesh && o.geometry?.attributes?.position;
    if (P?.array && !(mt?.transparent && (mt.opacity ?? 1) < 0.95) && !mt?.isShaderMaterial) {
      const I = o.geometry.index, n = (I ? I.count : P.count) / 3;
      M.multiplyMatrices(inv, o.matrixWorld);
      for (let t = 0; t < n; t++) {
        for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I ? I.getX(t * 3 + k) : t * 3 + k).applyMatrix4(M);
        const [a, b, c] = v, top = Math.max(a.y, b.y, c.y);
        if (top > 1.03 || top < 0.2) continue;
        const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - X0) / CELL)), i1 = Math.min(NX - 1, Math.floor((Math.max(a.x, b.x, c.x) - X0) / CELL));
        const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.floor((Math.max(a.z, b.z, c.z) - Z0) / CELL));
        const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          let y = top;
          if (i1 > i0 || j1 > j0) {
            if (Math.abs(det) < 1e-9) continue;
            const x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL, u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / det, w = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / det;
            if (u < -0.02 || w < -0.02 || u + w > 1.02) continue;
            y = u * a.y + w * b.y + (1 - u - w) * c.y;
          }
          if (y > H[j * NX + i]) H[j * NX + i] = y;
        }
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(body);
  return H;
}
/** Height of what lies under a point of the car's space (x, z), coming from height y. */
export function surfaceBelow(taxi, x, z, y) {
  const H = MAPS.get(taxi), i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL);
  if (H && i >= 0 && j >= 0 && i < NX && j < NZ) {
    const h = H[j * NX + i];
    if (h > 0 && h < y + 0.05) return h;
  }
  return Math.min(cabinFloor(x, z), y);
}
/** Broken glass: clear in the middle, green where you look along it. Shared. */
let _bit = null;
export const glassBitMaterial = () => (_bit ||= paintedMaterial({
  color: 0x2e4a40, roughness: 0.04, metalness: 0, transparent: true, opacity: 1, envReflect: 1.8, brush: 0, puddles: 0, flatShading: true, name: 'glassBits', _key: 'glassBits',
  _patch: (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float gEdge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.6);
  diffuseColor.a *= mix(0.16, 0.82, gEdge);
  diffuseColor.rgb = mix(diffuseColor.rgb * 0.5, vec3(0.16, 0.34, 0.27), gEdge);`);
  },
}));

// ---------------------------------------------------------------- pane geometry helpers
/** uv1 -> the real, curved face of the pane: at(u, v, P, N) -> false outside it. */
function paneSampler(geo, nrm) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, U = g.attributes.uv1 || g.attributes.uv, G = 40;
  const cells = Array.from({ length: G * G }, () => []), cl = (x) => clamp(Math.floor(x * G), 0, G - 1);
  for (let t = 0; t < P.count / 3; t++) {
    const u = [0, 1, 2].map((k) => U.getX(t * 3 + k)), w = [0, 1, 2].map((k) => U.getY(t * 3 + k));
    for (let j = cl(Math.min(...w)); j <= cl(Math.max(...w)); j++) for (let i = cl(Math.min(...u)); i <= cl(Math.max(...u)); i++) cells[j * G + i].push(t * 3);
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  return (u, v, out, N) => {
    if (u < 0 || v < 0 || u > 1 || v > 1) return false;
    for (const t of cells[cl(v) * G + cl(u)]) {
      const x0 = U.getX(t), y0 = U.getY(t), x1 = U.getX(t + 1) - x0, y1 = U.getY(t + 1) - y0, x2 = U.getX(t + 2) - x0, y2 = U.getY(t + 2) - y0;
      const det = x1 * y2 - x2 * y1;
      if (Math.abs(det) < 1e-12) continue;
      const q = ((u - x0) * y2 - (v - y0) * x2) / det, r = ((v - y0) * x1 - (u - x0) * y1) / det;
      if (q < -0.01 || r < -0.01 || q + r > 1.01) continue;
      a.fromBufferAttribute(P, t); b.fromBufferAttribute(P, t + 1).sub(a); c.fromBufferAttribute(P, t + 2).sub(a);
      out.copy(a).addScaledVector(b, q).addScaledVector(c, r);
      if (N) { N.crossVectors(b, c).normalize(); if (N.dot(nrm) < 0) N.negate(); }
      return true;
    }
    return false;
  };
}
/** uv1 -> pane-local position through the pane's affine fit (inverse of Glass.uvAt). */
function uvToLocal(fit, u, v, out = new THREE.Vector3()) {
  const a = fit.cu.y, b = fit.cu.z, c = fit.cv.y, d = fit.cv.z;
  const det = a * d - b * c || 1e-6;
  const du = u - fit.cu.x, dv = v - fit.cv.x;
  const sx = (d * du - b * dv) / det, ty = (-c * du + a * dv) / det;
  return out.copy(fit.c).addScaledVector(fit.e1, sx).addScaledVector(fit.e2, ty);
}
function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}
/** Subdivide a (possibly indexed) pane geometry n times (1 -> 4 triangles), keeping position + uv1. */
function subdivided(geo, n) {
  const g0 = geo.index ? geo.toNonIndexed() : geo;
  let P = Array.from(g0.attributes.position.array), U = Array.from((g0.attributes.uv1 || g0.attributes.uv).array);
  for (let it = 0; it < n; it++) {
    const P2 = [], U2 = [];
    for (let t = 0; t < P.length / 9; t++) {
      const p = (k) => P.slice(t * 9 + k * 3, t * 9 + k * 3 + 3), u = (k) => U.slice(t * 6 + k * 2, t * 6 + k * 2 + 2);
      const mid = (a, b) => a.map((x, i) => (x + b[i]) / 2);
      const [a, b, c] = [p(0), p(1), p(2)], [ua, ub, uc] = [u(0), u(1), u(2)];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a), uab = mid(ua, ub), ubc = mid(ub, uc), uca = mid(uc, ua);
      for (const [x, y, z, ux, uy, uz] of [[a, ab, ca, ua, uab, uca], [ab, b, bc, uab, ub, ubc], [ca, bc, c, uca, ubc, uc], [ab, bc, ca, uab, ubc, uca]]) {
        P2.push(...x, ...y, ...z);
        U2.push(...ux, ...uy, ...uz);
      }
    }
    P = P2;
    U = U2;
  }
  return { P, U };
}

/** Thin lines on a surface: aSide = unit side vector, aLine = half width, alpha, glint. The shader keeps them >= 1 px. */
function lineGeometry(lines) {
  const pos = [], side = [], dat = [], nor = [], S = new THREE.Vector3(), T = new THREE.Vector3();
  for (const l of lines) {
    const n = l.P.length, pt = [];
    let g = 0.5 + Math.random();
    for (let i = 0; i < n; i++) {
      T.subVectors(l.P[Math.min(n - 1, i + 1)], l.P[Math.max(0, i - 1)]);
      S.crossVectors(T, l.N[i]).normalize();
      if (Math.random() < 0.3) g = 0.25 + Math.random() * 1.1; // a fracture face catches the light, the next does not
      const k = n > 1 ? i / (n - 1) : 0;
      pt.push([l.P[i], S.clone(), l.w0 + (l.w1 - l.w0) * k, l.a0 + (l.a1 - l.a0) * k, g, l.N[i]]);
    }
    for (let i = 1; i < n; i++) for (const [q, e] of [[i - 1, -1], [i - 1, 1], [i, 1], [i - 1, -1], [i, 1], [i, -1]]) {
      const [p, s, w, a, gl, nn] = pt[q];
      pos.push(p.x, p.y, p.z); side.push(s.x * e, s.y * e, s.z * e); dat.push(w, a, gl); nor.push(nn.x, nn.y, nn.z);
    }
  }
  const G = new THREE.BufferGeometry();
  for (const [k, v] of [['position', pos], ['normal', nor], ['aSide', side], ['aLine', dat]]) G.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  return G;
}
const crackMaterial = () => paintedMaterial({
  color: 0xa9b8b1, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, envReflect: 1.6, brush: 0, puddles: 0, name: 'glassCrack', _key: 'glassCrack',
  _patch: (sh) => {
    sh.uniforms.uPxH = { get value() { return window.innerHeight * Math.min(2, window.devicePixelRatio || 1); } };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSide, aLine; uniform float uPxH; varying vec2 vLine;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  float lpx = 1.1 * length((modelViewMatrix * vec4(position, 1.0)).xyz) / (projectionMatrix[1][1] * uPxH), lw = max(aLine.x, lpx);
  transformed += aSide * lw;
  vLine = vec2(aLine.y * sqrt(aLine.x / lw), aLine.z);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLine;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.rgb *= vLine.y; diffuseColor.a *= clamp(vLine.x * (0.45 + 0.55 * vLine.y), 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (dot(normal, vViewPosition) < 0.0) normal = -normal;');
  },
});

export class PaneBreak extends Entity {
  constructor(taxi, id) {
    super('paneBreak:' + id);
    this.taxi = taxi;
    this.id = id;
    this.pane = taxi.glass?.panes?.[id] || null;
    this.state = 'whole';
    this.impacts = [];
    // fracture lines are real geometry: thin flat ribbons lying on the pane, in the pane mesh's space
    this.crackMat = crackMaterial();
    this.rimMat = paintedMaterial({ color: 0xd8e6df, roughness: 0.04, metalness: 0.05, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, envReflect: 2.5, emissive: 0x070a09, brush: 0, puddles: 0 });
    this.group = new THREE.Group();
    this.group.name = 'paneBreak_' + id;
    if (this.pane?.mesh) {
      this.pane.mesh.parent.add(this.group);
      this._follow();
    }
    this.crackMeshes = [];
    this.rim = null;
    this.shards = null;
    this.wind = null;
    this.drips = null;
    this._tink = 0;
    this._keep = new Set([nuggetGeometry()]);
  }

  _follow() {
    const m = this.pane.mesh;
    this.group.position.copy(m.position);
    this.group.quaternion.copy(m.quaternion);
    this.group.scale.copy(m.scale);
  }

  /** Crack polylines given in uv, laid on the curved glass. ray { pts, w (m, half width at its start), w1, a0, a1 }. */
  _ribbons(rays, keep = null) {
    const fit = this.pane.fit, n = fit.nrm.clone().normalize();
    this.sample ||= paneSampler(this.pane.mesh.geometry, n);
    const lines = [];
    for (const r of rays) {
      let P = [], NN = [];
      const flush = () => (P.length > 1 && lines.push({ P, N: NN, w0: r.w, w1: r.w1 ?? r.w * 0.4, a0: r.a0 ?? 0.95, a1: r.a1 ?? 0.35 }), (P = []), (NN = []));
      for (let i = 1; i < r.pts.length; i++) {
        const [u0, v0] = r.pts[i - 1], [u1, v1] = r.pts[i];
        const k = Math.max(1, Math.ceil(Math.hypot((u1 - u0) * (fit.size?.[0] ?? 0.6), (v1 - v0) * (fit.size?.[1] ?? 0.4)) / 0.015));
        for (let q = i === 1 ? 0 : 1; q <= k; q++) {
          const u = u0 + ((u1 - u0) * q) / k, v = v0 + ((v1 - v0) * q) / k, p = new THREE.Vector3(), m = new THREE.Vector3();
          if ((keep && !keep(u, v)) || !this.sample(u, v, p, m)) flush();
          else P.push(p.addScaledVector(m, 0.0008)), NN.push(m);
        }
      }
      flush();
    }
    return { g: lineGeometry(lines) };
  }

  /** Add an impact at mask uv {x, y} (0..1). opts { strength 0..1, rays, grow (s) }. Resolves when grown. */
  async crackAt(uv, opts = {}) {
    if (this.state === 'broken' || !this.pane?.fit) return;
    const cx = uv.x ?? 0.5, cy = uv.y ?? 0.5;
    const strength = opts.strength ?? 0.7;
    const n = opts.rays ?? Math.round(9 + strength * 7);
    const fit = this.pane.fit;
    const wM = Math.max(0.2, fit.size?.[0] ?? 0.6), hM = Math.max(0.2, fit.size?.[1] ?? 0.4);
    const rays = [];
    // radial fractures (widths in metres), side branches, then spider-web rings between the rays
    const main = [];
    for (let i = 0; i < n; i++) {
      let a = (i / n) * TAU + rand(-0.18, 0.18);
      const len = 0.08 + strength * rand(0.18, 0.42);
      const pts = [[cx, cy]];
      let x = cx, y = cy;
      const steps = 10 + ((Math.random() * 6) | 0);
      for (let k = 1; k <= steps; k++) {
        a += rand(-0.22, 0.22);
        x += (Math.cos(a) * len) / steps / (wM / 0.6);
        y += (Math.sin(a) * len) / steps / (hM / 0.4);
        pts.push([x, y]);
        if (Math.random() < 0.18 * strength) rays.push({ pts: [[x, y], [x + Math.cos(a + rand(-1, 1)) * len * 0.12, y + Math.sin(a + rand(-1, 1)) * len * 0.12]], w: 0.0003, w1: 0.0002, a0: 0.7 });
      }
      const r = { pts, w: rand(0.0005, 0.0009), w1: 0.0002, a1: 0.15 };
      rays.push(r);
      main.push(r);
    }
    for (const ring of [0.22, 0.45, 0.7]) {
      const pts = main.map((r) => r.pts[Math.floor((r.pts.length - 1) * ring)]).filter(Boolean);
      if (pts.length > 2) rays.push({ pts: [...pts, pts[0]], w: 0.00025, w1: 0.00025, a0: 0.6, a1: 0.6 });
    }
    // the crushed star at the impact
    for (let i = 0; i < 14; i++) {
      const a = rand(0, TAU), l = rand(0.004, 0.02);
      rays.push({ pts: [[cx, cy], [cx + Math.cos(a) * l, cy + Math.sin(a) * l]], w: 0.0012 });
    }
    this.impacts.push({ cx, cy, rays, strength });
    this.state = 'cracked';
    const { g } = this._ribbons(rays);
    const mesh = new THREE.Mesh(g, this.crackMat);
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.crackMeshes.push(mesh);
    const total = g.attributes.position.count;
    g.setDrawRange(0, 0);
    audio.play('bone_crack', { object: this.group, volume: 0.55 + strength * 0.4, rate: rand(1.6, 2.1) });
    audio.play('scratch_glass', { object: this.group, volume: 0.6, rate: rand(1.8, 2.4) });
    let last = 0;
    await animate(opts.grow ?? 0.32, (k) => {
      g.setDrawRange(0, Math.floor((total * k) / 3) * 3);
      if (k - last > 0.09) {
        last = k;
        if (Math.random() < 0.6) audio.play('spark', { object: this.group, volume: 0.18, rate: rand(1.8, 2.6) });
      }
    });
    g.setDrawRange(0, total);
  }

  /**
   * The pane bursts inward. opts { from, speed, count, shards=true }. The pane mesh hides; a jagged
   * cracked rim of real fragments (the pane's own surface, cut by the hole) stays in the frame.
   */
  burst(opts = {}) {
    if (this.state === 'broken' || !this.pane) return;
    this.state = 'broken';
    const imp = this.impacts[this.impacts.length - 1] || { cx: 0.5, cy: 0.5 };
    const icx = imp.cx, icy = imp.cy;
    const hole = [];
    const N = 46;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      const tx = c > 0 ? (1 - icx) / c : c < 0 ? -icx / c : Infinity;
      const ty = s > 0 ? (1 - icy) / s : s < 0 ? -icy / s : Infinity;
      const inset = 0.035 + Math.random() * 0.07 + (Math.random() < 0.22 ? rand(0.08, 0.2) : 0);
      const r = Math.max(0.05, Math.min(tx, ty) - inset);
      hole.push([icx + c * r, icy + s * r]);
    }
    this.hole = hole;
    this.pane.mesh.visible = false;
    // the rim: the pane's own triangles (subdivided), kept where they lie outside the hole
    try {
      const { P, U } = subdivided(this.pane.mesh.geometry, 3);
      const keep = [];
      for (let t = 0; t < P.length / 9; t++) {
        const u = (U[t * 6] + U[t * 6 + 2] + U[t * 6 + 4]) / 3, v = (U[t * 6 + 1] + U[t * 6 + 3] + U[t * 6 + 5]) / 3;
        if (!inPoly(hole, u, v)) keep.push(...P.slice(t * 9, t * 9 + 9));
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
      rg.computeVertexNormals();
      this.rim = new THREE.Mesh(rg, this.rimMat);
      this.rim.renderOrder = 6;
      this.rim.frustumCulled = false;
      this.group.add(this.rim);
    } catch (e) {
      console.warn('[shatter] rim', e);
    }
    // cracks survive only on the rim
    for (const m of this.crackMeshes) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    this.crackMeshes = [];
    const rays = this.impacts.flatMap((i) => i.rays);
    if (rays.length) {
      const { g } = this._ribbons(rays, (u, v) => !inPoly(hole, u, v));
      const m = new THREE.Mesh(g, this.crackMat);
      m.renderOrder = 7;
      m.frustumCulled = false;
      this.group.add(m);
      this.crackMeshes.push(m);
    }
    // sound: a layered tempered-glass burst
    const at = this.group;
    audio.play('collision_thud', { object: at, volume: 1, rate: 1.35 });
    audio.play('scare_hit', { object: at, volume: 0.9, rate: 1.2 });
    audio.play('coins', { object: at, volume: 1, rate: 1.8 });
    audio.play('coins', { object: at, volume: 0.8, rate: 2.4, delay: 0.05 });
    audio.play('wind_chime', { object: at, volume: 0.45, rate: 2.6 });
    audio.play('scratch_glass', { object: at, volume: 0.9, rate: 2.8 });
    if (opts.shards !== false) this._spawnShards(opts);
    this._weather();
  }

  _spawnShards(opts) {
    const t = this.taxi;
    const f = paneFrame(t, this.id);
    const body = t.bodyInner || t.root;
    const N = dirToBody(t, f.normal, new THREE.Vector3()).normalize(); // outward
    const U = dirToBody(t, f.up, new THREE.Vector3()).normalize();
    const R = dirToBody(t, f.right, new THREE.Vector3()).normalize();
    const C = toBody(t, f.center, new THREE.Vector3());
    const count = opts.count ?? 420;
    const mat = glassBitMaterial();
    const mesh = new THREE.InstancedMesh(nuggetGeometry(), mat, count);
    mesh.frustumCulled = false;
    mesh.name = 'glassNuggets_' + this.id;
    body.add(mesh);
    const P = [];
    const sp = opts.speed ?? 3.2;
    for (let i = 0; i < count; i++) {
      const u = opts.at ? rand(-1, 1) * opts.radius : rand(-0.5, 0.5) * f.w * 0.92, v = opts.at ? rand(-1, 1) * opts.radius : rand(-0.5, 0.5) * f.h * 0.92;
      const p = (opts.at || C).clone().addScaledVector(R, u).addScaledVector(U, v).addScaledVector(N, -0.01);
      const vel = N.clone().multiplyScalar(-sp * rand(0.35, 1.2)).addScaledVector(R, rand(-1, 1) * 0.9).addScaledVector(U, rand(-0.6, 1.1));
      P.push({ p, v: vel, r: new THREE.Euler(rand(0, TAU), rand(0, TAU), rand(0, TAU)), w: new THREE.Vector3(rand(-20, 20), rand(-20, 20), rand(-20, 20)), s: opts.at ? rand(0.0025, 0.0062) * (Math.random() < 0.06 ? 1.7 : 1) : rand(0.005, 0.011) * (Math.random() < 0.06 ? 1.8 : 1), sleep: false, delay: rand(0, 0.06) });
    }
    this.shards = { mesh, mat, P };
    this._writeShards(0);
  }

  _writeShards(dt) {
    const S = this.shards;
    if (!S) return;
    let awake = 0;
    for (let i = 0; i < S.P.length; i++) {
      const s = S.P[i];
      if (!s.sleep && dt > 0) {
        if (s.delay > 0) s.delay -= dt;
        else {
          s.v.y -= 9.8 * dt;
          s.p.addScaledVector(s.v, dt);
          s.r.x += s.w.x * dt;
          s.r.y += s.w.y * dt;
          s.r.z += s.w.z * dt;
          // cabin side walls
          if (Math.abs(s.p.x) > 0.8 && Math.sign(s.v.x) === Math.sign(s.p.x) && s.p.y > 0.25) {
            s.p.x = Math.sign(s.p.x) * 0.8;
            s.v.x *= -0.35;
          }
          if (s.p.y > 1.36) {
            s.p.y = 1.36;
            s.v.y *= -0.2;
          }
          const fy = surfaceBelow(this.taxi, s.p.x, s.p.z, s.p.y) + s.s * 0.3;
          if (s.p.y < fy) {
            s.p.y = fy;
            const hit = -s.v.y;
            s.v.y = hit * 0.28;
            s.v.x *= 0.55;
            s.v.z *= 0.55;
            s.w.multiplyScalar(0.5);
            if (hit > 1.2 && this._tink < 14) {
              this._tink++;
              audio.play('coins', { object: this.taxi.bodyInner || this.taxi.root, offset3: [s.p.x, s.p.y, s.p.z], volume: clamp(hit * 0.05, 0.03, 0.16), rate: rand(1.7, 2.6) });
            }
            if (s.v.lengthSq() < 0.02) {
              s.sleep = true;
              s.r.x = Math.round(s.r.x / (Math.PI / 2)) * (Math.PI / 2) + rand(-0.2, 0.2);
              s.r.z = Math.round(s.r.z / (Math.PI / 2)) * (Math.PI / 2) + rand(-0.2, 0.2);
            }
          }
          awake++;
        }
      }
      _q.setFromEuler(_e.set(s.r.x, s.r.y, s.r.z));
      _m.compose(s.p, _q, _s.setScalar(s.s));
      S.mesh.setMatrixAt(i, _m);
    }
    S.mesh.instanceMatrix.needsUpdate = true;
    S.awake = dt > 0 ? awake : 1; // written once at the start, then they fly
  }

  /**
   * Something goes through laminated glass: { uv:[u,v], ru, rv (radii in uv), grow (s) }. The sheet stays: its shader
   * cuts the hole, the glass round it is crushed and pushed in, and the fractures run out over the curved face,
   * packed at the hole and thinning out. It stays like that until repair().
   */
  pierce({ uv, ru, rv, grow = 0.16 }) {
    if (!this.pane?.fit || this.state === 'broken') return;
    this.heal();
    const [cu, cv] = uv, fit = this.pane.fit, n = fit.nrm.clone().normalize();
    this.sample ||= paneSampler(this.pane.mesh.geometry, n);
    // which side is the cabin
    const cabin = this.group.worldToLocal((this.taxi.bodyInner || this.taxi.root).localToWorld(new THREE.Vector3(0, 0.95, 0.2)));
    const inward = n.dot(_v.copy(cabin).sub(fit.c)) < 0 ? -1 : 1;
    this.pane.uniforms.uHole.value.set(cu, cv, ru, rv);
    const edge = (a) => 1 + 0.16 * Math.sin(3 * a + 1) + 0.1 * Math.sin(7 * a + 2.3) + 0.07 * Math.sin(13 * a + 0.7); // as in Glass.js
    const at = (a, f) => [cu + Math.cos(a) * ru * f * edge(a), cv + Math.sin(a) * rv * f * edge(a)];
    // ---- the fractures: uv polylines in (angle, distance in hole radii)
    const rays = [], R = 72, tracks = [];
    const wide = (f) => 0.00016 + 0.00055 * Math.exp(-(f - 1) * 1.3), seen = (f) => 0.12 + 0.8 * Math.exp(-(f - 1) * 0.62);
    const run = (a, f0, f1, wander) => {
      const pts = [], tr = [];
      let f = f0, da = 0;
      while (f < f1) {
        pts.push(at(a, f));
        tr.push([a, f]);
        da = da * 0.7 + rand(-1, 1) * wander; // it changes its mind
        a += da / Math.max(1, f * 0.8);
        f += 0.035 + 0.07 * f * Math.random();
      }
      if (pts.length > 1) rays.push({ pts, w: wide(f0), w1: wide(f1), a0: seen(f0), a1: seen(f1) * 0.5 });
      return tr;
    };
    for (let i = 0; i < R; i++) {
      const a = (i / R) * TAU + rand(-0.035, 0.035), far = 1.12 + 5.2 * Math.random() ** 2.4 + (i % 6 === 0 ? 1.2 : 0);
      const tr = run(a, 1, far, 0.05);
      tracks.push(tr);
      for (const [b, f] of tr) if (f > 1.1 && Math.random() < 0.13) run(b, f, f + rand(0.15, 0.9), 0.11);
    }
    // broken rings: short pieces from one fracture to its neighbour
    const angleAt = (tr, f) => { for (let k = 1; k < tr.length; k++) if (tr[k][1] >= f) return tr[k][0]; return null; };
    for (const [f, p] of [[1.04, 0.95], [1.09, 0.95], [1.15, 0.92], [1.22, 0.9], [1.31, 0.85], [1.42, 0.78], [1.56, 0.7], [1.74, 0.62], [1.98, 0.52], [2.3, 0.44], [2.75, 0.36], [3.4, 0.28], [4.3, 0.2]]) {
      for (let i = 0; i < R; i++) {
        const a = angleAt(tracks[i], f), b = angleAt(tracks[(i + 1) % R], f);
        if (a === null || Math.random() > p) continue;
        let e = b;
        for (let q = 2; e === null && q < 9; q++) e = angleAt(tracks[(i + q) % R], f);
        if (e === null) continue;
        if (e < a) e += TAU;
        if (e - a > 0.9) continue;
        const j = () => f * rand(0.97, 1.035);
        rays.push({ pts: [at(a, f), at(a + (e - a) * rand(0.3, 0.7), j()), at(e, f * rand(0.98, 1.02))], w: wide(f) * 0.8, w1: wide(f) * 0.7, a0: seen(f) * rand(0.2, 0.7), a1: seen(f) * rand(0.1, 0.6) });
      }
    }
    // the milky crush right at the lip
    for (let i = 0; i < 1500; i++) {
      const f = 1 + 0.42 * Math.random() ** 1.8, a = rand(0, TAU), b = a + rand(-0.05, 0.05), k = f + rand(-0.05, 0.05);
      rays.push({ pts: [at(a, f), at(b, Math.max(1, k))], w: 0.00022, w1: 0.0001, a0: 1.5 * (1.46 - f), a1: 0.8 * (1.46 - f) });
    }
    rays.sort((p, q) => Math.hypot((p.pts[0][0] - cu) / ru, (p.pts[0][1] - cv) / rv) - Math.hypot((q.pts[0][0] - cu) / ru, (q.pts[0][1] - cv) / rv));
    this.impacts.push({ cx: cu, cy: cv, rays, strength: 1 });
    this.state = 'cracked';
    const { g: net } = this._ribbons(rays), total = net.attributes.position.count;
    const add = (g, mat, order) => {
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = order;
      m.frustumCulled = false;
      this.group.add(m);
      (this.crush ||= []).push(m);
    };
    add(net, this.crackMat, 7);
    net.setDrawRange(0, 0);
    animate(grow, (k) => net.setDrawRange(0, Math.floor((total * k) / 6) * 6)).then(() => net.setDrawRange(0, total));
    // ---- the lip: small tilted splinters pushed into the cabin, green along their broken edge
    const LIP = [1, 1.05, 1.12, 1.21], S = 96, glass = [], lines = [], row = [];
    const P = (i, k) => (row[i % S] ||= [])[k];
    for (let i = 0; i < S; i++) for (let k = 0; k < LIP.length; k++) {
      const a = (i / S) * TAU + rand(-0.025, 0.025), [u, v] = at(a, LIP[k] + (k ? rand(-0.02, 0.02) : 0)), p = new THREE.Vector3(), m = new THREE.Vector3();
      if (!this.sample(u, v, p, m)) { (row[i] ||= [])[k] = null; continue; }
      p.addScaledVector(m, inward * (0.022 * ((LIP.length - 1 - k) / (LIP.length - 1)) ** 1.6 * rand(0.5, 1.4)));
      (row[i] ||= [])[k] = { p, m };
    }
    const nn = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (let i = 0; i < S; i++) for (let k = 0; k + 1 < LIP.length; k++) {
      const q = [P(i, k), P(i, k + 1), P(i + 1, k + 1), P(i + 1, k)];
      if (q.some((x) => !x) || (k === 0 && Math.random() < 0.3)) continue; // some fell out
      const c = q.map((x) => x.p.clone().addScaledVector(x.m, rand(-0.0025, 0.0025) * (LIP.length - 1 - k)));
      nn.crossVectors(e1.subVectors(c[1], c[0]), e2.subVectors(c[3], c[0])).normalize();
      for (const t of [0, 1, 2, 0, 2, 3]) glass.push(c[t].x, c[t].y, c[t].z);
      const N3 = [nn.clone(), nn.clone()];
      for (let e = 0; e < 4; e++) lines.push({ P: [c[e], c[(e + 1) % 4]], N: N3, w0: rand(0.0002, 0.0007), w1: rand(0.0002, 0.0005), a0: e === 3 && k === 0 ? 0.9 : rand(0.04, 0.4), a1: rand(0.04, 0.4) });
    }
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.Float32BufferAttribute(glass, 3));
    sheet.computeVertexNormals();
    add(sheet, (this.lipMat ||= paintedMaterial({ color: 0x16211d, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, envReflect: 1.8, brush: 0, puddles: 0, name: 'glassLip' })), 6);
    add(lineGeometry(lines), this.crackMat, 8);
    audio.play('collision_thud', { object: this.group, volume: 1, rate: 0.9 });
    audio.play('coins', { object: this.group, volume: 0.9, rate: 1.7 });
    audio.play('scratch_glass', { object: this.group, volume: 1, rate: 2.2 });
    this.wind ||= audio.loop('amb_wind_trees', { object: this.group, volume: 0.2 });
    const { x, y, z } = (this.taxi.bodyInner || this.taxi.root).worldToLocal(this.group.localToWorld(uvToLocal(fit, cu, cv)));
    if (!this.shards) this._spawnShards({ count: 240, speed: 2.6, at: new THREE.Vector3(x, y, z), radius: 0.17 });
  }
  /** The hole and its fractures are gone. */
  heal() {
    this.pane?.uniforms?.uHole.value.set(0, 0, 0, 0);
    for (const m of this.crush || []) m.geometry.dispose(), m.removeFromParent();
    this.crush = null;
  }

  /** Blood dragged over the jagged rim (photo blood decals through the render module when present). */
  smear(world, dir = null, bl = null) {
    try {
      bl?.spray?.(world, dir || new THREE.Vector3(0, -1, 0), settings.get('gore') === 'reduced' ? 0.35 : 0.8);
      bl?.drip?.(world, 0.6);
    } catch (e) { /* optional */ }
  }

  _weather() {
    // wind (and rain, when it rains) comes in through the hole
    this.wind = audio.loop('amb_wind_trees', { object: this.group, volume: 0.35 });
    this.anchor = new THREE.Object3D();
    const f = paneFrame(this.taxi, this.id);
    this.anchor.position.copy(toBody(this.taxi, f.center.clone().addScaledVector(f.up, f.h * 0.45), new THREE.Vector3()));
    (this.taxi.bodyInner || this.taxi.root).add(this.anchor);
    try {
      this.drips = particles.emit('drips', { object: this.anchor, radius: Math.max(0.15, f.w * 0.4), height: 0.9, intensity: 0 });
    } catch (e) {
      this.drips = null;
    }
  }

  step(dt) {
    if (this.state !== 'broken' && this.pane?.mesh) this._follow();
    this._tink = Math.max(0, this._tink - dt * 20);
    if (this.shards && this.shards.awake !== 0) this._writeShards(dt);
    if (this.drips) this.drips.setIntensity((GLOBAL_UNIFORMS.uRain?.value ?? 0) > 0.12 ? 1 : 0);
    // the wind rises and falls with the car's speed
    if (this.wind) this.wind.setVolume(0.15 + clamp((this.taxi.speedKmh || 0) / 80, 0, 1) * 0.5, 0.3);
  }

  /** Whole again (a new night). */
  repair() {
    this.heal();
    if (this.pane?.mesh) this.pane.mesh.visible = true;
    this.wind?.stop(0.5);
    this.drips?.dispose();
    this.anchor?.removeFromParent();
    if (this.shards) {
      this.shards.mesh.removeFromParent();
      this.shards = null;
    }
    for (const m of this.crackMeshes) m.geometry.dispose();
    this.rim?.geometry.dispose();
    this.group.removeFromParent();
    this.crackMat.dispose();
    this.rimMat.dispose();
    this.lipMat?.dispose();
    const reg = REGISTRY.get(this.taxi);
    if (reg?.get(this.id) === this) reg.delete(this.id);
    this.dispose();
  }
}

/** The PaneBreak for a taxi pane (created on first use). */
export function breakPane(taxi, id) {
  let reg = REGISTRY.get(taxi);
  if (!reg) REGISTRY.set(taxi, (reg = new Map()));
  let b = reg.get(id);
  if (!b || b.disposed) reg.set(id, (b = new PaneBreak(taxi, id)));
  return b;
}
/** Is a pane broken right now? */
export function isPaneBroken(taxi, id) {
  return REGISTRY.get(taxi)?.get(id)?.state === 'broken';
}
/** Repair every broken / cracked pane of a taxi (new night). */
export function repairAllPanes(taxi) {
  const reg = taxi && REGISTRY.get(taxi);
  if (!reg) return;
  for (const b of [...reg.values()]) b.repair();
  reg.clear();
}
