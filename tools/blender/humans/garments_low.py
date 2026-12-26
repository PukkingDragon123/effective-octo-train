# blender -b --factory-startup -P garments_low.py -- <work dir> [names]: g/<name>_hi.npz -> g/<name>_low.npz (reduced, unwrapped): v t uv(m,3,2) slot(m)
import bpy, sys, os, glob, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]; F, only = a[0], a[1:]
for f in sorted(glob.glob(F + '/g/*_hi.npz')):
    name = os.path.basename(f)[:-7]
    if only and name not in only: continue
    z = np.load(f); v, t, slot, tri = z['v'], z['t'], z['slot'], int(z['tri']); fs = slot[t].max(1); V, T, U, S = [], [], [], []; n = 0
    for trim in (False, True):
        q = t[(fs == 3) == trim]
        if not len(q): continue
        u, i = np.unique(q, return_inverse=True); i = i.reshape(-1, 3); me = bpy.data.meshes.new(name); me.from_pydata(v[u].tolist(), [], i.tolist()); me.validate(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, (260 if trim else tri) / len(q)); bpy.ops.object.modifier_apply(modifier='d')
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.uv.smart_project(angle_limit=1.25, island_margin=.004, area_weight=.3, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
        me = ob.data; co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li); uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
        if trim: uv = uv * .04 + .955
        V.append(co.reshape(-1, 3)); T.append(li.reshape(-1, 3) + n); U.append(uv); S.append(np.full(len(li) // 3, 3 if trim else -1)); n += len(me.vertices); ob.select_set(False); bpy.data.objects.remove(ob)
    np.savez(F + '/g/' + name + '_low.npz', v=np.concatenate(V), t=np.concatenate(T), uv=np.concatenate(U), slot=np.concatenate(S)); print('LOW', name, n, len(np.concatenate(T)))
