// Hanging cabin decorations, built in JS so they work on both the procedural and the GLB
// taxi: the jasmine garland (พวงมาลัย) on the rearview mirror, the amulets on their chains,
// Grandma Bua's garland on the dashboard (taxi.addDashGarland) and the ignition key.
//
// Garland = verlet strands (gravity in the tilted body frame + the car's inertia + bump
// kicks) carrying modelled flowers (props/lib/blooms.js: threaded jasmine buds, rounds of rose
// petals, a rose, marigolds, crown flowers, leaves), satin ribbon tails, falling petals, and
// wilting (GARLAND_UNIFORMS.uWilt: buds and petals brown, ribbons don't). One mesh, one draw.
import * as THREE from 'three';
import { paintedMaterial } from '../render/index.js';
import { signTex } from '../textures/index.js';
import { makeRng, clamp, lerp, smoothstep } from '../core/math.js';
import { Drape, Blossoms, carried, petalRgb, tasselBud, tileUV } from '../props/lib/drape.js';

/** Shared: uWilt 0 fresh .. 1 brown and drooping (ghost-heavy rides). */
export const GARLAND_UNIFORMS = { uWilt: { value: 0 } };

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(), _u = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const UPY = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler(), _col = new THREE.Color();
const PETALS = 14; // loose at once
const FRESH = new THREE.Color(1, 1, 1), BROWN = new THREE.Color(0.58, 0.42, 0.26), DRY = new THREE.Color(0.42, 0.3, 0.2);

let _mats = null;
function garlandMaterials() {
  if (_mats) return _mats;
  _mats = {
    gold: paintedMaterial({ color: 0xd2a64e, metalness: 0.85, roughness: 0.3, brush: 0.15, name: 'amulet_gold' }),
    silver: paintedMaterial({ color: 0xc8c6c0, metalness: 0.85, roughness: 0.32, brush: 0.15, name: 'amulet_silver' }),
    brass: paintedMaterial({ color: 0xb08a40, metalness: 0.8, roughness: 0.4, brush: 0.2, name: 'amulet_brass' }),
    glass: paintedMaterial({ color: 0xdfe8e4, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.22, depthWrite: false, brush: 0.0, name: 'amulet_glass' }),
  };
  return _mats;
}

// ---------------------------------------------------------------------------
// verlet strands
// ---------------------------------------------------------------------------
class Strands {
  constructor() {
    this.p = [];
    this.o = [];
    this.pin = [];
    this.c = [];
    this.floorY = null;
    this.minZ = null; // a stop toward the windshield (hanging from the mirror)
    this._acc = 0;
  }
  node(v, pinned = false) {
    this.p.push(v.clone());
    this.o.push(v.clone());
    this.pin.push(pinned ? v.clone() : null);
    return this.p.length - 1;
  }
  link(i, j, len = null) {
    this.c.push([i, j, len ?? this.p[i].distanceTo(this.p[j])]);
  }
  /** a: pseudo acceleration (gravity - inertia) in local space; kick: random impulse scale */
  step(dt, a, kick = 0, damping = 0.988, iters = 8) {
    // fixed steps (Verlet with a varying step jitters): accumulate real time, run whole 1/120 s steps
    const h = 1 / 120;
    if (!this.rest) this.rest = this.p.map((v) => v.clone());
    this._acc = Math.min(this._acc + dt, 8 * h);
    const n = Math.floor(this._acc / h);
    if (!n) return;
    this._acc -= n * h;
    const hh = h * h;
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < this.p.length; i++) {
        const p = this.p[i], o = this.o[i];
        if (this.pin[i]) {
          p.copy(this.pin[i]);
          o.copy(p);
          continue;
        }
        _v.subVectors(p, o).multiplyScalar(damping);
        if (kick > 0) _v.add(_w.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).multiplyScalar(kick * 0.0009));
        o.copy(p);
        p.add(_v).addScaledVector(a, hh);
      }
      for (let k = 0; k < iters; k++) {
        for (const [i, j, L] of this.c) {
          const pi = this.p[i], pj = this.p[j];
          _v.subVectors(pj, pi);
          const d = _v.length() || 1e-6;
          const wi = this.pin[i] ? 0 : 1, wj = this.pin[j] ? 0 : 1;
          const w = wi + wj;
          if (!w) continue;
          _v.multiplyScalar((d - L) / d / w);
          if (wi) pi.addScaledVector(_v, wi);
          if (wj) pj.addScaledVector(_v, -wj);
        }
        if (this.minZ !== null) for (const p of this.p) if (p.z < this.minZ) p.z = this.minZ;
        if (this.floorY !== null) {
          for (let i = 0; i < this.p.length; i++) {
            const p = this.p[i];
            if (p.y < this.floorY) {
              p.y = this.floorY;
              // friction on the dash
              this.o[i].x = lerp(this.o[i].x, p.x, 0.6);
              this.o[i].z = lerp(this.o[i].z, p.z, 0.6);
            }
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Garland
// ---------------------------------------------------------------------------
/**
 * opts { mode:'hang'|'dash', at: Vector3 (body-local hang point / dash centre), scale=0.8 hung | 1, seed,
 *   floorY (dash mode), yaw (dash mode), loopH=0.1, loopW=0.05, tassels=3 }
 */
export class Garland {
  constructor(taxi, parent, opts = {}) {
    this.taxi = taxi;
    this.mode = opts.mode || 'hang';
    this.scale = opts.scale ?? (this.mode === 'hang' ? 0.8 : 1);
    const sc = this.scale;
    this.group = new THREE.Group();
    this.group.name = 'garland';
    parent.add(this.group);
    const rng = makeRng(opts.seed ?? 7);
    this.rng = rng;
    const M = garlandMaterials();
    const S = (this.S = new Strands());
    const at = opts.at.clone();
    // ---- topology ----
    const loopN = 16;
    const loopH = (opts.loopH ?? 0.1) * sc, loopW = (opts.loopW ?? 0.05) * sc;
    let top, loop = [];
    if (this.mode === 'hang') {
      top = S.node(at, true);
      const t1 = S.node(at.clone().add(new THREE.Vector3(0, -0.018 * sc, 0)));
      S.link(top, t1);
      const lt = S.node(at.clone().add(new THREE.Vector3(0, -0.034 * sc, 0)));
      S.link(t1, lt);
      loop.push(lt);
      for (let k = 1; k < loopN; k++) {
        const a = (k / loopN) * Math.PI * 2;
        loop.push(S.node(at.clone().add(new THREE.Vector3(Math.sin(a) * loopW * 0.5, -0.034 * sc - (1 - Math.cos(a)) * 0.5 * loopH, Math.sin(a * 2) * 0.004))));
      }
    } else {
      const yaw = opts.yaw ?? 0.2;
      for (let k = 0; k < loopN; k++) {
        const a = (k / loopN) * Math.PI * 2;
        const lx = Math.cos(a) * loopW * 1.6, lz = Math.sin(a) * loopH * 0.55;
        loop.push(S.node(at.clone().add(new THREE.Vector3(lx * Math.cos(yaw) - lz * Math.sin(yaw), 0.004, lx * Math.sin(yaw) + lz * Math.cos(yaw)))));
      }
      S.floorY = (opts.floorY ?? at.y) + 0.0075 * sc; // it lies on its buds
      top = loop[0];
    }
    for (let k = 0; k < loopN; k++) S.link(loop[k], loop[(k + 1) % loopN]);
    // keep the loop round: a few cross braces (soft)
    for (let k = 0; k < loopN / 2; k++) this.S.c.push([loop[k], loop[k + loopN / 2], S.p[loop[k]].distanceTo(S.p[loop[k + loopN / 2]]) * 0.98]);
    this._braces = loopN / 2;
    const bottom = this.mode === 'hang' ? loop[loopN / 2] : loop[Math.round(loopN * 0.75)];
    this.bottom = bottom;
    // tassels (อุบะ): short strands of buds ending in a rose / marigold
    const tassels = [];
    const nT = opts.tassels ?? 3;
    for (let k = 0; k < nT; k++) {
      const chain = [bottom];
      const dx = (k - (nT - 1) / 2) * 0.008 * sc;
      for (let s = 1; s <= 5; s++) {
        const p = S.p[bottom].clone().add(new THREE.Vector3(dx * (1 + s * 0.2), this.mode === 'hang' ? -s * 0.012 * sc : 0, this.mode === 'hang' ? 0 : s * 0.012 * sc));
        const id = S.node(p);
        S.link(chain[chain.length - 1], id);
        chain.push(id);
      }
      tassels.push(chain);
    }
    // ribbon tails
    const ribbons = [];
    for (const sx of [-1, 1]) {
      const chain = [bottom];
      for (let s = 1; s <= 7; s++) {
        const p = S.p[bottom].clone().add(new THREE.Vector3(sx * 0.006 * sc + sx * s * 0.0015, this.mode === 'hang' ? -s * 0.016 * sc : 0.001, this.mode === 'hang' ? 0.003 : s * 0.016 * sc));
        const id = S.node(p);
        S.link(chain[chain.length - 1], id);
        chain.push(id);
      }
      ribbons.push(chain);
    }
    this.tassels = tassels;
    this.ribbonChains = ribbons;
    // ---- the flowers: modelled at rest on the strands, carried by the edge they sit on ----
    const d = (this.d = new Drape(opts.seed ?? 7)), hang = this.mode === 'hang', r = (this.r = 0.0112 * sc);
    for (const p of S.p) d.vert(p.x, p.y, p.z, [0, 0, 0], [0, 0]); // vertices 0..n-1 are the strands' nodes
    const edge = (i, j) => (d.segs.a.push(i), d.segs.b.push(j) - 1);
    const face = hang ? new THREE.Vector3(0, 0.1, 1) : new THREE.Vector3(0, 0.85, 0.5); // where one looks from
    const ends = (this.wilts = []); // how much each piece browns
    const wilts = (w, from) => { for (let k = from; k < d.pieces.length; k++) ends[k] = w; };
    // the loop: jasmine, round upon round, with four rounds of rose petals
    const pts = [...loop, loop[0]].map((i) => S.p[i]), s0 = d.segs.a.length;
    for (let k = 0; k < loopN; k++) edge(loop[k], loop[(k + 1) % loopN]);
    d.jasmine({ s0 }, pts, { r, n: 8, sides: 5, bands: hang ? [0.2, 0.36, 0.64, 0.8] : [0.1, 0.3, 0.45, 0.95], accent: 0xa81828 });
    wilts(1, 0);
    // the ornament where it is tied: a rose between marigolds and crown flowers, on leaves
    const at0 = S.p[bottom], own = s0 + (hang ? loopN / 2 : Math.round(loopN * 0.75)), side = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(face, side).normalize();
    const place = (x, y, z) => at0.clone().addScaledVector(side, x * sc).addScaledVector(up, y * sc).addScaledVector(face, z * sc);
    const toward = (x, y, z) => new THREE.Vector3().addScaledVector(side, x).addScaledVector(up, y).addScaledVector(face, z);
    let from = d.pieces.length;
    const green = petalRgb(0x4a6a26), dark = petalRgb(0x24381a), m = new Blossoms([...tileUV('petal', 0.12, 0.14), ...tileUV('petal', 0.62, 0.9)]), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
    for (let k = 0; k < 5; k++) {
      m.petal({ az: 0, r0: 0, th0: 0, curl: 0.5, L: 0.026 * sc, W: 0.0062 * sc, cup: 0.5, tip: 1, ns: 3, nt: 2, base: dark, end: green });
      q.setFromUnitVectors(Z, toward(Math.cos(k * 1.257 + 0.3), Math.sin(k * 1.257 + 0.3), 0.15).normalize());
      const o = place(0, 0, 0.004);
      for (let v = 0; v < m.p.length; v += 3) {
        _v.set(m.p[v], m.p[v + 1], m.p[v + 2]).applyQuaternion(q).add(o);
        (m.p[v] = _v.x), (m.p[v + 1] = _v.y), (m.p[v + 2] = _v.z);
      }
      d.carry(m, own, 0);
    }
    wilts(0.6, from);
    from = d.pieces.length;
    d.head('rose_red', 0.031 * sc, place(0, 0.001, 0.006), toward(0, 0.1, 1), own, 0);
    d.head('marigold_s', 0.023 * sc, place(-0.015, 0.006, 0.004), toward(-0.75, 0.3, 0.8), own, 0, { variant: 1 });
    d.head('marigold_s', 0.022 * sc, place(0.015, 0.005, 0.004), toward(0.75, 0.25, 0.8), own, 0, { variant: 2, spin: 1 });
    wilts(0.8, from);
    from = d.pieces.length;
    d.head('crown_purple', 0.018 * sc, place(-0.010, -0.011, 0.005), toward(-0.6, -0.6, 0.8), own, 0);
    d.head('crown_white', 0.018 * sc, place(0.011, -0.011, 0.005), toward(0.6, -0.6, 0.8), own, 0, { variant: 1 });
    // tassels (อุบะ): beads of jasmine and rose, a marigold or a champak bud at the end
    tassels.forEach((ch, k) => {
      for (let s = 0; s < ch.length - 1; s++) {
        const e = edge(ch[s], ch[s + 1]);
        for (let h = 0; h < 2; h++) {
          const a = _w.lerpVectors(S.p[ch[s]], S.p[ch[s + 1]], h / 2).clone(), c = _t.lerpVectors(S.p[ch[s]], S.p[ch[s + 1]], (h + 1) / 2).clone();
          tasselBud(m, a, c, s * 2 + h, (ch.length - 1) * 2, { accent: petalRgb(0xa81828), k: 0.72 * sc });
          d.carry(m, e, h / 2);
        }
        if (s === 2) d.head(k % 2 ? 'marigold_s' : 'crown_white', 0.014 * sc, S.p[ch[s + 1]].clone(), toward(0, 0.2, 1), e, 1, { variant: k % 3 });
      }
    });
    wilts(1, from);
    from = d.pieces.length;
    // satin ribbon tails, swallow-cut; they do not wilt
    const red = petalRgb(0xb01c30);
    for (const ch of ribbons) {
      const n = ch.length;
      for (let s = 0; s < n - 1; s++) {
        const e = edge(ch[s], ch[s + 1]), A = S.p[ch[s]], B = S.p[ch[s + 1]], end = s === n - 2, w = 0.0046 * sc;
        for (const [P, x, f, dy] of [[A, -1, s, 0], [A, 0, s, 0], [A, 1, s, 0], [B, -1, s + 1, 0], [B, 0, s + 1, end ? -0.7 : 0], [B, 1, s + 1, 0]]) {
          const c = 0.86 + 0.14 * Math.cos(x * 2 + f), z = Math.cos(x * 1.4) * 0.0012 * sc;
          _v.copy(P).addScaledVector(side, x * w).addScaledVector(face, z).addScaledVector(_w.subVectors(B, A), dy);
          m.p.push(_v.x, _v.y, _v.z);
          m.c.push(red[0] * c, red[1] * c, red[2] * c);
          m.u.push(...tileUV('weave', 0.1 + (x + 1) * 0.03, f * 0.1));
        }
        m.i.push(0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2);
        d.carry(m, e, [0, 0, 0, 1, 1, 1]);
      }
    }
    // the thread it hangs by
    if (hang) for (const [i, j] of [[0, 1], [1, 2]]) {
      const e = edge(i, j), L = S.p[j].distanceTo(S.p[i]);
      for (const [f, y] of [[0, 0], [1, -L]]) for (let k = 0; k < 3; k++) {
        m.p.push(S.p[i].x + Math.cos(k * 2.094) * 0.0007, S.p[i].y + y, S.p[i].z + Math.sin(k * 2.094) * 0.0007);
        m.c.push(0.62, 0.56, 0.44);
        m.u.push(...tileUV('weave', k * 0.02, f * 0.1));
      }
      for (let k = 0; k < 3; k++) m.i.push(k, (k + 1) % 3, 3 + ((k + 1) % 3), k, 3 + ((k + 1) % 3), 3 + k);
      d.carry(m, e, [0, 0, 0, 1, 1, 1]);
    }
    wilts(0, from);
    // petals that have come loose: last in the same mesh, folded away while there are none
    this.petals = [];
    this._tan = Array(PETALS).fill(false); // which slots are tinted brown
    this._petal0 = d.p.length / 3;
    m.petal({ az: 0, r0: 0, th0: Math.PI / 2, curl: 0.5, L: 1, W: 0.42, cup: 0.35, tip: 0.5, ns: 2, nt: 2, base: petalRgb(0xd8d4b0), end: petalRgb(0xf8f4e6) });
    const pe = (this._petal = { p: m.p.slice(), n: m.p.length / 3 });
    for (let k = 0; k < PETALS; k++) {
      const b0 = d.p.length / 3;
      for (let v = 0; v < pe.n; v++) d.vert(at.x, at.y, at.z, [m.c[v * 3], m.c[v * 3 + 1], m.c[v * 3 + 2]], [m.u[v * 2], m.u[v * 2 + 1]]);
      for (const v of m.i) d.i.push(b0 + v);
    }
    this.body = carried(d);
    this.mesh = this.body.mesh;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
    this._fresh = Float32Array.from(this.mesh.geometry.attributes.color.array);
    this._petalT = 3 + rng() * 10;
    this._wiltApplied = -1;
    this._colors();
    this._layout();
  }

  /** Colours from the wilt level: every bud and flower browns at its own threshold. */
  _colors() {
    const w = GARLAND_UNIFORMS.uWilt.value, C = this.mesh.geometry.attributes.color, F = this._fresh;
    this._wiltApplied = w;
    this.d.pieces.forEach(([v0, n], i) => {
      const wilts = this.wilts[i];
      if (!wilts) return;
      // a day old: no two flowers alike, some still ivory, some yellowing at the lip
      const a = (i * 0.61803) % 1, b = (i * 0.41421 + 0.3) % 1, th = (i * 0.754877) % 1, k = smoothstep(th * 0.7, th * 0.7 + 0.35, w * wilts);
      const c = _col.copy(FRESH).lerp(BROWN, b * b * 0.2).multiplyScalar(0.78 + 0.22 * Math.sqrt(a)).lerp(BROWN, k);
      if (k > 0.8) c.lerp(DRY, (k - 0.8) * 2.5);
      for (let v = v0; v < v0 + n; v++) C.setXYZ(v, F[v * 3] * c.r, F[v * 3 + 1] * c.g, F[v * 3 + 2] * c.b);
    });
    C.needsUpdate = true;
  }

  /** Taxi.update hook: dt, car-local acceleration, bump kick. */
  step(dt, accX, accZ, kick = 0) {
    const body = this.group.parent;
    // gravity in the (pitching / rolling) body frame, minus the car's acceleration
    body.getWorldQuaternion(_q).invert();
    const a = _v.set(0, -9.81, 0).applyQuaternion(_q);
    const wilt = GARLAND_UNIFORMS.uWilt.value;
    a.x -= accX;
    a.z -= accZ;
    const av = this._a || (this._a = new THREE.Vector3());
    av.copy(a);
    // a crash must not fling it: the car's acceleration is felt, but capped
    av.x = THREE.MathUtils.clamp(av.x, -18, 18);
    av.z = THREE.MathUtils.clamp(av.z, -18, 18);
    av.y = THREE.MathUtils.clamp(av.y, -22, 4);
    const S = this.S;
    if (this.mode !== 'dash' && S.minZ === null) {
      let mz = Infinity;
      S.pin.forEach((pp) => pp && (mz = Math.min(mz, pp.z)));
      if (Number.isFinite(mz)) S.minZ = mz - 0.05;
    }
    S.step(Math.min(dt, 1 / 20), av, kick, this.mode === 'dash' ? 0.95 : 0.985 - wilt * 0.004);
    // never let a bad frame leave it in pieces: back to rest
    if (S.p.some((pp) => !Number.isFinite(pp.x + pp.y + pp.z))) {
      S.p.forEach((pp, i) => {
        const r = S.rest?.[i] || S.pin[i] || pp;
        pp.copy(Number.isFinite(r.x + r.y + r.z) ? r : new THREE.Vector3());
        S.o[i].copy(pp);
      });
    }
    if (Math.abs(wilt - this._wiltApplied) > 0.01) this._colors();
    this._petals(dt, kick, av);
    this._layout();
  }

  /** The strands' nodes into the mesh, the flowers after them. */
  _layout() {
    const P = this.body.P, p = this.S.p;
    for (let i = 0; i < p.length; i++) (P[i * 3] = p[i].x), (P[i * 3 + 1] = p[i].y), (P[i * 3 + 2] = p[i].z);
    this.body.dress();
  }

  _petals(dt, kick, a) {
    const wilt = GARLAND_UNIFORMS.uWilt.value;
    this._petalT -= dt * (1 + wilt * 6 + kick * 2);
    if (this._petalT <= 0 && this.petals.length < PETALS) {
      this._petalT = 18 + Math.random() * 30;
      const p = this.S.p[2 + ((Math.random() * 15) | 0)].clone(); // somewhere on the loop
      this.petals.push({ p, v: new THREE.Vector3((Math.random() - 0.5) * 0.05, 0, (Math.random() - 0.5) * 0.05), rot: Math.random() * 6, spin: (Math.random() - 0.5) * 6, life: 0, landed: false, floor: this._floorBelow(p), brown: wilt > 0.3 });
    }
    const body = this.group.parent;
    body.getWorldQuaternion(_q).invert();
    for (let i = this.petals.length - 1; i >= 0; i--) {
      const P = this.petals[i];
      P.life += dt;
      if (!P.landed) {
        // flutter: terminal velocity ~0.5 m/s with side-slip
        P.v.addScaledVector(a, dt * 0.25);
        P.v.multiplyScalar(Math.exp(-dt * 3.2));
        P.v.x += Math.sin(P.life * 7 + P.rot) * dt * 0.25;
        P.p.addScaledVector(P.v, dt);
        P.rot += P.spin * dt;
        if (P.p.y <= P.floor) {
          P.p.y = P.floor + 0.001;
          P.landed = true;
        }
      }
      if (P.life > 50) {
        this.petals.splice(i, 1);
        continue;
      }
    }
    if (!this.petals.length && !this._shed) return;
    this._shed = this.petals.length;
    const { p: Q, n } = this._petal, pos = this.body.P, nor = this.body.N, col = this.mesh.geometry.attributes.color, F = this._fresh;
    for (let k = 0; k < PETALS; k++) {
      const P = this.petals[k], o = this._petal0 + k * n;
      if (P) {
        _q.setFromEuler(P.landed ? _e.set(-Math.PI / 2, 0, P.rot) : _e.set(Math.sin(P.life * 5) * 0.8 - 0.6, P.rot, Math.cos(P.life * 4) * 0.6));
        _s.setScalar(0.009 * this.scale * (1 - smoothstep(42, 50, P.life)));
        _m.compose(P.p, _q, _s);
        _n.set(0, 0, 1).applyQuaternion(_q);
      }
      for (let v = 0; v < n; v++) {
        if (P) _v.set(Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2]).applyMatrix4(_m);
        else _v.copy(this.S.p[2]);
        const i = (o + v) * 3;
        (pos[i] = _v.x), (pos[i + 1] = _v.y), (pos[i + 2] = _v.z);
        if (!P) continue;
        (nor[i] = _n.x), (nor[i + 1] = _n.y), (nor[i + 2] = _n.z);
        if (P.brown !== this._tan[k]) col.setXYZ(o + v, F[i] * (P.brown ? BROWN.r : 1), F[i + 1] * (P.brown ? BROWN.g : 1), F[i + 2] * (P.brown ? BROWN.b : 1));
      }
      if (P && P.brown !== this._tan[k]) (this._tan[k] = P.brown), (col.needsUpdate = true);
    }
  }

  /** Landing height below a point: one raycast against the cabin (cached per spawn). */
  _floorBelow(p) {
    if (this.S.floorY !== null) return this.S.floorY + 0.001;
    const t = this.taxi;
    const ray = Garland._ray || (Garland._ray = new THREE.Raycaster());
    const body = this.group.parent;
    const o = body.localToWorld(p.clone());
    ray.set(o, new THREE.Vector3(0, -1, 0).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion())));
    ray.far = 1.2;
    const targets = t.cabinSurfaces?.() || [];
    const hit = ray.intersectObjects(targets, false).find((h) => h.distance > 0.02);
    if (!hit) return p.y - 0.6;
    return body.worldToLocal(hit.point.clone()).y;
  }

  dispose() {
    this.group.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

// ---------------------------------------------------------------------------
// Amulets (พระเครื่อง) on chains
// ---------------------------------------------------------------------------
function archShape(w, h, kind) {
  const s = new THREE.Shape();
  if (kind === 'coin') {
    s.absarc(0, 0, w / 2, 0, Math.PI * 2, false);
    return s;
  }
  if (kind === 'rect') {
    const r = w * 0.18;
    s.moveTo(-w / 2 + r, -h / 2);
    s.lineTo(w / 2 - r, -h / 2);
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r);
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r);
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  }
  // 'arch': ซุ้มกอ / pointed-arch niche shape
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h * 0.12);
  s.bezierCurveTo(w / 2, h * 0.36, w * 0.18, h * 0.4, 0, h / 2);
  s.bezierCurveTo(-w * 0.18, h * 0.4, -w / 2, h * 0.36, -w / 2, h * 0.12);
  s.closePath();
  return s;
}

/**
 * A framed amulet: bevelled metal frame (extruded with a window), the clay / metal tablet
 * with its painted face behind a glass front, and a bail (ห่วง) at the top. Origin = the
 * top of the bail, hanging along -Y.
 */
export function buildAmulet(opts = {}) {
  const M = garlandMaterials();
  const kind = opts.kind || 'arch';
  const w = opts.w ?? 0.024, h = kind === 'coin' ? w : opts.h ?? 0.034, d = opts.d ?? 0.0055;
  const metal = M[opts.metal || 'gold'];
  const g = new THREE.Group();
  g.name = 'amulet';
  const body = new THREE.Group();
  body.position.y = -0.006 - h / 2 - 0.0015;
  g.add(body);
  // frame: outer shape with the window cut out, bevelled
  const outer = archShape(w, h, kind);
  const inner = archShape(w - 0.004, h - 0.004, kind);
  outer.holes.push(new THREE.Path(inner.getPoints(24).reverse()));
  const frame = new THREE.ExtrudeGeometry(outer, { depth: d, bevelEnabled: true, bevelThickness: 0.0009, bevelSize: 0.0007, bevelSegments: 2, curveSegments: 20 });
  frame.translate(0, 0, -d / 2);
  body.add(new THREE.Mesh(frame, metal));
  // back plate
  const back = new THREE.ExtrudeGeometry(archShape(w - 0.002, h - 0.002, kind), { depth: 0.0008, bevelEnabled: false, curveSegments: 20 });
  back.translate(0, 0, -d / 2);
  body.add(new THREE.Mesh(back, metal));
  // the tablet (painted face) recessed in the window, both sides
  const faceTex = (() => {
    try {
      return signTex('amulet_face', {});
    } catch (e) {
      return null;
    }
  })();
  const faceMat = paintedMaterial({ map: faceTex, normalMap: faceTex?.userData?.normalMap || null, color: faceTex ? (opts.tint ?? 0xffffff) : 0x8a6a3a, roughness: 0.6, brush: 0.15, name: 'amulet_face' });
  const faceShape = archShape(w - 0.0045, h - 0.0045, kind);
  const faceGeo = new THREE.ShapeGeometry(faceShape, 20);
  // uv 0..1 over the face
  const uv = faceGeo.attributes.uv, pa = faceGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pa.getX(i) / (w - 0.0045) + 0.5, pa.getY(i) / (h - 0.0045) + 0.5);
  for (const sz of [1, -1]) {
    const f = new THREE.Mesh(faceGeo, faceMat);
    f.position.z = sz * (d / 2 - 0.0012);
    if (sz < 0) f.rotation.y = Math.PI;
    body.add(f);
    const gl = new THREE.Mesh(faceGeo, M.glass);
    gl.position.z = sz * (d / 2 + 0.0002);
    if (sz < 0) gl.rotation.y = Math.PI;
    gl.renderOrder = 3;
    body.add(gl);
  }
  // bail: a ring through the top of the frame + a collar
  const bail = new THREE.TorusGeometry(0.0034, 0.0009, 8, 20);
  const bm = new THREE.Mesh(bail, metal);
  bm.position.y = -0.0035;
  bm.rotation.y = Math.PI / 2;
  g.add(bm);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0022, 0.003, 10), metal);
  collar.position.y = body.position.y + h / 2 + 0.0008;
  g.add(collar);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  g.userData.length = -body.position.y + h / 2;
  return g;
}

let _linkGeo = null;
/** One oval chain link (a stretched torus), long axis +Y. */
function linkGeometry() {
  if (_linkGeo) return _linkGeo;
  _linkGeo = new THREE.TorusGeometry(0.0016, 0.00042, 6, 14);
  _linkGeo.scale(1, 1.55, 1);
  return _linkGeo;
}

/** Amulets hanging from one point on fine chains (verlet), each link modelled. */
export class AmuletCluster {
  constructor(taxi, parent, at, specs) {
    this.taxi = taxi;
    this.group = new THREE.Group();
    this.group.name = 'amulets';
    parent.add(this.group);
    const S = (this.S = new Strands());
    this.items = [];
    const linkLen = 0.0042;
    let totalLinks = 0;
    for (const sp of specs) {
      const top = S.node(at.clone().add(new THREE.Vector3(sp.dx ?? 0, 0, sp.dz ?? 0)), true);
      const chain = [top];
      const n = Math.max(2, Math.round(sp.len / linkLen));
      for (let k = 1; k <= n; k++) {
        const id = S.node(S.p[top].clone().add(new THREE.Vector3(0, -k * linkLen, 0)));
        S.link(chain[chain.length - 1], id);
        chain.push(id);
      }
      const am = buildAmulet(sp);
      this.group.add(am);
      totalLinks += n;
      this.items.push({ chain, mesh: am, twist: sp.twist ?? 0 });
    }
    const M = garlandMaterials();
    this.links = new THREE.InstancedMesh(linkGeometry(), M[specs[0]?.chainMetal || 'brass'], totalLinks);
    this.links.frustumCulled = false;
    this.group.add(this.links);
  }
  step(dt, accX, accZ, kick = 0) {
    const body = this.group.parent;
    body.getWorldQuaternion(_q).invert();
    const a = (this._a || (this._a = new THREE.Vector3())).set(0, -9.81, 0).applyQuaternion(_q);
    a.x -= accX;
    a.z -= accZ;
    this.S.step(Math.min(dt, 1 / 20), a, kick + 0.03, 0.992);
    const S = this.S;
    let k = 0;
    for (const it of this.items) {
      const ch = it.chain;
      for (let s = 1; s < ch.length; s++) {
        _t.subVectors(S.p[ch[s]], S.p[ch[s - 1]]);
        _q.setFromUnitVectors(UPY, _t.clone().normalize());
        // alternate links turn 90 degrees about the chain
        if (s % 2) _q.multiply(_q2.setFromAxisAngle(UPY, Math.PI / 2));
        _w.lerpVectors(S.p[ch[s]], S.p[ch[s - 1]], 0.5);
        _m.compose(_w, _q, _s.set(1, 1, 1));
        this.links.setMatrixAt(k++, _m);
      }
      // the amulet hangs from the last link, along the last segment
      const e = ch.length - 1;
      _t.subVectors(S.p[ch[e - 1]], S.p[ch[e]]).normalize(); // up along the chain
      _q.setFromUnitVectors(UPY, _t);
      _q.multiply(_q2.setFromAxisAngle(UPY, it.twist + Math.sin(performance.now() * 0.0004 + it.twist) * 0.25));
      it.mesh.position.copy(S.p[ch[e]]);
      it.mesh.quaternion.copy(_q);
    }
    this.links.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.group.removeFromParent();
    this.links.dispose();
  }
}

// ---------------------------------------------------------------------------
// Ignition key (modelled): extruded blade with cut bitting, rubber-covered bow with a ring
// hole, split ring and a small amulet tag. +Z points out of the lock.
// ---------------------------------------------------------------------------
export function buildKeyModel(swings) {
  const M = garlandMaterials();
  const key = new THREE.Group();
  key.name = 'key';
  // blade profile in (z, y): shoulder at z = 0.004, tip at z = -0.022 (inside the lock)
  const blade = new THREE.Shape();
  const cuts = [0.0, -0.0015, 0.0005, -0.002, -0.0005, -0.0018, 0.0];
  blade.moveTo(0.004, -0.0042);
  blade.lineTo(-0.019, -0.0042);
  blade.lineTo(-0.023, -0.0012);
  blade.lineTo(-0.023, 0.0016);
  for (let k = 0; k < cuts.length; k++) {
    const z = -0.021 + k * 0.0034;
    blade.lineTo(z, 0.003 + cuts[k]);
    blade.lineTo(z + 0.0017, 0.0042 + cuts[k] * 0.5);
  }
  blade.lineTo(0.004, 0.0042);
  blade.closePath();
  const bg = new THREE.ExtrudeGeometry(blade, { depth: 0.0018, bevelEnabled: true, bevelThickness: 0.0002, bevelSize: 0.0002, bevelSegments: 1 });
  // shape space (x->z, y->y), extrude along x
  bg.rotateY(-Math.PI / 2);
  bg.translate(0.0009, 0, 0);
  // groove along the blade
  const bladeMesh = new THREE.Mesh(bg, M.silver);
  key.add(bladeMesh);
  // bow: rounded trapezoid, black rubber, ring hole
  const bow = new THREE.Shape();
  bow.moveTo(-0.009, 0.004);
  bow.bezierCurveTo(-0.012, 0.014, -0.012, 0.026, 0, 0.03);
  bow.bezierCurveTo(0.012, 0.026, 0.012, 0.014, 0.009, 0.004);
  bow.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0.0235, 0.0026, 0, Math.PI * 2, true);
  bow.holes.push(hole);
  const bowG = new THREE.ExtrudeGeometry(bow, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 3, curveSegments: 16 });
  // shape (x, y) -> key (y, z): bow stands out of the lock along +Z
  bowG.translate(0, 0, -0.003);
  bowG.rotateX(Math.PI / 2); // shape y -> +Z (out of the lock)
  bowG.rotateZ(Math.PI / 2); // flat in the blade's plane (thin along X)
  const bowMat = paintedMaterial({ color: 0x141312, roughness: 0.55, brush: 0.15, name: 'key_bow' });
  key.add(new THREE.Mesh(bowG, bowMat));
  // split ring through the hole + a small brass amulet tag on two links
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0085, 0.0007, 6, 28), M.silver);
  ring.position.set(0, -0.0075, 0.0235); // threaded through the hole, hanging below the bow
  key.add(ring);
  const kp = new THREE.Group();
  kp.position.set(0, -0.0145, 0.0235);
  const tag = buildAmulet({ kind: 'coin', w: 0.014, d: 0.003, metal: 'brass', variant: 2 });
  kp.add(tag);
  key.add(kp);
  if (swings) swings.push(new PendulumSwing(kp, 0.02, 3));
  key.visible = false;
  return key;
}

/** Small pendulum (key fob): same step() signature as the garland. */
export class PendulumSwing {
  constructor(pivot, length, damping = 1.6) {
    this.pivot = pivot;
    this.len = length;
    this.ax = this.az = this.vx = this.vz = 0;
    this.damping = damping;
  }
  step(dt, accX, accZ, kick = 0) {
    const g = 9.81, L = this.len;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vx += (-(g / L) * Math.sin(this.ax) + (accZ / L) * Math.cos(this.ax) - this.damping * this.vx) * h + kick * (Math.random() - 0.5) * 0.4;
      this.vz += (-(g / L) * Math.sin(this.az) - (accX / L) * Math.cos(this.az) - this.damping * this.vz) * h + kick * (Math.random() - 0.5) * 0.4;
      this.ax += this.vx * h;
      this.az += this.vz * h;
    }
    this.ax = clamp(this.ax, -1.2, 1.2);
    this.az = clamp(this.az, -1.2, 1.2);
    this.pivot.rotation.x = this.ax;
    this.pivot.rotation.z = this.az;
  }
}
