# torn ground around the giant hand's wrist (system python): the road crust, broken into slabs and pushed up from below, over heaved earth.
# Geometry and vertex shading only: the game puts its own road and soil photographs on it (src/creatures/GiantHand.js). unit = palm length, z up.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
from scipy.spatial import Voronoi, Delaunay
D = W + '/gg'; os.makedirs(D, exist_ok=True); rng = np.random.RandomState(11); parts = []; MET = 4.6 / 2.6                                     # uv: one tile = 2.6 m at the size used on the road
disp = gray(W + '/acg/Ground054/Ground054_2K-JPG_Displacement.jpg', 1024); lump = lambda x, y, t: sample(disp, (x / t % 1) * 1023, (y / t % 1) * 1023)
# ---- earth: pushed up in clods against the arm, spilling outward; its relief is a scanned soil surface
nr, na = 44, 150; r = .16 + (1.62 - .16) * np.linspace(0, 1, nr) ** 1.25; a = np.linspace(0, 2 * np.pi, na, endpoint=False); R, A_ = np.meshgrid(r, a, indexing='ij'); X, Y = (R * np.cos(A_)).ravel(), (R * np.sin(A_)).ravel(); rr = R.ravel()
q = np.c_[X, Y, 0 * X]; lob = fbm(q, 1.7, 3, seed=2); H = .235 * np.exp(-((rr - .46) / (.25 + .10 * lob)) ** 2) * (1 + .55 * lob) + .075 * np.exp(-((rr - .85) / .30) ** 2) - .10 * sstep(.36, .16, rr); H += (lump(X, Y, .55) - .5) * .085 * sstep(1.6, 1.1, rr) + (lump(X + .3, Y, .21) - .5) * .035 * sstep(1.5, .8, rr) + .03 * fbm(q, 7, 3, seed=4) * sstep(1.4, .7, rr); H = H * sstep(1.62, 1.15, rr + .25 * lob) - .035 * sstep(1.0, 1.6, rr) - .012
I, K = np.meshgrid(np.arange(nr - 1), np.arange(na), indexing='ij'); I, K = I.ravel(), K.ravel(); K2 = (K + 1) % na; F = tri(np.stack([I * na + K, (I + 1) * na + K, (I + 1) * na + K2, I * na + K2], 1)); V = np.c_[X, Y, H]; F = F if fnormals(V, F)[:, 2].mean() > 0 else F[:, ::-1]; parts.append((V, F, np.c_[X, Y] * MET, 1, np.full(len(V), .85)))
# ---- crust: one sheet cracked by the push: small pieces near the arm, long tongues outside
S_ = []
for rad, n in ((.62, 9), (.98, 12), (1.38, 13), (1.95, 16)):
    for i in range(n): t = (i + .5 * (rad > .9) + rng.uniform(-.28, .28)) / n * 2 * np.pi; k = rad * rng.uniform(.88, 1.12); S_.append((k * np.cos(t), k * np.sin(t)))
S_ = np.array([(0, 0)] + S_); vo = Voronoi(S_)
def clip(P, rmin): d = np.linalg.norm(P, axis=1); return P * np.maximum(1, rmin / np.maximum(d, 1e-6))[:, None]
def rough(P, amp, seed):                                                                                                                     # a fractured outline: every straight cut is broken up
    out = []
    for i in range(len(P)):
        a_, b_ = P[i], P[(i + 1) % len(P)]; L = np.linalg.norm(b_ - a_); m = max(2, int(L / .032)); t = np.linspace(0, 1, m, endpoint=False)[:, None]; e = a_ + (b_ - a_) * t; nrm = np.array([-(b_ - a_)[1], (b_ - a_)[0]]) / L; j = fbm(np.c_[e * 1.0, np.full(m, seed)], 9, 4, seed=seed) * amp * np.sin(np.pi * t[:, 0]) ** .5; out.append(e + nrm * j[:, None])
    return np.concatenate(out)
def inside(B, q):
    a, b = B, np.roll(B, -1, 0); x, y = q[:, 0, None], q[:, 1, None]; k = (a[:, 1] > y) != (b[:, 1] > y); xi = (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / np.where(b[:, 1] == a[:, 1], 1e-9, b[:, 1] - a[:, 1]) + a[:, 0]; return ((k & (x < xi)).sum(1) % 2) == 1
ns = 0
for i in range(1, len(S_)):
    reg = vo.regions[vo.point_region[i]]
    if -1 in reg or not reg: continue
    c = S_[i]; d = np.linalg.norm(c); P = vo.vertices[reg]; ang = np.arctan2(*(P - P.mean(0)).T[::-1]); P = P[np.argsort(ang)]
    if d > 1.72 or (d > .75 and rng.rand() < .10): continue
    P = clip(P, .50); P = c + (P - c) * (1 - rng.uniform(.045, .11)); B = rough(P, .045, i); u = c / d; tn = np.array([-u[1], u[0]]); ext = ((B - c) @ u); hin = ext.max()
    # points inside, then top + broken sides
    lo, hi = B.min(0), B.max(0); g = np.stack(np.meshgrid(np.arange(lo[0], hi[0], .075), np.arange(lo[1], hi[1], .075), indexing='ij'), -1).reshape(-1, 2); g = g + rng.uniform(-.012, .012, g.shape)
    inn = inside(B, g) & (cKDTree(B).query(g)[0] > .030); Q = np.concatenate([B, g[inn]]); dl = Delaunay(Q); cen = Q[dl.simplices].mean(1); f = dl.simplices[inside(B, cen)]; nb = len(B)
    th = .062 * rng.uniform(.8, 1.25); z = .006 * fbm(np.c_[Q, 0 * Q[:, 0]], 5, 3, seed=7) + .010; edge = np.zeros(len(Q)); edge[:nb] = 1; z = z - edge * .006 * (1 + rng.rand(len(Q))); T0 = np.c_[Q, z]; f = f if fnormals(T0, f)[:, 2].mean() > 0 else f[:, ::-1]; V_ = [T0]; F_ = [f]; col = [np.where(edge > 0, .72, .95)]; base = len(Q); ring = np.arange(nb); lv = 4
    for l in range(1, lv):
        s_ = l / (lv - 1); inw = .030 * s_ ** 1.5 + .020 * fbm(np.c_[B, np.full(nb, s_ * .06)], 16, 3, seed=40 + i) + .010 * (l % 2); e = B + (c - B) / np.linalg.norm(c - B, axis=1)[:, None] * inw[:, None]; V_.append(np.c_[e, -th * s_ + .004 * rng.randn(nb)]); col.append(np.full(nb, .50 - .18 * s_)); new = base + (l - 1) * nb + np.arange(nb); r2, n2 = np.roll(ring, -1), np.roll(new, -1); F_.append(np.concatenate([np.stack([ring, new, n2], 1), np.stack([ring, n2, r2], 1)])); ring = new
    V_, F_, col = np.concatenate(V_), np.concatenate(F_), np.concatenate(col)
    ce = V_.mean(0); fc = V_[F_[len(f):]].mean(1); nn = fnormals(V_, F_[len(f):]); 
    if ((fc - ce)[:, :2] * nn[:, :2]).sum(1).mean() < 0: F_[len(f):] = F_[len(f):][:, ::-1]
    uv = V_[:, :2] * MET + np.c_[V_[:, 2], V_[:, 2]] * MET
    # hinge on the outer edge, the inner edge thrown up; a few slabs slide and twist
    tilt = np.radians(np.interp(d, [.55, .9, 1.3, 1.7], [46, 25, 10, 2.5]) * rng.uniform(.65, 1.3)); ax = np.array([-u[1], u[0], 0.]); h0 = np.r_[c + u * hin, 0]; K_ = lambda ax_: np.array([[0, -ax_[2], ax_[1]], [ax_[2], 0, -ax_[0]], [-ax_[1], ax_[0], 0]]); rot = lambda ax_, t_: np.eye(3) + np.sin(t_) * K_(ax_) + (1 - np.cos(t_)) * K_(ax_) @ K_(ax_)
    Rm = rot(np.r_[u, 0], rng.normal(0, .09) * (1.5 - .6 * d)) @ rot(ax, tilt); Vw = (V_ - h0) @ Rm.T
    if Vw[np.argmin((V_[:, :2] @ u)), 2] < 0: Rm = rot(np.r_[u, 0], rng.normal(0, .06)) @ rot(ax, -tilt); Vw = (V_ - h0) @ Rm.T
    yaw = rot(np.array([0, 0, 1.]), rng.normal(0, .07) * (1.6 - .8 * min(d, 1.8))); Vw = Vw @ yaw.T + h0; Vw[:, 2] += .012 * max(0, 1.4 - d) - .010 * (d > 1.3); parts.append((Vw, F_, uv, 0, col)); ns += 1
# ---- loose rubble: broken lumps of the same crust (convex breaks of a noisy block, no two alike)
from scipy.spatial import ConvexHull
for i in range(70):
    s = rng.uniform(.018, .062) * (1.25 if i < 14 else 1); p = rng.normal(size=(16, 3)) * [1, .8, .55]; p /= np.linalg.norm(p, axis=1)[:, None] ** .75; h = ConvexHull(p); v, f = compact(p, h.simplices.astype(int)); ce = v.mean(0); flip = ((v[f].mean(1) - ce) * fnormals(v, f)).sum(1) < 0; f[flip] = f[flip][:, ::-1]; v, f = subdiv(v, f, (), loop=False); v = v + vnormals(v, f) * (.10 * fbm(v + i * 3.1, 2.2, 4, seed=90))[:, None]
    t = rng.uniform(0, 2 * np.pi); rd = min(1.45, .52 + abs(rng.normal(0, .40))); x_, y_ = rd * np.cos(t), rd * np.sin(t); k = np.argmin((parts[0][0][:, 0] - x_) ** 2 + (parts[0][0][:, 1] - y_) ** 2); g0 = max(parts[0][0][k, 2], 0); yw = rng.uniform(0, 6.28); Rz = np.array([[np.cos(yw), -np.sin(yw), 0], [np.sin(yw), np.cos(yw), 0], [0, 0, 1]]); v = v @ Rz.T * s + [x_, y_, g0 + s * .25]; parts.append((v, f, v[:, :2] * MET + v[:, 2:] * .7 * MET, 0 if rng.rand() < .45 else 1, np.full(len(v), .62)))
o = 0; fs, mt = [], []
for p in parts: fs.append(p[1] + o); mt.append(np.full(len(p[1]), p[3])); o += len(p[0])
V, F, uv, mt, c = np.concatenate([p[0] for p in parts]), np.concatenate(fs), np.concatenate([p[2] for p in parts]), np.concatenate(mt), np.concatenate([p[4] for p in parts]); N = vnormals(V, F)
# split hard breaks: slab tops and rubble facets keep their edges
fnn = fnormals(V, F); fnn /= np.linalg.norm(fnn, axis=1)[:, None] + 1e-12; cn = N[F]; hard = (cn * fnn[:, None]).sum(2) < .80; cn = np.where(hard[..., None], fnn[:, None], cn); fi = F.ravel(); V2, uv2, c2, N2 = V[fi], uv[fi], c[fi], cn.reshape(-1, 3); kk = np.round(np.c_[V2 * 1e5, N2 * 300, uv2 * 1e4]).astype(np.int64); _, i_, inv = np.unique(kk, axis=0, return_index=True, return_inverse=True); V2, uv2, c2, N2 = V2[i_], uv2[i_], c2[i_], N2[i_]; F2 = inv.ravel().reshape(-1, 3); ok = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2]); F2, mt = F2[ok], mt[ok]
bv = BVH(V, F); aov = bv.ao(V2 + N2 * .004, N2, 48, .004, .45); c2 = c2 * (.25 + .75 * np.clip(aov, 0, 1)) ; c3 = np.clip(c2[:, None] * np.array([1.0, .985, .96]), .02, 1); print('ground', len(V2), len(F2), 'slabs', ns, V2.min(0).round(2), V2.max(0).round(2), 'ao', aov.min(), aov.max())
np.savez(D + '/rig.npz', names=np.array(['base']), body_v=V2, body_f=F2, body_uv=uv2, body_n=N2, body_w=np.ones((len(V2), 1)), body_mat=mt, body_c=c3)
