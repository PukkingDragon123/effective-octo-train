# blender -b --factory-startup -P garments_low.py -- <work dir> [names]: g/<name>_hi.npz -> g/<name>_low.npz (reduced, unwrapped): v t uv(m,3,2) slot(m)
import bpy, bmesh, sys, os, glob, numpy as np
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:]; F, only = a[0], a[1:]
CLOSED = ('shirtS', 'shirtL', 'shirtT', 'shirtLT', 'polo', 'tank', 'robe')
def apply(ob, kind, **k):
    m = ob.modifiers.new('m', kind)
    for q, w in k.items(): setattr(m, q, w)
    bpy.ops.object.modifier_apply(modifier='m')
def pack(co, tri, uv, gap=.007):
    """islands at one common scale, turned to their long side and laid in shelves over the whole square (the operator's own packing leaves a sliver when run without a window)"""
    key = np.c_[tri.reshape(-1), np.round(uv.reshape(-1, 2) * 65536)].astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); q = inv.reshape(-1, 3); lab = np.arange(q.max() + 1)
    while True:
        l2 = lab.copy(); np.minimum.at(l2, q.ravel(), np.repeat(lab[q].min(1), 3)); l2 = l2[l2]
        if (l2 == lab).all(): break
        lab = l2
    isl = np.unique(lab[q[:, 0]], return_inverse=True)[1]; E = co[tri]; a3 = np.linalg.norm(np.cross(E[:, 1] - E[:, 0], E[:, 2] - E[:, 0]), axis=1); D = uv[:, 1:] - uv[:, :1]; a2 = np.abs(D[:, 0, 0] * D[:, 1, 1] - D[:, 0, 1] * D[:, 1, 0]); n = isl.max() + 1; out = uv.copy(); wh = np.zeros((n, 2))
    for i in range(n):
        k = isl == i; p = uv[k].reshape(-1, 2); p = (p - p.mean(0)) * np.sqrt(a3[k].sum() / max(a2[k].sum(), 1e-12)); w, V = np.linalg.eigh(np.cov(p.T) + np.eye(2) * 1e-12); p = p @ np.c_[V[:, 0], [-V[1, 0], V[0, 0]]]; p -= p.min(0); wh[i] = p.max(0); out[k] = p.reshape(-1, 3, 2)
    order = np.argsort(-wh[:, 1]); sc = 1 / np.sqrt(wh.prod(1).sum()) * 1.05
    while True:
        x = y = h = 0; pos = np.zeros((n, 2)); ok = True
        for i in order:
            w, hh = wh[i] * sc + gap
            if x + w > 1: x = 0; y += h; h = 0
            if y + hh > 1 or w > 1: ok = False; break
            pos[i] = x, y; x += w; h = max(h, hh)
        if ok: break
        sc *= .97
    return out * sc + pos[isl][:, None] + gap / 2
def lap(v, slot):  # the under-lap behind the button strip: no slit between the two fronts
    c = v[(np.abs(v[:, 0]) < .014) & (v[:, 2] > .05) & (v[:, 1] > .772) & (slot < 3)]; ys = np.arange(c[:, 1].min() + .006, c[:, 1].max() - .05, .012); f_ = [c[np.abs(c[:, 1] - y) < .008] for y in ys]; k = [i for i, q in enumerate(f_) if len(q) > 4]; ys = ys[k]; zz = np.array([np.percentile(f_[i][:, 2], 40) for i in k]) - .0015
    P = np.array([[x, y, z] for y, z in zip(ys, zz) for x in (-.014, 0, .014)]); r = [(a * 3 + b, a * 3 + b + 1, (a + 1) * 3 + b + 1, (a + 1) * 3 + b) for a in range(len(ys) - 1) for b in range(2)]; return P, np.array([[q[0], q[1], q[2]] for q in r] + [[q[0], q[2], q[3]] for q in r])
def close(ob):
    """panels, facings and pockets become one closed, evenly thick, smooth piece of cloth; what nobody can see is removed"""
    apply(ob, 'SOLIDIFY', thickness=.0036, offset=0.); ob.data.remesh_voxel_size = .0032; ob.data.remesh_voxel_adaptivity = 0; bpy.ops.object.voxel_remesh(); apply(ob, 'SMOOTH', factor=.5, iterations=12)
    me = ob.data; n = len(me.polygons); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); c = np.empty(n * 3); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3); nn = np.empty(n * 3); me.polygons.foreach_get('normal', nn); nn = nn.reshape(-1, 3); q = np.empty(n * 4, int); me.loops.foreach_get('vertex_index', q); q = q.reshape(-1, 4)
    s = np.abs(co[:, 0]) > .23; arm = co[s][:, 1:].mean(0) if s.sum() > 50 else np.array([1.3, 0]); ys = arm[0] if s.sum() > 50 else co[:, 1].max() - .02; r = c - np.c_[np.clip(c[:, 0], -.10, .10), np.minimum(c[:, 1], ys - .10), np.full(n, .01)]; sl = np.abs(c[:, 0]) > .2; r[sl] = c[sl] - np.c_[c[sl][:, 0], np.tile(arm, (sl.sum(), 1))]
    out = (nn * r).sum(1) > 0; vis = np.zeros(len(co), bool); vis[q[out]] = True
    for _ in range(4): vis[q[vis[q].any(1)]] = True  # a hem's width of the inside stays
    keep = vis[q].all(1) | (c[:, 1] > co[np.abs(co[:, 0]) < .09][:, 1].max() - .055); bv = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
    for i in np.where(keep)[0]:  # folded-under layers
        h = bv.ray_cast((c[i] + nn[i] * .0012).tolist(), nn[i].tolist(), .0045)
        if h[0] is not None: keep[i] = False
    all_ = vis[q].all(1); vis[:] = False; vis[q[keep]] = True
    for _ in range(6): vis[q[vis[q].any(1) & all_]] = True  # no slits beside a step
    keep = keep | (vis[q].all(1) & all_)
    lab = np.arange(len(co)); qk = q[keep]
    while True:
        m = lab[qk].min(1); l2 = lab.copy(); np.minimum.at(l2, qk.ravel(), np.repeat(m, 4)); l2 = l2[l2]
        if (l2 == lab).all(): break
        lab = l2
    cnt = np.bincount(lab[qk[:, 0]], minlength=len(co)); keep[keep] = cnt[lab[qk[:, 0]]] > 900; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(~keep)[0]], context='FACES'); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=26); bm.to_mesh(me); bm.free(); mv = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', mv); mn = np.empty(len(me.vertices) * 3); me.vertex_normals.foreach_get('vector', mn); np.savez(F + '/g/' + name + '_mid.npz', v=mv.reshape(-1, 3), n=mn.reshape(-1, 3)); return len(me.polygons) * 2
for f in sorted(glob.glob(F + '/g/*_hi.npz')):
    name = os.path.basename(f)[:-7]
    if only and name not in only or name == 'sabai': continue  # sabai: regular sheets, made in garments.py
    z = np.load(f); v, t, slot, tri = z['v'], z['t'], z['slot'], int(z['tri']); fs = slot[t].max(1); V, T, U, S = [], [], [], []; n = 0
    for trim in (False, True):
        q, vv = t[(fs == 3) == trim], v
        if not len(q): continue
        whole = name in CLOSED and not trim
        if name in CLOSED and trim: vv = v + [0, 0, .0022]
        if whole and name in ('shirtS', 'shirtL', 'polo'): P, r = lap(v, slot); q = np.r_[q, r + len(v)]; vv = np.r_[v, P]
        u, i = np.unique(q, return_inverse=True); i = i.reshape(-1, 3); me = bpy.data.meshes.new(name); me.from_pydata(vv[u].tolist(), [], i.tolist()); me.validate()
        if not trim:  # sew the panels: their open edges meet within a few millimetres
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=[x for x in bm.verts if x.is_boundary], dist=.0065); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        nt = close(ob) if whole else len(q); apply(ob, 'DECIMATE', ratio=min(1, (260 if trim else tri) / nt))
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004, area_weight=.3, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
        me = ob.data; co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li); uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
        uv = pack(co.reshape(-1, 3), li.reshape(-1, 3), uv, .02 if trim else .007); uv = uv * .04 + .955 if trim else uv * .95
        V.append(co.reshape(-1, 3)); T.append(li.reshape(-1, 3) + n); U.append(uv); S.append(np.full(len(li) // 3, 3 if trim else -1)); n += len(me.vertices); ob.select_set(False); bpy.data.objects.remove(ob)
    np.savez(F + '/g/' + name + '_low.npz', v=np.concatenate(V), t=np.concatenate(T), uv=np.concatenate(U), slot=np.concatenate(S)); print('LOW', name, n, len(np.concatenate(T)))
