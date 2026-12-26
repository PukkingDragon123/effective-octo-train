// far_lod.mjs in.glb out.glb <path of meshoptimizer's meshopt_simplifier.module.js>
// Adds a "<building>|far" node next to every "<building>|main" one: the same vertices with a
// simplified index list (about 1 cm error, tiny loose parts pruned). src/props/lib/buildings.js
// shows it from a few metres outside the building on. Run between build.py and gltfpack.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [src, dst, lib] = process.argv.slice(2);
const { MeshoptSimplifier: M } = await import(pathToFileURL(lib).href);
await M.ready;
const ERR = { spirit_thai: 0.006, spirit_twin: 0.006, spirit_chinese: 0.006, sala1: 0.01, sala2: 0.01, busstop: 0.01, congee: 0.01, village: 0.01 };
const SKIP = new Set(['stool']);
const b = readFileSync(src), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString('utf8'));
const bin = b.subarray(20 + n + 8);
const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }, C = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const read = (i) => {
  const a = j.accessors[i], v = j.bufferViews[a.bufferView], K = T[a.componentType], len = a.count * C[a.type];
  const o = (v.byteOffset || 0) + (a.byteOffset || 0);
  return new K(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + len * K.BYTES_PER_ELEMENT));
};
const add = [];
let off = Math.ceil(bin.length / 4) * 4;
const pad = off - bin.length;
const roots = j.scenes[0].nodes;
for (const ni of [...roots]) {
  const node = j.nodes[ni], [name, grp] = (node.name || '').split('|');
  if (grp !== 'main' || SKIP.has(name)) continue;
  const prims = [];
  let t0 = 0, t1 = 0;
  for (const p of j.meshes[node.mesh].primitives) {
    const idx = Uint32Array.from(read(p.indices)), pos = read(p.attributes.POSITION), nor = read(p.attributes.NORMAL), uv = read(p.attributes.TEXCOORD_0);
    const nv = pos.length / 3, at = new Float32Array(nv * 5);
    for (let i = 0; i < nv; i++) at.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
    const err = ERR[name] ?? 0.012;
    // a 30 degree normal change weighs about as much as the allowed position error, uv shifts a little
    const [out] = M.simplifyWithAttributes(idx, pos, 3, at, 5, [err * 0.5, err * 0.5, err * 0.5, err * 0.25, err * 0.25], null, Math.floor(idx.length / 3 * 0.1) * 3, err, ['ErrorAbsolute', 'Prune']);
    t0 += idx.length / 3; t1 += out.length / 3;
    if (!out.length) continue;
    const buf = Buffer.from(out.buffer, out.byteOffset, out.byteLength);
    j.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.length, target: 34963 });
    j.accessors.push({ bufferView: j.bufferViews.length - 1, componentType: 5125, count: out.length, type: 'SCALAR' });
    add.push(buf); off += buf.length;
    prims.push({ ...p, indices: j.accessors.length - 1 });
  }
  j.meshes.push({ name: name + '|far', primitives: prims });
  j.nodes.push({ ...node, name: name + '|far', mesh: j.meshes.length - 1 });
  roots.push(j.nodes.length - 1);
  console.log(name, t0, '->', t1);
}
j.buffers[0].byteLength = off;
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
const body = Buffer.concat([bin.subarray(0, bin.length), Buffer.alloc(pad), ...add]);
const h = Buffer.alloc(20); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + body.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16);
const h2 = Buffer.alloc(8); h2.writeUInt32LE(body.length, 0); h2.write('BIN\0', 4);
writeFileSync(dst, Buffer.concat([h, js, h2, body]));
