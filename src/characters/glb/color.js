// sRGB hex helpers for appearance specs.
import * as THREE from 'three';

const _a = new THREE.Color(), _b = new THREE.Color();
export const toHex = (c) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : String(c));
const chan = (h) => { const s = toHex(h).replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
/** mix two sRGB colours, t = 0..1 */
export function mix(a, b, t) {
  const x = chan(a), y = chan(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
/** linear cloth colour: even black cloth reflects about 3 percent, washed white cotton about 55, a little yellowed */
export function clothColor(target, hex) {
  _a.set(toHex(hex)); _b.setRGB(0.028, 0.028, 0.03);
  const k = Math.min(1, 0.55 / Math.max(_a.r, _a.g, _a.b, 1e-3)), y = Math.min(1, Math.max(0, (_a.b - 0.4) / 0.3));
  _a.multiplyScalar(k); _a.g *= 1 - 0.03 * y; _a.b *= 1 - 0.09 * y;
  return target.setRGB(Math.max(_a.r, _b.r), Math.max(_a.g, _b.g), Math.max(_a.b, _b.b));
}
