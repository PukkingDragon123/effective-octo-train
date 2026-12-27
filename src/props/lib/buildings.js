// Modelled buildings and shrines (tools/blender/buildings/): real construction built board by
// board in Blender with ambient occlusion and dirt baked into vertex colours, shipped as
//   public/assets/props/buildings/buildings.glb   geometry, one node "<building>|<group>" each
//   public/assets/props/buildings/materials.glb   shared photo sets (Poly Haven / ambientCG, CC0)
//   public/assets/props/buildings/clutter.glb     scanned / modelled furniture and tools (credits: docs/credits/props.md)
//   public/assets/props/shrines/shrines.glb       spirit houses and offerings (lib/goods.js)
//   public/assets/props/congee/goods.glb          crockery and food of the congee shop, one shared atlas
// Loaded once by loadPropAssets(). addBuilding(kit, name) merges a group into a prop's Kit, so
// everything with the same photo set ends in one draw call per prop.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { paintedMaterial, streamGLTF, dropParser } from '../../render/index.js';
import { mat } from './materials.js';
import { takeShrines } from './goods.js';

const DIR = 'assets/props/buildings/';
const SETS = {}; // name -> { map, normalMap, ormMap } from materials.glb
const cache = new Map();
const parts = new Map(); // 'garage|main' -> [{ geo, key, double }]

// surface tuning per photo set (roughness multiplies the photo's own roughness map)
const LOOK = {
  wall: { rough: 1, normal: 1.0, dirt: 0.3 },
  lime: { rough: 0.86, normal: 1.0, dirt: 0.3 },
  moss: { rough: 1, normal: 1.1, dirt: 0.3 },
  brickpl: { rough: 1, normal: 1.2, dirt: 0.3 },
  floor: { rough: 1, normal: 1.1, dirt: 0.2, wet: 0.6 },
  conc: { rough: 1, normal: 1.0, dirt: 0.3 },
  wood: { rough: 1, normal: 1.1, dirt: 0.2 },
  paintwood: { rough: 1, normal: 1.0, dirt: 0.2 },
  clay: { rough: 1, normal: 1.0, dirt: 0.2 },
  steel: { rough: 1, normal: 0.8, dirt: 0.2, metal: 0.6 },
  gilt: { rough: 1, normal: 0.7, dirt: 0.1, metal: 1 },
  zinc: { rough: 1, normal: 0.8, dirt: 0.2, metal: 0.8 },
};

function glassDirty() {
  const m = paintedMaterial({
    color: 0xffffff, vertexColors: true, map: SETS.moss?.map || null, roughness: 0.32, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false,
    brush: 0.2, wet: 0.2, name: 'props_glass_dirty',
  });
  m.forceSinglePass = true;
  m.userData.uvMode = 'keep';
  m.userData.shadows = false;
  return m;
}

/** Shared material of a building photo set ('wall', 'wood', ...), 'g:<key>' = the shared prop material. */
export function bmat(name, double = false) {
  const key = name + (double ? '|2' : '');
  let m = cache.get(key);
  if (m) return m;
  if (name === 'g:glass_dirty') m = glassDirty();
  else if (name.startsWith('g:')) {
    const base = mat(name.slice(2));
    if (!double || base.side === THREE.DoubleSide) return base;
    m = paintedMaterial({ ...base.userData.painted, side: THREE.DoubleSide, translucency: name === 'g:plastic' ? 0.5 : 0, name: base.name + '_2' });
    m.color.copy(base.color);
    m.userData.uvScale = base.userData.uvScale;
  }
  else if (name === 'mosaic') m = paintedMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.16, metalness: 0.55, brush: 0.05, wet: 0.2, dirt: 0.1, name: 'props_b_mosaic' });
  else if (name === 'stain') {
    m = paintedMaterial({
      color: 0xffffff, vertexColors: true, map: SETS.stain?.map || null, roughness: 0.9, transparent: true, opacity: 0.85, depthWrite: false, brush: 0.1, wet: 0.2, name: 'props_b_stain',
    });
    m.polygonOffset = true;
    m.polygonOffsetFactor = m.polygonOffsetUnits = -2;
    m.userData.shadows = false;
  } else {
    const s = SETS[name] || {}, l = LOOK[name] || {};
    m = paintedMaterial({
      color: 0xffffff, vertexColors: true, map: s.map || null, normalMap: s.normalMap || null, normalScale: l.normal ?? 1, roughnessMap: s.ormMap || null, roughness: l.rough ?? 1, metalness: l.metal ?? 0,
      side: double ? THREE.DoubleSide : THREE.FrontSide, brush: 0.22, wet: l.wet ?? 0.4, dirt: l.dirt ?? 0.2, name: 'props_b_' + name + (double ? '_2' : ''),
    });
    if (l.metal && s.ormMap) {
      m.metalnessMap = s.ormMap;
      m.needsUpdate = true;
    }
  }
  m.userData.uvMode = 'keep';
  cache.set(key, m);
  return m;
}

function floats(src, matrix) {
  const g = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
    const a = src.getAttribute(name);
    const n = src.attributes.position.count, out = new Float32Array(n * size);
    if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c);
    else if (name === 'color') out.fill(1);
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1));
  g.applyMatrix4(matrix);
  return g;
}

/** Load the building files. addModel(id, scene) registers a clutter model with lib/assets.js. */
export async function loadBuildings(addModel, dir = DIR, later = (load) => load()) {
  // ?buildings=0 keeps the procedural fallbacks (before / after comparisons)
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('buildings') === '0') return false;
  const loader = streamGLTF(new GLTFLoader()); // pictures are decoded near the camera (render/textureStream.js)
  loader.setMeshoptDecoder(MeshoptDecoder);
  const get = (f) => loader.loadAsync(new URL(dir + f, document.baseURI).href).then(dropParser).catch((e) => (console.warn('[props] building file failed', f, e?.message || e), null));
  const [mats, geo, goods, shrines] = await Promise.all([loadMaterials(loader, dir), get('buildings.glb'), get('../congee/goods.glb'), get('../shrines/shrines.glb')]);
  takeShrines(shrines, floats);
  const furnish = (pack, shared) => {
    for (const node of pack ? [...pack.scene.children] : []) {
      const wrap = new THREE.Group();
      wrap.add(node);
      addModel?.(node.name, wrap, shared);
    }
  };
  furnish(goods, new Map()); // the goods share one atlas material
  later(() => get('clutter.glb').then((pack) => furnish(pack)));
  if (!mats || !geo) return false;
  geo.scene.updateMatrixWorld(true);
  geo.scene.traverse((o) => {
    if (!o.isMesh) return;
    let n = o;
    while (n && !n.name.includes('|')) n = n.parent; // glTF names keep "|"
    const [key, dbl] = o.material.name.split('|');
    const node = n ? n.name : o.name;
    if (!parts.has(node)) parts.set(node, []);
    parts.get(node).push({ geo: floats(o.geometry, o.matrixWorld), key, double: !!dbl });
  });
  return true;
}

async function loadMaterials(loader, dir) {
  try {
    const url = new URL(dir + 'materials.glb', document.baseURI).href;
    const gltf = await loader.loadAsync(url);
    const list = await gltf.parser.getDependencies('material');
    dropParser(gltf);
    for (const m of list) {
      const s = (SETS[m.name] = { map: m.map, normalMap: m.normalMap, ormMap: m.roughnessMap });
      for (const t of [s.map, s.normalMap, s.ormMap]) if (t) t.anisotropy = 16;
    }
    return true;
  } catch (e) {
    console.warn('[props] building materials failed', e?.message || e);
    return false;
  }
}

let released = false;
/** The whole world stands: the unmerged parts (about 90 MB) are not needed any more. */
export function releaseBuildingParts() {
  released = parts.size > 0;
  // small shrines and stools are still put up while the game runs (the garage chores, scares)
  for (const key of [...parts.keys()]) if (!/^(spirit_|stool)/.test(key)) parts.delete(key);
}

export function hasBuilding(name) {
  const has = parts.has(name + '|main');
  if (released && !has) console.error('[props] building parts were already released, cannot build', name);
  return has;
}

/**
 * Merge a modelled building into a Kit: the shell (full model near by, a simplified one further off,
 * see far_lod.mjs) and its near-only details. o: { p, r, s, colorFn(pos, nor, color) }
 */
export function addBuilding(k, name, o = {}) {
  if (!hasBuilding(name)) return false;
  const far = parts.has(name + '|far');
  for (const group of ['main', 'far', 'detail']) {
    for (const q of parts.get(name + '|' + group) || []) {
      const m = bmat(q.key, q.double);
      k.add(m, q.geo, {
        p: o.p, r: o.r, s: o.s, uv: 'keep', w: false, color: 0xffffff, colorFn: o.colorFn,
        uvScale: q.key.startsWith('g:') && q.key !== 'g:glass_dirty' ? (m.userData.uvScale ?? 1) * (q.key === 'g:cloth_static' ? 2.6 : 1) : 1,
        shell: far && group !== 'detail' ? (group === 'far' ? 'far' : 'near') : undefined, detail: group === 'detail',
      });
    }
  }
  return true;
}

/**
 * A stand-in for Kit `k` whose add() does nothing: a prop factory runs its old procedural
 * architecture through it when the modelled building is loaded, so the seeded random sequence (and
 * with it every anchor and prop that follows) stays the same.
 */
export function mutedKit(k) {
  const m = { add: () => m, push: () => m, pop: () => m, at: (p, r, s, fn) => { fn?.(); return m; }, details: (fn) => { fn(); return m; } };
  return new Proxy(m, { get: (t, key) => (key in t ? t[key] : typeof k[key] === 'function' ? k[key].bind(k) : k[key]), set: (t, key, v) => { k[key] = v; return true; } });
}

const TILE = { zinc: 1.7, conc: 3.0, steel: 1.2, wood: 1.8 };
/**
 * Photo material for a procedural part: { m, uv } to spread into Kit.add. Falls back to the shared
 * prop material when the photo sets are not loaded. keep: the geometry has its own UVs in metres.
 */
export function photo(name, fallback, keep = false) {
  if (!SETS[name]) return { m: mat(fallback), o: {} };
  return { m: bmat(name), o: { uv: keep ? 'keep' : 'box', uvScale: 1 / (TILE[name] || 1.5) } };
}
