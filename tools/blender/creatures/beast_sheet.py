# Contact sheet of a GLB / blend from several cameras (Cycles CPU, low samples), to judge sources and builds.
#   blender -b --factory-startup -P beast_sheet.py -- <in.glb> <out.jpg> [--views 90/5,0/5] [--res 480]
#        [--clay] [--focus x,y,z,r] [--samples 16] [--anim clip:t,clip:t] [--hide regex]
# Blender axes: Z up. A view is the camera azimuth in degrees (0 = camera at -Y, 90 = camera at +X), optional
# /elevation, e.g. 30/20. (glTF -Z forward comes in as +Y, so the front of a finished monster is view 180.)
import bpy, sys, math, os, re, argparse
from mathutils import Vector
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
p = argparse.ArgumentParser()
p.add_argument('inp'); p.add_argument('out'); p.add_argument('--views', default='90/5,0/5,45/20,200/20')
p.add_argument('--res', type=int, default=480); p.add_argument('--aspect', type=float, default=1.25)
p.add_argument('--clay', action='store_true'); p.add_argument('--focus'); p.add_argument('--samples', type=int, default=16)
p.add_argument('--anim'); p.add_argument('--hide'); p.add_argument('--cols', type=int, default=2); p.add_argument('--light', type=float, default=1.0)
a = p.parse_args(argv)

if a.inp.endswith('.blend'):
    bpy.ops.wm.open_mainfile(filepath=a.inp)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=a.inp)
sc = bpy.context.scene
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
    elif a.hide and re.search(a.hide, o.name): o.hide_render = True
for o in sc.objects:
    if o.name.startswith('Icosphere'): o.hide_render = True
ms = [o for o in sc.objects if o.type == 'MESH' and not o.hide_render]
if a.clay:
    m = bpy.data.materials.new('clay'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.42, .40, .38, 1); b.inputs['Roughness'].default_value = .55
    for o in ms:
        o.data.materials.clear(); o.data.materials.append(m)
print('OBJECTS', [(o.name, len(o.data.polygons), [m.name for m in o.data.materials if m]) for o in ms][:20])
print('IMAGES', [(i.name, tuple(i.size)) for i in bpy.data.images][:20])
print('ACTIONS', [x.name for x in bpy.data.actions][:40])

def bounds():
    dg = bpy.context.evaluated_depsgraph_get(); lo = np.full(3, 1e9); hi = -lo
    for o in ms:
        e = o.evaluated_get(dg); me = e.to_mesh(); n = len(me.vertices)
        if n:
            c = np.empty(n * 3); me.vertices.foreach_get('co', c); c = c.reshape(-1, 3); M = np.array(e.matrix_world); c = c @ M[:3, :3].T + M[:3, 3]
            lo = np.minimum(lo, c.min(0)); hi = np.maximum(hi, c.max(0))
        e.to_mesh_clear()
    return lo, hi
lo, hi = bounds(); print('BOUNDS', lo.round(3), hi.round(3))
if a.focus:
    f = [float(v) for v in a.focus.split(',')]; C = Vector(f[:3]); Rr = f[3]
else:
    C = Vector((lo + hi) / 2); Rr = float(np.linalg.norm(hi - lo)) / 2

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = a.samples; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
sc.view_settings.view_transform = 'AgX'
sc.render.resolution_x = int(a.res * a.aspect); sc.render.resolution_y = a.res; sc.render.image_settings.file_format = 'PNG'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.055, .06, .07, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.2 * a.light
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60
rig = bpy.data.objects.new('rig', None); sc.collection.objects.link(rig)
def light(loc, size, en, col):
    l = bpy.data.lights.new('l', 'AREA'); l.size = size * Rr; l.energy = en * Rr * Rr * a.light; l.color = col
    o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.parent = rig; o.location = Vector(loc) * Rr
    o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
light((-1.6, -2.2, 2.0), 1.0, 130, (1, .93, .84)); light((2.6, -.4, .8), 1.6, 26, (.75, .85, 1)); light((.8, 2.6, 1.8), .8, 110, (.8, .88, 1))
rig.location = C
fr = []
anims = [None]
if a.anim:
    anims = [(s.split(':')[0], float(s.split(':')[1])) for s in a.anim.split(',')]
k = 0
for an in anims:
    if an:
        for ob in sc.objects:
            if ob.type == 'ARMATURE':
                ob.animation_data_create(); ac = bpy.data.actions.get(an[0]) or next(x for x in bpy.data.actions if x.name.startswith(an[0]))
                for t in ob.animation_data.nla_tracks: t.mute = True
                ob.animation_data.action = ac
                f0, f1 = ac.frame_range; fr_ = f0 + (f1 - f0) * an[1]; sc.frame_set(int(fr_), subframe=fr_ % 1)
    for v in a.views.split(','):
        q = v.split('/'); az = math.radians(float(q[0])); el = math.radians(float(q[1]) if len(q) > 1 else 5)
        d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        dist = Rr * 60 * a.aspect / 18 * (1.0 if a.focus else .86)
        cam.location = C + d * dist; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.data.clip_end = dist * 10; cam.data.clip_start = dist * .01
        rig.rotation_euler = (0, 0, az)
        f = a.out + f'.{k}.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); fr.append(f); k += 1
ims = []
for f in fr:
    im = bpy.data.images.load(f); x = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(x); ims.append(x.reshape(im.size[1], im.size[0], 4)); os.remove(f)
cols = min(a.cols, len(ims)); rows = (len(ims) + cols - 1) // cols; hh, ww = ims[0].shape[:2]
S = np.zeros((rows * hh, cols * ww, 4), np.float32); S[..., 3] = 1
for i, x in enumerate(ims):
    r, c = i // cols, i % cols; S[(rows - 1 - r) * hh:(rows - r) * hh, c * ww:(c + 1) * ww] = x
o = bpy.data.images.new('sheet', cols * ww, rows * hh); o.pixels.foreach_set(S.ravel()); o.filepath_raw = a.out; o.file_format = 'JPEG'; o.save()
print('SHEET', a.out)
