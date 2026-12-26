# The altar figure, step 3 (python3 + numpy/scipy): the villagers' cloths, simulated on the seated body:
# a wrapped lower cloth with front pleats that falls over the thighs and knees, a waist band, a sash over the
# left shoulder. Solver: tools/blender/creatures/hcloth.cpp (XPBD).
#   python3 hermit_cloth.py <pose.npz> <hermit.npz> [preview.jpg]
import sys, os, ctypes, subprocess, tempfile
import numpy as np
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = HERE + '/../creatures/hcloth.cpp'
so = os.environ.get('HCLOTH_SO') or os.path.join(tempfile.mkdtemp(), 'hcloth.so')
if not os.path.exists(so):
    subprocess.check_call(['g++', '-O3', '-march=native', '-shared', '-fPIC', SRC, '-o', so])
CL = ctypes.CDLL(so)
SEAT, PI = .5, np.pi
src, out = sys.argv[1:3]
d = np.load(src)
V, T, N = d['V'].astype(float), d['F'], d['N'].astype(float)
warm, wleg = d['w_arm'], d['w_leg']
rng = np.random.default_rng(5)
f32, i32 = np.float32, np.int32
ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
cf = ctypes.c_float
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    M = np.zeros_like(V)
    for k in range(3):
        np.add.at(M, T[:, k], n)
    return unit(M)


def sample(T, step=.0055):
    """dense surface samples with smooth normals"""
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    n = np.maximum(1, np.ceil(ar / step ** 2)).astype(int)
    i = np.repeat(np.arange(len(T)), n)
    r = rng.random((len(i), 2))
    r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    w = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)
    return np.einsum('ij,ijk->ik', w, V[T[i]]), unit(np.einsum('ij,ijk->ik', w, N[T[i]]))


arm = warm[T].max(1) > .55
Pb, Nb = sample(T[~arm])
tree = cKDTree(Pb)


def sdf(Q):
    _, i = tree.query(Q, k=6)
    return np.mean(np.einsum('ijk,ijk->ij', Q[:, None] - Pb[i], Nb[i]), 1)


def shoot(o, u, far=.40, last=False):
    """from inside the body outwards along u: the first exit (or the last: the groin folds cross the waist)"""
    t = np.linspace(.01, far, 100)
    Q = o[:, None] + u[:, None] * t[None, :, None]
    s = sdf(Q.reshape(-1, 3)).reshape(len(o), -1)
    k = np.argmax(s > 0, 1) if not last else 100 - np.argmax((s <= 0)[:, ::-1], 1)
    k = np.where((s > 0).any(1), np.clip(k, 1, 99), 99)
    r = np.arange(len(o))
    a, b = s[r, k - 1], s[r, k]
    f = np.where(b > a, np.clip(-a / np.maximum(b - a, 1e-9), 0, 1), 0)
    return o + u * (t[k - 1] + (t[k] - t[k - 1]) * f)[:, None]


# the seat: top, front and sides with rounded edges
g = np.arange(-.40, .401, .011)
SX, SF = .375, .345
q = [(np.stack(np.meshgrid(g, np.arange(-.3, SF, .011)), -1).reshape(-1, 2), 'top'), (np.stack(np.meshgrid(g, np.arange(-SEAT, 0, .011)), -1).reshape(-1, 2), 'front')]
top = np.stack([q[0][0][:, 0], np.zeros(len(q[0][0])), q[0][0][:, 1]], 1)
fr = np.stack([q[1][0][:, 0], q[1][0][:, 1], np.full(len(q[1][0]), SF)], 1)
fr[:, 2] -= .02 * np.exp(-(fr[:, 1] / .02) ** 2)
Sp = np.r_[top, fr]
Sn = np.r_[np.tile([0, 1., 0], (len(top), 1)), np.tile([0, 0, 1.], (len(fr), 1))]
m = np.abs(Sp[:, 0]) < SX
fl = np.stack(np.meshgrid(np.arange(-.45, .451, .012), np.arange(.2, .85, .012)), -1).reshape(-1, 2)
Sp, Sn = np.r_[Sp[m], np.stack([fl[:, 0], np.full(len(fl), -SEAT + .004), fl[:, 1]], 1)], np.r_[Sn[m], np.tile([0, 1., 0], (len(fl), 1))]


class Sheet:
    def __init__(s, P, uv, closed=False, period=None, folded=None):
        s.nv, s.nu = P.shape[:2]
        s.closed, s.uv, s.per = closed, uv, period
        s.x, s.w = P.reshape(-1, 3).astype(float).copy(), np.ones(s.nv * s.nu)
        ii, jj = np.meshgrid(np.arange(s.nv), np.arange(s.nu), indexing='ij')
        idx = lambda a, b: a * s.nu + (b % s.nu if closed else b)
        C, U = [], uv.reshape(-1, 2)
        for di, dj, kind in ((0, 1, 0), (1, 0, 0), (1, 1, 2), (1, -1, 2), (0, 2, 3), (2, 0, 3), (0, 4, 4), (4, 0, 4)):
            m = ii + di < s.nv
            if not closed:
                m &= (jj + dj < s.nu) & (jj + dj >= 0)
            C.append(np.stack([idx(ii[m], jj[m]), idx(ii[m] + di, jj[m] + dj), np.full(m.sum(), kind)], 1))
        s.c = np.concatenate(C)
        e = U[s.c[:, 0]] - U[s.c[:, 1]]
        if closed:
            e[:, 0] -= period * np.round(e[:, 0] / period)
        s.r, s.soft = np.linalg.norm(e, axis=1), np.full(len(e), np.nan)
        if folded is not None:  # pressed pleats: the cloth remembers its folded shape, a little tighter lengthways
            s.r = np.linalg.norm(folded.reshape(-1, 3)[s.c[:, 0]] - folded.reshape(-1, 3)[s.c[:, 1]], axis=1)
            s.r *= np.where(np.abs(e[:, 0]) > np.abs(e[:, 1]) * .2, .985, 1)
        k = np.arange(s.nu if closed else s.nu - 1)
        i, j = np.meshgrid(np.arange(s.nv - 1), k, indexing='ij')
        j2 = (j + 1) % s.nu
        a, b, c, d_ = i * s.nu + j, i * s.nu + j2, (i + 1) * s.nu + j2, (i + 1) * s.nu + j
        s.T = np.concatenate([np.stack([a, d_, c], -1).reshape(-1, 3), np.stack([a, c, b], -1).reshape(-1, 3)])

    def run(s, body, steps, iters=16, thick=.0035, self_=.0055, gravity=9.8, damp=.985, fric=.35, shear=.45, bend=(.10, .05), dt=1 / 90):
        z = lambda A: np.ascontiguousarray(np.stack([A[:, 0], -A[:, 2], A[:, 1]], 1), f32)   # the solver's up is z
        kind = s.c[:, 2]
        soft = np.choose(np.minimum(kind, 4), [np.full(len(kind), .02), np.full(len(kind), .02), np.full(len(kind), 1 - shear), np.full(len(kind), -bend[0]), np.full(len(kind), -bend[1])]).astype(f32)
        soft = np.where(np.isnan(s.soft), soft, s.soft).astype(f32)
        x, bp, bn = z(s.x), z(body[0]), z(body[1])
        con, r, w = np.ascontiguousarray(s.c[:, :2], i32), np.ascontiguousarray(s.r, f32), np.ascontiguousarray(s.w, f32)
        CL.cloth(ptr(x), ptr(w), len(x), ptr(con), ptr(r), ptr(soft), len(con), ptr(bp), ptr(bn), len(bp), cf(thick), cf(self_), cf(gravity), cf(damp), cf(fric), steps, iters, cf(dt))
        s.x = np.stack([x[:, 0], x[:, 2], -x[:, 1]], 1).astype(float)
        assert np.isfinite(s.x).all()
        return s


def outward(s):
    n = normals(s.x, s.T)
    if np.einsum('ij,ij->i', n, unit(s.x - np.array([0, s.x[:, 1].mean() - .1, .05]))).mean() < 0:
        s.T, n = s.T[:, ::-1], -n
    return n


OUT = {}
quick = os.environ.get('QUICK')
H = .012 if quick else .0085

# ---- lower cloth -----------------------------------------------------------------------------
L, Ww, Wh = .765, 1.06, 1.16          # length, pattern width at the waist and at the hem
nu, nv = int(Wh / H), int(L / H)
u = np.linspace(-1, 1, nu)
# the wrap is gathered in front: a bundle of pleats takes 40% of the cloth in 16% of the waist
c = np.clip(np.abs(u) / .40, 0, 1)
ga = np.sign(u) * np.where(np.abs(u) < .40, c * .13, .13 + (np.abs(u) - .40) / .60 * .87)
th = ga * np.radians(98)
yw = .188 + .012 * (th / 2.0) ** 2
o = np.stack([np.zeros(nu), yw, np.full(nu, .035)], 1)
di = np.stack([np.sin(th), np.zeros(nu), np.cos(th)], 1)
waist = shoot(o, di, .22, True) + di * .006
v = np.linspace(0, 1, nv)[:, None]
fan = np.sin(th * .34)[None, :]
s_ = v * (L - .15 * np.abs(u) ** 2.5 + .012 * np.sin(u * 9 + 1))[None, :]
W = (Ww + (Wh - Ww) * v) / 2
pleat = np.sin(u * 60)[None, :] * np.exp(-(u / .36) ** 8)[None, :] * .012
P = np.stack([waist[None, :, 0] * (1 - .0 * v) + (u[None, :] * W * .66 - waist[None, :, 0]) * np.clip(s_ / .45, 0, 1),
              waist[None, :, 1] + .05 * np.sin(np.clip(s_ / .3, 0, 1) * PI / 2) + pleat * np.minimum(1, s_ / .1),
              waist[None, :, 2] + s_ * np.cos(th * .30)[None, :] * .97 + .0 * u[None, :]], -1)
lap = Sheet(P, np.stack([u[None, :] * W, np.broadcast_to(s_, (nv, nu))], -1))
lap.w[:nu * 2] = 0
# the front pleats were pressed into the cloth: across them it wants to stay folded
Wm = u[None, :] * W
zz = .0115 * (np.abs((Wm / .064) % 1 * 2 - 1) * 2 - 1)
xx = np.concatenate([np.zeros((nv, 1)), np.cumsum(np.sqrt(np.maximum(np.diff(Wm, axis=1) ** 2 - np.diff(zz, axis=1) ** 2, 1e-7)), 1)], 1)
Q = np.stack([xx, np.broadcast_to(s_, (nv, nu)), zz], -1).reshape(-1, 3)
a, b = lap.c[:, 0], lap.c[:, 1]
pl = (lap.c[:, 2] >= 3) & (a // nu == b // nu) & (np.abs(u[a % nu]) < .36)
lap.r[pl] = np.linalg.norm(Q[a[pl]] - Q[b[pl]], axis=1)
lap.soft[pl] = .65
nohand = (np.r_[Pb, Sp], np.r_[Nb, Sn])
lap.run(nohand, 420, damp=.982, dt=1 / 220, iters=10)
lap.run(nohand, 200 if quick else 420, damp=.975, fric=.5, dt=1 / 160)

OUT['lap'] = lap

# ---- waist band ------------------------------------------------------------------------------
nu, nv = int(.95 / H), 25
t = np.linspace(0, 2 * PI, nu, endpoint=False)
v = np.linspace(0, 1, nv)
yb = lambda t: .190 + .018 * (1 - np.cos(t)) / 2 + .006 * np.sin(3 * t)
rows = []
for i, q in enumerate(v):
    o = np.stack([np.zeros(nu), yb(t) + (q - .5) * -.062, np.full(nu, .035)], 1)
    di = np.stack([np.sin(t), np.zeros(nu), np.cos(t)], 1)
    a = shoot(o, di, .22, True)
    fold = .5 + .5 * np.sin(q * 2 * PI * 3.2 + .7 * np.sin(t * 2) + .4 * np.sin(5 * t))
    rows.append(a + di * (.012 + .012 * fold * np.sin(np.clip(q, .04, .96) * PI) ** .4)[:, None])
P = np.array(rows)
per = np.linalg.norm(np.roll(P[nv // 2], -1, 0) - P[nv // 2], axis=1).sum()
band = Sheet(P, np.stack(np.broadcast_arrays(t[None, :] / (2 * PI) * per * .985, v[:, None] * .105), -1), True, per * .985, P)
Lp, Ln = lap.x.copy(), outward(lap)
near = Lp[:, 1] > .13
print('band', P[nv // 2, 0], P[nv // 2, nu // 2], 'waist', waist[len(waist) // 2], 'lap n', Ln[near].mean(0))
band.run((np.r_[Pb, Lp[near]], np.r_[Nb, Ln[near]]), 80, gravity=1., damp=.93, fric=.6, thick=.003, self_=0, shear=.7, bend=(-.4, -.5), dt=1 / 160)
OUT['band'] = band

# ---- sash over the left shoulder --------------------------------------------------------------
A_, B_ = np.array([.112, .59]), np.array([-.150, .190])       # shoulder by the neck, right hip
e1 = np.r_[(A_ - B_) / np.linalg.norm(A_ - B_), 0]
mm = np.array([e1[1], -e1[0], 0])                             # across the strip
c0 = np.r_[(A_ + B_) / 2, .06]
nu, nv = int(1.25 / H), 47
t = np.linspace(0, 2 * PI, nu, endpoint=False)
v = np.linspace(0, 1, nv)
rows = []
for q in v:
    wd = .143 - .017 * np.cos(t)                               # wider on the shoulder than at the hip
    o = c0 + mm * ((q - .5) * wd)[:, None]
    di = np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * np.array([0, 0, 1.])
    a = shoot(o, di, .45)
    ph = (q * 5.2 + .30 * np.sin(t * 2 + 1) + .16 * np.sin(5 * t) + .08 * np.sin(11 * t + 2)) % 1
    fold = np.where(ph < .72, ph / .72, (1 - ph) / .28)            # knife pleats
    rows.append(a + di * (.006 + .015 * fold * (.55 + .45 * np.sin(t * 3 + q * 7) ** 2))[:, None])
P = np.array(rows)
per = np.linalg.norm(np.roll(P[nv // 2], -1, 0) - P[nv // 2], axis=1).sum()
sash = Sheet(P, np.stack(np.broadcast_arrays(t[None, :] / (2 * PI) * per * .975, v[:, None] * .30), -1), True, per * .975, P)
Bp = np.concatenate([band.x, Lp[near]])
Bn = np.concatenate([outward(band), Ln[near]])
Pa, Na = sample(T[arm])
sash.run((np.r_[Pb, Pa, Bp], np.r_[Nb, Na, Bn]), 110, gravity=3., damp=.94, fric=.6, thick=.0035, self_=0, shear=.7, bend=(-.4, -.5), dt=1 / 160)
OUT['sash'] = sash

R = {}
for k, s in OUT.items():
    n = outward(s)
    R[k + '_V'], R[k + '_F'], R[k + '_N'], R[k + '_UV'] = s.x.astype(f32), s.T.astype(i32), n.astype(f32), s.uv.reshape(-1, 2).astype(f32)
    print(k, len(s.x), len(s.T), s.x.min(0).round(3), s.x.max(0).round(3))
# body: drop what the cloths hide for good (thighs and hips under the wrap)
hid = np.zeros(len(V), bool)
ct = cKDTree(np.concatenate([lap.x, band.x]))
dist, _ = ct.query(V)
hid = (wleg > .4) & (V[:, 1] > -.24) & (dist < .075) | ((V[:, 1] < .12) & (V[:, 1] > -.2) & (warm < .3))
keep = ~hid[T].all(1)
# what the build reads: the body without unused points, the cloths thinned to every second thread
u_, inv = np.unique(T[keep], return_inverse=True)
Z = dict(V=V[u_].astype(f32), F=inv.reshape(-1, 3).astype(np.uint16), staff=d['staff'], eyeL=d['eyeL'], eyeR=d['eyeR'], w_head=d['w_head'][u_].astype(np.float16), headpos=d['headpos'])
for k, (sv, su) in dict(lap=(2, 2), band=(1, 2), sash=(1, 2)).items():
    s = OUT[k]
    X, U = s.x.reshape(s.nv, s.nu, 3), s.uv.reshape(s.nv, s.nu, 2)
    iv = np.unique(np.r_[np.arange(0, s.nv, sv), s.nv - 1])
    iu = np.arange(0, s.nu, su) if s.closed else np.unique(np.r_[np.arange(0, s.nu, su), s.nu - 1])
    Z[k], Z[k + '_uv'], Z[k + '_per'] = X[iv][:, iu].astype(f32), U[iv][:, iu].astype(f32), np.float32(s.per or 0)
    Z[k + '_flip'] = bool(np.linalg.norm(s.T[0] - s.T[0, 0]) and (np.cross(s.x[s.T[0, 1]] - s.x[s.T[0, 0]], s.x[s.T[0, 2]] - s.x[s.T[0, 0]]) @ np.cross(X[1, 0] - X[0, 0], X[1, 1] - X[0, 0])) < 0)
np.savez_compressed(out, **Z)
print('body', keep.sum(), os.path.getsize(out))
if len(sys.argv) > 3:
    import ras
    from PIL import Image
    Vs, Fs, Ns, Cs, n = [], [], [], [], 0
    for a, b, c, col in [(V, T[keep], N, (.62, .50, .26))] + [(R[k + '_V'], R[k + '_F'], R[k + '_N'], cl) for k, cl in (('lap', (.78, .50, .12)), ('band', (.62, .18, .08)), ('sash', (.80, .55, .16)))]:
        Vs.append(a); Fs.append(b + n); Ns.append(c); Cs.append(np.tile(col, (len(a), 1))); n += len(a)
    st = d['staff']; tt = np.linspace(0, 2 * PI, 11)[:-1]
    S0 = np.concatenate([np.stack([p[0] + .014 * np.cos(tt), np.full(10, p[1]), p[2] + .014 * np.sin(tt)], 1) for p in st])
    i = np.arange(len(st) - 1)[:, None] * 10 + np.arange(10); j = np.arange(len(st) - 1)[:, None] * 10 + (np.arange(10) + 1) % 10
    Vs.append(S0); Fs.append(np.concatenate([np.stack([i, j, j + 10], -1).reshape(-1, 3), np.stack([i, j + 10, i + 10], -1).reshape(-1, 3)]) + n)
    Ns.append(np.tile([0, 0, 1.], (len(S0), 1))); Cs.append(np.tile((.4, .25, .15), (len(S0), 1)))
    X = [np.concatenate(q) for q in (Vs, Fs, Ns, Cs)]
    ims = [ras.render(X[0], X[1], X[3], e, a, sys.argv[3], fov=f, W=660, H=900, N=X[2]) for e, a, f in (((0, .75, 2.6), (0, .12, 0), 34), ((1.5, .7, 1.7), (0, .1, .1), 36), ((-1.5, .9, 1.9), (0, .1, .1), 32))]
    I = Image.new('RGB', (660 * 3, 900))
    [I.paste(m, (660 * i, 0)) for i, m in enumerate(ims)]
    I.save(sys.argv[3], quality=88)
