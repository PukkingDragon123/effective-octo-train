# What the player sees from the driver's eye: share of the screen per part, plus a class map PNG.
#
#   blender -b --factory-startup -P tools/blender/driver_view.py -- taxi.glb [--eye x,y,z] [--pitch deg]
#           [--yaw deg] [--fov 72] [--out map.png] [--w 320]
#
# Blender frame (X right, Y forward, Z up); eye defaults to the driverEye anchor. 16:9, vertical FOV.
import sys
import math
import numpy as np
import bpy
from mathutils import Vector, Matrix

COL = {'windshield': (0.35, 0.6, 0.95), 'side glass': (0.25, 0.42, 0.7), 'mirrors': (1, 1, 0.3), 'headliner': (0.8, 0.45, 0.3),
       'visor': (0.95, 0.65, 0.4), 'header/pillars': (0.6, 0.3, 0.2), 'dash': (0.25, 0.25, 0.25), 'wheel': (0.1, 0.1, 0.1),
       'door': (0.45, 0.35, 0.3), 'mirror body': (0.5, 0.5, 0.1), 'bonnet/body': (0.2, 0.65, 0.3), 'gauges': (1, 0.5, 0.1),
       'other': (0.6, 0.6, 0.6), 'seats': (0.4, 0.3, 0.6)}


def classify(name, mat, loc):
    n = name.split('.')[0]
    if n.startswith('mirror_'):
        return 'mirrors'
    if n == 'rearview_mirror':
        return 'mirror body'
    if n.startswith('sun_visor'):
        return 'visor'
    if n == 'steering_wheel':
        return 'wheel'
    if n.startswith(('gauge', 'needle', 'cluster_glass')):
        return 'gauges'
    if n.startswith('door'):
        return 'door'
    if n in ('body', 'hood') or n.startswith(('wiper', 'light', 'trunk')):
        return 'bonnet/body'
    if n == 'interior' or n.startswith(('dome', 'meter', 'vacant', 'glove', 'radio', 'head')):
        if 'headliner' in mat:
            return 'headliner'
        if loc.z > 0.98 and 'dash' in mat:
            return 'header/pillars'
        if 'seat' in mat:
            return 'seats'
        return 'dash'
    return 'other'


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = {'pitch': -2.3, 'yaw': 0.0, 'fov': 72.0, 'w': 320, 'out': None, 'eye': None}
    for i in range(1, len(a), 2):
        k = a[i][2:]
        opt[k] = a[i + 1] if k in ('out', 'eye') else float(a[i + 1])
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=a[0])
    bpy.context.view_layer.update()
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    eye = Vector([float(v) for v in opt['eye'].split(',')]) if opt['eye'] else bpy.data.objects['driverEye'].matrix_world.translation.copy()
    W = int(opt['w'])
    H = W * 9 // 16
    t = math.tan(math.radians(opt['fov']) / 2)
    R = Matrix.Rotation(math.radians(opt['yaw']), 3, 'Z') @ Matrix.Rotation(math.radians(opt['pitch']), 3, 'X')
    img = np.zeros((H, W, 4), np.float32)
    img[..., 3] = 1
    cnt = {}
    top = {}
    for j in range(H):
        for i in range(W):
            d = R @ Vector(((2 * (i + .5) / W - 1) * t * 16 / 9, 1.0, (2 * (j + .5) / H - 1) * t))
            d.normalize()
            o = eye.copy()
            cls = None
            shade = 1.0
            glass = None
            for _ in range(10):
                hit, loc, nrm, idx, ob, _m = sc.ray_cast(dg, o, d, distance=30)
                if not hit:
                    break
                nm = ob.name.split('.')[0]
                if nm.startswith('glass_'):
                    if glass is None:
                        glass = 'windshield' if nm == 'glass_windshield' else 'side glass'
                    o = loc + d * 0.0015
                    continue
                m = ob.data.materials[ob.data.polygons[idx].material_index].name if ob.data.materials else ''
                if glass and not nm.startswith('mirror_') and nm not in ('hood',) and glass == 'windshield':
                    break   # wipers / cowl / bonnet seen through the glass count as glass
                if nm == 'cluster_glass':
                    o = loc + d * 0.0015
                    continue
                cls = classify(ob.name, m, loc)
                if glass and cls == 'bonnet/body':
                    cls = None if glass == 'side glass' else 'bonnet/body'
                shade = 0.35 + 0.65 * abs(nrm.dot(d))
                break
            key = cls or glass or 'open'
            if key == 'bonnet/body' and glass == 'windshield':
                cnt['bonnet through glass'] = cnt.get('bonnet through glass', 0) + 1
                key2 = 'windshield'
            else:
                key2 = key
            cnt[key2] = cnt.get(key2, 0) + 1
            c = COL.get(key, (0.35, 0.6, 0.95))
            img[j, i, :3] = [v * shade for v in c]
            if abs(i - W / 2) < 1 and key2 in ('windshield',):
                top.setdefault('lo', j / H)
                top['hi'] = j / H
    n = W * H
    print('VIEW eye', tuple(round(v, 3) for v in eye), 'pitch', opt['pitch'], ' '.join(
        f'{k}={100 * v / n:.1f}%' for k, v in sorted(cnt.items(), key=lambda x: -x[1])))
    print('VIEW centre column glass from', round(1 - top.get('hi', 0), 3), 'to', round(1 - top.get('lo', 0), 3), '(0 = top of the screen); horizon at',
          round(0.5 - math.tan(math.radians(-opt['pitch'])) / t / 2, 3))
    if opt['out']:
        im = bpy.data.images.new('m', W, H)
        im.pixels.foreach_set(img.ravel())
        im.filepath_raw = opt['out']
        im.file_format = 'PNG'
        im.save()


main()
