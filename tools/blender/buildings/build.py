"""blender -b --factory-startup -P tools/blender/buildings/build.py -- <workdir> [names...]
Builds each building into <workdir>/<name>.npz, then writes <workdir>/buildings.glb from every npz there.
Add the far shells:  node tools/blender/buildings/far_lod.mjs buildings.glb buildings_far.glb <meshoptimizer 0.23 meshopt_simplifier.module.js>
Pack for the game:  npx gltfpack@0.21.0 -i buildings_far.glb -o public/assets/props/buildings/buildings.glb -cc -kn -km -vp 15 -vtf -vc 10 -vn 8"""
import importlib
import os
import pickle
import sys
import time
import traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glb  # noqa: E402

ALL = {'garage': 'garage', 'spirit_thai': 'shrines', 'spirit_chinese': 'shrines', 'spirit_twin': 'shrines', 'maruay': 'maruay', 'sala1': 'salas', 'sala2': 'salas', 'busstop': 'salas', 'village': 'salas',
       'congee': 'congee', 'temple': 'temple', 'stool': 'small', 'hermit': 'hermit', 'hermit_head': 'hermit'}
args = sys.argv[sys.argv.index('--') + 1:]
wd, names = args[0], args[1:]
os.makedirs(wd, exist_ok=True)
for n in names:
    t = time.time()
    try:
        m = importlib.import_module(ALL[n])
        r = m.build() if ALL[n] == n else m.build(n)
    except Exception:
        traceback.print_exc()
        continue
    pickle.dump(r, open(f'{wd}/{n}.pkl', 'wb'))
    print(n, 'built in', round(time.time() - t, 1), 's')
out = {n: pickle.load(open(f'{wd}/{n}.pkl', 'rb')) for n in ALL if os.path.exists(f'{wd}/{n}.pkl')}
glb.write(f'{wd}/buildings.glb', out)
print('wrote', list(out))
