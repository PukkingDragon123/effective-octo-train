// เสือสมิง: a voice he knows calls from the forest. Then two eyes, keeping pace with the car between the trunks.
// It fears light. Right: say nothing, high beams on it and hold them there, eyes on it, until it gives up,
// stands like a man, and is gone. Dark, or looked away from, it is nearer.
import { runMonster, S, THREE, qte, caught } from '../monsters.js';
import { firstHint } from '../../systems/FirstHints.js';
import { lerp, damp } from '../../../core/math.js';

export const run = (E) => runMonster(E, 'sueaSaming', (M) => {
  const t = M.taxi;
  let side = -1, sideT = -1, along = 46, latK = 1, holdT = 0, pad = 0, crossed = false, free = false, answered = false;
  const need = M.first ? 8 : 10;
  const voiceAt = new THREE.Object3D();
  S.engine.scene.add(E.track(voiceAt));
  const calls = [
    { th: 'ไอ้หนู… จอดรถก่อน', en: 'Boy… stop the car.' },
    { th: 'อั๊วเอง… อั๊วอยู่ตรงนี้ มารับอั๊วหน่อย', en: 'It’s me… I’m over here. Come and fetch me.' },
  ];
  const mimic = async (i) => {
    const c = S.CHARACTERS?.ahKong || {};
    E.g.dialogue?.setSpeaker?.('kongFalse', { nameTH: c.nameTH || 'อากง', nameEN: c.nameEN || 'Ah Kong', voice: { ...(c.voice || { gender: 'm', age: 78 }), ghost: 0.35 }, object: voiceAt });
    M.log('the voice calls');
    await Promise.race([E.say([{ who: 'kongFalse', ...calls[i] }]), E.wait(7)]);
  };
  const place = (dt) => {
    sideT = damp(sideT, side, 1.7, dt || 1);
    const lat = sideT * lerp(3.0, 7.6, latK);
    const w = S.roadAhead(along, lat);
    M.place(w.pos, w.tangent.clone());
    voiceAt.position.copy(w.pos).setY(w.pos.y + 1.2);
    M.call('setGait', S.speedKmh() < 7 ? 'creep' : S.speedKmh() < 18 ? 'walk' : 'run', S.speedKmh() / 3.6);
  };
  return {
    tellMax: 19,
    kongDelay: 5.6, // the forest speaks first; then the real one, over the radio
    tell() {
      M.opacity(0);
      along = 46;
      place(0);
      E.frame((dt) => !free && place(dt));
      S.sfx('tiger_call', { position: voiceAt.position.clone(), volume: 0.8, ref: 24, reverb: 0.5 });
      E.wait(1.4).then(() => mimic(0));
    },
    reveal() {
      M.opacity(1);
      M.call('setEyeShine', 1);
      M.call('lookAt', S.engine.camera);
      along = 30;
      S.sfx('tiger_growl', { object: M.c.root, volume: 0.9, ref: 10 });
      // it calls once more: he can answer, or keep his mouth shut
      E.wait(3.5).then(async () => {
        if (!E.alive || M.phase !== 'pressure') return;
        await mimic(1);
        if (!E.alive || M.phase !== 'pressure') return;
        const r = await E.say([{
          who: 'player', th: '', en: '', tone: 'thought',
          choice: { id: 'suea_call', timeout: 5, defaultKey: 'silent', options: [{ key: 'answer', th: 'อากงเหรอ', en: 'Ah Kong?' }, { key: 'silent', th: '…', en: '(say nothing)' }] },
        }]);
        if (r?.choices?.suea_call === 'answer' && M.phase === 'pressure') {
          answered = true;
          M.p = Math.min(0.95, M.p + 0.3);
          M.log('he answered');
          S.sfx('tiger_growl', { object: M.c.root, volume: 1, rate: 0.85 });
        }
      });
    },
    step(dt, el) {
      const high = t.state.headlights === 'high';
      const eyes = S.isLooking(M.head(), 30);
      const stopped = S.speedKmh() < 6;
      const held = high && eyes;
      if (held) holdT += dt;
      else holdT = Math.max(0, holdT - dt * 0.3);
      if (el > 2.4) M.rate = held ? -0.085 : (high ? 0.05 : 0.09) + (eyes ? 0 : 0.04) + (stopped ? 0.05 : 0) + (answered ? 0.02 : 0);
      along = damp(along, lerp(26, 6.5, M.p), 1.6, dt);
      latK = damp(latK, 1 - M.p * 0.9, 1.6, dt);
      M.call('setEyeShine', high ? 1 : 0.6);
      if (held && (pad -= dt) <= 0) {
        pad = 2.4;
        M.call('flinch', 0.6 + 0.4 * Math.random());
        S.sfx('tiger_growl', { object: M.c.root, volume: 0.5, rate: 1.1, ref: 9 });
      }
      if (!crossed && holdT > need * 0.45) {
        crossed = true; // over the road in three bounds, out of the beam and back into it on the other side
        side = 1;
        M.log('crosses');
        S.sfx('bush_scrape', { object: M.c.root, volume: 0.9 });
      }
      return holdT > need ? 'win' : undefined;
    },
    warn(n) {
      S.sfx(n === 1 ? 'tiger_growl' : 'tiger_roar', { object: M.c.root, volume: 1, ref: 10 });
      if (n === 2 && !M.first) firstHint('highBeam');
    },
    async lastChance() {
      S.sfx('tiger_roar', { volume: 1 });
      free = true;
      let near = 0;
      const keep = E.frame((dt) => {
        // reared up in the road before the bonnet, whole in the windshield, and coming on (closer, the roof cut its head off)
        near = Math.min(1, near + dt / 1.4);
        const p = S.fromTaxi(-0.1, 0.1, -5.4 + 1.9 * near * near);
        M.place(p, S.taxiPos().sub(p).setY(0).normalize());
      });
      M.call('pounce');
      S.cameraRig.shake(0.7);
      const was = t.state.headlights;
      const r = await qte(E, { kind: 'press', action: 'highBeam', time: 1.7, slowmo: 0.45, dread: 1 });
      keep();
      if (!r.ok) return false;
      if (t.state.headlights !== 'high') t.setControl('headlights', 'high', { source: 'qte' });
      void was;
      M.call('flinch', 1);
      S.sfx('tiger_growl', { volume: 1, rate: 1.2 });
      free = false;
      along = 9;
      holdT = Math.max(holdT, need * 0.4);
      return 'again';
    },
    async win() {
      // it stops at the edge of the light, gets up on its hind legs like a man, looks, and bounds away
      free = true;
      const spot = S.roadAhead(Math.max(16, along + (S.speedKmh() / 3.6) * 1.6), side * 5.2);
      M.place(spot.pos, S.taxiPos().sub(spot.pos).setY(0).normalize());
      M.call('setGait', 'idle', 0);
      M.call('stand');
      await E.wait(2.4);
      S.sfx('tiger_roar', { object: M.c.root, volume: 1, ref: 16, reverb: 0.4 });
      await E.wait(0.7);
      S.sfx('branch_crack', { object: M.c.root, volume: 0.8 });
      const out = spot.right.clone().multiplyScalar(side);
      const go = M.c.stalkTo?.(spot.pos.clone().addScaledVector(out, 14), 9);
      await Promise.race([Promise.resolve(go), E.wait(1.6)]);
      await M.c.vanish?.(0.9);
    },
    lose: (gentle) => {
      free = true;
      return caught(M, gentle, { sound: 'tiger_roar', dist: 0.55, from: 2.2 });
    },
  };
});
