// Ah Kong gives things to Ton by hand. The rules: he steps up, takes the folded sheet out of his shirt pocket and holds it
// out; Ton takes it from his fingers (interact), and it opens in his own hands (PlayerActions' reading view starts from the
// same folded sheet). The keys: out of his fist into Ton's.
//   await handPaper({ stage, line, alive })    resolves when Ton has read it (or put it away)
//   handKeys()                                 while he says the line
import * as THREE from 'three';
import { g } from '../context.js';
import { wait, until } from '../util.js';
import { input } from '../../core/Input.js';
import { interact } from '../../core/Interact.js';
import { LAYERS } from '../../core/layers.js';
import { smoothstep } from '../../core/math.js';
import { kongWalk, kongTurn, kongSay } from './kong.js';
import { setObjective, setObjectiveTarget, objectiveDone } from '../systems/Objectives.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const COME_ON = [{ who: 'ahKong', th: 'รับไปสิ อั๊วเมื่อยแขนแล้ว', en: 'Take it, then. My arm is getting tired.' }];

export function handKeys() {
  const h = g.ahKong, p = g.player;
  if (!h || !p) return;
  h.holdItem?.('keys', 'R');
  wait(0.95).then(async () => {
    p.reach?.(h.bones.handR, { hand: 'R', duration: 0.42, hold: 0.12, press: false });
    await wait(0.42);
    h.dropItem?.('keys');
    p.hold?.('keys');
    g.audio?.play?.('coins', { object: p.root, volume: 0.35, rate: 1.6 });
  });
}

/** The folded sheet: the reading view's own paper (same picture, same material), closed. */
function foldedSheet() {
  const A = g.actions;
  A._ensurePaper();
  A._renderPaper('front');
  A._setFold(0, 0);
  const root = new THREE.Group(), src = A._flipPivot.children[0].children, geo = src[0].geometry.clone();
  geo.computeBoundingBox();
  geo.computeVertexNormals();
  const c = geo.boundingBox.getCenter(V());
  geo.translate(-c.x, -c.y, -c.z);
  for (const m of src) {
    const o = new THREE.Mesh(geo, m.material);
    o.position.z = m.position.z;
    root.add(o);
  }
  const at = (x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); root.add(o); return o; };
  return { root, his: at(0, 0.04, -0.021), mine: at(0.012, -0.05), dispose() { root.removeFromParent(); geo.dispose(); } };
}

export async function handPaper({ stage, line, alive = () => true }) {
  const h = g.ahKong, p = g.player, A = g.actions, rig = g.cameraRig;
  // close enough for two arms
  const to = V().copy(h.root.position).sub(p.root.position).setY(0), d = to.length();
  if (d > 1.2 || d < 0.75) await kongWalk(p.root.position.clone().addScaledVector(to.normalize(), 1.05), { face: p.root.position.clone() });
  else await kongTurn(p.root.position);
  if (!alive()) return;
  const sheet = foldedSheet(), f = V().copy(p.root.position).sub(h.root.position).setY(0).normalize(), side = V().crossVectors(f, UP); // f: from him to Ton
  const chest = h.bones.chest.getWorldPosition(V());
  const pocket = chest.clone().addScaledVector(f, 0.13).addScaledVector(side, 0.02).addScaledVector(UP, -0.02);
  const offer = V().copy(h.root.position).addScaledVector(f, 0.5).addScaledVector(side, -0.08).setY(h.root.position.y + 1.14); // (the left hand: the right one has his cigarette)
  // the sheet lies in his fingers, tilted towards Ton
  const back = f.clone().negate(), pageUp = back.clone().multiplyScalar(0.86).addScaledVector(UP, 0.5).normalize(), right = V().crossVectors(back, UP).normalize();
  const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, pageUp, V().crossVectors(right, pageUp)));
  const pageN = V().crossVectors(right, pageUp).normalize(); // (its written side)
  const q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, UP, V().crossVectors(right, UP)));
  const S = sheet.root;
  S.position.copy(pocket);
  S.quaternion.copy(q0);
  S.visible = false;
  g.engine.scene.add(S);
  let mode = 'pocket', t = 0, taken = false, eyes = 3.4;
  // Ton looks at what he is given (on foot only; the first touch of the mouse and the view is the player's again)
  const aim = chest.clone();
  rig.setFocus?.(aim, 1);
  const from = V(), fq = new THREE.Quaternion(), goal = V(), cam = g.engine.camera;
  const off = g.engine.onUpdate((dt) => {
    t += dt;
    if (eyes > 0 && ((eyes -= dt) <= 0 || Math.abs(input.look.dx) + Math.abs(input.look.dy) > 0.004)) { eyes = 0; rig.setFocus?.(null); }
    if (mode === 'offer') aim.lerpVectors(chest, offer, 0.7 * smoothstep(0, 1, Math.min(1, t)));
    if (mode === 'offer') { // out of the pocket, over to Ton; he breathes, the paper trembles a little
      const k = smoothstep(0, 1, Math.min(1, t / 0.95));
      S.position.lerpVectors(pocket, offer, k).addScaledVector(UP, 0.05 * Math.sin(Math.PI * k) + 0.004 * Math.sin(t * 1.5) * k);
      S.quaternion.slerpQuaternions(q0, q1, k);
    } else if (mode === 'take') { // to where the reading view picks it up: low, on the right
      const k = smoothstep(0, 1, Math.min(1, t / 0.5));
      goal.set(0.11, -0.36, -0.2).applyQuaternion(cam.quaternion).add(cam.position);
      S.position.lerpVectors(from, goal, k);
      S.quaternion.slerpQuaternions(fq, cam.quaternion, k * 0.6);
    }
  }, 19);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.24), new THREE.MeshBasicMaterial());
  box.layers.set(LAYERS.INTERACT);
  S.add(box);
  const item = interact.register({ id: 'garage.takePaper', object: box, labelTH: 'รับกระดาษ', labelEN: 'Take the paper', icon: 'hand', reach: 2.4, highlight: false, enabled: () => mode === 'offer' && t > 0.7 && !taken, onUse: () => { taken = true; } });
  let cleared = false;
  const clear = () => {
    if (cleared) return;
    cleared = true;
    off();
    if (eyes > 0) rig.setFocus?.(null);
    interact.unregister(item);
    box.geometry.dispose();
    box.material.dispose();
    sheet.dispose();
    h.setHandTarget('L', null, { blend: 0.4 });
    h.bodyLean = null;
  };
  stage?.add(clear);
  try {
    // into the shirt pocket
    h.lookAt(S, { weight: 0.8, speed: 4 });
    h.setHandTarget('L', sheet.his, { blend: 0.5, grip: 0.45, along: side.clone().multiplyScalar(0.75).addScaledVector(UP, 0.5).normalize(), palm: back.clone() });
    const said = line ? g.dialogue.play([line]) : Promise.resolve();
    await wait(0.6);
    g.audio?.play?.('paper_rustle', { object: h.root, volume: 0.5, rate: 1.15 });
    await wait(0.25);
    S.visible = true;
    mode = 'offer';
    t = 0;
    h.setHandTarget('L', sheet.his, { blend: 0.35, grip: 0.1, fingers: 'flat', along: pageUp.clone().negate(), palm: pageN.clone() });
    h.bodyLean = new THREE.Vector2(0, 0.1);
    await wait(0.8);
    h.lookAt(p.eye, { weight: 0.9, speed: 3 });
    setObjective('takePaper');
    setObjectiveTarget(S, { minDist: 0.2 });
    let nag = false;
    await until((dt) => {
      if (!alive() || taken) return true;
      if (input.pressed('interact') || input.pressed('paper')) taken = true;
      if (!nag && t > 11 && g.dialogue.idle) { nag = true; kongSay(COME_ON); }
      return taken;
    }, 24); // (after that he puts it into Ton's hand)
    if (!alive()) return;
    void said;
    p.reach?.(sheet.mine, { hand: 'R', duration: 0.42, hold: 0.55, press: false });
    await wait(0.42);
    from.copy(S.position);
    fq.copy(S.quaternion);
    mode = 'take';
    t = 0;
    g.audio?.play?.('paper_rustle', { object: p.root, volume: 0.55, rate: 1.3 });
    h.setHandTarget('L', null, { blend: 0.5 });
    h.bodyLean = null;
    objectiveDone();
    setObjectiveTarget(null);
    await wait(0.42);
    if (!alive()) return;
    // it opens in his hands
    rig.setFocus?.(null);
    A.setAllowed({ paper: true });
    A.raisePaper();
    await wait(0.12);
    clear();
    if (g.save) Object.assign(g.save.flags, { hasPaper: true, 'night.paperRead': true });
    setObjective('readRules');
    await until(() => !alive() || A.paper.seconds > 5 || !A.paper.up, 12);
    if (A.paper.up) g.ui?.hint?.({ th: 'เก็บกระดาษ', en: 'Put it away', keys: ['paper'], duration: 0, tutorial: true, force: true });
    await until(() => !alive() || !A.paper.up, 40);
    g.ui?.hint?.(null);
    A.lowerPaper();
    objectiveDone();
    await wait(0.7);
  } finally {
    clear();
  }
}
