// Memory of placed scenery. Once a building or a stretch of ground is on the GPU, the page does not need its
// normals, colours and UVs any more: the arrays are let go right after the upload. What has not been drawn yet
// keeps them in smaller number types (normals 8 bit, colours 16 bit). Positions and indices always stay: ray
// casts (blood) and bounding boxes read them.
//
//   slimScenery(root, engine)    call once `root` is completely built; spreads the work over frames
//   dropShaderSources(gl)        call once, before the first material is compiled
//
// Left alone: anything that moves its vertices (an attribute with a dynamic usage, such as cloth), instanced,
// batched and skinned meshes, and what may be merged again (userData.cls, world/Batch.js) while the world is built.
import * as THREE from 'three';
import { measureUV } from './textureStream.js';

export const slimStats = { geometries: 0, freedMB: 0, packedMB: 0, shaders: 0, shaderMB: 0 };

const EMPTY = new Map(); // array type -> its empty array
const emptyOf = (a) => {
  const C = a.constructor;
  if (!EMPTY.has(C)) EMPTY.set(C, new C(0));
  return EMPTY.get(C);
};
function letGo(attr) {
  if (!attr.array.length) return;
  slimStats.freedMB += attr.array.byteLength / 1048576;
  attr.array = emptyOf(attr.array);
}
// three.js calls this right after it has copied the array to the GPU
THREE.BufferAttribute.prototype.onUploadCallback = function () {
  this.onGPU = true;
  if (this.letGo) letGo(this);
};

const pack = (attr, C, max) => {
  const src = attr.array, out = new C(src.length);
  for (let i = 0; i < src.length; i++) out[i] = Math.round(src[i] * max);
  slimStats.packedMB += (src.byteLength - out.byteLength) / 1048576;
  return new THREE.BufferAttribute(out, attr.itemSize, true);
};
const within = (a, lo, hi) => {
  for (let i = 0; i < a.length; i++) if (!(a[i] >= lo && a[i] <= hi)) return false;
  return true;
};
/** Plain attributes that are written once. */
const still = (geo) => Object.values(geo.attributes).every((t) => t.isBufferAttribute && !t.isInstancedBufferAttribute && t.usage === THREE.StaticDrawUsage && t.version === 0);

const seen = new WeakSet();
function slim(geo) {
  const a = geo.attributes;
  if (!a.position || !still(geo) || Object.keys(geo.morphAttributes).length) return;
  if (!geo.boundingBox) geo.computeBoundingBox();
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  slimStats.geometries++;
  const ix = geo.index;
  if (ix && !ix.onGPU && ix.array instanceof Uint32Array && a.position.count <= 65535 && ix.version === 0) {
    slimStats.packedMB += ix.array.byteLength / 2097152;
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(ix.array), 1));
  }
  for (const name of ['normal', 'color', 'uv', 'uv1']) {
    let t = a[name];
    if (!t) continue;
    if (name[0] === 'u') measureUV(geo, name === 'uv1' ? 1 : 0); // (picture sizes are chosen from it)
    if (!t.onGPU && t.array instanceof Float32Array) {
      if (name === 'normal' && within(t.array, -1.001, 1.001)) t = pack(t, Int8Array, 127);
      else if (name === 'color' && within(t.array, 0, 1)) t = pack(t, Uint16Array, 65535);
      if (t !== a[name]) geo.setAttribute(name, t);
    }
    t.letGo = true;
    if (t.onGPU) letGo(t);
  }
}

const keeps = (o, complete) => !o.isMesh || o.isInstancedMesh || o.isBatchedMesh || o.isSkinnedMesh || (o.userData.cls && !complete) || o.name === 'cloth';

/** complete: nothing is merged into the prop chunks (userData.cls) any more. */
export function slimScenery(root, engine, { complete = false } = {}) {
  const list = [];
  const kept = new Set(); // geometry that is also used by something that needs it
  root.traverse((o) => {
    if (!o.geometry) return;
    if (keeps(o, complete)) kept.add(o.geometry);
    else if (!seen.has(o.geometry)) seen.add(o.geometry), list.push(o.geometry);
  });
  const off = engine.onUpdate(() => {
    const t0 = performance.now();
    while (list.length && performance.now() - t0 < 2) {
      const g = list.pop();
      if (!kept.has(g)) slim(g);
    }
    if (!list.length) off();
  }, 96, { always: true });
}

/**
 * three.js deletes a shader after the first use of its program but leaves it attached, so the browser keeps its
 * source text (100 to 300 KB each) as long as the program lives. Detached first, it goes.
 */
export function dropShaderSources(gl) {
  const owner = new WeakMap(), size = new WeakMap();
  const { attachShader, deleteShader, shaderSource, deleteProgram } = gl;
  const dead = new WeakSet(); // not gl.isProgram(): that waits until the GPU process has caught up with all compiles
  gl.deleteProgram = (p) => (p && dead.add(p), deleteProgram.call(gl, p));
  gl.shaderSource = (s, text) => (size.set(s, text.length * (/[^\u0000-\u00ff]/.test(text) ? 2 : 1)), shaderSource.call(gl, s, text));
  gl.attachShader = (p, s) => (owner.set(s, p), attachShader.call(gl, p, s));
  gl.deleteShader = (s) => {
    const p = owner.get(s);
    if (p && !dead.has(p)) {
      gl.detachShader(p, s);
      slimStats.shaders++;
      slimStats.shaderMB += (size.get(s) || 0) / 1048576;
    }
    deleteShader.call(gl, s);
  };
}
