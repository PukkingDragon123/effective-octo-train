// The ghost side's hands: about a hundred pale human hands (HandHorde.js) reaching out of the dark
// for whoever is taken down the LEFT fork. A full-screen overlay with its own WebGL canvas, drawn
// over a still of the player's view (opts.image) so the hands seem to come out of the night itself.
//
//   ui.handHorde({ mode: 'death' | 'vision', image?, duration?, keepBlack? }) -> Promise
//     'death'  (a living passenger, or the player): the hands swarm, gather before the lens and
//              smother the view, then black. Resolves on black (like deathCard / newsReport);
//              unless keepBlack the overlay then fades out by itself; ui.fade(false) releases it.
//     'vision' (a ghost passenger being taken): a brief flash of the hands reaching in and
//              withdrawing, ~2.6 s, then it fades back to the game. Resolves when gone.
// The hands are baked once (prewarm(), called in idle time after the main menu) and reused.
import * as THREE from 'three';
import { HandHorde } from './HandHorde.js';
import { h, sleep, nextFrame } from './dom.js';

export class HorrorHands {
  constructor(ui) {
    this.ui = ui;
    this.el = null;
    this._warm = null;
  }

  /** Build the renderer and bake the hands ahead of time, off-screen. */
  prewarm() {
    if (this._warm) return this._warm.ready;
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.setClearColor(0x000000, 1);
      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x020203, 0.9);
      const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.02, 20);
      camera.position.set(0.06, 0.32, 0.82);
      camera.lookAt(0, 0.04, 0);
      // the player's view, frozen, far behind the hands
      const plateTex = new THREE.CanvasTexture(document.createElement('canvas'));
      plateTex.colorSpace = THREE.SRGBColorSpace;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.6), new THREE.MeshBasicMaterial({ map: plateTex, color: 0x5a5a5a, fog: false, toneMapped: false }));
      plate.position.set(0, 0.2, -1.6);
      plate.lookAt(camera.position);
      scene.add(plate);
      // moonlight from the lens and behind, a last bit of warm light under them: drained, not tanned
      const warm = new THREE.PointLight(0xffcfa2, 0.2, 1.6, 2);
      warm.position.set(0.04, -0.04, 0.2);
      const fill = new THREE.PointLight(0xc4cddd, 0.34, 2.4, 2);
      fill.position.copy(camera.position).add(new THREE.Vector3(0.12, -0.14, -0.05));
      const rim = new THREE.DirectionalLight(0xa9bcff, 1.3);
      rim.position.set(-0.4, 0.6, -1.0);
      scene.add(warm, fill, rim, new THREE.HemisphereLight(0x1a2230, 0x050505, 0.25));
      const horde = new HandHorde(scene, 100);
      const ready = horde.build().then(() => {
        horde.update(1.5, camera);
        renderer.compile(scene, camera);
      });
      this._warm = { renderer, scene, camera, plate, plateTex, horde, ready };
      return ready;
    } catch (e) {
      console.warn('[ui] hand horde unavailable', e);
      this._warm = null;
      return Promise.resolve();
    }
  }

  async show(o = {}) {
    const ui = this.ui;
    const mode = o.mode === 'vision' ? 'vision' : 'death';
    const W = this._warm || (this.prewarm(), this._warm);
    if (!W) return;
    await Promise.race([W.ready, sleep(8000)]);
    if (!W.horde.ready) return;
    // the still of the player's view
    const img = o.image;
    const pc = W.plateTex.image;
    const sw = img?.videoWidth || img?.naturalWidth || img?.width || 0;
    const sh = img?.videoHeight || img?.naturalHeight || img?.height || 0;
    pc.width = 960;
    pc.height = 540;
    const x = pc.getContext('2d');
    x.fillStyle = '#000';
    x.fillRect(0, 0, 960, 540);
    if (sw && sh) {
      try {
        const k = Math.max(960 / sw, 540 / sh);
        x.drawImage(img, (960 - sw * k) / 2, (540 - sh * k) / 2, sw * k, sh * k);
      } catch (e) {
        /* tainted */
      }
    }
    W.plateTex.needsUpdate = true;

    const host = h('div', { class: 'dlb-hands__stage' });
    const black = h('div', { class: 'dlb-hands__black' });
    const el = h('section', { class: `dlb-screen dlb-hands is-${mode}` }, host, black);
    ui.layer.appendChild(el);
    this.el = el;
    host.appendChild(W.renderer.domElement);
    const w = window.innerWidth, hh = window.innerHeight;
    W.renderer.setSize(w, hh, false);
    W.renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    W.camera.aspect = w / Math.max(1, hh);
    W.camera.updateProjectionMatrix();
    ui._refreshXhair?.();
    ui.bus?.emit?.('ui:hands', { phase: 'in', mode });

    const total = mode === 'vision' ? 2.6 : Math.max(4, Number(o.duration) || 5.2);
    const t0 = performance.now();
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      let t = (performance.now() - t0) / 1000;
      // a vision only reaches in: it plays the first part of the swarm, then the hands withdraw
      if (mode === 'vision') t = t < 1.9 ? 0.9 + t * 0.9 : Math.max(0, 2.6 - (t - 1.9) * 2.4);
      W.horde.update(t, W.camera);
      W.renderer.render(W.scene, W.camera);
    };
    await nextFrame();
    el.classList.add('is-in');
    raf = requestAnimationFrame(loop);
    if (mode === 'vision') {
      await sleep(total * 1000);
      el.classList.remove('is-in');
      await sleep(450);
      cancelAnimationFrame(raf);
      this._detach(el, W);
      ui.bus?.emit?.('ui:hands', { phase: 'out', mode });
      return;
    }
    await sleep((total - 0.7) * 1000);
    el.classList.add('is-black');
    await sleep(800);
    cancelAnimationFrame(raf);
    W.renderer.domElement.remove();
    ui.bus?.emit?.('ui:hands', { phase: 'black', mode });
    if (!o.keepBlack) setTimeout(() => this.release(1.4, el), 400);
  }

  /** Fade out a hands screen held black (keepBlack). */
  release(secs = 1.4, el = this.el) {
    if (!el || el._released) return;
    el._released = true;
    el.style.transition = `opacity ${secs}s cubic-bezier(.65,0,.35,1)`;
    el.classList.remove('is-in');
    setTimeout(() => this._detach(el, this._warm), secs * 1000 + 100);
  }

  _detach(el, W) {
    W?.renderer.domElement.remove();
    el.remove();
    if (this.el === el) this.el = null;
    this.ui._refreshXhair?.();
  }
}
