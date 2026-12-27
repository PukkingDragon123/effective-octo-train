// Auntie Lek's โจ๊ก shop as a stop (installs itself on the first game state). Ton parks on the pad, she is asleep in
// her chair: calling her takes a few tries, a hand on her shoulder wakes her at once. She cooks, he eats (Eating.js),
// pays through g.economy; what he cannot pay she writes down.
//   g.congee = { shop, state: 'asleep'|'waking'|'awake'|'cooking'|'served'|'gone', meal, update }
// Later in a night, or on another night, she may be up already, stirring; at her counter or at the table he can talk with
// her (data/lekTalk.js), and rest his head on his arms: a little time passes and he is awake again (g.stamina.nap).
//   sleepPose(humanoid, shop, instant)   used by the sandbox too
// Events: 'congee:bite' { amount, hot }, 'congee:sip' { kind, amount } (src/game/stamina), 'congee:rested', 'exploration:bought'.
import * as THREE from 'three';
import { g } from '../context.js';
import { wait } from '../util.js';
import { bus } from '../../core/Events.js';
import { input } from '../../core/Input.js';
import { LAYERS } from '../../core/layers.js';
import { makeRng } from '../../core/math.js';
import { createHumanoid } from '../../characters/index.js';
import { createShopLife, Congee, createCup } from '../../props/congee/index.js';
import { CHARACTERS } from '../data/characters.js';
import { GREET, WAKE, ORDER, TALK, REST, REST_ALONE } from '../data/lekTalk.js';
import { resolveLines } from '../data/logic.js';
import { Meal } from './Eating.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LEK = (th, en, x = {}) => ({ who: 'auntieLek', th, en, ...x });
const TON = (th, en, x = {}) => ({ who: 'player', th, en, ...x });
const PRICE = { congee: 30, coffee: 15 };
const NEAR = 85, FAR = 130;
const LINES = {
  call: [[TON('ป้าครับ', 'Auntie?')], [TON('ป้า… ยังขายอยู่ไหมครับ', 'Auntie... are you still open?')], [TON('ป้าครับ มีลูกค้าครับ', 'Auntie, you have a customer.')]],
  stir: [LEK('อือ…', 'Mmh...', { tone: 'whisper' })],
  called: [LEK('หือ… ใครน่ะ', 'Huh... who is it?'), LEK('โอ๊ย ป้าเผลอหลับไปแป๊บเดียวเอง', 'Oh dear, I only nodded off for a moment.')],
  touched: [LEK('ว้าย!', 'Waah!', { tone: 'shout', emotion: 'surprise' }), LEK('ตกใจหมด มาเงียบ ๆ แบบนี้ หัวใจป้าจะวาย', "You scared me. Creeping up like that, you'll stop my heart.")],
  order: LEK('เอาอะไรดีลูก โจ๊กยังร้อนอยู่', "What'll it be, dear? The congee's still hot."),
  sit: [LEK('นั่งก่อน เดี๋ยวป้าตักให้', "Sit down, I'll dish it up."), LEK('ตาแดงเชียว ขับมาทั้งคืนล่ะสิ', 'Your eyes are red. Been driving all night, have you?')],
  served: [LEK('มาแล้วจ้ะ ร้อนนะ เป่าก่อน', "Here you are. It's hot, blow on it first.")],
  coffee: [LEK('กาแฟหวานหน่อยนะ จะได้ตาสว่าง', "I made the coffee sweet. It'll open your eyes.")],
  no: [LEK('อ้าว… ปลุกป้าทำไมล่ะ', 'Oh... then why wake me?')],
  half: [LEK('อ้าว อิ่มแล้วเหรอ กินนิดเดียวเอง', 'Full already? You hardly touched it.')],
  thanks: [LEK('ขอบใจจ้ะ ขับดี ๆ นะลูก', 'Thank you, dear. Drive carefully.')],
  tab: [LEK('ไม่มีก็ไม่เป็นไร ป้าจดไว้ก่อน วันหลังค่อยมาจ่าย', "Never mind if you're short. I'll write it down, pay me another day.")],
  cursed: [LEK('แบงก์นี้ป้าไม่เอานะลูก เอาไปคืนเขาเถอะ', "I won't take that note, dear. Give it back to whoever owns it."), LEK('ค่าโจ๊กป้าจดไว้ให้', "I'll write the congee down.")],
  bed: [LEK('ป้าขอพักตาอีกหน่อยนะ', "I'll just rest my eyes a little more.")],
  // the night she sleeps on and something else answers
  voice: [{ who: 'auntieLek', th: 'เอาอะไรดีจ๊ะ', en: 'What will it be, dear?', tone: 'whisper', speakerTH: 'เสียงหลังเคาน์เตอร์', speakerEN: 'Behind the counter' }],
  odd: [{ who: 'player', th: 'ป้ายังหลับอยู่… แล้วใครพูด', en: "She's still asleep... so who said that?", tone: 'thought' }],
  alone: [LEK('คุยกับใครอยู่ลูก ป้าอยู่คนเดียวนะ', "Who were you talking to? I'm on my own here.", { emotion: 'fear' })],
};
const priceLine = (eat, coffee) => (eat && coffee ? LEK('โจ๊กกับกาแฟ สี่สิบห้าบาทจ้ะ', 'Congee and coffee, forty-five baht.', { again: true }) : eat ? LEK('โจ๊กสามสิบบาทจ้ะ', 'Thirty baht for the congee.', { again: true }) : LEK('กาแฟสิบห้าบาทจ้ะ', 'Fifteen baht for the coffee.', { again: true }));

/** Asleep in the chair: chin on the chest, hands in the lap, slow heavy breaths. */
export function sleepPose(h, shop, instant = false) {
  h.sitAt(shop.sleepSeat, { pose: 'sit', instant });
  h.faceS.closed = 1;
  if (!h.lap) {
    h.lap = ['L', 'R'].map((s, i) => {
      const o = new THREE.Object3D();
      o.position.set(i ? 0.055 : -0.05, 0.2 + i * 0.022, -0.2 - i * 0.012);
      return o;
    });
  }
  h.lap.forEach((o) => shop.sleepSeat.add(o));
  const q = shop.sleepSeat.getWorldQuaternion(new THREE.Quaternion()), d = (x, y, z) => V(x, y, z).normalize().applyQuaternion(q);
  h.setHandTarget('L', h.lap[0], { blend: 0.6, grip: 0.2, along: d(0.75, -0.2, -0.6), palm: d(0, -1, 0.1) });
  h.setHandTarget('R', h.lap[1], { blend: 0.6, grip: 0.2, along: d(-0.75, -0.16, -0.6), palm: d(0, -1, 0.1) });
  h.lookAt(h.lap[0], { speed: 1.5 }); // the chin sinks
  h.sleepK = instant ? 1 : 0;
  h.asleep = true;
}
export function sleepUpdate(h, t, dt, stir = 0) {
  if (!h || h.disposed) return;
  h.sleepK = Math.max(0, Math.min(1, (h.sleepK || 0) + (h.asleep ? dt / 2.5 : -dt / 1.6)));
  const k = h.sleepK, br = Math.sin(t * 1.35) * 0.5 + 0.5;
  if (k <= 0 && !h.asleep) { if (h._wasAsleep) { h.bodyLean = null; h._wasAsleep = false; } return; }
  h._wasAsleep = true;
  h.faceS.closed = Math.max(0, Math.min(1, k * 1.25 - stir * 0.35));
  const L = (h._sleepLean ||= new THREE.Vector2());
  L.set(0.1 * k, (0.2 + br * br * 0.035 - stir * 0.12) * k);
  h.bodyLean = L;
}

class CongeeStop {
  constructor() {
    this.state = 'asleep';
    this.calls = 0;
    this.ordered = null;
    this.items = [];
    this.t = 0;
    this._off = g.engine.onUpdate((dt) => this.update(dt), 14);
    bus.on('player:exitTaxi', () => this._near(true));
  }
  get lm() { return g.world?.landmarks?.noodleShop || null; }

  onFoot() { return !!g.actions?.onFoot && g.fsm?.is('shift') && !g.cameraRig.inCinematic && !this.busy; }

  // ------------------------------------------------------------------ building it near the player
  _near() {
    if (this.shop || !this.lm) return;
    this.shop = g.world.congeeShop;
    if (!this.shop) return;
    this.shop.object.updateWorldMatrix(true, true);
    this.life = createShopLife(this.shop);
    const ch = CHARACTERS.auntieLek, h = (this.lek = createHumanoid({ id: 'auntieLek', ...ch.appearance }));
    h.setGroundFn?.((x, z) => g.world.getHeight(x, z));
    g.engine.scene.add(h.root);
    g.dialogue.setSpeaker('auntieLek', { nameTH: ch.nameTH, nameEN: ch.nameEN, voice: ch.voice || {}, humanoid: h, object: h.root });
    this._floor = this.shop.vendorSpot.getWorldPosition(V()).y;
    this.calls = 0;
    this.strange = this._strange();
    if (!this.strange && this._up()) {
      h.setGroundFn?.(() => this._floor);
      h.root.position.copy(this.shop.vendorSpot.getWorldPosition(V())).setY(this._floor);
      this.shop.vendorSpot.getWorldQuaternion(h.root.quaternion);
      this.state = 'awake';
      this.greet = true;
      this._stirring(true);
    } else {
      sleepPose(h, this.shop, true);
      this.state = 'asleep';
    }
    this._items();
  }
  /** Some later nights a voice answers for her (never the first two nights, once). */
  _strange() {
    const f = (g.save.flags ||= {}), n = g.save.loops || 0;
    if (n < 2 || f['night.congeeVoice']) return false;
    return makeRng(n * 71 + 5)() < 0.5;
  }
  /** Is she up when he comes? Never the first time ever; then every other visit. */
  _up() {
    const f = (g.save.flags ||= {}), n = (f['k.lekVisits'] || 0);
    return n > 0 && (n + (g.save.loops || 0)) % 2 === 1;
  }
  /** At the pot, going round and round, eyes on it. */
  _stirring(on) {
    const S = this.shop, h = this.lek;
    if (!on) { this.stir = null; h.setHandTarget('L', null, { blend: 0.3 }); return; }
    const pot = this._pot || (this._pot = new THREE.Object3D());
    S.steamAnchor.add(pot);
    h.lookAt(S.steamAnchor, { speed: 3 });
    h.setHandTarget('L', pot, { fingers: 'grip', grip: 1, blend: 0.4 });
    const t0 = this.t;
    this.stir = () => { const a = (this.t - t0) * 2.1; pot.position.set(0.09 * Math.cos(a), 0.1, 0.07 * Math.sin(a) - 0.06); };
  }
  _far() {
    this.stir = null;
    if (!this.shop || this.meal || this.busy) return;
    for (const it of this.items.splice(0)) { g.interact.unregister(it); it.object.removeFromParent(); it.object.geometry.dispose(); it.object.material.dispose(); }
    g.dialogue.setSpeaker('auntieLek', { humanoid: null, object: null });
    this.lek?.dispose?.();
    this.life?.dispose();
    this._table?.dispose();
    this.lek = this.life = this.shop = this._table = null;
  }

  _item(parent, size, pos, spec) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ visible: false }));
    m.layers.set(LAYERS.INTERACT);
    m.position.set(...pos);
    parent.add(m);
    this.items.push(g.interact.register({ object: m, highlight: false, ...spec }));
  }
  _items() {
    const S = this.shop, dist = () => g.player.root.position.distanceTo(this.lek.root.getWorldPosition(V()));
    const asleep = () => this.onFoot() && this.state === 'asleep';
    this._item(S.sleepSeat, [0.55, 1.1, 0.6], [0, 0.25, -0.1], { id: 'congee.touch', labelTH: 'สะกิดไหล่ป้า', labelEN: 'Touch her shoulder', icon: 'hand', reach: 1.7, enabled: () => asleep() && dist() < 1.45, onUse: () => this.wake('touched') });
    this._item(S.sleepSeat, [0.9, 1.4, 0.9], [0, 0.3, -0.1], { id: 'congee.call', labelTH: 'เรียกป้า', labelEN: 'Call her', icon: 'talk', reach: 6, enabled: () => asleep() && dist() >= 1.45, onUse: () => this.call() });
    this._item(S.counterAnchor, [2.5, 0.6, 0.8], [0, 0.1, -0.3], { id: 'congee.order', labelTH: 'สั่งของ', labelEN: 'Order', icon: 'talk', reach: 2.4, enabled: () => this.onFoot() && this.state === 'awake' && !this.ordered, onUse: () => this.order() });
    this._item(this.lek.root, [0.5, 1.5, 0.5], [0, 0.85, 0], { id: 'congee.talk', labelTH: 'คุยกับป้า', labelEN: 'Talk to her', icon: 'talk', reach: 4, enabled: () => !this.busy && g.dialogue.idle && !this.lek.asleep && (['awake', 'served', 'gone'].includes(this.state) || !!this.stir) && (this.onFoot() || (this.meal?.seated && this.meal.phase === 'rest')) && this._nextTalk() >= 0, onUse: () => this.talk() });
    this._item(S.seat, [0.5, 0.6, 0.5], [0, -0.1, 0], { id: 'congee.sit', labelTH: 'นั่ง', labelEN: 'Sit down', icon: 'hand', reach: 2.4, enabled: () => this.onFoot(), onUse: () => this.sit() });
    // (the table top under the bowl and the cups: whatever stands on it is nearer to the eye)
    this._item(S.bowlSpot, [0.6, 0.02, 0.44], [0, -0.005, 0.05], { id: 'congee.rest', labelTH: 'ฟุบพักสายตา', labelEN: 'Rest your head', icon: 'hand', reach: 1.6, enabled: () => !!this.meal?.seated && !this.busy && this.meal.phase === 'rest' && !this.meal.drinking && this.t > (this.restAt || 0), onUse: () => this.rest() });
    const at = (k) => !!this.meal?.items[k] && this.meal.seated && !this.busy;
    this._item(S.bowlSpot, [0.17, 0.08, 0.17], [0, 0.05, 0], { id: 'congee.eat', labelTH: 'ตักกิน', labelEN: 'Take a spoonful', icon: 'hand', reach: 1.6, enabled: () => at('congee') && this.meal.left > 0.02 && this.meal.phase === 'rest', onUse: ({ point }) => { if (this.meal.press('congee', point)) this._hint('blow'); } });
    this._item(S.cupSpot, [0.09, 0.13, 0.09], [0, 0.06, 0], { id: 'congee.water', labelTH: 'ดื่มน้ำ', labelEN: 'Drink', icon: 'grab', reach: 1.6, enabled: () => at('water') && this.meal.items.water.cup.level > 0.03, onUse: () => this.meal.press('water') });
    this._item(S.coffeeSpot, [0.09, 0.14, 0.09], [0, 0.06, 0], { id: 'congee.coffee', labelTH: 'ดื่มกาแฟ', labelEN: 'Drink the coffee', icon: 'grab', reach: 1.6, enabled: () => at('coffee') && this.meal.items.coffee.cup.level > 0.03, onUse: () => this.meal.press('coffee') });
  }
  _hint(id) {
    const f = (g.save.flags ||= {}), H = { blow: { th: 'กดค้าง เป่าให้หายร้อน', en: 'Hold to blow on it', keys: ['interact'] }, leave: { th: 'ลุกจากโต๊ะ', en: 'Get up', keys: ['vehicle'] } }[id];
    if (f['k.hint.congee.' + id]) return;
    f['k.hint.congee.' + id] = true;
    g.ui?.hint?.({ ...H, duration: 5 });
  }

  // ------------------------------------------------------------------ waking her
  async _do(fn) {
    if (this.busy) return;
    this.busy = true;
    try { await fn(); } catch (e) { console.error('[congee]', e); } finally { this.busy = false; }
  }
  call() {
    return this._do(async () => {
      this.calm(90);
      const n = this.calls++;
      await g.dialogue.enqueue(LINES.call[Math.min(n, 2)]);
      if (this.strange && n === 0) { // something behind the counter is quicker than she is
        this.strange = false;
        g.save.flags['night.congeeVoice'] = this.heard = true;
        await wait(1.1);
        g.audio?.play?.('coins', { object: this.shop.steamAnchor, volume: 0.25, rate: 0.5 });
        g.dialogue.setSpeaker('auntieLek', { ...this._speaker(), humanoid: null, object: this.shop.vendorSpot });
        await g.dialogue.enqueue(LINES.voice);
        g.dialogue.setSpeaker('auntieLek', this._speaker());
        await wait(0.8);
        await g.dialogue.enqueue(LINES.odd);
        return;
      }
      if (n >= 2) return this._wake('called');
      this.stirT = 2.2;
      await wait(0.5);
      if (n === 1) await g.dialogue.enqueue(LINES.stir);
    });
  }
  _speaker() {
    const ch = CHARACTERS.auntieLek;
    return { nameTH: ch.nameTH, nameEN: ch.nameEN, voice: ch.voice || {}, humanoid: this.lek, object: this.lek.root };
  }
  wake(how) {
    return this._do(async () => {
      this.calm(90);
      g.player.reach?.(this.lek.lap[1], { hand: 'R', duration: 0.45, hold: 0.25 });
      await wait(0.5);
      await this._wake(how);
    });
  }
  async _wake(how) {
    const h = this.lek, n = this._visit();
    this.state = 'waking';
    this.greet = false;
    h.asleep = false;
    if (how === 'touched') h.sleepK = Math.min(h.sleepK, 0.35);
    await wait(how === 'touched' ? 0.15 : 0.9);
    h.lookAt(g.engine.camera, { speed: how === 'touched' ? 7 : 2 });
    await g.dialogue.enqueue(n ? WAKE[(n - 1) % WAKE.length] : LINES[how]);
    if (this.heard) { this.heard = false; await g.dialogue.enqueue(LINES.alone); }
    for (const s of ['L', 'R']) h.setHandTarget(s, null, { blend: 0.4 });
    this.state = 'awake';
    await this._order();
  }
  _visit() { return g.save.flags?.['k.lekVisits'] || 0; }
  order() { return this._do(() => this._order()); }
  async _order() {
    const o = (key, th, en) => ({ key, th, en });
    const r = await g.dialogue.enqueue([{ ...(this._visit() ? ORDER[(this._visit() - 1) % ORDER.length] : LINES.order), again: true, choice: { id: 'congee', options: [o('congee', 'โจ๊กหมูใส่ไข่ครับ', 'Pork congee with an egg.'), o('coffee', 'กาแฟร้อนแก้วนึงครับ', 'A hot coffee.'), o('both', 'โจ๊กกับกาแฟครับ', 'Congee and a coffee.'), o('no', 'ไม่เป็นไรครับ ป้านอนต่อเถอะ', 'Never mind. Go back to sleep.')] } }]);
    const k = r?.choices?.congee || 'no';
    if (k === 'no') {
      await g.dialogue.enqueue(LINES.no);
      this._sleep();
      return;
    }
    this.ordered = { congee: k !== 'coffee', coffee: k !== 'congee' };
    g.dialogue.enqueue(LINES.sit);
    this._cook(); // she works while he finds the stool
  }

  // ------------------------------------------------------------------ cooking and serving
  async _walk(h, ...anchors) {
    for (const a of anchors) {
      const p = a.getWorldPosition(V());
      p.y = this._floor;
      await Promise.race([h.walkTo(p, { speed: 0.95, arrive: 0.12 }), wait(9)]);
      if (this.lek !== h) return false;
    }
    const last = anchors[anchors.length - 1];
    h.root.quaternion.copy(last.getWorldQuaternion(new THREE.Quaternion()));
    return true;
  }
  async _cook() {
    const S = this.shop, h = this.lek;
    this.state = 'cooking';
    h.setGroundFn?.(() => this._floor);
    h.lookAt(null);
    if (h._seated) {
      h.detach(g.engine.scene);
      h.setMode('stand');
      await wait(0.7);
      if (!(await this._walk(h, ...S.way, S.vendorSpot))) return;
    }
    // stirs the pot, ladles
    this._stirring(true);
    if (this.meal?.seated && g.dialogue.idle) this.talk(); // while he waits
    for (let i = 0; i < 3 || (this.busy && i < 16); i++) { g.audio?.play?.('coins', { object: S.steamAnchor, volume: 0.12, rate: 0.55 }); await wait(1.7); }
    this._stirring(false);
    // she carries the bowl in both hands
    const c = (this._carry ||= this._makeCarry());
    h.root.add(c.object);
    c.show(this.ordered.congee, this.ordered.coffee);
    h.setHandTarget('L', c.L, { grip: 0.35, blend: 0.3 });
    h.setHandTarget('R', c.R, { grip: 0.35, blend: 0.3 });
    h.lookAt(g.engine.camera, { speed: 2, weight: 0.5 });
    if (!(await this._walk(h, S.way[1], S.way[0], S.serveSpot))) return;
    h.play?.('giveItem')?.catch?.(() => {});
    await wait(0.45);
    c.show(false, false);
    for (const s of ['L', 'R']) h.setHandTarget(s, null, { blend: 0.4 });
    g.audio?.play?.('knock', { object: S.bowlSpot, volume: 0.16, rate: 1.6 });
    this._put();
    this.state = 'served';
    if (!g.knowledge?.hasMemory('m_noodle')) await g.knowledge?.collect('m_noodle');
    else await g.dialogue.enqueue(this.ordered.congee ? LINES.served : LINES.coffee);
    if (this.lek === h) { await this._walk(h, S.way[0]); h.root.quaternion.copy(S.vendorSpot.getWorldQuaternion(new THREE.Quaternion())); h.lookAt(g.engine.camera, { speed: 2, weight: 0.6 }); }
  }
  _makeCarry() {
    const o = new THREE.Group(), bowl = new Congee(2), cup = createCup('coffee');
    o.position.set(0, 1.0, -0.33);
    cup.object.position.set(0.15, 0, 0);
    o.add(bowl.object, cup.object);
    const hand = (x) => { const a = new THREE.Object3D(); a.position.set(x, 0.03, 0.02); a.rotation.set(0, x > 0 ? 0.5 : -0.5, x > 0 ? 1.3 : -1.3); o.add(a); return a; };
    return { object: o, L: hand(-0.085), R: hand(0.085), show(a, b) { bowl.object.visible = a; cup.object.visible = b; if (!a) cup.object.position.x = 0; else cup.object.position.x = 0.15; o.visible = a || b; } };
  }
  _meal() {
    return (this.meal ||= new Meal(this.shop, {
      onBite: (e) => { this.bites = (this.bites || 0) + 1; if (e.hot && !this.burnt) { this.burnt = true; g.dialogue.enqueue([TON('ซี้ด… ร้อน', 'Ssss... hot.')]); } bus.emit('congee:bite', e); },
      onSip: (kind, amount) => bus.emit('congee:sip', { kind, amount }),
    }));
  }
  _put() {
    const m = this._meal();
    this._table?.dispose(); // the last bowl makes room
    this._table = null;
    if (this.ordered.congee) m.serve('congee');
    if (this.ordered.coffee) m.serve('coffee');
    m.serve('water');
  }

  // ------------------------------------------------------------------ at the table
  sit() {
    return this._do(async () => {
      this.calm(240);
      const cam = g.engine.camera, from = cam.position.clone(), q0 = cam.quaternion.clone();
      const m = this._meal();
      m.serve('water');
      m.sit();
      // lower himself onto the stool: the view goes from standing to sitting
      const D = 0.9, e = V(), pos = from.clone(), look = V();
      let t = 0;
      g.cameraRig.cinematic({ position: () => pos, lookAt: () => look, fov: g.cameraRig.fovBase, cut: true, blend: 0.01 });
      await new Promise((res) => { const off = g.engine.onUpdate((dt) => {
        t += dt;
        const k = Math.min(1, t / D), s = k * k * (3 - 2 * k);
        m.eye.getWorldPosition(e);
        pos.lerpVectors(from, e, s);
        look.set(0, 0, -1).applyQuaternion(q0).multiplyScalar(1 - s).addScaledVector(this.shop.bowlSpot.getWorldPosition(V()).add(V(0, 0.25, 0)).sub(e).normalize(), s).add(pos);
        if (k >= 1) { off(); res(); }
      }, 45); });
      g.cameraRig.release(0.3);
      g.actions?.setAllowed?.({ vehicle: false });
      this._allowed = true;
    });
  }
  // ------------------------------------------------------------------ company
  /** The next talk of tonight: another one first every night; -1 when she has told him everything. */
  _nextTalk() {
    const f = (g.save.flags ||= {}), n = TALK.length, from = (g.save.loops || 0) * 5;
    for (let i = 0; i < n; i++) if (!f['night.lek.' + ((from + i) % n)]) return (from + i) % n;
    return -1;
  }
  talk() {
    return this._do(async () => {
      const i = this._nextTalk();
      if (i < 0) return;
      g.save.flags['night.lek.' + i] = true;
      this.calm(60);
      this.lek.lookAt(g.engine.camera, { speed: 2.5, weight: 0.8 });
      await g.dialogue.enqueue(resolveLines(TALK[i], { save: g.save, hour: g.clock?.hour }));
      if (this.stir && this.lek) this.lek.lookAt(this.shop.steamAnchor, { speed: 2 });
    });
  }
  /** Head on his arms: she keeps watch (if she is awake), a quarter of an hour goes by, he is himself again. */
  rest() {
    return this._do(async () => {
      this.calm(150);
      const f = (g.save.flags ||= {}), n = (f['k.lekRests'] || 0), up = !this.lek.asleep, R = REST[(n + (g.save.loops || 0)) % REST.length];
      f['k.lekRests'] = n + 1;
      this.restAt = this.t + 90;
      if (up) await g.dialogue.enqueue(R.before);
      const c = g.clock;
      await g.stamina?.nap?.(async () => {
        await wait(3.2);
        if (c) c.hour = c.target = Math.max(c.hour, Math.min(c.hour + 0.2, Math.ceil(c.hour + 1e-4) - 0.03)); // (never over the hour: the rides ring those)
      });
      bus.emit('congee:rested', {});
      await g.dialogue.enqueue(up ? R.wake : REST_ALONE[n % REST_ALONE.length]);
      this._hint('leave');
    });
  }
  leave() {
    return this._do(async () => {
      const m = this.meal, eat = this.ordered?.congee && m.items.congee, coffee = this.ordered?.coffee && m.items.coffee;
      if (eat || coffee) {
        if (eat && m.left > 0.6) await g.dialogue.enqueue(LINES.half);
        await g.dialogue.enqueue([priceLine(eat, coffee)]);
        const r = await g.economy?.pay?.((eat ? PRICE.congee : 0) + (coffee ? PRICE.coffee : 0), { reason: 'congee', credit: true, at: this.shop.moneySpot, to: this.lek });
        await g.dialogue.enqueue(r?.refused ? LINES.cursed : r?.owed ? LINES.tab : LINES.thanks);
        bus.emit('exploration:bought', { item: eat ? 'congee' : 'coffee', price: r?.paid || 0 });
      }
      const S = this.shop, yaw = S.seat.getWorldQuaternion(new THREE.Quaternion()), at = S.seat.localToWorld(V(0.55, 0, 0.55));
      at.y = g.world.getHeight(at.x, at.z);
      m.stand(new THREE.Euler().setFromQuaternion(yaw, 'YXZ').y + Math.PI, at);
      g.actions.footCamera(new THREE.Euler().setFromQuaternion(yaw, 'YXZ').y + Math.PI, -0.05);
      g.player.setWalkEnabled(true);
      g.actions.setAllowed({ vehicle: true });
      this._allowed = false;
      this.done = !!(eat || coffee);
      if (this.done) g.save.flags['k.lekVisits'] = (g.save.flags['k.lekVisits'] || 0) + 1;
      if (this.done) { this.ordered = null; this.state = 'gone'; this._table = m; this.meal = null; this._sleepSoon = this.t + 14; } // the empty bowl stays on the table
    });
  }
  async _sleep() {
    const S = this.shop, h = this.lek;
    this.state = 'going';
    if (!h || h._seated !== S.sleepSeat) {
      await g.dialogue.enqueue(LINES.bed);
      if (!(await this._walk(h, S.way[0]))) return;
    }
    if (this.lek !== h) return;
    h.lookAt(null);
    sleepPose(h, S);
    this.calls = 0;
    this.state = 'asleep';
  }
  calm(s) { g.calmUntil = Math.max(g.calmUntil || 0, g.engine.time + s); }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    if (!(dt > 0)) return;
    this.t += dt;
    this._slow = (this._slow || 0) + dt;
    if (this._slow > 0.5) {
      this._slow = 0;
      const lm = this.lm;
      if (!lm || !g.fsm?.is('shift')) { if (this.shop && !g.fsm?.is('shift')) this._reset(); return; }
      const d = g.engine.camera.position.distanceTo(lm.pos);
      if (d < NEAR) this._near(); else if (d > FAR) this._far();
    }
    if (!this.shop) return;
    this.life?.update(dt);
    this.stirT = Math.max(0, (this.stirT || 0) - dt);
    sleepUpdate(this.lek, this.t, dt, Math.min(1, this.stirT));
    this.stir?.();
    if (this.greet && this.onFoot() && g.dialogue.idle && g.player.root.position.distanceTo(this.lek.root.position) < 5.5) { // she looks up from the pot
      this.greet = false;
      this.lek.lookAt(g.engine.camera, { speed: 2.5, weight: 0.8 });
      g.dialogue.enqueue(GREET[((g.save.loops || 0) + (g.save.flags['k.lekVisits'] || 0)) % GREET.length]);
    }
    if (this.meal) {
      const m = this.meal;
      m.hold = input.down('interact');
      m.update(dt);
      if (m.seated && !this.busy && !m.drinking && m.phase === 'rest' && input.pressed('vehicle')) { input.consume?.('vehicle'); this.leave(); }
    }
    if (this._sleepSoon && !this.busy && this.t > this._sleepSoon && g.player.root.position.distanceTo(this.shop.sleepSeat.getWorldPosition(V())) > 4) { this._sleepSoon = 0; this._sleep(); }
  }
  /** Another state took over (death, ending, garage): nothing of the meal may stay behind. */
  _reset() {
    if (this._allowed) { g.actions?.setAllowed?.({ vehicle: true }); this._allowed = false; }
    this.meal?.dispose();
    this.meal = null;
    this.ordered = this._sleepSoon = null;
    this.busy = false;
    this._far();
  }
}

bus.on('game:state', () => {
  if (g.congee || !g.engine || !g.interact || !g.dialogue) return;
  g.congee = new CongeeStop();
});
