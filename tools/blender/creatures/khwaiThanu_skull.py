# khwaiThanu, step 0: the scanned buffalo skull (CC BY, see docs/credits/creatures.md) turned upright on its own symmetry plane, horns cut away
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
sys.path.insert(0, W); from splat import glb
from scipy.optimize import minimize
u = '1f09d3c7729245ebb324ef878b8ca419'; p = glb(f'{W}/src/{u}/{u}.glb')[0]; V, F, UV, tex = p['V'], p['F'], p['UV'], np.asarray(p['tex'], np.float32)[..., :3] / 255; rng = np.random.RandomState(0); kd = cKDTree(V); s = V[rng.permutation(len(V))[:2500]]
def cost(q):
    n = np.array([np.cos(q[1]) * np.cos(q[0]), np.sin(q[1]), np.cos(q[1]) * np.sin(q[0])]); r = s - 2 * ((s @ n) - q[2])[:, None] * n; d = kd.query(r)[0]; return np.minimum(d, .05).mean()
best = min((minimize(cost, (a, b, c), method='Nelder-Mead', options=dict(xatol=1e-4, fatol=1e-6, maxiter=400)) for a in np.radians([-45, -30, -15]) for b in (-.2, .1, .35) for c in (0.,)), key=lambda r: r.fun); q = best.x; n = np.array([np.cos(q[1]) * np.cos(q[0]), np.sin(q[1]), np.cos(q[1]) * np.sin(q[0])]); print('mirror error', best.fun, 'normal', n, 'd', q[2])
c = tex[np.clip((UV[:, 1] * tex.shape[0]).astype(int), 0, tex.shape[0] - 1), np.clip((UV[:, 0] * tex.shape[1]).astype(int), 0, tex.shape[1] - 1)]; bone = c.mean(1) > .33
V = V - n * q[2]; b = V[bone]; b2 = b - (b @ n)[:, None] * n; m = b2.mean(0); w, e = np.linalg.eigh(np.cov((b2 - m).T)); fw = e[:, 2]; fw = fw if fw[1] < 0 else -fw; fw -= n * (fw @ n); fw /= np.linalg.norm(fw); up = np.cross(n, fw); hr = V[~bone].mean(0) - m; up = up if up @ hr > 0 else -up; rt = np.cross(fw, up); M = np.stack([rt, fw, up]); P = (V - m) @ M.T; print('bone box', P[bone].min(0).round(3), P[bone].max(0).round(3), 'horn', P[~bone].min(0).round(3), P[~bone].max(0).round(3))
np.savez(W + '/kt/skull.npz', V=P, F=F, UV=UV, bone=bone, c=c); from PIL import Image; Image.fromarray((tex * 255).astype(np.uint8)).save(W + '/kt/skull_tex.png')
from splat import view, sheet
G = [dict(V=P, F=F, col=np.where(bone[:, None], c, [.5, .1, .1]))]; sheet([view(G, None, a, e_, res=600, clay=False, N=900000) for a, e_ in ((180, 0), (90, 0), (180, 60))], W + '/v.jpg', cols=3)
