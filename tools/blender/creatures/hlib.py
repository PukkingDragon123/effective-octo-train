# numpy side of the human-form monsters: native helpers (hbake.cpp), mesh maths, sculpt brushes.
import ctypes, os, subprocess, numpy as np
import scipy.sparse as sp
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__))
SO = os.environ.get('HBAKE_SO', '/tmp/hbake.so')
if not os.path.exists(SO) or os.path.getmtime(SO) < os.path.getmtime(HERE + '/hbake.cpp'):
    subprocess.check_call(['g++', '-O3', '-march=native', '-fopenmp', '-shared', '-fPIC', HERE + '/hbake.cpp', '-o', SO])
C = ctypes.CDLL(SO)
f32, i32 = np.float32, np.int32
P = lambda a: a.ctypes.data_as(ctypes.c_void_p)
cf = ctypes.c_float
C.bvh_new.restype = ctypes.c_void_p


def A(a, t=f32):
    return np.ascontiguousarray(a, dtype=t)


class BVH:
    def __init__(s, v, f):
        s.v, s.f = A(v), A(f, i32)
        s.h = ctypes.c_void_p(C.bvh_new(P(s.v), len(s.v), P(s.f), len(s.f)))

    def rays(s, o, d, tmin=0., tmax=1.):
        o, d = A(o), A(d)
        t, i = np.empty(len(o), f32), np.empty(len(o), i32)
        C.rays(s.h, P(o), P(d), len(o), cf(tmin), cf(tmax), P(t), P(i))
        return t, i

    def ao(s, p, n, nr=48, eps=4e-4, dist=0.25):
        p, n = A(p), A(n)
        out = np.empty(len(p), f32)
        C.ao(s.h, P(p), P(n), len(p), nr, cf(eps), cf(dist), P(out))
        return out


def fbm(p, freq, oct=4, gain=0.5, seed=0, ridged=False):
    p = A(p)
    o = np.empty(len(p), f32)
    C.fbm(P(p), len(p), cf(freq), oct, cf(gain), seed, int(ridged), P(o))
    return o


def worley(p, freq, jitter=1.0, seed=0):
    p = A(p)
    o = np.empty((len(p), 3), f32)
    C.worley(P(p), len(p), cf(freq), cf(jitter), seed, P(o))
    return o[:, 0], o[:, 1], o[:, 2]


def tris(F):
    return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


def vnormals(v, F):
    if F.shape[1] == 4:
        fn = np.cross(v[F[:, 2]] - v[F[:, 0]], v[F[:, 3]] - v[F[:, 1]])
    else:
        fn = np.cross(v[F[:, 1]] - v[F[:, 0]], v[F[:, 2]] - v[F[:, 0]])
    n = np.zeros_like(v)
    for k in range(F.shape[1]):
        for a in range(3):
            n[:, a] += np.bincount(F[:, k], fn[:, a], len(v))
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-20)


class Mesh:
    """Topology helper: neighbour averaging on a quad mesh."""

    def __init__(s, F, n):
        a = np.concatenate([F[:, i] for i in range(4)] + [F[:, (i + 1) % 4] for i in range(4)])
        b = np.concatenate([F[:, (i + 1) % 4] for i in range(4)] + [F[:, i] for i in range(4)])
        M = sp.csr_matrix((np.ones(len(a), f32), (a, b)), (n, n))
        M.data[:] = 1
        s.M = sp.diags(1 / np.maximum(1, np.asarray(M.sum(1)).ravel()).astype(f32)) @ M
        s.F, s.n = F, n

    def smooth(s, x, it=1, k=0.5):
        for _ in range(it):
            x = x + k * (s.M @ x - x)
        return x


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(d, r):
    return np.exp(-(d / r) ** 2)


def raster(uv, attr, F, W, H=None):
    """uv: per-corner (nf,4,2), attr per vertex (n,C) -> (H,W,C) float image, mask"""
    H = H or W
    attr = A(attr.reshape(len(attr), -1))
    k = F.shape[1]
    tu = np.arange(len(F) * k).reshape(-1, k)
    q = (lambda x: np.concatenate([x[:, [0, 1, 2]], x[:, [0, 2, 3]]])) if k == 4 else (lambda x: x)
    u, tu, tf = A(uv.reshape(-1, 2)), A(q(tu), i32), A(q(F), i32)
    out, m = np.zeros((H, W, attr.shape[1]), f32), np.zeros((H, W), np.uint8)
    C.raster(P(u), P(attr), P(tu), P(tf), len(tf), attr.shape[1], W, H, P(out), P(m))
    return out, m.astype(bool)


def dilate(im, mask, px=24):
    from scipy.ndimage import distance_transform_edt
    d, (iy, ix) = distance_transform_edt(~mask, return_indices=True)
    return im[iy, ix]


class TPS:
    """3D thin-plate (|r|) warp from points a to points b."""

    def __init__(s, a, b, reg=0.0):
        s.a = a = np.asarray(a, float)
        n = len(a)
        K = np.linalg.norm(a[:, None] - a[None], axis=2) + reg * np.eye(n)
        Q = np.c_[np.ones(n), a]
        s.w = np.linalg.solve(np.block([[K, Q], [Q.T, np.zeros((4, 4))]]), np.r_[np.asarray(b, float), np.zeros((4, 3))])

    def __call__(s, p):
        o = np.empty((len(p), 3))
        for i in range(0, len(p), 100000):
            q = np.asarray(p[i:i + 100000], float)
            o[i:i + 100000] = np.linalg.norm(q[:, None] - s.a[None], axis=2) @ s.w[:-4] + np.c_[np.ones(len(q)), q] @ s.w[-4:]
        return o
