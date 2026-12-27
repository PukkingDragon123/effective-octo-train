// Contact grips: closes a hand around a real tube (steering-wheel rim, handlebar, umbrella shaft) or onto a
// thin sheet, so fingers touch what they hold instead of floating off it or passing through it.
// Everything is solved in the hand's T-pose model space (the template's rest frame), where every finger
// flexes about a known axis; the result is a set of absolute local joint rotations.
import * as THREE from 'three';

const FINGERS = ['index', 'middle', 'ring', 'pinky'];
// phalanx radii of a grown hand (m, measured on the scanned hand), proximal -> distal
const R = { index: [0.0092, 0.008, 0.007], middle: [0.0094, 0.0084, 0.007], ring: [0.0089, 0.0074, 0.0066], pinky: [0.0074, 0.0066, 0.0064], thumb: [0.0135, 0.0112, 0.0086] };
const LIM = [1.55, 1.85, 1.15];
// flexion axes at rest, left hand (the right hand mirrors them: x, -y, -z)
const FLEX = { index: [-0.007, 0.203, -0.979], middle: [-0.02, 0.06, -0.998], ring: [0.005, 0.043, -0.999], pinky: [-0.035, -0.042, -0.999], thumb: [0.533, 0.846, -0.024] };
export function flexAxis(f, side, out = new THREE.Vector3()) {
  const a = FLEX[f], m = side === 'L' ? 1 : -1;
  return out.set(a[0], a[1] * m, a[2] * m);
}

const _d = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion();
// distance to the tube's axis; _bend (toward the centre of a wheel / 2R) curves it: over a hand's width a
// steering wheel leaves its tangent by half a centimetre, enough to put the outer fingers through the rim
const _bend = new THREE.Vector3();
const lineDist = (p, C, U) => { _d.copy(p).sub(C); const h = _d.dot(U); return _d.addScaledVector(U, -h).addScaledVector(_bend, -h * h).length(); };

/** hand size of a person relative to the 98 mm palm the radii were measured on */
export function handSize(t) {
  const a = t.Gp[t.index.hand_l], b = t.Gp[t.index.middle_01_l];
  return a && b ? a.distanceTo(b) / 0.0982 : 1;
}

function chain(t, f, s) {
  const I = t.index, n = s.toLowerCase();
  const ids = [1, 2, 3].map((k) => I[`${f}_0${k}_${n}`]);
  const tip = I[`${f}_04_leaf_${n}`];
  if (ids.some((i) => i === undefined) || tip === undefined) return null;
  return { ids, P: [...ids, tip].map((i) => t.Gp[i]) };
}
/** joint positions after rest-space rotations D[0..2] accumulated down the chain */
function fk(P, D, out, acc) {
  out[0].copy(P[0]);
  acc.identity();
  for (let k = 0; k < 3; k++) {
    acc.multiply(D[k]);
    out[k + 1].copy(P[k + 1]).sub(P[k]).applyQuaternion(acc).add(out[k]);
  }
  return out;
}
const mk = () => [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** rest-space joint rotations -> absolute local quaternions */
function toLocal(t, ids, D, out) {
  for (let k = 0; k < 3; k++) {
    const i = ids[k], par = t.Gq[t.parent[i]];
    out.push({ i, q: new THREE.Quaternion().copy(par).invert().multiply(D[k]).multiply(t.Gq[i]) });
  }
}

/**
 * Close a hand on a tube. C: a point on its axis, U: axis direction (both in T-pose model space), r: radius;
 * bend (optional): unit vector toward the centre of the wheel divided by twice the wheel's radius.
 * Returns [{ i, q }] local quaternions for the 15 finger joints.
 */
export function solveTubeGrip(t, side, C, U, r, bend = null) {
  if (bend) _bend.copy(bend); else _bend.set(0, 0, 0);
  const size = handSize(t);
  const out = [];
  const seg = []; // solved finger segments, so the thumb does not pass through them
  for (const f of FINGERS) {
    const c = chain(t, f, side);
    if (!c) continue;
    const ax = flexAxis(f, side), a = [-0.25, 0.02, 0.02], froz = [false, false, false];
    const D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], P = mk(), acc = new THREE.Quaternion();
    const set = () => { for (let k = 0; k < 3; k++) D[k].setFromAxisAngle(ax, a[k]); fk(c.P, D, P, acc); };
    const rate = [0.034, 0.04, 0.022];
    set();
    for (let it = 0; it < 90 && !froz[2]; it++) {
      for (let k = 0; k < 3; k++) if (!froz[k]) { a[k] = Math.min(LIM[k], a[k] + rate[k]); if (a[k] >= LIM[k]) froz[k] = true; }
      set();
      for (let k = 0; k < 3; k++) {
        const need = r + R[f][k] * size * (k === 2 ? 1.32 : 1.05);
        let hit = false;
        for (const u of k === 2 ? [0.3, 0.6, 0.85, 1] : [0.45, 0.75, 1]) if (lineDist(_e.copy(P[k]).lerp(P[k + 1], u), C, U) <= need) { hit = true; break; }
        if (hit) for (let j = 0; j <= k; j++) froz[j] = true;
      }
    }
    toLocal(t, c.ids, D, out);
    for (let k = 0; k < 3; k++) seg.push([P[k].clone(), P[k + 1].clone(), R[f][k] * size]);
  }
  // ---- thumb: opposes the fingers on the other side of the tube
  const c = chain(t, 'thumb', side);
  if (c) {
    const fx = flexAxis('thumb', side), m = side === 'L' ? 1 : -1;
    const op = new THREE.Vector3(m, 0, 0).normalize(); // opposition: about the hand's long axis
    const D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], P = mk(), acc = new THREE.Quaternion();
    // a relaxed driver's thumb lies along the rim rather than hooking round it
    const a = [0.05, 0.1, 0.15, 0.2], lo = [-0.45, -0.75, -0.1, -0.1], hi = [0.75, 0.7, 0.8, 0.9], rest = [0.05, 0.1, 0.15, 0.2];
    const cost = () => {
      D[0].setFromAxisAngle(fx, a[0]).premultiply(_q.setFromAxisAngle(op, a[1] * m));
      D[1].setFromAxisAngle(fx, a[2]);
      D[2].setFromAxisAngle(fx, a[3]);
      fk(c.P, D, P, acc);
      let e = 0;
      for (let k = 0; k < 4; k++) e += (a[k] - rest[k]) ** 2 * (k > 1 ? 5e-5 : 1.5e-5);
      for (let k = 1; k < 3; k++) for (const u of [0.5, 0.95]) {
        _e.copy(P[k]).lerp(P[k + 1], u);
        const g = lineDist(_e, C, U) - (r + R.thumb[k] * size * 0.95);
        e += g < 0 ? g * g * 9 : g * g * (k === 2 ? 1 : 0.25);
        for (const s of seg) {
          _d.copy(s[1]).sub(s[0]);
          const h = Math.min(1, Math.max(0, ((_e.x - s[0].x) * _d.x + (_e.y - s[0].y) * _d.y + (_e.z - s[0].z) * _d.z) / _d.lengthSq()));
          const dd = Math.hypot(_e.x - s[0].x - _d.x * h, _e.y - s[0].y - _d.y * h, _e.z - s[0].z - _d.z * h);
          const ov = s[2] + R.thumb[k] * size * 0.9 - dd;
          if (ov > 0) e += ov * ov * 7;
        }
      }
      return e;
    };
    let best = cost();
    for (let step = 0.3; step > 0.012; step *= 0.55) for (let rep = 0; rep < 3; rep++) for (let k = 0; k < 4; k++) for (const sg of [1, -1]) {
      const o = a[k];
      a[k] = Math.min(hi[k], Math.max(lo[k], o + sg * step));
      const e = cost();
      if (e < best) best = e; else a[k] = o;
    }
    cost();
    toLocal(t, c.ids, D, out);
  }
  return out;
}

/** what the player holds up to read (rulesSheet.js fills it in): the sheet and where its edges are */
export const heldSheet = { root: null, L: null, R: null };
/** a sheet's edge lies this far along the hand from the wrist, this far under the palm line (m) */
export const SHEET_AT = [0.085, 0.02];

/**
 * Hold a sheet by its edge: it lies along the palm side of nearly straight fingers and the thumb closes
 * on it from the other face. The hand is placed so that the sheet's edge is at SHEET_AT.
 */
export function solveSheetGrip(t, side) {
  const size = handSize(t), out = [], m = side === 'L' ? 1 : -1;
  const W = t.Gp[t.index[side === 'L' ? 'hand_l' : 'hand_r']], y0 = W.y - SHEET_AT[1];
  const D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], P = mk(), acc = new THREE.Quaternion();
  FINGERS.forEach((f, j) => {
    const c = chain(t, f, side);
    if (!c) return;
    const ax = flexAxis(f, side), a = [-0.24, 0.04, 0.03], froz = [false, false, false];
    const set = () => {
      for (let k = 0; k < 3; k++) D[k].setFromAxisAngle(ax, a[k]);
      D[0].premultiply(_q.setFromAxisAngle(_e.set(0, 1, 0), -(1.3 - j) * 0.07 * m)); // fanned behind the page
      fk(c.P, D, P, acc);
    };
    set();
    for (let it = 0; it < 60 && !froz[2]; it++) {
      for (let k = 0; k < 3; k++) if (!froz[k]) a[k] += [0.016, 0.02, 0.014][k];
      set();
      // the pad rests on the page and nothing goes through it: the whole last phalanx is checked, tip included
      for (let k = 0; k < 3; k++) for (const u of k === 2 ? [0.4, 0.75, 1] : [0.8]) if (_e.copy(P[k]).lerp(P[k + 1], u).y - y0 <= R[f][k] * size * (k === 2 ? 1.32 : 1)) for (let i = 0; i <= k; i++) froz[i] = true;
    }
    toLocal(t, c.ids, D, out);
  });
  const c = chain(t, 'thumb', side);
  if (c) {
    const fx = flexAxis('thumb', side), a = [0, 0.1, 0.1, 0.1], lo = [-0.6, -0.9, -0.35, -0.3], hi = [0.8, 0.9, 0.8, 0.9];
    const edge = SHEET_AT[0] * size;
    const cost = () => {
      D[0].setFromAxisAngle(fx, a[0]).premultiply(_q.setFromAxisAngle(_e.set(m, 0, 0), a[1] * m));
      D[1].setFromAxisAngle(fx, a[2]);
      D[2].setFromAxisAngle(fx, a[3]);
      fk(c.P, D, P, acc);
      _d.copy(P[2]).lerp(P[3], 0.6);
      const rt = R.thumb[2] * size * 0.95;
      let e = (_d.y - (y0 - rt)) ** 2 * 4 + ((_d.x - W.x) * m - 0.108 * size) ** 2 * 0.5 + (_d.z - W.z - 0.031 * size) ** 2 * 0.4;
      // whatever is over the page stays in front of it
      for (let k = 1; k < 3; k++) for (const u of [0.3, 0.7, 1]) {
        _e.copy(P[k]).lerp(P[k + 1], u);
        const over = _e.y + R.thumb[k] * size * 0.8 - y0;
        if ((_e.x - W.x) * m > edge && over > 0) e += over * over * 5;
      }
      for (let k = 0; k < 4; k++) e += (a[k] - 0.1) ** 2 * 6e-6;
      return e;
    };
    let best = cost();
    for (let step = 0.3; step > 0.008; step *= 0.6) for (let rep = 0; rep < 4; rep++) for (let k = 0; k < 4; k++) for (const sg of [1, -1]) {
      const o = a[k];
      a[k] = Math.min(hi[k], Math.max(lo[k], o + sg * step));
      const e = cost();
      if (e < best) best = e; else a[k] = o;
    }
    cost();
    toLocal(t, c.ids, D, out);
  }
  return out;
}

/**
 * A small sheet (a banknote) between the pads of thumb and index finger: the index bends down to the thumb, the other
 * fingers stay behind the sheet. Returns { set, C, n, d }: the finger rotations, and in the hand's rest frame, measured from
 * the point the arm places (0.085 along the hand, 0.02 under the palm line): where the pads meet, the direction from thumb to
 * index (across the sheet) and the direction the finger tips point (into the sheet).
 */
export function solvePinchGrip(t, side) {
  const size = handSize(t), out = [], m = side === 'L' ? 1 : -1, W = t.Gp[t.index[side === 'L' ? 'hand_l' : 'hand_r']], acc = new THREE.Quaternion();
  const D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], P = mk(), I = mk();
  const bend = { index: [0.5, 0.28, 0.06], middle: [0.24, 0.26, 0.1], ring: [0.36, 0.5, 0.24], pinky: [0.52, 0.62, 0.3] }; // (nearly straight: the hand goes on in line with the forearm; behind the sheet, the last two below its edge)
  for (const f of FINGERS) if (!chain(t, f, side)) return null;
  const curl = (f, k0, to) => { const c = chain(t, f, side), ax = flexAxis(f, side); for (let k = 0; k < 3; k++) D[k].setFromAxisAngle(ax, bend[f][k] - (k ? 0 : k0)); fk(c.P, D, to, acc); return c; };
  toLocal(t, curl('index', 0, I).ids, D, out);
  // the index pad, and the way its last bone points
  const d = I[3].clone().sub(I[2]).normalize(), across = flexAxis('index', side), nrm = new THREE.Vector3().crossVectors(d, across).normalize();
  const pad = I[2].clone().lerp(I[3], 0.62);
  if (nrm.dot(_e.copy(W).sub(pad)) > 0) nrm.negate(); // from the thumb to the index: away from the palm
  // the other fingers open from the knuckle until their last two bones are clear behind the sheet
  const back = (f, p, k) => _e.copy(p).sub(pad).dot(nrm) + (R.index[2] * 0.95 - R[f][k]) * size;
  for (const f of FINGERS) if (f !== 'index') {
    let o = 0, c = curl(f, 0, P);
    while (o < 0.7 && Math.min(back(f, P[2], 1), back(f, P[3], 2)) < 0.0015) c = curl(f, (o += 0.03), P);
    toLocal(t, c.ids, D, out);
  }
  const c = chain(t, 'thumb', side), fx = flexAxis('thumb', side), a = [0.3, 0.4, 0.3, 0.3], lo = [-0.6, -1, -0.35, -0.2], hi = [1.1, 1.3, 0.9, 0.9];
  const want = pad.clone().addScaledVector(nrm, -(R.index[2] + R.thumb[2]) * size * 0.95), td = new THREE.Vector3();
  const cost = () => {
    D[0].setFromAxisAngle(fx, a[0]).premultiply(_q.setFromAxisAngle(_e.set(m, 0, 0), a[1] * m));
    D[1].setFromAxisAngle(fx, a[2]);
    D[2].setFromAxisAngle(fx, a[3]);
    fk(c.P, D, P, acc);
    td.copy(P[3]).sub(P[2]).normalize();
    let e = _d.copy(P[2]).lerp(P[3], 0.62).distanceToSquared(want) + 2.5e-5 * (1 - td.dot(d)) + 4e-5 * td.dot(nrm) ** 2;
    for (let k = 0; k < 4; k++) e += (a[k] - 0.3) ** 2 * 2e-6;
    return e;
  };
  let best = cost();
  for (let step = 0.35; step > 0.005; step *= 0.62) for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) for (const sg of [1, -1]) {
    const o = a[k];
    a[k] = Math.min(hi[k], Math.max(lo[k], o + sg * step));
    const e = cost();
    if (e < best) best = e; else a[k] = o;
  }
  cost();
  toLocal(t, c.ids, D, out);
  const tp = P[2].clone().lerp(P[3], 0.62), C = pad.clone().addScaledVector(nrm, -R.index[2] * size * 0.95).lerp(tp.addScaledVector(nrm, R.thumb[2] * size * 0.95), 0.5);
  C.sub(_e.set(W.x + 0.085 * m, W.y - 0.02, W.z));
  return { set: out, C, n: nrm, d, gap: Math.sqrt(best) };
}

/** Where the pads of a posed hand's fingers are, from the wrist (rest frame): { index, middle, ring, pinky } */
export function fingerPads(t, side, pose) {
  const W = t.Gp[t.index[side === 'L' ? 'hand_l' : 'hand_r']], out = {}, P = mk(), acc = new THREE.Quaternion(), D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  for (const f of FINGERS) {
    const c = chain(t, f, side), ax = flexAxis(f, side);
    for (let k = 0; k < 3; k++) D[k].setFromAxisAngle(ax, pose[f][k]);
    fk(c.P, D, P, acc);
    const d = P[3].clone().sub(P[2]).normalize();
    out[f] = P[2].clone().lerp(P[3], 0.7).sub(W).addScaledVector(d.cross(ax).normalize(), R[f][2] * handSize(t) * 0.95 * -1);
  }
  return out;
}

/** Explicit pose: { index: [a1,a2,a3], ..., thumb: [flex, oppose, a2, a3], spread } in radians */
export function poseHand(t, side, pose) {
  const out = [], m = side === 'L' ? 1 : -1;
  FINGERS.forEach((f, j) => {
    const c = chain(t, f, side), a = pose[f];
    if (!c || !a) return;
    const ax = flexAxis(f, side);
    const D = a.slice(0, 3).map((x) => new THREE.Quaternion().setFromAxisAngle(ax, x));
    const sp = (a[3] || 0) + (pose.spread || 0) * (1.5 - j);
    if (sp) D[0].premultiply(_q.setFromAxisAngle(_e.set(0, 1, 0), -sp * m));
    toLocal(t, c.ids, D, out);
  });
  const c = chain(t, 'thumb', side), a = pose.thumb;
  if (c && a) {
    const fx = flexAxis('thumb', side);
    const D = [new THREE.Quaternion().setFromAxisAngle(fx, a[0]).premultiply(_q.setFromAxisAngle(_e.set(m, 0, 0), a[1] * m)), new THREE.Quaternion().setFromAxisAngle(fx, a[2]), new THREE.Quaternion().setFromAxisAngle(fx, a[3])];
    toLocal(t, c.ids, D, out);
  }
  return out;
}

/**
 * One hand of two palms laid together (a wai). `pose`: finger bends as in poseHand (thumb and first knuckles ignored). The plane between
 * the hands touches the heel of the palm and every finger (they bend from the knuckle until they reach it); the thumb is
 * laid against it, along the index. { set, C: a point of that plane under the knuckles, d: along the plane to the finger tips, n: toward the other
 * hand } from the wrist, in the hand's rest frame.
 */
export function solvePalms(t, side, pose) {
  const size = handSize(t), m = side === 'L' ? 1 : -1, W = t.Gp[t.index[side === 'L' ? 'hand_l' : 'hand_r']], acc = new THREE.Quaternion();
  const out = [], P = mk(), D = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const heel = new THREE.Vector3(0.034 * size * m, -0.0215 * size, 0), th = 0.06, d = new THREE.Vector3(Math.cos(th) * m, -Math.sin(th), 0), n = new THREE.Vector3(-Math.sin(th) * m, -Math.cos(th), 0);
  // every finger bends from the knuckle until it lies against the plane
  FINGERS.forEach((f, j) => {
    const c = chain(t, f, side), a = pose[f], ax = flexAxis(f, side);
    let lo = -0.5, hi = 0.6;
    for (let r = 0; r < 14; r++) {
      const k0 = (lo + hi) / 2;
      for (let k = 0; k < 3; k++) D[k].setFromAxisAngle(ax, k ? a[k] : k0);
      D[0].premultiply(_q.setFromAxisAngle(_e.set(0, 1, 0), -(pose.spread || 0) * (1.5 - j) * m));
      fk(c.P, D, P, acc);
      let e = -1;
      for (let k = 1; k < 4; k++) e = Math.max(e, _d.copy(P[k]).sub(W).sub(heel).dot(n) + R[f][k - 1] * size * 0.95);
      if (e > 0) hi = k0; else lo = k0;
    }
    toLocal(t, c.ids, D, out);
  });
  const c = chain(t, 'thumb', side), fx = flexAxis('thumb', side), a = [0.1, 0.4, 0.15, 0.1], lo = [-0.7, -1.2, -0.2, -0.2], hi = [0.9, 1.4, 0.6, 0.5], o = W.dot(n) + heel.dot(n);
  const cost = () => {
    D[0].setFromAxisAngle(fx, a[0]).premultiply(_q.setFromAxisAngle(_e.set(m, 0, 0), a[1] * m));
    D[1].setFromAxisAngle(fx, a[2]);
    D[2].setFromAxisAngle(fx, a[3]);
    fk(c.P, D, P, acc);
    let e = 0;
    for (const k of [2, 3]) e += (P[k].dot(n) - o + R.thumb[2] * size) ** 2; // lying against the other thumb
    e += 0.35 * (P[3].z - W.z - 0.05 * size) ** 2 + 2e-5 * (1 - _d.copy(P[3]).sub(P[2]).normalize().dot(d));
    for (let k = 0; k < 4; k++) e += (a[k] - 0.15) ** 2 * 2e-6;
    return e;
  };
  let best = cost();
  for (let step = 0.35; step > 0.005; step *= 0.62) for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) for (const sg of [1, -1]) {
    const w = a[k];
    a[k] = Math.min(hi[k], Math.max(lo[k], w + sg * step));
    const e = cost();
    if (e < best) best = e; else a[k] = w;
  }
  cost();
  toLocal(t, c.ids, D, out);
  return { set: out, C: heel.clone().addScaledVector(d, 0.05 * size), d, n };
}

/**
 * Radius and centre of the tube nearest to a point of an object (rim / bar), from its vertices:
 * { r, c } with c in `space`, or null. `u` is the tube's direction at that point (in `space`).
 */
export function measureTube(space, point, u, reach = 0.032) {
  const inv = new THREE.Matrix4(), v = new THREE.Vector3(), m = new THREE.Matrix4();
  space.updateWorldMatrix(true, true);
  inv.copy(space.matrixWorld).invert();
  const q = [], d = new THREE.Vector3();
  space.traverse((o) => {
    const p = o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position;
    if (!p) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      d.copy(v).sub(point);
      const h = d.dot(u);
      if (Math.abs(h) > 0.03) continue;
      d.addScaledVector(u, -h);
      if (d.length() < reach) q.push(d.clone());
    }
  });
  if (q.length < 10) return null;
  const box = new THREE.Box3().setFromPoints(q), c = box.getCenter(new THREE.Vector3());
  let r = 0;
  for (const p of q) r += p.distanceTo(c);
  r /= q.length;
  return r > 0.006 && r < 0.03 ? { r, c: c.add(point) } : null;
}
