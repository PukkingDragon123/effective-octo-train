// ยายสปีด: bare feet slapping the asphalt, catching up; then she is running beside the driver's window.
// Right: ease off the throttle and she overtakes, looks back grinning, and is gone. Race her and she comes
// closer and closer, knocks, and leaps onto the hood: swerve her off, or she is through the glass.
import { runMonster, S, qte, caught } from '../monsters.js';

export const run = (E) => runMonster(E, 'yaiSpeed', (M) => {
  const t = M.taxi, y = () => M.c;
  let feet = null, v0 = 0, easeT = 0, along = 34, hood = false;
  return {
    tell() {
      M.call('runAlongside', t, 'R', { along: 34, lat: 2.5, world: E.g.world });
      const body = M.c?.humanoid?.root || M.c.root;
      feet = E.track(S.sfxLoop('barefoot_run', { object: body, volume: 0.25, rate: 1.05, ref: 5, rolloff: 0.9 }));
    },
    tellStep(dt, el) {
      along = Math.max(13, 34 - el * 2.4); // only in the mirrors yet
      M.call('setAlong', along, 2.5);
      feet?.setVolume?.(Math.min(1, 0.25 + el * 0.09));
    },
    reveal() {
      v0 = t.speedKmh;
      M.call('setAlong', 3.2, 2.35);
      S.sfx('giggle', { object: M.c.root, volume: 0.6, rate: 0.7 });
    },
    step(dt, el) {
      const thr = t.physicsSim?.input?.throttle ?? 0, kmh = t.speedKmh;
      const easing = thr < 0.16 || kmh < Math.max(12, v0 - 9);
      if (easing) easeT += dt;
      else easeT = Math.max(0, easeT - dt * 0.35);
      if (el < 1.6) return undefined; // the time to see her
      M.rate = easing ? -0.12 : 0.115 + (kmh > v0 + 5 ? 0.09 : 0);
      M.call('setAlong', easing ? 0.4 - easeT * 1.1 : 1.6 - M.p * 1.7, 2.3 - M.p * 0.5);
      return easeT > 2.4 ? 'win' : undefined;
    },
    warn(n) {
      if (n === 1) S.sfx('knock', { position: S.fromTaxi(1.0, 1.15, 0), volume: 0.9 });
      else {
        M.call('grin', 1);
        M.call('turnHead', true);
        S.sfx('knock_window_seq', { position: S.fromTaxi(1.0, 1.15, 0), volume: 1 });
      }
    },
    async lastChance() {
      hood = true;
      feet?.stop?.(0.2);
      if (y().landOnHood) await y().landOnHood(t);
      else S.sfx('thump_roof', { object: t.root, volume: 1 });
      if (!E.alive) return false;
      const a = Math.random() < 0.5 ? 'left' : 'right', b = a === 'left' ? 'right' : 'left';
      const r = await qte(E, {
        kind: 'steer', dirs: [a, b, a], time: 1.15, slowmo: 0.5, dread: 1,
        onPress: (st, dir) => {
          S.sfx('thump_roof', { object: t.root, volume: 0.8, rate: 0.8 + Math.random() * 0.3 });
          E.g.cameraRig?.shake?.(0.25);
          try {
            t.physicsSim.yaw += dir * -0.05;
          } catch (e) {
            /* cosmetic */
          }
        },
      });
      if (!r.ok) return false;
      if (y().throwOff) await y().throwOff(t);
      return 'escaped';
    },
    async win() {
      E.event('yaiSpeed'); // (Uncle Piak has something to say about it)
      M.call('turnHead', true); // she looks back over her own shoulder blades at him
      M.call('grin', 1);
      M.call('setAlong', -6.5, 1.2);
      S.sfx('giggle', { object: M.c.root, volume: 0.9, rate: 0.7 });
      await E.wait(1.6);
      feet?.stop?.(2.4);
      if (y().passAndVanish) await y().passAndVanish();
    },
    async lose(gentle) {
      if (gentle || !hood) {
        await caught(M, gentle);
        if (gentle) M.call('stop');
      }
      // (a real death: she is already on the glass, deaths.js takes it from there)
    },
  };
});
