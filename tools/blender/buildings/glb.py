"""Minimal GLB writer for tb.Builder output: one node per group, one primitive per material."""
import json
import struct
import numpy as np

# rects (u0, v0, u1, v1) of the stain atlas, v from the top (glTF); see pack_materials.py
DECALS = {
    'run_a': (0.0, 0.0, 0.5, 0.5), 'run_b': (0.5, 0.0, 1.0, 0.5), 'damp_low': (0.0, 0.5, 0.5, 0.75), 'damp_low2': (0.0, 0.75, 0.5, 1.0),
    'drip': (0.5, 0.5, 0.75, 1.0), 'rustrun': (0.75, 0.5, 0.875, 1.0), 'soot': (0.875, 0.5, 1.0, 1.0),
}


def write(path, buildings):
    """buildings: { name: finish() result } -> nodes 'name|group'"""
    J = dict(asset=dict(version='2.0', generator='tb'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], buffers=[])
    mats = {}
    blob = bytearray()

    def acc(a, comp, typ, target, norm=False, mm=False):
        while len(blob) % 4:
            blob.append(0)
        b = a.tobytes()
        J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b), target=target))
        blob.extend(b)
        d = dict(bufferView=len(J['bufferViews']) - 1, componentType=comp, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
        if norm:
            d['normalized'] = True
        if mm:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        J['accessors'].append(d)
        return len(J['accessors']) - 1
    for name, groups in buildings.items():
        for g, ms in groups.items():
            prims = []
            for m, x in ms.items():
                key = m + ('|2' if x['double'] else '')
                if key not in mats:
                    mats[key] = len(J['materials'])
                    # the dummy texture only stops gltfpack from dropping the UVs (materials.glb has the real maps)
                    J['materials'].append(dict(name=key, doubleSided=bool(x['double']), pbrMetallicRoughness=dict(baseColorTexture=dict(index=0))))
                C = np.concatenate([x['C'], np.ones((len(x['C']), 1))], 1)
                prims.append(dict(material=mats[key], indices=acc(x['I'].astype(np.uint32), 5125, 'SCALAR', 34963), attributes=dict(
                    POSITION=acc(x['P'].astype(np.float32), 5126, 'VEC3', 34962, mm=True), NORMAL=acc(x['N'].astype(np.float32), 5126, 'VEC3', 34962),
                    TEXCOORD_0=acc(x['UV'].astype(np.float32), 5126, 'VEC2', 34962), COLOR_0=acc((C * 65535 + .5).astype(np.uint16), 5123, 'VEC4', 34962, norm=True))))
            J['meshes'].append(dict(name=f'{name}|{g}', primitives=prims))
            J['nodes'].append(dict(name=f'{name}|{g}', mesh=len(J['meshes']) - 1))
            J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    import base64
    px = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==')
    while len(blob) % 4:
        blob.append(0)
    J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(px)))
    blob.extend(px)
    J['images'] = [dict(bufferView=len(J['bufferViews']) - 1, mimeType='image/png')]
    J['textures'] = [dict(source=0)]
    J['buffers'] = [dict(byteLength=len(blob))]
    js = json.dumps(J, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    while len(blob) % 4:
        blob.append(0)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
