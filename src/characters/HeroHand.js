// A hand on its own (no body): the scanned hand of the characters (glb/handpack.js) with 20 finger
// bones, in the frame of the older HandRig so it can take its place on the loading screen and in the
// horde: palm length 1, wrist at the origin, fingers +Y, palm +Z, thumb +X (a right hand; side 'L' mirrors).
//
//   await loadHandPack();
//   const h = new HeroHand({ shape: HAND_SHAPES.woman, material: heroSkinMaterial({ tone: [...] }) });
//   h.setCurl({ i, m, r, p, t }, speed); h.spreadT; h.wristBend; h.setPose(h.pinch(point)); h.update(dt)
//   heroHandPose(shape, curls) -> static BufferGeometry (InstancedMesh)
import * as THREE from 'three';
import { HANDS, HAND_REF, handPositions, loadHandPack } from './glb/handpack.js';
import { flexAxis } from './glb/grip.js';

export { loadHandPack };
const PALM = 0.0982; // wrist -> middle knuckle of the pack, metres
const FN = ['thumb', 'index', 'middle', 'ring', 'pinky'], FK = ['t', 'i', 'm', 'r', 'p'];
const smooth01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/** Builds of hand: relief k (veins, tendons, knuckles of the scan), thickness and length of the fingers, palm, nails. */
export const HAND_SHAPES = {
  man: { k: 1, thin: 1, long: 1, palm: 1, wrist: 1, nail: 0 },
  woman: { k: 0.72, thin: 0.8, long: 1.13, palm: 0.88, wrist: 0.82, nail: 0.055 },
  old: { k: 1.2, thin: 0.84, long: 1.06, palm: 0.93, wrist: 0.8, nail: 0.035 },
  child: { k: 0.4, thin: 1.02, long: 0.9, palm: 0.98, wrist: 0.92, nail: 0 },
};

// model space of the pack (a left hand in T-pose) -> rig frame: a reflection, so triangles flip
const toRig = (x, y, z, o) => [(z - o[2]) / PALM, (x - o[0]) / PALM, -(y - o[1]) / PALM];
const axisToRig = (v) => new THREE.Vector3(-v.z, -v.x, v.y);

function build(shape, level) {
  const { meta, d } = HANDS, n = level ? meta.n1 : meta.n0, nr = level ? meta.nr1 : meta.nr0;
  const S = { ...HAND_SHAPES.man, ...shape };
  const P0 = handPositions((i, a) => d.lin[i * 3 + a], S.k, level, false);
  const W0 = [d.joints[3], d.joints[4], d.joints[5]];
  const nb = meta.bones.length;
  const J = [], par = meta.parent;
  for (let b = 0; b < nb; b++) J.push(new THREE.Vector3(...toRig(d.joints[b * 3], d.joints[b * 3 + 1], d.joints[b * 3 + 2], W0)));
  // ---- proportions: lengthen and thin each phalanx about its own bone
  const dir = J.map(() => new THREE.Vector3(0, 1, 0)), J2 = J.map((v) => v.clone());
  for (let b = 2; b < nb; b++) {
    const leaf = (b - 2) % 4 === 3, first = (b - 2) % 4 === 0;
    if (!leaf) dir[b].subVectors(J[b + 1], J[b]).normalize(); else dir[b].copy(dir[b - 1]);
    if (first) J2[b].set(J[b].x * S.palm, J[b].y, J[b].z * S.palm);
    else J2[b].copy(J2[b - 1]).addScaledVector(dir[b - 1], J[b].distanceTo(J[b - 1]) * S.long);
  }
  const pos = new Float32Array(n * 3), v = new THREE.Vector3(), q = new THREE.Vector3(), a = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = toRig(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2], W0);
    v.set(0, 0, 0);
    let W = 0;
    for (let k = 0; k < 4; k++) {
      const w = d.sw[i * 4 + k], b = d.si[i * 4 + k]; // weights are per welded vertex
      if (!w) continue;
      q.set(p[0], p[1], p[2]).sub(J[b]);
      if (b === 0) q.set(q.x * S.wrist, q.y, q.z * S.wrist).add(J2[b]);
      else if (b === 1) {
        const t = clamp(p[1] * 2.5, 0, 1), e = S.wrist + (S.palm - S.wrist) * t;
        q.set(q.x * e, q.y, q.z * (e * 0.5 + 0.5)).add(J2[b]);
      } else {
        const h = q.dot(dir[b]);
        a.copy(dir[b]).multiplyScalar(h);
        q.sub(a).multiplyScalar(S.thin).addScaledVector(dir[b], h * S.long).add(J2[b]);
      }
      v.addScaledVector(q, w);
      W += w;
    }
    if (W) v.multiplyScalar(1 / W); else v.set(...p);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  // ---- nails grown past the fingertip
  if (S.nail && d.nail) for (let f = 0; f < 5; f++) {
    const b = 2 + f * 4 + 2, list = [];
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) if (d.nail[i]) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (d.sw[i * 4 + k] > d.sw[i * 4 + best]) best = k;
      if (Math.floor((d.si[i * 4 + best] - 2) / 4) !== f) continue;
      const h = (pos[i * 3] - J2[b].x) * dir[b].x + (pos[i * 3 + 1] - J2[b].y) * dir[b].y + (pos[i * 3 + 2] - J2[b].z) * dir[b].z;
      list.push([i, h]);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    if (!list.length) continue;
    // the plate's own frame: out of the finger (N), across the nail (A). The free edge grows as an oval, its
    // sides stay in the nail fold, so nothing tears where the nail meets the skin
    const N = new THREE.Vector3(), A = new THREE.Vector3(), q = new THREE.Vector3();
    for (const [i, h] of list) N.add(q.fromArray(pos, i * 3).sub(J2[b]).addScaledVector(dir[b], -h));
    N.normalize();
    A.crossVectors(dir[b], N).normalize();
    let half = 1e-5;
    for (const [i] of list) half = Math.max(half, Math.abs(q.fromArray(pos, i * 3).sub(J2[b]).dot(A)));
    for (const [i, h] of list) {
      const x = clamp(q.fromArray(pos, i * 3).sub(J2[b]).dot(A) / half, -1, 1);
      const t = clamp((h - lo) / Math.max(1e-5, hi - lo), 0, 1), oval = Math.sqrt(1 - x * x) ** 1.3;
      const e = clamp((t - 0.2) / 0.8, 0, 1) ** 1.6 * oval * S.nail * (f === 0 ? 1.2 : 1);
      q.fromArray(pos, i * 3).addScaledVector(dir[b], e).addScaledVector(N, -e * 0.12).addScaledVector(A, -x * half * 0.12 * t);
      pos.set([q.x, q.y, q.z], i * 3);
    }
  }
  // ---- triangles (reflected), a longer forearm grown from the open rim
  const T = level ? d.tris1 : d.tris0;
  const idx = [];
  for (let t = 0; t < T.length; t += 3) idx.push(T[t], T[t + 2], T[t + 1]);
  const X = [], N0 = nr;
  for (let i = 0; i < nr; i++) X.push([pos[d.weld[i] * 3], pos[d.weld[i] * 3 + 1], pos[d.weld[i] * 3 + 2], d.uvf[i * 2], d.uvf[i * 2 + 1], 0]);
  const wid = Array.from(d.weld.subarray(0, nr));
  const edges = new Map();
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const i = idx[t + e], j = idx[t + ((e + 1) % 3)], k = wid[i] < wid[j] ? `${wid[i]},${wid[j]}` : `${wid[j]},${wid[i]}`;
    edges.set(k, edges.has(k) ? null : [i, j]);
  }
  const rim = [...edges.values()].filter((e) => e && X[e[0]][1] < -0.9 && X[e[1]][1] < -0.9);
  if (S.arm !== 0) {
    const c = [0, 0];
    for (const [i] of rim) { c[0] += X[i][0] / rim.length; c[1] += X[i][2] / rim.length; }
    // a forearm (fullest a third of the way up, narrow at the elbow); when longer than one, the arm bends at the
    // elbow and the upper arm goes down and back, out of the light
    const len = S.arm ?? 2.2, EL = 1.75, rings = len > EL ? 20 : 7;
    const yr = rim.reduce((q, [i]) => q + X[i][1] / rim.length, 0);
    const prof = (L) => 1 + 0.3 * Math.sin(Math.PI * clamp(L / EL, 0, 1)) ** 0.8 + 0.06 * clamp(L / EL, 0, 1) + 0.3 * smooth01((L - EL) / 1.2);
    let nw = n, cy = yr, cz = c[1];
    const base = new Map();
    let ring = new Map();
    for (const e of rim) for (const i of e) { ring.set(wid[i], i); base.set(wid[i], [X[i][0] - c[0], X[i][1] - yr, X[i][2] - c[1], X[i][3], X[i][4]]); }
    let L0 = 0;
    for (let s = 1; s <= rings; s++) {
      const L = (len * s) / rings, th = 0.95 * smooth01((L - EL + 0.35) / 0.7), g = prof(L), next = new Map();
      cy -= Math.cos(th) * (L - L0);
      cz += Math.sin(th) * (L - L0);
      L0 = L;
      const keepY = Math.max(0, 1 - s * 0.35);
      for (const key of ring.keys()) {
        const b = base.get(key), dz = b[2] * g;
        // the ring turns with the arm
        X.push([c[0] + b[0] * g, cy + b[1] * keepY + dz * Math.sin(th), cz + dz * Math.cos(th), b[3], b[4], 1]);
        wid.push(nw++);
        next.set(key, X.length - 1);
      }
      for (const e of rim) {
        const ka = wid[e[0]], kb = wid[e[1]];
        const a0 = ring.get(ka), b0 = ring.get(kb), a1 = next.get(ka), b1 = next.get(kb);
        idx.push(b0, a0, a1, b0, a1, b1);
      }
      ring = next;
    }
  }
  // ---- attributes
  const M = X.length, posA = new Float32Array(M * 3), uvA = new Float32Array(M * 2), hf = new Float32Array(M * 2), si = new Uint16Array(M * 4), sw = new Float32Array(M * 4);
  const nrm = new Map();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    A.fromArray(X[idx[t]]); B.fromArray(X[idx[t + 1]]).sub(A); C.fromArray(X[idx[t + 2]]).sub(A);
    B.cross(C);
    for (let e = 0; e < 3; e++) {
      const k = wid[idx[t + e]];
      let nn = nrm.get(k);
      if (!nn) nrm.set(k, (nn = new THREE.Vector3()));
      nn.add(B);
    }
  }
  const norA = new Float32Array(M * 3);
  for (let i = 0; i < M; i++) {
    posA.set(X[i].slice(0, 3), i * 3);
    uvA[i * 2] = X[i][3];
    uvA[i * 2 + 1] = X[i][4];
    const nn = nrm.get(wid[i]);
    if (nn) { A.copy(nn).normalize(); norA.set([A.x, A.y, A.z], i * 3); }
    hf[i * 2] = i < N0 && d.nail ? d.nail[d.weld[i]] : 0;
    hf[i * 2 + 1] = X[i][5];
    if (i < N0) for (let k = 0; k < 4; k++) { si[i * 4 + k] = d.si[d.weld[i] * 4 + k]; sw[i * 4 + k] = d.sw[d.weld[i] * 4 + k] / 255; }
    else sw[i * 4] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(posA, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(norA, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvA, 2));
  g.setAttribute('aHand', new THREE.BufferAttribute(hf, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return { geo: g, J: J2, dir, par };
}
const _built = new Map();
const built = (shape, level) => {
  const k = JSON.stringify(shape) + level;
  if (!_built.has(k)) _built.set(k, build(shape, level));
  return _built.get(k);
};

/** radii of the finger pads in rig units, for contacts */
const PAD = { index: 0.072, middle: 0.072, ring: 0.068, pinky: 0.057, thumb: 0.09 };
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _Z = new THREE.Vector3(0, 0, 1), _X = new THREE.Vector3(1, 0, 0);

export class HeroHand {
  constructor({ shape = HAND_SHAPES.man, level = 1, side = 'R', material, twitch = 0 } = {}) {
    const b = built(shape, level);
    this.shape = shape;
    this.J = b.J;
    this.dir = b.dir;
    this.bones = b.J.map((p, i) => {
      const o = new THREE.Bone();
      const pi = b.par[i];
      o.position.copy(p);
      if (pi >= 0) o.position.sub(b.J[pi]);
      return o;
    });
    b.par.forEach((p, i) => p >= 0 && this.bones[p].add(this.bones[i]));
    this.mesh = new THREE.SkinnedMesh(b.geo, material || heroSkinMaterial());
    this.mesh.add(this.bones[0]);
    const inv = b.J.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    this.mesh.bind(new THREE.Skeleton(this.bones, inv), new THREE.Matrix4());
    this.mesh.frustumCulled = false;
    if (side === 'L') this.mesh.scale.x = -1;
    this.b = { arm: this.bones[0], wrist: this.bones[1] };
    this.flex = {};
    for (const f of FN) this.flex[f] = axisToRig(flexAxis(f, 'L')).normalize();
    this.curl = { i: 0, m: 0, r: 0, p: 0, t: 0 };
    this.curlT = { ...this.curl };
    this.lag = { ...this.curl };
    this.spread = this.spreadT = 0;
    this.wristBend = this.wristTwist = 0;
    this.speed = 4;
    this.twitch = twitch;
    this.t = 0;
    /** contact pose: { f: [Quaternion x3], ... } with a weight per finger (poseW), over the curls */
    this.pose = null;
    this.poseW = { i: 0, m: 0, r: 0, p: 0, t: 0 };
    this.poseT = { ...this.poseW };
  }

  setCurl(c, speed = 4) {
    this.speed = speed;
    if (typeof c === 'number') for (const k of FK) this.curlT[k] = c;
    else Object.assign(this.curlT, c);
  }

  /** rest-frame rotations of one finger for a curl c (1 = closed onto the palm) */
  _curlQ(f, c, e, spread, out) {
    const ax = this.flex[f];
    if (f === 'thumb') {
      out[0].setFromAxisAngle(ax, 0.1 + c * 0.3).premultiply(_q.setFromAxisAngle(_v.set(0, -1, 0), 0.12 + c * 0.55));
      out[1].setFromAxisAngle(ax, 0.1 + Math.max(0, e) * 0.55);
      out[2].setFromAxisAngle(ax, 0.12 + (e > 0 ? e * 0.85 : e * 0.4));
      return out;
    }
    const j = FN.indexOf(f) - 1; // 0 index .. 3 pinky
    out[0].setFromAxisAngle(ax, c * 1.32).premultiply(_q.setFromAxisAngle(_Z, (j - 1.2) * (0.062 * spread - 0.035 * Math.max(0, c))));
    out[1].setFromAxisAngle(ax, 0.12 + (e > 0 ? e * 1.6 : e * 0.25));
    out[2].setFromAxisAngle(ax, 0.08 + (e > 0 ? e * 0.95 : e * 0.3));
    return out;
  }

  /** joint positions of a finger (knuckle .. tip) for its three rotations */
  chain(f, D) {
    const b = 2 + FN.indexOf(f) * 4, P = [this.J[b].clone()], acc = new THREE.Quaternion();
    for (let k = 0; k < 3; k++) {
      acc.multiply(D[k]);
      P.push(_v.copy(this.J[b + k + 1]).sub(this.J[b + k]).applyQuaternion(acc).add(P[k]).clone());
    }
    return { P, q: acc };
  }

  /**
   * Hold something thin between the pads of the thumb and the first two fingers: solves their joints so
   * the pads close on the line through C (rig frame) along U, radius r, from both sides. Ring and little
   * finger stay loosely curled. Returns a pose for setPose().
   */
  pinch(C, U, r, fingers = ['index', 'middle']) {
    U = U.clone().normalize();
    const thin = this.shape.thin ?? 1, pose = {};
    const pad = (f, D) => {
      const { P, q } = this.chain(f, D);
      const ax = _v.copy(this.flex[f]).applyQuaternion(q).normalize();
      const along = P[3].clone().sub(P[2]).normalize();
      const n = ax.clone().cross(along).normalize(); // out of the pad
      const c = P[2].clone().lerp(P[3], 0.62);
      return { c, n, r: PAD[f] * thin, P };
    };
    // the closing direction: fingers come from the back side (-n0), the thumb from the front
    const solve = (f, start, lo, hi, make, extra) => {
      const a = start.slice();
      const D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
      const cost = () => {
        make(a, D);
        const p = pad(f, D);
        const d = p.c.clone().sub(C);
        d.addScaledVector(U, -d.dot(U));
        const dist = d.length();
        const face = d.length() > 1e-5 ? -d.clone().normalize().dot(p.n) : 0; // 1: the pad faces the stick
        let e = (dist - (p.r + r)) ** 2 * 60 + (1 - face) * 0.35;
        for (let i = 0; i < a.length; i++) e += (a[i] - start[i]) ** 2 * 0.012;
        return e + extra(p);
      };
      let best = cost();
      for (let s = 0.4; s > 0.004; s *= 0.6) for (let rep = 0; rep < 4; rep++) for (let i = 0; i < a.length; i++) for (const g of [1, -1]) {
        const o = a[i];
        a[i] = clamp(o + g * s, lo[i], hi[i]);
        const e = cost();
        if (e < best) best = e; else a[i] = o;
      }
      cost();
      pose[f] = D;
      return pad(f, D);
    };
    fingers.forEach((f, j) => {
      const ax = this.flex[f];
      solve(f, [0.75, 0.75, 0.3, 0], [-0.2, 0, -0.15, -0.16], [1.5, 1.7, 0.9, 0.16],
        (a, D) => { D[0].setFromAxisAngle(ax, a[0]).premultiply(_q.setFromAxisAngle(_Z, a[3])); D[1].setFromAxisAngle(ax, a[1]); D[2].setFromAxisAngle(ax, a[2]); },
        (p) => (p.c.clone().sub(C).dot(U) - (this.J[2 + FN.indexOf(f) * 4].clone().sub(C).dot(U))) ** 2 * 0.6);
      void j;
    });
    const tx = this.flex.thumb;
    const ip = this.chain('index', pose.index).P[3];
    solve('thumb', [0.2, 0.7, 0.2, 0.25], [-0.6, -0.4, -0.2, -0.3], [0.9, 1.5, 0.9, 1.0],
      (a, D) => { D[0].setFromAxisAngle(tx, a[0]).premultiply(_q2.setFromAxisAngle(_v.set(0, -1, 0), a[1])); D[1].setFromAxisAngle(tx, a[2]); D[2].setFromAxisAngle(tx, a[3]); },
      (p) => (p.c.clone().sub(C).dot(U) - (ip.clone().sub(C).dot(U) * 0.6)) ** 2 * 0.8);
    return pose;
  }
  setPose(p) {
    this.pose = p;
  }

  update(dt) {
    this.t += dt;
    const D = this._D || (this._D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]);
    for (const k of FK) {
      this.curl[k] = damp(this.curl[k], this.curlT[k], this.speed, dt);
      this.poseW[k] = damp(this.poseW[k], this.poseT[k], this.speed * 1.3, dt);
      this.lag[k] = dt ? damp(this.lag[k], this.curl[k], this.speed * 1.6, dt) : this.curl[k];
    }
    this.spread = damp(this.spread, this.spreadT, 3, dt);
    FN.forEach((f, j) => {
      const k = FK[j], b = 2 + j * 4;
      const tw = this.twitch * 0.16 * Math.sin(this.t * (1.7 + j * 0.31) + j * 2.1) * Math.sin(this.t * (0.63 + j * 0.17) + j);
      this._curlQ(f, this.curl[k] + tw, this.lag[k] + tw * 1.3, this.spread, D);
      const w = this.pose?.[f] ? clamp(this.poseW[k], 0, 1) : 0;
      for (let i = 0; i < 3; i++) {
        const q = this.bones[b + i].quaternion.copy(D[i]);
        if (w > 0) q.slerp(this.pose[f][i], w);
      }
    });
    this.bones[1].quaternion.setFromAxisAngle(_X, this.wristBend).multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), this.wristTwist));
  }
  dispose() {
    this.mesh.material.dispose();
    this.mesh.skeleton.dispose();
  }
}

/** One frozen pose as plain geometry (position, normal, uv, aHand) for instancing. */
export function heroHandPose(shape, curls, { level = 0, spread = 1, wrist = 0 } = {}) {
  const h = new HeroHand({ shape, level, material: new THREE.MeshBasicMaterial() });
  Object.assign(h.curl, curls);
  Object.assign(h.curlT, curls);
  h.spread = h.spreadT = spread;
  h.wristBend = wrist;
  h.update(0);
  h.mesh.updateMatrixWorld(true);
  h.mesh.skeleton.update();
  const src = h.mesh.geometry, p = src.attributes.position, nn = src.attributes.normal;
  const P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3), v = new THREE.Vector3(), o = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    n.fromBufferAttribute(nn, i).multiplyScalar(0.001).add(v);
    h.mesh.applyBoneTransform(i, v);
    h.mesh.applyBoneTransform(i, n);
    o.copy(n).sub(v).normalize();
    P.set([v.x, v.y, v.z], i * 3);
    N.set([o.x, o.y, o.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', src.attributes.uv);
  g.setAttribute('aHand', src.attributes.aHand);
  g.setIndex(src.index);
  g.computeBoundingSphere();
  h.dispose();
  return g;
}

/**
 * Skin of the scanned hand, lit by plain three lights. tone: linear colour of the back of the hand.
 * pale 0..1 drains the photo's warmth, vein 0..1 brings blue up in it, relief scales the normal map,
 * dirt / blood 0..1 (needs `decal`, a CC0 blood scan) collect in creases, under nails and at fingertips.
 * Instanced: per-hand `aTone` vec3 and `aVar` vec4 (relief, blood, dirt, seed) replace those values.
 */
export function heroSkinMaterial({ tone = [0.42, 0.31, 0.25], pale = 0, vein = 0.4, relief = 1, dirt = 0, blood = 0, seed = 0, decal = null, armFade = [-3.2, -1.2], dither = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 });
  const U = {
    tHC: { value: HANDS.tex?.col }, tHN: { value: HANDS.tex?.nrm }, tHD: { value: HANDS.tex?.det }, tDec: { value: decal },
    uTone: { value: new THREE.Vector3(...tone) }, uVar: { value: new THREE.Vector4(relief, blood, dirt, seed) }, uTime: { value: 0 }, uPV: { value: new THREE.Vector4(pale, vein, armFade[0], armFade[1]) },
  };
  m.userData.uniforms = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aHand;
varying vec2 vHUv; varying vec2 vHf; varying vec3 vHp; varying vec3 vHn; varying vec4 vHVar; varying vec3 vHTone;
uniform vec3 uTone; uniform vec4 uVar;
#ifdef USE_INSTANCING
attribute vec4 aVar; attribute vec3 aTone; uniform float uTime;
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vHUv = uv; vHf = aHand; vHp = position; vHn = normal;
#ifdef USE_INSTANCING
vHVar = aVar; vHTone = aTone;
{ // the fingers never keep still: each flexes from its knuckle on its own beat
  float fk = max(0.0, transformed.y - 0.95), fi = floor((transformed.x + 0.5) * 4.2);
  float fl = sin(uTime * (3.0 + aVar.w * 4.0) + fi * 1.9 + aVar.w * 40.0) * sin(uTime * 1.3 + fi + aVar.w * 11.0);
  transformed.z += fk * fk * fl * 0.16;
}
#else
vHVar = uVar; vHTone = uTone;
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vHUv; varying vec2 vHf; varying vec3 vHp; varying vec3 vHn; varying vec4 vHVar; varying vec3 vHTone;
uniform sampler2D tHC, tHN, tHD, tDec; uniform vec4 uPV;
float hhRough; float hhKeep; vec2 hhN; vec2 hhDn; float hhWet; vec2 hhCyl;
mat3 hhFrame(vec3 eye, vec3 N, vec2 st) {
  vec3 q0 = dFdx(eye), q1 = dFdy(eye);
  vec2 st0 = dFdx(st), st1 = dFdy(st);
  vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * st0.x + b * st1.x, B = a * st0.y + b * st1.y;
  float d = max(dot(T, T), dot(B, B));
  float s = d == 0.0 ? 0.0 : inversesqrt(d);
  return mat3(T * s, B * s, N);
}`)
      .replace('#include <map_fragment>', `
{
  const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
  float arm = smoothstep(-0.42, -1.12, vHp.y); // beyond the scan: a forearm with the same pores, fading in over the wrist
  hhCyl = vec2(atan(vHp.x, vHp.z) * 0.34, vHp.y);
  vec3 tex = texture2D(tHN, vHUv).xyz;
  vec3 ratio = texture2D(tHC, vHUv).rgb / vec3(${HAND_REF.join(', ')});
  ratio = mix(ratio, vec3(1.0), arm);
  float light = smoothstep(0.1, 0.45, dot(vHTone, LW));
  ratio = pow(max(ratio, vec3(0.02)), vec3(mix(1.0, 0.8, light)));
  float rl = dot(ratio, LW);
  vec3 c = vHTone * mix(ratio, vec3(rl), uPV.x * 0.55);
  // blood standing still under thin skin: the darker back-of-hand marks go blue
  float back = smoothstep(0.1, -0.5, vHn.z);
  c = mix(c, c * vec3(0.78, 0.9, 1.08), clamp((1.02 - rl) * 2.4, 0.0, 1.0) * uPV.y * back * (1.0 - arm));
  float nail = smoothstep(0.35, 0.9, vHf.x);
  c = mix(c, dot(vHTone, LW) * vec3(1.02, 0.94, 0.9) * (0.75 + 0.35 * rl), nail * 0.5 * uPV.x);
  // pores and fine lines
  vec2 du = mix(vHUv * 7.5, hhCyl * 1.4, arm);
  vec3 d1 = texture2D(tHD, du).xyz, d2 = texture2D(tHD, du.yx * 0.41).xyz;
  float cav = (d1.b - 0.5) + (d2.b - 0.5) * 0.6;
  c *= 1.0 + cav * 0.26 * (1.0 - nail);
  // the forearm is mottled like the hand: broad, soft patches read off the same skin photograph
  float mot = texture2D(tHD, hhCyl * 0.17 + 0.3).b + texture2D(tHD, hhCyl.yx * 0.31).b - 1.0;
  c *= mix(vec3(1.0), vec3(1.0) + mot * vec3(0.55, 0.75, 0.7) - vec3(0.02, 0.05, 0.06), arm);
  hhRough = clamp(0.52 + (tex.z - 0.42) * 0.8 - cav * 0.24, 0.28, 0.85);
  hhRough = mix(hhRough, 0.3, nail);
  hhN = (tex.xy * 2.0 - 1.0) * (1.0 - arm) * vHVar.x;
  hhDn = ((d1.xy - 0.5) + (d2.yx - 0.5) * 0.5) * (1.0 - nail) * mix(0.7, 1.0, arm);
  hhWet = 0.0;
  // grime: sits in creases, round the nails and thickest at the fingertips; broken up by the scan
  vec2 sp = vHp.xy * vec2(1.0, 0.8) + vHn.xz * 0.35 + vHVar.w * 3.7;
  float splat = texture2D(tDec, fract(sp * 0.8)).a, splat2 = texture2D(tDec, fract(sp.yx * 1.9 + 0.31)).a;
  float tip = smoothstep(1.1, 2.0, vHp.y);
  float crease = clamp((0.95 - rl) * 2.2 - cav * 1.6, 0.0, 1.0);
  float dm = clamp(crease * 0.8 + tip * (0.25 + splat2 * 0.8) + smoothstep(0.1, -0.3, cav) * splat2 * 0.5 + (1.0 - nail) * smoothstep(0.02, 0.35, vHf.x) * 0.9, 0.0, 1.0) * vHVar.z;
  c = mix(c, c * vec3(0.24, 0.19, 0.14) + vec3(0.006, 0.004, 0.002), dm * 0.85);
  hhRough = mix(hhRough, 0.85, dm * 0.7);
  // dried and fresh blood: a cut on the back of the hand, runs to the fingertips
  float bl = clamp(smoothstep(0.25, 0.75, splat) * (0.35 + tip) + smoothstep(0.35, 0.8, splat2) * tip, 0.0, 1.0) * vHVar.y;
  c = mix(c, mix(vec3(0.09, 0.008, 0.006), vec3(0.028, 0.004, 0.003), splat), bl * 0.92);
  hhWet = bl;
  hhRough = mix(hhRough, 0.24, bl * 0.8);
  // the arm falls into the dark; only once it is black does it dissolve, so no edge or grain shows
  float keep = smoothstep(uPV.z + (uPV.w - uPV.z) * 0.3, uPV.w, vHp.y);
  keep *= keep;
  ${dither ? 'if (vHp.y < uPV.z + (uPV.w - uPV.z) * 0.18 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;' : ''}
  hhKeep = ${dither ? 'keep' : '0.15 + 0.85 * keep'};
  c *= hhKeep;
  diffuseColor.rgb = c;
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(1.0, hhRough, hhKeep);')
      .replace('#include <normal_fragment_maps>', `{
  vec3 N0 = normal;
  float arm = smoothstep(-0.95, -1.2, vHp.y);
  mat3 F = hhFrame(-vViewPosition, N0, vHUv);
  mat3 F2 = hhFrame(-vViewPosition, N0, hhCyl);
  vec2 n = hhN / sqrt(max(1.0 - dot(hhN, hhN), 0.09));
  normal = normalize(N0 + F[0] * (n.x + hhDn.x * (1.0 - arm)) + F[1] * (n.y + hhDn.y * (1.0 - arm)) + (F2[0] * hhDn.x + F2[1] * hhDn.y) * arm);
}`)
      // light bleeds round the edge of living (or lately living) flesh, red furthest
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
        'vec3 hhW = vec3(0.34, 0.13, 0.07); vec3 hhD = clamp((dot(geometryNormal, directLight.direction) + hhW) / (1.0 + hhW), 0.0, 1.0);\n\treflectedLight.directDiffuse += hhD * hhD * mix(vec3(1.0), vec3(1.08, 1.0, 0.97), 0.5) * directLight.color * BRDF_Lambert( material.diffuseColor );'));
  };
  m.customProgramCacheKey = () => 'dlb-hero-hand' + (dither ? 'd' : '');
  return m;
}
