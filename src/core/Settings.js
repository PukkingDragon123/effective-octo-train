// Persistent player settings (localStorage, wrapped so private windows never crash).
import { bus } from './Events.js';

const KEY = 'dlbih.settings.v1';

// Render cost per preset (src/render): MSAA low 0 (FXAA-lite) / medium 2x / high + ultra 4x;
// real pooled lamp lights low 2 / medium 3 / high 4 / ultra 6 (hard cap 8); sun shadow map
// 1024 (medium) .. 2048 (never larger). Native resolution by default (resolutionScale 1.0 on
// medium and up, pixel ratio = devicePixelRatio up to 2). Dynamic resolution (down to 0.7
// while frames are over 16.7 ms) is on unless `dynamicResolution` is false. On the first run
// the menu samples ~2 s of frame times and steps the preset down if slow, never below medium
// unless it runs under 25 fps and never lowering resolutionScale (`autoQuality` records it).
export const GRAPHICS_PRESETS = {
  low: {
    resolutionScale: 0.6, painterly: 0, painterlyQuality: 'low', bloom: 0.5, shadows: false, ambientOcclusion: false, motionBlur: false,
    shadowMapSize: 512, mirrorResolution: 192, glassReflections: false, foliageDensity: 0.65,
    particles: 0.45, drawDistance: 90, volumetrics: false,
  },
  medium: {
    resolutionScale: 1.0, painterly: 0, painterlyQuality: 'medium', bloom: 0.7, shadows: true, ambientOcclusion: false, motionBlur: true,
    shadowMapSize: 1024, mirrorResolution: 192, glassReflections: true, foliageDensity: 0.85,
    particles: 0.6, drawDistance: 100, volumetrics: true,
  },
  high: {
    resolutionScale: 1.0, painterly: 0, painterlyQuality: 'high', bloom: 0.8, shadows: true, ambientOcclusion: false, motionBlur: true,
    shadowMapSize: 2048, mirrorResolution: 384, glassReflections: true, foliageDensity: 1.2,
    particles: 1.0, drawDistance: 150, volumetrics: true,
  },
  ultra: {
    resolutionScale: 1.0, painterly: 0, painterlyQuality: 'high', bloom: 0.85, shadows: true, ambientOcclusion: false, motionBlur: true,
    shadowMapSize: 2048, mirrorResolution: 512, glassReflections: true, foliageDensity: 1.45,
    particles: 1.3, drawDistance: 190, volumetrics: true,
  },
};

export const DEFAULT_SETTINGS = {
  // graphics
  graphicsPreset: 'medium',
  ...GRAPHICS_PRESETS.medium,
  dynamicResolution: true, // lower the internal render size (to 0.7) only while frames are over budget: smooth comes first
  settingsRev: 6,
  sharpen: 0.65, // contrast-adaptive sharpening after the painterly pass (0..1)
  filmGrain: 0,
  chromaticAberration: 0,
  vignette: 0.6,
  brightness: 1.0,
  fov: 72,
  headBob: 0.6,
  // controls
  mouseSensitivity: 1.0,
  invertY: false,
  gamepadLookSensitivity: 1.0,
  transmission: 'auto', // 'auto' | 'manual'
  touchControls: 'auto', // 'auto' (on touch devices) | 'on' | 'off'
  testPanel: false, // developer test panel: only with ?dev=1
  showPrompts: true, // the crosshair ring shows a short Thai verb under it on interactables
  // text / language
  language: 'th', // 'th' = the whole game in Thai only (default) | 'both' = Thai with English helpers
  subtitles: 'th', // 'en' | 'th' | 'both' | 'off'
  subtitleSize: 1.0,
  voice: 'auto', // 'auto' (gibberish cut from real recorded voices) | 'tts' (OS Thai TTS when present) | 'murmur' | 'off'
  // audio
  volMaster: 0.9,
  volMusic: 0.7,
  volSfx: 0.9,
  volAmbience: 0.85,
  volVoice: 1.0,
  // accessibility / content
  gore: 'full', // 'full' | 'reduced' (darker, sparser blood; no lingering gore close-ups)
  reduceFlashes: false,
  cameraShake: 1.0,
};

class Settings {
  constructor() {
    this.values = { ...DEFAULT_SETTINGS };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) Object.assign(this.values, JSON.parse(raw));
    } catch (e) {
      /* storage unavailable: defaults only */
    }
    this._migrate();
  }
  /**
   * rev 2 (sharpness fix): native resolution by default, dynamic resolution off, and an
   * auto-quality decision that dropped to `low` is undone (it re-runs with the medium floor).
   */
  _migrate() {
    const v = this.values;
    if ((v.settingsRev ?? 0) >= 6) return;
    // rev 6 (owner: "game is anything but smooth"): the render size follows the frame time, and the quality test runs again
    v.dynamicResolution = true;
    delete v.autoQuality;
    if (v.settingsRev === 5) {
      v.settingsRev = 6;
      this.save();
      return;
    }
    if ((v.settingsRev ?? 0) < 4) this._migrateOld(v);
    // rev 5 (owner): motion blur is part of the look again (only real movement, cabin stays sharp); crisper picture
    v.motionBlur = v.graphicsPreset !== 'low';
    if ((v.sharpen ?? 0.5) === 0.5) v.sharpen = 0.65;
    v.dynamicResolution = true;
    v.settingsRev = 6;
    this.save();
  }
  _migrateOld(v) {
    if ((v.settingsRev ?? 0) === 3) {
      // rev 4 (random blur + lag): motion blur opt-in only; lighter medium preset
      v.motionBlur = false;
      if (v.graphicsPreset === 'medium') Object.assign(v, { particles: 0.6, drawDistance: 100, mirrorResolution: 192 });
      v.settingsRev = 4;
      this.save();
      return;
    }
    if ((v.settingsRev ?? 0) === 2) {
      // rev 3 (frame cost): medium foliage density 0.85; the first-run benchmark runs again
      if (v.graphicsPreset === 'medium' && (v.foliageDensity ?? 1) > 0.85) v.foliageDensity = 0.85;
      delete v.autoQuality;
      v.motionBlur = false;
      v.settingsRev = 4;
      this.save();
      return;
    }
    let preset = GRAPHICS_PRESETS[v.graphicsPreset] ? v.graphicsPreset : 'medium';
    const auto = typeof v.autoQuality === 'string' && v.autoQuality.startsWith('done');
    if (auto && preset === 'low') preset = 'medium';
    v.graphicsPreset = preset;
    v.resolutionScale = Math.max(v.resolutionScale ?? 1, GRAPHICS_PRESETS[preset].resolutionScale);
    v.dynamicResolution = false;
    delete v.autoQuality;
    v.motionBlur = false;
    v.settingsRev = 4;
    this.save();
  }
  get(key) {
    return this.values[key];
  }
  set(key, value) {
    if (this.values[key] === value) return;
    this.values[key] = value;
    if (key === 'graphicsPreset' && GRAPHICS_PRESETS[value]) {
      Object.assign(this.values, GRAPHICS_PRESETS[value]);
    }
    this.save();
    bus.emit('settings:changed', { key, value, values: this.values });
  }
  setMany(obj) {
    Object.assign(this.values, obj);
    this.save();
    bus.emit('settings:changed', { key: '*', value: null, values: this.values });
  }
  reset() {
    this.values = { ...DEFAULT_SETTINGS };
    this.save();
    bus.emit('settings:changed', { key: '*', value: null, values: this.values });
  }
  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.values));
    } catch (e) {
      /* ignore */
    }
  }
  /** Subscribe to changes; fn({key, value, values}). Returns unsubscribe. */
  onChange(fn) {
    return bus.on('settings:changed', fn);
  }
}

export const settings = new Settings();
