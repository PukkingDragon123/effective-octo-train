// ยายสปีด (Racing Granny): a tiny ancient woman in a worn blouse and a hitched-up sarong who sprints beside cars at any
// speed. Three gaits: a trot much too fast for her age, a low run with the arms turned inside out, and at speed a gallop
// on hands and feet, the head upright and grinning all the while. Keep a steady speed (Rule 7); race her and she comes
// over the hood.
//   const y = createYaiSpeed(); y.runAlongside(taxi, 'L' | 'R', { along: 10 }); y.setAlong(-0.4); y.turnHead(); y.grin(1)
//   await y.landOnHood(taxi); await y.throwOff(taxi); await y.passAndVanish(); y.stop()
import * as THREE from 'three';
import { audio } from '../audio/index.js';
import { engine } from '../core/Engine.js';
import { cameraRig } from '../core/CameraRig.js';
import { groundAt } from './humans.js';
import { MonsterEntity, skinLook } from './monsterkit.js';
import { animate, sleep, damp, clamp, lerp, easeInOut, noise, worldPos, rand } from './util.js';

const _v = new THREE.Vector3(), _e = new THREE.Euler();
// clip, seconds per cycle, feet down per cycle, entered above this running speed (m/s)
const GAITS = [{ clip: 'run1', T: 0.6, up: 0, v: 3.2 }, { clip: 'run2', T: 0.44, up: 6.2, v: 8.5 }, { clip: 'run3', T: 0.36, up: 12, v: 15 }];

export class YaiSpeed extends MonsterEntity {
  constructor(opts = {}) {
    super('yaiSpeed', {
      headHeight: 1.05,
      jaw: 34,
      blink: 7,
      eyeRange: 28,
      eyesAlive: true,
      glb: {
        lodDist: 16,
        look: { chain: ['neck01', 'neck02', 'neck03', 'head'], share: [0.5, 0.6, 0.7, 1], maxYaw: 1.9, maxPitch: 0.8, speed: 9 },
        twitchBones: ['head', 'wrist_R', 'wrist_L', 'finger3-1_R', 'finger3-1_L'],
        materials: { skin: skinLook(0xd2cac2, { wet: 0.2 }), skinbody: { detailRepeat: 30 }, hair: { envReflect: 0.4 }, cloth: { wet: 0.4 }, cloth_blouse: { color: 0xb4aca2 } },
      },
    });
    this.humanoid = this;
    this.mode = 'idle';
    this.taxi = null;
    this.side = 'L';
    this.lat = this.latT = 1.95; // metres from the car's centre line
    this.along = this.alongT = 8; // + behind the car's centre, - ahead of it
    this.world = opts.world || null;
    this.gazeTarget = null;
    this.gait = 0;
    this._stepT = 0;
    this._turn = 0;
    this.v = 0;
    this.m.play('idle', { fade: 0 });
    this.setFace('grin', 0.55);
  }

  /** Lock to the taxi: side 'L' (passenger / road shoulder) or 'R' (driver side). opts { along, lat, world } */
  runAlongside(taxi, side = 'L', opts = {}) {
    this.taxi = taxi;
    this.side = side;
    this.world = opts.world || this.world || taxi.world || null;
    this.along = this.alongT = opts.along ?? 8;
    this.va = 0;
    this.lat = this.latT = opts.lat ?? 1.95;
    if (this.root.parent !== engine.scene && !opts.keepParent) engine.scene.add(this.root);
    this.mode = 'run';
    this.root.visible = true;
    this.setOpacity(1);
    this.gait = -1;
    this._place(0);
    this.lookAt(this.gazeTarget || engine.camera, { speed: 10 });
    return this;
  }
  /** Change her position along the car (+ behind, − ahead); she accelerates / falls back smoothly. */
  setAlong(z, lat) {
    if (z < this.alongT - 4 && this.mode === 'run' && this.along < 6) this._bound = 0.9; // a leap forward
    this.alongT = z;
    if (lat !== undefined) this.latT = lat;
  }
  /** The head goes right round (grinning back at the driver while the body runs on). */
  turnHead(on = true) {
    if (on === !!this._turnOn) return;
    this._turnOn = on;
    if (on) {
      this.m.look.maxYaw = 3.05;
      this.lookAt(this.gazeTarget || engine.camera, { speed: 7 });
      audio.play('neck_snap', { object: this.root, volume: 0.5 });
      this.m.gmT.twitch = 0.4;
    } else {
      this.m.look.maxYaw = 1.9;
      this.m.gmT.twitch = 0;
    }
  }
  setGaze(target) {
    this.gazeTarget = target;
    this.lookAt(target || null, { speed: 10 });
  }
  /** 0..1: black teeth, all of them. */
  grin(k = 1) {
    this.setFace('grin', 0.55 + 0.45 * k, 5);
    this.mouth(0.16 * k, 4);
  }
  /** Run off ahead into the dark and vanish. */
  async passAndVanish() {
    this.setAlong(-28);
    await sleep(2.2);
    await animate(1.2, (k) => this.setOpacity(1 - k));
    this.stop();
  }
  stop() {
    this.mode = 'idle';
    this.root.visible = false;
  }

  _place(dt) {
    const t = this.taxi;
    if (!t) return;
    const sgn = this.side === 'L' ? -1 : 1, k = 1 - Math.exp(-1.2 * dt);
    // follows the car exactly (no lag at any speed); changes of position along it are eased
    const a0 = this.along;
    // (she gathers speed, she does not shoot off: 28 m ahead from a standing start was a metre in one frame)
    this.va = damp(this.va || 0, clamp((this.alongT - this.along) * 1.2, -13, 13), 4.8, dt);
    this.along += this.va * dt;
    this.lat += (this.latT - this.lat) * k;
    const wob = noise.noise2D(this.time * 0.8, 3.3) * 0.18;
    _v.set(sgn * (this.lat + wob), 0, this.along);
    t.root.updateWorldMatrix(true, false);
    _v.applyMatrix4(t.root.matrixWorld);
    _v.y = groundAt(this.world, _v.x, _v.z, t.root.position.y);
    if (this.root.parent === engine.scene) {
      this.root.position.copy(_v);
      this.root.quaternion.setFromEuler(_e.set(0, t.root.rotation.y, 0, 'YXZ'));
    }
    const own = dt > 0 ? (a0 - this.along) / dt : 0;
    this.v = damp(this.v, Math.max(2.4, (t.speedKmh ?? 30) / 3.6 + own), 4, dt || 1);
  }

  step(dt) {
    this._stepT -= dt;
    if (this.mode === 'run') {
      this._place(dt);
      let g = 0;
      for (let i = 0; i < 3; i++) if (this.v > GAITS[i].up * (i <= this.gait ? 0.88 : 1)) g = i;
      const G = GAITS[g];
      // the cadence climbs with the speed, never quite enough for how fast she goes
      const rate = clamp(0.62 + 0.5 * (this.v / G.v), 0.7, 1.28) * (1 + noise.noise2D(this.time * 0.7, 9.1) * 0.08);
      if (this._bound > 0 && g === 2) {
        this._bound = 0;
        this._busy = 1.05;
        this.m.play('overtake', { loop: false, fade: 0.08 });
        this.gait = -1;
      } else if (this._busy > 0) this._busy -= dt;
      else if (g !== this.gait) {
        this.m.play(G.clip, { fade: this.gait < 0 ? 0.12 : 0.28, sync: this.gait >= 0, speed: rate });
        this.gait = g;
      } else this.m.setSpeed(rate);
      // bare feet (and hands) on the asphalt
      if (this._stepT <= 0) {
        this._stepT = Math.max(0.085, (G.T / rate) * (g === 2 ? 0.33 : 0.5));
        audio.play('footstep_asphalt', { object: this.root, volume: 0.5, rate: rand(1.15, 1.45) });
      }
    }
    super.step(dt);
  }

  grabPose(k = 1) {
    this.setFace('grin', k > 0.5 ? 0.35 : 0.55, 6);
    this.mouth(k > 0.5 ? 0.95 : 0, 7);
    if (k > 0.5 && this.mode === 'run') this.mode = 'grab';
    if (k > 0.5 && this.mode !== 'hood') this.m.play('hood', { fade: 0.15 });
  }
  scream() {
    this.mouth(1, 9);
    return this.m.playOver('scream', { hold: false }).then(() => this.mouth(0, 3));
  }

  /** Leap onto the hood and cling to the windshield. Returns after she lands. */
  async landOnHood(taxi = this.taxi) {
    if (!taxi) return;
    this.mode = 'leap';
    this.turnHead(false);
    const body = taxi.bodyInner || taxi.root;
    const from = worldPos(this.root, new THREE.Vector3());
    body.attach(this.root);
    const p0 = body.worldToLocal(from.clone()), q0 = this.root.quaternion.clone();
    // her feet on the bonnet, in front of the driver, the palms a hand's breadth from the glass
    const p1 = new THREE.Vector3(0.3, taxi.hoodPoint?.y ?? 0.86, -1.36), q1 = new THREE.Quaternion().setFromEuler(_e.set(0, Math.PI, 0, 'YXZ'));
    this.root.visible = true;
    this.m.play('land', { loop: false, fade: 0.06, speed: 0.95 });
    this.setFace('grin', 1, 8);
    this.lookAt(engine.camera, { speed: 14 });
    audio.play('sting_high', { object: taxi.root, volume: 0.9 });
    await animate(0.42, (k) => {
      this.root.position.lerpVectors(p0, p1, k);
      this.root.position.y += Math.sin(k * Math.PI) * 0.9;
      this.root.quaternion.slerpQuaternions(q0, q1, Math.min(1, k * 1.5));
    }, easeInOut);
    audio.play('thump_roof', { object: taxi.root, volume: 1, rate: 0.8 });
    audio.play('scare_hit', { object: taxi.root, volume: 0.9 });
    cameraRig.shake(0.6);
    this.mode = 'hood';
    sleep(0.42).then(() => this.mode === 'hood' && this.m.play('hood', { fade: 0.25 }));
    this.m.gmT.twitch = 0.5;
    this.mouth(0.3, 5);
    try {
      taxi.addGlassMark?.('windshield', 'handprint', new THREE.Vector2(0.62, 0.5), { size: 1.3, drag: true });
      taxi.addGlassMark?.('windshield', 'handprint', new THREE.Vector2(0.86, 0.46), { size: 1.25, angle: 0.4 });
      taxi.addGlassMark?.('windshield', 'scratch', new THREE.Vector2(0.75, 0.62), { size: 1.4 });
    } catch (e) { /* glass marks optional */ }
  }

  /** Thrown off the hood: flung sideways, tumbling into the dark. */
  async throwOff(taxi = this.taxi) {
    if (this.mode !== 'hood') return;
    this.mode = 'thrown';
    const p0 = worldPos(this.root, new THREE.Vector3());
    engine.scene.attach(this.root);
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(taxi.root.quaternion).multiplyScalar(this.side === 'L' ? -1 : 1);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(taxi.root.quaternion);
    audio.play('scream_far', { position: p0, volume: 0.8, rate: 1.2 });
    this.m.play('thrown', { fade: 0.1, speed: 1.3 });
    this.mouth(0.9, 8);
    const q0 = this.root.quaternion.clone(), axis = new THREE.Vector3(0.35, 0.2, 1).normalize(), q = new THREE.Quaternion();
    await animate(0.9, (k) => {
      this.root.position.copy(p0).addScaledVector(side, k * 6).addScaledVector(back, k * k * 9);
      this.root.position.y = p0.y + Math.sin(k * Math.PI) * 1.2 - k * 0.8;
      this.root.quaternion.copy(q0).multiply(q.setFromAxisAngle(axis, k * 5));
      this.setOpacity(1 - k * k);
    });
    this.mouth(0);
    this.stop();
  }
}

export { lerp, damp };
