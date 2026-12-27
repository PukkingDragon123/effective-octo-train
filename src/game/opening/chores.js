// Ah Kong's chores and rituals "for safety" at the KM 9 garage (data/chores.js has the lines):
//   1 shrine    the spirit house out front: take three sticks, light them at its candle, wai, plant
//               them. Skip a step and the smoke leans the wrong way (into the garage, at you).
//   2 offering  a glass of red soda and a bowl of rice, from the workbench to the gate (later the
//               soda is lower, when nobody was looking)
//   3 cloth     the three-colour cloth strips, tied on the taxi's rear-view mirror
//   4 coins     count the fare tin: there is always one coin more than you counted (an old holed one)
// Props are small, built from the props kit and real profiles (lathes, traced shapes, swept strips).
//
//   new Chores(stage, { only?: [ids] })
//     .start() (chores become doable) · .done(id) · .requiredDone() · .missing() · .finishRest()
//     .update runs on the stage
import * as THREE from 'three';
import { g } from '../context.js';
import { interact } from '../../core/Interact.js';
import { LAYERS } from '../../core/layers.js';
import { colliders } from '../../core/Colliders.js';
import { smoothstep, easeInOut, makeRng, noise } from '../../core/math.js';
import { paintedMaterial } from '../../render/index.js';
import { createOfferingTray, createSpiritHouse, createThreeColourCloth } from '../../props/shrines.js';
import { Kit, lathe, tube } from '../../props/lib/kit.js';
import { mat } from '../../props/lib/materials.js';
import { can } from '../../props/lib/small.js';
import { FONTS } from '../../ui/fonts.js';
import { lm, sfx, ground, runLines, resolve, Stage } from './common.js';
import { bus } from '../../core/Events.js';
import * as D from '../data/chores.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const UP = V(0, 1, 0);
const say = (lines) => runLines(resolve(lines || []));

/** Props that stay for the night (the tutorial and the shift start at the same garage). */
export const nightStage = new Stage();
bus.on('game:state', ({ state } = {}) => {
  if (state === 'menu' || state === 'intro') nightStage.clear();
});

// ------------------------------------------------------------------------------ small props
function incenseSticks(n = 3, seed = 3) {
  const k = new Kit(seed, { grime: 0, vary: 0.15 });
  const rng = makeRng(seed);
  const tips = [];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.006, lean = (i - (n - 1) / 2) * 0.04 + (rng() - 0.5) * 0.02;
    const top = V(x + lean * 0.3, 0.3, (rng() - 0.5) * 0.004);
    k.add(mat('wood'), tube([V(x, 0, 0), V(x + lean * 0.12, 0.11, 0), top], 0.0015, 4), { color: 0xa81c24, w: false });
    k.add(mat('wood'), tube([V(x + lean * 0.11, 0.1, 0), V(x + lean * 0.2, 0.2, 0), top], 0.0026, 5), { color: 0x6a4a30, w: false });
    tips.push(top);
  }
  const grp = k.build({ name: 'incenseSticks' });
  const tipMat = paintedMaterial({ color: 0x3a2a1a, emissive: 0xff5a1a, emissiveIntensity: 0, roughness: 0.8, brush: 0.1, name: 'incenseTip' });
  const tipGeo = lathe([[0, 0], [0.0028, 0.002], [0.0024, 0.009], [0, 0.012]], 6);
  const tipAnchor = new THREE.Object3D();
  for (const p of tips) {
    const m = new THREE.Mesh(tipGeo, tipMat);
    m.position.copy(p);
    grp.add(m);
  }
  tipAnchor.position.copy(tips[Math.floor(n / 2)]).add(V(0, 0.012, 0));
  grp.add(tipAnchor);
  return { object: grp, tipMat, tipAnchor };
}

function fareTin() {
  const k = new Kit(41, { grime: 0.5, streak: 0.4 });
  can(k, { p: [0, 0, 0], h: 0.085, rad: 0.048, color: 0x8a7448 });
  k.add(mat('metal'), lathe([[0, 0.085], [0.05, 0.085], [0.052, 0.09], [0.05, 0.095], [0, 0.096]], 18), { color: 0x6a5a3a, w: { grime: 0.5 } });
  return k.build({ name: 'fareTin' });
}
const coinGeo = (r) => lathe([[0, 0], [r, 0], [r * 1.02, 0.001], [r, 0.002], [r * 0.86, 0.0018], [0, 0.0019]], 18);
const holedCoinGeo = () => lathe([[0.004, 0], [0.012, 0], [0.0124, 0.0012], [0.012, 0.0022], [0.004, 0.0022], [0.0036, 0.0011]], 18);

// ------------------------------------------------------------------------------ the chores
export class Chores {
  constructor(stage, opts = {}) {
    this.stage = stage; // interactables (this state only)
    this.night = nightStage; // props, smoke, the per-frame life (the whole night)
    this.only = opts.only || null;
    this.active = false;
    this.flags = g.save?.flags || (g.save ? (g.save.flags = {}) : {});
    this.held = null;
    this.state = { sticks: 'none', lit: false, waied: false, offering: 'bench', cloth: 'table' };
    const G = (this.G = lm('garage'));
    this.go = G?.prop?.object || null;
    this._needed = this.only || D.CHORE_IDS;
    this._items = [];
    try {
      this._build();
    } catch (e) {
      console.warn('[chores] props failed: the chores are done for you', e);
      for (const id of this._needed) this._mark(id, 'done', true);
    }
    this.night.update((dt) => this._update(dt), 52);
    this.night.update(() => this._smokeWind(), 85); // after the particles (80) refresh their wind
    stage.add(() => {
      this._stopHands();
      // leaving the garage with something in hand: it is put where it belongs
      if (this.held) {
        const k = this.held.kind;
        this._dropHeld();
        if (k === 'sticks') this._plantSticks(true);
        else if (k === 'offering') this._placeOffering(true);
        else if (k === 'cloth') this._tieCloth(true);
      }
      this.active = false;
    });
  }

  // ---------------------------------------------------------------- public
  has(id) {
    return this._needed.includes(id);
  }
  done(id) {
    return !this.has(id) || !!this.flags['chore.' + id];
  }
  requiredDone() {
    return D.REQUIRED_CHORES.filter((id) => this.has(id)).every((id) => this.done(id));
  }
  missing() {
    return this._needed.filter((id) => !this.done(id));
  }
  start() {
    this.active = true;
    this.t0 = g.engine.time;
  }
  /** Where the objective marker points: where the held thing goes, else the next chore's thing. */
  target() {
    const wp = (o) => o?.getWorldPosition?.(new THREE.Vector3()) || null;
    const k = this.held?.kind;
    if (k === 'sticks') return wp(this.state.lit && !this.state.waied ? this.shrine?.object : this.shrine?.incenseAnchor || this.shrine?.object)?.add(V(0, this.state.lit && !this.state.waied ? 1.2 : 0, 0));
    if (k === 'offering') return wp(this.gateSpot);
    if (k === 'cloth') return wp(g.taxi?.anchors?.rearviewMirror);
    if (this.has('shrine') && !this.done('shrine')) return wp(this.shrine?.offeringAnchor || this.shrine?.object);
    if (this.has('offering') && !this.done('offering')) return wp(this.tray?.object);
    if (this.has('cloth') && !this.done('cloth')) return wp(this.strips);
    return null;
  }

  /** Ah Kong takes whatever Ton is holding out of his hands (it reappears where he puts it). */
  takeFromPlayer() {
    this._stopHands();
    const H = this.held;
    if (!H) return null;
    this._dropHeld();
    H.obj.visible = false;
    return H.kind;
  }
  /** Where Ah Kong goes to do a chore himself: [{ at: Vector3, look: Vector3 }] in order. */
  kongPlan(id) {
    const wp = (o) => o?.getWorldPosition?.(new THREE.Vector3());
    if (id === 'shrine' && this.shrine) return [{ at: this.shrine.object.localToWorld(V(0, 0, 0.95)), look: wp(this.shrine.object) }];
    if (id === 'offering' && this.tray) return [{ at: wp(this.tray.object), look: wp(this.tray.object), stop: 0.6 }, { at: wp(this.gateSpot), look: wp(this.gateSpot), stop: 0.55 }];
    if (id === 'cloth' && this.strips) {
      const mir = g.taxi?.anchors?.rearviewMirror;
      const win = g.taxi?.root ? g.taxi.root.localToWorld(V(1.35, 0, -0.45)) : null;
      return [{ at: wp(this.strips), look: wp(this.strips), stop: 0.6 }, win && { at: win, look: wp(mir) }].filter(Boolean);
    }
    return [];
  }
  /** Hide the thing he is carrying to do `id` (shown again where it ends up). */
  carry(id) {
    const o = id === 'offering' ? this.tray?.object : id === 'cloth' ? this.strips : null;
    if (o) o.visible = false;
  }
  /** Ah Kong finishes one chore (the result, right; the caller walked him there). */
  finish(id) {
    if (id === 'shrine') this._stopHands();
    if (id === 'shrine') this._plantSticks(true, false);
    else if (id === 'offering') this._placeOffering(true);
    else if (id === 'cloth') this._tieCloth(true);
    for (const o of [this.sticks?.object, this.tray?.object, this.strips]) if (o) o.visible = true;
  }
  /** Ah Kong does what is left of the required ones himself. */
  finishRest() {
    this._stopHands();
    if (!this.done('shrine')) this._plantSticks(true, false);
    if (!this.done('offering')) this._placeOffering(true);
    if (!this.done('cloth')) this._tieCloth(true);
    this._dropHeld();
  }

  // ---------------------------------------------------------------- build
  _local(obj, x, y, z, yaw = 0) {
    if (this.go) this.night.mesh(obj, this.go);
    else this.night.mesh(obj);
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    if (!this.go && this.G) {
      obj.position.applyAxisAngle(UP, this.G.yaw ?? 0).add(this.G.pos);
      obj.rotation.y += this.G.yaw ?? 0;
    }
    return obj;
  }
  _item(id, parent, pos, size, th, en, enabled, onUse, reach = 1.7, icon = 'hand') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshBasicMaterial());
    box.layers.set(LAYERS.INTERACT);
    box.position.set(pos[0], pos[1], pos[2]);
    parent.add(box);
    const it = interact.register({ id: 'chore.' + id, object: box, labelTH: th, labelEN: en, icon, reach, enabled: () => !g.actions?.busy && !this._wai && !this._planting && !this._kongOn?.(id) && enabled(), onUse });
    this.stage.add(() => {
      interact.unregister(it);
      box.removeFromParent();
      box.geometry.dispose();
    });
    return box;
  }
  _build() {
    const S = this.state;
    const can1 = () => true; // any order, any time (early counts too)
    if (this.has('shrine')) {
      const sh = createSpiritHouse({ style: 'thai', size: 0.8, seed: 23, offerings: true, age: 0.8 });
      this.shrine = sh;
      this._local(sh.object, 3.55, 0, 4.85, Math.PI + 0.5);
      sh.object.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
      // solid: you walk round the post, not through it
      try {
        const wp = sh.object.getWorldPosition(new THREE.Vector3());
        const col = colliders.addCircle(wp.x, wp.z, 0.42, { tag: 'spiritHouse' });
        this.night.add(() => colliders.remove(col));
      } catch (e) {
        /* collision optional */
      }
      if (sh.candleAnchor) this.night.light({ kind: 'candle', object: sh.candleAnchor, intensity: 1.0, distance: 3.2, glow: { size: 0.16, opacity: 0.6 } });
      const bundle = incenseSticks(5, 11).object; // lying flat on the deck, behind the glasses
      bundle.rotation.set(-Math.PI / 2, 0, Math.PI / 2 - 0.05);
      bundle.position.set(0.02, -0.006, 0);
      (sh.offeringAnchor || sh.object).add(bundle);
      const ay = sh.incenseAnchor?.position.y ?? 1.1, az = sh.incenseAnchor?.position.z ?? 0.1;
      this._item('sticks', sh.offeringAnchor || sh.object, [0.02, 0.06, 0.06], [0.42, 0.22, 0.3], 'หยิบธูปสามดอก', 'Take three incense sticks', () => S.sticks === 'none' && !this.held, () => this._takeSticks(), 2.3);
      this._item('light', sh.candleAnchor || sh.object, [0.04, 0.05, 0.03], [0.16, 0.2, 0.2], 'จุดธูป', 'Light the incense', () => this.held?.kind === 'sticks' && !S.lit, () => this._lightSticks(), 2.3);
      this._item('wai', sh.object, [0, ay + 0.38, az - 0.12], [0.62, 0.5, 0.42], 'ไหว้', 'Wai', () => !S.waied && !this.done('shrine') && (!this.held || this.held.kind === 'sticks'), () => this._doWai(), 2.6, 'pray');
      this._item('plant', sh.incenseAnchor || sh.object, [-0.04, 0.06, 0.02], [0.18, 0.2, 0.22], 'ปักธูป', 'Plant the incense', () => this.held?.kind === 'sticks' , () => this._plantByHand(), 2.3);
      if (this.done('shrine')) this._plantSticks(true, this.flags['chore.shrine'] === 'wrong', true);
    }
    if (this.has('offering')) {
      const tr = createOfferingTray();
      this.tray = tr;
      this._local(tr.object, -0.95, 0.895, -3.02, 0.4);
      this._item('offering', tr.object, [0, 0.07, 0], [0.3, 0.16, 0.2], 'หยิบน้ำแดงกับข้าว', 'Take the red soda and the rice', () => can1() && S.offering === 'bench' && !this.held, () => this._takeOffering());
      this.gateSpot = this._local(new THREE.Group(), -3.55, 0, 4.05, 0.3);
      this._item('gate', this.gateSpot, [0, 0.1, 0], [0.6, 0.3, 0.6], 'วางไว้ที่ประตู', 'Leave it by the gate', () => this.held?.kind === 'offering', () => this._placeOffering(false), 2.0);
      if (this.done('offering')) this._placeOffering(true);
    }
    const table = this.G?.anchors?.tableAnchor;
    if (this.has('cloth') && table) {
      const st = createThreeColourCloth(); // moves by itself (props/lib/cloth.js); lies on whatever is at its local z = 0
      st.rotation.set(-Math.PI / 2, 0, 0.2);
      st.position.set(-0.36, 0.001, 0.05); // whole on the table, beside the ashtray
      table.add(st);
      this.night.add(() => st.removeFromParent());
      this.strips = st;
      this._item('cloth', table, [-0.34, 0.03, 0.15], [0.2, 0.08, 0.3], 'หยิบผ้าสามสี', 'Take the coloured cloth', () => can1() && S.cloth === 'table' && !this.held, () => this._takeCloth());
      const mir = g.taxi?.anchors?.rearviewMirror;
      if (mir) this._item('tie', mir, [0, -0.02, 0], [0.3, 0.14, 0.14], 'ผูกผ้าที่กระจกมองหลัง', 'Tie it on the mirror', () => this.held?.kind === 'cloth', () => this._tieCloth(false), 2.3);
      if (this.done('cloth')) this._tieCloth(true);
    }
    if (this.has('coins') && table) {
      const tin = fareTin();
      tin.position.set(0.36, 0, -0.06);
      table.add(tin);
      this.night.add(() => tin.removeFromParent());
      this.tin = tin;
      this._item('coins', table, [0.36, 0.05, -0.06], [0.14, 0.12, 0.14], 'นับเหรียญ', 'Count the coins', () => can1() && !this.done('coins') && !this._counting && !this.held, () => this._countCoins());
    }
  }

  // ---------------------------------------------------------------- flags
  _mark(id, value = 'done', silent = false) {
    if (this.flags['chore.' + id]) return;
    this.flags['chore.' + id] = value;
    try {
      this.onMark?.(id, value);
    } catch (e) {
      /* the listener is the garage's */
    }
    try {
      g.persist?.();
    } catch (e) {
      /* ignore */
    }
    if (!silent && this.active) say(D.CHORE_DONE[id === 'shrine' && value === 'wrong' ? 'shrineWrong' : id]);
  }

  // ---------------------------------------------------------------- holding things
  _hold(kind, obj, pose) {
    this._dropHeld();
    const grip = new THREE.Object3D();
    grip.position.set(0.02, 0.02, 0.02);
    obj.add(grip);
    const from = obj.getWorldPosition(new THREE.Vector3());
    const fromQ = obj.getWorldQuaternion(new THREE.Quaternion());
    g.engine.scene.attach(obj);
    this.held = { kind, obj, grip, pose, lift: 0, k: 0, from, fromQ };
    sfx('paper_rustle', { object: obj, volume: 0.45, rate: 1.3 });
    try {
      g.player?.reach?.(grip, { hand: 'R', duration: 0.4, hold: 1e6, press: false });
    } catch (e) {
      /* cosmetic */
    }
  }
  _releaseHand() {
    const H = this.held;
    try {
      if (H) g.player?.reach?.(H.grip, { duration: 0.01, hold: 0, press: false });
    } catch (e) {
      /* cosmetic */
    }
  }
  _dropHeld() {
    if (!this.held) return;
    this._releaseHand();
    this.held.grip.removeFromParent();
    this.held = null;
  }
  /** View pose: f forward, u up, r right (camera frame) and a tilt. */
  _pose(f, u, r, tilt, out, outQ) {
    const cam = g.engine.camera;
    out.copy(cam.position).add(_v.set(r, u, -f).applyQuaternion(cam.quaternion));
    outQ.copy(cam.quaternion).multiply(_q.setFromEuler(_e.set(tilt[0], tilt[1], tilt[2], 'YXZ')));
  }

  // ---------------------------------------------------------------- 1 the spirit house
  _takeSticks() {
    const st = incenseSticks(3, 5);
    this.sticks = st;
    this.night.mesh(st.object);
    (this.shrine.offeringAnchor || this.shrine.object).getWorldPosition(_v);
    st.object.position.copy(_v);
    this.state.sticks = 'held';
    this._hold('sticks', st.object, (lift, o, q) => this._pose(0.34 - 0.1 * lift, -0.12 + 0.1 * lift, 0.03 - 0.03 * lift, [0.15 - 0.15 * lift, 0, 0], o, q));
  }
  _lightSticks() {
    const S = this.state;
    S.lit = true;
    sfx('lighter', { object: this.sticks.object, volume: 0.5 });
    this._smoke = this.night.emit('incense', { object: this.sticks.tipAnchor, count: 34, intensity: 0.7 });
    this._glow = 1;
  }
  /** A wai or a planting that is under way is broken off (Ah Kong takes over, the garage is left). */
  _stopHands() {
    if (this._wai || this._planting) g.player?.fp?.stop?.();
    if (this._wai) g.cameraRig.lookEnabled = true;
    this._wai = this._planting = null;
  }
  /** Both hands do something at the shrine: true when it was finished. Walking off breaks it off; it can never hang. */
  async _hands(run, secs) {
    const P = g.player, from = P.root.position.clone();
    let left = secs + 1.5;
    const off = this.stage.update((dt) => { if ((left -= dt) < 0 || P.root.position.distanceToSquared(from) > 1.4) P.fp?.stop?.(); }, 47);
    try {
      return (await run(P)) !== false;
    } catch (e) {
      console.warn('[chores] hands', e);
      return true;
    } finally {
      off();
    }
  }
  /** The wai key on foot (Pray.js): before the spirit house it is the chore itself. True when it was taken care of. */
  pray() {
    const sh = this.shrine?.object;
    if (this._wai || this._planting || (this.held && this.held.kind !== 'sticks')) return true;
    if (!sh || this.state.waied || this.done('shrine') || this._kongOn?.('shrine') || sh.getWorldPosition(_v).distanceTo(g.player.root.position) > 2.4) return !!this.held;
    this._doWai();
    return true;
  }
  async _doWai() {
    const S = this.state;
    if (this._wai || this._planting) return;
    this._wai = { t: 0 };
    const hands = g.player?.wai ? this._hands((P) => P.wai({ sticks: this.held?.kind === 'sticks' ? this.held.obj : null, secs: 3.2 }), 3.2) : null;
    let ok = true, over = false;
    hands?.then((r) => { ok = r; over = !r; });
    const rig = g.cameraRig;
    const p0 = rig.pitch;
    rig.lookEnabled = false;
    say(D.SHRINE_PRAYER);
    try {
      await new Promise((res) => {
        const off = this.stage.update((dt) => {
          const W = this._wai;
          if (!W || over) return res(off());
          W.t += dt;
          const k = W.t / 3.2;
          const bow = smoothstep(0.1, 0.35, k) * (1 - smoothstep(0.6, 0.9, k)) + 0.5 * smoothstep(0.38, 0.45, k) * (1 - smoothstep(0.5, 0.58, k));
          rig.pitch = p0 + (-0.5 - p0) * bow;
          if (this.held && !hands) this.held.lift = smoothstep(0, 0.2, k) * (1 - smoothstep(0.85, 1, k));
          if (k >= 1) {
            off();
            res();
          }
        }, 46);
      });
      if (hands) ok = await hands;
    } finally {
      rig.pitch = p0;
      rig.lookEnabled = true;
      ok &&= !!this._wai; // (taken over by Ah Kong meanwhile)
      this._wai = null;
      if (this.held) this.held.lift = 0;
    }
    if (!ok) return;
    S.waied = true;
    // the sticks were already planted: now it is complete
    if (S.sticks === 'planted' && !this.done('shrine')) {
      clearTimeout(this._waiWait);
      this._wrongSmoke = !S.lit;
      this._mark('shrine', S.lit ? 'done' : 'wrong');
    }
  }
  /** Where the sticks stand in the pot. */
  _inPot(o) {
    o.position.set(0, -0.02, 0);
    o.rotation.set(0, 0, 0.05);
    return o;
  }
  /** Ton puts them in the sand with his own fingers; they are the pot's as soon as they stand. */
  async _plantByHand() {
    const H = this.held, pot = this.shrine?.incenseAnchor || this.shrine?.object;
    if (H?.kind !== 'sticks' || this._planting || this._wai) return;
    if (!g.player?.plant || !pot) return this._plantSticks(false);
    this._planting = {};
    const spot = this._inPot(new THREE.Object3D());
    pot.add(spot);
    await this._hands((P) => P.plant(H.obj, spot, { onPlant: () => this._planting && this._plantSticks(false) }), 1.75);
    spot.removeFromParent();
    this._planting = null;
    if (this.held === H) { H.from.copy(H.obj.position); H.fromQ.copy(H.obj.quaternion); H.k = 0; } // he walked off with them: back up before him
  }
  _plantSticks(instant, wrong = null, quiet = false) {
    const S = this.state;
    const sh = this.shrine;
    if (!sh) return;
    if (!this.sticks) {
      this.sticks = incenseSticks(3, 5);
      this.night.mesh(this.sticks.object);
    }
    // any order is fine; only a step left out entirely counts (never lit; or no wai at all, below)
    const bad = wrong ?? !S.lit;
    const needWai = wrong == null && !instant && !bad && !S.waied;
    const st = this.sticks;
    if (this.held?.kind === 'sticks') this._dropHeld();
    const pot = sh.incenseAnchor || sh.object;
    pot.attach(st.object);
    this._inPot(st.object);
    st.tipMat.emissiveIntensity = 2.2;
    if (!this._smoke) this._smoke = this.night.emit('incense', { object: st.tipAnchor, count: 34, intensity: 0.75 });
    S.sticks = 'planted';
    this._wrongSmoke = bad;
    if (bad) {
      if (!instant) sfx('sting_low', { volume: 0.4 });
      this.flags['k.shrineWrong'] = (this.flags['k.shrineWrong'] || 0) + (quiet ? 0 : 1);
    }
    if (needWai) {
      // planted first, the wai can still come: 25 s
      clearTimeout(this._waiWait);
      this._waiWait = setTimeout(() => {
        if (this.done('shrine')) return;
        this._wrongSmoke = true;
        this._mark('shrine', 'wrong');
      }, 25000);
    } else if (!quiet) this._mark('shrine', bad ? 'wrong' : 'done', instant);
    if (!instant) sfx('bell_temple', { object: pot, volume: 0.25, rate: 1.4 });
  }

  // ---------------------------------------------------------------- 2 the offering by the gate
  _takeOffering() {
    this.state.offering = 'held';
    this._hold('offering', this.tray.object, (lift, o, q) => this._pose(0.4, -0.27, 0.02, [0.35, 0, 0], o, q));
  }
  _placeOffering(instant) {
    const T = this.tray;
    if (!T) return;
    if (this.held?.kind === 'offering') this._dropHeld();
    this.gateSpot.attach(T.object);
    T.object.position.set(0, 0, 0);
    T.object.rotation.set(0, 0.3, 0);
    T.object.getWorldPosition(_v);
    T.object.position.y += ground(_v.x, _v.z) - _v.y + 0.005;
    this.state.offering = 'gate';
    this._placedAt = g.engine.time;
    if (!instant) sfx('coins', { object: T.object, volume: 0.15, rate: 0.6 });
    this._mark('offering', 'done', instant);
  }

  // ---------------------------------------------------------------- 3 the cloth on the mirror
  _takeCloth() {
    this.state.cloth = 'held';
    this._hold('cloth', this.strips, (lift, o, q) => this._pose(0.3, -0.07, 0.08, [-0.2, 0, 0.2], o, q));
  }
  async _tieCloth(instant) {
    const st = this.strips;
    const mir = g.taxi?.anchors?.rearviewMirror;
    if (!st || !mir) return this._mark('cloth', 'done', true);
    if (this.held?.kind === 'cloth') this._dropHeld();
    this.state.cloth = 'tied';
    if (!instant) {
      const t = g.taxi;
      if (t.state.doors.fr < 0.5) t.setControl?.('door', { door: 'fr', open: 1 });
      g.player?.reach?.(mir, { hand: 'R', duration: 0.5, hold: 0.6, press: false });
      sfx('paper_rustle', { object: mir, volume: 0.4, rate: 0.8 });
      setTimeout(() => {
        if (g.actions?.onFoot && t.state.doors.fr > 0.5) t.setControl?.('door', { door: 'fr', open: 0 });
      }, 2200);
    }
    mir.add(st);
    st.position.set(0.035, -0.035, 0);
    st.rotation.set(0, 0, 0);
    this._mark('cloth', 'done', instant);
  }

  // ---------------------------------------------------------------- 4 the coins
  async _countCoins() {
    const table = this.G.anchors.tableAnchor;
    this._counting = true;
    const coinMat = paintedMaterial({ color: 0xc8c4b8, metalness: 0.8, roughness: 0.35, brush: 0.2, name: 'coin' });
    const oldMat = paintedMaterial({ color: 0x5a3a22, metalness: 0.6, roughness: 0.55, brush: 0.4, dirt: 0.6, name: 'oldCoin' });
    const coins = [];
    this.night.add(() => {
      for (const c of coins) c.removeFromParent();
      coinMat.dispose();
      oldMat.dispose();
    });
    const rng = makeRng(77);
    sfx('coins', { object: table, volume: 0.5 });
    for (let i = 0; i < 13; i++) {
      const extra = i === 12;
      if (extra) {
        await new Promise((r) => setTimeout(r, 400));
        await say(D.COIN_COUNT.counted);
        await new Promise((r) => setTimeout(r, 900));
      } else await new Promise((r) => setTimeout(r, 300));
      const m = new THREE.Mesh(extra ? holedCoinGeo() : coinGeo([0.01, 0.0115, 0.012, 0.013][Math.floor(rng() * 4)]), extra ? oldMat : coinMat);
      m.position.set(0.12 + (i % 7) * 0.032, 0.002, 0.12 + Math.floor(i / 7) * 0.035);
      m.rotation.y = rng() * 6;
      table.add(m);
      coins.push(m);
      sfx('coins', { object: m, volume: extra ? 0.18 : 0.12, rate: extra ? 0.7 : 1.6 + rng() * 0.3 });
    }
    await say(D.COIN_COUNT.extra);
    this.flags['k.extraCoins'] = (this.flags['k.extraCoins'] || 0) + 1;
    this._mark('coins', 'done');
    this._counting = false;
    // back into the tin, except the old one, which sits on the lid
    setTimeout(() => {
      for (const c of coins.slice(0, 12)) c.visible = false;
      const old = coins[12];
      if (old) old.position.set(0.36, 0.098, -0.06);
    }, 6000);
  }

  /** The planted sticks' smoke: straight up, or leaning at Ton if a step was skipped. */
  _smokeWind() {
    const sm = this._smoke?.object?.material?.uniforms?.uWindV;
    if (!sm || this.state.sticks !== 'planted') return;
    if (this._wrongSmoke && g.player?.root) {
      const toward = _v.copy(g.player.root.position).sub(this.sticks.tipAnchor.getWorldPosition(_v2)).setY(0).normalize();
      sm.value.set(toward.x * 1.5, toward.z * 1.5);
    } else sm.value.set(0, 0);
  }

  // ---------------------------------------------------------------- per frame (after the camera)
  _update(dt) {
    const t = g.engine.time;
    const H = this.held;
    if (H) {
      H.k = Math.min(1, H.k + dt / 0.45);
      const k = easeInOut(H.k);
      const o = _v2, q = new THREE.Quaternion();
      H.pose(H.lift || 0, o, q);
      H.obj.position.lerpVectors(H.from, o, k);
      H.obj.quaternion.slerpQuaternions(H.fromQ, q, k);
    }
    // incense glow and the smoke: straight up, or leaning into the garage if a step was skipped
    if (this.sticks) this.sticks.tipMat.emissiveIntensity = this.state.lit || this.state.sticks === 'planted' ? 1.8 + Math.sin(t * 7) * 0.4 : 0;
    // the soda goes down when nobody is looking
    const T = this.tray;
    if (T && this.state.offering === 'gate' && !this._sipped && t - this._placedAt > 14 && !g.cameraRig.isOnScreen(T.object.getWorldPosition(_v), -0.2)) {
      this._sipped = true;
      T.level(0.5);
      T.straw.rotation.y += 1.7;
    }
  }
}
