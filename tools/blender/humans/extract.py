#!/usr/bin/env python3
# extract.py <out dir> <file.glb>...   licensed source heads / garments (GLB) -> npz, one welded triangle mesh per file,
# glTF axes (Y up, facing +Z):  v (n,3)  n (n,3)  t (m,3)  c (n,3) base colour per vertex (linear 0..1 as stored)  o (n) mesh index
import sys, os, io, json, struct, numpy as np
from PIL import Image
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def load(f):
    d = open(f, 'rb').read(); jl = struct.unpack('<I', d[12:16])[0]; g = json.loads(d[20:20 + jl]); b = d[28 + jl:]
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); t = CT[a['componentType']]; k = NC[a['type']]; st = v.get('byteStride') or 0
        if st and st != k * t().itemsize:
            r = np.lib.stride_tricks.as_strided(np.frombuffer(b, np.uint8, offset=o, count=st * (a['count'] - 1) + k * t().itemsize), (a['count'], k * t().itemsize), (st, 1)); r = np.frombuffer(r.tobytes(), t).reshape(-1, k)
        else: r = np.frombuffer(b, t, a['count'] * k, o).reshape(-1, k)
        return r.astype(np.float32) / np.iinfo(t).max if a.get('normalized') else r
    def img(ti):
        im = g['images'][g['textures'][ti]['source']]; v = g['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(b[o:o + v['byteLength']]))
    def mat(n):
        if 'matrix' in n: return np.array(n['matrix'], float).reshape(4, 4).T
        M = np.eye(4); x, y, z, w = n.get('rotation', [0, 0, 0, 1]); M[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(n.get('scale', [1, 1, 1])); M[:3, 3] = n.get('translation', [0, 0, 0]); return M
    out = []
    def walk(i, M):
        n = g['nodes'][i]; M = M @ mat(n)
        if 'mesh' in n:
            for p in g['meshes'][n['mesh']]['primitives']: out.append((n.get('name', ''), M, p))
        for c in n.get('children', []): walk(c, M)
    for r in g['scenes'][g.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    return g, acc, img, out


if __name__ == '__main__':
    for f in sys.argv[2:]:
        g, acc, img, prims = load(f); V, N, T, C, O = [], [], [], [], []; base = 0
        for k, (name, M, p) in enumerate(prims):
            v = acc(p['attributes']['POSITION']) @ M[:3, :3].T + M[:3, 3]
            t = (acc(p['indices']).reshape(-1, 3) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)).astype(np.int64)
            n = acc(p['attributes']['NORMAL']) @ np.linalg.inv(M[:3, :3]) if 'NORMAL' in p['attributes'] else np.zeros_like(v)
            n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); c = np.full((len(v), 3), .5)
            m = g['materials'][p['material']] if 'material' in p else {}
            bt = m.get('pbrMetallicRoughness', {}).get('baseColorTexture') or m.get('extensions', {}).get('KHR_materials_pbrSpecularGlossiness', {}).get('diffuseTexture')
            if bt and 'TEXCOORD_0' in p['attributes']:
                px = np.asarray(img(bt['index']).convert('RGB')).astype(np.float32) / 255; h, w = px.shape[:2]; uv = acc(p['attributes']['TEXCOORD_0']) % 1
                x = np.clip(uv[:, 0] * w - .5, 0, w - 1.001); y = np.clip(uv[:, 1] * h - .5, 0, h - 1.001); x0, y0 = x.astype(int), y.astype(int); fx, fy = (x - x0)[:, None], (y - y0)[:, None]
                x1, y1 = np.minimum(x0 + 1, w - 1), np.minimum(y0 + 1, h - 1)
                c = (px[y0, x0] * (1 - fx) + px[y0, x1] * fx) * (1 - fy) + (px[y1, x0] * (1 - fx) + px[y1, x1] * fx) * fy
            V.append(v); N.append(n); T.append(t + base); C.append(c); O.append(np.full(len(v), k)); base += len(v)
            print(os.path.basename(f)[:8], k, name[:28], len(v), 'verts', m.get('name', '')[:24], v.min(0).round(3), v.max(0).round(3))
        V, N, T, C, O = map(np.concatenate, (V, N, T, C, O))
        # weld by position (scans and sculpts come split into chunks / uv islands)
        ext = V.max() - V.min(); _, i, inv = np.unique(np.round(V / ext * 2e6).astype(np.int64), axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        T = inv[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; V, C, O = V[i], C[i], O[i]
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V)
        for k in range(3): np.add.at(N, T[:, k], fn)
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-20
        np.savez(os.path.join(sys.argv[1], os.path.basename(f)[:8] + '.npz'), v=V.astype(np.float32), n=N.astype(np.float32), t=T.astype(np.int32), c=C.astype(np.float32), o=O.astype(np.int16)); print('OK', len(V), len(T))
