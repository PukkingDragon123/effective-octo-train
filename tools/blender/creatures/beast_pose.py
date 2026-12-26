# quick look at clips without Blender: python3 beast_pose.py <id module> <dir> "clip:t,clip:t" "az,el" out.jpg
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, importlib
from beastpose import Poser
W = os.environ.get('BEASTS', '/tmp/claude-0/-home-user-effective-octo-train/a0910a86-1464-533c-bd6b-3f5c3909f33b/scratchpad/beasts'); sys.path.insert(0, W)
from splat import view, sheet
from PIL import Image
mod, d, shots, cams, out = sys.argv[1:6]; C = importlib.import_module(mod + '_clips'); R = np.load(f'{W}/{d}/rig.npz', allow_pickle=True); BONES = C.load_bones(f'{W}/{d}'); P = Poser(BONES); names = [str(n) for n in R['names']]; ims = []; ix = [P.names.index(n) for n in names]
parts = [k[:-2] for k in R.files if k.endswith('_v')]; TX = getattr(C, 'PREVIEW', {})
def im_(n): return np.asarray(Image.open(f'{W}/{d}/{n}').convert('RGB'))
for sh in shots.split(','):
    c, t = sh.split(':'); secs, loop, fn = C.CLIPS[c][:3]; M = P.sample(fn, float(t), secs)[ix]; G = []
    for k in parts:
        v = np.einsum('ij,jkl,il->ik', R[k + '_w'], M, np.c_[R[k + '_v'], np.ones(len(R[k + '_v']))])[:, :3]
        if k in TX and k + '_mat' in R:
            for m, tx in enumerate(TX[k]):
                f = R[k + '_f'][R[k + '_mat'] == m]
                if len(f): G.append(dict(V=v, F=f, UV=np.stack([R[k + '_uv'][:, 0], 1 - R[k + '_uv'][:, 1]], 1), tex=im_(tx)))
        elif k + '_c' in R: G.append(dict(V=v, F=R[k + '_f'], col=R[k + '_c'], two=True)) if len(sys.argv) > 6 else None
        else: G.append(dict(V=v, F=R[k + '_f'], col=np.tile([.55, .4, .15], (len(v), 1))))
    for cam in cams.split(';'):
        a = [float(x) for x in cam.split(',')]; ims.append(view(G, None, a[0], a[1], box=tuple(a[2:6]) if len(a) > 5 else None, res=600, grid=len(a) > 6, clay=False, N=1400000, title=sh))
sheet(ims, out, cols=int(os.environ.get('COLS', 3)))
