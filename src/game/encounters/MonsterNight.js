// Which of the seven waits in this ride, and where (data/monsters.js MONSTER_NIGHT). Watches the ride under
// way and starts its monster at the right stretch of road: once a ride, never within MIN_GAP seconds of the
// last one, never in the first ride, never over another scare, a QTE or a stop.
import { g } from '../context.js';
import { engine } from '../../core/Engine.js';
import { bus } from '../../core/Events.js';
import * as S from './stage.js';
import * as Creatures from '../../creatures/index.js';
import { MONSTER_NIGHT, MIN_GAP } from '../data/monsters.js';
import { monsterExists } from './monsters.js';
import { taxiRoad } from '../ride/fx.js';
import { keepPictures } from '../../render/index.js';
import '../systems/CabControls.js';

const SCARY = new Set(['scare', 'folklore', 'rule']);
const NEED = 300; // m of road left before the fork: room for the tell, the pressure and the exit
const done = new Set(); // ride ids served tonight
let last = -1e9, acc = 0, preloaded = null, letGo = null;

/** Has this ride's monster been and gone (or is it out now)? */
export const monsterServed = (rideId) => done.has(rideId);

export const resetMonsterNight = () => {
  done.clear();
  last = -1e9;
  preloaded = null;
};

function here(plan, r, ride) {
  const remaining = (ride.forkS ?? 3400) - r.s;
  if (remaining < NEED) return false;
  if (plan.near) {
    const p = S.landmarkPos(plan.near);
    const a = p ? S.aheadOf(p) : -1;
    if (a > plan.lead[0] && a < plan.lead[1] && S.distTo(p) < plan.lead[1] + 60) return true;
  }
  if (plan.s?.some(([a, b]) => r.s >= a && r.s <= b)) return true;
  return ride.progress > 0.55 && remaining < 1000; // the place went by without a clear moment: here will do
}

function tick(dt) {
  if ((acc += dt) < 0.4) return;
  acc = 0;
  const ride = g.ride, plan = ride && MONSTER_NIGHT[ride.data?.id];
  if (!plan || g.monster || !g.fsm?.is?.('shift') || g.isDying?.()) return;
  if (preloaded !== plan.id) {
    preloaded = plan.id;
    // the model and all its pictures, minutes before it is due; let go when the next ride starts
    Creatures.preloadMonsters?.([plan.id])?.then?.(() => {
      const file = preloaded === plan.id && Creatures.monsterScene?.(plan.id);
      if (file) letGo = keepPictures(file, { soft: true });
    }).catch(() => {});
    Creatures.prewarmCreatures?.([plan.id]).catch(() => {}); // (sculpted ones: built in slices, long before it is due)
  }
  if (done.has(ride.data.id) || ride.phase !== 'riding' || !monsterExists(plan.id)) return;
  if (engine.time - last < MIN_GAP || !S.cameraInside() || S.speedKmh() < 15 || g.qte?.active || g.dialogue?.busy) return;
  if ([...(g.director?.running?.values() || [])].some((e) => e.alive && SCARY.has(e.def.kind))) return;
  const r = taxiRoad();
  if (r?.id !== 'main' || !here(plan, r, ride)) return;
  done.add(ride.data.id);
  last = engine.time;
  console.info('[monster]', plan.id, 'in ride', ride.data.id, 's=' + r.s.toFixed(0));
  g.director.start(plan.id, { ride, passenger: ride.passenger, scheduled: true });
}

let installed = false;
export function installMonsterNight() {
  if (installed) return;
  installed = true;
  engine.onUpdate(tick, 6);
  // the last ride's monster is let go (model, clips, pictures) when the next ride starts
  bus.on('ride:start', (e) => {
    preloaded = null;
    letGo?.();
    letGo = null;
    Creatures.unloadMonsters?.([MONSTER_NIGHT[e?.id]?.id]);
  });
  bus.on('encounter:end', (e) => {
    if (Object.values(MONSTER_NIGHT).some((p) => p.id === e?.id)) last = engine.time;
  });
}
