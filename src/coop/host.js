// The driver's side (ต้น). This game is the truth: it drives, runs the ride and tells the friend's game
// what happens; from the friend it takes only a look direction and a few checked requests.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { wait, until } from '../game/util.js';
import { setLock } from '../game/systems/CabControls.js';
import { taxiRoad, placeTaxi, foldBack, forkSide, mainS, driveToStop } from '../game/ride/fx.js';
import { dropOff } from '../game/fork/Fork.js';
import { h } from '../ui/dom.js';
import { BUILD } from './protocol.js';
import { BLOCKS, CAST, LINES, RIDE } from './chapter.js';
import { makePuppet, Torch } from './cab.js';
import { Session, cabPoint, toCab } from './session.js';

const SNAP_MS = 1000 / 15;
const PLAIN = ['keyInserted', 'ignition', 'engineOn', 'handbrake', 'gear', 'headlights', 'cabinLight', 'indicator', 'wipers', 'radioOn', 'radioStation', 'meterOn', 'vacantLamp', 'horn', 'glovebox', 'visor', 'locked'];
const round = (x, n) => Math.round(x * n) / n;

/** Answer a hello in the room: only one friend, and only the same build. True when he may come in. */
export function greet(link, m, id) {
  if (m.t !== 'hello') return false;
  const no = m.b !== BUILD ? 'build' : link.partner && link.partner !== id ? 'full' : null;
  if (no) link.send({ t: 'no', r: no }, id);
  else link.setPartner(id);
  return !no;
}

export class Host extends Session {
  start() {
    this.setup();
    const t = g.taxi, link = this.link;
    const garage = g.world.landmarks.garage;
    placeTaxi('main', mainS(garage.pos) + 14, 0);
    g.actions.seatInTaxi();
    t.setControlsEnabled(true);
    this.puppet = makePuppet(CAST.nat.appearance, false);
    this.torch = new Torch(this.puppet.humanoid);
    g.dialogue.setSpeaker('nat', { nameTH: CAST.nat.nameTH, nameEN: CAST.nat.nameEN, voice: CAST.nat.voice, humanoid: this.puppet.humanoid, object: this.puppet.root });
    this.onFrame(() => this.torch.aim(this.puppet.at.yaw, this.puppet.at.pitch), 14);
    // ---- what goes out
    t.onReach = (target, o) => {
      if (o?.control) link.send({ t: 'reach', c: o.control });
      return this.keep.onReach(target, o);
    };
    let wiped = 0;
    t.onWipeGlass = (pane, p) => {
      this.keep.onWipeGlass?.(pane, p);
      if (performance.now() - wiped < 80) return;
      wiped = performance.now();
      link.send({ t: 'wipe', p: toCab(p) });
    };
    this.onBus('dialogue:line', ({ line }) => {
      if (LINES[line.id] !== line) return;
      this.asking = line.choice ? line.id : -1;
      link.send({ t: line.choice ? 'ask' : 'line', n: line.id });
    });
    this.onBus('dialogue:choice', ({ key }) => {
      const c = LINES[this.asking]?.choice;
      if (c) link.send({ t: 'pick', n: this.asking, k: Math.max(0, c.options.findIndex((o) => o.key === key)) });
      this.asking = -1;
    });
    this.sent = {};
    this.acted = {};
    this.at = 0;
    this.onFrame(() => this._tell(), 60);
    this.onFrame((dt) => this._watch(dt), 61);
    // ---- what comes in
    link.onMessage = (m, id) => this._hear(m, id);
    link.onLost = () => this._lost();
    this.hints([{ th: 'กระดาษครึ่งของคุณ', keys: ['paper'] }]);
    this._welcome(); // the friend at his menu may come in; his next hello is from the seat
    this.run().catch((e) => this.active && console.error('[coop] ride', e));
  }

  onPause(on) {
    this.link.send({ t: 'pause', on });
  }

  // ------------------------------------------------------------------ out
  _state() {
    const t = g.taxi, s = t.state, c = t.controls, o = {};
    for (const k of PLAIN) o[k] = s[k];
    for (const w of ['fl', 'fr', 'rl', 'rr']) o['w.' + w] = round(c.windowDrive[w]?.target ?? s.windows[w], 50);
    for (const d of ['fl', 'fr', 'rl', 'rr', 'trunk']) o['d.' + d] = round(c.doorTweens[d]?.to ?? s.doors[d] ?? 0, 50);
    o.torch = this.torch.on;
    o.fuel = round(t.machine.fuel, 2);
    o.temp = round(t.machine.tempC, 0.5);
    return o;
  }
  _tell() {
    const now = performance.now();
    if (now - this.at < SNAP_MS || !this.link.partner) return;
    this.at = Math.max(this.at + SNAP_MS, now - SNAP_MS);
    const p = g.taxi.physicsSim, u = p.susp, rig = g.cameraRig, r = (x) => round(x, 1e4);
    this.link.send({
      t: 'snap', n: round(now, 10), p: [r(p.pos.x), r(p.pos.z)], y: r(p.yaw), v: [r(p.v), r(p.yawRate)], u: [r(u.pitch), r(u.roll), r(u.heave)],
      e: [Math.round(p.rpm), r(p.engineLoad), r(p.input.brake), r(p.input.steer), r(p.wheelAngle)],
      l: [r(rig.yaw), r(rig.pitch), r(rig.leanOffset.x / rig.leanAmount.side)], h: r(g.clock.hour),
    });
    const s = this._state(), d = {};
    let any = false;
    for (const k in s) if (s[k] !== this.sent[k]) (d[k] = s[k]), (any = true);
    if (any) this.link.send({ t: 'set', s: d });
    this.sent = s;
  }
  _welcome() {
    const c = g.taxi.controls;
    this.sent = this._state();
    this.link.send({ t: 'welcome', s: this.sent, r: this.scene, h: g.clock.hour, m: [c.trueFare || 0, c.fareDist || 0, c.fareWait || 0] });
  }
  tell(scene) {
    this.link.send({ t: 'scene', r: scene });
    return this.play(scene);
  }

  // ------------------------------------------------------------------ in
  _hear(m, id) {
    if (m.t === 'hello') {
      if (!greet(this.link, m, id)) return;
      this._welcome();
      if (!m.in) return; // still at his menu
      if (this.ready && !this.wasBack && !g.dialogue.busy) {
        this.wasBack = true;
        this.after(2, () => !g.dialogue.busy && this.say('back'));
      }
      this.ready = true;
      this.hold(null);
      if (g.engine.paused) this.onPause(true); // (the driver is in the pause menu)
      return;
    }
    // (he was silent too long and is back without having left: let him say hello again)
    if (id !== this.link.partner) return this.link.partner ? undefined : this.link.send({ t: 'again' }, id);
    const t = g.taxi;
    switch (m.t) {
      case 'ping': return this.link.send({ t: 'pong', n: m.n });
      case 'look': return this.puppet.aim(m.l);
      case 'sign': return this.puppet.sign(m.g);
      case 'wipe': {
        const p = cabPoint([Math.min(-0.5, m.p[0]), m.p[1], m.p[2]]); // only his own side
        t.glass.wipeAt(p, 0.065, 0.8);
        if (!this.puppet._wipe) this.puppet.wipe(p, { duration: 1, hand: 'L' });
        return;
      }
      case 'sug': return this._suggested(m);
      case 'act': {
        const now = performance.now();
        if (g.engine.paused || now - (this.acted[m.c] || 0) < 120) return;
        this.acted[m.c] = now;
        if (m.c === 'torch') return this.torch.set(m.v);
        if (m.c === 'lock') return setLock(m.v);
        const v = m.c === 'window' ? { window: 'fl', amount: m.v } : m.v;
        this.puppet.reach(t.controls.reachTarget(m.c, v), { hand: m.c === 'window' ? 'L' : 'R', hold: 0.2 });
        return void t.setControl(m.c, v, { reach: false });
      }
      default:
    }
  }

  _suggested({ n, k }) {
    if (n !== this.asking) return;
    this._mark?.remove();
    this._mark = h('span', { style: 'margin-left:.7em;font-size:.72em;color:var(--t2)' }, 'นัทเลือกข้อนี้');
    document.querySelectorAll('.dlb-choice.is-in .dlb-choice__opt')[k]?.appendChild(this._mark);
  }

  _lost() {
    if (!this.active) return;
    this.puppet.aim([0, 0, 0]);
    this.torch.set(false);
    const c = this.link.code;
    this.hold(`นัทหลุดไป รอให้กลับมาด้วยรหัสเดิม ${c.slice(0, 3)} ${c.slice(3)}`);
  }

  // ------------------------------------------------------------------ the ride
  say(block) {
    return g.dialogue.play(BLOCKS[block]);
  }
  /** Say it when nobody is talking. */
  later(block) {
    return g.dialogue.enqueue(BLOCKS[block]);
  }

  async run() {
    const t = g.taxi, dead = () => !this.active;
    const stopped = new Promise((r) => (this.offs.push(r))); // (leaving ends every wait below)
    const step = async (p) => {
      await Promise.race([p, stopped]);
      if (dead()) throw new Error('left');
    };
    await step(until(() => this.ready));
    g.cine.fade(0, 2);
    g.ui.chapter({ time: '21:00', th: 'กะคู่' });
    this.tell('wait');
    await step(wait(3.5));
    this.later('start');

    // ---- pickup: hail, pull in, a word at the window, get in
    const lm = this.pax.landmark, stopS = mainS(lm.stopPos);
    let hailed = false;
    for (;;) {
      await step(wait(0));
      const r = taxiRoad();
      if (r?.id !== 'main') continue;
      const ahead = stopS - r.s, d = t.root.position.distanceTo(lm.stopPos);
      if (!hailed && ahead < 85 && ahead > -20) {
        hailed = true;
        this.tell('hail');
        this.later('hail');
      }
      if (!t.assist && d < 25 && ahead > 1 && t.speedKmh < 50) t.assist = { target: lm.stopPos.clone() };
      else if (t.assist && (d > 40 || ahead < -3)) t.assist = null;
      if (t.speedKmh < 8 && (d < 10 || t.root.position.distanceTo(this.pax.root.position) < 13)) break;
      if (ahead < -60) await step(this._foldBack(150 - ahead)); // drove past her: the road brings them back
    }
    t.assist = null;
    t.setControlsEnabled(false);
    const brake = g.engine.onUpdate(() => Object.assign(t.physicsSim.input, { brake: 1, throttle: 0 }), 11);
    try {
      await step(Promise.race([this.tell('curb'), wait(6)]));
      await step(Promise.race([this.say('ask'), wait(16)]));
      await step(this.tell('board'));
    } finally {
      brake();
      if (this.active) t.setControlsEnabled(true);
    }
    this.tell('aboard');

    // ---- the ride: what she knows, spread over the road to the fork
    const forkS = g.world.fork.decisionS;
    const part = (at, ...blocks) => blocks.map((b, i) => ({ at: stopS + (forkS - stopS) * at + i, b }));
    const beats = [...part(0.02, 'greet'), ...part(0.24, 'two'), ...part(0.42, 'last'), ...part(0.6, 'morning')];
    for (const b of beats) {
      await step(until(() => taxiRoad()?.id === 'main' && taxiRoad().s > b.at));
      await step(this.later(b.b));
    }
    let side = null, near = false;
    while (side !== RIDE.fork) {
      await step(until(() => forkSide() || (!near && taxiRoad()?.s > forkS - 190)));
      if (!near) {
        near = true;
        this.tell('near');
        this.later('near');
      }
      side = forkSide();
      if (side && side !== RIDE.fork) {
        await step(Promise.race([this.say('wrong'), wait(9)]));
        await step(this._foldBack(0, forkS - 170));
        side = null;
      }
    }

    // ---- there
    const drop = dropOff(RIDE.fork);
    this.say('right');
    await step(driveToStop(drop.id, drop.s, () => this.active));
    await step(Promise.race([this.say('arrive'), wait(24)]));
    await step(this.tell('alight'));
    await step(wait(6.5));
    t.setControlsEnabled(true);
    this.tell('gone');
    await step(this.say('after'));
    await step(wait(1.5));
    this.tell('end');
  }

  /** The road folds: back by some metres on the same road, or to a place on the main road. */
  async _foldBack(back, mainAt = null) {
    this.link.send({ t: 'fold' });
    if (mainAt === null) return foldBack(back);
    return this.fold(() => placeTaxi('main', mainAt, 30));
  }

  /** The two halves of the paper: a driver who turns round, a friend who stares into the mirror (once each). */
  _watch(dt) {
    if (!['aboard', 'near'].includes(this.scene) || g.dialogue.busy) return;
    const W = (this._w ||= { turned: 0, mirror: 0, done: {} });
    const { yaw, pitch } = this.puppet.at;
    const m = g.taxi.anchorLocal('rearviewMirror', _m).sub(g.taxi.anchorLocal('driverEye', _v).setX(-0.37)).normalize();
    const look = _v.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    W.turned = Math.abs(g.cameraRig.yaw) > 1.95 ? W.turned + dt : 0;
    W.mirror = look.dot(m) > 0.985 ? W.mirror + dt : 0;
    for (const [k, secs] of [['turned', 0.6], ['mirror', 1.4]]) {
      if (W.done[k] || W[k] < secs) continue;
      W.done[k] = true;
      return void this.later(k);
    }
  }
}
const _v = new THREE.Vector3(), _m = new THREE.Vector3();
