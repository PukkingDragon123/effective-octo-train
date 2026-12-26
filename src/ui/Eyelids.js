// The player's own eyelids: a modelled lid margin with lashes (tools/blender/eyelids.py), seen from inside, closing over
// the view on a curve; plus the double image of eyes that stop working together.
//   eyelids.close = 0..1   eyelids.double = 0..1   eyelids.light = how much light falls through the lids (0..1)
// Drawn by the glass pass (LAYERS.GLASS, over everything in the scene), so it costs nothing while the eyes are open.
import * as THREE from 'three';
import { LAYERS } from '../core/layers.js';
import { postfx } from '../render/index.js';

const VERT = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = /* glsl */ `
uniform sampler2D tLid, tScene;
uniform float uClose, uDouble, uAspect, uLight, uTime;
varying vec2 vP;
// one lid: y0 = rim height at the middle, bend = how much the corners drop towards the other lid
vec4 lid(float up) {
  float s = up > 0.5 ? 1.0 : -1.0;
  float c = uClose * uClose * (3.0 - 2.0 * uClose);
  float mid = up > 0.5 ? mix(1.42, -0.34, c) : mix(-1.55, -0.30, c);
  float bend = up > 0.5 ? mix(0.62, -0.10, c) : mix(-0.30, 0.03, c);
  float x = vP.x, rim = mid - bend * x * x * (0.86 + 0.10 * x);
  float d = (vP.y - rim) * s; // > 0 behind the rim, < 0 into the open eye (lashes)
  // the picture: rim at 34 % (upper) / 71 % (lower) of its half, counted from the top; held close to the eye, so soft
  float v = up > 0.5 ? clamp(0.34 - d * 0.95, 0.02, 0.98) : clamp(0.71 + d * 0.95, 0.02, 0.98);
  vec2 uv = vec2(0.5 + x * 0.47 * mix(1.0, 0.93, c), up > 0.5 ? 1.0 - v * 0.5 : 0.5 - v * 0.5);
  vec4 t = texture2D(tLid, uv, 2.1);
  t.rgb = min(t.rgb, vec3(0.13, 0.055, 0.042)); // no bright matte along the rim
  float deep = smoothstep(0.02, 0.75, d);
  t.a = max(t.a, smoothstep(0.03, 0.12, d));
  // lit from outside: the thin rim glows a little, behind it the lid is nearly black red
  vec3 col = t.rgb * mix(0.62, 0.10, deep) * (0.25 + uLight);
  col = mix(vec3(0.0035, 0.0025, 0.002), col, smoothstep(-0.03, 0.03, d)); // the lashes: black, whatever the matte around them
  col += vec3(0.030, 0.0065, 0.004) * uLight * (1.0 - 0.5 * deep) * smoothstep(0.0, 0.3, d);
  return vec4(col, t.a);
}
void main() {
  vec4 o = vec4(0.0);
  if (uDouble > 0.002) {
    vec2 uv = vP * 0.5 + 0.5, off = vec2(0.030 + 0.006 * sin(uTime * 1.7), 0.007 * sin(uTime * 1.1)) * uDouble;
    vec3 g = texture2D(tScene, clamp(uv + off, 0.001, 0.999)).rgb;
    o = vec4(g, 0.48 * smoothstep(0.0, 0.25, uDouble));
  }
  if (uClose > 0.002) {
    vec4 lo = lid(0.0), hi = lid(1.0);
    o = vec4(mix(o.rgb, lo.rgb, lo.a), lo.a + o.a * (1.0 - lo.a));
    o = vec4(mix(o.rgb, hi.rgb, hi.a), hi.a + o.a * (1.0 - hi.a));
  }
  gl_FragColor = o;
}`;

class Eyelids {
  constructor() { this.close = 0; this.double = 0; this.light = 0.35; this.mesh = null; }
  /** Load the picture and hang the quad in the scene (once). */
  install(engine) {
    if (this.mesh) return;
    const u = this.u = { tLid: { value: null }, tScene: postfx.glassUniforms.tSceneColor, uClose: { value: 0 }, uDouble: { value: 0 }, uAspect: { value: 1 }, uLight: { value: 0.3 }, uTime: { value: 0 } };
    new THREE.TextureLoader().load('assets/ui/eyelids.webp', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; u.tLid.value = t; });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ name: 'eyelids', uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    m.frustumCulled = false;
    m.renderOrder = 9999;
    m.layers.set(LAYERS.GLASS);
    m.visible = false;
    engine.scene.add(m);
    this.mesh = m;
    engine.onUpdate((dt) => {
      const on = this.close > 0.002 || this.double > 0.002;
      m.visible = on;
      if (!on) return;
      if (m.parent !== engine.scene) engine.scene.add(m);
      u.uClose.value = Math.min(1, this.close);
      u.uDouble.value = this.double;
      u.uLight.value = this.light;
      u.uTime.value += dt;
    }, 95, { always: true });
  }
}
export const eyelids = new Eyelids();
