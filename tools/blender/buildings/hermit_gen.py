# The altar figure, step 1 (Blender + MPFB2): an old man's body from MakeHuman (CC0) with its rig weights.
#   BLENDER_USER_RESOURCES=<MPFB data> blender -b -P tools/blender/buildings/hermit_gen.py -- <out.npz>
# Written in game axes: metres, Y up, front = +Z. Step 2 (hermit_pose.py) seats and dresses him.
import bpy, sys, os, glob
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'characters'))
from mhlib import make_human, clear_scene, mpfb, read_target, evaluated_coords
out = sys.argv[sys.argv.index('--') + 1]
clear_scene()
lr = lambda n, v: [(n.replace('{s}', s), v) for s in 'lr']
T = [('head/head-scale-vert-incr', .15), ('nose/nose-scale-horiz-incr', .3), ('nose/nose-volume-incr', .3), ('chin/chin-width-decr', .2), ('forehead/forehead-scale-vert-incr', .4),
     ('torso/torso-muscle-pectoral-decr', .5), ('neck/neck-scale-vert-incr', .3)] + lr('cheek/{s}-cheek-volume-decr', .6) + lr('cheek/{s}-cheek-bones-incr', .6) + lr('ears/{s}-ear-scale-incr', .5) + lr('ears/{s}-ear-lobe-scale-incr', .8)
UD = mpfb('services.locationservice').LocationService.get_user_data()
have = {os.path.relpath(p, d).split('.')[0] for d in (UD + '/targets', mpfb('services.locationservice').LocationService.get_mpfb_data('targets')) for p in glob.glob(d + '/**/*.target*', recursive=True)}
print('skipped targets', [t for t, _ in T if t not in have])
bm, arm = make_human({'gender': 1.0, 'age': .90, 'muscle': .50, 'weight': .16, 'height': .55, 'proportions': .55, 'race': {'asian': .92, 'african': .08, 'caucasian': 0.0}},
                     [(os.path.basename(t), v) for t, v in T if t in have], rig='default')
G = lambda c: np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1)   # MakeHuman faces -Y in Blender: Y up, front +Z
co = G(evaluated_coords(bm))
gi = {g.index: g.name for g in bm.vertex_groups}
names = [gi[i] for i in range(len(gi))]
W = np.zeros((len(co), len(gi)), np.float32)
for v in bm.data.vertices:
    for g in v.groups:
        W[v.index, g.group] = g.weight
body = W[:, names.index('body')] > 0
F = np.array([list(p.vertices) for p in bm.data.polygons if len(p.vertices) == 4 and body[list(p.vertices)].all()])
bones = [b.name for b in arm.data.bones]
M = arm.matrix_world
R = dict(co=co, F=F, bones=np.array(bones), bparent=np.array([bones.index(b.parent.name) if b.parent else -1 for b in arm.data.bones]),
         W=np.stack([W[:, names.index(b)] if b in names else np.zeros(len(co), np.float32) for b in bones], 1),
         bhead=G(np.array([M @ b.head_local for b in arm.data.bones])), btail=G(np.array([M @ b.tail_local for b in arm.data.bones])))
for g in ('ears', 'scalp', 'lips', 'fingernails', 'toenails'):
    if g in names:
        R['g_' + g] = W[:, names.index(g)]
for n, g in (('eyeL', 'helper-l-eye'), ('eyeR', 'helper-r-eye')):
    q = co[W[:, names.index(g)] > 0]
    R[n] = np.r_[q.mean(0), (q.max(0) - q.min(0)).max() / 2]
for p in glob.glob(os.path.join(UD, 'targets/faceunits/*.target*')):
    k = os.path.basename(p).split('.')[0]
    if k in ('eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight', 'browInnerUp', 'mouthSmileLeft', 'mouthSmileRight'):
        i, d = read_target(p)
        f = np.zeros_like(co)
        f[i] = d   # targets are glTF axes already
        R['fu_' + k] = f
np.savez_compressed(out, **R)
print('hermit', len(co), len(F), co.min(0), co.max(0), [k for k in R if k.startswith('fu_')])
