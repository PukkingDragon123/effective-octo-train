# bake.py <work dir>: the shared head maps in the head_uv layout (u, v down; rows VT..VT+VH of the square)
#   head_rel.webp   normal xy of the old man's relief (frame: grad u, grad v), cavity
#   head_tone.webp  skin colour as ratio to average * .5 (scan: blood, blotches, lips; brows, hair and eyes taken out)
#   head_hair.webp  R brow hairs, G scalp hair roots, B beard stubs, as priorities: a threshold gives the density
# and work/shape_old.npy (nb,3) the wrapped old face minus its template (metres, lids and ears faded out)
import sys, numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as G, map_coordinates
from PIL import Image
from mhdata import *
F = sys.argv[1]; p = Pack(); W, VT, VH = 2048, .14, .71875; H = int(W * VH); rng = np.random.default_rng(7)
z = np.load(F + '/work/head_uv.npz'); ti, vid = z['ti'], z['vid']; uvh = np.c_[z['uv'][:, 0], (1 - z['uv'][:, 1] - VT) / VH]; tr = p.tris[ti]; tb = p.base[ti]
ids, bc, _ = rast(np.c_[uvh * [W, H], np.zeros(len(uvh))], tr, W, H); inside = ids >= 0; T = tb[ids]; ii = np.where(inside)
def tex(a): r = np.zeros((H, W) + a.shape[1:], np.float32); r[ii] = np.einsum('nk,nk...->n...', bc[ii], a[T[ii]]); return r
def dil(im, it=12):  # push the border colour out for mip levels
    m = inside.astype(np.float32); a = im * (m[..., None] if im.ndim == 3 else m)
    for s in (2, 6, 20): 
        k = G(m, s) + 1e-6; b = np.dstack([G(a[..., c], s) / k for c in range(a.shape[2])]) if im.ndim == 3 else G(a, s) / k; out = b if s == 2 else np.where((G(m, 2) > .01)[..., None] if im.ndim == 3 else G(m, 2) > .01, out, b)
    return np.where(inside[..., None] if im.ndim == 3 else inside, im, out)
b0 = p.b0; br = b0[p.lm['brow']]; X = tex((b0 - br) * 1000)  # mm from the point between the brows
blink = np.linalg.norm(p.morph('fu:eyeBlinkLeft') + p.morph('fu:eyeBlinkRight'), axis=1); blink = np.clip(blink / blink.max() * 3, 0, 1)
mk = lambda bit: ((p.mask & bit) > 0).astype(float)
lips, scalp, ears = G(tex(mk(1)), 5), G(tex(mk(2)), 7), G(tex(mk(4)), 6); lid = G(tex(blink), 5)
edge = np.clip((G(inside.astype(np.float32), 45) - .55) / .35, 0, 1); hole = np.zeros((H, W)); 
# ---- old relief
w = np.load(F + '/work/wrap_old.npz'); s = np.load(F + '/src/1998bd0b.npz'); V, N = s['v'].astype(float), s['n'].astype(float); kd = cKDTree(V)
rm = -np.ones(len(p.rv), int); rm[vid] = np.arange(len(vid)); st, P, U = rm[tr], w['P'][p.rv[vid]], uvh[vid] * [W, H]  # smooth the wrapped cage (Loop x2) so its facets do not print into the relief
for _ in range(2): st, P, U = loop_sub(st, P, U)
n = vnormals(P, st); E1 = P[st[:, 1]] - P[st[:, 0]]; E2 = P[st[:, 2]] - P[st[:, 0]]; q = U[st]; a, b = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; fn = np.cross(E1, E2); A2 = (fn ** 2).sum(1, keepdims=True) + 1e-20
gu = (a[:, :1] * np.cross(E2, fn) + b[:, :1] * np.cross(fn, E1)) / A2; gv = (a[:, 1:] * np.cross(E2, fn) + b[:, 1:] * np.cross(fn, E1)) / A2
def tov(g):
    r = np.zeros((len(P), 3)); wt = np.sqrt(A2)
    for k in range(3): np.add.at(r, st[:, k], g * wt)
    r -= n * (r * n).sum(1, keepdims=True); return r
gu, gv = tov(gu), tov(gv); m = np.maximum(np.linalg.norm(gu, axis=1), np.linalg.norm(gv, axis=1))[:, None] + 1e-20; gu /= m; gv /= m
id2, bc2, _ = rast(np.c_[U, np.zeros(len(U))], st, W, H); inside &= id2 >= 0; ii = np.where(inside); bx = bc2[ii]; I = st[id2[ii]]; atS = lambda a: np.einsum('nk,nkc->nc', bx, a[I]); Q, Nq, Tu, Tv = atS(P), atS(n), atS(gu), atS(gv); Nq /= np.linalg.norm(Nq, axis=1, keepdims=True)
at = lambda a: np.einsum('nk,nkc->nc', bc[ii], a[T[ii]])
d, j = kd.query(Q, k=8, workers=4); wt = np.exp(-(d / (np.sort(d, 1)[:, 3:4] + 1e-9)) ** 2 * 1.5) * ((N[j] * Nq[:, None]).sum(2) > .1); wt /= wt.sum(1, keepdims=True) + 1e-9
ns = (N[j] * wt[..., None]).sum(1); hs = (((V[j] - Q[:, None]) * Nq[:, None]).sum(2) * wt).sum(1) / w['k'] * 1000; dz = np.clip((ns * Nq).sum(1), .35, 2)
nx, ny = (ns * Tu).sum(1) / dz, (ns * Tv).sum(1) / dz; good = np.exp(-(d[:, 0] / w['k'] * 1000 / 1.6) ** 2) * (wt.sum(1) > .5)
fade = np.zeros((H, W), np.float32); fade[ii] = good; fade = np.minimum(G(fade, 6), 1) * edge * (1 - np.clip(lid * 1.4, 0, 1)) * (1 - .6 * ears)
R = np.zeros((H, W, 2), np.float32); R[ii] = np.c_[nx, ny]; ms = G(inside.astype(np.float32), 26)[..., None] + 1e-4; R = R * fade[..., None]; R = np.clip(R - .75 * np.dstack([G(R[..., k], 26) for k in (0, 1)]) / ms, -1.2, 1.2); h = np.zeros((H, W), np.float32); h[ii] = np.clip(hs, -3, 3)
mm = G(inside.astype(np.float32), 9) + 1e-5; hp = (h - G(h * inside, 11) / (G(inside.astype(np.float32), 11) + 1e-5)) * fade; mm2 = G(inside.astype(np.float32), 3) + 1e-5; cav = np.clip(.5 + G(hp, 1) * 1.6, 0, 1)
rel = dil(np.dstack([R[..., 0] / 2.4 + .5, R[..., 1] / 2.4 + .5, cav])); Image.fromarray((np.clip(rel, 0, 1) * 255).astype(np.uint8)).save(F + '/work/head_rel.webp', quality=90, method=6)
D = np.zeros_like(b0); hv = w['hv']; D[hv] = (((w['P'] - w['tr']) @ w['R'] / w['k']) - w['T'])[hv]; e = np.r_[tb[:, [0, 1]], tb[:, [1, 2]], tb[:, [2, 0]]]; e = np.r_[e, e[:, ::-1]]; Ad = csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(b0),) * 2); dg = np.asarray(Ad.sum(1)).ravel()[:, None] + 1e-9
Xv = (b0 - br) * 1000; keep = (1 - np.clip(blink * 1.5, 0, 1)) * (1 - mk(4)) * (1 - mk(2)) * np.clip((Xv[:, 2] + 75) / 30, 0, 1) * np.clip((Xv[:, 1] + 150) / 25, 0, 1); Dk = D * keep[:, None]
for _ in range(4): Dk = np.where(dg > .5, .5 * Dk + .5 * (Ad @ Dk) / dg, Dk)
# around the lids the folds hang on the brow and cheek only
for _ in range(3): Dk = np.where((dg > .5) & (blink[:, None] > .2), (Ad @ Dk) / dg, Dk)
np.save(F + '/work/shape_old.npy', Dk); print('old shape max mm', (np.linalg.norm(Dk, axis=1).max() * 1000).round(1))
# ---- tone from the colour scan
w = np.load(F + '/work/wrap_scan.npz'); s = np.load(F + '/src/6d78a7ff.npz'); V, C = s['v'].astype(float), s['c'].astype(float) ** 2.2; Q = at(w['P']); d, j = cKDTree(V).query(Q, k=5, workers=4); wt = 1 / (d + .15 * w['k'] / 1000) ** 2; wt /= wt.sum(1, keepdims=True)
c = np.zeros((H, W, 3), np.float32); c[ii] = (C[j] * wt[..., None]).sum(1); dm = np.zeros((H, W), np.float32); dm[ii] = d[:, 0] / w['k'] * 1000
x, y, zc = X[..., 0], X[..., 1], X[..., 2]; ax = np.abs(x)
HL = np.array([(0, 56), (14, 57), (26, 55), (36, 50), (45, 41), (52, 27), (58, 11), (63, -5), (68, -22), (74, -26), (90, -26)], float); line = np.interp(ax, HL[:, 0], HL[:, 1])
front = np.clip((zc + 92) / 14, 0, 1); hd = np.where(inside, front * (y - line) + (1 - front) * (scalp - .5) * 40, -99) - 99 * (ears > .3)  # mm inside the hairline
xs = np.array([1068., 1111, 1153, 1195, 1238, 1280, 1322, 1365, 1407]); yc = np.array([603., 580, 566, 557, 559, 570, 583, 597, 613])  # brow line in the layout (measured on the MakeHuman brow meshes)
yy, xx = np.mgrid[0:H, 0:W]; mx = np.where(xx > W / 2, xx, W - xx); bcy = np.interp(mx, xs, yc); browM = np.clip(1.6 - np.abs(yy - bcy) / 34., 0, 1) * np.clip((mx - xs[0] + 40) / 25, 0, 1) * np.clip((xs[-1] + 45 - mx) / 25, 0, 1); lidM = np.clip(lid * 1.6, 0, 1)
okm = (inside * np.clip((-6 - hd) / 8, 0, 1) * (1 - np.clip(browM * 1.5, 0, 1)) * (1 - lidM) * (dm < 2.2) * np.clip((zc + 95) / 20, 0, 1) * np.clip((y + 125) / 12, 0, 1)).astype(np.float32); L = c @ [.2126, .7152, .0722]; face = okm * (lips < .1)
mean = (c * face[..., None]).sum((0, 1)) / face.sum(); ml = mean @ [.2126, .7152, .0722]; nb = lambda a, m, s: G(a * m, s) / (G(m, s) + 1e-3)
Lb = nb(L, face, 48); lr = np.clip(L / (Lb + 1e-4), .84, 1.16); c1 = c / (L[..., None] + 1e-4); ch = np.dstack([nb(c1[..., k], face, 5) / (nb(c1[..., k], face, 60) + 1e-3) for k in range(3)]); far = np.clip(G(okm, 9) * 1.6 - .15, 0, 1)[..., None]
tone = 1 + (np.clip(ch, .85, 1.18) * lr[..., None] - 1) * far; lp = np.clip(lips * 1.5 - .3, 0, 1)[..., None]; tone = tone * (1 - lp) + np.array([.93, .69, .68]) * np.clip(L / (nb(L, (lips > .4).astype(np.float32), 14) + 1e-3), .8, 1.2)[..., None] * lp; blood = .10 * np.exp(-((ax - 34) / 15) ** 2 - ((y + 52) / 16) ** 2) + .12 * np.exp(-(x / 13) ** 2 - ((y + 58) / 13) ** 2) + .16 * ears + .05 * np.exp(-(x / 16) ** 2 - ((y + 122) / 12) ** 2); eyeS = .16 * np.exp(-((ax - 31) / 13) ** 2 - ((y + 25) / 8) ** 2); tone = tone * (1 + blood[..., None] * [.45, -.75, -.7]) * (1 - eyeS[..., None] * [.7, 1.15, .95]); tone = 1 + (tone - 1) * edge[..., None]
Image.fromarray((np.clip(np.dstack([dil(tone.astype(np.float32)) * .5, edge]), 0, 1) * 255).astype(np.uint8), 'RGBA').save(F + '/work/head_tone.webp', quality=88, method=6, exact=True)
# ---- hairs, as strand polylines in the layout
def comb(px, py, ang, ln, wd, pr, bend, n=6):
    t = np.linspace(0, 1, n); out = []
    for a, b, g, l, w_, r, k in zip(px, py, ang, ln, wd, pr, bend):
        th = g + k * t; dx = np.r_[0, np.cumsum(np.cos(th[:-1]))] * l / (n - 1); dy = np.r_[0, np.cumsum(np.sin(th[:-1]))] * l / (n - 1); out.append(np.c_[a + dx, b + dy, w_ * (1 - .75 * t ** 2), np.full(n, r), np.full(n, r)])
    return out
def layer(polys): cv, tn, _ = strands(polys, W, H); return np.clip(cv * tn, 0, 1) * inside
br_ = []
for sd in (1, -1):
    n = 1500; t = rng.beta(1.05, 1.1, n); X0 = xs[0] - 14 + t * (xs[-1] + 12 - xs[0]); off = rng.normal(0, 1, n); half = np.interp(t, [0, .12, .45, .8, 1], [13, 19, 17, 10, 5]); Y0 = np.interp(X0, xs, yc) + off * half * .62 + 4
    ang = np.interp(t, [0, .1, .3, .7, 1], [-1.35, -.95, -.35, .18, .42]) + off * np.interp(t, [0, .3, 1], [.05, .32, .2]) + rng.normal(0, .13, n); ln = np.interp(t, [0, .2, .7, 1], [34, 52, 54, 34]) * rng.uniform(.6, 1.15, n)
    pr = np.clip(1.02 - .3 * np.abs(off) - .55 * rng.random(n) - .25 * np.clip((.08 - t) / .08, 0, 1) - .2 * np.clip((t - .85) / .15, 0, 1), .06, 1); pl = comb(X0, Y0, ang, ln, rng.uniform(1.1, 1.9, n), pr, rng.uniform(.1, .5, n))
    if sd < 0:
        for q in pl: q[:, 0] = W - q[:, 0]
    br_ += pl
brow = layer(br_)
n = 90000; X0, Y0 = rng.uniform(0, W, n), rng.uniform(0, H, n); hq = hd[Y0.astype(int), X0.astype(int)]; k = hq > -4; X0, Y0, hq = X0[k], Y0[k], hq[k]; n = len(X0); cr = np.array([W / 2, .02 * H]); ang = np.arctan2(Y0 - cr[1], X0 - cr[0]) + rng.normal(0, .3, n)
pr = np.clip(rng.uniform(.25, 1, n) * np.clip((hq + 4) / 17, 0, 1) ** .8, .02, 1); roots = layer(comb(X0, Y0, ang, rng.uniform(9, 22, n), rng.uniform(1, 1.5, n), pr, rng.normal(0, .5, n), 4))
n = 60000; X0, Y0 = rng.uniform(0, W, n), rng.uniform(0, H, n); g = lambda a: a[Y0.astype(int), X0.astype(int)]; yy_, ax_, zz_ = g(y), g(ax), g(zc); lip_ = g(lips)
nose, mouth, chin = -66, -88, -128; mo = np.clip(1.2 - np.abs(yy_ + 77) / 8, 0, 1) * (ax_ < 27) * np.clip((yy_ + 90) / 4, 0, 1) * (yy_ < nose - 1) * np.clip((ax_ - 1) / 4, .25, 1); ch_ = (yy_ < -93) * np.clip(1.25 - ax_ / 34, 0, 1); jaw = np.clip((-60 - yy_ + (ax_ - 45) * .9) / 22, 0, 1) * (ax_ > 24) * np.clip((zz_ + 98) / 12, 0, 1); den = np.maximum(np.maximum(mo, ch_), jaw * .72) * np.clip((yy_ + 158) / 25, 0, 1) * (lip_ < .12) * g(edge) * (g(inside) > 0)
k = den > .05; X0, Y0, den = X0[k], Y0[k], den[k]; n = len(X0); beard = layer(comb(X0, Y0, np.pi / 2 + rng.normal(0, .5, n) + (X0 - W / 2) / W * .8, rng.uniform(3.5, 8, n), rng.uniform(1.1, 1.7, n), np.clip(den * rng.uniform(.3, 1, n), .02, 1), rng.normal(0, .4, n), 3))
Image.fromarray((np.dstack([brow, roots, beard]) * 255).astype(np.uint8)).save(F + '/work/head_hair.webp', quality=88, method=6)
np.savez(F + '/work/head_uvh.npz', uvh=uvh, vid=vid); np.save(F + '/work/hairline.npy', hd.astype(np.float32))
pv = np.vstack([np.hstack([np.asarray(Image.open(f'{F}/work/head_{k}.webp').convert('RGB'))[::2, ::2] for k in ('rel', 'tone')]), np.hstack([np.asarray(Image.open(f'{F}/work/head_hair.webp').convert('RGB'))[::2, ::2], np.asarray(Image.open(f'{F}/work/head_rel.webp').convert('RGB'))[400:400 + H // 2, 600:600 + W // 2]])]); Image.fromarray(pv).save(F + '/look/bake.jpg', quality=88)
