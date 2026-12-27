// The menu's "เล่นสองคน" screen: make a room (a six-letter code) or give a friend's code. The scene behind stays the menu's.
import { g } from '../game/context.js';
import { h, enter, leave } from '../ui/dom.js';
import { screen, menuItem } from '../ui/common.js';
import { Link, makeCode, cleanCode, CODE_LENGTH } from './net.js';
import { BUILD } from './protocol.js';
import { greet } from './host.js';
import './lobby.css';

const TYPED = Object.fromEntries([
  ...[...'ABCDEFGHJKMNPQRSTUVWXYZ'].map((c) => ['Key' + c, c]),
  ...[...'23456789'].flatMap((c) => [['Digit' + c, c], ['Numpad' + c, c]]),
]);
const LINES = {
  wait: 'บอกรหัสนี้ให้เพื่อน แล้วรอตรงนี้',
  type: 'พิมพ์หรือวางรหัส 6 ตัวที่เพื่อนบอกมา',
  look: 'กำลังหาห้อง',
  found: 'เจอห้องแล้ว กำลังขึ้นรถ',
  came: 'เพื่อนขึ้นรถแล้ว',
  none: 'ไม่เจอห้องนี้\nให้เพื่อนเปิดห้องรอไว้ แล้วลองดูรหัสอีกที',
  full: 'ห้องนี้มีคนนั่งข้างคนขับแล้ว\nให้เพื่อนสร้างห้องใหม่',
  build: 'เกมของสองเครื่องเป็นคนละรุ่น\nโหลดหน้าเกมใหม่ทั้งสองเครื่อง แล้วลองอีกที',
  offline: 'ต่ออินเทอร์เน็ตไม่ได้\nลองเช็กสัญญาณ แล้วลองใหม่',
};
const DIRECT = 'เครื่องของทั้งสองคนจะต่อถึงกันโดยตรงผ่านอินเทอร์เน็ต';
const LOOK = 25000; // ms of looking for a room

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
  _show(title, items, { onKey = null } = {}) {
    this._clear();
    const nav = this.nav;
    this.list = h('nav', { class: 'dlb-list dlb-room__list' });
    this.line = h('div', { class: 'dlb-room__line', attrs: { lang: 'th', role: 'status' } });
    this.big = h('div', { class: 'dlb-room__code' });
    this.big.hidden = true;
    this.foot = h('div', { class: 'dlb-room__foot', attrs: { lang: 'th' } }, DIRECT);
    this.el = screen('dlb-room', h('div', { class: 'dlb-room__shade' }),
      h('div', { class: 'dlb-room__col' }, h('div', { class: 'dlb-room__head', attrs: { lang: 'th' } }, title), this.big, this.line, this.list), this.foot);
    this._items(items);
    g.ui.layer.appendChild(this.el);
    // while a code is typed the letters are letters; the arrows, Enter and Esc still work the list
    const keymap = onKey && { ArrowUp: 'up', ArrowDown: 'down', Enter: 'select', NumpadEnter: 'select', Escape: 'back', Backspace: 'rub', ...Object.fromEntries(Object.keys(TYPED).map((c) => [c, 'c' + TYPED[c]])) };
    this.ctx = nav.push({ root: this.list, modal: true, name: 'coop', onBack: () => this._back(), ...(keymap ? { keymap, onAction: onKey } : {}) });
    enter(this.el);
  }
  _items(items) {
    this.list.replaceChildren(...items.map(([th, onSelect, who]) => {
      const el = menuItem(this.nav, { th, en: '', onSelect });
      if (who) el.append(h('span', { class: 'dlb-room__who', attrs: { lang: 'th' } }, who));
      return el;
    }));
    if (this.ctx) this.nav.focus(this.list.firstChild, { silent: true, ctx: this.ctx });
  }
  _clear() {
    if (this.ctx) this.nav.remove(this.ctx);
    if (this.el) leave(this.el, 500, { remove: true });
    this.ctx = this.el = null;
    this.typing = null;
  }

  _first() {
    this._drop();
    this._show('เล่นสองคน', [
      ['สร้างห้อง', () => this._host(), 'คุณขับ'], ['ใส่รหัสของเพื่อน', () => this._join(), 'คุณนั่งข้างคนขับ'], ['กลับ', () => this._back()]]);
    this.line.remove();
    this.first = true;
  }

  async _host() {
    this.first = false;
    const code = makeCode();
    const copy = () => navigator.clipboard?.writeText(code).then(() => {
      const th = this.list.querySelector('.th');
      th.textContent = 'คัดลอกแล้ว';
      setTimeout(() => (th.textContent = 'คัดลอกรหัส'), 2200);
    }, () => {});
    this._show('รหัสห้อง', [['คัดลอกรหัส', copy], ['กลับ', () => this._first()]]);
    this._code(code);
    this._say('wait', true);
    const link = await this._open(code, true);
    if (link) link.onMessage = (m, id) => greet(link, m, id) && this._go({ link, host: true, id }, 'came');
  }

  _join() {
    this.first = false;
    const paste = navigator.clipboard?.readText && ['วางรหัส', () => navigator.clipboard.readText().then((s) => this.typing != null && this._type(cleanCode(s)), () => {})];
    this.typeItems = [paste, ['กลับ', () => this._first()]].filter(Boolean);
    this._show('รหัสของเพื่อน', this.typeItems, {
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

  /** The code is whole: look for the room. */
  async _enter(code) {
    this.typing = null; // (no more typing while it is looking)
    this._say('look', true);
    this._items([['กลับ', () => this._first()]]);
    const again = (why) => {
      this._drop();
      this._items([['ลองอีกครั้ง', () => this._enter(code)], ...this.typeItems]);
      this.typing = code; // (Backspace mends it)
      this._say(why);
    };
    const link = await this._open(code, false, again);
    if (!link) return;
    const wait = (ms) => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.link === link && again('none'), ms);
    };
    let host = null;
    link.onJoin = (id) => {
      link.send({ t: 'hello', b: BUILD, in: false }, id);
      this._say('found', true);
      host = id;
      wait(150000); // (the driver's car is still being built)
    };
    link.onLeave = (id) => id === host && again('none');
    link.onMessage = (m, id) => {
      if (m.t === 'welcome') this._go({ link, host: false, id }, 'found');
      else if (m.t === 'no') again(m.r);
    };
    wait(LOOK);
  }

  // ------------------------------------------------------------------ small parts
  _code(c) {
    this.big.hidden = false;
    this.big.replaceChildren(...Array.from({ length: CODE_LENGTH }, (_, i) => h('span', { class: i < c.length ? '' : i === c.length ? 'is-empty is-next' : 'is-empty' }, c[i] || '\u00a0')));
  }
  _type(c) {
    const was = this.typing;
    this.typing = c;
    this._code(c);
    this._say('type');
    if (c.length === CODE_LENGTH && c !== was) this._enter(c);
    else if (was?.length === CODE_LENGTH && c !== was) this._items(this.typeItems);
  }
  _say(what, waiting = false) {
    if (!this.line) return;
    this.line.textContent = LINES[what];
    this.line.classList.toggle('is-waiting', waiting);
  }
  async _open(code, host, failed = (why) => this._say(why)) {
    const link = (this.link = new Link(code, host));
    link.onOffline = () => this.link === link && failed('offline');
    try {
      await link.open();
    } catch (e) {
      console.warn('[coop] link', e);
      if (this.link === link) failed('offline');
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
    if (this.gone) return;
    if (!this.first) return this._first();
    this.close();
    this.onBack?.();
  }
  /** Both are there: the doors shut, the picture goes dark, the night begins. */
  async _go(joined, line) {
    if (this.gone) return;
    this.gone = true;
    clearTimeout(this.timer);
    this.link = null; // (the session owns it now)
    this._say(line);
    this._items([]);
    this.foot.textContent = '';
    g.audio?.play?.('door_close', { volume: 0.7 });
    await g.cine.fade(1, 1.1);
    this.close();
    this.onStart(joined);
  }
  close() {
    this._drop();
    this._clear();
    window.removeEventListener('paste', this.paste);
  }
}
