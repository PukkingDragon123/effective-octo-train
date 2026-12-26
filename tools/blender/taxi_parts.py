# Taxi exterior detail parts: lamps (housing, reflector bowl, bulb, fluted lens), grille with
# an original fictional badge, bumper inserts, plate holders, mirrors, door handles, keyholes,
# side mouldings, fuel filler, wipers, wheels (tyre with tread, steel rim, vented hubcap),
# roof TAXI-METER sign on a gutter rack, antenna, mud flaps, exhaust, underbody, wells, tubs.
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix
import vlib
from vlib import (V, log, new_mesh_obj, grid_faces, sweep, lathe, tube, box, extrude_outline, resample,
                  rounded_poly_2d, rounded_rect_2d, rrect_profile, circle_profile, assign_mat, set_mats, mat, join,
                  lerp, clamp, smoothstep, recalc_normals, add_bevel, apply_modifiers, set_sharp_by_angle,
                  add_weighted_normals, finish_hard, add_solidify, planar_uv, delete, boolean, duplicate)
import taxi_body as tb


def _flip_if(ob, cond):
    if cond:
        recalc_normals(ob, inside=True)


def orient_out(ob, ref_dir):
    """Make face normals point along ref_dir on average."""
    me = ob.data
    if not len(me.polygons):
        return ob
    n = np.mean([p.normal[:] for p in me.polygons], axis=0)
    if np.dot(n, ref_dir) < 0:
        me.flip_normals()  # (recalculating an open sheet picks a side at random)
    return ob


class Parts:
    def __init__(self, E):
        self.E = E
        self.objs = {}

    # ---------------------------------------------------------------------------------
    # surface grids in W parameter space
    # ---------------------------------------------------------------------------------
    def wgrid(self, name, fn, s0, s1, t0, t1, ns, nt, inset, disp=None, t0f=None, t1f=None):
        """Grid over (s, t) on the body surface, pushed `inset` along -normal (+disp(i,j,s,t))."""
        E = self.E
        verts = []
        for i in range(ns + 1):
            s = lerp(s0, s1, i / ns)
            a = t0f(s) if t0f else t0
            b = t1f(s) if t1f else t1
            for j in range(nt + 1):
                t = lerp(a, b, j / nt)
                p = fn(s, t)
                loc, n = E.nearest(p)
                d = inset + (disp(i, j, s, t) if disp else 0.0)
                verts.append(np.array(loc) - np.array(n) * d)
        ob = new_mesh_obj(name, verts, grid_faces(ns + 1, nt + 1), smooth=True)
        return ob

    def frame_at(self, fn, s, t):
        """(point, normal, tangent_s, tangent_t) on the surface at (s, t)."""
        E = self.E
        p = np.array(fn(s, t))
        ps = np.array(fn(s + 0.004, t)) - np.array(fn(s - 0.004, t))
        pt = np.array(fn(s, t + 0.02)) - np.array(fn(s, t - 0.02))
        loc, n = E.nearest(p)
        n = np.array(n)
        ts = ps / np.linalg.norm(ps)
        tt = pt - n * np.dot(pt, n)
        tt /= np.linalg.norm(tt)
        return np.array(loc), n, ts, tt

    # ---------------------------------------------------------------------------------
    def build(self):
        self.mirrors()
        self.wipers()
        self.roof_sign()
        self.antenna_and_flaps()
        return self.objs

    # ---------------------------------------------------------------------------------
    # front: headlights, corner lamps, grille, badge
    # ---------------------------------------------------------------------------------
    def reflector(self, name, origin, axis, tx, ty, hw, hh, depth, f=None, nx=20, ny=10):
        """Rectangular paraboloid reflector bowl opening along -axis (toward the lens)."""
        axis = np.array(axis) / np.linalg.norm(axis)
        tx = np.array(tx) - axis * np.dot(tx, axis)
        tx /= np.linalg.norm(tx)
        ty = np.cross(axis, tx)
        if f is None:
            f = (hw * hw + hh * hh) / (4 * depth)
        verts = []
        for i in range(nx + 1):
            a = lerp(-hw, hw, i / nx)
            for j in range(ny + 1):
                b = lerp(-hh, hh, j / ny)
                z = (a * a + b * b) / (4 * f)
                verts.append(origin + tx * a + ty * b + axis * (depth - z))
        ob = new_mesh_obj(name, verts, grid_faces(nx + 1, ny + 1), smooth=True)
        orient_out(ob, -axis)
        assign_mat(ob, 'chrome')
        return ob

    def bulb(self, name, base, axis, r, length, amber=False):
        """Lathe bulb: metal socket + glass envelope + cap, axis pointing toward the lens."""
        axis = np.array(axis) / np.linalg.norm(axis)
        prof_metal = [(0.0, 0.0), (r * 1.25, 0.0), (r * 1.25, 0.006), (r * 0.95, 0.008), (r * 0.95, 0.012)]
        prof_glass = [(r * 0.9, 0.012), (r, 0.016), (r, length - r * 0.8), (r * 0.7, length - 0.15 * r),
                      (0.0, length)]
        m1 = lathe(name + '_m', prof_metal, segments=16, mat=mat('metal_steel'))
        m2 = lathe(name + '_g', prof_glass, segments=16, mat=mat('lens_amber' if amber else 'lens_clear'))
        ob = join([m1, m2], name=name)
        q = Vector((0, 0, 1)).rotation_difference(Vector(axis))
        ob.data.transform(Matrix.Translation(Vector(base)) @ q.to_matrix().to_4x4())
        return ob

    # ---------------------------------------------------------------------------------
    # ---------------------------------------------------------------------------------
    # ---------------------------------------------------------------------------------
    def plate(self, name, center, n, right):
        """Plate holder (black) + plate display quad with clean 0..1 UVs."""
        n = np.array(n) / np.linalg.norm(n)
        right = np.array(right) - n * np.dot(right, n)
        right /= np.linalg.norm(right)
        up = np.cross(n, right)
        w, h = 0.34, 0.15
        hold = rounded_rect_2d(-w / 2 - 0.012, -h / 2 - 0.012, w / 2 + 0.012, h / 2 + 0.012, 0.012, 4)
        hb = extrude_outline(name + '_holder', hold, -0.012, 0.0, plane='XY', mat=mat('plastic_black'))
        add_bevel(hb, 0.002, 2, angle=30)
        apply_modifiers(hb)
        set_sharp_by_angle(hb, 35)
        M = Matrix(((right[0], up[0], n[0], center[0]), (right[1], up[1], n[1], center[1]),
                    (right[2], up[2], n[2], center[2]), (0, 0, 0, 1)))
        hb.data.transform(M)
        hb.name = name + '_holder'
        verts = [center - right * w / 2 - up * h / 2 + n * 0.002, center + right * w / 2 - up * h / 2 + n * 0.002,
                 center + right * w / 2 + up * h / 2 + n * 0.002, center - right * w / 2 + up * h / 2 + n * 0.002]
        q = new_mesh_obj(name, verts, [(0, 1, 2, 3)], smooth=False,
                         uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        assign_mat(q, 'plate')
        # embossed rim on the plate (a thin raised border)
        rim_path = [center + right * a + up * b + n * 0.0025 for a, b in rounded_rect_2d(-w / 2 + 0.006, -h / 2 + 0.006,
                                                                                        w / 2 - 0.006, h / 2 - 0.006, 0.008, 3)]
        rim = sweep(name + '_rim', np.array(rim_path), circle_profile(0.0012, 6), normals=np.tile(n, (len(rim_path), 1)),
                    closed_path=True)
        assign_mat(rim, 'plate')
        bolts = []
        for a in (-0.11, 0.11):
            b = lathe('bolt', [(0, 0.0), (0.006, 0.0), (0.0062, 0.0015), (0.004, 0.003), (0.0, 0.0032)], segments=12)
            b.data.transform(Matrix.Translation(Vector(center + right * a + up * 0.052 + n * 0.0022)) @
                             Vector((0, 0, 1)).rotation_difference(Vector(n)).to_matrix().to_4x4())
            bolts.append(b)
        bb = join(bolts, name=name + '_bolts')
        assign_mat(bb, 'metal_steel')
        holder = join([hb, rim, bb], name=name + '_holder')
        return {name: q, name + '_holder': holder}

    # ---------------------------------------------------------------------------------
    def mirrors(self):
        E = self.E
        D = E.dlo
        for side in (1, -1):
            sfx = 'r' if side > 0 else 'l'
            # sail centre
            ys, zs = D['sail_y'] + 0.06, D['belt'][0] + 0.045
            loc, n = E.surf_x(ys, zs, side)
            base = np.array(loc)
            # head low and a little rearward: seen through the side glass under the A-pillar from driverEye
            head_c = base + np.array([side * 0.118, -0.04, -0.02])
            W_, H_, Dp = 0.175, 0.102, 0.072
            # face outline (superellipse) in local (lateral, up)
            secs = []
            nsec = 40
            prof = []
            for k in range(nsec):
                a = 2 * math.pi * k / nsec
                c, s = math.cos(a), math.sin(a)
                x = W_ / 2 * np.sign(c) * abs(c) ** (2 / 4.0)
                z = H_ / 2 * np.sign(s) * abs(s) ** (2 / 4.0)
                prof.append((x, z))
            # loft along +Y (forward): rim at y=0 (rear face), dome to the front
            stations = [(0.0, 1.0, 0.0), (0.004, 1.012, 0.0), (0.014, 1.012, 0.0), (0.03, 0.985, 0.004),
                        (0.048, 0.92, 0.008), (0.062, 0.78, 0.012), (0.070, 0.52, 0.016), (0.0735, 0.0, 0.018)]
            verts = []
            for dy, sc, lift in stations:
                for x, z in prof:
                    verts.append((x * sc, dy, z * sc + lift))
            faces = grid_faces(len(stations), nsec, closed_v=True)
            # inner cup (the glass recess) from rim inward
            rim_in = [(0.0, 0.94, 0.0), (0.010, 0.93, 0.0)]
            base_i = len(verts)
            for dy, sc, lift in rim_in:
                for x, z in prof:
                    verts.append((x * sc, dy, z * sc))
            faces += [(base_i + i + j * nsec, base_i + (i + 1) % nsec + j * nsec,
                       base_i + (i + 1) % nsec + (j + 1) * nsec, base_i + i + (j + 1) * nsec)
                      for j in range(1) for i in range(nsec)]
            # connect outer rim (station 0) to inner rim 0
            faces += [(i, (i + 1) % nsec, base_i + (i + 1) % nsec, base_i + i) for i in range(nsec)]
            housing = new_mesh_obj(f'mirror_housing_{sfx}', verts, faces, smooth=True)
            recalc_normals(housing)
            # glass (flat reflector quad-ish disc) recessed in the cup
            gl_verts = [(x * 0.925, 0.006, z * 0.925) for x, z in prof] + [(0.0, 0.006, 0.0)]
            gl_faces = [(i, nsec, (i + 1) % nsec) for i in range(nsec)]
            glass = new_mesh_obj(f'mirror_{"right" if side > 0 else "left"}_surface', gl_verts, gl_faces, smooth=False)
            uvs = []
            for f in glass.data.polygons:
                for vi in f.vertices:
                    v = glass.data.vertices[vi].co
                    uvs.append(((v.x / (W_ * 0.925) + 0.5), (v.z / (H_ * 0.925) + 0.5)))
            uvl = glass.data.uv_layers.new(name='UVMap')
            uvl.data.foreach_set('uv', np.array(uvs, np.float32).ravel())
            # glass faces backward (-Y)
            orient_out(glass, np.array([0, -1, 0]))
            assign_mat(glass, 'mirror')
            # arm: from sail to head
            arm_path = [base + np.array([side * 0.004, 0.0, 0.0]), base + np.array([side * 0.05, 0.008, 0.03]),
                        head_c + np.array([-side * 0.06, 0.03, -0.01])]
            arm_path = resample(np.array(arm_path), 10)
            arm = sweep(f'mirror_arm_{sfx}', arm_path, rrect_profile(0.034, 0.05, 0.012, 3),
                        scale=np.linspace(1.15, 0.8, 10), cap=True)
            foot = extrude_outline('mfoot', rounded_rect_2d(-0.035, -0.03, 0.035, 0.03, 0.012, 4), -0.006, 0.004,
                                   plane='XY')
            q = Vector((0, 0, 1)).rotation_difference(Vector(n))
            foot.data.transform(Matrix.Translation(Vector(base)) @ q.to_matrix().to_4x4())
            # place head: toe-out a little and face backward
            rot = Matrix.Rotation(math.radians(-7 * side), 4, 'Z')
            T = Matrix.Translation(Vector(head_c)) @ rot
            housing.data.transform(T)
            glass.data.transform(T)
            shell = join([housing, arm, foot], name=f'mirror_housing_{sfx}')
            assign_mat(shell, 'plastic_black')
            self.objs[shell.name] = shell
            self.objs[glass.name] = glass
            E.__dict__.setdefault('mirror_pos', {})[side] = head_c

    # ---------------------------------------------------------------------------------
    # ---------------------------------------------------------------------------------
    def wipers(self):
        E = self.E
        wsb = E.g.wsb
        for nm, xp, length in (('wiper_r', 0.50, 0.46), ('wiper_l', -0.07, 0.44)):
            # spindle on the cowl just below the glass
            yb = 0.978 - 0.098 * (abs(xp) / 0.64) ** 2.2
            pv = np.array([xp, yb + 0.03, tb.T_hood(xp, yb + 0.03) + 0.012])
            # arm direction: toward -x along the base, lying on the glass
            p_tip = np.array([xp - length, 0.0, 0.0])
            yb2 = 0.978 - 0.098 * (abs(p_tip[0]) / 0.64) ** 2.2
            p_tip[1] = yb2 - 0.05
            loc, n = E.nearest(np.array([p_tip[0], p_tip[1], 0.95]))
            ptip = np.array(loc) + np.array(n) * 0.016
            nrm = np.array(E.nearest(pv)[1])
            parts = []
            cap = lathe(nm + '_cap', [(0.0, 0.0), (0.016, 0.0), (0.017, 0.006), (0.014, 0.016), (0.0, 0.019)],
                        segments=20)
            cap.data.transform(Matrix.Translation(Vector(pv)) @
                               Vector((0, 0, 1)).rotation_difference(Vector(nrm)).to_matrix().to_4x4())
            parts.append(cap)
            # arm: stamped channel, tapering
            arm_pts = resample(np.array([pv + nrm * 0.014, pv + (ptip - pv) * 0.18 + nrm * 0.02,
                                         pv + (ptip - pv) * 0.6 + nrm * 0.006, ptip]), 18)
            prof = [(-0.004, -0.008), (0.004, -0.008), (0.005, -0.006), (0.005, 0.006), (0.004, 0.008),
                    (-0.004, 0.008), (-0.004, 0.006), (0.002, 0.006), (0.002, -0.006), (-0.004, -0.006)]
            arm = sweep(nm + '_arm', arm_pts, prof, normals=np.tile(nrm, (18, 1)), scale=np.linspace(1.0, 0.62, 18),
                        cap=True, smooth=False)
            parts.append(arm)
            # blade: carrier along the glass base direction, centred near the arm tip
            d = np.array([1.0, 0.0, 0.0])
            bl_len = 0.40 if nm == 'wiper_r' else 0.42
            c = ptip
            bpts = []
            for k in range(24):
                x = lerp(-bl_len / 2, bl_len / 2, k / 23)
                q = c + d * x
                loc, nn = E.nearest(q)
                bpts.append(np.array(loc) + np.array(nn) * 0.009)
            bpts = np.array(bpts)
            bn = np.array([E.nearest(q)[1] for q in bpts])
            carrier = sweep(nm + '_carrier', bpts, [(-0.002, -0.005), (0.004, -0.0045), (0.006, 0.0), (0.004, 0.0045),
                                                    (-0.002, 0.005)], normals=bn, cap=True, smooth=False,
                            scale=0.8 + 0.25 * np.sin(np.linspace(0, math.pi, 24)))
            rubber = sweep(nm + '_rubber', bpts - bn * 0.007, [(0.0, -0.0018), (0.004, -0.0018), (0.004, 0.0018),
                                                               (0.0, 0.0018), (-0.0035, 0.0003), (-0.0035, -0.0003)],
                           normals=bn, cap=True, smooth=False)
            # yokes: two secondary bridges
            yokes = []
            for a0 in (-0.33, 0.33):
                i0 = int((0.5 + a0) * 23)
                pth = resample(np.array([bpts[max(i0 - 4, 0)] + bn[i0] * 0.002, bpts[i0] + bn[i0] * 0.008,
                                         bpts[min(i0 + 4, 23)] + bn[i0] * 0.002]), 8)
                yokes.append(sweep(nm + '_yoke', pth, rrect_profile(0.004, 0.007, 0.0015, 2), cap=True))
            parts += [carrier] + yokes
            ob = join(parts, name=nm)
            assign_mat(ob, 'paint_black')
            rb = rubber
            assign_mat(rb, 'rubber')
            ob = join([ob, rb], name=nm)
            self.objs[nm] = ob
            ob['_pivot'] = list(pv)
            ob['_axis'] = list(nrm)

    # ---------------------------------------------------------------------------------
    # ---------------------------------------------------------------------------------
    def roof_sign(self):
        """TAXI-METER box sign on a two-bar gutter rack."""
        E = self.E
        yc = -0.33
        zr = tb.T_roof(0, yc)
        L, D, Hs = 0.64, 0.17, 0.145
        # trapezoid wedge profile (y, z): base wider, top narrower; ends rounded in plan
        prof = [(-D / 2, 0.0), (D / 2, 0.0), (D / 2 - 0.022, Hs), (-D / 2 + 0.022, Hs)]
        prof = rounded_poly_2d(prof, [0.006, 0.006, 0.012, 0.012], 4)
        body_parts = []
        # loft along x with rounded ends
        n_x = 28
        xs = np.linspace(-L / 2, L / 2, n_x)
        secs = []
        for x in xs:
            e = abs(x) / (L / 2)
            shrink = 1.0 - (0.0 if e < 0.92 else ((e - 0.92) / 0.08) ** 2 * 0.25)
            secs.append([(x, y * shrink, z * (1.0 if e < 0.92 else 1 - ((e - 0.92) / 0.08) ** 2 * 0.06))
                         for y, z in prof])
        verts = [p for s in secs for p in s]
        m = len(prof)
        faces = grid_faces(n_x, m, closed_v=True)
        ob = new_mesh_obj('roof_sign', verts, faces, smooth=True)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)
        bm.to_mesh(ob.data)
        bm.free()
        recalc_normals(ob)
        set_sharp_by_angle(ob, 40)
        assign_mat(ob, 'sign_panel')
        ob.data.transform(Matrix.Translation((0, yc, zr + 0.055)))
        # UVs: front face (+Y side faces) / back face planar; good enough for a canvas texture
        planar_uv(ob, (1, 0, 0), (0, 0, 1))
        # base tray + text letters (raised, on both inclined faces)
        tray = extrude_outline('sign_tray', rounded_rect_2d(-L / 2 - 0.01, -D / 2 - 0.01, L / 2 + 0.01, D / 2 + 0.01,
                                                            0.02, 6), 0.0, 0.022, plane='XY', mat=mat('plastic_black'))
        add_bevel(tray, 0.003, 2, angle=30)
        apply_modifiers(tray)
        tray.data.transform(Matrix.Translation((0, yc, zr + 0.035)))
        txt = []
        for face_sign in (1, -1):
            t = self.text_mesh('TAXI-METER', 0.060, 0.0016)
            # place on the inclined face: face normal tilted ~8.6 deg up from +-Y
            ang = math.atan2(0.022, Hs)
            Mrot = Matrix.Rotation(math.pi / 2 - ang * 1.0, 4, 'X') if face_sign > 0 else \
                Matrix.Rotation(math.pi / 2 - ang, 4, 'X')
            t.data.transform(Matrix.Translation((0, 0, 0)))
            # build in local: text in XY plane facing +Z -> rotate to face -Y (rear) or +Y (front)
            R = Matrix.Rotation(math.pi / 2 - ang, 4, 'X') if face_sign < 0 else \
                Matrix.Rotation(-(math.pi / 2 - ang), 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Z')
            t.data.transform(R)
            yoff = face_sign * (D / 2 - 0.011 + 0.0012)
            t.data.transform(Matrix.Translation((0, yc + yoff, zr + 0.055 + Hs * 0.5)))
            txt.append(t)
        letters = join(txt, name='sign_letters')
        assign_mat(letters, 'sign_text')
        self.objs['roof_sign'] = ob
        self.objs['roof_sign_base'] = join([tray, letters], name='roof_sign_base')

    @staticmethod
    def text_mesh(s, size, depth):
        cu = bpy.data.curves.new('txt', 'FONT')
        cu.body = s
        cu.size = size
        cu.align_x = 'CENTER'
        cu.align_y = 'CENTER'
        cu.extrude = depth
        cu.resolution_u = 2
        ob = bpy.data.objects.new('txt', cu)
        vlib.link(ob)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
        m = bpy.data.objects.new('txtm', me)
        vlib.link(m)
        bpy.data.objects.remove(ob, do_unlink=True)
        # bold-ish: stretch x slightly
        me.transform(Matrix.Diagonal((0.92, 1.0, 1.0, 1.0)))
        return m

    # ---------------------------------------------------------------------------------
    def antenna_and_flaps(self):
        E = self.E
        x, y = -0.705, 0.93
        z = tb.T_hood(x, y)
        base = lathe('ant_base', [(0.0, 0.0), (0.014, 0.0), (0.0145, 0.004), (0.01, 0.012), (0.006, 0.02),
                                  (0.0, 0.021)], segments=20)
        secs = []
        h0 = 0.02
        for r0, ln in ((0.0032, 0.25), (0.0024, 0.25), (0.0016, 0.24)):
            secs.append(lathe('ant', [(0.0, h0), (r0, h0), (r0, h0 + ln), (r0 * 0.6, h0 + ln + 0.002), (0.0, h0 + ln + 0.002)],
                              segments=10))
            h0 += ln
        tip = lathe('ant_tip', [(0.0, h0), (0.003, h0 + 0.002), (0.0032, h0 + 0.006), (0.0, h0 + 0.008)], segments=10)
        ant = join([base] + secs + [tip], name='antenna')
        ant.data.transform(Matrix.Translation((x, y, z - 0.002)) @ Matrix.Rotation(math.radians(-14), 4, 'X'))
        assign_mat(ant, 'chrome')
        self.objs['antenna'] = ant
        flaps = []
        for side in (1, -1):
            for yy in (tb.AXF - 0.375, tb.AXR - 0.37):
                sh = [(-0.085, 0.0), (0.085, 0.0), (0.09, 0.19), (-0.09, 0.19)]
                sh = rounded_poly_2d(sh, [0.01, 0.01, 0.0, 0.0], 3)
                f = extrude_outline('flap', sh, -0.003, 0.003, plane='XZ')
                add_bevel(f, 0.0012, 1, angle=30)
                apply_modifiers(f)
                f.data.transform(Matrix.Translation((side * 0.735, yy, 0.105)) @ Matrix.Rotation(math.radians(-6), 4, 'X'))
                flaps.append(f)
        fl = join(flaps, name='mud_flaps')
        assign_mat(fl, 'rubber')
        self.objs['mud_flaps'] = fl

    # ---------------------------------------------------------------------------------
