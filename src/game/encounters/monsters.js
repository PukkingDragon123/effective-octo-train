// The seven monsters: one shared shape for all of their encounters (docs/MONSTERS.md, data/monsters.js).
//
//   tell (6–12 s, sound first; the first time, Ah Kong's rule on the radio) -> reveal -> pressure that rises
//   while Ton does the wrong thing and drains while he does the right one -> its own exit, or a last chance
//   (a QTE), then the grab. Two warnings always come first, each with time to react after it.
//
// list/<id>.js exports run(E) = runMonster(E, id, (M) => hooks). Hooks (all optional but step):
//   async make()            -> the creature (default: its factory)      tellStep(dt, t)   every frame of the tell
//   tell()                  its sound, before anything can be seen      ready()           may it be seen yet?
//   reveal()                the first sight of it
//   step(dt, t)             every frame after that; sets M.rate (pressure per second, + wrong / − right);
//                           returns 'win' | 'lose' | undefined
//   warn(n)                 its own cue at the first / second warning
//   async lastChance()      -> 'escaped' (over, survived) | 'again' (back to the pressure) | false (caught)
//   async win()             the exit                                    async lose(gentle)  the grab
// M: { c creature, p pressure, first (never met before), gentle, t, cue(...), call(name, ...args), log(...) }
import * as Creatures from '../../creatures/index.js';
import { S, THREE, qte, onBus, onControl, rand } from './helpers.js';
import { g } from '../context.js';
import { engine } from '../../core/Engine.js';
import { bus } from '../../core/Events.js';
import { cameraRig } from '../../core/CameraRig.js';
import { texturesReady, keepPictures } from '../../render/index.js';
import { MONSTERS } from '../data/monsters.js';
import { hasMet, meetMonster, fairGate } from '../systems/Fairness.js';
import { flashObjective } from '../systems/Objectives.js';
import { firstHint } from '../systems/FirstHints.js';
import { grab, scream, eat, release } from './scare.js';

const TELL_MIN = 6, TELL_MAX = 13;
const WARN = [0.38, 0.72];
const REACT = 2.6; // s after a warning before the pressure may go on to the next mark

export const factoryOf = (id) => Creatures['create' + id[0].toUpperCase() + id.slice(1)];
/** Is its model in the build? (MonsterNight never sends one that is not.) */
export const monsterExists = (id) => typeof factoryOf(id) === 'function';

/** Bare stand-in so the rules can be traced before a model exists (sandbox only). */
function stub() {
  const root = new THREE.Object3D();
  root.name = 'monster-stub';
  engine.scene.add(root);
  return { root, stub: true, get headPosition() { return root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.4, 0)); }, dispose() { root.removeFromParent(); } };
}

function kongRadio() {
  if (!g.dialogue || g.dialogue._kongRadio) return;
  g.dialogue._kongRadio = true;
  const c = S.CHARACTERS?.ahKong || {};
  g.dialogue.setSpeaker('kongRadio', { nameTH: c.nameTH || 'อากง', nameEN: c.nameEN || 'Ah Kong', voice: c.voice || { gender: 'm', age: 78 }, object: g.taxi?.anchors?.radioKnob, fx: 'radio' });
}

export async function runMonster(E, id, build) {
  const def = MONSTERS[id];
  const taxi = E.taxi;
  if (!taxi || !def) return;
  const M = {
    id, E, def, taxi, c: null, p: 0, rate: 0, t: 0, phase: 'load', first: !hasMet(id), gentle: false, warned: 0, warnT: -1e9, calls: 0,
    log(...a) {
      const line = [id, M.phase, 't=' + E.elapsed.toFixed(1), 'p=' + M.p.toFixed(2), ...a].join(' ');
      (window.__monsterTrace ||= []).push(line);
      if (g.traceMonsters) console.log('[monster]', line);
    },
    /** Call a method the model may not have yet. */
    call(name, ...a) {
      try {
        return M.c?.[name]?.(...a);
      } catch (e) {
        console.warn(`[monster ${id}] ${name}`, e);
        return undefined;
      }
    },
    head(out = new THREE.Vector3()) {
      const c = M.c;
      const h = c?.headPosition || c?.headPos || c?.humanoid?.headPosition;
      return h ? out.copy(h) : c?.root ? c.root.getWorldPosition(out) : out.copy(S.taxiPos());
    },
    /** Put it at a world position facing along `face` (a direction). */
    place(pos, face) {
      const c = M.c;
      if (!c) return;
      if (c.placeAt) return void c.placeAt(pos, face);
      c.root.position.copy(pos);
      if (face) c.root.rotation.set(0, Math.atan2(-face.x, -face.z), 0);
    },
    opacity: (a) => (M.c?.setOpacity ? M.c.setOpacity(a) : M.c?.humanoid?.setOpacity?.(a)),
    /** The thing grab() / scream() hold: the humanoid under it, or the model itself. */
    get body() {
      return M.c?.humanoid || M.c;
    },
  };
  let handed = false; // the death cinematic took the creature over
  g.monster = id;
  g.calmUntil = Math.max(g.calmUntil || 0, engine.time + 60);
  E.debug = M;
  E.cleanup(() => {
    if (g.monster === id) g.monster = null;
    g.monsterEnd = engine.time;
    g.calmUntil = Math.max(g.calmUntil || 0, engine.time + 45);
    const c = M.c;
    if (!c) return;
    const drop = () => {
      try {
        if (!c._inDeath && !c.disposed) c.dispose?.();
      } catch (e) {
        /* gone already */
      }
    };
    if (handed) setTimeout(drop, 25000);
    else drop();
  });
  const H = build(M);

  // ---- load: out of sight, before the first sound
  try {
    await Creatures.preloadMonsters?.([id]);
    M.c = H.make ? await H.make() : factoryOf(id) ? factoryOf(id)({ world: g.world }) : null;
  } catch (e) {
    console.warn(`[monster ${id}] model`, e);
  }
  if (!E.alive) return;
  if (!M.c?.root) M.c = stub();
  if (!M.c.root.parent) engine.scene.add(M.c.root);
  if (M.c.stub) M.log('no model yet: stand-in');
  // nothing starts before all its pictures are on the GPU (MonsterNight has them ready long before)
  const shown = M.c.root.visible;
  M.c.root.visible = false;
  if (!(await texturesReady({ object: M.c.root, timeout: 12, boost: false }))) console.error(`[monster ${id}] pictures not ready after 12 s`);
  M.c.root.visible = shown;
  if (!E.alive) return;
  E.cleanup(keepPictures(M.c.root)); // all of them at full size until it is over

  // ---- the tell
  M.phase = 'tell';
  M.log(M.first ? 'first meeting' : 'met before');
  await H.tell?.();
  let talked = !M.first;
  if (M.first) {
    kongRadio();
    (async () => {
      await E.wait(H.kongDelay ?? 1.6);
      if (!E.alive) return;
      S.sfx('radio_static', { object: taxi.anchors?.radioKnob || taxi.root, volume: 0.3 });
      await Promise.race([E.say([def.kong[0]]), E.wait(8)]);
      for (const h of def.hint) firstHint(h);
      flashObjective(def.goal, 14);
      M.log('rule given');
      if (E.alive) await Promise.race([E.say([def.kong[1]]), E.wait(9)]);
      talked = true;
    })();
  }
  await E.until((dt, t) => {
    H.tellStep?.(dt, t);
    if (t < TELL_MIN) return false;
    return (talked || t > (H.tellMax ?? TELL_MAX)) && (!H.ready || H.ready() || t > TELL_MAX + 12);
  }, 40);
  if (!E.alive) return;

  // ---- there it is
  M.phase = 'reveal';
  meetMonster(id); // (Ah Kong writes the rule down when Ton is back at the garage)
  if (!def.hint.length || !M.first) flashObjective(def.goal, 8);
  E.event('encounter:' + id);
  M.log('seen');
  H.reveal?.();
  S.sfx('sting_low', { volume: 0.5 });

  // ---- pressure
  M.phase = 'pressure';
  const t0 = E.elapsed;
  let result = null;
  const maxTime = H.maxTime ?? 75;
  while (E.alive && !result) {
    let r = null;
    await E.until((dt) => {
      M.t = E.elapsed - t0;
      M.rate = 0;
      r = H.step(dt, M.t) || null;
      const cap = M.warned < 1 ? WARN[0] : M.warned < 2 ? WARN[1] : 1;
      const hold = E.elapsed - M.warnT < REACT ? (M.warned < 2 ? WARN[M.warned - 1] ?? 0 : WARN[1]) : cap;
      if (M.rate > 0) M.p = Math.max(M.p, Math.min(M.p + M.rate * dt, Math.min(hold, cap)));
      else M.p = Math.max(0, M.p + M.rate * dt);
      if (M.rate > 0 && M.warned < 2 && M.p >= WARN[M.warned] - 1e-4) {
        M.warned++;
        M.warnT = E.elapsed;
        warn(M.warned);
      }
      if (!r && M.p >= 1) r = 'lose';
      if (r === 'lose' && M.warned < 2 && !H.sudden) r = null; // never without both warnings
      return !!r || M.t > maxTime;
    });
    if (!E.alive) return;
    if (r === 'lose') {
      M.phase = 'last';
      M.log('last chance');
      const k = H.lastChance ? await H.lastChance() : false;
      if (!E.alive) return;
      M.log('last chance ->', k);
      if (k === 'again') {
        M.p = 0.3;
        M.warned = 1;
        M.warnT = E.elapsed;
        M.phase = 'pressure';
        continue;
      }
      result = k === 'escaped' ? 'escaped' : 'caught';
    } else result = r || 'win';
  }
  if (!E.alive) return;

  // ---- the exit
  M.phase = result;
  if (result !== 'caught') {
    M.log(result === 'win' ? 'right answer' : 'got away');
    E.outcome(result === 'win' ? 'survived' : 'escaped');
    if (result === 'win') {
      try {
        g.camfx?.relief?.();
        g.knowledge?.addNote?.(id, def.pencil);
      } catch (e) {
        /* cosmetic */
      }
    }
    bus.emit('monster:over', { id, result });
    g.monster = null; // the danger is past: people may talk again
    g.monsterEnd = engine.time;
    if (result === 'win') await H.win?.();
    M.log('gone');
    return;
  }
  // caught: a scare on the first meeting and the first two nights, a death after that
  M.gentle = M.first || (g.save?.loops || 0) < 2 || fairGate(id, { cause: 'jumpscare' }) === 'avert';
  M.log(M.gentle ? 'caught: a scare' : 'caught: death');
  bus.emit('monster:over', { id, result });
  E.outcome('caught');
  handed = !M.gentle;
  if (H.lose) await H.lose(M.gentle);
  else await caught(M, M.gentle);
  if (!E.alive) return;
  if (!M.gentle) {
    M.c._inDeath = true;
    E.deathCtx = { monster: M.c, monsterId: id, fair: true, fromQte: true, eaten: !!M.eaten, yai: M.c, pret: M.c };
    E.violate(id, 'caught');
    await E.wait(12); // it stays through the death
  }
  M.log('gone');

  function warn(n) {
    M.log('warning', n);
    S.sfx('heartbeat', { volume: 0.4 + 0.25 * n });
    if (n === 2) cameraRig.shake(0.18);
    H.warn?.(n);
    if (n === 1 && M.first) {
      kongRadio();
      E.say([def.nudge]);
      flashObjective(def.goal, 9);
    }
  }
}

/** The grab every one of them can do: it lunges into the face and screams; early on, it lets go. */
export async function caught(M, gentle, o = {}) {
  const h = M.body;
  M.call('grabPose', 1);
  const ctl = grab(h, { dist: 0.36, from: 1.4, lunge: 0.14, hands: o.hands ?? !!M.c?.humanoid, ...o });
  if (o.sound) S.sfx(o.sound, { volume: 1 });
  await scream(h, o.seconds ?? 1.2);
  if (gentle) {
    await release(h, ctl);
    M.call('grabPose', 0);
    try {
      M.taxi.physicsSim.v *= 0.55; // his foot came off the pedal
    } catch (e) {
      /* cosmetic */
    }
    return;
  }
  await eat(h, ctl); // ends on black: the death card takes it from there
  M.eaten = true;
}

export { S, THREE, qte, onBus, onControl, rand, g, engine, bus, cameraRig, grab, scream, release };
