# Step 1 (Blender + MPFB2): a MakeHuman body per monster -> <work>/<id>_gen.npz (base mesh, subdivided mesh, bones, weights, parts)
#   BLENDER_USER_RESOURCES=<MPFB data> blender -b -P tools/blender/creatures/hgen.py -- <work dir> <id> [level]
# Everything is turned to face +Y (Blender) = -Z in the GLB.
import bpy, sys, os, numpy as np, glob
from mathutils import Matrix
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'characters')]
from mhlib import make_human, clear_scene, mpfb, read_target, evaluated_coords
from hspecs import SPECS
work, who = sys.argv[sys.argv.index('--') + 1:][:2]
LEVEL = int((sys.argv[sys.argv.index('--') + 1:] + ['3'])[2])
spec = SPECS[who]
clear_scene()
L = mpfb('services.locationservice').LocationService
HS = mpfb('services.humanservice').HumanService
UD = L.get_user_data()
bm, arm = make_human(spec['phen'], [(os.path.basename(t), v) for t, v in spec['targets']], rig='default')
me = bm.data
R = Matrix.Rotation(np.pi, 4, 'Z')
Rn = np.array(R)[:3, :3]
co = evaluated_coords(bm) @ Rn.T
NB = len(co)
out = {'co': co}
# ---- body faces, uv
gi = {g.index: g.name for g in bm.vertex_groups}
W = np.zeros((NB, len(gi)), np.float32)
for v in me.vertices:
    for g in v.groups:
        W[v.index, g.group] = g.weight
names = [gi[i] for i in range(len(gi))]
body = W[:, names.index('body')] > 0
uvl = me.uv_layers.active.data
F, FUV = [], []
for p in me.polygons:
    vs = list(p.vertices)
    if len(vs) == 4 and body[vs].all():
        F.append(vs)
        FUV.append([tuple(uvl[l].uv) for l in p.loop_indices])
F, FUV = np.array(F), np.array(FUV)
out.update(F=F, FUV=FUV)
bones = [b.name for b in arm.data.bones]
bi = [names.index(b) if b in names else -1 for b in bones]
out['W'] = np.stack([W[:, i] if i >= 0 else np.zeros(NB, np.float32) for i in bi], 1)
out['bones'] = np.array(bones)
out['bparent'] = np.array([bones.index(b.parent.name) if b.parent else -1 for b in arm.data.bones])
M = arm.matrix_world
out['bhead'] = np.array([M @ b.head_local for b in arm.data.bones]) @ Rn.T
out['btail'] = np.array([M @ b.tail_local for b in arm.data.bones]) @ Rn.T
for g in ('lips', 'fingernails', 'toenails', 'ears', 'scalp', 'nipple', 'genitals'):
    out['g_' + g] = W[:, names.index(g)] if g in names else np.zeros(NB)
for g in ('helper-l-eye', 'helper-r-eye'):
    out['c_' + g] = co[W[:, names.index(g)] > 0].mean(0)
# ---- parts: eyes, teeth, tongue, brows, lashes, fitted by MakeHuman
PARTS = {'eyes': 'eyes/high-poly/high-poly.mhclo', 'teeth': 'teeth/teeth_base/teeth_base.mhclo', 'tongue': 'tongue/tongue01/tongue01.mhclo',
         'eyebrows': 'eyebrows/eyebrow010/eyebrow010.mhclo', 'eyelashes': 'eyelashes/eyelashes01/eyelashes01.mhclo'}
PARTS.update(spec.get('proxies', {}))
for key, rel in PARTS.items():
    if not rel:
        continue
    o = HS.add_mhclo_asset(os.path.join(UD, rel), bm, asset_type=key, subdiv_levels=0, material_type='NONE')
    c = evaluated_coords(o) @ Rn.T
    m = o.data
    ul = m.uv_layers.active.data
    f = np.array([list(p.vertices) + [-1] * (4 - len(p.vertices)) for p in m.polygons])
    fu = np.array([[tuple(ul[l].uv) for l in p.loop_indices] + [(0, 0)] * (4 - len(p.vertices)) for p in m.polygons])
    gn = {g.index: g.name for g in o.vertex_groups}
    w = np.zeros((len(c), len(bones)), np.float32)
    for v in m.vertices:
        for g in v.groups:
            if gn[g.group] in bones:
                w[v.index, bones.index(gn[g.group])] = g.weight
    out.update({f'p_{key}_co': c, f'p_{key}_F': f, f'p_{key}_UV': fu, f'p_{key}_W': w})
    print('part', key, len(c), len(f), 'weighted', float((w.sum(1) > 0).mean()))
# ---- face units (ARKit), as deltas on the base vertices, in the turned Blender frame
fu = {}
for p in glob.glob(os.path.join(UD, 'targets/faceunits/*.target*')):
    i, d = read_target(p)
    full = np.zeros((NB, 3), np.float32)
    full[i] = np.stack([d[:, 0], -d[:, 2], d[:, 1]], 1) @ Rn.T   # glTF axes -> Blender -> turned
    fu['fu_' + os.path.basename(p).split('.')[0]] = full
out.update(fu)
# ---- subdivided body: catmull-clark (the sculpt) and the same faces split linearly (what the low mesh interpolates)
keep = np.unique(F)
remap = -np.ones(NB, int)
remap[keep] = np.arange(len(keep))
out['keep'] = keep
Fk = remap[F]


def subdiv(kind, extra):
    m = bpy.data.meshes.new('s')
    m.from_pydata(co[keep].tolist(), [], Fk.tolist())
    u = m.uv_layers.new(name='uv')
    u.data.foreach_set('uv', FUV.reshape(-1).astype(np.float32))
    for n, a in extra.items():
        at = m.attributes.new(n, 'FLOAT_VECTOR', 'POINT')
        at.data.foreach_set('vector', a.astype(np.float32).reshape(-1))
    o = bpy.data.objects.new('s', m)
    bpy.context.collection.objects.link(o)
    md = o.modifiers.new('s', 'SUBSURF')
    md.subdivision_type = kind
    md.levels = md.render_levels = LEVEL
    md.uv_smooth = 'NONE'
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg).to_mesh()
    n, nf = len(e.vertices), len(e.polygons)
    c = np.zeros(n * 3, np.float32); e.vertices.foreach_get('co', c)
    f = np.zeros(nf * 4, np.int32); e.loops.foreach_get('vertex_index', f)
    uv = np.zeros(nf * 8, np.float32); e.uv_layers[0].data.foreach_get('uv', uv)
    r = {'co': c.reshape(-1, 3), 'F': f.reshape(-1, 4), 'UV': uv.reshape(-1, 4, 2)}
    for k in extra:
        a = np.zeros(n * 3, np.float32); e.attributes[k].data.foreach_get('vector', a)
        r[k] = a.reshape(-1, 3)
    bpy.data.objects.remove(o)
    return r


masks = {'m1': np.stack([out['g_lips'][keep], out['g_fingernails'][keep] + out['g_toenails'][keep], out['g_scalp'][keep]], 1),
         'm2': np.stack([out['g_ears'][keep], out['g_nipple'][keep], np.arange(len(keep)).astype(float)], 1)}
h = subdiv('CATMULL_CLARK', masks)
l = subdiv('SIMPLE', masks)
assert (h['F'] == l['F']).all(), 'subdivision orders differ'
out.update(hco=h['co'], hF=h['F'], hUV=h['UV'], hm1=l['m1'], hm2=l['m2'], lco=l['co'])
# parent quad + bilinear coordinates of every subdivided vertex, to carry any low-res vertex value over linearly
np.savez(os.path.join(work, who + '_gen.npz'), **out)
print('GEN', who, 'base', len(keep), 'quads', len(F), 'hi', len(h['co']), 'height', co[keep][:, 2].max())
