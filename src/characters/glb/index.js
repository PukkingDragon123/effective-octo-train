// Character system (MakeHuman CC0 bodies, re-sculpted heads, cut garments), same public API as the contract
// in src/characters/index.js.
//
//   await loadCharacterAssets();            // once at boot
//   const h = createHumanoidGLB(PRESETS.auntieSri);
//   const player = new PlayerBodyGLB();      // first-person body (PlayerBody API)
//
//   assets.js / mhpack.js / handpack.js   packs, textures, animation clips
//   look.js / mhrecipe.js   spec -> look, body blend, garments; randomPerson()
//   mhperson.js      one person's geometry (body, head, hair cards, garments, LOD)
//   mhmaterials.js   skin, hair, cloth and eye shaders; materials.js accessories
//   soft.js          loose cloth and long hair; facial.js direct face controls
//   rig.js / anim.js / actions.js / ghost.js   pose layers
//   Humanoid.js      the runtime character; PlayerBody.js the first-person body
import * as THREE from 'three';
import { paintedMaterial } from '../../render/index.js';
import { loadTemplates } from './assets.js';
import { HumanoidGLB, LOD_DISTANCE } from './Humanoid.js';
import { PlayerBodyGLB } from './PlayerBody.js';
import { ACTIONS } from './actions.js';
import { OUTFIT_TYPES } from './look.js';

export { HumanoidGLB, PlayerBodyGLB, ACTIONS, OUTFIT_TYPES, LOD_DISTANCE };
export { PRESETS, PASSENGERS } from '../Presets.js';
export { randomPerson } from './mhrecipe.js';
export { MH as MH_PACK } from './mhpack.js';

/** Load the character packs and animation clips (idempotent). */
export async function loadCharacterAssets() {
  await loadTemplates();
  return true;
}

/** Create a character from an appearance spec (same format as createHumanoid). Requires loadCharacterAssets(). */
export function createHumanoidGLB(spec = {}) {
  return new HumanoidGLB(spec);
}

/** Alias with the contract's name, so callers can swap modules: `import { createHumanoid } from './characters/glb/index.js'`. */
export const createHumanoid = createHumanoidGLB;

/** Animals (contract stub, unchanged from src/characters/index.js): elephant | elephantCalf | dog. */
export function createQuadruped(kind, opts = {}) {
  void opts;
  const root = new THREE.Group();
  const s = kind === 'elephant' ? 3 : kind === 'elephantCalf' ? 1.5 : 0.6;
  const m = new THREE.Mesh(new THREE.BoxGeometry(s * 0.6, s * 0.6, s), paintedMaterial({ color: 0x555555 }));
  m.position.y = s * 0.6;
  root.add(m);
  return { root, setGait() {}, walkTo(p) { root.position.copy(p); return Promise.resolve(); }, lookAt() {}, bark() {}, update() {}, dispose() { root.removeFromParent(); } };
}
export const Humanoid = HumanoidGLB;
export const PlayerBody = PlayerBodyGLB;
