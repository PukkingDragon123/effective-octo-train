// เปรต: metres of starved body among the roadside trees. Tell: a thin high whistle from above.
// Right: keep driving, eyes on the road; it bows after the car and stays behind. Stop for it, or look up
// into its face, and in held jumps it is beside the car, the neck coming down to the passenger window:
// eyes down, hold the amulet. Fail, and the pinhole mouth tears wide.
import * as Creatures from '../../../creatures/index.js';
import { runMonster, S, THREE, qte, rand } from '../monsters.js';

export const run = (E) => runMonster(E, 'pret', (M) => {
  let spot = null, lampAt = null, lamp = null, lowering = false, cried = -9, lookT = 0, stopT = 0;
  const cabHead = () => S.fromTaxi(-0.4, 1.4, 0);
  const cry = (o = {}) => {
    if (M.c?.whistle) M.c.whistle({ volume: 0.8, ...o });
    else S.sfx('scream_far', { position: M.head(), volume: 0.4, rate: 1.7 });
  };
  return {
    async make() {
      // (the sculpted version is built in slices between frames, before anything is placed)
      if (Creatures.pretGeometry && Creatures.prebuildSculpts) await Creatures.prebuildSculpts(() => Creatures.pretGeometry()).catch(() => {});
      return Creatures.createPret?.();
    },
    tell() {
      spot = S.roadAhead(Math.max(160, (S.speedKmh() / 3.6) * 13), -rand(6.4, 7.6));
      const face = spot.right.clone().addScaledVector(spot.tangent, -0.7).normalize();
      if (M.c.standAt) M.c.standAt(spot.pos, face);
      else M.place(spot.pos, face);
      M.call('setGhostMotion', 'stopMotion', { instant: true });
      M.opacity(0);
      M.call('lookAt', cabHead);
      // a little cold light among the trunks: enough for a shape in the fog
      lampAt = E.track(new THREE.Object3D());
      lampAt.position.copy(spot.pos).add(new THREE.Vector3(0, 2.2, 0)).addScaledVector(spot.right, 1.6);
      S.engine.scene.add(lampAt);
      lamp = E.track(S.tempLight({ object: lampAt, color: 0x9fb0c8, intensity: 0, distance: 10, decay: 1.6, flicker: 'none', glow: false, priority: 5 }));
    },
    tellStep(dt, el) {
      if (el - cried > 4.2) {
        cried = el;
        cry({ volume: 0.7 });
      }
    },
    ready: () => S.aheadOf(spot.pos) < 120,
    step(dt, el) {
      const d = S.distTo(spot.pos), c = M.c;
      const a = Math.min(1, (c.opacity ?? 1) + dt * 0.6);
      M.opacity(a);
      lamp?.setIntensity?.(1.6 * a);
      if (el - cried > 7 || cried > el + 1) {
        cried = el;
        cry({ volume: d < 60 ? 1 : 0.75 });
      }
      if (!lowering && d < 80) {
        lowering = true;
        M.call('lowerHead', cabHead, { duration: 9, dist: 2.4 });
        M.call('setGhostMotion', 'tiltHold');
      }
      // up into its face, or straight at it once the head has come down (the road itself is further off its line)
      const looking = d < 75 && (S.isLooking(M.head(), 5) || (S.lookPitchDeg() > 5 && S.isLooking(M.head(), 16)));
      const stopped = d < 48 && S.speedKmh() < 7;
      lookT = looking ? lookT + dt : 0;
      stopT = stopped ? stopT + dt : 0;
      M.rate = looking ? 0.42 : stopped ? 0.24 : -0.12;
      return S.aheadOf(spot.pos) < -26 ? 'win' : undefined;
    },
    warn(n) {
      E.whisper({ who: 'voice', th: n === 1 ? 'หิว…' : 'หิว… เหลือเกิน…', en: n === 1 ? 'Hungry…' : 'So… hungry…', tone: 'whisper' }, M.head());
      cry({ volume: 1, rate: 1 + n * 0.05 });
    },
    async lastChance() {
      const c = M.c;
      S.sfx('sting_reveal', { volume: 1 });
      M.opacity(1);
      M.call('setGhostMotion', 'nightmare');
      c.maxStretch = 5;
      const jump = () => {
        const pos = S.fromTaxi(-3.0, 0, -0.6);
        pos.y = S.ground(pos.x, pos.z, pos.y);
        const face = S.taxiPos().sub(pos).setY(0).normalize();
        if (c.standAt) c.standAt(pos, face);
        else M.place(pos, face);
      };
      jump();
      let jt = 0;
      E.frame((dt) => {
        jt += dt;
        if (jt > 0.42 && M.phase === 'last') {
          jt = 0;
          jump(); // keeps pace, but only in held frames
        }
      });
      cry({ volume: 1, ref: 5, rate: 1.15 });
      M.call('lowerHead', () => S.fromTaxi(-1.05, 1.3, -0.15), { duration: 2.2, dist: 0.35 });
      M.taxi.setFog?.('fl', 0.5);
      E.cleanup(() => M.taxi.setFog?.('fl', 0.12));
      const r = await qte(E, {
        kind: 'still', action: 'amulet', hold: 3.2, time: 8.5, grace: 1.2, tolerance: 0.6, dread: 1,
        ok: () => S.lookPitchDeg() < 4 && !S.isLooking(M.head(), 22),
      });
      if (!r.ok) return false;
      S.sfx('amulet_hum', { volume: 0.7 });
      cry({ volume: 0.8, rate: 0.82 });
      await M.call('raiseHead', 1.6);
      await M.c.vanish?.(1.2);
      return 'escaped';
    },
    async win() {
      // left behind, still bowing after the car in the mirror, its whistle dropping away
      M.call('setGhostMotion', 'watcher');
      cry({ volume: 0.8, rate: 0.8 });
      await E.wait(rand(3, 4));
      await M.c.vanish?.(2.2);
    },
    async lose(gentle) {
      const c = M.c;
      if (!gentle) return; // DEATHS.pret takes it from here
      M.call('lowerHead', () => S.engine.camera.getWorldPosition(new THREE.Vector3()), { duration: 0.7, dist: 0.26, steps: true });
      await E.wait(0.7);
      M.call('openMouth', 0.55, 5);
      M.call('grabPose', 1);
      S.sfx('scream_far', { synth: true, position: M.head(), volume: 1, rate: 1.25 });
      S.sfx('scare_hit', { volume: 1 });
      S.cameraRig.shake(0.9);
      await E.wait(0.9);
      M.call('openMouth', 0, 4);
      M.call('grabPose', 0);
      await M.call('raiseHead', 0.6);
      await c.vanish?.(0.8);
    },
  };
});
