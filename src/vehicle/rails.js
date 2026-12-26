// Guardrails as hard walls for the vehicles: the world's placement lists every guardrail run
// ({ type:'guardrail', id (spline), s0, s1, side ±1 }, the rail at lateral side * (halfWidth + 0.45)).
import { bus } from '../core/Events.js';

const cache = new WeakMap();
export const RAIL_OFFSET = 0.45;

// torn spans (src/world/Damage.js tears the beam on a hard hit): no wall there any more
const torn = []; // { id, side, s0, s1 }
let lastWorld = null;
bus.on('world:railDamage', (e) => {
  if (!e?.tear || !e.point || !lastWorld?.road) return;
  const pr = lastWorld.road.project(e.point);
  if (!pr) return;
  const half = 1.1 + Math.min(2.4, (e.speed || 0) * 0.09) + 0.4; // the world's torn length, plus the gap's ragged ends
  torn.push({ id: pr.id, side: Math.sign(pr.lateral) || 1, s0: pr.s - half, s1: pr.s + half });
});

function runs(world) {
  const items = world?.placement?.items;
  if (!items) return null;
  let c = cache.get(items);
  if (!c || c.n !== items.length) {
    c = { n: items.length, by: {} };
    for (const it of items) if (it.type === 'guardrail') (c.by[it.id] ||= []).push({ s0: it.s0, s1: it.s1, side: Math.sign(it.side) || 1, broken: !!it.broken });
    cache.set(items, c);
  }
  return c.by;
}
/** Is there a guardrail on `side` (±1) of spline `id` at `s`? */
export function railAt(world, id, s, side) {
  lastWorld = world;
  for (const t of torn) if (t.id === id && t.side === side && s >= t.s0 && s <= t.s1) return false;
  const by = runs(world);
  const list = by?.[id];
  if (!list) return false;
  for (const r of list) if (r.side === side && s >= r.s0 && s <= r.s1 && !r.broken) return true;
  return false;
}

/**
 * How far from the road centre a vehicle may be. A rail is solid from both sides: `mem` (one plain object
 * per vehicle) remembers which side the vehicle is on, and that only changes where there is no rail (a torn
 * gap, past the end of a run, another road), so a wall can never move the vehicle across the beam.
 * mem: { id, side, beyond, x, z } | pr: road.project() result | body: half width of the vehicle
 * outer: the limit without a rail (vegetation wall). Returns { rail, beyond, min, max } (metres of |lateral|).
 */
export function railLimits(mem, world, pr, pos, body, outer, out = {}) {
  const side = Math.sign(pr.lateral) || 1;
  const line = (pr.width ?? 6.2) / 2 + RAIL_OFFSET;
  const rail = railAt(world, pr.id, pr.s, side);
  const moved = mem.x === undefined ? Infinity : Math.hypot(pos.x - mem.x, pos.z - mem.z); // a teleport forgets
  if (!rail || mem.id !== pr.id || mem.side !== side || moved > 2.5) mem.beyond = Math.abs(pr.lateral) > line;
  mem.id = pr.id;
  mem.side = side;
  mem.x = pos.x;
  mem.z = pos.z;
  out.rail = rail;
  out.beyond = rail && mem.beyond;
  out.min = out.beyond ? line + body : 0;
  out.max = !rail ? outer : mem.beyond ? Math.max(outer, line + body + 0.1) : line - body;
  return out;
}

/**
 * Length of this frame's push away from a wall the vehicle is `pen` metres into. Driving into it is stopped
 * dead; a vehicle that straddles the line where a rail starts is eased aside instead of jumping.
 */
export function railPush(pen, into, speed, dt) {
  return Math.min(pen, (Math.max(0, into) + Math.max(2.5, speed * 0.25)) * dt);
}
