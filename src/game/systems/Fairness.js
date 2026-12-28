// A fair start, then a ramp.
//   * No deaths in the intro, the garage, the tutorial, ride 1 or between rides: scares there are atmosphere only
//     (an off-road fall there just puts Ton back at the checkpoint, quietly).
//   * From ride 2: QTE windows generous early, tight late (difficulty()); a rule death always gets a
//     clear warning and a few seconds' grace first; a failed jumpscare QTE on the first two nights
//     costs a scare, not a death.
//   * Rules are given progressively: the paper starts with r3 (don't look back) and r2 (left for the
//     dead, right for the living); Ah Kong's hand adds more as the night goes on and across loops
//     (new lines marked "ใหม่"). Only rules Ton has been given are enforced.
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { clamp } from '../../core/math.js';
import { MONSTER_RULES } from '../data/monsters.js';

export const RULE_ORDER = ['r3', 'r2', 'r1', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15', 'r16'];
const START = 3; // r3 don't look back · r2 left for the dead, right for the living · r1 pick up whoever waves
const flags = () => (g.save ? (g.save.flags ||= {}) : {});

export function rulesGiven() {
  const f = flags();
  if (!Array.isArray(f['k.rulesGiven'])) f['k.rulesGiven'] = RULE_ORDER.slice(0, START);
  return f['k.rulesGiven'];
}
// ---- the seven monsters (data/monsters.js): their rules reach the paper only after Ton has met them -----
const met = () => (Array.isArray(flags()['k.monstersMet']) ? flags()['k.monstersMet'] : (flags()['k.monstersMet'] = []));
export const hasMet = (id) => met().includes(id);
/** Remember a meeting. Returns true the first time. */
export function meetMonster(id) {
  if (hasMet(id)) return false;
  met().push(id);
  g.persist?.();
  return true;
}
/** At the garage: Ah Kong writes the rules of the monsters met since the last visit. -> ids written */
export function writeMonsterRules() {
  const have = rulesGiven();
  const add = met().filter((id) => !have.includes(id) && MONSTER_RULES.some((r) => r.id === id));
  if (!add.length) return [];
  have.push(...add);
  g.persist?.();
  g.actions?.refreshPaper?.();
  bus.emit('rules:given', { ids: add });
  try {
    g.audio?.play?.('paper_rustle', { volume: 0.5, rate: 0.9 });
    g.ui?.hint?.({ th: add.length > 1 ? 'กฎข้อใหม่ ๆ' : 'กฎข้อใหม่', en: add.length > 1 ? 'New rules' : 'New rule', keys: ['paper'], duration: 5, tutorial: true, force: true });
  } catch (e) {
    /* cosmetic */
  }
  return add;
}
export const isRuleGiven = (id) => !/^r\d+$/.test(id || '') || rulesGiven().includes(id);
/** Rules given but not yet seen on the paper (drawn with a "new" mark). */
export function rulesNew() {
  const seen = flags()['k.rulesSeen'] || [];
  return rulesGiven().filter((id) => !seen.includes(id));
}
export function markRulesSeen() {
  const f = flags();
  f['k.rulesSeen'] = rulesGiven().slice();
  g.persist?.();
}
/** Give the first n rules (in order); announces the new ones. */
export function giveRulesUpTo(n) {
  const have = rulesGiven();
  const add = RULE_ORDER.slice(0, clamp(n, START, RULE_ORDER.length)).filter((id) => !have.includes(id));
  if (!add.length) return [];
  have.push(...add);
  g.persist?.();
  g.actions?.refreshPaper?.();
  bus.emit('rules:given', { ids: add });
  try {
    g.audio?.play?.('paper_rustle', { volume: 0.5, rate: 0.9 });
    g.ui?.subtitle?.({ speakerTH: 'ต้น', speakerEN: 'Ton', th: 'กระดาษกฎ… มีลายมืออากงเขียนเพิ่มมาอีกข้อ', en: 'The rules paper… Ah Kong’s hand has added another line.', tone: 'thought', duration: 4.5 });
    g.ui?.hint?.({ th: 'กฎข้อใหม่', en: 'New rule', keys: ['paper'], duration: 4, tutorial: true, force: true });
  } catch (e) {
    /* cosmetic */
  }
  return add;
}

/** 0 (ride 2, first night) .. 1 (late night, many loops). */
export function difficulty() {
  const ride = g.ride?.index ?? g.save?.rideIndex ?? 0;
  const loops = g.save?.loops || 0;
  return clamp((ride - 1) / 7 + loops * 0.08, 0, 1);
}
/** Deaths are off: intro, garage, tutorial, ride 1. (Between two rides too, see fairGate.) */
export function protectedPhase() {
  const st = g.fsm?.currentName;
  if (['intro', 'garage', 'tutorial', 'menu'].includes(st)) return true;
  if (st === 'shift') return (g.ride?.index ?? g.save?.rideIndex ?? 0) === 0;
  return false;
}
/** Scale a QTE spec: generous windows early, tight late. */
export function scaleQTE(spec) {
  const d = difficulty();
  const calm = (g.prayCalm || 0) > (g.engine?.time || 0) ? 1.35 : 1; // a prayer just said loosens it
  const k = (2.2 - 1.0 * d) * calm; // generous: 2.2x the time early, 1.2x late
  const s = { ...spec };
  if (s.time) s.time *= k;
  if (s.count) s.count = Math.max(3, Math.round(s.count * (0.45 + 0.4 * d)));
  if (s.decay) s.decay *= 0.5 + 0.5 * d;
  if (s.open) s.open *= 0.6 + 0.4 * d;
  return s;
}

// ---- the gate in front of every death (death/index.js kill) -------------------------------------
const RULE_DEATH = new Set(['lookBack', 'roadFold', 'dragBack', 'trueForm', 'home', 'windowAttack', 'giantHand', 'ceilingCrawl', 'trunk', 'nameCall', 'radio', 'breath', 'roadFigure', 'roofHanger', 'count444', 'windowArm', 'extraPassenger']);
let softBusy = false;
/**
 * -> 'avert' (no death: a scare instead), 'grace' (warn, wait, maybe kill), or 'kill'.
 * opts.cause may name the rule ('r3').
 */
export function fairGate(type, opts = {}) {
  if (opts.debug || opts.fair) return 'kill';
  const rule = /^r\d+$/.test(opts.cause || '') ? opts.cause : null;
  // no ride: after a drop-off, at the congee shop, on the way to the next one. Time to breathe
  if (protectedPhase() || (opts.encounterId && !g.ride && g.fsm?.is('shift'))) return 'avert';
  if (rule && !isRuleGiven(rule)) return 'avert';
  const early = (g.save?.loops || 0) < 2; // nights 1 and 2
  // a failed QTE / a jumpscare costs a scare through night 2
  if (early && (opts.cause === 'jumpscare' || opts.fromQte)) return 'avert';
  if (rule || opts.encounterId || RULE_DEATH.has(type)) {
    // deaths only for clear, repeated breaks: 3 of the same through night 2, 2 later
    const f = flags();
    const key = 'night.breaks.' + (rule || type);
    f[key] = (f[key] || 0) + 1;
    if (f[key] < (early ? 3 : 2)) return 'avert';
    return 'grace';
  }
  return 'kill';
}
/** The near miss instead of a death: a jolt, a sting, nothing more (off-road: back to the checkpoint). */
export function avertDeath(type) {
  g.cameraRig?.shake?.(0.6);
  g.camfx?.flinch?.(0.8);
  g.audio?.play?.('sting_low', { volume: 0.7 });
  bus.emit('death:averted', { type, fair: true });
  if (type === 'offRoad' && !softBusy) {
    softBusy = true;
    import('./Checkpoint.js').then(async ({ restoreCheckpoint }) => {
      try {
        await g.cine.fade(1, 0.5);
        restoreCheckpoint();
      } finally {
        setTimeout(() => (softBusy = false), 3000);
      }
    });
  }
}
/** The warning and the grace before a rule death: true = still deadly afterwards. */
export async function graceWarn(type) {
  const p = g.postfx?.params;
  g.audio?.play?.('whisper', { volume: 0.9 });
  g.audio?.play?.('heartbeat', { volume: 0.7 });
  g.camfx?.flinch?.(0.5);
  try {
    g.ui?.hint?.({ th: type === 'lookBack' ? 'อย่าหันไป!' : 'ระวัง!', en: type === 'lookBack' ? 'Don’t look!' : 'Careful!', keys: [], duration: 2.6, tutorial: true, force: true });
  } catch (e) {
    /* cosmetic */
  }
  const h0 = p?.horror ?? 0;
  if (p) p.horror = Math.max(h0, 0.6);
  const grace = 3.2 - difficulty() * 1.2;
  await new Promise((r) => setTimeout(r, grace * 1000));
  if (p) p.horror = h0;
  // looking back: turning to the road again in time saves him
  if (type === 'lookBack') return Math.abs(g.cameraRig?.yaw || 0) > (115 * Math.PI) / 180;
  return true;
}
void THREE;

const T = (th, en) => [{ who: 'player', th, en, tone: 'thought' }];
const SELF_WRITTEN = [
  T('กระดาษกฎในกระเป๋า… มันขยับเอง', 'The paper in my pocket... it moved.'),
  T('มีกฎเพิ่มมาอีกข้อ… หมึกยังไม่แห้งเลย', 'There is one more rule... the ink is still wet.'),
  T('อากงไม่ได้อยู่ตรงนี้ แล้วใครเขียน', 'Ah Kong is not here. So who wrote this?'),
  T('ลายมือเริ่มไม่เหมือนอากงแล้ว…', 'It no longer looks like Ah Kong’s hand...'),
  T('อีกข้อแล้ว… มันรู้ว่าเราจะเจออะไรต่อ', 'Another one... it knows what comes next.'),
  T('นี่มัน… ลายมือเราเองนี่', 'This is... my own handwriting.'),
  T('ยิ่งดึก กฎก็ยิ่งเยอะ', 'The later it gets, the more rules there are.'),
  T('ได้ยินเสียงปากกาขีดกระดาษ… อยู่ในอกเสื้อเรา', 'I can hear a pen scratching... inside my shirt.'),
];
// ---- rules taught one by one ----------------------------------------------------------------------
// Ah Kong says each new rule aloud with a short reason (data/ruleLessons.js); the line appears on the
// paper; the objective reads "จำกฎข้อใหม่" until the paper is opened; then a calm stretch (no scares)
// to practise it. r3 in the garage, the next one at each ride's start, and so on (loops keep them).
let lessonBusy = false;
export async function teachRule(id, opts = {}) {
  if (!id || isRuleGiven(id) || lessonBusy) return false;
  lessonBusy = true;
  try {
    const { RULE_LESSONS } = await import('../data/ruleLessons.js');
    const { setObjective, objectiveDone } = await import('./Objectives.js');
    // in the cab he speaks through the old taxi CB; at the garage, in person
    // out on the road nobody says it: the paper writes it by itself (opts.self)
    const lines = opts.self ? SELF_WRITTEN[(rulesGiven().length - START) % SELF_WRITTEN.length] : (RULE_LESSONS[id] || []).map((l) => (opts.radio ? { ...l, who: 'kongRadio' } : l));
    if (opts.radio && g.dialogue && !g.dialogue._kongRadio) {
      g.dialogue._kongRadio = true;
      const c = g.data?.characters?.CHARACTERS?.ahKong || {};
      g.dialogue.setSpeaker('kongRadio', { nameTH: c.nameTH || 'อากง', nameEN: c.nameEN || 'Ah Kong', voice: c.voice || { gender: 'm', age: 78 }, object: g.taxi?.anchors?.radioKnob, fx: 'radio' });
    }
    if (opts.radio) g.audio?.play?.('radio_static', { volume: 0.25 });
    if (lines.length) await Promise.race([g.dialogue.play(lines), new Promise((r) => setTimeout(r, 14000))]);
    rulesGiven().push(id);
    g.persist?.();
    g.actions?.refreshPaper?.();
    bus.emit('rules:given', { ids: [id] });
    g.audio?.play?.('paper_rustle', { volume: 0.5, rate: 0.9 });
    if (opts.noWait) return true; // (the tutorial's first step is reading the paper anyway)
    setObjective('newRule');
    try {
      const n = rulesGiven().length;
      g.ui?.hint?.({ th: `เปิดกระดาษ อ่านกฎข้อที่ ${n}`, en: `Read rule ${n} on the paper`, keys: ['paper'], duration: 5, tutorial: true, force: true });
    } catch (e) {
      /* cosmetic */
    }
    // until he has read it; then a calm stretch to practise
    await new Promise((res) => {
      const t0 = performance.now();
      const off = g.engine.onUpdate(() => {
        if (g.actions?.paper?.up || performance.now() - t0 > (opts.self ? 30000 : 90000)) {
          off();
          res();
        }
      }, 40, { always: true });
    });
    objectiveDone();
    g.calmUntil = (g.engine?.time || 0) + (opts.calm ?? 120);
    return true;
  } catch (e) {
    console.warn('[rules] lesson', e);
    return false;
  } finally {
    lessonBusy = false;
  }
}
/** The next rule not given yet (in teaching order). */
export const nextRule = () => RULE_ORDER.find((id) => !isRuleGiven(id)) || null;

// One rule more after every fare (ShiftState): at the garage Ah Kong teaches it in person, out on the road the
// paper writes it by itself. The monsters he meets add theirs, and every new night adds two (GarageState).
