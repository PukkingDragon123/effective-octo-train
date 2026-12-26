// The seven monsters (docs/MONSTERS.md): one tell, one right answer each. Text, order and placement.
//   rule    the line written onto the paper at the garage, once Ton has met it
//   kong    Ah Kong over the CB, during the tell, the first time (in his own words)
//   nudge   his shout when Ton is doing the wrong thing (first meeting only)
//   goal    the objective line, shown briefly the first time
//   hint    first-time key hints (systems/FirstHints ids), shown with the radio line
//   pencil  the note Ton scribbles beside the rule after beating it
// Schedule: at most one a ride, never two within MIN_GAP seconds; nothing in ride 1 (index 0).
const K = (th, en, x = {}) => ({ who: 'kongRadio', th, en, ...x });

export const MIN_GAP = 300;

export const MONSTERS = {
  nangTani: {
    id: 'nangTani', nameTH: 'นางตานี', nameEN: 'Nang Tani',
    rule: { th: 'ถ้าผู้หญิงชุดเขียวกวักมือเรียกในป่ากล้วย อย่าจอด ไหว้แล้วขับผ่านไป', en: 'If a woman in green beckons from the banana trees, do not stop. Wai, and drive on past.' },
    kong: [
      K('ได้กลิ่นดอกกล้วยใช่ไหม… นั่นนางตานี', 'Smell the banana blossom? That’s Nang Tani.'),
      K('อย่าจอดให้เขา ยกมือไหว้ทีนึง แล้วขับผ่านไปเฉย ๆ', 'Don’t stop for her. Give her one wai, and drive straight on by.'),
    ],
    nudge: K('ไหว้เขาสิ ไอ้หนู! แล้วอย่าจอด', 'Wai to her, boy! And don’t stop.'),
    goal: { th: 'ไหว้แล้วขับผ่าน อย่าจอด', en: 'Wai, and drive past without stopping' },
    hint: ['prayTani'],
    pencil: { th: 'ไหว้แล้วเขายิ้มให้', en: 'waied. she smiled' },
  },
  pret: {
    id: 'pret', nameTH: 'เปรต', nameEN: 'The Pret',
    rule: { th: 'ถ้าเห็นเปรตยืนข้างทาง อย่าจอด อย่าเงยหน้ามองมัน', en: 'If a pret stands by the road, do not stop, and do not look up at it.' },
    kong: [
      K('ได้ยินเสียงหวีดไหม… ไอ้ตัวสูง ๆ ยืนข้างทางนั่นน่ะ เปรต', 'Hear that whistle? The tall thing by the road… that’s a pret.'),
      K('อย่าจอด แล้วอย่าเงยหน้ามองมัน มองถนนเข้าไว้', 'Don’t stop, and don’t look up at it. Eyes on the road.'),
    ],
    nudge: K('อย่าเงยหน้า! มองถนน ขับไป', 'Don’t look up! Watch the road, and drive.'),
    goal: { th: 'ขับต่อไป อย่าเงยหน้ามองมัน', en: 'Keep driving. Do not look up at it' },
    hint: [],
    pencil: { th: 'หัวมันอยู่เหนือยอดไม้', en: 'its head is above the trees' },
  },
  yaiSpeed: {
    id: 'yaiSpeed', nameTH: 'ยายสปีด', nameEN: 'Yai Speed',
    rule: { th: 'ถ้ายายวิ่งตามรถ อย่าเร่งหนี ผ่อนคันเร่ง แล้วยายจะแซงไปเอง', en: 'If Granny runs after the car, do not race her. Ease off, and she will overtake.' },
    kong: [
      K('เสียงตีนเปล่าวิ่งตามใช่ไหม… ยายแกชอบแข่งกับรถ', 'Bare feet running behind you? Granny likes to race cars.'),
      K('อย่าไปเร่งหนีแก ถอนคันเร่ง ให้แกแซงไปเอง', 'Don’t try to outrun her. Lift off, and let her pass.'),
    ],
    nudge: K('ถอนคันเร่งสิ! ไม่มีใครวิ่งชนะแกหรอก', 'Lift off, I said! Nobody ever beat her.'),
    goal: { th: 'ผ่อนคันเร่ง ให้ยายแซง', en: 'Ease off and let Granny overtake' },
    hint: [],
    pencil: { th: 'ยายแซงแล้วหันมายิ้ม', en: 'she passed, looked back, smiled' },
  },
  krasue: {
    id: 'krasue', nameTH: 'กระสือ', nameEN: 'The Krasue',
    rule: { th: 'ถ้าเห็นดวงไฟลอยในป่ากล้วย ดับไฟหน้า ขับช้า ๆ อย่าส่งเสียง', en: 'If a light floats among the banana trees, headlights off, drive slow, make no sound.' },
    kong: [
      K('เห็นดวงไฟในป่ากล้วยไหม… กระสือมันออกหากิน', 'See that light in the banana trees? A krasue, out feeding.'),
      K('ดับไฟหน้า ขับช้า ๆ อย่าบีบแตร มันตามแสงตามเสียง', 'Headlights off, go slow, and no horn. It follows light and noise.'),
    ],
    nudge: K('ดับไฟ! มันเห็นไฟรถลื้อแล้ว', 'Lights off! It has seen your headlights.'),
    goal: { th: 'ดับไฟหน้า ขับช้า ๆ เงียบ ๆ', en: 'Headlights off, slow and quiet' },
    hint: ['lightsOff'],
    pencil: { th: 'มันหาแสงกับเสียง', en: 'it hunts light and sound' },
  },
  kongKoi: {
    id: 'kongKoi', nameTH: 'ผีกองกอย', nameEN: 'Phi Kong Koi',
    rule: { th: 'ถ้าได้ยินเสียงกระโดดขาเดียว ล็อกประตู อย่าเปิดกระจก จนกว่าเสียงจะเงียบ', en: 'If you hear something hopping on one leg, lock the doors and keep the glass up until it goes quiet.' },
    kong: [
      K('มีอะไรกระโดดอยู่บนหลังคาใช่ไหม… ผีกองกอย ขามันมีข้างเดียว', 'Something hopping on your roof? Phi Kong Koi. It only has the one leg.'),
      K('ล็อกประตู ปิดกระจกให้หมด มันเปิดล็อกไม่เป็น เดี๋ยวก็ไปเอง', 'Lock the doors, shut every window. It can’t work a lock. It’ll go.'),
    ],
    nudge: K('ล็อกประตูสิ ไอ้หนู! มันคลำหามือจับอยู่', 'Lock the doors, boy! It’s feeling for the handle.'),
    goal: { th: 'ล็อกประตู ปิดกระจกให้สนิท', en: 'Lock the doors and shut the windows' },
    hint: ['doorLock'],
    pencil: { th: 'มันมีขาเดียวจริง ๆ', en: 'it really has one leg' },
  },
  khwaiThanu: {
    id: 'khwaiThanu', nameTH: 'ควายธนู', nameEN: 'Khwai Thanu',
    rule: { th: 'ถ้าควายธนูขวางถนน อย่าบีบแตร รอให้มันพุ่งมา แล้วหักหลบ', en: 'If a khwai thanu blocks the road, no horn. Wait for its charge, then swerve.' },
    kong: [
      K('ได้กลิ่นไหม้ใช่ไหม… มีคนปล่อยควายธนูมา', 'Smell burning? Somebody has loosed a khwai thanu.'),
      K('ห้ามบีบแตรใส่มัน รอให้มันพุ่งมาก่อน แล้วค่อยหักหลบ', 'Never honk at it. Let it charge first, and only then swerve.'),
    ],
    nudge: K('อย่าบีบแตร! ยิ่งดังมันยิ่งคลั่ง', 'No horn! Noise only maddens it.'),
    goal: { th: 'อย่าบีบแตร รอมันพุ่งมา แล้วหักหลบ', en: 'No horn. Wait for the charge, then swerve' },
    hint: [],
    pencil: { th: 'พอพ้นมันก็กลับเป็นไม้ไผ่', en: 'past it, only bamboo' },
  },
  sueaSaming: {
    id: 'sueaSaming', nameTH: 'เสือสมิง', nameEN: 'Suea Saming',
    rule: { th: 'ถ้าเสียงคนรู้จักเรียกจากป่า อย่าขาน เปิดไฟสูงใส่มันไว้จนกว่าจะพ้น', en: 'If a voice you know calls from the forest, do not answer. Keep the high beams on it until you are past.' },
    kong: [
      K('ไอ้หนู! อั๊วอยู่ที่อู่ เสียงที่เรียกอยู่นั่นไม่ใช่อั๊ว อย่าขาน', 'Boy! I’m at the garage. That voice out there is not me. Don’t answer it.'),
      K('เสือสมิง มันกลัวแสง เปิดไฟสูงส่องมันไว้ มืดเมื่อไหร่มันขยับเข้ามาเมื่อนั้น', 'A were-tiger. It fears light. Hold your high beams on it: whenever it’s dark, it comes closer.'),
    ],
    nudge: K('ไฟสูง! ส่องหน้ามันไว้ อย่าละสายตา', 'High beams! Hold them on its face, and don’t look away.'),
    goal: { th: 'อย่าขานรับ เปิดไฟสูงส่องมันไว้', en: 'Do not answer. Keep the high beams on it' },
    hint: ['highBeam'],
    pencil: { th: 'มันยืนสองขาเหมือนคน', en: 'it stood up like a man' },
  },
};

export const MONSTER_ORDER = Object.keys(MONSTERS);
/** Paper lines, same shape as RULES entries. */
export const MONSTER_RULES = MONSTER_ORDER.map((id) => ({ id, ...MONSTERS[id].rule, monster: true }));

/**
 * Where each one waits. `near` + `lead`: started when that landmark is lead[0]..lead[1] m ahead;
 * `s`: started inside one of these stretches of the main road (m from its start; straights 2800–3000 and
 * 2480–2600). If the ride goes by without a clear moment, it takes any later stretch with road enough.
 */
export const MONSTER_NIGHT = {
  chuen: { id: 'nangTani', near: 'bananaGrove', lead: [120, 230] },
  kaew: { id: 'pret', near: 'forestTemple', lead: [60, 170] },
  piak: { id: 'yaiSpeed', s: [[2740, 2850]] },
  soldier: { id: 'krasue', near: 'bananaGrove', lead: [40, 190] },
  monk: { id: 'kongKoi', s: [[2300, 2760]] },
  sombat: { id: 'khwaiThanu', s: [[2730, 2800], [2440, 2480]] },
  bride: { id: 'sueaSaming', s: [[2430, 2900]] },
};

/** Creature sightings that give way in a ride that has a monster of its own (one a ride). */
export const CREATURE_SCARES = new Set([
  'treeWatcher', 'salaShadows', 'phiTaiHong', 'wireCrawler', 'krahang', 'faceRat', 'stalker', 'phiPopGrin', 'windowSmash', 'roadFigure',
  'bootWoman', 'bootChild', 'doorRattle', 'rearSlap', 'extraPassenger', 'twistedNeckReflection', 'reflectionStays', 'lagReflection', 'faceAgainstGlass',
]);
