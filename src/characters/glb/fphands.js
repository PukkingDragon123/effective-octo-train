// Ton's hands on the things he holds, in first person. Runs after the camera and after whoever moves the thing
// (order 57), so a hand is always exactly on it: the arm is solved again from the shoulder for the final pose.
//
//   grab(side, target, kind)  drop(side)  hold(kind)     one thing in the hand (PlayerBody.reach / hold use these)
//   wai({ sticks, secs, onTouch }) -> Promise             palms together, with or without incense between them
//   plant(sticks, spot, { onPlant }) -> Promise           thumb and two fingers put the incense into the pot
//   eatChips(bag, { crisp, bites, onRip, onTake, onBite, wipe }) -> Promise      rips the bag, eats, wipes his fingers
//
// kinds: sheet, sticks, tray, cloth, bag, bottle, amulet, keys. Every one has its own closed fingers (grip.js),
// which way the hand lies on the thing, and where the elbow hangs. All vectors below are in the view's axes
// (x right, y up, z toward the eye) for the RIGHT hand; the left hand mirrors x.
import * as THREE from 'three';
import { JointWeight } from './joints.js';
import { engine } from '../../core/Engine.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { solveTwoBone } from './rig.js';
import { GripHands, farEnd } from './griphands.js';
import { fingerPads, heldSheet, handSize, poseHand, solveTubeGrip, solvePinchGrip, solveSheetGrip, solvePalms, SHEET_AT } from './grip.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V(), _a = V(), _n = V(), _b = V(), _x = V(), _w = V(), _e = V(), _pole = V(), _s = V(), _t = V();
const _k0 = new THREE.Quaternion(), _k1 = new THREE.Quaternion(), _k2 = new THREE.Quaternion();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _Q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _eu = new THREE.Euler(0, 0, 0, 'YXZ');
const SIDES = ['L', 'R'];
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
/** 0..1 with a small overshoot that dies away: how a real hand arrives */
const settle = (x) => (x <= 0 ? 0 : x >= 1.6 ? 1 : 1 - Math.exp(-5.2 * x) * Math.cos(5.4 * x) * (1 - smoothstep(1.1, 1.6, x)));

// ---- closed hands: angles of [knuckle, middle, end joint, spread] and the thumb [bend, across the palm, middle, end]
const POSES = {
  // palms together: a lotus bud, the fingers side by side and a little bent (the thumbs: solvePalms)
  wai: { index: [0.07, 0.1, 0.03], middle: [0.05, 0.11, 0.04], ring: [0.06, 0.12, 0.05], pinky: [0.1, 0.15, 0.06], spread: -0.035 },
  // under the rim of a tray: the fingers carry it, the thumb lies on the rim
  tray: { index: [0.42, 0.5, 0.26], middle: [0.5, 0.56, 0.3], ring: [0.58, 0.62, 0.34], pinky: [0.66, 0.66, 0.36], thumb: [0.1, 0.62, 0.3, 0.25] },
  keys: { index: [0.75, 0.95, 0.5], middle: [0.95, 1.1, 0.6], ring: [1.08, 1.2, 0.66], pinky: [1.15, 1.22, 0.7], thumb: [0.25, 0.75, 0.35, 0.3] },
  // round the side of a bag full of air: four fingers behind, thumb in front
  bag: { index: [0.3, 0.42, 0.3], middle: [0.36, 0.5, 0.32], ring: [0.46, 0.58, 0.36], pinky: [0.6, 0.66, 0.4], thumb: [0.05, 0.85, 0.2, 0.22] },
  // off the rim / the grip: long fingers, a little bent
  open: { index: [-0.1, 0.24, 0.12], middle: [-0.06, 0.26, 0.14], ring: [-0.03, 0.3, 0.16], pinky: [-0.02, 0.32, 0.18], thumb: [-0.25, 0.05, 0.1, 0.05], spread: 0.05 },
  // two fingers out over the brake lever, and pulling it
  lever0: { index: [0.18, 0.3, 0.42], middle: [0.2, 0.34, 0.45], ring: [0.9, 1.1, 0.6], pinky: [1, 1.15, 0.6], thumb: [0.1, 0.6, 0.3, 0.3] },
  lever1: { index: [0.42, 0.86, 0.62], middle: [0.46, 0.92, 0.66], ring: [0.9, 1.1, 0.6], pinky: [1, 1.15, 0.6], thumb: [0.1, 0.6, 0.3, 0.3] },
  // the ball of the gear lever in the hollow of the hand; the heel of the hand on the horn; a finger on a switch
  knob: { index: [0.55, 0.62, 0.4], middle: [0.62, 0.7, 0.42], ring: [0.68, 0.76, 0.44], pinky: [0.72, 0.8, 0.46], thumb: [0.2, 0.55, 0.35, 0.4] },
  heel: { index: [-0.02, 0.3, 0.2], middle: [0.02, 0.34, 0.22], ring: [0.06, 0.38, 0.24], pinky: [0.1, 0.42, 0.26], thumb: [-0.1, 0.15, 0.2, 0.15], spread: 0.05 },
  flick: { index: [0.16, 0.3, 0.18], middle: [0.24, 0.36, 0.2], ring: [0.62, 0.86, 0.5], pinky: [0.78, 0.95, 0.55], thumb: [0.05, 0.4, 0.3, 0.3] },
  point: { index: [0.12, 0.2, 0.12], middle: [0.85, 1.1, 0.6], ring: [0.98, 1.2, 0.62], pinky: [1.05, 1.2, 0.62], thumb: [0.2, 0.7, 0.4, 0.45] },
  loose: { index: [0.28, 0.42, 0.22], middle: [0.36, 0.5, 0.26], ring: [0.44, 0.56, 0.3], pinky: [0.5, 0.6, 0.32], thumb: [0.12, 0.25, 0.16, 0.12] },
};

// eating from a bag: along / palm (bag's axes) of the hand that holds it, fingers / thumb-to-index of the one that digs, and at the lips
const EAT = { hold: [0.62, 0.42, -0.66], palm: [0.62, 0, 0.78], dig: [-0.36, -0.74, -0.57], digN: [-0.3, 0.4, -0.86], lips: [-0.62, 0.42, 0.66], lipsN: [-0.25, 0.75, -0.6] };

// how the hand lies on the thing. along: wrist to knuckles, palm: what the palm faces, elbow: from the shoulder (chest frame)
const KINDS = {
  sticks: { rod: true, at: [0, 0.045, 0], along: [-0.75, 0.05, -0.66], elbow: [0.24, -0.8, 0.12] },
  bottle: { tube: 0.03, along: [-0.5, 0.05, -0.86], elbow: [0.24, -0.8, 0.1] },
  amulet: { tube: 0.012, along: [0.5, 0.3, -0.8], elbow: [0.3, -0.7, 0.1] },
  cloth: { pinch: true, at: [0, -0.001, 0], along: [-0.66, 0.28, -0.7], n: [-0.5, 0.15, -0.85], elbow: [0.24, -0.8, 0.12] },
  tray: { pose: 'tray', two: true, at: [0.126, 0.004, 0.02], c: [0.09, 0.028, 0.012], along: [-0.36, 0.16, -0.92], palm: [-0.74, 0.66, 0.1], elbow: [0.3, -0.8, 0.05] },
  bag: { pose: 'bag', at: [0.062, -0.03, 0], c: [0.075, 0.034, 0.012], along: [-0.52, 0.5, -0.69], palm: [-0.72, 0.12, 0.62], elbow: [0.3, -0.8, 0.08] },
  keys: { pose: 'keys', view: [0.13, -0.165, -0.34], c: [0.08, 0.03, 0], along: [-0.5, 0.42, -0.76], palm: [-0.62, 0.42, 0.66], elbow: [0.26, -0.8, 0.12] },
  sheet: { elbow: [0.34, -0.78, 0.02] },
  wai: { palms: true, two: true, view: [0.0006, -0.165, -0.275], along: [0, 0.955, -0.2], n: [-1, 0, 0], elbow: [0.62, -0.5, 0.16] },
};
// a control of the car, touched for a moment. contact: which part of the hand; along / palm in the seat's axes
const TOUCH = {
  horn: { pose: 'heel', c: [0.05, 0.03, -0.004], along: [-0.12, 0.72, -0.68], palm: [0, -0.66, -0.75], elbow: [0.42, -0.72, -0.02], in: 0.02 },
  stalk: { pose: 'flick', pad: 'index', end: 1, along: [-0.2, -0.05, -0.98], palm: [-0.35, -0.93, 0], elbow: [0.44, -0.74, 0], in: 0.012 },
  gear: { pose: 'knob', c: [0.076, 0.04, 0.002], end: 1, along: [0.16, -0.3, -0.94], palm: [-0.12, -0.96, 0.25], elbow: [0.4, -0.75, -0.2], in: 0.03 },
  lever: { rod: 0.016, end: 0.72, elbow: [0.4, -0.6, -0.4], in: 0.02 },
  crank: { pose: 'knob', c: [0.076, 0.036, 0.002], end: 1, along: [0.3, -0.35, -0.89], palm: [0.94, -0.3, 0.1], elbow: [0.3, -0.8, -0.2], in: 0.02 },
  twist: { pinch: true, along: [0, -0.05, -1], n: [0, -1, 0.05], elbow: [0.4, -0.75, 0], in: 0.015, roll: 0.55 },
  point: { pose: 'point', pad: 'index', reach: true, elbow: [0.4, -0.75, 0], in: 0.02 },
};
const NAMES = [[/incense|stick/i, 'sticks'], [/tray|plate|offering/i, 'tray'], [/cloth|strip|garland/i, 'cloth'], [/chip|bag/i, 'bag'], [/bottle|can|jug|oil/i, 'bottle'], [/amulet/i, 'amulet']];
/** what kind of thing a grip point belongs to */
export function kindOf(target) {
  if (heldSheet.root && target.parent === heldSheet.root) return 'sheet';
  for (let o = target, k = 0; o && k < 3; o = o.parent, k++) for (const [re, kind] of NAMES) if (re.test(o.name)) return kind;
  return 'sticks';
}

/** Open a pillow bag along its top edge, k 0..1: the two faces part and roll outward, the seal hangs in two lips. */
export function tearBag(bag, k, size = [0.15, 0.21]) {
  const mesh = bag.isMesh ? bag : bag.children.find((o) => o.isMesh);
  const P = mesh?.geometry?.attributes.position;
  if (!P) return;
  const G = mesh.geometry, base = (G.userData.shut ||= P.array.slice()), n = P.count, H = size[1] / 2, W = size[0] / 2, D = 0.05;
  // vertices on the seam belong to a face by their order: first half front, second half back (z tells them apart lower down)
  const front = (G.userData.front ||= (() => { const f = new Int8Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) if (i < n / 2) a += base[i * 3 + 2]; else b += base[i * 3 + 2]; for (let i = 0; i < n; i++) f[i] = (i < n / 2) === a >= b ? 1 : -1; return f; })());
  for (let i = 0; i < n; i++) {
    const x = base[i * 3], y = base[i * 3 + 1], v = clamp((y - (H - D)) / D, 0, 1);
    if (!v) continue;
    const u = clamp(1 - (x / W) ** 2, 0, 1), s = front[i], jag = Math.sin(x * 210 + s) * 0.0016 + Math.sin(x * 517) * 0.0009;
    P.array[i * 3 + 2] = base[i * 3 + 2] + s * k * (0.024 * u * v * (0.6 + 0.4 * v) + 0.006 * u * v * v * (s > 0 ? 1 : 0.3));
    P.array[i * 3 + 1] = y - k * v * v * (0.012 * u * (s > 0 ? 1.25 : 0.6) + jag);
    P.array[i * 3] = x * (1 - 0.1 * k * v);
  }
  P.needsUpdate = true;
  if (G.attributes.normal && !G.attributes.normal.array.length) G.deleteAttribute('normal'); // (let go after the upload: render/slimGeometry.js)
  G.computeVertexNormals();
}

export class FPHands {
  constructor(player) {
    this.p = player;
    this.h = player.humanoid;
    this.size = handSize(this.h.t);
    this.S = { L: this._side('L'), R: this._side('R') };
    this.sets = {};
    this.grips = new GripHands(this);
    this.gripW = 0;
    this.yaw = 0;
    this.act = null; // a running wai / plant / meal
    this.view = { p: V(), q: new THREE.Quaternion() };
    this.t = 0;
    this._off = engine.onUpdate((dt) => this.late(dt), 57);
  }
  _side(s) { return { s, m: s === 'L' ? 1 : -1, x: s === 'L' ? -1 : 1, target: null, kind: null, on: false, t: 0, w: 0, pole: V(), poleOn: false, P: V(), Q: new THREE.Quaternion(), c: V(), set: null, wrist: V(), lP: V(), lQ: new THREE.Quaternion(), has: false, elbow: KINDS.sticks.elbow, touch: null, own: false, grip: null }; }
  dispose() { this._off(); }
  get busy() { return !!this.act; }

  // ------------------------------------------------------------------ fingers (solved once, kept)
  _set(name, side, make) { return (this.sets[name + side] ||= make()); }
  pose(name, side) { return this._set(name, side, () => poseHand(this.h.t, side, POSES[name])); }
  _byBone(name, side) { return this._set(name + 'By', side, () => { const m = []; for (const f of poseHand(this.h.t, side, POSES[name])) m[f.i] = f.q; return m; }); }
  openSet(side) { return this._byBone('open', side); }
  leverSet(side, k) { return this._byBone(k ? 'lever1' : 'lever0', side); }
  pads(name, side) { return this._set(name + 'Pads', side, () => fingerPads(this.h.t, side, POSES[name])); }
  /** closed on a rod of radius r: { set, c } (c: the rod's middle from the wrist, in the hand's rest frame) */
  tube(r, side) {
    return this._set('tube' + r, side, () => {
      const t = this.h.t, m = side === 'L' ? 1 : -1, c = V(m * 0.082 * this.size, -0.0195 * this.size - r / this.h.scale, 0);
      return { set: solveTubeGrip(t, side, c.clone().add(t.Gp[t.index[side === 'L' ? 'hand_l' : 'hand_r']]), V(0, 0, 1), r / this.h.scale), c };
    });
  }
  pinch(side) {
    return this._set('pinch', side, () => {
      const G = solvePinchGrip(this.h.t, side), m = side === 'L' ? 1 : -1;
      return { ...G, c: V(0.085 * m, -0.02, 0).add(G.C), inv: new THREE.Matrix4().makeBasis(G.d, G.n, V().crossVectors(G.d, G.n)).transpose() };
    });
  }
  palms(side) {
    return this._set('palms', side, () => {
      const G = solvePalms(this.h.t, side, POSES.wai);
      return { ...G, c: G.C, inv: new THREE.Matrix4().makeBasis(G.d, G.n, V().crossVectors(G.d, G.n)).transpose() };
    });
  }
  sheet(side) { return this._set('sheet', side, () => solveSheetGrip(this.h.t, side)); }

  // ------------------------------------------------------------------ taking and letting go
  grab(side, target, kind) {
    const S = this.S[side];
    if (S.target !== target || S.kind !== kind) { S.target = target; S.kind = kind; if (!S.on) S.t = 0; }
    S.on = true;
    const K = KINDS[kind];
    if (!K?.two) this._second(side);
    if (K?.two) { const O = this.S[side === 'L' ? 'R' : 'L']; O.target = target; O.kind = kind; O.on = true; O.t = 0; O.second = true; }
  }
  drop(side) {
    const S = this.S[side];
    S.on = false;
    this._second(side);
  }
  /** the other hand was only there to help */
  _second(side) { const O = this.S[side === 'L' ? 'R' : 'L']; if (O.second) O.on = O.second = false; }
  /** Press, pull or turn something in the car: resolves when the hand is there; then it goes back to what it did. */
  touch(side, target, kind, { duration = 0.42, hold = 0.25 } = {}) {
    const S = this.S[side];
    if (S.on && !S.touch) return Promise.resolve(false); // that hand is full
    S.touch?.resolve(false);
    return new Promise((resolve) => {
      S.touch = { t: 0, dur: duration, hold: Math.max(hold, 0.16), resolve, done: false, K: TOUCH[kind] || TOUCH.point };
      S.kind = kind; S.target = target; S.on = true; S.t = 0;
    });
  }
  /** what the hand does with a part of the car */
  static control(name) {
    return { horn: 'horn', headlights: 'stalk', indicator: 'stalk', wipers: 'stalk', gear: 'gear', handbrake: 'lever', window: 'crank', door: 'crank', radio: 'twist', radioTune: 'twist', key: 'twist', ignition: 'twist' }[name] || 'point';
  }
  /** PlayerBody.hold: something that hangs from the hand itself (asked for every frame) */
  carry(kind) { this._carry = kind === 'amulet' ? 'wai' : 'keys'; }
  /** carries this target already? (PlayerBody.reach: hold 0 = let go) */
  has(target) { return this.S.L.target === target && this.S.L.on ? 'L' : this.S.R.target === target && this.S.R.on ? 'R' : null; }

  // ------------------------------------------------------------------ helpers in the view's frame
  _view(out, x, y, z) { return out.set(x, y, z).applyQuaternion(this.view.q).add(this.view.p); }
  _dir(out, a, sx) { return out.set(a[0] * sx, a[1], a[2]).applyQuaternion(this.view.q); }
  /** hand orientation (rest frame to world) from the way it points and what the palm faces */
  _hand(out, m, along, palm) {
    _x.copy(along).normalize();
    _b.copy(palm).addScaledVector(_x, -palm.dot(_x)).normalize().negate(); // the back of the hand
    _n.crossVectors(_x, _b).multiplyScalar(m);
    return out.setFromRotationMatrix(_m.makeBasis(_x.multiplyScalar(m), _b, _n));
  }
  /** pinched between thumb and index: d the way the finger tips point, n from the thumb to the index */
  _pinched(out, G, d, n) {
    _x.copy(d).normalize();
    _b.copy(n).addScaledVector(_x, -n.dot(_x)).normalize();
    return out.setFromRotationMatrix(_m.makeBasis(_x, _b, _n.crossVectors(_x, _b)).multiply(G.inv));
  }

  // ------------------------------------------------------------------ after everything moved
  late(dt) {
    const h = this.h, p = this.p, cam = engine.camera;
    if (h.disposed || !p.root.visible) return;
    this.t += dt;
    cam.updateWorldMatrix(true, false);
    this.view.p.setFromMatrixPosition(cam.matrixWorld);
    this.view.q.setFromRotationMatrix(cam.matrixWorld);
    // the sheet held up to read: PlayerActions / the wallet ask for the left hand through holdReq
    const L = this.S.L, sheet = heldSheet.root?.visible && h.holdReq?.at === 'read' && heldSheet.L;
    if (sheet && !(L.on && L.kind === 'sheet')) { L.kind = 'sheet'; L.target = null; L.on = true; L.t = 0; L.read = true; } else if (!sheet && L.read) { L.on = false; L.read = false; }
    const R = this.S.R;
    if (this._carry) {
      if (!R.on || R.kind !== this._carry) this.grab('R', null, this._carry);
      R.car = true;
      this._carry = null;
    } else if (R.car) { this.drop('R'); R.car = false; }
    this.act?.step(dt);
    this._shoulders(dt);
    const G = this.grips, onGrip = !!G.kind && !!p.vehicle && p._grips?.length === 2;
    this.gripW = onGrip ? Math.min(1, this.gripW + dt / 0.5) : 0;
    if (onGrip) {
      for (const k of SIDES) G.H[k].own = !(this.S[k].on || this.S[k].own || this.S[k].w > 0.55);
      G.step(dt);
    }
    for (const k of SIDES) {
      const S = this.S[k], own = S.own;
      let posed = false;
      S.t += dt;
      if (S.touch) this._touching(S, dt);
      const to = S.on || own ? 1 : 0;
      S.w = to ? Math.min(1, S.w + dt / (S.touch ? S.touch.dur : 0.34)) : Math.max(0, S.w - dt / 0.36);
      if (onGrip && S.w < 1 && h.ik.hand[k].target === p._grips[k === 'L' ? 0 : 1]) {
        // the wheel or the bars, unless the body is doing something else with that hand (Humanoid's requests)
        const H = G.H[k], w = this.gripW * (1 - smoothstep(0, 1, h.req[k]?.w || 0));
        if (w > 0.002) { this._arm(H, w, dt); G.fingers(H, w); posed = true; }
        this._follow(H, p._grips[k === 'L' ? 0 : 1]);
      }
      if (S.w <= 0) { S.poleOn = false; if (posed) h.rig.update(h.chains[k].ic); continue; }
      if (S.on && !own) this._place(S, dt);
      // on its way back the hand starts from where it was in the seat (a car drives on)
      if (to) { this.p.base.worldToLocal(S.lP.copy(S.P)); S.lQ.copy(this.p.base.getWorldQuaternion(_q).invert()).multiply(S.Q); } else { S.P.copy(S.lP).applyMatrix4(this.p.base.matrixWorld); this.p.base.getWorldQuaternion(S.Q).multiply(S.lQ); }
      if (S.set) { this._arm(S, ease(S.w), dt); this._fingers(S, ease(S.w)); posed = true; }
      if (posed) h.rig.update(h.chains[k].ic);
    }
    // his own arms have weight too: whatever was asked, no joint of them jumps (joints.js)
    const J = (this.joints ||= new JointWeight(['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'].flatMap((n) => [n + 'l', n + 'r']).map((n) => h.rig.bones[h.t.index[n]]), { max: 15, accel: 240 }));
    if (this.vehWas !== p.vehicle) { this.vehWas = p.vehicle; J.reset(); }
    J.apply(dt);
    h.rig.update(h.t.index.clavicle_l); h.rig.update(h.t.index.clavicle_r);
  }

  /** too far for the arm alone: the shoulder goes with it (from where the hand had to be a frame ago, in the seat's space) */
  _shoulders(dt) {
    const h = this.h, rig = h.rig, I = h.t.index;
    let yaw = 0;
    this.p.base.updateWorldMatrix(true, false);
    for (const k of SIDES) {
      const S = this.S[k], ch = h.chains[k];
      if (S.w <= 0 || !S.has) { S.has = false; continue; }
      _w.copy(S.wrist).applyMatrix4(this.p.base.matrixWorld);
      const far = _w.distanceTo(rig.worldPos(ch.ia, _s)) - 0.93 * (ch.lenA + ch.lenB) * h.scale;
      if (far > 0) yaw -= S.m * Math.min(0.5, far / 0.16) * ease(S.w);
    }
    this.yaw = damp(this.yaw, yaw, 9, dt);
    if (Math.abs(this.yaw) < 0.004) return;
    rig.addEuler(I.spine_02, 0, this.yaw * 0.35, 0);
    rig.addEuler(I.spine_03, 0, this.yaw * 0.65, 0);
    const s = this.yaw < 0 ? 'l' : 'r', ic = I['clavicle_' + s];
    if (ic !== undefined) rig.addEuler(ic, 0, this.yaw * 0.6, 0);
    rig.update(I.spine_02);
  }

  /** the grip point Humanoid's own arm pass aims at goes where the hand is (so nothing jumps when they blend) */
  _follow(H, grip) {
    if (!grip.parent) return;
    grip.parent.getWorldQuaternion(_q).invert();
    grip.parent.worldToLocal(grip.position.copy(H.P));
    _x.set(H.m, 0, 0).applyQuaternion(H.Q).negate(); // z = back along the hand, y = its back
    _b.set(0, 1, 0).applyQuaternion(H.Q);
    grip.quaternion.setFromRotationMatrix(_m.makeBasis(_n.crossVectors(_b, _x), _b, _x)).premultiply(_q);
  }

  _touching(S, dt) {
    const T = S.touch;
    T.t += dt;
    if (!T.done && T.t >= T.dur) { T.done = true; T.resolve(true); }
    if (T.t >= T.dur + T.hold) { S.on = false; S.touch = null; }
  }
  /** a hand on a control: the part that touches, how it lies there, and the last centimetres of the way in */
  _onControl(S, K) {
    const T = S.target, B = S.touch, end = K.end && T.isObject3D ? farEnd(T) : null, sx = S.x;
    if (T.isObject3D && !T.parent) return;
    if (T.isObject3D) { T.updateWorldMatrix(true, false); if (end) S.P.copy(end.p).multiplyScalar(K.end).applyMatrix4(T.matrixWorld); else S.P.setFromMatrixPosition(T.matrixWorld); } else S.P.copy(T);
    const press = B ? smoothstep(0.55, 1, B.t / B.dur) : 1, give = 1 - press;
    S.elbow = K.elbow;
    if (K.rod) {
      S.grip = this.grips._closed(S.s, K.rod, 0.1, 0);
      this.grips.alongRod(S, end.a, T, give * K.in);
      S.set = S.grip.set;
      return;
    }
    this.p.base.getWorldQuaternion(_q);
    if (K.reach) {
      // the finger points the way the arm comes
      this.h.rig.worldPos(this.h.chains[S.s].ia, _s);
      _a.copy(S.P).sub(_s).normalize();
      _a.y += 0.12;
      _p.set(-0.25 * sx, -1, 0).applyQuaternion(_q);
    } else {
      _a.set(K.along[0] * sx, K.along[1], K.along[2]).applyQuaternion(_q);
      const n = K.palm || K.n;
      _p.set(n[0] * sx, n[1], n[2]).applyQuaternion(_q);
    }
    _t.copy(K.pinch || K.pad ? _a : _p).normalize(); // the way in
    S.P.addScaledVector(_t, -give * K.in - (K.pose === 'flick' ? 0 : 0));
    if (K.pinch) {
      const G = this.pinch(S.s);
      if (K.roll && B) _p.applyAxisAngle(_t, sx * K.roll * (smoothstep(B.dur, B.dur + B.hold, B.t) - 0.4));
      this._pinched(S.Q, G, _a, _p);
      S.c.copy(G.c); S.set = G.set;
      return;
    }
    this._hand(S.Q, S.m, _a, _p);
    if (K.pad) S.c.copy(this.pads(K.pose, S.s)[K.pad]);
    else S.c.set(K.c[0] * S.m, -K.c[1], K.c[2]);
    S.set = this.pose(K.pose, S.s);
  }

  /** where the hand has to be for the thing it holds */
  _place(S, dt) {
    if (TOUCH[S.kind]) return this._onControl(S, TOUCH[S.kind]);
    const K = KINDS[S.kind] || KINDS.sticks, T = S.target;
    S.elbow = K.elbow;
    if (S.kind === 'sheet') return this._onSheet(S);
    if (!K.view && !T?.parent) return; // (taken out of the scene while he still holds it: the hand stays where it was)
    if (T) { T.updateWorldMatrix(true, false); S.P.setFromMatrixPosition(T.matrixWorld); }
    if (K.at && T?.parent) { S.P.set(K.at[0] * S.x, K.at[1], K.at[2]); T.parent.updateWorldMatrix(true, false); T.parent.localToWorld(S.P); }
    if (K.view) { // nothing outside: the thing hangs from the hand itself, which comes up into the picture and breathes
      const k = settle(S.t / 0.62), y = Math.sin(this.t * 1.55) * 0.0022;
      this._view(S.P, K.view[0] * S.x + (1 - k) * 0.05 * S.x, K.view[1] - (1 - k) * 0.16 + y, K.view[2] + (1 - k) * 0.06);
    }
    this._dir(_a, K.along, S.x);
    if (K.rod) {
      // a thin upright thing between the thumb (near the eye) and the first fingers
      const G = this.pinch(S.s);
      T.parent.getWorldQuaternion(_q);
      _e.set(0, 1, 0).applyQuaternion(_q);
      _a.addScaledVector(_e, -_a.dot(_e)).normalize();
      this._pinched(S.Q, G, _a, _p.crossVectors(_e, _a).multiplyScalar(S.m));
      S.c.copy(G.c); S.set = G.set;
    } else if (K.tube) {
      const G = this.tube(K.tube, S.s);
      // the rod runs through the fist: the hand turns until the rod crosses the palm
      (T?.parent || T).getWorldQuaternion(_q);
      _e.set(0, 1, 0).applyQuaternion(_q);
      _a.addScaledVector(_e, -_a.dot(_e)).normalize();
      _p.crossVectors(_e, _a).multiplyScalar(-S.m);
      this._hand(S.Q, S.m, _a, _p);
      S.c.copy(G.c); S.set = G.set;
    } else if (K.pinch || K.palms) {
      const G = K.palms ? this.palms(S.s) : this.pinch(S.s);
      this._pinched(S.Q, G, _a, this._dir(_p, K.n, S.x));
      S.c.copy(G.c); S.set = G.set;
    } else {
      this._hand(S.Q, S.m, _a, this._dir(_p, K.palm, S.x));
      S.c.set(K.c[0] * S.m, -K.c[1], K.c[2]);
      S.set = this.pose(K.pose, S.s);
    }
  }

  _onSheet(S) {
    const E = heldSheet[S.s], root = heldSheet.root;
    if (!E || !root) return;
    root.updateWorldMatrix(true, false);
    S.P.copy(E.pos).applyMatrix4(root.matrixWorld);
    _q.setFromRotationMatrix(_m.extractRotation(root.matrixWorld));
    _a.copy(E.along).applyQuaternion(_q);
    if (E.pinch) {
      const G = this.pinch(S.s);
      this._pinched(S.Q, G, _a, _p.copy(E.normal).applyQuaternion(_q));
      S.c.copy(G.c); S.set = G.set;
    } else {
      // behind the page, the palm toward the reader; the fingers go on the way the forearm comes, turned in a little
      _p.set(0, 0, 1).applyQuaternion(_q);
      this.h.rig.worldPos(this.h.chains[S.s].ib, _s);
      _t.copy(S.P).sub(_s).normalize();
      _a.multiplyScalar(S.s === 'L' ? 0.5 : 0.62).add(_t);
      _a.addScaledVector(_p, -_a.dot(_p)).normalize().addScaledVector(_p, -0.17); // the finger tips stay clear behind it
      this._hand(S.Q, S.m, _a, _p);
      S.c.set(SHEET_AT[0] * this.size * S.m, -SHEET_AT[1], 0);
      S.set = this.sheet(S.s);
    }
    // still down by the pocket, out of sight: the hand lies the way the forearm comes and only turns to the page as it rises
    _w.copy(S.P).sub(this.view.p).applyQuaternion(_q2.copy(this.view.q).invert());
    const seen = smoothstep(-1.55, -0.75, _w.y / Math.max(0.08, -_w.z));
    if (seen < 1) {
      this.h.rig.worldPos(this.h.chains[S.s].ia, _s);
      _a.copy(S.P).sub(_s).normalize();
      this.p.base.getWorldQuaternion(_q);
      _p.set(-0.95 * S.x, 0.1, -0.3).applyQuaternion(_q);
      this._hand(_Q, S.m, _a, _p);
      S.Q.copy(_Q.slerp(S.Q, seen));
    }
  }

  /** the arm from the shoulder to the hand pose of S, blended over what the body does by itself */
  _arm(S, w, dt) {
    const h = this.h, rig = h.rig, I = h.t.index, s = S.s, ch = h.chains[s], ih = ch.ic, H = rig.bones[ih];
    // the elbow hangs (chest frame), and never jumps
    h.boneFrame(I.spine_03, _q2);
    const e = S.elbow || KINDS.sticks.elbow;
    _pole.set(-e[0] * S.x, e[1], e[2]).applyQuaternion(_q2);
    if (!S.poleOn) { S.pole.copy(_pole); S.poleOn = true; } else S.pole.lerp(_pole, 1 - Math.exp(-9 * dt));
    rig.worldPos(ch.ia, _s);
    _pole.copy(_s).add(S.pole);
    _w.copy(S.c).multiplyScalar(-h.scale).applyQuaternion(S.Q).add(S.P);
    if (S.wrist) { this.p.base.worldToLocal(S.wrist.copy(_w)); S.has = true; }
    // solved in full, then blended joint by joint from what the body does: the hand travels in an arc
    const A = rig.bones[ch.ia], B = rig.bones[ch.ib];
    if (w < 1) { _k0.copy(A.quaternion); _k1.copy(B.quaternion); _k2.copy(H.quaternion); }
    _Q.copy(S.Q).multiply(h.t.Gq[ih]);
    // the wrist only bends so far: whatever it could not do the arm makes up, so the fingers stay on the thing
    for (let k = 0; k < 3; k++) {
      solveTwoBone(rig, ch, _w, _pole, 1, h.scale);
      rig.setWorldQuat(ih, _Q, 1);
      H.updateMatrixWorld(true);
      h._spreadTwist(s, 1);
      if (k === 2) break;
      h._limitWrist(s);
      H.getWorldQuaternion(_Q);
      h.boneFrame(ih, _q2);
      _w.copy(S.P).sub(_t.copy(S.c).multiplyScalar(h.scale).applyQuaternion(_q2));
    }
    if (w < 1) {
      A.quaternion.copy(_k0.slerp(A.quaternion, w));
      B.quaternion.copy(_k1.slerp(B.quaternion, w));
      H.quaternion.copy(_k2.slerp(H.quaternion, w));
      A.updateMatrixWorld(true);
    }
  }
  /** its fingers: they open on the way and close when they are there */
  _fingers(S, w) {
    const rig = this.h.rig, open = this.openSet(S.s), q = S.own ? 0 : Math.sin(Math.min(1, w) * Math.PI) * 0.7;
    for (const f of S.set) {
      const b = rig.bones[f.i].quaternion.slerp(f.q, w);
      if (q > 0.01) b.slerp(open[f.i], q);
    }
  }

  // ------------------------------------------------------------------ acts: several steps with both hands
  _run(act) {
    this.stop();
    return new Promise((res) => {
      this.act = act;
      act.t = 0;
      act.done = (ok) => { if (this.act !== act) return; this.act = null; this.S.L.own = this.S.R.own = false; act.end?.(ok); res(ok); };
    });
  }
  /** break off a running wai / meal */
  stop() { this.act?.done(false); }

  /** Palms together before the chest, up to the face, a slow bow, and down again. */
  wai({ sticks = null, secs = 3.2, onTouch = null } = {}) {
    const F = this, L = this.S.L, R = this.S.R, G = { L: this.palms('L'), R: this.palms('R') };
    const both = [L, R];
    let touched = false;
    const act = {
      step(dt) {
        act.t += dt;
        const t = act.t, up = ease((t - 0.45) / 0.55) * (1 - ease((t - secs + 0.75) / 0.6)), shut = settle(t / 0.5);
        const br = Math.sin(F.t * 1.5) * 0.0015;
        // before the chest, then the thumbs come to the chin and the finger tips to the brow
        const y = -0.2 + 0.062 * up + br, z = -0.3 + 0.045 * up, gap = (sticks ? 0.0028 : 0.0006) + Math.max(0, 1 - shut) * 0.07;
        for (const S of both) {
          S.own = t < secs - 0.12;
          S.set = G[S.s].set;
          S.elbow = act.elbow;
          F._view(S.P, S.x * gap, y, z);
          F._pinched(S.Q, G[S.s], _a.set(0, 0.955, -0.3 + 0.16 * up).applyQuaternion(F.view.q), _p.set(-S.x, 0, 0).applyQuaternion(F.view.q));
          S.c.copy(G[S.s].c);
        }
        if (sticks) {
          // the three sticks stand between the palms, their foot under the thumbs
          F._view(_p, 0, y - 0.035, z + 0.004);
          const k = ease(t / 0.4) * (1 - ease((t - secs + 0.3) / 0.3));
          _q.copy(F.view.q).multiply(_q2.setFromEuler(_eu.set(-0.3 + 0.16 * up, 0, 0)));
          sticks.position.lerp(_p, k);
          sticks.quaternion.slerp(_q, k);
        }
        if (!touched && t > 0.5) { touched = true; onTouch?.(); }
        if (t >= secs) act.done(true);
      },
      elbow: [0.62, -0.5, 0.16],
    };
    return this._run(act);
  }

  /** The incense goes into the pot: thumb and two fingers bring it down, press it into the sand and let go. */
  plant(sticks, spot, { onPlant = null } = {}) {
    const F = this, R = this.S.R, G = this.pinch('R'), from = sticks.position.clone(), fromQ = sticks.quaternion.clone(), to = V(), toQ = new THREE.Quaternion();
    let set = false;
    const act = {
      step(dt) {
        act.t += dt;
        const t = act.t;
        spot.updateWorldMatrix(true, false);
        to.setFromMatrixPosition(spot.matrixWorld);
        spot.getWorldQuaternion(toQ);
        const k = ease(t / 0.75), push = ease((t - 0.8) / 0.35), off = ease((t - 1.25) / 0.45);
        if (!set) {
          sticks.position.lerpVectors(from, to, k);
          sticks.position.y += Math.sin(k * Math.PI) * 0.05 + 0.035 * k * (1 - push) + 0.0; // over the edge of the pot, then down into the sand
          sticks.quaternion.slerpQuaternions(fromQ, toQ, k);
          _p.copy(sticks.position);
          _e.set(0, 1, 0).applyQuaternion(sticks.quaternion);
        } else { _p.copy(to); _e.set(0, 1, 0).applyQuaternion(toQ); }
        R.own = t < 1.7;
        R.set = G.set;
        R.elbow = KINDS.sticks.elbow;
        R.P.copy(_p).addScaledVector(_e, 0.085);
        F._dir(_a, act.away, 1);
        R.P.addScaledVector(_a, -off * 0.12);
        F._dir(_a, act.d, 1);
        F._pinched(R.Q, G, _a, F._dir(_p, act.n, 1));
        R.c.copy(G.c);
        if (!set && t >= 1.2) { set = true; onPlant?.(); }
        if (t >= 1.75) act.done(true);
      },
      away: [-0.45, -0.1, -0.85], d: [-0.55, -0.15, -0.8], n: [0.8, 0.1, -0.55],
    };
    return this._run(act);
  }

  /**
   * Eating from a bag. First time: both hands pinch the top edge, pull, it tears open (onRip(k) every frame while it
   * does, k 0..1: open the geometry with it; bag.userData.open = 1 after). Then the left hand holds the bag, the right
   * goes in, takes one crisp, brings it to the mouth: `bites` times. At the end he wipes his fingers on his trousers.
   *   bag    Object3D in scene space, +Y its top, +Z its front (0.15 x 0.21 m unless size is given): moved by this call.
   *          Without onRip the first mesh in it is torn open along its top edge (tearBag)
   *   crisp  Object3D (shown and moved by this call) or null
   */
  eatChips(bag, { crisp = null, bites = 4, size = [0.15, 0.21], wipe = true, onRip = null, onTake = null, onBite = null } = {}) {
    const F = this, L = this.S.L, R = this.S.R, pin = { L: this.pinch('L'), R: this.pinch('R') }, side = this.pose('bag', 'L'), loose = this.pose('loose', 'R');
    const p0 = bag.position.clone(), q0 = bag.quaternion.clone(), bq = new THREE.Quaternion(), rp = V(), rq = new THREE.Quaternion(), lp = V(), lq = new THREE.Quaternion();
    const ripT = bag.userData.open ? 0 : 1.9, one = 1.75, H = size[1] / 2, W = size[0] / 2;
    let n = 0, ripped = !ripT, took = false, bit = false, seed = 0;
    const inBag = (out, x, y, z) => out.set(x, y, z).applyQuaternion(bag.quaternion).add(bag.position);
    const dirB = (out, a) => out.set(a[0], a[1], a[2]).applyQuaternion(bag.quaternion);
    const tear = onRip || ((k) => tearBag(bag, k, size));
    if (crisp) crisp.visible = false;
    const act = {
      step(dt) {
        act.t += dt;
        const t = act.t;
        L.own = R.own = true;
        L.elbow = R.elbow = act.elbow;
        // ---- the bag: in front of the chest, a little tilt toward the eyes, it gives when he pulls and digs
        const rip = ripped ? 1 : clamp((t - 0.85) / 0.75, 0, 1), pull = ripped ? 0 : smoothstep(0.55, 0.85, t) * (1 - smoothstep(1.5, 1.8, t));
        const u = t - ripT - n * one, dig = ripT && t < ripT ? 0 : clamp(u / 0.75, 0, 1), rum = dig > 0.35 && dig < 0.95 ? Math.sin(u * 19) * Math.sin((dig - 0.35) * 5.2) : 0;
        const wk = n >= bites ? ease((t - ripT - bites * one) / 0.5) : 0, k = ease(t / 0.5);
        _eu.set(-0.42 + 0.12 * pull + rum * 0.02, 0.05 - 0.12 * (ripped ? 1 : 0) * ease((t - ripT + 0.3) / 0.4), pull * Math.sin(t * 41) * 0.012 + rum * 0.02);
        bq.copy(F.view.q).multiply(_q2.setFromEuler(_eu));
        F._view(_p, -0.018 + rum * 0.0015, -0.165 - 0.02 * ease((t - ripT) / 0.4) - 0.09 * wk + Math.sin(F.t * 1.5) * 0.002 + pull * 0.012, -0.335);
        if (k < 1) { _p.lerp(p0, 1 - k); bq.slerp(q0, 1 - k); }
        bag.position.copy(_p);
        bag.quaternion.copy(bq);
        bag.updateMatrixWorld(true);
        // ---- tearing: the pinched corners tremble, give, and come apart
        const apart = 0.012 + 0.052 * ease(rip) + pull * 0.004 * Math.sin(t * 47);
        const pinched = (S, G, sx) => {
          inBag(S.P, sx * apart, H - 0.007 - 0.018 * ease(rip), sx * -0.004 * rip);
          F._pinched(S.Q, G, _a.set(-sx * 0.74, 0.3 - 0.1 * rip, -0.5).applyQuaternion(bag.quaternion), _e.set(-sx * 0.5 + sx * 0.25 * rip, 0.05, -0.85).applyQuaternion(bag.quaternion));
          S.c.copy(G.c); S.set = G.set;
        };
        if (!ripped) {
          pinched(L, pin.L, -1);
          pinched(R, pin.R, 1);
          if (t > 0.85 && rip < 1) tear(ease(rip));
          if (t >= 1.7) { ripped = true; bag.userData.open = 1; tear(1); }
          lp.copy(L.P); lq.copy(L.Q);
        }
        if (ripped) {
          // ---- left: slides down to the side of the bag, fingers behind it, thumb in front
          const s = ripT ? ease((t - 1.7) / 0.4) : ease(t / 0.4);
          inBag(_p, -W * 0.86, -H * 0.3, -0.002);
          F._hand(_q, L.m, dirB(_a, EAT.hold), dirB(_e, EAT.palm));
          if (ripT && s < 1) { L.P.copy(lp).lerp(_p, s); L.Q.copy(lq).slerp(_q, s); L.c.lerp(_t.set(0.074 * L.m, -0.034, 0.01), s); if (s > 0.35) L.set = side; } else { L.P.copy(_p); L.Q.copy(_q); L.c.set(0.074 * L.m, -0.034, 0.01); L.set = side; }
        }
        // ---- right: in, a rummage, one crisp between thumb and index, up to the mouth, back
        if (t >= ripT) {
          if (n < bites) {
            if (u >= one) { n++; took = bit = false; seed++; if (crisp) crisp.visible = false; if (n >= bites) return; }
            const v = clamp(u, 0, one), in_ = ease(v / 0.34) * (1 - ease((v - 0.62) / 0.22)), up = ease((v - 0.72) / 0.42), back = ease((v - 1.32) / 0.43);
            // above the opening -> down into it
            inBag(rp, 0.012 + rum * 0.008 + 0.012 * Math.sin(seed * 2.1), H + 0.05 - 0.115 * in_, 0.004 + rum * 0.005);
            F._pinched(rq, pin.R, dirB(_a, EAT.dig), dirB(_e, EAT.digN));
            // the mouth: just under the picture, the fingers come from below
            const m = up * (1 - back);
            F._view(_p, 0.004, -0.08 + 0.012 * Math.sin(m * Math.PI), -0.107);
            rp.lerp(_p, m);
            rp.y += Math.sin(m * Math.PI) * 0.018;
            F._pinched(_q, pin.R, F._dir(_a, EAT.lips, 1), F._dir(_e, EAT.lipsN, 1));
            rq.slerp(_q, m);
            R.P.copy(rp); R.Q.copy(rq); R.c.copy(pin.R.c); R.set = pin.R.set;
            if (!took && v > 0.6) { took = true; if (crisp) crisp.visible = true; onTake?.(n); }
            if (!bit && v > 1.18) { bit = true; if (crisp) crisp.visible = false; onBite?.(n, _w.copy(rp)); }
            if (crisp?.visible) {
              crisp.position.copy(rp).add(_w.copy(pin.R.d).applyQuaternion(rq).multiplyScalar(0.012));
              crisp.quaternion.copy(rq).multiply(_q2.setFromRotationMatrix(_m.copy(pin.R.inv).transpose())).multiply(_q.setFromAxisAngle(_e.set(1, 0, 0), Math.PI / 2));
            }
          } else {
            // ---- the end: thumb rubs the fingers, then the hand wipes down his trousers
            const v = t - ripT - bites * one;
            const rub = Math.sin(v * 9) * 0.02 * smoothstep(0.3, 0.5, v) * (1 - smoothstep(1.0, 1.2, v));
            const h = F.h, I = h.t.index;
            h.rig.worldPos(I.thigh_r, _p).lerp(h.rig.worldPos(I.calf_r, _e), 0.42);
            h.boneFrame(I.thigh_r, _q);
            _p.add(_e.set(0, 0, 0.085).applyQuaternion(_q)).add(_e.set(0, rub, 0).applyQuaternion(_q));
            const s = ease(v / 0.4);
            R.P.lerp(_p, s);
            F._hand(_q, R.m, _a.set(0.25, -0.95, 0.1).applyQuaternion(_q), _e.set(0, -0.05, -1).applyQuaternion(h.boneFrame(I.thigh_r, _q2)));
            R.Q.slerp(_q, s);
            R.set = loose;
            if (!wipe || v > 1.25) act.done(true);
          }
        } else if (ripped) { // (between the tear and the first dip)
          inBag(_p, 0.03, H + 0.05, 0.004);
          R.P.lerp(_p, 1 - Math.exp(-12 * dt));
        }
      },
      end() { if (crisp) crisp.visible = false; },
      elbow: [0.34, -0.78, 0.1],
    };
    return this._run(act);
  }
}
