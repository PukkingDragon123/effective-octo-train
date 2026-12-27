// The rider's own part of the view on the motorbike: his eyes go into the bend before the bike does, and the wind leans
// on his head as the speed grows (a slow sway, never a tremble; settings.cameraShake scales it). Everything else (speed
// field of view, nose dive, a third of the lean) is systems/CameraFeel.js. Added for one frame, taken back after the rig.
import { cameraRig } from '../core/CameraRig.js';
import { engine } from '../core/Engine.js';
import { settings } from '../core/Settings.js';
import { clamp, damp } from '../core/math.js';

export class RiderCamera {
  constructor(bike) {
    this.bike = bike;
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.look = 0; this.on = 0; this.t = 0; this.put = false;
    this._a = engine.onUpdate((dt) => this._add(dt), 48.7);
    this._b = engine.onUpdate(() => this._take(), 51.7, { always: true });
  }
  _add(dt) {
    const b = this.bike, rig = cameraRig, riding = rig.base === b.root && !b.crashed;
    this.on = damp(this.on, riding && !(rig.cineBlend > 0.01) ? 1 : 0, 3, dt);
    this._take();
    if (!riding || this.on < 0.01) { this.look = 0; return; }
    this.t += dt;
    const R = b.ride, v = clamp(Math.abs(b.v) / 14.5, 0, 1), t = this.t;
    // the wanted line, not the present one: the head leads, the bike follows
    this.look = damp(this.look, clamp(-R.kT * Math.max(0, b.v) * 0.34, -0.16, 0.16), 3.2, dt);
    const wind = v * v * (settings.get('cameraShake') ?? 1) * this.on;
    this.yaw = this.look * this.on + wind * 0.0032 * (Math.sin(t * 1.13) + Math.sin(t * 2.71 + 1) * 0.5);
    this.pitch = wind * 0.003 * (Math.sin(t * 1.57 + 2) + Math.sin(t * 3.37) * 0.45);
    this.roll = wind * 0.0045 * (Math.sin(t * 0.83 + 4) + Math.sin(t * 2.19) * 0.4);
    rig.yaw += this.yaw; rig.pitch += this.pitch; rig.roll = (rig.roll || 0) + this.roll;
    this.put = true;
  }
  _take() {
    if (!this.put) return;
    this.put = false;
    cameraRig.yaw -= this.yaw; cameraRig.pitch -= this.pitch; cameraRig.roll -= this.roll;
  }
  dispose() { this._take(); this._a?.(); this._b?.(); }
}
