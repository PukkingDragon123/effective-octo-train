// นางตานี (Nang Tani): the spirit of the wild banana grove. A tall serene woman in an old deep-green sabai with a faded
// gold border, jasmine in her hair, standing where there is nothing to stand on. Far away she is only beautiful. Up
// close the pupils are too large, she does not blink, and the smile goes on after it should have stopped (setWrong).
//   const n = createNangTani(); scene.add(n.root); await n.appear(); n.beckon(camera); await n.wai(); await n.vanish()
import * as THREE from 'three';
import { audio } from '../audio/index.js';
import { lightPool } from '../render/index.js';
import { engine } from '../core/Engine.js';
import { MonsterEntity, Springs, chain, skinLook } from './monsterkit.js';
import { animate, sleep, noise, worldPos, clamp, easeInOut } from './util.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class NangTani extends MonsterEntity {
  constructor(opts = {}) {
    super('nangTani', {
      headHeight: 1.75,
      jaw: 30,
      blink: 0,
      eyeRange: 22,
      glb: {
        lodDist: 24,
        look: { chain: ['neck01', 'neck02', 'neck03', 'head'], share: [0.4, 0.5, 0.6, 1], maxYaw: 1.25, maxPitch: 0.7, speed: 1.5 },
        swayBones: ['spine03', 'neck02'],
        twitchBones: ['finger3-1_L', 'finger4-1_L', 'head'],
        materials: { skin: skinLook(0xc6bdb4, { wet: 0.22 }), skinbody: { detailRepeat: 34, detailStrength: 0.42 }, hair: { envReflect: 0.5 }, cloth: { wet: 0.35 }, cloth_green: { color: 0xa9aea4 }, cloth_gold: { color: 0xcfcac0 }, cloth_jasmine: { color: 0xc9c4b4 } },
      },
      springs: (m) => new Springs(m, [
        ...['hair0', 'hair1', 'hair2'].map((n) => chain(n, 5, { stiff: 0.03, drag: 0.09, gravity: 7, back: 'spine01' })),
        chain('hairF', 5, { stiff: 0.05, drag: 0.1, gravity: 7, wind: 0.6, front: 'spine01', gap: 0.016, cone: 0.7 }),
        chain('tail', 5, { stiff: 0.035, drag: 0.07, gravity: 6, wind: 1.3 }),
      ], { maxLag: 2.5, wind: 1.4, follow: 'spine01', colliders: [{ bone: 'spine01', offset: [0, 0, 0.0], r: 0.115 }, { bone: 'spine03', offset: [0, 0, 0], r: 0.125 }, { bone: 'root', offset: [0, -0.08, 0], r: 0.165 }] }),
    });
    this.humanoid = this;
    this.hover = opts.hover ?? 0.17;
    this.wrong = 0;
    this.wrongT = null; // null: by how close the camera is
    this.glow = 0;
    this.anchor = new THREE.Object3D();
    this.anchor.position.set(0, 1.3, -0.35);
    this.root.add(this.anchor);
    // a breath of cold moonlight that only the nearest leaves see
    this.light = opts.light === false ? null : lightPool.add({ object: this.anchor, color: 0xd9dcd2, intensity: 0, distance: 4.5, decay: 2, flicker: 'none', glow: false, priority: 1 });
    this.m.play('idle', { fade: 0, from: Math.random() });
    this.setFace('smile', 0.35);
    if (opts.visible === false) this.setOpacity(0);
  }

  step(dt) {
    const t = this.time, M = this.m.root;
    M.position.y = this.hover + Math.sin(t * 0.7) * 0.02;
    M.rotation.z = noise.noise2D(t * 0.25, 3.1) * 0.02;
    // the nearer the eyes that look at her, the less she is what she seemed
    let k = this.wrongT;
    if (k === null) {
      const d = engine.camera.getWorldPosition(_v).distanceTo(_w.copy(this.headPosition));
      k = clamp((3.6 - d) / 2.4, 0, 1) * 0.65;
    }
    this.wrong += (k - this.wrong) * Math.min(1, dt * 1.4);
    if (!this._grab) this.setFace('wrong', this.wrong, 5);
    this.light?.setIntensity((0.5 + this.glow * 6) * this.opacity);
    super.step(dt);
  }
  /** Fade in among the leaves. */
  async appear(d = 2.5) {
    this.setVisible(true);
    this.springs?.reset();
    await animate(d, (k) => this.setOpacity(k), easeInOut);
  }
  /** Look at a target (Object3D / Vector3); null lets go. */
  gaze(target) {
    this.lookAt(target || null, { weight: 0.9, speed: 1.5 });
  }
  /** Beckons slowly, the Thai way: palm down, the fingers folding toward her. */
  async beckon(target) {
    if (target) this.gaze(target);
    this.setFace('smile', 0.75, 1);
    audio.play('wind_chime', { object: this.anchor, volume: 0.25, rate: 0.8 });
    await this.m.play('beckon', { loop: false, fade: 0.4 });
    if (this.m.clip === 'beckon') this.m.play('idle', { fade: 0.8 });
  }
  /** The head goes over to one side, and a little further than it should. */
  async tilt() {
    await this.m.play('tilt', { loop: false, fade: 0.5 });
  }
  /** Palms together, a deep slow bow of the head: she lets him pass. */
  async wai() {
    this.gaze(null);
    this.setWrong(0);
    this.setFace('smile', 0.3, 1);
    await this.m.play('wai', { loop: false, fade: 0.4 });
    if (this.m.clip === 'wai') this.m.play('idle', { fade: 0.8 });
  }
  /** 0 = serene .. 1 = the smile and the eyes entirely wrong; null = by distance. */
  setWrong(k = null) {
    if (k !== null && k > 0.55 && (this.wrongT ?? 0) <= 0.55) this.m.playOver('change', { fade: 0.1 });
    if (k !== null && k <= 0.3) this.m.stopOver('change', 0.5);
    this.wrongT = k;
  }
  grabPose(k = 1) {
    this._grab = k > 0.5;
    this.setFace('wrong', this._grab ? 1 : 0, 9);
    this.mouth(this._grab ? 0.85 : 0, 6);
    if (this._grab) this.m.play('claw', { loop: false, fade: 0.05 });
    else this.m.play('idle', { fade: 0.6 });
  }
  scream() {
    this.mouth(1, 9);
    return this.m.playOver('scream', { hold: false }).then(() => this.mouth(0, 3));
  }
  /** Warm light in her (a monk's blessing). */
  setGlow(v) {
    this.glow = v;
  }
  dispose() {
    this.light?.remove();
    super.dispose();
  }
}

export { sleep, worldPos };
