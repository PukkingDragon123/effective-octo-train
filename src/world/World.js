// World: road network + terrain + forest + placed props (contract: docs/ARCHITECTURE.md "world").
import * as THREE from 'three';
import { LAYOUT } from './layout.js';
import { RoadSpline, RoadNetwork } from './Road.js';
import { generateRoadLayout } from './RoadGen.js';
import { Terrain } from './Terrain.js';
import { buildRoadMeshes } from './RoadMesh.js';
import { createTerrainMaterial, createWaterMaterial } from './worldMaterials.js';
import { planLandmarks } from './Plan.js';
import { W } from './constants.js';
import { settings } from '../core/Settings.js';
import { tex } from '../textures/index.js';
import { sampleTextureRed } from './shaderUtil.js';
import { Ambience } from './Ambience.js';
import { loadWorldAssets } from './assets.js';
import { autoProgressive, menuRoute, nearRoute, storyKey, runInBackground, SYNC_RADIUS, SYNC_PROPS_RADIUS } from './Progressive.js';
import { LooseProps } from './LooseProps.js';
import { Damage } from './Damage.js';
import { Moths } from './Moths.js';
import * as P from '../props/index.js';
import { engine } from '../core/Engine.js';
const _fwd3 = new THREE.Vector3();
export { loadWorldAssets };


export { RoadSpline, RoadNetwork };

const _v = new THREE.Vector3();
const yieldFrame = () => new Promise((r) => setTimeout(r, 0));

export class World {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'world';
    this.road = new RoadNetwork();
    this.landmarks = {};
    this.pickups = {};
    this.fork = null;
    this.terrain = null;
    this.forest = null;
    this.placement = null;
    this.layout = LAYOUT;
    this.roadPieces = [];
    /** Object3D of the cracked helmet at the Hundred Corpses Curve memorial (memory m_helmet). */
    this.memorialHelmet = null;
    /** Auntie Lek's โจ๊ก shop: createCongeeShop()'s result (built on first use). */
    this.congeeShop = null;
    this.buildTimes = {};
    this.propsReady = Promise.resolve();
    /** Resolves when the whole world is built (World.build() resolves earlier: see build()). */
    this.ready = Promise.resolve();
    this.complete = false;
    this.drawDistance = settings.get('drawDistance') ?? 150;
    this.density = settings.get('foliageDensity') ?? 1;
    this._pr = null;
    this._focus = new THREE.Vector3(1e9, 0, 1e9);
    this.built = false;
    /** Loose small props (rigid bodies the player / taxi knock over). */
    this.loose = new LooseProps(this);
    this.damage = new Damage(this); // guardrails bend and tear when hit (src/world/Damage.js)
  }

  /**
   * Build everything. opts: { onProgress(fraction, label{th,en}), quality, forest=true, props=true,
   *   ambience=true, deferProps=false, progressive=auto }.
   * progressive (default: on when the game starts at the main menu): build() resolves once the
   *   menu's stretch of road (main road end, fork shrine, branch starts) and the set pieces the
   *   game reads at once are built; terrain, forest and props elsewhere follow in the background
   *   in story order (intro spur, garage, main road...). world.ready / world.propsReady resolve
   *   when everything is built (world.complete = true); getHeight() is exact meanwhile.
   * With deferProps (non-progressive) the secondary set pieces are finished in the background.
   */
  async build(opts = {}) {
    const prog = (f, th, en) => opts.onProgress?.(f, { th, en });
    const t0 = performance.now();
    let tl = t0;
    const lap = (k) => {
      const n = performance.now();
      this.buildTimes[k] = Math.round(n - tl);
      tl = n;
    };
    prog(0.01, 'กำลังวางเส้นทาง…', 'Laying out the roads…');
    // ---- roads ------------------------------------------------------------------------
    const gen = generateRoadLayout(LAYOUT);
    this.layoutMeta = gen.meta;
    for (const id of ['main', 'ghost', 'human', 'spur']) {
      const g = gen.splines[id];
      const sp = new RoadSpline(id, g.points);
      sp.curvature = g.curvature;
      sp.meta.tags = g.tags;
      this.road.add(sp);
    }
    const L = this.road.length('main');
    const sJ = LAYOUT.landmarks.spurJunction.u * L;
    this.road.connections.push(
      { kind: 'fork', a: { id: 'main', s: L }, b: { id: 'ghost', s: 0 } },
      { kind: 'fork', a: { id: 'main', s: L }, b: { id: 'human', s: 0 } },
      { kind: 'merge', a: { id: 'ghost', s: this.road.length('ghost') }, b: { id: 'main', s: 0 } },
      { kind: 'merge', a: { id: 'human', s: this.road.length('human') }, b: { id: 'main', s: 0 } },
      { kind: 'junction', a: { id: 'spur', s: this.road.length('spur') }, b: { id: 'main', s: sJ } },
    );
    this.features = gen.meta.features.map((f) => ({ ...f }));
    lap('roadgen');
    await yieldFrame();

    // ---- plan landmarks (pads / clearings needed by terrain & forest) --------------------
    const plan = planLandmarks(this.road, LAYOUT);
    this.plan = plan;
    this.fork = plan.fork;
    const { Placement } = await import('./Placement.js');
    if (opts.props !== false) {
      this.placement = new Placement(this);
      this.placement.plan(plan); // dressing positions -> terrain pads + forest clearings
    }
    lap('plan');

    // ---- terrain ------------------------------------------------------------------------
    prog(0.05, 'กำลังปั้นภูเขา…', 'Shaping the hills…');
    this.terrain = new Terrain(this.road, LAYOUT, { material: createTerrainMaterial() });
    for (const p of plan.pads) this.terrain.addPad(p);
    // ravine below the outside (left) of the Hundred Corpses Curve
    const acc = this.features.find((f) => f.tag === 'accident');
    if (acc) {
      const main = this.road.get('main');
      const sa = (acc.s0 + acc.s1) / 2;
      const c = main.pointAt(sa, -(W.halfWidth + 26));
      this.terrain.addMod(c.x, c.z, 42, -10 * (LAYOUT.elevationRange / 18));
    }
    this.terrain.prepare();
    // hidden pond: the prop's water sits on flat ground inside a low rim -> flatten (radius * 1.4)
    const pond = plan.landmarks.hiddenPond;
    if (pond) {
      const hp = this.terrain.heightRaw(pond.pos.x, pond.pos.z);
      this.terrain.addPad({ x: pond.pos.x, z: pond.pos.z, hx: 8.6, hz: 8.6, yaw: pond.yaw, h: hp, blend: 5, kind: 'dirt' });
      this.terrain.addPond(pond.pos.x, pond.pos.z, 6.5, 0); // wet mud + keeps trees out of the water
    }
    await yieldFrame();
    const progressive = opts.progressive ?? autoProgressive();
    const origins = this.terrain.tileOrigins();
    let syncTiles = origins, laterTiles = [];
    if (progressive) {
      this._route = menuRoute(this.road);
      const half = (W.terrainTile / 2) * Math.SQRT2;
      const inSync = ([tx, tz]) => nearRoute(this._route, tx + W.terrainTile / 2, tz + W.terrainTile / 2, SYNC_RADIUS + half);
      syncTiles = origins.filter(inSync);
      laterTiles = origins.filter((o) => !inSync(o));
      this.terrain.setPending(laterTiles);
    }
    await this.terrain.build((f) => prog(0.06 + f * 0.3, 'กำลังปั้นภูเขา…', 'Shaping the hills…'), syncTiles);
    this.group.add(this.terrain.group);
    lap('terrain');

    // ---- road surfaces & water ---------------------------------------------------------------
    prog(0.37, 'กำลังราดยางมะตอย…', 'Paving the old road…');
    const roads = buildRoadMeshes(this.road, LAYOUT);
    this.roadPieces = roads.pieces;
    this.roadMaterials = roads.materials;
    this.group.add(roads.group);
    this.waterMaterial = createWaterMaterial();
    const creek = this.terrain.buildCreekWater(this.waterMaterial);
    if (creek) this.group.add(creek);
    lap('roads');
    await yieldFrame();

    // ---- landmark ground heights ---------------------------------------------------------------
    for (const lm of Object.values(plan.landmarks)) {
      lm.pos.y = lm.sideSign === 0 && lm.kind !== 'shrine_maruay' ? lm.roadHeight + W.roadLift : this.getHeight(lm.pos.x, lm.pos.z);
      lm.waitPos.y = this.getHeight(lm.waitPos.x, lm.waitPos.z);
    }
    this.landmarks = plan.landmarks;
    for (const k of LAYOUT.pickups) this.pickups[k] = this.landmarks[k];

    // ---- forest --------------------------------------------------------------------------------
    if (opts.forest !== false) {
      if (opts.assets !== false) {
        try {
          await loadWorldAssets();
        } catch (e) {
          console.warn('[world] scanned assets unavailable, procedural fallback', e);
        }
        lap('assets');
      }
      const { Forest } = await import('./Forest.js');
      this.forest = new Forest(this, { density: this.density });
      await this.forest.build((f, th, en) => prog(0.4 + f * 0.4, th || 'กำลังปลูกป่า…', en || 'Growing the forest…'));
      this.group.add(this.forest.group);
      lap('forest');
    }

    // ---- props & landmarks ---------------------------------------------------------------------
    if (this.placement) {
      const sync = progressive ? (x, z) => nearRoute(this._route, x, z, SYNC_PROPS_RADIUS) : null;
      await this.placement.build((f) => prog(0.82 + f * 0.16, 'กำลังตั้งศาลและเสาไฟ…', 'Raising shrines and poles…'), { defer: !progressive && !!opts.deferProps, sync });
      this.propsReady = this.placement.ready;
      this.group.add(this.placement.group);
      const sm = this.landmarks.shrineMaRuay;
      if (sm) this.fork.shrine = sm.prop;
      lap('props');
    }
    this.group.updateMatrixWorld(true);
    // photo moths circling the lit lamps (instanced sprites + tiny shadows)
    if (opts.ambience !== false && this.placement) {
      this.moths = new Moths(this);
      this.group.add(this.moths.group);
    }
    // foliage particles (falling leaves, gusts, spores, fireflies); world.ambience.setEnabled(false) to mute
    if (opts.ambience !== false) this.ambience = new Ambience(this);

    this._settingsOff = settings.onChange(({ key }) => {
      if (key === 'foliageDensity' || key === 'graphicsPreset' || key === '*') this.setDensity(settings.get('foliageDensity') ?? 1);
      if (key === 'drawDistance' || key === 'graphicsPreset' || key === '*') this.drawDistance = settings.get('drawDistance') ?? 150;
    });
    this.built = true;
    this.buildMs = performance.now() - t0;
    if (progressive) this._startBackground(laterTiles);
    else {
      this.complete = true;
      this.ready = this.propsReady;
    }
    prog(1, 'พร้อมแล้ว', 'Ready');
    return this;
  }

  /** Build the rest of the world in idle-time slices (story order). */
  _startBackground(laterTiles) {
    if (!this._lateWaited) this._groundJobs(laterTiles); // the ground and the forest need nothing more: they start at once
    // the later-ride prop models stream in while the menu is up: wait for them (at most a minute: a slow line) so the
    // background-built set pieces get the real models, not their procedural fallbacks
    if (!this._lateWaited) {
      this._lateWaited = true;
      const late = P.propAssetsLateReady?.();
      if (late) {
        this.ready = this.propsReady = Promise.race([late, new Promise((r) => setTimeout(r, 60000))]).then(() => {
          if (this._disposed) return null;
          this._startBackground();
          return this.ready;
        });
        return;
      }
    }
    const tmp = new THREE.Vector3();
    const jobs = [];
    for (const j of this.placement?.jobs() || []) jobs.push({ x: j.x, z: j.z, key: storyKey(this.road, LAYOUT, j.x, j.z, tmp), run: () => !this._disposed && j.run() });
    const t0 = performance.now();
    this.buildTimes.backgroundJobs = jobs.length;
    this.ready = this.propsReady = Promise.all([this._ground, runInBackground(jobs, {
      sliceMs: () => this._sliceMs(),
      // whatever the camera is near (a resumed save, a teleport) is built first
      focus: () => (this._focusSeen ? this._focus : null),
      forward: () => this._fwd || null,
      onSlice: (n, all) => ((this.progress = 0.4 + (0.6 * n) / Math.max(1, all)), this.placement?.settleChunks()),
      onDone: () => {
        this.placement?.settleChunks(true);
        if (this.placement) {
          this.placement.stats.lights = this.placement.lightHandles.length;
          this.placement.stats.colliders = this.placement.colliderCount;
        }
        this.group.updateMatrixWorld(true);
        this.complete = true;
        this.buildTimes.background = Math.round(performance.now() - t0);
        console.info('[world] background build done', this.buildTimes.background, 'ms');
      },
    })]);
  }

  /** Small slices while the rest of the game boots, bigger ones once the frame loop runs, all of the time under a black screen. */
  _sliceMs() {
    return this.hurry ? (engine.running ? 60 : 120) : this._focusSeen ? 6 : 3;
  }
  _groundJobs(laterTiles) {
    const tmp = new THREE.Vector3();
    const T = W.terrainTile;
    const jobs = laterTiles.map(([tx, tz]) => ({
      x: tx + T / 2,
      z: tz + T / 2,
      key: storyKey(this.road, LAYOUT, tx + T / 2, tz + T / 2, tmp),
      run: () => {
        if (this._disposed) return;
        const tile = this.terrain.buildTile(tx, tz);
        if (tile && this.forest) this.forest.scatterTile(tile);
        else if (this.forest) this.forest.flushTile(tx, tz);
      },
    }));
    this._ground = runInBackground(jobs, {
      sliceMs: () => this._sliceMs(),
      focus: () => (this._focusSeen ? this._focus : null),
      forward: () => this._fwd || null,
      onSlice: (n, all) => (this.progress = Math.max(this.progress || 0, (0.4 * n) / Math.max(1, all))),
    });
  }
  /** Everything that is not built yet, now: for the black screen between the menu and the game. */
  async finish(onProgress) {
    if (this.complete) return;
    this.hurry = true;
    const t = setInterval(() => onProgress?.(this.progress || 0), 100);
    try {
      while (!this.complete) await Promise.race([this.ready, new Promise((r) => setTimeout(r, 250))]);
    } finally {
      clearInterval(t);
      this.hurry = false;
    }
  }

  /** Ground / road surface height at x,z. The asphalt surface wins on the road. */
  getHeight(x, z) {
    _v.set(x, 0, z);
    const pr = (this._pr = this.road.project(_v, null, this._pr));
    const hw = pr.width / 2;
    if (pr.distance <= hw) {
      const f = pr.lateral / hw;
      let crown = 0.04 * (1 - f * f);
      // crown fades out near junction ends (matches RoadMesh)
      const sp = this.road.get(pr.id);
      const d = Math.min(pr.s, sp.length - pr.s);
      if (pr.id === 'main') crown *= Math.min(1, d / 40);
      else if (pr.id === 'spur') crown *= Math.min(1, Math.max(0, (sp.length - pr.s - 12) / 25));
      else crown *= Math.min(1, Math.max(0, (d - 30) / 30));
      return pr.y + W.roadLift + crown;
    }
    return this.terrain ? this.terrain.sample(x, z) : pr.y;
  }

  /** Footstep surface at x,z: 'asphalt'|'gravel'|'grass'|'wood'|'concrete'|'puddle'. */
  surfaceAt(x, z) {
    _v.set(x, 0, z);
    const pr = (this._pr = this.road.project(_v, null, this._pr));
    const hw = pr.width / 2;
    if (pr.distance <= hw - 0.1) {
      if (pr.id === 'main' && this.terrain?.creek && Math.abs(pr.s - this.terrain.creek.sB) < (this.terrain.bridgeLen || 26) / 2) return 'concrete';
      if (this._isPuddle(pr.lateral, pr.s)) return 'puddle';
      return 'asphalt';
    }
    // pads (set pieces)
    if (this.terrain) {
      for (const p of this.terrain.pads) {
        const dx = x - p.x, dz = z - p.z;
        if (Math.abs(dx) > p.r || Math.abs(dz) > p.r) continue;
        const ux = dx * p.cos - dz * p.sin, uz = dx * p.sin + dz * p.cos;
        if (Math.abs(ux) <= p.hx && Math.abs(uz) <= p.hz) return p.kind === 'concrete' ? 'concrete' : 'gravel';
      }
    }
    if (pr.distance <= hw + W.shoulder + 0.3) return 'gravel';
    return 'grass';
  }

  _isPuddle(lat, s) {
    const wet = 0.6;
    if (!this._puddleTex) this._puddleTex = tex('puddle_mask');
    const a = sampleTextureRed(this._puddleTex, lat * 0.105 + 0.31, s * 0.043);
    const b = sampleTextureRed(this._puddleTex, lat * 0.071 + 0.62, s * 0.021 + 0.5);
    if (a == null) return false;
    const hw = W.halfWidth;
    const aLat = Math.abs(lat);
    const sm = (e0, e1, x) => Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    const rut = [-2.3, -0.8, 0.8, 2.3].reduce((acc, c) => acc + Math.exp(-(((lat - c) / 0.38) ** 2)), 0);
    const prof = 0.42 + 0.5 * sm(hw - 1.5, hw - 0.4, aLat) + 0.28 * rut;
    const pv = Math.max(a, b * 0.92) * prof;
    const thr = 0.86 + (0.5 - 0.86) * wet;
    return pv > thr + 0.025;
  }

  /** Streaming / culling / LOD / wind. focus = Vector3 (camera or taxi). */
  update(dt, focus) {
    if (!this.built || !focus) return;
    // view direction on the ground (forward-biased culling / streaming of what lies ahead)
    const cam = engine?.camera;
    if (cam) {
      cam.getWorldDirection(_fwd3);
      const l = Math.hypot(_fwd3.x, _fwd3.z);
      if (l > 1e-3) this._fwd = { x: _fwd3.x / l, z: _fwd3.z / l };
    }
    this._focus.copy(focus);
    this._focusSeen = true;
    const dd = this.drawDistance;
    if (this.terrain) this.terrain.update(focus, dd);
    for (const p of this.roadPieces) {
      const d = Math.hypot(p.cx - focus.x, p.cz - focus.z) - p.r;
      p.mesh.visible = d < dd + 20;
    }
    if (this.waterMaterial?.userData.flow) this.waterMaterial.userData.flow.offset.y -= dt * 0.12;
    if (this.forest) this.forest.update(dt, focus);
    if (this.placement) this.placement.update(dt, focus, this._fwd || null);
    if (this.loose) this.loose.update(dt, focus);
    if (this.moths) this.moths.update(dt, focus);
    P.updateCloth(dt); // hanging verlet cloth near the camera (src/props/lib/cloth.js)
    if (this.ambience) this.ambience.update(dt, focus);
  }

  /** Foliage density multiplier (settings.foliageDensity). */
  setDensity(f) {
    this.density = f;
    if (this.forest) this.forest.setDensity(f);
  }

  dispose() {
    this.damage?.dispose();
    this._disposed = true;
    this._settingsOff?.();
    this.ambience?.dispose();
    this.placement?.dispose?.();
    this.forest?.dispose?.();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.group.removeFromParent();
  }
}
