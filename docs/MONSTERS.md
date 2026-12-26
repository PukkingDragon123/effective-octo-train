# The seven (เจ็ดตน): the monster line-up

Owner's brief: seven monsters that each LOOK, MOVE, SOUND and PLAY differently, each with its own
rule, modelled to a professional realistic standard. No two share a silhouette or an answer: the
player survives by recognising WHICH one it is and doing the one right thing.

| # | id | Name | Silhouette / feel | Tell (before you see it) | Rule on the paper (TH) | The one right answer |
|---|---|---|---|---|---|---|
| 1 | `pret` | เปรต | 5–6 m starved giant among the trees; slow, sad, enormous | thin high whistle from above | ถ้าเห็นเปรตยืนข้างทาง อย่าจอด อย่าเงยหน้ามองมัน | keep driving, eyes down |
| 2 | `sueaSaming` | เสือสมิง | huge gaunt man-eating tiger with something human in the eyes, forelimbs and posture; stalking predator | a voice you know calls from the forest | ถ้าเสียงคนรู้จักเรียกจากป่า อย่าขาน เปิดไฟสูงใส่มันไว้จนกว่าจะพ้น | HIGH BEAMS on it; it creeps in the dark |
| 3 | `krasue` | กระสือ | beautiful woman's head over wet, faintly glowing viscera, floating; elegant and revolting | the glow between the banana trees, wet dripping | ถ้าเห็นดวงไฟลอยในป่ากล้วย ดับไฟหน้า ขับช้า ๆ อย่าส่งเสียง | LIGHTS OFF, slow, quiet |
| 4 | `khwaiThanu` | ควายธนู | black-magic buffalo of burnt bamboo, resin, nails and red thread, embers inside; heavy, charging | hooves, bamboo creaking, smell of smoke (embers drift) | ถ้าควายธนูขวางถนน อย่าบีบแตร รอให้มันพุ่งมา แล้วหักหลบ | no horn; DODGE at the last moment |
| 5 | `kongKoi` | ผีกองกอย | small one-legged forest thing, ape/child proportions, sucking tube mouth; quick, playful, vile | single-foot hops on the roof, "กองกอย… กองกอย…" | ถ้าได้ยินเสียงกระโดดขาเดียว ล็อกประตู อย่าเปิดกระจก จนกว่าเสียงจะเงียบ | LOCK the doors, windows up |
| 6 | `nangTani` | นางตานี | tall serene beauty in an old green sabai, feet off the ground, face wrong only when close; still, silent | jasmine and banana blossom, a lullaby | ถ้าผู้หญิงชุดเขียวกวักมือเรียกในป่ากล้วย อย่าจอด ไหว้แล้วขับผ่านไป | PRAY (wai) and drive on |
| 7 | `yaiSpeed` | ยายสปีด | tiny ancient woman sprinting on all wrong joints beside the car, grinning; frantic | bare feet slapping asphalt, catching up | ถ้ายายวิ่งตามรถ อย่าเร่งหนี ผ่อนคันเร่ง แล้วยายจะแซงไปเอง | SLOW DOWN and let her pass |

## Model standard (all seven)
- One GLB each: `public/assets/creatures/<id>.glb` (Y-up, metres, faces −Z, feet at y=0; krasue: head centre at origin).
  Skinned, named bones, embedded clips. Hero mesh 25–45k tris, `<id>_lod1` mesh inside the same file 6–9k tris.
  One or two 2K texture sets (base colour, normal, ORM) as WebP inside the GLB; heads get the most texel
  density because the face fills the screen in a grab. Target ≤ 5 MB per file.
- Real anatomy: bones, tendons, veins, pores, wet eyes, teeth and gums with a real mouth interior, hair as
  strand cards, not a cap. Sculpt detail is baked to the normal map. No primitives, no smooth waxy skin.
- Build in headless Blender from licensed sources (MakeHuman CC0 bodies, CC0 / CC BY scans and sculpts
  found with `tools/assets/objaverse_find.py`, Poly Haven / ambientCG materials), kitbashed and re-sculpted into an
  ORIGINAL design. Scripts stay in `tools/blender/creatures/`.
- Colour: natural skin, fur, resin; NO green tint or neon. Krasue's glow is warm amber-red, small.

## Runtime (`src/creatures/MonsterGLB.js`)
`preloadMonsters(ids?)`, `class MonsterGLB { root, lod, bone(name), play(clip, {loop, fade, speed}), stop(fade),
lookAt(target|null, {weight}), setOpacity(a), setGhostMotion(name), step(dt), dispose() }`. Materials go through the
same fog / light-pool patches as everything else. Each monster class keeps its existing factory name and methods in
`src/creatures/index.js` (new ones: `createSueaSaming`, `createKhwaiThanu`, `createKongKoi`), and all seven expose:
`placeAt(pos, face)`, `setLod()`, `grabPose(k)` (mouth / hands for a face-filling grab), `headPosition`, `vanish()`.

## Asset provenance (hard rules)
Only CC0 or CC BY. `objaverse_get.py` prints author, licence, URL and any other uploader with the identical mesh:
reject re-uploads, "not my model", game rips, fan art of existing characters, brands, recognisable real people.
Record every asset actually used in `docs/credits/creatures.md` (or your module's credits file): name, author, licence, URL.
