// Worn accessories, shoes: render's paintedMaterial with vertex colours and the neck twist of the body
// (applied after skinning, so the head can turn far past human limits without collapsing).
import * as THREE from 'three';
import { paintedMaterial } from '../../render/index.js';

const TWIST = /* glsl */ `
uniform vec4 uTwistO, uTwistD;
vec3 glbTwist(vec3 p) {
  if (abs(uTwistO.w) < 1e-4) return p;
  vec3 a = uTwistD.xyz;
  vec3 r = p - uTwistO.xyz;
  float h = dot(r, a) / uTwistD.w;
  float w = smoothstep(0.15, 1.0, h) * (1.0 - smoothstep(0.16, 0.24, length(r - a * dot(r, a))) * (1.0 - smoothstep(0.9, 1.3, h)));
  float an = uTwistO.w * w;
  float c = cos(an), s = sin(an);
  // Rodrigues rotation about axis a through the neck base
  vec3 rr = r * c + cross(a, r) * s + a * dot(a, r) * (1.0 - c);
  return uTwistO.xyz + rr;
}
vec3 glbTwistN(vec3 n, vec3 p) {
  if (abs(uTwistO.w) < 1e-4) return n;
  vec3 a = uTwistD.xyz;
  vec3 r = p - uTwistO.xyz;
  float h = dot(r, a) / uTwistD.w;
  float an = uTwistO.w * smoothstep(0.15, 1.0, h);
  float c = cos(an), s = sin(an);
  return n * c + cross(a, n) * s + a * dot(a, n) * (1.0 - c);
}
`;

function patch(mat, extraKey, fn) {
  const base = mat.onBeforeCompile;
  const baseKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.onBeforeCompile = (sh, r) => {
    base?.call(mat, sh, r);
    fn(sh);
  };
  mat.customProgramCacheKey = () => baseKey() + '|' + extraKey;
  return mat;
}

/** Accessories (vertex-coloured, skinned rigidly): same twist as the head. */
export function accessoryMaterial(U, opts = {}) {
  const m = paintedMaterial({ vertexColors: true, roughness: opts.roughness ?? 0.75, brush: 0.5, wet: 0.35, puddles: 0, name: 'glb-accessory', side: opts.side });
  return patch(m, 'glbAcc1', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + TWIST)
      .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n#ifdef USE_SKINNING\n  objectNormal = glbTwistN(objectNormal, (skinMatrix * vec4(position, 1.0)).xyz);\n#endif')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  transformed = glbTwist(transformed);');
  });
}
