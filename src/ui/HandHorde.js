// About a hundred dead people's hands reaching out of the dark (HorrorHands.js, the wrong fork): they
// crawl in from every side, grasp, converge, and at the end rush the camera and smother the view.
//
// Every hand is the scanned hand of the characters (HeroHand.js) in one of several builds (women's
// slender hands with grown nails, men's, old bony ones, children's) and poses, baked into static
// geometry and drawn with InstancedMesh: one draw call per variant. Skin tone, relief (age), earth in
// the creases and dried blood (from a CC0 blood scan) differ per hand; the fingers flex in the shader.
import * as THREE from 'three';
import { heroHandPose, heroSkinMaterial, loadHandPack, HAND_SHAPES } from '../characters/HeroHand.js';

const ARM = { arm: 5 };
const VARIANTS = [
  // near hands: the subdivided mesh
  { near: true, age: 1, shape: { ...HAND_SHAPES.woman, ...ARM }, curl: { i: 0.06, m: 0.14, r: 0.22, p: 0.16, t: 0.0 }, spread: 1.9, wrist: -0.22 },
  { near: true, age: 2, shape: { ...HAND_SHAPES.old, ...ARM }, curl: { i: 0.32, m: 0.4, r: 0.36, p: 0.46, t: 0.2 }, spread: 1.7, wrist: -0.35 },
  { near: true, age: 1, shape: { ...HAND_SHAPES.man, ...ARM }, curl: { i: 0.22, m: 0.3, r: 0.42, p: 0.34, t: 0.1 }, spread: 1.5, wrist: -0.15 },
  // the crowd
  { age: 1, shape: { ...HAND_SHAPES.woman, ...ARM }, curl: { i: 0.42, m: 0.5, r: 0.56, p: 0.6, t: 0.3 }, spread: 1.2, wrist: -0.3 },
  { age: 2, shape: { ...HAND_SHAPES.old, ...ARM }, curl: { i: -0.05, m: 0.05, r: 0.0, p: 0.1, t: -0.1 }, spread: 2.4, wrist: -0.25 },
  { age: 1, shape: { ...HAND_SHAPES.man, ...ARM }, curl: { i: 0.05, m: 0.1, r: 0.2, p: 0.28, t: 0.05 }, spread: 1.8, wrist: 0.1 },
  { age: 1, shape: { ...HAND_SHAPES.man, ...ARM }, curl: { i: 0.6, m: 0.62, r: 0.7, p: 0.66, t: 0.45 }, spread: 1.0, wrist: -0.1 },
  { age: 0, shape: { ...HAND_SHAPES.child, ...ARM }, curl: { i: 0.12, m: 0.2, r: 0.26, p: 0.22, t: 0.05 }, spread: 1.7, wrist: -0.2 },
];
// linear skin tones of the drowned, the burnt-out, the long buried
const TONES = [[0.4, 0.355, 0.315], [0.33, 0.29, 0.265], [0.27, 0.215, 0.18], [0.37, 0.34, 0.33], [0.22, 0.17, 0.14], [0.31, 0.29, 0.27]];

const rnd = (() => {
  let s = 9127;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
})();

export class HandHorde {
  /** Bakes the variants step by step (call build() early, during loading; it yields between steps). */
  constructor(scene, count = 100) {
    this.scene = scene;
    this.count = count;
    this.ready = false;
    this.meshes = [];
    this.hands = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  async build() {
    const pause = () => new Promise((r) => setTimeout(r, 0));
    const [ok, decal] = await Promise.all([loadHandPack(), new THREE.TextureLoader().loadAsync('assets/textures/decals/blood_smear_1.webp')]);
    if (!ok) throw new Error('hand pack missing');
    decal.wrapS = decal.wrapT = THREE.RepeatWrapping;
    decal.anisotropy = 4;
    const buckets = VARIANTS.map((v) => ({ v, list: [] }));
    const near = buckets.filter((b) => b.v.near), crowd = buckets.filter((b) => !b.v.near);
    for (let i = 0; i < this.count; i++) {
      const set = i < 18 ? near : crowd;
      const b = set[Math.floor(rnd() * set.length)];
      const h = this._newHand(i, b.v);
      b.list.push(h);
      this.hands.push(h);
    }
    const mat = heroSkinMaterial({ decal, pale: 0.72, vein: 0.85, armFade: [-4.6, -0.45], dither: true });
    this.material = mat;
    for (const { v, list } of buckets) {
      if (!list.length) continue;
      const geo = heroHandPose(v.shape, v.curl, { level: v.near ? 1 : 0, spread: v.spread, wrist: v.wrist });
      await pause();
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const vars = new Float32Array(list.length * 4), tones = new Float32Array(list.length * 3);
      list.forEach((h, j) => {
        const T = TONES[Math.floor(rnd() * TONES.length)], g = 0.85 + rnd() * 0.3;
        // relief by age, then blood on some, earth on most
        vars.set([[0.6, 1.0, 1.25][v.age] * (0.9 + rnd() * 0.2), rnd() < 0.34 ? 0.55 + rnd() * 0.45 : 0, rnd() < 0.75 ? 0.35 + rnd() * 0.65 : 0.12, rnd()], j * 4);
        tones.set(T.map((x) => x * g), j * 3);
        h.mesh = im;
        h.slot = j;
      });
      geo.setAttribute('aVar', new THREE.InstancedBufferAttribute(vars, 4));
      geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(tones, 3));
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.visible = false;
      this.scene.add(im);
      this.meshes.push(im);
    }
    this.ready = true;
  }

  /** One hand's script: where it comes from, what it grasps, when, how it twitches. */
  _newHand(i, v) {
    const wave = i < 30 ? 0 : 1;
    const a = rnd() * Math.PI * 2;
    const r0 = 0.5 + rnd() * 0.6;
    const start = new THREE.Vector3(Math.cos(a) * r0, -0.08 + rnd() * 0.32, Math.sin(a) * r0 * 0.9 - 0.1);
    // targets: the urn's rim, the ledge, the zebras' backs, the stick
    const ta = a + (rnd() - 0.5) * 0.9;
    const tr = 0.08 + rnd() * (v.curl.m > 0.45 ? 0.06 : 0.36);
    const target = new THREE.Vector3(Math.cos(ta) * tr, -0.07 + rnd() * 0.2, Math.sin(ta) * tr);
    const child = v.age === 0;
    if (i < 18) {
      // the nearer ones: on the front edge of the ledge, to the sides (the centre is the stick's)
      const sx = rnd() < 0.5 ? -1 : 1;
      target.set(sx * (0.13 + rnd() * 0.16), -0.05 + rnd() * 0.08, 0.04 + rnd() * 0.1);
      start.set(target.x * 2.4, -0.12 + rnd() * 0.08, 0.3 + rnd() * 0.15);
    } else if (Math.abs(target.x) < 0.09 && target.z > -0.12) {
      target.x = (target.x < 0 ? -1 : 1) * (0.09 + rnd() * 0.08); // keep the middle clear
    }
    return {
      t0: wave ? 0.8 + rnd() * 1.8 : 0.15 + rnd() * 0.9,
      dur: 1.3 + rnd() * 1.1,
      start, target,
      lift: 0.02 + rnd() * 0.06,
      scale: (0.064 + rnd() * 0.02) * (child ? 0.6 : 1),
      thin: 0.85 + rnd() * 0.25,
      roll: (rnd() - 0.5) * 2.6, // a random wrist roll
      tw: 5 + rnd() * 9,
      ph: rnd() * 10,
      rush: new THREE.Vector2((rnd() - 0.5) * 2, (rnd() - 0.5) * 2),
      rushAt: 3.9 + rnd() * 0.5,
      cur: start.clone(),
    };
  }

  /** t: seconds into the grab; camera: to rush it at the end. */
  update(t, camera) {
    if (!this.ready) return;
    for (const m of this.meshes) m.visible = t > 0.1;
    this.material.userData.uniforms.uTime.value = t;
    const m4 = this._m, q = this._q, p = this._p, s = this._s;
    const fwd = new THREE.Vector3(), up = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3();
    const camFwd = camera.getWorldDirection(new THREE.Vector3());
    const camRight = new THREE.Vector3().crossVectors(camFwd, camera.up).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, camFwd).normalize();
    for (const h of this.hands) {
      const k = Math.max(0, Math.min(1, (t - h.t0) / h.dur));
      if (k <= 0) {
        s.setScalar(0);
        m4.compose(h.start, q.identity(), s);
        h.mesh.setMatrixAt(h.slot, m4);
        continue;
      }
      const e = k * k * (3 - 2 * k);
      // crawl: lerp with a hump (over zebras and the ledge edge), a little creeping hesitation
      p.lerpVectors(h.start, h.target, e);
      p.y += Math.sin(Math.PI * e) * h.lift;
      const creep = Math.sin(t * h.tw * 0.3 + h.ph) * 0.004 * (1 - e);
      p.x += creep;
      // the end: they rush the lens and smother it
      const rk = Math.max(0, Math.min(1, (t - h.rushAt) / 0.7));
      if (rk > 0) {
        const re = rk * rk;
        const cp = camera.position;
        const aim = this._aim || (this._aim = new THREE.Vector3());
        aim.copy(cp).addScaledVector(camFwd, 0.5 + 0.08 * (1 - re)).addScaledVector(camRight, h.rush.x * 0.17).addScaledVector(camUp, h.rush.y * 0.1);
        p.lerp(aim, re);
      }
      // never nearer than 0.45 m to the lens
      const toP = this._tp || (this._tp = new THREE.Vector3());
      toP.subVectors(p, camera.position);
      const dd = toP.length();
      if (dd < 0.45) p.copy(camera.position).addScaledVector(toP.normalize(), 0.45);
      // orientation: fingers lead along the motion, palm down onto what they crawl over
      fwd.copy(rk > 0 ? camFwd.clone().negate() : h.target.clone().sub(h.start)).normalize();
      if (rk > 0) fwd.lerp(h.target.clone().sub(h.start).normalize(), 1 - rk).normalize();
      z.set(0, -1, 0).addScaledVector(fwd, -fwd.y).normalize(); // palm (+Z) faces down
      if (rk > 0) z.lerp(fwd.clone().negate(), rk).normalize();
      x.crossVectors(fwd, z).normalize();
      up.crossVectors(z, x).normalize();
      m4.makeBasis(x, up, z);
      q.setFromRotationMatrix(m4);
      // twitching: quick small flexes and a slow roll
      const tw = Math.sin(t * h.tw + h.ph) * Math.sin(t * h.tw * 0.37 + h.ph * 2);
      const te = this._te || (this._te = new THREE.Euler());
      const tq = this._tq || (this._tq = new THREE.Quaternion());
      te.set(tw * 0.18, 0, h.roll + Math.sin(t * 0.7 + h.ph) * 0.15);
      q.multiply(tq.setFromEuler(te));
      const sc = h.scale;
      s.set(sc * h.thin, sc, sc);
      m4.compose(p, q, s);
      h.mesh.setMatrixAt(h.slot, m4);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }
}
