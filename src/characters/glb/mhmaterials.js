// Materials for the MakeHuman characters (one draw call for skin + clothes + hair + brows + lashes +
// teeth + tongue + wet-hair veil, one for the eyes). Built on render's skinMaterial / paintedMaterial
// (fog, wetness, painterly grading, wrap lighting) and patched with:
//   * compact expression morphs: 20 channels (ARKit face units + the ghost "uncanny") fetched from a
//     per-person float texture (only face / proxy vertices have rows), applied in bind space
//   * per-part shading (vertex attribute apart): 0 skin (MakeHuman photo skin tinted to the Thai skin
//     tone; stubble / moustache, moles and scars, forehead lines, oily T-zone, sweat sheen), 1 clothes
//     (procedural atlas + mask: cut-outs, sequins, roughness), 2 hair cards (grey + alpha, tinted,
//     thinning / balding / wet), 3 brows, 4 lashes, 5 teeth, 6 tongue, 8 wet-hair veil over the face
//   * ghost skin: grey-white pallor, veins, bloodless lips, dark sockets, wet sheen, decay, blood
//     stains; animated gore (bleeding eyes / mouth, wounds) and the crushed face, as in materials.js
//   * the post-skin neck twist shared with the eyes and accessories
import * as THREE from 'three';
import { skinMaterial, paintedMaterial } from '../../render/index.js';
import { settings } from '../../core/Settings.js';
import { HANDS, HAND_REF } from './handpack.js';
import { MH } from './mhpack.js';

export const MORPH_CHANNELS = [
  'blinkL', 'blinkR', 'wideL', 'wideR', 'squintL', 'squintR', 'lidsDown', 'lidsUp', 'browInnerUp', 'browDown',
  'browOuterUp', 'jawOpen', 'smileL', 'smileR', 'frown', 'stretch', 'pucker', 'sneer', 'lowerDown', 'uncanny',
];
export const NCH = MORPH_CHANNELS.length;
export const MORPH_TEX_W = 4096;
const HEAD_W = 2048, HEAD_H = 1472; // head maps

/** Uniform block of one MakeHuman character (shared by its body, eyes and accessories). */
// (Vector4's own default has w = 1: with it every living person had the ghosts' black eyes)
export function makeMHUniforms(t, P) {
  const e = t.eyes;
  const f = t.face;
  return {
    uFaceA: { value: new THREE.Vector4(0, 0, 0, 0) }, // jaw, smile, frown, mouthStretch
    uFaceB: { value: new THREE.Vector4(0, 0, 0, 0) }, // browRaise, browFurrow, browSad, creepy
    uEye: { value: new THREE.Vector4(1, 1, 0, 0) },
    uEyeShape: { value: new THREE.Vector4(0.0128, 0.0052, 0.0036, 0.06) },
    uGhost: { value: new THREE.Vector4(0, 0, 0, 0) }, // pale, sockets, wet, black eyes
    uGhost2: { value: new THREE.Vector4(0, 0, 0, 0) }, // veins, pupils (-1 pinprick .. 1 dilated), decay, eye style (0 normal 1 black 2 glow 3 milky)
    uLmEyeL: { value: e[0].clone() },
    uLmEyeR: { value: e[1].clone() },
    uLmEyeC: { value: [t.eyeCenters[0].clone(), t.eyeCenters[1].clone()] },
    uLmMouth: { value: new THREE.Vector3(f.mouthHalfW, f.mouth.y, f.mouth.z) },
    uLmJaw: { value: new THREE.Vector4(e[0].y - 0.035, t.Gp[t.index.Head].z + 0.005, f.chinY, 0) },
    uLmNose: { value: new THREE.Vector4(f.noseTip.x, f.noseTip.y, f.noseTip.z, f.browY) },
    uLmTop: { value: f.top.clone() },
    uLmNeck: { value: new THREE.Vector4(0, t.Gp[t.index.neck_01].y + 0.04, t.Gp[t.index.neck_01].z + 0.012, 0.058) },
    uTwistO: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTwistD: { value: new THREE.Vector4(0, 1, 0, 0.12) },
    uGore: { value: new THREE.Vector4(0, 0, 0, 0) },
    uGoreW: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCrush: { value: 0 },
    uShoeCol: { value: new THREE.Color(0.06, 0.05, 0.045) },
    // photographed fabric detail (CC0 scans, one texture array): layers of top / bottom / shoes, on 0|1
    uFab: { value: MH.tex?.fabrics || null },
    // head maps (tools/blender/humans): relief + cavity, skin tone ratio + seam mask, brow / root / beard hairs
    uHead: { value: MH.tex?.head || null },
    uRel: { value: new THREE.Vector4(0.2, 0.6, 1, 0.6) }, // old relief, blood / blotches, pores, brow density
    uBrow: { value: new THREE.Vector4(1, 0, 0, 0) }, // brows: thickness, straightness, lift, distance apart (map units)
    uRim: { value: new THREE.Vector2(...(P?.geo?.userData.rim || [9, 9])) }, // |x| range in which the scanned hand joins the arm
    // garments: relief array, colours (top, second, bottom, buttons), print (layer or -1, repeats per metre, strength, weave layer), shine
    uGar: { value: MH.tex?.garments || null },
    uPrint: { value: MH.tex?.prints || null },
    uGarCol: { value: [0, 1, 2, 3].map(() => new THREE.Color(0.4, 0.38, 0.34)) },
    uGarPrint: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(-1, 3, 0, 1)) },
    uGarK: { value: new THREE.Vector4(0, 0, 0, 0) }, // wear (faded, creased), shine top, shine bottom, grime
    uSway: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
    uGrey: { value: 0 }, // share of grey strands in the hair, brows and beard
    uTime: { value: 0 },
    // scanned hands (handpack.js) and the tileable skin micro-relief
    uHandCol: { value: HANDS.tex?.col || null },
    uHandNrm: { value: HANDS.tex?.nrm || null },
    uSkinDet: { value: HANDS.tex?.det || null },
    uHandK: { value: new THREE.Vector4(1, 0, 0, HANDS.ready ? 1 : 0) }, // relief, dirt, -, pack loaded
    uMorphTex: { value: P ? P.morphTex : null },
    uMorphW: { value: new Float32Array(NCH) },
    uSkinMap: { value: null },
    uHairMap: { value: null },
    uPartsMap: { value: null },
    uSkinTint: { value: new THREE.Vector3(1, 1, 1) },
    uSkinCol: { value: new THREE.Color(0.5, 0.3, 0.2) }, // target skin colour (linear)
    uHairCol: { value: new THREE.Color(0.02, 0.018, 0.016) },
    // first-person body (MH_FP): shoulder line |x|, garment layer of the trousers, height up to which skin shows,
    // 0 = no torso; 1 + r = torso from r metres off the eye (he looks down at himself)
    uFpCut: { value: new THREE.Vector4(0.2, 0, 1, 0) },
    uRoots: { value: 0 }, // hair roots shaded into the scalp (0 for shaved / balding heads)
    uLook: { value: new THREE.Vector4(0, 0, 0, 0) }, // stubble, hair thinning, balding, sweat
    uLook2: { value: new THREE.Vector4(0, 0, 0, 0) }, // old (0..1), moustache, male (0/1), forehead lines
    uVeil: { value: new THREE.Vector4(0, 0, 0, 0) }, // amount, gap centre x, gap half width, -
    uStain: { value: new THREE.Vector4(0, 0, 0, 0) }, // blood stains, decay, dirt, -
    uMarks: { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] }, // xyz, radius (>0 mole, <0 scar)
  };
}

// --------------------------------------------------------------------------------------- shared GLSL
const VERT = /* glsl */ `
attribute float apart;
attribute float amask;
attribute float amorph;
attribute vec4 aux;
uniform vec4 uSway[16];
flat varying vec2 vGar;
varying vec2 vWeave;
varying vec3 vBindN;
uniform sampler2D uMorphTex;
uniform float uMorphW[${NCH}];
uniform vec4 uTwistO, uTwistD;
uniform float uCrush;
uniform vec3 uLmEyeL, uLmEyeR, uLmMouth;
varying vec3 vBind;
varying float vPart;
varying vec4 vMaskV;
varying vec2 vMhUv;
varying vec2 vUvh;
varying float vHand;
varying float vHandNail;
vec3 mhMorph() {
  if (amorph < -0.5) return vec3(0.0);
  vec3 d = vec3(0.0);
  int base = int(amorph + 0.5) * ${NCH};
  for (int i = 0; i < ${NCH}; i++) {
    float w = uMorphW[i];
    if (abs(w) > 0.001) {
      int k = base + i;
      d += w * texelFetch(uMorphTex, ivec2(k % ${MORPH_TEX_W}, k / ${MORPH_TEX_W}), 0).xyz;
    }
  }
  return d;
}
vec3 glbCrushD(vec3 p) {
  vec3 c = vec3(-0.055, uLmEyeL.y + 0.02, uLmEyeL.z - 0.045);
  float w = exp(-dot(p - c, p - c) / (2.0 * 0.03 * 0.03));
  vec3 n = normalize(p - vec3(0.0, uLmEyeL.y, uLmEyeL.z - 0.07));
  vec3 d = -n * 0.016 * w;
  d.z -= 0.006 * exp(-pow(abs(p.x / 0.012), 2.0) - pow(abs((p.y - uLmMouth.y - 0.035) / 0.012), 2.0));
  d.x += 0.003 * exp(-pow(abs(p.x / 0.012), 2.0) - pow(abs((p.y - uLmMouth.y - 0.035) / 0.014), 2.0));
  return d * uCrush;
}
vec3 glbTwist(vec3 p) {
  if (abs(uTwistO.w) < 1e-4) return p;
  vec3 a = uTwistD.xyz;
  vec3 r = p - uTwistO.xyz;
  float h = dot(r, a) / uTwistD.w;
  float w = smoothstep(0.15, 1.0, h) * (1.0 - smoothstep(0.16, 0.24, length(r - a * dot(r, a))) * (1.0 - smoothstep(0.9, 1.3, h)));
  float an = uTwistO.w * w;
  float c = cos(an), s = sin(an);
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

const FRAG = /* glsl */ `
uniform vec3 uShoeCol;
uniform mediump sampler2DArray uFab, uHead, uGar, uPrint;
uniform vec3 uGarCol[4];
uniform vec4 uGarPrint[4], uGarK;
flat varying vec2 vGar;
varying vec2 vWeave;
varying vec3 vBindN;
uniform vec4 uRel, uBrow;
uniform vec2 uRim;
uniform float uGrey;
uniform sampler2D uSkinMap;
uniform sampler2D uHairMap;
uniform sampler2D uPartsMap;
uniform vec3 uSkinTint;
uniform vec3 uSkinCol;
uniform vec3 uHairCol;
uniform vec4 uLook, uLook2, uVeil, uStain;
uniform float uRoots;
uniform vec4 uFpCut;
uniform vec4 uMarks[4];
uniform vec4 uFaceA, uFaceB, uEye, uGhost, uGhost2;
uniform vec3 uLmEyeL, uLmEyeR, uLmMouth, uLmTop;
uniform vec4 uLmJaw, uLmNose;
uniform vec4 uGore, uGoreW, uLmNeck;
uniform float uTime;
varying vec3 vBind;
varying float vPart;
varying vec4 vMaskV;
varying vec2 vMhUv;
varying vec2 vUvh;
varying float vHand;
varying float vHandNail;
uniform sampler2D uHandCol, uHandNrm, uSkinDet;
uniform vec4 uHandK;
vec2 mhDetN = vec2(0.0);
vec3 mhGarD = vec3(0.0); // cloth relief: change of the normal in bind space
float glbSkin = 0.0;
float glbBloodWet = 0.0;
float mhRough = 0.6;
float mhBumpH = 0.0;
float mhHair = 1.0; // sheen of hair strands (1 for everything else)
float mhHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float mhHash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
// balding crown / receding temples (bind space)
float mhBald(vec3 p, float bald) {
  float dc = length((p - uLmTop).xz);
  float r0 = 0.07 * bald + 0.02 * (bald - 0.5);
  float crown = (1.0 - smoothstep(r0 - 0.012, r0 + 0.012, dc)) * smoothstep(uLmTop.y - 0.088, uLmTop.y - 0.066, p.y);
  float z0 = uLmTop.z + 0.035 + 0.05 * (1.0 - bald);
  float temple = smoothstep(z0 - 0.008, z0 + 0.01, p.z) * smoothstep(uLmTop.y - 0.07, uLmTop.y - 0.052, p.y);
  return max(crown, temple);
}
// hairs drawn in the head map: every hair carries a priority, so a threshold gives the density. Far away the
// mipmapped average stands in for the single hairs
float mhHairs(float v, float dens, float px) {
  float thr = mix(1.02, 0.1, clamp(dens, 0.0, 1.0));
  return dens <= 0.0 ? 0.0 : mix(smoothstep(thr - 0.07, thr + 0.07, v), clamp(v * dens * 2.1, 0.0, 1.0), clamp(log2(max(px, 1.0)) * 0.4, 0.0, 1.0));
}
// single strands between dark and grey
vec3 mhStrand(float id, float tone) {
  vec3 dark = mix(uHairCol, vec3(0.024, 0.019, 0.015), step(0.12, dot(uHairCol, vec3(0.333)))), grey = clamp(uHairCol, vec3(0.3, 0.285, 0.262), vec3(0.42, 0.4, 0.372)) * (0.3 + 0.8 * uGrey);
  return mix(dark, grey, smoothstep(uGrey + 0.06, uGrey - 0.06, id)) * tone;
}
// short hairs too fine to tell apart (brows, stubs, roots): the person's mix of dark and grey
vec3 mhShort(float n) { return mix(mix(uHairCol, vec3(0.022, 0.018, 0.015), step(0.12, dot(uHairCol, vec3(0.333)))), vec3(0.27, 0.255, 0.235), uGrey * 0.8) * (0.6 + 0.8 * n); }
float mhNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(mhHash3(i), mhHash3(i + vec3(1, 0, 0)), f.x), mix(mhHash3(i + vec3(0, 1, 0)), mhHash3(i + vec3(1, 1, 0)), f.x), f.y);
  float b = mix(mix(mhHash3(i + vec3(0, 0, 1)), mhHash3(i + vec3(1, 0, 1)), f.x), mix(mhHash3(i + vec3(0, 1, 1)), mhHash3(i + vec3(1, 1, 1)), f.x), f.y);
  return mix(a, b, f.z);
}
float glbHash(vec2 p) { return mhHash(p); }
float glbRun(vec3 p, float x0, float y0, float halfW, float len, float seed) {
  float dy = y0 - p.y;
  if (dy < -0.003 || dy > len + 0.012 || len <= 0.0005) return 0.0;
  float wob = sin(p.y * 83.0 + seed * 7.0) * 0.0012 + sin(p.y * 29.0 + seed * 3.0) * 0.0022;
  float dx = p.x - x0 - wob;
  float k = clamp(dy / len, 0.0, 1.0);
  float w = halfW * (1.0 - 0.55 * k) * (0.8 + 0.4 * sin(p.y * 160.0 + seed));
  float core = (1.0 - smoothstep(w * 0.55, w, abs(dx))) * (1.0 - smoothstep(len - 0.003, len + 0.002, dy));
  float drop = 1.0 - smoothstep(w * 1.0, w * 1.5, length(vec2(dx, dy - len)));
  return max(core, drop) * smoothstep(-0.003, 0.001, dy);
}
float glbGoreAmt(vec3 p) {
  float b = 0.0;
  float red = uGore.w > 0.5 ? 0.55 : 1.0;
  float eyes = uGore.x * red, mouth = uGore.y * red, wound = uGore.z * red;
  if (eyes > 0.001 && p.z > uLmEyeL.z - 0.03) {
    for (int s = 0; s < 2; s++) {
      float sx = s == 0 ? 1.0 : -1.0;
      vec3 e = s == 0 ? uLmEyeL : uLmEyeR;
      b = max(b, glbRun(p, e.x - sx * 0.002, e.y - 0.006, 0.0021, 0.075 * eyes, 1.0 + sx));
      b = max(b, glbRun(p, e.x + sx * 0.004, e.y - 0.007, 0.0014, 0.05 * eyes * eyes, 3.0 + sx));
    }
  }
  if (mouth > 0.001 && p.z > uLmMouth.z - 0.06) {
    b = max(b, glbRun(p, 0.005, uLmMouth.y + 0.002, 0.0016, 0.03 * mouth, 5.0));
    b = max(b, glbRun(p, -0.006, uLmMouth.y + 0.002, 0.0013, 0.022 * mouth, 6.0));
    b = max(b, glbRun(p, 0.011, uLmMouth.y - 0.004, 0.0028, 0.11 * mouth, 7.0));
    b = max(b, glbRun(p, -0.004, uLmMouth.y - 0.004, 0.0022, 0.08 * mouth, 8.0));
    b = max(b, glbRun(p, -0.015, uLmMouth.y - 0.004, 0.0018, 0.13 * mouth * mouth, 9.0));
  }
  if (wound > 0.001) {
    int type = int(uGoreW.w + 0.5);
    if (type == 1) {
      vec2 q = vec2(p.x, p.z - uLmNeck.z);
      float ang = atan(q.x, q.y);
      float front = 1.0 - smoothstep(1.7, 2.3, abs(ang));
      float gy = uLmNeck.y + 0.006 * sin(ang * 2.0);
      float gash = (1.0 - smoothstep(0.0012, 0.0012 + 0.004 * wound, abs(p.y - gy))) * front * step(length(q), uLmNeck.w + 0.05);
      b = max(b, gash);
      float col = floor(ang * 9.0);
      float h1 = glbHash(vec2(col, 3.1)), h2 = glbHash(vec2(col, 7.7));
      float cx = (col + 0.3 + h2 * 0.4) / 9.0;
      float da = (ang - cx) * max(0.05, length(q));
      float len = wound * (0.06 + h1 * h1 * 0.55) * front;
      vec3 pp = vec3(da, p.y, 0.0);
      b = max(b, glbRun(pp, 0.0, gy - 0.002, 0.0035 + h2 * 0.004, len, col));
      b = max(b, (1.0 - smoothstep(0.0, 0.03 + 0.05 * wound, gy - p.y)) * step(p.y, gy) * front * wound * 0.85 * smoothstep(0.02, 0.0, abs(da) - 0.02 - 0.05 * wound));
    } else {
      vec3 c = uGoreW.xyz;
      float r0 = (type == 2 ? 0.012 : 0.03) * (0.4 + wound);
      b = max(b, 1.0 - smoothstep(r0 * 0.6, r0, length((p - c).xy)));
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        b = max(b, glbRun(p, c.x + (fi - 2.0) * r0 * 0.45, c.y - r0 * 0.5, 0.0025, wound * (0.05 + glbHash(vec2(fi, 2.0)) * 0.18), fi + 11.0));
      }
    }
  }
  return clamp(b, 0.0, 1.0);
}
`;

const FRAG_MAP = /* glsl */ `
{
  vec2 uv = vMhUv;
  // uv derivatives in uniform control flow (the cut-out mip estimate below needs them)
  vec2 mhUvDx = dFdx(vMhUv), mhUvDy = dFdy(vMhUv);
  vec2 hDx = dFdx(vUvh), hDy = dFdy(vUvh);
  int part = int(vPart + 0.5);
  vec3 c = vec3(1.0);
  float alpha = 1.0, hairK = 0.0, mhSoft = 0.0; // hairK: roots, brows and shaded scalp keep their colour on the dead
  vec3 p = vBind;
  if (part == 0) {
    // ---------------- skin: MakeHuman photo skin, tinted to the character's tone
    // luminance detail of the photo + half of its local hue variation, carried onto the character's
    // tone; skin albedo keeps the natural R >= G >= B order (no green / blue casts from the tint)
    vec3 sk = texture2D(uSkinMap, uv).rgb;
    vec3 avgS = uSkinCol / max(uSkinTint, vec3(1e-3));
    const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
    float lumS = dot(sk, LW) / max(dot(avgS, LW), 1e-4);
    c = uSkinCol * mix(vec3(lumS), sk / max(avgS, vec3(1e-4)), 0.5);
    c.g = min(c.g, c.r * 0.97);
    c.b = min(c.b, c.g * 1.02);
    glbSkin = 1.0;
    bool isHand = vHand > 0.5;
    vec3 hN = vec3(0.5, 0.5, 0.42);
    float nail = 0.0;
    if (isHand) {
      // scanned hand: the photo colour as a ratio to the back of the hand, carried onto the character's
      // tone (pale palms and nails, dark knuckle creases, veins)
      vec3 hr = textureGrad(uHandCol, uv, mhUvDx, mhUvDy).rgb / vec3(${HAND_REF.join(', ')});
      hN = textureGrad(uHandNrm, uv, mhUvDx, mhUvDy).xyz;
      float light = smoothstep(0.12, 0.5, dot(uSkinCol, LW)); // light skin has less palm contrast
      hr = pow(hr, vec3(mix(0.95, 0.7, light)));
      c = uSkinCol * hr;
      nail = smoothstep(0.3, 0.9, vHandNail);
    }
    // the photo of the arm and the scan of the hand meet in the plain tone of the person: no line across the forearm
    c = mix(uSkinCol * (0.94 + 0.12 * mhNoise(p * 62.0)), c, clamp(max(uRim.x - abs(p.x), abs(p.x) - uRim.y) / 0.035, 0.0, 1.0));
    float headF = vMaskV.w;
    float rootK = 0.0;
    float old = uLook2.x;
    float headUv = step(-0.5, vUvh.x), relCav = 0.0;
    // scalp of shaved / balding heads: skin with a stubble shadow instead of the hair in the skin photo
    float scalp = vMaskV.y * max(uLook.z, step(0.5, uLook.y) * 0.5);
    c = mix(c, uSkinCol * (0.92 + 0.16 * mhNoise(p * 120.0)), scalp * 0.8);
    if (headUv > 0.5) {
      vec2 hs = vec2(${HEAD_W}.0, ${HEAD_H}.0);
      float px = max(length(hDx * hs), length(hDy * hs));
      vec3 rel = textureGrad(uHead, vec3(vUvh, 0.0), hDx, hDy).rgb;
      vec4 tn = textureGrad(uHead, vec3(vUvh, 1.0), hDx, hDy);
      vec3 hr = textureGrad(uHead, vec3(vUvh, 2.0), hDx, hDy).rgb;
      // blood and blotches of the scan as a ratio on the person's own tone; lips keep their full colour
      c = mix(c, uSkinCol * mix(vec3(1.0), tn.rgb * 2.0, mix(uRel.y, 1.0 - 0.45 * old, vMaskV.x)), tn.a);
      // the relief of old skin: folds, furrows, crow's feet (share by age), darker and redder in the creases
      relCav = (rel.b - 0.502) * uRel.x * 2.0;
      mhDetN = (rel.xy - 0.502) * 2.4 * uRel.x;
      c *= 1.0 + clamp(relCav * 0.5, -0.4, 0.1);
      c *= mix(vec3(1.0), vec3(0.88, 0.7, 0.64), clamp(-relCav * 1.6, 0.0, 1.0));
      // sun and age spots
      float spot = smoothstep(0.62, 0.72, mhNoise(p * 95.0)) * smoothstep(0.42, 0.66, mhNoise(p * 21.0 + 2.0)) * smoothstep(0.35, 0.9, old);
      c *= mix(vec3(1.0), vec3(0.74, 0.64, 0.56), spot * 0.55);
      float keep = 1.0 - (uLook.z > 0.0 ? mhBald(p, uLook.z) : 0.0);
      // under the hair the scalp is in shade; the hairs in the map thin out toward the hairline
      float dens = textureLod(uHead, vec3(vUvh, 2.0), 5.0).g;
      float shade = smoothstep(0.01, 0.2, dens) * keep * uRoots;
      c *= 1.0 - 0.72 * shade;
      c = mix(c, uHairCol * 0.8, shade * 0.55 * smoothstep(0.7, 1.0, uRoots)); // a full head of hair hides its scalp
      hairK = shade * 0.8;
      float sid = clamp(mhNoise(p * 760.0) * 1.7 - 0.35, 0.0, 1.0);
      rootK = mhHairs(hr.g, uRoots * keep, px);
      c = mix(c, mhShort(sid), rootK * 0.92);
      // beard: stubs over a grey shadow; the moustache may be fuller
      float lipBand = smoothstep(uLmMouth.y + 0.002, uLmMouth.y + 0.006, p.y) * (1.0 - smoothstep(uLmNose.y - 0.012, uLmNose.y - 0.006, p.y));
      float bd = max(uLook.x, uLook2.y * lipBand);
      if (bd > 0.0) {
        float sh = textureLod(uHead, vec3(vUvh, 2.0), 4.0).b;
        c = mix(c, c * vec3(0.7, 0.72, 0.76), clamp(sh * 5.0 * bd, 0.0, 0.55));
        c = mix(c, mhShort(sid), mhHairs(hr.b * 1.15, bd * 0.9, px) * 0.82);
      }
      // brows
      // the person's own shape: the map's brow is read thinner, straighter or more arched, higher, further apart
      float bx = abs(vUvh.x - 0.5) - uBrow.w, bt = clamp((bx - 0.03) / 0.17, 0.0, 1.0), bk = clamp(bx, 0.01, 0.2);
      float by0 = 0.41260 + bk * (-0.36022 + bk * (-5.94918 + bk * (86.37577 + bk * -231.71874)));
      float by1 = mix(by0, 0.392 + 0.012 * bt, uBrow.y > 0.0 ? uBrow.y : uBrow.y * 0.45) - uBrow.z - 0.011 * bt * bt;
      vec2 bu = vec2(0.5 + sign(vUvh.x - 0.5) * bx, by0 + (vUvh.y - by1) / uBrow.x);
      float bh = bx > 0.0 ? textureGrad(uHead, vec3(bu, 2.0), hDx * vec2(1.0, 1.0 / uBrow.x), hDy * vec2(1.0, 1.0 / uBrow.x)).r : 0.0;
      float bw = mhHairs(bh * step(abs(vUvh.y - by1), 0.05), uRel.w, px);
      c = mix(c, mhShort(sid), bw * 0.9);
      mhDetN *= 1.0 - bw * 0.6;
      rootK = max(rootK, bw);
      mhBumpH += (rootK + bw) * 0.00005;
      glbSkin = 1.0 - rootK * 0.9;
      hairK = max(hairK, rootK);
    }
    // moles and scars
    for (int i = 0; i < 4; i++) {
      vec4 m = uMarks[i];
      if (m.w > 0.0) {
        float d = length(p - m.xyz);
        c = mix(c, c * vec3(0.32, 0.24, 0.2), 1.0 - smoothstep(m.w * 0.6, m.w, d));
      } else if (m.w < 0.0) {
        vec3 q = p - m.xyz;
        float d = length(vec2(q.x * 2.4 - q.y * 0.6, q.y * 0.18));
        float sc = (1.0 - smoothstep(-m.w * 0.05, -m.w * 0.12, d)) * step(abs(q.y), -m.w) * step(abs(q.z), 0.02);
        c = mix(c, c * vec3(1.18, 0.98, 0.95), sc * 0.7);
        mhBumpH -= sc * 0.0004;
      }
    }
    // roughness: oily T-zone, lips, sweat
    float tz = (1.0 - smoothstep(0.012, 0.03, abs(p.x))) * smoothstep(uLmMouth.y + 0.01, uLmNose.y, p.y) * headF;
    mhRough = mix(0.62, 0.47, tz);
    mhRough = mix(mhRough, 0.34, vMaskV.x);
    mhRough *= 1.0 - 0.45 * uLook.w;
    mhRough = mix(mhRough, 0.62, rootK) + clamp(-relCav, 0.0, 0.3) * 0.3;
    if (uHandK.w > 0.5) {
      // photographed skin micro-relief: fine crossing lines and pores (normal), dark cavities, and a
      // specular that breaks up instead of one smooth waxy sheen
      vec2 ds = isHand ? vec2(7.5) : headUv > 0.5 ? vec2(23.0, ${(23 * HEAD_H / HEAD_W).toFixed(2)}) : vec2(34.0);
      vec2 du = headUv > 0.5 ? vUvh : uv, dux = headUv > 0.5 ? hDx : mhUvDx, duy = headUv > 0.5 ? hDy : mhUvDy;
      vec3 det = textureGrad(uSkinDet, du * ds, dux * ds, duy * ds).xyz;
      vec3 det2 = textureGrad(uSkinDet, du.yx * ds.yx * 0.37, dux.yx * ds.yx * 0.37, duy.yx * ds.yx * 0.37).xyz;
      float dk = (isHand ? 0.55 : 0.8 * uRel.z) * (1.0 - nail) * (1.0 - 0.7 * vMaskV.x) * (1.0 - rootK);
      mhDetN += (det.xy - 0.5) * dk + (det2.yx - 0.5) * dk * 0.5;
      float cav = (det.b - 0.5) + (det2.b - 0.5) * 0.6;
      c *= 1.0 + cav * (isHand ? 0.22 : 0.3) * (1.0 - nail);
      mhRough = clamp(mhRough - cav * (isHand ? 0.22 : 0.42), 0.2, 1.0);
      // blood under the skin is never even: broad blotches, redder where they are darker
      if (!isHand) c *= vec3(1.0) + (mhNoise(p * 58.0) * 0.6 + mhNoise(p * 135.0) * 0.4 - 0.5) * vec3(0.1, 0.2, 0.2);
      if (isHand) {
        vec2 hn = hN.xy * 2.0 - 1.0;
        mhDetN += hn / sqrt(max(1.0 - dot(hn, hn), 0.09)) * uHandK.x;
        mhRough = mix(clamp(0.5 + (hN.z - 0.42) * 0.9 - cav * 0.2, 0.25, 0.9), 0.3, nail) * (1.0 - 0.3 * uLook.w);
      }
    } else {
      mhBumpH += (mhNoise(p * 900.0) - 0.5) * 0.00006 + (mhNoise(p * 260.0) - 0.5) * 0.00008;
    }
  } else if (part == 1) {
    // ---------------- shoes and sandals: photographed leather, scuffed, dusty toward the sole
    float dl = texture(uFab, vec3(uv * 10.0, 6.0)).r - 0.5;
    float wear = mhNoise(p * 34.0) * 0.6 + mhNoise(p * 110.0) * 0.4 - 0.5;
    c = uShoeCol * (1.0 + dl * 0.7) * (1.0 + wear * 0.4);
    c = mix(c, vec3(0.11, 0.09, 0.07), smoothstep(0.035, 0.004, p.y + wear * 0.02) * 0.65);
    mhRough = clamp(0.52 - dl * 0.4 + wear * 0.3, 0.2, 1.0);
    mhBumpH += dl * 0.0004;
  } else if (part == 7) {
    // ---------------- garments: baked cut, seams and folds (relief), photographed weave and prints laid along the cloth
    int slot = int(vGar.x + 0.5);
    vec4 pr = uGarPrint[slot];
    vec3 rl = texture(uGar, vec3(uv, vGar.y)).rgb;
    vec2 wDx = dFdx(vWeave), wDy = dFdy(vWeave);
    if (dot(wDx, wDx) > 0.0025) wDx = vec2(0.001, 0.0);
    if (dot(wDy, wDy) > 0.0025) wDy = vec2(0.0, 0.001);
    float wide = slot == 3 ? 0.0 : textureGrad(uFab, vec3(vWeave * 3.4 + 0.3, pr.w), wDx * 3.4, wDy * 3.4).r - 0.5; // slubs and uneven threads, seen from across a room
    float wv = slot == 3 ? 0.5 : textureGrad(uFab, vec3(vWeave * 15.0, pr.w), wDx * 15.0, wDy * 15.0).r;
    // a thread is felt at arm's length and gone beyond a metre: no line patterns
    wv = mix(wv, 0.5, smoothstep(0.00028, 0.0010, max(length(wDx), length(wDy))));
    wide *= smoothstep(0.0002, 0.0011, max(length(wDx), length(wDy)));
    c = uGarCol[slot];
#ifdef MH_FP
    if (slot == 3) c *= 0.3; // dark buttons on his own cuffs
#endif
    if (pr.x > -0.5 && slot < 3) {
      bool stripe = pr.x > 9.5;
      vec2 pk = stripe ? vec2(pr.y, 0.0) : vec2(pr.y);
      vec3 pt = textureGrad(uPrint, vec3(vWeave * pk + (stripe ? vec2(0.0, 0.36) : vec2(0.0)), stripe ? pr.x - 10.0 : pr.x), wDx * pk, wDy * pk).rgb;
      c = pr.z > 1.0 ? c * (0.35 + pow(dot(pt, vec3(0.333)) * 3.4, 2.2) * 0.9) : mix(c, mix(vec3(dot(pt, vec3(0.333))), pt, 0.62) * mix(vec3(1.0), c * 5.0, 0.6), pr.z);
    }
    // relief: the change of the normal as a vector in bind space, with the cavity along the normal
    vec3 gN = normalize(vBindN);
    mhGarD = (rl - 0.502) * 2.4;
    float cv = dot(mhGarD, gN);
    mhGarD -= gN * cv;
    cv *= 2.0;
    float d = wv - 0.5;
    float big = mhNoise(p * 7.0) * 0.6 + mhNoise(p * 23.0) * 0.4 - 0.5;
    c *= 1.0 + d * 0.5 + wide * 0.34;
    c *= 1.0 + clamp(cv * 0.38, -0.34, 0.12 + 0.12 * uGarK.x);  // grime in the seams, rubbed edges
    c = mix(c, vec3(dot(c, vec3(0.333))) * 1.12, clamp(uGarK.x * (0.2 + big * 0.3), 0.0, 0.4));
    c *= 1.0 + big * (0.05 + 0.08 * uGarK.x);
    // hands, seat and hems pick up dirt; sweat darkens the armpits and the back
    c *= mix(vec3(1.0), vec3(0.66, 0.6, 0.52), uGarK.w * smoothstep(0.1, 0.45, big + 0.3 * smoothstep(-0.05, -0.6, cv)));
    float swt = uLook.w * smoothstep(0.42, 0.62, mhNoise(p * 9.0 + 4.0) * 0.5 + 0.5 * exp(-pow(length((p - vec3(sign(p.x) * 0.155, uLmNeck.y - 0.17, uLmNeck.z)) * vec3(1.0, 0.8, 1.0)) / 0.075, 2.0)));
    if (vGar.x < 0.5) c *= 1.0 - 0.32 * swt;
    float shine = slot == 2 ? uGarK.z : uGarK.y;
    mhRough = slot == 3 ? 0.35 : clamp(mix(0.93, 0.5, shine) - d * 0.3 - swt * 0.2, 0.2, 1.0);
    mhBumpH += slot == 3 ? 0.0 : d * 0.00022 + wide * 0.0006;
    mhHair = slot == 3 ? 1.0 : mix(0.18, 1.0, shine);
  } else if (part == 2 || part == 4) {
    // ---------------- hair cards (strand atlas: tone, strand id, coverage) and lashes
    vec4 t = part == 2 ? texture2D(uHairMap, uv) : texture2D(uPartsMap, uv);
    alpha = t.a;
    // mip-aware coverage: mipmapped alpha averages strands away with distance (thin, flickering hair
    // and brows); scaling by the mip level keeps the cut-out area constant at every distance
    vec2 ts = vec2(part == 2 ? textureSize(uHairMap, 0) : textureSize(uPartsMap, 0));
    vec2 dxs = mhUvDx * ts, dys = mhUvDy * ts;
    float mipL = max(0.0, 0.5 * log2(max(dot(dxs, dxs), dot(dys, dys))));
    mhSoft = mipL * 0.6;
    alpha *= (1.0 + mipL * 0.25) * (part == 4 && uLook2.z > 0.5 ? 0.74 : 1.0);
    if (part == 2) {
      // thinning (old age): single strands go, never patches
      alpha *= smoothstep(uLook.y * 0.62 - 0.06, uLook.y * 0.62 + 0.06, t.r * 0.3 + t.g * 0.7 + 0.02 + mhNoise(p * 90.0) * 0.12);
      // balding crown / receding temples: soft-edged, so the hairline thins out instead of a hard cut
      float bald = uLook.z;
      if (bald > 0.0) {
        alpha *= 1.0 - mhBald(p, bald);
      }
      // every strand has its own tone and tilt: colour, relief and sheen break up along the lock
      float tip = 1.0 - uv.y;
      alpha *= smoothstep(0.0, 0.008, tip - fract(t.g * 7.3) * 0.022); // strands leave the scalp one by one, never as the straight edge of a card
      c = mhStrand(t.g, 0.12 + 1.15 * t.r * t.r) * mix(uv.x > 0.75 ? 0.82 : 0.45, 1.0, smoothstep(0.0, 0.4, tip)); // short hair: no dark root per card (it read as scales)
      mhRough = 0.5 - 0.12 * t.r;
      mhHair = (0.1 + 0.55 * t.r * t.r) * (1.0 - 0.5 * uGhost.z);
      mhDetN = vec2((t.r - 0.6) * 0.9, (t.g - 0.5) * 0.55);
    } else {
      c = vec3(0.012, 0.01, 0.009) * clamp(t.r / 0.31, 0.0, 2.0);
      mhRough = 0.5;
    }
    float wet = uGhost.z;
    c *= 1.0 - 0.45 * wet;
    mhRough = mix(mhRough, 0.18, wet);
  } else if (part == 5 || part == 6) {
    c = texture2D(uPartsMap, uv).rgb;
    if (part == 5) {
      c *= mix(vec3(1.0), vec3(0.95, 0.85, 0.62), uLook2.x * 0.8);
      c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(0.8, 0.82, 0.86), uGhost.x * 0.6);
    }
    if (part == 6 && vGar.x > 0.5) c = mix(vec3(0.055, 0.006, 0.005), vec3(0.24, 0.028, 0.02), smoothstep(0.3, 0.7, mhNoise(p * 60.0) * 0.6 + mhNoise(p * 210.0) * 0.4)); // the open neck
    mhRough = part == 5 ? 0.3 : 0.35;
  } else if (part == 8) {
    // ---------------- wet hair hanging over the face: clumped locks of the strand atlas
    float K = 26.0;
    float k = floor(uv.x * K), a = fract(uv.x * K), vv = uv.y;
    float amt = uVeil.x;
    if (amt < 0.01 || mhHash(vec2(k, 4.1)) > amt * 1.2 || vv > amt * 1.25) discard;
    if (uVeil.z > 0.0 && abs(p.x - uVeil.y) < uVeil.z && vv > 0.08) discard;
    vec2 g = vec2(0.125, 0.0), hv = vec2((floor(mhHash(vec2(k, 9.3)) * 4.0) + clamp(a, 0.03, 0.97)) * 0.125, 1.0 - vv * 0.9);
    vec4 t = textureGrad(uHairMap, hv, vec2(mhUvDx.x * K * 0.125, -mhUvDx.y), vec2(mhUvDy.x * K * 0.125, -mhUvDy.y));
    alpha = t.a * 1.15;
    c = mhStrand(t.g, 0.4 + t.r);
    mhDetN = vec2((t.r - 0.6) * 0.7, 0.0);
    mhRough = 0.2;
    mhHair = 0.3 + 0.7 * t.r;
  }
  if (part == 0) {
    // ---------------- ghost skin: pallor, veins, bloodless lips, dark sockets, decay, blood stains
    float pale = uGhost.x;
    if (pale > 0.0) {
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // waxy and bloodless, grey-yellow; the pores, creases and marks of the living skin stay
      float bl0 = mhNoise(p * 26.0) * 0.55 + mhNoise(p * 71.0 + 5.0) * 0.45;
      vec3 pc = l * vec3(1.05, 1.01, 0.78) * 1.08 * (0.93 + 0.14 * mhNoise(p * 240.0));
      pc *= mix(vec3(1.0), vec3(0.74, 0.69, 0.63), smoothstep(0.5, 0.74, bl0) * 0.7); // blood settled in blotches
      c = mix(c, pc, pale * 0.92 * (1.0 - hairK));
      // lips lose their blood: grey-brown, and the skin round them darkens
      c = mix(c, l * vec3(0.8, 0.66, 0.58) * 0.95, vMaskV.x * pale * 0.85);
      float mo = length((p - vec3(0.0, uLmMouth.yz)) * vec3(0.62, 1.25, 0.6));
      c *= 1.0 - 0.3 * pale * (1.0 - smoothstep(0.01, 0.026, mo)) * vMaskV.w * (1.0 - vMaskV.x);
    }
    float veins = uGhost2.x;
    if (veins > 0.0) {
      float n1 = mhNoise(p * 38.0) + 0.5 * mhNoise(p * 81.0);
      float ridge = 1.0 - abs(n1 / 1.5 * 2.0 - 1.0);
      float n2 = mhNoise(p * 140.0 + 3.7);
      float ridge2 = 1.0 - abs(n2 * 2.0 - 1.0);
      float v = pow(ridge, 26.0) * 0.9 + pow(ridge2, 34.0) * 0.5;
      // stronger at the temples, neck, chest and inner arms
      float where = 0.55 + 0.45 * smoothstep(0.03, 0.06, abs(p.x)) * vMaskV.w + 0.4 * (1.0 - vMaskV.w);
      c = mix(c, c * vec3(0.5, 0.52, 0.54), clamp(v * veins * where, 0.0, 0.8));
    }
    if (uGhost.y > 0.0) {
      float dl = length((p.xy - uLmEyeL.xy) * vec2(0.8, 1.15));
      float dr = length((p.xy - uLmEyeR.xy) * vec2(0.8, 1.15));
      float sock = 1.0 - smoothstep(0.009, 0.026, min(dl, dr));
      c = mix(c, c * vec3(0.36, 0.29, 0.25), sock * uGhost.y * step(uLmEyeL.z - 0.03, p.z));
    }
    float decay = uGhost2.z + uStain.y;
    if (decay > 0.0) {
      float n = mhNoise(p * 18.0) * 0.6 + mhNoise(p * 55.0) * 0.4;
      float m = smoothstep(0.45, 0.75, n) * decay;
      c = mix(c, c * vec3(0.6, 0.55, 0.5), clamp(m, 0.0, 0.85)); // grey-brown rot (never green)
      c = mix(c, vec3(0.08, 0.06, 0.05), smoothstep(0.78, 0.9, n) * decay * 0.7);
    }
    if (uStain.x > 0.0) {
      float n = mhNoise(p * 24.0 + 1.3) * 0.65 + mhNoise(p * 90.0) * 0.35;
      float low = 1.0 - smoothstep(uLmNose.y - 0.02, uLmNose.y + 0.03, p.y) * 0.6;
      float m = smoothstep(0.7 - uStain.x * 0.25, 0.78 - uStain.x * 0.2, n) * low;
      c = mix(c, vec3(0.16, 0.02, 0.015), clamp(m * uStain.x * 1.4, 0.0, 0.92));
    }
    // wet in runs and patches, dry skin between them: never one polished shell
    float wetK = smoothstep(0.42, 0.68, mhNoise(p * vec3(95.0, 26.0, 95.0)) * 0.6 + mhNoise(p * 34.0 + 7.0) * 0.4);
    mhRough = mix(mhRough + 0.1 * uGhost.x * (1.0 - vMaskV.x), 0.24, uGhost.z * 0.8 * wetK);
    c *= 1.0 - 0.18 * uGhost.z;
  }
  if (part == 7) {
    // the dead: cloth yellowed with age, earth drawn up from the hem and the cuffs, soaked cloth
    if (uGhost.x > 0.0) {
      float n = mhNoise(p * 9.0) * 0.5 + mhNoise(p * 31.0) * 0.3 + mhNoise(p * 90.0) * 0.2;
      float up = p.y + (n - 0.5) * 0.34, mud = (1.0 - smoothstep(0.12, 0.62, up)) * uGhost.x;
      c *= mix(vec3(1.0), vec3(0.9, 0.84, 0.72), uGhost.x * (0.35 + 0.65 * n));
      c = mix(c, c * vec3(0.34, 0.27, 0.2), mud * (0.45 + 0.75 * n));
    }
    c *= 1.0 - 0.45 * uGhost.z;
    mhRough = mix(mhRough, 0.58, uGhost.z * 0.8);
  }
  // animated gore (skin and clothes)
  if (uGore.x + uGore.y + uGore.z > 0.0 && (part <= 1 || part == 7)) {
    float bl = glbGoreAmt(vBind);
    if (bl > 0.0) {
      float rim = smoothstep(0.15, 0.6, bl) * (1.0 - smoothstep(0.6, 0.95, bl));
      vec3 fresh = uGore.w > 0.5 ? vec3(0.07, 0.008, 0.008) : vec3(0.2, 0.012, 0.01);
      vec3 dried = vec3(0.1, 0.035, 0.02);
      c = mix(c, mix(fresh, dried, rim * 0.7), smoothstep(0.05, 0.5, bl));
      glbBloodWet = smoothstep(0.5, 0.95, bl);
    }
  }
  // cut-out cards (hair, brows, lashes, veil, bun): a STABLE threshold (no screen-space dither: it
  // crawled in motion). With MSAA the edge is sharpened to ~1 px and resolved by alpha-to-coverage
  // (clean, antialiased strands); without MSAA it is a plain 0.5 cut.
  float mhAw = fwidth(alpha);
  if (part >= 2 && part != 5 && part != 6) {
#ifdef MH_A2C
    float cov = clamp((alpha - 0.5) / max(mhAw, 1e-4) + 0.5, 0.0, 1.0);
    // hairs thinner than a pixel: partly transparent, not a solid blade with a sharp edge
    if (part == 2) cov = mix(cov, clamp(alpha * 1.15, 0.0, 1.0), smoothstep(0.35, 1.0, mhSoft));
    if (cov < 0.02) discard;
    diffuseColor.a *= cov;
#else
    if (alpha < 0.5) discard;
#endif
  }
  diffuseColor.rgb *= c;
}
`;

const FRAG_ROUGH = /* glsl */ `
  roughnessFactor = mhRough;
  roughnessFactor = mix(roughnessFactor, 0.14, glbBloodWet);
  dlbGloss = glbBloodWet;
`;

// bump from a bind-space height (Mikkelsen's surface gradient, no tangents needed)
const FRAG_NORMAL = /* glsl */ `
  {
    // hair cards are shaded alike from both sides (their backs used to go black against the light)
#ifdef DOUBLE_SIDED
    if (vPart > 1.5 && (vPart < 4.5 || vPart > 7.5)) normal *= faceDirection;
#endif
    // (no branch: derivatives need uniform control flow)
    vec3 sp = -vViewPosition;
    vec3 dpx = dFdx(sp), dpy = dFdy(sp);
    float dhx = dFdx(mhBumpH), dhy = dFdy(mhBumpH);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    // at a silhouette the pixel's derivatives span the edge: an unlimited slope there lit up as dotted outlines
    float gl = length(grad), gm = abs(det) * 0.8;
    if (gl > gm) grad *= gm / max(gl, 1e-24);
    vec3 nb = abs(det) * normal - grad;
    if (dot(nb, nb) > 1e-24) normal = normalize(nb);
    // tangent-space detail (hand scan + skin micro-relief) on uv-derivative tangents
    vec2 su = vPart < 0.5 && vUvh.x > -0.5 ? vUvh * vec2(${HEAD_W}.0, ${HEAD_H}.0) : vMhUv;
    vec2 st0 = dFdx(su), st1 = dFdy(su);
    vec3 q1p = cross(dpy, normal), q0p = cross(normal, dpx);
    vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
    float dm = max(dot(T, T), dot(B, B));
    float sc = dm == 0.0 ? 0.0 : inversesqrt(dm);
    normal = normalize(normal + (T * mhDetN.x + B * mhDetN.y) * sc);
    // cloth relief: carried from bind space to the posed surface by the two screen derivatives
    vec3 bpx = dFdx(vBind), bpy = dFdy(vBind);
    float gA = dot(bpx, bpx), gB = dot(bpx, bpy), gC = dot(bpy, bpy), gU = dot(mhGarD, bpx), gV = dot(mhGarD, bpy), gQ = gA * gC - gB * gB;
    if (gQ > gA * gC * 0.004) {
      vec3 gd = (dpx * (gC * gU - gB * gV) + dpy * (gA * gV - gB * gU)) / gQ;
#ifdef DOUBLE_SIDED
      gd *= faceDirection;
#endif
      normal = normalize(normal + gd * min(1.0, 1.1 / max(length(gd), 1e-6)));
    }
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

const VERT_SKIN_NORMAL = '#include <skinnormal_vertex>\n#ifdef USE_SKINNING\n  objectNormal = glbTwistN(objectNormal, (skinMatrix * vec4(position, 1.0)).xyz);\n#endif';

/** Body material: skin + clothes + hair + brows + lashes + teeth + tongue + veil, one draw call. */
export function mhBodyMaterial(U, opts = {}) {
  // double sided; hair / brow / lash cards are cut out in the shader at a stable threshold (no
  // material alphaTest, so opacity fades of the whole character keep working). With MSAA (every preset
  // but low) the cut edge goes through alpha-to-coverage: antialiased strands that hold still in motion.
  const m = skinMaterial({ map: opts.map, roughness: 0.6, wet: opts.wet ?? 0.1, sss: 0.85, brush: 0.08, name: 'mh-character', side: THREE.DoubleSide });
  m.side = THREE.DoubleSide;
  m.userData.charUniforms = U;
  const a2c = (settings.get('graphicsPreset') || 'medium') !== 'low';
  m.alphaToCoverage = a2c;
  if (a2c) m.defines = { ...(m.defines || {}), MH_A2C: '' };
  return patch(m, 'mhBody29' + (a2c ? 'a' : ''), (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <skinnormal_vertex>', VERT_SKIN_NORMAL)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vBind = position; vPart = apart; vMhUv = uv; vUvh = aux.xy - 1.0; vWeave = aux.xy; vBindN = normal; vGar = vec2(mod(amask, 4.0), floor(amask / 4.0)); vHand = step(127.5, amask); vHandNail = mod(floor(amask / 8.0), 2.0) * vHand;
  {
    float mk = amask;
    vMaskV = vec4(mod(mk, 2.0), mod(floor(mk / 2.0), 2.0), mod(floor(mk / 4.0), 2.0), mod(floor(mk / 16.0), 2.0));
  }
  transformed += mhMorph();
  if (uCrush > 0.0 && apart < 0.5) transformed += glbCrushD(position);`,
      )
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
  transformed = glbTwist(transformed);
  if (apart > 6.5 && apart < 7.5 && aux.z > 0.0) {
    // loose hems follow the cloth solver's eight hem points (cloth.js), more the closer to the hem
    float sa = aux.w * 8.0, sf = fract(sa);
    int s0 = int(sa) % 8, s1 = (s0 + 1) % 8, so = vGar.x > 1.5 && vGar.x < 2.5 ? 8 : 0;
    transformed += mix(uSway[s0 + so].xyz, uSway[s1 + so].xyz, sf * sf * (3.0 - 2.0 * sf)) * aux.z * sqrt(aux.z);
  }`)
      // brows / lashes sit a hair's breadth above the skin: a tiny depth bias keeps them from
      // z-fighting it (≈0.1 mm at 1 m, ≈1 cm at 10 m)
      .replace('#include <project_vertex>', '#include <project_vertex>\n  if (apart > 2.5 && apart < 4.5) gl_Position.z -= 6e-6 * gl_Position.w;');
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG)
      // what the player must not see of himself ends on a clean seam per pixel, not on torn mesh triangles
      .replace('#include <map_fragment>', `#ifdef MH_FP
  bool mhCloth = vPart > 6.5 && vPart < 7.5, mhIn = !gl_FrontFacing && vHand < 0.5;
  if (mhIn && !mhCloth) discard;
  if (abs(vBind.x) < uFpCut.x && (mhCloth ? abs(vGar.y - uFpCut.y) > 0.5 && (uFpCut.w < 0.5 || length(vViewPosition) < uFpCut.w - 1.0) : vBind.y > uFpCut.z)) discard;
#endif
${FRAG_MAP}
#ifdef MH_FP
  if (mhIn) diffuseColor.rgb *= 0.3;
#endif
`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#ifdef MH_FP\n  // his own hands right under the cabin lamp: the eye adapts to them, they never burn out\n  float fpL = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)), fpE = fpL / max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004), fpK = fpE > 0.18 ? (0.18 + 0.14 * (1.0 - exp(-(fpE - 0.18) / 0.14))) / fpE : 1.0;\n  reflectedLight.directDiffuse = mix(vec3(fpL), reflectedLight.directDiffuse, mix(0.82, 1.0, fpK)) * fpK;\n  reflectedLight.directSpecular *= fpK;\n#endif\n  reflectedLight.directSpecular *= mhHair;\n  reflectedLight.indirectSpecular *= mhHair;');
    // subsurface-like wrap lighting only on skin texels
    f = f.replace('* dlbPaint3.x );', '* dlbPaint3.x * glbSkin );');
    sh.fragmentShader = f;
  });
}

// --------------------------------------------------------------------------------------- eyes
const EYE_FRAG_PARS = /* glsl */ `
uniform vec4 uGhost, uGhost2;
uniform vec3 uLmEyeC[2];
uniform vec4 uEye;
varying vec3 vBind;
varying vec2 vEyeUv;
`;
// MakeHuman eye texture: two eyeballs, irises centred at (0.703, 0.711) and (0.293, 0.289), iris
// radius ~0.117, pupil ~0.04 (uv, v up). Pupils dilate / shrink by remapping the radius.
const EYE_MAP = /* glsl */ `
{
  vec2 uv = vEyeUv;
  vec2 cc = uv.x > 0.5 ? vec2(0.703, 0.711) : vec2(0.293, 0.289);
  vec2 d = uv - cc;
  float r = length(d);
  float R = 0.117, p0 = 0.04, pn = 0.027;
  float k = clamp(uGhost2.y, -0.85, 1.0);
  float p1 = pn * (1.0 + (k > 0.0 ? k * 1.55 : k * 0.85));
  if (r < R && r > 1e-5) {
    float rs = r < p1 ? r * p0 / p1 : p0 + (r - p1) * (R - p0) / (R - p1);
    uv = cc + d / r * rs;
  }
  vec4 tex = texture2D(map, uv);
  vec3 c = tex.rgb;
  // the map's iris is dark red: carry its fibres onto a dark brown; the white of the eye is never pure
  // white: a warm grey, a little pink toward the corners
  float iris = 1.0 - smoothstep(R * 0.94, R * 1.05, r);
  float fib = dot(tex.rgb, vec3(0.6, 0.3, 0.1));
  float ring = smoothstep(R * 0.72, R * 0.98, r), inner = 1.0 - smoothstep(p1, R * 0.62, r);
  vec3 ir = vec3(0.23, 0.105, 0.045) * (0.45 + fib * 5.0) * (1.0 + 0.5 * inner) * (1.0 - 0.72 * ring) * smoothstep(p1 * 0.92, p1 * 1.06, r) + vec3(0.004, 0.003, 0.003);
  c = mix(c * vec3(0.9, 0.84, 0.78), ir, iris);
  int style = int(uGhost2.w + 0.5);
  if (style == 1) c = mix(c, vec3(0.006), 0.96);                                   // black
  else if (style == 3) c = mix(c, vec3(0.78, 0.8, 0.8), 0.72 * smoothstep(0.0, R * 1.1, R * 1.4 - r * 0.4)); // milky
  // lids and lashes shade the top of the eyeball; corners darker
  vec3 e = vBind.x > 0.0 ? uLmEyeC[0] : uLmEyeC[1];
  vec3 n = normalize(vBind - e);
  float open = vBind.x > 0.0 ? uEye.x : uEye.y;
  float corner = smoothstep(0.45, 0.85, abs(n.x));
  c *= mix(vec3(1.0), vec3(0.62, 0.46, 0.42), corner * (1.0 - iris));
  c *= 1.0 - 0.55 * smoothstep(0.05, 0.42, n.y) * open;   // the upper lid's shadow
  c *= 1.0 - 0.25 * smoothstep(-0.2, -0.5, n.y) * open;
  diffuseColor.rgb = c;
}
`;
// wet catchlight: a LIT highlight (scaled by the light actually reaching the eye), never emissive,
// so human eyes don't glow in the dark (only the 'glow' ghost style is emissive)
const EYE_CATCHLIGHT = /* glsl */ `
{
  vec3 n = normalize(normal);
  float cl = pow(max(dot(n, normalize(vec3(-0.35, 0.45, 1.0))), 0.0), 900.0);
  vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  float irr = dot(lit, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.05);
  reflectedLight.directSpecular += vec3(1.0, 0.97, 0.92) * cl * 0.9 * clamp(irr, 0.0, 1.5) * (1.0 - uGhost.w);
  // a tiny ambient floor on the white of the eye: in deep shade it still reads as an eye, never a hole
  float scl = smoothstep(0.2, 0.5, dot(diffuseColor.rgb, vec3(0.333))) * (1.0 - uGhost.w);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.06 * scl;
}
`;

export function mhEyeMaterial(U, map, opts = {}) {
  const glow = !!opts.glow;
  // glossy, but no fog / lamp rim and a modest environment reflection: human eyes must never glow
  const m = paintedMaterial({ map, roughness: 0.07, brush: 0.0, wet: 0, puddles: 0, envReflect: 0.7, atmoRim: 0, emissive: glow ? 0xff4a2a : 0x000000, emissiveIntensity: glow ? 1.4 : 1, emissiveMap: glow ? map : null, name: 'mh-eye' });
  return patch(m, 'mhEye6', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uTwistO, uTwistD;\nvarying vec3 vBind;\nvarying vec2 vEyeUv;\n' + VERT.slice(VERT.indexOf('vec3 glbTwist(')))
      .replace('#include <skinnormal_vertex>', VERT_SKIN_NORMAL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBind = position; vEyeUv = uv;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  transformed = glbTwist(transformed);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + EYE_FRAG_PARS)
      .replace('#include <map_fragment>', EYE_MAP)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + EYE_CATCHLIGHT);
  });
}

// --------------------------------------------------------------------------------------- face driver
const _hash = (x) => { const s = Math.sin(x * 12.9898) * 43758.5453; return s - Math.floor(s); };

/** Map the humanoid's expression state onto the morph channels (called every frame after _face).
 *  f: { blinkL, blinkR, lidDown, squint, wide, jaw, smile, frown, stretch, browRaise, browFurrow, browSad, creepy,
 *       fear, anger, talk, syl, uncanny } */
export function driveMHFace(U, f) {
  const W = U.uMorphW.value;
  const c = (v) => (v < 0 ? 0 : v > 1.4 ? 1.4 : v);
  // expression amplitude (brows / mouth / cheeks): the ARKit deltas are sized for an adult face, so
  // children's smaller faces and elders' slack skin get gentler shapes (blinks always close fully)
  const k = f.amp ?? 1;
  W[0] = c(f.blinkL);
  W[1] = c(f.blinkR);
  const wide = c(f.wide) * (1 - Math.max(f.blinkL, f.blinkR));
  W[2] = wide;
  W[3] = wide;
  W[4] = c(f.squint + f.smile * 0.25 + f.creepy * 0.1);
  W[5] = c(f.squint + f.smile * 0.25 + f.creepy * 0.25);
  W[6] = c(f.lidDown);
  W[7] = c(f.lidUp || 0);
  W[8] = c((f.browRaise * 0.7 + f.browSad * 0.9 + f.fear * 0.4) * k);
  W[9] = c((f.browFurrow) * k);
  W[10] = c((f.browRaise * 0.8 + f.creepy * 0.2) * k);
  W[11] = c((f.jaw * 0.72 + f.stretch * 0.55) * k);
  W[12] = c((f.smile + f.creepy * 0.95) * k);
  W[13] = c((f.smile + f.creepy * 0.6) * k);
  W[14] = c((f.frown) * k);
  W[15] = c((f.stretch * 0.9 + f.creepy * 0.45 + f.fear * 0.25) * k);
  // talking: vary the mouth shape per syllable (rounded / spread / open)
  const h = f.talk ? _hash(f.syl) : 0;
  W[16] = f.talk ? (h < 0.3 ? f.jaw * 0.7 * k : 0) : 0;
  W[17] = c((f.anger * 0.45) * k);
  W[18] = f.talk ? (h > 0.6 ? f.jaw * 0.5 * k : f.jaw * 0.15 * k) : 0;
  W[19] = c(f.uncanny);
}
