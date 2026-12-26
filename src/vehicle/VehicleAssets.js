// Optional professional vehicle models (public/assets/vehicle/taxi.glb, moto.glb).
// `await loadVehicleAssets()` before constructing a Taxi / Motorcycle: when a GLB is present
// the vehicle builds from it (node-name contract in TaxiGLB.js / Motorcycle.js), otherwise
// the procedural model is used. Missing files (404 or the dev server's HTML fallback) and
// broken files fall back silently.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { paintedMaterial, streamGLTF, dropParser } from '../render/index.js';
import { maxAnisotropy } from './VehicleTextures.js';

const ASSETS = { taxi: null, moto: null, loaded: false, errors: [] };
let _loading = null;

async function fetchGLB(url) {
  let res;
  try {
    res = await fetch(url, { cache: 'force-cache' });
  } catch (e) {
    return null;
  }
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  // binary glTF magic 'glTF'
  if (buf.byteLength < 20 || new DataView(buf).getUint32(0, true) !== 0x46546c67) return null;
  const loader = streamGLTF(new GLTFLoader(), { full: true }); // decoded near the camera (render/textureStream.js)
  const base = url.slice(0, url.lastIndexOf('/') + 1);
  return new Promise((resolve) => {
    loader.parse(buf, base, (gltf) => resolve(dropParser(gltf)), (err) => {
      ASSETS.errors.push(String(err?.message || err));
      console.warn('[vehicle] could not parse', url, err);
      resolve(null);
    });
  });
}

/**
 * Load the optional vehicle GLBs (idempotent). opts.base = folder URL (default
 * 'assets/vehicle/', relative to the page). Resolves to { taxi: gltf|null, moto: gltf|null }.
 */
export function loadVehicleAssets(opts = {}) {
  if (_loading) return _loading;
  const base = opts.base ?? 'assets/vehicle/';
  const abs = (f) => {
    try {
      return new URL(base + f, document.baseURI).href;
    } catch (e) {
      return base + f;
    }
  };
  _detailBase = abs('');
  _loading = Promise.all([fetchGLB(abs('taxi.glb')), fetchGLB(abs('moto.glb')), fetchGLB(abs('taxi_lod.glb'))]).then(([taxi, moto, far]) => {
    ASSETS.taxi = taxi;
    ASSETS.taxiFar = far;
    ASSETS.moto = moto;
    ASSETS.loaded = true;
    return ASSETS;
  });
  return _loading;
}

/** Currently loaded assets ({taxi, moto} gltf objects or null). */
export function getVehicleAssets() {
  return ASSETS;
}

/** Inject assets directly (tests / tools): {taxi?: gltf|{scene}, moto?: gltf|{scene}}. */
export function setVehicleAssets(a = {}) {
  if ('taxi' in a) ASSETS.taxi = a.taxi;
  if ('moto' in a) ASSETS.moto = a.moto;
  ASSETS.loaded = true;
  _loading = Promise.resolve(ASSETS);
}

// ---------------------------------------------------------------------------
// material conversion: GLB PBR materials -> paintedMaterial (fog, wetness, painterly
// grading stay consistent with the rest of the game). Cached per source material.
// ---------------------------------------------------------------------------
const _matCache = new Map();

function tune(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('paint')) return { brush: 0.35, wet: 0.7, dirt: 0.15 };
  if (n.includes('chrome') || n.includes('metal')) return { brush: 0.2, wet: 0.5 };
  if (n.includes('rubber') || n.includes('tyre') || n.includes('tire')) return { brush: 0.2, wet: 0.6 };
  if (n.includes('fabric') || n.includes('cloth') || n.includes('seat') || n.includes('carpet') || n.includes('headliner')) return { brush: 0.5 };
  return { brush: 0.3 };
}

// ---------------------------------------------------------------------------
// cabin surface detail: CC0 material scans (vinyl hide, dash grain, headliner knit, carpet) laid
// over the baked atlases in object space, so leather cracks and grain stay sharp at arm's length.
// One JPEG each: RG = normal, B = albedo contrast (128 = neutral).
// ---------------------------------------------------------------------------
const DETAIL = {
  // tiles per metre, normal strength, albedo contrast, roughness swing
  vinyl_seat: ['cabin_leather.jpg', 2.9, 0.95, 0.85, 0.3],
  plastic_dash: ['cabin_plastic.jpg', 6.0, 0.6, 0.35, 0.22],
  cloth_headliner: ['cabin_cloth.jpg', 5.0, 0.6, 0.3, 0.05],
  carpet_floor: ['cabin_carpet.jpg', 3.6, 1.1, 0.8, 0.05],
};
const _detailTex = new Map();
let _detailBase = 'assets/vehicle/';
function detailTexture(file) {
  if (_detailTex.has(file)) return _detailTex.get(file);
  const t = new THREE.TextureLoader().load(_detailBase + file, undefined, undefined, () => console.warn('[vehicle] missing', file));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAnisotropy();
  _detailTex.set(file, t);
  return t;
}
function detailPatch([file, scale, bump, contrast, rough]) {
  const uniforms = { cabTex: { value: detailTexture(file) }, cabK: { value: new THREE.Vector4(scale, bump, contrast, rough) } };
  return (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCabP;\nvarying vec3 vCabN;\nvarying mat3 vCabM;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // metres in the part's own frame (meshes are quantised: the node carries the scale)
        vCabP = position * vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );
        vCabN = normal;
        vCabM = mat3( normalize( modelViewMatrix[ 0 ].xyz ), normalize( modelViewMatrix[ 1 ].xyz ), normalize( modelViewMatrix[ 2 ].xyz ) );`);
    const FN = `
      uniform sampler2D cabTex;
      uniform vec4 cabK;
      varying vec3 vCabP;
      varying vec3 vCabN;
      varying mat3 vCabM;
      vec3 cabNrm = vec3( 0.0 );
      float cabLum = 0.0;
      void cabinDetail() {
        vec3 w = pow( abs( normalize( vCabN ) ), vec3( 6.0 ) );
        w /= w.x + w.y + w.z;
        vec3 p = vCabP * cabK.x;
        vec3 a = texture2D( cabTex, p.zy ).xyz - 0.502;
        vec3 b = texture2D( cabTex, p.xz + 0.37 ).xyz - 0.502;
        vec3 c = texture2D( cabTex, p.xy + 0.71 ).xyz - 0.502;
        cabNrm = vCabM * ( vec3( 0.0, a.y, a.x ) * w.x + vec3( b.x, 0.0, b.y ) * w.y + vec3( c.x, c.y, 0.0 ) * w.z );
        cabLum = a.z * w.x + b.z * w.y + c.z * w.z;
      }`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FN)
      .replace('#include <map_fragment>', '#include <map_fragment>\n  cabinDetail();\n  diffuseColor.rgb *= clamp( 1.0 + cabLum * 2.0 * cabK.z, 0.25, 1.8 );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp( roughnessFactor - cabLum * cabK.w, 0.08, 1.0 );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize( normal + cabNrm * cabK.y * faceDirection );');
  };
}

/** paintedMaterial equivalent of a glTF material (shared between instances). */
export function convertMaterial(m) {
  if (!m || m.userData?.dlbConverted) return m;
  if (_matCache.has(m.uuid)) return _matCache.get(m.uuid);
  if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial)) {
    _matCache.set(m.uuid, m);
    return m;
  }
  const an = maxAnisotropy();
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
    const t = m[k];
    if (t && t.isTexture && t.anisotropy < an) {
      t.anisotropy = an;
      t.needsUpdate = true;
    }
  }
  const det = DETAIL[m.name];
  const p = paintedMaterial({
    ...tune(m.name),
    ...(det ? { _patch: detailPatch(det), _key: 'cabinDetail', wet: 0 } : {}), // (the cabin stays dry in the rain)
    color: m.color ? m.color.clone() : 0xffffff,
    map: m.map || null,
    normalMap: m.normalMap || null,
    normalScale: m.normalScale ? m.normalScale.clone() : undefined,
    roughness: m.roughness ?? 0.8,
    metalness: m.metalness ?? 0,
    roughnessMap: m.roughnessMap || null,
    emissive: m.emissive ? m.emissive.clone() : 0x000000,
    emissiveMap: m.emissiveMap || null,
    emissiveIntensity: m.emissiveIntensity ?? 1,
    aoMap: m.aoMap || null,
    transparent: !!m.transparent,
    opacity: m.opacity ?? 1,
    alphaTest: m.alphaTest || 0,
    alphaMap: m.alphaMap || null,
    side: m.side ?? THREE.FrontSide,
    vertexColors: !!m.vertexColors,
    name: 'glb_' + (m.name || 'mat'),
  });
  if (m.metalnessMap) p.metalnessMap = m.metalnessMap;
  if (m.depthWrite === false) p.depthWrite = false;
  p.userData.dlbConverted = true;
  p.userData.sourceName = m.name || '';
  _matCache.set(m.uuid, p);
  return p;
}

/** Deep-clone a glTF scene for one vehicle instance (geometry/material shared) and convert its materials. */
export function instantiate(scene) {
  const root = scene.clone(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(convertMaterial) : convertMaterial(o.material);
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return root;
}
