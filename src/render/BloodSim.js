// Liquid blood on a pane (car glass, the player's own eyes): a height field on the GPU plus running drops.
//
// Field (half float, one per pane, only made when the first blood lands on it):
//   R = wet thickness (1 = a fat run, about half a millimetre)   G = dried film stuck to the surface
// Every step: capillary smoothing inside the wet area (never across its edge), slumping downhill where it is
// thicker than the surface can hold (uneven, so it breaks into fingers), drying from the thin parts first, and
// a wiper / hand that takes the film with it, leaves streaks and piles the rest up in front of the blade.
// Running drops are simulated on the CPU (mass, stick-slip, wind, merging with what they cross) and drawn into
// the field as a film trail with a heavy bead at the head.
// Where blood lands and what shape it has is never invented here: every mark is a scan
// (public/assets/textures/blood, docs/credits/textures.md).
//
//   const s = new BloodSim({ size: [w, h] metres, px: 1024 });
//   s.stamp('spatter0', u, v, { w: 0.4, h: 0.4, rot, amount, runs })     s.run(u, v, mass)
//   s.wipeSector({ pivot, a0, a1, r0, r1, dir, wash })                   s.wipeStroke(ax, ay, bx, by, width)
//   s.update(renderer, dt, { wind: [x, y], rain })   s.texture (R wet, G dry)   s.clear()   s.dispose()
//   BLOOD_SURFACE_GLSL: bloodSurface(...) turns a field sample into light.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { clamp, lerp } from '../core/math.js';
import { settings } from '../core/Settings.js';

const DIR = 'assets/textures/blood/';
/** Tiles of the two scan atlases: [atlas, x, y, w, h] in uv (y down from the top of the picture). */
export const BLOOD_TILES = {
  spatter0: ['spatter', 0, 0, 0.5, 0.5], // blow close to the glass: dense, with runs
  spatter1: ['spatter', 0.5, 0, 0.5, 0.5],
  spatter2: ['spatter', 0, 0.5, 0.5, 0.5], // heavy flung drops
  spatter3: ['spatter', 0.5, 0.5, 0.5, 0.5], // fine mist
  print0: ['prints', 0, 0, 0.5, 0.5], // whole hand, fingers up
  print1: ['prints', 0.5, 0, 0.5, 0.5], // a light press
  smear0: ['prints', 0, 0.5, 0.5, 0.25], // dragged along +u
  smear1: ['prints', 0, 0.75, 0.5, 0.25],
  pool: ['prints', 0.5, 0.5, 0.5, 0.5],
};
const reduced = () => settings.get('gore') === 'reduced';

// ---------------------------------------------------------------- the scans
const ATLAS = {};
let _ready = null;
/** Load both atlases (once). Resolves with { spatter, prints } textures; `sites` = where each tile is thick. */
export function loadBloodScans() {
  if (_ready) return _ready;
  if (typeof Image === 'undefined') return (_ready = Promise.resolve(ATLAS));
  _ready = Promise.all(['spatter', 'prints'].map(async (id) => {
    const img = new Image();
    img.src = DIR + id + '.webp';
    await img.decode();
    const t = new THREE.Texture(img);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.name = 'blood_' + id;
    t.needsUpdate = true;
    ATLAS[id] = t;
    // a small copy of the thickness: where the runs start
    const N = 128, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data;
    for (const [k, [a, x, y, w, h]] of Object.entries(BLOOD_TILES)) {
      if (a !== id) continue;
      const pts = [];
      for (let j = Math.round(y * N); j < (y + h) * N; j++) for (let i = Math.round(x * N); i < (x + w) * N; i++) {
        const v = d[(j * N + i) * 4] / 255;
        if (v > 0.06) pts.push([(i + 0.5 - x * N) / (w * N), 1 - (j + 0.5 - y * N) / (h * N), v]);
      }
      pts.sort((p, q) => q[2] - p[2]);
      SITES[k] = pts;
    }
  })).then(() => ATLAS).catch((e) => (console.warn('[blood] scans', e), ATLAS));
  return _ready;
}
const SITES = {};
export const bloodAtlas = (tile) => ATLAS[BLOOD_TILES[tile]?.[0]] || null;

// ---------------------------------------------------------------- how blood looks
/**
 * vec4 bloodSurface(behind, refr, light, amb, T, wet, reducedGore) -> rgb + coverage
 *   T total thickness, wet 0..1, refr = the scene bent through it, light = what its wet skin mirrors (lamps,
 *   sky, dash: the caller has the normal), amb = light falling on it.
 * Beer-Lambert absorption: a thin edge passes red, a mass passes nothing and is almost black; the wet skin
 * dies as it dries to brown.
 */
export const BLOOD_SURFACE_GLSL = /* glsl */ `
#ifndef BLOOD_SURFACE
#define BLOOD_SURFACE
vec4 bloodSurface(vec3 behind, vec3 refr, vec3 light, vec3 amb, float T, float wet, float gore) {
  float cov = smoothstep(0.008, 0.07, T);
  if (cov <= 0.0) return vec4(behind, 0.0);
  vec3 sigma = mix(vec3(7.0, 24.0, 28.0), vec3(2.9, 20.0, 24.0), wet);   // dried: browner, more opaque
  vec3 through = refr * exp(-sigma * T);
  vec3 fresh = mix(vec3(0.27, 0.010, 0.008), vec3(0.020, 0.0007, 0.0008), smoothstep(0.03, 0.62, T));
  vec3 dried = mix(vec3(0.15, 0.048, 0.028), vec3(0.030, 0.010, 0.007), smoothstep(0.03, 0.4, T));
  vec3 body = mix(dried, fresh, wet);
  if (gore > 0.5) body = mix(body, vec3(dot(body, vec3(0.34, 0.5, 0.16))), 0.4) * 0.55;
  vec3 c = through + body * amb * (1.0 - exp(-T * 10.0)) + light * mix(0.06, 1.0, wet) * smoothstep(0.02, 0.12, T);
  return vec4(mix(behind, c, cov), cov);
}
#endif
`;

// ---------------------------------------------------------------- passes
const QUAD = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const STEP = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tF, tStreak;
uniform vec2 uPx, uDown, uSize;
uniform float uDt, uDry, uRain;
uniform vec4 uWipe;   // a0, a1, r0, r1 (radians, metres)
uniform vec4 uPivot;  // x, y (metres), direction, wash
uniform vec4 uStroke, uStroke2; // hand: a -> b (metres); width, on
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float hold(vec2 uv) { vec2 m = uv * uSize; return 0.30 + 0.08 * vn(m * 150.0) + 0.42 * vn(m * vec2(70.0, 40.0) + 9.0); }
float slip(float h, vec2 uv) { float e = max(h - hold(uv), 0.0); return e * min(e * 1.6, 1.0) * min(uDt * 16.0, 0.36); } // stays below the stable limit of the explicit step
float wetAt(vec2 uv) { return texture2D(tF, uv).r; }
void main() {
  vec4 f = texture2D(tF, vUv);
  float h = f.r, dry = f.g;
  vec2 ex = vec2(uPx.x, 0.0), ey = vec2(0.0, uPx.y);
  float l = wetAt(vUv - ex), r = wetAt(vUv + ex), d = wetAt(vUv - ey), u = wetAt(vUv + ey);
  // capillary smoothing: only between wet neighbours, so the outline stays where it landed
  float s = 0.0, k = 0.13 + 0.09 * smoothstep(0.3, 0.8, h);
  s += (l - h) * step(0.03, min(l, h)); s += (r - h) * step(0.03, min(r, h));
  s += (u - h) * step(0.03, min(u, h)); s += (d - h) * step(0.03, min(d, h));
  float nh = h + s * k * min(1.0, uDt * 60.0);
  // downhill
  vec2 up = -uDown;
  vec2 sx = vec2(sign(up.x) * uPx.x, 0.0), sy = vec2(0.0, sign(up.y) * uPx.y);
  float wx = abs(up.x) / (abs(up.x) + abs(up.y) + 1e-4), wy = 1.0 - wx;
  nh -= slip(h, vUv);
  nh += slip(texture2D(tF, vUv + sx).r, vUv + sx) * wx + slip(texture2D(tF, vUv + sy).r, vUv + sy) * wy;
  // drying: a fixed amount per second, so films go first; the edge of a stain before its middle
  float edge = 1.0 - min(1.0, min(min(l, r), min(u, d)) / max(h, 0.01));
  float ev = min(nh, uDry * uDt * (1.0 + 1.6 * edge));
  nh -= ev; dry += ev;
  // rain wets it again and carries it off
  float w = uRain * uDt * 0.12;
  float back = dry * min(1.0, w); dry -= back; nh = (nh + back) * (1.0 - min(1.0, w * 0.7));
  vec2 m = vUv * uSize;
  // the blade
  if (uWipe.w > 0.0) {
    vec2 q = m - uPivot.xy;
    float rad = length(q), phi = atan(q.y, -q.x), dir = uPivot.z;
    if (rad > uWipe.z && rad < uWipe.w) {
      float lead = dir > 0.0 ? uWipe.y : uWipe.x, tail = dir > 0.0 ? uWipe.x : uWipe.y;
      float ahead = (phi - lead) * dir * rad;  // metres in front of the rubber
      if (phi > uWipe.x && phi < uWipe.y || (ahead >= 0.0 && ahead < 0.006)) {
        // what the rubber carries: the ridge it already pushes (behind the tail) + what lay in this sweep
        float sum = 0.0, rg = 0.0, len = max((uWipe.y - uWipe.x) * rad, 0.002);
        for (int i = 0; i < 7; i++) {
          vec2 q2 = texture2D(tF, (uPivot.xy + rad * vec2(-cos(mix(tail, lead, (float(i) + 0.5) / 7.0)), sin(mix(tail, lead, (float(i) + 0.5) / 7.0)))) / uSize).rg;
          sum += q2.r + q2.g * 0.6;
        }
        for (int i = 0; i < 3; i++) { float a = tail + dir * (float(i) + 0.5) * 0.002 / rad; rg += wetAt((uPivot.xy + rad * vec2(-cos(a), sin(a))) / uSize); }
        float load = max(sum / 7.0 * len, rg / 3.0 * 0.006);
        // streaks run along the arc: the bristle marks of a real dragged stroke, by radius
        float tr = abs(fract(rad * 1.9) * 2.0 - 1.0), tp = abs(fract(phi * 0.23) * 2.0 - 1.0);
        float st = texture2D(tStreak, vec2(0.12 + 0.26 * tp, 0.035 + 0.17 * tr)).r * (0.55 + 0.9 * vn(vec2(rad * 420.0, 3.0)));
        float gap = smoothstep(0.18, 0.72, st);
        if (ahead >= 0.0) nh = min(nh + max(load - 0.07 * len, 0.0) / 0.006 * 0.92, 1.8) * (1.0 - 0.75 * uPivot.w);
        else {
          nh = min(load / 0.006, 1.0) * mix(0.012, 0.21, gap) * (1.0 - 0.85 * uPivot.w) + min(nh, 0.5) * 0.03;
          dry *= 1.0 - mix(0.62, 0.92, uPivot.w) * (0.55 + 0.45 * (1.0 - gap));
        }
      }
    }
  }
  // a hand (or the lids) dragged across
  if (uStroke2.y > 0.0) {
    vec2 ab = uStroke.zw - uStroke.xy; float L = max(length(ab), 1e-4); vec2 t = ab / L, nn = vec2(-t.y, t.x);
    vec2 q = m - uStroke.xy; float al = dot(q, t), ac = dot(q, nn), hw = uStroke2.x * 0.5;
    float inw = smoothstep(hw, hw * 0.82, abs(ac));
    float fing = 0.35 + 0.65 * smoothstep(0.2, 0.6, texture2D(tStreak, vec2(0.12 + 0.25 * fract(al * 1.3), 0.02 + 0.2 * (ac / uStroke2.x + 0.5))).r);
    if (al > 0.0 && al < L && inw > 0.0) {
      float sum = 0.0;
      for (int i = 0; i < 5; i++) sum += wetAt((m - t * al * float(i) / 5.0) / uSize);
      sum /= 5.0;
      float film = min(sum, 0.8) * (1.0 - fing) * 0.4 + min(nh, 0.4) * 0.06;
      nh = mix(nh, film, inw); dry *= 1.0 - 0.45 * inw * fing;
    } else if (al >= L && al < L + 0.012 && inw > 0.0) nh = min(nh + wetAt((m - t * 0.012) / uSize) * 0.6 * inw, 1.4);
  }
  gl_FragColor = vec4(clamp(nh, 0.0, 2.5), clamp(dry, 0.0, 1.2), 0.0, 1.0);
}
`;
const COPY = /* glsl */ `varying vec2 vUv; uniform sampler2D tF; void main() { gl_FragColor = texture2D(tF, vUv); }`;
const STAMP_V = /* glsl */ `
varying vec2 vUv; varying vec2 vQ; uniform vec4 uRect, uTile; uniform vec2 uSize; uniform float uRot;
void main() {
  vec2 q = position.xy; vQ = q;
  float c = cos(uRot), s = sin(uRot);
  vec2 m = q * uRect.zw * uSize;  m = vec2(c * m.x - s * m.y, s * m.x + c * m.y);
  vUv = vec2(uTile.x + (q.x + 0.5) * uTile.z, 1.0 - uTile.y - (0.5 - q.y) * uTile.w);
  gl_Position = vec4((uRect.xy + m / uSize) * 2.0 - 1.0, 0.0, 1.0);
}`;
const STAMP_F = /* glsl */ `
varying vec2 vUv; varying vec2 vQ; uniform sampler2D tA; uniform float uAmount, uDried;
void main() { float t = texture2D(tA, vUv).r; t = max(t - 0.03, 0.0) * uAmount; gl_FragColor = vec4(t * (1.0 - uDried), t * uDried, 0.0, 1.0); }`;
// a drop's trail (capsule) and its bead (dome), instanced: aA = from, to (metres)  aB = radius, height, bead
const DROP_V = /* glsl */ `
attribute vec4 aA; attribute vec3 aB; varying vec2 vP; varying vec4 vA; varying vec3 vB; uniform vec2 uSize;
void main() {
  vec2 ab = aA.zw - aA.xy; float L = length(ab); vec2 t = L > 1e-5 ? ab / L : vec2(0.0, -1.0), n = vec2(-t.y, t.x);
  float r = aB.x * 1.7;
  vec2 p = mix(aA.xy, aA.zw, position.y + 0.5) + t * r * sign(position.y) + n * r * position.x * 2.0;
  vP = p; vA = aA; vB = aB; gl_Position = vec4(p / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;
const DROP_F = /* glsl */ `
varying vec2 vP; varying vec4 vA; varying vec3 vB;
void main() {
  vec2 ab = vA.zw - vA.xy, q = vP - vA.xy; float t = clamp(dot(q, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0);
  vec2 e = q - ab * t; if (vB.z > 0.5) e.y = e.y > 0.0 ? e.y * 0.62 : e.y * 1.05;   // a bead hangs: pointed above, full below
  float d = length(e) / vB.x; if (d > 1.0) discard;
  gl_FragColor = vec4(vB.y * (vB.z > 0.5 ? sqrt(1.0 - d * d) : (1.0 - d * d * d * d) * (0.72 + 0.5 * d * d)), 0.0, 0.0, 1.0);
}`;

let KIT = null;
function kit() {
  if (KIT) return KIT;
  const mk = (vs, fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
  const blend = (eq) => ({ transparent: true, blending: THREE.CustomBlending, blendEquation: eq, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const v2 = () => ({ value: new THREE.Vector2() }), v4 = () => ({ value: new THREE.Vector4() });
  const step = mk(QUAD, STEP, { tF: { value: null }, tStreak: { value: null }, uPx: v2(), uDown: v2(), uSize: v2(), uDt: { value: 0 }, uDry: { value: 0 }, uRain: { value: 0 }, uWipe: v4(), uPivot: v4(), uStroke: v4(), uStroke2: v4() });
  const copy = mk(QUAD, COPY, { tF: { value: null } });
  const stamp = mk(STAMP_V, STAMP_F, { tA: { value: null }, uRect: v4(), uTile: v4(), uSize: v2(), uRot: { value: 0 }, uAmount: { value: 1 }, uDried: { value: 0 } }, { ...blend(THREE.AddEquation), side: THREE.DoubleSide });
  const drop = mk(DROP_V, DROP_F, { uSize: v2() }, { ...blend(THREE.MaxEquation), side: THREE.DoubleSide });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), stamp);
  quad.frustumCulled = false;
  const MAX = 200;
  const ig = new THREE.InstancedBufferGeometry();
  const pg = new THREE.PlaneGeometry(1, 1);
  ig.index = pg.index;
  ig.setAttribute('position', pg.attributes.position);
  ig.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4));
  ig.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3));
  const drops = new THREE.Mesh(ig, drop);
  drops.frustumCulled = false;
  return (KIT = { step: new FullScreenQuad(step), copy: new FullScreenQuad(copy), stamp, drop, cam, quad, drops, MAX });
}

const CW = 64, CH = 40;
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class BloodSim {
  constructor(o = {}) {
    this.size = o.size || [1.4, 0.8];
    const px = o.px ?? 1024;
    this.w = px;
    this.h = Math.max(64, Math.round((px * this.size[1]) / this.size[0]));
    const rt = () => new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.a = rt();
    this.b = rt();
    this.view = null; // field + the beads of the drops now running
    this.make = rt;
    this.texture = this.a.texture;
    this.drops = [];
    this.queue = [];
    this.coarse = new Float32Array(CW * CH); // how much lies where, for the drops
    this.awake = 0;
    this.any = false;
    this.fresh = true;
    this._rest = 0;
    this.wipeReq = null;
    this.strokeReq = null;
    this.carried = 0;
    this.dryRate = o.dryRate ?? 0.0045; // thickness per second
    this.dropScale = o.dropScale ?? 1;
    loadBloodScans();
  }

  _ci(x, y) {
    return clamp((y / this.size[1]) * CH | 0, 0, CH - 1) * CW + clamp((x / this.size[0]) * CW | 0, 0, CW - 1);
  }

  /**
   * Put a scan on the pane. (u, v) centre 0..1, v up. o { w, h metres, rot, amount=1, runs (0..n), flip, dried 0..1 }
   */
  stamp(tile, u, v, o = {}) {
    const red = reduced();
    this.queue.push({ tile, u, v, w: o.w ?? 0.3, h: o.h ?? o.w ?? 0.3, rot: o.rot ?? 0, amount: (o.amount ?? 1) * (red ? 0.6 : 1), dried: o.dried ?? 0, flip: !!o.flip, runs: Math.round((o.runs ?? 0) * (red ? 0.4 : 1)), mass: o.mass ?? 1 });
    this.any = true;
    this.awake = Math.max(this.awake, 5);
  }

  /** A drop starts to run at (u, v). mass 0.3 .. 3. */
  run(u, v, mass = 1, delay = 0) {
    if (this.drops.length > 90) return;
    const x = u * this.size[0], y = v * this.size[1];
    this.drops.push({ x, y, px: x, py: y, m: mass * (reduced() ? 0.6 : 1), v: 0, s: Math.random() * 99, wait: delay, stick: 0 });
    this.any = true;
    this.awake = Math.max(this.awake, 4);
  }

  /** The wiper swept from a0 to a1 (radians from -u, metres from the pivot) since the last frame. dir ±1. */
  wipeSector(w) {
    if (this.any) (this.wipeReq ||= []).push(w);
  }
  /** A hand / sleeve dragged from a to b (uv), `width` metres. */
  wipeStroke(ax, ay, bx, by, width) {
    if (this.any) this.strokeReq = [ax * this.size[0], ay * this.size[1], bx * this.size[0], by * this.size[1], width];
  }

  _applyStamp(r, s) {
    const K = kit(), T = BLOOD_TILES[s.tile], A = ATLAS[T?.[0]];
    if (!A) return;
    const U = K.stamp.uniforms;
    U.tA.value = A;
    U.uRect.value.set(s.u, s.v, (s.w / this.size[0]) * (s.flip ? -1 : 1), s.h / this.size[1]);
    U.uTile.value.set(T[1], T[2], T[3], T[4]);
    U.uSize.value.set(this.size[0], this.size[1]);
    U.uRot.value = s.rot;
    U.uAmount.value = s.amount;
    U.uDried.value = s.dried;
    K.quad.material = K.stamp;
    r.setRenderTarget(this.a);
    r.render(K.quad, K.cam);
    // where it is thick: the drops feed on it, and the heaviest spots let go first
    const pts = SITES[s.tile] || [], c = Math.cos(s.rot), n = Math.sin(s.rot);
    const at = (p) => {
      const qx = (p[0] - 0.5) * s.w * (s.flip ? -1 : 1), qy = (p[1] - 0.5) * s.h;
      return [s.u * this.size[0] + c * qx - n * qy, s.v * this.size[1] + n * qx + c * qy];
    };
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = at(pts[i]);
      if (x > 0 && y > 0 && x < this.size[0] && y < this.size[1]) this.coarse[this._ci(x, y)] += pts[i][2] * s.amount * 0.12;
    }
    const used = [];
    for (let i = 0, k = 0; i < pts.length && k < s.runs; i++) {
      const p = at(pts[Math.min(pts.length - 1, (Math.pow(hash(i, s.u * 91), 1.6) * Math.min(pts.length, 260)) | 0)]);
      if (used.some((q) => Math.abs(q[0] - p[0]) < 0.012 * this.dropScale) && i < pts.length * 0.5) continue;
      used.push(p);
      k++;
      this.run(p[0] / this.size[0], p[1] / this.size[1], s.mass * (0.4 + 1.9 * hash(k, s.v * 57) ** 1.6), hash(k * 3, s.u * 13) * 3.4);
    }
  }

  _stepDrops(dt, wind) {
    const [W, H] = this.size, k = this.dropScale;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.px = d.x;
      d.py = d.y;
      if ((d.wait -= dt) > 0) continue;
      d.s += dt;
      // the surface holds it here and there; a heavy drop does not care
      const pin = 0.28 + 0.5 * hash(Math.floor(d.x * 260), Math.floor(d.y * 150));
      if (d.stick > 0) d.stick -= dt;
      else if (d.m < 1.5 && hash(Math.floor(d.y * 70), Math.floor(d.x * 90)) > 0.86 && Math.floor(d.y * 70) !== d.last) (d.last = Math.floor(d.y * 70)), (d.stick = 0.25 + Math.random() * (d.m < 0.8 ? 3.5 : 1.2));
      const pull = d.stick > 0 ? 0 : Math.max(0, d.m - pin) * 0.075;
      d.v += (pull - d.v) * Math.min(1, dt * 7);
      const n = Math.sin(d.s * 1.1 + d.x * 40) * 0.7 + Math.sin(d.s * 2.7) * 0.3;
      const sp = d.v * k;
      let vx = sp * 0.16 * n + wind[0] * d.v * 6, vy = -sp * (1 - Math.min(1.5, wind[1]));
      // it follows blood that is already there
      const cl = this.coarse[this._ci(d.x - 0.02 * k, d.y - 0.02 * k)], cr = this.coarse[this._ci(d.x + 0.02 * k, d.y - 0.02 * k)];
      vx += clamp(cr - cl, -1, 1) * sp * 0.25;
      d.x += vx * dt;
      d.y += vy * dt;
      const moved = Math.hypot(d.x - d.px, d.y - d.py);
      const ci = this._ci(d.x, d.y), got = Math.min(this.coarse[ci], moved * 9);
      this.coarse[ci] -= got;
      d.m = Math.min(3.4, d.m + got * 0.9) - moved * (1.9 + 0.7 * d.m) / k;
      if (d.x < 0 || d.x > W || d.y < -0.02 || d.y > H + 0.02 || d.m < 0.2) {
        d.end = true;
        this.drops.splice(i, 1);
        (this._ended ||= []).push(d);
      }
      // two that meet become one
      for (let j = i - 1; j >= 0; j--) {
        const e = this.drops[j];
        if (e && Math.abs(e.x - d.x) < 0.003 * k && Math.abs(e.y - d.y) < 0.005 * k) {
          e.m = Math.min(3.2, e.m + d.m);
          this.drops.splice(this.drops.indexOf(d), 1);
          break;
        }
      }
    }
  }
  _radius(m) {
    return 0.0033 * Math.cbrt(Math.max(0.12, m)) * this.dropScale;
  }
  /** Draw the drops into the bound target: their trails (kept), or their beads (this frame only). */
  _drawDrops(r, beads) {
    const K = kit(), A = K.drops.geometry.attributes.aA, B = K.drops.geometry.attributes.aB;
    let n = 0;
    const put = (d, bead, end) => {
      if (n >= K.MAX || d.wait > 0) return;
      const R = this._radius(d.m);
      if (bead) A.setXYZW(n, d.x, d.y, d.x, d.y), B.setXYZ(n++, R * 1.3, 0.75 + 0.6 * Math.min(1.7, d.m), 1);
      else {
        // it widens where it slows, narrows where it shoots on
        const w = 0.5 + 0.2 * Math.sin(d.y * 95 + d.x * 300) + 0.13 * Math.sin(d.y * 240 + d.x * 90) + 0.35 * Math.max(0, 1 - d.v / 0.05);
        A.setXYZW(n, d.px, d.py, d.x, d.y);
        B.setXYZ(n++, R * w, (end ? 0.45 : 0.05 + 0.10 * w) * (0.6 + 0.4 * d.m), 0);
      }
    };
    for (const d of this.drops) put(d, beads);
    if (!beads) for (const d of this._ended || []) put(d, false, true);
    if (!n) return;
    A.needsUpdate = B.needsUpdate = true;
    K.drops.geometry.instanceCount = n;
    K.drop.uniforms.uSize.value.set(this.size[0], this.size[1]);
    r.render(K.drops, K.cam);
  }

  /** env { wind: [sideways, up] as a share of gravity, rain 0..1 } */
  update(r, dt, env = {}) {
    if (!this.any || !r || !ATLAS.spatter || !ATLAS.prints) return;
    dt = Math.min(dt, 0.1);
    this.awake = Math.max(0, this.awake - dt);
    const busy = this.awake > 0 || this.drops.length || this.queue.length || this.wipeReq || this.strokeReq || (env.rain || 0) > 0.05;
    this._rest += dt;
    if (!busy && this._rest < 0.5) return; // at rest: only drying, twice a second
    const full = this._rest;
    this._rest = 0;
    const K = kit(), rt0 = r.getRenderTarget(), ac = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.autoClear = false;
    r.shadowMap.autoUpdate = false;
    if (this.fresh) {
      this.fresh = false;
      const col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha();
      r.setClearColor(0, 0);
      for (const t of [this.a, this.b]) r.setRenderTarget(t), r.clear(true, false, false);
      r.setClearColor(col, al);
    }
    for (const s of this.queue.splice(0)) this._applyStamp(r, s);
    const wind = env.wind || [0, 0];
    const S = K.step.material.uniforms, steps = busy ? Math.max(this.wipeReq?.length || 1, Math.min(3, Math.ceil(full * 40))) : 1;
    for (let i = 0; i < steps; i++) {
      const h = full / steps;
      this._stepDrops(h, wind);
      S.tF.value = this.a.texture;
      S.tStreak.value = ATLAS.prints;
      S.uPx.value.set(1 / this.w, 1 / this.h);
      S.uSize.value.set(this.size[0], this.size[1]);
      const dx = wind[0], dy = -1 + Math.min(1.4, wind[1]), dl = Math.hypot(dx, dy) || 1;
      S.uDown.value.set(dx / dl, dy / dl);
      S.uDt.value = busy ? h : 0.0001;
      S.uDry.value = busy ? this.dryRate : (this.dryRate * full) / 0.0001;
      S.uRain.value = env.rain || 0;
      const w = this.wipeReq?.[i];
      if (w) {
        S.uWipe.value.set(w.a0, w.a1, w.r0, w.r1);
        S.uPivot.value.set(w.pivot[0], w.pivot[1], w.dir, w.wash || 0);
        this._wipeDrops(w);
      } else S.uWipe.value.set(0, 0, 0, 0);
      const st = i === 0 ? this.strokeReq : null;
      if (st) (S.uStroke.value.set(st[0], st[1], st[2], st[3]), S.uStroke2.value.set(st[4], 1, 0, 0), this._strokeDrops(st));
      else S.uStroke2.value.set(0, 0, 0, 0);
      r.setRenderTarget(this.b);
      K.step.render(r);
      this._drawDrops(r, false);
      this._ended = null;
      [this.a, this.b] = [this.b, this.a];
    }
    if (this.wipeReq || this.strokeReq) this.awake = Math.max(this.awake, 3);
    this.wipeReq = this.strokeReq = null;
    if (this.drops.length) {
      this.view ||= this.make();
      K.copy.material.uniforms.tF.value = this.a.texture;
      r.setRenderTarget(this.view);
      K.copy.render(r);
      this._drawDrops(r, true);
      this.texture = this.view.texture;
    } else this.texture = this.a.texture;
    r.setRenderTarget(rt0);
    r.autoClear = ac;
    r.shadowMap.autoUpdate = sh;
  }

  /** The hand takes the running drops it passes over. */
  _strokeDrops([ax, ay, bx, by, w]) {
    const L = Math.hypot(bx - ax, by - ay) || 1e-4, tx = (bx - ax) / L, ty = (by - ay) / L;
    this.drops = this.drops.filter((d) => {
      const x = d.x - ax, y = d.y - ay, al = x * tx + y * ty;
      return al < -0.012 || al > L + 0.012 || Math.abs(x * ty - y * tx) > w * 0.5;
    });
  }
  /** The blade takes the running drops and what lies under it; at the end of its stroke some of it runs. */
  _wipeDrops(w) {
    const pol = (x, y) => [Math.hypot(x - w.pivot[0], y - w.pivot[1]), Math.atan2(y - w.pivot[1], -(x - w.pivot[0]))];
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const [r, p] = pol(this.drops[i].x, this.drops[i].y);
      if (r > w.r0 && r < w.r1 && p > w.a0 && p < w.a1) this.carried += this.drops.splice(i, 1)[0].m * 0.5;
    }
    for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
      const c = this.coarse[j * CW + i];
      if (c <= 0.001) continue;
      const [r, p] = pol(((i + 0.5) / CW) * this.size[0], ((j + 0.5) / CH) * this.size[1]);
      if (r > w.r0 && r < w.r1 && p > w.a0 && p < w.a1) {
        this.carried += c * 0.5;
        this.coarse[j * CW + i] = c * 0.25;
      }
    }
    const ds = (this._dir ||= {}), key = w.pivot[0].toFixed(2);
    if (ds[key] && ds[key] !== w.dir && this.carried > 0.5) {
      const a = w.dir > 0 ? w.a0 : w.a1;
      const n = Math.min(4, Math.ceil(this.carried));
      for (let k = 0; k < n; k++) {
        const r = lerp(w.r0, w.r1, 0.25 + 0.7 * Math.random());
        this.run((w.pivot[0] - r * Math.cos(a)) / this.size[0], (w.pivot[1] + r * Math.sin(a)) / this.size[1], 0.6 + Math.random() * 0.7, Math.random() * 0.6);
      }
      this.carried *= 0.35;
    }
    ds[key] = w.dir;
    if (w.wash) this.carried *= 0.5;
  }

  clear() {
    this.drops.length = this.queue.length = 0;
    this.coarse.fill(0);
    this.any = false;
    this.fresh = true;
    this.carried = 0;
  }
  dispose() {
    this.a.dispose();
    this.b.dispose();
    this.view?.dispose();
  }
}
