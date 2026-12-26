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
/** linear cloth colour: even black cloth reflects about 3 percent */
export function clothColor(target, hex) {
  _a.set(toHex(hex)); _b.setRGB(0.028, 0.028, 0.03);
  return target.setRGB(Math.max(_a.r, _b.r), Math.max(_a.g, _b.g), Math.max(_a.b, _b.b));
}
