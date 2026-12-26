# giant hand, step 2 (system python): low mesh, atlas, bakes and textures of the sculpted hand (giantHand_sculpt.py). Colour: broad tone from the
# photograph of a real hand (omoideshabou, CC BY) through the shared skeleton, pores and blotches from an old man's skin (MakeHuman, CC0)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
import json
from scipy import ndimage as nd
D = W + '/gh'; S = int(os.environ.get('TS', 2048)); H = np.load(W + '/hand/sculpt.npz'); J = {k: np.array(v) for k, v in json.load(open(W + '/hand/joints2.json'))['J'].items()}
V, F, Wt, vein0 = H['V'], H['F'].astype(np.int64), H['w'], H['vein']; names = [str(s) for s in H['names']]; A = adj(F, len(V)); N = vnormals(V, F)
# hollows and ridges of the surface at two sizes: creases take dirt, ridges are worn pale
c1 = ((smooth(A, V, 4, .6) - V) * N).sum(1); c2 = ((smooth(A, V, 40, .6) - V) * N).sum(1); c1, c2 = c1 / np.std(c1[V[:, 2] > -.2]), c2 / np.std(c2[V[:, 2] > -.2])
# the photographed hand, brought onto the same skeleton: broad colour only
O = np.load(W + '/hand/high.npz'); Jo = {k: np.array(v) for k, v in json.load(open(W + '/hand/joints.json'))['J'].items()}; oV, oF, oUV = O['hand_high_V'], O['hand_high_F'], O['hand_high_UV']
def seg_map(a, b, c, d):                                                                                   # similarity that takes the bone a-b to c-d
    u, v = b - a, d - c; s = np.linalg.norm(v) / np.linalg.norm(u); u, v = u / np.linalg.norm(u), v / np.linalg.norm(v); ax = np.cross(u, v); K_ = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); R = np.eye(3) + K_ + K_ @ K_ / (1 + u @ v); R = R + R @ ((s - 1) * np.outer(u, u)); m = np.eye(4); m[:3, :3] = R; m[:3, 3] = c - R @ a; return m
Mp = {'arm': np.eye(4), 'wrist': np.eye(4)}
for f in J:
    for k in range(3): Mp[f + str(k + 1)] = seg_map(J[f][k], J[f][k + 1], Jo[f][k], Jo[f][k + 1])
pp = np.einsum('ij,jkl,il->ik', Wt, np.stack([Mp[n] for n in names]), np.c_[V, np.ones(len(V))])[:, :3]; key = np.zeros((len(oV), 2)); key[oF.ravel()] = oUV.reshape(-1, 2); oN = vnormals(oV, oF)
import glob
from beast_tex import mblur
PH = photo(sorted(glob.glob(D + '/photo_*.png'))[0]); wP = PH.shape[0]; _t = oUV.reshape(-1, 3, 2).astype(float); _im, pm = raster(_t, np.zeros((len(_t) * 3, 1), np.float32), np.arange(len(_t) * 3).reshape(-1, 3), wP); pm = nd.binary_erosion(pm, iterations=3); ix = nd.distance_transform_edt(~pm, return_distances=False, return_indices=True); PH = PH[ix[0], ix[1]]
oc = sample(blur(PH, 2.0) if 'blur' in globals() else PH, key[:, 0] * wP, (1 - key[:, 1]) * wP); d_, i_ = cKDTree(np.c_[oV, oN * .25]).query(np.c_[pp, N * .25], workers=2); vc = smooth(A, oc[i_], 14); print('photo transfer', np.percentile(d_, [50, 95]).round(3), 'tone', np.median(vc, 0).round(3))
# ---- nails: plates that continue the sculpt's own nail beds (measured: bed normal, base and end of the bed, half width), overgrown, thick, chipped
NB = {'i': ((.485, .874, -.021), (.040, -.062), (.022, .110), .058, .15), 'm': ((.105, .992, -.063), (.015, -.067), (.006, .108), .061, .09), 'r': ((-.170, .978, -.120), (-.015, -.075), (-.011, .088), .059, .17), 'p': ((-.291, .941, -.172), (-.028, -.066), (.006, .100), .053, .13), 't': ((.626, .462, -.628), (.080, -.060), (-.052, .057), .066, .11)}
bv = BVH(V, F); NP = []
def cast(o, d): t, ti = bv.rays(o, np.repeat(d[None], len(o), 0), 0., 1.); return np.where(ti >= 0, t, np.nan)
for fi, (f, (c, b0, b1, hw, ext)) in enumerate(NB.items()):
    c = np.array(c); c /= np.linalg.norm(c); a, b = J[f][2], J[f][3]; O_ = a + (b - a) * .72; X = np.cross([0, 0, 1.], c); X /= np.linalg.norm(X); Y = np.cross(c, X); B0, B1 = O_ + X * b0[0] + Y * b0[1], O_ + X * b1[0] + Y * b1[1]; ax = B1 - B0; Ln = np.linalg.norm(ax); ax /= Ln; sd = np.cross(ax, c); nu, nw = 110, 60
    # the bed itself, smoothed to a clean curved surface
    ss, pp_ = np.meshgrid(np.linspace(.10, .92, 24), np.linspace(-.80, .80, 17), indexing='ij'); o = B0 + ax * (ss.ravel() * Ln)[:, None] + sd * (pp_.ravel() * hw)[:, None] + c * .3; hgt = .3 - cast(o, -c); M_ = lambda s_, p_: np.stack([np.ones_like(s_), s_, s_ ** 2, p_, p_ ** 2, p_ * s_, p_ ** 2 * s_], -1); ok = np.isfinite(hgt); cf = np.linalg.lstsq(M_(ss.ravel(), pp_.ravel())[ok], hgt[ok], rcond=None)[0]; cf[4] = min(cf[4], -.012)
    E = Ln + ext; t = np.linspace(0, 1, nu); ph = np.linspace(-1, 1, nw); sx = -.10 + t * (E / Ln + .10); cut = ext / Ln * (.03 + .16 * np.clip(fbm(np.c_[ph * 2.2 + fi * 5, ph * 0, ph * 0], 1.3, 4, seed=80 + fi) + .4, 0, 1) + .40 * np.abs(ph) ** 2.4); sg = np.minimum(sx[:, None], (E / Ln - cut)[None]); pg = np.repeat(ph[None], nu, 0); ov = np.maximum(0, sg - .95)
    se = np.minimum(sg, 1.0); y_ = M_(se, pg) @ cf + (cf[1] + 2 * cf[2]) * (sg - se) * .8; fl = .3 - cast((B0 + ax * (sg.ravel() * Ln)[:, None] + sd * (pg.ravel() * hw * .8)[:, None] + c * .3), -c).reshape(nu, nw); need = np.nanmax(np.where((sg > .96) & np.isfinite(fl), fl - y_ + .010, 0)); y_ = y_ + max(0, need) * sstep(.55, 1.12, sg) + .009 - ov ** 2 * Ln * .20
    y_ -= .020 * np.exp(-((sg + .10) / .07) ** 2) + .012 * np.abs(pg) ** 7 * sstep(1.15, .95, sg); W_ = hw * 1.06 * (1 - .16 * np.exp(-((sg + .10) / .13) ** 2)) * (1 - .16 * sstep(1.0, E / Ln + .1, sg)); print(f, 'nail', round(Ln, 3), 'lift', round(float(need), 3))
    q3 = np.stack([pg * 1.6 + fi * 7, sg * .8, 0 * sg], -1).reshape(-1, 3); rid = fbm(q3 * [1, .08, 1], 6, 3, seed=60 + fi).reshape(nu, nw); lum_ = fbm(q3, 2.2, 3, seed=70 + fi).reshape(nu, nw); y_ += rid * .0030 + lum_ * .0022 + np.cos(sg * 21 + 1.2 * lum_) * .0006
    P_ = B0 + ax * (sg * Ln)[..., None] + sd * (pg * W_)[..., None] + c * y_[..., None]; th = (.006 + .010 * sstep(.9, 1.3, sg)) * (1 - .5 * np.abs(pg) ** 4); Q_ = P_ - c * th[..., None]
    vv = np.concatenate([P_.reshape(-1, 3), Q_.reshape(-1, 3)]); id_ = lambda k_, i_, j_: k_ * nu * nw + i_ * nw + j_; I, K = np.meshgrid(np.arange(nu - 1), np.arange(nw - 1), indexing='ij'); I, K = I.ravel(), K.ravel(); qd = lambda *z: np.stack(z, 1); Q4 = [qd(id_(0, I, K), id_(0, I, K + 1), id_(0, I + 1, K + 1), id_(0, I + 1, K)), qd(id_(1, I, K), id_(1, I + 1, K), id_(1, I + 1, K + 1), id_(1, I, K + 1))]
    i_ = np.arange(nu - 1); j_ = np.arange(nw - 1); e_ = nu - 1; Q4 += [qd(id_(0, i_, 0 * i_), id_(0, i_ + 1, 0 * i_), id_(1, i_ + 1, 0 * i_), id_(1, i_, 0 * i_)), qd(id_(0, i_, 0 * i_ + nw - 1), id_(1, i_, 0 * i_ + nw - 1), id_(1, i_ + 1, 0 * i_ + nw - 1), id_(0, i_ + 1, 0 * i_ + nw - 1)), qd(id_(0, 0 * j_ + e_, j_), id_(0, 0 * j_ + e_, j_ + 1), id_(1, 0 * j_ + e_, j_ + 1), id_(1, 0 * j_ + e_, j_))]
    ff = tri(np.concatenate(Q4)); nn = fnormals(vv, ff[:20]).sum(0); ff = ff if nn @ c > 0 else ff[:, ::-1]; tt = np.clip((sg.ravel() + .10) / (E / Ln + .10), 0, 1); vv, ff, tt = weld(vv, ff, 1e-6, (np.r_[tt * .65, .75 + tt * .25],)); NP.append((vv, ff, tt, f + '3'))
o = 0; fs = []
for q in NP: fs.append(q[1] + o); o += len(q[0])
nV, nF, nT = np.concatenate([q[0] for q in NP]), np.concatenate(fs), np.concatenate([q[2] for q in NP])
# ---- low mesh: most triangles on the fingers and knuckles, few on the buried forearm
sq = V.copy(); lo_ = sq[:, 2] < -.45; sq[lo_, 2] = -.45 + (sq[lo_, 2] + .45) * .25; lv, lf = decimate(sq, F, int(os.environ.get('LOWT', 38000))); wl = [Wt[cKDTree(sq).query(lv)[1]]]; lo_ = lv[:, 2] < -.45; lv[lo_, 2] = -.45 + (lv[lo_, 2] + .45) / .25; ln = N[cKDTree(V).query(lv)[1]]; parts = [(lv, lf, ln, np.zeros(len(lv)))]
for a, c, _, g in NP: a, c = decimate(a, c, 1000); w = np.zeros((len(a), len(names))); w[:, names.index(g)] = 1; parts.append((a, c, vnormals(a, c), np.ones(len(a)))); wl.append(w)
o, fs = 0, []
for p in parts: fs.append(p[1] + o); o += len(p[0])
lv, lf, ln, lk = np.concatenate([p[0] for p in parts]), np.concatenate(fs), np.concatenate([p[2] for p in parts]), np.concatenate([p[3] for p in parts]); lw = trim(np.concatenate(wl))
q = lv.copy(); low_ = q[:, 2] < -.35; q[low_, 2] = -.35 + (q[low_, 2] + .35) * .28; m, f, uv = atlas(q * np.where(lk > 0, 1.2, 1)[:, None], lf, ln, S, 6 if S > 1024 else 3, cost=16., ndw=.5); v, n, k, w = lv[m], ln[m], lk[m], lw[m]; print('low tris', len(f))
z0 = lambda a, b=0.: np.concatenate([np.asarray(a, float), np.full((len(nV),) + np.shape(a)[1:], b)]); at = dict(vc=z0(vc), c1=z0(c1), c2=z0(c2), vein=z0(vein0), nail=np.concatenate([np.zeros(len(V)), nT]), isn=z0(np.zeros(len(V)), 1.))
B = bake(v, f, uv, n, np.concatenate([V, nV]), np.concatenate([F, nF + len(V)]), S, .030, at, ao=48, ao_dist=.5, Nhi=np.concatenate([N, vnormals(nV, nF)])); np.savez(D + '/bake_info.npz', S=S)
m = B['mask']; yx = np.nonzero(m); g = lambda a: B[a][yx].astype(float); p, no, ao = g('pos'), g('on'), np.clip(g('ao'), 0, 1); x, y, z = p.T; T3 = lambda img, tile, off=(0, 0, 0): triplanar(img, p.astype(np.float32), no.astype(np.float32), tile, off=off)
def put(a): r = np.zeros((S, S) + a.shape[1:], np.float32); r[yx] = a; return r
A_ = W + '/acg/'; isn = g('isn') > .5; nail, vein, k1, k2, vc = g('nail'), np.clip(g('vein'), 0, 1), g('c1'), g('c2'), g('vc'); n1, n2, n3 = fbm(p, 1.6, 4, seed=21), fbm(p, 6, 4, seed=22), fbm(p, 24, 3, seed=23)
old = photo(A_ + 'mhskin/old.png'); T1, T2 = old[1470:1670, 335:475], old[238:362, 428:560]                  # shin: hair pores and blotches; shoulder: freckled, weathered
def flat(t, s=11): t = t / (blur(np.pad(t, ((40, 40), (40, 40), (0, 0)), mode='reflect'), s)[40:-40, 40:-40] + 1e-4); return mirror4(t.astype(np.float32))
T1, T2 = flat(T1), flat(T2); from PIL import Image
up2 = lambda t: np.asarray(Image.fromarray((np.clip(t / 2, 0, 1) * 255).astype(np.uint8)).resize((t.shape[1] * 2, t.shape[0] * 2), Image.LANCZOS), np.float32) / 255 * 2
T1, T2 = up2(T1), up2(T2); lea = gray(A_ + 'Leather008/Leather008_2K-JPG_Color.jpg', 1024); gr = norm01(gray(A_ + 'SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', 1024)); soil = photo(A_ + 'Ground054/Ground054_2K-JPG_Color.jpg', 1024); HORN = tilecrop(photo(A_ + 'horn.png'), 110, 190, 260, 280)
g1, g2 = np.clip(.5 + .9 * fbm(p, 3.2, 5, seed=51), 0, 1), np.clip(.5 + .8 * fbm(p, 14, 4, seed=52) + .25 * (T3(gr, .5, (.3, .1, .7)) - .5), 0, 1); back = sstep(-.1, .45, no[:, 1]); palm = sstep(-.1, .45, -no[:, 1])
d1, d2 = T3(T1, .62), T3(T2, .47, (.3, .6, .1)); det = mix(d1, d2, sstep(-.25, .25, n1 + .5 * n2)); det = np.clip(1 + (det - 1) * 2.1, .25, 1.9)
# old, drained skin: the real hand's own flush survives only as a stain
vc = vc / np.median(lum(vc)[~isn]); Lv = lum(vc)[:, None]; col = mix(vc, np.repeat(Lv, 3, 1), np.full(len(p), .62)) * np.array([.226, .186, .150]); col = col * det; flush = np.clip(vc[:, 0] / (vc[:, 1] + .01), 0, 3); flush = (flush - np.median(flush[~isn])) / (np.std(flush[~isn]) + 1e-6); col = mix(col, col * np.array([1.0, .74, .70]), np.clip(flush * .5, 0, 1) * .6)
kn = np.zeros(len(p)); tip = np.zeros(len(p))
for f_, q in J.items():
    for a, r, s_ in ((0, .16, .6 if f_ != 't' else 0), (1, .13, 1.), (2, .10, .9)): kn = np.maximum(kn, s_ * np.exp(-(np.linalg.norm(p - q[a], axis=1) / r / 1.25) ** 2))
    tip = np.maximum(tip, np.exp(-(np.linalg.norm(p - q[3], axis=1) / .27) ** 2))
col = mix(col, col * np.array([.80, .56, .50]), kn * back * (.55 + .5 * g2)); col = mix(col, col * np.array([1.18, 1.12, 1.0]), np.clip(-k2 * .28, 0, 1) * back * .8)      # dark, chafed knuckles; bone-pale ridges
col = mix(col, col * np.array([.50, .57, .66]), vein * .55); col = mix(col, col * np.array([.42, .30, .32]), np.clip(tip * (.7 + .6 * n2), 0, 1) * .85); col = mix(col, col * np.array([.62, .50, .54]), sstep(.10, .40, n1 + .3 * n2) * .55 * (1 - tip))
spots = sstep(.40, .47, fbm(p, 10, 3, seed=40)) * back; col = mix(col, col * np.array([.52, .40, .31]), spots * .65); pe = n2 + .4 * n3 - .1; pz = sstep(-.1, .2, n1 + .2); pl = sstep(.32, .37, pe) * pz; edge = np.exp(-((pe - .345) / .016) ** 2) * pz; col = mix(col, col * np.array([1.02, .74, .68]), pl * .40); col = mix(col, np.array([.27, .235, .185]) * (.6 + .6 * g2[:, None]), edge * .40)
crease = np.clip(k1 * .26, 0, .9) + .55 * sstep(.2, 2.4, k2); so = T3(soil, .8); so = mix(so, lum(so)[:, None], np.full(len(p), .4)) * np.array([.40, .33, .26]); rise = sstep(.42, -.45, z + .25 * n1)                                        # earth in every fold, thick where it came out of the ground
dirt = np.clip(crease * (.65 + .5 * g2) + (1 - ao) * .9 + rise * (.10 + .95 * g2) + tip * .5 * g2 + sstep(.66, .88, g1) * .40, 0, 1); col = mix(col, so * (.55 + .5 * g2[:, None]), dirt * .84); blood = np.array([.046, .0085, .0065]) * (1 + 1.2 * g2[:, None]); bz = np.clip(sstep(.58, .82, tip * (.45 + .8 * g1) + .22 * n2), 0, 1); col = mix(col, blood, bz * .85)
rough = .70 + .16 * dirt - .12 * tip - .10 * kn * back + .10 * (d1[:, 1] - 1); rough = mix(rough, np.full(len(p), .34), bz)
hn = T3(HORN, .45); hn = hn / lum(hn).mean(); hn = mix(hn, lum(hn)[:, None], np.full(len(p), .72)) ** .55 * np.array([.190, .150, .100]); under = sstep(.70, .9, nail); nb = hn * (.70 + .45 * g2[:, None]) * (.65 + .35 * sstep(.02, .3, nail)[:, None]); nb = mix(nb, nb * np.array([.42, .32, .28]), sstep(.40, .60, nail + .06 * n2) * .60)
nb = mix(nb, so * .4, np.clip(np.maximum(under, sstep(.75, .3, ao)) + sstep(.12, .02, nail), 0, 1)); nb = mix(nb, blood, np.clip(under * .4 + sstep(.62, .85, g1) * .6, 0, 1) * .8)
col = np.where(isn[:, None], nb, col); rough = np.where(isn, .42 + .28 * g2, rough); col = col * (.40 + .60 * ao[:, None] ** 1.2); print('luma median', np.median(lum(col)[~isn]))
hh = np.where(isn, (T3(HORN[..., 1], .45) - .1) * .22, (lum(det) - 1) * .030 + (T3(lea, .42) - .5) * .060 + g2 * dirt * .03 - edge * .02 + pl * -.01); nr = add_detail(B['nrm'].copy(), h2n(put(hh), 9.0 * S / 2048) * m[..., None])
ix = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); dl = lambda a: a[ix[0], ix[1]]; save(D + '/A_base.png', dl(put(np.clip(col, .002, .9)))); save(D + '/A_normal.png', dl(nr) * .5 + .5, False); save(D + '/A_orm.png', dl(np.stack([put(ao), put(np.clip(rough, .05, 1)), np.zeros((S, S), np.float32)], -1)), False)
np.savez(D + '/low.npz', A_v=v, A_f=f, A_uv=uv, A_n=n, A_g=k); np.savez(D + '/rig.npz', names=np.array(names), body_v=v, body_f=f, body_uv=uv, body_n=n, body_w=w, body_mat=k[f].min(1).astype(int))
