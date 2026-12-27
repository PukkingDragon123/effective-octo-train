// How Ton and his passengers feel the driving. Ton gasps or curses on hard braking, a swerve, a near crash, a near fall off
// the edge (SelfTalk.react: rarely, another line each time); passengers lurch in their seats and now and then say
// something about it (ride/Life.js).
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { react } from './SelfTalk.js';

let paxCd = 0, lastV = 0, saidAt = -99, edgeT = 0;

/** The body goes with the car (forward on the brake, sideways in a swerve), then settles; a word about it, perhaps. */
function lurch(ev, x, y) {
  const r = g.ride, h = r?.passenger?.humanoid;
  if (!r?.passenger?.aboard || paxCd > 0) return false;
  paxCd = 5;
  if (h) {
    const L = (h.bodyLean = h.bodyLean?.isVector2 ? h.bodyLean : new THREE.Vector2());
    L.set(x, y);
    let t = 0;
    const off = g.engine.onUpdate((dt) => {
      t += dt;
      L.multiplyScalar(Math.exp(-dt * 3.5));
      if (t > 1.6 || h.disposed) {
        L.set(0, 0);
        off();
      }
    }, 14);
  }
  if (!ev || !r.life?.react(ev)) return false;
  saidAt = g.engine.time;
  return true;
}
/** One voice per jolt: theirs if they have something to say, else his. */
const jolt = (ev, pax, x, y) => { if (!lurch(pax, x, y) && g.engine.time - saidAt > 10) react(ev); };

function tick(dt) {
  if (!(dt > 0) || !g.fsm || !['shift', 'tutorial', 'intro'].includes(g.fsm.currentName) || g.isDying?.()) return;
  paxCd = Math.max(0, paxCd - dt);
  const v = g.player?.vehicle;
  const taxi = v === g.taxi && g.taxi?.controlsEnabled;
  const bike = v === g.bike && g.bike?.controlsEnabled;
  if (!taxi && !bike) return;
  const veh = taxi ? g.taxi : g.bike;
  const kmh = Math.abs(veh.speedKmh || 0);
  if (taxi) {
    const sim = g.taxi.physicsSim;
    if ((sim.accLong ?? 0) < -6.2 && kmh > 22) {
      jolt('hardBrake', 'brake', 0, 0.22);
    } else if (Math.abs(sim.accLat ?? 0) > 6.5 && kmh > 30) {
      jolt('swerve', null, Math.sign(sim.accLat) * -0.2, 0);
    }
    if ((sim.wallContact || 0) > 0.2 && kmh > 25) {
      jolt('nearCrash', 'crash', 0.15, 0.15);
    }
  } else {
    const dv = (Math.abs(g.bike.v) - lastV) / dt;
    lastV = Math.abs(g.bike.v);
    if (dv < -5.5 && kmh > 18) react('hardBrake');
  }
  // the edge: off the asphalt, the ground already falling away below
  if ((edgeT += dt) < 0.25) return;
  edgeT = 0;
  const pr = g.world?.road?.project(veh.root.position);
  if (pr && Math.abs(pr.lateral) > pr.width / 2 + 0.5 && pr.y - veh.root.position.y > 0.7 && kmh > 10) react('nearFall');
}

let installed = false;
bus.on('game:state', () => {
  if (installed || !g.engine) return;
  installed = true;
  g.engine.onUpdate(tick, 38);
  bus.on('bike:impact', (e) => {
    react('nearCrash');
    if (e?.rail && e.point) {
      try {
        g.particles?.emit?.('sparks', { position: e.point, burst: true, autoDispose: true, count: 30 });
        g.audio?.play?.('scratch_glass', { position: e.point, volume: 0.7, rate: 0.55 });
      } catch (err) {
        /* cosmetic */
      }
      g.cameraRig?.shake?.(0.35);
    }
  });
  bus.on('taxi:collision', (e) => {
    if ((e?.speed || 0) < 2) return;
    jolt('nearCrash', 'crash', 0.1, 0.28);
  });
  // a new night: the taxi comes back straight from Ah Kong's hammer
  bus.on('game:state', ({ state, params } = {}) => {
    if (state === 'garage' && (params?.restart || params?.newNight)) g.taxi?.damage?.repair?.();
  });
});
