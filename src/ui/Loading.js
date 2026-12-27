// Loading screen: a night road painted in ink. One incense stick burns down with the progress, the
// picture darkens, and ghosts soak through the paper one after another; the last one stands close.
//
// The markup, its styles and the tips are in index.html, so it is on screen before this code
// arrives; Loading takes the same elements over. The main thread is blocked for long stretches
// while the game loads, so everything that moves is an opacity / transform animation the compositor
// runs by itself: set() hands it the way to the new value and a slow creep beyond it, and the
// ghosts that fall due on that way are handed over with a delay. No canvas, no frame loop, no
// filters, and no % in a moving transform (that keeps it on the main thread): --w is the stick's length.
import { clamp01, sleep } from './dom.js';
import { settings } from '../core/Settings.js';
import { KEY_BINDINGS } from '../core/Input.js';
import { glyph } from './glyphs.js';

const CREEP = [[0.6, 8000], [1, 32000]]; // after the last set() it burns on by itself: share of the way, by when (ms)
const BURNT = 0.9; // of the stick; the bare foot of it is never burnt
const DARK = 0.7; // how dark the landscape has become at the end
const SOAK_MS = 6500; // a ghost coming through the paper
const APART_MS = 1300; // at least this long between two ghosts
const END_MS = 1150; // playIntro, all of it

const COMPOSITED = { fill: 'both', easing: 'linear' };
/** element.animate(), its clock started at once (not with the next frame, which may be long in coming). */
const run = (el, frames, opts) => {
  const a = el.animate(frames, { ...COMPOSITED, ...opts });
  a.startTime = performance.now();
  return a;
};
/** Look up x in column a of the points, give column b (linear in between). */
const at = (pts, x, a, b) => {
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    if (x <= q[a]) return q[a] === p[a] ? q[b] : p[b] + ((q[b] - p[b]) * Math.max(0, x - p[a])) / (q[a] - p[a]);
  }
  return pts[pts.length - 1][b];
};
const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export class Loading {
  constructor(ui) {
    this.ui = ui;
    this.el = null;
    this.progress = 0;
  }

  _build() {
    const el = document.getElementById('dlb-loading');
    if (!el) return; // a page without the loading markup boots without a loading screen
    this.el = el;
    if (!el.childElementCount) el.innerHTML = this._html; // shown once more after hide() emptied it
    else this._html = el.innerHTML;
    const q = (s) => el.querySelector(s);
    this.stick = q('.ld-stick');
    this.parts = { clip: q('.ld-clip'), rod: q('.ld-rod'), tip: q('.ld-tip'), dark: q('.ld-dark') };
    this.ghosts = [...el.querySelectorAll('.ld-ghost')].map((g) => ({
      el: g, at: Number(g.dataset.at), wet: g.querySelector('.ld-wet'), dry: g.querySelector('.ld-dry'), due: Infinity, anims: null,
    }));
    this._run = null; // the burn: { anim, pts: [[value, ms], ...] }, straight lines between the points
    this.progress = 0;
    this._keys();
  }

  /** The player's own keys in the tips. */
  _keys() {
    for (const b of this.el.querySelectorAll('[data-k]')) {
      const label = KEY_BINDINGS[b.dataset.k] && glyph(b.dataset.k).querySelector('.g-kb')?.textContent;
      if (label && label !== b.textContent) b.textContent = label;
    }
  }

  /** th / en status strings are accepted for the contract but never shown. */
  show(progress = 0) {
    if (!this.el || !this.el.childElementCount) this._build();
    if (!this.el) return;
    this.el.hidden = false;
    this.el.classList.remove('is-leaving');
    this.set(progress);
    this.ui._refreshXhair?.();
  }

  /** What the compositor shows right now (the page's own clock lags after a blocked stretch). */
  _shown() {
    const since = (a) => (a?.startTime == null ? 0 : performance.now() - a.startTime);
    const r = this._run;
    if (!r) {
      // still the animation of index.html: 0 to 4.5 % of the stick in 40 s
      const t = since(this.parts.tip.getAnimations?.()[0]);
      return ((0.045 / BURNT) * Math.min(t, 40000)) / 40000;
    }
    return at(r.pts, since(r.anim), 1, 0);
  }

  set(progress) {
    const p = Math.max(this.progress, clamp01(Number(progress) || 0)); // it never goes back
    if (this._run && p - this.progress < 0.003 && p < 1) return;
    this.progress = p;
    this.stick.setAttribute('aria-valuenow', Math.round(p * 100));
    const from = this._shown();
    const to = Math.max(from, p);
    const ms = Math.max(600, Math.min(2600, (to - from) * 8000));
    const creep = Math.max(0, Math.min(0.985 - to, 0.1, (1 - to) * 0.6));
    this._burn([[from, 0], [to, ms], ...CREEP.map(([k, t]) => [to + creep * k, ms + t])]);
  }

  /** Burn along the points and bring in the ghosts on the way. */
  _burn(pts) {
    const [from] = pts[0];
    const [end, total] = pts[pts.length - 1];
    const kf = (f) => pts.map(([v, t]) => ({ offset: t / total, ...f(v) }));
    const x = (k) => (v) => ({ transform: `translateX(calc(var(--w) * ${(v * BURNT * k).toFixed(6)}))` });
    const { clip, rod, tip, dark } = this.parts;
    // two animations of one property on one element are never composited: the old ones go first
    if (this._anims) this._anims.forEach((a) => a.cancel());
    else for (const e of [tip, clip, rod]) e.style.animation = 'none'; // (index.html's own slow start)
    const o = { duration: total };
    this._anims = [run(tip, kf(x(1)), o), run(clip, kf(x(1)), o), run(rod, kf(x(-1)), o), run(dark, kf((v) => ({ opacity: v * DARK })), o)];
    for (const a of this._anims) a.startTime = this._anims[0].startTime; // the stick and the window over it move as one
    this._run = { anim: this._anims[0], pts };
    const now = performance.now();
    let last = -Infinity;
    for (const g of this.ghosts) {
      if (g.due > now) {
        // not here yet: when does the ember get to it, at this pace?
        g.anims?.forEach((a) => a.cancel());
        g.anims = null;
        g.due = Infinity;
        if (g.at <= end) {
          g.due = Math.max(now + (g.at <= from ? 0 : at(pts, g.at, 0, 1)), last + APART_MS);
          this._appear(g, g.due - now, SOAK_MS);
        }
      }
      last = g.due;
    }
  }

  /** The stain first, wide and wet, then the figure in it. */
  _appear(g, delay, ms) {
    const grow = reducedMotion() ? [{ opacity: 0 }, { opacity: 0.85, offset: 0.4 }, { opacity: 0.3 }]
      : [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 0.85, offset: 0.4 }, { opacity: 0.3, transform: 'scale(1.05)' }];
    g.anims = [
      run(g.wet, grow, { delay, duration: ms, easing: 'ease-out' }),
      run(g.dry, [{ opacity: 0 }, { opacity: 0, offset: 0.16 }, { opacity: 1 }], { delay, duration: ms, easing: 'ease-in-out' }),
    ];
  }

  /**
   * The ending, automatic: the ember goes out, the nearest ghost is there for a moment, black.
   * cue(name) fires on 'start' (the ember) and 'reach' (the ghost) so the game can add sound. It is a
   * timer beside fire-and-forget animations, so it always ends, after END_MS.
   */
  async playIntro(cue = () => {}) {
    if (!this.el || this.el.hidden) return;
    const safeCue = (n) => {
      try {
        cue(n);
      } catch (e) {
        /* sound is optional */
      }
    };
    safeCue('start');
    try {
      this._ending();
    } catch (e) {
      console.warn('[loading] ending', e);
    }
    await sleep(180);
    safeCue('reach');
    await sleep(END_MS - 180);
  }

  _ending() {
    const calm = reducedMotion() || !!settings.get('reduceFlashes');
    const q = (s) => this.el.querySelector(s);
    this._burn([[this._shown(), 0], [1, 260]]);
    this.progress = 1;
    const fade = (el, frames, delay, duration, easing = 'ease-in-out') => run(el, frames, { delay, duration, easing });
    fade(this.parts.tip, [{ opacity: 1 }, { opacity: 0 }], 120, 260);
    fade(q('.ld-hud'), [{ opacity: 1 }, { opacity: 0 }], 200, 360);
    fade(q('.ld-night'), [{ opacity: 0 }, { opacity: 0.94 }], 60, 420);
    const g = this.ghosts[this.ghosts.length - 1];
    if (!(g.due + SOAK_MS * 0.7 < performance.now())) {
      // loading was quick: she is let in now
      g.anims?.forEach((a) => a.cancel());
      g.anims = [fade(g.dry, [{ opacity: 0 }, { opacity: 1 }], 0, 420)];
      g.due = 0;
    }
    if (!calm) fade(g.dry, [{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }], 0, END_MS, 'cubic-bezier(0.5, 0, 0.9, 0.6)');
    fade(q('.ld-black'), [{ opacity: 0 }, { opacity: 1 }], END_MS - 380, 330);
  }

  /** Kept for the old call site: there is no gate, it just plays the ending. */
  waitForStart(cue) {
    return this.playIntro(cue);
  }

  async hide() {
    const el = this.el;
    if (!el || el.hidden) return;
    el.classList.add('is-leaving');
    await sleep(620);
    if (!el.classList.contains('is-leaving')) return; // shown again meanwhile
    el.hidden = true;
    el.classList.remove('is-leaving');
    el.replaceChildren(); // the pictures and their layers are not needed any more
    this.ghosts = [];
    this._anims = this._run = null;
    this.ui._refreshXhair?.();
  }
}
