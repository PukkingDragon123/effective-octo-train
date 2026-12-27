// Taxi lights: one headlight SpotLight (low / high beam, optional shadow) + soft
// volumetric beams, global headlight uniforms (fog scattering), tail / brake / reverse
// lenses with a red light pool on the road, indicators, roof sign, vacant lamp, the dome
// PointLight and a faint dashboard glow that lights the driver's hands.
import * as THREE from 'three';
import * as R from '../render/index.js';
import { GLOBAL_UNIFORMS } from '../render/index.js';
import { settings } from '../core/Settings.js';
import { engine } from '../core/Engine.js';
import { clamp, damp, lerp } from '../core/math.js';
import { makeCanvas, toTexture } from './VehicleTextures.js';

let _poolTex = null;
function poolTexture() {
  if (_poolTex) return _poolTex;
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  _poolTex = toTexture(c);
  return _poolTex;
}

function fallbackBeam(length, angle, color) {
  const r = Math.tan(angle) * length;
  const g = new THREE.CylinderGeometry(0.04, r, length, 24, 1, true);
  g.translate(0, -length / 2, 0);
  g.rotateX(Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: 0.3 }, uLength: { value: length } },
    vertexShader: `varying float vA; varying vec3 vN; varying vec3 vWP; uniform float uLength;
      void main(){ vA = clamp(-position.z/uLength,0.,1.); vec4 wp = modelMatrix*vec4(position,1.); vWP = wp.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uIntensity; varying float vA; varying vec3 vN; varying vec3 vWP;
      void main(){ vec3 V = normalize(cameraPosition - vWP); float s = pow(abs(dot(normalize(vN), V)), 1.5);
        float f = smoothstep(0.,0.08,vA)*(1.-smoothstep(0.4,1.,vA))/(1.+vA*vA*5.); gl_FragColor = vec4(uColor*uIntensity*s*f, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.userData.setIntensity = (v) => (m.uniforms.uIntensity.value = v);
  return mesh;
}

// ---- GLOBAL_UNIFORMS.uHeadlight* arbitration between every vehicle (taxis, the bike) ----------
// One headlight drives the fog-scattering uniforms: the player's vehicle (bias) or else the
// nearest one with its lights on. Every vehicle submits every frame.
let hlOwner = null;
let hlScore = Infinity;
/**
 * src: any key object; level 0..1; pos/dir world Vector3; cone [cosOuter, cosInner, range] or null;
 * bias: subtracted from the camera distance (player-driven vehicles pass a large bias).
 */
export function submitHeadlight(src, level, pos, dir, cone = null, bias = 0, high = 0) {
  const U = GLOBAL_UNIFORMS;
  const score = level > 0.01 ? pos.distanceTo(engine.camera.position) - bias : Infinity;
  if (src === hlOwner) hlScore = score;
  else if (score < hlScore - 0.5) {
    hlOwner = src;
    hlScore = score;
  }
  if (hlOwner !== src) return;
  if (score === Infinity) {
    hlOwner = null;
    hlScore = Infinity;
    U.uHeadlightOn.value = 0;
    return;
  }
  U.uHeadlightPos.value.copy(pos);
  U.uHeadlightDir.value.copy(dir).normalize();
  U.uHeadlightOn.value = level;
  U.uHeadlightHigh.value = high;
  if (cone && U.uHeadlightCone) U.uHeadlightCone.value.set(cone[0], cone[1], cone[2], U.uHeadlightCone.value.w || 8);
}
/** Drop a vehicle from the arbitration (dispose). */
export function releaseHeadlight(src) {
  if (hlOwner !== src) return;
  hlOwner = null;
  hlScore = Infinity;
  GLOBAL_UNIFORMS.uHeadlightOn.value = 0;
}
const _cone = [0, 0, 0];
const _fwd = new THREE.Vector3();
/** Halogen lamp colour (about 3100 K after the eye's white balance) and beam strengths. */
const HALOGEN = 0xffdcae;
const LOW_CD = 900;
const HIGH_CD = 2100;

export class TaxiLights {
  constructor(taxi, body, lenses, interiorParts) {
    this.taxi = taxi;
    this.lenses = lenses;
    this.parts = interiorParts;
    // --- headlight spot ----------------------------------------------------------------------
    // positions follow the anchors (overridden by the GLB's empties / light nodes)
    const hl = taxi.anchorLocal('headlightL'), hr = taxi.anchorLocal('headlightR');
    const tl = taxi.anchorLocal('taillightL'), tr = taxi.anchorLocal('taillightR');
    // one light for the lamp pair: the beam pattern (render/ShaderPatches.js setHeadlightBeam) blends
    // two halogen lamps 1.1 m apart, so it is aimed level and the pattern lays the light on the road
    const spot = R.setHeadlightBeam(new THREE.SpotLight(HALOGEN, 0, 90), 0);
    spot.position.set((hl.x + hr.x) / 2, (hl.y + hr.y) / 2 + 0.025, Math.min(hl.z, hr.z) - 0.12);
    spot.target.position.set(spot.position.x, spot.position.y, spot.position.z - 16);
    body.add(spot, spot.target);
    const shadows = !!settings.get('shadows') && ['high', 'ultra'].includes(settings.get('graphicsPreset'));
    spot.castShadow = shadows;
    if (shadows) {
      const ms = Math.min(2048, settings.get('shadowMapSize') || 1024);
      spot.shadow.mapSize.set(ms, ms);
      spot.shadow.camera.near = 0.4;
      spot.shadow.camera.far = 45;
      spot.shadow.bias = -0.0004;
      spot.shadow.normalBias = 0.03;
    }
    this.spot = spot;
    // --- volumetric beams --------------------------------------------------------------------
    this.beams = [];
    const make = (len, ang) => (typeof R.createVolumetricBeam === 'function' ? R.createVolumetricBeam({ color: 0xffe2b8, length: len, angle: ang, intensity: 0, noise: 0.85 }) : fallbackBeam(len, ang, 0xffe2b8));
    for (const hp of [hl, hr]) {
      const low = make(15, 0.3);
      const high = make(28, 0.2);
      for (const b of [low, high]) {
        b.position.set(hp.x, hp.y, hp.z - 0.02);
        b.castShadow = false;
        b.receiveShadow = false;
        b.userData.setIntensity?.(0);
        b.visible = false;
        body.add(b);
      }
      low.rotation.x = -0.075;
      high.rotation.x = -0.02;
      this.beams.push({ low, high });
    }
    // --- lamp glare: a small halo on each headlamp, only seen from in front of the car -----------
    this.glare = [];
    for (const hp of [hl, hr]) {
      const g = new THREE.Sprite(R.glowMaterial(0xffdcae, 0));
      g.position.set(hp.x, hp.y, hp.z - 0.07);
      g.scale.setScalar(0.5);
      g.visible = false;
      g.raycast = () => {}; // sprites need raycaster.camera; glare is never a target
      body.add(g);
      this.glare.push(g);
    }
    // --- taillight road glow -----------------------------------------------------------------
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTexture(), color: 0xff2010, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.4).rotateX(-Math.PI / 2), poolMat);
    pool.position.set((tl.x + tr.x) / 2, 0.03, Math.max(tl.z, tr.z) + 1.5);
    pool.renderOrder = 2;
    taxi.chassis.add(pool);
    this.tailPool = pool;
    // --- contact shadow: soft ground occlusion under the body and each tyre (night scenes
    // have few shadow-casting lights, without it the car floats) ---------------------------
    const aoMat = new THREE.MeshBasicMaterial({ map: poolTexture(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false, fog: false });
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 5.0).rotateX(-Math.PI / 2), aoMat);
    ao.position.set(0, 0.018, -0.1);
    ao.renderOrder = 1;
    taxi.chassis.add(ao);
    const tyreAo = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.85).rotateX(-Math.PI / 2), aoMat);
    for (const w of taxi.ext?.wheels || []) {
      const m = tyreAo.clone();
      m.position.set(w.pivot.position.x, 0.02, w.pivot.position.z);
      m.renderOrder = 1;
      taxi.chassis.add(m);
    }
    this.contactShadow = ao;
    // --- dome + dash glow ----------------------------------------------------------------------
    // a wide milky lens, not a point: it falls off slower, or the heads right under it burn out to white
    const dome = new THREE.PointLight(0xffd59a, 0, 3.2, 1);
    dome.position.copy(taxi.anchorLocal('cabinLight')).add(new THREE.Vector3(0, -0.04, 0));
    body.add(dome);
    this.dome = dome;
    // instrument backlight spilling onto the wheel rim, the driver's hands and chest
    const dash = new THREE.PointLight(0xffb46a, 0, 1.25, 2);
    // under the binnacle hood, above the column shroud
    dash.position.copy(taxi.anchorLocal('steeringWheel')).add(new THREE.Vector3(0, 0.09, -0.38));
    body.add(dash);
    this.dash = dash;
    // night-adapted eyes: a very faint cool fill that only exists while the camera is in the
    // cabin, so the dark interior stays readable (never counted in cabinBrightness)
    const fill = new THREE.PointLight(0x8094a8, 0, 2.6, 2);
    fill.position.set(0.05, 1.24, 0.42); // over the seat backs: clear of the garland and the mirror
    body.add(fill);
    this.fill = fill;
    // the dashboard monitor's glow (HeadUnit.js moves it in front of the screen and sets colour + level)
    const screen = new THREE.PointLight(0xffffff, 0, 1.2, 2);
    screen.position.copy(taxi.anchorLocal('radioKnob')).add(new THREE.Vector3(0.07, 0.1, 0.16));
    body.add(screen);
    this.screen = screen;
    this.fillLevel = 0;
    this.domeLevel = 0;
    this.dashLevel = 0;
    this.headLevel = 0;
    this.highLevel = 0;
    this.blink = 0;
    this.blinkOn = false;
    this.override = { cabin: null, flicker: 0 };
    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
  }

  /** Called every frame by the taxi. */
  update(dt, state, phys) {
    const L = this.lenses;
    const ignitionOn = state.ignition === 'on' || state.ignition === 'start' || state.engineOn;
    const elec = ignitionOn ? 1 : 0;
    // headlights (work with ignition on; parking lights glow dim)
    const mode = state.headlights;
    // crash damage: a cracked lamp flickers weakly, a smashed pair is dark
    const dmg = this.headDamage || 0;
    const broken = dmg >= 1 ? 0 : dmg > 0 ? 0.5 + 0.3 * Math.sin(performance.now() * 0.031) * Math.sin(performance.now() * 0.0071) : 1;
    const headTarget = mode === 'off' ? 0 : elec * (state.ignition === 'start' ? 0.55 : 1) * broken;
    this.headLevel = damp(this.headLevel, headTarget, 14, dt);
    const high = mode === 'high';
    const hl = this.headLevel;
    // relay click, then the second filament comes up over ~80 ms
    this.highLevel = damp(this.highLevel, high ? 1 : 0, 26, dt);
    const hi = this.highLevel < 0.004 ? 0 : this.highLevel > 0.996 ? 1 : this.highLevel;
    this.spot.intensity = hl * lerp(LOW_CD, HIGH_CD, hi); // low: road + verges to ~45 m; high: trunks and canopy to ~120 m
    R.setHeadlightBeam(this.spot, hi);
    L.head.emissiveIntensity = hl * (high ? 1.9 : 0.8) + (mode !== 'off' ? 0.06 : 0); // the ribs and the hot spot stay visible
    const gy = (phys.groundY ?? 0) + 0.03;
    for (const b of this.beams) {
      b.low.visible = hl > 0.01 && !high;
      b.high.visible = hl > 0.01 && high;
      b.low.userData.setIntensity?.(hl * 0.34);
      b.high.userData.setIntensity?.(hl * 0.6);
      b.low.userData.setGroundY?.(gy);
      b.high.userData.setGroundY?.(gy);
    }
    // glare grows as you look into the lamp (cutoff: the low beam dazzles less from standing height)
    for (const g of this.glare) {
      g.getWorldPosition(this._tmp);
      this._dir.copy(engine.camera.position).sub(this._tmp);
      const d = this._dir.length() || 1;
      const f = this._dir.divideScalar(d).dot(_fwd.set(0, 0, -1).transformDirection(this.taxi.bodyInner.matrixWorld));
      const k = hl * clamp((f - 0.12) / 0.88, 0, 1) ** 1.5 * (high ? 1 : 0.6);
      g.visible = k > 0.01 && d > 0.6;
      g.material.opacity = k * 0.5;
      g.scale.setScalar(0.42 + 0.035 * Math.min(d, 40) * (high ? 1.5 : 1));
    }
    // tail / brake / reverse
    const lightsOn = mode !== 'off';
    const braking = phys.input.brake > 0.05 && elec;
    const tail = (lightsOn ? 0.9 : 0) + (braking ? 2.6 : 0);
    L.tail.emissiveIntensity = damp(L.tail.emissiveIntensity, tail, 18, dt);
    L.reverse.emissiveIntensity = damp(L.reverse.emissiveIntensity, state.gear === 'R' && elec ? 2.2 : 0, 18, dt);
    this.tailPool.material.opacity = clamp(L.tail.emissiveIntensity * 0.022, 0, 0.075);
    // indicators
    const ind = state.indicator;
    if (ind !== 'off' && elec) {
      this.blink += dt;
      const on = this.blink % 0.72 < 0.38;
      if (on !== this.blinkOn) {
        this.blinkOn = on;
        this.taxi._onIndicatorTick?.(on);
      }
    } else {
      this.blink = 0;
      if (this.blinkOn) {
        this.blinkOn = false;
        this.taxi._onIndicatorTick?.(false);
      }
    }
    const lOn = this.blinkOn && (ind === 'left' || ind === 'hazard');
    const rOn = this.blinkOn && (ind === 'right' || ind === 'hazard');
    L.indL.emissiveIntensity = lOn ? 3 : 0;
    L.indR.emissiveIntensity = rOn ? 3 : 0;
    // roof sign + vacant lamp (taxi electrics: roof sign follows headlights, vacant lamp when not hired)
    L.roofSign.emissiveIntensity = damp(L.roofSign.emissiveIntensity, (lightsOn ? 0.42 : 0) * Math.max(elec, 0), 10, dt);
    L.vacant.emissiveIntensity = damp(L.vacant.emissiveIntensity, state.vacantLamp && elec ? 2.4 : 0, 10, dt);
    // dome light (cabinLight or any door open), with override / flicker
    let domeT = state.cabinLight ? 1 : 0;
    const anyDoor = state.doors.fl > 0.05 || state.doors.fr > 0.05 || state.doors.rl > 0.05 || state.doors.rr > 0.05;
    // courtesy switch: an open door lights the dome (unless a horror override says otherwise)
    if (anyDoor) domeT = Math.max(domeT, 0.85);
    // until the first start he needs to see the key and the switches
    if (state.engineOn) this._started = true;
    else if (!this._started && !lightsOn && this.taxi.isCameraInside?.()) domeT = Math.max(domeT, 0.6);
    if (this.override.cabin !== null) domeT = this.override.cabin;
    if (this.override.flicker > 0) domeT *= Math.random() < this.override.flicker ? 0.05 : 1;
    this.domeLevel = damp(this.domeLevel, domeT, domeT > this.domeLevel ? 30 : 9, dt);
    this.dome.intensity = this.domeLevel * 0.24;
    this.parts.im.dome.emissiveIntensity = this.domeLevel * 1.1;
    // dash backlight + gauges
    const dashT = elec * (lightsOn ? 1 : 0.55);
    this.dashLevel = damp(this.dashLevel, dashT, 6, dt);
    this.dash.intensity = this.dashLevel * 0.16;
    const inside = this.taxi.isCameraInside?.() ? 1 : 0;
    this.fillLevel = damp(this.fillLevel, inside * (1 - this.domeLevel * 0.8), 3, dt);
    this.fill.intensity = this.fillLevel * 0.32 + this.domeLevel * 0.09; // (and what the headlining throws back)
    const gIntensity = this.dashLevel * 1.15;
    for (const k in this.parts.im.gauges) this.parts.im.gauges[k].emissiveIntensity = gIntensity;
    this.parts.im.needle.emissiveIntensity = 0.15 + this.dashLevel * 1.4;
    this.parts.im.warn.emissiveIntensity = 1.6 * elec;
    this.parts.im.radio.emissiveIntensity = state.radioOn && elec ? 1.3 : 0.0;
    this.parts.im.meter.emissiveIntensity = elec ? 1.5 : 0;
    // global headlight uniforms (owner = nearest taxi with lights on)
    this._updateGlobals(hl, high, hi);
  }

  _updateGlobals(hl, high, hi) {
    this.spot.getWorldPosition(this._tmp);
    this.spot.target.getWorldPosition(this._dir).sub(this._tmp);
    _cone[0] = Math.cos(high ? 0.36 : 0.48);
    _cone[1] = Math.cos(high ? 0.12 : 0.2);
    _cone[2] = high ? 70 : 46;
    const t = this.taxi;
    const bias = t.controlsEnabled || t.isCameraInside?.() ? 1e4 : t.autopilotSpec ? 50 : 0;
    submitHeadlight(this, hl, this._tmp, this._dir, _cone, bias, hi);
  }

  dispose() {
    releaseHeadlight(this);
    this.spot.removeFromParent();
    this.dome.removeFromParent();
    this.dash.removeFromParent();
    this.fill.removeFromParent();
    this.screen.removeFromParent();
    for (const b of this.beams) {
      b.low.removeFromParent();
      b.high.removeFromParent();
    }
    this.tailPool.removeFromParent();
    for (const g of this.glare) g.removeFromParent();
  }
}
