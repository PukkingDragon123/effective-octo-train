// Optional real-world prop models (CC0, Poly Haven; reused from the owner's game "เฮียผัด!",
// see docs/credits/props.md). They live in public/assets/props/<id>.glb (meshopt geometry +
// WebP textures) and are loaded ONCE, asynchronously, by loadPropAssets() at boot (before
// world.build()). After that every factory stays synchronous: addAsset(kit, id, o) merges the
// model into the prop's Kit (so it gets the same baked weathering / vertex colours and one
// draw call per asset material) and returns true, or returns false when the asset isn't
// loaded so the caller falls back to its procedural model.
//
// Painterly treatment: the photo-scanned albedo is re-graded on a canvas (less saturation,
// a touch of contrast, optional greyscale for tintable plastics) and every model uses
// paintedMaterial (brush modulation, wetness, fog, dirt) with its normal/ORM maps.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { paintedMaterial, streamGLTF, dropParser, streamVariant } from '../../render/index.js';
import { loadBuildings } from './buildings.js';
import { setInox } from './materials.js';

/**
 * Model list: id -> { tint (greyscale the albedo so the vertex colour sets the hue), grade
 *   (canvas filter for the albedo), brush, shadows, alpha }.
 */
export const PROP_ASSETS = {
  plastic_monobloc_chair_01: { tint: true, brush: 0.45 },
  old_tyre: {},
  wooden_crate_01: {},
  plastic_crate_02: { tint: true, alpha: true },
  Barrel_01: {},
  barrel_03: {},
  power_box_01: {},
  utility_box_01: {},
  small_lpg_tank: {},
  propane_tank: {},
  cardboard_box_01: {},
  trashbag: {},
  folding_wooden_stool: {},
  metal_stool_02: {},
  can_rusted: { path: 'polyhaven/can_rusted.glb', shadows: false },
  wicker_basket_01: {},
  wicker_basket_02: {},
  worn_metal_rack: {},
  steel_frame_shelves_02: {},
  plastic_jerrycan: { tint: true },
  cement_bag: {},
  plastic_broom: { alpha: true },
  jug_01: { path: 'polyhaven/jug_01.glb', shadows: false },
  hand_truck: {},
  multi_cleaner_5_litre: { shadows: false },
  cleaner_tin_01: { path: 'polyhaven/cleaner_tin_01.glb', shadows: false },
  ceramic_pot: {},
  dustpan: { shadows: false },
  // fetched directly from polyhaven.com (CC0), textures 512 px JPEG, packed to GLB
  Television_01: {},
  bench_vice_01: { path: 'polyhaven/bench_vice_01.glb' },
  brass_pot_01: {},
  ceramic_vase_01: { shadows: false },
  ceramic_vase_03: { shadows: false },
  chinese_stool: {},
  chinese_tea_table: {},
  combination_wrench: { path: 'polyhaven/combination_wrench.glb', shadows: false },
  cross_pein_hammer: { path: 'polyhaven/cross_pein_hammer.glb', shadows: false },
  crowbar_01: { shadows: false },
  flathead_screwdriver: { path: 'polyhaven/flathead_screwdriver.glb', shadows: false },
  handsaw_wood: { shadows: false },
  metal_tool_chest: {},
  oil_tin: { path: 'polyhaven/oil_tin.glb', shadows: false },
  // from the shared Poly Haven bundle (public/assets/props/polyhaven/, credits docs/credits/polyhaven.md);
  // ids that also exist above keep our smaller copies
  tire_pump: { path: 'polyhaven/tire_pump.glb' },
  rusted_wheel_rim_01: { path: 'polyhaven/rusted_wheel_rim_01.glb' },
  small_oil_can_01: { path: 'polyhaven/small_oil_can_01.glb', shadows: false },
  screwdrivers_02: { path: 'polyhaven/screwdrivers_02.glb', shadows: false },
  pliers: { path: 'polyhaven/pliers.glb', shadows: false },
  adjustable_wrench: { path: 'polyhaven/adjustable_wrench.glb', shadows: false },
  vintage_electric_kettle: { path: 'polyhaven/vintage_electric_kettle.glb' },
  metal_toolbox: { path: 'polyhaven/metal_toolbox.glb' },
  metal_jerrycan: { path: 'polyhaven/metal_jerrycan.glb' },
  carved_wooden_elephant: { path: 'polyhaven/carved_wooden_elephant.glb', shadows: false },
  brass_vase_01: { path: 'polyhaven/brass_vase_01.glb', shadows: false },
  food_lime_01: { path: 'polyhaven/food_lime_01.glb', shadows: false },
  wooden_cutting_board: { path: 'polyhaven/wooden_cutting_board.glb', shadows: false },
  pot_enamel_01: { path: 'polyhaven/pot_enamel_01.glb' },
  plastic_bottle_gallon: { path: 'polyhaven/plastic_bottle_gallon.glb' },
  wall_clock: { path: 'polyhaven/wall_clock.glb', shadows: false, dropGlass: true },
  portable_cassette_player: { path: 'polyhaven/portable_cassette_player.glb', shadows: false },
  // food, drink and clutter (polyhaven.com, CC0; fictional labels only): see docs/credits/polyhaven.md
  multi_cleaner_bottle: { path: 'polyhaven/multi_cleaner_bottle.glb', shadows: false },
  plastic_crate_03: { path: 'polyhaven/plastic_crate_03.glb', alpha: true },
  plastic_container: { path: 'polyhaven/plastic_container.glb' },
  Barrel_02: { path: 'polyhaven/Barrel_02.glb' },
  wooden_crate_02: { path: 'polyhaven/wooden_crate_02.glb' },
  food_lychee_01: { path: 'polyhaven/food_lychee_01.glb', shadows: false },
  food_pears_asian_01: { path: 'polyhaven/food_pears_asian_01.glb', shadows: false },
  // hand-scale workshop / shrine items with 2K colour, normal and roughness scans (polyhaven.com, CC0)
  ratchet_wrench: { path: 'polyhaven/ratchet_wrench.glb', shadows: false },
  tongue_groove_pliers: { path: 'polyhaven/tongue_groove_pliers.glb', shadows: false },
  retro_multimeter: { path: 'polyhaven/retro_multimeter.glb', shadows: false },
  vintage_lighter: { path: 'polyhaven/vintage_lighter.glb', shadows: false },
  lightbulb_01: { path: 'polyhaven/lightbulb_01.glb', shadows: false },
  leather_cleaner_can: { path: 'polyhaven/leather_cleaner_can.glb', shadows: false },
  small_plastic_torch: { path: 'polyhaven/small_plastic_torch.glb', shadows: false },
  rusted_hacksaw: { path: 'polyhaven/rusted_hacksaw.glb', shadows: false },
  propane_torch: { path: 'polyhaven/propane_torch.glb', shadows: false },
};

// models that travel together in buildings/clutter.glb (lib/buildings.js)
const PACKED = {
  wooden_broom: { shadows: false },
  zebra_statue: { brush: 0.3, grade: 'saturate(0.6) contrast(0.92) brightness(0.86)' },
  naga_hood: { opaque: true, brush: 0.25, grade: 'saturate(0.55) brightness(0.95)' },
  statue_kneel: { opaque: true, brush: 0.25, grade: 'sepia(0.35) saturate(1.1) brightness(1.35)' },
  statue_lady: { opaque: true, brush: 0.25, grade: 'sepia(0.3) brightness(0.78)' },
  statue_buddha: { opaque: true, brush: 0.25, grade: 'saturate(0.7) brightness(1.25)' },
  ...Object.fromEntries(['ginger', 'egg', 'basin', 'spoon', 'pepper', 'fan', 'fan_blades', 'dough', 'rice', 'inox', 'mug', 'tangerine', 'bananas', 'pork', 'chilli', 'sugar'].map((n) => ['cg_' + n, { opaque: true, brush: 0.08, grade: 'saturate(0.9) contrast(1.03)' }])), // congee/goods.glb
  zebra_statue_lo: { brush: 0.3, grade: 'saturate(0.6) contrast(0.92) brightness(0.86)' },
};

const ready = new Map(); // id -> { parts:[{geo, mat}], size: Vector3 }
const failed = new Set();
let loading = null;

const DEFAULT_GRADE = 'saturate(0.78) contrast(1.06) brightness(0.96)';

function regradeMap(t, def) {
  if (!t || typeof document === 'undefined') return t;
  // a streamed picture is graded each time it is decoded (render/textureStream.js), otherwise its image right away
  const streamed = streamVariant(t, (bitmap) => gradeImage(bitmap, def));
  if (streamed) return streamed;
  try {
    const cv = gradeImage(t.image, def);
    const o = new THREE.CanvasTexture(cv);
    o.flipY = t.flipY;
    // keep the glTF texture transform (gltfpack quantises UVs into KHR_texture_transform): without it
    // the map is sampled from a tiny corner and the model looks blank / white
    o.offset.copy(t.offset);
    o.repeat.copy(t.repeat);
    o.rotation = t.rotation;
    o.center.copy(t.center);
    o.channel = t.channel;
    o.matrixAutoUpdate = t.matrixAutoUpdate;
    o.matrix.copy(t.matrix);
    o.colorSpace = THREE.SRGBColorSpace;
    o.wrapS = t.wrapS;
    o.wrapT = t.wrapT;
    o.anisotropy = 16;
    return o;
  } catch (e) {
    console.error('[props] colour grading failed', def, e?.message || e);
    return t;
  }
}

/** The picture in this prop's colours, on a canvas. */
function gradeImage(img, def) {
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: !!def.tint });
  g.filter = def.grade || DEFAULT_GRADE;
  g.drawImage(img, 0, 0);
  g.filter = 'none';
  if (def.tint) {
    // greyscale, normalised to ~0.85 mean so a vertex colour reads as the plastic's colour
    const d = g.getImageData(0, 0, cv.width, cv.height);
    const p = d.data;
    let sum = 0, n = 0;
    for (let i = 0; i < p.length; i += 16) {
      sum += Math.max(p[i], p[i + 1], p[i + 2]);
      n++;
    }
    const k = (0.85 * 255) / Math.max(1, sum / n);
    for (let i = 0; i < p.length; i += 4) {
      const l = Math.min(255, Math.max(p[i], p[i + 1], p[i + 2]) * k);
      p[i] = p[i + 1] = p[i + 2] = l;
    }
    g.putImageData(d, 0, 0);
  }
  return cv;
}

/** Float copy (position/normal/uv/index) with the node transform baked in (meshopt quantisation). */
function floatGeometry(src, matrix) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = src.getAttribute(name);
    if (!a) continue;
    const n = a.itemSize, out = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
    g.setAttribute(name, new THREE.BufferAttribute(out, n));
  }
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (src.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1));
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  return g;
}

function prepare(id, gltf) {
  const def = PROP_ASSETS[id] || PACKED[id] || {};
  const parts = [];
  const matCache = gltf.mats || new Map();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    if (def.dropGlass && src.transmission > 0.5) return; // a transmissive pane would render as an opaque white disc
    let mat = matCache.get(src);
    if (!mat) {
      const blend = !def.opaque && (def.alpha || src.transparent || src.alphaTest > 0);
      mat = paintedMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: regradeMap(src.map, def),
        normalMap: src.normalMap || null,
        normalScale: 0.9,
        roughnessMap: src.roughnessMap || null,
        roughness: Math.max(0.35, src.roughness ?? 1),
        metalness: src.metalness ?? 0,
        alphaTest: blend ? 0.45 : 0,
        side: blend || src.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide,
        brush: def.brush ?? 0.55,
        wet: 0.5,
        dirt: 0.35,
        name: 'props_asset_' + id + (matCache.size ? '_' + matCache.size : ''),
      });
      if (src.metalnessMap) {
        mat.metalnessMap = src.metalnessMap;
        mat.needsUpdate = true;
      }
      // close-range scans: full anisotropic filtering + trilinear mips on every map (no soft texels at 0.5 m)
      for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) {
        t.anisotropy = 16;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = true;
      }
      mat.userData.uvMode = 'keep';
      mat.userData.shadows = def.shadows ?? true;
      mat.userData.asset = id;
      matCache.set(src, mat);
    }
    parts.push({ geo: floatGeometry(o.geometry, o.matrixWorld), mat });
  });
  if (!parts.length) throw new Error('no meshes');
  // normalise: origin at the bottom centre, front = +Z (Poly Haven models already face +Z)
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geo.computeBoundingBox();
    box.union(p.geo.boundingBox);
  }
  const c = box.getCenter(new THREE.Vector3());
  for (const p of parts) {
    p.geo.translate(-c.x, -box.min.y, -c.z);
    p.geo.computeBoundingSphere();
  }
  const size = box.getSize(new THREE.Vector3());
  if (id === 'cg_inox') setInox(parts[0].mat);
  else if (id === 'cg_spoon') parts[0].mat.metalness = 0.6; // (as the tin ware beside it)
  else if (id === 'cg_rice') parts[0].mat.roughness = 0.45; // wet
  ready.set(id, { parts, size, shelves: findShelves(parts, size) });
}

/**
 * Heights of large up-facing surfaces (shelf boards, table tops): area of up-facing triangles
 * binned by height; bins covering >= 30% of the footprint count as a shelf.
 */
function findShelves(parts, size) {
  const bin = 0.02, bins = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const { geo } of parts) {
    const pos = geo.attributes.position, idx = geo.index;
    const tri = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < tri; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
      const area2 = n.length();
      if (area2 < 1e-9 || n.y / area2 < 0.95) continue;
      const y = (a.y + b.y + c.y) / 3;
      const key = Math.round(y / bin);
      let e = bins.get(key);
      if (!e) bins.set(key, (e = { area: 0, ya: 0, top: -Infinity }));
      e.area += area2 / 2;
      e.ya += y * (area2 / 2);
      e.top = Math.max(e.top, a.y, b.y, c.y);
    }
  }
  // a board whose top straddles two bins: merge neighbours first, then take the exact surface height
  // (area-weighted mean + a hair, capped at the group's highest up-facing vertex)
  const foot = size.x * size.z;
  const keys = [...bins.keys()].sort((x, y) => x - y);
  const groups = [];
  for (const key of keys) {
    const e = bins.get(key);
    const g = groups[groups.length - 1];
    if (g && key - g.last <= 1) {
      g.area += e.area;
      g.ya += e.ya;
      g.top = Math.max(g.top, e.top);
      g.last = key;
    } else groups.push({ area: e.area, ya: e.ya, top: e.top, last: key });
  }
  const out = [];
  for (const g of groups) {
    if (g.area < foot * 0.3) continue;
    const y = Math.min(g.top, g.ya / g.area + 0.006);
    if (y <= 0.05) continue;
    if (out.length && y - out[out.length - 1] < 0.08) out[out.length - 1] = y;
    else out.push(y);
  }
  return out;
}

/** [{ geo, mat }] of a loaded model (origin at the bottom centre), for things that move on their own. */
export function assetParts(id) {
  return ready.get(id)?.parts || null;
}

/** Shelf heights (m, unscaled model space) of a loaded model, [] if none / not loaded. */
export function assetShelves(id) {
  return ready.get(id)?.shelves || [];
}

/**
 * Load the CC0 prop models (once; later calls return the same promise). Call at boot before
 * world.build(); factories built before it resolves use their procedural fallbacks.
 * opts {ids = all, base = 'assets/props/', onProgress(fraction)} -> Promise<{loaded, failed}>
 */
// Only what stands along the road of the menu's live drive (the fork and its shrine) is worth waiting for before the menu.
// Everything else (garage, tools, food, the congee shop) comes in while the menu is up; the world's background build waits
// for it (propAssetsLateReady).
const EARLY = new Set(['statue_lady', 'statue_kneel', 'food_lychee_01', 'carved_wooden_elephant', 'zebra_statue', 'zebra_statue_lo', 'ceramic_vase_01', 'ceramic_vase_03', 'food_pears_asian_01', 'brass_pot_01', 'brass_vase_01', 'wooden_broom', 'planter_pot_clay', 'wooden_crate_02', 'old_tyre']);
let lateLoading = null;

function loadIds(ids, base, onProgress) {
  const loader = streamGLTF(new GLTFLoader()); // pictures are decoded near the camera (render/textureStream.js)
  loader.setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  return Promise.all(
    ids.map((id) => {
      const url = new URL(base + (PROP_ASSETS[id]?.path || id + '.glb'), document.baseURI).href;
      return loader
        .loadAsync(url)
        .then((gltf) => prepare(id, dropParser(gltf)))
        .catch((err) => {
          failed.add(id);
          console.warn('[props] asset failed', id, err?.message || err);
        })
        .finally(() => onProgress?.(++done / ids.length));
    }),
  );
}

export function loadPropAssets(opts = {}) {
  if (loading) return loading;
  if (typeof document === 'undefined') return Promise.resolve({ loaded: [], failed: [] });
  const base = opts.base ?? 'assets/props/';
  if (opts.ids) {
    loading = loadIds(opts.ids, base, opts.onProgress).then(() => propAssetsStatus());
    return loading;
  }
  const all = Object.keys(PROP_ASSETS);
  const early = all.filter((id) => EARLY.has(id));
  const late = all.filter((id) => !EARLY.has(id));
  // the modelled buildings come with the boot set, their furniture and tools later
  let furniture = null;
  const built = loadBuildings((id, scene, mats) => prepare(id, { scene, mats }), base + 'buildings/', (p) => (furniture = p)).catch((e) => console.warn('[props] buildings failed', e?.message || e));
  loading = Promise.all([loadIds(early, base, opts.onProgress), built]).then(() => propAssetsStatus());
  lateLoading = loading.then(() => Promise.all([loadIds(late, base), furniture?.()])).then(() => propAssetsStatus());
  return loading;
}

/** Resolves once the later-ride models are in too (or at once when nothing is loading). */
export function propAssetsLateReady() {
  return lateLoading || loading || Promise.resolve(propAssetsStatus());
}

/** { loaded: id[], failed: id[], pending: bool } */
export function propAssetsStatus() {
  return { loaded: [...ready.keys()], failed: [...failed], pending: !!loading && ready.size + failed.size < Object.keys(PROP_ASSETS).length };
}

/** True when the model is loaded and usable. */
export function hasAsset(id) {
  return ready.has(id);
}

/** Size (Vector3, metres) of a loaded model, or null. */
export function assetSize(id) {
  return ready.get(id)?.size || null;
}

/**
 * Merge a loaded model into a Kit. o: Kit.add options (p, r, s, color, w, colorFn, detail) plus
 * fit:{h|w|d} (scale uniformly to that height/width/depth in metres). Returns false (and adds
 * nothing) when the model isn't loaded, so callers can fall back to their procedural version.
 */
export function addAsset(k, id, o = {}) {
  const a = ready.get(id);
  if (!a) return false;
  let s = o.s ?? 1;
  if (o.fit) {
    const f = o.fit.h ? o.fit.h / a.size.y : o.fit.w ? o.fit.w / a.size.x : o.fit.d ? o.fit.d / a.size.z : 1;
    s = typeof s === 'number' ? s * f : s.map((v) => v * f);
  }
  const opts = { ...o, s, uv: 'keep' };
  delete opts.fit;
  if (opts.color == null) opts.color = 0xffffff;
  for (const p of a.parts) k.add(p.mat, p.geo, opts);
  return true;
}
