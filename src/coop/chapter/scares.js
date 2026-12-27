// The things that happen to both of them at once. Upper half: what each side shows (EVENTS). Lower half: how the
// driver's game runs a scare (ACTS, called from the rides' beats in director.js): a warning, the shared moment, the price.
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { clamp } from '../../core/math.js';
import { wait, until } from '../../game/util.js';
import { createHumanoid } from '../../characters/index.js';
import { GlbHandRig } from '../../creatures/hand.js';
import * as stage from '../../game/encounters/stage.js';
import { taxiRoad } from '../../game/ride/fx.js';
import { dropOff } from '../../game/fork/Fork.js';
import { ground, yawTo } from '../../game/opening/common.js';
import { setLock } from '../../game/systems/CabControls.js';
import { startPrograms, warmDraws } from '../../render/programs.js';
import { setHeadlightBeam } from '../../render/index.js';
import { CHARACTERS } from '../../game/data/characters.js';
import { coffeeBag } from '../coffee.js';
import { CAST } from './index.js';
import { footprints } from './prints.js';
import { mateOf } from './clues.js';

const sfx = (id, o) => g.audio?.play?.(id, o);
const cab = (x, y, z) => ({ object: g.taxi.bodyInner, offset3: [x, y, z] });
const cabPoint = (x, y, z) => g.taxi.bodyInner.localToWorld(new THREE.Vector3(x, y, z));

// ---------------------------------------------------------------------------------------------- built ahead, out of sight
function figure(who, wear = {}) {
  const A = (CAST[who] || CHARACTERS[who]).appearance, h = createHumanoid({ ...A, outfit: { ...A.outfit, ...wear }, id: 'coop_' + who });
  h.setGroundFn?.((x, z) => ground(x, z));
  g.engine.scene.add(h.root);
  h.root.visible = false;
  return h;
}
/** The starved hand (the one from under the road), as big as a person's. */
function grip() {
  const rig = new GlbHandRig({ twitch: 0.55 });
  rig.mesh.scale.setScalar(0.098);
  rig.mesh.visible = false;
  g.taxi.bodyInner.add(rig.mesh);
  return { root: rig.mesh, rig, ready: new Promise((r) => rig.m.whenReady(r)), dispose: () => (rig.mesh.removeFromParent(), rig.dispose()) };
}
const MAKE = {
  1: { barefoot: () => figure('barefoot') },
  2: { fingers: grip },
  3: { dad: () => figure('khaoDad') },
  6: { // the two of them on foot, and a coffee nobody drinks (endings.js)
    ton: () => figure('player', { shoes: 'sandals' }), nat: () => figure('nat'),
    coffee: () => {
      const root = coffeeBag(), dispose = root.dispose;
      g.taxi.bodyInner.add(root);
      return { root, dispose };
    },
  },
};
/** What ride i will need: made and drawn once while the car stands at the garage or the road is empty. */
export async function prepare(s, i) {
  s.made ||= {};
  for (const [k, make] of Object.entries(MAKE[i] || {})) {
    await wait(0.3);
    if (!s.active) return;
    if (s.made[k]) continue;
    const x = (s.made[k] = make());
    s.offs.push(() => x.dispose());
    if (x.ready) await Promise.race([x.ready, wait(12)]);
    if (!s.active || s.made[k] !== x) return;
    startPrograms(x.root);
    await warmDraws([x.root], { batch: 6, wait: 3, limit: 3 });
    x.root.visible = false;
  }
}
/** The highest point of a pane at `z` along the car (cab space), wherever the glass is now. */
function topEdge(mesh, z) {
  const P = mesh.geometry.attributes.position, I = mesh.geometry.index, n = I ? I.count : P.count, best = new THREE.Vector3(0, -9, z);
  const M = g.taxi.bodyInner.matrixWorld.clone().invert().multiply(mesh.matrixWorld), v = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i < n; i += 3) {
    for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, I ? I.getX(i + j) : i + j).applyMatrix4(M);
    for (let j = 0; j < 3; j++) {
      const a = v[j], b = v[(j + 1) % 3];
      if ((a.z - z) * (b.z - z) > 0 || a.z === b.z) continue;
      const k = (z - a.z) / (b.z - a.z), y = a.y + (b.y - a.y) * k;
      if (y > best.y) best.set(a.x + (b.x - a.x) * k, y, z);
    }
  }
  return best;
}
const drop = (s, k) => {
  s.made?.[k]?.dispose();
  if (s.made) delete s.made[k];
};

// ---------------------------------------------------------------------------------------------- what each side shows
let lamps = 0;
export const SCARE_EVENTS = {
  /** Headlights and dash: 0 as they are, 1 failing, 2 dead. */
  lamps(s, v) {
    lamps = v;
    const L = g.taxi.lights;
    if (!s._lamps) {
      s._lamps = true;
      let t = 0, off = 0;
      s.onFrame((dt) => {
        const D = g.taxi.damage.lights, own = (D.L + D.R) / 2;
        if (lamps === 1) {
          if ((t -= dt) < 0) {
            off = off ? 0 : 1;
            t = off ? 0.05 + Math.random() * 0.12 : 0.1 + Math.random() * 0.5;
            if (off) sfx('electric_buzz', { ...cab(0, 0.8, -1.2), volume: 0.25, rate: 1.2 });
          }
          L.headDamage = off ? 1 : own;
        } else L.headDamage = lamps === 2 ? 1 : own;
      }, 9);
      // with the headlights dead the friend's torch is their lamp: past the bonnet it falls on the road like a motorbike's
      let beam = false;
      const dir = new THREE.Vector3();
      const asBeam = (l, on) => {
        beam = on;
        if (on) return setHeadlightBeam(l, 0, true);
        l.decay = plain.decay;
        l.angle = plain.angle;
        l.penumbra = plain.penumbra;
      };
      const plain = { decay: s.torch.light.decay, angle: s.torch.light.angle, penumbra: s.torch.light.penumbra };
      s.onFrame(() => {
        const T = s.torch, l = T.light, on = lamps === 2 && T.lit > 0.01 && T.far > 5;
        if (on !== beam) asBeam(l, on);
        if (!on) return;
        const p = l.position;
        dir.copy(l.target.position).sub(p).normalize();
        if (dir.z < -0.3) p.addScaledVector(dir, Math.max(0, (p.z + 2.5) / -dir.z));
        p.y = 0.95;
        l.target.position.copy(p).addScaledVector(dir.setY((dir.y - 0.1) * 0.5), 5);
        l.intensity = 680 * T.lit;
      }, 58);
      s.offs.push(() => {
        lamps = 0;
        if (beam) asBeam(s.torch.light, false);
        L.headDamage = 0;
        g.taxi.setCabinOverride(null);
      });
    }
    if (v === 2) sfx('spark', { ...cab(0, 0.7, -1.2), volume: 0.5 });
    if (v === 0) sfx('switch_click', { ...cab(0.2, 0.8, -0.7), volume: 0.6 });
    g.taxi.setCabinOverride(v === 2 ? 0 : null);
  },
  /** A barefoot man at the left edge of the road, v metres ahead; he only turns his head after them. 0: gone. */
  barefoot(s, v) {
    const h = s.made?.barefoot;
    if (!h) return;
    if (!v) return drop(s, 'barefoot');
    const r = stage.roadAhead(v, -3.05);
    h.root.position.copy(r.pos);
    h.root.rotation.set(0, r.yaw + Math.PI * 0.72, 0);
    h.setMode('stand');
    h.setGhost({ still: 0.9, stare: 1, noBlink: 1, headPitch: 0.14 }, 100);
    h.lookAt(g.taxi.anchors.driverEye, { speed: 1.4, unlimited: true });
    h.root.visible = true;
    const off = g.engine.onUpdate(() => {
      if (s.made?.barefoot === h && stage.aheadOf(h.root.position) > -30) return;
      queueMicrotask(off);
      drop(s, 'barefoot');
    }, 20);
    s.offs.push(off);
  },
  /** Something strikes the car: 0 the friend's door, 1 the left rear door, 2 the guardrail on the left front wing. */
  blow(s, v) {
    const at = [[-0.86, 0.72, -0.1], [-0.86, 0.75, 0.85], [-0.8, 0.6, -1.7]][v] || [-0.86, 0.7, 0];
    g.taxi.damage.hit({ point: cabPoint(...at), speed: v === 2 ? 4.8 : 3.4, rail: v === 2 });
    g.cameraRig.shake(0.3);
    if (v < 2) {
      sfx('knock_trunk', { ...cab(...at), volume: 0.9, rate: 0.8 });
      g.taxi.addGlassMark(v ? 'rl' : 'fl', 'handprint', new THREE.Vector2(v ? 0.45 : 0.4, 0.45), { size: 1, angle: v ? 0.4 : -0.25 });
    }
  },
  /** A hand from outside over the top edge of the friend's window: 1 there, 0 letting go. It rides up and down with the glass. */
  fingers(s, v) {
    const w = s.made?.fingers;
    if (!w) return;
    if (!v) return (w.off = true);
    const { rig, root } = w, pane = g.taxi.glass.panes.fl, cabin = g.taxi.bodyInner, at = topEdge(pane.mesh, -0.02);
    const N = new THREE.Vector3(), U = new THREE.Vector3(), q = cabin.getWorldQuaternion(new THREE.Quaternion()).invert();
    pane.rect(new THREE.Vector3(), N, U);
    N.applyQuaternion(q);
    U.applyQuaternion(q);
    if (N.x > 0) N.negate(); // out of the car
    if (U.y < 0) U.negate();
    const palm = N.clone().negate();
    cabin.add(root);
    root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(U, palm), U, palm));
    root.position.copy(at).addScaledVector(U, -0.094).addScaledVector(N, 0.016);
    pane.mesh.attach(root);
    const home = root.position.clone(), down = pane.mesh.worldToLocal(cabin.localToWorld(at.clone().sub(U))).sub(pane.mesh.worldToLocal(cabin.localToWorld(at.clone())));
    rig.setCurl({ i: -0.05, m: -0.1, r: 0, p: 0.05, t: 0.1 }, 100);
    rig.spreadT = 0.6;
    sfx('scratch_glass', { ...cab(-0.75, 1.3, 0), volume: 0.45, rate: 0.6 });
    let t = 0, up = 0, tap = 2.4, held = false;
    const off = g.engine.onUpdate((dt) => {
      if (s.made?.fingers !== w) return queueMicrotask(off);
      t += dt;
      up = clamp(up + (w.off ? (t > 0.35 ? -dt / 0.5 : 0) : dt / 0.9));
      if (w.off && held) (held = false), (t = 0), rig.setCurl({ i: 0.05, m: 0, r: 0.1, p: 0.15, t: 0.1 }, 9);
      if (!w.off && !held && up > 0.92) {
        held = true;
        rig.setCurl({ i: 0.66, m: 0.7, r: 0.68, p: 0.62, t: 0.35 }, 7);
        sfx('bone_crack', { ...cab(-0.75, 1.2, 0), volume: 0.16, rate: 1.5 });
      }
      if (held && (tap -= dt) < 0) { // one finger after the other takes a better hold
        tap = 1.6 + Math.random() * 1.4;
        ['p', 'r', 'm', 'i'].forEach((f, i) => setTimeout(() => held && (rig.setCurl({ [f]: 0.38 }, 14), setTimeout(() => held && rig.setCurl({ [f]: 0.74 }, 16), 110)), i * 90));
      }
      const k = up * up * (3 - 2 * up);
      root.position.copy(home).addScaledVector(down, 0.32 * (1 - k));
      root.visible = true;
      rig.update(dt);
      if (w.off && up <= 0) drop(s, 'fingers');
    }, 57);
    s.offs.push(off);
  },
  /** The lock pins of all four doors jump up or fall. */
  pins(s, v) {
    for (const [i, x] of [[0, -0.8], [1, 0.8]]) setTimeout(() => s.active && sfx('glovebox', { ...cab(x, 1, v ? 0.4 : -0.1), volume: 0.8, rate: 0.75 + i * 0.05, variant: 0 }), i * 130);
  },
  /** The customer bends forward between the two seats for v seconds; 7 seconds: his face turned to the driver, 8: to the friend. */
  lean(s, v) {
    const p = s.pax;
    if (!p?.seated) return;
    p.leanIn(v);
    if (!v) return;
    sfx('breath_neck', { ...cab(0, 1.15, 0.45), volume: 0.7 });
    const h = p.humanoid, base = p._seatBase;
    if (v === 8) {
      if (!s._friendEye) {
        g.taxi.bodyInner.add((s._friendEye = new THREE.Object3D()));
        s._friendEye.position.set(-0.36, 1.12, 0.1);
        s.offs.push(() => s._friendEye.removeFromParent());
      }
      p._lookT = v + 1; // (he looks nowhere else meanwhile)
      h.lookAt(s._friendEye, { speed: 1.4, unlimited: true });
    } else p._lookT = 0;
    if (p.mid || p.seatId !== 'rearCenter') return;
    // from the middle of the seat he comes straight forward, as far as the two backrests
    p.mid = true;
    s.onFrame(() => {
      if (!p.seated || h.disposed) return;
      const k = p._lean.cur;
      if (k > 1e-3) h.root.position.set(base.x, base.y - 0.04 * k, base.z - 0.4 * k);
      if (Math.abs(k - p._leanWas) > 1e-3) h.setGhost({ stretch: 0.06 * k, still: 0.75 * (1 - k) }, 6);
      p._leanWas = k;
    }, 1);
  },
  /** Interference on the radio (tenths). */
  radio(s, v) {
    g.audio?.radio?.setStatic?.(v / 10);
  },
  /** The cabin goes dark and cold (1), and comes back (0). */
  cold(s, v) {
    const t = g.taxi;
    t.setCabinOverride(v ? 0 : null);
    t.setFog('windshield', v ? 0.35 : 0);
    if (v === 2) {
      t.glass.fillFog?.('windshield', 0.55);
      t.addGlassMark('windshield', 'handprint', new THREE.Vector2(0.44, 0.4), { size: 1, angle: 0.15 });
      g.cameraRig.shake(0.16);
      sfx('sting_low', { volume: 0.55 });
    }
  },
  /** She hums, and the wheels run quieter. */
  hum(s, v) {
    s._hum?.stop?.(1.5);
    s._hum = v ? g.audio?.loop?.('lullaby_hum', { object: s.pax?.humanoid.root || g.taxi.bodyInner, volume: 0.6 }) : null;
    if (v && !s._humOff) s.offs.push((s._humOff = () => s._hum?.stop?.(0.2)));
  },
  /** Her father stands in the mist beyond the gate with a torch: 1 there, 0 gone with her. */
  dad(s, v) {
    const h = s.made?.dad;
    if (!h) return;
    if (!v) {
      s._dadLight?.remove?.();
      s._dadLight = null;
      return drop(s, 'dad');
    }
    const d = dropOff('left'), at = g.world.road.sample(d.id, Math.min(g.world.road.length(d.id) - 3, d.s + 17)), p = at.pos.clone().addScaledVector(at.right, 0.6);
    p.y = ground(p.x, p.z);
    h.root.position.copy(p);
    h.root.rotation.set(0, yawTo(p, g.world.road.sample(d.id, d.s).pos), 0);
    h.setMode('stand');
    h.root.visible = true;
    s._dadLight = g.lightPool.add({ kind: 'lantern', color: 0xffd9a0, position: p.clone().add(new THREE.Vector3(0, 1.05, 0)).addScaledVector(at.tangent, -0.45), intensity: 5, distance: 13, glow: { size: 0.3, opacity: 0.9 }, priority: 6 });
    s.offs.push(() => s._dadLight?.remove?.());
  },
  /** Wet prints behind the child wherever she walks: 1 on, 0 they dry up. */
  prints(s, v) {
    if (!v) return void (s._prints = s._prints?.stop());
    const h = s.pax?.humanoid;
    if (h && !s._prints) s.offs.push((s._prints = footprints(h)).remove);
    // no breath and no cold on the glass beside her: the friend says so out loud
    const p = s.pax;
    let done = false;
    s.onFrame(() => {
      if (done || !p?.seated) return;
      if (s.pax !== p) return (done = true);
      g.taxi.setFog(p.pane, 0);
    }, 1);
  },
  /** The one who got out has walked far enough: the lamps drop for a moment, and there is only road. */
  vanish(s) {
    const L = SCARE_EVENTS;
    L.lamps(s, 2);
    s.after(0.12, () => {
      const h = (s.old || s.pax)?.humanoid;
      if (h) h.root.visible = false;
      L.dad(s, 0);
      L.prints(s, 0);
    });
    s.after(0.55, () => L.lamps(s, 0));
  },
  /** v 1: he raises his hand to her; 2: the customer waves to the two in front. */
  wave(s, v) {
    const h = v === 1 ? s.made?.dad : s.old?.humanoid || s.pax?.humanoid;
    h?.play?.('wave', { side: 'R' })?.catch?.(() => {});
    // the living only sit and look; the dead raise a hand to the dead (each sees this only of the other one)
    if (v === 2 && s.mate) mateOf(s)?.humanoid.play?.('wave', { side: 'L' })?.catch?.(() => {});
  },
};

// ---------------------------------------------------------------------------------------------- how the driver's game runs them
const moving = (kmh = 18, secs = 25) => until(() => g.taxi.speedKmh > kmh && taxiRoad()?.id === 'main', secs);

export const ACTS = {
  /** Ride 2: the headlights die. He keeps the car rolling, the friend's torch is the only light. */
  async lights2(N) {
    const { host, step, say } = N;
    await step(moving());
    host.ev('lamps', 1);
    await step(say('flicker2'));
    host.ev('lamps', 2);
    host.ev('barefoot', Math.max(45, Math.min(95, Math.round(g.taxi.speedKmh * 1.4))));
    host.say('dark2');
    // the torch burns while the friend holds it up
    const was = host.friend.torch, off = g.engine.onUpdate(() => {
      const B = host.together?.now;
      if (B?.kind === 'both') host.torch.set(B.on);
    }, 13);
    const r = await host.both('lights');
    off();
    await step();
    host.torch.set(was);
    if (!r.ok) {
      host.ev('blow', 0);
      host.tire?.(0.15);
      await step(wait(0.7));
    }
    host.ev('lamps', 1);
    await step(wait(0.9));
    host.ev('lamps', 0);
    await step(say(r.ok ? 'ok2' : 'bad2'));
  },

  /** Ride 3: she asks for a name. The halves say: not from the driver, and the radio from the friend. */
  async name3(N) {
    const { host, step, say } = N, t = g.taxi;
    let song = false;
    const off = g.engine.onUpdate(() => (song ||= t.state.radioOn), 5);
    const r = await say('ask3name');
    off();
    N.named = r?.choices?.name === 'nat';
    await step(wait(2.5));
    if (song || t.state.radioOn) await step(say('song3'));
  },
  /** Ride 3: the pins jump up by themselves, a hand comes over the friend's window. */
  async doors3(N) {
    const { host, step, say } = N, t = g.taxi;
    await step(moving());
    setLock(true);
    await step(wait(0.8));
    setLock(false);
    host.ev('pins', 1);
    await step(say('lock3'));
    setLock(true);
    await step(wait(1.1));
    setLock(false);
    host.ev('pins', 1);
    host.ev('fingers', 1);
    t.setControl('window', { window: 'fl', amount: 0.34 }, { reach: false });
    host.say('grip3');
    let shut = 0;
    const off = g.engine.onUpdate((dt) => {
      const B = host.together?.now, d = B?.prompt?.p ?? 0, f = B?.p ?? 0;
      t.state.doors.rl = 0.12 * (1 - d) * (0.8 + 0.2 * Math.sin(g.engine.time * 23));
      if ((shut -= dt) < 0) {
        shut = 0.3;
        t.setControl('window', { window: 'fl', amount: 0.34 * (1 - f) }, { reach: false });
      }
    }, 13);
    const r = await host.both(N.named ? 'doorsNamed' : 'doors');
    off();
    t.state.doors.rl = 0;
    host.ev('fingers', 0);
    t.setControl('window', { window: 'fl', amount: 0 }, { reach: false });
    if (!r.ok) {
      t.openDoor('rl', 0.5, 0.25);
      host.ev('blow', 1);
      host.tire?.(0.15);
      setTimeout(() => host.active && t.openDoor('rl', 0, 0.35), 1100);
    }
    setTimeout(() => host.active && setLock(true), 1300);
    await step(wait(r.ok ? 1 : 0.4));
    await step(say(r.ok ? 'ok3' : 'bad3'));
  },

  /** Ride 4: she counts to ten. No brake; the friend counts along. */
  async count4(N) {
    const { host, step, say } = N;
    await step(say('ask4count'));
    await step(moving(14, 12));
    const said = host.say('count4');
    const r = await host.both('count');
    await step(r.ok ? Promise.race([said, wait(6)]) : wait(0.3));
    if (!r.ok) {
      host.ev('cold', 2);
      host.tire?.(0.12);
      setTimeout(() => host.active && host.ev('cold', 0), 5000);
    }
    await step(host.say(r.ok ? 'ok4' : 'bad4'));
  },
  /** Ride 4: she hums her father's song and his eyes close. The friend shakes him awake. */
  async sleep4(N) {
    const { host, step, say } = N, t = g.taxi;
    await step(moving());
    host.ev('hum', 1);
    await step(say('drowsy4'));
    const r = host.sleep ? await host.sleep({ secs: 9 }) : { woken: true };
    await step();
    host.ev('hum', 0);
    if (!r.woken) {
      host.ev('blow', 2);
      t.physicsSim.v *= 0.55;
    }
    await step(wait(0.5));
    await step(host.say(r.woken ? 'ok4b' : 'bad4b'));
    await step(wait(1));
    await step(say('slept4'));
  },

  /** Ride 5: his question, for one of them only. */
  ask5first: (N) => still(N, N.first),
  ask5second: (N) => still(N, N.first === 'driver' ? 'friend' : 'driver'),
  /** Both answer unseen. "Do not answer for each other" is on both halves. */
  async answer5(N) {
    const { host, step, say } = N;
    await step(say('also5'));
    await step(wait(1));
    host.ev('lean', 16);
    const r = await host.pick('answer');
    await step();
    N.told = [r.driver, r.friend].some((k) => k === 'yes' || k === 'no');
    await step(say(N.told ? 'told5' : r.driver && r.friend ? 'self5' : 'hush5'));
  },
  /** The radio starts by itself; both keep a hand on the amulet until it stops. He is gone when it does. */
  async radio5(N) {
    const { host, step } = N, t = g.taxi;
    await step(moving(10, 10));
    t.setControl('radio', false, { reach: false });
    await step(wait(1.2));
    t.setControl('radio', true, { reach: false });
    host.ev('radio', 9);
    host.ev('cold', 1);
    host.ev('lean', 22);
    host.say('radio5');
    const r = await host.both(N.told ? 'amuletLong' : 'amulet');
    await step();
    if (!r.ok) {
      host.ev('cold', 2);
      host.tire?.(0.2);
      await step(wait(1.2));
    }
    t.setControl('radio', false, { reach: false });
    host.ev('radio', 0);
    host.tell('gone');
    host.ev('cold', 0);
    N.left = true;
    await step(wait(2.2));
    if (!r.ok) await step(host.say('cold5'));
    await step(host.say('gone5'));
  },
};

async function still(N, who) {
  const { host, step } = N;
  await step(until(() => !g.dialogue.busy, 30));
  host.ev('lean', who === 'driver' ? 7 : 8);
  await step(wait(1.2));
  await step(host.whisper(who, who === 'driver' ? 'still5_d' : 'still5_f'));
  await step(wait(1.5));
}
