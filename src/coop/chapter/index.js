// บท "กะคู่": the people, the two halves of Ah Kong's paper and the lines of ride 1.
// Every line has a number (LINES): the driver's game sends numbers, the friend's game says its own copy.
import { P, Y, S, O, SIL, C } from '../../game/data/lines.js';

const N = (th, x) => S('nat', th, '', x); // นัท speaks
const T = (th, x) => Y(th, '', x); // ต้น speaks
const L = (th, x) => P(th, '', x); // the customer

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
};

// ---------------------------------------------------------------- the paper, torn in two
const half = (a, b) => ({
  rules: [{ id: 'c1', th: a, en: '' }, { id: 'c2', th: b, en: '' }, { id: 'c3', th: 'คนที่นั่งข้างลื้อ ตายไปแล้ว อย่าให้รู้ตัว', en: '' }],
  annotations: {}, revealed: [], seed: 7,
  paper: { title: { th: 'กฎกะคู่' }, subtitle: { th: 'คนละครึ่งแผ่น' }, footer: { th: 'อากง' } },
});
export const PAPERS = {
  host: half('เด็กรถห้ามมองกระจก', 'คนเป็น ส่งทางขวา'),
  guest: half('คนขับห้ามหันหลัง', 'คนตาย ส่งทางซ้าย'),
};

// ---------------------------------------------------------------- ride 1
export const RIDE = {
  id: 'lamiat', characterId: 'lamiat', identity: 'ghost', fork: 'left',
  seat: 'rearRight', // the friend can see her by turning round; the driver only has the mirror
  pickup: 'sala1',
  clues: { reflection: 'none', shadow: false, breathFog: false, weightKg: 0, meter: 'normal', radioStatic: 0.25, blinks: false, feetFloat: false },
};

export const BLOCKS = {
  // leaving the garage
  start: [
    N('พี่ต้น อากงฉีกกระดาษให้ผมแค่ครึ่งเดียว อีกครึ่งอยู่กับพี่ใช่ไหม'),
    T('เออ แบ่งกันคนละครึ่ง'),
    N('ค่าแรงคนละครึ่งด้วยหรือเปล่าเนี่ย', { emotion: 'smile' }),
    T('อย่าไปถามแก เดี๋ยวแกหารจริง', { pause: 0.9 }),
    N('ของผมมีสองข้อ ของพี่ล่ะ'),
    T('เอ่อ... สองข้อเหมือนกัน', { pause: 0.7 }),
    N('งั้นอ่านให้กันฟังนะพี่ จะได้ไม่พลาด'),
  ],
  hail: [L('แท็กซี่จ้ะ แวะรับป้าหน่อย', { tone: 'shout' })],
  ask: [
    L('ไปตลาดเก่าไหมลูก', { action: 'wave' }),
    T('ไปครับป้า ขึ้นมาเลย'),
    L('ป้าขอนั่งข้างหลังนะ', { emotion: 'smile' }),
  ],
  greet: [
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
  // what she knows of the taxi with two people in it
  two: [
    L('เมื่อก่อนมีแท็กซี่คันหนึ่ง แวะซื้อกาแฟป้าทุกคืน'),
    L('มากันสองคนแบบนี้แหละ ซื้อสองถุงทุกที'),
    T('แล้วเดี๋ยวนี้ล่ะครับ'),
    L('ไม่มาแล้วลูก', { emotion: 'sad', pause: 1 }),
  ],
  last: [
    L('คืนสุดท้ายก็ซื้อสองถุงเหมือนเดิม'),
    L('แต่คืนนั้นคนหนึ่งไม่พูดสักคำ อีกคนพูดอยู่คนเดียว'),
    N('ทะเลาะกันมั้งป้า'),
    L('ป้าก็คิดแบบนั้น', { pause: 1 }),
  ],
  morning: [
    L('พอเช้า ป้าเจอถุงกาแฟวางอยู่ข้างทาง'),
    L('ถุงหนึ่งกินหมด อีกถุงยังไม่ได้แกะเลย', { pause: 0.8 }),
    T('แล้วรถล่ะครับ'),
    L('ไม่มีรถ มีแต่ถุงกาแฟ', { tone: 'whisper', pause: 1.2 }),
  ],
  // before the fork: she never says what she is; they have to compare what each of them sees
  near: [
    L('ใกล้ถึงศาลแล้ว ตลาดป้าอยู่ทางไหนนะ'),
    L('ป้าไม่ได้กลับตั้งแต่ไฟไหม้ ลืมไปหมดแล้ว', { emotion: 'sad' }),
    T('นัท ซ้ายหรือขวา'),
    N('หันไปดูป้าแล้ว พี่ลองดูในกระจกสิ', { tone: 'whisper' }),
  ],
  wrong: [
    L('ไม่ใช่ทางนี้ลูก ทางนี้มีแต่บ้านคน', { emotion: 'sad' }),
    N('กลับรถก่อนพี่', { tone: 'whisper' }),
  ],
  right: [L('เออ ใช่ ได้กลิ่นกาแฟแล้ว', { emotion: 'smile' })],
  arrive: [
    L('ถึงแล้ว ขอบใจนะลูก', { emotion: 'smile' }),
    L('ป้าไม่มีเงินติดตัว เอากาแฟไปสองถุงแล้วกัน'),
    L('กินให้หมดทั้งสองถุงนะ อย่าให้เหลือถุงหนึ่ง', { tone: 'whisper', pause: 1 }),
  ],
  after: [
    N('พี่... กาแฟยังอุ่นอยู่เลย', { emotion: 'fear', pause: 0.8 }),
    T('กินไหม'),
    N('พี่กินก่อนสิ', { pause: 1.2 }),
    T('ยังไม่หิว', { pause: 1 }),
  ],
  // asides
  turned: [L('มองทางสิลูก ป้าไม่หนีไปไหนหรอก')], // the driver looked round
  mirror: [L('อย่าไปมองกระจกเลยลูก', { tone: 'whisper' })], // the friend looked in the mirror
  back: [N('เมื่อกี้ผมวูบไปแป๊บหนึ่ง'), T('เออ เงียบไปเลย')], // the friend's line dropped and he is back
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
