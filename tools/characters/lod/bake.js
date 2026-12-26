// Triangle budgets of the people: near and far index lists over the ORIGINAL vertices (quadric edge collapse,
// meshoptimizer, MIT), so positions, weights, uvs and the dense normals stay exactly as they are.
// Runs in the characters sandbox; pack.py writes the result into mh.bin / mh.json:
//   node tools/shot.mjs --sandbox=characters-glb --params="view=lineup&ids=player,sri,monk,ahKong,somchai" --out=x.png \
//     --eval="const m = await import('/tools/characters/lod/bake.js'); return m.default()" > bake.txt
import * as THREE from 'three';
import { MeshoptSimplifier as MS } from './meshopt_simplifier.module.js';
import { MH, arr } from '/src/characters/glb/mhpack.js';
import { HANDS, handPositions } from '/src/characters/glb/handpack.js';
import { _bake as K } from '/src/characters/glb/mhperson.js';
import { heldGeometry } from '/src/characters/glb/accessories.js';
import { clothBagGeometry } from '/src/characters/glb/clothbag.js';

const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
/** attrs: [[Float32Array, itemSize, weight], ...] */
function simp(idx0, pos0, target, { attrs: at0 = [], lock: lk0 = null, err = 0.05, flags = [] } = {}) {
  if (idx0.length / 3 <= target) return Uint32Array.from(idx0);
  // only the vertices in use: a spare copy of a place would count as a seam and lock it
  const to = new Map(), from = [], idx = Uint32Array.from(idx0, (v) => { if (!to.has(v)) { to.set(v, from.length); from.push(v); } return to.get(v); });
  const sub = (a, k) => { const o = new Float32Array(from.length * k); from.forEach((v, i) => { for (let j = 0; j < k; j++) o[i * k + j] = a[v * k + j]; }); return o; };
  const pos = sub(pos0, 3), attrs = at0.map(([a, k, w]) => [sub(a, k), k, w]), lock = lk0 && Uint8Array.from(from, (v) => lk0[v]);
  return simp1(idx, pos, target, attrs, lock, err, flags).map((v) => from[v]);
}
function simp1(idx, pos, target, attrs, lock, err, flags) {
  const n = pos.length / 3, st = attrs.reduce((s, a) => s + a[1], 0);
  if (!st && !lock) return MS.simplify(idx, pos, 3, target * 3, err, flags)[0];
  const A = new Float32Array(n * Math.max(1, st)), w = [];
  let o = 0;
  for (const [a, k, wt] of attrs) { for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) A[i * st + o + j] = a[i * k + j]; for (let j = 0; j < k; j++) w.push(wt); o += k; }
  if (!st) w.push(0);
  return MS.simplifyWithAttributes(idx, pos, 3, A, Math.max(1, st), w, lock, target * 3, err, flags)[0];
}
const take = (idx, f) => { const a = [], b = []; for (let i = 0; i < idx.length; i += 3) (f(idx[i], idx[i + 1], idx[i + 2]) ? a : b).push(idx[i], idx[i + 1], idx[i + 2]); return [a, b]; };
const expand = (P, rv) => { const o = new Float32Array(rv.length * 3); for (let i = 0; i < rv.length; i++) for (let k = 0; k < 3; k++) o[i * 3 + k] = P[rv[i] * 3 + k]; return o; };

// ------------------------------------------------------------------------------------ hair cards by visibility
let R = null;
async function visibility(pos, uv, idx, card, nCards, head, headIdx) {
  if (!R) {
    const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setSize(900, 900, false);
    const tex = await new THREE.TextureLoader().loadAsync('/assets/characters/mh/tex/hair_atlas.webp');
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    R = { r, tex, px: new Uint8Array(900 * 900 * 4), rt: new THREE.WebGLRenderTarget(900, 900) };
  }
  const n = idx.length, P = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = idx[i], c = card[v] + 1; P.set(pos.subarray(v * 3, v * 3 + 3), i * 3); U.set(uv.subarray(v * 2, v * 2 + 2), i * 2); C[i * 3] = (c & 255) / 255; C[i * 3 + 1] = (c >> 8) / 255; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('col', new THREE.BufferAttribute(C, 3));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: R.tex } }, vertexShader: 'attribute vec3 col; flat varying vec3 c; varying vec2 u; void main(){ c = col; u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D t; flat varying vec3 c; varying vec2 u; void main(){ if (texture2D(t, u).a < .42) discard; gl_FragColor = vec4(c, 1.); }' });
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(head, 3)); hg.setIndex(new THREE.BufferAttribute(Uint32Array.from(headIdx), 1));
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0);
  const a = new THREE.Mesh(g, m), b = new THREE.Mesh(hg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.,0.,0.,1.); }' }));
  sc.add(a, b);
  g.computeBoundingSphere();
  const s = g.boundingSphere, cam = new THREE.OrthographicCamera(-s.radius, s.radius, s.radius, -s.radius, 0.01, 10), see = new Float64Array(nCards);
  const V = 34;
  for (let i = 0; i < V; i++) {
    const y = 1 - ((i + 0.5) / V) * 1.45, ph = i * 2.39996, q = Math.sqrt(1 - y * y);
    cam.position.set(Math.cos(ph) * q, y, Math.sin(ph) * q).multiplyScalar(3).add(s.center); cam.lookAt(s.center);
    R.r.setRenderTarget(R.rt); R.r.render(sc, cam);
    R.r.readRenderTargetPixels(R.rt, 0, 0, 900, 900, R.px);
    const front = Math.max(0.35, 0.6 + 0.6 * Math.sin(ph) * q); // faces are looked at from the front
    for (let k = 0; k < R.px.length; k += 4) { const c = R.px[k] + R.px[k + 1] * 256; if (c && c <= nCards) see[c - 1] += front; }
  }
  g.dispose(); m.dispose(); hg.dispose();
  return see;
}
function cards(idx, nv) {
  const f = Int32Array.from({ length: nv }, (_, i) => i), root = (x) => { while (f[x] !== x) x = f[x] = f[f[x]]; return x; };
  for (let i = 0; i < idx.length; i += 3) { const a = root(idx[i]); f[root(idx[i + 1])] = a; f[root(idx[i + 2])] = root(a); }
  const id = new Map(), c = new Int32Array(nv).fill(-1);
  for (const v of idx) { const r = root(v); if (!id.has(r)) id.set(r, id.size); c[v] = id.get(r); }
  return [c, id.size];
}

/** the same points on somebody who sits: a far leg has to keep its rows at the hip and the knee */
function sitting(pos, si, sw) {
  const { names, parent } = MH.meta.bones, J = K.dec().b0j, turn = { thigh_l: -85, thigh_r: -85, calf_l: 85, calf_r: 85 }, M = [];
  const get = (i) => {
    if (i < 0) return [1, 0, 0, 0];
    if (M[i]) return M[i];
    const q = get(parent[i]), a = ((turn[names[i]] || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), y = J[i * 3 + 1], z = J[i * 3 + 2];
    const ly = y - (c * y - s * z), lz = z - (s * y + c * z);
    return (M[i] = [q[0] * c - q[1] * s, q[1] * c + q[0] * s, q[0] * ly - q[1] * lz + q[2], q[1] * ly + q[0] * lz + q[3]]);
  };
  const o = Float32Array.from(pos);
  for (let i = 0; i < pos.length / 3; i++) {
    let y = 0, z = 0, w = 0;
    for (let k = 0; k < 4; k++) { const v = sw[i * 4 + k]; if (!v) continue; const m = get(si[i * 4 + k]); w += v; y += v * (m[0] * pos[i * 3 + 1] - m[1] * pos[i * 3 + 2] + m[2]); z += v * (m[1] * pos[i * 3 + 1] + m[0] * pos[i * 3 + 2] + m[3]); }
    if (w) { o[i * 3 + 1] = y / w; o[i * 3 + 2] = z / w; }
  }
  return o;
}

export default async function (thingsOnly = false, only = /./) {
  await MS.ready;
  const d = K.dec(), out = {}, log = [];
  const put = (key, nv, near, far) => { out[key] = { nv, near: b64(Uint32Array.from(near)), far: b64(Uint32Array.from(far)) }; log.push(`${key} ${near.length / 3} / ${far.length / 3}`); };
  const P = d.b0, N = K.baseNormals(P), rv = d.body.rv, H = HANDS.d, bt = d.body.base;
  // ---- skin (without the hands, which are scanned): shape error over several bodies and the face at work
  if (!thingsOnly && only.test('body')) {
    const pos = expand(P, rv), inHand = new Set([...H.triL, ...H.triR]), idx = [];
    const rim = new Set(), hand = new Set();
    for (let t = 0; t < bt.length / 3; t++) for (let k = 0; k < 3; k++) (inHand.has(t) ? hand : rim).add(bt[t * 3 + k]);
    for (let t = 0; t < bt.length / 3; t++) if (!inHand.has(t)) idx.push(d.body.tris[t * 3], d.body.tris[t * 3 + 1], d.body.tris[t * 3 + 2]);
    const chan = K.channels(), names = ['blinkL', 'blinkR', 'jawOpen', 'smileL', 'smileR', 'sneer'], { MORPH_CHANNELS } = await import('/src/characters/glb/mhmaterials.js');
    const at = (n) => chan[MORPH_CHANNELS.indexOf(n)];
    const attrs = ['ahKong', 'bua', 'somchai', 'child_f'].map((b) => [expand(K.positions({ bodies: [[b, 1]], face: {} }), rv), 3, 0.55]);
    for (const n of names) attrs.push([expand(at(n), rv), 3, 0.8]);
    const lock = new Uint8Array(rv.length), chin = MH.meta.landmarks.chin, y0 = P[chin * 3 + 1] - 0.03;
    for (let i = 0; i < rv.length; i++) if (rim.has(rv[i]) && hand.has(rv[i])) lock[i] = 1;
    const isHead = (v) => pos[v * 3 + 1] > y0;
    const region = (v) => (isHead(v) ? 'head' : pos[v * 3 + 1] < 0.12 ? 'foot' : 'rest');
    const near = [], far = [];
    const T = { head: [5600, 850], foot: [1500, 170], rest: [3900, 760] };
    let left = idx;
    for (const r of ['head', 'foot', 'rest']) {
      let part;
      [part, left] = r === 'rest' ? [left, []] : take(left, (a, b, c) => region(a) === r && region(b) === r && region(c) === r);
      const cnt = new Map(); // the seam between two regions stays
      for (const v of new Set(part)) cnt.set(rv[v], 1);
      const lk = Uint8Array.from(lock), other = new Set((r === 'rest' ? idx.filter((v) => region(v) !== 'rest') : left).map((v) => rv[v]));
      for (const v of new Set(part)) if (other.has(rv[v])) lk[v] = 1;
      const n = simp(part, pos, T[r][0], { attrs, lock: lk, err: 0.02 });
      near.push(...n); far.push(...simp(n, pos, T[r][1], { attrs, lock, err: 0.2 })); // (far: only the wrist holds)
      log.push(`  ${r} ${part.length / 3} -> ${n.length / 3}`);
    }
    put('body', rv.length, near, far);
  }
  // ---- scanned hands, both levels (left; the right one mirrors it)
  for (const level of thingsOnly || !only.test('hands') ? [] : [0, 1]) {
    const n = level ? HANDS.meta.nr1 : HANDS.meta.nr0, p = handPositions((i, a) => P[H.baseL[i] * 3 + a], 1, level, false), pos = new Float32Array(n * 3), lock = new Uint8Array(n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = p[H.weld[i] * 3 + k];
    const tris = level ? H.tris1 : H.tris0, E = new Map();
    for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const a = H.weld[tris[i + k]], b = H.weld[tris[i + ((k + 1) % 3)]], q = a < b ? a + '_' + b : b + '_' + a; E.set(q, E.has(q) ? null : [a, b]); }
    const rim = new Set([...E.values()].filter(Boolean).flat());
    for (let i = 0; i < n; i++) if (rim.has(H.weld[i])) lock[i] = 1; // the wrist ring meets the arm
    const near = simp(tris, pos, level ? 4300 : 1750, { lock, err: 0.02 });
    put('hand' + level, n, near, simp(near, pos, 190, { lock: null, err: 0.3 }));
  }
  // ---- clothes and head parts
  const eyeBall = (px) => { const lens = (i) => Math.hypot(px.uvd[i * 2] - 0.935, px.uvd[i * 2 + 1] - 0.067) < 0.085; return take(px.trisA, (a, b, c) => lens(a) && lens(b) && lens(c))[1]; };
  for (const key of thingsOnly ? [] : Object.keys(MH.meta.proxies)) {
    const px = K.proxyData(key);
    if (/^lod_|^hair_veil/.test(key) || !only.test(key)) continue;
    if (MH.meta.proxies[key].triN) return 'the pack is reduced already: start from the full mh.bin';
    if (!/^hair_/.test(key)) {
      const pos = K.fitProxy(px, P), uvw = [px.uvd, 2, 0.12];
      if (/^gar_/.test(key)) {
        const nn = K.normalsOf(pos, px.trisA, px.weld, px.nv), nt = px.trisA.length / 3;
        const near = simp(px.trisA, pos, Math.min(3300, Math.round(nt * 0.68)), { attrs: [uvw, [nn, 3, 0.03]], err: 0.03 });
        put(key, px.nv, near, simp(near, pos, { gar_trousers: 1750, gar_shorts: 1250, gar_shirtT: 1150, gar_shirtS: 1100, gar_shirtL: 1250, gar_shirtLT: 1250 }[key] || 640, { attrs: [[px.uvd, 2, 0.02], [sitting(pos, px.si, px.sw), 3, 0.8]], err: 0.3 })); // (cut any further, the rows along the seams eat the ones at the knee)
      } else {
        const T = { eyes: [620, 130], teeth: [1700, 0], tongue: [220, 0], lashes_f: [368, 0], lashes_m: [368, 0], shell_sandal: [704, 160] }[key];
        if (!T) { log.push('? ' + key); continue; }
        const src = key === 'eyes' ? eyeBall(px) : px.trisA, near = simp(src, pos, T[0], { attrs: [[px.uvd, 2, 0.05]], err: 0.05 });
        put(key, px.nv, near, T[1] ? simp(near, pos, T[1], { attrs: [[px.uvd, 2, 0.05]], err: 0.4 }) : []);
      }
      continue;
    }
    // hair: fewer rows along a lock, then the locks nobody sees go
    const pos = K.fitHair(px, P, N), [cd, nc] = cards(px.trisA, px.nv);
    const slim = simp(px.trisA, pos, Math.round((px.trisA.length / 3) * 0.55), { attrs: [[px.uvd, 2, 0.02]], err: 0.006 });
    const see = await visibility(pos, px.uvd, px.trisA, cd, nc, expand(P, rv), d.body.tris);
    const size = new Float32Array(nc);
    for (let i = 0; i < slim.length; i += 3) size[cd[slim[i]]]++;
    const order = [...see.keys()].filter((c) => size[c]).sort((a, b) => see[b] / size[b] - see[a] / size[a]), all = see.reduce((s, x) => s + x, 0);
    const pick = (T) => { const keep = new Set(); let n = 0, s = 0; for (const c of order) { if (n + size[c] > T) break; n += size[c]; s += see[c]; keep.add(c); } return [keep, s / all]; };
    const [kn, sn] = pick(6300), [kf, sf] = pick(1900);
    const sub = (k) => take(slim, (a) => k.has(cd[a]))[0];
    put(key, px.nv, sub(kn), simp(sub(kf), pos, 1250, { err: 0.05 }));
    log.push(`  cards ${nc}, slim ${slim.length / 3}, seen near ${(sn * 100).toFixed(1)}% far ${(sf * 100).toFixed(1)}%`);
  }
  if (!only.test('things')) return 'LOG\n' + log.join('\n') + '\nJSON' + JSON.stringify(out);
  // ---- things worn and held: built from separate pieces with colours, welded first
  const things = {};
  for (const k of ['basket', 'lunchbox', 'umbrella', 'garland']) things['held:' + k] = [heldGeometry(k), { basket: 3200, garland: 2400 }[k] || 2200, 420];
  things['held:clothBag'] = [clothBagGeometry(), 3800, 450];
  for (const h of window.__chars) { if (h.shoes) things.sneakers = [h.shoes.geometry, 4600, 340]; if (h.worn) { const n = h.worn.geometry.attributes.position.count; things['worn:' + n] = [h.worn.geometry, Math.min(3000, Math.max(1400, n / 6)), 0]; } }
  for (const [key, [g, a, b]] of Object.entries(things)) {
    const p = g.attributes.position, c = g.attributes.color, nr = g.attributes.normal, m = new Map(), rep = new Uint32Array(p.count), uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 2e4)).join() + '|' + (key === 'sneakers' ? '' : [nr.getX(i), nr.getY(i), nr.getZ(i)].map((x) => Math.round(x * 6)).join()) + '|' + (c ? [c.getX(i), c.getY(i), c.getZ(i)].map((x) => Math.round(x * 24)).join() : '') + (uv ? '|' + Math.round(uv.getX(i) * 500) + ',' + Math.round(uv.getY(i) * 500) : ''); if (!m.has(q)) m.set(q, i); rep[i] = m.get(q); }
    const src = g.index ? Array.from(g.index.array, (v) => rep[v]) : Array.from(rep), P0 = Float32Array.from(p.array);
    const attrs = key === 'sneakers' ? [] : [[Float32Array.from(nr.array), 3, 0.004]];
    if (c) attrs.push([Float32Array.from(c.array), 3, 0.02]);
    const near = simp(src, P0, a, { attrs, err: /^worn|sneak/.test(key) ? 0.06 : 0.02 }), at = new Map();
    const one = Array.from(near, (v) => { const q = [p.getX(v), p.getY(v), p.getZ(v)].map((x) => Math.round(x * 2e4)).join(); if (!at.has(q)) at.set(q, v); return at.get(q); });
    put(key, p.count, near, b ? simp(one, P0, b, { err: 0.5, flags: ['Prune'] }) : []);
    log.push(`  from ${src.length / 3}`);
  }
  void arr;
  return 'LOG\n' + log.join('\n') + '\nJSON' + JSON.stringify(out);
}
