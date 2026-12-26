# kongKoi, step 3 (system python): low mesh, atlas, bake, photo skin / mud / leeches, wet hair, eyes, weights -> <work>/kk/rig.npz + PNGs
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
from PIL import Image
from scipy import ndimage as nd
D = W + '/kk'; S = int(os.environ.get('TS', 2048)); H = np.load(D + '/high.npz'); g0 = np.load(D + '/kongKoi_gen.npz', allow_pickle=True); A_ = W + '/acg/'; MH = W + '/../hum/packs/'; rng = np.random.RandomState(6)
V, F, NB, HW = H['V'].astype(float), H['F'].astype(np.int64), [str(b) for b in H['names']], H['W'].astype(float); J = {b: H['j_' + b] for b in NB}; norm = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12); gs = lambda p, c, s: np.exp(-((((p - np.array(c)) / np.array(s)) ** 2).sum(1)))
V, F, HW, lips, nail, ears, scalp, tube, sore, veins, cav = compact(V, F, HW, *[H[k] for k in ('lips', 'nail', 'ears', 'scalp', 'tube', 'sore', 'veins', 'cav')]); N = vnormals(V, F); ix = {b: i for i, b in enumerate(NB)}
hnd = {s: sum(HW[:, ix[b]] for b in NB if b.endswith(s) and (b[:-1] == 'hand' or b[-2] in '123')) for s in 'RL'}; hw_ = HW[:, ix['head']]
def big(p, wh, wr, wl, kh=1.9, kd=1.6):
    q = p + (p - J['neck'][1]) * (kh - 1) * wh[:, None]
    for s, w in (('R', wr), ('L', wl)): q = q + (p - J['hand' + s][0]) * (kd - 1) * w[:, None]
    return q
Q = big(V, hw_, hnd['R'], hnd['L']); lq, lf = decimate(Q, F, 19000); i = cKDTree(Q).query(lq, workers=2)[1]; lv = V[i]; lw = HW[i]; ltube = tube[i]; print('body', len(lf))
# ---- leeches: annulated, glossy, thick at the drinking end, laid along the skin
AN = lambda c, r=.05: V[np.argmin(((V - np.array(c)) ** 2).sum(1))]
hiL, loL = [], []; LE = [((-.075, .075, .92), (1, .2, -.8), .060), ((.085, -.015, .80), (.1, .5, -1), .052), ((.035, .045, .485), (.3, .3, -1), .066), ((-.020, -.055, .955), (.6, 0, -1), .055), ((.028, -.020, .22), (0, .6, -1), .050), ((-.215, .02, .79), (-1, .2, -.8), .048), ((.352, .18, .66), (.8, .6, -.6), .046), ((.052, .105, 1.045), (.5, -.5, -1), .034), ((.010, .080, .665), (1, 0, -.35), .058), ((-.052, .02, 1.02), (.2, .2, -1), .040)]
tv_ = cKDTree(V)
for c0, d0, L in LE:
    def path(m):
        p = AN(c0); q = [p]; d = norm(np.array(d0, float)); bend = rng.uniform(-1.2, 1.2)
        for k in range(m - 1):
            j = tv_.query(q[-1])[1]; nn = N[j]; d = norm(d - nn * (d @ nn)); sd = np.cross(nn, d); d = norm(d + sd * bend * 1.6 / m); nx = q[-1] + d * L / (m - 1); j = tv_.query(nx, k=30)[1]; q.append(V[j].mean(0))
        return np.array(q)
    c = path(26); from scipy.ndimage import gaussian_filter1d; c = gaussian_filter1d(c, 1.5, axis=0, mode='nearest'); nn = gaussian_filter1d(N[tv_.query(c)[1]], 3, axis=0); tt = norm(np.gradient(c, axis=0)); nn = norm(nn - tt * (nn * tt).sum(1, keepdims=True)); sd = np.cross(nn, tt); r0 = L * .125
    def tube_(m, w, ring):
        s = np.linspace(0, 1, m); ip = lambda a: np.stack([np.interp(s, np.linspace(0, 1, 26), a[:, k]) for k in range(3)], 1); C, n_, s_ = ip(c), norm(ip(nn)), norm(ip(sd)); r = r0 * (np.sin(np.pi * np.clip(s * .97 + .02, 0, 1)) ** .55) * (1.15 - .55 * s) * (1 + ring * .055 * np.sin(s * 2 * np.pi * 27)); a = np.linspace(0, 2 * np.pi, w, endpoint=False); a2 = a[None]; P = C[:, None] + n_[:, None] * (r[:, None] * (.62 + .78 * np.sin(a2)))[..., None] + s_[:, None] * (r[:, None] * 1.18 * np.cos(a2))[..., None]; I, K = np.meshgrid(np.arange(m - 1), np.arange(w), indexing='ij'); I, K = I.ravel(), K.ravel(); q = np.stack([I * w + K, I * w + (K + 1) % w, (I + 1) * w + (K + 1) % w, (I + 1) * w + K], 1); f = tri(q); v = P.reshape(-1, 3); f = f if ((vnormals(v, f) * (v - np.repeat(C, w, 0))).sum()) > 0 else f[:, ::-1]; return v, f, np.repeat(s, w)
    hiL.append(tube_(160, 28, 1)); loL.append(tube_(9, 7, 0))
sv, sf = decimate(H['sV'].astype(float), H['sF'].astype(np.int64), 1150); tv, tf = decimate(H['tV'].astype(float), H['tF'].astype(np.int64), 300)
# ---- low assembly; kind 0 skin 1 sucker 2 teeth 3 leech
P = [(lv, lf, lw, 0), (sv, sf, None, 1), (tv, tf, None, 2)] + [(a, b, None, 3) for a, b, _ in loL]; v, f, k, n, w = [], [], [], [], []; o = 0
for a, b, ww, kk in P:
    if ww is None: ww = np.zeros((len(a), len(NB))); ww[:] = HW[tv_.query(a.mean(0))[1]] if kk == 3 else np.eye(len(NB))[ix['head']]
    v.append(a); f.append(b + o); k.append(np.full(len(a), kk)); n.append(vnormals(a, b)); w.append(ww); o += len(a)
v, f, k, n, w = [np.concatenate(a) for a in (v, f, k, n, w)]; hn = lambda q: np.where(k == 0, w[:, [ix[b] for b in q]].sum(1), 0); hr, hl = [sum(w[:, ix[b]] for b in NB if b.endswith(s) and (b[:-1] == 'hand' or b[-2] in '123')) * (k == 0) for s in 'RL']; Qa = big(v, np.where(k == 0, w[:, ix['head']], 0), hr, hl, 1.75, 1.45); Qa = np.where((k == 1)[:, None], v * 2.6, np.where((k == 2)[:, None], v * 2.0, np.where((k == 3)[:, None], v * 1.2, Qa))); ns_ = norm(smooth(adj(f, len(v)), n, 8)); m, f, uv = atlas(Qa, f, ns_, S, 6 if S > 1024 else 3, cost=26., ndw=.45); v, n, k, w = v[m], n[m], k[m], w[m]; print('low tris', len(f))
# ---- high assembly + bake
hp = [(V, F)] + [(H['sV'].astype(float), H['sF'].astype(np.int64)), (H['tV'].astype(float), H['tF'].astype(np.int64))] + [(a, b) for a, b, _ in hiL]; o = 0; HV, HF, HK = [], [], []
for q, (a, b) in enumerate(hp): HV.append(a); HF.append(b + o); HK.append(np.full(len(a), min(q, 3))); o += len(a)
HV, HF, HK = map(np.concatenate, (HV, HF, HK)); ext = lambda a, sval=0: np.r_[a, np.full(len(HV) - len(a), sval)]; ss = np.zeros(len(HV)); i0 = len(V); ss[i0:i0 + len(H['sS'])] = H['sS']; o = i0 + len(H['sV']) + len(H['tV'])
for a, b, s in hiL: ss[o:o + len(a)] = s; o += len(a)
sumw = lambda *b: sum(HW[:, ix[q]] for q in b); limb = sumw('foot', 'toes') + sumw('shin') * .6; hands = hnd['R'] + hnd['L']; palm = np.zeros(len(V))
for s_ in 'RL': a = J['hand' + s_]; u = norm(a[1] - a[0]); tdir = norm(J['pinky1' + s_][0] - J['index1' + s_][0]); pn = np.cross(u, tdir); pn = pn * np.sign(pn[2]) * -1; palm += np.clip((N @ pn) * 1.6, 0, 1) * hnd[s_]
at = dict(kind=HK.astype(float), nail=ext(nail), ears=ext(ears), scalp=ext(scalp), tube=ext(tube), sore=ext(sore), veins=ext(veins), cav=ext(cav), head=ext(hw_), foot=ext(limb), hands=ext(hands), palm=ext(palm), ss=ss, belly=ext(sumw('spine1', 'spine2', 'pelvis') * np.clip(N[:, 1], 0, 1))); B = bake(v, f, uv, n, HV, HF, S, .008, at, ao=48, ao_dist=.12)
mk = B['mask']; yx = np.nonzero(mk); q = lambda a: B[a][yx].astype(float); p, no, ao = q('pos'), q('on'), np.clip(q('ao'), 0, 1); T3 = lambda img, tile, off=(0, 0, 0): triplanar(img, p.astype(np.float32), no.astype(np.float32), tile, off=off)
def put(a): r = np.zeros((S, S) + a.shape[1:], np.float32); r[yx] = a; return r
kd = np.round(q('kind')); f1, f2, f3, f4 = fbm(p, 7, 4, seed=41), fbm(p, 24, 4, seed=42), fbm(p, 85, 4, seed=43), fbm(p, 260, 2, seed=44)
gor = tilecrop(photo(A_ + 'gorilla.png') if False else (np.asarray(Image.open(A_ + 'gorilla.png').convert('RGB'), np.float32) / 255) ** 2.2, 552, 215, 92, 150); lea, leh = photo(A_ + 'Leather008/Leather008_2K-JPG_Color.jpg', 1024), gray(A_ + 'Leather008/Leather008_2K-JPG_Displacement.jpg', 1024); old = tilecrop(photo(MH + 'makehuman_system_assets_cc0/skins/old_asian_male/old_lightskinned_male_diffuse2.png'), 760, 760, 420); gr = norm01(gray(A_ + 'SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', 1024)); soil, soilh = photo(A_ + 'Ground054/Ground054_2K-JPG_Color.jpg', 1024), gray(A_ + 'Ground054/Ground054_2K-JPG_Displacement.jpg', 1024); horn = tilecrop(photo(A_ + 'horn.png'), 110, 190, 260, 280)
nz = lambda a: a / lum(a).mean(); G_, OL, LH, GR, SO, SH = nz(T3(gor, .060)), nz(T3(old, .16)), T3(leh, .085), T3(gr, .30), nz(T3(soil, .32)), T3(soilh, .32); LH = LH - LH.mean(); gl = lum(G_)[:, None]
hd, e = q('head'), H['eye']; ap = np.c_[np.abs(p[:, 0]), p[:, 1:]]; re = np.linalg.norm((ap - e)[:, [0, 2]], axis=1) * 1.; front = sstep(.07, .11, p[:, 1]) * hd; hk = q('tube'); cavn = np.clip(q('cav') / .0016, -1.5, 1.5)
pale = np.clip(.45 * q('belly') + .55 * front * sstep(.070, .040, re) + .35 * sstep(.05, .5, hk) + .6 * q('ears') + .75 * q('palm') + .30 * f1 + .25 * f2 + .25 * np.clip(-no[:, 2], 0, 1) * (1 - hd), 0, 1)
dark = np.array([.050, .038, .030]) * (.45 + .6 * G_) * (.7 + .3 * OL); light = np.array([.185, .128, .098]) * (.62 + .38 * G_) * (.45 + .55 * OL); c = mix(dark, light, pale); c = c * (1 + .28 * f2 + .30 * f3 + .16 * f4)[:, None]
c = mix(c, c * np.array([1.35, .62, .55]), np.clip(front * sstep(.046, .028, re) * .85 + sstep(.25, .9, hk) * .8 + q('ears') * .35 + .4 * sstep(.2, .5, fbm(p, 12, 3, seed=50)) * pale, 0, 1)); c = mix(c, c * np.array([.60, .62, .78]), np.clip(q('veins') * .55 + sstep(.25, .55, fbm(p, 6, 3, seed=51)) * .5, 0, 1)); c = mix(c, c * np.array([.45, .38, .34]), q('scalp') * .5)
c *= (1 + .30 * np.clip(cavn, -1, 1))[:, None]; so = q('sore'); c = mix(c, np.array([.085, .014, .009]) * (.5 + .8 * GR[:, None]), sstep(.25, .8, so) * .85); c = mix(c, np.array([.030, .012, .008]), sstep(.10, .45, so) * sstep(.75, .4, so) * .7)
ro = .56 - .16 * hk - .10 * front + .16 * GR + .10 * f3; ro = mix(ro, .22, sstep(.35, .9, so) * .7); hg = LH * .9 + lum(G_) * .10 + .10 * f4
nl = sstep(.35, .6, q('nail')); hc = nz(T3(horn, .035)) * np.array([.070, .048, .028]) * (.6 + .7 * GR[:, None]); c = mix(c, hc, nl); ro = mix(ro, .42, nl); c = mix(c, c * .25, sstep(.12, .35, q('nail')) * (1 - nl) * .8)
# mud: caked on the foot and shin, dried on the hands, smeared over belly and flanks, splashed everywhere it hops
gd = sstep(.42, .05, p[:, 2]); md = np.clip(q('foot') * .55 + gd * .95 + q('hands') * .42 + q('belly') * .12 - .32 * hd - q('palm') * .1 - nl * .35, 0, 1.2); mu = sstep(.34, .52, md + .42 * f1 + .38 * f2 + .16 * f3 - .10); spl_ = sstep(.40, .46, fbm(p, 55, 3, seed=60) + .22 * gd + .12 * f1 - .06 * hd) * (hk < .3); mu = np.maximum(mu, spl_) * (1 - np.clip(front * 1.2 * (1 - spl_), 0, 1)); wetm = sstep(-.1, .35, f1 + .4 * f2); mc = SO * mix(np.tile([.105, .074, .048], (len(p), 1)), np.array([.038, .025, .016]), wetm) * (.75 + .5 * GR[:, None]); ck = np.abs(fbm(p, 30, 3, seed=61)); crk = sstep(.030, .0, ck) * (1 - wetm) * mu; c = mix(c, mc, mu * .94); c *= (1 - .6 * crk)[:, None]; ro = mix(ro, .88 - .50 * wetm, mu); hg = hg + mu * (.32 + SH * .5 + .15 * f3) - crk * .35 - sstep(.3, .8, so) * .12
# sucker, teeth, leeches
s_ = q('ss'); raw = np.array([.235, .058, .046]) * (.55 + .6 * nz(T3(old, .03))) * (.7 + .5 * GR[:, None]); raw = mix(raw, raw * np.array([.30, .20, .22]), sstep(.58, .85, s_)); raw = mix(raw, np.array([.13, .080, .064]) * (.6 + .5 * G_), sstep(.32, .08, s_)); raw *= (1 + .5 * f3)[:, None]; c = np.where((kd == 1)[:, None], raw, c); ro = np.where(kd == 1, .20 + .2 * GR, ro)
tc = np.array([.34, .235, .115]) * (.55 + .7 * nz(T3(horn, .02))) * (1 + .4 * f3[:, None]); tc = mix(tc, np.array([.05, .02, .012]), sstep(.0, .6, 1 - ao) * .8); c = np.where((kd == 2)[:, None], tc, c); ro = np.where(kd == 2, .30, ro)
lc = np.array([.022, .0145, .0095]) * (.7 + .8 * GR[:, None]) * (1 + .6 * f3[:, None]); lc = mix(lc, np.array([.105, .045, .012]), sstep(.10, .0, np.abs(fbm(p, 120, 2, seed=70))) * .35); c = np.where((kd == 3)[:, None], lc, c); ro = np.where(kd == 3, .14 + .10 * GR, ro); hg = np.where(kd > 0, .1 * f4, hg)
c = c * (.30 + .70 * ao[:, None] ** 1.1); nr = add_detail(B['nrm'].copy(), h2n(put(hg), 3.6 * S / 2048) * mk[..., None]); ii = nd.distance_transform_edt(~mk, return_distances=False, return_indices=True); dl = lambda a: a[ii[0], ii[1]]
save(D + '/B_base.png', dl(put(np.clip(c, .002, .9)))); save(D + '/B_normal.png', dl(nr) * .5 + .5, False); save(D + '/B_orm.png', dl(np.stack([put(ao), put(np.clip(ro, .08, 1)), np.zeros((S, S), np.float32)], -1)), False)
np.savez(D + '/surf.npz', p=p[::7].astype(np.float32), c=c[::7].astype(np.float32))

# ------------------------------------------------------------------ wet hair, eyes, weights
import kongKoi_clips as C
BN = C.load_bones(D); names = [b[0] for b in BN]; HB = {b[0]: (np.array(b[2]), np.array(b[3])) for b in BN}
def conv(ww, P_, tb):
    o = np.zeros((len(ww), len(names)))
    for i, b in enumerate(NB): o[:, names.index(b)] += ww[:, i]
    h_ = names.index('head'); al = (P_ - HB['tube1'][0]) @ norm(HB['tube2'][1] - HB['tube1'][0]); l1 = np.linalg.norm(HB['tube2'][0] - HB['tube1'][0]); t1 = sstep(.02, .22, tb); t2 = sstep(l1 * .6, l1 * 1.5, al) * t1; hw = o[:, h_].copy(); o[:, h_] = hw * (1 - t1); o[:, names.index('tube1')] += hw * (t1 - t2); o[:, names.index('tube2')] += hw * t2; return trim(o)
_, it = tv_.query(v); tb = np.where((k == 1) | (k == 2), 1, tube[it]); tb = np.where(k == 3, 0, tb); bw = conv(w, v, tb); y2 = names.index('tube2'); bw[(k == 1) | (k == 2)] = 0; bw[(k == 1) | (k == 2), y2] = 1
hN = N; X_ = np.abs(V[:, 0]); wq = lambda *b: sumw(*b); G = lambda c_, r: np.exp(-(((np.c_[X_, V[:, 1:]] - c_) / r) ** 2).sum(1)); up_ = np.clip(hN[:, 2], 0, 1); bk = np.clip(-hN[:, 1], 0, 1); limbd = lambda b, s: norm(J[b + s][1] - J[b + s][0])
REG = [  # density, count, length, width, direction, lift, droop
    (scalp * sstep(1.06, 1.10, V[:, 2]) * (1 - ears) * (V[:, 1] < .10), 400, (.05, .135), .017, lambda q_: np.c_[np.sign(q_[:, 0]) * np.minimum(np.abs(q_[:, 0]) * 9, .8), -.25 - q_[:, 1] * 2 + .1, -np.ones(len(q_)) * .9], .30, 1.5),
    (wq('neck', 'chest') * bk * np.exp(-(X_ / .06) ** 2), 150, (.05, .11), .018, lambda q_: np.tile([0, -.25, -1.], (len(q_), 1)), .30, .9),
    (sum(wq('upperarm' + s, 'clav' + s) for s in 'RL') * sstep(.85, .92, V[:, 2]) * np.clip(up_ + bk * .6, 0, 1), 170, (.04, .085), .017, lambda q_: np.c_[np.sign(q_[:, 0]) * .9, -.2 * np.ones(len(q_)), -np.ones(len(q_)) * .8], .28, .8),
    (sum(wq('forearm' + s, 'wrist' + s) for s in 'RL') * np.clip(.35 + bk + up_ * .5, 0, 1), 260, (.035, .075), .015, lambda q_: np.c_[np.sign(q_[:, 0]) * .55, .45 * np.ones(len(q_)), -np.ones(len(q_)) * .9], .24, .9),
    (wq('pelvis', 'thigh') * sstep(.40, .47, V[:, 2]) * sstep(.665, .62, V[:, 2]), 420, (.05, .105), .020, lambda q_: np.c_[q_[:, 0] * 1.5, (q_[:, 1] - .01) * 2, -np.ones(len(q_))], .22, .7),
    (wq('thigh', 'shin') * sstep(.12, .18, V[:, 2]) * sstep(.47, .42, V[:, 2]) * np.clip(.3 + bk, 0, 1), 150, (.03, .065), .016, lambda q_: np.tile([0, -.3, -1.], (len(q_), 1)), .22, .7)]
cs = cKDTree(p[::7]); cc_ = c[::7]; O = [[], [], [], [], [], [], []]; o = nl_ = 0
for d_, cnt, le, wd, dr, lift, droop in REG:
    P_, fi, bb = scatter(V, F, d_, cnt, rng); Nn = norm((hN[F[fi]] * bb[:, :, None]).sum(1)); dd = dr(P_) + rng.normal(0, .20, P_.shape); vv, ff, uu, rr = cards(P_, Nn, dd, rng.uniform(*le, cnt), np.full(cnt, wd) * rng.uniform(.6, 1.4, cnt), seg=4 if le[1] > .10 else 3, lift=lift, droop=droop, curl=.35, rng=rng); jit = rng.uniform(.5, 1.5, cnt)[:, None]; col = (np.array([.030, .021, .015]) * jit * .75 + .30 * cc_[cs.query(P_)[1]])[rr]; mudt = sstep(.45, 1, uu[:, 1]) * (rng.rand(cnt) < .35)[rr]; col = mix(col, np.array([.060, .042, .028]), mudt * .7); ww = HW[tv_.query(P_)[1]]
    for a, b in zip(O, (vv, ff + o, uu, Nn[rr] * .8 + [0, 0, .2], np.clip(col, 0, 1), conv(ww, P_, np.zeros(cnt))[rr], rr + nl_)): a.append(b)
    O_ = P_[rr]; O[0][-1] = vv; REG_ = O_; globals().setdefault('RT', []).append(O_); o += len(vv); nl_ += cnt
hv, hf, hu, hn_, hc_, hw2, hl_ = [np.concatenate(a) for a in O]; hn_ = norm(hn_); hr_ = np.concatenate(RT); print('hair tris', len(hf))
im = np.asarray(Image.open(MH + 'hair01_cc0/hair/sonntag78_junglebook_hair/Hairblackseamless2png.png').convert('RGBA'), np.float32) / 255; im = im[1000:1980]; a = im[..., 3]; lm = im[..., :3].mean(-1); lm = lm / (blur(lm, 40) + 1e-3); lm = np.clip(lm / np.percentile(lm, 95), .25, 1); t = np.linspace(0, 1, len(a))[:, None]; fine = lm - blur(lm, 6); clump = norm01(blur(fine, 9)); a2 = np.clip(a * (1.05 - .55 * t) + np.clip(fine * 4.0, -.9, .6) * (.55 + .55 * t) - .25 * sstep(.55, .35, clump) * t, 0, 1) * sstep(0, .05, t); Image.fromarray((np.clip(np.dstack([lm] * 3 + [a2]), 0, 1) * 255).astype(np.uint8)).resize((1024, 512), Image.LANCZOS).save(D + '/hair_base.png')
ev0, ef0, eu0 = g0['p_eyes_co'].astype(float), g0['p_eyes_F'], g0['p_eyes_UV']; EV, EF, EU, EN, EW = [], [], [], [], []; o = 0
for s, S2 in ((1, 'R'), (-1, 'L')):
    m_ = (ev0[ef0][:, :, 0].mean(1) * s) > 0; ff = tri(ef0[m_]); uu = np.concatenate([eu0[m_][:, [0, 1, 2]], eu0[m_][:, [0, 2, 3]]]); kq = ev0[np.unique(ff)]; er = np.ptp(kq[:, 0]) / 2; c0 = (kq.min(0) + kq.max(0)) / 2; c0[1] = kq[:, 1].max() - er; vs = (ev0[ff.ravel()] - c0) / er; u_ = uu.reshape(-1, 2); fr = u_[np.argmax(vs[:, 1])]; r_ = np.linalg.norm(u_ - fr, axis=1, keepdims=True); u_ = fr + (u_ - fr) * np.interp(r_, [0, .28, .5], [.60, .66, 1.0]); vv = vs * float(H['er']) * .985 + H['eye'] * [s, 1, 1] + [0, -.0015, 0]; EV.append(vv); EF.append(np.arange(len(vv)).reshape(-1, 3) + o); EU.append(u_); EN.append(norm(vs)); w_ = np.zeros((len(vv), len(names))); w_[:, names.index('eye' + S2)] = 1; EW.append(w_); o += len(vv)
ev, ef, eu, en, ew = map(np.concatenate, (EV, EF, EU, EN, EW)); ef = ef[~((eu[ef][:, :, 0] > .86) & (eu[ef][:, :, 1] < .14)).all(1)]; q_, fst, iv = np.unique(np.round(np.c_[ev, eu * .1], 5), axis=0, return_index=True, return_inverse=True); ev, eu, en, ew, ef = ev[fst], eu[fst], en[fst], ew[fst], iv.ravel()[ef]; ef = ef[(ef[:, 0] != ef[:, 1]) & (ef[:, 1] != ef[:, 2]) & (ef[:, 0] != ef[:, 2])]; print('eyes', len(ef))
eye_maps(MH + 'makehuman_system_assets_cc0/eyes/materials/brown_eye.png', D + '/eye', (.30, .135, .040), sclera=(.40, .30, .22), grow=1.35, redness=.6)
np.savez(D + '/rig.npz', names=np.array(names), body_v=v, body_f=f, body_uv=uv, body_n=n, body_w=bw, hair_v=hv, hair_f=hf, hair_uv=hu, hair_n=hn_, hair_w=hw2, hair_c=hc_, hair_lock=hl_, hair_root=hr_, eye_v=ev, eye_f=ef, eye_uv=eu, eye_n=en, eye_w=ew); print('rig ok', len(f) + len(hf) + len(ef))
