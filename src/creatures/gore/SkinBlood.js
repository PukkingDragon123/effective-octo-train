// Wounds and blood on a character's head: scans projected on the real skin, runs that follow it as strings of
// liquid, a gash with torn lips, glass left in it. Everything is built in the character's bind pose from the
// skin triangles of the head and hangs on the Head bone, so it costs nothing per frame.
//   const b = new SkinBlood(humanoid)          coordinates: bind space (Y up, face +Z); b.eye = between the eyes
//   b.stamp(point, outward, size, tile, { amount, rot })      b.run(point, length, { width, gravity }) -> end
//   b.gash([points], width)    b.shards(point, n)    b.grow(0..1) runs creep down    b.dispose()
import { glassBitMaterial } from '../Shatter.js';
import * as THREE from 'three';
import { bloodDecalMaterial, bloodLiquidMaterial, bloodRunMesh, paintedMaterial } from '../../render/index.js';
import { makeRng } from '../../core/math.js';

export class SkinBlood {
  constructor(h) {
    this.h = h;
    this.group = new THREE.Group();
    this.group.name = 'skinBlood';
    this.runs = [];
    const body = h.body, sk = body.skeleton, g = body.geometry, A = g.attributes, idx = g.index;
    const hi = sk.bones.indexOf(h.bones.Head);
    this.eye = h.t.eyeMid.clone();
    this.group.matrixAutoUpdate = false;
    this.group.matrix.copy(sk.boneInverses[hi]);
    h.bones.Head.add(this.group);
    // the head's own skin
    const ok = (i) => {
      if (A.apart && A.apart.getX(i) > 0.5) return false;
      let w = 0;
      for (let k = 0; k < 4; k++) if (A.skinIndex.getComponent(i, k) === hi) w += A.skinWeight.getComponent(i, k);
      return w > 0.55;
    };
    const P = [], N = [], n = idx ? idx.count : A.position.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const q = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k));
      if (!q.every(ok)) continue;
      for (const i of q) P.push(A.position.getX(i), A.position.getY(i), A.position.getZ(i)), N.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i));
    }
    this.P = P;
    this.N = N;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    this.skin = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.ray = new THREE.Raycaster();
    this.rng = makeRng(77);
  }
  /** Nearest skin under `p` seen from outside along `dir` (outward). -> { point, normal } | null */
  on(p, dir) {
    const d = dir.clone().normalize();
    this.ray.set(p.clone().addScaledVector(d, 0.12), d.clone().negate());
    this.ray.far = 0.3;
    const h = this.ray.intersectObject(this.skin, false)[0];
    if (!h) return null;
    const n = h.normal ? h.normal.clone() : h.face.normal.clone();
    if (n.dot(d) < 0) n.negate();
    return { point: h.point.clone(), normal: n };
  }
  stamp(p, dir, size, tile = 'pool', o = {}) {
    const d = dir.clone().normalize(), up = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const x = new THREE.Vector3().crossVectors(up, d).normalize().applyAxisAngle(d, o.rot ?? 0), y = new THREE.Vector3().crossVectors(d, x);
    const pos = [], nor = [], uv = [], a = new THREE.Vector3(), n = new THREE.Vector3();
    const cl = (v) => Math.min(1, Math.max(0, v));
    for (let t = 0; t < this.P.length; t += 9) {
      const q = [];
      let facing = 0;
      for (let k = 0; k < 3; k++) {
        a.fromArray(this.P, t + k * 3).sub(p);
        n.fromArray(this.N, t + k * 3);
        facing += n.dot(d);
        q.push([a.dot(x) / size + 0.5, a.dot(y) / size + 0.5, a.dot(d)]);
      }
      if (facing < 0.25 || q.some((v) => Math.abs(v[2]) > size * 0.7)) continue;
      if ([0, 1].some((c) => q.every((v) => v[c] < 0) || q.every((v) => v[c] > 1))) continue;
      for (let k = 0; k < 3; k++) {
        a.fromArray(this.P, t + k * 3).addScaledVector(n.fromArray(this.N, t + k * 3), 0.0007);
        pos.push(a.x, a.y, a.z);
        nor.push(n.x, n.y, n.z);
        uv.push(cl(q[k][0]), cl(q[k][1]));
      }
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(g, bloodDecalMaterial({ tile, amount: o.amount ?? 1.2, dried: o.dried ?? 0 }));
    m.material.polygonOffsetUnits = -12000; // about 5 mm at arm's length: stays on the skin when the face moves
    m.frustumCulled = false;
    m.renderOrder = 3;
    this.group.add(m);
    return m;
  }
  /** Liquid that runs over the skin from `p`, down `gravity`. Returns where it leaves the face. */
  run(p, length = 0.12, o = {}) {
    const g = (o.gravity || new THREE.Vector3(0, -1, 0)).clone().normalize();
    let at = this.on(p, o.dir || new THREE.Vector3(0, 0.1, 1));
    if (!at) return null;
    const path = [at.point], norms = [at.normal], step = 0.005, bend = this.rng.range(-0.25, 0.25);
    for (let s = 0; s < length; s += step) {
      const n = at.normal, dn = g.clone().addScaledVector(n, -g.dot(n));
      if (dn.length() < 0.15) break; // hanging from an edge: it drips
      dn.normalize().addScaledVector(new THREE.Vector3().crossVectors(n, dn), bend * Math.sin(s * 70 + bend * 40)).normalize();
      const nx = this.on(at.point.clone().addScaledVector(dn, step), n);
      if (!nx || nx.point.distanceTo(at.point) > 0.018) break;
      nx.normal.lerp(n, 0.5).normalize();
      at = nx;
      path.push(at.point);
      norms.push(at.normal);
    }
    if (path.length < 4) return null;
    const m = bloodRunMesh(path, norms, o.width ?? 0.0035, this.rng.range(0, 9));
    m.renderOrder = 4;
    this.group.add(m);
    this.runs.push({ m, at: o.at ?? 0, len: o.time ?? 0.6 });
    return at.point;
  }
  /** k 0..1: how far everything has run. */
  grow(k) {
    for (const r of this.runs) r.m.userData.grow(Math.min(1, Math.max(0.08, (k - r.at) / r.len)));
  }
  /** Split skin: two swollen torn lips over a wet dark bed, following the skull. */
  gash(points, width = 0.012, dir = new THREE.Vector3(0, 0.45, 1)) {
    const curve = new THREE.CatmullRomCurve3(points), n = 26, rows = [];
    for (let i = 0; i <= n; i++) {
      const hit = this.on(curve.getPoint(i / n), dir);
      if (hit) rows.push(hit);
    }
    if (rows.length < 6) return;
    // across the split: skin level, the swollen lip, its torn inner edge, then the bed
    const prof = [[-1.7, 0.02], [-1.25, 0.5], [-0.9, 0.85], [-0.62, 0.62], [-0.5, 0.05]];
    const flesh = paintedMaterial({ color: 0x5c1713, roughness: 0.22, gloss: 1, brush: 0.05, wet: 0.2, puddles: 0, envReflect: 0.8, side: THREE.DoubleSide, name: 'tornSkin' });
    flesh.polygonOffset = true; // over the stains, which are pulled towards the eye
    flesh.polygonOffsetFactor = -4;
    flesh.polygonOffsetUnits = -16000;
    const build = (cols, mat, h) => {
      const pos = [], ix = [], t = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = cols.length;
      rows.forEach((r, i) => {
        const k = i / (rows.length - 1), w = width * Math.pow(Math.sin(Math.PI * Math.min(0.985, Math.max(0.015, k))), 0.6) * (0.8 + 0.35 * Math.sin(k * 23) * Math.sin(k * 9 + 2));
        t.subVectors(rows[Math.min(rows.length - 1, i + 1)].point, rows[Math.max(0, i - 1)].point).normalize();
        s.crossVectors(t, r.normal).normalize();
        for (const [x, y] of cols) {
          const j = 1 + 0.22 * Math.sin(k * 61 + x * 5);
          v.copy(r.point).addScaledVector(s, x * w * 0.5 * j).addScaledVector(r.normal, y * h * Math.min(1, w / (width * 0.5)) * j + 0.0006);
          pos.push(v.x, v.y, v.z);
        }
        if (i) for (let q = 0; q < c - 1; q++) {
          const a = (i - 1) * c + q, b = i * c + q;
          ix.push(a, b, a + 1, a + 1, b, b + 1);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      g.setIndex(ix);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      this.group.add(m);
    };
    build(prof, flesh, 0.0034);
    build(prof.map(([x, y]) => [-x, y]).reverse(), flesh, 0.0034);
    const bed = bloodLiquidMaterial();
    bed.side = THREE.DoubleSide;
    build([[-0.55, 0.3], [-0.3, 0.16], [0, 0.24], [0.3, 0.14], [0.55, 0.3]], bed, 0.0034);
  }
  /** Splinters of windscreen left standing in the skin. */
  shards(p, n = 6, spread = 0.045, dir = new THREE.Vector3(0, 0.3, 1)) {
    const mat = glassBitMaterial();
    for (let i = 0; i < n; i++) {
      const r = this.rng, hit = this.on(p.clone().add(new THREE.Vector3(r.range(-1, 1) * spread, r.range(-1, 1) * spread * 0.7, 0)), dir);
      if (!hit) continue;
      const L = r.range(0.004, 0.010), w = L * r.range(0.35, 0.6), d = 0.0012;
      const g = new THREE.BufferGeometry();
      const q = [[-w, 0, d], [w * 0.8, 0, d], [w * 0.15, L, d * 0.4], [-w, 0, -d], [w * 0.8, 0, -d], [w * 0.15, L, -d * 0.4]];
      const tri = [0, 1, 2, 5, 4, 3, 0, 2, 5, 0, 5, 3, 1, 4, 5, 1, 5, 2];
      g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((k) => q[k]), 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.position.copy(hit.point).addScaledVector(hit.normal, -0.002);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hit.normal.clone().add(new THREE.Vector3(r.range(-0.6, 0.6), r.range(-0.6, 0.6), 0)).normalize());
      m.rotateY(r.range(0, 6.28));
      this.group.add(m);
    }
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => o.geometry?.dispose());
    this.skin.geometry.dispose();
  }
}
