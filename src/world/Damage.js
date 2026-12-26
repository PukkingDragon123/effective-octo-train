// Guardrail destruction. Every guardrail run registers its polyline; when the taxi or the bike hits
// a rail ('taxi:collision' with rail=true, 'bike:impact' with rail=true) the steel around the hit
// is bent outward in place (beam dented, posts leaning, more at the top than at the foot), and a
// hard hit tears the beam: the section's triangles are dropped from the merged geometry and a torn,
// crumpled W-beam piece (props createRailPiece) is flung as a loose rigid body. Damage persists for
// the night (geometry edits are never undone).
import * as THREE from 'three';
import { bus } from '../core/Events.js';
import * as P from '../props/index.js';
import { smoothstep } from '../core/math.js';

const H = 0.72; // beam centre height above the rail base (props createGuardrail)
const TEAR_V = 12.5; // m/s (~45 km/h) for the beam to tear
const MIN_V = 3; // m/s: below this a scrape leaves no mark
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();
const _v = new THREE.Vector3(), _s = new THREE.Sphere();

export class Damage {
  constructor(world) {
    this.world = world;
    this.rails = []; // {pts: Vector3[], side}
    this.tears = 0;
    this._off = [
      bus.on?.('taxi:collision', (e) => e?.rail && e.point && this.hit(e.point, e.speed ?? 0)),
      bus.on?.('bike:impact', (e) => e?.rail && e.point && this.hit(e.point, (e.kmh ?? 0) / 3.6)),
    ];
  }

  addRail(pts, side) {
    if (pts?.length >= 2) this.rails.push({ pts: pts.map((p) => p.clone()), side });
  }

  /** Nearest rail point to p: {rail, i, t, point, tangent} or null (beyond 2.5 m). */
  _nearest(p) {
    let best = null, bd = 2.5 * 2.5;
    for (const rail of this.rails) {
      const pts = rail.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const ex = b.x - a.x, ez = b.z - a.z;
        const L2 = ex * ex + ez * ez || 1e-6;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / L2));
        const x = a.x + ex * t, z = a.z + ez * t;
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) {
          bd = d;
          best = { rail, i, t, point: new THREE.Vector3(x, a.y + (b.y - a.y) * t, z), tangent: new THREE.Vector3(ex, 0, ez).normalize() };
        }
      }
    }
    return best;
  }

  /** A vehicle hit the rail near `point` at `speed` m/s. */
  hit(point, speed) {
    if (speed < MIN_V) return;
    const n = this._nearest(point);
    if (!n) return;
    const T = n.tangent;
    // outward: from the vehicle side through the rail
    const N = new THREE.Vector3(-T.z, 0, T.x);
    if (N.dot(_v.subVectors(n.point, point)) < 0) N.negate();
    const depth = Math.min(0.5, 0.04 + speed * 0.028);
    const L = 1.1 + Math.min(2.4, speed * 0.09);
    const tear = speed > TEAR_V;
    const group = this.world.placement?.group;
    if (!group) return;
    group.updateMatrixWorld(true);
    const meshes = [];
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.noMerge || o.userData.cloth) return;
      const g = o.geometry;
      if (!g?.attributes?.position) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      _s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if (_s.distanceToPoint(n.point) < L + 1) meshes.push(o);
    });
    for (const o of meshes) this._deform(o, n.point, T, N, depth, L, tear);
    if (tear) this._tearPiece(n.point, T, N, speed);
    bus.emit?.('world:railDamage', { point: n.point.clone(), speed, tear });
  }

  _deform(o, P0, T, N, depth, L, tear) {
    const g = o.geometry;
    const pa = g.attributes.position;
    _inv.copy(o.matrixWorld).invert();
    _m.copy(o.matrixWorld);
    const nl = N.clone().transformDirection(_inv).multiplyScalar(depth / Math.max(1e-6, N.clone().transformDirection(_inv).length()));
    const inTear = tear ? new Uint8Array(pa.count) : null;
    let changed = false;
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(_m);
      const dx = _v.x - P0.x, dz = _v.z - P0.z;
      const ds = dx * T.x + dz * T.z;
      if (Math.abs(ds) > L) continue;
      const dl = dx * N.x + dz * N.z;
      if (dl < -0.55 || dl > 0.5) continue;
      const h = _v.y - P0.y;
      if (h < -0.2 || h > 1.35) continue;
      if (inTear && Math.abs(ds) < 1.9 && h > H - 0.24 && h < H + 0.18 && Math.abs(dl) < 0.32) inTear[i] = 1;
      const f = (1 - (ds / L) ** 2) ** 2 * smoothstep(-0.05, 0.65, h);
      // bent outward, sagging a little, a ripple along the crumpled beam
      const rip = 1 + 0.25 * Math.sin(ds * 7.0);
      pa.setXYZ(i, pa.getX(i) + nl.x * f * rip, pa.getY(i) + nl.y * f - depth * 0.18 * f, pa.getZ(i) + nl.z * f * rip);
      changed = true;
    }
    if (!changed) return;
    if (inTear && g.index) {
      const ix = g.index;
      for (let t = 0; t < ix.count; t += 3) {
        const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2);
        if (inTear[a] && inTear[b] && inTear[c]) {
          ix.setX(t + 1, a);
          ix.setX(t + 2, a);
        }
      }
      ix.needsUpdate = true;
    }
    pa.needsUpdate = true;
    if (g.attributes.normal && !g.attributes.normal.array.length) g.deleteAttribute('normal'); // let go after the upload (render/slimGeometry.js): make new ones
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }

  _tearPiece(P0, T, N, speed) {
    const world = this.world;
    const res = P.createRailPiece?.(3.6, { seed: 7 + this.tears++, bend: 0.25 + Math.min(0.35, speed * 0.015) });
    if (!res || !world.placement || !world.loose) return;
    const o = res.object;
    o.position.set(P0.x, P0.y + H, P0.z);
    o.rotation.set(0, Math.atan2(-T.z, T.x), 0);
    o.traverse((m) => {
      if (m.isMesh) m.userData.noMerge = true;
    });
    world.placement.group.add(o);
    o.updateMatrixWorld(true);
    const b = world.loose.add(o, { cls: 'light' });
    if (!b) return;
    b.maxShift = 60;
    world.loose._push(b, N.x, N.z, Math.min(9, speed * 0.55), 0.7);
    b.vel.y += Math.min(3, speed * 0.12);
  }

  dispose() {
    for (const off of this._off) if (typeof off === 'function') off();
  }
}
