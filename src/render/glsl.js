// GLSL snippets shared by the render module's shaders. Registered as ShaderChunks
// (`#include <dlb_common>`, `#include <dlb_fog_common>`) so other modules' custom
// ShaderMaterials can use them too.

/** Hashes + cheap value noise (no samplers, safe anywhere). */
export const DLB_COMMON = /* glsl */ `
#ifndef DLB_COMMON_INCLUDED
#define DLB_COMMON_INCLUDED
float dlbHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float dlbHash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 dlbHash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float dlbNoise2(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = dlbHash12(i), b = dlbHash12(i + vec2(1.0, 0.0));
  float c = dlbHash12(i + vec2(0.0, 1.0)), d = dlbHash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float dlbNoise3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dlbHash13(i), dlbHash13(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(dlbHash13(i + vec3(0.0, 1.0, 0.0)), dlbHash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(dlbHash13(i + vec3(0.0, 0.0, 1.0)), dlbHash13(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(dlbHash13(i + vec3(0.0, 1.0, 1.0)), dlbHash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float dlbFbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * dlbNoise2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s / 0.9375;
}
float dlbLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Interleaved gradient noise (per-pixel jitter)
float dlbIGN(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
#endif
`;

/**
 * Halogen headlamp beam pattern in tangent space (ax = right / forward, ay = up / forward, relative
 * to a horizontal aim). Left-hand traffic (Thailand): the cutoff is flat ~1.2 % below the horizon on
 * the right (oncoming) side and kicks up toward the kerb on the left. hi 0..1 blends to high beam.
 * Peak ~1. Used by the real SpotLights (ShaderPatches.js).
 */
export const DLB_BEAM_FN = /* glsl */ `
#ifndef DLB_BEAM_FN_INCLUDED
#define DLB_BEAM_FN_INCLUDED
float dlbLampBeam(float ax, float ay, float hi) {
  float dn = max(-ay, 0.0);       // below the lamp's horizon: dn = lamp height / distance on a flat road
  float wide = 1.0 / (1.0 + dn * 8.0); // the foreground is spread wide, so the two lamps blend into one
  float cut = -0.004 + clamp(-ax - 0.01, 0.0, 0.26) * 0.20; // level ahead, rising toward the kerb
  float t = cut - ay;             // > 0 below the cutoff
  float b = max(t, 0.0), up = max(-t, 0.0);
  float q = (ax + 0.035) * wide;  // aimed a little toward the kerb
  q *= q;
  // crisp only straight ahead (far away), a broad penumbra where it falls on the banks
  float soft = 0.010 + 0.10 * smoothstep(0.05, 0.45, abs(ax));
  // each term serves one stretch of road: 30-60 m, 12-30 m, 5-12 m, the verges
  float below = 12.0 * exp(-q * 30.0 - b * 62.0) + 2.5 * exp(-q * 11.0 - b * 26.0)
              + 0.68 * exp(-q * 3.5 - b * 7.0) + 0.11 * exp(-q * 1.2 - b * 2.0);
  // stray light above the cutoff: banks, trunks and low leaves
  float spill = (0.15 * exp(-up * 13.0) + 0.06 * exp(-up * 3.0)) * exp(-ax * ax);
  // fades out toward the bumper as fast as the light would pile up there
  float low = (smoothstep(-soft, soft * 1.2, t) * below + spill) * exp(-dn * dn * 36.0);
  float high = 0.0;
  if (hi > 0.001) {
    float y = ay - 0.002, qh = ax * wide;
    qh *= qh;
    high = 3.8 * exp(-qh * 60.0 - y * y * 420.0) + 1.4 * exp(-qh * 15.0 - (ay - 0.01) * (ay - 0.01) * 60.0)
         + 0.60 * exp(-qh * 4.0 - (ay - 0.03) * (ay - 0.03) * 16.0) + 0.12 * exp(-qh * 1.2 - max(ay, 0.0) * 4.0);
    high = high * exp(-dn * dn * 178.0) + 0.4 * low;
  }
  // fluted lens: faint vertical bands in the light
  float flute = 1.0 + 0.045 * sin(ax * 83.0) * sin(ax * 31.0 + 0.8);
  return mix(low, high, hi) * flute;
}
#endif
`;

/** Uniform declarations for the global dlb* uniforms (fog, wind, headlights, lamps). */
export const DLB_GLOBALS_PARS = /* glsl */ `
#ifndef DLB_GLOBALS_INCLUDED
#define DLB_GLOBALS_INCLUDED
uniform float dlbTime;
uniform float dlbHour;
uniform float dlbWetness;
uniform float dlbRain;
uniform vec2 dlbWindDir;
uniform float dlbWindStrength;
uniform vec3 dlbFogColor;
uniform float dlbFogDensity;
uniform float dlbFogHeight;
uniform float dlbFogHeightFalloff;
uniform float dlbFogHeightDensity;
uniform float dlbFogNoise;
uniform float dlbGroundMist;
uniform float dlbGroundMistFalloff;
uniform vec3 dlbHeadlightPos;
uniform vec3 dlbHeadlightDir;
uniform float dlbHeadlightOn;
uniform vec3 dlbHeadlightColor;
uniform vec4 dlbHeadlightCone;
uniform float dlbHeadlightHigh;
uniform vec3 dlbSunDir;
uniform vec3 dlbSunScatter;
uniform vec3 dlbMoonDir;
uniform vec3 dlbMoonScatter;
uniform vec4 dlbLampPos[4];
uniform vec4 dlbLampCol[4];
uniform float dlbSurreal;
uniform float dlbDawn;
uniform vec3 dlbAmbient;
uniform float dlbFlash;
uniform vec3 dlbSkyZenith;
uniform vec3 dlbSkyHorizon;
uniform highp sampler3D dlbFogNoiseTex;
#endif
`;

/**
 * Fog maths: exponential distance fog + analytic exponential height fog + drifting
 * 3D noise + sun/moon forward scattering + headlight cone ray-march + analytic lamp
 * in-scattering. Requires dlb_common + dlb_globals.
 */
export const DLB_FOG_COMMON = /* glsl */ `
#ifndef DLB_FOG_COMMON_INCLUDED
#define DLB_FOG_COMMON_INCLUDED
// Smoothstep-interpolated value noise (same shape as dlbNoise3) from the 32³ lattice
// texture: the warped coordinate makes the hardware trilinear filter do the smooth blend,
// so it is ONE 3D fetch instead of 8 hashes (tiles every 32 cells).
float dlbFogNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  return texture(dlbFogNoiseTex, (i + f + 0.5) * (1.0 / 32.0)).r;
}
float dlbFogNoiseAt(vec3 p) {
  vec3 drift = vec3(dlbWindDir.x, 0.0, dlbWindDir.y) * dlbTime * (0.35 + dlbWindStrength * 1.2) + vec3(0.0, dlbTime * 0.05, dlbTime * 0.02);
  vec3 q = (p - drift) * 0.085;
  return dlbFogNoise3(q) * 0.62 + dlbFogNoise3(q * 2.37 + vec3(7.1, 3.3, 1.9)) * 0.38;
}
// integral of exp(-k * (y(t) - base)) along a ray, analytic
float dlbExpLayer(vec3 ro, vec3 rd, float d, float k) {
  float h0 = max(ro.y - dlbFogHeight, -25.0);
  float t = k * rd.y * d;
  float integ = abs(t) > 1e-3 ? (1.0 - exp(-t)) / t : 1.0 - 0.5 * t;
  // clamped: rays diving into deep valleys fill up with mist without overflowing
  return min(exp(-k * h0) * d * integ, 1e4);
}
// optical depth: x = distance + height fog, y = dense ground mist (both without noise)
vec2 dlbFogOptical2(vec3 ro, vec3 rd, float d) {
  float main = dlbFogDensity * d + dlbFogHeightDensity * dlbExpLayer(ro, rd, d, max(dlbFogHeightFalloff, 1e-4));
  float ground = dlbGroundMist > 0.0 ? dlbGroundMist * dlbExpLayer(ro, rd, d, max(dlbGroundMistFalloff, 1e-3)) : 0.0;
  return min(vec2(main, ground), vec2(60.0));
}
// optical depth along a ray of length d (no noise)
float dlbFogOptical(vec3 ro, vec3 rd, float d) {
  vec2 o = dlbFogOptical2(ro, rd, d);
  return o.x + o.y;
}
// Soft headlight beam shape along a unit direction from the lamps (fog scatter, particles, leaf
// glow): low beam stops at the cutoff, high beam reaches up into the canopy.
float dlbBeamSoft(vec3 l) {
  vec3 f = dlbHeadlightDir;
  float z = dot(l, f);
  if (z < 0.2) return 0.0;
  vec3 r = normalize(vec3(-f.z, 0.0, f.x));
  float ax = dot(l, r) / z, ay = (l.y - f.y * z) / z;
  float h = max(1.0 - ax * ax * 2.6, 0.0);
  float c = ay - clamp(-ax, 0.0, 0.26) * 0.27;
  float low = (smoothstep(0.03, -0.03, c) * max(1.0 + ay * 1.8, 0.0) + 0.045 * max(1.0 - abs(ay) * 1.6, 0.0)) * h * h;
  float hy = max(1.0 - ay * ay * 9.0, 0.0);
  float high = (0.5 + 0.9 * exp(-(ax * ax + ay * ay) * 40.0)) * h * h * hy * hy;
  return mix(low, high, dlbHeadlightHigh);
}
float dlbPhaseHG(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
}
// colour of the fog medium seen along rd (ambient fog + sun/moon forward glow)
vec3 dlbFogTint(vec3 rd) {
  vec3 c = dlbFogColor;
  float cs = dot(rd, dlbSunDir);
  c += dlbSunScatter * (dlbPhaseHG(cs, 0.78) * 2.5 + 0.35 * max(cs, 0.0) + 0.1);
  float cm = dot(rd, dlbMoonDir);
  c += dlbMoonScatter * (dlbPhaseHG(cm, 0.8) * 2.5 + 0.15);
  c += dlbFlash * vec3(0.05, 0.055, 0.07);
  return c;
}
// light scattered toward the camera by the headlight beam and nearby lamps
vec3 dlbInscatter(vec3 ro, vec3 rd, float d, float sigma, vec2 fragXY) {
  vec3 acc = vec3(0.0);
  // the medium drifts with the wind: beams and lamp halos show rolling mist, not a flat glow
  vec3 drift = vec3(dlbWindDir.x, 0.06, dlbWindDir.y) * dlbTime * (0.45 + dlbWindStrength * 1.4);
  if (dlbHeadlightOn > 0.001) {
    float range = dlbHeadlightCone.z;
    float tmax = min(d, range + 4.0);
    int steps = int(dlbHeadlightCone.w);
    float dt = tmax / float(max(steps, 1));
    float jit = dlbIGN(fragXY); // static dither: no per-frame shimmer in the beam haze
    float sum = 0.0;
    for (int i = 0; i < 16; i++) {
      if (i >= steps) break;
      float t = (float(i) + jit) * dt;
      vec3 lv = ro + rd * t - dlbHeadlightPos;
      float ld = length(lv);
      vec3 l = lv / max(ld, 1e-3);
      float cone = dlbBeamSoft(l);
      if (cone <= 0.0) continue; // outside the beam: nothing to scatter
      // no glow wall right in front of the lamps / windshield: the haze builds up a few metres out
      float att = 1.0 / (1.0 + 0.07 * ld * ld) * (1.0 - smoothstep(range * 0.55, range, ld)) * smoothstep(1.5, 8.0, ld) * smoothstep(2.5, 12.0, t);
      float ph = 0.06 + dlbPhaseHG(dot(l, -rd), 0.55) * 0.6;
      // subtle volumetric texture: mist density inside the beam drifting through the light
      float m = dlbFogNoise3((ro + rd * t - drift) * 0.4);
      float dens = 0.5 + 1.0 * m;
      sum += cone * att * ph * dens * exp(-sigma * t);
    }
    acc += dlbHeadlightColor * (sum * dt * dlbHeadlightOn * (sigma * 20.0 + 0.04) * 0.45);
  }
  for (int i = 0; i < 4; i++) {
    vec4 lp = dlbLampPos[i];
    vec3 lc = dlbLampCol[i].rgb;
    if (lc.r + lc.g + lc.b < 1e-4) continue;
    vec3 oc = ro - lp.xyz;
    float b = dot(rd, oc);
    float c = dot(oc, oc);
    float h2 = max(c - b * b, 0.09);
    float h = sqrt(h2);
    float tm = min(d, max(-b, 0.0) + lp.w);
    float ts = min(tm, 3.0); // clear air around the viewer (no halo inside the cabin)
    // windowed 1/r^2 kernel: integral of 1/(h^2+t^2) - 1/(h^2+R^2+t^2), keeps the halo local
    float R = lp.w * 0.32;
    float H = sqrt(h2 + R * R);
    float I = (atan((tm + b) / h) - atan((ts + b) / h)) / h - (atan((tm + b) / H) - atan((ts + b) / H)) / H;
    float dist = sqrt(c);
    // patchy halo: mist density where the view ray passes the lamp (drifts with the wind)
    float mh = dlbFogNoise3((ro + rd * clamp(-b, 0.0, d) - drift * 0.7) * 0.3);
    acc += lc * (max(I, 0.0) * 0.00065 * (sigma * 16.0 + 0.012) * exp(-sigma * dist * 0.5) * (0.6 + 0.8 * mh));
  }
  return acc;
}
// Cheap environment radiance for reflections (no env map): sky gradient seen through the
// haze, darker below the horizon, plus the nearest lamps as soft reflected glows.
vec3 dlbEnvRadiance(vec3 r, vec3 wp, float rough) {
  float y = r.y;
  vec3 sky = mix(dlbSkyHorizon, dlbSkyZenith, smoothstep(0.0, 0.75, y));
  vec3 c = mix(dlbFogTint(r), sky, smoothstep(0.0, 0.55, y) * 0.65);
  c = mix(c, dlbFogColor * 0.35, smoothstep(0.02, -0.35, y));
  float k = mix(2600.0, 30.0, sqrt(clamp(rough, 0.0, 1.0)));
  for (int i = 0; i < 4; i++) {
    vec3 lc = dlbLampCol[i].rgb;
    if (lc.r + lc.g + lc.b < 1e-4) continue;
    vec3 lv = dlbLampPos[i].xyz - wp;
    float d2 = dot(lv, lv);
    vec3 ldir = lv * inversesqrt(max(d2, 1e-4));
    float cs = dot(r, ldir);
    float g = exp(-(1.0 - cs) * k) * (k / 60.0 + 1.0) * 0.012;
    // wet asphalt / puddles: smooth, up-facing reflections of a lamp stretch into a long,
    // crisp vertical streak toward the viewer (narrow across, long along the view)
    float smoothK = 1.0 - smoothstep(0.12, 0.45, rough);
    if (smoothK > 0.0 && r.y > 0.0) {
      float csH = dot(normalize(r.xz + 1e-5), normalize(ldir.xz + 1e-5));
      float dEl = r.y - ldir.y;
      float streak = exp(-(1.0 - csH) * k * 1.2 - dEl * dEl * k * 0.035) * (k / 60.0 + 1.0) * 0.012;
      g = max(g, streak * 0.55 * smoothK);
    }
    // wide lobe: the lamp's fog halo seen in reflection
    float halo = exp(-(1.0 - cs) * 18.0) * 0.0035 * (dlbFogDensity * 30.0 + 0.3);
    c += lc * (g + halo) / (1.0 + d2 * 0.08);
  }
  return c;
}
// Full fog: returns the fogged colour of a surface at world position wp.
vec3 dlbApplyFog(vec3 col, vec3 wp, vec2 fragXY) {
  vec3 ro = cameraPosition;
  vec3 rv = wp - ro;
  float d = length(rv);
  vec3 rd = rv / max(d, 1e-4);
  float n = 0.55 * dlbFogNoiseAt(ro + rd * min(d * 0.5, 7.0)) + 0.45 * dlbFogNoiseAt(ro + rd * min(d, 30.0));
  float nn = smoothstep(0.22, 0.78, n);
  float nm = mix(1.0, 0.3 + 1.4 * nn, dlbFogNoise);
  // ground mist rolls in drifts: much stronger contrast than the fog above it
  float nmG = mix(1.0, 0.08 + 2.0 * nn * nn, min(dlbFogNoise * 1.3, 1.0));
  vec2 o2 = dlbFogOptical2(ro, rd, d);
  // no mist inside the cabin or on the hands (first 2 m), thinner air over the hood and the first
  // metres of road; beyond ~5 m the density is the physical one, so fog thickens with distance
  float dn = min(d, 5.0);
  o2 = max(o2 - dlbFogOptical2(ro, rd, dn) * (0.5 + 0.5 * min(2.0 / max(dn, 1e-3), 1.0)), vec2(0.0));
  float od = o2.x * nm + o2.y * nmG;
  float T = exp(-od);
#ifdef DLB_FOG_ADDITIVE
  return col * T;
#else
  float sigma = min(od / max(d, 1e-3), 4.0);
  // lights scattered in the medium follow the same drifting patches (beams look patchy)
  vec3 ins = dlbInscatter(ro, rd, d, sigma, fragXY) * (0.45 + 0.55 * nm);
  // the low mist is paler than the fog above it (catches sky / moon light): a visible layer
  vec3 tint = dlbFogTint(rd);
  float gFrac = (o2.y * nmG) / max(od, 1e-4);
  tint = mix(tint, tint * 1.35 + dlbMoonScatter * 0.5 + dlbAmbient * 0.02, gFrac);
  return col * T + tint * (1.0 - T) + ins;
#endif
}
// Transmittance only (for additive particles / glows).
float dlbFogTransmittance(vec3 wp) {
  vec3 ro = cameraPosition;
  vec3 rv = wp - ro;
  float d = length(rv);
  return exp(-dlbFogOptical(ro, rv / max(d, 1e-4), d));
}
#endif
`;

/** Headlight cone factor at a world point (for particles lit by the beam). */
export const DLB_HEADLIGHT_FN = /* glsl */ `
#ifndef DLB_HEADLIGHT_FN_INCLUDED
#define DLB_HEADLIGHT_FN_INCLUDED
float dlbHeadlightAt(vec3 p) {
  if (dlbHeadlightOn < 0.001) return 0.0;
  vec3 lv = p - dlbHeadlightPos;
  float ld = length(lv);
  float cone = dlbBeamSoft(lv / max(ld, 1e-3));
  return cone * dlbHeadlightOn / (1.0 + 0.02 * ld * ld) * (1.0 - smoothstep(dlbHeadlightCone.z * 0.6, dlbHeadlightCone.z, ld));
}
vec3 dlbLampLightAt(vec3 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 lc = dlbLampCol[i].rgb;
    vec3 lv = p - dlbLampPos[i].xyz;
    float r = dlbLampPos[i].w;
    float d2 = dot(lv, lv);
    float fall = max(0.0, 1.0 - d2 / max(r * r, 1e-3));
    acc += lc * fall * fall / (1.0 + d2);
  }
  return acc * 0.012;
}
#endif
`;

/**
 * Liquid blood on glass (#include <dlb_glass_blood>, needs dlb_common). The CC0 photo blood
 * canvas gives detail and thickness (alpha); this turns it into a liquid:
 *   thin = translucent red stain over what is behind, thick = near-black crimson, a darker
 *   meniscus rim, refraction of the scene through the drop (the caller samples `refr` at
 *   uv + dlbGlassBloodOffset(grad)), sharp wet highlights from the light around, and
 *   drying (age 0..1) to a matte brown.
 *   grad = vec2(dFdx(bl.a), dFdy(bl.a)) taken in uniform control flow.
 */
export const DLB_GLASS_BLOOD = /* glsl */ `
#ifndef DLB_GLASS_BLOOD_INCLUDED
#define DLB_GLASS_BLOOD_INCLUDED
vec2 dlbGlassBloodOffset(vec2 grad) { return clamp(grad * 0.6, vec2(-0.02), vec2(0.02)); }
// returns rgb + coverage (a)
vec4 dlbGlassBlood(vec3 behind, vec3 refr, vec4 bl, vec2 grad, float lit, float fres, float age) {
  float th = bl.a;
  if (th < 0.004) return vec4(behind, 0.0);
  float thick = smoothstep(0.25, 0.9, th);
  // thin film: the scene seen through it, refracted and stained red
  vec3 film = refr * vec3(0.42, 0.03, 0.035);
  // thick: near-black crimson, a touch of the photo detail, faint light transport
  vec3 body = mix(vec3(0.05, 0.002, 0.006), bl.rgb * 0.6, 0.35) * (0.4 + 0.6 * lit) + refr * vec3(0.06, 0.0, 0.0);
  vec3 c = mix(film, body, thick);
  // meniscus: blood piles up at the outline -> darker rim
  float slope = length(grad);
  float rim = smoothstep(0.02, 0.12, slope) * (1.0 - thick * 0.5);
  c *= 1.0 - 0.45 * rim;
  // drying: browner, duller
  c = mix(c, vec3(0.055, 0.022, 0.014) * (0.4 + 0.6 * lit), age * 0.85);
  // sharp wet highlight on the bulging drop (normal from the thickness slope), from the light around
  vec3 n = normalize(vec3(-grad * 6.0, 1.0));
  float spec = pow(max(dot(n, normalize(vec3(-0.35, 0.55, 0.76))), 0.0), 90.0);
  c += vec3(1.0, 0.86, 0.82) * spec * (0.25 + 1.5 * fres) * lit * 0.6 * (1.0 - age) * smoothstep(0.15, 0.6, th);
  float cov = smoothstep(0.01, 0.2, th);
  return vec4(mix(behind, c, cov), cov);
}
#endif
`;
