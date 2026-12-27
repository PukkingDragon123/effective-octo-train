// What both sides of a two-player ride share: the borrowed game state (put back on leaving), the ride's
// scenes (the customer waits, gets in, gets out), the hold screen and the small texts.
import * as THREE from 'three';
import { g } from '../game/context.js';
import { bus } from '../core/Events.js';
import { h } from '../ui/dom.js';
import { CHARACTERS } from '../game/data/characters.js';
import { weatherFor } from '../game/Clock.js';
import { Passenger } from '../game/ride/Passenger.js';
import { resetNightWorld } from '../game/death/reset.js';
import { fogFade } from '../game/ride/fx.js';
import { dropOff } from '../game/fork/Fork.js';
import { clearObjective, setObjective } from '../game/systems/Objectives.js';
import { newSaveData } from '../core/Save.js';
import { CAST, PAPERS, RIDE } from './chapter/index.js';

export const SCENES = ['drive', 'wait', 'hail', 'curb', 'board', 'aboard', 'near', 'alight', 'gone', 'end'];
const stage = (s) => SCENES.indexOf(s);
const MOOD = { drive: 'dread', wait: 'dread', aboard: 'silence', near: 'tension', gone: 'dread' };

export class Session {
  constructor(link) {
    this.link = link;
    this.active = true;
    this.scene = 'drive';
    this.offs = [];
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
    g.coop = { guest: !this.link.isHost, held: false, paper: PAPERS[this.link.isHost ? 'host' : 'guest'], onPause: (on) => this.onPause?.(on) };
    g.actions.refreshPaper();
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
    let amb = 0;
    this.onFrame((dt) => {
      if ((amb -= dt) > 0) return;
      amb = 0.5;
      const w = weatherFor(g.clock.hour), win = t.state.windows;
      g.audio?.ambience?.set?.({ hour: g.clock.hour, rain: w.rain, wind: w.wind, insideCar: true, windowsOpen: Math.max(win.fl, win.fr, win.rl, win.rr), dread: 0.25 });
    });
  }

  resetCar() {
    resetNightWorld();
    g.taxi.damage?.repair?.();
    Object.assign(g.taxi.state, { cabinLight: false, indicator: 'off', wipers: 0, radioOn: false, horn: false, glovebox: false, visor: false, locked: false });
  }

  dispose() {
    if (!this.active) return;
    this.active = false;
    const t = g.taxi, k = this.keep;
    this.link.close();
    this.note(null);
    for (const off of this.offs.splice(0)) off();
    g.dialogue.interrupt();
    t.assist = null;
    t.autopilot(null);
    t.setControlsEnabled(false);
    this.pax?.dispose();
    this.torch?.dispose();
    this.puppet?.remove();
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

  // ------------------------------------------------------------------ the ride's scenes, the same on both sides
  /** Go to a scene. now: straight there (coming back into a running ride). Returns the scene's own promise. */
  play(scene, now = false) {
    this.scene = scene;
    const n = stage(scene), p = () => this.pax;
    if (MOOD[scene]) g.audio?.music?.setMood?.(MOOD[scene], { fade: 5 });
    if (n >= stage('wait') && n < stage('alight') && !this.pax) this._customer();
    if (scene === 'wait') setObjective('pickup');
    else if (scene === 'aboard') setObjective('deliver', { th: 'ตลาดเก่า', en: '' });
    else if (n >= stage('alight')) clearObjective();
    if (scene === 'near' || now) {
      const near = scene === 'near';
      g.sky?.setFogBoost?.(near ? 2 : 1, 4);
      g.sky?.setGroundMist?.(near ? 1.8 : 1, 4);
    }
    if (now) {
      if (n >= stage('board') && n < stage('alight') && !p().seated && !p().boarding) p().seatNow();
      if (scene === 'hail') p().hail(true);
      return null;
    }
    switch (scene) {
      case 'hail': return p().hail(true);
      case 'curb':
        p().hail(false);
        return p().stepToCurb();
      case 'board': return p().board();
      case 'aboard': return !p().seated && !p().boarding ? p().seatNow() : null;
      case 'alight': {
        if (!this.pax) return null;
        const drop = dropOff(RIDE.fork), road = g.world.road;
        const to = road.sample(drop.id, Math.min(road.length(drop.id) - 4, drop.s + 22)).pos.clone();
        return p().alight({ to, fade: 5 });
      }
      case 'gone':
        this.pax?.dispose();
        this.pax = null;
        g.sky?.setFogBoost?.(1, 6);
        g.sky?.setGroundMist?.(1, 6);
        return null;
      case 'end': return this._end();
      default: return null;
    }
  }

  _customer() {
    const p = (this.pax = new Passenger({ emit() {} }, RIDE));
    p.humanoid.holdItem('coffee', 'L');
    const c = CAST[RIDE.characterId];
    g.dialogue.setSpeaker('passenger', { nameTH: c.nameTH, nameEN: c.nameEN, voice: c.voice, humanoid: p.humanoid, object: p.humanoid.root });
  }

  async _end() {
    await g.cine.fade(1, 2);
    if (!this.active) return;
    this.note('จบเที่ยวแรก');
    this.after(4.5, () => g.fsm.go('menu'));
  }

  fold(fn = null) {
    return fogFade(fn, { hold: 0.5 });
  }

  // ------------------------------------------------------------------ holding still, small texts
  /** Stop the game under one line of text (the partner is gone, or has paused). null = go on. */
  hold(line) {
    g.coop.held = !!line;
    this.note(line);
    if (line || g.coop.guest || !document.querySelector('.dlb-pause')) g.engine.paused = !!line;
  }

  /** One plain line in the middle of the screen; null takes it away. */
  note(line) {
    this._note?.remove();
    this._note = null;
    if (!line) return;
    this._note = h('div', { style: 'position:absolute;inset:auto 8% 44%;z-index:11;text-align:center;font:500 clamp(20px,1.8vw,32px)/1.6 var(--f-body);color:var(--bone-hi);text-shadow:0 2px 12px #000' }, line);
    g.ui.layer.appendChild(this._note);
  }

  /** Run fn after some seconds of real time, unless the session has ended. */
  after(seconds, fn) {
    setTimeout(() => this.active && fn(), seconds * 1000);
  }

  hints(list) {
    list.forEach((x, i) => this.after(4 + i * 7, () => g.ui.hint({ ...x, duration: 6 })));
  }
}

export const cabPoint = (v) => g.taxi.bodyInner.localToWorld(new THREE.Vector3(...v));
export const toCab = (p) => g.taxi.bodyInner.worldToLocal(p.clone()).toArray();
