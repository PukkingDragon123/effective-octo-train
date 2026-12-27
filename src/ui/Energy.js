// How awake he is: one slim line at the lower left. The pale hairline is as much as he can hold tonight (it gets shorter
// and shorter), the solid part is what is left of it. No number, no colour, no word.
//   energy.set(value 0..1, max 0..1, visible, low)   cheap to call every frame: the DOM is touched only on a change
import { bus } from '../core/Events.js';

const Q = 250; // steps: one is about a pixel
class Energy {
  constructor() {
    this.el = null;
    this._v = this._m = -1;
    this._on = this._low = false;
  }
  _ensure() {
    if (this.el) return true;
    const root = typeof document === 'undefined' ? null : document.getElementById('ui');
    if (!root) return false;
    const el = document.createElement('div');
    el.className = 'dlb-energy';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<i class="dlb-energy__max"></i><i class="dlb-energy__now"></i>';
    root.appendChild(el);
    this.el = el;
    [this.maxEl, this.nowEl] = el.children;
    const veil = (open) => (el.style.visibility = open ? 'hidden' : '');
    bus.on('ui:modal', ({ open }) => veil(open));
    veil(!!window.__dlbModalOpen);
    return true;
  }
  set(value, max, on, low) {
    if (!on && !this._on) return;
    if (!this._ensure()) return;
    if (on !== this._on) this.el.classList.toggle('is-on', (this._on = on));
    if (!on) return;
    if (low !== this._low) this.el.classList.toggle('is-low', (this._low = low));
    const m = Math.round(max * Q), v = Math.min(m, Math.ceil(value * Q));
    if (m !== this._m) this.maxEl.style.transform = `scaleX(${(this._m = m) / Q})`;
    if (v !== this._v) this.nowEl.style.transform = `scaleX(${(this._v = v) / Q})`;
  }
}
export const energy = new Energy();
