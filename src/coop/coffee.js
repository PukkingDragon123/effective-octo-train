// Iced coffee the way it is sold on the roadside: poured over ice into a clear plastic bag, gathered, wound with a rubber
// band, a straw in it. Origin = the tied neck, +Y up; the straw ends at STRAW.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintedMaterial } from '../render/index.js';
import { clamp, lerp, noise, smoothstep } from '../core/math.js';

export const STRAW = new THREE.Vector3(0.017, 0.056, 0.002);
const DEEP = 0.142; // neck to bottom
const curve = (pts, x) => { let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]], k = clamp((x - a[0]) / (b[0] - a[0])); return lerp(a[1], b[1], k * k * (3 - 2 * k)); };
// half width over the depth below the neck (0..1): shoulders, a full belly, a rounded bottom
const SHAPE = [[0, 0.0055], [0.05, 0.0085], [0.2, 0.027], [0.42, 0.042], [0.68, 0.046], [0.86, 0.039], [0.96, 0.021], [1, 0.0005]];

/** the skin of the bag at depth v 0..1 and angle a; inset: how far inside the plastic */
function skin(v, a, inset, out) {
  const gather = 1 - smoothstep(0.05, 0.5, v), low = smoothstep(0.75, 1, v);
  let r = curve(SHAPE, v);
  // gathered into the neck: sharp folds that die out over the belly
  const f = Math.abs(((a * 11) / Math.PI + 0.7 * noise.noise2D(a * 2, 3)) % 2 - 1);
  r *= 1 + gather * 0.34 * (f - 0.5) * Math.min(1, v * 9);
  // lumps: ice pushing from inside; long soft creases where the plastic hangs
  const c = Math.cos(a), s = Math.sin(a);
  r *= 1 + 0.055 * noise.noise2D(c * 2.1 + 5, s * 2.1 + v * 6.5) * smoothstep(0.2, 0.45, v) + 0.022 * noise.noise2D(c * 6 + 9, s * 6 + v * 3);
  // two corners of the flat bag it was, at the bottom
  const corner = low * Math.pow(Math.abs(c), 6);
  r = Math.max(0.0004, r - inset);
  out.set(c * r * (1.08 + 0.35 * corner), -v * DEEP + 0.004 * corner, s * r * (0.86 - 0.2 * low));
  return out;
}
function shell(v0, inset, color) {
  const NU = inset ? 120 : 72, NV = inset ? 84 : 48, pos = [], col = [], idx = [], p = new THREE.Vector3(), k = new THREE.Color();
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const v = lerp(v0, inset ? 0.985 : 1, j / NV), a = (i / NU) * Math.PI * 2;
    skin(v, a, inset, p);
    pos.push(p.x, p.y, p.z);
    color(v, a, k, p);
    col.push(k.r, k.g, k.b);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  return finish(pos, col, idx);
}
function finish(pos, col, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** the ruffled end of the bag above the band */
function ruffle() {
  const NU = 64, NV = 10, pos = [], col = [], idx = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const v = j / NV, a = (i / NU) * Math.PI * 2, w = Math.sin(a * 7 + 1.3 * Math.sin(a * 2)) * 0.5 + Math.sin(a * 12 + 2) * 0.3;
    const r = 0.0052 + 0.017 * Math.pow(v, 1.3) * (1 + 0.55 * w * v), y = 0.002 + 0.034 * v - 0.007 * v * v + 0.006 * v * noise.noise2D(Math.cos(a) * 3, Math.sin(a) * 3);
    pos.push(Math.cos(a) * r * 1.15 - 0.004 * v, y, Math.sin(a) * r * 0.8);
    col.push(1, 1, 1);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  return finish(pos, col, idx);
}
function tube(points, r, sides, rgb, closed = false) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), points.length * 7, r, sides, closed), n = g.attributes.position.count, c = new THREE.Color(rgb), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

export function coffeeBag() {
  const dark = new THREE.Color(0x2b170b), milk = new THREE.Color(0x6a4a2b), ice = new THREE.Color(0x866347), root = new THREE.Group();
  root.name = 'coffeeBag';
  const drink = shell(0.24, 0.0016, (v, a, k) => {
    const n = noise.noise2D(Math.cos(a) * 1.6 + v * 3, Math.sin(a) * 1.6 + v * 5), cube = noise.noise2D(Math.cos(a) * 2.6 + 20, Math.sin(a) * 2.6 + v * 6);
    k.copy(dark).lerp(milk, clamp(0.62 - v * 0.5 + n * 0.45)); // the milk has not sunk through yet
    k.lerp(ice, smoothstep(0.2, 0.62, cube) * smoothstep(0.85, 0.3, v) * 0.6); // cubes against the plastic
  });
  // its surface, level under the shoulders
  const top = new THREE.Vector3(), P = [0, -0.24 * DEEP + 0.001, 0], C = [ice.r, ice.g, ice.b], I = [];
  for (let i = 0; i <= 120; i++) { skin(0.24, (i / 120) * Math.PI * 2, 0.0016, top); P.push(top.x, top.y, top.z); C.push(milk.r, milk.g, milk.b); if (i) I.push(0, i + 1, i); }
  const band = [];
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 8; band.push(new THREE.Vector3(Math.cos(a) * 0.0068, 0.0004 + (i / 40) * 0.0042 + Math.sin(a * 0.6) * 0.0006, Math.sin(a) * 0.0062)); }
  const straw = [new THREE.Vector3(0.009, -0.092, 0.004), new THREE.Vector3(0.006, -0.045, 0.002), new THREE.Vector3(0.0035, 0, 0), new THREE.Vector3(0.0065, 0.026, 0.0004), STRAW.clone()];
  const solid = new THREE.Mesh(mergeGeometries([drink, finish(P, C, I), tube(band, 0.0009, 6, 0x9c3a26), tube(straw, 0.0026, 12, 0xb9c9bd)]), paintedMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.3, brush: 0, dirt: 0, puddles: 0, wet: 0, side: THREE.DoubleSide, name: 'coffee' }));
  const film = new THREE.Mesh(mergeGeometries([shell(0.02, 0, (v, a, k) => k.setRGB(1, 1, 1)), ruffle()]), paintedMaterial({ vertexColors: true, color: 0x707874, roughness: 0.12, transparent: true, opacity: 0.17, side: THREE.DoubleSide, brush: 0, dirt: 0, puddles: 0, wet: 0, name: 'coffeeFilm' }));
  film.material.depthWrite = false;
  film.renderOrder = 2;
  solid.castShadow = true;
  root.add(solid, film);
  root.dispose = () => { for (const m of [solid, film]) { m.geometry.dispose(); m.material.dispose(); } root.removeFromParent(); };
  return root;
}
