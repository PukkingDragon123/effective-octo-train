# khwaiThanu, step 2 (system python): trim sheet from scanned bamboo / rope / rust, cloth scraps, ember core bake, weights -> <work>/kt/rig.npz + PNGs
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
from PIL import Image
from scipy import ndimage as nd
D = W + '/kt'; S = int(os.environ.get('TS', 2048)); g = np.load(D + '/geo.npz'); A_ = W + '/acg/'; rng = np.random.RandomState(4); K = S // 16
rs = lambda a, w, h: np.asarray(Image.fromarray(a.astype(np.float32), mode='F').resize((w, h), Image.LANCZOS)) if a.ndim == 2 else np.stack([rs(a[..., i], w, h) for i in range(a.shape[2])], -1)
if 'trim' in sys.argv or len(sys.argv) < 2:
    bc, bh, br = photo(A_ + 'Bamboo001C/Bamboo001C_2K-JPG_Color.jpg'), gray(A_ + 'Bamboo001C/Bamboo001C_2K-JPG_Displacement.jpg'), gray(A_ + 'Bamboo001C/Bamboo001C_2K-JPG_Roughness.jpg')
    m = bh.mean(0); m = m - nd.gaussian_filter1d(m, 40); ed = [i for i in range(20, 2028) if m[i] == m[i - 20:i + 21].min() and m[i] < -.02]; print('culms', len(ed), np.diff(ed)[:12]); ed = np.array(ed)
    vv, uu = np.meshgrid((np.arange(S) + .5) / S, (np.arange(K) + .5) / K, indexing='ij')
    def pn(fu, fv, seed, o=4): R_ = fv / (2 * np.pi); q = np.c_[np.cos(vv.ravel() * 2 * np.pi) * R_, np.sin(vv.ravel() * 2 * np.pi) * R_, uu.ravel() * fu]; return fbm(q, 1.0, o, seed=seed).reshape(S, K)      # noise that wraps along the strip
    C_, H_, R_, E_ = np.zeros((S, S, 3), np.float32), np.zeros((S, S), np.float32), np.zeros((S, S), np.float32), np.zeros((S, S, 3), np.float32); lava = photo(A_ + 'Lava004/Lava004_2K-JPG_Emission.jpg', 1024); ash = photo(A_ + 'burned_ground_01/burned_ground_01_diff_2k.jpg', S)
    for c in range(12):
        k = [1, 3, 5, 7, 9, 12, 14, 17, 19, 20, 21, 10][c]; x0, x1 = ed[k] + 3, ed[k + 1] - 3; col = rs(bc[:, x0:x1], K, S); hh = rs(bh[:, x0:x1], K, S); L = lum(col); fib = L - blur(L, 6); node = np.clip((blur(L, 2) - blur(L, 60)) * -9, 0, 1); hh = hh - nd.gaussian_filter1d(hh, K / 3, axis=1)
        base = col / (lum(col).mean() + 1e-4) * np.array([.108, .074, .043]); base = base * (1 + np.clip(fib * 9, -.5, .5))[..., None]; a, b, d = pn(1.2, 5, 10 + c), pn(3, 22, 30 + c), pn(9, 70, 50 + c, 3); dirt = sstep(-.1, .5, a + .5 * b); base = mix(base, base * np.array([.55, .45, .36]), dirt * .8)
        cov = [.10, .16, .02, .24, .12, .08, .28, .18][c] if c < 8 else 1.2; ch = sstep(.05, .30, a * 1.1 + b * .55 + .20 * d + cov); sc = sstep(-.22, .10, a * 1.1 + b * .55 + cov); base = mix(base, base * np.array([.40, .26, .17]), sc * .9)
        # charcoal: split along the fibre, checked across it, ash on the high places
        sp_ = np.abs(pn(7, 9, 70 + c, 3)); ck = np.abs(pn(3.2, 46, 90 + c, 3)); crack = np.maximum(sstep(.075, .0, sp_), sstep(.055, .0, ck) * sstep(.25, .1, sp_)) * ch; al = rs(ash[:, (c * 97) % (S - K * 2):][:, :K * 2], K, S); coal = np.array([.0125, .0115, .0105]) * (.6 + .8 * al / (lum(al).mean() + 1e-4)) * (1 + np.clip(fib * 14, -.5, 1.2))[..., None]; ashy = sstep(.25, .55, b + .6 * d) * ch; coal = mix(coal, np.array([.085, .080, .074]) * (.6 + .7 * lum(al)[..., None] / (lum(al).mean() + 1e-4)), ashy * .45); base = mix(base, coal, ch); base = mix(base, base * .15, crack * .9)
        # resin: black, glassy runs
        rz = sstep(.32, .40, pn(2.4, 7, 110 + c, 4) + .18 * b); base = mix(base, np.array([.010, .0062, .0042]), rz * .93); ro = .50 + .15 * dirt + .38 * ch - .10 * (1 - ch) * np.clip(fib * 6, -1, 1); ro = mix(ro, .13, rz)
        h = hh * .9 * (1 - ch * .5) + fib * 1.2 + ch * (d * .10 + b * .06) - crack * .32 + rz * (.10 + .05 * a); sl = slice(c * K, (c + 1) * K); C_[:, sl], H_[:, sl], R_[:, sl] = base, h, ro
        # live embers in the deepest cracks of the burnt strips
        lv = lava[(np.arange(S) * 1) % 1024][:, (np.arange(K) + c * 71) % 1024]; hot = crack * sstep(.12, .42, pn(1.2, 6, 130 + c)) * (.75 if c >= 8 else .22); E_[:, sl] = lv * np.array([1.0, .55, .25]) * hot[..., None]
    def putc(c, col, h, ro): sl = slice(c * K, (c + 1) * K); C_[:, sl], H_[:, sl], R_[:, sl] = col, h, ro
    k = 2; x0, x1 = ed[k] + 8, ed[k + 1] - 8; L = lum(rs(bc[600:900, x0:x1], K, S // 4)); L = np.concatenate([L, L[::-1], L, L[::-1]]); fib = L / blur(L, 20) - 1; a, b = pn(1.5, 6, 200), pn(5, 40, 201); inn = np.array([.115, .072, .036]) * (1 + np.clip(fib * 4, -.6, .8))[..., None]; ch = sstep(-.15, .2, a + .4 * b); inn = mix(inn, np.array([.013, .011, .010]) * (1 + np.clip(fib * 5, -.6, 1))[..., None], ch * .92); putc(12, inn, fib * 1.0 + b * .05, .72 + .2 * ch)
    r1, rh = photo(A_ + 'Rope001/Rope001_2K-JPG_Color.jpg'), gray(A_ + 'Rope001/Rope001_2K-JPG_Displacement.jpg'); q = rs(r1[:, :1024], K, S // 8); qh = rs(rh[:, :1024], K, S // 8); rc = np.tile(q, (8, 1, 1)); rhh = np.tile(qh, (8, 1)); a, b = pn(1, 7, 210), pn(4, 40, 211); rc = rc / lum(rc).mean() * np.array([.088, .060, .034]) * (.8 + .5 * a)[..., None]; rc = mix(rc, rc * .16, sstep(.0, .35, b + a * .7)[..., None] * 1.0); putc(13, rc, rhh * .8, .72 - .35 * sstep(.35, .45, pn(2, 9, 212)))
    r2, rh2 = lum(photo(A_ + 'Rope002/Rope002_2K-JPG_Color.jpg')), gray(A_ + 'Rope002/Rope002_2K-JPG_Displacement.jpg'); q = np.tile(rs(r2[:, :1024], K, S // 16), (16, 1)); qh = np.tile(rs(rh2[:, :1024], K, S // 16), (16, 1)); tc = (q / q.mean())[..., None] * np.array([.120, .0095, .0075]); a = pn(1, 9, 220); tc = mix(tc, tc * np.array([.28, .5, .6]), sstep(.0, .4, a)); putc(14, tc, qh * .8, .80)
    ru, ruh, rur = photo(A_ + 'Rust009/Rust009_2K-JPG_Color.jpg', S), gray(A_ + 'Rust009/Rust009_2K-JPG_Displacement.jpg', S), gray(A_ + 'Rust009/Rust009_2K-JPG_Roughness.jpg', S); putc(15, ru[:, 300 * S // 2048:][:, :K] * np.array([.55, .42, .36]), ruh[:, 300 * S // 2048:][:, :K] * .8, rur[:, 300 * S // 2048:][:, :K])
    n = np.zeros((S, S, 3)); n[..., 2] = 1
    for c in range(16): sl = slice(c * K, (c + 1) * K); n[:, sl] = add_detail(n[:, sl], h2n(H_[:, sl], 5.0 * S / 2048))
    save(D + '/T_base.png', np.clip(C_, .002, .9)); save(D + '/T_normal.png', n * .5 + .5, False); save(D + '/T_orm.png', np.stack([np.ones((S, S)), np.clip(R_, .06, 1), np.zeros((S, S))], -1), False); save(D + '/T_emis.png', np.asarray(Image.fromarray((srgb(np.clip(E_ * 1.4, 0, 1)) * 255).astype(np.uint8)).resize((S // 2, S // 2), Image.BOX), np.float32) / 255, False)
    # cloth: old unbleached cotton, stained by smoke, wax and something brown; edges torn
    Q = 1024; fb, fh_ = photo(A_ + 'Fabric030/Fabric030_2K-JPG_Color.jpg', Q), gray(A_ + 'Fabric030/Fabric030_2K-JPG_Displacement.jpg', Q); gr = norm01(gray(A_ + 'SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', Q)); yy, xx = np.mgrid[0:Q, 0:Q] / Q; P = np.c_[xx.ravel(), yy.ravel(), 0 * xx.ravel()]; a, b, d = [fbm(P, f, 5, seed=q).reshape(Q, Q) for f, q in ((3, 1), (11, 2), (45, 3))]; wv = lum(fb) / blur(lum(fb), 12); cl = np.array([.205, .150, .088]) * wv[..., None] ** 1.6; cl = mix(cl, cl * np.array([.45, .30, .20]), sstep(-.1, .35, a + .4 * b) * .85); cl = mix(cl, np.array([.018, .013, .010]) * wv[..., None], sstep(.18, .45, a * .8 - b * .5 + .1) * .8); cl = mix(cl, cl * np.array([.55, .16, .12]), sstep(.25, .4, b + a * .3) * .7); cl *= (.65 + .5 * gr)[..., None]
    fx, fy = (xx * 2) % 1, (yy * 2) % 1; e = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy * 3, 9)); bot = 1 - fy; tear = .030 + .05 * np.clip(a, -.4, 1) + .035 * b + .012 * d; al = sstep(-.004, .004, np.minimum(fx, 1 - fx) - np.clip(tear, .008, 1)); st = nd.zoom(rng.rand(1, Q // 6 + 1), (1, 6), order=0)[0, :Q]; fr = sstep(-.004, .004, bot - np.clip(.05 + .12 * np.clip(a + .3, 0, 1) + .04 * b, .01, 1)); th = (st[None] > .55) & (bot > (.02 + .10 * st[None])); al = al * np.maximum(fr, th * sstep(.0, .1, np.minimum(fx, 1 - fx))); hole = sstep(.40, .43, a * .6 + b * .7) * (d > -.35); al = al * (1 - hole); im = np.dstack([srgb(np.clip(cl, .002, .9)), al]); Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(D + '/cloth_base.png'); cn_ = np.zeros((Q, Q, 3)); cn_[..., 2] = 1; cn_ = add_detail(cn_, h2n(blur(fh_, .8) * .5, 3.0)); save(D + '/cloth_normal.png', cn_ * .5 + .5, False); save(D + '/cloth_orm.png', np.stack([np.ones((Q, Q)), np.full((Q, Q), .88), np.zeros((Q, Q))], -1)[:64, :64], False)
if 'trim' in sys.argv: sys.exit()

# ------------------------------------------------------------------ core, skull, horns, coals
hi, lo, kinds = [], [], []
cv, cf = decimate(g['coreV'], g['coreF'], 6200); sv, sf = decimate(g['skV'], g['skF'], 4300); hi += [(g['coreV'], g['coreF']), (g['skV'], g['skF'])]; lo += [(cv, cf), (sv, sf)]
for i in (0, 1): hi.append((g[f'hh{i}V'], g[f'hh{i}F'])); lo.append((g[f'hl{i}V'], g[f'hl{i}F']))
for i in range(4): a, b = decimate(g[f'co{i}V'], g[f'co{i}F'], 150); hi.append((g[f'co{i}V'], g[f'co{i}F'])); lo.append((a, b))
KD = [0, 1, 2, 2, 3, 3, 3, 3]
def cat(X):
    o = 0; v, f, k = [], [], []
    for i, (a, b) in enumerate(X): v.append(a); f.append(b + o); k.append(np.full(len(a), KD[i])); o += len(a)
    return np.concatenate(v), np.concatenate(f), np.concatenate(k)
HV, HF, HK = cat(hi); v, f, k = cat(lo); n = np.concatenate([vnormals(a, b) for a, b in lo]); dens = np.array([.52, 1.75, 1.15, .9])[k]; m, f, uv = atlas(v, f, n, S, 6 if S > 1024 else 3, dens, cost=12., ndw=.6); v, n, k = v[m], n[m], k[m]; print('core low tris', len(f))
skc = np.zeros((len(HV), 3)); i0 = len(hi[0][0]); skc[i0:i0 + len(hi[1][0])] = g['skc'] ** 2.2; hs = np.zeros(len(HV)); o = i0 + len(hi[1][0]); hs[o:o + len(hi[2][0])] = g['hh0S']; hs[o + len(hi[2][0]):o + 2 * len(hi[2][0])] = g['hh1S']; hoof = np.zeros(len(HV)); hoof[:i0] = g['hoof']
allV = np.concatenate([HV, g['V'], g['cV']]); allF = np.concatenate([HF, g['F'] + len(HV), g['cF'] + len(HV) + len(g['V'])]); at = dict(kind=HK.astype(float), skc=skc, hs=hs, hoof=hoof); B = bake(v, f, uv, n, HV, HF, S, .022, at, ao=48, ao_dist=.22, extra=(allV, allF))
m = B['mask']; yx = np.nonzero(m); q = lambda a: B[a][yx].astype(float); p, no, ao, kd, sc = q('pos'), q('on'), np.clip(q('ao'), 0, 1), np.round(q('kind')), q('skc'); T3 = lambda img, tile, off=(0, 0, 0): triplanar(img, p.astype(np.float32), no.astype(np.float32), tile, off=off)
def put(a): r = np.zeros((S, S) + a.shape[1:], np.float32); r[yx] = a; return r
lava, lavh, ash, gr = photo(A_ + 'Lava004/Lava004_2K-JPG_Emission.jpg', 1024), gray(A_ + 'Lava004/Lava004_2K-JPG_Displacement.jpg', 1024), photo(A_ + 'burned_ground_01/burned_ground_01_diff_2k.jpg', 1024), norm01(gray(A_ + 'SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', 1024)); horn = tilecrop(photo(W + '/acg/horn.png'), 110, 190, 260, 280)
n1, n2, n3 = fbm(p, 2.2, 4, seed=1), fbm(p, 9, 4, seed=2), fbm(p, 34, 3, seed=3); L1, LH, AS, G1 = T3(lava, .55), T3(lavh, .55), T3(ash, .8), T3(gr, .4); ll = lum(L1)
# core: black cake of ash, hair and resin, split by glowing seams
c = np.array([.0145, .0125, .0110]) * (.5 + .9 * AS / lum(AS).mean()) * (1 + .5 * n3[:, None]); c = mix(c, np.array([.060, .056, .050]) * (.6 + .6 * G1[:, None]), sstep(.25, .6, n2) * .35); crk = np.maximum(sstep(.050, .0, np.abs(fbm(p, 6.5, 4, seed=8))), sstep(.035, 0, np.abs(fbm(p, 15, 3, seed=9))) * .8); hot = np.clip(crk * sstep(-.25, .25, n1 + .4 * n2) * 1.0 + sstep(.30, .60, n1 + .30 * n2) * sstep(.10, .45, ll) * .8, 0, 1) * (1 - q('hoof')) * sstep(.20, .42, p[:, 2]); em = L1 / (ll.mean() + 1e-3) * np.array([.42, .16, .050]) * (hot ** 1.25)[:, None]; ro = np.full(len(p), .92); hgt = LH * .22 - crk * .12 + n3 * .04
rz = sstep(.30, .38, fbm(p, 4, 4, seed=12)); c = mix(c, np.array([.008, .0055, .004]), rz * .9 * (1 - hot)); ro = mix(ro, .16, rz * (1 - hot))
hf = q('hoof') > .5; hc = T3(horn, .10); hc = hc / lum(hc).mean() * np.array([.034, .027, .021]) * (.6 + .7 * G1[:, None]); c = np.where(hf[:, None], hc, c); ro = np.where(hf, .55 + .2 * G1, ro)
# skull: smoke-brown bone, soot from below, resin run down the forehead, old cracks
sk = kd == 1; ls = lum(sc)[:, None]; bone = mix(sc, ls * np.array([1.15, .98, .74]), np.full(len(p), .62)) * .25; hd = p - np.array([0, 1.45, 1.20]); sm = np.clip(.42 + .9 * n1 + .6 * n2 + (1 - ao) * 1.1 + sstep(1.25, .95, p[:, 2]) * .25, 0, 1); bone = mix(bone, bone * np.array([.30, .21, .145]), sm * .95); run = sstep(.10, .30, fbm(p * [1, 1, .22], 16, 4, seed=21) + .5 * (n1 + .05) + sstep(1.22, 1.40, p[:, 2]) * .20); bone = mix(bone, np.array([.009, .006, .0045]), run * .93); bone *= (1 - .8 * sstep(.03, .0, np.abs(fbm(p * [1.6, .5, 1], 20, 4, seed=22))) * .32)[:, None]; c = np.where(sk[:, None], bone, c); ro = np.where(sk, mix(.74, .46, run), ro)
glow = np.zeros(len(p)); 
for i in range(4): cc = g[f'co{i}V'].mean(0); glow = np.maximum(glow, np.exp(-(np.linalg.norm(p - cc, axis=1) / (.075 if i < 2 else .10)) ** 2 * 1.6))
em = np.where(sk[:, None], np.array([.55, .13, .022]) * (glow * 1.05 * (.4 + .8 * G1))[:, None], em)
# horns: black-brown, worn paler on the ridges, tips polished
hn = kd == 2; s_ = q('hs'); hc = T3(horn, .22); hc = hc / lum(hc).mean() * np.array([.0215, .0185, .0155]) * (.75 + .5 * n2[:, None]); hc = mix(hc, np.array([.042, .034, .026]) * (.6 + .6 * G1[:, None]), sstep(.62, .85, G1 + .3 * n2) * .45); hc = mix(hc, hc * .45, sstep(.75, 1, s_)); c = np.where(hn[:, None], hc, c); ro = np.where(hn, mix(.64 + .22 * G1, .42, sstep(.7, .95, s_)), ro); em = np.where(hn[:, None], 0, em)
co = kd == 3; ck = sstep(.10, .0, np.abs(fbm(p, 40, 3, seed=30))); c = np.where(co[:, None], .02, c); em = np.where(co[:, None], np.array([1.0, .33, .055]) * (.30 + .85 * ll / ll.mean() * .50 + ck * .6)[:, None], em); ro = np.where(co, .95, ro); hgt = np.where(sk | hn | hf, n3 * .015 + G1 * .02, hgt)
c = c * (.25 + .75 * ao[:, None]); em = np.clip(em, 0, 1); nr = add_detail(B['nrm'].copy(), h2n(put(hgt), 7. * S / 2048) * m[..., None]); ix = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); dl = lambda a: a[ix[0], ix[1]]
save(D + '/C_base.png', dl(put(np.clip(c, .002, .9)))); save(D + '/C_normal.png', dl(nr) * .5 + .5, False); save(D + '/C_orm.png', dl(np.stack([put(ao), put(np.clip(ro, .06, 1)), np.zeros((S, S), np.float32)], -1)), False); save(D + '/C_emis.png', dl(put(em)))

# ------------------------------------------------------------------ vertex shading of the trim pieces, weights, output
bv = BVH(allV, allF); vao = lambda V, N, d=.30: np.clip(bv.ao((V + N * .004).astype(np.float64), N.astype(np.float64), 64, 2e-3, d), 0, 1); tint = lambda V, N, T, F: (lambda a: (T * (.16 + .84 * a ** 1.15))[:, None] * np.ones(3))(vao(V, N)); tcol = tint(g['V'], g['N'], g['T'], g['F']); ccol = tint(g['cV'], g['cN'], g['cT'], None) * np.array([.42, .31, .23]); l1c = tint(g['l1V'], g['l1N'], g['l1T'], None)
import khwaiThanu_clips as C
BN = C.load_bones(D); names = [b[0] for b in BN]; HB = {b[0]: (np.array(b[2]), np.array(b[3])) for b in BN}
def widen(src, w): o = np.zeros((len(w), len(names))); [o.__setitem__((slice(None), names.index(str(s_))), w[:, i]) for i, s_ in enumerate(src)]; return trim(o)
RAD = dict(pelvis=.30, spine1=.34, spine2=.36, chest=.34, neck1=.24, neck2=.20, head=.14, scapula=.16, upperarm=.12, forearm=.08, cannon=.05, hoof=.06, thigh=.14, shin=.10, meta=.05, hoofh=.06)
R_ = {nm: [(HB[nm][0], HB[nm][1], RAD[nm if nm in RAD else nm[:-1]])] for nm in names if nm in RAD or nm[:-1] in RAD}
def fix(Dm, nn):
    for i, b in enumerate(nn):
        if b[-1] == 'R' and b[:-1] in RAD: Dm[:, i] += 60 * (cvv[:, 0] < .02)
        if b[-1] == 'L' and b[:-1] in RAD: Dm[:, i] += 60 * (cvv[:, 0] > -.02)
        if b[:-1] in ('thigh', 'shin', 'meta', 'hoofh'): Dm[:, i] += 60 * (cvv[:, 1] > -.1)
        if b[:-1] in ('scapula', 'upperarm', 'forearm', 'cannon', 'hoof'): Dm[:, i] += 60 * (cvv[:, 1] < .1)
        if b[:-1] in ('scapula', 'upperarm', 'thigh'): Dm[:, i] += 8 * sstep(1.0, 1.2, cvv[:, 2])
    return Dm
wl = np.zeros((len(v), len(names))); ci = k == 0; cvv, cff = v[ci], None; ck_ = np.zeros(len(v), int) - 1; ck_[ci] = np.arange(ci.sum()); cff = ck_[f[(k[f] == 0).all(1)]]; key, first, inv = np.unique(np.round(cvv / 1e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); cvv = cvv[first]; sn, sw = skin(cvv, inv[cff], R_, 6, 5., 60, fix); wl[ci] = widen(sn, sw)[inv]; wl[k == 1, names.index('head')] = 1; wl[k == 2, names.index('head')] = 1; wl[k == 3, names.index('head')] = 1; th = (k == 3) & (v[:, 2] < g['co0V'].mean(0)[2] - .06)
# horns' roots and coals stay with the skull
hf_ = (p[:, 2] < .1); np.savez(D + '/rig.npz', names=np.array(names), body_v=v, body_f=f, body_uv=uv, body_n=n, body_w=wl, trim_v=g['V'], trim_f=g['F'], trim_uv=np.c_[g['UV'][:, 0], g['UV'][:, 1]], trim_n=g['N'], trim_w=widen(g['tn'], g['tw']), trim_c=tcol, cloth_v=g['cV'], cloth_f=g['cF'], cloth_uv=g['cUV'], cloth_n=g['cN'], cloth_w=widen(g['cn'], g['cw']), cloth_c=ccol, trim_l1v=g['l1V'], trim_l1f=g['l1F'], trim_l1uv=g['l1UV'], trim_l1n=g['l1N'], trim_l1w=widen(g['l1n'], g['l1w']), trim_l1c=l1c)
print('rig ok', len(f) + len(g['F']) + len(g['cF']))
