# pack.py <work dir>: writes the head layout, the old-face shape and the hair cards into public/assets/characters/mh
# (after tools/characters/build_mh.py, or on top of an existing pack; it replaces only its own entries).
import sys, os, glob, shutil, json, numpy as np
from mhdata import *
F = sys.argv[1]; p = Pack(); m = p.m
z = np.load(F + '/work/head_uvh.npz'); u = np.full((len(p.uv), 2), 65535); u[z['vid']] = np.clip(np.round(z['uvh'][z['vid']] * 60000), 0, 60000); m['body']['uvh'] = put(u, 'u16')  # /60000; 65535 = not on the head
D = np.load(F + '/work/shape_old.npy'); i = np.where(np.linalg.norm(D, axis=1) > 5e-5)[0]; s = float(np.abs(D).max() / 32000); m['morphs']['fa:old+'] = {'i': put(i, 'u16'), 'd': put(np.round(D[i] / s), 'i16'), 's': s}
hp = {k: m['proxies'][k] for k in m['proxies'] if k.startswith('hair_')}; ref = next(v for k, v in hp.items() if v.get('uvspace') == 'mh' or 1)
for f in sorted(glob.glob(F + '/work/hair_*.npz')):
    k = os.path.basename(f)[:-4]; q = np.load(f); m['proxies'][k] = proxy(p, 'hair', 2, q['pos'], np.c_[q['uv'][:, 0], 1 - q['uv'][:, 1]], q['tris'], q['bi'], q['bw'], q['si'], q['sw'], uvspace='hair', extra={'pairs': [[5399, 11998], [791, 881], [962, 5320]], 'lodTris': int(q['lod'])})
for k in [k for k in m['proxies'] if k.startswith('brows_')]: del m['proxies'][k]
m['brows'] = []; m['hairStyles'] = sorted(k[5:] for k in m['proxies'] if k.startswith('hair_') and k != 'hair_veil'); save(p)
T = PACK + '/tex/'; man = json.load(open(T + 'manifest.json'))
for f in glob.glob(T + 'hair_*.webp'): os.remove(f)
for f in ('head_rel', 'head_tone', 'head_hair', 'hair_atlas'): shutil.copy(f'{F}/work/{f}.webp', T + f + '.webp')
man['hair'] = {'atlas': 'hair_atlas.webp'}; man['head'] = ['head_rel.webp', 'head_tone.webp', 'head_hair.webp']; json.dump(man, open(T + 'manifest.json', 'w'), indent=1); print(man)
