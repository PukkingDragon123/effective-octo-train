// เปรต (Pret): the hungry ghost of Thai folklore, five and a half metres of starved body standing dead still among
// the roadside trees. Punished with hands like palm fronds and a mouth as small as a needle's eye; its cry is a thin
// high whistle. It bows until the face is at a car window, the neck stretching the last of the way, and the pinhole
// can tear open to the ears.
//
//   await preloadMonsters(['pret'])     // (the encounters do) or: await pretGeometry()
//   const p = createPret(); p.placeAt(pos, face);                      // p.root is added to the scene
//   p.setGhostMotion('stopMotion' | ...PRET_MOTIONS)                   // the way it moves
//   p.lookAt(target)                                                   // the head tracks (Object3D | Vector3 | null)
//   await p.lowerHead(target, { duration, dist, steps }); p.raiseHead(d)   // it folds down to a car window
//   p.openMouth(k)  p.whistle()  p.reach(on)  p.walk(on)  p.setOpacity(a)  await p.vanish(d)  p.headPosition  p.dispose()
import * as THREE from 'three';
import { MONSTER_MOTIONS, preloadMonsters } from './MonsterGLB.js';
import { MonsterEntity, Springs, chain, pointOf, skinLook } from './monsterkit.js';
import { animate, clamp, easeInOut } from './util.js';
import { whistleBuffer, playVoice } from './voices.js';

export const PRET_MOTIONS = { ...MONSTER_MOTIONS };
/** The model, loaded ahead of time (the name is from the days when it was sculpted at runtime). */
export const pretGeometry = () => preloadMonsters(['pret']);

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _g = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const NECK = ['spine01', 'neck01', 'neck02', 'neck03'];

export class Pret extends MonsterEntity {
  constructor(opts = {}) {
    super('pret', {
      headHeight: 5.1,
      jaw: 30,
      blink: 9,
      screamMorph: 'tear',
      eyesAlive: true,
      glb: {
        lodDist: 34,
        look: { chain: ['neck01', 'neck02', 'neck03', 'head'], share: [0.5, 0.6, 0.6, 1], maxYaw: 1.3, maxPitch: 1.2, speed: 1.6 },
        swayBones: ['spine03', 'spine01', 'neck02'],
        twitchBones: ['finger2-1_R', 'finger3-2_R', 'finger4-1_L', 'finger2-2_L', 'finger5-1_L', 'head', 'wrist_R'],
        materials: { skin: skinLook(0xdad4cc, { wet: 0.12, atmoRim: 0.6, detailRepeat: 16, detailStrength: 0.5 }), skinbody: { detailRepeat: 30 }, hair: { envReflect: 0.35 } },
      },
      springs: (m) => new Springs(m, [0, 1, 2].map((k) => chain('hair' + k, 5, { stiff: 0.012, drag: 0.07, gravity: 8 })), {
        maxLag: 3.5, wind: 1.6, follow: 'neck02', colliders: [{ bone: 'head', offset: [0, 0.16, 0], r: 0.27 }, { bone: 'neck02', offset: [0, 0, 0.02], r: 0.17 }, { bone: 'spine01', offset: [0, 0.05, 0], r: 0.42 }],
      }),
    });
    this.maxStretch = opts.maxStretch ?? 2.2; // how far the neck may stretch to reach
    this.reachT = { target: null, dist: 0.6, w: 0 };
    this.stretchV = 1;
    this.m.play('idle', { fade: 0 });
    this.m.stretch = (m, dt) => this._neck(m, dt);
    this.setGhostMotion('calm', { instant: true });
    if (opts.visible === false) this.setOpacity(0);
  }
  standAt(pos, face = null) {
    this.placeAt(pos, face);
    this.springs?.reset();
    return this;
  }

  /** The pinhole tears open (k 0..1; 1 = wide enough to take a head). */
  openMouth(k = 1, speed = 3) {
    this.mouth(k, speed);
  }
  grabPose(k = 1) {
    this.mouth(k, 6);
    this.reach(k > 0.5);
  }
  setGhostMotion(name = 'calm', o = {}) {
    return super.setGhostMotion(name, o);
  }
  /** Its cry: a high thin whistle through the pinhole (the lips draw to a point while it lasts). */
  whistle(o = {}) {
    this._whistleT = 4.2 / (o.rate ?? 1);
    return playVoice(whistleBuffer(), { object: this.faceAnchor, volume: o.volume ?? 1, ref: o.ref ?? 14, rolloff: 0.35, reverb: 0.55, rate: o.rate ?? 1 });
  }

  /**
   * The head comes down toward `target` (Object3D, Vector3 or () => Vector3), stopping `dist` m short, over `duration`
   * s: the body folds, then the neck gives what is missing (maxStretch). In held steps unless steps === false.
   * Resolves when it is there (it stays, tracking, until raiseHead()).
   */
  lowerHead(target, o = {}) {
    const R = this.reachT, w0 = R.w, d = o.duration ?? 8;
    R.target = target;
    R.dist = o.dist ?? 0.6;
    this.lookAt(target);
    if (w0 < 0.02) this.m.play('bow', { loop: false, fade: 0.5, speed: Math.max(0.6, 7 / Math.max(0.35, d)) });
    this.bowed = true;
    return animate(d, (k) => {
      const kk = o.steps === false ? k : Math.floor(k * 14) / 14;
      R.w = w0 + (1 - w0) * easeInOut(kk);
    });
  }
  raiseHead(duration = 3) {
    const R = this.reachT, w0 = R.w;
    this.reach(false);
    this.bowed = false;
    this.m.play('idle', { fade: duration });
    return animate(duration, (k) => (R.w = w0 * (1 - easeInOut(k)))).then(() => {
      if (!this.bowed) R.target = null;
    });
  }
  /** From the bow: one hand comes up and opens in front of the glass. */
  reach(on = true) {
    if (!on || !this.bowed || this.m.clip === 'reach') return;
    this.m.play('reach', { loop: false, fade: 0.25, speed: 1.6 });
  }
  walk(on = true) {
    this.m.play(on ? 'walk' : 'idle', { fade: 1.2 });
  }
  /** Shifts its weight from foot to foot (while the caller turns the root). */
  turn(on = true) {
    this.m.play(on ? 'turn' : 'idle', { fade: 1 });
  }
  scream() {
    this.mouth(1, 6);
    return this.m.playOver('scream', { hold: false }).then(() => this.mouth(0, 3));
  }

  /** The neck: stretched as far as it must be ... */
  _neck(m, dt) {
    const R = this.reachT, w = R.w, goal = w > 0.001 ? pointOf(R.target, _g) : null;
    let to = 1;
    if (goal) {
      if (!this._neckLen) this._neckLen = ['neck02', 'neck03', 'head'].reduce((l, n) => l + m.bone(n).position.length(), 0) * m.model.getWorldScale(_a).x;
      const L = goal.distanceTo(m.boneWorld('neck01', _a)) - R.dist - (this._faceOff || 0) * 0.6;
      to = 1 + (clamp(L / (this._neckLen * 0.96), 1, this.maxStretch) - 1) * w;
    }
    this.stretchV += (to - this.stretchV) * Math.min(1, dt * (goal ? 5 : 2));
    if (this.stretchV > 1.002) for (const n of ['neck02', 'neck03', 'head']) m.bone(n)?.position.multiplyScalar(this.stretchV);
  }
  /** ... and bent (CCD), after every other layer, so the face arrives at the target and looks it in the eye. */
  late(m) {
    const R = this.reachT, w = R.w, eye = w > 0.001 ? pointOf(R.target, _g) : null, head = m.bone('head');
    if (!eye || !head) return;
    m.model.updateWorldMatrix(true, true);
    const bones = NECK.map((n) => m.bone(n)).filter(Boolean), q0 = bones.map((b) => b.quaternion.clone());
    const hq = head.getWorldQuaternion(new THREE.Quaternion()), hp = head.getWorldPosition(new THREE.Vector3());
    const off = this.headPosition.clone().sub(hp).applyQuaternion(hq.clone().invert()); // the face, in the head's own frame
    this._faceOff = off.length();
    const base = m.boneWorld('neck01', new THREE.Vector3()), face = eye.clone().addScaledVector(_b.subVectors(base, eye).normalize(), R.dist);
    // the head turns to the eye from where it is going to be (all bones rest unrotated: its own forward is -Z)
    const f0 = _b.set(0, 0, -1).applyQuaternion(hq).clone(), want = _c.subVectors(eye, base).normalize().clone();
    const turn = _q.setFromUnitVectors(f0, want).clone(), k = w * clamp(1.35 / Math.max(0.01, 2 * Math.acos(clamp(turn.w, -1, 1))), 0, 1);
    hq.premultiply(new THREE.Quaternion().slerp(turn, k));
    const goal = face.sub(_a.copy(off).applyQuaternion(hq)); // where the head bone has to be
    for (let it = 0; it < 6; it++) {
      for (let j = bones.length - 1; j >= 0; j--) {
        const b = bones[j];
        b.updateWorldMatrix(true, true);
        _a.setFromMatrixPosition(b.matrixWorld);
        _b.setFromMatrixPosition(head.matrixWorld).sub(_a);
        _c.copy(goal).sub(_a);
        if (_b.lengthSq() < 1e-8 || _c.lengthSq() < 1e-8) continue;
        _q.setFromUnitVectors(_b.normalize(), _c.normalize());
        b.parent.getWorldQuaternion(_qp);
        b.quaternion.premultiply(_q2.copy(_qp).invert().multiply(_q).multiply(_qp));
        // a joint gives at most so much away from the pose
        const lim = j === 0 ? 0.45 : 1.1, ang = b.quaternion.angleTo(q0[j]);
        if (ang > lim) b.quaternion.copy(_q2.copy(q0[j]).slerp(b.quaternion, lim / ang));
      }
    }
    bones.forEach((b, i) => b.quaternion.copy(_q.copy(q0[i]).slerp(b.quaternion, w)));
    head.parent.updateWorldMatrix(true, false);
    head.quaternion.copy(head.parent.getWorldQuaternion(_qp).invert().multiply(hq));
    m.model.updateWorldMatrix(true, true);
  }

  step(dt) {
    this._whistleT = Math.max(0, (this._whistleT || 0) - dt);
    this.setFace('pucker', this._whistleT > 0 ? 0.85 + 0.15 * Math.sin(this.time * 41) : 0, 6);
    super.step(dt);
  }
}
