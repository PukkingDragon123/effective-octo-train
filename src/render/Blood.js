// Blood on solid things (skin, cloth, seats, dash, road): the gore level and the decal material.
// Shapes come only from scans (BloodSim.js BLOOD_TILES); this file only lights them.
// settings.get('gore'): 'full' (default) | 'reduced' (darker, less saturated, sparser).
import * as THREE from 'three';
import { settings } from '../core/Settings.js';
import { paintedMaterial } from './Materials.js';
import { BLOOD_TILES, loadBloodScans } from './BloodSim.js';

/** 0 = full gore, 1 = reduced. Shared by decals, the glass and the blood particles. */
export const GORE_UNIFORM = { value: 0 };
const readGore = () => {
  GORE_UNIFORM.value = (settings.get('gore') ?? 'full') === 'reduced' ? 1 : 0;
};
readGore();
settings.onChange(({ key }) => {
  if (key === 'gore' || key === '*') readGore();
});
export const goreReduced = () => GORE_UNIFORM.value > 0.5;

const NONE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NONE.needsUpdate = true;
const PARS = /* glsl */ `
varying vec2 vBloodUv;
uniform sampler2D tBloodScan;
uniform vec4 uBloodTile;
uniform vec4 uBloodP;  // x amount, y dried 0..1, z spread 0..1 (from the middle out), w soaked in (cloth) 0..1
uniform float dlbGore;
float bT = 0.0;
float bloodT(vec2 uv) {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  float t = texture2D(tBloodScan, vec2(uBloodTile.x + uv.x * uBloodTile.z, 1.0 - uBloodTile.y - (1.0 - uv.y) * uBloodTile.w)).r;
  return max(0.0, t - 0.03 - (1.0 - uBloodP.z)) * uBloodP.x;
}
`;
const MAP = /* glsl */ `
  bT = bloodT(vBloodUv);
  float bCov = smoothstep(0.015, 0.10, bT);
  if (bCov < 0.01) discard;
  {
    float thick = smoothstep(0.05, 0.6, bT);
    vec3 wetC = mix(vec3(0.15, 0.006, 0.006), vec3(0.030, 0.0013, 0.0016), thick);
    vec3 dryC = mix(vec3(0.115, 0.036, 0.021), vec3(0.030, 0.011, 0.008), thick);
    vec3 bc = mix(wetC, dryC, uBloodP.y);
    bc = mix(bc, bc * 0.62, uBloodP.w);
    if (dlbGore > 0.5) bc = mix(bc, vec3(dot(bc, vec3(0.34, 0.5, 0.16))), 0.4) * 0.6;
    diffuseColor.rgb *= bc;
    diffuseColor.a *= bCov * mix(0.72, 1.0, thick);
  }
`;
const NORMAL = /* glsl */ `
  {
    // the liquid stands above the surface: a full edge, a level middle
    vec2 dH = vec2(dFdx(bT), dFdy(bT)) * 0.0016 * (1.0 - uBloodP.w) * (1.0 - 0.6 * uBloodP.y);
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), R1 = cross(sy, normal), R2 = cross(normal, sx);
    float fd = dot(sx, R1) * faceDirection;
    normal = normalize(abs(fd) * normal - sign(fd) * (dH.x * R1 + dH.y * R2));
  }
`;

/**
 * A blood stain from a scan. Use on a quad (uv 0..1) or a DecalGeometry; transparent, no depth write.
 * opts { tile='pool', amount=1, dried=0, spread=1, cloth=0, polygonOffset... }. Live: `m.userData.blood` (Vector4).
 */
export function bloodDecalMaterial(opts = {}) {
  const P = new THREE.Vector4(opts.amount ?? 1, opts.dried ?? 0, opts.spread ?? 1, opts.cloth ?? 0);
  const T = BLOOD_TILES[opts.tile || 'pool'];
  const own = { tBloodScan: { value: NONE }, uBloodTile: { value: new THREE.Vector4(T[1], T[2], T[3], T[4]) }, uBloodP: { value: P }, dlbGore: GORE_UNIFORM };
  loadBloodScans().then((A) => (own.tBloodScan.value = A[T[0]] || NONE));
  const m = paintedMaterial({
    color: 0xffffff, roughness: 0.2, metalness: 0, brush: 0, wet: 0, puddles: 0, envReflect: 0.8, transparent: true, depthWrite: false,
    name: opts.name ?? 'bloodDecal', _key: 'bloodScan',
    _patch: (sh) => {
      Object.assign(sh.uniforms, own);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBloodUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBloodUv = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n' + MAP)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NORMAL)
        .replace('#include <lights_physical_fragment>', 'roughnessFactor = mix(mix(0.30, 0.07, smoothstep(0.03, 0.3, bT)), 0.78, max(uBloodP.y * 0.9, uBloodP.w));\n#include <lights_physical_fragment>');
    },
  });
  m.userData.blood = P;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -3;
  m.polygonOffsetUnits = -4;
  return m;
}

let _wet = null;
/** Bare liquid for real geometry: hanging drops, runs, strings. Shared. */
export function bloodLiquidMaterial() {
  if (!_wet) {
    _wet = paintedMaterial({ color: 0x3a0406, roughness: 0.06, metalness: 0, brush: 0, wet: 0, puddles: 0, envReflect: 1, name: 'bloodLiquid' });
    _wet.polygonOffset = true; // runs lie over the stains
    _wet.polygonOffsetFactor = -4;
    _wet.polygonOffsetUnits = -16000;
  }
  return _wet;
}

/**
 * A run as geometry: a thin half-round string that follows `path` (Vector3[], surface points in the parent's
 * space, first = top) with the surface normals `normals`, fat at its head. userData.grow(k 0..1) lets it creep.
 */
export function bloodRunMesh(path, normals, width = 0.004, seed = 1) {
  const n = path.length, S = 6, pos = [], nor = [], idx = [];
  const t = new THREE.Vector3(), side = new THREE.Vector3(), v = new THREE.Vector3();
  const wob = (i) => 0.78 + 0.22 * Math.sin(i * 1.7 + seed) + 0.12 * Math.sin(i * 0.61 + seed * 3);
  for (let i = 0; i < n; i++) {
    t.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
    const N = normals[i];
    side.crossVectors(t, N).normalize();
    const head = Math.exp(-Math.pow((n - 1.6 - i) / 1.5, 2));
    const w = width * (i === 0 ? 0.35 : wob(i)) * (1 + 0.75 * head) * (i === n - 1 ? 0.45 : 1), h = w * (0.2 + 0.32 * head);
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * Math.PI, c = Math.cos(a), s = Math.sin(a);
      v.copy(path[i]).addScaledVector(side, c * w * 0.5).addScaledVector(N, s * h + 0.0002);
      pos.push(v.x, v.y, v.z);
      v.copy(side).multiplyScalar(c * h).addScaledVector(N, s * w * 0.5 + 1e-5).normalize();
      nor.push(v.x, v.y, v.z);
      if (i < n - 1 && j < S) {
        const k = i * (S + 1) + j;
        idx.push(k, k + S + 1, k + 1, k + 1, k + S + 1, k + S + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, bloodLiquidMaterial());
  m.material.side = THREE.DoubleSide;
  m.frustumCulled = false;
  m.castShadow = false;
  m.userData.grow = (k) => g.setDrawRange(0, Math.max(0, Math.round(k * (n - 1))) * S * 6);
  return m;
}
