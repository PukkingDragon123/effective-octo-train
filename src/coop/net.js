// The link between the two computers. One interface, two carriers:
//   p2p    WebRTC data channel through trystero (MIT); public relays only introduce the two sides, and what
//          they carry is encrypted with the room code
//   local  BroadcastChannel between two tabs of one browser (?coop=local), for tests
// carrier(code) -> Promise<{ send(text, id?), close(), onJoin(id), onLeave(id), onText(text, id) }>
import { readMessage, rateLimit } from './protocol.js';

const APP = 'lon-yan-plai-thang/kakhu/1';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes (0 O, 1 I L)
export const CODE_LENGTH = 6;
const SILENT_MS = 9000;

export function makeCode() {
  const pick = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
  return Array.from(pick, (n) => ALPHABET[n % ALPHABET.length]).join('');
}
/** Keep what can be part of a code (typed or pasted). */
export const cleanCode = (s) => [...String(s).slice(0, 40).toUpperCase()].filter((c) => ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH);

async function p2p(code) {
  const { joinRoom, getRelaySockets } = await import('trystero');
  const room = joinRoom({ appId: APP, password: code, identity: 'none', relayConfig: { redundancy: 9 } }, code); // (some of the relays are always down)
  const wire = room.makeAction('m');
  const c = {
    send: (text, id) => void wire.send(text, id ? { target: id } : undefined).catch(() => {}),
    close: () => void Promise.resolve(room.leave()).catch(() => {}),
  };
  room.onPeerJoin(({ peerId }) => c.onJoin?.(peerId));
  room.onPeerLeave(({ peerId }) => c.onLeave?.(peerId));
  wire.onMessage((data, { peerId }) => c.onText?.(data, peerId));
  // nobody introduces the two when not one of the relays answers
  let deaf = 0;
  const look = setInterval(() => {
    deaf = Object.values(getRelaySockets()).some((s) => s?.readyState === 1) ? 0 : deaf + 1;
    if (deaf < 6) return;
    clearInterval(look);
    c.onOffline?.();
  }, 2000);
  const close = c.close;
  c.close = () => (clearInterval(look), close());
  return c;
}

async function local(code) {
  const ch = new BroadcastChannel(`${APP}/${code}`);
  const me = makeCode() + makeCode();
  // &lag=120,60: a bad line, 120 ms and up to 60 more (in order, as the real channel)
  const [lag, jitter] = (new URLSearchParams(location.search).get('lag') || '0').split(',').map(Number);
  let free = 0;
  const post = (k, to, d) => {
    const m = { k, me, to, d };
    if (!lag) return ch.postMessage(m);
    free = Math.max(free, performance.now() + lag + Math.random() * (jitter || 0));
    setTimeout(() => { try { ch.postMessage(m); } catch { /* closed */ } }, free - performance.now());
  };
  const c = {
    send: (text, id) => post('m', id, text),
    close: () => {
      post('bye');
      window.removeEventListener('pagehide', gone);
      ch.close();
    },
  };
  const gone = () => post('bye');
  window.addEventListener('pagehide', gone);
  ch.onmessage = ({ data: m }) => {
    if (!m || (m.to && m.to !== me)) return;
    if (m.k === 'hi') {
      post('yo', m.me);
      c.onJoin?.(m.me);
    } else if (m.k === 'yo') c.onJoin?.(m.me);
    else if (m.k === 'bye') c.onLeave?.(m.me);
    else if (m.k === 'm') c.onText?.(m.d, m.me);
  };
  setTimeout(() => post('hi'));
  return c;
}

/**
 * One side of the pair. After open(): send(msg) to the partner, and
 *   onMessage(msg, id)   a clean message (protocol.js); from anybody in the room until `partner` is set
 *   onJoin(id)           somebody new is in the room
 *   onLeave(id)          somebody who is not the partner has left the room
 *   onLost(how)          'bye' the partner has gone · 'left' the line is cut · 'silent' for 9 s
 *   onOffline()          no way to the internet, as far as one can see
 */
export class Link {
  constructor(code, isHost) {
    this.code = code;
    this.isHost = isHost;
    this.partner = null;
    this._limits = new Map();
    this._heard = 0;
  }

  async open() {
    if (!navigator.onLine && !/coop=local/.test(location.search)) throw new Error('offline');
    const kind = new URLSearchParams(location.search).get('coop') === 'local' ? local : p2p;
    const c = await kind(this.code);
    if (this.closed) return void c.close();
    this._c = c;
    c.onJoin = (id) => this.onJoin?.(id);
    c.onOffline = () => !this.partner && this.onOffline?.();
    c.onLeave = (id) => (id === this.partner ? this._lost('left') : this.onLeave?.(id));
    c.onText = (raw, id) => {
      if (this._limits.size > 20) this._limits.clear();
      if (!this._limits.has(id)) this._limits.set(id, rateLimit());
      if (!this._limits.get(id)()) return;
      const m = readMessage(raw, !this.isHost);
      if (!m) return;
      if (id === this.partner) {
        this._heard = performance.now();
        if (m.t === 'here') return;
        if (m.t === 'bye') return this._lost('bye');
      }
      this.onMessage?.(m, id);
    };
    let beat = performance.now();
    this._beat = setInterval(() => {
      const now = performance.now();
      if (now - beat > 3000) this._heard = Math.max(this._heard, now - SILENT_MS / 2); // (this computer was busy itself: what he said still waits to be read)
      beat = now;
      if (!this.partner) return;
      this.send({ t: 'here' });
      if (now - this._heard > SILENT_MS) this._lost('silent');
    }, 1000);
  }

  setPartner(id) {
    this.partner = id;
    this._heard = performance.now();
  }
  _lost(how) {
    this.partner = null;
    this.onLost?.(how);
  }
  send(msg, id = this.partner) {
    if (id && !this.closed) this._c?.send(JSON.stringify(msg), id);
  }
  close() {
    if (this.closed) return;
    this.send({ t: 'bye' });
    this.closed = true;
    clearInterval(this._beat);
    this.partner = null;
    // (a moment for the goodbye to go out)
    if (this._c) setTimeout(() => this._c.close(), 250);
  }
}
