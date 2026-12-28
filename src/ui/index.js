// UI overlay (HTML/CSS over the canvas) — menus, subtitles, minimal prompts
// (contract: docs/ARCHITECTURE.md "ui").
//
// Design: "almost no UI", like a film title sequence. One hand-drawn letter (Srisakdi)
// text, bone on deep black, thin metal rules, one incense red for focus. No grain, glow or blur.
// Every screen works with mouse, keyboard (arrows/WASD + Enter/Esc) and gamepad
// (d-pad/stick + A/B, LB/RB tabs) through ./nav.js.
import './styles.css';
import { bus } from '../core/Events.js';
import { settings } from '../core/Settings.js';
import { input } from '../core/Input.js';
import { FONTS } from './fonts.js';
import { ornamentVars } from './ornament.js';
import { h } from './dom.js';
import { Nav } from './nav.js';
import { Loading } from './Loading.js';
import { MainMenu, PauseMenu } from './Menu.js';
import { SlotPicker } from './SlotPicker.js';
import { SettingsPanel } from './SettingsPanel.js';
import { CreditsScreen } from './Credits.js';
import { Subtitles } from './Subtitles.js';
import { Crosshair } from './Prompt.js';
import { Hints, Toasts } from './Hints.js';
import { Chapter } from './Chapter.js';
import { Choice } from './Choice.js';
import { DeathCard } from './Death.js';
import { Ending } from './Ending.js';
import { confirmDialog } from './Confirm.js';
import { NewsReport } from './News.js';
import { HorrorHands } from './HorrorHands.js';
import { drawRulesPaper as drawPaper } from './RulesPaper.js';

export { DEFAULT_RULES, HIDDEN_LINE } from './RulesPaper.js';
export { glyph } from './glyphs.js';
export { NEWS_TICKER } from './News.js';

/** CPU-rendered WebGL (SwiftShader) or the QA harness: avoid backdrop-filter blur. */
function isSoftwareRendering() {
  try {
    if (new URLSearchParams(location.search).get('test') === '1') return true;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software/i.test(r);
  } catch (e) {
    return false;
  }
}

class UI {
  constructor() {
    this.root = null;
    this.bus = bus;
    this._grainUsers = new Map();
    this._dimCount = 0;
  }

  /** Mount into the #ui element. Safe to call more than once. */
  init(root) {
    if (this.root) return this; // already mounted (direct call + 'ui:init' hook)
    root = root || document.getElementById('ui');
    if (!root) {
      root = document.createElement('div');
      root.id = 'ui';
      document.body.appendChild(root);
    }
    this.root = root;
    this.layer = root;
    root.classList.add('dlb-ui');
    root.dataset.device = input.lastDevice || 'keyboard';
    const fv = { '--f-title': FONTS.title, '--f-body': FONTS.body, '--f-sign': FONTS.sign, '--f-lcd': FONTS.lcd, '--f-hand': FONTS.hand, '--f-display': FONTS.display || FONTS.sign };
    for (const k in fv) root.style.setProperty(k, fv[k]);
    // the SVG cursor (crisp at any DPR)
    const ov = ornamentVars();
    for (const k in ov) root.style.setProperty(k, ov[k]);
    if (isSoftwareRendering()) root.classList.add('dlb-lite');

    this.nav = new Nav(this);
    this.nav.install();
    this.subs = new Subtitles(this);
    this.xhair = new Crosshair(this);
    this.hints = new Hints(this);
    this.toasts = new Toasts(this);
    this.chapterCard = new Chapter(this);
    this.choiceUI = new Choice(this);
    this.death = new DeathCard(this);
    this.endingUI = new Ending(this);
    this.news = new NewsReport(this);
    this.hands = new HorrorHands(this);
    this.loading = new Loading(this);
    this.menu = new MainMenu(this);
    this.pause = new PauseMenu(this);
    this.slots = new SlotPicker(this);
    this.settingsPanel = new SettingsPanel(this);
    this.credits = new CreditsScreen(this);
    // prompts became the default: turn them on once for players who saved the old default
    try {
      if (!localStorage.getItem('dlbih.ui.prompts.v2')) {
        localStorage.setItem('dlbih.ui.prompts.v2', '1');
        if (settings.get('showPrompts') === false) settings.set('showPrompts', true);
      }
    } catch (e) {
      /* storage unavailable */
    }
    this.fadeEl = h('div', { class: 'dlb-fade' });
    root.appendChild(this.fadeEl);

    bus.on('interact:target', (t) => this.xhair.setTarget(t));
    bus.on('subtitle', (line) => this.subtitle(line));
    // remember the in-game hour so the pause screen can show the clock by default
    bus.on('game:hour', (e) => {
      const hr = typeof e === 'number' ? e : e?.hour;
      if (Number.isFinite(hr)) this._hour = hr;
    });
    const applyLang = () => root.classList.toggle('thai-only', (settings.get('language') ?? 'th') !== 'both');
    applyLang();
    settings.onChange(() => {
      applyLang();
      this.subs.applySettings();
      this.xhair.applySettings();
    });
    this.subs.applySettings();
    // follow the last used device for key glyphs
    let last = input.lastDevice;
    setInterval(() => {
      if (input.lastDevice !== last) {
        last = input.lastDevice;
        this.setDevice(last);
      }
    }, 250);
    return this;
  }

  _ensure() {
    if (!this.root) this.init(document.getElementById('ui'));
  }

  /** 'keyboard' | 'gamepad' — switches every key glyph. */
  setDevice(d) {
    if (!this.root || !d || this.root.dataset.device === d) return;
    this.root.dataset.device = d;
  }

  _grain() {
    // the film-grain overlay is gone (owner: no filters over the image)
  }

  _dimMenu(delta) {
    this._dimCount = Math.max(0, this._dimCount + delta);
    this.menu?.dim(this._dimCount > 0);
  }

  _onModalChange(open) {
    this.xhair?.apply();
    bus.emit('ui:modal', { open });
  }

  /** Number of full-screen cards currently covering the view (loading, death, ending). */
  _fullscreenCards() {
    let n = 0;
    if (this.loading?.el && !this.loading.el.hidden) n++;
    if (this.death?.el) n++;
    if (this.endingUI?.el) n++;
    if (this.news?.el) n++;
    if (this.hands?.el) n++;
    return n;
  }

  _refreshXhair() {
    this.xhair?.apply();
  }

  /** True while any modal screen (menu, pause, settings, slots, credits, ending) owns input. */
  get modalOpen() {
    return !!this.nav?._modal;
  }

  // ------------------------------------------------------------------ screens --
  showLoading(progress, th = '', en = '') {
    this._ensure();
    this.loading.show(progress, th, en);
  }
  hideLoading() {
    this._ensure();
    return this.loading.hide();
  }
  /** Main menu over the live cinematic scene. handlers {canResume, onNew, onResume, onSettings, onCredits} */
  showMainMenu(handlers) {
    this._ensure();
    this.menu.show(handlers || {});
    // warm the news studio while the player looks at the menu, so a crash's news starts at once
    if (!this._newsWarmQueued) {
      this._newsWarmQueued = true;
      const warm = () => {
        this.news?.prewarm();
        setTimeout(() => this.hands?.prewarm(), 1500);
      };
      setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(warm, { timeout: 6000 }) : warm()), 11000); // (not while the camera makes its first move)
    }
  }
  hideMainMenu() {
    this._ensure();
    return this.menu.hide();
  }
  /** Save slot picker. mode 'new'|'load' -> Promise<slotIndex|null> */
  pickSlot(mode) {
    this._ensure();
    return this.slots.pick(mode || 'new');
  }
  showSettings() {
    this._ensure();
    return this.settingsPanel.open();
  }
  showCredits() {
    this._ensure();
    return this.credits.open();
  }
  /** Pause menu. handlers {onResume, onSettings, onQuitToMenu, time?, th?, en?} */
  showPause(handlers) {
    this._ensure();
    this.pause.show(handlers || {});
  }
  hidePause() {
    this._ensure();
    this.pause.hide();
  }
  get pauseVisible() {
    return !!this.pause?.visible;
  }
  /** Yes/no dialog: {th, en, subTh?, subEn?, yes:{th,en}, no:{th,en}, danger} -> Promise<boolean> */
  confirm(opts) {
    this._ensure();
    return confirmDialog(this, opts || {});
  }

  // -------------------------------------------------------------- in-game text --
  /** Subtitle line. {speakerTH, speakerEN, th, en, duration (s), tone:'normal'|'whisper'|'ghost'|'shout'|'thought', queue?} */
  subtitle(line) {
    this._ensure();
    this.subs.show(line);
  }
  clearSubtitle() {
    this._ensure();
    this.subs.clear();
  }
  /** Tutorial hint (bottom centre, fades). {th, en, keys?: ['W','S'], duration} ; pass null to clear */
  hint(h) {
    // Only Ah Kong's lessons: one key glyph and a few Thai words near the bottom, fading when done.
    // Hints without a key (mid-shift nudges) stay silent.
    this._ensure();
    if (h && !(Array.isArray(h.keys) ? h.keys.length : h.keys)) return;
    this.hints.show(h || null);
  }
  /** Chapter card for hour changes: {time:'23:00', th, en} */
  chapter(c) {
    this._ensure();
    return this.chapterCard.show(c || {});
  }
  /** Small toast (e.g. saved). */
  toast() {
    // no pop-up notices (saves happen silently)
  }
  /** Dialogue choice: {options:[{key, th, en}], timeout?: seconds, defaultKey?, th?, en?, modal?} -> Promise<key> */
  choice(c) {
    this._ensure();
    if (!c || !c.options || !c.options.length) return Promise.resolve(c?.defaultKey ?? null);
    return this.choiceUI.show(c);
  }
  /** Death screen text: {th, en, sub?, hold?, keepBlack?} -> Promise (resolves after it has been shown, while black) */
  deathCard(d) {
    this._ensure();
    return this.death.show(d || {});
  }
  /**
   * GAME OVER as breaking TV news: {th (headline), sub? (first ticker item), image? (canvas /
   * image / URL of the crash footage), hold? (s, default 7), kicker?, place?, ticker?: [th],
   * keepBlack?} -> Promise, resolves once the screen has cut to black.
   */
  newsReport(n) {
    this._ensure();
    return this.news.show(n || {});
  }
  /**
   * The left fork's hands: ~100 pale hands out of the dark. {mode: 'death' (living passenger: the
   * swarm smothers the view, resolves on black) | 'vision' (a ghost being taken: ~2.6 s, resolves
   * when gone), image? (a still of the player's view), duration?, keepBlack?} -> Promise
   */
  handHorde(o) {
    this._ensure();
    return this.hands.show(o || {});
  }
  /** Ending title + credits roll: {id, titleTH, titleEN, th, en, credits?, keepBlack?} -> Promise */
  ending(e) {
    this._ensure();
    return this.endingUI.show(e || {});
  }
  /** Crosshair / interaction dot visibility */
  setCrosshair(visible) {
    this._ensure();
    this.xhair.setVisible(visible);
  }
  /**
   * Full-screen black. fade(true, s) -> Promise when black; fade(false, s) fades back in
   * (and releases a death/ending card held with keepBlack).
   */
  fade(on, secs = 1) {
    this._ensure();
    const el = this.fadeEl;
    el.style.transitionDuration = `${secs}s`;
    el.classList.toggle('is-on', !!on);
    if (!on) {
      this.death.release(secs);
      this.endingUI.release(secs);
      this.news.release(secs);
      this.hands.release(secs);
    }
    return new Promise((r) => setTimeout(r, secs * 1000));
  }

  /** Draw the old man's handwritten rules paper into a canvas 2D context (used for the 3D paper prop).
   *  data {rules:[{id,th,en}], annotations:{ruleId|passengerId: text}, revealed:[ruleIds], hiddenLine?: bool} */
  drawRulesPaper(ctx, w, h, data) {
    drawPaper(ctx, w, h, data || {});
  }
}

export const ui = new UI();
bus.on('ui:init', (root) => ui.init(root));
