// Joints with weight. Whatever a pose asks for (a new clip, a hand target that moved, a scare that starts), a joint
// gets there the way a body does: it has to speed up first, and there is a fastest it can swing. Slower motion passes
// through untouched, so hands stay exactly on what they hold.
import * as THREE from 'three';

const _q = new THREE.Quaternion();

export class JointWeight {
  /** bones: THREE.Bone[]; max: fastest swing (rad/s); accel: how quickly it gets going (rad/s²) */
  constructor(bones, { max = 9.5, accel = 95 } = {}) {
    this.b = bones.filter(Boolean);
    this.max = max;
    this.accel = accel;
    this.shown = this.b.map(() => new THREE.Quaternion());
    this.asked = this.b.map(() => new THREE.Quaternion());
    this.v = new Float32Array(this.b.length);
    this.has = false;
  }
  /** start afresh from the next pose (just appeared, put somewhere else) */
  reset() { this.has = false; }
  /** give the bones back what was asked of them last time (for a mixer that skips unchanged values) */
  restore() { if (this.has) for (let i = 0; i < this.b.length; i++) this.b[i].quaternion.copy(this.asked[i]); }
  apply(dt) {
    const fresh = !this.has;
    this.has = true;
    for (let i = 0; i < this.b.length; i++) {
      const q = this.b[i].quaternion, s = this.shown[i];
      this.asked[i].copy(q);
      if (fresh || !(dt > 0)) { if (fresh) { s.copy(q); this.v[i] = 0; } else q.copy(s); continue; }
      const a = 2 * Math.acos(Math.min(1, Math.abs(s.dot(q)))); // how far it is asked to turn
      // as fast as it can still go and be able to stop there
      const lim = Math.min(this.max, this.v[i] + this.accel * dt, Math.sqrt(2 * this.accel * a) + 0.4);
      if (a > lim * dt && a > 1e-4) { _q.copy(s).slerp(q, (lim * dt) / a); q.copy(_q); this.v[i] = lim; } else this.v[i] = a / dt;
      s.copy(q);
    }
  }
}
