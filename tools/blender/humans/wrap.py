# wrap.py <work dir>: fits the MakeHuman head onto a licensed source head (landmarks -> thin-plate warp -> non-rigid ICP),
# so the source's relief / colour can be baked into our head layout. Writes work/wrap_<name>.npz: P (nb,3) wrapped template in
# SOURCE units, T (nb,3) the template it started from, sim (scale, R, t) source -> our metres.
#   old  = "Realistically (From Scratch) Sculpted Male Head" (blackdidthis, CC BY 4.0), an invented face, eyes closed
#   scan = "Bellus3D 3/4 Head Scan Example" (bellus3d, CC BY 4.0): skin colour only, its shape is not used
import sys, numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import diags
from scipy.sparse.linalg import splu
from mhdata import *
F = sys.argv[1]; p = Pack()
def picker(P, t, n, box, S=800):
    """image point (px in an 800 px front view) -> 3D point / vertex on the front-most surface"""
    k = S / box[2]; q = np.c_[(P[:, 0] - box[0]) * k + S / 2, S / 2 - (P[:, 1] - box[1]) * k, -P[:, 2]]; i, b, _ = rast(q, t, S, S)
    def f(x, y):
        for r in range(0, 14):
            s = i[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1]
            if (s >= 0).any(): yy, xx = np.argwhere(s >= 0)[0]; y0, x0 = max(0, y - r) + yy, max(0, x - r) + xx; return b[y0, x0] @ P[t[i[y0, x0]]]
        raise ValueError((x, y))
    return f
# landmark order: eye outer R, inner R, inner L, outer L (R = image left), nose tip, nose base, wing R, wing L, mouth R, mouth L, lips, lower lip, chin, glabella, lobe R, lobe L, ear top R, ear top L
MHPX = [(266, 408), (346, 421), (456, 421), (534, 408), (400, 520), (400, 572), (343, 535), (455, 535), None, None, None, (400, 678), (400, 745), (400, 380), (150, 550), (650, 550), (133, 390), (667, 390)]
SRC = {
    'old': dict(f='1998bd0b', body='m_old', face={'fu:eyeBlinkLeft': 1, 'fu:eyeBlinkRight': 1}, box=(0, .42, 1.55), px=[(212, 403), (357, 394), (440, 394), (592, 398), (403, 475), (402, 548), (334, 515), (467, 513), (318, 646), (492, 641), (402, 637), (400, 688), (403, 762), (402, 300), (150, 585), (650, 585), (100, 340), (705, 340)]),
    'scan': dict(f='6d78a7ff', body='ton', face={}, box=(0, -10, 215), px=[(214, 296), (337, 300), (498, 296), (606, 293), (408, 425), (412, 464), (330, 440), (493, 440), (312, 548), (506, 548), (410, 543), (410, 592), (412, 660), (400, 225), None, None, None, None]),
}
P0 = p.body('ton'); c = (P0[p.lm['noseTip']] + P0[p.lm['brow']]) / 2; pk = picker(P0, p.base, None, (0, c[1] + .012, .26))
ti, isl = p.head_island(); hv = np.unique(p.rv[isl]); vn0 = vnormals(P0, p.base); front = hv[(vn0[hv, 2] > -.2)]; kd0 = cKDTree(P0[front])
LV = [p.lm['mouthR'], p.lm['mouthL'], p.lm['upperLipEdge']]; ids = []
for i, q in enumerate(MHPX): ids.append(front[kd0.query(P0[LV[i - 8]] if q is None else pk(*q))[1]])
for a, b in ((3, 0), (2, 1), (7, 6), (15, 14), (17, 16)): ids[a] = front[kd0.query(P0[ids[b]] * [-1, 1, 1])[1]]  # mirrored picks
ids = np.array(ids); print('landmark verts', ids, P0[ids[[0, 3, 6, 7]]].round(3).tolist())
for name, s in SRC.items():
    z = np.load(f"{F}/src/{s['f']}.npz"); V, N, t = z['v'].astype(float), z['n'].astype(float), z['t']; sp = picker(V, t, N, s['box'])
    ok = [i for i, q in enumerate(s['px']) if q]; tgt = np.array([sp(*s['px'][i]) for i in ok]); vi = ids[ok]; T = p.body(s['body'], s['face'])
    A, B = T[vi], tgt; ma, mb = A.mean(0), B.mean(0); U, S, Vt = np.linalg.svd((B - mb).T @ (A - ma)); d = np.sign(np.linalg.det(U @ Vt)); D = np.diag([1, 1, d]); R = U @ D @ Vt; k = (S * [1, 1, d]).sum() / ((A - ma) ** 2).sum(); tr = mb - k * R @ ma
    X = (k * (T @ R.T) + tr); W0 = X.copy(); unit = k  # source units per metre
    r = np.linalg.norm(X[vi][:, None] - X[vi][None], axis=2); n = len(vi); Q = np.c_[np.ones(n), X[vi]]
    M = np.block([[r + np.eye(n) * .002 * unit, Q], [Q.T, np.zeros((4, 4))]]); w = np.linalg.solve(M, np.r_[tgt - X[vi], np.zeros((4, 3))])
    X = X + np.linalg.norm(X[:, None] - X[vi][None], axis=2) @ w[:n] + np.c_[np.ones(len(X)), X] @ w[n:]
    # non-rigid ICP on the head island
    rm = -np.ones(len(X), int); rm[hv] = np.arange(len(hv)); tt = p.base[ti]; tt = rm[tt]; Y = X[hv].copy(); e = np.r_[tt[:, [0, 1]], tt[:, [1, 2]], tt[:, [2, 0]]]; e = np.r_[e, e[:, ::-1]]; Ad = csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(Y),) * 2); Ad.data[:] = 1
    dg = np.asarray(Ad.sum(1)).ravel(); L = diags(np.ones(len(Y))) - diags(1 / dg) @ Ad; L0 = L @ Y; el = np.zeros(len(Y)); np.add.at(el, e[:, 0], np.linalg.norm(Y[e[:, 0]] - Y[e[:, 1]], axis=1) / unit); fine = np.clip(el / np.asarray(csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(Y),) * 2).sum(1)).ravel() / .0015, 0, 1) ** 2 + .002
    LtL = (L.T @ L).tocsr(); kd = cKDTree(V)
    lm = rm[vi]; wl = np.zeros(len(hv)); wl[lm] = 1; C = np.zeros_like(Y); C[lm] = tgt
    for it, lam in enumerate([100, 100, 50, 50, 20, 20, 10, 10, 5, 5, 3, 3, 2, 2]):
        n0 = vnormals(Y, tt); dd, j = kd.query(Y, k=12, workers=4); g = (N[j] * n0[:, None]).sum(2); dd = dd + (g < .35) * unit; b = dd.argmin(1); jj = j[np.arange(len(Y)), b]; dm = dd[np.arange(len(Y)), b] / unit
        wc = np.exp(-(dm / (.012 if it < 4 else .006)) ** 2) * (dm < .02) * fine; wf = 40. if it < 8 else 4.
        # point-to-plane target keeps the topology from sliding
        tg = Y - ((Y - V[jj]) * N[jj]).sum(1, keepdims=True) * N[jj]; H = diags(wc + wf * wl) + lam * .1 * LtL
        lu = splu(H.tocsc()); Y = lu.solve(wc[:, None] * tg + wf * wl[:, None] * C + lam * .1 * (L.T @ L0))
    Xo = X.copy(); Xo[hv] = Y; dm = kd.query(Y, workers=4)[0] / unit * 1000
    np.savez(f'{F}/work/wrap_{name}.npz', P=Xo, T=T, k=k, R=R, tr=tr, hv=hv, tt=tt); print(name, 'units/m %.3f' % unit, 'fit mm: median %.2f p90 %.2f' % (np.median(dm), np.percentile(dm, 90)))
    from PIL import Image
    im = np.hstack([view(V, t, N, z['c'], S=700, box=s['box']), view(Xo, p.base[ti], vnormals(Xo, p.base[ti]), S=700, box=s['box']), view(V, t, N, z['c'], S=700, box=s['box'], yaw=50), view(Xo, p.base[ti], vnormals(Xo, p.base[ti]), S=700, box=s['box'], yaw=50)]); Image.fromarray(im).save(f'{F}/look/wrap_{name}.jpg', quality=88)
