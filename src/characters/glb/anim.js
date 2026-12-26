// Base layer: AnimationMixer over the shared clips of public/assets/characters/anims.glb (motion capture from 100STYLE,
// plus a few CC0 Quaternius clips; tools/characters/motion/retarget.py). Modes map to clips with crossfades, locomotion is
// speed-synced, talking blends the talking variants in. No clip moves the fingers: hands rest open (Humanoid._fingers).
//   stand/idle  Idle_Loop | Idle_Tired | Idle_Old        talk   Idle_Talking_Loop / Sitting_Talking_Loop
//   walk        Walk_Loop | Walk_Tired | Walk_Old        run    Jog_Fwd_Loop   sprint Sprint_Loop
//   sit         Sitting_Idle_Loop | Sitting_Idle_Old     sitCar the same on the legs of Driving_Loop (derived)
//   drive/ride  Driving_Loop         crouch        Crouch_Idle_Loop / Crouch_Fwd_Loop
//   lie         Death01 (held at its end)          float / crawl / ceiling / hang: procedural over Idle
import * as THREE from 'three';
import { clamp } from '../../core/math.js';

const LOWER = new Set(['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']);

/** derived clips (cached per template) */
function derived(t) {
  if (t._derived) return t._derived;
  const mk = (name, upperClip, lowerClip) => {
    const up = t.clips.get(upperClip), lo = t.clips.get(lowerClip);
    if (!up || !lo) return null;
    const tracks = [];
    for (const tr of up.tracks) if (!LOWER.has(tr.name.split('.')[0])) tracks.push(tr.clone());
    for (const tr of lo.tracks) if (LOWER.has(tr.name.split('.')[0])) tracks.push(tr.clone());
    return new THREE.AnimationClip(name, up.duration, tracks);
  };
  t._derived = {
    SitCar: mk('SitCar', 'Sitting_Idle_Loop', 'Driving_Loop'),
    SitCarOld: mk('SitCarOld', 'Sitting_Idle_Old', 'Driving_Loop'),
    SitCarTalk: mk('SitCarTalk', 'Sitting_Talking_Loop', 'Driving_Loop'),
  };
  return t._derived;
}

const MODE_CLIP = {
  stand: 'Idle_Loop', idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop',
  sit: 'Sitting_Idle_Loop', sitCar: 'SitCar', drive: 'Driving_Loop', ride: 'Driving_Loop',
  crouch: 'Crouch_Idle_Loop', lie: 'Death01', float: 'Idle_Loop', crawl: 'Crouch_Idle_Loop', ceiling: 'Crouch_Idle_Loop', hang: 'Idle_Loop',
};
const OLD = { Idle_Loop: 'Idle_Old', Walk_Loop: 'Walk_Old', Sitting_Idle_Loop: 'Sitting_Idle_Old', SitCar: 'SitCarOld' };
const TIRED = { Idle_Loop: 'Idle_Tired', Walk_Loop: 'Walk_Tired' };
const TALK_CLIP = { Idle_Loop: 'Idle_Talking_Loop', Idle_Old: 'Idle_Talking_Loop', Idle_Tired: 'Idle_Talking_Loop', Sitting_Idle_Loop: 'Sitting_Talking_Loop', Sitting_Idle_Old: 'Sitting_Talking_Loop', SitCar: 'SitCarTalk', SitCarOld: 'SitCarTalk' };
// clip ground speed (m/s) for the 1.81 m template body; strides per loop of the recorded walks (footsteps)
const LOCO_SPEED = { Walk_Loop: 0.88, Walk_Tired: 0.63, Walk_Old: 0.55, Jog_Fwd_Loop: 3.3, Sprint_Loop: 5.6, Crouch_Fwd_Loop: 0.9 };
export const STRIDES = { Walk_Loop: 2, Walk_Tired: 2, Walk_Old: 2 };

export class AnimController {
  constructor(h) {
    this.h = h;
    this.t = h.t;
    this.mixer = new THREE.AnimationMixer(h.inner);
    this.acts = new Map();
    this.w = new Map(); // current weights
    this.want = new Map();
    this.mode = 'stand';
    this.blend = 0.4;
    this.speed = 0; // measured ground speed (m/s)
    this.talk = 0;
    this.talking = false;
    this.formal = false;
    this.phase = 0;
    this.clip = 'Idle_Loop';
    this.timeOffset = Math.random();
    // everybody has a tempo of their own, and a bearing: old, tired or plain
    this.tempo = 0.88 + Math.random() * 0.24;
    const L = h.look;
    this.style = L.old > 0.4 ? OLD : L.posture === 'slouch' ? TIRED : null;
    this.moodT = 15 + Math.random() * 30;
    this.mood = null;
  }
  clipOf(name) { return this.t.clips.get(name) || derived(this.t)[name] || null; }
  action(name) {
    let a = this.acts.get(name);
    if (a) return a;
    const clip = this.clipOf(name);
    if (!clip) return null;
    a = this.mixer.clipAction(clip);
    a.enabled = true;
    a.setEffectiveWeight(0);
    a.play();
    a.time = (this.timeOffset * clip.duration) % clip.duration;
    if (name === 'Death01') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    this.acts.set(name, a);
    this.w.set(name, 0);
    return a;
  }
  setMode(mode, opts = {}) {
    if (mode === 'idle') mode = 'stand';
    this.mode = mode;
    this.blend = opts.blend ?? (mode === 'sit' || mode === 'sitCar' ? 0.6 : 0.35);
    if (opts.formal !== undefined) this.formal = opts.formal;
    this.gait = opts.gait || null;
    if (mode === 'lie') { const a = this.action('Death01'); if (a) { a.reset(); a.play(); } }
  }
  /** base clip for the current mode/speed */
  baseClip() {
    const m = this.mode;
    let c = MODE_CLIP[m] || 'Idle_Loop';
    if (m === 'walk') c = this.gait === 'sprint' ? 'Sprint_Loop' : this.gait === 'run' ? 'Jog_Fwd_Loop' : 'Walk_Loop';
    else if (m === 'run') c = this.gait === 'sprint' ? 'Sprint_Loop' : 'Jog_Fwd_Loop';
    else if (m === 'crouch' && this.speed > 0.2) c = 'Crouch_Fwd_Loop';
    const st = this.style || (this.formal ? TIRED : null); // (a mourner's slow step)
    return (st && st[c]) || (m === 'stand' && this.mood) || c;
  }
  update(dt) {
    // standing for a while, somebody sinks into another stance and comes back out of it
    if (this.mode === 'stand' && !this.style && !this.h.look.ghost && (this.moodT -= dt) <= 0) {
      this.mood = this.mood ? null : 'Idle_Tired';
      this.moodT = this.mood ? 6 + Math.random() * 9 : 18 + Math.random() * 35;
      this.blend = 1.6;
    }
    const base = this.baseClip();
    this.clip = base;
    const kt = 1 - Math.exp(-dt / Math.max(0.05, this.blend) * 3);
    this.talk += ((this.talking ? 1 : 0) - this.talk) * (1 - Math.exp(-dt * 3));
    const talkClip = TALK_CLIP[base];
    this.want.clear();
    if (talkClip && this.talk > 0.01) {
      const k = this.talk * (this.style === OLD ? 0.5 : 0.7);
      this.want.set(base, 1 - k);
      this.want.set(talkClip, k);
    } else this.want.set(base, 1);
    if (!this.acts.has(base)) this.action(base);
    if (talkClip && this.talk > 0.01 && !this.acts.has(talkClip)) this.action(talkClip);
    let total = 0;
    for (const [name, a] of this.acts) {
      const target = this.want.get(name) ?? 0;
      let w = this.w.get(name) ?? 0;
      w += (target - w) * kt;
      if (w < 0.002 && target === 0) w = 0;
      this.w.set(name, w);
      a.enabled = w > 0;
      a.setEffectiveWeight(w);
      total += w;
      // locomotion: speed-synced playback
      const ls = LOCO_SPEED[name];
      if (ls) {
        const s = (this.h.scale || 1) * (this.h._legRatio || 1); // MakeHuman people: leg length vs the 1.81 m template
        a.timeScale = clamp(this.speed / (ls * s), 0.35, 2.2) * (this.h._gaitScale || 1);
      } else if (name !== 'Death01') a.timeScale = (this.h._animRate || 1) * this.tempo;
    }
    // normalise if blending left a gap (keeps the pose from sagging toward rest)
    if (total > 0 && total < 0.999) for (const [name, a] of this.acts) { const w = this.w.get(name); if (w > 0) a.setEffectiveWeight(w / total); }
    this.mixer.update(dt);
  }
  /** weight of locomotion clips (0..1) */
  get moving() {
    let w = 0;
    for (const n in LOCO_SPEED) w += this.w.get(n) || 0;
    return clamp(w, 0, 1);
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.h.inner); }
}
