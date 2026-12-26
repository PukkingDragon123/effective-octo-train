// Direct face controls on top of the expression system, for animation code and scares:
//   h.face.blink(0.2)           one blink; speed 1 = natural, 0.2 = slow and heavy
//   h.face.lids(0.4 | null)     hold the lids this far closed (null gives them back)
//   h.face.jaw(0.3 | null)      open the jaw
//   h.face.lips({ pucker, press, stretch, suck } | null)
//   h.face.viseme('A'|'O'|'E'|'M'|'F'|'U' | null, weight)
//   h.face.chew(rate, amount)   chewing with closed lips (rate per second, 0 stops)
//   h.face.breath(depth)        nostrils and lips with the breath; the chest follows
//   h.face.gaze(yaw, pitch)     eyes alone, radians; the head stays (null gives them back)
// Expression keys (setExpression): pain, tired, held (a stare that never blinks), lateSmile (the mouth smiles
// a second after the eyes stop), jawTremor, next to smile sad fear anger creepy surprise.
import { clamp, damp } from '../../core/math.js';

// jaw, pucker, lowerDown, stretch, press
const VIS = { A: [0.8, 0, 0.35, 0.1, 0], O: [0.5, 0.75, 0, 0, 0], E: [0.32, 0, 0.3, 0.55, 0], M: [0, 0.1, 0, 0, 0.8], F: [0.12, 0, 0, 0.15, 0.45], U: [0.18, 1, 0, 0, 0] };
export const EXTRA_EXPR = { pain: 0, tired: 0, held: 0, lateSmile: 0, jawTremor: 0 };

export class Facial {
  constructor() {
    this.b = 0; this.bd = 0.17; this.lid = null; this.jawV = null; this.lipV = null; this.vis = null; this.visW = 0;
    this.ch = null; this.br = 0; this.eye = null; this.t = Math.random() * 9; this.late = 0; this.lateT = 0;
    this.c = { jaw: 0, pucker: 0, lower: 0, stretch: 0, press: 0, lid: 0 };
  }
  blink(speed = 1) { this.b = 1e-4; this.bd = 0.17 / Math.max(0.05, speed); }
  lids(v) { this.lid = v == null ? null : clamp(v, 0, 1); }
  jaw(v) { this.jawV = v == null ? null : clamp(v, 0, 1.4); }
  lips(o) { this.lipV = o || null; }
  viseme(k, w = 1) { this.vis = k && VIS[k] ? VIS[k] : null; this.visW = w; }
  chew(rate = 1.3, amount = 1) { this.ch = rate > 0 ? { rate, amount, p: this.ch?.p || 0 } : null; }
  breath(depth = 0) { this.br = depth; }
  gaze(yaw, pitch = 0) { this.eye = yaw == null ? null : { yaw, pitch }; }

  /** per frame, before the expression is applied: returns { closed, jaw, smile } to add */
  update(dt, ex) {
    this.t += dt;
    const c = this.c, L = this.lipV || {}, V = this.vis, w = V ? this.visW : 0;
    let chJaw = 0, chSide = 0, chPress = 0;
    if (this.ch) {
      // a chew closes fast, grinds sideways, opens slowly; lips stay shut
      this.ch.p += dt * this.ch.rate * (0.92 + 0.16 * Math.sin(this.t * 0.7));
      const u = this.ch.p % 1;
      chJaw = (u < 0.55 ? Math.sin((u / 0.55) * Math.PI) : 0) * 0.24 * this.ch.amount;
      chSide = Math.sin(this.ch.p * Math.PI * 2) * 0.28 * this.ch.amount;
      chPress = 0.55 * this.ch.amount;
    }
    const breathe = this.br * (0.5 + 0.5 * Math.sin(this.t * 1.9));
    c.jaw = damp(c.jaw, (this.jawV || 0) + (V ? V[0] * w : 0) + breathe * 0.12, 18, dt);
    c.pucker = damp(c.pucker, (L.pucker || 0) + (L.suck || 0) * 0.8 + (V ? V[1] * w : 0), 16, dt);
    c.lower = damp(c.lower, V ? V[2] * w : 0, 16, dt);
    c.stretch = damp(c.stretch, (L.stretch || 0) + (V ? V[3] * w : 0), 16, dt);
    c.press = damp(c.press, (L.press || 0) + (V ? V[4] * w : 0) + chPress, 16, dt);
    c.lid = damp(c.lid, this.lid ?? ex.tired * 0.42 + ex.pain * 0.35, 9, dt);
    let blink = 0;
    if (this.b > 0) {
      this.b += dt;
      const u = this.b / this.bd;
      blink = u < 0.38 ? Math.sin((u / 0.38) * Math.PI / 2) : Math.max(0, 1 - (u - 0.38) / 0.62) ** 1.5;
      if (u >= 1) this.b = 0;
    }
    // the late smile: nothing for a second, then the mouth alone, slowly
    this.lateT = ex.lateSmile > 0.05 ? this.lateT + dt : 0;
    this.late = damp(this.late, this.lateT > 1.1 ? ex.lateSmile : 0, 1.4, dt);
    this.side = chSide;
    this.tremor = ex.jawTremor > 0.01 ? ex.jawTremor * (0.5 + 0.5 * Math.sin(this.t * 61) * Math.sin(this.t * 7.3 + 1)) : 0;
    return { closed: Math.max(blink, c.lid), jaw: chJaw + this.tremor * 0.13 };
  }

  /** after the expression has been written into the morph weights W (MORPH_CHANNELS order) */
  apply(W, ex) {
    const c = this.c, add = (i, v) => { W[i] = clamp(W[i] + v, 0, 1.4); };
    add(11, c.jaw * 0.72);
    add(16, c.pucker + c.press * 0.25);
    add(18, c.lower);
    add(15, c.stretch + ex.pain * 0.5);
    if (c.press > 0.01) { W[11] *= 1 - 0.25 * c.press; W[18] *= 1 - c.press; }
    add(12, this.late * 0.95 + Math.max(0, this.side) * 0.5); add(13, this.late * 0.85 + Math.max(0, -this.side) * 0.5);
    if (this.late > 0.05) { W[4] *= 1 - this.late; W[5] *= 1 - this.late; } // the eyes do not join in
    add(8, ex.pain * 0.8 + ex.tired * 0.25); add(9, ex.pain * 0.8); add(4, ex.pain * 0.8); add(5, ex.pain * 0.8); add(17, ex.pain * 0.4);
    add(14, ex.tired * 0.3 + this.tremor * 0.4);
    if (ex.held > 0) { const h = ex.held; W[2] = Math.max(W[2], 0.28 * h); W[3] = Math.max(W[3], 0.28 * h); }
  }
}
