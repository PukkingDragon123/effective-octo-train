// MonsterGLB: the shared runtime for the seven modelled monsters (docs/MONSTERS.md).
// One GLB per monster (public/assets/creatures/<id>.glb: meshopt geometry, WebP textures, named bones,
// embedded clips, hero mesh + `<id>_lod1`), loaded once and cloned per instance.
//
//   await preloadMonsters(['pret'])                 // or lazily: `new MonsterGLB()` starts the download itself
//   const m = new MonsterGLB('pret', { onReady });  // m.root is valid at once and fills in when the file is there
//   m.play('idle'); m.playOver('scream', { loop: false }); m.lookAt(camera, { weight: 0.8 }); m.step(dt) every frame
//
// File conventions (what the loader reads from the GLB)
//   * Y-up, metres, faces −Z, feet at y = 0 (krasue: head centre at the origin).
//   * LOD: every mesh whose own or ancestor name contains `_lod1` is LOD 1, everything else is LOD 0.
//   * Material names pick the shading (first match): skin* hide*  → soft skin; eye* → wet glossy;
//     tongue* gum* mouth* organ* wet* gut* → wet flesh; teeth*; hair* fur* lash* → alpha-tested cards;
//     cloth*; anything else → plain painted PBR. Overrides: opts.materials = { <name or prefix>: { paintedMaterial opts } }.
//   * ORM = occlusion R, roughness G, metal B (glTF metallicRoughness + occlusion slots).
//   * Morph targets are driven with setMorph(name, 0..1).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { paintedMaterial, skinMaterial, setPaintedParams, crispTexture, streamGLTF, dropParser, forgetPictures } from '../render/index.js';
import { engine } from '../core/Engine.js';
import { noise, clamp } from './util.js';
import { smoothstep } from '../core/math.js';
import { JointWeight } from '../characters/glb/joints.js';

export const MONSTER_IDS = ['pret', 'sueaSaming', 'krasue', 'khwaiThanu', 'kongKoi', 'nangTani', 'yaiSpeed'];

// ---------------------------------------------------------------- loading
const LIB = new Map(); // id -> { promise, gltf | null, clips: Map, restQ: Map, box }
let _loader = null;
function loader() {
  if (!_loader) {
    _loader = streamGLTF(new GLTFLoader(), { full: true }); // pictures are decoded when it comes near (render/textureStream.js)
    _loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return _loader;
}
function urlOf(id) {
  const base = (import.meta.env?.BASE_URL ?? './') + 'assets/creatures/';
  return new URL(base + id + '.glb', document.baseURI).href;
}

function prepare(id, gltf) {
  const lib = { gltf, clips: new Map(), rest: new Map(), box: new THREE.Box3() };
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (o.isBone) {
      // model-space rest orientation (three sets the bind pose from the node transforms)
      lib.rest.set(o.name, { q: o.getWorldQuaternion(new THREE.Quaternion()), p: o.getWorldPosition(new THREE.Vector3()), lq: o.quaternion.clone(), lp: o.position.clone(), ls: o.scale.clone() });
    }
    if (o.isMesh) {
      o.geometry.userData.shared = true;
      lib.box.expandByObject(o);
    }
  });
  for (const c of gltf.animations) {
    // drop the tracks that never leave the rest pose (exporters key every bone): cheaper mixing, and
    // partial clips (a head turn) then leave the rest of the body to the clip underneath
    c.tracks = c.tracks.filter((t) => {
      const dot = t.name.lastIndexOf('.');
      const node = scene.getObjectByName(t.name.slice(0, dot)), prop = t.name.slice(dot + 1);
      if (!node || !node[prop] || prop === 'morphTargetInfluences') return prop === 'morphTargetInfluences';
      const rest = node[prop].toArray(), n = rest.length, v = t.values;
      for (let i = 0; i < v.length; i += n) {
        let d = 0, dn = 0;
        for (let k = 0; k < n; k++) { d += Math.abs(v[i + k] - rest[k]); dn += Math.abs(v[i + k] + rest[k]); }
        if ((prop === 'quaternion' ? Math.min(d, dn) : d) > 2e-3) return true;
      }
      return false;
    });
    lib.clips.set(c.name, c);
  }
  return lib;
}

/** Load the GLBs of `ids` (all seven by default). Never rejects; a missing file is remembered as absent. */
export function preloadMonsters(ids = MONSTER_IDS) {
  const list = Array.isArray(ids) ? ids : [ids];
  return Promise.all(list.map((id) => {
    let e = LIB.get(id);
    if (!e) {
      e = { lib: null, promise: null, failed: false };
      LIB.set(id, e);
      e.promise = loader().loadAsync(urlOf(id)).then((g) => (e.lib = prepare(id, dropParser(g)))).catch((err) => {
        e.failed = true;
        console.info('[monsters] no model for', id, String(err?.message || err).slice(0, 120));
        return null;
      });
    }
    return e.promise;
  }));
}
/** Let go of the loaded monsters that nobody is using, except `keep` (called after a ride; a later need loads it again). */
export function unloadMonsters(keep = []) {
  for (const [id, e] of LIB) {
    if (!e.lib || e.lib.live > 0 || keep.includes(id) || !MONSTER_IDS.includes(id)) continue;
    LIB.delete(id);
    const mats = new Set();
    e.lib.gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [].concat(o.material)) mats.add(m);
    });
    forgetPictures(mats);
  }
}
/** The loaded file's own scene (never in the game's scene; for keepPictures), or null. */
export const monsterScene = (id) => LIB.get(id)?.lib?.gltf.scene || null;
/** true when the GLB of `id` is loaded (then `new MonsterGLB(id)` is complete at once). */
export const monsterReady = (id) => !!LIB.get(id)?.lib;

// ---------------------------------------------------------------- materials
// Dithered dissolve (interleaved gradient noise): no transparency sorting, no recompile, and the inside of
// the mouth / the back of the hair never shows through a half-faded monster.
const FADE_PARS = 'uniform float monFade;\nuniform vec2 monDetailP;\n#ifdef MON_DETAIL\nuniform sampler2D monDetail;\n#endif\n';
const FADE_FRAG = `
  #if defined(MON_HAIR) && defined(USE_MAP)
  { // single hairs thin out in the smaller copies of the picture: give the coverage back, or they break into dashes
    vec2 hs = vec2(textureSize(map, 0)), hx = dFdx(vMapUv) * hs, hy = dFdy(vMapUv) * hs;
    diffuseColor.a *= 1.0 + 0.28 * max(0.0, 0.5 * log2(max(dot(hx, hx), dot(hy, hy)) + 1e-6));
  }
  #endif
  if (monFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= monFade) discard;
  #include <alphatest_fragment>`;
// tiling micro normal (skin pores, hide grain) on top of the baked normal map: monDetailP = (repeat, strength)
const DETAIL_FRAG = `
  #include <normal_fragment_maps>
  #if defined(MON_DETAIL) && defined(USE_NORMALMAP_TANGENTSPACE)
  {
    vec3 dn = texture2D(monDetail, vNormalMapUv * monDetailP.x).xyz * 2.0 - 1.0;
    normal = normalize(normal + (tbn[0] * dn.x + tbn[1] * dn.y) * monDetailP.y * faceDirection);
  }
  #endif`;

const KINDS = [
  [/^(skin|hide)/i, { skin: true, sss: 0.55, wet: 0.25, puddles: 0, atmoRim: 0.7 }],
  [/^(eye|cornea)/i, { wet: 0, puddles: 0, atmoRim: 0, envReflect: 1.6 }],
  [/^(tongue|gum|mouth|organ|wet|gut|lung|heart|liver)/i, { skin: true, sss: 0.8, wet: 0.35, puddles: 0, envReflect: 1.2, atmoRim: 0.5 }],
  [/^(teeth|tooth|nail|claw|horn|bone)/i, { wet: 0.3, puddles: 0, atmoRim: 0.3 }],
  [/^(hair|fur|lash|brow)/i, { alphaTest: 0.38, side: THREE.DoubleSide, wet: 0.3, puddles: 0, atmoRim: 0.5, envReflect: 0.7 }],
  [/^(cloth|fabric|thread|rope)/i, { side: THREE.DoubleSide, wet: 0.45, puddles: 0, atmoRim: 0.6 }],
];

function shaded(src, over, fade) {
  const name = src.name || 'body';
  let kind = {};
  for (const [re, k] of KINDS) if (re.test(name)) { kind = k; break; }
  let ov = {};
  for (const [k, v] of Object.entries(over || {})) if (name === k || name.startsWith(k)) ov = { ...ov, ...v };
  const o = {
    color: src.color, map: src.map, normalMap: src.normalMap, normalScale: src.normalScale?.clone(), roughnessMap: src.roughnessMap, aoMap: src.aoMap,
    roughness: src.roughness, metalness: src.metalness, emissive: src.emissive, emissiveMap: src.emissiveMap, emissiveIntensity: src.emissiveIntensity,
    vertexColors: src.vertexColors, side: src.side, alphaTest: src.alphaTest || 0, brush: 0, name, ...kind, ...ov,
  };
  const detail = o.detailMap || null, hair = /^hair/i.test(name);
  const m = (o.skin ? skinMaterial : paintedMaterial)(o);
  if (src.metalnessMap && (src.metalness ?? 1) > 0) m.metalnessMap = src.metalnessMap;
  if (o.alphaTest > 0) m.alphaToCoverage = true; // single hairs keep soft edges under MSAA
  if (src.aoMap) m.aoMapIntensity = o.aoIntensity ?? 1;
  for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap, detail]) if (t) crispTexture(t);
  const uD = { value: detail }, uP = { value: new THREE.Vector2(o.detailRepeat ?? 24, o.detailStrength ?? 0.5) };
  const base = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.uniforms.monFade = fade;
    s.uniforms.monDetail = uD;
    s.uniforms.monDetailP = uP;
    s.fragmentShader = (detail ? '#define MON_DETAIL\n' : '') + (hair ? '#define MON_HAIR\n' : '') + s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FADE_PARS)
      .replace('#include <alphatest_fragment>', FADE_FRAG)
      .replace('#include <normal_fragment_maps>', DETAIL_FRAG);
  };
  m.customProgramCacheKey = () => key + '|mon' + (detail ? 'D' : '') + (hair ? 'H' : '');
  m.userData.wetBase = o.wet ?? 0.3;
  return m;
}

// ---------------------------------------------------------------- uncanny motion
/** Ghost-motion presets: jerks (the head thrown aside), holdTilt (a held wrong tilt),
 *  sway (slow noise in the spine), twitch (fast small noise in the head and hands), slow (time scale). */
export const MONSTER_MOTIONS = {
  none: {},
  calm: { sway: 0.5, holdTilt: 0.2 },
  stopMotion: { jerks: 0.35, holdTilt: 0.35 },
  tiltHold: { holdTilt: 1, sway: 0.3 },
  watcher: { slow: 0.7, twitch: 0.35, holdTilt: 0.5 },
  wrongLimbs: { twitch: 1, jerks: 0.5 },
  gape: { jerks: 0.4, twitch: 0.5 },
  nightmare: { jerks: 0.8, holdTilt: 0.7, twitch: 0.8 },
};
const GM = ['jerks', 'holdTilt', 'sway', 'twitch', 'slow'];

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _qr = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler();

// ---------------------------------------------------------------- the instance
export class MonsterGLB {
  /**
   * opts: materials (see above), lodDist (m, default 22), shadows (true), scale (1),
   *   look { chain: ['neck','head'] bone names from base to head, share: [..], yaw, pitch (max rad), speed, forward? },
   *   tiltBone ('head'), swayBones (['spine1', ...]), twitchBones ([...]), onReady(m), layer
   */
  constructor(id, opts = {}) {
    this.id = id;
    this.opts = opts;
    this.root = new THREE.Group();
    this.root.name = 'monster:' + id;
    if (opts.scale) this.root.scale.setScalar(opts.scale);
    this.model = null;
    this.loaded = false;
    this.failed = false;
    this.lod = 0;
    this._force = null;
    this.lodDist = opts.lodDist ?? 22;
    this.fade = { value: 1 };
    this.materials = {};
    this.time = 0;
    this._bones = new Map();
    this._parts = [[], []];
    this._pending = [];
    this._over = new Map();
    this.look = { target: null, w: 0, wT: 0, yaw: 0, pitch: 0, ...(opts.look || {}) };
    this.gm = {};
    this.gmT = {};
    for (const k of GM) this.gm[k] = this.gmT[k] = k === 'slow' ? 1 : 0;
    this._jk = new THREE.Vector3();
    this._jkT = new THREE.Vector3();
    this._jkV = new THREE.Vector3();
    this._tilt = 0;
    this._tiltT = 0;
    this._tiltTimer = 1;
    this.stretch = null; // optional fn(m) run after the mixer, before the look-at (procedural bone work)
    this.disposed = false;
    const e = LIB.get(id);
    if (e?.lib) {
      this._build(e.lib);
      this.ready = Promise.resolve(true);
    } else {
      this.ready = preloadMonsters([id]).then(([lib]) => {
        if (this.disposed) return false;
        if (lib) this._build(lib);
        else this.failed = true;
        return !!lib;
      });
    }
  }

  _build(lib) {
    this.lib = lib;
    lib.live = (lib.live || 0) + 1; // (unloadMonsters leaves it alone while somebody wears it)
    const model = cloneSkinned(lib.gltf.scene);
    this.model = model;
    const skels = new Map(), mats = new Map();
    model.traverse((o) => {
      if (o.isBone) this._bones.set(o.name, o);
      if (!o.isMesh) return;
      let l = 0;
      for (let p = o; p; p = p.parent) if (/_lod1/i.test(p.name)) l = 1;
      this._parts[l].push(o);
      const swap = (m) => {
        if (!mats.has(m)) {
          const nm = shaded(m, this.opts.materials, this.fade);
          mats.set(m, nm);
          this.materials[m.name || 'body'] = nm;
        }
        return mats.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      o.castShadow = this.opts.shadows !== false && !/^(eye|lash|mouth|teeth|gum|tongue)/i.test((Array.isArray(o.material) ? o.material[0] : o.material).name);
      o.receiveShadow = true;
      if (o.isSkinnedMesh) {
        // meshes bound to the same bones share one skeleton (one bone texture)
        const key = o.skeleton.bones.map((b) => b.uuid).join();
        if (skels.has(key)) o.skeleton = skels.get(key);
        else skels.set(key, o.skeleton);
        // one generous fixed bound: the pose moves far from the bind pose
        const s = new THREE.Sphere();
        o.geometry.computeBoundingSphere();
        s.copy(o.geometry.boundingSphere);
        // (quantized geometry: its units are not metres, the mesh's own matrix scales them back)
        o.updateWorldMatrix(true, false);
        const unit = o.matrixWorld.getMaxScaleOnAxis() || 1;
        s.radius = Math.max(s.radius, (lib.box.getSize(_v).length() * 0.5) / unit) * (this.opts.boundScale ?? 1.8);
        o.boundingSphere = s;
      }
      if (this.opts.layer !== undefined) o.layers.set(this.opts.layer);
    });
    this._snap = [...this._bones.values()].map((b) => ({ b, q: b.quaternion.clone(), p: b.position.clone(), s: b.scale.clone() }));
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.base = null; // current full-body action
    if (!this._parts[1].length) this._parts[1] = null;
    this._showLod(0);
    this.loaded = true;
    for (const f of this._pending.splice(0)) f();
    this.opts.onReady?.(this);
  }
  /** run now, or as soon as the model is there */
  whenReady(fn) {
    if (this.loaded) fn();
    else this._pending.push(fn);
    return this;
  }

  /** Bone (Object3D) by its Blender name; null while loading. */
  bone(name) {
    return this._bones.get(name) || this._bones.get(name.replace(/[.\s]/g, '')) || null;
  }
  boneWorld(name, out = new THREE.Vector3(), offset = null) {
    const b = this.bone(name);
    if (!b) return this.root.getWorldPosition(out);
    b.updateWorldMatrix(true, false);
    return offset ? out.copy(offset).applyMatrix4(b.matrixWorld) : out.setFromMatrixPosition(b.matrixWorld);
  }
  get clips() {
    return this.lib ? [...this.lib.clips.keys()] : [];
  }
  duration(clip) {
    return this.lib?.clips.get(clip)?.duration ?? 0;
  }

  // ------------------------------------------------------------- clips
  /**
   * Cross-fade the whole body to `clip`. { loop = true, fade = 0.35 s, speed = 1, from = 0..1 start phase,
   * sync = keep the phase of the running clip (gait changes), hold = stay on the last frame (default for non-loops) }.
   * Resolves when a non-looping clip ends (looping: at once).
   */
  play(clip, o = {}) {
    if (!this.loaded) {
      return new Promise((res) => this.whenReady(() => this.play(clip, o).then(res)));
    }
    const c = this.lib.clips.get(clip);
    if (!c) {
      console.warn(`[monsters] ${this.id}: no clip "${clip}" (${this.clips.join(', ')})`);
      return Promise.resolve(false);
    }
    const loop = o.loop !== false, fade = o.fade ?? 0.35;
    const a = this.mixer.clipAction(c);
    const prev = this.base;
    if (prev === a && a.isRunning() && loop) {
      a.setEffectiveTimeScale(o.speed ?? 1);
      return Promise.resolve(true);
    }
    const phase = o.sync && prev ? prev.time / Math.max(1e-3, prev.getClip().duration) : o.from ?? 0;
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = true;
    a.time = phase * c.duration;
    a.setEffectiveTimeScale(o.speed ?? 1);
    a.setEffectiveWeight(1);
    a.play();
    if (prev && prev !== a) {
      if (fade > 0) a.crossFadeFrom(prev, fade, false);
      else prev.stop();
    }
    this.base = a;
    this.clip = clip;
    return loop ? Promise.resolve(true) : this._finish(a);
  }
  setSpeed(k) {
    this.base?.setEffectiveTimeScale(k);
  }
  /**
   * Play `clip` additively on top of the body clip (scream, grin, head turn, hand): only the motion away
   * from the clip's first frame is added. { loop = false, fade = 0.2, speed = 1, weight = 1, hold = true }.
   */
  playOver(clip, o = {}) {
    if (!this.loaded) return new Promise((res) => this.whenReady(() => this.playOver(clip, o).then(res)));
    const src = this.lib.clips.get(clip);
    if (!src) {
      console.warn(`[monsters] ${this.id}: no clip "${clip}"`);
      return Promise.resolve(false);
    }
    const key = clip + '|add';
    let c = this.lib.clips.get(key);
    if (!c) {
      c = THREE.AnimationUtils.makeClipAdditive(src.clone());
      c.name = key;
      this.lib.clips.set(key, c);
    }
    const a = this.mixer.clipAction(c);
    a.blendMode = THREE.AdditiveAnimationBlendMode;
    a.reset();
    a.setLoop(o.loop ? THREE.LoopRepeat : THREE.LoopOnce, o.loop ? Infinity : 1);
    a.clampWhenFinished = o.hold !== false;
    a.setEffectiveTimeScale(o.speed ?? 1);
    a.setEffectiveWeight(o.weight ?? 1);
    a.fadeIn(o.fade ?? 0.2);
    a.play();
    this._over.set(clip, a);
    return o.loop ? Promise.resolve(true) : this._finish(a);
  }
  /** Fade out an additive clip started with playOver (all of them without a name). */
  stopOver(clip, fade = 0.3) {
    for (const [n, a] of this._over) if (!clip || n === clip) {
      a.fadeOut(fade);
      this._over.delete(n);
    }
  }
  _finish(a) {
    return new Promise((res) => {
      const on = (e) => {
        if (e.action !== a) return;
        this.mixer.removeEventListener('finished', on);
        res(true);
      };
      this.mixer.addEventListener('finished', on);
      const d = a.getClip().duration / Math.max(0.05, Math.abs(a.getEffectiveTimeScale()));
      // never leave a caller waiting on an action that was cut short by another clip
      (this._waits || (this._waits = [])).push({ t: d + 0.3, res });
    });
  }
  /** Fade the body clip out to the rest pose. */
  stop(fade = 0.3) {
    this.base?.fadeOut(fade);
    this.base = null;
    this.clip = null;
  }
  /** Freeze on one frame (sandbox, held poses). */
  pose(clip, t = 0) {
    this.whenReady(() => {
      this.mixer.stopAllAction();
      this.base = null;
      this.play(clip, { fade: 0, loop: true });
      this.base.time = t;
      this.base.setEffectiveTimeScale(0);
    });
  }

  // ------------------------------------------------------------- pose layers
  /** Turn the neck / head chain toward a target (Object3D | Vector3 | () => Vector3); null releases. */
  lookAt(target, { weight = 1, speed, unlimited } = {}) {
    const L = this.look;
    if (target) L.target = target;
    L.wT = target ? weight : 0;
    if (speed !== undefined) L.speed = speed;
    if (unlimited !== undefined) L.unlimited = unlimited;
  }
  setGhostMotion(name = 'none', { amount = 1, instant = false } = {}) {
    const p = MONSTER_MOTIONS[name];
    if (!p) return false;
    this.motion = name;
    for (const k of GM) {
      this.gmT[k] = k === 'slow' ? (p.slow ?? 1) : (p[k] || 0) * amount;
      if (instant) this.gm[k] = this.gmT[k];
    }
    return true;
  }
  /** Morph target on every mesh that has it. */
  setMorph(name, v) {
    this.whenReady(() => {
      for (const l of this._parts) for (const o of l || []) {
        const i = o.morphTargetDictionary?.[name];
        if (i !== undefined) o.morphTargetInfluences[i] = v;
      }
    });
  }
  morph(name) {
    for (const o of this._parts[0]) {
      const i = o.morphTargetDictionary?.[name];
      if (i !== undefined) return o.morphTargetInfluences[i];
    }
    return 0;
  }
  setOpacity(a) {
    this.opacity = this.fade.value = clamp(a, 0, 1);
    this.root.visible = a > 0.003;
  }
  /** Wetness response 0..1 of every material (times the world's own wetness), and gloss. */
  setWet(k) {
    this.whenReady(() => {
      for (const m of Object.values(this.materials)) setPaintedParams(m, { wet: m.userData.wetBase + (1 - m.userData.wetBase) * k });
    });
  }
  /** Force a LOD (0 | 1), or null for automatic by distance. */
  setLod(n = null) {
    this._force = n;
    if (n !== null) this._showLod(n);
  }
  _showLod(n) {
    if (!this._parts[1]) n = 0;
    this.lod = n;
    this._parts[0].forEach((o) => (o.visible = n === 0));
    this._parts[1]?.forEach((o) => (o.visible = n === 1));
  }

  _resolve(t, out) {
    if (typeof t === 'function') return out.copy(t());
    return t.isObject3D ? t.getWorldPosition(out) : out.copy(t);
  }
  /** rotate `bone` by the model-space rotation `d` */
  _rotModel(bone, d) {
    bone.updateWorldMatrix(true, false);
    this.model.getWorldQuaternion(_qr);
    bone.parent.getWorldQuaternion(_q3).premultiply(_qr.invert()); // parent in model space
    // local' = P^-1 d P local
    bone.quaternion.premultiply(_q3).premultiply(d).premultiply(_q3.invert());
  }
  _stepLook(dt) {
    const L = this.look;
    L.w += (L.wT - L.w) * Math.min(1, dt * 4);
    if (L.w < 0.002 || !L.target || !L.chain) return;
    const headName = L.chain[L.chain.length - 1], head = this.bone(headName);
    if (!head) return;
    this.model.updateWorldMatrix(true, true);
    const rest = this.lib.rest.get(headName);
    // current facing of the head in model space (rest facing = −Z)
    this.model.getWorldQuaternion(_qr).invert();
    head.getWorldQuaternion(_q).premultiply(_qr).multiply(_q2.copy(rest.q).invert());
    _v.set(0, 0, -1).applyQuaternion(_q);
    const cy = Math.atan2(-_v.x, -_v.z), cp = Math.asin(clamp(_v.y, -1, 1));
    // wanted facing
    head.getWorldPosition(_v2);
    this._resolve(L.target, _v).sub(_v2).applyQuaternion(_qr);
    let ty = Math.atan2(-_v.x, -_v.z), tp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
    if (!L.unlimited) {
      ty = clamp(ty, -(L.maxYaw ?? 1.25), L.maxYaw ?? 1.25);
      tp = clamp(tp, -(L.maxPitch ?? 0.9), L.maxPitch ?? 0.9);
    }
    const k = 1 - Math.exp(-(L.speed ?? 5) * dt);
    let dy = ty - L.yaw;
    if (L.unlimited) dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    L.yaw += dy * k;
    L.pitch += (tp - L.pitch) * k;
    const oy = Math.atan2(Math.sin(L.yaw - cy), Math.cos(L.yaw - cy)) * L.w, op = (L.pitch - cp) * L.w;
    const n = L.chain.length, tot = L.chain.reduce((s, _, i) => s + (L.share?.[i] ?? 1), 0);
    for (let i = 0; i < n; i++) {
      const b = this.bone(L.chain[i]);
      if (!b) continue;
      const s = (L.share?.[i] ?? 1) / tot;
      // yaw about model Y, pitch about the head's own right axis
      _q.setFromAxisAngle(_v.set(0, 1, 0), oy * s);
      _q2.setFromAxisAngle(_v.set(Math.cos(L.yaw), 0, -Math.sin(L.yaw)), op * s);
      this._rotModel(b, _q2.multiply(_q).clone());
    }
  }
  _stepMotion(dt) {
    const g = this.gm, T = this.time;
    const head = this.bone(this.opts.tiltBone || this.look.chain?.[this.look.chain.length - 1] || 'head');
    if (g.sway > 0.01) for (const n of this.opts.swayBones || []) {
      const b = this.bone(n);
      if (b) b.quaternion.multiply(_q.setFromEuler(_e.set(noise.noise2D(T * 0.23, n.length + 1.7) * 0.03 * g.sway, 0, noise.noise2D(T * 0.19, n.length + 8.1) * 0.035 * g.sway)));
    }
    if (g.twitch > 0.01) for (const [i, n] of (this.opts.twitchBones || []).entries()) {
      const b = this.bone(n), gate = 0.12 + 0.88 * smoothstep(0.1, 0.5, noise.noise2D(T * 1.6, i * 3.3 + 0.5));
      if (b) b.quaternion.multiply(_q.setFromEuler(_e.set(noise.noise2D(T * 4.6, i * 7.1) * 0.12 * g.twitch * gate, noise.noise2D(T * 3.9, i * 5.3 + 2) * 0.1 * g.twitch * gate, noise.noise2D(T * 4.2, i * 9.7) * 0.12 * g.twitch * gate)));
    }
    if (!head) return;
    if (g.jerks > 0.01 && Math.random() < dt * g.jerks * 0.9) this._jkT.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.7);
    // thrown aside like a weight on a neck: it swings over and comes back
    this._jkT.multiplyScalar(Math.exp(-dt * 3.5));
    for (let n = Math.max(1, Math.ceil(dt / 0.01)), h = Math.min(dt, 0.07) / n; n > 0; n--) { this._jkV.addScaledVector(_v.copy(this._jkT).sub(this._jk), 170 * h).multiplyScalar(Math.exp(-15 * h)); this._jk.addScaledVector(this._jkV, h); }
    this._tiltTimer -= dt;
    if (this._tiltTimer <= 0) {
      this._tiltT = g.holdTilt > 0.05 && Math.random() < 0.7 ? (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.4) * g.holdTilt : 0;
      this._tiltTimer = 2.5 + Math.random() * 4;
    }
    this._tilt += (this._tiltT - this._tilt) * Math.min(1, dt * (g.holdTilt > 0.5 ? 5 : 3));
    const roll = this._tilt + this._jk.z + (this.roll || 0);
    if (Math.abs(roll) + Math.abs(this._jk.x) + Math.abs(this._jk.y) > 1e-4) {
      // about the head's own axes, expressed in model space
      const rest = this.lib.rest.get(head.name);
      this.model.getWorldQuaternion(_qr).invert();
      head.getWorldQuaternion(_q).premultiply(_qr).multiply(_q2.copy(rest.q).invert());
      const d = new THREE.Quaternion().setFromEuler(_e.set(this._jk.x, this._jk.y, roll, 'YXZ'));
      this._rotModel(head, _q.clone().multiply(d).multiply(_q.clone().invert()));
    }
  }

  /** Advance everything (call once per frame). */
  step(dt) {
    if (!this.loaded || this.disposed) return;
    const g = this.gm;
    for (const k of GM) g[k] += (this.gmT[k] - g[k]) * Math.min(1, dt * 3);
    if (this._waits) {
      this._waits = this._waits.filter((w) => ((w.t -= dt) > 0 ? true : (w.res(true), false)));
    }
    if (!this.root.visible) { this._joints?.reset(); return; }
    if (this._force === null && this._parts[1]) {
      this.root.getWorldPosition(_v);
      const cam = engine.camera, d = _v.distanceTo(cam.getWorldPosition(_v2)) * Math.tan(((cam.fov || 60) * Math.PI) / 360) / 0.577;
      const D = this.lodDist;
      if (this.lod === 0 && d > D * 1.08) this._showLod(1);
      else if (this.lod === 1 && d < D * 0.95) this._showLod(0);
    }
    dt *= g.slow;
    this.time += dt;
    (this._joints ||= new JointWeight([...this._bones.values()], { max: 13, accel: 150 })).restore();
    // undo last frame's procedural layers: back to exactly what the mixer wrote (it skips unchanged values)
    for (const s of this._snap) {
      s.b.quaternion.copy(s.q);
      s.b.position.copy(s.p);
      s.b.scale.copy(s.s);
    }
    this.mixer.update(dt);
    for (const s of this._snap) {
      s.q.copy(s.b.quaternion);
      s.p.copy(s.b.position);
      s.s.copy(s.b.scale);
    }
    this.stretch?.(this, dt);
    this._stepLook(dt);
    this._stepMotion(dt);
    this.post?.(this, dt);
    this._joints.apply(dt);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.lib) this.lib.live--;
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.model);
    for (const m of Object.values(this.materials)) m.dispose();
    for (const l of this._parts) for (const o of l || []) o.skeleton?.dispose?.();
    this.root.removeFromParent();
  }
}
