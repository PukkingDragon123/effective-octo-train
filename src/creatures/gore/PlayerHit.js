// What a hit does to Ton's own body. Three things, each with a cause:
//   the hand   he wipes blood out of his eyes with his right hand, in step with the stroke that render/FaceBlood.js
//              drags through the liquid (faceBlood calls onWipe(seconds))
//   the lids   faceBlood.lid (blinks, eyes squeezed shut) goes through the shared eyelids of ui/Eyelids.js
//   the ear    playerHit(hard 0..1): eyes shut for a moment and one ear rings; runs by itself on a hard 'taxi:collision'
import * as THREE from 'three';
import { engine } from '../../core/Engine.js';
import { clamp, smoothstep } from '../../core/math.js';
import { bus } from '../../core/Events.js';
import { faceBlood } from '../../render/index.js';
import { audio } from '../../audio/index.js';
import { eyelids } from '../../ui/Eyelids.js';
import { ringBuffer } from '../voices.js';
import { HeroHand, heroSkinMaterial, HAND_SHAPES } from '../../characters/HeroHand.js';
import { loadHandPack } from '../../characters/glb/handpack.js';

let hand = null, root = null, t = -1, len = 1;
async function build() {
  const [, decal] = await Promise.all([loadHandPack(), new THREE.TextureLoader().loadAsync('assets/textures/blood/smear_rgba.webp').catch(() => null)]);
  if (decal) decal.wrapS = decal.wrapT = THREE.RepeatWrapping;
  hand = new HeroHand({ shape: { ...HAND_SHAPES.man, arm: 2.6 }, side: 'R', material: heroSkinMaterial({ tone: [0.56, 0.31, 0.2], pale: 0, vein: 0.12, relief: 0.6, dirt: 0.12, blood: 0.8, seed: 0.6, decal }), twitch: 0.05 });
  hand.setCurl({ i: 0.12, m: 0.1, r: 0.14, p: 0.2, t: 0.1 }, 100);
  hand.mesh.frustumCulled = false;
  hand.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1))); // fingers to the left, palm to the eyes
  hand.mesh.scale.setScalar(0.098);
  root = new THREE.Group();
  root.name = 'wipeHand';
  root.visible = false;
  root.add(hand.mesh);
  engine.scene.add(root);
  engine.onUpdate((dt) => {
    if (t < 0) return;
    t += dt;
    root.visible = t < len;
    if (t >= len) return void (t = -1);
    const cam = engine.camera, k = clamp((t - 0.22) / 0.55, 0, 1), up = smoothstep(0, 0.2, t) * (1 - smoothstep(0.8, len, t));
    root.position.setFromMatrixPosition(cam.matrixWorld);
    root.quaternion.setFromRotationMatrix(cam.matrixWorld);
    hand.mesh.position.set(0.30 - 0.29 * k, 0.035 - 0.30 * (1 - up) - 0.03 * k, -0.105 - 0.03 * (1 - up));
    hand.mesh.rotation.z = Math.PI / 2 + 0.35 * (1 - k) - 0.25 * k;
    hand.update(dt);
  }, 60);
}
let ready = null;
faceBlood.onWipe = (seconds) => {
  len = seconds;
  (ready ||= build()).then(() => (t = 0), () => {});
};
/** Load the hand ahead of a scare, so the first wipe is not late. */
export const prepareWipeHand = () => (ready ||= build());

// the lids: the tired eyes (game/stamina) set eyelids.close every frame; the closer of the two wins, then theirs is put back
let base = 0, held = false;
engine.onUpdate(() => {
  held = faceBlood.lid > eyelids.close;
  if (!held) return;
  eyelids.install(engine);
  base = eyelids.close;
  eyelids.close = faceBlood.lid;
}, 94);
engine.onUpdate(() => {
  if (held) eyelids.close = base;
}, 96);

export function playerHit(hard = 1) {
  faceBlood.flinch(hard * 0.5);
  if (hard > 0.35) audio.playBuffer?.(ringBuffer(), { bus: 'sfx', volume: 0.05 + 0.13 * hard, pan: 0.35 });
}
bus.on('taxi:collision', (e) => {
  const v = e?.speed ?? 0;
  if (v > 5) playerHit(clamp(v / 14, 0.3, 1));
});
