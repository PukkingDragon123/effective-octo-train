// What both sides of a two-player ride share: the borrowed game state (put back on leaving), the ride's
// scenes (the customer waits, gets in, gets out), the hold screen and the small texts.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { bus } from '../core/Events.js';
import { interact } from '../core/Interact.js';
import { h } from '../ui/dom.js';
import { menuItem } from '../ui/common.js';
import { CHARACTERS } from '../game/data/characters.js';
import { weatherFor } from '../game/Clock.js';
import { Passenger } from '../game/ride/Passenger.js';
import { resetNightWorld } from '../game/death/reset.js';
import { fogFade } from '../game/ride/fx.js';
import { dropOff } from '../game/fork/Fork.js';
import { clearObjective, setObjective } from '../game/systems/Objectives.js';
import { newSaveData } from '../core/Save.js';
import { programsReady, startPrograms, warmDraws } from '../render/programs.js';
import { until } from '../game/util.js';
import { Torch } from './cab.js';
import { Pass } from './pass.js';
import { CAST, EVENTS, PAPERS, RIDES } from './protocol.js';

export const SCENES = ['drive', 'wait', 'hail', 'curb', 'board', 'aboard', 'near', 'alight', 'gone', 'end'];
const stage = (s) => SCENES.indexOf(s);
const MOOD = { drive: 'dread', wait: 'dread', aboard: 'silence', near: 'tension', gone: 'dread' };

export class Session {
  constructor(link) {
    this.link = link;
    this.active = true;
    this.scene = 'drive';
    this.offs = [];
    this.guest = !link.isHost;
    this.stopped = new Promise((r) => (this._stop = r)); // resolves when the session ends
  }

  // ------------------------------------------------------------------ borrow and give back
  setup() {
    const t = g.taxi;
    Object.assign(CHARACTERS, CAST);
    this.keep = {
      save: g.save, persist: g.persist, player: g.player, speaker: g.dialogue.speakers.get('player'), leanAmount: g.cameraRig.leanAmount,
      onReach: t.onReach, onWipeGlass: t.onWipeGlass, wear: t.machine.wear, machine: t.machine.toJSON(), taxi: { ...t.state, windows: { ...t.state.windows }, doors: { ...t.state.doors } },
    };
    // nothing of this night is written down
    g.save = newSaveData();
    g.persist = () => {};
    g.coop = { guest: this.guest, held: false, paper: null, onPause: (on) => this.onPause?.(on) };
    this.setRide(0);
    g.actions.setEnabled(true);
    g.actions.setAllowed({ paper: true, amulet: false, vehicle: false, inspect: true });
    g.postfx.params.fade = 1;
    g.cameraRig.release(0.01);
    g.cameraRig.setFocus(null);
    clearObjective();
    this.resetCar();
    t.machine.reset();
    t.machine.wear = false;
    Object.assign(t.state, { keyInserted: true, ignition: 'on', engineOn: true, handbrake: false, gear: g.settings.get('transmission') === 'manual' ? 'N' : 'D', headlights: 'low' });
    t.physicsSim.rpm = 900;
    bus.emit('taxi:engine', { on: true });
    t.setSeatWeight('frontPassenger', 60);
    t.setFog('fl', 0.3); // two people breathing: the friend's window keeps misting over
    g.clock.frozen = false;
    g.clock.autoWeather = true;
    g.clock.set(21.2);
    g.sky?.setFogBoost?.(1, 0.1);
    g.sky?.setGroundMist?.(1, 0.1);
    g.ui.setCrosshair?.(true);
    g.input.setWantPointerLock(true);
    this.onFrame((dt) => this.pax?.update(dt), 0);
    // nothing else asks for a hand while both hold their keys, or while he sleeps
    this.onFrame(() => {
      const free = this.together?.now?.kind !== 'both' && !this.tired?.asleep;
      if (free !== interact.enabled) interact.enabled = free;
    }, 4.5);
    this.offs.push(() => (interact.enabled = true));
    let amb = 0;
    this.onFrame((dt) => {
      if ((amb -= dt) > 0) return;
      amb = 0.5;
      const w = this.weather || weatherFor(g.clock.hour), win = t.state.windows;
      g.audio?.ambience?.set?.({ hour: g.clock.hour, rain: w.rain, wind: w.wind, insideCar: true, windowsOpen: Math.max(win.fl, win.fr, win.rl, win.rr), dread: 0.25 });
    });
  }

  resetCar() {
    resetNightWorld();
    g.taxi.damage?.repair?.();
    Object.assign(g.taxi.state, { cabinLight: false, indicator: 'off', wipers: 0, radioOn: false, horn: false, glovebox: false, visor: false, locked: false });
  }

  /** The two in front (one of them oneself), the torch, what they hand each other. `ready` resolves when all of it is on the card. */
  seat(friend, driver) {
    Object.assign(this, { friendBody: friend, driverBody: driver });
    const chips = g.snacks.chips;
    if (chips.state === 'gone') chips.refill();
    g.snacks.can = () => false; // (the bag is handed over here, not taken)
    this.torch = new Torch(friend.work);
    this.pass = new Pass({ friend, driver, guest: this.guest });
    // hands on the amulet: a little gold in the picture and a hum, more of it when both do it
    let was = 0, hum = null;
    const gold = (n) => {
      if (n === was) return;
      g.cine.amulet(n && 0.05 + 0.07 * n, 0.8);
      if (!was && n) hum = g.audio?.loop?.('amulet_hum', { object: friend.humanoid.root, volume: 0.25 });
      else if (!n) hum?.stop?.(0.6);
      was = n;
    };
    this.onFrame(() => gold(!!friend.work.praying + !!driver.work.holding('amulet')), 57);
    this.offs.push(() => gold(0));
    const hidden = [friend.work.amulet = friend.humanoid.holdItem('amulet', 'R'), this.pass.crisp].filter(Boolean);
    hidden[0].visible = false;
    const all = [this.puppet.root, this.torch.holder, this.pass.T.coffee.o, ...hidden];
    for (const o of all) startPrograms(o);
    this.warm = until(() => !this.active || all.every(programsReady), 12).then(() => this.active && warmDraws(hidden, { batch: 6, wait: 3, limit: 3 }));
  }

  dispose() {
    if (!this.active) return;
    this.active = false;
    this._stop();
    const t = g.taxi, k = this.keep;
    this.link.close();
    this.note(null);
    for (const off of this.offs.splice(0)) off();
    g.dialogue.interrupt();
    t.assist = null;
    t.autopilot(null);
    t.setControlsEnabled(false);
    this.pax?.dispose();
    this.old?.dispose();
    this.pass?.dispose();
    this.torch?.dispose();
    this.work?.dispose();
    this.puppet?.remove();
    delete g.snacks.can;
    g.dialogue.removeSpeaker('nat');
    g.dialogue.removeSpeaker('passenger');
    g.dialogue.speakers.set('player', k.speaker);
    this.resetCar();
    t.machine.load(k.machine);
    t.machine.wear = k.wear;
    Object.assign(t.state, { engineOn: k.taxi.engineOn, ignition: k.taxi.ignition, keyInserted: k.taxi.keyInserted, headlights: k.taxi.headlights });
    t.onReach = k.onReach;
    t.onWipeGlass = k.onWipeGlass;
    g.player = k.player;
    g.cameraRig.leanAmount = k.leanAmount;
    g.save = k.save;
    g.persist = k.persist;
    g.coop = null;
    g.engine.paused = false;
    g.actions.refreshPaper();
    g.actions.setAllowed({ paper: true, amulet: true, vehicle: true, inspect: true });
    g.ui.hint?.(null);
    clearObjective();
  }

  onFrame(fn, order = 0, opts) {
    this.offs.push(g.engine.onUpdate(fn, order, opts));
  }
  onBus(name, fn) {
    this.offs.push(bus.on(name, fn));
  }

  // ------------------------------------------------------------------ rides
  /** RIDES[i] and the halves of the paper that go with it. The customer is built out of sight; resolves when he can be shown. */
  async setRide(i) {
    this.rideIndex = i;
    this.ride = RIDES[i] || null;
    if (this.pax) {
      this.old?.dispose();
      this.old = this.pax; // (still walking away)
      this.pax = null;
    }
    g.coop.paper = PAPERS[Math.min(i, PAPERS.length - 1)][this.guest ? 'guest' : 'host'];
    g.actions.refreshPaper();
    if (i > 0) {
      g.audio?.play?.('paper_rustle', { volume: 0.5, rate: 0.9 });
      g.ui.hint({ th: 'กระดาษมีข้อใหม่', keys: ['paper'], duration: 6, force: true });
    }
    if (!this.ride?.pickup) return;
    const p = this._customer(), root = p.humanoid.root;
    root.visible = false;
    startPrograms(root);
    await until(() => !this.active || p.disposed || programsReady(root), 12);
    if (this.active && !p.disposed && !root.visible) await warmDraws([root], { batch: 6, wait: 3, limit: 3 });
    if (!root.visible) root.visible = this.pax === p && this.scene !== 'drive' && this.scene !== 'gone';
  }

  /** One of the chapter's own stagings (chapter/events.js). */
  async event(name, v = 0) {
    try {
      return await EVENTS[name](this, v);
    } catch (e) {
      console.error('[coop] event', name, e);
    }
  }

  // ------------------------------------------------------------------ the ride's scenes, the same on both sides
  /** The other one's body in the cab, and one's own. */
  get partner() {
    return this.puppet;
  }
  get me() {
    return g.player;
  }

  /** Go to a scene. now: straight there (coming back into a running ride). Returns the scene's own promise. */
  play(scene, now = false) {
    this.scene = scene;
    const n = stage(scene), here = n >= stage('wait') && n < stage('alight');
    if (MOOD[scene]) g.audio?.music?.setMood?.(MOOD[scene], { fade: 5 });
    if (here && this.ride?.pickup && !this.pax) this._customer();
    const p = here || scene === 'alight' ? this.pax : null;
    if (p && here) p.humanoid.root.visible = true;
    if (scene === 'wait' && p) setObjective('pickup');
    else if (scene === 'aboard' && this.ride?.place) setObjective('deliver', this.ride.place);
    else if (n >= stage('alight')) clearObjective();
    if (scene === 'near' || now) {
      const near = scene === 'near';
      g.sky?.setFogBoost?.(near ? 2 : 1, 4);
      g.sky?.setGroundMist?.(near ? 1.8 : 1, 4);
    }
    if (now) {
      if (p && n >= stage('board') && !p.seated && !p.boarding) p.seatNow();
      if (scene === 'hail') p?.hail(true);
      return null;
    }
    if (scene === 'gone') {
      const o = this.old || this.pax;
      if (o === this.pax) this.pax = null;
      this.old = null;
      o?.dispose();
      g.sky?.setFogBoost?.(1, 6);
      g.sky?.setGroundMist?.(1, 6);
      return null;
    }
    if (scene === 'end') return this._end();
    if (!p) return null;
    switch (scene) {
      case 'hail': return p.hail(true);
      case 'curb':
        p.hail(false);
        return p.stepToCurb();
      case 'board': return p.board();
      case 'aboard': return !p.seated && !p.boarding ? p.seatNow() : null;
      case 'alight': {
        // the living go up the village lane, the dead on through the gate (as in Fork.js)
        const drop = dropOff(this.ride.fork), road = g.world.road, home = this.ride.identity === 'human';
        const at = road.sample(drop.id, Math.min(road.length(drop.id) - 4, drop.s + (home ? 4 : 22))), to = at.pos.clone();
        if (home) to.addScaledVector(at.right, -9);
        return p.alight({ to, fade: this.ride.fade ?? (home ? 0 : 5) });
      }
      default: return null;
    }
  }

  _customer() {
    const R = this.ride, p = (this.pax = new Passenger({ emit() {} }, R));
    if (R.hold) p.humanoid.holdItem(...R.hold);
    const c = CAST[R.characterId];
    g.dialogue.setSpeaker('passenger', { nameTH: c.nameTH, nameEN: c.nameEN, voice: c.voice, humanoid: p.humanoid, object: p.humanoid.root });
    return p;
  }

  async _end() {
    await g.cine.fade(1, 2.5);
    if (this.active) this.after(1, () => g.fsm.go('menu'));
  }

  fold(fn = null) {
    return fogFade(fn, { hold: 0.5 });
  }

  // ------------------------------------------------------------------ holding still, small texts
  /** Stop the game under one line of text (the partner is gone, or has paused). null = go on. */
  hold(line, items) {
    g.coop.held = !!line;
    if (g.qte?.ui?.el) g.qte.ui.el.style.visibility = line ? 'hidden' : '';
    this.note(line, items);
    if (line || g.coop.guest || !document.querySelector('.dlb-pause')) g.engine.paused = !!line;
  }

  /** One plain line in the middle of the screen, and after a while what else one can do: [[th, fn]]. null takes it away. */
  note(line, items = [], after = 8) {
    clearTimeout(this._noteT);
    if (this._noteCtx) g.ui.nav.remove(this._noteCtx);
    this._note?.remove();
    this._note = this._noteCtx = null;
    if (!line) return;
    const list = h('nav', { class: 'dlb-list', style: 'align-items:center;margin-top:1.2em' });
    this._note = h('div', { style: 'position:absolute;inset:38% 8% auto;z-index:11;display:flex;flex-direction:column;align-items:center;text-align:center;white-space:pre-line;font:500 clamp(20px,1.8vw,32px)/1.6 var(--f-body);color:var(--bone-hi);text-shadow:0 2px 12px #000', attrs: { lang: 'th', role: 'status' } }, line, list);
    g.ui.layer.appendChild(this._note);
    if (!items.length) return;
    this._noteT = setTimeout(() => {
      if (!this.active || !list.isConnected) return;
      list.append(...items.map(([th, onSelect]) => menuItem(g.ui.nav, { th, en: '', onSelect })));
      this._noteCtx = g.ui.nav.push({ root: list, modal: true, name: 'coop-note' });
    }, after * 1000);
  }

  /** Run fn after some seconds of real time, unless the session has ended. */
  after(seconds, fn) {
    setTimeout(() => this.active && fn(), seconds * 1000);
  }

  hints(list) {
    list.forEach((x, i) => this.after(4 + i * 7, () => g.ui.hint({ ...x, duration: 6 })));
  }
}

/** Out of a night whose other half is not there. */
export const LEAVE = ['กลับหน้าหลัก', () => g.fsm.go('menu')];

export const cabPoint = (v) => g.taxi.bodyInner.localToWorld(new THREE.Vector3(...v));
export const toCab = (p) => g.taxi.bodyInner.worldToLocal(p.clone()).toArray();
/** the friend's window is still on its way */
export const turning = () => { const w = g.taxi.controls.windowDrive.fl; return !!w && Math.abs(w.target - g.taxi.state.windows.fl) > 0.01; };
