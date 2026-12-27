// What makes each passenger a person between the scripted beats (played by src/game/ride/Life.js, one at a time, with
// silence around it): how they take his driving, what they see outside, that they remember what he told them, that they
// notice he is falling asleep. Everybody speaks their own way (age, home, work). Lines: see SCHEMA.md.
//   brake crash fast honk   [Line]  a reaction (another one each time, never the same twice in a night)
//   at      { landmark: [Line] }   passing it
//   back    { reply key: [Line] }  later on they come back to what Ton answered them (data/talk.js `asks`)
//   smooth rough   [Line]  near the end, about how he drove · tired [Line]  he is nodding off
//   wait    { act, every }         what they do while they wait at the roadside (humanoid action)
const P = (th, en, x = {}) => ({ who: 'passenger', th, en, ...x });
const Y = (th, en, x = {}) => ({ who: 'player', th, en, ...x });

export const PAX = {
  // market woman, 58: warm, nosy, never stops counting things
  sri: {
    wait: { act: 'lookAround', every: 7 },
    brake: [P('ตายแล้ว! พ่อหนุ่ม ป้าใจจะวาย', 'Good grief! Young man, my heart!', { tone: 'shout' }), P('ตะกร้าป้า… เดี๋ยว ๆ เก็บก่อน', "My basket... wait, let me pick it up."), P('เบรกทีนึง ป้าแก่ลงปีนึงนะเนี่ย', 'Every time you brake I age a year.')],
    crash: [P('ว้าย! ชนอะไรน่ะ!', 'Eek! What did we hit?!', { tone: 'shout' }), P('พริกแกงป้าแตกหมดแล้วมั้ง', "I bet every bag of my curry paste has burst.")],
    fast: [P('ช้า ๆ ลูก บ้านป้าไม่หนีไปไหนหรอก', "Slow down, dear. My house isn't running away.")],
    honk: [P('บีบไว้แหละดี ให้เขารู้ว่าเรามา', 'Good, honk. Let them know we are coming.')],
    at: {
      accidentCurve: [P('ตรงนี้… ป้าไม่เคยผ่านแล้วไม่ไหว้เลย', "This bend... I've never once passed it without a wai."), P('สาธุ', 'Amen.', { action: 'wai' })],
      noodleShop: [P('ร้านเล็กเขายังเปิดนะ สงสัยหลับคาเก้าอี้อีกตามเคย', "Lek's still open. Asleep in her chair as usual, I bet.", { emotion: 'smile' })],
    },
    back: {
      kong: [P('อยู่กับอากงน่ะ แกด่าก็อย่าไปถือ แกด่าทุกคนที่แกรัก', "If Ah Kong shouts at you, don't mind it. He shouts at everyone he loves.")],
      first: [P('คืนแรกแท้ ๆ ยังไม่หนีกลับบ้าน ใช้ได้นี่เรา', "Your first night and you haven't run home yet. Not bad.", { emotion: 'smile' })],
      silent: [P('ป้าพูดมากไปใช่ไหม… บ้านป้ามันเงียบน่ะ', "I talk too much, don't I... it's quiet at my house.", { emotion: 'sad' })],
    },
    smooth: [P('ขับนุ่มกว่าคนก่อนเยอะเลย ป้าเกือบหลับแน่ะ', 'You drive much softer than the last one. I nearly dozed off.', { emotion: 'smile' })],
    rough: [P('คราวหน้าป้านั่งสองแถวก็ได้นะ…', "Next time I'll... maybe take the songthaew.")],
    tired: [P('ตาจะปิดแล้วนั่น! กินอะไรมาบ้างหรือยังเรา', "Your eyes are closing! Have you eaten anything?")],
  },
  // rubber tapper, 58: dry, southern, up all night all his life
  chuen: {
    wait: { act: 'smoke', every: 22 },
    brake: [P('ฮึ่ย! ไม่ได้ขนกระสอบนะเว้ย', "Hey! You're not hauling sacks here.", { tone: 'shout' }), P('หัวลุงโหม่งกระจกหมดแล้ว', 'I nearly headed the windscreen.')],
    crash: [P('ชนเข้าไป! รถอากงนะนั่น ไม่ใช่รถเอ็ง', "Go on, hit it! That's Ah Kong's car, not yours.", { tone: 'shout' })],
    fast: [P('จะรีบไปไหน ต้นยางมันยืนรอของมันอยู่แล้ว', "What's the rush? Rubber trees stand and wait.")],
    honk: [P('บีบทำไม… เห็นอะไรเหรอ', 'What are you honking at... did you see something?', { emotion: 'fear' })],
    at: {
      noodleShop: [P('โจ๊กป้าเล็กน่ะเด็ด แต่กาแฟอย่าไปสั่งเชียว', "Lek's congee is the best. Don't ever order the coffee.")],
      bananaGrove: [P('ตรงนี้ลุงไม่หันไปมองนะ แนะนำเฉย ๆ', "I don't look over there. Just a friendly tip.", { tone: 'whisper' })],
    },
    back: {
      money: [P('หาเงินใช้หนี้เหรอ… ลุงกรีดยางใช้หนี้มายี่สิบปี ยังไม่หมดเลย', "Working off a debt, eh... twenty years of tapping and mine's still there.")],
      home: [P('กลับบ้านน่ะดีแล้ว เจ็ดปีมันนาน… คนรอมันแก่', "It's good you came home. Seven years is long... the ones who wait get old.")],
      silent: [P('ไม่บอกก็ไม่เป็นไร คนขับกะดึกมีเรื่องทุกคนแหละ', 'Keep it to yourself, fine. Every night driver has a story.')],
    },
    smooth: [P('มือเท้าเบาดีนี่ เคยขับมาก่อนเหรอ', 'Light hands and feet. You have done this before?'), Y('พ่อสอนครับ', 'My dad taught me.')],
    rough: [P('ลุงเดินไปก็ได้นะ จริง ๆ', 'I could walk, you know. Honestly.')],
    tired: [P('ง่วงล่ะสิ ลุงรู้ คนอดนอนมันจะเงียบแบบนี้แหละ', "Sleepy, aren't you. I know that kind of quiet.")],
  },
  // dead a year, 24: soft, wet, slow; waits for someone who never came back
  womanWhite: {
    brake: [P('คืนนั้นเขาก็เบรกแบบนี้ค่ะ…', 'He braked just like that, that night...', { tone: 'whisper' }), P('ไม่เป็นไรค่ะ หนูไม่เจ็บแล้ว', "It's all right. It doesn't hurt any more.", { tone: 'whisper' })],
    crash: [P('เสียงนี้… หนูจำได้', 'That sound... I remember it.', { tone: 'whisper' })],
    fast: [P('เขาก็ขับเร็วแบบนี้…', 'He drove this fast, too...', { tone: 'whisper' })],
    at: {
      bridge: [P('น้ำข้างล่างเย็นนะคะ… เย็นมากเลย', "The water down there is cold... so cold.", { tone: 'whisper' })],
      noodleShop: [P('ร้านนั้น… เราเคยแวะด้วยกัน เขาสั่งไข่สองฟอง', 'That shop... we stopped there once. He ordered two eggs.', { emotion: 'sad' })],
    },
    back: {
      yes: [P('คนที่รอคุณอยู่… อย่าให้เขารอนานนะคะ', "The one who's waiting for you... don't let them wait long.", { emotion: 'sad' })],
      no: [P('ไม่มีใครรอ… งั้นเราก็เหมือนกันสิคะ', 'Nobody waiting... then we are the same.', { tone: 'whisper' })],
      silent: [P('ไม่ตอบ… เขาก็เงียบแบบนี้ค่ะ', 'No answer... he went quiet like that as well.', { tone: 'whisper' })],
    },
    smooth: [P('ขับช้าดีจังค่ะ… ถ้าคืนนั้นเป็นคุณก็คงดี', 'You drive so gently... I wish it had been you that night.', { emotion: 'sad' })],
    rough: [P('ขับแบบนี้… เดี๋ยวก็ได้มาอยู่ด้วยกันหรอกค่ะ', "Drive like this... and you'll be joining us soon.", { tone: 'ghost' })],
    tired: [P('หลับเถอะค่ะ… หลับแล้วไม่เจ็บเลย', 'Go to sleep... it does not hurt at all.', { tone: 'ghost' })],
  },
  // nurse, 28, burned in 1985: proper, polite, still on duty
  kaew: {
    brake: [P('คนไข้บนเปลจะตกค่ะ!', 'The patient will fall off the stretcher!'), P('ค่อย ๆ นะคะ ขวดน้ำเกลือแกว่งหมดแล้ว', 'Gently, please. The drip bottles are swinging.')],
    crash: [P('มีใครบาดเจ็บไหมคะ… ดิฉันดูให้ได้', 'Is anyone hurt? I can take a look.')],
    fast: [P('รถพยาบาลยังไม่ขับเร็วขนาดนี้เลยค่ะ', "Even the ambulance doesn't go this fast.")],
    at: {
      forestTemple: [P('ศพที่ไม่มีญาติ เราส่งมาวัดนี้ค่ะ', 'The ones nobody claims, we send to this temple.', { tone: 'whisper' })],
      marketLamp: [P('ตลาดนี้… ปีที่แล้วยังเป็นทุ่งอยู่เลยนะคะ', 'This market... it was still a field last year.')],
    },
    back: {
      sleep: [P('อดนอนสามคืนติด หัวใจจะเต้นไม่เป็นจังหวะนะคะ ดิฉันเห็นมาเยอะ', "Three nights without sleep and the heart loses its rhythm. I've seen it often.")],
      fine: [P('ที่ว่าไหวน่ะ… คนไข้ดิฉันก็พูดแบบนี้ทุกคนค่ะ', 'You said you were fine... so do all my patients.')],
      silent: [P('ไม่ต้องตอบก็ได้ค่ะ ดิฉันจับชีพจรดูก็รู้', "You needn't answer. Your pulse would tell me.", { tone: 'whisper' })],
    },
    smooth: [P('ขับนิ่งดีค่ะ คนไข้หลับสบาย', 'Very steady. The patients are sleeping well.')],
    rough: [P('คราวหน้าดิฉันขอเรียกรถโรงพยาบาลนะคะ', "Next time I'll ask for the hospital car.")],
    tired: [P('คุณคะ… คุณคะ ลืมตาค่ะ มองดิฉัน… ไม่ อย่ามองค่ะ', "Sir... sir, open your eyes, look at me... no. Don't.", { emotion: 'fear' })],
  },
  // drunk uncle, 63, from the north-east: loud, sad under it
  piak: {
    wait: { act: 'stagger', every: 7 },
    brake: [P('เฮ้ย! ลุงยังไม่อยากตายนะเว้ย', 'Hey! I don’t want to die yet!', { tone: 'shout' }), P('โอ๊ย… เหล้าจะขึ้นมาแล้วเนี่ย', 'Ohh... the whisky is on its way back up.'), P('เบรกแบบนี้ ลุงสร่างเลย', "Brake like that and I'm sober.")],
    crash: [P('ชนควายเหรอ! ควายใครวะ', 'Was that a buffalo? Whose buffalo?', { tone: 'shout' })],
    fast: [P('ซิ่งเลยไอ้น้อง! …เอ้ย ไม่เอา ช้า ๆ', 'Floor it, kid! ...No, wait. Slow, slow.')],
    honk: [P('บีบให้ลุงเหรอ ขอบใจเด้อ', 'Was that for me? Thanks, kid.', { emotion: 'smile' })],
    at: {
      forestTemple: [P('วัดนั่นลุงเคยบวชนะ สามวัน… หนีไปกินเหล้า', 'I was a monk in there once. Three days... then I ran off for a drink.', { emotion: 'smile' })],
      sala2: [P('ศาลานี้ลุงนอนประจำ ยุงมันรู้จักชื่อลุงหมดแล้ว', 'I sleep in that sala all the time. The mosquitoes know my name.')],
    },
    back: {
      human: [P('บอกว่าเป็นคนใช่ไหม… จับแขนหน่อยดิ๊ เออ อุ่นดี', 'Said you were human, right... give me your arm. Yeah. Warm.')],
      joke: [P('เมื่อกี้ที่ว่าไม่แน่ใจ… ล้อเล่นใช่ไหมวะ', "What you said, about not being sure... that was a joke, right?", { emotion: 'fear' })],
      silent: [P('ลุงถามแล้วไม่ตอบ ลุงกลัวนะเนี่ย พูดอะไรหน่อย', "I asked you something and you never answered. I'm scared here. Say something.")],
    },
    smooth: [P('ขับดีเว้ย ลูกสาวลุงยังขับไม่ได้ครึ่งเลย', "You're good. My daughter's not half the driver you are.")],
    rough: [P('ลุงเมาหรือเอ็งเมาวะเนี่ย', 'Is it me who is drunk, or you?')],
    tired: [P('เฮ้ย ๆ อย่าหลับ! มีลุงหลับคนเดียวก็พอแล้ว', "Oi, don't you sleep! One of us sleeping is plenty.", { tone: 'shout' })],
  },
  // schoolboy, 9, dead: polite, curious, says terrible things plainly
  boyM: {
    brake: [P('พี่ครับ… ตอนนั้นไม่มีเสียงเบรกเลย', "Mister... that time, there wasn't any braking at all."), P('ผมตัวลอยเลย', 'I flew up!', { emotion: 'smile' })],
    crash: [P('โครม… เหมือนวันนั้นเลยครับ', 'Bang... just like that day.', { tone: 'whisper' })],
    fast: [P('ครูบอกว่าต้องสี่สิบนะครับ แถวโรงเรียน', 'Teacher says forty near the school.')],
    honk: [P('บีบอีกทีได้ไหมครับ', 'Can you honk again?', { emotion: 'smile' })],
    at: {
      elephantCrossing: [P('ผมเคยเห็นช้างตรงนี้ มันหยุดให้ผมข้ามด้วย', 'I saw elephants here. They stopped to let me cross.', { emotion: 'smile' })],
      marketLamp: [P('แม่ซื้อขนมครกให้ตรงนี้ทุกวันศุกร์ครับ', 'Mum buys me coconut cakes here on Fridays.')],
    },
    back: {
      like: [P('พี่บอกว่าชอบเลขใช่ไหม… เจ็ดบวกเจ็ดเท่ากับสิบสี่ วันที่สิบสี่ไง', 'You said you liked maths... seven plus seven is fourteen. The fourteenth.')],
      hate: [P('พี่ก็ไม่ชอบโรงเรียนเหมือนกันเหรอ แต่ผมอยากไปนะ', "So you didn't like school either. I'd like to go, though.", { emotion: 'sad' })],
      silent: [P('พี่ไม่คุยกับเด็กเหรอครับ… ไม่มีใครคุยกับผมเลย', "Don't you talk to kids? ...Nobody talks to me.", { emotion: 'sad' })],
    },
    smooth: [P('พี่ขับดีครับ ผมไม่เวียนหัวเลย', "You drive nicely. I don't feel sick at all.")],
    rough: [P('พี่ครับ ผมไม่อยากโดนอีกรอบ', "Mister, I don't want it to happen again.", { tone: 'whisper' })],
    tired: [P('พี่ง่วงเหรอ คนที่ขับรถรับส่งก็ง่วงแบบนี้แหละ', 'Are you sleepy? So was the man who drove the school van.', { tone: 'whisper' })],
  },
  // conscript, 21, drowned: army manners, homesick
  soldier: {
    wait: { act: 'lookAround', every: 9 },
    brake: [P('เฮ้ย! …ขอโทษครับพี่ มันหลุดปาก', 'Shit! ...Sorry, sir. Slipped out.', { tone: 'shout' }), P('ครูฝึกผมยังเบรกนุ่มกว่านี้เลยครับ', 'Even my drill sergeant brakes softer than that.')],
    crash: [P('หมอบ! …อ๋อ ชนขอบทาง', 'Down! ...oh. Just the kerb.', { tone: 'shout' })],
    fast: [P('อย่าเร็วก่อนถึงสะพานนะครับ… พวกผมมากันคันใหญ่ก็ไม่รอด', "Not fast near a bridge, sir... we were in a big truck and it didn't help.")],
    at: {
      noodleShop: [P('ผมอยากกินโจ๊กครับ… แต่กินแล้วมันไหลออกหมด', "I'd love some congee... but it just runs back out.", { tone: 'whisper' })],
      busStop: [P('ถ้าได้ลาพัก ผมจะนั่งรถเมล์จากป้ายนี้กลับบ้านครับ', "When I get leave, I'll catch the bus home from this stop.", { emotion: 'smile' })],
    },
    back: {
      army: [P('พี่เคยเป็นทหารเหมือนกัน งั้นพี่คงรู้ ว่ายืนยามมันเหงา', 'You did your service too. Then you know how lonely guard duty is.')],
      black: [P('จับได้ใบดำ… โชคดีนะครับพี่ โชคดีจริง ๆ', 'You drew the black card... you were lucky, sir. Really lucky.', { emotion: 'sad' })],
      silent: [P('พี่เงียบเหมือนจ่าผมเลยครับ', "You're as quiet as my sergeant.")],
    },
    smooth: [P('ขับดีมากครับ ไปขับให้ผู้พันได้เลย', 'Very good driving. You could drive for the colonel.', { emotion: 'smile' })],
    rough: [P('ผมว่า… เดินเท้าเข้าค่ายยังปลอดภัยกว่าครับพี่', 'I think... marching would be safer, sir.')],
    tired: [P('พี่ครับ! ห้ามหลับในหน้าที่!', 'Sir! No sleeping on duty!', { tone: 'shout' })],
  },
  // from another century: old-fashioned, gentle, hungry for company
  nuan: {
    brake: [P('อุ๊ย… เกวียนพ่อฉันยังนุ่มกว่านี้จ้ะ', "Oh... my father's oxcart was softer than this."), P('ไม่เจ็บหรอกจ้ะ ฉันไม่เจ็บอะไรมานานแล้ว', "It doesn't hurt, dear. Nothing has for a long time.", { tone: 'whisper' })],
    crash: [P('ไม้หักหรือจ๊ะ… หรือกระดูก', 'Was that wood breaking... or bone?', { tone: 'whisper' })],
    fast: [P('เร็วขนาดนี้ มองดอกไม้ไม่ทันเลย', "So fast I can't see the flowers.")],
    at: {
      forestTemple: [P('ฉันเคยใส่บาตรที่วัดนี้ทุกเช้า พระท่านไม่อยู่กันแล้ว', 'I gave alms here every morning. The monks are all gone now.', { emotion: 'sad' })],
      marketLamp: [P('ผู้คนเดี๋ยวนี้เขานุ่งอะไรกันจ๊ะ', 'What do people wear nowadays?')],
    },
    back: {
      love: [P('เขาคนนั้นของเธอ… ถ้ายังมีลมหายใจ ก็ไปหาเขาเสียสิจ๊ะ', 'That someone of yours... while they still breathe, go to them.', { emotion: 'sad' })],
      none: [P('ไม่มีใครเหมือนกัน… เธอนั่งเป็นเพื่อนฉันไปเรื่อย ๆ ก็ได้นะ', 'Nobody, just like me... you could keep me company for ever, you know.', { tone: 'whisper', emotion: 'smile' })],
      silent: [P('หนุ่มสมัยนี้ขี้อายกันจริง', 'Young men these days are so shy.', { emotion: 'smile' })],
    },
    smooth: [P('นั่งรถเธอเหมือนนั่งเรือเลยจ้ะ', 'Riding with you is like being in a boat.', { emotion: 'smile' })],
    rough: [P('เธออยากไปอยู่กับฉันเร็ว ๆ หรือจ๊ะ', 'Are you in such a hurry to join me?', { tone: 'ghost', emotion: 'smile' })],
    tired: [P('พิงฉันก่อนก็ได้จ้ะ… ตักฉันว่าง', 'Rest on me if you like... my lap is empty.', { tone: 'ghost' })],
  },
  // forest monk, 44: calm, dry humour
  monk: {
    wait: { act: 'lookAround', every: 14 },
    brake: [P('สติ โยม สติ', 'Mindfulness. Mindfulness.'), P('อาตมาเพิ่งสวดจบ เบรกทีเดียวเริ่มใหม่เลย', "I'd just finished a chant. One brake and I'm back at the start.", { emotion: 'smile' })],
    crash: [P('ไม่เป็นไรโยม บาตรบุบ ใจไม่บุบ', "Never mind. A dent in the bowl, none in the heart.")],
    fast: [P('โยมรีบไปไหน ความตายน่ะ ไม่ต้องรีบก็ถึง', "What's the hurry? Death can be reached without rushing.")],
    honk: [P('เสียงแตรก็เตือนสติได้เหมือนระฆัง', 'A horn can wake the mind as well as a bell.')],
    at: {
      elephantCrossing: [P('ช้างป่าน่ะ โยมไม่กวนมัน มันก็ไม่กวนโยม ผีก็เหมือนกัน', "Leave the wild elephants be and they leave you be. Ghosts are no different.")],
      sala2: [P('อาตมาปักกลดหลังศาลานั้นสามคืน มีคนมาฟังสวดเยอะเชียว… ไม่เห็นตัวหรอก', "I camped behind that sala three nights. Quite a crowd came to hear the chants... I never saw them, though.")],
    },
    back: {
      merit: [P('ที่โยมว่าไม่ค่อยได้ทำบุญ… มาขับรถรับส่งแบบนี้ก็บุญแล้ว', 'You said you rarely make merit... driving them home like this is merit.')],
      believe: [P('โยมว่าไม่รู้จะเชื่ออะไร นั่นแหละ เริ่มถูกแล้ว', "You said you don't know what to believe. That's the right place to start.", { emotion: 'smile' })],
      silent: [P('ความเงียบของโยมก็เป็นคำตอบที่ดี', 'Your silence was a good answer, too.')],
    },
    smooth: [P('ขับรถใจเย็นอย่างนี้ เหมือนเดินจงกรมเลยโยม', 'Driving this calmly is like walking meditation.')],
    rough: [P('อาตมาภาวนาทั้งทางเลยนะ… ให้โยมนั่นแหละ', "I prayed the whole way... for you, in fact.", { emotion: 'smile' })],
    tired: [P('โยม ลืมตา หายใจเข้ายาว ๆ… พุท… โธ', 'Open your eyes. A long breath in... Bud... dho.')],
  },
  // luk thung singer, 50, dead: showman, always on stage
  saman: {
    wait: { act: 'smoke', every: 16 },
    brake: [P('โอ้โห! เบรกตรงจังหวะกลองพอดี', 'Oho! You braked right on the drumbeat.', { emotion: 'smile' }), P('วิกผมเลื่อนหมดแล้วน้อง', "You've shifted my wig, kid.")],
    crash: [P('คืนนั้นรถวงดนตรีก็โครมแบบนี้… แล้วเพลงก็หยุด', 'The band truck went bang like that... and the music stopped.', { emotion: 'sad' })],
    fast: [P('ช้าหน่อยน้อง คนดูเขารอได้ ดาราต้องมาสาย', 'Easy, kid. The audience can wait. A star arrives late.')],
    honk: [P('แตรเสียงฟาชาร์ป เข้ากับลูกคอผมพอดี', 'That horn is an F sharp. Goes with my vibrato.')],
    at: { marketLamp: [P('ลานตลาดนี้ ผมเคยเล่นจนไฟดับ คนยังไม่ยอมกลับบ้าน', 'I played this market square till the power went. Nobody would go home.', { emotion: 'smile' })] },
    back: {
      sing: [P('เมื่อกี้ว่าร้องเพลงในห้องน้ำใช่ไหม ดาราใหญ่ทุกคนเริ่มตรงนั้นแหละ', 'You sing in the bathroom, you said. Every big star began there.')],
      no: [P('คนร้องเพลงไม่เป็นไม่มีหรอก มีแต่คนไม่มีใครฟัง', "There's no one who can't sing. Only people nobody listens to.", { emotion: 'sad' })],
      silent: [P('ถามแล้วเงียบ… เหมือนคนดูคืนสุดท้ายเลย', 'I asked and got silence... just like my last audience.')],
    },
    smooth: [P('ขับนิ่มแบบนี้ ผมจ้างไปขับรถวงเลย', "Drive this smoothly and I'd hire you for the band truck.")],
    rough: [P('ผมตายมาครั้งนึงแล้วนะน้อง… บนเวทีน่ะ หมายถึงบนเวที', "I've died once already, kid... on stage. I mean on stage.")],
    tired: [P('อย่าหลับสิ! เดี๋ยวผมร้องให้ฟังจนถึงเลย', "Don't you nod off! I'll sing till we get there.", { emotion: 'smile' })],
  },
  // sticky-rice seller, 50, from Isan: brisk, motherly
  sombat: {
    wait: { act: 'lookAround', every: 6 },
    brake: [P('ป๊าดโธ่! ข้าวเหนียวแม่จะหกหมดแล้ว', "Oh my! There goes my rice!", { tone: 'shout' }), P('จับหวดไว้ก่อน จับหวดไว้ก่อน', 'Hold the steamer, hold the steamer...')],
    crash: [P('ตายแล้ว! รถพังแล้วใครจะพาแม่ไปตลาดล่ะ', 'Heavens! If the car breaks, who gets me to market?', { tone: 'shout' })],
    fast: [P('บ่ต้องฟ้าวลูก ตลาดยังไม่เปิดเด้อ', 'No need to rush, love. The market is not open yet.')],
    at: {
      bananaGrove: [P('ใบตองแม่ตัดจากตรงนี้แหละ ตัดตอนกลางวันนะ กลางคืนบ่เอา', 'I cut my banana leaves here. By day, mind you. Never at night.')],
      sala2: [P('ศาลานี้แม่วางข้าวเหนียวไว้ให้ทุกเช้า หมดทุกเช้า บ่เคยเห็นคนกิน', "I leave a parcel of rice at that sala every morning. It's always gone. I've never seen who eats it.")],
    },
    back: {
      mum: [P('ที่ว่าแม่เสียแล้วน่ะ… งั้นข้าวเหนียวห่อนี้ คิดซะว่าแม่ให้', "You said your mother's gone... then take this rice as if it came from her.", { emotion: 'sad' })],
      rice: [P('ชอบข้าวเหนียวมะม่วงใช่ไหม หน้ามะม่วงมาหาแม่นะ', 'You like it with mango, right? Come and see me in mango season.', { emotion: 'smile' })],
      silent: [P('เงียบ ๆ แบบนี้ ลูกชายแม่ก็เป็น หิวทีไรไม่ยอมบอก', "My boy goes quiet like that. Never says when he's hungry.")],
    },
    smooth: [P('ขับดี ข้าวเหนียวบ่กระเทือนเลย', "Nicely driven. The rice hasn't moved an inch.", { emotion: 'smile' })],
    rough: [P('ข้าวเหนียวแม่กลายเป็นข้าวต้มแล้วมั้งเนี่ย', 'My sticky rice must be porridge by now.')],
    tired: [P('หล่า! ตื่น ๆ เอาข้าวเหนียวเข้าปากก่อน', 'Love! Wake up. Get some rice in your mouth.', { tone: 'shout' })],
  },
  // garland seller, 80: slow, kind, half-remembers everything
  bua: {
    wait: { act: 'lookAround', every: 12 },
    brake: [P('ค่อย ๆ หน่อยลูก ยายกระดูกไม่ดี', 'Gently, dear. My old bones.'), P('มาลัยยายหล่น… ไม่เป็นไร ๆ ยายเก็บเอง', "Dropped my garland... never mind, I'll get it.")],
    crash: [P('โอ๊ย… ยายนึกว่าถึงเวลาแล้วซะอีก', 'Oh... I thought that was my time.')],
    fast: [P('ยายแปดสิบแล้ว ไม่รีบแล้วลูก', "I'm eighty, love. I'm past hurrying.")],
    at: { fatherLamp: [P('ไฟต้นนี้ไม่เคยดับเลย ใครมาเปลี่ยนหลอดก็ไม่รู้', "This lamp has never gone out. I don't know who changes the bulb.", { tone: 'whisper' })] },
    back: {
      old: [P('รถเก่ามันจำทางเองนะลูก ปล่อยให้มันพาไปบ้าง', 'An old car knows the way, dear. Let her lead sometimes.')],
      dunno: [P('ที่ลูกว่าไม่รู้… อีกเดี๋ยวก็รู้แล้วล่ะ', "You said you didn't know... you will, soon enough.", { emotion: 'sad' })],
      silent: [P('ไอ้ชายก็พูดน้อยแบบนี้ ถามอะไรก็ยิ้ม', 'Chai never said much either. You asked, he smiled.', { emotion: 'sad' })],
    },
    smooth: [P('นั่งสบายจัง เหมือนตอนตาแกยังขับให้ยายนั่ง', 'So comfortable. Like when my old man used to drive me.', { emotion: 'smile' })],
    rough: [P('ยายอยากถึงตลาดนะลูก ไม่ใช่ถึงวัด', "I want the market, love. Not the temple yard.")],
    tired: [P('ลูกเอ๊ย ดมมาลัยยายไหม มันหอม จะได้ตื่น', 'Here, love, smell my jasmine. It will wake you.')],
  },
  // bride, 24, only in the mirror: whispering, sure he will come
  bride: {
    brake: [P('ชุดฉัน… ยับหมดแล้วค่ะ', "My dress... it's all creased now.", { tone: 'whisper' }), P('คืนนั้นคนขับก็หลับตาแบบคุณค่ะ', 'The driver closed his eyes too, that night.', { tone: 'ghost' })],
    crash: [P('กระจกแตกอีกแล้ว…', 'The glass has broken again...', { tone: 'whisper' })],
    fast: [P('เร็วอีกก็ได้ค่ะ ฉันรอมานานแล้ว', "Go faster if you like. I've waited so long.", { tone: 'whisper' })],
    at: { marketLamp: [P('ขบวนขันหมากต้องผ่านตรงนี้… ได้ยินเสียงกลองไหมคะ', 'The wedding procession comes this way... do you hear the drums?', { tone: 'whisper' })] },
    back: {
      married: [P('ยังไม่แต่ง… งั้นเก็บดอกมะลิไว้สักดอกนะคะ', 'Not married... then keep one of my flowers.', { emotion: 'smile' })],
      busy: [P('ไม่มีเวลา… เขาก็บอกแบบนั้นค่ะ', "No time... that's what he said, too.", { emotion: 'sad' })],
      silent: [P('คุณไม่ตอบ แต่ฉันเห็นคุณในกระจก… คุณเหงา', "You don't answer, but I see you in the mirror... you're lonely.", { tone: 'whisper' })],
    },
    smooth: [P('ขอบคุณที่ขับเบา ๆ นะคะ มงกุฎฉันไม่หล่นเลย', 'Thank you for driving gently. My crown never slipped.')],
    rough: [P('ถ้าฉันไปไม่ทันฤกษ์… คุณต้องแต่งแทนนะคะ', 'If I miss the hour... you will have to marry me instead.', { tone: 'ghost', emotion: 'smile' })],
    tired: [P('หลับตาแล้วคุณจะเห็นฉันชัดขึ้นค่ะ', 'Close your eyes and you will see me better.', { tone: 'ghost' })],
  },
  // his father: a driver's driver, careful with every word
  somchai: {
    brake: [P('เบรกมันดื้อ เหยียบแล้วต้องย้ำอีกทีนะ', 'She has stubborn brakes. Press, then press again.'), P('ไม่เป็นไร ๆ… ค่อย ๆ', "It's all right, it's all right... easy.")],
    crash: [P('ไม่เป็นไรลูก… เอ่อ น้อง รถมันซ่อมได้', "It's all right, son... I mean, lad. Cars can be mended.", { pause: 0.8 })],
    fast: [P('ลุงเคยรีบแบบนี้ ครั้งเดียว', 'I hurried like this. Just once.', { emotion: 'sad' })],
    back: {
      kong: [P('อากงแกปากร้าย แต่แกตั้งสำรับรอคนขับทุกคืน', "He's got a sharp tongue, but he lays a plate for his driver every night.")],
      dad: [P('พ่อคุณ… คงดีใจนะ ที่เห็นรถยังวิ่งอยู่', 'Your father... he must be glad to see her still running.', { emotion: 'sad' })],
      silent: [P('ไม่ต้องตอบก็ได้ ลุงก็ไม่ค่อยเก่งเรื่องพูด', "You don't have to answer. I was never good at talking either.")],
    },
    smooth: [P('ขับดี… ใครสอนมา คนนั้นคงภูมิใจ', 'You drive well... whoever taught you must be proud.', { emotion: 'smile' })],
    tired: [P('ลดกระจกลงนิดนึงสิ ลมเช้ามันช่วยได้ ลุงทำประจำ', 'Wind the window down a little. The morning air helps. I always did.')],
  },
};
