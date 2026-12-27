// Short lines for money, fuel and the garage shop ({ who, th, en }).
const K = (th, en) => ({ who: 'ahKong', th, en });
const T = (th, en) => ({ who: 'player', th, en, tone: 'thought' });

export const SHOP = {
  open: [K('ของอยู่บนชั้น หยิบเอาเลย… เงินวางไว้บนโต๊ะ', 'It is all on the shelf. Take what you need… money on the table.')],
  paid: [
    [K('อือ… พอดี', 'Mm… that is right.')],
    [K('วางไว้นั่นแหละ อั๊วเชื่อใจลื้อ', 'Just leave it there. I trust you.')],
    [K('ลื้ออย่าทำของอั๊วหกล่ะ', 'And do not spill any of it.')],
  ],
  credit: [
    [K('ไม่มีเงินอีกแล้วเรอะ… เอาไปก่อน อั๊วจดไว้แล้ว', 'Broke again, are you… Take it. I have written it down.')],
    [K('สมุดอั๊วจะเต็มเพราะลื้อคนเดียวนี่แหละ', 'You alone are going to fill my credit book.')],
  ],
  debtPaid: [K('เออ ขีดชื่อลื้อออกให้แล้ว', 'All right. I have crossed your name out.')],
  debtPart: [K('ยังไม่หมดนะ อั๊วจำได้', 'That is not all of it. I remember.')],
  refuse: [
    K('เอาแบงก์ใบนั้นออกไป… อั๊วไม่รับ', 'Take that note away… I will not touch it.'),
    K('มันไม่ใช่เงินของคนเป็น ลื้อเอาไปเผาในถัง หรือฝากศาลไว้ซะ', 'That is not a living man’s money. Burn it in the bin, or leave it at a shrine.'),
  ],
  smells: [K('กระเป๋าตังค์ลื้อเหม็นดินเปียก… ไปเผาซะก่อนออกรถ', 'Your wallet smells of wet earth… Burn it before you drive off.')],
  burnt: [K('อย่ามองควันมัน', 'Do not look at the smoke.')],
  oil: [K('น้ำมันเครื่องแห้งอย่างนี้ ลื้อฟังเสียงมันไม่ออกเรอะ', 'The oil is that low and you could not hear it?')],
  repair: [K('ไปนั่งก่อน เดี๋ยวอั๊วเคาะให้', 'Go and sit down. I will knock it straight.')],
  repaired: [K('วิ่งได้แล้ว… สวยน่ะ อย่าหวัง', 'It will run now… Pretty it is not.')],
};

export const ROAD = {
  low: [T('น้ำมันจะหมดแล้ว… ต้องแวะอู่อากง', 'Nearly out of petrol… I have to stop at Ah Kong’s.')],
  oil: [T('ไฟน้ำมันเครื่องขึ้น…', 'The oil light is on…')],
  temp: [T('ความร้อนขึ้น… น้ำในหม้อน้ำคงแห้ง', 'It is running hot… the radiator must be dry.')],
  sputter: [T('อย่าเพิ่งดับนะ… อย่าดับตรงนี้', 'Do not die on me… not here.')],
  dry: [T('น้ำมันหมด… กลางป่าเนี่ยนะ', 'Out of petrol… out here, of all places.')],
  spare: { th: 'เอาถังสำรองท้ายรถ', en: 'The spare can in the boot' },
  call: { th: 'วอหาอากง', en: 'Radio Ah Kong' },
  spareDone: [T('เหลือแค่ถังเดียว หมดนี่ก็ไม่มีแล้ว', 'That was the only can. There is no more after this.')],
  called: [K('ดึกป่านนี้… เออ รออยู่ในรถนั่นแหละ ล็อกประตูไว้', 'At this hour… Fine. Stay in the car and lock the doors.')],
  calledDone: [K('สิบลิตร อั๊วจดไว้แล้วนะ… แล้วอย่าจอดแถวนี้อีก', 'Ten litres, and I have written it down… And never stop around here again.')],
};

export const MONEY = {
  noMark: [T('ไม่มีลายน้ำ…', 'There is no watermark…')],
  cold: [T('แบงก์ใบนี้เย็นเฉียบ… ชื้นด้วย', 'This note is ice cold… and damp.')],
  turned: {
    joss: [T('นี่มัน… กระดาษเงินกระดาษทอง', 'This is… joss paper.')],
    leaf: [T('ใบไม้… เมื่อกี้ยังเป็นแบงก์อยู่เลย', 'A leaf… A moment ago it was a banknote.')],
    bloody: [T('เลือด… เปื้อนมือมาด้วย', 'Blood… It is on my fingers too.')],
    slip: [T('ใบสั่งยา… ปี ๒๕๒๘', 'A prescription… from 1985.')],
  },
  oneMore: [T('นับอีกที… ทำไมเกินมาใบนึง', 'Count again… Why is there one too many?')],
  smell: [
    [T('กลิ่นดินเปียก… มาจากกระเป๋ากางเกงเรา', 'A smell of wet earth… from my own pocket.')],
    [T('กลิ่นธูป… ในรถไม่มีใครจุดนี่', 'Incense… Nobody has lit any in here.')],
  ],
  atShrine: [{ who: 'player', th: 'ผมคืนให้ครับ… ไม่ใช่ของผม', en: 'I am giving it back… It was never mine.' }],
  light: [T('มืดไป มองไม่เห็นลายน้ำ… เปิดไฟในรถก่อน', 'Too dark to see the watermark… The cabin light first.')],
};
