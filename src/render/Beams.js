// Soft volumetric light cones (headlights, streetlights, torches).
// A cone shell drawn additively; brightness follows the view-angle "thickness", falls off
// along the beam, drifts with dust/mist noise and scales with the current fog density.
import * as THREE from 'three';
import { injectGlobals } from './uniforms.js';

const BEAM_VERT = /* glsl */ `
uniform float uLength;
varying vec3 vWP;
varying vec3 vN;
varying float vAxial;
varying vec3 vAxisW;
varying vec3 vApexW;
void main() {
  vAxial = clamp(-position.z / uLength, 0.0, 1.0);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vAxisW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, -1.0));
  vApexW = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BEAM_FRAG = /* glsl */ `
#include <dlb_common>
#include <dlb_globals>
#include <dlb_fog_common>
uniform vec3 uColor;
uniform float uIntensity;
uniform float uLength;
uniform float uNoise;
uniform float uCosHalf;
uniform float uGroundY;
varying vec3 vWP;
varying vec3 vN;
varying float vAxial;
varying vec3 vAxisW;
varying vec3 vApexW;
void main() {
  vec3 V = normalize(cameraPosition - vWP);
  float ndv = abs(dot(normalize(vN), V));
  // thickness: bright where the view ray crosses the beam core, soft at the silhouette
  float soft = pow(ndv, 2.4) * 0.5;
  // camera inside / looking down the beam: boost (we see along the axis)
  float along = abs(dot(V, vAxisW));
  // looking along the axis the shell shows as a ring: the ray-marched fog scatter takes over there
  soft *= 1.0 - smoothstep(0.5, 0.88, along);
  // soften where the cone meets the ground (no depth buffer here)
  soft *= smoothstep(uGroundY, uGroundY + 0.9, vWP.y);
  float ax = vAxial;
  float fall = smoothstep(0.0, 0.06, ax) * (1.0 - smoothstep(0.45, 1.0, ax)) / (1.0 + ax * ax * 6.0);
  vec3 drift = vec3(dlbWindDir.x, 0.15, dlbWindDir.y) * dlbTime * (0.25 + dlbWindStrength);
  // drifting mist + fine dust (3D noise lattice: one fetch per octave)
  float n = dlbFogNoise3(vWP * 0.9 - drift) * 0.6 + dlbFogNoise3(vWP * 2.3 + drift * 1.7) * 0.4;
  float dust = mix(1.0, 0.35 + n * 1.3, uNoise);
  // light shafts: noise on the direction from the apex is constant along every ray of the
  // cone, so the beam breaks into streaks fanning out of the lamp; they shimmer slowly
  vec3 rel = vWP - vApexW;
  vec3 rdir = rel / max(length(rel), 1e-3);
  float sh = dlbFogNoise3(rdir * 9.0 + vec3(0.0, dlbTime * 0.035, dlbTime * 0.02) - drift * 0.02);
  float shafts = mix(1.0, 0.6 + 0.8 * sh, uNoise * 0.5);
  // hot, slightly whiter core near the lamp (bright light reads warm-white, the haze keeps its colour)
  float core = (1.0 - smoothstep(0.04, 0.3, ax)) * smoothstep(0.0, 0.05, ax);
  vec3 col = mix(uColor, vec3(max(uColor.r, max(uColor.g, uColor.b))) * vec3(1.0, 0.95, 0.86), core * 0.45);
  float fogK = 0.02 + dlbFogDensity * 14.0 + dlbFogHeightDensity * 1.5;
  float T = dlbFogTransmittance(vWP);
  // subtle: fades out near the viewer (never a milky wall in front of the windshield)
  float nearK = smoothstep(2.0, 9.0, distance(cameraPosition, vWP));
  vec3 c = col * uIntensity * soft * fall * dust * shafts * fogK * T * (1.0 + core * 0.3) * nearK * 0.45;
  gl_FragColor = vec4(c, 1.0);
}
`;

const _geoCache = new Map();
function coneGeometry(length, angle) {
  const key = length.toFixed(2) + '|' + angle.toFixed(3);
  if (_geoCache.has(key)) return _geoCache.get(key);
  const r = Math.tan(angle) * length;
  const g = new THREE.CylinderGeometry(0.03, r, length, 32, 8, true);
  g.translate(0, -length / 2, 0); // apex (narrow end) at origin, extends along -Y
  g.rotateX(Math.PI / 2); // -Y -> -Z
  g.computeBoundingSphere();
  _geoCache.set(key, g);
  return g;
}

/**
 * Soft volumetric light cone. The apex is at the mesh origin and the beam points along
 * local -Z (rotate it like a spotlight; rotation.x = -PI/2 points it straight down).
 * opts { color=0xfff1d0, length=12, angle=0.45 (half-angle, radians), intensity=1, noise=0.8,
 *   groundY (world Y where the cone fades out instead of cutting hard into the ground) }
 * Returns a Mesh; tweak `mesh.userData.uniforms.uIntensity.value` / `.uColor.value`,
 * or call `mesh.userData.setIntensity(v)`.
 */
export function createVolumetricBeam(opts = {}) {
  const length = opts.length ?? 12;
  const angle = opts.angle ?? 0.45;
  const uniforms = injectGlobals({
    uColor: { value: new THREE.Color(opts.color ?? 0xfff1d0) },
    uIntensity: { value: opts.intensity ?? 1 },
    uLength: { value: length },
    uNoise: { value: opts.noise ?? 0.8 },
    uCosHalf: { value: Math.cos(angle) },
    uGroundY: { value: opts.groundY ?? -1e4 },
  });
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(coneGeometry(length, angle), mat);
  mesh.name = 'volumetricBeam';
  mesh.renderOrder = 10;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.uniforms = uniforms;
  mesh.userData.setIntensity = (v) => (uniforms.uIntensity.value = v);
  mesh.userData.setColor = (c) => uniforms.uColor.value.set(c);
  mesh.userData.setGroundY = (y) => (uniforms.uGroundY.value = y);
  return mesh;
}
