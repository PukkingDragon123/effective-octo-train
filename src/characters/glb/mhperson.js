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
    body: { rv: arr(m.body.rv), uv: arr(m.body.uv), uvh: arr(m.body.uvh), tris: arr(m.body.tris), base: arr(m.body.baseTris) },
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
  d.proxies[key] = { ...p, uvd: uv, bi: arr(p.bi), bwd: bw, offd: off, si: arr(p.si), sw: arr(p.sw), weld: arr(p.weld), bottom: BOTTOMS.test(key), trisA: arr(p.tris), auxA: p.aux ? arr(p.aux) : null, slotA: p.slot ? arr(p.slot) : null, hideA: p.hide ? arr(p.hide) : null };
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

/**
 * Clothing shells are separate proxies (top, sleeves, bottoms) whose borders coincide (shoulder seam,
 * waist): each got its own normals, so the seam showed as a shading line. Average the normals of
 * cloth vertices that share a position (0.5 mm grid) across all shells.
 */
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
  return P;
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
function beltOf(keys, P) {
  const key = (keys || []).find((k) => BOTTOMS.test(k)), px = key && proxyData(key);
  if (!px) return null;
  const fp = fitProxy(px, P), y = new Float32Array(24).fill(-1);
  let cx = 0, cz = 0, n = 0, top = -1;
  for (let i = 0; i < px.nv; i++) top = Math.max(top, fp[i * 3 + 1]);
  for (let i = 0; i < px.nv; i++) if (fp[i * 3 + 1] > top - 0.05) { cx += fp[i * 3]; cz += fp[i * 3 + 2]; n++; }
  cx /= n; cz /= n;
  const at = (x, z) => ((Math.round((Math.atan2(x - cx, z - cz) / (2 * Math.PI)) * 24) % 24) + 24) % 24;
  for (let i = 0; i < px.nv; i++) { const a = at(fp[i * 3], fp[i * 3 + 2]); y[a] = Math.max(y[a], fp[i * 3 + 1]); }
  for (let a = 0; a < 24; a++) if (y[a] < top - 0.12) y[a] = Math.max(y[(a + 1) % 24], y[(a + 23) % 24]);
  return (x, z) => y[at(x, z)];
}
/** a tucked top goes in under the waistband: hugs the skin there; what is further down is dropped */
function tuckTop(fp, px, P, N, belt) {
  const drop = new Uint8Array(px.nv);
  for (let i = 0; i < px.nv; i++) {
    if (Math.abs(fp[i * 3]) > 0.3) continue;
    const under = belt(fp[i * 3], fp[i * 3 + 2]) - fp[i * 3 + 1];
    if (under > 0.03) drop[i] = 1;
    const k = Math.min(1, Math.max(0, (under + 0.022) / 0.026));
    if (k <= 0) continue;
    for (let j = 0; j < 3; j++) {
      const a = px.bi[i * 3] * 3 + j, b = px.bi[i * 3 + 1] * 3 + j, c = px.bi[i * 3 + 2] * 3 + j;
      const w0 = px.bwd[i * 3], w1 = px.bwd[i * 3 + 1], w2 = px.bwd[i * 3 + 2];
      const nx = N[a] * w0 + N[b] * w1 + N[c] * w2;
      _tk[j] = P[a] * w0 + P[b] * w1 + P[c] * w2; _tn[j] = nx;
    }
    const l = Math.hypot(_tn[0], _tn[1], _tn[2]) || 1, s = k * k * (3 - 2 * k);
    for (let j = 0; j < 3; j++) fp[i * 3 + j] += (_tk[j] + (_tn[j] / l) * 0.0008 - fp[i * 3 + j]) * s;
  }
  return drop;
}
const _tk = [0, 0, 0], _tn = [0, 0, 0];
const keepTri3 = (drop, a, b, c) => !drop || !(drop[a] && drop[b] && drop[c]);
const isShell = (key) => /^shell_/.test(key || '');
const isGarment = (key) => /^gar_/.test(key || '');
let _cuff = null;
/** clothes ride the forearm, never the hand: a bent wrist must not drag the cuff along and tear it */
function cuffBones() {
  if (!_cuff) {
    const n = MH.meta.bones.names;
    _cuff = n.map((x, i) => { const m = /^(?:hand|thumb|index|middle|ring|pinky)_.*?([lr])$/.exec(x); return m ? n.indexOf('lowerarm_' + m[1]) : i; });
  }
  return _cuff;
}

/** long sleeves open a little toward the hand: the scanned wrists are stouter than the base body's, and a
 *  bent wrist needs room (a tight cuff sank into the skin and came out as shards) */
function flareCuffs(fp, J) {
  const n = MH.meta.bones.names;
  for (const sd of ['l', 'r']) {
    const e = n.indexOf('lowerarm_' + sd) * 3, w = n.indexOf('hand_' + sd) * 3;
    if (e < 0 || w < 0) continue;
    const dx = J[w] - J[e], dy = J[w + 1] - J[e + 1], dz = J[w + 2] - J[e + 2], L = Math.hypot(dx, dy, dz) || 1;
    for (let i = 0; i < fp.length; i += 3) {
      const px = fp[i] - J[e], py = fp[i + 1] - J[e + 1], pz = fp[i + 2] - J[e + 2];
      const u = (px * dx + py * dy + pz * dz) / (L * L);
      if (u < 0.55 || u > 1.3) continue;
      const rx = px - dx * u, ry = py - dy * u, rz = pz - dz * u, r = Math.hypot(rx, ry, rz);
      if (r > 0.09 || r < 1e-5) continue;
      let k = Math.min(1, (u - 0.55) / 0.4);
      k = k * k * (3 - 2 * k) * (0.0055 / r + 0.06);
      fp[i] += rx * k; fp[i + 1] += ry * k; fp[i + 2] += rz * k;
    }
  }
}

/** a sleeve's shoulder end goes under the shirt body: its hem stood up to 16 mm off the skin there and stuck
 *  out over the shoulder seam as a tab */
function tuckSleeve(fp, px, P, N) {
  let x0 = 1e9;
  for (let i = 0; i < px.nv; i++) x0 = Math.min(x0, Math.abs(fp[i * 3]));
  for (let i = 0; i < px.nv; i++) {
    const t = (Math.abs(fp[i * 3]) - x0) / 0.042;
    if (t >= 1) continue;
    let bx = 0, by = 0, bz = 0, nx = 0, ny = 0, nz = 0;
    for (let j = 0; j < 3; j++) {
      const b = px.bi[i * 3 + j] * 3, w = px.bwd[i * 3 + j];
      bx += P[b] * w; by += P[b + 1] * w; bz += P[b + 2] * w;
      nx += N[b] * w; ny += N[b + 1] * w; nz += N[b + 2] * w;
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    nx /= l; ny /= l; nz /= l;
    const gap = (fp[i * 3] - bx) * nx + (fp[i * 3 + 1] - by) * ny + (fp[i * 3 + 2] - bz) * nz;
    const d = (Math.min(gap, 0.0012) - gap) * (1 - t * t * (3 - 2 * t));
    fp[i * 3] += nx * d; fp[i * 3 + 1] += ny * d; fp[i * 3 + 2] += nz * d;
  }
}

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
  const HD = HANDS.ready ? buildHands(P, J, recipe) : null;
  const chan = channels();
  const rects = MH.tex?.rects || {};
  // ---- parts to merge
  const parts = [];
  const hide = new Set();
  for (const key of recipe.shells || []) {
    const px = proxyData(key);
    if (!px) continue;
    parts.push({ key, px, part: px.part });
    if (px.hideA) for (const t of px.hideA) hide.add(t);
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
  const keepTri = [];
  const ntri = B.tris.length / 3;
  for (let t = 0; t < ntri; t++) if (!hide.has(t) && !(HD && HD.inHand.has(t))) keepTri.push(t);
  let total = nbv;
  for (const p of parts) total += p.px.nv;
  if (HD) for (const h of HD.hands) total += h.nr;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const si = new Uint16Array(total * 4), swt = new Float32Array(total * 4);
  const apart = new Float32Array(total), amask = new Float32Array(total), amorph = new Float32Array(total).fill(-1);
  const aux = new Float32Array(total * 4); // head: map coordinates + 1; garments: weave coordinates (m), looseness, angle
  const index = [];
  // body normals on the base vertices (all body triangles, hidden ones included)
  const baseN = (() => {
    const acc = new Float32Array(d.nb * 3);
    const bt = B.base;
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
  // morph rows: collected per vertex (20 channels)
  const rows = [];
  const morphOf = (getDelta, vi) => {
    let any = false;
    const row = new Float32Array(NCH * 3);
    for (let c = 0; c < NCH; c++) {
      const dl = getDelta(chan[c]);
      row[c * 3] = dl[0]; row[c * 3 + 1] = dl[1]; row[c * 3 + 2] = dl[2];
      if (Math.abs(dl[0]) + Math.abs(dl[1]) + Math.abs(dl[2]) > 2e-6) any = true;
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
  for (const t of keepTri) index.push(B.tris[t * 3], B.tris[t * 3 + 1], B.tris[t * 3 + 2]);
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
      const T = h.tris, per = h.level ? 4 : 1;
      for (let t = 0; t < T.length / 3; t++) {
        if (hide.has(h.parent[Math.floor(t / per)])) continue;
        const a = T[t * 3] + base, b = T[t * 3 + 1] + base, c = T[t * 3 + 2] + base;
        if (h.mirror) index.push(a, c, b); else index.push(a, b, c);
      }
      base += h.nr;
    }
  }
  // ---- proxies
  const eyeFit = (() => { const px = proxyData('eyes'); return px ? { px, p: fitProxy(px, P) } : null; })();
  let mouthStart = -1;
  const shellFirst = base;
  const belt = recipe.tucked ? beltOf(recipe.shells, P) : null;
  for (const pt of parts) {
    const px = pt.px;
    if (pt.mouth && mouthStart < 0) mouthStart = index.length;
    const fp = fitProxy(px, P);
    if (isGarment(pt.key)) enforceGap(fp, px, P, baseN, /tank|trousers|shorts/.test(pt.key) ? 0.002 : 0.0035);
    else if (isShell(pt.key)) { enforceGap(fp, px, P, baseN, CLOTH_GAP); flareCuffs(fp, J); if (/sleeve/.test(pt.key)) tuckSleeve(fp, px, P, baseN); }
    const drop = belt && isGarment(pt.key) && !px.bottom ? tuckTop(fp, px, P, baseN, belt) : null;
    const nn = normalsOf(fp, px.trisA, px.weld, px.nv);
    const rect = pt.rect, cuff = isShell(pt.key) ? cuffBones() : null;
    for (let i = 0; i < px.nv; i++) {
      const v = base + i;
      pos[v * 3] = fp[i * 3]; pos[v * 3 + 1] = fp[i * 3 + 1]; pos[v * 3 + 2] = fp[i * 3 + 2];
      nor[v * 3] = nn[i * 3]; nor[v * 3 + 1] = nn[i * 3 + 1]; nor[v * 3 + 2] = nn[i * 3 + 2];
      let u = px.uvd[i * 2], w = px.uvd[i * 2 + 1];
      if (rect) { u = rect[0] + u * (rect[2] - rect[0]); w = rect[1] + w * (rect[3] - rect[1]); }
      uv[v * 2] = u; uv[v * 2 + 1] = w;
      for (let k = 0; k < 4; k++) { si[v * 4 + k] = cuff ? cuff[px.si[i * 4 + k]] : px.si[i * 4 + k]; swt[v * 4 + k] = px.sw[i * 4 + k] / 255; }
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
    const tr = px.trisA;
    for (let k = 0; k < tr.length; k += 3) if (keepTri3(drop, tr[k], tr[k + 1], tr[k + 2])) index.push(tr[k] + base, tr[k + 1] + base, tr[k + 2] + base);
    base += px.nv;
  }
  weldClothNormals(pos, nor, apart, shellFirst, base);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aux', new THREE.BufferAttribute(aux, 4));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(swt, 4));
  geo.setAttribute('apart', new THREE.BufferAttribute(apart, 1));
  geo.setAttribute('amask', new THREE.BufferAttribute(amask, 1));
  geo.setAttribute('amorph', new THREE.BufferAttribute(amorph, 1));
  geo.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  geo.userData.tris = index.length / 3;
  geo.userData.mouthStart = mouthStart < 0 ? index.length : mouthStart;
  // ---- morph texture
  let morphTex = null;
  if (rows.length) {
    const texels = rows.length * NCH;
    const H = Math.ceil(texels / MORPH_TEX_W);
    const data = new Float32Array(MORPH_TEX_W * H * 4);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < NCH; c++) {
        const k = (r * NCH + c) * 4;
        data[k] = row[c * 3]; data[k + 1] = row[c * 3 + 1]; data[k + 2] = row[c * 3 + 2];
      }
    }
    morphTex = new THREE.DataTexture(data, MORPH_TEX_W, H, THREE.RGBAFormat, THREE.FloatType);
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
    for (let t = 0; t < px.trisA.length; t += 3) if (!(lens(px.trisA[t]) && lens(px.trisA[t + 1]) && lens(px.trisA[t + 2]))) ballTris.push(px.trisA[t], px.trisA[t + 1], px.trisA[t + 2]);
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
    eyeGeo.setIndex(new THREE.BufferAttribute(Uint32Array.from(ballTris), 1));
    eyeGeo.userData.side = Float32Array.from({ length: n }, (_, i) => (fp[i * 3] >= 0 ? 1 : -1));
  }
  // loose hems (cloth.js): the lowest loose vertex in each of 8 directions, for the top and the bottom garment
  const hems = [null, null];
  for (let i = 0; i < total; i++) {
    if (apart[i] !== PART.garment || aux[i * 4 + 2] < 0.12) continue;
    const g = amask[i] % 4 === 2 ? 1 : 0, a = Math.round(aux[i * 4 + 3] * 8) % 8;
    const h = (hems[g] ||= new Array(8).fill(-1));
    if (h[a] < 0 || aux[i * 4 + 2] > aux[h[a] * 4 + 2]) h[a] = i;
  }
  const L = MH.meta.landmarks;
  const lm = {};
  for (const [k, v] of Object.entries(L)) lm[k] = new THREE.Vector3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  const person = { key: recipe.key, recipe, P, J, geo, eyeGeo, eyeCenters, eyeRadius, morphTex, lm, hems, refs: 1, lo: null, bodyGeo: null, noMouth: null };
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

/** far LOD: the low-poly MakeHuman proxy body + the same clothes and hair (built on demand) */
function cluster(fp, n, g) {
  const m = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.round(fp[i * 3] / g) + ',' + Math.round(fp[i * 3 + 1] / g) + ',' + Math.round(fp[i * 3 + 2] / g);
    if (!m.has(k)) m.set(k, i);
    rep[i] = m.get(k);
  }
  return rep;
}
export function personLod(person) {
  if (person.lo) return person.lo;
  const r = person.recipe;
  const key = r.sex === 'f' ? 'lod_f' : 'lod_m';
  const px = proxyData(key);
  if (!px) return (person.lo = person.geo);
  const parts = [{ px, part: 0 }];
  for (const k of r.shells || []) { const s = proxyData(k); if (s) parts.push({ px: s, part: s.part, key: k }); }
  if (r.hair && proxyData('hair_' + r.hair)) parts.push({ px: proxyData('hair_' + r.hair), part: 2, tris: proxyData('hair_' + r.hair).lodTris * 3 });
  let total = 0;
  for (const p of parts) total += p.px.nv;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const si = new Uint16Array(total * 4), swt = new Float32Array(total * 4), apart = new Float32Array(total), amask = new Float32Array(total), amorph = new Float32Array(total).fill(-1), aux = new Float32Array(total * 4);
  const index = [];
  let base = 0;
  const N = baseNormals(person.P);
  const belt = r.tucked ? beltOf(r.shells, person.P) : null;
  for (const pt of parts) {
    const fp = fitProxy(pt.px, person.P);
    if (isGarment(pt.key)) enforceGap(fp, pt.px, person.P, N, 0.006);
    else if (isShell(pt.key)) { enforceGap(fp, pt.px, person.P, N, CLOTH_GAP); flareCuffs(fp, person.J); if (/sleeve/.test(pt.key)) tuckSleeve(fp, pt.px, person.P, N); }
    const cuff = isShell(pt.key) ? cuffBones() : null;
    const drop = belt && isGarment(pt.key) && !pt.px.bottom ? tuckTop(fp, pt.px, person.P, N, belt) : null;
    const nn = normalsOf(fp, pt.px.trisA, pt.px.weld, pt.px.nv);
    pos.set(fp, base * 3);
    nor.set(nn, base * 3);
    for (let i = 0; i < pt.px.nv; i++) {
      uv[(base + i) * 2] = pt.px.uvd[i * 2]; uv[(base + i) * 2 + 1] = pt.px.uvd[i * 2 + 1];
      for (let k = 0; k < 4; k++) { si[(base + i) * 4 + k] = cuff ? cuff[pt.px.si[i * 4 + k]] : pt.px.si[i * 4 + k]; swt[(base + i) * 4 + k] = pt.px.sw[i * 4 + k] / 255; }
      apart[base + i] = pt.part;
      if (pt.px.auxA) garmentAux(pt.px, i, base + i, aux, amask);
    }
    // far away the cloth needs no folds: its vertices gather on a 3 cm grid
    const T = pt.px.trisA, rep = isGarment(pt.key) ? cluster(fp, pt.px.nv, 0.032) : null;
    for (let k = 0; k < (pt.tris || T.length); k += 3) {
      if (!keepTri3(drop, T[k], T[k + 1], T[k + 2])) continue;
      const a = rep ? rep[T[k]] : T[k], b = rep ? rep[T[k + 1]] : T[k + 1], c = rep ? rep[T[k + 2]] : T[k + 2];
      if (a !== b && b !== c && a !== c) index.push(a + base, b + base, c + base);
    }
    base += pt.px.nv;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 4));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(swt, 4));
  g.setAttribute('apart', new THREE.BufferAttribute(apart, 1));
  g.setAttribute('amask', new THREE.BufferAttribute(amask, 1));
  g.setAttribute('amorph', new THREE.BufferAttribute(amorph, 1));
  g.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  g.userData.tris = index.length / 3;
  person.lo = g;
  return g;
}

/** body-only bind geometry (model space) for the head-surface sampling of hair.js / accessories.js */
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
