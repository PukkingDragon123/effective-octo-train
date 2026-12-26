# Step 4b (python3): hair as cards that follow guide strands grown from the scalp, falling over the head and body.
#   python3 hhair.py <work> <id>  ->  <work>/<id>_hair.npz : v, F, UV, N, W (weights), chains (dynamic bones)
import sys, json, os, numpy as np
from hlib import *
HERE = os.path.dirname(os.path.abspath(__file__))
work, who = sys.argv[1:3]
g, s, lw = [np.load(f'{work}/{who}_{k}.npz') for k in ('gen', 'sculpt', 'low')]
LM = json.load(open(HERE + '/hlandmarks.json'))
v, F = s['hco'].astype(float), g['hF']
lo, F0 = lw['lo'].astype(float), lw['F']
bones = [str(b) for b in g['bones']]
J = lambda n: s['bhead'][bones.index(n)]
lm = lambda n: lo[LM[n]]
vn = vnormals(v, F)
scalp = s['g_scalp']
hz = lm('glab')[2]
R = np.random.RandomState(11)
# what the hair lies on: the outer skin (no mouth, sockets)
part = np.repeat(lw['part'], len(F) // len(F0))
ok = np.zeros(len(v), bool)
ok[F[np.isin(part, [0, 1])]] = True
_arm = np.zeros(len(v))
import scipy.sparse as sp
I_ = sp.load_npz(work + '/interp.npz')
for i_, b_ in enumerate(bones):      # hair does not lie on arms: they move
    if b_.startswith(('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')):
        _arm += np.asarray(I_ @ g['W'][g['keep']][:, i_]).ravel()
ok &= _arm < .35
REACH = .12
idx = np.where(ok)[0]
tree = cKDTree(v[idx])
headc = (J('head') + np.array([0, 0, .09]))
crown = v[np.argmax(v[:, 2] - .3 * np.abs(v[:, 1] - headc[1]))]


def surface(p):
    d, i = tree.query(p)
    i = idx[i]
    n = vn[i]
    return ((p - v[i]) * n).sum(-1), n, v[i]


def roots(n, mask, seed=1, gap=.5):
    """n points spread evenly (best candidate) over the vertices where mask > .5"""
    r = np.random.RandomState(seed)
    c = np.where(mask > .5)[0]
    c = c[r.permutation(len(c))[:9000]]
    p = v[c]
    pick = [0]
    d = np.linalg.norm(p - p[0], axis=1)
    for _ in range(n - 1):
        j = int(np.argmax(d * r.uniform(1 - gap, 1, len(d))))
        pick.append(j)
        d = np.minimum(d, np.linalg.norm(p - p[j], axis=1))
    return c[pick]


def grow(p0, d0, L, lift, ds=.014, gravity=.10, stiff=.0, wander=.0, seed=0, field=None, start=.0015, body=True, fall=3.5):
    """one strand: from p0 along d0, pulled down, resting on the skin `lift` metres above it"""
    r = np.random.RandomState(seed)
    p, d = np.array(p0, float), unit(d0)
    P = [p.copy()]
    n = max(3, int(L / ds))
    w = r.normal(0, 1, 3)
    for k in range(n):
        t = k / n
        if field is not None:
            f = field(p, t)
            if f is not None:
                d = unit(d + f)
        far = min(1., max(0., (surface(p)[0] - 1.4 * lift) / .012)) if fall else 0
        d = unit(d * np.array([1 - .22 * far, 1 - .22 * far, 1]) + np.array([0, 0, -gravity * (1 + fall * far)]))
        if wander:
            w = w * .85 + r.normal(0, 1, 3) * .5
            d = unit(d + w * wander)
        p = p + d * ds
        sd, nn, q = surface(p)
        h = start + (lift - start) * min(1, t * 6)
        if sd < h and np.linalg.norm(p - q) < REACH and (body or p[2] > J('neck02')[2]):
            p = p + nn * (h - sd)
            d = unit(d - min(0, d @ nn) * nn * 1.05)
        P.append(p.copy())
    return np.array(P)


unit = lambda a: np.asarray(a, float) / (np.linalg.norm(a) + 1e-12)
V, FF, U, NN, W, CH = [], [], [], [], [], []
nv = 0


def resample(P, n, pw=1.0):
    s_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, 1, n) ** pw * s_[-1]
    return np.stack([np.interp(t, s_, P[:, k]) for k in range(3)], 1), s_[-1]


def card(P, width, tile, segs=8, taper=.8, curve=.22, chain=None, normal=None, twist=0., flip=False, vr=(0, 1), wroot=1.0, across=3, both=False, dense=1.35, span=(0, 1)):
    """a strip along P: `across` vertices wide, bowed outward; normals blend from the skull to the strip so the light rolls over the lock"""
    global nv
    P, L = resample(P, segs + 1, dense)       # shorter spans where it bends over the skull
    if both:      # a short first span, so the turn in the picture falls on a row of vertices
        q = np.r_[0, .08, .16, np.linspace(.16, 1, segs)[1:]]
        P = np.stack([np.interp(q, np.linspace(0, 1, len(P)), P[:, k]) for k in range(3)], 1)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    sd, sn, _ = surface(P)
    away = P - np.array([0, headc[1], 0])
    away[:, 2] = 0
    far = sstep(.02, .10, np.clip(sd, 0, 1))[:, None]
    nn = sn * (1 - far) + away / (np.linalg.norm(away, axis=1, keepdims=True) + 1e-9) * far if normal is None else np.tile(unit(normal), (len(P), 1))
    nn = nn - (nn * T).sum(1, keepdims=True) * T
    for _ in range(2):
        nn[1:-1] = (nn[:-2] + nn[1:-1] * 2 + nn[2:]) / 4
    nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
    S = np.cross(T, nn)
    if twist:
        a = np.linspace(0, twist, len(P))[:, None]
        nn, S = nn * np.cos(a) + S * np.sin(a), S * np.cos(a) - nn * np.sin(a)
    t = np.linspace(0, 1, len(P)) ** dense if not both else np.interp(q, np.linspace(0, 1, 40), np.linspace(0, 1, 40) ** dense)
    w = width * (np.clip(t / .08, 0, 1) * (1 - wroot) + wroot) * (1 - (1 - taper) * t)
    x = np.linspace(-1, 1, across)
    pts = P[:, None] + S[:, None] * (x[None, :, None] * w[:, None, None] / 2) - nn[:, None] * ((x ** 2)[None, :, None] * curve * w[:, None, None])
    q_ = pts.reshape(-1, 3)
    sq, nq, _ = surface(q_)
    sc_ = np.repeat(np.clip(surface(P)[0], .0012, .03), across)
    want = np.maximum(sc_ * (1 - .35 * np.tile(x ** 2, len(P))), .0012)
    push = np.where((np.repeat(sd, across) < .03) & (sq < want) & (sq > -.03), want - sq, 0)
    pts = (q_ + nq * push[:, None]).reshape(pts.shape)
    nr = nn[:, None] + S[:, None] * (x[None, :, None] * (.22 + .5 * far)[:, None])
    nr /= np.linalg.norm(nr, axis=-1, keepdims=True)
    u0 = tile * .25 + .006
    uu = (span[0] + (span[1] - span[0]) * (x * (-1 if flip else 1) * .5 + .5)) * .238 + u0      # span: only a part of the picture's width
    tv = vr[0] + (vr[1] - vr[0]) * t
    if both:      # single hairs at the root too: start in the ragged end of the picture, turn back, run to the end again
        tv = np.where(q < .16, .97 - .42 * q / .16, .55 + .45 * (q - .16) / .84)
    uv = np.stack(np.broadcast_arrays(uu[None], (1 - tv)[:, None]), -1)
    V.append(pts.reshape(-1, 3))
    NN.append(nr.reshape(-1, 3))
    ii = np.arange(len(P) * across).reshape(len(P), across) + nv
    q = np.stack([ii[:-1, :-1], ii[1:, :-1], ii[1:, 1:], ii[:-1, 1:]], -1).reshape(-1, 4)
    uq = np.stack([uv[:-1, :-1], uv[1:, :-1], uv[1:, 1:], uv[:-1, 1:]], -2).reshape(-1, 4, 2)
    FF.append(q)
    U.append(uq)
    nv += len(P) * across
    CH.append((np.repeat(t, across), np.repeat(np.linspace(0, L, len(P)), across), len(P) * across))
    return P


def parting(px, comb, n=13, L=(.4, .6), wd=.046, tile=0, lift=.006, **k):
    """the first rows on both sides of the parting, from the hairline to the crown"""
    hl_ = np.where((scalp > .55) & (np.abs(v[:, 0] - px) < .012) & (v[:, 2] > hz + .02))[0]
    y0, y1 = v[hl_][:, 1].max(), headc[1] - .055
    for sg in (-1, 1):
        for q in range(n):
            y = y0 - .004 + (y1 - y0) * q / (n - 1)
            c = hl_[np.argmin(np.abs(v[hl_][:, 1] - y) - v[hl_][:, 2] * .02)]
            p = np.array([px + sg * .0015, v[c][1], v[c][2]])
            d = np.array([sg, -.25 - .5 * (q == n - 1), .15])
            P = grow(p, d, R.uniform(*L), lift * (1 + .3 * (q % 2)), seed=1500 + q + 40 * (sg > 0), **k)
            card(P, wd * R.uniform(.9, 1.1), 2 if q == 0 else tile, segs=12, taper=R.uniform(.5, .8), flip=R.rand() < .5, wroot=1.0, dense=1.7, both=q < 2)


exec(open(f'{HERE}/hair_{who}.py').read())
V, FF, U, NN = np.concatenate(V), np.concatenate(FF), np.concatenate(U), np.concatenate(NN)
T_ = np.concatenate([c[0] for c in CH])
# orient the faces with their normals
fn = np.cross(V[FF[:, 2]] - V[FF[:, 0]], V[FF[:, 3]] - V[FF[:, 1]])
bad = (fn * NN[FF].mean(1)).sum(1) < 0
FF[bad], U[bad] = FF[bad][:, ::-1], U[bad][:, ::-1]
out = dict(v=V.astype(f32), F=FF, UV=U.astype(f32), N=NN.astype(f32), t=T_)
# ---- dynamic bones: chains = list of (name, points along the lock); weights follow the nearest chain down the hair
chains = globals().get('chains', [])
BN, BP, BH, BT = [], [], [], []
W_ = [('head', np.ones(len(V)))]
if len(chains):
    H0 = globals().get('chain_top', J('head')[2] + .02)
    d = np.stack([np.min(np.linalg.norm(V[:, None] - resample(c, 40)[0][None], axis=2), 1) for _, c in chains], 1) if len(V) < 40000 else None
    k = np.exp(-(d / globals().get('chain_r', .045)) ** 2) + 1e-6
    k = k ** 1.0 / k.sum(1, keepdims=True)
    W = {}
    hd = np.ones(len(V))
    for ci, (cn, cp) in enumerate(chains):
        n = globals().get('chain_n', 5)
        cp, L = resample(cp, n + 1)
        for j in range(n):
            BN.append(f'{cn}_{j}'); BP.append('head' if j == 0 else f'{cn}_{j - 1}'); BH.append(cp[j]); BT.append(cp[j + 1])
        # parameter along the chain by projection
        fine, _ = resample(cp, 60)
        dd = np.linalg.norm(V[:, None] - fine[None], axis=2)
        par = dd.argmin(1) / 59 * n - .5
        base = sstep(-.5, .35, par)
        for j in range(n):
            w = np.clip(1 - np.abs(par - j), 0, 1)
            if j == n - 1:
                w = np.where(par > j, 1, w)
            if j == 0:
                w = np.where(par < 0, 1, w)
            W[f'{cn}_{j}'] = w * k[:, ci] * base
    loose = globals().get('loose', lambda V, T: sstep(H0 + .02, H0 - .05, V[:, 2]))(V, T_)
    tot = sum(W.values())
    W_ = [('head', 1 - tot * loose)] + [(n, w * loose) for n, w in W.items()]
out.update(wn=np.array([n for n, _ in W_]), w=np.stack([w for _, w in W_], 1).astype(f32), bn=np.array(BN), bp=np.array(BP), bh=np.array(BH), bt=np.array(BT))
out.update(globals().get('extra', {}))
np.savez(f'{work}/{who}_hair.npz', **out)
print('HAIR', who, 'cards', len(CH), 'tris', len(FF) * 2, 'bones', len(BN))
