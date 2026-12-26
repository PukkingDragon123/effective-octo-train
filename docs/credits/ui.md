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

## Code used by the two-player mode (src/coop, loaded only when เล่นสองคน is chosen)

| package | use | author | licence |
|---|---|---|---|
| trystero 0.27.0 (with @trystero-p2p/core and /nostr 0.27.0), https://github.com/dmotz/trystero | joins two games over WebRTC by room code | Dan Motzenbecker | MIT |
| @noble/secp256k1 3.3.0, https://github.com/paulmillr/noble-secp256k1 | signing of the join messages, comes with trystero | Paul Miller | MIT |
