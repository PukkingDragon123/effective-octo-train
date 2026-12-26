# Step 3 (python3): low mesh UVs + baked maps.  python3 htex.py <work> <id> <packs dir> <fabric dir> [head size] [body size]
#   <work>/<id>_low.npz  : lo, F, UV (atlas), part (0 head, 1 body, 2 mouth, 3 eye socket)
#   <work>/<id>_{head,body}_{col,nor,orm}.png
# Base colour = CC0 MakeHuman photo skins (+ CC0 leather scan on the pret) carried to the new UVs and modulated by the sculpt.
import sys, os, numpy as np, scipy.sparse as sp
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
from hlib import *
work, who, packs, fab = sys.argv[1:5]
HS = int(sys.argv[5]) if len(sys.argv) > 5 else 2048
BS = int(sys.argv[6]) if len(sys.argv) > 6 else 2048
g = np.load(f'{work}/{who}_gen.npz')
s = np.load(f'{work}/{who}_sculpt.npz')
I = sp.load_npz(work + '/interp.npz')
keep, v, hF, F0 = g['keep'], s['hco'], g['hF'], s['F0']
nk, nf = len(keep), len(F0)
lo = s['lo']
FUV = g['FUV'].astype(np.float64)
A1 = packs + '/makehuman_system_assets_cc0/skins/'
A2 = packs + '/skins01_cc0/skins/'
A3 = packs + '/skins02_cc0/skins/'

# ---------------------------------------------------------------- new UVs
c = FUV.mean(1)
part = np.ones(nf, int)
part[(c[:, 0] > 0.635) & (c[:, 1] > 0.149) & (c[:, 1] < 0.82)] = 0
# the body island also reaches u>0.635 (an arm): tell them apart by the island's outline = the head weights
hb = [i for i, b in enumerate(g['bones']) if b.startswith(('head', 'jaw', 'eye', 'oris', 'levator', 'temporalis', 'oculi', 'risorius', 'orbicularis', 'special', 'tongue', 'neck'))]
hw = g['W'][keep][:, hb].sum(1)
part[(part == 0) & (hw[F0].mean(1) < 0.15) & (c[:, 1] > 0.75)] = 1
part[(c[:, 0] > 0.755) & (c[:, 1] < 0.14)] = 2
part[(c[:, 0] < 0.155) & (c[:, 1] > 0.54) & (c[:, 1] < 0.64) & (hw[F0].mean(1) > 0.9)] = 3
# keep whole uv islands together
lab = {}
par = np.arange(nf)


def find(a):
    while par[a] != a:
        par[a] = par[par[a]]
        a = par[a]
    return a


for i in range(nf):
    for k in range(4):
        q = (F0[i, k], round(FUV[i, k, 0], 5), round(FUV[i, k, 1], 5))
        if q in lab:
            par[find(i)] = find(lab[q])
        else:
            lab[q] = i
isl = np.array([find(i) for i in range(nf)])
for k in np.unique(isl):
    m = isl == k
    part[m] = np.bincount(part[m]).argmax()
UV = FUV.copy()
m = part == 0
K = 4.0
x = (FUV[m][..., 1] - 0.149) / (0.818 - 0.149)
y = 1 - (FUV[m][..., 0] - 0.641) / (0.994 - 0.641)
t = (x - 0.5) * 2
UV[m] = np.stack([0.004 + 0.992 * (0.5 + 0.5 * np.arcsinh(K * t) / np.arcsinh(K)), 0.004 + 0.992 * (0.5 + 0.5 * np.arcsinh(1.6 * (y * 2 - 0.62)) / 1.62 - 0.02)], -1)
print('head uv', UV[m].reshape(-1, 2).min(0), UV[m].reshape(-1, 2).max(0), 'parts', np.bincount(part))
lo_, hi_ = UV[m].reshape(-1, 2).min(0), UV[m].reshape(-1, 2).max(0)
UV[m] = 0.004 + 0.992 * (UV[m] - lo_) / (hi_ - lo_)

# body atlas: the hands get 2.2x the texels, the feet 1.6x, the torso 0.72x
for k in np.unique(isl[part == 1]):
    q = np.where(isl == k)[0]
    a, e = FUV[q].reshape(-1, 2).min(0), FUV[q].reshape(-1, 2).max(0)
    if len(q) > 3000:
        sc, at = 0.72, (0.004, 0.996 - 0.72 * (e[1] - a[1]))
    elif a[0] > 0.35:
        sc = 2.18
        at = (0.572, 0.996 - sc * (e[1] - a[1])) if a[0] < 0.5 else (0.572, 0.996 - sc * 2 * (e[1] - a[1]) - 0.01)
    else:
        sc, at = 1.6, ((0.004 if a[0] < 0.1 else 0.285), 0.02)
    UV[q] = (FUV[q] - a) * sc + np.array(at)
    print('  island', len(q), UV[q].reshape(-1, 2).min(0).round(3), UV[q].reshape(-1, 2).max(0).round(3))

# bilinear weights of every sub-face corner in its parent quad (the same pattern for all quads)
nsub = len(hF) // nf
hu = g['hUV'].reshape(nf, nsub * 4, 2).astype(np.float64)
wsub = np.zeros((nsub * 4, 4))
Q = FUV.transpose(0, 2, 1).reshape(-1, 4)       # (nf*2, 4)
Q1 = np.r_[Q, np.ones((1, 4)) * 1e3]
for j in range(nsub * 4):
    wsub[j] = np.linalg.lstsq(Q1, np.r_[hu[:, j].reshape(-1), 1e3], rcond=None)[0]
err = np.abs(np.einsum('jc,ncd->njd', wsub, FUV) - hu).max()
print('sub uv err', err)
hUV = np.einsum('jc,ncd->njd', wsub, UV).reshape(-1, 4, 2)

# ---------------------------------------------------------------- per-vertex data of the sculpt
M = Mesh(hF, len(v))
vn = vnormals(v.astype(np.float64), hF)
nlo = vnormals(lo.astype(np.float64), F0)
np.savez(f'{work}/{who}_low.npz', lo=lo, F=F0, UV=UV.astype(f32), part=part, nlo=nlo)
nl = I @ nlo
nl /= np.linalg.norm(nl, axis=1, keepdims=True)
b = BVH(v, tris(hF))
size = v[:, 2].max() - v[:, 2].min()
ao = b.ao(v, vn, 40, 4e-4, 0.10)
ao2 = b.ao(v, vn, 20, 3e-4, 0.018)
cav = ((M.smooth(v, 12, .8) - v) * vn).sum(1)      # + in creases, - on ridges
cavw = ((M.smooth(v, 60, .9) - v) * vn).sum(1)
ms = {k[2:]: s[k] for k in s.files if k.startswith(('m_', 'r_'))}
cols = dict(P=v, N=vn, NL=nl, ao=ao[:, None], ao2=ao2[:, None], cav=cav[:, None], cavw=cavw[:, None], lips=s['g_lips'][:, None], nails=s['g_nails'][:, None], scalp=s['g_scalp'][:, None], nip=s['g_nipple'][:, None],
            ears=np.clip(I @ g['g_ears'][keep], 0, 1)[:, None], LP=I @ lo, **{k: x[:, None] for k, x in ms.items()})
names, off, stack = [], {}, []
o = 0
for k, a in cols.items():
    a = np.asarray(a, f32)
    off[k] = (o, o + a.shape[1])
    o += a.shape[1]
    stack.append(a)
VA = np.concatenate(stack, 1)


def bake(pid, W):
    fm = np.repeat(np.isin(part, pid), nsub)
    f = hF[fm]
    im, mk = raster(hUV[fm], VA, f, W)
    old, _ = raster(hUV[fm].reshape(-1, 4, 2), g['hUV'][fm].reshape(-1, 2), np.arange(len(f) * 4).reshape(-1, 4), W)
    # low-mesh derivatives per texel by finite differences of the rasterised low position, per island
    T = {k: im[..., a:e] if e - a > 1 else im[..., a] for k, (a, e) in off.items()}
    T['mask'], T['old'] = mk, old
    return T


def grad(a, mk):
    """d/du, d/dv (per uv unit) with one-sided differences at island borders (row 0 is v = 1)"""
    H, W = mk.shape
    a3 = a if a.ndim == 3 else a[..., None]
    out = []
    for ax, sc in ((1, W), (0, -H)):
        f = np.roll(a3, -1, ax) - a3
        bk = a3 - np.roll(a3, 1, ax)
        mf = (np.roll(mk, -1, ax) & mk)[..., None]
        mb = (np.roll(mk, 1, ax) & mk)[..., None]
        out.append((f * mf + bk * mb) / np.maximum(1, mf * 1.0 + mb) * sc)
    return out if a.ndim == 3 else [q[..., 0] for q in out]


def tangent_normal(T, h):
    """tangent-space normal of the sculpt + micro height h (m), for the frame three.js derives from the uv gradients"""
    mk = T['mask']
    Pu, Pv = grad(T['LP'], mk)
    N = T['N'] / (np.linalg.norm(T['N'], axis=-1, keepdims=True) + 1e-9)
    Hu, Hv = grad(T['P'], mk)
    hu, hv = grad(h, mk)
    a, b_ = np.cross(Hv, N), np.cross(N, Hu)
    D = (N * np.cross(Hu, Hv)).sum(-1)
    D = np.where(np.abs(D) < 1e-7, 1e-7, D)
    gr = (a * hu[..., None] + b_ * hv[..., None]) / D[..., None]
    gl = np.linalg.norm(gr, axis=-1, keepdims=True)
    gr *= np.minimum(1, 1.1 / (gl + 1e-6))
    N = N - gr
    N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-9
    NL = T['NL'] / (np.linalg.norm(T['NL'], axis=-1, keepdims=True) + 1e-9)
    t, bt = np.cross(Pv, NL), np.cross(NL, Pu)
    sgn = np.sign((NL * np.cross(Pu, Pv)).sum(-1, keepdims=True))
    t, bt = t * sgn, bt * sgn
    sc = 1 / np.maximum(np.linalg.norm(t, axis=-1), np.linalg.norm(bt, axis=-1)).clip(1e-9)[..., None]
    t, bt = t * sc, bt * sc
    # solve N = x t + y bt + z NL (t, bt are perpendicular to NL)
    tt, tb, bb = (t * t).sum(-1), (t * bt).sum(-1), (bt * bt).sum(-1)
    r1, r2 = (N * t).sum(-1), (N * bt).sum(-1)
    d = (tt * bb - tb * tb).clip(1e-6)
    x, y, z = (r1 * bb - r2 * tb) / d, (r2 * tt - r1 * tb) / d, (N * NL).sum(-1).clip(0.12)
    n = np.stack([x, y, z], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    n[~mk] = (0, 0, 1)
    return n


# ---------------------------------------------------------------- colour helpers (linear light)
lin = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - 0.055)
hexl = lambda h: lin(np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255)
_im = {}


def photo(path, uv, order=1):
    if path not in _im:
        _im[path] = lin(np.asarray(Image.open(path).convert('RGB'), f32) / 255).astype(f32)
    a = _im[path]
    H, W = a.shape[:2]
    y, x = (1 - uv[..., 1]) * H - .5, uv[..., 0] * W - .5
    return np.stack([map_coordinates(a[..., k], [y, x], order=order, mode='nearest', prefilter=order > 1) for k in range(3)], -1).clip(0, 1)


def tri(path, P, N, per_m, gray=False):
    """a tiling scan projected from three sides"""
    w = np.abs(N) ** 4
    w = w / w.sum(-1, keepdims=True).clip(1e-6)
    if path not in _im:
        _im[path] = lin(np.asarray(Image.open(path).convert('RGB'), f32) / 255).astype(f32)
    a = _im[path]
    H, W = a.shape[:2]
    o = 0
    for k, (i, j) in enumerate(((1, 2), (0, 2), (0, 1))):
        y, x = (P[..., j] * per_m * H) % H, (P[..., i] * per_m * W) % W
        o = o + w[..., k:k + 1] * np.stack([map_coordinates(a[..., q], [y, x], order=1, mode='wrap') for q in range(1 if gray else 3)], -1)
    return o


mix = lambda a, b, t: a + (b - a) * (t[..., None] if np.ndim(t) == a.ndim - 1 else t)
lum = lambda a: a @ np.array([.2126, .7152, .0722])


def nz(T, f, oct=3, seed=0, gain=.5, ridged=False, scale=(1, 1, 1)):
    sh = T['P'].shape[:2]
    return fbm((T['P'] * np.array(scale, f32)).reshape(-1, 3), f, oct, gain, seed, ridged).reshape(sh)


def strands(T, axis, seed=0, f=1500):
    """noise drawn out along combed hair: every hair runs over the skull toward the same pole (`axis`, given for the right side)"""
    k = UNIT / .033
    c = np.array([0, L_('noseTip')[1] - .105 * k, L_('noseTip')[2] + .045 * k])
    q = (T['P'] - c).reshape(-1, 3)
    sd = np.where(q[:, :1] < 0, -1., 1.)
    q = q * np.concatenate([sd, np.ones_like(sd), np.ones_like(sd)], 1)
    a = np.array(axis, float) / np.linalg.norm(axis)
    u = np.cross(a, [0, 0, 1.]); u /= np.linalg.norm(u)
    w = np.cross(a, u)
    az = np.arctan2(q @ u, q @ w) * .095 * k
    pol = np.arccos(np.clip(q @ a / np.maximum(np.linalg.norm(q, axis=1), 1e-9), -1, 1)) * .095 * k
    pts = np.stack([az, pol * .035, sd[:, 0] * .01], 1).astype(f32)
    return (fbm(pts, f, 2, .5, seed, False) + .6 * fbm(pts, f * .33, 2, .5, seed + 5, False)).reshape(T['mask'].shape)


def cells(T, f, seed=0):
    a, b_, c_ = worley(T['P'].reshape(-1, 3), f, 1.0, seed)
    return a.reshape(T['mask'].shape), b_.reshape(T['mask'].shape), c_.reshape(T['mask'].shape)


def pores(T, f, seed=1):
    """pits with soft rims (distance to the nearest of a jittered set of points, in cell units)"""
    a, b_, c_ = cells(T, f, seed)
    return gauss(a, 0.30), c_


def get(T, k):
    return T[k] if k in T else np.zeros(T['mask'].shape, f32)


def crisp(ph, uvT, amt, T, wid):
    """lift the fine contrast of an enlarged photo"""
    return np.clip(ph * (ph / np.maximum(1e-4, np.stack([gaussian_filter(ph[..., k], wid) for k in range(3)], -1))) ** amt, 0, 1)


LMK = __import__('json').load(open(os.path.dirname(os.path.abspath(__file__)) + '/hlandmarks.json'))
L_ = lambda n: lo[LMK[n]].astype(np.float64)
UNIT = np.linalg.norm(L_('eyeInR') - L_('eyeInL'))


def near(T, c, r, sc=(1, 1, 1)):
    return gauss(np.linalg.norm((T['P'] - np.asarray(c)) * np.array(sc), axis=-1), r)


def EYES(T):
    return np.maximum(near(T, (L_('eyeInR') + L_('eyeOutR')) / 2, .72 * UNIT, (.85, .6, 1.3)), near(T, (L_('eyeInL') + L_('eyeOutL')) / 2, .72 * UNIT, (.85, .6, 1.3)))


def MOUTH(T):
    return near(T, (L_('lipUp') + L_('lipLo')) / 2, .85 * UNIT, (.8, .5, 1.15))


def NOSE(T):
    return near(T, (L_('alarR') + L_('alarL') + L_('noseTip')) / 3, .55 * UNIT, (1, .6, 1))


def BROWS(T, tilt=0., lift=0., pic='eyebrow010'):
    """the MakeHuman brow strips pressed onto the skin: hair coverage 0..1 per texel"""
    c = s['p_eyebrows_co'].astype(np.float64).copy()
    c[:, 2] += lift - tilt * (np.abs(c[:, 0]) - .030)
    F_, U_ = g['p_eyebrows_F'], g['p_eyebrows_UV'].astype(np.float64)
    q = F_[:, 3] >= 0
    f3 = np.concatenate([F_[:, [0, 1, 2]], F_[q][:, [0, 2, 3]]])
    u3 = np.concatenate([U_[:, [0, 1, 2]], U_[q][:, [0, 2, 3]]])
    m = T['mask'] & (np.minimum(np.linalg.norm(T['P'] - L_('browR'), axis=-1), np.linalg.norm(T['P'] - L_('browL'), axis=-1)) < 1.4 * UNIT)
    p, n = T['P'][m].astype(np.float64), T['NL'][m].astype(np.float64)
    t, i = BVH(c, f3).rays(p - n * .006, n, 0, .016)
    out, h = np.zeros(m.sum(), f32), i >= 0
    k = i[h]
    x = (p - n * .006 + n * t[:, None])[h]
    A_, e1, e2 = c[f3[k, 0]], c[f3[k, 1]] - c[f3[k, 0]], c[f3[k, 2]] - c[f3[k, 0]]
    q_ = x - A_
    a, b2, d_, e, f_ = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1), (q_ * e1).sum(1), (q_ * e2).sum(1)
    dn = a * d_ - b2 * b2 + 1e-30
    v1, v2 = (d_ * e - b2 * f_) / dn, (a * f_ - b2 * e) / dn
    uv = (u3[k] * np.stack([1 - v1 - v2, v1, v2], 1)[..., None]).sum(1)
    al = np.asarray(Image.open(packs + f'/makehuman_system_assets_cc0/eyebrows/{pic}/{pic}.png').convert('RGBA'), f32)[..., 3] / 255
    H, W = al.shape
    out[h] = map_coordinates(al, [(1 - uv[:, 1]) * H - .5, uv[:, 0] * W - .5], order=1, mode='nearest')
    r = np.zeros(T['mask'].shape, f32)
    r[m] = out
    return r


def LIPS(T):
    """(tint 0..1 strongest at the lip line and fading outward, darkness of the line where the lips meet)"""
    a, b_ = (L_('lipUp') + L_('lipLo')) / 2, (L_('mouthR') + L_('mouthL')) / 2
    xm = abs(L_('mouthR')[0] - L_('mouthL')[0]) / 2
    x = T['P'][..., 0] - b_[0]
    d = T['P'][..., 2] - (a[2] + (b_[2] - a[2]) * np.clip(x / xm, -1, 1) ** 2)
    lp = np.clip(T['lips'], 0, 1)
    k = sstep(.30, 1.0, lp) * (.45 + .55 * gauss(d, .0052 * UNIT / .030))
    inside = sstep(.30, .06, np.clip(T['ao'], 0, 1)) * near(T, a, .75 * UNIT, (.7, .5, 1.6))
    return k, np.clip(inside, 0, 1)


exec(open(f'{os.path.dirname(os.path.abspath(__file__))}/paint_{who}.py').read())

ONLY = os.environ.get('ONLY', '')
for nm, pid, W in (('head', [0], HS), ('body', [1], BS)):
    if W <= 0 or (ONLY and ONLY != nm):
        continue
    T = bake(pid, W)
    mk = T['mask']
    col, h, rough, aoK = shade(T, nm)
    n = tangent_normal(T, h.astype(f32))
    aoT = np.clip(T['ao'], 0, 1) ** aoK * np.clip(T['ao2'], 0, 1) ** (0.6 * aoK)
    save = lambda a, k: Image.fromarray((dilate(np.clip(a, 0, 1), mk) * 255 + .5).astype(np.uint8)).save(f'{work}/{who}_{nm}_{k}.png')
    save(srgb(np.clip(col, 0, 1)), 'col')
    save(n * .5 + .5, 'nor')
    save(np.stack([aoT, np.clip(rough, .05, 1), np.zeros_like(rough)], -1), 'orm')
    print('BAKED', who, nm, W, 'fill', mk.mean().round(3))
