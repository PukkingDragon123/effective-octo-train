# kongKoi, step 2 (system python): the CC0 child body re-proportioned into a one-legged forest thing -> <work>/kk/high.npz
#   arms and fingers drawn out, one leg grown into the middle of a tapering pelvis, starved ribs, huge night eyes, a sucking tube for a mouth
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
import scipy.sparse as sp, scipy.sparse.linalg as spl
D = W + '/kk'; g = np.load(D + '/kongKoi_gen.npz', allow_pickle=True); MB = [str(b) for b in g['bones']]; BH = {b: g['bhead'][i].astype(float) for i, b in enumerate(MB)}; BT = {b: g['btail'][i].astype(float) for i, b in enumerate(MB)}
V3 = lambda *a: np.array(a, float); norm = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12); co = g['co'].astype(float); V = g['hco'].astype(float); F = tri(g['hF'].astype(np.int64)); n = len(V)
d, i = cKDTree(co).query(V, k=5, workers=2); w = 1 / (d ** 2 + 1e-9); w /= w.sum(1, keepdims=True); B = sp.csr_matrix((w.ravel(), (np.repeat(np.arange(n), 5), i.ravel())), (n, len(co))); A = adj(F, n)
# ------------------------------------------------------------------ my bones <- MakeHuman's
fing = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'pinky'}
def mine(b):
    s = b[-1] if b[-2:] in ('.L', '.R') else ''; k = b[:-2] if s else b
    if s == 'L' and (k.startswith(('upperleg', 'lowerleg', 'foot', 'toe', 'pelvis'))): return 'pelvis'
    if k in ('root', 'pelvis'): return 'pelvis'
    if k in ('spine05', 'spine04'): return 'spine1'
    if k == 'spine03': return 'spine2'
    if k in ('spine02', 'spine01', 'breast'): return 'chest'
    if k.startswith('neck'): return 'neck'
    if k == 'clavicle': return 'clav' + s
    if k in ('shoulder01', 'upperarm01', 'upperarm02'): return 'upperarm' + s
    if k == 'lowerarm01': return 'forearm' + s
    if k == 'lowerarm02': return 'wrist' + s
    if k == 'wrist' or k.startswith('metacarpal'): return 'hand' + s
    if k.startswith('finger'): return fing[int(k[6])] + k[8] + s
    if k.startswith('upperleg'): return 'thigh'
    if k.startswith('lowerleg'): return 'shin'
    if k == 'foot': return 'foot'
    if k.startswith('toe'): return 'toes'
    return 'head'
NB = ['pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head', 'thigh', 'shin', 'foot', 'toes'] + [a + s for s in 'RL' for a in ['clav', 'upperarm', 'forearm', 'wrist', 'hand'] + [fing[k] + str(j) for k in range(1, 6) for j in (1, 2, 3)]]; ix = {b: k for k, b in enumerate(NB)}
Wm = np.zeros((len(co), len(NB)))
for k, b in enumerate(MB): Wm[:, ix[mine(b)]] += g['W'][:, k]
Wm /= np.maximum(Wm.sum(1, keepdims=True), 1e-6); WL = np.zeros(len(co))
for k, b in enumerate(MB):
    if b.endswith('.L') and b.startswith(('upperleg', 'lowerleg', 'foot', 'toe')): WL += g['W'][:, k]
HWt = B @ Wm; HL = B @ WL; msk = {k: np.clip(B @ g['g_' + k].astype(float), 0, 1) for k in ('lips', 'fingernails', 'toenails', 'ears', 'scalp', 'nipple', 'genitals')}; wt = lambda *b: HWt[:, [ix[q] for q in b]].sum(1)
# ------------------------------------------------------------------ face, in the source's own space
fu = lambda k: B @ g['fu_' + k].astype(float); V = V + fu('mouthPucker') * 1.1 + fu('mouthFunnel') * .5 + (fu('noseSneerLeft') + fu('noseSneerRight')) * .9 + (fu('eyeWideLeft') + fu('eyeWideRight')) * 1.0 + fu('browInnerUp') * .5 + (fu('cheekSquintLeft') + fu('cheekSquintRight')) * .25
hd = wt('head', 'neck'); V = smooth(A, V, 25, .5, np.clip(msk['nipple'] * 2, 0, 1)); N = vnormals(V, F); gs = lambda p, c, s: np.exp(-((((p - np.array(c)) / np.array(s)) ** 2).sum(1))); sx = lambda p: np.c_[np.abs(p[:, 0]), p[:, 1:]]
P = sx(V); sg = np.sign(V[:, :1]) * [1, 0, 0] + [0, 1, 1]
off = np.zeros_like(V)
off[:, 1] += .010 * gs(P, (0, .115, 1.075), (.040, .05, .030)) * hd - .0075 * gs(P, (0, .130, 1.103), (.013, .02, .014)) - .004 * gs(P, (0, .125, 1.165), (.06, .05, .03))       # snout forward, nose flat, forehead back
off += N * (.0065 * gs(P, (.021, .115, 1.152), (.022, .03, .0065)) - .0085 * gs(P, (.043, .085, 1.080), (.012, .035, .020)) - .006 * gs(P, (.058, .06, 1.140), (.02, .03, .022)) + .005 * gs(P, (.046, .09, 1.107), (.012, .03, .007)))[:, None]      # brow ridge, sunken cheeks, temples, cheekbones
V = V + off; P = sx(V); E0 = np.array([.0253, .0977, 1.1289]); EC = np.array([.0310, .0990, 1.1300]); q = P - E0; r = np.linalg.norm(q * [1, .8, 1], axis=1); k = 1 - sstep(.016, .046, r); fr = sstep(.05, .08, V[:, 1]); scl = 1 + .56 * k * fr; P2 = E0 + q * scl[:, None] + (EC - E0) * (k * fr)[:, None]; V = np.where((hd > .3)[:, None], P2 * sg, V)
e = msk['ears']; ec = np.array([.071, .035, 1.108]); P = sx(V); q = (P - ec) * np.array([1.5, 1.4, 1.55]) + ec + [.006, -.010, .008]; rg = 1 - .10 * sstep(.2, .8, fbm(P, 90, 2, seed=3) + .3); V = (P * (1 - e[:, None]) + (ec + (q - ec) * rg[:, None]) * e[:, None]) * sg
# the sucking tube
M0 = np.array([0, .122, 1.068]); ax = norm(V3(0, .93, -.36)); L = .066; up = np.cross(V3(1, 0, 0), ax); q = V - M0; al = q @ ax; rx, ry = q[:, 0], q @ up; r = np.hypot(rx, ry * 1.05); face = (hd > .3) & (V[:, 1] > .055); mc = V - np.array([0, .088, 1.066]); bag = (hd > .3) & (np.linalg.norm(mc * [1, 1, 1.2], axis=1) < .036) & ((vnormals(V, F) * mc).sum(1) < 0); bag &= al < -.0015
f = np.where(r < .0085, 1, np.clip(1 - (r - .0085) / .0300, 0, 1) ** 3.0) * sstep(-.050, -.015, al); f = np.where(face, f, 0); f = smooth(A, f, 3); taper_ = 1 - .12 * sstep(.25, .6, f) + .62 * sstep(.62, .95, f); V = M0 + np.outer(rx * taper_, V3(1, 0, 0)) + np.outer(ry * taper_, up) + np.outer(al, ax) + np.outer(f * L, ax) + np.outer(-(f ** 2) * .016, V3(0, 0, 1)); tube = f
# ------------------------------------------------------------------ starved body
N = vnormals(V, F); P = sx(V); tor = wt('chest', 'spine2', 'spine1', 'pelvis', 'clavR', 'clavL'); a = np.arctan2(P[:, 0], P[:, 1] - .015); h = np.zeros(n)     # a: 0 front .. pi back
rn = fbm(V, 22, 3, seed=31)
for i in range(9): zc = .962 - .0215 * i - (.052 + .004 * i) * sstep(2.9, .5, a) ** 1.3 + .0025 * rn; h += (.0034 - .00012 * i) * np.exp(-((V[:, 2] - zc) / .0062) ** 2) * sstep(.30 + .05 * i, .75 + .06 * i, a) * sstep(3.0, 2.7, a) * (.75 + .6 * np.clip(rn + .3, 0, 1))
arch = .905 - .125 * sstep(.05, 1.25, a); h += .0045 * np.exp(-((V[:, 2] - arch) / .010) ** 2) * sstep(1.7, 1.2, a) - .0075 * sstep(arch + .004, arch - .022, V[:, 2]) * sstep(.735, .775, V[:, 2]) * sstep(1.9, 1.2, a) - .003 * np.exp(-(P[:, 0] / .012) ** 2) * sstep(.90, .93, V[:, 2]) * sstep(.5, .2, a)
h *= sstep(.35, .8, wt('chest', 'spine2', 'spine1')); back = sstep(-.005, -.030, V[:, 1])
zz = np.arange(.62, 1.05, .0245); h += (.0062 * np.exp(-(P[:, 0] / .0085) ** 2) * np.exp(-((V[:, None, 2] - zz) / .0070) ** 2).sum(1) + .002 * np.exp(-(P[:, 0] / .010) ** 2) - .0045 * np.exp(-((P[:, 0] - .022) / .012) ** 2)) * back * tor
def ridge(a_, b_, amp, wd): d, t = seg(P, a_, b_); return amp * np.exp(-(d / wd) ** 2)
h += ridge((.034, -.052, .925), (.098, -.028, .962), .0075, .0085) + ridge((.036, -.056, .920), (.052, -.050, .845), .0060, .008) + ridge((.016, .045, .972), (.085, .030, .990), .0070, .0065) - ridge((.030, .050, .990), (.075, .035, 1.005), .0080, .010) - ridge((.035, .045, .952), (.075, .035, .962), .0040, .010)
h += (.036 * gs(V, (0, .085, .705), (.075, .07, .052)) - .008 * gs(P, (.045, .075, .775), (.04, .05, .018))) * tor; h += ridge((.030, .065, .640), (.092, .010, .672), .0065, .010) * tor
h += .006 * np.exp(-((V[:, 2] - .10 * 0 - 1.005) / .012) ** 2) * 0; V = V + N * h[:, None]
for m_, S_ in ((1, 'R'), (-1, 'L')):
    Q = V * [m_, 1, 1]; N_ = vnormals(V, F) * [m_, 1, 1]
    for c0, c1, am, wd in (((.150, .000, .915), (.225, .015, .825), .0035, .010), ((.145, .025, .905), (.236, .030, .812), -.0025, .007), ((.236, .012, .812), (.316, .118, .735), .0032, .0055), ((.250, .040, .795), (.325, .140, .728), .0028, .005), ((.243, .025, .800), (.318, .130, .733), -.0022, .005)): d, t = seg(Q, c0, c1); V = V + N_ * [m_, 1, 1] * (am * np.exp(-(d / (wd * 2.4)) ** 4) * np.cos(np.clip(d / wd, 0, 3)) * np.sin(np.pi * np.clip(t, .02, .98)) ** .5 * wt('upperarm' + S_, 'forearm' + S_, 'wrist' + S_))[:, None]
Q = V; Nn = vnormals(V, F); lg = wt('thigh', 'shin')
for c0, c1, am, wd in (((.085, .050, .56), (.104, .060, .37), .0045, .016), ((.060, .045, .55), (.088, .052, .38), .0035, .013), ((.105, .040, .315), (.130, .025, .10), .0045, .006), ((.110, -.030, .29), (.137, -.030, .07), .0045, .008), ((.105, -.035, .40), (.100, -.045, .345), .004, .007)): d, t = seg(Q, c0, c1); V = V + Nn * (am * np.exp(-(d / wd) ** 2) * np.sin(np.pi * np.clip(t, .03, .97)) ** .5 * lg)[:, None]
# neck cords, throat hollow
N = vnormals(V, F); P = sx(V); h = ridge((.045, .02, 1.085), (.012, .040, .985), .0050, .0065) - gs(P, (0, .05, .990), (.012, .02, .012)) * .008 - ridge((.052, .015, 1.05), (.045, .025, 1.00), .004, .009); V = V + N * (h * wt('neck', 'chest', 'head', 'clavR', 'clavL'))[:, None]
# ------------------------------------------------------------------ new proportions: every bone gets a new place, length and girth
OLD = {}; J = lambda b: BH[b]
OLD.update(pelvis=(J('root') * [0, 1, 1], J('spine05')), spine1=(J('spine05'), J('spine03')), spine2=(J('spine03'), J('spine02')), chest=(J('spine02'), J('neck01')), neck=(J('neck01'), J('head')), head=(J('head'), BT['head']), thigh=(J('upperleg01.R'), J('lowerleg01.R')), shin=(J('lowerleg01.R'), J('foot.R')), foot=(J('foot.R'), V3(.137, .103, .020)), toes=(V3(.137, .103, .020), V3(.140, .140, .016)))
for s in 'RL':
    x = '.' + s; OLD.update({'clav' + s: (J('clavicle' + x), J('upperarm01' + x)), 'upperarm' + s: (J('upperarm01' + x), J('lowerarm01' + x)), 'forearm' + s: (J('lowerarm01' + x), J('lowerarm02' + x)), 'wrist' + s: (J('lowerarm02' + x), J('wrist' + x)), 'hand' + s: (J('wrist' + x), BT['metacarpal3' + x])})
    for k in range(1, 6):
        for j in (1, 2, 3): OLD[fing[k] + str(j) + s] = (J(f'finger{k}-{j}{x}'), BT[f'finger{k}-{j}{x}'])
NEW = {}; NEW['pelvis'] = (V3(0, -.005, .600), V3(0, .005, .640)); NEW['spine1'] = (NEW['pelvis'][1], V3(0, -.018, .722)); NEW['spine2'] = (NEW['spine1'][1], V3(0, -.024, .772)); NEW['chest'] = (NEW['spine2'][1], V3(0, .012, .985)); NEW['neck'] = (NEW['chest'][1], V3(0, .052, 1.052)); NEW['head'] = (NEW['neck'][1], NEW['neck'][1] + (OLD['head'][1] - OLD['head'][0]) * 1.17)
NEW['thigh'] = (V3(.004, .008, .590), V3(.006, .050, .330)); NEW['shin'] = (NEW['thigh'][1], V3(.004, -.006, .078)); NEW['foot'] = (NEW['shin'][1], V3(.006, .125, .026)); NEW['toes'] = (NEW['foot'][1], V3(.010, .200, .018))
PAR = {}
for s in 'RL':
    m = 1 if s == 'R' else -1; x0 = NEW['chest'][0] + (OLD['clav' + s][0] - OLD['chest'][0]) * [.90, 1, .92]; prev = x0
    for b, k in (('clav', 1.06), ('upperarm', 1.62), ('forearm', 2.05), ('wrist', 1.75), ('hand', 1.45)): d_ = OLD[b + s][1] - OLD[b + s][0]; NEW[b + s] = (prev, prev + d_ * k); prev = prev + d_ * k
    hs, hn = OLD['hand' + s][0], NEW['hand' + s][0]
    for k in range(1, 6):
        p0 = hn + (OLD[fing[k] + '1' + s][0] - hs) * 1.45
        for j, kk in ((1, 1.95 if k > 1 else 1.7), (2, 2.0), (3, 1.75)): d_ = OLD[f'{fing[k]}{j}{s}'][1] - OLD[f'{fing[k]}{j}{s}'][0]; NEW[f'{fing[k]}{j}{s}'] = (p0, p0 + d_ * kk); p0 = p0 + d_ * kk
RAD = dict(pelvis=(1.02, 1.0), spine1=(.96, .96), spine2=(.94, .98), chest=(.98, 1.04), neck=(1.0, .82), head=(1.17, 1.17), thigh=(1.08, 1.12), shin=(1.16, 1.12), foot=(1.42, 1.40), toes=(1.42, 1.42), clav=(1.05, 1.05), upperarm=(1.12, .84), forearm=(1.16, .92), wrist=(1.06, .92), hand=(1.22, 1.20))
def rot(a, b):
    a, b = norm(a), norm(b); c = np.cross(a, b); d_ = a @ b; K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); return np.eye(3) + K + K @ K / (1 + d_ + 1e-9)
def stretch(P_, WW):
    out = np.zeros_like(P_)
    for b, k in ix.items():
        m = WW[:, k] > 1e-4
        if not m.any(): continue
        (h0, t0), (h1, t1) = OLD[b], NEW[b]; d0, d1 = t0 - h0, t1 - h1; l0, l1 = np.linalg.norm(d0), np.linalg.norm(d1); u0 = d0 / l0; R = np.eye(3) if b in ('head',) else rot(d0, d1); q_ = P_[m] - h0; t = q_ @ u0; perp = q_ - t[:, None] * u0; rj, rm = RAD.get(b, RAD.get(b[:-1], (1.22, 1.02))); s_ = np.clip(t / l0, 0, 1); rr = rj + (rm - rj) * np.sin(np.pi * s_) ** .8; out[m] += WW[m, k:k + 1] * (h1 + ((t * l1 / l0)[:, None] * u0 + perp * rr[:, None]) @ R.T)
    return out
left = (HL > .22) & (wt('pelvis') > .3); HWs = smooth(A, HWt, 6); HWs /= HWs.sum(1, keepdims=True); V1 = stretch(V, HWs)
# no left leg: the hip simply closes over
idx = np.nonzero(left)[0]; mp = -np.ones(n, int); mp[idx] = np.arange(len(idx)); Lp = sp.identity(n, format='csr') - A; L2 = Lp.tocsr()[idx]; free = L2[:, idx]; rhs = -L2[:, np.nonzero(~left)[0]] @ V1[~left]; V1[idx] = spl.splu(free.tocsc()).solve(rhs)
mk = np.clip(smooth(A, left.astype(float), 14, .8) * 1.6, 0, 1); mk = np.maximum(mk, np.clip(gs(V1, (0, .02, .575), (.13, .12, .055)) * 1.4 - .15, 0, 1) * wt('pelvis', 'thigh')); mk = np.maximum(mk, np.clip(msk['genitals'] * 2, 0, 1)); nn_ = vnormals(V1, F); V1 = V1 + nn_ * ((.036 * gs(V1, (-.035, .015, .590), (.05, .08, .030)) - .016 * gs(V1, (-.070, .025, .500), (.035, .07, .045))) * wt('pelvis', 'thigh'))[:, None]; V1 = smooth(A, V1, 260, .8, mk); V = V1; print('stretched', V.min(0), V.max(0))
# nails into claws
N = vnormals(V, F)
for s in 'RL':
    for k in range(1, 6):
        b = f'{fing[k]}3{s}'; h1, t1 = NEW[b]; u = norm(t1 - h1); m = (msk['fingernails'] > .35) & (HWt[:, ix[b]] > .3); 
        if m.sum() < 8: continue
        t = (V[m] - h1) @ u; t = (t - t.min()) / (np.ptp(t) + 1e-9); nn = norm(N[m].mean(0)); c = V[m].mean(0); lat = (V[m] - c) - np.outer((V[m] - c) @ u, u) - np.outer((V[m] - c) @ nn, nn); V[m] = V[m] + np.outer(t ** 1.6 * .021, u) - np.outer(t ** 3 * .008, nn) - lat * (.75 * t ** 2)[:, None] + nn * .0012
m = msk['toenails'] > .35; V[m] += N[m] * .0012 + V3(0, .006, -.002) * sstep(.0, 1, (V[m][:, 1:2] - V[m][:, 1].min()) / np.ptp(V[m][:, 1]))
# ------------------------------------------------------------------ finer mesh where the eye lands
F = F[~(bag[F].any(1))]; bag = None
c = V[F].mean(1); hdm = HWt[F].mean(1)[:, ix['head']] > .6; fm = hdm & (c[:, 1] > .085); hh = HWt[F].mean(1); hands = sum(hh[:, k] for b, k in ix.items() if b[:-1] == 'hand' or b[:-2] in fing.values()) > .5
att = np.concatenate([HWt, np.stack([msk['lips'], msk['fingernails'], msk['toenails'], msk['ears'], msk['scalp'], tube], 1)], 1); V, F, at = subdiv(V, F, (att,), True, fm | hands)[:3]; at = at[0] if isinstance(at, (list, tuple)) else at
c = V[F].mean(1); T_ = at[:, -1]; V, F, at = subdiv(V, F, (at,), True, (T_[F].mean(1) > .10))[:3]; at = at[0] if isinstance(at, (list, tuple)) else at; n = len(V); A = adj(F, n); N = vnormals(V, F); HWt = at[:, :len(NB)]; lips, fnail, tnail, ears, scalp, tube = at[:, len(NB):].T; print('high', n, len(F))
wt = lambda *b: HWt[:, [ix[q] for q in b]].sum(1)
def to_new(p, b='head'): (h0, t0), (h1, t1) = OLD[b], NEW[b]; return h1 + (np.asarray(p, float) - h0) * 1.17
EC2 = to_new(EC); ER = .0150 * 1.56 * 1.17; M1, axn = to_new(M0), ax; print('eye', EC2, ER, 'mouth', M1)
# ------------------------------------------------------------------ skin: creases, folds, sores
P = sx(V); h = np.zeros(n); f1, f2, f3 = fbm(V, 18, 4, seed=1), fbm(V, 60, 4, seed=2), fbm(V, 190, 3, seed=3); nail_ = np.clip(np.maximum(fnail, tnail) * 1.5, 0, 1); h += (.0016 * f2 + .0009 * f3 * (1 - .5 * scalp)) * (1 - nail_) + .0020 * f1 * (1 - wt('head'))
q = P - EC2; r = np.linalg.norm(q[:, [0, 2]], axis=1); fr = sstep(.08, .12, V[:, 1]) * wt('head') * (1 - tube); h += .0013 * np.sin(r * 1050 + 5 * f1) * sstep(.026, .032, r) * sstep(.052, .036, r) * fr * (.6 + .8 * sstep(.2, -.3, q[:, 2] / (r + 1e-6)))       # rings round the eyes
wl = np.exp(-((V[:, 2] - to_new((0, 0, 1.172))[2]) / .026) ** 2) * sstep(.055, .03, P[:, 0]) * fr; h += .0016 * np.sin(V[:, 2] * 760 + 3.0 * np.cos(P[:, 0] * 50) + 4 * f1) * wl      # brow furrows
q = V - M1; al = q @ axn; th = np.arctan2(q[:, 0], q @ up); st = sstep(.02, .20, tube) * sstep(1.02, .90, tube); h += (.0011 * np.sin(al * 1500 + 5 * f1 + 1.6 * np.sin(3 * th)) - .0008) * st  + .0012 * np.cos(11 * th + 6 * f1 + 2) * sstep(.0, .06, tube) * sstep(.45, .1, tube)       # gullet rings, puckered lip, folds running into the cheeks
# knuckles, elbows, knee, ankle, wrists: skin gathered across the joint
def rings(b, at_t, wd, amp, fq):
    (h1, t1) = NEW[b]; u = norm(t1 - h1); l = np.linalg.norm(t1 - h1); t = (V - h1) @ u - at_t * l; dd = np.linalg.norm(V - h1 - np.outer(np.clip((V - h1) @ u, 0, l), u), axis=1); return amp * np.sin(t * fq + 3.5 * f1 + 1.5 * f2) * np.exp(-(t / wd) ** 2) * (dd < .09)
for s in 'RL':
    h += rings('forearm' + s, 0, .024, .0014, 620) * wt('forearm' + s, 'upperarm' + s) + rings('hand' + s, 0, .012, .0009, 900) * wt('hand' + s, 'wrist' + s)
    for k in fing.values():
        for j in (1, 2, 3): b = f'{k}{j}{s}'; prev = f'{k}{j - 1}{s}' if j > 1 else 'hand' + s; h += rings(b, 0, .0065, .0010, 1700) * wt(b, prev) + (.0016 * np.exp(-(((V - NEW[b][0]) ** 2).sum(1)) / .0075 ** 2)) * wt(b, prev)
    # tendons over the back of the hand
    for k in ('index', 'middle', 'ring', 'pinky'): d_, t = seg(V, NEW['hand' + s][0] + (NEW[k + '1' + s][0] - NEW['hand' + s][0]) * .15, NEW[k + '1' + s][0]); h += .0032 * np.exp(-((d_ - .008) / .0055) ** 2) * np.clip(N[:, 2] * 1.5 + .1, 0, 1) * wt('hand' + s)
h += rings('shin', 0, .035, .0020, 480) * wt('shin', 'thigh') + rings('foot', 0, .022, .0014, 620) * wt('foot', 'shin'); sore = sstep(.34, .46, fbm(V, 26, 3, seed=9) + .12 * fbm(V, 90, 2, seed=8)) * (1 - wt('head')) * (1 - nail_); h -= .0011 * sore; veins = np.exp(-(fbm(V, 15, 3, seed=14) / .030) ** 2) * wt('upperarmR', 'upperarmL', 'forearmR', 'forearmL', 'wristR', 'wristL', 'shin', 'foot', 'handR', 'handL'); h += .0011 * smooth(A, veins, 2)
V = V + N * h[:, None]
tip = tube > .93; c0 = V[(tube > .90) & (tube < .955)]; TC = c0.mean(0); rt = np.percentile(np.linalg.norm((c0 - TC) - np.outer((c0 - TC) @ ax, ax), axis=1), 60); A = adj(F, n); V[tip] = TC - ax * .010 + (V[tip] - TC) * .30; print('tube end', TC, 'radius', rt)
nu, nw = 90, 260; s_ = np.linspace(0, 1, nu)[:, None]; w_ = np.linspace(0, 2 * np.pi, nw, endpoint=False)[None]; pr = np.array([(0, .92, -.012), (.15, 1.02, -.004), (.28, 1.22, .003), (.40, 1.38, .0070), (.50, 1.36, .0115), (.60, 1.14, .0126), (.70, .90, .0088), (.80, .70, .000), (.90, .52, -.012), (1, .40, -.030)]); r_ = spline(s_, pr[:, [0, 1]]) * rt; z_ = spline(s_, pr[:, [0, 2]]); lipz = np.exp(-((s_ - .47) / .17) ** 2); fo = np.cos(13 * w_ + .9 * np.sin(3 * w_) + .6 * np.sin(5 * w_ + 1)); r_ = r_ * (1 + .035 * np.sin(2 * w_ + .7) + .03 * np.sin(5 * w_)) + lipz * (.0007 * fo - .0012 * sstep(.55, 1., fo) + .0006 * fbm(np.stack([np.cos(w_) * np.ones_like(s_), np.sin(w_) * np.ones_like(s_), s_ * np.ones_like(w_) * 2], -1).reshape(-1, 3), 3, 3, seed=5).reshape(nu, nw)) + .0007 * np.sin(z_ * 1500) * (s_ > .6); z_ = z_ + .0009 * fo * lipz + .0008 * np.sin(3 * w_ + 1); rt_ = np.cross(ax, up); p = TC + (r_ * np.cos(w_))[..., None] * up + (r_ * np.sin(w_))[..., None] * rt_ + (z_ * np.ones_like(w_))[..., None] * ax; p = p.reshape(-1, 3); I, J_ = np.meshgrid(np.arange(nu - 1), np.arange(nw), indexing='ij'); I, J_ = I.ravel(), J_.ravel(); q0, q1, q2, q3 = I * nw + J_, I * nw + (J_ + 1) % nw, (I + 1) * nw + (J_ + 1) % nw, (I + 1) * nw + J_; fs = np.concatenate([np.stack([q0, q1, q2], 1), np.stack([q0, q2, q3], 1)]); fs = fs if ((vnormals(p, fs)[nw * 42:nw * 43]) @ ax).mean() > 0 else fs[:, ::-1]; ns = len(p); st_ = np.repeat(s_[:, 0], nw)
# rasping teeth, hooked inwards
tv, tf, to = [], [], 0
for k in range(11):
    a_ = 2 * np.pi * (k + .3 * np.sin(k * 7)) / 11; e1 = np.cos(a_) * up + np.sin(a_) * rt_; e2 = -np.sin(a_) * up + np.cos(a_) * rt_; b0 = TC + e1 * rt * 1.02 + ax * .0085; l_ = rt * (.62 + .2 * np.sin(k * 5)); q_ = np.linspace(0, 1, 8)[:, None]; c_ = b0 - e1 * l_ * q_ + ax * .0035 * np.sin(q_ * 2.2) - ax * .003 * q_ ** 2; g_ = rt * .145 * (1 - q_) ** .8; v_ = np.concatenate([c_ + g_ * (np.cos(t_) * e2 + np.sin(t_) * ax * .7) for t_ in np.linspace(0, 2 * np.pi, 9)[:-1]]).reshape(8, 8, 3); I, J_ = np.meshgrid(np.arange(7), np.arange(8), indexing='ij'); f4 = np.stack([J_ * 8 + I, ((J_ + 1) % 8) * 8 + I, ((J_ + 1) % 8) * 8 + I + 1, J_ * 8 + I + 1], -1).reshape(-1, 4); f3 = tri(f4); vv = v_.reshape(-1, 3); cc_ = vv.mean(0); f3 = f3 if ((vnormals(vv, f3)) * (vv - np.repeat(c_[None], 8, 0).reshape(-1, 3))).sum() > 0 else f3[:, ::-1]; tv.append(vv); tf.append(f3 + to); to += len(vv)
tv, tf = np.concatenate(tv), np.concatenate(tf)
print('height', V.min(0), V.max(0)); JO = {b: np.stack(NEW[b]) for b in NB}
np.savez(D + '/high.npz', V=V.astype(np.float32), F=F.astype(np.int32), names=np.array(NB), W=HWt.astype(np.float32), lips=lips, nail=np.clip(np.maximum(fnail, tnail), 0, 1), ears=ears, scalp=scalp, tube=tube, sore=sore, veins=veins, cav=h, sV=p.astype(np.float32), sF=fs, sS=st_, tV=tv, tF=tf, tipc=TC, tipr=rt, eye=EC2, er=ER, mouth=M1, axis=axn, up=up, **{'j_' + b: JO[b] for b in NB})
