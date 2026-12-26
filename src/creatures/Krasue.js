// กระสือ (Krasue): a beautiful young woman's face over everything that belongs under it. The head floats free, long wet
// hair and the entrails hanging: windpipe, lungs, a beating heart, stomach, bowels, all of them swinging bones. The only
// light is her own blood's: a small amber red ember behind the heart.
//   const k = createKrasue(); scene.add(k.root); k.placeHead(pos)  (or move k.root: its origin is the middle of the head)
//   k.floatTo(pos, speed) -> Promise   k.notice(target)   k.setGlow(0..2)   k.setHunger(0..1)   k.sniff()   k.lunge()
//   k.flee(dir, seconds) -> Promise    k.grabPose(k)      k.headPosition
import * as THREE from 'three';
import { audio } from '../audio/index.js';
import { lightPool, particles } from '../render/index.js';
import { engine } from '../core/Engine.js';
import { MonsterEntity, Springs, chain, pointOf, skinLook } from './monsterkit.js';
import { animate, sleep, damp, clamp, noise, easeInOut, TAU } from './util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _qi = new THREE.Quaternion();
const EMBER = 0xff8444;

export class Krasue extends MonsterEntity {
  constructor(opts = {}) {
    super('krasue', {
      headHeight: 0,
      jaw: 33,
      blink: 5,
      eyeRange: 26,
      eyesAlive: true,
      glb: {
        lodDist: 18,
        look: { chain: ['neck02', 'neck03', 'head'], share: [0.4, 0.5, 1], maxYaw: 0.5, maxPitch: 0.6, speed: 5 },
        twitchBones: ['gut_2', 'loopA_1', 'loopB_2'],
        materials: { organ: { color: 0xbcb0aa, emissiveIntensity: 1, wet: 0.7, envReflect: 1.1 }, hair: { wet: 0.42, envReflect: 0.4 }, skin: skinLook(0xcac0ba, { wet: 0.42 }), skinneck: { detailRepeat: 5 } },
      },
      springs: (m) => new Springs(m, [
        ...[0, 1, 2, 3, 4].map((i) => chain('hair' + i, 5, { stiff: 0.012, drag: 0.075, gravity: 8, cone: 0.7 })),
        chain('core', 5, { stiff: 0.06, drag: 0.08, gravity: 9, wind: 0.3, cone: 0.3 }),
        { bones: ['lung_R'], stiff: 0.09, drag: 0.08, gravity: 6 }, { bones: ['lung_L'], stiff: 0.09, drag: 0.08, gravity: 6 },
        { bones: ['stomach'], stiff: 0.08, drag: 0.08, gravity: 6 },
        chain('gut', 5, { stiff: 0.022, drag: 0.06, gravity: 9, cone: 0.5 }),
        chain('loopA', 4, { stiff: 0.014, drag: 0.055, gravity: 8, cone: 0.6 }), chain('loopB', 4, { stiff: 0.014, drag: 0.06, gravity: 8, cone: 0.6 }),
        chain('loopC', 4, { stiff: 0.01, drag: 0.05, gravity: 7, cone: 0.6 }), chain('colon', 4, { stiff: 0.02, drag: 0.06, gravity: 8, cone: 0.5 }),
      ], { maxLag: 2.2, wind: 1.1, follow: 'neck01', colliders: [{ bone: 'head', offset: [0, 0.06, 0.005], r: 0.088 }] }),
    });
    this.humanoid = null; // no hands: the grab is all face
    this.headOffset = new THREE.Vector3(); // (the origin is the head: kept for callers that subtract it)
    this.goal = null;
    this.speed = 1.6;
    this.vel = new THREE.Vector3(); // her own drift (floatTo)
    this.seen = new THREE.Vector3(); // measured velocity, whoever moves her
    this._last = null;
    this._yaw = 0;
    this.noticeTarget = null;
    this.glow = 1;
    this.glowT = 1;
    this.hunger = 0;
    this.ember = new THREE.Object3D();
    this.ember.position.set(0, -0.36, -0.06);
    this.root.add(this.ember);
    // two handles: the small haze around the heart, and what it throws on her face and on the leaves in front of her
    // (that one stands off the organs: a light among them would burn them white)
    this.spill = new THREE.Object3D();
    this.spill.position.set(0, -0.42, -0.5);
    this.m.root.add(this.spill); // (turns with her)
    this.haze = opts.light === false ? null : lightPool.add({ object: this.ember, color: EMBER, intensity: 0.01, distance: 0.6, decay: 2, flicker: 'none', glow: { size: 0.24, color: EMBER, opacity: 0.1 }, priority: 0 });
    this.light = opts.light === false ? null : lightPool.add({ object: this.spill, color: EMBER, intensity: 0.4, distance: 5, decay: 2, flicker: 'none', glow: false, priority: 3 });
    try {
      this.drips = particles.emit('blood', { object: this.ember, radius: 0.06, height: 2 });
    } catch (e) {
      this.drips = null;
    }
    this.m.play('drift', { fade: 0, from: Math.random() });
    this.setFace('smile', 0.12);
  }

  get headPos() {
    return this.headPosition;
  }
  /** Where the insides hang from (world). */
  neckBase(out = new THREE.Vector3()) {
    return this.m.boneWorld('neck01', out);
  }
  setGlow(v) {
    this.glowT = clamp(v, 0, 2);
  }
  setOpacity(a) {
    super.setOpacity(a);
    if (this.drips) this.drips.visible = a > 0.5;
  }
  /** Turn the face toward a target (Object3D | Vector3) and hold it there; null releases. */
  notice(target) {
    const was = this.noticeTarget;
    this.noticeTarget = target || null;
    this.lookAt(target || null, { speed: 3 });
    this.setFace('wide', target ? 0.35 : 0, 3);
    this.setFace('smile', target ? 0.55 : 0.12, 1.2);
    if (target && !was) {
      this.m.play('notice', { loop: false, fade: 0.25 }).then(() => this.noticeTarget && this.m.clip === 'notice' && this.m.play('drift', { fade: 1.2 }));
      audio.play('giggle', { object: this.ember, volume: 0.5, rate: 0.85 });
    }
  }
  /** Searching for him with the eyes shut, breathing in through the nose. */
  sniff() {
    this.setFace('blink', 1, 6);
    this.m.play('sniff', { fade: 0.4 });
    clearTimeout(this._sn);
    this._sn = setTimeout(() => {
      if (this.disposed) return;
      this.setFace('blink', 0, 4);
      if (this.m.clip === 'sniff') this.m.play('drift', { fade: 0.8 });
    }, 3400);
  }
  /** 0..1: the lips part, the stare widens, the entrails strain toward what she wants. */
  setHunger(k) {
    this.hunger = clamp(k, 0, 1);
    this.mouth(0.22 * this.hunger, 2);
    if (this.noticeTarget) this.setFace('wide', 0.35 + 0.5 * this.hunger, 2);
  }
  grabPose(k = 1) {
    if (k > 0.5 && !this._grab) this.m.play('lunge', { loop: false, fade: 0.05, speed: 1.6 }).then(() => this._grab && this.m.play('scream', { fade: 0.15 }));
    if (k <= 0.5 && this._grab) this.m.play('drift', { fade: 0.6 });
    this._grab = k > 0.5;
    this.mouth(k * 0.9, 7);
    this.setFace('wide', k, 8);
    this.setFace('smile', 0, 8);
  }
  lunge() {
    this.mouth(0.8, 6);
    return this.m.play('lunge', { loop: false, fade: 0.12 });
  }
  scream() {
    this.mouth(1, 9);
    return this.m.playOver('scream', { hold: false }).then(() => this.mouth(0.22 * this.hunger, 3));
  }

  /** Drift to a world position (the head arrives there). Resolves on arrival. */
  floatTo(pos, speed = 1.6) {
    this.goal = pos.clone();
    this.speed = speed;
    return new Promise((res) => (this._arrive = res));
  }
  /** The head is at `pos` now (call it every frame to steer her: everything under the head trails from that motion). */
  placeHead(pos) {
    if (!this.root.parent) engine.scene.add(this.root);
    this.root.position.copy(this.root.parent.worldToLocal(_v.copy(pos)));
    this.goal = null;
  }
  placeAt(pos, face) {
    super.placeAt(pos, null);
    if (face) {
      const d = _v.copy(face);
      if (face.lengthSq() > 4) d.sub(pos);
      this.root.rotation.set(0, 0, 0);
      if (d.x * d.x + d.z * d.z > 1e-6) this._yaw = Math.atan2(-d.x, -d.z);
      this.m.root.rotation.y = this._yaw;
      this.springs?.reset();
    }
    return this;
  }

  step(dt) {
    const t = this.time, r = this.root;
    if (this.goal) {
      const d = _v.subVectors(this.goal, r.position), dist = d.length();
      if (dist < 0.08) {
        this.goal = null;
        const f = this._arrive;
        this._arrive = null;
        f?.(true);
      } else {
        d.multiplyScalar(Math.min(this.speed, dist * 1.4) / dist);
        for (const a of ['x', 'y', 'z']) this.vel[a] = damp(this.vel[a], d[a], 2.2, dt);
      }
    } else this.vel.multiplyScalar(Math.exp(-2 * dt));
    r.position.addScaledVector(this.vel, dt);
    // measured motion, whoever is steering
    r.getWorldPosition(_v2);
    if (this._last && _v2.distanceTo(this._last) < 4) this.seen.lerp(_v.subVectors(_v2, this._last).divideScalar(dt), Math.min(1, dt * 6));
    else this.seen.set(0, 0, 0);
    (this._last ||= new THREE.Vector3()).copy(_v2);
    // she faces what she has noticed, else the way she goes
    const M = this.m.root, inHand = r.parent && r.parent !== engine.scene; // (held by a grab: it does the facing)
    if (inHand) this._yaw = 0;
    else if (this.noticeTarget && pointOf(this.noticeTarget, _v)) {
      _v.sub(_v2);
      this._yaw = Math.atan2(-_v.x, -_v.z) - r.rotation.y;
    } else if (Math.hypot(this.seen.x, this.seen.z) > 0.25 && Math.hypot(this.seen.x, this.seen.z) < 9) this._yaw = Math.atan2(-this.seen.x, -this.seen.z) - r.rotation.y;
    let dy = this._yaw - M.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    M.rotation.y += dy * (1 - Math.exp(-(this.noticeTarget || inHand ? 6 : 1.8) * dt));
    // leaning into the drift
    _v.copy(this.seen).applyQuaternion(_qi.setFromAxisAngle(_v2.set(0, 1, 0), -(M.rotation.y + r.rotation.y)));
    M.rotation.z = damp(M.rotation.z, clamp(-_v.x * 0.06, -0.3, 0.3) + noise.noise2D(t * 0.3, 7.7) * 0.05, 3, dt);
    M.rotation.x = damp(M.rotation.x, clamp(_v.z * 0.05, -0.28, 0.28), 3, dt);
    M.position.y = Math.sin(t * 1.3) * 0.02;
    super.step(dt);
    // the ember beats with the heart
    const beat = Math.pow(Math.max(0, Math.sin(t * 7.2)), 8) + Math.pow(Math.max(0, Math.sin(t * 7.2 - 0.9)), 10) * 0.6;
    this.beat = beat;
    this.glow = damp(this.glow, this.glowT, 2, dt);
    const g = this.glow * (0.7 + beat * 0.4 + noise.noise2D(t * 3, 1.1) * 0.08);
    const org = this.m.materials.organ;
    if (org) org.emissiveIntensity = 0.2 * g;
    this.light?.setIntensity(0.4 * g * this.opacity);
    this.haze?.setOn(g * this.opacity > 0.12);
  }
  /** after the pose: the heart, the breath in the lungs, a slow wave down the bowels, the pull of what she wants */
  late(m) {
    const t = this.time, b = this.beat || 0;
    m.bone('heart')?.scale.setScalar(1 + b * 0.075);
    const br = 1 + 0.045 * Math.sin(t * 2.1);
    m.bone('lung_R')?.scale.set(br, 1 + (br - 1) * 0.5, br);
    m.bone('lung_L')?.scale.set(br, 1 + (br - 1) * 0.5, br);
    for (let i = 0; i < 5; i++) {
      const s = 1 + 0.05 * Math.sin(t * 2.6 - i * 1.3);
      m.bone('gut_' + i)?.scale.set(s, 1, s);
    }
    const S = this.springs;
    if (!S) return;
    S.pull.set(0, 0, 0);
    if (this.hunger > 0.05 && this.noticeTarget && pointOf(this.noticeTarget, _v)) S.pull.copy(_v.sub(this.headPosition).setY(0).normalize().multiplyScalar(6.5 * this.hunger));
  }

  /** Swoop away fast and vanish into the trees. */
  async flee(dir, duration = 2.2) {
    const d = dir ? dir.clone().normalize() : new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5).normalize();
    this.notice(null);
    this.setHunger(0);
    this.floatTo(this.root.position.clone().addScaledVector(d, 16), 7);
    await sleep(duration * 0.6);
    await animate(duration * 0.4, (k) => {
      this.setOpacity(1 - k);
      this.setGlow(1 - k);
    }, easeInOut);
  }
  async vanish(d = 1.6) {
    this.setGlow(0);
    await super.vanish(d);
  }

  dispose() {
    clearTimeout(this._sn);
    this.light?.remove();
    this.haze?.remove();
    this.drips?.dispose();
    super.dispose();
  }
}
export { TAU };
