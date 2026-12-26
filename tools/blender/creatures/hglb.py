# A small GLB writer (numpy, no Blender): skinned meshes with morphs, PBR materials with WebP pictures, translation-only rest
# skeleton (every bone rests with identity rotation, so clips store plain model-space deltas), animations. Blender frame in, glTF frame out.
import json, struct, io, os, subprocess, tempfile, numpy as np
from PIL import Image
f32 = np.float32
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)      # (x, y, z) -> (x, z, -y)
cv = lambda v: np.asarray(v, float) @ C.T
CT = {'f': 5126, 'H': 5123, 'I': 5125, 'B': 5121}


def quat(R):
    """rotation matrix -> (x, y, z, w)"""
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        return np.array([(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(R)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = np.sqrt(max(1e-12, 1 + R[i, i] - R[j, j] - R[k, k])) * 2
    q = np.zeros(4)
    q[i], q[3], q[j], q[k] = s / 4, (R[k, j] - R[j, k]) / s, (R[j, i] + R[i, j]) / s, (R[k, i] + R[i, k]) / s
    return q


class GLB:
    def __init__(s):
        s.bin, s.views, s.acc, s.nodes, s.meshes, s.mats, s.imgs, s.tex, s.anims = bytearray(), [], [], [], [], [], [], [], []
        s._img = {}

    def view(s, b, target=None):
        while len(s.bin) % 4:
            s.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(s.bin), 'byteLength': len(b)}
        if target:
            v['target'] = target
        s.bin += b
        s.views.append(v)
        return len(s.views) - 1

    def add(s, a, typ, dt='f', target=None, norm=False, mm=False):
        a = np.ascontiguousarray(a, {'f': np.float32, 'H': np.uint16, 'I': np.uint32, 'B': np.uint8}[dt])
        d = {'bufferView': s.view(a.tobytes(), target), 'componentType': CT[dt], 'count': len(a), 'type': typ}
        if norm:
            d['normalized'] = True
        if mm:
            d['min'], d['max'] = np.atleast_1d(a.min(0)).tolist(), np.atleast_1d(a.max(0)).tolist()
        s.acc.append(d)
        return len(s.acc) - 1

    def image(s, path, quality=88, size=None, lossless=False):
        k = (path, quality, size)
        if k not in s._img:
            im = Image.open(path)
            im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') and 'A' in im.getbands() else 'RGB')
            if size:
                im = im.resize((size, size) if np.isscalar(size) else size, Image.LANCZOS)
            f = io.BytesIO()
            im.save(f, 'WEBP', quality=quality, method=5, lossless=lossless, exact=True)
            s.imgs.append({'mimeType': 'image/webp', 'bufferView': s.view(f.getvalue()), 'name': os.path.basename(path)[:-4]})
            s.tex.append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(s.imgs) - 1}}})
            s._img[k] = len(s.tex) - 1
        return s._img[k]

    def material(s, name, col=None, nor=None, orm=None, rough=.6, metal=0.0, color=(1, 1, 1), alpha=0, double=False, nstr=1.0, q=(86, 86, 76), size=None, emis=None, emap=None):
        p = {'baseColorFactor': [*map(float, color), 1.0], 'roughnessFactor': float(1 if orm else rough), 'metallicFactor': float(metal)}
        m = {'name': name, 'pbrMetallicRoughness': p}
        if col:
            p['baseColorTexture'] = {'index': s.image(col, q[0], size)}
        if orm:
            i = s.image(orm, q[2], size)
            p['metallicRoughnessTexture'] = {'index': i}
            m['occlusionTexture'] = {'index': i}
        if nor:
            m['normalTexture'] = {'index': s.image(nor, q[1], size), 'scale': nstr}
        if alpha:
            m['alphaMode'], m['alphaCutoff'] = 'MASK', alpha
        if double:
            m['doubleSided'] = True
        if emis:
            m['emissiveFactor'] = list(map(float, emis))
        if emap:
            m['emissiveTexture'] = {'index': s.image(emap, 84)}
        s.mats.append(m)
        return len(s.mats) - 1

    def save(s, path, scene_nodes, skin):
        g = {'asset': {'version': '2.0', 'generator': 'effective-octo-train hglb.py'}, 'scene': 0, 'scenes': [{'nodes': scene_nodes}], 'nodes': s.nodes, 'meshes': s.meshes, 'materials': s.mats, 'textures': s.tex,
             'images': s.imgs, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], 'accessors': s.acc, 'bufferViews': s.views, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}
        if skin:
            g['skins'] = [skin]
        if s.anims:
            g['animations'] = s.anims
        while len(s.bin) % 4:
            s.bin.append(0)
        g['buffers'] = [{'byteLength': len(s.bin)}]
        j = json.dumps(g, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(s.bin)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(s.bin), b'BIN\0') + bytes(s.bin))


def simplify(P, N, U, idx, ratio, err=.05, node=None):
    """meshoptimizer's simplifier (attribute aware) through node: returns a new index list on the same vertices"""
    d = tempfile.mkdtemp()
    np.asarray(P, f32).tofile(d + '/p')
    np.concatenate([np.asarray(N, f32), np.asarray(U, f32)], 1).astype(f32).tofile(d + '/a')
    np.asarray(idx, np.uint32).tofile(d + '/i')
    js = f"""import {{MeshoptSimplifier as S}} from '{node}/node_modules/meshoptimizer/index.js';import fs from 'fs';
const r=(f,T)=>{{const b=fs.readFileSync('{d}/'+f);return new T(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}};await S.ready;
const p=r('p',Float32Array),a=r('a',Float32Array),i=r('i',Uint32Array);const [o,e]=S.simplifyWithAttributes(i,p,3,a,5,[.35,.35,.35,.6,.6],null,Math.floor(i.length*{ratio}/3)*3,{err},[]);
fs.writeFileSync('{d}/o',Buffer.from(new Uint32Array(o).buffer));"""
    open(d + '/s.mjs', 'w').write(js)
    subprocess.check_call(['node', d + '/s.mjs'])
    return np.fromfile(d + '/o', np.uint32)
