// Off-road crash detector. Hitting something is never the end: the car dents, the engine may die, Ton starts it again and
// drives on (src/vehicle/Damage.js). Leaving the road is recoverable too: slow down and back out. Even a real fall (off
// the bridge, over the edge) is forgiven: the picture goes black, and the vehicle stands on the road again with new
// dents. Only the third fall of the same night ends in g.kill('offRoad') (the crash, the TV news, the last checkpoint).
// Only while the player is in control (no autopilot, no cutscene).
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { kill } from '../death/index.js';
import '../death/offRoad.js';
import './FirstHints.js';
import './Jumpscare.js';
import './Aftermath.js';
import './DriveReactions.js';
import './Pray.js';
import '../economy/index.js';
import '../congee/index.js';
import '../stamina/index.js';
import '../stamina/snacks.js';
import './WheelView.js';
import './SelfTalk.js';
import './Lessons.js';

const STATES = new Set(['intro', 'garage', 'tutorial', 'shift']);
const CFG = {
  fallDrop: 3.5, // m below the road surface beside it (a real drop: off the bridge or a cliff)
  fallDwell: 0.6, // s spent falling before it counts
  forgiven: 2, // falls per night that only cost a moment
  stallSpeed: 13, // m/s into something solid that kills the engine
};
let falls = 0, rescuing = false;
let installed = false;
let falling = 0;
let pr = null;

function active() {
  return !!g.fsm && !!g.world?.road && STATES.has(g.fsm.currentName) && !g.isDying?.() && !g.godMode;
}
function controlled() {
  const v = g.player?.vehicle;
  if (!v) return null;
  if (v === g.bike && g.bike.controlsEnabled && !g.bike.autopilotSpec && !g.bike.crashed) return 'bike';
  if (v === g.taxi && g.taxi.controlsEnabled && !g.taxi.autopilotSpec && !g.taxi.physicsSim?.frozen) return 'taxi';
  return null;
}
/** Back on the asphalt where it left it, facing the way it was going. */
async function rescue(kind, veh, at) {
  rescuing = true;
  veh.controlsEnabled = false;
  try {
    await g.cine.fade(1, 0.25);
    const road = g.world.road, smp = road.sample(at.id, at.s);
    const back = veh.root.getWorldDirection(new THREE.Vector3()).dot(smp.tangent) > 0; // local forward is -z
    const lane = -(smp.width ?? 6) / 4; // left lane
    const pos = smp.pos.clone().addScaledVector(smp.right, back ? -lane : lane);
    const t = smp.tangent;
    veh.setPose(pos, back ? Math.atan2(t.x, t.z) : Math.atan2(-t.x, -t.z));
    if (kind === 'bike') veh.v = 0;
    else veh.stop?.();
    await new Promise((r) => setTimeout(r, 700));
    await g.cine.fade(0, 1.1);
  } finally {
    veh.controlsEnabled = true;
    rescuing = false;
  }
  if (!g.dialogue?.busy) g.dialogue?.play?.([{ who: 'player', th: 'เฮ้ย… เกือบไปแล้ว ใจเย็น ๆ ไอ้ต้น', en: 'Whoa... that was close. Easy, Ton.' }]);
}
function fell(kind, veh) {
  falling = 0;
  if (falls++ < CFG.forgiven && g.cine && veh.setPose) rescue(kind, veh, { id: pr.id ?? pr.roadId, s: pr.s });
  else kill('offRoad', { vehicle: kind, noLastChance: true, cause: 'fall' });
}

function tick(dt) {
  const kind = active() ? controlled() : null;
  if (!(dt > 0) || !kind || rescuing) {
    falling = 0;
    return;
  }
  const veh = kind === 'bike' ? g.bike : g.taxi;
  const pos = veh.root.position;
  pr = g.world.road.project(pos, veh.physics?.roadRef?.id ?? null, pr);
  const beyond = Math.abs(pr.lateral) > pr.width / 2 + 0.3;
  const drop = pr.y + 0.03 - pos.y;
  falling = beyond && drop > CFG.fallDrop ? falling + dt : 0;
  if (falling > CFG.fallDwell) fell(kind, veh);
}

function onImpact(e) {
  if (!active() || controlled() !== 'taxi' || !(e?.solid || e?.rail) || (e.speed || 0) < CFG.stallSpeed) return;
  g.taxi.machine?.stall('hit'); // holding the throttle turns the key again
}

/** Install once (idempotent). */
export function ensureOffRoad() {
  if (installed || !g.engine) return;
  installed = true;
  if (!g.kill) g.kill = kill;
  g.engine.onUpdate(tick, 36);
  bus.on('taxi:collision', onImpact);
  bus.on('game:state', ({ state, params } = {}) => state === 'garage' && (params?.newNight || params?.restart) && (falls = 0));
}

bus.on('game:state', () => ensureOffRoad());
