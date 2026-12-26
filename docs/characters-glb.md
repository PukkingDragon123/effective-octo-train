# Character system (`src/characters/glb/`)

People are **MakeHuman bodies** (CC0) re-posed into the Quaternius T-pose, so the CC0 Quaternius *Universal
Animation Library* clips play on them unchanged. Heads are re-sculpted (young and old wrap of a licensed sculpt, original
faces) with baked relief, tone and hairline maps; hair, brows and lashes are strand cards; clothes are real cut
garments draped on the body. One skin, eye, hair and cloth shader serves everybody; people differ only by parameters.
See `docs/credits/characters.md` for sources and licences.

## Pipeline (reproducible, `tools/characters/`)
```
# headless Blender 4.2 + the MPFB2 extension + MakeHuman asset packs in a private user dir
BLENDER_USER_RESOURCES=<dir> blender --background --python tools/characters/build_mh.py
python3 tools/characters/textures.py          # skins, hair, parts atlas, eyes -> public/assets/characters/mh/tex
```
* `cast.py`: the body basis — one MakeHuman body per cast member (age, sex, build, Thai race mix, face targets,
  height solved by the height macro) plus background archetypes (tall lanky man, pot-bellied man, stocky man,
  old balding man, young / middle-aged / old / plump old women, children). Also the face-detail axes, the ghost
  "uncanny" morph recipe, the ARKit face units kept, and the hair / brow / lash proxies.
* `build_mh.py`: neutral body B0 → T-pose (limbs aligned to the Quaternius joints; spine, neck and head untouched),
  bodies as int16 deltas + 65 Quaternius-named joints, body render mesh (MakeHuman UVs), MPFB "game engine" weights
  renamed to the Quaternius bones, vertex masks (lips, scalp, ears, nails, head), sparse morphs, proxies bound to
  base vertices (mhclo-style), landmarks. Output: `public/assets/characters/mh/mh.json` + `mh.bin`.
* `tools/blender/humans/` (after the steps above; `<work>` is a scratch folder with the downloaded scans):
  ```
  python3 head_uv.py <work>; python3 wrap.py <work>; python3 bake.py <work>; python3 hair.py <work>; python3 pack.py <work>
  python3 garments.py <work>; blender -b --factory-startup -P garments_low.py -- <work>; python3 garments_pack.py <work>
  ```
  `head_uv` new head chart; `wrap` the sculpt and scan onto the MakeHuman head; `bake` relief / tone / hairline maps;
  `hair` one strand atlas and 13 styles of thin strand cards (they lie on the skull, single hairs at the hairline);
  `garments` 13 garments (cut, seams, folds, drape); `garments_low` closes each into one smooth, evenly thick cloth,
  removes what nobody can see, reduces and unwraps it; `garments_pack` bakes the relief, binds the cloth to the body and
  lists the skin each garment hides.

## Runtime
* `mhpack.js` loads the pack and every texture (`loadCharacterAssets()` awaits it).
* `mhrecipe.js`: spec → recipe. Cast ids (`src/game/data/characters.js` and the PRESETS aliases) use their own body;
  other ids blend 2–3 archetypes of the same sex and age band (seeded by the id) plus face-detail axes. Hair styles:
  `long bob bobPlain bobShort ponytail bun braid short crop messy swept shag curls` and `shaved`, `bald`, plus the old
  names (`gray-short` → permed grey curls for women / a thinning crop for men, `pompadour` → swept, `messy` → shaggy
  under 40, unkempt over). Tied hair (`bun`, `ponytail`, `braid`) has a parted front that falls over the temples; thinning
  and balding are shader effects on any style. `PEOPLE` in the same file is the table that tells the cast apart: face axes
  (plus `eyeSpace`, metres), `rest` (resting morphs, given up when an emotion or speech takes over), `brow` (thickness,
  straightness, lift, distance apart), hair and clothes. Everyone else gets these from the seed. Women's shoulders, neck,
  jaw and brow ridge are set by `reshape()` in `mhperson.js`; the joints go through the same function. Encounter ids get defaults (`yaiSpeed`, `nangTani`, `windowGhost`, `phiTaiHong`).
* `mhperson.js`: builds the person (blended positions, joints, fitted proxies, one merged skinned geometry, the
  expression morph texture, the low-poly LOD from MakeHuman's proxy body; a loose top is laid over the trousers or sarong,
  which are cut away underneath) and a skeleton template compatible with
  the rest of the code (rig, IK, look-at, actions, ghost layer, PlayerBody). People with the same recipe share it.
* `mhmaterials.js`: body material (skin / clothes / hair / lashes / teeth / tongue / veil) and eye material,
  plus `driveMHFace` (expressions → 20 morph channels). `materials.js`: worn accessories and shoes.
* `soft.js`: loose cloth and long hair (`h.soft`): a verlet hem of 8 points (shirt tail, skirt, sarong, sabai end) and
  hair chains, driven by the final pose of the frame, pushed out by legs and seat; only near the camera; resets on
  teleport, seat change and LOD change. `h.noSoft = true` turns it off, `h.soft.reset()` settles it.
* `PlayerBody.js`: his own view draws sleeves, hands, trousers and shoes; neck, torso and shirt front are cut per pixel
  (`MH_FP`, `uFpCut` in the body shader) and appear only when he looks down at himself. Mirrors see all of him.
  Looking down in a seat, `_leanOver()` moves the camera forward after the rig (order 50.5) until it clears the shirt front,
  and only then the shirt is drawn. `heldSheet.R.pinch` (wallet, `game/economy/Hand.js`) selects the thumb-and-index grip
  `solvePinchGrip` in `grip.js`; the MH_FP light limit keeps his hands from burning out under the cabin lamp.
* `facial.js`: direct face controls (`h.face`): `blink(speed)`, `lids`, `jaw`, `lips`, `viseme`, `chew`, `breath`,
  `gaze`; expressions `pain, tired, held, lateSmile, jawTremor` next to the older ones in `setExpression`.

### `randomPerson(seed, opts)` (exported from `src/characters/index.js`)
Returns an appearance spec for `createHumanoid` — varied, believable background people:
`opts = { age, sex: 'm'|'f', role: 'market'|'villager'|'monk'|'figure', ghost: false|true|'emaciated'|'hunched'|'child'|'drowned'|'crushed'|'hairOverFace', id }`.
It picks blended bodies, face axes, skin tone (Thai range), hair style and colour by age, stubble / moustache /
moles, posture, outfit by role and, for ghosts, the variant's look and motion.

### Spec additions (all optional)
* `severed: true`: only the head and hair, cut through the neck with wet tissue inside (adults only, never monks).
* `posture: 'normal'|'stoop'|'slouch'|'upright'|'hunch'|'child'`, `tremor: 0..1` (default from age).
* `mh: { body, bodies: [[name, w]], face: { axis: -1..1 }, hair, brows, look: { stubble, moustache, thin, bald,
  shaved, sweat, marks: [['mole'|'scar', anchor, size]], posture } }` for exact control.
* `ghost: { type: 'emaciated'|'hunched'|'child'|'drowned'|'crushed'|'hairOverFace', veins, pupils, hairOverFace,
  veilGap, uncanny, blinkDesync, snapTilts, stutter, breathStop, crush }` besides `pale eyes wet decay bloodStains`.
  `eyes` may be `normal | black | glow | milky`.

## API (unchanged contract, `src/characters/index.js`)
Humanoid: `root, bones (contract names + Quaternius names; jaw/eyeL/eyeR helpers), mode, expression, ghost,
headPosition, eyePosition`, `setMode, walkTo, stopWalking, lookAt, setHandTarget, setFootTarget, sitAt, detach,
setTalking, setExpression, setGhost, play, stop, setLayer, createReflectionDouble (+ setFollow, setOverrides),
setVisible, setOpacity, setGroundFn, update, dispose`, `setGore`, `holdItem`, `dropItem`, `onFootstep`, `onExhale`.

### Ghost layer (`setGhost(params, speed)`)
Existing: `neckTwist headRoll headPitch backbend armTwist limbBreak jitter levitate stretch mouthStretch stare
unlimited noBlink still`. Added (wrongness the eye catches before the brain does):

| param | range | effect |
|---|---|---|
| `uncanny` | 0..1 | eyes a few percent further apart and larger, mouth wider, neck longer (a morph), fingers longer |
| `blinkDesync` | 0..1 | the eyes blink out of sync; one eye may close slowly while the other stares (also with `noBlink`) |
| `snapTilts` | 0..1 | micro head tilts that hold, then snap to a new angle with no transition |
| `stutter` | 0..1 | stutter-frame motion: the whole body holds a pose, then jumps to the live one |
| `breathStop` | 0..1 | breathing stops |
| `veins` | 0..1 | visible blue-grey veins under the pale skin (adds to the look's) |
| `pupils` | -1..1 | pinprick (-1) to fully dilated (1) pupils |
| `hairOverFace` | 0..1 | wet clumps of hair hang over the face (long-haired / ghost looks carry the veil) |
| `veilGap` | -1..1 | a gap in that hair over the left (-) or right (+) eye |

Ghost skin (from the spec's `ghost`): grey-white translucent pallor, veins, bloodless grey-violet lips, dark
sockets, wet sheen, decay mottling, blood stains; `setGore` adds bleeding eyes / mouth and neck / head / chest
wounds, `crush` the caved-in face. Calm ghosts get a little `uncanny` and `blinkDesync` by default (scaled by pallor).

## Performance
Per person: one draw call for skin + clothes + hair + lashes (teeth and tongue only while the mouth is open), one for the
eyes, one each for worn accessories and closed shoes. About 23k body and hand triangles (skin under clothes is dropped),
7k clothes, 8–15k hair, 1k eyes; teeth 7k. Expressions use a per-person float texture. Geometry and template are cached
per recipe; textures are shared by everybody (6 skins, 3 head maps, 1 strand atlas, 13 garment reliefs of 768 px).
Beyond 12 m the body switches to MakeHuman's low-poly proxy body with clustered cloth and thinned hair.

## Sandbox
`src/sandbox/characters-glb.js`: `view=lineup|faces|single|actions|ghost|gore|mirror|fp|variety|uncanny|heads`.
`view=heads` params: `ids=ahKong,sri d=1.5 span=0.85 up=-0.2 gap=0.5 lit=cabin|beam|day turn=0.5 expr=held,pain amt=1 pose=<mode> swing=1 severed=1`;
`ids=r101,r138` are background people (`randomPerson(seed)`).
