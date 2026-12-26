// Loading screen 3D incense. ?p=<progress 0..1>&t=<scene seconds, default 8>&grab=<seconds into the hand sequence>
// the ember goes out at t=4.6 (sc.emberOutAt)
import { IncenseScene } from '../ui/IncenseScene.js';

export default async function (ctx) {
  // ?horde=<seconds>: the wrong fork's hands (HorrorHands / HandHorde), one frozen moment
  if (ctx.params.get('horde') != null) {
    const { HorrorHands } = await import('../ui/HorrorHands.js');
    const H = new HorrorHands({});
    await H.prewarm();
    const W = H._warm, cv = W.renderer.domElement;
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:60';
    document.body.appendChild(cv);
    W.renderer.setSize(innerWidth, innerHeight, false);
    W.camera.aspect = innerWidth / innerHeight;
    W.camera.updateProjectionMatrix();
    window.__horde = (t) => { W.horde.update(t, W.camera); W.renderer.render(W.scene, W.camera); console.info('[horde] tris', W.renderer.info.render.triangles, 'calls', W.renderer.info.render.calls); };
    window.__horde(Number(ctx.params.get('horde')));
    return;
  }
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:50;background:#000';
  const vig = document.createElement('div');
  vig.style.cssText = 'position:fixed;inset:0;z-index:51;pointer-events:none;background:radial-gradient(64% 70% at 56% 50%, transparent 38%, rgba(0,0,0,.9) 100%)';
  document.body.appendChild(vig);
  document.body.appendChild(host);
  const sc = new IncenseScene(host, { manual: true });
  window.__inc = sc;
  await sc.ready;
  const p = Number(ctx.params.get('p') ?? 0.3);
  sc.setProgress(p);
  sc.tip = 0.2985 - p * 0.225 * 0.7;
  // step the simulation without drawing (SwiftShader is slow), then draw the last frame
  const step = (sec) => {
    sc.noRender = true;
    for (let i = 0; i < Math.round(sec * 30) - 1; i++) sc.update(1 / 30);
    sc.noRender = false;
    sc.update(1 / 30);
  };
  step(Number(ctx.params.get('t') ?? 8));
  window.__incStep = step;
  const grab = ctx.params.get('grab');
  if (grab != null) {
    await sc._handReady;
    sc._buildHand();
    sc.playGrab();
    step(Number(grab));
  }
}
