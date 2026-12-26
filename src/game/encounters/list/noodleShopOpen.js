// Auntie Lek's congee shop is still open (any hour, near the shop): the smell reaches Ton as he slows down past it.
// Human, warm, an optional stop (src/game/congee).
import { S, THREE } from '../helpers.js';

export const stationary = true;

export function canStart() {
  return S.speedKmh() < 35;
}

export async function run(E) {
  const at = S.landmark('noodleShop')?.anchors?.steamAnchor;
  const pos = at?.isObject3D ? at.getWorldPosition(new THREE.Vector3()) : S.landmarkPos('noodleShop');
  if (pos && S.distTo(pos) > 60) return;
  E.event('encounter:noodleShopOpen');
  await E.say(E.def.lines);
}
