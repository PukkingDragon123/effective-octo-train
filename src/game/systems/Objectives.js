// Objective line (ui/Objective.js) by key (data/kongTalk.js OBJECTIVES), e.g. setObjective('shrine'),
// setObjective('deliver', { dest: 'บ้านห้วยทราย' }). Cleared in the menu, on death and in endings.
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { objective } from '../../ui/Objective.js';
import { OBJECTIVES } from '../data/kongTalk.js';

const fill = (s, vars) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? '');

let last = null; // what the line says now (so a flash can put it back)
let flashT = 0;
/** A line shown for a few seconds in place of the current objective, which then comes back. */
export function flashObjective(text, seconds = 11) {
  install();
  clearTimeout(flashT);
  const back = last;
  objective.setBoth((g.settings?.get?.('language') ?? 'th') === 'both');
  objective.set({ th: text.th, en: text.en });
  flashT = setTimeout(() => (last === back ? (back ? setObjective(back.key, back.vars) : objective.clear()) : null), seconds * 1000);
}

export function setObjective(key, vars = {}) {
  install();
  last = OBJECTIVES[key] ? { key, vars } : null;
  const o = OBJECTIVES[key];
  if (!o) return objective.clear();
  objective.setBoth((g.settings?.get?.('language') ?? 'th') === 'both');
  objective.set({ th: fill(o.th, vars.th ? { dest: vars.th } : vars), en: fill(o.en, vars.en ? { dest: vars.en } : vars) });
}
export const objectiveDone = () => {
  last = null;
  target = null;
  objective.done();
};
export const clearObjective = () => {
  last = null;
  target = null;
  objective.clear();
};

/** A checklist: title + steps [{ id, th, en?, done? }] (ticked in any order with tickObjective). */
export function setChecklist(title, steps) {
  objective.setBoth((g.settings?.get?.('language') ?? 'th') === 'both');
  objective.set({ th: title.th || title, en: title.en || '', steps });
}
export const tickObjective = (id) => objective.tick(id);

// ---- the marker toward the current target (Object3D | Vector3 | () => Vector3 | null)
let target = null;
let minDist = 2.5;
export function setObjectiveTarget(t, opts = {}) {
  target = t || null;
  minDist = opts.minDist ?? 2.5;
}
/** A lesson borrows the marker for the thing it is about (Lessons.js); null gives it back. */
let lesson = null;
export function setLessonTarget(t) {
  lesson = t || null;
  // (the marker is hidden while there is no objective: a lesson can come between two of them)
  if (lesson) objective.cur ||= '·';
  else if (objective.cur === '·') objective.cur = null;
}
const _p = new THREE.Vector3(), _c = new THREE.Vector3();
let installed = false;
// the marker is only told when something about it changed (no DOM work on a still picture)
const M = { x: 0, y: 0, dist: 0, off: false, angle: 0 };
let shown = false;
function hide() {
  if (!shown) return;
  shown = false;
  objective.marker(null);
}
function place(x, y, dist, off, angle) {
  x = Math.round(x);
  y = Math.round(y);
  dist = Math.round(dist * (dist < 1 ? 0 : 1));
  if (shown && x === M.x && y === M.y && dist === M.dist && off === M.off && Math.abs(angle - M.angle) < 0.02 && ++still < 30) return;
  still = 0;
  M.x = x;
  M.y = y;
  M.dist = dist;
  M.off = off;
  M.angle = angle;
  shown = true;
  objective.marker(M);
}
let still = 0;
function update() {
  const tgt = lesson || target;
  if (!tgt || !g.engine?.camera) return hide();
  try {
    const cam = g.engine.camera;
    if (typeof tgt === 'function') {
      const v = tgt();
      if (!v) return hide();
      if (v.isObject3D) v.getWorldPosition(_p);
      else _p.copy(v);
    } else if (tgt.isVector3) _p.copy(tgt);
    else tgt.getWorldPosition(_p);
    const dist = cam.position.distanceTo(_p);
    if ((!lesson && dist < minDist) || (g.cameraRig?.cineBlend ?? 0) > 0.5) return hide();
    _c.copy(_p).project(cam);
    const W = window.innerWidth, H = window.innerHeight;
    const behind = _c.z > 1;
    let x = _c.x, y = _c.y;
    if (behind) {
      x = -x;
      y = -y;
    }
    if (!behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.86) return place((x * 0.5 + 0.5) * W, (-y * 0.5 + 0.5) * H - 18, dist, false, 0);
    // off screen: an arrow on the edge, pointing at it
    const ang = Math.atan2(-y, x);
    const k = 1 / Math.max(Math.abs(Math.cos(ang)) / 0.88, Math.abs(Math.sin(ang)) / 0.8);
    place((Math.cos(ang) * k * 0.5 + 0.5) * W, (Math.sin(ang) * k * 0.5 + 0.5) * H, dist, true, ang + Math.PI / 2);
  } catch (e) {
    hide();
  }
}
function install() {
  if (installed || !g.engine) return;
  installed = true;
  g.engine.onUpdate(update, 95, { always: true });
}

bus.on('game:state', ({ state } = {}) => {
  install();
  if (['menu', 'death', 'ending'].includes(state)) clearObjective();
});
