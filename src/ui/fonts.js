// The game's typefaces (owner: Thai WITH heads only, never loopless; all SIL OFL 1.1, by Cadson
// Demak, bundled via @fontsource, Thai + Latin subsets only):
//   Trirong: titles and cards, 600 / 800, and 400 for large light lines.
//   Niramit: text, menus, subtitles, signs, gauges and printed props (400 / 500 / 600 / 700).
//   Charm: handwriting, the rules paper and notes (400, 700).
// Canvas-generated textures (signs, labels, the rules paper) must await loadFonts() before drawing.
import '@fontsource/trirong/thai-400.css';
import '@fontsource/trirong/latin-400.css';
import '@fontsource/trirong/thai-600.css';
import '@fontsource/trirong/latin-600.css';
import '@fontsource/trirong/thai-800.css';
import '@fontsource/trirong/latin-800.css';
import '@fontsource/niramit/thai-400.css';
import '@fontsource/niramit/latin-400.css';
import '@fontsource/niramit/thai-500.css';
import '@fontsource/niramit/latin-500.css';
import '@fontsource/niramit/thai-600.css';
import '@fontsource/niramit/latin-600.css';
import '@fontsource/niramit/thai-700.css';
import '@fontsource/niramit/latin-700.css';
import '@fontsource/charm/thai-400.css';
import '@fontsource/charm/latin-400.css';
import '@fontsource/charm/thai-700.css';
import '@fontsource/charm/latin-700.css';

const SERIF = "'Trirong', 'Niramit', 'Leelawadee UI', 'Thonburi', serif";
const TEXT = "'Niramit', 'Leelawadee UI', 'Thonburi', sans-serif";

/** Font stacks for canvas & CSS use. */
export const FONTS = {
  body: TEXT, // UI text, subtitles, menus
  sign: TEXT, // road signs, posters, labels: looped Thai with heads
  lcd: TEXT, // taxi meter, clocks, digital displays (tabular figures)
  hand: "'Charm', 'Niramit', cursive", // handwriting: notes and the rules paper
  title: SERIF, // game title / menu headings
  display: SERIF, // chapter titles, death and ending cards
};

/** Weights bundled per family (use only these). */
export const FONT_WEIGHTS = { serif: [400, 600, 800], text: [400, 500, 600, 700], hand: [400, 700] };

import { loadPaperScan } from './RulesPaper.js';

let promise = null;
/** Fonts (and the rules paper's scan, so canvas painters that await this get both). */
export function loadFonts() {
  if (promise) return promise;
  const specs = [[FONT_WEIGHTS.serif, 'Trirong'], [FONT_WEIGHTS.text, 'Niramit'], [FONT_WEIGHTS.hand, 'Charm']].flatMap(([ws, f]) => ws.map((w) => `${w} 32px '${f}'`));
  const sample = 'กขคงจ ศาลเจ้ามารวย ABC 123';
  promise = Promise.race([
    Promise.all([...specs.map((s) => document.fonts.load(s, sample).catch(() => null)), loadPaperScan()]),
    new Promise((r) => setTimeout(r, 4000)),
  ]).then(() => true);
  return promise;
}
