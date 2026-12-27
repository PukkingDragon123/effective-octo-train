// One THREE.BatchedMesh per forest material (+ shadow flag): every species / variant / LOD that
// uses the material lives in it, so the whole forest is ~a dozen draw calls per pass, and each
// instance is culled against every camera that renders it (main view, mirrors, shadow cameras).
// Needs WEBGL_multi_draw (Forest falls back to per-variant InstancedMeshes without it).
//
// Culling is our own (onBeforeRender): the world-space bounding sphere of every selected
// instance is computed once per forest re-selection, so a render pass only tests spheres
// against 6 planes (three's generic path re-derives matrices and spheres every pass).
import * as THREE from 'three';
import { engine } from '../core/Engine.js';
import { MORPH_R } from './constants.js';
import { chainPatch, inject } from './shaderUtil.js';

const _proj = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _pl = new Float32Array(24);
const SMALL_NEAR2 = 18 * 18; // ground-level detail drawn in mirror-sized passes within this (m^2)

export function canBatch(renderer) {
  try {
    if (!renderer || renderer.capabilities?.isWebGL2 === false || !THREE.BatchedMesh) return false;
    // a cheap query (enabling the extension is left to the first batched draw)
    const gl = renderer.getContext?.();
    const list = gl?.getSupportedExtensions?.();
    return list ? list.includes('WEBGL_multi_draw') : !!renderer.extensions?.has?.('WEBGL_multi_draw');
  } catch (e) {
    return false;
  }
}

// ---- LOD transitions --------------------------------------------------------------------------
// Every instance carries the distance range it is drawn in: [in0, in1, mode * 1000 + out0, out1] metres from
// the player, evaluated per frame in the shader (and in _cull), not at the coarser re-selection steps.
// Leaf cards never cross-fade between LODs: they MORPH (attribute wMorph = xyz move / MORPH_R, w = what for):
//   mode 1 (LOD0 -> LOD1)  cards LOD1 lacks shrink into their twig one after the other (own phase w 0..0.45),
//                          the others (w = -1) turn into their LOD1 shape, so the switch itself shows nothing;
//   mode 2 (-> nothing)    all cards (w 0.5..0.95) shrink into their stalk one after the other;
//   mode 0                 (wood, stems, stones; trees <-> impostors; far edge) the coverage fades. Neighbouring
//                          LODs overlap: the new one is complete before the old one starts to go.
const lodTexOf = new WeakMap(); // material -> its { value: range texture } uniform
/** 1 while the camera stays in one place (the menu): a tree halfway through its fade is drawn whole or not at all, no veil of dots. */
export const lodStill = { value: 0 };
const lodMsaa = { value: 0 }; // 1 while a multisampled target is drawn
export const lodFocus = { value: new THREE.Vector2(1e9, 1e9) };

function lodFade(material, tex) {
  material.alphaToCoverage = true;
  chainPatch(material, 'lodFade', (shader) => {
    shader.uniforms.wLodTex = tex;
    shader.uniforms.wLodFocus = lodFocus;
    shader.uniforms.wLodMsaa = lodMsaa;
    shader.uniforms.wLodStill = lodStill;
    let v = inject(shader.vertexShader, '#include <common>', 'uniform highp sampler2D wLodTex;\nuniform vec2 wLodFocus;\nvarying vec2 vLodFade;\nvec2 wMode = vec2(0.0);');
    v = inject(v, '#include <batching_vertex>', `
vLodFade = vec2(0.0, 1.0);
#ifdef USE_BATCHING
{
  int li = int(getIndirectIndex(gl_DrawID)), ls = textureSize(wLodTex, 0).x;
  vec4 lr = texelFetch(wLodTex, ivec2(li % ls, li / ls), 0);
  float ld = distance(batchingMatrix[3].xz, wLodFocus);
  wMode.x = floor(lr.z / 1000.0);
  lr.z -= wMode.x * 1000.0;
  wMode.y = clamp((ld - lr.z) / max(lr.w - lr.z, 0.01), 0.0, 1.0);
  vLodFade = vec2(1.0 - clamp((ld - lr.x) / max(lr.y - lr.x, 0.01), 0.0, 1.0), wMode.x > 0.5 ? 1.0 : 1.0 - wMode.y);
}
#endif`);
    shader.vertexShader = v;
    let f = inject(shader.fragmentShader, '#include <common>', 'varying vec2 vLodFade;\nuniform float wLodMsaa, wLodStill;');
    // the fade goes into the MSAA coverage: an even veil instead of a screen-door pattern (which is only the
    // fallback without MSAA); a little noise smooths the few coverage steps
    f = inject(f, '#include <alphatest_fragment>', `
if (vLodFade.x > 0.0 || vLodFade.y < 1.0) {
  float ln = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  float wf = min(1.0 - vLodFade.x, vLodFade.y);
  if (wLodStill > 0.5) {
    if (wf < 0.5) discard;
  } else if (wLodMsaa > 0.5) {
    wf = clamp(wf + (ln - 0.5) * 0.25, 0.0, 1.0);
    if (wf < 0.1) discard;
    diffuseColor.a *= wf;
  } else if (ln >= wf) discard;
}`);
    shader.fragmentShader = f;
  });
}

function lodMorph(material) {
  if (material.userData.wMorphed) return;
  material.userData.wMorphed = true;
  chainPatch(material, 'lodMorph', (shader) => {
    shader.vertexShader = inject(inject(shader.vertexShader, '#include <common>', 'attribute vec4 wMorph;'), '#include <begin_vertex>', `
#ifdef USE_BATCHING
if (wMode.x > 0.5 && wMode.y > 0.0) {
  float mp = wMorph.w < 0.0 ? 0.0 : fract(wMorph.w * 2.0) / 0.92;
  float mt = clamp((wMode.y - mp * 0.6) / 0.4, 0.0, 1.0);
  mt = mt * mt * (3.0 - 2.0 * mt);
  if (wMode.x < 1.5) mt = wMorph.w < 0.0 ? wMode.y : wMorph.w < 0.49 ? mt : 0.0;
  transformed += wMorph.xyz * (mt * ${MORPH_R}.0);
}
#endif`);
  });
}

export class BatchPool {
  constructor(material, cast, name) {
    this.material = material;
    this.cast = cast;
    this.name = name;
    this.geos = [];
    this.gids = [];
    this.lsph = null; // local bounding spheres per geometry: x, y, z, r
    this.mesh = null;
    this.cap = 0;
    this.used = 0;
    this.geomOf = null; // per instance: local geometry index
    this.altOf = null; // per instance: lower-LOD local geometry for small passes (-1 none)
    this.castOf = null; // per instance: 1 = drawn in shadow passes
    this.nearOf = null; // per instance: 1 = near-field kind (ground cover, litter): skipped far in small passes
    this.wsph = null; // per instance: world sphere x, y, z, r
    this.range = null; // per instance: in0, in1, out0, out1 (m from the player), mirrored in lodTex
    this.org = null; // per instance: origin x, z
    this.lodTex = lodTexOf.get(material);
    if (!this.lodTex) {
      lodTexOf.set(material, (this.lodTex = { value: null }));
      lodFade(material, this.lodTex);
    }
  }

  /** Register a geometry; returns its local index. */
  add(geo) {
    this.geos.push(geo);
    return this.geos.length - 1;
  }

  build(parent, cap = 128) {
    let nv = 0, ni = 0;
    for (const g of this.geos) {
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    if (this.geos.some((g) => g.attributes.wMorph)) {
      for (const g of this.geos) if (!g.attributes.wMorph) g.setAttribute('wMorph', new THREE.BufferAttribute(new Int16Array(g.attributes.position.count * 4), 4, true));
      lodMorph(this.material);
    }
    const m = new THREE.BatchedMesh(cap, nv, ni, this.material);
    this.gids = this.geos.map((g) => m.addGeometry(g));
    this.lsph = new Float32Array(this.geos.length * 4);
    this.geos.forEach((g, i) => {
      if (!g.boundingSphere) g.computeBoundingSphere();
      const s = g.boundingSphere;
      this.lsph.set([s.center.x, s.center.y, s.center.z, s.radius], i * 4);
    });
    for (let i = 0; i < cap; i++) m.addInstance(this.gids[0]);
    m.perObjectFrustumCulled = true;
    m.sortObjects = false;
    m.frustumCulled = false; // per-instance culling only (the batch bounds change every selection)
    m.castShadow = this.cast;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.visible = false;
    m.name = this.name;
    m.raycast = () => {};
    const pool = this;
    m.onBeforeRender = function (renderer, scene, camera, geometry) {
      pool._cull(renderer, scene, camera, geometry);
    };
    parent.add(m);
    this.mesh = m;
    this.cap = cap;
    this.geomOf = new Int32Array(cap);
    this.altOf = new Int32Array(cap);
    this.castOf = new Uint8Array(cap);
    this.nearOf = new Uint8Array(cap);
    this.wsph = new Float32Array(cap * 4);
    this.org = new Float32Array(cap * 2);
    this._rangeTex(cap);
    return m;
  }

  _rangeTex(cap) {
    const s = Math.ceil(Math.sqrt(cap)), a = new Float32Array(s * s * 4);
    if (this.range) a.set(this.range.subarray(0, Math.min(a.length, this.range.length)));
    this.lodTex.value?.dispose();
    this.range = a;
    this.lodTex.value = new THREE.DataTexture(a, s, s, THREE.RGBAFormat, THREE.FloatType);
    this.lodTex.value.needsUpdate = true;
  }

  begin() {
    this.used = 0;
  }

  /** Add an instance of local geometry li with the 4x4 matrix src[s0..s0+15], drawn between the fade ranges r = [in0, in1, out0, out1]. */
  push(li, src, s0, r, cast = false, alt = -1, near = false) {
    if (this.used >= this.cap) this._grow();
    const id = this.used++;
    this.geomOf[id] = li;
    this.altOf[id] = alt;
    this.castOf[id] = cast ? 1 : 0;
    this.nearOf[id] = near ? 1 : 0;
    const d = this.mesh._matricesTexture.image.data;
    const o = id * 16;
    for (let j = 0; j < 16; j++) d[o + j] = src[s0 + j];
    this.range.set(r, id * 4);
    this.org[id * 2] = src[s0 + 12];
    this.org[id * 2 + 1] = src[s0 + 14];
    // world bounding sphere
    const ls = this.lsph, k = li * 4;
    const cx = ls[k], cy = ls[k + 1], cz = ls[k + 2];
    const w = this.wsph, q = id * 4;
    w[q] = d[o] * cx + d[o + 4] * cy + d[o + 8] * cz + d[o + 12];
    w[q + 1] = d[o + 1] * cx + d[o + 5] * cy + d[o + 9] * cz + d[o + 13];
    w[q + 2] = d[o + 2] * cx + d[o + 6] * cy + d[o + 10] * cz + d[o + 14];
    const sx = d[o] * d[o] + d[o + 1] * d[o + 1] + d[o + 2] * d[o + 2];
    const sy = d[o + 4] * d[o + 4] + d[o + 5] * d[o + 5] + d[o + 6] * d[o + 6];
    const sz = d[o + 8] * d[o + 8] + d[o + 9] * d[o + 9] + d[o + 10] * d[o + 10];
    w[q + 3] = ls[k + 3] * Math.sqrt(Math.max(sx, sy, sz));
  }

  commit() {
    const m = this.mesh;
    if (!m) return 0;
    if (this.used) m._matricesTexture.needsUpdate = this.lodTex.value.needsUpdate = true;
    m.visible = this.used > 0;
    return this.used;
  }

  /**
   * Per-pass culling: fills the multi-draw lists with the instances inside the camera frustum.
   * Shadow passes (three calls with scene = null) draw only shadow casters; small render targets
   * (car mirrors, 256 px) draw the next LOD of every part and ground-level detail only within
   * SMALL_NEAR m; sub-pixel instances are skipped in every perspective pass.
   */
  _cull(renderer, scene, camera, geometry) {
    const m = this.mesh;
    const index = geometry.getIndex();
    const bpe = index === null ? 1 : index.array.BYTES_PER_ELEMENT;
    _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(m.matrixWorld);
    _frustum.setFromProjectionMatrix(_proj, renderer.coordinateSystem);
    const P = _frustum.planes;
    for (let i = 0; i < 6; i++) {
      _pl[i * 4] = P[i].normal.x;
      _pl[i * 4 + 1] = P[i].normal.y;
      _pl[i * 4 + 2] = P[i].normal.z;
      _pl[i * 4 + 3] = P[i].constant;
    }
    const starts = m._multiDrawStarts, counts = m._multiDrawCounts;
    const indirect = m._indirectTexture.image.data;
    const info = m._geometryInfo, gids = this.gids, geomOf = this.geomOf, w = this.wsph;
    const shadow = scene === null;
    lodMsaa.value = (renderer.getRenderTarget()?.samples ?? 0) > 0 ? 1 : 0;
    const castOf = this.castOf, altOf = this.altOf, nearOf = this.nearOf, rng = this.range, org = this.org;
    const fx = lodFocus.value.x, fz = lodFocus.value.y;
    // screen-size test (perspective passes): skip instances under ~1.5 px across (3 px in mirrors)
    let small = false, persp = false, subk = 0, ex = 0, ey = 0, ez = 0;
    if (!shadow && camera.isPerspectiveCamera) {
      const rt = renderer.getRenderTarget();
      const H = rt ? rt.height : renderer.domElement?.height || 1080;
      persp = true;
      // a mirror, not merely a small picture: the low preset draws a laptop window under 400 lines high
      small = !!rt && camera !== engine.camera && rt.height <= 400;
      const k = (camera.projectionMatrix.elements[5] * H) / 2;
      subk = k / (small ? 1.5 : 0.75); // radius * subk / dist < 1  =>  (sub)pixel
      const e = camera.matrixWorld.elements;
      ex = e[12];
      ey = e[13];
      ez = e[14];
    }
    let n = 0;
    for (let i = 0, used = this.used; i < used; i++) {
      if (shadow && !castOf[i]) continue;
      const q = i * 4;
      // completely faded out at this distance: another LOD (or nothing) stands here
      const ox = org[i * 2] - fx, oz = org[i * 2 + 1] - fz, od = ox * ox + oz * oz;
      if (od >= rng[q + 3] * rng[q + 3] || (rng[q] > 0 && od <= rng[q] * rng[q])) continue;
      const x = w[q], y = w[q + 1], z = w[q + 2], r = -w[q + 3];
      if (_pl[0] * x + _pl[1] * y + _pl[2] * z + _pl[3] < r) continue;
      if (_pl[4] * x + _pl[5] * y + _pl[6] * z + _pl[7] < r) continue;
      if (_pl[8] * x + _pl[9] * y + _pl[10] * z + _pl[11] < r) continue;
      if (_pl[12] * x + _pl[13] * y + _pl[14] * z + _pl[15] < r) continue;
      if (_pl[16] * x + _pl[17] * y + _pl[18] * z + _pl[19] < r) continue;
      if (_pl[20] * x + _pl[21] * y + _pl[22] * z + _pl[23] < r) continue;
      let li = geomOf[i];
      if (persp) {
        const dx = x - ex, dy = y - ey, dz = z - ez;
        const d2 = dx * dx + dy * dy + dz * dz;
        const rs = -r * subk;
        if (rs * rs < d2) continue;
        if (small) {
          if (nearOf[i] && d2 > SMALL_NEAR2) continue;
          if (altOf[i] >= 0) li = altOf[i];
        }
      }
      const g = info[gids[li]];
      starts[n] = g.start * bpe;
      counts[n] = g.count;
      indirect[n] = i;
      n++;
    }
    m._indirectTexture.needsUpdate = true;
    m._multiDrawCount = n;
    m._visibilityChanged = false;
  }

  _grow() {
    const m = this.mesh;
    const n = this.cap * 2;
    m.setInstanceCount(n);
    for (let i = this.cap; i < n; i++) m.addInstance(this.gids[0]);
    const g = new Int32Array(n);
    g.set(this.geomOf);
    this.geomOf = g;
    const al = new Int32Array(n);
    al.set(this.altOf);
    this.altOf = al;
    const ca = new Uint8Array(n);
    ca.set(this.castOf);
    this.castOf = ca;
    const ne = new Uint8Array(n);
    ne.set(this.nearOf);
    this.nearOf = ne;
    const w = new Float32Array(n * 4);
    w.set(this.wsph);
    this.wsph = w;
    const og = new Float32Array(n * 2);
    og.set(this.org);
    this.org = og;
    this._rangeTex(n);
    this.cap = n;
  }

  dispose() {
    this.lodTex.value?.dispose();
    this.mesh?.dispose?.();
  }
}
