// What people bring to a shrine, and the two spirit houses it stands on: public/assets/props/shrines/shrines.glb
// (tools/blender/shrines.py). Everything small wears one 1K atlas of photographs, so it draws as one mesh.
import * as THREE from 'three';
import { paintedMaterial } from '../../render/index.js';
import { farTint } from './materials.js';

const W = 1024, H = 768;
// atlas tiles in pixels: x, y, size (the T of shrines.py)
const TILES = { rice: [0, 0, 512], weave: [768, 256, 256], brass: [0, 512, 256], petal: [256, 512, 256], ceramic: [512, 512, 256], ash: [896, 512, 128], plain: [768, 640, 128] };
const nodes = new Map(); // 'phum|near' -> [{ geo, key }]
let _mat = null;

/** u, v (0..1, mirrored beyond) inside an atlas tile -> [u, v] of the atlas */
export function tileUV(name, u, v) {
  const [x, y, n] = TILES[name], f = (t) => 1 - Math.abs((((t % 2) + 2) % 2) - 1);
  return [(x + 5 + f(u) * (n - 10)) / W, (y + 5 + f(v) * (n - 10)) / H];
}

/** The offerings' shared material (same shader as the gilded wood of the shrines). */
export function goodsMat() {
  if (_mat) return _mat;
  _mat = paintedMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, brush: 0.1, wet: 0.2, dirt: 0.1, name: 'props_goods' });
  _mat.userData.uvMode = 'keep';
  _mat.userData.shadows = false;
  return farTint(_mat, 0.75);
}

/** From buildings.js once the file is in. floats(geometry, matrix) -> plain float attributes. */
export function takeShrines(gltf, floats) {
  if (!gltf) return;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    let n = o;
    while (n && !n.name.includes('|')) n = n.parent;
    const name = n ? n.name : o.name, key = o.material.name;
    if (!nodes.has(name)) nodes.set(name, []);
    nodes.get(name).push({ geo: floats(o.geometry, o.matrixWorld), key });
    const s = o.material;
    if (key.startsWith('goods') && s.map && !goodsMat().map) {
      Object.assign(_mat, { map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap || s.roughnessMap, metalness: 1 });
      for (const t of [s.map, s.normalMap, s.roughnessMap]) if (t) t.anisotropy = 8;
      _mat.needsUpdate = true;
    }
  });
  for (const fn of waiting.splice(0)) fn();
}

const waiting = [];
export const shrinesReady = () => nodes.size > 0;
/** fn now, or as soon as the file is in (the shrine of the loading picture may be asked for before). */
export const whenShrines = (fn) => void (nodes.size ? fn() : waiting.push(fn));

/** [{ geo, key }] of a node ('phum|near', 'phum|far', 'yai|near', 'yai|far', 'rice|near'), [] when the file is missing. */
export function shrineParts(name) {
  if (!nodes.has(name)) console.warn('[props] shrines.glb has no', name);
  return nodes.get(name) || [];
}

/** A geometry whose UVs are 0..1 (or metres * k) laid onto one tile. */
export function onTile(geo, name, k = 1) {
  const g = geo.clone(), u = g.attributes.uv;
  for (let i = 0; i < u.count; i++) u.setXY(i, ...tileUV(name, u.getX(i) * k, u.getY(i) * k));
  return g;
}
