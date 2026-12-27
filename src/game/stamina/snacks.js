// The crisps in the cab: a bag always stands in the gap between the front seats (Ah Kong keeps the taxi stocked), so
// tiredness never needs money. Eaten with the left hand while the car stands (or crawls): every crisp fills a little of the
// bar (index.js, 'chips:bite'). Driving off puts the bag back; an empty bag is replaced when nobody is looking.
//   g.snacks = { chips, holding, place (Object3D, for the lesson's marker) }
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { Stage } from '../opening/common.js';
import { createChips } from '../opening/chips.js';

const SLOW = 6; // km/h
const PLACE = new THREE.Vector3(0.0, 0.6, 0.1); // bodyInner space: between the seats, behind the handbrake

class Snacks {
  constructor() {
    this.stage = new Stage();
    this.place = new THREE.Object3D();
    this.place.position.copy(PLACE);
    g.taxi.bodyInner.add(this.place);
    this.chips = createChips(this.stage, {
      id: 'taxi.chips', parent: this.place, position: new THREE.Vector3(), back: true, hand: 'L', count: 9,
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0.35, 0.05, 'YXZ')),
      enabled: () => this.can(),
    });
    this.goneT = 0;
    this._w = new THREE.Vector3();
    g.engine.onUpdate((dt) => this.update(dt), 13);
  }
  get holding() { return this.chips.state === 'held'; }
  can() {
    return !!g.actions?.inTaxi && !g.actions.busy && Math.abs(g.taxi.speedKmh) < SLOW && !g.isDying?.() && !g.actions.paper?.up && !g.economy?.hand?.up;
  }
  update(dt) {
    const C = this.chips;
    if (C.state === 'held') {
      const idle = g.engine.time - Math.max(C.lastEatAt, this.tookAt ?? -1e9);
      if (this.tookAt === undefined) this.tookAt = g.engine.time;
      else if (!g.actions?.inTaxi || Math.abs(g.taxi.speedKmh) > SLOW + 4 || idle > 9 || g.isDying?.()) C.putAway();
    } else {
      this.tookAt = undefined;
      if (C.state === 'gone') {
        this.goneT += dt;
        if (this.goneT > 20 && !g.cameraRig.isLookingAt(this.place.getWorldPosition(this._w), 40)) {
          this.goneT = 0;
          C.refill();
        }
      }
    }
  }
}

bus.on('game:state', () => {
  if (g.snacks || !g.engine || !g.taxi?.bodyInner || !g.save) return;
  try {
    g.snacks = new Snacks();
  } catch (e) {
    console.error('[snacks]', e);
  }
});
