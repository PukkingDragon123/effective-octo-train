// บท "กะคู่": the people, the two halves of Ah Kong's papers, the rides and every line of the night.
// Lines have numbers (LINES): the driver's game sends numbers, the friend's game says its own copy.
// The mystery (docs/COOP.md): one of the two in front may be dead. Nobody ever says so aloud, and nobody says which seat it was.
// Blocks that only one of the two hears end in _d (driver) or _f (friend); director.js decides who hears what.
import { P, Y, S, O, SIL, C } from '../../game/data/lines.js';

const N = (th, x) => S('nat', th, '', x); // นัท speaks
const T = (th, x) => Y(th, '', x); // ต้น speaks
const L = (th, x) => P(th, '', x); // the customer
const K = (th, x) => S('ahKong', th, '', x); // อากง

// (the seed also picks the cut and the check of the cloth: this one gives the friend's own shirt)
const that = (id, outfit) => ({
  id, nameTH: 'คนขับคนนั้น', nameEN: 'That driver',
  role: 'Co-op ride 5, neither. Never says his name or where he is going.',
  voice: { gender: 'm', age: 33, pitch: 0.92, rate: 0.8, ghost: 0.3, whisper: false },
  appearance: {
    id, sex: 'm', age: 33, height: 1.73, build: 'average', skinTone: 0.5,
    hair: { style: 'short', color: '#15110e' }, outfit, accessories: [],
    face: { seed: 9912, wrinkles: 0.12, smile: 0, eyeSize: 0.97, noseWidth: 1.02, jaw: 1.02, cheek: 0.92 },
    noBlink: true,
  },
});

export const CAST = {
  nat: {
    id: 'nat', nameTH: 'นัท', nameEN: 'Nat',
    role: 'Co-op: rides along for one night (เด็กรถ). 21, talks too much when nervous.',
    voice: { gender: 'm', age: 21, pitch: 1.1, rate: 1.08, ghost: 0, whisper: false },
    appearance: {
      id: 'nat', sex: 'm', age: 21, height: 1.68, build: 'thin', skinTone: 0.58,
      hair: { style: 'short', color: '#15110e' },
      outfit: { type: 'tshirt-pants', top: '#6d7466', bottom: '#33373a', accent: '#c9c2ae', shoes: 'sandals' },
      accessories: [],
      face: { seed: 7317, wrinkles: 0.02, smile: 0.2, eyeSize: 1.03, noseWidth: 1.05, jaw: 0.96, cheek: 1.02 },
    },
  },
  lamiat: {
    id: 'lamiat', nameTH: 'ป้าละเมียด', nameEN: 'Auntie Lamiat',
    role: 'Co-op ride 1, ghost with no reflection. 60, sold coffee at the old market until it burned down.',
    voice: { gender: 'f', age: 60, pitch: 1.0, rate: 0.9, ghost: 0.25, whisper: false },
    appearance: {
      id: 'lamiat', sex: 'f', age: 60, height: 1.52, build: 'average', skinTone: 0.56,
      hair: { style: 'bun', color: '#4a443e' },
      outfit: { type: 'market-vendor', top: '#7f8a86', bottom: '#46353a', accent: '#d8d0b8', shoes: 'sandals' },
      accessories: [],
      face: { seed: 6107, wrinkles: 0.55, smile: 0.35, eyeSize: 0.98, noseWidth: 1.04, jaw: 0.97, cheek: 1.03 },
    },
  },
  chok: {
    id: 'chok', nameTH: 'ลุงโชค', nameEN: 'Uncle Chok',
    role: 'Co-op ride 2, living. 52, drives a recovery truck; he once pulled a taxi out of the ditch at the curve.',
    voice: { gender: 'm', age: 52, pitch: 0.8, rate: 0.98, ghost: 0, whisper: false },
    appearance: {
      id: 'chok', sex: 'm', age: 52, height: 1.69, build: 'heavy', skinTone: 0.72,
      hair: { style: 'short', color: '#2b2724', wet: 0.7 },
      outfit: { type: 'tshirt-pants', top: '#4a5a62', bottom: '#2c2a26', accent: '#8d8a7e', shoes: 'shoes' },
      accessories: [],
      face: { seed: 5207, wrinkles: 0.4, smile: 0.25, eyeSize: 0.94, noseWidth: 1.12, jaw: 1.1, cheek: 1.08 },
      mh: { bodies: [['m_stocky', 0.7], ['m_potbelly', 0.3]] },
    },
  },
  rat: {
    id: 'rat', nameTH: 'พยาบาลรัตน์', nameEN: 'Nurse Rat',
    role: 'Co-op ride 3, living. 38, coming off a night shift at the district hospital.',
    voice: { gender: 'f', age: 38, pitch: 0.98, rate: 0.96, ghost: 0, whisper: false },
    appearance: {
      id: 'rat', sex: 'f', age: 38, height: 1.6, build: 'average', skinTone: 0.42,
      hair: { style: 'bun', color: '#1a1512' },
      outfit: { type: 'shirt-slacks', top: '#d9dcd6', bottom: '#cfd3d0', accent: '#8fa0a3', shoes: 'shoes' },
      accessories: [],
      face: { seed: 3811, wrinkles: 0.18, smile: 0.12, eyeSize: 1.0, noseWidth: 0.98, jaw: 0.95, cheek: 0.96 },
    },
  },
  khao: {
    id: 'khao', nameTH: 'น้องข้าว', nameEN: 'Little Khao',
    role: 'Co-op ride 4, dead. 8, waits at the bridge for her father. Wet, never hurt.',
    voice: { gender: 'f', age: 8, pitch: 1.4, rate: 0.9, ghost: 0.3, whisper: false },
    appearance: {
      id: 'khao', sex: 'f', age: 8, height: 1.22, build: 'thin', skinTone: 0.46,
      hair: { style: 'bob', color: '#0f0c0a', wet: 1 },
      // the school blouse and skirt she left the house in
      outfit: { type: 'school-uniform', top: '#ddd8c6', bottom: '#2b3350', accent: '#2b3350', shoes: 'barefoot' },
      accessories: [],
      face: { seed: 811, wrinkles: 0, smile: 0.2, eyeSize: 1.05, noseWidth: 1.0, jaw: 0.95, cheek: 1.05 },
      mh: {
        bodies: [['extraChild', 0.6], ['child_f', 0.4]],
        face: { headRound: 0.55, cheekFull: 0.6, eyeSize: 0.6, noseLength: -0.5, noseTip: 0.55, noseWidth: 0.1, lipsFull: 0.35, mouthWidth: -0.3, mouthCorners: 0.55, jawWidth: -0.45, chinHeight: -0.4 },
      },
      ghost: { pale: 0.35, wet: 0.7 }, noBlink: true,
    },
  },
  khaoDad: {
    id: 'khaoDad', nameTH: 'พ่อ', nameEN: 'Father', role: 'Waits for Khao beyond the gate. Says nothing.',
    voice: { gender: 'm', age: 36, pitch: 0.95, rate: 0.9, ghost: 0.3, whisper: false },
    appearance: {
      id: 'khaoDad', sex: 'm', age: 36, height: 1.68, build: 'average', skinTone: 0.6,
      hair: { style: 'short', color: '#14100d', wet: 0.6 },
      outfit: { type: 'farmer', top: '#5a5f58', bottom: '#3a3833', shoes: 'barefoot' },
      accessories: [],
      face: { seed: 3611, wrinkles: 0.15, smile: 0.3 },
    },
  },
  // เขา: nobody knows him. He wears what the one he asks first is wearing.
  thatD: that('thatD', { type: 'hoodie-jeans', top: '#69717b', bottom: '#2a3140', accent: '#8a8f96', shoes: 'sneakers' }),
  thatF: that('thatF', { type: 'tshirt-pants', top: '#6d7466', bottom: '#33373a', accent: '#c9c2ae', shoes: 'sandals' }),
  // a man who stands barefoot at the edge of the road where the headlights went out
  barefoot: {
    id: 'barefoot', nameTH: '', nameEN: '', role: 'Stands at the roadside in ride 2. Says nothing.', voice: { gender: 'm', age: 28 },
    appearance: {
      id: 'barefoot', sex: 'm', age: 28, height: 1.72, build: 'thin', skinTone: 0.38,
      hair: { style: 'messy', color: '#0b0908', wet: 1 },
      outfit: { type: 'shirt-slacks', top: '#9b9a8f', bottom: '#24262a', shoes: 'barefoot' },
      accessories: [],
      face: { seed: 2808, wrinkles: 0.02, smile: 0, cheek: 0.88 },
      ghost: { pale: 0.75, wet: 1, eyes: 'black', decay: 0.1 }, noBlink: true,
    },
  },
};

// ---------------------------------------------------------------- the papers, each torn in two
const half = (...lines) => ({
  rules: [...lines, 'คนที่นั่งข้างลื้อ ตายไปแล้ว อย่าให้รู้ตัว'].map((th, i) => ({ id: 'c' + (i + 1), th, en: '' })),
  annotations: {}, revealed: [], seed: 7,
  paper: { title: { th: 'กฎกะคู่' }, subtitle: { th: 'คนละครึ่งแผ่น' }, footer: { th: 'อากง' } },
});
const R5 = { host: half('ห้ามตอบแทนกัน', 'จับพระไว้จนกว่าวิทยุจะเงียบ'), guest: half('ห้ามตอบแทนกัน', 'จับพระไว้จนกว่าวิทยุจะเงียบ') };
export const PAPERS = [
  { host: half('เด็กรถห้ามมองกระจก', 'คนเป็น ส่งทางขวา'), guest: half('คนขับห้ามหันหลัง', 'คนตาย ส่งทางซ้าย') },
  { host: half('ถ้าไฟหน้าดับ ห้ามจอด', 'คนเป็น ส่งทางขวา'), guest: half('ถ้าไฟหน้าดับ ให้ส่องไฟฉายไปข้างหน้า', 'คนตาย ส่งทางซ้าย') },
  { host: half('อย่าบอกชื่อคนข้าง ๆ', 'คนเป็น ส่งทางขวา'), guest: half('ถ้าเขาถามชื่อ ให้เปิดวิทยุ', 'คนตาย ส่งทางซ้าย') },
  { host: half('ถ้าเด็กนับเลข ห้ามเบรก', 'คนเป็น ส่งทางขวา'), guest: half('นับตามเด็กเบา ๆ อย่าให้ขาด', 'คนตาย ส่งทางซ้าย') },
  R5, R5,
  { host: half('ซ้ายให้คนตาย ขวาให้คนเป็น', 'เลือกให้คนข้าง ๆ อย่าเลือกให้ตัวเอง'), guest: half('ซ้ายให้คนตาย ขวาให้คนเป็น', 'เลือกให้คนข้าง ๆ อย่าเลือกให้ตัวเอง') },
];

// ---------------------------------------------------------------- the rides
// n = the number its blocks end in. beats: [how far along the road from the pickup to the fork, a block or an act of director.js].
// night: what the world is like from the garage on (hour, rain, mist).
const human = { reflection: 'normal', shadow: true, breathFog: true, meter: 'normal', radioStatic: 0, blinks: true, feetFloat: false };
const ghost = { reflection: 'normal', shadow: false, breathFog: false, weightKg: 0, meter: 'normal', radioStatic: 0.2, blinks: false, feetFloat: false };
const that5 = (id) => ({
  id, n: 5, characterId: id, identity: 'neither', fork: null, place: { th: 'ที่เดิม', en: '' }, seat: 'rearCenter', pickup: 'km10', pickupAt: 'chuenStop',
  clues: { ...ghost, shadow: true, weightKg: 62, radioStatic: 0 },
  beats: [[0.07, 'curve5'], [0.2, 'ask5first'], [0.36, 'mid5'], [0.44, 'ask5second'], [0.58, 'answer5'], [0.74, 'radio5']],
});
export const RIDES = [
  {
    id: 'lamiat', n: 1, characterId: 'lamiat', identity: 'ghost', fork: 'left', fade: 0, place: { th: 'ตลาดเก่า', en: '' }, hold: ['coffee', 'L'],
    seat: 'rearRight', // the friend can see her by turning round; the driver only has the mirror
    pickup: 'sala1',
    clues: { ...ghost, reflection: 'none', radioStatic: 0.25 },
    beats: [[0.02, 'greet1'], [0.09, 'hello1'], [0.24, 'two1'], [0.42, 'last1'], [0.6, 'morning1']],
  },
  {
    id: 'chok', n: 2, characterId: 'chok', identity: 'human', fork: 'right', place: { th: 'บ้านหนองตะโก', en: '' },
    seat: 'rearLeft', pickup: 'accidentCurve',
    clues: { ...human, weightKg: 88 },
    beats: [[0.01, 'hello2'], [0.05, 'greet2'], [0.2, 'shoes2'], [0.38, 'search2'], [0.52, 'lights2']],
  },
  {
    id: 'rat', n: 3, characterId: 'rat', identity: 'human', fork: 'right', place: { th: 'หอพักหลังโรงพยาบาล', en: '' },
    seat: 'rearRight', pickup: 'noodleShop', pickupAt: 'sombatStop',
    clues: { ...human, weightKg: 56 },
    beats: [[0.01, 'hello3'], [0.05, 'shift3'], [0.18, 'name3'], [0.34, 'book3'], [0.5, 'cup3'], [0.64, 'doors3']],
  },
  {
    id: 'khao', n: 4, characterId: 'khao', identity: 'ghost', fork: 'left', fade: 0, place: { th: 'ที่ที่พ่อน้องข้าวรออยู่', en: '' },
    seat: 'rearRight', pickup: 'bridge', pickupAt: 'soldierStop',
    clues: { ...ghost, radioStatic: 0.1 },
    beats: [[0.01, 'hello4'], [0.05, 'wait4'], [0.2, 'saw4'], [0.4, 'count4'], [0.64, 'sleep4']],
  },
  that5('thatD'), that5('thatF'),
  { id: 'last', n: 6, characterId: null, identity: null, fork: null, pickup: null },
];
/** Hour and weather from ride n on. */
export const NIGHTS = [
  { hour: 21.2, rain: 0, fog: 0.4, wind: 0.3, mist: 1, boost: 1 },
  { hour: 22.6, rain: 0.75, fog: 0.42, wind: 0.6, mist: 0.6, boost: 1 },
  { hour: 24.3, rain: 0.12, fog: 0.34, wind: 0.25, mist: 1.2, boost: 1 },
  { hour: 26.2, rain: 0, fog: 0.4, wind: 0.1, mist: 1.9, boost: 1.15 },
  { hour: 27.6, rain: 0, fog: 0.68, wind: 0.05, mist: 1.4, boost: 1.4 },
  { hour: 28.5, rain: 0, fog: 0.6, wind: 0.15, mist: 2, boost: 1.25 },
];

// ---------------------------------------------------------------- what is said
export const BLOCKS = {
  // ------------------------------------------------ leaving the garage
  start: [
    N('พี่ต้น อากงฉีกกระดาษให้ผมแค่ครึ่งเดียว อีกครึ่งอยู่กับพี่ใช่ไหม'),
    T('เออ แบ่งกันคนละครึ่ง'),
    N('ค่าแรงคนละครึ่งด้วยหรือเปล่าเนี่ย', { emotion: 'smile' }),
    T('อย่าไปถามแก เดี๋ยวแกหารจริง', { pause: 0.9 }),
    N('ของผมมีสองข้อ ของพี่ล่ะ'),
    T('เอ่อ... สองข้อเหมือนกัน', { pause: 0.7 }),
    N('งั้นอ่านให้กันฟังนะพี่ จะได้ไม่พลาด'),
  ],
  // ------------------------------------------------ 1 ป้าละเมียด
  hail1: [L('แท็กซี่จ้ะ แวะรับป้าหน่อย', { tone: 'shout' })],
  ask1: [
    L('ไปตลาดเก่าไหมลูก', { action: 'wave' }),
    T('ไปครับป้า ขึ้นมาเลย'),
    L('ป้าขอนั่งข้างหลังนะ', { emotion: 'smile' }),
  ],
  greet1: [
    L('ดึกป่านนี้ยังมีรถผ่าน ดีจริง', { emotion: 'smile' }),
    L('เอากาแฟไหมลูก ถุงละห้าบาทเอง'),
    N('ห้าบาทเองเหรอป้า ที่อื่นสามสิบแล้วนะ', { emotion: 'surprise' }),
    L('ป้าขายห้าบาทมาแต่ไหนแต่ไร'),
    C([O('buy', 'เอาสองถุงครับ', ''), O('no', 'ไม่เป็นไรครับป้า', ''), SIL('')], {
      id: 'coffee', timeout: 9,
      branches: {
        buy: [L('สองถุง... เหมือนรถคันนั้นเลย', { pause: 0.8 })],
        no: [L('ไม่เป็นไร ป้าชงเผื่อไว้ทุกคืนแหละ', { pause: 0.8 })],
        silent: [L('เงียบกันจัง กลัวป้าเหรอ', { emotion: 'smile', pause: 0.8 })],
      },
    }),
  ],
  // the dead say hello to the dead and look past the living
  hi1_d: [L('พ่อหนุ่มคนขับ มือเย็นไหมลูก', { tone: 'whisper' })],
  hi1_f: [L('พ่อหนุ่มคนนั่งหน้า ลมมันแรงนะลูก', { tone: 'whisper' })],
  too1_d: [L('แล้วหนูคนที่นั่งข้าง ๆ ล่ะ สบายดีใช่ไหมลูก', { tone: 'whisper', pause: 0.6 })],
  too1_f: [L('แล้วหนูคนที่จับพวงมาลัยอยู่ล่ะ สบายดีใช่ไหมลูก', { tone: 'whisper', pause: 0.6 })],
  // what she knows of the taxi with two people in it
  two1: [
    L('เมื่อก่อนมีแท็กซี่คันหนึ่ง แวะซื้อกาแฟป้าทุกคืน'),
    L('มากันสองคนแบบนี้แหละ ซื้อสองถุงทุกที'),
    T('แล้วเดี๋ยวนี้ล่ะครับ'),
    L('ไม่มาแล้วลูก', { emotion: 'sad', pause: 1 }),
  ],
  last1: [
    L('คืนสุดท้ายก็ซื้อสองถุงเหมือนเดิม'),
    L('แต่คืนนั้นคนหนึ่งไม่พูดสักคำ อีกคนพูดอยู่คนเดียว'),
    N('ทะเลาะกันมั้งป้า'),
    L('ป้าก็คิดแบบนั้น', { pause: 1 }),
  ],
  morning1: [
    L('พอเช้า ป้าเจอถุงกาแฟวางอยู่ข้างทาง'),
    L('ถุงหนึ่งกินหมด อีกถุงยังไม่ได้แกะเลย', { pause: 0.8 }),
    T('แล้วรถล่ะครับ'),
    L('ไม่มีรถ มีแต่ถุงกาแฟ', { tone: 'whisper', pause: 1.2 }),
  ],
  // before the fork nobody says what he is; the two have to compare what each of them sees
  near1: [
    L('ใกล้ถึงศาลแล้ว ตลาดป้าอยู่ทางไหนนะ'),
    L('ป้าไม่ได้กลับตั้งแต่ไฟไหม้ ลืมไปหมดแล้ว', { emotion: 'sad' }),
    T('นัท ซ้ายหรือขวา'),
    N('หันไปดูป้าแล้ว พี่ลองดูในกระจกสิ', { tone: 'whisper' }),
  ],
  wrong1: [
    L('ไม่ใช่ทางนี้ลูก ทางนี้มีแต่บ้านคน', { emotion: 'sad' }),
    N('กลับรถก่อนพี่', { tone: 'whisper' }),
  ],
  right1: [L('เออ ใช่ ได้กลิ่นกาแฟแล้ว', { emotion: 'smile' })],
  arrive1: [
    L('ถึงแล้ว ขอบใจนะลูก', { emotion: 'smile' }),
    L('ป้าไม่มีเงินติดตัว เอากาแฟไปสองถุงแล้วกัน'),
    L('กินให้หมดทั้งสองถุงนะ อย่าให้เหลือถุงหนึ่ง', { tone: 'whisper', pause: 1 }),
  ],
  after1: [
    N('พี่... กาแฟยังอุ่นอยู่เลย', { emotion: 'fear', pause: 0.8 }),
    T('กินไหม'),
    N('พี่กินก่อนสิ', { pause: 1.2 }),
    T('ยังไม่หิว', { pause: 1 }),
  ],
  // asides of ride 1: the halves of the paper that watch the other one
  turned: [L('มองทางสิลูก ป้าไม่หนีไปไหนหรอก')], // the driver looked round
  mirror: [L('อย่าไปมองกระจกเลยลูก', { tone: 'whisper' })], // the friend looked in the mirror

  // ------------------------------------------------ the garage, first cup
  see1: [N('พี่ อากงมายืนโบกอยู่ริมถนน', { emotion: 'surprise' }), T('แวะหน่อย เดี๋ยวแกงอน')],
  stop1: [
    K('มา ๆ กินชาก่อน ตาจะได้สว่าง', { action: 'nod' }),
    N('ไม่หักค่าชาใช่ไหมอากง'),
    K('หัก', { pause: 0.6 }),
    N('ผมว่าแล้ว', { emotion: 'smile' }),
    K('แก้วใครแก้วมัน อย่าแลกกันกิน', { pause: 0.7 }),
    K('เอ้า กระดาษแผ่นใหม่ แผ่นเก่าไม่ต้องใช้แล้ว', { action: 'giveItem' }),
  ],
  kong1_d: [K('ข้อล่างสุดน่ะ อย่าอ่านออกเสียงล่ะ', { tone: 'whisper' })],
  kong1_f: [K('ข้อสุดท้าย ลื้อเก็บไว้คนเดียวนะ', { tone: 'whisper' })],
  bye1: [K('ไปได้แล้ว ฝนจะมา'), T('ครับอากง')],
  miss1: [N('อ้าว ไม่แวะเหรอพี่'), T('เลยมาแล้ว'), N('กระดาษแผ่นใหม่มาอยู่บนตักผมได้ไงเนี่ย', { emotion: 'fear' })],

  road2: [
    N('ฝนมาจริง ๆ ด้วย ปากแกศักดิ์สิทธิ์นะ'),
    N('พี่ว่าคืนนี้ได้คนละเท่าไหร่'),
    T('คนก่อนแกให้คืนละห้าร้อย'),
    N('ต่อคนเหรอ'),
    T('ต่อคัน'),
    N('โห เหลือคนละสองร้อยห้าสิบ ค่าข้าวก็หมดแล้ว'),
    T('ใครใช้ให้กินเยอะ'),
    N('ตอนเรียน พี่กินข้าวผมทุกวันนะ จำได้หรือเปล่า', { emotion: 'smile' }),
    T('จำได้ ยังไม่ได้คืนสักจาน', { pause: 0.8 }),
  ],
  // ------------------------------------------------ 2 ลุงโชค
  hail2: [L('เฮ้ย แท็กซี่! ทางนี้!', { tone: 'shout' })],
  ask2: [
    L('ไปบ้านหนองตะโกไหมน้อง', { action: 'wave' }),
    T('ไปครับ แล้วรถลุงล่ะ'),
    L('รถยกมันดับ ฝนเข้าเครื่อง ทิ้งไว้ตรงโค้งนั่นแหละ'),
    T('ขึ้นมาเลยครับลุง เปียกหมดแล้ว'),
  ],
  // the living count the living
  hi2_d: [L('โห คนขับยังหนุ่มอยู่เลยนี่หว่า')],
  hi2_f: [L('น้องคนนั่งหน้า หน้าคุ้น ๆ นะเรา')],
  two2_d: [L('มากันสองคนเหรอ ดีแล้ว เส้นนี้อย่ามาคนเดียว', { pause: 0.4 })],
  two2_f: [L('มากันสองคนเหรอ ดีแล้ว มีเพื่อนนั่งมาด้วย', { pause: 0.4 })],
  one2_d: [L('มาคนเดียวเหรอ ใจกล้านี่หว่า เส้นนี้', { pause: 0.4 })],
  one2_f: [L('มาคนเดียวเหรอ ใจแข็งนะเราน่ะ', { pause: 0.4 })],
  greet2: [
    L('ลุงชื่อโชค ขับรถยกอยู่แถวนี้ยี่สิบปีแล้ว'),
    N('โห งั้นลุงก็เห็นมาหมดแล้วสิ'),
    L('เห็นเยอะ บางคันยกขึ้นมาแล้วไม่อยากมองข้างใน'),
    C([O('ask', 'แล้วลุงมองไหมครับ', ''), O('joke', 'ลุงชื่อโชค แต่รถดับนะครับ', ''), SIL('')], {
      id: 'chok', timeout: 9,
      branches: {
        ask: [L('ต้องมอง เผื่อยังมีคนหายใจอยู่', { pause: 0.8 })],
        joke: [L('ฮ่า ๆ โชคมันก็มีวันหยุดเหมือนกันแหละ', { action: 'laugh', emotion: 'smile' })],
        silent: [L('ไม่เป็นไร เรื่องแบบนี้ไม่ต้องตอบหรอก')],
      },
    }),
  ],
  shoes2: [
    L('ตรงโค้งเมื่อกี้ ลุงเคยยกแท็กซี่ขึ้นจากคูน้ำ'),
    L('เขียวเหลือง แบบคันนี้เลย'),
    N('รุ่นนี้มันมีเยอะแหละลุง'),
    L('เออ มีเยอะ', { pause: 0.8 }),
    L('ในรถมีรองเท้าสองคู่'),
    T('ก็มากันสองคนสิครับ'),
    L('แต่ลุงอุ้มออกมาแค่คนเดียว', { pause: 1.2 }),
  ],
  search2: [
    N('แล้วอีกคนล่ะลุง'),
    L('งมกันถึงเช้า ไม่เจอ ประตูมันเปิดอยู่ก่อนแล้ว'),
    T('ประตูฝั่งไหนครับ', { pause: 0.4 }),
    L('หลายปีแล้วน้อง ลุงจำไม่ได้', { pause: 0.9 }),
    L('จำได้แต่ไฟหน้ามันยังติดอยู่ ส่องลงไปในน้ำ', { tone: 'whisper', pause: 0.8 }),
  ],
  flicker2: [N('พี่ ไฟหน้ามันกะพริบนะ'), T('เห็นแล้ว', { pause: 0.3 })],
  dark2: [L('อย่าจอดนะน้อง! อย่าจอดตรงนี้!', { tone: 'shout', emotion: 'fear' })],
  ok2: [
    L('เออ... ใจแข็งดี', { pause: 0.5 }),
    N('เมื่อกี้มีคนยืนอยู่ข้างทาง ใช่ไหม', { tone: 'whisper', emotion: 'fear' }),
    T('ไม่ได้มอง', { pause: 0.6 }),
    N('เขาไม่ใส่รองเท้านะพี่', { tone: 'whisper', pause: 0.8 }),
  ],
  bad2: [
    N('มันทุบรถเราพี่! ไปเร็ว!', { tone: 'shout', emotion: 'fear' }),
    L('ลุงบอกแล้วว่าอย่าจอด', { emotion: 'anger' }),
    T('ไปแล้ว ๆ ไฟติดแล้ว', { pause: 0.5 }),
  ],
  near2: [
    L('ใกล้ถึงศาลแล้ว เมียลุงรอกินข้าวอยู่'),
    T('ซ้ายหรือขวาวะนัท', { tone: 'whisper' }),
    N('ลุงแกหนาวจนฟันกระทบกันเลย', { tone: 'whisper' }),
  ],
  wrong2: [L('เฮ้ย ๆ ผิดแล้วน้อง ทางนี้ไม่มีบ้านใครอยู่', { emotion: 'surprise' }), T('ขอโทษครับลุง เดี๋ยวกลับรถ')],
  right2: [L('เออ ทางนี้แหละ ไฟบ้านลุงยังเปิดอยู่เลย', { emotion: 'smile' })],
  arrive2: [
    L('เอ้า สองร้อย ไม่ต้องทอน', { action: 'pay' }),
    T('ขอบคุณครับลุง'),
    L('คนที่ลุงอุ้มวันนั้นน่ะ มือกำแน่นเลย แกะไม่ออก', { pause: 0.7 }),
    N('กำอะไรไว้เหรอลุง'),
    L('ไม่ได้กำอะไร มือเปล่า... เหมือนจับใครไว้', { tone: 'whisper', pause: 1.2 }),
  ],
  after2: [
    N('สองร้อย! แบ่งกันคนละร้อยนะพี่', { emotion: 'smile' }),
    T('ลืมค่าน้ำมันไปหรือเปล่า'),
    N('โห พี่ต้น', { pause: 1.2 }),
    N('พี่ว่าเขาจับใครไว้'),
    T('ไม่รู้ อย่าไปคิดเลย', { pause: 1 }),
  ],

  // ------------------------------------------------ the garage, dark: the paper is already there
  empty2: [
    N('ไฟอู่ดับหมดเลย อากงไปไหนของแก'),
    T('แกคงนอนแล้วมั้ง'),
    N('พี่... กระดาษแผ่นใหม่อยู่บนตักผม', { emotion: 'fear', pause: 0.6 }),
    T('บนตักพี่ก็มี', { pause: 0.8 }),
    N('ใครเอามาวาง'),
    T('อ่านก่อน ค่อยถาม'),
  ],
  road3: [
    N('ข้อบนของพี่เขียนว่าอะไร'),
    T('เดี๋ยวอ่านให้ฟัง ขอดูทางก่อน', { pause: 0.8 }),
    N('แล้ว... ข้อล่างล่ะ', { pause: 0.6 }),
    T('ข้อไหน'),
    N('เปล่า ไม่มีอะไร', { pause: 1.6 }),
    T('เงียบทำไม'),
    N('คิดเรื่องเงินอยู่'),
    T('คิดนานจัง แค่ร้อยเดียว'),
    N('พี่หนาวไหม', { pause: 0.8 }),
    T('ไม่หนาว แกล่ะ'),
    N('ก็... ไม่หนาว', { pause: 1 }),
  ],
  // ------------------------------------------------ 3 พยาบาลรัตน์
  hail3: [L('แท็กซี่คะ!', { tone: 'shout' })],
  ask3: [
    L('ไปหอพักหลังโรงพยาบาลได้ไหมคะ'),
    T('ได้ครับ ขึ้นมาเลย'),
    L('ขอบคุณค่ะ รถเมล์หมดตั้งแต่สี่ทุ่มแล้ว', { emotion: 'smile' }),
  ],
  hi3_d: [L('คุณคนขับ ขยี้ตาบ่อยจังเลยนะคะ')],
  hi3_f: [L('น้องคนข้างหน้า คาดเข็มขัดด้วยนะคะ')],
  two3_d: [L('เพื่อนคุณดูเพลีย ๆ นะคะ ให้เขาจิบน้ำบ้าง', { pause: 0.4 })],
  two3_f: [L('คนขับเขาเหงื่อออกเยอะนะคะ ไหวหรือเปล่า', { pause: 0.4 })],
  shift3: [
    L('เพิ่งออกเวรค่ะ สิบสองชั่วโมง'),
    N('เหนื่อยแย่เลยนะพี่'),
    L('ชินแล้วค่ะ ที่ไม่ชินคือตอนต้องเขียนชื่อคน'),
    T('เขียนชื่อทำไมครับ'),
    L('คนที่ไม่ได้กลับบ้านค่ะ ต้องมีใครสักคนเขียนให้', { pause: 1 }),
  ],
  ask3name: [
    L('ว่าแต่... น้องที่นั่งข้างคุณ ชื่ออะไรคะ'),
    C([O('no', 'อย่ารู้เลยครับ', ''), O('mine', 'ผมชื่อต้นครับ', ''), O('nat', 'ชื่อนัทครับ', ''), SIL('')], {
      id: 'name', timeout: 9,
      branches: {
        no: [L('ดีแล้วค่ะ ชื่อคนอื่นอย่าบอกใครง่าย ๆ', { pause: 0.6 })],
        mine: [L('ไม่ได้ถามชื่อคุณค่ะ', { emotion: 'smile', pause: 0.6 })],
        nat: [L('นัท...', { pause: 1.2 }), L('ชื่อนี้คุ้นมือจังเลยค่ะ เหมือนเคยเขียน', { tone: 'whisper', pause: 0.8 })],
        silent: [L('ขอโทษค่ะ ติดนิสัยมาจากที่ทำงาน')],
      },
    }),
  ],
  song3: [L('เปิดเพลงก็ดีค่ะ จะได้ไม่ต้องคุยเรื่องชื่อ', { emotion: 'smile' })],
  book3: [
    L('หลายปีก่อนมีแท็กซี่ตกคูน้ำ รถยกพามาส่งคนเดียว'),
    L('ฉันก็เขียนไปชื่อเดียว'),
    N('ก็มาคนเดียวนี่ครับ'),
    L('แต่มีอีกคนนั่งอยู่หน้าห้องค่ะ ก้มหน้าอยู่อย่างนั้นถึงเช้า', { pause: 0.8 }),
    T('ญาติเขาหรือเปล่า'),
    L('ไม่มีใครเห็นเขาเดินเข้ามาเลยค่ะ', { tone: 'whisper', pause: 1 }),
  ],
  cup3: [
    N('แล้วพี่ได้คุยกับเขาไหม'),
    L('เอาน้ำไปให้แก้วหนึ่ง เขาถามว่าเพื่อนเป็นยังไงบ้าง'),
    T('พี่ตอบเขาว่าไง', { pause: 0.5 }),
    L('ฉันบอกว่า... รอหมอก่อนนะคะ', { pause: 1.1 }),
    L('พอเช้า เหลือแต่แก้วน้ำ ไม่ได้ดื่มเลยค่ะ', { emotion: 'sad', pause: 1.2 }),
  ],
  lock3: [
    L('เมื่อกี้... ล็อกประตูแล้วใช่ไหมคะ', { emotion: 'fear' }),
    T('ล็อกแล้วครับ', { pause: 0.4 }),
    N('มันปลดเองเหรอพี่', { emotion: 'fear' }),
  ],
  grip3: [N('กระจกผม! มันหมุนลงเอง!', { tone: 'shout', emotion: 'fear' })],
  ok3: [
    N('มือใครวะนั่น', { tone: 'whisper', emotion: 'fear', pause: 0.5 }),
    T('อย่าไปพูดถึงมัน', { tone: 'whisper' }),
    L('อย่าเพิ่งจอดนะคะ ขอร้องล่ะ', { emotion: 'fear', pause: 0.6 }),
  ],
  bad3: [
    L('ประตู! ปิดประตูค่ะ!', { tone: 'shout', emotion: 'fear' }),
    T('ปิดแล้ว ปิดแล้วครับ', { emotion: 'fear' }),
    N('รอยมือยังติดอยู่ตรงกระจกเลยพี่', { tone: 'whisper', emotion: 'fear', pause: 0.6 }),
  ],
  near3: [
    L('ถึงทางแยกแล้วเลือกให้ด้วยนะคะ ตาฉันจะปิดแล้ว'),
    N('แกหาวจนกระจกขุ่นไปหมดแล้วพี่', { tone: 'whisper' }),
    T('คนอะไรจะง่วงขนาดนั้น', { tone: 'whisper' }),
  ],
  wrong3: [L('ทางนี้ไม่มีไฟเลยนะคะ ไม่ใช่ทางนี้แน่ ๆ', { emotion: 'fear' }), N('ถอยก่อนเถอะพี่')],
  right3: [L('ค่ะ เห็นไฟหอพักแล้ว', { emotion: 'smile' })],
  arrive3: [
    L('นี่ค่ะ ค่ารถ', { action: 'pay' }),
    L('ถึงบ้านแล้วนอนให้เต็มอิ่มนะคะ', { emotion: 'smile', pause: 0.6 }),
  ],
  arrive3n: [L('ถ้านึกออกว่าเคยเขียนชื่อนั้นที่ไหน... ช่างเถอะค่ะ', { emotion: 'sad', pause: 1.2 })],
  after3: [
    N('คนที่นั่งรอหน้าห้องน่ะ เขารู้ตัวไหมวะพี่', { pause: 0.5 }),
    T('รู้อะไร'),
    N('รู้ว่าไม่ต้องรอแล้ว', { pause: 1.2 }),
    T('ขับรถอยู่ อย่าชวนคุยเรื่องนี้', { pause: 1 }),
  ],

  // ------------------------------------------------ the garage, second cup
  see3: [T('อากงออกมายืนอีกแล้ว'), N('คราวนี้แกไม่โบกนะ')],
  stop3: [
    K('ฝนหยุดแล้ว กินให้หมด เดี๋ยวเย็น', { pause: 0.4 }),
    T('อากงรู้จักแท็กซี่ที่ตกคูน้ำไหม'),
    K('เส้นนี้ตกกันบ่อย', { pause: 0.8 }),
    T('คันนั้นสีเดียวกับคันนี้เลยนะ'),
    K('สีนี้มันถูก', { pause: 0.9 }),
    N('อากงตอบไม่ตรงคำถามอีกแล้ว', { emotion: 'smile' }),
    K('เอาไป แผ่นนี้สั้น จำให้ได้ก็พอ', { action: 'giveItem' }),
  ],
  kong3_d: [K('อั๊วรินให้ตามที่เห็น ลื้อก็ดูแก้วเขาเอาเอง', { tone: 'whisper' })],
  kong3_f: [K('แก้วของคนขับน่ะ ลื้อมองดูหรือยัง', { tone: 'whisper' })],
  bye3: [K('ขับช้า ๆ ข้างหน้ามีเด็ก', { pause: 0.6 })],
  miss3: [N('เฮ้ยพี่ อากงยังยืนอยู่เลย'), T('จอดไม่ทันแล้ว'), N('แกวางกระดาษไว้บนคอนโซลแล้ว ตอนไหนวะ', { emotion: 'fear' })],

  road4: [
    N('เรื่องค่าข้าวที่พี่ติดผมไว้น่ะ'),
    T('ทำไม จะคิดดอกเหรอ'),
    N('เปล่า ไม่ต้องคืนแล้วก็ได้', { pause: 0.8 }),
    T('ได้ไง เช้านี้เลี้ยงคืนเลย สองจาน'),
    N('พี่สัญญาทีไรก็ลืมทุกที', { emotion: 'smile' }),
    T('คราวนี้ไม่ลืม', { pause: 1.2 }),
    N('พี่ต้น'),
    T('หืม'),
    N('เปล่า เรียกดูเฉย ๆ', { pause: 1 }),
  ],
  // ------------------------------------------------ 4 น้องข้าว
  hail4: [L('พี่คะ! พี่แท็กซี่!', { tone: 'shout' }), N('เฮ้ย เด็กที่ไหนมายืนตอนตีสอง', { emotion: 'surprise' })],
  ask4: [
    L('พี่เห็นพ่อหนูไหมคะ'),
    T('ไม่เห็นเลย บ้านหนูอยู่ไหน'),
    L('อยู่ที่พ่ออยู่ค่ะ'),
    N('รับไปก่อนเถอะพี่ ทิ้งไว้ไม่ได้หรอก', { tone: 'whisper' }),
    L('หนูตัวเปียกนะคะ เดี๋ยวเบาะเลอะ'),
  ],
  hi4_d: [L('สวัสดีค่ะพี่คนขับ')],
  hi4_f: [L('สวัสดีค่ะพี่คนนั่งหน้า')],
  too4_d: [L('สวัสดีค่ะพี่อีกคน พี่ก็รอคนอยู่เหมือนหนูเหรอคะ', { pause: 0.5 })],
  too4_f: [L('พี่คนขับก็รอคนอยู่เหมือนหนูเหรอคะ สวัสดีค่ะ', { pause: 0.5 })],
  wait4: [
    T('หนูชื่ออะไร'),
    L('ชื่อข้าวค่ะ พ่อบอกว่ากินข้าวเยอะ ๆ จะได้โต', { emotion: 'smile' }),
    N('แล้วโตหรือยัง'),
    L('ยังไม่โตสักทีเลยค่ะ', { pause: 1 }),
    C([O('long', 'รอพ่อนานหรือยัง', ''), O('cold', 'หนาวไหม', ''), SIL('')], {
      id: 'khao', timeout: 9,
      branches: {
        long: [L('ไม่รู้ค่ะ นาฬิกาหนูน้ำเข้า', { pause: 0.8 })],
        cold: [L('ตอนแรกหนาวค่ะ ตอนนี้ไม่แล้ว', { pause: 0.8 })],
        silent: [L('พี่ไม่ต้องกลัวนะ หนูไม่ดื้อ', { pause: 0.8 })],
      },
    }),
  ],
  saw4: [
    L('หนูเคยเห็นรถคันนี้ค่ะ'),
    N('คันนี้เลยเหรอ'),
    L('วิ่งข้ามสะพานไปช้า ๆ ไฟดับหมดเลย'),
    L('หนูโบกมือให้ พี่ในรถก็หันมา'),
    T('เขาโบกตอบไหม'),
    L('โบกคนเดียวค่ะ อีกคนนั่งเฉย ๆ', { pause: 0.8 }),
    N('คนไหนโบก', { pause: 0.4 }),
    L('มันมืดค่ะ หนูเห็นแต่มือ', { pause: 1.2 }),
  ],
  ask4count: [
    L('พ่อบอกว่าถ้ารอนาน ๆ ให้นับหนึ่งถึงสิบ'),
    L('แต่ต้องนับด้วยกันนะคะ ขาดไม่ได้', { pause: 0.5 }),
  ],
  count4: [
    L('หนึ่ง... สอง...', { tone: 'sing' }),
    L('สาม... สี่...', { tone: 'sing' }),
    L('ห้า... หก...', { tone: 'sing' }),
    L('เจ็ด... แปด...', { tone: 'sing' }),
    L('เก้า... สิบ', { tone: 'sing' }),
  ],
  ok4: [L('ครบแล้ว ไม่มีใครหลุดเลย', { emotion: 'smile' }), N('เก่งมาก', { pause: 0.6 })],
  bad4: [L('ขาดไปแล้ว...', { emotion: 'sad', pause: 0.8 }), L('พอนับขาด พ่อก็ไม่มา', { tone: 'whisper', emotion: 'sad', pause: 0.8 })],
  drowsy4: [
    L('พ่อชอบฮัมเพลงนี้ให้หนูหลับ', { tone: 'whisper' }),
    N('พี่... ตาพี่จะปิดอยู่แล้วนะ', { emotion: 'fear' }),
    T('ไม่ได้... หลับ', { tone: 'whisper', pause: 0.3 }),
  ],
  ok4b: [T('ตื่นแล้ว ๆ'), N('ผมใจหายหมดเลยรู้ไหม', { emotion: 'fear' })],
  bad4b: [N('พี่ต้น! ราวเหล็ก!', { tone: 'shout', emotion: 'fear' }), T('โทษที... โทษทีนัท', { emotion: 'fear', pause: 0.6 })],
  slept4: [L('พี่คนนั้นก็หลับแบบนี้แหละค่ะ', { tone: 'whisper', pause: 1.4 })],
  near4: [
    L('ข้างหน้ามีสองทาง พ่อหนูไปทางไหนคะ'),
    T('เบาะหลังเปียกหมดเลยไหม', { tone: 'whisper' }),
    N('เปียก... แต่กระจกฝั่งน้องใสแจ๋วเลยพี่', { tone: 'whisper', pause: 0.4 }),
  ],
  wrong4: [L('พ่อไม่อยู่ทางนี้ค่ะ ไฟมันสว่างเกินไป', { emotion: 'sad' }), T('โอเค ๆ พี่กลับรถก่อนนะ')],
  right4: [L('ไฟฉายพ่อ! นั่นไงคะ!', { emotion: 'smile' })],
  arrive4: [
    L('ขอบคุณนะคะพี่', { action: 'wai' }),
    L('ถ้าหนูโบกมือ พี่โบกตอบด้วยนะ ทั้งสองคนเลย', { emotion: 'smile', pause: 0.6 }),
  ],
  after4: [
    N('เมื่อกี้พี่โบกไหม', { pause: 0.4 }),
    T('โบก'),
    N('ผมก็โบก', { pause: 1.4 }),
    T('เออ', { pause: 1 }),
  ],

  // ------------------------------------------------ the garage, last sheet
  see4: [N('อากงดับบุหรี่แล้ว แกไม่เคยดับนะ')],
  stop4: [
    K('เหลืออีกคนเดียว'),
    N('แล้วชาล่ะอากง'),
    K('หมดแล้ว', { pause: 0.9 }),
    K('คืนนี้สองแผ่นเขียนเหมือนกัน ไม่ต้องอ่านให้กันฟัง', { action: 'giveItem', pause: 0.6 }),
    T('เขาเป็นใครครับ'),
    K('ถามเขาสิ แต่เขาชอบถามมากกว่า', { pause: 1 }),
  ],
  miss4: [N('อากงไม่มองเราเลยพี่'), T('กระดาษมาแล้ว อยู่ที่บังแดด', { pause: 0.5 })],
  road5: [
    T('เช้าแล้วแกจะไปไหนต่อ'),
    N('ไม่รู้ นั่งรถเล่นกับพี่มั้ง'),
    T('นั่งมาทั้งคืนแล้วเนี่ยนะ'),
    N('ก็มันไม่เบื่อนี่', { pause: 1 }),
    T('พูดอะไรของแก'),
    N('พูดไปงั้นแหละ', { emotion: 'smile', pause: 1 }),
  ],
  // ------------------------------------------------ 5 คนขับคนนั้น
  hail5: [N('มีคนยืนอยู่ตรงนั้น ไม่โบกด้วย', { tone: 'whisper' }), T('ในกระดาษก็ไม่ได้ห้ามรับ', { tone: 'whisper' })],
  ask5: [
    T('ไปไหนครับพี่'),
    L('ขับไปเถอะ เดี๋ยวก็ถึง', { pause: 0.8 }),
  ],
  shirt5_d: [N('พี่... เขาใส่เสื้อเหมือนพี่เลย', { tone: 'whisper', emotion: 'fear', pause: 0.4 })],
  shirt5_f: [T('นัท... เสื้อเขาเหมือนของแกเลย', { tone: 'whisper', emotion: 'fear', pause: 0.4 })],
  curve5: [
    L('โค้งนี้ไม่ได้อันตรายหรอก', { pause: 0.5 }),
    T('แต่คนตกกันเยอะนะครับ'),
    L('เขาคุยกันเพลิน', { pause: 1.2 }),
  ],
  still5_d: [L('คนข้างคุณ... ยังอยู่ไหม', { tone: 'whisper', pause: 1 })],
  still5_f: [L('คนข้างคุณน่ะ... ยังอยู่หรือเปล่า', { tone: 'whisper', pause: 1 })],
  mid5: [
    N('พี่เคยขับแท็กซี่เหรอ'),
    L('เคย คันหนึ่ง'),
    N('แล้วเลิกทำไมล่ะ'),
    L('ไม่ได้เลิก', { pause: 1.4 }),
  ],
  also5: [
    L('คืนนั้นผมถามเขามาทั้งทาง', { pause: 0.4 }),
    L('ผมถามเอง แล้วก็ตอบเอง', { pause: 1.2 }),
  ],
  self5: [L('ดีแล้ว', { pause: 0.8 }), L('อย่าตอบแทนเขา', { tone: 'whisper', pause: 1 })],
  told5: [L('ตอบแทนกันอีกแล้ว', { emotion: 'sad', pause: 0.8 }), L('คืนนั้นก็แบบนี้', { tone: 'whisper', pause: 1 })],
  hush5: [L('เงียบ... เงียบแบบนี้แหละ', { tone: 'whisper', pause: 1.2 })],
  radio5: [N('วิทยุมันเปิดเอง!', { tone: 'shout', emotion: 'fear' }), T('จับพระไว้!', { tone: 'shout' })],
  gone5: [
    N('พี่... ข้างหลังไม่มีคนแล้ว', { tone: 'whisper', emotion: 'fear', pause: 0.8 }),
    T('ประตูยังไม่ได้เปิดเลย', { pause: 1 }),
    N('เขาถามอะไรพี่หรือเปล่า', { pause: 0.8 }),
    T('แล้วแกล่ะ', { pause: 1.2 }),
    N('...เปล่า', { pause: 1 }),
  ],
  cold5: [T('มือชาไปหมดเลย', { emotion: 'fear', pause: 0.5 })],

  // ------------------------------------------------ the last stretch: nobody in the back
  road6: [
    T('ทางแยกหายไปไหนวะ'),
    N('ช่างมันเถอะ ไม่มีใครรอเราแล้ว', { pause: 1.4 }),
    N('จำวันไปทะเลได้ไหม ที่รถเสียกลางทาง'),
    T('จำได้ แกเข็น พี่จับพวงมาลัย'),
    N('เข็นตั้งสองกิโล พี่ไม่ลงมาช่วยสักนิด', { emotion: 'smile' }),
    T('ก็ต้องมีคนบังคับรถ'),
    N('ผมไม่ได้โกรธนะ', { pause: 1.2 }),
    T('เรื่องเข็นรถเนี่ยนะ'),
    N('ทุกเรื่องแหละ', { pause: 1.8 }),
    T('นัท...'),
    N('ฮึ'),
    T('ข้อล่างสุดในกระดาษแกน่ะ', { pause: 0.8 }),
    N('อย่าอ่านเลยพี่', { pause: 1.4 }),
    T('เออ ไม่อ่าน', { pause: 1.4 }),
  ],
  fork6: [T('ถึงแล้ว', { pause: 0.6 }), N('รอบนี้ไม่มีคนนั่งหลังนะ', { pause: 0.8 })],
  chosen6: [T('เลือกแล้วใช่ไหม', { tone: 'whisper' }), N('อือ', { tone: 'whisper', pause: 0.8 })],

  // ------------------------------------------------ endings
  // both alive, both chose right: morning at the garage
  dawnA: [
    N('เช้าแล้วพี่', { pause: 0.8 }),
    T('เออ เช้าจริง ๆ ด้วย', { pause: 0.8 }),
    N('ในกระดาษผมน่ะ มันเขียนว่า...'),
    T('ของพี่ก็เขียนเหมือนกัน', { pause: 1.2 }),
  ],
  dawnB: [
    N('ผมแอบดูพี่ทั้งคืนเลย', { pause: 0.5 }),
    T('พี่ก็ดูแก', { pause: 1.2 }),
    T('ไปกินข้าวกัน สองจาน'),
    N('พี่เลี้ยงนะ', { emotion: 'smile' }),
    T('เออ บอกแล้วว่าไม่ลืม', { emotion: 'smile', pause: 1 }),
  ],
  // both dead, both chose right: they get out together
  gateA: [
    N('พี่เลือกซ้ายให้ผม', { pause: 0.6 }),
    T('แกก็เหมือนกัน', { pause: 1.2 }),
    N('รู้ตั้งแต่ตอนไหน'),
    T('ตั้งแต่กาแฟเย็นแล้วไม่มีใครบ่น', { pause: 1.2 }),
  ],
  gateB: [
    N('ผมไม่อยากลงก่อน เลยไม่ได้บอก'),
    T('เหมือนกันแหละ', { pause: 1 }),
    N('งั้นลงพร้อมกันนะพี่'),
    T('อือ ไปพร้อมกัน', { pause: 1 }),
  ],
  // the friend is dead and gets out; the driver goes on
  leaveF: [
    N('พี่เลือกถูกแล้ว', { pause: 0.8 }),
    T('ไม่ได้อยากเลือกถูก', { emotion: 'sad', pause: 1.2 }),
    N('ผมลงตรงนี้แหละ'),
    T('ค่าข้าวพี่ยังไม่ได้คืนเลยนะ', { emotion: 'sad', pause: 0.8 }),
    N('ก็บอกแล้วไง ว่าไม่ต้อง', { emotion: 'smile', pause: 1 }),
  ],
  goneF: [T('เดินดี ๆ นะ ทางมันมืด', { tone: 'whisper', emotion: 'sad', pause: 1 })],
  aloneF: [T('สองจานนะ... เดี๋ยวสั่งให้', { tone: 'whisper', emotion: 'sad', pause: 1.6 })],
  // the driver is dead and gets out; the friend goes on
  leaveD: [
    T('แกเลือกถูกแล้ว', { pause: 0.8 }),
    N('พี่ ผมขับรถไม่เก่งนะ', { emotion: 'sad', pause: 1 }),
    T('เก่งสิ พี่สอนเอง'),
    N('ผมทำดับทุกทีเลย', { emotion: 'sad' }),
    T('ดับก็สตาร์ตใหม่', { emotion: 'smile', pause: 1.2 }),
  ],
  goneD: [N('พี่ต้น... อย่าเพิ่งไปไกลนะ', { tone: 'whisper', emotion: 'sad', pause: 1 })],
  aloneD: [N('ช้า ๆ... ค่อย ๆ เหยียบ... แบบนี้ใช่ไหมพี่', { tone: 'whisper', emotion: 'sad', pause: 1.6 })],
  // somebody chose wrong: the garage again
  againA: [
    N('เดี๋ยว... ทำไมกลับมาอยู่ที่อู่', { emotion: 'fear', pause: 0.5 }),
    K('อ้าว กลับมากันแล้วเหรอ', { pause: 0.8 }),
    T('เราอยู่ตรงทางแยกเมื่อกี้นี้เอง', { emotion: 'fear' }),
    K('เลือกให้กันทั้งที ดูกันให้ดีก่อนสิ', { pause: 1 }),
  ],
  againB: [
    K('เอ้า แผ่นใหม่', { action: 'giveItem', pause: 0.8 }),
    N('ข้อล่างยังเขียนเหมือนเดิมเลยอากง', { pause: 0.8 }),
    K('คืนพรุ่งนี้ มาใหม่นะ', { pause: 1.4 }),
  ],
  // a choice was left empty: the road simply goes on
  onA: [
    N('ไม่เลือกก็ได้มั้งพี่', { pause: 0.8 }),
    T('เออ ขับไปเรื่อย ๆ ก่อน', { pause: 1 }),
    N('ข้างหน้าไม่เห็นถนนแล้วนะ'),
    T('ก็ยังขับได้อยู่', { pause: 1 }),
  ],
  onB: [
    N('สรุปคืนนี้เราได้เท่าไหร่นะ'),
    T('หักค่าชาแล้ว ก็คนละร้อยกว่า', { emotion: 'smile' }),
    N('พอค่าข้าวสองจานพอดี', { emotion: 'smile', pause: 1.6 }),
    N('พี่...'),
    T('ยังอยู่', { pause: 1.4 }),
    N('อือ ถามดูเฉย ๆ', { pause: 1.4 }),
  ],

  // ------------------------------------------------ whenever
  back: [N('เมื่อกี้ผมวูบไปแป๊บหนึ่ง'), T('เออ เงียบไปเลย')], // the friend's line dropped and he is back
  passed: [N('เลยแล้วพี่ เขายังยืนอยู่ตรงนั้น')],
  fold: [T('ถนนมันวนกลับมาเอง', { tone: 'whisper' })],
  still1: [N('จอดทำไมพี่ ไปต่อเถอะ')],
  still2: [N('อย่าจอดนานนะ ผมไม่ชอบตรงนี้', { tone: 'whisper' })],
  still3: [T('ขอหายใจแป๊บ'), N('แป๊บเดียวนะพี่')],
  longer: [N('ตรงนี้ผ่านมาแล้วนี่พี่', { tone: 'whisper' }), T('ถนนมันยาวขึ้น', { tone: 'whisper' })],
};

// ---------------------------------------------------------------- what the two do at the same moment, and what each chooses unseen
export const BOTHS = {
  lights: { driver: { th: 'เหยียบไว้ อย่าจอด', action: 'throttle', do: 'wheel' }, friend: { th: 'ส่องไฟฉายไปข้างหน้า', action: 'headlights', do: 'torch' }, hold: 5, time: 15, dread: 0.6 },
  doors: { driver: { th: 'กดล็อกประตูไว้', action: 'doorLock', do: 'lock' }, friend: { th: 'ดันกระจกขึ้น', action: 'window', do: 'window' }, hold: 4, time: 13, dread: 0.7 },
  doorsNamed: { driver: { th: 'กดล็อกประตูไว้', action: 'doorLock', do: 'lock' }, friend: { th: 'ดันกระจกขึ้น', action: 'window', do: 'window' }, hold: 5, time: 11, dread: 0.8 },
  count: { driver: { th: 'อย่าแตะเบรก', action: 'throttle', do: 'wheel' }, friend: { th: 'นับตามเบา ๆ', action: 'interact' }, hold: 7, time: 17, dread: 0.35 },
  amulet: { driver: { th: 'จับพระไว้', action: 'amulet', do: 'amulet' }, friend: { th: 'จับพระไว้', action: 'amulet', do: 'amulet' }, hold: 7, time: 19, dread: 0.8 },
  amuletLong: { driver: { th: 'จับพระไว้ อย่าปล่อย', action: 'amulet', do: 'amulet' }, friend: { th: 'จับพระไว้ อย่าปล่อย', action: 'amulet', do: 'amulet' }, hold: 9, time: 18, dread: 0.9 },
};
export const PICKS = {
  answer: { th: 'คนข้าง ๆ ยังอยู่ไหม', options: [{ key: 'self', th: 'ถามเขาเองสิ' }, { key: 'yes', th: 'อยู่' }, { key: 'no', th: 'ไม่อยู่แล้ว' }], secs: 14 },
  fork: { th: 'จะส่งคนข้าง ๆ ไปทางไหน', options: [{ key: 'left', th: 'ซ้าย' }, { key: 'right', th: 'ขวา' }], secs: 20 },
};

/** Every line of the chapter by number (branches included). */
export const LINES = [];
const walk = (lines) => {
  for (const l of lines) {
    l.id = LINES.push(l) - 1;
    for (const b of Object.values(l.choice?.branches || {})) walk(b);
  }
};
for (const b of Object.values(BLOCKS)) walk(b);
