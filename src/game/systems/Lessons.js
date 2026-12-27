// The job, taught by doing it: the meter, the fare, the wallet, the fuel gauge, the wipers, the high beam, the horn, a
// bite while parked, a wai. One at a time, each on the real thing (marker) with one short line and its key, at the moment
// it is really needed; spread over the first two rides (the cursed note comes with the first one he gets). Done once,
// never again (k.lesson.<id>); Enter lets one go, and one that is not picked up leaves by itself.
//   g.lessons.active               id of the lesson on the screen, or null
//   g.lessons.wants(id)            not learnt yet
//   g.lessons.run(id, seconds)     now (Fork.js: the meter off, the wallet); resolves when it is over, either way
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { input } from '../../core/Input.js';
import { GLOBAL_UNIFORMS } from '../../render/index.js';
import { setLessonTarget } from './Objectives.js';
import { hintAt } from './FirstHints.js';

const GAP = 22; // s between two of them
const L = () => g.world.landmarks;
const taxi = () => g.taxi.state;
const kmh = () => Math.abs(g.taxi.speedKmh || 0);
const ride = () => g.save?.rideIndex || 0;
const riding = () => g.ride?.phase === 'riding' && g.ride.passenger?.aboard;
const alone = () => !g.ride?.passenger?.aboard;
const near = (keys, m) => keys.some((k) => L()[k]?.pos && L()[k].pos.distanceTo(g.taxi.root.position) < m);
const anchor = (k) => () => g.taxi.anchors[k];
let gauge = null;
const fuelGauge = () => (gauge ||= g.taxi.root.getObjectByName('gauge_fuel') || g.taxi.parts?.needles?.fuel?.pivot || g.taxi.anchors.steeringWheel);
const pocket = () => g.player?.humanoid?.bones?.hips || g.player?.humanoid?.bones?.pelvis || null;

// when: may it start now · done: it has been done (event of `on`, or polled) · look: seen for a second counts ·
// secs: how long it waits · now: cannot wait for its turn · drop: no longer needed · after: id shown straight after it
const LESSONS = {
  meterOn: { th: 'กดมิเตอร์ เริ่มคิดเงิน', en: 'Start the meter', keys: ['meter'], at: anchor('meter'), when: () => riding() && g.ride.tSeated > 1.5 && !taxi().meterOn, done: () => taxi().meterOn, secs: 26, now: true },
  meterRead: { th: 'ค่าโดยสารเดินอยู่ตรงนี้', en: 'The fare runs here', at: anchor('meter'), when: () => riding() && taxi().meterOn && g.ride.tSeated > 24, look: true, secs: 7 },
  wipers: { th: 'เปิดที่ปัดน้ำฝน', en: 'Wipers', keys: ['wipers'], at: anchor('wiperStalk'), when: () => (GLOBAL_UNIFORMS?.uRain?.value || 0) > 0.3 && !taxi().wipers, done: () => taxi().wipers > 0, secs: 18 },
  horn: { th: 'ผ่านศาล บีบแตรบอกเจ้าที่', en: 'Honk as you pass a shrine', keys: ['horn'], at: anchor('hornPad'), when: () => near(['spiritCluster1', 'sacredTree2', 'shrineApproach'], 75) && !g.dialogue.busy, done: () => taxi().horn, secs: 14 },
  fuel: { th: 'เข็มน้ำมัน อย่าให้ถึงขีดแดง', en: 'Fuel gauge: keep it off the mark', at: fuelGauge, when: () => (riding() ? g.ride.tSeated > 60 : ride() > 0), look: true, secs: 8 },
  eat: { th: 'ง่วงแล้ว จอดก่อน แล้วหยิบขนมกิน', en: 'Sleepy: pull over and have some crisps', keys: ['interact'], at: () => g.snacks?.place || null, when: () => !!g.snacks?.place && !g.resting && (g.stamina?.value ?? 1) < 0.72 && (alone() || (g.stamina?.value ?? 1) < 0.56), event: 'chips:bite', drop: () => g.resting || (g.stamina?.value ?? 1) > 0.85, secs: 75 },
  meterOff: { th: 'กดหยุดมิเตอร์ แล้วรับเงิน', en: 'Stop the meter, take the fare', keys: ['meter'], at: anchor('meter'), done: () => !taxi().meterOn, secs: 16 },
  wallet: { th: 'เปิดกระเป๋า ดูเงิน', en: 'Open your wallet', keys: ['wallet'], at: pocket, done: () => !!g.economy?.hand?.up, secs: 14, after: 'notes', hands: true },
  notes: { th: 'กดอีกที หยิบมาดูทีละใบ', en: 'Again: hold up a note', keys: ['wallet'], at: () => g.economy?.hand?.wallet || null, done: () => !!g.economy?.hand?.note, secs: 10, hands: true },
  change: { th: 'จ่ายแบงก์ใหญ่ ได้เงินทอน', en: 'Pay with a big note, get change', at: () => g.economy?.hand?.wallet || null, secs: 5, hands: true },
  highBeam: { th: 'ทางมืด เปิดไฟสูง', en: 'Dark road: high beam', keys: ['highBeam'], at: anchor('headlightStalk'), when: () => ride() > 0 && taxi().headlights === 'low' && kmh() > 28 && !near(['garage', 'noodleShop', 'marketLamp'], 120), done: () => taxi().headlights === 'high', secs: 16 },
  pray: { th: 'ศาลข้างทาง ยกมือไหว้', en: 'A shrine: put your hands together', keys: ['pray'], at: () => shrine(), when: () => ride() > 0 && !!shrine(), event: 'player:pray', drop: () => !shrine(), secs: 14 },
  cursed: { th: 'แบงก์ใบนี้เย็นผิดปกติ เปิดไฟแล้วส่องดู', en: 'That note is too cold: light on, hold it up', keys: ['cabinLight', 'wallet'], at: pocket, when: () => ride() > 0 && alone() && g.economy?.purse?.cursed?.length > 0, done: () => !!g.economy?.hand?.note?.data?.ghost, secs: 26, after: 'giveBack', hands: true },
  giveBack: { th: 'คืนที่ศาล หรือเผาที่อู่', en: 'Give it back at a shrine, or burn it at the garage', at: () => null, secs: 6, hands: true },
};
const SHRINES = ['spiritCluster1', 'sacredTree1', 'abandonedBuddha', 'forestTemple', 'sacredTree2', 'shrineApproach'];
const _s = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3();
function shrine() {
  const p = g.taxi.root.position;
  for (const k of SHRINES) if (L()[k]?.pos && L()[k].pos.distanceTo(p) < 65) return _s.copy(L()[k].pos).setY(L()[k].pos.y + 1.2);
  return null;
}

class Lessons {
  constructor() {
    this.active = null;
    this.t = 0;
    this.nextAt = 0;
    this._tick = 0;
    this.queue = []; // asked for by the game: started as soon as there is room
    const hit = (ev) => () => { const l = LESSONS[this.active]; if (l?.event === ev) this.finish(true); else for (const id in LESSONS) if (LESSONS[id].event === ev) this._learn(id); };
    bus.on('chips:bite', hit('chips:bite'));
    bus.on('player:pray', hit('player:pray'));
    bus.on('economy:paid', ({ change } = {}) => change && this.wants('change') && this._start('change'));
    // whoever finds a thing by himself needs no lesson about it
    bus.on('taxi:control', ({ control, value, source } = {}) => {
      if (source === 'auto' || !g.fsm?.is('shift')) return;
      if (control === 'wipers' && value > 0) this._learn('wipers');
      else if (control === 'headlights' && value === 'high') this._learn('highBeam');
      else if (control === 'horn' && value) this._learn('horn');
    });
    bus.on('game:state', () => this.finish(false, true));
    g.engine.onUpdate((dt) => this.update(dt), 36);
  }
  get flags() { return (g.save.flags ||= {}); }
  wants(id) { return !!g.save && !!LESSONS[id] && !this.flags['k.lesson.' + id]; }
  _learn(id) { if (this.active !== id && this.wants(id)) this.flags['k.lesson.' + id] = 1; }

  /** Somebody else is talking to his hands or his eyes. */
  _blocked(l) {
    const E = g.economy;
    return !g.fsm?.is('shift') || !g.actions?.inTaxi && !l?.hands || !!g.monster || (this.waiting ? false : g.ride?.phase === 'forkApproach' || g.ride?.phase === 'resolving') || !!g.qte?.active || !!g.dialogue?._choiceOpen || !!g.stamina?.out || !!g.isDying?.() || !!g.actions?.paper?.up
      || (!l?.hands && (!!E?.busy || !!E?.hand?.up)) || (g.cameraRig?.cineBlend ?? 0) > 0.5 || !!window.__dlbModalOpen;
  }

  update(dt) {
    if (!(dt > 0) || !g.save) return;
    const l = LESSONS[this.active];
    if (l) {
      if (l.drop?.()) return this.finish(false, true); // not needed any more
      if (this._blocked(l)) return this._show(false); // it waits, out of the way
      this._show(true);
      this.t += dt;
      if (l.done?.()) return this.finish(true);
      if (l.look && this._looking(l.at(), dt) > 0.9 && this.t > 2.5) return this.finish(true);
      if (this.t > l.secs || (input.pressed('skip') && !input.pressed('handbrake'))) this.finish(!l.done && !l.event);
      return;
    }
    if ((this._tick += dt) < 0.4) return;
    this._tick = 0;
    const now = g.engine.time;
    if (!g.fsm?.is('shift') || now < hintAt() + 3 || this._blocked(null)) return;
    if (g.ride && !['approach', 'hail', 'riding'].includes(g.ride.phase)) return; // getting in, the fork, the drop-off
    const early = now < this.nextAt || now < hintAt() + 6;
    for (const id in LESSONS) {
      const d = LESSONS[id];
      if (!d.when || !this.wants(id) || (d.now ? false : early || g.dialogue.busy && now < this.nextAt + 25) || !d.when()) continue;
      return this._start(id);
    }
  }
  _start(id) {
    if (this.active) return;
    this.active = id;
    this.t = 0;
    this.seen = 0;
    this.shown = null;
  }
  _show(on) {
    if (this.shown === on) return;
    this.shown = on;
    const l = LESSONS[this.active];
    if (on) g.ui?.hint?.({ th: l.th, en: l.en, keys: l.keys, duration: 0, tutorial: true, force: true });
    else g.ui?.hint?.(null);
    setLessonTarget(on ? l.at : null);
  }
  /** Seconds he has had it in front of him. */
  _looking(o, dt) {
    if (!o) return 0;
    const cam = g.engine.camera;
    if (o.isVector3) _t.copy(o); else o.getWorldPosition(_t);
    return (this.seen = _t.sub(cam.position).normalize().dot(cam.getWorldDirection(_d)) > 0.955 ? this.seen + dt : Math.max(0, this.seen - dt * 0.5));
  }
  /** learnt: true = done. One that he let pass comes back once more, on another ride. */
  finish(learnt, quiet = false) {
    const id = this.active, l = LESSONS[id];
    if (!l) return;
    if (this.shown) g.ui?.hint?.(null);
    setLessonTarget(null);
    this.active = null;
    this.shown = null;
    if (!quiet && g.save) {
      const f = this.flags, k = 'k.lesson.' + id, missed = 'k.lessonMissed.' + id;
      if (learnt || f[missed]) f[k] = 1;
      else f[missed] = 1;
      bus.emit('lesson:done', { id, learnt });
      this.nextAt = g.engine.time + (learnt ? GAP : GAP * 2);
      if (learnt && l.after && this.wants(l.after)) this._start(l.after);
    }
    const w = this.waiting;
    if (w && !this.active) { this.waiting = null; w(learnt); }
  }
  /** Now, and wait for it. */
  run(id) {
    if (!this.wants(id) || g.isDying?.()) return Promise.resolve(false);
    if (this.active) this.finish(false, true);
    return new Promise((res) => {
      this.waiting = res;
      this._start(id);
      setTimeout(() => { if (this.waiting === res) { this.waiting = null; res(false); } }, (LESSONS[id].secs + 16) * 1000); // (whatever blocks it)
    });
  }
}

bus.on('game:state', () => {
  if (g.lessons || !g.engine || !g.save) return;
  g.lessons = new Lessons();
});
