"""Construction library for the Thai rural buildings (garage, salas, shrines, temple, stalls).

Runs inside Blender's Python (numpy + bpy). Everything is authored in the GAME frame: metres,
x right, y up, front = +z. A Builder collects parts (real boards, sheets, posts, tiles) per
material, then finish() splits normals by angle, bakes ambient occlusion and contact dirt into
vertex colours (BVH ray casts) and returns arrays for the GLB writer (glb.py).

Material names 'zinc', 'wall', 'wood' ... are the shipped photo sets (materials.glb); names that
start with 'g:' use the game's shared prop materials (src/props/lib/materials.js).
"""
import math
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PI = math.pi

# metres covered by one texture repeat
TILE = {'zinc': 1.7, 'wall': 3.1, 'lime': 2.0, 'moss': 1.8, 'brickpl': 1.85, 'floor': 5.0, 'conc': 3.0,
        'wood': 1.8, 'paintwood': 1.4, 'clay': 1.6, 'steel': 1.2, 'gilt': 0.8, 'glazed': 1.6}
# v ranges (0..1) of the clean boards inside the plank photos (no seams inside a board)
ROWS = {
    'wood': [((a + 9) / 1024, (b - 9) / 1024) for a, b in zip([40, 118, 197, 276, 355, 434, 512, 590, 669, 748, 826, 906], [118, 197, 276, 355, 434, 512, 590, 669, 748, 826, 906, 986])],
    'paintwood': [(a / 1024, b / 1024) for a, b in [(10, 116), (124, 227), (235, 342), (351, 439), (447, 513), (529, 611), (771, 854), (863, 929), (939, 1010)]],
}


def srgb(h):
    if not isinstance(h, int):
        return np.asarray(h, float)
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# ------------------------------------------------------------------------------------ noise
_P = np.random.default_rng(1234).permutation(512)
_P = np.concatenate([_P, _P, _P, _P])
_G = np.random.default_rng(77).normal(size=(512, 3))
_G /= np.linalg.norm(_G, axis=1)[:, None]


def noise(P, f=1.0, seed=0):
    """Gradient noise, P (n,3) -> (n,) about -0.7..0.7"""
    P = np.asarray(P, float) * f + seed * 17.31
    i = np.floor(P).astype(int)
    d = P - i
    i = i & 511
    w = d * d * d * (d * (d * 6 - 15) + 10)
    out = 0
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1):
                h = _P[_P[(i[:, 0] + x) & 511] + ((i[:, 1] + y) & 511)] + ((i[:, 2] + z) & 511)
                g = _G[_P[h] & 511]
                dot = g[:, 0] * (d[:, 0] - x) + g[:, 1] * (d[:, 1] - y) + g[:, 2] * (d[:, 2] - z)
                wx = w[:, 0] if x else 1 - w[:, 0]
                wy = w[:, 1] if y else 1 - w[:, 1]
                wz = w[:, 2] if z else 1 - w[:, 2]
                out = out + dot * wx * wy * wz
    return out


def fbm(P, f=1.0, seed=0, o=3):
    a, s, r = 1.0, 0.0, 0
    for k in range(o):
        r = r + noise(P, f * 2 ** k, seed + k * 3.7) * a
        s += a
        a *= 0.5
    return r / s


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------ transforms
def rot(rx=0, ry=0, rz=0):
    """YXZ Euler (yaw, then pitch, then roll), column vectors"""
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Y @ X @ Z


def mat4(p=(0, 0, 0), r=None, s=1):
    M = np.eye(4)
    R = np.eye(3) if r is None else (rot(0, r, 0) if np.isscalar(r) else (np.asarray(r) if np.ndim(r) == 2 else rot(*r)))
    M[:3, :3] = R @ np.diag(np.broadcast_to(np.asarray(s, float), 3))
    M[:3, 3] = p
    return M


def look(a, b, up=(0, 1, 0)):
    """Rotation taking +Y to the direction a->b (posts, rails) and +X roughly horizontal"""
    d = np.asarray(b, float) - np.asarray(a, float)
    y = d / np.linalg.norm(d)
    u = np.asarray(up, float)
    if abs(np.dot(u, y)) > 0.98:
        u = np.array([0, 0, 1.0])
    x = np.cross(y, u)
    x /= np.linalg.norm(x)
    z = np.cross(x, y)
    return np.stack([x, y, z], 1)


# ------------------------------------------------------------------------------------ shapes
# every shape returns V (n,3), F (m,3), UV (m,3,2) in metres (u across, v along the grain)
def _grid(nu, nv):
    i = np.arange((nu + 1) * (nv + 1)).reshape(nv + 1, nu + 1)
    a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
    return np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])


def surf(us, vs, fn, uv=None):
    """Tensor surface: fn(U, V) -> (n,3); faces wind so that dP/du x dP/dv is outward"""
    U, W = np.meshgrid(us, vs)
    U, W = U.ravel(), W.ravel()
    V = np.asarray(fn(U, W), float)
    F = _grid(len(us) - 1, len(vs) - 1)
    T = np.stack([U, W], 1) if uv is None else uv(U, W)
    return V, F, T[F]


def _axis(h, r, seg, bs=1):
    inner = max(h - r, 1e-5)
    n = max(1, int(math.ceil(2 * inner / seg)))
    mid = np.linspace(-inner, inner, n + 1)
    if r <= 1e-6:
        return mid
    b = [-inner - r * math.cos(k / bs * PI / 2) for k in range(bs)]
    return np.concatenate([b, mid, -np.array(b[::-1])])


def box(w, h, d, r=0.006, seg=0.5, bs=1, base=True, grain='y', faces='xXyYzZ'):
    """Chamfered box. base: origin at the bottom centre. grain: axis the boards run along"""
    r = min(r, w * .45, h * .45, d * .45)
    seg = np.broadcast_to(np.asarray(seg, float), 3)
    H = np.array([w, h, d]) / 2
    ax = [_axis(H[i], r, seg[i], bs) for i in range(3)]
    I = H - r
    VV, FF, UU = [], [], []
    off = 0
    g = 'xyz'.index(grain)
    for a in range(3):
        for sgn, nm in ((1, 'XYZ'[a]), (-1, 'xyz'[a])):
            if nm not in faces:
                continue
            o = [i for i in range(3) if i != a]
            if a == 1:
                o = [2, 0]
            if a == 0:
                o = [1, 2]
            U, W = np.meshgrid(ax[o[0]], ax[o[1]])
            P = np.zeros((U.size, 3))
            P[:, o[0]], P[:, o[1]], P[:, a] = U.ravel(), W.ravel(), sgn * H[a]
            Q = np.clip(P, -I, I)
            D = P - Q
            L = np.linalg.norm(D, axis=1)
            L[L < 1e-9] = 1
            if r > 1e-6:
                P = Q + D / L[:, None] * r
            F = _grid(len(ax[o[0]]) - 1, len(ax[o[1]]) - 1)
            if sgn < 0:
                F = F[:, ::-1]
            if a == g:
                T = np.stack([P[:, o[0]], P[:, o[1]]], 1)
            else:
                c = [i for i in o if i != g][0]
                T = np.stack([P[:, c], P[:, g]], 1)
            VV.append(P)
            FF.append(F + off)
            UU.append(T[F])
            off += len(P)
    V = np.concatenate(VV)
    if base:
        V[:, 1] += h / 2
    return V, np.concatenate(FF), np.concatenate(UU)


def lathe(prof, n=16, a0=0.0, a1=2 * PI, flute=None):
    """Turned profile [[r, y], ...] bottom to top"""
    P = np.asarray(prof, float)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    us = np.linspace(a0, a1, n + 1)
    rm = max(P[:, 0].max(), 1e-3)

    def fn(U, W):
        r = np.interp(W, L, P[:, 0])
        y = np.interp(W, L, P[:, 1])
        if flute is not None:
            r = r * flute(U, W)
        return np.stack([np.sin(U) * r, y, np.cos(U) * r], 1)
    return surf(us, L, fn, lambda U, W: np.stack([U * rm, W], 1))


def cyl(r0, r1, h, n=12, ch=0.004, seg=None):
    pr = [[0, 0], [r0 - ch, 0], [r0, ch]]
    if seg:
        k = max(1, int(h / seg))
        for i in range(1, k):
            t = i / k
            pr.append([r0 + (r1 - r0) * t, ch + (h - 2 * ch) * t])
    pr += [[r1, h - ch], [r1 - ch, h], [0, h]]
    return lathe(pr, n)


def _frames(P, up=None):
    n = len(P)
    T = np.zeros_like(P)
    T[1:-1] = P[2:] - P[:-2]
    T[0], T[-1] = P[1] - P[0], P[-1] - P[-2]
    T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
    N = np.zeros_like(P)
    v = np.array(up if up is not None else ([0, 1, 0] if abs(T[0][1]) < .9 else [1, 0, 0]), float)
    for i in range(n):
        if up is not None:
            v = np.array(up, float)
        v = v - T[i] * np.dot(v, T[i])
        v /= max(np.linalg.norm(v), 1e-9)
        N[i] = v
    return T, N, np.cross(T, N)


def tube(P, r=0.01, n=6, caps=True, up=None, flat=1.0):
    """Tube along points; r scalar, array or fn(t); flat = squash across the binormal"""
    P = np.asarray(P, float)
    T, N, B = _frames(P, up)
    t = np.linspace(0, 1, len(P))
    R = np.asarray([r(x) for x in t]) if callable(r) else np.broadcast_to(np.asarray(r, float), len(P))
    a = np.linspace(0, 2 * PI, n + 1)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    V = (P[:, None] + (N[:, None] * np.cos(a)[None, :, None] + B[:, None] * (np.sin(a) * flat)[None, :, None]) * R[:, None, None]).reshape(-1, 3)
    F = _grid(n, len(P) - 1)
    T2 = np.stack([np.tile(a, len(P)) * max(R.max(), 1e-3), np.repeat(L, n + 1)], 1)
    U = T2[F]
    if caps:
        VV, FF, UU = [V], [F], [U]
        off = len(V)
        for i, s in ((0, -1), (len(P) - 1, 1)):
            ring = V[i * (n + 1):(i + 1) * (n + 1) - 1]
            VV.append(np.concatenate([ring, P[i][None]]))
            k = np.arange(n)
            f = np.stack([k, (k + 1) % n, np.full(n, n)], 1)
            if s < 0:
                f = f[:, ::-1]
            FF.append(f + off)
            UU.append(np.zeros((n, 3, 2)))
            off += n + 1
        return np.concatenate(VV), np.concatenate(FF), np.concatenate(UU)
    return V, F, U


def sweep(prof, P, up=(0, 1, 0), closed=True, scale=None, caps=True):
    """Sweep a 2D profile [[x, y], ...] (counter-clockwise, x = side, y = up) along points"""
    P = np.asarray(P, float)
    pr = np.asarray(prof, float)
    if closed:
        pr = np.concatenate([pr, pr[:1]])
    T, N, B = _frames(P, up)
    m = len(pr)
    s = np.ones(len(P)) if scale is None else np.asarray([scale(x) for x in np.linspace(0, 1, len(P))])
    V = (P[:, None] - B[:, None] * (pr[:, 0][None, :, None] * s[:, None, None]) * -1 + N[:, None] * (pr[:, 1][None, :, None] * s[:, None, None])).reshape(-1, 3)
    pl = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    F = _grid(m - 1, len(P) - 1)
    T2 = np.stack([np.tile(pl, len(P)), np.repeat(L, m)], 1)
    U = T2[F]
    # orient outward (area-weighted test against the profile centre)
    c = P[len(P) // 2]
    nrm = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    cen = V[F].mean(1)
    axis = P[np.clip(np.round(np.interp(np.arange(len(F)) % (m - 1), [0, 1], [0, 0])).astype(int), 0, 0)]
    if closed:
        ring = (F[:, 0] // m)
        mid = V.reshape(len(P), m, 3)[:, :-1].mean(1)[np.clip(ring, 0, len(P) - 1)]
        if np.sum(np.sum(nrm * (cen - mid), 1)) < 0:
            F, U = F[:, ::-1], U[:, ::-1]
    if caps and closed:
        from mathutils.geometry import tessellate_polygon
        tri = np.array(tessellate_polygon([[Vector((x, y, 0)) for x, y in pr[:-1]]]))
        VV, FF, UU = [V], [F], [U]
        off = len(V)
        for i, sg in ((0, -1), (len(P) - 1, 1)):
            ring = V[i * m:(i + 1) * m - 1]
            n0 = np.cross(ring[tri[:, 1]] - ring[tri[:, 0]], ring[tri[:, 2]] - ring[tri[:, 0]])
            f = np.where((np.sum(n0 * T[i] * sg, 1) < 0)[:, None], tri[:, ::-1], tri)
            VV.append(ring)
            FF.append(f + off)
            UU.append(pr[:-1][f])
            off += len(ring)
        V, F, U = np.concatenate(VV), np.concatenate(FF), np.concatenate(UU)
    return V, F, U


def plate(outline, depth, bevel=0.0, holes=(), res=1):
    """Cut-out board: 2D outline(s) in XY extruded along Z (centred), rounded edges (Blender curve)"""
    cu = bpy.data.curves.new('p', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = max(depth / 2 - bevel, 0)
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    for poly in [outline, *holes]:
        sp = cu.splines.new('POLY')
        sp.points.add(len(poly) - 1)
        for i, (x, y) in enumerate(poly):
            sp.points[i].co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    if bevel:
        cu.offset = -bevel
    ob = bpy.data.objects.new('p', cu)
    bpy.context.collection.objects.link(ob)
    me = ob.to_mesh()
    V, F = mesh_arrays(me)
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    return V, F, V[F][:, :, :2].copy()


def mesh_arrays(me):
    me.calc_loop_triangles()
    V = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    F = np.empty(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get('vertices', F)
    return V.reshape(-1, 3), F.reshape(-1, 3)


def curve(ctrl, n=24, closed=False):
    """Catmull-Rom through control points (any dimension)"""
    C = np.asarray(ctrl, float)
    k = len(C)
    if closed:
        C = np.concatenate([C[-1:], C, C[:2]])
        segs = k
    else:
        C = np.concatenate([2 * C[:1] - C[1:2], C, 2 * C[-1:] - C[-2:-1]])
        segs = k - 1
    t = np.linspace(0, segs, n + (0 if closed else 1), endpoint=not closed)
    i = np.minimum(t.astype(int), segs - 1)
    f = (t - i)[:, None]
    p0, p1, p2, p3 = C[i], C[i + 1], C[i + 2], C[i + 3]
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)


# ------------------------------------------------------------------------------------ builder
class Builder:
    def __init__(self, seed=1):
        self.rng = np.random.default_rng(seed)
        self.parts = []
        self.stack = [np.eye(4)]
        self.group = 'main'
        self.uvseed = 0

    # transform stack
    def push(self, p=(0, 0, 0), r=None, s=1):
        self.stack.append(self.stack[-1] @ mat4(p, r, s))
        return self

    def pop(self):
        self.stack.pop()

    class _At:
        def __init__(self, b, a):
            self.b, self.a = b, a

        def __enter__(self):
            self.b.push(*self.a)

        def __exit__(self, *e):
            self.b.pop()

    def at(self, p=(0, 0, 0), r=None, s=1):
        return Builder._At(self, (p, r, s))

    def u(self, a=0.0, b=1.0):
        return float(self.rng.uniform(a, b))

    def add(self, mat, shape, p=(0, 0, 0), r=None, s=1, col=0xffffff, deform=None, uvo=None, vary=0.0, tint=None,
            ao=1.0, dirt=1.0, uvs=1.0, row=None, group=None, double=False, uvkeep=False):
        """col: hex | rgb | fn(P world) -> (n,3) linear. vary: random brightness per part.
        tint: fn(P, C) -> C afterwards. row: plank row for the board photos (None = random)."""
        V, F, UV = shape
        V = np.array(V, float)
        UV = np.array(UV, float) * uvs
        if deform is not None:
            V = np.asarray(deform(V), float)
        M = self.stack[-1] @ mat4(p, r, s)
        W = V @ M[:3, :3].T + M[:3, 3]
        if np.linalg.det(M[:3, :3]) < 0:
            F, UV = F[:, ::-1], UV[:, ::-1]
        if callable(col):
            C = np.array(col(W), float)
        else:
            C = np.tile(srgb(col), (len(W), 1))
        if vary:
            C = C * (1 + self.u(-vary, vary))
        if tint is not None:
            C = tint(W, C)
        if not uvkeep:
            if mat in ROWS:
                UV = self._board_uv(mat, UV, row)
            else:
                T = TILE.get(mat, 1.0)
                o = np.array([self.u(), self.u()]) if uvo is None else np.asarray(uvo, float)
                UV = UV / T + o
        self.parts.append(dict(mat=mat, V=W, F=np.asarray(F, int), UV=UV, C=C, ao=ao, dirt=dirt, group=group or self.group, double=double))
        return self

    def _board_uv(self, mat, UV, row):
        """Map a board (u across, v along, metres) onto one photographed plank"""
        T = TILE[mat]
        rows = ROWS[mat]
        r = rows[int(self.rng.integers(len(rows))) if row is None else row % len(rows)]
        lo, hi = r
        u = UV[..., 0]
        c, w = (u.min() + u.max()) / 2, max(u.max() - u.min(), 1e-4)
        need = w / T
        k = min(1.0, (hi - lo) / need)  # wide boards squeeze the grain a little
        across = (lo + hi) / 2 + (u - c) / T * k
        along = UV[..., 1] / T + self.u()
        out = np.empty_like(UV)
        if mat == 'wood':  # planks run along the photo's x
            out[..., 0], out[..., 1] = along, across
        else:
            out[..., 0], out[..., 1] = across, along
        return out

    # ---------------------------------------------------------------- common construction parts
    def beam(self, a, b, w=0.05, h=0.1, mat='wood', col=0x9a8a78, up=(0, 1, 0), r=0.005, sag=0.0, warp=0.004, vary=0.12, ends=0.0, **kw):
        """Sawn timber (or any box section) from a to b: w across, h along `up`, slight bow and twist"""
        a, b = np.asarray(a, float), np.asarray(b, float)
        L = np.linalg.norm(b - a)
        d = (b - a) / L
        u = np.asarray(up, float)
        if abs(np.dot(u, d)) > 0.98:
            u = np.array([0, 0, 1.0])
        x = np.cross(d, u)
        x /= np.linalg.norm(x)
        z = np.cross(x, d)
        R = np.stack([x, d, z], 1)  # local x = across, y = along, z = up
        se = self.u(0, 99)
        bow = self.u(-1, 1) * warp
        ta, tb = self.u(-ends, ends), self.u(-ends, ends)

        def df(V):
            t = V[:, 1] / L
            k = 4 * t * (1 - t)
            V[:, 2] += -k * sag
            V[:, 0] += k * bow * 1.5 + noise(np.stack([t * 3, np.full_like(t, se), np.zeros_like(t)], 1)) * warp
            V[:, 2] += noise(np.stack([t * 3, np.full_like(t, se + 9), np.zeros_like(t)], 1)) * warp
            V[:, 1] += np.where(t > .5, V[:, 0] * tb * 3, V[:, 0] * ta * 3)
            return V
        return self.add(mat, box(w, L, h, r, (w, max(0.25, L / 14) if sag or warp else 0.6, h), grain='y'), a, R, col=col, deform=df, vary=vary, **kw)

    def pipe(self, a, b, r=0.02, n=8, mat='steel', col=0x8a8a86, sag=0, **kw):
        a, b = np.asarray(a, float), np.asarray(b, float)
        k = 10 if sag else 1
        t = np.linspace(0, 1, k + 1)[:, None]
        P = a + (b - a) * t
        P[:, 1] -= (4 * t * (1 - t))[:, 0] * sag
        return self.add(mat, tube(P, r, n), col=col, **kw)

    def wire(self, pts, r=0.004, n=4, smooth_n=None, col=0x1c1a18, mat='g:dark', **kw):
        P = np.asarray(pts, float)
        if smooth_n:
            P = curve(P, smooth_n)
        return self.add(mat, tube(P, r, n), col=col, ao=0.4, dirt=0.3, **kw)

    def sheet(self, nx, L, p=(0, 0, 0), r=None, pitch=0.076, amp=0.009, col=0xffffff, mat='zinc', bend=0.012, curl=0.0, ragged=0.0,
              rust=0.5, seed=None, ppw=6, segl=0.3, dents=0.0, tint=None, **kw):
        """Corrugated sheet: local x across the waves (nx waves, centred), y along (0..L), +z = up side.
        bend: long warps, curl: lifted end corner, ragged: eaten lower edge. Two-sided material."""
        se = self.u(0, 200) if seed is None else seed
        W = nx * pitch
        us = np.linspace(-W / 2, W / 2, nx * ppw + 1)
        vs = np.linspace(0, L, max(2, int(round(L / segl))) + 1)

        def fn(U, Y):
            t = Y / L
            q = np.stack([U * .9, Y * .7, np.full_like(U, se)], 1)
            z = np.sin((U + W / 2) / pitch * 2 * PI) * amp + noise(q, 1.0) * bend
            if dents:
                z += -np.maximum(0, noise(q, 2.6, 5) - .25) * dents
            if curl:
                cx = 1 if se % 2 < 1 else -1
                k = np.maximum(0, U * cx / (W / 2)) ** 2 * smooth(.72, 1, t)
                z += k * curl
                Y = Y - k * abs(curl) * .3
            if ragged:
                e = smooth(.93, 1, t)
                Y = Y - e * ragged * (0.5 + noise(np.stack([U * 14, U * 0, np.full_like(U, se)], 1)))
            return np.stack([U, Y, z], 1)
        V, F, UV = surf(us, vs, fn)
        base = srgb(col)
        rc = np.array([.30, .125, .05])

        def cfn(P):
            loc = np.stack(np.meshgrid(us, vs), -1).reshape(-1, 2)
            q = np.stack([loc[:, 0] * 5, loc[:, 1] * .7, np.full(len(loc), se)], 1)
            k = np.clip((noise(q) + .5 * noise(q, 2.3, 3) + rust - .45) * 2.4, 0, 1) * .8
            # rust starts at the laps and ends
            e = 1 - smooth(0, .22, np.minimum(loc[:, 1], L - loc[:, 1])) * .9
            k = np.clip(k + e * rust * .5, 0, .92)[:, None]
            return base * (1 - k) + rc * k * (.55 + base.mean() * .6)
        self.add(mat, (V, F, UV), p, r, col=cfn, double=True, tint=tint, **kw)
        return self

    def nails(self, pts, nrm=(0, 1, 0), r=0.012, col=0x6a5040):
        """Roofing nails with washers"""
        R = look((0, 0, 0), nrm)
        for q in pts:
            self.add('steel', lathe([[r * 1.25, 0], [r, r * .35], [r * .45, r * .5], [r * .3, r * .9], [0, r * 1.05]], 6), q, R, col=col, vary=.3, ao=.2)

    def rope(self, pts, r=0.008, col=0x9a8a68, n=40):
        P = curve(pts, n)
        self.add('g:cloth_static', tube(P, r, 5), col=col, ao=.5)

    def leak(self, rect, w, h, p, r=None, col=0x4a4238, off=0.004, flip=False, uvr=None):
        """Photographed water / soot stain decal (atlas rect name from glb.DECALS), hung from its top edge"""
        from glb import DECALS
        x0, y0, x1, y1 = DECALS[rect]
        nx, ny = max(1, int(w / .4)), max(1, int(h / .4))
        us, vs = np.linspace(-w / 2, w / 2, nx + 1), np.linspace(-h, 0, ny + 1)

        def uv(U, W):
            a = U / w + .5
            if flip:
                a = 1 - a
            b = -W / h
            return np.stack([x0 + (x1 - x0) * a, y0 + (y1 - y0) * b], 1)
        V, F, UV = surf(us, vs, lambda U, W: np.stack([U, W, np.full_like(U, off)], 1), uv)
        self.add('stain', (V, F, UV), p, r, col=col, ao=0, dirt=0, uvkeep=True)

    # ---------------------------------------------------------------- bake
    def finish(self, angle=38, rays=20, near=0.22, far=1.6, strength=0.85, dirtcol=0x3a2f22, extra_occ=None, ground=None, verbose=True):
        """-> { group: { mat: dict(P, N, UV, C, I) } }"""
        groups = {}
        for q in self.parts:
            groups.setdefault(q['group'], {}).setdefault(q['mat'], []).append(q)
        # occluders
        ov, of, n = [], [], 0
        for q in self.parts:
            if q['mat'] in ('stain', 'g:glass'):
                continue
            ov.append(q['V'])
            of.append(q['F'] + n)
            n += len(q['V'])
        if ground is not None:
            g = 30
            ov.append(np.array([[-g, ground, -g], [g, ground, -g], [g, ground, g], [-g, ground, g]], float))
            of.append(np.array([[0, 2, 1], [0, 3, 2]]) + n)
        bvh = BVHTree.FromPolygons(np.concatenate(ov).tolist(), np.concatenate(of).tolist())
        # cosine hemisphere set
        rg = np.random.default_rng(5)
        k = (np.arange(rays) + .5) / rays
        ph = np.arange(rays) * 2.399963
        rr = np.sqrt(k)
        H = np.stack([rr * np.cos(ph), rr * np.sin(ph), np.sqrt(1 - k)], 1)
        dc = srgb(dirtcol)
        out = {}
        tot = 0
        for gname, mats in groups.items():
            out[gname] = {}
            for mat, qs in mats.items():
                V = np.concatenate([q['V'] for q in qs])
                C = np.concatenate([q['C'] for q in qs])
                A = np.concatenate([np.full(len(q['V']), q['ao']) for q in qs])
                D = np.concatenate([np.full(len(q['V']), q['dirt']) for q in qs])
                UV = np.concatenate([q['UV'] for q in qs])
                pid = np.concatenate([np.full(len(q['F']), i) for i, q in enumerate(qs)])
                F, n = [], 0
                for q in qs:
                    F.append(q['F'] + n)
                    n += len(q['V'])
                F = np.concatenate(F)
                # drop degenerate faces
                nn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
                ok = np.linalg.norm(nn, axis=1) > 1e-10
                F, UV, nn, pid = F[ok], UV[ok], nn[ok], pid[ok]
                N = split_normals(V, F, nn, pid, angle)
                # unify corners
                cor = F.ravel()
                key = np.concatenate([np.round(V[cor] * 1e4), np.round(N.reshape(-1, 3) * 60), np.round(UV.reshape(-1, 2) * 4096), pid.repeat(3)[:, None], np.round(C[cor] * 255)], 1).astype(np.int64)
                _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
                inv = inv.ravel()
                P, Nn, T = V[cor][first], N.reshape(-1, 3)[first], UV.reshape(-1, 2)[first]
                col = C[cor][first].copy()
                a, d = A[cor][first], D[cor][first]
                # ambient occlusion + contact dirt
                if mat != 'stain':
                    occN, occF = bake_ao(bvh, P, Nn, H, near, far, a > 0, two=qs[0]['double'])
                    sh = 1 - strength * a * np.clip(occF * .75 + occN * .45, 0, 1)
                    col *= sh[:, None]
                    grit = np.clip(occN * 1.3 * d * (.75 + .9 * noise(P, 3.1, 4)), 0, .75)[:, None]
                    col = col * (1 - grit) + dc * grit * .55
                out[gname][mat] = dict(P=P, N=Nn, UV=T, C=np.clip(col, 0, 1), I=inv.reshape(-1, 3), double=any(q['double'] for q in qs))
                tot += len(F)
        if verbose:
            for g, ms in out.items():
                print('  ', g, {m: len(x['I']) for m, x in ms.items()})
            print('   total tris', tot)
        return out


def split_normals(V, F, nn, pid, angle):
    """Corner normals: area-weighted average of the faces around a position within `angle`"""
    ln = np.linalg.norm(nn, axis=1)
    fn = nn / ln[:, None]
    # weld by position + part
    key = np.concatenate([np.round(V[F.ravel()] * 2e4), pid.repeat(3)[:, None]], 1).astype(np.int64)
    _, g = np.unique(key, axis=0, return_inverse=True)
    g = g.ravel()
    order = np.argsort(g, kind='stable')
    gs = g[order]
    face = (order // 3)
    start = np.concatenate([[0], np.nonzero(np.diff(gs))[0] + 1, [len(gs)]])
    cnt = np.diff(start)
    N = np.empty((len(gs), 3))
    ct = math.cos(math.radians(angle))
    # process groups by equal size (vectorised)
    for c in np.unique(cnt):
        idx = start[:-1][cnt == c]
        if c > 64:
            for s in idx:
                fs = face[s:s + c]
                m = (fn[fs] @ fn[fs].T) > ct
                N[s:s + c] = m @ nn[fs]
            continue
        rows = idx[:, None] + np.arange(c)[None]
        fs = face[rows]
        a = fn[fs]
        m = np.einsum('gik,gjk->gij', a, a) > ct
        N[rows] = np.einsum('gij,gjk->gik', m, nn[fs])
    N /= np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
    out = np.empty_like(N)
    out[order] = N
    return out.reshape(-1, 3, 3)


def bake_ao(bvh, P, N, H, near, far, mask, two=False):
    n = len(P)
    # share rays between coincident samples
    key = np.concatenate([np.round(P * 200), np.round(N * 6)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    p, q = P[first], N[first]
    t = np.where(np.abs(q[:, 1:2]) < .9, [[0, 1.0, 0]], [[1.0, 0, 0]])
    x = np.cross(t, q)
    x /= np.maximum(np.linalg.norm(x, axis=1), 1e-9)[:, None]
    y = np.cross(q, x)
    rc = bvh.ray_cast
    oN, oF = np.zeros(len(p)), np.zeros(len(p))
    off = 0.006
    msk = mask[first]
    for i in range(len(p)):
        if not msk[i]:
            continue
        o = Vector(p[i] + q[i] * off)
        D = H[:, 0:1] * x[i] + H[:, 1:2] * y[i] + H[:, 2:3] * q[i]
        a = b = 0.0
        for d in D.tolist():
            h = rc(o, Vector(d), far)
            if h[0] is not None:
                a += max(0.0, 1 - h[3] / near)
                b += (1 - h[3] / far)
        oN[i], oF[i] = a / len(D), b / len(D)
    return oN[inv], oF[inv]
