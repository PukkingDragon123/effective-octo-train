// Wet footprints. The shape is the walker's own sole, cut from the character's mesh and pressed flat: no drawn picture.
import * as THREE from 'three';
import { g } from '../../game/context.js';
import { paintedMaterial } from '../../render/index.js';
import { ground } from '../../game/opening/common.js';

const MAX = 60, STEP = 0.34, WIDE = 0.055;

/** The part of the mesh that touches the ground under one foot, flat, toes toward -Z, in metres. */
function soleOf(h) {
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  let best = null;
  h.root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    if (!pos || !idx) return;
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      low = Math.min(low, pos.getY(i));
      high = Math.max(high, pos.getY(i));
    }
    const tall = high - low;
    if (best && low > best.low + 0.02) return;
    const out = [];
    for (let i = 0; i < idx.count; i += 3) {
      v.forEach((p, k) => p.fromBufferAttribute(pos, idx.getX(i + k)));
      if (v.some((p) => p.y > low + 0.011 * Math.max(1, tall) || p.x < 0)) continue;
      for (const p of v) out.push(p.x, 0, p.z);
    }
    if (out.length > 60 && (!best || out.length > best.out.length)) best = { low, out, tall };
  });
  if (!best) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(best.out, 3));
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(new THREE.Vector3()), size = geo.boundingBox.getSize(new THREE.Vector3());
  geo.translate(-c.x, 0, -c.z);
  geo.scale(0.19 / size.z, 1, 0.19 / size.z);
  const n = geo.attributes.position.count, up = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) up[i * 3 + 1] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Leave prints behind h while it walks on the ground. stop(): no new ones; remove(): all gone. */
export function footprints(h) {
  const geo = soleOf(h);
  if (!geo) return { stop() {}, remove() {} };
  const mat = paintedMaterial({ color: 0x07090a, roughness: 0.06, transparent: true, opacity: 0.62, brush: 0, dirt: 0, puddles: 0, side: THREE.DoubleSide, name: 'wetPrint' });
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = mat.polygonOffsetUnits = -4;
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.count = 0;
  mesh.frustumCulled = false;
  g.engine.scene.add(mesh);
  const last = h.root.getWorldPosition(new THREE.Vector3()), at = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Object3D();
  let n = 0, on = true;
  const off = g.engine.onUpdate(() => {
    if (!on || h.disposed || h._seated) return void (h._seated && h.root.getWorldPosition(last));
    h.root.getWorldPosition(at);
    d.subVectors(at, last).setY(0);
    const far = d.length();
    if (far < STEP) return;
    last.copy(at);
    if (far > 1.5) return;
    d.divideScalar(far);
    const side = n % 2 ? 1 : -1;
    m.position.set(at.x - d.z * WIDE * side, 0, at.z + d.x * WIDE * side);
    m.position.y = ground(m.position.x, m.position.z) + 0.034; // (the asphalt lies 2.5 cm above the ground)
    m.rotation.set(0, Math.atan2(-d.x, -d.z), 0);
    m.scale.set(side, 1, 1);
    m.updateMatrix();
    mesh.setMatrixAt(n++ % MAX, m.matrix);
    mesh.count = Math.min(n, MAX);
    mesh.instanceMatrix.needsUpdate = true;
    g.audio?.play?.('wet_squelch', { position: at, volume: 0.12, rate: 1.7 });
  }, 24);
  return {
    stop() {
      on = false;
    },
    remove() {
      off();
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}
