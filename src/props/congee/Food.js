// What Ton eats and drinks, in close-up. All in metres, origin on the table.
//   new Congee(seed)                     object; level 1..0; surfaceAt(x, z); dig(x, z) -> { amount, yolk }; update(dt)
//   createSpoon()                        { object, tip, fill(k, yolk), drip(k) }   bowl of the spoon at -Z, handle +Z
//   createCup('water' | 'coffee')        { object, level, update(dt) }             the liquid stays level when the cup tilts
// The porridge is a height field over the bowl's own inside profile, wearing the photo of real rice porridge, with
// swollen broken grains standing in it and thin rice water between them: a spoon leaves a hole that closes slowly,
// the level sinks, a film stays on the wall. The yolk breaks when the spoon touches it and runs into the rice.
import * as THREE from 'three';
import { GLASS, mat } from '../lib/materials.js';
import { assetParts } from '../lib/assets.js';
import { lathe } from '../lib/kit.js';
import { paintedMaterial } from '../../render/index.js';
import { makeRng, noise, clamp, smoothstep, lerp } from '../../core/math.js';

// inside of the bowl: height -> radius
const PROFILE = [[0.0102, 0.004], [0.0112, 0.03], [0.0127, 0.0425], [0.0186, 0.0572], [0.0258, 0.0637], [0.0334, 0.0682], [0.0408, 0.0711], [0.0482, 0.073], [0.0558, 0.0743], [0.0655, 0.0757]];
const FULL = 0.0465, EMPTY = 0.0112, N = 40, SIZE = 0.16;
const NA = 96, NR = 34, UV = 1 / 0.1;
const YOLK = new THREE.Color(0.74, 0.34, 0.045);
const BASE = [0.79, 0.805, 0.8];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

const radiusAt = (y) => {
  for (let i = 1; i < PROFILE.length; i++) if (y <= PROFILE[i][0]) { const [a, r] = PROFILE[i - 1], [b, q] = PROFILE[i]; return lerp(r, q, clamp((y - a) / (b - a))); }
  return PROFILE[PROFILE.length - 1][1];
};
/** The scans' shared material reads vertex colours: give a bare model white ones once. */
export const tinted = (geo) => (geo.attributes.color ? geo : white(geo));
const one = (id) => {
  const g = new THREE.Group();
  for (const p of assetParts(id) || []) { const m = new THREE.Mesh(tinted(p.geo), p.mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
};
const white = (geo, c = 1) => { geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).map((_, i) => (c.length ? c[i % 3] : c)), 3)); return geo; };
// the everyday deep bowl: heavy cream glaze, bare turned foot, two blue bands, a worn brown lip; the inside is PROFILE
export const bowlGeometry = (seg = 72) => {
  const out = [[0, 0.0045], [0.0285, 0.004], [0.03, 0.0005], [0.0345, 0], [0.0355, 0.0035], [0.0365, 0.008], [0.0485, 0.0115], [0.0575, 0.0172], [0.0642, 0.0248], [0.0692, 0.0335], [0.0727, 0.0425], [0.0751, 0.052], [0.0752, 0.0524], [0.0755, 0.0534], [0.0756, 0.0538], [0.0759, 0.0552], [0.076, 0.0556], [0.0762, 0.0562], [0.0763, 0.0566], [0.0779, 0.0655], [0.0786, 0.0688], [0.0789, 0.0702], [0.0782, 0.0712], [0.077, 0.0708]];
  const geo = white(lathe([...out, ...PROFILE.map(([y, r]) => [r, y]).reverse(), [0, 0.0102]], seg)), P = geo.attributes.position, C = geo.attributes.color;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z), foot = y < 0.004 && r > 0.027, outer = r > 0.0745, n = noise.noise2D(x * 60, z * 60) * 0.12;
    const band = outer && ((y > 0.0523 && y < 0.0536) || (y > 0.0555 && y < 0.0563));
    C.setXYZ(i, ...(foot ? [0.3, 0.22, 0.15] : y > 0.0698 ? [0.26 + n, 0.17 + n * 0.8, 0.1 + n * 0.6] : band ? [0.1 + n * 0.5, 0.17 + n * 0.5, 0.36 + n * 0.5] : [0.7, 0.68, 0.61]));
  }
  return geo;
};
const riceMat = () => assetParts('cg_rice')?.[0].mat || mat('glaze');
// rice water: thin, cloudy, wet
let _water = null;
// (the porridge's own relief breaks the lamp into wet glints)
const waterMat = () => (_water ||= paintedMaterial({ color: 0xe4e0d6, normalMap: riceMat().normalMap, normalScale: 2.5, roughness: 0.28, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false, brush: 0, dirt: 0, puddles: 0, name: 'riceWater', _patch: GLASS, _key: 'propGlass' }));
let _grain = null;
const grainMat = () => (_grain ||= paintedMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.24, brush: 0, dirt: 0, puddles: 0, name: 'riceGrain' }));

export class Congee {
  constructor(seed = 1) {
    const rng = (this.rng = makeRng(seed * 31 + 7));
    this.object = new THREE.Group();
    this.object.name = 'congee';
    const bowl = new THREE.Mesh(bowlGeometry(), mat('glaze'));
    bowl.castShadow = bowl.receiveShadow = true;
    this.object.add(bowl);
    this.level = 1;
    this.shown = 1;
    this.d = new Float32Array(N * N); // dents (m)
    this.y = new Float32Array(N * N); // yolk in the rice 0..1
    this.t = 0;
    this.dirty = 2;
    this.yolk = { x: 0.016, z: -0.02, k: 0, broken: false, left: 1 };
    // surface: a disc of rings, clipped to the bowl's radius at its own level
    const pos = new Float32Array((1 + NR * NA) * 3), uv = new Float32Array((1 + NR * NA) * 2), idx = [];
    for (let j = 0; j < NA; j++) { idx.push(0, 1 + ((j + 1) % NA), 1 + j); for (let i = 0; i < NR - 1; i++) { const p = 1 + i * NA + j, q = 1 + i * NA + ((j + 1) % NA); idx.push(p, q, p + NA, q, q + NA, p + NA); } }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setIndex(idx);
    this.surface = new THREE.Mesh(geo, riceMat());
    this.surface.receiveShadow = true;
    this.surface.frustumCulled = false;
    this.object.add(this.surface);
    // the water stands a little lower than the grains and climbs the glaze at the edge
    const wg = new THREE.RingGeometry(0.0001, 1, NA, 14).rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, waterMat());
    this.water.renderOrder = 1;
    this.water.receiveShadow = true;
    this.water.frustumCulled = false;
    this.object.add(this.water);
    this._film();
    this._egg();
    this._toppings(rng);
    this.update(0.001);
  }

  // what sticks to the wall above the level: one strip on the bowl's profile with a ragged upper edge
  _film() {
    const M = 7, pos = new Float32Array((NA + 1) * M * 3), idx = [];
    for (let j = 0; j < NA; j++) for (let i = 0; i < M - 1; i++) { const p = j * M + i; idx.push(p, p + M, p + 1, p + 1, p + M, p + M + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((NA + 1) * M * 2), 2));
    white(geo, 0.6);
    geo.setIndex(idx);
    this.film = new THREE.Mesh(geo, riceMat());
    this.film.receiveShadow = true;
    this.film.frustumCulled = false;
    this.filmRows = M;
    this.object.add(this.film);
  }

  _egg() {
    // one photo of a real egg over both: the yolk a low dome, the white a thin ragged skirt under it
    const eggUV = (x, z) => [0.375 + x * 0.119, 0.375 + z * 0.119];
    const pos = [], uv = [], idx = [], K = 26, L = 9;
    for (let i = 0; i <= L; i++) for (let j = 0; j < K; j++) {
      const a = (j / K) * Math.PI * 2, b = (i / L) * Math.PI * 0.5, r = Math.sin(b);
      pos.push(Math.cos(a) * r, Math.cos(b) ** 0.8, Math.sin(a) * r);
      uv.push(...eggUV(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55));
    }
    for (let i = 0; i < L; i++) for (let j = 0; j < K; j++) { const p = i * K + j, q = i * K + ((j + 1) % K); idx.push(p, q, p + K, q, q + K, p + K); }
    const dome = new THREE.BufferGeometry();
    dome.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    dome.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    dome.setIndex(idx);
    dome.computeVertexNormals();
    white(dome);
    this.yolkMesh = new THREE.Mesh(dome, assetParts('cg_egg')?.[0].mat || mat('glaze'));
    this.yolkMesh.castShadow = true;
    this.object.add(this.yolkMesh);
    const wp = [0, 1, 0], wu = [...eggUV(0, 0)], wi = [], W = 56, rows = 8;
    for (let i = 1; i <= rows; i++) for (let j = 0; j < W; j++) {
      const a = (j / W) * Math.PI * 2, e = 1 + noise.noise2D(Math.cos(a) * 1.4 + 3, Math.sin(a) * 1.4) * 0.34 + noise.noise2D(Math.cos(a) * 4, Math.sin(a) * 4) * 0.12, r = (i / rows) * e;
      const u = i / rows, v = u < 0.45 ? u * 1.33 : 0.6 + (u - 0.45) * 0.38; // (the photo's white ends at 0.8)
      wu.push(...eggUV(Math.cos(a) * v, Math.sin(a) * v));
      wp.push(Math.cos(a) * r, (1 - (i / rows) ** 3) * (0.8 + 0.3 * noise.noise2D(Math.cos(a) * r * 3, Math.sin(a) * r * 3)), Math.sin(a) * r);
    }
    for (let j = 0; j < W; j++) { wi.push(0, 1 + ((j + 1) % W), 1 + j); for (let i = 0; i < rows - 1; i++) { const p = 1 + i * W + j, q = 1 + i * W + ((j + 1) % W); wi.push(p, q, p + W, q, q + W, p + W); } }
    const skirt = new THREE.BufferGeometry();
    skirt.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
    skirt.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2));
    skirt.setIndex(wi);
    skirt.computeVertexNormals();
    white(skirt, 1.05);
    this.white = new THREE.Mesh(skirt, this.yolkMesh.material);
    this.white.receiveShadow = true;
    this.object.add(this.white);
  }

  _toppings(rng) {
    // ginger: split matchsticks, a little curled
    const strand = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.0125, 0, 0), new THREE.Vector3(-0.004, 0.0024, 0.0016), new THREE.Vector3(0.005, 0.0018, -0.001), new THREE.Vector3(0.0125, -0.0006, 0.0012)]), 10, 0.00082, 4);
    // spring onion: a hollow ring cut across, dark skin outside, pale and wet inside
    const ring = lathe([[0.0021, 0], [0.0029, 0.0001], [0.0036, 0.0002], [0.0037, 0.0014], [0.0036, 0.0028], [0.0029, 0.003], [0.0021, 0.0029], [0.002, 0.0015], [0.0021, 0]], 16);
    white(ring);
    for (let i = 0; i < ring.attributes.position.count; i++) { const q = clamp((Math.hypot(ring.attributes.position.getX(i), ring.attributes.position.getZ(i)) - 0.002) / 0.0017), l = lerp(1.75, 0.62, q); ring.attributes.color.setXYZ(i, l * lerp(1.25, 1, q), l, l * lerp(1.7, 1, q)); }
    // a grain of rice boiled until it burst: short, waisted, split
    const grain = new THREE.SphereGeometry(1, 9, 6), gp = grain.attributes.position;
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), w = 0.8 + 0.25 * Math.cos(x * 2.6 + 0.4) - 0.16 * Math.exp(-(z * z) * 22) * Math.max(0, y); gp.setXYZ(i, x * 0.0025 + z * z * 0.0004, y * 0.0014 * w, z * 0.00145 * w); }
    grain.computeVertexNormals();
    const mk = (geo, n, cols, [cx, cz, R], m, scale, tilt = 1, up = 0.004) => {
      const im = new THREE.InstancedMesh(tinted(geo), m, n);
      im.receiveShadow = true;
      im.frustumCulled = false;
      const list = [];
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * R;
        let x = Math.cos(a) * r + cx, z = Math.sin(a) * r + cz;
        const f = Math.hypot(x, z);
        if (f > 0.066) { x *= 0.062 / f; z *= 0.062 / f; }
        list.push({ x, z, up: rng() * up - (up < 0.002 ? 0.0008 : 0), q: new THREE.Quaternion().setFromEuler(_e.set((rng() - 0.5) * 1.1 * tilt, rng() * 6.28, (rng() - 0.5) * 0.7 * tilt)), s: scale(rng), on: true, soak: up < 0.002 });
        im.setColorAt(i, _c.set(cols[i % cols.length]).multiplyScalar(0.85 + rng() * 0.3));
      }
      im.userData.list = list;
      this.object.add(im);
      return im;
    };
    this.tops = [
      mk(strand, 30, [0xe2cc92, 0xeadba8, 0xd8c07c], [-0.012, 0.03, 0.02], mat('flower'), (q) => 0.7 + q() * 0.55),
      mk(ring, 52, [0x5f8a2e, 0x86ab4e, 0x4a7426, 0x9dbb68], [0.004, 0.012, 0.05], mat('flower'), (q) => { const w = 0.6 + q() * 0.75; return [w * (0.8 + q() * 0.4), 0.5 + q() * q() * 2.2, w]; }),
      mk(grain, 520, [0xb4b0a2, 0xa8a496, 0xc2beb2], [0, 0, 0.069], grainMat(), (q) => { const w = 0.62 + q() * 0.6; return [w * (0.6 + q() * 0.6), w * 1.15, w]; }, 0.45, 0.0005),
    ];
    // minced pork in pinches, half sunk; sliced cruller
    const put = (id, at, m = assetParts(id)) => {
      if (!m) return;
      const im = new THREE.InstancedMesh(tinted(m[0].geo), m[0].mat, at.length);
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      im.userData.list = at.map(([x, z, a, up, s]) => ({ x, z, up, q: new THREE.Quaternion().setFromEuler(_e.set((rng() - 0.5) * 0.5, a, (rng() - 0.5) * 0.4)), s, on: true, big: true }));
      if (id === 'cg_pork') for (let i = 0; i < at.length; i++) im.setColorAt(i, _c.setRGB(1.3, 1.24, 1.2));
      this.object.add(im);
      this.tops.push(im);
    };
    put('cg_pork', [[-0.026, 0.004, 0.4, -0.0085, 0.0115], [-0.008, -0.008, 2.1, -0.0075, 0.0098], [-0.036, 0.022, 3.3, -0.0075, 0.0095], [0.03, 0.026, 1.2, -0.008, 0.0108], [0.042, 0.008, 5.1, -0.0068, 0.0088], [0.012, 0.046, 4.2, -0.007, 0.009], [-0.052, 0.004, 0.9, -0.006, 0.0078]]);
    put('cg_dough', [[-0.043, -0.027, 0.75, 0.0002, 0.36], [-0.021, -0.046, 1.95, 0.001, 0.32]]);
  }

  get y0() { return lerp(EMPTY, FULL, this.shown); }
  _cell(f, x, z) {
    const u = clamp((x / SIZE + 0.5) * (N - 1), 0, N - 1.001), v = clamp((z / SIZE + 0.5) * (N - 1), 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * N + i;
    return (f[p] * (1 - a) + f[p + 1] * a) * (1 - b) + (f[p + N] * (1 - a) + f[p + N + 1] * a) * b;
  }
  surfaceAt(x, z) {
    const R = radiusAt(this.y0), r = Math.hypot(x, z) / R;
    const floor = this._floor(Math.hypot(x, z));
    return Math.max(floor, this.y0 + this._cell(this.d, x, z) + noise.noise2D(x * 70, z * 70) * 0.0009 + noise.noise2D(x * 190, z * 190) * 0.0006 + smoothstep(0.9, 1, r) * 0.0011);
  }
  _floor(r) {
    for (let i = 1; i < PROFILE.length; i++) if (r <= PROFILE[i][1]) return lerp(PROFILE[i - 1][0], PROFILE[i][0], clamp((r - PROFILE[i - 1][1]) / (PROFILE[i][1] - PROFILE[i - 1][1]))) + 0.0006;
    return 0;
  }

  /** A spoonful from (x, z). */
  dig(x, z, amount = 1 / 15) {
    const got = Math.min(this.level, amount);
    if (got <= 0.001) return { amount: 0, yolk: 0 };
    this.level = Math.max(0, this.level - got);
    let yk = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = (i / (N - 1) - 0.5) * SIZE - x, dz = (j / (N - 1) - 0.5) * SIZE - z, r = Math.hypot(dx / 0.02, dz / 0.026);
      if (r > 2) continue;
      const p = j * N + i;
      this.d[p] += -0.0125 * Math.exp(-r * r * 1.6) + 0.0026 * Math.exp(-((r - 1.25) ** 2) * 9);
      if (r < 1) yk = Math.max(yk, this.y[p]);
    }
    const Y = this.yolk, near = Math.hypot(Y.x - x, Y.z - z);
    if (near < 0.034 && !Y.broken) { Y.broken = true; yk = 1; }
    if (near < 0.026 && Y.broken) Y.left = Math.max(0, Y.left - 0.34);
    for (const im of this.tops) for (const q of im.userData.list) if (q.on && !q.soak && Math.hypot(q.x - x, q.z - z) < (q.big ? 0.017 : 0.013)) q.on = false;
    this.dirty = 6;
    return { amount: got, yolk: Math.max(yk, near < 0.03 ? 0.8 : 0) };
  }

  update(dt) {
    if (!(dt > 0)) return;
    this.t += dt;
    const Y = this.yolk;
    if (Y.broken && Y.k < 1) { Y.k = Math.min(1, Y.k + dt / 1.5); this.dirty = Math.max(this.dirty, 5); }
    if (Math.abs(this.shown - this.level) > 1e-4) { this.shown += (this.level - this.shown) * (1 - Math.exp(-dt * 3)); this.dirty = Math.max(this.dirty, 1); }
    if (this.dirty <= 0) return;
    this.dirty -= dt;
    // thick: the hole creeps shut and what is left of it stays for a while
    const { d, y } = this, kd = Math.min(0.24, dt * 1.5), fade = Math.exp(-dt / 5);
    if (Y.broken) {
      const add = dt * 1.5 * (1 - Y.k) * 3;
      if (add > 0) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const dx = (i / (N - 1) - 0.5) * SIZE - Y.x, dz = (j / (N - 1) - 0.5) * SIZE - Y.z, w = 0.017 * (1 + 0.35 * noise.noise2D(dx * 60 + 2, dz * 60)), r2 = (dx * dx + dz * dz) / (w * w); if (r2 < 5) y[j * N + i] = Math.min(1, y[j * N + i] + add * Math.exp(-r2)); }
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const p = j * N + i;
      d[p] += ((d[p - 1] + d[p + 1] + d[p - N] + d[p + N]) / 4 - d[p]) * kd;
      d[p] *= fade;
      y[p] += ((y[p - 1] + y[p + 1] + y[p - N] + y[p + N]) / 4 - y[p]) * kd * 0.35;
    }
    this._shape();
  }

  _shape() {
    const g = this.surface.geometry, P = g.attributes.position, U = g.attributes.uv, C = g.attributes.color, R = radiusAt(this.y0) - 0.0004;
    for (let n = 0; n < P.count; n++) {
      const i = n ? Math.floor((n - 1) / NA) + 1 : 0, a = n ? (((n - 1) % NA) / NA) * Math.PI * 2 : 0, r = (i / NR) ** 0.92 * R, x = Math.cos(a) * r, z = Math.sin(a) * r;
      P.setXYZ(n, x, this.surfaceAt(x, z), z);
      U.setXY(n, x * UV + 0.31, z * UV + 0.2);
      const k = smoothstep(0.04, 0.75, this._cell(this.y, x, z)), wet = 1 - clamp(-this._cell(this.d, x, z) * 28, 0, 0.3);
      C.setXYZ(n, lerp(BASE[0], YOLK.r, k) * wet, lerp(BASE[1], YOLK.g, k) * wet, lerp(BASE[2], YOLK.b, k) * wet);
    }
    P.needsUpdate = U.needsUpdate = C.needsUpdate = true;
    g.computeVertexNormals();
    // film
    const F = this.film.geometry, fp = F.attributes.position, fu = F.attributes.uv, M = this.filmRows, y = this.y0;
    for (let j = 0; j <= NA; j++) for (let i = 0; i < M; i++) {
      const a = ((j % NA) / NA) * Math.PI * 2, top = y + (FULL + 0.001 - y) * clamp(0.62 + noise.noise2D(Math.cos(a) * 3.4, Math.sin(a) * 3.4) * 0.5 + noise.noise2D(Math.cos(a) * 11, Math.sin(a) * 11) * 0.22, 0.05, 1);
      const h = lerp(y - 0.001, top, i / (M - 1)), r = radiusAt(h) - 0.0005 - 0.0007 * Math.sin((i / (M - 1)) * 3.14) * (1 + noise.noise2D(a * 9, h * 300)) + (i === M - 1 ? 0.0009 : 0);
      fp.setXYZ(j * M + i, Math.cos(a) * r, h, Math.sin(a) * r);
      fu.setXY(j * M + i, a * 0.8, h * UV);
    }
    fp.needsUpdate = fu.needsUpdate = true;
    F.computeVertexNormals();
    this.film.visible = this.shown < 0.985;
    // rice water: level over the grains, sagging into the spoon's hole, a meniscus on the glaze
    const W = this.water.geometry.attributes.position, Rw = R + 0.0006;
    for (let n = 0; n < W.count; n++) {
      const q = Math.floor(n / (NA + 1)) / 14, a = ((n % (NA + 1)) / NA) * Math.PI * 2, r = q ** 0.8 * Rw, x = Math.cos(a) * r, z = -Math.sin(a) * r;
      W.setXYZ(n, x, y + 0.0002 + Math.min(0, this._cell(this.d, x, z) + 0.0006) * 0.9 + smoothstep(0.93, 1, r / Rw) ** 2 * 0.0021, z);
    }
    W.needsUpdate = true;
    if (!this.wet) { // (once: the full bowl's own scale)
      this.wet = true;
      const Q = this.water.geometry.attributes.uv;
      for (let n = 0; n < W.count; n++) Q.setXY(n, W.getX(n) * UV * 1.6, W.getZ(n) * UV * 1.6);
      Q.needsUpdate = true;
    }
    this.water.geometry.computeVertexNormals();
    // egg
    const Y = this.yolk, k = Y.k, ys = this.surfaceAt(Y.x, Y.z), on = Y.left > 0.02 && this.shown > 0.06;
    this.yolkMesh.visible = this.white.visible = on;
    if (on) {
      const l = Math.cbrt(Y.left);
      this.yolkMesh.position.set(Y.x, ys - 0.0012, Y.z);
      this.yolkMesh.scale.set(0.0165 * lerp(1, 1.25, k) * l, 0.0098 * lerp(1, 0.2, k), 0.0165 * lerp(1, 1.12, k) * l);
      this.white.position.set(Y.x, ys - 0.0006, Y.z);
      this.white.scale.set(0.034 * l, 0.0046, 0.031 * l);
    }
    for (const im of this.tops) {
      im.userData.list.forEach((q, i) => {
        const R1 = R - 0.004, r = Math.hypot(q.x, q.z), f = r > R1 ? R1 / r : 1, x = q.x * f, z = q.z * f;
        if (Array.isArray(q.s)) _s.set(q.s[0], q.s[1], q.s[2]); else _s.setScalar(q.s);
        if (!q.on) _s.setScalar(0);
        const top = this.surfaceAt(x, z);
        im.setMatrixAt(i, _m.compose(_v.set(x, top + q.up, z), q.q, _s));
      });
      im.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const m of [this.surface, this.water, this.film, this.yolkMesh, this.white, ...this.tops.slice(0, 3)]) m.geometry.dispose();
    for (const m of this.tops) m.dispose();
    this.object.removeFromParent();
  }
}

export function createSpoon() {
  const object = one('cg_spoon');
  object.name = 'spoon';
  // the mouthful: a heap filling the bowl of the spoon, lumpy, sagging over the lip
  const K = 30, L = 12, pos = [0, 1, 0], uv = [0, 0], idx = [];
  for (let i = 1; i <= L; i++) for (let j = 0; j < K; j++) {
    const a = (j / K) * Math.PI * 2, r = i / L;
    pos.push(Math.cos(a) * r, Math.sqrt(1 - r * r * 0.96) + noise.noise2D(Math.cos(a) * r * 2.3, Math.sin(a) * r * 2.3) * 0.28 * (1 - r) + noise.noise2D(Math.cos(a) * r * 6.5, Math.sin(a) * r * 9) * 0.13 * (1 - r * r), Math.sin(a) * r);
    uv.push(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.38);
  }
  for (let j = 0; j < K; j++) { idx.push(0, 1 + ((j + 1) % K), 1 + j); for (let i = 0; i < L - 1; i++) { const p = 1 + i * K + j, q = 1 + i * K + ((j + 1) % K); idx.push(p, q, p + K, q, q + K, p + K); } }
  const heap = new THREE.BufferGeometry();
  heap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  heap.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  heap.setIndex(idx);
  heap.computeVertexNormals();
  white(heap, 0.74);
  const load = new THREE.Mesh(heap, riceMat());
  load.castShadow = load.receiveShadow = true;
  load.position.set(0, 0.0075, -0.0535);
  load.visible = false;
  object.add(load);
  // the string that hangs from it and thins until it lets go
  const drip = new THREE.Mesh(white(lathe([[0, 0], [0.55, 0.02], [0.85, 0.07], [0.6, 0.16], [0.34, 0.3], [0.28, 0.5], [0.36, 0.75], [0.8, 0.95], [1.3, 1]], 9), 0.74), riceMat());
  drip.visible = false;
  object.add(drip);
  return {
    object, load,
    fill(k, yolk = 0) {
      load.visible = k > 0.02;
      load.scale.set(0.0155 * Math.sqrt(k), 0.0098 * k, 0.0245 * Math.sqrt(k));
      const C = heap.attributes.color;
      for (let i = 0; i < C.count; i++) { const q = clamp(yolk * 1.3 * (0.5 + 0.5 * noise.noise2D(pos[i * 3] * 1.7 + 4, pos[i * 3 + 2] * 1.7)), 0, 1); C.setXYZ(i, lerp(BASE[0], YOLK.r, q), lerp(BASE[1], YOLK.g, q), lerp(BASE[2], YOLK.b, q)); }
      C.needsUpdate = true;
    },
    /** 0 none .. 1 long and about to break; `down` = world length to the surface */
    drip(k, down) {
      drip.visible = k > 0 && k < 1;
      if (!drip.visible) return;
      const w = 0.0024 * (1 - k * 0.72);
      object.getWorldQuaternion(_q);
      drip.quaternion.copy(_q.invert());
      drip.position.set(0.004, 0.0012, -0.066);
      drip.position.addScaledVector(_v.set(0, -1, 0).applyQuaternion(drip.quaternion), down);
      drip.scale.set(w, down, w);
    },
    dispose() { heap.dispose(); drip.geometry.dispose(); object.removeFromParent(); },
  };
}

export function createCup(kind = 'water') {
  const object = new THREE.Group(), coffee = kind === 'coffee';
  object.name = 'cup_' + kind;
  // pressed steel for water, a chipped enamel mug (scan-textured model, docs/credits/props.md) for coffee
  const mug = coffee && assetParts('cg_mug'), [r, r0, H, base] = mug ? [0.0372, 0.0372, 0.0705, 0.004] : [0.0355, 0.0296, 0.0905, 0.0045];
  const wall = [[0, 0.003], [0.022, 0.0028], [0.026, 0.001], [0.028, 0], [0.0296, 0.001], [0.0304, 0.004], [0.0325, 0.026], [0.0346, 0.05], [0.0357, 0.066], [0.0364, 0.0672], [0.036, 0.0688], [0.0364, 0.0704], [0.0361, 0.0716], [0.0368, 0.086], [0.0376, 0.0884], [0.0384, 0.09], [0.038, 0.0918], [0.037, 0.0922], [0.0361, 0.0905], [0.0354, 0.08], [0.0338, 0.05], [0.0296, 0.007], [0.026, 0.0045], [0, 0.0045]];
  let shell;
  if (mug) {
    shell = new THREE.Mesh(tinted(mug[0].geo), mug[0].mat);
    const b = new THREE.Box3().setFromBufferAttribute(mug[0].geo.attributes.position); // (packed centred on body + ear)
    shell.position.set(-(b.min.x + b.max.z), 0, 0).applyAxisAngle(_v.set(0, 1, 0), 0.9);
    shell.rotation.y = 0.9; // its ear away from the hand that closes round it
  } else shell = new THREE.Mesh(white(lathe(wall, 64), [0.66, 0.61, 0.54]), mat('inox'));
  shell.castShadow = shell.receiveShadow = true;
  object.add(shell);
  // the liquid: a disc held level in the world
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 44).rotateX(-Math.PI / 2), paintedMaterial({ color: coffee ? 0x1b120b : 0x0c1012, roughness: coffee ? 0.09 : 0.03, transparent: !coffee, opacity: coffee ? 1 : 0.5, brush: 0, dirt: 0, puddles: 0, name: 'drink', ...(coffee ? {} : { _patch: GLASS, _key: 'propGlass' }) }));
  object.add(disc);
  const at = (y) => lerp(r0, r, y / H), dark = new THREE.Color(0x1b120b), sweet = new THREE.Color(0x4a3823);
  const api = {
    object, kind, level: 1, mix: 0, stirred: false,
    update(dt) {
      if (coffee) { // the condensed milk comes up as it is stirred
        if (api.stirred && api.mix < 1) api.mix = Math.min(1, api.mix + dt / 6);
        disc.material.color.copy(dark).lerp(sweet, api.mix);
      }
      const y = base + (H * 0.84 - base) * Math.max(0, api.level), s = at(y) - 0.0006;
      disc.visible = api.level > 0.02;
      // stays level: the cup turns around it, up to the wall
      object.getWorldQuaternion(_q);
      _v.set(0, 1, 0).applyQuaternion(_q.invert());
      const tilt = Math.min(1.1, Math.acos(clamp(_v.y, -1, 1))), w = tilt < 0.06 ? s : s / Math.max(0.5, Math.cos(tilt));
      if (_v.y < 0.45) _v.setY(0.45).normalize();
      disc.quaternion.setFromUnitVectors(_s.set(0, 1, 0), _v);
      disc.position.y = y + Math.sin(tilt) * 0.004;
      disc.scale.set(w, 1, w);
    },
    dispose() { if (!mug) shell.geometry.dispose(); disc.geometry.dispose(); disc.material.dispose(); object.removeFromParent(); },
  };
  api.update(0.001);
  return api;
}
