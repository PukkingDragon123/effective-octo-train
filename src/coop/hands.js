// Everything the two people in the front seats do with their hands besides driving, the same code for one's own hands and
// for the other one's body (first person: characters/glb/fphands.js does the arms and fingers, this says where a hand goes).
//
//   const w = new Work(body, { friend })   body.fp is made if it has none; body.eyeAt (Object3D) = eyes of a body without a camera
//   w.wipe(point)              the flat hand on the glass there; call it again while it moves
//   w.control(name, target)    winds, turns, flicks or presses a part of the car
//   w.keep(kind, on)           holds the door, the window, the amulet while a shared moment lasts
//   w.point(dir)               points along a world direction for a moment
//   w.pray(on)                 palms together, the amulet between them
//   w.shake(target | null)     hand on the other one's shoulder: { body } rocks him until null
//   w.follow(side, fn)         fn(G, w, t, dt) says every frame where the hand is; false = done (pass.js)
//   w.torch = Torch            the right hand carries it whenever it has nothing else to do
// A hand never jumps: every job starts where the last one left it, in the seat's space, on an arc, and the fingers follow.
import * as THREE from 'three';
import { engine } from '../core/Engine.js';
import { cameraRig } from '../core/CameraRig.js';
import { clamp, damp, smoothstep } from '../core/math.js';
import { FPHands } from '../characters/glb/fphands.js';
import { poseHand } from '../characters/glb/grip.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _u = V(), _a = V(), _b = V(), _p = V(), _e = V(), _f = V(), _T = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const SIDES = ['L', 'R'];
/** slow start, slow end, nothing sudden in between */
const glide = (x) => { x = clamp(x, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); };

const POSES = {
  // lying on the thigh: every finger a little more bent than the one before it
  rest: { index: [0.16, 0.26, 0.14], middle: [0.2, 0.3, 0.16], ring: [0.24, 0.34, 0.18], pinky: [0.26, 0.38, 0.2], thumb: [-0.05, 0.2, 0.14, 0.12], spread: 0.045 },
  // flat on the glass
  flat: { index: [-0.03, 0.05, 0.03], middle: [-0.02, 0.05, 0.03], ring: [-0.01, 0.06, 0.03], pinky: [0.0, 0.07, 0.04], thumb: [-0.2, -0.05, 0.05, 0.05], spread: 0.06 },
  // over a shoulder: the fingers behind it, the thumb in front
  shoulder: { index: [0.36, 0.46, 0.26], middle: [0.4, 0.5, 0.28], ring: [0.44, 0.52, 0.3], pinky: [0.46, 0.54, 0.3], thumb: [0.1, 0.35, 0.3, 0.25], spread: 0.05 },
};
// a part of the car under this hand (the same shapes as the driver's own: fphands.js TOUCH), for the front-left seat
const CONTROL = {
  window: { pose: 'knob', c: [0.076, 0.036, 0.002], end: 1, along: [-0.25, -0.35, -0.9], palm: [0.94, -0.3, 0.1], elbow: [0.3, -0.8, -0.2], in: 0.02, side: 'L' },
  radio: { pinch: true, along: [0, -0.05, -1], n: [0, -1, 0.05], elbow: [0.4, -0.75, 0], in: 0.015, roll: 0.55 },
  radioTune: { pinch: true, along: [0, -0.05, -1], n: [0, -1, 0.05], elbow: [0.4, -0.75, 0], in: 0.015, roll: 0.55 },
  wipers: { pose: 'flick', pad: 'index', end: 1, along: [0.9, -0.02, -0.42], palm: [-0.1, -0.98, 0], elbow: [-0.1, -0.9, 0.3], in: 0.012 }, // (under the driver's arm)
  other: { pose: 'point', pad: 'index', reach: true, elbow: [0.4, -0.75, 0], in: 0.02 },
};

export class Work {
  constructor(body, { friend = false } = {}) {
    this.body = body;
    this.friend = friend; // the seat without a wheel: his hands lie on his thighs
    const own = !!body.fp;
    const fp = (this.fp = body.fp ||= new FPHands(body));
    this.H = { L: this._hand('L'), R: this._hand('R') };
    this.t = 0;
    this.torch = null;
    // his own step goes in between the camera and the arms
    fp._shoulders = (dt) => {
      this._step(dt);
      FPHands.prototype._shoulders.call(fp, dt);
    };
    if (!own) {
      // nobody looks through these eyes: the same hands, seen from outside
      body.humanoid.fpHands = true;
      const eye = (this.eye = body.eyeAt = new THREE.Object3D());
      fp.late = (dt) => {
        const cam = engine.camera;
        this._eye(eye);
        engine.camera = eye;
        try {
          FPHands.prototype.late.call(fp, dt);
        } finally {
          engine.camera = cam;
        }
      };
    }
  }
  _hand(s) {
    return {
      s, m: s === 'L' ? 1 : -1, x: s === 'L' ? -1 : 1, job: null, next: null, was: null, k: 1, t: 0, P: V(), Q: new THREE.Quaternion(), c: V(), set: null,
      elbow: [0.4, -0.75, 0], pole: V(0.4, -0.75, 0), has: false, fing: null, out: [],
      lP: V(), lQ: new THREE.Quaternion(), lc: V(), fP: V(), fQ: new THREE.Quaternion(), fc: V(), fe: V(), // where it is, where it set out (seat space)
    };
  }
  /** Eyes of a body without a camera: between his own, looking where the real person looks. */
  _eye(o) {
    const b = this.body, at = b.at, seat = b.base;
    o.position.copy(b.humanoid.eyePosition);
    seat.getWorldQuaternion(o.quaternion);
    if (at) o.quaternion.multiply(_q.setFromEuler(_eu.set(clamp(at.pitch, -1.05, 0.9), clamp(at.yaw, -1.6, 1.6), 0, 'YXZ')));
    o.updateMatrixWorld(true);
  }
  dispose() {
    const fp = this.fp;
    delete fp._shoulders;
    for (const s of SIDES) fp.S[s].own = false;
    this.amulet && (this.amulet.visible = false);
    if (this.eye) {
      delete fp.late;
      fp.dispose();
      this.body.fp = null;
    }
  }

  /** Where this person looks, in the cab's frame. */
  look() { return this.body.at || cameraRig; }
  /** His eyes in the cab's space. */
  view(p, q) {
    const c = this.eye || engine.camera, cab = this.body.vehicle.bodyInner;
    if (this.eye) this._eye(c); else c.updateWorldMatrix(true, false);
    cab.worldToLocal(p.setFromMatrixPosition(c.matrixWorld));
    c.getWorldQuaternion(q).premultiply(cab.getWorldQuaternion(_q).invert());
  }

  // ------------------------------------------------------------------ jobs
  busy(side) { return !!(this.H[side].job || this.H[side].next); }
  /** fn(G, H, t, dt) sets G.P, G.Q, G.c, G.set, G.elbow every frame; returns false when the job is done. */
  follow(side, fn, o = {}) {
    const H = this.H[side], job = { fn, dur: 0.45, lift: 0.035, ...o };
    // (the torch is laid down first)
    if (side === 'R' && this.torch?.held) H.next = job; else { H.job = job; H.next = null; }
    return job;
  }
  drop(side, job = null) {
    const H = this.H[side];
    if (!job || H.job === job) H.job = null;
    if (!job || H.next === job) H.next = null;
  }

  wipe(point) {
    const side = this.friend ? 'L' : 'R', H = this.H[side], W = (this._w ||= { p: V(), v: V(), n: V(), live: 0, job: null });
    const cab = this.body.vehicle.bodyInner;
    cab.worldToLocal(W.p.copy(point));
    W.live = 0.5;
    if (W.job && (H.job === W.job || H.next === W.job)) return;
    W.at = null;
    W.job = this.follow(side, (G, h, t, dt) => {
      W.live -= dt;
      if (W.live <= 0) return false;
      // the hand goes after the place he looks at, and rubs
      if (!W.at) W.at = W.p.clone(); else W.at.lerp(W.p, 1 - Math.exp(-11 * dt));
      const r = 0.03 * smoothstep(0.3, 0.6, t), u = t * 8.5;
      this._onGlass(G, h, W.at, Math.cos(u) * r, Math.sin(u) * r * 0.8);
      return undefined;
    }, { dur: 0.4 });
  }
  /** the flat hand on the glass nearest to a point of the cab, fingers up and forward, moved by u along and v up the pane */
  _onGlass(G, h, at, u, v) {
    const t = this.body.vehicle, cab = t.bodyInner, n = (this._gn ||= V());
    cab.localToWorld(_p.copy(at));
    const pane = t.glass.paneAt(_p, 0.2)?.pane || t.glass.panes[this.friend ? 'fl' : 'windshield'];
    _n(n, pane, cab, G.P);
    cab.localToWorld(_p.copy(at));
    cab.getWorldQuaternion(_q);
    _T.set(0, 1, 0).applyQuaternion(_q).addScaledVector(n, -_T.dot(n)).normalize(); // up along the glass
    _f.crossVectors(_T, n);
    G.P.copy(_p).addScaledVector(n, -_e.copy(_p).sub(G.P).dot(n)).addScaledVector(_f, u).addScaledVector(_T, v);
    _a.set(0.1 * h.x, 0.78, -0.62).applyQuaternion(_q).addScaledVector(n, -_a.dot(n));
    this.fp._hand(G.Q, h.m, _a, _b.copy(n));
    G.c.set(0.082 * h.m, -0.02, 0);
    G.set = this.pose('flat', h.s);
    // (low on his own window the elbow has to stay on this side of the door; higher up it hangs)
    const low = pane === t.glass.panes[this.friend ? 'fl' : 'fr'] ? 1 - smoothstep(1.04, 1.18, at.y + v) : 0, E = (h.mix ||= [0, 0, 0]);
    for (let i = 0; i < 3; i++) E[i] = WIPE_ELBOW[i] + (SIDE_ELBOW[i] - WIPE_ELBOW[i]) * low;
    G.elbow = E;
  }

  control(name, target, { hold = 0.25, live = null } = {}) {
    if (name === 'lock') return this.press();
    const K = CONTROL[name] || CONTROL.other, side = K.side || 'R';
    if (!target) return;
    const T = { t: 0, dur: 0.42, hold, K, done: false, resolve() {} };
    this.follow(side, (G, h, t, dt) => {
      const S = this.fp.S[h.s], keep = S.touch, was = S.target;
      T.t += dt;
      if (live?.() && T.t > T.dur) T.t = Math.min(T.t, T.dur + T.hold * 0.5);
      if (T.t > T.dur + T.hold) return false;
      S.touch = T;
      S.target = target;
      this.fp._onControl(S, K);
      S.touch = keep;
      S.target = was;
      G.P.copy(S.P); G.Q.copy(S.Q); G.c.copy(S.c);
      G.set = S.set;
      G.elbow = K.elbow;
    }, { dur: 0.42 });
  }

  point(dir) {
    const side = this.torch?.held ? 'L' : 'R', d = dir.clone().normalize(), cab = this.body.vehicle.bodyInner;
    d.transformDirection(_m.copy(cab.matrixWorld).invert());
    this.view((this._eyeP ||= V()), _q);
    this.follow(side, (G, h, t) => {
      if (t > 1.5) return false;
      const H = this.body.humanoid;
      H.rig.worldPos(H.chains[h.s].ia, _p);
      // out toward it from the shoulder, up into his own line of sight
      cab.localToWorld(G.P.copy(this._eyeP).addScaledVector(d, 0.62).add(_a.set(0.1 * h.x, -0.1, 0)));
      _a.copy(G.P).sub(_p).normalize();
      this.body.base.getWorldQuaternion(_q);
      _b.set(-0.35 * h.x, -1, 0).applyQuaternion(_q);
      this.fp._hand(G.Q, h.m, _a, _b);
      G.c.copy(this.fp.pads('point', h.s).index);
      G.set = this.fp.pose('point', h.s);
      G.elbow = POINT_ELBOW;
    }, { dur: 0.42, lift: 0.02 });
  }

  /**
   * What a shared moment asks of him, for as long as he holds his key (together.js):
   *   lock (the weight of his hand on the door) · window (pushes the glass up) · amulet · shake (the other one)
   */
  keep(kind, on, other) {
    const K = (this._kept ||= {}), b = this.body;
    if (!!K[kind] === !!on) return;
    K[kind] = on;
    if (kind === 'amulet' && this.friend) this.pray(on);
    else if (kind === 'amulet') b.reach(b.vehicle.anchors.amuletHang, on ? { hold: 1e6, press: false, duration: 0.35 } : { duration: 0.01, hold: 0, press: false });
    else if (kind === 'shake') this.shake(on ? other : null);
    else if (on && kind === 'window') this.follow('L', (G, h, t) => {
      if (!K.window) return false;
      _u.set(-0.72, 0.985, -0.13);
      this._onGlass(G, h, _u, 0, 0.05 * glide((t - 0.4) / 2.5) + Math.sin(t * 33) * 0.0011 * smoothstep(0.4, 0.8, t));
      return undefined;
    }, { dur: 0.4 });
    else if (on && kind === 'lock') this.press(() => K.lock);
  }
  holding(kind) { return !!this._kept?.[kind]; }
  /** The palm on top of his own door, pressed down while live() says so (once: a moment). */
  press(live = null) {
    const side = this.friend ? 'L' : 'R', cab = this.body.vehicle.bodyInner;
    this.follow(side, (G, h, t) => {
      if (live ? !live() : t > 0.75) return false;
      const k = smoothstep(0.32, 0.5, t);
      cab.localToWorld(G.P.set(0.695 * h.x, 0.892 - 0.004 * k + (live ? Math.sin(t * 29) * 0.0008 * k : 0), 0.03));
      cab.getWorldQuaternion(_q);
      this.fp._hand(G.Q, h.m, _a.set(0.16 * h.x, 0.02, -0.98).applyQuaternion(_q), _b.set(0.1 * h.x, -1, -0.05).applyQuaternion(_q));
      G.c.set(0.07 * h.m, -0.02, 0);
      G.set = this.pose('rest', h.s);
      G.elbow = DOOR_ELBOW;
      return undefined;
    }, { dur: 0.4 });
  }

  /** Palms together before the chest for as long as it lasts. */
  pray(on) {
    if (!on) { this.praying = false; return; }
    if (this.praying) return;
    this.praying = true;
    const h = this.body.humanoid, fp = this.fp;
    if (!this.amulet) this.amulet = h.holdItem('amulet', 'R');
    if (this.amulet) this.amulet.visible = true;
    for (const s of SIDES) this.follow(s, (G, H, t) => {
      if (!this.praying) {
        if (H.s === 'R' && this.amulet) this.amulet.visible = false;
        return false;
      }
      const P = fp.palms(H.s), up = glide(t / 1.1), br = Math.sin(this.t * 1.5) * 0.002;
      // (the other hand is still on its way: they meet before the chest)
      const gap = 0.0008 + (this.H.L.k < 1 || this.H.R.k < 1 ? 0.012 : 0);
      // (before his own eyes a little higher and further out, or he would never see them)
      const own = !this.eye;
      this._chest(G.P, H.x * gap, (own ? 0.03 : -0.02) + 0.03 * up + br, (own ? -0.275 : -0.235) + 0.015 * up);
      this.body.base.getWorldQuaternion(_q);
      _a.set(0, 0.94, -0.34 + 0.14 * up).applyQuaternion(_q);
      fp._pinched(G.Q, P, _a, _b.set(-H.x, 0, 0).applyQuaternion(_q));
      G.c.copy(P.c);
      G.set = P.set;
      G.elbow = PRAY_ELBOW;
    }, { dur: 0.6, lift: 0 });
  }
  /** a point before the breastbone (the seat's axes, from between the shoulders) */
  _chest(out, x, y, z) {
    const h = this.body.humanoid;
    h.rig.worldPos(h.chains.L.ia, _e);
    h.rig.worldPos(h.chains.R.ia, _f);
    this.body.base.getWorldQuaternion(_q2);
    return out.set(x, y, z).applyQuaternion(_q2).add(_e.add(_f).multiplyScalar(0.5));
  }

  shake(target) {
    this._shake = target;
    if (!target || this._shaking) return;
    this._shaking = true;
    this.follow('R', (G, H, t, dt) => {
      const o = this._shake || this._shookLast;
      if (!this._shake) return (this._shaking = false);
      this._shookLast = o;
      const h = o.humanoid, on = smoothstep(0.42, 0.55, t), ph = this.t * 21;
      h.rig.worldPos(h.chains.L.ia, G.P);
      this.body.base.getWorldQuaternion(_q);
      // on the side of his left shoulder, the finger tips over the top of it: pushing and pulling
      G.P.add(_a.set(-0.056 + Math.sin(ph) * 0.013 * on, 0.004, -0.006).applyQuaternion(_q));
      this.fp._hand(G.Q, H.m, _a.set(0.5, 0.84, -0.12).applyQuaternion(_q), _b.set(0.86, -0.5, -0.05).applyQuaternion(_q));
      G.c.set(0.074 * H.m, -0.022, 0);
      G.set = this.pose('shoulder', H.s);
      G.elbow = SHAKE_ELBOW;
      if (on > 0.5) rock(o, Math.cos(ph) * 9 * dt, Math.sin(ph * 0.5) * 2.5 * dt);
      return undefined;
    }, { dur: 0.42, lift: 0.05 });
  }

  pose(name, side) { return this.fp._set('coop.' + name, side, () => poseHand(this.body.humanoid.t, side, POSES[name])); }

  // ------------------------------------------------------------------ what the hands do when nothing else is asked
  _rest(G, H) {
    const h = this.body.humanoid, I = h.t.index, n = H.s === 'L' ? 'l' : 'r', th = I['thigh_' + n], ca = I['calf_' + n];
    h.boneFrame(th, _q);
    h.rig.worldPos(th, _p).lerp(h.rig.worldPos(ca, _e), 0.66);
    // on top of the thigh, a little inside; it slides a finger's width with every deep breath
    const br = Math.sin(this.t * 0.9 + H.x) * 0.0015;
    G.P.copy(_p).add(_e.set(-0.006 * H.x, br, 0.074).applyQuaternion(_q));
    this.fp._hand(G.Q, H.m, _a.set(0.3 * H.x, -0.95, 0.02).applyQuaternion(_q), _b.set(-0.12 * H.x, -0.05, -1).applyQuaternion(_q));
    G.c.set(0.07 * H.m, -0.019, 0);
    G.set = this.pose('rest', H.s);
    G.elbow = REST_ELBOW;
  }

  _step(dt) {
    this.t += dt;
    const fp = this.fp, h = this.body.humanoid, seat = this.body.base;
    const inCar = !!this.body.vehicle && this.body.mode === 'taxi';
    if (!inCar || fp.act) { // (a meal of his own: fphands.js has both hands)
      for (const s of SIDES) if (this.H[s].has) { this.H[s].has = false; this.H[s].was = null; if (!fp.act) fp.S[s].own = false; }
      return;
    }
    seat.updateWorldMatrix(true, false);
    for (const s of SIDES) {
      const H = this.H[s], S = fp.S[s];
      if (H.next && !(s === 'R' && this.torch?.held)) { H.job = H.next; H.next = null; }
      if (S.on && !H.job) { // (the paper, a reach of the body itself: fphands.js does it)
        if (H.has) { H.has = S.own = false; H.was = null; }
        continue;
      }
      let fn = H.job?.fn || (s === 'R' && this.torch?.wants(H) ? this.torch.fn : this.friend ? this._restFn || (this._restFn = (G, x) => this._rest(G, x)) : null);
      if (fn !== H.was) {
        // the way there starts from the pose the hand has now, in the seat's space
        if (fn && !H.has) this._now(H, S);
        H.was = fn;
        H.k = 0;
        H.t = 0;
        H.dur = H.job?.dur ?? 0.55;
        H.lift = H.job?.lift ?? 0.03;
        H.fP.copy(H.lP); H.fQ.copy(H.lQ); H.fc.copy(H.lc); H.fe.copy(H.pole);
      }
      if (fn) {
        H.t += dt;
        if (fn(H, H, H.t, dt) === false) {
          H.job = null;
          fn = this.friend ? this._restFn : null;
          if (!fn && S.own) { S.own = false; H.has = false; H.was = null; }
          if (fn) { H.was = null; this._hold(H, S, seat, dt); }
          continue;
        }
      }
      if (!fn) { if (H.has) { H.has = false; S.own = false; } continue; }
      H.k = Math.min(1, H.k + dt / H.dur);
      this._hold(H, S, seat, dt, true);
    }
  }
  /** blend from where it was to the goal, hand it to the arm solver, remember it */
  _hold(H, S, seat, dt, live = false) {
    if (live) {
      const k = glide(H.k);
      S.P.copy(H.P); S.Q.copy(H.Q); S.c.copy(H.c);
      if (k < 1) {
        _p.copy(H.fP).applyMatrix4(seat.matrixWorld);
        seat.getWorldQuaternion(_q).multiply(H.fQ);
        S.P.lerpVectors(_p, H.P, k);
        S.P.y += Math.sin(k * Math.PI) * H.lift;
        S.Q.slerpQuaternions(_q, H.Q, k);
        S.c.lerpVectors(H.fc, H.c, k);
      }
      H.pole.lerpVectors(H.fe, _e.fromArray(H.elbow), k);
      seat.worldToLocal(H.lP.copy(S.P));
      H.lQ.copy(seat.getWorldQuaternion(_q).invert()).multiply(S.Q);
      H.lc.copy(S.c);
      this._fingers(H, dt);
    } else {
      S.P.copy(H.lP).applyMatrix4(seat.matrixWorld);
      seat.getWorldQuaternion(S.Q).multiply(H.lQ);
      S.c.copy(H.lc);
    }
    S.own = true;
    S.w = 1;
    S.set = H.out;
    S.elbow = (H.el ||= [0, 0, 0]);
    H.pole.toArray(S.elbow);
    H.has = true;
  }
  /** the fingers close and open at their own pace; half way they are a little more open than at either end */
  _fingers(H, dt) {
    const rig = this.body.humanoid.rig, open = this.fp.openSet(H.s), mid = H.k < 1 ? Math.sin(glide(H.k) * Math.PI) * 0.55 : 0, k = 1 - Math.exp(-13 * dt);
    if (!H.fing) {
      H.fing = new Map();
      for (const f of H.set) { const e = { i: f.i, q: rig.bones[f.i].quaternion.clone() }; H.fing.set(f.i, e); H.out.push(e); }
    }
    for (const f of H.set) {
      const e = H.fing.get(f.i);
      if (!e) continue;
      _q.copy(f.q);
      if (mid > 0.01 && open[f.i]) _q.slerp(open[f.i], mid);
      e.q.slerp(_q, k);
    }
  }
  /** the hand as the body has it (off the wheel, out of an idle pose) */
  _now(H, S) {
    const h = this.body.humanoid, i = h.chains[H.s].ic, seat = this.body.base;
    h.boneFrame(i, H.lQ);
    H.lc.set(0.08 * H.m, -0.02, 0);
    h.rig.worldPos(i, H.lP).add(_p.copy(H.lc).multiplyScalar(h.scale).applyQuaternion(H.lQ));
    seat.worldToLocal(H.lP);
    H.lQ.premultiply(seat.getWorldQuaternion(_q).invert());
    H.pole.fromArray(S.elbow || REST_ELBOW);
    H.fing = null;
    H.out.length = 0;
  }
}
const _eu = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4();
const REST_ELBOW = [0.36, -0.86, 0.1], WIPE_ELBOW = [0.42, -0.7, 0.05], SIDE_ELBOW = [-0.6, -0.5, -0.2], POINT_ELBOW = [0.4, -0.75, 0], PRAY_ELBOW = [0.6, -0.55, 0.12], SHAKE_ELBOW = [0.1, -0.88, 0.25], DOOR_ELBOW = [0.34, -0.72, -0.25];

/** the pane's normal, pointing out of the car; `on` gets a point of its plane */
function _n(out, pane, cab, on) {
  pane.mesh.updateWorldMatrix(true, false);
  out.copy(pane.fit.nrm).transformDirection(pane.mesh.matrixWorld);
  on.copy(pane.fit.c).applyMatrix4(pane.mesh.matrixWorld);
  if (out.dot(cab.localToWorld(_e.set(0, 0.9, 0.2)).sub(on)) > 0) out.negate();
  return out;
}

/** Somebody rocks this body in its seat (it swings on the same spring as in a bend). */
export function rock(body, x, y = 0) {
  const A = body._acc;
  if (!A) return;
  A.vel.x += x;
  A.vel.y += y;
}

/** how a torch-like rod lies in this hand: thumb along _T */
export function rodHand(w, G, H, dir, tilt, r, elbow) {
  const fp = w.fp, h = fp.h, ch = h.chains[H.s];
  _T.copy(dir).normalize();
  h.boneFrame(h.t.index.spine_03, _q2);
  h.rig.worldPos(ch.ia, _p);
  _e.set(-elbow[0] * H.x, elbow[1], elbow[2]).applyQuaternion(_q2).normalize();
  _f.copy(G.P).sub(_p).addScaledVector(_e, -ch.lenA * h.scale).normalize(); // elbow to hand
  _a.copy(_f).addScaledVector(_T, -_f.dot(_T)).normalize().multiplyScalar(Math.cos(tilt)).addScaledVector(_T, Math.sin(tilt));
  _b.crossVectors(_a, _T).multiplyScalar(H.m);
  fp._hand(G.Q, H.m, _a, _b);
  const grip = fp.grips._closed(H.s, r, tilt, 0);
  G.c.copy(grip.c);
  G.set = grip.set;
  G.elbow = elbow;
}
export { glide };
