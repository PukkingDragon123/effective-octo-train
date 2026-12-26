// What is in Ton's wallet: every note and coin is a thing of its own (no counter). Pure data, saved as plain JSON.
//   note { v: face value, id, crumple, wet, src: rideId, ghost: null | 'joss' | 'leaf' | 'bloody' | 'slip', seen: 0.. }
export const VALUES = [1000, 500, 100, 50, 20];
export const COINS = [10, 5, 1];
const START = { notes: [{ v: 100 }, { v: 50 }, { v: 20 }, { v: 20 }, { v: 20 }], coins: { 10: 2, 5: 3, 1: 6 } };

export class Purse {
  constructor(d) {
    this.next = 1;
    this.load(d);
  }
  load(d) {
    this.notes = [];
    this.coins = { 10: 0, 5: 0, 1: 0 };
    const s = d && Array.isArray(d.notes) ? d : START;
    for (const n of s.notes) if (VALUES.includes(n?.v)) this.add(n);
    for (const c of COINS) this.coins[c] = Math.max(0, Math.min(999, Math.floor(s.coins?.[c]) || 0));
    this.debt = Math.max(0, Math.floor(d?.debt) || 0);
  }
  toJSON() {
    return { notes: this.notes.map((n) => ({ ...n })), coins: { ...this.coins }, debt: this.debt };
  }
  add(n) {
    const o = { crumple: 0, wet: 0, src: null, ghost: null, seen: 0, ...n, id: this.next++ };
    this.notes.push(o);
    return o;
  }
  remove(n) {
    const i = this.notes.indexOf(n);
    if (i >= 0) this.notes.splice(i, 1);
  }
  get cursed() {
    return this.notes.filter((n) => n.ghost);
  }
  /** real money only */
  get clean() {
    return this.notes.reduce((s, n) => s + (n.ghost ? 0 : n.v), 0) + COINS.reduce((s, c) => s + c * this.coins[c], 0);
  }
  /** Break an amount into notes and coins. */
  static make(amount) {
    const notes = [], coins = { 10: 0, 5: 0, 1: 0 };
    let left = Math.max(0, Math.round(amount));
    for (const v of VALUES) while (left >= v) { notes.push({ v }); left -= v; }
    for (const c of COINS) { coins[c] = Math.floor(left / c); left -= coins[c] * c; }
    return { notes, coins };
  }
  give({ notes = [], coins = {} }) {
    for (const c of COINS) this.coins[c] += coins[c] || 0;
    return notes.map((n) => this.add(n));
  }
  /** Pay with real money: small things first, change comes back. -> { notes, coins, change } or null when it is not enough. */
  take(amount) {
    amount = Math.max(0, Math.round(amount));
    if (this.clean < amount) return null;
    const used = { notes: [], coins: { 10: 0, 5: 0, 1: 0 } };
    let left = amount;
    for (const n of this.notes.filter((x) => !x.ghost).sort((a, b) => b.v - a.v)) if (n.v <= left) { used.notes.push(n); left -= n.v; }
    for (const c of COINS) { const k = Math.min(this.coins[c], Math.floor(left / c)); used.coins[c] = k; left -= k * c; }
    let change = null;
    if (left > 0) { // the smallest note that covers it, and change
      const n = this.notes.filter((x) => !x.ghost && !used.notes.includes(x) && x.v >= left).sort((a, b) => a.v - b.v)[0];
      if (n) { used.notes.push(n); change = Purse.make(n.v - left); }
      else { // only coins too big for the rest
        const c = [1, 5, 10].find((q) => this.coins[q] - used.coins[q] > 0 && q >= left);
        used.coins[c]++;
        change = Purse.make(c - left);
      }
    }
    for (const n of used.notes) this.remove(n);
    for (const c of COINS) this.coins[c] -= used.coins[c];
    if (change) this.give(change);
    return { ...used, change };
  }
}
