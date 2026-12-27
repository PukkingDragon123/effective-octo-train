# Vehicle asset credits

`public/assets/vehicle/taxi.glb`, `taxi_lod.glb` and `moto.glb` are assembled in headless Blender 4.2 by
`tools/blender/*.py`. The cabin is our own model; the outside of the car, its engine bay and the motorbike
start from the licensed models below, reshaped, cleaned of every badge and repainted. Paint, rust and dirt are
baked by `tools/blender/weather.py` from Cycles AO / curvature bakes, noise and the CC0 photo library.
Both vehicles are generic and unbadged: no manufacturer names, logos or badges.

## Third-party models (all CC BY 4.0, https://creativecommons.org/licenses/by/4.0/; changes as listed)

| asset | author | licence | source | how it is used |
|---|---|---|---|---|
| "Japanese sedan '86 - Low poly model" | Daniel Zhabotinsky | CC BY 4.0 | https://sketchfab.com/3d-models/5c17c582ef9549798f694b660feea42a | body panels, doors, bumpers, engine bay, trim and lamp sheets: subdivided, warped to our cabin and glass, panels given thickness, sunroof closed, badges, plates, wheels, seats removed, new livery |
| "Simple Car Wheel" | Ueezard | CC BY 4.0 | https://sketchfab.com/3d-models/44a23b056d294a1bb4ae721920a0ab0f | steel rims and tyres: simplified, darkened, brake drum added |
| "Car Battery" | amt16 | CC BY 4.0 | https://sketchfab.com/3d-models/5b60936580ab43eb9f0a21164a2ac40e | engine bay: simplified |
| "Car radiator" | flow3d | CC BY 4.0 | https://sketchfab.com/3d-models/7694147996f54ee28d58d81566440b8e | engine bay: simplified |
| "Old motorcycle" | Silversem | CC BY 4.0 | https://sketchfab.com/3d-models/b0d453e026b24d8496b14a2fa046f457 | `moto.glb`: simplified, tank emblem removed, paint aged, lamp lens replaced |
| "Front Car Seats" | D0uble_Zer0 | CC BY 4.0 | https://sketchfab.com/3d-models/b9ac688d07e94f41bdb3e0de4a434c48 | geometry only, in `tools/blender/assets/seat_front.glb` and `taxi.glb`: scaled, sagged, creased, simplified; front seats and (cut and widened) the rear bench. Original textures not used. Welt cords, stitching, bead cover and vinyl are ours |

## Surface scans (CC0, shipped as `public/assets/vehicle/cabin_*.jpg`, `paint_*.jpg`)

`cabin_*` repacked per file as normal (RG) + albedo contrast (B) unless noted; all ambientCG, CC0 1.0.

| file | source |
|---|---|
| `cabin_leather.jpg` (also `tools/blender/assets/leather033c_color.jpg`, painted into the atlas) | Leather033C, https://ambientcg.com/a/Leather033C |
| `cabin_plastic.jpg` | Plastic012A, https://ambientcg.com/a/Plastic012A |
| `cabin_cloth.jpg` | Fabric086, https://ambientcg.com/a/Fabric086 |
| `cabin_carpet.jpg` | Carpet012, https://ambientcg.com/a/Carpet012 |
| `cabin_wear.jpg` (R scratches, G dust, B greasy finger marks; not a normal map) | Scratches003, https://ambientcg.com/a/Scratches003 ; SurfaceImperfections016, https://ambientcg.com/a/SurfaceImperfections016 ; Fingerprints002, https://ambientcg.com/a/Fingerprints002 |
| `paint_wear.jpg` (exterior paint: R how readily it flakes, distance field of the scan's chips; G rain streaks; B mud spatter) | PaintedMetal008, https://ambientcg.com/a/PaintedMetal008 ; Leaking019B, https://ambientcg.com/a/Leaking019B ; Leaking004, https://ambientcg.com/a/Leaking004 ; SurfaceImperfections012, https://ambientcg.com/a/SurfaceImperfections012 |
| `paint_rust.jpg` | Rust005, https://ambientcg.com/a/Rust005 |

## Look-only references (proportions, details; never shipped)

| reference | source | used for |
|---|---|---|
| Toyota Corolla (1992) orthographic blueprint (side, front, rear, top) | the-blueprints.com, https://www.the-blueprints.com/blueprints/cars/toyota/40022/view/toyota_corolla_1992/ | traced profile, plan outline, cross-sections, door / window / wheel positions |
| "1992-1993 Toyota Corolla (AE101) 1.6 GLi Sedan (26-02-2018)" 02-08 | Wikimedia Commons, https://commons.wikimedia.org/wiki/Category:Toyota_Corolla_(E100)_sedan | side / front / rear proportions of a Thai-market E100, lamps, grille, bumpers, mouldings |
| "1992-1993 Toyota Corolla (AE101) 1.6 GLi 4-Auto in Bang Pli Samutprakarn (19-12-2016)" 01-07 | Wikimedia Commons (same category) | three-quarter views, wheel covers, Thai plates |
| "1995-1996 Toyota Corolla (AE101) 1.6 GXi 4-Auto Sedan (28-06-2018)" 01-05 | Wikimedia Commons (same category) | later front / tail lamp details |
| "1991 Toyota Corolla (AE101) SEL Sedan" 01, 03, 04, 05 | Wikimedia Commons (same category) | right-hand-drive dashboard, binnacle, wheel, console, seats |
| "Taxi meter in thailands.jpg" (green-yellow owner-driver taxi with TAXI-METER sign), "Bangkok Toyota Corolla taxi.JPG", "Parked Toyota Corolla cab outside Central Chidlom.jpg", "Taxi-meter in Pattaya 03/04", "Taxi-meter in Udon Thani.JPG", "BKK Taxi.jpg", "Bangkok Taxi.jpg", "Taxis in Khon Kaen 01.jpg", "Taxi (2287388613).jpg" | Wikimedia Commons, https://commons.wikimedia.org/wiki/Category:Taxis_in_Bangkok and https://commons.wikimedia.org/wiki/Category:Taxis_in_Thailand | green-yellow livery split, roof sign shape and rack, plates, vacant lamp placement |
| Brief images `refs/1.jpg`-`5.jpg` | supplied by the game owner | mood (night drive from the driver's seat, worn lived-in materials) |

Real-world dimensions (length 4.27 m, width 1.69 m, height 1.38 m, wheelbase 2.465 m) are
public specifications of the 1990s compact sedan class.

## Photo texture detail (CC0, already in the repo)

The atlas painter samples these library textures (`public/assets/textures/`, built by
`tools/photobash/`; every source is CC0 1.0 and listed with author and source page in
`docs/credits/textures.md`). They are mixed with procedural wear, never shipped as separate files.

| library texture | CC0 sources (see textures.md) | used on |
|---|---|---|
| `vehicle/taxi_paint_yellow`, `vehicle/taxi_paint_green` | ambientCG Scratches001, Scratches004, SurfaceImperfections006, Leaking004, Rust004 | body paint streaks, scratches, water spots, sill rust |
| `built/rust` | Poly Haven rust_coarse_01, ambientCG Rust004 | rust bleed at seams / arches, chip cores, pitted chrome |
| `ground/soil` | Poly Haven red_laterite_soil_stones, forest_ground_04 | road grime and mud low on the body |
| `tools/blender/assets/wear_scans.jpg` | ambientCG PaintedMetal006 (peeled paint), Scratches004, SurfaceImperfections013 | peeling, scratches and smears on taxi and motorbike paint |
| `vehicle/dash_plastic` | ambientCG Plastic012A, Scratches001 | dash / trim plastic grain |
| `vehicle/fabric_seat` | ambientCG Fabric012 | woven seat fabric |
| `vehicle/headliner` | ambientCG Fabric062 | headliner cloth and water stains |
| `vehicle/carpet` | Poly Haven dirty_carpet | floor carpet, parcel shelf |

## Dashboard symbols

The tell-tale lenses are cut from Font Awesome Free 6.5 icons (Fonticons, Inc., CC BY 4.0,
https://fontawesome.com/license/free), kept in `tools/blender/assets/lamp_icons/`; extruded shapes, no other change.

## Fonts

The raised "TAXI-METER" letters on the roof sign are geometry generated from Blender's built-in
font (Bfont, DejaVu Sans, Bitstream Vera licence: free use and modification, including
embedding as outlines).

## Blood on the glass, seats and dash

Scans listed under "Blood" in `textures.md` (Attinger et al. 2018, CC BY 4.0; public domain hand impressions; CC0 strokes). The liquid itself is simulated in `src/render/BloodSim.js`.

## Dirt on the glass and mirrors

`public/assets/textures/vehicle/glass_film.webp`: ambientCG SurfaceImperfections015 (dust), Smear004 (finger smears) and
SurfaceImperfections013 (dried splashes), CC0 1.0, <https://ambientcg.com>. Levels raised, packed into R, G, B.
