// What the two do at the same moment, and what only one of them may know (docs/COOP.md, step 2):
//   both    each holds a key of his own; one's ring is large (the game's own prompt), the partner's small beside it
//   pick    each chooses unseen, then both choices are shown
//   whisper a block of lines for one of the two
// The driver's game counts (HostTogether), the friend's shows and answers (GuestTogether).
import { g } from '../game/context.js';
import { until, wait } from '../game/util.js';
import { h } from '../ui/dom.js';
import { ensureQTE } from '../game/systems/QTE.js';
import { input } from '../core/Input.js';
import { clamp, damp } from '../core/math.js';
import { BLOCKS, BOTHS, PICKS } from './protocol.js';

const NAME = { driver: 'ต้น', friend: 'นัท' };
const fill = (p, held, dt, hold) => clamp(p + (held ? dt / hold : -dt / (hold * 0.7)), 0, 1);
const other = (me) => (me === 'driver' ? 'friend' : 'driver');
const nameOf = (table, x) => (typeof x === 'string' ? x : Object.keys(table).find((k) => table[k] === x) || x?.id);

/** Both bodies do what their key is for (BOTHS[..].driver.do / friend.do), on both screens. */
function bodies(S, spec, driver, friend) {
  const D = S.driverBody, F = S.friendBody;
  if (spec.driver.do) D.work.keep(spec.driver.do, driver, F);
  if (spec.friend.do) F.work.keep(spec.friend.do, friend, D);
}

const NS = 'http://www.w3.org/2000/svg', R = 30, C = 2 * Math.PI * R;
function smallRing(name) {
  const svg = document.createElementNS(NS, 'svg'), arc = document.createElementNS(NS, 'circle'), track = arc.cloneNode();
  svg.setAttribute('viewBox', '0 0 80 80');
  svg.setAttribute('class', 'dlb-qte__ring');
  for (const c of [track, arc]) for (const [k, v] of Object.entries({ cx: 40, cy: 40, r: R })) c.setAttribute(k, v);
  track.setAttribute('class', 'dlb-qte__track');
  arc.setAttribute('class', 'dlb-qte__arc');
  arc.setAttribute('transform', 'rotate(-90 40 40)');
  arc.setAttribute('stroke-dasharray', `${C} ${C}`);
  arc.style.strokeWidth = track.style.strokeWidth = 4;
  svg.append(track, arc);
  const el = h('div', { style: 'position:absolute;left:calc(50% + 64px);top:50%;width:34px;height:34px;transform:translateY(-50%)' }, svg,
    h('span', { attrs: { lang: 'th' }, style: 'position:absolute;left:calc(100% + 9px);top:50%;transform:translateY(-50%);font:500 clamp(15px,1.05vw,18px)/1.4 var(--f-body);color:var(--t1);text-shadow:var(--edge)' }, name));
  return { el, set: (p) => arc.setAttribute('stroke-dashoffset', String(C * (1 - p))) };
}

/** One player's half of a shared moment: { down, p } are his, set `other` for the partner's ring, end(ok) closes it. */
class HoldPrompt {
  constructor(me, spec) {
    this.p = this.other = this._shown = 0;
    this.down = false;
    this.over = undefined;
    const s = spec[me], q = ensureQTE(), gas = s.action === 'throttle', drive = gas || s.action === 'brake'; // (the pedals keep working)
    this.done = q.run({
      kind: 'hold', action: gas ? 'forward' : s.action, hold: 1e9, time: 1e9, drain: 0, dread: spec.dread ?? 0.5, consume: !drive,
      fail: () => this.over === false,
      onTick: (st, dt) => {
        this.down = st.held || (gas && input.axis.throttle > 0.5);
        this.p = fill(this.p, this.down, dt, spec.hold);
        this._shown = damp(this._shown, this.other, 14, dt);
        this.small.set(this._shown);
        st.progress = this.over ? 2 : Math.min(0.9999, this.p);
      },
    });
    this.small = smallRing(NAME[other(me)]);
    this.say = h('div', { attrs: { lang: 'th' }, style: 'position:absolute;left:50%;top:calc(100% + 10px);transform:translateX(-50%);white-space:nowrap;font:500 clamp(17px,1.25vw,22px)/1.5 var(--f-body);color:var(--bone-hi);text-shadow:var(--edge)' }, s.th || '');
    q.ui.el.append(this.small.el, this.say);
    this.done.then(() => {
      this.down = false;
      setTimeout(() => (this.small.el.remove(), this.say.remove()), 420);
    });
  }
  end(ok) {
    this.over = !!ok;
  }
  /** Take it away without a result (the partner is gone). */
  cancel() {
    if (this.over === undefined) g.qte.cancel();
  }
}

/** The choice itself. Resolves a key, or null when nothing was chosen in time. */
const ask = (spec) => g.ui.choice({ th: spec.th, options: spec.options, timeout: spec.secs, defaultKey: '' }).then((k) => k || null);

/** Both choices side by side, for a moment. */
function reveal(spec, me, picks) {
  const of = (who) => spec.options.find((o) => o.key === picks[who])?.th || 'ไม่ได้เลือก';
  const col = (who) => h('div', { class: 'dlb-choice__opt is-focus', style: 'box-shadow:none' },
    h('span', { attrs: { lang: 'th' }, style: 'font-size:clamp(15px,1.05vw,18px);color:var(--t2)' }, who === me ? 'คุณเลือก' : NAME[who] + 'เลือก'),
    h('span', { class: 'th', attrs: { lang: 'th' } }, of(who)));
  const el = h('div', { class: 'dlb-choice' }, h('div', { class: 'dlb-choice__row' }, col(me), h('span', { class: 'dlb-choice__sep' }), col(other(me))));
  g.ui.layer.appendChild(el);
  void el.offsetWidth;
  el.classList.add('is-in');
  setTimeout(() => {
    el.classList.remove('is-in');
    setTimeout(() => el.remove(), 700);
  }, 3600);
}
const key = (spec, i) => spec.options[i]?.key ?? null;
const index = (spec, k) => spec.options.findIndex((o) => o.key === k);

// ---------------------------------------------------------------------------------------------- the driver's game
export class HostTogether {
  constructor(host) {
    this.s = host;
    this.n = 0;
    this.now = null; // the shared moment that is running
  }
  _send(m) {
    this.s.link.send(m);
  }

  async both(which) {
    const id = nameOf(BOTHS, which), spec = BOTHS[id], S = this.s;
    if (!spec) return console.warn('[coop] both: unknown', which), { ok: false, driver: false, friend: false };
    const B = (this.now = { kind: 'both', n: ++this.n, id, on: false, p: 0, t: 0 });
    this._send({ t: 'both', n: B.n, k: id });
    const P = (B.prompt = new HoldPrompt('driver', spec));
    let ok = false, said = 0;
    await until((dt) => {
      if (!S.active || this.now !== B) return true;
      B.t += dt;
      B.held = P.down;
      if (S.alone) B.on = B.t > 0.8 && (P.down || B.t > spec.time * 0.6);
      B.p = P.other = fill(B.p, B.on, dt, spec.hold);
      if ((said -= dt) <= 0) {
        said = 0.12;
        this._send({ t: 'rings', n: B.n, d: P.p, f: B.p, a: P.down });
      }
      bodies(S, spec, P.down, B.on);
      ok = P.p >= 1 && B.p >= 1;
      return ok || B.t > spec.time;
    });
    P.end(ok);
    if (S.active) bodies(S, spec, false, false);
    this._send({ t: 'over', n: B.n, ok });
    if (this.now === B) this.now = null;
    return { ok, driver: P.p >= 1, friend: B.p >= 1 };
  }

  async pick(which) {
    const id = nameOf(PICKS, which), spec = PICKS[id], S = this.s;
    if (!spec) return console.warn('[coop] pick: unknown', which), { driver: null, friend: null };
    const B = (this.now = { kind: 'pick', n: ++this.n, id, driver: undefined, friend: undefined, t: 0 });
    this._send({ t: 'choose', n: B.n, k: id });
    ask(spec).then((k) => (B.driver = k));
    const lazy = 3 + Math.random() * 5;
    await until((dt) => {
      B.t += dt;
      if (S.alone && B.friend === undefined && B.t > lazy) B.friend = key(spec, Math.floor(Math.random() * spec.options.length));
      return !S.active || (B.driver !== undefined && B.friend !== undefined) || B.t > spec.secs + 5;
    });
    const picks = { driver: B.driver ?? null, friend: B.friend ?? null };
    if (this.now === B) this.now = null;
    if (!S.active) return picks;
    this._send({ t: 'chosen', n: B.n, d: index(spec, picks.driver), f: index(spec, picks.friend) });
    reveal(spec, 'driver', picks);
    await wait(3.4);
    return picks;
  }

  /** A block for one of the two. The other neither hears nor sees anything. */
  async whisper(to, name) {
    const block = BLOCKS[name], S = this.s;
    if (!block) return console.warn('[coop] whisper: unknown', name);
    if (to === 'driver') {
      for (const l of block) S.mine.add(l);
      return void (await g.dialogue.play(block, { again: true }));
    }
    if (S.alone) return;
    const W = (this.told = { n: ++this.n, done: false }), secs = block.reduce((s, l) => s + 9 + (l.th || '').length * 0.14 + (l.pause || 0), 0);
    this._send({ t: 'whisper', n: W.n, k: name });
    await until(() => !S.active || W.done || S.alone, secs);
  }

  /** The friend is (back) in his seat: what is running now, once more. */
  resume() {
    const B = this.now;
    if (!B) return;
    B.on = false;
    if (B.kind === 'both') this._send({ t: 'both', n: B.n, k: B.id });
    else if (B.friend === undefined) this._send({ t: 'choose', n: B.n, k: B.id });
  }
  hear(m) {
    const B = this.now;
    if (m.t === 'done') {
      if (this.told?.n === m.n) this.told.done = true;
    } else if (!B || B.n !== m.n) return;
    else if (m.t === 'held' && B.kind === 'both') B.on = m.on;
    else if (m.t === 'chose' && B.kind === 'pick' && B.friend === undefined) B.friend = key(PICKS[B.id], m.i);
  }
}

// ---------------------------------------------------------------------------------------------- the friend's game
export class GuestTogether {
  constructor(guest) {
    this.s = guest;
    this.now = null;
    guest.onFrame(() => this._tell(), 61);
  }
  _tell() {
    const B = this.now, t = performance.now();
    if (B?.kind !== 'both') return;
    bodies(this.s, B.spec, B.a, B.prompt.down);
    if (B.prompt.down === B.was && t - B.at < 350) return;
    B.was = B.prompt.down;
    B.at = t;
    this.s.link.send({ t: 'held', n: B.n, on: B.was });
  }
  /** The link is gone, or the driver says something new: nothing old stays on the screen. */
  clear() {
    const B = this.now;
    this.now = null;
    if (B?.kind === 'both') bodies(this.s, B.spec, false, false), B.prompt.cancel();
    else if (B) g.ui.choiceUI.active?.cancel();
  }
  hear(m) {
    const S = this.s, B = this.now;
    switch (m.t) {
      case 'both': {
        if (B?.n === m.n) return;
        this.clear();
        this.now = { kind: 'both', n: m.n, at: -1e9, a: false, spec: BOTHS[m.k], prompt: new HoldPrompt('friend', BOTHS[m.k]) };
        return;
      }
      case 'rings':
        if (B?.kind === 'both' && B.n === m.n) [B.prompt.other, B.a] = [m.d, m.a];
        return;
      case 'over':
        if (B?.kind !== 'both' || B.n !== m.n) return;
        B.prompt.end(m.ok);
        bodies(S, B.spec, false, false);
        this.now = null;
        return;
      case 'choose': {
        if (B?.n === m.n) return;
        this.clear();
        const N = (this.now = { kind: 'pick', n: m.n, k: m.k }), spec = PICKS[m.k];
        ask(spec).then((k) => this.now === N && S.active && S.link.send({ t: 'chose', n: N.n, i: index(spec, k) }));
        return;
      }
      case 'chosen': {
        if (B?.kind !== 'pick' || B.n !== m.n) return;
        this.now = null;
        g.ui.choiceUI.active?.cancel();
        const spec = PICKS[B.k];
        reveal(spec, 'friend', { driver: key(spec, m.d), friend: key(spec, m.f) });
        return;
      }
      case 'whisper':
        return void g.dialogue.play(BLOCKS[m.k], { again: true }).then(() => S.active && S.link.send({ t: 'done', n: m.n }));
      default:
    }
  }
}
