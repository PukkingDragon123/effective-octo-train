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
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP, password: code, identity: 'none' }, code);
  const wire = room.makeAction('m');
  const c = {
    send: (text, id) => void wire.send(text, id ? { target: id } : undefined).catch(() => {}),
    close: () => void Promise.resolve(room.leave()).catch(() => {}),
  };
  room.onPeerJoin(({ peerId }) => c.onJoin?.(peerId));
  room.onPeerLeave(({ peerId }) => c.onLeave?.(peerId));
  wire.onMessage((data, { peerId }) => c.onText?.(data, peerId));
  return c;
}

async function local(code) {
  const ch = new BroadcastChannel(`${APP}/${code}`);
  const me = makeCode() + makeCode();
  const post = (k, to, d) => ch.postMessage({ k, me, to, d });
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
 *   onLost()             the partner left, or has been silent for 9 s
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
    const kind = new URLSearchParams(location.search).get('coop') === 'local' ? local : p2p;
    const c = await kind(this.code);
    if (this.closed) return void c.close();
    this._c = c;
    c.onJoin = (id) => this.onJoin?.(id);
    c.onLeave = (id) => id === this.partner && this._lost();
    c.onText = (raw, id) => {
      if (this._limits.size > 20) this._limits.clear();
      if (!this._limits.has(id)) this._limits.set(id, rateLimit());
      if (!this._limits.get(id)()) return;
      const m = readMessage(raw, !this.isHost);
      if (!m) return;
      if (id === this.partner) {
        this._heard = performance.now();
        if (m.t === 'here') return;
        if (m.t === 'bye') return this._lost(true);
      }
      this.onMessage?.(m, id);
    };
    this._beat = setInterval(() => {
      if (!this.partner) return;
      this.send({ t: 'here' });
      if (performance.now() - this._heard > SILENT_MS) this._lost();
    }, 1000);
  }

  setPartner(id) {
    this.partner = id;
    this._heard = performance.now();
  }
  _lost(said = false) {
    this.partner = null;
    this.onLost?.(said);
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
