// First-person player body on the GLB humanoid (PlayerBody API of src/characters).
//   eye   Object3D at the (smoothed) eye point: cameraRig.attach(player.eye, player.base)
//   base  yaw frame for the camera: world-aligned on foot, the seat's frame in a vehicle
//   mode  'foot' | 'taxi' | 'bike'
// The head, hair and eyes are a separate draw on LAYERS.PLAYER_HEAD (never seen by the
// first-person camera, visible in mirrors); the rest of the body is on DEFAULT.
import * as THREE from 'three';
import { engine } from '../../core/Engine.js';
import { input } from '../../core/Input.js';
import { cameraRig } from '../../core/CameraRig.js';
import { colliders } from '../../core/Colliders.js';
import { bus } from '../../core/Events.js';
import { LAYERS } from '../../core/layers.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { HumanoidGLB } from './Humanoid.js';
import { PRESETS } from '../Presets.js';
import { noMouthView } from './mhperson.js';
import { MH } from './mhpack.js';
import { measureTube, heldSheet } from './grip.js';
import { FPHands, kindOf } from './fphands.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

/**
 * Split the skinned geometry: what he sees of himself (sleeves, hands, trousers, legs) and what only the mirrors show
 * (head, hair, neck, torso and the shirt on it). The shoulder line is repeated per pixel by the shader (MH_FP, uFpCut).
 */
function splitHead(geo, t) {
  if (geo.userData.headSplit) return geo.userData.headSplit;
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, part = geo.attributes.apart;
  const head = new Set([t.index.Head, t.index.neck_01, t.index.eye_l, t.index.eye_r, ...['hair_1', 'hair_2', 'hair_3', 'hairL_1', 'hairL_2', 'hairR_1', 'hairR_2'].map((n) => t.index[n])]);
  const hw = (i) => { let w = 0; for (let k = 0; k < 4; k++) if (head.has(si.getComponent(i, k))) w += sw.getComponent(i, k); return w; };
  const pos = geo.attributes.position, mask = geo.attributes.amask;
  const legs = (MH.meta.garments || []).indexOf('trousers');
  const cut = [Math.abs(t.Gp[t.index.upperarm_l].x) + 0.03, legs, t.Gp[t.index.foot_l].y + 0.12, 1.06]; // shoulder line |x|, trousers layer, height up to which skin shows, 1 + how near the eye the shirt starts
  const sh = (i) => {
    const pt = part ? part.getX(i) : 0;
    if (Math.abs(pos.getX(i)) > cut[0]) return 0;
    return pt === 7 ? (Math.floor(mask.getX(i) / 4) === legs ? 0 : 1) : pos.getY(i) > cut[2] ? 1 : 0;
  };
  const idx = geo.index.array;
  const A = [], B = [], M = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const pa = part ? part.getX(a) : 0;
    const n = sh(a) + sh(b) + sh(c), card = part && pa > 1.5 && pa !== 7; // hair, lashes, teeth...: never his own view
    // teeth (5) / tongue (6) last in the head, so a closed mouth draws less
    if (card || n || (hw(a) + hw(b) + hw(c)) / 3 > 0.5) (pa > 4.5 && pa < 6.5 ? M : A).push(a, b, c);
    if (!card && (hw(a) + hw(b) + hw(c)) / 3 < 0.9) B.push(a, b, c); // the shader leaves the torso out unless he looks down at himself
  }
  const mk = (arr) => { const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(arr); g.boundingSphere = geo.boundingSphere; return g; };
  const headGeo = mk(A.concat(M));
  headGeo.userData.mouthStart = A.length;
  geo.userData.fpCut = cut;
  geo.userData.headSplit = { head: headGeo, headNoMouth: noMouthView(headGeo), body: mk(B) };
  return geo.userData.headSplit;
}

/** Height (seat-local y) of the cabin ceiling above a seat: the first cabin surface straight above it. */
function cabinCeiling(vehicle, seat) {
  try {
    seat.updateWorldMatrix(true, false);
    const o = seat.localToWorld(new THREE.Vector3(0, 0.45, 0));
    const up = new THREE.Vector3(0, 1, 0).transformDirection(seat.matrixWorld);
    const meshes = vehicle.cabinSurfaces ? vehicle.cabinSurfaces() : [];
    const hit = meshes.length ? new THREE.Raycaster(o, up, 0.15, 1.2).intersectObjects(meshes, false)[0] : null;
    if (hit) return seat.worldToLocal(hit.point.clone()).y;
    const roof = vehicle.anchors?.roofTop;
    if (roof) return seat.worldToLocal(roof.getWorldPosition(new THREE.Vector3())).y - 0.08; // outer roof - roof + headliner
  } catch (e) {
    /* no ceiling: no adjustment */
  }
  return null;
}

const SIDES = ['L', 'R'];
export class PlayerBodyGLB {
  constructor(spec = {}) {
    // Ton is an average Thai man (about 1.70 m): taller bodies put his hair through the taxi's roof
    const look = { ...PRESETS.ton, id: 'player', ...spec };
    look.height = Math.min(look.height ?? 1.7, 1.7);
    // Ton's own high-top sneakers (sneakers.js: an original, unbranded design)
    look.accessories = [...new Set([...(look.accessories || []), 'sneakers'])];
    this.humanoid = new HumanoidGLB(look);
    const h = this.humanoid;
    this.root = h.root;
    this.base = new THREE.Object3D();
    this.base.name = 'player-base';
    this.eye = new THREE.Object3D();
    this.eye.name = 'player-eye';
    this.base.add(this.eye);
    this.mode = 'foot';
    this.held = null;
    this.walkEnabled = false;
    this.speed = 0;
    this.groundFn = null;
    this.surfaceFn = null;
    this.vehicle = null;
    this._eyeS = new THREE.Vector3();
    this._eyeInit = false;
    this._acc = { v: new THREE.Vector3(), last: new THREE.Vector3(), has: false, lean: new THREE.Vector2(), vel: new THREE.Vector2() };
    this._reach = null;
    this._stepPhase = 0;
    // head on PLAYER_HEAD: split the body draw (from the full merged geometry, mouth included)
    const sp = splitHead(h.person ? h.person.geo : h.body.geometry, h.t);
    h.body.geometry = sp.body;
    h._headSplit = true;
    this.headMesh = new THREE.SkinnedMesh(h._mouthOn ? sp.head : sp.headNoMouth, h.materials.body);
    this.headMesh.name = 'player-head';
    this.headMesh.bind(h.rig.skeleton, new THREE.Matrix4());
    // mirrors only: culled with the character's fixed bind-pose sphere
    this.headMesh.boundingSphere = h._cullSphere || null;
    this.headMesh.frustumCulled = !!h._cullSphere;
    h._setMouth = (on) => {
      if (on === h._mouthOn) return;
      h._mouthOn = on;
      this.headMesh.geometry = on ? sp.head : sp.headNoMouth;
    };
    this.headMesh.castShadow = true;
    h.inner.add(this.headMesh);
    h._setLod = () => {}; // the player is always full detail
    h.cigRest = false; // the player's hands are driven by the cabin / held items
    h.footLock = false; // first person: the legs follow the camera body, not planted
    h.noThrottle = true; // the first-person camera rides on his head bone: always posed at full rate
    this.headMesh.layers.set(LAYERS.PLAYER_HEAD);
    h.eyes.layers.set(LAYERS.PLAYER_HEAD);
    if (h.worn) h.worn.layers.set(LAYERS.PLAYER_HEAD);
    h.body.frustumCulled = false;
    // the first-person body: no torso, neck or shirt front in his own view; the inside of a sleeve is dark cloth (MH_FP)
    const fpMat = h.materials.body.clone();
    fpMat.onBeforeCompile = h.materials.body.onBeforeCompile;
    fpMat.customProgramCacheKey = h.materials.body.customProgramCacheKey;
    fpMat.defines = { ...(fpMat.defines || {}), MH_FP: '' };
    const cut = (h.person ? h.person.geo : null)?.userData.fpCut;
    if (cut) { h.U?.uFpCut?.value.fromArray(cut); this._torso = cut[3]; }
    fpMat.userData = { ...h.materials.body.userData };
    h.materials.fpBody = fpMat;
    h.body.material = fpMat;
    // the front of the shirt over the breastbone: looking down, the eyes come forward until they clear it
    {
      const p = h.body.geometry.attributes.position, part = h.body.geometry.attributes.apart, ny = h.t.Gp[h.t.index.neck_01].y;
      let best = -9;
      this._chest = -1;
      // the opening of the collar: its middle (in the neck bone's space) and radius
      const top = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) if (part && Math.abs(part.getX(i) - 7) < 0.4 && Math.abs(p.getX(i)) < 0.1 && p.getY(i) > ny - 0.01) top.expandByPoint(v.fromBufferAttribute(p, i));
      if (!top.isEmpty()) {
        const ib = h.t.index.neck_01;
        this._collar = top.getCenter(new THREE.Vector3()).sub(h.t.Gp[ib]).applyQuaternion(h.t.Gq[ib].clone().invert());
        this._collarR = Math.max(top.max.x - top.min.x, top.max.z - top.min.z) * 0.5 * h.scale + 0.02;
      }
      for (let i = 0; i < p.count; i++) if (part && Math.abs(part.getX(i) - 7) < 0.4 && Math.abs(p.getX(i)) < 0.03 && p.getY(i) < ny - 0.08 && p.getY(i) > ny - 0.22 && p.getZ(i) > best) { best = p.getZ(i); this._chest = i; }
    }
    h.fpHands = true;
    this.fp = new FPHands(this); // his hands on what he holds, solved after the camera
    this._off = engine.onUpdate((dt) => this.update(dt), 15);
    this._offLean = engine.onUpdate(() => this._leanOver(), 50.5, { always: true }); // after the camera rig
    // eye point relative to the head bone (between the eyes, slightly forward)
    this._eyeLocal = new THREE.Vector3();
    {
      const t = h.t, hb = t.index.Head;
      const mid = t.eyeCenters[0].clone().add(t.eyeCenters[1]).multiplyScalar(0.5);
      mid.z += 0.012;
      this._eyeLocal.copy(mid).sub(t.Gp[hb]).applyQuaternion(t.Gq[hb].clone().invert()).multiplyScalar(1 / h.headScale);
      // the same offset in the body's look frame (x right, y up, -z forward; model space faces +Z)
      const o = mid.clone().sub(t.Gp[hb]).multiplyScalar(h.scale);
      this._eyeOff = new THREE.Vector3(-o.x, o.y, -o.z);
    }
    this._placeBase();
  }

  // ---------------------------------------------------------------- API
  setGroundFn(fn) { this.groundFn = fn; this.humanoid.setGroundFn(fn); }
  setSurfaceFn(fn) { this.surfaceFn = fn; }
  setWalkEnabled(b) { this.walkEnabled = !!b; if (!b && this.mode === 'foot') this.humanoid.setMode('stand'); }
  setPosition(pos, yaw = 0) {
    if (this.mode !== 'foot') this.exitVehicle();
    this.root.position.copy(pos);
    this.root.rotation.set(0, yaw, 0);
    this._eyeInit = false;
    this._placeBase();
  }

  enterVehicle(vehicle) {
    const h = this.humanoid;
    const A = vehicle.anchors || {};
    this.vehicle = vehicle;
    const bike = vehicle.kind === 'bike' || vehicle.kind === 'motorcycle' || (!A.driverSeat && A.seat);
    this.mode = bike ? 'bike' : 'taxi';
    const seat = bike ? A.seat : A.driverSeat;
    if (!seat) return;
    h.sitAt(seat, { pose: bike ? 'ride' : 'drive', blend: 0.6, back: bike ? 0.0 : 0.02 });
    seat.add(this.base);
    this.base.position.set(0, 0, 0);
    this.base.quaternion.identity();
    this._grips = [];
    if (!bike) {
      // steering grips at ~9:15, children of the spinning wheel so the hands turn it
      const anchor = A.steeringWheel;
      const spin = vehicle.parts?.steering?.spin || A.hornPad?.parent || anchor;
      const R = vehicle.steeringRadius ?? 0.19; // the taxi measures its modelled rim
      // wheel frame: XY = rim plane. Which way +Z faces differs between models (the GLB binder points
      // it into the dash), so take the driver's side from the eye / seat position, not a convention
      spin.updateWorldMatrix(true, false);
      const eyeW = A.driverEye ? A.driverEye.getWorldPosition(new THREE.Vector3()) : seat.localToWorld(new THREE.Vector3(0, 0.7, 0));
      const toDriver = Math.sign(spin.worldToLocal(eyeW).z) || 1; // +1: +Z faces the driver
      // the same for up and right: the taxi's wheel has +Y pointing DOWN, which turned both hands over (palms
      // to the driver, thumbs hanging behind the rim)
      const inW = spin.getWorldQuaternion(new THREE.Quaternion()).invert();
      const up = Math.sign(new THREE.Vector3(0, 1, 0).applyQuaternion(inW).y) || 1;
      const rt = Math.sign(new THREE.Vector3(1, 0, 0).applyQuaternion(seat.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(inW).x) || 1;
      for (const [side, sx] of [['L', -rt], ['R', rt]]) {
        const ang = Math.atan2(up * 0.17, sx); // a little above the spokes: ten to three
        const g = new THREE.Object3D();
        g.name = 'grip' + side;
        spin.add(g);
        // the grip point is the rim's centreline: the palm closes on it, the fingers wrap over the top
        // of the rim toward the dash
        g.position.set(Math.cos(ang) * R, Math.sin(ang) * R, 0);
        const radial = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0);
        const along = new THREE.Vector3(0, 0, -toDriver).addScaledVector(radial, -0.25).add(new THREE.Vector3(0, 0.55 * up, 0)).normalize(); // fingers wrap forward/up
        const palm = radial.clone().multiplyScalar(-1).add(new THREE.Vector3(0, 0, -0.35 * toDriver)).normalize(); // palm toward the rim/centre
        const z = along.clone().negate(), y = palm.clone().negate();
        const x = new THREE.Vector3().crossVectors(y, z).normalize();
        y.crossVectors(z, x);
        g.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, z));
        this._grips.push(g);
        const tan = new THREE.Vector3(-Math.sin(ang), Math.cos(ang), 0);
        const tb = measureTube(spin, g.position, tan);
        if (tb) g.position.copy(tb.c);
        h.setHandTarget(side, g, { grip: 1, blend: 0.35, tube: { keep: !!this.fp, r: tb ? tb.r : 0.0155, axis: tan.applyQuaternion(g.quaternion.clone().invert()), bend: radial.clone().multiplyScalar(-0.5 / R).applyQuaternion(g.quaternion.clone().invert()) } });
      }
      this.fp?.grips.wheel(vehicle, spin, R, toDriver, up, rt);
      if (A.pedalThrottle) h.setFootTarget('R', A.pedalThrottle, { blend: 0.4, orient: false });
      if (A.pedalClutch) h.setFootTarget('L', A.pedalClutch, { blend: 0.4, orient: false });
      // head clearance: measure the headliner above the seat; once seated, the hips settle into the
      // cushion until his hair clears it by 5 cm (see _seatClearance)
      this._seatFit = { base: h.root.position.y, baseZ: h.root.position.z, drop: 0, target: 0, t: 0, slide: 0, slideT: 0, ceil: cabinCeiling(vehicle, seat) };
    } else {
      for (const [side, k] of [['L', 'handleL'], ['R', 'handleR']]) {
        if (!A[k]) continue;
        const g = new THREE.Object3D();
        A[k].add(g);
        const along = new THREE.Vector3(side === 'L' ? 0.25 : -0.25, -0.55, -0.8).normalize();
        const palm = new THREE.Vector3(0, -1, 0.35).normalize();
        const z = along.clone().negate(), y = palm.clone().negate();
        const x = new THREE.Vector3().crossVectors(y, z).normalize();
        y.crossVectors(z, x);
        g.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, z));
        this._grips.push(g);
        const bar = new THREE.Vector3(1, 0, 0);
        const tb = measureTube(A[k], g.position, bar);
        if (tb) g.position.copy(tb.c);
        h.setHandTarget(side, g, { grip: 1, blend: 0.3, tube: { keep: !!this.fp, r: tb ? tb.r : 0.016, axis: bar.applyQuaternion(g.quaternion.clone().invert()) } });
      }
      if (A.handleL && A.handleR) this.fp?.grips.bars(vehicle, { L: A.handleL, R: A.handleR });
      if (vehicle.ride && A.footL && A.footR) {
        // his feet: on the pegs, or on the ground when it stands (_rider moves them)
        this._feet = { L: new THREE.Object3D(), R: new THREE.Object3D(), walk: 0, lean: new THREE.Vector2() };
        for (const s of ['L', 'R']) { vehicle.root.add(this._feet[s]); h.setFootTarget(s, this._feet[s], { blend: 0.3 }); }
        this._rider(0);
      } else {
        if (A.footL) h.setFootTarget('L', A.footL, { orient: false });
        if (A.footR) h.setFootTarget('R', A.footR, { orient: false });
      }
    }
    this._eyeInit = false;
  }

  exitVehicle() {
    const h = this.humanoid;
    if (!this.vehicle) return;
    this._seatFit = null;
    this.fp?.grips.off();
    if (this._feet) { this._feet.L.removeFromParent(); this._feet.R.removeFromParent(); this._feet = null; }
    if (h.soft) h.soft.wind = 0;
    for (const g of this._grips || []) g.removeFromParent();
    this._grips = [];
    for (const s of ['L', 'R']) { h.setHandTarget(s, null); h.setFootTarget(s, null); }
    h.detach(engine.scene);
    this.root.position.y = this.groundFn ? this.groundFn(this.root.position.x, this.root.position.z) : 0;
    h.setMode('stand');
    this.mode = 'foot';
    this.vehicle = null;
    this._placeBase();
    this._eyeInit = false;
  }

  /** Reach for a control / object; resolves when the hand arrives (then returns to the wheel). */
  reach(target, opts = {}) {
    const side = opts.hand || (this.mode === 'taxi' ? 'L' : 'R');
    // holding on to something (hold: until told otherwise): the hand closes on it in its own way (fphands.js); hold 0 lets go
    if (this.fp && target?.isObject3D) {
      const has = this.fp.has(target);
      if ((opts.hold ?? 0.25) > 100 && opts.press === false) {
        this.fp.grab(side, target, opts.as || kindOf(target));
        return new Promise((resolve) => setTimeout(() => resolve(true), (opts.duration ?? 0.42) * 1000));
      }
      if (has && !(opts.hold > 0)) { this.fp.drop(has); return Promise.resolve(true); }
      if (!target.parent || (opts.hold === 0 && opts.press === false)) return Promise.resolve(true); // (a thing already let go)
      if (this.mode === 'taxi') {
        // a control of the car, with the hand on its side
        let hand = opts.hand;
        if (!hand) { target.getWorldPosition(_v2); this.base.worldToLocal(_v2); hand = _v2.x > 0.1 ? 'R' : 'L'; }
        return this.fp.touch(hand, target, FPHands.control(opts.control), opts);
      }
    }
    return new Promise((resolve) => {
      if (this._reach) this._reach.resolve(false);
      this._reach = { target, side, t: 0, dur: opts.duration ?? 0.42, hold: opts.hold ?? 0.25, resolve, done: false, press: opts.press !== false };
    });
  }

  /** Hold an item in front of the body ('paper','amulet','keys','coffee','coins','garland'); null = put away. */
  hold(item) {
    const h = this.humanoid;
    if (this.held && this.held !== item) h.dropItem(this.held);
    this.held = item || null;
    if (item) h.holdItem(item, item === 'paper' ? 'L' : 'R');
    bus.emit('player:hold', { item: this.held });
    if (item === 'amulet') bus.emit('amulet:hold', { active: true });
  }

  /** Palms together, a slow bow (fphands.js): { sticks: the incense between them, secs, onTouch }. */
  wai(opts) { return this.fp.wai(opts); }
  /** The incense into the pot with thumb and two fingers: spot = Object3D where it ends up; onPlant when it stands. */
  plant(sticks, spot, opts) { return this.fp.plant(sticks, spot, opts); }
  /** Tears a bag of crisps open and eats from it (fphands.js): { crisp, bites, wipe, onRip(k), onTake(i), onBite(i, at) }. */
  eatChips(bag, opts) { return this.fp.eatChips(bag, opts); }

  /** Wipe condensation at a world point (hand flat, circling); resolves when done. */
  wipe(point, opts = {}) {
    return new Promise((resolve) => {
      this._wipe = { point: point.clone ? point.clone() : new THREE.Vector3(point.x, point.y, point.z), t: 0, dur: opts.duration ?? 1.3, side: opts.hand || 'R', resolve };
    });
  }

  dispose() { this._off?.(); this._offLean?.(); this.fp?.dispose(); this.base.removeFromParent(); this.humanoid.dispose(); }

  // ---------------------------------------------------------------- update (order 15, before the humanoid)
  update(dt) {
    const h = this.humanoid;
    this._dt = dt;
    if (this.mode === 'foot') {
      this._footController(dt);
      this._footLookDown(dt);
    } else this._vehicleReactions(dt);
    if (this.mode === 'taxi') this._seatClearance(dt);
    else if (this._feet) this._rider(dt);
    this._actionsUpdate(dt);
    // head follows the camera look (the body follows the camera on foot)
    const lookPt = _v.copy(cameraRig.lookDirection || _v2.set(0, 0, -1)).multiplyScalar(3);
    this.eye.getWorldPosition(_v2);
    h.lookAt(lookPt.add(_v2), { speed: 10, weight: 0.85 });
    this._placeBase();
  }

  _placeBase() {
    const h = this.humanoid;
    if (this.mode === 'foot') {
      if (this.base.parent !== this.root.parent && this.root.parent) this.root.parent.add(this.base);
      this.base.position.copy(this.root.position);
      this.base.quaternion.identity();
    }
    // eye = smoothed head PIVOT + the eye offset turned by the LOOK direction, all in the base (seat)
    // frame. Turning the offset with the camera rather than the head bone breaks the feedback loop
    // camera -> look-at -> head -> eye -> camera (micro-jitter); the pivot follows the neck and spine
    // (breathing, lean, bumps) through a time-based filter, and a moving vehicle never makes it lag.
    const hb = h.rig.bone('Head');
    hb.updateWorldMatrix(true, false);
    this.base.updateWorldMatrix(true, false);
    _m.copy(this.base.matrixWorld).invert();
    const dt = this._dt || 1 / 60;
    _v.setFromMatrixPosition(hb.matrixWorld).applyMatrix4(_m);
    if (!this._eyeInit) { this._eyeS.copy(_v); this._eyeInit = true; }
    this._eyeS.lerp(_v, 1 - Math.exp(-(this.mode === 'foot' ? 14 : 18) * dt));
    const look = cameraRig.lookDirection;
    if (look && this._eyeOff) {
      // look direction in the base frame -> yaw / pitch (base forward = -Z)
      this.base.getWorldQuaternion(_q).invert();
      _v2.copy(look).applyQuaternion(_q).normalize();
      const yaw = Math.atan2(-_v2.x, -_v2.z), pitch = Math.asin(clamp(_v2.y, -1, 1));
      _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
      _v2.copy(this._eyeOff).applyQuaternion(_q);
      this.eye.position.copy(this._eyeS).add(_v2);
    } else {
      _v2.copy(this._eyeLocal).applyMatrix4(hb.matrixWorld).applyMatrix4(_m);
      this.eye.position.copy(_v2);
    }
  }

  /**
   * Looking down or over a shoulder he bends his neck, as people do: the eyes move out over the arm, just far enough that
   * the open collar (his neck is never drawn) stays below the picture. So the shirt can always be there, and the sleeves
   * run into it from every angle instead of ending in the air at the shoulder.
   */
  _leanOver() {
    const h = this.humanoid, look = cameraRig.lookDirection, fp = 1 - clamp(cameraRig.cineBlend || 0, 0, 1);
    if (!this._collar || !look || fp <= 0 || !this.root.visible) return;
    const cam = engine.camera, L = Math.hypot(look.x, look.z);
    if (L < 1e-3) return;
    const p = -Math.asin(clamp(look.y, -1, 1)), V = (cam.fov * Math.PI) / 360, ax = look.x / L, az = look.z / L;
    let d = 0, sit = 0;
    if (this.mode === 'bike') {
      // riding, eyes on the road: he sits back and low behind the bars, so his hands, the bars and the lamp are in the
      // picture; his own chest (which would be too) is left out until he looks down or round
      this.vehicle.root.getWorldQuaternion(_q);
      _v2.set(0, 0, -1).applyQuaternion(_q);
      const yaw = Math.acos(clamp((ax * _v2.x + az * _v2.z) / Math.max(1e-3, Math.hypot(_v2.x, _v2.z)), -1, 1));
      sit = (1 - smoothstep(0.36, 0.62, p)) * (1 - smoothstep(0.25, 0.6, yaw)) * fp;
      cam.position.addScaledVector(_v2, -0.16 * sit);
      cam.position.y -= 0.085 * sit;
      cam.updateMatrixWorld(true);
    }
    if (h.U?.uFpCut && this._torso !== undefined) h.U.uFpCut.value.w = sit > 0 ? 0 : this._torso;
    // the collar is a ring: how far it stands in front of the lower edge of the picture (the plane n through the eye)
    const s = Math.sin(V + p), nh = Math.cos(V + p);
    if (s > 0.2) {
      _v.copy(this._collar).applyMatrix4(h.rig.bones[h.t.index.neck_01].matrixWorld).sub(cam.position);
      if (_v.lengthSq() > 1) return; // the view is somewhere else
      d = (_v.x * ax + _v.z * az + this._collarR + (_v.y * nh) / s) * smoothstep(0.2, 0.6, s);
    }
    if (this.mode !== 'foot' && this._chest >= 0) {
      // facing the wheel or the bars and looking into his lap: clear of the breastbone as well
      this.base.getWorldQuaternion(_q);
      _v2.set(0, 0, -1).applyQuaternion(_q);
      const face = _v2.x * ax + _v2.z * az, k = clamp((p - 0.45) / 0.42, 0, 1) * smoothstep(0.3, 0.8, face);
      if (k > 0) {
        h.body.applyBoneTransform(this._chest, _v.fromBufferAttribute(h.body.geometry.attributes.position, this._chest)).applyMatrix4(h.body.matrixWorld).sub(cam.position);
        d = Math.max(d, (_v.x * ax + _v.z * az + 0.05) * k * k * (3 - 2 * k));
      }
    }
    d = clamp(d, 0, 0.36) * fp * (1 - sit);
    if (d < 1e-4) return;
    cam.position.x += ax * d;
    cam.position.z += az * d;
    cam.updateMatrixWorld(true);
  }

  /** Seated in the taxi: settle the hips into the cushion until the hair clears the headliner by 5 cm. */
  _seatClearance(dt) {
    const S = this._seatFit, h = this.humanoid;
    const seat = h.root.parent;
    if (!S || S.ceil == null || !seat || dt <= 0) return;
    S.t += dt;
    if (S.t > 0.9) {
      // the sitting blend has settled: head top (skin + ~3 cm of hair) along the head's up axis
      const t = h.t;
      h.boneFrame(t.index.Head, _q);
      _v.set(0, 1, 0).applyQuaternion(_q);
      h.rig.bone('Head').getWorldPosition(_v2).addScaledVector(_v, (t.headTop + 0.03) * h.scale);
      seat.worldToLocal(_v2);
      const need = _v2.y + 0.05 - S.ceil;
      if (need > 0.002) S.target = Math.min(0.14, S.target + need);
    }
    S.drop = damp(S.drop, S.target, 6, dt);
    h.root.position.y = S.base - S.drop;
    // reach: a straight arm at full stretch makes the two-bone IK snap and jitter (and the hands stop
    // short of the rim). Slide the seat forward until both elbows keep a comfortable bend (≤ 84 % reach),
    // back again if the hands are cramped against the chest.
    if (S.t > 0.9 && this._grips?.length === 2) {
      let r = 0, rMin = 9;
      for (const [k, g] of [['L', this._grips[0]], ['R', this._grips[1]]]) {
        const ch = h.chains[k];
        if (!ch) continue;
        h.rig.worldPos(ch.ia, _v);
        g.getWorldPosition(_v2);
        const q = _v.distanceTo(_v2) / Math.max(0.1, (ch.lenA + ch.lenB) * h.scale);
        r = Math.max(r, q);
        rMin = Math.min(rMin, q);
      }
      if (r > 0.86) S.slideT = Math.min(0.16, (S.slideT || 0) + (r - 0.84) * 0.5);
      else if (rMin < 0.62) S.slideT = Math.max(0, (S.slideT || 0) - (0.64 - rMin) * 0.5);
    }
    S.slide = damp(S.slide || 0, S.slideT || 0, 4, dt);
    h.root.position.z = S.baseZ - S.slide;
  }

  /** On foot, looking down bends the upper back forward (head over the chest) so the legs and feet show. */
  _footLookDown(dt) {
    const h = this.humanoid;
    const dy = (cameraRig.lookDirection || _v2.set(0, 0, -1)).y;
    const target = clamp((-dy - 0.4) * 0.6, 0, 0.33);
    const L = this._footLean || (this._footLean = new THREE.Vector2());
    L.x = 0;
    L.y = damp(L.y, target, 8, dt);
    h.bodyLean = L;
  }

  _footController(dt) {
    const h = this.humanoid;
    const r = this.root;
    let mx = 0, my = 0;
    if (this.walkEnabled) { mx = input.axis.moveX || 0; my = input.axis.moveY || 0; }
    const run = this.walkEnabled && input.down('run');
    const len = Math.hypot(mx, my);
    const target = len > 0.05 ? (run ? 3.0 : 1.35) * Math.min(1, len) : 0;
    this.speed = damp(this.speed, target, target > this.speed ? 6 : 9, dt);
    const yaw = cameraRig.worldYaw ?? 0;
    if (this.speed > 0.05) {
      const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), rt = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const dir = f.multiplyScalar(my).addScaledVector(rt, mx);
      if (dir.lengthSq() > 1e-6) dir.normalize();
      r.position.addScaledVector(dir, this.speed * dt);
      const res = colliders.resolve(r.position, 0.28);
      if (res && res.isVector3) r.position.copy(res);
      if (this.groundFn) { const gy = this.groundFn(r.position.x, r.position.z); if (Number.isFinite(gy)) r.position.y = gy; }
      h.setMode(this.speed > 2 ? 'run' : 'walk');
      // footsteps
      this._stepPhase += dt * (this.speed > 2 ? 2.9 : 1.9);
      if (this._stepPhase >= 1) {
        this._stepPhase -= 1;
        bus.emit('player:footstep', { surface: this.surfaceFn ? this.surfaceFn(r.position.x, r.position.z) : 'asphalt', position: r.position.clone() });
      }
    } else if (h.mode === 'walk' || h.mode === 'run') h.setMode('stand');
    // the body turns toward the view direction (lags slightly; keeps the shoulders natural)
    let dy = yaw - r.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const turn = this.speed > 0.1 ? 9 : Math.abs(dy) > 0.9 ? 4 : 0;
    r.rotation.y += dy * (1 - Math.exp(-turn * dt));
  }

  _vehicleReactions(dt) {
    // torso sways with the seat acceleration (spring): lean back on throttle, forward on braking, out in turns
    const h = this.humanoid;
    const seat = this.root.parent;
    if (!seat || dt <= 0) return;
    seat.getWorldPosition(_v);
    const A = this._acc;
    if (A.has) {
      const vel = _v2.copy(_v).sub(A.last).divideScalar(dt);
      const acc = vel.clone().sub(A.v).divideScalar(dt);
      A.v.copy(vel);
      seat.getWorldQuaternion(_q).invert();
      acc.applyQuaternion(_q); // seat-local: -Z forward
      const tx = clamp(-acc.x * 0.012, -0.12, 0.12), tz = clamp(acc.z * 0.01, -0.12, 0.12);
      A.vel.x += ((tx - A.lean.x) * 40 - A.vel.x * 7) * dt;
      A.vel.y += ((tz - A.lean.y) * 40 - A.vel.y * 7) * dt;
      A.lean.addScaledVector(A.vel, dt);
    }
    A.last.copy(_v);
    A.has = true;
    h.bodyLean = A.lean;
    // grip pressure: relaxed on a straight road, firmer when steering hard (wheel or bars)
    const steer = Math.abs(this.vehicle?.physics?.steer ?? 0);
    const g = 0.8 + 0.2 * clamp(steer * 2, 0, 1);
    for (const sd of ['L', 'R']) if (h.ik.hand[sd].target) h.ik.hand[sd].grip = g;
  }

  /** On the motorbike: he stays more upright than the bike, crouches a little into the wind, a foot goes down when it stands. */
  _rider(dt) {
    const h = this.humanoid, b = this.vehicle, R = b.ride, F = this._feet, A = b.anchors, L = this._acc.lean, v = Math.abs(R.v);
    h.bodyLean = F.lean.set(L.x * 0.4 - R.lean * 0.34, L.y * 0.8 + smoothstep(4, 14, v) * 0.1 + R.brake * 0.03);
    F.walk = damp(F.walk, R.v < -0.05 ? 1 : 0, 6, dt);
    if (h.soft) h.soft.wind = clamp(v / 14, 0, 1);
    b.root.updateWorldMatrix(true, false);
    for (const s of SIDES) {
      const o = F[s], x = s === 'L' ? -1 : 1, down = s === 'L' ? Math.max(R.stand, F.walk) : F.walk;
      A['foot' + s].getWorldPosition(o.position);
      b.root.worldToLocal(o.position);
      o.position.y += 0.085;
      const step = R.paddle * 2 + (x > 0 ? Math.PI : 0), k = down * down * (3 - 2 * down);
      _v2.set(x * 0.3, 0.09 + Math.max(0, Math.cos(step)) * 0.05 * F.walk, 0.02 + Math.sin(step) * 0.17 * F.walk);
      o.position.lerp(_v2, k);
      o.position.y += Math.sin(k * Math.PI) * 0.07 - (s === 'L' ? R.shift * 0.018 : 0);
      // the left foot works the gear pedal, the right one the back brake
      o.rotation.set((s === 'L' ? -R.shift * 0.35 : -Math.max(R.brake, R.rear || 0) * 0.22) * (1 - k), -x * 0.14, -R.lean * (1 - k), 'YXZ');
    }
  }

  _actionsUpdate(dt) {
    const h = this.humanoid;
    // reach for controls (taxi.onReach)
    const R = this._reach;
    if (R) {
      R.t += dt;
      const p = h._target(R.target, new THREE.Vector3());
      const w = R.t < R.dur ? smoothstep(0, R.dur, R.t) : R.t < R.dur + R.hold ? 1 : 1 - smoothstep(R.dur + R.hold, R.dur + R.hold + 0.4, R.t);
      if (p) {
        h.reachReq = { side: R.side, pos: p, w, fingers: heldSheet.root && R.target.parent === heldSheet.root ? 'sheet' : R.press ? 'point' : 'grip' };
      }
      if (!R.done && R.t >= R.dur) { R.done = true; R.resolve(true); }
      if (R.t > R.dur + R.hold + 0.4) { this._reach = null; h.reachReq = null; }
    }
    const W = this._wipe;
    if (W) {
      W.t += dt;
      const k = W.t / W.dur;
      const env = smoothstep(0, 0.15, k) * (1 - smoothstep(0.85, 1, k));
      const a = W.t * 9;
      const p = W.point.clone().add(new THREE.Vector3(Math.cos(a) * 0.05, Math.sin(a) * 0.04, 0));
      h.reachReq = { side: W.side, pos: p, w: env, fingers: 'flat' };
      if (k >= 1) { this._wipe = null; h.reachReq = null; W.resolve(true); }
    }
    // held items in front of the body (paper raised to read, amulet clasped)
    if (this.fp && this.held && this.held !== 'paper') { h.holdReq = null; this.fp.carry(this.held); } else if (this.held === 'paper') h.holdReq = { side: 'L', at: 'read' };
    else if (this.held === 'amulet') h.holdReq = { side: 'R', at: 'clasp' };
    else if (this.held) h.holdReq = { side: 'R', at: 'show' };
    else h.holdReq = null;
  }
}
