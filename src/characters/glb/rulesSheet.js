// The rules paper as an object in Ton's hands: a thin old sheet with the memory of its folds, curled
// corners, light coming through it, and the relief and greasy patches of the same scan the writing is
// drawn on (src/ui/RulesPaper.js). PlayerActions owns the canvases and the pose of the sheet.
import * as THREE from 'three';
import { paintedMaterial } from '../../render/index.js';
import { heldSheet } from './grip.js';
import { PAPER_SCAN, loadPaperScan } from '../../ui/RulesPaper.js';

/** canvas size of the written side (the scan has the same 8:11 shape) */
export const SHEET_TEX = [1120, 1540];

const bump = (x, w) => Math.max(0, 1 - Math.abs(x) / w);

/** The flat, unfolded sheet (w x h metres, centred, facing +z): creases, a slack curl, lifted corners. */
export function rulesSheetGeometry(w, h) {
  const geo = new THREE.PlaneGeometry(w, h, 40, 52);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (w / 2), y = p.getY(i) / (h / 2);
    // held by its edges the sheet bows away from the eye at the sides and sags a little below
    let z = -0.0105 * x * x - 0.003 * Math.max(0, -y) ** 2;
    // folded in half both ways, then again: the main creases stand proud, the later ones sink
    z += 0.0024 * bump(x, 0.13) * (0.7 + 0.3 * y);
    z += -0.0026 * bump(y - 0.01 * x, 0.1) * (0.8 + 0.2 * x);
    z += 0.0012 * bump(y - 0.7, 0.07) - 0.0011 * bump(y + 0.52, 0.08) - 0.001 * bump(x - 0.83, 0.07);
    // panels between creases never lie quite flat
    z += 0.0011 * Math.sin(x * 4.1 + y * 1.7 + 0.6) * Math.cos(y * 3.3 - x * 0.8);
    // corners: one well thumbed (lower right), one curled back (upper right), the others just soft
    const c = (sx, sy, r) => Math.max(0, x * sx + y * sy - (2 - r)) / r;
    z += 0.016 * c(1, -1, 0.42) ** 2 - 0.011 * c(1, 1, 0.34) ** 2 + 0.005 * c(-1, 1, 0.26) ** 2 - 0.004 * c(-1, -1, 0.3) ** 2;
    p.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

let _maps = null;
/** normal (rgb) and roughness (g) maps read off the scan: fibres and creases; handled places shine */
function sheetMaps() {
  if (_maps) return _maps;
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    return { c, t };
  };
  const N = mk(560, 770), R = mk(280, 385);
  const flat = (o, col) => { const g = o.c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, o.c.width, o.c.height); };
  flat(N, 'rgb(128,128,255)');
  flat(R, 'rgb(0,235,0)');
  _maps = { normal: N.t, rough: R.t };
  loadPaperScan().then((ok) => {
    if (!ok) return;
    const read = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(PAPER_SCAN.img, 0, 0, w, h);
      return g.getImageData(0, 0, w, h).data;
    };
    {
      const w = N.c.width, h = N.c.height, d = read(w, h), g = N.c.getContext('2d'), out = g.createImageData(w, h);
      const L = (x, y) => { const i = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4; return d[i + 3] > 128 ? d[i + 1] / 255 : 0.72; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (L(x + 1, y) - L(x - 1, y)) * 2.6 + (L(x + 3, y) - L(x - 3, y)) * 1.4, dy = (L(x, y + 1) - L(x, y - 1)) * 2.6 + (L(x, y + 3) - L(x, y - 3)) * 1.4;
        const l = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
        out.data[i] = (-dx * l * 0.5 + 0.5) * 255;
        out.data[i + 1] = (dy * l * 0.5 + 0.5) * 255;
        out.data[i + 2] = (l * 0.5 + 0.5) * 255;
        out.data[i + 3] = 255;
      }
      g.putImageData(out, 0, 0);
      N.t.needsUpdate = true;
    }
    {
      // stained, greasy, handled paper is browner than clean paper: there it is smoother
      const w = R.c.width, h = R.c.height, d = read(w, h), g = R.c.getContext('2d'), out = g.createImageData(w, h);
      for (let i = 0; i < w * h * 4; i += 4) {
        const sat = d[i] ? 1 - d[i + 2] / d[i] : 0;
        out.data[i + 1] = 255 * (0.97 - 0.42 * Math.min(1, Math.max(0, (sat - 0.24) / 0.3)));
        out.data[i + 3] = 255;
      }
      g.putImageData(out, 0, 0);
      R.t.needsUpdate = true;
    }
  });
  return _maps;
}

/** Paper with the written canvas on it: worn relief, light shining through, readable in a dark cab. */
export function rulesSheetMaterial(tex) {
  const M = sheetMaps();
  tex.anisotropy = 8;
  const m = paintedMaterial({
    map: tex, normalMap: M.normal, normalScale: 0.7, roughnessMap: M.rough, roughness: 1,
    emissive: 0xffeed6, emissiveMap: tex, emissiveIntensity: 0.13, alphaTest: 0.5,
    brush: 0, wet: 0, puddles: 0, envReflect: 0.25, atmoRim: 0, translucency: 0.4, side: THREE.FrontSide, name: 'rulesPaper',
  });
  // The rules must stay readable a hand's width from a lamp (instruments behind the sheet, the dome above
  // it): the light on the paper levels off instead of burning the ink away. Paper and ink keep their ratio.
  const base = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.onBeforeCompile = (sh, r) => {
    base?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float lit = dot(outgoingLight, W) / max(dot(diffuseColor.rgb, W), 0.02);
  if (lit > 0.4) outgoingLight *= (0.4 + 0.25 * (1.0 - exp((0.4 - lit) / 0.25))) / lit;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key() + '|rulesSheet1';
  return m;
}

/** Tell Ton's hands where the edges of the sheet in `root` (its group, facing the eye along +z) are. */
export function registerHeldSheet(root, w, h) {
  heldSheet.root = root;
  // the torn left edge is a little inside the sheet; thumbs lie on the empty lower margins
  heldSheet.L = { pos: new THREE.Vector3(-0.462 * w, -0.3 * h, -0.004), along: new THREE.Vector3(0.88, 0.46, -0.1).normalize() };
  heldSheet.R = { pos: new THREE.Vector3(0.488 * w, -0.34 * h, -0.009), along: new THREE.Vector3(-0.88, 0.46, -0.1).normalize() };
}
