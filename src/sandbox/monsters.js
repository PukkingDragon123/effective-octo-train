// The seven monsters, for modelling and animation QA (docs/MONSTERS.md).
//   ?who=<id>[,<id>...]|all  &view=full|face|grab|lod|lineup
//   &clip=<name> &t=<sec> (freeze that clip there; without t it plays) &over=<clip> &k=0..1 (grabPose) &speed=1
//   &light=road|headlights|studio  &dist= &yaw=deg (turn the monster) &cam=x,y,z &look=x,y,z &fov= &motion=<ghost motion>
//   &ent=1 (use the behaviour class from index.js, not just the GLB) &bg=0 (plain dark floor instead of the test road)
//   &morph=name:0.5,name2:1  &hide=<mesh / material name regexp>  &lod=0|1
// A monster whose GLB does not exist yet is skipped with a note. window.__mon = { <id>: { ent, glb } }
import * as THREE from 'three';
import { paintedMaterial } from '../render/index.js';
import { buildTestSet, addStreetlight, applyEnv } from './vehicle-common.js';
import * as C from '../creatures/index.js';
import { MonsterGLB, preloadMonsters, monsterReady, MONSTER_IDS } from '../creatures/MonsterGLB.js';

const FACTORY = { pret: 'createPret', sueaSaming: 'createSueaSaming', krasue: 'createKrasue', khwaiThanu: 'createKhwaiThanu', kongKoi: 'createKongKoi', nangTani: 'createNangTani', yaiSpeed: 'createYaiSpeed' };
const SPACING = { pret: 3.2, sueaSaming: 3.4, khwaiThanu: 3.4, krasue: 1.8, kongKoi: 1.6, nangTani: 1.8, yaiSpeed: 1.6 };
const V = (s, d) => (s ? new THREE.Vector3(...s.split(',').map(Number)) : d);

export default async function ({ engine, cameraRig, params }) {
  const P = (k, d) => params.get(k) ?? d;
  const view = P('view', 'full'), light = P('light', 'road');
  const all = P('who', view === 'lineup' ? 'all' : 'pret');
  const who = all === 'all' ? MONSTER_IDS : all.split(',');
  const scene = engine.scene;
  applyEnv(params, { hour: 23, rain: 0, fog: light === 'studio' ? 0.02 : 0.18, wet: 0.5 });
  if (P('bg', light === 'studio' ? '0' : '1') !== '0') {
    buildTestSet(scene);
    if (light === 'road') {
      addStreetlight(scene, new THREE.Vector3(-4.6, 0, 1.2), 1, 34);
      addStreetlight(scene, new THREE.Vector3(5.2, 0, -26), -1, 30);
    }
  } else {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), paintedMaterial({ color: 0x3a3835, roughness: 0.9, wet: 0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
  }
  const spot = (color, i, pos, at, angle = 0.6, shadow = false) => {
    const s = new THREE.SpotLight(color, i, 60, angle, 0.6, 1.6);
    s.position.copy(pos);
    s.target.position.copy(at);
    s.castShadow = shadow;
    if (shadow) {
      s.shadow.mapSize.set(1024, 1024);
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.02;
      s.shadow.camera.near = 0.3;
      s.shadow.camera.far = 30;
    }
    scene.add(s, s.target);
    return s;
  };

  await preloadMonsters(who);
  const ents = (window.__mon = {});
  const row = who.filter((id) => {
    if (monsterReady(id)) return true;
    console.info(`[monsters sandbox] ${id}: no GLB yet, skipped`);
    return false;
  });
  const xs = {};
  if (view === 'lineup') {
    let x = -row.reduce((s, id) => s + (SPACING[id] || 2), 0) / 2;
    for (const id of row) {
      xs[id] = x + (SPACING[id] || 2) / 2;
      x += SPACING[id] || 2;
    }
  }
  const yaw = (Number(P('yaw', 0)) * Math.PI) / 180;
  const spd = Number(P('speed', 1));
  for (const id of row) {
    let ent = null, glb = null;
    const at = new THREE.Vector3(xs[id] || 0, id === 'krasue' ? 1.55 : 0, 0);
    if (view === 'grab' || P('ent') === '1') {
      try {
        ent = C[FACTORY[id]]?.() || null;
        glb = ent?.m || null;
        if (ent && !ent.root.parent) scene.add(ent.root);
        // `face` is a world direction: toward the camera (+Z)
        ent?.placeAt?.(at, new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)));
      } catch (e) {
        console.warn('[monsters sandbox]', id, e);
        ent = null;
      }
    }
    if (!ent) {
      glb = new MonsterGLB(id);
      glb.root.position.copy(at);
      glb.root.rotation.y = Math.PI + yaw;
      scene.add(glb.root);
      const m = glb;
      engine.onUpdate((dt) => m.step(dt * spd), 22);
    }
    ents[id] = { ent, glb };
    if (!glb) continue;
    await glb.ready;
    const clip0 = params.get('clip'), t = params.get('t');
    const clip = clip0 || (ent ? null : glb.clips.find((c) => /idle|drift|float/i.test(c)) || glb.clips[0]);
    if (clip && clip !== 'none') {
      if (t !== null) glb.pose(clip, Number(t));
      else glb.play(clip, { fade: 0 });
    }
    if (P('over')) glb.playOver(P('over'), { fade: 0 });
    if (P('motion')) glb.setGhostMotion(P('motion'), { instant: true });
    for (const kv of (P('morph') || '').split(',').filter(Boolean)) glb.setMorph(kv.split(':')[0], Number(kv.split(':')[1]));
    if (P('hide')) glb.root.traverse((o) => o.isMesh && new RegExp(P('hide')).test(o.name + '|' + o.material.name) && (o.layers.mask = 0));
    if (P('lod') && view !== 'lod') glb.setLod(Number(P('lod')));
    if (view === 'grab') ent?.grabPose?.(Number(P('k', 1)));
  }

  // a second copy in LOD 1 next to the hero
  const first = row[0], g0 = first ? ents[first].glb : null;
  if (view === 'lod' && g0) {
    g0.setLod(0);
    const b = g0.lib.box, w = Math.max(1, b.max.x - b.min.x) * 0.65;
    g0.root.position.x -= w;
    const m1 = new MonsterGLB(first);
    m1.root.position.copy(g0.root.position).x += 2 * w;
    m1.root.rotation.copy(g0.root.rotation);
    scene.add(m1.root);
    m1.setLod(1);
    if (params.get('t') !== null) m1.pose(g0.clip, Number(params.get('t')));
    else if (g0.clip) m1.play(g0.clip, { fade: 0 });
    engine.onUpdate((dt) => m1.step(dt), 22);
  }

  // ---- framing: what the bones say
  const box = g0 ? g0.lib.box : new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  const h = box.max.y - Math.min(0, box.min.y);
  const head = new THREE.Vector3(0, first === 'krasue' ? 1.55 : h * 0.92, 0);
  if (g0) {
    // (a behaviour class first settles into its place: hovering, bowed, reaching)
    const e0 = ents[first].ent;
    if (e0?.step) for (let i = 0; i < 45; i++) e0.step(1 / 30);
    else g0.step(1 / 60);
    g0.root.updateMatrixWorld(true);
    const hb = g0.bone('faceAnchor') || g0.bone('face') || g0.bone('head') || g0.bone('Head');
    if (hb) hb.getWorldPosition(head);
  }
  let cam, look, fov = 38;
  if (view === 'lineup') {
    cam = new THREE.Vector3(0, 1.9, Number(P('dist', 12)));
    look = new THREE.Vector3(0, 2.3, 0);
    fov = 56;
  } else if (view === 'face') {
    const d = Number(P('dist', h > 3 ? 1.1 : 0.62));
    cam = head.clone().add(new THREE.Vector3(0.1 * d, 0.02, d));
    look = head.clone();
    fov = 34;
  } else if (view === 'grab') {
    cam = new THREE.Vector3(0, first === 'pret' ? 1.35 : Math.min(1.5, head.y + 0.02), Number(P('dist', 1.4)));
    look = head.clone().setX(0);
    fov = 60;
  } else {
    const cy = first === 'krasue' ? 1.2 : h * 0.5 + Math.max(0, head.y - h * 0.95); // (one that hangs in the air is framed higher)
    const d = Number(P('dist', Math.max(h * 1.75, 2.6) * (view === 'lod' ? 1.25 : 1)));
    cam = new THREE.Vector3(d * 0.12, first === 'pret' ? 1.6 : cy + 0.15, d);
    look = new THREE.Vector3(0, cy, 0);
  }
  cam = V(params.get('cam'), cam);
  look = V(params.get('look'), look);
  const eye = new THREE.Object3D();
  eye.position.copy(cam);
  scene.add(eye);
  const l = look.clone().sub(cam);
  cameraRig.attach(eye, null, { yaw: Math.atan2(-l.x, -l.z), pitch: Math.atan2(l.y, Math.hypot(l.x, l.z)) });
  cameraRig.fovBase = Number(P('fov', fov));

  // ---- light
  const close = view === 'face' || view === 'grab';
  const T = close ? head : look;
  if (light === 'studio') {
    const s = close ? 1 : Math.max(1, h * 0.62);
    spot(0xfff0dc, 15 * s * s, T.clone().add(new THREE.Vector3(1.5, 1.4, 2.0).multiplyScalar(s)), T, 0.9, true);
    spot(0xa8bcd8, 9 * s * s, T.clone().add(new THREE.Vector3(-2.2, 0.3, 1.2).multiplyScalar(s)), T, 0.9);
    spot(0xffd9b0, 20 * s * s, T.clone().add(new THREE.Vector3(-1.0, 1.6, -2.0).multiplyScalar(s)), T, 0.9);
  } else if (light === 'headlights') {
    for (const sx of [-0.62, 0.62]) spot(0xfff2dc, 17, new THREE.Vector3(sx, 0.75, 9), new THREE.Vector3(sx * 1.1, 0.9, -4), 0.5, sx > 0);
    if (close) spot(0xfff2dc, 1.6, T.clone().add(new THREE.Vector3(0.6, -0.7, 1.6)), T, 0.8);
  } else if (close) {
    // cab light: a weak warm lamp under the eye line and cold night from the side
    spot(0xffc890, 1.5, T.clone().add(new THREE.Vector3(0.85, -0.2, 0.95)), T, 0.9, true);
    spot(0x8ea6c8, 2.2, T.clone().add(new THREE.Vector3(-1.4, 0.7, 0.1)), T, 0.9);
  }
  return {};
}
