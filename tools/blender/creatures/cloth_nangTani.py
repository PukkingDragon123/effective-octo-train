# the old court dress of a banana-tree spirit: breast cloth, pleated sabai over the left shoulder, a long wrapped skirt, all deep green
hz, zw, kn, an = J('upperleg01.R')[2], J('spine03')[2] - .01, J('lowerleg01.R')[2], J('foot.R')[2]
TILE = (.28, .2838)
yc = J('spine04')[1]
BORDER = .085
# ---- skirt
nu, nv = 150, 40
G = skirt(zw, an + .085, nu, nv, ease_=.008, pleats=7, pdepth=.010, pspan=.46, front=84, flare=.96, spare=1.0, hipz=hz + .01, pin=2, steps=420, thick=.005, bend=.14)
x = G.x.copy()
base = grid_faces(nv, nu, True)
Fo = outward(base, x)
UV = skirt_uv(G, x, 1, TILE)
UV = UV if (Fo == base).all() else UV[:, ::-1]
rk = np.repeat(np.linspace(0, 1, nv), nu)
# the gold border runs along the hem: its own strip of the border picture (v 0..1 across it, u along)
zz = G.zs[0] - G.zs
band = zz[:-1] >= zz[-1] - BORDER - 1e-6
mat = np.repeat(band, nu).astype(int)
k0 = zz[:-1][band][0]
UB = UV.copy()
UB[..., 0] *= TILE[0] / (BORDER * 4)
UB[..., 1] = 1 - (-UV[..., 1] * TILE[1] - k0) / (zz[-1] - k0)
UV[mat == 1] = UB[mat == 1]
fade = fbm(x, 6, 4, seed=8)
shade = np.clip(.92 + .35 * fade - .34 * sstep(.80, 1, rk) * (.7 + fbm(x, 22, 3, seed=2)), .3, 1.15)
W = skirt_weights(x, hz + .03, kn, an, .09)
piece('skirt', x, Fo, UV, W, np.c_[shade, shade * .99, shade * .95], mat)
sk = (x, vnormals(x, Fo))


def off_body(P, gap, closed, n=10):
    """push a grid off the skin and relax it, so no part of the body shows through"""
    nv_, nu_ = P.shape[:2]
    tb = cKDTree(v[_aw < .5])
    vb, nb_ = v[_aw < .5], vn[_aw < .5]
    P = P.copy()
    for k in range(n):
        q = P.reshape(-1, 3)
        d, ii = tb.query(q, k=4)
        h = ((q[:, None] - vb[ii]) * nb_[ii]).sum(-1)
        push = np.clip(gap - h.min(1), 0, None)
        q = q + push[:, None] * unit_rows(nb_[ii].mean(1) * [1, 1, .2])
        P = q.reshape(nv_, nu_, 3)
        if k < n - 2:
            lf, rt = (np.roll(P, 1, 1), np.roll(P, -1, 1)) if closed else (np.concatenate([P[:, :1], P[:, :-1]], 1), np.concatenate([P[:, 1:], P[:, -1:]], 1))
            P = P * .6 + (lf + rt) * .2
    return P


# ---- breast cloth: a long strip wound tight around the ribs, its edges making uneven folds
arm = J('upperarm01.R')[2] - .075
nv2, nu2 = 34, 84
zs = np.linspace(arm, zw - .012, nv2)
P0 = np.array([section(z, nu2, .0055, mask=.21) for z in zs])
from scipy.ndimage import gaussian_filter
P0 = np.stack([gaussian_filter(P0[..., q], (1.0, 1.5), mode=('nearest', 'wrap')) for q in range(3)], -1)
P0 = off_body(P0, .0055, True)
ctr = P0[..., :2].mean((0, 1))
a = np.linspace(0, 2 * np.pi, nu2, endpoint=False)
wz = P0[..., 2] + .020 * np.sin(a + .6) + .006 * fbm(P0.reshape(-1, 3), 16, 2, seed=5).reshape(nv2, nu2)
ph = (wz * 34) % 1.0
fold = np.where(ph < .72, ph / .72, 1 - (ph - .72) / .28)         # each wrap overlaps the one under it
d = unit_rows(P0[..., :2] - ctr)
P0[..., :2] += d * (fold * .0052)[..., None]
x = P0.reshape(-1, 3)
base = grid_faces(nv2, nu2, True)
Fo = outward(base, x)
i, j = np.meshgrid(np.arange(nv2 - 1), np.arange(nu2), indexing='ij')
uvf = lambda a_, b_: np.stack([b_ * .0105 / TILE[0], a_ * .0095 / TILE[1]], -1)
UV = np.stack([uvf(i, j), uvf(i, j + 1), uvf(i + 1, j + 1), uvf(i + 1, j)], 2).reshape(-1, 4, 2)
UV = UV if (Fo == base).all() else UV[:, ::-1]
shade = np.clip(.80 + .25 * fbm(x, 9, 3, seed=18) + .16 * (fold.reshape(-1) - .5), .3, 1.1)


def noarms(wb):
    for q in 'RL':
        for b_ in ('upperarm01.', 'upperarm02.', 'lowerarm01.', 'lowerarm02.', 'wrist.', 'shoulder01.'):
            wb[:, bones.index('clavicle.' + q)] += wb[:, bones.index(b_ + q)] * .5
            wb[:, bones.index('spine01')] += wb[:, bones.index(b_ + q)] * .5
            wb[:, bones.index(b_ + q)] = 0
    return wb


piece('breast', x, Fo, UV, noarms(body_weights(x, 10)), np.c_[shade, shade * .99, shade * .95])
bc = (x, vnormals(x, Fo))
# ---- sabai: from the right side of the waist, across the chest, over the left shoulder, down the back to the knees
SH = J('upperarm01.L')
ray = lambda az, z, off: (lambda dd: (lambda t: np.array([dd[0] * (.6 - t), yc + dd[1] * (.6 - t), z]) + dd * off)(B1.rays([np.array([0, yc, z]) + dd * .6], [-dd], 0, .6)[0][0]))(np.array([np.sin(np.radians(az)), np.cos(np.radians(az)), 0]))
sx = -.108
tz = 2 - B.rays([[sx, SH[1] - .004, 2.]], [[0, 0, -1.]], 0, 3)[0][0]
C0 = np.array([ray(118, zw + .015, .010), ray(70, zw + .055, .012), ray(28, zw + .125, .014), ray(-4, zw + .195, .014), ray(-24, arm + .015, .014), [sx + .012, SH[1] + .062, tz - .035], [sx, SH[1] - .004, tz + .010], [sx + .004, SH[1] - .080, tz - .055], ray(-157, arm - .03, .016), ray(-160, zw + .10, .020), ray(-160, hz + .08, .035), ray(-161, hz - .06, .055)])
C0 = np.r_[C0, C0[-1:] + np.array([[.004, -.012, -.16], [.010, -.004, -.34], [.012, .010, -.50]])]
from scipy.interpolate import CubicSpline
dd = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C0, axis=0), axis=1))]
nl, nc = 84, 29
tt = np.linspace(0, dd[-1], nl)
CC = CubicSpline(dd, C0)(tt)
T = np.gradient(CC, axis=0)
T = unit_rows(T)
_na = _aw < .5
_, ii = cKDTree(v[_na]).query(CC)
Nn = vn[_na][ii]
for _ in range(14):
    Nn = (np.r_[Nn[:1], Nn[:-1]] + Nn * 2 + np.r_[Nn[1:], Nn[-1:]]) / 4
hang = sstep(dd[9], dd[10], tt)[:, None]
Nn = unit_rows(Nn * (1 - hang) + np.array([-.12, -1, 0]) * hang)
Nn = unit_rows(Nn - (Nn * T).sum(1, keepdims=True) * T)
Sd = np.cross(T, Nn)
wid = np.interp(tt, [0, dd[1], dd[3], dd[4], dd[5], dd[6], dd[7], dd[8], dd[10], dd[-1]], [.10, .17, .205, .185, .125, .105, .125, .165, .185, .235])
s_ = np.linspace(-1, 1, nc)
np_ = 7
zig = np.abs(((s_ * .5 + .5) * np_) % 1 - .5) * 2           # knife pleats running along the cloth
X = CC[:, None] + Sd[:, None] * (s_[None, :, None] * wid[:, None, None] / 2)
flat = X.reshape(-1, 3)
on = 1 - np.repeat(hang, nc)
under = np.r_[v, bc[0], sk[0]]
undn = np.r_[vn, bc[1], sk[1]]
na_ = np.r_[_aw < .5, np.ones(len(under) - len(v), bool)]
under, undn = under[na_], undn[na_]
ut = cKDTree(under)
for _ in range(8):
    q_, ii = ut.query(flat)
    h = ((flat - under[ii]) * undn[ii]).sum(1)
    near_ = (q_ < .06)
    want = np.where(on > .5, .0045, np.maximum(h, .0045))
    flat = flat + ((want - h) * near_)[:, None] * undn[ii]
    Y = flat.reshape(nl, nc, 3)
    Y[1:-1] = (Y[:-2] + Y[1:-1] * 2 + Y[2:]) / 4
    Y[:, 1:-1] = (Y[:, :-2] + Y[:, 1:-1] * 2 + Y[:, 2:]) / 4
    flat = Y.reshape(-1, 3)
Y = flat.reshape(nl, nc, 3)
nY = vnormals(flat, grid_faces(nl, nc, False)).reshape(nl, nc, 3)
nY *= np.sign((nY * Nn[:, None]).sum(-1).mean())
amp = np.interp(tt, [0, dd[4], dd[6], dd[8], dd[-1]], [.006, .007, .010, .008, .013])
Y = Y + nY * (zig[None, :, None] * amp[:, None, None] * (1 + .5 * fbm(Y.reshape(-1, 3), 14, 2, seed=6).reshape(nl, nc, 1)))
G2 = Grid(Y)
G2.r = np.linalg.norm(G2.x[G2.con[:, 0]] - G2.x[G2.con[:, 1]], axis=1) * 1.004
pinrow = np.zeros(nl, bool)
pinrow[:3] = True
pinrow |= tt < dd[8] - .04
G2.w[np.repeat(pinrow, nc)] = 0
G2.run(body=_aw < .5, steps=240, thick=.0045, self_=0, fric=.5, also=(np.r_[bc[0], sk[0]], np.r_[bc[1], sk[1]]), bend=.30, shear=.7, damp=.97)
x = G2.x
base = grid_faces(nl, nc, False)
Fo = base
uu, vv = np.meshgrid(np.linspace(0, .30, nc) / TILE[0], tt / TILE[1])
U_ = np.stack([uu, vv], -1).reshape(-1, 2)
fn = vnormals(x, base).reshape(nl, nc, 3)
if (fn * Nn[:, None]).sum(-1).mean() < 0:
    Fo = base[:, ::-1]
UV = U_[Fo]
ci = np.tile(np.arange(nc - 1), nl - 1)
mat = (ci >= nc - 1 - 4).astype(int) | (ci < 4) * 1        # gold along both edges
uB = np.stack([np.tile(tt[:, None] / (.032 * 4), (1, nc)), np.tile(np.where(np.arange(nc) < nc // 2, np.arange(nc) / 4., (nc - 1 - np.arange(nc)) / 4.), (nl, 1))], -1).reshape(-1, 2)
endb = np.repeat(np.arange(nl - 1) >= nl - 6, nc - 1)
UV[mat == 1] = uB[Fo][mat == 1]
shade = np.clip(.86 + .25 * fbm(x, 7, 3, seed=28) + .14 * (np.tile(zig, nl) - .5) - .20 * np.repeat(sstep(.85, 1, tt / tt[-1]), nc), .3, 1.1)
wb = body_weights(x, 12)
wb[:, bones.index('clavicle.L')] += .7 * wb[:, bones.index('shoulder01.L')]      # it rides on the shoulder when the arm comes down
wb[:, bones.index('shoulder01.L')] *= .3
wb = noarms(wb)
x = x + vnormals(x, Fo) * (.0035 * sstep(SH[2] - .04, SH[2] + .02, x[:, 2]) * (1 - np.repeat(hang[:, 0], nc)))[:, None]
# the end that hangs free belongs to its own chain of bones
hk = np.repeat(sstep(dd[8], dd[10], tt), nc)
CH = np.array([CubicSpline(dd, C0)(q) for q in np.linspace(dd[8] + .02, dd[-1], 6)])
OUT['tail_chain'] = CH
par = np.repeat(np.clip((tt - dd[8] - .02) / (dd[-1] - dd[8] - .02), 0, 1), nc) * 5 - .5
tw = np.stack([np.clip(1 - np.abs(par - k), 0, 1) if 0 < k < 4 else (np.clip(1 - np.abs(par - k), 0, 1) + (par < 0 if k == 0 else par > 4) * np.abs(par - k).clip(0, 1)) for k in range(5)], 1)
tw /= tw.sum(1, keepdims=True)
OUT['tail_w'] = (tw * hk[:, None]).astype(f32)
piece('sabai', x, Fo, UV, wb * (1 - hk[:, None]), np.c_[shade, shade * .99, shade * .95], mat)
# ---- a woven belt with a small buckle
n = 84
z0 = zw - .004
bw = .034
rows = [section(zw - .002, n, .013 + o) for o in (0, .0035, .0045, .0045, .0035, 0)]
P1 = np.array(rows)
for k, dz in enumerate((-.5, -.42, -.18, .18, .42, .5)):
    P1[k, :, 2] = z0 - dz * bw + .004 * np.sin(np.linspace(0, 2 * np.pi, n, endpoint=False) + 1)
x = P1.reshape(-1, 3)
base = grid_faces(6, n, True)
Fo = outward(base, x)
i, j = np.meshgrid(np.arange(5), np.arange(n), indexing='ij')
uvf = lambda a_, b_: np.stack([b_ * .0098 / (bw * 4), 1 - a_ / 5], -1)
UV = np.stack([uvf(i, j), uvf(i, j + 1), uvf(i + 1, j + 1), uvf(i + 1, j)], 2).reshape(-1, 4, 2)
UV = UV if (Fo == base).all() else UV[:, ::-1]
piece('belt', x, Fo, UV, body_weights(x, 8), np.full((len(x), 3), .8), np.ones(len(Fo), int))
