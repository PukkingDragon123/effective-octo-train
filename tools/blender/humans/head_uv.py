# New head texture layout: the MakeHuman head island re-flattened (as-rigid-as-possible), with the face, lids and lips
# given most of the space and the scalp little. Writes work/head_uv.npz: tris (rendered verts), uv per rendered vertex.
import sys, numpy as np
from scipy.sparse.linalg import splu
from scipy.sparse import coo_matrix, diags
from mhdata import *
p = Pack(); ti, isl = p.head_island(); out = sys.argv[1]
t0 = p.tris[ti]; vid = np.unique(t0); remap = -np.ones(len(p.uv), int); remap[vid] = np.arange(len(vid)); t = remap[t0]
X = p.b0[p.rv[vid]]; uv = p.uv[vid].copy(); nt0, nv0 = len(t), len(vid)
# close the mouth slit and the eye openings with fans, so the flattening cannot fold the lower lip over the nose
from collections import Counter, defaultdict
cnt = Counter(tuple(sorted(e)) for q in t for e in ((q[0], q[1]), (q[1], q[2]), (q[2], q[0]))); nxt = {}
for q in t:
    for a, b in ((q[0], q[1]), (q[1], q[2]), (q[2], q[0])):
        if cnt[tuple(sorted((a, b)))] == 1: nxt[b] = a
loops = []
while nxt:
    a = next(iter(nxt)); l = [a]; b = nxt.pop(a)
    while b != a and b in nxt: l.append(b); b = nxt.pop(b)
    loops.append(l)
loops.sort(key=len); print('boundary loops', [(len(l), X[l].mean(0).round(3).tolist()) for l in loops])
for l in loops:
    c3 = X[l].mean(0)
    if c3[2] < .08 or abs(X[l] - c3).max() > .04: continue
    k = len(X); X = np.r_[X, [c3]]; uv = np.r_[uv, [uv[l].mean(0)]]; t = np.r_[t, [[l[i], l[(i + 1) % len(l)], k] for i in range(len(l))]]
L = {k: p.b0[v] for k, v in p.lm.items()}
# turn the island upright: face up = +v, person's left (+x) = +u
A = np.c_[uv, np.ones(len(uv))]; f = X[:, 2] > L['mouthL'][2] - .03
S = np.linalg.lstsq(A[f], X[f][:, :2], rcond=None)[0]; uv = A @ S
c = (L['noseTip'] + L['brow']) / 2
eye = (p.mask[p.rv[vid]], )
ex = np.array([.0315, L['brow'][1] - .02, L['brow'][2] - .012])
def near(q, r): return np.exp(-((X - q) ** 2).sum(1) / (2 * r * r))
s = .42 + .58 / (1 + np.exp((np.linalg.norm((X - c) * [1, .9, 1], axis=1) - .112) / .012))
s *= 1 + .75 * np.maximum(near(ex, .013), near(ex * [-1, 1, 1], .013)) + .5 * near((L['upperLip'] + L['lowerLip']) / 2, .02) + .15 * near(L['noseTip'], .02)
# ARAP: reference triangles laid flat, scaled by the wanted density
st = s[t].mean(1); e1 = X[t[:, 1]] - X[t[:, 0]]; e2 = X[t[:, 2]] - X[t[:, 0]]; l1 = np.linalg.norm(e1, axis=1); x = e1 / l1[:, None]
rx = np.zeros((len(t), 3, 2)); rx[:, 1, 0] = l1; rx[:, 2, 0] = (e2 * x).sum(1); rx[:, 2, 1] = np.linalg.norm(e2 - rx[:, 2, :1] * x, axis=1); rx *= st[:, None, None]
def flip(uv): d1 = uv[t[:, 1]] - uv[t[:, 0]]; d2 = uv[t[:, 2]] - uv[t[:, 0]]; return d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
if np.median(flip(uv)) < 0: rx[:, :, 1] *= -1
K, C = cotan(X, t); n = len(X); lu = splu((K + diags(np.full(n, 1e-9))).tocsc())
uv *= np.sqrt(np.abs((rx[:, 1, 0] * rx[:, 2, 1]).sum() / flip(uv).sum()))
for it in range(120):
    M = np.zeros((len(t), 2, 2))
    for k in range(3):
        a, b = (k + 1) % 3, (k + 2) % 3
        M += C[:, k, None, None] * np.einsum('ni,nj->nij', uv[t[:, a]] - uv[t[:, b]], rx[:, a] - rx[:, b])
    U, sg, Vt = np.linalg.svd(M); d = np.sign(np.linalg.det(U @ Vt)); U[:, :, 1] *= d[:, None]; R = U @ Vt
    B = np.zeros((n, 2))
    for k in range(3):
        a, b = (k + 1) % 3, (k + 2) % 3; g = C[:, k, None] * np.einsum('nij,nj->ni', R, rx[:, a] - rx[:, b]); np.add.at(B, t[:, a], g); np.add.at(B, t[:, b], -g)
    uv = lu.solve(B)
uv, t = uv[:nv0], t[:nt0]; rx = rx[:nt0]; F = flip(uv) * np.sign(np.median(flip(uv)))
lo, hi = uv.min(0), uv.max(0); k = .985 / (hi - lo).max(); mm = k * 2048 / 1000
uv = (uv - (lo + hi) / 2) * k + .5
print('island', len(vid), 'verts', len(t), 'tris; flipped', (F <= 0).sum(), 'size m', (hi - lo).round(3), 'px/mm face', round(mm, 2))
full = np.zeros((len(p.uv), 2)); full[vid] = uv
np.savez(out + '/head_uv.npz', ti=ti, vid=vid, uv=full)
from PIL import Image, ImageDraw
im = Image.new('RGB', (1000, 1000)); dr = ImageDraw.Draw(im)
for q, bad in zip(t, F <= 0): dr.polygon([(uv[i, 0] * 1000, (1 - uv[i, 1]) * 1000) for i in q], outline=(255, 0, 0) if bad else (110, 230, 110) if X[q][:, 1].mean() < L['upperLipEdge'][1] else (110, 170, 230))
im.save(out + '/head_uv.jpg')
