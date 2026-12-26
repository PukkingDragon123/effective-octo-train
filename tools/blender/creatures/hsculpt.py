# Step 2 (python3 + numpy/scipy): sculpt a generated body.  python3 hsculpt.py <work dir> <id> <src dir>
# <work>/<id>_gen.npz -> <work>/<id>_sculpt.npz : hco (sculpt, ~850k verts), lo (low mesh positions), masks, moved parts / bones.
import sys, os, json, numpy as np, scipy.sparse as sp
from hlib import *

HERE = os.path.dirname(os.path.abspath(__file__))
work, who, src = sys.argv[1:4]
g = dict(np.load(f'{work}/{who}_gen.npz'))
LM = json.load(open(HERE + '/hlandmarks.json'))
I = sp.load_npz(work + '/interp.npz')
keep, F, bones = g['keep'], g['hF'], list(g['bones'])
v = g['hco'].astype(np.float64)
nk = len(keep)
T = tris(F)
M = Mesh(F, len(v))
rm_ = -np.ones(len(g['co']), int)
rm_[keep] = np.arange(nk)
F0 = rm_[g['F']]
ML = Mesh(F0, nk)
morphs = {}
Wk = g['W'][keep]
bh, bt = g['bhead'].copy(), g['btail'].copy()
J = lambda n: bh[bones.index(n)]
wt = lambda *n: np.asarray(I @ Wk[:, [bones.index(x) for x in n]].sum(1)).ravel()
grp = lambda n: np.clip(np.asarray(I @ g['g_' + n][keep]).ravel(), 0, 1)
SIDES = ('L', 'R')
fing = [f'finger{i}-{j}.{s}' for i in range(1, 6) for j in range(1, 4) for s in SIDES]
toes = [b for b in bones if b.startswith('toe')]
metac = [b for b in bones if b.startswith('metac')]
R = dict(head=wt('head', 'jaw', *[b for b in bones if b.split('0')[0].rstrip('.') in ('special', 'oris', 'levator', 'orbicularis', 'temporalis', 'oculi', 'risorius') or b.startswith(('eye.', 'tongue'))]),
         neck=wt('neck01', 'neck02', 'neck03'), hand=wt(*fing, *metac, 'wrist.L', 'wrist.R'), foot=wt(*toes, 'foot.L', 'foot.R'),
         farm=wt('lowerarm01.L', 'lowerarm02.L', 'lowerarm01.R', 'lowerarm02.R'), uarm=wt('upperarm01.L', 'upperarm02.L', 'upperarm01.R', 'upperarm02.R'),
         thigh=wt('upperleg01.L', 'upperleg02.L', 'upperleg01.R', 'upperleg02.R'), shin=wt('lowerleg01.L', 'lowerleg02.L', 'lowerleg01.R', 'lowerleg02.R'))
R['torso'] = np.clip(1 - sum(R.values()), 0, 1)
lm = lambda n: v[LM[n]]
masks = {}
parts = {k: g[f'p_{k}_co'].astype(np.float64) for k in ('eyes', 'teeth', 'tongue', 'eyebrows', 'eyelashes') if f'p_{k}_co' in g}


def move_all(fn):
    """a shape-level deformation: skin, eyes, teeth, joints together"""
    global v, bh, bt
    v = fn(v)
    for k in parts:
        parts[k] = fn(parts[k])
    bh, bt = fn(bh), fn(bt)


def face_units(**k):
    """set a resting expression with the CC0 ARKit face units; brows and lashes ride on the skin"""
    global v
    d = sum(g['fu_' + n + e][keep].astype(float) * w for n, w in k.items() for e in (('Left', 'Right') if 'fu_' + n + 'Left' in g else ('',)))
    t = cKDTree(v[:nk])
    for p in ('eyebrows', 'eyelashes'):
        if p in parts:
            parts[p] = parts[p] + d[t.query(parts[p])[1]]
    v = v + np.asarray(I @ d)


TGT = os.environ.get('MH_TARGETS', os.path.dirname(work.rstrip('/')) + '/bres/extensions/user_default/mpfb/data/targets')


def targets(*lst):
    """small corrections with more MakeHuman (CC0) targets, without generating the body again"""
    global v
    import gzip
    d = np.zeros((len(g['co']), 3))
    for n, w in lst:
        for ln in gzip.open(f'{TGT}/{n}.target.gz', 'rt'):
            q = ln.split()
            if len(q) == 4 and q[0].isdigit():
                x, y, z = [float(k) * .1 for k in q[1:]]
                d[int(q[0])] += np.array([-x, z, y]) * w
    d = d[keep]
    t = cKDTree(v[:nk])
    for p in parts:
        if p != 'eyes':
            parts[p] = parts[p] + d[t.query(parts[p])[1]]
    v = v + np.asarray(I @ d)


def close_lips(gap):
    """the lips meet: skin near the mouth line moves `gap` toward it"""
    a, e = (lm('lipUp') + lm('lipLo')) / 2, (lm('mouthR') + lm('mouthL')) / 2
    xm = abs(lm('mouthR')[0] - lm('mouthL')[0]) / 2
    x = np.clip((v[:, 0] - e[0]) / xm, -1.2, 1.2)
    d = v[:, 2] - (a[2] + (e[2] - a[2]) * x ** 2)
    w = gauss(d, .0065) * np.clip(1 - x ** 2, 0, 1) ** .5 * sstep(a[1] - .035, a[1] - .015, v[:, 1])
    v[:, 2] -= np.tanh(d / .0004) * w * gap
    v[:, 1] += gauss(d, .0012) * np.clip(1 - x ** 2, 0, 1) * -.0004


def limb_thin(ks=None):
    """shafts wasted to the bone, joints left wide"""
    global v
    for a, b, k, r_ in ks or (('upperarm01', 'lowerarm01', 0.62, 'uarm'), ('lowerarm01', 'wrist', 0.66, 'farm'), ('upperleg01', 'lowerleg01', 0.62, 'thigh'), ('lowerleg01', 'foot', 0.66, 'shin')):
        for s in SIDES:
            t, d, r = along(J(f'{a}.{s}'), J(f'{b}.{s}'))
            w = R[r_] * (np.sign(v[:, 0]) == np.sign(J(f'{b}.{s}')[0]))
            f = 1 - (1 - k) * sstep(0.02, 0.34, t) * (1 - sstep(0.70, 1.0, t))
            v = v + r * ((f - 1) * w)[:, None]


def repose(fn):
    """pose the skeleton and make that the new rest pose (skin, joints)"""
    global v, bh, bt
    from hrig import Rig
    names = [b.replace('.', '_') for b in bones]
    r = Rig(names, g['bparent'], bh, bt)
    fn(r)
    r.solve()
    mv = [i for i in range(len(names)) if np.abs(r.G[i] - np.eye(3)).max() > 1e-6 or np.abs(r.p[i] - bh[i]).max() > 1e-7]
    d = np.zeros_like(v)
    for i in mv:
        w = np.asarray(I @ Wk[:, i])
        k = w > 0
        d[k] += w[k, None] * ((v[k] - bh[i]) @ r.G[i].T + r.p[i] - v[k])
    v = v + d
    bt = np.array([r.p[i] + r.G[i] @ (bt[i] - bh[i]) for i in range(len(names))])
    bh = r.p.copy()


def disp(h, sm=0):
    """push the skin h metres along its (optionally smoothed) normal"""
    global v
    n = vnormals(v, F)
    if sm:
        n = M.smooth(n, sm)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
    v = v + n * h[:, None]


def relax(n0, it=14, thr=0.3):
    """untangle: where a displacement folded the skin over itself, smooth it back out"""
    global v
    for k in range(4):
        bad = (vnormals(v, F) * n0).sum(1) < thr
        if not bad.any():
            break
        w = np.clip(M.smooth(bad * 1.0, 6, 0.9) * 6, 0, 1)[:, None]
        v = v + (M.smooth(v, it, 0.9) - v) * w
    print('  relaxed', int(bad.sum()))


# ------------------------------------------------------------------ opening masks (lids, lips, nostrils must stay put)
def opening_mask():
    """0 near the eye openings and the lip line, 1 elsewhere (a geometric distance on the outer skin)"""
    n = vnormals(v, F)
    m = np.ones(len(v))
    eyes = [(lm('eyeInR'), lm('eyeOutR'), lm('lidUpR'), lm('lidLoR')), (lm('eyeInL'), lm('eyeOutL'), lm('lidUpL'), lm('lidLoL'))]
    unit = np.linalg.norm(lm('eyeInR') - lm('eyeInL'))
    for a, b, c, d in eyes:
        P_ = []
        for t in np.linspace(0, 1, 24):  # two parabola arcs: upper and lower lid
            for q in (c, d):
                k = 4 * t * (1 - t)
                base = a + (b - a) * t
                P_.append(base + (q - (a + b) / 2) * k)
        dist = cKDTree(np.array(P_)).query(v)[0]
        m = np.minimum(m, sstep(0.10 * unit, 0.32 * unit, dist))
    return m, unit


# ------------------------------------------------------------------ the sculptor's face: wrinkles and folds from a licensed sculpt
SCULPT_PX = dict(  # pixel positions on the sculpt's front view (370.6 px per unit), see the landmarks in hlandmarks.json
    eyeInR=(262, 325), eyeOutR=(370, 337), lidUpR=(315, 303), lidLoR=(318, 338), eyeInL=(165, 325), eyeOutL=(48, 333), lidUpL=(105, 303), lidLoL=(108, 338),
    browR=(310, 270), browL=(105, 278), glab=(212, 283), nasion=(210, 303), noseTip=(210, 432), alarR=(277, 440), alarL=(143, 440), subnas=(211, 480),
    mouthR=(316, 578), mouthL=(108, 572), lipUp=(210, 538), lipLo=(210, 556), pog=(210, 655), zygR=(385, 395), zygL=(35, 395), fore1=(212, 190), fore2=(212, 110),
    tempR=(398, 190), tempL=(24, 190), jawR=(385, 560), jawL=(35, 560), chinR=(275, 655), chinL=(145, 655))


def face_transfer(low=0.35, high=1.2, sig=14, amp=1.0, blend=None, fade=10):
    """project the skin onto the sculpted face warped to our landmarks; keep `high` of its detail and `low` of its form"""
    global v
    d = np.load(work + '/oldman.npz')
    sv, sf = d['v'].astype(np.float64), d['f']
    lo = sv.min(0)
    hi = sv.max(0)
    b = BVH(sv, sf)
    keys = list(SCULPT_PX)
    px = np.array([SCULPT_PX[k] for k in keys], float)
    o = np.stack([px[:, 0] / 370.6 + lo[0], np.full(len(px), lo[1] - 1), hi[2] - px[:, 1] / 370.6], 1)
    t, i = b.rays(o, np.tile([0, 1, 0], (len(o), 1)), 0, 5)
    ps = o + np.array([0, 1, 0]) * t[:, None]
    turn = np.array([-1, -1, 1.0])
    ps, sv = ps * turn, sv * turn
    # the sculpt's right half is our left after the turn: pair by side
    swap = lambda k: k[:-1] + ('L' if k[-1] == 'R' else 'R') if k[-1] in 'LR' and k not in () else k
    dst = np.array([lm(swap(k)) for k in keys])
    ok = i >= 0
    print('  sculpt landmarks hit', ok.sum(), '/', len(ok))
    w = TPS(ps[ok], dst[ok], reg=0.03)
    sw = w(sv)
    b = BVH(sw, sf)
    n = vnormals(v, F)
    n = M.smooth(n, 40)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    unit = np.linalg.norm(lm('eyeInR') - lm('eyeInL'))
    zone = np.where((R['head'] + R['neck'] > 0.4) & (v[:, 1] > lm('tempR')[1] - 0.6 * unit) & (np.abs(v[:, 0]) < 1.9 * unit + 0.02))[0]
    far = 0.9 * unit
    t1, i1 = b.rays(v[zone], n[zone], 0, far)
    t2, i2 = b.rays(v[zone], -n[zone], 0, far)
    h = np.where(t1 < t2, t1, -t2)
    hit = np.minimum(t1, t2) < far * 0.98
    H, K = np.zeros(len(v)), np.zeros(len(v))
    H[zone[hit]] = h[hit]
    K[zone[hit]] = 1
    # edges of the scan and undercuts fade out
    K = np.minimum(M.smooth(K, 20), sstep(0.55, 0.97, lowpass(M.smooth(K, 20), fade)))
    om, _ = opening_mask()
    lips = grp('lips')
    lip = lowpass(1 - sstep(0.02, 0.5, lips), 3) ** 2
    al = np.minimum.reduce([np.linalg.norm(v - lm(k), axis=1) for k in ('alarR', 'alarL', 'subnas')])
    nostril = (1 - gauss(al, 0.24 * unit)) * (1 - 0.6 * gauss(np.linalg.norm(v - (lm('alarR') + lm('alarL') + lm('noseTip')) / 3 + np.array([0, 0.01, 0.006]), axis=1), 0.35 * unit))
    K = K * om * lip * nostril
    # split the offset field into form and detail
    S0 = lowpass(H, sig)
    D = H - S0
    D = np.clip(D, -0.10 * unit, 0.08 * unit)
    masks['fold'] = np.clip(-D / 0.0025, 0, 1) * K
    h = (S0 * low + D * high) * K * amp
    if blend is not None:
        h = h * blend
    n0 = vnormals(v, F)
    v = v + n * h[:, None]
    relax(n0)
    masks['face_k'] = K


# ------------------------------------------------------------------ skin brushes
def rest(scale=(1, 1, 1)):
    return v * np.array(scale)


def crepe(amp, f=170, aniso=(1, 1, 2.6), seed=1, mask=1.0):
    """crossed creases of old skin: thin warped furrows, long one way, in two depths"""
    wv = np.stack([fbm(v, f * 0.25, 2, seed=seed + k) for k in (5, 6, 7)], 1) * (1.6 / f)
    a = np.abs(fbm(v * np.array(aniso) + wv, f, 1, 0.5, seed))
    b = np.abs(fbm(v * np.array(aniso)[[1, 2, 0]] + wv * 1.3, f * 1.7, 1, 0.5, seed + 3))
    gate = 0.45 + 0.55 * sstep(-0.2, 0.25, fbm(v, f * 0.12, 2, seed=seed + 11))
    return -(gauss(a, 0.075) + 0.5 * gauss(b, 0.085)) * amp * gate * mask


def along(p0, p1, x=None):
    x = v if x is None else x
    d = p1 - p0
    L = np.linalg.norm(d)
    d = d / L
    t = (x - p0) @ d
    r = x - p0 - t[:, None] * d
    return t / L, np.linalg.norm(r, axis=1), r


def knuckles(amp, joints, r0=0.010, freq=900):
    """fans of small folds over the back of each finger (or toe) joint and a bony knob"""
    out = np.zeros(len(v))
    n = vnormals(v, F)
    for a, b in joints:
        p, d = J(a), bt[bones.index(a)] - J(a)
        d = d / np.linalg.norm(d)
        q = v - p
        t = q @ d
        k = gauss(t, r0 * 0.75) * (np.linalg.norm(q, axis=1) < r0 * 2.6)
        back = np.clip(0.5 + 0.9 * (n @ b), 0, 1)
        out += k * back * (0.0011 * amp - 0.00055 * amp * (0.5 + 0.5 * np.cos(t * freq * 2 * np.pi / 6.28 + 1.5 * fbm(v, 220, 2, seed=9)))) * 1.0
    return out


def veins(amp, f=26, seed=3, width=0.055):
    """raised veins: the zero lines of a warped low-frequency noise, only one branch in two"""
    wv = np.stack([fbm(v, f * 1.7, 3, seed=seed + k) for k in (1, 2, 3)], 1) * 0.012
    a = np.abs(fbm(v + wv, f, 2, 0.4, seed))
    gate = sstep(-0.05, 0.15, fbm(v, f * 0.45, 2, seed=seed + 9))
    l = gauss(a, width) * gate
    masks['vein'] = np.maximum(masks.get('vein', 0), l * (amp > 0))
    return l * amp


def cords(p0, p1, r, amp):
    """a tendon from p0 to p1 lifting the skin"""
    t, d, _ = along(np.asarray(p0), np.asarray(p1))
    return amp * gauss(d, r) * sstep(-0.05, 0.12, t) * (1 - sstep(0.88, 1.05, t))


def surf(p, d):
    """the skin hit from p going along d (for landmarks on the surface)"""
    b = BVH(v, T)
    t, i = b.rays([p], [d], 0, 2)
    return np.asarray(p) + np.asarray(d) * t[0]


def hands_and_feet(age=1.0, bony=0.0):
    n = vnormals(v, F)
    h = np.zeros(len(v))
    for s in SIDES:
        # back of the hand = away from the palm: thumb side x finger direction
        fdir = J(f'finger3-1.{s}') - J(f'wrist.{s}')
        side = J(f'finger2-1.{s}') - J(f'finger5-1.{s}')
        back = np.cross(side, fdir) * (1 if s == 'R' else -1)
        back /= np.linalg.norm(back)
        if back @ (surfn(J(f'finger3-1.{s}'), n, s)) < 0:
            pass
        zone = wt(*[b for b in fing + metac if b.endswith(s)], f'wrist.{s}')
        up = np.clip(n @ back, 0, 1)
        js = [(f'finger{i}-{j}.{s}', back) for i in range(1, 6) for j in ((2, 3) if i > 1 else (2, 3))]
        h += knuckles(age, js) * zone
        # extensor tendons on the back of the hand, deep valleys between the metacarpals
        for i in range(2, 6):
            a, b = J(f'wrist.{s}') * 0.75 + J(f'finger{i}-1.{s}') * 0.25, J(f'finger{i}-1.{s}')
            t, d, _ = along(a, b)
            k = sstep(-0.1, 0.2, t) * (1 - sstep(0.95, 1.2, t)) * up
            h += zone * k * (gauss(d - 0.0, 0.0085) * 0.0) + zone * k * up * 0.0
            q = v - (a + (b - a) * np.clip(t, 0, 1)[:, None])
            sd = np.linalg.norm(q - (q @ back)[:, None] * back, axis=1)
            h += zone * k * gauss(sd, 0.0026) * 0.0016 * (0.6 * age + bony)
        for i in range(2, 5):
            a = (J(f'finger{i}-1.{s}') + J(f'finger{i + 1}-1.{s}')) / 2
            w0 = J(f'wrist.{s}') * 0.8 + a * 0.2
            t, d, _ = along(w0, a)
            q = v - (w0 + (a - w0) * np.clip(t, 0, 1)[:, None])
            sd = np.linalg.norm(q - (q @ back)[:, None] * back, axis=1)
            h -= zone * sstep(0.05, 0.4, t) * (1 - sstep(0.95, 1.15, t)) * up * gauss(sd, 0.0048) * 0.0024 * (0.5 * age + bony)
        masks['back_' + s] = up * zone
    return h


def surfn(p, n, s):
    return n[np.argmin(((v - p) ** 2).sum(1))]


def lowpass(x, it=12, k=0.8):
    """wide smoothing on the coarse mesh (cells of ~6 mm), brought back up linearly"""
    a = np.asarray(x[:nk])
    for _ in range(it):
        a = a + k * (ML.M @ a - a)
    return np.asarray(I @ a)


def skeleton(pairs):
    """the licensed skeleton sculpt, warped by landmark pairs (skeleton frame turned to face +y -> our body)"""
    d = np.load(work + '/skelM.npz')
    sv = d['v'].astype(np.float64) * np.array([-1, -1, 1.0])
    a, b = zip(*pairs)
    return TPS(np.array(a, float), np.array(b, float), reg=0.0)(sv), d['f']


def bones_wrap(bv, bf, thick=0.004, sink=0.010, gap=0.6, reach=0.06, sm=10, mask=1.0):
    """vacuum-seal the skin onto the bones: over a bone the skin lies `thick` above it, between bones it sinks"""
    global v
    b = BVH(bv, bf)
    n = lowpass(vnormals(v, F), 6)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    # start outside so a bone that pokes through is found too
    out_ = 0.03
    t, i = b.rays(v + n * out_, -n, 0, reach + out_)
    h = t - out_
    want = np.where(i >= 0, thick - h, -sink * gap)
    want = np.clip(want, -sink, 0.03)
    want = M.smooth(want, sm, 0.8)
    n0 = vnormals(v, F)
    v = v + n * (want * mask)[:, None]
    relax(n0, thr=0.1)
    bone = M.smooth((i >= 0) * gauss(np.minimum(h, 9), 0.018), 4)
    masks['bone'] = np.maximum(masks.get('bone', 0), bone * mask)
    return want


exec(open(f'{HERE}/sculpt_{who}.py').read())

# ------------------------------------------------------------------ out
lo = v[:nk]
nh = vnormals(v, F)
m = {k: np.asarray(x, f32) for k, x in masks.items()}
np.savez(f'{work}/{who}_sculpt.npz', hco=v.astype(f32), lo=lo.astype(f32), bhead=bh, btail=bt, eye=(parts['eyes'].min(0) + parts['eyes'].max(0)) / 2,
         **{f'p_{k}_co': p.astype(f32) for k, p in parts.items()}, **{'m_' + k: x for k, x in m.items()}, **{'r_' + k: x.astype(f32) for k, x in R.items()},
         **{'morph_' + k: np.asarray(x, f32) for k, x in morphs.items()}, F0=F0,
         g_lips=grp('lips').astype(f32), g_nails=np.clip(grp('fingernails') + grp('toenails'), 0, 1).astype(f32), g_scalp=np.clip((lowpass(grp('scalp'), 5, .7) - .5) * 1.5 + .5, 0, 1).astype(f32), g_nipple=grp('nipple').astype(f32))
print('SCULPT', who, 'max move mm', float(np.linalg.norm(v - g['hco'], axis=1).max() * 1000))
