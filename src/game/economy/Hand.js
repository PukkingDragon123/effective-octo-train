// The wallet in Ton's hands: he opens it, draws one note after another and holds it against the light, takes a
// fare and puts it away, lays money down. Everything he handles is the real thing (src/props/economy).
import * as THREE from 'three';
import { g } from '../context.js';
import { wait } from '../util.js';
import { bus } from '../../core/Events.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { createNote, createCoin, createLeaf, createWallet, loadMoneyAssets, LAMP, NOTE_W, NOTE_H } from '../../props/economy/index.js';
import { registerHeldSheet } from '../../characters/glb/rulesSheet.js';
import { heldSheet } from '../../characters/glb/grip.js';
import { MONEY } from './lines.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sfx = (id, o = {}) => g.audio?.play?.(id, { volume: 0.6, ...o });
const TWO_PI = Math.PI * 2;

export class Hand {
  constructor(eco) {
    this.eco = eco;
    this.k = 0; // 0 in the pocket .. 1 open in front of him
    this.up = false;
    this.scene = false; // a fare / payment runs: the key does nothing
    this.note = null; // the thing in the right hand: { obj, k, to:'look'|'wallet'|'out', data, t }
    this.at = -1;
    g.engine.onUpdate((dt) => this._place(dt), 56, { always: true });
    // after the body has decided what it holds (PlayerBody, 15), before the hands are solved (20)
    g.engine.onUpdate(() => {
      const p = g.player;
      if (this._left && p && !p.held && p.humanoid) p.humanoid.holdReq = { side: 'L', at: 'read' };
    }, 18);
  }

  async ready() {
    await loadMoneyAssets();
    if (this.wallet) return;
    this.wallet = createWallet();
    this.wallet.visible = false;
    g.engine.scene.add(this.wallet);
    this.corner = new THREE.Object3D();
  }

  /** Free to use the hands? */
  can() {
    const A = g.actions;
    return !this.scene && !A?.busy && !A?.paper?.up && !A?.amulet?.held && !g.isDying?.() && !g.monster && !g.player?.held && g.player?.vehicle !== g.bike && !(g.cameraRig?.cineBlendTarget > 0.5);
  }

  stack() {
    return this.eco.purse.notes.filter((n) => n !== this.note?.data).map((n) => ({ kind: n.v, seed: n.id, crumple: n.crumple * 0.25, mark: !n.ghost, wet: n.ghost ? 0.5 : 0 }));
  }
  refresh() {
    this.wallet?.userData.setStack(this.stack());
  }

  async open() {
    if (this.up) return;
    await this.ready();
    this.up = true;
    this.at = -1;
    this.refresh();
    this.wallet.visible = true;
    if (heldSheet.root !== this.wallet) this._before = { root: heldSheet.root, L: heldSheet.L, R: heldSheet.R };
    registerHeldSheet(this.wallet, ...this.wallet.userData.size);
    sfx('paper_rustle', { volume: 0.4, rate: 0.75 });
    bus.emit('player:wallet', { open: true });
  }
  close() {
    if (!this.up) return;
    this.up = false;
    this._tuck();
    sfx('paper_rustle', { volume: 0.35, rate: 0.7 });
    bus.emit('player:wallet', { open: false });
  }

  /** The key: open -> note after note against the light -> away. */
  async press() {
    if (!this.up) {
      if (!this.can()) return;
      await this.open();
      this.eco.opened();
      return;
    }
    if (this.scene || this.k < 0.85) return;
    const list = this.eco.purse.notes;
    this._tuck();
    if (++this.at >= list.length) return this.close();
    this._draw(list[this.at]);
  }

  /** Draw a note from the wallet and hold it up. */
  _draw(n) {
    const turned = n.ghost && n.seen > 0;
    const leaf = turned && n.ghost === 'leaf';
    const obj = leaf ? new THREE.Group().add(createLeaf({ dry: 1 })) : createNote(turned ? n.ghost : n.v, { seed: n.id, crumple: n.crumple * 0.55, wet: n.ghost ? 0.8 : n.wet, hair: !!n.ghost && !turned, mark: !n.ghost });
    this._take(obj, n, this.wallet);
    this.refresh();
    n.seen = (n.seen || 0) + 1;
    sfx('paper_rustle', { volume: 0.5, rate: 1.35 });
    if (!n.ghost) return;
    const say = (l) => setTimeout(() => this.note?.data === n && this.eco.think(l), 1400);
    if (turned) {
      sfx(n.ghost === 'bloody' ? 'wet_squelch' : 'whisper', { volume: 0.4 });
      say(MONEY.turned[n.ghost]);
      this.eco.told();
    } else {
      sfx('breath_neck', { volume: 0.35 });
      say(this._lit() > 0.4 ? MONEY.noMark : MONEY.cold);
    }
  }
  /** something is in the right hand now; from: where it starts (Object3D) */
  _take(obj, data, from) {
    this._drop();
    g.engine.scene.add(obj);
    from.updateWorldMatrix(true, false);
    this.note = { obj, data, k: 0, t: 0, to: 'look', p0: from.getWorldPosition(V(0, 0, 0)), q0: from.getWorldQuaternion(new THREE.Quaternion()) };
    obj.position.copy(this.note.p0);
    this.wallet.add(this.corner); // (a sheet grip: thumb in front, fingers behind; heldSheet.R follows the note)
    g.player?.reach?.(this.corner, { hand: 'R', duration: 0.35, hold: 1e6, press: false });
  }
  /** back into the wallet */
  _tuck() {
    if (this.note) Object.assign(this.note, { to: 'wallet', t: 0, p1: this.note.obj.position.clone(), q1: this.note.obj.quaternion.clone() });
  }
  _drop() {
    const n = this.note;
    if (!n) return;
    this.note = null;
    n.obj.removeFromParent();
    n.obj.userData.dispose?.();
    if (this.up) this.refresh();
    n.done?.();
  }
  _release() {
    g.player?.reach?.(this.corner, { hand: 'R', duration: 0.01, hold: 0, press: false });
  }

  /** how much light there is behind a note held up: the cabin lamp, or the lamps of the garage */
  _lit() {
    if (g.actions?.inTaxi) return clamp(0.12 + (g.taxi?.cabinBrightness ?? 0), 0, 1);
    return this.eco.shop?.near ? 0.9 : 0.3;
  }

  _place(dt) {
    if (!this.wallet) return;
    if (this.up && !this.scene && !this.can()) this.close();
    this.k = clamp(this.k + (this.up ? dt / 0.75 : -dt / 0.55), 0, 1);
    const on = this.k > 0.001, W = this.wallet;
    if (on !== this._shown) {
      this._shown = on;
      W.visible = on;
      if (!on) {
        this._left = false;
        this._drop();
        this._release();
        if (g.player?.humanoid && !g.player.held) g.player.humanoid.holdReq = null;
        if (heldSheet.root === W && this._before) Object.assign(heldSheet, this._before);
      }
    }
    if (!on) return;
    const cam = g.engine.camera, t = g.engine.time, a = smoothstep(0, 1, this.k);
    const N = this.note;
    const low = (this._low = damp(this._low || 0, N && N.to === 'look' ? 1 : 0, 6, dt)); // he lowers the wallet while he looks at a note
    const sway = Math.sin(t * 1.6) * 0.0022;
    this._left = this.k > 0.12;
    const seat = g.actions?.inTaxi ? 1 : 0;
    this._pose(W, 0.22 + 0.15 * a, -0.38 + 0.225 * a - 0.035 * low + 0.02 * seat + sway, -0.04 * a, -1.1 + 0.72 * a - 0.18 * low, 0.04, 0.03);
    W.userData.open(smoothstep(0.35, 0.95, this.k));
    LAMP.value.w = 0;
    if (!N) return;
    N.t += dt;
    if (N.to === 'look') {
      N.k = clamp(N.t / 0.55, 0, 1);
      const k = smoothstep(0, 1, N.k), o = N.obj;
      _q.copy(o.quaternion);
      this._pose(o, 0.37, -0.005 + sway * 1.3 + (N.lift || 0), -0.015, // (an easy reading distance, the elbow by his side)
        -0.1 + Math.sin(t * 0.8) * 0.03, Math.sin(t * 0.55) * 0.1, 0.035);
      _w.copy(o.position);
      _q.copy(o.quaternion);
      o.position.lerpVectors(N.p0, _w, k);
      o.position.y += Math.sin(k * Math.PI) * 0.03;
      o.quaternion.slerpQuaternions(N.q0, _q, k);
      // the light stands behind it: the paper glows, and the elephant is there or it is not
      _v.set(0.02, 0.05, -0.6).applyQuaternion(cam.quaternion).add(cam.position);
      LAMP.value.set(_v.x, _v.y, _v.z, this._lit() * smoothstep(0.5, 1, N.k));
    } else {
      const k = clamp(N.t / 0.4, 0, 1), s = smoothstep(0, 1, k);
      const to = N.to === 'wallet' ? W.localToWorld(_w.set(0, 0.012, 0)) : _w.copy(N.dest);
      N.obj.position.lerpVectors(N.p1, to, s);
      if (N.to === 'wallet') N.obj.quaternion.slerpQuaternions(N.q1, W.getWorldQuaternion(_q), s);
      if (N.to === 'wallet' && k > 0.8) N.obj.scale.setScalar(1 - (k - 0.8) * 0.4);
      if (k >= 1) {
        this._drop();
        this._release();
        return;
      }
    }
    this._grip(N.obj);
  }
  /** the right edge of what he holds, in the wallet's space: thumb and index finger pinch it there */
  _grip(o) {
    const W = this.wallet, E = heldSheet.R;
    if (heldSheet.root !== W || !E) return;
    W.updateWorldMatrix(true, false);
    o.updateWorldMatrix(true, false);
    W.worldToLocal(o.localToWorld(E.pos.set(NOTE_W * 0.5 - 0.013, -NOTE_H * 0.2, 0)));
    W.worldToLocal(o.localToWorld(E.along.set(NOTE_W * 0.5 - 0.013 - 0.045, -NOTE_H * 0.2 + 0.09, 0))).sub(E.pos).normalize();
    W.worldToLocal(o.localToWorld((E.normal ||= V(0, 0, 0)).set(NOTE_W * 0.5 - 0.013, -NOTE_H * 0.2, -0.1))).sub(E.pos).normalize(); // away from him: the index finger is behind the note
    E.pinch = true;
    this.corner.position.copy(E.pos);
  }
  _pose(o, f, u, r, pitch, yaw, roll) {
    const cam = g.engine.camera;
    o.position.copy(_v.set(r, u, -f).applyQuaternion(cam.quaternion)).add(cam.position);
    o.quaternion.copy(cam.quaternion).multiply(_q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ')));
  }

  /** A scene owns the hands: anything he was holding goes away first. */
  async _begin() {
    if (this.scene) return false;
    await this.ready();
    this.scene = true;
    g.actions?.lowerPaper?.();
    g.actions?.holdAmulet?.(false);
    return true;
  }
  _end() {
    this.close();
    this.scene = false;
  }
  /** wait, but never past a death or a state change */
  async _w(s) {
    const t0 = g.engine.time, r0 = performance.now();
    while (g.engine.time - t0 < s && !g.isDying?.() && performance.now() - r0 < s * 4000) await wait(0.05);
  }
  _palm(coins) {
    const grp = new THREE.Group();
    coins.forEach((v, i) => {
      const c = createCoin(v), a = i * 2.4, r = 0.0065 * Math.sqrt(i);
      c.position.set(Math.cos(a) * r, -0.01 + Math.sin(a) * r * 0.8, 0.002 + i * 0.0011);
      c.rotation.set(Math.PI / 2 - 0.25 + Math.sin(i * 5) * 0.2, (i * 1.7) % TWO_PI, 0);
      c.visible = false;
      grp.add(c);
    });
    return grp;
  }

  /**
   * Money comes to him. plan: fares.js; from: Object3D (the giver's hand, the seat). Coins are counted out one by one.
   * thought: the line he thinks while he looks at it.
   */
  async receive(plan, given, from, thought) {
    if (!(await this._begin())) return;
    try {
      const coins = [];
      for (const v of [10, 5, 1]) for (let i = 0; i < Math.min(14, plan.coins?.[v] || 0); i++) coins.push(v);
      for (let i = 0; i < (plan.salung || 0); i++) coins.push('salung');
      await this.open();
      await this._w(0.55);
      let spoke = false;
      const think = () => { if (!spoke && thought) this.eco.think([{ who: 'player', th: thought.th, en: thought.en, tone: 'thought' }]); spoke = true; };
      for (const n of given) {
        const src = given.length > 1 ? n.crumple * 0.55 : n.crumple * 0.8;
        this._take(createNote(n.v, { seed: n.id, crumple: src, wet: n.wet || (n.ghost ? 0.6 : 0), hair: !!n.ghost, mark: !n.ghost }), n, from);
        sfx('paper_rustle', { volume: 0.7 });
        await this._w(0.7);
        think();
        await this._w(given.length > 2 ? 0.7 : 1.7);
        this._tuck();
        await this._w(0.45);
      }
      if (coins.length) {
        const palm = this._palm(coins);
        this._take(palm, null, from);
        this.note.lift = -0.045;
        const step = Math.min(0.28, 2.6 / coins.length);
        for (const c of palm.children) {
          if (!c.isMesh) continue;
          c.visible = true;
          sfx('coins', { volume: 0.35, rate: 1.1 + Math.random() * 0.3 });
          await this._w(step);
        }
        think();
        await this._w(1.1);
        this._tuck();
        sfx('coins', { volume: 0.5 });
        await this._w(0.45);
      }
      if (!given.length && !coins.length) think();
      this.refresh();
      await this._w(0.35);
    } finally {
      this._end();
    }
  }

  /** Money leaves him: used = Purse.take()'s result (or a ghost note he offers); dest: Vector3 where he lays it. */
  async give(used, dest) {
    if (!(await this._begin())) return;
    try {
      await this.open();
      await this._w(0.8);
      const items = used.notes.slice(0, 4).map((n) => createNote(n.v, { seed: n.id, crumple: (n.crumple || 0) * 0.5, wet: n.wet || 0, mark: !n.ghost, hair: !!n.ghost }));
      const coins = [];
      for (const v of [10, 5, 1]) for (let i = 0; i < Math.min(6, used.coins?.[v] || 0); i++) coins.push(v);
      if (coins.length) { const p = this._palm(coins); p.children.forEach((c) => (c.visible = true)); p.userData.coin = true; items.push(p); }
      for (const o of items) {
        this._take(o, null, this.wallet);
        sfx(o.userData.coin ? 'coins' : 'paper_rustle', { volume: 0.55 });
        await this._w(0.6);
        const N = this.note;
        if (N) {
          const cam = g.engine.camera;
          N.dest = dest && dest.distanceTo(cam.position) < 1.6 ? dest.clone() : _v.set(0.1, -0.22, -0.55).applyQuaternion(cam.quaternion).add(cam.position).clone();
          Object.assign(N, { to: 'out', t: 0, p1: N.obj.position.clone(), q1: N.obj.quaternion.clone() });
        }
        await this._w(0.45);
      }
      if (used.change) sfx('coins', { volume: 0.45 });
      this.refresh();
      await this._w(0.25);
    } finally {
      this._end();
    }
  }
}
