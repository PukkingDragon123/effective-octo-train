# Character asset credits

Base human meshes and animation clips reused from the same author's game *เฮียผัด! (Hia Phat!)*
(`PukkingDragon123/special-telegram`, `public/assets/gen/characters/`). All CC0.

| file | original source | author | licence |
|---|---|---|---|
| `tools/characters/body_m.glb` (build tool input only, not shipped: rest pose of the skeleton) | "Universal Base Characters [Standard]" (Superhero_Male_FullBody, Godot/UE-style skeleton), https://quaternius.itch.io/universal-base-characters | Quaternius | CC0 1.0 |
| `public/assets/characters/anims.glb`: standing (plain, tired, old), walking (plain, tired, old), trunk and arm motion of the seated clips | "100STYLE Dataset" (takes Neutral_ID, Neutral_FW, Depressed_ID, Depressed_FW, Old_ID, Old_FW), https://zenodo.org/records/8127870 (paper: https://doi.org/10.1145/3522618) | Ian Mason, Sebastian Starke, Taku Komura | CC BY 4.0 |
| `public/assets/characters/anims.glb`: crouch, talk, jog, sprint, driving, lying, seated leg pose | "Universal Animation Library [Standard]" (UAL1_Standard.glb), https://quaternius.itch.io/universal-animation-library | Quaternius | CC0 1.0 |

Changes made to the 100STYLE takes (`tools/characters/motion/retarget.py`): retargeted to our skeleton, cut to seamless loops,
drift and turning removed, finger tracks dropped (hands are posed at run time); the old walk is the neutral stride shortened
around the bearing of the old one; seated clips keep a still seated pose and take only trunk, head and arm motion.
The Quaternius clips lose their finger tracks and are otherwise unmodified.

## MakeHuman characters (`public/assets/characters/mh/`)

Built offline with headless Blender 4.2 and the MPFB2 extension (`tools/characters/build_mh.py`, `textures.py`).
MPFB2 (GPL code) is only used as a build tool; nothing from its code ships with the game. Everything below is CC0 1.0.

| asset | source | author | licence |
|---|---|---|---|
| base mesh, macro / detail targets, "game engine" rig weights (in `mh.bin`) | MPFB 2.0.18 data (https://extensions.blender.org/add-ons/mpfb/), MakeHuman system assets | MakeHuman team (Data Collection AB, Joel Palmius, Jonas Hauquier) | CC0 1.0 |
| skins `tex/skin_{young,middle,old}_{m,f}.jpg` (young/middleage/old asian male/female) | makehuman_system_assets_cc0.zip, https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html | MakeHuman team | CC0 1.0 |
| eyes (high-poly eyeball, brown iris `tex/eye.jpg`), teeth_base, tongue01, eyelashes01/02 | makehuman_system_assets_cc0.zip | MakeHuman team | CC0 1.0 |
| ARKit face units (expression morphs) | faceunits01 pack, https://static.makehumancommunity.org/assets/assetpacks/faceunits01.html | Mika Suominen | CC0 1.0 |

Our own work (no third-party data): hair, brows and strand atlas, the wet-hair veil, the body blends, face-detail
choices per cast member, the T-pose conversion, all shaders and runtime code. The light near and far triangle lists are
reduced from the same meshes (`tools/characters/lod/`, build tool only: meshoptimizer 0.24, Arseny Kapoulkine, MIT). Skins are tinted to each character's tone.

## Heads and clothes (`mh.bin`, `mh/tex/head_*.webp`, `mh/tex/gar_*.webp`, `print/`)

| used for | source | author | licence |
|---|---|---|---|
| wrinkle, pore and fold relief of the heads (`head_rel.webp`), old face shape | "Realistically (From Scratch) Sculpted Male Head", https://sketchfab.com/3d-models/1998bd0b05c74ac281a4603f89657544 | blackdidthis | CC BY 4.0 |
| skin tone variation (`head_tone.webp`), colour only, no likeness | "Bellus3D 3/4 Head Scan Example", https://sketchfab.com/3d-models/6d78a7ffafed472683388fc4cb43d848 | bellus3d | CC BY 4.0 |
| shirts with buttons (shirtS, shirtL, shirtT, shirtLT) | "Shirt For Ray II", https://sketchfab.com/3d-models/111eb353859b4add8742f5cc917935d6 | ChamberSu1996 | CC BY 4.0 |
| trousers, shorts | "Trousers", https://sketchfab.com/3d-models/836ccbe0600f44ceb0c7b4c217843fe4 | ChamberSu1996 | CC BY 4.0 |
| `print_check.webp`, `print_jacquard.webp`, `print_gingham.webp` | https://polyhaven.com/a/fabric_pattern_07, https://polyhaven.com/a/floral_jacquard, https://polyhaven.com/a/gingham_check | Poly Haven | CC0 1.0 |
| `print_sarong.webp` | Fabric 061, https://ambientcg.com/view?id=Fabric061 | ambientCG | CC0 1.0 |

Changes: the sculpt and the scan were fitted to the MakeHuman head and baked into our own maps (relief, tone); every
face is our own mix, no real person is shown. The garments were re-fitted and draped on our body, closed into one
cloth, reduced, re-unwrapped and re-baked; colours and prints are ours. T-shirt, tank top, sarong, skirt, dress, monk's robe and
sabai are our own cuts.

## Scanned hands and skin relief (`public/assets/characters/hands/`)

| file | source | author | licence |
|---|---|---|---|
| hand.bin, hand_col.webp, hand_nrm.webp | "hand", https://sketchfab.com/3d-models/a43c9c9059b24e2aa4af08d1a76f0916 | kevinruiz | CC BY 4.0 |
| skin_detail.webp | Skin Human 002 (normal and colour map), https://3dtextures.me/2019/01/24/skin-human-002/ | João Paulo (3dtextures.me) | CC0 1.0 |

Changes made to "hand" (`tools/characters/hands/`): its shape was transferred onto the MakeHuman hand topology
as per-vertex offsets and un-posed to our T-pose; colour, normal and roughness were baked into a new 2K atlas.
The player, the cast, the loading screen hand and the hand horde use it, re-tinted and re-proportioned.

## Clothing fabric detail (`public/assets/characters/fabric/`)

Photographed weave / fibre detail laid over the garments (`fabric_<name>.jpg`, greyscale, tileable).
Borrowed from the owner's other game (`special-telegram/public/assets/textures/clothing/`); only files whose every
row in that project's `CREDITS.md` is CC0 were taken (no unknown / web-photo / NC / ND material). Our processing:
greyscale, high-pass with a wrap-around blur (stays seamless), contrast normalised around mid-grey.

| file | source in special-telegram | original scan | author | licence |
|---|---|---|---|---|
| fabric_jersey.jpg | clothing/jersey_grey.jpg | https://polyhaven.com/a/cotton_jersey | Poly Haven | CC0 1.0 |
| fabric_poplin.jpg | clothing/shirt_white_poplin.jpg | https://polyhaven.com/a/stretch_poplin | Poly Haven | CC0 1.0 |
| fabric_linen.jpg | clothing/khakuay_indigo_cotton.jpg | https://polyhaven.com/a/rough_linen | Poly Haven | CC0 1.0 |
| fabric_denim.jpg | clothing/denim_dark.jpg | https://polyhaven.com/a/denim_fabric_06 | Poly Haven | CC0 1.0 |
| fabric_herringbone.jpg | clothing/suit_grey_wool.jpg | https://polyhaven.com/a/poly_wool_herringbone | Poly Haven | CC0 1.0 |
| fabric_satin.jpg | clothing/casino_gold_satin.jpg | https://polyhaven.com/a/crepe_satin | Poly Haven | CC0 1.0 |
| fabric_leather.jpg | clothing/sneaker_white_leather.jpg | https://polyhaven.com/a/leather_white | Poly Haven | CC0 1.0 |

Cloth market bags (Grandma Bua's indigo bag, the ย่าม shoulder bag), used as colour + normal map, unprocessed:

| file | source in special-telegram | original scan | author | licence |
|---|---|---|---|---|
| bag_indigo_linen.jpg + bag_indigo_linen_normal.jpg | clothing/khakuay_indigo_cotton.jpg + _normal.jpg | https://polyhaven.com/a/rough_linen | Poly Haven | CC0 1.0 |
