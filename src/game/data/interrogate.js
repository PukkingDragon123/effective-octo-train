// Interrogation: the core of telling a ghost from the living (src/game/ride/Talk.js plays it).
// Ton questions the passenger from a pool; every answer can carry a tell:
//   s   suspicion: + leans ghost (wrong year, the dead spoken of as alive, knowing what they could
//       not know, repeating), − leans living (gossip, chores, small worries, hunger, the price of things)
//   fx  what happens while they answer: 'mirror' (no reflection), 'breath' (a cold breath, the glass
//       chills), 'whisper' (a second voice under theirs), 'repeat' (they say it again, word for word)
//   think  Ton's muttered thought after it (the only "trust meter": no UI)
//   follow { q?, a, s, fx, think }  "ask again": digs into a suspicious answer
// Pushing too hard angers ghosts (Talk.js counts pushes: a warning, then a scare; never a death early).
// Thai first, natural spoken Thai; particles fit the speaker (ป้า/ลุง จ้ะ, ครับ, ค่ะ, อาตมา/โยม).
import { P, Y, T } from './lines.js';

export const INTERRO_QUESTIONS = {
  from: Y('มาจากไหนครับ', 'Where are you coming from?'),
  year: Y('วันนี้วันที่เท่าไหร่แล้วนะครับ ผมนับวันไม่ถูกแล้ว', 'What’s the date today? I’ve lost count.'),
  family: Y('ที่บ้านมีใครรออยู่ไหมครับ', 'Anyone waiting for you at home?'),
  today: Y('วันนี้ไปทำอะไรมาครับ', 'What did you do today?'),
  late: Y('ทำไมออกมาดึกขนาดนี้ล่ะครับ', 'Why are you out this late?'),
  village: Y('หมู่บ้านแถวนั้นชื่ออะไรนะครับ', 'What’s the village out there called?'),
  road: Y('ถนนเส้นนี้… เคยมีอะไรเกิดขึ้นไหมครับ', 'This road… has anything ever happened on it?'),
  name: Y('ชื่ออะไรครับ', 'What’s your name?'),
  where: Y('จะไปไหนครับ', 'Where are you headed?'),
  eaten: Y('กินข้าวมาหรือยังครับ', 'Have you eaten?'),
};
export const INTERRO_LABELS = {
  from: { th: 'มาจากไหน', en: 'Where from?' },
  year: { th: 'วันนี้วันที่เท่าไหร่', en: 'What’s the date?' },
  family: { th: 'ที่บ้านมีใคร', en: 'Family?' },
  today: { th: 'วันนี้ทำอะไรมา', en: 'Your day?' },
  late: { th: 'ทำไมออกดึก', en: 'Why so late?' },
  village: { th: 'หมู่บ้านชื่ออะไร', en: 'The village?' },
  road: { th: 'ถนนเส้นนี้', en: 'This road?' },
  name: { th: 'ชื่ออะไร', en: 'Your name?' },
  where: { th: 'จะไปไหน', en: 'Where to?' },
  eaten: { th: 'กินข้าวยัง', en: 'Eaten yet?' },
};
// the order questions are offered in (three at a time, the ones not yet asked)
export const INTERRO_ORDER = ['from', 'year', 'late', 'family', 'today', 'village', 'road', 'name', 'where', 'eaten'];
export const FOLLOW_LABEL = { th: 'ถามย้ำ', en: 'Press them' };
export const FOLLOW_Q = [
  Y('เดี๋ยวนะครับ เมื่อกี้ว่ายังไงนะ', 'Hang on. What did you just say?'),
  Y('แน่ใจเหรอครับ', 'Are you sure?'),
  Y('หมายความว่ายังไงครับ', 'What do you mean?'),
];

const A = (a, s = 0, x = {}) => ({ a: Array.isArray(a) ? a : [a], s, ...x });
const F = (a, s = 0, x = {}) => ({ a: Array.isArray(a) ? a : [a], s, ...x });

export const INTERRO = {
  // ------------------------------------------------------------------ the living
  sri: {
    year: A(P('วันศุกร์จ้ะ ตลาดนัดวันศุกร์ไง ปีนี้สองห้าหกเก้าแล้ว ป้าแก่ขึ้นทุกวัน', 'Friday, dear. Friday market. It’s 2569 already. I get older every day.'), -2, { think: T('ตอบไวดี… ปีก็ถูก', 'Quick answer… and the right year.') }),
    family: A(P('หลานสองคนจ้ะ ป่านนี้คงหลับกันหมดแล้ว พรุ่งนี้ต้องไปส่งโรงเรียน', 'Two grandkids. Asleep by now. School run tomorrow.'), -1),
    today: A(P('ขายพริกแกงหมดเกลี้ยงจ้ะ เหลือแต่ตะกร้าเปล่ากับปวดหลัง', 'Sold every bit of curry paste. All I’ve got left is an empty basket and a sore back.'), -1),
    late: A(P('รถสองแถวเที่ยวสุดท้ายมันไม่รอป้า ใจร้ายจริง ๆ', 'The last songthaew didn’t wait for me. Heartless.'), -1),
    village: A(P('ห้วยทรายจ้ะ หลังวัดมีบ่อน้ำเก่า ใคร ๆ ก็รู้', 'Huai Sai, dear. There’s an old well behind the temple. Everyone knows it.'), -1),
    road: A(P('เขาเล่ากันว่าแท็กซี่คันนึงตกโค้งไปเมื่อนานมาแล้ว ป้าก็ได้ยินมาอีกที', 'They say a taxi went off a bend a long time ago. I only heard it second-hand.'), -1, {
      follow: F(P('ถามป้าทำไมล่ะ ป้าไม่รู้มากกว่านั้นหรอก ไปถามอากงสิ', 'Why ask me? I don’t know more than that. Ask Ah Kong.'), -1, { think: T('คนแถวนี้ก็รู้แค่ข่าวลือ', 'The locals only know the rumour.') }),
    }),
  },
  chuen: {
    year: A(P('จะสิ้นเดือนแล้ว ยางราคาตกอีกแล้ว ปีนี้ปีสองห้าหกเก้าแย่ที่สุด', 'Nearly month end. Rubber prices dropped again. 2569’s the worst year yet.'), -2),
    family: A(P('เมียลุงบ่นทุกคืนที่ลุงออกไปกรีดยาง แต่ไม่ไปก็ไม่มีกิน', 'My wife moans every night I go out tapping. But no tapping, no food.'), -1),
    today: A(P('นอนทั้งวัน ตื่นมากินข้าวต้ม แล้วก็ออกมานี่แหละ', 'Slept all day, woke for rice soup, and out I came.'), -1),
    late: A(P('กรีดยางก็ต้องกรีดตอนดึก น้ำยางไหลดีตอนอากาศเย็น', 'You tap rubber at night. The latex runs best when it’s cool.'), -2, { think: T('ลุงพูดเรื่องงานเหมือนคนทำจริง ๆ', 'He talks about the work like he does it.') }),
    village: A(P('ห้วยทราย เกิดที่นั่น ตายก็คงที่นั่น', 'Huai Sai. Born there, probably die there.'), 0, {
      follow: F(P('อะไร พูดเล่นเฉย ๆ ลุงยังไม่อยากตายหรอก ฮ่า', 'What? Just a figure of speech. I’m not ready to die, ha.', { emotion: 'smile' }), -1),
    }),
    road: A(P('ลุงเห็นผู้หญิงชุดขาวยืนตรงโค้งบ่อย ๆ ลุงไม่มองหรอก ก้มหน้าขับไป', 'I often see a woman in white at the bend. I don’t look. Head down, keep going.'), -1),
  },
  piak: {
    year: A(P('ถามอะไรแปลก ๆ วะ เดือนนี้หวยออกวันพรุ่งนี้ ลุงซื้อไว้สามใบ', 'Weird question. The lottery draws tomorrow. I bought three tickets.'), -2, { think: T('คนห่วงหวย… คนเป็น ๆ แน่', 'Worried about the lottery… that’s the living.') }),
    family: A(P('เมียเก่ากับลูกสาว เขาไม่รอลุงหรอก ลุงต่างหากที่รอเขา', 'My ex and my daughter. They’re not waiting for me. I’m the one waiting for them.'), -1),
    today: A(P('ตกปลาทั้งวัน ได้ตัวเดียว ยุงกัดเต็มขา', 'Fished all day. One fish. Legs eaten by mosquitoes.'), -1),
    late: A(P('ก็เพิ่งเลิกกินเหล้ากับเพื่อนไง เดินไม่ไหวแล้ว', 'Just finished drinking with the boys. Can’t walk any more.'), -1),
    village: A(P('ห้วยทราย บ้านเมียเก่า หลังร้านก๋วยเตี๋ยวป้าเล็ก', 'Huai Sai. My ex’s house, behind Auntie Lek’s noodle stall.'), -1),
    road: A(P('ปลาที่ลุงตกมันเหม็นเหมือนศพ… ล้อเล่น ๆ ถนนนี้ไม่มีอะไรหรอก', 'My fish smells like a corpse… kidding. Nothing on this road.'), 1, {
      follow: F([P('โอ๊ย ถามจริงจังเลยเหรอ ปลามันเน่าเพราะแดดร้อนทั้งวันไง', 'Oh, serious now? It rotted in the sun all day.'), P('ลื้ออย่าทำหน้าแบบนั้น ลุงกลัวนะเว้ย', 'Don’t make that face. You’re scaring me.')], -2, { think: T('กลัวผีมากกว่าผมอีก', 'More scared of ghosts than I am.') }),
    }),
  },
  monk: {
    year: A(P('วันนี้แรม ๑๔ ค่ำ พรุ่งนี้วันพระ ปีสองห้าหกเก้า โยม', 'The fourteenth waning day. Tomorrow is a holy day. The year 2569.'), -2),
    family: A(P('บวชแล้วก็ไม่มีบ้านให้รอหรอกโยม มีแต่โยมแม่ที่ยังใส่บาตรทุกเช้า', 'A monk has no home to wait for him. Only my mother, who still gives alms every morning.'), -1),
    today: A(P('เดินธุดงค์ทั้งวัน พักใต้ต้นไม้ แล้วฉันเพลที่วัดร้าง', 'Walked all day. Rested under a tree. Took my meal at an abandoned temple.'), 0, {
      follow: F(P('วัดร้างที่โค้งน้ำ ชาวบ้านยังเอาข้าวมาถวาย ร้างแต่ไม่เหงา', 'The deserted temple by the river bend. Villagers still bring rice. Deserted, but not lonely.'), -1),
    }),
    late: A(P('พระธุดงค์ไม่ได้เดินตามเวลาโยม เดินจนเท้าบอกให้หยุด', 'A wandering monk doesn’t keep hours. I walk until my feet say stop.'), 0),
    village: A(P('ห้วยทราย อาตมาจะไปปักกลดที่ป่าช้าหลังหมู่บ้าน', 'Huai Sai. I will set my umbrella tent in the cemetery behind the village.'), 1, {
      follow: F(P('พระปักกลดในป่าช้าก็เพื่อพิจารณาความตาย ไม่ต้องกลัวหรอกโยม', 'Monks camp in cemeteries to contemplate death. There is nothing to fear.'), -2, { think: T('อ๋อ… ธุดงค์ก็ทำอย่างนั้นจริง ๆ', 'Oh… that is what wandering monks do.') }),
    }),
    road: A(P('ถนนทุกเส้นมีคนตาย โยม แต่เส้นนี้มีคนที่ยังไม่ยอมไป', 'Every road has its dead. But this one has some who won’t move on.'), 1, { think: T('ท่านรู้… แต่รู้แบบพระรู้', 'He knows… the way a monk knows.') }),
  },
  sombat: {
    year: A(P('สิบสี่จ้ะ แม่จำได้เพราะลูกจ่ายค่าเทอมพรุ่งนี้ ปีนี้ของแพงขึ้นทุกอย่าง', 'The fourteenth. I remember because my boy’s school fees are due tomorrow. Everything costs more this year.'), -2),
    family: A(P('ลูกชายคนเดียว อยู่ ม.ห้า ขี้เกียจตื่นเช้าเหมือนพ่อมันเลย', 'One son, in Year 11. Lazy in the mornings, just like his dad.'), -1),
    today: A(P('มูนข้าวเหนียวตั้งแต่สี่ทุ่ม กะทิล้นหม้อไปหนึ่งรอบ', 'Steaming sticky rice since ten. The coconut milk boiled over once.'), -1),
    late: A(P('ไม่ดึกหรอก สำหรับแม่ค้านี่คือเช้าแล้ว', 'This isn’t late. For a market seller, this is morning.'), -1),
    village: A(P('ห้วยทราย ตลาดเช้าข้างวัด แม่ขายตรงหัวมุมมาสิบปี', 'Huai Sai. Morning market by the temple. I’ve had the corner spot for ten years.'), -1),
    road: A(P('แท็กซี่คันเขียวเหลืองตกโค้งไง คนขับชื่อชาย อากงเลี้ยงลูกเขาต่อ', 'The green-and-yellow taxi off the bend. The driver was called Chai. Ah Kong raised his boy.'), 0, {
      follow: F([P('เขาเล่ากันทั้งตลาดแหละ คนแก่ ๆ ยังพูดถึงอยู่เลย', 'The whole market tells it. The old folks still talk about it.'), P('ว่าแต่… ทำไมหน้าคุ้น ๆ', 'Say… why do you look familiar?')], -1, { think: T('เรื่องนี้รู้กันทั้งตลาด ไม่แปลก', 'The whole market knows. Nothing odd.') }),
    }),
  },
  bua: {
    year: A(P('วันพระพรุ่งนี้จ้ะ มาลัยขายดี ยายเลยรีบไป', 'Holy day tomorrow, dear. Garlands sell well, so I’m hurrying.'), -1, {
      follow: F(P('ปีเหรอ… สองห้าหกเก้าจ้ะ ยายแก่แต่ยังไม่เลอะนะ', 'The year? 2569, dear. I’m old, not daft.', { emotion: 'smile' }), -2),
    }),
    family: A(P('ตาไปแล้วเมื่อปีกลาย ยายทำบุญให้ทุกวันพระ', 'Grandpa passed last year. I make merit for him every holy day.'), -1, { think: T('พูดถึงคนตายว่าตายแล้ว… อย่างคนเป็น', 'She speaks of the dead as dead… like the living do.') }),
    today: A(P('ร้อยมาลัยจนนิ้วชา ดอกรักแพงขึ้นอีกแล้ว', 'Strung garlands till my fingers went numb. Crown flowers cost more again.'), -1),
    late: A(P('คนแก่นอนไม่หลับหรอกลูก ตีสองก็ตื่นแล้ว', 'Old folk don’t sleep, dear. I’m up by two.'), -1),
    village: A(P('ห้วยทรายจ้ะ สมัยยายเด็ก ๆ เขาเรียกบ้านโคกพุทรา', 'Huai Sai. When I was a girl they called it Ban Khok Phutsa.'), 0, { think: T('ชื่อเก่า… แต่ยายแก่พอจะจำได้จริง', 'The old name… but she is old enough to remember.') }),
    road: A(P('ไอ้ชาย… ยายเคยซื้อมาลัยให้เขาแขวนกระจกทุกอาทิตย์', 'Chai… I used to sell him a garland for his mirror every week.'), 1, {
      follow: F(P('ก่อนเขาตายน่ะลูก ยายยังเก็บเงินทอนเขาไว้อยู่เลย', 'Before he died, dear. I still keep his change.', { emotion: 'sad' }), -1),
    }),
  },
  // ------------------------------------------------------------------ the dead
  womanWhite: {
    year: A(P('วันเกิดหนูค่ะ… หนูอายุยี่สิบสองปีมาตลอดเลย', 'It’s my birthday… I’ve been twenty-two the whole time.'), 2, { fx: 'mirror', think: T('ตลอด…?', 'The whole time…?') }),
    family: A(P('แม่รอหนูอยู่ค่ะ แม่ทำแกงส้มไว้ แม่ยังไม่รู้', 'Mum’s waiting. She made sour curry. She doesn’t know yet.'), 1, {
      follow: F(P('ไม่รู้ว่าหนูไม่กลับไปแล้ว', 'Doesn’t know I’m not coming back.', { tone: 'whisper' }), 2, { fx: 'breath', think: T('ไม่กลับไปแล้ว… คนเป็นเขาไม่พูดแบบนี้', 'Not coming back… the living don’t say that.') }),
    }),
    today: A(P('หนูยืนรอรถตรงนั้นทั้งวันค่ะ ทั้งวัน ทุกวัน', 'I stood waiting for a ride there all day. All day. Every day.'), 2, { fx: 'repeat' }),
    late: A(P('ดึกเหรอคะ… ที่นี่ไม่มีเช้านี่คะ', 'Late?… There’s no morning here.'), 2, { fx: 'whisper' }),
    village: A(P('หนูจำได้แค่โค้ง กับไฟรถที่วิ่งเข้ามา', 'I only remember the bend, and the headlights coming.'), 1),
    road: A(P('รถสิบล้อค่ะ ไฟสูงสาดหน้าหนู แล้วราวกันตกก็…', 'A ten-wheeler. High beams in my face. And then the guardrail…'), 2, { fx: 'mirror', think: T('เธอเล่าเหมือนเห็นเอง… เพราะเธออยู่ตรงนั้น', 'She tells it like she saw it… because she was there.') }),
  },
  kaew: {
    year: A(P('สิบสี่ค่ะ สองห้าสามหก หนูต้องเข้าเวรทุกคืนวันที่สิบสี่', 'The fourteenth. 2536. I’m on shift every night of the fourteenth.'), 2, { think: T('สองห้าสามหก… ปีเดียวกับในปฏิทินอู่', '2536… the same year as the garage calendar.') }),
    family: A(P('น้องสาวหนูยังเรียนพยาบาลอยู่ค่ะ อีกปีก็จบแล้ว', 'My little sister is still in nursing school. One more year.'), 1, {
      follow: F(P('เธออายุห้าสิบแล้วค่ะ… หนูรู้ แต่หนูยังเห็นเธอใส่ชุดนักเรียน', 'She’s fifty now… I know. But I still see her in her student uniform.', { tone: 'whisper' }), 2),
    }),
    today: A(P('นับยา เปลี่ยนผ้าปูที่นอน ปิดตาคนไข้ที่ตึกที่ไฟไหม้', 'Counted pills, changed sheets, closed patients’ eyes in the wing that burned.'), 2, { fx: 'breath' }),
    late: A(P('เวรดึกค่ะ เวรเดิม เตียงเดิม', 'Night shift. Same shift. Same beds.'), 1, { fx: 'repeat' }),
    village: A(P('หนูไม่เคยออกจากโรงพยาบาลเลยค่ะ ไม่ได้ออกมานานแล้ว', 'I never leave the hospital. I haven’t been out in a long time.'), 1),
    road: A(P('รถพยาบาลคันสุดท้ายไม่ได้กลับมาค่ะ คืนเดียวกับแท็กซี่เขียวเหลือง', 'The last ambulance never came back. The same night as the green-and-yellow taxi.'), 2, { fx: 'mirror', think: T('เธอรู้เรื่องพ่อ… ทั้งที่ไม่ได้อยู่ตรงนั้น', 'She knows about Dad… and she wasn’t there.') }),
  },
  boyM: {
    year: A(P('วันศุกร์ครับ วันสุดท้ายก่อนปิดเทอม ผมรอรถรับส่งอยู่', 'Friday. Last day before the holidays. I’m waiting for the school van.'), 1, {
      follow: F(P('รถรับส่งไม่มาครับ… มีแต่รถบรรทุกคันใหญ่', 'The van never came… only the big truck.', { tone: 'whisper' }), 2, { fx: 'mirror' }),
    }),
    family: A(P('แม่รอผมอยู่ครับ แม่ร้องไห้ทุกคืน ผมได้ยิน', 'Mum’s waiting. She cries every night. I can hear her.'), 2, { think: T('ได้ยิน… จากที่ไหน', 'Hears her… from where?') }),
    today: A(P('ผมเล่นซ่อนแอบครับ ไม่มีใครหาผมเจอเลย ไม่มีใครเลย', 'Playing hide-and-seek. Nobody found me. Nobody.'), 2, { fx: 'repeat' }),
    late: A(P('ผมไม่ง่วงครับ ผมไม่ง่วงมาตั้งนานแล้ว', 'I’m not sleepy. I haven’t been sleepy for ages.'), 1),
    village: A(P('บ้านที่มีศาลเล็ก ๆ หน้าบ้านครับ เขาวางขนมไว้ให้ผม', 'The house with the little shrine out front. They leave sweets for me.'), 2),
    road: A(P('ตรงโค้งมีรองเท้าผมอยู่ข้างเดียวครับ อีกข้างหาไม่เจอ', 'There’s one of my shoes at the bend. I can’t find the other.'), 2, { fx: 'whisper' }),
  },
  soldier: {
    year: A(P('ผลัดสอง ปีสองห้าสองห้าครับ อีกสามเดือนผมก็ปลดแล้ว', 'Second intake, 2525. Three more months and I’m discharged.'), 2, { think: T('สองห้าสองห้า… สี่สิบกว่าปีมาแล้ว', '2525… over forty years ago.') }),
    family: A(P('แม่กับน้องสาวครับ ผมเขียนจดหมายไปทุกอาทิตย์ แม่ยังไม่ตอบเลย', 'Mum and my sister. I write every week. Mum hasn’t answered yet.'), 1, {
      follow: F(P('จดหมายเปียกน้ำหมดครับ… ส่งไม่ถึงสักฉบับ', 'The letters got soaked… not one ever arrived.', { tone: 'whisper' }), 2, { fx: 'breath' }),
    }),
    today: A(P('ฝึกข้ามแม่น้ำครับ เพื่อนในหมู่ข้ามได้หมด ผมคนเดียวที่…', 'River-crossing drill. Everyone in my squad made it. Only I…'), 2),
    late: A(P('หนีออกมาครับ จ่ารู้ต้องโดนแน่ แต่ผมอยากกลับบ้าน', 'Went AWOL. Sarge will have my hide. But I want to go home.'), 1),
    village: A(P('บ้านริมคลองครับ ตอนนั้นยังไม่มีถนนลาดยางเลย', 'The house by the canal. There was no paved road back then.'), 2, { think: T('ตอนนั้น…', 'Back then…') }),
    road: A(P('ถนนนี้เพิ่งตัดใหม่ครับ ผมเห็นเขาเทยางอยู่เมื่อวาน', 'This road’s brand new. I saw them laying the tarmac yesterday.'), 2, { fx: 'mirror' }),
  },
  nuan: {
    year: A(P('ปีมะโรงจ้ะ เพิ่งเกี่ยวข้าวเสร็จ ควายที่บ้านยังเหนื่อยอยู่เลย', 'Year of the Dragon, dear. Harvest just in. The buffalo’s still tired.'), 2, { think: T('ควาย… เกวียน… คนแถวนี้ไม่ใช้ควายไถนามานานแล้ว', 'Buffalo… carts… nobody here has ploughed with a buffalo in decades.') }),
    family: A(P('พ่อเขาออกไปทัพตั้งแต่สงคราม แม่นวลรอที่ท่าน้ำทุกคืน', 'My husband went off to the war. I wait at the landing every night.'), 2, { fx: 'breath' }),
    today: A(P('อาบน้ำที่ท่า หวีผมใต้ต้นกล้วยตานี น้ำเย็นดีจ้ะ', 'Bathed at the landing. Combed my hair under the tani banana. The water’s so cool.'), 1, {
      follow: F(P('น้ำเย็นจนตัวแม่ไม่เคยอุ่นอีกเลยจ้ะ', 'So cool I’ve never been warm since, dear.', { tone: 'whisper' }), 2, { fx: 'mirror' }),
    }),
    late: A(P('ดึกที่ไหนกันจ้ะ ไก่ยังไม่ขันเลย', 'Late? The cocks haven’t crowed yet.'), 1),
    village: A(P('บ้านโคกพุทราจ้ะ ริมคลองตรงที่เรือจ้างจอด', 'Ban Khok Phutsa, dear. By the canal where the ferry moors.'), 2, { think: T('โคกพุทรา… ชื่อเก่าตั้งแต่สมัยรุ่นปู่', 'Khok Phutsa… the name from great-grandad’s day.') }),
    road: A(P('ถนนอะไรจ้ะ ตรงนี้มันทางเกวียนนี่', 'What road, dear? This is the cart track.'), 2, { fx: 'repeat' }),
  },
  saman: {
    year: A(P('สองห้าสามศูนย์! ปีที่เทปลุงขายได้แสนม้วน', '2530! The year my tape sold a hundred thousand.', { emotion: 'smile' }), 2, { think: T('เทป… ตอนนี้ไม่มีใครฟังเทปแล้ว', 'Tapes… nobody plays tapes any more.') }),
    family: A(P('ลูกเมียอยู่บ้าน รอดูลุงออกทีวีช่องเจ็ดคืนนี้', 'The wife and kids are home, waiting to see me on Channel 7 tonight.'), 1, {
      follow: F(P('…ลุงไม่ได้ไปออก รถบัสมันไม่ถึง', '…I never made it on. The bus never got there.', { tone: 'whisper' }), 2, { fx: 'whisper' }),
    }),
    today: A(P('ซ้อมเพลงกับวง แล้วขึ้นรถบัสไปงานวัด… ขึ้นรถบัสไปงานวัด', 'Rehearsed with the band, then got on the bus to the fair… got on the bus to the fair.'), 2, { fx: 'repeat' }),
    late: A(P('ลิเก ลูกทุ่ง เขาเล่นกันถึงเช้า! ลุงขึ้นคิวสุดท้าย', 'Folk shows run till dawn! I’m the last act.'), 0),
    village: A(P('งานวัดห้วยทรายไง ทุกปีลุงต้องไป', 'The Huai Sai temple fair. I go every year.'), 0),
    road: A(P('โค้งนี้แหละ รถบัสวงลุงหักหลบควาย แล้วก็…', 'This very bend. Our band bus swerved for a buffalo, and then…'), 2, { fx: 'mirror', think: T('เขาเล่าอุบัติเหตุของตัวเอง… อย่างคนที่อยู่ในนั้น', 'He’s telling his own crash… like someone who was in it.') }),
  },
  bride: {
    year: A(P('ฤกษ์แต่งงานค่ะ เดือนหก ปีสองห้าสี่หนึ่ง', 'Our wedding day. The sixth month, 2541.'), 2),
    family: A(P('เขารอฉันอยู่ที่บ้านค่ะ ใส่สูทสีครีม ยืนรอที่ประตู', 'He’s waiting for me at the house. Cream suit, standing at the door.'), 1, {
      follow: F(P('เขาแก่แล้วค่ะ… ผมขาวหมดแล้ว แต่ยังยืนตรงนั้น', 'He’s old now… all grey. But he still stands there.', { tone: 'whisper' }), 2, { fx: 'breath' }),
    }),
    today: A(P('แต่งหน้าทั้งวันค่ะ… แต่น้ำตามันไหลลบหมด', 'I did my make-up all day… but the tears wash it off.'), 1),
    late: A(P('รถเจ้าสาวมันเสียค่ะ ตรงโค้งที่แขวนพวงมาลัย', 'The bridal car broke down. At the bend with the garlands.'), 2, { fx: 'mirror' }),
    village: A(P('บ้านเจ้าบ่าวอยู่ห้วยทรายค่ะ บ้านที่ยังติดดอกไม้งานแต่งอยู่', 'The groom’s house is in Huai Sai. The one still hung with wedding flowers.'), 1),
    road: A(P('คุณเองก็รู้นี่คะ คนขับแท็กซี่คันนี้ก็ตายตรงนี้', 'You know it too. The driver of this very taxi died here.'), 2, { fx: 'whisper', think: T('เธอรู้ว่ารถคันนี้เป็นของใคร', 'She knows whose car this was.') }),
  },
  somchai: {
    year: A(P('สิบสี่ กุมภา สองห้าสามหกครับ ผมสัญญากับลูกว่าจะกลับก่อนเช้า', 'The fourteenth of February, 2536. I promised my son I’d be home by morning.'), 2, { fx: 'mirror', think: T('วันที่ในมิเตอร์… วันที่พ่อ…', 'The date on the meter… the day Dad…') }),
    family: A(P('ลูกชายผมครับ อายุห้าขวบ ชอบนั่งตักผมจับพวงมาลัย', 'My son. Five years old. Loves to sit on my lap and hold the wheel.'), 2, {
      follow: F(P('…ป่านนี้เขาโตแล้วสินะ', '…He must be grown by now.', { tone: 'whisper' }), 1, { think: T('เขามองผมในกระจก… นานเกินไป', 'He’s watching me in the mirror… too long.') }),
    }),
    today: A(P('ขับรถทั้งคืนครับ ทุกคืน ทางเดิม โค้งเดิม', 'Drove all night. Every night. Same road, same bend.'), 2, { fx: 'repeat' }),
    late: A(P('ผมต้องรีบกลับครับ ฝนตก ไฟหน้าดับข้างนึง', 'I have to get home. It’s raining. One headlight’s out.'), 2, { fx: 'breath' }),
    village: A(P('อู่อากงครับ บ้านผมอยู่หลังอู่', 'Ah Kong’s garage. My house is behind it.'), 1),
    road: A(P('โค้งข้างหน้า… ถ้าเห็นไฟสูงสาดมา อย่าหักขวานะ', 'The bend ahead… if high beams come at you, don’t swerve right.'), 2, { fx: 'whisper', think: T('ทำไมเขารู้…', 'How does he know…') }),
  },
};

// existing TALK answers (data/talk.js) that carry a tell too
export const TALK_TELLS = {
  kaew: { eaten: 1, from: 2, name: 1 },
  soldier: { from: 2, name: 1 },
  bride: { from: 2, name: 1 },
  womanWhite: { eaten: 1, from: 2, name: 2 },
  boyM: { eaten: 2, from: 1, name: 1 },
  nuan: { from: 2, eaten: 1 },
  saman: { eaten: 2, from: 1 },
  somchai: { from: 2, eaten: 1 },
  sri: { eaten: -1, name: -1 },
  chuen: { eaten: -1 },
  piak: { eaten: -1, from: -1 },
  sombat: { eaten: -1 },
  bua: { eaten: -1 },
  monk: { eaten: -1 },
};

// pushing too hard: the living get annoyed, the dead get cold
export const PUSH_LINES = {
  human: [
    P('ถามเยอะจังเลยนะ เหมือนตำรวจสอบปากคำ', 'So many questions. Like a police interview.'),
    P('ขับรถไปเถอะ เดี๋ยวก็ถึงแล้ว', 'Just drive. We’ll be there soon.'),
  ],
  ghostWarn: [P('…พอได้แล้ว', '…That’s enough.', { tone: 'whisper' })],
  ghostAngry: [P('อยากรู้นักใช่ไหม', 'You really want to know?', { tone: 'whisper' })],
};

// Ton's muttered sum-up as the fork comes up (by suspicion total)
export const SUMUP = {
  ghost: [T('ปีผิด คนตายพูดเหมือนยังอยู่… ไม่ใช่คนแน่', 'The wrong year, the dead spoken of as living… not a person.'), T('ทุกคำตอบมันผิดที่ผิดเวลาไปหมด… เหมือนคนที่ติดอยู่ในวันเดียว', 'Every answer was out of place and time… like someone stuck in a single day.')],
  lean: [T('มีอะไรแปลก ๆ อยู่… แต่ก็ยังไม่แน่ใจ', 'Something’s off… but I’m not sure.')],
  human: [T('ห่วงเรื่องเงิน เรื่องลูก เรื่องหิว… คนเป็น ๆ', 'Worries about money, kids, hunger… a living person.')],
  none: [T('ไม่ได้ถามอะไรเขาเลย… ต้องดูเอาเองแล้ว', 'I never asked them anything… I’ll have to judge by eye.')],
};

export const PROMPT_LINES = [T('ต้องลองถามอะไรเขาดูหน่อย… ว่าเป็นคนจริงหรือเปล่า', 'I should ask a few things… find out if they’re really alive.')];
