// What a living body does by itself: it rides the car (springs driven by the seat's real acceleration), shifts
// in its seat, glances about, rubs a knee, breaks eye contact: every habit on a random clock of its own.
//
// Ride model (seat frame, m/s2): the trunk is an inverted pendulum on the hips (0.9 Hz, lightly damped) that the
// seat back stops from falling backwards; the head hangs on it with a faster spring of its own, goes late, and is
// righted by the neck about 0.2 s after the trunk; the seat cushion carries the body up and down (2.2 Hz).
// Ghosts are not thrown about: they follow slowly and nearly a second late, head perfectly still.
import * as THREE from 'three';
import { clamp, damp } from '../../core/math.js';

const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const rnd = (a, b) => a + Math.random() * (b - a);
const SEATED = ['sit', 'sitCar'];
const bell = (u, a = 0.25, b = 0.75) => { const s = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }; return s(u / a) * (1 - s((u - b) / (1 - b))); };

/** damped spring step (semi-implicit, sub-stepped so a slow frame never blows it up) */
function spring(s, target, om, ze, dt) {
  const n = Math.ceil(dt / 0.02), h = dt / n;
  for (let i = 0; i < n; i++) { s.v += (om * om * (target - s.x) - 2 * ze * om * s.v) * h; s.x += s.v * h; }
  return s.x;
}
const S = () => ({ x: 0, v: 0 });

export class Life {
  constructor(h) {
    this.h = h;
    this.car = { seat: null, last: new THREE.Vector3(), vel: new THREE.Vector3(), a: new THREE.Vector3(), slow: new THREE.Vector3(), late: new THREE.Vector3(), n: 0 };
    this.pit = S(); this.rol = S(); this.hp = S(); this.hr = S(); this.y = S();
    this.np = 0; this.nr = 0; // the neck's (late) righting
    this.brace = { w: 0, on: 0, wait: 0, side: 'L' };
    // resting pose in the seat: a new one now and then
    this.rest = { t: rnd(4, 14), roll: S(), yaw: S(), pit: S(), to: [0, 0, 0] };
    this.look = { t: rnd(1, 6), hold: 0, yaw: S(), pitch: S(), to: [0, 0], ey: 0, ep: 0 };
    this.shy = { t: rnd(2, 6), y: 0, p: 0 };
    this.hand = { t: rnd(6, 22), k: 0, dur: 0, side: 'R', kind: '' };
    this.fseed = Math.random() * 100;
  }

  /** gaze offsets for the eyes (radians) */
  get eyeYaw() { return this.look.ey; }
  get eyePitch() { return this.look.ep; }

  _measure(dt) {
    const h = this.h, C = this.car, seat = SEATED.includes(h.mode) && h._seated && !h._seatMove ? h._seated : null;
    if (!seat) { C.seat = null; C.n = 0; C.a.set(0, 0, 0); return false; }
    seat.updateWorldMatrix(true, false);
    _p.setFromMatrixPosition(seat.matrixWorld);
    if (C.seat !== seat) { C.seat = seat; C.n = 0; C.a.set(0, 0, 0); }
    if (C.n > 0) {
      _v.copy(_p).sub(C.last).divideScalar(dt); // velocity now
      const jump = _v.distanceTo(C.vel);
      if (C.n === 1 || jump > 6 + 14 * dt) C.vel.copy(_v); // first sample, or the car was moved by the game
      // acceleration = how far the velocity runs ahead of its own low-pass (0.1 s; the bumps 0.05 s)
      const kh = 1 - Math.exp(-dt / 0.1), ky = 1 - Math.exp(-dt / 0.05);
      _a.copy(_v).sub(C.vel);
      _a.set((_a.x * kh) / dt, (_a.y * ky) / dt, (_a.z * kh) / dt);
      C.vel.x += (_v.x - C.vel.x) * kh; C.vel.z += (_v.z - C.vel.z) * kh; C.vel.y += (_v.y - C.vel.y) * ky;
      _a.applyQuaternion(seat.getWorldQuaternion(_q).invert());
      C.a.set(clamp(_a.x, -9, 9), clamp(_a.y, -12, 12), clamp(_a.z, -11, 11));
    }
    C.last.copy(_p);
    C.n++;
    return true;
  }

  /** additive pose; after the posture layer, before IK */
  pose(dt) {
    const h = this.h, rig = h.rig, I = h.t.index, ghost = !!h.look.ghost, C = this.car;
    if (h.isPlayerBody || h.noThrottle || dt <= 0) return;
    const seated = this._measure(dt);
    let ax = seated ? C.a.x : 0, az = seated ? C.a.z : 0;
    if (ghost) {
      const k = 1 - Math.exp(-dt / 0.45);
      C.slow.lerp(_v.set(ax, 0, az), k); C.late.lerp(C.slow, k);
      ax = C.late.x * 0.45; az = C.late.z * 0.45;
    }
    // trunk: forward on the brake, stopped by the seat back when thrown the other way; outward in a bend
    const om = ghost ? 3 : 5.6, ze = ghost ? 1 : 0.42;
    spring(this.pit, clamp(az * 0.04, -0.03, 0.42), om, ze, dt);
    if (this.pit.x < -0.05) { this.pit.x = -0.05; this.pit.v = Math.max(0, this.pit.v); }
    spring(this.rol, clamp(-ax * 0.03, -0.24, 0.24), om, ze, dt);
    // a braced arm holds the trunk back
    const B = this.brace, hold = 1 - 0.45 * B.w;
    const p = this.pit.x * hold, r = this.rol.x * hold;
    rig.addEuler(I.spine_01, p * 0.35, 0, r * 0.35);
    rig.addEuler(I.spine_02, p * 0.35, 0, r * 0.35);
    rig.addEuler(I.spine_03, p * 0.3, 0, r * 0.3);
    if (!ghost) {
      spring(this.hp, clamp(az * 0.03, -0.12, 0.3), 9, 0.34, dt);
      spring(this.hr, clamp(-ax * 0.022, -0.2, 0.2), 9, 0.34, dt);
      this.np = damp(this.np, p * 0.75, 5, dt); this.nr = damp(this.nr, r * 0.7, 5, dt);
      const hp = this.hp.x - this.np, hr = this.hr.x - this.nr;
      // the cushion: down on a bump, up over the crest; the head nods with it
      const f = 13.8;
      { const s = this.y, n = Math.ceil(dt / 0.015), q = dt / n; for (let i = 0; i < n; i++) { s.v += (-(seated ? C.a.y : 0) - f * f * s.x - 0.7 * f * s.v) * q; s.x = clamp(s.x + s.v * q, -0.03, 0.03); } }
      const nod = -this.y.x * 2.6;
      rig.addEuler(I.neck_01, hp * 0.4 + nod * 0.4, 0, hr * 0.4);
      rig.addEuler(I.Head, hp * 0.6 + nod * 0.6, 0, hr * 0.6);
      if (Math.abs(this.y.x) > 2e-4) rig.bones[I.pelvis].position.add(_v.set(0, this.y.x, 0).applyQuaternion(rig.parRestInv[I.pelvis]));
      for (const s of ['l', 'r']) rig.addEuler(I['clavicle_' + s], 0, 0, (s === 'l' ? -1 : 1) * this.y.x * 1.5);
      this._startle(dt, seated ? C.a : null);
      this._habits(dt, seated);
    }
  }

  /** a hard stop or swerve: a blink, then a hand goes down on the seat until the car is calm again */
  _startle(dt, a) {
    const h = this.h, B = this.brace;
    if (a && B.on <= 0 && B.wait <= 0 && (a.z > 4.2 || Math.abs(a.x) > 5)) {
      B.wait = rnd(0.12, 0.24); // reaction time
      const out = a.x > 2 ? 'L' : a.x < -2 ? 'R' : Math.random() < 0.5 ? 'L' : 'R'; // the side he is thrown to
      B.side = this._free(out) ? out : out === 'L' ? 'R' : 'L';
      if (h.faceS) h.faceS.blinkT = Math.min(h.faceS.blinkT, 0.06);
    }
    if (B.wait > 0 && (B.wait -= dt) <= 0) B.on = 0.9;
    if (B.on > 0) { B.on -= dt; if (a && Math.max(a.z, Math.abs(a.x)) > 2.2) B.on = Math.max(B.on, 0.55); }
    B.w = damp(B.w, B.on > 0 && this._free(B.side, true) ? 1 : 0, B.on > 0 ? 9 : 2.6, dt);
  }

  _free(s, own = false) {
    const h = this.h;
    if (h.ik.hand[s].target || h.reachReq?.side === s || h.holdReq) return false;
    for (const k in h.held) if (h.held[k].side === s) return false;
    return own || !h.actions.list.some((a) => a.def.ik && a.w > 0.02);
  }

  _habits(dt, seated) {
    const h = this.h, rig = h.rig, I = h.t.index, L = this.look, busy = h.walk || h.actions.list.length > 0 || h.idleLife === false;
    const still = busy || h.lookS.target || !['stand', 'idle', 'sit', 'sitCar'].includes(h.mode);
    // glances: out of the window for a while, ahead at the road, down at the hands; the eyes go first
    L.t -= dt;
    if (still) { L.to[0] = L.to[1] = 0; L.t = Math.max(L.t, 0.8); }
    else if (L.t <= 0) {
      if (L.to[0] || L.to[1]) { L.to[0] = rnd(-0.06, 0.06); L.to[1] = 0; L.t = rnd(1.2, 7); if (Math.abs(L.to[0]) < 0.03) L.to[0] = 0; }
      else {
        const u = Math.random(), win = seated && h.mode === 'sitCar' ? (h._seated.position.x < 0 ? 1 : -1) : Math.random() < 0.5 ? 1 : -1;
        if (u < 0.5) { L.to[0] = win * rnd(0.45, 0.95); L.to[1] = rnd(-0.12, 0.06); L.t = rnd(1.6, 6.5); }
        else if (u < 0.72) { L.to[0] = -win * rnd(0.25, 0.6); L.to[1] = rnd(-0.1, 0.08); L.t = rnd(0.7, 2.2); }
        else { L.to[0] = rnd(-0.15, 0.15); L.to[1] = rnd(-0.5, -0.28); L.t = rnd(1, 3.2); }
      }
    }
    spring(L.yaw, L.to[0] * 0.8, 4.6, 1, dt); spring(L.pitch, L.to[1] * 0.8, 4.6, 1, dt);
    rig.addEuler(I.spine_03, 0, L.yaw.x * 0.12, 0);
    rig.addEuler(I.neck_01, -L.pitch.x * 0.35, L.yaw.x * 0.36, 0);
    rig.addEuler(I.Head, -L.pitch.x * 0.6, L.yaw.x * 0.5, L.yaw.x * 0.05);
    // talking to somebody: the eyes leave their face for a moment now and then
    const Y = this.shy;
    Y.t -= dt;
    if (Y.t <= 0) { if (Y.y || Y.p) { Y.y = Y.p = 0; Y.t = rnd(2.2, 7); } else { Y.y = (Math.random() < 0.5 ? -1 : 1) * rnd(0.12, 0.3); Y.p = rnd(-0.2, 0.05); Y.t = rnd(0.35, 1.1); } }
    const eye = h.lookS.target;
    L.ey = eye ? (h.lookS.lock || h.lookS.speed > 5 ? 0 : Y.y) : clamp(L.to[0] - L.yaw.x, -0.45, 0.45);
    L.ep = eye ? (h.lookS.lock || h.lookS.speed > 5 ? 0 : Y.p) : clamp(L.to[1] - L.pitch.x, -0.35, 0.25);
    // the seat: he settles another way every so often
    const R = this.rest;
    if (seated) {
      R.t -= dt;
      if (R.t <= 0) { R.t = rnd(7, 26); R.to = [rnd(-0.06, 0.06), rnd(-0.09, 0.09), rnd(-0.03, 0.07)]; }
    } else R.to = [0, 0, 0];
    spring(R.roll, R.to[0], 2.6, 1, dt); spring(R.yaw, R.to[1], 2.6, 1, dt); spring(R.pit, R.to[2], 2.6, 1, dt);
    if (Math.abs(R.roll.x) + Math.abs(R.yaw.x) + Math.abs(R.pit.x) > 1e-4) {
      rig.addEuler(I.spine_01, R.pit.x, R.yaw.x * 0.5, R.roll.x);
      rig.addEuler(I.spine_02, R.pit.x * 0.5, R.yaw.x * 0.5, R.roll.x * 0.4);
      rig.addEuler(I.Head, -R.pit.x * 1.2, -R.yaw.x * 0.7, -R.roll.x * 1.1);
    }
    // hands
    const H = this.hand;
    if (H.dur > 0) { H.k += dt / H.dur; if (H.k >= 1 || busy || !this._free(H.side)) { H.dur = 0; H.t = rnd(9, 34); } }
    else if (!busy && (H.t -= dt) <= 0) {
      H.side = Math.random() < 0.6 ? 'R' : 'L';
      if (!this._free(H.side) || !['stand', 'idle', 'sit', 'sitCar'].includes(h.mode)) { H.t = 5; return; }
      const u = Math.random();
      H.kind = seated && u < 0.6 ? 'knee' : u < 0.8 ? 'flex' : 'neck';
      H.dur = H.kind === 'knee' ? rnd(2, 3.4) : H.kind === 'flex' ? 1.8 : rnd(2.4, 3.2);
      H.k = 0;
    }
  }

  /** hand requests of the habits and the brace; before the arm IK (current pose of the frame is up to date) */
  ik() {
    const h = this.h, B = this.brace, H = this.hand;
    if (h.isPlayerBody || h.noThrottle || h.look.ghost) return;
    const at = (bone, x, y, z) => { h.boneFrame(h.t.index[bone], _q); return h.rig.worldPos(h.t.index[bone], new THREE.Vector3()).add(_v.set(x, y, z).multiplyScalar(h.scale).applyQuaternion(_q)); };
    const dir = (bone, x, y, z) => { h.boneFrame(h.t.index[bone], _q); return new THREE.Vector3(x, y, z).normalize().applyQuaternion(_q); };
    if (B.w > 0.003) {
      const s = B.side, sx = s === 'L' ? 1 : -1;
      h._mergeReq(s, { w: B.w, pos: at('pelvis', sx * 0.25, -0.07, 0.13), along: dir('pelvis', sx * 0.25, -0.12, 1), palm: dir('pelvis', 0, -1, 0), pole: at('spine_03', sx * 0.5, -0.3, -0.3), fingers: 'press' });
    }
    if (H.dur > 0 && !(B.w > 0.05 && B.side === H.side)) {
      const s = H.side, sx = s === 'L' ? 1 : -1, w = bell(H.k, 0.22, 0.74), t = H.k * H.dur;
      if (H.kind === 'knee') {
        // rubs along the thigh: the wrist as the clip has it, pushed forward and back
        const p = h.rig.worldPos(h.t.index[s === 'L' ? 'hand_l' : 'hand_r'], new THREE.Vector3());
        h._mergeReq(s, { w: 1, pos: p.addScaledVector(dir('pelvis', 0, -0.05, 1), 0.055 * h.scale * w * Math.sin(t * 3.4)), fingers: 'rest' });
      } else if (H.kind === 'neck') {
        const rub = 0.012 * Math.sin(t * 13) * bell(H.k, 0.4, 0.62);
        h._mergeReq(s, { w, pos: at('Head', sx * 0.082, -0.045 + rub, 0.005), along: dir('Head', -sx * 0.25, 0.8, -0.5), palm: dir('Head', -sx, -0.1, -0.1), pole: at('spine_03', sx * 0.42, -0.35, 0.2), fingers: 'rest' });
      }
    }
  }
  /** opening and closing of an idle hand (0 rest .. 1 closed) */
  fist(s) { const H = this.hand; return H.dur > 0 && H.kind === 'flex' && H.side === s ? 0.55 * Math.sin(Math.min(1, H.k) * Math.PI) ** 2 : 0; }
}
