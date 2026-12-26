// Money in the game: g.economy (installs itself on the first game state, like systems/Pray.js).
//   takeFare(ride, { how: 'hand' | 'seat' })       the passenger pays (game/fork/Fork.js)
//   garageVisit({ alive })                          Ah Kong's shop between two rides (states/ShiftState.js)
//   pay(amount, { reason, credit, at, to, quick }) -> { ok, paid, owed, short, refused }   never throws, at most 10 s
//   canPay(amount) (real money only) · owes(reason) · busy
// Saved in g.save.economy (plain JSON); a save without it starts with the wallet of any other night.
import { g } from '../context.js';
import { wait } from '../util.js';
import { bus } from '../../core/Events.js';
import { input, KEY_BINDINGS } from '../../core/Input.js';
import { difficulty, protectedPhase } from '../systems/Fairness.js';
import { Purse } from './purse.js';
import { fareFor } from './fares.js';
import { Hand } from './Hand.js';
import { Shop } from './Shop.js';
import { MONEY, SHOP, ROAD } from './lines.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const VERSION = 1;
const SHRINES = ['shrineApproach', 'spiritCluster1', 'spurShrine', 'shrineMaRuay', 'forestTemple', 'abandonedBuddha']; // where a thing can be given back

export class Economy {
  constructor() {
    this.hand = new Hand(this);
    this.shop = new Shop(this);
    this.metered = false;
    this.nextOdd = 0;
    this._load();
    bus.on('taxi:control', (e) => { if (e?.control === 'meter' && e.value) this.metered = true; });
    bus.on('ride:start', ({ index } = {}) => this._rideStart(index));
    bus.on('player:pray', () => this._pray());
  }

  // ---------------------------------------------------------------- saving
  _load() {
    this._save = g.save;
    const d = g.save?.economy && typeof g.save.economy === 'object' ? g.save.economy : {};
    this.purse = new Purse(d.purse);
    this.paid = Array.isArray(d.paid) ? d.paid.filter((x) => typeof x === 'string') : [];
    this.spare = d.spare !== false; // the full can in the boot, once a night
    this.tab = d.tab && typeof d.tab === 'object' ? { ...d.tab } : {}; // what the debt is for
    this.salung = Math.max(0, d.salung | 0);
    this.odd = d.odd | 0; // how far the cursed money has got
    if (d.machine) this.machine?.load(d.machine);
    else this.machine?.reset();
  }
  store() {
    if (!g.save || g.save !== this._save) return;
    g.save.economy = { v: VERSION, purse: this.purse.toJSON(), paid: this.paid, spare: this.spare, tab: this.tab, salung: this.salung, odd: this.odd, machine: this.machine?.toJSON() };
    try {
      g.persist?.();
    } catch (e) {
      /* the next checkpoint writes it */
    }
  }
  get machine() {
    return g.taxi?.machine;
  }
  _rideStart(index) {
    this.metered = !!g.taxi?.state.meterOn;
    // the night begins again: the money of the last one is gone, but not the money that is not money
    if (index === 0 && this.paid.length > 1) {
      const cursed = this.purse.cursed.map((n) => ({ ...n }));
      this.purse = new Purse();
      for (const n of cursed) this.purse.add(n);
      this.paid = [];
      this.tab = {};
      this.spare = true;
      this.machine?.reset();
    }
    this.store();
  }

  // ---------------------------------------------------------------- talk
  think(lines) {
    if (!lines || g.dialogue?.busy) return Promise.resolve();
    return Promise.race([g.dialogue.play(lines), wait(7)]).catch(() => {});
  }
  kong(lines) {
    if (!lines) return Promise.resolve();
    return Promise.race([g.dialogue.play(lines), wait(12)]).catch(() => {});
  }

  // ---------------------------------------------------------------- fares
  async takeFare(ride, { how } = {}) {
    const data = ride?.data;
    if (!data || this.paid.includes(data.id)) return;
    const meter = this.metered ? Math.round(g.taxi?.controls?.trueFare || 35) : null;
    const plan = fareFor(data, meter);
    if (plan.how === 'none' ? how !== 'seat' : plan.how !== how) return;
    this.paid.push(data.id); // (first: a second try at the fork is not a second fare)
    const given = this.purse.give({ notes: plan.notes.map((n) => ({ ...n, src: data.id })), coins: plan.coins });
    this.salung += plan.salung || 0;
    this.store();
    if (plan.how === 'none') {
      if (plan.note) await this.think([{ who: 'player', th: plan.note.th, en: plan.note.en, tone: 'thought' }]);
      return;
    }
    const p = ride.passenger;
    const from = (how === 'hand' && (p?.humanoid?.bones?.handR || p?.humanoid?.root)) || g.taxi.seats?.[p?.seatId] || g.taxi.root;
    await this.hand.receive(plan, given, from, plan.note);
    this._hint();
  }

  /** the key, once per save, after the first fare */
  _hint() {
    const f = g.save?.flags;
    if (!f || f['k.hint.wallet']) return;
    f['k.hint.wallet'] = true;
    g.ui?.hint?.({ th: 'ดูเงินในกระเป๋า', en: 'Look at your money', keys: ['wallet'], duration: 4.5, tutorial: true, force: true });
  }

  // ---------------------------------------------------------------- paying
  get busy() {
    return this.hand.scene;
  }
  canPay(amount) {
    return this.purse.clean >= Math.round(amount);
  }
  owes(reason) {
    return reason ? this.tab[reason] || 0 : this.purse.debt;
  }
  async pay(amount, { reason = 'shop', credit = false, at = null, quick = false } = {}) {
    amount = Math.max(0, Math.round(Number(amount) || 0));
    const res = { ok: true, paid: 0, owed: 0, short: 0, refused: false };
    try {
      if (!amount) return res;
      const clean = this.purse.clean;
      let part = amount;
      if (clean < amount) {
        res.short = amount - clean;
        res.refused = this.purse.cursed.reduce((s, n) => s + n.v, clean) >= amount;
        if (!credit) return { ...res, ok: false };
        part = clean;
        res.owed = res.short;
        this.purse.debt += res.owed;
        this.tab[reason] = (this.tab[reason] || 0) + res.owed;
      }
      const used = part ? this.purse.take(part) : null;
      res.paid = part;
      this.store();
      if (used) {
        const dest = at ? (at.isVector3 ? at.clone() : at.getWorldPosition(g.engine.camera.position.clone())) : null;
        if (quick) g.audio?.play?.('coins', { volume: 0.5 });
        else await Promise.race([this.hand.give(used, dest), wait(9.5)]);
      }
    } catch (e) {
      console.error('[economy] pay', e);
    }
    return res;
  }
  /** Pay back what is written in Ah Kong's book, as far as it goes. */
  async settle(at) {
    const n = Math.min(this.purse.debt, this.purse.clean);
    if (!n) return;
    this.purse.debt -= n;
    if (!this.purse.debt) this.tab = {};
    await this.pay(n, { at });
    await this.kong(this.purse.debt ? SHOP.debtPart : SHOP.debtPaid);
  }

  garageVisit(o) {
    return this.shop.visit(o);
  }

  // ---------------------------------------------------------------- money you should not have
  /** The wallet was opened: now and then there is one note more than there was. */
  opened() {
    if (!this.purse.cursed.length || this.odd < 2 || this._more) return;
    this._more = true;
    const src = this.purse.cursed[0];
    this.purse.add({ v: src.v, ghost: src.ghost, src: src.src, wet: 0.6, crumple: 0.2 });
    this.hand.refresh();
    this.store();
    setTimeout(() => this.hand.up && this.think(MONEY.oneMore), 1500);
  }
  /** he has seen what it is */
  told() {
    this.odd = Math.max(this.odd, 1);
  }
  _haunt(dt) {
    if (!this.purse.cursed.length || !g.fsm?.is('shift') || (g.ride?.index ?? 0) < 1 || g.ride?.phase !== 'riding') return;
    if (g.monster || g.dialogue?.busy || g.isDying?.() || protectedPhase() || g.engine.time < (g.calmUntil || 0) || this.busy) return;
    this.nextOdd ||= 45;
    this.nextOdd -= dt * Math.min(1.6, 0.7 + 0.3 * this.purse.cursed.length);
    if (this.nextOdd > 0) return;
    this.odd++;
    this.nextOdd = Math.max(45, 110 - this.odd * 8) * (1.25 - 0.35 * difficulty());
    g.audio?.play?.('whisper', { object: g.player?.root, volume: Math.min(0.55, 0.22 + this.odd * 0.05) });
    if (this.odd % 2 === 0) setTimeout(() => this.think(pick(MONEY.smell)), 1800);
    else this._chill = 3.5;
    if (this.odd % 4 === 0) this._more = false;
    this.store();
  }
  /** Returned at a shrine, or burnt. */
  banish(lines) {
    const n = this.purse.cursed.length;
    if (!n) return 0;
    for (const c of this.purse.cursed) this.purse.remove(c);
    this.odd = 0;
    this._more = false;
    this.nextOdd = 0;
    this.hand.refresh();
    this.store();
    if (lines) this.think(lines);
    return n;
  }
  _pray() {
    if (!this.purse.cursed.length) return;
    const p = (g.actions?.inTaxi ? g.taxi : g.player)?.root?.position, L = g.world?.landmarks || {};
    if (!p || !SHRINES.some((k) => L[k]?.pos?.distanceTo(p) < 16)) return;
    setTimeout(() => {
      if (g.isDying?.()) return;
      if (this.banish()) {
        g.audio?.play?.('wind_chime', { volume: 0.5 });
        wait(1.2).then(() => this.think(MONEY.atShrine));
      }
    }, 2800);
  }

  // ---------------------------------------------------------------- the frame
  tick(dt) {
    if (g.save !== this._save) this._load();
    const M = this.machine;
    if (M) {
      M.wear = !!g.fsm?.is('shift');
      M.events ||= (n, d) => this._machine(n, d || {});
    }
    // LB + X on the pad; N; the touch button
    const pad = input.gamepad, dn = (i) => !!pad?.buttons?.[i]?.pressed;
    const combo = dn(4) && !dn(5) && dn(2);
    if (combo) for (const a of ['leanLeft', 'amulet', 'gearUp', 'gearDown']) input.consume(a);
    const down = input.down('wallet') || combo;
    if (['garage', 'shift', 'tutorial'].includes(g.fsm?.currentName)) {
      if (down && !this._down) { this._held = 0; this.hand.press(); }
      if (down) { this._held += dt; if (this._held > 0.6 && this.hand.up && !this.hand.scene) this.hand.close(); }
    }
    this._down = down;
    if (this._chill > 0) { // the cabin lamp sinks for a moment, as if something stood in front of it
      this._chill -= dt;
      const im = g.taxi?.parts?.im?.meter;
      if (im) im.emissiveIntensity *= 0.35 + 0.65 * Math.abs(Math.sin(this._chill * 9));
    }
    this._haunt(dt);
    this.shop.tick(dt);
  }
  _machine(name, d) {
    if (!g.fsm?.is('shift')) return;
    if (name === 'lampOn') {
      const l = d.lamp === 'fuel' ? ROAD.low : d.lamp === 'oil' ? ROAD.oil : d.lamp === 'temp' ? ROAD.temp : null;
      if (l) this.think(l);
    } else if (name === 'sputter' && !this._sputtered) {
      this._sputtered = true;
      this.think(ROAD.sputter);
    } else if ((name === 'stall' || name === 'startFail') && d.why === 'fuel') this.shop.dry();
  }
}

let installed = false;
bus.on('game:state', ({ state } = {}) => {
  if (installed || !g.engine || !g.taxi || !['garage', 'tutorial', 'shift'].includes(state ?? g.fsm?.currentName)) return;
  installed = true;
  KEY_BINDINGS.wallet ||= ['KeyN'];
  try {
    g.economy = new Economy();
    g.engine.onUpdate((dt) => g.economy.tick(dt), 1);
  } catch (e) {
    g.economy = null; // the game goes on without a wallet
    console.error('[economy]', e);
  }
});
