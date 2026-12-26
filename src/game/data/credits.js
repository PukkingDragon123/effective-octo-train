// CREDITS: rolled from the main menu and after every ending (ENDINGS[id].creditsExtra is
// appended at the end). Sections render in order; each entry is a role/name pair or a
// plain line. Everything is bilingual. Keep "Made by Pukking Dragon" prominent.
//
// CREDITS = [{ id, titleTH, titleEN, entries: [{ roleTH?, roleEN?, name } | { th, en }] }]
// CREDITS_HEADLINE = { th, en }   big card shown first
// CREDITS_CLOSING = { th, en }    last card

export const CREDITS_HEADLINE = { th: 'สร้างโดย Pukking Dragon', en: 'Made by Pukking Dragon' };

export const CREDITS = [
  {
    id: 'game',
    titleTH: 'เกม',
    titleEN: 'Game',
    entries: [
      { th: 'หลอนยันปลายทาง', en: 'Haunted to the Last Stop' },
      { roleTH: 'เกมโดย', roleEN: 'Game by', name: 'Pukking Dragon' },
      { roleTH: 'ออกแบบเกมและกำกับ', roleEN: 'Game Design & Direction', name: 'Pukking Dragon' },
      { roleTH: 'เรื่องและบท', roleEN: 'Story & Script', name: 'Pukking Dragon' },
      { roleTH: 'ภาพ เสียง และดนตรี', roleEN: 'Art, Sound & Music', name: 'Pukking Dragon' },
    ],
  },
  {
    id: 'cast',
    titleTH: 'ตัวละคร',
    titleEN: 'Characters',
    entries: [
      { roleTH: 'ต้น', roleEN: 'Ton', name: 'คนขับกะดึก · the night-shift driver' },
      { roleTH: 'อากง', roleEN: 'Ah Kong', name: 'คนเฝ้าอู่ กม.9 · keeper of the KM 9 garage' },
      { roleTH: 'สมชาย', roleEN: 'Somchai', name: 'พ่อ · father' },
      { roleTH: 'ป้าศรี', roleEN: 'Auntie Sri', name: 'แม่ค้ามาลัยมะลิ · jasmine-garland vendor' },
      { roleTH: 'หญิงชุดขาว', roleEN: 'The Woman in White', name: 'ผู้ที่ยังรอ · still waiting' },
      { roleTH: 'ลุงเปี๊ยก', roleEN: 'Uncle Piak', name: 'นักร้องสมัครเล่น · amateur singer' },
      { roleTH: 'น้องเอ็ม', roleEN: 'Little M', name: 'นักเรียน ป.๓ · third-grader' },
      { roleTH: 'คุณนวล', roleEN: 'Khun Nuan', name: 'นางตานี · the banana-tree spirit' },
      { roleTH: 'หลวงพี่', roleEN: 'Luang Phi', name: 'พระธุดงค์ · wandering monk' },
      { roleTH: 'ลุงสมาน', roleEN: 'Uncle Saman', name: 'สมาน เสียงทอง · Golden-Voice' },
      { roleTH: 'ยายบัว', roleEN: 'Grandma Bua', name: 'แม่ค้าพวงมาลัย · garland seller' },
      { roleTH: 'ป้าเล็ก', roleEN: 'Auntie Lek', name: 'ร้านโจ๊ก · congee shop' },
      { roleTH: 'ยายสปีด', roleEN: 'Yai Speed', name: 'ไม่มีใครวิ่งชนะ · undefeated' },
      { roleTH: 'เจ็ดตน', roleEN: 'The Seven', name: 'นางตานี เปรต ยายสปีด กระสือ ผีกองกอย ควายธนู เสือสมิง · on the road tonight' },
    ],
  },
  {
    id: 'tech',
    titleTH: 'เทคโนโลยีและสัญญาอนุญาต',
    titleEN: 'Technology & Licences',
    entries: [
      { roleTH: 'เอนจินสามมิติ', roleEN: '3D engine', name: 'three.js — MIT License' },
      { roleTH: 'เครื่องมือพัฒนา', roleEN: 'Build tooling', name: 'Vite — MIT License' },
      { roleTH: 'ฟอนต์', roleEN: 'Fonts', name: 'Trirong, Niramit, Charm — SIL Open Font License 1.1' },
      { th: 'ถนน ป่า เอฟเฟกต์ ดนตรี และเสียงอีกส่วนหนึ่ง สร้างขึ้นด้วยโค้ดแบบโพรซีเดอรัล', en: 'The road, the forest, the effects, the music and part of the sound are procedurally generated in code.' },
    ],
  },
  {
    id: 'fiction',
    titleTH: 'หมายเหตุ',
    titleEN: 'Note',
    entries: [
      { th: 'ตัวละคร สถานที่ เพลง สถานีวิทยุ และร้านค้าทั้งหมดเป็นเรื่องสมมติ', en: 'All characters, places, songs, radio stations and shops are fictional.' },
      { th: 'ความเชื่อพื้นบ้านในเกมได้แรงบันดาลใจจากเรื่องเล่าผีไทย ด้วยความเคารพ', en: 'The folklore in this game is inspired by Thai ghost stories, told with respect.' },
    ],
  },
  // --- generated from docs/credits/*.md (CC BY needs the author, the title and the licence on screen)
  {
    id: 'ccbyModels',
    titleTH: 'โมเดลและภาพถ่าย (CC BY · ดัดแปลงแล้ว)',
    titleEN: 'Models & photos (CC BY, modified)',
    entries: [
      { name: 'kevinruiz · hand (CC BY 4.0)' },
      { name: 'Rusty-exe · Soviet Enamel Mug (CC BY 4.0)' },
      { name: 'andree · Tangerine (CC BY 4.0)' },
      { name: 'ShekhirevaVictoria · Banana (CC BY 4.0)' },
      { name: 'SusanKing · Old spoon (CC BY 4.0)' },
      { name: 'insomnia333 · Ginger Root (3D scan) (CC BY 4.0)' },
      { name: 'xiezhong · boiled egg (CC BY 4.0)' },
      { name: 'Yanez Designs · Salt And Pepper Shakers (CC BY 4.0)' },
      { name: 'CHAMOD · Old table Fan (CC BY 4.0)' },
      { name: 'plaggy · Plastic Wash Basin 2 (CC BY 4.0)' },
      { name: 'Bjørnar Aarset · Old man Face sculpt (CC BY 4.0)' },
      { name: 'Ruslan Gadzhiev · Male Human Skeleton - ZBrush - Anatomy Study (CC BY 4.0)' },
      { name: 'APIL · Full Patient Heart from CT - with texture (CC BY 4.0)' },
      { name: 'Liz Paton · Aspiration Pneumonia (lungs and windpipe) (CC BY 4.0)' },
      { name: 'Liz Paton · Oesophageal & Stomach Disease (stomach) (CC BY 4.0)' },
      { name: 'antonia.sundberg · Small and large intestine (CC BY 4.0)' },
      { name: 'TraianDumbrava · Old Engine (diesel on the garage floor) (CC BY 4.0)' },
      { name: 'GentryHS EAST, modelled by Jeffery Lopez · Plain Zebra (shrine zebra figures) (CC BY 4.0)' },
      { name: 'Jonas Schramme · Thai Buddha miniature (kneeling devotee, spirit-house servants) (CC BY 4.0)' },
      { name: 'Casper · Thai Female Sandstone Sculpture (standing servant) (CC BY 4.0)' },
      { name: 'Minuit · Pont Khmer (details), a photogrammetry scan of a naga balustrade head (CC BY 4.0)' },
      { name: 'Andrew Beeston · Texture - Galvanized metal (CC BY 2.0)' },
      { name: 'JunCTionS · water ripples texture 1 of 3 (CC BY 2.0)' },
      { name: 'D0uble_Zer0 · Front Car Seats (CC BY 4.0)' },
    ],
  },
  {
    id: 'ccbySounds',
    titleTH: 'เสียงบันทึกจริง (CC BY · ตัดต่อแล้ว)',
    titleEN: 'Recordings (CC BY, edited)',
    entries: [
      { name: 'Alexbuk · AMBRurl_18 30hrs ORTF Thailand Countryside Cicadas Frogs Wind Trees_Alex Boyesen (CC BY 4.0)' },
      { name: 'dersuperanton · Handbrake Release (CC BY 4.0)' },
      { name: 'designerschoice · MUSCTnprc-Blue Snowball Microphone, CU_Xylophone, Thai, Teakwood, Short, Comical Tune_Nicholas Judy_TDC, TOONMx-Blue Snowball Microphone, CU_Xylophone, Teakwood, Thai, Eye Blink_Nicholas Judy_TDC (CC BY 4.0)' },
      { name: 'fundamental_harmonics · Nan Doi Phu Kha Night 01 (CC BY 4.0)' },
      { name: 'Garuda1982 · single dog barking medium sized dog sound effect (CC BY 4.0)' },
      { name: 'GeorgeHopkins · Heavy rain on car roof - close (CC BY 4.0)' },
      { name: 'j_soundeffects · Soft Impact Foley on Roof of 1990 Volvo 240 Sedan (CC BY 4.0)' },
      { name: 'joedeshon · keys_inserted_into_ignition, keys_pulled_from_ignition (CC BY 4.0)' },
      { name: 'kevp888 · 210915-1876_PH_Tokay_gecko (CC BY 4.0)' },
      { name: 'LG · 20180705 - Bell temple Sukhothai, 20140212 - Chiang Rai mountains at night 09, 20180616 - Tropical rain Thailand 01, 20140212 - Chiang Rai early morning mountains (CC BY 4.0)' },
      { name: 'lomboy · gecko (CC BY 4.0)' },
      { name: 'lonemonk · 1964 Chrysler Horn Honk (Short) (CC BY 4.0)' },
      { name: 'pfranzen · Handing someone a small pile of coins. (CC BY 4.0)' },
      { name: 'Pimnapat · Asian Koel in Nature – Smartphone Recording (Wind & Traffic Background) (CC BY 4.0)' },
      { name: 'Poyekhali · Disposable Lighter 1, Horn 1 (CC BY 3.0)' },
      { name: 'Qleq · Thailand bells (CC BY 4.0)' },
      { name: 'RTB45 · Borneo Jungle - Night (CC BY 4.0)' },
      { name: 'rubekolo · Toad Thailand CROAKING concert 3 (CC BY 4.0)' },
      { name: 'shyamal · Unidentified night bird call (CC BY 3.0)' },
      { name: 'spoonbender · Wind Through Trees 3b (CC BY 4.0)' },
      { name: 'Stephane_Carreau · Car Toyota interior ignition key engine rev 1 mono (CC BY 4.0)' },
      { name: 'stomachache · Khim (Thai Stringed Instrument) (CC BY 3.0)' },
      { name: 'Tomlija · Rover 216 GSi handbrake moving up and down (CC BY 3.0)' },
      { name: 'TurboTheSergal · Gear Shifts (CC BY 4.0)' },
      { name: 'Veridiansunrise · Buddhist Golden Temple Gong (CC BY 4.0)' },
      { name: 'videog · tiger roar (CC BY 3.0)' },
      { name: 'jeremywen · tiger roards at zoo - edit (CC BY 3.0)' },
      { name: 'confusion_music · bull 1 (B), bull 6 (C) (CC BY 3.0)' },
      { name: 'n_audioman · Horse Gallop & Stop In Dirt (CC BY 3.0)' },
      { th: 'ทั้งหมดมาจาก freesound.org', en: 'All from freesound.org' },
    ],
  },
  {
    id: 'cc0',
    titleTH: 'ผลงานสาธารณะ (CC0)',
    titleEN: 'Public domain works (CC0)',
    entries: [
      { th: 'โมเดลและพื้นผิว: Poly Haven, ambientCG, 3dtextures.me', en: 'Models & surfaces: Poly Haven, ambientCG, 3dtextures.me' },
      { th: 'ร่างกาย เส้นผม และเสื้อผ้า: ชุมชน MakeHuman', en: 'Bodies, hair and clothes: the MakeHuman community' },
      { th: 'ตัวละครและท่าทาง: Quaternius', en: 'Characters & animation: Quaternius' },
      { th: 'ภาพถ่าย: Wikimedia Commons, Openverse, The Met Open Access', en: 'Photographs: Wikimedia Commons, Openverse, The Met Open Access' },
      { th: 'เสียงบันทึก: ผู้ใช้ freesound.org และชุดข้อมูล FSD50K', en: 'Recordings: the people of freesound.org and the FSD50K dataset' },
      { th: 'เสียงพูด: Mozilla Common Voice', en: 'Speech: Mozilla Common Voice' },
    ],
  },
  // --- end of the generated part
  {
    id: 'thanks',
    titleTH: 'ขอบคุณ',
    titleEN: 'Thanks',
    entries: [
      { th: 'คนขับแท็กซี่กะดึกทุกคน', en: 'Every night-shift taxi driver' },
      { th: 'ร้านโจ๊กที่เปิดทั้งคืน', en: 'The congee shops that stay open all night' },
      { th: 'ยาย ๆ ที่ร้อยพวงมาลัยตั้งแต่ตีสี่', en: 'The grandmothers who string garlands from four in the morning' },
      { th: 'ทุกคนที่เล่าเรื่องผีให้ฟังตอนเด็ก ๆ', en: 'Everyone who told us ghost stories when we were small' },
      { th: 'และพ่อทุกคนที่พูดไม่เก่ง', en: 'And every father who was never good with words' },
      { th: 'ขอบคุณที่เล่นจนถึงเช้า', en: 'Thank you for playing until morning' },
    ],
  },
];

export const CREDITS_CLOSING = { th: 'Pukking Dragon · หลอนยันปลายทาง', en: 'Pukking Dragon · Haunted to the Last Stop' };
