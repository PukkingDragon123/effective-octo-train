// Scanned hands (tools/characters/hands/): the photoreal hand by kevinruiz (CC BY 4.0) registered onto
// the MakeHuman hand topology, un-posed to the game's T-pose and stored as per-vertex offsets, so every
// character keeps their own hand size, the same finger bones, weights, poses and IK.
//   public/assets/characters/hands/hand.bin        offsets, atlas uvs, one subdivision level, weights
//   public/assets/characters/hands/hand_col.webp   2K colour (knuckles, veins, palm lines, nails)
//   public/assets/characters/hands/hand_nrm.webp   2K tangent normal (rg) + roughness (b)
//   public/assets/characters/hands/skin_detail.webp tileable skin micro-relief: normal (rg) + cavity (b)
// Independent of the MakeHuman pack, so the loading screen can use a hand before the cast is loaded.
import * as THREE from 'three';
import { unpack } from '../../core/packed.js';

export const HANDS = { ready: false, meta: null, d: null, tex: null };
/** linear colour of the back of the scanned hand: the colour map is used as a ratio to it */
export const HAND_REF = [0.2384, 0.1046, 0.0666];
/** amask flag of a hand vertex (its uv addresses the hand atlas) */
export const HAND_FLAG = 128;

const URLB = 'assets/characters/hands/';
const TYPES = { f32: Float32Array, i16: Int16Array, u16: Uint16Array, u8: Uint8Array };
let _loading = null;

function loadTex(file, srgb, repeat) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(new URL(URLB + file, document.baseURI).href, (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8;
      t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      resolve(t);
    }, undefined, () => { console.warn('[characters] hand texture failed', file); resolve(null); });
  });
}

/** Load the hand pack once. Resolves true, or false when it is missing (the plain hands stay). */
export function loadHandPack() {
  if (_loading) return _loading;
  _loading = (async () => {
    try {
      const [res, col, nrm, det] = await Promise.all([
        fetch(new URL(URLB + 'hand.bin', document.baseURI).href),
        loadTex('hand_col.webp', true, false), loadTex('hand_nrm.webp', false, false), loadTex('skin_detail.webp', false, true),
      ]);
      if (!res.ok || !col || !nrm || !det) throw new Error('missing files');
      const buf = await unpack(await res.arrayBuffer());
      const head = new Uint32Array(buf, 0, 2);
      if (head[0] !== 0x444e4148) throw new Error('bad header');
      const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, head[1])));
      const base = 8 + head[1];
      const d = {};
      for (const [k, s] of Object.entries(meta.sections)) d[k] = new TYPES[s.t](buf, base + s.o, s.n);
      const uv = new Float32Array(d.uv.length);
      for (let i = 0; i < uv.length; i++) uv[i] = d.uv[i] / 65535;
      d.uvf = uv;
      const del = new Float32Array(d.delta.length);
      for (let i = 0; i < del.length; i++) del[i] = d.delta[i] * meta.deltaScale;
      d.deltaf = del;
      HANDS.meta = meta;
      HANDS.d = d;
      HANDS.tex = { col, nrm, det };
      HANDS.ready = true;
      return true;
    } catch (e) {
      console.warn('[characters] scanned hands unavailable:', e.message || e);
      return false;
    }
  })();
  return _loading;
}

/** welded positions of a hand at level 0 / 1: linear base + the scan's offsets × k (side -1 mirrors) */
export function handPositions(baseAt, k, level, mirror) {
  const { n0, n1 } = HANDS.meta, { pairs, deltaf } = HANDS.d;
  const n = level ? n1 : n0;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n0; i++) for (let a = 0; a < 3; a++) P[i * 3 + a] = baseAt(i, a);
  for (let i = n0; i < n; i++) {
    const p = pairs[(i - n0) * 2], q = pairs[(i - n0) * 2 + 1];
    for (let a = 0; a < 3; a++) P[i * 3 + a] = (P[p * 3 + a] + P[q * 3 + a]) * 0.5;
  }
  for (let i = 0; i < n; i++) {
    P[i * 3] += deltaf[i * 3] * k * (mirror ? -1 : 1);
    P[i * 3 + 1] += deltaf[i * 3 + 1] * k;
    P[i * 3 + 2] += deltaf[i * 3 + 2] * k;
  }
  return P;
}

/** area-weighted welded normals of a hand (level 0 / 1) */
export function handNormals(P, level, mirror) {
  const { weld } = HANDS.d, T = level ? HANDS.d.tris1 : HANDS.d.tris0;
  const N = new Float32Array(P.length);
  const s = mirror ? -1 : 1;
  for (let t = 0; t < T.length; t += 3) {
    const a = weld[T[t]] * 3, b = weld[T[t + 1]] * 3, c = weld[T[t + 2]] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
    const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const nx = (e1y * e2z - e1z * e2y) * s, ny = (e1z * e2x - e1x * e2z) * s, nz = (e1x * e2y - e1y * e2x) * s;
    for (const v of [a, b, c]) { N[v] += nx; N[v + 1] += ny; N[v + 2] += nz; }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
  }
  return N;
}
