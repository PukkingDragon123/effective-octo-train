// The driver's car on the friend's screen. His game says 15 times a second where it is; shown is a moment a little in the
// past, always between two things he said, so a late or uneven line never pulls the car about. How far in the past follows
// from the line itself: as long as it takes until the next word has surely come (about 0.1 s at home, 0.3 s on a bad line,
// more when his computer is slow). Times are his clock, ms.
import { clamp, lerp, wrapAngle } from '../core/math.js';

const KEEP = 48; // how many are remembered for judging the line
const FAR = 6; // metres between two words beyond what the speed explains: the road has folded

export class Follow {
  constructor() {
    this.list = [];
    this.wait = [];
    this.at = null; // the moment that is shown, by the time of his game (n: it stands still, or runs slow, when that does)
    this.delay = 110;
    this.pace = 1; // how fast his game's time runs against the clock on the wall (w)
    this.since = 0; // no older word than this (w) counts for the pace
    this.low = [Infinity, Infinity];
    this.lowAt = this.seen = 0;
    this.off = { x: 0, z: 0, yaw: 0 }; // what is left of a wrong guess
    this.out = { x: 0, z: 0, yaw: 0, v: 0, yawRate: 0, u: [0, 0, 0], e: [0, 0, 0, 0, 0], jump: false };
  }
  /** m = a 'snap' message, now = this computer's clock */
  add(m, now) {
    const L = this.list, last = L[L.length - 1], late = now - m.w;
    if (last && m.n <= last.n) return;
    // two clocks and a trip: the quickest one of the last seconds is the steady part
    if (this.fresh) {
      this.fresh = false;
      this.low = [Infinity, Infinity];
      this.lowAt = now;
      this.since = m.w;
      this.seen = 0;
    }
    if (now - this.lowAt > 5000) {
      this.low = [Infinity, this.low[0]];
      this.lowAt = now;
    }
    this.low[0] = Math.min(this.low[0], late);
    if (last && now - this.seen < 150) { // (not when this computer itself had stopped for a moment)
      this.wait.push(now - this.skew - last.w); // so long the word before this one had to last
      if (this.wait.length > KEEP) this.wait.shift();
    }
    L.push(m);
    if (L.length > KEEP) L.shift();
    const f = L.find((x) => x.w >= this.since && m.w - x.w < 1500);
    this.pace += ((m.w - f.w > 300 ? clamp((m.n - f.n) / (m.w - f.w), 0.1, 1.1) : 1) - this.pace) * 0.3;
    if (this.dry) this._melt(); // (he had to be guessed: what is on the screen stays, the difference goes slowly)
  }
  get skew() { return Math.min(this.low[0], this.low[1]); }
  /** His game stood still (a pause): go on from the same place. */
  rest() { this.fresh = true; }

  _melt() {
    const o = this.out, x = o.x, z = o.z, yaw = o.yaw, d = this.off;
    d.x = d.z = d.yaw = 0;
    this.dry = false;
    this._sample(this.at);
    if (this.dry || Math.hypot(x - o.x, z - o.z) > FAR) return;
    d.x = x - o.x;
    d.z = z - o.z;
    d.yaw = wrapAngle(yaw - o.yaw);
  }

  /** The car dt seconds later, in this.out. */
  step(dt, now) {
    const L = this.list, last = L[L.length - 1];
    this.seen = now;
    if (!last) return null;
    if (this.fresh) {
      if (this.at === null) return null;
      this._sample((this.at = Math.min(this.at + dt * 1000 * this.pace, last.n)));
      return this.out;
    }
    const need = clamp(Math.max(90, ...this.wait) + 12, 100, 700);
    // (longer at once in small steps, shorter only slowly: a line that was bad will be again)
    this.delay += clamp(need - this.delay, -20 * dt, 130 * dt);
    // that moment on the wall, by the time of his game
    const w = now - this.skew - this.delay;
    let i = L.length - 1;
    while (i > 0 && L[i].w > w) i--;
    const a = L[i], b = L[i + 1], goal = b && w >= a.w ? lerp(a.n, b.n, (w - a.w) / (b.w - a.w)) : a.n + (w - a.w) * this.pace;
    if (this.at === null || Math.abs(goal - this.at) > 900) this.at = goal;
    else this.at += dt * 1000 * (this.pace + clamp((goal - this.at) / 700, -0.16, 0.16));
    const d = this.off, k = Math.exp(-5 * dt), o = this.out;
    d.x *= k;
    d.z *= k;
    d.yaw *= k;
    this._sample(this.at);
    o.x += d.x;
    o.z += d.z;
    o.yaw = wrapAngle(o.yaw + d.yaw);
    return o;
  }

  _sample(t) {
    const L = this.list, o = this.out;
    let i = L.length - 1;
    while (i > 0 && L[i].n > t) i--;
    const a = L[i], b = L[i + 1];
    o.jump = !!this.from && this.from !== a && a.fold === true;
    this.from = a;
    if (!b || t < a.n) {
      // nothing newer yet: on as he was going, and to a stop if it lasts
      const s = clamp((t - a.n) / 1000, 0, 1.2), w = s < 0.35 ? s : 0.35 + (1 - Math.exp(-(s - 0.35) * 3)) / 3, yaw = a.y + a.v[1] * w * 0.5;
      this.dry = !b && s > 0;
      o.x = a.p[0] - Math.sin(yaw) * a.v[0] * w;
      o.z = a.p[1] - Math.cos(yaw) * a.v[0] * w;
      o.yaw = a.y + a.v[1] * w;
      [o.v, o.yawRate] = a.v;
      for (let j = 0; j < 3; j++) o.u[j] = a.u[j];
      for (let j = 0; j < 5; j++) o.e[j] = a.e[j];
      return;
    }
    const h = (b.n - a.n) / 1000, k = (t - a.n) / (b.n - a.n);
    if (b.fold === undefined) b.fold = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) > FAR + Math.max(Math.abs(a.v[0]), Math.abs(b.v[0])) * h * 1.3;
    this.dry = false;
    if (b.fold) {
      [o.x, o.z] = a.p;
      o.yaw = a.y;
    } else {
      // through both places at both speeds
      const k2 = k * k, k3 = k2 * k, h00 = 2 * k3 - 3 * k2 + 1, h10 = (k3 - 2 * k2 + k) * h, h01 = 1 - h00, h11 = (k3 - k2) * h;
      o.x = h00 * a.p[0] - h10 * Math.sin(a.y) * a.v[0] + h01 * b.p[0] - h11 * Math.sin(b.y) * b.v[0];
      o.z = h00 * a.p[1] - h10 * Math.cos(a.y) * a.v[0] + h01 * b.p[1] - h11 * Math.cos(b.y) * b.v[0];
      o.yaw = a.y + h10 * a.v[1] + h01 * wrapAngle(b.y - a.y) + h11 * b.v[1];
    }
    o.v = lerp(a.v[0], b.v[0], k);
    o.yawRate = lerp(a.v[1], b.v[1], k);
    for (let j = 0; j < 3; j++) o.u[j] = lerp(a.u[j], b.u[j], k);
    for (let j = 0; j < 5; j++) o.e[j] = lerp(a.e[j], b.e[j], k);
  }
}
