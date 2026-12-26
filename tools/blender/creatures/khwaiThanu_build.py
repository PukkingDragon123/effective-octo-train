# khwaiThanu, step 1 (system python): the effigy itself. Every piece is laid down the way a maker would: a dark packed core, split bamboo
# strips bent over it, bundles for the legs, hoops, rattan lashings, nails, red thread, cloth; the head is a real buffalo skull. -> <work>/kt/geo.npz
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
D = W + '/kt'; rng = np.random.RandomState(11); sk = np.load(D + '/skull.npz'); norm = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12); V3 = lambda *a: np.array(a, float)

# ------------------------------------------------------------------ guide body (metres, Z up, faces +Y)
PROF = np.array([(-1.10, 1.10, .10, .12, .11), (-1.00, 1.11, .22, .24, .22), (-.78, 1.12, .315, .32, .325), (-.45, 1.11, .315, .36, .355), (-.10, 1.08, .35, .45, .415), (.22, 1.08, .40, .47, .41), (.52, 1.12, .475, .44, .365), (.78, 1.16, .40, .37, .285), (.93, 1.18, .24, .22, .17)])   # y, centre z, top, bottom, half width
def prof(y): return [spline(y, PROF[:, [0, i]]) for i in (1, 2, 3, 4)]
def torso_r(th, y, p=2.25):
    cz, ht, hb, w = prof(y); s, c = np.abs(np.sin(th)), np.cos(th); h = np.where(c > 0, ht, hb); return cz, (np.maximum(s / w, 1e-9) ** p + np.maximum(np.abs(c) / h, 1e-9) ** p) ** (-1 / p)
def torso_pt(th, y, lift=0.):
    cz, r = torso_r(th, y); r = r + lift; return np.stack([np.sin(th) * r, y, cz + np.cos(th) * r], -1)
def torso_n(th, y):
    e = 1e-3; a = torso_pt(th + e, y) - torso_pt(th - e, y); b = torso_pt(th, y + e) - torso_pt(th, y - e); n = norm(np.cross(b, a)); c = np.stack([np.sin(th), 0 * th, np.cos(th)], -1); return n * np.sign((n * c).sum(-1))[..., None]
NECK = np.array([(0, .70, 1.215), (0, .92, 1.235), (0, 1.10, 1.265), (0, 1.26, 1.300)]); NR = [(0, .305, .235), (.35, .27, .195), (.7, .215, .155), (1, .165, .125)]     # t, half height, half width
def neck_pt(th, t, lift=0.):
    s = np.linspace(0, 1, len(NECK)); c = np.stack([spline(t, np.c_[s, NECK[:, i]]) for i in range(3)], -1); d = np.stack([spline(t + .01, np.c_[s, NECK[:, i]]) - spline(t - .01, np.c_[s, NECK[:, i]]) for i in range(3)], -1); d = norm(d); up = norm(V3(0, 0, 1) - d * d[..., 2:]); h = spline(t, [(a, b) for a, b, _ in NR]) + lift; w = spline(t, [(a, c_) for a, _, c_ in NR]) + lift; n = np.sin(th)[..., None] * V3(1, 0, 0) + np.cos(th)[..., None] * up; return c + np.sin(th)[..., None] * V3(1, 0, 0) * w[..., None] + np.cos(th)[..., None] * up * h[..., None], norm(np.sin(th)[..., None] * V3(1, 0, 0) / w[..., None] + np.cos(th)[..., None] * up / h[..., None])
# limb joints (right side, x > 0)
FJ = dict(sh=V3(.25, .60, 1.10), el=V3(.255, .45, .82), kn=V3(.225, .565, .455), fe=V3(.215, .55, .135), ho=V3(.215, .60, 0)); HJ = dict(hip=V3(.22, -.72, 1.14), st=V3(.275, -.47, .80), hk=V3(.235, -.90, .50), fe=V3(.225, -.835, .145), ho=V3(.225, -.785, 0))
SKS = 1.60; PITCH = np.radians(-44); SK0 = V3(0, 1.36, 1.27); cp, sp_ = np.cos(PITCH), np.sin(PITCH); RP = np.array([[1, 0, 0], [0, cp, -sp_], [0, sp_, cp]])
def skull_to(p): return (np.asarray(p, float) - V3(0, -.10, .02)) * SKS @ RP.T + SK0

# ------------------------------------------------------------------ builders for the bamboo / rope / thread set (one trim sheet)
P_ = dict(V=[], F=[], UV=[], N=[], B=[], T=[], K=[]); nv = 0; npiece = 0
L1 = dict(V=[], F=[], UV=[], N=[], B=[], T=[]); n1 = 0
def put1(V, F, UV, N, bone, tint):
    global n1
    L1['V'].append(V); L1['F'].append(F + n1); L1['UV'].append(UV); L1['N'].append(norm(N)); L1['B'].append((bone, len(V))); L1['T'].append(np.broadcast_to(np.asarray(tint, float), (len(V),)).copy()); n1 += len(V)
# trim columns: u ranges. 0-11 bamboo skin, then inner fibre, rope, thread, rust, cloth
COLW = 1 / 16; col = lambda c: (c * COLW + .004, (c + 1) * COLW - .004); INNER, ROPE, THREAD, RUST = 12, 13, 14, 15
def put(V, F, UV, N, bone, tint, kind):
    """bone: str or (names, weights NxK); tint: scalar or per vertex"""
    global nv, npiece
    P_['V'].append(V); P_['F'].append(F + nv); P_['UV'].append(UV); P_['N'].append(norm(N)); P_['B'].append((bone, len(V))); P_['T'].append(np.broadcast_to(np.asarray(tint, float), (len(V),)).copy()); P_['K'].append(np.full(len(V), npiece)); nv += len(V); npiece += 1; KINDS.append(kind)
KINDS = []
def resamp(p, n):
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; t = np.linspace(0, L[-1], n); return np.stack([np.interp(t, L, p[:, i]) for i in range(p.shape[1])], 1), L[-1]
def strip(path, nrm, width, bone, c, seg=8, thick=.009, bow=.30, taper=(1, 1), jag=(.05, .05), tint=1., twist=0., vs=.80, wt=None, kink=.004):
    """a split bamboo strip: arched skin side, flat fibre side, splintered ends"""
    q, L = resamp(np.c_[path, nrm], seg + 1); p, n = q[:, :3], norm(q[:, 3:]); t = norm(np.gradient(p, axis=0)); n = norm(n - t * (n * t).sum(1, keepdims=True)); b = np.cross(t, n); s = np.linspace(0, 1, seg + 1); a = twist * (s - .5) + rng.uniform(-.10, .10); n2 = n * np.cos(a)[:, None] + b * np.sin(a)[:, None]; b2 = np.cross(t, n2); w = width / 2 * (taper[0] + (taper[1] - taper[0]) * s) * (1 + .05 * np.sin(s * 9 + rng.rand() * 6)); p = p + n2 * (rng.normal(0, kink, seg + 1))[:, None]
    X = V3(-1, -.38, .38, 1); H = bow * (1 - X ** 2); top = p[:, None] + b2[:, None] * (X[None, :, None] * w[:, None, None]) + n2[:, None] * (H[None, :, None] * w[:, None, None])
    for e, i, sg in ((0, 0, -1), (1, -1, 1)):                                                       # torn ends: fibres of unequal length
        j = rng.uniform(.15, 1, 4) * jag[e]; top[i] += t[i] * (sg * j)[:, None]
    bot = np.stack([top[:, 0], p - b2 * (w * .82)[:, None] - n2 * thick, p + b2 * (w * .82)[:, None] - n2 * thick, top[:, 3]], 1); bot[0, 1:3] += t[0] * thick; bot[-1, 1:3] -= t[-1] * thick
    nt = norm(n2[:, None] + b2[:, None] * (X[None, :, None] * bow * 2.0)); nb = np.stack([norm(-b2 - n2 * .3), norm(-n2 - b2 * .35), norm(-n2 + b2 * .35), norm(b2 - n2 * .3)], 1); u0, u1 = col(c); i0, i1 = col(INNER); v0 = rng.rand(); v = v0 + s * L / vs; uf = rng.rand() < .5
    ut = (X + 1) / 2; ut = 1 - ut if uf else ut; Ut = np.stack([np.broadcast_to(u0 + (u1 - u0) * ut, (seg + 1, 4)), np.repeat(v[:, None], 4, 1)], -1); ub = V3(0, .12, .88, 1); Ub = np.stack([np.broadcast_to(i0 + (i1 - i0) * ub, (seg + 1, 4)), np.repeat(v[:, None], 4, 1)], -1)
    idt = lambda i, k: i * 4 + k; m = (seg + 1) * 4; F = []
    for i in range(seg):
        for k in range(3): F += [(idt(i, k), idt(i, k + 1), idt(i + 1, k + 1)), (idt(i, k), idt(i + 1, k + 1), idt(i + 1, k))]; F += [(m + idt(i, k), m + idt(i + 1, k + 1), m + idt(i, k + 1)), (m + idt(i, k), m + idt(i + 1, k), m + idt(i + 1, k + 1))]
    F = np.array(F); V = np.concatenate([top.reshape(-1, 3), bot.reshape(-1, 3)]); N = np.concatenate([nt.reshape(-1, 3), nb.reshape(-1, 3)]); g = fnormals(V, F[:6]); 
    if (g[[0, 1]].sum(0) @ n2[0]) < 0: F = F[:, ::-1]
    tv = np.r_[np.repeat(tint * (1 - .25 * rng.rand(seg + 1)), 4), np.repeat(tint * .75 * np.ones(seg + 1), 4)]; bb = bone
    if wt is not None: names, fn = wt; bb = (names, fn(V))
    put(V, F, np.concatenate([Ut.reshape(-1, 2), Ub.reshape(-1, 2)]), N, bb, tv, 'strip')
    if width > .03:                                                                                  # far version: one bent ribbon
        i = np.unique(np.r_[0:seg + 1:3, seg]); V = top[i][:, [0, 3]].reshape(-1, 3) + np.repeat(n2[i], 2, 0) * (bow * .6 * w[i].repeat(2))[:, None]; k = np.arange(len(i) - 1) * 2; F = np.concatenate([np.stack([k, k + 1, k + 3], 1), np.stack([k, k + 3, k + 2], 1)]); F = F if (fnormals(V, F)[0] @ n2[0]) > 0 else F[:, ::-1]; put1(V, F, Ut[i][:, [0, 3]].reshape(-1, 2), nt[i][:, [0, 3]].reshape(-1, 3), bone if wt is None else (wt[0], wt[1](V)), tint * .85)
    return p, n2, b2
_L = []
def tube(path, r, bone, c, sides=5, vs=.35, tint=1., closed=False, kind='rope', rend=1., wt=None, uspan=1.):
    path = np.asarray(path, float); n = len(path); t = np.gradient(path, axis=0) if not closed else np.roll(path, -1, 0) - np.roll(path, 1, 0); t = norm(t); ref = V3(.31, .22, .92); f = norm(np.cross(t[0], ref)); fr = []
    for i in range(n): f = norm(f - t[i] * (f @ t[i])); fr.append(f)
    fr = np.array(fr); g = np.cross(t, fr); a = np.linspace(0, 2 * np.pi, sides + 1); rr = np.broadcast_to(np.asarray(r, float), (n,)) * np.r_[np.ones(n - 1), rend]; d = fr[:, None] * np.cos(a)[None, :, None] + g[:, None] * np.sin(a)[None, :, None]; V = path[:, None] + d * rr[:, None, None]; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]; u0, u1 = col(c)
    UV = np.stack([np.broadcast_to(u0 + (u1 - u0) * uspan * np.abs(((a / (2 * np.pi)) * 2) % 2 - 1), (n, sides + 1)), np.repeat((L / vs + rng.rand())[:, None], sides + 1, 1)], -1); I, K = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij'); I, K = I.ravel(), K.ravel(); s = sides + 1; F = np.concatenate([np.stack([I * s + K, I * s + K + 1, (I + 1) * s + K + 1], 1), np.stack([I * s + K, (I + 1) * s + K + 1, (I + 1) * s + K], 1)])
    v_ = V.reshape(-1, 3)
    if (fnormals(v_, F) * (d[I.tolist() * 2, K.tolist() * 2])).sum() < 0: F = F[:, ::-1]
    bb = bone if wt is None else (wt[0], wt[1](v_))
    if kind == 'l1': return put1(v_, F, UV.reshape(-1, 2), d.reshape(-1, 3), bb, tint)
    put(v_, F, UV.reshape(-1, 2), d.reshape(-1, 3), bb, tint, kind)
    if kind == 'rope' and n > 12 and np.max(r) > .0085 and not _L:
        _L.append(1); q = path[:len(path)][::3]; tube(q, np.max(r) * 1.1, bone, c, 3, vs, tint, False, 'l1', 1., wt); _L.clear()
def coil(c, ax, r, turns, bone, rt=.0105, pitch=2.0, seg=11, sides=4, ell=(1, 1), side=None, col_=ROPE, jit=.05, tint=1., tail=True, vs=.35):
    """a lashing: a few untidy turns round the axis `ax`, one loose end"""
    ax = norm(ax); s = norm(np.cross(ax, V3(.1, .9, .3) if side is None else side)); e = np.cross(ax, s); n = int(turns * seg) + 1; a = np.linspace(0, turns * 2 * np.pi, n) + rng.rand() * 6; h = (np.linspace(0, turns, n) - turns / 2) * rt * pitch + .35 * rt * np.sin(a * .5 + 1); rr = r * (1 + jit * smooth1(rng.normal(0, 1, n))) + .5 * rt * np.abs(np.sin(np.linspace(0, 3, n)))
    p = c + s * (np.cos(a) * rr * ell[0])[:, None] + e * (np.sin(a) * rr * ell[1])[:, None] + ax * h[:, None]
    if tail:
        k = rng.randint(4, 7); q = p[-1] + np.cumsum(np.repeat((norm(p[-1] - c) * .5 + rng.normal(0, .35, 3) + V3(0, 0, -.5))[None] * .018, k, 0) + rng.normal(0, .004, (k, 3)) + np.linspace(0, 1, k)[:, None] * V3(0, 0, -.018), 0); p = np.concatenate([p, q])
    tube(p, rt, bone, col_, sides, tint=tint, rend=.3, vs=vs)
def smooth1(x): return np.convolve(np.pad(x, 2, 'edge'), [.1, .25, .3, .25, .1], 'valid')
def nail(p, n, bone, r=.009):
    """a hand-forged square nail, driven in badly"""
    n = norm(n + rng.normal(0, .22, 3)); s = norm(np.cross(n, V3(.3, .5, .8))); e = np.cross(n, s); a0 = rng.rand() * 6; H = rng.uniform(.004, .022); L = []
    for h, rr, k in ((-.01, .35, 4), (H, .35, 4), (H, 1.0, 4), (H + .0035, 1.05, 4), (H + .0065, .55, 4)): a = a0 + np.arange(k) * np.pi / 2 + rng.normal(0, .08, k); L.append(p + n * h + (s[None] * np.cos(a)[:, None] + e[None] * np.sin(a)[:, None]) * (rr * r * rng.uniform(.85, 1.15, k))[:, None])
    V = np.concatenate(L); F = []
    for i in range(4):
        for k in range(4): F += [(i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4), (i * 4 + k, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k)]
    F += [(16, 17, 18), (16, 18, 19)]; F = np.array(F); fv = V[F].reshape(-1, 3); fn = np.repeat(norm(fnormals(V, F)), 3, 0); c_ = V.mean(0); 
    if ((fv - c_) * fn).sum() < 0: F = F[:, ::-1]; fv = V[F].reshape(-1, 3); fn = -fn
    u0, u1 = col(RUST); uv = np.stack([u0 + (u1 - u0) * rng.rand(len(fv)), rng.rand() + rng.rand(len(fv)) * .03], 1); put(fv, np.arange(len(fv)).reshape(-1, 3), uv, fn, bone, rng.uniform(.6, 1.), 'nail')

# ------------------------------------------------------------------ weights along the trunk
SP = ['pelvis', 'spine1', 'spine2', 'chest']; YB = [-.62, -.22, .12, .52]
def wt_spine(V):
    y = V[:, 1]; w = np.stack([np.interp(y, YB, np.eye(4)[i]) for i in range(4)], 1); return w / w.sum(1, keepdims=True)
RIBS = SP + ['ribR', 'ribL']
def wt_rib(V):
    w = np.c_[wt_spine(V), np.zeros((len(V), 2))]; k = .75 * np.exp(-((V[:, 1] - .08) / .38) ** 2) * sstep(.10, .30, np.abs(V[:, 0])) * sstep(1.50, 1.20, V[:, 2]); w[:, :4] *= (1 - k)[:, None]; w[:, 4] = k * (V[:, 0] > 0); w[:, 5] = k * (V[:, 0] <= 0); return w
NB = ['chest', 'neck1', 'neck2', 'head']
def wt_neck(V):
    y = V[:, 1]; w = np.stack([np.interp(y, [.66, .92, 1.13, 1.30], np.eye(4)[i]) for i in range(4)], 1); return w / w.sum(1, keepdims=True)
cc = lambda dark=.35: rng.randint(8, 12) if rng.rand() < dark else rng.randint(0, 8)

# ------------------------------------------------------------------ trunk: an under layer and an over layer of long strips
def trunk(n, lift, y0, y1, wid, seg, dark, off=0.):
    for i in range(n):
        th = (i + off + rng.uniform(-.18, .18)) / n * 2 * np.pi; a, b_ = y0 + rng.uniform(-.05, .22), y1 - rng.uniform(-.04, .25)
        if rng.rand() < .28: (a, b_) = (a, a + (b_ - a) * rng.uniform(.35, .6)) if rng.rand() < .5 else (b_ - (b_ - a) * rng.uniform(.35, .6), b_)
        y = np.linspace(a, b_, 24); tt = th + rng.uniform(-.10, .10) * (y - a) / (b_ - a) + .03 * np.sin(y * 5 + i); r_ = np.interp(y, [-1.05, -.8, .6, .92], [.35, 1, 1, .5]); L = lift + rng.uniform(-.006, .014) + (rng.uniform(.0, .05) * np.maximum(0, (np.abs(np.linspace(-1, 1, 24)) - .72) / .28) ** 2)
        strip(torso_pt(tt, y, L), torso_n(tt, y), wid * rng.uniform(.82, 1.12), None, cc(dark), seg, wt=(RIBS, wt_rib), taper=(rng.uniform(.6, .85), rng.uniform(.6, .85)), jag=(.07, .07), tint=rng.uniform(.65, 1.), bow=.26)
trunk(33, .006, -1.07, .84, .068, 11, .75); trunk(23, .028, -.98, .82, .062, 11, .22, .37)
# the rump: strips bent down over the back between the thighs
for i in range(9):
    x = np.interp(i, [0, 8], [-.24, .24]); t = np.linspace(0, 1, 16); q = np.stack([x * (1 - .25 * t), np.interp(t, [0, .3, .6, 1], [-.74, -1.02, -1.10, -.98]) + .55 * x ** 2, np.interp(t, [0, .3, .6, 1], [1.475, 1.36, 1.12, .80]) - 1.2 * x ** 2 * (1 - t)], 1); q = np.stack([np.convolve(np.pad(q[:, k], 3, 'edge'), np.ones(7) / 7, 'valid') for k in range(3)], 1); strip(q, norm(np.stack([q[:, 0] * 1.5, q[:, 1] + .62, (q[:, 2] - 1.08) * .8], 1)), .058, 'pelvis', cc(.4), 8, jag=(.05, .07), tint=rng.uniform(.6, 1.))
# the ridge: vertebra-like broken culm ends standing up along the spine and the withers hump
for i in range(15):
    y = np.interp(i, [0, 14], [-.62, .84]) + rng.uniform(-.02, .02); h = np.interp(y, [-.7, 0, .5, .72, .9], [.05, .06, .13, .15, .10]) * rng.uniform(.75, 1.15); p0 = torso_pt(np.array(0.), np.array(y), -.05); d = norm(V3(rng.uniform(-.25, .25), -.55, .85)); s = np.linspace(0, 1, 6)[:, None]; strip(p0 + d * s * (h + .06), np.repeat(V3(rng.choice([-1, 1]) * .9, .3, .2)[None], 6, 0), rng.uniform(.034, .052), None, cc(.6), 3, wt=(SP, wt_spine), jag=(.0, .06), taper=(1, .55), tint=rng.uniform(.5, .9))
# hoops of bent rattan round the barrel, doubled, tied down
HOOPS = [-.80, -.47, -.10, .24, .56]
for y0 in HOOPS:
    for dy in (-.017, .017):
        th = np.linspace(0, 2 * np.pi, 41) + rng.rand(); y = y0 + dy + .018 * np.sin(th * 2 + y0 * 9) + .006 * np.sin(th * 5); tube(torso_pt(th, y, .043 + .004 * np.sin(th * 7)), .0125, None, ROPE, 4, tint=rng.uniform(.6, .85), wt=(RIBS, wt_rib))
    for th in rng.uniform(0, 2 * np.pi, 5) if y0 != HOOPS[-1] else rng.uniform(-1, 1, 3):
        p = torso_pt(np.array(th), np.array(y0), .040); n = torso_n(np.array(th), np.array(y0)); wv = wt_rib(p[None])[0]; coil(p, V3(0, 1, 0) if rng.rand() < .5 else np.cross(n, V3(0, 1, .4)), .030, 2.0, RIBS[int(wv.argmax())], rt=.008, seg=8, sides=3, ell=(1, .8))
# ------------------------------------------------------------------ neck
for i in range(15):
    th = np.full(16, (i + rng.uniform(-.15, .15)) / 15 * 2 * np.pi); t = np.linspace(rng.uniform(-.0, .06), rng.uniform(.93, 1.0), 16); p, n = neck_pt(th, t, .012 + .012 * (i % 2)); strip(p, n, .062 * rng.uniform(.85, 1.1), None, cc(.45), 7, wt=(NB, wt_neck), taper=(1.0, .62), jag=(.06, .02), tint=rng.uniform(.6, 1.))
for i in range(13):                                                                                    # a mane of split ends
    t0 = np.interp(i, [0, 12], [.02, .92]); p, n = neck_pt(np.array(rng.uniform(-.28, .28)), np.array(t0), -.02); d = norm(n + V3(rng.uniform(-.3, .3), -.75, 0)); L = rng.uniform(.10, .20) * np.interp(t0, [0, 1], [1.1, .75]); s = np.linspace(0, 1, 6)[:, None]; strip(p + d * s * L - V3(0, 1, 0) * s ** 2 * .04, np.repeat(V3(rng.choice([-1, 1]), .2, .2)[None], 6, 0), rng.uniform(.018, .034), None, cc(.7), 3, wt=(NB, wt_neck), jag=(0, .07), taper=(1, .4), tint=rng.uniform(.5, .9))
for t0, b_ in ((.16, 'neck1'), (.86, 'neck2')):
    c0 = neck_pt(np.array(0.), np.array(t0))[0] * .5 + neck_pt(np.array(np.pi), np.array(t0))[0] * .5; h, w = spline(t0, [(a, b) for a, b, _ in NR]), spline(t0, [(a, c) for a, _, c in NR]); coil(c0, V3(0, .96, .2), .034, 4, b_, rt=.0125, seg=20, sides=5, side=V3(0, -.2, .96), ell=((w + .034) / .034, (h + .034) / .034), jit=.0)
# ------------------------------------------------------------------ limbs
def bundle(a, b, ra, rb, n, bone, dark=.4, ext=(.04, .04), seg=4, bulge=.0, arc=(0, 2 * np.pi), lift=0., wid=1.12, off=0.):
    ax = norm(b - a); s = norm(np.cross(ax, V3(0, 1, .1))); e = np.cross(ax, s); L = np.linalg.norm(b - a)
    for i in range(n):
        ph = arc[0] + (i + off + rng.uniform(-.12, .12)) / n * (arc[1] - arc[0]); d = s * np.cos(ph) + e * np.sin(ph); t = np.linspace(-rng.uniform(.3, 1) * ext[0] / L, 1 + rng.uniform(.3, 1) * ext[1] / L, 14); r = ra + (rb - ra) * t + bulge * np.sin(np.clip(t, 0, 1) * np.pi) + .02 * np.clip(np.abs(t - .5) - .44, 0, 1) / .1 + lift + rng.uniform(-.003, .006); p = a + ax * (t * L)[:, None] + d * r[:, None]; strip(p, np.repeat(d[None], 14, 0), (arc[1] - arc[0]) * (ra + rb) / 2 / n * wid, bone, cc(dark), seg, thick=.010, bow=.34, taper=(1, rb / ra * rng.uniform(.85, 1.05)), jag=(.035, .035), tint=rng.uniform(.6, 1.))
def fan(top, ring, bulge, bone, wid, seg=7, dark=.35, lift=0., axis=None, wt=None):
    for (p0, p1) in zip(top, ring):
        m = (p0 + p1) / 2 + bulge * rng.uniform(.9, 1.1); s = np.linspace(-.03, 1.06, 18)[:, None]; p = p0 * (1 - s) ** 2 + m * 2 * s * (1 - s) + p1 * s ** 2; c = axis[0] + (axis[1] - axis[0]) * np.clip(s, 0, 1); n = norm(p - c); strip(p + n * lift, n, wid * rng.uniform(.88, 1.1), bone, cc(dark), seg, taper=(.80, .92), jag=(.07, .06), tint=rng.uniform(.65, 1.), thick=.010, wt=wt)
for m, S_ in ((1, 'R'), (-1, 'L')):
    M = V3(m, 1, 1); f = {k: v * M for k, v in FJ.items()}; h = {k: v * M for k, v in HJ.items()}
    # shoulder: a fan of strips from the withers down to the elbow, over the trunk
    n = 9; k = np.linspace(-1, 1, n); th = m * np.interp(k, [-1, 0, 1], [.52, .34, .46]); top = torso_pt(th, .50 + k * .20, .045); a = np.linspace(-1.9, 1.35, n); ring = f['el'] + np.stack([m * .105 * np.cos(a * .8), .115 * np.sin(a * .9) * 1.0, .03 * np.cos(a)], 1); fan(top, ring, V3(m * .15, .03, .05), 'upperarm' + S_, .062, axis=(V3(m * .12, .55, 1.25), f['el']))
    bundle(f['sh'] + V3(-m * .03, 0, -.02), f['el'], .10, .10, 4, 'upperarm' + S_, .6, arc=(np.pi * (0 if m > 0 else 1) - 1.2 + np.pi, np.pi * (0 if m > 0 else 1) + 1.2 + np.pi))
    bundle(f['el'], f['kn'], .106, .066, 8, 'forearm' + S_, .35, bulge=.018, seg=5); bundle(f['kn'], f['fe'], .062, .050, 7, 'cannon' + S_, .5, seg=4, ext=(.035, .02))
    # haunch
    k = np.linspace(-1, 1, 10); th = m * np.interp(k, [-1, 0, 1], [.80, .45, .60]); top = torso_pt(th, -.70 + k * .25, .045); a = np.linspace(-2.0, 1.5, 10); ring = h['st'] + np.stack([m * .115 * np.cos(a * .75), .130 * np.sin(a * .9), .05 * np.cos(a)], 1); fan(top, ring, V3(m * .17, .0, .03), 'thigh' + S_, .066, axis=(V3(m * .10, -.70, 1.2), h['st']))
    bundle(h['hip'] + V3(-m * .02, 0, -.05), h['st'], .11, .11, 4, 'thigh' + S_, .6, arc=(np.pi * (0 if m > 0 else 1) - 1.2 + np.pi, np.pi * (0 if m > 0 else 1) + 1.2 + np.pi))
    bundle(h['st'], h['hk'], .122, .062, 8, 'shin' + S_, .35, bulge=.022, seg=5); bundle(h['hk'], h['fe'], .062, .050, 7, 'meta' + S_, .5, seg=4, ext=(.05, .02))
    # lashings on every joint
    for c, d, r, b_, t in ((f['el'], f['el'] - f['sh'], .128, 'forearm', 3.5), (f['kn'] + V3(0, 0, .035), f['kn'] - f['el'], .086, 'forearm', 4), (f['kn'] - V3(0, 0, .04), f['fe'] - f['kn'], .078, 'cannon', 3), (f['fe'] + V3(0, 0, .025), f['fe'] - f['kn'], .067, 'cannon', 4), (h['st'], h['hk'] - h['st'], .146, 'shin', 3.5), (h['hk'] + V3(0, .02, .04), h['hk'] - h['st'], .081, 'shin', 4), (h['hk'] - V3(0, 0, .05), h['fe'] - h['hk'], .079, 'meta', 3), (h['fe'] + V3(0, 0, .025), h['fe'] - h['hk'], .067, 'meta', 4)): coil(c, d, r, t, b_ + S_, rt=.0115, seg=10, sides=4)
# ------------------------------------------------------------------ head dressing: jaw slats, brow strips, thread
hd = lambda *p: skull_to(V3(*p))
SKQ = sk['V']
def face_z(x, y, r=.012): k = (np.abs(SKQ[:, 0] - x) < r) & (np.abs(SKQ[:, 1] - y) < r); return np.percentile(SKQ[k, 2], 96) if k.sum() > 2 else .02
for m in (1, -1):
    for z0, w_, c_ in ((-.070, .040, 2), (-.098, .034, 9)):
        q = np.array([hd(m * .078, -.015, z0 + .035), hd(m * .070, .06, z0 - .005), hd(m * .052, .15, z0 - .018), hd(m * .030, .235, z0 + .002), hd(m * .020, .275, z0 + .014)]); s = np.linspace(0, 1, 14); p = np.stack([spline(s, np.c_[np.linspace(0, 1, 5), q[:, i]]) for i in range(3)], 1); strip(p, np.repeat((RP @ V3(m, 0, -.25))[None], 14, 0), w_ * SKS * .95, 'jaw', c_, 7, thick=.012, jag=(.02, .02), tint=.85)
    p = np.stack([np.linspace(0, 1, 10)] * 3, 1) * (hd(m * .082, .09, -.02) - hd(m * .108, -.05, .02)) + hd(m * .108, -.05, .02); strip(p, np.repeat((RP @ V3(m, 0, .1))[None], 10, 0), .030 * SKS, 'head', 10, 4, jag=(.03, .06), tint=.9)
for y_ in (.15, .17, .235): coil(hd(0, y_, -.030), RP @ V3(0, 1, .1), .10, 2, 'jaw' if y_ > .2 else 'head', rt=.0075 if y_ > .2 else .009, seg=16, sides=4, ell=(.70 if y_ < .2 else .42, .85 if y_ < .2 else .28), side=RP @ V3(0, 0, 1), jit=.02)
# red thread: neck, muzzle, horn roots, across the body, frayed ends hanging
def loop(fn, turns, bone, n=26, hang=.16, wt=None):
    a = np.linspace(0, 2 * np.pi * turns, int(n * turns)); p = fn(a) + smooth(sp.identity(len(a)), rng.normal(0, .0022, (len(a), 3))); k = 7; e = p[-1] + np.stack([rng.normal(0, .010, k).cumsum(), rng.normal(0, .010, k).cumsum(), -np.linspace(.01, 1, k) * hang * rng.uniform(.6, 1.3)], 1); tube(np.concatenate([p, e]), .0036, bone, THREAD, 3, tint=rng.uniform(.75, 1.), vs=.12, wt=wt, kind='thread')
for t0 in (.30, .36, .43, .62, .68): loop(lambda a: neck_pt(a, np.clip(t0 + .012 * np.sin(a * .7) + .02 * a / 12, 0, 1), .040)[0], 2, None, wt=(NB, wt_neck))
for y0 in (.10, .185): loop(lambda a: np.stack([.085 * np.cos(a) * SKS * .78, 0 * a, .10 * np.sin(a) * SKS * .80], 1) @ RP.T + hd(0, y0, -.02) + (RP @ V3(0, 1, 0)) * (.01 * np.sin(a * .6))[:, None], 3, 'head', hang=.12)
for a0, b0 in ((-.45, .35), (.30, -.50), (.55, .10)): loop(lambda a: torso_pt(a, a0 + (b0 - a0) * (.5 - .5 * np.cos(a)), .060), 1, None, 44, .25, wt=(RIBS, wt_rib))
# ------------------------------------------------------------------ tail: twisted rattan with a burnt switch of splinters
TA = np.array([(0, -1.02, 1.24), (0, -1.12, 1.18), (0, -1.18, 1.02), (0, -1.20, .82), (0, -1.21, .62)]); TB = ['tail1', 'tail2', 'tail3', 'tail4']
def wt_tail(V): w = np.stack([np.interp(-V[:, 2], [-1.20, -1.05, -.85, -.68], np.eye(4)[i]) for i in range(4)], 1); return w / w.sum(1, keepdims=True)
s = np.linspace(0, 1, 26); tc = np.stack([spline(s, np.c_[np.linspace(0, 1, 5), TA[:, i]]) for i in range(3)], 1)
for ph in (0, 2.1, 4.2): r = np.interp(s, [0, .7, 1], [.022, .014, .008]); a = s * 17 + ph; tube(tc + np.stack([np.cos(a) * r, np.sin(a) * r * .9, np.sin(a) * r * .3], 1), np.interp(s, [0, 1], [.016, .008]), None, ROPE, 4, wt=(TB, wt_tail), tint=.75)
for i in range(16): a = rng.uniform(0, 6.28); d = V3(np.cos(a) * .22, np.sin(a) * .22 - .05, -1); L = rng.uniform(.14, .30); s6 = np.linspace(0, 1, 6)[:, None]; strip(tc[-1] + V3(0, 0, .05) + norm(d) * s6 * L + V3(0, 0, -.05) * s6 ** 2, np.repeat(V3(np.cos(a), np.sin(a), .2)[None], 6, 0), rng.uniform(.006, .014), 'tail4', rng.randint(8, 12), 2, thick=.003, jag=(0, .05), taper=(1, .25), tint=.7)
# ------------------------------------------------------------------ nails, through strips into the hoops and joints
top_pts = [(np.concatenate(P_['V'])[i], np.concatenate(P_['N'])[i]) for i in ()]; AV, AN = np.concatenate(P_['V']), np.concatenate(P_['N'])
for y0 in HOOPS:
    for th in rng.uniform(-2.0, 2.0, 5): p = torso_pt(np.array(th), np.array(y0 + rng.uniform(-.04, .04)), .046); wv = wt_rib(p[None])[0]; nail(p, torso_n(np.array(th), np.array(y0)), (RIBS, np.repeat(wv[None], 200, 0)), rng.uniform(.008, .012))
for m, S_ in ((1, 'R'), (-1, 'L')):
    for c, r, b_ in ((FJ['el'], .125, 'upperarm'), (FJ['kn'], .09, 'cannon'), (HJ['st'], .14, 'thigh'), (HJ['hk'], .09, 'meta')):
        for a in rng.uniform(-1.3, 1.3, 3): d = V3(m * np.cos(a), np.sin(a), 0); nail(c * [m, 1, 1] + d * r + V3(0, 0, rng.uniform(-.05, .05)), d, b_ + S_, rng.uniform(.008, .012))

HP = np.array([(.050, 1.335, 1.330), (.150, 1.335, 1.372), (.34, 1.295, 1.410), (.54, 1.205, 1.465), (.70, 1.060, 1.550), (.770, .880, 1.655), (.735, .690, 1.765), (.635, .540, 1.865)])
# ------------------------------------------------------------------ cloth: scraps of an old cotton yantra cloth (blank: no drawing is made up), alpha-cut ragged edges
CL = dict(V=[], F=[], UV=[], N=[], B=[], T=[]); cn = 0
def cloth(p0, u_, v_, n_, w, L, bone, nu=6, nv_=9, cell=0, wt=None):
    global cn
    s, t = np.meshgrid(np.linspace(-.5, .5, nu), np.linspace(0, 1, nv_)); q = np.c_[s.ravel(), t.ravel()]; f1 = fbm(np.c_[q * 2.2 + rng.rand() * 50, 0 * q[:, 0]], 1.4, 3, seed=rng.randint(99)); g_ = V3(0, 0, -1); vv = v_ * (1 - q[:, 1:] ** .7) + g_ * q[:, 1:] ** .7; P = p0 + u_ * (q[:, :1] * w * (1 - .35 * q[:, 1:])) + vv * (q[:, 1:] * L) + n_ * ((f1 * .055 + .035 * np.sin(q[:, 0] * 9 + q[:, 1] * 3)) * (.25 + q[:, 1]))[:, None]; I, K = np.meshgrid(np.arange(nv_ - 1), np.arange(nu - 1), indexing='ij'); I, K = I.ravel(), K.ravel(); F = np.concatenate([np.stack([I * nu + K, I * nu + K + 1, (I + 1) * nu + K + 1], 1), np.stack([I * nu + K, (I + 1) * nu + K + 1, (I + 1) * nu + K], 1)]); CL['V'].append(P); CL['F'].append(F + cn); CL['UV'].append(np.stack([(cell % 2 + .02 + .96 * (q[:, 0] + .5)) / 2, 1 - (cell // 2 + .02 + .96 * q[:, 1]) / 2], 1)); CL['N'].append(vnormals(P, F) * np.sign((vnormals(P, F) @ n_).mean())); CL['B'].append((bone if wt is None else (wt[0], wt[1](P)), len(P))); CL['T'].append(np.full(len(P), rng.uniform(.7, 1.))); cn += len(P)
p, n = neck_pt(np.array(2.6), np.array(.50), .05); cloth(p, V3(.2, .95, .1), V3(.2, 0, -1), norm(n), .26, .34, 'neck1', cell=0)
p, n = neck_pt(np.array(-1.9), np.array(.42), .055); cloth(p, V3(0, 1, .1), V3(-.4, 0, -1), norm(n), .20, .30, 'neck1', cell=1)
for th, y, w, L, c in ((1.15, -.12, .30, .42, 2), (-.95, .24, .24, .36, 3), (-1.25, -.48, .26, .34, 0), (.35, -.80, .22, .30, 1)): cloth(torso_pt(np.array(th), np.array(y), .062), V3(0, 1, 0), np.cross(V3(0, 1, 0), torso_n(np.array(th), np.array(y))) * (1 if th > 0 else -1), torso_n(np.array(th), np.array(y)), w, L, None, cell=c, wt=(RIBS, wt_rib))
for m, L_ in ((1, .30), (-1, .22)): cloth(HP[1] * [m, 1, 1] + V3(m * .05, .055, -.05), V3(1, 0, 0), V3(0, .1, -1), V3(0, 1, 0), .10, L_, 'head', nu=4, cell=2 if m > 0 else 1)

# ------------------------------------------------------------------ core: packed ash, resin and hair, hooves, coals; high mesh for the bake
def sd_torso(p):
    y = np.clip(p[:, 1], -1.06, .93); cz, ht, hb, w = prof(y); dz = p[:, 2] - cz; h = np.where(dz > 0, ht, hb); k = np.sqrt((p[:, 0] / w) ** 2 + (dz / h) ** 2) + 1e-6; e = np.maximum(np.abs(p[:, 1] - y) - 0, 0); return np.where(e > 0, np.hypot(np.maximum((k - 1) * np.minimum(h, w), 0), e), (k - 1) * np.minimum(h, w))
def cone(p, a, b, ra, rb): d, t = seg(p, a, b); return d - (ra + (rb - ra) * t)
def sd(p):
    d = sd_torso(p) + .030; q = p.copy(); q[:, 0] = np.abs(q[:, 0])
    for i in range(3): r0, r1 = [np.interp(t, [a[0] for a in NR], [(a[1] + a[2]) / 2 for a in NR]) for t in (i / 3, (i + 1) / 3)]; s_ = q * [1.18, 1, .90]; d = smin(d, cone(s_, NECK[i] * [1.18, 1, .90], NECK[i + 1] * [1.18, 1, .90], r0 - .035, r1 - .035), .05)
    for J, rs in ((FJ, (('sh', 'el', .12, .080), ('el', 'kn', .078, .042), ('kn', 'fe', .038, .036))), (HJ, (('hip', 'st', .15, .095), ('st', 'hk', .092, .040), ('hk', 'fe', .038, .036)))):
        for a, b, ra, rb in rs: d = smin(d, cone(q, J[a], J[b], ra, rb), .035)
        # cloven hoof: a flared block of horn split by a wedge
        c = J['fe'] * [1, 1, 0] + V3(0, .045, 0); t = np.clip(q[:, 2] / .135, 0, 1); e = (q - c - np.outer(1 - t, [0, .018, 0]) * 0) ; rr = np.hypot(e[:, 0] * 1.10, (e[:, 1] + .045 * t) * .86) - (.082 - .030 * t); hf = np.maximum(np.maximum(rr, q[:, 2] - .125), .002 - q[:, 2]); cl = np.maximum(.013 - np.abs(e[:, 0]) - .06 * np.maximum(0, .02 - e[:, 1]), 0); hf = np.where((q[:, 2] < .11), np.maximum(hf, cl * 1.2 - (.0 if True else 0) - np.maximum(0, q[:, 2] - .085)), hf); d = np.minimum(d, hf)
    return d
print('strips etc', npiece, 'tris', sum(len(f) for f in P_['F'])); cv, cf = mcubes(sd, V3(-.62, -1.15, -.01), V3(.62, 1.42, 1.62), .0125, 3); print('core', len(cv), len(cf))
A = adj(cf, len(cv)); cn_ = vnormals(cv, cf); hoof = sstep(.150, .125, cv[:, 2]); lump = fbm(cv, 7, 4, seed=3) * .022 + np.abs(fbm(cv, 16, 4, seed=4)) * .018; cv = cv + cn_ * (lump * (1 - hoof) + hoof * .0035 * np.sin(cv[:, 2] * 260 + 2 * fbm(cv, 6, 2, seed=5)))[:, None]
# horns: a water buffalo's flat, ridged crescent, wide and swept back
def horn(m, nu, nw, hi):
    s = np.linspace(0, 1, nu); k = np.linspace(0, 1, len(HP)); from scipy.interpolate import CubicSpline
    cs = CubicSpline(k, HP); c = cs(s); t = norm(cs(s, 1)); up = V3(0, .15, 1); n = norm(up - t * (t @ up)[:, None]); b = np.cross(t, n); a = np.linspace(0, 2 * np.pi, nw, endpoint=False); r = np.interp(s, [0, .06, .25, .6, .9, 1], [.070, .072, .062, .045, .018, .003]); tri_ = 1 + .16 * np.cos(3 * a) + .06 * np.cos(2 * a); tw = .5 * s; L = np.linalg.norm(np.diff(c, axis=0), axis=1).sum(); R_ = r[:, None] * tri_[None]
    if hi: ph = s * L / .031 + .35 * np.sin(s * 31) + 1.6 * fbm(np.c_[s * 14, 0 * s, 0 * s + m], 1., 3, seed=77); saw = (ph % 1); ring = np.where(saw < .75, saw / .75, (1 - saw) / .25) - .5; amp = np.interp(s, [0, .08, .34, .62, 1], [.4, 1, .45, .06, 0]) * .0046 * (.55 + .9 * np.clip(fbm(np.c_[s * 22, 0 * s, 0 * s + 5 * m], 1., 2, seed=78) + .5, 0, 1)); g_ = np.stack(np.meshgrid(s, a, indexing='ij'), -1).reshape(-1, 2); q3 = np.c_[g_[:, 0] * 60, np.cos(g_[:, 1]) * 1.2, np.sin(g_[:, 1]) * 1.2 + 9 * m]; R_ = R_ + (amp * ring)[:, None] * (1 + .5 * np.cos(a - 1))[None] + fbm(q3 * [.12, 1, 1], 2.0, 4, seed=30).reshape(nu, nw) * .0035 * (r / .07)[:, None] + fbm(q3 * [.02, 6, 6], 1.5, 3, seed=31).reshape(nu, nw) * .0012 * (r / .07)[:, None]
    d = n[:, None] * np.cos(a[None] + tw[:, None])[..., None] + b[:, None] * (np.sin(a[None] + tw[:, None]) * .74)[..., None]; V = (c[:, None] + d * R_[..., None]).reshape(-1, 3) * [m, 1, 1]; I, K = np.meshgrid(np.arange(nu - 1), np.arange(nw), indexing='ij'); I, K = I.ravel(), K.ravel(); K1 = (K + 1) % nw; F = np.concatenate([np.stack([I * nw + K, I * nw + K1, (I + 1) * nw + K1], 1), np.stack([I * nw + K, (I + 1) * nw + K1, (I + 1) * nw + K], 1)]); V = np.r_[V, [c[0] * [m, 1, 1], c[-1] * [m, 1, 1]]]; e = len(V); k_ = np.arange(nw); F = np.r_[F, np.stack([(k_ + 1) % nw, k_, 0 * k_ + e - 2], 1), np.stack([(nu - 1) * nw + k_, (nu - 1) * nw + (k_ + 1) % nw, 0 * k_ + e - 1], 1)]; o = np.repeat(c * [m, 1, 1], nw, 0); o = np.r_[o, V[-2:]]
    if (vnormals(V, F)[:-2] * (V - o)[:-2]).sum() < 0: F = F[:, ::-1]
    return V, F, np.r_[np.repeat(s, nw), 0, 1]
HORN_HI = [horn(m, 700, 72, True) for m in (1, -1)]; HORN_LO = [horn(m, 34, 9, False) for m in (1, -1)]
for m, S_ in ((1, 'R'), (-1, 'L')):
    c = (HP[1] * .55 + HP[2] * .45) * [m, 1, 1]; coil(c, (HP[2] - HP[1]) * [m, 1, 1], .078, 5, 'head', rt=.0095, seg=13, sides=4, ell=(1, .85), side=V3(0, .3, 1)); c = (HP[2] * .8 + HP[3] * .2) * [m, 1, 1]; coil(c, (HP[3] - HP[2]) * [m, 1, 1], .068, 6, 'head', rt=.0036, seg=12, sides=3, ell=(1, .85), side=V3(0, .3, 1), col_=THREAD, vs=.12)
# the skull: bone only (horn sheath cut off), scaled and turned into place
SV, SF, bone_, sc = weld(sk['V'], sk['F'], 1e-5, (sk['bone'], sk['c'])); g_ = bone_.astype(float); As = adj(SF, len(SV)); g_ = smooth(As, g_, 6); cutz = SV[:, 2] < .099 - .35 * np.maximum(0, -.02 - SV[:, 1]); far = np.abs(SV[:, 0]) < .125; keep = (g_ > .35) & cutz & far; ff = SF[keep[SF].all(1)]
import scipy.sparse.csgraph as cg
lab = cg.connected_components(adj(ff, len(SV)), directed=False)[1]; big = np.bincount(lab[ff[:, 0]]).argmax(); ff = ff[lab[ff[:, 0]] == big]; sv, sf, scol = compact(SV, ff, sc)
# the scan is torn inside its openings. Follow the real bone rim of each one, clear the scraps and line the hole with a soot-black cavity that has a bed of coals at the bottom
def cavity(c0, a0, path, rin, rmax, near, E, seed, nth, ns, hi, cut=None):
    '''c0 = on the opening, a0 = inward, path = centre line, rin = (x, y) half axes inside; returns V, F, depth 0..1, faces of the skull to drop'''
    a0 = norm(V3(*a0)); u0 = norm(np.cross(V3(0, 0, 1), a0)) if abs(a0[0]) > .3 else V3(1, 0, 0); v0 = np.cross(a0, u0); th = np.linspace(0, 2 * np.pi, nth, endpoint=False); dr = np.cos(th)[:, None] * u0 + np.sin(th)[:, None] * v0; rs_ = np.arange(.004, rmax, .0008); bv = BVH(sv, sf)
    o = (V3(*c0) - a0 * .10)[None, None] + dr[:, None] * rs_[None, :, None]; t = bv.rays(o.reshape(-1, 3), np.tile(a0, (nth * len(rs_), 1)), 0., .40); dp = np.where(t[1] >= 0, t[0] - .10, 9.).reshape(nth, -1); lim = np.stack([np.interp(rs_, [0, rmax], [near * .4, near])] * nth); ok = dp < lim; first = np.where(ok.any(1), ok.argmax(1), len(rs_) - 1); R = rs_[first]; D = dp[np.arange(nth), first]
    from scipy.ndimage import median_filter, gaussian_filter1d
    w_ = max(3, nth // 14) | 1; D = np.where(D > 1, np.nan, D); D = np.where(np.isnan(D), np.nanmedian(D), D); R = gaussian_filter1d(median_filter(R, w_, mode='wrap'), nth / 60, mode='wrap'); D = gaussian_filter1d(median_filter(D, w_, mode='wrap'), nth / 60, mode='wrap')
    s_ = np.linspace(0, 1, ns); from scipy.interpolate import CubicSpline
    cs = CubicSpline(np.linspace(0, 1, len(path) + 1), np.array([c0] + [tuple(q) for q in path], float)); c = cs(s_); tg = norm(cs(s_, 1)); tg[0] = a0; uu = norm(u0[None] - tg * (tg @ u0)[:, None]); vv = np.cross(tg, uu); b = sstep(0, .30, s_)[:, None]; cap = np.sqrt(np.clip(1 - np.clip((s_ - .55) / .45, 0, 1) ** 2, 0, 1))[:, None]
    el = 1 / np.sqrt((np.cos(th) / rin[0]) ** 2 + (np.sin(th) / rin[1]) ** 2); rho = ((R[None] + .0025) * (1 - b) + el[None] * b) * cap; dirs = np.cos(th)[None, :, None] * uu[:, None] + np.sin(th)[None, :, None] * vv[:, None]; V = c[:, None] + dirs * rho[..., None] + a0[None, None] * ((D[None] + .0035) * (1 - b))[..., None]
    lo_ = (V - c[:, None]).reshape(-1, 3); L_ = np.linalg.norm(lo_, axis=1); ce = sv[sf].mean(1); q = ce - V3(*c0); al = q @ a0; pu, pv = q @ u0, q @ v0; an = np.arctan2(pv, pu) % (2 * np.pi); rr = np.hypot(pu, pv); Rn, Dn = np.interp(an, np.r_[th, 2 * np.pi], np.r_[R, R[0]]), np.interp(an, np.r_[th, 2 * np.pi], np.r_[D, D[0]]); drop = (rr < Rn + .002) & (al > Dn + .0045) & (al < (cut or .05))
    keep_ = sf[~drop]; bk = BVH(sv, keep_); o = np.repeat(c, nth, 0); hit = bk.rays(o, lo_ / (L_[:, None] + 1e-9), 0., .2); wall = np.where(hit[1] >= 0, hit[0] - .0015, 9.).reshape(ns, nth); wall[s_ < .12] = 9.; f_ = np.minimum(1, np.maximum(wall, .35 * L_.reshape(ns, nth)) / (L_.reshape(ns, nth) + 1e-9)); f_ = gaussian_filter1d(gaussian_filter1d(f_, nth / 50, axis=1, mode='wrap'), ns / 40, axis=0, mode='nearest'); f_ = np.where(s_[:, None] < .12, 1, f_); V = c[:, None] + (V - c[:, None]) * f_[..., None]
    if hi:      # crust on the wall, a heap of broken coals where the fire is
        P = V.reshape(-1, 3); w = np.exp(-(np.linalg.norm(P - V3(*E), axis=1) / .022) ** 2); g_ = fbm(P * 1.0, 60, 4, seed=seed) * .0016 + np.abs(fbm(P, 130, 3, seed=seed + 1)) * .0012 + w * (.0045 * (1 - 2 * np.abs(fbm(P, 85, 2, seed=seed + 2)))); g_ = g_.reshape(ns, nth) * sstep(.0, .12, s_)[:, None]; V = V - dirs * np.minimum(g_, .5 * rho)[..., None]
    I, K = np.meshgrid(np.arange(ns - 1), np.arange(nth), indexing='ij'); I, K = I.ravel(), K.ravel(); K1 = (K + 1) % nth; F = np.concatenate([np.stack([I * nth + K, I * nth + K1, (I + 1) * nth + K1], 1), np.stack([I * nth + K, (I + 1) * nth + K1, (I + 1) * nth + K], 1)]); V = V.reshape(-1, 3); fn_ = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (fn_ * (np.repeat(c, nth, 0)[F[:, 0]] - V[F[:, 0]])).sum() < 0: F = F[:, ::-1]
    return V, F, np.repeat(s_, nth), drop
CAV = []; drop = np.zeros(len(sf), bool)
for m, sd_ in ((1, 5), (-1, 9)): CAV.append(((m * .084, .017, .048), (-m * .80, -.58, -.05), [(m * .064, .004, .044), (m * .046, -.012, .038), (m * .034, -.022, .034)], (.023, .023), .040, .030, (m * .057, -.020, .027), sd_))
CAV.append(((0, .198, .040), (0, -.50, -.86), [(0, .172, .012), (0, .125, .006), (0, .070, .016), (0, .035, .020)], (.031, .020), .062, .034, (0, .110, -.014), 14, .075)); COALS, COALS_LO, FIRE = [], [], []
for q in CAV:
    cut_ = q[8] if len(q) > 8 else None; q = q[:8]; hv, hf, hs_, dr_ = cavity(*q, 300, 200, True, cut_); lv, lf, _, _ = cavity(*q, 32, 14, False, cut_); COALS.append((skull_to(hv), hf, hs_)); COALS_LO.append((skull_to(lv), lf)); FIRE.append(skull_to(V3(*q[6]))); drop |= dr_; print('cavity', q[0], 'cleared', int(dr_.sum()))
ff = sf[~drop]; lab = cg.connected_components(adj(ff, len(sv)), directed=False)[1]; cnt = np.bincount(lab[ff[:, 0]]); ff = ff[cnt[lab[ff[:, 0]]] > 60]; sv, sf, scol = compact(sv, ff, scol); print('skull', len(sv), len(sf), sv.min(0), sv.max(0)); sv = skull_to(sv)
# the photographed surface with its own UVs, for the colour bake
_b = sk['bone'][sk['F']].all(1); PV, PF, PUV = compact(sk['V'], sk['F'][_b], sk['UV']); PV = skull_to(PV)

# ------------------------------------------------------------------ pack
def bones_of(B):
    names = []; rows = []
    for b, n in B:
        if isinstance(b, str): rows.append(([b], np.ones((n, 1))))
        else: rows.append((b[0], b[1][:n]))
        for q in rows[-1][0]:
            if q not in names: names.append(q)
    Wt = np.zeros((sum(len(r[1]) for r in rows), len(names))); o = 0
    for nm, w in rows:
        for i, q in enumerate(nm): Wt[o:o + len(w), names.index(q)] += w[:, i]
        o += len(w)
    return np.array(names), Wt
tn, tw_ = bones_of(P_['B']); ln_, lw_ = bones_of(L1['B']); print('lod1 trim', sum(len(f) for f in L1['F'])); kn_, cw = bones_of(CL['B']); C_ = lambda d, k: np.concatenate(d[k])
np.savez(D + '/geo.npz', V=C_(P_, 'V'), F=C_(P_, 'F'), UV=C_(P_, 'UV'), N=C_(P_, 'N'), T=C_(P_, 'T'), K=C_(P_, 'K'), kinds=np.array(KINDS), tn=tn, tw=tw_, **{'l1' + k: C_(L1, k) for k in ('V', 'F', 'UV', 'N', 'T')}, l1n=ln_, l1w=lw_, cV=C_(CL, 'V'), cF=C_(CL, 'F'), cUV=C_(CL, 'UV'), cN=C_(CL, 'N'), cT=C_(CL, 'T'), cn=kn_, cw=cw, coreV=cv, coreF=cf, hoof=hoof, skV=sv, skF=sf, skc=scol,
    **{f'hh{i}{a}': HORN_HI[i][j] for i in (0, 1) for j, a in enumerate('VFS')}, **{f'hl{i}{a}': HORN_LO[i][j] for i in (0, 1) for j, a in enumerate('VFS')}, **{f'co{i}{a}': COALS[i][j] for i in range(3) for j, a in enumerate('VFS')}, **{f'cl{i}{a}': COALS_LO[i][j] for i in range(3) for j, a in enumerate('VF')}, fire=np.array(FIRE), phV=PV, phF=PF, phUV=PUV)
import collections; n_ = collections.Counter(); 
for f, k in zip(P_['F'], KINDS): n_[k] += len(f)
print('tris by kind', dict(n_), 'cloth', sum(len(f) for f in CL['F']))
