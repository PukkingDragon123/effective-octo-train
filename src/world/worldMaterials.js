// World-specific materials: painted asphalt road (patches, cracks, potholes, puddles,
// worn markings, crumbling edges, leaf litter), corridor terrain blend and creek water.
// All start from render's paintedMaterial and chain a world patch on top.
import * as THREE from 'three';
import { paintedMaterial, GLOBAL_UNIFORMS } from '../render/index.js';
import { tex, hasPhotoTexture } from '../textures/index.js';
import { chainPatch, inject, worldNoiseTexture, GLSL_HASH } from './shaderUtil.js';
import { W } from './constants.js';

const U = GLOBAL_UNIFORMS;

function texOr(key, fallback = null, opts) {
  try {
    return tex(key, opts) || fallback;
  } catch (e) {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// ROAD
// ---------------------------------------------------------------------------
const ROAD_VERT_DECL = /* glsl */ `
attribute vec4 aRoad;
varying vec2 vRoadUv;
varying vec4 vRoadA;
varying vec3 vRoadGeoN;
`;
const ROAD_FRAG_DECL = /* glsl */ `
uniform sampler2D wNoiseTex;
uniform sampler2D wPuddleTex;
uniform float wTime;
uniform float wWetness;
uniform float wRain;
uniform float wHalfW;
uniform vec3 wFogColor;
varying vec2 vRoadUv;
varying vec4 vRoadA;
varying vec3 vRoadGeoN;
float wRoadPuddle = 0.0;
float wRoadMark = 0.0;
float wRoadPatch = 0.0;
float wRoadPot = 0.0;
${GLSL_HASH}
`;

const ROAD_ALBEDO = /* glsl */ `
{
  float lat = vRoadUv.x;
  float s = vRoadUv.y;
  float aLat = abs(lat);
  float hw = wHalfW;
  vec4 nA = texture2D(wNoiseTex, vec2(lat * 0.031 + 0.17, s * 0.0071));
  vec4 nB = texture2D(wNoiseTex, vec2(lat * 0.19 + 0.5, s * 0.047));
  vec4 nC = texture2D(wNoiseTex, vec2(lat * 0.83, s * 0.29));
  vec3 col = diffuseColor.rgb;

  // ---- crumbling edge: the slab breaks away irregularly, revealing the shoulder
  float edgeN = nC.g * 0.65 + nB.r * 0.55 + nA.b * 0.3;
  float erode = 0.06 + 0.62 * pow(clamp(edgeN - 0.25, 0.0, 1.0), 1.6);
  if (aLat > hw - erode) discard;

  // ---- tonal variation, worn aggregate, oily centre stripe
  float tone = (nA.r - 0.5) * 0.38 + (nB.g - 0.5) * 0.22 + (nC.a - 0.5) * 0.1;
  col *= 1.0 + tone;
  float rut = exp(-pow(abs((lat + 2.3) / 0.38), 2.0)) + exp(-pow(abs((lat + 0.8) / 0.38), 2.0))
            + exp(-pow(abs((lat - 0.8) / 0.38), 2.0)) + exp(-pow(abs((lat - 2.3) / 0.38), 2.0));
  col *= 1.0 - rut * 0.1;
  col = mix(col, col * 0.78, exp(-pow(abs((lat + 1.55) / 0.3), 2.0)) * 0.6); // oil drip line in the lane
  col = mix(col, col * 0.78, exp(-pow(abs((lat - 1.55) / 0.3), 2.0)) * 0.6);

  // ---- repair patches (darker newer tar or greyer old concrete fills)
  {
    float cs = floor(s / 8.5);
    vec2 h = wHash22(vec2(cs, 17.0));
    if (h.x < 0.42) {
      float l0 = mix(-hw + 0.1, 1.0, wHash12(vec2(cs, 5.3)));
      float l1 = min(hw, l0 + mix(0.9, 3.6, wHash12(vec2(cs, 6.1))));
      float s0 = cs * 8.5 + 0.4 + h.y * 2.5;
      float s1 = s0 + mix(1.2, 5.4, wHash12(vec2(cs, 9.7)));
      float jag = (nC.b - 0.5) * 0.22;
      float dE = min(min(lat + jag - l0, l1 - lat - jag), min(s + jag - s0, s1 - s - jag));
      float inside = smoothstep(-0.02, 0.02, dE);
      float seam = 1.0 - smoothstep(0.0, 0.06, abs(dE));
      bool tar = wHash12(vec2(cs, 2.2)) < 0.65;
      vec3 pc = tar ? col * 0.62 + vec3(0.004) : col * 1.22 + vec3(0.018, 0.017, 0.015);
      col = mix(col, pc, inside);
      col = mix(col, vec3(0.012, 0.011, 0.01), seam * 0.75);
      wRoadPatch = inside * (tar ? 1.0 : 0.4);
    }
  }

  // ---- cracks: meandering contour cracks + alligator cracking in the wheel paths and near edges
  float crackiness = 0.35 + 0.65 * smoothstep(hw - 1.6, hw - 0.3, aLat) + rut * 0.5 + (nA.g - 0.5) * 0.8;
  float c1 = 1.0 - smoothstep(0.0, 0.018, abs(nB.b - 0.5));
  float c2 = 1.0 - smoothstep(0.0, 0.03, abs(nC.a - 0.5));
  float c3 = 1.0 - smoothstep(0.0, 0.012, abs(texture2D(wNoiseTex, vec2(lat * 0.11, s * 0.019)).a - 0.5)); // long cracks
  float crack = max(c1 * step(0.45, crackiness), max(c2 * step(0.85, crackiness), c3));
  crack *= 1.0 - wRoadPatch * 0.7;
  float edgeMoss = smoothstep(hw - 1.2, hw - 0.2, aLat);
  vec3 crackCol = mix(vec3(0.008, 0.008, 0.007), vec3(0.03, 0.045, 0.015), edgeMoss * nB.r);
  col = mix(col, crackCol, crack * 0.85);

  // ---- potholes
  {
    float cs = floor(s / 12.0);
    vec2 h = wHash22(vec2(cs, 41.0));
    if (h.x < 0.36) {
      vec2 c = vec2(mix(-hw + 0.55, hw - 0.55, wHash12(vec2(cs, 43.0))), cs * 12.0 + 1.5 + h.y * 9.0);
      float r = mix(0.2, 0.62, wHash12(vec2(cs, 47.0)));
      vec2 d = vec2(lat, s) - c;
      d.y *= 0.75;
      float ang = atan(d.y, d.x);
      float wob = texture2D(wNoiseTex, vec2(ang * 0.159 + c.y * 0.013, c.x * 0.07)).g - 0.5;
      float rr = r * (1.0 + wob * 0.6);
      float dist = length(d);
      wRoadPot = 1.0 - smoothstep(rr - 0.03, rr + 0.015, dist);
      float rim = smoothstep(rr - 0.12, rr, dist) * (1.0 - smoothstep(rr, rr + 0.22, dist));
      col *= 1.0 - rim * 0.32;
      col = mix(col, vec3(0.02, 0.018, 0.016) + nC.r * 0.025, wRoadPot);
    }
  }

  // ---- worn markings: dashed white centre (solid double yellow on curves), white edge lines
  {
    float k = abs(vRoadA.x) * 0.01;
    float yellow = smoothstep(1.0 / 330.0, 1.0 / 210.0, k);
    float fade = vRoadA.y;
    float wear = smoothstep(0.2, 0.8, nC.r * 0.7 + nB.r * 0.6 - 0.05);
    float dashOn = step(fract(s / 9.0), 0.36);
    float cW = (1.0 - smoothstep(0.05, 0.068, aLat)) * dashOn;
    float cY = 1.0 - smoothstep(0.042, 0.06, abs(aLat - 0.1));
    float eOff = vRoadA.w;
    float leftOn = 1.0 - step(0.5, mod(eOff + 0.01, 2.0));
    float rightOn = 1.0 - step(1.5, eOff + 0.01);
    float edgeL = (1.0 - smoothstep(0.045, 0.065, abs(aLat - (hw - 0.32)))) * (lat < 0.0 ? leftOn : rightOn);
    float markW = cW * (1.0 - yellow) * fade + edgeL * smoothstep(0.0, 0.3, fade + 0.25);
    float markY = cY * yellow * fade;
    wRoadMark = max(markW, markY) * mix(0.18, 0.88, wear) * (1.0 - wRoadPot) * (1.0 - wRoadPatch * 0.85) * (1.0 - crack * 0.8);
    vec3 markCol = markY > markW ? vec3(0.55, 0.38, 0.09) : vec3(0.5, 0.5, 0.46);
    col = mix(col, markCol * (0.8 + nC.b * 0.3), wRoadMark);
  }

  // ---- dirt, mud and moss creeping in from the edges
  float edgeDirt = smoothstep(hw - 0.75 - edgeN * 0.55, hw - 0.05, aLat);
  col = mix(col, vec3(0.045, 0.038, 0.026) * (0.8 + nB.g * 0.5), edgeDirt * 0.62);
  col = mix(col, vec3(0.04, 0.041, 0.024), edgeDirt * edgeMoss * smoothstep(0.6, 0.72, nA.a * 0.55 + nB.r * 0.35 + nC.g * 0.3) * 0.4);

  // ---- puddles: in ruts, at the crowned edges and in potholes
  {
    float pm = texture2D(wPuddleTex, vec2(lat * 0.105 + 0.31, s * 0.043)).r;
    float pm2 = texture2D(wPuddleTex, vec2(lat * 0.071 + 0.62, s * 0.021 + 0.5)).r;
    float prof = 0.42 + 0.5 * smoothstep(hw - 1.5, hw - 0.4, aLat) + 0.28 * rut;
    float pv = max(pm, pm2 * 0.92) * prof + wRoadPot * 0.95 + (nC.r - 0.5) * 0.09 + (nB.a - 0.5) * 0.08; // ragged shoreline
    float thr = mix(0.86, 0.5, clamp(wWetness, 0.0, 1.0));
    wRoadPuddle = smoothstep(thr, thr + 0.09, pv) * step(0.03, wWetness);
    col = mix(col, col * 0.42 + vec3(0.002, 0.003, 0.004), wRoadPuddle);
  }
  diffuseColor.rgb = col;
}
`;

const ROAD_ROUGH = /* glsl */ `
roughnessFactor = mix(roughnessFactor, 0.5, wRoadPatch * 0.6);
roughnessFactor = mix(roughnessFactor, 0.6, wRoadMark);
roughnessFactor *= 1.0 - clamp(wWetness, 0.0, 1.0) * 0.3;
roughnessFactor = mix(roughnessFactor, 0.03, wRoadPuddle);
`;

const ROAD_NORMAL = /* glsl */ `
normal = normalize(mix(normal, normalize(vRoadGeoN), wRoadPuddle));
`;

const ROAD_EMISSIVE = /* glsl */ `
{
  // wet sheen: puddles mirror the fog / sky glow at grazing angles
  vec3 vdir = normalize(vViewPosition);
  float fres = pow(1.0 - clamp(dot(normal, vdir), 0.0, 1.0), 5.0);
  totalEmissiveRadiance += wFogColor * fres * (wRoadPuddle * 0.55 + 0.08 * clamp(wWetness, 0.0, 1.0));
}
`;

export function createRoadMaterial(priority = 0) {
  const map = texOr('asphalt', null, { repeat: [1 / 3.2, 1 / 3.2] });
  const normalMap = texOr('asphalt_normal', null, { repeat: [1 / 3.2, 1 / 3.2] });
  const m = paintedMaterial({
    name: 'road',
    color: 0xffffff,
    map,
    normalMap,
    roughness: 0.82,
    brush: 0.35,
    wet: 0.8,
    puddles: 0,
    moss: 0,
    dirt: 0,
  });
  if (m.normalScale) m.normalScale.set(0.9, 0.9);
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1 - (3 - priority) * 0.5;
  m.polygonOffsetUnits = -4 - (3 - priority) * 3;
  const puddle = texOr('puddle_mask', worldNoiseTexture());
  chainPatch(m, 'worldRoad', (shader) => {
    shader.uniforms.wNoiseTex = { value: worldNoiseTexture() };
    shader.uniforms.wPuddleTex = { value: puddle };
    shader.uniforms.wTime = U.uTime;
    shader.uniforms.wWetness = U.uWetness;
    shader.uniforms.wRain = U.uRain;
    shader.uniforms.wFogColor = U.uFogColor;
    shader.uniforms.wHalfW = { value: W.halfWidth };
    let v = shader.vertexShader;
    v = inject(v, '#include <common>', ROAD_VERT_DECL);
    v = inject(v, ['#include <uv_vertex>', '#include <begin_vertex>'], 'vRoadUv = uv; vRoadA = aRoad;');
    v = inject(v, '#include <defaultnormal_vertex>', 'vRoadGeoN = normalize(transformedNormal);');
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = inject(f, '#include <common>', ROAD_FRAG_DECL);
    f = inject(f, ['#include <map_fragment>', '#include <color_fragment>'], ROAD_ALBEDO);
    f = inject(f, '#include <roughnessmap_fragment>', ROAD_ROUGH);
    f = inject(f, '#include <normal_fragment_maps>', ROAD_NORMAL);
    f = inject(f, '#include <emissivemap_fragment>', ROAD_EMISSIVE);
    shader.fragmentShader = f;
  });
  return m;
}

// ---------------------------------------------------------------------------
// TERRAIN
// ---------------------------------------------------------------------------
const TER_VERT_DECL = /* glsl */ `
attribute vec4 aTerrain;
varying vec4 vTer;
varying vec3 vTerW;
varying vec3 vTerN;
`;
const TER_FRAG_DECL = /* glsl */ `
uniform sampler2D wNoiseTex;
uniform sampler2D tSoil;
uniform sampler2D tSoilN;
uniform sampler2D tLitter;
uniform sampler2D tLitterN;
uniform sampler2D tMoss;
uniform sampler2D tGravel;
uniform sampler2D tGravelN;
uniform sampler2D tRock;
uniform sampler2D tRockN;
uniform sampler2D tPuddle;
uniform vec3 wFogColor;
uniform float wWetness;
varying vec4 vTer;
varying vec3 vTerW;
varying vec3 vTerN;
float wTerWet = 0.0;
float wTerRock = 0.0;
float wTerGravel = 0.0;
float wTerPool = 0.0;
vec3 wTerBump = vec3(0.0);
vec3 wdx, wdy;
// flat ground: one projection from above; banks: blended side projections (no stretched soil)
vec3 terTri(sampler2D t, float s, vec3 w) {
  vec3 p = vTerW * s, dx = wdx * s, dy = wdy * s, c = vec3(0.0);
  if (w.y > 0.02) c += textureGrad(t, p.xz, dx.xz, dy.xz).rgb * w.y;
  if (w.x > 0.02) c += textureGrad(t, p.zy, dx.zy, dy.zy).rgb * w.x;
  if (w.z > 0.02) c += textureGrad(t, p.xy, dx.xy, dy.xy).rgb * w.z;
  return c;
}
// tangent-space normal detail of the three projections as a world-space offset
vec3 terTriN(sampler2D t, float s, vec3 w) {
  vec3 p = vTerW * s, dx = wdx * s, dy = wdy * s, c = vec3(0.0);
  if (w.y > 0.02) { vec2 q = textureGrad(t, p.xz, dx.xz, dy.xz).xy * 2.0 - 1.0; c += vec3(q.x, 0.0, q.y) * w.y; }
  if (w.x > 0.02) { vec2 q = textureGrad(t, p.zy, dx.zy, dy.zy).xy * 2.0 - 1.0; c += vec3(0.0, q.y, q.x) * w.x; }
  if (w.z > 0.02) { vec2 q = textureGrad(t, p.xy, dx.xy, dy.xy).xy * 2.0 - 1.0; c += vec3(q.x, q.y, 0.0) * w.z; }
  return c;
}
float terLum(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
`;
const TER_ALBEDO = /* glsl */ `
{
  vec3 wp = vTerW;
  vec3 n = normalize(vTerN);
  wdx = dFdx(wp);
  wdy = dFdy(wp);
  float e = vTer.x * 30.0;
  float pad = vTer.y;
  float wet = vTer.z;
  vec4 nz = texture2D(wNoiseTex, wp.xz * 0.011);
  vec4 nz2 = texture2D(wNoiseTex, wp.xz * 0.06 + 0.3);
  vec4 nz3 = texture2D(wNoiseTex, wp.xz * 0.31 + 0.7);
  vec3 bw = pow(abs(n), vec3(6.0));
  bw /= (bw.x + bw.y + bw.z);
  float slope = 1.0 - n.y;
  vec3 soil = terTri(tSoil, 0.37, bw);
  vec3 bump = terTriN(tSoilN, 0.37, bw) * 1.1;
  vec3 col = soil * mix(0.72, 1.12, nz2.g) * mix(vec3(1.0), vec3(1.12, 0.95, 0.8), smoothstep(0.35, 0.75, nz.b)); // laterite tint in places

  // leaf litter lies in drifts on the flatter ground; the drift edge follows the leaves themselves
  vec2 lUv = wp.xz * 0.52 + vec2(0.13, 0.71);
  vec3 litter = texture2D(tLitter, lUv).rgb;
  float lm = nz.g * 0.55 + nz2.r * 0.45 + nz3.g * 0.2 + smoothstep(1.2, 5.0, e) * 0.3 - smoothstep(0.12, 0.4, slope) * 0.55 + (terLum(litter) - 0.1) * 1.4;
  lm = smoothstep(0.58, 0.72, lm);
  col = mix(col, litter * mix(0.7, 1.05, nz3.r), lm);
  bump = mix(bump, vec3(texture2D(tLitterN, lUv).xy * 2.0 - 1.0, 0.0).xzy * 1.3, lm);

  // moss in the shade, on damp banks: broken patches, muted
  vec3 moss = texture2D(tMoss, wp.xz * 0.33).rgb;
  float mm = smoothstep(0.62, 0.74, nz2.b * 0.6 + nz.r * 0.35 + nz3.b * 0.22 + smoothstep(0.1, 0.35, slope) * 0.08 + (terLum(moss) - 0.12) * 0.7) * (1.0 - lm * 0.6);
  col = mix(col, moss * vec3(0.62, 0.58, 0.5), mm * 0.7);

  // shoulder: compacted gravel worked into mud, ragged boundary into the soil
  float sh = 1.0 - smoothstep(0.55, 1.75, e + (nz2.r - 0.5) * 1.5 + (nz3.g - 0.5) * 0.9);
  wTerGravel = sh;
  vec3 gravel = texture2D(tGravel, wp.xz * 0.62).rgb;
  float gm = smoothstep(0.42, 0.6, nz2.g * 0.55 + nz3.r * 0.35 + (terLum(gravel) - 0.15) * 0.9 + 0.08);
  vec3 mud = soil * vec3(0.62, 0.56, 0.5);
  vec3 shc = mix(mud, gravel * 0.8, gm);
  vec2 gN = texture2D(tGravelN, wp.xz * 0.62).xy * 2.0 - 1.0;
  col = mix(col, shc, sh);
  bump = mix(bump, mix(bump * 0.7, vec3(gN.x, 0.0, gN.y) * 1.3, gm), sh);

  // rock showing through on steep cuttings
  float rockM = smoothstep(0.34, 0.5, slope + (nz2.g - 0.5) * 0.34 + (nz3.b - 0.5) * 0.12);
  wTerRock = rockM;
  if (rockM > 0.01) {
    vec3 rock = terTri(tRock, 0.27, bw) * mix(vec3(1.0), vec3(0.8, 0.74, 0.66), nz.b);
    col = mix(col, rock, rockM);
    bump = mix(bump, terTriN(tRockN, 0.27, bw) * 1.4, rockM);
  }
  // pads under set pieces
  float pd = clamp(pad * 1.5, 0.0, 1.0);
  col = mix(col, mix(gravel, soil * 0.8, 0.3), pd);
  bump = mix(bump, vec3(gN.x, 0.0, gN.y), pd);

  // water standing in the low spots of the verge, dark damp rims round it
  float pool = texture2D(tPuddle, wp.xz * 0.083 + 0.21).r + (nz3.a - 0.5) * 0.12;
  float near = (1.0 - smoothstep(2.2, 5.5, e)) * (1.0 - smoothstep(0.03, 0.12, slope)) * smoothstep(0.05, 0.4, wWetness) * (1.0 - pd * 0.6);
  float damp = smoothstep(0.38, 0.62, pool) * near;
  wTerPool = smoothstep(0.68, 0.73, pool) * near;
  col *= mix(1.0, 0.5, max(wet, damp));
  col = mix(col, col * 0.5, wTerPool);
  wTerWet = max(wet, damp * 0.8);
  // cavities of the photo read deeper under the low light
  wTerBump = bump * (1.0 - wTerPool);
  diffuseColor.rgb = col;
}
`;
const TER_ROUGH = /* glsl */ `
roughnessFactor = mix(roughnessFactor, 0.96, wTerGravel * 0.6);
roughnessFactor = mix(roughnessFactor, 0.78, wTerRock);
roughnessFactor = mix(roughnessFactor, 0.5, wTerWet * 0.8);
roughnessFactor = mix(roughnessFactor, 0.05, wTerPool);
`;
const TER_NORMAL = /* glsl */ `
{
  float bk = 1.0 - smoothstep(35.0, 90.0, length(vViewPosition));
  normal = normalize((viewMatrix * vec4(normalize(normalize(vTerN) + wTerBump * bk), 0.0)).xyz);
}
`;

export function createTerrainMaterial() {
  const m = paintedMaterial({ name: 'terrain', color: 0xffffff, roughness: 0.93, brush: 0.2, wet: 0.45, puddles: 0, moss: 0 });
  const white = worldNoiseTexture();
  const t = {
    tSoil: texOr('soil', white),
    tSoilN: texOr('soil_normal', white),
    tLitter: texOr('leaf_litter', texOr('soil', white)),
    tLitterN: texOr('leaf_litter_normal', white),
    tMoss: texOr('moss', white),
    tGravel: texOr('gravel', texOr('soil', white)),
    tGravelN: texOr('gravel_normal', white),
    tRock: texOr('rock', white),
    tRockN: texOr('rock_normal', white),
    tPuddle: texOr('puddle_mask', white),
  };
  chainPatch(m, 'worldTerrain2', (shader) => {
    shader.uniforms.wNoiseTex = { value: worldNoiseTexture() };
    for (const [k, v] of Object.entries(t)) shader.uniforms[k] = { value: v };
    shader.uniforms.wFogColor = U.uFogColor;
    shader.uniforms.wWetness = U.uWetness;
    let v = shader.vertexShader;
    v = inject(v, '#include <common>', TER_VERT_DECL);
    v = inject(v, '#include <begin_vertex>', 'vTer = aTerrain; vTerW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTerN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = inject(f, '#include <common>', TER_FRAG_DECL);
    f = inject(f, ['#include <map_fragment>', '#include <color_fragment>'], TER_ALBEDO);
    f = inject(f, '#include <roughnessmap_fragment>', TER_ROUGH);
    f = inject(f, '#include <normal_fragment_maps>', TER_NORMAL);
    // standing water mirrors the fog and the sky glow, like the puddles on the road
    f = inject(f, '#include <emissivemap_fragment>', '{ float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0); totalEmissiveRadiance += wFogColor * wTerPool * (0.1 + fr * 0.7); }');
    shader.fragmentShader = f;
  });
  return m;
}

// ---------------------------------------------------------------------------
// WATER (creek / pond): dark, glossy, slowly flowing ripples
// ---------------------------------------------------------------------------
export function createWaterMaterial() {
  // photo surface (ripple normals from a real water photo, floating leaf litter and pollen scum,
  // glossy water / matte debris roughness) when the library has it; procedural ripples otherwise
  const photo = hasPhotoTexture('water_surface');
  const nrm = photo ? texOr('water_surface_normal', null, { repeat: [0.3, 0.16] }) : texOr('water_ripple', null, { repeat: [0.35, 0.18] });
  const m = photo
    ? paintedMaterial({
        name: 'water', color: 0xffffff, map: texOr('water_surface', null, { repeat: [0.22, 0.12] }),
        roughnessMap: texOr('water_surface_rough', null, { repeat: [0.22, 0.12] }), roughness: 1, metalness: 0.0,
        normalMap: nrm, brush: 0.15, wet: 1, puddles: 0,
      })
    : paintedMaterial({ name: 'water', color: 0x0b0e10, roughness: 0.06, metalness: 0.0, normalMap: nrm, brush: 0.15, wet: 1, puddles: 0 });
  if (m.normalScale) m.normalScale.set(0.35, 0.35);
  chainPatch(m, 'worldWater', (shader) => {
    shader.uniforms.wFogColor = U.uFogColor;
    let f = shader.fragmentShader;
    f = inject(f, '#include <common>', 'uniform vec3 wFogColor;');
    f = inject(
      f,
      '#include <emissivemap_fragment>',
      `{ vec3 vdir = normalize(vViewPosition); float fres = pow(1.0 - clamp(dot(normal, vdir), 0.0, 1.0), 4.0); totalEmissiveRadiance += wFogColor * (0.08 + fres * 0.9); }`,
    );
    shader.fragmentShader = f;
  });
  m.userData.flow = nrm;
  return m;
}
