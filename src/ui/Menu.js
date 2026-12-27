// Main menu (over the live cinematic) and the pause menu.
import { h, enter, leave, letters } from './dom.js';
import { screen, TITLE, menuItem } from './common.js';
import { settings } from '../core/Settings.js';

/** Once, before the first game: what is in it, and a way to turn the blood down. */
async function contentNote(ui) {
  const KEY = 'dlbih.contentNote.v1';
  try {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, '1');
  } catch (e) { /* private window: ask every time */ }
  const full = await ui.confirm({
    th: 'เกมนี้มีเลือด บาดแผล อุบัติเหตุรถชน และฉากตกใจกะทันหัน', en: 'This game has blood, wounds, a car crash and sudden scares.',
    subTh: 'เปลี่ยนได้ทุกเมื่อในหน้าตั้งค่า', subEn: 'You can change this in Settings at any time.',
    yes: { th: 'เล่นแบบเต็ม', en: 'Full blood' }, no: { th: 'ลดเลือดลง', en: 'Less blood' },
  });
  settings.set('gore', full ? 'full' : 'reduced');
}

export class MainMenu {
  constructor(ui) {
    this.ui = ui;
    this.el = null;
    this.ctx = null;
  }

  show(handlers = {}) {
    const ui = this.ui;
    if (this.el) this._teardown(true);
    const nav = ui.nav;
    const can = typeof handlers.canResume === 'function' ? !!handlers.canResume() : !!handlers.canResume;
    const call = (fn, fallback) => () => {
      if (typeof fn === 'function') fn();
      else fallback?.();
    };
    const items = [];
    const item = (key, th, en, onSelect) => {
      const el = menuItem(nav, { en, th, onSelect });
      el.dataset.key = key;
      el.style.setProperty('--n', String(items.length));
      items.push(el);
    };
    if (can) item('resume', 'เล่นต่อ', 'Continue', call(handlers.onResume));
    item('new', 'เริ่มใหม่', 'New Game', () => contentNote(ui).then(call(handlers.onNew)));
    if (handlers.onCoop) item('coop', 'เล่นสองคน', 'Two Players', () => contentNote(ui).then(handlers.onCoop));
    item('settings', 'ตั้งค่า', 'Settings', call(handlers.onSettings, () => ui.showSettings()));
    item('credits', 'ผู้สร้าง', 'Credits', call(handlers.onCredits, () => ui.showCredits()));
    if (handlers.onQuit) item('quit', 'ออก', 'Quit', call(handlers.onQuit));
    this.handlers = handlers;
    this.list = h('nav', { class: 'dlb-list dlb-menu__list', attrs: { 'aria-label': 'Main menu' } }, items);
    this.el = screen('dlb-menu',
      h('div', { class: 'dlb-menu__shade' }),
      h('div', { class: 'dlb-menu__col' },
        h('h1', { class: 'dlb-name', attrs: { lang: 'th', 'aria-label': TITLE.th } }, TITLE.lines.map((l, i) => h('div', { style: { '--d': `${i * 0.75}s` } }, letters(l, 'dlb-letters')))),
        this.list));
    ui.layer.appendChild(this.el);
    ui.root?.classList.add('is-menu'); // (settings and credits over the menu let the scene through)
    this.ctx = nav.push({ root: this.list, modal: true, initial: 0, name: 'menu', onFocus: (el) => handlers.onFocus?.(el.dataset.key) });
    enter(this.el);
  }

  /** Dim while a sub-screen (settings, slots, credits) is on top. */
  dim(v) {
    if (!this.el || this.el.classList.contains('is-dimmed') === !!v) return;
    this.el.classList.toggle('is-dimmed', !!v);
    if (this.ui.nav.top?.name !== 'confirm') this.handlers?.onSub?.(!!v);
  }

  /** Nobody is there: title and buttons go away until somebody is. */
  rest(v) {
    this.el?.classList.toggle('is-resting', !!v);
  }

  async hide() {
    if (!this.el) return;
    await this._teardown(false);
  }

  async _teardown(instant) {
    const el = this.el;
    this.el = null;
    this.ui.root?.classList.remove('is-menu');
    if (this.ctx) this.ui.nav.remove(this.ctx);
    this.ctx = null;
    if (instant) el.remove();
    else await leave(el, 1200, { remove: true });
  }
}

export class PauseMenu {
  constructor(ui) {
    this.ui = ui;
    this.el = null;
    this.ctx = null;
  }

  /** handlers {onResume, onSettings, onQuitToMenu} */
  show(handlers = {}) {
    const ui = this.ui;
    if (this.el) this._teardown(true);
    const nav = ui.nav;
    const resume = () => {
      this.hide();
      handlers.onResume?.();
    };
    const quit = async () => {
      const ok = await ui.confirm({
        th: 'กลับไปเมนู?', en: 'Back to the menu?',
        yes: { th: 'กลับ', en: 'Yes' }, no: { th: 'ไม่', en: 'No' }, danger: true,
      });
      if (!ok) return;
      this.hide();
      handlers.onQuitToMenu?.();
    };
    const list = h('nav', { class: 'dlb-list', attrs: { 'aria-label': 'Pause menu' } },
      menuItem(nav, { en: 'Resume', th: 'เล่นต่อ', onSelect: resume }),
      menuItem(nav, { en: 'Settings', th: 'ตั้งค่า', onSelect: () => (handlers.onSettings ? handlers.onSettings() : ui.showSettings()) }),
      menuItem(nav, { en: 'Main Menu', th: 'เมนู', onSelect: quit }));
    this.el = screen('dlb-pause', h('div', { class: 'dlb-backdrop' }),
      h('div', { class: 'dlb-pause__col' },
        h('div', { class: 'dlb-pause__head' }, h('span', { class: 'th', attrs: { lang: 'th' } }, 'หยุดพัก'), h('span', { class: 'en' }, 'Paused')),
        h('span', { class: 'dlb-rule', attrs: { 'aria-hidden': 'true' } }),
        list));
    ui.layer.appendChild(this.el);
    this.ctx = nav.push({ root: list, modal: true, name: 'pause', onBack: resume, onStart: resume });
    enter(this.el);
  }

  get visible() {
    return !!this.el;
  }

  hide() {
    if (!this.el) return;
    this._teardown(false);
  }

  _teardown(instant) {
    const el = this.el;
    this.el = null;
    if (this.ctx) this.ui.nav.remove(this.ctx);
    this.ctx = null;
    if (instant) el.remove();
    else leave(el, 900, { remove: true });
  }
}
