// How the old 110 cc step-through rides: steering that leans before it turns, an engine with four gears, brakes with a
// nose dive, a rear wheel that slides and catches itself, springs, and a hand on the shoulder for beginners.
// Pure numbers, no scene objects: Motorcycle.js feeds it once a frame and draws the result.
//
// Signs: k (curvature, 1/m), lean and slip are + to the RIGHT; yawRate is + to the LEFT like every yaw in the game.
import { clamp, damp, lerp, smoothstep } from '../core/math.js';

const G = 9.81, BASE = 1.2; // wheelbase
export const RIDE = {
  vMax: 14.5, accel: 4.6, brake: 7.0, rearBrake: 3.6, back: -0.95,
  latMax: 4.3, // m/s² sideways the rider asks for at full steering: a bend, never a fall
  tightest: 0.46, // 1/m at walking pace (the bars against the stop)
  leanMax: 0.6,
};
const PER_MS = [0, 1360, 800, 567, 425]; // engine rpm per m/s in each gear
const IDLE = 1450;

/** the road's own bumps: soft, always the same at the same place (m, at distance s) */
const bump = (s) => Math.sin(s * 1.31) * 0.3 + Math.sin(s * 2.87 + 1.3) * 0.32 + Math.sin(s * 5.3 + 4.1) * 0.24 + Math.sin(s * 9.7 + 0.7) * 0.14;

export class BikeRide {
  constructor() {
    this.in = { thr: 0, brk: 0, steer: 0, back: 0 };
    this.reset();
  }
  reset() {
    this.in.thr = this.in.brk = this.in.steer = this.in.back = 0;
    this.v = 0; this.acc = 0; this.k = 0; this.kT = 0; this.lean = 0; this.leanV = 0; this.yawRate = 0; this.bars = 0;
    this.slip = 0; this.slipV = 0; this.slipT = 0;
    this.gear = 1; this.rpm = IDLE; this.shiftT = 0; this.since = 1; this.up = 0;
    this.dist = 0; this.f = 0; this.fV = 0; this.r = 0; this.rV = 0; this.slope = 0;
    this.stand = 1; this.paddle = 0; this.t = 0;
    this.throttle = 0; this.brake = 0; this.shift = 0; this.skid = 0;
  }

  /** what the player asks for: keys ramp in and out, a pad stays as fine as it is */
  controls(dt, thr, brk, steer, rear) {
    const I = this.in, ap = (a, b, r) => a + clamp(b - a, -r * dt, r * dt);
    I.thr = ap(I.thr, thr, thr > I.thr ? 2.6 : 5);
    I.brk = ap(I.brk, brk, brk > I.brk ? 4.5 : 7);
    const home = Math.abs(steer) < Math.abs(I.steer) || steer * I.steer < 0;
    I.steer = ap(I.steer, steer, home ? 6 : 4.2);
    // stopped: hold the brake a moment and he walks the bike backwards
    I.back = brk > 0.4 && thr < 0.05 && (this.v < 0.3 || I.back > 0.35) ? I.back + dt : 0;
    this.rear = rear ? 1 : 0;
    return this;
  }

  /** the curvature the rider wants. road: { k: its curvature, psi: heading off the road (+ right), e: lateral, half: half its width } or null */
  steer(road) {
    const s = this.in.steer, a = Math.abs(s), v = Math.max(0, this.v), shape = Math.sign(s) * (0.45 * a + 0.55 * a * a);
    const most = Math.min(RIDE.tightest, RIDE.latMax / Math.max(1, v * v));
    const own = shape * most;
    let k = 0;
    if (road && this.v > 1.5) {
      // the hand on the shoulder: only while he rides along the road, and the less the more he steers himself
      const along = 1 - smoothstep(0.4, 0.8, Math.abs(road.psi)), alone = 1 - smoothstep(0.05, 0.7, a), ramp = smoothstep(1.5, 5, v);
      k += along * ramp * (road.k * (0.3 + 0.4 * alone) + (alone * -road.psi * 0.9) / Math.max(3, v));
      // about to run off the edge: it leans back in, gently at first
      const T = 1.05, half = road.half - 0.55, ahead = road.e + v * Math.sin(road.psi) * T + 0.5 * (this.k - road.k) * v * v * T * T * 0.5, side = Math.sign(ahead);
      const over = Math.abs(ahead) - half;
      if (over > 0 && Math.abs(road.e) < half + 4) {
        const fights = s * side > 0 ? 1 - 0.3 * smoothstep(0.6, 1, a) : 1;
        k -= (side * along * ramp * fights * Math.min(3, over * 2.4)) / Math.max(9, v * v);
      }
    }
    // the help never throws him about: it can only lean the bike so far
    const soft = 3.4 / Math.max(9, v * v), hard = Math.min(RIDE.tightest, (RIDE.latMax * 1.25) / Math.max(1, v * v));
    this.kT = clamp(own + clamp(k, -soft, soft), -hard, hard);
  }

  step(dt, { rough = 0, engine = true, slope = 0, throttle = null, brake = null, hold = false } = {}) {
    this.t += dt;
    const I = this.in, back = I.back > 0.35;
    const thr = throttle ?? Math.pow(I.thr, 1.35), brk = back ? 0 : brake ?? Math.pow(I.brk, 1.25), rear = this.rear && !hold ? 1 : 0;
    this.throttle = thr;
    this.brake = back ? 0 : Math.max(brk, rear * 0.15);
    // ---- along the road
    const v0 = this.v, cut = this.shiftT > 0 ? 0.12 : 1, g = this.gear;
    let a = engine ? thr * RIDE.accel * cut * clamp(1 - Math.pow(Math.max(0, this.v) / RIDE.vMax, 1.7), 0, 1) : 0;
    a -= this.v * Math.abs(this.v) * 0.0024 + Math.sign(this.v) * 0.18;
    if (engine && thr < 0.08 && this.v > 1) a -= (1 - thr / 0.08) * (0.35 + 0.075 * this.v) * lerp(1.35, 0.85, (g - 1) / 3); // the engine holds it back
    this.v += a * dt;
    if (!hold) {
      const dB = (brk * RIDE.brake + rear * RIDE.rearBrake + (Math.abs(this.v) < 0.4 && thr < 0.05 ? 1.2 : 0)) * dt;
      if (back) {
        // one foot after the other
        this.paddle += dt * 4.2;
        this.v = Math.max(-1.3, damp(this.v, RIDE.back * (0.72 + 0.28 * Math.sin(this.paddle * 2)), 4, dt));
      } else this.v = Math.abs(this.v) <= dB ? 0 : this.v - Math.sign(this.v) * dB;
    }
    this.acc = damp(this.acc, dt > 0 ? clamp((this.v - v0) / dt, -9, 6) : 0, 9, dt);
    const v = this.v, speed = Math.abs(v);
    this.dist += v * dt;

    // ---- into the bend: he presses the bars the other way for a moment, the bike leans, and the lean turns it
    const fast = smoothstep(1.6, 4.5, speed), want = clamp(Math.atan((this.kT * v * v) / G), -RIDE.leanMax, RIDE.leanMax);
    const w = 6.6;
    this.leanV += ((want * fast - this.lean) * w * w - this.leanV * 1.9 * w) * dt;
    this.lean += this.leanV * dt;
    this.kSlow = damp(this.kSlow ?? 0, this.kT, 6, dt);
    this.k = lerp(this.kSlow, clamp((Math.tan(this.lean) * G) / Math.max(4, v * v), -RIDE.tightest, RIDE.tightest), fast);
    this.yawRate = -this.k * v;

    // ---- the back wheel: steps out under the foot brake in a bend, comes home by itself (a spring, damped)
    const out = rear * smoothstep(3, 8, speed) * (0.07 + 0.42 * Math.abs(this.lean)) + smoothstep(0.82, 1, brk) * smoothstep(7, 11, speed) * 0.035;
    if (rear || brk > 0.8) { if (Math.abs(this.lean) > 0.05) this.side = Math.sign(this.lean); } else if (Math.abs(this.slip) < 0.01) this.side = 1;
    this.slipT = damp(this.slipT, out * (this.side ?? 1), 9, dt);
    this.slipV += ((this.slipT - this.slip) * 49 - this.slipV * 8.6) * dt;
    this.slip = clamp(this.slip + this.slipV * dt, -0.32, 0.32);
    this.skid = Math.abs(this.slip) * smoothstep(2, 6, speed);
    if (this.skid > 0.02) this.v -= Math.sign(v) * Math.min(speed, this.skid * 4 * dt);

    // ---- standing: a foot goes down, the bike rests on that side; walking pace: small corrections with the bars
    this.stand = damp(this.stand, speed < 0.75 && !(thr > 0.1 && v >= 0) ? 1 : 0, speed < 0.75 ? 7 : 9, dt);
    const wob = smoothstep(0.35, 1.2, speed) * (1 - smoothstep(2, 4, speed)) * (1 - this.stand);
    this.rest = this.stand * -0.055 + wob * 0.014 * Math.sin(this.t * 2.3);
    const counter = clamp(this.leanV * 0.055, -0.09, 0.09) * fast;
    this.bars = damp(this.bars, -Math.atan(BASE * this.k) + counter + this.slip * 0.75 + wob * 0.045 * Math.sin(this.t * 2.3 + 1.1), 18, dt);

    // ---- gears by themselves, with the clutch in for a moment
    this.since += dt;
    this.shiftT = Math.max(0, this.shiftT - dt);
    const turn = speed * PER_MS[this.gear];
    if (this.since > 0.7) {
      if (this.gear < 4 && turn > 4300 + thr * 2500) this._shift(1);
      else if (this.gear > 1 && turn < 2350 + thr * 900 && speed * PER_MS[this.gear - 1] < 6600) this._shift(-1);
    }
    this.shift = this.shiftT > 0 ? Math.sin((1 - this.shiftT / 0.2) * Math.PI) : 0;
    const slipping = IDLE + thr * 2300 * (1 - smoothstep(0, 4.2, speed));
    const rpmT = !engine ? 0 : this.shiftT > 0 ? Math.max(IDLE, speed * PER_MS[this.gear]) + (this.up > 0 ? 0 : 350) : Math.max(slipping, speed * PER_MS[this.gear]);
    this.rpm = damp(this.rpm, rpmT, this.shiftT > 0 ? 16 : rpmT > this.rpm ? 11 : 7, dt);

    // ---- springs: dive on the brakes, squat on the gas, every wheel over the same bump one after the other
    const amp = (0.0045 + rough * 0.009) * smoothstep(0.4, 6, speed), fT = clamp(-this.acc / 7, -0.35, 1) * 0.046 + bump(this.dist + 0.62) * amp, rT = clamp(this.acc / 6, -1, 1) * 0.024 + bump(this.dist - 0.58) * amp + this.lean * this.lean * 0.05;
    for (let n = dt > 0.02 ? 2 : 1, h = dt / n, i = 0; i < n; i++) {
      this.fV += ((fT - this.f) * 210 - this.fV * 13) * h;
      this.f = clamp(this.f + this.fV * h, -0.03, 0.065);
      this.rV += ((rT - this.r) * 260 - this.rV * 15) * h;
      this.r = clamp(this.r + this.rV * h, -0.03, 0.055);
    }
    this.slope = damp(this.slope, slope, 9, dt);
  }
  _shift(d) { this.gear += d; this.up = d; this.shiftT = 0.2; this.since = 0; }

  /** moved along a set path (parking): the rest follows from how far it went */
  carried(dt, dist, turned) {
    this.v = damp(this.v, dist / dt, 14, dt);
    const v = Math.max(0.6, this.v);
    this.kT = clamp(-turned / dt / v, -RIDE.tightest, RIDE.tightest);
  }
}
