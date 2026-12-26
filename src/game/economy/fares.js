// Who pays with what (clues.payment in data/rides decides the kind of money; the amounts are settled here).
//   fareFor(ride data, meter fare or null) -> { how: 'hand'|'seat'|'none', amount, notes: [...], coins: {...}, ghost, look }
import { Purse } from './purse.js';

const round5 = (n) => Math.max(35, Math.round(n / 5) * 5);
const N = (v, o = {}) => ({ v, ...o });

export const FARES = {
  // a market aunt's purse: coins only
  sri: (m) => { const a = round5(m), tens = Math.floor(a / 10); return { coins: { 10: tens, 5: (a - tens * 10) / 5, 1: 0 }, amount: a }; },
  // the price they agreed on, whatever the meter says
  chuen: () => ({ notes: [N(20, { crumple: 0.8 })], amount: 20 }),
  womanWhite: () => ({ notes: [N(100, { wet: 1, crumple: 0.25, ghost: 'bloody' })], amount: 100 }),
  kaew: () => ({ notes: [N(100, { crumple: 0.3, ghost: 'slip' })], amount: 0 }),
  // one crushed hundred; he does not wait for change
  piak: (m) => ({ notes: [N(100, { crumple: 1 }), ...Purse.make(Math.max(0, m - 100)).notes], coins: Purse.make(Math.max(0, m - 100)).coins, amount: Math.max(100, Math.round(m)) }),
  boyM: () => ({ notes: [N(20, { crumple: 0.2, ghost: 'leaf' })], amount: 10 }),
  soldier: () => ({ salung: 2, amount: 0 }),
  nuan: () => ({ notes: [N(20, { ghost: 'leaf', wet: 0.4 })], amount: 0 }),
  saman: () => ({ notes: [N(100, { crumple: 0.35, ghost: 'joss' })], amount: 100 }),
  // a fifty and a ten, warm from his pocket; the rest in coins
  sombat: (m) => { const a = Math.max(60, round5(m)), c = Purse.make(a - 50); return { notes: [N(50, { crumple: 0.15 }), ...c.notes], coins: c.coins, amount: a }; },
  // counted into the palm one by one
  bua: (m) => { const a = Math.max(35, Math.round(m)); return { coins: { 10: 0, 5: Math.floor((a - 5) / 5), 1: a - 5 * Math.floor((a - 5) / 5) }, amount: a }; },
};
/** who lays it on the seat and is gone */
const GONE = new Set(['ghost']);

export function fareFor(data, meter = null) {
  const pay = data?.clues?.payment || { type: 'none' };
  if (pay.type === 'none' || pay.type === 'garland' || !FARES[data.id]) return { how: 'none', amount: 0, notes: [], coins: {}, note: pay.note || null };
  const story = pay.amountTHB || 35;
  const f = FARES[data.id](meter ?? story);
  return { notes: [], coins: {}, salung: 0, ...f, how: GONE.has(data.identity) ? 'seat' : 'hand', note: pay.note || null };
}
