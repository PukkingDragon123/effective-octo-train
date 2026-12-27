// Main menu over a living scene (MenuScene.js): the taxi waits at the fork and the camera glides to a spot of its own for
// every entry. New game: past the car into the light of the shrine, out on the motorbike. Continue: through the rear
// window to the wheel. Nobody there for half a minute: the buttons go and the film plays.
import '../systems/SaveVersion.js'; // first: an old save format is cleared before anything reads it
import { kongAway } from '../opening/kong.js';
import { g } from '../context.js';
import { wait } from '../util.js';
import { warmPrograms } from '../../render/index.js';
import { PASSENGERS } from '../data/passengers.js';
import { clamp } from '../../core/math.js';
import { ensurePlayerActions } from '../systems/PlayerActions.js';
import { LoopStaging } from '../systems/LoopStaging.js';
import { attachToLatestRoll } from '../endings/credits.js';
import { Stage, music, isAbort, hidePlayer, releaseSky, quietDirector } from '../opening/common.js';
import { MenuScene } from './MenuScene.js';

const IDLE = 26; // seconds without a touch at the fork before the film

/** Under the black, before the night starts: the rest of the world and all its shaders, so that nothing has to be built while driving. */
async function settle() {
  const t0 = performance.now(), e = g.engine;
  let up = 0;
  const show = (f) => {
    if (performance.now() - t0 < 900) return;
    g.ui.showLoading?.(f, 'กำลังเตรียมถนน…', 'Preparing the road…');
    up ||= performance.now();
    // the painting covers everything: nothing is drawn behind it, all the time goes to the road
    if (e.running && performance.now() - up > 700) e.stop();
  };
  try {
    await g.world?.finish?.((f) => show(f * 0.9));
    await warmPrograms({ onProgress: (f) => show(0.9 + f * 0.1), timeout: 20 });
  } catch (err) {
    console.warn('[menu] settle', err);
  }
  if (!e.running) e.start();
  if (up) {
    // a few frames first: what they upload is not a black gap afterwards
    const from = e.frame, t1 = performance.now();
    while (e.frame - from < 4 && performance.now() - t1 < 3000) await new Promise((r) => setTimeout(r, 30));
    g.ui.hideLoading?.();
  }
}

export const MenuState = {
  name: 'menu',

  async enter(params = {}) {
    this.diving = false;
    // Every step below is guarded: the menu UI must come up even if a part of the live scene
    // (a model, an anchor, the audio) fails on this machine. The buttons are shown first.
    const step = (label, fn) => {
      try {
        fn();
      } catch (e) {
        console.error(`[menu] setup: ${label}`, e);
      }
    };
    step('ui', () => {
      g.input.setWantPointerLock(false);
      g.ui.setCrosshair?.(false);
      g.cine.fade(1, 0);
      g.postfx.params.letterbox = 0;
    });
    step('menu ui', () => this._showMenu());
    step('actions', () => {
      ensurePlayerActions();
      g.actions?.setEnabled(false);
    });
    step('director', () => quietDirector());
    this.stage = new Stage();
    step('sky', () => {
      releaseSky();
      g.clock.set(22.6);
      g.clock.frozen = true;
      g.clock.autoWeather = false;
      g.sky?.setWeather({ rain: 0.32, fog: 0.85, wind: 0.45 }, 0);
      g.sky?.setFogBoost?.(1.25, 0.1);
      g.sky?.setGroundMist?.(1.4, 0.1);
      if (g.sky) {
        g.sky.moonlight = 2.8; // a picture to look at: here the moon gets through
        this.stage.add(() => (g.sky.moonlight = 1));
      }
    });
    step('audio', () => {
      music('menu', 4);
      g.audio?.ambience?.set({ hour: 22.6, rain: 0.32, insideCar: false, windowsOpen: true, dread: 0.4 });
    });
    // nobody drives: the player body leaves the cab, the garage dressing goes away
    step('garage', () => LoopStaging.clearGarage());
    step('player', () => {
      g.qte?.cancel?.();
      if (g.player.mode !== 'foot') g.player.exitVehicle();
      g.player.setWalkEnabled(false);
      hidePlayer(true);
    });
    step('actors', () => {
      g.ahKong.root.visible = false;
      g.bike.setEngine(false);
      g.bike.setHeadlight(false);
    });
    step('taxi', () => {
      g.taxi.setControlsEnabled(false);
      g.taxi.setInteractionsEnabled(false);
      g.taxi.physics.frozen = false;
    });
    let pax = null;
    step('passenger', () => (pax = this.stage.actor('sri', { id: 'menuPassenger' })));
    step('scene', () => {
      this.scene = new MenuScene(pax);
      this.scene.start();
    });
    step('idle', () => this._watchIdle());
    await wait(0.4);
    if (this.active) g.cine.fade(0, 3.2);
  },

  /** Half a minute without a touch: the buttons go and the film plays; the first touch brings everything back. */
  _watchIdle() {
    this.idle = 0;
    let x = 0, y = 0;
    const touch = (e) => {
      if (e?.type === 'pointermove' && Math.hypot(e.clientX - x, e.clientY - y) < 4) return;
      if (e?.clientX != null) (x = e.clientX), (y = e.clientY);
      this.idle = 0;
      g.ui.menu?.rest?.(false);
      this.scene?.cut();
    };
    const kinds = ['pointermove', 'pointerdown', 'keydown', 'wheel'];
    for (const k of kinds) window.addEventListener(k, touch, { passive: true, capture: true });
    this.stage.add(() => kinds.forEach((k) => window.removeEventListener(k, touch, { capture: true })));
    this.stage.update((dt) => {
      if (g.input.gamepad?.buttons.some((b) => b.pressed)) touch();
      const el = g.ui.menu?.el;
      if (!el || el.classList.contains('is-dimmed') || this.diving || g.ui.nav?.top?.name !== 'menu') this.idle = 0;
      else if (!this.scene?.busy && !this.scene?.driving && (this.idle += dt) > IDLE) {
        this.idle = 0;
        g.ui.menu.rest(true);
        this.scene.show().catch((e) => isAbort(e) || console.error('[menu] film', e)).finally(() => g.ui.menu?.rest?.(false));
      }
    }, 5);
  },

  _showMenu() {
    g.ui.showMainMenu({
      canResume: () => g.saves.lastUsed() != null,
      onNew: () => this._onNew(),
      onResume: () => this._onResume(),
      onCoop: () => this._onCoop(),
      onFocus: (key) => this.scene?.focus(key),
      onSub: (open) => this.scene && !this.diving && (open ? this.scene.go(this.sub || 'dash', 3) : this.scene.go(this.scene.rest, 3)),
      onSettings: () => {
        this.sub = 'dash';
        g.ui.showSettings();
      },
      onCredits: () => {
        this.sub = 'above';
        g.ui.showCredits();
        attachToLatestRoll('.dlb-credits .dlb-roll');
      },
      onQuit: window.dlbDesktop?.quit ? () => window.dlbDesktop.quit() : null,
    });
  },

  async _onNew() {
    if (this.diving) return;
    // one save: starting over asks once, then overwrites it
    if (g.saves.lastUsed() != null) {
      const ok = await g.ui.confirm({ th: 'เริ่มคืนแรกใหม่?', en: 'Start over from the first night?', yes: { th: 'เริ่มใหม่', en: 'Start over' }, no: { th: 'ไม่', en: 'No' }, danger: true });
      if (!ok || !this.active) return;
    }
    const slot = g.saves.lastUsed() ?? 0;
    g.saves.create(slot);
    g.save = g.saves.data;
    g.save.stage = 'intro';
    g.persist();
    this.diving = true;
    g.ui.hideMainMenu();
    await this.scene?.dive();
    if (!this.active) return;
    await settle();
    if (!this.active) return;
    g.fsm.go('intro', { fromMenu: true });
  },

  /** Two players (src/coop, docs/COOP.md): nothing of it is loaded before this. */
  async _onCoop() {
    if (this.diving) return;
    this.diving = true;
    const back = () => {
      this.diving = false;
      if (!this.active) return;
      this._showMenu();
      this.scene?.go(this.scene.rest, 3);
    };
    try {
      const { openCoop } = await import('../../coop/index.js');
      if (!this.active) return;
      g.ui.hideMainMenu();
      this.scene?.focus('coop');
      this.scene?.go('seats', 3.4);
      openCoop({ onBack: back });
    } catch (e) {
      console.error('[menu] two players', e);
      back();
    }
  },

  async _onResume() {
    if (this.diving) return;
    const slot = g.saves.lastUsed();
    if (slot == null) return;
    if (!g.saves.load(slot)) return;
    g.save = g.saves.data;
    this.diving = true;
    g.ui.hideMainMenu();
    await this.scene?.sitDown();
    if (!this.active) return;
    await settle();
    if (!this.active) return;
    const s = g.save;
    const loops = s.loops || 0;
    switch (s.stage) {
      case 'intro':
        g.fsm.go('intro', { resume: true });
        break;
      case 'garage':
      case 'restart':
        g.fsm.go('garage', { restart: loops > 0, resume: true });
        break;
      case 'tutorial':
        g.fsm.go('garage', { resume: true, skipTalk: true });
        break;
      case 'shift': {
        const ride = clamp(s.rideIndex ?? 0, 0, PASSENGERS.length - 1);
        g.fsm.go('shift', { ride, hour: s.hour ?? 21 + ride, resume: true });
        break;
      }
      case 'ending':
      default:
        g.fsm.go('garage', { restart: loops > 0, newNight: true, resume: true });
    }
  },

  exit(_g, next) {
    const step = (fn) => {
      try {
        fn();
      } catch (e) {
        console.error('[menu] exit', e);
      }
    };
    step(() => this.scene?.dispose());
    this.scene = null;
    step(() => g.cameraRig.inCinematic && next !== 'intro' && g.cameraRig.release(0.01));
    step(() => this.stage?.clear());
    step(() => g.taxi.autopilot(null));
    step(() => g.ui.hideMainMenu());
    step(() => {
      hidePlayer(false);
      kongAway(); // never revealed where he happens to stand (his spawn is on the road): states stage him
    });
    g.clock.frozen = false;
    g.clock.autoWeather = true;
    if (next !== 'intro') {
      step(() => {
        g.sky?.setFogBoost?.(1, 0.5);
        g.sky?.setGroundMist?.(1, 0.5);
      });
    }
    step(() => g.ui.setCrosshair?.(true));
  },
};
