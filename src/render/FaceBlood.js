// Blood on Ton's own eyes and face: the same liquid as on the glass (BloodSim), a few centimetres from the
// lens, so always out of focus, more so toward the edge of the view. He blinks it away (the lids squeeze it to
// the sides), then wipes it off with his hand; streaks stay and dry. The lids are the only "dark edge".
//   faceBlood.splash(amount 0..1, { from: 'left'|'right'|'front', wipe: true })   0 = clean at once
//   faceBlood.blink(times)   faceBlood.wipe()   faceBlood.flinch(hard 0..1): eyes squeezed shut for a moment
//   faceBlood.onWipe = fn(seconds): the player's body lifts the hand
// PostFX draws it (FACE_BLOOD_GLSL); the lids also follow postfx.params.lid (0 open .. 1 shut).
import * as THREE from 'three';
import { BloodSim } from './BloodSim.js';
import { settings } from '../core/Settings.js';
import { clamp } from '../core/math.js';

export const FACE_BLOOD_GLSL = /* glsl */ `
uniform sampler2D tFace;
uniform vec2 uFace; // blood on, lids 0..1
vec3 faceBlood(vec3 col, vec2 uv) {
  float asp = uRes.x / uRes.y;
  vec2 c = (uv - 0.5) * vec2(asp, 1.0);
  if (uFace.x > 0.5) {
    float R = mix(0.012, 0.040, smoothstep(0.12, 0.85, length(c)));
    float T = 0.0, D = 0.0; vec3 L0 = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      float fi = float(i) + 0.5, a = fi * 2.39996, r = sqrt(fi / 16.0);
      vec2 o = vec2(cos(a), sin(a)) * r;
      vec2 f = texture2D(tFace, clamp(uv + o * R / vec2(asp, 1.0), 0.0, 1.0)).rg;
      T += min(f.x, 1.2); D += f.y;
      L0 += texture2D(tSrc, clamp(uv + o * 0.16, 0.0, 1.0)).rgb;
    }
    T /= 16.0; D /= 16.0;
    float lum = dot(L0 / 16.0, vec3(0.3, 0.55, 0.15));
    col *= exp(-vec3(0.55, 5.2, 6.0) * T) * exp(-vec3(1.3, 3.2, 3.6) * D);
    col += (vec3(0.30, 0.018, 0.014) * (1.0 - exp(-2.2 * T)) + vec3(0.10, 0.035, 0.022) * (1.0 - exp(-2.0 * D))) * (lum * 0.55 + 0.004);
  }
  if (uFace.y > 0.001) {
    // skin and lashes a centimetre from the eye: only a soft dark edge
    float up = 0.60 - 0.98 * uFace.y + 0.20 * c.x * c.x, lo = -0.60 + 0.42 * uFace.y - 0.10 * c.x * c.x;
    float s = 0.05 + 0.05 * (1.0 - uFace.y);
    float lid = max(smoothstep(up - s, up + s, c.y), smoothstep(lo + s, lo - s, c.y));
    col = mix(col, vec3(0.006, 0.002, 0.0015), lid);
  }
  return col;
}
`;

const NONE = new THREE.DataTexture(new Uint8Array(4), 1, 1);
NONE.needsUpdate = true;

class FaceBlood {
  constructor() {
    this.sim = null;
    this.uniforms = { tFace: { value: NONE }, uFace: { value: new THREE.Vector2() } };
    this.lid = 0;
    this.acts = []; // { t, kind }
    this.t = 0;
    this.left = 0;
    this.onWipe = null;
  }
  splash(amount = 0.7, o = {}) {
    if (!(amount > 0)) {
      this.sim?.clear();
      this.acts.length = 0;
      this.left = 0;
      return;
    }
    if (settings.get('gore') === 'off') return;
    // a patch of face about 30 cm wide in front of the lens
    const S = (this.sim ||= new BloodSim({ size: [0.32, 0.18], px: 448, dryRate: 0.02, dropScale: 1.7 }));
    const a = clamp(amount, 0, 1), R = Math.random;
    const side = o.from === 'left' ? 0.18 : o.from === 'right' ? 0.82 : R() < 0.5 ? 0.24 : 0.76;
    S.stamp(R() < 0.5 ? 'spatter2' : 'spatter1', side, 0.55 + R() * 0.2, { w: 0.3, h: 0.3, rot: R() * 6.28, amount: 1.7 * a, runs: Math.round(5 * a) });
    S.stamp('spatter2', 1 - side + (R() - 0.5) * 0.2, 0.35 + R() * 0.4, { w: 0.4, h: 0.4, rot: R() * 6.28, amount: 1.1 * a, runs: Math.round(2 * a) });
    if (a > 0.45) S.stamp('pool', side + (side < 0.5 ? -0.14 : 0.14), 0.86, { w: 0.13, h: 0.13, rot: R() * 6.28, amount: 0.9 * a, runs: 4, mass: 1.6 });
    this.left = 40;
    this.acts = this.acts.filter((q) => q.kind === 'flinch');
    this.acts.push({ t: this.t, kind: 'blink' }, { t: this.t + 0.75, kind: 'blink' }, { t: this.t + 1.5, kind: 'blink' });
    if (o.wipe !== false && a > 0.3) this.acts.push({ t: this.t + 2.3, kind: 'wipe' });
    this.acts.push({ t: this.t + 4.4, kind: 'blink' }, { t: this.t + 7, kind: 'blink' });
  }
  blink(n = 1) {
    for (let i = 0; i < n; i++) this.acts.push({ t: this.t + i * 0.4, kind: 'blink' });
  }
  wipe() {
    this.acts.push({ t: this.t, kind: 'wipe' });
  }
  flinch(hard = 1) {
    this.acts.push({ t: this.t, kind: 'flinch', hard });
  }
  update(renderer, dt, extraLid = 0) {
    this.t += dt;
    let lid = 0;
    const S = this.sim;
    for (let i = this.acts.length - 1; i >= 0; i--) {
      const q = this.acts[i], a = this.t - q.t;
      if (a < 0) continue;
      const len = q.kind === 'wipe' ? 1.15 : q.kind === 'flinch' ? 0.35 + 0.5 * q.hard : 0.3;
      if (a >= len) {
        this.acts.splice(i, 1);
        continue;
      }
      if (q.kind === 'blink') {
        lid = Math.max(lid, a < 0.09 ? a / 0.09 : 1 - (a - 0.09) / 0.21);
        // the lid's edge drags the film down and out
        if (!q.done && a > 0.07) (q.done = true), S?.wipeStroke(0.5, 0.95, 0.5 + (Math.random() - 0.5) * 0.1, 0.22, 0.17);
      } else if (q.kind === 'flinch') lid = Math.max(lid, a < 0.05 ? a / 0.05 : Math.min(1, (1 - a / len) * 2.2));
      else {
        // the back of the hand across both eyes: shut while it passes, from one side to the other
        if (!q.on) (q.on = true), this.onWipe?.(len);
        lid = Math.max(lid, 0.92 * Math.min(1, a / 0.16, (len - a) / 0.3));
        const k = clamp((a - 0.22) / 0.55, 0, 1), k0 = q.k ?? 0;
        if (k > k0) {
          S?.wipeStroke(0.98 - k0 * 0.96, 0.62 - 0.1 * k0, 0.98 - k * 0.96, 0.62 - 0.1 * k, 0.135);
          q.k = k;
        }
      }
    }
    this.lid = lid;
    if (S?.any) {
      S.update(renderer, dt);
      if ((this.left -= dt) <= 0) S.clear();
      this.uniforms.tFace.value = S.texture;
    }
    this.uniforms.uFace.value.set(S?.any ? 1 : 0, clamp(Math.max(lid, extraLid || 0), 0, 1));
  }
}
export const faceBlood = new FaceBlood();
