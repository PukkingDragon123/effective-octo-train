// Modelled flower heads for garlands, wreaths, vases and offerings: every petal is a small curved, cupped
// strip (laid out by the golden angle or in whorls, the way the real heads grow), every jasmine bud a turned
// teardrop. All UVs sit inside one scanned white petal of the flower atlas, so its veins show and the vertex
// colours give the species colour; everything stays in the one shared flower material.
// Unit size: diameter 1, facing +Z, base at the origin.
import * as THREE from 'three';
import { makeRng } from '../../core/math.js';

const PET = [0.8112, 0.8868, 0.8305, 0.9205]; // clean part of a scanned petal (u0, v0, u1, v1)
const GOLD = 2.39996;
const _a = new THREE.Color(), _b = new THREE.Color();
const rgb = (h) => { _a.set(h); return [_a.r, _a.g, _a.b]; };
const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];

class Mesh {
  constructor() { this.p = []; this.c = []; this.u = []; this.i = []; }

  vert(x, y, z, c, u, v) {
    this.p.push(x, y, z);
    this.c.push(c[0], c[1], c[2]);
    this.u.push(PET[0] + (PET[2] - PET[0]) * u, PET[1] + (PET[3] - PET[1]) * v);
    return this.p.length / 3 - 1;
  }

  /**
   * One petal. az: azimuth, r0/z0: where it starts, th0: angle from the flower axis at the base (0 = along
   * the axis), curl: how far it bends outward on the way, L, W: length and half width, cup: hollow across,
   * tip: 0 round .. 1 pointed, ruf: ruffled end, base/end: colours.
   */
  petal(o) {
    const { az, r0 = 0.02, z0 = 0, th0, curl = 0.4, L, W, cup = 0.25, tip = 0.2, ruf = 0, base, end, ns = 2, nt = 2, tw = 0, k = 0 } = o;
    const ca = Math.cos(az), sa = Math.sin(az);
    let r = r0, z = z0;
    const id = [];
    for (let i = 0; i <= ns; i++) {
      const s = i / ns;
      const th = th0 + curl * s;
      if (i) { const m = th0 + curl * (s - 0.5 / ns); r += (Math.sin(m) * L) / ns; z += (Math.cos(m) * L) / ns; }
      const w = W * Math.max(0.12, Math.pow(Math.sin(Math.PI * (0.10 + s * (0.72 + tip * 0.17))), 0.7));
      const col = mix(base, end, Math.min(1, s * 1.25));
      const row = [];
      for (let j = 0; j <= nt; j++) {
        const t = (j / nt) * 2 - 1;
        const lift = cup * W * t * t + (s > 0.9 ? ruf * W * Math.sin(t * 5 + k * 1.7) : 0) + tw * t * W;
        const sag = s > 0.9 ? -Math.abs(t) * L * 0.14 : 0; // the end is an arc, not a cut
        const rr = r + Math.sin(th) * sag - Math.cos(th) * lift, zz = z + Math.cos(th) * sag + Math.sin(th) * lift;
        const e = 1 - 0.16 * (1 - Math.abs(t)) * (1 - s);
        row.push(this.vert(ca * rr - sa * t * w, sa * rr + ca * t * w, zz, [col[0] * e, col[1] * e, col[2] * e], 0.5 + t * 0.5, s));
      }
      id.push(row);
    }
    for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) this.i.push(id[i][j], id[i][j + 1], id[i + 1][j + 1], id[i][j], id[i + 1][j + 1], id[i + 1][j]);
  }

  /** A closed bud from a to b (points), greatest radius r near `at`, colours stem -> flesh -> tip */
  bud(a, b, r, cols, n = 5, at = 0.58, lite = false) {
    const d = b.clone().sub(a);
    const len = d.length();
    d.normalize();
    const x = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(d).normalize() : new THREE.Vector3(1, 0, 0).cross(d).normalize();
    const y = d.clone().cross(x);
    const st = [[0, 0.16, cols[0]], [at * 0.55, 0.72, cols[1]], [at, 1, cols[1]], [at + (1 - at) * 0.62, 0.62, cols[2]], [1, 0, cols[2]]].filter((q, i) => !lite || i !== 1);
    const id = st.map(([s, k, c]) => {
      const row = [];
      for (let j = 0; j < (k ? n : 1); j++) {
        const t = (j / n) * Math.PI * 2, q = r * k;
        const e = 0.92 + 0.08 * Math.cos(t * 2);
        row.push(this.vert(a.x + d.x * len * s + (x.x * Math.cos(t) + y.x * Math.sin(t)) * q, a.y + d.y * len * s + (x.y * Math.cos(t) + y.y * Math.sin(t)) * q,
          a.z + d.z * len * s + (x.z * Math.cos(t) + y.z * Math.sin(t)) * q, [c[0] * e, c[1] * e, c[2] * e], j / n, s));
      }
      return row;
    });
    for (let i = 0; i < id.length - 1; i++) for (let j = 0; j < n; j++) {
      const A = id[i], B = id[i + 1], q = (j + 1) % n;
      if (B.length === 1) this.i.push(A[j], A[q], B[0]);
      else this.i.push(A[j], A[q], B[q], A[j], B[q], B[j]);
    }
  }

  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return g;
  }
}

/** Heads with petals packed over a ball: marigold. */
function globe(m, R, base, end, { n = 44, L = 0.3, W = 0.105, ruf = 0.55, droop = 0 }) {
  m.bud(new THREE.Vector3(0, 0, 0.1), new THREE.Vector3(0, 0, 0.47 - droop * 0.15), 0.13, [base, base, end.map((v) => v * 0.7)], 6, 0.75);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const ph = Math.acos(1 - t * 1.45) ; // from the crown down past the equator
    const inner = 1 - t;
    const j = R() - 0.5;
    const sh = 0.72 + 0.28 * t + j * 0.16;
    m.petal({
      az: i * GOLD + j * 0.3, r0: Math.sin(ph) * 0.2, z0: 0.16 + Math.cos(ph) * 0.17 - droop * 0.1, th0: ph * 0.82 + droop * 0.3, curl: 0.55 + j * 0.3 + droop, L: L * (0.72 + t * 0.35) * (1 - droop * 0.25), W: W * (0.75 + t * 0.4),
      cup: 0.35, ruf, tip: 0, k: i, base: base.map((v) => v * (0.45 + 0.2 * t)), end: end.map((v) => v * sh * (1 - inner * 0.12)),
    });
  }
}

/** Layered strap petals: chrysanthemum. */
function straps(m, R, base, end, eye, { rows = [[19, 1.42, 0.45, 0.046], [17, 1.12, 0.41, 0.044], [13, 0.78, 0.34, 0.04], [9, 0.42, 0.25, 0.034]], droop = 0 }) {
  rows.forEach(([n, th, L, W], q) => {
    for (let i = 0; i < n; i++) {
      const j = R() - 0.5, sh = (0.8 + 0.2 * (1 - q / rows.length)) * (0.94 + j * 0.2);
      m.petal({ az: ((i + (q % 2) * 0.5 + j * 0.35) / n) * Math.PI * 2, r0: 0.03, z0: 0.03 + q * 0.028, th0: th * 0.72 + j * 0.1 + droop * 0.35, curl: th * 0.35 + j * 0.25 + droop * (0.6 + j), L: L * (0.94 + j * 0.16) * (1 - droop * 0.18), W, cup: 0.9, tip: 0.5, nt: 2, ns: 2, base: mix(base, end, 0.25).map((v) => v * 0.62), end: end.map((v) => v * sh) });
    }
  });
  for (let i = 0; i < 10; i++) m.petal({ az: i * GOLD, r0: 0.012 * Math.sqrt(i), z0: 0.12, th0: 0.25 + i * 0.03, curl: -0.3, L: 0.1, W: 0.03, cup: 0.8, nt: 1, ns: 1, base: eye.map((v) => v * 0.5), end: eye });
}

/** Spiral of broad cupped petals: rose. */
function spiral(m, R, base, end, { n = 17, droop = 0 }) {
  m.bud(new THREE.Vector3(0, 0, 0.04), new THREE.Vector3(0, 0, 0.33), 0.085, [base, end.map((v) => v * 0.5), end.map((v) => v * 0.62)], 6, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), j = R() - 0.5;
    m.petal({ az: i * GOLD + j * 0.25, r0: 0.02 + t * 0.055, z0: 0.05 - t * 0.03, th0: 0.05 + t * 0.95 + droop * 0.2, curl: -0.25 + t * 1.0 + j * 0.15 + droop * 0.4, L: 0.33 + t * 0.12, W: 0.13 + t * 0.12, cup: 0.55 - t * 0.2, tip: 0, ruf: 0.18, ns: 3, nt: 2, k: i, base: base.map((v) => v * (0.35 + t * 0.25)), end: end.map((v) => v * (0.62 + 0.42 * t + j * 0.1)) });
  }
}

/** Whorls of pointed petals: lotus (open 0..1). */
function lotus(m, R, base, end, open, eye) {
  [[8, 1.25, 0.5, 0.115], [8, 0.9, 0.48, 0.12], [7, 0.5, 0.42, 0.11]].forEach(([n, th, L, W], q) => {
    for (let i = 0; i < n; i++) m.petal({ az: ((i + (q % 2) * 0.5 + (R() - 0.5) * 0.2) / n) * Math.PI * 2, r0: 0.05, z0: q * 0.02, th0: th * open + 0.25, curl: -0.25 * th - 0.35 * (1 - open), L, W, cup: 0.5, tip: 1, ns: 3, nt: 2, base: base.map((v) => v * 0.8), end: end.map((v) => v * (0.9 + R() * 0.15)) });
  });
  if (open > 0.5) for (let i = 0; i < 12; i++) m.petal({ az: i * GOLD, r0: 0.02 * Math.sqrt(i), z0: 0.06, th0: 0.15, curl: 0.1, L: 0.12, W: 0.016, ns: 1, nt: 1, base: eye, end: eye });
}

const WHITE = rgb(0xf4efe0), IVORY = rgb(0xefe9cf), STEM = rgb(0x9aa866), BROWN = rgb(0x7c6240), DARK = rgb(0x4c3a24);

/** Jasmine: a whorl of buds springing from the thread. */
function jasmine(m, R, wilted) {
  const cols = wilted ? [DARK, BROWN, rgb(0x94784e)] : [STEM, IVORY, WHITE];
  for (let i = 0; i < 6; i++) {
    const az = i * GOLD + R() * 0.5, t = i / 5, el = 0.15 + t * 0.85;
    const d = new THREE.Vector3(Math.cos(az) * Math.sin(el), Math.sin(az) * Math.sin(el), Math.cos(el));
    m.bud(d.clone().multiplyScalar(0.02), d.clone().multiplyScalar(0.46 + R() * 0.08), wilted ? 0.085 : 0.115, cols);
  }
}

const SPECIES = {
  marigold: (m, R, w) => (w ? globe(m, R, rgb(0x5a3a16), rgb(0x9a6a2c), { droop: 0.55, ruf: 0.8 }) : globe(m, R, rgb(0xb85a08), rgb(0xf59a18), {})),
  chrys_yellow: (m, R, w) => (w ? straps(m, R, DARK, rgb(0xa08038), BROWN, { droop: 0.8 }) : straps(m, R, rgb(0xa89a20), rgb(0xf2cf34), rgb(0xb8b040), {})),
  chrys_white: (m, R, w) => (w ? straps(m, R, DARK, rgb(0xa89270), BROWN, { droop: 0.8 }) : straps(m, R, rgb(0xb0b878), rgb(0xf0ece2), rgb(0xc8c860), {})),
  rose_red: (m, R, w) => (w ? spiral(m, R, rgb(0x1c0608), rgb(0x4a1614), { droop: 0.8, n: 14 }) : spiral(m, R, rgb(0x4a0408), rgb(0xa81420), {})),
  rose_white: (m, R, w) => (w ? spiral(m, R, DARK, rgb(0xa08a68), { droop: 0.8, n: 14 }) : spiral(m, R, rgb(0xc8c898), rgb(0xf2ece0), {})),
  lotus: (m, R, w) => (w ? lotus(m, R, DARK, rgb(0x9a6a58), 0.9, BROWN) : lotus(m, R, rgb(0xf0e0d4), rgb(0xe08aa8), 0.8, rgb(0xd8b040))),
  lotus_bud: (m, R) => lotus(m, R, rgb(0xb8c090), rgb(0xd87a98), 0.12, WHITE),
  jasmine, jasmine_bud: jasmine,
};
const CROWN = { crown_purple: [0xc4b2dc, 0xa488c8], crown_white: [0xf0ecee, 0xe6dfe8] };
for (const [name, c] of Object.entries(CROWN)) {
  SPECIES[name] = (m, R, w) => { // ดอกรัก: five thick waxy lobes and the raised crown
    const a = w ? DARK : rgb(c[1]), b = w ? BROWN : rgb(c[0]);
    for (let i = 0; i < 5; i++) m.petal({ az: (i / 5) * Math.PI * 2, r0: 0.05, th0: 1.25, curl: 0.4 + (R() - 0.5) * 0.3, L: 0.42, W: 0.15, cup: -0.3, tip: 0.8, base: a, end: b });
    for (let i = 0; i < 5; i++) {
      const t = (i / 5) * Math.PI * 2 + 0.3, d = new THREE.Vector3(Math.cos(t) * 0.11, Math.sin(t) * 0.11, 0);
      m.bud(d, d.clone().multiplyScalar(0.55).setZ(0.24), 0.075, [a, a, b], 5, 0.4);
    }
  };
}

const cache = new Map();
/** Modelled head for an atlas flower name, or null when only the photo card exists. variant 0..2 */
export function bloomGeo(name, wilted = false, variant = 0) {
  const fn = SPECIES[name];
  if (!fn) return null;
  const key = `${name}|${wilted ? 1 : 0}|${variant}`;
  let g = cache.get(key);
  if (!g) {
    const m = new Mesh();
    fn(m, makeRng(311 + variant * 97 + name.length * 13), wilted);
    g = m.geo();
    cache.set(key, g);
  }
  return g;
}

/**
 * พวงมาลัย: jasmine buds threaded side by side, ring over ring, along `path` (Vector3[], open curve), with rings
 * of crimson petals between; under the knot hang tassels of buds ending in champak buds. len = path length.
 * o: { r = thickness of the body, body: false = tassels only, wilted, bands: [t...], accent hex, tassel = length (0 = none), knot: Vector3 }
 */
export function garlandGeo(path, o = {}) {
  const m = new Mesh(), R = makeRng(o.seed ?? 5);
  const w = !!o.wilted, r = o.r ?? 0.0165;
  const J = w ? [DARK, BROWN, rgb(0x94784e)] : [STEM, IVORY, WHITE];
  _b.set(o.accent ?? 0x8a1420);
  const acc = w ? DARK : [_b.r, _b.g, _b.b], accT = w ? BROWN : acc.map((v) => Math.min(1, v * 1.5));
  const step = 0.0088, n = 6;
  let d = 0, next = 0, ring = 0, total = 0;
  for (let i = 1; i < path.length; i++) total += path[i].distanceTo(path[i - 1]);
  const T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), P = new THREE.Vector3(), D = new THREE.Vector3();
  if (o.body !== false) for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = b.distanceTo(a);
    T.copy(b).sub(a).divideScalar(l || 1);
    X.copy(Z).addScaledVector(T, -Z.dot(T)).normalize();
    Y.crossVectors(T, X);
    while (next <= d + l) {
      P.lerpVectors(a, b, (next - d) / l);
      const t = next / total;
      const band = (o.bands ?? []).some((q) => Math.abs(q - t) * total < 0.0095);
      for (let j = 0; j < n; j++) {
        const an = ((j + (ring % 2) * 0.5) / n) * Math.PI * 2 + (R() - 0.5) * 0.22;
        const lean = 0.42 + (R() - 0.5) * 0.3; // buds lie over like roof tiles
        D.copy(X).multiplyScalar(Math.cos(an)).addScaledVector(Y, Math.sin(an)).addScaledVector(T, lean).normalize();
        const s = P.clone().addScaledVector(D, r * 0.12), e = P.clone().addScaledVector(D, r * (band ? 0.95 : 1.04 + (R() - 0.5) * 0.14));
        const sh = 0.86 + R() * 0.16;
        m.bud(s, e, r * (band ? 0.40 : w ? 0.28 : 0.35), (band ? [acc, acc, accT] : J).map((c) => c.map((v) => v * sh)), 5, 0.52, true);
      }
      ring++;
      next += step;
    }
    d += l;
  }
  if (o.tassel) {
    const K = o.knot ?? path[Math.floor(path.length / 2)];
    const ch = w ? [DARK, DARK, BROWN] : [rgb(0x8a8a3a), rgb(0xe8a02c), rgb(0xf0b848)];
    const m5 = 5;
    for (let s = 0; s < m5; s++) {
      const a = (s / m5) * Math.PI * 2 + 0.4, spread = s === 0 ? 0 : 0.012;
      const L = o.tassel * (s === 0 ? 1.25 : 0.8 + R() * 0.3);
      let p = K.clone();
      const nb = Math.max(3, Math.round((L - 0.03) / 0.0125));
      for (let i = 1; i <= nb + 1; i++) {
        const f = i / (nb + 1), last = i === nb + 1;
        const q = new THREE.Vector3(K.x + Math.cos(a) * spread * Math.sqrt(f) * 1.6 + (R() - 0.5) * 0.002, K.y - L * f - (last ? 0.012 : 0), K.z + Math.sin(a) * spread * Math.sqrt(f) * 1.6);
        m.bud(p.clone().lerp(q, 0.02), q, last ? 0.0062 : 0.0048, last ? ch : i % 3 === 0 ? [acc, acc, accT] : J, 5, last ? 0.35 : 0.5);
        p = q;
      }
    }
  }
  return m.geo();
}
