// A passenger between the scripted beats (lines: data/paxTalk.js): they feel how he drives, look out of the window,
// come back to what he told them, notice that he is falling asleep and say at the end how the ride was. One remark at a
// time, never over a beat, with silence before it; the same line never comes twice.
//   installLife(ride) -> { react(ev, front?), dispose() }      ev: brake crash fast honk
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { PAX } from '../data/paxTalk.js';

const GAP = { react: 38, say: 26 }; // s of peace after a reaction / before a remark of their own
const REACTS = 5; // a ride

export function installLife(ride) {
  const D = PAX[ride.data?.id];
  if (!D) return { react: () => false, dispose() {} };
  const pid = ride.data.id, next = { brake: 0, crash: 0, fast: 0, honk: 0 };
  let reactAt = 0, reacts = 0, jolts = 0, T = 0, seated = 0, answer = null, answeredAt = 0;
  const done = new Set();
  const now = () => g.engine.time;
  const open = () => ride.alive && ride.passenger?.aboard && ride.phase === 'riding' && !ride.playing && !ride.queue.length && g.dialogue.idle && !g.monster && !g.qte?.active && !g.stamina?.out;
  const say = (lines, front) => { ride.playLines(lines, front ? { front: true } : {}); return true; };

  function react(ev, front = true) {
    if (ev === 'brake') jolts++;
    if (ev === 'crash') jolts += 2;
    const pool = D[ev];
    if (!pool || now() < reactAt || reacts >= REACTS || next[ev] >= pool.length || !open()) return false;
    reactAt = now() + GAP.react;
    reacts++;
    return say([pool[next[ev]++]], front);
  }
  const once = (key, lines) => {
    if (!lines || done.has(key)) return false;
    done.add(key);
    return say(lines);
  };

  const offs = [
    bus.on('dialogue:choice', (e) => {
      if (e?.id === `talkAsk.${pid}`) { answer = e.key; answeredAt = now(); }
    }),
    bus.on('stamina:stage', (e) => { if (e?.stage >= 2) done.add('sleepy'); }),
    bus.on('taxi:control', (e) => { if (e?.control === 'horn' && e.value) setTimeout(() => react('honk', false), 900); }),
    bus.on('ride:eventFired', (e) => {
      if (e?.event === 'speeding' && !ride.beats.some((b) => b.def.trigger?.event === 'speeding')) react('fast');
    }),
    g.engine.onUpdate((dt) => {
      if (!(dt > 0) || !ride.alive || !ride.passenger?.aboard) return;
      seated += dt;
      if ((T += dt) < 0.5) return;
      T = 0;
      if (!open()) return;
      const quiet = g.dialogue.quietFor;
      if (done.has('sleepy') && quiet > 3 && once('tired', D.tired)) return;
      if (D.at && quiet > 5 && Math.abs(g.taxi.speedKmh) > 8) {
        const L = g.world.landmarks, p = g.taxi.root.position;
        for (const k in D.at) if (!done.has(k) && L[k]?.pos && L[k].pos.distanceTo(p) < 60 && once(k, D.at[k])) return;
      }
      if (quiet < GAP.say) return;
      if (answer && now() - answeredAt > 80 && once('back', D.back?.[answer])) return;
      if (ride.progress > 0.86 && seated > 60 && !done.has('verdict')) {
        const v = jolts === 0 ? D.smooth : jolts >= 3 ? D.rough : null;
        if (v) once('verdict', v);
        else done.add('verdict');
      }
    }, 32),
  ];
  return { react, dispose() { for (const off of offs.splice(0)) off?.(); } };
}

/** What they do with themselves while they wait at the roadside. */
export function waitingAct(pid) {
  return PAX[pid]?.wait || null;
}
