"""giantHandGround.raw.glb -> public/assets/creatures/giantHandGround.glb:  python3 pack_ground.py <raw.glb> <out.glb>
gltfpack drops the texture coordinates of a material that has no picture. The game puts its own road and soil photographs on this
model, so a 1 pixel picture holds the place while packing (MonsterGLB replaces both materials)."""
import base64, json, struct, subprocess, sys, tempfile
raw, out = sys.argv[1:3]
b = open(raw, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); body = b[28 + n:]
png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='); body += b'\0' * (-len(body) % 4)
j['bufferViews'].append({'buffer': 0, 'byteOffset': len(body), 'byteLength': len(png)}); body += png + b'\0' * (-len(png) % 4)
j['images'] = [{'bufferView': len(j['bufferViews']) - 1, 'mimeType': 'image/png'}]; j['textures'] = [{'source': 0}]; j['buffers'][0]['byteLength'] = len(body)
for m in j['materials']: m.setdefault('pbrMetallicRoughness', {})['baseColorTexture'] = {'index': 0}
h = json.dumps(j).encode(); h += b' ' * (-len(h) % 4)
with tempfile.NamedTemporaryFile(suffix='.glb') as t:
    t.write(struct.pack('<III', 0x46546C67, 2, 28 + len(h) + len(body)) + struct.pack('<II', len(h), 0x4E4F534A) + h + struct.pack('<II', len(body), 0x004E4942) + body); t.flush()
    subprocess.run(['npx', '--yes', 'gltfpack@0.21.0', '-i', t.name, '-o', out, '-cc', '-kn', '-km', '-vpf', '-vtf'], check=True)
j = open(out, 'rb').read(); assert b'TEXCOORD_0' in j, 'texture coordinates lost'
