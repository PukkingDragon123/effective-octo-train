# Step 5 (python3): low meshes + baked maps + hair, cloth, organs + skeleton + clips -> GLB (then gltfpack: quantised, meshopt)
#   NODE_DIR=<dir with gltfpack + meshoptimizer in node_modules> python3 hbuild.py <work> <id> <out.glb> <packs> [--noclips]
import sys, os, json, subprocess, numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from hrig import *
from hglb import *
from hlib import BVH, tris as qtris, vnormals, sstep, gauss
from scipy.spatial import cKDTree
a = sys.argv[1:]
work, who, out, packs = a[:4]
NODE = os.environ.get('NODE_DIR', os.path.dirname(work.rstrip('/')) + '/node')
G_, S_, L_ = [np.load(f'{work}/{who}_{k}.npz') for k in ('gen', 'sculpt', 'low')]
glb = GLB()
keep = G_['keep']
f32 = np.float32
# ---------------------------------------------------------------- skeleton: the parts of the MakeHuman rig a game needs
KEEP = ['root'] + [f'spine0{i}' for i in range(5, 0, -1)] + ['neck01', 'neck02', 'neck03', 'head', 'jaw']
if who != 'krasue':
    for q in 'RL':
        KEEP += [f'clavicle.{q}', f'upperarm01.{q}', f'upperarm02.{q}', f'lowerarm01.{q}', f'lowerarm02.{q}', f'wrist.{q}']
        KEEP += [f'finger{i}-{j}.{q}' for i in range(1, 6) for j in (1, 2, 3)]
        KEEP += [f'upperleg01.{q}', f'upperleg02.{q}', f'lowerleg01.{q}', f'lowerleg02.{q}', f'foot.{q}', f'toe1-1.{q}', f'toe3-1.{q}']
else:
    KEEP = ['neck01', 'neck02', 'neck03', 'head', 'jaw']
KEEP += ['eye.R', 'eye.L', 'tongue00', 'tongue02', 'tongue03']
src = [str(b) for b in G_['bones']]
par = G_['bparent']
fix = lambda n: n.replace('.', '_')


def up(i):
    while i >= 0 and src[i] not in KEEP:
        i = int(par[i])
    return i


to = np.array([up(i) for i in range(len(src))])
for i, n in enumerate(src):      # toes 2-5 share one bone
    if n.startswith(('toe2', 'toe3', 'toe4', 'toe5')) and who != 'krasue':
        to[i] = src.index('toe3-1.' + n[-1])
    elif n.startswith('toe1') and who != 'krasue':
        to[i] = src.index('toe1-1.' + n[-1])
root_i = src.index(KEEP[0])
to[to < 0] = root_i
order = [i for i in range(len(src)) if src[i] in KEEP]
order.sort(key=lambda i: KEEP.index(src[i]))
names = [fix(src[i]) for i in order]
col_of = {i: k for k, i in enumerate(order)}
bparent = [col_of[up(int(par[i]))] if par[i] >= 0 and up(int(par[i])) >= 0 and i != root_i else -1 for i in order]
bh, bt = S_['bhead'][order].copy(), S_['btail'][order].copy()


def merge(W):
    o = np.zeros((len(W), len(order)), f32)
    for i in range(len(src)):
        o[:, col_of[to[i]]] += W[:, i]
    s = o.sum(1, keepdims=True)
    o[s[:, 0] < 1e-4, names.index('head') if 'head' in names else 0] = 1
    return o / np.maximum(s, 1e-4) if (s > 1e-4).all() else o / o.sum(1, keepdims=True)


Wb = merge(G_['W'][keep])
ORIGIN = np.zeros(3)
SCALE = 1.0
MH = packs + '/makehuman_system_assets_cc0'
FAB = os.path.dirname(work.rstrip('/')) + '/ph'
extra_bones = []         # (name, parent name, head, tail)


def add_bone(n, p, h, t):
    names.append(n)
    bparent.append(names.index(p))
    global bh, bt
    bh, bt = np.r_[bh, [h]], np.r_[bt, [t]]


# ---------------------------------------------------------------- materials, meshes
material = glb.material
parts_, stats = [], {}


def mesh(name, v, F, uv, mats, midx=None, W=None, N=None, bone=None, col=None, morphs=None, lod=None, lod_only=False, err=.05, dec=1):
    """v in the sculpt frame; F (n,3|4), -1 pads triangles; uv per corner; W (n, bones) or one bone name; lod = triangle ratio for LOD1"""
    F, v = np.asarray(F), np.asarray(v, float)
    if F.shape[1] == 3:
        F = np.c_[F, -np.ones(len(F), int)]
        uv = np.concatenate([uv, uv[:, :1] * 0], 1)
    if N is None:
        N = vnormals(v, np.concatenate([F[:, [0, 1, 2]], F[F[:, 3] >= 0][:, [0, 2, 3]]]))
    midx = np.zeros(len(F), int) if midx is None else np.asarray(midx)
    mats = mats if isinstance(mats, (list, tuple)) else [mats]
    if bone:
        W = np.zeros((len(v), len(names)), f32)
        W[:, names.index(bone)] = 1
    if W.shape[1] < len(names):
        W = np.pad(W, ((0, 0), (0, len(names) - W.shape[1])))
    parts_.append(dict(name=name, v=v, F=F, uv=np.asarray(uv, f32), mats=mats, midx=midx, W=np.array(W, f32), N=np.asarray(N, float), col=col, morphs=morphs or {}, lod=lod, lod_only=lod_only, err=err, dec=dec))


def emit(p, l1):
    """one glTF mesh from a part: vertices split where the uv is"""
    prims = []
    mk = list(p['morphs']) if not l1 else []
    nt = 0
    for mi_, m in enumerate(p['mats']):
        fs = p['midx'] == mi_
        if not fs.any():
            continue
        F, uv = p['F'][fs], p['uv'][fs]
        q = F[:, 3] >= 0
        cor = np.arange(F.size).reshape(F.shape)
        # split quads along the shorter diagonal
        P = p['v']
        sw = q & (np.linalg.norm(P[F[:, 0]] - P[F[:, 2]], axis=1) > np.linalg.norm(P[F[:, 1]] - P[F[:, 3]], axis=1) * 1.05) if p.get('flip', True) else q & False
        t = np.concatenate([cor[~sw][:, [0, 1, 2]], cor[~sw & q][:, [0, 2, 3]], cor[sw][:, [0, 1, 3]], cor[sw][:, [1, 2, 3]]])
        vi, u = F.reshape(-1), uv.reshape(-1, 2)
        key = np.c_[vi, np.round(u * 16384).astype(int)]
        _, first, inv = np.unique(key[t.reshape(-1)], axis=0, return_index=True, return_inverse=True)
        cidx = t.reshape(-1)[first]
        idx = inv.reshape(-1).astype(np.uint32)
        vi, u = vi[cidx], u[cidx]
        pos, nor = cv((p['v'][vi] - ORIGIN) * SCALE), cv(p['N'][vi])
        nor /= np.linalg.norm(nor, axis=1, keepdims=True) + 1e-12
        ratio = p['lod'] if l1 else (p['dec'][mi_] if isinstance(p['dec'], (tuple, list)) else p['dec'])
        if ratio < 1:
            idx = simplify(pos, nor, u, idx, ratio, p['err'], NODE)
            keepv = np.unique(idx)
            r = np.zeros(len(vi), int)
            r[keepv] = np.arange(len(keepv))
            idx, vi, u, pos, nor = r[idx], vi[keepv], u[keepv], pos[keepv], nor[keepv]
        # weights: four strongest
        w = p['W'][vi]
        j = np.argsort(-w, 1)[:, :4]
        w = np.take_along_axis(w, j, 1)
        w[w < .004] = 0
        w /= w.sum(1, keepdims=True)
        j[w == 0] = 0
        at = {'POSITION': glb.add(pos, 'VEC3', mm=True, target=34962), 'NORMAL': glb.add(nor, 'VEC3', target=34962), 'TEXCOORD_0': glb.add(np.c_[u[:, 0], 1 - u[:, 1]], 'VEC2', target=34962),
              'JOINTS_0': glb.add(j, 'VEC4', 'H', 34962), 'WEIGHTS_0': glb.add(w, 'VEC4', target=34962)}
        if p['col'] is not None:
            at['COLOR_0'] = glb.add(np.asarray(p['col'], f32)[vi], 'VEC3', target=34962)
        pr = {'attributes': at, 'indices': glb.add(idx, 'SCALAR', 'I', 34963), 'material': m}
        if mk:
            pr['targets'] = [{'POSITION': glb.add(cv(p['morphs'][k][vi] * SCALE), 'VEC3', mm=True, target=34962)} for k in mk]
        prims.append(pr)
        nt += len(idx) // 3
    nm = p['name'] + ('_lod1' if l1 and not p['lod_only'] else '')
    d = {'name': nm, 'primitives': prims}
    if mk:
        d['weights'], d['extras'] = [0.0] * len(mk), {'targetNames': mk}
    glb.meshes.append(d)
    glb.nodes.append({'name': nm, 'mesh': len(glb.meshes) - 1, 'skin': 0})
    stats[nm] = nt
    return len(glb.nodes) - 1


def compact(v, F, *per_vertex):
    use = np.unique(F[F >= 0])
    r = -np.ones(len(v) + 1, int)
    r[use] = np.arange(len(use))
    return (v[use], r[F]) + tuple(x[use] if x is not None else None for x in per_vertex)


def add_hair(color, rough=.45, size=1024, lod=.22, double=True):
    """the cards of hhair.py with their dynamic bones"""
    h = np.load(f'{work}/{who}_hair.npz')
    for n, p, hd, tl in zip(h['bn'], h['bp'], h['bh'], h['bt']):
        add_bone(str(n), str(p), hd, tl)
    W = np.zeros((len(h['v']), len(names)), f32)
    for k, n in enumerate(h['wn']):
        W[:, names.index(str(n))] += h['w'][:, k]
    m = material('hair', f'{work}/hair.png', nor=f'{work}/hair_nor.png', nstr=.8, rough=rough, alpha=.36, double=double, color=color, size=size, q=(82, 0, 0))
    mesh(who + '_hair', h['v'].astype(float), h['F'], h['UV'], m, W=W, N=h['N'].astype(float), lod=lod, err=.3)
    return h


_cl = {}


def fabric(name, fab, **k):
    return material(name, f'{work}/fab_{fab}_col.png', f'{work}/fab_{fab}_nor.png', f'{work}/fab_{fab}_orm.png', double=True, q=(80, 80, 70), **k)


def add_cloth(piece, mats, lod=.3, chain=None, ao=.75, dec=1):
    """a garment of hcloth.py; chain = (bone prefix, weights key, joints key, parent) hangs its loose end on dynamic bones"""
    if not _cl:
        _cl.update(np.load(f'{work}/{who}_cloth.npz'))
    W = merge_as(_cl[piece + '_W'], [str(b) for b in _cl['bones']])
    if chain:
        pre, wk, jk, pr = chain
        P = _cl[jk].astype(float)
        for i in range(len(P) - 1):
            add_bone(f'{pre}_{i}', pr if i == 0 else f'{pre}_{i - 1}', P[i], P[i + 1])
        W = np.pad(W, ((0, 0), (0, len(names) - W.shape[1])))
        for i in range(len(P) - 1):
            W[:, names.index(f'{pre}_{i}')] += _cl[wk][:, i]
    c = _cl[piece + '_c'] * (1 - ao + ao * _cl[piece + '_ao'])[:, None]
    v = _cl[piece + '_v'].astype(float)
    F = _cl[piece + '_F']
    use = np.unique(F)
    r = -np.ones(len(v) + 1, int)
    r[use] = np.arange(len(use))
    mesh(f'{who}_{piece}', v[use], r[F], _cl[piece + '_UV'], mats, _cl.get(piece + '_m'), W[use], vnormals(v, F)[use], col=np.clip(c, 0, 1)[use], lod=lod, err=.3, dec=dec)


def merge_as(W, bn):
    assert bn == src
    o = np.zeros((len(W), len(names)), f32)
    for i in range(len(src)):
        o[:, col_of[to[i]]] += W[:, i]
    return o


def under(pieces, depth=.03, margin=.012):
    """skin covered by cloth is left out: every ray outward from the face centre meets a garment"""
    if not _cl:
        _cl.update(np.load(f'{work}/{who}_cloth.npz'))
    v = np.concatenate([_cl[p + '_v'].astype(float) for p in pieces])
    o = np.r_[0, np.cumsum([len(_cl[p + '_v']) for p in pieces])]
    F = np.concatenate([qtris(_cl[p + '_F']) + k for p, k in zip(pieces, o)])
    b = BVH(v, F)
    F0 = L_['F']
    n = L_['nlo'].astype(float)
    cov = np.zeros(len(lo))
    for q in (np.zeros(3), [0, 0, 1.1], [0, 0, -1.1], [.9, .5, 0], [-.9, -.5, 0]):
        d = n + q
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        t, i = b.rays(lo - n * .001, d, 0, .09)
        cov += i >= 0
    c = cov >= 5
    # keep a margin of skin along the edges of the cloth
    bad = lo[~c]
    d = cKDTree(bad).query(lo)[0]
    c &= d > margin
    return lambda lo_, F_, fc, part: c[F_].all(1)


def cloaked(z0, z1, pieces, bones_=('upperleg', 'spine0', 'root', 'lowerleg', 'pelvis')):
    """trunk and leg skin between two heights is never seen under a skirt or a blouse; plus what `under` finds"""
    k = np.zeros(len(lo))
    for i, n in enumerate(names):
        if n.startswith(tuple(bones_)):
            k += Wb[:, i]
    c = (k > .55) & (lo[:, 2] > z0) & (lo[:, 2] < z1)
    u = under(pieces)
    return lambda lo_, F_, fc, part: ((c[F_].all(1)) & (part == 1)) | u(lo_, F_, fc, part)


# ---------------------------------------------------------------- the monster's own recipe: cloth, hair, organs, face morphs, looks
cfg = {'eye': {}, 'mouth': {}, 'hide': None, 'morphs': {}, 'body_lod': .19}
fu = lambda n, k=1.0: G_['fu_' + n][keep].astype(float) * k
lr = lambda n, k=1.0: fu(n + 'Left', k) + fu(n + 'Right', k)
LM = json.load(open(HERE + '/hlandmarks.json'))
lo = L_['lo'].astype(float)
exec(open(f'{HERE}/build_{who}.py').read())

# ---------------------------------------------------------------- body
F, UV, part = L_['F'], L_['UV'], L_['part']
sel = np.ones(len(F), bool)
eyec = [S_['p_eyes_co'][S_['p_eyes_co'][:, 0] * sg > 0].mean(0) for sg in (1, -1)]
erad = [np.linalg.norm(S_['p_eyes_co'][S_['p_eyes_co'][:, 0] * sg > 0] - e, axis=1).mean() for sg, e in zip((1, -1), eyec)]
# eye sockets: only the first rows behind the lids are ever seen
fc = lo[F].mean(1)
for e, r in zip(eyec, erad):
    sel &= ~((part == 3) & (np.linalg.norm(fc - e, axis=1) < 3 * r) & (fc[:, 1] < e[1] + .1 * r))
if cfg['hide'] is not None:
    sel &= ~cfg['hide'](lo, F, fc, part)
mz = {}
for k, d in cfg['morphs'].items():
    mz[k] = d
# lips closed over the teeth by the morph corrections of each monster; all deltas on the low mesh
uvb = UV.copy()
mo = part == 2
oldm = G_['FUV']
uvb[mo] = (oldm[mo] - np.array([.758, .012])) / .1665 * np.array([.4, .4]) + np.array([.0, .02])
uvb[part == 3] = np.array([.05, .05]) + .02 * (oldm[part == 3] - oldm[part == 3].mean((0, 1)))
lipin = S_['g_lips']
if who == 'krasue':      # all that is left of her body is a hand's breadth of neck: only that piece of the body picture ships
    nq = sel & (part == 1)
    q0, q1 = uvb[nq].reshape(-1, 2).min(0) - .004, uvb[nq].reshape(-1, 2).max(0) + .004
    for k in ('col', 'nor', 'orm'):
        im = Image.open(f'{work}/{who}_body_{k}.png').convert('RGB')
        w_ = im.size[0]
        im.crop((int(q0[0] * w_), int((1 - q1[1]) * w_), int(q1[0] * w_), int((1 - q0[1]) * w_))).resize((768, 384), Image.LANCZOS).save(f'{work}/{who}_neck_{k}.png')
    uvb[nq] = (uvb[nq] - q0) / (q1 - q0)
    print('neck uv', q0, q1)
mats = [material('skinhead', *[f'{work}/{who}_head_{k}.png' for k in ('col', 'nor', 'orm')])]
if who == 'krasue':
    mats.append(material('skinneck', *[f'{work}/{who}_neck_{k}.png' for k in ('col', 'nor', 'orm')]))
elif os.path.exists(f'{work}/{who}_body_col.png'):
    mats.append(material('skinbody', *[f'{work}/{who}_body_{k}.png' for k in ('col', 'nor', 'orm')]))
else:
    mats.append(mats[0])
mouth_m = material('mouth', f'{work}/{who}_mouth.png', orm=None, rough=cfg['mouth'].get('rough', .42))
mats.append(mouth_m)
mi = np.where(part == 3, 0, np.where(part == 2, 2, part))
uvb[part == 3] = UV[part == 0].reshape(-1, 2).mean(0) * 0 + np.array(cfg.get('socket_uv', (.38, .5)))
f_, u_, m_ = F[sel], uvb[sel], mi[sel]
used = np.unique(f_)
rm = -np.ones(len(lo), int)
rm[used] = np.arange(len(used))
nl = L_['nlo'].astype(float)


def rounded(v, F, uv, mi_, W, N, mo, ang=7., lmin=.011, rounds=2):
    """no polygon corners in the outline: edges that turn more than `ang` degrees are halved and the new points put on the
    sculpt (the normals stay the interpolated ones the pictures were baked with, so the shading does not change)"""
    q = F[:, 3] >= 0
    a_, b_ = np.linalg.norm(v[F[:, 0]] - v[F[:, 2]], axis=1), np.linalg.norm(v[F[:, 1]] - v[F[:, 3]], axis=1)
    sw = q & (a_ > b_ * 1.05)
    pick = [(~sw, [0, 1, 2]), (q & ~sw, [0, 2, 3]), (sw, [0, 1, 3]), (sw, [1, 2, 3])]
    T = np.concatenate([F[m][:, k] for m, k in pick])
    U = np.concatenate([uv[m][:, k] for m, k in pick]).astype(float)
    M = np.concatenate([mi_[m] for m, k in pick])
    hi = S_['hco'].astype(float)
    ht = cKDTree(hi)
    for rnd in range(rounds):
        E = np.stack([T, np.roll(T, -1, 1)], -1)
        Es = np.sort(E.reshape(-1, 2), 1)
        ue, inv = np.unique(Es, axis=0, return_inverse=True)
        inv = inv.reshape(-1, 3)
        skin = np.zeros(len(ue), bool)
        skin[inv[M != 2].ravel()] = True
        L = np.linalg.norm(v[ue[:, 0]] - v[ue[:, 1]], axis=1)
        co = (N[ue[:, 0]] * N[ue[:, 1]]).sum(1) / (np.linalg.norm(N[ue[:, 0]], axis=1) * np.linalg.norm(N[ue[:, 1]], axis=1) + 1e-12)
        cut = skin & (L > lmin) & (co < np.cos(np.radians(ang)))
        if not cut.any():
            break
        new = -np.ones(len(ue), int)
        new[cut] = len(v) + np.arange(cut.sum())
        i, j = ue[cut].T
        n = N[i] + N[j]
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        p = (v[i] + v[j]) / 2
        # onto the sculpt, along the normal; at most the bulge a smooth curve through both ends would have
        bulge = np.clip(((N[i] - N[j]) * (v[i] - v[j])).sum(1), 0, None) / 8 * 1.6 + .0004
        d, h = ht.query(p + n * bulge[:, None] * .5, k=4)
        off = (((hi[h] - p[:, None]) * n[:, None]).sum(-1) / (d + 1e-4)).sum(1) / (1 / (d + 1e-4)).sum(1)
        p = p + n * np.clip(off, -.0006, bulge)[:, None]
        v, N, W = np.r_[v, p], np.r_[N, n], np.r_[W, (W[i] + W[j]) / 2]
        mo = {k: np.r_[x, (x[i] + x[j]) / 2] for k, x in mo.items()}
        m3 = new[inv]                 # (triangles, 3): the new point on edge 01, 12, 20
        k = (m3 >= 0).sum(1)
        T2, U2, M2 = [T[k == 0]], [U[k == 0]], [M[k == 0]]
        mU = (U + np.roll(U, -1, 1)) / 2
        for r in range(3):            # one cut edge: two triangles; two: three
            o = [r, (r + 1) % 3, (r + 2) % 3]
            one = (k == 1) & (m3[:, r] >= 0)
            two = (k == 2) & (m3[:, r] < 0)
            a, b, c = o
            X, Y = T, m3
            for sel_, tris_ in ((one, (((X, a), (Y, a), (X, c)), ((Y, a), (X, b), (X, c)))),
                                (two, (((X, a), (X, b), (Y, b)), ((X, a), (Y, b), (Y, c)), ((Y, b), (X, c), (Y, c))))):
                for tr in tris_:
                    T2.append(np.stack([q_[sel_, z] for q_, z in tr], 1))
                    U2.append(np.stack([(U if q_ is X else mU)[sel_, z] for q_, z in tr], 1))
                    M2.append(M[sel_])
        al = k == 3
        for tr in (((0, 0), (1, 0), (1, 2)), ((1, 0), (0, 1), (1, 1)), ((1, 2), (1, 1), (0, 2)), ((1, 0), (1, 1), (1, 2))):
            T2.append(np.stack([(T, m3)[w][al, z] for w, z in tr], 1))
            U2.append(np.stack([(U, mU)[w][al, z] for w, z in tr], 1))
            M2.append(M[al])
        T, U, M = np.concatenate(T2), np.concatenate(U2), np.concatenate(M2)
        print('rounded', rnd, 'edges', int(cut.sum()), 'tris', len(T))
    return v, T, U, M, W, N, mo


bv, bF, bU, bM, bW, bN, bmo = lo[used], rm[f_], u_, m_, Wb[used], nl[used], {k: d[used] for k, d in mz.items()}
if cfg.get('round') is not None:
    bv, bF, bU, bM, bW, bN, bmo = rounded(bv, bF, bU, bM, bW, bN, bmo, **cfg['round'])
body = mesh(who + '_body', bv, bF, bU, mats, bM, bW, bN, morphs=bmo, lod=cfg['body_lod'], dec=cfg.get('body_dec', 1))
print('body quads', len(f_), 'per part', np.bincount(m_))

# ---------------------------------------------------------------- eyes: the eyeball pushed out to the cornea (a real bulge that catches the light)
E, EF, EU, EW = S_['p_eyes_co'].astype(float), G_['p_eyes_F'], G_['p_eyes_UV'].astype(float), merge(G_['p_eyes_W'])
fu0 = np.array([EU[k][:(f >= 0).sum()].mean(0) for k, f in enumerate(EF)])
cor = (fu0[:, 0] > .85) & (fu0[:, 1] < .15)
ec = cfg['eye']
ball = ~cor
P2, F2 = E.copy(), EF[ball]
U2 = EU[ball].copy()
for sg, e, r in zip((1, -1), eyec, erad):
    cf = EF[cor & (E[EF[:, 0]][:, 0] * sg > 0)]
    bv = BVH(E, np.concatenate([cf[:, [0, 1, 2]], cf[cf[:, 3] >= 0][:, [0, 2, 3]]]))
    vs = np.unique(F2[E[F2[:, 0]][:, 0] * sg > 0])
    vs = vs[vs >= 0]
    cen = E[vs].mean(0)
    d = E[vs] - cen
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    t_, i_ = bv.rays(np.tile(cen, (len(vs), 1)), d, 0, 1)
    P2[vs[i_ >= 0]] = (cen + d * t_[:, None])[i_ >= 0]
# both eyes onto one picture, iris in the middle; `iris` > 1 enlarges it
fs = E[F2[:, 0]][:, 0] > 0
for k in (True, False):
    m = fs == k
    u = U2[m]
    c0 = (u.reshape(-1, 2).min(0) + u.reshape(-1, 2).max(0)) / 2
    d = (u - c0) / .275
    r = np.linalg.norm(d, axis=-1, keepdims=True)
    r2 = r / ec.get('iris', 1.0) if ec.get('iris', 1.0) == 1 else np.where(r < .55, r / ec['iris'], r)
    d = d / np.maximum(r, 1e-6) * (r / ec.get('iris', 1.0) ** np.clip(1.6 - r * 1.6, 0, 1))
    U2[m] = .5 + d * .49
v_, F_, w_ = compact(P2, F2, EW)
eye_m = material('eye', f'{work}/{who}_eye.png', rough=ec.get('rough', .07))
# the lids and lashes shade the ball: occlusion in the vertex colours
nv_ = vnormals(v_, np.concatenate([F_[:, [0, 1, 2]], F_[F_[:, 3] >= 0][:, [0, 2, 3]]]))
if (nv_ * (v_ - np.where(v_[:, :1] > 0, eyec[0], eyec[1]))).sum() < 0:
    nv_ = -nv_
f3 = F[part != 3]
eye_ao = BVH(lo, qtris(f3)).ao(v_ + nv_ * 4e-4, nv_, 64, 1e-4, .030)
eye_ao = np.clip(eye_ao, 0, 1)
up_ = np.clip(((v_ - np.where(v_[:, :1] > 0, eyec[0], eyec[1])) / max(erad))[:, 2], -1, 1)
sh_ = np.clip(eye_ao * 1.25, 0, 1) ** 1.25 * (1 - .45 * sstep(.05, .55, up_))
mesh(who + '_eyes', v_, F_, U2, eye_m, W=w_, lod=.30, col=np.stack([sh_, sh_ ** 1.12, sh_ ** 1.18], 1))

# ---------------------------------------------------------------- teeth, tongue
TF, TU = G_['p_teeth_F'], G_['p_teeth_UV'].astype(float).copy()
TU = TU * np.array([.6, .6]) + np.array([.4, .4])
tc = S_['p_teeth_co'].astype(float)
if 'teeth' in cfg:
    tc, TF, TU = cfg['teeth'](tc, TF, TU)
v_, F_, w_ = compact(tc, TF, merge(G_['p_teeth_W']))
# no light reaches the back of a mouth: teeth darken with their distance from the lips
lipy = float(lo[LM['lipUp']][1])
dk = lambda q: np.repeat(np.clip(.80 * np.exp(-np.clip(lipy - .008 - q[:, 1], 0, 1) / .016) + .10, 0, 1)[:, None], 3, 1)
mesh(who + '_teeth', v_, F_, TU, mouth_m, W=w_, dec=.36, err=.2, col=dk(v_))
GF, GU = G_['p_tongue_F'], G_['p_tongue_UV'].astype(float) * .4 + np.array([.0, .6])
v_, F_, w_ = compact(S_['p_tongue_co'].astype(float), GF, merge(G_['p_tongue_W']))
mesh(who + '_tongue', v_, F_, GU, mouth_m, W=w_, col=np.clip(dk(v_) * cfg['mouth'].get('tongue', 1) , 0, 1))
# ---------------------------------------------------------------- lashes and brows
if cfg.get('lash', True) and 'p_eyelashes_F' in G_:
    lash_m = material('lash', f'{work}/lash.png', rough=.5, alpha=.38, double=True, color=cfg.get('lash_color', (.02, .016, .014)))
    for k, ox in (('eyelashes', .5), ('eyebrows', 0.)):
        if f'p_{k}_F' not in G_ or not cfg.get(k, True):
            continue
        u = G_[f'p_{k}_UV'].astype(float) * np.array([.5, 1]) + np.array([ox, 0])
        c = S_[f'p_{k}_co'].astype(float)
        if k == 'eyebrows':
            c = c + np.array([0, .0006, 0])
            c[:, 2] -= cfg.get('brow_tilt', 0) * (np.abs(c[:, 0]) - .030 * cfg.get('brow_mid', 1))
        # the lids carry the lashes through the blink
        near_ = np.argmin(((c[:, None] - lo[None, used]) ** 2).sum(-1), 1) if len(c) < 3000 else None
        md = {n: d[used][near_] for n, d in mz.items()} if near_ is not None else None
        Fl = G_[f'p_{k}_F'].copy()
        if k == 'eyelashes':      # the upper lids only: lower lashes read as smudged ink from a metre away
            zc = np.where(c[Fl[:, 0]][:, 0] > 0, eyec[0][2], eyec[1][2])
            keep_ = c[Fl[:, :3]].mean(1)[:, 2] > zc
            Fl, u = Fl[keep_], u[keep_]
        v_, F_ = compact(c, Fl)
        use = np.unique(Fl[Fl >= 0])
        W_ = merge(G_[f'p_{k}_W'])[use]
        mesh(f'{who}_{k}', v_, F_, u, lash_m, W=W_, morphs={n: d[use] for n, d in md.items()} if md else None)

if 'build' in globals():
    build()

# ---------------------------------------------------------------- skeleton nodes
em = (eyec[0] + eyec[1]) / 2 + np.array([0, max(erad), 0])
add_bone('faceAnchor', 'head', em, em + np.array([0, .03, 0]))
J0 = len(glb.nodes)
H_ = cv((bh - ORIGIN) * SCALE)
for i, n in enumerate(names):
    glb.nodes.append({'name': n, 'translation': (H_[i] - (H_[bparent[i]] if bparent[i] >= 0 else 0)).tolist(), 'rotation': [0, 0, 0, 1]})
for i in range(len(names)):
    if bparent[i] >= 0:
        glb.nodes[J0 + bparent[i]].setdefault('children', []).append(J0 + i)
roots_ = [J0 + i for i in range(len(names)) if bparent[i] < 0]
ibm = np.tile(np.eye(4), (len(names), 1, 1))
ibm[:, 3, :3] = -H_          # column-major
scene = roots_ + [emit(p, False) for p in parts_ if not p['lod_only']] + [emit(p, True) for p in parts_ if p['lod'] or p['lod_only']]
skin = {'inverseBindMatrices': glb.add(ibm.reshape(-1, 16), 'MAT4'), 'joints': list(range(J0, J0 + len(names))), 'skeleton': roots_[0]}
t0, t1 = [sum(v for k, v in stats.items() if ('_lod1' in k) == q) for q in (False, True)]
print('TRIS', t0, 'LOD1', t1, stats)


# ---------------------------------------------------------------- clips
def write_clip(name, secs, fn, fps=20, loop=True, morph=None):
    """fn(rig, t) poses the rig; every key is a pose sampled at fps"""
    rig = (Body if who != 'krasue' else Rig)(names, bparent, (bh - ORIGIN) * SCALE, (bt - ORIGIN) * SCALE)
    n = max(1, int(round(secs * fps)))
    Q, P_ = np.zeros((n + 1, len(names), 4)), np.zeros((n + 1, len(names), 3))
    for k in range(n + 1):
        rig.reset()
        fn(rig, (k % n if loop else k) / fps)
        for i in range(len(names)):
            q = quat(C @ rig.D[i] @ C.T)
            Q[k, i] = q if k == 0 or np.dot(Q[k - 1, i], q) >= 0 else -q
            P_[k, i] = C @ rig.T[i]
    ti = glb.add(np.arange(n + 1) / fps, 'SCALAR', mm=True)
    ch, sa = [], []
    for i, nm in enumerate(names):
        rest = np.array(glb.nodes[J0 + i]['translation'])
        for path, arr, moved in (('rotation', Q[:, i], np.abs(np.abs(Q[:, i, 3]) - 1).max() > 1e-7), ('translation', P_[:, i] + rest, np.abs(P_[:, i]).max() > 1e-5)):
            if moved:
                sa.append({'input': ti, 'output': glb.add(arr, 'VEC4' if path == 'rotation' else 'VEC3'), 'interpolation': 'LINEAR'})
                ch.append({'sampler': len(sa) - 1, 'target': {'node': J0 + i, 'path': path}})
    glb.anims.append({'name': name, 'channels': ch, 'samplers': sa})
    print('CLIP', name, secs, len(ch))


if '--noclips' not in a:
    rig0 = (Body if who != 'krasue' else Rig)(names, bparent, (bh - ORIGIN) * SCALE, (bt - ORIGIN) * SCALE)
    exec(open(f'{HERE}/clips_{who}.py').read())
raw = f'{work}/{who}_raw.glb'
glb.save(raw, scene, skin)
print('RAW', round(os.path.getsize(raw) / 1e6, 2), 'MB')
if out != 'x':
    subprocess.check_call([NODE + '/node_modules/.bin/gltfpack', '-i', raw, '-o', out, '-cc', '-kn', '-km', '-ke', '-vp', '16', '-vt', '14', '-vn', '10', '-af', '0', '-ar', '14'])
    print('GLB', out, round(os.path.getsize(out) / 1e6, 2), 'MB')
