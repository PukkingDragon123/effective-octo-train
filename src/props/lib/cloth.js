// Things that hang and move: rags on a line, curtains, the three-coloured cloth round trees and posts, garlands.
//
// Borrowed from the owner's own game "special-telegram" (reuse approved by the owner): the verlet step (HoseRope,
// src/modules/water/taps.ts) and the wind terms (WindCloth, src/modules/world/realprops-market.ts).
//
// One ClothSim moves one mesh. Its particles are vertices of the mesh itself (cloth grids) or loose points in the same
// array (the thread of a garland); buds, petals and frayed ends are carried along afterwards.
//
// Cheap by design: a set costs one distance test per frame unless it is near (SIM_DIST), on screen and something moves
// it - a gust, somebody brushing past, a car going by, its own swing. It falls asleep in the pose it came to rest in.
// At most MAX_ACTIVE sets are stepped, at a fixed 30 Hz. No allocation per frame.
//
// Usage inside a prop builder:   hangCloth(k, mat('cloth_static'), w, L, { p, r, color, ... })
// (same placement / colour / weathering options as Kit.add, plus nu, nv, pin, wind, back).
// Tied cloth and garlands: lib/drape.js. The world calls updateCloth(dt) once a frame.
import * as THREE from 'three';
import { GLOBAL_UNIFORMS } from '../../render/index.js';
import { Kit, makeMatrix } from './kit.js';

const SIM_DIST = 12; // metres from the camera to the cloth's centre
const MAX_ACTIVE = 8; // sets stepped per frame
const STEP = 1 / 30;
const ITER = 3;
const DAMP = 0.965;
const REST_PULL = 0.008; // shape memory: keeps the hand-made folds and stops strips wandering
const G = 9.81;
const CALM = 0.00012; // metres per step under which a set counts as still
const BODY_R = 0.26; // the player, as a post under the camera

const registry = new Set();
let acc = 0;
let frame = 0; // updateCloth calls: cloth not drawn for a few frames (offscreen, culled) is not stepped

const _v = new THREE.Vector3();

/**
 * spec (shared by all copies of a prop, never written): { n, R, N0, inv, ids, ca, cl, cw, tv, tl (particle, pin, reach), grids: [{start, nu, nv, sgn}], plane, strips,
 *   segs: {a, b, d}, skin: {v, s, t, o, n}, fringe: {v, a, b, c, d, t, e}, cols: [...], first (moving vertex), pull, wind, free, center, seed }
 */
export class ClothSim {
  constructor(mesh, spec) {
    this.mesh = mesh;
    this.s = spec;
    this.P = mesh.geometry.attributes.position.array;
    this.N = mesh.geometry.attributes.normal.array;
    this.O = null; // allocated when it first moves
    this.phase = ((spec.seed * 0.6180339) % 1) * 40;
    this.hide = spec.hide ?? 50;
    this.attached = false;
    this.idle = 0;
    this.seen = -10;
    this.awake = false;
    this.calm = 0;
    this.last = new Float32Array(16);
    this.c0 = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.known = false;
    this.near = false; // drawn and within reach of the simulation
    this.at = new THREE.Vector3(); // its centre in the world
    this.range = { start: (spec.first ?? 0) * 3, count: (spec.n - (spec.first ?? 0)) * 3 }; // what stands still comes first
    mesh.name = 'cloth';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.noMerge = true;
    mesh.userData.cloth = true;
    for (const a of ['position', 'normal']) mesh.geometry.attributes[a].setUsage(THREE.DynamicDrawUsage);
    mesh.onBeforeRender = () => {
      this.seen = frame;
    };
    registry.add(this);
  }

  /** One fixed step in mesh-local space. gL: gravity, wL: wind and pushes (local accel), t: time. Returns the longest move. */
  step(h, t, gL, wL, push, gust, flutterK, body, flat) {
    const s = this.s, P = this.P, O = this.O, R = s.R, N0 = s.N0, inv = s.inv, ids = s.ids, n = ids.length, pulls = s.pulls, damp = s.damp ?? DAMP;
    const hh = h * h;
    let far = 0, pull = s.pull ?? REST_PULL;
    for (let q = 0; q < n; q++) {
      const o = ids[q] * 3;
      if (pulls) pull = pulls[ids[q]]; // (while it is being hung, lib/drape.js)
      const wph = R[o] * 0.9 + R[o + 2] * 0.7 + R[o + 1] * 2.2 + this.phase;
      // slow gust (travels across the world) + flutter waves running down the cloth
      const sway = gust * (0.55 + 0.45 * Math.sin(t * 2.3 + wph));
      const flut = gust * (Math.sin(t * 4.1 + wph * 2.3) * 0.7 + Math.sin(t * 1.7 + wph * 1.3) * 0.3) * flutterK;
      const px = P[o], py = P[o + 1], pz = P[o + 2];
      const vx = (px - O[o]) * damp, vy = (py - O[o + 1]) * damp, vz = (pz - O[o + 2]) * damp;
      P[o] = px + vx + (gL.x + wL.x * sway + push.x + N0[o] * flut) * hh + (R[o] - px) * pull;
      P[o + 1] = py + vy + (gL.y + wL.y * sway + push.y + N0[o + 1] * flut) * hh + (R[o + 1] - py) * pull;
      P[o + 2] = pz + vz + (gL.z + wL.z * sway + push.z + N0[o + 2] * flut) * hh + (R[o + 2] - pz) * pull;
      O[o] = px;
      O[o + 1] = py;
      O[o + 2] = pz;
    }
    const ca = s.ca, cl = s.cl, cw = s.cw, nc = cl.length;
    for (let it = s.iter ?? ITER; it > 0; it--) {
      for (let c = 0; c < nc; c++) {
        const a = ca[c * 2], b = ca[c * 2 + 1];
        const wa = inv[a], wb = inv[b], sw = wa + wb;
        if (!sw) continue;
        const oa = a * 3, ob = b * 3;
        const dx = P[ob] - P[oa], dy = P[ob + 1] - P[oa + 1], dz = P[ob + 2] - P[oa + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const k = ((d - cl[c]) / d) * cw[c] / sw;
        if (wa) {
          P[oa] += dx * k * wa;
          P[oa + 1] += dy * k * wa;
          P[oa + 2] += dz * k * wa;
        }
        if (wb) {
          P[ob] -= dx * k * wb;
          P[ob + 1] -= dy * k * wb;
          P[ob + 2] -= dz * k * wb;
        }
      }
    }
    // a thread does not stretch: never further from where it is tied than its own length
    if (s.tl) for (let c = 0; c < s.tl.length; c++) {
      const oa = s.tv[c * 2] * 3, ob = s.tv[c * 2 + 1] * 3, dx = P[oa] - P[ob], dy = P[oa + 1] - P[ob + 1], dz = P[oa + 2] - P[ob + 2], d2 = dx * dx + dy * dy + dz * dz, l = s.tl[c];
      if (d2 <= l * l) continue;
      const k = l / Math.sqrt(d2);
      P[oa] = P[ob] + dx * k;
      P[oa + 1] = P[ob + 1] + dy * k;
      P[oa + 2] = P[ob + 2] + dz * k;
    }
    // do not swing more than `back` metres behind the hanging plane (trunks, walls)
    if (s.plane) for (let q = 0; q < n; q++) {
      const v = ids[q], si = s.plane[v];
      if (si < 0) continue;
      const st = s.strips[si], o = v * 3;
      const d = (P[o] - st.origin.x) * st.normal.x + (P[o + 1] - st.origin.y) * st.normal.y + (P[o + 2] - st.origin.z) * st.normal.z;
      if (d < -st.back) {
        const k = -st.back - d;
        P[o] += st.normal.x * k;
        P[o + 1] += st.normal.y * k;
        P[o + 2] += st.normal.z * k;
      }
    }
    // what it hangs on, and who walks into it
    const cols = s.cols;
    for (let q = 0; q < n; q++) {
      const o = ids[q] * 3;
      let hit = false;
      const m = s.thick ? s.thick[ids[q]] : 0;
      if (cols) for (let c = 0; c < cols.length; c++) {
        const k = cols[c];
        if (P[o + 1] < k.y0 - m || P[o + 1] > k.y1 + m) continue;
        const dx = P[o] - k.x, dz = P[o + 2] - k.z;
        if (k.r) {
          const r = k.r + m, d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          const d = Math.sqrt(d2) || 1e-6;
          P[o] = k.x + (dx / d) * r;
          P[o + 2] = k.z + (dz / d) * r;
        } else { // a box: out through the nearest face, never through the bottom
          const ex = k.hx + m - Math.abs(dx), ez = k.hz + m - Math.abs(dz), ey = k.y1 + m - P[o + 1];
          if (ex <= 0 || ez <= 0) continue;
          if (ey < ex && ey < ez) P[o + 1] += ey;
          else if (ex < ez) P[o] += dx < 0 ? -ex : ex;
          else P[o + 2] += dz < 0 ? -ez : ez;
        }
        hit = true;
      }
      if (flat && P[o + 2] < m + 0.0012) { // lying on a table top (the mesh's own z = 0)
        P[o + 2] = m + 0.0012;
        hit = true;
      }
      if (hit) { // cloth on wood: it grips
        O[o] += (P[o] - O[o]) * 0.6;
        O[o + 1] += (P[o + 1] - O[o + 1]) * 0.6;
        O[o + 2] += (P[o + 2] - O[o + 2]) * 0.6;
      }
      if (body.r && P[o + 1] < body.y1 && P[o + 1] > body.y0) {
        const dx = P[o] - body.x, dz = P[o + 2] - body.z, r = body.r + m, d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          const d = Math.sqrt(d2) || 1e-6;
          P[o] = body.x + (dx / d) * r;
          P[o + 2] = body.z + (dz / d) * r;
        }
      }
      far = Math.max(far, Math.abs(P[o] - O[o]), Math.abs(P[o + 1] - O[o + 1]), Math.abs(P[o + 2] - O[o + 2]));
    }
    return far;
  }

  /** After the steps: grid normals, frayed ends, whatever hangs on a thread. */
  dress() {
    const s = this.s, P = this.P, N = this.N;
    for (const g of s.grids) gridNormals(P, N, g, g.sgn);
    const f = s.fringe;
    if (f) for (let i = 0; i < f.v.length; i++) {
      const a = f.a[i] * 3, b = f.b[i] * 3, c = f.c[i] * 3, d = f.d[i] * 3, o = f.v[i] * 3, t = f.t[i], e = f.e[i];
      for (let k = 0; k < 3; k++) {
        const q = P[a + k] + (P[b + k] - P[a + k]) * t;
        P[o + k] = q + (q - P[c + k] - (P[d + k] - P[c + k]) * t) * e;
        N[o + k] = N[a + k];
      }
    }
    const K = s.skin;
    if (!K) return;
    const { a, b, d } = s.segs, M = this.M || (this.M = new Float32Array(a.length * 9));
    for (let i = 0; i < a.length; i++) { // shortest turn from the rest direction to the present one
      const oa = a[i] * 3, ob = b[i] * 3, o = i * 9;
      let x = P[ob] - P[oa], y = P[ob + 1] - P[oa + 1], z = P[ob + 2] - P[oa + 2];
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      x *= l; y *= l; z *= l;
      const u = d[i * 3], v = d[i * 3 + 1], w = d[i * 3 + 2];
      const c = u * x + v * y + w * z, k = 1 / Math.max(1 + c, 0.02), cx = v * z - w * y, cy = w * x - u * z, cz = u * y - v * x;
      M[o] = c + k * cx * cx; M[o + 1] = k * cx * cy - cz; M[o + 2] = k * cx * cz + cy;
      M[o + 3] = k * cx * cy + cz; M[o + 4] = c + k * cy * cy; M[o + 5] = k * cy * cz - cx;
      M[o + 6] = k * cx * cz - cy; M[o + 7] = k * cy * cz + cx; M[o + 8] = c + k * cz * cz;
    }
    for (let i = 0; i < K.v.length; i++) {
      const j = K.s[i], m = j * 9, oa = a[j] * 3, ob = b[j] * 3, o = K.v[i] * 3, q = i * 3, t = K.t[i];
      const x = K.o[q], y = K.o[q + 1], z = K.o[q + 2], u = K.n[q], v = K.n[q + 1], w = K.n[q + 2];
      for (let k = 0; k < 3; k++) {
        const r = m + k * 3;
        P[o + k] = P[oa + k] + (P[ob + k] - P[oa + k]) * t + M[r] * x + M[r + 1] * y + M[r + 2] * z;
        N[o + k] = M[r] * u + M[r + 1] * v + M[r + 2] * w;
      }
    }
  }

  upload() {
    for (const k of ['position', 'normal']) {
      const a = this.mesh.geometry.attributes[k];
      if (!a.updateRanges.length) a.updateRanges.push(this.range);
      a.needsUpdate = true;
    }
  }
}

function gridNormals(P, N, s, sgn) {
  const row = s.nu + 1;
  for (let j = 0; j <= s.nv; j++) {
    const j0 = j > 0 ? j - 1 : j, j1 = j < s.nv ? j + 1 : j;
    for (let i = 0; i <= s.nu; i++) {
      const i0 = i > 0 ? i - 1 : i, i1 = i < s.nu ? i + 1 : i;
      const a = (s.start + j * row + i1) * 3, b = (s.start + j * row + i0) * 3;
      const c = (s.start + j1 * row + i) * 3, d = (s.start + j0 * row + i) * 3;
      const ux = P[a] - P[b], uy = P[a + 1] - P[b + 1], uz = P[a + 2] - P[b + 2];
      const vx = P[c] - P[d], vy = P[c + 1] - P[d + 1], vz = P[c + 2] - P[d + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = sgn / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      const o = (s.start + j * row + i) * 3;
      N[o] = nx * l;
      N[o + 1] = ny * l;
      N[o + 2] = nz * l;
    }
  }
}

/** Distance constraints of a grid of (nu+1) x (nv+1) particles from `start` on, top row first. link(a, b, stiffness) */
export function linkGrid(start, nu, nv, link) {
  const id = (i, j) => start + j * (nu + 1) + i;
  // top-down order converges fastest from the pins
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      if (j < nv) link(id(i, j), id(i, j + 1), 1);
      if (i < nu) link(id(i, j), id(i + 1, j), 1);
      if (i < nu && j < nv) {
        link(id(i, j), id(i + 1, j + 1), 0.6);
        link(id(i + 1, j), id(i, j + 1), 0.6);
      }
      if (j + 2 <= nv) link(id(i, j), id(i, j + 2), 0.25); // a little bending stiffness
    }
  }
}

/** Turns the lists a builder gathered into the typed arrays of a spec. links: [a, b, stiffness, ...], grids get their sign. */
export function makeSpec(geo, o) {
  const R = Float32Array.from(geo.attributes.position.array), N0 = Float32Array.from(geo.attributes.normal.array), n = R.length / 3;
  const m = o.links.length / 3, ca = new Uint32Array(m * 2), cl = new Float32Array(m), cw = new Float32Array(m), ids = [];
  for (let c = 0; c < m; c++) {
    const a = (ca[c * 2] = o.links[c * 3]) * 3, b = (ca[c * 2 + 1] = o.links[c * 3 + 1]) * 3;
    cl[c] = Math.hypot(R[a] - R[b], R[a + 1] - R[b + 1], R[a + 2] - R[b + 2]);
    cw[c] = o.links[c * 3 + 2];
  }
  for (let v = 0; v < n; v++) if (o.inv[v]) ids.push(v);
  // grid normals (central differences) instead of computeVertexNormals: same winding as built
  const T = new Float32Array(N0.length);
  for (const g of o.grids) {
    gridNormals(R, T, g, 1);
    const q = (g.start + Math.floor(((g.nv + 1) * (g.nu + 1)) / 2)) * 3;
    g.sgn = T[q] * N0[q] + T[q + 1] * N0[q + 1] + T[q + 2] * N0[q + 2] < 0 ? -1 : 1;
  }
  const { links, inv, tethers = [], ...rest } = o, tv = [], tl = [];
  for (let c = 0; c < tethers.length; c += 3) tv.push(tethers[c], tethers[c + 1]), tl.push(tethers[c + 2]);
  return { ...rest, tv: Uint32Array.from(tv), tl: Float32Array.from(tl), n, R, N0, inv: Float32Array.from(inv), ids: Uint32Array.from(ids), ca, cl, cw, center: geo.boundingSphere.center.clone() };
}

/** One prop's strips of one material: a single mesh whose vertices are the particles. */
class ClothSet {
  constructor(parent, material, detail) {
    this.parent = parent;
    this.material = material;
    this.detail = detail;
    this.k = new Kit(parent.seed + 7, {});
    this.k.weather = parent.weather;
    this.strips = []; // {start, nu, nv, pin, back, plane}
    this.wind = 1;
    this.hide = 0; // metres from the camera beyond which the cloth is not drawn
  }

  add(w, L, o) {
    const nu = o.nu ?? Math.max(1, Math.round(w / 0.12));
    const nv = o.nv ?? Math.max(3, Math.min(12, Math.round(L / 0.09)));
    const geo = new THREE.PlaneGeometry(w, L, nu, nv).translate(0, -L / 2, 0);
    // the strip is placed through the parent kit's current transform stack
    this.k.stack = [this.parent.matrix.clone()];
    const b = this.k.buckets.get(this.material);
    const start = b ? b.count : 0;
    this.k.add(this.material, geo, o);
    geo.dispose();
    // the plane the strip hangs in (top centre + facing), for the optional "back" limit
    const m = makeMatrix(o.p, o.r, null, new THREE.Matrix4()).premultiply(this.parent.matrix);
    const origin = new THREE.Vector3().setFromMatrixPosition(m);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(m);
    this.strips.push({ start, nu, nv, pin: o.pin || 'top', back: o.back ?? Infinity, origin, normal });
    if (o.wind != null) this.wind = o.wind;
    this.hide = Math.max(this.hide, o.hide ?? 50);
  }

  finish() {
    const geo = this.k.takeGeometry(this.material);
    if (!geo) return;
    // room to swing without being frustum-culled
    let maxL = 0;
    for (const s of this.strips) maxL = Math.max(maxL, s.nv * 0.1);
    geo.boundingSphere.radius += maxL * 0.6 + 0.1;
    const n = geo.attributes.position.count, inv = new Float32Array(n).fill(1), links = [];
    const plane = this.strips.some((s) => s.back !== Infinity) ? new Int16Array(n).fill(-1) : null;
    this.strips.forEach((s, si) => {
      for (let i = 0; i <= s.nu; i++) if (s.pin === 'top' || (s.pin === 'corners' && (i === 0 || i === s.nu)) || (s.pin === 'left' && i === 0) || (s.pin === 'right' && i === s.nu)) inv[s.start + i] = 0;
      if (s.back !== Infinity) plane.fill(si, s.start, s.start + (s.nu + 1) * (s.nv + 1));
      linkGrid(s.start, s.nu, s.nv, (a, b, w) => links.push(a, b, w));
    });
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.matrixAutoUpdate = false;
    new ClothSim(mesh, makeSpec(geo, { links, inv, grids: this.strips, strips: this.strips, plane, wind: this.wind, hide: this.hide, seed: this.parent.seed }));
    this.parent.objects.push({ object: mesh, detail: this.detail });
  }
}

function hiddenUp(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return true;
  return false;
}

/**
 * Add a hanging cloth strip (w wide, L long, hanging down from its top edge at o.p) to kit k.
 * o: Kit.add options (p, r, s ignored, color, w, uv, deform, colorFn) +
 *    nu/nv grid segments, pin 'top'|'corners'|'left'|'right', wind (0..1.5, per prop),
 *    back (metres it may swing behind its hanging plane; default unlimited),
 *    hide (draw distance in metres for this prop's cloth, default 50).
 */
export function hangCloth(k, material, w, L, o = {}) {
  const detail = !!(k.detail || o.detail);
  k.clothSets ??= new Map();
  const key = material.uuid + (detail ? ':d' : '');
  let set = k.clothSets.get(key);
  if (!set) {
    set = new ClothSet(k, material, detail);
    k.clothSets.set(key, set);
    (k.beforeBuild ??= []).push(() => set.finish());
  }
  set.add(w, L, { uv: 'keep', ...o, s: undefined });
  return k;
}

const _inv = new THREE.Matrix4();
const _m3 = new THREE.Matrix3();
const _gL = new THREE.Vector3();
const _wL = new THREE.Vector3();
const _push = new THREE.Vector3();
const _c = new THREE.Vector3();
const _camV = new THREE.Vector3();
const _camO = new THREE.Vector3(NaN, 0, 0);
const _body = { x: 0, z: 0, y0: 0, y1: 0, r: 0 };
const _cand = [];
// somebody or something rushing past: a few at once, each fades in half a second
const stirs = Array.from({ length: 4 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: 1, t: 0 }));
let nextStir = 0;

/** Is there hanging cloth (being drawn, near the camera) within r of p? A few distances: cheap enough to ask often. */
export function clothNear(p, r) {
  for (const s of registry) if (s.near && !s.s.free && s.at.distanceToSquared(p) < r * r) return true;
  return false;
}

/** Air (or a hand) moving cloth near a world position: v = its velocity in m/s, r = reach in metres. Not what is carried itself. */
export function stirCloth(p, v, r = 1.5) {
  const s = stirs[nextStir++ % stirs.length];
  s.p.copy(p);
  s.v.copy(v);
  s.r = r;
  s.t = 0.5;
}

/** Step the cloth near the camera. Call once a frame (the world does). */
export function updateCloth(dt, camPos = GLOBAL_UNIFORMS.uCameraPos.value) {
  if (!registry.size) return;
  frame++;
  acc = Math.min(acc + Math.min(dt, 0.1), STEP * 2);
  if (acc < STEP) return;
  let steps = 0;
  while (acc >= STEP && steps < 2) {
    acc -= STEP;
    steps++;
  }
  const el = steps * STEP;
  // how fast the camera goes: on foot it brushes past, in the car it drags the air along
  _camV.subVectors(camPos, _camO).divideScalar(Math.max(el, dt));
  if (!(_camV.lengthSq() < 60 * 60)) _camV.set(0, 0, 0); // first call, or the player was put somewhere else
  _camO.copy(camPos);
  const speed = _camV.length();
  for (const s of stirs) s.t -= el;
  const t = GLOBAL_UNIFORMS.uTime.value;
  const wd = GLOBAL_UNIFORMS.uWindDir.value;
  const ws = Math.max(0.18, Math.min(1.2, GLOBAL_UNIFORMS.uWindStrength.value));
  _cand.length = 0;
  for (const s of registry) {
    const mesh = s.mesh;
    if (!mesh.parent) {
      // never placed, or removed from the scene: forget it after a while
      s.near = false;
      if (++s.idle > (s.attached ? 30 : 1800)) registry.delete(s);
      continue;
    }
    s.attached = true;
    s.idle = 0;
    _c.copy(s.s.center).applyMatrix4(mesh.matrixWorld);
    const d2 = _c.distanceToSquared(camPos);
    // small cloth is sub-pixel in the fog long before this: skip its draw call
    mesh.visible = d2 < s.hide * s.hide;
    s.at.copy(_c);
    s.near = d2 < SIM_DIST * SIM_DIST && frame - s.seen <= 3;
    if (!s.near) {
      s.known = false;
      continue;
    }
    s.d2 = d2;
    const wx = _c.x + _c.z * 0.7;
    // the wind comes in gusts with still air between them
    const g = Math.sin(t * 0.37 + wx * 0.05 + s.phase) * 0.62 + Math.sin(t * 0.23 + s.phase * 1.7) * 0.38 + Math.max(0, ws - 0.45) * 1.2;
    s.gust = Math.max(0, Math.min(1, (g - 0.12) * 1.8));
    s.push = 0;
    let wake = s.gust > 0.02;
    if (speed > 3 && d2 < 64 && !s.s.free) {
      s.push = 1 - Math.sqrt(d2) / 8;
      wake = true;
    }
    if (d2 < 2.2 && speed > 0.05) wake = true;
    if (!s.s.free) for (const q of stirs) if (q.t > 0 && q.p.distanceToSquared(_c) < q.r * q.r) wake = true;
    // carried about, or tied to something that moves
    const e = mesh.matrixWorld.elements, l = s.last;
    let moved = 0;
    for (let i = 0; i < 16; i++) {
      moved += Math.abs(e[i] - l[i]);
      l[i] = e[i];
    }
    if (moved > 1e-4) wake = true;
    if (wake) {
      s.calm = 0;
      s.awake = true;
    }
    if (s.awake) _cand.push(s);
  }
  if (!_cand.length) return;
  if (_cand.length > MAX_ACTIVE) {
    _cand.sort((a, b) => a.d2 - b.d2);
    _cand.length = MAX_ACTIVE;
  }
  for (const s of _cand) {
    const S = s.s;
    if (hiddenUp(s.mesh)) continue;
    if (!s.O) s.O = Float32Array.from(s.P);
    // world gravity / wind into mesh-local space (props can be rotated / scaled)
    _inv.copy(s.mesh.matrixWorld).invert();
    _m3.setFromMatrix4(_inv);
    _gL.set(0, -G, 0);
    _c.copy(S.center).applyMatrix4(s.mesh.matrixWorld);
    if (S.free) { // it lags behind whatever carries it
      if (s.known && _v.subVectors(_c, s.c0).lengthSq() < 2) {
        _v.divideScalar(el);
        s.vel.sub(_v).divideScalar(el).clampLength(0, 16);
        _gL.addScaledVector(s.vel, 0.7);
        s.vel.copy(_v);
      } else s.vel.set(0, 0, 0);
      s.c0.copy(_c);
      s.known = true;
    }
    const flat = S.flat && _v.copy(_gL).applyMatrix3(_m3).z < -G * 0.6;
    _gL.applyMatrix3(_m3);
    const wk = ws * (S.wind ?? 1);
    _wL.set(wd.x * 5.5 * wk, 0, wd.y * 5.5 * wk).applyMatrix3(_m3);
    _push.set(0, 0, 0);
    if (s.push) _push.addScaledVector(_camV, s.push * s.push * 0.9);
    if (!S.free) for (const q of stirs) if (q.t > 0) {
      const f = 1 - _c.distanceTo(q.p) / q.r;
      if (f > 0) _push.addScaledVector(q.v, f * q.t * 6);
    }
    _push.clampLength(0, 26).applyMatrix3(_m3);
    _body.r = 0;
    if (s.d2 < 4 && speed < 7 && !S.free) {
      const k = 1 / s.mesh.matrixWorld.getMaxScaleOnAxis();
      _v.copy(camPos).applyMatrix4(_inv);
      _body.x = _v.x;
      _body.z = _v.z;
      _body.y0 = _v.y - 1.6 * k;
      _body.y1 = _v.y + 0.12 * k;
      _body.r = BODY_R * k;
    }
    let far = 0;
    const fl = 2.4 * wk * (flat ? 0.1 : 1);
    if (flat) _wL.multiplyScalar(0.1);
    for (let i = 0; i < steps; i++) far = Math.max(far, s.step(STEP, t - (steps - 1 - i) * STEP, _gL, _wL, _push, s.gust, fl, _body, flat));
    if (!(far < 1)) { // a bad frame must not leave it in pieces: back to rest
      s.P.set(S.R);
      s.O.set(S.R);
    }
    s.dress();
    s.upload();
    s.calm = far < CALM ? s.calm + el : 0;
    if (s.calm > 0.5) s.awake = false;
  }
}

/** Number of registered / last-active cloth sets (debug). */
export function clothStats() {
  let awake = 0;
  for (const s of registry) if (s.awake) awake++;
  return { sets: registry.size, active: _cand.length, awake };
}
