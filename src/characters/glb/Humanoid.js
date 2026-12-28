// GLB Humanoid: same public API as src/characters/Humanoid.js (the contract in
// src/characters/index.js), built on the Quaternius bodies + UAL clips.
//
// Per frame (engine order 20):
//   restore mixer base -> AnimationMixer (crossfaded, speed-synced clips) -> save base ->
//   posture (age stoop / child) + breathing / micro-motion + action poses (local additive) ->
//   matrices -> look-at (chest/neck/head, human limits; ghosts unlimited via the post-skin twist) ->
//   two-bone IK (hands with grip/finger poses, feet) -> ghost layer (post) -> eyes -> face uniforms
//   (jaw/smile/brows/blink) -> hair springs -> held props -> outputs.
import * as THREE from 'three';
import { JointWeight } from './joints.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { engine } from '../../core/Engine.js';
import { settings } from '../../core/Settings.js';
import { clamp, lerp, damp, smoothstep, noise } from '../../core/math.js';
import { InstanceRig, CONTRACT_BONES, makeChain, solveTwoBone, makeEndBasis, setEndRotation } from './rig.js';
import { normalizeSpec } from './look.js';
import { clothColor } from './color.js';
import { Soft } from './soft.js';
import { Facial, EXTRA_EXPR } from './facial.js';
import { accessoryMaterial } from './materials.js';
import { wornAccessoryGeometry, heldGeometry, heldMaterial } from './accessories.js';
import { Life } from './life.js';
import { STRIDES } from './anim.js';
import { AnimController } from './anim.js';
import { Cigarette } from './cigarette.js';
import { buildPhone } from './phone.js';
import { buildClothBag } from './clothbag.js';
import { sneakerGeometry } from './sneakers.js';
import { ActionPlayer, cigRest } from './actions.js';
import { GhostLayer, GHOST_MOTIONS } from './ghost.js';
import { MH } from './mhpack.js';
import { buildPerson, personTemplate, personLod, personNoMouth, releasePerson, farView } from './mhperson.js';
import { mhRecipe, mhSkinKey, mhDefaults } from './mhrecipe.js';
import { solveTubeGrip, solveSheetGrip, solvePinchGrip, heldSheet, handSize, flexAxis } from './grip.js';
import { makeMHUniforms, mhBodyMaterial, mhEyeMaterial, driveMHFace, MORPH_CHANNELS } from './mhmaterials.js';
import { sharedMHClips } from './assets.js';

const _sheetM = new THREE.Matrix4(), _sheetR = new THREE.Matrix4();
const _ikWas = new THREE.Vector3(); // last hand target, world space
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/** Far LOD beyond this many metres (at the default 72° field of view; zoomed lenses scale it). */
export const LOD_DISTANCE = 12;
const MOUTH_DISTANCE = 6; // teeth / tongue are never drawn beyond this (screen-scaled like the LOD)
const REF_TAN = Math.tan((72 * Math.PI) / 360);

let _camPos = new THREE.Vector3();

const _gm = new THREE.Matrix4(), _ga = new THREE.Vector3(), _gb = new THREE.Vector3(); // tube grip scratch
const _tf = {}; // thumb flexion axes

export class HumanoidGLB {
  constructor(spec = {}, internal = {}) {
    this.spec = spec;
    this.isGLB = true;
    this.root = new THREE.Group();
    this.root.name = 'humanoid-glb:' + (spec.id || 'anon');
    this.expression = { smile: 0, sad: 0, fear: 0, anger: 0, creepy: 0, surprise: 0 };
    this.ghost = { neckTwist: 0, headRoll: 0, headPitch: 0, backbend: 0, armTwist: 0, jitter: 0, levitate: 0, mouthStretch: 0, limbBreak: 0, crawl: 0, stretch: 0 };
    this.headPosition = new THREE.Vector3();
    this.eyePosition = new THREE.Vector3();
    this.mode = 'stand';
    this.bones = {};
    this.disposed = false;
    this.time = Math.random() * 100;
    if (internal.source) this._initDouble(internal.source, internal.overrides || {});
    else this._build(spec);
    this._off = engine.onUpdate((dt) => this.update(dt), internal.source ? 21 : 20);
  }

  // ======================================================================= build
  _build(spec) {
    if (!MH.ready) throw new Error('[characters] call await loadCharacterAssets() before creating characters');
    this._buildMH(spec);
  }

  /** MakeHuman body: blended T-posed bodies + fitted proxies + clothes shells (mhperson.js). */
  _buildMH(spec0) {
    const spec = mhDefaults(spec0);
    const look = (this.look = normalizeSpec(spec));
    const recipe = (this.recipe = mhRecipe(spec, look));
    if (!look.posture && recipe.look?.posture) look.posture = recipe.look.posture;
    const person = (this.person = buildPerson(recipe));
    const t = (this.t = personTemplate(person, sharedMHClips));
    this.isMH = true;
    const rig = (this.rig = new InstanceRig(t));
    this.inner = new THREE.Group();
    this.inner.name = 'glb-inner';
    this.inner.rotation.y = Math.PI; // model space faces +Z, ours -Z
    this.root.add(this.inner);
    for (const b of rig.roots) this.inner.add(b);
    this.headScale = 1;
    this.scale = look.height / t.height;
    this._legRatio = t.Gp[t.index.pelvis].y / 0.949; // clip ground speeds are for the 1.81 m Quaternius template
    this.inner.scale.setScalar(this.scale);
    for (const b of rig.bones) this.bones[b.name] = b;
    for (const [k, n] of Object.entries(CONTRACT_BONES)) if (rig.byName[n]) this.bones[k] = rig.byName[n];
    const hb = rig.bone('Head');
    this.jaw = new THREE.Object3D();
    this.jaw.name = 'jaw';
    this.jaw.position.copy(t.face.mouth.clone().sub(t.Gp[t.index.Head]).applyQuaternion(t.Gq[t.index.Head].clone().invert()));
    hb.add(this.jaw);
    this.bones.jaw = this.jaw;
    // ---- uniforms / textures / shader look
    const U = (this.U = makeMHUniforms(t, person));
    // gentler expression shapes on children's small faces and on elders (see driveMHFace)
    this._exprAmp = (1 - 0.35 * (look.child || 0)) * (1 - 0.25 * (look.old || 0));
    const tex = MH.tex;
    const skinKey = mhSkinKey(look);
    U.uSkinMap.value = tex.skins[skinKey] || Object.values(tex.skins).find(Boolean) || null;
    U.uHairMap.value = tex.hair;
    U.uPartsMap.value = tex.parts;
    const sc = new THREE.Color(look.skin);
    const avg = tex.skinAvg[skinKey] || [0.6, 0.35, 0.22];
    sc.lerp(new THREE.Color().setScalar(sc.r * 0.2126 + sc.g * 0.7152 + sc.b * 0.0722), 0.16); // the hues of the tone table are stronger than living skin
    U.uSkinCol.value.copy(sc);
    if (recipe.look?.browShape) U.uBrow.value.set(...recipe.look.browShape);
    this._rest = Object.entries(recipe.look?.rest || {}).map(([k, v]) => [MORPH_CHANNELS.indexOf(k), v]);
    U.uSkinTint.value.set(clamp(sc.r / avg[0], 0.15, 3), clamp(sc.g / avg[1], 0.15, 3), clamp(sc.b / avg[2], 0.15, 3));
    U.uHairCol.value.set(look.hair.color);
    const lx = recipe.look || {};
    const male = look.sex === 'm' ? 1 : 0;
    U.uLook.value.set((lx.stubble || 0) * male * (look.child > 0.3 ? 0 : 1), lx.thin || 0, lx.bald || 0, lx.sweat || 0);
    U.uRoots.value = lx.shaved ? 0.2 : recipe.hair ? 1 - (lx.thin || 0) * 0.45 : 0;
    // the relief of an old face by age (faint folds already on the young), blood, pores, brow density
    const ag = look.age, wr = look.child > 0.3 ? 0.03 : ag < 45 ? 0.1 + 0.2 * Math.max(0, (ag - 20) / 25) : 0.3 + 0.85 * Math.min(1, (ag - 45) / 27);
    U.uRel.value.set(lx.relief ?? wr * (male ? 1 : 0.55), look.child > 0.3 ? 0.4 : 0.6, look.child > 0.3 ? 0.4 : male ? 1.1 : 0.8, lx.brows ?? (male ? 0.72 : 0.42) - 0.16 * look.old);
    U.uGrey.value = lx.grey ?? clamp((ag - 42) / 40, 0, 0.85);
    U.uLook2.value.set(look.old, (lx.moustache || 0) * male, male, look.face.wrinkles);
    // hand relief: smooth on children, softer on young women, deeper with age and hard work
    U.uHandK.value.x = (look.child > 0.3 ? 0.35 : male ? 0.95 : 0.7) + look.old * 0.45;
    this._placeMarks(lx.marks || [], person, t);
    const gh = look.ghost;
    const eyeStyle = gh?.eyes && gh.eyes !== 'normal' ? gh.eyes : 'normal';
    this._mhBase = {
      veins: gh ? gh.veins ?? (gh.pale || 0) * 0.45 : 0,
      pupils: gh ? gh.pupils ?? (gh.pale > 0.6 ? 0.55 : 0) : 0,
      veil: gh ? gh.hairOverFace || 0 : 0,
      eyeStyle: { normal: 0, black: 1, glow: 2, milky: 3, white: 3 }[eyeStyle] ?? 0,
    };
    if (gh) {
      U.uGhost.value.set(gh.pale || 0, gh.eyes === 'black' ? 1 : (gh.pale || 0) * 0.35, gh.wet || 0, gh.eyes === 'black' ? 1 : 0);
      U.uStain.value.set(gh.bloodStains || 0, 0, 0, 0);
      U.uGhost2.value.set(this._mhBase.veins, this._mhBase.pupils, gh.decay || 0, this._mhBase.eyeStyle);
      U.uVeil.value.set(this._mhBase.veil, 0, 0, 0);
    }
    // ---- clothes: colours, prints and weave of the cut garments, wear and grime
    const g = recipe.gar;
    g.cols.forEach((c, i) => clothColor(U.uGarCol.value[i], c));
    g.prints.forEach((v, i) => U.uGarPrint.value[i].set(...v));
    U.uGarK.value.set(...g.k);
    clothColor(U.uShoeCol.value, '#4a3a2c');
    this.materials = { body: mhBodyMaterial(U, { map: tex.parts, wet: 0.1 + (gh?.wet || 0) * 0.5 }) };
    this.body = new THREE.SkinnedMesh(person.geo, this.materials.body);
    this.body.name = 'body';
    this.body.bind(rig.skeleton, new THREE.Matrix4());
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.inner.add(this.body);
    // ---- eyes
    this.materials.eyes = mhEyeMaterial(U, tex.eye, { glow: eyeStyle === 'glow' });
    this.eyes = new THREE.SkinnedMesh(person.eyeGeo, this.materials.eyes);
    this.eyes.name = 'eyes';
    this.eyes.bind(rig.skeleton, new THREE.Matrix4());
    this.inner.add(this.eyes);
    // ---- worn accessories
    const wg = wornAccessoryGeometry(t, look, person);
    if (wg) {
      this.materials.acc = accessoryMaterial(U);
      this.worn = new THREE.SkinnedMesh(wg, this.materials.acc);
      this.worn.name = 'accessories';
      this.worn.bind(rig.skeleton, new THREE.Matrix4());
      this.worn.castShadow = true;
      this.inner.add(this.worn);
    }
    // closed shoes (sneakers.js), their own skinned draw: visible in first person too
    const shod = look.outfit.shoes === 'shoes' || look.outfit.shoes === 'school';
    if (shod || look.acc.includes('sneakers')) {
      const sg = sneakerGeometry(t, person.geo, person.key);
      if (sg) {
        this.materials.shoes = accessoryMaterial(U, { roughness: 0.62 });
        if (!look.acc.includes('sneakers')) this.materials.shoes.color.set(look.child > 0.2 || look.outfit.type === 'singer' ? '#2c2927' : '#6f5e4e'); // plain dark or brown leather
        this.shoes = new THREE.SkinnedMesh(sg, this.materials.shoes);
        this.shoes.name = 'sneakers';
        this.shoes.bind(rig.skeleton, new THREE.Matrix4());
        this.shoes.castShadow = true;
        this.inner.add(this.shoes);
      }
    }
    this._setupCulling();
    this.held = {};
    this._initRuntime();
    // ghost look parameters that live in the ghost layer (uncanny, blink desync...)
    if (gh) {
      const g0 = {};
      for (const k of ['uncanny', 'blinkDesync', 'snapTilts', 'breathStop', 'hairOverFace', 'veilGap', 'pupils']) if (gh[k] !== undefined) g0[k] = gh[k];
      if (gh.uncanny === undefined) g0.uncanny = clamp((gh.pale || 0) - 0.3, 0, 1) * 0.45;
      if (gh.blinkDesync === undefined && (gh.pale || 0) > 0.5) g0.blinkDesync = 0.6;
      if (gh.type === 'emaciated') Object.assign(g0, { snapTilts: gh.snapTilts ?? 0.6, stretch: 0.25 });
      if (gh.type === 'hunched') Object.assign(g0, { snapTilts: gh.snapTilts ?? 0.4 });
      if (gh.type === 'child') Object.assign(g0, { stare: 1, snapTilts: gh.snapTilts ?? 0.5 });
      if (gh.type === 'drowned') Object.assign(g0, { breathStop: 1, hairOverFace: gh.hairOverFace ?? 0.8 });
      if (gh.type === 'hairOverFace') Object.assign(g0, { hairOverFace: gh.hairOverFace ?? 1, breathStop: 1 });
      if (gh.type === 'crushed') Object.assign(g0, { limbBreak: 0.6, jitter: 0.3, headRoll: 0.4 });
      const crush = gh.crush ?? (gh.type === 'crushed' ? 1 : 0);
      if (crush) this._gore.tgt.crush = this._gore.cur.crush = crush;
      this.ghostLayer.setTargets(g0, 100);
      this._ghostBase = g0;
      // calm by default: subtle versions of the uncanny motion (encounters escalate with setGhostMotion)
      this.setGhostMotion(gh.motion || 'calm', { instant: true });
    }
    const hand = { basket: 'L', clothBag: 'L', lunchbox: 'R', umbrella: 'R', cigarette: 'R', garland: look.acc.includes('basket') || look.acc.includes('clothBag') ? 'R' : 'L' };
    for (const a of look.acc) if (a === 'clothBag' || heldGeometry(a)) this.holdItem(a, hand[a] || 'R');
  }

  /**
   * Frustum culling for the skinned parts. SkinnedMesh culls with its OWN boundingSphere, which three
   * otherwise computes once by CPU-skinning every vertex in whatever pose the first frame has. A fixed
   * bind-pose sphere (model space, generous enough for any pose: arms up, sitting, lying, crawling)
   * is shared by the body, eyes and accessories, so an off-screen or hidden character costs no draw
   * call and no skeleton upload. The body's onBeforeRender records the last frame it was drawn (by any
   * camera, mirrors included) for the update throttle.
   */
  _setupCulling() {
    const h = this.t.height;
    const sphere = (this._cullSphere = new THREE.Sphere(new THREE.Vector3(0, h * 0.48, 0), h * 0.85));
    for (const m of [this.body, this.eyes, this.worn, this.shoes]) {
      if (!m) continue;
      m.boundingSphere = sphere;
      m.frustumCulled = true;
    }
    this._drawnFrame = -1;
    this.body.onBeforeRender = () => { this._drawnFrame = engine.frame; };
    this._mouthOn = true;
    this._mouthHold = 0;
  }

  /** moles / scars at named face anchors, snapped onto the skin (nearest body vertex) */
  _placeMarks(marks, person, t) {
    const out = this.U.uMarks.value;
    const lm = person.lm, n = lm.noseTip, e = t.eyes, m = t.face.mouth;
    const anchors = {
      cheekL: [0.038, n.y - 0.004, n.z - 0.035], cheekR: [-0.038, n.y - 0.004, n.z - 0.035], jawL: [0.05, m.y - 0.02, m.z - 0.05],
      chinL: [0.014, lm.chin.y + 0.006, lm.chin.z], chinR: [-0.014, lm.chin.y + 0.006, lm.chin.z], lipL: [0.022, m.y + 0.012, m.z - 0.008],
      noseR: [-0.014, n.y + 0.004, n.z - 0.012], templeL: [0.06, e[0].y + 0.022, e[0].z - 0.03], browL: [e[0].x + 0.004, e[0].y + 0.024, e[0].z],
    };
    const P = person.P;
    const nb = P.length / 3;
    marks.slice(0, 4).forEach(([kind, where, size], i) => {
      const a = anchors[where];
      if (!a) return;
      let best = 1e9, bi = 0;
      for (let v = 0; v < nb; v++) {
        const dx = P[v * 3] - a[0], dy = P[v * 3 + 1] - a[1], dz = P[v * 3 + 2] - a[2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < best) { best = d; bi = v; }
      }
      out[i].set(P[bi * 3], P[bi * 3 + 1], P[bi * 3 + 2], kind === 'scar' ? -(size || 0.01) : size || 0.0015);
    });
  }

  _initRuntime() {
    const t = this.t, rig = this.rig;
    this.anim = new AnimController(this);
    this.actions = new ActionPlayer(this);
    this.ghostLayer = new GhostLayer(this);
    this.chains = {
      L: makeChain(rig, 'upperarm_l', 'lowerarm_l', 'hand_l', new THREE.Vector3(0, 0, 1)),
      R: makeChain(rig, 'upperarm_r', 'lowerarm_r', 'hand_r', new THREE.Vector3(0, 0, 1)),
      FL: makeChain(rig, 'thigh_l', 'calf_l', 'foot_l', new THREE.Vector3(0, 0, -1)),
      FR: makeChain(rig, 'thigh_r', 'calf_r', 'foot_r', new THREE.Vector3(0, 0, -1)),
    };
    this.handBasis = { L: makeEndBasis(rig, 'hand_l', X, new THREE.Vector3(0, -1, 0)), R: makeEndBasis(rig, 'hand_r', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)) };
    this.footBasis = { L: makeEndBasis(rig, 'foot_l', Z, Y), R: makeEndBasis(rig, 'foot_r', Z, Y) };
    this.ik = { hand: { L: this._slot(), R: this._slot() }, foot: { L: this._slot(), R: this._slot() } };
    this.req = { L: null, R: null, FL: null, FR: null }; // per-frame procedural IK requests (actions)
    this._ikPrev = { L: { p: new THREE.Vector3(), has: false }, R: { p: new THREE.Vector3(), has: false } };
    this._poleS = { L: { d: new THREE.Vector3(), has: false }, R: { d: new THREE.Vector3(), has: false } };
    this.lookS = { target: null, weight: 0, w: 0, speed: 4, eyesOnly: false, unlimited: false, yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0, sacT: 0, sacY: 0, sacP: 0, pos: new THREE.Vector3(), has: false, lock: 0 };
    this.faceS = { blinkT: 1 + Math.random() * 3, blinking: 0, jaw: 0, jawT: 0, talkT: 0, talk: false, amp: 1, expr: { smile: 0, sad: 0, fear: 0, anger: 0, creepy: 0, surprise: 0, ...EXTRA_EXPR }, closed: 0 };
    this.groundFn = null;
    const gh = this.look.ghost;
    const heavy = gh && gh.bloodStains > 0.45 && gh.decay > 0.3 ? 1 : 0;
    this._gore = { cur: { bleedEyes: 0, bleedMouth: 0, amount: 0, crush: heavy }, tgt: { bleedEyes: 0, bleedMouth: 0, amount: 0, crush: heavy }, speed: 0.6, wound: null };
    this.walk = null;
    this.opacity = 1;
    this._lastPos = new THREE.Vector3();
    this._hasLast = false;
    this._rootInv = new THREE.Matrix4();
    this._lod = 'hi';
    this._accDt = 0;
    this._frame = (Math.random() * 7) | 0;
    this.restPelvis = t.restPos[t.index.pelvis].clone();
    // loose cloth and long hair (soft.js), direct face controls (facial.js)
    this.soft = new Soft(this);
    this.face = new Facial();
    this.anim.setMode('stand');
    this.update(0);
  }
  _slot() { return { target: null, weight: 0, w: 0, blend: 0.3, grip: 0, gripW: 0, pole: null, orient: true, pos: new THREE.Vector3() }; }

  // ======================================================================= public API
  setMode(mode, opts = {}) {
    const SEAT = ['sit', 'sitCar', 'drive', 'ride'];
    if (this._out && !this._out.up) {
      // still turning on the car seat (_climbOut): he gets up when his feet are out of the door
      if (['stand', 'idle', 'walk', 'run'].includes(mode)) { this.mode = mode; this._out.next = [mode, opts]; return; }
      this._out = null;
    }
    // rising from a seat: lean forward over the feet, push up, settle (a real stand-up, not a morph)
    if (SEAT.includes(this.mode) && !SEAT.includes(mode) && mode !== 'lie' && !opts.instant) this._rise = { t: 0, dur: 0.85, kind: 'up' };
    this.mode = mode;
    this.anim.setMode(mode, opts);
    if (['sit', 'sitCar', 'drive', 'ride', 'lie'].includes(mode)) this.walk = null;
  }

  walkTo(pos, opts = {}) {
    if (this.walk?.resolve) this.walk.resolve(false);
    const target = pos.isVector3 ? pos.clone() : new THREE.Vector3(pos.x, pos.y ?? 0, pos.z);
    const run = !!opts.run;
    const gait = opts.gait || (run ? 'run' : 'walk');
    const base = gait === 'sprint' ? 6.5 : run ? 3.2 : (this.look.old > 0.4 ? 0.6 : this.look.posture === 'slouch' ? 0.75 : 1.08) * (1 - this.look.child * 0.1);
    return new Promise((resolve) => {
      this.walk = { target, speed: opts.speed ?? base, run, onArrive: opts.onArrive, faceAtEnd: opts.faceAtEnd, resolve, gait };
      this.setMode(this._walkMode(this.walk), { gait });
    });
  }
  stopWalking() {
    if (this.walk) { const w = this.walk; this.walk = null; w.resolve?.(false); }
    if (['walk', 'run', 'sprint'].includes(this.mode)) this.setMode('stand');
  }

  lookAt(target, opts = {}) {
    const L = this.lookS;
    L.target = target || null;
    L.weight = target ? opts.weight ?? 1 : 0;
    L.speed = opts.speed ?? 4;
    L.eyesOnly = !!opts.eyesOnly;
    L.unlimited = !!opts.unlimited;
    L.lock = opts.lock ? 1 : 0;
  }

  setHandTarget(side, target, opts = {}) {
    const s = this.ik.hand[side];
    s.target = target || null;
    s.weight = target ? opts.weight ?? 1 : 0;
    s.blend = opts.blend ?? 0.3;
    s.grip = opts.grip ?? s.grip ?? 0;
    s.pole = opts.poleHint || null;
    s.orient = opts.orient !== false;
    s.along = opts.along || null; // optional world dirs (Vector3) for the fingers / palm
    s.palm = opts.palm || null;
    s.fingers = opts.fingers || null;
    // a real tube in the hand: { r, axis } with the axis in the target's own frame (grip.js closes on it)
    s.tube = opts.tube || null;
  }
  setFootTarget(side, target, opts = {}) {
    const s = this.ik.foot[side];
    s.target = target || null;
    s.weight = target ? opts.weight ?? 1 : 0;
    s.blend = opts.blend ?? 0.25;
    s.orient = opts.orient !== false;
  }
  setGroundFn(fn) { this.groundFn = fn; }

  /** Sit on an anchor (seat surface point, facing its -Z). opts.pose 'sit'|'sitCar'|'drive'|'ride'. */
  /** eased root move onto a seat (sitAt): horizontal first, the drop late, a duck under a car roof */
  _updateSeatMove(dt) {
    const M = this._seatMove;
    if (!M || dt <= 0) return;
    M.t += dt;
    const u = clamp(M.t / M.dur, 0, 1);
    const ease = (x) => x * x * (3 - 2 * x);
    const kh = ease(clamp(u / 0.75, 0, 1)), kv = ease(clamp((u - 0.25) / 0.75, 0, 1));
    const r = this.root;
    r.position.set(lerp(M.p0.x, M.p1.x, kh), lerp(M.p0.y, M.p1.y, kv), lerp(M.p0.z, M.p1.z, kh));
    r.quaternion.copy(M.q0).slerp(M.q1, ease(clamp(u / 0.6, 0, 1)));
    if (u >= 1) { r.position.copy(M.p1); r.quaternion.copy(M.q1); this._seatMove = null; }
  }

  sitAt(anchor, opts = {}) {
    this.walk = null;
    // where the body is now (world), to ease from it onto the seat instead of teleporting
    let from = null;
    if (this.root.parent && this.root.visible !== false && !opts.instant && (opts.blend ?? 0.6) > 0.05) {
      this.root.updateWorldMatrix(true, false);
      from = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
      this.root.matrixWorld.decompose(from.p, from.q, _v4);
    }
    anchor.add(this.root);
    const pose = opts.pose || 'sit';
    this.setMode(pose, { blend: opts.blend ?? 0.6 });
    this.root.quaternion.identity();
    // seat contact ~9 cm under the pelvis joint of the sitting clip
    const clip = this.anim.clipOf(this.anim.baseClip());
    const pp = pelvisOf(clip, this.t);
    const s = this.scale;
    this.root.position.set(pp.x * s, -(pp.y - 0.095) * s, pp.z * s + (opts.back ?? 0));
    this._seated = anchor;
    this._seatMove = null;
    if (from) {
      anchor.updateWorldMatrix(true, false);
      const inv = _m.copy(anchor.matrixWorld).invert();
      const p0 = from.p.clone().applyMatrix4(inv);
      const dist = p0.distanceTo(this.root.position);
      if (dist > 0.03 && dist < 2.5) {
        anchor.getWorldQuaternion(_q);
        const q0 = _q.invert().multiply(from.q);
        // a short turn-and-lower: over the seat first, then down (longer for a car: duck in and slide)
        const dur = opts.transition ?? clamp(0.5 + dist * 0.45, 0.6, pose === 'sitCar' || pose === 'drive' ? 1.4 : 1.1);
        this._seatMove = { t: 0, dur, p0, q0, p1: this.root.position.clone(), q1: this.root.quaternion.clone(), car: pose === 'sitCar' || pose === 'drive' };
        this.root.position.copy(p0); this.root.quaternion.copy(q0);
        this._rise = { t: 0, dur, kind: this._seatMove.car ? 'duck' : 'down' };
      }
    }
  }

  detach(parent = engine.scene) {
    this.root.updateWorldMatrix(true, false);
    // out of a car the game puts him beside the door at once: he is seen climbing out to there (_climbOut)
    if (this._seated && this.anim.mode === 'sitCar' && !this.noThrottle && this._shownInTree()) this._out = { t: -1, dur: 1.35, up: false, next: null, p: this.root.getWorldPosition(new THREE.Vector3()), q: this.root.getWorldQuaternion(new THREE.Quaternion()) };
    parent.attach(this.root);
    _e.setFromQuaternion(this.root.quaternion, 'YXZ');
    this.root.rotation.set(0, _e.y, 0);
    this._seated = null;
  }

  /** the body eases from the car seat to where the root already stands, ducking under the roof, feet first */
  _climbOut(dt) {
    const O = this._out, r = this.root, I = this.inner, HOLD = 0.42;
    const rise = () => {
      O.up = true;
      if (!O.next) return;
      if (O.t >= 0) this._rise = { t: 0, dur: (O.dur - HOLD) * 1.1, kind: 'duck' };
      this.anim.setMode(...O.next);
    };
    if (O.t < 0) {
      r.updateWorldMatrix(true, false);
      const d = _v.setFromMatrixPosition(r.matrixWorld).distanceTo(O.p);
      if (d < 0.25 || d > 2.4 || this._seated) { rise(); this._out = null; return; }
      O.t = 0;
    }
    O.t += dt;
    if (!O.up && O.t > HOLD) rise();
    I.rotation.y = Math.PI;
    if (O.t >= O.dur) { this._out = null; I.position.x = I.position.z = 0; return; }
    // on the seat: a turn to the door and a slide to its edge; then out and up
    const a = smoothstep(0, HOLD * 1.2, O.t), b = smoothstep(HOLD * 0.8, O.dur, O.t), e = 0.25 * a + 0.75 * b;
    r.getWorldQuaternion(_q);
    const off = _v.copy(O.p).sub(_v2.setFromMatrixPosition(r.matrixWorld)).applyQuaternion(_q3.copy(_q).invert()).divideScalar(Math.max(0.01, r.scale.y));
    I.position.x = off.x * (1 - e); I.position.z = off.z * (1 - e); I.position.y += off.y * (1 - smoothstep(0.1, 0.7, b));
    const f = _v2.set(0, 0, -1).applyQuaternion(_q3.multiply(O.q)); // the way he sat, seen from the root now
    I.rotation.y = Math.PI + Math.atan2(-f.x, -f.z) * (1 - a);
  }

  setTalking(talking, amplitude = 1) {
    this.faceS.talk = !!talking;
    this.faceS.amp = amplitude;
    this.anim.talking = !!talking;
  }
  setExpression(e) { Object.assign(this.expression, e); }
  setGhost(g, speed = 3) { this.ghostLayer.setTargets(g, speed); }
  /**
   * Ghost behaviour preset (see GHOST_MOTIONS in ghost.js): 'calm' (default for ghosts: subtle), 'stopMotion',
   * 'tiltHold', 'glide', 'wrongLimbs', 'longStride', 'backwards', 'breathless', 'crawl', 'headRaise',
   * 'watcher', 'gape', 'nightmare', 'none'. Keys the previous preset set return to the ghost's own defaults.
   * opts: { amount 0..1 (scale, default 1), speed (blend rate, default 4), instant, plus preset options:
   *   crawl { speed m/s, target }, headRaise { duration s, from rad, eye 'left'|'right' } }
   * Returns false for an unknown name.
   */
  setGhostMotion(name = 'calm', opts = {}) {
    const p = GHOST_MOTIONS[name];
    if (!p) { console.warn('[characters-glb] unknown ghost motion', name); return false; }
    const gl = this.ghostLayer, base = this._ghostBase || {}, amt = opts.amount ?? 1;
    const g = {};
    for (const k of this._gmKeys || []) g[k] = base[k] ?? 0;
    for (const [k, v] of Object.entries(p.set)) {
      const b = base[k] ?? 0;
      g[k] = v >= 0 && b >= 0 ? Math.max(b, v * amt) : v * amt;
    }
    this._gmKeys = Object.keys(p.set);
    gl.setTargets(g, opts.instant ? 100 : opts.speed ?? 4);
    if (this._gmAction && this._gmAction !== p.action) this.actions.stop(this._gmAction);
    this._gmAction = p.action || null;
    if (p.action) this.actions.play(p.action, opts);
    gl.startMotion(name, opts);
    this._gaitScale = 1;
    if (this.walk && !['sit', 'sitCar', 'drive', 'ride', 'lie'].includes(this.mode)) this.setMode(this._walkMode(this.walk), { gait: this.walk.gait });
    this.ghostMotion = name;
    return true;
  }
  _walkMode(w) {
    const gv = this.ghostLayer.tgt;
    if (this._gmAction === 'wrongCrawl' || (gv.glide > 0.5 && w.gait !== 'sprint')) return 'float';
    return w.gait === 'sprint' ? 'sprint' : w.run ? 'run' : 'walk';
  }
  /** Reveal gore at runtime: { bleedEyes 0..1, bleedMouth 0..1, wound:'neck'|'head'|'chest'|null, amount 0..1, crush 0..1, speed } */
  setGore(g = {}) {
    const G = this._gore;
    for (const k of ['bleedEyes', 'bleedMouth', 'amount', 'crush']) if (g[k] !== undefined) G.tgt[k] = g[k];
    if (g.speed !== undefined) G.speed = g.speed;
    if (g.wound !== undefined) {
      G.wound = g.wound;
      const t = this.t, I = t.index, e = t.eyeMid;
      const U = this.U.uGoreW.value;
      if (g.wound === 'neck') U.set(0, 0, 0, 1);
      else if (g.wound === 'head') U.set(-0.045, e.y + 0.05, e.z + 0.005, 2);
      else if (g.wound === 'chest') U.set(0.03, t.Gp[I.spine_03].y + 0.06, t.Gp[I.spine_03].z + 0.13, 3);
      else U.set(0, 0, 0, 0);
    }
  }
  play(name, opts = {}) { return this.actions.play(name, opts); }
  stop(name) { this.actions.stop(name); }

  setLayer(layer) {
    this.root.traverse((o) => o.layers.set(layer));
    this._layer = layer;
  }
  createReflectionDouble(ghostOverrides = {}) { return new HumanoidGLB(this.spec, { source: this, overrides: ghostOverrides }); }
  setVisible(v) { this.root.visible = v; }
  setOpacity(a) {
    a = clamp(a, 0, 1);
    if (a === this.opacity) return;
    this.opacity = a;
    const fade = a < 0.999;
    for (const m of this._allMaterials()) {
      if (m.userData.baseTransparent === undefined) { m.userData.baseTransparent = m.transparent; m.userData.baseDepthWrite = m.depthWrite; }
      const was = m.transparent;
      m.transparent = fade || m.userData.baseTransparent;
      m.opacity = a;
      m.depthWrite = fade ? a > 0.6 : m.userData.baseDepthWrite;
      if (was !== m.transparent) m.needsUpdate = true;
    }
    this.root.visible = a > 0.002;
  }
  _allMaterials() { return Object.values(this.materials || {}); }

  /** Attach a held prop ('basket','lunchbox','umbrella','cigarette','garland','coins','paper','amulet','keys','coffee'). */
  holdItem(kind, side = 'R') {
    this.dropItem(kind);
    let mesh, cig = null, phone = null;
    if (kind === 'cigarette') {
      // a real, burning cigarette (cigarette.js): ember, ash, smoke
      cig = new Cigarette(this);
      mesh = cig.root;
    } else if (kind === 'phone') {
      // a modelled smartphone with a lit, cracked screen (phone.js)
      phone = buildPhone();
      mesh = phone.root;
    } else if (kind === 'clothBag') {
      // soft indigo cloth market bag (clothbag.js), photographed CC0 linen
      mesh = buildClothBag();
    } else {
      const geo = heldGeometry(kind);
      if (!geo) return null;
      if (!this.materials.held) this.materials.held = heldMaterial(true);
      mesh = new THREE.Mesh(geo, this.materials.held);
      mesh.castShadow = true;
    }
    mesh.name = 'held:' + kind;
    let hand = this.rig.bone(side === 'L' ? 'hand_l' : 'hand_r');
    // the cigarette rides the index finger's middle phalanx (it follows the finger curl, between index
    // and middle), everything else the palm
    const fingerName = side === 'L' ? 'index_02_l' : 'index_02_r';
    const onFinger = kind === 'cigarette' && this.t.index[fingerName] !== undefined;
    if (onFinger) hand = this.rig.bone(fingerName);
    const grip = new THREE.Object3D();
    hand.add(grip);
    grip.add(mesh);
    const hang = ['basket', 'clothBag', 'lunchbox', 'garland', 'coffee', 'keys'].includes(kind);
    const sx = side === 'L' ? 1 : -1;
    // grip point in the hand's rest frame: palm centre, slightly under the palm
    const t = this.t;
    const hi = onFinger ? t.index[fingerName] : t.index[side === 'L' ? 'hand_l' : 'hand_r'];
    const inv = t.Gq[hi].clone().invert();
    const off = new THREE.Vector3(sx * 0.075, -0.03, 0.005);
    // between the index and middle fingers at their middle joints (index is the front finger, +Z)
    if (kind === 'cigarette') off.set(onFinger ? sx * 0.011 : sx * 0.113, 0.0005, onFinger ? -0.0105 : 0.014);
    if (kind === 'umbrella') off.set(sx * 0.07, -0.025, 0.01);
    if (kind === 'paper' || kind === 'coins' || kind === 'amulet') off.set(sx * 0.085, -0.03, -0.01);
    if (kind === 'phone') off.set(sx * 0.072, -0.03, 0.004); // lying in the palm, back against it
    grip.position.copy(off.applyQuaternion(inv)).multiplyScalar(1 / (hand.scale.x || 1));
    // base orientation (hand rest frame): items' +Y along the fingers' up-side
    // through the gap between the fingers, across the palm plane: filter on the palm side (toward the
    // lips when the palm faces the face), the ember out past the back of the hand
    if (kind === 'cigarette') grip.quaternion.copy(inv).multiply(_q.setFromEuler(_e.set(0, 0, sx * 0.12)));
    else if (kind === 'umbrella') grip.quaternion.copy(inv).multiply(_q.setFromEuler(_e.set(0, 0, sx * -Math.PI / 2)));
    else if (kind === 'phone') {
      // screen (+Z) away from the palm (palm faces -Y at rest), top of the phone (+Y) toward the fingertips
      const zA = new THREE.Vector3(0, -1, 0), yA = new THREE.Vector3(sx, 0, 0), xA = new THREE.Vector3().crossVectors(yA, zA);
      grip.quaternion.copy(inv).multiply(_q.setFromRotationMatrix(_m.makeBasis(xA, yA, zA)));
    }
    else grip.quaternion.copy(inv);
    if (this._layer !== undefined) grip.traverse((o) => o.layers.set(this._layer));
    this.held[kind] = { mesh, grip, hand, side, hang, cig, phone, swing: new THREE.Vector2(), vel: new THREE.Vector2() };
    if (cig) this._smokeT = 3 + Math.random() * 6;
    return mesh;
  }
  dropItem(kind) {
    const h = this.held?.[kind];
    if (!h) return;
    h.cig?.dispose();
    h.phone?.dispose();
    h.grip.removeFromParent();
    delete this.held[kind];
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._off?.();
    this.root.removeFromParent();
    if (this.isDouble) { for (const m of Object.values(this.materials || {})) m.dispose?.(); return; }
    this.anim?.dispose();
    if (this.person) releasePerson(this.person);
    for (const k in this.held || {}) { this.held[k].cig?.dispose(); this.held[k].phone?.dispose(); }
    for (const m of Object.values(this.materials)) m.dispose();
    this.rig.skeleton.dispose();
  }

  // ======================================================================= reflection double
  _initDouble(src, overrides) {
    this.isDouble = true;
    this.source = src;
    this.followSource = true;
    this.look = src.look;
    this.t = src.t;
    this.scale = src.scale;
    this.headScale = src.headScale;
    const clone = skeletonClone(src.root);
    // the source's cigarette smoke is world-space (it shows in mirrors as it is): don't duplicate it
    const smoke = [];
    clone.traverse((o) => { if (o.name === 'cig-smoke') smoke.push(o); });
    for (const o of smoke) o.removeFromParent();
    this.root.add(...clone.children);
    this.inner = this.root.children[0];
    // own uniforms (twist/face copies + overrides), shared textures and geometry
    this.isMH = true;
    this.person = null;
    this.U = makeMHUniforms(this.t, src.person);
    for (const k of ['uSkinMap', 'uHairMap', 'uPartsMap', 'uSkinTint', 'uSkinCol', 'uHairCol', 'uLook', 'uLook2', 'uMarks', 'uStain', 'uMorphTex', 'uFab', 'uGar', 'uPrint', 'uGarCol', 'uGarPrint', 'uGarK', 'uShoeCol', 'uHead', 'uRel', 'uBrow', 'uGrey', 'uRoots', 'uHandCol', 'uHandNrm', 'uSkinDet', 'uHandK']) this.U[k] = src.U[k];
    this.materials = {
      body: mhBodyMaterial(this.U, { map: MH.tex.parts, wet: src.materials.body.userData.uniforms?.dlbPaint?.value?.y ?? 0.1 }),
      eyes: mhEyeMaterial(this.U, src.materials.eyes.map),
    };
    if (src.materials.acc) this.materials.acc = accessoryMaterial(this.U);
    this.held = {};
    const bones = {};
    this.root.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (o.isSkinnedMesh) {
        if (o.name === 'body') { o.material = this.materials.body; this.body = o; }
        else if (o.name === 'eyes') { o.material = this.materials.eyes; this.eyes = o; }
        else if (o.name === 'accessories') o.material = this.materials.acc;
      }
    });
    this.bones = { ...bones };
    for (const [k, n] of Object.entries(CONTRACT_BONES)) if (bones[n]) this.bones[k] = bones[n];
    this.boneList = src.rig.bones.map((b) => bones[b.name]);
    this.srcBones = src.rig.bones;
    // a light rig wrapper for the ghost layer
    this.rig = Object.create(InstanceRig.prototype);
    Object.assign(this.rig, { t: this.t, bones: this.boneList, byName: bones, parRest: src.rig.parRest, parRestInv: src.rig.parRestInv, posRest: src.rig.posRest, scaleRest: src.rig.scaleRest, _n: this.boneList.length });
    this.overrides = { ...overrides };
    this.ghostLayer = new GhostLayer(this, true);
    this.ghostLayer.setTargets(overrides, 100);
    this.root.traverse((o) => o.layers.set(2)); // LAYERS.REFLECTION_ONLY
    // a drawn reflection keeps its source's pose updating at full rate (the source may be culled)
    if (this.body) this.body.onBeforeRender = () => { src._drawnFrame = engine.frame; };
    this.opacity = 1;
    this.time = src.time;
  }
  setFollow(v) { this.followSource = v; }
  setOverrides(o, speed = 3) { Object.assign((this.overrides ||= {}), o); this.ghostLayer.setTargets(o, speed); }

  _updateDouble(dt) {
    const src = this.source;
    if (src.disposed) return;
    this.time += dt;
    if (this.followSource) {
      src.root.updateWorldMatrix(true, false);
      if (this.root.parent) {
        this.root.parent.updateWorldMatrix(true, false);
        _m.copy(this.root.parent.matrixWorld).invert().multiply(src.root.matrixWorld);
        _m.decompose(this.root.position, this.root.quaternion, this.root.scale);
      }
      this.inner.position.copy(src.inner.position);
      this.inner.quaternion.copy(src.inner.quaternion);
      for (let i = 0; i < this.boneList.length; i++) {
        const b = this.boneList[i], s = this.srcBones[i];
        b.position.copy(s.position); b.quaternion.copy(s.quaternion); b.scale.copy(s.scale);
      }
      // the moving cloth belongs to the pose: a reflection with a pose of its own keeps what it had
      for (let i = 0; i < 16; i++) this.U.uSway.value[i].copy(src.U.uSway.value[i]);
    }
    for (const k of ['uFaceA', 'uFaceB', 'uEye', 'uGhost', 'uEyeShape', 'uTwistO', 'uTwistD', 'uGore', 'uGoreW']) this.U[k].value.copy(src.U[k].value);
    // same LOD / mouth geometry as the source (views of the same buffers)
    if (this.body && src.body && this.body.geometry !== src.body.geometry && !src._headSplit) this.body.geometry = src.body.geometry;
    if (this.eyes && src.eyes) this.eyes.visible = src.eyes.visible;
    this.U.uCrush.value = src.U.uCrush.value;
    if (this.isMH) {
      for (const k of ['uGhost2', 'uVeil']) this.U[k].value.copy(src.U[k].value);
      const W = this.U.uMorphW.value;
      W.set(src.U.uMorphW.value);
      // the reflection's own overrides: a wider mouth, wronger proportions, the hair over its face
      const gv = this.ghostLayer.v;
      if (gv.mouthStretch > 0) { W[15] = Math.max(W[15], gv.mouthStretch * 0.9); W[11] = Math.max(W[11], gv.mouthStretch * 0.55); }
      if (gv.uncanny > 0) W[19] = Math.max(W[19], gv.uncanny);
      if (gv.hairOverFace > 0) this.U.uVeil.value.x = Math.max(this.U.uVeil.value.x, gv.hairOverFace);
    }
    this.inner.updateMatrixWorld(true);
    this.ghostLayer.update(dt, true);
    this.ghostLayer.applyPose(dt);
    this.inner.updateMatrixWorld(true);
    this.ghostLayer.applyPost(dt);
    this.headPosition.copy(src.headPosition);
    this.eyePosition.copy(src.eyePosition);
  }

  // ======================================================================= frame update
  update(dt) {
    if (this.disposed) return;
    if (this.isDouble) return this._updateDouble(dt);
    // distance LOD / update throttling (distance scaled by the lens: a zoomed shot keeps detail)
    const cam = engine.camera;
    cam.getWorldPosition(_camPos);
    this.root.getWorldPosition(_v);
    const dist = _v.distanceTo(_camPos);
    const zoom = cam.isPerspectiveCamera ? Math.tan((cam.fov * Math.PI) / 360) / (REF_TAN * (cam.zoom || 1)) : 1;
    const sd = dist * zoom; // "screen distance": metres at the reference field of view
    this._screenDist = sd;
    const lodD = this._lod === 'lo' ? LOD_DISTANCE - 0.75 : LOD_DISTANCE + 0.75;
    this._setLod(sd > lodD ? 'lo' : 'hi');
    this._accDt += dt;
    this._frame++;
    let every = dist < 34 ? 1 : dist < 70 ? 2 : 4; // (a figure in the headlights at 30 m must not move in steps)
    // nobody saw it last frame (hidden, culled by every camera incl. the mirrors): pose at ~8 Hz,
    // walking / timers keep their full accumulated time; it snaps back to full rate when it shows
    const shown = this._shownInTree();
    if (!this.noThrottle && (!shown || engine.frame - this._drawnFrame > 2)) every = Math.max(every, shown ? 6 : 12);
    if (shown && !this._wasShown) every = 1; // just revealed: never show a stale pose
    if (!shown) this._hidT = (this._hidT ?? 9) + dt;
    else {
      // somebody who appears is already standing the way he stands: his first two poses are taken to their end
      // (arms on their way up from his sides in full view looked like a glitch)
      if (!this._wasShown && (this._hidT ?? 9) > 0.3) this._settle = 3;
      this._hidT = 0;
      if (this._settle > 0) { this._settle--; every = 1; if (!this.walk && dt > 0) this._accDt = Math.max(this._accDt, 0.25); }
    }
    this._wasShown = shown;
    if (dt > 0 && this._frame % every !== 0) return;
    dt = Math.min(0.25, this._accDt);
    this._accDt = 0;
    this.time += dt;
    const rig = this.rig, t = this.t;
    this._updateSeatMove(dt);
    this.root.updateWorldMatrix(true, false);
    this._updateWalk(dt);
    this._measureSpeed(dt);
    // ---- 1. base: mixer
    rig.restoreBase();
    this.anim.update(dt);
    rig.saveBase();
    // ---- 2. local additive layers
    this.actions.update(dt);
    this.ghostLayer.update(dt, false);
    this._posture(dt);
    this.actions.applyPose(dt);
    this.ghostLayer.applyPose(dt);
    const life = (this.life ||= new Life(this));
    life.pose(dt);
    // a lurch given by the game; a passenger already thrown further by the car itself does not get both
    if (this.bodyLean && !(!this.isPlayerBody && !this.noThrottle && Math.abs(life.pit.x) + Math.abs(life.rol.x) > (Math.abs(this.bodyLean.x) + Math.abs(this.bodyLean.y)) * 0.8)) {
      const I = this.t.index;
      this.rig.addEuler(I.spine_02, this.bodyLean.y * 0.5, 0, this.bodyLean.x * 0.5);
      this.rig.addEuler(I.spine_03, this.bodyLean.y * 0.6, 0, this.bodyLean.x * 0.6);
      this.rig.addEuler(I.Head, -this.bodyLean.y * 0.4, 0, -this.bodyLean.x * 0.5);
    }
    if (this._sole === undefined) this._sole = this.person?.recipe?.shells?.includes('shell_sandal') ? 0.009 : 0;
    const up = (this._soleW = damp(this._soleW ?? 1, this._seated || this._seatMove ? 0 : 1, 6, dt)) * this._sole; // the feet stand on their soles
    this.inner.position.y = (this.ghostLayer.levitate + (this._yOffset || 0)) / Math.max(0.01, this.root.scale.y) + up;
    if (this._out) this._climbOut(dt);
    this.inner.updateMatrixWorld(true);
    this._rootInv.copy(this.inner.matrixWorld).invert();
    // ---- 3. look-at, IK
    this.actions.applyIK(dt);
    this._cigRestIK(dt);
    life.ik();
    this._extraReqs(dt);
    this._look(dt);
    this._legIK(dt);
    this._armIK(dt);
    // ---- 4. ghost post (twist, roll, jitter, limb breaks), eyes, face
    this.ghostLayer.applyPost(dt);
    this._eyes(dt);
    this._face(dt);
    this._updateMouth(dt);
    this._heldProps(dt);
    this._applyFingers(dt);
    if (!this.isPlayerBody) this._weight(dt);
    this.inner.updateMatrixWorld(true);
    this.soft.update(dt);
    this._outputs();
    if (this.noThrottle) (this._rootWas ||= new THREE.Matrix4()).copy(this.root.matrixWorld);
  }

  /** no joint teleports (joints.js); somebody who just appeared, or was put somewhere else, starts in his new pose */
  _weight(dt) {
    const I = this.t.index, J = (this._joints ||= new JointWeight(['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', ...['l', 'r'].flatMap((s) => ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_', 'thigh_', 'calf_', 'foot_'].map((n) => n + s))].map((n) => this.rig.bones[I[n]])));
    this.root.getWorldPosition(_v);
    if (this._shownFor === undefined) this._shownFor = 0;
    const far = this._wasAt ? _v.distanceTo(this._wasAt) > 1.2 + 45 * dt : true;
    this._shownFor = this._shownInTree() && !far ? this._shownFor + dt : 0;
    (this._wasAt ||= new THREE.Vector3()).copy(_v);
    if (this._shownFor < 0.08) J.reset();
    J.apply(dt);
  }

  /** Ease every finger joint toward this frame's accumulated curl target (≈ 80 ms), then apply it. */
  _applyFingers(dt) {
    const acc = this._fAcc || (this._fAcc = new Map());
    const cur = this._fCur || (this._fCur = new Map());
    const k = dt > 0 ? 1 - Math.exp(-dt / 0.08) : 1;
    // hands nobody poses hang open and loose (closed on the handle of what they carry)
    for (const s of ['L', 'R']) {
      if (this._fingerSet?.[s]) continue;
      let carry = false, own = false;
      for (const n in this.held) if (this.held[n].side === s) { if (n === 'phone' || n === 'cigarette') own = true; else carry = true; }
      if (!own) this._fingers(s, carry ? 'grip' : 'rest', carry ? 0.92 : 1);
    }
    for (const [key, e] of acc) if (!cur.has(key)) cur.set(key, { i: e.i, axis: e.axis, a: 0 });
    for (const [key, c] of cur) {
      const target = acc.get(key)?.a ?? 0;
      c.a += (target - c.a) * k;
      if (Math.abs(c.a) < 1e-4 && !acc.has(key)) { cur.delete(key); continue; }
      this.rig.addAxis(c.i, c.axis, c.a);
    }
    acc.clear();
    // contact grips replace the preset curls
    for (const s of ['L', 'R']) {
     for (const G of [this._gripS?.[s], this._sheetS?.[s], this._pinchS?.[s]]) {
      if (!G || !G.set) continue;
      if (!G.live) G.w = Math.max(0, G.w - dt * 5);
      G.live = false;
      if (G.w > 0.001) for (const e of G.set) this.rig.bones[e.i].quaternion.slerp(e.q, G.w);
     }
    }
  }

  _setLod(l) {
    if (l === this._lod) return;
    this._lod = l;
    if (this.isMH) {
      this.body.geometry = this._mhGeometry();
      this._geoNear ||= new Map();
      // (the eyeballs stay at every distance: the head has open eye holes)
      const things = [this.eyes, this.shoes, ...Object.values(this.held).map((e) => e?.mesh)];
      for (const m of things) {
        if (!m?.isMesh) continue;
        if (l === 'lo') { this._geoNear.set(m, m.geometry); m.geometry = farView(m.geometry); } else if (this._geoNear.has(m)) m.geometry = this._geoNear.get(m);
      }
      if (l === 'hi') this._geoNear.clear();
      if (this.worn) this.worn.visible = l === 'hi';
      return;
    }
    this.eyes.visible = l === 'hi';
    if (this.worn) this.worn.visible = l === 'hi';
  }

  /** MakeHuman body geometry for the current LOD / mouth state (all views share the same buffers). */
  _mhGeometry() {
    if (this._lod === 'lo') return personLod(this.person);
    return this._mouthOn ? this.person.geo : personNoMouth(this.person);
  }

  /** true when the root and every ancestor are visible (cheap: a few parents) */
  _shownInTree() {
    for (let o = this.root; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /**
   * Teeth and tongue only while the mouth can show them: open jaw, talking, a wide smile / sneer,
   * gore at the mouth, a ghost's stretched mouth. Closed (with a short hold so syllables don't
   * flicker) or far away (screen distance > MOUTH_DISTANCE): the draw range stops before them.
   */
  _updateMouth(dt) {
    if (!this.isMH || !this.person) return;
    const W = this.U.uMorphW.value;
    const open = W[11] + W[17] + W[18] + 0.5 * Math.max(W[12], W[13]) + 0.5 * W[15] + 0.3 * W[19];
    const busy = this.faceS.talk || this._gore.cur.bleedMouth > 0 || this._gore.cur.crush > 0 || this.ghostLayer.mouthStretch > 0.01 || this.ghostLayer.gapeK > 0 || this.ghostLayer.gaspK > 0;
    if (open > 0.02 || busy) this._mouthHold = 0.6;
    else this._mouthHold = Math.max(0, this._mouthHold - dt);
    const on = this._mouthHold > 0 && (this._screenDist ?? 0) < MOUTH_DISTANCE;
    this._setMouth(on);
  }
  _setMouth(on) {
    if (on === this._mouthOn) return;
    this._mouthOn = on;
    if (this.isMH && this._lod !== 'lo') this.body.geometry = this._mhGeometry();
  }

  _outputs() {
    const t = this.t;
    // the held cigarette's filter relative to its wrist in the FINAL pose (the smoke action aims with it:
    // during the next frame's IK the rig is back in the base animation pose)
    const hc = this.held?.cigarette;
    if (hc?.cig) {
      const wi = t.index[hc.side === 'L' ? 'hand_l' : 'hand_r'];
      this._cigOff = hc.cig.filterWorld(this._cigOff || new THREE.Vector3()).sub(this.rig.worldPos(wi, _v4));
      if (this.jaw) this._lipsW = this.jaw.getWorldPosition(this._lipsW || new THREE.Vector3()); // after look-at
    }
    const hb = this.rig.bones[t.index.Head];
    _v.set(0, 0.09 / this.headScale, 0.01).applyMatrix4(hb.matrixWorld);
    this.headPosition.copy(_v);
    this.rig.worldPos(t.index.eye_l, _v);
    this.rig.worldPos(t.index.eye_r, _v2);
    this.eyePosition.copy(_v).add(_v2).multiplyScalar(0.5);
    const tw = this.U.uTwistO.value.w;
    if (Math.abs(tw) > 1e-3) {
      // rotate the eye point about the neck axis (post-skin twist)
      this.rig.worldPos(t.index.neck_01, _v3);
      _v4.copy(this.headPosition).sub(_v3).normalize();
      this.eyePosition.sub(_v3).applyAxisAngle(_v4, tw).add(_v3);
    }
  }

  _updateWalk(dt) {
    if (this._out && this._out.t < this._out.dur * 0.75) return; // (still getting out)
    const w = this.walk;
    if (!w) return;
    const r = this.root;
    const tgt = _v3.copy(w.target);
    if (r.parent) { r.parent.updateWorldMatrix(true, false); tgt.applyMatrix4(_m.copy(r.parent.matrixWorld).invert()); }
    const dx = tgt.x - r.position.x, dz = tgt.z - r.position.z;
    const dist = Math.hypot(dx, dz);
    const gv = this.ghostLayer.v;
    const back = gv.backwards > 0.5;
    const yaw = Math.atan2(-dx, -dz) + (back ? Math.PI : 0);
    let dy = yaw - r.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    r.rotation.y += dy * (1 - Math.exp(-(w.run ? 7 : 4.5) * dt));
    const facing = Math.cos(dy);
    const slow = smoothstep(0, 0.8, dist);
    const spd = w.speed * slow * clamp(facing * 1.3, 0.12, 1) * (this.ghostLayer.speedMul || 1);
    // ghost gaits: slow cadence for the long strides, the clip in reverse for the backwards walk
    if (gv.stride > 0.01 || back) this._gaitScale = (1 - 0.4 * clamp(gv.stride, 0, 1)) * (back ? -1 : 1);
    if (dist > 0.04) {
      const step = Math.min(dist, spd * dt);
      r.position.x += (dx / dist) * step;
      r.position.z += (dz / dist) * step;
      if (this.groundFn) {
        r.updateWorldMatrix(true, false);
        _v.setFromMatrixPosition(r.matrixWorld);
        const gy = this.groundFn(_v.x, _v.z);
        if (Number.isFinite(gy)) r.position.y += gy - _v.y;
      }
    } else {
      this.walk = null;
      if (gv.stride > 0.01 || back) this._gaitScale = 1;
      if (w.faceAtEnd !== undefined) this.actions.play('turnTo', { yaw: w.faceAtEnd });
      this.setMode('stand');
      w.onArrive?.();
      w.resolve?.(true);
    }
  }

  _measureSpeed(dt) {
    this.root.getWorldPosition(_v);
    if (this._hasLast && dt > 0) {
      const sp = Math.min(12, _v.distanceTo(this._lastPos) / dt);
      this.anim.speed = damp(this.anim.speed, sp, 6, dt);
      // footsteps from the locomotion phase
      const a = this.anim.acts.get(this.anim.clip);
      if (a && this.anim.moving > 0.5 && this.onFootstep) {
        const ph = ((a.time / a.getClip().duration) * (STRIDES[this.anim.clip] || 1)) % 1;
        const half = ph < 0.5 ? 0 : 1;
        if (this._lastHalf !== undefined && half !== this._lastHalf) this.onFootstep(half ? 'R' : 'L');
        this._lastHalf = half;
      }
    }
    this._lastPos.copy(_v);
    this._hasLast = true;
  }

  // ---- posture: elderly stoop, child, breathing, micro-motion, standing weight shift
  _posture(dt) {
    const rig = this.rig, t = this.t, I = t.index, L = this.look;
    const tm = this.time;
    const mode = this.anim.mode, rec = /_Old$|_Tired$/.test(this.anim.clip) ? 0.35 : 1, old = L.old * rec; // (a recorded old or tired body stoops by itself)
    const seated = mode === 'sit' || mode === 'sitCar' || mode === 'drive' || mode === 'ride';
    // elderly stoop: rounded upper back, head forward and up to keep the gaze level
    if (old > 0) {
      rig.addEuler(I.spine_02, 0.1 * old, 0, 0);
      rig.addEuler(I.spine_03, 0.16 * old, 0, 0);
      rig.addEuler(I.neck_01, 0.1 * old, 0, 0);
      rig.addEuler(I.Head, -0.22 * old, 0, 0);
      if (!seated) { rig.addEuler(I.calf_l, 0.08 * old, 0, 0); rig.addEuler(I.calf_r, 0.08 * old, 0, 0); rig.addEuler(I.thigh_l, -0.05 * old, 0, 0); rig.addEuler(I.thigh_r, -0.05 * old, 0, 0); }
      for (const s of ['l', 'r']) rig.addEuler(I['clavicle_' + s], 0.06 * old, 0, 0);
    }
    if (L.child > 0) { rig.addEuler(I.Head, 0.04 * L.child, 0, 0); }
    // the arms hang beside a loose shirt, not inside it
    if (this._armOut === undefined) this._armOut = this.person?.hipHalf ? clamp((0.75 * (this.person.hipHalf + 0.03 - t.Gp[I.upperarm_l].x)) / 0.48, 0, 0.22) : 0;
    const ao = (this._armOutW = damp(this._armOutW || 0, seated || mode === 'lie' ? 0 : 1, 5, dt)) * this._armOut;
    if (ao > 0.001) {
      rig.addEuler(I.upperarm_l, 0, 0, ao); rig.addEuler(I.upperarm_r, 0, 0, -ao);
      rig.addEuler(I.lowerarm_l, 0, 0, -ao * 0.5); rig.addEuler(I.lowerarm_r, 0, 0, ao * 0.5);
    }
    // breathing: chest rise, clavicles, subtle belly; faster when afraid
    const fear = this.faceS.expr.fear;
    // breathing: an uneven rhythm (rate drifts), a quick inhale and a longer exhale, now and then a sigh
    const B = this._br || (this._br = { ph: Math.random() * 6, sighT: 15 + Math.random() * 30, sigh: 0 });
    const rate = (0.24 + 0.04 * noise.noise2D(tm * 0.07, 11.3 + (L.seed % 7))) * (1 + fear * 1.0 + this.anim.moving * 0.5);
    B.ph += dt * rate;
    const ph = B.ph % 1;
    let br = ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI / 2) : Math.cos(((ph - 0.4) / 0.6) * Math.PI / 2) ** 1.6; // 0..1
    br = (br * 2 - 1) * (1 + fear * 0.6);
    B.sighT -= dt;
    if (B.sighT <= 0 && ph < 0.05 && fear < 0.3) { B.sighT = 20 + Math.random() * 40; B.sigh = 1e-4; }
    if (B.sigh > 0) { B.sigh += dt; if (B.sigh > 3.2) B.sigh = 0; }
    const sigh = B.sigh > 0 ? Math.sin(Math.min(1, B.sigh / 3.2) * Math.PI) : 0;
    br += sigh * 1.6;
    const bAmp = this.ghostLayer.breath;
    // shoulders lift with a sigh and drop on its release
    rig.addEuler(I.clavicle_l, 0, 0, 0.02 * sigh * bAmp);
    rig.addEuler(I.clavicle_r, 0, 0, -0.02 * sigh * bAmp);
    rig.addEuler(I.spine_02, -0.012 * br * bAmp, 0, 0);
    rig.addEuler(I.spine_03, -0.016 * br * bAmp, 0, 0);
    rig.addEuler(I.clavicle_l, 0, 0, 0.012 * br * bAmp);
    rig.addEuler(I.clavicle_r, 0, 0, -0.012 * br * bAmp);
    rig.addEuler(I.neck_01, 0.01 * br * bAmp, 0, 0);
    // micro-motion: slow head drift (humans never hold still)
    const still = this.ghostLayer.stillness;
    const n1 = noise.noise2D(tm * 0.21, 3.1 + L.seed % 13), n2 = noise.noise2D(tm * 0.17, 7.7), n3 = noise.noise2D(tm * 0.3, 1.3);
    rig.addEuler(I.Head, n1 * 0.03 * (1 - still), n2 * 0.045 * (1 - still), n3 * 0.02 * (1 - still));
    rig.addEuler(I.spine_03, 0, n2 * 0.015 * (1 - still), n1 * 0.01 * (1 - still));
    // variety: a drunk's slouch, a monk's upright stance, a ghost grandmother's hunch; old hands and heads tremble
    const pst = L.posture;
    if (pst === 'slouch') {
      const sw = noise.noise2D(tm * 0.35, 9.1);
      rig.addEuler(I.spine_02, 0.1 * rec, 0, 0); rig.addEuler(I.spine_03, 0.12 * rec, 0, sw * 0.05);
      rig.addEuler(I.neck_01, 0.12 * rec, 0, 0); rig.addEuler(I.Head, -0.06, 0, sw * 0.08);
      rig.addEuler(I.clavicle_l, 0.08, 0, 0); rig.addEuler(I.clavicle_r, 0.08, 0, 0);
      if (!seated) rig.addEuler(I.pelvis, 0, 0, sw * 0.04);
    } else if (pst === 'upright') {
      rig.addEuler(I.spine_03, -0.05, 0, 0); rig.addEuler(I.Head, 0.02, 0, 0);
    } else if (pst === 'hunch') {
      rig.addEuler(I.spine_01, 0.12, 0, 0); rig.addEuler(I.spine_02, 0.22, 0, 0); rig.addEuler(I.spine_03, 0.3, 0, 0);
      rig.addEuler(I.neck_01, 0.15, 0, 0); rig.addEuler(I.Head, -0.42, 0, 0);
      if (!seated) for (const s of ['l', 'r']) { rig.addEuler(I['thigh_' + s], -0.18, 0, 0); rig.addEuler(I['calf_' + s], 0.32, 0, 0); rig.addEuler(I['foot_' + s], -0.12, 0, 0); }
    }
    // riding: he leans from the hips until both wrists reach the bars with a little bend left in the elbows
    // (measured by _armIK last frame), eyes stay level
    if (mode === 'ride' && this._rideGap > -1) this._rideLean = clamp((this._rideLean || 0) + this._rideGap * Math.min(0.9, 25 * dt), 0, 0.5);
    else this._rideLean = damp(this._rideLean || 0, 0, 4, dt);
    this._rideGap = -9;
    if (this._rideLean > 1e-4) {
      const k = this._rideLean;
      rig.addEuler(I.spine_01, k * 0.45, 0, 0); rig.addEuler(I.spine_02, k * 0.35, 0, 0); rig.addEuler(I.spine_03, k * 0.2, 0, 0);
      rig.addEuler(I.neck_01, -k * 0.35, 0, 0); rig.addEuler(I.Head, -k * 0.65, 0, 0);
    }
    // sitting down / standing up / ducking into a car: the torso leads (hips back, chest over the knees)
    const R = this._rise;
    if (R) {
      R.t += dt;
      const u = clamp(R.t / R.dur, 0, 1);
      const env = Math.sin(u * Math.PI) ** 1.3;
      const lean = (R.kind === 'duck' ? 0.5 : R.kind === 'down' ? 0.32 : 0.42) * env;
      rig.addEuler(I.spine_01, lean * 0.35, 0, 0);
      rig.addEuler(I.spine_02, lean * 0.4, 0, 0);
      rig.addEuler(I.spine_03, lean * 0.3, 0, 0);
      rig.addEuler(I.Head, -lean * 0.45, 0, 0); // eyes stay on where they're going
      if (R.kind === 'duck') rig.addEuler(I.neck_01, lean * 0.25, 0, 0);
      if (u >= 1) this._rise = null;
    }
    // standing weight shifts: the weight settles on one leg for a while (hip drops on the free side, the
    // free knee unlocks, the spine counters so the head stays level), then moves; the feet stay planted
    const idle = (mode === 'stand' || mode === 'idle') && !this.walk && !this.look.ghost;
    const WS = this._ws || (this._ws = { tgt: 0, cur: 0, vel: 0, t: 2 + Math.random() * 5 });
    WS.t -= dt;
    if (WS.t <= 0) { WS.t = 5 + Math.random() * 9; const r = Math.random(); WS.tgt = r < 0.4 ? 1 : r < 0.8 ? -1 : 0; WS.tgt *= 0.6 + 0.4 * Math.random(); }
    const wt = idle && !this.actions.list.length ? WS.tgt * (1 - this.anim.moving) : 0;
    // critically damped (≈1.2 s): starts and stops softly
    const om = 3.2, ac = om * om * (wt - WS.cur) - 2 * om * WS.vel;
    WS.vel += ac * dt; WS.cur += WS.vel * dt;
    const ws = WS.cur;
    if (Math.abs(ws) > 0.002) {
      const pel = rig.bones[I.pelvis];
      // +X is the character's left: weight on the left leg moves the hips left
      pel.position.add(_v.set(0.022 * ws * this.scale / Math.max(0.01, this.root.scale.x || 1), -0.006 * Math.abs(ws), 0).applyQuaternion(rig.parRestInv[I.pelvis]));
      rig.addEuler(I.pelvis, 0, 0.03 * ws, -0.045 * ws);
      rig.addEuler(I.spine_01, 0, 0, 0.025 * ws);
      rig.addEuler(I.spine_03, 0, 0, 0.02 * ws);
      rig.addEuler(I.Head, 0, 0, 0.01 * ws);
      const free = ws > 0 ? 'r' : 'l', a = Math.abs(ws);
      rig.addEuler(I['thigh_' + free], -0.05 * a, 0, 0);
      rig.addEuler(I['calf_' + free], 0.12 * a, 0, 0);
      rig.addEuler(I['foot_' + free], -0.05 * a, 0, 0);
    }
    const trem = L.tremor || 0;
    if (trem > 0.01 && this.isMH) {
      const k = trem * (0.6 + 0.4 * noise.noise2D(tm * 0.5, 2.2));
      const s1 = Math.sin(tm * 41.0) * 0.5 + Math.sin(tm * 47.3) * 0.5;
      rig.addEuler(I.hand_l, s1 * 0.035 * k, 0, 0); rig.addEuler(I.hand_r, -s1 * 0.03 * k, 0, 0);
      rig.addEuler(I.Head, Math.sin(tm * 37.0) * 0.008 * k, Math.sin(tm * 29.0) * 0.012 * k, 0);
    }
  }

  // ---- look-at (chest / neck / head + eyes)
  _target(tgt, out) {
    if (!tgt) return null;
    if (tgt.isVector3) return out.copy(tgt);
    if (tgt.isObject3D) { tgt.updateWorldMatrix(true, false); return out.setFromMatrixPosition(tgt.matrixWorld); }
    if (tgt.x !== undefined) return out.set(tgt.x, tgt.y, tgt.z);
    return null;
  }
  /** rotation of bone i relative to its rest, in world (maps model rest axes to world) */
  boneFrame(i, out) { this.rig.worldQuat(i, out); return out.multiply(_q3.copy(this.t.Gq[i]).invert()); }

  _look(dt) {
    const L = this.lookS, rig = this.rig, I = this.t.index;
    const has = L.target ? this._target(L.target, L.pos) : null;
    L.w = damp(L.w, has ? L.weight : 0, L.speed, dt);
    L.has = !!has;
    const unl = L.unlimited || this.ghostLayer.unlimitedLook;
    if (has) {
      rig.worldPos(I.Head, _v);
      _v2.copy(L.pos).sub(_v);
      this.boneFrame(I.spine_03, _q).invert();
      _v2.applyQuaternion(_q);
      let yaw = Math.atan2(_v2.x, _v2.z);
      let pitch = Math.atan2(_v2.y, Math.hypot(_v2.x, _v2.z));
      if (!unl) { yaw = clamp(yaw, -1.35, 1.35); pitch = clamp(pitch, -0.8, 0.65); }
      // critically damped head turn: eases in and out (eyes lead; the head follows); a big gaze shift
      // brings a blink, as it does in people. Solved exactly, so it is stable at any speed and frame time
      // (a stepped spring blew up on slow frames at jumpscare speeds, and wrapping its yaw never ended)
      if (!Number.isFinite(L.yaw + L.pitch) || Math.abs(L.yaw) > 50) L.yaw = L.pitch = L.vy = L.vp = 0;
      const dy = Math.atan2(Math.sin(yaw - L.yaw), Math.cos(yaw - L.yaw));
      const om = L.speed * 1.35, e = Math.exp(-om * dt);
      L.vy = L.vy || 0; L.vp = L.vp || 0;
      const ty = L.yaw + dy, x0 = L.yaw - ty, k0 = L.vy + om * x0;
      L.yaw = ty + (x0 + k0 * dt) * e; L.vy = (L.vy - om * k0 * dt) * e;
      const x1 = L.pitch - pitch, k1 = L.vp + om * x1;
      L.pitch = pitch + (x1 + k1 * dt) * e; L.vp = (L.vp - om * k1 * dt) * e;
      if (Math.abs(dy) > 0.6 && Math.abs(L.vy) < 0.4 && this.faceS.blinking <= 0) this.faceS.blinkT = Math.min(this.faceS.blinkT, 0.05);
    } else { L.yaw = damp(L.yaw, 0, 3, dt); L.pitch = damp(L.pitch, 0, 3, dt); L.vy = L.vp = 0; }
    this.ghostLayer.lookTwist = 0;
    if (L.w < 0.002 || L.eyesOnly) return;
    let yaw = L.yaw * L.w, pitch = L.pitch * L.w;
    // beyond human limits the excess becomes the ghost's neck twist (no shoulder motion)
    if (unl && Math.abs(yaw) > 1.2) { this.ghostLayer.lookTwist = (Math.abs(yaw) - 1.2) * Math.sign(yaw); yaw = 1.2 * Math.sign(yaw); }
    const chestY = unl ? 0 : clamp(yaw * 0.15, -0.25, 0.25);
    // smoothed look direction (world) from the chest frame
    this.boneFrame(I.spine_03, _q);
    const cp = Math.cos(pitch);
    const dir = _vd.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp).applyQuaternion(_q);
    this._rotYawPitch(I.spine_03, chestY, pitch * 0.08);
    for (const [i, share] of [[I.neck_01, 0.42], [I.Head, 1]]) {
      this.boneFrame(i, _q);
      _v.copy(dir).applyQuaternion(_q2.copy(_q).invert());
      const by = Math.atan2(_v.x, _v.z), bp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
      this._rotYawPitch(i, by * share * L.w, bp * share * L.w * (i === I.Head ? 0.85 : 1));
    }
  }
  _rotYawPitch(i, y, p) {
    const rig = this.rig;
    this.boneFrame(i, _q);
    _v.copy(Y).applyQuaternion(_q);
    _q2.setFromAxisAngle(_v, y);
    rig.rotateWorld(i, _q2);
    rig.update(i);
    this.boneFrame(i, _q);
    _v.copy(X).applyQuaternion(_q);
    _q2.setFromAxisAngle(_v, -p);
    rig.rotateWorld(i, _q2);
    rig.update(i);
  }

  _eyes(dt) {
    const L = this.lookS, rig = this.rig, t = this.t, I = t.index;
    let ty = 0, tp = 0, verg = 0;
    if (L.has && L.w > 0.01) {
      rig.worldPos(I.eye_l, _v).add(rig.worldPos(I.eye_r, _v2)).multiplyScalar(0.5);
      _v2.copy(L.pos).sub(_v);
      this.boneFrame(I.Head, _q).invert();
      _v2.applyQuaternion(_q);
      // human eye rotation limits (about 35° sideways, 25° up / 30° down); ghosts may roll further
      const lim = this.ghostLayer.unlimitedLook ? 0.9 : 0.6;
      ty = clamp(Math.atan2(_v2.x, _v2.z), -lim, lim) * L.w;
      tp = clamp(Math.atan2(_v2.y, Math.hypot(_v2.x, _v2.z)), -0.5, 0.42) * L.w;
      // vergence: both eyes converge on a near target (half the inter-eye angle each), never crossing
      // more than a near-focus 6° and never diverging
      const dist = Math.max(0.05, _v2.length());
      verg = clamp(Math.atan2((t.iod * this.scale) / 2, dist), 0, 0.1) * L.w;
      // fixation is never perfectly still: tiny microsaccades every few hundred ms
      L.msT = (L.msT ?? 0.4) - dt;
      if (L.msT <= 0) { L.msT = 0.25 + Math.random() * 0.9; L.msY = (Math.random() - 0.5) * 0.018; L.msP = (Math.random() - 0.5) * 0.012; }
      ty += (L.msY || 0) * L.w; tp += (L.msP || 0) * L.w;
    } else {
      // idle saccades: fixations with quick jumps
      L.sacT -= dt;
      if (L.sacT <= 0) { L.sacT = 0.4 + Math.random() * 2.2; L.sacY = (Math.random() - 0.5) * 0.35; L.sacP = (Math.random() - 0.5) * 0.18 - 0.03; }
      ty = L.sacY; tp = L.sacP;
    }
    if (this.life) { ty = clamp(ty + this.life.eyeYaw, -0.6, 0.6); tp = clamp(tp + this.life.eyePitch, -0.5, 0.42); }
    if (this.ghostLayer.stare > 0) { ty *= 1 - this.ghostLayer.stare; tp *= 1 - this.ghostLayer.stare; }
    const st = Math.min(1, this.faceS.expr.held || 0);
    if (st > 0) { ty *= 1 - st; tp *= 1 - st; }
    if (this.face.eye) { ty = this.face.eye.yaw; tp = this.face.eye.pitch; }
    const k = 1 - Math.exp(-30 * dt);
    L.eyeYaw += (ty - L.eyeYaw) * k;
    L.eyePitch += (tp - L.eyePitch) * k;
    L.verg = (L.verg || 0) + (verg - (L.verg || 0)) * k;
    // eye_l sits at model +X: converging turns it toward -X (negative yaw), the right eye toward +X
    for (const [n, sgn] of [['eye_l', -1], ['eye_r', 1]]) {
      _e.set(-L.eyePitch, L.eyeYaw + sgn * L.verg, 0, 'YXZ');
      _q.setFromEuler(_e);
      const b = rig.bones[I[n]];
      b.quaternion.copy(t.restQuat[I[n]]).multiply(_q);
    }
  }

  /** player / external per-frame requests: reach for a control, hold an item in view */
  /**
   * Merge an IK request into this frame's request for a hand: weighted position, slerped hand frame,
   * finger pose / pole of whichever dominates. Several actions, a reach and a held item on the same hand
   * blend instead of the heaviest one winning outright (which snapped between them).
   */
  /**
   * A held cigarette's hand rests (on the knee when seated, elbow out) between drags; the smoke action
   * starts and ends in the same pose, so a drag never swings the arm through the body.
   */
  _cigRestIK(dt) {
    const c = this.held?.cigarette;
    const st = this._cigR || (this._cigR = { w: 0 });
    const on = !!c && this.cigRest !== false && !this.isPlayerBody && !this.walk && ['sit', 'sitCar', 'stand', 'idle'].includes(this.mode) && !this.ik.hand[c?.side || 'R'].target;
    const busy = this.actions.list.some((a) => a.name !== 'smoke' && a.w > 0.05 && a.def.ik);
    st.w = damp(st.w, on && !busy ? 1 : 0, 3, Math.max(dt, 1 / 240));
    if (!c || st.w < 0.002) return;
    const R = cigRest(this, c.side);
    // the smoke action carries its own weight; together they always sum to one
    const sm = this.actions.list.find((a) => a.name === 'smoke');
    const w = st.w * (1 - (sm ? smoothstep(0, 1, sm.w) : 0));
    if (w > 0.002) this._mergeReq(c.side, { w, pos: R.pos, along: R.along, palm: R.palm, pole: R.pole, fingers: 'cig' });
  }

  _mergeReq(side, r) {
    const cur = this.req[side];
    if (!r || !(r.w > 0.001)) return;
    if (!cur || !(cur.w > 0.001)) { this.req[side] = r; return; }
    const k = r.w / (r.w + cur.w);
    const m = { ...(k > 0.5 ? r : cur), w: Math.max(cur.w, r.w), pos: cur.pos.clone().lerp(r.pos, k) };
    if (cur.along && cur.palm && r.along && r.palm) {
      frameQuat(cur.along, cur.palm, _fq1).slerp(frameQuat(r.along, r.palm, _fq2), k);
      m.along = new THREE.Vector3(0, 0, 1).applyQuaternion(_fq1);
      m.palm = new THREE.Vector3(0, 1, 0).applyQuaternion(_fq1);
    }
    this.req[side] = m;
  }

  /** elbow hint of a hand held up in front of the eyes: hanging by the ribs, so the forearm comes up from below */
  _lowElbow(sd) {
    const I = this.t.index;
    this.boneFrame(I.spine_03, _q);
    return this.rig.worldPos(I[sd === 'L' ? 'upperarm_l' : 'upperarm_r'], new THREE.Vector3()).add(_v3.set(sd === 'L' ? 0.16 : -0.16, -0.8, 0.1).applyQuaternion(_q));
  }

  /** where a hand takes the sheet held up to read (world): { pos, along, palm }, or null */
  _sheetEdge(sd) {
    const S = heldSheet, a = S[sd];
    if (!a || !S.root?.visible || !this.isMH) return null;
    S.root.updateWorldMatrix(true, false);
    // the sheet was laid before the eyes at the end of the last frame: since then the car took the body along (28 cm a frame at 60 km/h)
    const M = _sheetM.copy(S.root.matrixWorld);
    if (this._rootWas && _v.setFromMatrixPosition(this._rootWas).distanceTo(_v2.setFromMatrixPosition(this.root.matrixWorld)) < 3) M.premultiply(_sheetR.copy(this.root.matrixWorld).multiply(_m.copy(this._rootWas).invert()));
    const pos = a.pos.clone().applyMatrix4(M);
    M.decompose(_v, _fq1, _v2);
    if (a.pinch) {
      // a banknote between thumb and index: the whole hand is turned so that the pads lie flat on both of its faces
      const G = (this._pinchS || (this._pinchS = {}))[sd] || (this._pinchS[sd] = { ...solvePinchGrip(this.t, sd), w: 0 }), m = sd === 'L' ? 1 : -1;
      const n = a.normal.clone().applyQuaternion(_fq1).normalize(), d = a.along.clone().applyQuaternion(_fq1), sub = (v, k) => v.addScaledVector(k, -v.dot(k)).normalize();
      sub(d, n);
      const rot = new THREE.Matrix4().makeBasis(d, n, new THREE.Vector3().crossVectors(d, n)).multiply(new THREE.Matrix4().makeBasis(G.d, G.n, new THREE.Vector3().crossVectors(G.d, G.n)).transpose());
      return { pos: pos.sub(G.C.clone().multiplyScalar(this.scale).applyMatrix4(rot)), along: new THREE.Vector3(m, 0, 0).applyMatrix4(rot), palm: new THREE.Vector3(0, -1, 0).applyMatrix4(rot), fingers: 'note', pole: this._lowElbow(sd) };
    }
    const palm = new THREE.Vector3(0, 0, 1).applyQuaternion(_fq1), along = a.along.clone().applyQuaternion(_fq1);
    return { pos, along, palm };
  }

  _extraReqs(dt = 1 / 60) {
    const R = this.reachReq;
    if (R && R.w > 0.001) {
      this.boneFrame(this.t.index.spine_03, _q);
      const along = _v.set(R.side === 'L' ? 0.3 : -0.3, -0.1, 1).normalize().applyQuaternion(_q).clone();
      const palm = _v2.set(0, -0.3, 1).normalize().applyQuaternion(_q).clone();
      const ed = R.fingers === 'sheet' ? this._sheetEdge(R.side) : null;
      this._mergeReq(R.side, ed ? { w: R.w, fingers: 'sheet', ...ed } : { w: R.w, pos: R.pos.clone(), along, palm, fingers: R.fingers === 'sheet' ? 'pinch' : R.fingers });
    }
    // held items in view: each hand fades in / out over ~0.35 s (switching items or hands never snaps)
    const H = this.fpHands && heldSheet.root?.visible ? null : this.holdReq; // (the player's hands on a sheet: fphands.js)
    const HS = this._holdS || (this._holdS = { L: { w: 0, at: null }, R: { w: 0, at: null } });
    const want = H ? (H.at === 'read' ? 'L' : H.at === 'clasp' ? 'R' : H.side) : null;
    const k = 1 - Math.exp(-Math.max(dt, 1 / 240) / 0.12);
    for (const sd of ['L', 'R']) {
      const st = HS[sd];
      if (sd === want) st.at = H.at;
      st.w += ((sd === want ? 1 : 0) - st.w) * k;
      if (st.w < 0.002 || !st.at) continue;
      const I = this.t.index;
      this.boneFrame(I.spine_03, _q);
      const pt = (x, y, z) => this.rig.worldPos(I.spine_03, new THREE.Vector3()).add(_v.set(x, y, z).multiplyScalar(this.scale).applyQuaternion(_q));
      const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(_q);
      const w = smoothstep(0, 1, st.w);
      const ed = st.at === 'read' ? this._sheetEdge('L') : null;
      if (ed) this._mergeReq('L', { w, ...ed, fingers: 'sheet' });
      else if (st.at === 'read') this._mergeReq('L', { w, pos: pt(0.02, 0.22, 0.36), along: dir(-0.1, 0.9, -0.2), palm: dir(0, 0.2, -1), fingers: 'pinch' });
      else if (st.at === 'clasp') this._mergeReq('R', { w, pos: pt(-0.02, 0.1, 0.24), along: dir(0.2, 0.9, 0.2), palm: dir(0.8, 0, -0.2), fingers: 'grip' });
      else this._mergeReq(sd, { w, pos: pt(sd === 'L' ? 0.08 : -0.08, 0.02, 0.34), along: dir(0, 0.3, 1), palm: dir(0, 1, 0.2), fingers: 'pinch' });
    }
  }

  // ---- IK
  /**
   * Foot planting for standing characters: each foot is pinned where it touched down (in the parent's space,
   * so a moving floor carries it), turning on the spot or drifting hips never slide it. When the body has
   * turned or moved too far from a planted foot, that foot takes a quick lifted step to its new place.
   * Fades out as soon as the character walks, sits or an action drives the legs.
   */
  _footLock(dt) {
    const FL = this._fl || (this._fl = { w: 0, L: { has: false, p: new THREE.Vector3(), yaw: 0, step: 0, s0: new THREE.Vector3() }, R: { has: false, p: new THREE.Vector3(), yaw: 0, step: 0, s0: new THREE.Vector3() } });
    const gv = this.ghostLayer.v;
    const sat = this.mode === 'sit' || this.mode === 'sitCar';
    this._satT = sat && !this._seatMove ? (this._satT || 0) + dt : 0;
    const on = (this.mode === 'stand' || this.mode === 'idle' || (sat && this._satT > 1.5)) && !this.walk && this._lod === 'hi' && !this._seatMove && !this.req.FL && !this.req.FR &&
      !this.ik.foot.L.target && !this.ik.foot.R.target && gv.levitate < 0.01 && !(gv.glide > 0.5) && !this.isPlayerBody && this.footLock !== false;
    FL.w = damp(FL.w, on ? 1 - this.anim.moving : 0, on ? 4 : 12, dt);
    if (FL.w < 0.01) { FL.L.has = FL.R.has = false; return; }
    const rig = this.rig, I = this.t.index, par = this.root.parent;
    if (!par) return;
    par.updateWorldMatrix(true, false);
    const toLocal = _m.copy(par.matrixWorld).invert();
    const yawNow = Math.atan2(_v4.set(0, 0, 1).transformDirection(this.inner.matrixWorld).x, _v4.z);
    for (const s of ['L', 'R']) {
      const F = FL[s], ch = this.chains['F' + s];
      const ankle = rig.worldPos(ch.ic, _v).clone(); // the animated ankle (world)
      const aL = ankle.clone().applyMatrix4(toLocal);
      if (!F.has) { F.p.copy(aL); F.yaw = yawNow; F.has = true; F.step = 0; }
      let dyaw = yawNow - F.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      // too far from where the body wants it: step (the other foot must be planted)
      const other = FL[s === 'L' ? 'R' : 'L'];
      if (F.step === 0 && !(other.step > 0) && (F.p.distanceTo(aL) > 0.13 * this.scale || Math.abs(dyaw) > 0.45)) { F.step = 1e-4; F.s0.copy(F.p); F.y0 = F.yaw; }
      if (F.step > 0) {
        F.step += dt / 0.32;
        const u = Math.min(1, F.step), e = u * u * (3 - 2 * u);
        F.p.copy(F.s0).lerp(aL, e);
        F.p.y += Math.sin(u * Math.PI) * 0.06 * this.scale;
        F.yaw = F.y0 + dyaw * e;
        if (u >= 1) { F.step = 0; F.yaw = yawNow; }
      }
      const tgt = F.p.clone().applyMatrix4(par.matrixWorld);
      rig.worldPos(ch.ia, _v2);
      this.boneFrame(I.pelvis, _q);
      _v3.set(s === 'L' ? 0.08 : -0.08, -0.2, 0.6).applyQuaternion(_q).add(_v2);
      solveTwoBone(rig, ch, tgt, _v3, FL.w, this.scale);
      // the foot keeps the yaw it was planted with (it doesn't swivel on the floor with the body)
      let dy2 = F.yaw - yawNow;
      while (dy2 > Math.PI) dy2 -= Math.PI * 2;
      while (dy2 < -Math.PI) dy2 += Math.PI * 2;
      if (Math.abs(dy2) > 1e-3) { rig.rotateWorld(ch.ic, _q2.setFromAxisAngle(Y, dy2 * FL.w)); rig.update(ch.ic); }
    }
  }

  /** a long sarong or gown lets no heel fly up behind: the feet pass low, a hand's width over the ground */
  _hemStep(dt) {
    if (this._longHem === undefined) this._longHem = !!this.person?.recipe?.shells?.some((k) => /^gar_(sarong|gown|robe)$/.test(k));
    if (!this._longHem) return;
    const on = this.walk && this.ghostLayer.levitate < 0.02 && !(this.ghostLayer.v.crawl > 0.01);
    const w = (this._hemW = damp(this._hemW || 0, on ? 1 : 0, 8, dt));
    if (w < 0.01) return;
    const rig = this.rig, I = this.t.index, y0 = _v2.setFromMatrixPosition(this.inner.matrixWorld).y;
    for (const s of ['L', 'R']) {
      if (this.req['F' + s]) continue;
      const k = s === 'L' ? 'l' : 'r', a = I['foot_' + k], b = I['ball_' + k] ?? I['toe_' + k] ?? I['toes_' + k], q = ((this._hemReq ||= {})[s] ||= { pos: new THREE.Vector3(), footFwd: new THREE.Vector3(), w: 0 });
      rig.worldPos(a, q.pos);
      const rest = this.t.Gp[a].y * this.scale, h = q.pos.y - y0 - rest;
      if (h < 0.02) continue;
      if (b !== undefined) { rig.worldPos(b, q.footFwd).sub(q.pos); const d = this.t.Gp[b].y * this.scale - rest; q.footFwd.y = (q.footFwd.y - d) * 0.35; q.footFwd.normalize(); } else q.footFwd = null;
      q.pos.y = y0 + rest + 0.02 + (h - 0.02) * 0.3;
      q.w = w * smoothstep(0.02, 0.05, h);
      this.req['F' + s] = q;
    }
  }

  _legIK(dt) {
    const rig = this.rig;
    this._footLock(dt);
    this._hemStep(dt);
    for (const s of ['L', 'R']) {
      const slot = this.ik.foot[s];
      const req = this.req['F' + s];
      const ext = slot.target ? this._target(slot.target, slot.pos) : null;
      slot.w = damp(slot.w, ext ? slot.weight : 0, 1 / Math.max(0.05, slot.blend), dt);
      let w = slot.w, pos = ext ? slot.pos : null;
      if (req && req.w > 0.001) { pos = req.pos; w = Math.max(w, req.w); }
      if (!pos || w < 0.002) continue;
      const ch = this.chains['F' + s];
      rig.worldPos(ch.ia, _v);
      // knee forward (character forward) and slightly outward
      this.boneFrame(this.t.index.pelvis, _q);
      _v2.set(s === 'L' ? 0.08 : -0.08, -0.2, 0.6).applyQuaternion(_q).add(_v);
      if (req?.pole) _v2.copy(req.pole);
      solveTwoBone(rig, ch, pos, _v2, w, this.scale);
      if (req?.footFwd) setEndRotation(rig, this.footBasis[s], req.footFwd, req.footUp || _v3.set(0, 1, 0), w);
      else if (slot.orient && slot.target?.isObject3D && ext) {
        slot.target.getWorldQuaternion(_q);
        _v3.set(0, 0, -1).applyQuaternion(_q);
        _v4.set(0, 1, 0).applyQuaternion(_q);
        setEndRotation(rig, this.footBasis[s], _v3, _v4, w);
      }
    }
  }

  _armIK(dt) {
    const rig = this.rig, I = this.t.index;
    for (const s of ['L', 'R']) {
      const slot = this.ik.hand[s];
      const req = this.req[s];
      const ext = slot.target ? this._target(slot.target, slot.pos) : null;
      slot.w = damp(slot.w, ext ? slot.weight : 0, 1 / Math.max(0.05, slot.blend), dt);
      slot.gripW = damp(slot.gripW, ext ? slot.grip : 0, 8, dt);
      let w = slot.w, pos = ext ? slot.pos : null, along = slot.along, palm = slot.palm, pole = slot.pole ? this._target(slot.pole, _v4) : null;
      if (ext && slot.orient && !along && slot.target.isObject3D) {
        slot.target.getWorldQuaternion(_q);
        along = _va[s].set(0, 0, -1).applyQuaternion(_q);
        palm = _vp[s].set(0, -1, 0).applyQuaternion(_q);
      }
      let grip = slot.gripW, fingers = slot.fingers;
      let reqK = 0, reqFingers = null, reqGrip = 0;
      if (req && req.w > 0.001) {
        if (!pos) { pos = req.pos; along = req.along; palm = req.palm; pole = req.pole || null; fingers = req.fingers || null; grip = req.grip ?? 0; }
        else {
          // a reach / interact request BLENDS out of the held grip (position, orientation, pole and finger
          // pose): no snap when its weight crosses the grip's
          reqK = smoothstep(0, 1, req.w / Math.max(1e-3, Math.max(w, req.w)));
          pos = _vb[s].copy(pos).lerp(req.pos, reqK);
          if (along && palm && req.along && req.palm) {
            // slerp the whole hand frame (a lerp of two near-opposite directions collapses: a wrist flip)
            frameQuat(along, palm, _fq1).slerp(frameQuat(req.along, req.palm, _fq2), reqK);
            along = _va2[s].set(0, 0, 1).applyQuaternion(_fq1);
            palm = _vp2[s].set(0, 1, 0).applyQuaternion(_fq1);
          } else { along = req.along || along; palm = req.palm || palm; }
          if (req.pole && reqK > 0.5) pole = req.pole;
          reqFingers = req.fingers || null;
          reqGrip = req.grip ?? 0;
        }
        w = Math.max(w, req.w);
      }
      if (pos && w > 0.002) {
        const ch = this.chains[s];
        // a target that TELEPORTS (> 12 cm in one frame: a new request, a respawned prop) is eased in; a grip
        // riding a moving wheel / bar (a few cm a frame) is followed exactly, so hands never float off it
        const prev = this._ikPrev[s];
        // (pos may already be _vb[s]: ease from the old place through prev.p, never by copying onto itself)
        // prev.p is kept in the body's own space: in world space a car at 26 km/h moves 12 cm a frame, and the hands
        // then trailed behind the wheel for the whole drive
        _ikWas.copy(prev.p).applyMatrix4(this.root.matrixWorld);
        if (prev.has && _ikWas.distanceTo(pos) > 0.12 * this.scale) pos = _vb[s].lerpVectors(_ikWas, pos, 0.45);
        this.root.worldToLocal(prev.p.copy(pos));
        prev.has = true;
        // wrist target: back off from the grip point along the hand
        _v.copy(pos);
        if (along) {
          const hs = this.isMH ? (this._handSize ||= handSize(this.t)) : 1;
          const tube = ext && slot.tube && this.isMH ? slot.tube : null;
          _v.addScaledVector(along, -(tube ? 0.082 * hs : 0.085) * this.scale);
          // the tube lies against the palm (its skin is ~20 mm under the wrist-knuckle line)
          if (palm) _v.addScaledVector(palm, tube ? -(0.0195 * hs * this.scale + tube.r) * (1 - reqK) - 0.02 * this.scale * reqK : -0.02 * this.scale);
        }
        this._clearTorso(_v);
        rig.worldPos(ch.ia, _v2);
        if (ext && slot.tube && this.anim.mode === 'ride') {
          const G = this.t.Gp, ie = I[s === 'L' ? 'lowerarm_l' : 'lowerarm_r'], iw = I[s === 'L' ? 'hand_l' : 'hand_r'];
          const len = (this._armLen ||= G[ch.ia].distanceTo(G[ie]) + G[ie].distanceTo(G[iw])) * this.scale;
          this._rideGap = Math.max(this._rideGap ?? -9, _v2.distanceTo(_v) - 0.93 * len);
        }
        if (!pole) {
          // elbows down, out and a little back
          this.boneFrame(I.spine_03, _q);
          _v3.set(s === 'L' ? 0.4 : -0.4, -0.5, -0.35).applyQuaternion(_q).add(_v2);
          pole = _v3;
        }
        // the pole direction (from the shoulder) is smoothed: the elbow never jumps to the other side
        const ps = this._poleS[s];
        _v4.copy(pole).sub(_v2).normalize();
        if (!ps.has) { ps.d.copy(_v4); ps.has = true; } else ps.d.lerp(_v4, 1 - Math.exp(-14 * Math.max(dt, 1 / 120))).normalize();
        pole = _vpole[s].copy(_v2).addScaledVector(ps.d, 0.4 * this.scale);
        solveTwoBone(rig, ch, _v, pole, w, this.scale);
        if (along && palm) {
          // the hand takes the full target orientation (on its grip), then the wrist is kept inside human
          // limits: no flips, no wrung forearm
          setEndRotation(rig, this.handBasis[s], along, palm, w);
          this._spreadTwist(s, w);
          this._limitWrist(s);
        }
        // contact is all or nothing: the lighter grip pressure of relaxed driving must not leave the
        // fingers a quarter open, half way through the rim
        if (ext && slot.tube && this.isMH) this._tubeGrip(s, slot, Math.min(1, slot.gripW * 1.5) * slot.w * (1 - reqK));
      }
      const fw = grip > 0.01 || fingers || reqK > 0;
      if (reqK > 0) {
        // cross-fade the finger poses of the grip and the request
        if (grip > 0.01 || fingers) this._fingers(s, fingers || 'grip', (grip || 1) * (1 - reqK), 0);
        this._fingers(s, reqFingers || 'grip', (reqGrip || 1) * reqK, req?.phase || 0);
      } else if (fw) this._fingers(s, fingers || 'grip', grip || (req?.w ?? 1), req?.phase || 0);
      (this._fingerSet || (this._fingerSet = {}))[s] = !!fw;
    }
  }

  /** close the hand on the slot's tube (contact solve in the hand's rest frame, re-solved when it moves) */
  _tubeGrip(s, slot, w) {
    const G = (this._gripS || (this._gripS = {}))[s] || (this._gripS[s] = { C: new THREE.Vector3(9, 9, 9), U: new THREE.Vector3(), w: 0, set: null });
    const t = this.t, ih = t.index[s === 'L' ? 'hand_l' : 'hand_r'];
    const hb = this.rig.bones[ih];
    hb.updateWorldMatrix(true, false);
    const inv = _gm.copy(hb.matrixWorld).invert();
    const C = _ga.copy(slot.pos).applyMatrix4(inv).applyQuaternion(t.Gq[ih]).add(t.Gp[ih]);
    const U = _gb.copy(slot.tube.axis).applyQuaternion(slot.target.getWorldQuaternion(_q)).transformDirection(inv).applyQuaternion(t.Gq[ih]);
    if (!G.set || (!slot.tube.keep && (G.C.distanceToSquared(C) > 1e-6 || Math.abs(G.U.dot(U)) < 0.9998))) { // (keep: solved once, fphands.js places the hand)
      G.C.copy(C);
      G.U.copy(U);
      let bend = null;
      if (slot.tube.bend) {
        const L = slot.tube.bend.length();
        bend = (this._bendV ||= new THREE.Vector3()).copy(slot.tube.bend).applyQuaternion(slot.target.getWorldQuaternion(_q)).transformDirection(inv).applyQuaternion(t.Gq[ih]).multiplyScalar(L * this.scale);
      }
      G.set = solveTubeGrip(t, s, C, U, slot.tube.r / this.scale, bend);
    }
    G.w = w;
    G.live = true;
  }

  /**
   * Forearm roll: an IK hand orientation twists only the wrist, which wrings the skin like a candy
   * wrapper. Half of the hand's twist about the forearm axis goes to the forearm (rotating about its own
   * axis keeps the elbow and wrist in place) and the wrist keeps at most ±80° of it.
   */
  /** Clamp the wrist (hand vs forearm): swing at most ~80°, twist at most ~85° (after the forearm roll). */
  _limitWrist(s) {
    const t = this.t, rig = this.rig, I = t.index;
    const ih = I[s === 'L' ? 'hand_l' : 'hand_r'];
    if (ih === undefined) return;
    const H = rig.bones[ih];
    const ax = _v4.copy(t.restPos[ih]).normalize();
    const dev = _q.copy(H.quaternion).multiply(_q2.copy(t.restQuat[ih]).invert()); // deviation in the forearm frame
    const d = dev.x * ax.x + dev.y * ax.y + dev.z * ax.z;
    const tw = _q3.set(ax.x * d, ax.y * d, ax.z * d, dev.w);
    if (tw.lengthSq() < 1e-12) tw.identity(); else tw.normalize();
    const swing = _fq1.copy(dev).multiply(_fq2.copy(tw).invert());
    const sAng = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
    let tAng = 2 * Math.atan2(d, dev.w);
    if (tAng > Math.PI) tAng -= Math.PI * 2;
    if (tAng < -Math.PI) tAng += Math.PI * 2;
    const S_MAX = 1.4, T_MAX = 1.5;
    if (sAng <= S_MAX && Math.abs(tAng) <= T_MAX) return;
    if (sAng > S_MAX) swing.slerp(_fq2.identity(), 1 - S_MAX / sAng);
    if (Math.abs(tAng) > T_MAX) tw.setFromAxisAngle(ax, Math.sign(tAng) * T_MAX);
    H.quaternion.copy(swing).multiply(tw).multiply(t.restQuat[ih]);
    H.updateMatrixWorld(true);
  }

  /** Keep a hand target out of the torso (a capsule from the lower spine to the upper chest). */
  _clearTorso(p) {
    const I = this.t.index, rig = this.rig;
    if (I.spine_01 === undefined || I.spine_03 === undefined) return;
    const a = rig.worldPos(I.spine_01, _ct1), b = rig.worldPos(I.spine_03, _ct2); // up to the chest (mouth / face gestures stay free)
    const ab = _ct3.copy(b).sub(a);
    const k = clamp(_ct4.copy(p).sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
    const c = a.addScaledVector(ab, k);
    const r = 0.12 * this.scale;
    const off = _ct4.copy(p).sub(c);
    const dd = off.length();
    if (dd >= r) return;
    if (dd < 1e-4) { this.boneFrame(I.spine_03, _q); off.set(0, 0, 1).applyQuaternion(_q); } else off.multiplyScalar(1 / dd);
    p.copy(c).addScaledVector(off, r);
  }

  _spreadTwist(s, w) {
    const t = this.t, rig = this.rig, I = t.index;
    const ia = I[s === 'L' ? 'lowerarm_l' : 'lowerarm_r'], ih = I[s === 'L' ? 'hand_l' : 'hand_r'];
    if (ia === undefined || ih === undefined) return;
    const F = rig.bones[ia], H = rig.bones[ih];
    const ax = _v4.copy(t.restPos[ih]).normalize(); // forearm local: elbow -> wrist
    // the hand's deviation from its rest pose, expressed in the forearm frame
    _q.copy(H.quaternion).multiply(_q2.copy(t.restQuat[ih]).invert());
    const d = _q.x * ax.x + _q.y * ax.y + _q.z * ax.z;
    let ang = 2 * Math.atan2(d, _q.w);
    if (ang > Math.PI) ang -= Math.PI * 2;
    if (ang < -Math.PI) ang += Math.PI * 2;
    if (Math.abs(ang) < 1e-3) return;
    const keep = clamp(ang * 0.5, -1.4, 1.4);
    const share = (ang - keep) * w;
    _q3.setFromAxisAngle(ax, share);
    F.quaternion.multiply(_q3);
    H.quaternion.premultiply(_q3.invert());
    F.updateMatrixWorld(true);
  }

  /** finger poses (additive local curls). preset: grip | point | flat | wai | cig | beckon | spread | claw */
  _fingers(s, preset, w, phase = 0) {
    const I = this.t.index;
    const sx = s === 'L' ? 1 : -1;
    const ax = _fa[s] || (_fa[s] = new THREE.Vector3(0, 0, -sx));
    // every curl goes into this frame's TARGET (accumulated per joint); _applyFingers() eases the joints
    // toward it, so presets cross-fade instead of snapping
    const acc = this._fAcc || (this._fAcc = new Map());
    const rig = { addAxis: (i, axis, a) => { if (i === undefined || !a) return; const key = i * 3 + (axis === ax ? 0 : axis === _tf[s] ? 2 : 1); const e = acc.get(key); if (e) e.a += a; else acc.set(key, { i, axis, a }); } };
    const curl = (f, a1, a2, a3) => {
      const n = (k) => I[`${f}_0${k}_${s.toLowerCase()}`];
      rig.addAxis(n(1), ax, a1 * w); rig.addAxis(n(2), ax, a2 * w); rig.addAxis(n(3), ax, a3 * w);
    };
    const thumb = (a1, a2, a3) => {
      const n = (k) => I[`thumb_0${k}_${s.toLowerCase()}`];
      const tax = _ta[s] || (_ta[s] = new THREE.Vector3(sx * 0.6, 0.2, 0.4).normalize());
      const tf = _tf[s] || (_tf[s] = flexAxis('thumb', s));
      rig.addAxis(n(1), tax, a1 * w); rig.addAxis(n(2), tf, a2 * w); rig.addAxis(n(3), tf, a3 * w);
    };
    const F = ['index', 'middle', 'ring', 'pinky'];
    switch (preset) {
      case 'grip': for (const f of F) curl(f, 1.05, 1.25, 0.8); thumb(0.5, 0.4, 0.4); break;
      case 'point': curl('index', -0.05, -0.05, 0); for (const f of F.slice(1)) curl(f, 1.3, 1.4, 0.9); thumb(0.4, 0.5, 0.4); break;
      // an idle hand: every finger a little more bent than the one before it, never quite still
      case 'rest': case 'press': {
        const L = this.life, c = preset === 'press' ? 0.25 : 1 + 2.2 * (L?.fist(s) || 0), tm = this.time * 0.23 + (L?.fseed || 0) + (s === 'L' ? 40 : 0);
        F.forEach((f, i) => { const n = c * (1 + 0.16 * noise.noise2D(tm, i * 3.7)); curl(f, (0.2 + 0.08 * i) * n, (0.36 + 0.06 * i) * n, (0.2 + 0.03 * i) * n); });
        thumb(0.22 * c, 0.16 * c, 0.12 * c);
        break;
      }
      case 'flat': case 'wai': for (const f of F) curl(f, 0.02, 0.03, 0.02); thumb(preset === 'wai' ? 0.12 : 0, 0, 0); break;
      // cigarette between index and middle: those two relaxed and nearly straight, ring and pinky softly
      // curled, the thumb loose
      case 'cig': curl('index', 0.22, 0.28, 0.14); curl('middle', 0.26, 0.3, 0.14); curl('ring', 0.6, 0.65, 0.4); curl('pinky', 0.7, 0.62, 0.38); thumb(0.25, 0.2, 0.12); break;
      case 'beckon': {
        const b = 0.5 + 0.5 * Math.sin(phase);
        for (const f of F) curl(f, 0.3 + b * 0.9, 0.3 + b * 0.8, 0.2 + b * 0.5);
        thumb(0.2, 0.2, 0.1);
        break;
      }
      case 'spread': for (const f of F) curl(f, -0.12, 0.05, 0.05); break;
      case 'claw': for (const f of F) curl(f, 0.3, 0.9, 1.0); thumb(0.3, 0.5, 0.6); break;
      case 'phone': for (const f of F) curl(f, 0.85, 0.75, 0.35); thumb(0.35, 0.15, 0.05); break;
      case 'sheet': {
        // absolute pose (grip.js), laid over the clip in _applyFingers
        const G = (this._sheetS || (this._sheetS = {}))[s] || (this._sheetS[s] = { set: solveSheetGrip(this.t, s), w: 0 });
        G.w = w;
        G.live = true;
        break;
      }
      case 'note': if (this._pinchS?.[s]) Object.assign(this._pinchS[s], { w, live: true }); break;
      // a spoon lies on the middle finger, held there by the thumb and the index
      case 'spoon': curl('index', 0.72, 0.62, 0.3); curl('middle', 0.86, 0.78, 0.42); curl('ring', 1.0, 0.95, 0.5); curl('pinky', 1.05, 0.95, 0.5); thumb(0.62, 0.32, 0.26); break;
      case 'pinch': curl('index', 0.6, 0.6, 0.4); for (const f of F.slice(1)) curl(f, 0.9, 1.0, 0.7); thumb(0.5, 0.3, 0.3); break;
      default: break;
    }
  }

  // ---- face: blink, talk jaw, expressions -> shader uniforms
  _face(dt) {
    const F = this.faceS, ex = F.expr, U = this.U;
    const ao = this.actions.out;
    for (const k in ex) ex[k] = damp(ex[k], (this.expression[k] || 0) + (k === 'sad' ? ao.sad : k === 'creepy' ? ao.creepy : 0), 6, dt);
    const nerv = ex.fear * 0.8 + (this.anim.mode === 'run' ? 0.3 : 0);
    let blink = 0;
    const fc = this.face.update(dt, ex);
    if (!this.look.noBlink && !this.ghostLayer.noBlink && ex.held < 0.5) {
      F.blinkT -= dt;
      if (F.blinkT <= 0 && F.blinking <= 0) {
        F.blinking = 1e-4;
        F.blinkT = (1.8 + Math.random() * 4.2) / (1 + nerv * 2);
        if (Math.random() < 0.12) F.blinkT = 0.3;
      }
    }
    if (F.blinking > 0) {
      F.blinking += dt;
      const u = F.blinking / 0.17;
      blink = u < 0.38 ? Math.sin((u / 0.38) * Math.PI / 2) : Math.max(0, 1 - (u - 0.38) / 0.62) ** 1.5;
      if (u >= 1) F.blinking = 0;
    }
    // jaw: syllables while talking
    let jt = 0;
    if (F.talk) {
      F.talkT -= dt;
      if (F.talkT <= 0) {
        F.talkT = 0.07 + Math.random() * 0.13;
        F.jawT = Math.random() < 0.16 ? 0.03 : (0.25 + Math.random() * 0.75) * F.amp;
      }
      jt = F.jawT;
    }
    jt = Math.max(jt, ex.surprise * 0.55, ex.fear * 0.22) + (this.actions.jaw || 0) + fc.jaw;
    F.jaw = damp(F.jaw, jt, 20, dt);
    const lidDown = clamp(-this.lookS.eyePitch * 1.1, 0, 0.35); // upper lids follow a downward gaze
    const wide = clamp(ex.fear + ex.surprise * 0.8 + ex.creepy * 0.5 + this.ghostLayer.stare * 0.6, 0, 1);
    const squint = clamp(ex.smile * 0.45 + ex.anger * 0.5 + this.actions.squint, 0, 1);
    const closed = clamp(Math.max(blink, F.closed, this.actions.eyesClosed || 0, fc.closed), 0, 1);
    const open = (1 - closed) * (1 - lidDown) * (1 - squint * 0.3);
    U.uEye.value.set(open, open, squint, wide * (1 - closed));
    const rest = this.look.face.smile || 0;
    U.uFaceA.value.set(F.jaw, clamp(ex.smile + rest * 0.35 + (this.actions.smile || 0), 0, 1.3), clamp(ex.sad * 0.9 + ex.anger * 0.3 + ex.fear * 0.25, 0, 1), this.ghostLayer.mouthStretch);
    // gore: blood runs grow at a rate (seconds), crush is a shape change
    const G = this._gore;
    for (const k in G.tgt) { const d = G.tgt[k] - G.cur[k]; G.cur[k] += Math.sign(d) * Math.min(Math.abs(d), dt * (k === 'crush' ? 3 : G.speed)); }
    U.uGore.value.set(G.cur.bleedEyes, G.cur.bleedMouth, G.wound ? G.cur.amount : 0, settings.get('gore') === 'reduced' ? 1 : 0);
    U.uCrush.value = G.cur.crush;
    U.uFaceB.value.set(clamp(ex.surprise + ex.fear * 0.6 + (this.actions.brow || 0), 0, 1.2), clamp(ex.anger + ex.creepy * 0.2, 0, 1), clamp(ex.sad + ex.fear * 0.7, 0, 1), clamp(ex.creepy, 0, 1.2));
    if (this.isMH) this._mhFace(dt, closed, lidDown, squint, wide);
  }

  /** MakeHuman face: per-eye blinks (desync), expressions -> morph channels, ghost skin / eyes / veil uniforms */
  _mhFace(dt, closed, lidDown, squint, wide) {
    const F = this.faceS, ex = F.expr, U = this.U, gl = this.ghostLayer, gv = gl.v;
    let bL = closed, bR = closed;
    const des = clamp(gv.blinkDesync, 0, 1);
    if (des > 0.01) {
      // the right eye keeps its own, slower blink: sometimes only one eye closes
      F.b2T = (F.b2T ?? 1.5) - dt;
      if (F.b2T <= 0 && !(F.b2 > 0)) { F.b2 = 1e-4; F.b2T = (1.2 + Math.random() * 5) / (0.5 + des); F.b2Dur = 0.17 + Math.random() * 0.6 * des; }
      let b2 = 0;
      if (F.b2 > 0) {
        F.b2 += dt;
        const u = F.b2 / F.b2Dur;
        b2 = u < 0.4 ? Math.sin((u / 0.4) * Math.PI / 2) : Math.max(0, 1 - (u - 0.4) / 0.6);
        if (u >= 1) F.b2 = 0;
      }
      const forced = Math.max(F.closed, this.actions.eyesClosed || 0);
      bR = Math.max(forced, bR * (1 - des), b2);
    }
    if (F.talk && F.talkT > (F._lastTalkT ?? 0)) F.syl = (F.syl || 0) + 1;
    F._lastTalkT = F.talkT;
    const A = U.uFaceA.value, B = U.uFaceB.value;
    driveMHFace(U, {
      blinkL: bL, blinkR: bR, lidDown: clamp(lidDown / 0.35, 0, 1) * 0.8, squint, wide,
      jaw: A.x, smile: A.y, frown: A.z, stretch: A.w, browRaise: B.x, browFurrow: B.y, browSad: B.z, creepy: B.w,
      fear: ex.fear, anger: ex.anger, talk: F.talk, syl: F.syl || 0, uncanny: gv.uncanny,
      amp: this._exprAmp ?? 1,
    });
    // the resting face, given up as an expression or speech takes over
    if (this._rest?.length) {
      const free = 1 - clamp(ex.sad + ex.fear + ex.anger + ex.creepy + ex.surprise + (F.talk ? 0.5 : 0), 0, 1), W0 = U.uMorphW.value;
      for (const [i, v] of this._rest) W0[i] = Math.min(1.4, W0[i] + v * free);
    }
    this.face.apply(U.uMorphW.value, ex);
    const b = this._mhBase || { veins: 0, pupils: 0, veil: 0 };
    U.uGhost2.value.x = b.veins + gv.veins;
    U.uGhost2.value.y = gl.set.has('pupils') ? gv.pupils : b.pupils;
    // ghost motion: the mouth too wide (past the jaw's range), the gulp of the all-at-once breath
    const W = U.uMorphW.value, gk = gl.gapeK, gs = gl.gaspK;
    if (gk > 0) { W[11] = Math.max(W[11], 1.38 * gk); W[15] = Math.max(W[15], 1.25 * gk); W[18] = Math.max(W[18], 0.7 * gk); W[2] = W[3] = Math.max(W[2], 0.8 * gk); }
    if (gs > 0) { W[11] = Math.max(W[11], 0.55 * gs); W[2] = W[3] = Math.max(W[2], 0.6 * gs); }
    U.uVeil.value.x = Math.max(b.veil, gv.hairOverFace);
    const gap = gv.veilGap;
    U.uVeil.value.y = -gap * 0.033;
    U.uVeil.value.z = Math.abs(gap) > 0.05 ? 0.015 * Math.min(1, Math.abs(gap)) : 0;
  }

  _heldProps(dt) {
    for (const k in this.held) {
      const h = this.held[k];
      if (h.phone) {
        // fingers wrap the phone's edge, the thumb rests over the screen
        if (!this._fingerSet?.[h.side]) this._fingers(h.side, 'phone', 1);
        continue;
      }
      if (h.cig) {
        // the resting hold keeps the smoker's fingers (when no action poses them this frame)
        if (!this._fingerSet?.[h.side]) this._fingers(h.side, 'cig', 1);
        const S = this._smoke || {};
        let mouth = null, fwd = null;
        if ((S.exhale || 0) > 0.05 && this.jaw) {
          mouth = this.jaw.getWorldPosition(new THREE.Vector3());
          this.boneFrame(this.t.index.Head, _q);
          fwd = new THREE.Vector3(0, -0.25, 1).normalize().applyQuaternion(_q);
        }
        h.cig.update(dt, S.drag || 0, S.exhale || 0, mouth, fwd);
        this._smoke = null;
        // the smoking cycle: a drag every 9-17 s while idle (gameplay may also play('smoke') itself)
        if (this.autoSmoke !== false && !this.walk && !this.actions.list.length && !this.isDouble) {
          this._smokeT = (this._smokeT ?? 6) - dt;
          if (this._smokeT <= 0) { this._smokeT = 9 + Math.random() * 8; this.play('smoke', { side: h.side }); }
        }
        continue;
      }
      if (!h.hang) continue;
      // hanging props keep their own "down" (damped pendulum) instead of rotating rigidly with the hand
      h.grip.getWorldQuaternion(_q);
      _v.set(0, -1, 0).applyQuaternion(_q);
      _q2.setFromUnitVectors(_v, _v2.set(0, -1, 0));
      _q3.copy(_q).invert().multiply(_q2).multiply(_q);
      h.mesh.quaternion.slerp(_q3, dt > 0 ? 1 - Math.exp(-7 * dt) : 1);
    }
  }
}

const _vd = new THREE.Vector3();
const _va = { L: new THREE.Vector3(), R: new THREE.Vector3() }, _vp = { L: new THREE.Vector3(), R: new THREE.Vector3() };
const _vpole = { L: new THREE.Vector3(), R: new THREE.Vector3() };
const _fq1 = new THREE.Quaternion(), _fq2 = new THREE.Quaternion(), _fm = new THREE.Matrix4();
const _ct1 = new THREE.Vector3(), _ct2 = new THREE.Vector3(), _ct3 = new THREE.Vector3(), _ct4 = new THREE.Vector3();
/** quaternion of the frame (x = palm x along, y = palm made orthogonal, z = along) */
function frameQuat(along, palm, out) {
  const z = _ct1.copy(along).normalize();
  const y = _ct2.copy(palm).addScaledVector(z, -palm.dot(z));
  if (y.lengthSq() < 1e-10) y.set(z.y, z.z, z.x).addScaledVector(z, -z.dot(_ct3.set(z.y, z.z, z.x)));
  y.normalize();
  const x = _ct3.crossVectors(y, z);
  return out.setFromRotationMatrix(_fm.makeBasis(x, y, z));
}
const _vb = { L: new THREE.Vector3(), R: new THREE.Vector3() }, _va2 = { L: new THREE.Vector3(), R: new THREE.Vector3() }, _vp2 = { L: new THREE.Vector3(), R: new THREE.Vector3() };
const _fa = {}, _ta = {};

/** pelvis model position at the start of a clip (template units) */
function pelvisOf(clip, t) {
  const out = new THREE.Vector3().copy(t.Gp[t.index.pelvis]);
  if (!clip) return out;
  const tr = clip.tracks.find((x) => x.name === 'pelvis.position');
  if (!tr) return out;
  // pelvis local position is in the root bone frame (Z-up); convert with the root's rest rotation
  const p = new THREE.Vector3(tr.values[0], tr.values[1], tr.values[2]);
  const ri = t.parent[t.index.pelvis];
  return p.applyQuaternion(t.Gq[ri]).add(t.Gp[ri]);
}
