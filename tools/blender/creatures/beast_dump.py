# meshes of a .blend -> npz for the numpy pipeline: blender -b -P beast_dump.py -- in.blend out.npz name1,name2
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastlib import *
f, out, names = sys.argv[sys.argv.index('--') + 1:][:3]; bpy.ops.wm.open_mainfile(filepath=f); print('objects', [(o.name, len(o.data.vertices)) for o in bpy.data.objects if o.type == 'MESH']); R = {}
for n in names.split(','):
    o = bpy.data.objects[n]; me = o.data; R[n + '_V'] = co(o); R[n + '_F'] = tris(o); k = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', k)
    if me.uv_layers: u = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', u); R[n + '_UV'] = u.reshape(-1, 2)[k].reshape(-1, 3, 2)
    g = [x.name for x in o.vertex_groups]; R[n + '_G'] = np.array(g); R[n + '_W'] = get_weights(o, g).astype(np.float32)
    for a in ('vein', 'nail'):
        if a in me.attributes: v = np.empty(len(me.vertices), np.float32); me.attributes[a].data.foreach_get('value', v); R[n + '_' + a] = v
np.savez(out, **R); print('DUMP', {k: v.shape for k, v in R.items()})
