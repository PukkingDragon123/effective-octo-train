// The view belongs to the driver: at the wheel nothing turns his head for him. Every soft pull (rig.setFocus: somebody
// talks, somebody points, a hand on the glass) is dropped before the rig reads it (rig order 50). The only one kept is
// the short lean toward a thing in the cab the player has just pressed himself, and only while the car stands.
//   atWheel()   Ton sits in the driver's seat and the night is running
import { g } from '../context.js';
import { bus } from '../../core/Events.js';

export const atWheel = () => !!g.actions?.inTaxi && !g.isDying?.() && !!g.taxi;

function guard() {
  const rig = g.cameraRig;
  if (!rig?.focusTarget || !atWheel()) return;
  if (rig.focusTarget === g.taxi.controls?._inspectPos && Math.abs(g.taxi.speedKmh) < 3) return;
  rig.setFocus(null);
}

let installed = false;
bus.on('game:state', () => {
  if (installed || !g.engine) return;
  installed = true;
  g.engine.onUpdate(guard, 49.5);
});
