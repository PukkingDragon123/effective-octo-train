# Step 4d (python3): garments draped over the sculpted body by a small cloth solver (hcloth.cpp).
#   python3 hcloth.py <work> <id>  ->  <work>/<id>_cloth.npz : pieces {name}_v, _F, _UV, _W (weights), _wn (bone names), _c (dirt / shade)
import sys, os, json, ctypes, subprocess, numpy as np, scipy.sparse as sp
from hlib import *
HERE = os.path.dirname(os.path.abspath(__file__))
work, who = sys.argv[1:3]
so = os.environ.get('HCLOTH_SO', os.path.dirname(SO) + '/hcloth.so')
if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(HERE + '/hcloth.cpp'):
    subprocess.check_call(['g++', '-O3', '-march=native', '-shared', '-fPIC', HERE + '/hcloth.cpp', '-o', so])
CL = ctypes.CDLL(so)
g, s, lw = [np.load(f'{work}/{who}_{k}.npz') for k in ('gen', 'sculpt', 'low')]
I = sp.load_npz(work + '/interp.npz')
LM = json.load(open(HERE + '/hlandmarks.json'))
v, F = s['hco'].astype(float), g['hF']
lo = lw['lo'].astype(float)
nk = len(lo)
bones = [str(b) for b in g['bones']]
J = lambda n: s['bhead'][bones.index(n)].astype(float)
vn = vnormals(v, F)
B = BVH(v, tris(F))
tree = cKDTree(v)
Wk = g['W'][g['keep']]
unit = lambda a: np.asarray(a, float) / (np.linalg.norm(a) + 1e-12)
R = np.random.RandomState(3)
OUT = {}


class Grid:
    """a cloth patch: (nv rows, nu columns), optionally closed around; built from positions, simulated, exported"""

    def __init__(s_, P, closed=False, size=None):
        s_.nv, s_.nu = P.shape[:2]
        s_.closed = closed
        s_.x = P.reshape(-1, 3).astype(float).copy()
        s_.w = np.ones(len(s_.x))
        i, j = np.meshgrid(np.arange(s_.nv - 1), np.arange(s_.nu if closed else s_.nu - 1), indexing='ij')
        k = (j + 1) % s_.nu
        s_.F = np.stack([i * s_.nu + j, i * s_.nu + k, (i + 1) * s_.nu + k, (i + 1) * s_.nu + j], -1).reshape(-1, 4)
        ii, jj = np.meshgrid(np.arange(s_.nv), np.arange(s_.nu), indexing='ij')
        id_ = lambda a, b: a * s_.nu + (b % s_.nu if closed else b)
        C1 = []
        for di, dj, kind in ((0, 1, 0), (1, 0, 1), (1, 1, 2), (1, -1, 2), (0, 2, 3), (2, 0, 4)):
            m = (ii + di < s_.nv)
            if not closed:
                m &= (jj + dj < s_.nu) & (jj + dj >= 0)
            C1.append(np.stack([id_(ii[m], jj[m]), id_(ii[m] + di, jj[m] + dj), np.full(m.sum(), kind)], 1))
        s_.con = np.concatenate(C1)
        s_.extra = []

    def rest(s_, uv):
        """rest lengths from a flat pattern (rows, cols, 2) in metres"""
        if s_.closed:
            per = uv[:, -1, 0] - uv[:, 0, 0]
        U = uv.reshape(-1, 2)
        d = U[s_.con[:, 0]] - U[s_.con[:, 1]]
        if s_.closed:
            W = s_.W0
            d[:, 0] = d[:, 0] - W * np.round(d[:, 0] / W)
        s_.r = np.linalg.norm(d, axis=1)

    def run(s_, steps=300, iters=14, thick=.004, self_=.006, gravity=9.8, damp=.985, fric=.35, shear=.5, bend=.12, dt=1 / 90, body=None, also=None):
        kind = s_.con[:, 2]
        soft = np.where(kind < 2, 0.02, np.where(kind == 2, 1 - shear, -bend))
        con, r = s_.con[:, :2], s_.r.copy()
        if s_.extra:
            e = np.array([q[:2] for q in s_.extra], int)
            con, r, soft = np.r_[con, e], np.r_[r, [q[2] for q in s_.extra]], np.r_[soft, [q[3] for q in s_.extra]]
        con = A(con, i32)
        x = A(s_.x)
        lo_, hi_ = x.min(0) - .15, x.max(0) + .15
        m = ((v > lo_) & (v < hi_)).all(1) & (body if body is not None else True)
        bp, bn = A(v[m]), A(vn[m])
        if also is not None:
            bp, bn = A(np.r_[bp, also[0]]), A(np.r_[bn, also[1]])
        CL.cloth(P(x), P(A(s_.w)), len(x), P(con), P(A(r)), P(A(soft)), len(con), P(bp), P(bn), len(bp), cf(thick), cf(self_), cf(gravity), cf(damp), cf(fric), steps, iters, cf(dt))
        s_.x = x.astype(float)
        return s_


def subdiv(X, nv, nu, closed, k=2):
    """smooth resampling of a grid with a bicubic spline"""
    from scipy.ndimage import map_coordinates
    P_ = X.reshape(nv, nu, 3)
    if closed:
        P_ = np.concatenate([P_[:, -4:], P_, P_[:, :4]], 1)
        jj = np.arange(nu * k) / k + 4
    else:
        jj = np.arange((nu - 1) * k + 1) / k
    ii = np.arange((nv - 1) * k + 1) / k
    a, b = np.meshgrid(ii, jj, indexing='ij')
    return np.stack([map_coordinates(P_[..., q], [a, b], order=3, mode='nearest') for q in range(3)], -1)


def grid_faces(nv, nu, closed):
    i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu if closed else nu - 1), indexing='ij')
    k = (j + 1) % nu
    return np.stack([i * nu + j, i * nu + k, (i + 1) * nu + k, (i + 1) * nu + j], -1).reshape(-1, 4)


def body_weights(x, k=6):
    """skin weights of the closest skin, softly averaged"""
    t = cKDTree(lo)
    d, i = t.query(x, k=k)
    w = 1 / (d + .004) ** 2
    w /= w.sum(1, keepdims=True)
    return (Wk[i] * w[..., None]).sum(1)


def outward(F_, x, ref=None):
    """orient the faces away from the body"""
    c = x[F_].mean(1)
    n = np.cross(x[F_[:, 2]] - x[F_[:, 0]], x[F_[:, 3]] - x[F_[:, 1]])
    q = lo[cKDTree(lo).query(c)[1]] if ref is None else ref
    d = ((c - q) * n).sum(1)
    return F_ if np.median(np.sign(d)) > 0 else F_[:, ::-1]


def fray(x, F_, it=4, k=.55, jit=.0035, seed=0, below=1e9):
    """torn edges: the boundary left by missing quads runs in curves and threads instead of stairs"""
    e = np.sort(np.stack([F_, np.roll(F_, -1, 1)], -1).reshape(-1, 2), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    b = u[c == 1]
    nb = np.zeros(len(x))
    np.add.at(nb, b.reshape(-1), 1)
    on = (nb > 0) & (x[:, 2] < below)
    x = x.copy()
    for _ in range(it):
        s_ = np.zeros_like(x)
        np.add.at(s_, b[:, 0], x[b[:, 1]])
        np.add.at(s_, b[:, 1], x[b[:, 0]])
        x[on] += k * (s_[on] / nb[on, None] - x[on])
    r = np.random.RandomState(seed)
    x[on] += r.normal(0, jit, (on.sum(), 3)) * [.6, .3, 1.4]
    return x


def piece(name, x, F_, UV, W, col=None, mat=None):
    OUT[name + '_v'], OUT[name + '_F'], OUT[name + '_UV'], OUT[name + '_W'] = x.astype(f32), F_, np.asarray(UV, f32), W.astype(f32)
    n = vnormals(x, F_)
    bb = BVH(np.r_[x, v], np.r_[tris(F_), tris(F) + len(x)])
    a = np.minimum(bb.ao(x + n * .001, n, 40, 1e-3, .10), 1)
    OUT[name + '_ao'] = a
    if col is not None:
        OUT[name + '_c'] = np.asarray(col, f32)
    if mat is not None:
        OUT[name + '_m'] = np.asarray(mat)
    print('  piece', name, 'verts', len(x), 'quads', len(F_), 'ao', a.mean().round(2))


# the trunk and legs alone, for outlines that must not run into the arms
_a = [i for i, b in enumerate(bones) if b.startswith(('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal'))]
_aw = np.asarray(I @ Wk[:, _a].sum(1)).ravel()
_fm = _aw[F].max(1) < .5
B1 = BVH(v, tris(F[_fm]))


def section(z, n, off=0.0, x0=0.0, y0=None, hull=True, mask=None):
    """the outline of the body at height z seen from an axis: n points around, + off"""
    y0 = J('spine04')[1] if y0 is None else y0
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    d = np.stack([np.sin(a), np.cos(a), a * 0], 1)            # 0 = front, then to its right (+x)
    o = np.array([x0, y0, z]) + d * .60
    t, i = B1.rays(o, -d, 0, .60)
    r = np.where(i >= 0, .60 - t, np.nan)
    if mask is not None:
        r = np.where(r > mask, np.nan, r)
    ok = ~np.isnan(r)
    r = np.interp(np.arange(n), np.where(ok)[0], r[ok], period=n)
    p = np.stack([x0 + d[:, 0] * r, y0 + d[:, 1] * r], 1)
    if hull:
        from scipy.spatial import ConvexHull
        h = p[ConvexHull(p).vertices]
        e0, e1 = h, np.roll(h, -1, 0)
        rr = np.zeros(n)
        for k in range(n):
            dd = d[k, :2]
            best = 0
            q = e0 - np.array([x0, y0])
            e = e1 - e0
            den = dd[0] * -e[:, 1] + dd[1] * e[:, 0]
            den = np.where(np.abs(den) < 1e-12, 1e-12, den)
            t_ = (q[:, 0] * -e[:, 1] + q[:, 1] * e[:, 0]) / den
            u_ = (dd[0] * q[:, 1] - dd[1] * q[:, 0]) / den
            m = (t_ > 0) & (u_ > -1e-6) & (u_ < 1 + 1e-6)
            rr[k] = t_[m].max() if m.any() else r[k]
        r = rr
    r = r + off
    return np.stack([x0 + d[:, 0] * r, y0 + d[:, 1] * r, np.full(n, z)], 1)


def skirt_weights(x, top, knee, ankle, split=.05):
    """a wrapped skirt: the hips above, the two legs below, sharing the cloth between them"""
    W = np.zeros((len(x), len(bones)))
    z = x[:, 2]
    leg = sstep(top, top - (top - knee) * .55, z)
    r = sstep(-split, split, x[:, 0])
    lower = sstep(knee + .05, knee - .06, z)
    W[:, bones.index('root')] = 1 - leg
    for q, k in (('R', r), ('L', 1 - r)):
        up1 = sstep(top - (top - knee) * .35, top - (top - knee) * .65, z)
        W[:, bones.index('upperleg01.' + q)] = leg * k * (1 - lower) * (1 - up1)
        W[:, bones.index('upperleg02.' + q)] = leg * k * (1 - lower) * up1
        W[:, bones.index('lowerleg01.' + q)] = leg * k * lower
    return W


def skirt(zt, zb, nu, nv, ease_=.012, pleats=6, pdepth=.012, pspan=.42, flare=1.0, spare=1.02, hipz=None, taper=0.0, pin=2, steps=260, front=0, **kw):
    """a wrapped tube: gathered at the waist, a bundle of pleats in front"""
    zs = zt + (zb - zt) * np.linspace(0, 1, nv) ** 1.0
    hipz = hipz or J('upperleg01.R')[2]
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    sec = section
    if front:      # most of the columns go into the pleats, few around the plain back
        nf_ = int(front) // 2 * 2
        a = np.r_[np.linspace(0, pspan * 1.08, nf_ // 2, endpoint=False), np.linspace(pspan * 1.08, 2 * np.pi - pspan * 1.08, nu - nf_, endpoint=False), np.linspace(2 * np.pi - pspan * 1.08, 2 * np.pi, nf_ // 2, endpoint=False)]

        def sec(z, n, off):
            q = section(z, 360, off)
            i = a / (2 * np.pi) * 360
            j = i.astype(int)
            f = (i - j)[:, None]
            return q[j % 360] * (1 - f) + q[(j + 1) % 360] * f
    aw = np.minimum(a, 2 * np.pi - a) * np.where(a > np.pi, -1, 1)
    zig = np.where(np.abs(aw) < pspan, np.cos(aw / pspan * np.pi * pleats) * np.clip(np.cos(aw / pspan * np.pi / 2), 0, 1) ** .5, 0) * pdepth if pleats else a * 0
    hip = sec(hipz, nu, ease_)
    ctr = np.array([0, J('spine04')[1]])
    rows = []
    for z in zs:
        s_ = sec(max(z, hipz - .02), nu, ease_)
        if z < hipz:
            k = (hipz - z) / (hipz - zb)
            s_ = hip.copy()
            s_[:, :2] = ctr + (hip[:, :2] - ctr) * (1 + (flare - 1) * k)
        d = unit_rows(s_[:, :2] - ctr)
        k = sstep(zt + .001, zt - .06, z)
        s_[:, :2] += d * (zig * (.45 + .55 * k))[:, None]
        s_[:, 2] = z
        rows.append(s_)
    G = Grid(np.array(rows), closed=True)
    h = G.x.reshape(nv, nu, 3)
    ref = h[np.argmin(np.abs(zs - hipz + .05))]
    seg = np.linalg.norm(np.roll(ref, -1, 0) - ref, axis=1) * spare
    u = np.r_[0, np.cumsum(seg)]
    G.W0 = u[-1]
    uu, vv = np.meshgrid(u[:-1], zt - zs)
    k = 1 - taper * ((zt - zs) / (zt - zb))[:, None]
    G.rest(np.stack([uu, vv], -1))
    G.w[:nu * pin] = 0
    G.u, G.zs = u, zs
    return G.run(steps=steps, **kw)


unit_rows = lambda q: q / (np.linalg.norm(q, axis=-1, keepdims=True) + 1e-12)


def skirt_uv(G, x, k, tile):
    """corner uvs of a closed grid subdivided k times, in tiles"""
    nu, nv = G.nu * k, len(x) // (G.nu * k)
    u = np.interp(np.arange(nu + 1) / k, np.arange(G.nu + 1), G.u) / tile[0]
    vv = np.interp(np.arange(nv) / k, np.arange(G.nv), G.zs[0] - G.zs) / tile[1]
    i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu), indexing='ij')
    return np.stack([np.stack([u[j], -vv[i]], -1), np.stack([u[j + 1], -vv[i]], -1), np.stack([u[j + 1], -vv[i + 1]], -1), np.stack([u[j], -vv[i + 1]], -1)], 2).reshape(-1, 4, 2)


exec(open(f'{HERE}/cloth_{who}.py').read())
np.savez(f'{work}/{who}_cloth.npz', bones=np.array(bones), **OUT)
print('CLOTH', who, [k[:-2] for k in OUT if k.endswith('_v')])
