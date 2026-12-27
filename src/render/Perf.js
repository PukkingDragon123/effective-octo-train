// Frame-time driven quality control (render module internals).
//
//  * FrameClock: real frame intervals measured at the start of every PostFX frame
//    (performance.now(), so it works while the game is paused in menus).
//  * DynamicResolution: scales the internal render size (sceneRT, grade, bloom...) by
//    1.0 / 0.9 / 0.8 / 0.7 ONLY while the frame time is over budget (16.7 ms); the
//    output pass upsamples with contrast-adaptive sharpening so the image stays crisp.
//    It steps back up as soon as frames fit the budget again (backing off if a step up
//    immediately turns out to be too slow, so it never oscillates).
//  * AutoQuality: first run only. Samples ~2 s of frame times in the main menu and steps
//    `graphicsPreset` down (ultra > high > medium > low) while it is slow; the decision is
//    persisted through the settings API (`settings.autoQuality`), so it never runs again.
//
// Both are off for deterministic captures (`?manual=1`, used by tools/shot.mjs), with
// `?dynres=0` / `?autoq=0`. Dynamic resolution runs with settings.dynamicResolution (on by default).
import { settings } from '../core/Settings.js';
import { bus } from '../core/Events.js';

const BUDGET_MS = 1000 / 60;
const PRESET_ORDER = ['low', 'medium', 'high', 'ultra'];

function urlFlag(name) {
  try {
    return new globalThis.URLSearchParams(globalThis.location?.search || '').get(name);
  } catch {
    return null;
  }
}
const MANUAL = urlFlag('manual') === '1';

export class FrameClock {
  constructor() {
    this.last = 0;
    this.ms = BUDGET_MS; // last interval (clamped)
    this.valid = false; // false on the first frame and after long stalls (tab switch, loading)
  }
  tick(now = performance.now()) {
    const d = this.last ? now - this.last : 0;
    this.last = now;
    // long stalls (tab hidden, loading hitches, shader compiles) are not frame times
    this.valid = d > 0 && d < 250;
    if (this.valid) this.ms = Math.min(d, 60);
    return this.valid;
  }
}

export class DynamicResolution {
  constructor() {
    this.enabled = !MANUAL && urlFlag('dynres') !== '0';
    this.min = 0.7;
    this.step = 0.1;
    this.scale = 1;
    this.hold = false; // frozen at the current scale (auto-quality sampling)
    this._avg = BUDGET_MS;
    this._settle = 0; // frames to ignore after a size change (reallocation hitch)
    this._cool = 0; // seconds before the next change
    this._goodT = 0; // seconds the frame time has been within budget
    this._upWait = 1.0; // seconds of good frames needed before stepping up (backs off)
    this._lastUpT = -1e9;
    this._probing = false;
    this._t = 0;
  }

  get active() {
    return this.enabled && settings.get('dynamicResolution') === true; 
  }

  reset() {
    this.scale = 1;
    this._avg = BUDGET_MS;
    this._goodT = 0;
    this._settle = 10;
  }

  /** Feed one frame interval (ms). Returns the render scale to use for this frame. */
  update(ms, valid) {
    if (!this.active) {
      if (this.scale !== 1) this.reset();
      return this.scale;
    }
    if (this.hold || !valid) return this.scale;
    const dt = ms / 1000;
    this._t += dt;
    if (this._settle > 0) {
      this._settle--;
      return this.scale;
    }
    // fast EMA (~0.25 s) of the frame interval
    this._avg += (ms - this._avg) * 0.12;
    this._cool = Math.max(0, this._cool - dt);
    const over = this._avg > BUDGET_MS * 1.1; // missing the 60 Hz vsync
    const good = this._avg < BUDGET_MS * 1.04;
    this._goodT = good ? this._goodT + dt : 0;
    if (over && this._cool <= 0 && this.scale > this.min + 1e-3) {
      // a step up that is immediately too slow: wait twice as long before probing again
      if (this._probing && this._t - this._lastUpT < 3.0) this._upWait = Math.min(this._upWait * 2, 16);
      this._probing = false;
      this._set(Math.max(this.min, this.scale - this.step));
    } else if (this._goodT >= this._upWait && this._cool <= 0 && this.scale < 1 - 1e-3) {
      this._lastUpT = this._t;
      this._probing = true;
      this._set(Math.min(1, this.scale + this.step));
    }
    // the step up held: the scene got cheaper, probe quickly again next time
    if (this._probing && this._t - this._lastUpT > 3.0) {
      this._probing = false;
      this._upWait = 1.0;
    }
    return this.scale;
  }

  _set(s) {
    this.scale = Math.round(s * 100) / 100;
    this._cool = 0.6;
    this._goodT = 0;
    this._settle = 8;
    this._avg = BUDGET_MS; // fresh evidence at the new size
  }
}

/**
 * First-run auto quality. `clock` is the FrameClock PostFX ticks every frame; `dyn` is
 * frozen at full resolution while sampling so the samples measure the preset itself.
 */
export class AutoQuality {
  constructor(dyn) {
    this.dyn = dyn;
    this.enabled = !MANUAL && urlFlag('autoq') !== '0';
    this.state = 'idle'; // idle | warmup | sampling | done
    this.samples = [];
    this._t = 0;
    this._steps = 0;
    this.result = null;
    if (this.enabled) bus.on('game:state', () => this._lower());
    if (!this.enabled || this._done()) {
      this.state = 'done';
      return;
    }
    this._off = bus.on('game:state', ({ state }) => {
      if (this.state === 'done') return;
      if (state === 'menu') this._start();
      else this._abort();
    });
  }

  _done() {
    const v = settings.get('autoQuality');
    return typeof v === 'string' && v.startsWith('done');
  }

  _start() {
    this.state = 'warmup';
    this._t = 0;
    this.samples.length = 0;
    this.dyn.hold = true;
    this.dyn.reset();
  }

  _abort() {
    // left the menu before a decision: try again the next time the menu shows
    if (this.state === 'warmup' || this.state === 'sampling') {
      this.state = 'idle';
      this.dyn.hold = false;
    }
  }

  /**
   * While playing: the menu says little about a night on the road. With the render size already at its
   * floor and frames still slow for most of 6 s, the preset goes one step down, at the next change of
   * scene (the screen is black then, so the rebuild is never seen while driving).
   */
  _playing(ms, valid) {
    if (!this.enabled || !valid || settings.get('graphicsPreset') === 'low') return;
    const slow = ms > 27 && (!this.dyn.active || this.dyn.scale <= this.dyn.min + 1e-3);
    this._slowT = Math.max(0, Math.min(8, (this._slowT || 0) + (slow ? ms : -ms * 0.6) / 1000));
    if (this._slowT >= 6) this._wantLower = true;
  }

  _lower() {
    if (!this._wantLower) return;
    this._wantLower = false;
    this._slowT = 0;
    const idx = PRESET_ORDER.indexOf(settings.get('graphicsPreset') || 'medium');
    if (idx <= 0) return;
    const next = PRESET_ORDER[idx - 1], blur = settings.get('motionBlur');
    console.info(`[render] too slow on the road: ${PRESET_ORDER[idx]} -> ${next}`);
    settings.set('graphicsPreset', next);
    if (blur && !settings.get('motionBlur')) settings.set('motionBlur', true); // part of the look
    settings.set('autoQuality', 'done:' + next);
  }

  /** Called every frame with the frame interval (ms). */
  frame(ms, valid) {
    if (this.state === 'done' || this.state === 'idle') this._playing(ms, valid);
    if (this.state !== 'warmup' && this.state !== 'sampling') return;
    if (!valid) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this._t += ms / 1000;
    if (this.state === 'warmup') {
      // skip shader compiles / texture uploads right after the menu appears
      if (this._t >= 1.5) {
        this.state = 'sampling';
        this._t = 0;
        this.samples.length = 0;
      }
      return;
    }
    this.samples.push(ms);
    if (this._t < 2.0) return;
    const s = this.samples.slice().sort((a, b) => a - b);
    const median = s[Math.floor(s.length * 0.5)];
    const p75 = s[Math.floor(s.length * 0.75)];
    const preset = settings.get('graphicsPreset') || 'medium';
    const idx = PRESET_ORDER.indexOf(preset);
    // slow: clearly below ~45 fps most of the time. Never below medium unless it runs under
    // 25 fps (40 ms), and never lowering the resolution scale (the image stays sharp).
    const floor = PRESET_ORDER.indexOf('medium');
    const slow = median > 22 || p75 > 30;
    const verySlow = median > 40;
    const canStep = idx > floor ? slow : idx > 0 && verySlow;
    if (canStep && this._steps < 3) {
      this._steps++;
      const next = PRESET_ORDER[idx - 1];
      const scale = settings.get('resolutionScale') ?? 1;
      console.info(`[render] auto quality: ${preset} median ${median.toFixed(1)} ms -> ${next}`);
      settings.set('graphicsPreset', next);
      if ((settings.get('resolutionScale') ?? 1) < scale) settings.set('resolutionScale', scale);
      this._start(); // re-measure at the new preset
      return;
    }
    this.result = { preset: settings.get('graphicsPreset'), median, p75 };
    this.state = 'done';
    this.dyn.hold = false;
    settings.set('autoQuality', 'done:' + settings.get('graphicsPreset'));
    this._off?.();
  }
}
