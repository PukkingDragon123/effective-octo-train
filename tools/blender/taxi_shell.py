# The taxi's outer shell, engine bay, underbody, lamps and wheels: licensed parts (docs/credits/vehicle.md)
# fitted to this car. The sedan (CC BY, D. Zhabotinsky) is brought to our wheelbase, smoothed (curved
# PN triangles: the old corners stay, the silhouette bends) and warped by a thin-plate spline so that its
# windscreen, rear window, roof and side windows land on the cabin built by taxi_cabin.py.
import os
import math
from collections import defaultdict
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
import vlib
import taxi_body as tb
from vlib import log, mat, join, sweep, tube, lathe

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets')
S, YOFF, ZOFF = 0.02534, -0.110, 51.956
# quadrants of the trim atlas (u offset, u scale, v offset, v scale; Blender v = up)
SHEET, WHEEL, BATTERY, RADIATOR = (0, .5, .5, .5), (.5, .5, .5, .5), (0, .25, .25, .25), (.25, .125, .375, .125)
BLACK, STEEL, YELLOW, HOSE = (.405, .468), (.468, .468), (.405, .405), (.468, .405)
PARTS_QUAD = (.5, .5, 0, .5)      # filled by build_taxi with the baked small parts


def load(name):
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, name))
    return [o for o in bpy.data.objects if o not in old]


class Soup:
    """Triangles with corner normals and uvs; m = material, p = part (string arrays)."""

    def __init__(self, P, N, U, m, p):
        self.P, self.N, self.U, self.m, self.p = P, N, U, np.asarray(m, object), np.asarray(p, object)

    @staticmethod
    def of(o, m=None, p=None):
        me = o.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        lo = np.empty(n * 3, np.int64)
        me.loop_triangles.foreach_get('loops', lo)
        vi = np.empty(len(me.loops), np.int64)
        me.loops.foreach_get('vertex_index', vi)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        nn = np.array([c.vector[:] for c in me.corner_normals])
        uv = np.zeros(len(me.loops) * 2)
        if me.uv_layers.active:
            me.uv_layers.active.data.foreach_get('uv', uv)
        mw = np.array(o.matrix_world)
        co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
        nn = nn @ np.linalg.inv(mw[:3, :3])
        nn /= np.linalg.norm(nn, axis=1)[:, None] + 1e-12
        return Soup(co[vi[lo]].reshape(-1, 3, 3), nn[lo].reshape(-1, 3, 3), uv.reshape(-1, 2)[lo].reshape(-1, 3, 2),
                    [m or o.data.materials[0].name] * n, [p or o.name] * n)

    @staticmethod
    def cat(L):
        return Soup(*(np.concatenate([getattr(s, k) for s in L]) for k in 'PNUmp'))

    def sub(self, k):
        return Soup(self.P[k], self.N[k], self.U[k], self.m[k], self.p[k])

    def islands(self, tol=0.0008):
        key = np.round(self.P / tol).astype(np.int64).reshape(-1, 3)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.reshape(-1, 3)
        par = list(range(inv.max() + 1))

        def f(x):
            while par[x] != x:
                par[x] = par[par[x]]
                x = par[x]
            return x
        for a, b, c in inv:
            ra = f(a)
            par[f(b)] = ra
            par[f(c)] = f(ra)
        return np.array([f(a) for a in inv[:, 0]])

    def curved(self, thr):
        """One pass of PN subdivision; only edges whose mid point moves more than thr (m) are split."""
        P, N, U = self.P, self.N, self.U
        key = np.round(P * 5000).astype(np.int64)
        _, vid = np.unique(key.reshape(-1, 3), axis=0, return_inverse=True)
        vid = vid.reshape(-1, 3)
        D, MN, EK = [], [], []
        for i in range(3):
            j = (i + 1) % 3
            a, b, na, nb = P[:, i], P[:, j], N[:, i], N[:, j]
            w1 = ((b - a) * na).sum(1)[:, None]
            w2 = ((a - b) * nb).sum(1)[:, None]
            D.append(-(w1 * na + w2 * nb) / 8.0)
            nm = na + nb
            e = b - a
            v = 2 * (e * nm).sum(1)[:, None] / ((e * e).sum(1)[:, None] + 1e-12)
            nm = nm - v * e
            MN.append(nm / (np.linalg.norm(nm, axis=1)[:, None] + 1e-12))
            EK.append(np.sort(np.stack([vid[:, i], vid[:, j]], 1), 1))
        n = len(P)
        ek = np.concatenate(EK)
        _, eid = np.unique(ek, axis=0, return_inverse=True)
        eid = eid.reshape(-1)
        d = np.concatenate(D)
        cnt = np.bincount(eid)
        dm = np.stack([np.bincount(eid, d[:, k]) / cnt for k in range(3)], 1)
        skin = np.bincount(eid, np.tile(self.m != 'trim', 3).astype(float)) > 0      # what the eye follows
        cut = np.linalg.norm(dm, axis=1) > np.where(skin, thr, thr * 2.6)
        eid = eid.reshape(3, n).T
        oP, oN, oU, src = [], [], [], []
        for t in range(n):
            c = [cut[eid[t, i]] for i in range(3)]
            pts = [(P[t, i], N[t, i], U[t, i]) for i in range(3)]
            mid = [((P[t, i] + P[t, (i + 1) % 3]) / 2 + dm[eid[t, i]], MN[i][t], (U[t, i] + U[t, (i + 1) % 3]) / 2)
                   if c[i] else None for i in range(3)]
            k = sum(c)
            if k == 0:
                T = [pts]
            elif k == 3:
                T = [(pts[0], mid[0], mid[2]), (mid[0], pts[1], mid[1]), (mid[2], mid[1], pts[2]), (mid[0], mid[1], mid[2])]
            elif k == 1:
                i = c.index(True)
                T = [(pts[i], mid[i], pts[(i + 2) % 3]), (mid[i], pts[(i + 1) % 3], pts[(i + 2) % 3])]
            else:
                i = c.index(False)      # the edge i .. i+1 stays whole
                a, b, o_ = pts[i], pts[(i + 1) % 3], pts[(i + 2) % 3]
                mb, ma = mid[(i + 1) % 3], mid[(i + 2) % 3]
                T = [(ma, mb, o_), (a, b, mb), (a, mb, ma)]
            for q in T:
                oP.append([v[0] for v in q])
                oN.append([v[1] for v in q])
                oU.append([v[2] for v in q])
                src.append(t)
        return Soup(np.array(oP), np.array(oN), np.array(oU), self.m[src], self.p[src])

    def move(self, fn):
        """Warp positions by fn(points) and carry the normals with its Jacobian."""
        X = self.P.reshape(-1, 3)
        h = 0.002
        Y = fn(X)
        J = np.stack([(fn(X + np.eye(3)[k] * h) - Y) / h for k in range(3)], 2)
        n = np.einsum('nji,nj->ni', np.linalg.inv(J), self.N.reshape(-1, 3))
        self.P = Y.reshape(-1, 3, 3)
        self.N = (n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)).reshape(-1, 3, 3)
        return self

    def mesh(self, name, shade=None):
        key = np.round(self.P.reshape(-1, 3) * 20000).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        f = inv.reshape(-1, 3)
        ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
        f = f[ok]
        names = sorted(set(self.m))
        ob = vlib.new_mesh_obj(name, self.P.reshape(-1, 3)[first], [tuple(int(x) for x in t) for t in f],
                               mats=[mat(x) for x in names], mat_idx=[names.index(x) for x in self.m[ok]], smooth=True)
        me = ob.data
        if len(me.polygons) != len(f):
            log('!! faces lost in', name)
        uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', self.U[ok].reshape(-1))
        if shade is not None:
            ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
            c = np.ones((len(f) * 3, 4), np.float32)
            c[:, :3] = shade[ok].reshape(-1, 3)
            ca.data.foreach_set('color', c.reshape(-1))
        me.normals_split_custom_set([tuple(x) for x in self.N[ok].reshape(-1, 3)])
        return ob


def quad(U, q):
    """0..1 uvs into a quadrant of the trim atlas (a hair inside it, against bleeding)."""
    c = np.clip(U, 0.002, 0.998)
    return np.stack([q[0] + c[..., 0] * q[1], q[2] + c[..., 1] * q[3]], -1)


def loop_of(ob):
    """Ordered world points of the longest boundary loop of a mesh."""
    e = defaultdict(int)
    k = {v.index: tuple(round(c, 4) for c in (ob.matrix_world @ v.co)) for v in ob.data.vertices}
    for p in ob.data.polygons:
        v = [k[i] for i in p.vertices]
        for a, b in zip(v, v[1:] + v[:1]):
            e[tuple(sorted((a, b)))] += 1
    adj = defaultdict(list)
    for (a, b), n in e.items():
        if n == 1 and a != b:
            adj[a].append(b)
            adj[b].append(a)
    best = []
    seen = set()
    for s in adj:
        if s in seen:
            continue
        lp, prev, cur = [s], None, s
        while True:
            seen.add(cur)
            nx = [x for x in adj[cur] if x != prev and (x not in seen or (x == s and len(lp) > 2))]
            if not nx or nx[0] == s:
                break
            prev, cur = cur, nx[0]
            lp.append(cur)
        if len(lp) > len(best):
            best = lp
    return np.array(best)


def outline(V):
    """Convex outline of a side pane, ordered, from its points (y, z plane)."""
    q = np.array(sorted({(round(a[1], 4), round(a[2], 4), round(a[0], 4)) for a in V}))

    def half(pts):
        h = []
        for a in pts:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (a[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (a[0] - h[-2][0]) <= 1e-9:
                h.pop()
            h.append(a)
        return h[:-1]
    return np.array([(a[2], a[0], a[1]) for a in half(q) + half(q[::-1])])


def by_corners(L, n=9, ax=0, front=None):
    """Closed window outline -> 4 sides x n points (bottom, right, top, left) between its corners.
    front: where the top edge of a front door pane turns down into the screen pillar."""
    x, z = L[:, ax], L[:, 2]
    c = [np.argmax(-a * x / np.ptp(x) * 1.0 - b * z / np.ptp(z)) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    if front is not None:
        c[2] = np.argmin(np.abs(x - front) + 9.0 * (z < z.min() + 0.55 * np.ptp(z)))
    if c[1] != c[0] and sum((b - a) % len(L) for a, b in zip(c, c[1:] + c[:1])) > len(L):
        L = L[::-1]
        c = [len(L) - 1 - i for i in c]
    out = []
    for a, b in zip(c, c[1:] + c[:1]):
        q = L[np.arange(a, a + (b - a) % len(L) + 1) % len(L)]
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        t = np.linspace(0, s[-1], n)[:-1]
        out.append(np.stack([np.interp(t, s, q[:, k]) for k in range(3)], 1))
    return np.concatenate(out)


def sharp(Q, k=1.0, n=8):
    """The same 4 x n points with the rounded corners squared off (by k): each side runs on to where it meets the next."""
    squareness = k
    W = []
    t = np.arange(2, 7) / 8
    for k in range(4):
        q = Q[k * n + 2:k * n + 7]
        W.append(np.polynomial.polynomial.polyfit(t, q, 2))

    def at(w, t):
        return w[0] + np.multiply.outer(t, w[1]) + np.multiply.outer(t * t, w[2])
    a, b = np.linspace(0.9, 1.25, 71), np.linspace(-0.25, 0.1, 71)
    end = np.zeros((4, 2))
    end[:, 1] = 1
    for k in range(4):
        A, B = at(W[k], a), at(W[(k + 1) % 4], b)
        i, j = np.unravel_index(np.argmin(np.linalg.norm(A[:, None] - B[None], axis=2)), (71, 71))
        end[k, 1], end[(k + 1) % 4, 0] = a[i], b[j]
    out = np.concatenate([at(W[k], np.linspace(*end[k], n + 1)[:-1]) for k in range(4)])
    f = np.where(np.arange(4 * n) % n == 0, squareness, 1.0)[:, None]
    return Q * (1 - f) + out * f


class Warp:
    def __init__(self, A, B, smooth=0.0):
        n = len(A)
        K = np.linalg.norm(A[:, None] - A[None], axis=2) - np.eye(n) * smooth      # (this kernel is negative definite)
        Q = np.concatenate([np.ones((n, 1)), A], 1)
        M = np.block([[K, Q], [Q.T, np.zeros((4, 4))]])
        self.A = A
        self.w = np.linalg.solve(M, np.concatenate([B - A, np.zeros((4, 3))]))

    def __call__(self, X):
        out = np.empty_like(X)
        for i in range(0, len(X), 20000):
            x = X[i:i + 20000]
            K = np.linalg.norm(x[:, None] - self.A[None], axis=2)
            out[i:i + 20000] = x + K @ self.w[:len(self.A)] + np.concatenate([np.ones((len(x), 1)), x], 1) @ self.w[len(self.A):]
        return out


def ambient(P, N, bvh, rays=20, dist=0.35):
    """Ambient shade per corner (grouped by position + normal)."""
    X, Nn = P.reshape(-1, 3), N.reshape(-1, 3)
    key = np.concatenate([np.round(X * 400), np.round(Nn * 3)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rng = np.random.default_rng(5)
    d = rng.normal(size=(rays, 3))
    d /= np.linalg.norm(d, axis=1)[:, None]
    out = np.empty(len(first), np.float32)
    for i, k in enumerate(first):
        o, n = X[k], Nn[k]
        hit = 0
        for v in d:
            v = v if v @ n > 0 else -v
            h = bvh.ray_cast(Vector(o + n * 0.004 + v * 0.002), Vector(v), dist)
            if h[0] is not None:
                hit += 1 - 0.6 * h[3] / dist
        out[i] = 1 - hit / rays
    return out[inv.reshape(-1)].reshape(-1, 3)


class Shell:
    """objs: every outer part, named as build_taxi.py expects."""

    def __init__(self, E, P):
        self.E, self.Pt, self.objs = E, P, {}

    def build(self):
        src = {o.name.split('.')[0]: o for o in load('sedan.glb') if o.type == 'MESH'}
        L = []
        R = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1.0]])
        for nm, o in src.items():
            s = Soup.of(o, p=nm)
            s.P = s.P @ R.T * S + np.array([0, YOFF, ZOFF * S])
            s.N = s.N @ R.T
            L.append(s)
        s = Soup.cat(L)
        # wipers, sunroof frame and their glass are not on this car
        keep = np.ones(len(s.P), bool)
        for part in ('bottom_UCB_BOTTOM_0', 'Engine_Material #26_0', 'Bumper_Front_Inner_UCB_BOTTOM_0'):
            at = np.flatnonzero(s.p == part)
            isl = s.sub(at).islands()
            for i in np.unique(isl):
                k = at[isl == i]
                q = s.P[k].reshape(-1, 3)
                lo, hi = q.min(0), q.max(0)
                if part[0] == 'b':
                    gone = (lo[2] > 1.27 and hi[0] < 0.4) or (len(k) <= 20 and lo[2] > 0.82 and lo[1] > 0.78) \
                        or (lo[2] > 0.86 and hi[2] > 1.2)       # its screen seals: ours follow our glass
                elif part[0] == 'B':    # its off-centre plate bracket
                    gone = len(k) == 36 and lo[1] > 2.05 and hi[2] < 0.6
                else:           # the orange battery and its tray make room for a real one
                    gone = lo[0] > 0.29 and lo[1] > 1.53
                if gone:
                    keep[k] = False
        # a bright plate lies in the very plane of the grille mesh
        c, u = s.P.mean(1), s.U.mean(1)
        keep &= ~((s.p == 'bottom_UCB_BOTTOM_0') & (c[:, 1] > 1.95) & (np.abs(c[:, 0]) < 0.46) & (c[:, 2] > 0.55) & (c[:, 2] < 0.72)
                  & (u[:, 0] > 0.5) & (u[:, 0] < 0.7))
        s = s.sub(keep)
        s = self.close_roof(s)
        # the painted sheet and the black one behind it share corners: smooth all of it as one
        glass = np.array([x.startswith(('Windshield', 'Rear_window')) for x in s.p])
        n0 = len(s.P)
        warp = self.fit(s, src)
        s = s.sub(~glass)
        s.m[np.array([x.startswith(('bottom', 'Engine', 'Suspension', 'Exhaust')) for x in s.p])] = 'trim'
        for thr in (0.0011, 0.0009):
            s = s.curved(thr)
        s.move(warp)
        self.warp = warp
        c = s.P.mean(1)         # our own lining closes the screen pillar and the roof rail
        s = s.sub(~((s.p == 'bottom_UCB_BOTTOM_0') & (((c[:, 1] > -0.10) & (c[:, 1] < 0.8) & (c[:, 2] > 0.90)) | (c[:, 2] > 1.20))))
        log('shell', n0, '->', len(s.P), 'triangles')
        self.assign(s)
        for o in src.values():
            vlib.delete(o)
        return self.objs

    # -- fitting ---------------------------------------------------------------------------
    def fit(self, s, src):
        A, B = [], []

        def pair(a, b):
            A.append(np.atleast_2d(a))
            B.append(np.atleast_2d(b))
        for key, loop in (('Windshield', self.E.ws_loop[0]), ('Rear_window', self.E.rw_loop[0])):
            k = np.array([x.startswith(key) for x in s.p])
            t = s.sub(k)
            t.m[:] = 'glass'
            o = t.mesh('tmp_' + key)
            pair(sharp(by_corners(loop_of(o))), sharp(by_corners(np.array(loop)), 0.3))
            vlib.delete(o)
        # side windows, corner to corner (the rear pane also covers the fixed quarter light)
        for side in ('l', 'r'):
            for end, panes in (('F', 'f'), ('R', 'rq')):
                k = np.array([x.startswith(f'Glass_door_{end}{side.upper()}') for x in s.p])
                g = np.concatenate([[v.co[:] for v in self.E.objs[f'glass_{q}{side}'].data.vertices] for q in panes])
                fr = (0.19, -0.05) if end == 'F' else (None, None)
                pair(by_corners(outline(s.P[k].reshape(-1, 3)), 7, 1, fr[0]), by_corners(outline(g), 7, 1, fr[1]))
        # roof skin
        paint = np.array([x.endswith('Bodycolor_0') for x in s.p])
        q = np.unique(np.round(s.P[paint].reshape(-1, 3), 4), axis=0)
        r = q[(q[:, 2] > 1.24) & (np.abs(q[:, 0]) < 0.52)]
        for y in np.linspace(0.06, -0.85, 6):
            for x in (-0.33, -0.15, 0.0, 0.15, 0.33):
                near = r[np.argsort((r[:, 0] - x) ** 2 + (r[:, 1] - y) ** 2)[:4]].mean(0)
                y2 = near[1] if near[1] < -0.6 else -0.6 + (near[1] + 0.6) * 0.69      # our screen header sits further back
                x2 = near[0] * 1.19                       # and our side rails further out
                pair(near, (x2, y2, tb.T_roof(x2, y2) + 0.004))
        # everything below the belt line and both ends stay where they are
        low = q[(q[:, 2] < 0.70) | (q[:, 1] > 1.35) | ((q[:, 1] < -1.75) & (q[:, 2] < 0.9))]
        sel = [low[np.argmax(low[:, 1])]]
        d = np.full(len(low), 9.0)
        for _ in range(70):
            d = np.minimum(d, np.linalg.norm(low - sel[-1], axis=1))
            sel.append(low[np.argmax(d)])
        sel = np.array(sel)
        pair(sel, sel)
        A, B = np.concatenate(A), np.concatenate(B)
        # mirror the pairs: the car stays symmetric; drop doubles
        A = np.concatenate([A, A * [-1, 1, 1]])
        B = np.concatenate([B, B * [-1, 1, 1]])
        _, u = np.unique(np.round(A, 2), axis=0, return_index=True)
        A, B = A[u], B[u]
        log('fit: largest move', np.round(np.abs(B - A).max(0), 3), 'pairs', len(A))
        return Warp(A, B, smooth=0.04)

    def close_roof(self, s):
        """Sheet metal over the source's sunroof: a grid on the fitted roof curve, sewn to the hole's edge."""
        k = (s.p == 'Body_Bodycolor_0')
        t = s.sub(k)
        box = lambda q, m: (q[..., 0] > -.36 - m) & (q[..., 0] < .36 + m) & (q[..., 1] > -.23 - m) & (q[..., 1] < .18 + m) & (q[..., 2] > 1.25)
        q = t.P.reshape(-1, 3)
        q = q[(q[:, 2] > 1.27) & (np.abs(q[:, 0]) < 0.5) & ~box(q, 0.0)]

        def basis(a):
            x, y = a[:, 0], a[:, 1]
            return np.stack([np.ones(len(a)), y, x * x, y * y, x * x * y, y ** 3, x ** 4], 1)
        co = np.linalg.lstsq(basis(q), q[:, 2], rcond=None)[0]
        # the rolled edge of the old opening goes, then the clean hole is filled
        sink = (basis(t.P.reshape(-1, 3)) @ co).reshape(-1, 3) - t.P[..., 2]
        bad = box(t.P, 0.0).all(1) & ((sink > 0.0022).any(1) | (t.N[..., 2] < 0.9).any(1))
        keep = np.ones(len(s.P), bool)
        keep[np.flatnonzero(k)[bad]] = False
        t = t.sub(~bad)
        e = defaultdict(int)
        for T in np.round(t.P, 4):
            v = [tuple(x) for x in T]
            for a, b in zip(v, v[1:] + v[:1]):
                e[tuple(sorted((a, b)))] += 1
        rim = [k_ for k_, n in e.items() if n == 1 and all(box(np.array(p), 0.03) for p in k_)]
        pts = sorted({p for k_ in rim for p in k_})
        idx = {p: i for i, p in enumerate(pts)}
        edges = [(idx[a], idx[b]) for a, b in rim]
        exact = {tuple(np.round(v, 4)): v for v in t.P.reshape(-1, 3)}
        P = np.array([exact[p] for p in pts])
        lo, hi = P.min(0), P.max(0)
        g = [(x, y) for x in np.linspace(lo[0], hi[0], 8)[1:-1] for y in np.linspace(lo[1], hi[1], 6)[1:-1]]
        vs, _, fs, *_ = delaunay_2d_cdt([Vector(p[:2]) for p in pts] + [Vector(p) for p in g], edges, [], 1, 1e-5)
        V = np.array([(v.x, v.y, 0) for v in vs])
        V[:, 2] = basis(V) @ co
        V[:len(P)] = P
        h = 0.01
        gx = (basis(V + [h, 0, 0]) - basis(V - [h, 0, 0])) @ co / (2 * h)
        gy = (basis(V + [0, h, 0]) - basis(V - [0, h, 0])) @ co / (2 * h)
        nn = np.stack([-gx, -gy, np.ones(len(V))], 1)
        nn /= np.linalg.norm(nn, axis=1)[:, None]
        T = np.array([f if (V[f[1]] - V[f[0]])[0] * (V[f[2]] - V[f[0]])[1] - (V[f[1]] - V[f[0]])[1] * (V[f[2]] - V[f[0]])[0] > 0
                      else f[::-1] for f in fs])
        log('sunroof closed with', len(T), 'triangles, rim', len(P))
        return Soup.cat([s.sub(keep), Soup(V[T], nn[T], np.zeros((len(T), 3, 2)), ['Bodycolor'] * len(T), ['Body_Bodycolor_0'] * len(T))])

    # -- parts ------------------------------------------------------------------------------
    def assign(self, s):
        A = s.p.astype(str)
        paint = np.char.endswith(A, 'Bodycolor_0')
        lampm = np.char.find(A, 'krmlgtbdy85') >= 0
        glass = np.char.find(A, 'GLASS_CLEAN') >= 0
        trim = ~(paint | lampm | glass)
        c = s.P.mean(1)
        s.m[paint] = 'paint_green'           # weather.py lays the two-tone livery per texel
        s.m[trim] = 'trim'
        s.m[lampm] = 'lamp'
        s.m[glass] = 'glass'
        s.U[trim] = quad(s.U[trim], SHEET)
        node = np.array(['body'] * len(A), object)
        for a, b in (('Hood', 'hood'), ('Trunk_door', 'trunk'), ('Bumper_front', 'bumper_front'), ('Bumper_Front', 'bumper_front'),
                     ('Bumper_rear', 'bumper_rear'), ('bumper_rear', 'bumper_rear')):
            node[np.char.startswith(A, a)] = b
        for w in ('FL', 'FR', 'RL', 'RR'):
            node[np.char.startswith(A, f'Door_{w}') | np.char.startswith(A, f'Door_inner_{w}')] = 'door_' + w.lower()
            node[np.char.startswith(A, f'Glass_door_{w}')] = 'glass_' + w.lower()
        node[np.char.startswith(A, 'Sidemirror_Left')] = 'mirror_housing_l'
        node[np.char.startswith(A, 'Sidemirror_Right')] = 'mirror_housing_r'
        side = np.where(c[:, 0] > 0, 'r', 'l')
        for sd in 'lr':
            me = side == sd
            node[np.char.startswith(A, 'Headlights_glass') & me] = 'light_head_' + sd
            node[(np.char.startswith(A, 'Turnsignals_glass_Bumper') | np.char.startswith(A, 'Turnsignals_Glass_Front')) & me] = 'light_ind_f' + sd
            rear = np.char.startswith(A, 'Turnsignals_Rear') & me
            clear = np.abs(c[:, 0]) < 0.52
            node[rear & ~clear] = 'light_ind_r' + sd
            node[rear & clear] = 'light_reverse'
            tail = np.char.startswith(A, 'Brakelights') & me
            node[tail] = 'light_tail_' + sd
        node[np.char.startswith(A, 'Stoplight')] = 'light_brake'
        # panels have thickness: every open painted edge returns 9 mm inward
        s2, node2 = self.returns(s, node)
        # and the cabin side of pillars and window frames is lined in the grey of the trim
        g, gn = s2.P.mean(1), s2.N.mean(1)
        k = np.flatnonzero((s2.m == 'paint_green') & (g[:, 2] > 0.875) & (g[:, 1] < 0.84) & (g[:, 1] > -1.66)
                           & ~((g[:, 1] < -0.06) & (gn[:, 2] > 0.85) & (np.abs(g[:, 0]) < 0.5)))
        ln = s2.sub(k)
        head = (ln.P[..., 1] > -0.12) & (ln.P[..., 2] > 1.2)      # above the windscreen: clear of the screen seal's own flange
        ln.P = (ln.P - ln.N * np.where(head, 0.0175, 0.013)[..., None])[:, ::-1]
        ln.N = -ln.N[:, ::-1]
        ln.U = ln.U[:, ::-1]
        ln.m[:] = 'plastic_dash'
        ln.p[:] = 'lining'
        log('lining', len(k))
        s2, node2 = Soup.cat([s2, ln]), np.concatenate([node2, node2[k]])
        bvh = BVHTree.FromPolygons([tuple(p) for p in s2.P.reshape(-1, 3)],
                                   [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(s2.P))])
        for n in sorted(set(node2)):
            k = node2 == n
            t = s2.sub(k)
            shade = None
            tk = t.m == 'trim'
            if tk.any():
                shade = np.ones((len(t.P), 3, 3), np.float32)
                shade[tk] = self.dust(t.P[tk], t.N[tk], ambient(t.P[tk], t.N[tk], bvh))
            self.objs[n] = t.mesh(n, shade)
        self.bvh = bvh
        k = np.flatnonzero(s2.m == 'paint_green')
        self.skin = BVHTree.FromPolygons([tuple(p) for p in s2.P[k].reshape(-1, 3)], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(k))])
        log('nodes', {n: vlib.tri_count(o) for n, o in self.objs.items()})

    @staticmethod
    def dust(P, N, ao):
        """Vertex tint of the trim sheet: shade in corners, brown road dirt low down and in the arches."""
        low = np.clip((0.55 - P[..., 2]) / 0.35, 0, 1) * (P[..., 2] < 0.6)
        c = np.stack([np.ones_like(ao)] * 3, -1) * (0.25 + 0.75 * ao[..., None]) * 0.86
        return c * (1 - low[..., None] * (1 - np.array([0.92, 0.80, 0.66])))

    @staticmethod
    def returns(s, node, depth=0.009):
        key = np.round(s.P * 5000).astype(np.int64)
        _, vid = np.unique(key.reshape(-1, 3), axis=0, return_inverse=True)
        vid = vid.reshape(-1, 3)
        paint = s.m == 'paint_green'
        use = defaultdict(list)
        for t in range(len(vid)):
            for i in range(3):
                a, b = vid[t, i], vid[t, (i + 1) % 3]
                use[(node[t], min(a, b), max(a, b))].append((t, i))
        P, N, src = [], [], []
        for k, l in use.items():
            if len(l) != 1 or not paint[l[0][0]]:
                continue
            t, i = l[0]
            j = (i + 1) % 3
            a, b, na, nb = s.P[t, i], s.P[t, j], s.N[t, i], s.N[t, j]
            if np.linalg.norm(a - b) < 1e-4:
                continue
            a2, b2 = a - na * depth, b - nb * depth
            n = np.cross(b - a, na)
            n /= np.linalg.norm(n) + 1e-9
            for q in ((b, a, a2), (b, a2, b2)):
                P.append(q)
                N.append((n, n, n))
                src.append(t)
        P, N, src = np.array(P), np.array(N), np.array(src)
        log('panel returns', len(P))
        r = Soup(P, N, np.zeros((len(P), 3, 2)), s.m[src], s.p[src])
        return Soup.cat([s, r]), np.concatenate([node, node[src]])


def plain(ob, uv):
    """A small part in one flat cell of the trim atlas, no vertex shade."""
    vlib.assign_mat(ob, 'trim')
    lay = ob.data.uv_layers.get('UVMap') or ob.data.uv_layers.new(name='UVMap')
    lay.active = True
    co = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    vi = np.empty(len(ob.data.loops), np.int64)
    ob.data.loops.foreach_get('vertex_index', vi)
    p = co[vi]
    jit = np.stack([np.sin(p[:, 0] * 31 + p[:, 2] * 17), np.sin(p[:, 1] * 29 + p[:, 2] * 23)], 1) * 0.022
    lay.data.foreach_set('uv', (np.array(uv) + jit).reshape(-1))
    white(ob)
    return ob


def white(ob, c=(1, 1, 1)):
    a = ob.data.color_attributes.get('Col') or ob.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    a.data.foreach_set('color', np.tile(np.array([*c, 1], np.float32), len(ob.data.loops)))


def fitted(name, q, size=None, box=None, turn=None, where=None):
    """A licensed part: joined, turned, scaled to `box` (x, y, z metres) and placed by its bounding-box base."""
    obs = [o for o in load(name) if o.type == 'MESH']
    o = join(obs, name=name.split('.')[0])
    if turn is not None:
        o.data.transform(turn)
    co = np.array([v.co[:] for v in o.data.vertices])
    lo, hi = co.min(0), co.max(0)
    k = np.array(box) / (hi - lo)
    c = (lo + hi) / 2
    o.data.transform(Matrix.Translation(Vector(where)) @ Matrix.Diagonal((*k, 1)) @
                     Matrix.Translation(Vector((-c[0], -c[1], -lo[2]))))
    lay = o.data.uv_layers.active
    lay.name = 'UVMap'
    uv = np.zeros(len(o.data.loops) * 2)
    lay.data.foreach_get('uv', uv)
    uv = quad(uv.reshape(-1, 2), q)
    lay.data.foreach_set('uv', uv.reshape(-1))
    o.data.materials.clear()
    vlib.assign_mat(o, 'trim')
    return o


class Dress:
    """Everything that hangs on the shell: wheels, engine-bay parts, lamp insides, plates, drip rails."""

    def __init__(self, shell, P):
        self.sh, self.P, self.objs = shell, P, {}

    def ray(self, o, d, dist=3.0):
        h = self.sh.bvh.ray_cast(Vector(o), Vector(d), dist)
        return (np.array(h[0]), np.array(h[1])) if h[0] is not None else (None, None)

    def build(self):
        self.mirrors()
        self.wheels()
        self.bay()
        self.lamps()
        self.plates()
        self.rails()
        self.rack()
        self.corners()
        return self.objs

    def mirrors(self):
        """Bring each mirror housing round the reflector (its place is set by the sightlines), foot on the door."""
        for sd, nm, sg in (('l', 'left', -1), ('r', 'right', 1)):
            o = self.sh.objs['mirror_housing_' + sd]
            g = np.array([v.co[:] for v in self.P.objs[f'mirror_{nm}_surface'].data.vertices])
            co = np.array([v.co[:] for v in o.data.vertices])
            r = [p for p in o.data.polygons if p.normal.y < -0.8 and abs(p.center.x) > np.abs(co[:, 0]).min() + 0.05]
            q = np.array([co[i] for p in r for i in p.vertices])
            ga, gb, a, b = g.min(0), g.max(0), q.min(0), q.max(0)
            k = (gb - ga + [.014, 0, .014]) / (b - a + [0, 1, 0])
            k[1] = 1.0
            to = (co - (a + b) / 2) * k + (ga + gb) / 2
            to[:, 1] = co[:, 1] - a[1] + ga[1] - 0.007       # the rim ends just behind the glass, towards the driver
            x = np.abs(co[:, 0])
            w = np.clip((x - x.min()) / 0.07, 0, 1)[:, None]
            o.data.vertices.foreach_set('co', (co * (1 - w) + to * w).reshape(-1))
            c, h = (a + b) / 2, (b - a) / 2
            bm = bmesh.new()                                 # the donor's own glass would sit in front of ours
            bm.from_mesh(o.data)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[p.index] for p in r if abs(p.center.x - c[0]) < h[0] * .86 and abs(p.center.z - c[2]) < h[2] * .86], context='FACES')
            bm.to_mesh(o.data)
            bm.free()
            log('mirror', sd, np.round(a, 3), np.round(b, 3), '->', np.round(ga, 3), np.round(gb, 3))

    def wheels(self):
        for side, sg in (('r', 1), ('l', -1)):
            o = fitted('wheel.glb', WHEEL, turn=Matrix.Rotation(sg * math.pi / 2, 4, 'Z'), box=(0.193, 0.584, 0.584),
                       where=(0, 0, -0.292))
            m = o.modifiers.new('Dec', 'DECIMATE')
            m.ratio = 0.60
            m.use_collapse_triangulate = True
            vlib.apply_modifiers(o)
            white(o)
            r = 0.112
            prof = [(0.03, 0.048), (r - 0.012, 0.048), (r - 0.004, 0.044), (r, 0.034), (r, 0.006), (r + 0.007, 0.004), (r + 0.007, -0.002),
                    (r - 0.02, -0.006), (0.04, -0.010)]
            d = plain(lathe('drum', [(a, b * sg) for a, b in prof], segments=36, axis='X'), STEEL)
            white(d, (0.30, 0.19, 0.13))
            vlib.recalc_normals(d)
            for f, y in (('f', tb.AXF), ('r', tb.AXR)):
                w = vlib.duplicate(o, 'wheel_' + f + side)
                w = join([w, vlib.duplicate(d, 'dr')], name='wheel_' + f + side)
                w.location = (sg * (0.735 if f == 'f' else 0.730), y, tb.AXLE_Z)
                self.objs[w.name] = w
            vlib.delete([o, d])

    def bay(self):
        L = []
        b = fitted('battery.glb', BATTERY, turn=Matrix.Rotation(math.pi / 2, 4, 'Z'), box=(0.172, 0.232, 0.195), where=(0.392, 1.665, 0.585))
        white(b, (0.8, 0.8, 0.8))
        L.append(b)
        obs = [o for o in load('radiator.glb') if o.type == 'MESH']
        for o in obs:      # the painted tank and frame have no texture of their own
            for i, m in enumerate(o.data.materials):
                if m.name.startswith('pintura'):
                    ks = [p.index for p in o.data.polygons if p.material_index == i]
                    for f in ks:
                        for l in o.data.polygons[f].loop_indices:
                            o.data.uv_layers.active.data[l].uv = (-9, -9)
        o = join(obs, name='radiator')
        o.data.transform(Matrix.Rotation(-math.pi / 2, 4, 'Z'))
        co = np.array([v.co[:] for v in o.data.vertices])
        lo, hi = co.min(0), co.max(0)
        k = np.array([0.62, 0.052, 0.36]) / (hi - lo)
        c = (lo + hi) / 2
        o.data.transform(Matrix.Translation(Vector((0, 1.825, 0.395))) @ Matrix.Diagonal((*k, 1)) @ Matrix.Translation(Vector((-c[0], -c[1], -lo[2]))))
        lay = o.data.uv_layers.active
        lay.name = 'UVMap'
        uv = np.zeros(len(o.data.loops) * 2)
        lay.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        bare = uv[:, 0] < -5
        uv = np.where(bare[:, None], np.array(BLACK), quad(np.mod(uv, 1.0), RADIATOR))
        lay.data.foreach_set('uv', uv.reshape(-1))
        o.data.materials.clear()
        vlib.assign_mat(o, 'trim')
        white(o)
        L.append(o)
        # screw cap with a gripped rim and a pressed centre
        cap = lathe('cap', [(0, .020), (.010, .020), (.012, .0225), (.0195, .0225), (.0215, .020), (.022, .008), (.0195, .006), (.017, 0)], segments=40)
        for v in cap.data.vertices:
            r = math.hypot(v.co.x, v.co.y)
            if r > .0205:
                a = math.atan2(v.co.y, v.co.x)
                f = 1 + .05 * (1 if math.sin(a * 10) > 0 else -1)
                v.co.x *= f
                v.co.y *= f
        p, n = self.ray((0.12, 1.545, 0.795), (0, 0, -1))
        self.oil = p
        oil = plain(cap, BLACK)
        oil.data.transform(Matrix.Translation(Vector(p) - Vector((0, 0, .002))) @ Vector((0, 0, 1)).rotation_difference(Vector(n)).to_matrix().to_4x4())
        L.append(oil)
        # dipstick: guide tube, blade and a yellow pull ring
        q = np.array([0.215, 1.665, 0.60])
        L.append(plain(tube('guide', [q, q + [0, .012, .06], q + [.004, .02, .135]], .0045, 8), STEEL))
        e = q + [.004, .02, .135]
        ring = [e + [0, .013 * math.sin(a), .017 - .013 * math.cos(a)] for a in np.linspace(0, 2 * math.pi, 17)[:-1]]
        L.append(plain(tube('ring', ring, .0028, 7, closed=True), YELLOW))
        # radiator hoses with their clamps
        for pts, r in (([(-.21, 1.80, .715), (-.21, 1.755, .725), (-.235, 1.69, .728), (-.262, 1.60, .735), (-.262, 1.55, .73)], .0175),
                       ([(.24, 1.80, .47), (.24, 1.75, .455), (.20, 1.68, .47), (.13, 1.62, .52)], .0185),
                       ([(.03, 1.83, .752), (.09, 1.79, .772), (.20, 1.775, .77), (.27, 1.72, .72), (.285, 1.66, .66)], .0055)):
            path = vlib.resample(vlib.curve_dense(np.array(pts, float), n=200), 24)
            h = plain(tube('hose', path, r, 14 if r > .01 else 8), HOSE)
            L.append(h)
            if r > .01:
                for i in (1, -2):
                    a, b_ = np.array(path[i]), np.array(path[i + (1 if i > 0 else -1)])
                    d = (b_ - a) / np.linalg.norm(b_ - a)
                    L.append(plain(tube('clamp', [a, a + d * .011], r + .0016, 16), STEEL))
        self.objs['bay_parts'] = join(L, name='bay_parts')

    def lamps(self):
        L = []
        for sd in 'lr':
            o = self.sh.objs['light_head_' + sd]
            co = np.array([v.co[:] for v in o.data.vertices])
            lo, hi = co.min(0), co.max(0)
            c = (lo + hi) / 2
            hw, hh = (hi[0] - lo[0]) / 2 - .003, (hi[2] - lo[2]) / 2 - .003
            y = lo[1] - .003
            L.append(self.P.reflector('refl', np.array([c[0], y, c[2]]), (0, -1, 0), (1, 0, 0), None, hw, hh, 0.05, nx=16, ny=8))
            L.append(self.P.bulb('bulb', (c[0], y - .046, c[2]), (0, 1, 0), .009, .036))
        self.objs['lamp_insides'] = join(L, name='lamp_insides')

    def plates(self):
        p, n = self.ray((0, 3, 0.43), (0, -1, 0))
        f = self.P.plate('plate_front', np.array([0, p[1] + .016, 0.425]), np.array([0, 1, 0.03]), np.array([-1, 0, 0]))
        p, n = self.ray((0.2, -3, 0.665), (0, 1, 0))
        r = self.P.plate('plate_rear', np.array([0, p[1] - .004, 0.655]), np.array([0, -1, .10]), np.array([1, 0, 0]))
        self.objs.update(f)
        self.objs.update(r)

    def rails(self):
        """Drip rails: a folded gutter from the foot of the screen pillar over the doors to the boot."""
        for sd, sg in (('l', -1), ('r', 1)):
            pts = []
            ed = []
            for e in 'fr':
                me = self.sh.objs[f'door_{e}{sd}'].data
                co = np.array([v.co[:] for v in me.vertices])
                ed.append(co[np.array([k.vertices[:] for k in me.edges])])
            ed = np.concatenate(ed)
            for y in np.linspace(0.56, -0.93, 60):
                k = (ed[:, 0, 1] - y) * (ed[:, 1, 1] - y) < 0
                a, b = ed[k, 0], ed[k, 1]
                q = a + (b - a) * ((y - a[:, 1]) / (b[:, 1] - a[:, 1]))[:, None]
                i = np.argmax(q[:, 2] + np.abs(q[:, 0]) * 0.3)
                pts.append((abs(q[i, 0]) * sg, y, q[i, 2]))
            path = vlib.loop_blur(np.array(pts + pts[::-1]), 0.05)[:60]
            out = []
            for a in path:
                h = self.sh.bvh.find_nearest(Vector(a) + Vector((sg * .004, 0, .014)))
                out.append((np.array(h[0]), np.array(h[1])))
            P = np.array([a for a, _ in out])
            N = np.array([b * (1 if b[0] * sg > 0 or b[2] > .5 else -1) for _, b in out])
            there = np.concatenate([P, P[::-1]])             # there and back again: an open path has no wrap-round
            N = vlib.loop_blur(np.concatenate([N, N[::-1]]), .06, there)[:len(P)]
            P = vlib.loop_blur(there, .03)[:len(P)]
            N /= np.linalg.norm(N, axis=1)[:, None]
            prof = [(-.003, -.005), (.007, -.005), (.0085, -.0035), (.0085, .002), (.007, .002), (.0065, -.0025), (.002, -.003), (.0015, .005), (-.003, .005)]
            self.__dict__.setdefault('rail', {})[sd] = P
            r = sweep('drip_' + sd, P + N * .001, prof, normals=N, cap=True)
            vlib.recalc_normals(r)
            vlib.assign_mat(r, 'paint_green')
            self.objs['drip_' + sd] = r

    def corners(self):
        """Our glass has rounder corners than the opening: a flat rubber fillet runs from its seal under the sheet."""
        L = []
        for nm in ('ws_loop', 'rw_loop'):
            P, N = (np.array(a, float) for a in getattr(self.sh.E, nm)[:2])
            t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
            o = np.cross(t, N)
            o /= np.linalg.norm(o, axis=1)[:, None]
            if ((P - P.mean(0)) * o).sum() < 0:
                o = -o
            rows = []
            for d in (-0.006, 0.022, 0.050, 0.080):
                q = P + o * d - N * 0.004
                for i in range(len(q)):
                    h, n, _, r = self.sh.skin.find_nearest(Vector(q[i]), 0.1)
                    if h is not None and d > 0:
                        m = np.array(n)
                        m = m if m @ N[i] > 0 else -m
                        e = (q[i] - np.array(h)) @ m
                        if e > -0.005:
                            q[i] -= m * (e + 0.005)
                rows.append(q)
            n = len(P)
            f = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(3) for i in range(n)]
            b = vlib.new_mesh_obj('fillet', [tuple(v) for v in np.concatenate(rows)], f, smooth=True)
            if np.array(b.data.polygons[0].normal) @ N[0] < 0:
                b.data.flip_normals()
            L.append(b)
        b = join(L, name='screen_rubber')
        vlib.assign_mat(b, 'rubber')
        self.objs['screen_rubber'] = b

    def rack(self):
        """Two square-tube bars over the roof, their feet clamped to the drip rails; the sign box stands on them."""
        L = []
        for y in (-0.21, -0.45):
            half = min(abs(self.rail[sd][np.argmin(np.abs(self.rail[sd][:, 1] - y)), 0]) for sd in 'lr')
            z = {sd: self.rail[sd][np.argmin(np.abs(self.rail[sd][:, 1] - y)), 2] for sd in 'lr'}
            pts = []
            for x in np.linspace(-half - .012, half + .012, 41):
                p, _ = self.ray((min(max(x, -half + .03), half - .03), y, 1.8), (0, 0, -1))
                pts.append((x, y, p[2] + .034 - .016 * max(0, (abs(x) - half + .05) / .062) ** 2))
            bar = sweep('rack_bar', np.array(pts), vlib.rrect_profile(.022, .016, .003, 2), cap=True, normals=np.tile([0, 0, 1.0], (41, 1)))
            L.append(bar)
            for sd, sg in (('l', -1), ('r', 1)):
                top, low = pts[0 if sg < 0 else -1][2], z[sd] - .016
                x = sg * (half + .010)
                foot = [(x, y, top), (x + sg * .004, y, (top + low) / 2), (x - sg * .002, y, low), (x - sg * .014, y, low - .004)]
                L.append(sweep('foot', vlib.resample(np.array(foot), 9), vlib.rrect_profile(.004, .030, .001, 1), cap=True, normals=np.tile([sg * 1.0, 0, 0.15], (9, 1))))
                b = lathe('bolt', [(0, .012), (.0045, .012), (.0065, .010), (.0065, .004), (.010, .003), (.010, 0)], segments=6)
                b.data.transform(Matrix.Translation(Vector((x + sg * .003, y, (top + low) / 2))) @ Vector((0, 0, 1)).rotation_difference(Vector((sg, 0, 0))).to_matrix().to_4x4())
                L.append(b)
        r = join(L, name='roof_rack')
        vlib.recalc_normals(r)
        vlib.set_sharp_by_angle(r, 40)
        vlib.assign_mat(r, 'paint_black')
        self.objs['roof_rack'] = r

    LAMPS = [('indL', 'indR'), ('handbrake', 'battery'), ('oil', 'temp'), ('fuel', 'doors'), ('highbeam', None)]

    def warn_lamps(self, I):
        """Tell-tales between the two big dials: real symbol shapes (assets/lamp_icons) as thin lenses, one node each
        (warn_<id>); TaxiGLB.js joins them and meterCluster.js lights them."""
        a, b = (np.array([v.co[:] for v in I.objs['gauge_' + k].data.vertices]) for k in ('tacho', 'speedo'))
        c = (a.mean(0) + b.mean(0)) / 2
        c[0] = (a[:, 0].max() + b[:, 0].min()) / 2
        n = np.linalg.svd(a - a.mean(0))[2][2]
        n *= -np.sign(n[1])
        up = np.array([0, 0, 1.0]) - n * n[2]
        up /= np.linalg.norm(up)
        right = np.cross(up, -n) * -1
        right *= np.sign(right[0])
        eye = np.array(I.anchor['driverEye'])
        solid = [BVHTree.FromObject(I.objs[k], bpy.context.evaluated_depsgraph_get()) for k in ('cluster', 'dash') if k in I.objs]
        for r, row in enumerate(self.LAMPS):
            for col, nm in enumerate(row):
                if nm is None:
                    continue
                old = set(bpy.data.objects)
                bpy.ops.import_curve.svg(filepath=os.path.join(ASSETS, 'lamp_icons', nm + '.svg'))
                cu = [o for o in bpy.data.objects if o not in old]
                me = []
                for o in cu:
                    o.data.dimensions = '2D'
                    o.data.fill_mode = 'BOTH'
                    o.data.resolution_u = 4
                    o.data.extrude = 0
                    me.append(o)
                bpy.context.view_layer.update()
                dg = bpy.context.evaluated_depsgraph_get()
                obs = []
                for o in me:
                    m = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
                    q = bpy.data.objects.new('ic', m)
                    q.data.transform(o.matrix_world)
                    vlib.link(q)
                    obs.append(q)
                for o in me:
                    bpy.data.objects.remove(o, do_unlink=True)
                o = join(obs, name='warn_' + nm)
                co = np.array([v.co[:] for v in o.data.vertices])
                lo, hi = co.min(0), co.max(0)
                co = (co - (lo + hi) / 2) / max(hi - lo) * 0.0105
                side = 0 if row[1] is None else (col * 2 - 1) * 0.0105
                p = c + right * side + up * (0.034 - r * 0.017)
                d = p - eye
                d /= np.linalg.norm(d)
                hits = [h[3] for h in (t.ray_cast(Vector(eye), Vector(d), 2.0) for t in solid) if h[0] is not None]
                p = eye + d * (min(hits) - 0.0012) if hits else p
                w = p + co[:, :1] * right + co[:, 1:2] * up
                o.data.vertices.foreach_set('co', w.reshape(-1))
                o.data.update()
                if np.array(o.data.polygons[0].normal) @ n < 0:
                    o.data.flip_normals()
                o.data.materials.clear()
                vlib.assign_mat(o, 'emissive_meter')
                self.objs[o.name] = o
