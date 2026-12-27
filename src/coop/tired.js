// The driver's tiredness on a two-player night (runs in the driver's game). The eyes, yawns, nods and the slim bar are the
// solo game's own (game/stamina); what differs: the friend's coffee, crisps and hands are the cure, nobody ever blacks out.
//   tired.value 0..1   tired.lid 0..1 (eyelids)   tire(x)   eat(kind)   shake(dt) his shoulder is being shaken
//   await tired.sleep({ secs }) -> { woken }      he falls asleep for good, until the friend wakes him or the time is up
import { g } from '../game/context.js';
import { input } from '../core/Input.js';
import { clamp, damp, smoothstep } from '../core/math.js';
import { eyelids } from '../ui/Eyelids.js';

const NIGHT = 60 * 15; // seconds at the wheel from fresh to nodding off
const WAKE = 1.15; // seconds of shaking
const sfx = (id, o) => g.audio?.play?.(id, o);

export class Tired {
  constructor(host) {
    this.s = host;
    this.deep = null;
    this.shaken = 0;
    const S = (this.S = g.stamina);
    if (!S) return;
    this.calm();
    S.seen.fill(0);
    S.stage = S.nods = S.rush = S.crash = S.crashT = 0;
    S.next = 20;
    S.update = (dt) => this.update(dt);
    // the friend sees the yawn and the slap as well
    for (const [f, a] of [['_handToMouth', 'yawn'], ['_slap', 'slap']]) {
      S[f] = () => {
        host.link.send({ t: 'does', a });
        Object.getPrototypeOf(S)[f].call(S);
      };
    }
  }
  dispose() {
    const S = this.S;
    if (!S) return;
    for (const f of ['update', '_handToMouth', '_slap']) delete S[f];
    this.deep?.end(false);
    this.calm();
  }
  calm() {
    const S = this.S;
    S.act = null;
    S._wander = 0;
    S._head(0, 9);
    S._mix(0);
    S.lid = S.dbl = eyelids.close = eyelids.double = 0;
  }
  get value() { return this.S?.value ?? 1; }
  get lid() { return clamp(this.S?.lid ?? 0, 0, 1); }
  get asleep() { return !!this.deep; }

  tire(x) {
    const S = this.S;
    if (!S) return;
    S.value = Math.max(0.02, S.value - x);
    if (x < 0) S.ateT = 6; // (the bar shows it)
  }
  eat(kind) {
    if (kind === 'coffee') this.S?.coffee(0.28);
    this.S?.feed(kind === 'coffee' ? 0.03 : 0.055);
  }
  /** Called while the friend's hand is on his shoulder. */
  shake(dt) {
    const S = this.S;
    if (!S) return;
    this.shaken += dt;
    this._felt = 0.25;
    if (this.deep || this.shaken < 0.45) return;
    if (S.act?.kind === 'nod' && !S.act.done) {
      S.act.done = true;
      S.value += 0.05;
      sfx('breath', { volume: 0.4, rate: 1.7 });
    }
  }

  update(dt) {
    const S = this.S;
    if (!(dt > 0) || g.engine.paused) return;
    const drive = this.s.scene !== 'end' && !g.cameraRig.inCinematic;
    S._bar(dt, drive, true);
    this._felt = Math.max(0, (this._felt || 0) - dt);
    if (!this._felt) this.shaken = Math.max(0, this.shaken - dt * 0.8);
    else {
      if ((this._thud = (this._thud || 0) - dt) <= 0) {
        this._thud = 0.3;
        g.cameraRig.shake(0.16);
        sfx('seat_creak', { volume: 0.5, rate: 1.25 + Math.random() * 0.2 });
      }
    }
    if (this.deep) return this._deep(dt);
    if (drive && this.s.ready) this._tire(dt);
    S._stage(dt, drive);
    S._acts(dt, drive && !this.s.together.now);
    return undefined;
  }

  _tire(dt) {
    const S = this.S, t = g.taxi, s = t.state, first = this.s.rideIndex === 0;
    let k = 1 / NIGHT;
    if (Math.abs(t.speedKmh) < 4) k *= 0.4;
    if (g.dialogue?.busy) k *= 0.55;
    if (s.radioOn) k *= 0.7;
    if (Math.max(s.windows.fr, s.windows.fl) > 0.25) k *= 0.8;
    S.max = Math.max(0.7, S.max - k * 0.3 * dt);
    if (S.crashT > 0) { // the coffee wears off
      const d = Math.min(dt, S.crashT);
      S.value -= (S.crash * d) / S.crashT;
      S.crash -= (S.crash * d) / S.crashT;
      S.crashT -= d;
    }
    S.value = Math.max(first ? 0.45 : 0.03, S.value - k * dt); // (he only learns what it is on the first ride)
  }

  sleep({ secs = 9 } = {}) {
    const S = this.S;
    if (!S || this.deep) return Promise.resolve({ woken: true });
    S.act = null;
    S._side = Math.random() < 0.5 ? -1 : 1;
    this.shaken = 0;
    this.s.pass.back(true); // (whatever he was eating)
    return new Promise((res) => {
      const D = (this.deep = { t: 0, secs, breath: 1.5, end: (woken) => {
        if (this.deep !== D) return;
        this.deep = null;
        S._mix(0);
        S._wander = 0;
        S.next = 25;
        S.ateT = 6;
        S.value = Math.max(S.value, woken ? 0.42 : 0.3);
        sfx('breath', { volume: 0.5, rate: 1.7 });
        g.cameraRig.shake(woken ? 0.25 : 0.5);
        res({ woken });
      } });
    });
  }
  /** The lids win; the car goes its own way, never faster than he can still catch. */
  _deep(dt) {
    const S = this.S, D = this.deep, p = g.taxi.physicsSim;
    if (!this.s.active) return D.end(false);
    D.t += dt;
    const k = smoothstep(0, 2.4, D.t), up = clamp(this.shaken / WAKE, 0, 1);
    // twice they come up again; and with every pull at the shoulder a crack of light
    const lid = clamp(0.35 + 0.67 * k + 0.2 * Math.sin(D.t * 5.2) * (1 - k) - up * (0.3 + 0.22 * Math.sin(D.t * 11)), 0, 1.02);
    S._head(0.26 * k * k * (1 - up * 0.7), dt);
    S._eyes(dt, lid, k * (1 - up * 0.5));
    S._mix(0.75 * k * (1 - up));
    if ((D.breath -= dt) <= 0) {
      D.breath = 3.1;
      this.s.link.send({ t: 'does', a: 'breath' });
      sfx('breath', { volume: 0.3, rate: 0.5 });
    }
    if (g.taxi.controlsEnabled && k > 0.5) {
      input.axis.steer = clamp((input.axis.steer || 0) + S._side * 0.2 * smoothstep(12, 40, Math.abs(g.taxi.speedKmh)) * dt * 5, -0.3, 0.3);
      input.axis.throttle = Math.min(input.axis.throttle || 0, 0.25);
      p.v = Math.min(p.v, damp(p.v, 13, 1.2, dt));
    }
    if (this.shaken >= WAKE) D.end(true);
    else if (D.t > D.secs) D.end(false);
    return undefined;
  }
}
