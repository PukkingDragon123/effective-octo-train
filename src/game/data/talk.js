// Talking with a passenger while they ride (src/game/ride/Talk.js). Look at them (or, for the back
// seat, at them in the rear-view mirror) and press interact: Ton picks one of 2–3 questions he has
// not asked yet (or says nothing). Their answers carry clues: the living answer like the living;
// the dead get the small things wrong (they have not been hungry for years, their name is on a
// wet wrist tag, the place they come from is a broken guardrail).
// Some passengers question YOU first ("asks", once, early in the ride): your reply changes their
// trust (trust.<pid>.talkAsk, summed by logic.trustOf like every other reply).
// Line shapes: see SCHEMA.md (P passenger, Y Ton aloud, C reply moment, O option, SIL silence).
import { P, Y, C, O, SIL, tr } from './lines.js';

export const TALK_QUESTIONS = {
  where: Y('จะไปไหนครับ', 'Where are you headed?'),
  name: Y('ชื่ออะไรครับ', 'What’s your name?'),
  eaten: Y('กินข้าวมาหรือยังครับ', 'Have you eaten?'),
  from: Y('มาจากไหนครับ', 'Where are you coming from?'),
};
export const TALK_LABELS = {
  where: { th: 'จะไปไหน', en: 'Where to?' },
  name: { th: 'ชื่ออะไร', en: 'Your name?' },
  eaten: { th: 'กินข้าวยัง', en: 'Eaten yet?' },
  from: { th: 'มาจากไหน', en: 'Where from?' },
};

const ask = (pid, line, opts, branches, deltas) =>
  [line, C(opts, { id: `talkAsk.${pid}`, timeout: 10, branches, setOnPick: Object.fromEntries(Object.entries(deltas).map(([k, n]) => [k, tr(pid, 'talkAsk', n)])) })];

export const TALK = {
  chuen: {
    where: [P('สวนยางท้ายห้วยทราย ตีสามต้องกรีดแล้ว', 'The rubber past Huai Sai. I tap at three.')],
    name: [P('ชื่อชื่น ลุงชื่น ใคร ๆ ก็รู้จัก', 'Chuen. Uncle Chuen. Everyone knows me.', { emotion: 'smile' })],
    eaten: [P('ข้าวต้มปลาตอนสองทุ่ม พอรองท้อง', 'Fish rice soup at eight. Enough to get by.')],
    from: [P('บ้านอยู่หลังวัดนี่เอง เดินมาขึ้นรถ', 'I live just behind the temple. Walked out to the road.')],
    asks: ask('chuen', P('แล้วเราน่ะ มาขับกะดึกทำไม หนุ่ม ๆ แบบนี้', 'So what’s a young fellow like you doing on nights?'),
      [O('money', 'หาเงินครับลุง', 'I need the money.'), O('home', 'เพิ่งกลับบ้านครับ เจ็ดปีแล้ว', 'I’ve just come home. After seven years.'), SIL()],
      {
        money: [P('เออ เหตุผลเดียวกับลุงเลย', 'Ha. Same reason as me.')],
        home: [P('เจ็ดปี… ไปทำอะไรมาวะ นานขนาดนั้น', 'Seven years... what kept you that long?')],
        silent: [P('อืม… ไม่อยากเล่าก็แล้วไป', 'Mm... keep it, then.')],
      }, { money: 1, home: 1, silent: 0 }),
  },
  kaew: {
    where: [P('โรงพยาบาลค่ะ ตึกเก่า เข้าเวรดึก', 'The hospital. The old wing. Night shift.')],
    name: [P('แก้วค่ะ… ที่ป้ายชื่อเขียนว่าแก้ว', 'Kaew… it says Kaew on my name tag.', { tone: 'whisper' })],
    eaten: [P('พยาบาลไม่มีเวลากินหรอกค่ะ… ไม่ได้กินมานานแล้ว', 'Nurses never have time to eat… I haven’t in a long while.')],
    from: [P('จากบ้านพักพยาบาล ที่ไฟไหม้ไปแล้วน่ะค่ะ', 'From the nurses’ quarters. The ones that burned.', { tone: 'whisper' })],
    asks: ask('kaew', P('ตาคุณแดงมากเลยค่ะ นอนครั้งสุดท้ายเมื่อไหร่คะ', 'Your eyes are very red. When did you last sleep?'),
      [O('sleep', 'สามวันก่อนมั้งครับ', 'Three days ago, maybe.'), O('fine', 'ผมไหวครับ', 'I’m fine.'), SIL()],
      {
        sleep: [P('สามวัน… ดิฉันสั่งให้พักค่ะ นี่คำสั่งพยาบาล', 'Three days... I order you to rest. Nurse’s orders.')],
        fine: [P('ค่ะ… ทุกคนก็ไหวค่ะ จนกว่าจะไม่ไหว', 'Yes... everyone is. Until they aren’t.')],
        silent: [P('ไม่ตอบ… อาการหนักนะคะ', 'No answer... that is a bad sign.')],
      }, { sleep: 1, fine: 0, silent: -1 }),
  },
  soldier: {
    where: [P('ค่ายหลังเขาครับ กลับไม่ทันแล้ว', 'The camp behind the hill. I’m late.')],
    name: [P('พลทหารเด่นครับ ผลัดสองปีสองห้าสอง…', 'Private Den. Second intake of twenty-five… two…', { pause: 0.6 })],
    eaten: [P('ยังเลยครับ ข้าวในค่ายคงเย็นหมดแล้ว', 'Not yet. The camp rice must be cold by now.')],
    from: [P('จากสะพานครับ… เดินขึ้นมาจากน้ำ', 'From the bridge… I walked up out of the water.', { tone: 'whisper' })],
    asks: ask('soldier', P('พี่ครับ พี่เคยเป็นทหารไหมครับ', 'Sir, did you ever serve?'),
      [O('army', 'เคยครับ สองปี', 'Yes. Two years.'), O('black', 'จับได้ใบดำครับ', 'I drew a black card.'), SIL()],
      {
        army: [P('งั้นพี่ต้องเคยยืนยามตอนตีสองเหมือนผมแน่', 'Then you’ve stood guard at two a.m., like me.', { emotion: 'smile' })],
        black: [P('โห… แม่พี่คงร้องไห้ดีใจเลย', 'Wow... your mum must have cried for joy.')],
        silent: [P('ขอโทษครับ ผมถามมากไป', 'Sorry, sir. I ask too much.')],
      }, { army: 1, black: 1, silent: 0 }),
  },
  sombat: {
    where: [P('ตลาดเช้าจ้ะ ข้าวเหนียวต้องถึงก่อนตีห้า', 'The morning market. The rice has to be there before five.')],
    name: [P('สมบัติจ้ะ แม่สมบัติข้าวเหนียวมูน', 'Sombat. Mae Sombat of the coconut sticky rice.', { emotion: 'smile' })],
    eaten: [P('กินแล้ว ชิมข้าวเหนียวตัวเองอิ่มทุกวัน', 'I have. I fill up tasting my own rice every day.', { emotion: 'smile' })],
    from: [P('บ้านอยู่หลังร้านโจ๊กป้าเล็ก', 'Behind Auntie Lek’s congee shop.')],
    asks: ask('sombat', P('หน้าตาอิดโรยเชียว ที่บ้านมีใครทำกับข้าวให้กินไหมลูก', 'You look worn out. Does anyone cook for you at home, love?'),
      [O('mum', 'แม่เสียแล้วครับ', 'My mum passed away.'), O('rice', 'ขอข้าวเหนียวมะม่วงสักห่อก็พอครับ', 'Mango sticky rice would do me.'), SIL()],
      {
        mum: [P('โธ่… แม่ขอโทษเด้อลูก', 'Oh... I’m sorry, love.', { emotion: 'sad' })],
        rice: [P('ฮ่า ปากหวานเหมือนมูนกะทิ', 'Ha! Sweet-talker. Sweeter than my coconut cream.', { emotion: 'smile' })],
        silent: [P('…บ่เป็นหยัง บ่ต้องเล่า', '...never mind. No need to say.')],
      }, { mum: 1, rice: 1, silent: 0 }),
  },
  bride: {
    where: [P('บ้านเจ้าบ่าวค่ะ ฤกษ์ตอนรุ่งสาง', 'The groom’s house. The ceremony is at dawn.')],
    name: [P('…ฉันจำได้แค่ชื่อที่เขาเรียก', '…I only remember the name he called me.', { tone: 'whisper' })],
    eaten: [P('เจ้าสาวไม่กินอะไรก่อนพิธีหรอกค่ะ', 'A bride eats nothing before the ceremony.')],
    from: [P('จากโค้งข้างหลังค่ะ… ตรงที่มีพวงมาลัยแขวนอยู่', 'From the curve back there… where the garlands hang.', { tone: 'whisper' })],
    asks: ask('bride', P('คุณแต่งงานหรือยังคะ', 'Are you married?', { tone: 'whisper' }),
      [O('married', 'ยังครับ', 'Not yet.'), O('busy', 'ไม่มีเวลาครับ', 'No time for that.'), SIL()],
      {
        married: [P('อย่ารอนานเกินไปนะคะ', 'Don’t wait too long.', { emotion: 'sad' })],
        busy: [P('…', '…')],
        silent: [P('ฉันเห็นมือคุณค่ะ… ไม่มีแหวน', 'I can see your hand... no ring.', { tone: 'whisper' })],
      }, { married: 1, busy: 0, silent: 0 }),
  },
  sri: {
    where: [P('กลับบ้านห้วยทรายจ้ะ เอาของไปส่งที่ตลาดมา', 'Home to Huai Sai, dear. I took my goods to the market.')],
    name: [P('ป้าชื่อศรีจ้ะ ใคร ๆ ก็เรียกป้าศรี', 'Sri, dear. Everyone calls me Auntie Sri.')],
    eaten: [P('กินแล้วจ้ะ ข้าวเหนียวหมูปิ้งหน้าวัด หิวก็มีในตะกร้านะ', 'I have. Sticky rice and grilled pork by the temple. There’s some in my basket if you’re hungry.')],
    from: [P('ป้าเกิดที่นี่แหละ อยู่มาหกสิบปีแล้ว', 'Born right here. Sixty years now.')],
    asks: ask('sri', P('ว่าแต่พ่อหนุ่มเป็นคนขับจริง ๆ ใช่ไหม ป้าไม่เคยเห็นหน้าเลย', 'You are a real driver, aren’t you? I’ve never seen your face.'),
      [O('kong', 'ครับ รถของอากงครับ', 'Yes. It’s Ah Kong’s cab.'), O('first', 'เพิ่งขับคืนแรกครับ', 'It’s my first night.'), SIL()],
      {
        kong: [P('อ้อ อู่อากง ค่อยสบายใจหน่อย', 'Oh, Ah Kong’s garage. That’s a relief.', { emotion: 'smile' })],
        first: [P('คืนแรกเลยเหรอ ขับช้า ๆ นะ ถนนนี้ไม่เหมือนที่อื่น', 'Your first night? Drive slowly. This road isn’t like the others.')],
        silent: [P('ไม่พูดไม่จาเลยนะ…', 'Not much of a talker…')],
      }, { kong: 1, first: 1, silent: -1 }),
  },
  womanWhite: {
    where: [P('โรงพยาบาลค่ะ… หนูต้องกลับไปห้องเดิม', 'The hospital… I have to go back to the same room.')],
    name: [P('หนูจำไม่ได้แล้วค่ะ ที่ข้อมือมีป้ายชื่อ แต่มันเปียก', 'I don’t remember. There’s a name tag on my wrist, but it’s wet.', { tone: 'whisper' })],
    eaten: [P('หนูไม่หิวมานานแล้วค่ะ', 'I haven’t been hungry for a long time.')],
    from: [P('จากโค้งข้างหลังค่ะ ตรงที่ราวกันตกหักน่ะ', 'From the curve back there. Where the guardrail is broken.')],
    asks: ask('womanWhite', P('คุณ… มีคนรออยู่ที่บ้านไหมคะ', 'Is there... anyone waiting for you at home?', { tone: 'whisper' }),
      [O('yes', 'มีครับ', 'Yes.'), O('no', 'ไม่มีแล้วครับ', 'Not any more.'), SIL()],
      {
        yes: [P('ดีจังค่ะ…', 'How nice...', { emotion: 'sad' })],
        no: [P('…ไม่มีแล้ว', '...not any more.', { tone: 'whisper' })],
        silent: [P('…', '…')],
      }, { yes: 1, no: 1, silent: 0 }),
  },
  piak: {
    where: [P('ห้วยทราย บ้านเมียเก่า จะไปง้อเขาหน่อย', 'Huai Sai. My ex-wife’s place. Going to win her back.')],
    name: [P('เปี๊ยก ลุงเปี๊ยก หน้าโหดแต่ใจดีนะเว้ย', 'Piak. Uncle Piak. Scary face, soft heart.', { emotion: 'smile' })],
    eaten: [P('กินเหล้าแทนข้าว ฮ่า ๆ อย่าไปบอกใครล่ะ', 'Had whisky for dinner, ha. Don’t tell anyone.', { emotion: 'smile' })],
    from: [P('ไปตกปลาที่อ่างมา ได้ตัวเดียว เน่าแล้วด้วย', 'Fishing at the reservoir. Caught one. It’s gone off already.')],
    asks: ask('piak', P('เดี๋ยว ๆ เอ็งเป็นคนใช่ไหมเนี่ย มาขับแท็กซี่ในป่าดึกดื่นแบบนี้', 'Hang on, you’re human, right? Driving a forest taxi this late?'),
      [O('human', 'คนครับ ตัวเป็น ๆ', 'Human. Flesh and blood.'), O('joke', 'ไม่แน่ใจเหมือนกันครับ', 'Not so sure myself.'), SIL()],
      {
        human: [P('เออ ดี ลุงกลัวผีจะตายอยู่แล้ว', 'Good. I’m scared stiff of ghosts.')],
        joke: [P('อย่ามาล้อเล่นแบบนี้นะเว้ย!', 'Don’t you joke like that!', { tone: 'shout' })],
        silent: [P('…เงียบแบบนี้ลุงไม่ชอบเลย', '…I don’t like that kind of quiet.')],
      }, { human: 1, joke: -1, silent: -1 }),
  },
  boyM: {
    where: [P('บ้านครับ แม่รออยู่ แม่รอนานมากแล้ว', 'Home. Mum’s waiting. She’s been waiting a long time.')],
    name: [P('เอ็มครับ… แม่เรียกเอ็ม แต่ไม่มีใครเรียกแล้ว', 'M… Mum calls me M. Nobody does any more.')],
    eaten: [P('ผมกินขนมที่เขาวางไว้ให้ที่ศาลครับ', 'I eat the sweets they leave for me at the shrine.')],
    from: [P('โรงเรียนครับ ผมรอรถรับส่งตั้งแต่บ่าย', 'School. I’ve been waiting for the school van since the afternoon.')],
    asks: ask('boyM', P('พี่ครับ ตอนเด็กพี่ชอบไปโรงเรียนไหม', 'Mister, did you like school when you were little?'),
      [O('like', 'ชอบวิชาเลข', 'I liked maths.'), O('hate', 'ไม่ชอบเลย', 'Not one bit.'), SIL()],
      {
        like: [P('ผมก็ชอบเลขครับ ผมนับเก่ง', 'I like maths too. I’m good at counting.', { emotion: 'smile' })],
        hate: [P('ฮ่า… ครูจะตีนะครับ', 'Ha... teacher will smack you.', { emotion: 'smile' })],
        silent: [P('…ไม่ตอบก็ได้ครับ', '...you don’t have to say.')],
      }, { like: 1, hate: 1, silent: -1 }),
  },
  nuan: {
    where: [P('ท่าน้ำใต้ต้นกล้วยตานีจ้ะ ที่นั่นเย็นดี', 'The landing under the tani banana tree, dear. It’s cool there.')],
    name: [P('นวลจ้ะพ่อหนุ่ม แต่ก่อนเขาเรียกกันว่าแม่นวล', 'Nuan, young man. They used to call me Mae Nuan.')],
    eaten: [P('ข้าวต้มมัดที่เขาเอามาไหว้ อร่อยดีจ้ะ', 'The banana-leaf rice cakes they bring me. Very good, dear.')],
    from: [P('จากหมู่บ้านริมคลองจ้ะ ตอนนั้นคนยังเดินทางด้วยเกวียนกันอยู่เลย', 'From the village by the canal. Back when people still travelled by ox cart.')],
    asks: ask('nuan', P('เธอ… มีใครในใจหรือยังจ๊ะ', 'Tell me... is there someone in your heart?', { tone: 'whisper' }),
      [O('love', 'เคยมีครับ', 'There was.'), O('none', 'ไม่มีครับ', 'Nobody.'), SIL()],
      {
        love: [P('เคยมี… คำนี้เศร้าที่สุดเลยนะ', 'There was... the saddest words there are.', { emotion: 'sad' })],
        none: [P('จริงหรือจ๊ะ', 'Is that so?', { emotion: 'smile' })],
        silent: [P('หน้าแดงแล้วนั่น', 'You’re blushing.', { emotion: 'smile' })],
      }, { love: 1, none: 0, silent: 0 }),
  },
  monk: {
    where: [P('อาตมาจะไปห้วยทราย พรุ่งนี้เช้าจะบิณฑบาตที่นั่น', 'I am going to Huai Sai. In the morning I will go on alms round there.')],
    name: [P('ชื่อไม่สำคัญหรอกโยม เรียกหลวงพี่ก็พอ', 'The name does not matter. Call me Luang Phi.')],
    eaten: [P('อาตมาฉันเพลไปตั้งแต่เที่ยงแล้วโยม', 'I took my meal at noon.')],
    from: [P('เดินธุดงค์มาจากทางเหนือ เกือบเดือนแล้ว', 'On thudong from the north. Nearly a month now.')],
    asks: ask('monk', P('โยมทำบุญครั้งสุดท้ายเมื่อไหร่', 'When did you last make merit?'),
      [O('merit', 'นานแล้วครับหลวงพี่', 'A long time ago, Venerable.'), O('believe', 'ผมไม่รู้จะเชื่ออะไรครับ', 'I don’t know what to believe.'), SIL()],
      {
        merit: [P('ไม่เป็นไร บุญไม่มีวันหมดอายุ', 'No matter. Merit has no expiry date.', { emotion: 'smile' })],
        believe: [P('ไม่ต้องเชื่อ โยมแค่ดู แล้วก็รู้เอง', 'No need to believe. Watch, and you will know.')],
        silent: [P('อืม… คิดไปก่อนก็ได้', 'Mm... think about it, then.')],
      }, { merit: 1, believe: 1, silent: 0 }),
  },
  saman: {
    where: [P('งานวัด! เขารอลุงขึ้นเวทีอยู่ ไปช้าไม่ได้', 'The temple fair! They’re waiting for me on stage. Can’t be late.', { emotion: 'smile' })],
    name: [P('สมาน เสียงทองไง! ไม่รู้จักเหรอ สมัยก่อนดังมากนะ', 'Saman the Golden Voice! You don’t know me? I was famous back then.', { emotion: 'smile' })],
    eaten: [P('ไม่หิวเลย ตั้งแต่คืนที่รถบัสวงพลิก… เอ้ย ช่างมันเถอะ', 'Not hungry at all. Not since the night the band bus rolled… ah, never mind.')],
    from: [P('จากเวทีที่แล้ว ปี… ปีไหนนะ', 'From the last show. In… what year was it?')],
    asks: ask('saman', P('น้อง ๆ ร้องเพลงเป็นไหม', 'Hey, kid, can you sing?'),
      [O('sing', 'ร้องในห้องน้ำครับ', 'In the bathroom.'), O('no', 'ไม่เป็นเลยครับ', 'Not at all.'), SIL()],
      {
        sing: [P('ฮ่า ๆ เสียงก้องดีล่ะสิ', 'Ha ha! Good echo in there, eh?', { emotion: 'smile', action: 'laugh' })],
        no: [P('โธ่ เสียดายหน้าตา', 'Aw. What a waste of a face.')],
        silent: [P('เขินล่ะสิ', 'Shy, are we?', { emotion: 'smile' })],
      }, { sing: 1, no: 0, silent: 0 }),
  },
  bua: {
    where: [P('ตลาดเช้าห้วยทราย ไปขายพวงมาลัยจ้ะ', 'Huai Sai morning market. To sell my garlands.')],
    name: [P('บัวจ้ะ ยายบัว ขายมาลัยมาสามสิบปีแล้ว', 'Bua. Grandma Bua. Thirty years selling garlands.', { emotion: 'smile' })],
    eaten: [P('ข้าวต้มไปถ้วยนึงแล้วจ้ะ หลานล่ะกินหรือยัง', 'A bowl of rice porridge. And you, dear? Have you eaten?')],
    from: [P('ยายอยู่ท้ายหมู่บ้าน ตื่นมาร้อยมาลัยตั้งแต่ตีสอง', 'I live at the end of the village. Up stringing garlands since two.')],
    asks: ask('bua', P('รถคันนี้… ทำไมมิเตอร์มันเป็นแบบนั้นล่ะลูก', 'This car… why is the meter like that, dear?'),
      [O('old', 'รถมันเก่าครับยาย', 'It’s an old car, Grandma.'), O('dunno', 'ผมก็ไม่รู้ครับ', 'I don’t know either.'), SIL()],
      {
        old: [P('อืม… เหมือนรถไอ้ชายเลย', 'Hm… just like Chai’s car.')],
        dunno: [P('ไม่รู้ก็ดีแล้ว อย่ารู้เลย', 'Better not to know.')],
        silent: [P('ไม่อยากตอบก็ไม่เป็นไรจ้ะ', 'If you don’t want to say, that’s all right.')],
      }, { old: 1, dunno: 1, silent: -1 }),
  },
  somchai: {
    where: [P('บ้าน… บ้านที่ลูกชายผมจะกลับมา', 'Home… the house my son is coming back to.')],
    name: [P('…สมชาย คนแถวนี้เรียกไอ้ชาย', '…Somchai. People round here call me Chai.')],
    eaten: [P('ผมรอกินข้าวพร้อมลูกครับ รอทุกเช้า', 'I wait to eat with my son. Every morning.')],
    from: [P('จากอู่อากง… ผมเคยขับคันนี้ทุกคืน', 'From Ah Kong’s garage… I used to drive this car every night.')],
    asks: ask('somchai', P('ใครให้คุณมาขับคันนี้ครับ', 'Who let you drive this car?'),
      [O('kong', 'อากงให้มาครับ', 'Ah Kong did.'), O('dad', 'เป็นรถของพ่อผมครับ', 'It was my father’s.'), SIL()],
      {
        kong: [P('อากง… ยังอยู่ดีสินะ', 'Ah Kong… still going, then.')],
        dad: [P('…อย่างนั้นเหรอ ดูแลมันดี ๆ นะ', '…Is that so. Take good care of it.')],
        silent: [P('…', '…')],
      }, { kong: 1, dad: 2, silent: 0 }),
  },
};
