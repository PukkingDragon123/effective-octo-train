# UI material credits

Real scans used by the overlay UI (src/ui). All CC0 1.0 (no attribution required; credited anyway).

| file | source | author | licence |
|---|---|---|---|
| public/assets/ui/paper_sheet.webp | White Paper Sheet Wrinkled (the folded sheet), https://freestocktextures.com/texture/white-paper-sheet-wrinkled,1648.html | Altphotos (altphotos.com) via FreeStockTextures | CC0 1.0 |
| public/assets/ui/paper_sheet.webp | Paper Cover Old (torn and worn edge = alpha, browning), https://freestocktextures.com/texture/paper-cover-old,692.html | FreeStockTextures | CC0 1.0 |
| public/assets/ui/paper_sheet.webp | Sheet of Paper With Tea Stains (stains), https://freestocktextures.com/texture/sheet-of-paper-with-tea-stains,1503.html | FreeStockTextures | CC0 1.0 |
| public/assets/ui/paper_sheet.webp | Old Paper (foxing), https://freestocktextures.com/texture/old-paper,1483.html | FreeStockTextures | CC0 1.0 |

The site's licence page (https://freestocktextures.com/license/) puts every photo under Creative Commons Zero.
`tools/characters/paper/build_sheet.py` assembles the four scans into one sheet. The rules paper
(src/ui/RulesPaper.js) and the sheet Ton holds (src/characters/glb/rulesSheet.js) both use it; code only
sets the handwriting (Charm) into it. Icons are simple SVG line work in the UI code.

## The loading picture (public/assets/ui/ink/*, index.html, src/ui/Loading.js)

Real ink paintings, all in the public domain. The scans are cropped, turned to one ink tone, cut out by
the difference from their own paper or silk, and faded; seals and writing are cropped away. Nothing is
painted or generated. Each work's own record was checked: Met `isPublicDomain: true` (Open Access, CC0),
Cleveland `share_license_status: CC0`, Mia `rights_type: Public Domain` (its open access page,
https://collections.artsmia.org/info/open-access: free to use and share without restriction).

| file | source | author | licence |
|---|---|---|---|
| mist.webp, veil.webp | Landscape, 16th century, The Metropolitan Museum of Art 51.95, https://www.metmuseum.org/art/collection/search/45070 | Kano Motonobu | Public domain, CC0 1.0 (Met Open Access) |
| bamboo_l.webp, bamboo_r.webp, stick.webp, ash.webp (the stick and its ash are straightened strokes of the culms) | Misty Bamboo on a Distant Mountain, 1753, The Metropolitan Museum of Art 1990.322a–d, https://www.metmuseum.org/art/collection/search/44620 | Zheng Xie | Public domain, CC0 1.0 (Met Open Access) |
| ghost1.webp, ghost1_wet.webp | Ghost (right of a pair), 1900, Minneapolis Institute of Art 2013.29.145.2, https://collections.artsmia.org/art/117161 | Terasaki Kōgyō | Public domain |
| ghost2.webp, ghost2_wet.webp | Ghost, late 19th century, Minneapolis Institute of Art 2013.29.114, https://collections.artsmia.org/art/116899 | Inagaki Ranpo | Public domain |
| ghost3.webp, ghost3_wet.webp | Ghost, c. 1883, Minneapolis Institute of Art 2013.29.153, https://collections.artsmia.org/art/117173 | Tsukioka Yoshitoshi | Public domain |
| ghost4.webp, ghost4_wet.webp | Ghost, early 19th century, Minneapolis Institute of Art 2013.29.1262, https://collections.artsmia.org/art/117051 | Shibata Gitō | Public domain |
| ghost5.webp, ghost5_wet.webp | Ghost, early 19th century, Minneapolis Institute of Art 2015.114.36, https://collections.artsmia.org/art/123843 | unknown, Japan | Public domain |
| smoke.webp (the wisp over the lamp) | Ghost and Oil Lamp, 1810, The Cleveland Museum of Art 1992.71, https://clevelandart.org/art/1992.71 | Tani Bun'ichi | CC0 1.0 |

## Code used by the two-player mode (src/coop, loaded only when เล่นสองคน is chosen)

| package | use | author | licence |
|---|---|---|---|
| trystero 0.27.0 (with @trystero-p2p/core and /nostr 0.27.0), https://github.com/dmotz/trystero | joins two games over WebRTC by room code | Dan Motzenbecker | MIT |
| @noble/secp256k1 3.3.0, https://github.com/paulmillr/noble-secp256k1 | signing of the join messages, comes with trystero | Paul Miller | MIT |

## The title lettering (`public/assets/ui/title.webp`, store pictures, trailer)
Made by `tools/title/letter.py` and `tools/title/gold.py`. The letter bodies start from **Srisakdi Bold** (Cadson Demak, SIL OFL 1.1), re-cut and warped, with three strokes grown into long fingers. The surface is real scans: gold leaf **Foil002** and **Metal034** (ambientCG, CC0 1.0), lit by the studio HDRI **studio_small_08** (Poly Haven, CC0 1.0).
