// ผีกองกอย (kong koi): the one-legged thing from the forest. An ape-child, starved, long in the arm, with the eyes of
// something that only comes out at night and a sucker for a mouth. It hops: kong, koi, kong, koi.
// Model: tools/blender/creatures/kongKoi_*.py -> public/assets/creatures/kongKoi.glb
//
//   const k = createKongKoi(); scene.add(k.root);
//   placeAt(pos, face)            stand at a world point, facing a world direction (may be called every frame; lets go of the car)
//   setGait('idle'|'hop', mps)    one bound per 0.55 s covers 1.35 m; faster ground speed, faster bounds
//   hopPath(points, {per}) -> Promise   bounds from world point to world point (0.5 s each), facing the way it goes
//   hop() -> Promise (0.5 s)      one bound where it is (on the ground or on the roof)
//   landOnRoof(taxi) -> Promise   drops out of the dark on to the roof and stays there, riding with the car
//   clingWindow(taxi, 'fl'|'rl'|'rr'|'fr') -> Promise   scrambles over and hangs at that pane, face and palms on the glass
//   peek() -> Promise             on the roof: hangs its head down over the windscreen, upside-down. At a pane: presses its face to it
//   suck() -> Promise (1.5 s)     tug() -> Promise (1.5 s, heaves at the top of the pane)     (both wait until it has arrived)
//   sniff()  screech() -> Promise     crouch(on)     letGo()  back into the world, where it is
//   lookAt(target | null)         head and neck follow, eyes catch the light     setEyeShine(k 0..1)
//   grabPose(k) headPosition setOpacity(a) setLod(n|null) setGhostMotion(name) vanish(s) -> Promise  dispose()
//   clips (this.m.play): idle crouch hop leap land sniff peek press suck tug screech grab
import * as THREE from 'three';
import { engine } from '../core/Engine.js';
import { Beast } from './Beast.js';
import { bodyOf, paneFrame, toBody, dirToBody, quatFromBasis } from './taxiGeo.js';
import { clamp, damp } from './util.js';

const GAITS = { idle: [{ clip: 'idle' }], hop: [{ clip: 'hop', speed: 2.45, min: 0.7, max: 2.2 }], walk: [{ clip: 'hop', speed: 2.45, min: 0.7, max: 2.2 }], run: [{ clip: 'hop', speed: 2.45, min: 0.7, max: 2.4 }] };
const GLASS = 0.258, FACE_H = 0.8, EDGE = 0.34; // where the clinging clips expect the pane, the pane's middle, and the edge of the roof
const LEAP = 0.8; // seconds of the clip
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0);

export class KongKoi extends Beast {
  constructor(opts = {}) {
    super('kongKoi', {
      look: { chain: ['neck', 'head'], share: [1, 1.6], maxYaw: 1.3, maxPitch: 0.8, speed: 7 },
      swayBones: ['chest'], twitchBones: ['head', 'tube2'], lodDist: opts.lodDist ?? 13,
      materials: { skin: { sss: 0.35, wet: 0.45, atmoRim: 0.45 }, hair: { wet: 0.6, atmoRim: 0.3, envReflect: 0.4 }, eye: { envReflect: 2.2 } },
    }, GAITS);
    this.ride = null; // { taxi, at: 'roof' | pane id, peek }
    this._going = null;
    this._crouch = false;
    this.shine = 0;
    this.shineT = opts.eyeShine ?? 0.7;
    this._blink = 1.5;
    this._pump = 0;
    this.m.post = () => this._mouth();
  }

  // ---------------------------------------------------------------- on the road
  placeAt(pos, face = null) {
    if (this.ride) this._unride();
    super.placeAt(pos, face);
  }
  setGait(name, mps = 0) {
    if (this.ride && name !== 'idle') this.letGo();
    super.setGait(name, mps);
  }
  hop() {
    return this._after(() => this.act('leap', { fade: 0.14, speed: 1.15, out: 0.2 }));
  }
  hopPath(points, { per = 0.74 } = {}) {
    if (this.ride) this.letGo();
    const id = ++this._move, pts = [this.root.getWorldPosition(new THREE.Vector3()), ...points.map((p) => p.clone())];
    let i = 0, t = per;
    return new Promise((res) => this.task((dt) => {
      if (id !== this._move || this.ride) return res(false), true;
      t += dt;
      if (t >= per) {
        if (++i >= pts.length) return this.root.position.copy(this._local(pts[pts.length - 1])), res(true), true;
        t = Math.min(t - per, per * 0.5);
        this.act('leap', { fade: 0.06, speed: LEAP / per, out: 0.1 });
      }
      // still while the foot is down, then through the air
      const a = pts[i - 1], b = pts[i], u = clamp((t / per - 0.32) / 0.5, 0, 1), far = a.distanceTo(b);
      _a.lerpVectors(a, b, u).y += 4 * u * (1 - u) * Math.min(0.5, far * 0.1);
      super.placeAt(_a, _b.copy(b).sub(a).setY(0));
      return false;
    }));
  }
  sniff() {
    return this._after(() => this.act('sniff', { fade: 0.2 }));
  }
  screech() {
    return this.act('screech', { fade: 0.08 });
  }
  crouch(on = true) {
    this._crouch = on;
    if (!this._act) this._applyGait(0.25);
  }
  setEyeShine(k) {
    this.shineT = clamp(k, 0, 1);
  }

  // ---------------------------------------------------------------- on the car
  landOnRoof(taxi) {
    const first = !this.ride;
    if (this.ride?.taxi === taxi && this.ride.at === 'roof') {
      if (this.ride.peek) this.ride.peek = false, this._going = this._scramble(this._spot(), 0.3);
      return this._going || Promise.resolve(true);
    }
    this._attach(taxi, 'roof');
    const s = this._spot();
    if (first) {
      this.root.position.copy(s.p);
      this.root.quaternion.copy(s.q);
      this._act = 0;
      return (this._going = this.act('land', { fade: 0, out: 0.2 }).then((r) => ((this._going = null), r)));
    }
    return (this._going = this._scramble(s, 0.42));
  }
  clingWindow(taxi, pane = 'fl') {
    const first = !this.ride;
    if (this.ride?.taxi === taxi && this.ride.at === pane) return this._going || Promise.resolve(true);
    this._attach(taxi, pane);
    const s = this._spot();
    if (first) {
      this.root.position.copy(s.p);
      this.root.quaternion.copy(s.q);
      this._act = 0;
      this._hold = false;
      this._applyGait(0.1);
      return Promise.resolve(true);
    }
    return (this._going = this._scramble(s, 0.42));
  }
  peek() {
    if (!this.ride) return this.sniff();
    if (this.ride.at !== 'roof') return this._after(() => (this._release(0.2), true));
    const id = this.ride;
    return this._after(async () => {
      if (this.ride !== id || id.peek) return false;
      id.peek = true;
      this._going = this._scramble(this._spot(), 0.45, 0);
      return this._going;
    });
  }
  suck() {
    return this._after(() => this.act('suck', { fade: 0.2, speed: 0.95, out: 0.3 }));
  }
  tug() {
    return this._after(() => this.act('tug', { fade: 0.15, out: 0.3 }));
  }
  /** Off the car, keeping its place in the world. */
  letGo() {
    if (!this.ride) return;
    const parent = this.ride.home || engine.scene;
    this._unride();
    parent.attach(this.root);
  }

  // ---------------------------------------------------------------- inside
  _attach(taxi, at) {
    const body = bodyOf(taxi);
    this.halt();
    const home = this.ride ? this.ride.home : this.root.parent && this.root.parent !== body ? this.root.parent : engine.scene;
    if (this.root.parent !== body) body.attach(this.root);
    this.ride = { taxi, at, home, peek: false };
  }
  _unride() {
    this.ride = null;
    this._going = null;
    this._ride = (this._ride || 0) + 1;
    this._act = 0;
    this._applyGait(0.2);
  }
  /** where it belongs, in the car's own space */
  _spot() {
    const { taxi, at, peek } = this.ride, out = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
    if (at === 'roof') {
      const w = paneFrame(taxi, 'windshield'), edge = toBody(taxi, _c.copy(w.center).addScaledVector(w.up, w.h / 2), new THREE.Vector3());
      this._roofY ??= Math.max(1.44, edge.y + 0.06);
      if (peek) {
        // hangs over the edge and lies along the raked windscreen, face to the glass
        const up = dirToBody(taxi, w.up, new THREE.Vector3()), n = dirToBody(taxi, w.normal, new THREE.Vector3());
        out.q.setFromAxisAngle(_X, Math.atan2(up.z, up.y) * 0.55);
        out.p.set(0.1, this._roofY - 0.02, edge.z).sub(_e.set(0, 0, EDGE).applyQuaternion(out.q)).addScaledVector(n, 0.03).addScaledVector(up, -0.17);
      }
      else out.p.set(0.05, this._roofY, edge.z + 0.62);
      return out;
    }
    const f = paneFrame(taxi, at), up = dirToBody(taxi, f.up, new THREE.Vector3()), n = dirToBody(taxi, f.normal, new THREE.Vector3()), y = up.clone(), z = n.clone(); // model +Z = its back = away from the car
    out.q.copy(quatFromBasis(new THREE.Vector3().crossVectors(y, z).normalize(), y, z));
    out.p.copy(toBody(taxi, f.center, _c)).addScaledVector(n, GLASS).addScaledVector(up, -FACE_H);
    return out;
  }
  /** over the car on all threes: along a bulge that clears roof and door frames */
  _scramble(to, dur, lift = 0.26) {
    dur *= 1.6; // (quick, but a body with weight: a third of a second round the whole car was a flicker)
    const id = (this._ride = (this._ride || 0) + 1), p0 = this.root.position.clone(), q0 = this.root.quaternion.clone();
    let t = 0;
    this.act('leap', { fade: 0.14, speed: LEAP / (dur * 1.15), out: 0.24 });
    return new Promise((res) => this.task((dt) => {
      if (id !== this._ride) return res(false), true;
      t += dt;
      const u = clamp(t / dur, 0, 1), k = u * u * (3 - 2 * u), s = 4 * k * (1 - k);
      this.root.position.lerpVectors(p0, to.p, k);
      this.root.position.y += s * lift;
      if (Math.abs(to.p.x) > 0.5 && Math.abs(p0.x) > 0.5) this.root.position.y += s * (Math.sign(to.p.x) !== Math.sign(p0.x) ? 0.75 : 0.25);
      this.root.quaternion.slerpQuaternions(q0, to.q, k);
      if (u < 1) return false;
      this._going = null;
      this._act = 0;
      this._hold = false;
      this._applyGait(0.18);
      res(true);
      return true;
    }));
  }
  async _after(fn) {
    const r = this.ride;
    if (this._going) await this._going;
    if (this.disposed || this.ride !== r) return false;
    return fn();
  }
  _applyGait(fade = 0.3) {
    if (this._act || !this.m?.loaded) return;
    const r = this.ride, rest = r ? (r.at !== 'roof' ? 'press' : r.peek ? 'peek' : 'crouch') : this._crouch && this.gait === 'idle' ? 'crouch' : null;
    if (!rest) return super._applyGait(fade);
    if (this.m.clip !== rest) this.m.play(rest, { fade });
    this._wasMoving = false;
  }
  _local(p) {
    return this.root.parent ? this.root.parent.worldToLocal(_c.copy(p)) : p;
  }
  /** the throat working: rings of muscle running up the tube */
  _mouth() {
    const k = this._pump, a = this.m.bone('tube1'), b = this.m.bone('tube2');
    if (!a || !b) return;
    const t = this.time * 13, s1 = 1 + k * (0.16 * Math.sin(t) + 0.06), s2 = 1 + k * 0.15 * Math.sin(t - 1.5);
    a.scale.setScalar(s1);
    b.scale.setScalar(s2 / s1);
  }
  step(dt) {
    super.step(dt);
    this._pump = damp(this._pump, this.m.clip === 'suck' ? 1 : this._grab > 0 ? 0.8 : 0.06, 6, dt);
    const e = this.m.materials.eye;
    if (!e || !this.m.root.visible) return;
    this.shine = damp(this.shine, this.shineT, 4, dt);
    this._blink -= dt;
    if (this._blink < -0.1) this._blink = 1.5 + Math.random() * 5;
    const cam = engine.camera.getWorldPosition(_a), d = _b.copy(cam).sub(this.headPosition).length(), k = Math.max(0, this.facing('head').dot(_b.multiplyScalar(1 / Math.max(d, 0.01))));
    e.emissive.setRGB(1, 0.42, 0.2);
    // tapetum: two dull red coins when it faces the light, nothing from the side
    e.emissiveIntensity = this.shine * Math.pow(k, 3) * (this._blink < 0 ? 0 : 1) * clamp(0.12 + d * 0.13, 0.16, 4.5);
  }
}
