// The friend hands the driver something: iced coffee to drink, the open bag of crisps to dig into. Both games run the
// same steps, so both bodies do it on both screens; only the start, the driver's "taken" and "put it back" are told.
//   start(kind)  take()  back()  clear()   now: { kind, phase }   phases: pick, out, offer, use, home
//   onSip(kind, n)                         every sip or crisp, on both sides (host.js feeds the driver with it)
//   onHome()                               it goes back without the driver having taken it
import * as THREE from 'three';
import { g } from '../game/context.js';
import { crunch } from '../game/opening/chips.js';
import { tearBag } from '../characters/glb/fphands.js';
import { clamp } from '../core/math.js';
import { glide, rodHand } from './hands.js';
import { coffeeBag, STRAW } from './coffee.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const _a = V(), _b = V(), _p = V(), _u = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const BAG = [0.15, 0.21];
const BITES = 3, ONE = 1.75, SIPS = [0.35, 1.0, 1.65], DRINK = 2.2;
const OFFER = 9; // seconds he holds it out
const AGAIN = { coffee: 100, chips: 14 }; // seconds until there is a next one
const SPOT = { coffee: [V(0.045, 0.93, -0.2), Q(0, 0, 0)], chips: [V(0.05, 0.84, -0.17), Q(-0.12, -1.05, -0.28)] };
const HOME = { coffee: [V(-0.15, 0.735, -0.492), Q(0, 0.5, 0)] }; // hung over the radio's knob
const sfx = (id, o) => g.audio?.play?.(id, o);

export class Pass {
  constructor({ friend, driver, guest = false }) {
    this.friend = friend.work;
    this.driver = driver.work;
    this.now = this.next = this.onSip = this.onHome = null;
    this.offer = guest ? OFFER + 4 : OFFER; // (the driver's game says when it was too long)
    this.used = { coffee: -1e9, chips: -1e9 };
    const cab = (this.cab = g.taxi.bodyInner);
    const coffee = coffeeBag();
    // ---- the crisps that always stand between the seats
    const bag = g.snacks.chips.root;
    this.bagWas = { parent: bag.parent, p: bag.position.clone(), q: bag.quaternion.clone() };
    this.T = { coffee: this._thing('coffee', coffee, HOME.coffee), chips: this._thing('chips', bag) };
    tearBag(bag, 1, BAG);
    const like = findCrisp();
    this.crisp = like ? new THREE.Mesh(like.geometry, like.material) : new THREE.Object3D();
    this.crisp.visible = false;
    cab.add(this.crisp);
    this.off = g.engine.onUpdate((dt) => this.update(dt), 56.5);
  }
  _thing(kind, o, home) {
    this.cab.attach(o);
    if (home) { o.position.copy(home[0]); o.quaternion.copy(home[1]); }
    return { kind, o, home: [o.position.clone(), o.quaternion.clone()], from: [V(), new THREE.Quaternion()], sw: [0, 0, 0, 0], last: null };
  }
  dispose() {
    this.off();
    this.clear();
    const { chips, coffee } = this.T, o = chips.o, mesh = o.children.find((x) => x.isMesh), G = mesh?.geometry;
    this.bagWas.parent?.add(o);
    o.position.copy(this.bagWas.p);
    o.quaternion.copy(this.bagWas.q);
    if (G?.userData.shut && !o.userData.open) {
      G.attributes.position.array.set(G.userData.shut);
      G.attributes.position.needsUpdate = true;
      G.computeVertexNormals();
    }
    coffee.o.dispose();
    this.crisp.removeFromParent();
  }

  // ------------------------------------------------------------------ told by the players
  ready(kind) { return !this.now && g.engine.time - this.used[kind] > AGAIN[kind]; }
  start(kind) {
    if (this.now) {
      if (this.now.phase === 'home') this.next = kind; // (his game was a moment ahead of this one)
      return false;
    }
    const N = (this.now = { kind, phase: 'pick', t: 0, thing: this.T[kind] });
    N.job = this.friend.follow('R', this._friendHolds(N), { dur: 0.5 });
    return true;
  }
  get offered() { return this.now && (this.now.phase === 'offer' || this.now.phase === 'out') ? this.now.kind : null; }
  take(told = false) {
    const N = this.now;
    if (!this.offered && !(told && N?.phase === 'pick')) return false; // (told: the driver's game is a moment ahead of this one)
    N.taken = true;
    this.used[N.kind] = g.engine.time;
    return true;
  }
  back(told = false) {
    const N = this.now;
    if (!N || (N.taken && !told) || N.phase === 'home') return; // (told: the driver has dropped off over it)
    if (N.taken) this.driver.drop('L');
    this.crisp.visible = false;
    if (N.has) this.friend.follow('R', this._friendHolds(N), { dur: 0.3 });
    this._go(N, 'home');
    this.onHome?.();
  }
  /** Nothing in anybody's hands (a player is gone, the car is given back). */
  clear() {
    this.next = null;
    this._end();
  }
  _end() {
    const N = this.now;
    if (!N) return;
    this.now = null;
    if (this.next) queueMicrotask(() => { const k = this.next; this.next = null; if (k) this.start(k); });
    this.friend.drop('R');
    this.driver.drop('L');
    this.crisp.visible = false;
    [N.thing.o.position, N.thing.o.quaternion].forEach((x, i) => x.copy(N.thing.home[i]));
  }
  _go(N, phase) {
    N.phase = phase;
    N.t = 0;
    N.thing.from[0].copy(N.thing.o.position);
    N.thing.from[1].copy(N.thing.o.quaternion);
  }

  // ------------------------------------------------------------------ the thing leads, the hands are on it
  update(dt) {
    const N = this.now;
    if (!(dt > 0) || !N) return;
    N.t += dt;
    const T = N.thing, spot = SPOT[N.kind], F = this.friend.H.R, D = this.driver.H.L, coffee = N.kind === 'coffee';
    switch (N.phase) {
      case 'pick':
        if (F.job === N.job && F.k >= 1) { this._go(N, 'out'); sfx('paper_rustle', { object: T.o, volume: 0.45, rate: coffee ? 0.8 : 1.3 }); } else if (N.t > 4) this._end();
        break;
      case 'out':
      case 'offer': {
        this._to(T, spot, glide(N.t / 0.65), dt);
        if (N.phase === 'out' && N.t >= 0.65) N.phase = 'offer';
        if (N.taken && N.t > 0.4) {
          this._go(N, 'use');
          N.dj = this.driver.follow('L', coffee ? this._driverHolds(N) : this._driverDigs(N), { dur: coffee ? 0.55 : 0.5, lift: 0.02 });
        } else if (N.t > this.offer) this.back();
        break;
      }
      case 'use':
        if (coffee) this._drink(N, T, D, F, dt);
        else {
          const rum = N.rum || 0;
          this._to(T, spot, 1, dt);
          T.o.position.y += rum * 0.0025;
          T.o.rotateZ(rum * 0.025);
          if (N.done) this._go(N, 'home');
        }
        break;
      case 'home':
        this._to(T, T.home, glide(N.t / 0.7), dt);
        if (N.t >= 0.75) this._end();
        break;
      default:
    }
  }
  _to(T, [p, q], k, dt) {
    const o = T.o;
    o.position.lerpVectors(T.from[0], p, k);
    o.position.y += Math.sin(k * Math.PI) * 0.04;
    o.quaternion.slerpQuaternions(T.from[1], q, k);
    if (T.kind === 'coffee') this._swing(T, dt);
  }
  /** a bag of liquid under two fingers hangs, and swings */
  _swing(T, dt) {
    const o = T.o, w = T.sw, sim = g.taxi.physicsSim;
    if (!T.last) T.last = { p: o.position.clone(), v: V() };
    _a.copy(o.position).sub(T.last.p).divideScalar(dt);
    _b.copy(_a).sub(T.last.v).divideScalar(dt);
    T.last.p.copy(o.position);
    T.last.v.copy(_a);
    const ax = clamp(_b.x + (sim?.accLat || 0), -9, 9), az = clamp(_b.z - (sim?.accLong || 0), -9, 9);
    for (const [i, acc] of [[0, az], [1, -ax]]) {
      w[i + 2] += (-w[i] * 85 - w[i + 2] * 6 + acc * 5) * dt;
      w[i] = clamp(w[i] + w[i + 2] * dt, -0.5, 0.5);
    }
    o.quaternion.premultiply(_q.setFromEuler(_e.set(w[0], 0, w[1])));
  }

  _drink(N, T, D, F, dt) {
    const o = T.o, spot = SPOT.coffee;
    if (!N.has) { // his fingers close on it
      this._to(T, spot, 1, dt);
      if (D.job === N.dj && D.k >= 1) {
        N.has = true;
        N.t = 0;
        T.from[0].copy(o.position);
        T.from[1].copy(o.quaternion);
        this.friend.follow('R', this._friendWaits(), { dur: 0.6 });
      } else if (N.t > 3) this._go(N, 'home');
      return;
    }
    const t = N.t, k = glide(t / 0.75) * (1 - glide((t - 0.75 - DRINK) / 0.7));
    this.driver.view(_p, _q);
    _e.setFromQuaternion(_q);
    const own = !this.driver.eye;
    _q2.setFromEuler(_e.set((own ? 1 : 0.62) + clamp(_e.x, -0.5, 0.2) * 0.5, _e.y, 0)); // leaning toward his face
    // the end of the straw at his lips (seen from behind his own eyes a little before them, or it would be out of the picture)
    _u.set(-0.004, own ? -0.074 : -0.083, own ? -0.102 : -0.058).applyQuaternion(_q).add(_p).sub(_a.copy(STRAW).applyQuaternion(_q2));
    o.position.lerpVectors(T.from[0], _u, k);
    o.quaternion.slerpQuaternions(T.from[1], _q2, k);
    N.sip ??= 0;
    if (N.sip < SIPS.length && t > 0.75 + SIPS[N.sip]) {
      sfx('wet_squelch', { object: o, volume: 0.09, rate: 1.4 });
      this.onSip?.('coffee', N.sip++);
    }
    if (t > 0.75 + DRINK + 0.6 && !N.rj) N.rj = this.friend.follow('R', this._friendHolds(N), { dur: 0.45 });
    if (t > 0.75 + DRINK + 0.7) this._to(T, spot, 1, dt);
    if (N.rj && F.job === N.rj && F.k >= 1) {
      this.driver.drop('L');
      this._go(N, 'home');
    } else if (t > 9) this._go(N, 'home');
  }

  // ------------------------------------------------------------------ the hands
  _friendHolds(N) {
    const w = this.friend, fp = w.fp, o = N.thing.o;
    if (N.kind === 'coffee') return (G, H) => {
      // the tied neck between thumb and two fingers
      o.updateWorldMatrix(true, false);
      G.P.set(0.002, 0.006, 0).applyMatrix4(o.matrixWorld);
      _u.set(0, 1, 0).transformDirection(this.cab.matrixWorld);
      forearm(w, G, H, NECK, _a);
      _a.addScaledVector(_u, -_a.dot(_u)).normalize();
      const P = fp.pinch(H.s);
      fp._pinched(G.Q, P, _a, _b.crossVectors(_u, _a).multiplyScalar(H.m));
      G.c.copy(P.c);
      G.set = P.set;
      G.elbow = NECK;
    };
    return (G, H) => {
      // the side of the bag: fingers behind it, the thumb in front
      o.updateWorldMatrix(true, false);
      G.P.set((BAG[0] / 2) * 0.86, -(BAG[1] / 2) * 0.3, -0.002).applyMatrix4(o.matrixWorld);
      fp._hand(G.Q, H.m, _a.set(-0.62, 0.42, -0.66).transformDirection(o.matrixWorld), _b.set(-0.62, 0, 0.78).transformDirection(o.matrixWorld));
      G.c.set(0.074 * H.m, -0.034, 0.01);
      G.set = fp.pose('bag', H.s);
      G.elbow = SIDE;
    };
  }
  /** empty, half open, ready to take it back */
  _friendWaits() {
    const w = this.friend, fp = w.fp;
    return (G, H, t) => {
      _p.copy(SPOT.coffee[0]).add(_u.set(-0.1, -0.06 + Math.sin(t * 1.6) * 0.002, 0.04));
      this.cab.localToWorld(G.P.copy(_p));
      fp._hand(G.Q, H.m, _a.set(0.55, 0.12, -0.8).transformDirection(this.cab.matrixWorld), _b.set(-0.55, 0.55, -0.5).transformDirection(this.cab.matrixWorld));
      G.c.set(0.08 * H.m, -0.025, 0);
      G.set = fp.pose('loose', H.s);
      G.elbow = SIDE;
    };
  }
  _driverHolds(N) {
    const w = this.driver, o = N.thing.o;
    return (G, H) => {
      o.updateWorldMatrix(true, false);
      G.P.set(0, -0.052, 0).applyMatrix4(o.matrixWorld);
      rodHand(w, G, H, _u.set(0, 1, 0).transformDirection(o.matrixWorld), 0.08, 0.037, TAKE);
    };
  }
  /** In, a rummage, one crisp, up to the mouth, chew; three times. */
  _driverDigs(N) {
    const w = this.driver, fp = w.fp, o = N.thing.o, C = this.crisp;
    let took = -1, bit = -1;
    N.done = false;
    return (G, H, t, dt) => {
      const u0 = t - 0.3, n = Math.floor(u0 / ONE);
      if (n >= BITES) { N.done = true; C.visible = false; N.rum = 0; return false; }
      const v = Math.max(0, u0 - Math.max(0, n) * ONE);
      const in_ = glide(v / 0.36) * (1 - glide((v - 0.62) / 0.24)), up = glide((v - 0.72) / 0.5), back = glide((v - 1.3) / 0.45), m = up * (1 - back);
      N.rum = v > 0.3 && v < 0.72 ? Math.sin(v * 21) * Math.sin(((v - 0.3) / 0.42) * Math.PI) : 0;
      o.updateWorldMatrix(true, false);
      const P = fp.pinch(H.s);
      G.P.set(0.006 + N.rum * 0.007, BAG[1] / 2 + 0.05 - 0.115 * in_, 0.004 + N.rum * 0.004).applyMatrix4(o.matrixWorld);
      fp._pinched(G.Q, P, _a.set(-0.42, -0.83, -0.36).transformDirection(this.cab.matrixWorld), _b.set(0.45, 0.12, -0.88).transformDirection(this.cab.matrixWorld));
      if (m > 0) { // to his lips, from below
        fp._view(_p, -0.004, -0.08 + 0.012 * Math.sin(m * Math.PI), -0.107);
        G.P.lerp(_p, m);
        G.P.y += Math.sin(m * Math.PI) * 0.02;
        fp._pinched(_q, P, _a.set(0.62, 0.42, 0.66).applyQuaternion(fp.view.q), _b.set(0.25, 0.75, -0.6).applyQuaternion(fp.view.q));
        G.Q.slerp(_q, m);
      }
      G.c.copy(P.c);
      G.set = P.set;
      G.elbow = TAKE;
      if (took < n && v > 0.6) { took = n; C.visible = true; sfx('paper_rustle', { object: o, volume: 0.45, rate: 1.5 }); }
      if (bit < n && v > 1.2) { bit = n; C.visible = false; crunch(this.friend.eye ? 0.75 : 0.35); this.onSip?.('chips', n); }
      if (C.visible) {
        this.cab.worldToLocal(C.position.copy(G.P).add(_a.copy(P.d).applyQuaternion(G.Q).multiplyScalar(0.012)));
        C.quaternion.copy(this.cab.getWorldQuaternion(_q).invert()).multiply(G.Q).multiply(_q2.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2));
      }
      return undefined;
    };
  }
}
const NECK = [0.34, -0.78, 0.1], SIDE = [0.32, -0.84, 0.12], TAKE = [0.42, -0.72, 0];

/** which way the forearm comes (world), with the elbow hanging where `elbow` says */
function forearm(w, G, H, elbow, out) {
  const h = w.fp.h, ch = h.chains[H.s];
  h.boneFrame(h.t.index.spine_03, _q2);
  h.rig.worldPos(ch.ia, _p);
  return out.copy(G.P).sub(_p).addScaledVector(_b.set(-elbow[0] * H.x, elbow[1], elbow[2]).applyQuaternion(_q2).normalize(), -ch.lenA * h.scale).normalize();
}

/** the crisp that belongs to the bag (opening/chips.js keeps it in the scene, hidden) */
function findCrisp() {
  let m = null;
  g.engine.scene.traverse((o) => { if (!m && o.isMesh && !o.isInstancedMesh && o.material?.name === 'crisp') m = o; });
  return m;
}
