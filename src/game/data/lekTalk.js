// Auntie Lek of the all-night congee shop, 63: she has fed every night driver on this road and forgets none of them.
//   GREET   when she is awake as he comes (what she is doing at the pot)
//   WAKE    he wakes her again, by visit · ORDER  what she asks him from the second visit on
//   TALK    short talks, one each time he asks, another one first every night, none twice in a night
//   REST    he puts his head on his arms: { before, wake }, by night
// Used by src/game/congee. Lines: SCHEMA.md.
const L = (th, en, x = {}) => ({ who: 'auntieLek', th, en, ...x });
const Y = (th, en, x = {}) => ({ who: 'player', th, en, ...x });
const ask = (id, line, options, branches) => [line, { who: 'player', th: '', en: '', tone: 'thought', choice: { id: 'lek.' + id, options: [...options.map(([key, th, en]) => ({ key, th, en })), { key: 'silent', th: '…', en: '(say nothing)' }], defaultKey: 'silent', timeout: 9, branches } }];

export const GREET = [
  [L('อ้าว มาแล้วเหรอ ป้าเพิ่งเติมน้ำหม้อพอดี', "Oh, there you are. I've only just topped up the pot.")],
  [L('เสียงรถอากงมาแต่ไกลเลย ท่อมันดังไม่เหมือนใคร', "I heard Ah Kong's car from far off. No other exhaust sounds like that.")],
  [L('นั่งเลยลูก วันนี้ป้าหลับไม่ลง… ลมมันแปลก ๆ', "Sit down, dear. I couldn't sleep tonight... the wind's odd.")],
  [L('ป้าว่าแล้วว่าต้องมา ช้อนมันตกเมื่อกี้', 'I knew someone was coming. I dropped a spoon just now.')],
];

export const WAKE = [
  [L('รู้แล้ว ๆ ได้ยินเสียงรถแล้ว', "I know, I know. I heard the car.")],
  [L('ฝันถึงลูกค้าอยู่พอดี… แต่คนนั้นไม่มีหน้า', 'I was just dreaming of a customer... only that one had no face.')],
  [L('อือ… ป้าไม่ได้หลับ แค่พักตา', "Mm... I wasn't asleep. Only resting my eyes.")],
  [L('อย่าสะกิดแรงสิลูก แก่แล้ว ตกใจง่าย', "Don't poke so hard, dear. I'm old, I startle easily.")],
];

export const ORDER = [
  L('เหมือนเดิมไหมลูก', 'The usual, dear?'),
  L('คืนนี้กินอะไรดี', "What'll it be tonight?"),
  L('หิวมาเลยล่ะสิ เอาอะไร', 'Hungry, are you? What can I get you?'),
];

export const TALK = [
  ask('first', L('คนขับคนก่อน ๆ นั่งตรงนั้นทุกคนเลยนะ เก้าอี้ตัวเดียวกัน', 'All the drivers before you sat right there, you know. Same stool.'),
    [['where', 'แล้วเขาไปไหนกันหมดครับ', 'Where did they all go?'], ['many', 'มีมากี่คนแล้วครับ', 'How many were there?']], {
      where: [L('ก็… ไม่ได้มากินอีกน่ะ', 'Well... they stopped coming to eat.', { pause: 0.8 })],
      many: [L('ป้านับชามนะ ไม่ได้นับคน', 'I count bowls, dear, not people.')],
      silent: [L('กินเถอะ ๆ', 'Eat, eat.')],
    }),
  [L('หม้อใบนี้ไม่เคยดับไฟเลย ตั้งแต่แม่ป้ายังอยู่', "The fire under this pot hasn't gone out since my mother's day."), L('ถ้าดับเมื่อไหร่ แม่ว่าให้รีบกลับบ้าน', 'If it ever does, she said, go home at once.', { tone: 'whisper' })],
  ask('why', L('แล้วเรา ทำไมไม่ไปขับในเมืองล่ะ คนเยอะกว่าตั้งแยะ', "Why don't you drive in the city? Far more people there."),
    [['known', 'ที่นี่ผมรู้จักทางครับ', 'I know the roads here.'], ['run', 'หนีมาครับ', "I'm running away."]], {
      known: [L('รู้จักทาง… กับทางรู้จักเรา ไม่เหมือนกันนะลูก', "You knowing the road, and the road knowing you... not the same thing, dear.")],
      run: [L('หนีมาทางนี้เนี่ยนะ… โถ ลูกเอ๊ย', 'And you ran this way? ...Oh, you poor thing.', { emotion: 'sad' })],
      silent: [L('ไม่บอกก็ได้ ป้าถามไปงั้นแหละ', "You needn't say. I only ask to hear someone talk.")],
    }),
  [L('เมื่อหัวค่ำมีรถทัวร์มาจอด คนลงมายืนเต็มเลย', 'A coach stopped here this evening. They all got out and just stood there.'), L('ไม่มีใครสั่งอะไรสักคน… แล้วก็ขึ้นรถกลับไป', 'Not one of them ordered a thing... then they got back in.', { tone: 'whisper' })],
  [L('หมาป้าหายไปสามวันแล้ว ปกติมันเฝ้าร้านให้', "My dog's been gone three days. He minds the shop for me."), Y('เดี๋ยวผมดูให้ครับ ถ้าเจอข้างทาง', "I'll keep an eye out on the road."), L('ถ้ามันนั่งอยู่เฉย ๆ ไม่กระดิกหาง… อย่าเรียกมันนะ', "If it just sits there and doesn't wag... don't call it.", { tone: 'whisper' })],
  ask('kong', L('อากงน่ะ เมื่อก่อนมากินทุกคืน เดี๋ยวนี้ให้คนขับมาแทน', 'Ah Kong used to eat here every night. Now he sends his drivers.'),
    [['old', 'แกอายุเท่าไหร่แล้วครับ', 'How old is he?'], ['sick', 'แกไม่สบายเหรอครับ', 'Is he unwell?']], {
      old: [L('ตอนป้าเจ็ดขวบ แกก็หน้าตาแบบนี้แล้วล่ะ', 'When I was seven he looked exactly as he does now.', { pause: 0.8 })],
      sick: [L('เปล่า… แกว่าโจ๊กมันไม่มีรสแล้ว', "No... he says congee doesn't taste of anything any more.")],
      silent: [L('แกปากร้าย แต่ใจดีนะ', "Sharp tongue, soft heart, that one.")],
    }),
  [L('พ่อเราน่ะ กินเสร็จแล้วล้างชามให้ป้าทุกที', 'Your dad always washed his own bowl when he was done.', { emotion: 'smile' }), L('ป้าบอกไม่ต้อง ก็ไม่ฟัง… ดื้อ', "I'd tell him not to. Never listened... stubborn.")],
  [L('ขาโต๊ะตัวนั้นมันไม่เท่ากัน พ่อเราเอาฝาขวดมารองไว้ให้', "That table's got one short leg. Your dad put a bottle cap under it."), L('ยังอยู่เลยนะ ลองก้มดูสิ', "It's still there. Have a look.", { emotion: 'smile' })],
  ask('scared', L('เห็นอะไรมาหรือเปล่าลูก หน้าซีดเชียว', "Did you see something, dear? You're white as paper."),
    [['yes', 'ป้าเชื่อเรื่องผีไหมครับ', 'Do you believe in ghosts?'], ['no', 'แค่ง่วงครับ', 'Just tired.']], {
      yes: [L('เปิดร้านกลางป่าตอนตีสอง… ไม่เชื่อก็ขายไม่ได้สิ', "A shop in the woods at two a.m.... if I didn't, I'd have no customers.", { emotion: 'smile' })],
      no: [L('เออ งั้นก็ฟุบสักงีบ ป้าเฝ้ารถให้', "Then put your head down a while. I'll watch the car.")],
      silent: [L('ไม่ต้องเล่าก็ได้ เล่าแล้วมันจะตามมา', "Don't tell me, then. Telling it makes it follow.", { tone: 'whisper' })],
    }),
  [L('คืนนี้ขายได้สองชาม ชามเราชามนึง', 'Two bowls sold tonight. Yours is one.'), Y('อีกชามใครกินครับ', 'Who had the other?'), L('ไม่รู้สิ ป้าหันไปอีกที เหลือแต่ชามเปล่า', "I don't know. I turned round and there was only the empty bowl.", { tone: 'whisper' })],
  [L('ลูกสาวป้าอยู่ภูเก็ต ชวนไปอยู่ด้วยทุกปี', "My daughter's in Phuket. Every year she asks me to come and live there."), L('แต่ถ้าป้าไป ใครจะเปิดไฟให้คนขับดูทางล่ะ', "But if I go, who'd keep a light on for the drivers?", { emotion: 'smile' })],
  [L('ชิมหน่อยสิ เค็มไปไหม… ลิ้นป้าไม่ค่อยดีแล้ว', "Taste that. Too salty? ...My tongue isn't what it was."), Y('อร่อยแล้วครับป้า', "It's good, Auntie."), L('พูดเหมือนกันทุกคนแหละ คนขับกะดึก', 'You night drivers all say that.', { emotion: 'smile' })],
];

export const REST = [
  { before: [L('ฟุบไปเลยลูก ป้าเฝ้ารถให้', "Put your head down, dear. I'll watch the car.")], wake: [L('ตื่นได้แล้วลูก โจ๊กติดคางแน่ะ', "Up you get, dear. There's congee on your chin.", { emotion: 'smile' })] },
  { before: [L('งีบเดียวพอนะ เดี๋ยวป้าปลุก', "Just a short nap, mind. I'll wake you.")], wake: [L('หลับไปยี่สิบนาทีเอง… ละเมอเรียกพ่อด้วยนะ', 'Only twenty minutes... you called for your dad in your sleep.')] },
  { before: [L('หลับเถอะ ป้าไม่ไปไหน', "Sleep. I'm not going anywhere.")], wake: [L('ตื่นแล้วเหรอ… เพื่อนเราเพิ่งลุกไปเมื่อกี้เอง', 'Awake? ...Your friend got up and left just now.'), Y('…ผมมาคนเดียวครับ', '...I came alone.')] },
  { before: [L('อย่าหันหน้าไปทางป่านะ ตอนหลับ', "Don't face the forest when you sleep.", { tone: 'whisper' })], wake: [L('ลุกเถอะ… มีคนมายืนดูเราหลับตั้งนานแล้ว', "Up you get... someone's been standing there, watching you sleep.", { tone: 'whisper' })] },
];
// she is asleep herself, so he wakes on his own
export const REST_ALONE = [[Y('…เผลอหลับไปนานแค่ไหนเนี่ย', '...how long was I out?', { tone: 'whisper' })], [Y('ใครเรียกชื่อเรา… ป้าก็ยังหลับอยู่นี่', "Who called my name? ...Auntie's still asleep.", { tone: 'whisper' })]];
