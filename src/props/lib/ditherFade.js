// Distance dither fade for props that are culled or LOD-switched by distance: instead of popping in,
// fragments dissolve in through a 4x4 ordered-dither (screen-door) pattern over the last `band`
// metres before the cull distance. The distance is biased forward (things ahead of the camera stay
// longer), matching the CPU visibility rules of the world (Batch / Placement / Kit detail LODs):
// the CPU switch distance is always set beyond the point where the shader has fully faded out, so
// the actual switch is invisible.
//
// fadeVariant(material, far, band, ahead) -> a material that draws exactly like `material` (same
// shader patches, textures, uniforms) plus the fade. Cached per (material, far, band, ahead).
import * as THREE from 'three';

const cache = new Map();

const FRAG = /* glsl */ `
{
  vec2 pfDv = vDlbWP.xz - cameraPosition.xz;
  float pfD = length(pfDv);
  vec3 pfFw = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec2 pfF2 = pfFw.xz / max(length(pfFw.xz), 1e-4);
  float pfAhead = max(0.0, dot(pfDv / max(pfD, 1e-3), pfF2));
  float pfE = pfD - uPropFade.z * pfAhead;
  float pfFade = 1.0 - smoothstep(uPropFade.x - uPropFade.y, uPropFade.x, pfE);
  if (pfFade < 0.999) {
    const float pfB[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    ivec2 pfQ = ivec2(mod(gl_FragCoord.xy, 4.0));
    if (pfFade <= (pfB[pfQ.x + pfQ.y * 4] + 0.5) / 16.0) discard;
  }
}`;

/** Material variant of `base` that dither-fades out between far-band..far (forward-biased by `ahead`). */
export function fadeVariant(base, far, band = 12, ahead = 40) {
  if (!base || base.transparent || !base.isMaterial) return base;
  if (base.userData.fadeBase) base = base.userData.fadeBase; // never a variant of a variant
  const key = base.uuid + ':' + far + ':' + band + ':' + ahead;
  let m = cache.get(key);
  if (m) return m;
  // Material.copy deep-copies userData through JSON (it holds uniform objects / textures): skip it
  const ud = base.userData;
  base.userData = {};
  try {
    m = base.clone();
  } finally {
    base.userData = ud;
  }
  m.name = base.name + ':fade';
  // keep every shader patch of the original (painted look, fog, wind...) and its uniform objects
  const prev = base.onBeforeCompile;
  const prevKey = base.customProgramCacheKey;
  m.userData = { ...base.userData, fadeBase: base, propFade: { value: new THREE.Vector3(far, band, ahead) } };
  const u = m.userData.propFade;
  m.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    if (!shader.fragmentShader.includes('vDlbWP')) return; // not a painted material: no world position
    shader.uniforms.uPropFade = u;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uPropFade;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FRAG);
  };
  m.customProgramCacheKey = function () {
    return (prevKey ? prevKey.call(base) : '') + '|propFade';
  };
  m.needsUpdate = true;
  cache.set(key, m);
  return m;
}
