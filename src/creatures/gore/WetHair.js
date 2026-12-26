// Long wet hair of a head that hangs (windshieldHead): some hundred separate clumps, each a tapering strip of the
// characters' own strand atlas that turns to the eye, stepped as a verlet chain in the car's space. They hang by
// gravity, lie on the head, the dash and the steering wheel, and leave gaps. The person's own long hair is folded away.
//   const hair = new WetHair(h, taxi, { head, face, crown });  hair.update(dt, eye)   hair.dispose()
import * as THREE from 'three';
import { paintedMaterial } from '../../render/index.js';
import { makeRng, clamp } from '../../core/math.js';
import { bodyOf } from '../taxiGeo.js';
import { surfaceBelow, glassBitMaterial, nuggetGeometry } from '../Shatter.js';

const N = 15, STEP = 1 / 60;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const FOLD = ['hair_2', 'hair_3', 'hairL_2', 'hairR_2'];

export class WetHair {
  /** head: middle of the skull, face / crown: directions; all in the Head bone's frame. */
  constructor(h, taxi, { head, face, crown }) {
    this.h = h;
    this.body = bodyOf(taxi);
    this.taxi = taxi;
    h.noSoft = true;
    this.head = head.clone().addScaledVector(crown, 0.035).addScaledVector(face, -0.012);
    this.face = face;
    this.crown = crown;
    this.side = new THREE.Vector3().crossVectors(crown, face).normalize();
    const r = makeRng(77), L = (this.locks = []);
    const put = (az, el, len, w, col) => {
      // on an egg a little larger than the skull (the folded hair is the cap it grows out of)
      const d = new THREE.Vector3().addScaledVector(face, Math.cos(az) * Math.cos(el) * 0.098).addScaledVector(this.side, Math.sin(az) * Math.cos(el) * 0.079).addScaledVector(crown, Math.sin(el) * 0.105);
      const out = new THREE.Vector3().addScaledVector(face, Math.cos(az) * Math.cos(el)).addScaledVector(this.side, Math.sin(az) * Math.cos(el)).addScaledVector(crown, Math.sin(el) * 0.6).normalize();
      L.push({ root: d.add(this.head), out, seg: len / (N - 1), w, col, tilt: r.range(-0.5, 0.5), ph: r.range(0, 6.28), wav: r.range(0.4, 1), P: [], O: [] });
    };
    for (let i = 0; i < 96; i++) {
      const s = i % 2 ? 1 : -1, az = s * r.range(1.15, 3.1);
      put(az, r.range(-0.15, 0.85), r.range(0.26, 0.47), r.range(0.0055, 0.012), r.int(0, 3));
    }
    for (let i = 0; i < 14; i++) put((i % 2 ? 1 : -1) * r.range(0.75, 1.25), r.range(0.55, 0.95), r.range(0.24, 0.4), r.range(0.0025, 0.005), r.int(2, 6)); // thin ones from the hairline, past the face
    // the wheel, as a ring the hair lies over
    const w = this.body.getObjectByName('steering_pivot');
    if (w) {
      w.updateWorldMatrix(true, false);
      this.ring = { c: this.body.worldToLocal(w.getWorldPosition(new THREE.Vector3())), n: new THREE.Vector3(0, 0, 1).applyQuaternion(w.getWorldQuaternion(_q)).applyQuaternion(this.body.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(), r: 0.185, t: 0.017 };
      const bb = new THREE.Box3(), rim = this.body.getObjectByName('steering_wheel');
      if (rim) this.ring.r = clamp((bb.setFromObject(rim).max.x - bb.min.x) / 2 - 0.014, 0.15, 0.23);
    }
    this.acc = 0;
    this._mesh();
    this.live = false;
  }

  _mesh() {
    const n = this.locks.length, V = n * N * 3, g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(V * 3);
    this.nor = new Float32Array(V * 3);
    const uv = new Float32Array(V * 2), idx = [];
    this.locks.forEach((l, k) => {
      for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) {
        const v = (k * N + i) * 3 + j;
        uv[v * 2] = l.col + j / 2;
        uv[v * 2 + 1] = i / (N - 1);
        if (i < N - 1 && j < 2) idx.push(v, v + 3, v + 1, v + 1, v + 3, v + 4);
      }
    });
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    const map = this.h.U?.uHairMap || { value: null };
    this.mat = paintedMaterial({
      color: 0x070505, roughness: 0.34, metalness: 0, brush: 0, wet: 0, puddles: 0, envReflect: 0.1, rim: 0, sss: 0, side: THREE.DoubleSide, alphaTest: 0.42, name: 'wetHair', _key: 'wetHair',
      _patch: (sh) => {
        sh.uniforms.tHair = map;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLock;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLock = uv;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vLock; uniform sampler2D tHair; float hairR = 0.5;')
          .replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
  {
    float cc = floor(vLock.x * 0.99999 / 1.0), ac = fract(vLock.x * 0.99999);
    vec4 ht = texture2D(tHair, vec2((cc + clamp(ac, 0.04, 0.96)) * 0.125, 1.0 - vLock.y * 0.93 - 0.01));
    hairR = ht.r;
    float core = 1.0 - smoothstep(0.30, 0.42, abs(ac - 0.5) + 0.36 * vLock.y * vLock.y); // water holds the middle of a clump together
    diffuseColor.a = max(ht.a * 1.2, core);
    diffuseColor.rgb *= 0.35 + 1.1 * ht.r;
  }`)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (dot(normal, vViewPosition) < 0.0) normal = -normal;\nnormal = normalize(normal + vec3((hairR - 0.55) * 0.9, 0.0, 0.0));');
      },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'wetHair';
    this.body.add(this.mesh);
    // glass caught in it
    const r = makeRng(5);
    this.bits = Array.from({ length: 34 }, () => ({ k: r.int(0, this.locks.length - 1), i: r.int(1, 7), s: r.range(0.003, 0.0065), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(0, 6), r.range(0, 6), r.range(0, 6))), o: r.range(-0.4, 0.4) }));
    this.glass = new THREE.InstancedMesh(nuggetGeometry(), glassBitMaterial(), this.bits.length);
    this.glass.frustumCulled = false;
    this.body.add(this.glass);
  }

  _frame() {
    const b = this.h.bones.Head;
    this.M = (this.M || new THREE.Matrix4()).copy(this.body.matrixWorld).invert().multiply(b.matrixWorld);
    this.C = (this.C || new THREE.Vector3()).copy(this.head).applyMatrix4(this.M);
    const ax = (this.ax ||= [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    [this.side, this.crown, this.face].forEach((d, i) => ax[i].copy(d).transformDirection(this.M));
  }
  _push(p) {
    // the head
    _a.subVectors(p, this.C);
    const A = this.ax, x = _a.dot(A[0]) / 0.083, y = _a.dot(A[1]) / 0.112, z = _a.dot(A[2]) / 0.1, d = Math.sqrt(x * x + y * y + z * z);
    if (d < 1 && d > 1e-3) p.addScaledVector(_a, 1 / d - 1);
    // the rim of the wheel
    const R = this.ring;
    if (R) {
      _a.subVectors(p, R.c);
      const h = _a.dot(R.n);
      if (Math.abs(h) < 0.03) {
        _b.copy(_a).addScaledVector(R.n, -h).normalize().multiplyScalar(R.r).add(R.c);
        _c.subVectors(p, _b);
        const l = _c.length();
        if (l < R.t && l > 1e-4) p.addScaledVector(_c, R.t / l - 1);
      }
    }
    const f = surfaceBelow(this.taxi, p.x, p.z, p.y) + 0.004;
    if (p.y < f) p.y = f, (this.touch = true);
  }
  _step() {
    for (const l of this.locks) {
      const P = l.P, O = l.O;
      P[0].copy(l.root).applyMatrix4(this.M);
      // it leaves the scalp along the skin, then gives in to its weight
      _b.copy(l.out).transformDirection(this.M);
      P[1].copy(P[0]).addScaledVector(_b, l.seg * 0.55);
      P[1].y -= l.seg * 0.6;
      for (let i = 2; i < N; i++) {
        const p = P[i], o = O[i];
        _a.subVectors(p, o).multiplyScalar(0.965);
        o.copy(p);
        p.add(_a);
        p.y -= 9.8 * STEP * STEP;
      }
      for (let it = 0; it < 4; it++) {
        for (let i = 2; i < N; i++) {
          _a.subVectors(P[i], P[i - 1]);
          const d = _a.length() || 1e-5, e = (d - l.seg) / d;
          if (i === 2) P[i].addScaledVector(_a, -e);
          else P[i].addScaledVector(_a, -e * 0.62), P[i - 1].addScaledVector(_a, e * 0.38);
        }
        if (it & 1) for (let i = 2; i < N; i++) {
          this.touch = false;
          this._push(P[i]);
          if (this.touch) O[i].lerp(P[i], 0.35); // it sticks where it lies
        }
      }
    }
  }
  update(dt, eye) {
    this._frame();
    if (!this.live) {
      this.live = true;
      // thrown forward with the blow
      for (const l of this.locks) {
        const p0 = l.root.clone().applyMatrix4(this.M), d = l.out.clone().transformDirection(this.M);
        for (let i = 0; i < N; i++) {
          const p = p0.clone().addScaledVector(d, l.seg * i * 0.75);
          p.z += l.seg * i * 0.35;
          l.P.push(p);
          l.O.push(p.clone().add(new THREE.Vector3(0.006 * Math.sin(l.ph), -0.012, -0.02)));
        }
      }
    }
    // the rest of her hair: folded into the cap
    for (const n of FOLD) this.h.rig?.byName?.[n]?.scale.setScalar(0.04);
    this.acc = Math.min(this.acc + dt, STEP * 4);
    while (this.acc >= STEP) (this.acc -= STEP), this._step();
    const { pos, nor } = this, t = _a, side = _b, n = _c;
    this.locks.forEach((l, k) => {
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1), p = l.P[i];
        t.subVectors(l.P[Math.min(N - 1, i + 1)], l.P[Math.max(0, i - 1)]).normalize();
        n.subVectors(eye, p).normalize();
        side.crossVectors(t, n);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize();
        n.crossVectors(side, t).addScaledVector(side, l.tilt * 0.6).normalize();
        const w = l.w * (0.5 + 0.5 * Math.min(1, s * 5)) * (1 - 0.72 * s * s), off = Math.sin(s * 11 * l.wav + l.ph) * (0.002 + 0.0075 * s);
        for (let j = 0; j < 3; j++) {
          const v = ((k * N + i) * 3 + j) * 3, e = j - 1, q = e * w * 0.5 + off, z = j === 1 ? w * 0.22 : 0;
          pos[v] = p.x + side.x * q + n.x * z; pos[v + 1] = p.y + side.y * q + n.y * z; pos[v + 2] = p.z + side.z * q + n.z * z;
          nor[v] = n.x + side.x * e * 0.8; nor[v + 1] = n.y + side.y * e * 0.8; nor[v + 2] = n.z + side.z * e * 0.8;
        }
      }
    });
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
    this.bits.forEach((b, j) => {
      const l = this.locks[b.k], p = l.P[b.i];
      n.subVectors(eye, p).normalize();
      _m.compose(_a.copy(p).addScaledVector(n, 0.004).add(side.set(b.o * l.w, 0, 0)), b.q, _s.setScalar(b.s));
      this.glass.setMatrixAt(j, _m);
    });
    this.glass.instanceMatrix.needsUpdate = true;
  }
  set visible(v) {
    this.mesh.visible = this.glass.visible = v;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.glass.removeFromParent();
    this.glass.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
