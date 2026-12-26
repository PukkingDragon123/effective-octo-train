# Orthographic references with a labelled grid, for reading landmarks (several views in one run):
#   beast_ortho.py -- in.glb|.blend out_prefix res "view[:x0,x1,y0,y1][:clay][:hide regex];..."   view: x -x y -y z -z = the side the camera is on
# writes <prefix><i>.png + .json ; grid.py draws the numbers
import sys, os, re; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastlib import *
a = sys.argv[sys.argv.index('--') + 1:]; inp, out, res, specs = a[0], a[1], int(a[2]), a[3].split(';')
if inp.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=inp); objs = [x for x in bpy.data.objects if x.type == 'MESH' and not x.hide_render]
else: reset(); objs = [load(inp)]
sc = bpy.context.scene; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.data.angle = .1; sc.collection.objects.link(sun)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.3, .3, .32, 1)
m = bpy.data.materials.new('c'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.5, .48, .45, 1)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 6; sc.cycles.use_denoising = True; sc.render.resolution_x = sc.render.resolution_y = res; sc.view_settings.view_transform = 'Standard'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
keep = {x: list(x.data.materials) for x in objs}
for i, spec in enumerate(specs):
    q = spec.split(':'); view = q[0]; box = None; clay = 'clay' in q; hide = next((s[1:] for s in q[1:] if s.startswith('!')), None)
    for s in q[1:]:
        if ',' in s: box = [float(x) for x in s.split(',')]
    for x in objs:
        x.hide_render = bool(hide and re.search(hide, x.name)); x.data.materials.clear(); [x.data.materials.append(k) for k in ([m] if clay else keep[x])]
    p = np.concatenate([co(x) for x in objs if not x.hide_render]); lo, hi = p.min(0), p.max(0); print('BOUNDS', lo.round(3), hi.round(3))
    ax = {'x': (1, 2), 'y': (0, 2), 'z': (0, 1)}[view[-1]]; d = 'xyz'.index(view[-1]); s = -1 if view[0] == '-' else 1
    b = box or [lo[ax[0]], hi[ax[0]], lo[ax[1]], hi[ax[1]]]; cx, cy = (b[0] + b[1]) / 2, (b[2] + b[3]) / 2; span = max(b[1] - b[0], b[3] - b[2]) * 1.04
    cam.data.ortho_scale = span; c = np.zeros(3); c[ax[0]] = cx; c[ax[1]] = cy; R = np.linalg.norm(hi - lo) * 2; c[d] = (lo[d] + hi[d]) / 2 + s * R; f = np.zeros(3); f[d] = -s
    up = Vector((0, 1, 0)) if d == 2 else Vector((0, 0, 1)); z = -Vector(f); xx = up.cross(z).normalized(); cam.matrix_world = Matrix.Translation(Vector(c)) @ Matrix((xx, up, z)).transposed().to_4x4(); cam.data.clip_end = R * 4; cam.data.clip_start = R * .01
    sun.matrix_world = cam.matrix_world @ Euler((-.5, -.6, 0)).to_matrix().to_4x4(); fn = f'{out}{i}.png'; sc.render.filepath = fn; bpy.ops.render.render(write_still=True)
    json.dump(dict(cx=cx, cy=cy, span=span, flip=bool(xx[ax[0]] < 0), res=res, ax=ax), open(fn + '.json', 'w'))
