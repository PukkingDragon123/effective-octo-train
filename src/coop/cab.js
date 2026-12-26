// The two people in the front seats: the partner's body (a puppet moved by what the other game sends),
// the seat beside the driver, and the friend's torch.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { PlayerBody, createHumanoid } from '../characters/index.js';
import { assetParts } from '../props/lib/assets.js';
import { clamp, damp } from '../core/math.js';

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
  const b = Object.assign(Object.create(PlayerBody.prototype), {
    humanoid: h, root: h.root, base: new THREE.Object3D(), eye: new THREE.Object3D(), mode: 'foot', held: null, vehicle: null,
    walkEnabled: false, speed: 0, _grips: [], _reach: null, _wipe: null, _eyeS: new THREE.Vector3(),
    _acc: { v: new THREE.Vector3(), last: new THREE.Vector3(), has: false, lean: new THREE.Vector2(), vel: new THREE.Vector2() },
  });
  const want = { yaw: 0, pitch: 0, lean: 0 }, at = { yaw: 0, pitch: 0, lean: 0 };
  const lean = new THREE.Vector2(), point = new THREE.Vector3();
  let shake = 0;
  if (driver) b.enterVehicle(t);
  else sitBeside(b, t);
  b.at = at;
  b.aim = ([yaw, pitch, l]) => Object.assign(want, { yaw, pitch, lean: l });
  b.sign = (kind) => {
    if (kind === 'shake') shake = 1.3;
    else if (kind === 'nod') h.play('nod');
    else h.play('point', { side: driver || h.ik.hand.R.target ? 'L' : 'R', target: dirPoint(at.yaw, at.pitch, h, new THREE.Vector3(), 6) });
  };
  b.off = g.engine.onUpdate((dt) => {
    b._dt = dt;
    b._vehicleReactions(dt);
    b._seatClearance(dt);
    b._actionsUpdate(dt);
    for (const k in at) at[k] = damp(at[k], want[k], 14, dt);
    h.bodyLean = lean.set(b._acc.lean.x + at.lean * 0.16, b._acc.lean.y);
    shake = Math.max(0, shake - dt);
    const no = shake > 0 ? Math.sin(shake * 13) * 0.3 * Math.min(1, shake * 2) : 0;
    // looking far round: the shoulders come too
    h.root.rotation.y = damp(h.root.rotation.y, Math.sign(at.yaw) * clamp((Math.abs(at.yaw) - 0.9) * 0.6, 0, 0.6), 6, dt);
    h.lookAt(dirPoint(at.yaw + no, at.pitch, h, point, 4), { speed: 14 });
  }, 15);
  b.remove = () => {
    b.off();
    for (const gr of b._grips) gr.removeFromParent();
    b.base.removeFromParent();
    h.dispose();
  };
  return b;
}

/** A world point `far` metres from the character's eyes along a look direction in the cab's frame. */
function dirPoint(yaw, pitch, h, out, far) {
  const c = Math.cos(pitch);
  _d.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c).transformDirection(g.taxi.bodyInner.matrixWorld);
  return out.copy(h.headPosition).addScaledVector(_d, far);
}

/** The friend's torch: a real one (CC0 scan), in the right hand while it is lit. It shines where he looks. */
export class Torch {
  constructor(humanoid) {
    this.h = humanoid;
    this.on = false;
    const holder = (this.holder = new THREE.Object3D());
    g.taxi.bodyInner.add(holder);
    const parts = assetParts('small_plastic_torch');
    if (parts) {
      const model = new THREE.Group();
      for (const p of parts) model.add(new THREE.Mesh(p.geo, p.mat));
      this.model = lensForward(model);
      holder.add(this.model);
    }
    holder.visible = false;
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
    s.target.position.set(0, 0, -5);
    g.taxi.bodyInner.add(s, s.target);
    // how the right hand lies on the tube: over the top, thumb forward
    const grip = (this.grip = new THREE.Object3D());
    holder.add(grip);
    grip.position.z = 0.02;
    const back = new THREE.Vector3(0.62, 0.05, 0.78).normalize(), up = new THREE.Vector3(0.1, 1, 0);
    const x = new THREE.Vector3().crossVectors(up, back).normalize();
    grip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(back, x), back));
    this.tube = { r: 0.017, axis: new THREE.Vector3(0, 0, -1).applyQuaternion(grip.quaternion.clone().invert()) };
  }
  set(on) {
    if (on === this.on) return;
    this.on = on;
    this.holder.visible = on;
    this.light.intensity = on ? 26 : 0;
    this.h.setHandTarget('R', on ? this.grip : null, { grip: 1, blend: 0.3, tube: this.tube });
    g.audio?.play?.('switch_click', { object: this.holder, volume: 0.7 });
  }
  /** yaw, pitch in the cab's frame. */
  aim(yaw, pitch) {
    if (!this.on) return;
    const a = clamp(yaw, -1.3, 0.6) * 0.6 - 0.45; // held in front of the right shoulder
    const p = this.holder.position.set(-0.37 - Math.sin(a) * 0.36, 0.86, 0.12 - Math.cos(a) * 0.36);
    this.holder.quaternion.setFromEuler(_e.set(clamp(pitch, -0.9, 0.9) + 0.06, yaw, 0));
    _d.set(0, 0, -1).applyQuaternion(_q.copy(this.holder.quaternion));
    this.light.position.copy(p).addScaledVector(_d, 0.1);
    this.light.target.position.copy(p).addScaledVector(_d, 5);
  }
  dispose() {
    this.set(false);
    g.bike.spot.visible = this.bikeWas;
    this.holder.removeFromParent();
    this.light.target.removeFromParent();
    this.light.removeFromParent();
    this.light.dispose();
  }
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
