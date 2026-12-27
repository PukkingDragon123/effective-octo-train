// กระสือ: a small warm glow between the banana trees, wet dripping. She hunts light and sound.
// Right: headlights off, slow, no horn, until she loses interest and drifts across the road in front of
// the dark car. Lights, speed or noise bring her out of the trees to the windshield.
import { runMonster, S, THREE, qte, onControl, caught } from '../monsters.js';
import { firstHint } from '../../systems/FirstHints.js';
import { lerp, damp } from '../../../core/math.js';

export const run = (E) => runMonster(E, 'krasue', (M) => {
  const t = M.taxi, k = () => M.c;
  let wet = null, calmT = 0, along = 62, lat = -13, hy = 2.2, honk = 0, shown = 0, free = false;
  const at = new THREE.Vector3();
  const put = (dt) => {
    const w = S.roadAhead(along, lat).pos;
    w.y += hy + Math.sin(E.elapsed * 1.1) * 0.12;
    if (dt === 0 || at.distanceTo(w) > 30) at.copy(w);
    else at.set(damp(at.x, w.x, 6, dt), damp(at.y, w.y, 6, dt), damp(at.z, w.z, 6, dt));
    const c = k();
    if (c.headOffset) c.root.position.copy(at).sub(c.headOffset);
    else M.place(at, S.taxiPos().sub(at).setY(0).normalize());
  };
  onControl(E, 'horn', (v) => v && (honk = 1));
  return {
    tell() {
      along = 62;
      put(0);
      M.call('setGlow', 0.15);
      wet = E.track(S.sfxLoop('wet_squelch', { object: M.c.root, volume: 0.5, ref: 9, rolloff: 0.7, reverb: 0.35 }));
      E.frame((dt) => !free && put(dt));
    },
    tellStep(dt, el) {
      along = Math.max(44, 62 - el * 2);
      M.call('setGlow', Math.min(1, 0.15 + el * 0.14)); // first only a light, moving between the trunks
    },
    reveal() {
      M.call('notice', S.engine.camera);
    },
    step(dt, el) {
      const lights = t.state.headlights !== 'off', kmh = S.speedKmh(), fast = kmh > 40, horn = !!t.state.horn || honk > 0;
      honk = Math.max(0, honk - dt);
      shown += dt;
      if (horn) calmT = 0;
      const ok = !lights && !fast && !horn;
      if (ok) calmT += dt;
      else calmT = Math.max(0, calmT - dt * 0.5);
      if (el > 2.2) M.rate = ok ? -0.14 : (lights ? 0.085 : 0) + (fast ? 0.05 : 0) + (horn ? 0.3 : 0);
      along = lerp(44, 7, M.p);
      lat = lerp(-11, -1.7, M.p ** 0.8);
      hy = lerp(2.3, 1.45, M.p);
      M.call('setHunger', M.p);
      M.call('setGlow', 1 + M.p * 0.6);
      return calmT > (M.first ? 6.5 : 8) ? 'win' : undefined;
    },
    warn(n) {
      if (n === 1) S.sfx('breath', { position: M.head(), volume: 0.9, rate: 0.8, ref: 8 });
      else S.sfx('giggle', { position: M.head(), volume: 0.9, rate: 0.85, ref: 8 });
      M.call('sniff');
    },
    async lastChance() {
      // her face at the glass, the insides dragging over the bonnet: hold the amulet up to her
      free = true;
      const c = k();
      // (the way still to go is kept in the car's own space: chasing a point on a moving car she trailed a metre behind it, inside the driver's head)
      // left of the wheel, so that the ring to hold is not over her face; a little of her own light comes back on it from the glass
      const AT = [-0.02, 1.3, -1.28], go = new THREE.Vector3(), q = new THREE.Quaternion();
      const lit = E.g.lightPool?.add({ position: S.fromTaxi(-0.02, 1.12, -0.9), color: 0xffb48a, intensity: 0.9, distance: 1.5, decay: 1.4, glow: false, scatter: 0, priority: 5 });
      t.root.getWorldQuaternion(q);
      M.head(go).sub(S.fromTaxi(AT[0], AT[1], AT[2])).applyQuaternion(q.clone().invert());
      const keep = E.frame((dt) => {
        go.multiplyScalar(Math.exp(-dt * 7));
        lit?.setPosition(S.fromTaxi(-0.02, 1.12, -0.9));
        const p = S.fromTaxi(AT[0], AT[1], AT[2]).add(go.clone().applyQuaternion(t.root.getWorldQuaternion(q)));
        if (c.headOffset) c.root.position.copy(p.sub(c.headOffset));
        else M.place(p, S.taxiPos().sub(p).setY(0).normalize());
      });
      S.sfx('sting_reveal', { volume: 1 });
      S.sfx('wet_squelch', { position: S.fromTaxi(0.2, 1, -1.4), volume: 1 });
      const r = await qte(E, { kind: 'hold', action: 'amulet', hold: 1.8, time: 3.2, slowmo: 0.75, dread: 1 });
      keep();
      lit?.remove();
      if (!r.ok) return false;
      S.sfx('amulet_hum', { volume: 0.8 });
      S.sfx('scream_far', { position: M.head(), volume: 0.8, rate: 1.4 });
      await this.away();
      return 'escaped';
    },
    async away() {
      free = true;
      const dir = S.roadAhead(0, 0).right.clone().multiplyScalar(-1).add(new THREE.Vector3(0, 0.3, 0));
      wet?.stop?.(1.5);
      if (M.c.flee) await M.c.flee(dir, 2.2);
      else await M.c.vanish?.(1.6);
    },
    async win() {
      // she has lost them: she floats over the dark road, right in front, never looking down, and is gone
      M.call('notice', null);
      M.call('sniff');
      M.call('setHunger', 0);
      const l0 = lat, a0 = along;
      let q = 0;
      await E.until((dt) => {
        q = Math.min(1, q + dt / 4.2);
        const e = q * q * (3 - 2 * q);
        lat = lerp(l0, 9, e);
        along = lerp(a0, 15, Math.min(1, e * 1.6));
        hy = lerp(hy, 1.9, 0.05);
        return q >= 1;
      }, 6);
      S.sfx('bush_scrape', { position: at.clone(), volume: 0.5 });
      free = true;
      wet?.stop?.(2);
      if (M.c.flee) await M.c.flee(S.roadAhead(0, 0).right.clone().add(new THREE.Vector3(0, 0.3, 0)), 2.4);
      else await M.c.vanish?.(1.8);
      if (t.state.headlights === 'off') firstHint('lightsOn');
    },
    lose: (gentle) => {
      free = true;
      return caught(M, gentle, { sound: 'wet_squelch' });
    },
  };
});
