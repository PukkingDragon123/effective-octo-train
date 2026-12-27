// What each of the two can notice about the other one, and only about the other one (docs/COOP.md, the table of clues).
// It runs on both sides: `s.mate` = the partner is dead. Nothing here is ever said or written on the screen.
//   the side window next to him   mists over by itself     | stays clear
//   the springs on his side       sit low, his seat creaks | level, silent
//   his reflection in the glass   moves with him           | half a second late, once a ride
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { LAYERS } from '../../core/layers.js';
import { damp } from '../../core/math.js';

const LEAN = 0.021; // the car's roll toward the heavier side (rad)
const LATE = 0.5; // seconds
export const mateOf = (s) => s.partner || s.puppet;

export function startClues(s) {
  if (s.clues) return;
  const t = g.taxi, his = s.guest ? 'fr' : 'fl', mine = s.guest ? 'fl' : 'fr', side = s.guest ? -1 : 1;
  const C = (s.clues = { roll: 0, breath: 2, creak: 5, gaze: 0, late: null, armed: false });
  const p = new THREE.Vector3();
  // after the taxi has set its body, before the camera looks
  s.onFrame((dt) => {
    t.setFog(his, s.mate ? 0 : 0.4);
    t.setFog(mine, s.guest ? 0.3 : 0.12);
    C.roll = damp(C.roll, s.mate || s.staged ? 0 : LEAN * side, 0.8, dt);
    t.bodyPivot.rotation.z += C.roll;
    if (s.mate) return watchLate(s, C, his, dt);
    if ((C.breath -= dt) < 0) {
      C.breath = 3.4 + Math.random() * 1.6;
      if (t.state.windows[his] < 0.2 && mateOf(s)) t.addBreathFog(his, p.copy(mateOf(s).humanoid.headPosition).lerp(t.glass.panes[his].mesh.getWorldPosition(new THREE.Vector3()), 0.7), 0.5);
    }
    const jolt = Math.abs(t.physicsSim.susp.heave - (C.heave ?? 0)) / Math.max(dt, 1e-3);
    C.heave = t.physicsSim.susp.heave;
    if ((C.creak -= dt) < 0 && (jolt > 0.05 || C.creak < -4) && t.speedKmh > 12) {
      C.creak = 6 + Math.random() * 6;
      g.audio?.play?.('seat_creak', { object: t.seats[s.guest ? 'driver' : 'frontPassenger'], volume: 0.3, rate: 0.95 + Math.random() * 0.15 });
    }
  }, 11);
}

/** A new ride: the late reflection may show once more. */
export const armLate = (s) => s.clues && ((s.clues.armed = true), (s.clues.gaze = 0));

/** Built ahead of time (hidden), so that looking at the window never costs a frame. */
export function prepareLate(s) {
  const h = mateOf(s)?.humanoid;
  if (!s.mate || !s.clues || s.clues.double || !h?.createReflectionDouble) return null;
  const d = h.createReflectionDouble({});
  d.setFollow(false);
  h.root.parent.add(d.root);
  d.setVisible(false);
  s.offs.push(() => d.dispose());
  return (s.clues.double = d).root;
}

function watchLate(s, C, pane, dt) {
  const d = C.double, h = mateOf(s)?.humanoid;
  if (!d || d.disposed || !h) return;
  const looking = !s.staged && g.taxi.getGazeTarget?.() === pane;
  if (!C.late) {
    C.gaze = looking && C.armed ? C.gaze + dt : 0;
    if (C.gaze > 0.2) {
      C.late = { t: 0, buf: [] };
      C.armed = false;
      h.setLayer(LAYERS.MAIN_ONLY);
      d.setLayer(LAYERS.REFLECTION_ONLY);
    } else return;
  }
  const L = C.late;
  L.t += dt;
  record(L, h);
  replay(L, h, d);
  d.setVisible(true);
  if (L.t > 9 && !looking) {
    C.late = null;
    d.setVisible(false);
    h.setLayer(LAYERS.DEFAULT);
  }
}

function record(L, h) {
  const bones = h.rig?.bones || [], r = L.buf.length > 120 ? L.buf.shift() : { ip: new THREE.Vector3(), iq: new THREE.Quaternion(), rp: new THREE.Vector3(), rq: new THREE.Quaternion(), b: new Float32Array(bones.length * 7) };
  r.t = L.t;
  r.ip.copy(h.inner.position);
  r.iq.copy(h.inner.quaternion);
  r.rp.copy(h.root.position);
  r.rq.copy(h.root.quaternion);
  for (let i = 0; i < bones.length; i++) {
    bones[i].quaternion.toArray(r.b, i * 7);
    bones[i].position.toArray(r.b, i * 7 + 4);
  }
  L.buf.push(r);
}
function replay(L, h, d) {
  let r = L.buf[0];
  for (const x of L.buf) if (x.t <= L.t - LATE) r = x;
  const bones = d.boneList || [];
  d.root.position.copy(r.rp);
  d.root.quaternion.copy(r.rq);
  d.root.scale.copy(h.root.scale);
  d.inner.position.copy(r.ip);
  d.inner.quaternion.copy(r.iq);
  for (let i = 0; i < bones.length && i * 7 < r.b.length; i++) {
    bones[i].quaternion.fromArray(r.b, i * 7);
    bones[i].position.fromArray(r.b, i * 7 + 4);
  }
}
