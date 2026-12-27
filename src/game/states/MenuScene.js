// The living picture behind the main menu, one shot without cuts while the buttons are up. The taxi drives through the
// night forest, nobody at the wheel and a passenger in the back, reaches the fork and waits there, the shrine glowing in
// the mist ahead. Every menu entry has its own spot in and around the car and the camera glides there, driving or not.
// At the fork small things happen by themselves; when nobody touches anything for a while the buttons go and the
// passenger takes the left road (show(), a short film with cuts), and then the drive begins again.
// Debug: ?start=menu&menuShot=open|drive|hero|dash|seats|above|show
import * as THREE from 'three';
import { g } from '../context.js';
import { wait } from '../util.js';
import { lodStill } from '../../world/ForestBatch.js';
import { damp, easeInOut, clamp, wrapAngle } from '../../core/math.js';
import { CineCam, Stage, roadPoint, roadYaw, roadLen, wpos, yawTo, fogColor, sfx, warmTaxi, isAbort, ABORT } from '../opening/common.js';
import { makeGiantHand } from '../opening/GiantHand.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const V = (a) => new THREE.Vector3(...a);

// camera spots in the parked taxi's own frame (−Z is ahead, +X the driver's side): place, look, field of view, how far it breathes
const VIEWS = {
  open: { p: [-1.05, 0.86, 4.3], l: [-0.32, 0.98, 1.6], f: 27, sway: 0.1 },
  drive: { p: [-0.75, 1.02, 7.6], l: [-2.3, 1.12, -8], f: 40, sway: 0.55 },
  hero: { p: [-2.9, 0.52, 7.4], l: [-0.95, 1.3, -6], f: 34, sway: 1 },
  dash: { p: [0.02, 1.17, 0.62], l: [0.03, 0.86, -1.2], f: 50, sway: 0.1 },
  seats: { p: [0.0, 1.3, -2.35], l: [0.0, 0.93, 0.6], f: 40, sway: 0.22 },
  above: { p: [-1.3, 3.3, 10.8], l: [-1.3, 1.0, -9], f: 42, sway: 0.5 },
  wheel: { p: [0.37, 1.16, 0.3], l: [0.37, 1.02, -3], f: 62, sway: 0 },
};
// the way in and out of the car leads through the rear window; round the car to its nose
const VIA = {
  'out>in': [[-0.2, 1.36, 3.7], [0, 1.24, 1.9]],
  'out>front': [[-3.6, 1.7, 1.2], [-2.3, 1.62, -3.4]],
  'in>front': [[0, 1.24, 1.9], [-1.6, 1.9, 3.4], [-3.4, 1.8, 0], [-2.1, 1.6, -3.4]],
};
const ZONE = { open: 'out', drive: 'out', hero: 'out', above: 'out', dash: 'in', wheel: 'in', seats: 'front' };
const way = (a, b) => (VIA[`${a}>${b}`] || (VIA[`${b}>${a}`] && [...VIA[`${b}>${a}`]].reverse()) || []);

export class MenuScene {
  constructor(pax) {
    this.pax = pax;
    this.cam = new CineCam();
    this.stage = new Stage();
    this.view = 'open';
    this.token = 0; // one more = whatever is playing ends
    this.active = true;
  }

  // ------------------------------------------------------------------ set up
  start() {
    const L = roadLen('main');
    const s = (this.s = Math.min(g.world.fork?.decisionS ?? L - 2, L) - 7.5);
    this.home = { pos: roadPoint('main', s, -1.55), yaw: roadYaw('main', s) };
    this.frame = new THREE.Matrix4();
    this.pos = V(VIEWS.open.p);
    this.look = V(VIEWS.open.l);
    this.goal = this.pos.clone();
    this.glook = this.look.clone();
    this.fov = VIEWS.open.f;
    this.sway = VIEWS.open.sway;
    this._lights();
    const only = g.params?.get?.('menuShot');
    if (only && only !== 'drive') {
      this.park();
      this.seat();
      this._hold();
      if (VIEWS[only]) this.go(only, 0);
      else this.show().catch((e) => isAbort(e) || console.error('[menu] show', e));
      return;
    }
    this._drive(9);
  }

  /** The last stretch before the fork, by itself; at the fork it stops and waits. secs: how long the camera takes to fall back. */
  _drive(secs) {
    const t = g.taxi, s0 = this.s - 345, tok = this.token;
    this.driving = true;
    lodStill.value = 0;
    this._car(roadPoint('main', s0, -1.55), roadYaw('main', s0));
    this.want.key = 3.5;
    this.seat();
    this._hold();
    this.go('drive', secs);
    t.autopilot({ splineId: 'main', s: s0, speedKmh: 35, stopAt: this.s }).then((ok) => {
      if (ok === false || !this.active || this.gone || this.token !== tok) return;
      this.driving = false;
      t.autopilot(null);
      t.state.handbrake = true;
      lodStill.value = 1;
      this.want.key = 7.5;
      if (this.view === 'drive') this.go('hero', 7);
      this._run();
    });
  }

  _run() {
    this._beats().catch((e) => isAbort(e) || console.error('[menu] scene', e));
  }

  /** The spot for the buttons: behind the moving car, or beside the waiting one. */
  get rest() {
    return this.driving ? 'drive' : 'hero';
  }

  park() {
    this.driving = false;
    lodStill.value = 1;
    this._car(this.home.pos, this.home.yaw);
    this.want.key = 7.5;
    g.taxi.state.handbrake = true;
  }

  _car(pos, yaw) {
    const t = g.taxi;
    t.autopilot(null);
    t.setPose(pos, yaw);
    this.at = pos.clone();
    this.yaw = yaw;
    this.frame.makeRotationY(yaw).setPosition(pos);
    warmTaxi({ headlights: 'low' });
    Object.assign(t.state, { handbrake: false, meterOn: true, vacantLamp: false, radioOn: false, indicator: 'off', cabinLight: false, wipers: 0 });
  }

  seat() {
    const p = this.pax;
    if (!p) return;
    try {
      g.engine.scene.attach(p.root);
      p.root.visible = true;
      p.setOpacity?.(1);
      p.stopWalking?.();
      p.lookAt(null);
      p.setExpression?.({ fear: 0 });
      p.setGhost?.({ limbBreak: 0, headRoll: 0, jitter: 0 }, 50);
      p.sitAt(g.taxi.seats.rearLeft, { pose: 'sitCar', blend: 0.01 });
      g.taxi.setSeatWeight?.('rearLeft', 70);
    } catch (e) {
      console.warn('[menu] seat', e);
    }
  }

  _lights() {
    const S = this.stage, taxi = g.taxi.root;
    const shrine = wpos(g.world.landmarks.shrineMaRuay?.anchors?.forecourtAnchor || g.world.fork?.pos, new THREE.Vector3());
    const back = roadPoint('ghost', 34, 0);
    this.lamps = {
      tail: S.light({ object: taxi, offset: V([0, 0.62, 3.1]), color: 0xff3a1c, intensity: 0.22, distance: 6, glow: false, scatter: 0.1, priority: 3, name: 'menuTail' }),
      key: S.light({ object: taxi, offset: V([-4.2, 3.4, 3.0]), color: 0x8fa3c4, intensity: 5, distance: 13, glow: false, scatter: 0, priority: 2, name: 'menuKey' }),
      shrine: S.light({ position: shrine.clone().add(V([0, 2.6, 0])), color: 0xffa050, intensity: 14, distance: 40, glow: false, scatter: 2.4, flicker: 'candle', priority: 2, name: 'menuShrine' }),
      left: S.light({ position: back.clone().add(V([0, 5, 0])), color: 0x7f93b4, intensity: 12, distance: 46, glow: false, scatter: 1.5, priority: 1, name: 'menuLeft' }),
    };
    this.want = { shrine: 14, key: 7.5 };
    this.lit = { shrine: 14, key: 7.5, tail: 0.22 };
    S.update(() => {
      if (!this.gone && !this.driving) g.taxi.physicsSim.input.brake = 0; // parked on the handbrake: no brake lamps
    }, 12);
    S.update((dt) => {
      const on = g.taxi.state.headlights !== 'off', l = this.lit;
      l.tail = damp(l.tail, on ? 0.22 : 0, 14, dt);
      for (const k of ['shrine', 'key']) l[k] = damp(l[k], this.want[k] * (this.dark ? 0.12 : 1), this.dark ? 20 : 3, dt);
      this.lamps.tail.setIntensity(l.tail);
      this.lamps.key.setIntensity(l.key);
      this.lamps.shrine.setIntensity(l.shrine);
    });
  }

  // ------------------------------------------------------------------ the camera
  /** One endless shot: the way to the next spot, then breathing there. */
  _hold() {
    const cam = this.cam, goal = new THREE.Vector3(), glook = new THREE.Vector3();
    cam.play((tt, k, dt) => {
      const m = this.move;
      if (m) {
        m.t = m.dur > 0 ? Math.min(1, m.t + dt / m.dur) : 1;
        const e = easeInOut(m.t);
        m.path.getPoint(e, goal);
        glook.lerpVectors(m.l0, m.l1, m.turn(e));
        this.fov = THREE.MathUtils.lerp(m.f0, m.f1, e);
        this.sway = THREE.MathUtils.lerp(m.s0, m.s1, e);
        if (m.t >= 1) {
          this.move = null;
          m.done(true);
        }
        this.goal.copy(goal);
        this.glook.copy(glook);
      }
      const fast = m && m.dur === 0;
      for (const [cur, to] of [[this.pos, this.goal], [this.look, this.glook]]) {
        if (fast || !dt) cur.copy(to);
        else for (const c of ['x', 'y', 'z']) cur[c] = damp(cur[c], to[c], 9, dt);
      }
      if (this.driving) {
        // the car's place without its bouncing; round a bend the camera comes after it
        const q = g.taxi.root;
        this.at.x = q.position.x;
        this.at.z = q.position.z;
        this.at.y = damp(this.at.y, q.position.y, 6, dt);
        this.yaw += wrapAngle(_e.setFromQuaternion(q.quaternion).y - this.yaw) * (1 - Math.exp(-(ZONE[this.view] === 'out' ? 2.6 : 14) * dt));
        this.frame.makeRotationY(this.yaw).setPosition(this.at);
      }
      const T = g.engine.time, w = this.sway;
      _a.copy(this.pos);
      _a.x += (Math.sin(T * 0.21) * 0.34 + Math.sin(T * 0.083 + 1) * 0.22) * w;
      _a.y += (Math.sin(T * 0.17 + 2) * 0.05 + 0.05) * w;
      _a.z += (Math.cos(T * 0.121) - 1) * 0.42 * w;
      cam.pos.copy(_a).applyMatrix4(this.frame);
      const y = g.world.getHeight(cam.pos.x, cam.pos.z) + 0.3;
      if (cam.pos.y < y) cam.pos.y = y;
      cam.look.copy(this.look).applyMatrix4(this.frame);
      cam.shot.fov = this.fov;
    }, 1e6, { shake: 0.0014 });
  }

  /** Glide to a spot. -> Promise (false when another glide took over). */
  go(view, secs = 3.2) {
    const to = VIEWS[view], via = secs > 0 ? way(ZONE[this.view], ZONE[view]) : [];
    this.move?.done(false);
    this.view = view;
    const pts = [this.pos.clone(), ...via.map(V), V(to.p)];
    if (pts.length === 2 && pts[0].distanceTo(pts[1]) < 1e-3) pts[0].x += 1e-3;
    // going in, the eye turns to the new thing late; coming out, early
    const late = ZONE[view] === 'in' ? 1.5 : 1;
    return new Promise((done) => {
      this.move = {
        t: 0, dur: secs, path: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), turn: (e) => e ** late,
        l0: this.look.clone(), l1: V(to.l), f0: this.fov, f1: to.f, s0: this.sway, s1: to.sway, done,
      };
      if (!secs) this.cam._tick(0);
    });
  }

  // ------------------------------------------------------------------ what the buttons do to the place
  /** The entry under the cursor: the car answers. */
  focus(key) {
    if (this.busy || this.dark) return;
    const s = g.taxi.state;
    this.want.shrine = key === 'new' ? 22 : key === 'quit' ? 4 : 14;
    this.want.key = key === 'quit' ? 1.2 : this.driving ? 3.5 : 7.5;
    s.cabinLight = key === 'coop';
    s.headlights = key === 'quit' ? 'off' : key === 'resume' ? 'high' : 'low';
  }

  // ------------------------------------------------------------------ small things by themselves
  async _beats() {
    const all = [this._signal, this._gone, this._gust, this._door], tok = this.token;
    const pause = async (s) => {
      await wait(s);
      if (!this.active || this.token !== tok) throw ABORT;
    };
    await pause(13);
    for (let i = 0; ; i++) {
      if (this.view === 'hero' && !this.busy && !g.ui.menu?.el?.classList.contains('is-dimmed')) await all[i % all.length].call(this, pause);
      await pause(9 + Math.random() * 7);
    }
  }

  /** The left indicator, by itself; she looks back at us while it ticks. */
  async _signal(pause) {
    const s = g.taxi.state;
    s.indicator = 'left';
    await pause(1.2);
    this.pax?.lookAt(() => g.engine.camera.position, { weight: 1, speed: 1.2 });
    await pause(4.2);
    s.indicator = 'off';
    await pause(1);
    this.pax?.lookAt(null);
  }

  /** The lights fail for a moment: the seat is empty and she stands on the left road. They fail again and she sits there. */
  async _gone(pause) {
    const p = this.pax;
    if (!p) return;
    try {
      await this.blackout(() => this._stand(p, roadPoint('ghost', 9, 0.4)), pause);
      await pause(6);
    } finally {
      await this.blackout(() => this.seat(), (s) => wait(s));
    }
  }

  _stand(p, at) {
    p.detach(g.engine.scene);
    at.y = g.world.getHeight(at.x, at.z);
    p.root.position.copy(at);
    p.root.rotation.set(0, yawTo(at, roadPoint('ghost', 40, 0)), 0);
    p.setMode('stand');
    g.taxi.setSeatWeight?.('rearLeft', 0);
  }

  async _gust(pause) {
    g.sky?.setWeather({ rain: 0.45, fog: 0.85, wind: 1 }, 1.6);
    await pause(1.6);
    g.taxi.state.wipers = 1;
    await pause(4.5);
    g.taxi.state.wipers = 0;
    g.sky?.setWeather({ rain: 0.32, fog: 0.85, wind: 0.45 }, 4);
  }

  async _door(pause) {
    const t = g.taxi;
    t.openDoor('rl', 0.35, 1.6);
    await pause(3.4);
    t.openDoor('rl', 0, 0.45);
  }

  /** Every light out, `fn` in the dark, and the lights stutter back. */
  async blackout(fn, pause) {
    const s = g.taxi.state, was = 'low';
    const set = (on) => {
      this.dark = !on;
      s.headlights = on ? was : 'off';
      s.meterOn = on;
    };
    sfx('spark', { volume: 0.25 });
    for (const [on, secs] of [[false, 0.07], [true, 0.1], [false, 0.62]]) {
      set(on);
      if (secs > 0.5) fn();
      await pause(secs);
    }
    for (const [on, secs] of [[true, 0.06], [false, 0.12], [true, 0]]) {
      set(on);
      await pause(secs);
    }
  }

  // ------------------------------------------------------------------ the film: nobody touched anything for a while
  /** She gets out, walks down the left road, and the hand takes her. Ends by itself or when cut() is called. */
  async show() {
    const tok = ++this.token, t = g.taxi, pax = this.pax, cam = this.cam, S = new Stage();
    const chk = () => {
      if (!this.active || this.token !== tok) throw ABORT;
    };
    const T = (x, y, z, out) => out.set(x, y, z).applyMatrix4(this.frame);
    const shot = async (fn, secs, o) => {
      chk();
      await cam.play(fn, secs, { shake: 0.002, ...o });
      chk();
    };
    this.busy = true;
    if (this.driving) this.park();
    this.move?.done(false);
    this.move = null;
    let hand = null, rumble = null;
    const walkS = Math.max(8, Math.min(roadLen('ghost') * 0.4, (g.world.fork?.setback ?? 20) + 14) - 7);
    const handS = walkS + 3.2, handPos = roadPoint('ghost', handS, 0.6);
    const midWalk = roadPoint('ghost', Math.max(3, walkS * 0.35), -0.6), walkTo = roadPoint('ghost', walkS, 0.2);
    try {
      this.want = { shrine: 14, key: 7.5 };
      Object.assign(t.state, { headlights: 'low', cabinLight: false });
      this.seat();
      g.cine.letterbox(true, 2.4);
      S.light({ position: roadPoint('ghost', handS + 16, 0).add(V([0, 9.5, 0])), color: 0x7f93b4, intensity: 24, distance: 52, glow: false, scatter: 1.7, priority: 4, name: 'menuBehindHand' });
      // 1. from where we are, slowly closer to the rear window
      const p0 = cam.pos.clone(), l0 = cam.look.clone(), f0 = this.fov;
      t.state.indicator = 'left';
      await shot((tt, k) => {
        const e = easeInOut(k);
        cam.pos.lerpVectors(p0, T(-1.5, 1.05, 4.6, _a), e);
        cam.look.lerpVectors(l0, T(-0.35, 1.0, 0.8, _b), e);
        cam.shot.fov = f0 + (28 - f0) * e;
      }, 6, { cut: false, blend: 0.01 });
      // 2. between the front seats: her face, and then she sees us
      const glow = S.light({ position: T(-0.12, 0.92, 0.28, new THREE.Vector3()), color: 0xb9c6d8, intensity: 0.32, distance: 2.4, glow: false, scatter: 0, priority: 5, name: 'menuFace' });
      wait(2.2).then(() => this.token === tok && pax?.lookAt(() => g.engine.camera.position, { weight: 1, speed: 1.1 }));
      await shot((tt, k) => {
        T(0.09, 1.13, -0.12 + k * 0.1, cam.pos);
        T(-0.41, 1.08, 1.1, cam.look);
        cam.shot.fov = 34 - k * 5;
      }, 4.8, { shake: 0.0012 });
      glow.setIntensity(0);
      // 3. the door
      t.openDoor('rl', 1, 1.3);
      await shot((tt, k) => {
        T(-4.4 + k * 0.25, 0.62, 3.5, cam.pos);
        T(-0.75, 0.85, 0.3, cam.look);
        cam.shot.fov = 36;
      }, 2.8);
      t.state.indicator = 'off';
      // 4. she is out and walks down the left road
      const from = T(-1.7, 0, -0.6, new THREE.Vector3());
      if (pax) {
        pax.lookAt(null);
        this._stand(pax, from);
        pax.root.rotation.set(0, yawTo(from, midWalk), 0);
        pax.walkTo(midWalk);
      }
      wait(1.2).then(() => this.token === tok && t.openDoor('rl', 0, 0.7));
      const behind = T(0.9, 2.5, 5.5, new THREE.Vector3()), look = wpos(pax?.root || walkTo, new THREE.Vector3());
      look.y += 1.1;
      const seek = (add, lambda, dt) => {
        pax ? wpos(pax.root, _a) : _a.copy(walkTo);
        _a.y += add;
        for (const c of ['x', 'y', 'z']) look[c] = damp(look[c], _a[c], lambda, dt);
        cam.look.copy(look);
      };
      await shot((tt, k, dt) => {
        cam.pos.copy(behind);
        cam.pos.y += k * 0.35;
        seek(1.1, 3.5, dt);
        cam.shot.fov = 38 - k * 6;
      }, 6.2);
      // further on, from the dark ahead of her: the shrine's light on one side of her face
      hand = this.hand = makeGiantHand(handPos, yawTo(handPos, walkTo)); // (under the ground, long before it is seen)
      if (pax) {
        pax.stopWalking();
        this._stand(pax, roadPoint('ghost', walkS - 7.5, 0.1));
        pax.walkTo(walkTo);
      }
      const low = roadPoint('ghost', handS + 1.5, -1.9);
      low.y += 0.6;
      seek(1.0, 1e3, 1);
      await shot((tt, k, dt) => {
        cam.pos.copy(low);
        seek(1.0, 5, dt);
        cam.shot.fov = 36;
      }, 5.6);
      // 5. the taxi's lights die behind her, and it rises in front of her
      t.state.headlights = 'off';
      this.want = { shrine: 8, key: 2 };
      rumble = g.audio?.loop?.('giant_hand_rumble', { position: handPos, volume: 1 });
      S.emit('mist', { position: handPos.clone(), radius: 7, intensity: 1.4 });
      sfx('sting_low', { volume: 0.7 });
      if (pax) {
        pax.stopWalking();
        this._stand(pax, walkTo);
        pax.lookAt(new THREE.Vector3(handPos.x, handPos.y + 6, handPos.z), { weight: 1, speed: 2 });
        pax.setExpression?.({ fear: 1 });
      }
      const at = wpos(pax?.root || walkTo, new THREE.Vector3()).add(V([0, 1.4, 0]));
      const behindHer = at.clone().addScaledVector(new THREE.Vector3().subVectors(at, handPos).setY(0).normalize(), 3.2);
      behindHer.y = at.y - 0.6;
      const risen = hand.rise(4.2);
      await shot((tt, k) => {
        cam.pos.copy(behindHer);
        _a.copy(handPos);
        _a.y += 1 + k * 5;
        cam.look.copy(at).lerp(_a, 0.72);
        cam.shot.fov = 46 + k * 6;
      }, 4.6, { shake: 0.006 });
      await capped(risen, 3);
      chk();
      // 6. from the road behind her: it closes
      const wide = roadPoint('ghost', walkS - 17, -3.4);
      wide.y += 0.9;
      const grabbing = hand.grab(pax?.root || null, { height: 1.55, humanoid: pax, lift: true, sink: false });
      wait(1.2).then(() => {
        if (this.token !== tok) return;
        sfx('bone_crack', { position: handPos, volume: 0.5 });
        sfx('scream_far', { position: handPos, volume: 0.6 });
        g.cameraRig.shake?.(0.2);
      });
      await shot((tt, k) => {
        cam.pos.copy(wide);
        _a.copy(handPos);
        _a.y += 4.2 - k * 0.6;
        cam.look.copy(_a);
        cam.shot.fov = 46 - k * 4;
      }, 5.4, { shake: 0.004 });
      await capped(grabbing, 4);
      chk();
      const sinking = hand.sink(3.6);
      await shot((tt, k) => {
        cam.pos.copy(wide);
        _a.copy(handPos);
        _a.y += 3.6 - k * 2.2;
        cam.look.copy(_a);
        cam.shot.fov = 42;
      }, 3.8, { shake: 0.003 });
      await capped(sinking, 2);
      chk();
      // 7. the taxi, alone; everything goes dark, and it begins again
      g.cine.fade(1, 0.9);
      await wait(1);
      chk();
    } finally {
      const ours = this.token === tok;
      rumble?.stop?.(2);
      this._dropHand(hand);
      S.clear();
      this.busy = false;
      if (this.active && !this.gone) {
        if (!ours) g.cine.fade(1, 0); // (someone touched the mouse: straight back)
        this._reset();
        if (ours) {
          this.token++;
          this._drive(0); // and it begins again
        } else this._run();
        g.cine.fade(0, ours ? 2.4 : 0.7);
      }
    }
  }

  /** Back to the parked car with everybody in place, the camera at the hero spot. */
  _reset() {
    this.park();
    g.taxi.openDoor('rl', 0, 0.01);
    this.seat();
    g.cine.letterbox(false, 0.8);
    this._hold();
    this.view = 'hero';
    this.go('hero', 0);
  }

  _dropHand(hand) {
    if (!hand || this.hand !== hand) return;
    this.hand = null;
    try {
      if (this.pax) g.engine.scene.attach(this.pax.root);
    } catch (e) { /* ignore */ }
    hand.dispose();
  }

  /** Stop the film (a key, the mouse). */
  cut() {
    if (!this.busy) return;
    this.token++;
    this.cam._done?.(false);
    this.cam._done = null;
  }

  // ------------------------------------------------------------------ leaving
  /** A new night: past the car, into the light of the shrine and the mist behind it. */
  async dive() {
    this._leave();
    const cam = this.cam, F = new THREE.Vector3(), p0 = cam.pos.clone(), l0 = cam.look.clone(), f0 = cam.shot.fov, S = (a) => V(a).applyMatrix4(this.frame);
    const here = g.taxi.physicsSim.roadRef?.s ?? this.s, near = this.s - here < 45;
    if (near) wpos(g.world.landmarks.shrineMaRuay?.anchors?.forecourtAnchor || g.world.fork?.pos, F);
    else F.copy(roadPoint('main', here + 62, -0.6));
    g.taxi.autopilot(null);
    const path = new THREE.CatmullRomCurve3([p0, S([-2.2, 0.72, 1]), S([-1.3, 0.95, -6]), near ? S([1.2, 1.3, -18]) : roadPoint('main', here + 24, -0.8).add(V([0, 1.2, 0])), F.clone().setY(F.y + 1.45)], false, 'centripetal');
    const end = F.clone().setY(F.y + 1.7);
    g.sky?.setFogBoost?.(3, 3.4);
    g.sky?.setGroundMist?.(3, 3);
    sfx('whisper', { volume: 0.25, pan: 0 });
    wait(0.5).then(() => this.active && (g.taxi.state.headlights = 'off'));
    wait(1.5).then(() => this.active && g.cine.fade(1, 1.9, fogColor()));
    await cam.play((t, k) => {
      const e = k * k * (1.9 - 0.9 * k);
      path.getPoint(clamp(e), cam.pos);
      const y = g.world.getHeight(cam.pos.x, cam.pos.z) + 0.4;
      if (cam.pos.y < y) cam.pos.y = y;
      cam.look.lerpVectors(l0, end, easeInOut(Math.min(1, k * 1.8)));
      cam.shot.fov = f0 + e * 22;
    }, 3.4, { shake: 0.002, cut: false, blend: 0.01 });
  }

  /** Back into the running night: through the rear window to the wheel. */
  async sitDown() {
    this._leave();
    g.taxi.state.headlights = 'high';
    this.go('wheel', 2.8);
    await wait(1.5);
    if (this.active) await g.cine.fade(1, 1.2);
  }

  _leave() {
    lodStill.value = 0;
    this.gone = true;
    this.token++;
    if (this.busy) this._reset();
    this.dark = false;
  }

  dispose() {
    this.active = false;
    lodStill.value = 0;
    this.token++;
    this.cam.stop();
    this.move?.done(false);
    this._dropHand(this.hand);
    this.stage.clear();
    g.postfx.params.letterbox = 0;
    Object.assign(g.taxi.state, { indicator: 'off', wipers: 0, cabinLight: false });
    g.taxi.openDoor('rl', 0, 0.01);
    g.taxi.setSeatWeight?.('rearLeft', 0);
  }
}

/** Await a creature's or actor's promise, but never longer than `secs` (game time). */
function capped(p, secs) {
  return Promise.race([Promise.resolve(p).catch((e) => console.warn('[menu]', e)), wait(secs)]);
}
