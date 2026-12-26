// The world sandbox with the modelled props loaded first, as Game.js does at boot.
// (sandbox=world skips loadPropAssets(), so it shows the procedural fallbacks.)
// Same params as sandbox=world; add buildings=0 to compare with the fallbacks.
import { loadPropAssets } from '../props/index.js';
import world from './world.js';

export default async function (ctx) {
  const st = await loadPropAssets();
  console.log(`[props-world] ${st.loaded.length} models loaded, ${st.failed.length} failed`);
  return world(ctx);
}
