// The two people in the front seats: the partner's body (a puppet moved by what the other game sends),
// the seat beside the driver, and the friend's torch.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { PlayerBody, createHumanoid } from '../characters/index.js';
import { assetParts } from '../props/lib/assets.js';
import { clamp, damp, smoothstep } from '../core/math.js';
import { Work, glide, rodHand } from './hands.js';

const _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

/** Seat a body in the front-left seat (PlayerBody only knows the driver's). */
export function sitBeside(body, t) {
  const h = body.humanoid, seat = t.seats.frontPassenger;
  body.vehicle = t;
  body.mode = 'taxi';
  h.sitAt(seat, { pose: 'sitCar', blend: 0.01, instant: true, back: 0.02 });
  seat.add(body.base);
  body.base.position.set(0, 0, 0);
  body.base.quaternion.identity();
  body._grips = [];
  body._eyeInit = false;
  t.root.updateMatrixWorld(true);
  const roof = seat.worldToLocal(t.anchors.roofTop.getWorldPosition(new THREE.Vector3())).y - 0.08;
  body._seatFit = { base: h.root.position.y, baseZ: h.root.position.z, drop: 0, target: 0, t: 0, slide: 0, slideT: 0, ceil: roof };
}

/**
 * The partner: an ordinary character (head and all) with the player body's seat, wheel grips, reaching and
 * wiping. aim(yaw, pitch, lean) is where the real person looks, in the cab's frame.
 */
export function makePuppet(look, driver) {
  const t = g.taxi;
  const h = createHumanoid(look);
  h.noThrottle = true;
  litFolds(h.materials.body);
  const b = Object.assign(Object.create(PlayerBody.prototype), {
    humanoid: h, root: h.root, base: new THREE.Object3D(), eye: new THREE.Object3D(), mode: 'foot', held: null, vehicle: null,
    walkEnabled: false, speed: 0, _grips: [], _reach: null, _wipe: null, _eyeS: new THREE.Vector3(),
    _acc: { v: new THREE.Vector3(), last: new THREE.Vector3(), has: false, lean: new THREE.Vector2(), vel: new THREE.Vector2() },
  });
  const want = { yaw: 0, pitch: 0, lean: 0 }, at = { ...want }, vel = { ...want };
  const lean = new THREE.Vector2(), point = new THREE.Vector3();
  let shake = 0;
  b.at = at;
  const work = (b.work = new Work(b, { friend: !driver }));
  if (driver) b.enterVehicle(t);
  else sitBeside(b, t);
  b.wipe = (p) => work.wipe(p);
  if (!driver) b.reach = (target, o = {}) => work.control(o.control, target, o);
  b.aim = ([yaw, pitch, l]) => Object.assign(want, { yaw, pitch, lean: l });
  b.sign = (kind) => {
    if (kind === 'shake') shake = 1.3;
    else if (kind === 'nod') h.play('nod');
    else work.point(dirPoint(at.yaw, at.pitch, h, point, 6).sub(h.headPosition));
  };
  b.off = g.engine.onUpdate((dt) => {
    b._dt = dt;
    b._vehicleReactions(dt);
    b._seatClearance(dt);
    b._actionsUpdate(dt);
    // his head follows what the other computer says without a corner in the movement (critically damped)
    for (let n = Math.ceil(dt / 0.02), d = dt / n; n > 0; n--) for (const k in at) {
      vel[k] += ((want[k] - at[k]) * 324 - vel[k] * 36) * d;
      at[k] += vel[k] * d;
    }
    h.bodyLean = lean.set(b._acc.lean.x + at.lean * 0.16, b._acc.lean.y);
    shake = Math.max(0, shake - dt);
    const no = shake > 0 ? Math.sin(shake * 13) * 0.3 * Math.min(1, shake * 2) : 0;
    // looking far round: the shoulders come too
    h.root.rotation.y = damp(h.root.rotation.y, Math.sign(at.yaw) * clamp((Math.abs(at.yaw) - 0.9) * 0.6, 0, 0.6), 6, dt);
    h.lookAt(dirPoint(at.yaw + no, at.pitch, h, point, 4), { speed: 14 });
  }, 15);
  b.remove = () => {
    b.off();
    work.dispose();
    for (const gr of b._grips) gr.removeFromParent();
    b.base.removeFromParent();
    h.dispose();
  };
  return b;
}

/**
 * The two sit closer to each other than anybody sits to a passenger, their elbows bent sharply: where a sleeve folds over
 * itself in the crook, the cloth that turns up is lit from the side one sees, not black.
 */
function litFolds(mat) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    base.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '  if (vPart > 6.5 && vPart < 7.5 && dot(normal, vViewPosition) < 0.0) normal = -normal;\n#include <lights_physical_fragment>');
  };
  mat.customProgramCacheKey = () => key.call(mat) + ':folds';
  mat.needsUpdate = true;
}

/** A world point `far` metres from the character's eyes along a look direction in the cab's frame. */
function dirPoint(yaw, pitch, h, out, far) {
  const c = Math.cos(pitch);
  _d.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c).transformDirection(g.taxi.bodyInner.matrixWorld);
  return out.copy(h.headPosition).addScaledVector(_d, far);
}

const _t = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), LAP = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, 0.1, 0, 'YXZ'));

/**
 * The friend's torch: a real one (CC0 scan). It lies in his lap; lit, his right hand carries it before the shoulder and it
 * shines where he looks, a little behind his eyes, as heavy things do. When that hand has other work the torch goes back
 * into the lap, still burning, and is picked up again after.
 */
export class Torch {
  constructor(work) {
    this.w = work;
    this.near = false; // something is held into the beam (the paper)
    this.on = false; // as the switch says; the light itself comes when the hand has it
    this.lit = 0;
    this.up = 0;
    this.a = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
    const holder = (this.holder = new THREE.Object3D()), cab = g.taxi.bodyInner;
    cab.add(holder);
    const parts = assetParts('small_plastic_torch');
    if (parts) {
      const model = new THREE.Group();
      for (const p of parts) model.add(new THREE.Mesh(p.geo, p.mat));
      this.model = lensForward(model);
      holder.add(this.model);
    }
    // the light takes the place of the parked motorbike's lamp, so the number of lights (and every shader) stays the same
    const bike = g.bike.spot;
    const s = (this.light = new THREE.SpotLight(0xffe9c4, 0, 45, 0.3, 0.6, 1.25));
    if ((s.castShadow = bike.castShadow)) {
      s.shadow.mapSize.copy(bike.shadow.mapSize);
      s.shadow.bias = bike.shadow.bias;
      s.shadow.camera.near = 0.3;
      s.shadow.camera.far = 35;
    }
    this.bikeWas = bike.visible;
    bike.visible = false;
    cab.add(s, s.target);
    this.fn = (G, H) => {
      holder.updateWorldMatrix(true, false);
      G.P.set(0, 0, 0.018).applyMatrix4(holder.matrixWorld);
      rodHand(work, G, H, _t.set(0, 0, -1).transformDirection(holder.matrixWorld), 0.52, 0.0165, ELBOW);
    };
    work.torch = this;
    this.off = g.engine.onUpdate((dt) => this.update(dt), 56);
  }
  /** the hand is on it and it is off his lap: nothing else can use that hand yet */
  get held() { return this.up > 0.02; }
  wants() { return this.on || this.held; }
  set(on) {
    if (on === this.on) return;
    this.on = on;
    if (!on) this._click();
  }
  _click() {
    g.audio?.play?.('switch_click', { object: this.holder, volume: 0.7 });
  }
  update(dt) {
    if (!(dt > 0)) return;
    const w = this.w, h = w.body.humanoid, I = h.t.index, H = w.H.R, cab = g.taxi.bodyInner, A = this.a, o = this.holder;
    const gripped = H.was === this.fn && H.k >= 1;
    if (this.on && gripped && !this.has) this._click();
    this.has = this.on && (this.has || gripped);
    this.up = clamp(this.up + (this.on && gripped && !H.next ? dt / 0.55 : -dt / 0.38));
    this.lit = damp(this.lit, this.has ? 1 : 0, this.has ? 30 : 60, dt);
    // ---- it follows the eyes on a spring: late off the mark, a touch too far, still
    const L = w.look(), ty = clamp(L.yaw, -1.7, 1.9), tp = clamp(L.pitch, -0.9, 0.7);
    for (let n = Math.ceil(dt / 0.012), d = dt / n; n > 0; n--) {
      A.vy += ((ty - A.yaw) * 190 - A.vy * 20) * d;
      A.vp += ((tp - A.pitch) * 190 - A.vp * 19 - (g.taxi.physicsSim?.susp?.heave || 0) * 6) * d;
      A.yaw += A.vy * d;
      A.pitch += A.vp * d;
    }
    // ---- the lap: between his thighs
    const m = (a, b, k, out) => h.rig.worldPos(I[a], out).lerp(h.rig.worldPos(I[b], _w), k);
    m('thigh_l', 'calf_l', 0.5, _t).add(m('thigh_r', 'calf_r', 0.5, _u)).multiplyScalar(0.5);
    cab.worldToLocal(_t).add(_u.set(0.01, 0.052, 0));
    // ---- up: before the right shoulder, further round with the look
    const k = glide(this.up), side = clamp(A.yaw, -1.5, 1.3) * 0.55 - 0.42, br = Math.sin(w.t * 1.4) * 0.002;
    const over = 1 - smoothstep(0.35, 0.8, Math.abs(A.yaw + 0.1)); // (out of the windscreen: higher, so that the beam clears the dashboard)
    _u.set(-0.33 - Math.sin(side) * 0.37, 0.925 + 0.045 * over + clamp(A.pitch, -0.7, 0.5) * 0.14 + br, 0.08 - Math.cos(side) * 0.4);
    o.position.lerpVectors(_t, _u, k);
    o.position.y += Math.sin(k * Math.PI) * 0.03;
    o.quaternion.copy(LAP).slerp(_q.setFromEuler(_e.set(A.pitch + 0.07 + 0.035 * over, A.yaw + 0.03, 0)), k);
    _d.set(0, 0, -1).applyQuaternion(o.quaternion);
    // on the dashboard or the door half a metre away the eye would close itself against it: no white blob
    this.far = damp(this.far ?? 9, inside(o.position, _d), 9, dt);
    // (its light begins where it leaves the cab, not on the top of the dashboard under it)
    this.light.position.copy(o.position).addScaledVector(_d, 0.1 + 0.42 * smoothstep(1.5, 5, this.far));
    this.light.target.position.copy(o.position).addScaledVector(_d, 5);
    this.light.intensity = this.lit < 0.01 ? 0 : this.lit * (this.near ? 0.5 : Math.min(26, 13 * Math.pow(this.far, 1.25)));
  }
  dispose() {
    this.off();
    this.w.torch = null;
    g.bike.spot.visible = this.bikeWas;
    this.holder.removeFromParent();
    this.light.target.removeFromParent();
    this.light.removeFromParent();
    this.light.dispose();
  }
}
const ELBOW = [0.3, -0.88, 0.14];
/** How far a ray from p along d (cab space) runs before it meets the inside of the car; 9 = out of a window. */
function inside(p, d) {
  let far = 9;
  const hit = (t, solid) => { if (t > 0 && t < far && solid(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t)) far = t; };
  if (d.z < 0) hit((-0.52 - p.z) / d.z, (x, y) => y < 0.85 && Math.abs(x) < 0.75);
  if (d.x < 0) hit((-0.7 - p.x) / d.x, (x, y, z) => y < 0.87 || z > 0.2);
  if (d.x > 0) hit((0.22 - p.x) / d.x, (x, y, z) => z > -0.3 || y < 0.85);
  if (d.y < 0) hit((0.3 - p.y) / d.y, () => true);
  if (d.y > 0) hit((1.3 - p.y) / d.y, (x, y, z) => z > -0.35);
  return far;
}

/** Turn the scan so that its long axis lies along -Z with the wide end (the lens) in front, centred on the handle. */
function lensForward(model) {
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const k = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  const others = ['x', 'y', 'z'].filter((a) => a !== k);
  let wide = 0;
  const v = new THREE.Vector3();
  model.traverse((o) => {
    const p = o.geometry?.attributes.position;
    for (let i = 0; p && i < p.count; i++) {
      v.fromBufferAttribute(p, i).sub(mid);
      wide += Math.sign(v[k]) * Math.hypot(v[others[0]], v[others[1]]) * (Math.abs(v[k]) > size[k] * 0.4 ? 1 : 0);
    }
  });
  for (const c of model.children) c.position.sub(mid);
  const axis = new THREE.Vector3();
  axis[k] = Math.sign(wide) || 1;
  model.quaternion.setFromUnitVectors(axis, new THREE.Vector3(0, 0, -1));
  model.scale.setScalar(0.17 / size[k]);
  return model;
}
