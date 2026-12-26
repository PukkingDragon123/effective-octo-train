// Ah Kong's handwritten rules: ballpoint and pencil on one real old sheet.
//
// The sheet is assembled from CC0 scans (tools/characters/paper/build_sheet.py, docs/credits/ui.md):
// a page folded in a grid, a torn binding edge and worn corners in its alpha, tea rings, browning.
// No stain, fold or edge is drawn here; code only writes on it: the Sriracha hand, grapheme by
// grapheme with drift and pressure, then set into the paper (fibres break the stroke, the ink
// feathers a hair, it stays on the high side of the creases).
//
// drawRulesPaper(ctx, w, h, data) draws synchronously; call `await loadFonts()` first.
// Everything outside the torn sheet stays transparent (alphaTest / transparent). The same data
// always gives the same pixels (PlayerActions compares two draws to find a new line).
import { makeRng, noise } from '../core/math.js';
import { FONTS } from './fonts.js';
import * as NARRATIVE from '../game/data/index.js';

export const DEFAULT_RULES = [
  { id: 'r1', th: 'รับผู้โดยสารทุกคนที่โบกเรียก ไม่ว่าจะเป็นคนหรือไม่ใช่คน', en: 'Pick up everyone who hails you, human or not.' },
  { id: 'r2', th: 'ทุกเส้นทางไปจบที่ศาลเจ้ามารวย ซ้ายสำหรับคนตาย ขวาสำหรับคนเป็น', en: 'Every road ends at Ma Ruay Shrine. Left for the dead, right for the living.' },
  { id: 'r3', th: 'ไม่ว่าจะได้ยินอะไรจากเบาะหลัง อย่าหันไปมองเด็ดขาด', en: 'Whatever you hear from the back seat, never turn around to look.' },
  { id: 'r4', th: 'ถ้าผู้โดยสารไม่มีเงาในกระจก ห้ามมองหน้าเขาตรง ๆ', en: 'If a passenger has no reflection in the mirror, never look at their face directly.' },
  { id: 'r5', th: 'ถ้าได้ยินเสียงเคาะท้ายรถสามครั้ง ห้ามจอดเด็ดขาด', en: 'If you hear three knocks from the trunk, do not stop.' },
  { id: 'r6', th: 'ถ้าผู้โดยสารขอให้ปิดวิทยุ ให้ปิดทันที', en: 'If a passenger asks you to turn off the radio, turn it off at once.' },
  { id: 'r7', th: 'ถ้ามีเสียงเรียกชื่อจากข้างนอก อย่าขานรับ', en: 'If a voice outside calls your name, do not answer.' },
  { id: 'r8', th: 'ถ้ามีลมหายใจรดต้นคอ ให้กำพระไว้ แล้วมองตรงไปข้างหน้า', en: 'If breath touches your neck, hold the amulet and keep your eyes forward.' },
  { id: 'r9', th: 'ถ้าไฟในรถดับเอง อย่าเปิดมันอีก', en: 'If the cabin light goes out by itself, don’t switch it back on.' },
  { id: 'r10', th: 'ผ่านศาลให้บีบแตรสองครั้ง ขอทางเจ้าที่', en: 'Honk twice when you pass a shrine, to ask the spirits for passage.' },
];
export const HIDDEN_LINE = { th: 'กฎทุกข้อมีข้อยกเว้น ยกเว้นข้อสาม', en: 'Every rule has an exception, except rule three.' };
// Fallback paper text (the narrative data's PAPER wins when present).
const PAPER_DEFAULT = {
  title: { th: 'กฎสำหรับคนขับกะดึก', en: 'Rules for the Night-Shift Driver' },
  subtitle: { th: '(อ่านให้จำ อย่าทำหาย)', en: '(Learn them. Don\u2019t lose this.)' },
  footer: { th: 'ขับดี ๆ นะ ไอ้หนุ่ม — กง', en: 'Drive carefully, young man. — Kong' },
  forkSketch: { left: { th: 'ตาย', en: 'dead' }, right: { th: 'เป็น', en: 'living' } },
};

// Ah Kong's own corrections and emphasis (applied only when the text matches).
const CROSSOUTS = { r3: { before: 'มอง', word: 'ดู' }, r5: { before: 'จอด', word: 'ชะลอ' }, r9: { before: 'เปิด', word: 'แตะ' } };
const EMPHASIS = { r3: [{ w: 'เด็ดขาด', n: 2 }], r5: [{ w: 'เด็ดขาด', n: 1 }], r6: [{ w: 'ทันที', n: 1 }], r2: [{ w: 'ซ้าย', n: 1 }, { w: 'ขวา', n: 1 }] };

// design units of the page (the scan has the same 8:11 shape)
const W = 1024;
const H = 1408;
const INK = '#141a3c';
const GRAPHITE = '#33353b';
const INK_RGB = [0.085, 0.125, 0.37]; // what the ink lets through
const LEAD_RGB = [0.25, 0.25, 0.27];

const SEG_G = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;
const SEG_W = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const graphemes = (s) => (SEG_G ? Array.from(SEG_G.segment(s), (x) => x.segment) : [s]);
const words = (s) => (SEG_W ? Array.from(SEG_W.segment(s), (x) => x.segment) : s.split(/(\s+)/).filter(Boolean));

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
/** 2D context kept in CPU memory: we read pixels back and draw thousands of small strokes. */
const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Hand-drawn line with pressure variation. */
function handLine(g, rng, x0, y0, x1, y1, { width = 2, color = INK, alpha = 0.85, wave = 1.1 } = {}) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(4, Math.round(len / 10));
  const nx = -(y1 - y0) / (len || 1);
  const ny = (x1 - x0) / (len || 1);
  const ph = rng() * 10;
  g.strokeStyle = color;
  g.lineCap = 'round';
  let px = x0, py = y0;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const off = Math.sin(t * 3.1 + ph) * wave + (rng() - 0.5) * 0.5;
    const qx = x0 + (x1 - x0) * t + nx * off;
    const qy = y0 + (y1 - y0) * t + ny * off;
    const pressure = 0.65 + 0.35 * Math.sin(t * Math.PI) + (rng() - 0.5) * 0.15;
    g.globalAlpha = alpha * Math.min(1, pressure + 0.15);
    g.lineWidth = width * pressure;
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(qx, qy);
    g.stroke();
    px = qx;
    py = qy;
  }
  g.globalAlpha = 1;
}

/**
 * Write text by grapheme with an irregular baseline, rotation, size and pressure.
 * Returns { x (end), xs: Map(stringIndex -> x) }.
 */
function write(g, rng, text, x, y, o) {
  g.font = o.font;
  g.fillStyle = o.color;
  g.textBaseline = 'alphabetic';
  const xs = new Map();
  let idx = 0;
  const x0 = x;
  const gs = graphemes(text);
  const js = (o.size || 31) / 31; // the wobble of a hand scales with the size it writes
  for (const ch of gs) {
    xs.set(idx, x);
    idx += ch.length;
    const w = g.measureText(ch).width;
    if (/^\s+$/.test(ch)) {
      x += w * (0.85 + rng() * 0.3);
      continue;
    }
    const n = noise.noise2D(x * 0.009 + o.seed, y * 0.013);
    const n2 = noise.noise2D(x * 0.004 - o.seed, y * 0.007 + 3.1);
    const pressure = Math.max(0.5, Math.min(1, (o.pressure ?? 0.86) + n * 0.22 + (rng() - 0.5) * 0.1));
    const dy = (x - x0) * (o.slope || 0) + (n2 * (o.wave ?? 1.6) * 1.8 + Math.sin(x * 0.021 + o.seed) * (o.wave ?? 1.6) * 0.5 + (rng() - 0.5) * (o.jy ?? 1.5)) * js;
    const rot = (rng() - 0.5) * (o.rot ?? 0.055) + n2 * 0.03;
    const sc = 1 + (rng() - 0.5) * (o.sj ?? 0.07) + n * 0.03;
    g.save();
    g.translate(x, y + dy);
    if (o.skew) g.transform(1, 0, o.skew, 1, 0, 0);
    g.rotate(rot);
    g.scale(sc, sc * (1 + (rng() - 0.5) * 0.05));
    g.globalAlpha = (o.alpha ?? 1) * pressure;
    g.fillText(ch, 0, 0);
    if (pressure > 0.88 || o.heavy) {
      // pen pressed harder: a second, slightly offset pass thickens the stroke
      g.globalAlpha *= o.heavy ? 0.7 : 0.4;
      g.fillText(ch, 0.55, 0.2);
    }
    if (o.blob && rng() < 0.035) {
      g.globalAlpha = 0.5;
      g.beginPath();
      g.arc(1 + rng() * 2, -o.size * (0.1 + rng() * 0.5), 0.9 + rng() * 0.9, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    x += w * (1 + (rng() - 0.5) * 0.05) + (o.track || 0);
  }
  xs.set(text.length, x);
  g.globalAlpha = 1;
  return { x, xs };
}

function measure(g, text, font, track = 0) {
  g.font = font;
  return g.measureText(text).width + graphemes(text).length * track;
}

/**
 * Wrap a token list ([{t, strike}]) into lines no wider than maxW. Prefers breaking at a
 * space (Thai separates clauses with spaces) when that keeps the line at least half full,
 * which avoids a lone word dangling on the next line.
 */
function wrapTokens(g, tokens, font, maxW, track, again = false) {
  const items = [];
  for (const tok of tokens) for (const wd of words(tok.t)) items.push({ t: wd, strike: !!tok.strike, w: measure(g, wd, font, track) * (tok.strike ? 1.05 : 1), ws: /^\s+$/.test(wd) });
  // ไม้ยมก (ๆ) and ฯ belong to the word before them: never at the start of a line
  for (let i = 1; i < items.length; i++) if (/^[ๆฯ]/.test(items[i].t)) {
    let j = i - 1;
    if (items[j].ws && j > 0) j--;
    const w = items.slice(j, i + 1);
    items.splice(j, w.length, { t: w.map((x) => x.t).join(''), strike: w[0].strike, w: w.reduce((a, b) => a + b.w, 0), ws: false });
    i = j;
  }
  const lines = [];
  let cur = [];
  let cw = 0;
  let lastSpace = -1; // index in cur of the last whitespace item
  let lastSpaceW = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!cur.length && it.ws) continue;
    if (cw + it.w > maxW && cur.length) {
      if (lastSpace > 0 && lastSpaceW >= maxW * 0.5 && !it.ws) {
        // break at the clause space; carry the rest over
        const carry = cur.slice(lastSpace + 1);
        lines.push(cur.slice(0, lastSpace));
        cur = carry;
        cw = carry.reduce((a, b) => a + b.w, 0);
      } else {
        lines.push(cur);
        cur = [];
        cw = 0;
      }
      lastSpace = -1;
      if (it.ws && !cur.length) continue;
    }
    if (it.ws) {
      lastSpace = cur.length;
      lastSpaceW = cw;
    }
    cur.push(it);
    cw += it.w;
  }
  if (cur.length) lines.push(cur);
  // a scrap alone on the last line: turn earlier, so the two lines share the sentence
  if (!again && lines.length === 2 && lines[1].reduce((a, b) => a + b.w, 0) < maxW * 0.2) return wrapTokens(g, tokens, font, maxW * 0.74, track, true);
  // merge into strike / no-strike runs, trim edges
  return lines.map((l) => {
    const out = [];
    for (const it of l) {
      const last = out[out.length - 1];
      if (last && last.strike === it.strike) last.t += it.t;
      else out.push({ t: it.t, strike: it.strike });
    }
    if (out.length) {
      out[0].t = out[0].t.replace(/^\s+/, '');
      out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, '');
    }
    return out.filter((o) => o.t.length);
  });
}

function ruleTokens(rule) {
  const co = CROSSOUTS[rule.id];
  const th = rule.th || '';
  if (co) {
    const i = th.indexOf(co.before);
    if (i > 0) return [{ t: th.slice(0, i) }, { t: co.word, strike: true }, { t: ' ' + th.slice(i) }];
  }
  return [{ t: th }];
}

/** Normalise an annotation (string | {th,en} | [..]) to {th, en}. */
function noteOf(a) {
  if (a == null || a === false || a === '') return null;
  if (typeof a === 'string') return { th: a, en: '' };
  if (Array.isArray(a)) return { th: a.map((x) => (typeof x === 'string' ? x : x.th)).filter(Boolean).join(' · '), en: '' };
  if (typeof a === 'object' && (a.th || a.en)) return { th: a.th || '', en: a.en || '' };
  return { th: String(a), en: '' };
}

function truncate(g, text, font, maxW) {
  if (measure(g, text, font) <= maxW) return text;
  const gs = graphemes(text);
  while (gs.length > 1 && measure(g, gs.join('') + '…', font) > maxW) gs.pop();
  return gs.join('') + '…';
}

// ------------------------------------------------------------ the sheet (cached) ----
const _cache = new Map();

export const PAPER_SCAN = { img: null, promise: null };
export function loadPaperScan() {
  if (PAPER_SCAN.promise) return PAPER_SCAN.promise;
  if (typeof Image === 'undefined') return Promise.resolve(false);
  const img = new Image();
  img.decoding = 'async';
  img.src = 'assets/ui/paper_sheet.webp';
  PAPER_SCAN.promise = img.decode().then(() => {
    PAPER_SCAN.img = img;
    _cache.clear();
    return true;
  }, () => false);
  return PAPER_SCAN.promise;
}

/** The blank sheet at w x h: { canvas, data (RGBA), tooth (paper relief, about -1..1) }. */
function sheetAt(w, h) {
  const key = `${w}x${h}`;
  if (_cache.has(key)) return _cache.get(key);
  const c = canvas(w, h);
  const g = ctx2d(c);
  if (PAPER_SCAN.img) {
    g.imageSmoothingQuality = 'high';
    g.drawImage(PAPER_SCAN.img, 0, 0, w, h);
  } else {
    // the scan has not arrived: a plain sheet, redrawn when it has
    g.fillStyle = '#cfc2a6';
    g.fillRect(w * 0.02, h * 0.015, w * 0.96, h * 0.97);
  }
  const data = g.getImageData(0, 0, w, h).data;
  // relief of the sheet: its brightness against the local average
  const lw = Math.max(1, w >> 3), lh = Math.max(1, h >> 3);
  const lc = canvas(lw, lh);
  const lg = ctx2d(lc);
  lg.imageSmoothingQuality = 'high';
  lg.drawImage(c, 0, 0, lw, lh);
  const up = canvas(w, h);
  const ug = ctx2d(up);
  ug.imageSmoothingQuality = 'high';
  ug.drawImage(lc, 0, 0, w, h);
  const ld = ug.getImageData(0, 0, w, h).data;
  const tooth = new Float32Array(w * h);
  const rng = makeRng(77);
  for (let i = 0; i < tooth.length; i++) {
    const L = data[i * 4 + 1], M = ld[i * 4 + 1] || 1;
    tooth[i] = Math.max(-1, Math.min(1, (L / M - 1) * 9 + (rng() - 0.5) * 0.7));
  }
  const out = { canvas: c, data, tooth };
  if (_cache.size > 5) _cache.delete(_cache.keys().next().value);
  _cache.set(key, out);
  return out;
}

/** Set the written layers into the paper: multiply, broken by the fibres, feathered a hair. */
function setInk(ctx, w, h, sheet, inkC, penC) {
  const halo = canvas(w, h);
  const hg = ctx2d(halo);
  const d = Math.max(0.7, (w / W) * 1.15);
  hg.globalAlpha = 0.25;
  for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]]) hg.drawImage(inkC, x, y);
  const I = inkC.getContext('2d').getImageData(0, 0, w, h).data;
  const B = hg.getImageData(0, 0, w, h).data;
  const P = penC.getContext('2d').getImageData(0, 0, w, h).data;
  const img = ctx.getImageData(0, 0, w, h);
  const o = img.data, T = sheet.tooth;
  for (let i = 0, k = 0; k < T.length; k++, i += 4) {
    if (!o[i + 3]) continue;
    const ia = I[i + 3], ba = B[i + 3], pa = P[i + 3];
    if (!ia && !ba && !pa) continue;
    const t = T[k];
    // ballpoint: rides the high fibres, thins out in the pits; the feathering follows the fibres
    let a = (ia / 255) * (0.9 + 0.14 * t);
    const feather = sstep(0.2, 1, ba / 255 + t * 0.22) * 0.34;
    a = Math.min(0.96, Math.max(a, feather));
    // graphite only catches the tooth
    const l = Math.max(0, Math.min(0.9, (pa / 255) * (0.74 + 0.5 * t)));
    for (let c = 0; c < 3; c++) o[i + c] *= (1 - a * (1 - INK_RGB[c])) * (1 - l * (1 - LEAD_RGB[c]));
  }
  ctx.putImageData(img, 0, 0);
}

// ----------------------------------------------------------------- layout ----
/**
 * Lay the rules out at the largest writing that fits the sheet: big and airy for the first three,
 * smaller and tighter as the page fills up over the night.
 */
function layout(g, rules, ann, notes, data, hasHeader) {
  const n = rules.length;
  const crowded = sstep(9, 16, n);
  const m = { x0: 150 - 24 * crowded, xr: 930 + 34 * crowded };
  const titleSize = Math.round(60 - 14 * sstep(5, 13, n));
  const top = hasHeader ? 118 + titleSize * 1.75 - 26 * crowded : 110;
  const bottom = H - 62 + 14 * crowded;
  let L = null;
  for (let th = 47; th >= 18; th -= 1) {
    const en = Math.max(16.5 - 2.5 * sstep(14, 20, n), th * 0.5), pTh = Math.max(18, th * 0.66), pEn = Math.max(14, th * 0.44);
    const f = { th: `400 ${th}px ${FONTS.hand}`, en: `400 ${en}px ${FONTS.hand}`, pTh: `400 ${pTh}px ${FONTS.hand}`, pEn: `400 ${pEn}px ${FONTS.hand}` };
    const noteW = (a) => (a.th ? measure(g, a.th, f.pTh) : 0) + (a.en ? measure(g, a.en, f.pEn) + 14 : 0);
    const gap = th * (0.86 - 0.44 * sstep(4, 11, n));
    const rows = [];
    let y = top + th * 0.95;
    for (const r of rules) {
      const lines = wrapTokens(g, ruleTokens(r), f.th, m.xr - m.x0, 0.3);
      lines.forEach((toks, j) => {
        rows.push({ kind: 'th', r, toks, first: j === 0, last: j === lines.length - 1, y });
        y += th * 1.24;
      });
      y -= th * 1.24;
      const a = noteOf(ann[r.id]);
      let enLines = r.en ? wrapTokens(g, [{ t: r.en }], f.en, m.xr - m.x0 - 16, 0.2) : [], enK = 1;
      if (enLines.length === 2) {
        // a word or two over: write it a little smaller instead of leaving them alone on a line
        const over = measure(g, r.en, f.en, 0.2) / (m.xr - m.x0 - 16);
        if (over < 1.16) {
          enLines = [[{ t: r.en }]];
          enK = 0.99 / over;
        }
      }
      if (enLines.length) y += th * 0.3 + en * 0.95;
      let end = 0;
      enLines.forEach((toks, j) => {
        const text = toks.map((t) => t.t).join('');
        rows.push({ kind: 'en', text, y, k: enK });
        end = m.x0 + 16 + measure(g, text, f.en, 0.2) * enK;
        if (j < enLines.length - 1) y += en * 1.2;
      });
      if (a) {
        // beside the translation when there is room, otherwise on its own line under it
        if (enLines.length && end + 46 + noteW(a) <= m.xr + 20) rows.push({ kind: 'ann', a, x: Math.max(end + 46, m.xr - noteW(a) - 20), y, arrow: 'left' });
        else {
          y += pTh * 1.25;
          rows.push({ kind: 'ann', a, x: m.x0 + 60, y, arrow: 'hook' });
        }
      }
      y += gap + th * 1.0;
    }
    y -= th * 1.0;
    if (data.hiddenLine) {
      rows.push({ kind: 'hidden', y: y + th * 0.9 });
      y += th * 0.9 + en * 1.5;
      rows.push({ kind: 'hiddenEn', y });
      y += gap;
    }
    if (notes.length) {
      y += pTh * 0.4;
      const half = (m.xr - m.x0) / 2 - 20;
      for (let i = 0; i < notes.length; i++) {
        y += pTh * 1.35;
        const pair = notes[i + 1] && noteW(notes[i]) <= half && noteW(notes[i + 1]) <= half;
        rows.push({ kind: 'ann', a: notes[i], x: m.x0 + 24, y, arrow: 'dash' });
        if (pair) rows.push({ kind: 'ann', a: notes[++i], x: m.x0 + 24 + half + 30, y, arrow: 'dash' });
      }
      y += gap;
    }
    L = { rows, th, en, pTh, pEn, f, m, top, bottom, end: y, titleSize, crowded };
    if (y + th * 0.75 <= bottom) break;
  }
  return L;
}

// ------------------------------------------------------------------- main ----
/**
 * data {rules:[{id,th,en}] (numbered by position; an empty list gives the blank back of the sheet),
 *       annotations:{ruleId|passengerId: text|{th,en}}, revealed:[ruleIds],
 *       hiddenLine?: bool, hiddenAlpha?: 0..1 (legibility of the hidden line), seed?,
 *       fit?: rules to size the page for (keeps the old lines in place while a new one is written)}
 * `revealed` rules (proven by experience) get the player's pencil tick in the margin.
 */
export function drawRulesPaper(ctx, w, h, data = {}) {
  const blank = Array.isArray(data.rules) && !data.rules.length && !data.paper?.title?.th;
  const rules = data.rules?.length ? data.rules : blank ? [] : NARRATIVE.RULES?.length ? NARRATIVE.RULES : DEFAULT_RULES;
  const ann = data.annotations || {};
  const revealed = new Set(data.revealed || []);
  const seed = data.seed ?? 7;
  const sheet = sheetAt(w, h);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sheet.canvas, 0, 0);
  if (blank) return ctx.restore();

  // ink and pencil are written on their own layers, then set into the paper
  const inkC = canvas(w, h);
  const ink = ctx2d(inkC);
  ink.setTransform(w / W, 0, 0, h / H, 0, 0);
  const penC = canvas(w, h);
  const pen = ctx2d(penC);
  pen.setTransform(w / W, 0, 0, h / H, 0, 0);

  const paper = { ...PAPER_DEFAULT, ...(NARRATIVE.PAPER || {}), ...(data.paper || {}) };
  const hidden = data.hiddenText || NARRATIVE.HIDDEN_LINE || HIDDEN_LINE;
  const ruleIds = new Set(rules.map((r) => r.id));
  const notes = [];
  for (const k of Object.keys(ann)) {
    if (ruleIds.has(k) || k === 'hidden') continue;
    const n = noteOf(ann[k]);
    if (n) notes.push(n);
  }
  const hiddenNote = noteOf(ann.hidden);
  if (hiddenNote && !data.hiddenLine) notes.push(hiddenNote);

  const hasHeader = !!paper.title?.th;
  let L = layout(ink, rules, ann, notes, data, hasHeader);
  if (data.fit?.length > rules.length) {
    // same sizes and places as the fuller page
    const F = layout(ink, data.fit, ann, notes, data, hasHeader);
    L = { ...F, rows: F.rows.filter((r) => r.kind !== 'th' && r.kind !== 'en' ? true : false) };
    const own = new Set(rules.map((r) => r.id));
    let keep = false;
    L.rows = [];
    for (const r of F.rows) {
      if (r.kind === 'th') keep = own.has(r.r.id);
      else if (r.kind !== 'en' && r.kind !== 'ann') keep = true;
      if (keep) L.rows.push(r);
    }
  }
  const { th, en, pTh, pEn, f, m } = L;
  // every line gets its own random stream, so a new line never changes the ones above it
  const lineRng = (k) => makeRng((seed * 7919 + 13 + k * 104729) >>> 0);

  // ---- header ----
  if (hasHeader) {
    const rng = lineRng(1);
    const hs = L.titleSize, y = 118 - 12 * L.crowded;
    const r = write(ink, rng, paper.title.th, m.x0 - 18, y, { font: `400 ${hs}px ${FONTS.hand}`, size: hs * 0.6, color: INK, seed: 1.3, slope: -0.008, alpha: 0.96, pressure: 0.94 });
    handLine(ink, rng, m.x0 - 22, y + hs * 0.3, Math.min(r.x + 6, 780), y + hs * 0.22, { width: 2.6, alpha: 0.85, wave: 1.6 });
    const es = Math.max(17, hs * 0.38);
    write(ink, rng, [paper.title.en, paper.subtitle?.en].filter(Boolean).join('  '), m.x0 - 10, y + hs * 0.3 + es * 1.25, { font: `400 ${es}px ${FONTS.hand}`, size: es, color: INK, seed: 2.1, alpha: 0.58, pressure: 0.8 });
    if (paper.subtitle?.th) {
      const ss = Math.max(19, hs * 0.44);
      const sw = measure(ink, paper.subtitle.th, `400 ${ss}px ${FONTS.hand}`);
      if (r.x + 26 + sw < m.xr + 10) write(ink, rng, paper.subtitle.th, r.x + 26, y - 4, { font: `400 ${ss}px ${FONTS.hand}`, size: ss, color: INK, seed: 5.2, alpha: 0.82, slope: -0.02 });
    }
  }

  // ---- Ton's pencil: slanted, light, Thai then a smaller English ----
  const pencil = (row, rng) => {
    const { a: n, x, y, arrow } = row;
    const o = { font: f.pTh, size: pTh, color: GRAPHITE, seed: x * 0.01 + y * 0.003, alpha: 0.95, skew: -0.2, rot: 0.06, wave: 1.8, track: -0.2, pressure: 0.84 };
    const ln = (x0, y0, x1, y1) => handLine(pen, rng, x0, y0, x1, y1, { width: 1.7, color: GRAPHITE, alpha: 0.85, wave: 0.4 });
    const my = y - pTh * 0.32;
    if (arrow === 'left') {
      ln(x - 34, my + 1, x - 9, my - 1);
      ln(x - 34, my + 1, x - 27, my - 5);
      ln(x - 34, my + 1, x - 27, my + 7);
    } else if (arrow === 'hook') {
      ln(x - 38, my - pTh * 0.7, x - 38, my);
      ln(x - 38, my, x - 12, my);
    } else ln(x - 22, my, x - 10, my);
    let xe = x;
    if (n.th) xe = write(pen, rng, truncate(pen, n.th, f.pTh, m.xr + 30 - x), x, y, o).x + 14;
    if (n.en && xe < m.xr - 40) write(pen, rng, truncate(pen, n.en, f.pEn, m.xr + 34 - xe), xe, y, { ...o, font: f.pEn, size: pEn, alpha: 0.78 });
  };

  // ---- the lines ----
  const place = new Map(); // rule -> its position on the page (numbered by place, not by id)
  (data.fit?.length > rules.length ? data.fit : rules).forEach((r, i) => place.set(r.id, i + 1));
  let lineKey = 0;
  for (const row of L.rows) {
    if (row.kind === 'th') lineKey = place.get(row.r.id) * 40;
    const rng = lineRng(100 + lineKey++);
    const y = row.y;
    if (row.kind === 'th') {
      const r = row.r;
      const num = place.get(r.id);
      const key3 = r.id === 'r3'; // the one rule without an exception
      if (row.first) {
        const label = `${num}.`;
        const nf = `400 ${Math.round(th * 1.06)}px ${FONTS.hand}`;
        const nw = measure(ink, label, nf);
        const nx = m.x0 - 16 - nw;
        write(ink, rng, label, nx, y, { font: nf, size: th, color: INK, seed: num * 1.7, alpha: 0.95, heavy: key3 });
        if (key3) {
          for (let k = 0; k < 2; k++) {
            ink.save();
            ink.strokeStyle = INK;
            ink.globalAlpha = 0.75 - k * 0.2;
            ink.lineWidth = 2.2 - k * 0.5;
            ink.beginPath();
            ink.ellipse(nx + nw * 0.42 + k * 2, y - th * 0.34, th * 0.62 + k * 3, th * 0.54 + k * 2, -0.12 + k * 0.1, 0.3, Math.PI * 2 + 0.6);
            ink.stroke();
            ink.restore();
          }
        }
      }
      let x = m.x0 + (row.first ? 0 : 7) + (rng() - 0.5) * 7;
      const slope = (rng() - 0.62) * 0.013;
      for (const tok of row.toks) {
        const o = { font: f.th, size: th, color: INK, seed: num * 3.3 + (row.first ? 0.7 : 1.9), slope, blob: true, alpha: 0.97, heavy: key3, track: 0.3 };
        if (tok.strike) x += th * 0.2;
        const res = write(ink, rng, tok.t, x, y, o);
        if (tok.strike) {
          const yy = y - th * 0.3;
          for (let pass = 0; pass < 2; pass++) {
            ink.save();
            ink.strokeStyle = INK;
            ink.globalAlpha = 0.85;
            ink.lineWidth = Math.max(1.4, th * 0.055);
            ink.lineJoin = 'round';
            ink.beginPath();
            let px = x - 3, up = pass === 0;
            ink.moveTo(px, yy + (rng() - 0.5) * 4);
            while (px < res.x + 2) {
              px += th * (0.11 + rng() * 0.08);
              ink.lineTo(px, yy + (up ? -1 : 1) * th * (0.16 + rng() * 0.1));
              up = !up;
            }
            ink.stroke();
            ink.restore();
          }
          res.x += 5;
        } else {
          for (const e of EMPHASIS[r.id] || []) {
            let k = tok.t.indexOf(e.w);
            while (k >= 0) {
              const xa = res.xs.get(k) ?? x, xb = res.xs.get(k + e.w.length) ?? res.x;
              const dy = ((xa + xb) / 2 - x) * slope + th * 0.16;
              for (let u = 0; u < e.n; u++) handLine(ink, rng, xa - 2, y + dy + u * th * 0.13, xb + 3, y + dy + u * th * 0.13 + (rng() - 0.7) * 3, { width: Math.max(1.5, th * 0.055) - u * 0.4, alpha: 0.82 });
              k = tok.t.indexOf(e.w, k + 1);
            }
          }
        }
        x = res.x;
      }
      if (key3 && row.last) x = write(ink, rng, '!!', x + th * 0.25, y, { font: `400 ${Math.round(th * 1.1)}px ${FONTS.hand}`, size: th, color: INK, seed: 9, heavy: true }).x;
      if (row.last && revealed.has(r.id)) {
        // proven by experience: Ton's pencil tick at the end of the line
        const tx = Math.min(x + th * 0.35, W - 74);
        handLine(pen, rng, tx, y - th * 0.36, tx + th * 0.2, y - th * 0.06, { width: 2.8, color: GRAPHITE, alpha: 0.9, wave: 0.3 });
        handLine(pen, rng, tx + th * 0.2, y - th * 0.06, tx + th * 0.66, y - th * 0.82, { width: 2.5, color: GRAPHITE, alpha: 0.9, wave: 0.5 });
      }
    } else if (row.kind === 'en') write(ink, rng, row.text, m.x0 + 16, y, { font: `400 ${en * row.k}px ${FONTS.hand}`, size: en * row.k, color: INK, seed: y * 0.01 + 5, alpha: 0.56, pressure: 0.86, rot: 0.03, track: 0.2, slope: (rng() - 0.6) * 0.008 });
    else if (row.kind === 'ann') pencil(row, rng);
    else if (row.kind === 'hidden' || row.kind === 'hiddenEn') {
      // Ah Kong's faint pencil, pressed lightly: only legible up close or when wet
      const isTh = row.kind === 'hidden', size = isTh ? th * 0.92 : en;
      write(pen, rng, isTh ? hidden.th : hidden.en, m.x0 + (isTh ? 24 : 44), y, { font: `400 ${size}px ${FONTS.hand}`, size, color: GRAPHITE, seed: 21, alpha: (isTh ? 0.6 : 0.5) * (data.hiddenAlpha ?? 1), pressure: 0.76, rot: 0.03, slope: -0.006 });
      if (!isTh && hiddenNote) pencil({ a: hiddenNote, x: 640, y, arrow: 'left' }, rng);
    }
  }

  // ---- his goodbye, under the last line, and his name ----
  const room = L.bottom - L.end;
  if (hasHeader && room > 0) {
    const rng = lineRng(7);
    const parts = String((paper.footer || PAPER_DEFAULT.footer).th || '').split('—');
    const line = parts.length > 1 ? parts[0].trim() : '';
    const name = (parts.length > 1 ? parts[parts.length - 1] : parts[0]).trim() || 'อากง';
    const fs = Math.min(40, Math.max(24, th * 0.95));
    const sf = `400 ${fs}px ${FONTS.hand}`;
    let y = Math.min(L.bottom - 4, L.end + fs * (room > fs * 5 ? 2.1 : 0.9));
    if (line && room > fs * 3.2) {
      const lx = m.xr - 40 - measure(ink, line, sf);
      write(ink, rng, line, lx, y, { font: sf, size: fs, color: INK, seed: 33, alpha: 0.93, slope: -0.014 });
      const fe = String(paper.footer?.en || '').split('—')[0].trim();
      if (fe) write(ink, rng, fe, lx + 8, y + fs * 0.8, { font: `400 ${fs * 0.5}px ${FONTS.hand}`, size: fs * 0.5, color: INK, seed: 34, alpha: 0.54, slope: -0.01 });
      y += fs * 2.1;
    }
    const nm = `— ${name}`;
    const ns = fs * 1.18, nx = m.xr - 60 - measure(ink, nm, `400 ${ns}px ${FONTS.hand}`);
    write(ink, rng, nm, nx, Math.min(y, L.bottom), { font: `400 ${ns}px ${FONTS.hand}`, size: ns, color: INK, seed: 31, alpha: 0.96, slope: -0.05 });
  }

  setInk(ctx, w, h, sheet, inkC, penC);
  ctx.restore();
}
