# sueaSaming, step 3 (system python): skin weights, fur cards, eyes -> <work>/tg/rig.npz for beast_rig.py
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
from PIL import Image
import sueaSaming_clips as C
D = W + '/tg'; SC = C.SC; L = np.load(D + '/low.npz'); b = np.load(D + '/body.npz'); rng = np.random.RandomState(7)
J = {f: b['J_' + f] for f in 'imrpt'}; BONES = C.bones(J, b['eyec']); NAMES = [x[0] for x in BONES]; HB = {x[0]: (np.array(x[2]) / SC, np.array(x[3]) / SC) for x in BONES}
v = np.concatenate([L['A_v'], L['B_v']]); g = np.concatenate([L['A_g'], L['B_g']]); f = np.concatenate([L['A_f'], L['B_f'] + len(L['A_v'])]); n = np.concatenate([L['A_n'], L['B_n']]); uv = np.concatenate([L['A_uv'], L['B_uv']]); mat = np.r_[np.zeros(len(L['A_f']), int), np.ones(len(L['B_f']), int)]
# ---- weights on the welded surface, then copied to the split vertices
key = np.round(v / 1e-5).astype(np.int64); q, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); wv, wf, wg = v[first], inv[f], g[first]; x, y, z = wv.T; ax = np.abs(x)
S1 = {'pelvis': .15, 'spine1': .15, 'spine2': .16, 'chest': .16, 'neck1': .11, 'neck2': .11, 'head': .12, 'jaw': .05, 'tongue': .02, 'scapula': .075, 'upperarm': .075, 'forearm': .05, 'hand': .035, 'thigh': .10, 'shin': .055, 'meta': .04, 'toe': .04, 'rib': .07, 'ear': .03}
R = {}
for nm in NAMES:
    if nm in ('root', 'faceAnchor', 'eyeL', 'eyeR'): continue
    k = nm[:-1] if nm[-1] in 'LR' and nm[:-1] in S1 else nm; r = S1.get(k, .03 if nm.startswith('tail') else .014); a, c = HB[nm]; R[nm] = [(a, c, r)]
R['head'].append((np.array([0, 1.0, 1.13]), np.array([0, 1.12, 1.12]), .12))
SKN = list(R)
def fix(Dm, names):
    i = {n_: k for k, n_ in enumerate(names)}; big = 60.
    for s, S_ in ((1, 'R'), (-1, 'L')):
        other = sstep(.012, -.012, x * s)[:, None]
        for n_ in names:
            if n_[-1] == S_ and n_ not in ('jaw',): Dm[:, i[n_]] += big * other[:, 0] * (0 if n_[:-1] in ('rib',) and False else 1)
        # the front limb takes no skin behind the armpit, the hind limb none in front of the flank fold, and neither above its joint
        for n_ in ('upperarm', 'forearm'): Dm[:, i[n_ + S_]] += big * np.maximum(sstep(.44, .36, y) * sstep(.55, .66, z), sstep(.07, .035, ax) * sstep(.5, .62, z)) + 6 * sstep(.86, .98, z)
        for n_ in ('thigh', 'shin'): Dm[:, i[n_ + S_]] += big * sstep(-.36, -.24, y) * sstep(.62, .72, z) + 5 * sstep(.98, 1.05, z)
        Dm[:, i['scapula' + S_]] += big * np.maximum(sstep(.42, .34, y), sstep(.80, .88, y)) + 5 * sstep(.72, .62, z); Dm[:, i['rib' + S_]] += big * np.maximum(sstep(.42, .50, y), sstep(-.22, -.30, y)) + 3 * sstep(.09, .05, ax)
        for n_ in ('hand', 'i1', 'i2', 'm1', 'm2', 'r1', 'r2', 'p1', 'p2', 't1', 't2'): Dm[:, i[n_ + S_]] += big * sstep(.18, .24, z)
        Dm[:, i['toe' + S_]] += big * sstep(.10, .14, z)
        Dm[:, i['ear' + S_]] += big * np.maximum(sstep(1.17, 1.13, z), sstep(.085, .06, ax)); e_ = (z > 1.175) & (ax > .09) & (y > .93); Dm[e_, i['ear' + S_]] *= .25
    for n_ in names:
        if n_ in ('head', 'neck2'): Dm[:, i[n_]] += big * sstep(.75, .62, y)
        if n_.startswith('tail'): Dm[:, i[n_]] += big * sstep(-.70, -.62, y) + big * ((z < .62) & (y > -1.0)); 
    # one leg does not feel the other limb pair
    Dm[:, [i[k] for k in names if k.startswith(('thigh', 'shin', 'meta', 'toe'))]] += big * (y > .0)[:, None]; Dm[:, [i[k] for k in names if k[:-1] in ('upperarm', 'forearm', 'hand', 'scapula') or (len(k) == 3 and k[0] in 'imrpt')]] += big * (y < .0)[:, None]
    for k in ('jaw', 'tongue'): Dm[:, i[k]] = 1e3
    return Dm
A = adj(wf, len(wv)); SKN, w = skin(wv, wf, R, 14, 4.5, 60, fix); ix = {k: i for i, k in enumerate(SKN)}
# the jaw follows its own mask (same rule as the texture step), blended through the cheeks
import re
tj = np.load(D + '/jaw.npz'); jw = tj['j'][cKDTree(tj['p']).query(wv)[1]]; jw = smooth(A, jw, 3); skinp = np.isin(wg, ['head', 'body', 'handL', 'handR']); jw = np.where(skinp, jw, 0); w = w * (1 - jw[:, None]); w[:, ix['jaw']] += jw
fl = np.exp(-(((ax - .10) / .07) ** 2 + ((y + .36) / .10) ** 2 + ((z - .66) / .12) ** 2)); w = smooth(A, w, 26, .6, np.clip(1.6 * fl, 0, 1)); w = trim(w)      # the flank fold slides instead of tearing when the hip opens
def rigid(m, bone): w[m] = 0; w[m, ix[bone]] = 1
for gg in np.unique(wg):
    m = wg == gg
    if gg.startswith('fclaw'): rigid(m, gg[6] + '2' + gg[5])
    elif gg == 'claw':
        for s, S_ in ((1, 'R'), (-1, 'L')): rigid(m & (x * s > 0), 'toe' + S_)
    elif gg == 'tongue': k = sstep(1.06, 1.13, y); w[m] = 0; w[m, ix['tongue']] = k[m]; w[m, ix['jaw']] = 1 - k[m]
    elif gg == 'tooth':
        import scipy.sparse.csgraph as cg
        sub = np.nonzero(m)[0]; lab = cg.connected_components(A[sub][:, sub], directed=False)[1]
        for l in np.unique(lab): idx = sub[lab == l]; w[idx] = 0; w[idx, ix['jaw' if wv[idx, 2].mean() < np.interp(wv[idx, 1].mean(), [1.10, 1.24], [.955, .945]) else 'head']] = 1
W_ = w[inv]
print('weights', W_.shape, 'max infl', int((W_ > 0).sum(1).max()))
tooth = (g[f] == 'tooth').all(1); mat = np.where(tooth, 2, mat)

# ---- fur cards, coloured by the coat underneath
from PIL import Image
hv, hf = b['V'], b['F']; sel = (hv[:, 1] > -5); N = vnormals(hv, hf); X_, Y_, Z_ = hv.T; AX = np.abs(X_); lowm = lambda *a: np.clip(np.sum(a, 0), 0, 1); G = lambda c, r: np.exp(-(((np.stack([AX, Y_, Z_], 1) - c) / r) ** 2).sum(1))
mask_mouth = sstep(1.10, 1.13, Y_)
reg = {  # density mask, count, length, width, direction field
    'ruff': (np.clip(G([.125, .93, .99], [.06, .06, .11]) + G([.05, .97, .90], [.07, .06, .05]), 0, 1) * (Y_ < 1.02) * (Y_ > .80), 520, (.05, .11), .025, lambda p: np.array([0, -.8, -.75])),
    'chin': (G([.0, 1.15, .82], [.05, .06, .03]) * sstep(0, -.5, N[:, 2]), 60, (.03, .065), .015, lambda p: np.array([0, -.45, -1.])),
    'belly': (np.exp(-(X_ / .05) ** 2) * sstep(-.3, -.8, N[:, 2]) * sstep(-.42, -.36, Y_) * sstep(.42, .36, Y_), 330, (.035, .080), .021, lambda p: np.array([0, -.55, -1.])),
    'chest': (np.exp(-(AX / .09) ** 2) * sstep(.1, .5, N[:, 1] - N[:, 2]) * sstep(.52, .60, Y_) * sstep(.95, .85, Y_) * (Z_ > .58), 420, (.030, .062), .021, lambda p: np.array([0, -.2, -1.])),
    'elbow': (G([.16, .47, .60], [.05, .035, .13]) * sstep(.1, -.4, N[:, 1]), 90, (.035, .08), .018, lambda p: np.array([0, -.6, -1.])),
    'thigh': (G([.14, -.72, .66], [.06, .07, .16]) * sstep(0, -.5, N[:, 1]), 100, (.035, .08), .019, lambda p: np.array([0, -.5, -1.])),
    'crest': (np.exp(-(X_ / .035) ** 2) * sstep(.4, .8, N[:, 2]) * sstep(.28, .40, Y_) * sstep(.98, .9, Y_), 150, (.035, .080), .018, lambda p: np.array([0, -1., .10])),
    'tail': ((Y_ < -.80) * (Z_ > .28) * 1. * sstep(-.78, -.95, Y_), 230, (.03, .065), .017, lambda p: np.stack([np.zeros(len(p)), -np.ones(len(p)) * np.where(p[:, 1] < -1.3, .9, .6), np.where(p[:, 1] < -1.32, -.1, -.8)], 1)),
    'tip': (sstep(-1.38, -1.44, Y_), 70, (.05, .11), .020, lambda p: np.array([0, -1., -.12])),
    'ear': ((AX > .10) * (Z_ > 1.16) * (Z_ < 1.24) * (Y_ > .97) * sstep(.2, .6, N[:, 1]) * sstep(.19, .12, AX), 50, (.03, .055), .013, lambda p: np.array([0, .5, 1.])),
    'wrist': (np.zeros(len(hv)), 0, (.02, .03), .02, None),
    'coat': (sstep(.30, .36, Z_) * (Y_ < .95) * (Y_ > .30) * (1 - .9 * sstep(.4, .9, N[:, 2]) * (Y_ < .5)), 1700, (.017, .034), .017, lambda p: mix(np.tile([0, -1., -.45], (len(p), 1)), np.tile([0, -.2, -1.], (len(p), 1)), sstep(.74, .58, p[:, 2])))}
S_ = np.load(D + '/surf.npz'); kd = cKDTree(S_['p']); CV, CF, CU, CN, CC, CP, CL = [], [], [], [], [], [], []; o = 0; nl = 0
def add(P, Nn, L_, Wd, d, **kw):
    global o, nl
    vv, ff, uu, rr = cards(P, Nn, d, L_, Wd, rng=rng, cells=[.3, .25, .25, .2], **kw); col = S_['c'][kd.query(P, k=5)[1]].mean(1); jit = rng.uniform(.75, 1.25, len(P))[:, None]; CV.append(vv); CF.append(ff + o); CU.append(uu); CN.append(Nn[rr] * .8 + [0, 0, .25]); CC.append(np.clip(col * jit * 1.75, 0, 1)[rr]); CP.append(P[rr]); CL.append(rr + nl); nl += len(P); o += len(vv)
for k, (d, cnt, le, wd, dr) in reg.items():
    if not cnt: continue
    P, fi, bb = scatter(hv, hf, d, cnt, rng); Nn = (N[hf[fi]] * bb[:, :, None]).sum(1); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True); dd = dr(P); dd = np.broadcast_to(dd, P.shape) + rng.normal(0, .22, P.shape); add(P, Nn, rng.uniform(*le, cnt), np.full(cnt, wd) * rng.uniform(.7, 1.3, cnt), dd, seg=2 if k == 'coat' else 3, lift=.22 if k == 'coat' else .55 if k == 'crest' else .42, droop=.15 if k in ('crest', 'coat', 'ear') else .5)
# the cuff where the coat ends and the bare hand begins
hN = vnormals(b['hv'], b['hf'])
for m in (1, -1):
    d = sstep(.150, .175, b['hv'][:, 2]) * sstep(.285, .25, b['hv'][:, 2]); P, fi, bb = scatter(b['hv'], b['hf'], d, 260, rng); Nn = (hN[b['hf'][fi]] * bb[:, :, None]).sum(1); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True); add(P * [m, 1, 1], Nn * [m, 1, 1], rng.uniform(.022, .045, 260), rng.uniform(.014, .022, 260), np.tile([0, .1, -1.], (260, 1)) + rng.normal(0, .15, (260, 3)), seg=2, lift=.20, droop=.1)
cv, cf, cu, cn, cc, cp = [np.concatenate(a) for a in (CV, CF, CU, CN, CC, CP)]; cn /= np.linalg.norm(cn, axis=1, keepdims=True); cl = np.concatenate(CL); cw = W_[np.nonzero(np.isin(g, ['head', 'body', 'handL', 'handR']))[0]][cKDTree(v[np.isin(g, ['head', 'body', 'handL', 'handR'])]).query(cp)[1]]; print('cards tris', len(cf))
import subprocess; os.path.exists(W + '/strand/f.png') or subprocess.run([sys.executable, 'beast_furtex.py', W + '/strand/f.png', '1024'], cwd=os.path.dirname(os.path.abspath(__file__)), check=True); _f = np.asarray(Image.open(W + '/strand/f.png').convert('RGBA'), np.float32); _f = np.concatenate([np.clip(_f[..., :3] * 1.28, 0, 255), _f[..., 3:]], -1); Image.fromarray(_f.astype(np.uint8)).save(D + '/fur_base.png')     # our own ray-cast strands

# ---- eyes: MakeHuman eyeball (CC0) with its photographed iris, amber
d = np.load(W + '/kk/sueaFace_gen.npz'); ev, ef, eu = d['p_eyes_co'], d['p_eyes_F'], d['p_eyes_UV']; EV, EF, EU, EG = [], [], [], []; o = 0
for s, S2 in ((1, 'R'), (-1, 'L')):
    m = (ev[ef][:, :, 0].mean(1) * s) > 0; ff = ef[m]; ff3 = np.concatenate([ff[:, [0, 1, 2]], ff[:, [0, 2, 3]]]); uu = np.concatenate([eu[m][:, [0, 1, 2]], eu[m][:, [0, 2, 3]]]); vs = ev[ff3.ravel()]; k = ev[np.unique(ff)]; er = (k[:, 0].max() - k[:, 0].min()) / 2; c = (k.min(0) + k.max(0)) / 2; c[1] = k[:, 1].max() - er; vv = (vs - c) / er * float(b['eyer']) * .985 + b['eyec'][0 if s > 0 else 1]; EV.append(vv); EF.append(np.arange(len(vv)).reshape(-1, 3) + o); EU.append(uu.reshape(-1, 2)); EG += ['eye' + S2] * len(vv); o += len(vv)
ev, ef, eu = np.concatenate(EV), np.concatenate(EF), np.concatenate(EU); ef = ef[~((eu[ef][:, :, 0] > .86) & (eu[ef][:, :, 1] < .14)).all(1)]; q, fst, iv = np.unique(np.round(np.c_[ev, eu * .1], 5), axis=0, return_index=True, return_inverse=True); ev, eu, eg, ef = ev[fst], eu[fst], np.array(EG)[fst], iv.ravel()[ef]; ef = ef[(ef[:, 0] != ef[:, 1]) & (ef[:, 1] != ef[:, 2]) & (ef[:, 0] != ef[:, 2])]
en = np.zeros_like(ev)
for i_, S2 in enumerate('RL'): m = eg == 'eye' + S2; en[m] = (ev[m] - b['eyec'][i_]) / float(b['eyer']); 
en /= np.linalg.norm(en, axis=1, keepdims=True); print('eyes', len(ev), len(ef))
eye_maps(W + '/../hum/packs/makehuman_system_assets_cc0/eyes/materials/brown_eye.png', D + '/eye', (.85, .44, .06), sclera=(.40, .31, .21), redness=.75, rough=.26)
all_names = SKN + ['eyeR', 'eyeL']
ew = np.zeros((len(ev), len(all_names))); ew[np.arange(len(ev)), [all_names.index(e) for e in eg]] = 1
z2 = lambda a: np.c_[a, np.zeros((len(a), 2))]
# the sculpt's own socket skin lies inside the eyeball and pokes out in front of the recessed iris: drop every face that is wholly inside
ri = np.min([np.linalg.norm(v - e, axis=1) for e in b['eyec']], 0) / float(b['eyer']); keep = ri[f].max(1) > .985; print('socket faces dropped', (~keep).sum()); f = f[keep]; mat = np.asarray(mat)[keep]
np.savez(D + '/rig.npz', names=np.array(all_names), body_v=v * SC, body_f=f, body_uv=uv, body_n=n, body_w=z2(W_), body_mat=mat, fur_v=cv * SC, fur_f=cf, fur_uv=cu, fur_n=cn, fur_w=z2(cw), fur_c=cc, fur_lock=cl, fur_root=cp * SC, eye_v=ev * SC, eye_f=ef, eye_uv=eu, eye_n=en, eye_w=ew)
