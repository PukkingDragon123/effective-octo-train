// The driver's side (ต้น). This game is the truth: it drives, runs the ride and tells the friend's game
// what happens; from the friend it takes only a look direction and a few checked requests.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { setLock } from '../game/systems/CabControls.js';
import { placeTaxi, foldBack, mainS } from '../game/ride/fx.js';
import { h } from '../ui/dom.js';
import { input } from '../core/Input.js';
import { clamp } from '../core/math.js';
import { BLOCKS, BUILD, CAST, EVENTS, LINES } from './protocol.js';
import { runChapter, watchPapers } from './chapter/director.js';
import { makePuppet } from './cab.js';
import { Work } from './hands.js';
import { Tired } from './tired.js';
import { LEAVE, Session, cabPoint, toCab, turning } from './session.js';
import { HostTogether } from './together.js';

const SNAP_MS = 1000 / 15;
const PLAIN = ['keyInserted', 'ignition', 'engineOn', 'handbrake', 'gear', 'headlights', 'cabinLight', 'indicator', 'wipers', 'radioOn', 'radioStation', 'meterOn', 'vacantLamp', 'horn', 'glovebox', 'visor', 'locked'];
const KEEP = 700;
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
    this.mine = new Set(); // lines that only the driver hears (together.js, whisper)
    this.together = new HostTogether(this);
    this.setup();
    const t = g.taxi, link = this.link;
    const garage = g.world.landmarks.garage;
    placeTaxi('main', mainS(garage.pos) + 14, 0);
    g.actions.seatInTaxi();
    t.setControlsEnabled(true);
    this.puppet = makePuppet(CAST.nat.appearance, false);
    this.work = g.player.work = new Work(g.player);
    this.seat(this.puppet, g.player);
    this.tired = new Tired(this);
    this._values();
    this.pass.onSip = (kind) => this.tired.eat(kind);
    this.pass.onHome = () => link.send({ t: 'does', a: 'back' });
    g.dialogue.setSpeaker('nat', { nameTH: CAST.nat.nameTH, nameEN: CAST.nat.nameEN, voice: CAST.nat.voice, humanoid: this.puppet.humanoid, object: this.puppet.root });
    this.onFrame(() => this._take(), 4);
    this.onFrame((dt) => (this._himself(dt), this._friendWork(dt)), 8);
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
      if (LINES[line.id] !== line || this.mine.delete(line)) return;
      this.asking = line.choice ? line.id : -1;
      link.send({ t: line.choice ? 'ask' : 'line', n: line.id });
    });
    this.onBus('dialogue:choice', ({ key }) => {
      const c = LINES[this.asking]?.choice;
      if (c) link.send({ t: 'pick', n: this.asking, k: Math.max(0, c.options.findIndex((o) => o.key === key)) });
      this.asking = -1;
    });
    this.onBus('taxi:collision', ({ speed, impulse, point, rail, solid }) => link.send({ t: 'hit', s: speed, i: impulse, p: toCab(point), r: rail, d: solid }));
    this.sent = {};
    this.acted = {};
    this.at = 0;
    this.onFrame((dt) => this._fall(dt), 36);
    this.onFrame(() => this._tell(), 60);
    this.onFrame((dt) => watchPapers(this, dt), 61);
    // ---- what comes in
    link.onMessage = (m, id) => this._hear(m, id);
    link.onLost = (how) => this._lost(how);
    this.hints([{ th: 'กระดาษครึ่งของคุณ', keys: ['paper'] }]);
    this._welcome(); // the friend at his menu may come in; his next hello is from the seat
    this.after(2.5, () => !this.ready && !this.gone && this.note('รอนัทขึ้นรถ', [LEAVE], 40));
    this.run().catch((e) => this.active && console.error('[coop] ride', e));
  }

  /** What the friend is doing right now, for the chapter (kept up by _hear and the puppet). */
  _values() {
    const S = this, P = this.puppet, now = () => performance.now();
    this.did = { wipe: -1e9, shake: -1e9, pray: -1e9 };
    this.friend = {
      get torch() { return S.torch.on; },
      get torchAim() { return { yaw: P.at.yaw, pitch: P.at.pitch }; },
      get torchAhead() { return S.torch.on && Math.abs(P.at.yaw + 0.1) < 0.45 && Math.abs(P.at.pitch) < 0.3; },
      get wiping() { return now() - S.did.wipe < 400; },
      get praying() { return now() - S.did.pray < KEEP; },
      get wakeShake() { return clamp(1 - (now() - S.did.shake) / 900, 0, 1); },
      get coffee() { return S.pass.now?.kind === 'coffee' ? (S.pass.now.taken ? 'given' : 'held') : 'none'; },
    };
    this.driver = { get energy() { return S.tired.value; }, get eyes() { return S.tired.lid; } };
  }
  /** Energy down by x (0..1); below zero he feels better. */
  tire(x) { this.tired.tire(x); }
  /** He falls asleep at the wheel until the friend shakes him awake -> { woken }. Never fatal. */
  sleep(o) { return this.tired.sleep(o); }

  /** What the friend holds out is his with one key (looking at it or not: his eyes belong on the road). */
  _take() {
    const kind = !this.together.now && !g.ui.modalOpen && this.pass.offered;
    if (kind !== this._offer) {
      this._offer = kind;
      g.ui.hint(kind ? { th: kind === 'coffee' ? 'รับกาแฟ' : 'หยิบขนม', keys: ['interact'], duration: 0, force: true } : null);
    }
    if (!kind || !input.pressed('interact')) return;
    input.consume('interact');
    if (this.pass.take()) this.link.send({ t: 'does', a: 'take' });
  }
  /** Praying and shaking last as long as his game keeps saying so. */
  _friendWork(dt) {
    const w = this.puppet.work, t = performance.now();
    if (!this.together.now) {
      w.pray(t - this.did.pray < KEEP);
      w.shake(t - this.did.shake < KEEP ? g.player : null);
    }
    if (this.friend.wakeShake > 0 && w.H.R.k >= 1) this.tired.shake(dt);
  }

  dispose() {
    if (this.active) this.tired?.dispose();
    super.dispose();
    delete g.player?.work;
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
      t: 'snap', n: round(g.engine.time * 1000, 10), w: round(now, 10), p: [r(p.pos.x), r(p.pos.z)], y: r(p.yaw), v: [r(p.v), r(p.yawRate)], u: [r(u.pitch), r(u.roll), r(u.heave)],
      e: [Math.round(p.rpm), r(p.engineLoad), r(p.input.brake), r(p.input.steer), r(p.wheelAngle)],
      l: [r(rig.yaw), r(rig.pitch), r(rig.leanOffset.x / rig.leanAmount.side)], h: r(g.clock.hour), f: [r(this.tired.value), r(this.tired.lid)],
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
    this.link.send({ t: 'welcome', s: this.sent, r: this.scene, i: this.rideIndex, h: g.clock.hour, m: [c.trueFare || 0, c.fareDist || 0, c.fareWait || 0] });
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
      const back = this.gone;
      this.gone = this.alone = false;
      if (back && !this.wasBack && !g.dialogue.busy) {
        this.wasBack = true;
        this.after(2, () => !g.dialogue.busy && this.say('back'));
      }
      this.ready = true;
      this.hold(null);
      this.together.resume();
      if (back) this.onBack?.();
      if (g.engine.paused) this.onPause(true); // (the driver is in the pause menu)
      return;
    }
    // (he was silent too long and is back without having left: let him say hello again)
    if (id !== this.link.partner) return this.link.partner ? undefined : this.link.send({ t: 'again' }, id);
    const t = g.taxi;
    switch (m.t) {
      case 'look': return this.puppet.aim(m.l);
      case 'sign': return this.puppet.sign(m.g);
      case 'wipe': {
        const p = cabPoint([Math.min(-0.5, m.p[0]), m.p[1], m.p[2]]); // only his own side
        this.did.wipe = performance.now();
        t.glass.wipeAt(p, 0.065, 0.8);
        this.puppet.wipe(p);
        return;
      }
      case 'sug': return this._suggested(m);
      case 'held': case 'chose': case 'done': return this.together.hear(m);
      case 'act': {
        const now = performance.now();
        if (g.engine.paused || now - (this.acted[m.c] || 0) < 120) return;
        this.acted[m.c] = now;
        if (m.c === 'torch') return this.torch.set(m.v);
        const v = m.c === 'window' ? { window: 'fl', amount: m.v } : m.v;
        this.puppet.reach(t.controls.reachTarget(m.c, v), { control: m.c, live: m.c === 'window' ? turning : null });
        return void (m.c === 'lock' ? setLock(m.v) : t.setControl(m.c, v, { reach: false }));
      }
      case 'work': {
        if (g.engine.paused) return;
        if (m.a === 'pray' || m.a === 'shake') this.did[m.a] = m.on ? performance.now() : -1e9;
        else if (m.a === 'back') this.pass.back();
        else if (this.pass.ready(m.a) || this.pass.now) this.pass.start(m.a);
        return;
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

  _lost(how) {
    if (!this.active || (how === 'silent' && !this.ready)) return; // (his game is still being built: he will say hello)
    this.gone = true;
    this.puppet.aim([0, 0, 0]);
    this.torch.set(false);
    this.pass.clear();
    this.did.pray = this.did.shake = -1e9;
    const c = this.link.code;
    if (this.alone) return; // (he left while the driver was on his own)
    this.hold(`นัทหลุดไป รอให้กลับมาด้วยรหัสเดิม\n${c.slice(0, 3)} ${c.slice(3)}`, [['ขับต่อคนเดียว', () => this._goOn()], LEAVE]);
  }
  /** On without him: นัท stays in his seat and does what he can. With the code the friend can come back at any time. */
  _goOn() {
    this.alone = this.ready = true;
    this.hold(null);
  }
  /** What นัท does by himself: looks about, holds out something when the driver tires, shakes him when he sleeps. */
  _himself(dt) {
    if (!this.alone) return;
    const A = (this._own ||= { t: 0, look: [0, -0.05, 0], n: 0 }), T = this.tired, S = T.S, now = performance.now();
    if ((A.t -= dt) <= 0) {
      const r = Math.random();
      A.t = 1.5 + Math.random() * 4;
      A.look = r < 0.2 ? [-1.1 - Math.random() * 0.3, -0.05, 0] : r < 0.35 ? [0.9 + Math.random() * 0.5, -0.05, 0] : [(Math.random() - 0.5) * 0.35, -0.06, 0];
    }
    const nod = S?.act?.kind === 'nod' ? S.act.t : 0, out = (T.deep?.t || 0) > 3.4 || nod > 1.3;
    this.puppet.aim(out ? [-1.35, -0.1, 0] : A.look);
    if (out) this.did.shake = now;
    else if (T.value < 0.42 && !this.together.now && !g.dialogue.busy && (A.n += dt) > 8) {
      A.n = 0;
      const kind = this.pass.ready('coffee') ? 'coffee' : 'chips';
      if (this.pass.ready(kind)) this.pass.start(kind);
    }
  }

  // ------------------------------------------------------------------ the ride
  say(block) {
    return g.dialogue.play(BLOCKS[block]);
  }
  /** Say it when nobody is talking. */
  later(block) {
    return g.dialogue.enqueue(BLOCKS[block]);
  }

  /** A block for one of the two: 'driver' | 'friend'. */
  whisper(to, block) {
    return this.together.whisper(to, block);
  }
  /** BOTHS[id]: each holds his own key -> { ok, driver, friend }. */
  both(id) {
    return this.together.both(id);
  }
  /** PICKS[id]: each chooses unseen -> { driver, friend } (null: nothing chosen). */
  pick(id) {
    return this.together.pick(id);
  }
  /** EVENTS[name](session, v) on one side or on both. */
  ev(name, v = 0, to = 'both') {
    if (!Object.hasOwn(EVENTS, name)) return console.warn('[coop] ev: unknown', name), Promise.resolve();
    if (to !== 'driver') this.link.send({ t: 'ev', e: name, v });
    return to !== 'friend' ? this.event(name, v) : Promise.resolve();
  }
  /** RIDES[i] on both sides: new customer, new halves of the paper. Resolves when he can be shown. */
  nextRide(i) {
    this.link.send({ t: 'ride', i });
    return this.setRide(i);
  }

  /** The night itself: chapter/director.js. */
  async run() {
    await this.warm;
    return this.active && runChapter(this);
  }

  /** Over the edge or off the bridge: a moment of black, and the car stands on the road again. Never the end. */
  _fall(dt) {
    const t = g.taxi, sim = t.physicsSim;
    if (!(dt > 0) || !t.controlsEnabled || this._saving) return void (this._down = 0);
    const pr = (this._pr = g.world.road.project(sim.pos, sim.roadRef?.id ?? null, this._pr));
    const off = pr && Math.abs(pr.lateral) > pr.width / 2 + 0.3 && pr.y + 0.03 - t.root.position.y > 3.5;
    this._down = off ? (this._down || 0) + dt : 0;
    if (this._down < 0.6) return;
    this._saving = true;
    this._foldBack(6).finally(() => (this._saving = false));
  }

  /** The road folds: back by some metres on the same road, or to a place on the main road. */
  async _foldBack(back, mainAt = null) {
    this.link.send({ t: 'fold' });
    if (mainAt === null) return foldBack(back);
    return this.fold(() => placeTaxi('main', mainAt, 30));
  }
}
