// ผีกองกอย: one foot hopping on the roof, "กองกอย… กองกอย…". It cannot work a lock.
// Right: doors locked, every window up, until it gets bored. An unlocked handle opens, an open window lets
// an arm in: slam it shut (mash), then lock it, or it is in the cab.
import { runMonster, S, THREE, qte, rand, caught } from '../monsters.js';
import { firstHint } from '../../systems/FirstHints.js';

const PANES = ['fl', 'rl', 'rr', 'fr'];
const PANE_AT = { fl: [-0.98, 1.2, -0.05], rl: [-0.98, 1.2, 0.95], rr: [0.98, 1.2, 0.95], fr: [0.98, 1.2, -0.05] };

export const run = (E) => runMonster(E, 'kongKoi', (M) => {
  const t = M.taxi;
  let hopT = 0, safeT = 0, pane = -1, rattleT = 0, tries = 0, opened = null, busy = false;
  const roofAt = new THREE.Vector3(0, 1.5, 0.2);
  const secure = () => t.state.locked && PANES.every((w) => (t.state.windows[w] || 0) < 0.06 && (t.state.doors[w] || 0) < 0.04);
  const thump = (v = 1) => {
    roofAt.set(rand(-0.45, 0.45), 1.52, rand(-0.5, 0.9));
    S.sfx('thump_roof', { position: S.fromTaxi(roofAt.x, roofAt.y, roofAt.z), volume: v, rate: rand(1.15, 1.35), ref: 3 });
    S.cameraRig.shake(0.07 * v);
    if (pane < 0) M.call('hop');
  };
  const chant = () => E.whisper({ who: 'voice', th: 'กองกอย… กองกอย…', en: 'Kong… koi… kong… koi…', tone: 'ghost' }, S.fromTaxi(0, 1.6, 0.2));
  // where it is: on the roof, or hanging by its long arms at a window
  const cling = () => {
    const c = M.c;
    if (c.stub || !c.root) return;
    if (pane < 0) {
      if (!c.landOnRoof) M.place(S.fromTaxi(roofAt.x, 1.46, roofAt.z), t.forward.clone());
      return;
    }
    if (c.clingWindow) return;
    const a = PANE_AT[PANES[pane]];
    const pos = S.fromTaxi(a[0] * 1.12, a[1] - 0.75, a[2]);
    M.place(pos, S.fromTaxi(0, a[1] - 0.75, a[2]).sub(pos).normalize());
  };
  const goto = (i) => {
    pane = i;
    if (i < 0) M.call('landOnRoof', t);
    else M.call('clingWindow', t, PANES[i]);
    cling();
  };
  const weak = () => {
    const w = PANES.findIndex((id) => (t.state.windows[id] || 0) >= 0.06 || (t.state.doors[id] || 0) >= 0.04);
    if (w >= 0) return w;
    return M.E.passenger && t.state.doors ? 1 : 0; // rear left: never the driver's own door
  };
  return {
    tell() {
      M.opacity(1);
      M.call('landOnRoof', t);
      pane = -1;
      thump(1);
      E.frame(() => !busy && cling());
    },
    tellStep(dt, el) {
      hopT -= dt;
      if (hopT <= 0 && el > 0.8) {
        hopT = rand(0.9, 1.6);
        thump(0.8);
      }
      if (el > 3.2 && !this.sang) {
        this.sang = true;
        chant();
      }
    },
    reveal() {
      goto(0); // a wet tube of a mouth feeling over the passenger's window
      M.call('peek');
      M.call('lookAt', S.engine.camera);
      S.sfx('scratch_glass', { position: S.fromTaxi(...PANE_AT.fl), volume: 0.8 });
    },
    step(dt) {
      const ok = secure();
      if (ok) safeT += dt;
      const open = PANES.filter((w) => (t.state.windows[w] || 0) >= 0.06 || (t.state.doors[w] || 0) >= 0.04).length;
      M.rate = ok ? -0.12 : (t.state.locked ? 0 : 0.085) + open * 0.05;
      rattleT -= dt;
      if (rattleT <= 0) {
        // round the car: it tries each handle, licks each pane, hops back up
        rattleT = rand(2.2, 3.1);
        if (tries++ % 3 === 2) {
          goto(-1);
          thump(0.9);
          chant();
        } else {
          goto(ok ? (pane + 1 + PANES.length) % PANES.length : weak());
          const p = S.fromTaxi(...PANE_AT[PANES[pane]]);
          S.sfx('glovebox', { position: p, volume: 0.9, rate: 1.5 }); // the handle, pulled and let go
          S.sfx('scratch_glass', { position: p, volume: 0.6, delay: 0.5 });
          M.call(ok ? 'suck' : 'tug');
        }
      }
      if (open && t.state.locked) firstHint('windowUp');
      return safeT > (M.first ? 8 : 10) ? 'win' : undefined;
    },
    warn() {
      const p = S.fromTaxi(...PANE_AT[PANES[weak()]]);
      goto(weak());
      M.call('tug');
      S.sfx('knock', { position: p, volume: 0.9, rate: 1.2 });
    },
    async lastChance() {
      const i = weak(), id = PANES[i];
      goto(i);
      opened = id;
      const throughWindow = t.state.locked;
      if (!throughWindow) t.openDoor?.(id, 0.16, 0.25);
      S.sfx('sting_reveal', { volume: 0.9 });
      M.call('tug');
      const r = await qte(E, {
        kind: 'mash', action: 'interact', count: 12, time: 3, decay: 1.1, dread: 1,
        onPress: () => S.cameraRig.shake(0.12),
      });
      if (!r.ok) return false;
      // slammed on its fingers, and the pins go down with it
      if (!throughWindow) t.openDoor?.(id, 0, 0.18);
      S.sfx('door_close', { position: S.fromTaxi(...PANE_AT[id]), volume: 1 });
      S.sfx('giggle', { position: S.fromTaxi(...PANE_AT[id]), volume: 0.7, rate: 1.5 });
      await E.wait(0.3);
      const { setLock } = await import('../../systems/CabControls.js');
      setLock(true, { source: 'qte' });
      for (const w of PANES) if ((t.state.windows[w] || 0) >= 0.06) t.setControl('window', { window: w, amount: 0 });
      return 'again';
    },
    async win() {
      // bored: three hops over the roof, down off the boot, and one foot going away into the trees
      goto(-1);
      for (let i = 0; i < 3; i++) {
        thump(1 - i * 0.2);
        await E.wait(0.42);
      }
      busy = true;
      const c = M.c;
      const p0 = S.roadAhead(-6, -2.5).pos;
      for (let i = 0; i < 5; i++) {
        const p = S.roadAhead(-6 - i * 2.2, -2.5 - i * 1.7).pos;
        if (c.hopPath && i === 0) c.hopPath([0, 1, 2, 3, 4].map((j) => S.roadAhead(-6 - j * 2.2, -2.5 - j * 1.7).pos));
        else if (!c.hopPath) M.place(p, p.clone().sub(p0).setY(0).normalize());
        S.sfx('footstep_grass', { position: p, volume: 0.9 - i * 0.12, rate: 0.8, ref: 5 });
        if (i === 2) chantAway(p);
        await E.wait(0.5);
      }
      await c.vanish?.(1);
      function chantAway(p) {
        S.whisper({ who: 'voice', th: 'กองกอย…', en: 'Kong koi…', tone: 'ghost' }, p);
      }
    },
    async lose(gentle) {
      busy = true;
      await caught(M, gentle, { sound: 'wet_squelch' });
      if (opened) t.openDoor?.(opened, 0, 0.3);
    },
  };
});
