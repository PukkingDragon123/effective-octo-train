// The night shift (engineer B): free driving, the nine rides in order, the fork, the loop.
//   enter({ ride, hour, free, debug, restart, timeSkip })
//     ride: index into PASSENGERS (default saves.data.rideIndex) · hour: clock (default: that ride's hour)
//     free: start a long way before the pickup (free drive) · debug: URL start (always places the taxi)
//   Each ride: Ride.pickup() → Ride.ride() → resolveFork() → chapter card (Thai hour only) → autosave.
//   Ride 9 ends in the finale (Finale.js) and A's EndingState({ id }).
//   Every frame: the ride, C's encounter director (g.director.update unless director.selfUpdate),
//   the ambience bed and the phase music.
import * as THREE from 'three';
import { INTERLUDES } from '../data/interludes.js';
import { kongWalk, kongSit, offTheRoad } from '../opening/kong.js';
import { writeMonsterRules, teachRule, nextRule } from '../systems/Fairness.js';
import { interact } from '../../core/Interact.js';
import { LAYERS } from '../../core/layers.js';
import { resolveLines } from '../data/logic.js';
import { setObjective, setObjectiveTarget } from '../systems/Objectives.js';
import { objectiveDone } from '../systems/Objectives.js';
import { restStop } from '../systems/RestStop.js';
import { saveCheckpoint } from '../systems/Checkpoint.js';
import { pickupLandmark } from '../ride/pickup.js';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { clamp } from '../../core/math.js';
import { wait } from '../util.js';
import { installGameplayB } from '../ride/install.js';
import { Ride } from '../ride/Ride.js';
import { taxiRoad, placeTaxi, mainS, teleportAlong, fogFade } from '../ride/fx.js';
import { resolveFork } from '../fork/Fork.js';
import { weatherFor } from '../Clock.js';
import { PASSENGERS } from '../data/passengers.js';
import { CHAPTERS, CHAPTER_TITLE_MAX_LOOP } from '../data/worldtext.js';

function phaseMood(hour, aboard) {
  if (hour < 23) return aboard ? 'silence' : 'dread';
  if (hour < 26) return 'surreal';
  if (hour < 27) return 'calm';
  if (hour < 28) return 'nostalgic';
  return 'dawn';
}

function ensureRunning(t) {
  const s = t.state;
  if (!s.engineOn) {
    s.keyInserted = true;
    s.ignition = 'on';
    s.engineOn = true;
    t.physicsSim.rpm = 900;
    bus.emit('taxi:engine', { on: true });
  }
  s.handbrake = false;
  if (g.settings.get('transmission') === 'manual') {
    if (!['1', '2', '3', '4', '5', 'N', 'R'].includes(s.gear)) s.gear = 'N';
  } else if (s.gear !== 'D') s.gear = 'D';
  if (s.headlights === 'off') s.headlights = 'low';
  for (const d of ['fl', 'fr', 'rl', 'rr', 'trunk']) if (s.doors[d] > 0.01) t.openDoor(d, 0, 0.01);
}

export const ShiftState = {
  name: 'shift',
  ride: null,
  rideIndex: 0,
  _runToken: 0,
  _retired: [],

  async enter(params = {}) {
    installGameplayB();
    const save = g.save;
    if (!save) {
      console.warn('[shift] no save loaded');
      return;
    }
    save.flags ||= {};
    save.deaths ||= [];
    const idx = clamp(Math.floor(params.ride ?? save.rideIndex ?? 0), 0, PASSENGERS.length - 1);
    const data = PASSENGERS[idx];
    this.rideIndex = idx;
    save.stage = 'shift';
    save.rideIndex = idx;
    const t = g.taxi;
    // ---- the clock -------------------------------------------------------------------------------
    const cur = g.clock.hour;
    const hour = params.hour ?? (cur >= data.hour && cur < data.hour + 0.95 ? cur : data.hour);
    g.clock.frozen = false;
    g.clock.autoWeather = true;
    if (Math.abs(g.clock.hour - hour) > 0.05) g.clock.set(hour);
    save.hour = Math.floor(hour);
    // ---- the taxi: keep it if it is already on the way to this pickup, else place it --------------
    const stopS = mainS(pickupLandmark(data.pickupAt || data.pickup).stopPos);
    const r = taxiRoad();
    const cp = params.checkpoint && (params.checkpoint.kind === 'ride' || params.checkpoint.kind === 'fork') ? params.checkpoint : null;
    this._cp = cp;
    const keep = !cp && !params.respawn && !params.debug && !params.free && r && r.id === 'main' && stopS - r.s > 20 && stopS - r.s < 900;
    if (cp) {
      // back at the checkpoint, under the black: in the lane, stopped, engine running
      g.postfx.params.fade = 1;
      placeTaxi('main', Number.isFinite(cp.s) ? cp.s : stopS + 4, 0);
      ensureRunning(t);
      g.cine.fade(0, 1.8);
    } else if (!keep) {
      const back = params.free ? 520 : 170;
      const black = !params.debug;
      if (black) g.postfx.params.fade = 1;
      placeTaxi('main', Math.max(30, stopS - back), params.debug ? 30 : 0);
      ensureRunning(t);
      if (black) g.cine.fade(0, 1.6);
    }
    g.cameraRig.release(0.01);
    const onTaxi = () => {
      for (let o = g.cameraRig.base; o; o = o.parent) if (o === t.root) return true;
      return false;
    };
    const A = g.actions;
    if (A?.seatInTaxi) {
      // Ton's body in the driver's seat (hands on the wheel), the view in the cab
      if (!A.inTaxi || params.respawn) A.seatInTaxi();
      else if (!onTaxi()) A.seatCamera?.();
      A.setEnabled?.(true);
      A.setAllowed?.({ paper: true, amulet: true, vehicle: true, inspect: true });
    } else if (!onTaxi()) g.cameraRig.attach(t.anchors.driverEye, t.root);
    g.cameraRig.setFocus(null);
    t.setControlsEnabled(true);
    t.setInteractionsEnabled(true);
    g.input.setWantPointerLock(true);
    g.ui.setCrosshair?.(true);
    // ---- systems ------------------------------------------------------------------------------------
    g.rules.reset();
    g.exploration?.build();
    if (idx === 0) g.exploration?.resetNight();
    g.director?.setActive?.(true);
    // the amulet warms with a ghost aboard (softer with the father)
    g.actions?.setAmuletWarmth?.(() => {
      const p = g.ride?.passenger;
      return p && p.aboard ? p.amuletWarmth : 0;
    });
    this._mood = null;
    this._ambT = 0;
    g.persist();
    bus.emit('shift:start', { ride: idx, hour });
    // the hour card when the night (re)starts here (time-skip, resume, after the tutorial)
    if (!params.debug) setTimeout(() => this.active && this._chapter(data.hour), keep ? 400 : 1700);
    this.run(idx);
  },

  async run(startIdx) {
    const token = ++this._runToken;
    const alive = () => this.active && token === this._runToken;
    for (let i = startIdx; i < PASSENGERS.length; i++) {
      if (!alive()) return;
      const data = PASSENGERS[i];
      this.rideIndex = i;
      g.save.rideIndex = i;
      let ride;
      try {
        ride = new Ride(i, data);
      } catch (e) {
        console.error('[shift] could not start ride', i, e);
        return;
      }
      this.ride = ride;
      g.ride = ride;
      bus.emit('ride:start', { index: i, id: data.id });
      // ghost stains stay until the next pickup comes into view
      const stainOff = g.engine.onUpdate(() => {
        const rr = taxiRoad();
        if (rr?.id === 'main' && ride.stopS - rr.s < 140) {
          g.taxi.clearBlood();
          stainOff();
        }
      }, 0);
      let ok = false;
      const cp = i === startIdx ? this._cp : null;
      this._cp = null;
      try {
        if (cp) {
          ride.resumeAt(cp);
          ok = true;
        } else ok = await ride.pickup();
      } finally {
        stainOff();
      }
      if (!ok || !alive()) return;
      bus.emit('ride:boarded', { index: i, id: data.id });
      if (!cp) {
        const rr = taxiRoad();
        saveCheckpoint('ride', { ride: i, s: rr?.id === 'main' ? rr.s : undefined, progress: 0, dist: 0, tSeated: 0 });
      }
      let res = 'retry', side = null;
      for (let attempt = 0; res === 'retry' && attempt < 3; attempt++) {
        // 'retry': the giant hand let them go once and the road folded back before the fork
        side = await ride.ride({ resume: attempt > 0 || !!cp });
        if (!side || !alive()) return;
        bus.emit('ride:fork', { index: i, id: data.id, side });
        res = await resolveFork(ride, side);
        if (!alive()) return;
      }
      if (res !== 'next') return;
      objectiveDone();
      this._retire(ride);
      bus.emit('ride:dropped', { index: i, id: data.id, human: data.identity === 'human' });
      // rest at the congee shop, or on (RestStop.js: the first time he is led there)
      const after = PASSENGERS[i + 1];
      if (after) {
        try {
          await restStop({ next: INTERLUDES[data.id] ? 'garage' : after.pickupAt || after.pickup, alive });
        } catch (e) {
          console.error('[shift] rest stop', e);
        }
        if (!alive()) return;
      }
      // a garage interlude after some rides: back to the KM 9 garage, Ah Kong at the window
      if (INTERLUDES[data.id] && PASSENGERS[i + 1]) {
        await wait(2.5);
        if (!alive()) return;
        await this._interlude(INTERLUDES[data.id], alive);
        if (!alive()) return;
      } else if (after && nextRule()) {
        // no garage on this leg: the paper writes the next rule by itself
        await wait(1.5);
        if (!alive()) return;
        await teachRule(nextRule(), { self: true, calm: 45 });
        if (!alive()) return;
      }
      bus.emit('ride:delivered', { index: i, id: data.id, side });
      // the next hour: chapter card, autosave
      const next = PASSENGERS[i + 1];
      if (!next) return;
      g.save.rideIndex = i + 1;
      g.save.hour = next.hour;
      g.persist();
      g.clock.advanceTo(next.hour);
      this._chapter(next.hour);
      await wait(1);
    }
  },

  /** Drive back to the garage; Ah Kong comes out to the window: the story, an act card, a rule. */
  async _interlude(IL, alive) {
    const G = g.world.landmarks.garage;
    if (!G) return;
    setObjective('returnGarage');
    setObjectiveTarget(G.pos, { minDist: 12 });
    const t0 = g.engine.time, sG = mainS(G.pos);
    let past = 0;
    await new Promise((res) => {
      const off = g.engine.onUpdate((dt) => {
        const d = g.taxi.root.position.distanceTo(G.pos);
        if (!alive() || (d < 32 && Math.abs(g.taxi.speedKmh) < 12) || g.engine.time - t0 > 300) {
          off();
          res();
        }
        // he drove past it: the road brings him round again
        const r = taxiRoad();
        past = r?.id === 'main' && r.s > sG + 320 && Math.abs(g.taxi.speedKmh) > 18 ? past + dt : 0;
        if (past > 2.5) { past = -20; fogFade(() => teleportAlong('main', Math.max(20, sG - 200))); }
      }, 5);
    });
    if (!alive()) return;
    g.calmUntil = g.engine.time + 240; // nothing comes for him at the garage
    setObjective('talkKong');
    setObjectiveTarget(() => g.ahKong?.root?.position?.clone().setY(g.ahKong.root.position.y + 1.7), { minDist: 4 });
    // he walks out to the driver's window (never a snap)
    const win = g.taxi.root.localToWorld(new THREE.Vector3(1.5, 0, -0.2));
    try {
      await Promise.race([kongWalk(offTheRoad(win), { face: g.taxi.root.position.clone() }), wait(16)]);
    } catch (e) {
      /* he talks from wherever he is */
    }
    if (!alive()) return;
    objectiveDone();
    setObjectiveTarget(null);
    if (IL.act) {
      try {
        g.ui.chapter?.({ time: IL.act.time, word: IL.act.word, th: IL.act.th, en: (g.settings.get('language') ?? 'th') === 'both' ? IL.act.en : undefined });
      } catch (e) {
        /* cosmetic */
      }
      await wait(2.5);
    }
    await Promise.race([g.dialogue.play(resolveLines(IL.lines, { save: g.save, hour: g.clock?.hour })), wait(40)]);
    if (!alive()) return;
    // the next rule, in person
    if (nextRule()) await teachRule(nextRule(), { calm: 240 });
    if (!alive()) return;
    // he takes the paper through the window and writes what Ton met on the road since the last visit
    if (writeMonsterRules().length) {
      await Promise.race([g.dialogue.play([
        { who: 'ahKong', th: 'เอากระดาษมา… ที่ลื้อเจอมาน่ะ อั๊วเขียนเพิ่มไว้ให้แล้ว', en: 'Give me that paper… what you met out there, I’ve written it in for you.' },
      ]), wait(12)]);
    }
    if (!alive()) return;
    // oil, a new headlight, a bent door: Ah Kong's shop (src/game/economy; optional, never a dead end)
    if (g.economy?.garageVisit) {
      g.calmUntil = g.engine.time + 3600; // however long he shops
      try {
        await g.economy.garageVisit({ alive });
      } catch (e) {
        console.error('[shift] garage visit', e);
      }
      g.calmUntil = g.engine.time + 60;
      if (!alive()) return;
    }
    // a detail to look at in the garage (optional: get out and look)
    if (IL.inspect) this._inspectable(IL.inspect);
    kongSit().catch(() => {});
  },

  _inspectable(I) {
    const a = g.world.landmarks.garage?.anchors?.[I.anchor];
    if (!a || this._inspected?.has(I.anchor)) return;
    (this._inspected ||= new Set()).add(I.anchor);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.3), new THREE.MeshBasicMaterial());
    box.layers.set(LAYERS.INTERACT);
    a.add(box);
    const item = interact.register({
      id: 'garage.inspect.' + I.anchor, object: box, labelTH: I.labelTH, labelEN: I.labelEN, icon: 'eye', reach: 2.2,
      enabled: () => this.active && !g.dialogue.busy,
      onUse: () => {
        g.actions?.inspect?.(a, { what: I.anchor });
        g.dialogue.play(I.lines);
        interact.unregister(item);
        box.removeFromParent();
      },
    });
  },

  _chapter(hour) {
    const c = CHAPTERS.find((x) => x.hour === hour);
    if (!c) return;
    const loops = g.save?.loops || 0;
    const both = (g.settings.get('language') ?? 'th') === 'both';
    const card = { time: c.time, word: c.word };
    if (loops <= CHAPTER_TITLE_MAX_LOOP) {
      card.th = c.th;
      if (both) card.en = c.en;
    }
    g.audio?.play?.('chapter_chime', { bus: 'ui', volume: 0.6 });
    g.ui.chapter(card);
    bus.emit('shift:chapter', { hour });
  },

  /** A delivered ride: stop its listeners now, let the passenger walk away, dispose later. */
  _retire(ride) {
    if (g.ride === ride) g.ride = null;
    if (this.ride === ride) this.ride = null;
    ride.retire();
    this._retired.push(ride);
    setTimeout(() => {
      const i = this._retired.indexOf(ride);
      if (i >= 0) {
        this._retired.splice(i, 1);
        ride.dispose();
      }
    }, 22000);
  },

  update(dt) {
    const ride = this.ride;
    if (ride?.alive) ride.update(dt);
    const d = g.director;
    if (d && d.selfUpdate !== true && typeof d.update === 'function') {
      try {
        d.update(dt);
      } catch (e) {
        if (!this._dirErr) console.error('[shift] director.update failed', e);
        this._dirErr = true;
      }
    }
    // ambience + phase music (twice a second)
    this._ambT -= dt;
    if (this._ambT > 0) return;
    this._ambT = 0.5;
    const t = g.taxi;
    const hour = g.clock.hour;
    const w = weatherFor(hour);
    const win = t.state.windows;
    const phase = g.clock.phase;
    g.audio?.ambience?.set?.({
      hour,
      rain: w.rain,
      wind: w.wind,
      insideCar: t.isCameraInside(),
      windowsOpen: Math.max(win.fl, win.fr, win.rl, win.rr),
      dread: clamp((phase === 'dread' ? 0.85 : phase === 'surreal' ? 0.6 : phase === 'calm' ? 0.2 : 0.05) + (g.rules?.threat || 0) * 0.5, 0, 1),
    });
    const special = ride && ['forkApproach', 'resolving', 'gate', 'lastFork'].includes(ride.phase);
    if (!special) {
      const mood = phaseMood(hour, !!ride?.passenger?.aboard);
      if (mood !== this._mood) {
        this._mood = mood;
        g.audio?.music?.setMood?.(mood, { fade: 6 });
      }
    } else this._mood = null;
  },

  exit(gg, next) {
    this._runToken++;
    const ride = this.ride;
    this.ride = null;
    if (g.ride === ride) g.ride = null;
    try {
      ride?.dispose();
    } catch (e) {
      console.error(e);
    }
    for (const r of this._retired.splice(0)) {
      try {
        r.dispose();
      } catch (e) {
        console.error(e);
      }
    }
    g.director?.setActive?.(false);
    g.actions?.setAmuletWarmth?.(null);
    g.taxi.autopilot(null);
    if (next !== 'ending') g.taxi.setControlsEnabled(false);
    g.ui.hint?.(null);
  },
};
