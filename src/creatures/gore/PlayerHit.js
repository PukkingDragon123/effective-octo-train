// What a hit does to Ton's own body. Two things, each with a cause:
//   the lids   faceBlood.lid (blinks, eyes squeezed shut) goes through the shared eyelids of ui/Eyelids.js
//   the ear    playerHit(hard 0..1): eyes shut for a moment and one ear rings; runs by itself on a hard 'taxi:collision'
import { engine } from '../../core/Engine.js';
import { clamp } from '../../core/math.js';
import { bus } from '../../core/Events.js';
import { faceBlood } from '../../render/index.js';
import { audio } from '../../audio/index.js';
import { eyelids } from '../../ui/Eyelids.js';
import { ringBuffer } from '../voices.js';

// the lids: the tired eyes (game/stamina) set eyelids.close every frame; the closer of the two wins, then theirs is put back
let base = 0, held = false;
engine.onUpdate(() => {
  held = faceBlood.lid > eyelids.close;
  if (!held) return;
  eyelids.install(engine);
  base = eyelids.close;
  eyelids.close = faceBlood.lid;
}, 94);
engine.onUpdate(() => {
  if (held) eyelids.close = base;
}, 96);

export function playerHit(hard = 1) {
  faceBlood.flinch(hard * 0.5);
  if (hard > 0.35) audio.playBuffer?.(ringBuffer(), { bus: 'sfx', volume: 0.05 + 0.13 * hard, pan: 0.35 });
}
bus.on('taxi:collision', (e) => {
  const v = e?.speed ?? 0;
  if (v > 5) playerHit(clamp(v / 14, 0.3, 1));
});
