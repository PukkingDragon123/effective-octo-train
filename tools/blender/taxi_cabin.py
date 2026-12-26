# Hero cabin parts of the taxi (what the first-person player looks at all night): soft worn seats
# and rear bench built on a CC BY seat sculpt (tools/blender/assets/seat_front.glb, see
# docs/credits/vehicle.md), a fused moulded steering wheel, a slim glass-mounted rearview mirror,
# thin sun visors folded flat, padded door-card inserts, stitched seams. Overrides the matching
# methods of taxi_interior.Interior; everything else (dash, cluster, console, pedals) stays there.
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
from taxi_interior import frame_matrix, quad, orient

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
        super().steering()
        # moulded pad and spokes fused into one soft body (voxel remesh), leather-wrapped rim with
        # finger swells and the rim seam
        old = self.objs['steering_wheel']
        delete(old)
        Wc = np.array(self.anchor['steeringWheel'])
        col = np.array([0.0, 0.949, -0.316])
        col /= np.linalg.norm(col)
        z_ax = -col
        x_ax = np.array([1.0, 0, 0])
        y_ax = np.cross(z_ax, x_ax)
        M = frame_matrix(Wc, x_ax, y_ax, z_ax)
        R = 0.184
        n = 108
        path, sc = [], []
        for k in range(n):
            a = 2 * math.pi * k / n
            path.append((R * math.cos(a), R * math.sin(a), 0.0))
            grip = math.exp(-((math.degrees(math.atan2(math.sin(a - 0.5), math.cos(a - 0.5)))) / 22) ** 2) + \
                math.exp(-((math.degrees(math.atan2(math.sin(a - math.pi + 0.5), math.cos(a - math.pi + 0.5)))) / 22) ** 2)
            sc.append(1.0 + 0.14 * grip + 0.012 * math.sin(a * 41) * grip)
        rim = sweep('rim', np.array(path), circle_profile(1.0, 16, rx=0.0148, ry=0.0132), closed_path=True,
                    normals=np.tile(np.array([0, 0, 1.0]), (n, 1)), scale=np.array(sc))
        seam = sweep('rimseam', np.array([(p[0] * (1 - 0.0136 * s / R), p[1] * (1 - 0.0136 * s / R), 0.004) for p, s in zip(path, sc)]),
                     circle_profile(0.0011, 6), closed_path=True, normals=np.tile(np.array([0, 0, 1.0]), (n, 1)))
        solids = []
        # pad: soft shield, wider at the top, domed; spokes flow out of it and dive into the rim
        pad_o = rounded_poly_2d([(-0.082, 0.040), (0.082, 0.040), (0.066, -0.066), (-0.066, -0.066)],
                                [0.022, 0.022, 0.026, 0.026], 8)
        pad = extrude_outline('padcore', pad_o, -0.012, 0.030, plane='XY')
        add_bevel(pad, 0.011, 4, angle=40)
        apply_modifiers(pad)
        solids.append(pad)
        for ang, w in ((-7, 0.040), (187, 0.040), (-58, 0.027), (238, 0.027)):
            a = math.radians(ang)
            d = np.array([math.cos(a), math.sin(a), 0.0])
            pts = resample(np.array([d * 0.040 + np.array([0, 0, 0.014]), d * 0.100 + np.array([0, 0, 0.007]),
                                     d * (R - 0.004)]), 10)
            solids.append(sweep('spk', pts, rrect_profile(w, 0.016, 0.0068, 4), scale=np.linspace(1.25, 0.82, 10),
                                normals=np.tile(np.array([0, 0, 1.0]), (10, 1)), cap=True))
        hub = lathe('hubcore', [(0.0, -0.062), (0.040, -0.062), (0.052, -0.03), (0.060, 0.0), (0.0, 0.004)], segments=32)
        solids.append(hub)
        core = join(solids, name='wheel_core')
        rm = core.modifiers.new('R', 'REMESH')
        rm.mode = 'VOXEL'
        rm.voxel_size = 0.0034
        sm = core.modifiers.new('S', 'SMOOTH')
        sm.factor = 0.5
        sm.iterations = 5
        apply_modifiers(core)
        # moulding groove around the horn pad and two thumb switches: pressed into the surface
        go = np.array(rounded_poly_2d([(-0.071, 0.031), (0.071, 0.031), (0.056, -0.056), (-0.056, -0.056)],
                                      [0.018, 0.018, 0.020, 0.020], 8))
        for v in core.data.vertices:
            if v.co.z < 0.010:
                continue
            q = np.array([v.co.x, v.co.y])
            dmin = float(np.min(np.linalg.norm(go - q, axis=1)))
            v.co.z -= 0.0032 * math.exp(-(dmin / 0.0026) ** 2)
            v.co.z += 0.0035 * max(0.0, 1 - (v.co.x / 0.07) ** 2) * max(0.0, 1 - ((v.co.y + 0.012) / 0.05) ** 2)
        core.data.update()
        reduce_to(core, 3400)
        wheel = join([rim, seam, core], name='steering_wheel')
        assign_mat(wheel, 'plastic_dash')
        wheel.data.shade_smooth()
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
        beads = []
        px, py = 0.0245, 0.0215

        def shoot(o, d, ok):
            hit = bvh.ray_cast(o, d, 0.7)
            if hit[0] is not None and ok(hit[0]):
                beads.append((hit[0].copy(), hit[1].copy()))
        for j in range(24):
            for i in range(-6, 7):
                x = (i + 0.5 * (j % 2)) * px
                if abs(x) > 0.152:
                    continue
                z = 0.60 + j * py * 0.98
                if z > 0.985:
                    continue
                shoot(Vector((sx + x, 0.25, z)), Vector((0, -1, 0)), lambda p: p.y < -0.28)
        for j in range(17):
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
    def door_cards(self):
        super().door_cards()
        # padded upholstered insert (same worn vinyl as the seats) with a sewn border and buttons'
        # worth of puff, between the armrest and the window sill
        for side in (1, -1):
            s = 'r' if side > 0 else 'l'
            for door, y0, y1 in (('f', -0.125, 0.70), ('r', -0.985, -0.275)):
                nm = f'doorcard_{door}{s}'
                z0, z1 = 0.678, 0.812
                nu, nv = 44, 10
                verts = []
                for i in range(nu + 1):
                    u = i / nu
                    y = lerp(y0, y1, u)
                    for j in range(nv + 1):
                        v = j / nv
                        z = lerp(z0, z1, v)
                        e = min(1.0, min(u, 1 - u) * (y1 - y0) / 0.028) * min(1.0, min(v, 1 - v) * (z1 - z0) / 0.028)
                        puff = 0.0125 * math.sin(math.pi / 2 * e) ** 0.7 if e > 0 else 0.0
                        # vertical tuck-and-roll channels
                        puff -= 0.0045 * e * math.exp(-((((y + 5) / 0.055) % 1 - 0.5) / 0.10) ** 2)
                        puff += 0.0025 * noise.noise(Vector((y * 11, z * 11, side * 3.0)))* e
                        verts.append((side * (0.6765 - puff), y, z))
                pad = new_mesh_obj('insert', verts, grid_faces(nu + 1, nv + 1), smooth=True)
                orient(pad, np.array([-side, 0, 0]))
                assign_mat(pad, 'vinyl_seat')
                card = self.objs[nm]
                self.objs[nm] = join([card, pad], name=nm)

    # ---------------------------------------------------------------------------------
    def mirror_visors_belts(self):
        # belts, buckles and the visor / mirror anchors come from the base class; its bulky mirror
        # head and thick visors are replaced
        super().mirror_visors_belts()
        for k in ('rearview_mount', 'rearview_mirror', 'mirror_rear_surface', 'sun_visor_driver', 'sun_visor_pass',
                  'sun_visor_driver_clip', 'sun_visor_pass_clip'):
            delete(self.objs.pop(k))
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
