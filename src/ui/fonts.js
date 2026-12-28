// The game's typefaces (owner: Thai WITH heads only, never loopless; all SIL OFL 1.1, by Cadson
// Demak, bundled via @fontsource, Thai + Latin subsets only):
//   Lonyan (Srisakdi): the hand-drawn letter of the title, for everything the game says: titles, menus, subtitles,
//   objectives, the rules paper and notes (fonts.css; 400 and bold).
//   Niramit: only things printed or lit in the world: road signs, plates, the meter, gauges (400 / 500 / 600 / 700).
// Canvas-generated textures (signs, labels, the rules paper) must await loadFonts() before drawing.
import './fonts.css';
import '@fontsource/niramit/thai-400.css';
import '@fontsource/niramit/latin-400.css';
import '@fontsource/niramit/thai-500.css';
import '@fontsource/niramit/latin-500.css';
import '@fontsource/niramit/thai-600.css';
import '@fontsource/niramit/latin-600.css';
import '@fontsource/niramit/thai-700.css';
import '@fontsource/niramit/latin-700.css';

const REST = "'Niramit', 'Leelawadee UI', 'Thonburi', serif";
const OWN = `'Lonyan', ${REST}`;
const TITLE = `'Lonyan Title', ${REST}`;
const TEXT = "'Niramit', 'Leelawadee UI', 'Thonburi', sans-serif";

/** Font stacks for canvas & CSS use. */
export const FONTS = {
  body: OWN, // UI text, subtitles, menus
  sign: TEXT, // road signs, posters, labels: looped Thai with heads
  lcd: TEXT, // taxi meter, clocks, digital displays (tabular figures)
  hand: `'Lonyan Hand', ${REST}`, // handwriting: notes and the rules paper
  title: TITLE, // game title / menu headings
  display: TITLE, // chapter titles, death and ending cards
};

/** Weights bundled per family (use only these). */
export const FONT_WEIGHTS = { own: [400, 700], text: [400, 500, 600, 700] };

import { loadPaperScan } from './RulesPaper.js';

let promise = null;
/** Fonts (and the rules paper's scan, so canvas painters that await this get both). */
export function loadFonts() {
  if (promise) return promise;
  const specs = [[[400], 'Lonyan'], [FONT_WEIGHTS.own, 'Lonyan Title'], [[400], 'Lonyan Hand'], [FONT_WEIGHTS.text, 'Niramit']].flatMap(([ws, f]) => ws.map((w) => `${w} 32px '${f}'`));
  const sample = 'กขคงจ ศาลเจ้ามารวย ABC 123';
  promise = Promise.race([
    Promise.all([...specs.map((s) => document.fonts.load(s, sample).catch(() => null)), loadPaperScan()]),
    new Promise((r) => setTimeout(r, 4000)),
  ]).then(() => true);
  return promise;
}
