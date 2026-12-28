// Optional professional vehicle models (public/assets/vehicle/taxi.glb, moto.glb).
// `await loadVehicleAssets()` before constructing a Taxi / Motorcycle: when a GLB is present
// the vehicle builds from it (node-name contract in TaxiGLB.js / Motorcycle.js), otherwise
// the procedural model is used. Missing files (404 or the dev server's HTML fallback) and
// broken files fall back silently.
import * as THREE from 'three';
import { unpack } from '../core/packed.js';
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
  const buf = await unpack(await res.arrayBuffer());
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
// surface detail: CC0 material scans (vinyl hide, dash grain, headliner knit, carpet) laid over the
// baked atlases in object space, so cracks and grain stay sharp at arm's length. One JPEG each:
// RG = normal, B = albedo contrast (128 = neutral). On top, cabin_wear.jpg: scans of scratches (R),
// settled dust (G: thick on what faces up) and greasy finger marks (B), on every opaque part.
// Paint: paint_wear.jpg (R how readily the paint flakes off here, G rain streaks, B mud spatter) and
// paint_rust.jpg, held back or let through by the baked atlas: ORM blue = how chipped, roughness = how dirty.
// ---------------------------------------------------------------------------
const DETAIL = {
  // grain: [scan, tiles per metre, normal strength, albedo contrast, roughness swing]
  // wear: [tiles per metre, scratches, dust, grease], floor: lowest roughness (nothing on this car shines)
  vinyl_seat: { grain: ['cabin_leather.jpg', 2.9, 0.95, 1.0, 0.12], wear: [1.9, 0.3, 0.22, 0.5], floor: 0.62 },
  plastic_dash: { grain: ['cabin_plastic.jpg', 6.0, 0.7, 0.7, 0.1], wear: [1.7, 0.45, 0.2, 0.55], floor: 0.64 },
  cloth_headliner: { grain: ['cabin_cloth.jpg', 5.0, 0.7, 0.65, 0.05], wear: [1.3, 0, 0.15, 0.5], floor: 0.8 },
  carpet_floor: { grain: ['cabin_carpet.jpg', 3.6, 1.1, 1.0, 0.05], wear: [1.6, 0, 0.5, 0.3], floor: 0.85 },
  trim: { grain: ['cabin_plastic.jpg', 7.0, 0.45, 0.55, 0.08], wear: [2.1, 0.5, 0.45, 0.45], floor: 0.45 },
  paint: { wear: [0.95, 0.6, 0.34, 0.35], chips: true, floor: 0.55 },
};
const _detailTex = new Map();
let _detailBase = 'assets/vehicle/';
function detailTexture(file, srgb = false) {
  if (_detailTex.has(file)) return _detailTex.get(file);
  const t = new THREE.TextureLoader().load(_detailBase + file, undefined, undefined, () => console.warn('[vehicle] missing', file));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAnisotropy();
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  _detailTex.set(file, t);
  return t;
}
function detailPatch({ grain, wear, chips, floor }) {
  const uniforms = { wearTex: { value: detailTexture('cabin_wear.jpg') }, wearK: { value: new THREE.Vector4(...wear) }, cabFloor: { value: floor } };
  if (grain) {
    uniforms.cabTex = { value: detailTexture(grain[0]) };
    uniforms.cabK = { value: new THREE.Vector4(...grain.slice(1)) };
  }
  if (chips) {
    uniforms.chipTex = { value: detailTexture('paint_wear.jpg') };
    uniforms.rustTex = { value: detailTexture('paint_rust.jpg', true) };
  }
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
      uniform sampler2D wearTex;
      uniform vec4 wearK;
      uniform float cabFloor;
      ${grain ? 'uniform sampler2D cabTex;\nuniform vec4 cabK;' : ''}
      ${chips ? 'uniform sampler2D chipTex;\nuniform sampler2D rustTex;\nfloat cabBare = 0.0;' : ''}
      varying vec3 vCabP;
      varying vec3 vCabN;
      varying mat3 vCabM;
      vec3 cabNrm = vec3( 0.0 );
      float cabLum = 0.0;
      float cabDust = 0.0;
      void cabinDetail( inout vec3 col ) {
        vec3 n = normalize( vCabN ), a = abs( n );
        ${grain ? `
        vec3 w = pow( a, vec3( 6.0 ) );
        w /= w.x + w.y + w.z;
        vec3 p = vCabP * cabK.x;
        vec3 tx = texture2D( cabTex, p.zy ).xyz - 0.502;
        vec3 ty = texture2D( cabTex, p.xz + 0.37 ).xyz - 0.502;
        vec3 tz = texture2D( cabTex, p.xy + 0.71 ).xyz - 0.502;
        cabNrm = vCabM * ( vec3( 0.0, tx.y, tx.x ) * w.x + vec3( ty.x, 0.0, ty.y ) * w.y + vec3( tz.x, tz.y, 0.0 ) * w.z );
        cabLum = tx.z * w.x + ty.z * w.y + tz.z * w.z;
        col *= clamp( 1.0 + cabLum * 2.0 * cabK.z, 0.25, 1.8 );` : ''}
        // wear: one tap on the plane the surface faces (its own gradients, so no seam where the plane changes)
        vec3 q = vCabP * wearK.x, dx = dFdx( q ), dy = dFdy( q );
        bool top = a.y > a.x && a.y > a.z, side = a.x > a.z;
        vec2 uv = top ? q.xz : side ? q.zy : q.xy + 0.5, ux = top ? dx.xz : side ? dx.zy : dx.xy, uy = top ? dy.xz : side ? dy.zy : dy.xy;
        vec3 s = textureGrad( wearTex, uv, ux, uy ).rgb;
        col *= 1.0 - wearK.w * 0.75 * s.b;
        col += ( col * 1.1 + 0.012 ) * s.r * wearK.y;
        cabDust = wearK.z * s.g * ( 0.12 + 0.88 * smoothstep( 0.1, 0.9, n.y ) );
        col = mix( col, vec3( 0.140, 0.122, 0.098 ), cabDust );
        ${chips ? `
        vec4 orm = texture2D( roughnessMap, vRoughnessMapUv );
        float worn = orm.b, dirt = clamp( ( orm.g - 0.56 ) / 0.4, 0.0, 1.0 );
        vec3 k = textureGrad( chipTex, uv, ux, uy ).rgb;
        vec3 rust = textureGrad( rustTex, uv * 1.7, ux * 1.7, uy * 1.7 ).rgb;
        // paint lost to grey primer, and to rust where it is deepest; the lifted edge catches dirt
        float lim = 1.02 - worn * 0.92, aa = max( fwidth( k.r ), 0.012 );
        float primer = smoothstep( lim - aa, lim + aa, k.r + 0.055 ), bare = smoothstep( lim - aa, lim + aa, k.r - 0.015 );
        float rim = smoothstep( lim - 0.13, lim, k.r + 0.055 ) * ( 1.0 - primer );
        // grime runs down from gaps and trims, brown where there is rust above
        float run = top ? 0.0 : smoothstep( 0.18, 0.75, k.g ) * clamp( dirt * 0.9 + worn * 0.35 + 0.06, 0.0, 0.85 );
        col = mix( col, mix( vec3( 0.055, 0.045, 0.034 ), rust * 0.75, clamp( worn * 1.4 - 0.2, 0.0, 0.8 ) ), run * 0.75 );
        col *= 1.0 - rim * 0.45;
        col = mix( col, vec3( 0.235, 0.215, 0.185 ) * ( 0.75 + 0.5 * s.g ), primer );
        col = mix( col, rust * ( 0.55 + 0.9 * s.g ), bare );
        // mud and road dust: thrown up in spots, thick low down
        float mud = 1.0 - smoothstep( 0.30, 0.62, 1.0 - dirt * 0.85 - k.b * dirt * 0.9 + 0.35 * s.g );
        col = mix( col, vec3( 0.135, 0.100, 0.066 ) * ( 0.7 + 0.6 * s.g ), mud * 0.85 );
        cabBare = max( max( primer, mud ), run * 0.5 );` : ''}
      }`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + FN)
      .replace('#include <map_fragment>', '#include <map_fragment>\n  cabinDetail( diffuseColor.rgb );')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n  roughnessFactor = clamp( roughnessFactor${grain ? ' - cabLum * cabK.w' : ''} + cabDust * 0.2${chips ? ' + cabBare * 0.3' : ''}, cabFloor, 1.0 );`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n  metalnessFactor *= ${chips ? '0.0' : '1.0 - cabDust'};`);
    if (grain) shader.fragmentShader = shader.fragmentShader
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
  const params = {
    ...tune(m.name),
    ...(det ? { _patch: detailPatch(det), _key: det.grain ? 'cabinDetail' : 'wearDetail' } : {}),
    ...(det?.grain && m.name !== 'trim' ? { wet: 0 } : {}), // (the cabin stays dry in the rain)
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
  };
  const p = paintedMaterial(params);
  p.userData.again = (over) => paintedMaterial({ ...params, ...over }); // the same surface, other wear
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
