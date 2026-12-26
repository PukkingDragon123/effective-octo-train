// Blood in and on the taxi (settings.gore = 'full' | 'reduced': sparser, thinner, greyer).
//   Glass: every pane with blood on it owns a BloodSim (render/BloodSim.js: a GPU height field + running
//   drops). Marks are scans of real spatter, ink impressions of real hands and dragged strokes; from there on
//   it is liquid: it slumps, runs, is pushed by the wind and the wipers, dries. The glass shader calls
//   GLASS_BLOOD_APPLY. Kinds: blood_handprint, blood_smear, blood_drip, blood_splatter, blood_impact.
//   Interior: setInteriorBlood(seat, amount) soaks a stain into a seat / floor mat; spatterAt() throws it on
//   the dash and the lining; bleedRoof(amount) swells drops under the headliner seam that fall on the dash.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { bloodDecalMaterial, bloodLiquidMaterial, BloodSim, BLOOD_SURFACE_GLSL, GORE_UNIFORM, GLOBAL_UNIFORMS, loadBloodScans, bloodAtlas, BLOOD_TILES } from '../render/index.js';
import { engine } from '../core/Engine.js';
import { settings } from '../core/Settings.js';
import { makeRng, clamp, lerp, smoothstep } from '../core/math.js';

const reduced = () => settings.get('gore') === 'reduced';

// ---------------------------------------------------------------------------
// glass
// ---------------------------------------------------------------------------
const NONE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
NONE.needsUpdate = true;
/** Uniforms every pane material carries. */
export const glassBloodUniforms = () => ({ tBlood: { value: NONE }, uBloodOn: { value: 0 }, uBloodPx: { value: new THREE.Vector4(1, 1, 1, 1) }, uBloodGore: GORE_UNIFORM, uLampPos: GLOBAL_UNIFORMS.uLampPos, uLampCol: GLOBAL_UNIFORMS.uLampCol });
/** Fragment declarations, and the block that lays the liquid over `col` / `alpha` (needs vM, col, alpha, uCabin). */
export const GLASS_BLOOD_GLSL = /* glsl */ `
uniform sampler2D tBlood;
uniform float uBloodOn;
uniform vec4 uBloodPx; // 1 / texels, 1 / metres
uniform float uBloodGore;
uniform vec4 uLampPos[4], uLampCol[4];
${BLOOD_SURFACE_GLSL}
vec2 bloodF(vec2 uv) { return texture2D(tBlood, uv).rg; }
`;
export const GLASS_BLOOD_APPLY = /* glsl */ `
  if (uBloodOn > 0.5) {
    // 5 taps spread over the pixel's own footprint: slope of the liquid and a clean edge
    vec2 fw = max(uBloodPx.xy, 0.5 * fwidth(vM)), bx = vec2(fw.x, 0.0), by = vec2(0.0, fw.y);
    vec2 bl = bloodF(vM - bx), br = bloodF(vM + bx), bd = bloodF(vM - by), bu = bloodF(vM + by);
    vec2 bf = bloodF(vM) * 0.36 + (bl + br + bd + bu) * 0.16;
    float bT = bf.x + bf.y;
    if (bT > 0.006) {
      // 1 thickness stands up as a bead does on glass
      vec2 bg = vec2(br.x - bl.x, bu.x - bd.x) * 0.0021 / (2.0 * fw / uBloodPx.zw);
      vec2 bs = gl_FragCoord.xy / uResolution;
      // the glass's own axes in the world, then the wet skin's normal
      vec3 dx = dFdx(vWP), dy = dFdy(vWP); vec2 mx = dFdx(vM), my = dFdy(vM);
      float det = mx.x * my.y - my.x * mx.y; det = abs(det) < 1e-12 ? 1e-12 : det;
      vec3 bU = normalize((dx * my.y - dy * mx.y) / det), bV = normalize((dy * mx.x - dx * my.x) / det);
      vec3 toEye = normalize(cameraPosition - vWP), gN = normalize(cross(bU, bV)); gN *= sign(dot(gN, toEye));
      vec3 bN = normalize(gN - bU * bg.x - bV * bg.y);
      vec3 around = vec3(0.004), refrB = col;
      if (uHasScene > 0.5) {
        refrB = texture2D(tSceneColor, clamp(bs - bg * 0.05, vec2(0.001), vec2(0.999))).rgb;
        around += texture2D(tSceneBlur, clamp(bs + bg * vec2(0.4, 0.35) + vec2(0.0, 0.08), vec2(0.01), vec2(0.99))).rgb;
      }
      float fr = 0.05 + 0.6 * pow(1.0 - clamp(dot(bN, toEye), 0.0, 1.0), 3.0);
      vec3 light = around * fr * 0.8;
      float edgeB = smoothstep(0.10, 0.45, length(bg)); // only where the skin curves: a lamp behind a flat mass is hidden by it
      for (int i = 0; i < 4; i++) {
        vec4 lp = uLampPos[i];
        if (lp.w <= 0.0) continue;
        vec3 l = lp.xyz - vWP; float dl = length(l); l /= dl;
        l -= 2.0 * min(dot(l, gN), 0.0) * gN; // a lamp out there lights the outer skin: seen through the glass
        float h = max(dot(bN, normalize(l + toEye)), 0.0);
        vec3 lc = uLampCol[i].rgb; lc /= max(1.0, max(lc.r, max(lc.g, lc.b)));
        light += lc * edgeB * (pow(h, 520.0) * 1.5 + pow(h, 60.0) * 0.035) / (1.0 + dl * dl * 0.0012);
      }
      // the dash and the dome lamp from below, inside
      float hd = max(dot(bN, normalize(normalize(gN * 0.7 - bV * 0.7) + toEye)), 0.0);
      light += (uCabin * 1.6 + vec3(0.09, 0.068, 0.045)) * (pow(hd, 160.0) + pow(hd, 20.0) * 0.03) * mix(0.06, 1.0, edgeB);
      vec3 amb = uCabin * 0.28 + around * 0.9 + uFogCol * 0.5 + vec3(0.014);
      vec4 b = bloodSurface(col, refrB, light, amb, bT, bf.x / max(bT, 1e-3), uBloodGore);
      col = b.rgb;
      alpha = max(alpha, b.a);
    }
  }
`;

/** The pane's liquid, made on first use. */
function simOf(pane) {
  if (!pane.blood) {
    const ws = pane.id === 'windshield' || pane.id === 'rear';
    const s = pane.fit?.size || [1.4, 0.8];
    const q = settings.get('quality');
    pane.blood = new BloodSim({ size: [Math.max(0.2, s[0]), Math.max(0.15, s[1])], px: ws ? (q === 'low' ? 1024 : 2048) : q === 'low' ? 512 : 1024 });
  }
  const B = pane.blood, U = pane.uniforms;
  U.uBloodPx.value.set(1 / B.w, 1 / B.h, 1 / B.size[0], 1 / B.size[1]);
  U.uBloodOn.value = 1;
  return B;
}

/**
 * Blood lands on a pane. kind 'blood_handprint'|'blood_smear'|'blood_drip'|'blood_splatter'|'blood_impact'; uv in the pane's
 * mask space (0..1, v up). opts { size=1, angle, drag, path [{x,y}...] (smear), drips (runs), count, seed, amount, mist }
 */
export function paintGlassBlood(pane, kind, uv, opts = {}) {
  const B = simOf(pane), rng = makeRng(opts.seed ?? ((Math.random() * 1e9) | 0));
  const u = uv.x ?? uv[0], v = uv.y ?? uv[1], k = opts.size ?? 1, am = (opts.amount ?? 1) * (opts.tint === 'betel' ? 0.32 : 1); // betel juice is thin
  const [W, H] = B.size;
  // the windshield is raked: what hits it spreads along the slope
  const along = pane.id === 'windshield' ? 1.55 : 1;
  if (kind === 'blood_handprint') {
    const rot = opts.angle ?? rng.range(-0.35, 0.35), s = 0.2 * Math.min(1.15, k), flip = rng() < 0.5;
    B.stamp(opts.light ? 'print1' : 'print0', u, v, { w: s, h: s, rot, flip, amount: 0.62 * am, runs: opts.drips ?? 4, mass: 0.75 });
    // it slid down: the palm's film drawn out under it
    if (opts.drag) B.stamp('smear1', u, v - (0.115 * k) / H, { w: 0.2 * k, h: 0.1 * k, rot: rot - Math.PI / 2, amount: 0.24 * am, runs: 2, mass: 0.7 });
  } else if (kind === 'blood_smear') {
    const a = opts.angle ?? -0.3, l = 0.16 * k;
    const pts = opts.path || [{ x: u - (Math.cos(a) * l) / W, y: v - (Math.sin(a) * l) / H }, { x: u + (Math.cos(a) * l) / W, y: v + (Math.sin(a) * l) / H }];
    for (let i = 0; i + 1 < pts.length; i++) {
      const dx = (pts[i + 1].x - pts[i].x) * W, dy = (pts[i + 1].y - pts[i].y) * H, L = Math.hypot(dx, dy);
      B.stamp('smear1', (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2, { w: L * 1.15, h: Math.min(0.17 * k, L * 0.5), rot: Math.atan2(dy, dx), flip: false, amount: 0.2 * am, runs: opts.drips ?? 3, mass: 0.8 });
      // it was wettest where the drag began
      if (i === 0) B.stamp('spatter2', pts[0].x, pts[0].y, { w: 0.2 * k, h: 0.2 * k, rot: rng.range(0, 6.28), amount: 1.1 * am, runs: 2 });
    }
  } else if (kind === 'blood_drip') {
    const n = Math.max(1, Math.round((opts.count ?? 3) * (reduced() ? 0.5 : 1)));
    for (let i = 0; i < n; i++) B.run(u + (rng.range(-0.5, 0.5) * n * 0.05) / W, opts.fromTop === false ? v : 0.995, rng.range(1, 2.4) * Math.min(1.4, k), rng.range(0, 1.6));
  } else if (kind === 'blood_impact') {
    // a body hit here: a thick wet mass, heavy drops flung off it, spatter all round
    const s = 0.2 * k, r = rng.range(-0.5, 0.5);
    B.stamp('pool', u, v, { w: s * 1.5, h: s * 1.5 * along, rot: r, amount: 1.25 * am, runs: 6, mass: 3 });
    B.stamp('pool', u + (0.42 * s) / W, v + (0.35 * s) / H, { w: s * 0.9, h: s * 0.9 * along, rot: r + 2.4, amount: 0.8 * am, runs: 4, mass: 2 });
    B.stamp('spatter2', u - (0.3 * s) / W, v, { w: s * 2.6, h: s * 2.6 * along, rot: r, amount: 1.7 * am, runs: 9, mass: 1.5 });
    B.stamp('spatter0', u, v + (0.2 * s) / H, { w: s * 2.9, h: s * 2.9 * along, rot: r * 0.4, amount: 1.7 * am, runs: 4, mass: 0.9 });
  } else if (kind === 'blood_splatter') {
    const s = 0.34 * k;
    B.stamp(['spatter0', 'spatter1', 'spatter2'][rng.int(0, 2)], u, v, { w: s, h: s * along, rot: opts.angle ?? rng.range(-0.15, 0.15), flip: rng() < 0.5, amount: 1.5 * am, runs: opts.drips ?? 7, mass: 1 });
    if (opts.mist !== false) B.stamp('spatter3', u, v, { w: s * 1.2, h: s * 1.2 * along, rot: rng.range(-0.2, 0.2), amount: 0.9 * am });
  }
}

/** Every frame: flow, drying, wind and rain on the panes that have blood. */
export function updateGlassBlood(pane, dt, speed = 0) {
  const B = pane.blood;
  if (!B?.any) return;
  // airflow up the raked windshield, backward along the side glass
  const s = Math.max(0, speed), w = pane.id === 'windshield' ? [0, Math.min(1.35, (s / 24) ** 2)] : pane.id === 'rear' ? [0, 0] : [Math.min(1.6, (s / 20) ** 2), 0.1 * Math.min(1, s / 20)];
  B.update(engine.renderer, dt, { wind: w, rain: pane.id === 'windshield' || s > 0 ? GLOBAL_UNIFORMS.uRain.value : 0 });
  pane.uniforms.tBlood.value = B.texture;
}

/** The wiper blade passed over [a0, a1] (mask-space pivot and radii as in GlassSystem). */
export function wipeGlassBlood(pane, pivot, a0, a1, r0, r1, dir, washing) {
  const B = pane.blood;
  if (!B?.any) return;
  const W = B.size[0];
  B.wipeSector({ pivot: [pivot[0] * W, pivot[1] * B.size[1]], a0, a1, r0: r0 * W, r1: r1 * W, dir: dir >= 0 ? 1 : -1, wash: washing ? 1 : 0 });
}

export function clearGlassBlood(pane) {
  pane.blood?.clear();
  pane.uniforms.uBloodOn.value = 0;
}

/** A scanned hand impression in the condensation (marks canvas: white = clear glass). */
export function stampPrint(g, x, y, s, rot, alpha = 0.9, light = false, done) {
  const put = () => {
    const img = bloodAtlas('print0')?.image, T = BLOOD_TILES[light ? 'print1' : 'print0'];
    if (!img) return;
    const w = img.width;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = alpha;
    g.globalCompositeOperation = 'lighten';
    g.drawImage(img, T[1] * w, T[2] * w, T[3] * w, T[4] * w, -s / 2, -s / 2, s, s);
    g.restore();
  };
  if (bloodAtlas('print0')) put();
  else loadBloodScans().then(() => (put(), done?.()));
}

// ---------------------------------------------------------------------------
// interior
// ---------------------------------------------------------------------------
const SEATS = {
  driver: { from: 'driverSeat', off: [0, 0.35, -0.1], size: 0.34 },
  frontPassenger: { from: 'frontPassengerSeat', off: [0, 0.35, -0.1], size: 0.34 },
  rearLeft: { from: 'rearLeftSeat', off: [0, 0.35, -0.08], size: 0.36 },
  rearRight: { from: 'rearRightSeat', off: [0, 0.35, -0.08], size: 0.36 },
  rearCenter: { from: 'rearCenterSeat', off: [0, 0.35, -0.08], size: 0.34 },
  floorFront: { from: 'frontPassengerSeat', off: [0, 0.2, -0.5], size: 0.42, down: 1.0 },
  floorRear: { from: 'rearCenterSeat', off: [0, 0.2, -0.45], size: 0.5, down: 1.0 },
  floorDriver: { from: 'driverSeat', off: [-0.02, 0.2, -0.5], size: 0.36, down: 1.0 },
};

export class TaxiBlood {
  constructor(taxi) {
    this.taxi = taxi;
    this.group = new THREE.Group();
    this.group.name = 'blood';
    taxi.bodyInner.add(this.group);
    this.stains = {};
    this.roof = null;
    this.splats = [];
    this.marks = [];
    this.drops = [];
    this._ray = new THREE.Raycaster();
    this._ray.layers.enableAll();
  }

  /** Cast a ray in body space against the cabin; returns {mesh, point(world), normal(world)} or null. */
  _hit(fromLocal, dirLocal, far = 1.2) {
    const t = this.taxi;
    t.root.updateMatrixWorld(true);
    const o = t.bodyInner.localToWorld(fromLocal.clone());
    const q = t.bodyInner.getWorldQuaternion(new THREE.Quaternion());
    this._ray.set(o, dirLocal.clone().normalize().applyQuaternion(q));
    this._ray.far = far;
    const hit = this._ray.intersectObjects(t.cabinSurfaces(), false).find((h) => h.face);
    if (!hit) return null;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (n.dot(this._ray.ray.direction) > 0) n.negate();
    return { mesh: hit.object, point: hit.point, normal: n };
  }

  /** Project a decal (world-space hit) and bring it into the body group. */
  _decal(hit, size, mat, spin = Math.random() * 6.28) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), spin));
    const e = new THREE.Euler().setFromQuaternion(q);
    let geo;
    try {
      geo = new DecalGeometry(hit.mesh, hit.point, e, size);
    } catch (err) {
      return null;
    }
    if (!geo.attributes.position.count) return null;
    const inv = new THREE.Matrix4().copy(this.taxi.bodyInner.matrixWorld).invert();
    geo.applyMatrix4(inv);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  /** A stain seeping into a seat or the floor mat. seat: driver|frontPassenger|rearLeft|rearRight|rearCenter|floorFront|floorRear|floorDriver */
  setInteriorBlood(seat, amount = 1) {
    const spec = SEATS[seat];
    if (!spec) return;
    let st = this.stains[seat];
    if (!st) {
      const base = this.taxi.anchorLocal(spec.from).add(new THREE.Vector3(...spec.off));
      const hit = this._hit(base, new THREE.Vector3(0, -1, 0), spec.down ?? 0.8);
      if (!hit) return;
      const mat = bloodDecalMaterial({ tile: 'pool', cloth: spec.down ? 0.5 : 0.8, spread: 0.02, amount: 0.8 });
      const size = spec.size * 1.5 * (reduced() ? 0.75 : 1);
      const mesh = this._decal(hit, new THREE.Vector3(size, size, 0.25), mat);
      if (!mesh) return;
      st = this.stains[seat] = { mesh, mat, amount: 0, target: 0 };
    }
    st.target = clamp(amount, 0, 1);
  }

  /** Drips falling from the headliner seam onto the dash. amount 0..1 (0 stops; stains stay). */
  bleedRoof(amount = 1) {
    if (!this.roof) {
      // where the headliner meets the windshield header
      const sw = this.taxi.anchorLocal('rearviewMirror');
      const probe = this._hit(new THREE.Vector3(0, sw.y - 0.05, sw.z + 0.12), new THREE.Vector3(0, 1, 0), 0.5);
      const seamY = probe ? this.taxi.bodyInner.worldToLocal(probe.point.clone()).y : sw.y + 0.08;
      const seamZ = sw.z + 0.12;
      let seamMesh = null;
      if (probe) seamMesh = this._decal(probe, new THREE.Vector3(1.15, 0.34, 0.3), bloodDecalMaterial({ tile: 'smear1', cloth: 0.7, spread: 0.02, amount: 0.7 }), 0);
      const emitters = [];
      const rng = makeRng(77);
      for (let k = 0; k < 7; k++) {
        const x = lerp(-0.5, 0.5, (k + rng.range(0.1, 0.9)) / 7);
        const from = new THREE.Vector3(x, seamY - 0.004, seamZ + rng.range(-0.03, 0.03));
        const h = this._hit(from.clone().add(new THREE.Vector3(0, -0.01, 0)), new THREE.Vector3(0, -1, 0), 1.3);
        // keep the landing spot in body space (the taxi moves on)
        const inv = new THREE.Matrix4().copy(this.taxi.bodyInner.matrixWorld).invert();
        const land = h ? { mesh: h.mesh, pLocal: h.point.clone().applyMatrix4(inv), nLocal: h.normal.clone().transformDirection(inv) } : null;
        emitters.push({ from, land, t: rng.range(0, 3), grow: 0, period: rng.range(2.2, 4.5) });
      }
      const dropMat = bloodLiquidMaterial();
      const dropGeo = hangingDrop();
      const hanging = new THREE.InstancedMesh(dropGeo, dropMat, emitters.length);
      const falling = new THREE.InstancedMesh(dropGeo, dropMat, 24);
      hanging.frustumCulled = falling.frustumCulled = false;
      falling.count = 0;
      this.group.add(hanging, falling);
      this.roof = { amount: 0, target: 0, emitters, hanging, falling, seamMesh, seamMat: seamMesh?.material || null, dropMat };
    }
    this.roof.target = clamp(amount, 0, 1);
  }

  update(dt) {
    const speed = (this.taxi.speedKmh || 0) / 3.6;
    for (const id of this.taxi.glass.ids) updateGlassBlood(this.taxi.glass.panes[id], dt, speed);
    // everything on the seats and the dash dries over a few minutes
    this._dry = (this._dry || 0) + dt;
    if (this._dry > 1) {
      for (const m of [...this.marks, ...this.splats.map((q) => q.mesh)]) m.material.userData.blood.y = Math.min(1, m.material.userData.blood.y + this._dry / 200);
      this._dry = 0;
    }
    // stains seep outward through the fabric
    for (const st of Object.values(this.stains)) {
      if (Math.abs(st.amount - st.target) > 1e-3) {
        st.amount += clamp(st.target - st.amount, -dt * 0.3, dt * 0.06);
        st.mat.userData.blood.z = lerp(0.04, 1, smoothstep(0, 1, st.amount));
      }
    }
    const R = this.roof;
    if (!R) return;
    R.amount = lerp(R.amount, R.target, 1 - Math.exp(-dt * 0.8));
    if (R.seamMat) R.seamMat.userData.blood.z = lerp(0.03, 0.95, Math.min(1, R.amount * 1.2 + (R.everBled || 0)));
    if (R.amount > 0.05) R.everBled = Math.max(R.everBled || 0, R.amount * 0.6);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const red = reduced();
    R.emitters.forEach((e, k) => {
      // drops swell under the seam, then let go
      if (R.amount > 0.02) e.grow += (dt / e.period) * (0.4 + R.amount * 1.6) * (red ? 0.6 : 1);
      if (e.grow >= 1) {
        e.grow = 0;
        if (this.drops.length < 24) this.drops.push({ p: e.from.clone().add(new THREE.Vector3(0, -0.006, 0)), v: 0, land: e.land, r: 0.0035 + Math.random() * 0.0015 });
      }
      const r = 0.0012 + e.grow * 0.0032;
      m.compose(p.copy(e.from).add(s.set(0, -r * 0.9, 0)), q.identity(), s.set(r, r * (1 + e.grow * 0.8), r));
      R.hanging.setMatrixAt(k, m);
    });
    R.hanging.instanceMatrix.needsUpdate = true;
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.v += 9.81 * dt;
      d.p.y -= d.v * dt;
      const landY = d.land ? d.land.pLocal.y : 0.3;
      if (d.p.y <= landY) {
        if (d.land) {
          const W = this.taxi.bodyInner.matrixWorld;
          this._splat({ mesh: d.land.mesh, point: d.land.pLocal.clone().applyMatrix4(W), normal: d.land.nLocal.clone().transformDirection(W) }, d.r);
        }
        this.drops.splice(i, 1);
        continue;
      }
    }
    for (const d of this.drops) {
      m.compose(d.p, q.identity(), s.set(d.r * 0.8, d.r * 1.6, d.r * 0.8));
      R.falling.setMatrixAt(n++, m);
    }
    R.falling.count = n;
    R.falling.instanceMatrix.needsUpdate = true;
  }

  _splat(hit, r) {
    // nearby splats grow into a pool instead of stacking new decals
    const pl = this.taxi.bodyInner.worldToLocal(hit.point.clone());
    const near = this.splats.find((s) => s.point.distanceTo(pl) < 0.02);
    if (near) {
      near.n++;
      const b = near.mat.userData.blood;
      b.z = Math.min(1, b.z + 0.05);
      b.y *= 0.8;
      return;
    }
    if (this.splats.length >= 40) return;
    const mat = bloodDecalMaterial({ tile: 'pool', spread: 0.6 });
    const size = (0.045 + r * 9) * (reduced() ? 0.7 : 1);
    const mesh = this._decal(hit, new THREE.Vector3(size, size, 0.06), mat);
    if (mesh) this.splats.push({ mesh, mat, point: pl, n: 1 });
  }

  /**
   * Blood thrown on the cabin (dash, seats, lining): a scan projected where the ray from `from` along `dir`
   * (both body space) lands. o { size=0.35, tile='spatter0'|'pool'..., amount=1.2, cloth, spread }. -> mesh | null
   */
  spatterAt(from, dir, o = {}) {
    if (this.marks.length >= 14) return null;
    const hit = this._hit(from, dir, o.far ?? 1.6);
    if (!hit) return null;
    const cloth = o.cloth ?? (/seat|cloth|carpet|headliner|vinyl/i.test([].concat(hit.mesh.material)[0]?.name || '') ? 0.6 : 0);
    const mat = bloodDecalMaterial({ tile: o.tile ?? 'spatter0', amount: (o.amount ?? 1.3) * (reduced() ? 0.6 : 1), cloth, spread: o.spread ?? 1 });
    const s = (o.size ?? 0.35) * (reduced() ? 0.75 : 1);
    const m = this._decal(hit, new THREE.Vector3(s, s, o.depth ?? 0.22), mat, o.spin);
    if (m) this.marks.push(m);
    return m;
  }

  /** Remove every blood decal, drop and the glass blood. */
  clear() {
    for (const st of Object.values(this.stains)) {
      st.mesh.removeFromParent();
      st.mesh.geometry.dispose();
      st.mat.dispose();
    }
    this.stains = {};
    for (const s of this.splats) {
      s.mesh.removeFromParent();
      s.mesh.geometry.dispose();
      s.mat.dispose();
    }
    this.splats = [];
    for (const m of this.marks) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.dispose();
    }
    this.marks = [];
    this.drops = [];
    if (this.roof) {
      this.roof.hanging.removeFromParent();
      this.roof.falling.removeFromParent();
      this.roof.seamMesh?.removeFromParent();
      this.roof = null;
    }
    for (const id of this.taxi.glass.ids) this.taxi.glass.panes[id].clearBlood?.();
  }

  dispose() {
    this.clear();
    this.group.removeFromParent();
  }
}

/** A drop as it hangs: a lathe of the pendant profile (narrow neck, full belly). Unit size, neck up. */
let _drop = null;
function hangingDrop() {
  if (_drop) return _drop;
  const P = [[0, -1], [0.42, -0.93], [0.72, -0.72], [0.9, -0.42], [0.95, -0.12], [0.86, 0.18], [0.66, 0.46], [0.46, 0.7], [0.34, 0.92], [0.3, 1.1]];
  return (_drop = new THREE.LatheGeometry(P.map(([x, y]) => new THREE.Vector2(x, y)), 14));
}
