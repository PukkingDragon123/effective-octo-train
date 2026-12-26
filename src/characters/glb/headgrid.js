// The bind-pose head ray-cast once per template into a spherical surface grid r(theta, phi) around a head
// centre: worn accessories (glasses, caps, helmets) are fitted to it.
import * as THREE from 'three';

const NT = 48, NP = 36; // azimuth / elevation samples
const P_MIN = -70 * Math.PI / 180, P_MAX = Math.PI / 2;

/** Head surface grid (cached on the template). */
export function headGrid(t) {
  if (t._headGrid) return t._headGrid;
  const g = t.geos.body_lo ? t.geos.body_hi : t.geos.body_hi;
  const pos = g.attributes.position, idx = g.index.array;
  const hb = t.Gp[t.index.Head];
  const C = new THREE.Vector3(0, t.eyeMid.y + 0.004, hb.z + 0.012);
  const tris = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
    if (Math.max(a.y, b.y, c.y) < hb.y - 0.08) continue;
    if (a.distanceTo(C) > 0.2 && b.distanceTo(C) > 0.2) continue;
    tris.push(a.clone(), b.clone(), c.clone());
  }
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const r = new Float32Array(NT * NP);
  for (let i = 0; i < NT; i++) {
    const th = -Math.PI + (2 * Math.PI * i) / NT;
    for (let j = 0; j < NP; j++) {
      const ph = P_MIN + ((P_MAX - P_MIN) * j) / (NP - 1);
      ray.origin.copy(C);
      ray.direction.set(Math.cos(ph) * Math.sin(th), Math.sin(ph), Math.cos(ph) * Math.cos(th));
      let best = 0;
      for (let k = 0; k < tris.length; k += 3) if (ray.intersectTriangle(tris[k], tris[k + 1], tris[k + 2], false, hit)) best = Math.max(best, hit.distanceTo(C));
      r[i * NP + j] = best;
    }
  }
  // fill misses from neighbours
  for (let pass = 0; pass < 6; pass++) for (let i = 0; i < NT; i++) for (let j = 0; j < NP; j++) {
    if (r[i * NP + j] > 0) continue;
    let s = 0, n = 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = (i + di + NT) % NT, jj = j + dj;
      if (jj < 0 || jj >= NP) continue;
      const v = r[ii * NP + jj];
      if (v > 0) { s += v; n++; }
    }
    if (n) r[i * NP + j] = s / n;
  }
  t._headGrid = { C, r };
  return t._headGrid;
}
