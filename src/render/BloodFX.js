// 3D blood with gravity (render module). Stains are scans (Blood.js / BloodSim.js); droplets are
// particles, runs are real geometry that creeps down the surface it lands on.
//
//   bloodFX.spray(pos, dir, amount 0..1 | {amount=1, speed})   droplets thrown along dir fall, splash on
//       whatever they hit (spatter + a run on walls / glass / faces) and pool on the ground
//   bloodFX.drip(surface, amount 0..1 | {duration=6, rate, object, length})
//       surface = Vector3 (drips fall from that point, e.g. under the roof, and pool below)
//       or {point, normal, object}: a run creeps down that surface (parented to `object`, so
//       it follows a lunging ghost's face), dripping off its end
//   bloodFX.clear()
// Encounters: expose it as g.blood (installRendering returns it as `bloodFX`).
import * as THREE from 'three';
import { particles } from './Particles.js';
import { goreReduced, bloodDecalMaterial, bloodRunMesh } from './Blood.js';

const _ray = new THREE.Raycaster();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const DOWN = new THREE.Vector3(0, -1, 0);
const MAX_POOLS = 24;

/** A scanned stain on a quad. kind 'pool' | 'spatter'. */
function decalMesh(kind, variant, w, h) {
  const tile = kind === 'pool' ? 'pool' : 'spatter' + (variant % 3);
  const mat = bloodDecalMaterial({ tile, amount: kind === 'pool' ? 1.1 : 1.3, spread: kind === 'pool' ? 0.05 : 1 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.castShadow = false;
  m.receiveShadow = true;
  m.renderOrder = 3;
  return m;
}

class BloodFX {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'bloodFX';
    this.scene = null;
    this.items = [];
    this.pools = [];
    this.runs = [];
  }

  attach(scene) {
    this.scene = scene;
    scene.add(this.group);
  }

  _hit(origin, dir, far) {
    if (!this.scene) return null;
    _ray.set(origin, dir);
    _ray.far = far;
    const hits = _ray.intersectObjects(this.scene.children, true);
    for (const h of hits) {
      const o = h.object;
      if (!o.isMesh || !o.visible || o.material?.transparent || o.material?.blending === THREE.AdditiveBlending) continue;
      let p = o, skip = false;
      while (p) {
        if (p === this.group || p === particles.group || p.name === 'sky' || p.name === 'lightPool') skip = true;
        p = p.parent;
      }
      if (skip) continue;
      const n = h.face ? _n.copy(h.face.normal).transformDirection(o.matrixWorld) : _n.set(0, 1, 0);
      return { point: h.point.clone(), normal: n.clone(), object: o };
    }
    return null;
  }

  _place(mesh, point, normal, parent) {
    mesh.position.copy(point).addScaledVector(normal, 0.004);
    // basis: +z out of the surface, +y up along it (runs hang toward -y, i.e. downhill)
    const zA = normal.clone().normalize();
    const yA = new THREE.Vector3(0, 1, 0).projectOnPlane(zA);
    if (yA.lengthSq() < 1e-4) yA.set(Math.cos(mesh.id), 0, Math.sin(mesh.id)).projectOnPlane(zA);
    yA.normalize();
    const xA = new THREE.Vector3().crossVectors(yA, zA);
    mesh.quaternion.setFromRotationMatrix(_m.makeBasis(xA, yA, zA));
    if (parent) {
      parent.updateMatrixWorld(true);
      parent.worldToLocal(mesh.position);
      const pq = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      mesh.quaternion.premultiply(pq);
      parent.add(mesh);
    } else this.group.add(mesh);
  }

  _pool(point, normal, size, delay = 0, grow = 1.6) {
    const m = decalMesh('pool', 0, size * 1.6, size * 1.6);
    m.visible = false;
    this._place(m, point, normal, null);
    this.items.push({ kind: 'pool', mesh: m, t: -delay, grow });
    this.pools.push(m);
    while (this.pools.length > MAX_POOLS) this._remove(this.pools.shift());
  }

  /** A run: follows the surface under it downhill (short probes), then creeps along that path. */
  _run(point, normal, opts = {}) {
    const len = (opts.length ?? 0.35) * (goreReduced() ? 0.6 : 1);
    const N = 26, step = len / N, path = [], nors = [];
    const p = point.clone(), n = normal.clone().normalize(), t = new THREE.Vector3(), seed = Math.random() * 20;
    const target = opts.object && !opts.object.isSkinnedMesh ? opts.object : null;
    for (let i = 0; i <= N; i++) {
      if (target && i % 3 === 0) {
        _ray.set(_v.copy(p).addScaledVector(n, 0.03), _n.copy(n).negate());
        _ray.far = 0.08;
        const h = _ray.intersectObject(target, true)[0];
        if (h?.face) {
          p.copy(h.point);
          n.lerp(_n.copy(h.face.normal).transformDirection(h.object.matrixWorld), 0.5).normalize();
        }
      }
      path.push(p.clone());
      nors.push(n.clone());
      t.copy(DOWN).projectOnPlane(n).normalize();
      p.addScaledVector(t, step).addScaledVector(_v.crossVectors(t, n), step * 0.22 * Math.sin(i * 0.8 + seed));
    }
    const parent = opts.object || this.group;
    parent.updateMatrixWorld(true);
    const inv = _m.copy(parent.matrixWorld).invert();
    const sc = 1 / (parent.matrixWorld.getMaxScaleOnAxis() || 1);
    const m = bloodRunMesh(path.map((q) => q.applyMatrix4(inv)), nors.map((q) => q.transformDirection(inv)), (opts.width ?? 0.0045) * sc * (0.8 + Math.random() * 0.5), seed);
    m.userData.grow(0);
    parent.add(m);
    this.runs.push(m);
    while (this.runs.length > 28) this._remove(this.runs.shift());
    this.items.push({ kind: 'run', mesh: m, shown: 0, speed: opts.speed ?? 0.09, len, life: Math.random() });
    return m;
  }

  /** Droplets thrown along dir: they fall, splash on what they hit and pool on the ground. */
  spray(pos, dir = new THREE.Vector3(0, 0.3, -1), opts = {}) {
    if (typeof opts === 'number') opts = { amount: opts };
    if (!pos) return;
    const amount = (opts.amount ?? 1) * (goreReduced() ? 0.5 : 1);
    const d = _v.copy(dir).normalize().clone();
    const ground = this._hit(pos, DOWN, 8);
    const groundY = ground ? ground.point.y : pos.y - 1.2;
    particles.emit('blood', { position: pos.clone(), direction: d, burst: true, autoDispose: true, groundY, count: Math.round(70 * amount) });
    // splash on a surface in front (glass, wall, face): spatter + a run down it
    const wall = this._hit(pos, d, 1.8);
    if (wall) {
      const sp = decalMesh('spatter', (Math.random() * 3) | 0, 0.4 * amount + 0.25, 0.4 * amount + 0.25);
      this._place(sp, wall.point, wall.normal, null);
      this.pools.push(sp);
      if (Math.abs(wall.normal.y) < 0.8) this._run(wall.point, wall.normal, { length: 0.3 + 0.3 * amount });
    }
    // where the spray comes down: pools that spread
    const fall = Math.sqrt(Math.max(0.05, 2 * Math.max(0.1, pos.y - groundY) / 9.8));
    for (let i = 0; i < Math.max(1, Math.round(2 * amount)); i++) {
      const reach = (0.4 + Math.random() * 0.9) * (opts.speed ?? 1);
      _n.set(d.x, 0, d.z);
      if (_n.lengthSq() < 1e-4) _n.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      _n.normalize();
      const from = pos.clone().addScaledVector(_n, reach);
      from.y = pos.y + 0.2;
      const g = this._hit(from, DOWN, 8);
      if (g) this._pool(g.point, g.normal, (0.25 + Math.random() * 0.35) * amount, fall + i * 0.15);
    }
  }

  /**
   * Blood dripping: from a point (falls and pools below) or running down a surface
   * ({point, normal, object}). Returns { stop() }.
   */
  drip(surface, opts = {}) {
    // g.blood.drip(pos, amount): amount 0..1 scales the rate, the duration and the run length
    if (typeof opts === 'number') {
      const a = Math.max(0.05, Math.min(1, opts));
      opts = { rate: 0.2 + 0.4 * a, duration: 3 + 7 * a, length: 0.2 + 0.3 * a };
    }
    if (!surface) return { stop() {} };
    const isPoint = surface?.isVector3;
    const point = isPoint ? surface : surface.point;
    let normal = isPoint ? null : surface.normal;
    const object = isPoint ? opts.object : surface.object ?? opts.object;
    let from = point.clone();
    if (normal && Math.abs(normal.y) < 0.9) {
      // a run creeps down the surface; drops fall off its end
      const len = opts.length ?? 0.35;
      this._run(point, normal, { object, length: len, speed: opts.speed });
      from = point.clone().addScaledVector(DOWN, len * 0.9).addScaledVector(normal, 0.01);
    }
    const ground = this._hit(from, DOWN, 6);
    const h = particles.emit('blood', { position: from, radius: 0.015, groundY: ground ? ground.point.y : from.y - 1, intensity: opts.rate ?? 0.35 });
    if (ground) this._pool(ground.point, ground.normal, 0.18 + Math.random() * 0.12, 0.6, (opts.duration ?? 6) * 0.8);
    const item = { kind: 'drip', handle: h, t: 0, dur: opts.duration ?? 6 };
    this.items.push(item);
    return { stop: () => (item.t = item.dur) };
  }

  _remove(mesh) {
    mesh.parent?.remove(mesh);
    mesh.geometry.dispose();
    if (mesh.material.userData.blood) mesh.material.dispose(); // (the liquid of the runs is shared)
  }

  clear() {
    for (const it of this.items) {
      if (it.mesh) this._remove(it.mesh);
      it.handle?.dispose();
    }
    this.items.length = 0;
    for (const m of [...this.pools, ...this.runs]) this._remove(m);
    this.pools.length = this.runs.length = 0;
    for (const c of [...this.group.children]) this._remove(c);
  }

  update(dt) {
    // everything left on surfaces dries slowly (about two minutes) to a matte brown
    this._dryT = (this._dryT || 0) + dt;
    if (this._dryT > 0.5) {
      const step = this._dryT;
      this._dryT = 0;
      for (const m of this.pools) {
        const u = m.material.userData.blood;
        if (u.y < 1) u.y = Math.min(1, u.y + step / 150);
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.kind === 'pool') {
        it.t += dt;
        if (it.t < 0) continue;
        it.mesh.visible = true;
        const k = Math.min(1, it.t / it.grow);
        it.mesh.material.userData.blood.z = 0.05 + 0.95 * (1 - Math.pow(1 - k, 2.2));
        if (k >= 1) this.items.splice(i, 1);
      } else if (it.kind === 'run') {
        // stick-slip creep down the surface, slowing as it thins
        it.life += dt;
        const surge = 0.4 + 0.6 * Math.max(0, Math.sin(it.life * 1.9));
        it.shown = Math.min(1, it.shown + (it.speed / it.len) * surge * dt * (1 - it.shown * 0.5));
        it.mesh.userData.grow(it.shown);
        if (it.shown >= 1) this.items.splice(i, 1);
      } else if (it.kind === 'drip') {
        it.t += dt;
        if (it.t >= it.dur) {
          it.handle.setActive(false);
          const h = it.handle;
          setTimeout(() => h.dispose(), 2500);
          this.items.splice(i, 1);
        }
      }
    }
  }
}

export const bloodFX = new BloodFX();
