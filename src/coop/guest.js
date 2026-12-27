// The friend's side (นัท, front-left seat). No ride logic, rules, money or saves run here: the car follows
// the driver's snapshots, the ride's scenes and lines come by number, and everything the friend does is a
// request to the driver's game.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { bus } from '../core/Events.js';
import { input } from '../core/Input.js';
import { interact } from '../core/Interact.js';
import { LAYERS } from '../core/layers.js';
import { clamp, damp } from '../core/math.js';
import { PlayerBody } from '../characters/index.js';
import { CHARACTERS } from '../game/data/characters.js';
import { mainS, placeTaxi } from '../game/ride/fx.js';
import { BUILD, CAST, LINES } from './protocol.js';
import { makePuppet, sitBeside } from './cab.js';
import { Follow } from './follow.js';
import { Work } from './hands.js';
import { Session, LEAVE, SCENES, cabPoint, toCab, turning } from './session.js';
import { GuestTogether } from './together.js';

const SEND_MS = 1000 / 15;
const MINE = new Set(['taxi.wipers', 'taxi.radio', 'taxi.radioTune', 'taxi.window.fl', 'taxi.glass.fl']);
/** taxi.state name -> the control that changes it with its sound and movement */
const CONTROL = { handbrake: 'handbrake', headlights: 'headlights', cabinLight: 'cabinLight', indicator: 'indicator', wipers: 'wipers', radioOn: 'radio', radioStation: 'radioTune', meterOn: 'meter', horn: 'horn', glovebox: 'glovebox', visor: 'visor', locked: 'lock' };

export class Guest extends Session {
  start(hostId) {
    this.together = new GuestTogether(this);
    this.setup();
    const t = g.taxi, link = this.link;
    this.hostId = hostId;
    placeTaxi('main', mainS(g.world.landmarks.garage.pos) + 14, 0);
    // ---- นัท's body and eyes, ต้น at the wheel
    this.keep.player.setWalkEnabled(false);
    if (this.keep.player.mode !== 'foot') this.keep.player.exitVehicle();
    this.keep.player.root.visible = false;
    const me = (g.player = this.own = new PlayerBody({ ...CAST.nat.appearance }));
    sitBeside(me, t);
    this.work = me.work = new Work(me, { friend: true });
    // (the paper in the left hand: the right one holds the torch to it)
    me.reach = (target, o = {}) => (target === g.actions._paperCorner && this.torch.wants() ? Promise.resolve(true) : PlayerBody.prototype.reach.call(me, target, { hand: 'R', ...o }));
    t.onReach = () => Promise.resolve(true);
    this.puppet = makePuppet({ ...CHARACTERS.player.appearance, id: 'coopTon' }, true);
    this.seat(me, this.puppet);
    this._items();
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
      if (MINE.has(it.id) || it.id.startsWith('coop.')) continue;
      this.closed.push([it, it.enabled]);
      it.enabled = () => false;
    }
    let wiped = 0;
    t.onWipeGlass = (pane, p) => {
      this.work.wipe(p);
      if (performance.now() - wiped < 80) return;
      wiped = performance.now();
      link.send({ t: 'wipe', p: toCab(p) });
    };
    this.doors = {};
    this.follow = new Follow();
    this.onFrame((dt) => this._keys(dt), 2);
    this.onFrame((dt) => this._drive(dt), 9);
    this.onFrame(() => this._tell(), 60);
    // ---- the link
    this.sent = 0;
    link.onMessage = (m, id) => this._hear(m, id);
    link.onLost = (how) => this._lost(how);
    link.onJoin = (id) => !link.partner && this._hello(id);
    this._hello(hostId);
    // a line for the dark while it is all being built; it goes as soon as there is something to see
    let dark = false;
    this.after(2.5, () => g.postfx.params.fade > 0.99 && !this._note && (this.note('กำลังขึ้นรถ', [LEAVE], 40), (dark = true)));
    this.onFrame(() => {
      if (!dark || g.coop.held || g.postfx.params.fade > 0.99) return;
      dark = false;
      this.note(null);
    }, 3);
    this.hints([
      { th: 'กระดาษครึ่งของคุณ', keys: ['paper'] },
      { th: 'ไฟฉาย', keys: ['headlights'] },
      { th: 'ล็อกประตู', keys: ['doorLock'] },
      { th: 'ชี้ พยักหน้า ส่ายหน้า', keys: ['indicatorLeft', 'indicatorRight', 'horn'] },
      { th: 'พนมมือ', keys: ['amulet'] },
    ]);
  }

  dispose() {
    if (!this.active) return;
    const t = g.taxi;
    this.together.clear();
    interact.unregisterPrefix('coop.');
    this.body?.removeFromParent();
    for (const [it, en] of this.closed) it.enabled = en;
    delete t.controls.set;
    delete t.controls.hotkeys;
    delete t._driverInput;
    t.physicsSim.frozen = false;
    super.dispose();
    this.own.dispose();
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
      case 'hit': return g.taxi._onCollision({ speed: m.s, impulse: m.i, point: cabPoint(m.p), rail: m.r, solid: m.d });
      case 'scene': return void Promise.resolve(this.play(m.r)).catch(() => {});
      case 'reach': return void this.puppet.reach(g.taxi.controls.reachTarget(m.c), { control: m.c });
      case 'does': return this._does(m.a);
      case 'wipe': {
        const p = cabPoint(m.p);
        g.taxi.glass.wipeAt(p, 0.065, 0.8);
        this.puppet.wipe(p);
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
      case 'ride': return void this.setRide(m.i);
      case 'ev': return void this.event(m.e, m.v);
      case 'both': case 'rings': case 'over': case 'choose': case 'chosen': case 'whisper': return this.together.hear(m);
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
    this.follow = new Follow();
    this._apply(m.s);
    g.clock.set(m.h);
    const c = g.taxi.controls;
    [c.trueFare, c.fareDist, c.fareWait] = m.m;
    c.fare = c.trueFare;
    if (m.i !== this.rideIndex) this.setRide(m.i);
    this.play(m.r, true);
    this.hold(null);
    if (g.postfx.params.fade > 0.5 && SCENES.indexOf(m.r) >= 1) this.warm.then(() => this.active && g.cine.fade(0, 1.6));
    this.started = this.started || m.r !== 'drive';
  }

  play(scene, now) {
    if (scene === 'wait' && !now && !this.started) {
      this.started = true;
      this.warm.then(() => this.active && g.cine.fade(0, 2));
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
    this.follow.add(m, performance.now());
    this.snap = m;
    this.puppet.aim(m.l);
    if (Math.abs(g.clock.hour - m.h) > 0.05) g.clock.advanceTo(m.h);
  }

  /** Before the taxi's own update: put the car where the driver has it (follow.js). */
  _drive(dt) {
    const t = g.taxi, sim = t.physicsSim;
    // doors: the customer opens and shuts her own as she gets in and out
    for (const [id, v] of Object.entries(this.doors)) {
      if (this.pax && id === this.pax.doorId && (this.pax.boarding || this.scene === 'alight')) continue;
      if (Math.abs((t.controls.doorTweens[id]?.to ?? t.state.doors[id]) - v) > 0.02) t.openDoor(id, v);
    }
    if (!(dt > 0)) return;
    const o = this.follow.step(dt, performance.now());
    if (!o) {
      sim.v = 0;
      return;
    }
    sim.pos.x = o.x;
    sim.pos.z = o.z;
    sim.yaw = o.yaw;
    if (o.jump) sim._gInit = false;
    sim.v = o.v;
    sim.yawRate = o.yawRate;
    [sim.susp.pitch, sim.susp.roll] = o.u;
    [sim.rpm, sim.engineLoad, sim.input.brake, sim.input.steer] = o.e;
    sim.wheelAngle = sim.wheelSteer = o.e[4];
    // a hole in the road is heard and felt here too
    const up = (o.u[2] - sim.susp.heave) / dt;
    sim.susp.heave = o.u[2];
    this._thud = Math.max(0, (this._thud || 0) - dt);
    if (Math.abs(up) > 0.11 && Math.abs(o.v) > 3 && !this._thud && !o.jump) {
      this._thud = 0.35;
      t._onBump(clamp(Math.abs(up) * 2.4, 0, 0.9));
    }
    for (let i = 0; i < 4; i++) sim.wheelSpin[i] += (sim.v / 0.3) * dt;
    sim.followGround(dt);
    // what is under the wheels, a few times a second
    if ((this._ground = (this._ground || 0) - dt) > 0) return;
    this._ground = 0.15;
    const road = g.world.road, pr = road.project(sim.pos, sim.roadRef?.id ?? null);
    if (!pr) return;
    sim.roadRef = { id: pr.id, s: pr.s };
    sim.lateral = pr.lateral;
    sim.offRoad = clamp((Math.abs(pr.lateral) + 0.86 - (pr.width ?? 6.2) / 2) / 0.8); // (as in CarPhysics)
    sim.surface = sim.offRoad > 0.3 ? 'gravel' : 'asphalt';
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
    if (control !== 'torch') this.work.control(control, g.taxi.controls.reachTarget(control, { window: 'fl' }), { live: control === 'window' ? turning : null });
    this.link.send({ t: 'act', c: control, v });
  }
  sign(kind) {
    if (performance.now() - (this._signed || -1e9) < 900) return;
    this._signed = performance.now();
    if (kind === 'point') this.work.point(g.engine.camera.getWorldDirection(new THREE.Vector3()));
    this.link.send({ t: 'sign', g: kind });
  }
  /** Things for his hands: the coffee and the crisps for the driver, and the driver himself when he drops off. */
  _items() {
    const { coffee, chips } = this.pass.T, P = this.pass, free = () => !this.together.now && !this.work.busy('R') && !P.now;
    const item = (kind, object, labelTH) => interact.register({
      id: 'coop.' + kind, object, labelTH, labelEN: '', icon: 'grab', reach: 1.4, highlight: false, enabled: () => free() && P.ready(kind),
      onUse: () => P.start(kind) && this._work(kind, true),
    });
    const near = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial()); // (a small thing in a moving car)
    near.layers.set(LAYERS.INTERACT);
    coffee.o.add(near);
    item('coffee', coffee.o, 'ส่งกาแฟให้ต้น');
    item('chips', chips.o, 'ส่งขนมให้ต้น');
    interact.register({ id: 'coop.back', object: coffee.o, labelTH: 'เก็บก่อน', labelEN: '', icon: 'hand', reach: 1.6, highlight: false, enabled: () => P.offered === 'coffee' && !P.now.taken, onUse: () => this._work('back', true) });
    interact.register({ id: 'coop.back2', object: chips.o, labelTH: 'เก็บก่อน', labelEN: '', icon: 'hand', reach: 1.6, highlight: false, enabled: () => P.offered === 'chips' && !P.now.taken, onUse: () => this._work('back', true) });
    // the driver: head and shoulders, only a shape to look at
    const body = (this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.36, 2, 8), new THREE.MeshBasicMaterial()));
    body.position.set(0.36, 0.92, 0.05);
    body.layers.set(LAYERS.INTERACT);
    g.taxi.bodyInner.add(body);
    interact.register({ id: 'coop.wake', object: body, labelTH: 'เขย่าปลุก', labelEN: '', icon: 'hand', reach: 1.5, highlight: false, enabled: () => !this.together.now && (this.lid > 0.3 || this.shaking), onHold: () => (this.shaking = true), onRelease: () => (this.shaking = false) });
  }
  _work(a, on) {
    this.link.send({ t: 'work', a, on });
  }
  /** Held things are said again and again: when the line goes quiet they stop by themselves over there. */
  _hold(dt) {
    const H = (this._held ||= { t: 0 }), want = { pray: !g.ui.modalOpen && !this.together.now && input.down('amulet'), shake: !!this.shaking && !this.together.now };
    H.t -= dt;
    const again = H.t <= 0;
    if (again) H.t = 0.25;
    for (const k of ['pray', 'shake']) {
      if (want[k] !== !!H[k] || (want[k] && again)) this._work(k, want[k]);
      if (want[k] && !H[k] && this.pass.now) this._work('back', true), this.pass.back(); // (that hand has something else to do now)
      if (want[k] !== !!H[k]) this.work.keep(k === 'pray' ? 'amulet' : k, want[k], this.puppet);
      H[k] = want[k];
    }
    // the driver's face
    this.lid = damp(this.lid || 0, this.snap?.f[1] ?? 0, 14, dt);
    this.puppet.humanoid.faceS.closed = this.lid > 0.05 ? this.lid : 0;
    if (this.lid > 0.5 && !this._told) {
      this._told = true;
      g.ui.hint({ th: 'ต้นจะหลับแล้ว หันไปเขย่าปลุก', keys: ['interact'], duration: 7, force: true });
    } else if (this.lid < 0.1 && this._told && !this._again) this._again = setTimeout(() => (this._told = this._again = null), 90000);
    this.torch.near = !!g.actions.paper?.up;
  }
  _does(a) {
    const P = this.puppet;
    if (a === 'take') this.pass.take(true);
    else if (a === 'back') this.pass.back(true);
    else if (a === 'breath') g.audio?.play?.('breath', { object: P.humanoid.root, volume: 0.5, rate: 0.5 });
    else {
      // a hand to his mouth, or into his own face
      const o = (this._face ||= new THREE.Object3D());
      P.work.eye.add(o);
      if (a === 'yawn') {
        o.position.set(-0.05, -0.1, -0.13);
        P.reach(o, { hand: 'L', duration: 0.6, hold: 1.3, press: false });
        g.audio?.play?.('breath', { object: P.humanoid.root, volume: 0.35, rate: 0.52 });
      } else {
        o.position.set(-0.11, -0.05, -0.07);
        P.reach(o, { hand: 'L', duration: 0.16, hold: 0.06 });
        this.after(0.17, () => g.audio?.play?.('footstep_wood', { object: P.humanoid.root, volume: 0.6, rate: 1.9 }));
      }
    }
  }

  _keys(dt) {
    this._hold(dt);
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
  }

  // ------------------------------------------------------------------ gone
  _lost(how) {
    if (!this.active || this.scene === 'end') return;
    if (how === 'bye') return this._leave('คนขับออกจากห้องไปแล้ว');
    this.snap = null;
    this.hold('สายหลุด กำลังต่อใหม่', [LEAVE]);
    this._knock();
  }
  /** Both may have given up on each other after a long silence: keep saying hello until he answers. */
  _knock() {
    if (!this.active || this.link.partner) return;
    this._hello(this.hostId);
    this.after(2, () => this._knock());
  }
  _leave(line) {
    this.hold(line);
    this.after(3, () => g.fsm.go('menu'));
  }

  hold(line, items) {
    if (line) this.snap = null;
    if (line) this.pass?.clear();
    if (line) this.together.clear();
    if (!line && g.coop.held) this.follow?.rest();
    super.hold(line, items);
  }
}
