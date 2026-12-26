// ควายธนู: a buffalo of burnt bamboo, resin and red thread, sent by somebody. Tell: hooves, bamboo creaking,
// embers over the road. It stands in the lane, paws, and charges. Right: no horn, hold the lane, and swerve
// at the last moment; past the car it falls apart into sticks. Horn = it charges at once, harder.
import { runMonster, S, THREE, qte, onControl, caught } from '../monsters.js';
import { particles } from '../../../render/index.js';
import { damp, clamp } from '../../../core/math.js';

export const run = (E) => runMonster(E, 'khwaiThanu', (M) => {
  const t = M.taxi;
  const LANE = -1.55;
  let mode = 'stand', d = 150, lat = LANE, bull = 9, hooves = null, embers = null, pawT = 1.5, waitT = 0;
  let angry = false, hits = 0, dodged = false, asked = false, push = 0, base = null;
  const pos = new THREE.Vector3();
  const world = (ahead, l) => S.roadAhead(ahead, l);
  const setAt = (ahead) => {
    const w = world(Math.max(-30, ahead), lat);
    pos.copy(w.pos);
    M.place(w.pos, w.tangent.clone().multiplyScalar(ahead > -2 ? -1 : 1));
  };
  const myLat = () => t.physicsSim?.lateral ?? LANE;
  const charge = (why) => {
    if (mode === 'charge') return;
    mode = 'charge';
    M.log('charges', why);
    M.call('setGait', 'charge', bull);
    S.sfx('buffalo_bellow', { position: pos.clone(), volume: 1, rate: angry ? 1.12 : 1, ref: 14 });
    hooves ||= E.track(S.sfxLoop('hooves_run', { object: M.c.root, volume: 1, ref: 10, rolloff: 0.8 }));
  };
  onControl(E, 'horn', (v) => {
    if (!v || M.phase !== 'pressure' || mode === 'over') return;
    M.p = Math.max(M.p, 0.5);
    if (!angry) M.log('horn');
    angry = true;
    bull = 13;
    charge('horn');
  });
  const swerve = async () => {
    asked = true;
    const side = myLat() < 0.4 ? 'right' : 'left'; // toward the free lane
    M.log('swerve?', side, 'gap', d.toFixed(0));
    const r = await qte(E, { kind: 'steer', dirs: [side], time: angry ? 0.95 : 1.35, slowmo: 0.3, dread: 0.9 });
    if (!E.alive) return;
    if (r.ok) {
      dodged = true;
      push = side === 'right' ? 2.1 : -2.1; // his hands do the rest of it
      E.g.cameraRig?.shake?.(0.3);
      S.sfx('tyres_gravel_roll', { object: t.root, volume: 0.9, rate: 1.3 });
    }
  };
  E.frame((dt) => {
    if (Math.abs(push) < 0.02) return;
    const k = push - damp(push, 0, 5, dt);
    push -= k;
    try {
      const r = world(0, 0).right;
      t.physicsSim.pos.addScaledVector(r, k);
    } catch (e) {
      push = 0;
    }
  });
  return {
    sudden: true, // (each hit is its own warning)
    maxTime: 120,
    tell() {
      base = world(170, LANE);
      d = 170;
      setAt(d);
      M.opacity(0);
      M.call('setEmber', 0.25);
      S.sfx('bamboo_creak', { position: pos.clone().setY(pos.y + 1), volume: 1, ref: 22 });
    },
    tellStep(dt, el) {
      // it waits further on: hooves shifting on the asphalt, bamboo creaking
      setAt((d = Math.max(130, 175 - el * 4)));
      pawT -= dt;
      if (pawT <= 0) {
        pawT = 2.6;
        S.sfx(el > 4 ? 'buffalo_bellow' : 'bamboo_creak', { position: pos.clone().setY(pos.y + 1), volume: 0.9, ref: 22, rate: 0.9 });
      }
    },
    reveal() {
      M.opacity(1);
      M.call('setEmber', 0.7);
      M.call('lookAt', S.engine.camera);
      base = world(d, LANE);
      try {
        embers = E.track(particles.emit('embers', { object: M.c.root, offset: new THREE.Vector3(0, 1.1, 0), radius: 0.8, intensity: 0.8 }));
      } catch (e) {
        /* the model carries its own embers */
      }
    },
    step(dt) {
      const v = S.speedKmh() / 3.6;
      M.rate = 0;
      if (mode === 'stand') {
        waitT += dt;
        d = S.aheadOf(base.pos);
        M.place(base.pos, base.tangent.clone().negate());
        pos.copy(base.pos);
        pawT -= dt;
        if (pawT <= 0) {
          pawT = 1.7;
          M.call('paw');
          S.sfx('bamboo_creak', { position: pos.clone().setY(pos.y + 1), volume: 0.8, ref: 14 });
        }
        if (d < 92 || waitT > 9) charge(d < 92 ? 'near' : 'waited');
        return undefined;
      }
      if (mode === 'charge') {
        d -= (v + bull) * dt;
        // it follows the car across the road until it is too close to turn: swerve early and it swerves too
        if (d > 24) lat = damp(lat, clamp(myLat(), -2.4, 2.4), 2.2, dt);
        setAt(d);
        M.call('setEmber', 0.7 + 0.3 * clamp(1 - d / 90, 0, 1));
        if (d < 27 && !asked) swerve();
        if (d < 2.2) {
          const miss = dodged || Math.abs(myLat() - lat) > 1.75;
          mode = 'past';
          if (miss) {
            M.log('dodged', dodged ? 'swerve' : 'steered clear');
            return 'win';
          }
          hits++;
          M.log('hit', hits);
          S.sfx('scare_hit', { volume: 1 });
          S.sfx('buffalo_bellow', { volume: 1 });
          S.cameraRig.shake(1);
          try {
            t.damage?.hit?.({ point: S.fromTaxi(0.3, 0.7, -2.05), speed: hits > 1 ? 9 : 6, solid: true });
            t.physicsSim.v *= 0.35;
          } catch (e) {
            /* cosmetic */
          }
          if (hits >= 2) return 'lose';
          M.p = 0.72;
          M.warned = 2;
          if (M.first) E.say([{ who: 'kongRadio', th: 'มันจะวกกลับมาอีก! รอให้มันเข้ามาใกล้ ๆ แล้วหักหลบ!', en: 'It’s coming round again! Let it get close, then swerve!' }]);
        }
        return undefined;
      }
      if (mode === 'past') {
        // through and round again: it goes by, and is up ahead in the lane once more
        d -= (v + 12) * dt;
        setAt(d);
        if (d < -28) {
          d = 105;
          asked = dodged = false;
          angry = false;
          bull = 9;
          mode = 'charge';
          lat = LANE;
          setAt(d);
          M.log('again');
          S.sfx('buffalo_bellow', { position: pos.clone(), volume: 1, ref: 16 });
        }
      }
      return undefined;
    },
    async win() {
      // it goes by the window in a roar of hooves and comes apart: bamboo, nails, sparks over the road
      mode = 'over';
      const run = E.frame((dt) => {
        d -= (S.speedKmh() / 3.6 + bull) * dt;
        setAt(d);
      });
      await E.wait(0.75);
      run();
      hooves?.stop?.(0.15);
      embers?.setIntensity?.(0.2);
      const p = pos.clone();
      const at = (id, o) => S.sfx(id, { position: p, ref: 9, ...o });
      at('bamboo_creak', { volume: 1, rate: 1.25 });
      at('branch_crack', { volume: 1 });
      at('branch_crack', { volume: 0.8, rate: 0.75, delay: 0.14 });
      at('spark', { volume: 0.8, delay: 0.1 });
      if (M.c.burst) await Promise.race([M.c.burst(), E.wait(3)]);
      else await M.c.vanish?.(0.8);
      await E.wait(1);
    },
    lose: (gentle) => {
      mode = 'over';
      hooves?.stop?.(0.3);
      return caught(M, gentle, { sound: 'buffalo_bellow', dist: 0.6, from: 2.4 });
    },
  };
});
