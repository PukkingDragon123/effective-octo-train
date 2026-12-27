# Prop model credits

Everything else in `src/props/` is procedural. The models below are optional real-world clutter
loaded at boot by `loadPropAssets()` (`src/props/lib/assets.js`) from `public/assets/props/<id>.glb`.
Every factory has a procedural fallback, so the game still works without them. In-engine they are
re-graded and given the painterly `paintedMaterial` (brush modulation, baked grime and moss vertex
colours, fog, wetness) so they don't read as photo-scanned.

All models are from [Poly Haven](https://polyhaven.com) and are **CC0 1.0** (public domain, no
attribution required; credited anyway). No NC, ND or unknown licences are used.

## Reused from เฮียผัด! (Hia Phat!)

These were reused from the same owner's game *เฮียผัด!* (`PukkingDragon123/special-telegram`,
`public/assets/gen/world/models/`), where they were downloaded from Poly Haven and optimised
(meshoptimizer simplification, meshopt geometry, WebP textures). Each one is listed as CC0 in
that repo's `CREDITS.md` / `manifest.json`. Its `_stall/` photo textures (some CC BY 2.0) were
**not** copied.

| model (`id`) | source | author(s) | licence |
|---|---|---|---|
| Plastic Monobloc Chair 01 (`plastic_monobloc_chair_01`) | https://polyhaven.com/a/plastic_monobloc_chair_01 | Kuutti Siitonen | CC0 |
| Old Tyre (`old_tyre`) | https://polyhaven.com/a/old_tyre | MP | CC0 |
| Wooden Crate 01 (`wooden_crate_01`) | https://polyhaven.com/a/wooden_crate_01 | James Ray Cock | CC0 |
| Plastic Crate 02 (`plastic_crate_02`) | https://polyhaven.com/a/plastic_crate_02 | Fabi_G | CC0 |
| Barrel_01 (`Barrel_01`) | https://polyhaven.com/a/Barrel_01 | Jorge Camacho | CC0 |
| Barrel 03 (`barrel_03`) | https://polyhaven.com/a/barrel_03 | Serhii Khromov | CC0 |
| Power Box 01 (`power_box_01`) | https://polyhaven.com/a/power_box_01 | Rico Cilliers, Yann Kervran | CC0 |
| Utility Box 01 (`utility_box_01`) | https://polyhaven.com/a/utility_box_01 | James Ray Cock | CC0 |
| Small Lpg Tank (`small_lpg_tank`) | https://polyhaven.com/a/small_lpg_tank | Ulan Cabanilla | CC0 |
| Propane Tank (`propane_tank`) | https://polyhaven.com/a/propane_tank | Slinc | CC0 |
| Cardboard Box 01 (`cardboard_box_01`) | https://polyhaven.com/a/cardboard_box_01 | Rahul Chaudhary | CC0 |
| Trashbag (`trashbag`) | https://polyhaven.com/a/trashbag | Benny Weimer | CC0 |
| Folding Wooden Stool (`folding_wooden_stool`) | https://polyhaven.com/a/folding_wooden_stool | Ulan Cabanilla | CC0 |
| Metal Stool 02 (`metal_stool_02`) | https://polyhaven.com/a/metal_stool_02 | Ulan Cabanilla | CC0 |
| Can Rusted (`can_rusted`) | https://polyhaven.com/a/can_rusted | Rahul Chaudhary | CC0 |
| Wicker Basket 01 (`wicker_basket_01`) | https://polyhaven.com/a/wicker_basket_01 | Kuutti Siitonen | CC0 |
| Wicker Basket 02 (`wicker_basket_02`) | https://polyhaven.com/a/wicker_basket_02 | Kuutti Siitonen | CC0 |
| Worn Metal Rack (`worn_metal_rack`) | https://polyhaven.com/a/worn_metal_rack | Luca B | CC0 |
| Steel Frame Shelves 02 (`steel_frame_shelves_02`) | https://polyhaven.com/a/steel_frame_shelves_02 | James Ray Cock | CC0 |
| Plastic Jerrycan (`plastic_jerrycan`) | https://polyhaven.com/a/plastic_jerrycan | Ulan Cabanilla | CC0 |
| Cement Bag (`cement_bag`) | https://polyhaven.com/a/cement_bag | PierreB3D | CC0 |
| Plastic Broom (`plastic_broom`) | https://polyhaven.com/a/plastic_broom | L | CC0 |
| Jug 01 (`jug_01`) | https://polyhaven.com/a/jug_01 | Kuutti Siitonen | CC0 |
| Hand Truck (`hand_truck`) | https://polyhaven.com/a/hand_truck | Mutanzom3D | CC0 |
| Multi Cleaner 5 Litre (`multi_cleaner_5_litre`) | https://polyhaven.com/a/multi_cleaner_5_litre | James Ray Cock | CC0 |
| Cleaner Tin 01 (`cleaner_tin_01`) | https://polyhaven.com/a/cleaner_tin_01 | Tom Phillips | CC0 |
| Ceramic Pot (`ceramic_pot`) | https://polyhaven.com/a/ceramic_pot | Aron Łyczek | CC0 |
| Dustpan (`dustpan`) | https://polyhaven.com/a/dustpan | Balen | CC0 |

## Fetched from Poly Haven for this game

Downloaded through the public API (`https://api.polyhaven.com/files/<id>`, glTF 1k). Textures
were downscaled to 512 px JPEG and each model was packed into a single GLB. `plastic_thermos`
was rejected because its texture carries a brand-like label.

| model (`id`) | source | author(s) | licence |
|---|---|---|---|
| Television 01 (`Television_01`) | https://polyhaven.com/a/Television_01 | Gabriel Radić | CC0 |
| Bench Vice 01 (`bench_vice_01`) | https://polyhaven.com/a/bench_vice_01 | Yann Kervran, Antanas Kep | CC0 |
| Brass Pot 01 (`brass_pot_01`) | https://polyhaven.com/a/brass_pot_01 | Rico Cilliers | CC0 |
| Ceramic Vase 01 (`ceramic_vase_01`) | https://polyhaven.com/a/ceramic_vase_01 | James Ray Cock | CC0 |
| Ceramic Vase 03 (`ceramic_vase_03`) | https://polyhaven.com/a/ceramic_vase_03 | James Ray Cock | CC0 |
| Chinese Stool (`chinese_stool`) | https://polyhaven.com/a/chinese_stool | Kirill Sannikov | CC0 |
| Chinese Tea Table (`chinese_tea_table`) | https://polyhaven.com/a/chinese_tea_table | Kirill Sannikov | CC0 |
| Combination Wrench (`combination_wrench`) | https://polyhaven.com/a/combination_wrench | BKS | CC0 |
| Cross Pein Hammer (`cross_pein_hammer`) | https://polyhaven.com/a/cross_pein_hammer | Tics | CC0 |
| Crowbar 01 (`crowbar_01`) | https://polyhaven.com/a/crowbar_01 | Alexander Otterbeck | CC0 |
| Flathead Screwdriver (`flathead_screwdriver`) | https://polyhaven.com/a/flathead_screwdriver | Dylan Detwiller | CC0 |
| Handsaw Wood (`handsaw_wood`) | https://polyhaven.com/a/handsaw_wood | Konrad Szałankiewicz | CC0 |
| Metal Tool Chest (`metal_tool_chest`) | https://polyhaven.com/a/metal_tool_chest | Yann Kervran, John Hutcheson | CC0 |
| Oil Tin (`oil_tin`) | https://polyhaven.com/a/oil_tin | Niklas | CC0 |

## Buildings and shrines (`public/assets/props/buildings/`)

Geometry (`buildings.glb`) is original, modelled with the scripts in `tools/blender/buildings/`.
The altar figure of the Ma Ruay shrine (`hermit`, `hermit_head`): body from the MakeHuman base mesh and targets
(MPFB 2.0.18 data, https://extensions.blender.org/add-ons/mpfb/, MakeHuman team, **CC0 1.0**), aged, posed and
dressed by `hermit_gen.py`, `hermit_pose.py` and `hermit_cloth.py`. Flower heads and garlands are modelled in
`src/props/lib/blooms.js`; their petal texture is the scanned petal in `flower_atlas` (docs/credits/textures.md).

`materials.glb` packs these photo sets (cropped, re-graded, combined; the worn-gilding set mixes the
Rusty Metal 04 scan's own wear pattern into gold leaf over red lacquer):

| photo set | source | author(s) | licence |
|---|---|---|---|
| Worn Plaster Wall | https://polyhaven.com/a/worn_plaster_wall | Dimitrios Savva | CC0 |
| Blue Plaster Weathered | https://polyhaven.com/a/blue_plaster_weathered | Amal Kumar | CC0 |
| Worn Mossy Plasterwall | https://polyhaven.com/a/worn_mossy_plasterwall | Amal Kumar | CC0 |
| Damaged Plaster | https://polyhaven.com/a/damaged_plaster | Amal Kumar | CC0 |
| Concrete Floor Damaged 01 | https://polyhaven.com/a/concrete_floor_damaged_01 | Rob Tuytel | CC0 |
| Dirty Concrete | https://polyhaven.com/a/dirty_concrete | Rob Tuytel | CC0 |
| Weathered Brown Planks | https://polyhaven.com/a/weathered_brown_planks | Dimitrios Savva, Rico Cilliers | CC0 |
| Worn Planks | https://polyhaven.com/a/worn_planks | Dimitrios Savva | CC0 |
| Clay Roof Tiles 03 | https://polyhaven.com/a/clay_roof_tiles_03 | Amal Kumar | CC0 |
| Rusty Metal 04 | https://polyhaven.com/a/rusty_metal_04 | Amal Kumar | CC0 |
| Metal041B (galvanised, rusted) | https://ambientcg.com/view?id=Metal041B | ambientCG (Lennart Demes) | CC0 |
| Leaking 001, 003, 004, 006, 007, 008, 010A (water stains) | https://ambientcg.com/list?q=leaking | ambientCG (Lennart Demes) | CC0 |

`clutter.glb` packs these models (decimated, textures reduced):

| model | source | author | licence |
|---|---|---|---|
| Old Military Compressor | https://polyhaven.com/a/old_military_compressor | Brian Speight | CC0 |
| Old Drill Press | https://polyhaven.com/a/old_drill_press | Harsh Vardhan Singh | CC0 |
| Portable Welding Cart | https://polyhaven.com/a/portable_welding_cart | Georgii Gorbunov | CC0 |
| Wooden Ladder | https://polyhaven.com/a/wooden_ladder | Miroslav Turura | CC0 |
| Wooden Broom | https://polyhaven.com/a/wooden_broom | Balen | CC0 |
| Rusted Wheel Rim 02 | https://polyhaven.com/a/rusted_wheel_rim_02 | John Hutcheson | CC0 |
| Planter Pot Clay | https://polyhaven.com/a/planter_pot_clay | Amal Kumar | CC0 |
| Old Engine (diesel on the garage floor) | https://sketchfab.com/3d-models/c9130ed48cee420186e06b83c4c880af | TraianDumbrava | CC BY 4.0 (decimated, re-graded) |
| Plain Zebra (shrine zebra figures) | https://sketchfab.com/3d-models/ff2875fb1a5b4771805a5fd35c8fe7bb | GentryHS EAST, modelled by Jeffery Lopez | CC BY 4.0 (decimated, re-graded as painted plaster) |
| Thai Buddha miniature (kneeling devotee, spirit-house servants) | https://sketchfab.com/3d-models/108c23f4da0447268e0a7e15732e536b | Jonas Schramme | CC BY 4.0 (one of the two copies, decimated, new UVs, colour and relief re-baked from the scan, re-graded) |
| Thai Female Sandstone Sculpture (standing servant) | https://sketchfab.com/3d-models/85a7ec2cc3f844d9bb02c5dae0f29b70 | Casper | CC BY 4.0 (decimated, re-graded) |
| 10th C CE Thai Seated Buddha (ruined temple) | https://sketchfab.com/3d-models/2d214e38f3bf4735a6757ea8cef3ae48 | Minneapolis Institute of Art | CC0 (decimated, re-graded) |
| Pont Khmer (details), a photogrammetry scan of a naga balustrade head | https://sketchfab.com/3d-models/3234244c7aac4e6ea7b0b9763140a1be | Minuit | CC BY 4.0 (decimated, re-graded) |

## Spirit houses, offerings, cloth and garlands (`public/assets/props/shrines/shrines.glb`)

Geometry (ศาลพระภูมิ, ศาลตายาย, rice bowl) is original, modelled with `tools/blender/shrines.py`. Red drinks, three-colour
cloth and flowers are modelled in `src/props/lib/small.js`, `drape.js` and `blooms.js` (the taxi's garland,
`src/vehicle/Garland.js`, uses the same flowers). They share one 1024 x 768 atlas cut from these photos and scans; cement,
gilding, wood and roof tiles are the photo sets of `materials.glb` above.

| used for | source | author(s) | licence |
|---|---|---|---|
| Petals (scanned petal, one cut-out in grey) | https://polyhaven.com/a/flower_gazania | James Ray Cock, Jenelle van Heerden | CC0 1.0 |
| Cloth weave and relief | https://polyhaven.com/a/crepe_satin | colormass, Rico Cilliers | CC0 1.0 |
| Rice (surface between the modelled grains) | https://wordpress.org/photos/photo/7276a1eafd/ | WordPress Photo Directory | CC0 1.0 |
| Zebra, kneeling servant, standing lady, tangerine | the scans credited under "Buildings and shrines" and "Congee shop", reduced further | GentryHS EAST and Jeffery Lopez; Jonas Schramme; Casper; andree | CC BY 4.0 |
| Brass (Rusty Metal 04), incense ash (Dirty Concrete), glaze (`ceramic`, see `textures.md`) | already in the game | as listed above and in `textures.md` | CC0 1.0 |

## Money and the wallet (`public/assets/props/economy/`)

Built by `tools/economy/build_notes.py`. The bank ("ธนาคารพนาวัน"), its notes and its coins are invented: no portrait,
no Garuda, nothing copied from a real note or coin. Text is set in the game fonts.

| used for | source | author(s) | licence |
|---|---|---|---|
| Lathe-work bands, rosettes, panels and numerals (notes, coin reliefs): object ids 393955, 393961, 393965, 393967, 393969, 393970, 393971, 393973, 393974, 393985, 393990 | https://www.metmuseum.org/art/collection/search/393955 (same address, other ids) | Banknote motifs attributed to Cyrus Durand and Asher B. Durand, about 1824–42; The Metropolitan Museum of Art | Open Access, CC0 |
| Vignettes (river, elephants, caravan, cart, house, fields, gulf) and the elephant watermark | https://www.gutenberg.org/ebooks/46559 and https://www.gutenberg.org/ebooks/46560 | Henri Mouhot, *Travels in the Central Parts of Indo-China* (1864), engravings after his sketches by Sabatier, Bocourt and others | Public domain |
| Creased note paper (Paper003), joss paper (Paper006), gold leaf (Foil002), wallet leather and coin scratches (Leather014) | https://ambientcg.com/view?id=Paper003 (same address, other ids) | ambientCG (Lennart Demes) | CC0 1.0 |
| Paper stains and torn edges, blood, leaf, amulet card | already in the game | see `ui.md`, `textures.md` and the lists above | as listed there |

The garage's shop goods are the Poly Haven models listed above (`oil_tin`, `plastic_bottle_gallon`, `metal_jerrycan`,
`lightbulb_01`, `worn_metal_rack`, `can_rusted`).

## Congee shop (`public/assets/props/congee/goods.glb`, `src/props/congee/`)

Reduced, set to real size and packed into one atlas by `tools/blender/congee_goods.py`. The shop itself is modelled in
`tools/blender/buildings/congee.py` with the shared CC0 photo materials.

| Used for | Source | Author | Licence |
|---|---|---|---|
| Spoons | [Old spoon](https://sketchfab.com/3d-models/e55af322cf8f43fa9b4fb2b368bafd0f) | SusanKing | CC BY 4.0 |
| Ginger | [[3D-Scan] Ginger Root](https://sketchfab.com/3d-models/a5923998c60547c7a7887f11f2f2088d) | insomnia333 | CC BY 4.0 |
| Eggs | [boiled egg](https://sketchfab.com/3d-models/a1c8580cc4ed4966abfb47d195c33d95) | xiezhong | CC BY 4.0 |
| Pepper shakers | [Salt And Pepper Shakers](https://sketchfab.com/3d-models/5f2adebdda754e40915d1330a61fa70c) | Yanez Designs | CC BY 4.0 |
| Fan | [Old table Fan](https://sketchfab.com/3d-models/0815782d15ae4ecab62469100311956b) | CHAMOD | CC BY 4.0 |
| Washing-up tubs | [CC0 - Plastic Wash Basin 2](https://sketchfab.com/3d-models/1524f04f2d8147d7a63d36bfee1c5458) | plaggy | CC0 (CC BY 4.0 on the page) |
| Porridge surface | [photo 7276a1eafd](https://wordpress.org/photos/photo/7276a1eafd/) | WordPress Photo Directory | CC0 |
| Crullers | [photo 739642d3c8](https://wordpress.org/photos/photo/739642d3c8/) | WordPress Photo Directory | CC0 |
| Egg, yolk and white | [photo 809685e758](https://wordpress.org/photos/photo/809685e758/) | WordPress Photo Directory | CC0 |
| Coffee mug | [Soviet Enamel Mug](https://sketchfab.com/3d-models/15418a900807467495ea46f574effd20) | Rusty-exe | CC BY 4.0 (decimated) |
| Tangerines (offering plates) | [Tangerine](https://sketchfab.com/3d-models/e5015b222a6949478d68bd6b38fc6ee0) | andree | CC BY 4.0 (decimated) |
| Bananas (offering plates) | [Banana](https://sketchfab.com/3d-models/e0c2951ac0ca47b8978b2a6eca426c3f) | ShekhirevaVictoria | CC BY 4.0 (decimated, its sticker removed, set as a hand of nine) |
| Minced pork | [photo 16a17c542c](https://wordpress.org/photos/photo/16a17c542c/) | Manjil Aryal, WordPress Photo Directory | CC0 |
| Chilli flakes | [photo 590689fba1](https://wordpress.org/photos/photo/590689fba1/) | Bigul Malayi, WordPress Photo Directory | CC0 |
| Steel relief and gloss (Metal009), sugar (Snow006) | https://ambientcg.com/view?id=Metal009, https://ambientcg.com/view?id=Snow006 | ambientCG (Lennart Demes) | CC0 1.0 |

The player's eyelids (`public/assets/ui/eyelids.webp`) are our own render of a modelled lid (`tools/blender/eyelids.py`).
