// Exploration (engineer B): optional stops on foot during the shift. Getting out and back in is
// A's PlayerActions (g.actions); these interactables only work while Ton is out of the cab.
//   (Auntie Lek's congee shop is its own stop: src/game/congee)
//   * the cracked helmet at the Hundred Corpses Curve memorial (world.memorialHelmet): memory m_helmet
//   * spirit houses and shrines along the road: a wai and an offering (rule r10 respect, once per
//     shrine per night; honking twice from the car is handled by g.rules)
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { LAYERS } from '../../core/layers.js';
import { RULE_PARAMS as RP } from '../data/rules.js';

const SHRINE_KINDS = new Set(['spirit_cluster', 'sacred_tree', 'spirit_house', 'shrine_approach', 'shrine_maruay']);

export class Exploration {
  constructor() {
    this.items = [];
    this.proxies = [];
    this._offs = [];
    this._offered = new Set();
    this._built = false;
    this._offs.push(bus.on('game:state', ({ state } = {}) => {
      if (state === 'shift') this.build();
    }));
    if (g.fsm?.is('shift')) this.build();
  }

  /** Ton is out of the cab during the shift. */
  onFoot() {
    if (!g.taxi || !g.fsm?.is('shift') || g.cameraRig.inCinematic) return false;
    return g.actions ? !!g.actions.onFoot : !g.taxi.isCameraInside();
  }

  _proxy(pos, size, parent = null) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshBasicMaterial({ visible: false }));
    m.layers.set(LAYERS.INTERACT);
    if (parent) {
      parent.add(m);
      m.position.set(0, 0, 0);
    } else {
      m.position.copy(pos);
      g.engine.scene.add(m);
    }
    this.proxies.push(m);
    return m;
  }
  _register(spec) {
    const it = g.interact.register({ reach: 2.2, icon: 'hand', enabled: () => this.onFoot(), ...spec });
    this.items.push(it);
    return it;
  }

  /** Register the on-foot interactables (once; the shift calls it on enter). */
  build() {
    if (this._built || !g.world) return;
    this._built = true;
    const w = g.world;
    // ---- the memorial helmet ---------------------------------------------------------------------
    if (w.memorialHelmet) {
      const p = this._proxy(null, [0.45, 0.4, 0.45], w.memorialHelmet);
      this._register({ id: 'world.memorialHelmet', object: p, labelTH: 'หมวกกันน็อก', labelEN: 'The helmet', icon: 'eye', onUse: () => this.helmet() });
    }
    // ---- spirit houses: wai + offering --------------------------------------------------------------
    for (const s of this._shrines()) {
      const p = this._proxy(s.pos.clone().add(new THREE.Vector3(0, 0.9, 0)), [1.0, 1.8, 1.0]);
      this._register({ id: 'world.shrine.' + s.id, object: p, labelTH: 'ไหว้', labelEN: 'Pay respects', icon: 'hand', reach: 2.6, onUse: () => this.offer(s) });
    }
  }

  _shrines() {
    const out = [];
    const w = g.world;
    for (const lm of Object.values(w.landmarks || {})) {
      if (!SHRINE_KINDS.has(lm.kind)) continue;
      const a = lm.anchors?.offering || lm.anchors?.incense;
      const pos = a ? a.getWorldPosition(new THREE.Vector3()) : (lm.centre || lm.pos).clone();
      out.push({ id: lm.key, pos });
    }
    for (const it of w.placement?.items || []) {
      if (it.type !== 'spirit') continue;
      try {
        out.push({ id: `spirit:${it.id}:${Math.round(it.s)}`, pos: w.road.get(it.id).pointAt(it.s, it.lat) });
      } catch (e) {
        /* ignore */
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ actions
  async helmet() {
    if (this._busy) return;
    this._busy = true;
    try {
      g.audio?.play?.('wind_chime', { object: g.world.memorialHelmet, volume: 0.4 });
      if (!g.knowledge?.hasMemory('m_helmet')) await g.knowledge?.collect('m_helmet');
    } finally {
      this._busy = false;
    }
  }

  offer(shrine) {
    const pos = shrine.pos;
    g.audio?.play?.('bell_temple', { position: pos, volume: 0.45 });
    g.audio?.play?.('wind_chime', { position: pos, volume: 0.3, delay: 0.6 });
    if (!g.actions?.inTaxi) g.player?.wai?.({ secs: 2.8 })?.catch?.(() => {});
    bus.emit('player:wai', { at: pos });
    if (this._offered.has(shrine.id)) return;
    this._offered.add(shrine.id);
    if (g.rules) g.rules.respect = g.rules.respect + (RP.respectPerHonk || 1);
    g.knowledge?.learnRule('r10');
    bus.emit('rule:event', { ruleId: 'r10', phase: 'resolved', outcome: 'offering', shrine: shrine.id, respect: g.rules?.respect, source: 'rules' });
  }

  /** New night: offerings count again. */
  resetNight() {
    this._offered.clear();
  }

  dispose() {
    for (const off of this._offs.splice(0)) off();
    for (const it of this.items) g.interact.unregister(it);
    for (const p of this.proxies) {
      p.removeFromParent();
      p.geometry.dispose();
      p.material.dispose();
    }
  }
}
