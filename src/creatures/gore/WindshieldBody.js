// The woman in white and the windscreen: she stands in the road, the bonnet folds her, her head comes through the
// glass and stops in front of the driver. Used by encounters/list/windshieldHead.js.
//   const b = new WindshieldBody(spec);  b.stand(pos, yaw);  b.slam(taxi) -> { uv, ru, rv } (the hole)
//   b.wake = 0 (dead: the head hangs) .. 1 (the face is turned to his eyes)   b.eyes(open)   b.bleed(k 0..1)
import * as THREE from 'three';
import { settings } from '../../core/Settings.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { Entity } from '../util.js';
import { human } from '../humans.js';
import { paneFrame, toBody, dirToBody, bodyOf, humanoidFacing } from '../taxiGeo.js';
import { SkinBlood } from './SkinBlood.js';
import { WetHair } from './WetHair.js';

const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();
/** Turn a bone by the world rotation R (kept about its joint). */
export function turnBone(b, R) {
  b.parent.getWorldQuaternion(_p);
  b.getWorldQuaternion(_q);
  b.quaternion.copy(_p.invert().multiply(R).multiply(_q));
  b.updateMatrixWorld(true);
}

/** Turn a humanoid's face to a world point, k 0..1, tilted by `roll` (call after its own update, order > 20). */
export function faceTo(h, eyeW, k = 1, roll = 0) {
  const B = h.bones.Head, sk = h.body.skeleton, inv = sk.boneInverses[sk.bones.indexOf(B)];
  const f = new THREE.Vector3(0, 0, 1).transformDirection(inv), c = new THREE.Vector3(0, 1, 0).transformDirection(inv);
  h.root.updateWorldMatrix(true, true); // the car may have moved since the last frame was drawn
  const q = B.getWorldQuaternion(new THREE.Quaternion());
  f.applyQuaternion(q); c.applyQuaternion(q);
  const d = eyeW.clone().sub(B.getWorldPosition(new THREE.Vector3())).normalize(), u = new THREE.Vector3(0, 1, 0).applyAxisAngle(d, roll);
  u.addScaledVector(d, -u.dot(d)).normalize();
  const M = (up, fw) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fw).normalize(), up, fw));
  turnBone(B, new THREE.Quaternion().slerp(M(u, d).multiply(M(c, f).invert()), k));
  B.updateMatrixWorld(true);
}

export class WindshieldBody extends Entity {
  constructor(spec) {
    super('windshieldBody');
    const h = (this.h = human(spec));
    h.setGhostMotion?.('none', { instant: true });
    h.setGhost({ noBlink: 1, still: 1, breathStop: 1, stare: 1 }, 100);
    h.noThrottle = true;
    this.wake = 0;
    this.hit = 0;
    this.lift = 0;
    const update = h.update.bind(h);
    h.update = (dt) => {
      update(dt);
      if (this.car && !h.disposed) this._pose(dt);
    };
    // where the face looks and where its crown is, in the head bone's own frame
    const sk = h.body.skeleton, inv = new THREE.Matrix4().copy(sk.boneInverses[sk.bones.indexOf(h.bones.Head)]);
    this.faceL = new THREE.Vector3(0, 0, 1).transformDirection(inv);
    this.crownL = new THREE.Vector3(0, 1, 0).transformDirection(inv);
    this.faceAt = h.t.eyeMid.clone().add(new THREE.Vector3(0, -0.02, -0.07)).applyMatrix4(inv); // the middle of the head
  }
  stand(pos, yaw) {
    this.h.root.position.copy(pos);
    this.h.root.rotation.set(0, yaw, 0);
  }
  eyes(open) {
    this.seen = open;
    this.h.faceS.closed = open ? 0 : 1;
  }
  /** Impact. Everything from here on is in the car's space. */
  slam(taxi) {
    const f = paneFrame(taxi, 'windshield'), body = bodyOf(taxi), h = this.h;
    const N = dirToBody(taxi, f.normal).normalize(), U = dirToBody(taxi, f.up).normalize(), C = toBody(taxi, f.center);
    const eye = (this.eye = taxi.anchorLocal('driverEye').clone());
    const dir = new THREE.Vector3(-0.15, -0.02, -1).normalize();
    const s = C.clone().sub(eye).dot(N) / dir.dot(N);
    const P = eye.clone().addScaledVector(dir, s);
    this.headAt = P.clone().addScaledVector(dir, -0.15); // the face stops a hand's length inside the glass
    const min = 0.44; // never closer to his eyes than this
    if (this.headAt.distanceTo(eye) < min) this.headAt.copy(eye).addScaledVector(dir, min);
    this.N = N;
    this.rootQ = humanoidFacing(N.clone().negate(), U).premultiply(new THREE.Quaternion().setFromAxisAngle(N, 0.16));
    this.right = new THREE.Vector3().crossVectors(U, N).normalize();
    body.attach(h.root);
    this.from = { p: h.root.position.clone(), q: h.root.quaternion.clone() };
    this.car = taxi;
    this.hit = 0;
    h.stopWalking?.();
    h.setMode('stand');
    h.lookAt(null);
    this.eyes(false);
    h.setGhost({ mouthStretch: 0.1 }, 100); // the jaw hangs
    h.U?.uSkinTint?.value.multiply(new THREE.Vector3(0.6, 0.65, 0.72)); // drained, and a lamp half a metre away must not bleach her
    // one arm thrown up on the glass, the other folded under her
    const hand = (side, off) => {
      const o = new THREE.Object3D();
      o.position.copy(P).addScaledVector(this.right, off[0]).addScaledVector(U, off[1]).addScaledVector(N, 0.035);
      body.add(o);
      this.h.setHandTarget(side, o, { weight: 1, fingers: 'flat', blend: 0.05 });
      (this.targets ||= []).push(o);
    };
    hand('R', [0.4, 0.02]);
    hand('L', [-0.34, -0.16]);
    if (settings.get('gore') !== 'reduced') this._wounds();
    const world = body.localToWorld(P.clone()), uv = taxi.glass.panes.windshield.uvAt(world);
    return { world, at: P, uv: [uv.x, uv.y], ru: 0.165 / f.w, rv: 0.25 / f.h };
  }
  _wounds() {
    const b = (this.blood = new SkinBlood(this.h)), e = b.eye;
    const at = (x, y, z = 0.02) => new THREE.Vector3(e.x + x, e.y + y, e.z + z);
    const G = new THREE.Vector3(0.12, -1, 0.05), F = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 0.5, 1);
    b.gash([at(-0.036, 0.03), at(-0.024, 0.052), at(-0.004, 0.068), at(0.014, 0.088)], 0.013, up);
    b.stamp(at(-0.022, 0.082), up, 0.1, 'pool', { amount: 0.85, rot: 0.6 });
    b.stamp(at(0.01, 0.0), F, 0.24, 'spatter1', { amount: 1.5 });
    this.lips = b.stamp(at(0.045, -0.045), new THREE.Vector3(0.7, 0, 1), 0.1, 'smear1', { amount: 0.55, rot: 1.1 });
    b.shards(at(0.004, 0.035), 5, 0.03);
    for (const [x, y, len, w, t] of [[-0.03, 0.04, 0.17, 0.0052, 0], [-0.018, 0.055, 0.13, 0.0042, 0.05], [-0.006, 0.062, 0.16, 0.0062, 0], [0.008, 0.078, 0.2, 0.0045, 0.12], [-0.04, 0.022, 0.13, 0.0036, 0.2], [0.0, 0.05, 0.1, 0.0032, 0.3]]) b.run(at(x, y), len, { width: w, gravity: G, dir: up, at: t });
    b.run(at(-0.008, -0.043), 0.09, { width: 0.004, gravity: G, dir: F, at: 0.1 });
    b.run(at(0.021, -0.075), 0.06, { width: 0.0045, gravity: G, dir: F, at: 0.15 });
    b.grow(0.1);
  }
  hide() {
    this.h.root.visible = false;
    if (this.hair) this.hair.visible = false;
  }
  bleed(k) {
    this.blood?.grow(k);
  }
  headWorld(out = new THREE.Vector3()) {
    return this.h.bones.Head.localToWorld(out.copy(this.faceAt));
  }
  _pose(dt) {
    const h = this.h, B = h.bones, body = bodyOf(this.car);
    this.hit = Math.min(1, this.hit + dt / 0.13);
    this.lift = damp(this.lift, this.wake, 3.2, dt);
    const k = 1 - (1 - this.hit) ** 2, bq = body.getWorldQuaternion(new THREE.Quaternion());
    h.root.quaternion.slerpQuaternions(this.from.q, this.rootQ, k);
    h.root.updateMatrixWorld(true);
    const R = this.right.clone().applyQuaternion(bq), ax = (a, v = R) => new THREE.Quaternion().setFromAxisAngle(v, a);
    // the hips give at the edge of the bonnet, the legs trail over it, one twisted out
    const N = this.N.clone().applyQuaternion(bq);
    if (B.thigh_l) turnBone(B.thigh_l, ax(-0.55 * k).multiply(ax(0.3 * k, N)));
    if (B.thigh_r) turnBone(B.thigh_r, ax(-0.5 * k).multiply(ax(-0.16 * k, N)));
    if (B.calf_r) turnBone(B.calf_r, ax(-0.5 * k, N));
    // limp hands, half open
    for (const sd of ['l', 'r']) for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) for (let j = 1; j < 4; j++) {
      const i = h.t.index[`${f}_0${j}_${sd}`];
      if (i !== undefined) h.rig.bones[i].quaternion.slerp(h.t.restQuat[i], 0.82 - 0.07 * j);
    }
    // the neck bends in through the hole
    if (B.neck_01) turnBone(B.neck_01, ax(0.62 * k));
    // the head: hanging, then turned to him
    const eyeW = body.localToWorld(this.eye.clone()), hw = body.localToWorld(this.headAt.clone());
    const to = eyeW.clone().sub(hw).normalize(), upW = new THREE.Vector3(0, 1, 0).applyQuaternion(bq), side = new THREE.Vector3().crossVectors(upW, to).normalize();
    const s = smoothstep(0, 1, clamp(this.lift, 0, 1));
    const want = (pitch, yaw, roll) => {
      const d = to.clone().applyAxisAngle(side, pitch).applyAxisAngle(upW, yaw), u = upW.clone().applyAxisAngle(side, pitch).applyAxisAngle(d, roll);
      u.addScaledVector(d, -u.dot(d)).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(u, d), u, d));
    };
    const Q = want(0.42, 0.2, 0.5).slerp(want(-0.02, 0, 0.2), s);
    const hq = B.Head.getWorldQuaternion(new THREE.Quaternion());
    const f = this.faceL.clone().applyQuaternion(hq), c = this.crownL.clone().applyQuaternion(hq);
    const now = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(c, f).normalize(), c, f));
    turnBone(B.Head, new THREE.Quaternion().slerp(Q.multiply(now.invert()), k));
    // only her eyes move at first: they find his
    const fw = this.faceL.clone().applyQuaternion(B.Head.getWorldQuaternion(hq)), cr = this.crownL.clone().applyQuaternion(hq), sd = new THREE.Vector3().crossVectors(cr, fw);
if (this.seen) {
      const yaw = clamp(Math.atan2(to.dot(sd), to.dot(fw)), -0.7, 0.7), pitch = clamp(Math.asin(clamp(to.dot(cr), -1, 1)), -0.5, 0.5);
      for (const [n, sgn] of [['eye_l', -1], ['eye_r', 1]]) {
        const i = h.t.index[n];
        if (i !== undefined) h.rig.bones[i].quaternion.copy(h.t.restQuat[i]).multiply(_q.setFromEuler(_e.set(-pitch - 0.26 * s - 0.16 * (this.smile || 0), yaw + sgn * 0.06, 0, 'YXZ')));
      }
    }
    if (this.lips) this.lips.position.set(0, 0.0045 * (this.smile || 0), 0.001 * (this.smile || 0)); // the stain goes with the mouth
    // the car carries her by the head: the body follows from it
    const at = this.headAt.clone();
    at.y -= 0.03 * (1 - s) * k;
    const off = body.worldToLocal(this.headWorld(_v)).sub(h.root.position);
    h.root.position.lerpVectors(this.from.p, at.sub(off), k);
    h.root.updateMatrixWorld(true);
    (this.hair ||= new WetHair(h, this.car, { head: this.faceAt, face: this.faceL, crown: this.crownL })).update(dt, this.eye);
  }
  dispose() {
    for (const o of this.targets || []) o.removeFromParent();
    this.blood?.dispose();
    this.hair?.dispose();
    this.h.dispose();
    super.dispose();
  }
}
