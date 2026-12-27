// Game orchestrator: builds the persistent world/actors once, then hands control
// to the state machine (menu → intro → garage → tutorial → shift ⇄ death → ending).
//
// Debug / test entry points (URL params):
//   ?start=menu|intro|garage|tutorial|shift|death|ending
//   &ride=<0..8> &hour=<21..30> &free=1 (free drive before the ride's pickup)
//   &ending=dawn|endless|forgive|wrong_home  &death=<deathType>  &slot=<0..2>
//   &skipLoading=1
import * as THREE from 'three';
import { g } from './context.js';
import { StateMachine } from './StateMachine.js';
import { Dialogue } from './Dialogue.js';
import { cine } from './Cinematic.js';
import { Clock } from './Clock.js';
import * as WorldModule from '../world/World.js';
import * as VehicleModule from '../vehicle/index.js';
import * as PropsModule from '../props/index.js';
import * as TexturesModule from '../textures/index.js';
import * as CharactersModule from '../characters/index.js';

const { World } = WorldModule;
const { Taxi, Motorcycle } = VehicleModule;
const { PlayerBody, createHumanoid } = CharactersModule;
import { audio } from '../audio/index.js';
import { ui } from '../ui/index.js';
import { postfx, sky, lightPool, particles, bloodFX, hideUntilReady, slimScenery, warmPrograms, warmDraws, pinLights, fetchLaterFiles } from '../render/index.js';
import { installMobileControls } from '../ui/MobileControls.js';
import { installTestPanel } from '../ui/TestPanel.js';
import { MenuState } from './states/MenuState.js';
import { IntroState } from './states/IntroState.js';
import { GarageState } from './states/GarageState.js';
import { TutorialState } from './states/TutorialState.js';
import { ShiftState } from './states/ShiftState.js';
import { DeathState } from './states/DeathState.js';
import { EndingState } from './states/EndingState.js';
import { ensureQTE } from './systems/QTE.js';
import { ensureCameraFeel } from './systems/CameraFeel.js';
import { takeRecovery, installContextRecovery } from './systems/ContextRecovery.js';

/** Narrative data modules (src/game/data/*.js) merged into g.data by file name. */
function loadData() {
  const mods = import.meta.glob('./data/*.js', { eager: true });
  const data = {};
  for (const [path, mod] of Object.entries(mods)) {
    const name = path.replace('./data/', '').replace('.js', '');
    data[name] = mod;
  }
  return data;
}

export async function startGame(ctx) {
  const { engine, params } = ctx;
  Object.assign(g, ctx, { postfx, sky, lightPool, particles, audio, ui, blood: bloodFX }); // g.blood.spray(pos, dir) / g.blood.drip(surface)
  g.data = loadData();
  g.params = params;

  ui.init(document.getElementById('ui'));
  const recovering = takeRecovery(); // the graphics context was lost: straight on from the last checkpoint
  const skipLoading = params.get('skipLoading') === '1' || params.get('test') === '1' || recovering;
  ui.showLoading(0.02, 'กำลังเตรียมป่า…', 'Preparing the forest…');

  // Audio needs a user gesture; init lazily on the first one.
  const unlock = () => audio.init();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  window.addEventListener('gamepadconnected', unlock);

  // --- assets (downloaded / modelled / photobashed), each optional --------------
  // Every loader falls back to procedural content when its files are missing.
  // boot timings (ms): window.__bootTimes, logged as `[boot] <step> <ms>`
  const bootT0 = performance.now();
  const bootTimes = (window.__bootTimes = {});
  const timed = (label, t0) => {
    bootTimes[label] = Math.round(performance.now() - t0);
    console.info(`[boot] ${label} ${bootTimes[label]} ms`);
  };
  const step = async (label, th, en, frac, fn) => {
    ui.showLoading(frac, th, en);
    const t0 = performance.now();
    try {
      await fn?.();
    } catch (err) {
      console.warn(`[boot] ${label} failed, using procedural fallback`, err);
    }
    timed(label, t0);
  };
  // everything is asked for at once: the steps below only wait for their own part
  const early = {};
  for (const [k, f] of [['characters', CharactersModule.loadCharacterAssets], ['vehicle', VehicleModule.loadVehicleAssets], ['props', PropsModule.loadPropAssets], ['world', WorldModule.loadWorldAssets]])
    (early[k] = Promise.resolve().then(() => f?.())).catch(() => {}); // reported by its step
  await step('textures', 'กำลังวาดพื้นผิว…', 'Painting surfaces…', 0.05, () =>
    TexturesModule.preloadTextures?.(undefined, (d, t) => ui.showLoading(0.05 + 0.2 * (d / Math.max(1, t)), 'กำลังวาดพื้นผิว…', 'Painting surfaces…')));
  await step('characters', 'กำลังปลุกผู้โดยสาร…', 'Waking the passengers…', 0.27, () => early.characters);
  await step('vehicle', 'กำลังเข็นแท็กซี่ออกจากอู่…', 'Rolling the taxi out…', 0.32, () => early.vehicle);
  await step('props', 'กำลังจัดของในอู่…', 'Cluttering the garage…', 0.36, async () => {
    await early.props;
    if ((params.get('start') || 'menu') !== 'menu') await PropsModule.propAssetsLateReady?.(); // straight into a night: the whole world is built at once
  });
  await step('world assets', 'กำลังหาหินและรากไม้…', 'Gathering roots and stones…', 0.4, () => early.world);

  // --- world --------------------------------------------------------------------
  const tWorld = performance.now();
  const world = new World();
  await world.build({
    quality: ctx.settings.get('graphicsPreset'),
    onProgress: (f, label) => ui.showLoading(0.42 + f * 0.44, label?.th || 'กำลังปลูกต้นไม้…', label?.en || label || 'Growing the forest…'),
  });
  timed('world', tWorld);
  console.info('[boot] world.buildTimes', JSON.stringify(world.buildTimes));
  engine.scene.add(world.group);
  g.world = world;
  // the rest of the world is built while the game runs; then its page copies can go
  Promise.resolve(world.ready).then(() => {
    PropsModule.releaseBuildingParts();
    slimScenery(world.group, engine, { complete: !!world.complete });
    fetchLaterFiles(); // pictures nobody has needed yet
  }).catch((err) => console.error('[boot] slim scenery', err));
  engine.onUpdate((dt) => world.update(dt, engine.camera.position), 40);

  // --- persistent actors -----------------------------------------------------------
  ui.showLoading(0.88, 'กำลังเตรียมรถ…', 'Warming up the taxi…');
  const tActors = performance.now();
  g.taxi = new Taxi({ world });
  engine.scene.add(g.taxi.root);
  for (const o of [g.taxi.root, g.taxi.bodyInner]) if (o?.addEventListener) hideUntilReady(o); // hands, faces and riders that turn up on or in the car
  g.bike = new Motorcycle({ world });
  engine.scene.add(g.bike.root);
  pinLights(g.taxi.root); // the same number of lights for every camera, whatever is hidden
  pinLights(g.bike.root);

  const chars = g.data.characters?.CHARACTERS || {};
  g.player = new PlayerBody(chars.player?.appearance || {});
  engine.scene.add(g.player.root);
  g.player.setGroundFn?.((x, z) => world.getHeight(x, z));
  g.ahKong = createHumanoid({ id: 'ahKong', ...(chars.ahKong?.appearance || { sex: 'm', age: 78 }) });
  engine.scene.add(g.ahKong.root);
  g.taxi.onReach = (target, opts) => g.player.reach(target, opts);
  timed('actors', tActors);

  // --- systems -------------------------------------------------------------------------
  g.clock = new Clock();
  engine.onUpdate((dt) => g.clock.update(dt), -5);
  g.dialogue = new Dialogue();
  g.cine = cine;
  // quick-time events and the first-person camera's small physical life (both never block boot)
  try {
    ensureQTE();
    ensureCameraFeel();
  } catch (err) {
    console.error('[boot] qte / camera feel failed', err);
  }
  g.dialogue.setSpeaker('player', { nameTH: chars.player?.nameTH || 'ต้น', nameEN: chars.player?.nameEN || 'Ton', voice: chars.player?.voice || { gender: 'm', age: 27 }, humanoid: null, object: g.player.root });
  g.dialogue.setSpeaker('ahKong', { nameTH: chars.ahKong?.nameTH || 'อากง', nameEN: chars.ahKong?.nameEN || 'Ah Kong', voice: chars.ahKong?.voice || { gender: 'm', age: 78 }, humanoid: g.ahKong });
  g.dialogue.setSpeaker('voice', { nameTH: '', nameEN: '', voice: { gender: 'f', age: 30, ghost: 1, whisper: true } });

  g.fsm = new StateMachine(g);
  g.fsm.register(MenuState).register(IntroState).register(GarageState).register(TutorialState).register(ShiftState).register(DeathState).register(EndingState);

  // overlays never block the boot: a broken panel logs and the game still starts
  for (const [name, fn] of [
    ['pause', () => installPause()],
    ['touch controls', () => installMobileControls(document.getElementById('ui'))],
    ['test panel', () => params.get('dev') === '1' && installTestPanel(document.getElementById('ui'))],
  ]) {
    try {
      fn();
    } catch (err) {
      console.error(`[boot] ${name} failed`, err);
    }
  }
  // every shader now, side by side, so nothing has to be compiled while driving
  const tWarm = performance.now();
  await warmPrograms({ onProgress: (f) => ui.showLoading(0.9 + 0.06 * f, 'พร้อมแล้ว', 'Ready') });
  timed('shaders', tWarm);
  const tDraws = performance.now();
  await warmDraws([g.player.root, g.taxi.root, g.bike.root, g.ahKong.root], { onProgress: (f) => ui.showLoading(0.96 + 0.04 * f, 'พร้อมแล้ว', 'Ready') });
  timed('draws', tDraws);
  ui.showLoading(1, 'พร้อมแล้ว', 'Ready');
  timed('total', bootT0);
  g.ready = true;
  window.__game.g = g;

  // --- start --------------------------------------------------------------------------
  const start = params.get('start') || 'menu';
  if (start !== 'menu') {
    const slot = Number(params.get('slot') ?? 0);
    if (!ctx.saves.load(slot)) ctx.saves.create(slot);
    g.save = ctx.saves.data;
  }
  const startParams = {
    ride: params.has('ride') ? Number(params.get('ride')) : undefined,
    hour: params.has('hour') ? Number(params.get('hour')) : undefined,
    free: params.get('free') === '1',
    ending: params.get('ending') || undefined,
    death: params.get('death') || undefined,
    debug: true,
  };
  g.fsm.go(start, start === 'menu' ? {} : startParams);
  // the first frames are drawn while the painting still covers the screen: what they have to upload
  // or compile is never a black gap after it
  if (params.get('manual') !== '1') await drawnFrames(6, 4000);
  if (!skipLoading) {
    const play = (id, opts) => {
      try {
        audio.init();
        audio.play(id, opts);
      } catch (e) {
        /* audio optional */
      }
    };
    await waitForStartSafe((n) => {
      if (n === 'start') play('ching', { volume: 0.55 });
      else if (n === 'reach') play('breath', { volume: 0.5 });
    });
  }
  hideLoadingSafe();
  installContextRecovery();
  if (start === 'menu') {
    menuWatchdog();
    if (recovering) MenuState._onResume();
  }
}

/** Resolves once `n` more frames were drawn, or after `ms`. */
function drawnFrames(n, ms) {
  return new Promise((resolve) => {
    const from = g.engine.frame;
    const t0 = performance.now();
    const look = () => (g.engine.frame - from >= n || performance.now() - t0 > ms ? resolve() : setTimeout(look, 30));
    look();
  });
}

/**
 * The end of the loading painting (~1.2 s). If its animation ever stalls (a hidden tab) the promise
 * would never settle and the menu would never come, so there is a hard stop.
 */
function waitForStartSafe(cue) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (why) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (why !== 'ok') console.warn(`[boot] intro: ${why}, continuing to the menu`);
      resolve();
    };
    const timer = setTimeout(() => finish('the animation stalled'), 4000);
    let p;
    try {
      p = ui.loading?.playIntro?.(cue);
    } catch (e) {
      console.error('[boot] intro failed', e);
    }
    if (!p || typeof p.then !== 'function') return finish('no intro');
    p.then(
      () => finish('ok'),
      (e) => {
        console.error('[boot] intro failed', e);
        finish('intro error');
      },
    );
  });
}

/** Hide the loading screen; it must never stay over the game, even if its own teardown throws. */
function hideLoadingSafe() {
  const force = () => {
    const el = ui.loading?.el;
    if (!el || el.hidden) return;
    el.classList.remove('is-in', 'is-leaving');
    el.hidden = true;
    console.warn('[boot] loading screen force-hidden');
  };
  try {
    const p = ui.hideLoading();
    p?.catch?.((e) => {
      console.error('[boot] hideLoading failed', e);
      force();
    });
  } catch (e) {
    console.error('[boot] hideLoading failed', e);
    force();
  }
  // its leave transition is 1.7 s; anything still showing after 4 s is stuck
  setTimeout(force, 4000);
}

/** The main menu UI must appear even when the live scene behind it breaks. */
function menuWatchdog() {
  setTimeout(() => {
    try {
      if (!g.fsm.is('menu') || g.ui.menu?.el || MenuState.diving) return;
      console.warn('[boot] menu UI missing after 6 s: showing it over whatever the scene is');
      g.cine.fade(0, 1.2);
      MenuState._showMenu();
    } catch (e) {
      console.error('[boot] menu watchdog', e);
    }
  }, 6000);
}

/** Esc / Start pauses gameplay (not during the main menu). */
function installPause() {
  let paused = false;
  const resume = () => {
    paused = false;
    g.ui.hidePause();
    g.engine.paused = !!g.coop?.held; // (two players: still waiting for the other side)
    g.coop?.onPause(false);
    g.input.setWantPointerLock(true);
    g.cine.blur(0, 0.3);
  };
  g.pause = () => {
    if (paused || g.fsm.is('menu') || g.fsm.is('ending')) return;
    paused = true;
    g.engine.paused = !g.coop?.guest || g.coop.held; // (two players: the friend's menu does not stop the driver's car)
    g.coop?.onPause(true);
    g.input.setWantPointerLock(false);
    g.cine.blur(1, 0.3);
    g.ui.showPause({
      onResume: resume,
      onSettings: () => g.ui.showSettings(),
      onQuitToMenu: () => {
        resume();
        g.persist();
        g.fsm.go('menu');
      },
    });
  };
  g.resume = resume;
  g.engine.onUpdate(
    () => {
      if (g.input.pressed('pause')) {
        if (paused) resume();
        else g.pause();
      }
    },
    -90,
    { always: true },
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && g.ready && !paused) g.pause();
  });
  // Esc while the pointer is locked is swallowed by the browser (it just unlocks), so
  // losing the lock during gameplay is treated as a pause request.
  g.bus.on('input:pointerlock', (locked) => {
    if (!locked && g.ready && !paused && g.input.wantPointerLock && !g.fsm.is('menu')) g.pause();
  });
}

export { THREE };
