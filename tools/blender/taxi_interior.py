# Taxi interior (right-hand drive, driver at +X), a generic 1980s-90s Asian sedan. Every part is a
# moulding of its own laid beside the next with a real gap: soft dash pad with a rolled nose, hard
# fascia with open shelf, glovebox and knee panel, instrument hood, vents with slats and vanes,
# clamshell steering column, stitched door cards with armrest, pocket, speaker and winder, sewn
# headliner, grab handles, ribbed mats, console, gear lever, handbrake, pedals.
# Seats, steering wheel, mirror, visors and belts are in taxi_cabin.py.
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, noise
import vlib
from vlib import (log, new_mesh_obj, grid_faces, sweep, lathe, tube, box, extrude_outline, resample,
                  rounded_poly_2d, rounded_rect_2d, rrect_profile, circle_profile, assign_mat, mat, join, lerp,
                  smoothstep, recalc_normals, add_bevel, apply_modifiers, set_sharp_by_angle,
                  planar_uv, Spline1D)
import taxi_body as tb
from taxi_body import hermite_sections

# build materials of the cabin beside vlib's own: same atlases, same export materials (no extra draw calls)
vlib.MAT_DEFS.setdefault('plastic_low', dict(color=(0.16, 0.15, 0.135), rough=0.7, metal=0.0, atlas='int_hard'))
vlib.MAT_DEFS.setdefault('webbing', dict(color=(0.05, 0.05, 0.055), rough=0.9, metal=0.0, atlas='int_hard'))
vlib.MAT_DEFS.setdefault('thread', dict(color=(0.5, 0.42, 0.3), rough=0.8, metal=0.0, atlas='int_soft'))
vlib.MAT_DEFS.setdefault('button_red', dict(color=(0.40, 0.03, 0.02), rough=0.4, metal=0.0, atlas='int_hard'))


def orient(ob, ref_dir):
    me = ob.data
    if len(me.polygons):
        n = np.sum([np.array(p.normal) * p.area for p in me.polygons], axis=0)
        if np.dot(n, ref_dir) < 0:
            me.flip_normals()
    return ob


def frame_matrix(origin, x, y, z):
    return Matrix(((x[0], y[0], z[0], origin[0]), (x[1], y[1], z[1], origin[1]),
                   (x[2], y[2], z[2], origin[2]), (0, 0, 0, 1)))


def dial_disc(name, radius, r_uv, n=48):
    """Round dial face; UVs as if it were a square quad of side 2*r_uv (the ring hides the rim)."""
    verts = [(0.0, 0.0, 0.0)] + [(radius * math.cos(2 * math.pi * k / n), radius * math.sin(2 * math.pi * k / n), 0.0)
                                 for k in range(n)]
    ob = new_mesh_obj(name, verts, [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)], smooth=False)
    uv = ob.data.uv_layers.new(name='UVMap')
    for lp in ob.data.loops:
        x, y, _ = verts[lp.vertex_index]
        uv.data[lp.index].uv = (0.5 + x / (2 * r_uv), 0.5 + y / (2 * r_uv))
    assign_mat(ob, 'emissive_gauge')
    return ob


def quad(name, center, right, up, w, h, material):
    c = np.array(center)
    r = np.array(right) / np.linalg.norm(right)
    u = np.array(up) / np.linalg.norm(up)
    v = [c - r * w / 2 - u * h / 2, c + r * w / 2 - u * h / 2, c + r * w / 2 + u * h / 2, c - r * w / 2 + u * h / 2]
    ob = new_mesh_obj(name, v, [(0, 1, 2, 3)], smooth=False, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    assign_mat(ob, material)
    return ob


# ---------------------------------------------------------------------------------------
# moulded parts. F(u, v, h) -> xyz maps a flat drawing onto a surface; h = height above it
# ---------------------------------------------------------------------------------------
def edge_dist(u, v, bx, r):
    """Distance inward from the edge of a rounded rectangle."""
    u0, u1, v0, v1 = bx
    qx = abs(u - (u0 + u1) / 2) - ((u1 - u0) / 2 - r)
    qy = abs(v - (v0 + v1) / 2) - ((v1 - v0) / 2 - r)
    return r - math.hypot(max(qx, 0), max(qy, 0)) - min(max(qx, qy), 0)


def round_edge(lift, b):
    return [(0.0, 0.0), (0.18 * b, 0.57 * lift), (0.5 * b, 0.866 * lift), (b, lift)]


def plate(name, bx, r, F, prof, ref, nu=10, nv=5, back=0.004, relief=None, material=None, us=(), vs=()):
    """Moulded panel with rounded corners. prof: [(distance from the edge, height)], the rolled edge and
    any groove that follows it; relief(u, v, d) adds height inside; back: depth of the skirt."""
    u0, u1, v0, v1 = bx
    r = min(r, (u1 - u0) / 2 - 1e-4, (v1 - v0) / 2 - 1e-4)
    off = [d for d, _ in prof]
    hw = (v1 - v0) / 2
    low = sorted(set([round(d, 6) for d in off if d < hw * 0.9] + [round(r * (1 - math.cos(t)), 6) for t in np.linspace(0, math.pi / 2, 5)]))
    keep = [low[0]]
    for d in low[1:]:
        if d - keep[-1] > 0.0005 or d in off:
            keep.append(d)
    low = [d for d in keep if d < hw - 0.0004]
    rows = [v0 + d for d in low] + [v for v in np.linspace(v0 + low[-1], v1 - low[-1], nv + 1)[1:-1]] + [v1 - d for d in low[::-1]]
    rows = sorted(rows + [v for v in vs if v0 + low[-1] + 1e-4 < v < v1 - low[-1] - 1e-4])
    pd, ph = np.array(off), np.array([h for _, h in prof])
    V, L = [], []
    ok = [u for u in us if u0 + r + off[-1] < u < u1 - r - off[-1]]
    for v in rows:
        d = min(v - v0, v1 - v)
        ins = r - math.sqrt(max(r * r - (r - d) ** 2, 0)) if d < r else 0.0
        a, b = u0 + ins, u1 - ins
        col = [a + o for o in off] + sorted(list(np.linspace(a + off[-1], b - off[-1], nu + 1)[1:-1]) + ok) + [b - o for o in off[::-1]]
        for u in col:
            e = max(edge_dist(u, v, bx, r), 0.0)
            h = float(np.interp(e, pd, ph)) + (relief(u, v, e) if relief else 0.0)
            V.append(F(u, v, h))
            L.append(F(u, v, -back))
    n, m = len(rows), len(col)
    faces = grid_faces(n, m)
    ring = [j for j in range(m)] + [i * m + m - 1 for i in range(1, n)] + [(n - 1) * m + j for j in range(m - 2, -1, -1)] + \
        [i * m for i in range(n - 2, 0, -1)]
    k = len(V)
    verts = V + [L[i] for i in ring]
    q = len(ring)
    # grid winding is (a, i+1, .., j+1): its boundary runs against `ring`
    faces += [(ring[i], ring[(i + 1) % q], k + (i + 1) % q, k + i)[::-1] for i in range(q)]
    ob = new_mesh_obj(name, verts, faces, smooth=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    orient(ob, np.array(ref, float))
    set_sharp_by_angle(ob, 48)
    if material:
        assign_mat(ob, material)
    return ob


def recess(name, bx, r, F, rings, ref, seg=5, material=None):
    """Rounded opening with a rolled flange: rings [(inset, height)] from the flange inward, floor at the end."""
    u0, u1, v0, v1 = bx
    V = []
    for ins, h in rings:
        rr = max(r - ins, 0.0012)
        V += [F(u, v, h) for u, v in rounded_rect_2d(u0 + ins, v0 + ins, u1 - ins, v1 - ins, rr, seg)]
    m = len(V) // len(rings)
    faces = grid_faces(len(rings), m, closed_v=True) + [tuple(range((len(rings) - 1) * m, len(rings) * m))]
    ob = new_mesh_obj(name, V, faces, smooth=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    fl = ob.data.polygons[len(ob.data.polygons) - 1]
    if np.dot(np.array(fl.normal), ref) < 0:
        ob.data.flip_normals()
    set_sharp_by_angle(ob, 48)
    if material:
        assign_mat(ob, material)
    return ob


def cut(ob, bx, iu, iv, where=lambda c: True):
    """Cut the opening bx = (u0, u1, v0, v1) out of a skin; iu, iv: which world axes u and v are."""
    u0, u1, v0, v1 = bx
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for ax, k in ((iu, u0), (iu, u1), (iv, v0), (iv, v1)):
        fs = []
        for f in bm.faces:
            us, vs = [v.co[iu] for v in f.verts], [v.co[iv] for v in f.verts]
            if max(us) > u0 and min(us) < u1 and max(vs) > v0 and min(vs) < v1 and where(f.calc_center_median()):
                fs.append(f)
        no, co = [0, 0, 0], [0, 0, 0]
        no[ax], co[ax] = 1, k
        bmesh.ops.bisect_plane(bm, geom=list({v for f in fs for v in f.verts}) + list({e for f in fs for e in f.edges}) + fs, dist=1e-6, plane_co=co, plane_no=no)
    dead = [f for f in bm.faces if u0 < f.calc_center_median()[iu] < u1 and v0 < f.calc_center_median()[iv] < v1 and where(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def loft(name, C, U, W, sec, cap=True, material=None, sharp=60):
    """Closed sections along centres C: sec[i] = [(a, b), ...], placed at C + U a + W b."""
    n, m = len(C), len(sec[0])
    V = [np.array(C[i]) + np.array(U[i]) * a + np.array(W[i]) * b for i in range(n) for a, b in sec[i]]
    faces = grid_faces(n, m, closed_v=True)
    if cap:
        faces += [tuple(range(m - 1, -1, -1)), tuple(range((n - 1) * m, n * m))]
    ob = new_mesh_obj(name, V, faces, smooth=True)
    recalc_normals(ob)
    set_sharp_by_angle(ob, sharp)
    if material:
        assign_mat(ob, material)
    return ob


def superellipse(a, b, n=16, p=2.6, b2=None):
    out = []
    for k in range(n):
        t = 2 * math.pi * k / n
        c, s = math.cos(t), math.sin(t)
        hb = b if s >= 0 or b2 is None else b2
        out.append((a * math.copysign(abs(c) ** (2 / p), c), hb * math.copysign(abs(s) ** (2 / p), s)))
    return out


def screw(loc, n, r=0.0042):
    """Pan-head screw with a cross recess."""
    hd = lathe('screw', [(r, 0.0), (r * 0.97, r * 0.22), (r * 0.72, r * 0.42), (0.0, r * 0.5)], segments=12, mat=mat('metal_steel'))
    w, l = r * 0.13, r * 0.58
    c = [(w, w), (w, l), (-w, l), (-w, w), (-l, w), (-l, -w), (-w, -w), (-w, -l), (w, -l), (w, -w), (l, -w), (l, w)]
    x = new_mesh_obj('cross', [(a, b, r * 0.505) for a, b in c], [tuple(range(12))], smooth=False)
    orient(x, (0, 0, 1))
    assign_mat(x, 'plastic_black')
    o = join([hd, x], name='screw')
    q = Vector((0, 0, 1)).rotation_difference(Vector(n))
    o.data.transform(Matrix.Translation(Vector(loc)) @ q.to_matrix().to_4x4() @ Matrix.Rotation(loc[0] * 71 + loc[1] * 37, 4, 'Z'))
    return o


def stitches(F, pts, pitch=0.0085, ln=0.0052, w=0.0008, closed=False, h=0.0):
    """Sewing thread along a line drawn on F: one little raised stitch after the other."""
    P = np.array(pts, float)
    if closed:
        P = np.vstack([P, P[:1]])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    V, faces = [], []
    for s in np.arange(pitch * 0.7, L[-1] - pitch * 0.3, pitch):
        q = [np.array([np.interp(s + d, L, P[:, i]) for i in (0, 1)]) for d in (-ln / 2, 0, ln / 2)]
        t = (q[2] - q[0]) / max(np.linalg.norm(q[2] - q[0]), 1e-9)
        sd = np.array([-t[1], t[0]]) * w
        b = len(V)
        V += [F(*q[0], h), F(*(q[1] + sd), h + 0.0002), F(*q[1], h + 0.0011), F(*(q[1] - sd), h + 0.0002), F(*q[2], h)]
        faces += [(b, b + 1, b + 2), (b, b + 2, b + 3), (b + 4, b + 2, b + 1), (b + 4, b + 3, b + 2)]
    ob = new_mesh_obj('thread', V, faces, smooth=True)
    c = np.array(F(*P[0], 0.01)) - np.array(F(*P[0], 0.0))
    orient(ob, c)
    assign_mat(ob, 'thread')
    return ob


class Interior:
    def __init__(self, E, P):
        self.E = E
        self.P = P
        self.objs = {}
        self.anchor = {}
        self.pivots = {}

    def build(self):
        self.dashboard()
        self.cluster()
        self.centre_stack()
        self.steering()
        self.meter_and_vacant()
        self.seats()
        self.door_cards()
        self.cabin_trim()
        self.edge_trim()
        self.floor_console_pedals()
        self.mirror_visors_belts()
        return self.objs

    # ---------------------------------------------------------------------------------
    # dashboard: soft pad (windscreen to the parting line at z 0.808), hard fascia below it
    # ---------------------------------------------------------------------------------
    PAD = {
        'pass': [(0.945, 0.842, 0), (0.86, 0.876, 0), (0.74, 0.890, 0), (0.652, 0.8895, 0), (0.619, 0.883, 0),
                 (0.6035, 0.868, 0), (0.5985, 0.842, 0), (0.6010, 0.817, 0), (0.6090, 0.8085, .3), (0.634, 0.8065, .6)],
        'stack': [(0.945, 0.842, 0), (0.86, 0.878, 0), (0.74, 0.893, 0), (0.640, 0.893, 0), (0.600, 0.886, 0),
                  (0.5795, 0.868, 0), (0.5715, 0.842, 0), (0.5730, 0.817, 0), (0.5810, 0.8085, .3), (0.612, 0.8065, .6)],
        'bin': [(0.945, 0.842, 0), (0.86, 0.876, 0), (0.75, 0.889, 0), (0.705, 0.888, 0), (0.690, 0.882, 0),
                (0.684, 0.868, 0), (0.682, 0.842, 0), (0.682, 0.817, 0), (0.684, 0.8085, .3), (0.690, 0.8065, .6)],
    }
    # fascia: y at height z
    FACE = {
        'pass': [(0.8065, 0.630), (0.8045, 0.613), (0.801, 0.6075), (0.795, 0.606), (0.74, 0.606), (0.70, 0.607),
                 (0.66, 0.610), (0.62, 0.615), (0.60, 0.619), (0.575, 0.628), (0.56, 0.637)],
        'stack': [(0.8065, 0.602), (0.8045, 0.578), (0.801, 0.5695), (0.795, 0.5665), (0.74, 0.561), (0.722, 0.560),
                  (0.66, 0.5615), (0.60, 0.568), (0.56, 0.575)],
    }
    ROLL = {'pass': [(0.637, 0.56, 0), (0.657, 0.541, 0), (0.692, 0.524, 0), (0.742, 0.512, 0), (0.80, 0.505, 0)],
            'stack': [(0.575, 0.56, 0), (0.587, 0.50, 0), (0.604, 0.455, 0), (0.665, 0.432, 0), (0.78, 0.42, 0)]}
    SHELF = (-0.548, -0.166, 0.750, 0.794)
    GLOVE = (-0.5635, -0.1865, 0.5995, 0.7315)

    @staticmethod
    def _w(x):
        ws = 1 - smoothstep(0.114, 0.134, abs(x))
        wb = smoothstep(0.150, 0.166, x) * (1 - smoothstep(0.580, 0.594, x))
        return ws, wb, 1 - ws - wb

    def _pad_rows(self, x, seg):
        ws, wb, wp = self._w(x)
        pr = []
        e = smoothstep(0.60, 0.668, abs(x))
        for k in range(10):
            p = ws * np.array(self.PAD['stack'][k]) + wb * np.array(self.PAD['bin'][k]) + wp * np.array(self.PAD['pass'][k])
            pr.append((p[0] - 0.022 * e * (k >= 4), p[1], p[2]))
        return hermite_sections(pr, seg)[0]

    def face_y(self, x, z):
        ws, wb, wp = self._w(x)
        if not hasattr(self, '_fs'):
            self._fs = {k: Spline1D(v) for k, v in self.FACE.items()}
        y = ws * self._fs['stack'](z) + (1 - ws) * self._fs['pass'](z)
        y += wb * 0.045 * smoothstep(0.738, 0.752, z)              # room for the instruments, behind their hood
        return y - 0.022 * smoothstep(0.60, 0.668, abs(x))

    def dash_y(self, x, z):
        """Dash face y at (x, z) (for placing things on the face)."""
        if z < 0.8065:
            return self.face_y(x, z)
        rows = self._pad_rows(x, [4] * 9)
        for i in range(12, len(rows) - 1):
            (y0, z0), (y1, z1) = rows[i], rows[i + 1]
            if (z0 - z) * (z1 - z) <= 0 and abs(z1 - z0) > 1e-6:
                return y0 + (y1 - y0) * (z - z0) / (z1 - z0)

    def dash_top_z(self, x, y):
        rows = self._pad_rows(x, [6] * 9)
        for i in range(30):
            (y0, z0), (y1, z1) = rows[i], rows[i + 1]
            if (y0 - y) * (y1 - y) <= 0:
                return z0 + (z1 - z0) * (y - y0) / (y1 - y0 + 1e-12)
        return 0.89

    def F_face(self, u, v, h):
        return (u, self.face_y(u, v) - h, v)

    def F_top(self, u, v, h):
        return (u, v, self.dash_top_z(u, v) + h)

    def dashboard(self):
        # ---- soft pad: one grained skin over old foam, never quite flat any more
        xs = np.unique(np.round(np.concatenate([
            np.linspace(-0.668, -0.60, 5), np.linspace(-0.57, -0.15, 15), np.linspace(-0.136, -0.112, 6), np.linspace(-0.09, 0.09, 7),
            np.linspace(0.112, 0.136, 6), np.linspace(0.149, 0.167, 4), np.linspace(0.21, 0.54, 8), np.linspace(0.579, 0.595, 4),
            np.linspace(0.615, 0.668, 4)]), 4))
        G = []
        for x in xs:
            rows = self._pad_rows(x, [2, 4, 4, 3, 3, 3, 3, 3, 2])
            out = []
            for i, (y, z) in enumerate(rows):
                k = smoothstep(0, 4, i) * smoothstep(len(rows) - 1, len(rows) - 6, i)
                d = 0.0022 * k * noise.noise(Vector((x * 7.0, y * 9.0, z * 9.0 + 2.0)))
                out.append((x, y + d * smoothstep(0.885, 0.860, z), z + d * smoothstep(0.62, 0.66, y)))
            G.append(out)
        G = np.array(G)
        pad = new_mesh_obj('dash', G.reshape(-1, 3), grid_faces(len(xs), G.shape[1], flip=True), smooth=True)
        orient(pad, np.array([0, -0.6, 0.6]))
        caps = [new_mesh_obj('cap', list(G[i]) + [(G[i][-1][0], 0.945, 0.8065)], [tuple(range(G.shape[1] + 1))], smooth=False) for i in (0, -1)]
        for o, s in zip(caps, (-1, 1)):
            orient(o, (s, 0, 0))
        # sun cracks: the skin has split and curls up on both sides of the gap
        rng = np.random.default_rng(11)
        cracks = []
        for x0, y0, a, n in ((-0.352, 0.756, 200, 26), (-0.225, 0.655, 95, 17), (-0.560, 0.735, 330, 18), (0.105, 0.770, 215, 15),
                             (0.612, 0.780, 250, 16)):
            p, a, path = np.array([x0, y0]), math.radians(a), []
            for k in range(n):
                path.append((p[0], p[1], self.dash_top_z(*p)))
                a += rng.uniform(-0.55, 0.55)
                p = p + 0.0085 * np.array([math.cos(a), math.sin(a)])
                if not (0.640 < p[1] < 0.80):
                    a = -a
                    p[1] = min(max(p[1], 0.641), 0.799)
            path = np.array(path)
            m = len(path)
            t = np.sin(np.pi * np.linspace(0.04, 0.98, m)) ** 0.6
            up = np.tile(np.array([0, 0, 1.0]), (m, 1))
            for sd in (1, -1):
                lip = sweep('lip', path, [(-0.0012, 0.0048 * sd), (0.0011, 0.0026 * sd), (0.0014, 0.0014 * sd), (0.0002, 0.0008 * sd)],
                            closed_profile=False, normals=up, scale=t)
                orient(lip, (0, 0, 1))
                cracks.append(assign_mat(lip, 'plastic_dash'))
            gap = sweep('gap', path, [(0.0006, -0.0010), (0.0006, 0.0010)], closed_profile=False, normals=up, scale=t)
            orient(gap, (0, 0, 1))
            cracks.append(assign_mat(gap, 'plastic_black'))
        # demister slots along the screen
        slots = []
        for x0, x1 in ((-0.46, -0.10), (0.10, 0.46)):
            bx = (x0, x1, 0.806, 0.834)
            slots.append(recess('slot', bx, 0.008, self.F_top, [(-0.006, -0.001), (-0.0045, 0.0022), (-0.001, 0.0026), (0.001, 0.0), (0.002, -0.016)],
                                (0, 0, 1), seg=3, material='plastic_black'))
            for x in np.arange(x0 + 0.012, x1 - 0.004, 0.0165):
                z = self.dash_top_z(x, 0.82)
                slots.append(box('rib', (0.0022, 0.027, 0.012), center=(x, 0.82, z - 0.0065), mat=mat('plastic_black')))
        for x0, x1 in ((-0.46, -0.10), (0.10, 0.46)):
            cut(pad, (x0 - 0.002, x1 + 0.002, 0.804, 0.836), 0, 1, lambda c: c.z > 0.86)
        for x, w in ((0.630, 0.066), (-0.624, 0.072), (-0.062, 0.098), (0.062, 0.098)):
            cut(pad, (x - w / 2, x + w / 2, 0.8165, 0.8675), 0, 2, lambda c: c.y < 0.70)
        for o in [pad] + caps:
            assign_mat(o, 'plastic_dash')
        self.objs['dash'] = join([pad] + caps, name='dash')
        self.objs['dash_wear'] = join(cracks + slots, name='dash_wear')

        # ---- hard fascia, with real openings for the shelf and the glovebox
        S, L = self.SHELF, self.GLOVE
        xs = sorted(set(np.round(np.concatenate([
            [-0.668, -0.645, -0.62, -0.595, -0.575, S[0], S[1], L[0], L[1]], np.linspace(-0.52, -0.21, 8), [-0.150, -0.138],
            np.linspace(-0.134, -0.114, 5), np.linspace(-0.09, 0.09, 5), np.linspace(0.114, 0.134, 5), [0.149, 0.158, 0.166],
            np.linspace(0.22, 0.53, 6), [0.579, 0.587, 0.594, 0.62, 0.645, 0.668]]), 4)))
        zs = sorted({0.8065, 0.8045, 0.8025, 0.801, 0.798, S[3], S[2], 0.772, 0.742, 0.736, L[3], L[2], 0.71, 0.685, 0.66, 0.635, 0.615, 0.587, 0.573, 0.56},
                    reverse=True)
        V = [(x, self.face_y(x, z), z) for x in xs for z in zs]
        n0 = len(zs)
        F = []
        hole = lambda x, z: any(b[0] < x < b[1] and b[2] < z < b[3] for b in (S, L))
        for i in range(len(xs) - 1):
            for j in range(n0 - 1):
                if not hole((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2):
                    F.append((i * n0 + j, i * n0 + j + 1, (i + 1) * n0 + j + 1, (i + 1) * n0 + j))
        k0 = len(V)
        nr = None
        for x in xs:
            ws, _, _ = self._w(x)
            e = 0.022 * smoothstep(0.60, 0.668, abs(x))
            ct = [tuple(ws * np.array(a) + (1 - ws) * np.array(b) - np.array([e, 0, 0])) for a, b in zip(self.ROLL['stack'], self.ROLL['pass'])]
            rows = hermite_sections(ct, [2, 2, 2, 2])[0]
            nr = len(rows)
            V += [(x, y, z) for y, z in rows]
        F += [(k0 + i * nr + j, k0 + i * nr + j + 1, k0 + (i + 1) * nr + j + 1, k0 + (i + 1) * nr + j)
              for i in range(len(xs) - 1) for j in range(nr - 1)]
        fas = new_mesh_obj('fascia', V, F, smooth=True)
        vlib.merge_doubles(fas, 1e-4)
        orient(fas, (0, -1, 0))
        ends = []
        for i, s in ((0, -1), (len(xs) - 1, 1)):
            lp = [V[i * n0 + j] for j in range(n0)] + [V[k0 + i * nr + j] for j in range(1, nr)] + [(xs[i], 0.80, 0.80)]
            o = new_mesh_obj('end', lp, [tuple(range(len(lp)))], smooth=False)
            ends.append(orient(o, (s, 0, 0)))
        fas = join([fas] + ends, name='fascia')
        assign_mat(fas, 'plastic_low')
        set_sharp_by_angle(fas, 60)
        extra = []
        # open shelf over the glovebox: rolled lip, felted floor
        rg = [(-0.0065, -0.002), (-0.006, 0.0016), (-0.0035, 0.0032), (-0.001, 0.0026), (0.0, 0.0), (0.0012, -0.012), (0.0035, -0.075), (0.007, -0.082)]
        extra.append(recess('shelf', S, 0.012, self.F_face, rg, (0, -1, 0), seg=5, material='plastic_dash'))
        # driver's knee panel, screwed on, with the fuse lid and the bonnet release
        extra.append(plate('knee', (0.150, 0.592, 0.578, 0.742), 0.014, self.F_face, round_edge(0.0032, 0.004) + [(0.012, 0.0032), (0.0135, 0.0022), (0.015, 0.0032)],
                           (0, -1, 0), nu=14, nv=7, material='plastic_low'))
        for x, z in ((0.164, 0.592), (0.578, 0.592), (0.164, 0.728), (0.578, 0.728), (0.371, 0.590)):
            extra.append(screw((x, self.face_y(x, z) - 0.0035, z), (0, -1, 0.05)))
        fuse = plate('fuse', (0.468, 0.566, 0.606, 0.666), 0.006, lambda u, v, h: self.F_face(u, v, h + 0.0032), round_edge(0.0022, 0.0022), (0, -1, 0),
                     nu=3, nv=3, material='plastic_low')
        extra.append(cut(fuse, (0.5025, 0.5315, 0.608, 0.617), 0, 2))
        extra.append(recess('fusepull', (0.503, 0.531, 0.6085, 0.6165), 0.0035, lambda u, v, h: self.F_face(u, v, h + 0.0056), [(-0.001, 0.0002), (0.0, 0.0), (0.0012, -0.0020)],
                            (0, -1, 0), seg=3, material='plastic_black'))
        # blank switch plates right of the column
        for k in range(3):
            x = 0.492 + 0.029 * k
            extra.append(plate('blank', (x, x + 0.025, 0.694, 0.718), 0.0025, lambda u, v, h: self.F_face(u, v, h + 0.0032), round_edge(0.0030, 0.0018), (0, -1, 0),
                               nu=2, nv=2, material='plastic_black', relief=(lambda u, v, e: -0.0016 * smoothstep(0.700, 0.712, v)) if k < 2 else None))
        # vents in the pad's nose, one at each end
        for x, w in ((0.630, 0.070), (-0.624, 0.076)):
            v = self.vent(f'vent_out_{"r" if x > 0 else "l"}', (x, self.dash_y(x, 0.842) - 0.001, 0.842), w, 0.054, rot=(-1 if x > 0 else 1) * 16)
            self.objs[v.name] = v
        self.objs['fascia'] = fas
        self.objs['fascia_parts'] = join(extra, name='fascia_parts')

        # ---- glovebox: lid with an even gap, moulded frame line, finger latch; a bin behind it
        a, b, c, d = L
        g = 0.0032
        Fl = lambda u, v, h: (u, self.face_y(-0.40, v) - h, v)
        lid = plate('glovebox_lid', (a + g, b - g, c + g, d - g), 0.007, Fl,
                    [(0.0, -0.0012), (0.0008, 0.0006), (0.0022, 0.0016), (0.004, 0.0018), (0.013, 0.0018), (0.0145, 0.0004), (0.016, 0.0018), (0.018, 0.0024)],
                    (0, -1, 0), nu=12, nv=6, back=0.010, material='plastic_low')
        lr = lambda u, v, h: Fl(u, v, h + 0.0022)
        cup = recess('latchcup', (-0.418, -0.332, 0.683, 0.7105), 0.006, lr, [(-0.0045, -0.0008), (-0.004, 0.0016), (-0.0015, 0.0022), (0.0, 0.0008), (0.0012, -0.0055), (0.003, -0.0062)],
                     (0, -1, 0), seg=4, material='plastic_dash')
        cut(lid, (-0.4185, -0.3315, 0.6825, 0.711), 0, 2)
        pull = plate('latch', (-0.4155, -0.3345, 0.6985, 0.7095), 0.0035, lambda u, v, h: lr(u, v, h - 0.004), round_edge(0.0052, 0.003), (0, -1, 0), nu=6, nv=2,
                     relief=lambda u, v, e: 0.0022 * smoothstep(0.7065, 0.6995, v), material='plastic_dash')
        lock = lathe('lock', [(0.0075, 0.0), (0.0072, 0.0016), (0.0056, 0.0021), (0.005, 0.0008), (0.0, 0.0008)], segments=16, mat=mat('plastic_dash'))
        q = Vector((0, 0, 1)).rotation_difference(Vector((0, -1, 0)))
        lock.data.transform(Matrix.Translation(Vector(Fl(-0.310, 0.6965, 0.0022))) @ q.to_matrix().to_4x4())
        self.objs['glovebox_lid'] = join([lid, cup, pull, lock], name='glovebox_lid')
        hinge = Vector(((a + b) / 2, self.face_y(-0.4, c) + 0.002, c + 0.002))
        self.pivots['glovebox_lid'] = (hinge, (1, 0, 0), (0, 75), 'hinge')
        self.anchor['gloveBox'] = (-0.391, self.face_y(-0.4, 0.665) - 0.03, 0.665)
        cav = recess('glove_cav', (a, b, c, d), 0.004, self.F_face, [(-0.0005, -0.0015), (0.001, -0.004), (0.004, -0.10), (0.008, -0.105)], (0, -1, 0), seg=2, material='plastic_black')
        self.objs['glove_cav'] = cav
        self.anchor['dashSticker'] = (-0.45, self.dash_y(-0.45, 0.842) - 0.002, 0.842)

    def vent(self, name, center, w, h, rot=0.0):
        """Air vent: rolled frame, dark throat, five tilted slats in front of upright vanes, thumbwheel, tab."""
        Fl = lambda u, v, d: (u, -d, v)
        t = 0.0035
        parts = [recess(name + 'f', (-w / 2, w / 2, -h / 2, h / 2), 0.008, Fl,
                        [(0.0, -0.006), (0.0, 0.0012), (0.0008, 0.0026), (0.0022, 0.0032), (t, 0.0024), (t + 0.0006, 0.0), (t + 0.0025, -0.03)],
                        (0, -1, 0), seg=4)]
        wi = w - 2 * t - 0.0025
        for k in range(5):
            z = lerp(-h / 2 + 0.0105, h / 2 - 0.0105, k / 4)
            s = sweep('slat', np.array([(-wi / 2, 0.004, z), (wi / 2, 0.004, z)]),
                      [(-0.0006, -0.0068), (0.0009, -0.0055), (0.0009, 0.0055), (0.0, 0.0072), (-0.0009, 0.0055), (-0.0012, -0.0055)],
                      normals=np.tile(np.array([0, 0.30, 1.0]), (2, 1)), cap=True)
            parts.append(s)
        n = max(4, int(wi / 0.013))
        for k in range(n):
            parts.append(box('vane', (0.0011, 0.010, h - 2 * t - 0.002), center=(lerp(-wi / 2, wi / 2, (k + 0.5) / n), 0.018, 0)))
        tab = plate('tab', (-0.0055, 0.0055, -0.0055, 0.0055), 0.002, lambda u, v, d: (u, -d - 0.0005, v), round_edge(0.0042, 0.002), (0, -1, 0), nu=2, nv=3, back=0.003,
                    relief=lambda u, v, e: -0.0012 * (abs(v) < 0.0026))
        parts.append(tab)
        ob = join(parts, name=name)
        assign_mat(ob, 'plastic_black')
        ob.data.transform(Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(rot), 4, 'Z'))
        return ob

    # ---------------------------------------------------------------------------------
    def hood(self):
        """Instrument hood: one moulding from the panel out to the lip over the dials and back into the pad."""
        X0, ZC, hw, hh = 0.372, 0.8335, 0.2135, 0.078
        ctr, nrm, right, up = self.cl_frame
        M = frame_matrix(ctr, right, up, nrm)
        n = 72
        base = np.array(rounded_rect_2d(-1, -1, 1, 1, 0.2, 5))

        def outline(w, h, r):
            lp = np.array(rounded_rect_2d(-w, -h, w, h, r, 6))
            lp = resample(np.vstack([lp, lp[:1]]), n + 1)[:-1]
            return lp
        ylip = lambda ly: 0.566 - 0.063 * max(0.0, min(1.0, (ly + hh) / (2 * hh))) ** 0.8
        top = Spline1D([(0.495, 0.9245), (0.505, 0.9262), (0.52, 0.9268), (0.56, 0.9245), (0.68, 0.9115), (0.735, 0.9005), (0.775, 0.880)])
        rings = [[tuple(M @ Vector((x, y, -0.0064))) for x, y in outline(0.2075, 0.0685, 0.024)]]
        for g, dy in ((0.0, 0.030), (0.0, 0.0095), (0.0016, 0.0028), (0.0052, 0.0), (0.0098, 0.0022), (0.0128, 0.0090)):
            lp = outline(hw + g, hh + g, 0.030 + g)
            rings.append([(X0 + x, ylip(y) + dy, ZC + y) for x, y in lp])
        for f in (0.0, 0.16, 0.42, 0.72, 1.0):
            lp = outline(hw + 0.0140, hh + 0.0140, 0.044)
            rg = []
            for x, y in lp:
                y0 = ylip(y) + 0.020
                yy = lerp(y0, 0.778, f)
                zt = top(yy) - ZC
                z = y if y < 0 else y * lerp(1.0, zt / (hh + 0.0140), smoothstep(0.0, hh, y))
                z -= 0.0035 * (abs(x) / hw) ** 4 * (y > 0)                   # slight crown across
                rg.append((X0 + x, yy, ZC + z))
            rings.append(rg)
        V = [p for r in rings for p in r]
        ob = new_mesh_obj('dash_hood', V, grid_faces(len(rings), n, closed_v=True), smooth=True)
        # outer skin faces up, inner skin faces the dials: check one face of the roof
        p = max((q for q in ob.data.polygons if abs(q.center[0] - X0) < 0.03 and 0.55 < q.center[1] < 0.72), key=lambda q: q.center[2])
        if p.normal[2] < 0:
            ob.data.flip_normals()
        set_sharp_by_angle(ob, 60)
        assign_mat(ob, 'plastic_dash')
        # rheostat wheel in the lower rim, two trim screws
        sc = [screw((X0 + sx * 0.185, ylip(0.074) + 0.018, ZC + 0.0765), (0, -0.12, -1), 0.0036) for sx in (-1, 1)]
        self.objs['dash_hood'] = ob
        self.objs['hood_screws'] = join(sc, name='hood_screws')

    def cluster(self):
        # cluster panel plane under the hood, tilted toward the driver's eye
        ctr = np.array([0.372, 0.612, 0.822])
        eye = np.array([0.36, -0.215, 1.15])
        nrm = eye - ctr
        nrm /= np.linalg.norm(nrm)
        right = np.array([1.0, 0, 0])
        up = np.cross(nrm, right)
        up = -up if up[2] < 0 else up
        ctr = ctr + nrm * 0.021
        self.cl_frame = (ctr, nrm, right, up)
        self.hood()
        M = frame_matrix(ctr, right, up, nrm)   # local x right, y up, z toward the eye
        panel = extrude_outline('cluster_panel', rounded_rect_2d(-0.215, -0.075, 0.215, 0.075, 0.025, 6), -0.03, -0.0068,
                                plane='XY')
        add_bevel(panel, 0.003, 2, angle=30)
        apply_modifiers(panel)
        panel.data.transform(M)
        assign_mat(panel, 'plastic_black')
        parts = [panel]
        gauges = {'tacho': (-0.078, 0.003, 0.050), 'speedo': (0.076, 0.003, 0.054)}
        for nm, (gx, gy, r) in gauges.items():
            # dial cup: chrome-dark bezel ring + shallow pod
            prof = [(r + 0.010, 0.0), (r + 0.010, 0.004), (r + 0.006, 0.009), (r + 0.002, 0.008), (r + 0.001, 0.0),
                    (r, -0.006)]
            ring = lathe(f'{nm}_ring', prof, segments=48, mat=mat('plastic_dash'))
            ring.data.transform(M @ Matrix.Translation((gx, gy, 0.0)))
            parts.append(ring)
            # square face quad (0..1 UV, u to the driver's right), dial centre = quad centre; the
            # game paints it with VT.gaugeTex (dial radius 0.47 of the quad)
            face = dial_disc(f'gauge_{nm}', r, r)
            face.data.transform(M @ Matrix.Translation((gx, gy, -0.0055)))
            self.objs[face.name] = face
            needle = self.needle(f'needle_{"speedo" if nm == "speedo" else "tacho"}', r * 0.88)
            piv = M @ Vector((gx, gy, -0.002))
            # rest pose = the zero mark of gaugeTex (7:30 o'clock), sweeping clockwise
            needle.data.transform(M.to_3x3().to_4x4() @ Matrix.Rotation(math.radians(135), 4, 'Z'))
            needle.data.transform(Matrix.Translation(piv))
            self.objs[needle.name] = needle
            self.pivots[needle.name] = (piv, tuple(-nrm), (0, 270), 'needle')
        # small gauges (fuel above, temp below) on one face quad, right of the speedo
        sx = 0.172
        for nm, gy in (('gauge_fuel', 0.026), ('gauge_temp', -0.026)):
            sface = quad(nm, (0, 0, 0), (1, 0, 0), (0, 1, 0), 0.052, 0.052, 'emissive_gauge')
            sface.data.transform(M @ Matrix.Translation((sx, gy, -0.004)))
            self.objs[nm] = sface
        sb = extrude_outline('small_bez', rounded_rect_2d(-0.03, -0.056, 0.03, 0.056, 0.012, 4), -0.003, 0.006,
                             plane='XY')
        bm = bmesh.new()
        bm.from_mesh(sb.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.9], context='FACES')
        bm.to_mesh(sb.data)
        bm.free()
        sb.data.transform(M @ Matrix.Translation((sx, 0.0, 0.0)))
        assign_mat(sb, 'plastic_dash')
        parts.append(sb)
        for nm, gy in (('needle_fuel', 0.026), ('needle_temp', -0.026)):
            nd = self.needle(nm, 0.021, w=0.0022)
            piv = M @ Vector((sx, gy, -0.002))
            # rest pose = E / C mark of gaugeTex (left, slightly below centre), sweeping clockwise
            nd.data.transform(M.to_3x3().to_4x4() @ Matrix.Rotation(math.radians(126), 4, 'Z'))
            nd.data.transform(Matrix.Translation(piv))
            self.objs[nm] = nd
            self.pivots[nm] = (piv, tuple(-nrm), (0, 90), 'needle')
        # trip reset and dimmer stubs under the dials
        for x in (-0.005, 0.146):
            st = lathe('stub', [(0.0042, 0.0), (0.0042, 0.009), (0.0052, 0.010), (0.0052, 0.016), (0.0042, 0.0175), (0.0, 0.018)], segments=12, mat=mat('plastic_black'))
            st.data.transform(M @ Matrix.Translation((x, -0.057, -0.007)))
            parts.append(st)
        cl = join(parts, name='cluster')
        self.objs['cluster'] = cl
        # clear cover
        verts = []
        for i in range(9):
            for j in range(4):
                x = lerp(-0.205, 0.205, i / 8)
                y = lerp(-0.068, 0.068, j / 3)
                verts.append(tuple(M @ Vector((x, y, 0.013 + 0.006 * (1 - (x / 0.205) ** 2)))))
        cg = new_mesh_obj('cluster_glass', verts, grid_faces(9, 4), smooth=True)
        orient(cg, nrm)
        assign_mat(cg, 'glass')
        planar_uv(cg, right, up)
        self.objs['cluster_glass'] = cg

    def needle(self, name, length, w=0.0032):
        tail = 0.012
        verts = [(-w / 2, -tail, 0.0), (w / 2, -tail, 0.0), (w * 0.18, length, 0.0), (-w * 0.18, length, 0.0),
                 (-w / 2, -tail, 0.0012), (w / 2, -tail, 0.0012), (w * 0.18, length, 0.0012), (-w * 0.18, length, 0.0012)]
        faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
        nd = new_mesh_obj(name + '_b', verts, faces, smooth=False)
        recalc_normals(nd)
        assign_mat(nd, 'emissive_meter')
        hub = lathe(name + '_hub', [(0.0, 0.0), (0.0065, 0.0), (0.0065, 0.003), (0.004, 0.0045), (0.0, 0.0048)],
                    segments=16, mat=mat('plastic_black'))
        return join([nd, hub], name=name)

    # ---------------------------------------------------------------------------------
    def centre_stack(self):
        parts = []
        up = (0, -1, 0)
        lay = lambda k: (lambda u, v, h: self.F_face(u, v, h + k))
        # face plate clipped into the fascia, a groove running round it
        parts.append(cut(plate('stackplate', (-0.1055, 0.1055, 0.574, 0.7985), 0.010, self.F_face,
                           round_edge(0.0036, 0.004) + [(0.0085, 0.0036), (0.0098, 0.0024), (0.0112, 0.0036)], up, nu=6, nv=8, material='plastic_dash'),
                         (-0.0745, 0.0545, 0.585, 0.627), 0, 2))
        for x in (-0.062, 0.062):
            parts.append(self.vent('vent_c', (x, self.dash_y(x, 0.842) - 0.001, 0.842), 0.100, 0.054))
        # hazard switch between the vents
        hz = plate('hazard', (-0.0085, 0.0085, 0.829, 0.855), 0.003, lambda u, v, h: (u, self.dash_y(0.0, v) - h, v), round_edge(0.006, 0.003), up,
                   nu=2, nv=4, relief=lambda u, v, e: -0.0016 * smoothstep(0.835, 0.850, v), material='plastic_black')
        parts.append(hz)
        # radio (1-DIN): sleeve, faceplate, knurled knobs, keys, cassette door
        zr, yr = 0.740, 0.5572
        Fr = lambda u, v, h: (u, yr - h, v)
        parts.append(cut(plate('radio_fp', (-0.092, 0.092, zr - 0.026, zr + 0.026), 0.0045, Fr, [(0, 0), (0.0006, 0.0095), (0.002, 0.0115), (0.0035, 0.012)], up,
                               nu=8, nv=4, back=0.004, material='plastic_black'), (-0.0505, 0.0265, zr - 0.018, zr - 0.004), 0, 2))
        disp = quad('radio_display', (-0.012, yr - 0.0125, zr + 0.009), (1, 0, 0), (0, 0, 1), 0.07, 0.018, 'emissive_gauge')
        orient(disp, np.array([0, -1, 0]))
        self.objs['radio_display'] = disp
        parts.append(recess('disprim', (-0.0485, 0.0245, zr - 0.0015, zr + 0.0195), 0.003, lambda u, v, h: Fr(u, v, h + 0.012),
                            [(-0.0025, 0.0), (-0.002, 0.0014), (0.0, 0.0014), (0.0010, 0.0002)], up, seg=3, material='plastic_dash'))
        # (the rim's floor would hide the display)
        bm = bmesh.new()
        bm.from_mesh(parts[-1].data)
        bmesh.ops.delete(bm, geom=[max(bm.faces, key=lambda f: f.calc_area())], context='FACES')
        bm.to_mesh(parts[-1].data)
        bm.free()
        parts.append(recess('cass', (-0.050, 0.026, zr - 0.0175, zr - 0.0045), 0.002, lambda u, v, h: Fr(u, v, h + 0.012),
                            [(-0.001, 0.0), (-0.0006, 0.0008), (0.0, 0.0002), (0.0008, -0.004)], up, seg=2, material='plastic_black'))
        for x in (-0.0675, 0.0675):
            nk = 28
            C = [(x, yr - 0.012 - d, zr - 0.002) for d in (0.0, 0.0012, 0.0135, 0.0152, 0.0158)]
            sec = []
            for rr, kn in ((0.0122, 0), (0.0112, 0.035), (0.0104, 0.035), (0.0094, 0), (0.0070, 0)):
                sec.append([(rr * (1 - kn * (k % 2)) * math.cos(2 * math.pi * k / nk), rr * (1 - kn * (k % 2)) * math.sin(2 * math.pi * k / nk)) for k in range(nk)])
            parts.append(loft('knob', C, [(1, 0, 0)] * 5, [(0, 0, 1)] * 5, sec, material='plastic_black', sharp=50))
            parts.append(box('mark', (0.0012, 0.0008, 0.0060), center=(x, yr - 0.0280, zr + 0.0035), mat=mat('chrome')))
        self.anchor['radioKnob'] = (-0.0675, yr - 0.03, zr - 0.002)
        for k in range(6):
            parts.append(plate('key', (-0.0495 + k * 0.0127, -0.0383 + k * 0.0127, zr - 0.0240, zr - 0.0185), 0.0012, lambda u, v, h: Fr(u, v, h + 0.012),
                               round_edge(0.0032, 0.0012), up, nu=2, nv=2, material='plastic_dash'))
        # heater panel: three recessed slots with finger sliders
        zh = 0.672
        heat = plate('heater', (-0.090, 0.090, zh - 0.022, zh + 0.022), 0.005, lay(0.0036), round_edge(0.0045, 0.0035), up, nu=6, nv=3, material='plastic_black')
        parts.append(heat)
        for x, p in ((-0.055, 0.008), (0.0, -0.011), (0.055, 0.013)):
            cut(heat, (x - 0.023, x + 0.023, zh - 0.008, zh - 0.002), 0, 2)
            parts.append(recess('hslot', (x - 0.0225, x + 0.0225, zh - 0.0075, zh - 0.0025), 0.0024, lay(0.0081), [(-0.0012, 0.0), (-0.0008, 0.0008), (0.0, 0.0), (0.0004, -0.0042)], up,
                                seg=3, material='plastic_dash'))
            parts.append(plate('hknob', (x + p - 0.0065, x + p + 0.0065, zh - 0.0135, zh + 0.0035), 0.002, lay(0.0085), round_edge(0.0105, 0.0032), up, nu=2, nv=5,
                               back=0.001, relief=lambda u, v, e, zh=zh: -0.004 * math.exp(-((v - zh + 0.005) / 0.0035) ** 2), material='plastic_dash'))
        # ashtray drawer with a bright lip, lighter knob beside it
        za = 0.606
        parts.append(recess('ashgap', (-0.074, 0.054, za - 0.0205, za + 0.0205), 0.005, lay(0.0036), [(-0.0015, -0.0002), (-0.001, 0.0010), (0.0, 0.0006), (0.0006, -0.0032)], up, seg=3,
                            material='plastic_black'))
        parts.append(plate('ashtray', (-0.0722, 0.0522, za - 0.0187, za + 0.0187), 0.0042, lay(0.0010), round_edge(0.0065, 0.004), up, nu=6, nv=5, back=0.004,
                           relief=lambda u, v, e: -0.0045 * math.exp(-(((v - 0.6135) / 0.0045) ** 2)) * smoothstep(0.050, 0.043, abs(u + 0.010)), material='plastic_low'))
        parts.append(plate('ashlip', (-0.052, 0.032, 0.6165, 0.6205), 0.0018, lay(0.0072), round_edge(0.0022, 0.0015), up, nu=4, nv=2, material='chrome'))
        q = Vector((0, 0, 1)).rotation_difference(Vector((0, -1, 0.02)))
        for pr, m in (([(0.0140, -0.001), (0.0140, 0.0016), (0.0122, 0.0026), (0.0108, 0.0018), (0.0106, -0.002)], 'chrome'),
                      ([(0.0100, -0.002), (0.0100, 0.0075), (0.0090, 0.0098), (0.0062, 0.0088), (0.0, 0.0080)], 'plastic_black')):
            k = lathe('lighter', pr, segments=20, mat=mat(m))
            k.data.transform(Matrix.Translation(Vector(self.F_face(0.0785, za, 0.0036))) @ q.to_matrix().to_4x4())
            parts.append(k)
        self.objs['centre_stack'] = join(parts, name='centre_stack')

    # ---------------------------------------------------------------------------------
    def steering(self):
        """Column: two-piece shroud with its parting groove, stalks, ignition. (The wheel: taxi_cabin.py.)"""
        Wc = np.array([0.372, 0.262, 0.822])
        col = np.array([0.0, 0.949, -0.316])     # toward the dash
        col /= np.linalg.norm(col)
        z_ax = -col                               # toward the driver
        x_ax = np.array([1.0, 0, 0])
        y_ax = np.cross(z_ax, x_ax)
        self.wheel_frame = (Wc, x_ax, y_ax, z_ax)
        self.pivots['steering_wheel'] = (Vector(Wc), tuple(z_ax), (-540, 540), 'spin')
        self.anchor['steeringWheel'] = tuple(Wc)
        self.anchor['hornPad'] = tuple(Wc + z_ax * 0.014)
        an = [0.0, 2.0, 5.0] + list(np.linspace(16, 164, 13)) + [175.0, 178.0, 180.0, 182.0, 185.0] + list(np.linspace(196, 344, 13)) + [355.0, 358.0]
        C, sec = [], []
        for d, k, a, bu, bd in ((0.066, 0.62, .046, .037, .040), (0.0632, 0.84, .046, .037, .040), (0.0632, 0.93, .046, .037, .040), (0.066, 1.0, .046, .037, .040),
                                (0.095, 1.0, .048, .0385, .043), (0.14, 1.0, .050, .040, .047), (0.19, 1.0, .051, .041, .051), (0.24, 1.0, .052, .042, .055),
                                (0.29, 1.0, .053, .043, .058), (0.345, 1.0, .054, .044, .060)):
            s = []
            for t in an:
                r = math.radians(t)
                c, q = math.cos(r), math.sin(r)
                p = 2 / 3.0
                x = a * math.copysign(abs(c) ** p, c)
                y = (bu if q >= 0 else bd) * math.copysign(abs(q) ** p, q)
                g = 0.955 if t in (0.0, 180.0) else 1.0                 # parting groove between the halves
                s.append((x * k * g, y * k + 0.002))
            C.append(Wc + col * d)
            sec.append(s)
        sh = loft('shroud', C, [x_ax] * len(C), [y_ax] * len(C), sec, material='plastic_dash', sharp=50)
        parts = [sh]
        for sx in (-1, 1):
            p = Wc + col * 0.16 + x_ax * sx * 0.030 - y_ax * 0.0445
            parts.append(screw(tuple(p), tuple(-y_ax), 0.0036))
        for nm, sx, tip in (('headlightStalk', 1, np.array([0.585, 0.335, 0.800])),
                            ('wiperStalk', -1, np.array([0.165, 0.335, 0.800]))):
            base = Wc + col * 0.11 + np.array([sx * 0.044, 0, -0.005])
            d = tip - base
            L = np.linalg.norm(d)
            d /= L
            n1 = y_ax - d * np.dot(y_ax, d)
            n1 /= np.linalg.norm(n1)
            n2 = np.cross(d, n1)
            # boot, thin shank, ribbed twist collar, flattened blade with a rounded tip: (along, half height, half depth)
            pr = [(0.0, .0125, .0115), (0.006, .0122, .0110), (0.0095, .0098, .0090), (0.011, .0058, .0056), (0.030, .0046, .0046), (0.052, .0047, .0046),
                  (0.0545, .0072, .0062), (0.057, .0078, .0066)]
            for k in range(7):
                q = 0.0585 + 0.0026 * k
                pr += [(q, .0081, .0069), (q + 0.0013, .0074, .0062)]
            pr += [(0.0770, .0079, .0063), (0.0785, .0070, .0055), (0.084, .0078, .0052), (L * 0.86, .0086, .0047), (L * 0.96, .0082, .0045), (L + 0.003, .0064, .0040), (L + 0.007, .0030, .0022)]
            CC = [base + d * q + np.array([0, 0, 0.004]) * math.sin(math.pi * min(q / L, 1)) for q, _, _ in pr]
            parts.append(loft('stalk', CC, [n1] * len(pr), [n2] * len(pr), [superellipse(a, b, 14, 2.5) for _, a, b in pr], material='plastic_black', sharp=42))
            self.anchor[nm] = tuple(tip)
        # ignition: boss on the shroud's flank, bright bezel, turning cylinder (key_slot)
        kpos = Wc + col * 0.20 + np.array([0.058, 0, 0.004])
        boss = lathe('ign_boss', [(0.0225, -0.020), (0.0215, -0.006), (0.0200, -0.0015), (0.0175, 0.0), (0.0, 0.0)], segments=24, axis='X', mat=mat('plastic_dash'))
        boss.data.transform(Matrix.Translation(Vector(kpos)))
        bez = lathe('ign_bezel', [(0.015, 0.0), (0.0158, 0.0026), (0.0142, 0.0048), (0.0118, 0.0044), (0.0108, 0.0015), (0.0, 0.0015)],
                    segments=24, axis='X', mat=mat('chrome'))
        bez.data.transform(Matrix.Translation(Vector(kpos)))
        cyl = lathe('key_slot', [(0.0, 0.0), (0.0102, 0.0), (0.0102, 0.0046), (0.0094, 0.0054), (0.0, 0.0054)], segments=20, axis='X',
                    mat=mat('metal_steel'))
        slit = box('slit', (0.002, 0.0028, 0.012), center=(0.0050, 0.0, 0.0), mat=mat('plastic_black'))
        ks = join([cyl, slit], name='key_slot')
        ks.data.transform(Matrix.Translation(Vector(kpos)))
        self.objs['key_slot'] = ks
        self.pivots['key_slot'] = (Vector(kpos), (1, 0, 0), (0, 90), 'spin')
        self.anchor['keySlot'] = tuple(kpos + np.array([0.012, 0, 0]))
        self.objs['steering_column'] = join(parts + [boss, bez], name='steering_column')

    # ---------------------------------------------------------------------------------
    def meter_and_vacant(self):
        # taxi meter box on the dash top, display facing the cabin
        mx, my = -0.065, 0.672     # clear of the raked windshield
        mz = self.dash_top_z(mx, my)
        T = Matrix.Translation((mx, my, mz + 0.004)) @ Matrix.Rotation(math.radians(-6), 4, 'X')
        case = plate('meter_box', (-0.095, 0.095, -0.045, 0.045), 0.012, lambda u, v, h: tuple(T @ Vector((u, v, h))),
                     [(0.0, 0.0), (0.0004, 0.030), (0.0008, 0.0585), (0.0022, 0.0608), (0.0045, 0.062)], (0, 0, 1), nu=8, nv=4, back=0.0, material='plastic_black')
        ribs = [box('rib', (0.0018, 0.050, 0.0016), center=(0, 0, 0), mat=mat('plastic_black')) for _ in range(9)]
        for k, o in enumerate(ribs):
            o.data.transform(T @ Matrix.Translation((0.038 + k * 0.0055, 0.008, 0.0626)))
        foot = plate('meter_foot', (mx - 0.075, mx + 0.075, my - 0.030, my + 0.030), 0.008, lambda u, v, h: (u, v, mz + h - 0.001), round_edge(0.0065, 0.003), (0, 0, 1),
                     nu=4, nv=2, material='plastic_black')
        btns = [plate('mbtn', (-0.056 + k * 0.026, -0.036 + k * 0.026, -0.022, -0.010), 0.002, lambda u, v, h: tuple(T @ Vector((u, v, 0.062 + h))),
                      round_edge(0.0042, 0.002), (0, 0, 1), nu=2, nv=2, material='plastic_dash') for k in range(3)]
        yf = my - 0.0445
        win = recess('meter_win', (mx - 0.070, mx + 0.070, mz + 0.018, mz + 0.054), 0.004, lambda u, v, h: (u, yf - 0.0025 - h + 0.105 * (v - mz - 0.036), v),
                     [(-0.0035, -0.004), (-0.003, 0.0014), (-0.0006, 0.0022), (0.0006, 0.0008), (0.0012, -0.0008)], (0, -1, 0), seg=3, material='plastic_dash')
        c = np.array([mx, my - 0.0485, mz + 0.036])
        disp = quad('meter_display', c, (1, 0, 0), (0, math.sin(math.radians(6)), math.cos(math.radians(6))),
                    0.125, 0.026, 'emissive_meter')
        orient(disp, np.array([0, -1, 0]))
        self.objs['meter_display'] = disp
        self.objs['meter_box'] = join([case, foot, win] + btns + ribs, name='meter_box')
        self.anchor['meter'] = (mx, my - 0.05, mz + 0.036)
        # vacant lamp: small red sign standing on the dash near the passenger-side windshield corner
        vx, vy = -0.470, 0.662     # rear edge of the dash top, where the glass leaves room
        vz = self.dash_top_z(vx, vy)
        frame = extrude_outline('vac_frame', rounded_rect_2d(-0.082, -0.038, 0.082, 0.038, 0.006, 3), -0.012, 0.012,
                                plane='XZ')
        add_bevel(frame, 0.002, 2, angle=30)
        apply_modifiers(frame)
        frame.data.transform(Matrix.Translation((vx, vy, vz + 0.048)))
        stand = box('vac_stand', (0.05, 0.05, 0.012), center=(vx, vy, vz + 0.006), bevel_w=0.003)
        vf = join([frame, stand], name='vacant_frame')
        assign_mat(vf, 'plastic_black')
        self.objs['vacant_frame'] = vf
        fr = quad('vacant_front', (vx, vy + 0.0125, vz + 0.048), (-1, 0, 0), (0, 0, 1), 0.14, 0.065, 'emissive_meter')
        orient(fr, np.array([0, 1, 0]))
        bk = quad('vacant_back', (vx, vy - 0.0125, vz + 0.048), (1, 0, 0), (0, 0, 1), 0.14, 0.065, 'emissive_meter')
        orient(bk, np.array([0, -1, 0]))
        self.objs['vacant_lamp'] = join([fr, bk], name='vacant_lamp')

    @staticmethod
    def _bead_proto():
        verts = []
        # dome bead (the lower half sits in the cover's cord mesh and is never seen)
        segs = 7
        r = 0.0115
        rings_z = [(-0.80, 0.60), (0.22, 0.975)]
        for zf, rf in rings_z:
            for j in range(segs):
                th = 2 * math.pi * (j + 0.5 * (zf > 0.0)) / segs
                verts.append((r * rf * math.cos(th), r * rf * math.sin(th), r * zf))
        verts.append((0, 0, r))
        faces = []
        for j in range(segs):
            b = (j + 1) % segs
            faces.append((j, b, b + segs, j + segs))
            faces.append((segs + j, segs + b, 2 * segs))
        ob = new_mesh_obj('bead', verts, faces, smooth=True)
        recalc_normals(ob)
        return ob

    # ---------------------------------------------------------------------------------
    def door_cards(self):
        for side in (1, -1):
            for door in 'fr':
                self.door_card(side, door)

    def door_card(self, side, door):
        s = 'r' if side > 0 else 'l'
        nm = f'doorcard_{door}{s}'
        front = door == 'f'
        yf, yr = (0.79, -0.165) if front else (-0.228, -1.02)
        ztop = 0.855
        ref = (-side, 0, 0)

        def yrear(z):
            # the rear door is cut by the wheel arch: its edge follows the arch, row by row
            if front:
                return yr
            dz = z - tb.AXLE_Z - 0.02
            return max(yr, min(-0.787, tb.AXR + math.sqrt(max(0.40 ** 2 - dz * dz, 0))))

        def xb(y, z):
            e = min(y - yrear(z), yf - y, z - 0.275)
            return 0.678 + 0.012 * (1 - smoothstep(0.0, 0.022, e)) - 0.004 * math.sin(math.pi * min(max((z - 0.29) / 0.52, 0), 1))

        def F(y, z, h):
            return (side * (xb(y, z) - h), y, z)
        lay = lambda k: (lambda u, v, h: F(u, v, h + k))
        parts = []
        # board: pressed panel, a style groove low down, closed back to the door shell
        rows = [0.275, 0.281, 0.290, 0.302, 0.311, 0.3135, 0.316, 0.3185, 0.321, 0.36, 0.41, 0.46, 0.52, 0.58, 0.64, 0.70, 0.76, 0.812]
        ny, verts = 24, []
        for i in range(ny + 1):
            for z in rows:
                w = i / ny
                w = w + 0.022 * math.sin(2 * math.pi * w) * -1            # a little denser at both ends
                y = lerp(yrear(z), yf, min(max(w, 0), 1))
                verts.append(F(y, z, -0.003 * math.exp(-((z - 0.316) / 0.0022) ** 2)))
        card = new_mesh_obj(nm, verts, grid_faces(ny + 1, len(rows)), smooth=True)
        orient(card, ref)
        bm = bmesh.new()
        bm.from_mesh(card.data)
        ret = bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if e.is_boundary])
        for v in [g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]:
            v.co.x = side * 0.765
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(card.data)
        bm.free()
        orient(card, ref)
        set_sharp_by_angle(card, 60)
        parts.append(assign_mat(card, 'plastic_low'))
        # padded sill roll and the bare metal ledge the glass slides past
        a, b = yrear(0.83) + 0.001, yf - 0.001
        C, sec = [], []
        for d, k in ((0.0, 0.0), (0.0015, 0.5), (0.006, 0.85), (0.014, 1.0)):
            C.append((a + d, k))
        C += [(y, 1.0) for y in np.linspace(a + 0.05, b - 0.05, 7)] + [(b - d, k) for d, k in ((0.014, 1.0), (0.006, 0.85), (0.0015, 0.5), (0.0, 0.0))]
        roll = [(-0.002, 0.8045), (0.0045, 0.8055), (0.0125, 0.8125), (0.0168, 0.8240), (0.0160, 0.8370), (0.0105, 0.8475), (0.0010, 0.8535), (-0.012, ztop), (-0.020, ztop - 0.0008)]
        verts = [(side * (0.676 - (h * k if h > 0 else h)), y, z if h <= 0 else lerp(0.826, z, 0.4 + 0.6 * k)) for y, k in C for h, z in roll]
        rl = new_mesh_obj('sill', verts, grid_faces(len(C), len(roll)), smooth=True)
        orient(rl, ref)
        parts.append(assign_mat(rl, 'plastic_dash'))
        led = [(0.6945, ztop - 0.003), (0.6950, ztop + 0.0012), (0.6985, ztop + 0.0022), (0.7220, ztop + 0.0022), (0.7265, ztop - 0.0005), (0.7270, ztop - 0.006),
               (0.7400, ztop - 0.006), (0.765, ztop - 0.004)]
        ys = np.linspace(a, b, 7)
        ld = new_mesh_obj('ledge', [(side * x, y, z) for y in ys for x, z in led], grid_faces(len(ys), len(led)), smooth=True)
        orient(ld, (0, 0, 1))
        set_sharp_by_angle(ld, 40)
        parts.append(assign_mat(ld, 'metal_steel'))
        wipe = sweep('wipe', np.array([(side * 0.7255, y, ztop + 0.0035) for y in ys]), [(0.0, -0.003), (0.0045, -0.0012), (0.0045, 0.0012), (0.0, 0.003), (-0.006, 0.003), (-0.006, -0.003)],
                     normals=np.tile(np.array([0, 0, 1.0]), (7, 1)), cap=True)
        parts.append(assign_mat(wipe, 'rubber'))
        # sewn vinyl insert: tuck-and-roll channels, loose and wavy with age, piped all round
        iy0, iy1 = (-0.135, 0.590) if front else (-0.985, -0.415)
        bx = (iy0, iy1, 0.6725, 0.7995)
        sd = 3.0 * side + (0 if front else 5.7)

        def pleat(u, v, e):
            k = smoothstep(0.010, 0.024, e)
            t = ((u + 5) / 0.0485) % 1.0
            d = min(t, 1 - t) * 0.0485
            p = 0.0062 * (1 - math.exp(-(d / 0.0075) ** 1.3)) - 0.0040
            p += 0.0026 * noise.noise(Vector((u * 13, v * 17, sd))) + 0.0016 * noise.noise(Vector((u * 31, v * 12, sd + 4)))
            p -= 0.0022 * smoothstep(0.72, 0.69, v) * noise.noise(Vector((u * 40, sd, 1.0)))       # slumped along the lower seam
            return p * k
        us = [k * 0.0485 - 5 + o for k in range(int((iy0 + 5) / 0.0485), int((iy1 + 5) / 0.0485) + 2) for o in (-0.012, -0.0045, 0.0, 0.0045, 0.012)]
        parts.append(plate('insert', bx, 0.018, F, [(0.0, 0.0), (0.0016, 0.0030), (0.0065, 0.0062), (0.0100, 0.0050), (0.0120, 0.0052), (0.018, 0.0092)], ref,
                           nu=1, nv=6, relief=pleat, us=us, material='vinyl_seat'))
        ring = np.array(rounded_rect_2d(bx[0], bx[2], bx[1], bx[3], 0.018, 5))
        rp = resample(np.vstack([ring, ring[:1]]), 60)[:-1]
        parts.append(assign_mat(sweep('piping', np.array([F(y, z, 0.0012) for y, z in rp]), circle_profile(0.0026, 5), closed_path=True,
                                      normals=np.tile(np.array([-side, 0, 0.0]), (len(rp), 1))), 'vinyl_seat'))
        inner = np.array(rounded_rect_2d(bx[0] + 0.0105, bx[2] + 0.0105, bx[1] - 0.0105, bx[3] - 0.0105, 0.010, 4))
        parts.append(stitches(F, inner, pitch=0.0105, ln=0.0064, closed=True, h=0.0052))
        parts.append(assign_mat(sweep('strip', np.array([F(y, 0.8042, 0.0004) for y in np.linspace(a + 0.012, b - 0.012, 9)]),
                                      [(0.0, -0.0030), (0.0016, -0.0024), (0.0026, 0.0), (0.0016, 0.0024), (0.0, 0.0030)], closed_profile=False,
                                      normals=np.tile(np.array([-side, 0, 0.0]), (9, 1))), 'chrome'))
        # armrest: one deep moulding with a pull cup let into its top
        ay0, ay1 = (-0.105, 0.470) if front else (-0.945, -0.440)
        cu0, cu1 = (0.265, 0.425) if front else (-0.640, -0.490)
        top = [(-0.004, 0.6690), (0.007, 0.6688), (0.0115, 0.6684), (0.0140, 0.6680), (0.0270, 0.6672), (0.0400, 0.6668), (0.0425, 0.6664), (0.0480, 0.6652), (0.0545, 0.6610),
               (0.0578, 0.6530), (0.0570, 0.6420), (0.0500, 0.6250), (0.0370, 0.6070), (0.0200, 0.5900), (0.0060, 0.5790), (-0.004, 0.5750)]
        ys = [ay0 + d for d in (0, 0.0012, 0.005, 0.012, 0.024)] + list(np.linspace(ay0 + 0.06, cu0 - 0.02, 5)) + \
            [cu0, cu0 + 0.002, cu0 + 0.005, cu0 + 0.012] + list(np.linspace(cu0 + 0.035, cu1 - 0.035, 3)) + [cu1 - 0.012, cu1 - 0.005, cu1 - 0.002, cu1] + \
            [ay1 - d for d in (0.024, 0.012, 0.005, 0.0012, 0)]
        verts = []
        for y in ys:
            d = min(y - ay0, ay1 - y)
            k = math.sqrt(max(0.0, 1 - (1 - min(d / 0.024, 1)) ** 2))
            tp = 1.0 - 0.10 * smoothstep(ay0 + 0.15, ay1, y)
            cup = smoothstep(cu0, cu0 + 0.005, y) * (1 - smoothstep(cu1 - 0.005, cu1, y))
            for j, (h, z) in enumerate(top):
                zz = 0.622 + (z - 0.622) * (0.72 + 0.28 * k)
                if j in (3, 4, 5):
                    zz -= 0.026 * cup
                if 4 <= j <= 8:
                    zz -= 0.0022 * math.exp(-((y - lerp(ay0, cu0, 0.45)) / 0.09) ** 2)          # an elbow's hollow
                verts.append(F(y, zz, h * tp * k if h > 0 else h))
        arm = new_mesh_obj('armrest', verts, grid_faces(len(ys), len(top)), smooth=True)
        orient(arm, ref)
        set_sharp_by_angle(arm, 62)
        parts.append(assign_mat(arm, 'plastic_dash'))
        for y in (ay0 + 0.05, ay1 - 0.06):
            parts.append(screw(F(y, 0.5925, 0.0225), (-side * 0.75, 0, -0.66), 0.0040))
        # inner handle: escutcheon, scooped cup, chromed lever
        hy, hz = yf - 0.09, 0.762
        esc = plate('escut', (hy - 0.066, hy + 0.066, hz - 0.029, hz + 0.0265), 0.012, F, round_edge(0.0050, 0.005), ref, nu=6, nv=4, material='plastic_dash')
        hole = (hy - 0.056, hy + 0.056, hz - 0.020, hz + 0.019)
        parts.append(cut(esc, hole, 1, 2))
        cut(card, hole, 1, 2, lambda c: abs(c.x) < 0.70)
        parts.append(recess('hcup', (hy - 0.055, hy + 0.055, hz - 0.019, hz + 0.018), 0.012, lay(0.0050), [(-0.0055, -0.0002), (-0.005, 0.0010), (-0.0012, 0.0014), (0.0004, 0.0), (0.0030, -0.0110), (0.0085, -0.0165)],
                            ref, seg=5, material='plastic_black'))
        pr = [(0.046, -0.004, .0062, .0030), (0.040, 0.002, .0072, .0036), (0.026, 0.0045, .0078, .0036), (0.006, 0.0062, .0082, .0032), (-0.018, 0.0080, .0088, .0030),
              (-0.036, 0.0105, .0090, .0028), (-0.045, 0.0140, .0078, .0026), (-0.048, 0.0160, .0048, .0018)]
        out = np.array(ref, float)
        parts.append(loft('hlever', [np.array(F(hy + u, hz - 0.0005, 0.0045 + h)) for u, h, _, _ in pr], [(0, 0, 1)] * len(pr), [out] * len(pr),
                          [superellipse(p, q, 12, 3.0) for _, _, p, q in pr], material='chrome', sharp=40))
        parts.append(screw(F(hy + 0.0595, hz - 0.001, 0.0052), ref, 0.0032))
        # lock pull on the sill at the rear, in a rubber grommet
        ly = yr + 0.07
        pin = lathe('pin', [(0.0066, -0.002), (0.0062, 0.0030), (0.0038, 0.0036), (0.0034, 0.028), (0.0052, 0.0325), (0.0062, 0.0365), (0.0056, 0.0395), (0.0064, 0.0435), (0.0060, 0.0490),
                            (0.0042, 0.0512), (0.0, 0.0518)], segments=12, mat=mat('plastic_black'))
        pin.data.transform(Matrix.Translation((side * 0.668, ly, ztop - 0.005)))
        parts.append(pin)
        if front:
            # speaker: pressed ring, ribbed cone grille over a dark cone
            sy, sz = yf - 0.13, 0.50
            Ms = frame_matrix(F(sy, sz, 0.0), (0, 1.0, 0), (0, 0, 1.0), ref)
            sp = [lathe('spk', [(0.0675, -0.003), (0.0670, 0.0030), (0.0645, 0.0058), (0.0610, 0.0056), (0.0590, 0.0030)], segments=36, mat=mat('plastic_black')),
                  lathe('cone', [(0.0600, 0.0010), (0.0, 0.0010)], segments=18, mat=mat('plastic_black'))]
            for k in range(7):
                rr = 0.0535 - 0.0072 * k
                hgt = 0.0052 + 0.0030 * (1 - (rr / 0.06) ** 2)
                sp.append(lathe('rib', [(rr + 0.0017, hgt - 0.0024), (rr + 0.0012, hgt), (rr - 0.0012, hgt), (rr - 0.0017, hgt - 0.0024)], segments=max(12, 30 - 3 * k), mat=mat('plastic_black')))
            for k in range(6):
                sp.append(box('bar', (0.056, 0.0020, 0.0016), center=(0.030, 0, 0.0050), mat=mat('plastic_black')))
                sp[-1].data.transform(Matrix.Rotation(math.radians(30 + 60 * k), 4, 'Z'))
            for o in sp:
                o.data.transform(Ms)
                parts.append(o)
            # map pocket, sagged open by years of road maps and receipts
            py0, py1 = yr + 0.055, 0.44
            sec = [(-0.003, 0.3270), (0.008, 0.3262), (0.0165, 0.3325), (0.0235, 0.350), (0.0275, 0.385), (0.0290, 0.4120), (0.0302, 0.4200), (0.0294, 0.4252), (0.0268, 0.4248), (0.0252, 0.4180),
                   (0.0225, 0.380), (0.0050, 0.345)]
            ys = [py0 + d for d in (0, 0.0015, 0.007, 0.018)] + list(np.linspace(py0 + 0.06, py1 - 0.06, 8)) + [py1 - d for d in (0.018, 0.007, 0.0015, 0)]
            verts = []
            for y in ys:
                d = min(y - py0, py1 - y)
                k = math.sqrt(max(0.0, 1 - (1 - min(d / 0.018, 1)) ** 2))
                bulge = 0.012 * math.sin(math.pi * (y - py0) / (py1 - py0)) * (1 + 0.35 * math.sin(y * 21))
                for h, z in sec:
                    t = smoothstep(0.34, 0.42, z)
                    verts.append(F(y, z - 0.004 * t * k * math.sin(math.pi * (y - py0) / (py1 - py0)), (h + bulge * t) * k if h > 0 else h))
            pk = new_mesh_obj('pocket', verts, grid_faces(len(ys), len(sec)), smooth=True)
            orient(pk, ref)
            parts.append(assign_mat(pk, 'plastic_low'))
        for y, z in ((yf - 0.022, 0.62), (yf - 0.022, 0.33), (yrear(0.60) + 0.022, 0.62), (yrear(0.33) + 0.022, 0.345)):
            parts.append(screw(F(y, z, 0.0004), ref, 0.0046))
        self.objs[nm] = join(parts, name=nm)
        # window winder (pivot node): splined boss, cranked arm, loose knob on its pin
        cy, cz = (yf - 0.30, 0.520) if front else (yf - 0.22, 0.520)
        cx = side * (xb(cy, cz) - 0.001)
        hub = lathe('crank_hub', [(0.0235, 0.0), (0.0230, 0.0022), (0.0160, 0.0034), (0.0135, 0.0105), (0.0118, 0.0148), (0.0060, 0.0162), (0.0, 0.0163)], segments=20, axis='X', mat=mat('chrome'))
        pr = [(0.004, 0.0105, .0100, .0036), (-0.010, 0.0112, .0092, .0034), (-0.026, 0.0140, .0074, .0030), (-0.040, 0.0190, .0066, .0028), (-0.054, 0.0218, .0068, .0027), (-0.066, 0.0225, .0080, .0027),
              (-0.074, 0.0225, .0066, .0023), (-0.0775, 0.0225, .0030, .0014)]
        arm = loft('crank_arm', [(h, u, 0.0) for u, h, _, _ in pr], [(0, 0, 1)] * len(pr), [(1, 0, 0)] * len(pr), [superellipse(p, q, 12, 2.8) for _, _, p, q in pr], material='chrome', sharp=40)
        knob = lathe('crank_knob', [(0.0055, 0.0), (0.0058, 0.0022), (0.0088, 0.0036), (0.0098, 0.0085), (0.0094, 0.0170), (0.0102, 0.0235), (0.0092, 0.0280), (0.0050, 0.0300), (0.0, 0.0303)], segments=14, axis='X',
                     mat=mat('plastic_black'))
        knob.data.transform(Matrix.Translation((0.0245, -0.068, 0.0)))
        ck = join([hub, arm, knob], name=f'window_crank_{door}{s}')
        if side > 0:
            ck.data.transform(Matrix.Diagonal((-1, 1, 1, 1)))
            ck.data.flip_normals()
        ck.data.transform(Matrix.Translation((cx, cy, cz)))
        self.objs[ck.name] = ck
        self.pivots[ck.name] = (Vector((cx, cy, cz)), (-side, 0, 0), (0, 3600), 'spin')
        if front:
            self.anchor['windowCrankF' + s.upper()] = (cx - side * 0.04, cy - 0.068, cz)

    # ---------------------------------------------------------------------------------
    SEAMS = (-0.165, -0.455, -0.745)

    def roof_z(self, x, y):
        """The cloth: sewn to three bows across the roof, hanging loose between them, one corner let go."""
        z = tb.T_roof(x, y) - 0.020
        z -= 0.026 * smoothstep(0.50, 0.62, abs(x))
        z -= 0.022 * max(0.35 * smoothstep(-0.02 - tb.HDR_BACK, 0.045 - tb.HDR_BACK, y), smoothstep(-0.86, -0.935, y))
        z -= 0.045 * math.exp(-(((x + 0.46) / 0.13) ** 2 + ((y + 0.82) / 0.13) ** 2))
        knots = [0.045 - tb.HDR_BACK] + list(self.SEAMS) + [-0.935]
        for a, b in zip(knots[:-1], knots[1:]):
            if b <= y <= a:
                t = (y - b) / (a - b)
                belly = math.sin(math.pi * t) ** 0.7 * smoothstep(0.60, 0.45, abs(x))
                z -= belly * (0.0055 + 0.004 * noise.noise(Vector((x * 4, y * 5, 3.0))))
                d = min(y - b, a - y)
                z -= 0.0022 * math.exp(-d / 0.035) * noise.noise(Vector((x * 34, (y - b) * 6, 9.0))) * smoothstep(0, 0.004, d)      # puckers
        h = self.E.skin.ray_cast(Vector((x, y, 1.12)), Vector((0, 0, 1)))     # always under the lined sheet metal
        return min(z, h[0].z - 0.004) if h[0] is not None else z

    def cabin_trim(self):
        ys = [-0.935, 0.045 - tb.HDR_BACK]
        for s in self.SEAMS:
            ys += [s - 0.018, s - 0.005, s, s + 0.005, s + 0.018]
        ys = sorted(ys + [-0.90, -0.86, -0.82, -0.785, -0.70, -0.65, -0.60, -0.55, -0.50, -0.41, -0.36, -0.31, -0.26, -0.21, -0.12, -0.08])
        xs = np.linspace(-0.62, 0.62, 31)
        hl = new_mesh_obj('headliner', [(x, y, self.roof_z(x, y)) for x in xs for y in ys], grid_faces(len(xs), len(ys)), smooth=True)
        orient(hl, np.array([0, 0, -1]))
        assign_mat(hl, 'fabric_headliner')
        cords = []
        dn = np.array([0, 0, -1.0])
        for s in self.SEAMS:
            p = np.array([(x, s, self.roof_z(x, s) - 0.0004) for x in np.linspace(-0.60, 0.60, 34)])
            cords.append(sweep('cord', p, [(-0.001, -0.0030), (0.0016, -0.0018), (0.0022, 0.0), (0.0016, 0.0018), (-0.001, 0.0030)], closed_profile=False, normals=np.tile(dn, (34, 1))))
            orient(cords[-1], dn)
        for o in cords:
            assign_mat(o, 'fabric_headliner')
        self.objs['headliner'] = join([hl] + cords, name='headliner')
        # dome light
        dz = tb.T_roof(0, -0.25) - 0.028
        Fd = lambda k: (lambda u, v, h: (u, v, dz + 0.002 - k - h))
        dl = plate('dome_light', (-0.060, 0.060, -0.293, -0.207), 0.010, Fd(0.004), [(0.0, 0.0), (0.0006, 0.006), (0.003, 0.0088), (0.008, 0.0100)], (0, 0, -1), nu=16, nv=2, back=0.0,
                   relief=lambda u, v, e: 0.0009 * math.sin(u * 2 * math.pi / 0.0095) * smoothstep(0.004, 0.010, e), material='emissive_gauge')
        planar_uv(dl, (1, 0, 0), (0, 1, 0))
        base = plate('dome_base', (-0.077, 0.077, -0.311, -0.189), 0.016, Fd(0.0), round_edge(0.0075, 0.006), (0, 0, -1), nu=6, nv=4, material='plastic_trim')
        sw = plate('dome_switch', (0.0625, 0.0725, -0.262, -0.238), 0.003, Fd(0.0072), round_edge(0.0035, 0.002), (0, 0, -1), nu=2, nv=4,
                   relief=lambda u, v, e: 0.0020 * smoothstep(-0.246, -0.240, v), material='plastic_black')
        # lens = contract node 'dome_light' (the game skins it with the emissive dome material)
        self.objs['dome_light'] = dl
        self.objs['dome_base'] = join([base, sw], name='dome_base')
        self.anchor['cabinLight'] = (0.0, -0.25, dz - 0.014)
        # grab handles over the passengers' doors: hinged ends with caps, a rubbed soft grip between
        grips = []
        for side, y0 in ((-1, -0.085), (-1, -0.790), (1, -0.790)):
            pts = []
            for y in (y0 - 0.088, y0 + 0.088):
                h = self.E.skin.ray_cast(Vector((side * 0.30, y, 1.225)), Vector((side, 0, 0.16)).normalized())
                p = np.array(h[0]) if h[0] is not None else np.array([side * 0.60, y, 1.27])
                n = np.array([-side * 0.82, 0, -0.57])
                pts.append(p + n * 0.017)
            n = np.array([-side * 0.82, 0, -0.57])
            a, b = pts
            ax = (b - a) / np.linalg.norm(b - a)
            up = np.cross(n, ax)
            t = np.linspace(0, 1, 15)
            lift = 0.034 * np.sin(np.pi * t) ** 0.45
            C = [a + (b - a) * k + n * (0.004 + q) for k, q in zip(t, lift)]
            T = np.gradient(np.array(C), axis=0)
            W = [np.cross(q / np.linalg.norm(q), up) for q in T]
            sec = [superellipse(lerp(0.0125, 0.0100, math.sin(math.pi * k)), lerp(0.0055, 0.0068, math.sin(math.pi * k)), 12, 2.8) for k in t]
            grips.append(loft('grip', C, [up] * 15, W, sec, material='plastic_trim', sharp=50))
            M = frame_matrix((0, 0, 0), ax, np.cross(n, ax), n)
            for p in pts:
                q = plate('gripfoot', (-0.017, 0.017, -0.0135, 0.0135), 0.006, lambda u, v, h, p=p: tuple(Vector(p) + M.to_3x3() @ Vector((u, v, h - 0.003))), round_edge(0.0095, 0.004), n, nu=3, nv=3,
                          back=0.006, material='plastic_trim')
                grips.append(q)
        self.objs['grab_handles'] = join(grips, name='grab_handles')
        # centre pillars: one tapered moulding each, from the sill to the headliner, over both door frames' edges
        cov = []
        for side in (1, -1):
            C, U, W, sec = [], [], [], []
            for z in np.linspace(0.40, 1.262, 13):
                h = self.E.skin.ray_cast(Vector((side * 0.40, -0.200, z)), Vector((side, 0, 0)))
                hx = min(abs(h[0].x) if h[0] is not None else 0.70, 0.715)
                C.append(np.array([side * hx, -0.200, z]))
            X = np.array([abs(c[0]) for c in C])
            X[1:-1] = (X[:-2] + 2 * X[1:-1] + X[2:]) / 4
            for k, c in enumerate(C):
                c[0] = side * X[k]
                hw = lerp(0.058, 0.046, k / 12)
                U.append((0, 1, 0))
                W.append((-side, 0, 0))
                sec.append([(-hw, -0.012), (-hw, 0.0100), (-hw + 0.0035, 0.0160), (-hw + 0.011, 0.0185), (0.0, 0.0200), (hw - 0.011, 0.0185), (hw - 0.0035, 0.0160), (hw, 0.0100), (hw, -0.012)])
            cov.append(loft('bpillar', C, U, W, sec, cap=False, material='plastic_low', sharp=60))
            orient(cov[-1], (-side, 0, 0))
        self.objs['pillar_covers'] = join(cov, name='pillar_covers')
        # screws and press studs of the pillar trims (taxi_shell.py lines the pillars 13 mm inside the sheet)
        sc = []
        for side in (1, -1):
            for o, d in (((side * 0.40, 0.42, 1.045), (side, 0.10, 0)), ((side * 0.40, 0.14, 1.185), (side, 0.05, 0)),
                         ((side * 0.40, -0.200, 0.930), (side, 0, 0)), ((side * 0.40, -0.200, 1.225), (side, 0, 0))):
                h = self.E.skin.ray_cast(Vector(o), Vector(d).normalized())
                if h[0] is None or abs(h[0].x) > 0.82:
                    continue
                n = Vector(h[1])
                if n.dot(Vector(d)) > 0:
                    n = -n
                sc.append(screw(tuple(h[0] + n * (0.0198 if o[1] == -0.200 else 0.0138)), tuple(n), 0.0050))
        if sc:
            self.objs['pillar_screws'] = join(sc, name='pillar_screws')
        # ribbed sill plates and kick panels
        parts = []
        for side in (1, -1):
            zs = lambda x: 0.3345 - (x - 0.65) * 0.36             # the rocker panel falls outward
            rows = [(0.6300, 0.236), (0.6310, 0.318), (0.6330, 0.3290), (0.6375, 0.3360), (0.6430, zs(0.643))]
            for k in range(5):
                q = 0.646 + 0.0095 * k
                rows += [(q, zs(q)), (q + 0.0012, zs(q) + 0.0018), (q + 0.0042, zs(q) + 0.0008), (q + 0.0054, zs(q + 0.0054))]
            rows += [(0.702, zs(0.702)), (0.706, zs(0.706) - 0.005)]
            yy = np.linspace(-0.70, 0.84, 6)
            o = new_mesh_obj('sill', [(side * x, y, z) for y in yy for x, z in rows], grid_faces(len(yy), len(rows)), smooth=True)
            orient(o, (-side * 0.2, 0, 1))
            set_sharp_by_angle(o, 35)
            parts.append(o)
            for y in (-0.62, -0.30, -0.12, 0.35, 0.78):
                parts.append(screw((side * 0.6395, y, 0.3352), (-side * 0.35, 0, 1), 0.0042))
            k = extrude_outline('kick', [(0.85, 0.26), (0.97, 0.33), (0.97, 0.60), (0.86, 0.62)], side * 0.70,
                                side * 0.715, plane='YZ')
            parts.append(k)
        for o in parts:
            if not o.data.materials:
                assign_mat(o, 'plastic_low')
        self.objs['sill_trims'] = join(parts, name='sill_trims')
        # parcel shelf with speaker grilles
        shelf = extrude_outline('parcel', rounded_rect_2d(-0.66, -1.62, 0.66, -1.36, 0.04, 4), 0.955, 0.968,
                                plane='XY')
        spk = []
        for x in (-0.40, 0.40):
            sp = lathe('pspk', [(0.0, 0.0)] + [(0.006 * k, 0.001 * (k % 2)) for k in range(1, 12)] + [(0.07, 0.0)],
                       segments=32, mat=mat('plastic_black'))
            sp.data.transform(Matrix.Translation((x, -1.50, 0.9685)))
            spk.append(sp)
        sh = join([shelf], name='parcel_shelf')
        assign_mat(sh, 'carpet')
        self.objs['parcel_shelf'] = join([sh] + spk, name='parcel_shelf')

    # ---------------------------------------------------------------------------------
    @staticmethod
    def floor_z(x, y):
        z = 0.238 + 0.115 * (1 - smoothstep(0.10, 0.17, abs(x)))         # tunnel
        return z + 0.27 * smoothstep(0.62, 0.95, y) ** 1.3 + 0.07 * smoothstep(-0.70, -0.82, y)      # toe board, rear seat riser

    def floor_console_pedals(self):
        verts = []
        nx, ny = 30, 40
        for i in range(nx + 1):
            x = lerp(-0.70, 0.70, i / nx)
            for j in range(ny + 1):
                y = lerp(-1.42, 0.96, j / ny)
                under = max(smoothstep(0.012, -0.03, abs(abs(x) - 0.375) - 0.20) * smoothstep(0.012, -0.03, abs(y - c) - d) for c, d in ((0.42, 0.25), (-0.55, 0.15)))
                verts.append((x, y, self.floor_z(x, y) + 0.004 * noise.noise(Vector((x * 6, y * 6, 1.0))) - 0.018 * under))
        fl = new_mesh_obj('floor', verts, grid_faces(nx + 1, ny + 1), smooth=True)
        orient(fl, np.array([0, 0, 1]))
        assign_mat(fl, 'carpet')
        # rubber mats: raised rim, ribs across, a little out of place and curled at the corners
        mats_ = []
        for cx, cy, w, d, rot, ribs in ((0.37, 0.42, 0.42, 0.50, 0.02, 14), (-0.37, 0.42, 0.42, 0.50, -0.035, 14), (0.38, -0.55, 0.40, 0.30, 0.03, 0),
                                        (-0.38, -0.55, 0.40, 0.30, -0.02, 0)):
            c, s = math.cos(rot), math.sin(rot)

            def Fm(u, v, h, cx=cx, cy=cy, c=c, s=s, w=w, d=d):
                x, y = cx + u * c - v * s, cy + u * s + v * c
                curl = 0.010 * smoothstep(0.75, 1.0, abs(u) / (w / 2)) * smoothstep(0.75, 1.0, abs(v) / (d / 2))
                return (x, y, self.floor_z(x, y) + 0.006 + h + curl)
            vs, rel = [], None
            if ribs:
                y0, st = -d / 2 + 0.055, (d - 0.11) / (ribs - 1)
                vs = [y0 + k * st + o for k in range(ribs) for o in (-0.0045, -0.0022, 0.0022, 0.0045)]
                rel = lambda u, v, e, y0=y0, st=st, w=w: 0.0036 * (abs((v - y0 + st / 2) % st - st / 2) < 0.003) * (abs(u) < w / 2 - 0.03)
            mats_.append(plate('mat', (-w / 2, w / 2, -d / 2, d / 2), 0.045, Fm, [(0.0, 0.0), (0.0015, 0.0055), (0.0040, 0.0070), (0.0075, 0.0066), (0.0100, 0.0038)], (0, 0, 1),
                               nu=8, nv=2 if ribs else 5, vs=vs, relief=rel, back=0.002, material='rubber'))
        self.objs['floor'] = fl
        self.objs['floor_mats'] = join(mats_, name='floor_mats')
        # centre console over the tunnel: one moulding, open tray behind the lever, padded box lid at the back
        zt = lambda y: 0.420 + 0.09 * smoothstep(0.30, 0.58, y) + 0.105 * smoothstep(-0.150, -0.185, y)
        ys = [0.585, 0.53, 0.48, 0.43, 0.38, 0.33, 0.28, 0.20, 0.10, 0.0, -0.08, -0.13, -0.148, -0.155, -0.163, -0.172, -0.180, -0.190, -0.21, -0.28, -0.35, -0.402, -0.412, -0.4175, -0.42]
        C, sec = [], []
        for y in ys:
            k = 1.0 if y > -0.40 else {-0.402: 1.0, -0.412: 0.975, -0.4175: 0.93, -0.42: 0.86}[y]
            z = zt(y)
            w = 0.104 + 0.010 * smoothstep(0.30, 0.55, y)
            half = [(w + 0.022, 0.30), (w + 0.013, 0.34), (w + 0.0075, z - 0.030), (w + 0.0035, z - 0.012), (w - 0.003, z - 0.0035), (w - 0.012, z), (w - 0.05, z + 0.0015)]
            C.append((0.0, y, 0.0))
            sec.append([(a * k, 0.34 + (b - 0.34) * (k if b > 0.34 else 1)) for a, b in half] + [(-a * k, 0.34 + (b - 0.34) * (k if b > 0.34 else 1)) for a, b in half[::-1]])
        con = loft('console', C, [(1, 0, 0)] * len(C), [(0, 0, 1)] * len(C), sec, material='plastic_low', sharp=50)
        Fc = lambda k: (lambda u, v, h: (u, v, zt(v) + 0.0012 + k + h))
        cut(con, (-0.0825, 0.0525, -0.1005, 0.1185), 0, 1, lambda c: c.z > 0.40)
        extra = [con]
        # coin tray between lever and brake
        extra.append(recess('tray', (-0.082, 0.052, -0.100, 0.118), 0.016, Fc(0.0), [(-0.006, -0.002), (-0.005, 0.0022), (-0.002, 0.0034), (0.0008, 0.0016), (0.003, -0.012), (0.008, -0.019)], (0, 0, 1), seg=5,
                            material='plastic_black'))
        lid = plate('boxlid', (-0.100, 0.100, -0.408, -0.196), 0.022, Fc(0.0), [(0.0, 0.0), (0.0010, 0.0060), (0.0060, 0.0105), (0.0125, 0.0118), (0.0140, 0.0104), (0.0160, 0.0120), (0.024, 0.0165)], (0, 0, 1), nu=6, nv=6,
                    relief=lambda u, v, e: smoothstep(0.02, 0.06, e) * (0.003 * noise.noise(Vector((u * 17, v * 15, 4.0))) - 0.004 * math.exp(-((u - 0.03) / 0.05) ** 2)), material='vinyl_seat')
        extra.append(lid)
        r = np.array(rounded_rect_2d(-0.0845, -0.3925, 0.0845, -0.2115, 0.012, 4))
        extra.append(stitches(Fc(0.0118), r, pitch=0.0105, ln=0.0064, closed=True))
        for x in (-0.108, 0.108):
            for y in (0.44, 0.02):
                extra.append(screw((x * 1.008, y, zt(y) - 0.045), (math.copysign(1, x), 0, 0.12), 0.0042))
        # gear lever: chromed rod, worn knob, sewn four-panel gaiter in a clipped frame (pivot at the ball)
        gb = np.array([0.050, 0.235, 0.385])
        fr = recess('gaiterframe', (gb[0] - 0.066, gb[0] + 0.050, gb[1] - 0.078, gb[1] + 0.080), 0.020, Fc(0.0),
                    [(-0.004, -0.002), (-0.0025, 0.0030), (0.003, 0.0052), (0.008, 0.0044), (0.0095, 0.0010), (0.013, -0.006)], (0, 0, 1), seg=5, material='plastic_black')
        extra.append(fr)
        self.objs['console'] = join(extra, name='console')
        C, sec = [], []
        ax = np.array([0, -0.018, 0.25]) / math.hypot(0.018, 0.25)
        for t in np.linspace(0, 1, 17):
            z = lerp(0.030, 0.158, t)
            wd = lerp(0.052, 0.0125, t ** 0.72) + 0.0050 * math.sin(t * 5.2 * 2 * math.pi) * (1 - t) ** 0.5 * min(1, t * 6)
            c = gb + ax * z
            C.append(c)
            sq = []
            for k in range(28):
                a = 2 * math.pi * k / 28
                p = lerp(4.2, 2.0, smoothstep(0.0, 0.7, t))
                x = math.copysign(abs(math.cos(a)) ** (2 / p), math.cos(a))
                y = math.copysign(abs(math.sin(a)) ** (2 / p), math.sin(a)) * lerp(1.28, 1.0, smoothstep(0, 0.6, t))
                seam = 1 - 0.09 * math.exp(-((((a / (math.pi / 2)) + 0.5) % 1 - 0.5) / 0.10) ** 2)
                g = 1 + 0.05 * noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, t * 5)))
                sq.append((x * wd * seam * g, y * wd * seam * g))
            sec.append(sq)
        boot = loft('boot', C, [(1, 0, 0)] * 17, [(0, 1, 0)] * 17, sec, material='vinyl_seat', sharp=75)
        shaft = tube('gshaft', [tuple(gb), tuple(gb + np.array([0, -0.018, 0.25]))], 0.0062, 10)
        assign_mat(shaft, 'chrome')
        knob = lathe('gknob', [(0.0, -0.014), (0.0088, -0.0135), (0.0100, -0.010), (0.0098, -0.004), (0.0125, 0.003), (0.0178, 0.011), (0.0212, 0.021), (0.0216, 0.030), (0.0190, 0.0385), (0.0150, 0.0425),
                               (0.0138, 0.0418), (0.0070, 0.0438), (0.0, 0.0442)], segments=24, mat=mat('plastic_black'))
        knob.data.transform(Matrix.Translation(Vector(gb + np.array([0, -0.020, 0.262]))))
        self.objs['gear_lever'] = join([shaft, knob, boot], name='gear_lever')
        self.pivots['gear_lever'] = (Vector(gb), (1, 0, 0), (-12, 12), 'gimbal')
        self.anchor['gearKnob'] = tuple(gb + np.array([0, -0.020, 0.29]))
        # handbrake: pressed-steel arm, moulded grip with finger waves, spring button
        hb = np.array([0.095, -0.075, 0.432])
        tip = hb + np.array([0, 0.235, 0.075])
        d = (tip - hb) / np.linalg.norm(tip - hb)
        L = np.linalg.norm(tip - hb)
        nz = np.cross(np.array([1.0, 0, 0]), d)
        pr = [(0.0, .0085, .0120), (0.045, .0085, .0125), (0.090, .0080, .0110), (0.0905, .0125, .0150), (0.096, .0135, .0162), (0.106, .0138, .0166)]
        for k in range(1, 9):
            q = 0.106 + k * 0.0148
            pr.append((q, .0138, .0166 - 0.0013 * (k % 2)))
        pr += [(L - 0.008, .0136, .0160), (L - 0.002, .0118, .0140), (L, .0080, .0098)]
        lev = loft('hblev', [hb + d * q + nz * (0.012 * math.sin(math.pi * q / L)) for q, _, _ in pr], [(1, 0, 0)] * len(pr), [nz] * len(pr),
                   [superellipse(a, b, 16, 2.7) for _, a, b in pr], material='plastic_black', sharp=45)
        btn = lathe('hbbtn', [(0.0066, -0.002), (0.0066, 0.0100), (0.0055, 0.0122), (0.0, 0.0126)], segments=14, mat=mat('chrome'))
        q = Vector((0, 0, 1)).rotation_difference(Vector(d))
        btn.data.transform(Matrix.Translation(Vector(tip)) @ q.to_matrix().to_4x4())
        self.objs['handbrake_lever'] = join([lev, btn], name='handbrake_lever')
        self.pivots['handbrake_lever'] = (Vector(hb), (1, 0, 0), (0, 22), 'hinge')
        self.anchor['handbrake'] = tuple(hb + np.array([0, 0.20, 0.07]))
        # pedals (hanging), pivots under the dash
        for nm, x, w, anc in (('pedal_clutch', 0.165, 0.065, 'pedalClutch'), ('pedal_brake', 0.305, 0.075, 'pedalBrake'),
                              ('pedal_throttle', 0.455, 0.045, 'pedalThrottle')):
            piv = np.array([x, 0.78, 0.66])
            pad_c = np.array([x, 0.70, 0.36 if nm != 'pedal_throttle' else 0.31])
            arm = sweep('parm', resample(np.array([piv, piv + np.array([0, -0.03, -0.12]), pad_c + np.array([0, 0.01, 0.02])]), 8),
                        rrect_profile(0.014, 0.008, 0.003, 2), cap=True, normals=np.tile(np.array([1.0, 0, 0]), (8, 1)))
            assign_mat(arm, 'metal_steel')
            hh = 0.0375 if nm != 'pedal_throttle' else 0.055
            Tp = Matrix.Translation(Vector(pad_c)) @ Matrix.Rotation(math.radians(-20), 4, 'X')
            n = int(2 * hh / 0.0105) - 1
            vs = [-hh + 0.012 + k * (2 * hh - 0.024) / (n - 1) + o for k in range(n) for o in (-0.0032, -0.0016, 0.0016, 0.0032)]
            st = (2 * hh - 0.024) / (n - 1)
            pad = plate('ppad', (-w / 2, w / 2, -hh, hh), 0.007, lambda u, v, h: tuple(Tp @ Vector((u, -0.006 - h, v))), round_edge(0.0040, 0.003) + [(0.0065, 0.0040)], (0, -1, 0.3), nu=3, nv=1, back=0.010,
                        vs=vs, relief=lambda u, v, e: 0.0022 * (abs((v + hh - 0.012 + st / 2) % st - st / 2) < 0.0022) * (e > 0.0064), material='rubber')
            self.objs[nm] = join([arm, pad], name=nm)
            self.pivots[nm] = (Vector(piv), (1, 0, 0), (0, 18), 'hinge')
            self.anchor[anc] = tuple(pad_c + np.array([0, -0.012, 0]))
