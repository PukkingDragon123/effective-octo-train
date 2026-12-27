// The friend's side (นัท, front-left seat). No ride logic, rules, money or saves run here: the car follows
// the driver's snapshots, the ride's scenes and lines come by number, and everything the friend does is a
// request to the driver's game.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { bus } from '../core/Events.js';
import { input } from '../core/Input.js';
import { interact } from '../core/Interact.js';
import { clamp, damp, lerp, wrapAngle } from '../core/math.js';
import { PlayerBody } from '../characters/index.js';
import { CHARACTERS } from '../game/data/characters.js';
import { mainS, placeTaxi } from '../game/ride/fx.js';
import { BUILD } from './protocol.js';
import { CAST, LINES } from './chapter/index.js';
import { makePuppet, sitBeside, Torch } from './cab.js';
import { Session, SCENES, cabPoint, toCab } from './session.js';

const SEND_MS = 1000 / 15;
const MINE = new Set(['taxi.wipers', 'taxi.radio', 'taxi.radioTune', 'taxi.window.fl', 'taxi.glass.fl']);
/** taxi.state name -> the control that changes it with its sound and movement */
const CONTROL = { handbrake: 'handbrake', headlights: 'headlights', cabinLight: 'cabinLight', indicator: 'indicator', wipers: 'wipers', radioOn: 'radio', radioStation: 'radioTune', meterOn: 'meter', horn: 'horn', glovebox: 'glovebox', visor: 'visor', locked: 'lock' };

export class Guest extends Session {
  start(hostId) {
    this.setup();
    const t = g.taxi, link = this.link;
    this.hostId = hostId;
    placeTaxi('main', mainS(g.world.landmarks.garage.pos) + 14, 0);
    // ---- นัท's body and eyes, ต้น at the wheel
    this.keep.player.setWalkEnabled(false);
    if (this.keep.player.mode !== 'foot') this.keep.player.exitVehicle();
    this.keep.player.root.visible = false;
    const me = (this.me = g.player = new PlayerBody({ ...CAST.nat.appearance }));
    sitBeside(me, t);
    me.reach = (target, o = {}) => PlayerBody.prototype.reach.call(me, target, { hand: 'R', ...o });
    me.wipe = (point, o = {}) => PlayerBody.prototype.wipe.call(me, point, { ...o, hand: 'L' });
    t.onReach = (target, o) => me.reach(target, o);
    this.puppet = makePuppet({ ...CHARACTERS.player.appearance, id: 'coopTon' }, true);
    this.torch = new Torch(me.humanoid);
    const eye = (this.eye = new THREE.Object3D());
    t.anchorLocal('driverEye', eye.position).x *= -1;
    t.bodyInner.add(eye);
    g.cameraRig.attach(g.actions._eyeOn('taxi', t.bodyInner, eye), t.bodyInner, { yaw: 0, pitch: -0.04, limits: { yawMin: -2.6, yawMax: 2.3, pitchMin: -1.05, pitchMax: 0.9 } });
    g.cameraRig.leanAmount = { side: 0.18, forward: 0.05, down: 0.03 };
    g.dialogue.setSpeaker('player', { humanoid: this.puppet.humanoid, object: this.puppet.root });
    g.dialogue.setSpeaker('nat', { nameTH: CAST.nat.nameTH, nameEN: CAST.nat.nameEN, voice: CAST.nat.voice, humanoid: null, object: me.root });
    // ---- the car: moved by the driver's game, its controls only ask
    t.physicsSim.frozen = true;
    t._driverInput = () => {};
    t.controls.hotkeys = () => {};
    this._set = t.controls.set;
    t.controls.set = async (control, value, o = {}) => {
      if (o.source !== 'interact' && o.source !== 'hotkey') return;
      this.ask(control, value);
    };
    t.setControlsEnabled(true);
    t.setInteractionsEnabled(true);
    this.closed = [];
    for (const it of interact.items) {
      if (MINE.has(it.id)) continue;
      this.closed.push([it, it.enabled]);
      it.enabled = () => false;
    }
    let wiped = 0;
    t.onWipeGlass = (pane, p) => {
      this.keep.onWipeGlass?.(pane, p);
      if (performance.now() - wiped < 80) return;
      wiped = performance.now();
      link.send({ t: 'wipe', p: toCab(p) });
    };
    this.doors = {};
    this.onFrame((dt) => this._keys(dt), 2);
    this.onFrame((dt) => this._drive(dt), 9);
    this.onFrame(() => this.torch.aim(g.cameraRig.yaw, g.cameraRig.pitch), 51);
    this.onFrame(() => this._tell(), 60);
    // ---- the link
    this.sent = this.pinged = 0;
    this.oneWay = 0;
    link.onMessage = (m, id) => this._hear(m, id);
    link.onLost = (said) => this._lost(said);
    link.onJoin = (id) => !link.partner && this._hello(id);
    this._hello(hostId);
    this.hints([
      { th: 'กระดาษครึ่งของคุณ', keys: ['paper'] },
      { th: 'ไฟฉาย', keys: ['headlights'] },
      { th: 'ชี้ พยักหน้า ส่ายหน้า', keys: ['indicatorLeft', 'indicatorRight', 'horn'] },
      { th: 'ล็อกประตู', keys: ['doorLock'] },
    ]);
  }

  dispose() {
    if (!this.active) return;
    const t = g.taxi;
    for (const [it, en] of this.closed) it.enabled = en;
    delete t.controls.set;
    delete t.controls.hotkeys;
    delete t._driverInput;
    t.physicsSim.frozen = false;
    super.dispose();
    this.me.dispose();
    this.eye.removeFromParent();
    this.keep.player.root.visible = true;
  }

  _hello(id) {
    this.link.send({ t: 'hello', b: BUILD, in: true }, id);
  }

  // ------------------------------------------------------------------ in
  _hear(m, id) {
    const link = this.link;
    if (m.t === 'welcome') {
      if (link.partner && link.partner !== id) return;
      link.setPartner((this.hostId = id));
      this._welcome(m);
      return;
    }
    if (m.t === 'no' && !link.partner) return this._leave(m.r === 'full' ? 'มีคนนั่งแทนแล้ว' : 'เกมคนละรุ่นกัน');
    if (id !== this.hostId) return;
    if (m.t === 'again' || !link.partner) return this._askAgain(id);
    switch (m.t) {
      case 'snap': return this._snap(m);
      case 'set': return this._apply(m.s);
      case 'pong': {
        const half = clamp((performance.now() - m.n) / 2000, 0, 0.3);
        this.oneWay = this.oneWay ? Math.min(half, lerp(this.oneWay, half, 0.1)) : half; // (the quickest trips tell the truth)
        return;
      }
      case 'scene': return void Promise.resolve(this.play(m.r)).catch(() => {});
      case 'reach': return void this.puppet.reach(g.taxi.controls.reachTarget(m.c), { press: true });
      case 'wipe': {
        const p = cabPoint(m.p);
        g.taxi.glass.wipeAt(p, 0.065, 0.8);
        if (!this.puppet._wipe) this.puppet.wipe(p, { duration: 1 });
        return;
      }
      case 'line':
        this.asking = -1;
        if (LINES[m.n]) g.dialogue.play([LINES[m.n]]);
        return;
      case 'hush':
        this.asking = -1;
        return g.dialogue.interrupt();
      case 'ask': return void this._choice(m.n);
      case 'pick': {
        if (this.asking === m.n) {
          this.asking = -1;
          g.ui.choiceUI.active?.cancel();
        }
        const o = LINES[m.n]?.choice?.options[m.k];
        if (o) g.dialogue.speakPlayer(o.th);
        return;
      }
      case 'fold': return void this.fold();
      case 'pause': return this.hold(m.on ? 'คนขับหยุดพักอยู่' : null);
      default:
    }
  }
  _askAgain(id) {
    const now = performance.now();
    if (now - (this._asked || -1e9) < 1000) return;
    this._asked = now;
    this._hello(id);
  }

  _welcome(m) {
    this.snap = null;
    this.skew = null;
    this._apply(m.s);
    g.clock.set(m.h);
    const c = g.taxi.controls;
    [c.trueFare, c.fareDist, c.fareWait] = m.m;
    c.fare = c.trueFare;
    this.play(m.r, true);
    this.hold(null);
    if (g.postfx.params.fade > 0.5 && SCENES.indexOf(m.r) >= 1) g.cine.fade(0, 1.6);
    this.started = this.started || m.r !== 'drive';
  }

  play(scene, now) {
    if (scene === 'wait' && !now && !this.started) {
      this.started = true;
      g.cine.fade(0, 2);
      g.ui.chapter({ time: '21:00', th: 'กะคู่' });
    }
    return super.play(scene, now);
  }

  async _choice(n) {
    const c = LINES[n]?.choice;
    if (!c) return;
    g.dialogue.interrupt();
    this.asking = n;
    const key = await g.ui.choice({ ...c, timeout: (c.timeout || 9) + 3 });
    if (this.asking !== n || !this.active) return; // the driver has answered
    this.asking = -1;
    this.link.send({ t: 'sug', n, k: c.options.findIndex((o) => o.key === key) });
  }

  /** The driver's switches, doors and windows. */
  _apply(d) {
    const t = g.taxi, s = t.state, c = t.controls;
    for (const [k, v] of Object.entries(d)) {
      if (k === 'torch') this.torch.set(v);
      else if (k === 'fuel') t.machine.fuel = v;
      else if (k === 'temp') t.machine.tempC = v;
      else if (k.startsWith('d.')) this.doors[k.slice(2)] = v;
      else if (k.startsWith('w.')) {
        const id = k.slice(2);
        if (Math.abs(s.windows[id] - v) > 0.01) this._set.call(c, 'window', { window: id, amount: v }, { reach: false });
      } else if (s[k] === v) continue;
      else if (CONTROL[k]) this._set.call(c, CONTROL[k], v, { reach: false });
      else {
        s[k] = v;
        if (k === 'engineOn') bus.emit('taxi:engine', { on: v });
        if (k === 'gear') g.audio?.play?.('gear_shift', { object: t.root, volume: 0.6 });
      }
    }
  }

  _snap(m) {
    const now = performance.now();
    const late = now - m.n; // two clocks and a trip: the smallest seen is the steady part
    this.skew = this.skew == null || Math.abs(late - this.skew) > 1500 ? late : late < this.skew ? late : this.skew + (late - this.skew) * 0.01;
    const old = this.snap ? this._guess(now) : null;
    this.snap = m;
    m.at = m.n + this.skew;
    const p = this._guess(now), sim = g.taxi.physicsSim;
    const from = old || { x: sim.pos.x, z: sim.pos.z, yaw: sim.yaw };
    const e = this.err || (this.err = { x: 0, z: 0, yaw: 0 });
    // what is on screen stays, the difference melts away; a real jump (the road folded) is taken at once
    e.x += from.x - p.x;
    e.z += from.z - p.z;
    e.yaw = wrapAngle(e.yaw + from.yaw - p.yaw);
    if (Math.hypot(e.x, e.z) > 6) {
      e.x = e.z = e.yaw = 0;
      sim._gInit = false;
    }
    this.puppet.aim(m.l);
    if (Math.abs(g.clock.hour - m.h) > 0.05) g.clock.advanceTo(m.h);
  }
  /** Where the driver's car is right now, carried on from his last word. */
  _guess(now) {
    const m = this.snap, a = clamp((now - m.at) / 1000 + this.oneWay, 0, 0.6), d = m.v[0] * a, yaw = m.y + m.v[1] * a * 0.5;
    return { x: m.p[0] - Math.sin(yaw) * d, z: m.p[1] - Math.cos(yaw) * d, yaw: m.y + m.v[1] * a };
  }

  /** Before the taxi's own update: put the car where the driver has it. */
  _drive(dt) {
    const t = g.taxi, sim = t.physicsSim, m = this.snap;
    // doors: the customer opens and shuts her own as she gets in and out
    for (const [id, v] of Object.entries(this.doors)) {
      if (this.pax && id === this.pax.doorId && (this.pax.boarding || this.scene === 'alight')) continue;
      if (Math.abs((t.controls.doorTweens[id]?.to ?? t.state.doors[id]) - v) > 0.02) t.openDoor(id, v);
    }
    if (!m) {
      sim.v = 0;
      return;
    }
    const p = this._guess(performance.now()), e = this.err, k = Math.exp(-9 * dt);
    e.x *= k;
    e.z *= k;
    e.yaw *= k;
    sim.pos.x = p.x + e.x;
    sim.pos.z = p.z + e.z;
    sim.yaw = wrapAngle(p.yaw + e.yaw);
    [sim.v, sim.yawRate] = m.v;
    sim.rpm = damp(sim.rpm, m.e[0], 12, dt);
    sim.engineLoad = damp(sim.engineLoad, m.e[1], 10, dt);
    sim.input.brake = m.e[2];
    sim.input.steer = damp(sim.input.steer, m.e[3], 14, dt);
    sim.wheelAngle = sim.wheelSteer = damp(sim.wheelAngle, m.e[4], 14, dt);
    sim.susp.pitch = damp(sim.susp.pitch, m.u[0], 14, dt);
    sim.susp.roll = damp(sim.susp.roll, m.u[1], 14, dt);
    sim.susp.heave = damp(sim.susp.heave, m.u[2], 14, dt);
    for (let i = 0; i < 4; i++) sim.wheelSpin[i] += (sim.v / 0.3) * dt;
    sim.followGround(dt);
  }

  // ------------------------------------------------------------------ out
  /** A control the friend touched: only his own few, and only as a request. */
  ask(control, value) {
    const s = g.taxi.state;
    const v = {
      wipers: () => (s.wipers + 1) % 3, radio: () => !s.radioOn, radioTune: () => 'next', lock: () => !!value,
      window: () => ((g.taxi.controls.windowDrive.fl?.target ?? s.windows.fl) > 0.5 ? 0 : 1), torch: () => !this.torch.on,
    }[control]?.();
    if (v === undefined || (control === 'window' && value?.window && value.window !== 'fl')) return;
    if (control !== 'torch' && control !== 'lock') this.me.reach(g.taxi.controls.reachTarget(control, { window: 'fl' }), { hand: control === 'window' ? 'L' : 'R' });
    this.link.send({ t: 'act', c: control, v });
  }
  sign(kind) {
    if (performance.now() - (this._signed || -1e9) < 900) return;
    this._signed = performance.now();
    if (kind === 'point') this.me.humanoid.play('point', { side: this.torch.on ? 'L' : 'R', target: g.engine.camera.localToWorld(new THREE.Vector3(0, 0, -6)) });
    this.link.send({ t: 'sign', g: kind });
  }
  _keys() {
    if (g.ui.modalOpen) return;
    for (const c of ['wipers', 'radio', 'radioTune', 'window']) if (input.pressed(c)) this.ask(c);
    if (input.pressed('headlights')) this.ask('torch');
    if (input.pressed('indicatorLeft')) this.sign('point');
    if (input.pressed('indicatorRight')) this.sign('nod');
    if (input.pressed('horn')) this.sign('shake');
  }
  _tell() {
    const now = performance.now(), rig = g.cameraRig, r = (x) => Math.round(x * 1e3) / 1e3;
    if (now - this.sent >= SEND_MS) {
      this.sent = now;
      this.link.send({ t: 'look', l: [r(rig.yaw), r(rig.pitch), r(rig.leanOffset.x / rig.leanAmount.side)] });
    }
    if (now - this.pinged > 1000) {
      this.pinged = now;
      this.link.send({ t: 'ping', n: now });
    }
  }

  // ------------------------------------------------------------------ gone
  _lost(said) {
    if (!this.active || this.scene === 'end') return;
    if (said) return this._leave('คนขับออกจากห้องไปแล้ว');
    this.snap = null;
    this.hold('สายหลุด กำลังต่อใหม่');
  }
  _leave(line) {
    this.hold(line);
    this.after(3, () => g.fsm.go('menu'));
  }

  hold(line) {
    if (line) this.snap = null;
    super.hold(line);
  }
}
