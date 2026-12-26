// Through the windshield. A woman in white steps off the verge into the headlights; there is no time. The bonnet
// folds her, her head comes through the glass and stops a hand's length from Ton's face. The engine dies, the
// radio cuts. Nothing but blood running and dripping on the dash. Then her eyes open and find him, and she smiles,
// too late to be alive. He blinks: no one there. The glass is only cracked, but some of the blood stays.
// Never kills. Scheduling: Director._guaranteeHead (once a night, from ride 2, one big scare a ride).
import * as THREE from 'three';
import { WindshieldBody, playerHit, prepareSurface, breakPane, isPaneBroken, bodyOf } from '../../../creatures/index.js';
import { faceBlood, goreReduced } from '../../../render/index.js';
import { audio } from '../../../audio/index.js';
import { CHARACTERS } from '../../data/characters.js';
import { S, bloodDrip } from '../helpers.js';
import { makeVisible } from '../scare.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function canStart() {
  const t = S.taxi();
  if (!t?.glass?.panes?.windshield || !S.cameraInside() || isPaneBroken(t, 'windshield') || t.glass.panes.windshield.uniforms.uHole.value.z > 0) return false;
  if (S.passengerId?.() === 'womanWhite') return false; // she is sitting behind him
  // open road: straight enough for the headlights to find her
  const a = S.roadAhead(10, 0), b = S.roadAhead(55, 0);
  return Math.abs(Math.atan2(Math.sin(a.yaw - b.yaw), Math.cos(a.yaw - b.yaw))) < 0.3;
}

export async function run(E) {
  const t = E.taxi;
  if (!t) return;
  const body = bodyOf(t), rig = E.g.cameraRig, sim = t.physicsSim;
  const base = CHARACTERS.womanWhite.appearance;
  const b = E.track(new WindshieldBody({ ...base, id: 'windshieldWoman', ghost: { ...base.ghost, pale: 0.6, wet: 1, decay: 0.22 } }));
  const h = b.h;
  E.debug = { b, h };
  prepareSurface(t); // what the glass and her hair will lie on
  // she stands on the verge, side on, then walks into the lane as the lights reach her
  const v0 = Math.max(6, (t.speedKmh || 30) / 3.6), far = Math.max(26, v0 * 2.7);
  const lane = S.roadAhead(far, -1.55), verge = S.roadAhead(far, -4.4);
  S.engine.scene.add(h.root);
  b.stand(verge.pos, Math.atan2(verge.pos.x - lane.pos.x, verge.pos.z - lane.pos.z));
  makeVisible(h);
  E.event('encounter:windshieldHead');
  h.lookAt(S.engine.camera, { speed: 2.2, unlimited: true });
  h.walkTo?.(lane.pos, { speed: Math.max(1.2, 2.85 / Math.max(1.4, (far - 9) / v0)) });
  S.sfx('sting_low', { volume: 0.5 });
  // whatever he does with the wheel or the brake, she is in front of the bonnet
  const nose = V(0.18, 0, -2.25), p = new THREE.Vector3();
  let near = false;
  await E.until((dt, el) => {
    const d = S.aheadOf(h.root.getWorldPosition(p));
    if (!near && d < 9) {
      near = true;
      S.sfx('scratch_glass', { volume: 0.7, rate: 0.5 }); // the tyres
    }
    if (d < 8) {
      const n = body.localToWorld(nose.clone());
      const lat = n.sub(p).dot(lane.right);
      h.root.position.addScaledVector(lane.right, Math.max(-1, Math.min(1, lat)) * Math.min(1, dt * 7));
    }
    // he stopped in time: she does the rest
    if (el > 2 && (t.speedKmh || 0) < 9) h.root.position.addScaledVector(S.taxiForward(), -Math.min(d - 1.5, dt * 15));
    return d < 2.3;
  }, 9);
  if (!E.alive) return;

  // ---- impact
  const v = Math.max(4, sim.v || 0);
  const radio = !!t.state.radioOn, engineOn = t.state.engineOn, spec = t.autopilotSpec, wantV = spec?.speed;
  let held = true;
  E.frame((dt) => {
    if (!held) return;
    sim.v *= Math.exp(-dt * 3.4);
    if (sim.v < 0.4) sim.v = 0;
    if (spec) spec.speed = sim.v;
  }, 19);
  const back = () => {
    held = false;
    t.state.engineOn = engineOn;
    if (spec) spec.speed = wantV;
    t.setCabinOverride(null, 0);
    rig?.setFocus?.(null);
  };
  E.cleanup(back);
  playerHit(0.6); // he shuts his eyes, as anyone would
  const hole = b.slam(t);
  const brk = breakPane(t, 'windshield');
  rig?.shake?.(1);
  S.sfx('collision_thud', { volume: 1, rate: 0.7 });
  S.sfx('scare_hit', { volume: 1, rate: 0.8 });
  S.sfx('bone_crack', { volume: 1, rate: 0.7 });
  S.sfx('neck_snap', { volume: 0.8, rate: 0.75, delay: 0.09 });
  // thrown at the wheel by the brakes, back into the seat
  const off0 = rig?.extraOffset?.clone();
  if (off0) E.until((dt, el) => (rig.extraOffset.copy(off0).add(V(0, -0.035, -0.10).multiplyScalar(Math.exp(-el * 3.2) * Math.sin(Math.min(1, el / 0.22) * Math.PI * 0.5))), el > 1.6), 2).then(() => rig.extraOffset.copy(off0));
  await E.wait(0.09);
  if (!E.alive) return;
  brk.pierce(hole);
  t.damage?.dent?.(body.localToWorld(V(0.2, 0.86, -1.5)), 0.05, 0.5);
  t.damage?.breakLight?.(-1, 0.5);
  const mark = (kind, du, dv, o) => t.addGlassMark('windshield', kind, new THREE.Vector2(hole.uv[0] + du, hole.uv[1] + dv), o);
  mark('blood_impact', -0.02, 0.10, { size: 1.05, seed: 5 });
  mark('blood_smear', -0.02, -0.3, { size: 1.5, angle: 1.45, drips: 5, seed: 8 });
  mark('blood_handprint', -0.31, 0.03, { size: 1, drag: true, seed: 3 });
  // thrown over the dash and at him
  const at = b.headAt, B = t.blood;
  B?.spatterAt?.(at.clone(), V(-0.12, -0.24, -0.26), { tile: 'pool', size: 0.3, amount: 1.3 }); // the top of the dash, under her
  B?.spatterAt?.(at.clone(), V(-0.42, -0.24, -0.27), { tile: 'spatter0', size: 0.6, amount: 1.6 });
  B?.spatterAt?.(at.clone(), V(-0.35, -0.5, -0.12), { tile: 'spatter2', size: 0.5, amount: 1.5 }); // its face, over the radio
  B?.spatterAt?.(at.clone(), V(0.12, -0.5, 0.02), { tile: 'spatter2', size: 0.4, amount: 1.4 }); // the wheel, the column
  E.g.postfx?.bloodSplash?.(0.55, { from: 'left' });
  // everything electrical goes
  t.state.engineOn = false;
  S.sfx('engine_stall', { object: body, volume: 0.9 });
  audio.radio?.setStatic?.(1);
  E.cleanup(() => audio.radio?.setStatic?.(0));
  setTimeout(() => (radio && E.alive && t.setControl('radio', false), audio.radio?.setStatic?.(0)), 420);
  t.setCabinOverride(0.13, 0.7); // the dome lamp's contact, shaken loose
  const lampAt = new THREE.Object3D();
  lampAt.position.copy(b.eye).add(V(-0.12, 0.2, -0.12));
  body.add(lampAt);
  E.track(lampAt);
  const lamp = E.track(S.tempLight({ object: lampAt, color: 0xc9d6e0, intensity: 0, distance: 2.2, decay: 2, flicker: 'none', glow: false, priority: 9 }));
  E.frame((dt, el) => lamp?.setIntensity?.(lit * (0.86 + 0.14 * Math.sin(el * 31) * Math.sin(el * 7.3))));
  let lit = 0.12;
  // the passenger: a person cannot look away, a ghost does not mind
  const ph = S.passengerHumanoid(E.ctx), ghost = E.ctx.ride?.data?.identity === 'ghost' || !!ph?.spec?.ghost;
  const headW = new THREE.Vector3();
  if (ph && !ghost) {
    ph.setExpression?.({ fear: 1, surprise: 0.8 });
    S.sfx('breath', { object: ph.root, volume: 0.9, rate: 1.25 });
    E.cleanup(() => ph.setExpression?.({ fear: 0, surprise: 0 }));
  } else if (ph) ph.setExpression?.({ smile: 0.35 });
  // ---- silence
  let run = 0, drip = 0.6;
  E.frame((dt) => {
    if (!h.root.visible) return;
    run = Math.min(1, run + dt / 5.5);
    b.bleed?.(run);
    b.headWorld(headW);
    if ((drip -= dt) < 0) {
      drip = 0.55 + Math.random() * 0.8;
      bloodDrip(headW.clone().add(V(0, -0.1, 0)), 0.35);
      S.sfx('splash', { position: headW, volume: 0.07, rate: 2.2 + Math.random() * 0.5 });
    }
  });
  const dir = new THREE.Vector3();
  E.frame(() => rig?.setFocus?.(dir.copy(headW).sub(S.engine.camera.getWorldPosition(p)).multiplyScalar(8).add(p), 0.35)); // he can look away; it is hard to
  if (!(await E.wait(goreReduced() ? 2.4 : 4.6))) return; // 'reduced': no lingering
  // ---- the eyes
  b.eyes(true);
  h.setGhost({ pupils: -0.4, stare: 1 }, 60);
  S.sfx('sting_high', { volume: 0.35, rate: 0.7 });
  if (!(await E.wait(0.7))) return;
  b.wake = 1;
  S.sfx('bone_crack', { position: headW, volume: 0.5, rate: 0.6 });
  if (!(await E.wait(1.5))) return;
  await E.until((dt, el) => {
    const k = Math.min(1, el / 1.5);
    b.smile = k * k;
    h.setExpression({ smile: 0.6 * b.smile }); // more would lift the cheeks over her eyes
    h.setGhost({ mouthStretch: 0.1 + 0.25 * k * k, stare: 1 - 0.4 * k }, 20);
    return el > 1.5;
  }, 2);
  S.sfx('breath_neck', { volume: 0.7, rate: 0.6 });
  if (!(await E.wait(1.25))) return;
  // ---- a blink
  lit = 0;
  t.setCabinOverride(0, 0);
  faceBlood.flinch(0.3);
  if (!(await E.wait(0.12))) return;
  b.hide(); // the hole, the cracks and the blood stay: until the glass is replaced
  held = false;
  S.sfx('sting_reveal', { volume: 0.25, rate: 0.6 });
  rig?.setFocus?.(null);
  if (!(await E.wait(1.6))) return;
  back();
  S.sfx('engine_start', { object: body, volume: 0.8 });
  if (radio) t.setControl('radio', true);
  E.outcome?.('gone');
  if (ph && !ghost) {
    ph.setExpression?.({ fear: 0, surprise: 0 });
    await E.wait(1.2);
    const who = S.passengerId(E.ctx);
    if (E.alive && who) await E.say([{ who, th: 'จอดทำไม... ข้างหน้าไม่มีใครนี่', en: 'Why did we stop... There’s nobody out there.' }]);
  } else {
    await E.wait(1.2);
    if (E.alive) await E.say([{ who: 'player', tone: 'thought', th: 'ไม่มีใคร... แล้วเลือดนี่ของใคร', en: 'No one... Then whose blood is this?' }]);
  }
}
