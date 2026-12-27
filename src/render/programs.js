// Shader programs without stalls. A program that is used before the driver has finished it blocks the game (on Windows
// often for a second or more), so:
//   * the renderer has one output colour space (linear: PostFX encodes for the screen), so what is compiled ahead is
//     exactly what the frame uses; every camera sees the same number of lights (pinLights), or each count is a full second set
//   * warmPrograms() starts all programs at once behind the loading screen; the driver compiles them side by side
//   * a mesh whose program is not finished is left out of the picture until it is (guardPrograms), and spawned things
//     wait as a whole (programsReady, used by textureStream.js)
// All of it needs KHR_parallel_shader_compile (every current Chrome, Edge, Safari and Firefox); without it three waits as usual.
import * as THREE from 'three';

export const programStats = { total: 0, late: 0, left: 0, warmMs: 0, names: [] };
globalThis.__programStats = programStats;
let renderer = null, engine = null, parallel = false, warm = false; // warm: all lights are there, so what is compiled is what will be used

export function bindPrograms(e) {
  engine = e;
  renderer = e.renderer;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  // asking the driver for its error log waits for the compile; `?glsl=1` or the dev server turns the check on
  const q = new globalThis.URLSearchParams(globalThis.location?.search || '');
  renderer.debug.checkShaderErrors = q.get('glsl') === '1' || !!import.meta.env?.DEV;
  parallel = !!renderer.extensions.get('KHR_parallel_shader_compile') && q.get('manual') !== '1';
  guardPrograms();
}

const unready = () => {
  let n = 0;
  for (const p of renderer.info.programs) if (!p.isReady()) n++;
  return n;
};
const idle = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start every program of the scene (hidden things too) and wait for them. onProgress(0..1). Resolves false after `timeout` s. */
export async function warmPrograms({ root = null, onProgress = null, timeout = 40 } = {}) {
  const t0 = performance.now();
  warm = true;
  try {
    renderer.compile(root || engine.scene, engine.camera, root ? engine.scene : null);
  } catch (err) {
    console.warn('[render] warm-up', err);
    return false;
  }
  const all = parallel ? unready() : 0;
  let left = all;
  while (left > 0 && performance.now() - t0 < timeout * 1000) {
    onProgress?.(1 - left / all);
    await idle(40);
    left = unready();
  }
  onProgress?.(1);
  programStats.warmMs = Math.round(performance.now() - t0);
  programStats.total = renderer.info.programs.length;
  return left === 0;
}

/** Every texture a material wears, its own shader's too (known once it is compiled). */
function texturesOf(m, out) {
  for (const k in m) if (m[k]?.isTexture) out.add(m[k]);
  for (const u of [m.uniforms, renderer.properties.has(m) && renderer.properties.get(m).uniforms])
    for (const k in u || {}) {
      const v = u[k]?.value;
      if (v?.isTexture) out.add(v);
      else if (Array.isArray(v)) for (const t of v) t?.isTexture && out.add(t);
    }
}

/**
 * Draw everything on `roots` once (hidden parts too) into a tiny picture, a few meshes at a time, while the loading screen is
 * up: shapes and pictures are on the GPU before they are first seen. (Getting into the taxi used to send 160 MB in two frames.)
 */
export async function warmDraws(roots, { batch = 24, wait = 4, limit = 5, onProgress = null } = {}) {
  const t0 = performance.now(), scene = engine.scene, meshes = [], tex = new Set();
  for (const r of roots) r?.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isSprite) return;
    meshes.push(o);
    for (const m of [o.material].flat()) if (m) texturesOf(m, tex);
  });
  // pictures still on their way, then decoded off the main thread
  while ([...tex].some((t) => !t.image && !t.version) && performance.now() - t0 < wait * 1000) await idle(50);
  await Promise.race([idle(wait * 1000), Promise.all([...tex].map((t) => t.image?.decode?.().catch(() => 0)))]);
  programStats.warmWaitMs = Math.round(performance.now() - t0);
  programStats.neverCame = [...tex].filter((t) => !t.image && !t.version).map((t) => t.name || t.uuid.slice(0, 6)).slice(0, 12);
  // plain pictures (the streamed ones have their own way in), a few at a time
  let n = 0;
  for (const t of tex) {
    const im = t.image;
    if (!t.version || !(t.isDataTexture || im instanceof globalThis.HTMLImageElement || im instanceof globalThis.HTMLCanvasElement || im instanceof globalThis.ImageBitmap)) continue;
    renderer.initTexture(t);
    if (++n % 6 === 0) await idle(0);
  }
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const tops = new Set(roots.map((r) => { let o = r; while (o?.parent && o.parent !== scene) o = o.parent; return o; }));
  for (let i = 0; i < meshes.length; i += batch) {
    const now = new Set(meshes.slice(i, i + batch)), undo = [];
    const set = (o, k, v) => { if (o[k] !== v) { undo.push([o, k, o[k]]); o[k] = v; } };
    const bg = scene.background, target = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    try {
      for (const c of scene.children) if (c !== rig && !tops.has(c) && !c.isLight) set(c, 'visible', false);
      for (const t of tops) t.traverse((o) => {
        set(o, 'visible', true);
        if (o.isMesh || o.isPoints || o.isSprite) {
          undo.push([o.layers, 'mask', o.layers.mask]);
          o.layers.mask = now.has(o) ? 1 : 0;
          set(o, 'frustumCulled', false);
        }
      });
      scene.background = null;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
    } catch (err) {
      console.warn('[render] warm draw', err);
    } finally {
      for (let k = undo.length - 1; k >= 0; k--) undo[k][0][undo[k][1]] = undo[k][2];
      scene.background = bg;
      renderer.shadowMap.autoUpdate = auto;
      renderer.setRenderTarget(target);
    }
    onProgress?.(Math.min(1, (i + batch) / meshes.length));
    if (performance.now() - t0 > limit * 1000) break; // a very slow machine: the rest as it comes
    await idle(0);
  }
  rt.dispose();
  programStats.warmDrawMs = Math.round(performance.now() - t0);
}

const _mats = (o, f) => (Array.isArray(o.material) ? o.material.every(f) : !o.material || f(o.material));
/** Start the programs of a new object. */
export function startPrograms(root) {
  if (!parallel || !warm) return;
  try {
    renderer.compile(root, engine.camera, engine.scene);
  } catch (err) {
    console.warn('[render] compile', err);
  }
}
/** Are all programs of `root` finished? */
export function programsReady(root) {
  if (!parallel || !warm) return true;
  let ok = true;
  root.traverse((o) => {
    if (ok && (o.isMesh || o.isPoints || o.isSprite)) ok = _mats(o, (m) => renderer.properties.get(m).currentProgram?.isReady() !== false);
  });
  return ok;
}

function guardPrograms() {
  const draw = renderer.renderBufferDirect, queue = new Map();
  let queued = false;
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (parallel && warm && scene === engine.scene && !material.userData.always) {
      const p = renderer.properties.get(material).currentProgram;
      if (!p || !p.isReady()) {
        if (!p && !queue.has(material)) {
          queue.set(material, object);
          programStats.late++;
          if (programStats.names.length < 80) programStats.names.push(material.name || material.type);
          if (!queued) {
            queued = true;
            // not inside a render: three's compile() resets the state of the running one
            queueMicrotask(() => {
              queued = false;
              for (const o of queue.values()) {
                const kids = o.children; // this mesh only, not what hangs on it
                o.children = [];
                startPrograms(o);
                o.children = kids;
              }
              queue.clear();
            });
          }
        }
        programStats.left++;
        return;
      }
    }
    draw.call(this, camera, scene, geometry, material, object, group);
  };
}

// ---- lights -------------------------------------------------------------------------------------------------------------
// three counts the lights a camera can see and compiles every material again for each new count. A lamp on a car that is
// hidden (the taxi during the bike ride, the body in the mirror's picture) would drop out of that count. So the lights hang at
// the top of the scene and only follow a pin on the car; hidden, they are parked far below the ground.
const rig = new THREE.Group();
rig.name = 'lightRig';
class Pin extends THREE.Object3D {
  constructor(light) {
    super();
    this.light = light;
    this.name = 'pin';
  }
  updateMatrixWorld() {
    const l = this.light;
    if (l.parent !== rig) return;
    l.updateMatrix();
    l.matrixWorld.multiplyMatrices(this.parent.matrixWorld, l.matrix);
    for (let o = this.parent; o; o = o.parent)
      if (!o.visible) {
        l.matrixWorld.elements[13] = -1000;
        break;
      }
  }
}
export function pinLights(root) {
  if (!engine) return;
  if (!rig.parent) engine.scene.add(rig);
  const list = [];
  root.traverse((o) => o.isLight && list.push(o));
  for (const l of list) {
    const pin = new Pin(l), holder = l.parent;
    holder.add(pin);
    rig.add(l);
    l.matrixWorldAutoUpdate = false;
    l.layers.enableAll();
    l.updateWorldMatrix = (parents) => {
      if (parents) holder.updateWorldMatrix(true, false);
      pin.updateMatrixWorld();
    };
  }
}
