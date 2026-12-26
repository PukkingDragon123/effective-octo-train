# The giant hand at the shrine: photogrammetry of a real hand ("My hand", omoideshabou, CC BY) straightened, starved and
# elongated, with sculpted tendons, veins, hollows and long broken nails (surface: horn scan by bluebie, public domain).
# Output convention = src/creatures/hand.js: unit = palm length, wrist at the origin, fingers up, palm toward glTF +Z, thumb +X.
#   stage 1 (geometry + bakes): blender -b --factory-startup -P giantHand_build.py -- 1 ; python3 beast_tex.py hand ; stage 2 (rig + export): ... -- 2
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastlib import *
stage = sys.argv[-1]; OUT = W + '/hand'; os.makedirs(OUT, exist_ok=True)

FING = {  # (x, z) read on the aligned scan, back of the hand
    'i': [(-.100, -.030), (-.125, .122), (-.143, .196), (-.150, .252)], 'm': [(-.025, -.012), (-.025, .128), (-.027, .207), (-.024, .283)],
    'r': [(.043, -.028), (.056, .100), (.068, .178), (.076, .242)], 'p': [(.105, -.062), (.126, .048), (.136, .095), (.133, .133)],
    't': [(-.095, -.225), (-.165, -.108), (-.212, -.022), (-.245, .046)]}
STRETCH = {'i': 1.30, 'm': 1.30, 'r': 1.32, 'p': 1.45, 't': 1.18}


def build():
    bpy.ops.wm.open_mainfile(filepath=W + '/scan.blend'); o = bpy.data.objects['scan']
    # cut the torn bottom cap
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -.625 + (v.co.x) * .0], context='VERTS')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(o.data); bm.free()
    p = co(o); bvh = BVHTree.FromPolygons([Vector(x) for x in p], tris(o).tolist())
    def mid(x, z):
        a = bvh.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]; b = bvh.ray_cast(Vector((x, 1, z)), Vector((0, -1, 0)))[0]
        return np.array([x, (a.y + b.y) / 2 if a and b else 0, z])
    J = {}
    for f, q in FING.items():
        J[f] = [mid(*k) for k in q[:3]] + [mid(q[3][0], q[3][1] - .02) + (0, 0, .02)]
    wrist = mid(-.0, -.285); elbow = mid(.075, -.6)
    segs = {'arm': (elbow, wrist, 1.5)}
    for f, q in J.items():
        if f != 't': segs['wrist#' + f] = (wrist, q[0] * .93 + wrist * .07, 1.25)
        for k in range(3): segs[f + str(k + 1)] = (q[k], q[k + 1], 1.0 if f != 't' or k else 1.25)
    segs['wrist#h'] = (wrist, np.array(J['p'][0]) * .9 + wrist * .1 + (.02, 0, -.03), 1.3)
    names = list(segs); D = np.stack([seg_dist(p, a, b)[0] / r for a, b, r in segs.values()], 1); Wt = 1 / np.maximum(D, 1e-4) ** 5; Wt /= Wt.sum(1, keepdims=True)
    # webs: a finger may not grab its neighbour's skin
    A = adjacency(o)
    for _ in range(60): Wt = .4 * Wt + .6 * (A @ Wt)
    bones = ['arm', 'wrist'] + [f + str(k) for f in 'imrpt' for k in (1, 2, 3)]
    M = np.zeros((len(p), len(bones)))
    for i, n in enumerate(names): M[:, bones.index(n.split('#')[0])] += Wt[:, i]
    # straighten (curl 0 = straight finger in the palm plane) and elongate
    G = {'arm': np.eye(4), 'wrist': np.eye(4)}; NJ = {}
    def rot_to(u, v):
        return np.array(Vector(u).rotation_difference(Vector(v)).to_matrix())
    for f, q in J.items():
        nh = q[0].copy(); NJ[f] = [nh.copy()]
        d0 = q[3] - q[0]; base = np.array([d0[0], .10 * abs(d0[2]) if f != 't' else d0[1], d0[2]]); base /= np.linalg.norm(base)
        for k in range(3):
            u = q[k + 1] - q[k]; L = np.linalg.norm(u); u /= L; tgt = base if f != 't' else (u * .5 + base * .5); tgt = tgt / np.linalg.norm(tgt)
            s = 1 + (STRETCH[f] - 1) * (1 if k or f == 't' else .8); S = np.eye(3) + (s - 1) * np.outer(u, u); R = rot_to(u, tgt); m = np.eye(4); m[:3, :3] = R @ S; m[:3, 3] = nh - R @ S @ q[k]
            G[f + str(k + 1)] = m; nh = nh + tgt * L * s; NJ[f].append(nh.copy())
    p = lbs(p, M, bones, G); setco(o, p)
    # ---- sculpt (all in scan units, back of the hand = -Y)
    n = normals(o); back = sstep(.15, .6, -n[:, 1]); palm = sstep(.15, .6, n[:, 1]); xz = p[:, [0, 2]]
    warp = np.c_[noise3(p, .09, 3), noise3(p, .09, 4)] * .010
    def poly(pts, q=None):
        q = xz if q is None else q; d = np.full(len(q), 9.); pts = np.asarray(pts, float)
        for a, b in zip(pts[:-1], pts[1:]): d = np.minimum(d, seg_dist(q, a, b)[0])
        return d
    h = np.zeros(len(p)); wr = wrist[[0, 2]]; vein = np.zeros(len(p))
    low = sstep(-.02, -.08, p[:, 2])
    for f in 'imrp':
        k = NJ[f][0][[0, 2]]; h += back * .0085 * gauss(poly([wr * .75 + k * .25, k], xz), .0075) * sstep(-.30, -.2, p[:, 2])
        h += .010 * gauss(np.linalg.norm(p - (NJ[f][0] + (0, -.035, 0)), axis=1), .020)                                   # knuckle heads
        for j in (1, 2): h += (.0055 if j == 1 else .0035) * gauss(np.linalg.norm(p - NJ[f][j], axis=1), .020)              # swollen joints
    for a, b in ('im', 'mr', 'rp'):
        k = (NJ[a][0] + NJ[b][0])[[0, 2]] / 2; h -= back * .012 * gauss(poly([wr * .55 + k * .45, wr * .12 + k * .88], xz), .015)  # wasted interossei
    kt = (NJ['i'][0] * .5 + NJ['t'][1] * .5)[[0, 2]]; h -= back * .016 * gauss(poly([kt, wr * .5 + kt * .5]), .02)
    h -= palm * .014 * gauss(np.linalg.norm(xz - np.array([.005, -.12]), axis=1), .055)                                      # hollow palm
    h += .015 * gauss(np.linalg.norm(p - (wrist + (.085, -.05, -.015)), axis=1), .024) + .009 * gauss(np.linalg.norm(p - (wrist + (-.075, -.02, .0)), axis=1), .022)
    for x0, x1 in ((-.02, .03), (.03, .085)): h += back * .006 * gauss(poly([(x0 * .6, -.30), (x1 + .02, -.60)]), .010) * sstep(-.26, -.33, p[:, 2])
    h += palm * .010 * (gauss(poly([(-.005, -.27), (.035, -.60)]), .008) + gauss(poly([(.022, -.27), (.07, -.60)]), .007)) * sstep(-.24, -.31, p[:, 2])
    h -= .013 * sstep(-.30, -.42, p[:, 2]) * (.4 + .6 * back)
    q2 = xz + warp
    for w0, pts in ((.0062, [(.03, -.62), (.02, -.5), (-.012, -.4), (-.042, -.3), (-.047, -.2), (-.062, -.12), (-.063, -.03)]), (.0052, [(-.047, -.2), (-.005, -.155), (.01, -.09), (.008, -.02)]),
                    (.0046, [(-.005, -.155), (.045, -.165), (.072, -.11), (.076, -.03)]), (.0056, [(.045, -.165), (.07, -.24), (.09, -.34), (.12, -.48), (.14, -.6)]),
                    (.0040, [(-.047, -.2), (-.088, -.165), (-.108, -.09)]), (.0036, [(.02, -.5), (.06, -.45), (.095, -.36)]), (.003, [(-.012, -.4), (-.06, -.36), (-.085, -.27)])):
        g = gauss(poly(pts, q2), w0); h += back * g * w0 * 1.25; vein = np.maximum(vein, back * g)
    # finger shafts wasted between the joints
    for f in 'imrpt':
        for k in range(3):
            d, t = seg_dist(p, NJ[f][k], NJ[f][k + 1]); h -= (.0075 if f != 't' else .005) * np.exp(-(d / .032) ** 4) * np.sin(np.clip(t, 0, 1) * math.pi) ** 1.2 * (1 if k < 2 else .45)
    A = adjacency(o); h = lap_smooth(A, h, 14); p = p + n * h[:, None]
    # the stretched webs between the fingers: relax the skin there
    for a, b in ('im', 'mr', 'rp', 'it'):
        wb = (NJ[a][0] * .62 + NJ[a][1] * .38 + NJ[b][0] * .62 + NJ[b][1] * .38) / 2 if b != 't' else (NJ['i'][0] * .7 + NJ['t'][1] * .3); m_ = gauss(np.linalg.norm((p - wb) * (1, .6, .8), axis=1), .026); p = lap_smooth(A, p, 60, .8, np.clip(m_ * 1.5, 0, 1))
    # skin relief from the photograph itself (creases, pores): fine luminance, aligned with the scan by construction
    img = next(m for m in bpy.data.images if m.size[0] > 8); iw, ih = img.size; px = np.empty(iw * ih * 4, np.float32); img.pixels.foreach_get(px); lum = px.reshape(ih, iw, 4)[..., :3] @ np.array([.4, .45, .15])
    uvl = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers.active.data.foreach_get('uv', uvl); uvl = uvl.reshape(-1, 2); li = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', li)
    vuv = np.zeros((len(p), 2)); vuv[li] = uvl; s = lum[np.clip((vuv[:, 1] * ih).astype(int), 0, ih - 1), np.clip((vuv[:, 0] * iw).astype(int), 0, iw - 1)]
    fine = s - lap_smooth(A, s, 14); mid_ = lap_smooth(A, s, 14) - lap_smooth(A, s, 90); fine = np.clip(fine, -.06, .06); mid_ = np.clip(mid_, -.08, .08)
    p = p + n * (fine * .012 + mid_ * .030)[:, None]
    # longer forearm (it is mostly under the ground): stretch below the wrist
    z = p[:, 2]; lo = z < -.40; k = 2.3; cx = np.array([.045, .0]); p[lo, 2] = -.40 + (z[lo] + .40) * k
    setco(o, p)
    # units: palm length 1, wrist at 0, turned so that the palm faces -Y (glTF +Z) and the thumb is at +X
    U = NJ['m'][0][2] - wrist[2]; T0 = Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(1 / U, 4) @ Matrix.Translation(-Vector(wrist)); o.data.transform(T0); o.data.update()
    P = lambda v: np.array(T0 @ Vector(v))
    J2 = {f: [P(v).tolist() for v in q] for f, q in NJ.items()}
    # vertex masks travel as attributes
    for nm, a in (('vein', vein), ('nail', np.zeros(len(p)))):
        at = o.data.attributes.new(nm, 'FLOAT', 'POINT'); at.data.foreach_set('value', a.astype(np.float32))
    # skinning weights are kept in vertex groups through the decimation
    set_weights(o, bones, M)
    print('joints', {f: np.round(v, 3).tolist() for f, v in J2.items()}, 'U', U)
    nails = make_nails(o, J2)
    json.dump(dict(J=J2, arm=[P(elbow * [1, 1, 1]).tolist()[0], 0, float(co(o)[:, 2].min())]), open(OUT + '/joints.json', 'w')); return o, nails


def make_nails(o, J):
    """Long, thick, ridged, broken nail plates that sit on the real nail bed: each plate follows the finger's own dorsal surface."""
    p = co(o); bvh = BVHTree.FromPolygons([Vector(x) for x in p], tris(o).tolist()); rng = np.random.RandomState(5); V, F, UV, WT = [], [], [], []
    for fi, f in enumerate('imrpt'):
        a, b = np.array(J[f][2]), np.array(J[f][3]); d = b - a; L = np.linalg.norm(d); d /= L
        up = np.array([0, 1., 0]) if f != 't' else np.array([.30, .88, .25]); up = up - d * (up @ d); up /= np.linalg.norm(up); sd = np.cross(d, up)
        wd = {'i': .066, 'm': .070, 'r': .066, 'p': .054, 't': .080}[f]; ext = {'i': .30, 'm': .19, 'r': .34, 'p': .27, 't': .22}[f]; nu, nv = 13, 26; base = len(V); off = rng.rand() * 10
        L0 = .48 * L; total = (L - L0) + ext; G = np.zeros((2, nv, nu, 3))
        for iv in range(nv):
            v = iv / (nv - 1); s = L0 + v * total
            for iu in range(nu):
                u = iu / (nu - 1) * 2 - 1; edge = 1 - .10 * (1 - min(1, v * 7)) ** 2; w = wd * edge * (1 - .22 * max(0, v - .55) / .45)
                q = a + d * min(s, L * .90) + sd * u * w; hit = bvh.ray_cast(Vector(q + up * .3), Vector(-up), .6)[0]
                bow = math.sqrt(max(0, 1 - (u * .80) ** 2)); r = q + up * (np.dot(np.array(hit) - q, up) if hit else 0.0)
                c = a + d * min(s, L * .90); hc = bvh.ray_cast(Vector(c + up * .3), Vector(-up), .6)[0]; top = np.dot(np.array(hc) - c, up) if hc else .06
                arch = c + sd * u * w + up * (top - wd * .62 * (1 - bow)); k = sstep(.0, .25, np.array(v)); r = r * (1 - k) * .5 + arch * (.5 + .5 * k)
                over = max(0, s - L * .90); r = r + d * over * (1 if abs(u) < 9 else 1) - up * (over ** 2) * (.9 if f != 't' else .6) * 1.1
                # broken, uneven free edge
                if v > .7: r = r - d * (max(0, v - .7) / .3) ** 2 * ext * (.22 * abs(math.sin(u * 2.3 + off)) + .20 * rng.rand() * (iu % 3 == 0) + .16 * abs(u) ** 3)
                sink = .022 * (1 - min(1, v * 9)) ** 1.5 + .012 * abs(u) ** 6 * (1 - sstep(.45, .62, np.array(v))); r = r - up * sink; ridge = .0022 * math.sin(u * 17 + off) * (.4 + v) + .0025 * noise3(np.array([[u * 3 + off, v * 5, fi]]), 1.0, 7)[0]
                th = .010 + .010 * v; G[0, iv, iu] = r + up * (ridge + .006); G[1, iv, iu] = r + up * (.006 - th * (1 - .6 * abs(u) ** 4))
        vid = lambda k, iv, iu: base + k * nv * nu + iv * nu + iu
        V += list(G[0].reshape(-1, 3)) + list(G[1].reshape(-1, 3)); UV += [(fi, iu / (nu - 1), iv / (nv - 1), k) for k in range(2) for iv in range(nv) for iu in range(nu)]; WT += [f + '3'] * (2 * nv * nu)
        flip = np.dot(np.cross(G[0, 1, 0] - G[0, 0, 0], G[0, 0, 1] - G[0, 0, 0]), up) < 0
        def quad(a_, b_, c_, d_): F.append((a_, b_, c_, d_) if not flip else (d_, c_, b_, a_))
        for iv in range(nv - 1):
            for iu in range(nu - 1):
                quad(vid(0, iv, iu), vid(0, iv + 1, iu), vid(0, iv + 1, iu + 1), vid(0, iv, iu + 1)); quad(vid(1, iv, iu + 1), vid(1, iv + 1, iu + 1), vid(1, iv + 1, iu), vid(1, iv, iu))
            quad(vid(0, iv + 1, 0), vid(0, iv, 0), vid(1, iv, 0), vid(1, iv + 1, 0)); quad(vid(0, iv, nu - 1), vid(0, iv + 1, nu - 1), vid(1, iv + 1, nu - 1), vid(1, iv, nu - 1))
        for iu in range(nu - 1): quad(vid(0, nv - 1, iu), vid(1, nv - 1, iu), vid(1, nv - 1, iu + 1), vid(0, nv - 1, iu + 1))
    no = mesh('nails', V, F); at = no.data.attributes.new('nail', 'FLOAT', 'POINT'); at.data.foreach_set('value', np.array([.05 + .9 * u[2] for u in UV], np.float32))
    for g in sorted(set(WT)): no.vertex_groups.new(name=g).add([i for i, x in enumerate(WT) if x == g], 1.0, 'REPLACE')
    np.save(OUT + '/nail_uv.npy', np.array(UV)); no['uvs'] = [float(x) for u in UV for x in u]; return no


def stage1():
    hi, nails = build(); hi.name = 'hand_high'
    lo = dup(hi, 'hand_low'); 
    for m in list(lo.data.materials): pass
    apply_mods(lo); decimate(lo, 26000); weld(lo, 1e-4); print('low tris', len(tris(lo)))
    # UV: palm chart + back chart, split along the silhouette of the smoothed normal field
    me = lo.data; n = normals(lo); A = adjacency(lo); ns = n.copy()
    for _ in range(12): ns = A @ ns
    p = co(lo); fc = np.array([list(f.vertices) for f in me.polygons]); side = ns[fc].mean(1)[:, 1] > 0
    # majority filter so that the seam is one clean line
    import collections
    ef = collections.defaultdict(list)
    for i, f in enumerate(me.polygons):
        for ek in f.edge_keys: ef[ek].append(i)
    nb = [[] for _ in side]
    for ek, fs in ef.items():
        if len(fs) == 2: nb[fs[0]].append(fs[1]); nb[fs[1]].append(fs[0])
    for _ in range(30):
        side = np.array([(sum(side[j] for j in b) + side[i] * .5) > (len(b) + .5) / 2 if b else side[i] for i, b in enumerate(nb)])
    for l in list(me.uv_layers): me.uv_layers.remove(l)
    me.uv_layers.new(name='UVMap')
    for e in me.edges: e.use_seam = False
    ekm = {e.key: e for e in me.edges}
    for ek, fs in ef.items():
        if len(fs) == 2 and side[fs[0]] != side[fs[1]]: ekm[ek].use_seam = True
    activate(lo); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    # nails into the same atlas
    Q = np.load(OUT + '/nail_uv.npy'); l = nails.data.uv_layers.new(name='UVMap')
    for f in nails.data.polygons:
        ks = [int(Q[v][3]) for v in f.vertices]
        for li in f.loop_indices:
            v = nails.data.loops[li].vertex_index; fi, u, t, k = Q[v]; under = min(ks) == 1  # rims share the top island (a sliver just outside it)
            off = .006 if (k == 1 and not under) else 0; uu = .02 + (u + (off if u > .5 else -off if u < .5 else 0)) * .055; tt = (t + (off if t > .5 else 0)) * .19
            l.data[li].uv = (fi * .15 + (.075 if under else 0) + uu, tt)
    nh = dup(nails, 'nails_high'); modify(nh, 'SUBSURF', levels=2, render_levels=2)
    low = joined([lo, nails], 'hand'); 
    # arm chart squeezed: it hides in the mist; average texel density first
    activate(low); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT'); pack_uv(low, .003)
    low.data.materials.clear(); low.data.materials.append(bpy.data.materials.new('skin'))
    if not nh.data.materials: nh.data.materials.append(_bake_mat_gray())
    for ob in (hi, nh):
        if 'nail' not in ob.data.attributes: ob.data.attributes.new('nail', 'FLOAT', 'POINT')
        if 'vein' not in ob.data.attributes: ob.data.attributes.new('vein', 'FLOAT', 'POINT')
    S = 2048; hs = [hi, nh]
    bake(low, hs, 'normal', S, OUT + '/nrm.npy', .03); bake(low, hs, 'ao', S // 2, OUT + '/ao.npy', .03, samples=24); bake(low, hs, 'pos', S, OUT + '/pos.npy', .03); bake(low, hs, 'objnormal', S, OUT + '/on.npy', .03)
    import beastlib
    photo = next(m for m in bpy.data.images if m.size[0] > 8); hm = list(hi.data.materials); hi.data.materials.clear(); hi.data.materials.append(beastlib._bake_mat('img', photo))
    bake(low, hs, 'emit', S, OUT + '/diff.npy', .03); hi.data.materials.clear(); [hi.data.materials.append(m) for m in hm]
    for at in ('vein', 'nail'):
        old = {}
        for h in hs: old[h] = list(h.data.materials); h.data.materials.clear(); h.data.materials.append(beastlib._bake_mat('attr', at))
        bake(low, hs, 'emit', S // 2, OUT + f'/{at}.npy', .03)
        for h, ms in old.items():
            h.data.materials.clear(); [h.data.materials.append(m) for m in ms]
    bpy.ops.wm.save_as_mainfile(filepath=OUT + '/hand.blend')


def _unused():
    pass


def _bake_mat_gray():
    m = bpy.data.materials.new('nailgray'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.5, .45, .36, 1); return m


def stage2():
    bpy.ops.wm.open_mainfile(filepath=OUT + '/hand.blend'); low = bpy.data.objects['hand']; j = json.load(open(OUT + '/joints.json')); J = j['J']
    for x in list(bpy.data.objects):
        if x is not low: bpy.data.objects.remove(x, do_unlink=True)
    B = [('arm', None, (0, 0, -1.9), (0, 0, 0), (0, -1, 0)), ('wrist', 'arm', (0, 0, 0), (0, 0, .9), (0, -1, 0))]
    for f in 'imrpt':
        for k in range(3): B.append((f + str(k + 1), 'wrist' if k == 0 else f + str(k), J[f][k], J[f][k + 1], (0, -1, 0)))
        B.append((f + '4', f + '3', J[f][3], (np.array(J[f][3]) + (np.array(J[f][3]) - np.array(J[f][2])) * .3).tolist(), (0, -1, 0)))
    ao = armature('giantHand', B)
    m = image_mat('skin', OUT + '/base.png', OUT + '/normal.png', OUT + '/orm.png'); low.data.materials.clear(); low.data.materials.append(m)
    for a in list(low.data.attributes):
        if a.name in ('vein', 'nail'): low.data.attributes.remove(a)
    l1 = dup(low, 'hand_lod1'); decimate(l1, 6500); bind(low, ao); bind(l1, ao); bpy.ops.wm.save_as_mainfile(filepath=OUT + '/hand_final.blend'); export(REPO + '/public/assets/creatures/giantHand.glb', [ao, low, l1], clips=False)


if __name__ == '__main__': stage1() if stage == '1' else stage2()
