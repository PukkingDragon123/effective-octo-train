// The loading picture at one moment.
//   ?sandbox=ui-loading&p=<0..1>            that progress, its ghosts already through the paper (freeze=0: live)
//   ?sandbox=ui-loading&p=1&end=<ms>        that many ms into the ending
import { ui } from '../ui/index.js';

export default async function (ctx) {
  const n = (k, d) => Number(ctx.params.get(k) ?? d);
  const p = n('p', 0.35);
  document.querySelector('#dlb-loading .ld-tips').firstElementChild.style.animationDelay = '-1.5s';
  ui.showLoading(p);
  const L = ui.loading;
  window.__loading = L;
  await Promise.all([...L.el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (ctx.params.get('freeze') === '0') return;
  const skip = (ms) => {
    for (const a of L.el.getAnimations({ subtree: true })) a.currentTime = Math.max(0, Number(a.currentTime) || 0) + ms;
  };
  // past the last ghost that is due at p, not into the creep's next one
  for (const g of L.ghosts) {
    if (g.at > p) {
      g.anims?.forEach((a) => a.cancel());
      g.anims = null;
      g.due = Infinity;
    } else g.anims?.forEach((a) => a.finish());
  }
  for (const a of L._anims) a.currentTime = L._run.pts[1][1];
  if (ctx.params.has('end')) {
    for (const g of L.ghosts) if (g.anims) g.due = 0;
    L.playIntro();
    skip(n('end', 600));
  }
  for (const a of L.el.getAnimations({ subtree: true })) a.pause();
}
