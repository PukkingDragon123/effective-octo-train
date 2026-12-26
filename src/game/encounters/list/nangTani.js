// นางตานี: a tall woman in an old green sabai at the edge of the banana grove, beckoning.
// Tell: a lullaby from the trees ahead. Right: wai, and drive on past. Drive by without a wai and she is
// standing further on, nearer the road; stop, and she is at the window.
import { runMonster, S, THREE, qte, onBus, caught } from '../monsters.js';
import { readyToPray } from '../../systems/Pray.js';

export const run = (E) => runMonster(E, 'nangTani', (M) => {
  let spot = null, song = null, prayed = false, stopT = 0, missed = 0, alpha = 0, beckoned = false, done = false;
  const chances = M.first ? 3 : 2;
  const stand = (dist, lat) => {
    spot = S.roadAhead(dist, lat);
    const face = spot.right.clone().multiplyScalar(-Math.sign(lat)).addScaledVector(spot.tangent, -1.1).normalize(); // half to the road, half to the cab
    M.place(spot.pos, face);
    song?.stop?.(0.5);
    song = E.track(S.sfxLoop('lullaby_hum', { position: spot.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), volume: 0.9, ref: 16, rolloff: 0.7, reverb: 0.5 }));
    beckoned = false;
  };
  onBus(E, 'player:pray', () => {
    if (prayed || done) return;
    prayed = true;
    M.log('wai');
    M.call('wai');
    S.sfx('wind_chime', { position: M.head(), volume: 0.6, ref: 10 });
  });
  return {
    tell() {
      readyToPray();
      M.opacity(0);
      stand(Math.max(165, (S.speedKmh() / 3.6) * 13.5), -4.7);
    },
    ready: () => S.aheadOf(spot.pos) < 115,
    reveal() {
      M.call('gaze', S.engine.camera);
      M.call('lookAt', S.engine.camera);
    },
    step(dt) {
      const d = S.aheadOf(spot.pos);
      const near = Math.abs(d) < 45;
      alpha = Math.min(1, alpha + dt * 0.55);
      M.opacity(alpha);
      if (!beckoned && !prayed && d < 75) {
        beckoned = true;
        M.call('beckon', S.engine.camera);
      }
      if (S.speedKmh() < 8 && near) {
        stopT += dt;
        M.rate = 0.3; // she comes to a car that stops for her
        const at = spot.pos.clone().lerp(S.fromTaxi(-1.5, 0, 0.1), Math.min(1, stopT * 0.22));
        at.y = S.ground(at.x, at.z, spot.pos.y);
        M.place(at, S.taxiPos().sub(at).setY(0).normalize());
        M.call('setWrong', M.p);
      } else M.rate = stopT > 0 ? -0.2 : 0;
      if (d > -6) return undefined;
      if (prayed) return 'win';
      if (stopT > 0.5 && M.p > 0.3) M.p = Math.max(M.p, 0.5);
      // no wai: there she is again, nearer the road
      missed++;
      M.log('passed without a wai', missed);
      M.warned = Math.max(M.warned, Math.min(2, missed));
      M.p = missed / chances;
      S.sfx('giggle', { position: M.head(), volume: 0.5, rate: 0.75 });
      if (missed >= chances) return 'lose';
      M.warnT = E.elapsed;
      alpha = 0;
      M.opacity(0);
      stand(Math.max(75, (S.speedKmh() / 3.6) * 6.5), missed === 1 ? -3.9 : -3.3);
      if (M.first) E.say([M.def.nudge]);
      return undefined;
    },
    async lastChance() {
      // at the glass, waiting for it
      const at = S.fromTaxi(-1.25, 0, -0.35);
      M.place(at, S.taxiPos().sub(at).setY(0).normalize());
      M.opacity(1);
      const keep = E.frame(() => M.place(S.fromTaxi(-1.25, 0, -0.35), S.fromTaxi(0, 0, -0.35).sub(S.fromTaxi(-1.25, 0, -0.35)).setY(0).normalize()));
      S.sfx('sting_reveal', { volume: 0.8 });
      const r = await qte(E, { kind: 'hold', action: 'pray', hold: 1.1, time: 2.6, slowmo: 0.7, dread: 1 });
      keep();
      if (!r.ok) return false;
      M.call('wai');
      S.sfx('wind_chime', { volume: 0.6 });
      M.c?.vanish?.(1.2);
      await E.wait(1.2);
      return 'escaped';
    },
    async win() {
      done = true;
      // she returns the wai; the song thins out behind the car, banana leaves stirring
      song?.stop?.(3);
      M.call('gaze', S.engine.camera);
      S.sfx('wind_chime', { position: M.head(), volume: 0.8, rate: 1.1, ref: 14 });
      S.sfx('bush_scrape', { position: spot.pos, volume: 0.4, rate: 0.7 });
      await E.wait(1.4);
      M.c?.vanish?.(2.2);
      await E.wait(2.3);
    },
    lose: (gentle) => caught(M, gentle, { sound: 'breath_neck' }),
  };
});
