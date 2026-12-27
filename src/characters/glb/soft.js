// Loose cloth and long hair of one person: a few verlet points, stepped in the person's own frame.
//
//  - hems (shirt tail, skirt, sarong, sabai end): 8 points around the hem of the top and of the bottom
//    garment, each tied to where the skinned hem is in the FINAL pose of the frame. The body shader moves the
//    cloth by (point - skinned hem), more the closer to the hem (uSway, mhmaterials.js), so any animation works.
//  - hair: the hair bones (hair_1..3, hairL_2, hairR_2) follow a swinging tip; head, neck and shoulders push it out.
//
// The verlet step (velocity = (p - o) * damping, a few constraint passes) is the owner-approved one of
// src/props/lib/cloth.js. The person's frame moves the cloth only by its acceleration (braking cab, a turn, a
// step), so a fast taxi does not blow it away. Teleports, seat changes and long pauses reset to the rest shape.
import * as THREE from 'three';

const NEAR = 9; // screen metres: beyond, the cloth rests
const STEP = 1 / 60, MAX_SUB = 4;
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _g = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const HAIR = { long: ['hair_2', 'hair_3', 'hairL_2', 'hairR_2'], tail: ['hair_1', 'hair_2', 'hair_3'] };
const _mid = new THREE.Vector3(), _mid0 = new THREE.Vector3();
const TIP = { hair_1: 0.12, hair_2: 0.16, hair_3: 0.28, hairL_2: 0.32, hairR_2: 0.32 };

export class Soft {
  constructor(h) {
    this.h = h;
    this.acc = 0;
    this.live = false;
    this.w = 0; // 0 rest .. 1 simulated
    this.wind = 0; // 0..1 riding wind on the shirt (PlayerBody)
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.has = false;
    this.gusts = Math.random() * 100;
    const p = h.person, G = p?.geo.attributes, idx = h.t.index;
    this.sets = [];
    (p?.hems || []).forEach((hem, g) => {
      if (!hem) return;
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const i = hem[k];
        if (i < 0) { pts.push(null); continue; }
        const v = new THREE.Vector3().fromBufferAttribute(G.position, i), b = [];
        for (let j = 0; j < 4; j++) { const w = G.skinWeight.getComponent(i, j); if (w > 0.02) b.push([G.skinIndex.getComponent(i, j), w]); }
        pts.push({ v, b, r: new THREE.Vector3(), p: new THREE.Vector3(), o: new THREE.Vector3(), off: new THREE.Vector3() });
      }
      const first = pts.find(Boolean);
      if (!first) return;
      const belt = h.t.Gp[idx.pelvis].y, len = Math.max(0.06, belt - first.v.y + (g ? 0.05 : 0.1));
      // a pendulum of the cloth's own length, stiffer than free fall (weave, seams)
      this.sets.push({ g, pts, len, k: Math.min(110, (g ? 14 : 22) / len), max: Math.min(0.16, len * (g ? 0.24 : 0.4)) });
    });
    const st = p?.recipe.hair, chain = st === 'long' ? HAIR.long : st === 'ponytail' || st === 'braid' ? HAIR.tail : null;
    this.hair = (chain || []).map((n) => ({ i: idx[n], len: TIP[n], loose: chain === HAIR.long, side: n[4] === 'L' ? 1 : n[4] === 'R' ? -1 : 0, tip: new THREE.Vector3(), o: new THREE.Vector3(), rest: new THREE.Vector3(), root: new THREE.Vector3() }));
  }

  /** forget all motion: the next frame starts from the rest shape (teleport, seat change, cut) */
  reset() { this.has = false; this.live = false; }

  update(dt) {
    const h = this.h, U = h.U.uSway?.value;
    if (!U || (!this.sets.length && !this.hair.length)) return;
    const on = h._lod === 'hi' && h._screenDist < NEAR && !h.noSoft;
    if (!on) { if (this.w > 0 || this.live) { this.w = 0; this.reset(); for (const u of U) u.set(0, 0, 0, 0); } return; }
    if (dt <= 0) return; // paused: everything keeps its place
    const inner = h.inner;
    inner.matrixWorld.decompose(_v, _q, _s);
    const sc = _s.x || 1;
    _qi.copy(_q).invert();
    // ---- the frame's own motion, in the frame's axes (metres of the unscaled model)
    if (this.has) {
      _a.copy(_v).sub(this.pos).applyQuaternion(_qi).divideScalar(sc);
      if (_a.length() > 1.2 + 45 * dt) { this.reset(); }
      else {
        _a.divideScalar(dt);
        _b.copy(_a).sub(this.vel).divideScalar(dt).clampLength(0, 9);
        this.vel.copy(_a);
      }
    }
    if (!this.has) { this.vel.set(0, 0, 0); _b.set(0, 0, 0); this.has = true; }
    this.pos.copy(_v);
    const seated = !!(h._seated || h._seatMove);
    if (seated !== this.seated) { this.seated = seated; this.live = false; }
    this.gusts += dt;
    const t = this.gusts, walk = Math.min(2.2, this.vel.length() < 4 ? this.vel.length() : 0);
    _g.set(0, -9.81, 0).applyQuaternion(_qi); // gravity in the model frame
    // ---- where the final pose puts the hems
    _m.copy(inner.matrixWorld).invert();
    const B = h.rig.bones, inv = h.rig.skeleton.boneInverses;
    for (const S of this.sets) for (const p of S.pts) {
      if (!p) continue;
      p.r.set(0, 0, 0);
      let ws = 0;
      for (const [i, w] of p.b) { p.r.addScaledVector(_c.copy(p.v).applyMatrix4(inv[i]).applyMatrix4(B[i].matrixWorld), w); ws += w; }
      p.r.divideScalar(ws).applyMatrix4(_m);
      if (!this.live) { p.p.copy(p.r); p.o.copy(p.r); }
    }
    this.acc = Math.min(this.acc + dt, STEP * MAX_SUB);
    const n = Math.floor(this.acc / STEP);
    this.acc -= n * STEP;
    if (n && this.sets.length) {
      const legs = [this._cap('thigh_l', 'calf_l', 0.085), this._cap('thigh_r', 'calf_r', 0.085), this._cap('calf_l', 'foot_l', 0.062), this._cap('calf_r', 'foot_r', 0.062)];
      for (let s = 0; s < n; s++) for (const S of this.sets) this._stepHem(S, legs, t, walk, seated);
    }
    this.w = Math.min(1, this.w + dt * 4);
    for (const S of this.sets) {
      const max = S.max * (seated ? 0.45 : S.g ? 1 - 0.75 * Math.min(1, walk / 0.4) : 1); // (a skirt goes with the striding leg)
      for (const p of S.pts) if (p) p.off.copy(p.p).sub(p.r).clampLength(0, max).multiplyScalar(this.w);
      for (let k = 0; k < 8; k++) {
        let p = S.pts[k];
        for (let d = 1; !p && d < 5; d++) p = S.pts[(k + d) % 8] || S.pts[(k + 8 - d) % 8];
        U[S.g * 8 + k].set(p.off.x, p.off.y, p.off.z, 0);
      }
    }
    if (this.hair.length) this._hair(n, sc, t);
    this.live = true;
  }

  _cap(a, b, r) {
    const h = this.h, I = h.t.index;
    return { a: h.rig.worldPos(I[a], new THREE.Vector3()).applyMatrix4(_m), b: h.rig.worldPos(I[b], new THREE.Vector3()).applyMatrix4(_m), r };
  }

  _stepHem(S, legs, t, walk, seated) {
    const h2 = STEP * STEP, damp = S.g ? 0.94 : 0.91;
    for (let k = 0; k < 8; k++) {
      const p = S.pts[k];
      if (!p) continue;
      _c.copy(p.p).sub(p.o).multiplyScalar(damp);
      p.o.copy(p.p);
      // shape spring, gravity beyond what the standing drape already has, the frame's acceleration, air
      _d.copy(p.r).sub(p.p).multiplyScalar(S.k);
      _d.x += _g.x * 0.6 - _b.x; _d.y += (_g.y + 9.81) * 0.6 - _b.y * 0.4; _d.z += _g.z * 0.6 - _b.z;
      const air = seated ? 0.05 : 0.22 + walk * 0.5;
      _d.x += Math.sin(t * 2.3 + k * 1.7) * air + Math.sin(t * 5.1 + k * 0.8) * air * 0.4;
      _d.z += Math.sin(t * 1.9 + k * 2.3) * air + Math.sin(t * 4.3 + k) * air * 0.4;
      if (this.wind > 0) { // riding: the shirt stands back and beats
        const w = this.wind * this.wind;
        _d.z -= w * (2.6 + Math.sin(t * 17 + k * 1.3) * 2.4 + Math.sin(t * 29 + k * 2.1) * 1.3); _d.x += w * Math.sin(t * 23 + k * 1.9) * 1.6; _d.y += w * Math.sin(t * 19 + k) * 1.5;
      }
      _d.addScaledVector(this.vel, walk > 0 ? -0.55 : 0);
      p.p.add(_c).addScaledVector(_d, h2);
      // a leg pushes the cloth out, never through
      if (S.g) for (const L of legs) {
        _v.copy(L.b).sub(L.a);
        const u = Math.min(1, Math.max(0, _c.copy(p.p).sub(L.a).dot(_v) / _v.lengthSq()));
        _c.copy(p.p).sub(_v.multiplyScalar(u).add(L.a));
        const d = _c.length();
        if (d < L.r && d > 1e-5) p.p.addScaledVector(_c, (L.r - d) / d);
      }
    }
    // the hem is one ring: neighbours keep their distance
    for (let k = 0; k < 8; k++) {
      const a = S.pts[k], b = S.pts[(k + 1) % 8];
      if (!a || !b) continue;
      _c.copy(b.p).sub(a.p);
      const d = _c.length() || 1e-5, l = a.r.distanceTo(b.r);
      const e = d > l * 1.12 ? d - l * 1.12 : d < l * 0.8 ? d - l * 0.8 : 0;
      if (e) { _c.multiplyScalar((e / d) * 0.4); a.p.add(_c); b.p.sub(_c); }
    }
  }

  _hair(n, sc, t) {
    const h = this.h, rig = h.rig, I = h.t.index, live = this.live;
    const head = rig.worldPos(I.Head, new THREE.Vector3()).applyMatrix4(_m);
    h.boneFrame(I.Head, _q2);
    head.add(_v.set(0, 0.075, 0.012).applyQuaternion(_q2).applyQuaternion(_qi));
    const neck = this._cap('spine_03', 'neck_01', 0.105), sh = this._cap('upperarm_l', 'upperarm_r', 0.066), nk = this._cap('neck_01', 'Head', 0.066);
    for (const H of this.hair) {
      const b = rig.bones[H.i];
      b.updateWorldMatrix(false, true);
      rig.worldPos(H.i, H.root).applyMatrix4(_m);
      // rest direction: with the head, but heavy hair hangs down more than it follows a tilt
      h.boneFrame(H.i, _q2);
      _q2.premultiply(_qi);
      _a.set(0, -1, 0).applyQuaternion(_q2);
      _c.copy(_a).multiplyScalar(H.loose ? 0.4 : 0.3).addScaledVector(_g, 0.65 / 9.81).normalize();
      H.rest.copy(H.root).addScaledVector(_c, H.len);
      if (!live) { H.tip.copy(H.rest); H.o.copy(H.rest); }
      for (let s = 0; s < n; s++) {
        _c.copy(H.tip).sub(H.o).multiplyScalar(0.955);
        H.o.copy(H.tip);
        _d.copy(H.rest).sub(H.tip).multiplyScalar(14 / H.len * 0.9).addScaledVector(_b, -0.8);
        _d.x += Math.sin(t * 1.7 + H.i) * 0.16; _d.z += Math.sin(t * 2.6 + H.i * 2) * 0.12;
        H.tip.add(_c).addScaledVector(_d, STEP * STEP);
        this._out(H.tip, head, head, 0.105);
        for (const C of [neck, sh, nk]) {
          this._out(H.tip, C.a, C.b, C.r);
          _mid.copy(H.root).lerp(H.tip, 0.5); // and the middle of the lock: a shoulder does not go through it
          _mid0.copy(_mid);
          this._out(_mid, C.a, C.b, C.r);
          H.tip.add(_mid.sub(_mid0));
        }
        _c.copy(H.tip).sub(H.root).normalize();
        H.tip.copy(H.root).addScaledVector(_c, H.len);
      }
      _c.copy(H.tip).sub(H.root).normalize();
      // never further than 65 degrees from where the head holds it
      const ang = _c.angleTo(_a), lim = 1.13;
      if (ang > lim) _c.lerp(_a, 1 - lim / ang).normalize();
      _q2.setFromUnitVectors(_a.applyQuaternion(_q), _c.applyQuaternion(_q));
      rig.rotateWorld(H.i, _q2);
      b.updateMatrixWorld(true);
    }
  }

  _out(p, a, b, r) {
    _v.copy(b).sub(a);
    const l = _v.lengthSq(), u = l > 1e-9 ? Math.min(1, Math.max(0, _c.copy(p).sub(a).dot(_v) / l)) : 0;
    _c.copy(p).sub(_v.multiplyScalar(u).add(a));
    const d = _c.length();
    if (d < r && d > 1e-5) p.addScaledVector(_c, (r - d) / d);
  }
}
