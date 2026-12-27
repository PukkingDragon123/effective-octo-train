// Ton talking to himself (src/game/systems/SelfTalk.js decides when). Always about something that is really there: how he
// feels, the road, a sound that has just been played, the money in his pocket, his father, a dry joke after a fright.
// Quiet, short, spoken Thai. Each entry is one moment ([Line]); a pool starts at another entry every night and nothing in
// it is said twice in a night (Dialogue.js). `if` is a Condition of data/logic.js.
//   REACT   gasps while driving      PLACE[landmark]   passing it        MOOD[key]   everything else (see SelfTalk.js)
const W = (th, en, x = {}) => ({ who: 'player', th, en, tone: 'whisper', ...x }); // under his breath (voiced)
const Y = (th, en, x = {}) => ({ who: 'player', th, en, ...x });
const T = (th, en, x = {}) => ({ who: 'player', th, en, tone: 'thought', ...x }); // only in his head

export const REACT = {
  hardBrake: [[Y('เฮ้ย!', 'Whoa!', { tone: 'shout' })], [Y('เกือบไปแล้ว…', 'That was close...')], [W('เบรกก็ดื้อ คนขับก็ง่วง เข้ากันดี', 'Sticky brakes, sleepy driver. A good match.')], [Y('ชิบหาย… มองทางสิต้น', 'Shit... watch the road, Ton.')]],
  swerve: [[Y('ไอ้เหี้ย!', 'Fuck!', { tone: 'shout' })], [Y('อะไรวะนั่น', 'What the hell was that?')], [W('มือลื่นไปหมดแล้ว', 'My hands are all sweat.')]],
  nearCrash: [[Y('ตายห่าแล้ว!', 'Oh, hell!', { tone: 'shout' })], [W('อากงต้องด่าเช็ดแน่', "Ah Kong is going to murder me.")], [W('ค่าซ่อมหมดนี่ ขับกี่คืนถึงจะพอวะ', 'How many nights will I drive to pay for that?')]],
  nearFall: [[Y('เกือบลงข้างทางแล้ว…', 'Nearly went off the road...')], [W('มือสั่นไปหมดแล้วเนี่ย', 'Look at my hands shake.')]],
};

export const PLACE = {
  sala1: [[W('ศาลานี้… ตอนเด็กรอรถโรงเรียนกับแม่ตรงนี้', 'This sala... I used to wait for the school bus here with Mum.')], [W('เมื่อกี้เหมือนมีคนนั่งอยู่ ไม่มอง ไม่มอง', "Looked like someone was sitting there. Not looking. Not looking.")], [T('ม้านั่งในศาลามันเปียก ทั้งที่ฝนไม่ตก', 'The bench in there is wet, and it has not rained.')]],
  spiritCluster1: [[W('ศาลพระภูมิเก่า เขาเอามาทิ้งรวมกันตรงนี้หมด', 'Old spirit houses. This is where people dump them.')], [T('ตุ๊กตาในศาลมันหันหน้าออกถนนทุกตัวเลย', 'Every little figure in there is facing the road.')]],
  accidentCurve: [[W('โค้งร้อยศพ… ค่อย ๆ ไป', 'Hundred Corpses Curve... easy does it.')], [T('พวงมาลัยใหม่กว่าเมื่อคืน ใครเอามาแขวน', 'Those garlands are fresher than last night. Who hangs them?')], [W('พ่อเคยบอก โค้งนี้ให้มองปลายทาง อย่ามองราว', 'Dad used to say: on this bend look at the exit, never the rail.')]],
  bridge: [[W('น้ำข้างล่างเงียบเกินไป', "The water's too quiet down there.")], [W('ห้วยเงียบ ชื่อก็บอกอยู่แล้ว', 'Silent Creek. Well, they did warn us.')]],
  noodleShop: [[W('ร้านโจ๊กยังเปิดอยู่ ไฟดวงเดียวในป่าทั้งป่า', "The congee shop's open. One light in the whole forest.")], [W('ได้กลิ่นขิงมาแต่ไกลเลย', 'I can smell the ginger from here.')]],
  busStop: [[W('ป้ายรถเมล์ ไม่มีสายไหนผ่านมายี่สิบปีแล้ว', 'A bus stop. No bus has come by in twenty years.')], [T('ตารางเดินรถยังแปะอยู่ เที่ยวต่อไป ตีสอง', "The timetable's still up. Next bus: two a.m.")]],
  bananaGrove: [[W('ดงกล้วย… ผ่านให้เร็วหน่อยดีกว่า', "The banana grove... let's not hang about.")], [T('ลมไม่พัด แล้วใบมันไหวได้ยังไง', "There's no wind. So what's moving the leaves?")]],
  forestTemple: [[W('วัดร้าง ระฆังยังอยู่ ไม่มีใครกล้าขโมย', 'An abandoned temple with its bell still there. No thief is that brave.')], [W('สาธุ ขอผ่านทางครับ', 'Just passing through, with respect.')]],
  sala2: [[T('ศาลาหลังนี้ไฟติดเอง ไม่มีสายไฟมาถึงด้วยซ้ำ', "That sala's lit. There isn't even a cable running to it.")], [W('ศาลาอีกแล้ว ขับวนอยู่ที่เดิมหรือเปล่าวะ', 'Another sala. Am I going in circles?')]],
  elephantCrossing: [[W('ทางช้างผ่าน… ช้างน่ะไม่กลัวหรอก กลัวอย่างอื่น', "Elephant crossing... it's not the elephants I'm afraid of.")]],
  marketLamp: [[W('อีกสี่ห้าชั่วโมงตลาดก็เปิด จะมีคนสักที', 'Market opens in a few hours. Real people, finally.')]],
  fatherLamp: [[W('ไฟต้นสุดท้ายแล้ว ต่อจากนี้มืดตลอด', 'Last streetlight. Nothing but dark after this.')], [T('ใต้เสาไฟต้นนี้ เหมือนเคยยืนรอใครสักคน', 'I feel I once stood waiting for someone under this lamp.')]],
};

export const MOOD = {
  // nobody in the car, a stretch of road
  alone: [
    [W('เงียบดีเหมือนกัน… ไม่ เงียบเกินไป', 'Nice and quiet... no. Too quiet.')],
    [W('กรุงเทพฯ ดึกแค่ไหนก็มีเสียงรถ ที่นี่ได้ยินแต่ใจตัวเอง', "In Bangkok there's traffic all night. Here I only hear my own heart.")],
    [W('เจ็ดปี ถนนเส้นนี้ไม่เปลี่ยนเลย หลุมเดิมทุกหลุม', "Seven years and this road hasn't changed. Same potholes, every one.")],
    [W('ขับไป คิดไป… คิดไปก็ง่วงไป หยุดคิดดีกว่า', 'Drive and think. Think and get sleepy. Better stop thinking.')],
    [W('คนปกติเขานอนกันหมดแล้ว', 'Normal people are asleep.')],
    [W('ถ้าเดือนนี้ไม่ช็อต ป่านนี้นอนอยู่ห้องเช่าแล้ว', "If I weren't broke this month I'd be in bed right now.")],
  ],
  father: [
    [W('พ่อขับกะดึกแบบนี้มาได้ยังไงตั้งหลายปีวะ', 'How did Dad do nights like this for all those years?')],
    [W('ตอนเด็กนึกว่าพ่อไม่อยากอยู่บ้าน… ที่แท้ก็ทำงาน', "As a kid I thought he didn't want to be home. He was just working.")],
    [W('พ่อชอบเคาะพวงมาลัยตามเพลง ผมรำคาญมาก… ตอนนี้ทำเองเฉย', "Dad tapped the wheel to every song. Drove me mad. Now I'm doing it.")],
    [T('ครั้งสุดท้ายที่คุยกัน ผมตะโกนใส่เขา แล้วก็เดินออกมา', 'The last time we spoke, I shouted at him and walked out.')],
    [W('ถ้าพ่อนั่งอยู่ข้าง ๆ คงบ่นว่าขับชิดซ้ายไป', "If Dad were sitting here he'd say I'm hugging the left.")],
  ],
  tired: [
    [W('ตื่นไว้ ต้น… ตื่นไว้', 'Stay awake, Ton... stay awake.')],
    [W('เมื่อกี้ผ่านหลักกิโลไปแล้วเหรอ… จำไม่ได้เลย', "Did I pass the kilometre stone already? I don't remember it.")],
    [W('ตาซ้ายจะหลับแล้ว ตาขวายังสู้อยู่', "The left eye's going. The right one's still fighting.")],
    [W('กินขนมสักหน่อย ปากขยับแล้วจะได้ไม่หลับ', 'A few crisps. Nobody falls asleep chewing.')],
    [W('ขออีกคันเดียว แล้วจะไปพัก', 'One more fare, then I rest.')],
  ],
  scared: [ // a fright is just over
    [W('โอเค… อันนี้ไม่มีในใบสมัครงาน', "Okay... that wasn't in the job advert.")],
    [W('ค่าแรงคืนนี้ต้องบวกเพิ่มอีกสามเท่า', "Tonight's pay had better be triple.")],
    [W('ไม่เห็น ไม่ได้ยิน ไม่รู้จักกัน', "Didn't see it, didn't hear it, never met it.")],
    [W('หายใจ… หายใจเข้า… เออ ยังหายใจอยู่', "Breathe... in... good, I'm still breathing.")],
    [W('พรุ่งนี้ไปเป็นยามดีกว่า… ไม่ อันนั้นก็กะดึก', "Tomorrow I'll get a job as a guard. No... they do nights as well.")],
    [W('ใจเต้นแรงขนาดนี้ ไม่ต้องกินกาแฟแล้ว', "With a pulse like this, who needs coffee?")],
  ],
  whisperAboard: [ // with somebody in the car while the night presses in
    [W('อย่ามองข้างหลัง… ขับไป', "Don't look back... just drive.")],
    [W('กฎของอากง… จำไว้ จำไว้', "Ah Kong's rules... remember them.")],
    [W('มือเย็นไปหมดเลย', 'My hands have gone cold.')],
  ],
  noise: [ // straight after a sound that was really there
    [W('…ลมใช่ไหม บอกว่าลมที', "...that was the wind, right? Tell me it was the wind.")],
    [W('ท้ายรถมีอะไรดัง หรือยางอะไหล่มันกลิ้ง', 'Something in the boot. The spare wheel rolling about, maybe.')],
    [W('ได้ยินใช่ไหม… ถามใครวะ อยู่คนเดียว', "Did you hear that? ...Who am I asking? I'm alone.")],
    [W('รถเก่า เสียงมันเยอะ แค่นั้นแหละ', "Old car. Lots of noises. That's all it is.")],
  ],
  poor: [
    [W('เงินแค่นี้ เติมน้ำมันยังไม่เต็มเลย', "That won't even fill the tank.")],
    [W('กินโจ๊กก็จะเหลือค่าน้ำมันไม่พอ… ป้าเล็กคงให้เซ็น', "Congee or petrol. Auntie Lek will put it on the tab.")],
  ],
  rich: [
    [W('วันนี้ได้เยอะกว่าที่คิด นับไปก็ใจไม่ดีไป', "More than I expected tonight. Somehow counting it makes me nervous.")],
    [W('ค่าเช่าห้องเดือนนี้ได้แล้วครึ่งนึง', "That's half of this month's rent.")],
  ],
  rain: [
    [W('ฝนลงแล้ว ถนนลื่น ใจเย็น ๆ', 'Here comes the rain. Slippery now. Take it easy.')],
    [W('ฝนตกแบบนี้ ใครมันจะออกมาโบกรถ… ก็มีทุกคืน', "Who'd hail a cab in this rain? And yet, every night, someone does.")],
  ],
  fog: [
    [W('หมอกกินไฟหน้าหมดเลย เห็นแค่ฝากระโปรง', "The fog's eating my headlights. I can only see the bonnet.")],
    [W('ขับในหมอก พ่อให้ดูเส้นขอบทาง ไม่ใช่ดูไฟ', 'In fog, Dad said, follow the edge line and not the light.')],
  ],
  hour24: [[W('เที่ยงคืนแล้ว… ครึ่งแรกผ่านไปได้', 'Midnight. I got through the first half.')], [W('เที่ยงคืน เวลาของเขาแล้ว', 'Midnight. Their time now.')]],
  hour27: [[W('ตีสาม เวลาที่คนตายเยอะที่สุด… ใครบอกวะ จำได้แต่เรื่องแบบนี้', 'Three a.m. The hour most people die. Why do I only remember things like that?')], [W('ตีสามแล้ว อย่าเพิ่งเผลอ', 'Three o\'clock. Not a good time to doze off.')]],
  hour29: [[W('ขอบฟ้าเริ่มจางแล้ว อีกนิดเดียว', "The sky's getting pale. Not long now.")]],
  // just after a drop-off
  sentHuman: [
    [W('คนเป็น ๆ แค่บอกขอบคุณ ก็ใจชื้นแล้ว', 'One living person says thank you, and the whole night feels better.')],
    [W('ถึงบ้านปลอดภัยไปหนึ่ง', "That's one home safe.")],
    [W('ไฟบ้านเขาเปิดรออยู่ด้วย… ดีจัง', "They'd left a light on for them. Must be nice.")],
  ],
  sentGhost: [
    [W('ไปดีนะครับ', 'Go in peace.')],
    [W('เบาะหลังยังเย็นอยู่เลย', 'The back seat is still cold.')],
    [W('ลงรถไปแล้ว ทำไมรถไม่เบาขึ้นเลยวะ', "They got out. So why doesn't the car feel any lighter?")],
    [W('ผมไปส่งคนตาย แล้วรับเงินเขาด้วย… งานอะไรวะเนี่ย', 'I drive the dead home and take their money. What kind of job is this?')],
  ],
  dirty: [[W('กระจกเลอะขนาดนี้ ใครจะเชื่อว่าผมขับดี', "With a windscreen like that, who'd believe I can drive?")]],
  dented: [[W('บุบอีกแล้ว ขอโทษนะไอ้เขียวเหลือง', 'Another dent. Sorry, old girl.')], [W('เสียงมันแปลก ๆ อย่าเพิ่งพังนะ ขอถึงเช้าก่อน', "She sounds wrong. Hold together till morning, please.")]],
  fold: [[W('เอ๊ะ… ถึงแล้วเหรอ ถนนมันสั้นลงได้ด้วย', "Huh... already? Since when do roads get shorter?")], [W('ทางนี้อีกแล้ว ไม่ถามแล้วก็ได้', "This bit of road again. Fine. I'll stop asking.")]],
  full: [[W('อิ่มแล้วโลกดูน่ากลัวน้อยลงเยอะ', 'The world is a lot less scary on a full stomach.')], [W('โจ๊กชามเดียว เหมือนได้นอนสองชั่วโมง', 'One bowl, and it feels like two hours of sleep.')]],
};
