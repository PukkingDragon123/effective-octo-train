# The old motorbike of the intro ride -> public/assets/vehicle/moto.glb
#
#   blender -b --factory-startup -P tools/blender/build_moto.py -- [--out DIR] [--nopack]
#
# Geometry and textures come from "Old motorcycle" by Silversem (CC BY, docs/credits/vehicle.md): geometry in
# assets/moto.glb, the maps (emblem removed, paint aged with CC0 scans) in assets/moto_*.jpg. This script only
# groups the parts into the node contract of src/vehicle/Motorcycle.js, thins them out, gives them the lens
# sheet of the taxi's lamps and bakes corner shade and road dirt into the vertex colours.
# Blender frame: X right, Y forward, Z up, wheels on z = 0.
import os
import sys
import time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import vlib
import weather
import taxi_shell as ts
from vlib import log, join, set_origin, parent_keep, empty, set_pivot_props

GROUND, X0 = 0.044, 0.165                                   # source frame: +X forward, tyres at z = -GROUND
HEAD = (0.0, 0.360, 0.840)                                  # steering head (on the axis)
STEER = (0.0, 0.438, -0.899)                                # axis pointing down to the front axle
THIN = {'Object_148': 0.22, 'Object_146': 0.5, 'Object_138': 0.4, 'Object_140': 0.4, 'Object_81': 0.45, 'Object_24': 0.5,
        'Object_72': 0.6, 'Object_132': 0.6, 'Object_134': 0.65, 'Object_26': 0.62, 'Object_83': 0.62}
LENS, TAIL = 'Object_79', 'Object_121'
CELL = {LENS: (0.121, 0.127, 0.108), TAIL: (0.518, 0.182, 0.055)}       # round clear lens / red lens in lamps_albedo.jpg


def main():
    t0 = time.time()
    a = vlib.args_after_dashes()
    out = a[a.index('--out') + 1] if '--out' in a else os.path.join(vlib.REPO if hasattr(vlib, 'REPO') else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), '..', '..'), 'public', 'assets', 'vehicle')
    vlib.reset_scene()
    parts = {}
    for o in ts.load('moto.glb'):
        if o.type != 'MESH':
            continue
        n = o.name.split('.')[0]
        r = THIN.get(n, 0.55 if len(o.data.polygons) == 108 else None)
        if r:
            m = o.modifiers.new('Dec', 'DECIMATE')
            m.ratio = r
            m.use_collapse_triangulate = True
            vlib.apply_modifiers(o)
        s = ts.Soup.of(o, 'trim', n)
        s.P = np.stack([-s.P[..., 1], s.P[..., 0] - X0, s.P[..., 2] + GROUND], -1)
        s.N = np.stack([-s.N[..., 1], s.N[..., 0], s.N[..., 2]], -1)
        parts[n] = s
        vlib.delete(o)
    for n, (u, v, r) in CELL.items():
        s = parts[n]
        s.m[:] = 'lamp'
        c = (s.P.reshape(-1, 3).min(0) + s.P.reshape(-1, 3).max(0)) / 2
        q = (s.P - c) / np.abs(s.P - c).reshape(-1, 3).max(0)
        s.U = np.stack([u + q[..., 0] * r, v + q[..., 2] * r], -1)

    def box(s):
        q = s.P.reshape(-1, 3)
        return q.min(0), q.max(0)
    group = {}
    for n, s in parts.items():
        lo, hi = box(s)
        round_ = np.ptp([lo[1], hi[1]]) > 0.6 and np.ptp([lo[2], hi[2]]) > 0.6
        spoke = len(s.P) < 80 and hi[0] - lo[0] < 0.07 and hi[2] < 0.6 and np.ptp([lo[2], hi[2]]) > 0.1
        front = lo[1] > 0.18
        if n == LENS:
            g = 'light_head'
        elif n == TAIL:
            g = 'light_tail'
        elif round_ or spoke or n in ('Object_60', 'Object_117'):
            g = 'wheel_f' if front else 'wheel_r'
        else:
            g = 'handlebar' if front else 'body'
        group.setdefault(g, []).append(s)
    allp = ts.Soup.cat(list(parts.values()))
    bvh = BVHTree.FromPolygons([tuple(p) for p in allp.P.reshape(-1, 3)],
                               [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(allp.P))])
    ob = {}
    for g, l in group.items():
        s = ts.Soup.cat(l)
        shade = ts.Shell.dust(s.P, s.N, ts.ambient(s.P, s.N, bvh, dist=0.16)) if g[:5] != 'light' else np.ones((len(s.P), 3, 3), np.float32)
        ob[g] = s.mesh(g, shade)
    mid = lambda o: sum((Vector(b) for b in o.bound_box), Vector()) / 8
    for w in ('wheel_f', 'wheel_r'):
        c = mid(ob[w])
        set_origin(ob[w], (0.0, c.y, c.z))
        set_pivot_props(ob[w], (-1, 0, 0), None, 'spin')         # +angle = rolling forward
        log(w, tuple(round(v, 3) for v in c), 'radius', round(ob[w].dimensions.z / 2, 3))
    set_origin(ob['handlebar'], HEAD)
    set_pivot_props(ob['handlebar'], tuple(-v for v in STEER), (-38, 38), 'steer')
    hl = mid(ob['light_head'])
    set_origin(ob['light_head'], hl)
    set_origin(ob['light_tail'], mid(ob['light_tail']))
    root = empty('moto', (0, 0, 0))
    for k in ('body', 'handlebar', 'wheel_r', 'light_tail'):
        parent_keep(ob[k], root)
    for k in ('wheel_f', 'light_head'):
        parent_keep(ob[k], ob['handlebar'])
    bars = parts['Object_72'].P.reshape(-1, 3)
    grip = bars[np.abs(bars[:, 0]) > np.abs(bars[:, 0]).max() - 0.09].mean(0)
    gx, hb = np.abs(bars[:, 0]).max() - 0.05, ob['handlebar']
    E = {'seat': ((0.0, -0.27, 0.760), root), 'footL': ((-0.205, -0.10, 0.300), root), 'footR': ((0.205, -0.10, 0.300), root),
         'eye': ((0.0, -0.20, 1.40), root), 'handleL': ((-gx, grip[1], grip[2]), hb), 'handleR': ((gx, grip[1], grip[2]), hb),
         'headlight': (tuple(hl + Vector((0, 0.02, 0))), hb)}
    empties = []
    for k, (p, par) in E.items():
        e = empty(k, p)
        e['anchor'] = k
        parent_keep(e, par)
        empties.append(e)
    tot = sum(vlib.tri_count(o) for o in ob.values())
    log('moto tris', tot, {k: vlib.tri_count(o) for k, o in ob.items()})
    weather.remap_export(list(ob.values()))
    glb = os.path.join(out, 'moto.glb')
    vlib.export_glb(glb, [root] + list(ob.values()) + empties, colors=True)
    A = lambda n: os.path.join(ts.ASSETS, n)
    weather.inject_textures(glb, {'moto': (A('moto_albedo.jpg'), A('moto_orm.jpg'), A('moto_normal.jpg')),
                                  'lamp': (A('lamps_albedo.jpg'), None, None, A('lamps_emissive.jpg'))},
                            {'trim': 'moto', 'lamp': 'lamp'}, extras={'generator': 'tools/blender/build_moto.py', 'tris': int(tot)})
    vlib.rename_anchor_nodes(glb)
    if '--nopack' not in a:
        import build_taxi
        build_taxi.pack_glb(glb)
    log('exported', glb, os.path.getsize(glb) // 1024, 'KB', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    main()
