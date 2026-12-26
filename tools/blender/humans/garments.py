# garments.py <work dir> [names]: clothes with a real cut, on the T-posed base body B0 (metres). Two sources:
#   * artist garments with seams, plackets, collars and drape (ChamberSu1996 shirt and trousers; CC BY 4.0):
#     the body is posed and scaled to the garment, the cloth is skinned to it and brought back to the T-pose
#   * our own patterns (tubes and body-shell cuts with extra cloth) relaxed by a position-based cloth solver against the body
# Writes g/<name>_hi.npz: v t slot(0 cloth 1 second cloth 2 trim 3 button) loose. garments_low.py (Blender) reduces and unwraps
# them, garments_pack.py bakes the relief and binds them.
import sys, numpy as np
from scipy.spatial import cKDTree
from mhdata import *
F = sys.argv[1]; only = sys.argv[2:]; p = Pack(); b0 = p.b0; T0 = p.base; JN = {n: i for i, n in enumerate(p.names)}; J = p.arr(p.m['b0joints']).reshape(-1, 3).astype(float); jn = lambda n: J[JN[n]]
n0 = vnormals(b0, T0); W0 = np.zeros((len(b0), len(p.names))); np.add.at(W0, (np.arange(len(b0))[:, None], p.si), p.sw)
t2, P2, _ = loop_sub(T0, b0, b0); P2[:len(b0)] = b0; _A = coo_matrix((np.ones(len(t2) * 3), (t2.ravel(), t2[:, [1, 2, 0]].ravel())), (len(P2),) * 2).tocsr(); _d = np.asarray(_A.sum(1)).ravel()[:, None] + 1e-9
for _ in range(9): P2 = np.where(_d > .5, .4 * P2 + .6 * (_A @ P2) / _d, P2)  # clothes lie on the soft form, not on every bump
_k = (P2[:, 2] > .02) & (np.abs(P2[:, 0]) < .17) & (np.abs(P2[:, 1] - (p.arr(p.m['b0joints']).reshape(-1, 3)[p.names.index('upperarm_l')][1] - .15)) < .10)
for _ in range(60): P2 = np.where(_k[:, None], .4 * P2 + .6 * (_A @ P2) / _d, P2)  # a modest, even chest

N2 = vnormals(P2, t2); KD = cKDTree(P2); rng = np.random.default_rng(5)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def surf(x, k=4, axis=None):
    if axis is not None: r = x * [1, 0, 1] - [0, 0, axis]; l = np.linalg.norm(r, axis=1); return l - hullR(x, axis), r / (l[:, None] + 1e-9)
    d, j = KD.query(x, k=k, workers=4); w = 1 / (d + .002); w /= w.sum(1, keepdims=True); n = (N2[j] * w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; dist = (((x[:, None] - P2[j]) * n[:, None]).sum(2) * w).sum(1)
    return dist, n
def adj(t, n):
    e = np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]; A = csr_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)); A.data[:] = 1; return A, np.asarray(A.sum(1)).ravel()[:, None] + 1e-9
def compact(v, t, *a): u, i = np.unique(t, return_inverse=True); return [v[u], i.reshape(-1, 3)] + [x[u] for x in a]
def border(t):
    e = np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]; k = np.sort(e, 1); _, i, c = np.unique(k, axis=0, return_index=True, return_counts=True); return e[i[c == 1]]
def push(v, t, gap, it=3, k=.006, near=.05):
    """lift cloth off the body: its smooth part keeps at least gap (soft contact, no ridges), the folds and seams ride on top"""
    A, dg = adj(t, len(v)); ms = np.linalg.norm(v[t[:, 0]] - v[t[:, 1]], axis=1).mean(); ns = int(min(150, (.014 / ms) ** 2 * 3))
    def lp(x, m=ns):
        for _ in range(m): x = .5 * x + .5 * (A @ x) / dg
        return x
    for _ in range(it):
        d, n = surf(v, 6); n = lp(n, 12); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; dl = lp(d[:, None])[:, 0]; u = (dl - gap) / k; tgt = gap + k * np.where(u > 30, u, np.log1p(np.exp(np.clip(u, -40, 30)))); dv = (np.maximum(tgt + (d - dl), gap * .45) - d) * sm(near + .03, near, d); v = v + n * lp(np.maximum(dv, 0)[:, None], 4)
    return v
def hang(v, gap, y0):
    """below the waist a shirt spans the seat and the legs instead of following them"""
    cz = (P2[(np.abs(P2[:, 1] - yP) < .02) & (np.abs(P2[:, 0]) < .05)][:, 2]); cz = (cz.min() + cz.max()) / 2; r = v * [1, 0, 1] - [0, 0, cz]; l = np.linalg.norm(r, axis=1); need = np.maximum(hullR(v, cz) + gap - l, 0) * sm(y0 + .06, y0 - .05, v[:, 1]) * (np.abs(v[:, 0]) < .3); return v + r / (l[:, None] + 1e-9) * need[:, None]
_hull = {}
def hullR(x, cz):
    """radius of the convex outline of the body (hips, both legs) at the height and angle of each point"""
    from scipy.spatial import ConvexHull
    if cz not in _hull:
        ys = np.arange(.02, yS - .075, .015); th = np.linspace(-np.pi, np.pi, 129); G_ = []
        for y in ys:
            q = P2[(np.abs(P2[:, 1] - y) < .012) & (np.abs(P2[:, 0]) < .3)][:, [0, 2]] - [0, cz]; h = ConvexHull(q); d = np.c_[np.sin(th), np.cos(th)]; de = d @ h.equations[:, :2].T; G_.append(np.where(de > 1e-6, -h.equations[:, 2] / np.maximum(de, 1e-6), 9.).min(1))
        from scipy.ndimage import gaussian_filter; G_ = gaussian_filter(np.array(G_), (1.5, 1.2), mode=('nearest', 'wrap')); _hull[cz] = (ys, th, G_)
    from scipy.ndimage import map_coordinates
    ys, th, G_ = _hull[cz]; a = np.arctan2(x[:, 0], x[:, 2] - cz); return map_coordinates(G_, [(x[:, 1] - ys[0]) / .015, (a + np.pi) / (2 * np.pi) * 128], order=1, mode='nearest')
# ------------------------------------------------------------------ artist garments
def retarget(v, tg, s, arm=None):
    """tg: joint name -> position in garment units; bones run joint -> child; s = garment units per metre"""
    chain = [('pelvis', 'spine_01'), ('spine_01', 'spine_02'), ('spine_02', 'spine_03'), ('spine_03', 'neck_01'), ('clavicle_{}', 'upperarm_{}'), ('upperarm_{}', 'lowerarm_{}'), ('lowerarm_{}', 'hand_{}'), ('thigh_{}', 'calf_{}'), ('calf_{}', 'foot_{}')]
    M = {}
    for a, b in chain:
        for sd in ('l', 'r') if '{' in a else ('',):
            x, y = a.format(sd), b.format(sd)
            if x not in tg or y not in tg: continue
            u, w = jn(y) - jn(x), tg[y] - tg[x]; lu, lw = np.linalg.norm(u), np.linalg.norm(w); u, w = u / lu, w / lw; c = np.cross(u, w); d = u @ w; K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); R = np.eye(3) + K + K @ K / (1 + d)
            SM = s * np.eye(3) + (lw / lu - s) * np.outer(u, u); A = R @ SM; M[x] = (A, tg[x] - A @ jn(x))
    def bone(i):
        n = p.names[i]
        while n not in M: 
            par = p.m['bones']['parent'][JN[n]]
            if par < 0: return M.get('pelvis') or next(iter(M.values()))
            n = p.names[par]
        return M[n]
    B = [bone(i) for i in range(len(p.names))]; A = np.array([b[0] for b in B]); t = np.array([b[1] for b in B]); PB = np.einsum('nj,jab,nb->na', W0, A, b0) + W0 @ t; NB = vnormals(PB, T0)
    kd = cKDTree(PB); d, j = kd.query(v, k=10, workers=4); w = 1 / (d / s + .004) ** 2; w /= w.sum(1, keepdims=True); Wg = (W0[j] * w[..., None]).sum(1); return Wg, A, t
def back(v, Wg, A, t): MA = np.einsum('nj,jab->nab', Wg, A); return np.linalg.solve(MA, (v - Wg @ t)[..., None])[..., 0]
def zmid(v, x, y, r): q = v[(np.hypot(v[:, 0] - x, v[:, 1] - y) < r)]; return (q[:, 2].min() + q[:, 2].max()) / 2 if len(q) else 0
def smoothW(W, t, it): A, dg = adj(t, len(W)); 
def artist(name):
    f, ob, s, C = {'shirt': ('111eb353', None, 9260., dict(neck_01=(0, 13500), pelvis=(0, 9700), clavicle=(300, 13250), upperarm=(1531, 13028), lowerarm=(3280, 11960), hand=(5030, 10830), r=900)),
                   'trousers': ('836ccbe0', None, 74., dict(pelvis=(0, 95.5), spine_01=(0, 101), thigh=(7.2, 91.), calf=(12.2, 57), foot=(16.9, 27.5), r=9))}[name]
    z = np.load(f'{F}/srcc/{f}.npz'); v, t, o = z['v'].astype(float), z['t'], z['o']; v[:, 0] -= (v[:, 0].min() + v[:, 0].max()) / 2; r = C.pop('r'); tg = {}
    for k, (x, y) in C.items():
        if k in ('neck_01', 'pelvis', 'spine_01'): tg[k] = np.array([x, y, zmid(v, x, y, r * 1.5) if k != 'neck_01' else zmid(v, x, y - r, r)])
        else:
            for sd, sg in (('l', 1), ('r', -1)): tg[k + '_' + sd] = np.array([sg * x, y, zmid(v, sg * x, y, r)])
    if name != 'trousers':
        for i, k in enumerate(('spine_01', 'spine_02', 'spine_03')): a = (jn(k)[1] - jn('pelvis')[1]) / (jn('neck_01')[1] - jn('pelvis')[1]); tg[k] = tg['pelvis'] * (1 - a) + tg['neck_01'] * a; tg[k][2] = zmid(v, 0, tg[k][1], r) - (.0) * s
    dz = np.mean([zmid(P2 * [1, 1, 1], 0, jn(k)[1], .06) - jn(k)[2] for k in ('spine_02', 'spine_03')]) if name != 'trousers' else zmid(P2, 0, jn('pelvis')[1] - .02, .05) - jn('pelvis')[2]
    for k in tg:
        if k in ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01'): tg[k][2] -= dz * s
    slot = np.zeros(len(v), int)
    if name == 'shirt': slot[(o >= 3)] = np.where((o[o >= 3] % 2 == 1), 3, 4)
    if name == 'trousers': slot[o == 0] = 3; slot[o == 1] = 4
    k = (slot[t] < 4).all(1); v, t, slot = compact(v, t[k], slot); Wg, A, tr = retarget(v, tg, s); Ad, dg = adj(t, len(v))
    for _ in range(25): Wg = .5 * Wg + .5 * (Ad @ Wg) / dg
    bt = slot == 3
    if bt.any():  # buttons move rigidly with the cloth under them
        nc, lab = connected_components(Ad); kdc = cKDTree(v[~bt]); Wc = Wg[~bt]
        for l in np.unique(lab[bt]): m = lab == l; Wg[m] = Wc[kdc.query(v[m].mean(0))[1]]
    q = back(v, Wg, A, tr); return q, t, slot
def roomy(v, g, legs=False):
    """slice by slice (height), stretch the garment in depth and width until the body fits inside"""
    ys = np.arange(v[:, 1].min(), v[:, 1].max() + .02, .02); arm = np.abs(v[:, 0]) > xS + .02; F_ = []
    for y in ys:
        r = []
        for ax, lim in ((2, .11), (0, 9.)):
            a = v[(np.abs(v[:, 1] - y) < .02) & (np.abs(v[:, 0]) < (lim if ax == 2 else xS - .005))]; b = P2[(np.abs(P2[:, 1] - y) < .02) & (np.abs(P2[:, 0]) < (lim if ax == 2 else xS - .005))]
            if len(a) < 8 or len(b) < 8 or (ax == 0 and y > yS - .11): r += [np.nan, np.nan]; continue
            a0, a1, b0_, b1 = a[:, ax].min(), a[:, ax].max(), b[:, ax].min() - g, b[:, ax].max() + g; n0_, n1 = min(a0, b0_), max(a1, b1); k = (n1 - n0_) / (a1 - a0); k = np.clip(k, .9, 1.5); r += [k, (n0_ + n1) / 2 - (a0 + a1) / 2 * k]
        F_.append(r)
    F_ = np.array(F_); out = v.copy()
    for c, ax in ((0, 2), (2, 0)):
        for q in (0, 1):
            col = F_[:, c + q]; ok = ~np.isnan(col); col = np.interp(ys, ys[ok], col[ok]) if ok.any() else np.full(len(ys), 1. - q); col = np.convolve(np.pad(col, 3, 'edge'), np.ones(7) / 7, 'valid'); F_[:, c + q] = col
        k, o = np.interp(v[:, 1], ys, F_[:, c]), np.interp(v[:, 1], ys, F_[:, c + 1]); w = 1 - sm(xS - .02, xS + .10, np.abs(v[:, 0])) if ax == 0 else 1 - sm(xS + .02, xS + .2, np.abs(v[:, 0])); out[:, ax] = v[:, ax] * (1 - w) + (v[:, ax] * k + o) * w
    return out
def cut(v, t, slot, keep): f = keep[t].all(1); return compact(v, t[f], slot)
def snap(v, t, f, it=4, band=.02):
    """pull the ragged cut border onto the iso-line f(x) = 0"""
    b = np.unique(border(t)); b = b[np.abs(f(v[b])) < band]
    for _ in range(it):
        x = v[b]; h = 1e-4; f0 = f(x); g = np.stack([(f(x + h * e) - f0) / h for e in np.eye(3)], 1); v[b] -= g * (f0 / ((g ** 2).sum(1) + 1e-9))[:, None] * .9
    e = border(t); e = e[np.isin(e, b).all(1)]; Ab = csr_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v),) * 2); db = np.asarray(Ab.sum(1)).ravel()[:, None]
    for _ in range(40): v = np.where(db > 1.5, .5 * v + .5 * (Ab @ v) / (db + 1e-9), v)
    A, dg = adj(t, len(v)); ring = np.unique(np.concatenate([A[i].indices for i in b])) if len(b) else b; ring = np.setdiff1d(ring, b)
    for _ in range(8): v[ring] = (A[ring] @ v) / dg[ring]
    return v
def hem(v, t, slot, w=.012, th=.0028):
    """fold every open border under: gives the cloth its thickness at cuffs, hems and necklines"""
    e = border(t); n = vnormals(v, t); u = np.unique(e); A, dg = adj(t, len(v)); inn = (A[u] @ v) / dg[u] - v[u]; inn /= np.linalg.norm(inn, axis=1, keepdims=True) + 1e-9; m = -np.ones(len(v), int); m[u] = np.arange(len(u)); a = v[u] - n[u] * th; b = v[u] - n[u] * th * 1.3 + inn * w; k = len(v)
    q = []
    for x, y in e: q += [(y, x, k + m[x]), (y, k + m[x], k + m[y]), (k + m[y], k + m[x], k + len(u) + m[x]), (k + m[y], k + len(u) + m[x], k + len(u) + m[y])]
    return np.r_[v, a, b], np.r_[t, q], np.r_[slot, slot[u], slot[u]]
# ------------------------------------------------------------------ our own patterns and the cloth solver
def solve(v, t, rest, pin, gap, steps=160, g=.35, bend=.25, it=14, drop=.012, axis=None):
    n = len(v); e = np.unique(np.sort(np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]], 1), axis=0); k = np.sort(np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]], 1); op = np.r_[t[:, 2], t[:, 0], t[:, 1]]; o = np.lexsort((k[:, 1], k[:, 0])); k, op = k[o], op[o]; s = (k[1:] == k[:-1]).all(1); be = np.c_[op[:-1][s], op[1:][s]]
    E = np.r_[e, be]; L = np.r_[rest(e), rest(be)]; K = np.r_[np.ones(len(e)), np.full(len(be), bend)]; free = 1. - pin; wa, wb = free[E[:, 0]], free[E[:, 1]]; ws = wa + wb + 1e-9; cnt = np.bincount(E.ravel(), np.repeat(K, 2), n)[:, None] + .5; y0 = v[:, 1] - drop; x = v.copy(); q = v.copy(); Cn = csr_matrix((np.r_[np.ones(len(E)), -np.ones(len(E))], (np.r_[E[:, 0], E[:, 1]], np.r_[np.arange(len(E)), np.arange(len(E))])), (n, len(E)))
    for st in range(steps):
        vel = (x - q) * .94; q = x.copy(); x = x + (vel + [0, -g * .011 ** 2 * 9.8, 0]) * free[:, None]; x[:, 1] = np.maximum(x[:, 1], y0)
        for _ in range(it):
            d = x[E[:, 0]] - x[E[:, 1]]; l = np.linalg.norm(d, axis=1) + 1e-9; c = (l - L) / l * K; c = np.where(c < 0, c * .35, c); x = x - (Cn @ (d * c[:, None])) * free[:, None] / cnt * .8
        if st % 2 == 0: sd, nn = surf(x, axis=axis); x = x + nn * np.maximum(gap - sd, 0)[:, None] * free[:, None]
    return x
elen = lambda v: (lambda e: np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1))
yP, yN, yS = jn('pelvis')[1], jn('neck_01')[1], jn('upperarm_l')[1]; xS = jn('upperarm_l')[0]; yK = jn('calf_l')[1]; yA = jn('foot_l')[1]; xE = jn('lowerarm_l')[0]
C7 = P2[(np.abs(P2[:, 0]) < .01) & (np.abs(P2[:, 1] - yN) < .01)]; zB, zF = C7[:, 2].min(), C7[:, 2].max()
def shell(f, extra=1.12, gap=.006, steps=70, tent=110, pre=None, pins=None, g=.35, sub=2, seed=.0012, along=np.array([0, 1., 0])):
    """cut the region f(x) < 0 out of the (subdivided) body surface, let it span the hollows, add cloth and relax it"""
    x0 = b0; k = (f(x0) < .03)[T0].all(1) & (x0[T0][:, :, 1] > .3).all(1); v, t, w = compact(x0, T0[k], x0)
    for _ in range(sub): t, v, w = loop_sub(t, v, v)
    kk = f(v) < .004; v, t = compact(v, t[kk[t].all(1)])[:2]; nc, lab = connected_components(adj(t, len(v))[0]); big = lab == np.bincount(lab).argmax(); v, t = compact(v, t[big[t].all(1)])[:2]; v = snap(v, t, f); n = vnormals(v, t); rest0 = v.copy(); v = v + n * gap; A, dg = adj(t, len(v)); bd = np.zeros(len(v), bool); bd[np.unique(border(t))] = True
    for _ in range(tent): v = np.where(bd[:, None], v, .5 * v + .5 * (A @ v) / dg); d, nn = surf(v); v = v + nn * np.maximum(gap * .4 - d, 0)[:, None]
    base = v.copy(); v = v + vnormals(v, t) * (rng.normal(0, seed, len(v)))[:, None]
    if pre is not None: v = v + vnormals(v, t) * pre(v)[:, None]
    L = lambda e: np.linalg.norm(base[e[:, 0]] - base[e[:, 1]], axis=1) * (1 + (extra - 1) * (1 - np.abs(((base[e[:, 0]] - base[e[:, 1]]) @ along) / (np.linalg.norm(base[e[:, 0]] - base[e[:, 1]], axis=1) + 1e-9)) ** 1.5)); pin = pins(v) if pins else np.zeros(len(v)); return solve(v, t, L, np.maximum(pin, 0), gap * .5, steps, g), t
def tube(ytop, ybot, na, nr, wide, flare, gather=0., gap=.008, steps=120, g=1., pleats=0, amp=0.):
    """a waisted skirt: grid tube, extra cloth below the waistband, relaxed over the hips and legs"""
    a = np.linspace(0, 2 * np.pi, na, endpoint=False); u = np.linspace(0, 1, nr); ring = P2[np.abs(P2[:, 1] - ytop) < .012]; ring = ring[np.abs(ring[:, 0]) < .22]; cz = (ring[:, 2].min() + ring[:, 2].max()) / 2; ang = np.arctan2(ring[:, 0], ring[:, 2] - cz) % (2 * np.pi); rad = np.hypot(ring[:, 0], ring[:, 2] - cz); o = np.argsort(ang); R0 = np.interp(a, np.r_[ang[o] - 2 * np.pi, ang[o], ang[o] + 2 * np.pi], np.tile(rad[o], 3)); R0 = np.array([np.mean([R0[(i + k) % na] for k in range(-4, 5)]) for i in range(na)]) + gap
    hip = max(R0.max(), .5 * np.ptp(P2[(np.abs(P2[:, 1] - (yP - .08)) < .03) & (np.abs(P2[:, 0]) < .3)][:, 0])) + .012; V = np.zeros((nr, na, 3))
    for i, s in enumerate(u): d = s * (ytop - ybot); k = sm(0, .16, d); R = R0 * (1 - k) + (hip * np.array([1.0] * na) * wide + flare * s) * k; R = R * (1 + amp * k * np.sign(np.sin(a * pleats)) * np.abs(np.sin(a * pleats)) ** .5 if pleats else 1); z = (.78 + .22 * (1 - k)) if not pleats else (.84 + .16 * (1 - k)); V[i] = np.c_[np.sin(a) * R, np.full(na, ytop - d), cz + np.cos(a) * R * z]
    v = V.reshape(-1, 3); q = [(i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j) for i in range(nr - 1) for j in range(na)]; q = np.array(q); t = np.r_[q[:, [0, 3, 2]], q[:, [0, 2, 1]]]
    d_, n_ = surf(v, axis=cz); v = v + n_ * np.maximum(gap - d_, 0)[:, None]; r0 = v.copy(); ex = lambda e: np.linalg.norm(r0[e[:, 0]] - r0[e[:, 1]], axis=1) * (1 + gather * sm(0, .1, ytop - r0[e[:, 0], 1]) * (np.abs(r0[e[:, 0], 1] - r0[e[:, 1], 1]) < .012)); pin = (np.arange(len(v)) < 2 * na).astype(float); th = np.arctan2(v[:, 0], v[:, 2] - cz); v = v + np.c_[np.sin(th), 0 * th, np.cos(th)] * (.004 * np.sin(th * 9 + 1.3) + .003 * np.sin(th * 14 + v[:, 1] * 6) + rng.normal(0, .001, len(v)))[:, None] * (1 - pin)[:, None]
    x = solve(v, t, ex, pin, gap, steps, g, .3, 16, axis=cz); A, dg = adj(t, len(x))
    for _ in range(4): x = np.where(pin[:, None] > 0, x, .6 * x + .4 * (A @ x) / dg)
    return x, t
# ------------------------------------------------------------------ the wardrobe
neck = lambda front, back=.012, w=.0: (lambda x: x[:, 1] - (yN + back - (front + back) * np.clip((x[:, 2] - zB) / (zF - zB), -.2, 1.5)) - np.maximum(0, np.abs(x[:, 0]) - .078 - w) * 2.2)
def diag(x): return (x[:, 1] - (yS - .135)) - (x[:, 0] + .155) * .76  # 0 on the line from the right armpit to the left side of the neck
loose_hem = lambda v, y0, y1: 1 - sm(y1, y0, v[:, 1])
def save(name, v, t, slot, loose, tri, flat=0): np.savez(f'{F}/g/{name}_hi.npz', v=v, t=t, slot=slot, loose=loose, tri=tri); print(name, len(v), len(t), 'slots', np.unique(slot).tolist(), v.min(0).round(2), v.max(0).round(2), flush=True)
def do(name, fn):
    if not only or name in only: fn()
_c = {}
def art(n):
    if n not in _c: _c[n] = artist(n)
    return [a.copy() for a in _c[n]]
nk = jn('neck_01')
def seam_y(x): return nk[1] - .042 + .052 * sm(.10, -.03, x[:, 2] - nk[2])  # the neck seam: low at the throat, high at the nape
def lay(v, k):
    """the artist's collar reached the jaw: folded down to a low one that lies on the shoulders"""
    h = v[:, 1] - seam_y(v); r = np.hypot(v[:, 0], v[:, 2] - nk[2]); w = sm(.135, .115, r) * (h > 0); v = v.copy(); v[:, 1] -= h * (1 - k) * w; return v
def g_shirt(name, sleeve, tuck, tri):
    v, t, s = art('shirt'); v = lay(roomy(v, .008), .42); waist = yP + .055; g = lambda v: .009 + (.007 * sm(waist + .10, waist - .02, v[:, 1]) if not tuck else 0) - .002 * sm(xS, xS + .1, np.abs(v[:, 0])) - .003 * sm(yN - .02, yN + .01, v[:, 1])
    if sleeve: L = xS + sleeve; v, t, s = cut(v, t, s, (np.abs(v[:, 0]) < L)); f = lambda x: np.abs(x[:, 0]) - L; v = snap(v, t, f)
    if tuck: f = lambda x: (waist - .03) - x[:, 1]; v, t, s = cut(v, t, s, (f(v) < 0) | (np.abs(v[:, 0]) > .3)); v = snap(v, t, f); k = sm(waist + .10, waist, v[:, 1]) * (np.abs(v[:, 0]) < .3); d, n = surf(v); v = v - n * (np.maximum(d - .007, 0) * k * .9)[:, None]
    cl = s != 3; v2 = push(v, t, g(v)); v2 = hang(v2, .012, yP + .05) if not tuck else v2; dv = v2 - v; kd = cKDTree(v[cl]); b = ~cl; dv[b] = dv[cl][kd.query(v[b])[1]]; v = v + dv
    if sleeve: nb = len(v); v, t, s = hem(v, t, s) if False else (v, t, s)
    save(name, v, t, s, np.zeros(len(v)) if tuck else .45 * loose_hem(v, yP + .10, yP - .10) * (np.abs(v[:, 0]) < .3), tri)
do('shirtL', lambda: g_shirt('shirtL', 0, False, 6200)); do('shirtS', lambda: g_shirt('shirtS', .215, False, 4600)); do('shirtT', lambda: g_shirt('shirtT', .215, True, 4200)); do('shirtLT', lambda: g_shirt('shirtLT', 0, True, 5600))
# the front of the artist's T-shirt stood out like a bow: it is brought back, then hemmed level
def g_polo():
    # a round-neck T-shirt of our own cut: the tank's method with short sleeves, worn loose
    f = lambda x: np.maximum.reduce([neck(.046, .010, -.016)(x), np.abs(x[:, 0]) - xS - .165, np.where(np.abs(x[:, 0]) < .24, (yP - .095) - x[:, 1], -1.)])
    v, t = shell(f, 1.04, .006, 60, 160); e = border(t); from scipy.sparse.csgraph import connected_components
    lab = connected_components(csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2), False)[1][e[:, 0]]
    for c_ in np.unique(lab):  # the body mesh has a small gap at each armpit
        q = e[lab == c_]
        if len(q) < 60: t = np.r_[t, np.c_[q[:, 1], q[:, 0], np.full(len(q), len(v))]]; v = np.r_[v, v[q[:, 0]].mean(0)[None]]
    A, dg = adj(t, len(v)); bd = np.zeros(len(v), bool); bd[np.unique(border(t))] = True; sl = sm(xS - .01, xS + .09, np.abs(v[:, 0]))
    lap = lambda v, n: v if n == 0 else lap(np.where(bd[:, None], v, .5 * v + .5 * (A @ v) / dg), n - 1); v = lap(v, 60)
    # it falls from chest and shoulder blades to the hips instead of following the waist
    cz = (P2[(np.abs(P2[:, 1] - yP) < .02) & (np.abs(P2[:, 0]) < .05)][:, 2]); cz = (cz.min() + cz.max()) / 2; r = v * [1, 0, 1] - [0, 0, cz]; l = np.linalg.norm(r, axis=1) + 1e-9; y1, y0 = yS - .15, yP - .06; at = lambda y: hullR(np.c_[v[:, 0], np.full(len(v), y), v[:, 2]], cz); a = np.clip((v[:, 1] - y0) / (y1 - y0), 0, 1)
    th = np.arctan2(v[:, 0], v[:, 2] - cz); w = sm(yS - .07, yS - .19, v[:, 1]) * (1 - sl); fold = .0045 * np.sin(th * 9 + 2.2 * np.sin(th * 2 + 1) + v[:, 1] * 3) * sm(yP + .26, yP - .06, v[:, 1]) + .003 * np.sin((v[:, 1] * 1.0 + np.abs(v[:, 0]) * 1.6) * 62 + np.sign(v[:, 0]) + 2 * np.sin(v[:, 1] * 13)) * sm(yP + .02, yP + .2, v[:, 1]) * sm(.05, .13, np.abs(v[:, 0]))
    tgt = np.maximum(hullR(v, cz) + .012, .3 * hullR(v, cz) + .7 * (at(y0) * (1 - a) + at(y1) * a) + .012) + fold; v = v + r / l[:, None] * (np.maximum(tgt - l, 0) * w)[:, None]
    n = vnormals(v, t); v = v + n * (sl * (.007 + .0028 * np.sin(np.abs(v[:, 0]) * 95 + v[:, 1] * 40) + .004 * (n[:, 1] < 0)))[:, None]; bd[:] = False; v = lap(v, 10); v = push(v, t, .0065 + .004 * sl)
    # the front hangs from the fullest part of the chest in one broad sheet: running maximum, then mean, of the hull over the height
    r = v * [1, 0, 1] - [0, 0, cz]; l = np.linalg.norm(r, axis=1) + 1e-9; H9 = np.array([at(v[:, 1] + q) for q in np.linspace(-.10, .14, 13)]); m_ = np.mean([H9[i:i + 7].max(0) for i in range(7)], 0) + .010; k = sm(yS - .02, yS - .09, v[:, 1]) * sm(yS - .36, yS - .27, v[:, 1]) * sm(.0, .05, v[:, 2] - cz) * sm(.185, .15, np.abs(v[:, 0])); v = v + r / l[:, None] * ((m_ - l) * k)[:, None]
    v = push(lap(v, 12), t, np.full(len(v), .005)); v = snap(v, t, f)
    v, t, s = hem(v, t, np.zeros(len(v), int), .006, .002); save('polo', v, t, s, .55 * loose_hem(v, yP + .12, yP - .09) * (np.abs(v[:, 0]) < .3), 3600)
do('polo', g_polo)
def g_trousers(name, y, tri):
    v, t, s = art('trousers'); v = roomy(v, .005)
    if y: f = lambda x: y - x[:, 1]; v, t, s = cut(v, t, s, f(v) < 0); v = snap(v, t, f)
    v = push(v, t, np.full(len(v), .0055)); save(name, v, t, s, np.zeros(len(v)), tri)
do('trousers', lambda: g_trousers('trousers', 0, 4600)); do('shorts', lambda: g_trousers('shorts', yK + .035, 2600))
def g_tank():
    fn = neck(.072, .012, -.006); arm = lambda x: .080 - np.hypot(np.abs(x[:, 0]) - xS - .012, (x[:, 1] - yS + .012) * .82); f = lambda x: np.maximum.reduce([fn(x), arm(x), np.abs(x[:, 0]) - .2, (yP - .035) - x[:, 1]]); v, t = shell(f, 1.03, .0045, 50, 140); v, t, s = hem(v, t, np.zeros(len(v), int), .006, .002); save('tank', v, t, s, .3 * loose_hem(v, yP + .06, yP - .04), 2800)
do('tank', g_tank)
def g_tube(name, tri, *a, **k): x, t = tube(*a, **k); y0, y1 = a[0], a[1]; save(name, x, t, np.zeros(len(x), int), sm(y0 - .16, y1, x[:, 1]) ** 1.2 * k.get('lo', 1.) if False else (1 - sm(y1, y0 - .14, x[:, 1])), tri)
do('sarong', lambda: g_tube('sarong', 3400, yP + .075, yA + .03, 220, 90, 1.02, .0, gather=.05)); do('skirt', lambda: g_tube('skirt', 3600, yP + .08, yK - .06, 288, 56, 1.06, .055, pleats=24, amp=.035, steps=70, g=.6)); do('gown', lambda: g_tube('gown', 4200, yP + .10, yA + .10, 260, 92, 1.08, .085, gather=.16))
def g_robe():
    f = lambda x: np.maximum.reduce([diag(x), np.where(x[:, 0] > 0, x[:, 0] - (xE - .02), -1.), -x[:, 0] - .2, np.where(np.abs(x[:, 0]) < .24, (yP - .035) - x[:, 1], -1.)]); pl = lambda x: (.0055 * np.sin(diag(x) / .0105 + 1.2 * np.sin(x[:, 1] * 9)) + .003 * np.sin(diag(x) / .0047 + x[:, 0] * 14)) * sm(-.42, -.02, diag(x)); v, t = shell(f, 1.10, .011, 45, 160, pre=pl, g=.2, along=np.array([.79, .61, 0])); v = snap(v, t, f, band=.03); v, t, s = hem(v, t, np.zeros(len(v), int), .008); save('robe', v, t, s, .25 * loose_hem(v, yP + .07, yP - .04), 5200)
do('robe', g_robe)
def g_sabai():
    top = lambda x: x[:, 1] - (yS - .070 - .02 * np.clip(np.abs(x[:, 0]) / .12 - 1, 0, 1)); f = lambda x: np.maximum.reduce([top(x), (yP + .0) - x[:, 1], np.abs(x[:, 0]) - .21]); v, t = shell(f, 1.03, .005, 40, 140); v = snap(v, t, f, band=.03); v, t, s = hem(v, t, np.zeros(len(v), int) + 1, .005); band = lambda x: np.maximum.reduce([np.abs(diag(x) + .055) - .062, np.abs(x[:, 0]) - .19, (yP + .10) - x[:, 1]]); pl = lambda x: .0042 * np.sin(diag(x) / .0052); w, q = shell(band, 1.02, .013, 20, 160, pre=pl, g=.1, sub=3); w = snap(w, q, band, band=.03); w, q, r = hem(w, q, np.zeros(len(w), int), .004)
    # the free end hangs down the back from the left shoulder
    nx, ny = 17, 60; X0 = .088; i = np.argmin(np.abs(P2[:, 0] - X0) + 3 * np.abs(P2[:, 2] - (zB + .02)) + np.abs(P2[:, 1] - yN) * .5); u, r_ = np.meshgrid(np.linspace(-.055, .055, nx), np.linspace(0, 1, ny)); y = yN - .005 - r_ * .62; g_ = np.stack([X0 + u + .004 * np.sin(u / .0045), y, np.full_like(u, zB - .10)], 2).reshape(-1, 3)
    d = KD.query(g_)[0]; zs = np.array([P2[(np.abs(P2[:, 0] - a[0]) < .02) & (np.abs(P2[:, 1] - a[1]) < .02)][:, 2].min() if ((np.abs(P2[:, 0] - a[0]) < .02) & (np.abs(P2[:, 1] - a[1]) < .02)).any() else zB for a in g_]); g_[:, 2] = np.minimum.accumulate((zs - .016).reshape(ny, nx), 0).reshape(-1); g_[:, 2] += .0045 * np.sin(u.ravel() / .0052); T = np.array([(a * nx + b, a * nx + b + 1, (a + 1) * nx + b + 1, (a + 1) * nx + b) for a in range(ny - 1) for b in range(nx - 1)]); T = np.r_[T[:, [0, 1, 2]], T[:, [0, 2, 3]]]
    V = np.r_[v, w, g_]; TT = np.r_[t, q + len(v), T + len(v) + len(w)]; A_, d_ = adj(TT, len(V)); ms_ = np.linalg.norm(V[TT[:, 0]] - V[TT[:, 1]], axis=1).mean()
    for _ in range(int(min(200, (.009 / ms_) ** 2 * 4))): V = .5 * V + .5 * (A_ @ V) / d_  # silk falls in soft pleats, not in crumples
    nb = len(v) + len(w); V[:nb] = push(V[:nb], TT[(TT < nb).all(1)], np.r_[.005 + .006 * sm(yS - .26, yS - .18, v[:, 1]), np.full(len(w), .016)]); fr = np.ones(len(V)); fr[np.unique(border(TT))] = 0; fr = (fr * sm(yP + .12, yP + .22, V[:, 1]))[:, None]
    for _ in range(int(min(900, (.018 / ms_) ** 2 * 4))): V += fr * .5 * ((A_ @ V) / d_ - V)
    n_ = vnormals(V, TT); H_ = V.copy(); nv_ = len(v); irr = lambda a: .5 * np.sin(a * .43 + 1) + .3 * np.sin(a * .19)  # uneven pleats laid by hand, only in the baked relief
    a_ = diag(V[nv_:nb]) / .0046; H_[nv_:nb] += n_[nv_:nb] * (.0017 * np.sin(a_ + irr(a_)))[:, None]; a_ = V[:nv_, 1] / .0075 + V[:nv_, 0] * 9; H_[:nv_] += n_[:nv_] * (.0009 * np.sin(a_ + irr(a_)))[:, None]; a_ = u.ravel() / .0046; H_[nb:] += n_[nb:] * (.0017 * np.sin(a_ + irr(a_)))[:, None]
    save('sabai', H_, TT, np.r_[s, r, np.zeros(len(g_), int)], np.r_[np.zeros(len(v) + len(w)), sm(.08, .5, r_.ravel())], 6000)
    # three regular sheets instead of a reduced mesh: straight hems stay straight on every body
    def cast(o, d, tv):  # outermost hit of every ray on the triangles tv
        a, e1, e2 = tv[:, 0], tv[:, 1] - tv[:, 0], tv[:, 2] - tv[:, 0]; out = np.full(len(o), np.nan)
        for k in range(len(o)):
            h = np.cross(d[k], e2); de = (e1 * h).sum(1); de = np.where(np.abs(de) < 1e-12, 1e-12, de); s_ = o[k] - a; u_ = (s_ * h).sum(1) / de; q_ = np.cross(s_, e1); v_ = (q_ @ d[k]) / de; l = (e2 * q_).sum(1) / de; m = (u_ > -1e-4) & (v_ > -1e-4) & (u_ + v_ < 1.0002) & (l > .02)
            if m.any(): out[k] = l[m].max()
        return out
    def sheet(o, d, tv, na, nb_, uv0, uv1, over=None):
        r = cast(o, d, tv); r = r if over is None else np.where(np.isfinite(r), np.fmax(r, cast(o, d, over) + .0045), r); r = r.reshape(nb_, na); x_ = np.arange(na * 3)
        for row in r: ok = np.isfinite(np.tile(row, 3)); row[:] = np.interp(x_, x_[ok], np.tile(row, 3)[ok])[na:2 * na] if ok.any() else np.nan
        ok = np.isfinite(r[:, 0]); r = np.stack([np.interp(np.arange(nb_), np.where(ok)[0], r[ok, c_]) for c_ in range(na)], 1)
        for _ in range(7 if over is None else 1): r = (np.roll(r, 1, 1) + 2 * r + np.roll(r, -1, 1)) / 4; r[1:-1] = (r[:-2] + 2 * r[1:-1] + r[2:]) / 4  # the tube lies flat over the bust
        pt = (o + d * r.reshape(-1)[:, None]).reshape(nb_, na, 3)
        fold = lambda e, i_: e - d.reshape(nb_, na, 3)[i_ and -1] * .0035 + (pt[-2] - pt[-1] if i_ else pt[1] - pt[0]) * .35
        pt = np.concatenate([fold(pt[0], 0)[None], pt, fold(pt[-1], 1)[None]]); nb2 = nb_ + 2; pt = np.concatenate([pt, pt[:, :1]], 1); na2 = na + 1
        uu, vv_ = np.meshgrid(np.linspace(uv0[0], uv1[0], na2), np.r_[0, np.linspace(.03, .97, nb_), 1] * (uv1[1] - uv0[1]) + uv0[1]); a_, b_ = np.meshgrid(np.arange(na), np.arange(nb2 - 1)); k = (b_ * na2 + a_).ravel(); T_ = np.r_[np.c_[k, k + 1, k + na2 + 1], np.c_[k, k + na2 + 1, k + na2]]
        P_ = pt.reshape(-1, 3); fn = np.cross(P_[T_[:, 1]] - P_[T_[:, 0]], P_[T_[:, 2]] - P_[T_[:, 0]]); dd = (P_[T_].mean(1) - P_.mean(0)); T_ = T_ if (fn * dd).sum() > 0 else T_[:, ::-1]; W_ = np.arange(len(P_)); W_[(W_ + 1) % na2 == 0] -= na
        return P_, W_[T_], np.c_[uu.ravel(), vv_.ravel()][T_]
    nv = len(v); cz_ = zB + .10; tv0, tv1 = V[TT[(TT < nv).all(1)]], V[TT[((TT >= nv) & (TT < nb)).all(1)]]; parts = []
    na, nr = 72, 13; th = np.arange(na) / na * 2 * np.pi; dr = np.stack([np.sin(th), 0 * th, np.cos(th)], 1); x0 = np.abs(cast(np.tile([0, yS - .095, cz_], (na, 1)), dr, tv0)); x0 = np.nan_to_num(x0, nan=.15) * np.abs(np.sin(th)); yt = yS - .075 - .028 * np.clip(x0 / .12 - 1, 0, 1); tt = np.linspace(0, 1, nr)[:, None]; Y = yP + .022 + tt * (yt - yP - .022)
    parts.append(sheet(np.stack([0 * Y, Y, 0 * Y + cz_], 2).reshape(-1, 3), np.tile(dr, (nr, 1)), tv0, na, nr, (.005, .005), (.995, .47)))
    na, nr = 112, 9; th = np.arange(na) / na * 2 * np.pi; dr = np.cos(th)[:, None] * np.array([1, .76, 0]) / np.hypot(1, .76) + np.sin(th)[:, None] * np.array([0, 0, 1]); c_ = np.repeat(np.linspace(-.0605, .0605, nr) - .055, na); parts.append(sheet(np.stack([0 * c_, yS - .135 + .155 * .76 + c_, 0 * c_ + cz_], 1), np.tile(dr, (nr, 1)), tv1, na, nr, (.005, .48), (.995, .78), tv0))
    G_ = V[nb:].reshape(ny, nx, 3)[::2, ::2]; ny_, nx_ = G_.shape[:2]; a_, b_ = np.meshgrid(np.arange(nx_ - 1), np.arange(ny_ - 1)); k = (b_ * nx_ + a_).ravel(); T_ = np.r_[np.c_[k, k + 1, k + nx_ + 1], np.c_[k, k + nx_ + 1, k + nx_]]; uu, vv_ = np.meshgrid(np.linspace(.79, .995, nx_), np.linspace(.005, .995, ny_)); P_ = G_.reshape(-1, 3); fn = np.cross(P_[T_[:, 1]] - P_[T_[:, 0]], P_[T_[:, 2]] - P_[T_[:, 0]]); T_ = T_ if fn[:, 2].sum() < 0 else T_[:, ::-1]; parts.append((P_, T_, np.c_[vv_.ravel(), uu.ravel()][T_]))
    of = np.cumsum([0] + [len(q_[0]) for q_ in parts]); Vl = np.concatenate([q_[0] for q_ in parts]); Tl = np.concatenate([q_[1] + o_ for q_, o_ in zip(parts, of)]); np.savez(F + '/g/sabai_low.npz', v=Vl, t=Tl, uv=np.concatenate([q_[2] for q_ in parts]), slot=np.full(len(Tl), -1)); print('LOW sabai', len(Vl), len(Tl))
do('sabai', g_sabai)
