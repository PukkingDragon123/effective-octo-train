// The KM 9 garage as a shop: no sign, no list. Things stand on the rack; Ton takes one, lays the money on Ah Kong's
// table (or it goes in the book) and pours it in himself. Ah Kong knocks dents out for money. The burning tin takes the
// notes nobody should have. On the road: an empty tank is never the end (the spare can once a night, then Ah Kong).
import * as THREE from 'three';
import { g } from '../context.js';
import { wait } from '../util.js';
import { interact } from '../../core/Interact.js';
import { LAYERS } from '../../core/layers.js';
import { colliders } from '../../core/Colliders.js';
import { clamp, smoothstep } from '../../core/math.js';
import { particles, lightPool } from '../../render/index.js';
import { addPropLights, lightSpec } from '../../props/index.js';
import { createShopRack, createBurnTin } from '../../props/economy/shop.js';
import { createNote } from '../../props/economy/index.js';
import { SHOP, ROAD } from './lines.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const sfx = (id, o = {}) => g.audio?.play?.(id, { volume: 0.6, ...o });
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/** price in baht; where it goes on the car (taxi anchor or a point in the body's space); what it does */
export const STOCK = {
  oil: { price: 90, th: 'น้ำมันเครื่อง', en: 'Engine oil', act: 'เติมน้ำมันเครื่อง', actEn: 'Top up the oil', at: 'hood', add: ['oil', 0.45], sec: 3.6 },
  coolant: { price: 60, th: 'น้ำหล่อเย็น', en: 'Coolant', act: 'เติมหม้อน้ำ', actEn: 'Fill the radiator', at: 'hood', add: ['coolant', 0.5], sec: 3.4 },
  fuel: { price: 100, th: 'น้ำมันรถ ๑๐ ลิตร', en: 'Petrol, 10 litres', act: 'เติมน้ำมันรถ', actEn: 'Fill the tank', at: 'flap', add: ['fuel', 10], sec: 5.5 },
  bulb: { price: 45, th: 'หลอดไฟหน้า', en: 'Headlamp bulb', act: 'เปลี่ยนหลอดไฟหน้า', actEn: 'Change the bulb', at: 'lamp', sec: 2.6 },
};
const RACK = { x: -3.2, z: -1.35, yaw: Math.PI / 2 }, TIN = { x: -3.2, z: 4.6 };
const CALL_LITRES = 10, CALL_PRICE = 130, SPARE_LITRES = 6;

/** What Ah Kong asks for straightening the car (0 = nothing to do). */
export function repairPrice(d) {
  if (!d) return 0;
  const lights = (d.lights?.L > 0.3 ? 1 : 0) + (d.lights?.R > 0.3 ? 1 : 0);
  const body = clamp(d.level || 0, 0, 1);
  if (body < 0.03 && !lights && !d.bumper && !d.broken?.size && !d.broken?.length) return 0;
  return Math.round((40 + body * 320 + lights * 45 + (d.bumper ? 60 : 0)) / 10) * 10;
}

export class Shop {
  constructor(eco) {
    this.eco = eco;
    this.items = [];
    this.held = null; // { id, obj, grip, paid, pour }
    this.stuck = 0;
  }
  get go() {
    return g.world?.landmarks?.garage?.prop?.object || null;
  }
  get near() {
    const p = (g.actions?.inTaxi ? g.taxi : g.player)?.root?.position, G = g.world?.landmarks?.garage;
    return !!p && !!G?.pos && G.pos.distanceTo(p) < 34;
  }
  _built() {
    if (this.rack) return true;
    if (!this.eco.hand.wallet) return void this.eco.hand.ready(); // (the paper in the pot)
    const go = this.go;
    if (!go) return false;
    try {
      this.rack = createShopRack();
      this.rack.object.position.set(RACK.x, 0, RACK.z);
      this.rack.object.rotation.y = RACK.yaw;
      go.add(this.rack.object);
      this.tin = createBurnTin();
      this.tin.object.position.set(TIN.x, 0, TIN.z);
      go.add(this.tin.object);
      go.updateWorldMatrix(true, true);
      this.fire = addPropLights({ lights: [lightSpec('candle', this.tin.mouth, { intensity: 2.2, distance: 5, color: 0xff8a3a, glow: { size: 0.3, color: 0xff7a30, opacity: 0.5 } })] }, lightPool);
      const at = this.tin.mouth.getWorldPosition(V(0, 0, 0));
      this.embers = particles.emit('embers', { position: at, radius: 0.09, intensity: 0.7 });
      this.smoke = particles.emit('smoke', { position: at, radius: 0.1, height: 1.6, intensity: 0.35 });
      for (const [x, z, hx, hz] of [[RACK.x, RACK.z - 0.2, 0.22, 0.9], [TIN.x, TIN.z, 0.2, 0.2]]) this._solid(go, x, z, hx, hz);
      this._interactions(go);
      return true;
    } catch (e) {
      console.warn('[shop]', e);
      this.rack ||= { goods: {} };
      return false;
    }
  }
  _solid(go, x, z, hx, hz) {
    const p = go.localToWorld(V(x, 0, z)), yaw = _e.setFromQuaternion(go.getWorldQuaternion(_q), 'YXZ').y;
    colliders.addBox(p.x, p.z, hx, hz, yaw, { tag: 'shop' });
  }
  _item(id, parent, pos, size, th, en, enabled, onUse, reach = 2, icon = 'hand') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    box.layers.set(LAYERS.INTERACT);
    box.position.set(...pos);
    parent.add(box);
    const free = () => g.fsm?.is('shift') && g.actions?.onFoot && !g.actions.busy && !g.monster && !this.busy && !this.eco.busy;
    this.items.push(interact.register({ id: 'shop.' + id, object: box, labelTH: th, labelEN: en, icon, reach, enabled: () => free() && enabled(), onUse }));
    return box;
  }

  _interactions(go) {
    for (const [id, obj] of Object.entries(this.rack.goods)) {
      const S = STOCK[id], z = obj.userData.size, h = obj.userData.home;
      this._item(id, this.rack.object, [h.pos.x, h.pos.y + z[1] / 2, h.pos.z], [z[0] + 0.05, z[1] + 0.04, z[2] + 0.08], `หยิบ${S.th}`, S.en, () => !this.held, () => this._pick(id));
      this._item(id + '.back', this.rack.object, [h.pos.x, h.pos.y + z[1] / 2, h.pos.z], [z[0] + 0.05, z[1] + 0.04, z[2] + 0.08], 'วางคืน', 'Put it back', () => this.held?.id === id && !this.held.paid, () => this._putBack());
    }
    const table = g.world.landmarks.garage.anchors?.tableAnchor || go;
    this._item('pay', table, [0, 0.08, 0], [0.7, 0.24, 0.6], 'วางเงิน', 'Lay the money down', () => (this.held && !this.held.paid) || (!this.held && this.eco.purse.debt > 0 && this.eco.purse.clean > 0), () => this._pay(table));
    const T = g.taxi, body = T.bodyInner;
    // (over the engine: the car's own hood anchor is at the hinge)
    const p = { hood: V(0.12, 0.84, -1.62), flap: V(-0.86, 0.78, 1.62), lamp: T.anchors.headlightR?.position || V(0.515, 0.6, -2.2) };
    this.spots = p;
    for (const [id, S] of Object.entries(STOCK)) {
      const at = p[S.at];
      this._item('use.' + id, body, [at.x, at.y, at.z], S.at === 'hood' ? [1.0, 0.3, 0.7] : [0.35, 0.35, 0.45], S.act, S.actEn, () => this.near && this.held?.id === id, () => this._use(id), 2.2);
    }
    this._item('repair', body, [0, 0.75, -2.15], [1.2, 0.5, 0.5], 'ให้อากงซ่อมรถ', 'Have Ah Kong repair it', () => this.near && !this.held && repairPrice(T.damage) > 0, () => this._repair(), 2.4);
    this._item('burn', this.tin.object, [0, 0.45, 0], [0.5, 0.6, 0.5], 'เผาทิ้ง', 'Burn it', () => !this.held && this.eco.purse.cursed.length > 0, () => this._burn(), 2.2);
  }

  // ---------------------------------------------------------------- things in his hand
  _pick(id) {
    const obj = this.rack.goods[id];
    const grip = new THREE.Object3D(), z = obj.userData.size;
    grip.position.set(0, z[1] * (id === 'fuel' ? 0.92 : 0.55), 0);
    obj.add(grip);
    const p0 = obj.getWorldPosition(V(0, 0, 0)), q0 = obj.getWorldQuaternion(new THREE.Quaternion());
    obj.traverse((o) => { o.matrixAutoUpdate = true; }); // (props are frozen where they stand)
    g.engine.scene.attach(obj);
    this.held = { id, obj, grip, k: 0, p0, q0, size: z, paid: false };
    sfx(id === 'bulb' ? 'paper_rustle' : 'glovebox', { volume: 0.35, rate: 0.8 });
    g.player?.reach?.(grip, { hand: 'R', duration: 0.4, hold: 1e6, press: false });
  }
  _letGo() {
    const H = this.held;
    if (!H) return null;
    g.player?.reach?.(H.grip, { hand: 'R', duration: 0.01, hold: 0, press: false });
    H.grip.removeFromParent();
    this.held = null;
    return H;
  }
  _home(obj) {
    const h = obj.userData.home;
    h.parent.add(obj);
    obj.position.copy(h.pos);
    obj.quaternion.copy(h.quat);
    obj.scale.setScalar(1);
    obj.visible = true;
  }
  _putBack() {
    const H = this._letGo();
    if (!H) return;
    this._home(H.obj);
    sfx('glovebox', { volume: 0.3, rate: 1.2 });
  }

  // ---------------------------------------------------------------- money
  async _charge(price, reason, at) {
    const r = await this.eco.pay(price, { reason, credit: true, at });
    if (r.refused) await this.eco.kong(SHOP.refuse); // he had enough only with the wrong kind of money
    else if (r.owed) await this.eco.kong(pick(SHOP.credit));
    else await this.eco.kong(pick(SHOP.paid));
  }
  async _pay(table) {
    if (this.busy) return;
    this.busy = true;
    try {
      const at = table.getWorldPosition(V(0, 0, 0)).add(V(0, 0.02, 0));
      if (this.held) {
        this.held.paid = true;
        await this._charge(STOCK[this.held.id].price, this.held.id, at);
      } else await this.eco.settle(at);
    } finally {
      this.busy = false;
    }
  }

  // ---------------------------------------------------------------- on the car
  async _use(id) {
    const H = this.held, S = STOCK[id];
    if (!H || this.busy) return;
    this.busy = true;
    try {
      const T = g.taxi, at = T.bodyInner.localToWorld(this.spots[S.at].clone());
      if (S.at === 'hood') T.openDoor('hood', 1, 0.9);
      H.pour = { t: 0, sec: S.sec, at, liquid: id !== 'bulb' };
      const M = T.machine, t0 = g.engine.time;
      let done = 0, next = 0;
      while (g.engine.time - t0 < S.sec && !g.isDying?.()) {
        await wait(0.05);
        const k = smoothstep(0.18, 0.9, (g.engine.time - t0) / S.sec);
        if (S.add) { M?.add(S.add[0], S.add[1] * (k - done)); done = k; } // the needle climbs while he pours
        if (H.pour.liquid && g.engine.time > next && k > 0.02 && k < 0.98) { next = g.engine.time + 0.5; sfx('splash', { position: at, volume: 0.16, rate: 1.5 + Math.random() * 0.4 }); }
        else if (!H.pour.liquid && g.engine.time > next) { next = g.engine.time + 0.7; sfx('switch_click', { position: at, volume: 0.35, rate: 0.7 }); }
      }
      if (S.add && done < 1) M?.add(S.add[0], S.add[1] * (1 - done));
      if (id === 'bulb') this._newBulbs();
      if (S.at === 'hood') T.openDoor('hood', 0, 0.8);
      if (!H.paid) { // poured in before he paid: it goes in the book, or out of the wallet
        H.paid = true;
        await this._charge(S.price, id, null);
      }
      this._letGo();
      H.obj.visible = false;
      setTimeout(() => this._home(H.obj), 20000); // Ah Kong puts a full one back
      this.eco.store();
    } finally {
      this.busy = false;
    }
  }
  _newBulbs() {
    const d = g.taxi.damage;
    if (d?.lights) d.lights.L = d.lights.R = 0;
    if (g.taxi.lights) g.taxi.lights.headDamage = 0;
  }
  async _repair() {
    const price = repairPrice(g.taxi.damage);
    if (!price || this.busy) return;
    this.busy = true;
    try {
      await this.eco.kong(SHOP.repair);
      await this._charge(price, 'repair', null);
      await g.ui.fade(true, 0.8);
      for (let i = 0; i < 5; i++) { sfx('collision_thud', { volume: 0.18, rate: 1.7 + Math.random() * 0.4 }); await wait(0.45); }
      g.taxi.damage.repair();
      this.eco.store();
      await wait(0.3);
    } catch (e) {
      console.error('[shop] repair', e);
    } finally {
      await g.ui.fade(false, 0.9);
      this.busy = false;
    }
    this.eco.kong(SHOP.repaired);
  }

  async _burn() {
    if (this.busy) return;
    this.busy = true;
    try {
      const at = this.tin.mouth.getWorldPosition(V(0, 0, 0));
      const list = this.eco.purse.cursed;
      await this.eco.hand.give({ notes: list, coins: {} }, at);
      this.eco.banish(null);
      // the last one curls black on the fire
      const n = createNote('burnt', { seed: 3, crumple: 0.7, mark: false });
      n.position.copy(at).add(V(0, 0.03, 0));
      n.rotation.set(-1.2, 0.5, 0.3);
      g.engine.scene.add(n);
      sfx('lighter', { position: at, volume: 0.5 });
      this.embers?.setIntensity?.(2.2);
      this.smoke?.setIntensity?.(1.6);
      const t0 = g.engine.time;
      while (g.engine.time - t0 < 2.6) {
        const k = (g.engine.time - t0) / 2.6;
        n.position.y = at.y + 0.03 - k * 0.12;
        n.scale.setScalar(1 - k * 0.6);
        await wait(0.03);
      }
      n.removeFromParent();
      n.userData.dispose();
      sfx('whisper', { position: at, volume: 0.35 });
      this.embers?.setIntensity?.(0.7);
      this.smoke?.setIntensity?.(0.35);
      await this.eco.kong(SHOP.burnt);
    } finally {
      this.busy = false;
    }
  }

  // ---------------------------------------------------------------- between two rides
  /** Ends when he drives off, or when he stays in the car and wants nothing (12 s), or after five minutes. */
  async visit({ alive = () => true } = {}) {
    if (!this._built()) return;
    const cursed = this.eco.purse.cursed.length, M = g.taxi.machine;
    await this.eco.kong(cursed ? SHOP.smells : M && M.oil < 0.25 ? SHOP.oil : SHOP.open);
    const from = g.taxi.root.position.clone(), t0 = g.engine.time;
    let idle = 0, last = t0;
    while (alive() && g.engine.time - t0 < 300) {
      await wait(0.2);
      const dt = g.engine.time - last;
      last = g.engine.time;
      if (g.taxi.root.position.distanceTo(from) > 6) break;
      idle = g.actions?.inTaxi && !this.busy && !this.eco.busy && !this.eco.hand.up ? idle + dt : 0;
      if (idle > 12) break;
    }
    if (this.held && !this.held.paid) this._putBack();
  }

  // ---------------------------------------------------------------- an empty tank on the road
  dry() {
    this._dry = true;
  }
  async _roadside() {
    this.busy = true;
    const E = this.eco, T = g.taxi, M = T.machine;
    try {
      await E.think(ROAD.dry);
      const opts = [];
      if (E.spare) opts.push({ key: 'spare', ...ROAD.spare });
      opts.push({ key: 'call', ...ROAD.call });
      const key = await Promise.race([g.ui.choice({ options: opts, timeout: 20, defaultKey: opts[0].key }), wait(24).then(() => opts[0].key)]);
      if (g.isDying?.()) return;
      const spare = E.spare && key !== 'call';
      if (!spare) await E.kong(ROAD.called);
      await g.ui.fade(true, 0.9);
      const pos = { object: T.root, volume: 0.5 };
      sfx('door_open', pos);
      await wait(1.1);
      if (!spare) { sfx('motorbike_pass', { ...pos, volume: 0.3 }); await wait(1.6); }
      for (let i = 0; i < 4; i++) { sfx('splash', { ...pos, volume: 0.2, rate: 1.6 }); await wait(0.55); }
      sfx('door_close', pos);
      M.add('fuel', spare ? SPARE_LITRES : CALL_LITRES);
      if (spare) E.spare = false;
      else { E.purse.debt += CALL_PRICE; E.tab.fuel = (E.tab.fuel || 0) + CALL_PRICE; }
      E.store();
      await wait(0.6);
      await g.ui.fade(false, 0.9);
      T.setControl('ignition', 'start', { source: 'economy' });
      await (spare ? E.think(ROAD.spareDone) : E.kong(ROAD.calledDone));
    } catch (e) {
      console.error('[shop] roadside', e);
      if (M.fuel < 1) M.add('fuel', 3); // whatever went wrong: he gets away from here
      g.ui.fade(false, 0.5);
    } finally {
      this.busy = false;
      this._dry = false;
      this.stuck = 0;
    }
  }

  // ---------------------------------------------------------------- the frame
  tick(dt) {
    if (g.fsm?.is('shift') && this.near) this._built();
    const H = this.held;
    if (H) this._carry(H, dt);
    if (this._dry && !this.busy && g.actions?.inTaxi && Math.abs(g.taxi.speedKmh || 0) < 1.5 && !g.monster && !g.isDying?.() && (!g.dialogue?.busy || this._waited > 6)) {
      this.stuck += dt;
      if (this.stuck > 1.2) this._roadside();
    } else this.stuck = 0;
    this._waited = this._dry && !this.busy ? (this._waited || 0) + dt : 0; // a passenger who never stops talking
  }
  _carry(H, dt) {
    if (!g.actions?.onFoot && !this.busy) return H.paid ? void (H.obj.visible = false) : this._putBack();
    H.obj.visible = true;
    H.k = clamp(H.k + dt / 0.5, 0, 1);
    const cam = g.engine.camera, o = H.obj, big = H.id === 'fuel';
    _v.set(big ? 0.2 : 0.14, (big ? -0.62 : -0.3) - H.size[1] * 0.35 + Math.sin(g.engine.time * 1.7) * 0.003, big ? -0.5 : -0.42).applyQuaternion(cam.quaternion).add(cam.position);
    _e.setFromQuaternion(cam.quaternion, 'YXZ');
    const yaw = _e.y;
    _q.setFromEuler(_e.set(0, yaw - 0.25, 0.04, 'YXZ'));
    const P = H.pour;
    if (P) { // over the filler, tipped until it is empty
      P.t += dt;
      const k = P.t / P.sec, on = smoothstep(0, 0.18, k) * (1 - smoothstep(0.92, 1, k)), tip = smoothstep(0.12, 0.3, k) * (1 - smoothstep(0.9, 0.98, k));
      const over = P.at.clone().add(V(0, P.liquid ? 0.16 : 0.02, 0));
      _v.lerp(over, on);
      if (P.liquid) _q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 1.75 * tip + Math.sin(P.t * 5) * 0.02 * tip)));
      else _q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 * on, 0, P.t * 2.4 * tip)));
    }
    const s = smoothstep(0, 1, H.k);
    o.position.lerpVectors(H.p0, _v, s);
    o.quaternion.slerpQuaternions(H.q0, _q, s);
  }
}
