// Questioning the passenger while they ride: the core loop for telling a ghost from the living.
// Interact while looking at them (front seat) or at their face in the rear-view mirror (back seats:
// turning round is rule 3). Ton picks one of up to three questions from a pool (data/interrogate.js:
// where from, the date, family, their day, why so late, the village, this road; plus name, where to,
// eaten from data/talk.js), "ask again" on a suspicious answer, or says nothing (ends it).
// Answers carry tells (s: + ghost, − living) and effects while they speak (no reflection, a cold
// breath, a second voice, the same line again). Ton mutters what he makes of it: no meter on screen.
// Pushing too hard: the living get short with him (trust −1); the dead warn, then lash out (a scare;
// a QTE only from the fourth night on, and never in the protected start).
// Answers go through the ride's own dialogue queue, so they never talk over a scripted beat. Some
// passengers question Ton first, once, ~20 s in (data/talk.js "asks").
//
//   installTalk(ride) -> { dispose(), converse(), score() }
import * as THREE from 'three';
import { g } from '../context.js';
import { interact } from '../../core/Interact.js';
import { LAYERS } from '../../core/layers.js';
import { C, O, SIL, T as TH } from '../data/lines.js';
import { TALK } from '../data/talk.js';
import { INTERRO, INTERRO_QUESTIONS, INTERRO_LABELS, INTERRO_ORDER, FOLLOW_LABEL, FOLLOW_Q, TALK_TELLS, PUSH_LINES, SUMUP, PROMPT_LINES } from '../data/interrogate.js';
import { resolveLines } from '../data/logic.js';
import { jumpscare } from '../systems/Jumpscare.js';

const _v = new THREE.Vector3();

export function installTalk(ride) {
  const pid = ride.data?.id;
  const T = TALK[pid] || {};
  const I = INTERRO[pid] || {};
  const ghost = ride.data?.identity === 'ghost';
  const has = (k) => !!(I[k] || T[k]);
  if (!INTERRO_ORDER.some(has) && !T.asks) return { dispose() {}, converse() {}, score: () => 0 };
  const asked = new Set();
  let busy = false;
  let round = 0;
  let alive = true;
  let score = 0;
  let pushes = 0;
  let nQ = 0;
  let anger = 0;
  let pending = null; // the follow-up open on the last answer
  let warnedHuman = false;
  let muttered = 0;
  const items = [];
  const flags = () => (g.save ? (g.save.flags ||= {}) : {});
  const ctx = () => ({ save: g.save, taxi: g.taxi?.state, hour: g.clock?.hour, passengerId: pid });
  const quiet = () => !ride.playing && !(ride.queue?.length) && g.dialogue?.idle !== false && !g.qte?.active;
  const can = () => alive && ride.alive && ride.phase === 'riding' && ride.passenger?.aboard !== false && !busy && quiet() && anger < 2;
  const left = () => INTERRO_ORDER.filter((k) => has(k) && !asked.has(k));

  const reg = (object, pos, size, reach) => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshBasicMaterial());
    box.layers.set(LAYERS.INTERACT);
    box.position.set(pos[0], pos[1], pos[2]);
    object.add(box);
    const it = interact.register({ id: `talk.${pid}.${items.length}`, object: box, labelTH: 'ถาม', labelEN: 'Question', icon: 'talk', reach, enabled: () => can() && (left().length > 0 || !!pending), onUse: () => converse() });
    items.push(() => {
      interact.unregister(it);
      box.removeFromParent();
      box.geometry.dispose();
    });
  };
  const seat = ride.data?.seat || 'rearLeft';
  if (seat === 'frontPassenger' && ride.passenger?.humanoid?.root) reg(ride.passenger.humanoid.root, [0, 0.62, 0], [0.45, 0.55, 0.4], 1.8);
  const mir = g.taxi?.anchors?.rearviewMirror;
  if (mir) reg(mir, [0, 0.01, 0], [0.22, 0.08, 0.07], 1.4); // their face in the mirror

  const play = (lines, opts) => ride.playLines(resolveLines(lines, ctx()), opts);

  /** An answer: its effect starts with the words and ends with them. */
  async function answer(entry) {
    const p = ride.passenger;
    const h = p?.humanoid;
    const undo = [];
    try {
      if (entry.fx === 'mirror' && h) {
        const mirrors = g.taxi?.mirrors;
        if (mirrors) {
          const was = mirrors.rearPriority;
          mirrors.rearPriority = true;
          undo.push(() => (mirrors.rearPriority = was));
        }
        if (p.reflection === 'normal') {
          h.setLayer(LAYERS.MAIN_ONLY);
          undo.push(() => !h.disposed && h.setLayer(LAYERS.DEFAULT));
        } else if (p.double?.root) {
          p.double.root.visible = false;
          undo.push(() => p.double?.root && (p.double.root.visible = !!p.aboard));
        } else if (p.reflection === 'only') {
          // for a heartbeat, they are in the seat as well as in the glass
          setTimeout(() => !h.disposed && h.setLayer(LAYERS.DEFAULT), 900);
          setTimeout(() => !h.disposed && h.setLayer(LAYERS.REFLECTION_ONLY), 1250);
        }
      } else if (entry.fx === 'breath') {
        g.audio?.play?.('breath_neck', { volume: 0.55 });
        try {
          if (p?.pane) g.taxi?.setFog?.(p.pane, 0.62);
          g.taxi?.setFog?.('windshield', 0.22);
          setTimeout(() => {
            if (!ride.alive) return;
            if (p?.pane) g.taxi?.setFog?.(p.pane, ghost ? 0.42 : 0);
            g.taxi?.setFog?.('windshield', ghost ? 0.12 : 0);
          }, 7000);
        } catch (e) {
          /* optional */
        }
      } else if (entry.fx === 'whisper') {
        const at = h?.headPosition ? _v.copy(h.headPosition) : null;
        setTimeout(() => g.audio?.play?.('whisper', { volume: 0.45, ...(at ? { position: at.clone() } : {}) }), 400);
      }
      const lines = entry.a.slice();
      if (entry.fx === 'repeat') lines.push({ ...entry.a[0], pause: 0.9, tone: entry.a[0].tone || 'flat' });
      await play(lines, { front: true });
    } finally {
      for (const f of undo) f();
    }
  }

  function addScore(n) {
    if (!n) return;
    score += n;
    flags()[`interro.${pid}`] = score;
  }

  /** Ton's own read of it: the answer's thought, or a mutter when the total tips one way. */
  async function mutter(entry) {
    if (entry.think) return play([entry.think]);
    if (muttered < 1 && score >= 3) {
      muttered = 1;
      return play([TH('…ยิ่งฟังยิ่งไม่ใช่', '…The more I hear, the less right it is.', { tone: 'thought' })]);
    }
    if (muttered > -1 && score <= -3) {
      muttered = -1;
      return play([TH('ฟังดูเป็นคนธรรมดา… มั้ง', 'Sounds like an ordinary person… I think.', { tone: 'thought' })]);
    }
  }

  /** Too many questions, too much digging. */
  async function pushed() {
    if (ghost) {
      if (anger < 1 && pushes >= 2) {
        anger = 1;
        flags()[`trust.${pid}.pushed`] = -1;
        g.audio?.play?.('whisper', { volume: 0.5 });
        await play(PUSH_LINES.ghostWarn, { front: true });
        await play([TH('…เสียงเขาเย็นลง', '…Their voice went cold.', { tone: 'thought' })]);
      } else if (anger < 2 && pushes >= 3.5) {
        anger = 2;
        flags()[`trust.${pid}.pushed`] = -2;
        await play(PUSH_LINES.ghostAngry, { front: true });
        try {
          await jumpscare({ qte: (g.save?.loops || 0) >= 3, lull: 0.6, maxWait: 2500 });
        } catch (e) {
          console.warn('[talk] scare', e);
        }
      }
    } else if (!warnedHuman && pushes >= 2.5) {
      warnedHuman = true;
      flags()[`trust.${pid}.pushed`] = -1;
      await play([PUSH_LINES.human[(ride.index || 0) % PUSH_LINES.human.length]], { front: true });
    }
  }

  async function converse() {
    if (!can()) return;
    busy = true;
    try {
      for (let n = 0; n < 4 && alive && ride.alive && anger < 2; n++) {
        const qs = left().slice(0, pending ? 2 : 3);
        if (!qs.length && !pending) break;
        const id = `talk.${pid}.${round++}`;
        const branches = {};
        for (const k of qs) branches[k] = [INTERRO_QUESTIONS[k]];
        const opts = qs.map((k) => O(k, INTERRO_LABELS[k].th, INTERRO_LABELS[k].en));
        if (pending) {
          branches.follow = [pending.q || FOLLOW_Q[round % FOLLOW_Q.length]];
          opts.unshift(O('follow', FOLLOW_LABEL.th, FOLLOW_LABEL.en));
        }
        const line = C([...opts, SIL('(nothing)')], { id, timeout: 9, branches });
        const r = await play([line], { front: true });
        const key = r?.choices?.[id];
        if (!key || key === 'silent' || !alive || !ride.alive) break;
        let entry;
        if (key === 'follow') {
          entry = pending;
          pending = null;
          pushes += 1;
        } else {
          asked.add(key);
          bumpKnowledge(key);
          nQ++;
          if (nQ > 5) pushes += 0.5;
          entry = I[key] || { a: T[key] || [], s: TALK_TELLS[pid]?.[key] || 0 };
          pending = entry.follow || null;
        }
        if (!entry?.a?.length) continue;
        await answer(entry);
        addScore(entry.s);
        await mutter(entry);
        await pushed();
      }
    } catch (e) {
      console.warn('[talk]', e);
    } finally {
      busy = false;
    }
  }

  // what Ton learnt goes on the paper as a pencil note when the knowledge system takes notes
  function bumpKnowledge(key) {
    try {
      g.knowledge?.noteTalk?.(pid, key);
      flags()[`talked.${pid}.${key}`] = true;
    } catch (e) {
      /* optional */
    }
  }

  // timed moments: their question for Ton, the nudge to start asking, the sum-up before the fork
  let t = 0;
  let prompted = false;
  let summed = false;
  const off = g.engine.onUpdate((dt) => {
    if (!alive || !ride.alive || ride.phase !== 'riding') return;
    t += dt;
    if (busy || !quiet()) return;
    const f = flags();
    if (T.asks && t >= 20 && !f[`talkAsked.${pid}`]) {
      f[`talkAsked.${pid}`] = true;
      busy = true;
      play(T.asks).finally(() => (busy = false));
      return;
    }
    if (!prompted && t >= 40 && asked.size === 0 && (f['interro.prompts'] || 0) < 4) {
      prompted = true;
      f['interro.prompts'] = (f['interro.prompts'] || 0) + 1;
      busy = true;
      play(PROMPT_LINES).finally(() => (busy = false));
      if (!f['hint.interro']) {
        f['hint.interro'] = 1;
        g.ui?.hint?.({ th: 'มองผู้โดยสารหรือกระจกมองหลัง แล้วกดโต้ตอบเพื่อถามคำถาม', en: 'Look at the passenger (or the rear-view mirror) and interact to question them', duration: 6 });
      }
      return;
    }
    if (!summed && (ride.progress || 0) >= 0.8) {
      summed = true;
      const set = asked.size === 0 ? SUMUP.none : score >= 3 ? SUMUP.ghost : score <= -2 ? SUMUP.human : SUMUP.lean;
      busy = true;
      play([set[(ride.index || 0) % set.length]]).finally(() => (busy = false));
    }
  }, 31);

  return {
    converse,
    score: () => score,
    dispose() {
      alive = false;
      off?.();
      for (const f of items.splice(0)) f();
    },
  };
}
