// Save-format version. A new version clears every old save (the browser's and Electron's userData
// localStorage alike: the renderer's localStorage is the same API) before anything reads one.
// Runs at module load (imported first by MenuState), before Game.js touches g.saves.
export const SAVE_FORMAT = 8; // 8: three-rule paper, 14 rides, checkpoints

const KEY = 'dlbih.saveFormat';
try {
  const ls = window.localStorage;
  const cur = Number(ls.getItem(KEY) || 0);
  if (cur !== SAVE_FORMAT) {
    const drop = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith('dlbih.save.')) drop.push(k);
    }
    for (const k of drop) ls.removeItem(k);
    ls.setItem(KEY, String(SAVE_FORMAT));
    if (drop.length) console.info(`[save] format ${cur} -> ${SAVE_FORMAT}: cleared ${drop.length} old save entries`);
  }
} catch (e) {
  /* storage blocked: nothing to clear */
}
