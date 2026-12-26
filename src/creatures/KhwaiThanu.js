// ควายธนู (khwai thanu): the sorcerer's buffalo. A real buffalo skull on a frame of split, burnt bamboo, lashed with
// rattan and red thread, nailed, sealed with black resin, packed with ash that has never gone out.
// Model: tools/blender/creatures/khwaiThanu_*.py -> public/assets/creatures/khwaiThanu.glb
//
//   const b = createKhwaiThanu(); scene.add(b.root);
//   placeAt(pos, face)            stand at a world point, facing a world direction (may be called every frame)
//   setGait('idle'|'walk'|'charge', mps)        hooves matched to the ground speed (charge: 5 to 17 m/s)
//   setEmber(k 0..1)              how hot it burns: eyes, throat, seams, the light it throws. It breathes and gutters by itself
//   paw() -> Promise (1.9 s)      toss() -> Promise      lookAt(target | null)
//   chargeAt(point, mps) -> Promise   runs through the point      dodgeMiss() -> Promise   brakes, skids round to face back
//   burst(velocity?) -> Promise   comes apart: every slat, coil and nail flies, bounces and lies there; gone after about 3 s
//   collapse() -> Promise         kneels and falls in on itself, whole      halt()
//   grabPose(k) headPosition setOpacity(a) setLod(n|null) setGhostMotion(name) vanish(s) -> Promise  dispose()
//   clips (this.m.play): idle walk charge paw toss skid collapse grab
import * as THREE from 'three';
import { lightPool } from '../render/index.js';
import { Beast } from './Beast.js';
import { clamp, damp, noise } from './util.js';

const EMBER = 0xff7a2a;
const GAITS = {
  idle: [{ clip: 'idle' }],
  walk: [{ clip: 'walk', speed: 0.9, max: 3 }],
  charge: [{ clip: 'walk', speed: 0.9, upTo: 1.6, max: 3 }, { clip: 'charge', speed: 6.9, min: 0.6, max: 2.1 }],
};
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export class KhwaiThanu extends Beast {
  constructor(opts = {}) {
    super('khwaiThanu', {
      look: { chain: ['neck1', 'neck2', 'head'], share: [1, 1, 1], maxYaw: 0.8, maxPitch: 0.45, speed: 3 },
      swayBones: ['tail2'], twitchBones: ['jaw'], lodDist: opts.lodDist ?? 26,
      materials: { core: { wet: 0.1, atmoRim: 0.3 }, bamboo: { wet: 0.2, atmoRim: 0.45 }, cloth: { wet: 0.2, atmoRim: 0.3 } },
    }, GAITS);
    this.grabFace = new THREE.Vector3(0, -0.12, -0.44); // from between the eyes to the muzzle
    this.ember = this.emberT = opts.ember ?? 0.6;
    this._heat = 1; // drops to 0 when it bursts
    this._t = Math.random() * 40;
    this.anchor = new THREE.Object3D();
    this.anchor.position.set(0, 1.15, -0.9);
    this.root.add(this.anchor);
    // the fire inside, thrown on the road and on the inside of its own cage
    this.light = opts.light === false ? null : lightPool.add({ object: this.anchor, color: EMBER, intensity: 0, distance: 7, decay: 2, flicker: 'none', glow: false, scatter: 0.15, priority: 3 });
    this.m.whenReady(() => {
      const M = this.m.materials;
      this._e0 = { core: M.core?.emissiveIntensity ?? 1, bamboo: M.bamboo?.emissiveIntensity ?? 1 };
    });
  }

  setEmber(k) {
    this.emberT = clamp(k, 0, 1);
  }
  paw() {
    return this.act('paw', { fade: 0.2 });
  }
  toss() {
    return this.act('toss', { fade: 0.15 });
  }
  collapse() {
    this.emberT = 0.1;
    return this.act('collapse', { hold: true, fade: 0.15 });
  }
  /** Gallop to (and through) a world point. */
  chargeAt(point, mps = 11) {
    return this.moveTo(point, mps, { gait: 'charge', turn: 1.6, stop: Math.max(0.3, mps * 0.03), end: null });
  }
  /** Missed: brakes on stiff forelegs, the rump swings round, and it stands facing the way it came. */
  dodgeMiss() {
    const id = ++this._move, v0 = Math.max(4, this.speed), y0 = this.root.rotation.y, T = 1.25, side = Math.random() < 0.5 ? 1 : -1;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.quaternion), p0 = this.root.position.clone();
    let t = 0;
    this.act('skid', { fade: 0.1 }).then(() => id === this._move && this.setGait('idle'));
    this.emberT = 1;
    return new Promise((res) => this.task((dt) => {
      if (id !== this._move) return res(false), true;
      t += dt;
      const k = clamp(t / T, 0, 1), s = v0 * T * (k - (k * k) / 2) * 0.8, a = k * k * (3 - 2 * k);
      this.root.position.copy(p0).addScaledVector(dir, s);
      this.root.quaternion.setFromAxisAngle(_v.set(0, 1, 0), y0 + side * a * Math.PI);
      if (k < 1) return false;
      this.speed = 0;
      res(true);
      return true;
    }));
  }

  /** Comes apart where it is, keeping `velocity` (world m/s; default: the way it was running). */
  burst(velocity = null) {
    if (this._burst) return this._burst;
    if (!this.m.loaded || !this.root.parent) return this.vanish(0.8);
    const vel = velocity?.clone() || new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(_q)).multiplyScalar(this.speed * 0.75);
    this._move++;
    this.root.updateWorldMatrix(true, true);
    const debris = new Debris(this, vel);
    this.m.setLod(0);
    this.root.parent.add(debris.group);
    this._debris = debris;
    this._act = ++this._tok;
    this.m.play('collapse', { loop: false, fade: 0.1, speed: 1.9 });
    this.ember = 1.5; // the fire gets air, then goes out
    this.emberT = 0;
    let t = 0;
    return (this._burst = new Promise((res) => this.task((dt) => {
      t += dt;
      this._heat = 1 - clamp((t - 0.15) / 1.3, 0, 1);
      // what is left of it is a heap of ash that settles, among the slats
      const c = clamp((t - 0.3) / 1.4, 0, 1);
      this.m.root.scale.set(1 + 0.25 * c, 1 - 0.9 * c * c, 1 + 0.2 * c);
      this.m.setOpacity(1 - clamp((t - 2.3) / 0.7, 0, 1));
      debris.step(Math.min(dt, 0.05), t);
      if (t < 3.05) return false;
      debris.dispose();
      this._debris = null;
      res(true);
      return true;
    })));
  }

  step(dt) {
    super.step(dt);
    this._t += dt;
    this.ember = damp(this.ember, this.emberT, this.emberT > this.ember ? 3 : 1.6, dt);
    const M = this.m.materials, t = this._t;
    // drawn by its breath: two bellows strokes per idle loop, faster when it runs; and the crawl of real coals
    const run = this.gait === 'charge' ? 1 : 0, breath = 0.5 + 0.5 * Math.sin(t * (run ? 9 : 2.86)), crawl = 0.8 + 0.35 * noise.noise2D(t * 1.7, 3.1) + 0.2 * noise.noise2D(t * 6.3, 9.7);
    const k = this.ember * this._heat * (0.72 + 0.4 * breath) * crawl;
    if (this._e0) {
      if (M.core) M.core.emissiveIntensity = this._e0.core * (0.05 + 3.4 * k);
      if (M.bamboo) M.bamboo.emissiveIntensity = this._e0.bamboo * 2.2 * k * k;
    }
    if (this.light) this.light.intensity = 5.5 * k * (this.m.opacity ?? 1);
  }
  dispose() {
    this._debris?.dispose();
    this.light?.dispose?.();
    super.dispose();
  }
}

// ------------------------------------------------------------------------------------------------ the pieces
const pieceCache = new WeakMap(); // geometry -> Int32Array piece id per vertex

/** Which hand-made piece each vertex belongs to: shared edges, and vertices lying on top of each other (seams). */
function piecesOf(geo) {
  if (pieceCache.has(geo)) return pieceCache.get(geo);
  const p = geo.attributes.position, n = p.count, id = new Int32Array(n), at = new Map(), ix = geo.index.array;
  for (let i = 0; i < n; i++) id[i] = i;
  const find = (i) => {
    while (id[i] !== i) i = id[i] = id[id[i]];
    return i;
  };
  const join = (a, b) => ((a = find(a)), (b = find(b)), a !== b && (id[Math.max(a, b)] = Math.min(a, b)));
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(p.getX(i) * 5e3)},${Math.round(p.getY(i) * 5e3)},${Math.round(p.getZ(i) * 5e3)}`;
    if (at.has(k)) join(i, at.get(k));
    else at.set(k, i);
  }
  for (let i = 0; i < ix.length; i += 3) join(ix[i], ix[i + 1]), join(ix[i], ix[i + 2]);
  for (let i = 0; i < n; i++) id[i] = find(i);
  pieceCache.set(geo, id);
  return id;
}

/**
 * Rigid pieces, posed once from the skeleton and then thrown: bamboo and cloth as they were lashed, skull and horns whole.
 * Each piece is one bone of a throw-away skeleton, so the same shaders draw it (no compile in the middle of the scare).
 */
class Debris {
  constructor(beast, vel) {
    this.group = new THREE.Group();
    this.group.name = 'khwaiThanu:debris';
    this.sets = [];
    this.ground = beast.root.getWorldPosition(new THREE.Vector3()).y;
    const centre = beast.root.localToWorld(new THREE.Vector3(0, 1.0, 0)), meshes = [];
    beast.m.root.traverse((o) => o.isSkinnedMesh && !/_lod1/i.test(o.name) && !/_lod1/i.test(o.parent?.name || '') && meshes.push(o));
    for (const o of meshes) {
      const g = o.geometry, isCore = o.material === beast.m.materials.core;
      if (!isCore) {
        this.add(o, piecesOf(g), centre, vel, false);
        o.visible = false;
        continue;
      }
      // only what is bound to the skull bone alone: skull, horns, coals
      const head = o.skeleton.bones.findIndex((b) => b.name === 'head'), id = new Int32Array(g.attributes.position.count).fill(-1), J = g.attributes.skinIndex, S = g.attributes.skinWeight;
      for (let i = 0; i < id.length; i++) for (let k = 0; k < 4; k++) if (J.getComponent(i, k) === head && S.getComponent(i, k) > 0.97) id[i] = 0;
      this.add(o, id, centre, vel, true);
      // the body it leaves behind has no head
      const keep = [], ix = g.index.array;
      for (let i = 0; i < ix.length; i += 3) if (id[ix[i]] < 0 || id[ix[i + 1]] < 0 || id[ix[i + 2]] < 0) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      this.stub = new THREE.BufferGeometry();
      for (const k of Object.keys(g.attributes)) this.stub.setAttribute(k, g.attributes[k]);
      this.stub.setIndex(keep);
      this.stub.boundingSphere = g.boundingSphere;
      o.geometry = this.stub;
    }
  }
  add(o, id, centre, v0, heavy) {
    const g = o.geometry, src = g.attributes.position, n = src.count, map = new Map(), bodies = [], P = new Float32Array(n * 3), N = new Float32Array(n * 3), J = new Uint16Array(n * 4), S = new Float32Array(n * 4);
    const v = new THREE.Vector3(), nn = new THREE.Vector3(), w = new THREE.Vector3(), own = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      if (id[i] < 0) continue;
      v.fromBufferAttribute(src, i);
      w.copy(v).addScaledVector(nn.fromBufferAttribute(g.attributes.normal, i), 0.01);
      o.applyBoneTransform(i, v);
      o.applyBoneTransform(i, w);
      w.applyMatrix4(o.matrixWorld).sub(v.applyMatrix4(o.matrixWorld)).normalize();
      v.toArray(P, i * 3);
      w.toArray(N, i * 3);
      let b = map.get(id[i]);
      if (b === undefined) map.set(id[i], (b = bodies.length)), bodies.push({ c: new THREE.Vector3(), n: 0, r: 0, axis: new THREE.Vector3(0, 0, 1) });
      bodies[b].c.add(v);
      bodies[b].n++;
      own[i] = J[i * 4] = b;
      S[i * 4] = 1;
    }
    for (const b of bodies) b.c.divideScalar(b.n);
    for (let i = 0; i < n; i++) {
      if (own[i] < 0) continue;
      const b = bodies[own[i]];
      v.fromArray(P, i * 3).sub(b.c).toArray(P, i * 3);
      if (v.length() > b.r) (b.r = v.length()), b.axis.copy(v).normalize();
    }
    for (const b of bodies) {
      const out = b.c.clone().sub(centre), far = Math.max(0.25, out.length()), kick = heavy ? 1.2 : (1.3 + 3.2 * Math.random()) / (0.6 + b.r);
      b.p = b.c.clone();
      b.v = v0.clone().multiplyScalar(0.55 + 0.45 * Math.random()).addScaledVector(out.divideScalar(far), kick).add(v.set((Math.random() - 0.5) * 1.2, heavy ? 1.5 : 0.6 + 2.6 * Math.random(), (Math.random() - 0.5) * 1.2));
      b.w = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(heavy ? 4 : 14 / (0.4 + b.r));
      b.q = new THREE.Quaternion();
      b.delay = heavy ? 0 : Math.random() * 0.16;
      b.thick = heavy ? 0.17 : 0.018;
      b.bone = new THREE.Bone();
      b.bone.matrixWorld.makeTranslation(b.p);
    }
    const geo = new THREE.BufferGeometry(), idx = g.index.array, keep = [];
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(S, 4));
    for (const k of ['uv', 'color']) if (g.attributes[k]) geo.setAttribute(k, g.attributes[k]);
    for (let i = 0; i < idx.length; i += 3) if (own[idx[i]] >= 0 && own[idx[i + 1]] >= 0 && own[idx[i + 2]] >= 0) keep.push(idx[i], idx[i + 1], idx[i + 2]);
    geo.setIndex(keep);
    const mesh = new THREE.SkinnedMesh(geo, o.material);
    mesh.bind(new THREE.Skeleton(bodies.map((b) => b.bone), bodies.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    mesh.layers.mask = o.layers.mask;
    mesh.frustumCulled = false;
    mesh.castShadow = o.castShadow;
    mesh.receiveShadow = o.receiveShadow;
    this.group.add(mesh);
    this.sets.push({ mesh, geo, bodies });
  }
  step(dt, t) {
    const a = new THREE.Vector3(), b2 = new THREE.Vector3(), dq = new THREE.Quaternion(), I = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (const s of this.sets) for (const b of s.bodies) {
      if (t < b.delay || b.still) continue;
      b.v.y -= 9.8 * dt;
      b.p.addScaledVector(b.v, dt);
      const spin = b.w.length() * dt;
      if (spin > 1e-4) b.q.premultiply(dq.setFromAxisAngle(a.copy(b.w).normalize(), spin));
      a.copy(b.axis).applyQuaternion(b.q);
      const y = this.ground + b.thick + Math.abs(a.y) * b.r * 0.85;
      if (b.p.y < y) {
        // an end is down: the slat falls flat, skids and stops
        b.p.y = y;
        if (b.v.y < 0) b.v.y *= -0.26;
        const f = Math.exp(-dt * 7);
        b.v.x *= f;
        b.v.z *= f;
        b.w.multiplyScalar(Math.exp(-dt * 12));
        b2.set(a.x, 0, a.z);
        if (b2.lengthSq() > 1e-4) b.q.premultiply(dq.setFromUnitVectors(a, b2.normalize()).slerp(I, Math.exp(-dt * 9)));
        if (Math.abs(a.y) < 0.02 && b.v.lengthSq() < 0.02) b.still = true;
      }
      b.bone.matrixWorld.compose(b.p, b.q, one);
    }
  }
  dispose() {
    this.group.removeFromParent();
    for (const s of this.sets) s.geo.dispose(), s.mesh.skeleton.dispose();
    this.stub?.dispose();
    this.sets.length = 0;
  }
}
