// PlayerActions (g.actions): the player's own physical verbs, shared by every state.
//   * the rules paper: raise / lower (Tab · J · pad Y), turn it over (F · LMB · pad A while up)
//     to the red-ink back; pencil notes come from g.knowledge (or the save)
//   * the amulet: hold (G · RMB · pad X, or look at it and hold F): golden aura (g.cine.amulet),
//     a hum, bus 'amulet:hold' {active}
//   * get out of the taxi and walk (V, or open the driver door while stopped), get back in
//     (V near the driver door, or reach into the open doorway)
//   * wipe condensation (the taxi's glass interactables; the hand follows), inspect (lean in)
//
// API for B and C (all safe to call at any time):
//   g.actions.setEnabled(b) · setAllowed({paper, amulet, vehicle, inspect}) · busy · inTaxi · onFoot
//   raisePaper(side?) · lowerPaper(instant?) · togglePaper() · flipPaper() · refreshPaper()
//   paper { up, side, seconds, total, flipped }       amulet { held, seconds, total }
//   holdAmulet(on) · setAmuletWarmth(fn: () => 0..1)   (default: 1 with a ghost passenger aboard)
//   exitTaxi() -> Promise<bool> · enterTaxi() -> Promise<bool> · canExit() · canEnter()
//   seatCamera(opts) · footCamera(yaw) · bikeCamera() · wipeAt(worldPoint) · inspect(target, opts)
// Bus out: 'player:exitTaxi', 'player:enterTaxi', 'player:paper' {up, side}, 'player:inspect' {what},
//          'amulet:hold' {active, warmth}
import * as THREE from 'three';
import { g } from '../context.js';
import { bus } from '../../core/Events.js';
import { input } from '../../core/Input.js';
import { interact } from '../../core/Interact.js';
import { colliders } from '../../core/Colliders.js';
import { LAYERS } from '../../core/layers.js';
import { clamp, damp, easeInOut, smoothstep } from '../../core/math.js';
import { rulesSheetGeometry, rulesSheetMaterial, registerHeldSheet, SHEET_TEX } from '../../characters/glb/rulesSheet.js';
import { wait } from '../util.js';
import { rulesGiven, rulesNew, markRulesSeen } from './Fairness.js';
import { MONSTER_RULES } from '../data/monsters.js';

const TAXI_EYE_BACK = 0.2; // m behind the head (local +Z is backward in the cab)
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const wrapYaw = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const PAPER_W = 0.205;
// Ton's eyes relative to his head bone, in the carrier's frame (up, forward)
const EYE_UP = 0.085;
const EYE_FWD = 0.09;
const PAPER_H = 0.282;
const [TEX_W, TEX_H] = SHEET_TEX;

// ------------------------------------------------------------------------------- paper art
function paperGeometry() {
  return rulesSheetGeometry(PAPER_W, PAPER_H);
}

/** Turn the ballpoint ink of a drawn page into smudged red ink (Somchai's back side). */
function redInk(canvas) {
  const c2 = canvas.getContext('2d', { willReadFrequently: true });
  const img = c2.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const blue = b - r;
    if (blue < 6) continue;
    const t = clamp(blue / 46, 0, 1);
    const L = (r + gg + b) / 3;
    const R = Math.min(255, L * 1.25 + 38);
    const G = L * 0.42;
    const B = L * 0.38;
    d[i] = r + (R - r) * t;
    d[i + 1] = gg + (G - gg) * t;
    d[i + 2] = b + (B - b) * t;
  }
  c2.putImageData(img, 0, 0);
  // a soft smear of the wet ink
  const tmp = document.createElement('canvas');
  tmp.width = canvas.width;
  tmp.height = canvas.height;
  tmp.getContext('2d').drawImage(canvas, 0, 0);
  c2.save();
  c2.globalAlpha = 0.18;
  c2.globalCompositeOperation = 'multiply';
  c2.filter = 'blur(1.4px)';
  c2.drawImage(tmp, 1.5, 1);
  c2.restore();
}

export class PlayerActions {
  constructor() {
    this.enabled = true;
    this.allow = { paper: true, amulet: true, vehicle: true, inspect: true };
    this.busy = false;
    this.paper = { up: false, side: 'front', k: 0, flip: 0, seconds: 0, total: 0, flipped: false, backSeconds: 0 };
    this.amulet = { held: false, seconds: 0, total: 0, first: false, warmth: 0 };
    this._warmthFn = null;
    this._paperDirty = { front: true, back: true };
    this._paperKey = '';
    this._installed = false;
    this._hum = null;
    this._lastWipe = 0;
    this._ctrlBefore = false;
    this._colliders = [];
  }

  install() {
    if (this._installed) return this;
    this._installed = true;
    g.engine.onUpdate((dt) => this._input(dt), 2);
    g.engine.onUpdate((dt) => this._place(dt), 55, { always: true });
    // anything that changes what Ton knows redraws the paper the next time it is raised
    for (const ev of ['knowledge:changed', 'knowledge:note', 'memory:found', 'save:loaded', 'rule:event']) bus.on(ev, () => this.refreshPaper());
    bus.on('game:state', ({ state }) => {
      this.lowerPaper(true);
      this.holdAmulet(false);
      this.enabled = !['menu', 'intro', 'ending', 'death'].includes(state);
      this.busy = false;
    });
    // the driver door opened from the inside while stopped: step out
    bus.on('taxi:control', (e) => {
      if (!this.enabled || !this.allow.vehicle || this.busy) return;
      if (e?.control === 'door' && e.value?.door === 'fr' && e.value.open > 0.5 && this.inTaxi && this.canExit()) {
        setTimeout(() => {
          if (this.inTaxi && g.taxi.state.doors.fr > 0.3 && this.canExit()) this.exitTaxi({ doorOpen: true });
        }, 350);
      }
    });
    this._registerInteractables();
    if (g.taxi) {
      g.taxi.onWipeGlass = (pane, point) => this._wipeHand(point);
    }
    return this;
  }

  // ------------------------------------------------------------------------- state
  get inTaxi() {
    return !!g.player && g.player.vehicle === g.taxi && !!g.taxi;
  }
  get onFoot() {
    return !!g.player && g.player.mode === 'foot';
  }
  setEnabled(b) {
    this.enabled = !!b;
    if (!b) {
      this.lowerPaper();
      this.holdAmulet(false);
    }
  }
  setAllowed(a = {}) {
    Object.assign(this.allow, a);
    if (a.paper === false) this.lowerPaper();
    if (a.amulet === false) this.holdAmulet(false);
  }
  setAmuletWarmth(fn) {
    this._warmthFn = typeof fn === 'function' ? fn : null;
  }

  // ------------------------------------------------------------------------- input
  _input(dt) {
    const P = this.paper;
    const A = this.amulet;
    if (P.up) {
      P.seconds += dt;
      // read for a while: the new lines are not new any more
      if (P.seconds > 7 && !P._seenMarked) {
        P._seenMarked = true;
        if (rulesNew().length) {
          markRulesSeen();
          this.refreshPaper();
        }
      }
      P.total += dt;
      if (P.side === 'back') P.backSeconds += dt;
    }
    if (A.held) {
      A.seconds += dt;
      A.total += dt;
    }
    if (!this.enabled || g.engine.paused || g.ui?.modalOpen) return;
    if (g.cameraRig.cineBlend > 0.5 && !this._cineOk) {
      if (P.up) this.lowerPaper();
      return;
    }
    // paper
    if (input.pressed('paper') && this.allow.paper && !this.busy) {
      this.togglePaper();
      input.consume('paper');
    }
    // (one side only: nothing to turn over)
    // amulet (hotkey hold)
    if (this.allow.amulet && !this.busy) {
      if (input.pressed('amulet')) {
        if (P.up) this.lowerPaper();
        this.holdAmulet(true, 'key');
      } else if (A.held && A.by === 'key' && !input.down('amulet')) this.holdAmulet(false);
    } else if (A.held) this.holdAmulet(false);
    // vehicle
    if (input.pressed('vehicle') && this.allow.vehicle && !this.busy) {
      if (this.inTaxi && this.canExit()) this.exitTaxi();
      else if (this.onFoot && this.canEnter()) this.enterTaxi();
    }
    // amulet warmth follows the night (a ghost aboard)
    if (A.held) {
      const w = this._warmth();
      if (Math.abs(w - A.warmth) > 0.05) {
        A.warmth = w;
        g.cine?.amulet(0.18 + 0.82 * w, 0.8);
        this._hum?.setVolume?.(0.15 + 0.6 * w, 0.6);
      }
    }
  }

  _warmth() {
    try {
      if (this._warmthFn) return clamp(this._warmthFn() || 0, 0, 1);
      const r = g.ride;
      if (r && (r.data?.identity === 'ghost') && ['riding', 'forkApproach', 'resolving', 'pickup'].includes(r.phase)) return 1;
    } catch (e) {
      /* ignore */
    }
    return 0;
  }

  // ------------------------------------------------------------------------- paper
  togglePaper() {
    if (this.paper.up) this.lowerPaper();
    else this.raisePaper();
  }
  raisePaper(side) {
    const P = this.paper;
    if (!this.allow.paper) return;
    if (this.amulet.held) this.holdAmulet(false);
    this._ensurePaper();
    P.side = 'front';
    void side;
    this._renderPaper(P.side);
    if (!P.up) {
      P.up = true;
      P.seconds = 0;
      P._seenMarked = false;
      g.audio?.play('paper_unfold', { object: g.player?.root, volume: 0.7 });
      bus.emit('player:paper', { up: true, side: P.side });
    }
  }
  lowerPaper(instant = false) {
    const P = this.paper;
    if (!P.up) {
      if (instant) P.k = 0;
      return;
    }
    P.up = false;
    if (instant) P.k = 0;
    g.audio?.play('paper_rustle', { object: g.player?.root, volume: 0.5 });
    bus.emit('player:paper', { up: false, side: P.side });
  }
  flipPaper() {
    // the paper has only its front (three rules); the old red-ink back is gone
    return;
    // eslint-disable-next-line no-unreachable
    const P = this.paper;
    if (!P.up) return;
    P.side = P.side === 'front' ? 'back' : 'front';
    if (P.side === 'back') P.flipped = true;
    this._renderPaper(P.side);
    g.audio?.play('paper_rustle', { object: g.player?.root, volume: 0.8, rate: 1.1 });
    bus.emit('player:paper', { up: true, side: P.side });
  }
  /** Mark both sides for a redraw (new pencil notes); redrawn lazily on the next raise. */
  refreshPaper() {
    this._paperDirty.front = this._paperDirty.back = true;
    if (this.paper.up) this._renderPaper(this.paper.side);
  }

  _ensurePaper() {
    if (this._paperGroup) return;
    const grp = new THREE.Group();
    grp.name = 'rulesPaperProp';
    const geo = paperGeometry();
    const mk = (canvas) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const m = rulesSheetMaterial(tex);
      return { tex, m };
    };
    this._canvas = { front: document.createElement('canvas'), back: document.createElement('canvas') };
    for (const c of Object.values(this._canvas)) {
      c.width = TEX_W;
      c.height = TEX_H;
    }
    const F = mk(this._canvas.front);
    const B = mk(this._canvas.back);
    this._tex = { front: F.tex, back: B.tex };
    const front = new THREE.Mesh(geo, F.m);
    // the blank back: the same sheet seen from behind, so both sides share every curl and torn edge
    B.m.side = THREE.BackSide;
    const back = new THREE.Mesh(geo, B.m);
    back.position.z = -0.0003;
    for (const m of [front, back]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
      grp.add(m);
    }
    this._flipPivot = new THREE.Group();
    this._flipPivot.add(grp);
    this._paperGroup = new THREE.Group();
    this._paperGroup.add(this._flipPivot);
    this._paperGroup.visible = false;
    registerHeldSheet(this._paperGroup, PAPER_W, PAPER_H);
    g.engine.scene.add(this._paperGroup);
  }

  /** What Ton has written on the paper (knowledge), the hidden line, for one side. */
  _paperData(side) {
    if (g.coop) return side === 'back' ? { rules: [] } : g.coop.paper; // two players: his half of the sheet
    const R = g.data?.rules || {};
    // Ah Kong's three stand first, in his numbers ("rule three" is the third line); the rest as they came
    const basic = ['r1', 'r2', 'r3'];
    const all = rulesGiven();
    const given = [...basic.filter((id) => all.includes(id)), ...all.filter((id) => !basic.includes(id))];
    const fresh = rulesNew();
    // only what Ah Kong has given him so far (more appear as the night goes on)
    // one side only: every rule he has been given, in the order Ah Kong gave them
    const rules = side === 'back' ? [] : given.map((id) => (R.RULES || []).find((r) => r.id === id) || MONSTER_RULES.find((r) => r.id === id)).filter(Boolean);
    let ann = {};
    let revealed = [];
    const K = g.knowledge;
    try {
      const d = K?.paperData?.() || K?.paperAnnotations?.() || K?.pencilNotes?.() || null;
      if (d && typeof d === 'object') {
        ann = { ...(d.annotations || (d.revealed ? {} : d)) };
        revealed = (d.revealed || []).slice();
      }
    } catch (e) {
      /* knowledge optional */
    }
    const save = g.save;
    const PN = R.PENCIL_NOTES || {};
    if (save && !Object.keys(ann).length) {
      for (const id of save.rulesLearned || []) if (PN[id]) ann[id] = PN[id];
      revealed = (save.rulesLearned || []).slice();
      for (const pid of Object.keys(save.knowledge || {})) if (PN['p:' + pid]) ann['p:' + pid] = PN['p:' + pid];
      if ((save.loops || 0) >= 3 && PN.back) ann.back = PN.back;
    }
    const ids = new Set(rules.map((r) => r.id));
    const out = {};
    for (const [k, v] of Object.entries(ann)) {
      if (ids.has(k)) out[k] = v;
      else if (side === 'front' && k.startsWith('p:')) out[k] = v;
      else if (side === 'back' && k === 'back') out['p:back'] = v;
      else if (side === 'front' && k === 'hidden') out.hidden = v;
    }
    for (const id of fresh) if (ids.has(id)) out[id] = out[id] ? `ใหม่! ${out[id]}` : 'ใหม่!';
    const data = { rules, annotations: out, revealed: revealed.filter((id) => ids.has(id)), seed: side === 'back' ? 31 : 7 };
    if (side === 'back' && R.PAPER?.back) {
      data.paper = { title: R.PAPER.back.title, subtitle: null, footer: R.PAPER.back.footer, forkSketch: R.PAPER.forkSketch };
      if (save?.flags?.['k.endingSuccessor'] && R.PAPER.successorNote) out['p:kong'] = R.PAPER.successorNote;
    }
    if (side === 'front') {
      const H = R.HIDDEN_LINE || {};
      const loops = save?.loops || 0;
      const cabin = this.inTaxi && g.taxi?.state?.cabinLight ? 1 : 0;
      const wet = !this.inTaxi && (g.sky?.weather?.rain ?? 0) > 0.25 ? 1 : 0;
      if (loops >= (H.minLoop ?? 1) && (cabin || wet)) {
        data.hiddenLine = true;
        data.hiddenAlpha = Math.max(cabin, wet * 0.8);
      }
    }
    return data;
  }

  _renderPaper(side) {
    if (side === 'back') {
      // the back of the sheet is blank (only the fold creases show)
      const c = this._canvas.back;
      const ctx = c.getContext('2d');
      try {
        g.ui.drawRulesPaper(ctx, c.width, c.height, { rules: [], annotations: {}, revealed: [], seed: 31, paper: { title: '', subtitle: null, footer: '' } });
      } catch (e) {
        ctx.fillStyle = '#d9cfb4';
        ctx.fillRect(0, 0, c.width, c.height);
      }
      this._tex.back.needsUpdate = true;
      this._paperDirty.back = false;
      return;
    }
    const data = this._paperData(side);
    const key = side + JSON.stringify([data.annotations, data.revealed, data.hiddenLine ? 1 : 0, (data.rules || []).length]);
    if (!this._paperDirty[side] && this._paperKeys?.[side] === key) return;
    this._paperKeys = this._paperKeys || {};
    this._paperKeys[side] = key;
    this._paperDirty[side] = false;
    const c = this._canvas[side];
    const ctx = c.getContext('2d', { willReadFrequently: true });
    try {
      g.ui.drawRulesPaper(ctx, c.width, c.height, data);
      if (side === 'back') redInk(c);
      // a rule just given: it is not printed, it writes itself (see _writeOn)
      const fresh = rulesNew().filter((id) => (data.rules || []).some((r) => r.id === id));
      if (fresh.length && this.paper.up) this._writeOn(side, data, fresh);
    } catch (e) {
      console.warn('[actions] paper draw failed', e);
      ctx.fillStyle = '#d9cfb4';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    this._tex[side].needsUpdate = true;
  }

  /**
   * The new line writes itself: the paper as it was (without the new rules) underneath, the new ink
   * revealed stroke-row by stroke-row, dark and spreading at the pen front; a whisper reads it, the
   * sheet shivers, the light stutters, and the "new" mark smears when it is done.
   */
  _writeOn(side, data, fresh) {
    const c = this._canvas[side];
    const W = c.width, H = c.height;
    const after = document.createElement('canvas');
    after.width = W;
    after.height = H;
    after.getContext('2d').drawImage(c, 0, 0);
    const before = document.createElement('canvas');
    before.width = W;
    before.height = H;
    const bd = { ...data, fit: data.rules, rules: data.rules.filter((r) => !fresh.includes(r.id)), annotations: { ...data.annotations } };
    for (const id of fresh) delete bd.annotations[id];
    const bctx = before.getContext('2d', { willReadFrequently: true });
    g.ui.drawRulesPaper(bctx, W, H, bd);
    if (side === 'back') redInk(before);
    // where the pages differ (the new lines), in bands of text rows
    const A = bctx.getImageData(0, 0, W, H).data;
    const B = after.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    let y0 = H, y1 = 0, x0 = W, x1 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 40) {
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
      }
    }
    if (y1 <= y0) return;
    const ctx = c.getContext('2d');
    ctx.drawImage(before, 0, 0);
    this._tex[side].needsUpdate = true;
    const rowH = Math.max(24, Math.round(H * 0.03));
    const rows = Math.max(1, Math.ceil((y1 - y0 + 4) / rowH));
    const dur = 1.4 + rows * 0.9;
    const t0 = performance.now();
    this._shiver = 1;
    g.audio?.play?.('whisper', { volume: 0.55 });
    g.audio?.play?.('paper_rustle', { volume: 0.4, rate: 0.6 });
    try {
      g.cine?.fade?.(0.35, 0.06).then(() => g.cine.fade(0, 0.12));
    } catch (e) {
      /* the light stutters */
    }
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 1000 / dur);
      const row = Math.floor(k * rows);
      const fx = (k * rows - row) * (x1 - x0 + 8);
      ctx.drawImage(before, 0, 0);
      // the rows already written
      if (row > 0) ctx.drawImage(after, 0, y0 - 2, W, row * rowH, 0, y0 - 2, W, row * rowH);
      // the row being written: up to the pen
      const ry = y0 - 2 + row * rowH;
      if (row < rows) {
        ctx.drawImage(after, x0 - 4, ry, fx, rowH, x0 - 4, ry, fx, rowH);
        // wet ink bleeding at the pen front
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.filter = 'blur(2px)';
        ctx.drawImage(after, x0 - 4 + Math.max(0, fx - 18), ry, 18, rowH, x0 - 4 + Math.max(0, fx - 18) + 1, ry + 1, 18, rowH);
        ctx.restore();
      }
      this._tex[side].needsUpdate = true;
      if (k < 1 && this.paper.up) return requestAnimationFrame(tick);
      // done: all of it, the fresh ink spread a little, the mark smeared
      ctx.drawImage(after, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.globalCompositeOperation = 'multiply';
      ctx.filter = 'blur(1.6px)';
      ctx.drawImage(after, x0 - 4, y0 - 2, x1 - x0 + 8, y1 - y0 + 4, x0 - 2, y0, x1 - x0 + 8, y1 - y0 + 4);
      ctx.restore();
      this._tex[side].needsUpdate = true;
      this._shiver = 0.4;
    };
    requestAnimationFrame(tick);
  }

  // ------------------------------------------------------------------------- amulet
  holdAmulet(on, by = 'api') {
    const A = this.amulet;
    if (on === A.held) return;
    if (on && !this.allow.amulet) return;
    A.held = !!on;
    A.by = by;
    const p = g.player;
    if (on) {
      A.seconds = 0;
      A.warmth = this._warmth();
      if (this.inTaxi) {
        const anchor = g.taxi.anchors.amuletHang;
        p?.reach?.(anchor, { hold: 1e6, press: false, duration: 0.35 });
        bus.emit('amulet:hold', { active: true, warmth: A.warmth });
      } else if (p) {
        p.hold('amulet'); // emits amulet:hold {active:true}
      } else bus.emit('amulet:hold', { active: true, warmth: A.warmth });
      g.cine?.amulet(0.18 + 0.82 * A.warmth, 0.5);
      try {
        this._hum?.stop?.(0.2);
        const obj = this.inTaxi ? g.taxi.anchors.amuletHang : p?.root;
        this._hum = g.audio?.loop('amulet_hum', { object: obj || undefined, volume: 0.15 + 0.6 * A.warmth });
      } catch (e) {
        this._hum = null;
      }
      if (!A.first) {
        A.first = true;
        bus.emit('amulet:first', {});
      }
    } else {
      if (this.inTaxi) p?.reach?.(g.taxi.anchors.amuletHang, { duration: 0.01, hold: 0, press: false });
      else if (p && p.held === 'amulet') p.hold(null);
      bus.emit('amulet:hold', { active: false });
      g.cine?.amulet(0, 0.7);
      this._hum?.stop?.(0.6);
      this._hum = null;
    }
  }

  // ------------------------------------------------------------------------- per-frame placement
  _place(dt) {
    const P = this.paper;
    if (!this._paperGroup) return;
    // the pull-out is a timed move (1.3 s out of the pocket, 0.9 s back in), not a fade
    P.k = clamp(P.k + (P.up ? dt / 1.3 : -dt / 0.9), 0, 1);
    const targetFlip = P.side === 'back' ? Math.PI : 0;
    P.flip = damp(P.flip, targetFlip, 8, dt);
    const vis = P.k > 0.001;
    this._paperGroup.visible = vis;
    if (!vis) {
      if (this._handsHeld || this._leftHeld) this._handsOn(false, false);
      return;
    }
    const cam = g.engine.camera;
    const a = P.k; // 0 in the pocket .. 1 held to read
    const fwd = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = _v2.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const right = _v3.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const t = g.engine.time;
    const G = this._paperGroup;
    // the path: trouser pocket (low right, folded; never against the chest: the arm cannot fold that far) -> lifted -> unfolded -> the reading hold
    const lift = smoothstep(0.08, 0.62, a), hold = smoothstep(0.5, 1, a);
    const T = this.inTaxi ? hold : 0; // behind the wheel it is held closer and higher: the rim (0.25 m away) would cover the last rule
    const f = 0.26 + 0.04 * lift + 0.03 * hold - 0.105 * T, u = -0.52 + 0.32 * lift + 0.18 * hold + 0.05 * T, r = 0.2 - 0.12 * lift - 0.074 * hold;
    // breathing sway and a tremble (worse while a new line writes itself)
    this._shiver = Math.max(0, (this._shiver || 0) - dt * 0.25);
    const tr = (0.0006 + this._shiver * 0.004) * hold;
    const breath = Math.sin(t * 1.6) * 0.0035 * (0.3 + 0.7 * hold);
    G.position.copy(cam.position).addScaledVector(fwd, f).addScaledVector(up, u + breath + Math.sin(t * 37) * tr).addScaledVector(right, r + Math.sin(t * 0.7) * 0.0015 * hold + Math.sin(t * 41 + 1) * tr);
    G.quaternion.copy(cam.quaternion);
    _e.set(-1.25 + 1.15 * smoothstep(0.2, 0.95, a) + Math.sin(t * 0.9) * 0.008 * hold - 0.12 * T, -0.35 * (1 - lift) + Math.sin(t * 0.53) * 0.01 * hold, 0.3 * (1 - hold) + 0.025 + Math.sin(t * 0.61) * 0.006 * hold);
    G.quaternion.multiply(_q.setFromEuler(_e));
    // the folds open: the horizontal crease first, then the vertical one (closing in reverse)
    this._setFold(smoothstep(0.62, 0.86, a), smoothstep(0.5, 0.7, a));
    // his hands: the right one fetches it from the pocket, the left one takes the other edge
    this._handsOn(a > 0.02, a > 0.7);
    const k = hold;
    // old lines twitch now and then (the texture jumps a hair, then back)
    if (P.up && k > 0.9 && Math.random() < dt / 30) {
      const tx = this._tex[P.side];
      tx.offset.set((Math.random() - 0.5) * 0.004, (Math.random() - 0.5) * 0.003);
      setTimeout(() => tx.offset.set(0, 0), 90);
    }
    void k;
    // turning it over: a quick lift-and-turn around the vertical axis
    this._flipPivot.rotation.set(0, P.flip, 0);
    this._flipPivot.position.z = -Math.sin(Math.min(Math.PI, Math.abs(P.flip))) * 0.035;
    // readable in the dark, a touch more under the cabin light
    const cabin = this.inTaxi ? g.taxi?.cabinBrightness ?? 0 : 0;
    for (const m of this._flipPivot.children[0].children) m.material.emissiveIntensity = 0.1 + cabin * 0.09;
  }

  /** Fold the sheet: u1 opens the vertical crease, u2 the horizontal one (0 folded, 1 flat). */
  _setFold(u1, u2) {
    const key = Math.round(u1 * 60) * 100 + Math.round(u2 * 60);
    if (key === this._foldKey) return;
    this._foldKey = key;
    const geo = this._flipPivot?.children?.[0]?.children?.[0]?.geometry;
    if (!geo) return;
    const pa = geo.attributes.position;
    if (!this._foldBase) this._foldBase = Float32Array.from(pa.array);
    const B = this._foldBase;
    const A1 = (1 - u1) * Math.PI * 0.97, A2 = (1 - u2) * Math.PI * 0.97;
    // the corner the right hand holds rides the vertical fold (it sits on the x > 0 half, below the crease)
    if (this._paperCorner) {
      const cx = PAPER_W * 0.42;
      this._paperCorner.position.set(cx * Math.cos(A1), -PAPER_H * 0.4, 0.004 - cx * Math.sin(A1));
    }
    for (let i = 0; i < pa.count; i++) {
      let x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2];
      if (y > 0) {
        const yy = y;
        y = yy * Math.cos(A2);
        z -= yy * Math.sin(A2) + 0.0008;
      }
      if (x > 0) {
        const xx = x;
        x = xx * Math.cos(A1);
        z -= xx * Math.sin(A1) + 0.0008;
      }
      pa.setXYZ(i, x, y, z);
    }
    pa.needsUpdate = true;
    geo.computeVertexNormals();
  }

  /** Ton's hands on the sheet: the right reaches its corner, the left takes the reading pose. */
  _handsOn(on, left = on) {
    this._leftHeld = !!left && on;
    const p = g.player;
    if (!p?.humanoid) return;
    if (!this._paperCorner) {
      this._paperCorner = new THREE.Object3D();
      this._paperCorner.position.set(PAPER_W * 0.42, -PAPER_H * 0.4, 0.004);
      this._paperGroup.add(this._paperCorner);
      g.engine.onUpdate(() => {
        if (this._handsHeld && this._leftHeld && !p.held) p.humanoid.holdReq = { side: 'L', at: 'read' };
      }, 17);
    }
    if (on && !this._handsHeld && !this.amulet.held) {
      this._handsHeld = true;
      p.reach?.(this._paperCorner, { hand: 'R', duration: 0.3, hold: 1e6, press: false });
    } else if (!on && this._handsHeld) {
      this._handsHeld = false;
      p.reach?.(this._paperCorner, { duration: 0.01, hold: 0, press: false });
      if (!p.held) p.humanoid.holdReq = null;
    }
  }

  /** The camera moves in on the dash screen, a simple choice, then back to the seat. */
  async _headUnitMenu() {
    const t = g.taxi;
    const hu = t?.headUnit;
    if (!hu || this.busy) return;
    this.busy = true;
    const rig = g.cameraRig;
    try {
      t.bodyInner.updateMatrixWorld(true);
      const c = t.bodyInner.localToWorld(hu.centerLocal.clone());
      const n = hu.normalLocal.clone().transformDirection(t.bodyInner.matrixWorld);
      const eye = g.engine.camera.position.clone();
      if (n.dot(eye.clone().sub(c)) < 0) n.negate();
      const pos = c.clone().addScaledVector(n, 0.3).lerp(eye, 0.25);
      this._cineOk = true;
      rig.cinematic({ position: pos, lookAt: c, fov: 40, blend: 0.45 });
      await wait(0.5);
      g.audio?.play?.('switch_click', { object: hu.screen, volume: 0.4 });
      const opts = [1, 2, 3, 4].map((n2) => ({ key: 's' + n2, th: `สถานี ${'๑๒๓๔'[n2 - 1]}`, en: `Station ${n2}` }));
      opts.push({ key: 'next', th: 'เพลงถัดไป', en: 'Next song' }, { key: 'off', th: 'ปิด', en: 'Off' }, { key: 'back', th: 'กลับ', en: 'Back' });
      const key = await Promise.race([g.ui.choice({ options: opts, timeout: 14, defaultKey: 'back' }), wait(16).then(() => 'back')]);
      if (key && key.startsWith('s')) {
        const st = Number(key.slice(1));
        if (!t.state.radioOn) t.setControl('radio', true);
        t.state.radioStation = st;
        g.audio?.radio?.setStation?.(st, { sweep: true });
        bus.emit('taxi:control', { control: 'radioTune', value: st, source: 'headUnit' });
      } else if (key === 'next') {
        if (!t.state.radioOn) t.setControl('radio', true);
        else t.setControl('radioTune', 'next');
      } else if (key === 'off') t.setControl('radio', false);
      await wait(0.25);
    } catch (e) {
      console.warn('[actions] head unit', e);
    } finally {
      rig.release(0.45);
      this._cineOk = false;
      this.busy = false;
    }
  }

  // ------------------------------------------------------------------------- vehicle
  canExit() {
    if (!this.inTaxi || this.busy) return false;
    const t = g.taxi;
    return Math.abs(t.speedKmh || 0) < 2 && !t.autopilotSpec;
  }
  canEnter() {
    if (!this.onFoot || this.busy || !g.taxi) return false;
    const d = this._doorPoint(_v, 1.25, 0).distanceTo(g.player.root.position);
    return d < 1.9 && Math.abs(g.taxi.speedKmh || 0) < 2;
  }
  _doorPoint(out, x = 1.25, z = 0) {
    return localTo(g.taxi.root, x, 0, -0.1 + z, out);
  }

  /** Step out on the driver's side (right, RHD). */
  async exitTaxi(opts = {}) {
    if (!this.canExit() && !opts.force) return false;
    const t = g.taxi;
    this.busy = true;
    this.lowerPaper();
    this.holdAmulet(false);
    this._ctrlBefore = t.controlsEnabled;
    t.setControlsEnabled(false);
    if (!t.state.handbrake) t.setControl('handbrake', true);
    if (t.state.doors.fr < 0.5) t.setControl('door', { door: 'fr', open: 1 });
    const cam = g.engine.camera;
    const from = cam.position.clone();
    const lookFrom = from.clone().add(_v.set(0, 0, -1).applyQuaternion(cam.quaternion));
    const out = this._doorPoint(new THREE.Vector3(), 1.32, 0.15);
    out.y = groundAt(out.x, out.z);
    const eyeOut = out.clone();
    eyeOut.y += 1.58;
    const yawT = taxiYaw();
    const lookOut = eyeOut.clone().add(_v.set(-Math.sin(yawT), -0.05, -Math.cos(yawT)).multiplyScalar(4));
    const pos = from.clone();
    const look = lookFrom.clone();
    const shot = { position: () => pos, lookAt: () => look, fov: g.cameraRig.fovBase, cut: true, blend: 0.01 };
    this._cineOk = true;
    g.cameraRig.cinematic(shot);
    const D = 1.15;
    await new Promise((res) => {
      let tt = 0;
      const off = g.engine.onUpdate((dt) => {
        tt += dt;
        const k = easeInOut(clamp(tt / D));
        pos.lerpVectors(from, eyeOut, k);
        pos.y += Math.sin(k * Math.PI) * -0.12; // duck under the door frame
        look.lerpVectors(lookFrom, lookOut, smoothstep(0.1, 1, k));
        if (tt >= D) {
          off();
          res();
        }
      }, 45);
    });
    const p = g.player;
    p.exitVehicle();
    p.setPosition(out, yawT);
    this.footCamera(yawT, -0.05); // the shot's own pitch: no snap when the rig takes over
    g.cameraRig.release(0.4);
    p.setWalkEnabled(true);
    this._addTaxiColliders();
    this._cineOk = false;
    this.busy = false;
    bus.emit('player:exitTaxi', {});
    bus.emit('player:vehicle', { vehicle: 'taxi', inside: false });
    wait(0.9).then(() => {
      if (this.onFoot && g.taxi.state.doors.fr > 0.5 && !opts.keepDoor) g.taxi.setControl('door', { door: 'fr', open: 0 });
    });
    return true;
  }

  /** Get back into the driver's seat. */
  async enterTaxi(opts = {}) {
    if (!this.canEnter() && !opts.force) return false;
    const t = g.taxi;
    this.busy = true;
    this.lowerPaper();
    this.holdAmulet(false);
    g.player.setWalkEnabled(false);
    if (t.state.doors.fr < 0.5) {
      g.player.reach?.(t.ext?.doors?.fr?.inner || t.anchors.doorFR, { duration: 0.3, hold: 0.1 });
      t.setControl('door', { door: 'fr', open: 1 });
      await wait(0.45);
    }
    const cam = g.engine.camera;
    const from = cam.position.clone();
    const lookFrom = from.clone().add(_v.set(0, 0, -1).applyQuaternion(cam.quaternion));
    const eye = t.anchors.driverEye.getWorldPosition(new THREE.Vector3());
    const yawT = taxiYaw();
    const lookIn = eye.clone().add(_v.set(-Math.sin(yawT), -0.08, -Math.cos(yawT)).multiplyScalar(4));
    const pos = from.clone();
    const look = lookFrom.clone();
    this._cineOk = true;
    g.cameraRig.cinematic({ position: () => pos, lookAt: () => look, fov: g.cameraRig.fovBase, cut: true, blend: 0.01 });
    const D = 1.1;
    await new Promise((res) => {
      let tt = 0;
      const off = g.engine.onUpdate((dt) => {
        tt += dt;
        const k = easeInOut(clamp(tt / D));
        t.anchors.driverEye.getWorldPosition(eye);
        pos.lerpVectors(from, eye, k);
        pos.y += Math.sin(k * Math.PI) * -0.16;
        look.lerpVectors(lookFrom, lookIn, smoothstep(0, 0.8, k));
        if (tt >= D) {
          off();
          res();
        }
      }, 45);
    });
    this._removeTaxiColliders();
    g.player.enterVehicle(t);
    this.seatCamera({ pitch: -0.08 });
    g.cameraRig.release(0.4);
    this._cineOk = false;
    this.busy = false;
    if (this._ctrlBefore || opts.controls) t.setControlsEnabled(true);
    t.setInteractionsEnabled(true);
    bus.emit('player:enterTaxi', {});
    bus.emit('player:vehicle', { vehicle: 'taxi', inside: true });
    wait(0.5).then(() => {
      if (this.inTaxi && t.state.doors.fr > 0.5) t.setControl('door', { door: 'fr', open: 0 });
    });
    return true;
  }

  /** Put Ton in the driver's seat right now (no animation). */
  seatInTaxi(opts = {}) {
    const t = g.taxi;
    this._removeTaxiColliders();
    g.player.setWalkEnabled(false);
    if (g.player.vehicle && g.player.vehicle !== t) g.player.exitVehicle();
    if (g.player.vehicle !== t) g.player.enterVehicle(t);
    this.seatCamera(opts);
    t.setInteractionsEnabled(true);
  }

  /** Put Ton on foot at a position (no animation). */
  standAt(pos, yaw = 0) {
    const p = g.player;
    if (p.mode !== 'foot') p.exitVehicle();
    const q = pos.clone();
    q.y = groundAt(q.x, q.z);
    p.setPosition(q, yaw);
    this.footCamera(yaw);
    this._addTaxiColliders();
  }

  // First-person cameras. The eye is Ton's own eyes (see _eyeUpdate), carried by the taxi body, the
  // bike or his own body, so the view sits where the face is (never in the neck, never behind the
  // head at speed). Look limits: in the cab you can turn far enough to look back (rule 3 needs it),
  // on the bike over each shoulder, on foot all the way round.
  seatCamera(opts = {}) {
    const t = g.taxi;
    const body = t.bodyInner || t.root;
    const eye = this._eyeOn('taxi', body, t.anchors.driverEye);
    // ~122° each side (rule 3's look-back fires at 115°), never past straight up / down
    g.cameraRig.attach(eye, body, { yaw: opts.yaw ?? 0, pitch: opts.pitch ?? -0.04, limits: { yawMin: -2.13, yawMax: 2.13, pitchMin: -1.05, pitchMax: 0.9 } });
    g.cameraRig.leanAmount = { side: 0.18, forward: 0.05, down: 0.03 }; // the door glass is ~0.35 m away
  }
  footCamera(yaw = 0, pitch = 0) {
    const eye = this._eyeOn('foot', g.player.root, null);
    g.cameraRig.attach(eye, null, { yaw, pitch, limits: { yawMin: -1e9, yawMax: 1e9, pitchMin: -1.2, pitchMax: 1.15 } });
    g.cameraRig.leanAmount = { side: 0.22, forward: 0.06, down: 0.03 };
  }
  bikeCamera(opts = {}) {
    const eye = this._eyeOn('bike', g.bike.root, g.bike.anchors?.eye || g.player.eye);
    g.cameraRig.attach(eye, g.bike.root, { yaw: 0, pitch: opts.pitch ?? -0.14, limits: { yawMin: -1.75, yawMax: 1.75, pitchMin: -0.95, pitchMax: 0.75 } });
    g.cameraRig.leanAmount = { side: 0.1, forward: 0.04, down: 0.02 };
  }

  /** The first-person eye object, re-parented to `carrier`; `nominal` is the fallback eye. */
  _eyeOn(mode, carrier, nominal) {
    if (!this.eyeObj) {
      this.eyeObj = new THREE.Object3D();
      this.eyeObj.name = 'fp-eye';
      g.engine.onUpdate((dt) => this._eyeUpdate(dt), 48, { always: true });
      g.engine.onUpdate(() => this._yawGuard(), 47, { always: true });
    }
    const e = this.eyeObj;
    if (e.parent !== carrier) carrier.add(e);
    this._eyeMode = mode;
    this._eyeNominal = nominal || null;
    this._eyeInit = false;
    this._settleT = 0; // the body settles into the new pose: the eye starts at the nominal point
    this._roofY = undefined; // the headliner above the seat, measured on the first frame
    this._eyeUpdate(0);
    return e;
  }

  /**
   * Every frame (order 48: after the body is animated, before the camera rig): Ton's eye point
   * (the head bone + a fixed eye offset), expressed in the carrier's frame and smoothed THERE, so a
   * moving taxi or bike never leaves the view behind. In the cab it stays inside a box around the
   * nominal driver's eye and under the headliner (a tall body never puts the view in the roof).
   */
  _eyeUpdate(dt) {
    const e = this.eyeObj;
    const carrier = e?.parent;
    if (!carrier || g.cameraRig.eye !== e) return;
    carrier.updateWorldMatrix(true, false);
    this._settleT = (this._settleT || 0) + (dt > 0 ? dt : 0);
    const mode = this._eyeMode;
    // nominal eye: the cab's driver eye, the bike's eye anchor, or a standing eye above the feet
    const nom = this._eyeNom || (this._eyeNom = new THREE.Vector3());
    if (this._eyeNominal) nom.copy(carrier.worldToLocal(this._eyeNominal.getWorldPosition(_v2)));
    else nom.set(0, this._footEyeH || 1.56, -0.1);
    const head = this._headPos(_v3);
    let local = _v3;
    if (head && mode === 'foot') {
      // on foot the face turns with the view
      const yaw = g.cameraRig.worldYaw || 0;
      head.y += EYE_UP;
      head.x += -Math.sin(yaw) * EYE_FWD;
      head.z += -Math.cos(yaw) * EYE_FWD;
      local = carrier.worldToLocal(head);
    } else if (head) {
      local = carrier.worldToLocal(head);
      local.y += EYE_UP;
      local.z -= EYE_FWD;
    } else local.copy(nom);
    if (!Number.isFinite(local.x + local.y + local.z)) local.copy(nom);
    // right after a seat change the body is still blending into its pose: start at the nominal eye
    // (where the transition shots end) and hand over to the head over ~0.7 s
    const w = smoothstep(0.3, 1.0, this._settleT);
    local.lerpVectors(nom, local, w);
    if (mode === 'taxi' && this._eyeNominal) {
      // a sane box around the cab's nominal eye (a broken rig never puts the view in the back seat)
      // the rebuilt cab (its driverEye sits further forward, z < 0.21) is composed around the anchor itself:
      // the eye stays on it; the old cab keeps the head-led eye and the setback
      const pinned = nom.z < 0.21;
      if (pinned) local.set(clamp(local.x, nom.x - 0.03, nom.x + 0.03), clamp(local.y, nom.y - 0.02, nom.y + 0.02), clamp(local.z, nom.z - 0.03, nom.z + 0.03));
      else local.set(clamp(local.x, nom.x - 0.16, nom.x + 0.16), clamp(local.y, nom.y - 0.06, nom.y + 0.3), clamp(local.z, nom.z - 0.32, nom.z + 0.12));
      if (this._roofY === undefined) this._roofY = this._measureRoof(carrier, nom);
      if (this._roofY !== null) local.y = Math.min(local.y, this._roofY - 0.1);
      // owner: sit the view well back from the windshield so the glass, pillars and mirrors all read
      if (!pinned) local.z += TAXI_EYE_BACK;
    } else if (mode === 'bike') {
      local.y = clamp(local.y, nom.y - 0.35, nom.y + 0.15);
    } else if (mode === 'foot' && head && this._settleT > 1.5 && (g.player.speed || 0) < 0.08 && local.y > 1.2) {
      this._footEyeH = damp(this._footEyeH || 1.56, local.y, 0.5, dt);
    }
    const A = this._eyeA || (this._eyeA = new THREE.Vector3());
    if (!this._eyeInit || !(dt > 0)) {
      e.position.copy(local);
      A.copy(local);
      this._eyeInit = true;
      return;
    }
    // two cascaded low-passes in the carrier frame (animation jitter and the walk-cycle bob stay
    // out of the view), then a cap on how far the eye may move in one frame
    const kh = mode === 'foot' ? 9 : 10;
    const kv = mode === 'foot' ? 5 : 10;
    A.set(damp(A.x, local.x, kh, dt), damp(A.y, local.y, kv, dt), damp(A.z, local.z, kh, dt));
    _v2.set(damp(e.position.x, A.x, kh, dt), damp(e.position.y, A.y, kv, dt), damp(e.position.z, A.z, kh, dt)).sub(e.position);
    const maxStep = (this._settleT < 1.2 ? 2.5 : 0.9) * dt;
    if (_v2.lengthSq() > maxStep * maxStep) _v2.setLength(maxStep);
    e.position.add(_v2);
  }

  /**
   * No spins: on foot the look yaw is unbounded (the rig adds mouse input forever); keep it within
   * ±π, and put it on the near side of a focus target (the rig eases toward one without wrapping,
   * which turned the head the long way round, several times).
   */
  _yawGuard() {
    const rig = g.cameraRig;
    if (!rig?.eye) return;
    const L = rig.limits;
    if (!rig.base && L.yawMax - L.yawMin > 100) {
      rig.yaw = wrapYaw(rig.yaw);
      if (rig.focusTarget && rig.focusStrength > 0) {
        const eye = rig.eye.getWorldPosition(_v2);
        const d = _v3.copy(rig.focusTarget).sub(eye);
        const ty = Math.atan2(-d.x, -d.z);
        rig.yaw = ty + wrapYaw(rig.yaw - ty);
      }
    } else if (rig.yaw > L.yawMax + 0.5 || rig.yaw < L.yawMin - 0.5) rig.yaw = clamp(wrapYaw(rig.yaw), L.yawMin, L.yawMax);
  }

  /** World position of Ton's head bone, or null. */
  _headPos(out) {
    const hb = g.player?.humanoid?.rig?.bone?.('Head');
    if (!hb) return null;
    hb.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(hb.matrixWorld);
    return Number.isFinite(out.x + out.y + out.z) ? out : null;
  }

  /** Carrier-local Y of the cab's ceiling right above `nominal` (one ray, cached per seating). */
  _measureRoof(carrier, nominalLocal) {
    try {
      g.taxi.root.updateMatrixWorld(true); // the cab's meshes may not have been rendered yet
      const from = carrier.localToWorld(nominalLocal.clone());
      const up = new THREE.Vector3(0, 1, 0).transformDirection(carrier.matrixWorld);
      const rc = new THREE.Raycaster(from, up, 0.02, 0.9);
      rc.layers.set(LAYERS.DEFAULT);
      rc.camera = g.engine.camera; // (sprites on the car need it)
      const isPlayer = (o) => {
        for (let p = o; p; p = p.parent) if (p === g.player?.root) return true;
        return false;
      };
      const hit = rc.intersectObject(g.taxi.root, true).find((h) => h.object.visible !== false && !isPlayer(h.object));
      if (!hit) return null;
      const y = carrier.worldToLocal(hit.point.clone()).y;
      if (!this._roofLogged) {
        this._roofLogged = true;
        console.info(`[actions] cab ceiling ${y.toFixed(3)} m above the cab origin (nominal eye ${nominalLocal.y.toFixed(3)})`);
      }
      return y;
    } catch (e) {
      return null;
    }
  }

  _addTaxiColliders() {
    this._removeTaxiColliders();
    if (!g.taxi) return;
    for (const z of [-1.45, -0.5, 0.5, 1.45]) {
      localTo(g.taxi.root, 0, 0, z, _v);
      this._colliders.push(colliders.addCircle(_v.x, _v.z, 0.88, { tag: 'taxiBody' }));
    }
  }
  _removeTaxiColliders() {
    for (const c of this._colliders.splice(0)) colliders.remove(c);
  }

  // ------------------------------------------------------------------------- hands
  _wipeHand(point) {
    const now = g.engine.time;
    if (now - this._lastWipe < 1.1) return;
    this._lastWipe = now;
    try {
      g.player?.wipe?.(point, { duration: 1.0 });
    } catch (e) {
      /* cosmetic */
    }
  }
  /** Wipe condensation at a world point (hand + glass). */
  wipeAt(point, radius = 0.07) {
    const id = g.taxi?.wipeGlassAt(point, radius, 1);
    return id;
  }

  /**
   * Lean in and look closely: a soft focus pull, a slight zoom, the head leans toward it.
   * target: Object3D | Vector3; opts { seconds=1.8, zoom=-14, what, reach=true }
   */
  async inspect(target, opts = {}) {
    if (!this.allow.inspect) return;
    const pos = target?.isVector3 ? target.clone() : target?.getWorldPosition?.(new THREE.Vector3());
    if (!pos) return;
    bus.emit('player:inspect', { what: opts.what || target?.name || '' });
    const rig = g.cameraRig;
    rig.setFocus(pos, 0.6);
    const from = rig.fovOffset;
    const lean = _v.copy(pos).sub(g.engine.camera.position);
    const dist = lean.length();
    const base = rig.base;
    if (base) {
      base.getWorldQuaternion(_q2).invert();
      lean.applyQuaternion(_q2);
    }
    lean.normalize().multiplyScalar(Math.min(0.14, dist * 0.25));
    if (opts.reach !== false && target?.isObject3D) g.player?.reach?.(target, { duration: 0.45, hold: 0.6, press: false });
    const secs = opts.seconds ?? 1.8;
    let tt = 0;
    await new Promise((res) => {
      const off = g.engine.onUpdate((dt) => {
        tt += dt;
        const k = Math.sin(clamp(tt / secs) * Math.PI);
        rig.fovOffset = from + (opts.zoom ?? -14) * k;
        rig.extraOffset.copy(lean).multiplyScalar(k);
        if (tt >= secs) {
          off();
          rig.fovOffset = from;
          rig.extraOffset.set(0, 0, 0);
          res();
        }
      }, 44);
    });
    if (rig.focusTarget === pos) rig.setFocus(null);
  }

  // ------------------------------------------------------------------------- interactables
  _registerInteractables() {
    const t = g.taxi;
    if (!t) return;
    // the amulet on the mirror: look at it and hold
    const ap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial());
    ap.layers.set(LAYERS.INTERACT);
    ap.position.set(0, -0.08, 0);
    t.anchors.amuletHang.add(ap);
    interact.register({
      id: 'player.amulet', object: ap, labelTH: 'กำพระ', labelEN: 'Hold the amulet', icon: 'pray', reach: 1.0,
      enabled: () => this.enabled && this.allow.amulet && this.inTaxi && !this.busy,
      onUse: () => this.holdAmulet(true, 'interact'),
      onHold: () => {},
      onRelease: () => {
        if (this.amulet.by === 'interact') this.holdAmulet(false);
      },
    });
    // the dash screen: lean in, pick a station or the next song, sit back
    const hu = t.headUnit;
    if (hu?.screen) {
      interact.register({
        id: 'player.headUnit', object: hu.screen, labelTH: 'เลือกเพลง', labelEN: 'Choose music', icon: 'hand', reach: 1.3,
        enabled: () => this.enabled && this.inTaxi && !this.busy && !g.dialogue?.busy,
        onUse: () => this._headUnitMenu(),
      });
    }
    // the open driver's doorway: step in
    const dp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.0, 0.9), new THREE.MeshBasicMaterial());
    dp.layers.set(LAYERS.INTERACT);
    dp.position.set(0.62, 0.85, -0.05);
    (t.bodyInner || t.root).add(dp);
    interact.register({
      id: 'player.enterTaxi', object: dp, labelTH: 'ขึ้นรถ', labelEN: 'Get in', icon: 'hand', reach: 1.9,
      enabled: () => this.enabled && this.allow.vehicle && this.onFoot && !this.busy && t.state.doors.fr > 0.5,
      onUse: () => this.enterTaxi(),
    });
  }
}

function localTo(obj, x, y, z, out) {
  obj.updateWorldMatrix(true, false);
  return out.set(x, y, z).applyMatrix4(obj.matrixWorld);
}
function groundAt(x, z) {
  try {
    const y = g.world?.getHeight?.(x, z);
    return Number.isFinite(y) ? y : 0;
  } catch (e) {
    return 0;
  }
}
function taxiYaw() {
  const t = g.taxi;
  t.root.updateWorldMatrix(true, false);
  t.root.getWorldQuaternion(_q);
  _e.setFromQuaternion(_q, 'YXZ');
  return _e.y;
}

/**
 * Draw one side of the rules paper into a fresh canvas (props in cutscenes: the paper left on
 * the driver's seat). extraAnn adds pencil notes, e.g. { 'p:kong': PAPER.successorNote }.
 */
export function paperCanvas(side = 'front', extraAnn = null, w = 768, h = 1056) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const A = ensurePlayerActions();
  const data = A ? A._paperData(side) : { rules: [] };
  if (extraAnn) data.annotations = { ...(data.annotations || {}), ...extraAnn };
  try {
    g.ui.drawRulesPaper(c.getContext('2d', { willReadFrequently: true }), w, h, data);
    if (side === 'back') redInk(c);
  } catch (e) {
    console.warn('[actions] paperCanvas', e);
  }
  return c;
}

/** Install g.actions once (safe to call from anywhere). */
export function ensurePlayerActions() {
  if (!g.actions && g.engine && g.player) {
    g.actions = new PlayerActions().install();
  }
  return g.actions || null;
}

// Installed lazily on the first state change, so it exists before any state's enter() runs.
bus.on('game:state', () => ensurePlayerActions());
