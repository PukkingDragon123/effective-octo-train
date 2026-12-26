# Shared access to the runtime MakeHuman pack (public/assets/characters/mh) for the head / hair / garment tools.
import json, os, numpy as np
from scipy.sparse import csr_matrix, coo_matrix
from scipy.sparse.csgraph import connected_components
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
PACK = os.path.join(REPO, 'public/assets/characters/mh')
T = {'f32': np.float32, 'i16': np.int16, 'u16': np.uint16, 'u32': np.uint32, 'u8': np.uint8, 'i8': np.int8}


class Pack:
    def __init__(self, d=PACK):
        self.m = json.load(open(d + '/mh.json')); self.buf = open(d + '/mh.bin', 'rb').read()
        m = self.m; a = self.arr
        self.b0 = a(m['b0']).reshape(-1, 3).astype(np.float64)
        self.uv = a(m['body']['uv']).reshape(-1, 2).astype(np.float64); self.rv = a(m['body']['rv']).astype(int)
        self.tris = a(m['body']['tris']).reshape(-1, 3).astype(int); self.base = a(m['body']['baseTris']).reshape(-1, 3).astype(int)
        self.mask = a(m['mask']); self.names = m['bones']['names']
        self.si = a(m['skin']['i']).reshape(-1, 4).astype(int); self.sw = a(m['skin']['w']).reshape(-1, 4) / 255.
        self.lm = m['landmarks']

    def arr(self, d): return np.frombuffer(self.buf, T[d['t']], d['n'], d['o'])

    def morph(self, name):
        q = self.m['morphs'][name]; out = np.zeros_like(self.b0); out[self.arr(q['i']).astype(int)] = self.arr(q['d']).reshape(-1, 3) * q['s']; return out

    def body(self, name, face=None):
        b = self.m['bodies'][name]; P = self.b0 + self.arr(b['d']).reshape(-1, 3) * b['s']
        for k, v in (face or {}).items(): P = P + self.morph(k) * v
        return P

    def head_island(self):
        """tri indices + rendered-vertex mask of the outer head's uv island (face, scalp, ears)"""
        n = len(self.uv); t = self.tris; e = np.r_[t[:, [0, 1]], t[:, [1, 2]]]
        nc, lab = connected_components(csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)
        i = lab[np.where(self.rv == self.lm['noseTip'])[0][0]]
        return np.where(lab[t[:, 0]] == i)[0], lab == i


def vnormals(P, t):
    n = np.zeros_like(P); f = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], f)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-20)


def cotan(P, t):
    """cotangent Laplacian (positive semidefinite) and per-corner cotans"""
    n = len(P); I, J, W = [], [], []; C = np.zeros((len(t), 3))
    for k in range(3):
        a, b, c = t[:, k], t[:, (k + 1) % 3], t[:, (k + 2) % 3]
        u, v = P[b] - P[a], P[c] - P[a]
        ct = np.clip((u * v).sum(1) / (np.linalg.norm(np.cross(u, v), axis=1) + 1e-14), .02, 20) * .5; C[:, k] = ct
        I += [b, c]; J += [c, b]; W += [ct, ct]
    I, J, W = map(np.concatenate, (I, J, W)); A = coo_matrix((W, (I, J)), (n, n)).tocsr()
    return csr_matrix((np.asarray(A.sum(1)).ravel(), (range(n), range(n))), (n, n)) - A, C


# ------------------------------------------------------------------ rasteriser (rast.c, built on first use)
import ctypes, subprocess, tempfile
_so = None
def so():
    global _so
    if _so is None:
        f = os.path.join(tempfile.gettempdir(), 'dlb_rast_%d.so' % int(os.path.getmtime(os.path.join(os.path.dirname(__file__), 'rast.c'))))
        if not os.path.exists(f): subprocess.check_call(['gcc', '-O3', '-march=native', '-shared', '-fPIC', os.path.join(os.path.dirname(__file__), 'rast.c'), '-o', f, '-lm'])
        _so = ctypes.CDLL(f)
    return _so
def ptr(a): return a.ctypes.data_as(ctypes.c_void_p)
def rast(p, t, W, H):
    """p (n,3) pixel x, y (down), depth (near = small) -> tri id (H,W), barycentrics (H,W,3)"""
    p = np.ascontiguousarray(p, np.float32); t = np.ascontiguousarray(t, np.int32); i = np.empty((H, W), np.int32); bc = np.zeros((H, W, 2), np.float32); z = np.empty((H, W), np.float32)
    so().rast(ptr(p), ptr(t), len(t), W, H, ptr(i), ptr(bc), ptr(z)); return i, np.dstack([bc, 1 - bc.sum(2)]), z
def view(v, t, n, c=None, S=600, box=None, yaw=0, W=None):
    """quick lit preview of a mesh facing +Z (yaw degrees); box = (cx, cy, size)"""
    W = W or S; a = np.radians(yaw); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); q = v @ R.T; m = n @ R.T
    if box is None: lo, hi = q.min(0), q.max(0); box = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, max(hi[0] - lo[0], hi[1] - lo[1]) * 1.05)
    k = S / box[2]; P = np.c_[(q[:, 0] - box[0]) * k + W / 2, S / 2 - (q[:, 1] - box[1]) * k, -q[:, 2]]; i, b, _ = rast(P, t, W, S)
    N = np.einsum('hwk,hwkc->hwc', b, m[t[i]]); N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9; l1 = np.array([.55, .55, .63]); sh = np.clip(N @ l1, 0, 1) * .9 + np.clip(N @ np.array([-.8, .1, .3]), 0, 1) * .15 + .06
    C = np.einsum('hwk,hwkc->hwc', b, c[t[i]]) if c is not None else .7
    im = sh[..., None] * C * np.ones(3); im[i < 0] = .12; return (np.clip(im, 0, 1) ** (1 / 1.6) * 255).astype(np.uint8)
