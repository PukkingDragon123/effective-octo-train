# Step 4c (python3): the krasue's viscera from licensed anatomy scans: placed, stretched, decimated, unwrapped, baked to one atlas.
#   PYTHONPATH=<dir with xatlas> python3 horgans.py <work> <node dir> [size]   (reads <work>/o_{heart,lungs,stomach,gut}.npz)
import sys, os, numpy as np
import xatlas
from PIL import Image
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from hlib import *
from hglb import simplify
work, node = sys.argv[1:3]
SZ = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
g, s = np.load(work + '/krasue_gen.npz'), np.load(work + '/krasue_sculpt.npz')
bones = [str(b) for b in g['bones']]
J = lambda n: s['bhead'][bones.index(n)].astype(float)
unit = lambda a: np.asarray(a, float) / (np.linalg.norm(a) + 1e-12)
n1, n2 = J('neck01'), J('neck02')
R = np.random.RandomState(5)
Z0 = n1[2] + .01                 # where the neck is torn
AX = np.array([0, (n1[1] + n2[1]) / 2 + .012, Z0])
hexl = lambda h: (lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4))(np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255)


def weld(v, f, c, tol):
    k = np.round(v / tol).astype(np.int64)
    _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return v[first], f, c[first]


def comps(n, f):
    e = np.concatenate([f[:, :2], f[:, 1:]])
    return connected_components(csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False)


def sub(v, f, c, mask_v):
    fm = mask_v[f].all(1)
    f = f[fm]
    u = np.unique(f)
    r = np.zeros(len(v), int)
    r[u] = np.arange(len(u))
    return v[u], r[f], c[u]


def tn(v, f):
    return vnormals(v, f)


def load(name, flip=(-1, 1, 1)):
    d = np.load(f'{work}/o_{name}.npz')
    v = d['v'].astype(float)
    v = np.stack([-v[:, 0], v[:, 2], v[:, 1]], 1)      # faces +y, z up
    return v, d['f'], d['c'].astype(float), d['ob']


def outer(v, f, c, drop=.0):
    """drop the walls nobody can see"""
    b = BVH(v, f)
    p = v[f].mean(1)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-20
    L = np.ptp(v, 0).max()
    a = b.ao(p, n, 24, L * 1e-4, L * 2)
    m = a > drop
    fv = f[m]
    u = np.unique(fv)
    r = np.zeros(len(v), int)
    r[u] = np.arange(len(u))
    return v[u], r[fv], c[u]


def pre(v, f, n):
    """bring monstrous scans down to n triangles before baking"""
    if len(f) <= n:
        return f
    i = simplify(v, np.zeros_like(v), np.zeros((len(v), 2)), f, n / len(f), .01, node)
    return i.reshape(-1, 3).astype(int)


def tube(P, rad, col, seg=20, bulge=0, seed=0, n=None, flat=1.0):
    """a hose along P (hi-res): col(t, ang, noise) -> rgb"""
    P = np.asarray(P, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = n or int(d[-1] / .0016)
    t = np.linspace(0, d[-1], n)
    from scipy.interpolate import CubicSpline
    Q = CubicSpline(d, P)(t)
    T = np.gradient(Q, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    N = np.zeros_like(Q)
    N[0] = unit(np.cross(T[0], [.3, 1, .2]))
    for i in range(1, n):
        N[i] = unit(N[i - 1] - (N[i - 1] @ T[i]) * T[i])
    B = np.cross(T, N)
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    r = np.interp(t / d[-1], np.linspace(0, 1, len(np.atleast_1d(rad))), np.atleast_1d(rad)) if np.ndim(rad) else np.full(n, rad)
    rr = r[:, None] * np.ones(seg)
    ring = Q[:, None] + rr[..., None] * (N[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None] * flat)
    nz_ = fbm(ring.reshape(-1, 3), 90, 3, seed=seed).reshape(n, seg)
    ph_ = np.pi * t / (r.mean() * 4.2) + 4.5 * fbm(np.c_[t, t * 0, t * 0], 14, 3, seed=seed + 3)
    con = bulge * ((np.abs(np.sin(ph_))[:, None] ** .55 - .7) * (.55 + .8 * fbm(np.c_[t, t * 0, t * 0], 22, 2, seed=seed + 7))[:, None] + .5 * fbm(np.c_[t, t * 0, t * 0], 40, 2, seed=seed + 9)[:, None])
    rr = rr * (1 + .13 * nz_ + con)
    ring = Q[:, None] + rr[..., None] * (N[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None] * flat)
    v = ring.reshape(-1, 3)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij')
    k = (j + 1) % seg
    q = np.stack([i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j], -1).reshape(-1, 4)
    f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    caps = []
    v = np.r_[v, Q[:1], Q[-1:]]
    c0, c1 = n * seg, n * seg + 1
    for j_ in range(seg):
        caps += [[c0, (j_ + 1) % seg, j_], [c1, (n - 1) * seg + j_, (n - 1) * seg + (j_ + 1) % seg]]
    f = np.r_[f, caps]
    col_ = np.tile(col, (len(v), 1)) if np.ndim(col) == 1 else col[np.r_[np.repeat(np.linspace(0, len(col) - 1, n).astype(int), seg), 0, len(col) - 1]]
    return v, f, col_


HI = []      # (name, v, f, colour, low triangle target)

# ---------------------------------------------------------------- lungs + windpipe
v, f, c, ob = load('lungs')
v, f, c = weld(v, f, c, 1e-4)
k, lab = comps(len(v), f)
big = [q for q in np.argsort(-np.bincount(lab))[:12]]
info = [(q, v[lab == q].mean(0), np.ptp(v[lab == q], 0), (lab == q).sum()) for q in big]
for q in info:
    print('lung part', q[0], q[1].round(2), q[2].round(2), q[3])
size_ = lambda q: np.prod(q[2])
lungs = sorted([q for q in info if q[2][2] > 3], key=lambda q: q[1][0])
trach = max([q for q in info if q[2][2] <= 3.0 and abs(q[1][0] - np.mean([l[1][0] for l in lungs])) < 1.2], key=lambda q: q[2][2])
good = lungs[0]              # the intact lung sits at -x here (its other half carries the cutaway)
lv, lf, lc = sub(v, f, c, lab == good[0])
SC = .200 / np.ptp(lv, 0)[2]
top = lv[np.argmax(lv[:, 2])]
lv = (lv - np.array([v[lab == trach[0]][:, 0].mean(), lv[:, 1].mean(), top[2]])) * SC
lf = pre(lv, lf, 90000)
HL = Z0 - .055               # top of the lungs
smoke = lambda p, c, seed: c * (0.80 + .5 * fbm(p, 45, 3, seed=seed))[:, None]
for nm, sg, sc, dz in (('lung_L', 1, 1.0, 0), ('lung_R', -1, .94, -.012)):
    p = lv * sc
    p = p * np.array([-sg if lv[:, 0].mean() > 0 else sg, 1, 1]) if False else p.copy()
    if (p[:, 0].mean() > 0) != (sg < 0):       # L = -x
        p[:, 0] *= -1
        ff = lf[:, ::-1]
    else:
        ff = lf
    p[:, 0] *= .80
    p[:, 0] -= np.sign(p[:, 0].mean()) * .012
    p = p + np.array([0, AX[1] - .016, HL + dz])
    # lungs hang loose from the bronchus: they sag and spread at the bottom
    t = np.clip((HL - p[:, 2]) / .2, 0, 1)
    p[:, 2] -= .018 * t ** 2
    HI.append((nm, p, ff, smoke(p, lc, 3) * hexl('c98f8b') / hexl('c98f8b').max() * .80, 1500))
tv, tf, tc = sub(v, f, c, lab == trach[0])
tz = tv[:, 2].max()
tv = (tv - np.array([tv[:, 0].mean(), tv[:, 1].mean(), tz])) * SC * np.array([1.45, 1.45, 1.55])
tv = tv + np.array([0, AX[1] + .004, Z0 + .012])
HI.append(('trachea', tv, pre(tv, tf, 60000), tc * hexl('d8b2a2') * 1.05, 1300))
bif = tv[:, 2].min()
print('trachea to', bif)

# ---------------------------------------------------------------- heart
v, f, c, ob = load('heart')
v, f, c = weld(v, f, c, .02)
v, f, c = outer(v, f, c)
f = pre(v, f, 160000)
SH = .118 / np.ptp(v, 0)[2]
hv = (v - (v.min(0) + v.max(0)) / 2) * SH
hz = HL - .115
hv = hv + np.array([-.006, AX[1] + .040, hz])
c = c * np.array([1.0, .80, .78]) * 1.15
HI.append(('heart', hv, f, c, 3000))

# ---------------------------------------------------------------- stomach: the outer half of the scan, closed by its own mirror image
v, f, c, ob = load('stomach')
v, f, c = weld(v, f, c, 2e-3)
f = pre(v, f, 260000)
v = v * np.array([-1, -1, 1])                 # turn it: the whole side to the front
cut = np.percentile(v[:, 1], 6)
v, f, c = outer(v, f, c)
b = BVH(v, f)
nn = tn(v, f)
# keep what can be seen from the front
seen = np.zeros(len(v), bool)
for d in ([0, 1, 0], [.8, .6, 0], [-.8, .6, 0], [0, .6, .8], [0, .6, -.8]):
    d = unit(d)
    o = v + d * 6
    t, i = b.rays(o, np.tile(-d, (len(v), 1)), 0, 12)
    seen |= np.abs(t - 6) < .02
seen &= nn[:, 1] > -.35
plane = v[seen][:, 1].min() + .02
v, f, c = sub(v, f, c, seen | (v[:, 1] > plane + .15))
m = v.copy()
m[:, 1] = 2 * plane - m[:, 1]
v, f, c = np.r_[v, m], np.r_[f, f[:, ::-1] + len(v)], np.r_[c, c]
SS = .175 / np.ptp(v, 0)[2]
v = (v - (v.min(0) + v.max(0)) / 2) * SS * np.array([1, .9, 1])
eso = v[np.argmax(v[:, 2])].copy()
sz_ = HL - .245
SV = np.array([.012, AX[1] + .012, sz_])
v += SV
eso = eso + SV
HI.append(('stomach', v, f, smoke(v, c, 9) * hexl('c08d80') * 1.3, 1500))
fl = lambda *k: np.array(k, float)
HI.append(('gullet', *tube([[0.004, AX[1] - .022, Z0 + .02], [.006, AX[1] - .030, Z0 - .08], [.004, AX[1] - .026, HL - .10], (eso + [0, 0, .012]), eso - [0, 0, .010]], [.0085, .0075, .0085, .010, .011], hexl('9c5a50'), seg=18, bulge=.05, seed=4), 360))

# ---------------------------------------------------------------- bowels
v, f, c, ob = load('gut')
sm = ob == ob.max()
gv, gf, gc = sub(v, f, c, sm)
gv, gf, gc = weld(gv, gf, gc, 1e-4)
SG = .33 / np.ptp(gv, 0)[2]
gv = (gv - np.array([(gv[:, 0].min() + gv[:, 0].max()) / 2, (gv[:, 1].min() + gv[:, 1].max()) / 2, gv[:, 2].max()])) * SG
gt = HL - .285
t = np.clip(-gv[:, 2] / .33, 0, 1)
hang = .5 + .5 * np.sin(gv[:, 0] * 34 + 1.0) * np.cos(gv[:, 1] * 30 + .5)      # some loops fall further
gv[:, 0] *= .86 - .22 * t
gv[:, 1] = gv[:, 1] * 1.15 + .02 * np.sin(gv[:, 0] * 25) * t
gv[:, 2] -= .12 * t ** 1.6 * hang + .02 * t
gv += np.array([0, AX[1] + .012, gt])
veins = lambda p, f_, s_: gauss(np.abs(fbm(p + .004 * np.stack([fbm(p, 60, 2, seed=s_ + q) for q in range(3)], 1), f_, 2, .5, s_)), .05)
gutc = lambda p, s_: (hexl('c09078' if s_ < 20 else 'b07c6a') * (1 + .45 * fbm(p, 24, 3, seed=s_))[:, None]) * (1 - .55 * veins(p, 55, s_ + 1)[:, None] * np.array([.5, .9, .8])) + .30 * hexl('e0b878') * np.clip(fbm(p, 16, 3, seed=s_ + 2) - .1, 0, 1)[:, None]
HI.append(('gut', gv, gf, gutc(gv, 11), 5200))
# a stretch of colon and loops that have slipped out and trail behind
lg = ~sm
cv_, cf_, cc_ = sub(v, f, c, lg & (v[:, 0] < np.percentile(v[lg][:, 0], 30)))
cv_, cf_, cc_ = weld(cv_, cf_, cc_, 1e-4)
kk, ll = comps(len(cv_), cf_)
cv_, cf_, cc_ = sub(cv_, cf_, cc_, ll == np.bincount(ll).argmax())
cv_ = (cv_ - np.array([cv_[:, 0].mean(), cv_[:, 1].mean(), cv_[:, 2].max()])) * SG * .92
cv_ = cv_ + np.array([.070, AX[1] - .030, gt + .03])
HI.append(('colon', cv_, cf_, gutc(cv_, 31) * np.array([.86, .80, .86]), 1500))
gb = gt - .30
L1 = tube([[-.03, AX[1] + .02, gt - .10], [-.055, AX[1] + .035, gt - .28], [-.05, AX[1] + .015, gb - .20], [-.022, AX[1] - .005, gb - .27], [-.002, AX[1] + .01, gb - .16], [.012, AX[1] + .02, gt - .22]], .0125, hexl('a8604f'), bulge=.22, seed=6)
L2 = tube([[.02, AX[1] - .02, gt - .12], [.045, AX[1] - .015, gt - .34], [.052, AX[1] - .03, gb - .34], [.034, AX[1] - .035, gb - .44], [.020, AX[1] - .02, gb - .30], [.0, AX[1] - .02, gt - .25]], .0115, hexl('a8604f'), bulge=.22, seed=16)
L3 = tube([[0, AX[1] + .01, gt - .30], [-.012, AX[1] + .02, gb - .22], [.012, AX[1] + .01, gb - .40], [-.004, AX[1] + .0, gb - .56], [.006, AX[1] + .01, gb - .66]], [.012, .0115, .010, .008, .0035], hexl('a8604f'), bulge=.18, seed=26)
for nm, L in (('loopA', L1), ('loopB', L2), ('loopC', L3)):
    HI.append((nm, L[0], L[1], gutc(L[0], 41), 620))
# great vessels, nerve cords and torn muscle strips under the jaw line
vs = []
for k in range(9):
    a = k / 9 * 6.28 + .3
    r0 = .026 + .006 * R.rand()
    p0 = AX + np.array([np.cos(a) * r0 * 1.05, np.sin(a) * r0 * .95, .022])
    L = R.uniform(.05, .17)
    drift = np.array([np.cos(a), np.sin(a), 0]) * R.uniform(.0, .015)
    pts = [p0, p0 + drift * .4 + [0, 0, -.35 * L], p0 + drift + [R.normal(0, .006), R.normal(0, .006), -.7 * L], p0 + drift * .8 + [R.normal(0, .01), R.normal(0, .01), -L]]
    w = R.uniform(.0022, .0055)
    vs.append(('strip%d' % k, *tube(pts, [w * 1.5, w * 1.2, w * .9, w * .35], [hexl('7a2a26'), hexl('8c3b34'), hexl('5c1c1c'), hexl('9a6a5c')][k % 4], seg=12, bulge=.05, seed=60 + k, flat=[1, .4, 1, .35][k % 4]), 90))
HI += vs
# the flesh inside the torn neck: a plug of muscle, vessels and windpipe rim
pl = np.linspace(0, 1, 40)
HI.append(('stump', *tube([AX + [0, 0, .040], AX + [0, 0, .010], AX + [0, 0, -.012]], [.036, .034, .020], hexl('6a201c'), seg=64, bulge=0, seed=80, n=60), 420))

# ---------------------------------------------------------------- low meshes, atlas
atlas = xatlas.Atlas()
low = []
for nm, v, f, c, n in HI:
    v = np.asarray(v, float)
    N = tn(v, f)
    idx = simplify(v, N, np.zeros((len(v), 2)), f, min(1, n / len(f)), .5, node).reshape(-1, 3).astype(int)
    u = np.unique(idx)
    r = np.zeros(len(v), int)
    r[u] = np.arange(len(u))
    lv, lf = v[u], r[idx]
    a = np.cross(lv[lf[:, 1]] - lv[lf[:, 0]], lv[lf[:, 2]] - lv[lf[:, 0]])
    lf = lf[np.linalg.norm(a, axis=1) > 1e-12]
    ln = tn(lv, lf)
    low.append((nm, lv, lf, ln))
    atlas.add_mesh(lv.astype(f32), lf.astype(np.uint32), ln.astype(f32))
po = xatlas.PackOptions()
po.resolution, po.padding, po.bilinear, po.create_image = SZ, 6, True, False
co = xatlas.ChartOptions()
co.max_iterations = 2
atlas.generate(co, po)
print('atlas', atlas.width, atlas.height, 'util', atlas.utilization, 'charts', atlas.chart_count)
col, nor, orm, glow, mask = np.zeros((SZ, SZ, 3), f32), np.zeros((SZ, SZ, 3), f32), np.zeros((SZ, SZ, 3), f32), np.zeros((SZ, SZ, 3), f32), np.zeros((SZ, SZ), bool)
allv = np.concatenate([l[1] for l in low])
allf = np.concatenate([l[2] + o for l, o in zip(low, np.r_[0, np.cumsum([len(l[1]) for l in low])[:-1]])])
BA = BVH(allv, allf)
hc = hv.mean(0)
OUT = dict(v=[], F=[], UV=[], N=[], part=[])
nv = 0
for i, ((nm, lv, lf, ln), (_, v, f, c, n)) in enumerate(zip(low, HI)):
    vm, ind, uv = atlas[i]
    uv = uv.copy()
    P, Nl = lv[vm], ln[vm]
    F = ind.astype(int)
    OUT['v'].append(P); OUT['N'].append(Nl); OUT['F'].append(F + nv); OUT['UV'].append(uv[F]); OUT['part'].append(np.full(len(P), i)); nv += len(P)
    im, mk = raster(uv[F].reshape(-1, 3, 2), np.c_[P, Nl], F, SZ)
    yy, xx = np.where(mk)
    p, nn = im[yy, xx, :3].astype(float), im[yy, xx, 3:].astype(float)
    nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
    hb = BVH(v, f)
    hn = tn(v, f)
    D = .006
    t, h = hb.rays(p + nn * D, -nn, 0, D * 2.5)
    ok = h >= 0
    if (~ok).any():
        q = cKDTree(v[f].mean(1)).query(p[~ok])[1]
        h[~ok] = q
    tr = f[h]
    A_, B_, C_ = v[tr[:, 0]], v[tr[:, 1]], v[tr[:, 2]]
    x = np.where(ok[:, None], p + nn * D - nn * t[:, None], (A_ + B_ + C_) / 3)
    e1, e2, q = B_ - A_, C_ - A_, x - A_
    d11, d12, d22, q1, q2 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1), (q * e1).sum(1), (q * e2).sum(1)
    Dn = d11 * d22 - d12 * d12 + 1e-30
    bc = np.stack([1 - (d22 * q1 - d12 * q2) / Dn - (d11 * q2 - d12 * q1) / Dn, (d22 * q1 - d12 * q2) / Dn, (d11 * q2 - d12 * q1) / Dn], 1).clip(0, 1)
    bc /= bc.sum(1, keepdims=True)
    H = (hn[tr] * bc[..., None]).sum(1)
    H /= np.linalg.norm(H, axis=1, keepdims=True) + 1e-9
    H = np.where(((H * nn).sum(1) < 0)[:, None], nn, H)
    cc = (c[tr] * bc[..., None]).sum(1)
    # wet membrane: fine wrinkles and a net of small vessels
    w1 = fbm(x, 420, 3, seed=5, ridged=True)
    eps = 4e-4
    gr = np.stack([fbm(x + np.eye(3)[a] * eps, 420, 3, seed=5, ridged=True) - w1 for a in range(3)], 1) / eps
    gr -= (gr * H).sum(1, keepdims=True) * H
    H = H - gr * 1.1e-4
    H /= np.linalg.norm(H, axis=1, keepdims=True)
    ao = BA.ao(p + nn * 1e-3, nn, 24, 1e-3, .06)
    ve = veins(x, 75, 71) * .55 + veins(x, 150, 74) * .4
    cc = cc * (1 - ve[:, None] * np.array([.35, .72, .62])) * (.62 + .38 * ao)[:, None]
    # tangent frame from the low mesh's uv gradient (as three.js derives it)
    te1, te2 = P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]
    u1, u2 = uv[F[:, 1]] - uv[F[:, 0]], uv[F[:, 2]] - uv[F[:, 0]]
    det = u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
    Pu, Pv = (te1 * u2[:, 1:] - te2 * u1[:, 1:]) / det, (te2 * u1[:, :1] - te1 * u2[:, :1]) / det
    corner = np.arange(len(F) * 3).reshape(-1, 3)
    gi, _ = raster(uv[F].reshape(-1, 3, 2), np.repeat(np.c_[Pu, Pv], 3, 0), corner, SZ)
    pu, pv = gi[yy, xx, :3].astype(float), gi[yy, xx, 3:].astype(float)
    sg = np.sign((nn * np.cross(pu, pv)).sum(1, keepdims=True))
    T, Bt = np.cross(pv, nn) * sg, np.cross(nn, pu) * sg
    sc = 1 / np.maximum(np.linalg.norm(T, axis=1), np.linalg.norm(Bt, axis=1)).clip(1e-12)[:, None]
    T, Bt = T * sc, Bt * sc
    tt, tb, bb, r1, r2 = (T * T).sum(1), (T * Bt).sum(1), (Bt * Bt).sum(1), (H * T).sum(1), (H * Bt).sum(1)
    d = (tt * bb - tb * tb).clip(1e-6)
    tn_ = np.stack([(r1 * bb - r2 * tb) / d, (r2 * tt - r1 * tb) / d, (H * nn).sum(1).clip(.15)], 1)
    tn_ /= np.linalg.norm(tn_, axis=1, keepdims=True)
    col[yy, xx], nor[yy, xx], mask[yy, xx] = cc, tn_ * .5 + .5, True
    orm[yy, xx] = np.stack([ao, np.clip(.30 + .16 * fbm(x, 60, 3, seed=91) + .10 * (1 - ao), .12, .8), 0 * ao], 1)
    # the light of her own blood: strongest around the heart and in the folds behind it
    dg = np.linalg.norm((x - hc) * np.array([1, 1, .85]), axis=1)
    glow[yy, xx] = (cc / (cc.max(1, keepdims=True) + 1e-3)) * (gauss(dg, .085) * (.35 + 1.1 * (1 - ao)) + .10 * gauss(dg, .22) * (1 - ao))[:, None] * np.array([1.0, .62, .42])
    print(' ', nm, 'low', len(F), 'texels', len(yy), 'missed', round(float((~ok).mean()), 3))
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
sv = lambda a, k, sz=None: (lambda im: im.resize((sz, sz), Image.LANCZOS) if sz else im)(Image.fromarray((dilate(np.clip(a, 0, 1), mask) * 255 + .5).astype(np.uint8))).save(f'{work}/organs_{k}.png')
sv(srgb(col), 'col'); sv(nor, 'nor'); sv(orm, 'orm'); sv(srgb(glow), 'glow', 512)
np.savez(work + '/organs.npz', **{k: np.concatenate(x) for k, x in OUT.items()}, names=np.array([h[0] for h in HI]), HL=HL, hz=hz, gt=gt, gb=gb, Z0=Z0, AX=AX, bif=bif, SV=SV)
print('ORGANS tris', sum(len(x) for x in OUT['F']))
