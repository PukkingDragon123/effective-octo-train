// After a drop-off: rest at Auntie Lek's, or drive on. The first time the road leads him there (he has not eaten since
// noon); from then on he decides, one quiet question once the passenger is gone. Nothing here can get stuck: driving past
// the shop is an answer too, and what he cannot pay she writes down (src/game/congee).
//   await restStop({ next: 'garage' | landmark key, alive })   called by ShiftState between a drop-off and what follows
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { until, wait } from '../util.js';
import { setObjective, setObjectiveTarget, clearObjective } from './Objectives.js';
import { taxiRoad, teleportAlong, fogFade, mainS } from '../ride/fx.js';
import { pickupLandmark } from '../ride/pickup.js';

const LEAD = 520; // m before the shop where the road lets him out, when it is a long way
const LED = [{ who: 'player', th: 'ท้องร้องแล้ว… ร้านโจ๊กป้าเล็กน่าจะยังเปิดอยู่', en: "I'm starving... Auntie Lek's congee shop should still be open." }];
const ASK = [
  { th: 'เอาไงต่อดี', en: 'What now?' },
  { th: 'พักก่อน หรือไปต่อเลย', en: 'A rest first, or straight on?' },
  { th: 'ได้กลิ่นโจ๊กลอยมาเลย… คิดไปเองหรือเปล่า', en: 'I can smell congee from here... or do I just want to?' },
  { th: 'ไหวอยู่ไหมเรา', en: 'Am I still fit to drive?' },
];
const flags = () => (g.save.flags ||= {});
const shopPos = () => g.world.landmarks.noodleShop.pos;
const taxiFrom = (p) => g.taxi.root.position.distanceTo(p);

export async function restStop({ next = null, alive = () => true } = {}) {
  const lm = g.world?.landmarks?.noodleShop;
  if (!lm || !g.congee || !alive()) return;
  const f = flags(), first = !f['k.restLed'], garage = next === 'garage', G = garage ? g.world.landmarks.garage : pickupLandmark(next);
  await until(() => !alive() || g.dialogue.idle, 12);
  await wait(1.2);
  if (!alive()) return;
  let go = true;
  if (first) {
    g.dialogue.enqueue(LED);
    f['k.restLed'] = true;
  } else {
    const q = ASK[((g.save.loops || 0) * 3 + (g.save.rideIndex || 0)) % ASK.length], tired = (g.stamina?.value ?? 1) < 0.6;
    const r = await Promise.race([g.dialogue.play([{ who: 'player', tone: 'thought', ...q, again: true, choice: {
      id: 'restStop', timeout: 12, defaultKey: tired ? 'rest' : 'on',
      options: [{ key: 'rest', th: 'แวะร้านโจ๊ก พักก่อน', en: 'Rest at the congee shop' }, garage ? { key: 'on', th: 'กลับอู่เลย', en: 'Straight back to the garage' } : { key: 'on', th: 'ไปรับคนต่อไป', en: 'On to the next customer' }],
    } }]), wait(30)]);
    const k = r?.choices?.restStop;
    go = k ? k === 'rest' : tired;
  }
  if (!go || !alive()) return;
  bus.emit('rest:start', { first });
  g.resting = true; // (Lessons.js: nobody teaches him to eat crisps on the way to a hot bowl)
  let rested = false;
  try { rested = await visit(alive); } finally { g.resting = false; }
  if (!alive()) return;
  clearObjective();
  bus.emit('rest:end', { rested });
  if (G) await onward(garage ? G.pos : G.stopPos || G.pos, alive);
}

/** There, out of the car, something warm, the head on the arms, back into the car. True when he has rested. */
async function visit(alive) {
  const S = shopPos(), sM = mainS(S), C = g.congee;
  let rested = false, told = false, long = true, near = false, key = null, passed = 0;
  C.done = false;
  C.bites = 0;
  const off = bus.on('congee:rested', () => { rested = true; });
  const show = (k, target, minDist) => { if (k !== key) { key = k; setObjective(k); setObjectiveTarget(target, { minDist }); } };
  const lek = () => C.lek?.root, table = () => C.shop?.bowlSpot || C.shop?.seat || S;
  try {
    await until((dt) => {
      if (!alive()) return true;
      const inCar = !!g.actions?.inTaxi, d = taxiFrom(S), kmh = Math.abs(g.taxi.speedKmh), r = taxiRoad(), done = rested || C.done;
      if (inCar) {
        if (near && done && d > 26) return true; // fed, rested, on his way
        if (near && d > 130) return true; // or not: he drove off
        if (r?.id === 'main') {
          if (r.s > sM + 110 && r.s < sM + 1500 && kmh > 5) { passed += dt; if (passed > 1.5) return true; } else passed = 0;
          if (long && sM - r.s > LEAD + 260 && r.s > 25 && kmh > 24 && g.dialogue.idle) { // a long empty road: it folds in the mist
            long = false;
            fogFade(() => teleportAlong('main', sM - LEAD)).then(folded);
          }
        }
        if (d < 24 && kmh < 3) {
          near = true;
          if (!done && !told) { told = true; if (!flags()['k.hint.getOut']) { flags()['k.hint.getOut'] = true; g.ui?.hint?.({ th: 'ลงจากรถ', en: 'Get out', keys: ['vehicle'], duration: 6 }); } }
        }
        if (done) show('driveOn', null);
        else show('restShop', S, 7);
        return false;
      }
      near = true;
      g.calmUntil = Math.max(g.calmUntil || 0, g.engine.time + 30); // nothing comes for him here
      const seated = !!C.meal?.seated, eaten = C.meal && (C.bites || 0) > 0 && C.meal.left < 0.35;
      if (rested || (C.done && !seated)) show(seated ? 'getUp' : 'getIn', seated ? null : taxiDoor, 3);
      else if (!C.shop) show('restShop', S, 4);
      else if (C.state === 'asleep' || C.state === 'waking') show('wakeLek', lek, 1.6);
      else if (C.state === 'awake' && !C.ordered) show('orderLek', lek, 1.6);
      else if (!seated) show('sitLek', table, 1.2);
      else if (C.state === 'cooking') show('waitLek', null);
      else if (!eaten && C.ordered?.congee) show('eatLek', null);
      else show('restHead', table, 0.5);
      return false;
    });
  } finally {
    off();
  }
  return rested;
}
const folded = () => bus.emit('road:folded', {});
const _v = new THREE.Vector3();
const taxiDoor = () => (g.taxi.anchors?.driverEye || g.taxi.root).getWorldPosition(_v);

/** The next place lies behind him, or a long way on: the road takes him there. */
async function onward(pos, alive) {
  const to = mainS(pos);
  await until(() => {
    if (!alive()) return true;
    const r = taxiRoad();
    return !!r && r.id === 'main' && Math.abs(g.taxi.speedKmh) > 18 && g.dialogue.idle && g.taxi.root.position.distanceTo(shopPos()) > 60;
  }, 90);
  const r = taxiRoad();
  if (!alive() || !r || r.id !== 'main') return;
  const ahead = to - r.s;
  if (ahead > 120 && ahead < 1100) return;
  await fogFade(() => teleportAlong('main', Math.max(30, to - 230)));
  folded();
}
