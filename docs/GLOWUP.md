# The full glow-up: one realistic style (owner, 26 Dec)

Owner's words: remake the humans and clothes, with cloth physics; faces "a lot more detailed", "uncanny"; full gore and
realistic jumpscares ("crash, show her head on your windshield"), "a lot of realistic blood"; "realistic style ... art style
consistent like the cars and world"; "car a lot better"; the garage sells oil and fixes cars; a realistic wallet with
banknotes from customers and cursed banknotes; rice and other goods better; "I better not see a single old ugly stuff";
"agent be more efficient too". This file overrides "painterly" in CLAUDE.md and GAME_DESIGN §9.

## 1. One look
- **Realistic, grim, Thai countryside at night.** The bar is the new forest road and cabin (`.shots/veh/yv_garage_high.png`).
  Everything beside it must look shot by the same camera: people and small goods are the furthest behind today.
- Scanned / photo PBR materials with real wear: dust, sweat, oil, rust, frayed edges. No flat colour, no plastic sheen,
  no smooth wax skin, no hard-cut hair edges, no visible polygon corners in a silhouette within 5 m.
- Texel density: held in the hand or face-filling 2K; within 3 m 1K; roadside 512. Base colour in the real range (skin about
  0.25-0.55, black cloth never below 0.03). Metals only where there is metal.
- **Matte** (owner: "I hate the weird shiny surface"): opaque surfaces have a roughness floor in the renderer (0.62, metal 0.42,
  skin 0.44). Only glass, liquids, eyes, mirrors, puddles and wet blood may shine (`gloss: 0..1` in paintedMaterial).
- **Crisp, and more texture**: detail comes from sharp photo textures, worn and dirty like a good indie horror game. Motion
  blur is on for real movement only; the cabin stays sharp and nothing else blurs.
- **No brand on any item**: no names, logos or label text on goods, tools or tins. A plain photo or bare material.
- Neutral moonlight, warm lamps. No green cast, neon, blur, vignette or ornamental patterns. Dark but readable.
- Never draw 2D art in code: photos, scans, licensed models only (CC0 / CC BY, credited). Text is set in the game fonts.

## 2. People (`humans`)
- Pores, fine wrinkles, uneven colour, wet eyelids and lips, teeth with gums, ear and nose translucency, sweat; brows and
  lashes as fine cards; hairline that fades into the scalp, strand cards with flyaways. Iris detail, normal pupil size.
- Recognisably Thai cast, each person different, natural asymmetry. Uncanny through behaviour: held stares, a smile that
  comes too late, eyes that move before the head. Never through broken modelling.
- Faces are ORIGINAL: MakeHuman base, re-sculpted. Licensed anonymous scans may supply skin detail, never a recognisable person.
- Clothes: real cut (collar, placket, seams, hems, buttons, pockets), scanned weave, folds that suit the pose, dirt. Loose parts
  (shirt tails, skirts, sabai, scarves, robes, sleeves, long hair) move with cheap verlet physics near the camera and never
  pass through the body or seat.

## 3. Gore (`gore`)
- Graphic, physical and rare. Blood is liquid: dark, glossy when fresh, thick runs that follow gravity, wipers and wind,
  pooling, then drying to brown. Wounds have depth: torn skin edge, fat, muscle, bone, from meat / anatomy scans.
- Only fictional adult characters. No gore on children, monks or Buddha images, no nudity, no photos of real injured people.
- `settings.gore = 'reduced'` keeps working (sparser, darker, short), and a content note shows once before the first game.
- Fairness stays: at most one big scare per ride, none on ride 1, no unfair deaths, no strobing.

## 4. Money and the garage (`economy`)
- A worn leather wallet in Ton's hands with physical notes and coins. No money counter on screen: you count what you see.
- Notes are fictional: Thai size, colours and denominations (20 green, 50 blue, 100 red, 500 purple, 1000 brown), engraved
  look from CC0 / public-domain engravings and old paper scans, a made-up issuing bank, motifs such as elephants, boats, rice.
  **No royal portrait, no Garuda emblem, no copy of real Thai notes** (law and respect).
- Ghost fares turn into what they really are: joss paper, leaves, burnt or bloody notes. `passengers.*.clues.payment` has the data.
- The garage sells engine oil, brake fluid, coolant, a headlight, glass and incense, and repairs damage. Never a dead end:
  Ah Kong always gives the essentials on credit.

## 4b. Movement (`motion`)
- NPCs and Ton move like real people: motion-capture study and clips from sources with a verified CC0 / CC BY licence, then
  physics on top: weight shift, foot planting, balance recovery, follow-through, reaction to braking, bumps and hits.
- Alive when nobody looks: breathing, blinks, glances, fidgets, scratching, small talk gestures, tiredness. Never two people in sync.

## 4c. Tired driver and the โจ๊ก shop (`congee`)
- Stamina has no bar. You feel it: yawns, heavy eyelids, slower blinks, head nods, wandering steering, Ton talking to himself.
  At the end he blacks out. Always clear warnings and time to stop; no blackout on ride 1; never fatal before night 3.
- Effects have a visible cause. Eyelids, blinks and a short double image during a nod are fine; random blur is not
  (the owner complained: "why do I randomly get blurred").
- The old noodle stall becomes a roadside โจ๊ก shop you can park at: the owner sleeps and must be woken; congee, water and
  coffee are eaten and drunk by hand, with real movement and physics.

## 4d. The car as a machine (`economy` = function, `cabin-light` = look)
- Working instrument cluster (หน้าปัด): speed, revs, fuel, temperature, odometer, warning lamps, all driven by real values.
- Working taxi system: "ว่าง" lamp and meter that start and stop with a fare; distance and waiting time counted in baht.

## 4e. Type
- New typefaces, always Thai WITH heads: Trirong (titles), Niramit (text, signs, gauges; up to 700), Charm (handwriting).
  Use only `FONTS` / `FONT_WEIGHTS` from `src/ui/fonts.js`, never a family name in code.

## 5. Working rules (cost matters)
- **Cheap and good:** the simplest thing that looks right. Two passes, then report. No tools, tests or features nobody asked for.
- Real asset first, then build, then look. One contact sheet per pass instead of many single shots; at most 2 passes.
- Read only the files you need. No long logs, no status messages. Heavy commands through `tools/heavy.sh`; if every slot is
  busy, do code or asset work meanwhile.
- Budgets: driving view about 300 draw calls and 1M triangles; page memory under 1.5 GB on medium; at most 12 new files per
  person (under 1000 in total); one skinned person at most 35k triangles near, 6k beyond 12 m.
- Everything replaced is deleted: no old model or texture may still be reachable in the game.
- Never commit, push, stash or reset. Edit only what you own.

## 6. Ownership for this pass
| who | owns |
|---|---|
| humans | `src/characters/` except motion's files, and except hands and rules paper until `hands-paper` hands over; `src/creatures/humans.js`; faces and hair of krasue and nangTani after `monsters-human` hands over |
| gore | `src/vehicle/Blood.js`, blood and damage screen effects, `src/creatures/{gore/*,PhiTaiHong,WindowGhost,Shatter}.js`, `src/game/encounters/list/{windowSmash,phiTaiHong,roadFigure,upsideDownHead}.js`, new `windshieldHead.js` |
| economy | `src/game/economy/*`, `src/props/economy/*`, `src/vehicle/meter*`, gauge values and warning lamps |
| motion | `src/characters/glb/{anim,actions,rig,PlayerBody,cigarette}.js`, `src/characters/motion/*`, `public/assets/characters/anims*.glb` |
| congee | `src/game/stamina/*`, `src/game/congee/*`, `src/props/congee/*`, `src/ui/Eyelids.js`, `src/game/encounters/list/noodleShopOpen.js` |
| cabin-light | `src/vehicle/` (rest), `tools/blender/taxi_*` |
| buildings | `src/props/` (rest) |
| gameplay | `src/game/` (rest), streaming |
| foliage | `src/world/` |

Running now, four people at most (owner: save tokens): rider (first-person arms, grips, chips, motorbike) = `a33a9a85cfc2f194c`; story (energy, tutorial, dialogue, rest) = `a97ff14e099802b24`; offerings (shrines, food, cloth, garlands, fork shrine) = `a020580473e2a3431`. Loading screen: done.
**Message nobody else:** a message restarts a stopped agent. If you need something of a finished one, use what is in the repo now.

### 6b. Start-up and frames, how it works now (don't undo)
- Loading screen = plain HTML/CSS in `index.html` + `src/ui/Loading.js` (ink pictures in `public/assets/ui/ink/`), no WebGL scene. Behind it: `warmPrograms` → `warmDraws` (`src/render/programs.js`: taxi, bike, you, Ah Kong drawn once, plain pictures sent) → menu state → a few frames → painting ends.
- New game: `settle()` in MenuState finishes the world behind the painting with the frame loop **stopped**.
- Scene matrices are computed once per frame in `Engine.render`; mirrors and glass reuse them. Pooled lights stay on in mirror passes (changing them recompiles every shader).
- `rawDt` is capped at 0.05 s. Springs must be solved exactly or sub-stepped: a stepped spring once threw the camera out of the world at low fps and hung the tab.
- All field-of-view changes go through `cameraRig.fovOffset` (speed-limited). Motion blur: 1/52 s shutter, only intended movement, cabin stays sharp.
- Runtime-built props that share names with GLB parts are named `spirit_*` / `stool*`; `releaseBuildingParts()` must keep them.

## 7. Queue (one at a time, when one of the four places is free)
1. **monsters round 2**: tiger hands and body fur, giant hand anatomy, buffalo skull eyes; phiTaiHong's wounds are still painted
   in code (`mhmaterials.js`) and must come from scans; the woman in the windshield and window scares has pale, too smooth skin.
Unchecked leftovers: Ton's closed sleeve ends, yaiSpeed / pret hair, foliage motion test and 4.5 m clearance, building
final round, fatal drift from night 3, paying at the shop with no money or cursed notes, natural tiring speed; hail arm too low, sit / get in / out / hail / wai / pay / smoke are not motion capture; `Passenger.js:196` walk time limits run out.

## 8. Release
Build from a clean copy of HEAD with `node tools/itch/package.mjs` (no options: it stops when any file of `public/` is missing), unzip it, boot **that** folder
and read the whole log (404s too), look at one picture of the taxi in it, then `tools/desktop/build.mjs --from=<folder> --platforms=win`.
Until 2026-12-26 builds were packed with `--skip=assets/vehicle/`, so players had the stand-in taxi and motorbike.
