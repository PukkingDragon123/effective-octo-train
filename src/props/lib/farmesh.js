// Cheap far level for prop clutter: vertex clustering. All vertices of one material bucket that
// share a small cell, face the same way and sit on the same patch of the texture become one;
// triangles that collapse are dropped. With ~1 cm cells the result differs by about a pixel from
// 10 m on, at a tenth to a third of the triangles for scanned tools, statues and lathed bottles.
import * as THREE from 'three';

/** Simplified copy of an indexed geometry (position, normal, uv, color); null when it saves too little. */
export function clusterGeometry(geo, cell = 0.01) {
  const ix = geo.index;
  if (!ix || ix.count < 1200) return null;
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv.array;
  const n = geo.attributes.position.count, inv = 1 / cell;
  const q = new Int32Array(n * 4);
  let cap = 1;
  while (cap < n * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1), rep = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * 4, x = Math.floor(P[i * 3] * inv), y = Math.floor(P[i * 3 + 1] * inv), z = Math.floor(P[i * 3 + 2] * inv);
    // facing: dominant axis and its sign
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const f = ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const w = f + 8 * ((Math.floor(U[i * 2] * 4) & 0xfff) + 4096 * (Math.floor(U[i * 2 + 1] * 4) & 0xfff));
    q[a] = x; q[a + 1] = y; q[a + 2] = z; q[a + 3] = w;
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(w, 2654435761)) >>> 0;
    h = (h ^ (h >>> 15)) & (cap - 1);
    for (;;) {
      const r = table[h];
      if (r < 0) { table[h] = i; rep[i] = i; break; }
      const b = r * 4;
      if (q[b] === x && q[b + 1] === y && q[b + 2] === z && q[b + 3] === w) { rep[i] = r; break; }
      h = (h + 1) & (cap - 1);
    }
  }
  // keep triangles whose corners are still in three different cells
  const src = ix.array, out = new Uint32Array(src.length);
  const same = (a, b) => a === b || (q[a * 4] === q[b * 4] && q[a * 4 + 1] === q[b * 4 + 1] && q[a * 4 + 2] === q[b * 4 + 2]);
  let m = 0;
  for (let t = 0; t < src.length; t += 3) {
    const a = rep[src[t]], b = rep[src[t + 1]], c = rep[src[t + 2]];
    if (same(a, b) || same(b, c) || same(a, c)) continue;
    out[m++] = a; out[m++] = b; out[m++] = c;
  }
  if (m > src.length * 0.8 || !m) return null;
  const map = new Int32Array(n).fill(-1);
  let nv = 0;
  for (let i = 0; i < m; i++) if (map[out[i]] < 0) map[out[i]] = nv++;
  const g = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(geo.attributes)) {
    const s = at.itemSize, d = new at.array.constructor(nv * s);
    for (let i = 0; i < n; i++) if (map[i] >= 0) for (let k = 0; k < s; k++) d[map[i] * s + k] = at.array[i * s + k];
    g.setAttribute(name, new THREE.BufferAttribute(d, s, at.normalized));
  }
  const idx = nv > 65535 ? new Uint32Array(m) : new Uint16Array(m);
  for (let i = 0; i < m; i++) idx[i] = map[out[i]];
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * LOD that swaps `near` (a Group of merged meshes sharing the prop's space) for `far` once the camera
 * is `dist` metres outside its bounds. far may be null (then near is always shown).
 */
export function shellLOD(near, far, name, margin) {
  const box = new THREE.Box3();
  for (const m of near.children) if (m.geometry?.boundingBox) box.union(m.geometry.boundingBox);
  const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
  const lod = new THREE.LOD();
  lod.name = name;
  lod.position.copy(c);
  lod.updateMatrix();
  for (const n of [near, far]) if (n) {
    n.position.copy(c).negate();
    n.updateMatrix();
  }
  lod.addLevel(near, 0);
  if (far) lod.addLevel(far, r + margin, 0.06);
  return lod;
}

/** A Group with the clustered version of every mesh in `near` (meshes that save nothing are shared). Null if none saves. */
export function clusterGroup(near, cell) {
  const far = new THREE.Group();
  let any = false;
  for (const m of near.children) {
    if (!m.isMesh || m.isInstancedMesh || m.userData.noMerge) return null;
    const g = clusterGeometry(m.geometry, cell);
    if (g) any = true;
    const f = new THREE.Mesh(g || m.geometry, m.material);
    f.name = m.name;
    f.castShadow = m.castShadow;
    f.receiveShadow = m.receiveShadow;
    f.matrixAutoUpdate = false;
    far.add(f);
  }
  return any ? far : null;
}
