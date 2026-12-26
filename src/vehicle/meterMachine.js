// The taxi as a machine: what is in the tank, the sump and the radiator, how hot it runs, and
// what happens when something runs out. Pure logic (no Three.js, no audio): meterCluster.js
// shows it, src/game/economy fills it up and saves it.
//
//   new TaxiMachine(taxi)          taxi.machine
//     .fuel litres · .oil .coolant 0..1 · .tempC
//     .stalled null | 'fuel' | 'oil' | 'heat'   the engine died by itself; canStart() says whether it would catch
//     .step(dt)                    once a frame, while the car lives (autopilot and cinematics included)
//     .drive(dt)                   after the driver's input: sputter, weak pull, stalling
//     .lamps() -> { fuel, oil, temp, battery, handbrake, doors, highbeam, indL, indR }   0..1 each
//     .toJSON() / .load(data)      plain numbers for the save; missing or broken fields keep their default
//   events(name, data) is set by the owner: 'lampOn' 'sputter' 'stall' 'startFail'
export const TANK = 45; // litres
export const FUEL_WARN = 6; // litres: the lamp, a long way before trouble
export const FUEL_SPUTTER = 1.1;
export const OIL_WARN = 0.22;
export const OIL_BAD = 0.08;
export const COOL_WARN = 0.15;
export const HOT = 112; // °C: the red mark
// a night of nine hours is driven in about two: the tank keeps the night's pace, not the clock's
const PACE = 6;
const LITRES_PER_KWH = 0.43; // a tired 1.5 litre petrol engine
const IDLE_LPH = 0.9;
const AMBIENT = 24;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/** what the car has at the start of a night: a third of a tank, oil due soon, coolant fair */
export const NIGHT_START = Object.freeze({ fuel: 15, oil: 0.5, coolant: 0.6 });
const LIMITS = { fuel: [0, TANK], oil: [0, 1], coolant: [0, 1] };

export class TaxiMachine {
  constructor(taxi, { torqueAt } = {}) {
    this.t = taxi;
    this.torqueAt = torqueAt || (() => 90);
    this.events = null;
    this.tempC = AMBIENT;
    this.stalled = null;
    this.power = 1; // 0..1 of the pedal that reaches the engine
    this.wear = true; // false: nothing runs down (intro, tutorial, cinematics)
    this._check = 0; // seconds left of the lamp check
    this._ign = 'off';
    this._cough = 0;
    this._coughT = 4;
    this._badT = 40;
    this._was = {};
    Object.assign(this, NIGHT_START);
  }

  reset() {
    Object.assign(this, NIGHT_START);
    this.stalled = null;
    this.tempC = AMBIENT;
    this._was = {};
  }
  toJSON() {
    const o = {};
    for (const k of Object.keys(LIMITS)) o[k] = Math.round(this[k] * 1000) / 1000;
    return o;
  }
  load(d) {
    for (const [k, [a, b]] of Object.entries(LIMITS)) this[k] = Number.isFinite(d?.[k]) ? clamp(d[k], a, b) : NIGHT_START[k];
    this.stalled = null;
    this._was = {};
    return this;
  }
  /** Pour something in; returns what really went in (the rest did not fit). */
  add(what, amount) {
    const lim = LIMITS[what];
    if (!lim || !(amount > 0)) return 0;
    const before = this[what];
    this[what] = clamp(before + amount, lim[0], lim[1]);
    if (what === 'fuel' && this.stalled === 'fuel' && this.fuel > 0.05) this.stalled = null;
    if (what === 'oil' && this.stalled === 'oil') this.stalled = null;
    return this[what] - before;
  }

  /** Would it catch? Only a dry tank says no: everything else starts again, always. */
  canStart() {
    return this.fuel > 0.02;
  }
  /** The engine was started again (or switched on by a cinematic). */
  started() {
    this.stalled = null;
    this._badT = 45; // it runs for a good while before it can die again
    this._cough = 0;
  }

  step(dt) {
    const t = this.t, s = t.state, ph = t.physicsSim;
    if (!(dt > 0)) return;
    const on = !!s.engineOn, v = Math.abs(ph.v || 0);
    if (on && this.stalled) this.started();
    // the lamp check: every lamp for two seconds when the key goes to ON
    if (s.ignition !== this._ign) {
      if (s.ignition === 'on' && this._ign !== 'start') this._check = 2.2;
      this._ign = s.ignition;
    }
    this._check = Math.max(0, this._check - dt);
    const km = (v * dt) / 1000;
    const damage = t.damage?.level || 0;
    const load = clamp(ph.engineLoad || 0), rpm = ph.rpm || 0;
    // heat: thermostat at 88, more with load, much more without coolant or with a pushed-in radiator; air cools it
    const cool = clamp(this.coolant / 0.3);
    const target = on ? 88 + load * 5 + (1 - cool) * 34 * (0.45 + 0.55 * load) + damage * 10 - clamp(v / 25) * 3 : AMBIENT;
    this.tempC = damp(this.tempC, target, on ? (this.tempC < 80 ? 0.022 : 0.03) : 0.004, dt);
    if (on && this.wear) {
      const kw = (this.torqueAt(rpm) * load * rpm * 2 * Math.PI) / 60000;
      this.lph = IDLE_LPH * (0.6 + rpm / 2000) + kw * LITRES_PER_KWH;
      this.fuel = Math.max(0, this.fuel - (this.lph / 3600) * dt * PACE);
      // burning oil: a little every kilometre, more when it is thrashed
      this.oil = Math.max(0, this.oil - km * (0.0042 + 0.006 * load) - dt * 0.0000045 * (rpm / 1000));
      // the radiator weeps; a hit makes it leak
      this.coolant = Math.max(0, this.coolant - km * 0.0038 - dt * 0.00035 * damage - (this.tempC > HOT ? dt * 0.0008 : 0));
    }
    this._edges();
  }

  /** Between the driver's foot and the engine. */
  drive(dt) {
    const t = this.t, s = t.state, ph = t.physicsSim;
    this.power = 1;
    if (!s.engineOn || !(dt > 0)) return;
    const kmh = Math.abs(ph.v || 0) * 3.6;
    // running dry: the pick-up sucks air, more often the less there is; in the end it dies and rolls out
    const dry = clamp((FUEL_SPUTTER - this.fuel) / FUEL_SPUTTER);
    const thick = clamp((OIL_BAD - this.oil) / OIL_BAD);
    const hot = clamp((this.tempC - HOT) / 12);
    const sick = Math.max(dry, thick * 0.7, hot * 0.7);
    if (sick > 0) {
      this._coughT -= dt;
      if (this._coughT <= 0) {
        this._cough = 0.25 + 0.55 * sick;
        this._coughT = 7 - 5.2 * sick + (this._seed = ((this._seed || 7) * 73 + 11) % 97) / 40;
        this.events?.('sputter', { why: dry >= thick && dry >= hot ? 'fuel' : thick >= hot ? 'oil' : 'heat', k: sick });
      }
    }
    if (this._cough > 0) {
      this._cough -= dt;
      this.power = 0.12;
    } else this.power = 1 - 0.25 * thick - 0.3 * hot;
    ph.input.throttle *= this.power;
    if (this.power < 0.5) ph.rpm = Math.max(560, ph.rpm - 2400 * dt);
    if (this.fuel <= 0.02) return this.stall('fuel');
    // low oil or boiling: it cuts out, at walking pace or a standstill only, never at speed in a bend
    if ((thick > 0.25 || hot > 0.6) && kmh < 14) {
      this._badT -= dt;
      if (this._badT <= 0) this.stall(thick > 0.25 ? 'oil' : 'heat');
    }
  }

  stall(why) {
    const s = this.t.state;
    if (!s.engineOn) return;
    this.stalled = why;
    s.engineOn = false;
    this._badT = 45;
    this.events?.('stall', { why });
  }

  /** 0..1 on the dial: C a little above the stop, the middle when warm, the red from HOT up. */
  tempDial() {
    const c = this.tempC;
    if (c < 60) return clamp(((c - 30) / 30) * 0.12);
    if (c < 95) return 0.12 + ((c - 60) / 35) * 0.4;
    return clamp(0.52 + ((c - 95) / (HOT - 95)) * 0.28, 0, 1.03);
  }
  fuelDial() {
    return clamp(this.fuel / TANK);
  }
  lamps() {
    const s = this.t.state, d = s.doors || {};
    const power = s.ignition !== 'off' || s.engineOn;
    if (!power) return { fuel: 0, oil: 0, temp: 0, battery: 0, handbrake: 0, doors: 0, highbeam: 0, indL: 0, indR: 0 };
    const chk = this._check > 0 ? 1 : 0, run = !!s.engineOn;
    const ajar = ['fl', 'fr', 'rl', 'rr', 'trunk', 'hood'].some((k) => (d[k] || 0) > 0.03);
    return {
      fuel: chk || (this.fuel < FUEL_WARN ? 1 : 0),
      oil: chk || (!run ? 1 : this.oil < OIL_WARN ? 1 : 0),
      temp: chk || (this.tempC > HOT - 2 || this.coolant < COOL_WARN ? 1 : 0),
      battery: chk || (!run ? 1 : 0),
      handbrake: chk || (s.handbrake ? 1 : 0),
      doors: chk || (ajar ? 1 : 0),
      highbeam: s.headlights === 'high' ? 1 : 0,
      indL: s.indicator === 'left' || s.indicator === 'hazard' ? 1 : 0,
      indR: s.indicator === 'right' || s.indicator === 'hazard' ? 1 : 0,
    };
  }
  _edges() {
    if (!this.t.state.engineOn || this._check > 0) return;
    const now = { fuel: this.fuel < FUEL_WARN, oil: this.oil < OIL_WARN, temp: this.tempC > HOT - 2 || this.coolant < COOL_WARN };
    for (const k in now) {
      if (now[k] && !this._was[k]) this.events?.('lampOn', { lamp: k });
      this._was[k] = now[k];
    }
  }
}
