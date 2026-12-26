// What the human-form monsters share on top of MonsterGLB: spring bones for hair, cloth ends and entrails, two-bone
// arms that reach a moving hand target, eyes that follow a face, and MonsterEntity: placement, face, fading and the
// small "humanoid" surface that the grabs and deaths (src/game/encounters/scare.js) talk to.
import * as THREE from 'three';
import { engine } from '../core/Engine.js';
import { MonsterGLB, MONSTER_MOTIONS } from './MonsterGLB.js';
import { Entity, animate, clamp, damp, easeInOut, noise } from './util.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), _eu = new THREE.Euler();

let _grain = null;
/** Skin seen from a hand's breadth away: a little light under it, pores and fine creases (normals of a CC0 leather scan). */
export function skinLook(color, over = {}) {
  if (!_grain) {
    _grain = new THREE.TextureLoader().load((import.meta.env?.BASE_URL ?? './') + 'assets/creatures/skin_grain.webp');
    _grain.wrapS = _grain.wrapT = THREE.RepeatWrapping;
    _grain.anisotropy = 8;
  }
  return { color, sss: 0.25, atmoRim: 0.5, detailMap: _grain, detailRepeat: 13, detailStrength: 0.32, ...over };
}

/** Point from an Object3D | Vector3 | () => Vector3. */
export function pointOf(t, out) {
  if (!t) return null;
  if (typeof t === 'function') return out.copy(t());
  return t.isObject3D ? t.getWorldPosition(out) : out.copy(t);
}

// ---------------------------------------------------------------- spring bones
/**
 * Chains of bones that swing: verlet tails that want to keep their modelled direction and are pulled down by gravity.
 *   chains: [{ bones: [names], stiff (0..1 per step), drag, gravity (m/s2), wind, cone (rad a joint may fold) }]   colliders: [{ bone, offset, r }]
 *   front / back: a bone whose body the chain lies on: it may swing away from that chest (or back), never sink into it;
 *   gap: metres in front of where it was modelled that it is kept (the head turns, the chest does not)
 * The motion of the whole monster is mostly taken out (`maxLag` m/s is left), so hair does not explode at 60 km/h.
 */
export class Springs {
  constructor(m, chains, { colliders = [], maxLag = 3.2, maxSpin = 1.4, wind = 0.6, follow = null } = {}) {
    this.m = m;
    this.maxLag = maxLag;
    this.maxSpin = maxSpin; // rad/s of the monster's own turning that the tails feel
    this.wind = wind;
    this.follow = m.bone(follow || '') || m.root; // whose travel counts as the monster's own (a clip may fling the neck about)
    this.pull = new THREE.Vector3(); // extra acceleration (m/s2, world), e.g. entrails straining toward a face
    this.stiffen = 0;
    this.chains = [];
    for (const c of chains) {
      const bones = c.bones.map((n) => m.bone(n)).filter(Boolean);
      if (!bones.length) continue;
      const J = bones.map((b, i) => {
        const off = bones[i + 1] ? bones[i + 1].position.clone() : (i ? b.position.clone() : new THREE.Vector3(0, -0.06, 0));
        return { b, rest: b.position.clone(), len: off.length(), dir: off.normalize(), cur: new THREE.Vector3(), prev: new THREE.Vector3() };
      });
      const lie = m.bone(c.front || c.back || '');
      if (lie) {
        // how deep every joint's tip lies in that bone's own frame, as modelled (all bones rest unrotated)
        const z = (o) => m.lib.rest.get(o.name).p.z;
        J.forEach((j) => (j.z = z(j.b) - z(lie) + j.dir.z * j.len));
      }
      this.chains.push({ stiff: 0.05, drag: 0.12, gravity: 7, wind: 1, cone: 1.1, gap: 0, ...c, bones, J, lie, lieInv: new THREE.Matrix4(), ph: Math.random() * 40 });
    }
    this.colliders = colliders.map((c) => ({ ...c, b: m.bone(c.bone), off: new THREE.Vector3(...(c.offset || [0, 0, 0])), p: new THREE.Vector3() })).filter((c) => c.b);
    this.last = new THREE.Vector3();
    this.lastQ = new THREE.Quaternion();
    this.turn = new THREE.Quaternion();
    this.fresh = true;
    this.t = 0;
  }
  reset() {
    this.fresh = true;
  }
  step(dt) {
    const m = this.m;
    if (!(dt > 0)) return;
    this.t += dt;
    m.model.updateWorldMatrix(true, true);
    const ws = m.model.getWorldScale(_s).x;
    this.follow.getWorldPosition(_a);
    const jump = _b.subVectors(_a, this.last);
    this.last.copy(_a);
    if (jump.length() > 3) this.fresh = true;
    // what is left of the monster's own travel after `maxLag`
    const v = jump.length() / dt, keep = v > this.maxLag ? this.maxLag / v : 1;
    const shift = jump.multiplyScalar(1 - keep).clone();
    // the same for turning: a quick half turn must not throw everything outwards
    m.model.getWorldQuaternion(_q);
    const turn = this.turn.copy(_q).multiply(this.lastQ.invert());
    this.lastQ.copy(_q);
    const w = (2 * Math.acos(Math.min(1, Math.abs(turn.w)))) / dt;
    turn.slerp(_q1.identity(), w > this.maxSpin ? this.maxSpin / w : 1);
    const hub = m.root.getWorldPosition(new THREE.Vector3());
    for (const c of this.colliders) c.p.copy(c.off).applyMatrix4(c.b.matrixWorld);
    const n = Math.min(3, Math.max(1, Math.ceil(dt * 70))), h = Math.min(dt, 0.05) / n;
    for (const c of this.chains) {
      const J = c.J, p0 = c.bones[0].parent;
      p0.getWorldQuaternion(_qp);
      if (c.lie) c.lieInv.copy(c.lie.matrixWorld).invert();
      const wx = noise.noise2D(this.t * 0.45, c.ph) * this.wind * c.wind, wz = noise.noise2D(this.t * 0.38, c.ph + 9) * this.wind * c.wind;
      for (let s = 0; s < n; s++) {
        _a.copy(J[0].rest).applyMatrix4(p0.matrixWorld); // joint
        _q.copy(_qp);
        for (const j of J) {
          const L = j.len * ws;
          _c.copy(j.dir).applyQuaternion(_q); // where the pose wants this bone to point
          if (this.fresh) {
            j.cur.copy(_a).addScaledVector(_c, L * 0.5);
            j.cur.y -= L * 0.5;
            j.prev.copy(j.cur);
          } else if (s === 0) {
            j.cur.add(shift).sub(hub).applyQuaternion(turn).add(hub);
            j.prev.add(shift).sub(hub).applyQuaternion(turn).add(hub);
          }
          _d.subVectors(j.cur, j.prev).multiplyScalar(1 - c.drag).clampLength(0, 3.5 * h);
          j.prev.copy(j.cur);
          j.cur.add(_d);
          j.cur.x += (wx + this.pull.x) * h * h;
          j.cur.y += (this.pull.y - c.gravity) * h * h;
          j.cur.z += (wz + this.pull.z) * h * h;
          _e.copy(_a).addScaledVector(_c, L);
          j.cur.lerp(_e, Math.min(0.9, c.stiff + this.stiffen * 0.2));
          for (const k of this.colliders) {
            const R = k.r * ws;
            _e.subVectors(j.cur, k.p);
            const d = _e.length();
            if (d < R && d > 1e-5) j.cur.addScaledVector(_e, (R - d) / d);
          }
          if (c.lie) {
            _e.copy(j.cur).applyMatrix4(c.lieInv);
            const lim = c.front ? j.z - c.gap : j.z - 0.006;
            if (c.front ? _e.z > lim : _e.z < lim) {
              _e.z = lim;
              j.cur.copy(_e.applyMatrix4(c.lie.matrixWorld));
            }
          }
          _d.subVectors(j.cur, _a);
          const l = _d.length() || 1e-6;
          _d.multiplyScalar(1 / l);
          const co = _c.dot(_d);
          if (co < Math.cos(c.cone)) { // no joint folds further than this
            _d.addScaledVector(_c, -co);
            if (_d.lengthSq() < 1e-8) _d.set(1, 0, 0).addScaledVector(_c, -_c.x);
            _d.normalize().multiplyScalar(Math.sin(c.cone)).addScaledVector(_c, Math.cos(c.cone));
          }
          j.cur.copy(_a).addScaledVector(_d, L);
          // the bone's world rotation: the shortest turn from the wanted to the swung direction
          _q1.setFromUnitVectors(_c, _d);
          if (s === n - 1) j.b.quaternion.copy(_q2.copy(_q).invert().multiply(_q1).multiply(_q));
          _q.premultiply(_q1);
          _a.copy(j.cur);
        }
      }
    }
    this.fresh = false;
  }
}

// ---------------------------------------------------------------- arms
function turnWorld(bone, q) {
  bone.parent.getWorldQuaternion(_qp);
  bone.quaternion.premultiply(_q2.copy(_qp).invert().multiply(q).multiply(_qp));
  bone.updateWorldMatrix(false, true);
}
/** Bend a → b → c so that c reaches `target` (weight 0..1), the elbow staying on the side where the pose has it. */
export function reachArm(m, side, target, w) {
  const a = m.bone('upperarm01_' + side), b = m.bone('lowerarm01_' + side), c = m.bone('wrist_' + side);
  if (!a || !b || !c || w < 0.003) return;
  a.updateWorldMatrix(true, true);
  const A = _a.setFromMatrixPosition(a.matrixWorld), B = _b.setFromMatrixPosition(b.matrixWorld), C = _c.setFromMatrixPosition(c.matrixWorld);
  const T = C.clone().lerp(target, w), l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const u = _d.subVectors(T, A), L = clamp(u.length(), Math.abs(l1 - l2) * 1.05, (l1 + l2) * 0.999);
  u.normalize();
  const pole = _e.subVectors(B, A);
  pole.addScaledVector(u, -pole.dot(u));
  if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0).addScaledVector(u, u.y);
  pole.normalize();
  const ca = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1);
  const E = A.clone().addScaledVector(u, l1 * ca).addScaledVector(pole, l1 * Math.sqrt(1 - ca * ca)), W = A.clone().addScaledVector(u, L);
  turnWorld(a, _q1.setFromUnitVectors(B.sub(A).normalize(), _s.subVectors(E, A).normalize()));
  _b.setFromMatrixPosition(b.matrixWorld);
  _c.setFromMatrixPosition(c.matrixWorld);
  turnWorld(b, _q1.setFromUnitVectors(_c.sub(_b).normalize(), _s.subVectors(W, _b).normalize()));
}

// ---------------------------------------------------------------- the entity
/**
 * opts: { glb: MonsterGLB options, headHeight (before the model is there), springs(m) -> Springs, jaw: degrees at mouth = 1,
 *         blink: seconds between blinks (0 = never), eyeRange: degrees, faces: morph names }
 * Face: setFace(name, 0..1, speed) eases a morph; mouth(k, speed) opens the jaw together with the `scream` morph.
 */
export class MonsterEntity extends Entity {
  constructor(id, o = {}) {
    super(id);
    this.o = o;
    this.opacity = 1;
    this.face = {}; // morph -> { v, t, s }
    this._mouth = { v: 0, t: 0, s: 4 };
    this._blinkT = 1 + Math.random() * 3;
    this._blink = 0;
    this.eyesTo = null;
    this._eye = { yaw: 0, pitch: 0, jx: 0, jy: 0, t: 0 };
    this.arms = { R: null, L: null };
    this.faceAnchor = new THREE.Object3D();
    this.faceAnchor.position.set(0, o.headHeight ?? 1.6, 0);
    this.root.add(this.faceAnchor);
    this._hp = new THREE.Vector3();
    this.m = new MonsterGLB(id, {
      ...(o.glb || {}),
      onReady: (m) => {
        const b = m.bone('faceAnchor');
        if (b) {
          b.add(this.faceAnchor);
          this.faceAnchor.position.set(0, 0, 0);
        }
        this.springs = o.springs?.(m) || null;
        this.onModel?.(m);
      },
    });
    this.root.add(this.m.root);
    this.m.post = (m, dt) => this._post(m, dt);
    // what scare.js holds on to
    const self = this;
    this.bones = { Head: { get scale() { return self.m.bone('head')?.scale || (self._noScale ||= new THREE.Vector3(1, 1, 1)); }, getWorldPosition: (out) => out.copy(self.headPosition) } };
    this.materials = this.m.materials;
  }

  // ------------------------------------------------------------- placement
  /** Stand at `pos` (world, on the ground) facing `face` (a world direction, or a point further than 2 m from the origin). */
  placeAt(pos, face = null) {
    if (!this.root.parent) engine.scene.add(this.root);
    const par = this.root.parent;
    par.updateWorldMatrix(true, false);
    this.root.position.copy(par.worldToLocal(_a.copy(pos)));
    if (face) {
      const d = face.isObject3D ? face.getWorldPosition(new THREE.Vector3()).sub(pos) : face.clone();
      if (!face.isObject3D && face.lengthSq() > 4) d.sub(pos);
      d.y = 0;
      if (d.lengthSq() > 1e-6) this.root.rotation.set(0, Math.atan2(-d.x, -d.z), 0);
    }
    return this;
  }
  /** The face between the eyes (world). Shared vector: copy it to keep it. */
  get headPosition() {
    this.faceAnchor.updateWorldMatrix(true, false);
    return this._hp.setFromMatrixPosition(this.faceAnchor.matrixWorld);
  }

  // ------------------------------------------------------------- looks
  setOpacity(a) {
    this.opacity = a;
    this.m.setOpacity(a);
  }
  setVisible(v) {
    this.root.visible = v;
  }
  setLod(n = null) {
    this.m.setLod(n);
  }
  setWet(k) {
    this.m.setWet(k);
  }
  setLayer(n) {
    this.m.opts.layer = n;
    this.m.whenReady(() => this.m.model.traverse((x) => x.isMesh && x.layers.set(n)));
  }
  async vanish(d = 1.5) {
    const a0 = this.opacity;
    await animate(d, (k) => this.setOpacity(a0 * (1 - k)), easeInOut);
  }

  // ------------------------------------------------------------- face and gaze
  setFace(name, v, speed = 4) {
    const f = this.face[name] || (this.face[name] = { v: 0, t: 0, s: 4 });
    f.t = v;
    f.s = speed;
  }
  /** 0 = closed .. 1 = the jaw as far as it goes */
  mouth(k, speed = 4) {
    this._mouth.t = k;
    this._mouth.s = speed;
  }
  lookAt(target, opts = {}) {
    this.eyesTo = target || null;
    this.m.lookAt(target || null, { weight: 1, ...opts });
  }
  setGhostMotion(name = 'none', opts = {}) {
    this.motion = name;
    if (name === 'gape') this.mouth(opts.amount ?? 1, opts.instant ? 14 : 5);
    return MONSTER_MOTIONS[name] ? this.m.setGhostMotion(name, opts) : false;
  }
  /** The dials scare.js and the deaths turn: { mouthStretch, headRoll, jitter }; the others have no meaning here. */
  setGhost(o = {}, speed = 4) {
    if (o.mouthStretch !== undefined) this.mouth(o.mouthStretch, Math.min(16, speed));
    if (o.headRoll !== undefined) this._rollT = o.headRoll;
    if (o.jitter !== undefined) this.m.gmT.twitch = Math.min(1, o.jitter * 0.6);
    return this;
  }
  setGore() {}
  setExpression() {}
  /** Hold a hand at a moving target: side 'L' | 'R', target Object3D | null, { weight, blend }. */
  setHandTarget(side, target, { weight = 1, blend = 0.2 } = {}) {
    const c = this.arms[side] || (this.arms[side] = { w: 0 });
    if (target) c.target = target;
    c.wT = target ? weight : 0;
    c.speed = 1 / Math.max(0.02, blend);
  }

  // ------------------------------------------------------------- every frame
  step(dt) {
    const mo = this._mouth;
    mo.v += (mo.t - mo.v) * Math.min(1, dt * mo.s);
    this.m.roll = damp(this.m.roll || 0, this._rollT || 0, 3, dt);
    // blinking: quick shut, slower open; never while the mouth is wide
    let bl = 0;
    if (this.o.blink) {
      this._blinkT -= dt;
      if (this._blinkT < 0) {
        this._blink = 1;
        this._blinkT = this.o.blink * (0.5 + Math.random());
      }
      if (this._blink > 0) {
        this._blink = Math.max(0, this._blink - dt / 0.24);
        const x = 1 - this._blink;
        bl = (x < 0.35 ? x / 0.35 : 1 - (x - 0.35) / 0.65) * (1 - Math.min(1, mo.v * 3));
      }
    }
    const F = this.face;
    if (!F.blink) F.blink = { v: 0, t: 0, s: 5 };
    for (const [n, f] of Object.entries(F)) {
      f.v += (f.t - f.v) * Math.min(1, dt * f.s);
      const v = n === 'blink' ? Math.max(f.v, bl) : f.v;
      if (Math.abs(v - (f.out ?? -1)) > 1e-3) this.m.setMorph(n, (f.out = v));
    }
    const sc = this.o.screamMorph ?? 'scream';
    if (sc && Math.abs(mo.v - (this._scOut ?? 0)) > 1e-3) this.m.setMorph(sc, (this._scOut = mo.v));
    // hardly any light gets between closed lips
    if (this.m.materials.mouth) this.m.materials.mouth.color.setScalar(Math.min(1, 0.22 + 1.1 * Math.max(mo.v, (F.smile?.v || 0) * 0.15, (F.grin?.v || 0) * 0.3, (F.wrong?.v || 0) * 0.3)));
    for (const s of ['R', 'L']) {
      const c = this.arms[s];
      if (c) c.w += (c.wT - c.w) * Math.min(1, dt * c.speed);
    }
    this.m.step(dt);
  }
  _post(m, dt) {
    if (this._mouth.v > 0.002) {
      const j = m.bone('jaw');
      if (j) {
        // the clips open the jaw too: only what is still missing is added
        const want = this._mouth.v * (this.o.jaw ?? 30) * (Math.PI / 180) * (1 + 0.05 * Math.sin(this.time * 55) * this._mouth.v);
        const add = want + 2 * Math.atan2(j.quaternion.x, j.quaternion.w);
        if (add > 0) j.quaternion.multiply(_q.setFromAxisAngle(X, -add));
      }
    }
    this._eyes(m, dt);
    const { L, R } = this.arms, at = (c) => (c && c.w > 0.003 && c.target ? pointOf(c.target, new THREE.Vector3()) : null);
    let tL = at(L), tR = at(R);
    if (tL && tR) {
      // both hands at one thing: each takes the side it is on (the arms never cross), whoever named the sides
      const side = (v) => m.model.worldToLocal(_a.copy(v)).x;
      if (side(tL) > side(tR)) [tL, tR] = [tR, tL];
    }
    if (tL) reachArm(m, 'L', tL, L.w);
    if (tR) reachArm(m, 'R', tR, R.w);
    this.late?.(m, dt);
    this.springs?.step(dt);
  }
  _eyes(m, dt) {
    const e = this._eye, r = ((this.o.eyeRange ?? 24) * Math.PI) / 180, head = m.bone('head');
    if (!head) return;
    let y = 0, p = 0;
    if (this.eyesTo && pointOf(this.eyesTo, _a)) {
      head.updateWorldMatrix(true, false);
      this.faceAnchor.getWorldPosition(_b);
      _a.sub(_b).applyQuaternion(head.getWorldQuaternion(_q).invert());
      y = clamp(Math.atan2(-_a.x, -_a.z), -r, r);
      p = clamp(Math.atan2(_a.y, Math.hypot(_a.x, _a.z)), -r * 0.7, r * 0.7);
    }
    e.t -= dt;
    if (e.t < 0) {
      e.t = 0.25 + Math.random() * 1.4; // eyes are never perfectly still
      e.jx = (Math.random() - 0.5) * 0.05;
      e.jy = (Math.random() - 0.5) * 0.035;
    }
    const k = Math.min(1, dt * 22);
    e.yaw += (y + e.jx - e.yaw) * k;
    e.pitch += (p + e.jy - e.pitch) * k;
    if (this.eyesTo || this.o.eyesAlive) for (const n of ['eye_R', 'eye_L']) m.bone(n)?.quaternion.setFromEuler(_eu.set(e.pitch, e.yaw, 0, 'YXZ'));
  }

  dispose() {
    if (this.disposed) return;
    this.m.dispose();
    super.dispose();
  }
}

export const chain = (name, n, o = {}) => ({ bones: Array.from({ length: n }, (_, i) => `${name}_${i}`), ...o });
