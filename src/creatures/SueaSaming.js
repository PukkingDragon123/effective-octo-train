// เสือสมิง (suea saming): the man-eater that learned to be a man, or the other way round. 2.6 m of starved old tiger
// with bare human hands, a human brow and eyes that throw the headlights back.
// Model: tools/blender/creatures/sueaSaming_*.py -> public/assets/creatures/sueaSaming.glb
//
//   const s = createSueaSaming(); scene.add(s.root);
//   placeAt(pos, face)            stand at a world point, facing a world direction (may be called every frame)
//   setGait('idle'|'creep'|'walk'|'run', mps)   feet matched to the ground speed (walk turns into a trot by itself)
//   lookAt(target | null)         head and neck follow it
//   setEyeShine(k 0..1)           eyes returning the beams (strongest when it looks straight at the camera)
//   flinch(k 0..1)                turns its face from the light, ears flat, eyes shut to slits; fades by itself in about 2 s
//   setLit(on)                    held in the beams: cowers low when it is standing still, face turned away
//   call(seconds?)                the mouth moves like speech while the borrowed voice plays -> Promise
//   roar() -> Promise    pounce() -> Promise (0.6 s, in place; the leap is held until the next setGait / flinch)
//   stand(seconds?) -> Promise    gets up on its hind legs like a man and stays there until the next setGait
//   stalkTo(pos, mps) -> Promise  charge(target, mps) -> Promise (runs at it and leaps)     halt()
//   grabPose(k) headPosition setOpacity(a) setLod(n|null) setGhostMotion(name) vanish(s) -> Promise  dispose()
//   clips (this.m.play): idle walk trot creep run flinch rear stand roar call pounce grab
import * as THREE from 'three';
import { engine } from '../core/Engine.js';
import { Beast } from './Beast.js';
import { clamp, damp } from './util.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
const GAITS = {
  idle: [{ clip: 'idle' }],
  creep: [{ clip: 'creep', speed: 0.4, upTo: 1.1, min: 0.6, max: 2.6 }, { clip: 'walk', speed: 0.9, upTo: 2.4, max: 2.6 }, { clip: 'trot', speed: 3.3 }],
  walk: [{ clip: 'walk', speed: 0.9, upTo: 2.0, max: 2.4 }, { clip: 'trot', speed: 3.3, upTo: 6 }, { clip: 'run', speed: 8.7 }],
  run: [{ clip: 'trot', speed: 3.3, upTo: 4.4 }, { clip: 'run', speed: 8.7, min: 0.5, max: 2.1 }],
};

export class SueaSaming extends Beast {
  constructor(opts = {}) {
    super('sueaSaming', {
      look: { chain: ['neck1', 'neck2', 'head'], share: [1, 1, 1.4], maxYaw: 1.35, maxPitch: 0.7, speed: 5 },
      swayBones: ['spine2'], twitchBones: ['earL', 'earR', 'jaw'], lodDist: opts.lodDist ?? 27,
      materials: { hide: { sss: 0.06, wet: 0.18, atmoRim: 0.4 }, fur: { wet: 0.15, atmoRim: 0.4, envReflect: 0.25 }, teeth: { envReflect: 1.2 }, eye: { envReflect: 2 } },
    }, GAITS);
    this.grabFace = new THREE.Vector3(0, -0.1, -0.34); // from between the eyes to the muzzle
    this.shine = 0;
    this.shineT = opts.eyeShine ?? 0.6;
    this.lit = false;
    this._fl = 0; // flinch: target that runs out, and its smoothed value
    this._flT = 0;
    this._away = 1;
    this._blink = 2;
    this.m.post = () => this._face();
  }

  setEyeShine(k) {
    this.shineT = clamp(k, 0, 1);
  }
  flinch(k = 1) {
    this._flT = Math.max(this._flT, clamp(k, 0, 1));
    if (this._hold) this._release(0.25);
  }
  setLit(on) {
    this.lit = !!on;
  }
  call(seconds = 0) {
    const n = Math.max(1, Math.round(seconds / 2.6));
    const run = async () => {
      for (let i = 0; i < n && !this.disposed; i++) await this.m.playOver('call', { hold: false, fade: 0.25 });
      this.m.stopOver('call');
    };
    return run();
  }
  roar() {
    return this.act('roar', { fade: 0.15 });
  }
  pounce() {
    return this.act('pounce', { hold: true, fade: 0.1 });
  }
  async stand(seconds = 0) {
    const ok = await this.act('rear', { hold: true, fade: 0.25 });
    if (!ok || this.disposed) return false;
    this.hold('stand', { fade: 0.2 });
    if (seconds > 0) {
      let t = 0;
      const tok = this._act;
      await new Promise((res) => this.task((dt) => ((t += dt) >= seconds || this._act !== tok ? (res(), true) : false)));
      if (this._act === tok) this._release(0.5);
    }
    return true;
  }
  /** Stalk (or bound) to a world point. */
  stalkTo(pos, mps = 1.1) {
    return this.moveTo(pos, mps, { gait: mps < 1.2 ? 'creep' : mps < 4.4 ? 'walk' : 'run' });
  }
  /** Run at a target (Object3D | Vector3) and leap at it. */
  async charge(target, mps = 11) {
    const ok = await this.moveTo(target, mps, { gait: 'run', stop: 3.2, end: null });
    return ok ? this.pounce() : false;
  }

  /** after the clip and the look: flinching, ears, the eyes */
  _face() {
    const f = this._fl;
    if (f > 0.01) {
      this.bend('neck1', -0.16 * f, 0.42 * f * this._away, 0);
      this.bend('neck2', -0.05 * f, 0.34 * f * this._away, 0);
      this.bend('head', -0.10 * f, 0.30 * f * this._away, 0.22 * f * this._away);
      this.bend('earL', 0.55 * f, 0, 0);
      this.bend('earR', 0.55 * f, 0, 0);
      this.bend('jaw', -0.12 * f, 0, 0);
    }
  }
  step(dt) {
    const cam = engine.camera.getWorldPosition(_a);
    // which way is "away from the light" (the car's lamps are where the camera is)
    if (this._fl < 0.05) {
      _b.copy(cam).sub(this.root.getWorldPosition(_c)).applyQuaternion(this.root.getWorldQuaternion(_q).invert());
      this._away = _b.x > 0 ? 1 : -1;
    }
    const cower = this.lit && !this._act && this.gait === 'idle';
    if (this.lit) this._flT = Math.max(this._flT, 0.75);
    else this._flT = Math.max(0, this._flT - dt / 2.2);
    this._fl = damp(this._fl, cower ? 0.15 : Math.min(1, this._flT * 1.3), this._flT > this._fl ? 9 : 3, dt);
    const idle = GAITS.idle[0].clip;
    if (!this._act && this.gait === 'idle' && this.m.loaded) {
      const want = cower ? 'flinch' : idle;
      if (this.m.clip !== want) this.m.play(want, { fade: 0.35 });
    }
    super.step(dt);
    const e = this.m.materials.eye;
    if (e && this.m.root.visible) {
      this.shine = damp(this.shine, this.shineT, 4, dt);
      this._blink -= dt;
      if (this._blink < -0.14) this._blink = 2.5 + Math.random() * 6;
      const h = this.headPosition, d = _b.copy(cam).sub(h).length();
      const k = Math.max(0, this.facing('head').dot(_b.multiplyScalar(1 / Math.max(d, 0.01))));
      e.emissive.setRGB(1, 0.56, 0.17);
      // a mirror behind the retina: nothing from the side, a hard gold disc head-on, still two points at forty metres
      e.emissiveIntensity = this.shine * Math.pow(k, 3) * (this._blink < 0 ? 0 : 1) * (1 - 0.85 * this._fl) * clamp(0.25 + d * 0.16, 0.3, 6);
    }
  }
}
