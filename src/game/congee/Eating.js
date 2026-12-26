// Ton at the table, first person: the spoon, the bowl, the cup of water, the coffee.
//   const m = new Meal(shop, { player, onBite({ amount, hot }), onSip(kind, amount) })
//   m.sit(); m.serve('congee' | 'water' | 'coffee'); m.press(item, point); m.hold = bool; m.update(dt); m.stand(ground)
// One button: press = the spoon goes where he looks, digs and comes up; keep holding = he blows on it; let go = he eats.
// A cup is drunk for as long as the button is held. The hands follow the things (humanoid hand targets).
import * as THREE from 'three';
import { g } from '../context.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { cameraRig } from '../../core/CameraRig.js';
import { Congee, createSpoon, createCup, steam } from '../../props/congee/index.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V(), _q = new THREE.Quaternion(), _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4(), _a = V(), _b = V();
const sfx = (id, o) => g.audio?.play?.(id, o);
// spoon steps: seconds
const T = { over: 0.42, dig: 0.4, lift: 0.55, eat: 0.42, out: 0.26, back: 0.5 };

/** Quaternion with local +Z along `handle` and +Y as near `up` as possible. */
function aim(out, handle, up) {
  _z.copy(handle).normalize();
  _x.crossVectors(up, _z).normalize();
  _y.crossVectors(_z, _x);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export class Meal {
  constructor(shop, { player = g.player, onBite = null, onSip = null } = {}) {
    this.shop = shop;
    this.player = player;
    this.onBite = onBite;
    this.onSip = onSip;
    this.group = new THREE.Group(); // table space: the bowl's place is the origin
    this.group.name = 'meal';
    shop.bowlSpot.add(this.group);
    this.eye = new THREE.Object3D();
    shop.seat.add(this.eye);
    this.eye.position.set(0, 0.71, -0.17);
    this.items = {};
    this.heat = 1;
    this.hold = false;
    this.seated = false;
    this.phase = 'rest';
    this.t = 0;
    this.load = { k: 0, yolk: 0, heat: 0 };
    this.t0 = { p: V(), q: new THREE.Quaternion() };
    this.goal = { p: V(), q: new THREE.Quaternion() };
    this.aimAt = V();
    this.clock = 0;
  }

  // --------------------------------------------------------------- seat
  sit() {
    const p = this.player, h = p.humanoid, seat = this.shop.seat;
    p.setWalkEnabled(false);
    p.mode = 'table'; // not on foot, in no vehicle
    h.sitAt(seat, { pose: 'sit', blend: 0.5 });
    seat.add(p.base);
    p.base.position.set(0, 0, 0);
    p.base.quaternion.identity();
    cameraRig.attach(this.eye, seat, { yaw: 0, pitch: -0.5, limits: { yawMin: -1.9, yawMax: 1.9, pitchMin: -1.25, pitchMax: 0.7 } });
    cameraRig.leanAmount = { side: 0.12, forward: 0.08, down: 0.02 };
    this.seated = true;
    // the left hand rests on the table by the bowl
    this.restL = this._grip(this.group, [-0.15, 0.022, 0.085]);
    h.setHandTarget('L', this.restL, { grip: 0.22, blend: 0.5, along: V(0.55, -0.05, -0.8).normalize(), palm: V(0, -1, 0) });
    this.restR = this._grip(this.group, [0.17, 0.022, 0.12]);
    h.setHandTarget('R', this.restR, { grip: 0.22, blend: 0.5, along: V(-0.45, -0.05, -0.85).normalize(), palm: V(0, -1, 0) });
    this._toWorldDirs(['L', 'R']);
  }
  _grip(parent, p) {
    const o = new THREE.Object3D();
    o.position.set(...p);
    parent.add(o);
    return o;
  }
  /** Hand directions were given in the table's frame: turn them to the world's once. */
  _toWorldDirs(sides) {
    this.group.updateWorldMatrix(true, false);
    this.group.getWorldQuaternion(_q);
    for (const s of sides) {
      const slot = this.player.humanoid.ik.hand[s];
      slot.along?.applyQuaternion(_q);
      slot.palm?.applyQuaternion(_q);
    }
  }

  stand(yaw, ground) {
    if (!this.seated) return;
    const p = this.player, h = p.humanoid;
    this.seated = false;
    for (const s of ['L', 'R']) h.setHandTarget(s, null);
    h.detach(g.engine.scene);
    h.setMode('stand');
    p.mode = 'foot';
    p.setPosition(ground, yaw);
  }

  // --------------------------------------------------------------- what is on the table
  serve(kind) {
    if (this.items[kind]) return this.items[kind];
    if (kind === 'congee') {
      const bowl = new Congee(Math.floor(this.clock * 7) + 3), spoon = createSpoon();
      this.group.add(bowl.object, spoon.object);
      this.items.congee = { bowl, spoon };
      this.heat = 1;
      this._restPose(spoon.object.position, spoon.object.quaternion);
      this.handSpoon = this._grip(spoon.object, [0, 0.004, 0.066]);
      this.steam = steam(this.group.getWorldPosition(V()).add(V(0, 0.055, 0)), { radius: 0.09, h: 0.24, puff: 0.075, intensity: 0.32 });
    } else {
      const spot = kind === 'coffee' ? this.shop.coffeeSpot : this.shop.cupSpot;
      const cup = createCup(kind), home = V();
      this.shop.bowlSpot.worldToLocal(spot.getWorldPosition(home));
      cup.object.position.copy(home);
      if (kind === 'coffee') cup.stirred = true;
      this.group.add(cup.object);
      this.items[kind] = { cup, home, side: home.x < 0 ? 'L' : 'R', k: 0, grip: this._grip(cup.object, [0, 0.05, 0]) };
      if (kind === 'coffee') {
        this.steamC = steam(spot.getWorldPosition(V()).add(V(0, 0.1, 0)), { radius: 0.035, h: 0.17, puff: 0.04, intensity: 0.16 });
      }
    }
    return this.items[kind];
  }
  get left() { return this.items.congee ? this.items.congee.bowl.level : 0; }

  _restPose(p, q) {
    // lying in the bowl, its neck on the rim to the right
    const y = this.items.congee ? this.items.congee.bowl.surfaceAt(0.012, 0.004) : 0.05;
    p.set(0.012, y - 0.004, 0.004);
    _a.set(0.066, Math.max(0.0725 - y, 0.012), 0.032).normalize();
    aim(q, _a, _b.set(0, 1, 0));
    p.addScaledVector(_a, 0.0535); // the spoon's origin is its middle
  }

  /** The player presses the button on something. */
  press(kind, point = null) {
    if (!this.seated) return false;
    if (kind === 'congee') {
      const c = this.items.congee;
      if (!c || c.bowl.level < 0.02 || !(this.phase === 'rest' || this.phase === 'back')) return false;
      if (Object.values(this.items).some((i) => i.cup && i.side === 'R' && i.k > 0.02)) return false;
      const local = point ? this.group.worldToLocal(_p.copy(point)) : _p.set(0, 0, 0);
      const r = Math.hypot(local.x, local.z), R = 0.047;
      this.aimAt.set(local.x, 0, local.z).multiplyScalar(r > R ? R / r : 1);
      this._go('over');
      this._holdSpoon();
      return true;
    }
    const it = this.items[kind];
    if (!it || it.cup.level < 0.03 || (it.side === 'R' && this.phase !== 'rest')) return false;
    this.drinking = kind;
    return true;
  }
  _holdSpoon() {
    this.spoonHeld = true;
    this._along = this._along || V();
    this._palm = this._palm || V();
    this.player.humanoid.setHandTarget('R', this.handSpoon, { fingers: 'spoon', blend: 0.16, along: this._along, palm: this._palm, poleHint: (this._pole ||= new THREE.Object3D()) });
  }
  _go(phase) {
    const s = this.items.congee?.spoon.object;
    this.phase = phase;
    this.t = 0;
    if (s) { this.t0.p.copy(s.position); this.t0.q.copy(s.quaternion); }
  }

  // --------------------------------------------------------------- every frame
  update(dt) {
    if (!(dt > 0)) return;
    this.clock += dt;
    this.heat = Math.max(0, this.heat - dt / 150);
    // breathing and a small lean over the bowl while he eats
    const busy = this.phase !== 'rest' || this.drinking;
    this.lean = damp(this.lean || 0, busy ? 1 : 0, 3, dt);
    this.eye.position.set(0, 0.71 + Math.sin(this.clock * 1.5) * 0.003 - this.lean * 0.02, -0.17 - this.lean * 0.05);
    if (this.items.congee) this._spoon(dt);
    for (const k of ['water', 'coffee']) if (this.items[k]) this._cup(k, this.items[k], dt);
    this.items.congee?.bowl.update(dt);
    this.steam?.setIntensity(0.32 * this.heat * (0.3 + 0.7 * this.left));
    this.steamC?.setIntensity(0.16 * this.heat);
  }

  /** A point / direction of the head's own frame, in table space. */
  _head(out, x, y, z) {
    const cam = g.engine.camera;
    out.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position);
    return this.group.worldToLocal(out);
  }
  _pose(tip, handle, up, k) {
    aim(this.goal.q, handle, up);
    this.goal.p.copy(tip).addScaledVector(_z, 0.0535).addScaledVector(_y, -0.004);
    const s = this.items.congee.spoon.object;
    s.position.lerpVectors(this.t0.p, this.goal.p, k);
    s.quaternion.slerpQuaternions(this.t0.q, this.goal.q, k);
    return s;
  }

  _spoon(dt) {
    const { bowl, spoon } = this.items.congee, A = this.aimAt, L = this.load;
    const e = (d) => { this.t += dt; const u = clamp(this.t / d); return u * u * (3 - 2 * u); };
    const up = _b.set(0, 1, 0);
    let k = 0;
    switch (this.phase) {
      case 'over': { // above the place, its edge turned down
        k = e(T.over);
        this._pose(_a.set(A.x, bowl.y0 + 0.03, A.z + 0.012), _p.set(0.55, 0.62, 0.55), up.set(0.25, 1, -0.75), k);
        if (this.t >= T.over) this._go('dig');
        break;
      }
      case 'dig': { // in, along, level again
        k = e(T.dig);
        const d = Math.sin(k * Math.PI * 0.86);
        this._pose(_a.set(A.x, Math.max(bowl.surfaceAt(A.x, A.z) - 0.007 * d + (1 - k) * 0.02 + k * 0.005, 0.0135), A.z + 0.012 - k * 0.018), _p.set(0.66, 0.42, 0.55), up.set(0.12 * (1 - k), 1, -0.6 * (1 - k)), smoothstep(0, 0.5, k));
        if (!this.dug && this.t > T.dig * 0.5) {
          this.dug = true;
          const got = bowl.dig(A.x, A.z);
          L.k = clamp(got.amount * 15, 0.2, 1);
          L.yolk = got.yolk;
          L.amount = got.amount;
          L.heat = this.heat;
          sfx('coins', { volume: 0.07, rate: 0.62, position: this.group.getWorldPosition(V()) });
          sfx('wet_squelch', { volume: 0.09, rate: 1.7 });
        }
        spoon.fill(this.dug ? L.k * smoothstep(0.4, 1, k) : 0, L.yolk);
        if (this.t >= T.dig) { this.dug = false; this._go('lift'); }
        break;
      }
      case 'lift': { // up in front of the face; the last of it hangs and lets go
        k = e(T.lift);
        this._head(_a, 0.0, -0.085, -0.27);
        this._pose(_a, this._handleDir(_p), up, k);
        const h = Math.max(0, spoon.object.localToWorld(_a.set(0, 0, -0.066)).y - this.group.getWorldPosition(_p).y - bowl.surfaceAt(clamp(A.x, -0.05, 0.05), A.z));
        spoon.drip(k < 0.62 ? clamp(h / 0.075, 0.001, 0.999) : 0, h);
        if (k >= 0.62 && !this.let) { this.let = true; bowl.dirty = Math.max(bowl.dirty, 0.4); }
        if (this.t >= T.lift) { this.let = false; this._go('hover'); if (!this.hold) this._go('eat'); }
        break;
      }
      case 'hover': { // he blows on it as long as the button is held
        this.t += dt;
        const cam = g.engine.camera, wob = Math.sin(this.clock * 5.3) * 0.0012;
        this._head(_a, wob, -0.08 + Math.sin(this.clock * 3.1) * 0.001, -0.255);
        this.t0.p.copy(spoon.object.position);
        this.t0.q.copy(spoon.object.quaternion);
        this._pose(_a, this._handleDir(_p), up, 1 - Math.exp(-dt * 14));
        L.heat = Math.max(0, L.heat - dt * 0.5);
        if (!this.blew || this.clock - this.blew > 1.9) {
          this.blew = this.clock;
          sfx('breath', { volume: 0.16, rate: 1.35 });
          this.puff?.dispose();
          this.puff = steam(V(0, -0.07, -0.265).applyQuaternion(cam.quaternion).add(cam.position), { radius: 0.02, h: 0.1, puff: 0.03, intensity: 0.3 * L.heat });
        }
        this.puff?.setIntensity(0.3 * L.heat);
        if (!this.hold || this.t > 6) this._go('eat');
        break;
      }
      case 'eat': { // in, and out empty
        k = e(T.eat);
        this._head(_a, 0, -0.15, -0.055);
        this._pose(_a, this._handleDir(_p, true), up, k);
        if (this.t >= T.eat) {
          spoon.fill(0);
          this.puff?.setIntensity(0);
          this.blew = 0;
          const hot = L.heat > 0.55;
          sfx('wet_squelch', { volume: 0.07, rate: 2.1 });
          if (hot) cameraRig.shake?.(0.12, 0.25);
          this.onBite?.({ amount: L.amount || 0, hot, left: bowl.level });
          this._go('out');
        }
        break;
      }
      case 'out': {
        k = e(T.out);
        this._head(_a, 0.02, -0.16, -0.22);
        this._pose(_a, this._handleDir(_p, true), up, k);
        if (this.t >= T.out) this._go('back');
        break;
      }
      default: { // back in the bowl
        k = this.phase === 'back' ? e(T.back) : 1;
        this._restPose(this.goal.p, this.goal.q);
        spoon.object.position.lerpVectors(this.t0.p, this.goal.p, k);
        spoon.object.position.y += Math.sin(k * Math.PI) * 0.02;
        spoon.object.quaternion.slerpQuaternions(this.t0.q, this.goal.q, k);
        if (this.phase === 'back' && this.t >= T.back) { this.phase = 'rest'; this.idle = 0; sfx('coins', { volume: 0.05, rate: 0.55 }); }
        if (this.phase === 'rest') {
          this.idle = (this.idle || 0) + dt;
          this.t0.p.copy(spoon.object.position); this.t0.q.copy(spoon.object.quaternion);
          if (this.idle > 1.2 && this.spoonHeld && !this.drinking) this._restHand('R');
        }
      }
    }
    // the hand: fingers come over the handle from the right, thumb side up
    if (this.spoonHeld) {
      spoon.object.getWorldQuaternion(_q);
      _z.set(0, 0, 1).applyQuaternion(_q);
      _x.set(1, 0, 0).applyQuaternion(_q);
      _y.set(0, 1, 0).applyQuaternion(_q);
      this._along.copy(_z).multiplyScalar(-0.62).addScaledVector(_x, -0.66).addScaledVector(_y, -0.34).normalize();
      this._palm.copy(_y).multiplyScalar(-0.72).addScaledVector(_x, -0.5).addScaledVector(_z, 0.42);
      // up at the face the wrist turns under the handle: the forearm comes from below, fingers up and across
      const f = (this._face = damp(this._face || 0, ['lift', 'hover', 'eat', 'out'].includes(this.phase) ? 1 : 0, 7, dt));
      if (f > 0.002) {
        const Q = g.engine.camera.quaternion;
        _x.set(-0.62, 0, 0.12).applyQuaternion(Q); _x.y = 0.72;
        this._along.lerp(_x, f).normalize();
        _x.set(-0.62, 0, 0.5).applyQuaternion(Q); _x.y = -0.5;
        this._palm.lerp(_x, f);
      }
      this._palm.addScaledVector(this._along, -this._palm.dot(this._along)).normalize();
      // the elbow hangs beside him, a little forward
      const h = this.player.humanoid;
      h.rig.worldPos(h.t.index.upperarm_r, this._pole.position);
      _x.set(0.22, -0.8, -0.18).applyQuaternion(h.root.getWorldQuaternion(_q));
      this._pole.position.add(_x);
      this._pole.updateMatrixWorld();
    }
  }
  /** Which way the handle points at the mouth: to his right, a little down and away. */
  _handleDir(out, atMouth) { // at the lips the hand stays low and in front, clear of the eye
    out.set(atMouth ? 0.62 : 0.86, 0, atMouth ? -0.62 : -0.34).applyQuaternion(g.engine.camera.quaternion);
    out.y = atMouth ? -0.6 : -0.16;
    return this._dir(out);
  }
  _dir(v) {
    this.group.getWorldQuaternion(_q);
    return v.applyQuaternion(_q.invert());
  }
  _restHand(side) {
    const h = this.player.humanoid, L = side === 'L';
    if (!L) this.spoonHeld = false;
    h.setHandTarget(side, L ? this.restL : this.restR, { grip: 0.22, blend: 0.3, along: V(L ? 0.55 : -0.45, -0.05, -0.8).normalize(), palm: V(0, -1, 0) });
    this._toWorldDirs([side]);
  }

  _cup(kind, it, dt) {
    const o = it.cup.object, on = this.drinking === kind, h = this.player.humanoid, s = it.side === 'L' ? -1 : 1;
    if (on && !it.held) {
      it.held = true;
      it.along = V();
      it.palm = V();
      if (it.side === 'R') this.spoonHeld = false;
      h.setHandTarget(it.side, it.grip, { grip: 0.62, blend: 0.2, along: it.along, palm: it.palm });
      it.wait = 0.3;
    }
    if (it.held && it.wait > 0) it.wait -= dt;
    else it.k = clamp(it.k + (on ? dt / 0.75 : -dt / 0.7));
    const k = it.k * it.k * (3 - 2 * it.k);
    const tilt = smoothstep(0.55, 1, k) * (0.5 + (1 - it.cup.level) * 0.75);
    // to the lower lip; the rim, not the middle, meets it
    this._head(_a, 0, -0.158 + 0.03 * tilt, -0.115 + 0.012 * tilt);
    o.position.lerpVectors(it.home, _a, k);
    o.position.y += Math.sin(k * Math.PI) * 0.035;
    _x.set(1, 0, 0).applyQuaternion(g.engine.camera.quaternion);
    this._dir(_x);
    o.quaternion.setFromAxisAngle(_x, tilt);
    if (on && it.k >= 1) {
      it.sip = (it.sip || 0) + dt;
      const d = Math.min(it.cup.level, dt / 7);
      it.cup.level -= d;
      it.cup.stirred = true;
      if (it.sip > 0.75) { it.sip = 0; sfx('wet_squelch', { volume: 0.06, rate: 1.25 }); }
      this.onSip?.(kind, d);
    }
    if (on && (!this.hold || it.cup.level < 0.02) && it.k > 0.95) this.drinking = null;
    if (on && !this.hold && it.k <= 0.95) this.drinking = null;
    if (it.held && !this.drinking && it.k <= 0) {
      it.held = false;
      sfx('knock', { volume: 0.1, rate: 1.7, position: o.getWorldPosition(V()) });
      this._restHand(it.side);
    }
    if (it.held) {
      const cam = g.engine.camera;
      it.along.set(-s * 0.55, 0.05, -0.8).applyQuaternion(cam.quaternion);
      it.along.y *= 0.3;
      it.along.normalize();
      it.palm.set(-s, 0, 0).applyQuaternion(cam.quaternion);
      it.palm.addScaledVector(it.along, -it.palm.dot(it.along)).normalize();
    }
    it.cup.update(dt);
  }

  dispose() {
    for (const e of [this.steam, this.steamC, this.puff]) e?.dispose();
    this.items.congee?.bowl.dispose();
    this.items.congee?.spoon.dispose();
    for (const k of ['water', 'coffee']) this.items[k]?.cup.dispose();
    this.group.removeFromParent();
    this.eye.removeFromParent();
  }
}
