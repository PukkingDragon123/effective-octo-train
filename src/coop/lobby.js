// The menu's "เล่นสองคน" screen: make a room (a six-letter code) or type a friend's code.
import { g } from '../game/context.js';
import { h, enter, leave } from '../ui/dom.js';
import { screen, menuItem, corners } from '../ui/common.js';
import { Link, makeCode, cleanCode, CODE_LENGTH } from './net.js';
import { BUILD } from './protocol.js';
import { greet } from './host.js';

const TYPED = Object.fromEntries([
  ...[...'ABCDEFGHJKMNPQRSTUVWXYZ'].map((c) => ['Key' + c, c]),
  ...[...'23456789'].flatMap((c) => [['Digit' + c, c], ['Numpad' + c, c]]),
]);
const spaced = (c) => c.padEnd(CODE_LENGTH, '–').replace(/^(.{3})/, '$1 ');

/** Opens the screen. onStart({ link, host, id }) once the two are joined; onBack() when it is closed. */
export class Lobby {
  constructor({ onStart, onBack }) {
    this.onStart = onStart;
    this.onBack = onBack;
    this.nav = g.ui.nav;
    this.paste = (e) => {
      if (this.typing == null) return;
      e.preventDefault();
      this._type(cleanCode(e.clipboardData?.getData('text') || ''));
    };
    window.addEventListener('paste', this.paste);
    this._first();
  }

  // ------------------------------------------------------------------ screens
  _show(title, body, items, { onKey = null } = {}) {
    this._clear();
    const nav = this.nav;
    const list = h('nav', { class: 'dlb-list' }, items.map(([th, onSelect]) => menuItem(nav, { th, en: '', onSelect })));
    this.line = h('div', { style: 'max-width:34em;white-space:pre-line;font:400 clamp(16px,1.2vw,21px)/1.7 var(--f-body);color:var(--t1)', attrs: { lang: 'th', role: 'status' } }, body);
    this.big = h('div', { style: 'font:600 clamp(44px,4.6vw,84px)/1.2 var(--f-title);letter-spacing:.14em;color:var(--bone-hi);font-variant-numeric:tabular-nums' });
    this.big.hidden = true;
    this.el = screen('dlb-pause', h('div', { class: 'dlb-backdrop' }), corners(),
      h('div', { class: 'dlb-pause__col' },
        h('div', { class: 'dlb-pause__head' }, h('span', { class: 'th', attrs: { lang: 'th' } }, title)),
        this.big, this.line, list));
    g.ui.layer.appendChild(this.el);
    // while a code is typed the letters are letters; the arrows, Enter and Esc still work the list
    const keymap = onKey && { ArrowUp: 'up', ArrowDown: 'down', Enter: 'select', NumpadEnter: 'select', Escape: 'back', Backspace: 'rub', ...Object.fromEntries(Object.keys(TYPED).map((c) => [c, 'c' + TYPED[c]])) };
    this.ctx = nav.push({ root: list, modal: true, name: 'coop', onBack: () => this._back(), ...(keymap ? { keymap, onAction: onKey } : {}) });
    enter(this.el);
  }
  _clear() {
    if (this.ctx) this.nav.remove(this.ctx);
    if (this.el) leave(this.el, 400, { remove: true });
    this.ctx = this.el = null;
    this.typing = null;
  }

  _first() {
    this._drop();
    this._show('เล่นสองคน', 'คนสร้างห้องเป็นคนขับ อีกคนนั่งข้างคนขับ\nเครื่องของทั้งสองคนจะต่อถึงกันโดยตรงผ่านอินเทอร์เน็ต', [
      ['สร้างห้อง', () => this._host()], ['ใส่รหัสเพื่อน', () => this._join()], ['กลับ', () => this._back()]]);
    this.first = true;
  }

  async _host() {
    this.first = false;
    const code = makeCode();
    this._show('รหัสห้อง', 'บอกรหัสนี้ให้เพื่อน แล้วรอสักครู่', [['คัดลอกรหัส', () => navigator.clipboard?.writeText(code).then(() => this._say('คัดลอกแล้ว รอเพื่อนเข้ามา'), () => {})], ['กลับ', () => this._first()]]);
    this._code(code);
    const link = await this._open(code, true);
    if (link) link.onMessage = (m, id) => greet(link, m, id) && this._go({ link, host: true, id });
  }

  _join() {
    this.first = false;
    this._show('ใส่รหัสห้อง', 'พิมพ์รหัส 6 ตัวที่เพื่อนบอก', [['เข้าห้อง', () => this._enter()], ['กลับ', () => this._first()]], {
      onKey: (a) => {
        if (this.typing == null) return false;
        if (a === 'rub') this._type(this.typing.slice(0, -1));
        else if (a.length === 2 && a[0] === 'c') this._type(cleanCode(this.typing + a[1]));
        else return false;
        return true;
      },
    });
    this._type('');
  }

  async _enter() {
    const code = this.typing;
    if (code == null) return;
    if (code.length < CODE_LENGTH) return this._say('รหัสยังไม่ครบ 6 ตัว');
    this.typing = null; // (no more typing while it is looking)
    this._say('กำลังหาห้อง');
    const again = (why) => {
      this._drop();
      this.typing = code;
      this._say(why);
    };
    const link = await this._open(code, false);
    if (!link) return;
    link.onJoin = (id) => link.send({ t: 'hello', b: BUILD, in: false }, id);
    link.onMessage = (m, id) => {
      if (m.t === 'welcome') this._go({ link, host: false, id });
      else if (m.t === 'no') again(m.r === 'full' ? 'ห้องนี้มีคนนั่งข้างคนขับแล้ว' : 'เกมของสองเครื่องเป็นคนละรุ่น อัปเดตให้ตรงกันก่อน');
    };
    this.timer = setTimeout(() => this.link === link && again('ไม่เจอห้องนี้ ลองดูรหัสอีกที'), 40000);
  }

  // ------------------------------------------------------------------ small parts
  _code(c) {
    this.big.hidden = false;
    this.big.textContent = spaced(c);
  }
  _type(c) {
    this.typing = c;
    this._code(c);
    this._say(c.length === CODE_LENGTH ? 'กด Enter เพื่อเข้าห้อง' : 'พิมพ์รหัส 6 ตัวที่เพื่อนบอก');
  }
  _say(th) {
    if (this.line) this.line.textContent = th;
  }
  async _open(code, host) {
    const link = (this.link = new Link(code, host));
    try {
      await link.open();
    } catch (e) {
      console.warn('[coop] link', e);
      if (this.link === link) this._say('ต่อไม่ได้ ลองเช็กอินเทอร์เน็ตแล้วลองใหม่');
      return null;
    }
    return this.link === link ? link : null;
  }
  _drop() {
    clearTimeout(this.timer);
    this.link?.close();
    this.link = null;
  }
  _back() {
    if (!this.first) return this._first();
    this.close();
    this.onBack?.();
  }
  _go(joined) {
    if (this.gone) return;
    this.gone = true;
    this.link = null; // (the session owns it now)
    this.close();
    this.onStart(joined);
  }
  close() {
    this._drop();
    this._clear();
    window.removeEventListener('paste', this.paste);
  }
}
