# Shared helpers for the beast monsters (sueaSaming, khwaiThanu, kongKoi) and the giant hand. Headless Blender 4.2.
# Work space: Blender axes (Z up). A finished creature faces +Y (glTF -Z), its right is +X, metres.
# numpy arrays are used for all sculpting; textures are composed in tex-space from baked position / normal maps
# (see beast_tex.py), so photographs are only ever projected, never drawn.
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
W = os.environ.get('BEASTS', '/tmp/claude-0/-home-user-effective-octo-train/a0910a86-1464-533c-bd6b-3f5c3909f33b/scratchpad/beasts')
sys.path.append(W + '/pylib')
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30


def src(uid):
    return f'{W}/src/{uid}/{uid}.glb'


def activate(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    return o


def load(path, keep=None, drop=None, join=True, name=None):
    """Import a GLB; returns the mesh object(s) with world transforms applied and parents dropped."""
    import re
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in old]; ms = []
    for o in new:
        if o.type == 'MESH' and not o.name.startswith('Icosphere') and (not keep or re.search(keep, o.name)) and not (drop and re.search(drop, o.name)):
            mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world = Matrix()
            for m in list(o.modifiers): o.modifiers.remove(m)
            if mw.determinant() < 0: o.data.flip_normals()
            ms.append(o)
    for o in new:
        if o not in ms: bpy.data.objects.remove(o, do_unlink=True)
    if not join: return ms
    o = joined(ms)
    if name: o.name = o.data.name = name
    return o


def joined(ms, name=None):
    bpy.ops.object.select_all(action='DESELECT')
    for m in ms: m.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1: bpy.ops.object.join()
    if name: ms[0].name = ms[0].data.name = name
    return ms[0]


def co(o):
    me = o.data if hasattr(o, 'data') else o; a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(np.float64)


def setco(o, a):
    me = o.data; me.vertices.foreach_set('co', np.asarray(a, np.float32).ravel()); me.update()


def normals(o):
    me = o.data; me.update(); a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', a); return a.reshape(-1, 3).astype(np.float64)


def tris(o):
    me = o.data; me.calc_loop_triangles(); a = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', a); return a.reshape(-1, 3)


def edges(o):
    me = o.data; a = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', a); return a.reshape(-1, 2)


def mesh(name, v, f, uv=None, smooth=True, mat=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, x)) for x in v], [], [tuple(map(int, x)) for x in f]); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if uv is not None:
        l = me.uv_layers.new(name='UVMap'); idx = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', idx)
        l.data.foreach_set('uv', np.asarray(uv, np.float32)[idx].ravel())
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mat: me.materials.append(mat)
    return o


def dup(o, name):
    n = o.copy(); n.data = o.data.copy(); n.name = n.data.name = name; bpy.context.scene.collection.objects.link(n); return n


def apply_mods(o):
    activate(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def modify(o, kind, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items(): setattr(m, k, v)
    return apply_mods(o)


def weld(o, d=1e-5):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=d); bm.to_mesh(o.data); bm.free(); o.data.update(); return o


def remesh(o, voxel, adapt=0.0):
    return modify(o, 'REMESH', mode='VOXEL', voxel_size=voxel, adaptivity=adapt, use_smooth_shade=True)


def decimate(o, faces, preserve=None):
    n = len(tris(o)); kw = dict(ratio=min(1.0, faces / n), use_collapse_triangulate=True)
    if preserve: kw.update(vertex_group=preserve, vertex_group_factor=kw.pop('f', 1.0))
    return modify(o, 'DECIMATE', **kw)


def adjacency(o, n=None):
    from scipy.sparse import coo_matrix, diags
    e = edges(o); n = n or len(o.data.vertices); i = np.r_[e[:, 0], e[:, 1]]; j = np.r_[e[:, 1], e[:, 0]]
    A = coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr(); d = np.asarray(A.sum(1)).ravel(); d[d == 0] = 1
    return diags(1 / d) @ A


def lap_smooth(A, x, it, w=0.5, mask=None):
    for _ in range(it):
        y = A @ x; k = w if mask is None else (w * mask)[:, None] if x.ndim == 2 else w * mask; x = x + (y - x) * k
    return x


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def gauss(d, s):
    return np.exp(-0.5 * (d / s) ** 2)


def seg_dist(p, a, b):
    a = np.asarray(a, float); b = np.asarray(b, float); d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - (a + t[:, None] * d), axis=1), t


def noise3(p, scale, seed=0, octaves=4, gain=0.5):
    """value noise, vectorised (p: Nx3)."""
    rng = np.random.RandomState(seed); T = rng.rand(4096).astype(np.float64) * 2 - 1; P = rng.permutation(4096)
    out = np.zeros(len(p)); amp = 1.0; tot = 0
    q0 = np.asarray(p, float) / scale + rng.rand(3) * 100
    for o in range(octaves):
        q = q0 * 2 ** o; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); v = 0
        for c in range(8):
            d = np.array([c & 1, c >> 1 & 1, c >> 2 & 1]); h = P[(P[(P[(i[:, 0] + d[0]) & 4095] + i[:, 1] + d[1]) & 4095] + i[:, 2] + d[2]) & 4095]
            w = np.prod(np.where(d, f, 1 - f), axis=1); v = v + T[h] * w
        out += v * amp; tot += amp; amp *= gain
    return out / tot


# ------------------------------------------------------------------ rig
def armature(name, bones):
    """bones: [(name, parent, head, tail, up?)] in world space; up = the bone's local Z hint."""
    ad = bpy.data.armatures.new(name); ao = bpy.data.objects.new(name, ad); bpy.context.scene.collection.objects.link(ao); activate(ao)
    bpy.ops.object.mode_set(mode='EDIT')
    for b in bones:
        e = ad.edit_bones.new(b[0]); e.head = Vector(b[2]); e.tail = Vector(b[3]); e.use_connect = False
        if b[1]: e.parent = ad.edit_bones[b[1]]
        if len(b) > 4 and b[4] is not None: e.align_roll(Vector(b[4]))
    bpy.ops.object.mode_set(mode='OBJECT'); return ao


def bone_skin(o, segs, power=4.0, smooth=8, limit=4, extra=None):
    """Weights from distance to bone segments, relaxed over the surface. segs: {bone: (a, b, radius_scale)}.
    extra(p, names, D) may edit the distance table (e.g. to separate limbs)."""
    p = co(o); names = list(segs); D = np.empty((len(p), len(names)))
    for i, n in enumerate(names):
        a, b, r = segs[n]; D[:, i] = seg_dist(p, a, b)[0] / r
    if extra: D = extra(p, names, D)
    Wt = 1 / np.maximum(D, 1e-4) ** power; Wt /= Wt.sum(1, keepdims=True)
    A = adjacency(o)
    for _ in range(smooth): Wt = 0.5 * Wt + 0.5 * (A @ Wt)
    return set_weights(o, names, Wt, limit)


def set_weights(o, names, Wt, limit=4):
    if limit and Wt.shape[1] > limit:
        th = np.sort(Wt, axis=1)[:, -limit][:, None]; Wt = np.where(Wt >= th, Wt, 0)
    Wt = np.where(Wt < 0.012, 0, Wt); Wt = Wt / np.maximum(Wt.sum(1, keepdims=True), 1e-9)
    for i, n in enumerate(names):
        g = o.vertex_groups.get(n) or o.vertex_groups.new(name=n); w = Wt[:, i]; q = np.round(w * 100).astype(int)
        for lv in np.unique(q):
            if lv > 0: g.add(np.nonzero(q == lv)[0].tolist(), lv / 100, 'REPLACE')
    return Wt


def get_weights(o, names):
    gi = {g.index: g.name for g in o.vertex_groups}; ix = {n: i for i, n in enumerate(names)}; Wt = np.zeros((len(o.data.vertices), len(names)))
    for v in o.data.vertices:
        for g in v.groups:
            n = gi.get(g.group)
            if n in ix: Wt[v.index, ix[n]] = g.weight
    return Wt


def transfer_weights(src_o, dst_o, names):
    """nearest-surface barycentric transfer."""
    Ws = get_weights(src_o, names); sp = co(src_o); st = tris(src_o); bvh = BVHTree.FromPolygons([Vector(x) for x in sp], st.tolist())
    dp = co(dst_o); Wd = np.zeros((len(dp), len(names)))
    for i, x in enumerate(dp):
        loc, nr, fi, d = bvh.find_nearest(Vector(x)); t = st[fi]; a, b, c = sp[t]; v0, v1, v2 = b - a, c - a, np.array(loc) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; dn = d00 * d11 - d01 * d01 or 1e-12
        v = (d11 * d20 - d01 * d21) / dn; w = (d00 * d21 - d01 * d20) / dn; Wd[i] = Ws[t[0]] * (1 - v - w) + Ws[t[1]] * v + Ws[t[2]] * w
    set_weights(dst_o, names, np.maximum(Wd, 0)); return Wd


def bind(o, ao):
    m = o.modifiers.new('arm', 'ARMATURE'); m.object = ao; o.parent = ao; return o


def lbs(p, Wt, names, G):
    """linear blend skinning in numpy; G: {bone: 4x4 deform matrix}."""
    M = np.stack([np.array(G[n], float) if n in G else np.eye(4) for n in names]); h = np.c_[p, np.ones(len(p))]
    return np.einsum('ij,jkl,il->ik', Wt, M, h)[:, :3]


# ------------------------------------------------------------------ materials, baking
def image_mat(name, base=None, normal=None, orm=None, rough=0.7, emis=None, alpha=False, color=None, blend='CLIP', emis_strength=1.0, double=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = 0
    m.use_backface_culling = not double
    def tex(path, nc=False):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
        if nc: t.image.colorspace_settings.name = 'Non-Color'
        return t
    if color: b.inputs['Base Color'].default_value = (*color, 1)
    if base:
        t = tex(base); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha']) if blend != 'CLIP' else None
            if blend == 'CLIP':
                r = nt.nodes.new('ShaderNodeMath'); r.operation = 'GREATER_THAN'; r.inputs[1].default_value = 0.4; nt.links.new(t.outputs['Alpha'], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Alpha'])
    if normal:
        t = tex(normal, True); n = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs['Color'], n.inputs['Color']); nt.links.new(n.outputs['Normal'], b.inputs['Normal'])
    if orm:
        t = tex(orm, True); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'], s.inputs['Color'])
        nt.links.new(s.outputs['Green'], b.inputs['Roughness']); nt.links.new(s.outputs['Blue'], b.inputs['Metallic'])
        g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        if not g.interface.items_tree: g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = g; nt.links.new(s.outputs['Red'], gn.inputs['Occlusion'])
    if emis:
        t = tex(emis); nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emis_strength
    return m


def _bake_mat(kind, img=None, uv=None):
    m = bpy.data.materials.new('bake_' + kind); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs[0], out.inputs[0])
    if kind == 'pos':
        g = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Position'], e.inputs[0])
    if kind == 'img':
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.links.new(t.outputs[0], e.inputs[0])
    if kind == 'attr':
        t = nt.nodes.new('ShaderNodeAttribute'); t.attribute_name = img; nt.links.new(t.outputs[0], e.inputs[0])
    return m


def bake(low, highs, kind, size, out, cage=0.02, margin=16, samples=1, keep_high_mats=False, max_ray=0.0):
    """Bake `kind` (normal | ao | objnormal | pos | emit | diffuse) of `highs` (or low itself) into low's UVs; saves a float .npy (H,W,4), top row first."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
    img = bpy.data.images.new('bk', size, size, float_buffer=True, alpha=True); img.colorspace_settings.name = 'Non-Color'; img.generated_color = (0, 0, 0, 0)
    old = [m for m in low.data.materials]; tm = bpy.data.materials.new('target'); tm.use_nodes = True; tn = tm.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = img; tm.node_tree.nodes.active = tn
    hs = [h for h in (highs or [])]; hold = {}
    if kind == 'pos':
        for h in (hs or [low]):
            hold[h] = list(h.data.materials); h.data.materials.clear(); h.data.materials.append(_bake_mat('pos'))
        if not hs:
            m = low.data.materials[0]; tn = m.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = img; m.node_tree.nodes.active = tn
    if hs or kind != 'pos':
        low.data.materials.clear(); low.data.materials.append(tm)
    pi = np.zeros(len(low.data.polygons), np.int32); low.data.polygons.foreach_set('material_index', pi)
    bpy.ops.object.select_all(action='DESELECT')
    for h in hs: h.select_set(True); h.hide_render = False
    low.select_set(True); low.hide_render = False; bpy.context.view_layer.objects.active = low
    ty = {'normal': 'NORMAL', 'objnormal': 'NORMAL', 'ao': 'AO', 'pos': 'EMIT', 'emit': 'EMIT', 'diffuse': 'DIFFUSE'}[kind]
    kw = dict(type=ty, margin=margin, use_selected_to_active=bool(hs), cage_extrusion=cage, max_ray_distance=max_ray)
    if ty == 'NORMAL': kw['normal_space'] = 'OBJECT' if kind == 'objnormal' else 'TANGENT'
    if ty == 'DIFFUSE': kw['pass_filter'] = {'COLOR'}
    bpy.ops.object.bake(**kw)
    a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(size, size, 4)[::-1]
    np.save(out, a.astype(np.float32)); bpy.data.images.remove(img)
    low.data.materials.clear()
    for m in old: low.data.materials.append(m)
    if kind == 'pos':
        for h, ms in hold.items():
            if h is low: continue
            h.data.materials.clear()
            for m in ms: h.data.materials.append(m)
    print('BAKED', kind, out, 'coverage', float((a[..., 3] > 0).mean()))
    return a


def scale_islands(o, fn):
    """fn(face centres Nx3) -> per-face relative UV scale; islands keep their shape (mean of fn per island) and are repacked."""
    pass


def pack_uv(o, margin=0.004, rotate=True, scale=True):
    activate(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=rotate, scale=scale, margin_method='FRACTION', margin=margin, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')


def export(path, objs, clips=True, quality=88):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    raw = path.replace('.glb', '.raw.glb') if '/public/' not in path else f'{W}/' + os.path.basename(path).replace('.glb', '.raw.glb')
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_texcoords=True, export_normals=True, export_tangents=False,
        export_image_format='WEBP', export_image_quality=quality, export_animations=clips, export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_range=False,
        export_skins=True, export_influence_nb=4, export_morph=True, export_def_bones=False, export_optimize_animation_size=True, export_vertex_color='ACTIVE', export_attributes=False)
    print('EXPORTED', raw, os.path.getsize(raw) // 1024, 'KB', [(o.name, len(tris(o))) for o in objs if o.type == 'MESH']); return raw


# ------------------------------------------------------------------ animation
from beastpose import Poser


class BPoser(Poser):
    """keys Poser poses onto a Blender armature"""
    def __init__(self, ao, bones):
        super().__init__(bones); self.ao = ao; self.rest = {b.name: b.matrix_local.copy() for b in ao.data.bones}

    def key(self, act, f):
        self.solve(); pb = self.ao.pose.bones; wm = {n: self.D[n] @ self.rest[n] for n in self.names}
        for n in self.order:
            r = self.rest[n]; p = self.par[n]
            basis = (self.rest[p].inverted() @ r).inverted() @ (wm[p].inverted() @ wm[n]) if p else r.inverted() @ wm[n]
            l, q, s = basis.decompose(); b = pb[n]; b.rotation_mode = 'QUATERNION'
            pq = self._lastq.get(n)
            if pq is not None and pq.dot(q) < 0: q = -q
            self._lastq[n] = q.copy(); b.rotation_quaternion = q; b.location = l
            b.keyframe_insert('rotation_quaternion', frame=f); 
            if self.L[n].length > 0 or n in self._loc: b.keyframe_insert('location', frame=f); self._loc.add(n)

    def clip(self, name, secs, fn, fps=30, loop=True, step=1):
        """fn(self, t 0..1, seconds) sets a pose; keys every `step` frames."""
        act = bpy.data.actions.new(name); act.use_fake_user = True; self.ao.animation_data_create(); self.ao.animation_data.action = act; self._lastq = {}; self._loc = set()
        N = max(1, round(secs * fps / step)) * step
        # bones whose location changes anywhere must be keyed everywhere
        for f in (0, N // 3, N // 2, 2 * N // 3, N):
            self.clear(); fn(self, f / N, f / fps)
            self._loc |= {n for n in self.names if self.L[n].length > 1e-6}
        for f in range(0, N + 1, step):
            self.clear(); fn(self, (f / N) % 1.0 if loop else f / N, f / fps); self.key(act, f)
        for fc in act.fcurves:
            for k in fc.keyframe_points: k.interpolation = 'LINEAR'
        act.use_frame_range = True; act.frame_start = 0; act.frame_end = N; self.ao.animation_data.action = None; print('CLIP', name, N, 'frames'); return act


def reset_pose(ao):
    for b in ao.pose.bones: b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0); b.scale = (1, 1, 1)
