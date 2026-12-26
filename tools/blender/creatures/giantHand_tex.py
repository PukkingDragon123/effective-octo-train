# giant hand, step 2 (system python): low mesh, atlas, native bakes and textures from the sculpted scan (giantHand_build.py stage 1 -> beast_dump.py)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
import json
D = W + '/gh'; S = int(os.environ.get('TS', 2048)); H = np.load(W + '/hand/high.npz'); J = {k: np.array(v) for k, v in json.load(open(W + '/hand/joints.json'))['J'].items()}
V, F, UVc, Wt = H['hand_high_V'], H['hand_high_F'], H['hand_high_UV'], H['hand_high_W']; names = [str(s) for s in H['hand_high_G']]; nV, nF = H['nails_high_V'], H['nails_high_F']
# ---- a last pass of anatomy on the full mesh: skin folds over the finger joints, wrinkled knuckles, slack skin on the back
A = adj(F, len(V)); N = vnormals(V, F); back = sstep(.15, .7, N[:, 1]); palm = sstep(.15, .7, -N[:, 1]); h = np.zeros(len(V))
for f, q in J.items():
    for j, (n_, w_, s_) in enumerate(((5, .020, 1.0), (6, .017, 1.25), (3, .014, .8))):
        c = q[j]; ax = q[min(j + 1, 3)] - q[max(j - 1, 0)]; ax /= np.linalg.norm(ax); d = V - c; al = d @ ax; r = np.linalg.norm(d - al[:, None] * ax, axis=1); w = .030 if j else .055; al = al + .010 * fbm(V, 9, 3, seed=5 + j)
        m = np.exp(-(al / (w * 1.7)) ** 2) * sstep(.30, .16, r) * (back if j else back * .8); h -= m * .0085 * s_ * np.maximum(0, np.cos(al / w * n_ * .9)) ** 3; h += m * .0045
        if j: h -= palm * np.exp(-((al) / .011) ** 2) * sstep(.30, .16, r) * .012; h -= palm * np.exp(-((al - .035) / .008) ** 2) * sstep(.30, .16, r) * .006
cr = fbm(V * [1, 1, 2.2], 13, 4, seed=8); h -= .0045 * np.maximum(0, cr) * back * sstep(1.0, .7, V[:, 2]); V = V + N * smooth(A, h, 2)[:, None]
V, F = V, F; N = vnormals(V, F)
# ---- nails: thick, ridged, overgrown plates wrapped around the measured finger ends, curving down, broken at the edge
from beast_tex import blur
bv0 = BVH(V, F); NP = []
for fi, f in enumerate('imrpt'):
    a, b = J[f][2], J[f][3]; d = b - a; Ln = np.linalg.norm(d); d /= Ln; up = np.array([0, 1., 0]) if f != 't' else np.array([.30, .88, .25]); up = up - d * (up @ d); up /= np.linalg.norm(up); sd = np.cross(d, up); nu, nw = 90, 56; ext = {'i': .24, 'm': .15, 'r': .27, 'p': .21, 't': .17}[f]; s0, s1 = .50 * Ln, .93 * Ln
    own = V[Wt[:, names.index(f + '3')] > .5]; st = np.linspace(s0, s1, 12); rel = own - a; al = rel @ d; X_, Y_ = rel @ sd, rel @ up; mm_ = np.array([[X_[q].min(), X_[q].max(), Y_[q].max()] for q in (np.abs(al - s) < .022 for s in st)]); from scipy.ndimage import gaussian_filter1d as g1d
    mm_ = g1d(mm_, 1.5, axis=0, mode='nearest'); shf = (mm_[:, 0] + mm_[:, 1]) / 2; wd = (mm_[:, 1] - mm_[:, 0]) / 2; top = mm_[:, 2]; print(f, 'nail w', np.round(wd[[0, -1]], 3), 'top', np.round(top[[0, -1]], 3), 'shift', np.round(shf[[0, -1]], 3))
    t = np.linspace(0, 1, nu); ph = np.linspace(-1, 1, nw); s_ = s0 + t * (s1 - s0 + ext); on_ = np.minimum(s_, s1); T_, W_ = np.interp(on_, st, top), np.interp(on_, st, wd); cut = ext * (.10 + .34 * np.clip(fbm(np.c_[ph * 3 + fi * 5, ph * 0, ph * 0], 1.3, 4, seed=80 + fi) + .45, 0, 1) + .25 * np.abs(ph) ** 2.5); sx = np.minimum(s_[:, None], (s1 + ext - cut)[None]); ov = np.maximum(0, sx - s1); over = np.maximum(0, s_ - s1); tp = 1 - .30 * (over / ext) ** 1.6; W0 = (W_ * .93 * (1 - .10 * np.exp(-t * 14))) * tp; ang = np.radians(74) * ph; R_ = np.zeros((nu, nw))
    x_ = W0[:, None] * np.sin(ang) / np.sin(np.radians(74)); y_ = T_[:, None] - W0[:, None] * .62 * (1 - np.cos(ang)) + .007 - ov ** 2 * 1.5 - .040 * np.exp(-t * 11)[:, None] - .012 * np.abs(ph) ** 5 * np.exp(-over / .05)[:, None]
    gp = np.stack(np.meshgrid(ph * 2.0 + fi * 7, t * .8, indexing='ij'), -1).transpose(1, 0, 2); q3 = np.concatenate([gp, np.zeros(gp.shape[:2] + (1,))], -1).reshape(-1, 3); rid = fbm(q3 * [1, .10, 1], 5, 3, seed=60 + fi).reshape(nu, nw); lum_ = fbm(q3, 2.2, 3, seed=70 + fi).reshape(nu, nw); gr_ = np.cos(t * 26 + 1.5 * lum_[:, nw // 2])[:, None]; y_ = y_ + rid * .0065 + lum_ * .004 + gr_ * .0011
    P_ = a + d * sx[..., None] + sd * (x_ + np.interp(on_, st, shf)[:, None])[..., None] + up * y_[..., None]; th = (.008 + .010 * np.clip(over / ext, 0, 1))[:, None] * (1 - .5 * np.abs(ph)[None] ** 4); Q_ = P_ - up * (th * np.cos(ang))[..., None] - sd * (th * np.sin(ang))[..., None]
    vv = np.concatenate([P_.reshape(-1, 3), Q_.reshape(-1, 3)]); id_ = lambda k_, i_, j_: k_ * nu * nw + i_ * nw + j_; I, K = np.meshgrid(np.arange(nu - 1), np.arange(nw - 1), indexing='ij'); I, K = I.ravel(), K.ravel(); qd = lambda *z: np.stack(z, 1); Q4 = [qd(id_(0, I, K), id_(0, I, K + 1), id_(0, I + 1, K + 1), id_(0, I + 1, K)), qd(id_(1, I, K), id_(1, I + 1, K), id_(1, I + 1, K + 1), id_(1, I, K + 1))]
    i_ = np.arange(nu - 1); j_ = np.arange(nw - 1); e_ = nu - 1; Q4 += [qd(id_(0, i_, 0 * i_), id_(0, i_ + 1, 0 * i_), id_(1, i_ + 1, 0 * i_), id_(1, i_, 0 * i_)), qd(id_(0, i_, 0 * i_ + nw - 1), id_(1, i_, 0 * i_ + nw - 1), id_(1, i_ + 1, 0 * i_ + nw - 1), id_(0, i_ + 1, 0 * i_ + nw - 1)), qd(id_(0, 0 * j_ + e_, j_), id_(0, 0 * j_ + e_, j_ + 1), id_(1, 0 * j_ + e_, j_ + 1), id_(1, 0 * j_ + e_, j_))]
    ff = tri(np.concatenate(Q4)); nn = fnormals(vv, ff[:20]).sum(0); ff = ff if nn @ up > 0 else ff[:, ::-1]; tt = np.repeat(t[:, None], nw, 1).ravel(); vv, ff, tt = weld(vv, ff, 1e-6, (np.r_[tt * .65, .75 + tt * .25],)); NP.append((vv, ff, tt, f + '3'))
o = 0; fs = []
for q in NP: fs.append(q[1] + o); o += len(q[0])
nV, nF, nT = np.concatenate([q[0] for q in NP]), np.concatenate(fs), np.concatenate([q[2] for q in NP])
# ---- low mesh
lv, lf = decimate(V, F, 23500); ln = vnormals(lv, lf); parts = [(lv, lf, ln, np.zeros(len(lv)))]; wl = [Wt[cKDTree(V).query(lv)[1]]]
for a, c, _, g in NP: a, c = decimate(a, c, 800); w = np.zeros((len(a), len(names))); w[:, names.index(g)] = 1; parts.append((a, c, vnormals(a, c), np.ones(len(a)))); wl.append(w)
o, fs = 0, []
for p in parts: fs.append(p[1] + o); o += len(p[0])
lv, lf, ln, lk = np.concatenate([p[0] for p in parts]), np.concatenate(fs), np.concatenate([p[2] for p in parts]), np.concatenate([p[3] for p in parts]); lw = trim(np.concatenate(wl))
q = lv.copy(); low_ = q[:, 2] < -.35; q[low_, 2] = -.35 + (q[low_, 2] + .35) * .30; m, f, uv = atlas(q * np.where(lk > 0, 1.25, 1)[:, None], lf, ln, S, 6 if S > 1024 else 3, cost=16., ndw=.5); v, n, k, w = lv[m], ln[m], lk[m], lw[m]; print('low tris', len(f))
# ---- bake: the photograph comes through its own uv
key = np.unique(np.c_[F.ravel(), np.round(UVc.reshape(-1, 2) * 1e5).astype(np.int64)], axis=0, return_index=True, return_inverse=True); i, inv = key[1], key[2].ravel(); sv = F.ravel()[i]; suv = UVc.reshape(-1, 2)[i]; HV = np.concatenate([V[sv], nV]); HF = np.concatenate([inv.reshape(-1, 3), nF + len(sv)]); z0 = lambda a, b=0.: np.concatenate([a, np.full((len(nV),) + a.shape[1:], b)])
at = dict(uvp=z0(suv), vein=z0(H['hand_high_vein'][sv].astype(float)), nail=np.concatenate([np.zeros(len(sv)), nT]), isn=z0(np.zeros(len(sv)), 1.)); B = bake(v, f, uv, n, HV, HF, S, .030, at, ao=48, ao_dist=.5, Nhi=np.concatenate([N[sv], vnormals(nV, nF)])); np.savez(D + '/bake_info.npz', S=S)
m = B['mask']; yx = np.nonzero(m); g = lambda a: B[a][yx].astype(float); p, no, ao = g('pos'), g('on'), np.clip(g('ao'), 0, 1); x, y, z = p.T; T3 = lambda img, tile, off=(0, 0, 0): triplanar(img, p.astype(np.float32), no.astype(np.float32), tile, off=off)
def put(a): r = np.zeros((S, S) + a.shape[1:], np.float32); r[yx] = a; return r
import glob
PH = photo(sorted(glob.glob(D + '/photo_*.png'))[0]); u = g('uvp'); hP, wP = PH.shape[:2]; print('photo', PH.shape)
from scipy import ndimage as nd
_t = UVc.reshape(-1, 3, 2).astype(float); _im, pm = raster(_t, np.zeros((_t.shape[0] * 3, 1), np.float32), np.arange(_t.shape[0] * 3).reshape(-1, 3), wP); pm = nd.binary_erosion(pm, iterations=2); _ix = nd.distance_transform_edt(~pm, return_distances=False, return_indices=True); PH = PH[_ix[0], _ix[1]]; pw = pm.astype(np.float32); _bl = blur
def blur(a, s_): w_ = _bl(pw, s_) + 1e-3; return _bl(a * (pw[..., None] if a.ndim == 3 else pw), s_) / (w_[..., None] if a.ndim == 3 else w_) if a.shape[:2] == pw.shape else _bl(a, s_)
Lp = lum(PH); lo = blur(PH, 70 * wP / 4096); sm = lambda im: sample(im, u[:, 0] * wP, (1 - u[:, 1]) * hP); k_ = wP / 4096
c = sm(PH / (lum(lo)[..., None] ** .7 + .01)); fine = sm(Lp - blur(Lp, 5 * k_)) / (sm(blur(Lp, 40 * k_)) + .02); med = sm(np.where(pm, blur(Lp, 5 * k_) - blur(Lp, 45 * k_), 0)) / (sm(blur(Lp, 45 * k_)) + .02); rd = sm(blur(PH[..., 0] / (PH[..., 1] + .01), 4 * k_)); rd = (rd - np.median(rd)) / (np.std(rd) + 1e-6)
isn = g('isn') > .5; nail = g('nail'); vein = g('vein'); n1, n2, n3 = fbm(p, 1.6, 4, seed=21), fbm(p, 6, 4, seed=22), fbm(p, 24, 3, seed=23)
HORN = tilecrop(photo(W + '/acg/horn.png'), 110, 190, 260, 280); gr = norm01(gray(W + '/acg/SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', 1024)); soil = photo(W + '/acg/Ground054/Ground054_2K-JPG_Color.jpg', 1024); horn = HORN; lea = gray(W + '/acg/Leather008/Leather008_2K-JPG_Color.jpg', 1024); g1, g2 = np.clip(.5 + .9 * fbm(p, 3.2, 5, seed=51), 0, 1), np.clip(.5 + .8 * fbm(p, 14, 4, seed=52) + .25 * (T3(gr, .5, (.3, .1, .7)) - .5), 0, 1)
c = c / np.median(lum(c)[~isn]); L = lum(c)[:, None]; skin_ = mix(c, L * np.array([1.05, 1.0, .90]), np.full(len(c), .58)) * np.array([.215, .180, .150]) * 1.0
skin_ *= (1 + np.clip(fine * 2.2, -.45, .35) + np.clip(med * .9, -.40, .25))[:, None]; skin_ = mix(skin_, skin_ * np.array([1.0, .68, .66]), np.clip(rd * .5, 0, 1) * .6)
# dead: wine-dark fingertips and heel of the hand, bloodless joints, brown age spots and peeling patches
tip = np.zeros(len(p))
for f_, q in J.items():
    for a, r in ((3, .30), (2, .16)): tip = np.maximum(tip, np.exp(-(np.linalg.norm(p - q[a], axis=1) / r) ** 2) * (1 if a == 3 else .55))
skin_ = mix(skin_, skin_ * np.array([.36, .235, .25]), np.clip(tip * (.75 + .5 * n2), 0, 1) * .9); skin_ = mix(skin_, skin_ * np.array([.66, .50, .53]), sstep(.05, .35, n1 + .3 * n2) * .65 * (1 - tip)); spots = sstep(.42, .50, fbm(p, 11, 3, seed=40)) * sstep(-.1, .4, no[:, 1]); skin_ = mix(skin_, skin_ * np.array([.50, .38, .30]), spots * .6)
pl = sstep(.30, .36, n2 + .4 * n3 - .1) * sstep(-.1, .2, n1 + .2); edge = np.exp(-((n2 + .4 * n3 - .1 - .33) / .022) ** 2) * sstep(-.1, .2, n1 + .2); skin_ = mix(skin_, skin_ * np.array([1.05, .72, .66]), pl * .45); skin_ = mix(skin_, np.array([.30, .26, .20]) * (.6 + .6 * g2[:, None]), edge * .45)
vs = np.clip(vein, 0, 1); skin_ = mix(skin_, skin_ * np.array([.52, .53, .66]), vs * .75)
# earth in every crease, rubbed into the tips, thick on the forearm that comes out of the ground
so = T3(soil, 1.0) * .34; crease = np.clip(-(fine * 1.6 + med * .8), 0, 1); dirt = np.clip(crease * .75 + (1 - ao) * 1.15 + sstep(.30, -.70, z) * (.15 + 1.0 * g2) + tip * .55 * g2 + sstep(.60, .85, g1) * .45, 0, 1); col = mix(skin_, so * (.7 + .5 * g2[:, None]), dirt * .85)
blood = np.array([.050, .0085, .0065]) * (1 + 1.2 * g2[:, None]); bz = np.clip(sstep(.48, .75, tip * (.45 + .8 * g1) + .22 * n2), 0, 1); col = mix(col, blood, bz * .85); rough = mix(.66 + .16 * dirt - .10 * tip, .34, bz)
hn = T3(horn, .45); hn = hn / lum(hn).mean(); hn = mix(hn, lum(hn)[:, None], np.full(len(p), .55)) * np.array([.098, .080, .060]); under = sstep(.7, .9, nail); nb = hn * (.55 + .7 * g2[:, None]) * (.6 + .4 * sstep(.05, .5, nail)[:, None]); nb = mix(nb, so * .4, np.clip(np.maximum(under, sstep(.8, .3, ao)) + sstep(.18, .04, nail), 0, 1)); nb = mix(nb, blood, np.clip(under * .5 + sstep(.55, .8, g1) * .7, 0, 1) * .8)
col = np.where(isn[:, None], nb, col); rough = np.where(isn, .40 + .25 * g2, rough); col = col * (.45 + .55 * ao[:, None] ** 1.2); print('luma median', np.median(lum(col)[~isn]))
hh = np.where(isn, (T3(HORN[..., 1], .45) - .1) * .25, np.clip(fine, -.35, .35) * .055 + (T3(lea, .55) - .5) * .05 + g2 * dirt * .03 - edge * .02 + pl * -.01); nr = add_detail(B['nrm'].copy(), h2n(put(hh), 9.0 * S / 2048) * m[..., None])
from scipy import ndimage as nd
ix = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); dl = lambda a: a[ix[0], ix[1]]; save(D + '/A_base.png', dl(put(np.clip(col, .002, .9)))); save(D + '/A_normal.png', dl(nr) * .5 + .5, False); save(D + '/A_orm.png', dl(np.stack([put(ao), put(np.clip(rough, .05, 1)), np.zeros((S, S), np.float32)], -1)), False)
np.savez(D + '/low.npz', A_v=v, A_f=f, A_uv=uv, A_n=n, A_g=k); np.savez(D + '/rig.npz', names=np.array(names), body_v=v, body_f=f, body_uv=uv, body_n=n, body_w=w, body_mat=k[f].min(1).astype(int))
