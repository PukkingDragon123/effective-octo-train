// Ton's hands on the steering wheel and on the handlebars, first person (called by fphands.js after the camera).
//
// Wheel: each hand holds a point of the rim and rides with it. Outside the arc it can follow (WHEEL.lo .. WHEEL.hi from
// its place at ten to three) it lets go: fingers open one after another, the hand lifts over the rim, lands on the other
// end of its arc and closes again, little finger first, while the other hand carries the turn. If the wheel is quicker
// than that, or runs back by itself, the rim slides through loosened fingers. The wrist trails the turn on a soft
// spring, the elbow lifts with the hand, the shoulder goes with it.
// Bars: the hand sits on the grip exactly; the right wrist rolls with the throttle, two fingers reach for the brake.
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { measureTube, solveTubeGrip } from './grip.js';

const V = () => new THREE.Vector3();
const _r = V(), _T = V(), _f = V(), _a = V(), _p = V(), _s = V(), _e = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const WHEEL = { lo: -0.95, hi: 1.12, tilt: 0.34 };
const BARS = { tilt: -0.12 };
const TWO_PI = Math.PI * 2;

export class GripHands {
  constructor(fp) {
    this.fp = fp;
    this.kind = null;
    this.H = { L: this._hand('L'), R: this._hand('R') };
    this.both = [this.H.L, this.H.R];
    this.phi = 0; this.om = 0; this.t = 0; this.jolt = 0; this.joltV = 0; this.acc = 0; this.calm = 0; this.tap = 6; this.load = 0;
    this.thr = 0; this.brk = 0; this.clu = 0;
  }
  _hand(s) {
    return { s, m: s === 'L' ? 1 : -1, x: s === 'L' ? -1 : 1, A0: 0, k: 1, at: 0, a: 0, mode: 'hold', t: 0, T: 0.3, from: 0, to: 0, off: 0, open: 0, lag: 0, lagV: 0, grip: null, P: V(), Q: new THREE.Quaternion(), c: V(), elbow: [0.42, -0.78, -0.05], own: true, wait: 0, pole: V(), poleOn: false };
  }

  /** on the taxi's wheel: spin = the turning part, R = rim radius, driver / up / rt = which way its axes face the driver */
  wheel(vehicle, spin, R, driver, up, rt) {
    this.kind = 'wheel'; this.vehicle = vehicle; this.spin = spin; this.driver = driver;
    this.phi = spin.rotation.z; this.om = 0;
    for (const s of ['L', 'R']) {
      const H = this.H[s];
      H.A0 = Math.atan2(up * 0.17, H.x * rt);
      H.k = Math.sign(Math.cos(H.A0)) * up;
      H.at = H.A0; H.a = H.A0; H.mode = 'hold'; H.off = 0; H.open = 0; H.lag = H.lagV = 0;
      _r.set(Math.cos(H.A0), Math.sin(H.A0), 0);
      const tb = measureTube(spin, _p.copy(_r).multiplyScalar(R), _T.set(-_r.y, _r.x, 0));
      this.R = tb ? Math.hypot(tb.c.x, tb.c.y) : R; this.z = tb ? tb.c.z : 0; this.r = tb ? tb.r : 0.0155;
      H.grip = this._closed(s, this.r, WHEEL.tilt, 0.5 / this.R);
    }
  }
  /** on the handlebars: grips[s] = the grip's middle, its bar along the anchor's x */
  bars(vehicle, anchors) {
    this.kind = 'bars'; this.vehicle = vehicle;
    for (const s of ['L', 'R']) {
      const H = this.H[s], A = (H.anchor = anchors[s]), tb = A && measureTube(A, _p.set(0, 0, 0), _T.set(1, 0, 0));
      H.r = tb ? tb.r : 0.016;
      H.at3 = tb ? tb.c.clone() : V();
      H.open = 0; H.off = 0;
      H.grip = this._closed(s, H.r, BARS.tilt, 0);
    }
  }
  off() { this.kind = null; }

  /** fingers closed on a rod that lies tilted across the palm */
  _closed(s, r, tilt, bend) {
    return this.fp._set(`rod${r.toFixed(4)}${tilt}`, s, () => {
      const t = this.fp.h.t, m = s === 'L' ? 1 : -1, size = this.fp.size, k = this.fp.h.scale;
      const c = new THREE.Vector3(m * 0.082 * size, -0.0195 * size - r / k, 0);
      return { c, set: solveTubeGrip(t, s, c.clone().add(t.Gp[t.index[s === 'L' ? 'hand_l' : 'hand_r']]), new THREE.Vector3(Math.sin(tilt) * m, 0, Math.cos(tilt)), r / k, bend ? new THREE.Vector3(0, -bend * k, 0) : null) };
    });
  }

  /** every frame, before the arms are solved */
  step(dt) {
    this.t += dt;
    if (this.kind === 'wheel') this._wheel(dt);
    else if (this.kind === 'bars') this._bars(dt);
  }

  // ------------------------------------------------------------------ the wheel
  _wheel(dt) {
    const sim = this.vehicle.physicsSim, phi = this.spin.rotation.z, L = this.H.L, R = this.H.R;
    const v = Math.abs(this.vehicle.speedKmh || 0) / 3.6;
    if (dt > 0) this.om = damp(this.om, clamp((phi - this.phi) / dt, -30, 30), 22, dt);
    this.phi = phi;
    const steer = Math.abs(sim?.input?.steer ?? 0), back = steer < 0.08 && phi * this.om < 0 && Math.abs(this.om) > 2.2 && Math.abs(phi) > 0.8;
    // ---- load: tight in a bend, on the brakes and over a jolt, loose on a calm straight
    const aLong = sim?.accLong ?? 0, aLat = sim?.accLat ?? 0, hit = Math.abs(aLong - this.acc) / Math.max(dt, 1e-3);
    this.acc = aLong;
    if (hit > 260 || (sim?.wallContact ?? 0) > 0.2) this.joltV += Math.min(1, hit / 900 + 0.4) * dt * 40;
    this.joltV += (-this.jolt * 320 - this.joltV * 17) * dt;
    this.jolt = clamp(this.jolt + this.joltV * dt, -0.6, 1);
    const load = clamp(Math.abs(aLat) / 4 + Math.max(0, -aLong) / 5 + Math.abs(this.om) / 5, 0, 1);
    this.load = damp(this.load, load, load > this.load ? 10 : 1.6, dt);
    this.calm = Math.abs(phi) < 0.2 && load < 0.25 && v > 3 ? this.calm + dt : 0;
    // now and then two fingers tap the rim
    let tapQ = 0;
    if (this.calm > this.tap) { const q = this.calm - this.tap; tapQ = Math.max(0, Math.sin(q * 15)) * (q < 1.25 ? 1 : 0) * 0.5; if (q > 1.3) { this.tap = this.calm + 7 + ((this.t * 7.3) % 9); this.tapHand = this.tapHand === 'L' ? 'R' : 'L'; } } else if (!this.calm) this.tap = 6;

    for (const H of this.both) {
      const O = H === L ? R : L, busy = O.mode === 'move' || !O.own;
      if (H.mode === 'move') {
        H.t += dt / H.T;
        const k = H.t;
        H.a = H.from + (H.to - H.from) * ease(k / 0.78);
        H.off = Math.sin(Math.min(1, k / 0.86) * Math.PI) * 0.05;
        H.open = smoothstep(0, 0.24, k) * (1 - smoothstep(0.7, 1, k));
        if (k >= 1) { H.mode = 'hold'; H.at = H.a - phi; H.off = 0; H.wait = 0.05; }
      } else {
        H.wait = Math.max(0, H.wait - dt);
        let u = (phi + H.at - H.A0) * H.k;
        // (after a long turn the point on the rim is whole turns away: the hand knows only where it is)
        if (Math.abs(u) > Math.PI) { H.at -= Math.round(u / TWO_PI) * TWO_PI * H.k; u = (phi + H.at - H.A0) * H.k; }
        const way = Math.sign(this.om * H.k);
        let loose = 0;
        if (!H.own) { H.at = H.A0 - phi; u = 0; } // (busy elsewhere: comes back to its own place)
        else if (back) { // the wheel runs back through the hands
          const n = damp(clamp(u, WHEEL.lo, WHEEL.hi), 0, 5, dt);
          H.at += (n - u) * H.k; u = n; loose = 0.3;
        } else if ((u > WHEEL.hi && way >= 0) || (u < WHEEL.lo && way <= 0)) {
          if (!busy && !H.wait && Math.abs(this.om) < 12) this._go(H, way > 0 ? WHEEL.lo * 0.75 : WHEEL.hi * 0.85, clamp(0.5 - Math.abs(this.om) * 0.03, 0.25, 0.5));
          else { const n = clamp(u, WHEEL.lo, WHEEL.hi); H.at += (n - u) * H.k; u = n; loose = 0.34; }
        } else if (Math.abs(this.om) < 0.5 && Math.abs(phi) < 0.4 && Math.abs(u) > 0.42 && !busy && !H.wait) this._go(H, 0, 0.55); // home again
        H.a = phi + H.at;
        H.off = damp(H.off, 0, 14, dt);
        H.open = damp(H.open, Math.max(loose, 0.1 * (1 - this.load)), loose > H.open ? 14 : 7, dt);
      }
      // ---- the wrist trails the turn and settles
      const err = clamp(H.a - H.lag, -0.42, 0.42);
      H.lag = H.a - err;
      H.lagV += (err * 420 - H.lagV * 21) * dt;
      H.lag += H.lagV * dt;
      this._onRim(H, v, tapQ && this.tapHand === H.s ? tapQ : 0);
    }
  }
  _go(H, u, T) { H.mode = 'move'; H.t = 0; H.T = T; H.from = H.a; H.to = H.A0 + u * H.k; H.wait = 0; }

  _onRim(H, v, tap) {
    const S = this.spin, phi = this.phi, u = (H.a - H.A0) * H.k;
    S.updateWorldMatrix(true, false);
    S.getWorldQuaternion(_q);
    const A = H.a - phi, B = H.lag - phi;
    _r.set(Math.cos(A), Math.sin(A), 0);
    H.P.copy(_r).multiplyScalar(this.R + H.off * 0.3);
    H.P.z = this.z + this.driver * (H.off + Math.max(0, this.jolt) * 0.016);
    H.P.applyMatrix4(S.matrixWorld);
    _T.set(-Math.sin(B) * H.k, Math.cos(B) * H.k, 0).applyQuaternion(_q); // along the rim, the way the thumb points
    // the elbow hangs out and down and comes up with the hand
    const up = Math.max(0, u);
    H.elbow[0] = 0.42 + up * 0.16 + this.load * 0.06; H.elbow[1] = -0.78 + up * 0.34; H.elbow[2] = -0.05 + up * 0.1;
    this._lay(H, WHEEL.tilt, 0.004 * Math.min(1, v / 14) + this.jolt * 0.03);
    H.tap = tap;
  }

  /** the hand on a rod: thumb along _T, the fingers across it the way the forearm comes */
  _lay(H, tilt, shake) {
    const fp = this.fp, h = fp.h, ch = h.chains[H.s], e = H.elbow;
    h.boneFrame(h.t.index.spine_03, _q2);
    h.rig.worldPos(ch.ia, _s);
    _e.set(-e[0] * H.x, e[1], e[2]).applyQuaternion(_q2).normalize();
    _f.copy(H.P).sub(_s).addScaledVector(_e, -ch.lenA * h.scale).normalize(); // elbow to hand
    if (shake) { const t = this.t; _f.x += shake * Math.sin(t * 53 + H.x); _f.y += shake * (Math.sin(t * 47) + Math.sin(t * 31 + H.x * 2)) * 0.7; }
    if (H.roll) _f.normalize().applyAxisAngle(_T, H.roll);
    _a.copy(_f).addScaledVector(_T, -_f.dot(_T)).normalize().multiplyScalar(Math.cos(tilt)).addScaledVector(_T, Math.sin(tilt));
    _p.crossVectors(_a, _T).multiplyScalar(H.m);
    fp._hand(H.Q, H.m, _a, _p);
    H.c.copy(H.grip.c);
  }

  /** S holds a lever: `dir` its own direction in T's space, `up` still above it by that much */
  alongRod(S, dir, T, up) {
    T.getWorldQuaternion(_q);
    _T.copy(dir).applyQuaternion(_q);
    S.P.y += up;
    this._lay(S, 0.1, 0);
  }

  // ------------------------------------------------------------------ the handlebars
  _bars(dt) {
    const b = this.vehicle;
    this.thr = damp(this.thr, b.throttle01 ?? 0, 9, dt);
    this.brk = damp(this.brk, b.brake01 ?? 0, 12, dt);
    this.clu = damp(this.clu, b.shift01 ?? 0, 16, dt);
    for (const H of this.both) {
      const A = H.anchor;
      if (!A) continue;
      A.updateWorldMatrix(true, false);
      H.P.copy(H.at3).applyMatrix4(A.matrixWorld);
      A.getWorldQuaternion(_q);
      _T.set(-H.x, 0, 0).applyQuaternion(_q);
      // rolling the throttle on: knuckles up and back, the wrist drops
      H.roll = H.s === 'R' ? 0.1 - this.thr * 0.6 : 0;
      const w = 1 + this.brk * 0.3;
      H.elbow[0] = 0.5 * w; H.elbow[1] = -0.62; H.elbow[2] = -0.12;
      this._lay(H, BARS.tilt, 0.003 * Math.min(1, Math.abs(b.v || 0) / 10));
      H.lever = H.s === 'R' ? this.brk : this.clu;
      H.cover = H.s === 'R' ? smoothstep(0.35, 0.05, this.thr) * smoothstep(0.4, 1.5, Math.abs(b.v || 0)) : 0;
    }
  }

  /** the fingers of a hand on its grip, after the arm */
  fingers(H, w) {
    const fp = this.fp, rig = fp.h.rig, set = H.grip.set, open = fp.openSet(H.s);
    for (let i = 0; i < set.length; i++) {
      const f = set[i], j = (i / 3) | 0; // index, middle, ring, pinky, thumb
      let q = 0;
      if (this.kind === 'wheel') {
        // one after another: opening from the index, closing from the little finger
        q = j === 4 ? clamp(H.open * 1.25, 0, 1) : clamp(H.open * 1.5 - (H.t < 0.5 ? j : 3 - j) * 0.13 * (H.mode === 'move' ? 1 : 0), 0, 1);
        if (H.tap && j < 2) q = Math.max(q, H.tap * (j ? 0.7 : 1));
        q = Math.max(q, this.jolt * 0.5);
      }
      _q.copy(f.q);
      if (q > 0) _q.slerp(open[f.i], q);
      if (this.kind === 'bars' && j < 2) {
        const on = Math.max(H.cover, smoothstep(0, 0.25, H.lever));
        if (on > 0) { _q.slerp(fp.leverSet(H.s, 0)[f.i], on); if (H.lever > 0) _q.slerp(fp.leverSet(H.s, 1)[f.i], H.lever * on); }
      }
      rig.bones[f.i].quaternion.slerp(_q, w);
    }
  }
}

// ---- the things in the cab he reaches for: what the hand does there (measured once from the model)
const _box = new THREE.Box3(), _m = new THREE.Matrix4(), _b2 = new THREE.Box3();
/** the far end of a lever or stalk (its own space) and how it runs there from the pivot */
export function farEnd(obj) {
  if (obj.userData.fpEnd) return obj.userData.fpEnd;
  obj.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  _box.makeEmpty();
  obj.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.material?.isMeshBasicMaterial) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _box.union(_b2.copy(o.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(inv, o.matrixWorld)));
  });
  const p = V(), a = V();
  if (!_box.isEmpty()) {
    const c = _box.getCenter(V()), s = _box.getSize(V()), k = s.x > s.y && s.x > s.z ? 'x' : s.y > s.z ? 'y' : 'z';
    p.copy(c);
    p[k] = Math.abs(_box.max[k]) > Math.abs(_box.min[k]) ? _box.max[k] : _box.min[k];
    a[k] = Math.sign(p[k]) || 1;
  }
  return (obj.userData.fpEnd = { p, a });
}
