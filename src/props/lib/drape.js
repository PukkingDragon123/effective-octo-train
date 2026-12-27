// Tied cloth (ผ้าสามสี) and garlands (พวงมาลัย) that hang and move. A Drape gathers one mesh: cloth grids whose vertices
// are the particles, threads of loose particles that carry modelled buds and petals, frayed ends, and still parts (the
// wraps, the knot). Everything wears the offerings' atlas (lib/goods.js), so cloth and flowers draw together.
// build() lets it hang until it rests; mesh(proto) makes one more of the same (only positions and normals are its own).
import * as THREE from 'three';
import { makeRng } from '../../core/math.js';
import { ClothSim, linkGrid, makeSpec } from './cloth.js';
import { Blossoms, bloomGeo, budRing, ringStep, tasselBud, petalRgb } from './blooms.js';
import { goodsMat, tileUV } from './goods.js';

export const THREE_COLOURS = [0xcf4274, 0xd9a92c, 0x2f8656]; // pink, yellow, green: dyed satin, a season in the sun
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PETAL = [...tileUV('petal', 0.12, 0.14), ...tileUV('petal', 0.62, 0.9)];
const lin = (c) => (Array.isArray(c) ? c : petalRgb(c));

export class Drape {
  constructor(seed = 1) {
    this.R = makeRng(seed * 31 + 5);
    this.seed = seed;
    Object.assign(this, { p: [], n: [], u: [], c: [], i: [], inv: [], thick: [], links: [], tethers: [], reach: new Map(), pieces: [], grids: [], segs: { a: [], b: [] }, skin: { v: [], s: [], t: [] }, fringe: { v: [], a: [], b: [], c: [], d: [], t: [], e: [] } });
  }

  /** One vertex; inv 0 = does not move by itself. */
  vert(x, y, z, c, uv, inv = 0, thick = 0) {
    this.p.push(x, y, z);
    this.c.push(c[0], c[1], c[2]);
    this.u.push(uv[0], uv[1]);
    this.inv.push(inv);
    this.thick.push(thick);
    return this.p.length / 3 - 1;
  }

  /** A sheet of (nu+1) x (nv+1) vertices: at(u, v) -> Vector3. Rows run along v. live: its vertices are particles, the first row pinned. */
  sheet(nu, nv, at, o) {
    const start = this.p.length / 3, c = lin(o.color), m = o.thick ?? 0.0025;
    if (o.live) this.firm = [...(this.firm ?? []), [start, (nu + 1) * (nv + 1)]]; // hangs about as drawn
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, q = at(u, v), f = o.shade ? o.shade(u, v) : 1;
      this.vert(q.x, q.y, q.z, [c[0] * f, c[1] * f, c[2] * f], tileUV('weave', u * (o.ku ?? 0.3), v * (o.kv ?? 1)), o.live && j ? 1 : 0, m);
    }
    if (o.live) this.first ??= start;
    const id = (i, j) => start + j * (nu + 1) + i;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) this.i.push(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i + 1, j));
    if (o.live) {
      linkGrid(start, nu, nv, (a, b, w) => this.links.push(a, b, w));
      for (let j = 1; j <= nv; j++) for (let i = 0; i + 2 <= nu; i++) this.links.push(id(i, j), id(i + 2, j), 0.35); // keeps its folds open
      this.grids.push({ start, nu, nv });
      for (let i = 0; i <= nu; i++) for (let j = 1, l = 0; j <= nv; j++) this.tethers.push(id(i, j), id(i, 0), (l += this.dist(id(i, j), id(i, j - 1))));
      // the torn end: single threads, carried by the last row
      const n = o.fray ?? 0, F = this.fringe;
      for (let k = 0; k < n; k++) {
        const t = ((k + 0.5) / n) * nu, a = Math.min(nu - 1, Math.floor(t)), w = (0.5 / n) * nu * (0.7 + this.R() * 0.3), L = 0.12 + this.R() * 0.22, tri = [];
        for (const [off, e] of [[-w, 0], [w, 0], [(this.R() - 0.5) * w * 3, L]]) {
          const q = this.vert(0, 0, 0, c.map((x) => x * (e ? 1.1 : 0.85)), tileUV('weave', (t / nu) * 0.3, e ? 0.9 : 0.8));
          F.v.push(q);
          F.a.push(id(a, nv)), F.b.push(id(a + 1, nv)), F.c.push(id(a, nv - 1)), F.d.push(id(a + 1, nv - 1)), F.t.push(t - a + off), F.e.push(e);
          tri.push(q);
        }
        this.i.push(tri[0], tri[2], tri[1]);
      }
    }
    return start;
  }

  dist(a, b) {
    const p = this.p;
    return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  }

  /** Particle v hangs at most l from pin p. */
  tie(v, p, l) {
    this.reach.set(v, [p, l]);
    this.tethers.push(v, p, l);
  }

  /** Particles along pts; pins: indices that stay. Returns the index of its first segment. */
  thread(pts, pins, thick = 0.01, bend = 0.12) {
    this.first ??= this.p.length / 3;
    const s0 = this.segs.a.length, id = pts.map((q, i) => this.vert(q.x, q.y, q.z, [0, 0, 0], [0, 0], pins.includes(i) ? 0 : 1, thick));
    for (let i = 1; i < id.length; i++) {
      this.links.push(id[i - 1], id[i], 1);
      if (i > 1 && bend) this.links.push(id[i - 2], id[i], bend);
      this.segs.a.push(id[i - 1]);
      this.segs.b.push(id[i]);
    }
    // reach: along the thread to the nearest pin
    const arc = [0];
    for (let i = 1; i < id.length; i++) arc.push(arc[i - 1] + this.dist(id[i], id[i - 1]));
    if (pins.length) id.forEach((v, i) => {
      if (pins.includes(i)) return;
      const q = pins.reduce((a, b) => (Math.abs(arc[b] - arc[i]) < Math.abs(arc[a] - arc[i]) ? b : a));
      this.tie(v, id[q], Math.abs(arc[q] - arc[i]));
    });
    return { s0, id, arc };
  }

  /** Flowers modelled in place (a Blossoms, emptied for the next), carried by segment s at t (or one t per vertex). */
  carry(m, s, t) {
    const base = this.p.length / 3, n = m.p.length / 3;
    this.pieces.push([base, n]);
    for (let q = 0; q < n; q++) {
      const v = this.vert(m.p[q * 3], m.p[q * 3 + 1], m.p[q * 3 + 2], [m.c[q * 3], m.c[q * 3 + 1], m.c[q * 3 + 2]], [m.u[q * 2], m.u[q * 2 + 1]]);
      this.skin.v.push(v);
      this.skin.s.push(s);
      this.skin.t.push(t.length ? t[q] : t);
    }
    for (const q of m.i) this.i.push(base + q);
    m.p.length = m.c.length = m.u.length = m.i.length = 0;
  }

  /** A modelled head (blooms.js) set on segment s at t, looking along dir. */
  head(name, size, pos, dir, s, t, o = {}) {
    const g = bloomGeo(name, !!o.wilted, o.variant ?? 0), P = g.attributes.position, C = g.attributes.color, U = g.attributes.uv;
    const m = new Blossoms(PETAL), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), o.spin ?? 0)), v = V(0, 0, 0), k = o.shade ?? 1;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).multiplyScalar(size).applyQuaternion(q).add(pos);
      m.p.push(v.x, v.y, v.z);
      m.c.push(C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k);
      const [fu, fv] = Blossoms.unit(U.getX(i), U.getY(i));
      m.u.push(PETAL[0] + (PETAL[2] - PETAL[0]) * fu, PETAL[1] + (PETAL[3] - PETAL[1]) * fv);
    }
    m.i = Array.from(g.index.array);
    this.carry(m, s, t);
  }

  /** Rounds of jasmine buds on a thread. o: { r, bands: [t..], accent, wilted, from, to (metres along) } */
  jasmine(th, pts, o) {
    const m = new Blossoms(PETAL), step = ringStep(o.r), T = V(0, 0, 0), P = V(0, 0, 0), acc = lin(o.accent ?? 0xa81828);
    let total = 0, d = 0, ring = 0;
    for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
    let next = o.from ?? 0;
    const end = o.to ?? total;
    for (let i = 1; i < pts.length; i++) {
      const l = pts[i].distanceTo(pts[i - 1]);
      T.subVectors(pts[i], pts[i - 1]).divideScalar(l);
      for (; next <= d + l && next <= end; next += step, ring++) {
        const t = (next - d) / l;
        P.lerpVectors(pts[i - 1], pts[i], t);
        budRing(m, this.R, P, T, { r: o.r, n: o.n, sides: o.sides, ring, wilted: o.wilted, accent: (o.bands ?? []).some((q) => Math.abs(q - next / total) * total < step * 1.05) ? acc : null });
        this.carry(m, th.s0 + i - 1, t);
      }
      d += l;
    }
  }

  /** Strands of buds under a knot at K, tied to particle/segment-less point: their own short threads. */
  tassels(K, L, o = {}) {
    const m = new Blossoms(PETAL), n = o.n ?? 5, acc = lin(o.accent ?? 0xa81828);
    for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2 + 0.4, sp = s ? 0.0042 : 0, len = L * (s ? 0.75 + this.R() * 0.3 : 1.2), nb = Math.max(4, Math.round(len / 0.0135));
      const pts = Array.from({ length: Math.ceil(nb / 2) + 1 }, (_, i) => V(K.x + Math.cos(a) * sp * (1 + i * 0.4), K.y - (len * i) / Math.ceil(nb / 2), K.z + Math.sin(a) * sp * (1 + i * 0.4)));
      const th = this.thread(pts, [], 0.004, 0.05);
      if (o.tie != null) {
        this.links.push(o.tie, th.id[0], 1);
        const [pin, l] = this.reach.get(o.tie), d = this.dist(o.tie, th.id[0]);
        th.id.forEach((v, i) => this.tie(v, pin, l + d + th.arc[i]));
      }
      else this.inv[th.id[0]] = 0;
      for (let i = 0; i < nb; i++) {
        const at = (f) => { const q = Math.min(f * (pts.length - 1), pts.length - 1.0001), j = Math.floor(q); return [V(0, 0, 0).lerpVectors(pts[j], pts[j + 1], q - j), j, q - j]; };
        const [p, j, t] = at(i / nb), [e] = at((i + 0.98) / nb);
        tasselBud(m, p, e, i, nb, { wilted: o.wilted, accent: acc });
        this.carry(m, th.s0 + j, t);
      }
    }
  }

  /**
   * พวงมาลัย: a loop of jasmine from hook point H, tied below, with a rose and tassels. o: { L (drop), r, wide, over (how far the
   * loop reaches behind the hook), wilted, accent, tassel }
   */
  garland(H, o = {}) {
    const L = o.L ?? 0.13, r = o.r ?? 0.0135, wide = o.wide ?? 0.034, N = o.n ?? 16, pts = [], w = o.wilted;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * 2 - 1, f = Math.pow(1 - Math.abs(t), 0.9);
      pts.push(V(H.x + Math.sign(t) * wide * Math.sin(0.35 + f * 2.5) * (1 - f ** 8 * 0.7), H.y - L * f + (o.over ? 0 : 0), H.z + (o.front ?? 0.02) * Math.min(1, f * 5)));
    }
    const mid = N / 2, th = this.thread(pts, [0, N], r);
    this.links.push(th.id[mid - 1], th.id[mid + 1], 1);
    this.jasmine(th, pts, { r, bands: [0.12, 0.3, 0.7, 0.88], accent: o.accent, wilted: w });
    const K = pts[mid], s = th.s0 + mid - 1;
    this.head('rose_red', 0.036, V(K.x, K.y - 0.004, K.z + r * 0.7), V(0, 0.15, 1), s, 1, { wilted: w });
    this.head('crown_purple', 0.028, V(K.x + 0.003, K.y - 0.004, K.z - r * 0.5), V(0.3, 0, -1), s, 1, { wilted: w });
    this.tassels(V(K.x, K.y - r - 0.002, K.z), o.tassel ?? 0.06, { tie: th.id[mid], accent: o.accent, wilted: w });
  }

  /** Whole marigold heads threaded along a drooping line; ends pinned. */
  marigolds(pts, o = {}) {
    const N = Math.max(8, Math.round(pts.length)), th = this.thread(pts, [0, N - 1], (o.size ?? 0.05) * 0.4), step = (o.size ?? 0.05) * 0.46;
    if (o.over) th.id.forEach((v, i) => (this.thick[v] += o.over * Math.sin((i / (N - 1)) * Math.PI) ** 6)); // its middle lies over the tails of a cloth
    let d = 0, next = step * 0.5, k = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = pts[i].distanceTo(pts[i - 1]), T = V(0, 0, 0).subVectors(pts[i], pts[i - 1]).divideScalar(l);
      for (; next < d + l; next += step, k++) {
        const t = (next - d) / l, dir = V(0, 0, 1).addScaledVector(T, -T.z).normalize().applyAxisAngle(T, k * 2.3), white = o.white && k % 9 > 6;
        this.head(white ? 'jasmine' : 'marigold_s', white ? 0.04 : o.size ?? 0.05, V(0, 0, 0).lerpVectors(pts[i - 1], pts[i], t).addScaledVector(dir, -(o.size ?? 0.05) * 0.2), dir, th.s0 + i - 1, t, { spin: k * 1.3, variant: k % 3, shade: 0.86 + 0.18 * this.R(), wilted: o.wilted });
      }
      d += l;
    }
  }

  /**
   * ผ้าสามสี: the colours wound one over the other round a post or trunk of radius r, knotted in front, ends hanging.
   * o: { r, y (middle), h (height of the whole wrap), colors, tails, len, w (width of a tail), z0: 0 = no post, only the knot }
   */
  cloth(o) {
    const R = this.R, r = o.r ?? 0, cols = o.colors ?? THREE_COLOURS, n = cols.length, y = o.y ?? 0, big = Math.max(0.8, Math.min(2.6, (o.h ?? 0.1) / 0.11)), ks = o.knot ?? 0.017 * big;
    if (r) for (let i = 0; i < n; i++) {
      // a length of cloth gathered into folds: the folds wander, one round lies over the edge of the next, and all are
      // drawn together where the knot pulls them
      const bh = ((o.h / n) * 1.5) / 2, yc = y + (0.5 - (i + 0.5) / n) * o.h, ph = R() * 6, tilt = (R() - 0.5) * 0.5 * bh, S = Math.max(20, Math.min(44, Math.round(r * 90) + 14)), F = Math.max(3, Math.min(6, Math.round(bh / 0.02))), Q = F * 2, deep = 0.0014 + bh * 0.045, w0 = ks * 2.1 + o.h * 0.04;
      this.sheet(S, Q, (u, v) => {
        const a = u * Math.PI * 2 + Math.PI / 2, at = Math.min(u, 1 - u) * Math.PI * 2 * r, near = Math.exp(-((at / w0) ** 2)), wob = Math.sin(a * 2 + ph) * 0.5 + Math.sin(a * 5 + ph * 2) * 0.3;
        const k = v * 2 - 1, fold = Math.cos((v * F + wob * 0.35 * Math.sin(v * Math.PI)) * Math.PI * 2) * deep * (1 - near * 0.6) * (1 - 0.4 * k * k);
        const rr = r + deep * 1.2 + (i % 2) * deep * 1.9 + fold - Math.abs(k) ** 3 * deep * (i % 2 ? 0.7 : 1.4) + near * ks * 0.22 * (1 - Math.abs(k));
        const mid = y + (yc - y) * (1 - near * 0.62), half = bh * (1 - near * 0.5);
        const f = o.square ? rr / (Math.abs(Math.cos(a)) ** 9 + Math.abs(Math.sin(a)) ** 9) ** (1 / 9) : rr; // round a square post it goes over the edges
        return V(-Math.cos(a) * f, mid - k * half + Math.sin(a * (1 + (i % 2)) + ph) * tilt * (1 - near) + Math.sin(a * 5 + ph) * bh * 0.05, Math.sin(a) * f);
      }, { color: cols[i], ku: (Math.PI * 2 * r) / 0.22, kv: (bh * 2) / 0.22, shade: (u, v) => 0.8 + 0.2 * Math.cos(v * F * Math.PI * 2) });
    }
    const K = V(0, y, r ? r + ks * 0.45 : o.lift ?? 0);
    // the knot: a bundle, and two ends crossed over it
    for (let i = 0; i < n; i++) {
      const ang = [0.12, 0.85, -0.7, 0.3][i % 4] + (R() - 0.5) * 0.2, ca = Math.cos(ang), sa = Math.sin(ang), rr = ks * (0.9 + i * 0.12), w = ks * (i ? 0.44 : 1);
      const kn = big > 1 ? 6 : 4;
      this.sheet(kn, kn + 4, (u, v) => {
        const t = (v - 0.5) * (r ? Math.PI * 1.2 : Math.PI * 1.9), q = (u - 0.5) * 2, bulge = 1 - (i ? 0.16 : 0.42) * q * q + (Math.round(u * kn) % 2 ? 0.05 : -0.06);
        const a = Math.sin(t) * rr * bulge, b = q * w * (0.62 + 0.38 * Math.cos(t)) + Math.sin(t * 2 + i) * ks * 0.08, z = Math.cos(t) * rr * bulge * (r ? 0.95 : 0.62);
        return V(K.x + b * ca - a * sa, K.y + a * ca * 0.95 + b * sa, K.z + z);
      }, { color: cols[i], ku: (w * 2) / 0.16, kv: (ks * 4) / 0.16, shade: (u) => 0.72 + 0.28 * Math.abs(Math.cos(u * Math.PI * kn / 2)) });
    }
    const nt = o.tails ?? 5, W = o.w ?? 0.05;
    for (let i = 0; i < nt; i++) {
      const f = nt > 1 ? i / (nt - 1) - 0.5 : 0, L = o.len * (0.72 + R() * 0.38), ph = R() * 6, side = f * ks * 1.5, nv = Math.max(6, Math.min(12, Math.round(L / 0.05))), layer = o.flat ? (i % 3) * 0.0022 : ((i * 2) % nt) * W * 0.07; // one over the other, never through
      const at = (u, v) => {
        const open = Math.min(1, 0.32 + v * 1.3), q = u - 0.5, zig = (Math.round(u * 5) % 2 ? 1 : -1) * W * (o.flat ? 0.1 : 0.07) * (1.3 - open * 0.75);
        return V(K.x + side + f * L * 0.18 * v + q * W * open + Math.sin(v * 3 + ph) * 0.006 * v, K.y - ks * 0.45 - v * L, K.z + (o.flat ? 0.0025 + layer + W * 0.05 * (1 + (zig > 0 ? 1 : 0)) * (1 - v * 0.6) : ks * 0.35 + layer + zig + v * 0.012));
      };
      this.sheet(5, nv, at, { color: cols[(i * 2 + (i >> 1)) % n], live: true, fray: Math.round(4 + W * 80), ku: W / 0.16, kv: L / 0.16, thick: o.flat ? 0.0004 + (i % 3) * 0.0019 : 0.0018 + layer, shade: (u, v) => (0.72 + 0.28 * Math.min(1, v * 3)) * (Math.round(u * 5) % 2 ? 1 : 0.9) });
    }
  }

  /**
   * -> { geo, spec }: hung until it rests. o: { cols: what it hangs against (cylinder {x,z,r,y0,y1} or box {x,z,hx,hz,y0,y1}),
   *   wind, free (carried about), flat (may lie on a table: local z = 0), settle (steps) }
   */
  build(o = {}) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    geo.setIndex(this.i);
    this.pose(geo.attributes.position.array, this.fringe);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, { a, b } = this.segs, d = new Float32Array(a.length * 3), K = this.skin, off = new Float32Array(K.v.length * 3), nor = new Float32Array(K.v.length * 3);
    for (let i = 0; i < a.length; i++) {
      const x = P[b[i] * 3] - P[a[i] * 3], y = P[b[i] * 3 + 1] - P[a[i] * 3 + 1], z = P[b[i] * 3 + 2] - P[a[i] * 3 + 2], l = Math.hypot(x, y, z) || 1;
      d.set([x / l, y / l, z / l], i * 3);
    }
    for (let i = 0; i < K.v.length; i++) for (let k = 0; k < 3; k++) {
      const A = P[a[K.s[i]] * 3 + k], B = P[b[K.s[i]] * 3 + k];
      off[i * 3 + k] = P[K.v[i] * 3 + k] - (A + (B - A) * K.t[i]);
      nor[i * 3 + k] = N[K.v[i] * 3 + k];
    }
    const spec = makeSpec(geo, {
      links: this.links, tethers: this.tethers, inv: this.inv, iter: 5, first: this.first ?? 0, grids: this.grids, seed: this.seed, cols: o.cols ?? null, wind: o.wind ?? 0.8, free: !!o.free, flat: !!o.flat, hide: o.hide ?? 40, thick: Float32Array.from(this.thick), pull: o.pull ?? 0.004,
      fringe: this.fringe.v.length ? this.fringe : null, segs: { a, b, d }, skin: K.v.length ? { v: Uint32Array.from(K.v), s: Uint16Array.from(K.s), t: Float32Array.from(K.t), o: off, n: nor } : null,
    });
    // let it hang: no pull back to the drawn shape until it has found its own
    const n = o.settle ?? 150, z = V(0, 0, 0), none = { r: 0 }, pulls = new Float32Array(spec.n).fill(0.0005), sim = Object.assign(Object.create(ClothSim.prototype), { s: { ...spec, pulls, damp: 0.93, iter: 8 }, P, N, O: Float32Array.from(P), phase: 0 });
    for (const [s, c] of this.firm ?? []) pulls.fill(0.06, s, s + c);
    for (let i = 0; i < n; i++) sim.step(1 / 30, 0, o.flat ? V(0, 0, -9.8) : V(0, -9.8, 0), z, z, 0, 0, none, !!o.flat);
    sim.dress();
    spec.R.set(P);
    spec.N0.set(N);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.boundingSphere.radius *= 1.35; // room to swing
    spec.center.copy(geo.boundingSphere.center);
    return { geo, spec };
  }

  pose(P, F) {
    for (let i = 0; i < F.v.length; i++) for (let k = 0; k < 3; k++) {
      const q = P[F.a[i] * 3 + k] + (P[F.b[i] * 3 + k] - P[F.a[i] * 3 + k]) * F.t[i];
      P[F.v[i] * 3 + k] = q + (q - P[F.c[i] * 3 + k] - (P[F.d[i] * 3 + k] - P[F.c[i] * 3 + k]) * F.t[i]) * F.e[i];
    }
  }
}

/** For something that is moved by its own physics (the garland in the taxi): write the particles into P, then dress(). */
export function carried(drape) {
  const { geo, spec } = drape.build({ settle: 0 });
  const mesh = new THREE.Mesh(geo, goodsMat()), sim = Object.assign(Object.create(ClothSim.prototype), { mesh, s: spec, P: geo.attributes.position.array, N: geo.attributes.normal.array, range: { start: 0, count: spec.n * 3 } });
  for (const a of Object.values(geo.attributes)) a.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'cloth';
  return { mesh, P: sim.P, N: sim.N, dress: () => (sim.dress(), sim.upload()) };
}
export { Blossoms, budRing, tasselBud, petalRgb, tileUV };

/** One more hanging copy of what build() returned. */
export function drapeMesh({ geo, spec }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(spec.R), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(spec.N0), 3));
  g.setAttribute('color', geo.attributes.color);
  g.setAttribute('uv', geo.attributes.uv);
  g.setIndex(geo.index);
  g.boundingBox = geo.boundingBox.clone();
  g.boundingSphere = geo.boundingSphere.clone();
  const mesh = new THREE.Mesh(g, goodsMat());
  new ClothSim(mesh, spec);
  return mesh;
}
