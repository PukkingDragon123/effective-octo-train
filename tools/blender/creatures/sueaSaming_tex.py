# sueaSaming, step 2 (system python): low meshes, two atlases (head + hands, body), native bakes, tiger photographs projected
# through landmark warps, fur cards -> <work>/tg/low.npz + PNGs. Photographs: see docs/credits/creatures.md.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
D = W + '/tg'; SC = 1.30; S = int(os.environ.get('TS', 2048)); HINGE = np.array([1.038, .990])
b = np.load(D + '/body.npz'); V, F, V0 = b['V'], b['F'], b['V0']
for _s in (1, -1): V = relax_fold(V, F, (.094, 1.094, 1.001), .046, _s)      # a small torn fold on each cheekbone
N = vnormals(V, F); rng = np.random.RandomState(3)
MH = W + '/../hum/packs/'

# ------------------------------------------------------------------ masks on the high mesh
def jaw_mask(V0):
    """1 on the lower jaw (lioness space): everything under the line hinge - mouth corner - lips"""
    x, y, z = V0.T; ln = interp(y, [(.95, 1.085), (1.03, 1.040), (1.125, .968), (1.4, .966)]); soft = interp(y, [(1.0, .030), (1.10, .018), (1.135, .0015)]); return sstep(-1, 1, (ln - z) / soft) * sstep(.985, 1.075, y - (z - .95) * .25)
jaw = jaw_mask(V0) * (V[:, 2] > .6)
Ah = adj(F, len(V)); _d = V.copy()
for _ in range(3): _d = smooth(Ah, _d, 12, .9)
cav = smooth(Ah, ((V - _d) * N).sum(1), 3); print('cavity', np.percentile(cav, [2, 50, 98]))
def closed(p, j, a=np.radians(22)):
    y, z = p[:, 1] - HINGE[0], p[:, 2] - HINGE[1]; q = p.copy(); c, s = np.cos(a * j), np.sin(a * j); q[:, 1] = HINGE[0] + y * c - z * s; q[:, 2] = HINGE[1] + y * s + z * c; return q
bv = BVH(V, F); cand = (V0[:, 1] > 1.03) & (np.abs(V[:, 0]) < .075) & (V[:, 2] > .8) & (V[:, 2] < 1.05); i = np.nonzero(cand)[0]; o = V[i] + N[i] * 1e-3; up = bv.rays(o, np.repeat([[0, 0, 1.]], len(i), 0), 0, .16)[0] < .155; dn = bv.rays(o, np.repeat([[0, 0, -1.]], len(i), 0), 0, .16)[0] < .155
lf, rt = [bv.rays(o, np.repeat([[k_, 0, 0.]], len(i), 0), 0, .20)[0] < .195 for k_ in (1, -1)]     # inside = roof, floor and both cheeks: not the chin, not the snarl folds
mouth = np.zeros(len(V)); mouth[i] = up & dn & lf & rt; mouth = smooth(Ah, mouth, 6); red = b['lc'][:, 0] - b['lc'][:, 1]; nosepad = sstep(.10, .25, red) * (V0[:, 1] > 1.2) * (V0[:, 2] > 1.02)

# ------------------------------------------------------------------ low meshes
def cut_paw(V, F): c = V[F].mean(1); return F[~((c[:, 2] < float(b['top'])) & (c[:, 1] > .3) & (c[:, 1] < .9))]
Fh = cut_paw(V, F); vh, fh = compact(V, Fh)
def low_body(n, k): return decimate(vh, fh, n, [(-2, .8), (-1.0, .8), (-.8, 1), (.78, 1), (.98, k), (2, k)])
hv, hf = b['hv'], b['hf']
def parts(nb, nh, k, tooth):
    v, f = low_body(nb, k); n = vnormals(v, f); a, c = decimate(hv, hf, nh); an = vnormals(a, c); L = [('body', v, f, n), ('handR', a, c, an), ('handL', a * [-1, 1, 1], c[:, ::-1], an * [-1, 1, 1])]
    tv, tf, tl, T_ = b['tv'], b['tf'], b['tl'], []
    for l in np.unique(tl):
        ff = tf[tl[tf[:, 0]] == l]; vv, ff = compact(tv, ff)
        if vv[:, 2].max() < .3 and vv[:, 1].mean() > 0: continue                                 # the front claws are placed on the fingers instead
        kind = 'claw' if vv[:, 2].max() < .3 else 'tongue' if len(vv) == 1684 else 'tooth'; q, r = decimate(vv, ff, tooth.get(kind, 60)); T_.append((kind, q, r, vnormals(q, r)))
    cl = next(l for l in np.unique(tl) if 'x' and (lambda z: z[:, 2].max() < .3 and z[:, 1].mean() > .6 and z[:, 0].min() > 0)(tv[tl == l])); vv, ff = compact(tv, tf[tl[tf[:, 0]] == cl]); vv, ff = decimate(vv, ff, tooth['claw'])
    base = vv[vv[:, 1] < vv[:, 1].min() + .012].mean(0); L0 = vv[:, 1].max() - vv[:, 1].min()
    for f_ in 'imrpt':
        J = b['J_' + f_]; d = J[3] - J[2]; d /= np.linalg.norm(d); up = np.array([0, 0, 1.]) - d * d[2]; up /= np.linalg.norm(up); sd = np.cross(d, up); q = (vv - base) * (.95 if f_ != 'p' else .78); q[:, 0] *= 1.35; own = hv - J[2]; al = own @ d; rd = np.linalg.norm(own - al[:, None] * d, axis=1); tipL = al[(rd < .012) & (al > 0) & (al < np.linalg.norm(J[3] - J[2]) + .02)].max(); w = J[2] + d * (tipL - .011) + up * .0040 + (q[:, :1] * sd + q[:, 1:2] * d + q[:, 2:] * up)
        for m in (1, -1): r = ff if m > 0 else ff[:, ::-1]; q2 = w * [m, 1, 1]; r = r if (np.einsum('ij,ij->i', vnormals(q2, r), q2 - q2.mean(0)).mean() > 0) else r[:, ::-1]; T_.append(('fclaw' + ('R' if m > 0 else 'L') + f_, q2, r, vnormals(q2, r)))
    return L, T_
def build(nb, nh, k, tooth, tag):
    L, T_ = parts(nb, nh, k, tooth); _, bv_, bf_, bn_ = L[0]; head = bv_[bf_].mean(1)[:, 1] > .80; A_, B_ = [], []
    for n, v, f, nr in L[1:] + T_: A_.append((n, v, f, nr))
    def cat(X):
        o = 0; v, f, n, g = [], [], [], []
        for nm, a, c, r in X: v.append(a); f.append(c + o); n.append(r); g += [nm] * len(a); o += len(a)
        return np.concatenate(v), np.concatenate(f), np.concatenate(n), np.array(g)
    a = compact(bv_, bf_[head], bn_); c = compact(bv_, bf_[~head], bn_); X = cat([('head', a[0], a[1], a[2])] + A_); Y = (c[0], c[1], c[2], np.array(['body'] * len(c[0]))); R = {}
    for nm, (v, f, n, g), sc in (('A', X, None), ('B', Y, None)):
        s = np.ones(len(v))
        if nm == 'A':
            fr = sstep(.93, 1.08, v[:, 1]) * (g == 'head'); s = .72 + .55 * fr; s[np.char.startswith(g, 'hand')] = .78; s[g == 'tooth'] = 1.35; s[g == 'tongue'] = .8; s[np.char.find(g, 'claw') >= 0] = 1.2; s[g == 'claw'] = .7
            # one size per part, so that charts are not distorted: the head is cut into front and back pieces
            s = np.where(g == 'head', 1.0, s)
        m, ff, uv = atlas(v, f, n, S, 7 if S > 1024 else 4, s, cost=10.0); R[nm] = dict(v=v[m], f=ff, uv=uv, n=n[m], g=g[m]); print(tag, nm, 'verts', len(m), 'tris', len(ff))
    return R
np.savez(D + '/jaw.npz', p=V[::3], j=jaw[::3])
LOW = build(24000, 7600, 1.55, dict(claw=90, tongue=260, tooth=110), 'lod0')

# ------------------------------------------------------------------ bakes
hvL = hv * [-1, 1, 1]; hfL = hf[:, ::-1]; mats = np.concatenate([np.zeros(len(vh)), np.ones(2 * len(hv))])
def hi_all():
    T_ = [(q[1], q[2]) for q in PARTS]; vs = [vh, hv, hvL] + [t[0] for t in T_]; fs, o = [], 0
    for v, f in [(vh, fh), (hv, hf), (hvL, hfL)] + T_: fs.append(f + o); o += len(v)
    return np.concatenate(vs), np.concatenate(fs)
sel = np.unique(Fh); at = dict(jaw=jaw[sel], mouth=mouth[sel], nose=nosepad[sel], scar=b['g'][sel], cav=cav[sel], lc=b['lc'][sel])
# teeth, tongue and claws carry the lioness texture colours; they are baked from their own full meshes
tv, tf, tc = b['tv'], b['tf'], b['tc']; oc = (vnormals(V, F), )
PARTS = [(g, *compact(LOW['A']['v'], LOW['A']['f'][(LOW['A']['g'] == g)[LOW['A']['f'][:, 0]]])) for g in np.unique(LOW['A']['g']) if g not in ('head', 'handL', 'handR')]
HV, HF = hi_all(); pad = lambda a, fill=0.: np.concatenate([a, np.full((len(HV) - len(a),) + a.shape[1:], fill)]); hand_a = np.zeros(len(HV)); hand_a[len(vh):len(vh) + 2 * len(hv)] = 1; part_a = np.zeros(len(HV)); part_a[len(vh) + 2 * len(hv):] = 1
kd = cKDTree(tv); pc = np.zeros((len(HV), 3)); i0 = len(vh) + 2 * len(hv); pc[i0:] = tc[kd.query(HV[i0:])[1]]; kind = np.zeros(len(HV)); o = i0
for g, v, f in PARTS: kind[o:o + len(v)] = 1 if g == 'tooth' else 2 if g == 'tongue' else 3; o += len(v)
attrs = {k: pad(v) for k, v in at.items()}; attrs.update(hand=hand_a, part=part_a, pc=pc, kind=kind)
_a = adj(hf, len(hv)); _n = vnormals(hv, hf); hc1, hc2 = ((smooth(_a, hv, 4, .6) - hv) * _n).sum(1), ((smooth(_a, hv, 50, .6) - hv) * _n).sum(1); q_ = hv[:, 2] < .16; hc1, hc2 = np.clip(hc1 / hc1[q_].std(), -4, 4), np.clip(hc2 / hc2[q_].std(), -4, 4); k1a, k2a = np.zeros(len(HV)), np.zeros(len(HV)); k1a[len(vh):i0] = np.r_[hc1, hc1]; k2a[len(vh):i0] = np.r_[hc2, hc2]; attrs.update(k1=k1a, k2=k2a)
BK = {}
for nm in 'AB':
    r = LOW[nm]
    # body and hands take their detail from the sculpt with a wide cage, teeth and claws from themselves
    BK[nm] = bake(r['v'], r['f'], r['uv'], r['n'], HV, HF, S, .010, attrs, ao=40, ao_dist=.28)

# ------------------------------------------------------------------ photographs
P0 = photo(W + '/photos/spec0.jpg')
from scipy import ndimage as nd
_l, _s = lum(P0), (P0.max(-1) - P0.min(-1)) / (P0.max(-1) + 1e-4); _w = (P0[..., 2] > P0[..., 0] * .90) & (_l > .07); _w[620:] = False; _lb, _n = nd.label(nd.binary_opening(_w, iterations=2)); _k = np.unique(np.r_[_lb[0], _lb[:560, 0], _lb[:540, -1], _lb[500, 700:850], _lb[540, 1000:1080]]); _bg = np.isin(_lb, _k[_k > 0]); P0 = fill_bg(P0, _bg, 4); save(D + '/dbg_side.png', P0); P1 = photo(W + '/photos/w2_19.jpg'); fur = np.asarray(Image.open(W + '/tex/thead_3.png').convert('RGBA'), np.float32) / 255 if False else None
from PIL import Image
fr_ = np.asarray(Image.open(W + '/tex/thead_3.png').convert('RGBA').crop((90, 700, 300, 850)), np.float32) / 255; furd = (fr_[..., :3].mean(-1) * fr_[..., 3]); furd = furd - blur(furd, 14); furd = np.concatenate([np.concatenate([furd, furd[:, ::-1]], 1), np.concatenate([furd[::-1], furd[::-1, ::-1]], 1)]); furd = furd / (np.abs(furd).max() + 1e-6)
SIDE = [((1.317, 1.000), (170, 332)), ((1.175, 1.095), (236, 262)), ((1.20, .885), (232, 378)), ((1.00, 1.14), (322, 208)), ((1.04, 1.28), (338, 138)), ((1.06, 1.00), (322, 300)), ((.80, 1.215), (442, 152)), ((.86, .90), (405, 335)), ((.47, 1.195), (578, 150)), ((.25, 1.12), (668, 188)), ((0, 1.10), (775, 190)),
        ((-.25, 1.10), (860, 163)), ((-.53, 1.09), (985, 145)), ((-.72, 1.03), (1122, 205)), ((-.76, .80), (1118, 330)), ((-.58, .75), (1068, 325)), ((-.42, .57), (1040, 402)), ((-.40, .74), (990, 385)), ((-.20, .79), (900, 420)), ((0, .70), (800, 448)), ((.25, .60), (690, 452)), ((.68, .80), (506, 432)), ((.72, .95), (478, 345)), ((.62, .86), (555, 380)), ((.44, .64), (645, 440)),
        ((.60, .56), (545, 490)), ((.48, .56), (625, 480)), ((.595, .40), (505, 540)), ((.485, .40), (560, 575)), ((.58, .22), (462, 610)), ((.495, .22), (500, 645)), ((.60, .10), (455, 680)), ((-.65, .45), (1092, 435)), ((-.60, .55), (1085, 400)), ((-.87, .37), (1135, 470)), ((-.80, .36), (1115, 465)), ((-.87, .18), (1165, 525)), ((-.80, .18), (1135, 520)), ((-.80, .03), (1160, 560)),
        ((.1, .92), (735, 320)), ((-.3, .95), (930, 285)), ((.35, .95), (640, 310))]
TAIL = [((-.78, 1.0), (1140, 215)), ((-1.0, .80), (1143, 300)), ((-1.20, .52), (1146, 390)), ((-1.38, .33), (1175, 480)), ((-1.44, .33), (1222, 500)), ((-.80, .94), (1138, 235))]
FACE = [((0, .985), (1277, 742)), ((0, .893), (1275, 868)), ((0, .945), (1276, 797)), ((0, 1.24), (1284, 447)), ((0, 1.095), (1278, 590)), ((0, 1.16), (1281, 510)), ((0, 1.04), (1277, 665))]
for x, z, px, py in ((.072, 1.095, 82, 599), (.047, 1.093, 57, 612), (.098, 1.098, 107, 592), (.135, 1.02, 180, 700), (.075, 1.21, 105, 470), (.150, 1.283, 215, 414), (.188, 1.20, 232, 500), (.13, 1.19, 178, 486), (.065, .955, 120, 780), (.035, .985, 52, 732), (.05, .905, 85, 850), (.10, .93, 165, 800), (.13, 1.10, 178, 590)):
    FACE += [((x, z), (1278 - px, py)), ((-x, z), (1278 + px, py))]
def L_(l): return [a for a, _ in l], [c for _, c in l]
def side_col(p, n):
    q = p[:, 1:].copy(); s = np.sign(p[:, 0]); n1 = fbm(p, 3.0, 2, seed=11); n2 = fbm(p, 3.0, 2, seed=12); q += np.stack([n1, n2], 1) * .035 * np.where(s < 0, 1, -.35)[:, None]   # the two flanks are not mirror twins
    tl = sstep(-.76, -.84, p[:, 1]) * (p[:, 2] > interp(p[:, 1], [(-1.5, -.1), (-.95, .45), (-.80, .80), (-.75, .95)])); a = warp2(*L_(SIDE), q); t = warp2(*L_(TAIL), q); a = np.where((tl > .5)[:, None], t, a); c = sample(P0, a[:, 0], a[:, 1]); x, y, z = p.T; ax_ = np.abs(x)
    # chest: a side view smears over it, so it takes the pale, barred fur of the photographed chest and shoulder, unrolled from the midline
    q2 = np.stack([.775 - .62 * ax_ + .022 * n1, z + .10 * ax_ + .03 * n2], 1); b_ = warp2(*L_(SIDE), q2); cc = sample(P0, b_[:, 0], b_[:, 1]); w1 = sstep(.25, .70, n[:, 1] - .35 * np.maximum(n[:, 2], 0)) * sstep(.56, .64, y) * sstep(.98, .90, z) * sstep(.50, .58, z); c = mix(c, cc, w1)
    # forelegs: that animal's are plain; the barred lower hind leg of the same photograph is laid over them
    zl = np.array([.80, .66, .56, .46, .36, .26, .16]); cx = np.interp(-z, -zl, [1080, 1083, 1088, 1094, 1116, 1132, 1144]); cy = np.interp(-z, -zl, [300, 338, 372, 408, 446, 478, 505]); yc = np.interp(-z, -zl, [.55, .545, .54, .535, .53, .53, .54]); hw = np.interp(-z, -zl, [44, 42, 38, 31, 24, 20, 17]); rl = np.interp(-z, -zl, [.12, .10, .085, .075, .065, .055, .05])
    k_ = np.clip((yc - y) / rl + .10 * n1, -.92, .92); s2 = np.where(s < 0, 11, 0); fl = sample(P0, cx + k_ * hw, cy + s2 + 10 * n2 + 6 * k_); w2 = sstep(.76, .62, z + .08 * n1) * (y > .30) * (y < .80); return mix(c, fl, w2 * .92)
def face_col(p, j):
    c = closed(p, j); a = warp2(*L_(FACE), c[:, [0, 2]]); return sample(P1, a[:, 0], a[:, 1])

skinsrc = photo(MH + 'makehuman_system_assets_cc0/skins/old_asian_male/old_lightskinned_male_diffuse2.png'); SK1 = tilecrop(skinsrc, 338, 1472, 136, 196); SK1 = SK1 / (blur(np.pad(SK1, ((60, 60), (60, 60), (0, 0)), mode='wrap'), 18)[60:-60, 60:-60] + 1e-4) * SK1.mean((0, 1)); LEA = gray(W + '/acg/Leather008/Leather008_2K-JPG_Color.jpg', 1024)
lk = photo(W + '/acg/Ground054/Ground054_2K-JPG_Color.jpg', 1024); hornt = tilecrop(photo(W + '/acg/horn.png'), 110, 190, 260, 280); gr = norm01(blur(gray(W + '/acg/SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', 1024), 2))


def lie(p):
    """which way the hair points: back along the trunk, down the limbs and the chest, away from the nose"""
    x, y, z = p.T; d = np.stack([0 * x, -np.ones(len(p)), np.full(len(p), -.42)], 1); leg = sstep(.74, .58, z); d = mix(d, np.array([0, -.22, -1.]), leg); ch = sstep(.60, .74, y) * sstep(1.0, .9, z) * (y < 1.0); d = mix(d, np.stack([.35 * np.sign(x), 0 * x - .15, 0 * x - 1.], 1), ch); tl = (y < -.80) * (z > .30); d = np.where(tl[:, None], np.array([0, -.75, -.65]), d); hd = sstep(.96, 1.04, y) * (z > .82)
    h_ = p - np.array([0, 1.30, 1.0]); h_ = h_ / (np.linalg.norm(h_, axis=1, keepdims=True) + 1e-6); d = mix(d, h_, hd); w = np.stack([fbm(p, 3.5, 3, seed=61), fbm(p, 3.5, 3, seed=62), fbm(p, 3.5, 3, seed=63)], 1) * .55 + np.stack([fbm(p, 13, 2, seed=64), fbm(p, 13, 2, seed=65), fbm(p, 13, 2, seed=66)], 1) * .30; return d + w
def comb(nm, p, n, src, K):
    """line integral of `src` (S x S) along the lie of the hair"""
    m = BK[nm]['mask']; yx = np.nonzero(m); P = np.zeros((S, S, 3), np.float32); P[yx] = p; ok = m.astype(np.float32); d = lie(p); d -= n * (d * n).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    def grad(ax):
        a, b_ = np.roll(P, -1, ax), np.roll(P, 1, ax); oa, ob = np.roll(ok, -1, ax) * ok, np.roll(ok, 1, ax) * ok; g_ = ((a - P) * oa[..., None] + (P - b_) * ob[..., None]) / np.maximum(oa + ob, 1)[..., None]; return g_[yx]
    U, Vv = grad(1), grad(0); a, b_, c = (U * U).sum(1), (U * Vv).sum(1), (Vv * Vv).sum(1); det = a * c - b_ * b_ + 1e-16; e, f = (U * d).sum(1), (Vv * d).sum(1); du, dv = (c * e - b_ * f) / det, (a * f - b_ * e) / det; l = np.hypot(du, dv) + 1e-9; vel = np.zeros((S, S, 2), np.float32); vel[yx] = np.stack([du / l, dv / l], 1); acc = np.zeros(len(p), np.float32); tot = np.zeros(len(p), np.float32)
    for sg in (1, -1):
        X, Y = yx[1].astype(np.float32), yx[0].astype(np.float32); al = np.ones(len(p), bool)
        for k in range(K):
            xi, yi = np.clip(np.round(X).astype(int), 0, S - 1), np.clip(np.round(Y).astype(int), 0, S - 1); al &= m[yi, xi]; w_ = al * (1 - k / K); acc += w_ * src[yi, xi]; tot += w_; v_ = vel[yi, xi]; X, Y = X + sg * v_[:, 0], Y + sg * v_[:, 1]
    r_ = acc / np.maximum(tot, 1e-3); return (r_ - r_.mean()) / (r_.std() + 1e-6)
def compose(nm):
    r = BK[nm]; m = r['mask']; yx = np.nonzero(m); g = lambda k: r[k][yx]; p, n, ao = g('pos').astype(float), g('on').astype(float), np.clip(g('ao'), 0, 1); mm = m.astype(np.float32)
    put = lambda a: (lambda o: (o.__setitem__(yx, a), o)[1])(np.zeros((S, S) + a.shape[1:], np.float32)); T3 = lambda img, tile, off=(0, 0, 0): triplanar(img, p.astype(np.float32), n.astype(np.float32), tile, off=off)
    c = side_col(p, n); L = lum(c)
    if nm == 'A':
        w = sstep(.30, .62, n[:, 1] + .25 * n[:, 2]) * sstep(1.0, 1.09, p[:, 1]) + sstep(.985, 1.0, p[:, 1]) * (p[:, 2] > 1.19) * sstep(-.2, .1, n[:, 1]) * (np.abs(p[:, 0]) > .085); w = np.clip(np.maximum(w, g('jaw') * sstep(1.08, 1.16, p[:, 1])), 0, 1); fc = face_col(p, g('jaw')); fc = fc * np.array([.90, .97, .98]); c = mix(c, fc * .92, w)
        # behind the ears: black with the pale spot of the real animal
        eb = (p[:, 2] > 1.17) * (np.abs(p[:, 0]) > .085) * sstep(0, -.35, n[:, 1]) * sstep(.95, .97, p[:, 1]); c = mix(c, c * .16, eb); er = (p[:, 2] > 1.13) & (np.abs(p[:, 0]) > .085); c = np.where(er[:, None], np.stack([c[:, 0], np.minimum(c[:, 1], c[:, 0] * .74), np.minimum(np.maximum(c[:, 2], c[:, 0] * .42), c[:, 0] * .62)], 1), c)      # the grass behind the photographed ears tinted their rims
    L = lum(c)[:, None]; hue = c / (L + 1e-4)
    # crisper stripes: push the tone curve around the edge of the dark fur
    dark = sstep(.115, .035, L[:, 0]); c = mix(c, c * .45, dark * .9)
    # old, dusty animal: colour drained out of the coat, stripes gone brown
    c = mix(c, lum(c)[:, None] * np.array([1.06, 1.0, .88]), np.full(len(c), .26))
    if nm == 'B': l_ = lum(c); c = c * (np.where(l_ > .20, .20 + (l_ - .20) * .45, l_) / (l_ + 1e-4))[:, None]     # no bleached patches on the body
    if nm == 'B': l_ = lum(c); w_ = sstep(.1, -.35, n[:, 1]) * sstep(-.35, -.55, p[:, 1]) * sstep(.30, .40, p[:, 2]); c = mix(c, c * (np.minimum(l_, .085 + (l_ - .085) * .18) / (l_ + 1e-4))[:, None] * np.array([1.12, .98, .82]), w_ * (l_ > .085))     # the backs of the thighs were lit in the photograph
    c = c * np.array([.56, .425, .31]) + np.array([.008, .006, .0045])
    n1, n2, n3 = fbm(p, 5, 4, seed=31), fbm(p, 17, 4, seed=32), fbm(p, 45, 3, seed=33); f_ = T3(furd, .115) * .65 + T3(furd, .06, (.3, .7, .1)) * .45; rs = np.random.RandomState(5); ph_ = put(f_.astype(np.float32)); ph_ /= ph_.std() + 1e-6; s1 = comb(nm, p, n, rs.randn(S, S).astype(np.float32) * .8 + ph_ * .5, 13 * S // 2048 + 3); s2 = comb(nm, p, n, blur(rs.randn(S, S).astype(np.float32), 2.2 * S / 2048) * 6 + ph_, 24 * S // 2048 + 4); hair = np.clip(.62 * s1 + .60 * s2, -2.2, 2.2); bald = np.clip(g('hand') * sstep(.235, .150, p[:, 2]) + g('part') + (sstep(1.10, 1.20, p[:, 1]) * .75 if nm == 'A' else 0), 0, 1)
    c = c * (1 + f_[:, None] * .45) * (1 + .22 * n2[:, None]) * np.clip(1 + .20 * hair * (1 - bald), .45, 1.6)[:, None]
    # mange: bald, scabbed patches of grey skin on elbows, hips, spine, flank, neck
    sk = T3(SK1, .30); sk = sk / (sk.mean(0) + 1e-6) * np.array([.098, .066, .050]) * np.clip(1 + .22 * hair, .5, 1.6)[:, None]; sk = sk * (1 + .6 * n3[:, None])
    bony = sum(np.exp(-(np.linalg.norm((p - [np.sign(p[:, 0]) * x if False else 0, y, z]) * [0, 1, 1], axis=1) / r_) ** 2) for x, y, z, r_ in ((.17, .42, .66, .07), (.1, -.52, 1.06, .07), (.17, -.62, .86, .06), (.13, -.86, .40, .05), (.15, .10, .92, .13), (.1, .80, 1.10, .09), (.1, -.35, .92, .07))) if nm == 'B' else np.exp(-(np.linalg.norm((p - [0, .86, 1.08]) * [0, 1, 1], axis=1) / .08) ** 2)
    mg = sstep(.10, .34, n1 * .9 + n2 * .45 + bony * .50 - .20 + .035 * hair); mg = mg * (1 - g('hand')); c = mix(c, sk, mg * .74)
    # scars: hairless, pale-pink ridges with a dark core
    sc = g('scar'); c = mix(c, sk * np.array([1.7, 1.35, 1.25]), sstep(.45, .8, sc + .12 * n2) * .85); c = mix(c, sk * .45, sstep(.86, .99, sc) * .6)
    rough = .84 - .05 * hair; rough = mix(rough, .58, mg); wet = np.zeros(len(p)); hh = f_ * .3 + hair * .16 * (1 - .75 * mg)
    # earth on the legs and belly, darker toward the ground
    soil = T3(lk, .45) * .42; gm = T3(gr, .5); d = np.clip(sstep(.62, .05, p[:, 2]) * (.35 + .8 * gm) + sstep(-.5, -.95, n[:, 2]) * .4 * gm + (1 - ao) * .55 + sstep(.6, .9, gm) * .25, 0, 1); c = mix(c, soil, d * .62); rough = mix(rough, .92, d * .6)
    if nm == 'A':
        h = g('hand'); kn = g('kind'); pt = g('part') > .5; wr = p[:, 2]
        # hands: the coat thins at the wrist and ends in bare, leathery, human skin: chafed dark knuckles, dirt in every fold
        fade = np.clip(sstep(.235, .150, wr + .030 * n2 + .006 * hair) * h, 0, 1); hs = T3(SK1, .115); hs = hs / (hs.mean(0) + 1e-6); hs = np.clip(1 + (hs - 1) * 1.7, .3, 1.8) * np.array([.128, .086, .064]); hs = hs * (1 + .20 * n3[:, None] + .38 * n2[:, None]); bk_ = sstep(-.1, .5, n[:, 2]); hs = mix(hs, hs * np.array([.52, .40, .37]), bk_ * np.clip(g('k2') * -.60, 0, 1) * .95); hs = mix(hs, hs * np.array([.36, .27, .24]), np.clip(g('k1') * .55, 0, 1) * .95 + .16 * bk_ + .25 * sstep(.1, .5, n2)); hs = mix(hs, hs * np.array([1.35, 1.0, .95]), sstep(.2, -.6, n[:, 2]) * .5); c = mix(c, hs, fade * .93); c = mix(c, soil * .75, fade * np.clip((1 - ao) * 1.5 + sstep(.05, .0, wr) * .5, 0, 1) * .85); rough = mix(rough, .56, fade); hh = hh * (1 - fade) + fade * ((T3(LEA, .085) - .5) * .85 + (lum(hs) / .09 - 1) * .10)
        # lids, lips, nose: bare wet skin
        el = np.zeros(len(p))
        for e in b['eyec']: dd = np.linalg.norm(p - e, axis=1) / float(b['eyer']); el = np.maximum(el, sstep(1.20, 1.01, dd + .09 * n2 + .05 * n3))
        c = mix(c, sk * np.array([.66, .47, .42]), el * .72); c = mix(c, np.array([.045, .016, .013]), sstep(1.03, .99, np.min([np.linalg.norm(p - e, axis=1) / float(b['eyer']) for e in b['eyec']], 0)) * .9); rough = mix(rough, .34, el)
        mo = np.clip(g('mouth') * 1.6, 0, 1) * (1 - pt); gum = np.array([.115, .036, .032]) * (1 + .5 * n3[:, None] + .5 * n2[:, None]) * (.55 + .6 * T3(gr, .05)[:, None]); c = mix(c, gum, mo * .95); rough = mix(rough, .36, mo); lipz = np.clip(sstep(.015, .16, g('mouth')) * sstep(.95, .55, g('mouth')), 0, 1) * (1 - pt); c = mix(c, np.array([.016, .010, .009]) * (1 + .6 * n3[:, None]), lipz * .9); rough = mix(rough, .42, lipz)     # black cat lips
        ns = np.clip(g('nose') * 1.4, 0, 1) * (1 - pt); c = mix(c, np.array([.105, .048, .042]) * (.5 + .9 * T3(gr, .035)[:, None]), ns * .9); rough = mix(rough, .22, ns); hh = hh * (1 - ns) * (1 - mo)
        # teeth, tongue, claws
        pc_ = g('pc'); lc_ = lum(pc_)[:, None]; hn = T3(hornt, .035); hn = hn / (lum(hn).mean() + 1e-6); tip = 0
        tooth = (kn > .5) & (kn < 1.5) & pt; tongue = (kn > 1.5) & (kn < 2.5) & pt; claw = (kn > 2.5) & pt; base_ = lum(pc_)[:, None] * np.array([1.0, .80, .50]) * .75; stain = T3(gr, .022)[:, None]; tcol = base_ * .72 * (.55 + .55 * stain) * (.35 + .65 * ao[:, None] ** 1.2); c = np.where(tooth[:, None], tcol, c); c = np.where(tongue[:, None], np.array([.115, .046, .042]) * (.5 + 1.0 * T3(gr, .04)[:, None]), c); c = np.where(claw[:, None], lum(hn)[:, None] * np.array([.060, .050, .040]) * (1 + .5 * n3[:, None]), c); rough = np.where(tooth, .30, np.where(tongue, .28, np.where(claw, .42, rough))); hh = np.where(pt, 0, hh)
        # old blood: around the mouth, down the chin and throat, on the fingers and claws
        cl = closed(p, g('jaw')); bl = np.exp(-(((cl[:, 1] - 1.235) / .085) ** 2 + ((cl[:, 2] - .930) / .055) ** 2)) + .8 * sstep(.93, .83, p[:, 2]) * sstep(.95, 1.08, p[:, 1]) + h * sstep(.055, .0, wr) * .8 + claw * .5 + mo * .25 + tooth * .22; bl = np.clip(sstep(.42, .75, bl * (.37 + .9 * n1) + .60 * n2 + .22 * n3), 0, 1) * (1 - el); c = mix(c, np.array([.040, .0075, .0055]) * (1 + n3[:, None]), bl * .80); rough = mix(rough, .50, bl * .7)
    cv = g('cav'); c = c * np.clip(1 + np.where(cv < 0, cv * 260, cv * 70), .35, 1.22)[:, None]
    c = np.clip(c, .002, .9) * (.42 + .58 * ao[:, None]); out = {}
    H = put((hh * (S / 2048)).astype(np.float32)); nr = r['nrm'].copy(); nr = add_detail(nr, h2n(H, 1.9) * mm[..., None]); idx = None
    from scipy import ndimage as nd
    ix = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); dl = lambda a: a[ix[0], ix[1]]
    col = put(c.astype(np.float32)); save(f'{D}/{nm}_base.png', dl(col)); nn = dl(nr); save(f'{D}/{nm}_normal.png', nn * .5 + .5, False); save(f'{D}/{nm}_orm.png', dl(np.stack([put(ao.astype(np.float32)), put(np.clip(rough, .04, 1).astype(np.float32)), np.zeros((S, S), np.float32)], -1)), False); return col


COL = {k: compose(k) for k in 'AB'}
# colour under every high vertex near the surface, for the fur cards
def surf_col(P):
    q = np.concatenate([BK[k]['pos'][BK[k]['mask']][::7] for k in 'AB']); c = np.concatenate([COL[k][BK[k]['mask']][::7] for k in 'AB']); return c[cKDTree(q).query(P, workers=2)[1]]
np.savez(D + '/low.npz', **{f'{k}_{a}': LOW[k][a] for k in 'AB' for a in ('v', 'f', 'uv', 'n', 'g')}, HINGE=HINGE, SC=SC)
np.savez(D + '/surf.npz', p=np.concatenate([BK[k]['pos'][BK[k]['mask']][::7] for k in 'AB']), c=np.concatenate([COL[k][BK[k]['mask']][::7] for k in 'AB']))
