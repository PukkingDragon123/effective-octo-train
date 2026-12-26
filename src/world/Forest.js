// Forest: scatters every species along the road corridor (per terrain tile, so a progressive
// world build can plant tiles in any order) and draws them with one THREE.BatchedMesh per
// material (ForestBatch.js: ~10 draw calls per pass, every instance culled against each
// camera: main view, mirrors, shadows). Without WEBGL_multi_draw it falls back to one
// InstancedMesh per species-variant-LOD part. Every few frames the instances near the focus
// are re-selected by distance into LOD0 / LOD1 / cross-billboard impostors (rendered from the
// real trees at build time) or culled. Road-edge litter (RoadEdge.js) is near field only.
import * as THREE from 'three';
import { paintedMaterial, foliageMaterial, setPaintedParams } from '../render/index.js';
import { tex, hasPhotoTexture, DETAIL_MEAN } from '../textures/index.js';
import { engine } from '../core/Engine.js';
import { makeRng, SimplexNoise, smoothstep } from '../core/math.js';
import { SPECIES, buildVariant, rockGeometry } from './TreeFactory.js';
import { chainPatch, inject } from './shaderUtil.js';
import { W } from './constants.js';
import { WORLD_ASSETS } from './assets.js';
import { BatchPool, canBatch, lodFocus } from './ForestBatch.js';
import { CARDS } from './foliageSlots.js';
import { EDGE_SPECIES } from './RoadEdge.js';

const CELL = W.forestCell;
const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pq2 = new THREE.Quaternion(), _pe = new THREE.Euler();
const _pa = new THREE.Vector3(), _pp = new THREE.Vector3(), _ps = new THREE.Vector3();
const _fn = new THREE.Vector3(), _fq = new THREE.Quaternion(), _UP = new THREE.Vector3(0, 1, 0);
const FIT_MAX_G = Math.tan(0.42); // flat ground items follow slopes up to ~24 deg
const FIT_MAX_BANK = Math.tan(1.05); // creeper mats, litter and roots cling to steep banks
// road clearance (owner: keep the view along the roads open)
const CLEAR_STRIP = 1.5; // no undergrowth / low foliage within this beyond the asphalt edge (m)
const CLEAR_LOW = 2.5; // ... below this height
const CLEAR_HEIGHT = 4.5; // nothing below this hangs over the asphalt (m above the road)
const CLEAR_THIN_E = 6; // undergrowth within this of the asphalt edge is thinned ...
const CLEAR_THIN = 0.15; // ... by this fraction (owner: keep it dense)
const CLEAR_KNEE_E = 5; // grass this close to the road is knee high
const UNDERGROWTH = new Set(['mat', 'fern', 'grass', 'shrub', 'elephantEar', 'ginger', 'banana', 'treeFern', 'understory', 'bamboo', 'palm']);
const cellKey = (ix, iz) => (ix + 4096) * 8192 + (iz + 4096);

/** Undo three's back-face normal flip so crown-bent normals light both card sides alike. */
function unflipNormals(m, key) {
  setPaintedParams(m, { atmoRim: 0 }); // its fog rim assumes per-face normals: half the cards would glow fog-coloured
  return chainPatch(m, key, (shader) => {
    shader.fragmentShader = inject(shader.fragmentShader, '#include <normal_fragment_begin>', '#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif');
  });
}

/**
 * Leaf relief on the cards: the crown-bent (un-flipped) vertex normal is tilted by the baked view-space
 * normal of the scanned leaves, in a tangent frame from screen derivatives (no tangents, both sides).
 */
function leafRelief(m, normalTex, k) {
  if (!normalTex) return m;
  return chainPatch(m, 'leafRelief', (shader) => {
    shader.uniforms.wCardN = { value: normalTex };
    shader.uniforms.wCardK = { value: k };
    let f = inject(shader.fragmentShader, '#include <common>', 'uniform sampler2D wCardN;\nuniform float wCardK;');
    f = inject(f, '#include <normal_fragment_maps>', `
{
  vec2 cn = (texture2D(wCardN, vMapUv).xy * 2.0 - 1.0) * faceDirection;
  vec3 px = -dFdx(vViewPosition), py = -dFdy(vViewPosition);
  vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
  float sg = ux.x * uy.y - uy.x * ux.y < 0.0 ? -1.0 : 1.0;
  vec3 cT = (px * uy.y - py * ux.y) * sg, cB = (py * ux.x - px * uy.x) * sg;
  float lT = dot(cT, cT), lB = dot(cB, cB);
  if (lT > 0.0 && lB > 0.0) normal = normalize(normal + (cT * inversesqrt(lT) * cn.x + cB * inversesqrt(lB) * cn.y) * wCardK);
}`);
    shader.fragmentShader = f;
  });
}

/**
 * Crisp foliage edges that keep their coverage: alpha averages down in the mips, so it is scaled by the
 * sampled mip level (factors measured on the atlas: coverage at the cutoff stays that of the full-size
 * scan), then alpha-to-coverage (MSAA) or the alpha test cuts a clean edge. No thinning, no shimmer.
 * Cards made of strands (vines, aerial roots, bare twigs) keep every strand about a pixel wide as they
 * shrink, instead of breaking up into dots; hanging strands retract into the crown before that (LOD morph).
 */
const THIN = ['hangA', 'hangB', 'roots', 'twigsA', 'twigsB'].map((n) => CARDS[n]);
function crispAlpha(m, key, k = 0.3, thin = true) {
  if (!m) return m;
  return chainPatch(m, key + k + thin, (shader) => {
    if (thin) {
      const e = 0.0008, f4 = (v) => v.toFixed(5);
      shader.vertexShader = inject(inject(shader.vertexShader, '#include <common>', 'varying float vThin;'), '#include <uv_vertex>',
        `vThin = 0.0;\n${THIN.map(([a, b, c, d]) => `if (uv.x > ${f4(a - e)} && uv.x < ${f4(c + e)} && uv.y > ${f4(b - e)} && uv.y < ${f4(d + e)}) vThin = 1.0;`).join('\n')}`);
      shader.fragmentShader = inject(shader.fragmentShader, '#include <common>', 'varying float vThin;');
    }
    shader.fragmentShader = inject(
      shader.fragmentShader,
      '#include <map_fragment>',
      `#ifdef USE_MAP
      {
        vec2 tsz = vec2(textureSize(map, 0));
        vec2 ddx = dFdx(vMapUv * tsz), ddy = dFdy(vMapUv * tsz);
        float mipL = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
        ${thin ? `if (vThin > 0.5) {
          vec2 tp = vec2(exp2(mipL) * 0.4) / tsz;
          float ta = max(diffuseColor.a, max(textureLod(map, vMapUv + vec2(tp.x, 0.0), mipL).a, textureLod(map, vMapUv - vec2(tp.x, 0.0), mipL).a));
          diffuseColor.a = clamp(ta * (1.0 + mipL * 0.22), 0.0, 1.0);
        } else` : ''}
        diffuseColor.a = clamp(diffuseColor.a * (1.0 + mipL * ${k.toFixed(3)}), 0.0, 1.0);
      }
      #endif`,
    );
  });
}

function texSafe(key, opts) {
  try {
    return tex(key, opts);
  } catch (e) {
    return null;
  }
}

// Every leaf card: the baked atlas of scanned-leaf sprays (tools/foliage, card table in foliageSlots.js)
// wood and stems: the same sway as the foliage mode (so crowns never slide off their branches), no leaf flutter
const SWAY = { wind: 'leaf', flutter: 0 };

let _leafAtlas = null;
function worldLeafAtlas() {
  if (_leafAtlas) return _leafAtlas;
  const map = texSafe('foliage_world'), nrm = texSafe('foliage_world_normal');
  for (const t of [map, nrm]) if (t) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return (_leafAtlas = { map, normalMap: hasPhotoTexture('foliage_world_normal') ? nrm : null });
}

/**
 * World-space triplanar photo normal + roughness on top of a painted material (rocks: their
 * sculpted geometry has no usable UVs). Whiteout blend of the three projections, applied in view space.
 */
function triplanarDetail(m, key, normalTex, roughTex, scale = 0.45, strength = 1, roughMean = 0.8) {
  if (!normalTex) return m;
  return chainPatch(m, key, (shader) => {
    shader.uniforms.wTriN = { value: normalTex };
    shader.uniforms.wTriR = { value: roughTex || normalTex };
    shader.uniforms.wTriS = { value: new THREE.Vector3(scale, strength, roughTex ? 1 / roughMean : 0) };
    let f = shader.fragmentShader;
    f = inject(f, '#include <common>', 'uniform sampler2D wTriN;\nuniform sampler2D wTriR;\nuniform vec3 wTriS;');
    f = inject(f, '#include <roughnessmap_fragment>', `
{
  vec3 tN = normalize(vDlbWN);
  vec3 tw = pow(abs(tN), vec3(4.0));
  tw /= max(tw.x + tw.y + tw.z, 1e-4);
  vec3 tp = vDlbWP * wTriS.x;
  if (wTriS.z > 0.0) {
    float tr = texture2D(wTriR, tp.zy).g * tw.x + texture2D(wTriR, tp.xz).g * tw.y + texture2D(wTriR, tp.xy).g * tw.z;
    roughnessFactor = clamp(roughnessFactor * tr * wTriS.z, 0.04, 1.0);
  }
}`);
    f = inject(f, '#include <normal_fragment_maps>', `
{
  vec3 tN = normalize(vDlbWN) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 tw = pow(abs(tN), vec3(4.0));
  tw /= max(tw.x + tw.y + tw.z, 1e-4);
  vec3 tp = vDlbWP * wTriS.x;
  // per-axis sign: mirror the projection on the negative-facing sides so the detail normal is not
  // lit from the wrong side there (whiteout blend with axis sign)
  vec3 sg = vec3(tN.x < 0.0 ? -1.0 : 1.0, tN.y < 0.0 ? -1.0 : 1.0, tN.z < 0.0 ? -1.0 : 1.0);
  vec3 nx = texture2D(wTriN, vec2(tp.z * sg.x, tp.y)).xyz * 2.0 - 1.0;
  vec3 ny = texture2D(wTriN, vec2(tp.x * sg.y, tp.z)).xyz * 2.0 - 1.0;
  vec3 nz = texture2D(wTriN, vec2(-tp.x * sg.z, tp.y)).xyz * 2.0 - 1.0;
  nx.x *= sg.x; ny.x *= sg.y; nz.x *= -sg.z;
  nx.xy *= wTriS.y; ny.xy *= wTriS.y; nz.xy *= wTriS.y;
  nx = vec3(nx.xy + tN.zy, abs(nx.z) * tN.x);
  ny = vec3(ny.xy + tN.xz, abs(ny.z) * tN.y);
  nz = vec3(nz.xy + tN.xy, abs(nz.z) * tN.z);
  vec3 tWorld = normalize(nx.zyx * tw.x + ny.xzy * tw.y + nz.xyz * tw.z);
  normal = normalize((viewMatrix * vec4(tWorld, 0.0)).xyz);
}`);
    shader.fragmentShader = f;
  });
}

// species groups used by the scatter + LOD rules
// Transition bands in metres (what happens inside them: see ForestBatch). LOD0 leaves turn into LOD1 over
// [m0 * lod0, lod0]; wood and stems swap over the last b0; trees -> impostor over b1; bc: leaves thin out to
// nothing before `cull`, bs: the same for stems and stones.
const KIND_LOD = {
  big: { lod0: W.lod.big0, m0: 0.5, b0: 1.6, lod1: W.lod.big1, b1: 6, impostor: true, keepMin: 0.7 },
  mid: { lod0: W.lod.small0, m0: 0.5, b0: 1.6, lod1: 66, b1: 5, impostor: true, keepMin: 0.55 },
  small: { lod0: 18, m0: 0.5, b0: 1.6, lod1: 58, cull: 58, bc: 15, bs: 9, impostor: false, keepMin: 0.4 },
  ground: { lod0: 11, m0: 0.4, b0: 2, lod1: 44, cull: 44, bc: 14, bs: 6, impostor: false, keepMin: 0.25 },
  mat: { lod0: 11, m0: 0.4, b0: 2, lod1: 60, cull: 60, bc: 15, bs: 6, impostor: false, keepMin: 0.5 }, // creeper mats: banks must not go bare at the end of the beam
  rock: { lod0: 24, m0: 0.5, b0: 2.5, lod1: 62, cull: 62, bc: 9, bs: 9, impostor: false, keepMin: 0.8 },
  vine: { lod0: 55, b0: 1, lod1: 55, cull: 55, bc: 15, bs: 9, impostor: false, keepMin: 0.6 },
  edge: { lod0: 40, b0: 1, lod1: 40, cull: 40, bc: 9, bs: 9, impostor: false, keepMin: 0.6 }, // road-edge litter: near field only
};
const FAR_BAND = 24; // trees thin out over this many metres before the draw distance
const SEL_MARGIN = 4.5; // instances are selected this much beyond their fade range (the player moves between selections)
const _r = [0, 0, 0, 0];

/**
 * Far LOD of a scanned mesh: vertices in the same `cell` (m) and the same part of the texture become one
 * (their first one), triangles that collapse are dropped. Linear time, no seams torn open.
 */
function clusterGeometry(geo, cell) {
  const P = geo.attributes.position, U = geo.attributes.uv, n = P.count, map = new Map(), rep = [], to = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P.getX(i) / cell)},${Math.round(P.getY(i) / cell)},${Math.round(P.getZ(i) / cell)}` + (U ? `,${Math.floor(U.getX(i) * 10)},${Math.floor(U.getY(i) * 10)}` : '');
    let r = map.get(k);
    if (r === undefined) map.set(k, (r = rep.push(i) - 1));
    to[i] = r;
  }
  const g = new THREE.BufferGeometry(), idx = [], I = geo.index;
  for (const [name, a] of Object.entries(geo.attributes)) {
    const arr = new a.array.constructor(rep.length * a.itemSize);
    rep.forEach((i, r) => arr.set(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize), r * a.itemSize));
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  for (let t = 0, m = I ? I.count : n; t < m; t += 3) {
    const x = to[I ? I.getX(t) : t], y = to[I ? I.getX(t + 1) : t + 1], z = to[I ? I.getX(t + 2) : t + 2];
    if (x !== y && y !== z && x !== z) idx.push(x, y, z);
  }
  g.setIndex(rep.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

export class Forest {
  constructor(world, opts = {}) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'forest';
    this.density = opts.density ?? 1;
    this.maxDensity = 1.3;
    this.variants = []; // see _addVariant
    this.byName = {};
    this.cells = new Map();
    this._last = new THREE.Vector3(1e9, 0, 1e9);
    this._timer = 0;
    this.noise = new SimplexNoise(world.road ? 4711 : 1);
    this.colliders = []; // big trunks near roads {x,z,r}
    this._stats = {};
    this.batched = opts.batched; // undefined = auto (BatchedMesh when WEBGL_multi_draw exists)
    this.totalInstances = 0;
    this._collidersSent = 0;
    this.onColliders = null; // fn(list) for trunk colliders planted after build
    this.pools = new Map(); // material uuid + shadow flag -> BatchPool
  }

  _pool(mat, cast) {
    let p = this.pools.get(mat.uuid);
    if (!p) this.pools.set(mat.uuid, (p = new BatchPool(mat, false, `forest_${mat.name || 'mat'}`)));
    if (cast) p.cast = true; // shadow passes draw only the instances that cast
    return p;
  }

  // ---------------------------------------------------------------------------------
  _materials() {
    const leafAtlas = worldLeafAtlas();
    const atlas = leafAtlas.map;
    const barkMap = texSafe('bark', { repeat: [1, 1] });
    const barkN = texSafe('bark_normal', { repeat: [1, 1] });
    const banyanMap = texSafe('bark_banyan', { repeat: [1, 1] }) || barkMap;
    const banyanN = texSafe('bark_banyan_normal', { repeat: [1, 1] }) || barkN;
    // photo roughness: factor = wanted mean / map mean (bark 0.72, banyan 0.92)
    const barkR = texSafe('bark_rough', { repeat: [1, 1] });
    const banyanR = texSafe('bark_banyan_rough', { repeat: [1, 1] });
    const bambooPhoto = hasPhotoTexture('bamboo_culm');
    this.mats = {
      bark: paintedMaterial({ name: 'bark', map: barkMap, normalMap: barkN, roughnessMap: barkR, vertexColors: true, roughness: barkR ? 0.92 / 0.72 : 0.92, ...SWAY, moss: 0.45, brush: 0.6, wet: 0.5 }),
      banyanBark: paintedMaterial({ name: 'barkBanyan', map: banyanMap, normalMap: banyanN, roughnessMap: banyanR, vertexColors: true, roughness: banyanR ? 0.9 / 0.92 : 0.9, ...SWAY, moss: 0.35, brush: 0.6, wet: 0.5 }),
      // banana pseudostems, petioles, peduncles, flower stalks: plant-fibre photo (vertex colours carry the hue)
      stem: paintedMaterial({ name: 'plantStem', color: 0xffffff, map: texSafe('stem_fibre'), normalMap: texSafe('stem_fibre_normal'), vertexColors: true, roughness: 0.75, ...SWAY, brush: 0.5, wet: 0.6, dirt: 0.35, dirtHeight: 0.6 }),
      bamboo: paintedMaterial({ name: 'bambooCulm', map: texSafe('bamboo_culm'), normalMap: bambooPhoto ? texSafe('bamboo_culm_normal') : null, roughnessMap: bambooPhoto ? texSafe('bamboo_culm_rough') : null, vertexColors: true, roughness: bambooPhoto ? 0.55 / 0.53 : 0.55, ...SWAY, brush: 0.4, wet: 0.6, dirt: 0.3, dirtHeight: 0.8 }),
      leaves: unflipNormals(foliageMaterial({ name: 'leaves', map: atlas, alphaTest: 0.45, vertexColors: true, wind: 'leaf', flutter: 1.2, translucency: 0.7, roughness: 0.78, brush: 0.12, headlightBoost: 0.12 }), 'unflip'),
      ground: unflipNormals(foliageMaterial({ name: 'groundLeaves', map: atlas, alphaTest: 0.42, vertexColors: true, wind: 'grass', translucency: 0.55, roughness: 0.8, brush: 0.12, headlightBoost: 0.1 }), 'unflip'),
      vine: unflipNormals(foliageMaterial({ name: 'vines', map: atlas, alphaTest: 0.42, vertexColors: true, wind: 'vine', translucency: 0.6, roughness: 0.78, brush: 0.12, headlightBoost: 0.12 }), 'unflip'),
      // creepers and litter lying on the soil, wrapped round trunks: no sway
      mat: unflipNormals(foliageMaterial({ name: 'creeperMats', map: atlas, alphaTest: 0.42, vertexColors: true, wind: null, translucency: 0.25, roughness: 0.78, brush: 0.12, headlightBoost: 0 }), 'unflip'),
      rock: paintedMaterial({ name: 'rock', color: 0xb8b4aa, vertexColors: true, triplanar: 'rock', triplanarScale: 0.45, roughness: 0.88, moss: 0.65, brush: 0.6, wet: 0.6 }),
    };
    for (const [k, c] of [['leaves', 0.04], ['ground', 0.05], ['vine', 0.09], ['mat', 0.03]]) leafRelief(crispAlpha(this.mats[k], 'crisp', c), leafAtlas.normalMap, 0.85);
    // the fibre map is a neutral detail map (linear mean DETAIL_MEAN.stem_fibre): keep the vertex-colour brightness
    if (this.mats.stem.map) this.mats.stem.color.setScalar(1 / (DETAIL_MEAN.stem_fibre || 0.5));
    // rocks / road-edge stones: photo normal + roughness, world-space triplanar (no usable UVs)
    triplanarDetail(this.mats.rock, 'rockTri', texSafe('rock_normal'), texSafe('rock_rough'), 0.45, 1.0, 0.81);
    for (const m of Object.values(this.mats)) m.side = m.side ?? THREE.FrontSide;
    this.mats.stem.side = THREE.DoubleSide;
  }

  _leafMatFor(name) {
    if (name.startsWith('edge') || name === 'mat' || name === 'litter' || name === 'log') return this.mats.mat;
    if (name === 'fern' || name === 'grass' || name === 'elephantEar' || name === 'shrub' || name === 'ginger') return this.mats.ground;
    if (name === 'vine') return this.mats.vine;
    return this.mats.leaves;
  }

  /**
   * Register one built variant: BatchedMesh geometries (batched mode) or one InstancedMesh per
   * LOD part. o.mat overrides every part's material, o.cast the shadow flag.
   */
  _addVariant(name, v, built, o = {}) {
    const sp = SPECIES[name];
    const kind = name === 'rock' ? 'rock' : name === 'vine' ? 'vine' : name === 'banana' || name === 'treeFern' ? 'small' : name === 'mat' ? 'mat' : built.kind;
    const rule = KIND_LOD[kind] || KIND_LOD.mid;
    const rec = {
      name, v, kind, rule, built, index: this.variants.length,
      lods: [], impostor: null,
      inst: { x: [], y: [], z: [], m: [], rnd: [] },
      hasImpostor: !!sp?.impostor,
      lodCount: built.lods.length,
      opts: o,
    };
    // ground fit: rocks / stumps sink to the lowest ground under their footprint (big ones partly
    // buried); flat ground items (logs, roots, road-edge gravel / litter / twigs) follow the slope
    if (kind === 'rock') {
      rec.fit = 'sink';
      const ph = name.startsWith('ph_');
      rec.foot = ph ? (built.radius ?? 0.5) * 0.7 : 0.6;
      rec.sink = ph ? (name === 'ph_stumps' ? 0.04 : 0.14 * (built.height ?? 0.5)) : 0.1;
    } else if (name.startsWith('edge') || name === 'log' || name === 'ph_roots' || name === 'roots' || name === 'mat' || name === 'litter') {
      rec.fit = 'tilt';
      rec.foot = name.startsWith('edge') ? 0.3 : name === 'mat' ? 0.8 : name === 'litter' ? 0.6 : Math.min(2, (built.radius ?? 1) * 0.45);
      rec.maxG = name === 'mat' || name === 'litter' || name === 'roots' ? FIT_MAX_BANK : FIT_MAX_G;
    }
    if (this.batched) this._batchLods(rec);
    else this._instancedLods(rec);
    this.variants.push(rec);
    (this.byName[name] || (this.byName[name] = [])).push(rec);
    return rec;
  }

  _partMat(rec, part) {
    if (rec.opts.mat) return rec.opts.mat;
    return part === 'leaves' ? this._leafMatFor(rec.name) : this.mats[part] || this.mats.bark;
  }

  _partCast(rec, li) {
    return rec.opts.cast ?? (li === 0 && rec.kind === 'big');
  }

  _batchLods(rec) {
    rec.lods = rec.built.lods.map((parts, li) => {
      const list = [];
      for (const [part, geo] of Object.entries(parts)) {
        if (!geo) continue;
        const cast = this._partCast(rec, li);
        const pool = this._pool(this._partMat(rec, part), cast);
        list.push({ pool, li: pool.add(geo), cast, alt: -1, part, leaf: !!geo.attributes.wMorph });
      }
      return { batched: true, parts: list, count: 0 };
    });
    // small render targets (mirrors) may draw the next LOD of a part from the same pool
    if (rec.lods.length > 1) {
      for (const q of rec.lods[0].parts) {
        const lo = rec.lods[1].parts.find((x) => x.part === q.part && x.pool === q.pool);
        if (lo) q.alt = lo.li;
      }
    }
  }

  _instancedLods(rec) {
    const { name, v } = rec;
    rec.lods = rec.built.lods.map((parts, li) => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(16 * 64), 16);
      attr.setUsage(THREE.DynamicDrawUsage);
      const meshes = [];
      for (const [part, geo] of Object.entries(parts)) {
        if (!geo) continue;
        const mesh = new THREE.InstancedMesh(geo, this._partMat(rec, part), 64);
        mesh.instanceMatrix = attr;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.visible = false;
        mesh.castShadow = this._partCast(rec, li);
        mesh.receiveShadow = true;
        mesh.name = `${name}${v}_lod${li}_${part}`;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        meshes.push(mesh);
      }
      return { attr, meshes, cap: 64, count: 0 };
    });
  }

  /** Create the BatchedMeshes once every geometry is registered (falls back to instancing on failure). */
  _buildPools() {
    if (!this.batched) return;
    try {
      for (const p of this.pools.values()) p.build(this.group);
    } catch (e) {
      console.warn('[world] BatchedMesh forest unavailable, using instancing', e);
      for (const p of this.pools.values()) {
        if (p.mesh) this.group.remove(p.mesh);
        p.dispose();
      }
      this.pools.clear();
      this.batched = false;
      for (const rec of this.variants) {
        this._instancedLods(rec);
        rec.impostor = null;
      }
      if (this.impostorRT) this._impostorMeshes();
    }
  }

  // ---------------------------------------------------------------------------------
  async build(onProgress) {
    const yieldNow = () => new Promise((r) => setTimeout(r, 0));
    if (this.batched === undefined) this.batched = canBatch(engine.renderer);
    this._materials();
    onProgress?.(0.02, 'กำลังวาดใบไม้…', 'Painting leaves…');
    await yieldNow();
    // ---- build species variants -----------------------------------------------------------
    const names = Object.keys(SPECIES);
    let done = 0;
    const total = names.reduce((a, n) => a + SPECIES[n].variants, 0) + 3;
    for (const name of names) {
      const sp = SPECIES[name];
      for (let v = 0; v < sp.variants; v++) {
        const built = buildVariant(name, v, 1000 + v * 97 + name.length * 13 + name.charCodeAt(0) * 7);
        this._addVariant(name, v, built);
        done++;
        onProgress?.(0.02 + (done / total) * 0.35, 'กำลังปลูกต้นไม้…', 'Growing the trees…');
        await yieldNow();
      }
    }
    // rocks (single geometry, one LOD)
    const rrng = makeRng(5150);
    for (let v = 0; v < 4; v++) {
      const geo = rockGeometry(rrng, 1);
      this._addVariant('rock', v, { lods: [{ bark: geo }, { bark: geo.userData.lod1 }], kind: 'rock', height: 1, radius: 1.2 }, { mat: this.mats.rock });
    }
    // road-edge detail (gravel, asphalt chips, leaf litter, twigs): near field only
    for (const [name, spec] of Object.entries(EDGE_SPECIES)) {
      for (let v = 0; v < spec.variants; v++) {
        const built = spec.build(makeRng(7700 + v * 31 + name.length * 7), v);
        this._addVariant(name, v, { lods: built.lods, kind: 'edge', height: 0.2, radius: 0.6 }, { cast: false });
      }
    }
    // scanned forest-floor models (optional, CC0): rocks, stumps, root clusters
    this.ph = { rocks: [], stumps: [], roots: [] };
    if (WORLD_ASSETS.loaded) {
      for (const kind of ['rocks', 'stumps', 'roots']) {
        WORLD_ASSETS[kind].forEach((a, i) => {
          const name = 'ph_' + kind;
          const rec = this._addVariant(name, i, { lods: kind === 'roots' ? [{ ph: a.geo }, { ph: clusterGeometry(a.geo, 0.05) }] : [{ ph: a.geo }], kind: kind === 'roots' ? 'ground' : 'rock', height: a.height, radius: a.radius }, { mat: a.mat, cast: false }); // ground-hugging scans: no shadow-map draws (they barely cast)
          this.ph[kind].push(rec);
        });
      }
    }
    // ---- impostors ---------------------------------------------------------------------------
    onProgress?.(0.4, 'กำลังวาดป่าไกล…', 'Painting the distant forest…');
    await yieldNow();
    try {
      this._buildImpostors();
    } catch (e) {
      console.warn('[world] impostor capture failed', e);
    }
    this._buildPools();
    // ---- scatter: road-following layers now, tile layers per built terrain tile ------------------
    onProgress?.(0.45, 'กำลังปลูกป่า…', 'Planting the jungle…');
    this._scatterSetup();
    const tiles = [...this.world.terrain.tiles.values()];
    let lastYield = performance.now();
    for (let i = 0; i < tiles.length; i++) {
      this.scatterTile(tiles[i]);
      if (performance.now() - lastYield > 40) {
        onProgress?.(0.45 + ((i + 1) / tiles.length) * 0.53, 'กำลังปลูกป่า…', 'Planting the jungle…');
        await yieldNow();
        lastYield = performance.now();
      }
    }
    try {
      this._buildFlats();
    } catch (e) {
      console.warn('[world] silhouette flats failed', e);
    }
    onProgress?.(1);
  }

  // ---------------------------------------------------------------------------------
  // impostors: render each tree variant from the side into an atlas, draw far trees as
  // two crossed cards with crown-bent normals (lit like the real foliage).
  // ---------------------------------------------------------------------------------
  _buildImpostors() {
    const renderer = engine.renderer;
    if (!renderer) return;
    const list = this.variants.filter((r) => r.hasImpostor);
    if (!list.length) return;
    const tile = 256;
    const cols = 8, rows = Math.ceil((list.length * 2) / cols); // two views per variant (front, side)
    const W2 = tile * cols, H2 = tile * rows;
    const rt = new THREE.WebGLRenderTarget(W2, H2, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    const atlas = worldLeafAtlas().map;
    const basicLeaf = crispAlpha(new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), 'crisp', 0.06);
    const basicBark = new THREE.MeshBasicMaterial({ map: this.mats.bark.map, vertexColors: true });
    const basicBanyan = new THREE.MeshBasicMaterial({ map: this.mats.banyanBark.map, vertexColors: true });
    const basicBamboo = new THREE.MeshBasicMaterial({ map: this.mats.bamboo.map, vertexColors: true });
    const basicStem = new THREE.MeshBasicMaterial({ map: this.mats.stem.map, color: this.mats.stem.color, vertexColors: true });
    // light and dark masses of the crown are baked in: the cards themselves only get flat ambient light at
    // night and would stand there like cut paper. Lit from above on one side, darker inside and at the back.
    const shR = { value: 1 }, shC = { value: 0 };
    for (const m of [basicLeaf, basicBark, basicBanyan, basicBamboo, basicStem]) {
      chainPatch(m, 'impShade' + (m === basicLeaf), (shader) => {
        shader.uniforms.wImpR = shR;
        shader.uniforms.wImpC = shC;
        shader.vertexShader = inject(inject(shader.vertexShader, '#include <common>', 'varying vec4 vImp;\nuniform float wImpR;\nuniform float wImpC;'), '#include <begin_vertex>',
          'vImp = vec4(normalize(normal), dot(position - vec3(0.0, wImpC, 0.0), vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])) / wImpR);');
        shader.fragmentShader = inject(inject(shader.fragmentShader, '#include <common>', 'varying vec4 vImp;'), '#include <color_fragment>', `
{
  float il = dot(normalize(vImp.xyz), vec3(0.48, 0.78, 0.40));
  diffuseColor.rgb *= ${m === basicLeaf ? '(0.42 + 1.1 * smoothstep(-0.35, 0.95, il)) * mix(0.62, 1.15, smoothstep(-0.7, 0.8, vImp.w))' : '(0.6 + 0.7 * smoothstep(-0.8, 0.9, il))'};
}`);
      });
    }
    const matFor = { leaves: basicLeaf, bark: basicBark, banyanBark: basicBanyan, bamboo: basicBamboo, stem: basicStem };
    const prevRT = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    rt.viewport.set(0, 0, W2, H2);
    rt.scissorTest = false;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(new THREE.Color(0.035, 0.05, 0.025), 0);
    renderer.clear(true, true, true);
    list.forEach((rec, i) => {
      const parts = rec.built.lods[rec.built.lods.length - 1];
      const meshes = [];
      const box = new THREE.Box3();
      for (const [part, geo] of Object.entries(parts)) {
        if (!geo) continue;
        const m = new THREE.Mesh(geo, matFor[part] || basicBark);
        meshes.push(m);
        geo.computeBoundingBox();
        box.union(geo.boundingBox);
        scene.add(m);
      }
      const hw = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)) * 1.02;
      const y0 = Math.max(-0.5, box.min.y), y1 = box.max.y * 1.01;
      const size = Math.max(hw * 2, y1 - y0);
      const cx = 0, cy = y0 + size / 2;
      shR.value = hw;
      shC.value = rec.built.crownY ?? cy;
      cam.left = -size / 2;
      cam.right = size / 2;
      cam.top = size / 2;
      cam.bottom = -size / 2;
      const at = [];
      for (let w = 0; w < 2; w++) {
        // side view from -X, so u grows with +z like the second card of the cross
        if (w) cam.position.set(-100, cy, 0);
        else cam.position.set(cx, cy, 100);
        cam.lookAt(cx, cy, 0);
        cam.updateProjectionMatrix();
        const k = i * 2 + w, tx = (k % cols) * tile, ty = Math.floor(k / cols) * tile;
        rt.viewport.set(tx, ty, tile, tile);
        rt.scissor.set(tx, ty, tile, tile);
        rt.scissorTest = true;
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
        at.push(tx, ty);
      }
      const [tx, ty, tx2, ty2] = at;
      for (const m of meshes) scene.remove(m);
      rec.impostorInfo = { u0: tx / W2, v0: ty / H2, u1: (tx + tile) / W2, v1: (ty + tile) / H2, su0: tx2 / W2, sv0: ty2 / H2, tw: tile / W2, th: tile / H2, size, y0: cy - size / 2, crownY: rec.built.crownY ?? size * 0.6 };
    });
    rt.scissorTest = false;
    rt.viewport.set(0, 0, W2, H2);
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
    for (const m of Object.values(matFor)) m.dispose();
    rt.texture.generateMipmaps = true;
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    // generate mipmaps once with the final contents
    try {
      const props = renderer.properties.get(rt.texture);
      const gl = renderer.getContext();
      if (props.__webglTexture) {
        gl.bindTexture(gl.TEXTURE_2D, props.__webglTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
    } catch (e) {
      /* mipmaps are an optimisation */
    }
    this.impostorRT = rt;
    this._impTile = new THREE.Vector2(tile / W2, tile / H2);
    for (const rec of list) {
      const I = rec.impostorInfo;
      I.c = (I.crownY - I.y0) / I.size;
    }
    this._impostorMeshes();
  }

  /** Impostor draw objects: one pooled geometry per variant (batched) or ONE shared instanced card. */
  _impostorMeshes() {
    const list = this.variants.filter((r) => r.impostorInfo);
    const base = crispAlpha(foliageMaterial({ name: 'impostor', map: this.impostorRT.texture, alphaTest: 0.5, vertexColors: false, ...SWAY, translucency: 0.3, roughness: 0.85, brush: 0.12, headlightBoost: 0.12 }), 'crisp', 0.08, false);
    // fog flattens a far crown to one tone: keep its light and dark leaf masses (from the baked shading, against the
    // mean of the tree) on top of it, the way lit mist shows them
    chainPatch(base, 'impMass', (shader) => {
      shader.fragmentShader = inject(shader.fragmentShader, '#include <dithering_fragment>', `
{
  vec4 ma = textureLod(map, vMapUv, 3.0), mb = textureLod(map, vMapUv, 6.0);
  const vec3 ml = vec3(0.3, 0.6, 0.1);
  float mg = (dot(ma.rgb, ml) / max(ma.a, 0.1)) / max(dot(mb.rgb, ml) / max(mb.a, 0.1), 1e-4);
  gl_FragColor.rgb *= mg > 1.0 ? mix(1.0, min(mg, 1.7), 0.38) : mix(1.0, max(mg, 0.4), 0.13); // (nothing is much darker than the fog in front of it)
}`);
    });
    if (this.batched) {
      const mat = (this.mats.impostor = unflipNormals(base, 'unflip'));
      const pool = this._pool(mat, false);
      for (const rec of list) rec.impostor = { batched: true, parts: [{ pool, li: pool.add(this._impostorGeometryFor(rec.impostorInfo)) }], count: 0 };
      // the wall of forest behind everything: strips of the same trees, one instance each
      const rng = makeRng(777);
      this._treelines = { pool, geos: Array.from({ length: 5 }, () => pool.add(this._treelineGeometry(rng, list))) };
      return;
    }
    // ONE instanced cross-card mesh draws every variant's impostor: the shared unit card is
    // scaled / lifted per instance (size, y0 folded into the instance matrix) and a per-instance
    // attribute picks the atlas tile + the crown height used for the bent normals.
    const mat = unflipNormals(base, 'unflip');
    const tileUV = this._impTile;
    chainPatch(mat, 'impostorAtlas', (shader) => {
      shader.uniforms.uImpTile = { value: tileUV };
      shader.vertexShader = inject(shader.vertexShader, '#include <common>', 'attribute vec4 aImp;\nuniform vec2 uImpTile;');
      // crown-bent normal: ny depends on the variant's crown height (aImp.z, fraction of the card)
      shader.vertexShader = inject(shader.vertexShader, '#include <beginnormal_vertex>', 'objectNormal = normalize(vec3(objectNormal.x, (position.y - aImp.z) / 0.4 + 0.35, objectNormal.z));');
      shader.vertexShader = inject(shader.vertexShader, '#include <uv_vertex>', '#ifdef USE_MAP\n vMapUv = aImp.xy + uv * uImpTile;\n#endif');
    });
    this.mats.impostor = mat;
    const geo = this._impostorGeometry();
    const cap = 256;
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(16 * cap), 16);
    attr.setUsage(THREE.DynamicDrawUsage);
    const imp = new THREE.InstancedBufferAttribute(new Float32Array(4 * cap), 4);
    imp.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aImp', imp);
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix = attr;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'treeImpostors';
    this.group.add(mesh);
    const slot = (this._impSlot = { attr, imp, meshes: [mesh], cap, count: 0, shared: true });
    for (const rec of list) rec.impostor = slot;
  }

  /** Per-variant cross card in tree space (atlas uvs, crown-bent normals) for the batched impostors. */
  _impostorGeometryFor(I) {
    const pos = [], nrm = [], uv = [], idx = [];
    const half = I.size / 2;
    const cy = I.crownY;
    const N = 3;
    for (let q = 0; q < 2; q++) {
      const ang = q * (Math.PI / 2);
      const ax = Math.cos(ang), az = Math.sin(ang);
      const base = pos.length / 3;
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          const fx = i / N, fy = j / N;
          const lx = (fx - 0.5) * I.size;
          const y = I.y0 + fy * I.size;
          const x = ax * lx, z = az * lx;
          pos.push(x, y, z);
          let nx = x / half, ny = (y - cy) / (half * 0.8) + 0.35, nz = z / half;
          nx += -az * 0.6;
          nz += ax * 0.6;
          const l = Math.hypot(nx, ny, nz) || 1;
          nrm.push(nx / l, ny / l, nz / l);
          uv.push((q ? I.su0 : I.u0) + I.tw * fx, (q ? I.sv0 : I.v0) + I.th * fy);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  /** Unit cross card (two quads, 3x3 cells): x,z in [-0.5, 0.5], y in [0, 1], uv 0..1 per card. */
  _impostorGeometry() {
    const pos = [], nrm = [], uv = [], idx = [];
    const N = 3;
    for (let q = 0; q < 2; q++) {
      const ang = q * (Math.PI / 2);
      const ax = Math.cos(ang), az = Math.sin(ang);
      const base = pos.length / 3;
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          const fx = i / N, fy = j / N;
          const lx = fx - 0.5;
          const x = ax * lx, z = az * lx;
          pos.push(x, fy, z);
          // horizontal part of the crown-bent normal (+ card-facing component); y is set in the shader
          nrm.push(2 * x - az * 0.6, 0, 2 * z + ax * 0.6);
          uv.push(fx, fy);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  // ---------------------------------------------------------------------------------
  // scatter
  // ---------------------------------------------------------------------------------
  _blocked(x, z, r) {
    for (const c of this._clear) {
      const dx = x - c.x, dz = z - c.z;
      const rr = c.r + r;
      if (dx * dx + dz * dz < rr * rr) return c;
    }
    return null;
  }

  /**
   * Openings in the roadside canopy (~10 % of the road, one side or both) where moonlight and
   * the dawn shafts come through; the tunnel of trees closes again in between.
   */
  _canopyGap(sp, s, side) {
    const g = this.noise.noise2D(s / 70 + sp.id.length * 13.7, side * 3.1);
    const both = this.noise.noise2D(s / 110 + 40, sp.id.length);
    return g > 0.56 || both > 0.72;
  }

  _water(x, z) {
    const T = this.world.terrain;
    let d = 1e9;
    if (T.creek) {
      const b = T.creek.net._nearest(x, z, 24, null);
      if (b) d = b.d - T.creek.bedHalf;
    }
    for (const p of T.ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r * 0.75);
    return d;
  }

  /**
   * Plant one instance. o: {y, dy, lean, tiltX, tiltZ, sy, ground:'road', clear, push}.
   * o.clear applies the road clearance (CLEAR_*): undergrowth is thinned near the road, nothing
   * low reaches into the 1.5 m strip beyond the asphalt edge and nothing below 4.5 m hangs over
   * the asphalt; a tree that would is turned (yaw tries), pushed back (o.push metres) or dropped.
   * Returns the planted position {x, z} or null.
   */
  _place(name, variantIdx, x, z, yaw, scale, rng, o = {}) {
    const recs = this.byName[name];
    if (!recs) return null;
    let rec = recs[variantIdx % recs.length];
    const rnd = rng();
    const T = this.world.terrain;
    if (o.clear && T.nearestRoad) {
      const nr = T.nearestRoad(x, z);
      if (nr.sp && nr.exact) {
        const e = nr.e, side = nr.side, hr = nr.hr, tg = nr.sp.tangents[nr.i];
        if (UNDERGROWTH.has(name)) {
          if (e < CLEAR_THIN_E && rng() < CLEAR_THIN) return null; // thinner undergrowth near the road
          if (name === 'grass' && e < CLEAR_KNEE_E) {
            // knee-high grass on the shoulders: short looks only, cut down
            const lk = SPECIES.grass.looks;
            if (lk[(variantIdx % recs.length) % lk.length] === 1) rec = recs[variantIdx % 3 ? 0 : 1];
            o = { ...o, sy: Math.min(o.sy ?? 1, 0.75) };
          }
        }
        // short tufts only have to stay out of the clear strip themselves (they cannot reach the road)
        const tuft = name === 'grass' && e >= CLEAR_STRIP + 0.4 * scale && e < CLEAR_KNEE_E;
        const prof = this._profile(rec);
        if (!tuft && e < prof.reach * scale * 1.2 + CLEAR_STRIP + 0.5) {
          const theta = Math.atan2(-side * tg.x, side * tg.z);
          const dh = prof.tall ? (o.y ?? T.sample(x, z)) + (o.dy ?? 0) - hr : 0;
          const a = o.lean?.a ?? 0;
          let ok = false;
          for (let t = 0; t < (o.turn === false ? 1 : 4) && !ok; t++) {
            const yw = yaw + t * (Math.PI / 2);
            const need = this._clearNeed(prof, scale, o.sy ?? 1, yw, theta, a, dh);
            if (e >= need && (!prof.tall || this._clearOther(prof, scale, o.sy ?? 1, yw, a, dh, x, z, hr))) {
              yaw = yw;
              ok = true;
            } else if (o.push && need - e <= o.push) {
              // move it back from the road just enough
              const d = need - e + 0.2;
              x -= ((side * tg.z) * d);
              z -= ((-side * tg.x) * d);
              yaw = yw;
              ok = true;
            }
          }
          if (!ok) return null;
        }
      }
    }
    // the height (and so the matrix) waits until the terrain tile under it is built
    if (o.y == null && T.isPending?.(x, z)) {
      const k = T.tileKeyAt(x, z);
      let l = this._deferred.get(k);
      if (!l) this._deferred.set(k, (l = []));
      l.push([rec, x, z, yaw, scale, rnd, o]);
      return { x, z };
    }
    this._emit(rec, x, z, yaw, scale, rnd, o);
    return { x, z };
  }

  /**
   * Lowest geometry per (direction sector, radius ring) of a variant, every LOD: what could
   * reach over the road. -> {cells: Float32Array [sectorAngle, outerRadius, minY]..., reach, tall}
   */
  _profile(rec) {
    if (rec._prof) return rec._prof;
    const NS = 8, BIN = 0.5, NB = 90;
    const ymin = new Float32Array(NS * NB).fill(Infinity);
    let reach = 0, top = 0;
    for (const parts of rec.built.lods) {
      for (const geo of Object.values(parts)) {
        const pa = geo?.attributes?.position;
        if (!pa) continue;
        for (let i = 0; i < pa.count; i++) {
          const px = pa.getX(i), py = pa.getY(i), pz = pa.getZ(i);
          const r = Math.hypot(px, pz);
          const b = Math.min(NB - 1, Math.floor(r / BIN));
          let ang = Math.atan2(pz, px);
          if (ang < 0) ang += Math.PI * 2;
          const sct = Math.min(NS - 1, Math.floor(ang / ((Math.PI * 2) / NS)));
          const k = sct * NB + b;
          if (py < ymin[k]) ymin[k] = py;
          if (r > reach) reach = r;
          if (py > top) top = py;
        }
      }
    }
    const cells = [];
    for (let sct = 0; sct < NS; sct++) for (let b = 0; b < NB; b++) {
      const y = ymin[sct * NB + b];
      if (y < CLEAR_HEIGHT / 0.5) cells.push((sct + 0.5) * ((Math.PI * 2) / NS), (b + 1) * BIN, y);
    }
    rec._prof = { cells: Float32Array.from(cells), reach, tall: top > 2.2, half: Math.PI / NS };
    return rec._prof;
  }

  /**
   * Junctions, the fork and hairpins: the low parts of a crown must not reach ANY road (not just
   * the nearest one). Checks the profile's low cells at their world positions.
   */
  _clearOther(prof, sc, sy, yaw, lean, dh, x, z, hr) {
    const c = prof.cells, road = this.world.road;
    const hw = W.halfWidth;
    const out = this._nb || (this._nb = { sp: null, i: 0, t: 0, d: 0 });
    for (let i = 0; i < c.length; i += 3) {
      const y = c[i + 2] * sc * sy;
      const h = y + dh - c[i + 1] * sc * lean * 1.2;
      if (h >= CLEAR_HEIGHT) continue;
      const wa = c[i] - yaw; // world angle of the cell
      const r = c[i + 1] * sc + Math.max(0, y) * lean;
      const px = x + Math.cos(wa) * r, pz = z + Math.sin(wa) * r;
      const lim = hw + (h < CLEAR_LOW ? CLEAR_STRIP : 0) + 0.6;
      const b = road._nearest(px, pz, lim, null, out);
      if (b && b.d < lim) return false;
    }
    return true;
  }

  /**
   * Yaw for a hero tree (makeSingle, already scaled) at (x, z), base height y, that keeps its
   * low limbs off the road where possible (the best of 12 turns otherwise).
   */
  clearYaw(built, x, z, y, seed = 0) {
    const T = this.world.terrain;
    const nr = T?.nearestRoad?.(x, z);
    if (!nr || !nr.sp || !nr.exact) return seed;
    const e = nr.e, side = nr.side, tg = nr.sp.tangents[nr.i], hr = nr.hr;
    const prof = this._profile({ built });
    const theta = Math.atan2(-side * tg.x, side * tg.z);
    let best = seed, bestNeed = Infinity;
    for (let t = 0; t < 12; t++) {
      const yw = seed + (t * Math.PI) / 6;
      const need = this._clearNeed(prof, 1, 1, yw, theta, 0, y - hr);
      if (need <= e) return yw;
      if (need < bestNeed) {
        bestNeed = need;
        best = yw;
      }
    }
    return best;
  }

  /** Minimum asphalt-edge distance for this instance to keep the road clear (see _place). */
  _clearNeed(prof, sc, sy, yaw, theta, lean, dh) {
    const c = prof.cells, half = prof.half;
    let need = 0;
    for (let i = 0; i < c.length; i += 3) {
      const y = c[i + 2] * sc * sy;
      let d = c[i] - yaw - theta;
      d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      d = Math.max(0, d - half);
      if (d >= Math.PI / 2) continue;
      // leaning toward the road also lowers the crown edge on that side
      const h = y + dh - c[i + 1] * sc * Math.cos(d) * lean * 1.2;
      if (h >= CLEAR_HEIGHT) continue;
      // margin for road curvature toward the crown and the lean's arc
      const reach = c[i + 1] * sc * Math.cos(d) + Math.max(0, y) * lean * 1.8 + 0.9 + c[i + 1] * sc * 0.08;
      const n = h < CLEAR_LOW ? reach + CLEAR_STRIP : reach;
      if (n > need) need = n;
    }
    return need;
  }

  _emit(rec, x, z, yaw, scale, rnd, o) {
    const T = this.world.terrain;
    const hc = o.y ?? (o.ground === 'road' ? this.world.getHeight(x, z) : T.sample(x, z));
    let y = hc + (o.dy ?? 0);
    let tilt = false;
    const fit = o.y == null ? rec.fit : null;
    if (fit === 'sink') {
      // lowest ground under the footprint: no edge left hanging over a slope; big ones sink deeper
      const r = Math.max(0.12, rec.foot * scale);
      let hm = hc;
      for (let k = 0; k < 6; k++) {
        const a = yaw + k * 1.0471976;
        hm = Math.min(hm, T.sample(x + Math.cos(a) * r, z + Math.sin(a) * r));
      }
      y = hm + (o.dy ?? 0) - rec.sink * Math.max(0, scale - 0.45);
    } else if (fit === 'tilt') {
      // lie on the local ground plane (central differences over the footprint)
      const d = Math.max(0.2, rec.foot * scale);
      const h0 = T.sample(x - d, z), h1 = T.sample(x + d, z), h2 = T.sample(x, z - d), h3 = T.sample(x, z + d);
      let gx = (h1 - h0) / (2 * d), gz = (h3 - h2) / (2 * d);
      const g = Math.hypot(gx, gz);
      const mg = rec.maxG;
      if (g > mg) {
        gx *= mg / g;
        gz *= mg / g;
      }
      if (g > 0.02) {
        _fq.setFromUnitVectors(_UP, _fn.set(-gx, 1, -gz).normalize());
        tilt = true;
      }
      // a hollow (ditch) under the middle: settle into it a little rather than bridge it
      y = Math.min(hc, (h0 + h1 + h2 + h3) * 0.25 + (o.ground === 'road' ? hc - T.sample(x, z) : 0)) + (o.dy ?? 0) - 0.008;
    }
    const m = _pm;
    const q = _pq.setFromEuler(_pe.set(o.tiltX ?? 0, yaw, o.tiltZ ?? 0, 'YXZ'));
    if (o.lean) {
      // lean toward (lx, lz) by angle: rotate about the horizontal axis perpendicular to it
      const ax = _pa.set(o.lean.z, 0, -o.lean.x).normalize();
      q.premultiply(_pq2.setFromAxisAngle(ax, o.lean.a));
    }
    if (tilt) q.premultiply(_fq);
    m.compose(_pp.set(x, y, z), q, _ps.set(scale, scale * (o.sy ?? 1), scale));
    // growable per-variant instance arrays + spatial cells
    let n = rec.n || 0;
    if (!rec.x || n >= rec.x.length) {
      const cap = Math.max(64, (rec.x?.length || 0) * 2);
      const grow = (src, k) => {
        const d = new Float32Array(cap * k);
        if (src) d.set(src);
        return d;
      };
      rec.x = grow(rec.x, 1);
      rec.y = grow(rec.y, 1);
      rec.z = grow(rec.z, 1);
      rec.rnd = grow(rec.rnd, 1);
      rec.m = grow(rec.m, 16);
    }
    rec.x[n] = x;
    rec.y[n] = y;
    rec.z[n] = z;
    rec.rnd[n] = rnd;
    rec.m.set(m.elements, n * 16);
    rec.n = n + 1;
    const ck = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    let c = this.cells.get(ck);
    if (!c) this.cells.set(ck, (c = { v: [], i: [], nv: [], ni: [] }));
    // near-only kinds (ground cover, rocks, road-edge litter...) in their own list: far cells skip it
    if (rec.rule.cull != null) {
      c.nv.push(rec.index);
      c.ni.push(n);
    } else {
      c.v.push(rec.index);
      c.i.push(n);
    }
    this.totalInstances++;
    const R = (this.world.drawDistance ?? 150) + 2 * CELL;
    if (Math.abs(x - this._last.x) < R && Math.abs(z - this._last.z) < R) this._dirty = true;
  }

  /** Plant whatever waited for a terrain tile that turned out to have no ground (outside the corridor). */
  flushTile(tx, tz) {
    const key = this.world.terrain._tileKey(tx, tz);
    this._scattered.add(key);
    const wait = this._deferred.get(key);
    if (!wait) return;
    this._deferred.delete(key);
    for (const a of wait) this._emit(...a);
  }

  /** Clearings, scatter context and the road-following layers (reach trees, vine curtains). */
  _scatterSetup() {
    const world = this.world, T = world.terrain, road = world.road;
    const rng = makeRng(31337);
    const nz = this.noise;
    const lm = world.landmarks;
    // clearings: landmarks + elephant trail + market tracks + sacred trees
    // the garage forecourt / entrance and the shrine fork get the road-edge clearance as well
    const WIDE = new Set(['garage', 'shrineMaRuay', 'shrineNose']);
    this._clear = (world.plan?.clearings || []).map((c) => ({ ...c, r: c.r + (WIDE.has(c.key) ? CLEAR_STRIP : 0) }));
    const strip = (key, halfW, len, stepLen = 3) => {
      const L = lm[key];
      if (!L) return;
      const sp = road.get(L.roadRef.id);
      for (const side of [-1, 1]) {
        for (let d = W.halfWidth + 1; d < len; d += stepLen) {
          const p = sp.pointAt(L.roadRef.s + Math.sin(d * 0.07) * 2, side * d);
          this._clear.push({ x: p.x, z: p.z, r: halfW, soft: true });
        }
      }
    };
    strip('elephantCrossing', 3.6, 40);
    strip('marketLamp', 2.6, 32);
    const banana = lm.bananaGrove;
    const groveP = banana ? road.get(banana.roadRef.id).pointAt(banana.roadRef.s, -12) : null;
    const nearLm = (x, z, keys, r) => keys.some((k) => lm[k] && Math.hypot(lm[k].pos.x - x, lm[k].pos.z - z) < r);
    const palmKeys = ['garage', 'noodleShop', 'humanVillageStop', 'forestTemple', 'marketLamp', 'busStop'];
    this._sc = { groveP, nearLm, palmKeys };
    this._deferred = new Map();
    this._scattered = new Set();
    this.totalInstances = 0;

    // ---------------- roadside reach trees: slender forked trees arching over the road ----------
    for (const sp of road.splines.values()) {
      for (let s = 6 + rng() * 6; s < sp.length - 6; s += 6 + rng() * 7) {
        for (const side of [-1, 1]) {
          if (rng() > 0.72) continue;
          if (this._canopyGap(sp, s, side)) continue;
          const e = 2.5 + rng() * 4.5;
          const p = sp.pointAt(s, side * (W.halfWidth + e));
          const nr = T.nearestRoad(p.x, p.z);
          if (!nr.sp || nr.e < 2.2) continue;
          if (this._blocked(p.x, p.z, 2.2) || this._water(p.x, p.z) < 2) continue;
          const tg = sp.tangents[Math.min(sp.points.length - 1, Math.max(0, Math.round(s)))];
          const tx = side * tg.z, tz = -side * tg.x; // toward the road
          const yaw = Math.atan2(-tz, tx) + (rng() - 0.5) * 0.8;
          // the crown still arches over the road, but above the clearance height (pushed back if needed)
          const at = this._place('reachTree', Math.floor(rng() * 5), p.x, p.z, yaw, 0.78 + rng() * 0.4, rng, { dy: -0.05, lean: { x: tx, z: tz, a: 0.03 + rng() * 0.1 }, clear: true, push: 4, turn: false });
          if (!at) continue;
          if (e < 5.2 && rng() < 0.75) {
            if (this.ph.roots.length && rng() < 0.12) this._place('ph_roots', 0, at.x, at.z, rng() * 6.28, 0.9 + rng() * 0.3, rng, { dy: -0.05 });
            else this._place('roots', Math.floor(rng() * 3), at.x, at.z, yaw + (rng() - 0.5) * 0.5, 0.8 + rng() * 0.4, rng, { dy: 0 });
          }
          this.colliders.push({ x: at.x, z: at.z, r: 0.4 });
        }
      }
    }

    this._scatterRoadEdge();

    // vine curtains: their own sequence (the per-tile layers draw from per-tile generators)
    {
      const rng = makeRng(31337 * 7 + 11);
      // ---------------- vine curtains over the road edges (under overhanging crowns) ----------
      for (const sp of road.splines.values()) {
        for (let s = 6; s < sp.length - 6; s += 7 + rng() * 12) {
          if (rng() < 0.6) continue;
          const side = rng() < 0.5 ? -1 : 1;
          const lat = side * (W.halfWidth + 0.6 + rng() * 2.2);
          const p = sp.pointAt(s, lat);
          if (this._blocked(p.x, p.z, 1.5)) continue;
          const top = sp.heightAt(s) + 6.5 + rng() * 4;
          // over the asphalt and the 1.5 m strip beside it the lowest strand stays above 4.5 m
          const len = 2.8; // curtain extent
          const maxDrop = top - (sp.heightAt(s) + (Math.abs(lat) < W.halfWidth + CLEAR_STRIP + 2 ? CLEAR_HEIGHT : 1.2));
          const sc = Math.min(1.15, maxDrop / len);
          if (sc < 0.6) continue;
          this._place('vine', Math.floor(rng() * 3), p.x, p.z, rng() * 6.28, sc, rng, { y: top });
        }
      }
    }
  }

  /**
   * Near-field detail where the asphalt meets the shoulder: chips of broken asphalt on the
   * crumbled lip, gravel and pebbles, drifts of fallen leaves, dead twigs (both edges of every road).
   */
  _scatterRoadEdge() {
    const world = this.world, T = world.terrain, road = world.road;
    if (!this.byName.edgeGravel || !world.getHeight) return;
    const rng = makeRng(424242);
    const hw = W.halfWidth;
    const creek = T.creek;
    for (const sp of road.splines.values()) {
      for (const side of [-1, 1]) {
        for (let s = 2 + rng() * 2; s < sp.length - 2; s += 0.8 + rng() * 1.2) {
          if (creek && sp.id === 'main' && Math.abs(s - creek.sB) < (T.bridgeLen || 26) / 2 + 3) continue;
          const r = rng();
          let name, lat, sc;
          if (r < 0.06) {
            name = 'edgeChips';
            lat = hw - 0.12 + rng() * 0.45;
            sc = 0.8 + rng() * 0.5;
          } else if (r < 0.42) {
            name = 'edgeGravel';
            lat = hw + 0.05 + rng() * 0.9;
            sc = 0.7 + rng() * 0.6;
          } else if (r < 0.85) {
            name = 'edgeLitter';
            // most of it drifts against the edge, some lies out on the tarmac
            const q = rng();
            lat = q < 0.12 ? rng() * (hw - 0.6) : q < 0.45 ? hw - 0.9 + rng() * 0.8 : hw + 0.1 + rng() * 1.3;
            sc = 0.8 + rng() * 0.5;
          } else {
            name = 'edgeTwigs';
            lat = hw + 0.3 + rng() * 1.3;
            sc = 0.8 + rng() * 0.5;
          }
          const v = Math.floor(rng() * 4);
          const yaw = rng() * Math.PI * 2;
          const p = sp.pointAt(s, side * lat);
          // never inside another road (junction mouths, the fork), on pads or in water
          const nr = T.nearestRoad(p.x, p.z);
          if (!nr.sp || nr.e < -0.45) continue;
          const blk = this._blocked(p.x, p.z, 0.2);
          if (blk && !blk.soft) continue;
          if (this._water(p.x, p.z) < 0.5) continue;
          this._place(name, v, p.x, p.z, yaw, sc, rng, { ground: 'road', dy: name === 'edgeChips' ? -0.006 : 0 });
        }
      }
    }
  }

  /**
   * Scatter the tree / understory / ground-cover layers of one built terrain tile (own seeded
   * generator, so tiles can be planted in any order) and plant everything that was waiting for
   * this tile's ground height.
   */
  scatterTile(tile) {
    const key = this.world.terrain._tileKey(tile.x, tile.z);
    if (this._scattered.has(key)) return;
    this._scattered.add(key);
    const world = this.world, T = world.terrain;
    const nz = this.noise;
    const { groveP, nearLm, palmKeys } = this._sc;
    const corridor = W.corridor - 4;
    // dark-wood pockets: stretches where the forest closes in (denser trees and undergrowth, dead
    // trees standing out of the mist as silhouettes further back)
    const darkAt = (x, z) => smoothstep(0.58, 0.82, nz.noise2D(x / 150 + 903, z / 150 - 517) * 0.5 + 0.5);
    const rng = makeRng((31337 + Math.imul(Math.round(tile.x / W.terrainTile) + 4096, 73856093) + Math.imul(Math.round(tile.z / W.terrainTile) + 4096, 19349663)) >>> 0);
    {
      const tx0 = tile.x, tz0 = tile.z, TS = W.terrainTile;
      // ---------------- big trees: 8.5 m grid -----------------------------------------
      for (let gz = tz0 + 4.25; gz < tz0 + TS; gz += 8.5) {
        for (let gx = tx0 + 4.25; gx < tx0 + TS; gx += 8.5) {
          const x = gx + (rng() - 0.5) * 5, z = gz + (rng() - 0.5) * 5;
          if (T._coarseDist(x, z) > corridor) continue;
          const nr = T.nearestRoad(x, z);
          if (!nr.sp || nr.e < 4.6 || nr.e > corridor - W.halfWidth) continue;
          const zone = nz.noise2D(x / 90, z / 90) * 0.5 + 0.5;
          const dk = darkAt(x, z);
          if (rng() > (nr.e < 30 ? 0.68 : 0.5) + 0.4 * zone + 0.35 * dk) continue;
          if (nr.exact && nr.e < 15 && this._canopyGap(nr.sp, nr.s, nr.side)) continue;
          if (this._blocked(x, z, 4) || this._water(x, z) < 3) continue;
          const near = nr.e < 14;
          const w = {
            reachTree: near ? 1.1 : 0.55,
            rainTree: near ? 1.2 : nr.e < 32 ? 0.8 : 0.35,
            dipterocarp: 0.9,
            teak: near ? 0.55 : 0.8,
            kapok: 0.3,
            banyan: 0.2,
            palm: 0.12,
            deadTree: 0.07 + (nr.e > 22 ? 0.9 * dk : 0), // bare silhouettes in the dark pockets
            understory: 0.35 + 0.5 * dk,
          };
          const name = pickW(rng, w);
          const v = name === 'palm' ? [0, 2, 3, 2][Math.floor(rng() * 4)] : Math.floor(rng() * 12);
          const sc = name === 'understory' ? 1.3 + rng() * 0.4 : name === 'reachTree' ? 0.9 + rng() * 0.45 : 0.85 + rng() * 0.32;
          // trees at the road edge lean into the light gap over the asphalt
          let lean = null;
          if (nr.exact && nr.e < 16) {
            const tg = nr.sp.tangents[nr.i];
            const a = (name === 'dipterocarp' ? 0.05 : 0.1) + rng() * (name === 'dipterocarp' ? 0.07 : 0.16);
            lean = { x: -nr.side * -tg.z, z: -nr.side * tg.x, a: a * (1 - nr.e / 18) };
          }
          const e0 = nr.e;
          const at = this._place(name, v, x, z, rng() * Math.PI * 2, sc, rng, { dy: -0.05, lean, clear: true });
          if (at && e0 < 16) this.colliders.push({ x, z, r: name === 'dipterocarp' ? 1.2 : name === 'banyan' ? 1.6 : 0.9 });
        }
      }
      // ---------------- mid layer: 4.2 m grid -----------------------------------------
      for (let gz = tz0 + 2.1; gz < tz0 + TS; gz += 4.2) {
        for (let gx = tx0 + 2.1; gx < tx0 + TS; gx += 4.2) {
          const x = gx + (rng() - 0.5) * 3, z = gz + (rng() - 0.5) * 3;
          if (T._coarseDist(x, z) > 60) continue;
          const nr = T.nearestRoad(x, z);
          if (!nr.sp || nr.e < 1.7 || nr.e > 56) continue;
          const wat = this._water(x, z);
          if (wat < 0.6) continue;
          const blk = this._blocked(x, z, 1.2);
          if (blk && !blk.soft) continue;
          const zb = nz.noise2D(x / 70 + 40, z / 70);
          const zbn = nz.noise2D(x / 55 - 20, z / 55 + 7);
          const inGrove = groveP && Math.hypot(x - groveP.x, z - groveP.z) < 46;
          const r = rng();
          if (blk) {
            if (r < 0.08) this._place('rock', Math.floor(rng() * 4), x, z, rng() * 6.28, 0.4 + rng() * 0.5, rng, { dy: -0.15 });
            continue;
          }
          if (inGrove && r < 0.78 && nr.e > 2.6) {
            // clumps of 1-4 stems (mother plant + suckers), all leaning a little apart
            const nc = 1 + Math.floor(rng() * 3.5);
            for (let c = 0; c < nc; c++) {
              const a = rng() * 6.28, d = c ? 0.5 + rng() * 0.9 : 0;
              this._place('banana', Math.floor(rng() * 4), x + Math.cos(a) * d, z + Math.sin(a) * d, rng() * 6.28, (c ? 0.55 + rng() * 0.35 : 0.95 + rng() * 0.45), rng, { lean: { x: Math.cos(a), z: Math.sin(a), a: c ? 0.08 + rng() * 0.12 : 0.03 }, clear: true });
            }
            continue;
          }
          if (zb > 0.35 && r < (nr.e < 9 ? 0.16 : 0.4) && nr.e > 2.6) {
            this._place('bamboo', Math.floor(rng() * 3), x, z, rng() * 6.28, 0.85 + rng() * 0.35, rng, { dy: -0.1, clear: true });
            continue;
          }
          if (zbn > 0.5 && r < 0.35 && nr.e > 2.6) {
            this._place('banana', Math.floor(rng() * 4), x, z, rng() * 6.28, 0.8 + rng() * 0.4, rng, { clear: true });
            if (rng() < 0.5) this._place('banana', Math.floor(rng() * 4), x + 0.7, z - 0.4, rng() * 6.28, 0.55 + rng() * 0.3, rng, { lean: { x: 1, z: -0.5, a: 0.12 }, clear: true });
            continue;
          }
          if ((wat < 14 || zb < -0.55) && r < 0.2 && nr.e > 3.6) { // fronds must not hang into the lane
            this._place('treeFern', Math.floor(rng() * 2), x, z, rng() * 6.28, 0.85 + rng() * 0.35, rng, { clear: true });
            continue;
          }
          if (r < (nearLm(x, z, palmKeys, 26) ? 0.12 : 0.012) && nr.e > 2.2) {
            this._place('palm', Math.floor(rng() * 4), x, z, rng() * 6.28, 0.85 + rng() * 0.3, rng, { clear: true });
            continue;
          }
          if (r < 0.06 + (nr.e < 9 ? 0.04 : 0)) {
            if (this.ph.rocks.length && rng() < 0.6) this._place('ph_rocks', Math.floor(rng() * 6), x, z, rng() * 6.28, 0.7 + rng() * 0.8, rng, { dy: -0.08 });
            else this._place('rock', Math.floor(rng() * 4), x, z, rng() * 6.28, 0.4 + rng() * 0.9, rng, { dy: -0.2 });
            continue;
          }
          if (r < 0.072 && this.ph.stumps.length && nr.e > 2.4) {
            this._place('ph_stumps', Math.floor(rng() * 2), x, z, rng() * 6.28, 0.8 + rng() * 0.5, rng, { dy: -0.06 });
            continue;
          }
          if (r < 0.085 && nr.e > 4) {
            this._place('log', Math.floor(rng() * 2), x, z, rng() * 6.28, 0.8 + rng() * 0.4, rng, { dy: -0.1 });
            continue;
          }
          if (r < (nr.e < 16 ? 0.6 : 0.5) + 0.3 * darkAt(x, z) && nr.e > 2.8) {
            let lean = null;
            if (nr.exact && nr.e < 9) {
              const tg = nr.sp.tangents[nr.i];
              lean = { x: nr.side * tg.z, z: -nr.side * tg.x, a: 0.12 + rng() * 0.2 };
            }
            this._place('understory', Math.floor(rng() * 4), x, z, rng() * 6.28, 0.75 + rng() * 0.5, rng, { lean, clear: true });
            continue;
          }
        }
      }
      // ---------------- ground cover: 1.25 m grid, in layers and colonies ---------------
      // Layers by distance from the asphalt: a low verge (grass, small ferns), a mid layer (ferns,
      // shrubs, wild ginger, elephant ears) and a taller, denser back layer that closes the view.
      // Every species grows in its own noise-field colonies (fern drifts, grass in light gaps,
      // shrub thickets, ginger stands) instead of a salt-and-pepper mix, with per-plant size,
      // squash and tilt so no two neighbours repeat.
      const nzS = (a, b, f) => nz.noise2D(a / f, b / f) * 0.5 + 0.5;
      for (let gz = tz0 + 0.625; gz < tz0 + TS; gz += 1.25) {
        for (let gx = tx0 + 0.625; gx < tx0 + TS; gx += 1.25) {
          const x = gx + (rng() - 0.5) * 1.0, z = gz + (rng() - 0.5) * 1.0;
          if (T._coarseDist(x, z) > 40) continue;
          const nr = T.nearestRoad(x, z);
          if (!nr.sp || nr.e < 0.3) continue;
          const e = nr.e;
          if (e > 34) continue;
          const wat = this._water(x, z);
          if (wat < -0.5) continue;
          const blk = this._blocked(x, z, 0.3);
          const r = rng();
          const dens = 0.75 + 0.5 * nzS(x, z, 18);
          // colony fields (0..1)
          const cF = nzS(x + 311, z - 97, 9), cG = nzS(x - 731, z + 177, 7), cS = nzS(x + 557, z + 291, 13), cK = nzS(x - 171, z - 411, 11);
          let pg, pf, ps, pk, pe;
          if (e < 1.3) {
            pg = 0.3; pf = 0.02; ps = 0; pk = 0; pe = 0;
          } else if (e < 6.5) {
            pg = e < 4.2 ? 0.62 : 0.4; pf = 0.2; ps = 0.12; pk = 0.05; pe = 0.04;
          } else if (e < 14) {
            pg = 0.1; pf = 0.26; ps = 0.2; pk = 0.1; pe = 0.04;
          } else {
            pg = 0.03; pf = 0.18; ps = 0.2; pk = 0.1; pe = 0.03;
          }
          pg *= 0.35 + 1.3 * cG;
          pf *= 0.3 + 1.4 * cF;
          ps *= 0.25 + 1.5 * cS;
          pk *= Math.max(0, cK - 0.42) * 3.4;
          {
            // dark-wood pockets: thicker layers off the verge (the road clearance still applies)
            const dk = darkAt(x, z) * smoothstep(5, 9, e);
            pf *= 1 + dk * 1.1;
            ps *= 1 + dk * 1.6;
            pk *= 1 + dk * 1.4;
          }
          if (e > 1.6 && e < 24) pf *= 1.25;
          if (wat < 6) {
            pe += 0.2;
            pf += 0.1;
          }
          if (blk) {
            if (!blk.soft) continue;
            pf *= 0.3;
            ps = 0;
            pk = 0;
            pe *= 0.3;
            pg *= 1.2;
          }
          const k = r / dens;
          const yaw = rng() * 6.28;
          const back = e > 14 ? 1 : e > 6.5 ? 0.5 : 0; // the back layer grows taller
          const vary = { sy: 0.85 + rng() * 0.35, tiltX: (rng() - 0.5) * 0.14, tiltZ: (rng() - 0.5) * 0.14, clear: true };
          const v = Math.floor(rng() * 60);
          // the floor itself: creeper mats, drifts of dead leaves, stones and roots (own rolls: they lie
          // under and between the plants). Banks get the most: nothing there stays a smooth slope.
          if (e < 30) {
            const g = e < 22 ? Math.hypot(T.sample(x + 0.7, z) - T.sample(x - 0.7, z), T.sample(x, z + 0.7) - T.sample(x, z - 0.7)) / 1.4 : 0;
            const bank = smoothstep(0.18, 0.6, g), r2 = rng(), r3 = rng(), cM = nzS(x + 77, z + 903, 8);
            if (!blk || blk.soft || bank > 0.45) {
              if (bank > 0.3 && e > 1.5) {
                // cut banks: creepers hang down the face from every ledge, a second layer of mats between them
                const dx = T.sample(x - 0.7, z) - T.sample(x + 0.7, z), dz = T.sample(x, z - 0.7) - T.sample(x, z + 0.7);
                if (rng() < 0.42 * bank) this._place('mat', 6 + (v & 1), x, z, Math.atan2(-dz, dx) + (rng() - 0.5) * 0.4, 0.8 + rng() * 0.4, rng, { dy: 0.02 });
                if (rng() < 0.55 * bank) this._place('mat', v % 5, x + rng() - 0.5, z + rng() - 0.5, rng() * 6.28, 0.7 + rng() * 0.4, rng, { dy: -0.03 });
              }
              if (e < 1.7) {
                if (r2 < 0.1) this._place('mat', 2 + 3 * (v & 1), x, z, rng() * 6.28, 0.55 + rng() * 0.3, rng, { dy: -0.03 });
              } else if (r2 < (0.1 + 0.42 * cM + 0.5 * bank) * (e > 16 ? 0.6 : 1)) this._place('mat', e < 3 ? 2 + 3 * (v & 1) : rng() < 0.62 ? 3 * (v & 1) : 1 + 3 * (v & 1), x, z, rng() * 6.28, 0.75 + rng() * 0.45, rng, { dy: -0.05 });
              if (r3 < (e < 1.6 ? 0.2 : 0.24 - 0.1 * bank)) this._place('litter', v, x, z, rng() * 6.28, 0.7 + rng() * 0.5, rng);
              else if (r3 > 0.985 - 0.06 * bank && e > 1.8 && this.ph.rocks.length) this._place('ph_rocks', v, x, z, rng() * 6.28, 0.16 + 0.34 * rng() * rng() + 0.25 * bank * rng(), rng, { dy: -0.02 });
              else if (bank > 0.4 && r3 > 0.9 && e < 16) this._place('roots', v, x, z, rng() * 6.28, 0.5 + rng() * 0.4, rng, { dy: 0.02 });
            }
          }
          if (k < pg) this._place('grass', v, x, z, yaw, 0.8 + rng() * 0.5, rng, { ...vary, tiltX: (rng() - 0.5) * 0.2 });
          else if (k < pg + pf) this._place('fern', v, x, z, yaw, (0.65 + rng() * 0.5) * (0.9 + cF * 0.25) * (1 + back * 0.2), rng, vary);
          else if (k < pg + pf + ps) this._place('shrub', v, x, z, yaw, (0.75 + rng() * 0.5) * (1 + back * 0.25), rng, vary);
          else if (k < pg + pf + ps + pk) this._place('ginger', v, x, z, yaw, (0.75 + rng() * 0.45) * (1 + back * 0.15), rng, vary);
          else if (k < pg + pf + ps + pk + pe) this._place('elephantEar', v, x, z, yaw, 0.8 + rng() * 0.5, rng, vary);
        }
      }
    }
    const wait = this._deferred.get(key);
    if (wait) {
      this._deferred.delete(key);
      for (const a of wait) this._emit(...a);
    }
    if (this.colliders.length > this._collidersSent) this._flushColliders();
  }

  /** Hand new trunk colliders to the sink (Placement registers them with core/colliders). */
  _flushColliders() {
    if (!this.onColliders) return;
    const list = this.colliders.slice(this._collidersSent);
    this._collidersSent = this.colliders.length;
    this.onColliders(list);
  }


  // ---------------------------------------------------------------------------------
  // per-frame selection
  // ---------------------------------------------------------------------------------
  _ensure(slot, n) {
    if (n <= slot.cap) return;
    let cap = slot.cap;
    while (cap < n) cap *= 2;
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(16 * cap), 16);
    attr.setUsage(THREE.DynamicDrawUsage);
    attr.array.set(slot.attr.array);
    for (const m of slot.meshes) m.instanceMatrix = attr;
    slot.attr = attr;
    if (slot.imp) {
      const imp = new THREE.InstancedBufferAttribute(new Float32Array(4 * cap), 4);
      imp.setUsage(THREE.DynamicDrawUsage);
      imp.array.set(slot.imp.array);
      for (const m of slot.meshes) m.geometry.setAttribute('aImp', imp);
      slot.imp = imp;
    }
    slot.cap = cap;
  }

  update(dt, focus) {
    if (!this.variants.length || !this.cells.size) return;
    lodFocus.value.set(focus.x, focus.z);
    this._timer += dt;
    const moved = Math.hypot(focus.x - this._last.x, focus.z - this._last.z);
    // new instances (background build) are picked up at the regular re-selection pace
    if (moved < W.forestUpdateMove && this._timer < W.forestUpdateTurn && !(this._dirty && this._timer > 0.2)) return;
    this._timer = 0;
    this._dirty = false;
    this._last.copy(focus);
    this._select(focus);
  }

  _select(focus) {
    const dd = this.world.drawDistance ?? 150;
    const scaleD = dd / 150;
    const dens = this.density / this.maxDensity;
    // reset counts
    for (const p of this.pools.values()) p.begin();
    for (const rec of this.variants) {
      for (const l of rec.lods) l.count = 0;
      if (rec.impostor) rec.impostor.count = 0;
      const k = rec.rule.keepMin;
      rec._keep = k + (1 - k) * Math.min(1, dens);
      rec._l0 = rec.rule.lod0 * scaleD;
      rec._l1 = rec.rule.lod1 * scaleD;
      rec._cull = Math.min(dd, (rec.rule.cull ?? dd) * (rec.rule.cull ? Math.max(0.75, scaleD) : 1));
      if (rec.lods[0].batched) {
        const { m0 = 0.5, b0, b1 = 0 } = rec.rule, l0 = rec._l0, l1 = rec._l1, end = rec._cull, kc = rec.rule.cull ? end / rec.rule.cull : 1, bc = rec.rule.bc * kc, bs = rec.rule.bs * kc;
        const G = (rec._segs = []), two = rec.lodCount > 1, imp = rec.impostor, last = rec.lods[rec.lodCount - 1];
        // per LOD: range of its leaf cards, range of its solid parts
        if (two) G.push({ slot: rec.lods[0], leaf: [-2, -1, 1000 + l0 * m0, l0], solid: [-2, -1, l0 - b0 / 2, l0] });
        const inL = two ? [l0 - 0.01, l0] : [-2, -1], inS = two ? [l0 - b0, l0 - b0 / 2] : [-2, -1];
        if (imp) {
          G.push({ slot: last, leaf: [...inL, l1 - b1 / 2, l1], solid: [...inS, l1 - b1 / 2, l1] });
          const r = [l1 - b1, l1 - b1 / 2, end - FAR_BAND, end];
          G.push({ slot: imp, leaf: r, solid: r });
        } else G.push({ slot: last, leaf: [...inL, 2000 + end - bc, end], solid: [...inS, end - bs, end] });
      }
    }
    const fx = focus.x, fz = focus.z;
    const R = dd + CELL + SEL_MARGIN;
    let nearMax = SEL_MARGIN;
    for (const rec of this.variants) if (rec.rule.cull != null) nearMax = Math.max(nearMax, rec._cull + SEL_MARGIN);
    const c0x = Math.floor((fx - R) / CELL), c1x = Math.floor((fx + R) / CELL);
    const c0z = Math.floor((fz - R) / CELL), c1z = Math.floor((fz + R) / CELL);
    const vars = this.variants;
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const cell = this.cells.get(cellKey(cx, cz));
        if (!cell) continue;
        const ccx = (cx + 0.5) * CELL - fx, ccz = (cz + 0.5) * CELL - fz;
        const cd = Math.hypot(ccx, ccz);
        if (cd > R) continue;
        for (let list = 0; list < 2; list++) {
          if (list === 1 && cd - CELL * 0.71 > nearMax) break;
          const cv = list ? cell.nv : cell.v, ci = list ? cell.ni : cell.i;
          for (let k = 0; k < cv.length; k++) {
            const rec = vars[cv[k]];
            const i = ci[k];
            if (rec.rnd[i] > rec._keep) continue;
            const dx = rec.x[i] - fx, dz = rec.z[i] - fz;
            const d = Math.sqrt(dx * dx + dz * dz);
            if (rec.lods[0].batched) {
              // every LOD whose fade range covers this distance (two of them inside a cross-fade band)
              for (const g of rec._segs) {
                const parts = g.slot.parts;
                let any = 0;
                for (let q = 0; q < parts.length; q++) {
                  const pt = parts[q], r = pt.leaf ? g.leaf : g.solid;
                  if (d < r[0] - SEL_MARGIN || d > r[3] + SEL_MARGIN) continue;
                  pt.pool.push(pt.li, rec.m, i * 16, r, pt.cast, pt.alt, rec.rule.cull != null);
                  any = 1;
                }
                g.slot.count += any;
              }
              continue;
            }
            if (d > rec._cull) continue;
            let slot;
            let fade = 1;
            if (d < rec._l0 || (rec.lodCount === 1 && !rec.impostor)) slot = rec.lods[0];
            else if (d < rec._l1 && rec.lodCount > 1) slot = rec.lods[1];
            else if (rec.impostor && d >= rec._l1) slot = rec.impostor;
            else slot = rec.lods[rec.lodCount - 1];
            if (rec.rule.cull) fade = smoothstep(rec._cull, rec._cull - 7, d);
            if (fade <= 0.02) continue;
            const n = slot.count;
            if (n >= slot.cap) this._ensure(slot, n + 1);
            const dst = slot.attr.array, src = rec.m;
            const o = n * 16, s0 = i * 16;
            if (slot.shared) {
              // impostor: instance matrix x (lift y0, scale size) of the variant's card
              const I = rec.impostorInfo, sz = I.size, y0 = I.y0;
              for (let j = 0; j < 12; j++) dst[o + j] = src[s0 + j] * sz;
              dst[o + 3] = 0;
              dst[o + 7] = 0;
              dst[o + 11] = 0;
              dst[o + 12] = src[s0 + 12] + src[s0 + 4] * y0;
              dst[o + 13] = src[s0 + 13] + src[s0 + 5] * y0;
              dst[o + 14] = src[s0 + 14] + src[s0 + 6] * y0;
              dst[o + 15] = 1;
              const ia = slot.imp.array, k4 = n * 4;
              ia[k4] = I.u0;
              ia[k4 + 1] = I.v0;
              ia[k4 + 2] = I.c;
              ia[k4 + 3] = 0;
              slot.count = n + 1;
              continue;
            }
            if (fade < 1) {
              for (let j = 0; j < 12; j++) dst[o + j] = src[s0 + j] * fade;
              dst[o + 12] = src[s0 + 12];
              dst[o + 13] = src[s0 + 13];
              dst[o + 14] = src[s0 + 14];
              dst[o + 15] = 1;
            } else {
              for (let j = 0; j < 16; j++) dst[o + j] = src[s0 + j];
            }
            slot.count = n + 1;
          }
        }
      }
    }
    let calls = 0, inst = 0;
    const commit = (slot) => {
      if (!slot) return;
      for (const m of slot.meshes) {
        m.count = slot.count;
        m.visible = slot.count > 0;
        if (m.visible) calls++;
      }
      if (slot.count > 0) {
        slot.attr.clearUpdateRanges?.();
        slot.attr.addUpdateRange?.(0, slot.count * 16);
        slot.attr.needsUpdate = true;
        if (slot.imp) {
          slot.imp.clearUpdateRanges?.();
          slot.imp.addUpdateRange?.(0, slot.count * 4);
          slot.imp.needsUpdate = true;
        }
      }
      inst += slot.count;
    };
    for (const rec of vars) {
      for (const l of rec.lods) if (!l.batched) commit(l);
      if (rec.impostor && !rec.impostor.shared && !rec.impostor.batched) commit(rec.impostor);
    }
    commit(this._impSlot);
    this._selectFlats(fx, fz, dd + 40);
    for (const p of this.pools.values()) {
      const n = p.commit();
      if (n) calls++;
      inst += n;
    }
    this._stats = { calls, instances: inst, total: this.totalInstances };
  }

  // ---------------------------------------------------------------------------------
  // tree lines deep in the fog: strips of overlapping tree impostors (real crowns, true sizes)
  // ---------------------------------------------------------------------------------
  _treelineGeometry(rng, list) {
    const pos = [], nrm = [], uv = [], idx = [];
    const pool = list.filter((r) => ['rainTree', 'dipterocarp', 'teak', 'kapok', 'banyan', 'reachTree', 'bamboo', 'understory', 'palm'].includes(r.name));
    const L = 32;
    for (let x = -L / 2; x < L / 2; x += 2.2 + rng() * 2.4) {
      const rec = pool[Math.floor(rng() * pool.length)], I = rec.impostorInfo, side = rng() < 0.5, mir = rng() < 0.5, sc = 0.85 + rng() * 0.35, hw = (I.size / 2) * sc, z = (rng() - 0.5) * 7;
      const u0 = side ? I.su0 : I.u0, v0 = side ? I.sv0 : I.v0, base = pos.length / 3;
      for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) {
        const fx = i / 2, fy = j / 2, y = (I.y0 + fy * I.size) * sc;
        pos.push(x + (fx - 0.5) * 2 * hw, y, z);
        const nx = (fx - 0.5) * 1.6, ny = (y - I.crownY * sc) / hw * 0.7 + 0.35, l = Math.hypot(nx, ny, 0.7);
        nrm.push(nx / l, ny / l, 0.7 / l);
        uv.push(u0 + I.tw * (mir ? 1 - fx : fx), v0 + I.th * fy);
      }
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const a = base + j * 3 + i;
        idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  _buildFlats() {
    const world = this.world, T = world.terrain, road = world.road;
    if (!T || !road || !this._treelines || !this.batched) return;
    const rng = makeRng(777), F = { m: [], x: [], z: [], g: [] };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const sp of road.splines.values()) {
      for (let s = 10; s < sp.length - 10; s += 18 + rng() * 10) {
        for (const side of [-1, 1]) {
          for (const layer of [0, 1]) {
            const e = layer ? 54 + rng() * 22 : 34 + rng() * 12;
            const p = sp.pointAt(s, side * (W.halfWidth + e));
            if (T._coarseDist(p.x, p.z) > W.corridor - 2) continue;
            const nr = T.nearestRoad(p.x, p.z);
            if (!nr.sp || nr.e < 30 || this._blocked(p.x, p.z, 14)) continue;
            const tg = sp.tangents[Math.min(sp.points.length - 1, Math.round(s))];
            q.setFromAxisAngle(up, Math.atan2(side * tg.z, -side * tg.x) + (rng() - 0.5) * 0.4); // facing the road
            m.compose(new THREE.Vector3(p.x, T.sample(p.x, p.z) - 0.6, p.z), q, new THREE.Vector3(1, 0.9 + rng() * 0.3, 1));
            F.m.push(...m.elements);
            F.x.push(p.x);
            F.z.push(p.z);
            F.g.push(this._treelines.geos[Math.floor(rng() * this._treelines.geos.length)]);
          }
        }
      }
    }
    this.flats = { m: Float32Array.from(F.m), x: F.x, z: F.z, g: F.g, pool: this._treelines.pool };
  }

  _selectFlats(fx, fz, R) {
    const f = this.flats;
    if (!f) return;
    _r[0] = -2;
    _r[1] = -1;
    _r[2] = R - FAR_BAND;
    _r[3] = R;
    for (let i = 0; i < f.x.length; i++) {
      const dx = f.x[i] - fx, dz = f.z[i] - fz;
      if (dx * dx + dz * dz < (R + SEL_MARGIN) ** 2) f.pool.push(f.g[i], f.m, i * 16, _r);
    }
  }

  setDensity(f) {
    this.density = f;
    this._dirty = true;
  }

  stats() {
    return this._stats;
  }

  /** A single (non-instanced) plant as regular meshes with the forest materials (sacred trees, set dressing). */
  makeSingle(name, variant, seed, opts = {}) {
    const built = buildVariant(name, variant, seed, opts);
    const g = new THREE.Group();
    for (const [part, geo] of Object.entries(built.lods[0])) {
      if (!geo) continue;
      const mat = part === 'leaves' ? this._leafMatFor(name) : this.mats[part] || this.mats.bark;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    g.userData.built = built;
    return g;
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose?.());
    for (const p of this.pools.values()) p.dispose();
    this.impostorRT?.dispose();
  }
}

function pickW(rng, weights) {
  let sum = 0;
  for (const k in weights) sum += weights[k];
  let r = rng() * sum;
  for (const k in weights) {
    r -= weights[k];
    if (r <= 0) return k;
  }
  return Object.keys(weights)[0];
}
