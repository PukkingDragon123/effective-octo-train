// Beast: what the three animal monsters share (SueaSaming, KhwaiThanu, KongKoi) on top of MonsterGLB:
// placement, speed-matched gaits, one-shot actions, the grab pose, fading, and moving along the ground.
// step() never writes root.position / root.quaternion: whoever calls placeAt() owns the root, except while one of
// the self-moving helpers (moveTo and what is built on it) has a promise running.
import * as THREE from 'three';
import { MonsterGLB } from './MonsterGLB.js';
import { Entity, clamp } from './util.js';

const _g = new THREE.Vector3(), _gq = new THREE.Quaternion();
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();

export class Beast extends Entity {
  /** gaits: { name: [{ clip, speed (m/s at rate 1; 0 = in place), upTo (m/s, picks the clip) }, ...] } */
  constructor(id, glb, gaits) {
    super(id);
    this.gaits = gaits;
    this.gait = 'idle';
    this.speed = 0;
    this.m = new MonsterGLB(id, glb);
    this.root.add(this.m.root);
    this._tok = 0;
    this._act = 0; // token of the running one-shot; 0 = the gait owns the body
    this._grab = 0;
    this._grabT = 0;
    this._move = 0;
    this._head = new THREE.Vector3();
    this.m.whenReady(() => this._applyGait(0));
  }

  // ---------------------------------------------------------------- the contract
  /** Stand at world point `pos`, facing along the world direction `face`. */
  placeAt(pos, face = null) {
    const p = this.root.parent;
    if (p) p.updateWorldMatrix(true, false);
    this.root.position.copy(p ? p.worldToLocal(_v.copy(pos)) : pos);
    if (face && face.x * face.x + face.z * face.z > 1e-8) {
      this.root.quaternion.setFromAxisAngle(_v.set(0, 1, 0), Math.atan2(-face.x, -face.z));
      if (p) this.root.quaternion.premultiply(p.getWorldQuaternion(_q).invert());
    }
  }
  /** World point between the eyes. While it grabs, a long-snouted beast gives a point out by its muzzle (`grabFace`), so the jaws are in view. */
  get headPosition() {
    if (!this.m.loaded) return this.root.getWorldPosition(this._head).add(_v.set(0, 1.2, 0));
    this.m.boneWorld('faceAnchor', this._head);
    if (this._grab > 0 && this.grabFace) this._head.add(_g.copy(this.grabFace).applyQuaternion(this.root.getWorldQuaternion(_gq)));
    return this._head;
  }
  setOpacity(a) {
    this.m.setOpacity(a);
  }
  setLod(n = null) {
    this.m.setLod(n);
  }
  lookAt(target, opts = {}) {
    this.m.lookAt(target, opts);
  }
  setGhostMotion(name, o) {
    return this.m.setGhostMotion(name, o);
  }
  /** 'idle' | a moving gait; `mps` matches the feet to the ground (metres per second). */
  setGait(name, mps = 0) {
    if (!this.gaits[name]) name = 'idle';
    const was = this.gait;
    this.gait = name;
    this.speed = mps;
    if (this._hold && (name !== was || name !== 'idle')) this._release();
    this._applyGait();
  }
  /** 0..1: mouth open, hands forward, for the grab that fills the view. 0 lets go. */
  grabPose(k = 1) {
    if (k > 0 && !(this._grab > 0)) {
      this._act = ++this._tok;
      this._grabT = 0;
      this.m.play('grab', { fade: 0.08, loop: true });
    }
    if (!(k > 0) && this._grab > 0) this._release();
    this._grab = clamp(k, 0, 1);
  }
  /** Fade away where it stands. */
  vanish(seconds = 0.8) {
    const a0 = this.m.opacity ?? 1;
    let t = 0;
    return new Promise((res) => this.task((dt) => {
      t += dt;
      this.setOpacity(a0 * (1 - clamp(t / Math.max(0.01, seconds), 0, 1)));
      if (t < seconds) return false;
      res();
      return true;
    }));
  }

  // ---------------------------------------------------------------- moving itself
  /** Travel to world point `to` at `speed` m/s in `gait`, turning as an animal turns. Resolves on arrival (or when superseded). */
  moveTo(to, speed = 2, { gait = null, turn = 4, stop = 0.15, end = 'idle' } = {}) {
    const id = ++this._move, goal = (to.isObject3D ? to.getWorldPosition(new THREE.Vector3()) : to.clone());
    this.setGait(gait || (speed > 4.5 && this.gaits.run ? 'run' : 'walk'), speed);
    return new Promise((res) => this.task((dt) => {
      if (id !== this._move) return res(false), true;
      if (to.isObject3D) to.getWorldPosition(goal);
      const p = this.root.getWorldPosition(_v), d = _w.copy(goal).sub(p), flat = Math.hypot(d.x, d.z);
      if (flat < stop) {
        if (end) this.setGait(end);
        res(true);
        return true;
      }
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(_q)), a = Math.atan2(-f.x, -f.z), b = Math.atan2(-d.x, -d.z), da = Math.atan2(Math.sin(b - a), Math.cos(b - a)), y = a + da * Math.min(1, dt * turn * (1 + speed * 0.2));
      const go = Math.min(flat, speed * dt * Math.max(0.35, Math.cos(da)));
      p.addScaledVector(_w.set(d.x / flat, 0, d.z / flat), go);
      p.y += (goal.y - p.y) * Math.min(1, go / flat);
      this.placeAt(p.clone(), new THREE.Vector3(-Math.sin(y), 0, -Math.cos(y)));
      return false;
    }));
  }
  /** Stop a moveTo that is under way. */
  halt() {
    this._move++;
    this.setGait('idle');
  }

  // ---------------------------------------------------------------- inside
  /** Play a one-shot over the gait. hold: stay on its last frame until the next setGait / action. */
  act(clip, { hold = false, fade = 0.12, speed = 1, out = 0.3 } = {}) {
    const tok = (this._act = ++this._tok);
    this._hold = false;
    this._grab = 0;
    return this.m.play(clip, { loop: false, fade, speed }).then(() => {
      if (this._act !== tok || this.disposed) return false;
      if (hold) this._hold = true;
      else this._release(out);
      return true;
    });
  }
  /** A looping state that is not a gait (standing upright, clinging). */
  hold(clip, { fade = 0.3, speed = 1 } = {}) {
    this._act = ++this._tok;
    this._hold = true;
    this._grab = 0;
    return this.m.play(clip, { fade, speed });
  }
  _release(fade = 0.3) {
    this._act = 0;
    this._hold = false;
    this._grab = 0;
    this._applyGait(fade);
  }
  _applyGait(fade = 0.3) {
    if (this._act || !this.m.loaded) return;
    const list = this.gaits[this.gait], g = list.find((q) => this.speed <= (q.upTo ?? 1e9)) || list[list.length - 1];
    const rate = g.speed ? clamp(this.speed / g.speed, g.min ?? 0.45, g.max ?? 2.4) : 1;
    if (this.m.clip === g.clip) this.m.setSpeed(rate);
    else this.m.play(g.clip, { fade, speed: rate, sync: !!(g.speed && this._wasMoving) });
    this._wasMoving = !!g.speed;
  }
  /** facing of a bone now, in world space (rest facing = the model's forward) */
  facing(name, out = _w) {
    const b = this.m.bone(name), r = this.m.lib?.rest.get(name);
    if (!b || !r) return out.set(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(_q));
    return out.set(0, 0, -1).applyQuaternion(b.getWorldQuaternion(_q).multiply(_q2.copy(r.q).invert()));
  }
  /** rotate a bone by a model-space euler on top of the clip (call from m.post) */
  bend(name, x = 0, y = 0, z = 0) {
    const b = this.m.bone(name);
    if (b && (x || y || z)) this.m._rotModel(b, _q2.setFromEuler(_e.set(x, y, z, 'YXZ')).clone());
  }
  step(dt) {
    if (this._grab > 0 && this.m.base) {
      this._grabT += (this._grab - this._grabT) * Math.min(1, dt * 14);
      this.m.base.setEffectiveTimeScale(0);
      this.m.base.time = this._grabT * this.m.base.getClip().duration * 0.999;
    }
    this.m.step(dt);
  }
  dispose() {
    this._move++;
    this.m.dispose();
    super.dispose();
  }
}
