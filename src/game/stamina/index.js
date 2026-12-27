// Tiredness (installs itself on the first game state). One slim bar (ui/Energy.js), and his eyes tell the rest.
//   g.stamina.value 0..max (kept for the night in g.save.flags['night.stamina']), .stage 0..4
//   g.stamina.max 1..0.45 ('night.staminaMax'): what he can hold at all. It shrinks with every minute at the wheel; crisps,
//   water and coffee only fill what is left of it, a bowl of congee gives a part of it back, rest() on top of it all of it.
//   stages: 1 yawns · 2 heavy lids, slow blinks · 3 the head drops, two of everything, the car wanders · 4 blackout
//   Falls with the time at the wheel, faster in the dark, after scares and on later nights; slower while he talks,
//   with the radio on or a window open. Congee helps most, coffee fast but not for long, water a little; the crisps in
//   the cab (snacks.js) always help a bit, so no money is ever a way to be stuck. nap(): a rest at Auntie Lek's table.
//   A nod can be fought: slap his face (interact), wind the window down, turn the radio on.
// Fair: ride 1 never goes past stage 2; a blackout only after every stage has been seen for a while; it never kills
// before night 3 (then only by leaving the road at speed, through the usual checkpoint).
import * as THREE from 'three';
import { g } from '../context.js';
import { wait } from '../util.js';
import { bus } from '../../core/Events.js';
import { input } from '../../core/Input.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { createHumanoid } from '../../characters/index.js';
import { protectedPhase } from '../systems/Fairness.js';
import { eyelids } from '../../ui/Eyelids.js';
import { energy } from '../../ui/Energy.js';
import { teleportAlong } from '../ride/fx.js';

const AT = [0.62, 0.4, 0.2, 0]; // where stage 1, 2, 3 and the blackout begin
const NIGHT = 60 * 14; // seconds at the wheel from fresh to asleep, night 1
const MAX_MIN = 0.45, SHRINK = 0.5; // the most he loses of the bar itself, and how fast next to the filling
const think = (th, en) => g.dialogue?.enqueue?.([{ who: 'player', th, en, tone: 'thought' }]);
// said when a stage begins, another set each night
const TIRED = {
  1: [['หาว… เริ่มง่วงแล้วสิ', "*yawn*... I'm getting sleepy."], ['ปากอ้าไม่หยุดเลย', "I can't stop yawning."], ['คืนนี้ง่วงเร็วกว่าเมื่อวานอีก', "Sleepier than last night, and earlier."]],
  2: [['ตาจะปิดอยู่แล้ว กินอะไรหน่อยดีกว่า', "I can hardly keep my eyes open. I'd better eat something."], ['เส้นถนนมันเริ่มซ้อนกันแล้ว', 'The road lines are starting to double.'], ['ถ้าพ่อเห็นสภาพนี้ โดนดึงกุญแจแน่', "If Dad saw me like this he'd take the keys away."]],
  3: [['ไม่ได้… หลับไม่ได้ จอดก่อน', "No... I can't fall asleep. Pull over."], ['อีกนิดเดียวก็หลับแล้ว ต้องจอด', "Any moment now I'll be gone. I have to stop."], ['ต้น ตื่น… ตื่นสิ', 'Ton, wake up... wake up.']],
};
const sfx = (id, o) => g.audio?.play?.(id, o);

class Stamina {
  constructor() {
    this.lid = 0; this.dbl = 0; // where the eyes are going
    this.seen = [0, 0, 0, 0, 0]; // seconds spent in each stage
    this.stage = 0;
    this.nods = 0;
    this.next = 20;
    this.rush = 0;
    this.act = null; // the yawn, blink, nod or blackout that is running
    this._wander = 0;
    eyelids.install(g.engine);
    g.engine.onUpdate((dt) => this.update(dt), 9); // before the vehicles read the wheel (order 10)
    bus.on('encounter:event', (e) => { if (e?.event === 'encounter:' + e?.id && g.director?.defs?.[e.id]?.kind === 'scare') this.scare(); });
    bus.on('taxi:control', (e) => {
      if (e?.source === 'auto') return;
      if ((e?.control === 'window' && (e.value?.open ?? e.value) > 0.3) || (e?.control === 'radio' && e.value)) this.fight('air', 0.03);
    });
    bus.on('congee:bite', ({ amount }) => { this.max += amount * 0.35; this.bowl = (this.bowl || 0) + amount; this.feed(amount * 0.62); });
    bus.on('congee:sip', ({ kind, amount }) => (kind === 'coffee' ? this.coffee(amount) : this.feed(amount * 0.14)));
    bus.on('chips:bite', () => { if (g.fsm?.is('shift')) this.feed(0.06); });
    bus.on('game:state', () => this.reset());
  }
  get flags() { return (g.save.flags ||= {}); }
  get value() { return this.flags['night.stamina'] ?? 1; }
  set value(v) { this.flags['night.stamina'] = clamp(v, 0, this.max); }
  get max() { return this.flags['night.staminaMax'] ?? 1; }
  set max(v) {
    this.flags['night.staminaMax'] = v = clamp(v, MAX_MIN, 1);
    if (this.value > v) this.value = v;
  }
  get low() { return this.value < AT[1]; }

  feed(k) { this.value += k; this.ateT = 9; }
  /** Eyes shut for a while in a chair: with a bowl in him he is as good as new, without one it helps a part of the way. */
  rest() {
    this.max = (this.bowl || 0) > 0.4 ? 1 : this.max + 0.25;
    this.value = this.max;
    this.bowl = 0;
    this.crashT = 0;
    this.act = null;
    this.nods = 0;
    this.seen.fill(0);
    for (const k of ['night.tired.1', 'night.tired.2', 'night.tired.3']) delete this.flags[k];
    this.ateT = 6;
  }
  _run(d, fn) { return new Promise((res) => { let k = 0; const off = g.engine.onUpdate((dt) => { k += dt; fn(Math.min(1, k / d), dt); if (k >= d) { off(); res(); } }, 9); }); }
  _mix(k) { g.audio?.setBusVolume?.('master', 1 - 0.88 * k); g.audio?.setMuffle?.(k > 0 ? Math.max(0.6, k) : 0); }
  _lids(a) { this.lid = a; eyelids.close = a; }
  /** Head on his arms, eyes shut, `dark()` happens meanwhile (the clock, somebody at the counter); then rest(). */
  async nap(dark) {
    if (this.out) return;
    this.out = true;
    this.act = null;
    this._wander = 0;
    const l0 = this.lid;
    try {
      await this._run(2.4, (k, dt) => { this._lids(l0 + (1.02 - l0) * smoothstep(0, 1, k) * (1 - 0.14 * Math.sin(k * 9) * (1 - k))); this._head(0.3 * k, dt); this._mix(smoothstep(0.1, 1, k)); });
      await dark?.();
      this.rest();
      await this._run(2.6, (k, dt) => { this._lids(1 - smoothstep(0.25, 1, k)); this._head(0, dt); this._mix(1 - smoothstep(0, 0.8, k)); });
    } finally {
      this._mix(0);
      eyelids.double = 0;
      this.out = false;
    }
  }
  /** Works at once, half of it is gone some minutes later. */
  coffee(k) { this.value += k * 0.42; this.crash = (this.crash || 0) + k * 0.24; this.crashT = 210; }
  scare() { this.rush = 45; this.after = (this.after || 0) + 0.05; if (this.act?.kind === 'nod') this.act.done = true; }
  fight(how, gain) {
    const t = g.engine.time;
    if (t - (this._fought?.[how] ?? -99) < 40) return;
    (this._fought ||= {})[how] = t;
    if (this.value < AT[0]) this.value += gain;
    if (this.act?.kind === 'nod') this.act.done = true;
  }

  get driving() { return !!g.actions?.inTaxi && g.fsm?.is('shift') && !g.isDying?.() && !g.cameraRig.inCinematic; }

  update(dt) {
    if (!(dt > 0) || g.engine.paused) return;
    const drive = this.driving, shift = g.fsm?.is('shift');
    this._bar(dt, drive, shift);
    if (!shift || g.isDying?.()) { this._eyes(dt, 0, 0); return; }
    if (drive && !this.out) this._tire(dt);
    if (this.crashT > 0) { const d = Math.min(dt, this.crashT); this.value -= (this.crash * d) / this.crashT; this.crash -= (this.crash * d) / this.crashT; this.crashT -= d; }
    this._stage(dt, drive);
    if (this.out) return; // the blackout runs its own eyes
    this._acts(dt, drive);
  }

  /** The bar: at the wheel on the move, while he eats, or when there is little left. Otherwise nothing on the screen. */
  _bar(dt, drive, shift) {
    this.ateT = Math.max(0, (this.ateT || 0) - dt);
    this.moveT = drive && Math.abs(g.taxi.speedKmh) > 4 ? 5 : Math.max(0, (this.moveT || 0) - dt);
    const on = shift && !g.isDying?.() && !this.out && (g.cameraRig.cineBlend || 0) < 0.5 && (this.moveT > 0 || this.ateT > 0 || this.low);
    energy.set(this.value, this.max, on, this.low);
  }

  _tire(dt) {
    const t = g.taxi, s = t.state, n = Math.min(4, g.save.loops || 0);
    let k = (1 + 0.14 * n) / NIGHT;
    if (s.headlights === 'off' && !s.cabinLight) k *= 1.3;
    if ((g.clock?.hour ?? 22) >= 25 || (g.clock?.hour ?? 22) < 5) k *= 1.2; // the small hours
    if (Math.abs(t.speedKmh) < 4) k *= 0.5;
    if (g.dialogue?.busy) k *= 0.45;
    if (s.radioOn) k *= 0.68;
    if (Math.max(s.windows?.fr ?? 0, s.windows?.fl ?? 0) > 0.25) k *= 0.8;
    this.max = Math.max(protectedPhase() ? 0.82 : MAX_MIN, this.max - (k * SHRINK) * dt); // the bar itself gets shorter
    if (this.rush > 0) { // fright keeps him awake, then costs him
      this.rush -= dt;
      k = 0;
      if (this.rush <= 0) { this.value -= this.after || 0; this.after = 0; }
    }
    let v = this.value - k * dt;
    // every stage has its time before the next one: nobody drops asleep without the warnings
    if (this.seen[1] < 45) v = Math.max(v, AT[1] + 0.001);
    if (this.seen[2] < 45) v = Math.max(v, AT[2] + 0.001);
    if (this.seen[3] < 40 || this.nods < 2) v = Math.max(v, 0.001);
    if (protectedPhase()) v = Math.max(v, AT[2] + 0.06);
    this.value = v;
  }
  _stage(dt, drive) {
    const v = this.value, st = v <= 0 ? 4 : v < AT[2] ? 3 : v < AT[1] ? 2 : v < AT[0] ? 1 : 0;
    if (drive) this.seen[st] += dt;
    if (st !== this.stage) {
      if (st > this.stage && drive) {
        const k = 'night.tired.' + st;
        if (!this.flags[k]) {
          this.flags[k] = true;
          const T = TIRED[st];
          if (T) think(...T[(g.save.loops || 0) % T.length]);
          bus.emit('stamina:stage', { stage: st });
        }
        this.next = Math.min(this.next, 2.5);
      }
      this.stage = st;
    }
  }

  /** One thing at a time: a yawn, a slow blink, a nod. */
  _acts(dt, drive) {
    const st = this.stage, base = st >= 3 ? 0.26 : st === 2 ? 0.17 : 0;
    this.next -= dt;
    if (st >= 4 && drive && this._mayDrop()) { this._blackout(); return; }
    if (!this.act && this.next <= 0 && st > 0 && (drive || st < 3)) {
      const r = Math.random();
      if (st === 1) { this.act = { kind: 'yawn', t: 0, d: 3.4 }; this.next = 40 + r * 30; }
      else if (st === 2) { this.act = r < 0.2 ? { kind: 'yawn', t: 0, d: 3.4 } : { kind: 'blink', t: 0, d: 0.75 + r * 0.7 }; this.next = 4.5 + r * 6; }
      else if (drive && !g.dialogue?._choiceOpen && !g.monster) { this.act = { kind: 'nod', t: 0, d: 3.1, hits: 0, side: r < 0.5 ? -1 : 1 }; this.next = 9 + r * 8; this.nods++; if (this.nods < 4) g.ui?.hint?.({ th: 'กดรัว ๆ ตบหน้าตัวเอง', en: 'Tap fast: slap yourself awake', keys: ['interact'], duration: 3 }); }
    }
    const a = this.act;
    let lid = base, dbl = 0, drop = 0;
    if (a) {
      a.t += dt;
      const k = a.t / a.d;
      if (a.kind === 'yawn') {
        if (a.t - dt === 0 || !a.on) { a.on = true; sfx('breath', { volume: 0.35, rate: 0.52 }); if (drive) this._handToMouth(); }
        lid = Math.max(base, 0.78 * smoothstep(0.12, 0.42, k) * (1 - smoothstep(0.62, 0.95, k)));
        drop = -0.05 * smoothstep(0.1, 0.45, k) * (1 - smoothstep(0.6, 0.95, k)); // the head goes back
      } else if (a.kind === 'blink') lid = Math.max(base, smoothstep(0, 0.3, k) * (1 - smoothstep(0.52, 1, k)) * 1.02);
      else { // nod
        const f = smoothstep(0, 0.55, k);
        lid = base + (0.62 - base + 0.12 * Math.sin(a.t * 5)) * f;
        dbl = f;
        drop = 0.21 * f * f;
        if (input.pressed('interact')) { a.hits++; input.consume?.('interact'); if (a.hits >= 3) { a.done = true; this._slap(); } }
        this._wander = a.side * 0.26 * f * smoothstep(20, 45, Math.abs(g.taxi.speedKmh));
        if (a.done || k >= 1) { // he jerks awake
          if (!a.done) { sfx('breath', { volume: 0.4, rate: 1.7 }); g.cameraRig.shake?.(0.25, 0.3); }
          a.t = a.d;
        }
      }
      if (a.t >= a.d) { this.act = null; this._wander = 0; }
    }
    if (this._wander && drive && g.taxi.controlsEnabled) input.axis.steer = clamp((input.axis.steer || 0) + this._wander * dt * 5, -1, 1); // (the axis eases back by itself)
    this._head(drop, dt);
    this._eyes(dt, lid, dbl);
  }
  _eyes(dt, lid, dbl) {
    this.lid = damp(this.lid, lid, lid > this.lid ? 9 : 7, dt);
    this.dbl = damp(this.dbl, dbl, dbl > this.dbl ? 3 : 7, dt);
    eyelids.close = this.lid < 0.004 ? 0 : this.lid;
    eyelids.double = this.dbl < 0.01 ? 0 : this.dbl;
    eyelids.light = damp(eyelids.light, g.actions?.inTaxi ? 0.3 : 0.55, 2, dt);
  }
  /** The head sinks (or tips back): pitch and height of the view, given back when it is over. */
  _head(drop, dt) {
    const rig = g.cameraRig, was = this._drop || 0, now = damp(was, drop, drop > was ? 3 : 9, dt);
    this._drop = Math.abs(now) < 1e-4 ? 0 : now;
    if (!was && !this._drop) return;
    rig.pitch -= this._drop - was;
    rig.extraOffset.y += -(Math.max(0, this._drop) - Math.max(0, was)) * 0.28;
    rig.roll += (Math.max(0, this._drop) - Math.max(0, was)) * 0.35 * (this.act?.side || this._side || 1);
    if (this.act?.side) this._side = this.act.side;
    if (!this._drop) rig.roll = Math.abs(rig.roll) < 0.02 ? 0 : rig.roll;
  }
  _faceTarget(x, y, z) {
    const o = (this._face ||= new THREE.Object3D());
    if (o.parent !== g.engine.camera) g.engine.camera.add(o);
    if (!g.engine.camera.parent) g.engine.scene.add(g.engine.camera);
    o.position.set(x, y, z);
    return o;
  }
  _handToMouth() { g.player?.reach?.(this._faceTarget(-0.05, -0.17, -0.2), { hand: 'L', duration: 0.6, hold: 1.3, press: false }); }
  _slap() {
    g.player?.reach?.(this._faceTarget(-0.15, -0.1, -0.13), { hand: 'L', duration: 0.16, hold: 0.06 });
    setTimeout(() => { sfx('footstep_wood', { volume: 0.7, rate: 1.9 }); g.cameraRig.shake?.(0.35, 0.22); }, 170);
    this.fight('slap' + (this.nods % 2), 0.035);
  }

  // ------------------------------------------------------------------ blackout
  _mayDrop() {
    return this.driving && !g.monster && !g.dialogue?._choiceOpen && !g.cine?.busy && !protectedPhase() && !g.taxi.autopilotSpec && !g.snacks?.holding && this.nods >= 2;
  }
  async _blackout() {
    if (this.out) return;
    this.out = true;
    this.act = null;
    this._wander = 0;
    bus.emit('stamina:blackout', {});
    const t = g.taxi, empty = !g.ride || g.ride.phase === 'approach', moving = Math.abs(t.speedKmh) > 22, park = !moving || (empty && Math.random() < 0.55);
    const run = (d, fn) => this._run(d, fn), mix = (k) => this._mix(k), lids = (a) => this._lids(a);
    try {
      // the lids win: twice they come up again, then not any more
      const l0 = this.lid;
      await run(2.1, (k, dt) => { lids(clamp(l0 + (1.02 - l0) * smoothstep(0, 1, k) + 0.16 * Math.sin(k * 13) * (1 - k))); eyelids.double = Math.min(1, k * 1.6) * (1 - smoothstep(0.8, 1, k)); this._head(0.24 * k * k, dt); mix(smoothstep(0.2, 1, k)); });
      const night3 = (g.save.loops || 0) >= 2;
      if (park) {
        t.setControlsEnabled(false);
        await run(2.4, (k, dt) => { lids(1); });
        this._parkSomewhere();
        await wait(1.2);
      } else {
        // the car rolls on with nobody at the wheel, nose a few degrees off, never faster than he can catch
        const side = Math.sign(t.physicsSim.lateral || 1);
        t.setControlsEnabled(false);
        await run(1.5, (k, dt) => { lids(1); const p = t.physicsSim; p.v = Math.min(p.v, damp(p.v, 12.5, 1.2, dt)); });
        t.physicsSim.yaw += -side * 0.05;
        t.setControlsEnabled(true);
        sfx('tyres_gravel_roll', { volume: 0.5 });
      }
      // awake
      this.value = 0.3;
      this.seen[3] = this.seen[4] = 0;
      this.nods = 0;
      this.next = 14;
      g.calmUntil = Math.max(g.calmUntil || 0, g.engine.time + 25);
      sfx('breath', { volume: 0.55, rate: 1.6 });
      sfx('heartbeat', { volume: 0.5 });
      const slow = park ? 1.5 : 0.45;
      await run(slow, (k, dt) => { lids(1 - smoothstep(0, 1, k)); eyelids.double = 0.8 * (1 - k); this._head(0, dt * 1.6); mix(1 - k); });
      mix(0);
      if (park) await this._wrong();
      else this._watch(night3);
    } catch (e) {
      console.error('[stamina]', e);
    } finally {
      g.audio?.setBusVolume?.('master', 1);
      g.taxi?.setControlsEnabled(true);
      eyelids.double = 0;
      this.out = false;
    }
  }
  /** Further along, on the shoulder, engine off. He does not remember stopping. */
  _parkSomewhere() {
    const t = g.taxi, r = t.physicsSim.roadRef;
    try {
      const sp = g.world.road.get(r?.id || 'main'), s = Math.min(sp.length - 60, (r?.s ?? 0) + 35 + Math.random() * 30);
      teleportAlong(r?.id || 'main', s, { lateral: -(sp.width ?? 6.2) / 2 - 0.3, keepHeading: false, speed: 0 });
    } catch (e) { console.warn('[stamina] park', e); }
    t.physicsSim.v = 0;
    t.setControl('handbrake', true);
    t.setControl('ignition', 'off');
    this.wrong = Math.random() < 0.5 ? 'door' : 'seat';
    if (g.ride && g.ride.phase !== 'approach') this.wrong = 'door';
    if (this.wrong === 'door') t.setControl('door', { door: 'rl', open: 1 });
    else {
      const h = (this._guest = createHumanoid({ id: 'backseat', sex: 'f', age: 30, height: 1.6, build: 'thin', skinTone: 0.35, hair: { style: 'long', color: '#0c0a09' }, outfit: { type: 'casual', top: '#8a867c', bottom: '#4b4842', shoes: 'none' }, face: { seed: 4471 } }));
      const seat = t.anchors.rearLeftSeat || t.anchors.rearCenterSeat;
      if (seat) { h.sitAt(seat, { pose: 'sitCar', blend: 0.01, instant: true }); h.lookAt(g.engine.camera, { speed: 9 }); h.faceS.closed = 0; } else { h.dispose(); this._guest = null; }
    }
  }
  async _wrong() {
    if (this.wrong === 'door') {
      await think('ผมจอดตรงนี้ตอนไหน… แล้วใครเปิดประตูหลัง', 'When did I stop here... and who opened the back door?');
      return;
    }
    // there for as long as it takes to look twice
    const h = this._guest;
    await wait(1.4);
    if (h) { g.taxi.setCabinOverride?.(0); await wait(0.22); h.dispose(); this._guest = null; g.taxi.setCabinOverride?.(null); }
    await think('เมื่อกี้… มีคนนั่งอยู่ข้างหลัง', 'Just now... someone was sitting behind me.');
  }
  /** A drifting wake-up: off the road at speed is a fright on the first two nights, the end of the ride later. */
  _watch(fatal) {
    let t = 0, hit = false;
    think('เฮ้ย!', 'Hey!');
    const off = g.engine.onUpdate((dt) => {
      t += dt;
      const p = g.taxi.physicsSim;
      if (!hit && (p.wallContact || 0) > 0.35 && Math.abs(g.taxi.speedKmh) > 32) {
        hit = true;
        if (fatal) g.kill?.('offRoad', { vehicle: 'taxi', noLastChance: true, cause: 'asleep' });
        else { p.v *= 0.35; g.cameraRig.shake?.(0.8, 0.5); sfx('thump_roof', { volume: 0.7 }); }
      }
      if (t > 4 || hit || !this.driving) off();
    }, 12);
  }

  reset() {
    if (this.out) return;
    this.act = null;
    this._wander = 0;
    const f = this.flags;
    if (f['night.stamina'] === undefined) { this.seen.fill(0); this.nods = 0; this.bowl = 0; }
    this._guest?.dispose();
    this._guest = null;
  }
}

bus.on('game:state', () => {
  if (g.stamina || !g.engine || !g.save) return;
  g.stamina = new Stamina();
});
