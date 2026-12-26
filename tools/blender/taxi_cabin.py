# Hero cabin parts of the taxi (what the first-person player looks at all night): soft worn seats
# and rear bench built on a CC BY seat sculpt (tools/blender/assets/seat_front.glb, see
# docs/credits/vehicle.md), wooden bead cover, moulded steering wheel, glass-mounted rearview mirror,
# thin sun visors folded flat, seat belts, glass and quarter trims. The rest of the cabin is in
# taxi_interior.py.
import math
import os
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, noise
import vlib
from vlib import (log, new_mesh_obj, grid_faces, sweep, lathe, tube, box, extrude_outline, resample, rounded_rect_2d,
                  rounded_poly_2d, rrect_profile, circle_profile, assign_mat, mat, join, lerp, smoothstep, recalc_normals,
                  add_bevel, apply_modifiers, set_sharp_by_angle, delete, duplicate)
import taxi_body as tb
import taxi_interior as ti
from taxi_interior import frame_matrix, orient

HERE = os.path.dirname(os.path.abspath(__file__))


def import_seat():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, 'assets', 'seat_front.glb'))
    out = {}
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type != 'MESH':
            continue
        mw = o.matrix_world.copy()
        o.parent = None
        o.data.transform(mw)
        o.matrix_world = Matrix()
        vlib.merge_doubles(o, 1e-5)
        out[o.name.split('.')[0]] = o
    for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']:
        bpy.data.objects.remove(o)
    return out


def reduce_to(ob, tris):
    n = vlib.tri_count(ob)
    if n > tris:
        m = ob.modifiers.new('Dec', 'DECIMATE')
        m.ratio = tris / n
        m.use_collapse_triangulate = True
        apply_modifiers(ob)
    if ob.data.has_custom_normals:
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
    ob.data.shade_smooth()
    return ob


def wrinkle(p, seed, freq=16.0):
    """Ridged folds of tired upholstery: 0..1, narrow valleys."""
    q = Vector((p[0] * freq + seed * 7.3, p[1] * freq * 0.55, p[2] * freq * 0.9))
    q += noise.noise_vector(q * 0.45) * 0.9
    r = 1.0 - abs(noise.noise(q))
    return max(0.0, (r - 0.80) / 0.20) ** 1.6


def soften(ob, seed, fold=0.0035, lump=0.004, sag=None):
    """Sat-in foam: broad lumps, folds and a sagged seat pan. sag = (centre, radius, depth, direction)."""
    me = ob.data
    nrm = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, nrm):
        p = v.co
        q = Vector((p.x * 5.5 + seed, p.y * 5.5, p.z * 5.5))
        d = lump * noise.noise(q) - fold * wrinkle(p, seed)
        v.co = p + n * d
        if sag:
            for c, r, depth, dr in sag:
                e = math.exp(-sum(((p[i] - c[i]) / r[i]) ** 2 for i in range(3)))
                v.co += Vector(dr) * depth * e
    me.update()
    return ob


def crisp(ob, k=1.5, passes=4, lim=0.0045):
    """Unsharp mask on the sculpt: deepen channels and swell the pads between them (old soft foam)."""
    me = ob.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    ed = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get('vertices', ed)
    ed = ed.reshape(-1, 2)
    nr = np.empty(n * 3, np.float32)
    me.vertices.foreach_get('normal', nr)
    nr = nr.reshape(-1, 3)
    deg = np.bincount(ed.ravel(), minlength=n).astype(np.float32)
    sm = co.copy()
    for _ in range(passes):
        acc = np.zeros_like(sm)
        np.add.at(acc, ed[:, 0], sm[ed[:, 1]])
        np.add.at(acc, ed[:, 1], sm[ed[:, 0]])
        sm = acc / np.maximum(deg, 1)[:, None]
    d = np.clip(((co - sm) * nr).sum(1) * k, -lim, lim * 0.6)
    me.vertices.foreach_set('co', (co + nr * d[:, None]).ravel())
    me.update()
    return ob


def welt(seat, pts, origin, direction, ok, cord=0.0030, name='welt'):
    """Welt cord sewn into the cover along a polyline projected on the seat, plus the thread stitches
    beside it. pts: 3D points before projection; returns [cord, stitches]."""
    bvh = vlib.bvh_of(seat)
    d = Vector(direction)
    hit, nrm = [], []
    for p in resample(np.array(pts, float), 64):
        o = Vector([origin[i] if origin[i] is not None else p[i] for i in range(3)])
        h = bvh.ray_cast(o, d, 1.2)
        if h[0] is not None and ok(h[0]):
            hit.append(np.array(h[0]))
            nrm.append(np.array(h[1]))
    if len(hit) < 12:
        return []
    H, N = np.array(hit), np.array(nrm)
    ker = np.array([1, 2, 3, 2, 1], float) / 9
    pad = lambda a: np.vstack([a[:1], a[:1], a, a[-1:], a[-1:]])
    for _ in range(2):
        H = np.stack([np.convolve(pad(H)[:, i], ker, 'valid') for i in range(3)], 1)
        N = np.stack([np.convolve(pad(N)[:, i], ker, 'valid') for i in range(3)], 1)
    N /= np.linalg.norm(N, axis=1)[:, None]
    c = sweep(name, H + N * 0.0012, circle_profile(cord, 5), normals=N, cap=True)
    # thread: 6 mm stitches every 9 mm on the inner side, slightly sunk
    T = np.gradient(H, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    S = np.cross(N, T)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(H, axis=0), axis=1))])
    verts, faces = [], []
    for side in (1,):
        for s in np.arange(0.006, L[-1] - 0.006, 0.0095):
            f = lambda A: np.array([np.interp(s, L, A[:, i]) for i in range(3)])
            q, t, sd, n_ = f(H), f(T), f(S), f(N)
            m = q + sd * side * 0.0072 + n_ * 0.0004
            loc = bvh.find_nearest(Vector(m))
            if loc[0] is not None:
                m = np.array(loc[0]) + n_ * 0.0003
            b = len(verts)
            verts += [m - t * 0.0030, m + sd * 0.0008, m + n_ * 0.0011, m - sd * 0.0008, m + t * 0.0030]
            faces += [(b, b + 1, b + 2), (b, b + 2, b + 3), (b + 4, b + 2, b + 1), (b + 4, b + 3, b + 2)]
    st = new_mesh_obj('thread', [tuple(v) for v in verts], faces, smooth=True)
    return [c, st]


def cut_parts(foam):
    """Split the foam mesh into back (with headrest) and cushion by loose islands."""
    parts = vlib.separate_loose(duplicate(foam, 'seat_parts'))
    back, cushion = [], []
    for p in parts:
        z = max(v.co.z for v in p.data.vertices)
        (back if z > 0.5 else cushion).append(p)
    return join(back, name='seat_back_src'), join(cushion, name='seat_cushion_src')


class Cabin(ti.Interior):
    EYE = (0.350, -0.168, 1.160)

    # ---------------------------------------------------------------------------------
    def steering(self):
        """Wheel: polyurethane rim with thumb rests and finger waves, four thin spokes that come out from
        under a soft horn pad, a shell behind it. The hub sits deeper than the rim."""
        super().steering()
        Wc, x_ax, y_ax, z_ax = self.wheel_frame
        M = frame_matrix(Wc, x_ax, y_ax, z_ax)
        R = 0.184
        SP = (-9.0, 189.0, -61.0, 241.0)
        dang = lambda a, b: abs((a - b + 180) % 360 - 180)
        angs = set(np.round(np.linspace(0, 360, 97)[:-1], 2))
        for c in SP:
            for o in (-9.0, -8.2, -7.4, -6.6, 6.6, 7.4, 8.2, 9.0):
                angs.add(round((c + o) % 360, 2))
        angs = sorted(angs)
        np_ = 16
        C, U, W, sec = [], [], [], []
        for a in angs:
            t = math.radians(a)
            rad = np.array([math.cos(t), math.sin(t), 0.0])
            C.append(rad * R)
            U.append(rad)
            W.append(np.array([0, 0, 1.0]))
            grip = max(math.exp(-(dang(a, 33) / 13) ** 2), math.exp(-(dang(a, 147) / 13) ** 2))
            wave = 0.5 + 0.5 * math.cos(math.radians(a) * 46)
            fing = max(0.0, 1 - (dang(a, 90) / 76) ** 6) if dang(a, 90) < 76 else 0.0
            sleeve = min(dang(a, c) for c in SP)
            k = 0.0010 if sleeve < 7.0 else (-0.0011 if sleeve < 8.6 else 0.0)
            ring = []
            for j in range(np_):
                q = 2 * math.pi * j / np_
                c, s_ = math.cos(q), math.sin(q)
                rr, rz = 0.0142 + k, 0.0136 + k
                x = rr * math.copysign(abs(c) ** 0.92, c)
                z = rz * math.copysign(abs(s_) ** 0.92, s_)
                if c < 0 and s_ > -0.4:
                    x -= 0.0042 * grip * (-c)                       # thumb rests, inside front
                if s_ < 0.1:
                    f = 0.0015 * fing * wave * (0.1 - s_)           # finger waves, behind
                    x -= f * c
                    z -= f * s_
                ring.append((x, z))
            sec.append(ring)
        n = len(angs)
        V = [C[i] + U[i] * x + W[i] * z for i in range(n) for x, z in sec[i]]
        rim = new_mesh_obj('rim', V, grid_faces(n, np_, closed_u=True, closed_v=True), smooth=True)
        recalc_normals(rim)
        set_sharp_by_angle(rim, 62)
        parts = [rim]
        for c in SP:
            t = math.radians(c)
            d = np.array([math.cos(t), math.sin(t), 0.0])
            side = np.array([-d[1], d[0], 0.0])
            big = 1.0 if abs(d[1]) < 0.4 else 0.80
            pr = [(0.034, -0.0330, .0190, .0050), (0.060, -0.0300, .0168, .0050), (0.084, -0.0240, .0138, .0046), (0.108, -0.0160, .0118, .0042), (0.130, -0.0090, .0112, .0042),
                  (0.150, -0.0042, .0120, .0048), (0.163, -0.0020, .0142, .0058), (0.170, -0.0010, .0168, .0072), (0.176, 0.0, .0180, .0080)]
            CC = [d * r + np.array([0, 0, z]) for r, z, _, _ in pr]
            T = np.gradient(np.array(CC), axis=0)
            NN = [np.cross(q / np.linalg.norm(q), side) for q in T]
            parts.append(ti.loft('spoke', CC, [side] * len(pr), NN, [ti.superellipse(w * big, h, 14, 3.0) for _, _, w, h in pr], sharp=60))
        # shell behind the pad and the boss that covers the column end
        shield = lambda z0: (lambda u, v, h: (u * (1 + 1.25 * (v + 0.004)), v, z0 + h))
        parts.append(ti.plate('shell', (-0.0735, 0.0735, -0.0625, 0.0475), 0.026, shield(-0.0400), [(0.0, 0.0), (0.0008, 0.0085), (0.0040, 0.0150), (0.0100, 0.0185)], (0, 0, 1), nu=8, nv=6, back=0.0))
        parts.append(lathe('boss', [(0.060, -0.0385), (0.0590, -0.0440), (0.0530, -0.0560), (0.0505, -0.0605), (0.044, -0.0615)], segments=36))
        # horn pad: soft vinyl over foam, creased along its own outline, dished by thirty years of thumbs
        rel = lambda u, v, e: 0.0062 * ti.smoothstep(0.0, 0.05, e) - 0.0030 * math.exp(-(((abs(u) - 0.046) / 0.016) ** 2 + ((v - 0.012) / 0.014) ** 2)) + \
            0.0009 * noise.noise(Vector((u * 26, v * 30, 2.0)))
        pad = ti.plate('hornpad', (-0.0705, 0.0705, -0.0590, 0.0440), 0.024, shield(-0.0200), [(0.0, 0.0), (0.0006, 0.0060), (0.0028, 0.0112), (0.0065, 0.0140), (0.0115, 0.0152), (0.0128, 0.0140), (0.0142, 0.0152)],
                       (0, 0, 1), nu=14, nv=10, back=0.004, relief=rel)
        parts.append(pad)
        for o in parts:
            assign_mat(o, 'plastic_dash')
        # blank maker's plate left in the middle: the emblem fell off years ago
        parts.append(ti.recess('emblem', (-0.0125, 0.0125, -0.0185, -0.0025), 0.0078, lambda u, v, h: shield(-0.0200)(u, v, h + 0.0218), [(-0.0012, -0.0010), (-0.0008, 0.0012), (0.0, 0.0012), (0.0006, 0.0003)],
                               (0, 0, 1), seg=5, material='plastic_dash'))
        wheel = join(parts, name='steering_wheel')
        wheel.data.transform(M)
        self.objs['steering_wheel'] = wheel

    # ---------------------------------------------------------------------------------
    def seats(self):
        src = import_seat()
        foam, frame0 = src['seat_foam'], src['seat_frame']
        backs, cush = cut_parts(foam)
        lean = Matrix.Translation((0, -0.20, 0.18)) @ Matrix.Rotation(math.radians(6.5), 4, 'X') @ Matrix.Translation((0, 0.20, -0.18))
        backs.data.transform(lean)
        # headrest: the sculpt's is a plain ellipse; square its shoulders off like a stuffed vinyl pad
        for v in backs.data.vertices:
            u = max(-0.97, min(0.97, (v.co.z - 0.825) / 0.070))
            if v.co.z > 0.765:
                f = (1 - u ** 4) ** 0.25 / math.sqrt(1 - u * u)
                v.co.x *= 1.05 * min(f, 1.75 if u > 0 else 1.12)
        backs.data.update()
        oz, oy = 0.288, -0.135
        self.anchor['driverSeat'] = (0.372, -0.14, 0.50)
        self.anchor['frontPassengerSeat'] = (-0.372, -0.14, 0.50)
        self.anchor['driverEye'] = self.EYE
        seat_objs = {}
        for side, nm in ((1, 'driver'), (-1, 'pass')):
            sx = 0.372 * side
            b = duplicate(backs, 'b_' + nm)
            c = duplicate(cush, 'c_' + nm)
            seed = 3.1 if side > 0 else 11.7
            k = 1.0 if side > 0 else 0.6
            crisp(c)
            crisp(b)
            soften(c, seed, sag=[((0.0, 0.02, 0.21), (0.13, 0.15, 0.2), 0.020 * k, (0, 0, -1)),
                                 ((-0.21 * side, 0.12, 0.19), (0.05, 0.12, 0.1), 0.012 * k, (0, 0, -1))])
            soften(b, seed + 2, fold=0.003, sag=[((0.0, -0.16, 0.38), (0.13, 0.2, 0.15), 0.014 * k, (0, -1, 0))])
            seat = join([reduce_to(b, 6400), reduce_to(c, 4200)], name=f'seat_{nm}')
            T = Matrix.Translation((sx, oy, oz))
            seat.data.transform(T)
            assign_mat(seat, 'vinyl_seat')
            seat = self.sew(seat, sx, 0.166, (-0.265, 0.105), (0.60, 0.985), 0.150)
            fr = duplicate(frame0, f'seatframe_{nm}')
            fr.data.transform(T)
            reduce_to(fr, 1500)
            rails = []
            for dx in (-0.19, 0.19):
                rails.append(box('rail', (0.032, 0.56, 0.026), center=(sx + dx, oy - 0.02, 0.268), bevel_w=0.004))
                for yy in (-0.24, 0.20):
                    rails.append(box('bolt', (0.05, 0.05, 0.016), center=(sx + dx, oy + yy, 0.252), bevel_w=0.004))
            fr = join([fr] + rails, name=f'seatframe_{nm}')
            assign_mat(fr, 'plastic_black')
            seat_objs[nm] = (seat, fr, sx)
            self.objs[seat.name] = seat
            self.objs[fr.name] = fr
        self.beads(seat_objs['driver'][0], 0.372)
        self.bench(backs, cush)
        for o in (foam, frame0, backs, cush):
            delete(o)

    def sew(self, seat, sx, hx, ys, zs, bx, front=0.25, back_y=-0.24, top_z=0.85):
        """Welt cords and stitching: a U around the seat pan and one around the backrest panel."""
        def u_loop(a0, a1, h, rad=0.05):
            pts = [(-h, a0), (-h, a1 - rad)]
            pts += [(-h + rad - rad * math.cos(t), a1 - rad + rad * math.sin(t)) for t in np.linspace(0, math.pi / 2, 7)[1:]]
            pts += [(-p[0], p[1]) for p in pts[::-1]]
            return pts
        name = seat.name
        extra = welt(seat, [(sx + x, y, 0) for x, y in u_loop(ys[0], ys[1], hx)], (None, None, top_z), (0, 0, -1),
                     lambda p: 0.40 < p.z < 0.555)
        extra += welt(seat, [(sx + x, 0, z) for x, z in u_loop(zs[0], zs[1], bx)], (None, front, None), (0, -1, 0),
                      lambda p: p.y < back_y)
        if not extra:
            return seat
        for o in extra:
            assign_mat(o, 'vinyl_seat')
        return join([seat] + extra, name=name)

    def beads(self, seat, sx):
        """Wooden bead cover on the driver's seat: staggered rows strung on cord, denser at the lumbar band."""
        bvh = vlib.bvh_of(seat)
        proto = self._bead_proto()
        beads, rows = [], []
        px, py = 0.0232, 0.0208

        def shoot(o, d, ok):
            hit = bvh.ray_cast(o, d, 0.7)
            if hit[0] is not None and ok(hit[0]):
                beads.append((hit[0].copy(), hit[1].copy()))
                rows[-1].append(beads[-1])
        for j in range(24):
            rows.append([])
            for i in range(-6, 7):
                x = (i + 0.5 * (j % 2)) * px
                if abs(x) > 0.152:
                    continue
                z = 0.60 + j * py * 0.98
                if z > 0.985:
                    continue
                shoot(Vector((sx + x, 0.25, z)), Vector((0, -1, 0)), lambda p: p.y < -0.27)
        for j in range(17):
            rows.append([])
            for i in range(-6, 7):
                x = (i + 0.5 * (j % 2)) * px
                if abs(x) > 0.152:
                    continue
                shoot(Vector((sx + x, -0.30 + j * py, 0.80)), Vector((0, 0, -1)), lambda p: p.z > 0.44)
        rng = np.random.default_rng(3)
        verts, faces = [], []
        pv = [v.co.copy() for v in proto.data.vertices]
        pf = [tuple(p.vertices) for p in proto.data.polygons]
        for loc, nrm in beads:
            q = Vector((0, 0, 1)).rotation_difference(nrm)
            s = 0.92 + rng.uniform(-0.07, 0.07)
            M = Matrix.Translation(loc + nrm * 0.0070) @ q.to_matrix().to_4x4() @ \
                Matrix.Rotation(rng.uniform(0, 3.14), 4, 'Z') @ Matrix.Diagonal((s, s, s * 0.86, 1))
            base = len(verts)
            verts += [tuple(M @ v) for v in pv]
            faces += [tuple(base + k for k in f) for f in pf]
        delete(proto)
        bd = new_mesh_obj('bead_cover', verts, faces, smooth=True)
        assign_mat(bd, 'wood_beads')
        # nylon cord through every row and a sewn binding tape round the cover, both lying on the seat
        soft = []
        for r in rows:
            if len(r) > 2:
                pts = np.array([p + n * 0.0050 for p, n in r])
                c = sweep('string', pts, [(0.0, -0.0011), (0.0008, 0.0), (0.0, 0.0011)], closed_profile=False, normals=np.array([n for _, n in r]))
                orient(c, np.mean([np.array(n) for _, n in r], axis=0))
                soft.append(assign_mat(c, 'thread'))

        def tape(pts, d, ok):
            P, N = [], []
            for p in resample(np.array(pts, float), 84):
                h = bvh.ray_cast(Vector(p), Vector(d), 0.8)
                if h[0] is not None and ok(h[0]):
                    P.append(np.array(h[0]))
                    N.append(np.array(h[1]))
            # tape is stiffer than vinyl: it bridges the seams and rides over the bolster's edge
            P, N, up = np.array(P), np.array(N), -np.array(d, float)
            for _ in range(5):
                P[1:-1] = np.where((P[1:-1] @ up < (P[:-2] + P[2:]) @ up / 2)[:, None], (P[:-2] + P[2:]) / 2, 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:]))
                N[1:-1] = 0.5 * N[1:-1] + 0.25 * (N[:-2] + N[2:])
            N = N + up * 0.8
            N /= np.linalg.norm(N, axis=1)[:, None]
            P = P + N * 0.0030
            c = sweep('tape', P, [(-0.002, -0.0085), (0.0010, -0.0076), (0.0022, 0.0), (0.0010, 0.0076), (-0.002, 0.0085)], closed_profile=False, normals=N)
            orient(c, np.mean(N, axis=0))
            soft.append(assign_mat(c, 'thread'))
        w = 0.156
        tape([(sx - w, 0.25, 0.60), (sx - w, 0.25, 0.975), (sx - w + 0.02, 0.25, 0.995), (sx + w - 0.02, 0.25, 0.995), (sx + w, 0.25, 0.975), (sx + w, 0.25, 0.60)], (0, -1, 0), lambda p: p.y < -0.26)
        tape([(sx - w, -0.29, 0.8), (sx - w, 0.035, 0.8), (sx - w + 0.02, 0.055, 0.8), (sx + w - 0.02, 0.055, 0.8), (sx + w, 0.035, 0.8), (sx + w, -0.29, 0.8)], (0, 0, -1), lambda p: p.z > 0.42)
        bd = join([bd] + soft, name='bead_cover')
        self.objs['bead_cover'] = bd
        log('beads', len(beads))

    def bench(self, backs, cush):
        """Rear bench: two sat-in places side by side in one upholstered bench, no headrests."""
        parts = []
        for side in (1, -1):
            b = duplicate(backs, 'rb')
            bm = bmesh.new()
            bm.from_mesh(b.data)
            # cut the headrest off above the shoulder line and close the top
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, 0.735), plane_no=(0, 0, 1), clear_outer=True)
            edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
            if edges:
                bmesh.ops.holes_fill(bm, edges=edges, sides=0)
            bm.to_mesh(b.data)
            bm.free()
            b.data.transform(Matrix.Translation((side * 0.318, -1.07, 0.24)) @
                             Matrix.Translation((0, -0.2, 0.18)) @ Matrix.Rotation(math.radians(12), 4, 'X') @
                             Matrix.Translation((0, 0.2, -0.18)) @ Matrix.Diagonal((1.27, 1.05, 0.93, 1)))
            soften(b, 21 + side * 5, fold=0.0035, sag=[((side * 0.33, -1.26, 0.62), (0.16, 0.25, 0.16), 0.016, (0, -1, 0))])
            c = duplicate(cush, 'rc')
            c.data.transform(Matrix.Translation((side * 0.318, -1.045, 0.262)) @ Matrix.Diagonal((1.40, 0.96, 1.0, 1)))
            soften(c, 31 + side * 5, sag=[((side * 0.34, -1.03, 0.47), (0.16, 0.15, 0.2), 0.020, (0, 0, -1))])
            place = join([reduce_to(b, 3000), reduce_to(c, 2400)], name='rplace')
            parts.append(self.sew(place, side * 0.318, 0.20, (-1.16, -0.86), (0.56, 0.83), 0.19, front=-0.70, back_y=-1.12))
        # centre infill: the narrow middle place between the two shaped seats
        prof = [(0.0, -0.045), (0.02, -0.040), (0.03, -0.02), (0.03, 0.02), (0.02, 0.040), (0.0, 0.045)]
        mid = sweep('rmid', np.array([(0, -0.79, 0.44), (0, -0.90, 0.468), (0, -1.10, 0.462), (0, -1.26, 0.445)]),
                    [(a, b * 1.3) for a, b in prof], closed_profile=False, normals=np.tile(np.array([0, 0, 1.0]), (4, 1)))
        parts.append(mid)
        base = extrude_outline('rbase', rounded_rect_2d(-0.655, -1.40, 0.655, -0.795, 0.04, 5), 0.25, 0.40, plane='XY')
        add_bevel(base, 0.02, 3, angle=40)
        apply_modifiers(base)
        parts.append(base)
        bench = join(parts, name='rear_bench')
        bench.data.shade_smooth()
        set_sharp_by_angle(bench, 60)
        assign_mat(bench, 'vinyl_seat')
        self.objs['rear_bench'] = bench
        self.anchor['rearLeftSeat'] = (-0.40, -1.02, 0.47)
        self.anchor['rearRightSeat'] = (0.40, -1.02, 0.47)
        self.anchor['rearCenterSeat'] = (0.0, -1.02, 0.48)

    # ---------------------------------------------------------------------------------
    # ---------------------------------------------------------------------------------
    def edge_trim(self):
        self.quarter_trims()
        # moulded garnish around both glass openings: hides the pinch weld and the painted flange
        for nm, (P, Nn) in (('garnish_ws', self.E.ws_loop), ('garnish_rw', self.E.rw_loop)):
            path = vlib.loop_blur(resample(np.vstack([P, P[:1]]), 1201)[:-1], 0.004)
            # frame from the glass itself: the nearest body normal flips between the screen and the pillar
            # along the edge and twisted the moulding
            inn = path.mean(axis=0) - path
            inn /= np.linalg.norm(inn, axis=1)[:, None]
            q = np.array([self.E.nearest(p)[0] for p in path + inn * 0.08])
            T = np.roll(path, -1, axis=0) - np.roll(path, 1, axis=0)
            T /= np.linalg.norm(T, axis=1)[:, None]
            nn = np.cross(T, q - path)
            nn *= np.sign((nn * self.E.normals_at(q)).sum(axis=1))[:, None]
            nn /= np.linalg.norm(nn, axis=1)[:, None]
            nn = vlib.loop_blur(nn, 0.045, path)
            nn /= np.linalg.norm(nn, axis=1)[:, None]
            # more sections in the corners: they sit 25 cm from the driver's eye
            turn = np.arccos(np.clip((T * np.roll(T, -1, axis=0)).sum(axis=1), -1, 1))
            step = np.linalg.norm(np.roll(path, -1, axis=0) - path, axis=1)
            w = np.concatenate([[0], np.cumsum(step + 0.10 * turn)])
            n = 170 if nm == 'garnish_ws' else 100
            at = np.interp(np.arange(n) / n * w[-1], w, np.arange(len(w)))
            k0 = np.floor(at).astype(int) % len(path)
            f = (at - np.floor(at))[:, None]
            k1 = (k0 + 1) % len(path)
            path, nn = path[k0] * (1 - f) + path[k1] * f, nn[k0] * (1 - f) + nn[k1] * f
            nn /= np.linalg.norm(nn, axis=1)[:, None]
            c = path.mean(axis=0)
            if os.environ.get('VDBG'):
                np.save(os.environ['VDBG'] + nm + '.npy', np.stack([path, nn]))
            # slim soft-edged moulding: 13 mm thick, 23 mm wide
            prof = []
            for k in range(12):
                a = 2 * math.pi * (k + 0.5) / 12
                ca, sa = math.cos(a), math.sin(a)
                prof.append((-0.0095 + 0.0065 * math.copysign(abs(ca) ** 0.7, ca), -0.0075 + 0.0115 * math.copysign(abs(sa) ** 0.7, sa)))
            g = sweep(nm, path, prof, closed_path=True, closed_profile=True, normals=nn)
            # profile axis b must point into the opening (the lip stands on the glass side)
            k = 0
            inside = Vector(c - path[k]).normalized()
            v0 = g.data.vertices[k * len(prof) + 3].co - g.data.vertices[k * len(prof) + 9].co
            if v0.dot(inside) < 0:
                delete(g)
                g = sweep(nm, path, [(a, -b) for a, b in prof][::-1], closed_path=True, closed_profile=True, normals=nn)
            recalc_normals(g)
            set_sharp_by_angle(g, 50)
            assign_mat(g, 'plastic_trim')
            self.objs[nm] = g


    def quarter_trims(self):
        """Side trim beside the rear bench: a moulded panel up to the belt line that swells over the
        wheelhouse, carpeted low down. Without it the bare (culled) quarter panel shows the road."""
        for side in (1, -1):
            nu, nv = 21, 21
            verts = []
            for i in range(nu + 1):
                y = lerp(-0.985, -1.80, i / nu)
                for j in range(nv + 1):
                    z = lerp(0.235, 0.915, j / nv)
                    # the new sheet leans in above the belt: keep behind its innermost layer
                    h = self.E.skin.ray_cast(Vector((side * 0.45, y, z)), Vector((side, 0, 0)))
                    x = min(abs(h[0].x) if h[0] is not None else (0.70 if z > 0.8 else 0.76), 0.80) - 0.028
                    x += 0.006 * smoothstep(0.012, 0.0, abs(z - 0.735))      # pressed style line
                    verts.append((side * x, y, z))
            pan = new_mesh_obj('quarter_panel', verts, grid_faces(nu + 1, nv + 1), smooth=True)
            assign_mat(pan, 'plastic_dash')
            # carpeted wheelhouse with a rolled shoulder and a flange against the door aperture
            prof = [(0.640, 0.0), (0.640, 0.20), (0.641, 0.318), (0.646, 0.340), (0.658, 0.357), (0.676, 0.368),
                    (0.700, 0.375), (0.735, 0.380), (0.768, 0.386), (0.776, 0.398), (0.778, 0.425), (0.779, 0.462)]
            na, verts = 44, []
            for i in range(na + 1):
                a = math.radians(lerp(-9, 189, i / na))
                for x, r in prof:
                    verts.append((side * x, -1.155 + r * math.cos(a), max(0.232, 0.292 + r * math.sin(a))))
            house = new_mesh_obj('wheelhouse', verts, grid_faces(na + 1, len(prof)), smooth=True)
            assign_mat(house, 'carpet')
            # lower trim of the centre pillar, bowed, its long edges tucked in behind the door cards
            verts = []
            for i in range(9):
                w = 2 * i / 8 - 1
                for j in range(nv + 1):
                    z = lerp(0.235, 0.915, j / nv)
                    y = -0.205 + w * lerp(0.105, 0.032, smoothstep(0.790, 0.842, z))      # narrows to the post at the belt
                    h = self.E.skin.ray_cast(Vector((side * 0.45, y, z)), Vector((side, 0, 0)))
                    x = min(abs(h[0].x) if h[0] is not None else 0.76, 0.80) - 0.034 + 0.014 * w * w
                    verts.append((side * x, y, z))
            post = new_mesh_obj('post_trim', verts, grid_faces(9, nv + 1), smooth=True)
            assign_mat(post, 'plastic_dash')
            for o in (pan, house, post):
                ti.orient(o, (-side, 0, 0))
                vlib.planar_uv(o, (0, 1, 0), (0, 0, 1))
            o = join([pan, house, post], name='quarter_trim_' + ('r' if side > 0 else 'l'))
            self.objs[o.name] = o

    # ---------------------------------------------------------------------------------
    def mirror_visors_belts(self):
        self.belts()
        # --- rearview mirror glued to the windshield: button pad, two-piece arm, slim head -----------
        W, H = 0.226, 0.057
        ball = np.array([0.052, 0.212, 1.214])
        gy, gz = 0.272, None
        hit = vlib.bvh_of(self.E.objs['glass_windshield']).ray_cast(Vector((ball[0], gy, 0.9)), Vector((0, 0, 1)), 1.0)
        gz = hit[0].z if hit[0] is not None else 1.21
        gn = np.array(hit[1]) if hit[0] is not None else np.array([0, 0.4, 0.9])
        if gn[2] > 0:
            gn = -gn
        g0 = np.array([ball[0], gy, gz])
        pad = lathe('rv_pad', [(0.0, 0.0), (0.013, 0.0), (0.0135, 0.002), (0.012, 0.006), (0.0, 0.0065)], segments=20)
        q = Vector((0, 0, 1)).rotation_difference(Vector(gn))
        pad.data.transform(Matrix.Translation(Vector(g0)) @ q.to_matrix().to_4x4())
        arm = sweep('rv_arm', resample(np.array([g0 + gn * 0.004, g0 + gn * 0.016 + np.array([0, -0.008, 0.0]),
                                                 ball + np.array([0, 0.016, 0.004])]), 9), rrect_profile(0.013, 0.008, 0.0035, 3),
                    scale=np.linspace(1.15, 0.8, 9), cap=True, normals=np.tile(np.array([0, 0.5, 1.0]), (9, 1)))
        bl = lathe('rv_ball', [(0.0, -0.008), (0.005, -0.0065), (0.0078, -0.002), (0.0078, 0.002), (0.005, 0.0065), (0.0, 0.008)],
                   segments=16)
        bl.data.transform(Matrix.Translation(Vector(ball + np.array([0, 0.014, 0.003]))))
        mount = join([pad, arm, bl], name='rearview_mount')
        assign_mat(mount, 'plastic_black')
        self.objs['rearview_mount'] = mount
        nseg = 56
        prof = []
        for k in range(nseg):
            a = 2 * math.pi * k / nseg
            c, s = math.cos(a), math.sin(a)
            x = W / 2 * np.sign(c) * abs(c) ** (2 / 5.0)
            z = H / 2 * np.sign(s) * abs(s) ** (2 / 3.2)
            z *= 1.0 - 0.10 * (x / (W / 2)) ** 2          # slightly slimmer toward the ends
            prof.append((x, z))
        # (depth toward the glass, scale, lift): thin lip, soft domed back
        st = [(0.0, 1.0), (0.0016, 1.016), (0.006, 1.018), (0.012, 0.985), (0.0175, 0.90), (0.0215, 0.74), (0.0238, 0.45), (0.0245, 0.0)]
        verts = [(x * sc if sc else 0.0, dy, z * sc if sc else 0.0) for dy, sc in st for x, z in prof]
        faces = grid_faces(len(st), nseg, closed_v=True)
        bi = len(verts)
        verts += [(x * 0.972, 0.0, z * 0.90) for x, z in prof] + [(x * 0.968, 0.0022, z * 0.885) for x, z in prof]
        faces += [(i, (i + 1) % nseg, bi + (i + 1) % nseg, bi + i) for i in range(nseg)]
        faces += [(bi + i, bi + (i + 1) % nseg, bi + nseg + (i + 1) % nseg, bi + nseg + i) for i in range(nseg)]
        head = new_mesh_obj('rearview_mirror', verts, faces, smooth=True)
        vlib.merge_doubles(head, 1e-6)
        recalc_normals(head)
        # day / night tab under the head
        tab = box('rv_tab', (0.022, 0.007, 0.016), center=(0.0, 0.008, -H / 2 - 0.005), bevel_w=0.0025, segs=3)
        head = join([head, tab], name='rearview_mirror')
        set_sharp_by_angle(head, 50)
        assign_mat(head, 'plastic_black')
        gv = [(x * 0.966, 0.0018, z * 0.882) for x, z in prof] + [(0, 0.0018, 0)]
        glass = new_mesh_obj('mirror_rear_surface', gv, [(i, nseg, (i + 1) % nseg) for i in range(nseg)], smooth=False)
        uvl = glass.data.uv_layers.new(name='UVMap')
        uvs = []
        for f in glass.data.polygons:
            for vi in f.vertices:
                v = glass.data.vertices[vi].co
                uvs.append((v.x / (W * 0.966) + 0.5, v.z / (H * 0.882) + 0.5))
        uvl.data.foreach_set('uv', np.array(uvs, np.float32).ravel())
        assign_mat(glass, 'mirror')
        # aimed so the driver sees the rear window: bisector of (mirror -> eye) and straight back
        eye = np.array(self.EYE)
        to_eye = eye - ball
        to_eye /= np.linalg.norm(to_eye)
        back = np.array([0.0, -1.0, -0.02])
        nrm = to_eye + back / np.linalg.norm(back)
        nrm /= np.linalg.norm(nrm)
        right = np.cross(-nrm, np.array([0, 0, 1.0]))
        right /= np.linalg.norm(right)
        up = np.cross(right, -nrm)
        T = frame_matrix(ball, right, -nrm, up)
        head.data.transform(T)
        glass.data.transform(T)
        orient(glass, nrm)
        self.objs['rearview_mirror'] = head
        self.objs['mirror_rear_surface'] = glass
        self.pivots['rearview_mirror'] = (Vector(ball), (0, 0, 1), (-15, 15), 'ball')
        self.anchor['rearviewMirror'] = tuple(ball + nrm * 0.003)
        self.anchor['amuletHang'] = tuple(ball + np.array([0.0, 0.012, -H / 2 - 0.004]))
        # --- sun visors: thin padded boards, folded flat against the headliner behind the header -------
        for side, nm in ((1, 'sun_visor_driver'), (-1, 'sun_visor_pass')):
            x0, x1 = (0.115, 0.525) if side > 0 else (-0.525, -0.115)
            hy = -0.052
            hz = tb.T_roof(0.32, hy) - 0.052
            L, D = x1 - x0, 0.142
            out = rounded_poly_2d([(-L / 2, -D), (L / 2, -D), (L / 2, 0.0), (-L / 2, 0.0)], [0.03, 0.03, 0.012, 0.012], 7)
            board = extrude_outline(nm, out, -0.0055, 0.0055, plane='XY')
            add_bevel(board, 0.0045, 4, angle=40)
            apply_modifiers(board)
            slope = math.atan2(tb.T_roof(0.32, hy) - tb.T_roof(0.32, hy - D), D)
            R = Matrix.Translation(((x0 + x1) / 2, hy, hz)) @ Matrix.Rotation(slope, 4, 'X')
            board.data.transform(R)
            ring = resample(np.array([tuple(p) for p in out] + [tuple(out[0])]), 61)[:-1]
            hem = sweep('vhem', np.array([(x * 0.965, y * 0.965 - 0.0022, -0.0052) for x, y in ring]),
                        circle_profile(0.0008, 5), closed_path=True, normals=np.tile(np.array([0, 0, -1.0]), (60, 1)))
            hem.data.transform(R)
            rod = tube('vrod', [(x0 - 0.004 if side > 0 else x1 + 0.004, hy, hz), (x1 + 0.012 if side > 0 else x0 - 0.012, hy, hz),
                                (x1 + 0.024 if side > 0 else x0 - 0.024, hy + 0.004, hz + 0.024)], 0.0036, 10)
            clip = box('vclip', (0.022, 0.016, 0.012), center=((x0 - 0.010) if side > 0 else (x1 + 0.010), hy, hz + 0.003), bevel_w=0.003)
            foot = lathe('vfoot', [(0.0, 0.0), (0.014, 0.0), (0.0135, -0.004), (0.008, -0.008), (0.0, -0.008)], segments=16)
            foot.data.transform(Matrix.Translation((x1 + 0.024 if side > 0 else x0 - 0.024, hy + 0.004, hz + 0.030)))
            assign_mat(board, 'fabric_headliner')
            assign_mat(hem, 'plastic_trim')
            for o in (rod, clip, foot):
                assign_mat(o, 'plastic_trim')
            self.objs[nm] = join([board, hem, rod], name=nm)
            self.objs[nm + '_clip'] = join([clip, foot], name=nm + '_clip')
            if side > 0:
                self.pivots[nm] = (Vector((0.32, hy, hz)), (1, 0, 0), (0, 95), 'hinge')
                self.anchor['sunVisorDriver'] = (0.32, hy - 0.07, hz - 0.012)

    # ---------------------------------------------------------------------------------
    WEB = [(0.0010, -0.0236), (0.0006, -0.0216), (0.0006, 0.0216), (0.0010, 0.0236), (-0.0010, 0.0236), (-0.0006, 0.0216), (-0.0006, -0.0216), (-0.0010, -0.0236)]

    def belts(self):
        """Retracted front belts on the centre pillars (guide loop, both runs of webbing, tongue and stop button),
        buckles beside the seats, rear lap and shoulder belts. Webbing is woven tape: flat, limp, ribbed edges."""
        parts = []
        web = lambda pts, n, m=26: sweep('belt', resample(np.array(pts, float), m), self.WEB, normals=n, cap=True)
        for side in (1, -1):
            h = self.E.skin.ray_cast(Vector((side * 0.40, -0.212, 1.150)), Vector((side, 0, 0)))
            gx = min(abs(h[0].x) if h[0] is not None else 0.66, 0.70) - 0.034
            g = np.array([side * gx, -0.212, 1.150])
            out = np.array([-side, 0.0, 0.0])
            # guide loop on its bolt
            loop = [g + np.array([0, y, z]) for y, z in rounded_poly_2d([(-0.034, -0.016), (0.034, -0.016), (0.022, 0.030), (-0.022, 0.030)], [0.009, 0.009, 0.012, 0.012], 4)]
            ring = sweep('guide', np.array(loop), circle_profile(0.0042, 8), closed_path=True, normals=np.tile(out, (len(loop), 1)))
            assign_mat(ring, 'plastic_black')
            bolt = lathe('gbolt', [(0.0150, -0.010), (0.0150, 0.0030), (0.0130, 0.0060), (0.0070, 0.0070), (0.0, 0.0070)], segments=18, mat=mat('plastic_black'))
            q = Vector((0, 0, 1)).rotation_difference(Vector(out))
            bolt.data.transform(Matrix.Translation(Vector(g + np.array([0, 0, 0.026]))) @ q.to_matrix().to_4x4())
            parts += [ring, bolt]
            # back run: down into the reel slot of the pillar trim; front run: over the loop, slack, to the sill
            zz = g[2] - 0.016
            n = 26
            k = np.linspace(0, 1, n)
            back = [(side * (gx + 0.006 + 0.045 * a ** 1.4), -0.214 - 0.004 * a, zz + 0.004 - (zz - 0.485) * a) for a in k]
            parts.append(assign_mat(web(back, np.tile(out, (n, 1))), 'webbing'))
            front = [(side * (gx - 0.007 - 0.016 * math.sin(math.pi * a) + 0.030 * a ** 2), -0.210 - 0.075 * a ** 2 + 0.006 * math.sin(a * 9), zz + 0.004 - (zz - 0.285) * a) for a in k]
            tw = [np.array([-side, 0.32 * math.sin(a * 5.0) * a, 0.0]) for a in k]
            parts.append(assign_mat(web(front, np.array(tw)), 'webbing'))
            parts.append(assign_mat(sweep('fold', np.array([(side * (gx + 0.006 - 0.0125 * a), -0.2115, zz + 0.004 + 0.0075 * math.sin(math.pi * a)) for a in np.linspace(0, 1, 7)]), self.WEB, cap=True,
                                          normals=np.array([(-side * (2 * a - 1), 0, 1.2 * math.sin(math.pi * a) + 0.05) for a in np.linspace(0, 1, 7)])), 'webbing'))
            slot = ti.recess('reel', (-0.245, -0.183, 0.470, 0.500), 0.006, lambda u, v, h, side=side, gx=gx: (side * (gx + 0.062 - h), u, v), [(-0.006, -0.002), (-0.005, 0.0030), (0.0, 0.0034), (0.0015, 0.0012), (0.003, 0.0004)],
                             out, seg=4, material='plastic_black')
            parts.append(slot)
            # tongue: moulded grip and chromed plate, resting on the stop button
            a = 0.30
            c = np.array([side * (gx - 0.007 - 0.016 * math.sin(math.pi * a) + 0.030 * a ** 2), -0.210 - 0.075 * a ** 2 + 0.006 * math.sin(a * 9), zz + 0.004 - (zz - 0.285) * a])
            Ft = lambda u, v, h, c=c, side=side: (c[0] - side * h, c[1] + u, c[2] + v)
            parts.append(ti.plate('tongue', (-0.031, 0.031, -0.020, 0.016), 0.007, Ft, [(0.0, -0.004), (0.0010, 0.0024), (0.0035, 0.0052), (0.0070, 0.0060)], out, nu=5, nv=4, back=0.007, material='plastic_black'))
            tg = ti.recess('plate', (-0.0125, 0.0125, -0.0560, -0.0160), 0.004, lambda u, v, h: Ft(u, v, h + 0.0005), [(-0.0002, -0.0016), (0.0, 0.0008), (0.0007, 0.0013)], out, seg=3, material='chrome')
            hole = ti.recess('hole', (-0.0075, 0.0075, -0.0480, -0.0360), 0.002, lambda u, v, h: Ft(u, v, h + 0.0020), [(-0.0002, 0.0), (0.0004, -0.0004)], out, seg=2, material='plastic_black')
            parts += [tg, hole]
            # buckle on its stalk between seat and tunnel
            sx = 0.372 * side
            bx = sx - side * 0.262
            Fb = lambda u, v, h, bx=bx: (bx + u, -0.300 + 0.35 * (v - 0.45) - h * 0.94, v + h * 0.33)
            parts.append(ti.plate('buckle', (-0.0165, 0.0165, 0.415, 0.485), 0.006, Fb, [(0.0, -0.010), (0.0012, 0.0080), (0.0045, 0.0110)], (0, -1, 0.3), nu=3, nv=5, back=0.022, material='plastic_black'))
            top = ti.plate('press', (-0.0125, 0.0125, -0.0095, 0.0095), 0.003, lambda u, v, h, bx=bx: (bx + u, -0.2860 + v, 0.4865 + h + 0.35 * v), ti.round_edge(0.0030, 0.0020), (0, 0, 1), nu=2, nv=2, material='button_red')
            parts.append(top)
            parts.append(assign_mat(web([(bx, -0.285, 0.425), (bx, -0.292, 0.36), (bx + side * 0.006, -0.312, 0.29)], np.tile(np.array([0, -1.0, 0.2]), (8, 1)), 8), 'webbing'))
            for x, l in ((side * 0.575, 0.0), (side * 0.125, 0.018)):
                pth = [(x, -1.420, 0.970), (x * 0.99, -1.372, 0.860), (x * 0.975, -1.318, 0.700), (x * 0.96, -1.272, 0.560), (x * 0.955, -1.235, 0.497), (x * 0.95, -1.12, 0.505 - l)]
                parts.append(assign_mat(web(pth, np.tile(np.array([0, 0.85, 0.5]), (18, 1)), 18), 'webbing'))
        self.objs['seat_belts'] = join(parts, name='seat_belts')
