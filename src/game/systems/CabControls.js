// The cab controls the monsters need, on top of the taxi's own hotkeys (src/vehicle):
//   doorLock (K · LB + d-pad down · touch "ล็อก" · the pin on the driver's door)   taxi.state.locked
//   highBeam (B · LB + d-pad up · touch "ไฟสูง")   low <-> high, straight to high from off
//   headlights (L)  is now a plain on / off (the stalk knob still steps off -> low -> high)
// Keys live in src/ui/keybinds.js (remappable). Doors unlock by themselves when somebody gets in or out.
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { input } from '../../core/Input.js';
import { interact } from '../../core/Interact.js';
import { LAYERS } from '../../core/layers.js';
import '../../ui/keybinds.js';

const SRC = { source: 'hotkey' };

export function setLock(on, opts = {}) {
  const t = g.taxi;
  if (!t || !!t.state.locked === !!on) return;
  t.setControl('lock', !!on, opts);
  // four pins drop together: a heavier clunk than the dash switches
  try {
    g.audio?.play?.('glovebox', { object: t.root, volume: 0.75, rate: on ? 0.72 : 0.82, variant: 0 });
  } catch (e) {
    /* cosmetic */
  }
  bus.emit('taxi:lock', { on: !!on });
}

const combo = { up: false, down: false };
function pads() {
  const p = input.gamepad;
  const down = (i) => !!p?.buttons?.[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5);
  const lb = down(4) && !down(5);
  const u = lb && down(12), d = lb && down(13);
  const hit = { high: u && !combo.up, lock: d && !combo.down };
  combo.up = u;
  combo.down = d;
  if (u || d) for (const a of ['leanLeft', 'gearUp', 'gearDown']) input.consume(a);
  return hit;
}

function tick() {
  const t = g.taxi;
  if (!t || !t.controlsEnabled || t.autopilotSpec) return;
  const hit = pads();
  if (input.pressed('headlights')) {
    input.consume('headlights'); // (before the taxi's own hotkey, which would step on to high)
    t.setControl('headlights', t.state.headlights === 'off' ? 'low' : 'off', SRC);
  }
  if (input.pressed('highBeam') || hit.high) t.setControl('headlights', t.state.headlights === 'high' ? 'low' : 'high', SRC);
  if (input.pressed('doorLock') || hit.lock) setLock(!t.state.locked, SRC);
}

let pinItem = null, pinBox = null;
function pin() {
  const t = g.taxi;
  const at = t?.parts?.lockPins?.fr;
  if (!at || pinItem) return;
  pinBox = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.06), new THREE.MeshBasicMaterial());
  pinBox.layers.set(LAYERS.INTERACT);
  at.add(pinBox);
  pinItem = interact.register({
    id: 'taxi.lock', object: pinBox, labelTH: 'ล็อกประตู', labelEN: 'Lock the doors', icon: 'hand', reach: 1.2,
    enabled: () => !!g.taxi?.interactionsEnabled && !!g.taxi?.isCameraInside?.(),
    onUse: () => setLock(!g.taxi.state.locked, { source: 'interact' }),
  });
}
bus.on('taxi:control', (e) => {
  if (e?.control === 'lock' && pinItem) {
    pinItem.labelTH = e.value ? 'ปลดล็อกประตู' : 'ล็อกประตู';
    pinItem.labelEN = e.value ? 'Unlock the doors' : 'Lock the doors';
  }
  // opening a door by hand pops its pin
  if (e?.control === 'door' && e.value?.open > 0) setLock(false);
});

let installed = false;
bus.on('game:state', () => {
  try {
    pin();
  } catch (e) {
    console.warn('[cab] lock pin', e);
  }
  if (installed || !g.engine) return;
  installed = true;
  g.engine.onUpdate(tick, 3);
});
