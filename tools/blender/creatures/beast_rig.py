# last step for every beast: rig.npz (numpy: meshes, weights) + <id>_clips.py (skeleton, pose functions) -> <work>/<id>.raw.glb
# blender -b --factory-startup -P beast_rig.py -- <id> <dir> [lod1 tris]
import sys, os, importlib; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastlib import *
a = sys.argv[sys.argv.index('--') + 1:]; ID, D = a[0], f'{W}/{a[1]}'; LOD1 = int(a[2]) if len(a) > 2 else 6000
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
C = importlib.import_module(ID + '_clips'); BONES = C.load_bones(D); R = np.load(D + '/rig.npz', allow_pickle=True); names = [str(n) for n in R['names']]; ao = armature(ID + '_rig', BONES); sc = bpy.context.scene; sc.render.fps = 30

def material(nm, src, o={}):
    p = lambda k: f'{D}/{src}_{k}.png' if os.path.exists(f'{D}/{src}_{k}.png') else None
    m = bpy.data.materials.get(nm)
    if m: return m
    m = image_mat(nm, p('base'), p('normal'), p('orm'), rough=o.get('rough', .8), emis=p('emis'), alpha=o.get('alpha', False), double=o.get('double', False), emis_strength=o.get('emis', 1.0)); return m

def mesh(nm, v, f, uv, n, w, mats, mi=None, col=None, weld=True):
    """welded vertices, per-corner uv and custom normals"""
    if weld: q, first, inv = np.unique(np.round(v / 2e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    else: first = inv = np.arange(len(v))
    wf = inv[f]; ok = (wf[:, 0] != wf[:, 1]) & (wf[:, 1] != wf[:, 2]) & (wf[:, 0] != wf[:, 2]); f, wf = f[ok], wf[ok]; mi = None if mi is None else mi[ok]
    me = bpy.data.meshes.new(nm); me.from_pydata(v[first].tolist(), [], wf.tolist()); o = bpy.data.objects.new(nm, me); sc.collection.objects.link(o)
    assert len(me.polygons) == len(f), (nm, len(me.polygons), len(f))
    l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', uv[f.ravel()].astype(np.float32).ravel())
    for m in mats: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set('material_index', mi.astype(np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    if col is not None: c = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[col[first], np.ones(len(first))].astype(np.float32).ravel()); me.color_attributes.active_color = c
    if n is not None: me.normals_split_custom_set(n[f.ravel()].tolist())
    me.update(); set_weights(o, names, w[first]); return o

objs = []; low = []; T0 = {}
for part in [k[:-2] for k in R.files if k.endswith('_v')]:
    g = lambda k: R[f'{part}_{k}'] if f'{part}_{k}' in R else None
    mats = [material(*m) for m in C.MATS[part]]; o = mesh(f'{ID}_{part}', g('v'), g('f'), g('uv'), g('n'), g('w'), mats, g('mat'), g('c'), weld=part not in C.CARDS); bind(o, ao); objs.append(o); T0[part] = len(g('f'))
    # LOD 1: collapse the skin; cards keep every k-th lock, wider
    if f'{part}_l1v' in R: o1 = mesh(f'{ID}_{part}_lod1', *(R[f'{part}_l1' + q] for q in ('v', 'f', 'uv', 'n', 'w')), mats, None, R[f'{part}_l1c'], weld=False)
    elif part in C.CARDS:
        f = g('f'); lock = g('lock'); keep = lock % 5 == 0; ff = f[keep[f[:, 0]]]; k = C.LOD_CARD; v = g('v').copy(); c = g('root'); v = c + (v - c) * k; o1 = mesh(f'{ID}_{part}_lod1', v, ff, g('uv'), g('n'), g('w'), mats, None if g('mat') is None else g('mat')[keep[f[:, 0]]], g('c'), weld=False)
    else:
        ratio = min(1, LOD1 / T0[part]) if part == 'body' else C.LOD_PART.get(part, .3); o1 = mesh(f'{ID}_{part}_lod1', g('v'), g('f'), g('uv'), None, g('w'), mats, g('mat'), g('c')); activate(o1); d = o1.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
    bind(o1, ao); objs.append(o1); low.append(o1)

# ---- clips, keyed straight into f-curves
class Fast(BPoser):
    def bake(self, name, secs, fn, loop, step=1):
        N = max(2, round(secs * 30)); act = bpy.data.actions.new(name); act.use_fake_user = True; act.id_root = 'OBJECT'; Q = {n: [] for n in self.names}; Lc = {n: [] for n in self.names}; ri = {n: (self.rest[self.par[n]].inverted() @ self.rest[n]).inverted() if self.par[n] else self.rest[n].inverted() for n in self.names}
        for f in range(N + 1):
            self.clear(); fn(self, (f / N) % 1.0 if loop else f / N, f / 30); self.solve(); wm = {n: self.D[n] @ self.rest[n] for n in self.names}
            for n in self.order:
                p = self.par[n]; b = ri[n] @ ((wm[p].inverted() @ wm[n]) if p else wm[n]); l, q, s = b.decompose()
                if Q[n] and Quaternion(Q[n][-1]).dot(q) < 0: q = -q
                Q[n].append(tuple(q)); Lc[n].append(tuple(l))
        fr = np.arange(N + 1, dtype=float)
        for n in self.names:
            for path, A, rest in ((f'pose.bones["{n}"].rotation_quaternion', np.array(Q[n]), (1, 0, 0, 0)), (f'pose.bones["{n}"].location', np.array(Lc[n]), (0, 0, 0))):
                if path.endswith('location') and np.abs(A).max() < 1e-5: continue
                for i in range(A.shape[1]):
                    fc = act.fcurves.new(path, index=i, action_group=n); fc.keyframe_points.add(N + 1); fc.keyframe_points.foreach_set('co', np.c_[fr, A[:, i]].ravel()); fc.keyframe_points.foreach_set('interpolation', np.ones(N + 1, np.int32)); fc.update()
        act.use_frame_range = True; act.frame_start = 0; act.frame_end = N; print('CLIP', name, N)
from mathutils import Quaternion
for b in ao.pose.bones: b.rotation_mode = 'QUATERNION'
P = Fast(ao, BONES); ao.animation_data_create()
for nm, c in C.CLIPS.items(): P.bake(nm, c[0], c[2], c[1])
print('LOD0', sum(T0.values()), T0, 'LOD1', sum(len(tris(o)) for o in low))
export(f'{W}/{ID}.glb', [ao] + objs, clips=bool(C.CLIPS))
