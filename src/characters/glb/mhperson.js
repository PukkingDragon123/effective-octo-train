// Runtime MakeHuman-lite: builds a person (body shape, joints, fitted proxies, merged geometry, morph
// texture and a skeleton template compatible with the rest of the GLB character code) from a recipe
// (mhrecipe.js) and the pack (mhpack.js).
//
//   positions  P = B0 + Σ w_k (B_k - B0) + Σ face axes          (bodies are T-posed MakeHuman bodies)
//   joints     J = Σ w_k J_k                                     (Quaternius names, T-pose rest)
//   proxies    p = Σ bw_j P[bi_j] + S ⊙ offset                   (MakeHuman mhclo-style fitting)
//   morphs     20 expression channels per vertex in a float texture (face / proxy vertices only)
//
// Rest orientations equal the Quaternius skeleton's for every person, so the CC0 Universal Animation
// Library clips play unchanged; only the pelvis translation track is scaled per person.
import * as THREE from 'three';
import { MH, arr } from './mhpack.js';
import { EXTRA_BONES } from './assets.js';
import { HANDS, HAND_FLAG, handPositions, handNormals } from './handpack.js';
import { MORPH_CHANNELS, NCH, MORPH_TEX_W } from './mhmaterials.js';

const PART = { body: 0, shell: 1, hair: 2, lashes: 4, teeth: 5, tongue: 6, garment: 7, veil: 8, lod: 0 };
const CH_SRC = {
  blinkL: ['fu:eyeBlinkLeft'], blinkR: ['fu:eyeBlinkRight'], wideL: ['fu:eyeWideLeft'], wideR: ['fu:eyeWideRight'],
  squintL: ['fu:eyeSquintLeft', 'fu:cheekSquintLeft'], squintR: ['fu:eyeSquintRight', 'fu:cheekSquintRight'],
  lidsDown: ['fu:eyeLookDownLeft', 'fu:eyeLookDownRight'], lidsUp: ['fu:eyeLookUpLeft', 'fu:eyeLookUpRight'],
  browInnerUp: ['fu:browInnerUp'], browDown: ['fu:browDownLeft', 'fu:browDownRight'], browOuterUp: ['fu:browOuterUpLeft', 'fu:browOuterUpRight'],
  jawOpen: ['fu:jawOpen'], smileL: ['fu:mouthSmileLeft'], smileR: ['fu:mouthSmileRight'], frown: ['fu:mouthFrownLeft', 'fu:mouthFrownRight'],
  stretch: ['fu:mouthStretchLeft', 'fu:mouthStretchRight'], pucker: ['fu:mouthPucker'],
  sneer: ['fu:noseSneerLeft', 'fu:noseSneerRight', 'fu:mouthUpperUpLeft', 'fu:mouthUpperUpRight'],
  lowerDown: ['fu:mouthLowerDownLeft', 'fu:mouthLowerDownRight'], uncanny: ['ghost:uncanny'],
};

let D = null;
function dec() {
  if (D) return D;
  const m = MH.meta;
  D = {
    nb: m.nb,
    b0: arr(m.b0),
    b0j: arr(m.b0joints),
    body: { rv: arr(m.body.rv), uv: arr(m.body.uv), uvh: arr(m.body.uvh), tris: arr(m.body.tris), base: arr(m.body.baseTris), triN: arr(m.body.triN), triF: arr(m.body.triF) },
    hands: (m.hands || []).map((h) => ({ nv: h.nv, triN: arr(h.triN), triF: arr(h.triF) })),
    skinI: arr(m.skin.i),
    skinW: arr(m.skin.w),
    mask: arr(m.mask),
    bodies: {},
    morphs: {},
    proxies: {},
    chan: null,
  };
  return D;
}
function bodyData(name) {
  const d = dec();
  if (d.bodies[name]) return d.bodies[name];
  const b = MH.meta.bodies[name];
  if (!b) return null;
  d.bodies[name] = { d: arr(b.d), s: b.s, j: arr(b.joints), height: b.height };
  return d.bodies[name];
}
function morphData(name) {
  const d = dec();
  if (name in d.morphs) return d.morphs[name];
  const m = MH.meta.morphs[name];
  d.morphs[name] = m ? { i: arr(m.i), d: arr(m.d), s: m.s } : null;
  return d.morphs[name];
}
function proxyData(key) {
  const d = dec();
  if (key in d.proxies) return d.proxies[key];
  const p = MH.meta.proxies[key];
  if (!p) return (d.proxies[key] = null);
  const uvq = arr(p.uv), bwq = arr(p.bw), offq = arr(p.off);
  const uv = new Float32Array(uvq.length);
  for (let i = 0; i < uv.length; i++) uv[i] = (uvq[i] / 65535) * 1.5 - 0.25;
  const bw = decodeBindWeights(bwq);
  const off = new Float32Array(offq.length);
  for (let i = 0; i < off.length; i++) off[i] = offq[i] * p.offs;
  d.proxies[key] = { ...p, uvd: uv, bi: arr(p.bi), bwd: bw, offd: off, si: arr(p.si), sw: arr(p.sw), weld: arr(p.weld), bottom: BOTTOMS.test(key), trisA: arr(p.tris), triN: arr(p.triN || p.tris), triF: arr(p.triF || p.tris), auxA: p.aux ? arr(p.aux) : null, nrmA: p.nrm ? arr(p.nrm) : null, slotA: p.slot ? arr(p.slot) : null, hideA: p.hide ? arr(p.hide) : null };
  return d.proxies[key];
}
/**
 * Proxy binding weights (3 per vertex, u16). MakeHuman mhclo weights may be negative or above 1 (the
 * proxy vertex lies outside its reference triangle), but the pack stores them clipped to [0, 1] while
 * its offsets were computed with the true weights; every clipped vertex then lands (1 - Σw) × its
 * absolute position away: hair cards standing up off the crown like horns, teeth / tongue / eye /
 * brow spikes (also through the expression morphs, which use the same weights). Σw = 1 is restored on
 * the clipped entries (raw 0 or 65535): one clipped weight is recovered exactly, otherwise the error
 * shrinks to the size of the reference triangle (millimetres).
 */
export function decodeBindWeights(raw) {
  const w = new Float32Array(raw.length);
  for (let i = 0; i < w.length; i++) w[i] = raw[i] / 65535;
  for (let v = 0; v + 2 < w.length; v += 3) {
    const s = w[v] + w[v + 1] + w[v + 2];
    if (Math.abs(s - 1) < 2e-4) continue;
    let n = 0;
    for (let k = 0; k < 3; k++) if (raw[v + k] === 0 || raw[v + k] === 65535) n++;
    const d = (1 - s) / (n || 3);
    for (let k = 0; k < 3; k++) if (!n || raw[v + k] === 0 || raw[v + k] === 65535) w[v + k] += d;
  }
  return w;
}

/** dense per-channel deltas over the base vertices (built once) */
function channels() {
  const d = dec();
  if (d.chan) return d.chan;
  d.chan = MORPH_CHANNELS.map((ch) => {
    const out = new Float32Array(d.nb * 3);
    for (const name of CH_SRC[ch] || []) {
      const m = morphData(name);
      if (!m) continue;
      for (let k = 0; k < m.i.length; k++) {
        const v = m.i[k] * 3;
        out[v] += m.d[k * 3] * m.s;
        out[v + 1] += m.d[k * 3 + 1] * m.s;
        out[v + 2] += m.d[k * 3 + 2] * m.s;
      }
    }
    return out;
  });
  return d.chan;
}

/** one normal for cloth vertices that share a place (0.5 mm grid): uv seams and joined garments shade as one */
function weldClothNormals(pos, nor, apart, from, to) {
  const groups = new Map();
  const key = (i) => Math.round(pos[i * 3] * 2000) + ',' + Math.round(pos[i * 3 + 1] * 2000) + ',' + Math.round(pos[i * 3 + 2] * 2000);
  for (let i = from; i < to; i++) {
    if (Math.abs(apart[i] - 1) > 0.01) continue;
    const k = key(i);
    const g = groups.get(k);
    if (g) g.push(i); else groups.set(k, [i]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    let x = 0, y = 0, z = 0;
    for (const i of g) { x += nor[i * 3]; y += nor[i * 3 + 1]; z += nor[i * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of g) { nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l; }
  }
}

export function hasProxy(key) { return !!(MH.meta && MH.meta.proxies[key]); }

// ------------------------------------------------------------------------------------ positions
function positions(recipe) {
  const d = dec();
  const n3 = d.nb * 3;
  const P = Float32Array.from(d.b0);
  let sw = 0;
  for (const [, w] of recipe.bodies) sw += w;
  sw = sw || 1;
  for (const [name, w0] of recipe.bodies) {
    const b = bodyData(name);
    if (!b) continue;
    const k = (w0 / sw) * b.s;
    for (let i = 0; i < n3; i++) P[i] += b.d[i] * k;
  }
  for (const [axis, v] of Object.entries(recipe.face || {})) {
    if (!v) continue;
    const m = morphData('fa:' + axis + (v > 0 ? '+' : '-'));
    if (!m) continue;
    const k = Math.abs(v) * m.s;
    for (let j = 0; j < m.i.length; j++) {
      const o = m.i[j] * 3;
      P[o] += m.d[j * 3] * k;
      P[o + 1] += m.d[j * 3 + 1] * k;
      P[o + 2] += m.d[j * 3 + 2] * k;
    }
  }
  reshape(P, recipe, P);
  return P;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** what the MakeHuman targets do not offer: the distance between the eyes; a woman's narrower shoulders, slimmer neck and jaw,
 * and a flat brow ridge. P is the shaped body, A the points to move (the body itself, or the joints). */
function reshape(P, recipe, A) {
  const L = MH.meta.landmarks, at = (n, k) => P[L[n] * 3 + k], H = at('top', 1) / 1.6;
  const by = at('brow', 1), bz = at('brow', 2), cy = at('chin', 1), my = at('upperLipEdge', 1), ey = by - 0.02 * H, sp = recipe.face?.eyeSpace || 0;
  const f = recipe.sex === 'f' && at('top', 1) > 1.38 ? 1 : 0;
  if (!f && !sp) return;
  const sh = cy - 0.115 * H; // height of the shoulders in the bind pose
  for (let o = 0; o < A.length; o += 3) {
    const x = A[o], y = A[o + 1], z = A[o + 2], a = Math.abs(x), s = Math.sign(x);
    if (sp && z > bz - 0.07 && Math.abs(y - ey) < 0.05) A[o] += s * sp * Math.exp(-(((a - 0.032) / 0.02) ** 2)) * Math.exp(-(((y - ey) / 0.022) ** 2));
    if (!f) continue;
    if (y > sh - 0.24 * H && y < cy) A[o] -= s * 0.016 * H * sstep(0.06, 0.16, a) * sstep(sh - 0.24 * H, sh - 0.06 * H, y); // shoulders
    const nk = sstep(sh, sh + 0.05 * H, y) * (1 - sstep(cy - 0.012, cy + 0.02, y)) * (1 - sstep(0.07, 0.1, a)); // neck
    A[o] -= x * 0.07 * nk;
    if (y > cy - 0.02 && y < my + 0.03 && z < bz - 0.012) A[o] -= x * 0.05 * sstep(0.03, 0.055, a) * (1 - sstep(my, my + 0.03, y)); // jaw angle
    if (z > bz - 0.03) A[o + 2] -= 0.0022 * Math.exp(-(((y - by - 0.002) / 0.008) ** 2)) * (1 - sstep(0.035, 0.055, a)); // brow ridge
  }
}
function jointsOf(recipe) {
  const d = dec();
  const J = new Float32Array(d.b0j.length);
  let sw = 0;
  for (const [, w] of recipe.bodies) sw += w;
  sw = sw || 1;
  let used = 0;
  for (const [name, w0] of recipe.bodies) {
    const b = bodyData(name);
    if (!b) continue;
    const w = w0 / sw;
    used += w;
    for (let i = 0; i < J.length; i++) J[i] += b.j[i] * w;
  }
  if (used < 0.999) for (let i = 0; i < J.length; i++) J[i] += d.b0j[i] * (1 - used);
  return J;
}

// ------------------------------------------------------------------------------------ proxies
function fitProxy(px, P) {
  const n = px.nv;
  const out = new Float32Array(n * 3);
  const S = [1, 1, 1];
  for (let ax = 0; ax < 3; ax++) {
    const pr = px.pairs[ax], ref = px.ref[ax];
    if (!pr || !(ref > 1e-4)) continue;
    const v = Math.abs(P[pr[0] * 3 + ax] - P[pr[1] * 3 + ax]) / ref;
    S[ax] = Math.min(2, Math.max(0.5, v));
  }
  const bi = px.bi, bw = px.bwd, off = px.offd;
  for (let i = 0; i < n; i++) {
    const a = bi[i * 3] * 3, b = bi[i * 3 + 1] * 3, c = bi[i * 3 + 2] * 3;
    const wa = bw[i * 3], wb = bw[i * 3 + 1], wc = bw[i * 3 + 2];
    for (let k = 0; k < 3; k++) out[i * 3 + k] = P[a + k] * wa + P[b + k] * wb + P[c + k] * wc + S[k] * off[i * 3 + k];
  }
  return out;
}
/**
 * Hair keeps its shape and follows the skin nearest to every point of a lock (not only its root: a lock hung from one scalp
 * triangle sinks into a wider cheek and stands off a narrower one), and stays outside of it.
 */
function fitHair(px, P, N) {
  const B = dec().b0, K = 5, C = 0.03, out = new Float32Array(px.nv * 3);
  let H = px.near;
  if (!H) {
    // once per style: the K nearest body vertices of every point on the base body
    const { bi, bwd: bw, offd: off } = px, q = new Float32Array(px.nv * 3), grid = new Map(), key = (x, y, z) => (Math.floor(x / C) + 512) * 1048576 + (Math.floor(y / C) + 512) * 1024 + Math.floor(z / C) + 512;
    let lo = 9;
    for (let i = 0; i < px.nv; i++) for (let k = 0; k < 3; k++) {
      q[i * 3 + k] = B[bi[i * 3] * 3 + k] * bw[i * 3] + B[bi[i * 3 + 1] * 3 + k] * bw[i * 3 + 1] + B[bi[i * 3 + 2] * 3 + k] * bw[i * 3 + 2] + off[i * 3 + k];
      if (k === 1) lo = Math.min(lo, q[i * 3 + 1]);
    }
    for (let v = 0; v < B.length / 3; v++) if (B[v * 3 + 1] > lo - 0.05 && Math.abs(B[v * 3]) < 0.3) { const g = key(B[v * 3], B[v * 3 + 1], B[v * 3 + 2]); (grid.get(g) || grid.set(g, []).get(g)).push(v); }
    H = px.near = { q, id: new Uint32Array(px.nv * K), w: new Float32Array(px.nv * K) };
    for (let i = 0; i < px.nv; i++) {
      const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2];
      let best = [];
      for (let r = 1; r < 9; r++) {
        best = [];
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) for (const v of grid.get(key(x + a * C, y + b * C, z + c * C)) || []) best.push([Math.hypot(B[v * 3] - x, B[v * 3 + 1] - y, B[v * 3 + 2] - z), v]);
        best.sort((m, n) => m[0] - n[0]);
        if (best.length >= K && best[K - 1][0] < r * C) break;
      }
      let t = 0;
      for (let k = 0; k < K; k++) { const e = best[k] || best[0] || [1, 0], w = 1 / (e[0] + 0.006) ** 2; H.id[i * K + k] = e[1]; H.w[i * K + k] = w; t += w; }
      for (let k = 0; k < K; k++) H.w[i * K + k] /= t;
    }
  }
  const { q, id, w } = H;
  for (let i = 0; i < px.nv; i++) {
    let dx = 0, dy = 0, dz = 0, g0 = 9, g1 = 9, nx = 0, ny = 0, nz = 0, near = 9;
    const o = i * 3;
    for (let k = 0; k < K; k++) { const v = id[i * K + k] * 3, a = w[i * K + k]; dx += (P[v] - B[v]) * a; dy += (P[v + 1] - B[v + 1]) * a; dz += (P[v + 2] - B[v + 2]) * a; nx += N[v] * a; ny += N[v + 1] * a; nz += N[v + 2] * a; }
    out[o] = q[o] + dx; out[o + 1] = q[o + 1] + dy; out[o + 2] = q[o + 2] + dz;
    for (let k = 0; k < K; k++) {
      const v = id[i * K + k] * 3;
      g0 = Math.min(g0, (q[o] - B[v]) * N[v] + (q[o + 1] - B[v + 1]) * N[v + 1] + (q[o + 2] - B[v + 2]) * N[v + 2]);
      g1 = Math.min(g1, (out[o] - P[v]) * N[v] + (out[o + 1] - P[v + 1]) * N[v + 1] + (out[o + 2] - P[v + 2]) * N[v + 2]);
      near = Math.min(near, Math.hypot(q[o] - B[v], q[o + 1] - B[v + 1], q[o + 2] - B[v + 2]));
    }
    const d = Math.min(g0, 0.004) - g1;
    if (d > 0 && near < 0.03) { out[o] += nx * d; out[o + 1] += ny * d; out[o + 2] += nz * d; }
  }
  return out;
}
/**
 * Clothing shells sit only 1–3 mm off the skin in places (shoulders, armpits, chest): under joint
 * compression the skin then pokes through or z-fights. Push every shell vertex out along the body
 * normal at its binding point to at least `minGap` (the shells share the body's skin weights, so the gap
 * survives animation).
 */
function enforceGap(fp, px, P, N, minGap) {
  const bi = px.bi, bw = px.bwd;
  for (let i = 0; i < px.nv; i++) {
    let bx = 0, by = 0, bz = 0, nx = 0, ny = 0, nz = 0;
    for (let j = 0; j < 3; j++) {
      const b = bi[i * 3 + j] * 3, w = bw[i * 3 + j];
      bx += P[b] * w; by += P[b + 1] * w; bz += P[b + 2] * w;
      nx += N[b] * w; ny += N[b + 1] * w; nz += N[b + 2] * w;
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    nx /= l; ny /= l; nz /= l;
    const gap = (fp[i * 3] - bx) * nx + (fp[i * 3 + 1] - by) * ny + (fp[i * 3 + 2] - bz) * nz;
    if (gap < minGap) {
      const d = minGap - gap;
      fp[i * 3] += nx * d; fp[i * 3 + 1] += ny * d; fp[i * 3 + 2] += nz * d;
    }
  }
}
const CLOTH_GAP = 0.004;
/** height of the waistband all around (24 directions) of the fitted bottom garment, or null */
function beltOf(keys, P, N) {
  const key = (keys || []).find((k) => BOTTOMS.test(k)), px = key && proxyData(key);
  if (!px) return null;
  const fp = fitGarment(key, P, N), n = 36;
  const measure = () => {
    const y = new Float32Array(n).fill(-1), box = [9, -9, 9, -9];
    let top = -1;
    for (let i = 0; i < px.nv; i++) top = Math.max(top, fp[i * 3 + 1]);
    for (let i = 0; i < px.nv; i++) if (fp[i * 3 + 1] > top - 0.05) for (let j = 0; j < 3; j += 2) { box[j] = Math.min(box[j], fp[i * 3 + j]); box[j + 1] = Math.max(box[j + 1], fp[i * 3 + j]); }
    const cx = (box[0] + box[1]) / 2, cz = (box[2] + box[3]) / 2, at = (x, z) => (Math.atan2(x - cx, z - cz) / (2 * Math.PI) + 1) * n;
    for (let i = 0; i < px.nv; i++) { const a = Math.round(at(fp[i * 3], fp[i * 3 + 2])) % n; y[a] = Math.max(y[a], fp[i * 3 + 1]); }
    for (let q = 0; q < 3; q++) for (let a = 0; a < n; a++) if (y[a] < top - 0.13) y[a] = Math.max(y[(a + 1) % n], y[(a + n - 1) % n]); // a direction without a rim point of its own
    return (x, z) => { const a = at(x, z), b = Math.floor(a), f = a - b; return y[b % n] * (1 - f) + y[(b + 1) % n] * f; };
  };
  // measured again on the tightened band: loose, it stands off, and is seen from the axis at other angles than the shirt
  tighten(fp, px, P, N, measure());
  return Object.assign(measure(), { key, fp });
}
/** hair is lit as one volume: the cards' own normals only add a little life */
function hairNormals(fp, nn, P) {
  const t = MH.meta.landmarks.top, cy = P[t * 3 + 1] - 0.085, cz = P[t * 3 + 2] - 0.012;
  for (let i = 0; i < fp.length; i += 3) {
    let x = fp[i], y = Math.max(0, fp[i + 1] - cy), z = fp[i + 2] - cz;
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    const s = (nn[i] * x + nn[i + 1] * y + nn[i + 2] * z < 0 ? -1 : 1) * 0.28;
    nn[i] = x * 0.85 + nn[i] * s; nn[i + 1] = y * 0.85 + nn[i + 1] * s; nn[i + 2] = z * 0.85 + nn[i + 2] * s;
    const m = Math.hypot(nn[i], nn[i + 1], nn[i + 2]) || 1;
    nn[i] /= m; nn[i + 1] /= m; nn[i + 2] /= m;
  }
}
function coveredBottom(fp, px, under) {
  const drop = new Uint8Array(px.nv), mid = Math.max(...under.hem);
  for (let i = 0; i < px.nv; i++) {
    if (Math.hypot(fp[i * 3] - under.cx, fp[i * 3 + 2] - under.cz) < 0.08) { if (fp[i * 3 + 1] > mid + 0.03) drop[i] = 1; continue; } // the crotch has no direction
    const a = Math.round((Math.atan2(fp[i * 3] - under.cx, fp[i * 3 + 2] - under.cz) / (2 * Math.PI) + 1) * LA) % LA;
    let h = under.hem[a];
    for (const q of [1, 2]) h = Math.max(h, under.hem[(a + q) % LA], under.hem[(a + LA - q) % LA]);
    if (fp[i * 3 + 1] > h + 0.03) drop[i] = 1;
  }
  return drop;
}
function underOf(keys, P, N) {
  const key = (keys || []).find((k) => BOTTOMS.test(k)), px = key && proxyData(key);
  if (!px) return null;
  const fp = fitProxy(px, P);
  enforceGap(fp, px, P, N, 0.002);
  return { fp, px, key };
}
/** the band of trousers worn with a belt: the last hand's width sits on the body, it does not stand off behind */
function tighten(fp, px, P, N, belt) {
  for (let i = 0; i < px.nv; i++) {
    const down = belt(fp[i * 3], fp[i * 3 + 2]) - fp[i * 3 + 1], w = 1 - sstep(0.03, 0.085, down);
    if (w <= 0) continue;
    let q = 0, l = 0;
    for (let j = 0; j < 3; j++) {
      _tk[j] = _tn[j] = 0;
      for (let k = 0; k < 3; k++) { const v = px.bi[i * 3 + k] * 3 + j; _tk[j] += P[v] * px.bwd[i * 3 + k]; _tn[j] += N[v] * px.bwd[i * 3 + k]; }
    }
    l = Math.hypot(_tn[0], _tn[2]) || 1;
    q = ((fp[i * 3] - _tk[0]) * _tn[0] + (fp[i * 3 + 2] - _tk[2]) * _tn[2]) / l - 0.009; // how far it stands off, level
    if (q > 0) { fp[i * 3] -= (_tn[0] / l) * q * w; fp[i * 3 + 2] -= (_tn[2] / l) * q * w; }
  }
}
/** a tucked top goes in under the waistband: hugs the skin there; what is further down is dropped */
function tuckTop(fp, px, P, N, belt) {
  const drop = new Float32Array(px.nv);
  // the tail is long enough to stay in when he bends: where it ends too high it is drawn down below the band
  const hem = new Float32Array(LA).fill(9), bin = (i) => Math.round((Math.atan2(fp[i * 3], fp[i * 3 + 2]) / (2 * Math.PI) + 1) * LA) % LA;
  for (let i = 0; i < px.nv; i++) if (Math.abs(fp[i * 3]) < 0.24) { const a = bin(i); hem[a] = Math.min(hem[a], fp[i * 3 + 1] - belt(fp[i * 3], fp[i * 3 + 2])); }
  const low = hem.slice();
  for (let q = 0; q < 2; q++) for (let a = 0, o = low.slice(); a < LA; a++) low[a] = Math.max(o[a], o[(a + 1) % LA], o[(a + LA - 1) % LA]);
  for (let i = 0; i < px.nv; i++) {
    if (Math.abs(fp[i * 3]) > 0.24) continue;
    const h = low[bin(i)], need = h + 0.045, y = fp[i * 3 + 1] - belt(fp[i * 3], fp[i * 3 + 2]) - h;
    if (h < 5 && need > 0) fp[i * 3 + 1] -= need * (1 - sstep(0.02, 0.16, y));
  }
  for (let i = 0; i < px.nv; i++) {
    if (Math.abs(fp[i * 3]) > 0.3) continue;
    const under = belt(fp[i * 3], fp[i * 3 + 2]) - fp[i * 3 + 1];
    if (under > 0.035) drop[i] = 0.67; // only what is wholly below the band goes (keepTri3)
    const k = Math.min(1, Math.max(0, (under + 0.03) / 0.03));
    if (k <= 0) continue;
    for (let j = 0; j < 3; j++) {
      const a = px.bi[i * 3] * 3 + j, b = px.bi[i * 3 + 1] * 3 + j, c = px.bi[i * 3 + 2] * 3 + j;
      const w0 = px.bwd[i * 3], w1 = px.bwd[i * 3 + 1], w2 = px.bwd[i * 3 + 2];
      const nx = N[a] * w0 + N[b] * w1 + N[c] * w2;
      _tk[j] = P[a] * w0 + P[b] * w1 + P[c] * w2; _tn[j] = nx;
    }
    const l = Math.hypot(_tn[0], _tn[1], _tn[2]) || 1, s = k * k * (3 - 2 * k);
    for (let j = 0; j < 3; j++) fp[i * 3 + j] += (_tk[j] + (_tn[j] / l) * (0.0024 - Math.min(0.02, 0.3 * Math.max(0, under))) - fp[i * 3 + j]) * s; // sinks in below the band: no corner of it comes through
  }
  return drop;
}
/**
 * recipe.severed: keeps the head and its hair, cut unevenly through the neck; the open neck is closed with a ring of
 * wet tissue (the MakeHuman tongue surface). Returns the new mouth start (nothing is split off: all of it is drawn).
 */
const STUMP = 1200;
function severHead({ index, pos, nor, uv, si, swt, apart, amask, amorph, nbv, base, rv, y, rect }) {
  const cut = (v) => y + 0.028 + 0.006 * Math.sin(Math.atan2(pos[v * 3], pos[v * 3 + 2] + 0.01) * 5);
  const all = index.splice(0);
  for (let i = 0; i < all.length; i += 3) {
    const t = [all[i], all[i + 1], all[i + 2]];
    if (apart[t[0]] !== PART.body || t.every((v) => pos[v * 3 + 1] > cut(v) && Math.abs(pos[v * 3]) < 0.13)) index.push(...t);
  }
  // the open edge: body edges used by one triangle only, near the cut
  const edges = new Map(), c = [0, 0, 0], n = index.length;
  for (let i = 0; i < n; i += 3) if (apart[index[i]] === PART.body && index[i] < nbv) for (let k = 0; k < 3; k++) {
    const a = index[i + k], b = index[i + ((k + 1) % 3)], key = Math.min(rv[a], rv[b]) + '_' + Math.max(rv[a], rv[b]);
    edges.set(key, edges.has(key) ? null : [a, b]);
  }
  const ring = [...edges.values()].filter((e) => e && e.every((v) => pos[v * 3 + 1] < y + 0.07));
  const rim = new Set(ring.flat().map((v) => rv[v])); // the edge follows the cut, not the triangles
  for (let v = 0; v < nbv; v++) if (rim.has(rv[v]) && pos[v * 3 + 1] < y + 0.07) pos[v * 3 + 1] = Math.min(pos[v * 3 + 1], cut(v));
  for (const [a] of ring) for (let k = 0; k < 3; k++) c[k] += pos[a * 3 + k] / ring.length;
  let v = base;
  const r = rect || [0, 0, 1, 1];
  const put = (from, k, up) => { // k 0 at the skin .. 1 in the middle, sunk a little and uneven
    for (let j = 0; j < 3; j++) pos[v * 3 + j] = pos[from * 3 + j] * (1 - k) + c[j] * k;
    const an = Math.atan2(pos[from * 3] - c[0], pos[from * 3 + 2] - c[2]);
    pos[v * 3 + 1] += up + 0.0035 * Math.sin(an * 7 + k * 5) * Math.sin(k * Math.PI);
    nor[v * 3] = Math.sin(an) * 0.3; nor[v * 3 + 1] = -0.95; nor[v * 3 + 2] = Math.cos(an) * 0.3;
    uv[v * 2] = r[0] + (r[2] - r[0]) * (0.5 + 0.34 * (1 - k) * Math.sin(an)); uv[v * 2 + 1] = r[1] + (r[3] - r[1]) * (0.5 + 0.34 * (1 - k) * Math.cos(an));
    for (let j = 0; j < 4; j++) { si[v * 4 + j] = si[from * 4 + j]; swt[v * 4 + j] = swt[from * 4 + j]; }
    apart[v] = PART.tongue; amask[v] = 1; amorph[v] = -1; // mask 1: raw flesh
    return v++;
  };
  for (const [a, b] of ring) {
    if (v - base > STUMP - 6) break;
    const q = [put(a, 0, 0), put(b, 0, 0), put(a, 0.55, 0.004), put(b, 0.55, 0.004), put(a, 1, -0.004)];
    index.push(q[1], q[0], q[2], q[1], q[2], q[3], q[3], q[2], q[4]);
  }
  return index.length;
}
function fitGarment(key, P, N) {
  const px = proxyData(key), fp = fitProxy(px, P);
  if (/sabai/.test(key)) { evenOut(fp, px, 6); lift(fp, px, P, N, 0.01); lift(fp, px, P, N, 0.01); return fp; } // free sheets that span hollows
  if (/polo/.test(key)) {
    // a T-shirt hangs from the chest, it does not model it (the skin beneath is not drawn)
    evenOut(fp, px, 45);
    const free = Float32Array.from(fp), cy = P[MH.meta.landmarks.chin * 3 + 1] - 0.255;
    lift(fp, px, P, N, 0.007); lift(fp, px, P, N, 0.007);
    for (let i = 0; i < px.nv; i++) {
      const y = (fp[i * 3 + 1] - cy) / 0.11, k = 0.95 * Math.exp(-y * y * y * y) * sstep(0.02, 0.07, fp[i * 3 + 2]) * (1 - sstep(0.13, 0.17, Math.abs(fp[i * 3])));
      for (let j = 0; j < 3; j++) fp[i * 3 + j] += (free[i * 3 + j] - fp[i * 3 + j]) * k;
    }
    hangFront(fp, px, cy);
    return fp;
  }
  const gap = /trousers|shorts/.test(key) ? 0.002 : /tank/.test(key) ? 0.0035 : 0.0045;
  enforceGap(fp, px, P, N, gap);
  evenOut(fp, px, 3);
  enforceGap(fp, px, P, N, gap * 0.6);
  return fp;
}
/**
 * The front of a loose shirt: taut from the shoulders to the chest, across the hollow between the breasts, and from the
 * chest straight down (it leans in a little on its way to the hem). A height field of the front (depth over x and y).
 */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function hangFront(fp, px, cy) {
  const NX = 27, NY = 30, W = 0.17, y0 = cy + 0.17, DY = 0.018, Z = new Float32Array(NX * NY).fill(-9), n = px.nv;
  const gx = (x) => ((x + W) / (2 * W)) * (NX - 1), gy = (y) => (y0 - y) / DY;
  for (let i = 0; i < n; i++) {
    const x = gx(fp[i * 3]), y = gy(fp[i * 3 + 1]), z = fp[i * 3 + 2];
    if (z < 0.02) continue;
    for (const a of [Math.floor(x), Math.ceil(x)]) for (const b of [Math.floor(y), Math.ceil(y)]) if (a >= 0 && a < NX && b >= 0 && b < NY) Z[b * NX + a] = Math.max(Z[b * NX + a], z);
  }
  // upper convex envelope of a line of samples (straight cloth between the points that carry it)
  const hull = (m, at, set) => {
    const h = [];
    for (let i = 0; i < m; i++) {
      const z = at(i);
      if (z < -5) continue;
      while (h.length > 1) { const [i1, z1] = h[h.length - 1], [i0, z2] = h[h.length - 2]; if ((z1 - z2) * (i - i0) <= (z - z2) * (i1 - i0)) h.pop(); else break; }
      h.push([i, z]);
    }
    for (let k = 1; k < h.length; k++) for (let i = h[k - 1][0]; i <= h[k][0]; i++) set(i, h[k - 1][1] + ((h[k][1] - h[k - 1][1]) * (i - h[k - 1][0])) / (h[k][0] - h[k - 1][0]));
  };
  const chest = Math.round(gy(cy - 0.09)); // rows down to under the breasts
  for (let b = 0; b <= chest; b++) hull(NX, (a) => Z[b * NX + a], (a, z) => { Z[b * NX + a] = z; });
  for (let a = 0; a < NX; a++) {
    hull(chest + 1, (b) => Z[b * NX + a], (b, z) => { Z[b * NX + a] = z; });
    for (let b = 1; b < NY; b++) Z[b * NX + a] = Math.max(Z[b * NX + a], Z[(b - 1) * NX + a] - (b > chest - 5 ? 0.0021 : 9));
  }
  for (let q = 0; q < 3; q++) { const o = Z.slice(); for (let b = 0; b < NY; b++) for (let a = 0; a < NX; a++) { let t = 0, w = 0; for (const [da, db, k] of [[0, 0, 2], [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1]]) { const v = a + da >= 0 && a + da < NX && b + db >= 0 && b + db < NY ? o[(b + db) * NX + a + da] : -9; if (v > -5) { t += v * k; w += k; } } if (w) Z[b * NX + a] = t / w; } }
  for (let i = 0; i < n; i++) {
    const x = clamp(gx(fp[i * 3]), 0, NX - 1.001), y = gy(fp[i * 3 + 1]), z = fp[i * 3 + 2], a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b;
    if (z < 0.02 || b < 0 || b >= NY - 1) continue;
    const q = [Z[b * NX + a], Z[b * NX + a + 1], Z[(b + 1) * NX + a], Z[(b + 1) * NX + a + 1]];
    if (Math.min(...q) < -5) continue;
    const want = (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v;
    const k = (1 - sstep(0.105, 0.155, Math.abs(fp[i * 3]))) * sstep(0, 3, y) * sstep(0.02, 0.07, z);
    if (want > z) fp[i * 3 + 2] += Math.min(0.09, want - z) * k;
  }
}
/** like enforceGap, but the cloth around a point that has to come out comes out with it */
function lift(fp, px, P, N, gap) {
  const n = px.nv, w = px.weld, T = px.trisA, out = Float32Array.from(fp), sum = new Float32Array(n * 3), cnt = new Float32Array(n), mv = new Float32Array(n * 3);
  enforceGap(out, px, P, N, gap);
  for (let i = 0; i < n * 3; i++) mv[i] = out[i] - fp[i];
  for (let q = 0; q < 8; q++) {
    sum.fill(0); cnt.fill(0);
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = w[T[t + k]], b = T[t + ((k + 1) % 3)], c = T[t + ((k + 2) % 3)]; for (let j = 0; j < 3; j++) sum[a * 3 + j] += mv[b * 3 + j] + mv[c * 3 + j]; cnt[a] += 2; }
    for (let i = 0; i < n; i++) { const a = w[i]; if (cnt[a]) for (let j = 0; j < 3; j++) mv[i * 3 + j] = mv[i * 3 + j] * 0.4 + (sum[a * 3 + j] / cnt[a]) * 0.6; }
  }
  for (let i = 0; i < n * 3; i++) fp[i] += mv[i];
}
/** the move from the cut shape to the person's shape is smooth over the cloth: folds stay, single points never stick out */
function evenOut(fp, px, times) {
  const d = dec(), n = px.nv, w = px.weld;
  const rest = (px.rest ||= fitProxy(px, d.b0)), T = px.trisA, sum = new Float32Array(n * 3), cnt = new Float32Array(n), mv = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) mv[i] = fp[i] - rest[i];
  for (let q = 0; q < times; q++) {
    sum.fill(0); cnt.fill(0);
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = w[T[t + k]], b = T[t + ((k + 1) % 3)], c = T[t + ((k + 2) % 3)]; for (let j = 0; j < 3; j++) sum[a * 3 + j] += mv[b * 3 + j] + mv[c * 3 + j]; cnt[a] += 2; }
    for (let i = 0; i < n; i++) { const a = w[i]; if (cnt[a]) for (let j = 0; j < 3; j++) mv[i * 3 + j] = mv[i * 3 + j] * 0.3 + (sum[a * 3 + j] / cnt[a]) * 0.7; }
  }
  for (let i = 0; i < n * 3; i++) fp[i] = rest[i] + mv[i];
}
/** the cut shirts are frayed at the side slits: every point of the open edge down there comes to one clean line, the cloth above follows */
function evenHem(fp, px, cx, cz, top) {
  const w = px.weld, T = px.trisA, n = px.nv, wrap = (a) => ((a % LA) + LA) % LA, bin = (i) => (Math.atan2(fp[i * 3] - cx, fp[i * 3 + 2] - cz) / (2 * Math.PI) + 1) * LA;
  if (!px.rim) {
    const seen = new Set(); // one vertex stands for each place
    px.one = Uint8Array.from({ length: n }, (_, i) => (seen.has(w[i]) ? 0 : (seen.add(w[i]), 1)));
    const E = new Set(), rim = (px.rim = new Uint8Array(n));
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) E.add(w[T[t + k]] * 65536 + w[T[t + ((k + 1) % 3)]]);
    for (const e of E) { const a = Math.floor(e / 65536), b = e % 65536; if (!E.has(b * 65536 + a)) rim[a] = rim[b] = 1; }
  }
  const low = (i) => px.one[i] && Math.abs(fp[i * 3]) < 0.24 && fp[i * 3 + 1] < top + 0.03 && Math.hypot(fp[i * 3] - cx, fp[i * 3 + 2] - cz) > 0.06;
  const hem = new Float32Array(LA).fill(9), side = (a) => Math.abs(Math.sin((a / LA) * 2 * Math.PI)); // 0 front and back .. 1 at the sides
  for (let i = 0; i < n; i++) if (px.rim[w[i]] && low(i)) { const a = wrap(Math.round(bin(i))); hem[a] = Math.min(hem[a], fp[i * 3 + 1]); }
  // front and back as cut, the sides span from one to the other
  const S = 0.62, line = hem.slice();
  for (let a = 0; a < LA; a++) if (hem[a] > 8 && side(a) <= S) line[a] = Math.min(hem[wrap(a - 1)], hem[wrap(a + 1)]);
  for (let a = 0; a < LA; a++) {
    if (side(a) <= S) continue;
    let p = 1, q = 1;
    while (side(wrap(a - p)) > S) p++;
    while (side(wrap(a + q)) > S) q++;
    const u = p / (p + q);
    line[a] = line[wrap(a - p)] * (1 - u) + line[wrap(a + q)] * u;
  }
  for (let q = 0; q < 3; q++) { const o = line.slice(); for (let a = 0; a < LA; a++) line[a] = (o[wrap(a - 1)] + 2 * o[a] + o[wrap(a + 1)]) / 4; }
  if (line.some((y) => y > 5)) return;
  const dy = new Float32Array(n), fix = new Uint8Array(n), sum = new Float32Array(n), cnt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!px.rim[w[i]] || !low(i)) continue;
    const a = bin(i), a0 = Math.floor(a), f = a - a0, y = line[wrap(a0)] * (1 - f) + line[wrap(a0 + 1)] * f, up = fp[i * 3 + 1] - y;
    const reach = 0.022 + 0.14 * sstep(0.35, 0.75, side(a)); // (the button front has an open edge too)
    if (up < reach) { dy[w[i]] = -up; fix[w[i]] = 1; }
  }
  for (let q = 0; q < 14; q++) {
    sum.fill(0); cnt.fill(0);
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = w[T[t + k]], b = w[T[t + ((k + 1) % 3)]], c = w[T[t + ((k + 2) % 3)]]; sum[a] += dy[b] + dy[c]; cnt[a] += 2; }
    for (let i = 0; i < n; i++) if (!fix[i] && cnt[i]) dy[i] = (sum[i] / cnt[i]) * 0.97;
  }
  for (let i = 0; i < n; i++) if (Math.abs(fp[i * 3]) < 0.24) fp[i * 3 + 1] += dy[w[i]];
}
/** a loose top hangs OVER the trousers or the sarong: around the hips its radius clears the widest cloth beneath */
const LA = 40, LY = 0.02;
function layerOver(fp, px, under) {
  const { fp: B, px: bp } = under;
  if (!under.R) {
    let top = -9;
    const box = [9, -9, 9, -9];
    for (let i = 0; i < bp.nv; i++) top = Math.max(top, B[i * 3 + 1]);
    for (let i = 0; i < bp.nv; i++) if (B[i * 3 + 1] > top - 0.05) for (let j = 0; j < 3; j += 2) { box[j] = Math.min(box[j], B[i * 3 + j]); box[j + 1] = Math.max(box[j + 1], B[i * 3 + j]); }
    under.top = top; under.cx = (box[0] + box[1]) / 2; under.cz = (box[2] + box[3]) / 2;
    const { cx, cz } = under;
    const NY = 24, R0 = new Float32Array(LA * NY), R = (under.R = new Float32Array(LA * NY)), W0 = (under.W = new Int32Array(LA * NY).fill(-1));
    under.NY = NY;
    for (let i = 0; i < bp.nv; i++) {
      const x = B[i * 3] - cx, z = B[i * 3 + 2] - cz, r = Math.hypot(x, z), a = (Math.atan2(x, z) / (2 * Math.PI) + 1) * LA, y = (top - B[i * 3 + 1]) / LY;
      for (const da of [0, 1]) for (const dy of [0, 1]) { const ky = Math.floor(y) + dy, k = ky * LA + ((Math.floor(a) + da) % LA); if (ky >= 0 && ky < NY) if (r > R0[k]) { R0[k] = r; W0[k] = i; } }
    }
    // the waistband dips at the back: above it the cloth comes off the band in a slope
    for (let y = NY - 2; y >= 0; y--) for (let a = 0; a < LA; a++) if (!R0[y * LA + a]) { R0[y * LA + a] = Math.max(0, R0[(y + 1) * LA + a] - 0.007); W0[y * LA + a] = W0[(y + 1) * LA + a]; }
    // the cloth spans small hollows: a wide smooth outline, never below the real one
    for (let y = 0; y < NY; y++) for (let a = 0; a < LA; a++) {
      let s = 0;
      for (const d of [-1, 0, 1]) s += Math.max(R0[y * LA + ((a + d + LA) % LA)], y ? R0[(y - 1) * LA + ((a + d + LA) % LA)] * 0.985 : 0) / 3;
      R[y * LA + a] = Math.max(s, R0[y * LA + a]);
    }
  }
  // weights of the cloth beneath, averaged over a hand's width: the shirt front moves as one piece, not with one thigh
  if (!under.WS) {
    const { NY, W } = under, one = Array.from({ length: LA * NY }, () => new Map());
    for (let y = 0; y < NY; y++) for (let a = 0; a < LA; a++) for (let da = -5; da <= 5; da++) for (let dy = -1; dy <= 1; dy++) {
      const j = y + dy >= 0 && y + dy < NY ? W[(y + dy) * LA + ((a + da + LA) % LA)] : -1, k = (6 - Math.abs(da)) * (2 - Math.abs(dy));
      if (j >= 0) for (let q = 0; q < 4; q++) if (bp.sw[j * 4 + q]) one[y * LA + a].set(bp.si[j * 4 + q], (one[y * LA + a].get(bp.si[j * 4 + q]) || 0) + bp.sw[j * 4 + q] * k);
    }
    under.WS = one.map((m) => { let t = 0; for (const v of m.values()) t += v; return [...m].map(([b, v]) => [b, (v / (t || 1)) * 255]); });
  }
  const { R, NY, top, cx, cz } = under, gap = bp.bottom && /sarong|skirt|gown/.test(under.key) ? 0.014 : 0.012, drop = new Uint8Array(px.nv), si = Uint16Array.from(px.si), sw = Float32Array.from(px.sw), acc = new Map();
  for (let i = 0; i < px.nv; i++) {
    const x = fp[i * 3] - cx, z = fp[i * 3 + 2] - cz, y = (top + 0.045 - fp[i * 3 + 1]) / LY;
    if (y < 0 || Math.abs(x) > 0.3) continue;
    const r = Math.hypot(x, z) || 1e-6, a = (Math.atan2(x, z) / (2 * Math.PI) + 1) * LA, a0 = Math.floor(a), fa = a - a0;
    if (y > 5 && r < 0.055) drop[i] = 1; // the ends of the tail that the drape pulled in between the legs
    const yy = Math.max(0, y - 0.045 / LY), y0 = Math.min(NY - 1, Math.floor(yy)), y1 = Math.min(NY - 1, y0 + 1), fy = Math.min(1, yy - y0);
    const row = (q) => R[q * LA + (a0 % LA)] * (1 - fa) + R[q * LA + ((a0 + 1) % LA)] * fa;
    const want = row(y0) * (1 - fy) + row(y1) * fy + gap * Math.min(1, 0.5 + y * 0.2);
    if (r < want && r > 0.055) { const k = 1 + (want / r - 1) * sstep(0, z < 0 ? 4.5 : 1.8, y); fp[i * 3] = cx + x * k; fp[i * 3 + 2] = cz + z * k; }
    else if (r > want + 0.01 && Math.abs(x) < 0.24) { const k = 1 + ((want + 0.01 + (r - want - 0.01) * 0.3) / r - 1) * Math.min(1, y / 3); fp[i * 3] = cx + x * k; fp[i * 3 + 2] = cz + z * k; } // and does not stand off like a shelf
    // and it moves with the cloth beneath, blended in over the first centimetres below the waistband
    const m = Math.min(1, y / 4) * 0.95, w0 = under.WS[y0 * LA + (a0 % LA)], w1 = under.WS[y0 * LA + ((a0 + 1) % LA)];
    if (!w0.length || !w1.length) continue;
    acc.clear();
    for (let q = 0; q < 4; q++) acc.set(si[i * 4 + q], (acc.get(si[i * 4 + q]) || 0) + sw[i * 4 + q] * (1 - m));
    for (const [b, v] of w0) acc.set(b, (acc.get(b) || 0) + v * m * (1 - fa));
    for (const [b, v] of w1) acc.set(b, (acc.get(b) || 0) + v * m * fa);
    const top4 = [...acc].sort((p, q) => q[1] - p[1]).slice(0, 4), tot = top4.reduce((s, e) => s + e[1], 0) || 1;
    for (let q = 0; q < 4; q++) { si[i * 4 + q] = top4[q] ? top4[q][0] : 0; sw[i * 4 + q] = top4[q] ? (top4[q][1] / tot) * 255 : 0; }
  }
  // between the chest and the hips a loose shirt falls straight, it does not follow the waist
  const H = 0.25, D = 0.17, chest = new Float32Array(LA), hip = new Float32Array(LA);
  const wrap = (a) => ((a % LA) + LA) % LA, bin = (x, z) => (Math.atan2(x, z) / (2 * Math.PI) + 1) * LA;
  for (let i = 0; i < px.nv; i++) {
    const x = fp[i * 3] - cx, z = fp[i * 3 + 2] - cz, y = fp[i * 3 + 1] - top;
    if (y > H - 0.04 && y < H + 0.04 && Math.abs(x) < 0.19) { const a = wrap(Math.round(bin(x, z))); chest[a] = Math.max(chest[a], Math.hypot(x, z)); }
  }
  for (let q = 0; q < 8; q++) for (let a = 0; a < LA; a++) if (!chest[a]) chest[a] = Math.max(chest[wrap(a + 1)], chest[wrap(a - 1)]) * 0.99;
  for (let a = 0; a < LA; a++) for (let q = 0; q < 9; q++) hip[a] = Math.max(hip[a], R[q * LA + a]);
  for (const F of [chest, hip]) for (let q = 0; q < 3; q++) { const o = F.slice(); for (let a = 0; a < LA; a++) F[a] = (o[wrap(a - 1)] + 2 * o[a] + o[wrap(a + 1)]) / 4; }
  for (let i = 0; i < px.nv; i++) {
    const x = fp[i * 3] - cx, z = fp[i * 3 + 2] - cz, u = Math.max(0, (fp[i * 3 + 1] - top + D) / (H + D)), r = Math.hypot(x, z);
    if (u >= 1 || r < 0.055 || r > 0.26 || Math.abs(x) > 0.24) continue;
    const a = bin(x, z), a0 = Math.floor(a), f = a - a0, at = (F) => F[wrap(a0)] * (1 - f) + F[wrap(a0 + 1)] * f;
    const want = (at(hip) + gap) * (1 - u) + Math.min(at(chest), at(hip) * 1.12) * u, w = Math.min(1, (1 - u) / 0.35);
    if (r < want) { const k = 1 + (want / r - 1) * w * w * (3 - 2 * w) * 0.92; fp[i * 3] = cx + x * k; fp[i * 3 + 2] = cz + z * k; }
  }
  under.si = si; under.sw = sw;
  evenHem(fp, px, cx, cz, top);
  // where its hem hangs, all around: what the bottom garment has above that is never seen
  const hem = (under.hem = new Float32Array(LA).fill(9));
  for (let i = 0; i < px.nv; i++) {
    const x = fp[i * 3] - cx, z = fp[i * 3 + 2] - cz;
    if (!drop[i] && Math.abs(x) < 0.24 && fp[i * 3 + 1] < top + 0.02) { const a = wrap(Math.round(bin(x, z))); hem[a] = Math.min(hem[a], fp[i * 3 + 1]); }
  }
  for (let q = 0; q < 6; q++) { const o = hem.slice(); for (let a = 0; a < LA; a++) hem[a] = o[a] < 8 ? Math.max(o[a], Math.min(o[wrap(a - 1)], o[wrap(a + 1)]) - 0.03) : Math.min(o[wrap(a - 1)], o[wrap(a + 1)]); }
  return drop;
}
const _tk = [0, 0, 0], _tn = [0, 0, 0];
/** body points a garment lies on, a few rows in from its openings: skin there only ever shows by coming through the cloth */
function wornOver(px, d) {
  if (px.cover) return px.cover;
  const n = d.nb, bt = d.body.base;
  if (!d.ring) {
    const at = Array.from({ length: n }, () => new Set());
    for (let t = 0; t < bt.length; t += 3) for (let k = 0; k < 3; k++) at[bt[t + k]].add(bt[t + ((k + 1) % 3)]).add(bt[t + ((k + 2) % 3)]);
    d.ring = at.map((s) => [...s]);
  }
  let c = new Uint8Array(n);
  for (let i = 0; i < px.nv * 3; i++) if (px.bwd[i] > 0.05) c[px.bi[i]] = 1;
  const pass = (v, f) => { const o = c.slice(); for (let i = 0; i < n; i++) if (c[i] !== v && d.ring[i].some((j) => c[j] === v) && (!f || f(i))) o[i] = v; c = o; };
  for (let q = 0; q < 3; q++) pass(1);
  for (let q = 0; q < 5; q++) pass(0);
  for (let q = 0; q < 3; q++) pass(0, (i) => Math.abs(d.b0[i * 3]) > 0.17); // one looks further into a sleeve
  return (px.cover = c);
}
const keepTri3 = (drop, a, b, c) => !drop || drop[a] + drop[b] + drop[c] < 2;
const isShell = (key) => /^shell_/.test(key || '');
/** weights stored in 255 steps add up to 254 .. 256: that is 5 mm at the height of the chest, and frayed every hem */
function whole(w) {
  for (let i = 0; i < w.length; i += 4) { const s = w[i] + w[i + 1] + w[i + 2] + w[i + 3]; if (s > 0) for (let k = 0; k < 4; k++) w[i + k] /= s; }
  return w;
}
const isGarment = (key) => /^gar_/.test(key || '');
/** body normals on the base vertices (area-weighted face sums, unnormalised) */
function baseNormals(P) {
  const d = dec();
  const acc = new Float32Array(d.nb * 3);
  const bt = d.body.base;
  for (let t = 0; t < bt.length; t += 3) {
    const a = bt[t], b = bt[t + 1], c = bt[t + 2];
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
    const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const v of [a, b, c]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
  }
  return acc;
}

/** normals of a fitted part; garments carry the normals of the dense smooth cloth they were reduced from (the relief map is baked against them) */
function clothNormals(fp, px) {
  const nn = normalsOf(fp, px.trisA, px.weld, px.nv), M = px.nrmA;
  if (!M) return nn;
  const r = (px.restN ||= normalsOf((px.rest ||= fitProxy(px, dec().b0)), px.trisA, px.weld, px.nv));
  for (let i = 0; i < px.nv * 3; i += 3) {
    let l = 0;
    for (let k = 0; k < 3; k++) { nn[i + k] += M[i + k] / 30000 - r[i + k]; l += nn[i + k] ** 2; }
    l = Math.sqrt(l) || 1;
    for (let k = 0; k < 3; k++) nn[i + k] /= l;
  }
  return nn;
}
/** smooth normals (averaged across uv seams through the weld map) */
function normalsOf(pos, tris, weld, nWeld) {
  const acc = new Float32Array(nWeld * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const e1x = pos[b * 3] - ax, e1y = pos[b * 3 + 1] - ay, e1z = pos[b * 3 + 2] - az;
    const e2x = pos[c * 3] - ax, e2y = pos[c * 3 + 1] - ay, e2z = pos[c * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const v of [a, b, c]) {
      const w = weld ? weld[v] : v;
      acc[w * 3] += nx; acc[w * 3 + 1] += ny; acc[w * 3 + 2] += nz;
    }
  }
  const n = pos.length / 3;
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const w = weld ? weld[v] : v;
    const x = acc[w * 3], y = acc[w * 3 + 1], z = acc[w * 3 + 2];
    const l = Math.hypot(x, y, z) || 1;
    out[v * 3] = x / l; out[v * 3 + 1] = y / l; out[v * 3 + 2] = z / l;
  }
  return out;
}

// ------------------------------------------------------------------------------------ hands
/**
 * The scanned hands: moves the person's hand vertices in P onto the scan's shape (scaled to their own hand)
 * and returns both hands as extra geometry on the hand atlas. fine = one subdivision level (first person).
 */
function buildHands(P, J, recipe) {
  const d = dec(), H = HANDS.d, M = HANDS.meta, names = MH.meta.bones.names;
  const level = recipe.fineHands ? 1 : 0;
  const out = [];
  const jl = (n, arrJ, i) => { const k = (i ?? names.indexOf(n)) * 3; return [arrJ[k], arrJ[k + 1], arrJ[k + 2]]; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const refLen = dist(jl(0, H.joints, M.bones.indexOf('hand_l')), jl(0, H.joints, M.bones.indexOf('middle_03_l')));
  for (const s of ['l', 'r']) {
    const base = s === 'l' ? H.baseL : H.baseR, mirror = s === 'r';
    const size = dist(jl('hand_' + s, J), jl('middle_03_' + s, J)) / refLen;
    // the scan is a grown man's hand: women keep more of their own slimmer shape, children most of it
    const k = size * (size < 0.82 ? 0.45 : recipe.sex === 'f' ? 0.62 : 0.95);
    const pos = handPositions((i, a) => P[base[i] * 3 + a], k, level, mirror);
    for (let i = 0; i < M.n0; i++) for (let a = 0; a < 3; a++) P[base[i] * 3 + a] = pos[i * 3 + a];
    out.push({ side: s, mirror, level, base, pos, nor: handNormals(pos, level, mirror), tris: level ? H.tris1 : H.tris0, nr: level ? M.nr1 : M.nr0, parent: s === 'l' ? H.triL : H.triR });
  }
  // the ring where hand and body meet shares the body's normals (no shading line around the forearm)
  const inHand = new Set([...H.triL, ...H.triR]);
  const rim = new Uint8Array(d.nb);
  const bt = d.body.base;
  for (let t = 0; t < bt.length / 3; t++) if (!inHand.has(t)) for (let k = 0; k < 3; k++) rim[bt[t * 3 + k]] = 1;
  return { hands: out, inHand, rim };
}
function handSkin(d, base, w, ids, wts) {
  // skin weights of a welded hand vertex (a midpoint averages its two ends, top 4 kept)
  const { n0 } = HANDS.meta, { pairs } = HANDS.d;
  const src = w < n0 ? [base[w]] : [base[pairs[(w - n0) * 2]], base[pairs[(w - n0) * 2 + 1]]];
  const acc = new Map();
  for (const b of src) for (let k = 0; k < 4; k++) { const v = d.skinW[b * 4 + k]; if (v) acc.set(d.skinI[b * 4 + k], (acc.get(d.skinI[b * 4 + k]) || 0) + v); }
  const top = [...acc.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const tot = top.reduce((s, e) => s + e[1], 0) || 1;
  for (let k = 0; k < 4; k++) { ids[k] = top[k] ? top[k][0] : 0; wts[k] = top[k] ? top[k][1] / tot : 0; }
}

// garment slots: 0 top cloth, 1 second cloth, 2 bottom cloth, 3 buttons; + 4 x relief layer
const BOTTOMS = /^gar_(trousers|shorts|sarong|skirt|gown)$/;
function garmentAux(px, i, v, aux, amask) {
  for (let k = 0; k < 2; k++) aux[v * 4 + k] = px.auxA[i * 4 + k] / 8000;
  aux[v * 4 + 2] = px.auxA[i * 4 + 2] / 30000;
  aux[v * 4 + 3] = px.auxA[i * 4 + 3] / 30000;
  const s = px.slotA[i];
  amask[v] = (s === 0 && px.bottom ? 2 : s) + 4 * px.layer;
}

// ------------------------------------------------------------------------------------ build
const personCache = new Map();

/**
 * Build (or fetch from cache) a person. recipe: { key, bodies:[[name,w]], face:{axis:v}, sex, hair, brows,
 * lashes, shells:[keys], veil:bool, uvRects }. Returns { key, P, J, t-ish data, geo, eyeGeo, morphTex, ... }.
 */
export function buildPerson(recipe) {
  const cached = personCache.get(recipe.key);
  if (cached) { cached.refs++; return cached; }
  const d = dec();
  const P = positions(recipe);
  const J = jointsOf(recipe);
  reshape(P, recipe, J);
  const HD = HANDS.ready ? buildHands(P, J, recipe) : null;
  const chan = channels();
  const rects = MH.tex?.rects || {};
  // body normals on the base vertices (all body triangles, hidden ones included)
  const baseN = (() => {
    const acc = new Float32Array(d.nb * 3);
    const bt = d.body.base;
    for (let t = 0; t < bt.length; t += 3) {
      const a = bt[t], b = bt[t + 1], c = bt[t + 2];
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      for (const v of [a, b, c]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
    }
    return acc;
  })();
  // ---- parts to merge
  const parts = [];
  const hide = new Set();
  let lm0 = 0;
  for (let i = 1; i < P.length; i += 3) lm0 = Math.max(lm0, P[i]);
  const under = recipe.tucked ? null : underOf(recipe.shells, P, baseN), topKey = under && (recipe.shells || []).find((k) => isGarment(k) && !proxyData(k)?.bottom);
  const over = topKey ? fitGarment(topKey, P, baseN) : null, overDrop = over ? layerOver(over, proxyData(topKey), under) : null;
  for (const key of recipe.shells || []) {
    const px = proxyData(key);
    if (!px) continue;
    parts.push({ key, px, part: px.part });
    // (a shin under a long hem stays whole up to the knee: the heel comes out behind at each step)
    if (px.hideA) for (const t of px.hideA) if (!/sarong|gown|robe/.test(key) || P[d.body.base[t * 3] * 3 + 1] > lm0 * 0.27) hide.add(t);
    if (isGarment(key) && !/sarong|skirt|gown|sabai|robe/.test(key)) { const c = wornOver(px, d), bt = d.body.base; for (let t = 0; t < bt.length / 3; t++) if (c[bt[t * 3]] && c[bt[t * 3 + 1]] && c[bt[t * 3 + 2]]) hide.add(t); }
  }
  const headParts = [];
  if (recipe.hair && proxyData('hair_' + recipe.hair)) headParts.push({ key: 'hair_' + recipe.hair, px: proxyData('hair_' + recipe.hair), part: PART.hair });
  if (recipe.lashes && proxyData('lashes_' + recipe.lashes)) headParts.push({ key: 'lashes_' + recipe.lashes, px: proxyData('lashes_' + recipe.lashes), part: PART.lashes, rect: rects['lashes_' + recipe.lashes] });
  if (recipe.veil && proxyData('hair_veil')) headParts.push({ key: 'hair_veil', px: proxyData('hair_veil'), part: PART.veil });
  // teeth + tongue go LAST in the index buffer: a closed or distant mouth draws [0, mouthStart) only
  if (proxyData('teeth')) headParts.push({ key: 'teeth', px: proxyData('teeth'), part: PART.teeth, rect: rects.teeth, mouth: true });
  if (proxyData('tongue')) headParts.push({ key: 'tongue', px: proxyData('tongue'), part: PART.tongue, rect: rects.tongue, mouth: true });
  parts.push(...headParts);
  // ---- body
  const B = d.body;
  const nbv = B.rv.length;
  const ntri = B.tris.length / 3;
  // no thigh or hip skin under a skirt: a corner of it can come through a moving fold
  const sk = parts.find((p) => /^gar_(sarong|skirt|gown)$/.test(p.key));
  if (sk) {
    const f = fitProxy(sk.px, P); let y1 = -9, y0 = -9;
    for (let i = 1; i < f.length; i += 3) y1 = Math.max(y1, f[i]);
    for (let i = 1; i < P.length; i += 3) y0 = Math.max(y0, P[i]);
    const at = (i) => { const v = B.rv[B.tris[i]] * 3; return P[v + 1] < y1 - 0.03 && P[v + 1] > y0 * 0.3 && Math.abs(P[v]) < 0.24; };
    for (let t = 0; t < ntri; t++) if (at(t * 3) && at(t * 3 + 1) && at(t * 3 + 2)) hide.add(t);
  }
  const belt = recipe.tucked ? beltOf(recipe.shells, P, baseN) : null;
  // nor any round the waist of a tucked top, which covers it above the band as the band does below
  if (belt && (recipe.shells || []).some((k) => isGarment(k) && !proxyData(k)?.bottom)) {
    const at = (i) => { const v = B.rv[B.tris[i]] * 3; const h = P[v + 1] - belt(P[v], P[v + 2]); return h < 0.11 && h > -0.17 && Math.abs(P[v]) < 0.22; }; // (a hand's width: the drawn triangles are large)
    for (let t = 0; t < ntri; t++) if (at(t * 3) && at(t * 3 + 1) && at(t * 3 + 2)) hide.add(t);
  }
  // no skin where the trousers were cut away under the shirt
  if (over) {
    const cov = coveredBottom(P, { nv: P.length / 3 }, under), y1 = under.top + 0.01, at = (i) => { const v = B.rv[B.tris[i]]; return cov[v] && P[v * 3 + 1] < y1 && Math.abs(P[v * 3]) < 0.24; };
    for (let t = 0; t < ntri; t++) if (at(t * 3) && at(t * 3 + 1) && at(t * 3 + 2)) hide.add(t);
  }
  // drawn are the reduced lists (tools/characters/lod): a corner goes when all the dense skin around it is hidden
  const under0 = new Uint8Array(d.nb).fill(1), bt = d.body.base;
  for (let t = 0; t < ntri; t++) if (!hide.has(t)) for (let k = 0; k < 3; k++) under0[bt[t * 3 + k]] = 0;
  let total = nbv + (recipe.severed ? STUMP : 0);
  for (const p of parts) total += p.px.nv;
  if (HD) for (const h of HD.hands) total += h.nr;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const si = new Uint16Array(total * 4), swt = new Float32Array(total * 4);
  const apart = new Float32Array(total), amask = new Float32Array(total), amorph = new Float32Array(total).fill(-1);
  const aux = new Float32Array(total * 4); // head: map coordinates + 1; garments: weave coordinates (m), looseness, angle
  const index = [], far = [];
  // morph rows: collected per vertex (20 channels)
  const rows = [];
  const morphOf = (getDelta, vi) => {
    let any = false;
    const row = new Float32Array(NCH * 3);
    for (let c = 0; c < NCH; c++) {
      const dl = getDelta(chan[c]);
      row[c * 3] = dl[0]; row[c * 3 + 1] = dl[1]; row[c * 3 + 2] = dl[2];
      if (Math.abs(dl[0]) + Math.abs(dl[1]) + Math.abs(dl[2]) > 6e-5) any = true;
    }
    if (any) { amorph[vi] = rows.length; rows.push(row); }
  };
  const tmp = [0, 0, 0];
  for (let i = 0; i < nbv; i++) {
    const b = B.rv[i];
    pos[i * 3] = P[b * 3]; pos[i * 3 + 1] = P[b * 3 + 1]; pos[i * 3 + 2] = P[b * 3 + 2];
    const nx = baseN[b * 3], ny = baseN[b * 3 + 1], nz = baseN[b * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
    uv[i * 2] = B.uv[i * 2]; uv[i * 2 + 1] = B.uv[i * 2 + 1];
    if (B.uvh && B.uvh[i * 2] < 65535) { aux[i * 4] = 1 + B.uvh[i * 2] / 60000; aux[i * 4 + 1] = 1 + B.uvh[i * 2 + 1] / 60000; }
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = d.skinI[b * 4 + k]; swt[i * 4 + k] = d.skinW[b * 4 + k] / 255; }
    apart[i] = 0;
    amask[i] = d.mask[b];
    morphOf((ch) => { tmp[0] = ch[b * 3]; tmp[1] = ch[b * 3 + 1]; tmp[2] = ch[b * 3 + 2]; return tmp; }, i);
  }
  for (const [T, to] of [[B.triN || B.tris, index], [B.triF || B.tris, far]]) for (let t = 0; t < T.length; t += 3) if (!(under0[B.rv[T[t]]] && under0[B.rv[T[t + 1]]] && under0[B.rv[T[t + 2]]])) to.push(T[t], T[t + 1], T[t + 2]);
  let base = nbv;
  // ---- scanned hands (own uvs on the hand atlas, flagged in the vertex mask)
  if (HD) {
    const H = HANDS.d, ids = [0, 0, 0, 0], wts = [0, 0, 0, 0], n0 = HANDS.meta.n0;
    for (const h of HD.hands) {
      for (let i = 0; i < h.nr; i++) {
        const v = base + i, w = H.weld[i];
        const a = w < n0 ? w : H.pairs[(w - n0) * 2], b = w < n0 ? w : H.pairs[(w - n0) * 2 + 1];
        for (let k = 0; k < 3; k++) pos[v * 3 + k] = h.pos[w * 3 + k];
        const ba = h.base[a] * 3, bb = h.base[b] * 3;
        let nx = h.nor[w * 3], ny = h.nor[w * 3 + 1], nz = h.nor[w * 3 + 2];
        if (HD.rim[h.base[a]] && HD.rim[h.base[b]]) {
          nx = baseN[ba] + baseN[bb]; ny = baseN[ba + 1] + baseN[bb + 1]; nz = baseN[ba + 2] + baseN[bb + 2];
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
        }
        nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
        uv[v * 2] = H.uvf[i * 2]; uv[v * 2 + 1] = H.uvf[i * 2 + 1];
        handSkin(d, h.base, w, ids, wts);
        for (let k = 0; k < 4; k++) { si[v * 4 + k] = ids[k]; swt[v * 4 + k] = wts[k]; }
        amask[v] = HAND_FLAG + (d.mask[h.base[a]] & d.mask[h.base[b]] & 8);
      }
      const gone = (i) => { const w = H.weld[i]; return w < n0 ? under0[h.base[w]] : under0[h.base[H.pairs[(w - n0) * 2]]] && under0[h.base[H.pairs[(w - n0) * 2 + 1]]]; };
      const hl = d.hands[h.level] || { triN: h.tris, triF: h.tris };
      for (const [T, to] of [[hl.triN, index], [hl.triF, far]]) for (let t = 0; t < T.length; t += 3) {
        if (gone(T[t]) && gone(T[t + 1]) && gone(T[t + 2])) continue;
        const a = T[t] + base, b = T[t + 1] + base, c = T[t + 2] + base;
        if (h.mirror) to.push(a, c, b); else to.push(a, b, c);
      }
      base += h.nr;
    }
  }
  // ---- proxies
  const eyeFit = (() => { const px = proxyData('eyes'); return px ? { px, p: fitProxy(px, P) } : null; })();
  let mouthStart = -1;
  const shellFirst = base;
  for (const pt of parts) {
    const px = pt.px;
    if (pt.mouth && mouthStart < 0) mouthStart = index.length;
    const fp = pt.key === topKey ? over : belt?.key === pt.key ? belt.fp : isGarment(pt.key) ? fitGarment(pt.key, P, baseN) : pt.part === PART.hair ? fitHair(px, P, baseN) : fitProxy(px, P);
    if (isShell(pt.key)) enforceGap(fp, px, P, baseN, CLOTH_GAP);
    let drop = belt && isGarment(pt.key) && !px.bottom ? tuckTop(fp, px, P, baseN, belt) : null;
    if (pt.key === topKey) drop = overDrop;
    if (under?.hem && px.bottom && !recipe.fineHands) drop = coveredBottom(fp, px, under); // (Ton sees his own lap)
    const psi = pt.key === topKey && under.si ? under.si : px.si, psw = pt.key === topKey && under.sw ? under.sw : px.sw;
    const nn = clothNormals(fp, px);
    if (pt.part === PART.hair) hairNormals(fp, nn, P);
    const rect = pt.rect;
    for (let i = 0; i < px.nv; i++) {
      const v = base + i;
      pos[v * 3] = fp[i * 3]; pos[v * 3 + 1] = fp[i * 3 + 1]; pos[v * 3 + 2] = fp[i * 3 + 2];
      nor[v * 3] = nn[i * 3]; nor[v * 3 + 1] = nn[i * 3 + 1]; nor[v * 3 + 2] = nn[i * 3 + 2];
      let u = px.uvd[i * 2], w = px.uvd[i * 2 + 1];
      if (rect) { u = rect[0] + u * (rect[2] - rect[0]); w = rect[1] + w * (rect[3] - rect[1]); }
      uv[v * 2] = u; uv[v * 2 + 1] = w;
      for (let k = 0; k < 4; k++) { si[v * 4 + k] = psi[i * 4 + k]; swt[v * 4 + k] = psw[i * 4 + k] / 255; }
      apart[v] = pt.part;
      if (px.auxA) garmentAux(px, i, v, aux, amask);
      // morph deltas through the binding (head proxies and shells near the face / neck)
      const a = px.bi[i * 3], b = px.bi[i * 3 + 1], c = px.bi[i * 3 + 2];
      const wa = px.bwd[i * 3], wb = px.bwd[i * 3 + 1], wc = px.bwd[i * 3 + 2];
      morphOf((ch) => {
        tmp[0] = ch[a * 3] * wa + ch[b * 3] * wb + ch[c * 3] * wc;
        tmp[1] = ch[a * 3 + 1] * wa + ch[b * 3 + 1] * wb + ch[c * 3 + 1] * wc;
        tmp[2] = ch[a * 3 + 2] * wa + ch[b * 3 + 2] * wb + ch[c * 3 + 2] * wc;
        return tmp;
      }, v);
    }
    for (const [tr, to] of [[px.triN, index], [px.triF, far]]) for (let k = 0; k < tr.length; k += 3) if (keepTri3(drop, tr[k], tr[k + 1], tr[k + 2])) to.push(tr[k] + base, tr[k + 1] + base, tr[k + 2] + base);
    base += px.nv;
  }
  weldClothNormals(pos, nor, apart, shellFirst, base);
  if (recipe.severed) mouthStart = severHead({ index, pos, nor, uv, si, swt, apart, amask, amorph, nbv, base, rv: B.rv, y: J[MH.meta.bones.names.indexOf('neck_01') * 3 + 1], rect: rects.tongue });
  if (recipe.severed) far.splice(0, far.length, ...index);
  // ---- only the drawn vertices are kept, near and far share them
  const slot = new Int32Array(total).fill(-1), kept = [];
  for (const L of [index, far]) for (let i = 0; i < L.length; i++) { const v = L[i]; if (slot[v] < 0) { slot[v] = kept.length; kept.push(v); } L[i] = slot[v]; }
  const nk = kept.length, pack = (a, k, T = Float32Array) => { const o = new T(nk * k); for (let i = 0; i < nk; i++) for (let j = 0, v = kept[i] * k; j < k; j++) o[i * k + j] = a[v + j]; return o; };
  const K = { pos: pack(pos, 3), aux: pack(aux, 4), apart: pack(apart, 1), amask: pack(amask, 1), amorph: pack(amorph, 1) };
  { // the morph rows of dropped vertices go too
    const r2 = [];
    for (let i = 0; i < nk; i++) if (K.amorph[i] >= 0) { r2.push(rows[K.amorph[i]]); K.amorph[i] = r2.length - 1; }
    rows.splice(0, rows.length, ...r2);
  }
  const geo = new THREE.BufferGeometry(), Ix = nk > 65535 ? THREE.Uint32BufferAttribute : THREE.Uint16BufferAttribute;
  geo.setAttribute('position', new THREE.BufferAttribute(K.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(pack(nor, 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(pack(uv, 2), 2));
  geo.setAttribute('aux', new THREE.BufferAttribute(K.aux, 4));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(pack(si, 4, Uint8Array), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(whole(pack(swt, 4)), 4));
  geo.setAttribute('apart', new THREE.BufferAttribute(K.apart, 1));
  geo.setAttribute('amask', new THREE.BufferAttribute(K.amask, 1));
  geo.setAttribute('amorph', new THREE.BufferAttribute(K.amorph, 1));
  geo.setIndex(new Ix(index, 1));
  geo.userData.tris = index.length / 3;
  geo.userData.far = new Ix(far, 1);
  if (HD) { let x0 = 9, x1 = 0; for (const t of HD.inHand) for (let k = 0; k < 3; k++) { const v = bt[t * 3 + k]; if (HD.rim[v]) { const x = Math.abs(P[v * 3]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); } } geo.userData.rim = [x0, x1]; } // where the scanned hand joins the arm
  geo.userData.mouthStart = mouthStart < 0 ? index.length : mouthStart;
  // ---- morph texture
  let morphTex = null;
  if (rows.length) {
    const texels = rows.length * NCH;
    const H = Math.ceil(texels / MORPH_TEX_W);
    const data = new Uint16Array(MORPH_TEX_W * H * 4), hf = THREE.DataUtils.toHalfFloat;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < NCH; c++) {
        const k = (r * NCH + c) * 4;
        for (let j = 0; j < 3; j++) if (row[c * 3 + j]) data[k + j] = hf(row[c * 3 + j]);
      }
    }
    morphTex = new THREE.DataTexture(data, MORPH_TEX_W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    morphTex.minFilter = morphTex.magFilter = THREE.NearestFilter;
    morphTex.generateMipmaps = false;
    morphTex.needsUpdate = true;
  }
  // ---- eyes (separate draw: glossy material, eye bones)
  let eyeGeo = null, eyeCenters = null, eyeRadius = 0.0118;
  if (eyeFit) {
    const px = eyeFit.px, fp = eyeFit.p;
    const n = px.nv;
    // eyeball centres: the MakeHuman eyeball is a front cap (about 30 mm wide, 22 mm deep), so its
    // bounding-box centre sits ~4.5 mm IN FRONT of the true centre; rotating about it swung the cornea
    // on a lever (sclera sliding out of the lids, eyes poking or sinking). Fit the sphere instead, on
    // the back of the ball (the cornea bulge excluded), and turn about its real centre.
    const bl = new THREE.Box3(), br = new THREE.Box3(), _p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      _p.set(fp[i * 3], fp[i * 3 + 1], fp[i * 3 + 2]);
      (_p.x >= 0 ? bl : br).expandByPoint(_p);
    }
    const fitSphere = (box, side) => {
      if (box.isEmpty()) return null;
      const r0 = (box.max.x - box.min.x) / 2;
      const c = new THREE.Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z + r0);
      const zCut = (box.min.z + box.max.z) / 2 + r0 * 0.4;
      const idx = [];
      for (let i = 0; i < n; i++) if (Math.sign(fp[i * 3]) === side && fp[i * 3 + 2] < zCut) idx.push(i);
      if (idx.length < 16) return { c, r: r0 };
      let R = r0;
      for (let it = 0; it < 24; it++) {
        let sr = 0;
        for (const i of idx) sr += Math.hypot(fp[i * 3] - c.x, fp[i * 3 + 1] - c.y, fp[i * 3 + 2] - c.z);
        R = sr / idx.length;
        let sx = 0, sy = 0, sz = 0;
        for (const i of idx) {
          const dx = fp[i * 3] - c.x, dy = fp[i * 3 + 1] - c.y, dz = fp[i * 3 + 2] - c.z;
          const d = Math.hypot(dx, dy, dz) || 1;
          sx += fp[i * 3] - (dx / d) * R; sy += fp[i * 3 + 1] - (dy / d) * R; sz += fp[i * 3 + 2] - (dz / d) * R;
        }
        c.set(sx / idx.length, sy / idx.length, sz / idx.length);
      }
      return { c, r: R };
    };
    const sl = fitSphere(bl, 1), sr = fitSphere(br, -1);
    eyeCenters = [sl ? sl.c : new THREE.Vector3(0.032, 0, 0), sr ? sr.c : new THREE.Vector3(-0.032, 0, 0)];
    if (sl) eyeRadius = sl.r;
    // The MakeHuman eye is two shells: a clear cornea lens over the whole ball (its uv sits on a plain swatch
    // in the corner of the map) and the painted ball with the iris behind it. Drawn opaque, the lens hid the
    // iris and left every eye blank, so its triangles go; the ball is eased up to where the lens met the lids.
    const lens = (i) => Math.hypot(px.uvd[i * 2] - 0.935, px.uvd[i * 2 + 1] - 0.067) < 0.085;
    const ballTris = [];
    const eT = px.triN;
    for (let t = 0; t < eT.length; t += 3) if (!(lens(eT[t]) && lens(eT[t + 1]) && lens(eT[t + 2]))) ballTris.push(eT[t], eT[t + 1], eT[t + 2]);
    const eyeNor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = fp[i * 3] >= 0 ? eyeCenters[0] : eyeCenters[1];
      for (const [k, ck] of [[0, c.x], [1, c.y], [2, c.z]]) fp[i * 3 + k] = ck + (fp[i * 3 + k] - ck) * 1.006;
      // smooth wet surface: the ball's own sphere, and over the iris the steeper bulge of the cornea
      _p.set(fp[i * 3] - c.x, fp[i * 3 + 1] - c.y, fp[i * 3 + 2] - c.z);
      const ax = Math.hypot(_p.x, _p.y) / eyeRadius, bulge = _p.z > 0 ? 1 - Math.min(1, Math.max(0, (ax - 0.36) / 0.16)) : 0;
      _p.z -= eyeRadius * 0.42 * bulge * bulge * (3 - 2 * bulge);
      _p.normalize().toArray(eyeNor, i * 3);
    }
    eyeGeo = new THREE.BufferGeometry();
    const uvE = new Float32Array(n * 2);
    for (let i = 0; i < n * 2; i++) uvE[i] = px.uvd[i];
    eyeGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    eyeGeo.setAttribute('normal', new THREE.BufferAttribute(eyeNor, 3));
    eyeGeo.setAttribute('uv', new THREE.BufferAttribute(uvE, 2));
    eyeGeo.setIndex(new THREE.BufferAttribute(Uint16Array.from(ballTris), 1));
    if (px.triF !== px.trisA) eyeGeo.userData.far = new THREE.BufferAttribute(Uint16Array.from(px.triF), 1);
    eyeGeo.userData.side = Float32Array.from({ length: n }, (_, i) => (fp[i * 3] >= 0 ? 1 : -1));
  }
  // loose hems (cloth.js): the lowest loose vertex in each of 8 directions, for the top and the bottom garment
  const hems = [null, null];
  for (let i = 0; i < nk; i++) {
    if (K.apart[i] !== PART.garment || K.aux[i * 4 + 2] < 0.12) continue;
    const g = K.amask[i] % 4 === 2 ? 1 : 0, a = Math.round(K.aux[i * 4 + 3] * 8) % 8;
    const h = (hems[g] ||= new Array(8).fill(-1));
    if (h[a] < 0 || K.aux[i * 4 + 2] > K.aux[h[a] * 4 + 2]) h[a] = i;
  }
  const L = MH.meta.landmarks;
  const lm = {};
  for (const [k, v] of Object.entries(L)) lm[k] = new THREE.Vector3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  let hipHalf = 0; // how far a loose top stands out at the hips
  if (over) for (let i = 0; i < over.length; i += 3) if (Math.abs(over[i]) < 0.26 && over[i + 1] < under.top + 0.12) hipHalf = Math.max(hipHalf, Math.abs(over[i]));
  const person = { hipHalf, key: recipe.key, recipe, P, J, geo, eyeGeo, eyeCenters, eyeRadius, morphTex, lm, hems, refs: 1, lo: null, bodyGeo: null, noMouth: null };
  personCache.set(recipe.key, person);
  return person;
}

export function releasePerson(person) {
  if (!person) return;
  if (--person.refs > 0) return;
  person.geo.dispose();
  person.noMouth?.dispose();
  person.eyeGeo?.dispose();
  person.lo?.dispose();
  person.eyeGeo?.userData.lo?.dispose();
  person.bodyGeo?.dispose();
  person.morphTex?.dispose();
  personCache.delete(person.key);
}

/**
 * A view of a merged geometry without its trailing mouth range (teeth + tongue): shares every buffer
 * (no extra memory, no re-upload), only the draw range is shorter.
 */
export function noMouthView(geo) {
  const start = geo.userData.mouthStart;
  if (!(start >= 0) || start >= geo.index.count) return geo;
  const g = new THREE.BufferGeometry();
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index);
  g.setDrawRange(0, start);
  g.boundingSphere = geo.boundingSphere;
  g.boundingBox = geo.boundingBox;
  g.userData = { ...geo.userData, tris: start / 3, noMouth: true };
  // (released together with the person: disposing frees the shared GL buffers)
  return g;
}

/** the person's merged geometry without teeth / tongue (closed or distant mouth) */
export function personNoMouth(person) {
  if (!person.noMouth) person.noMouth = noMouthView(person.geo);
  return person.noMouth;
}

/** the far view of a geometry that carries a far index list: same vertices, about a sixth of the triangles */
export function farView(geo) {
  const far = geo?.userData.far;
  if (!far) return geo;
  if (geo.userData.lo) return geo.userData.lo;
  const g = new THREE.BufferGeometry();
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(far);
  g.boundingSphere = geo.boundingSphere;
  g.userData.tris = far.count / 3;
  return (geo.userData.lo = g);
}
/** far LOD of a person (body, clothes and hair) */
export function personLod(person) { return (person.lo ||= farView(person.geo)); }

/** a generated thing (shoes, bag, basket ...) cut down to its baked lists; smooth: normals from the reduced surface */
export function slimThing(geo, key, smooth = false) {
  const L = MH.meta?.things?.[key];
  if (!geo || !L || L.nv !== geo.attributes.position.count) return geo;
  const near = Array.from(arr(L.triN)), far = Array.from(arr(L.triF)), to = new Map(), kept = [];
  for (const l of [near, far]) for (let i = 0; i < l.length; i++) { if (!to.has(l[i])) { to.set(l[i], kept.length); kept.push(l[i]); } l[i] = to.get(l[i]); }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const k = a.itemSize, o = new a.array.constructor(kept.length * k);
    kept.forEach((v, i) => { for (let j = 0; j < k; j++) o[i * k + j] = a.array[v * k + j]; });
    g.setAttribute(name, new THREE.BufferAttribute(o, k, a.normalized));
  }
  g.setIndex(near);
  if (smooth) g.computeVertexNormals();
  g.computeBoundingSphere();
  if (far.length) g.userData.far = new THREE.Uint16BufferAttribute(far, 1);
  geo.dispose();
  return g;
}

/** body-only bind geometry (model space) for the head-surface sampling of headgrid.js */
export function personBodyGeometry(person) {
  if (person.bodyGeo) return person.bodyGeo;
  const d = dec();
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(d.nb * 3);
  pos.set(person.P);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(d.body.base), 1));
  person.bodyGeo = g;
  return g;
}

// ------------------------------------------------------------------------------------ skeleton template
const _q = new THREE.Quaternion();

function computeRestWorld(t) {
  const n = t.names.length;
  t.Gq = new Array(n);
  t.Gp = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = t.parent[i];
    if (p < 0) { t.Gq[i] = t.restQuat[i].clone(); t.Gp[i] = t.restPos[i].clone(); }
    else {
      t.Gq[i] = t.Gq[p].clone().multiply(t.restQuat[i]);
      t.Gp[i] = t.restPos[i].clone().multiply(t.restScale[p]).applyQuaternion(t.Gq[p]).add(t.Gp[p]);
    }
  }
}

const interp = (p, x) => {
  let i = 0;
  while (i < p.length - 2 && x > p[i + 1][0]) i++;
  const [x0, y0] = p[i], [x1, y1] = p[i + 1];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
};

/**
 * Skeleton template for a person (same fields as assets.js templates: names, parent, index, rest TRS,
 * Gp/Gq, boneInverses, eyes, face landmarks, height, yref/yOf, clips, geos.body_hi).
 */
export function personTemplate(person, sharedClipsFn) {
  if (person.t) return person.t;
  const meta = MH.meta;
  const names = meta.bones.names.slice();
  const parent = meta.bones.parent.slice();
  const index = {};
  names.forEach((n, i) => (index[n] = i));
  const gq = meta.bones.gq.map((q) => new THREE.Quaternion(q[0], q[1], q[2], q[3]));
  const gp = names.map((_, i) => new THREE.Vector3(person.J[i * 3], person.J[i * 3 + 1], person.J[i * 3 + 2]));
  const restQuat = [], restPos = [], restScale = [];
  for (let i = 0; i < names.length; i++) {
    const p = parent[i];
    if (p < 0) { restQuat.push(gq[i].clone()); restPos.push(gp[i].clone()); }
    else {
      const inv = gq[p].clone().invert();
      restQuat.push(inv.clone().multiply(gq[i]));
      restPos.push(gp[i].clone().sub(gp[p]).applyQuaternion(inv));
    }
    restScale.push(new THREE.Vector3(1, 1, 1));
  }
  const r = person.recipe;
  const t = { sex: r.sex, id: person.key, isMH: true, names, parent, index, restPos, restQuat, restScale };
  computeRestWorld(t);
  // ---- landmarks
  const lm = person.lm;
  const eyeC = person.eyeCenters || [new THREE.Vector3(0.032, lm.brow.y - 0.02, lm.brow.z - 0.012), new THREE.Vector3(-0.032, lm.brow.y - 0.02, lm.brow.z - 0.012)];
  t.eyeRadius = person.eyeRadius;
  t.eyeCenters = [eyeC[0].clone(), eyeC[1].clone()];
  t.eyes = t.eyeCenters.map((c) => new THREE.Vector3(c.x, c.y, c.z + t.eyeRadius * 0.92));
  t.eyeMid = t.eyes[0].clone().add(t.eyes[1]).multiplyScalar(0.5);
  t.iod = Math.abs(t.eyes[0].x - t.eyes[1].x);
  t.height = lm.top.y;
  t.headTop = t.height - t.Gp[index.Head].y;
  const mouthY = (lm.upperLipEdge.y + lm.lowerLipEdge.y) / 2;
  t.face = {
    eyeSurfaceZ: t.eyes[0].z + 0.0015,
    mouth: new THREE.Vector3(0, mouthY, Math.max(lm.upperLip.z, lm.lowerLip.z)),
    mouthHalfW: Math.abs(lm.mouthL.x - lm.mouthR.x) / 2,
    noseTip: lm.noseTip.clone(),
    chinY: lm.chin.y,
    lipTop: lm.upperLip.y,
    lipBot: lm.lowerLip.y,
    browY: lm.brow.y,
    top: lm.top.clone(),
    profile: [],
  };
  const G = (n) => t.Gp[index[n]];
  t.zpairs = [[G('foot_l').y, 0.075], [G('calf_l').y, 0.48], [G('thigh_l').y, 0.9], [G('spine_01').y, 1.05], [G('spine_03').y, 1.24],
    [G('upperarm_l').y, 1.405], [G('neck_01').y, 1.445], [G('Head').y, 1.555], [t.height, 1.784]];
  const inv = t.zpairs.map(([a, b]) => [b, a]);
  t.yref = (y) => interp(t.zpairs, y);
  t.yOf = (yr) => interp(inv, yr);
  t.headTable = [];
  t.torsoTable = [];
  // ---- helper bones (eyes, hair chains), placed in model space like assets.js
  const head = index.Head;
  const extra = [];
  for (const n of EXTRA_BONES) {
    const par = n === 'hair_2' ? index.hair_1 : n === 'hair_3' ? index.hair_2 : n === 'hairL_2' ? index.hairL_1 : n === 'hairR_2' ? index.hairR_1 : head;
    const i = names.length;
    names.push(n); parent.push(par); index[n] = i; extra.push(i);
    restPos.push(new THREE.Vector3()); restQuat.push(new THREE.Quaternion()); restScale.push(new THREE.Vector3(1, 1, 1));
  }
  computeRestWorld(t);
  const hp = t.Gp[head];
  const place = {
    eye_l: t.eyeCenters[0], eye_r: t.eyeCenters[1],
    hair_1: new THREE.Vector3(0, hp.y + 0.08, hp.z - 0.09), hair_2: new THREE.Vector3(0, hp.y - 0.06, hp.z - 0.12), hair_3: new THREE.Vector3(0, hp.y - 0.22, hp.z - 0.13),
    hairL_1: new THREE.Vector3(0.075, hp.y + 0.04, hp.z - 0.01), hairL_2: new THREE.Vector3(0.09, hp.y - 0.1, hp.z - 0.04),
    hairR_1: new THREE.Vector3(-0.075, hp.y + 0.04, hp.z - 0.01), hairR_2: new THREE.Vector3(-0.09, hp.y - 0.1, hp.z - 0.04),
  };
  for (const i of extra) {
    const wp = place[names[i]];
    const p = parent[i];
    const pq = extra.includes(p) ? new THREE.Quaternion() : t.Gq[p];
    const pp = extra.includes(p) ? place[names[p]] : t.Gp[p];
    restQuat[i].copy(pq).invert();
    restPos[i].copy(wp).sub(pp).applyQuaternion(restQuat[i]);
  }
  computeRestWorld(t);
  t.boneInverses = names.map((_, i) => new THREE.Matrix4().compose(t.Gp[i], t.Gq[i], new THREE.Vector3(1, 1, 1)).invert());
  // ---- eye skinning (eye bones by side)
  if (person.eyeGeo && !person.eyeGeo.attributes.skinIndex) {
    const side = person.eyeGeo.userData.side;
    const n = side.length;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = side[i] > 0 ? index.eye_l : index.eye_r; sw[i * 4] = 1; }
    person.eyeGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    person.eyeGeo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  t.geos = { body_hi: personBodyGeometry(person) };
  t.clips = sharedClipsFn(t);
  void _q;
  person.t = t;
  return t;
}
/** internals for the offline triangle budget (tools/characters/lod/bake.js) */
export const _bake = { dec, proxyData, fitProxy, fitHair, baseNormals, positions, normalsOf, channels };
