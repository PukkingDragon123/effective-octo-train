// Hand-animation test bench: cycles every hand path and measures it (window.__handsReport).
//   left:   Sri cycles the gesture actions (hail palm-down wave, wai, point, wave, giveItem, pay, nod, laugh)
//   middle: Ah Kong smokes (the burning cigarette, hand to the lips)
//   right:  Somchai sits, hands on the knees, talking (gestures)
//   player: Ton at a test wheel: steering sweeps, reach requests, held items (paper, keys, coffee, phone)
//   stills: ?cam=fp|fpdown|wheelL|wheelR|npc|kong|palm|holdL  &hold=paper|keys|coffee|phone|amulet|none  &steer=0.4  &light=studio|night
// Metrics per hand and frame: wrist bend (hand vs forearm), hand-orientation jumps (flips), finger-joint
// jumps (snaps), wrist inside the torso (penetration). ?hour=22 &cam=npc|wheel
import * as THREE from 'three';
import { sky, paintedMaterial } from '../render/index.js';
import { loadCharacterAssets, createHumanoidGLB, PlayerBodyGLB } from '../characters/glb/index.js';
import { CHARACTERS } from '../game/data/characters.js';

const SPEC = (id) => ({ ...(CHARACTERS[id]?.appearance || {}), id });
const ACTS = ['hail', 'wai', 'point', 'wave', 'giveItem', 'pay', 'nod', 'laugh'];
const HOLD = ['paper', 'keys', 'coffee', 'phone', null];

/** The real rules sheet, held up exactly as PlayerActions does it (n rules); the reading eye is in __eyeP / __eyeQ. */
export async function holdSheet(engine, scene, player, n, gaze = -0.32, at = [0.006, -0.02, -0.33], tilt = -0.1) {
  const { rulesSheetGeometry, rulesSheetMaterial, registerHeldSheet, SHEET_TEX } = await import('../characters/glb/rulesSheet.js');
  const { drawRulesPaper } = await import('../ui/RulesPaper.js');
  const { loadFonts } = await import('../ui/fonts.js');
  const { RULES } = await import('../game/data/index.js');
  await loadFonts();
  const W = 0.205, H = 0.282, geo = rulesSheetGeometry(W, H), grp = new THREE.Group(), root = new THREE.Group();
  const mk = (rules) => {
    const c = document.createElement('canvas');
    [c.width, c.height] = SHEET_TEX;
    drawRulesPaper(c.getContext('2d', { willReadFrequently: true }), c.width, c.height, { rules, paper: rules.length ? undefined : { title: '', footer: '' } });
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    return rulesSheetMaterial(tx);
  };
  const F = new THREE.Mesh(geo, mk(RULES.slice(0, n)));
  const bm = mk([]);
  bm.side = THREE.BackSide;
  const B = new THREE.Mesh(geo, bm);
  B.position.z = -0.0003;
  grp.add(F, B);
  root.add(grp);
  const corner = new THREE.Object3D();
  corner.position.set(W * 0.42, -H * 0.4, 0.004);
  root.add(corner);
  scene.add(root);
  registerHeldSheet(root, W, H);
  const qE = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0.025)), v = new THREE.Vector3();
  player.reach(corner, { hand: 'R', duration: 0.3, hold: 1e6, press: false });
  engine.onUpdate(() => {
    const h = player.humanoid;
    h.holdReq = { side: 'L', at: 'read' };
    // the driver's eye, looking a little down (gaze: pitch in radians)
    player.eye.getWorldPosition(v);
    root.quaternion.setFromEuler(new THREE.Euler(gaze, 0, 0));
    root.position.copy(v).add(new THREE.Vector3(...at).applyQuaternion(root.quaternion));
    window.__eyeQ = root.quaternion.clone();
    window.__eyeP = v.clone();
    root.quaternion.multiply(qE);
    root.updateMatrixWorld(true);
  }, 17);
  return [F, B];
}

export default async function ({ engine, cameraRig, params }) {
  await loadCharacterAssets();
  const scene = engine.scene;
  sky.setHour(+(params.get('hour') || 22));
  const night = params.get('light') === 'night';
  scene.add(new THREE.HemisphereLight(0x5a6a80, 0x1a1612, night ? 0.25 : 0.9));
  const key = new THREE.DirectionalLight(0xffe2c0, night ? 0.12 : 1.6);
  key.position.set(2, 4, 3);
  scene.add(key);
  if (night) {
    // the taxi at night: dash glow from below, a street lamp through the windscreen
    const dash = new THREE.PointLight(0xffa860, 0.35, 2.5, 2);
    dash.position.set(3.95, 0.95, -0.62);
    const lamp = new THREE.SpotLight(0xffb070, 14, 8, 0.6, 0.6, 1.6);
    lamp.position.set(5.2, 3.2, -2.4);
    lamp.target.position.set(4, 0.8, -0.3);
    scene.add(dash, lamp, lamp.target);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), paintedMaterial({ color: 0x2a2724, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const sri = createHumanoidGLB(SPEC('sri'));
  sri.root.position.set(-1.1, 0, 0);
  sri.root.rotation.y = Math.PI;
  const kong = createHumanoidGLB(SPEC('ahKong'));
  kong.root.position.set(0, 0, 0);
  kong.root.rotation.y = Math.PI;
  if (!kong.held.cigarette) kong.holdItem('cigarette', 'R');
  const som = createHumanoidGLB(SPEC('somchai'));
  const stool = new THREE.Object3D();
  stool.position.set(1.15, 0.46, 0);
  stool.rotation.y = Math.PI;
  scene.add(stool);
  som.sitAt(stool, { pose: 'sit' });
  som.setTalking(true);
  for (const h of [sri, kong]) scene.add(h.root);

  // the player at a test wheel (off to the side)
  const seat = new THREE.Object3D();
  seat.position.set(4, 0.5, 0);
  scene.add(seat);
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.34, -0.4);
  pivot.rotation.x = -0.45;
  seat.add(pivot);
  const spin = new THREE.Group();
  pivot.add(spin);
  spin.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.016, 10, 48), paintedMaterial({ color: 0x1b1a19, roughness: 0.55 })));
  const reachT = new THREE.Object3D();
  reachT.position.set(0.25, 0.3, -0.45);
  seat.add(reachT);
  const player = new PlayerBodyGLB(SPEC('player'));
  scene.add(player.root);
  player.enterVehicle({ kind: 'taxi', anchors: { driverSeat: seat, steeringWheel: pivot }, parts: { steering: { spin } }, steeringRadius: 0.19 });

  if (params.get('sheet')) await holdSheet(engine, scene, player, Number(params.get('sheet')));

  // ---- cycle
  let t = 0, ai = -1, hi = -1;
  const all = [sri, kong, som, player.humanoid];
  engine.onUpdate((dt) => {
    t += dt;
    const a = Math.floor(t / 3.2) % ACTS.length;
    if (a !== ai) { if (ai >= 0) sri.stop(ACTS[ai]); ai = a; sri.play(ACTS[a]); }
    if (params.has('steer') || params.has('hold')) {
      spin.rotation.z = Number(params.get('steer') || 0);
      const hi2 = params.get('hold') || 'none';
      if (hi !== hi2) { hi = hi2; player.hold(hi2 === 'none' ? null : hi2); }
      return;
    }
    spin.rotation.z = Math.sin(t * 0.9) * 1.1;
    const hidx = Math.floor(t / 4) % HOLD.length;
    if (hidx !== hi) { hi = hidx; player.hold(HOLD[hidx]); }
    if (Math.floor(t / 6) !== Math.floor((t - dt) / 6)) player.reach(reachT, { hand: 'R' });
  }, 5);

  // ---- metrics (after the characters, order 20)
  const R = (window.__handsReport = { frames: 0, maxWristBend: {}, flips: {}, snaps: {}, torso: {} });
  const prevQ = new Map(), prevF = new Map();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q = new THREE.Quaternion();
  engine.onUpdate(() => {
    R.frames++;
    for (const h of all) {
      const id = h.look.id, I = h.t.index;
      for (const s of ['l', 'r']) {
        const k = id + '_' + s;
        const lo = h.rig.bones[I['lowerarm_' + s]], hb = h.rig.bones[I['hand_' + s]], mid = h.rig.bones[I['middle_01_' + s]];
        if (!lo || !hb || !mid) continue;
        lo.getWorldPosition(v1); hb.getWorldPosition(v2); mid.getWorldPosition(v3);
        const bend = v2.clone().sub(v1).angleTo(v3.clone().sub(v2));
        R.maxWristBend[k] = Math.max(R.maxWristBend[k] || 0, +bend.toFixed(2));
        hb.getWorldQuaternion(q);
        const pq = prevQ.get(k);
        if (pq && pq.angleTo(q) > 0.7) R.flips[k] = (R.flips[k] || 0) + 1;
        prevQ.set(k, q.clone());
        for (const f of ['index', 'middle', 'ring', 'pinky']) {
          const b = h.rig.bones[I[`${f}_02_${s}`]];
          if (!b) continue;
          const fk = k + f, pf = prevF.get(fk);
          if (pf && pf.angleTo(b.quaternion) > 0.45) R.snaps[k] = (R.snaps[k] || 0) + 1;
          prevF.set(fk, b.quaternion.clone());
        }
        const sp1 = h.rig.worldPos(I.spine_01, new THREE.Vector3()), sp3 = h.rig.worldPos(I.spine_03, new THREE.Vector3());
        const ab = sp3.clone().sub(sp1), kk = THREE.MathUtils.clamp(v2.clone().sub(sp1).dot(ab) / ab.lengthSq(), 0, 1);
        if (v2.distanceTo(sp1.addScaledVector(ab, kk)) < 0.09 * h.scale) R.torso[k] = (R.torso[k] || 0) + 1;
      }
    }
  }, 30);

  // ---- camera
  const eye = new THREE.Object3D();
  let cam = params.get('cam');
  window.__hp = params; // several stills per boot: change the parameters between frames
  const STILL = { read: 1, orbit: 1, fp: 1, fpdown: 1, wheelL: 1, wheelR: 1, kong: 1, palm: 1, holdL: 1 };
  if (STILL[cam]) {
    // close-ups: placed every frame from the hands themselves
    const T = new THREE.Vector3(), E = new THREE.Vector3(), M = new THREE.Matrix4();
    const cm = engine.camera || cameraRig.camera;
    scene.add(eye);
    cameraRig.attach(eye, scene, { yaw: 0, pitch: 0 });
    cameraRig.lookEnabled = false;
    const mid = (h, s, out) => h.rig.worldPos(h.t.index['middle_01_' + s], out);
    engine.onUpdate(() => {
      const P = player.humanoid;
      cam = params.get('cam');
      let fov = 40;
      if (cam === 'fp' || cam === 'fpdown') { player.eye.getWorldPosition(E); T.set(4 + Number(params.get('tx') || 0), Number(params.get('ty') || (cam === 'fp' ? 0.86 : 0.74)), Number(params.get('tz') || -0.45)); fov = Number(params.get('fov') || 68);
        if (params.get('cut')) P.U.uFpCut.value.fromArray(params.get('cut').split(',').map(Number)); // the collar seam, see PlayerBody splitHead
       }
      else if (cam === 'wheelL' || cam === 'wheelR') { const s = cam === 'wheelL' ? 'l' : 'r'; mid(P, s, T); player.eye.getWorldPosition(E).lerp(T, 0.55); E.x += s === 'l' ? -0.04 : 0.04; }
      else if (cam === 'read') {
        cm.position.copy(window.__eyeP);
        cm.quaternion.copy(window.__eyeQ);
        cm.fov = Number(params.get('fov') || 58);
        cm.updateProjectionMatrix();
        cm.updateMatrixWorld(true);
        return;
      } else if (cam === 'orbit') {
        const who = { player: P, kong, som, sri }[params.get('who') || 'player'];
        mid(who, params.get('s') || 'l', T);
        const az = (Number(params.get('az') || 0) * Math.PI) / 180, el = (Number(params.get('el') || 20) * Math.PI) / 180, r = Number(params.get('d') || 0.35);
        E.set(T.x + Math.sin(az) * Math.cos(el) * r, T.y + Math.sin(el) * r, T.z + Math.cos(az) * Math.cos(el) * r);
      } else if (cam === 'holdL') { mid(P, 'l', T); player.eye.getWorldPosition(E); fov = 50; }
      else if (cam === 'kong') { mid(kong, 'r', T); E.copy(T).add(new THREE.Vector3(0.12, 0.08, 0.34)); }
      else { mid(som, 'r', T); E.copy(T).add(new THREE.Vector3(0.1, 0.3, 0.12)); }
      cm.fov = fov;
      cm.updateProjectionMatrix();
      cm.position.copy(E);
      cm.quaternion.setFromRotationMatrix(M.lookAt(E, T, new THREE.Vector3(0, 1, 0)));
      cm.updateMatrixWorld();
    }, 55);
    window.__chars = all;
    window.__player = player;
    return;
  }
  if (params.get('cam') === 'wheel') eye.position.set(4.9, 1.35, -1.2);
  else eye.position.set(0, 1.35, 3.4);
  scene.add(eye);
  const look = params.get('cam') === 'wheel' ? new THREE.Vector3(4, 0.95, -0.2) : new THREE.Vector3(0, 1.0, 0);
  const d = look.clone().sub(eye.position);
  cameraRig.attach(eye, scene, { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) });
  cameraRig.lookEnabled = false;
  window.__chars = all;
}
