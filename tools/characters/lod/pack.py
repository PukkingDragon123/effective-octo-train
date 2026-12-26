#!/usr/bin/env python3
"""Writes the index lists of bake.js into the character pack:  pack.py <bake.txt> <full mh.json> <full mh.bin> <out dir>
Bodies and clothes keep every vertex (fitting and normals need the dense mesh) and get triN / triF; hair, teeth, tongue and
lashes keep only the vertices that are drawn. The old low-poly bodies (lod_*) go: the far lists share the near vertices."""
import base64, json, sys
import numpy as np

txt, jin, bin_, out = sys.argv[1:5]
B = json.loads(next(l[4:] for l in open(txt) if l.startswith('JSON')))
M = json.load(open(jin)); buf = open(bin_, 'rb').read()
T = {'f32': np.float32, 'i16': np.int16, 'u16': np.uint16, 'u32': np.uint32, 'u8': np.uint8, 'i8': np.int8}
arr = lambda d: np.frombuffer(buf, T[d['t']], d['n'], d['o'])
idx = lambda s: np.frombuffer(base64.b64decode(s), np.uint32)
new = {}  # python id of a section dict -> array

def sec(a):
    d = {'o': 0, 'n': int(a.size), 't': next(k for k, t in T.items() if t == a.dtype)}
    new[id(d)] = a
    return d
def tri(a): return sec(a.astype(np.uint16 if a.size == 0 or a.max() < 65536 else np.uint32))

M['body']['triN'], M['body']['triF'] = tri(idx(B['body']['near'])), tri(idx(B['body']['far']))
M['hands'] = [{'nv': B[f'hand{i}']['nv'], 'triN': tri(idx(B[f'hand{i}']['near'])), 'triF': tri(idx(B[f'hand{i}']['far']))} for i in (0, 1)]
M['things'] = {k: {'nv': v['nv'], 'triN': tri(idx(v['near'])), 'triF': tri(idx(v['far']))} for k, v in B.items() if ':' in k or k == 'sneakers'}
for k in ('lod_m', 'lod_f'): M['proxies'].pop(k, None)
for k, p in M['proxies'].items():
    if k not in B: continue
    n, f = idx(B[k]['near']), idx(B[k]['far'])
    assert B[k]['nv'] == p['nv'], k
    if k.startswith('gar_') or k == 'eyes' or k.startswith('shell'):
        p['triN'], p['triF'] = tri(n), tri(f)
        continue
    used = np.union1d(n, f); to = np.zeros(p['nv'], np.uint32); to[used] = np.arange(used.size)
    for f_, w in (('uv', 2), ('bi', 3), ('bw', 3), ('off', 3), ('si', 4), ('sw', 4)):
        p[f_] = sec(arr(p[f_]).reshape(-1, w)[used].reshape(-1).copy())
    wl = arr(p['weld'])[used]; first = {}
    p['weld'] = sec(np.array([first.setdefault(int(x), i) for i, x in enumerate(wl)], dtype=np.uint16 if used.size < 65536 else np.uint32))
    p['nv'] = int(used.size); p['ntris'] = n.size // 3; p.pop('lodTris', None)
    p['tris'] = tri(to[n]); p['triN'] = p['tris']; p['triF'] = tri(to[f])

chunks, at, size = [], {}, 0
def walk(o):
    global size
    if isinstance(o, dict):
        if {'o', 'n', 't'} <= o.keys() and len(o) == 3:
            a = new.get(id(o)); key = id(a) if a is not None else ('old', o['o'], o['n'], o['t'])
            if key not in at:
                raw = (a if a is not None else arr(o)).tobytes(); at[key] = size
                raw += b'\0' * (-len(raw) % 4); chunks.append(raw); size += len(raw)
            o['o'] = at[key]
            return
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
# (sections shared by two names are written once: remember them before their offsets change)
seen = set()
def once(o):
    if isinstance(o, dict):
        if {'o', 'n', 't'} <= o.keys() and len(o) == 3:
            if id(o) in seen: return
            seen.add(id(o)); walk(o); return
        for v in o.values(): once(v)
    elif isinstance(o, list):
        for v in o: once(v)
once(M)
open(out + '/mh.bin', 'wb').write(b''.join(chunks)); json.dump(M, open(out + '/mh.json', 'w'), separators=(',', ':'))
print('mh.bin', len(buf), '->', size, ' proxies', len(M['proxies']), ' things', list(M['things']))
