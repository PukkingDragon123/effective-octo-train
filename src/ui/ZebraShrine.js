// The set of IncenseScene.js: a worn roadside zebra shrine (ศาลม้าลาย). Ceramic zebra figurines, red
// soda with straws, candle stubs, faded marigold strings and a three-colour cloth, all from the props
// kit with its photo materials. Every zebra is a little rigid body that can rock on its hooves and
// topple (zebra.push(dir, strength)).
import * as THREE from 'three';
import { zebraGeometry, zebraMaterial } from '../props/lib/zebraFigurine.js';
import { Kit, bevelBox } from '../props/lib/kit.js';
import { mat } from '../props/lib/materials.js';
import { candle, flowerString, redDrink } from '../props/lib/small.js';
import { shrinesReady, whenShrines } from '../props/lib/goods.js';
import { createThreeColourCloth } from '../props/shrines.js';

export { zebraGeometry, zebraMaterial };

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);


/** Everything on the ledge that is not a zebra: bottles, candle stubs, garlands and a cloth from the props kit. */
function offerings(scene, rng, shelfY, { bottles, stubs }) {
  const k = new Kit(77, { grime: 0.2, vary: 0.2 });
  for (const [x, z] of bottles) redDrink(k, { kind: 'bottle', p: [x, shelfY, z], r: rng() * 6, level: 0.35 + rng() * 0.4, straw: true, strawColor: rng() < 0.5 ? 0xc8708a : 0xe2ddd0 });
  for (const [x, z, color] of stubs) candle(k, { p: [x, shelfY, z], h: 0.03 + rng() * 0.05, rad: 0.011 + rng() * 0.004, color, flame: false });
  // old marigold strings: one lying in a loose loop on the ledge, one round the urn
  for (const [x, y, z, rx, rz] of [[-0.02, shelfY + 0.008, 0.1, 0.1, 0.032], [0, 0.004, 0, 0.068, 0.068]]) {
    const tw = rng() * 6, pts = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2, wob = 1 + 0.1 * Math.sin(a * 3 + tw);
      pts.push(V(x + Math.cos(a) * rx * wob, y, z + Math.sin(a) * rz * wob));
    }
    flowerString(k, pts, { color: 0x8a6a3a, rad: 0.0075 });
  }
  const g = k.build({ name: 'offerings' }), cloth = createThreeColourCloth({ seed: 5 });
  cloth.rotation.x = -Math.PI / 2;
  cloth.position.set(CLOTH.x, shelfY + 0.001, CLOTH.z - 0.09);
  g.add(cloth);
  g.userData.noDispose = true; // its materials belong to the game
  scene.add(g);
}
const CLOTH = { x: -0.44, z: 0.02, r: 0.06 }; // where it lies on the ledge

/** The ledge at the shrine's foot, a cast block with its arrises broken, and the earth it stands on. */
function ledge(scene, W, D, H, topY, zc) {
  const k = new Kit(78, { grime: 0.5, grimeH: H * 0.7, mossLow: 0.5, mossH: H * 0.6, moss: 0.3, streak: 0.4, vary: 0.2 });
  k.add(mat('concrete_moss'), bevelBox(W, H, D, 0.012, 0.08), { p: [0, topY - H / 2, zc], color: 0xa8a090, jitter: 0.0016, jitterFreq: 22 });
  k.add(mat('soil'), new THREE.PlaneGeometry(12, 12, 60, 60).rotateX(-Math.PI / 2), { p: [0, topY - H, 0], color: 0x5a5044, jitter: 0.02, jitterFreq: 3, w: { grime: 0, mossLow: 0.3 } });
  const g = k.build({ name: 'ledge' });
  g.userData.noDispose = true;
  scene.add(g);
}

/** A figurine as a rigid body that rocks on its hooves and topples. */
class Figurine {
  constructor(mesh, base, height, halfLong, halfLat) {
    this.mesh = mesh;
    this.base0 = base.clone();
    this.q0 = mesh.quaternion.clone();
    this.hc = height * 0.55; // centre of mass above the hooves
    this.halfLong = halfLong;
    this.halfLat = halfLat;
    this.theta = 0;
    this.omega = 0;
    this.state = 'rest';
    this.axis = new THREE.Vector3();
    this.pivot = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
  }

  /** Critical tip-over speed (rad/s) about an edge b from the centre. */
  _crit(b) {
    const R2 = b * b + this.hc * this.hc;
    return Math.sqrt((2 * 9.8 * (Math.sqrt(R2) - this.hc)) / (1.35 * R2));
  }

  /** Push horizontally along dir; strength 1 = just tips over, < 1 rocks back. */
  push(dir, strength) {
    if (this.state === 'down') return;
    const d = this._v.set(dir.x, 0, dir.z).normalize();
    if (this.state === 'rest') {
      const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(this.q0);
      const along = Math.abs(d.dot(fwd));
      this.b = this.halfLong * along + this.halfLat * (1 - along);
      this.axis.crossVectors(UP, d).normalize();
      this.pivot.copy(this.base0).addScaledVector(d, this.b);
      this.state = 'rock';
    }
    this.omega += this._crit(this.b) * strength * 1.02;
  }

  update(dt) {
    if (this.state !== 'rock') return;
    const n = 4, h = dt / n, b = this.b, hc = this.hc, I = 1.35 * (b * b + hc * hc);
    for (let k = 0; k < n; k++) {
      this.omega += (-9.8 * (b * Math.cos(this.theta) - hc * Math.sin(this.theta)) / I) * h;
      this.theta += this.omega * h;
      if (this.theta < 0) {
        // back on all four hooves: a ceramic clack, a smaller rock, then still
        this.theta = 0;
        this.omega = this.omega < -0.4 ? -this.omega * 0.32 : 0;
        if (this.omega === 0) this.state = 'rest';
      }
      if (this.theta > 1.42) {
        this.theta = 1.42;
        this.omega = -this.omega * 0.22;
        if (Math.abs(this.omega) < 0.6) {
          this.omega = 0;
          this.state = 'down';
        }
      }
    }
    this._q.setFromAxisAngle(this.axis, this.theta);
    this.mesh.quaternion.copy(this._q).multiply(this.q0);
    this.mesh.position.copy(this.base0).sub(this.pivot).applyQuaternion(this._q).add(this.pivot);
  }
}

/**
 * Dress the ledge around the urn (urn at the origin, ledge top at shelfY): a crowd of zebras in
 * three sizes facing the road (+Z), bottles, candle stubs, a garland. avoid: [{x, z, r}] areas left
 * free (the spirit house and its own offerings). Returns { figurines, update(dt), nearest(point, n) }.
 */
export function buildZebraShrine(scene, rng, shelfY, { W = 1.6, D = 1.3, H = 0.22, zc = -0.5, avoid = [] } = {}) {
  ledge(scene, W, D, H, shelfY, zc);
  const mats = [zebraMaterial({ seed: 0.3 }), zebraMaterial({ fade: 0.55, chip: 0.4, seed: 1.7 }), zebraMaterial({ fade: 0.2, chip: 0.9, seed: 3.1 }), zebraMaterial({ fade: 0.85, chip: 0.6, seed: 5.3 })];
  const geos = [zebraGeometry(rng, { headDown: 0, stride: 0.2 }), zebraGeometry(rng, { headDown: 0.12, stride: 0.45 }), zebraGeometry(rng, { headDown: 0.04, stride: 0.05 })];
  const figurines = [];
  const placed = [{ x: 0, z: 0, r: 0.1 }, CLOTH, ...avoid];
  const free = (x, z, r) => placed.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + r);
  // neat rows facing the road, smaller in front (shoulder 10-15 cm, 15-22 cm to the ears)
  const rows = [[0.1, 0.045, 0.16, 0.098], [0.12, -0.23, 0.2, 0.112], [0.14, -0.55, 0.38, 0.13], [0.15, -0.86, 0.42, 0.14]];
  let n = 0;
  for (const [h, z, xMin, step] of rows)
    for (let x = xMin; x <= W / 2 - 0.06; x += step)
      for (const sx of [-1, 1]) {
        const px = sx * x + (rng() - 0.5) * 0.012;
        const hh = h * (0.95 + rng() * 0.1);
        if (!free(px, z, 0.035) || rng() < 0.08) continue;
        placed.push({ x: px, z, r: 0.035 });
        const m = new THREE.Mesh(geos[n % 3], mats[(n * 7 + Math.floor(rng() * 3)) % 4]);
        m.scale.setScalar(hh);
        m.position.set(px, shelfY, z);
        m.rotation.y = -Math.PI / 2 + (rng() - 0.5) * 0.14; // facing the road
        scene.add(m);
        figurines.push(new Figurine(m, m.position, hh * 1.05, 0.62 * hh, 0.17 * hh));
        n++;
      }
  // a few big ones on the ground at the ledge's ends
  for (const [x, z, h] of [[-W / 2 - 0.16, zc + 0.2, 0.3], [W / 2 + 0.18, zc + 0.05, 0.34], [W / 2 + 0.12, zc + 0.45, 0.22]]) {
    const m = new THREE.Mesh(geos[n++ % 3], mats[n % 4]);
    m.scale.setScalar(h);
    m.position.set(x, shelfY - H, z);
    m.rotation.y = -Math.PI / 2 + (rng() - 0.5) * 0.4;
    scene.add(m);
    figurines.push(new Figurine(m, m.position, h, 0.42 * h, 0.11 * h));
  }
  // red soda with straws and candle stubs wherever the zebras leave room
  const room = (list, r) => list.filter(([x, z]) => free(x, z, r) && placed.push({ x, z, r }));
  const spots = {
    bottles: room([[-0.2, -0.06], [0.22, -0.02], [-0.55, 0.05], [0.6, -0.1], [0.42, 0.08]], 0.035),
    stubs: room([[-0.13, 0.08, 0xe6e0d0], [0.14, 0.09, 0xa8261c], [-0.36, 0.1, 0xe6e0d0], [0.33, -0.12, 0xa8261c]], 0.02),
  };
  // they share the shrine's pictures (props/shrines/shrines.glb): there as soon as that file is
  whenShrines(() => offerings(scene, rng, shelfY, spots));
  if (!shrinesReady()) import('../props/index.js').then((P) => P.loadPropAssets()).catch((e) => console.warn('[loading] offerings unavailable', e));
  return {
    figurines,
    update(dt) {
      for (const f of figurines) f.update(dt);
    },
    /** The n figurines closest to a point (by their base). */
    nearest(point, k = 2) {
      return [...figurines].sort((a, b) => a.base0.distanceToSquared(point) - b.base0.distanceToSquared(point)).slice(0, k);
    },
  };
}
