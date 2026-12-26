# a washed-out neck-basket blouse (kho krachao) and an old checked sarong, hitched up to run
hz, zw, kn, an = J('upperleg01.R')[2], J('spine04')[2] + .02, J('lowerleg01.R')[2], J('foot.R')[2]
TILE = (.21, .21)
# ---- sarong: from under the ribs to below the knee
G = skirt(zw, kn - .055, 108, 24, ease_=.007, pleats=4, pdepth=.014, pspan=.5, flare=1.04, spare=1.0, hipz=hz - .01, pin=2, steps=280, thick=.005)
x = subdiv(G.x, 24, 108, True, 1).reshape(-1, 3)
# the hem hangs unevenly
nv, nu = 24, 108
rowk = np.repeat(np.linspace(0, 1, nv), nu)
x[:, 2] += .016 * fbm(np.c_[x[:, :2], x[:, 2] * 0], 9, 2, seed=4) * rowk ** 3
F_ = outward(grid_faces(nv, nu, True), x)
UV = skirt_uv(G, x, 1, TILE)
if (F_ != grid_faces(nv, nu, True)).any():
    UV = UV[:, ::-1]
shade = 1 - .25 * sstep(.75, 1, rowk) * (.6 + fbm(x, 18, 3, seed=3))
# made to run in: each leg carries its own half of the cloth, the middle is drawn between them like a pulled-up sarong,
# and the back of the hem gives way to the calf
from scipy.ndimage import gaussian_filter
_leg = sstep(hz + .035, hz - .055, x[:, 2])
_r = sstep(-.075, .075, x[:, 0])
_fr = sstep(-.03, .03, x[:, 1] - J('lowerleg01.R')[1])
_lw = sstep(kn + .05, kn - .05, x[:, 2]) * (.55 * (1 - _fr) + .04)
_W = np.zeros((len(x), len(bones)))
_W[:, bones.index('root')] = 1 - _leg
for _q, _s in (('R', _r), ('L', 1 - _r)):
    _u = sstep(hz - .06, hz - .14, x[:, 2])
    _W[:, bones.index('upperleg01.' + _q)] = _leg * _s * (1 - _lw) * (1 - _u)
    _W[:, bones.index('upperleg02.' + _q)] = _leg * _s * (1 - _lw) * _u
    _W[:, bones.index('lowerleg01.' + _q)] = _leg * _s * _lw
_W = gaussian_filter(_W.reshape(nv, nu, -1), (1.2, 2.2, 0), mode=('nearest', 'wrap', 'nearest')).reshape(len(x), -1)
piece('sarong', x, F_, UV, _W / _W.sum(1, keepdims=True), np.c_[shade, shade * .97, shade * .92])
# ---- the rolled waist, tucked in at the front
n = 72
wr = section(zw - .002, n, .010)
ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
seg = 8
rad = .0085 * (1 + .35 * gauss(np.minimum(ang, 2 * np.pi - ang), .35) + .15 * np.sin(ang * 9))
c = np.array([wr[:, 0].mean(), wr[:, 1].mean(), 0])
d = unit_rows((wr - c) * [1, 1, 0])
t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
ring = wr[None] + (d[None] * np.cos(t + 0)[:, None, None] * .75 + np.array([0, 0, 1.35]) * np.sin(t)[:, None, None]) * rad[None, :, None]
ring = ring.transpose(1, 0, 2)      # (n, seg)
x = ring.reshape(-1, 3)
i, j = np.meshgrid(np.arange(n), np.arange(seg), indexing='ij')
q = lambda a, b: (a % n) * seg + b % seg
F_ = np.stack([q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)], -1).reshape(-1, 4)
F_ = outward(F_, x, ref=np.repeat(wr, seg, 0).reshape(n, seg, 3)[i, j].reshape(-1, 3))
uvf = lambda a, b: np.stack([a * .0105 / TILE[0] + b * .02, b * .0085 / TILE[1]], -1)
UV = np.stack([uvf(i, j), uvf(i, j + 1), uvf(i + 1, j + 1), uvf(i + 1, j)], 2).reshape(-1, 4, 2)
piece('roll', x, F_, UV, body_weights(x), np.full((len(x), 3), .85))
# ---- blouse
arm = J('upperarm01.R')[2] - .052
hem = zw - .085
nu, nv = 100, 24
zs = np.linspace(arm, hem, nv)
core = .5 * (section(zw + .10, nu, 0, mask=.30) + 0)
rows = []
for k, z in enumerate(zs):
    r = section(z, nu, .007 + .010 * sstep(.15, .8, k / nv), mask=.20)
    rows.append(r)
P0 = np.array(rows)
# smooth the outline from ring to ring, the arms leave holes in the sections
from scipy.ndimage import gaussian_filter
P0 = np.stack([gaussian_filter(P0[..., q], (1.2, 1.6), mode=('nearest', 'wrap')) for q in range(3)], -1)
# it hangs in loose folds from the bust down
a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
kz = np.linspace(0, 1, nv)[:, None]
fo = fbm(np.stack([np.cos(a)[None] * 2.6 + kz * .5, np.sin(a)[None] * 2.6 - kz * .3, kz * .8 + a[None] * 0], -1).reshape(-1, 3), 1.6, 3, .55, 5, True).reshape(nv, nu)
c = np.array([P0[..., 0].mean(), P0[..., 1].mean(), 0])
P0 = P0 + unit_rows((P0 - c) * [1, 1, 0]) * ((fo - .35) * .030 * kz ** .7)[..., None]
G = Grid(P0, closed=True)
ref = P0[nv // 2]
seg_ = np.linalg.norm(np.roll(ref, -1, 0) - ref, axis=1) * 1.16
u = np.r_[0, np.cumsum(seg_)]
G.W0 = u[-1]
uu, vv = np.meshgrid(u[:-1], (arm - zs) * 1.10)
G.rest(np.stack([uu, vv], -1))
a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
top = G.x[:nu]
hold = (np.abs(np.abs(top[:, 0]) - .058) < .020)
G.w[:nu][hold] = 0
side_ = np.abs(top[:, 0]) > np.abs(top[:, 0]).max() * .72
G.w[:nu][side_] = 0
G.x[:nu, :2][side_] -= unit_rows(top[side_][:, :2] - c[:2]) * .006
G.x[:nu, 2] -= .014 * (np.abs(top[:, 0]) < .038) * (top[:, 1] > c[1])          # scooped at the front
G.u, G.zs = u, zs
wst, wn_ = OUT['sarong_v'].astype(float), None
wn_ = vnormals(wst, OUT['sarong_F'])
arms_ = _aw < .5
G.run(steps=160, thick=.0075, self_=.006, fric=.30, also=(wst, wn_), body=arms_, bend=.10)
x = G.x.copy()
x = gaussian_filter(x.reshape(nv, nu, 3), (.35, .35, 0), mode=('nearest', 'wrap', 'nearest')).reshape(-1, 3)
F_ = grid_faces(nv, nu, True)
UV = skirt_uv(G, x, 1, (.30, .30))
Fo = outward(F_, x)
UV = UV if (Fo == F_).all() else UV[:, ::-1]
rk = np.repeat(np.linspace(0, 1, nv), nu)
st = .5 + fbm(x, 14, 4, seed=8)
shade = 1 - .30 * np.clip(st - .35, 0, 1) - .15 * sstep(.8, 1, rk)
wb = body_weights(x, 10)
for q in 'RL':      # the arms must not drag the cloth along
    for b_ in ('upperarm01.', 'upperarm02.', 'shoulder01.', 'lowerarm01.', 'lowerarm02.', 'wrist.'):
        wb[:, bones.index('spine01')] += wb[:, bones.index(b_ + q)]
        wb[:, bones.index(b_ + q)] = 0
for b_ in bones:      # nor the thighs: the hem hangs from the hips
    if b_.startswith('upperleg'):
        wb[:, bones.index('root')] += .8 * wb[:, bones.index(b_)]
        wb[:, bones.index(b_)] *= .2
wb = gaussian_filter(wb.reshape(nv, nu, -1), (1, 1.5, 0), mode=('nearest', 'wrap', 'nearest')).reshape(len(x), -1)
piece('blouse', x, Fo, UV, wb, np.c_[shade, shade * .96, shade * .86])
# ---- the two straps over the shoulders
for sg in (1, -1):
    m = np.where(hold & (np.sign(top[:, 0]) == sg))[0]
    fr = x[:nu][[q for q in m if G.x[q, 1] > c[1]]]
    bk = x[:nu][[q for q in m if G.x[q, 1] <= c[1]]]
    A0, A1 = fr[np.argsort(fr[:, 0] * sg)], bk[np.argsort(bk[:, 0] * sg)]
    nn, mm = 22, 6
    lerp = lambda a, k: np.array([np.interp(k, np.linspace(0, 1, len(a)), a[:, q]) for q in range(3)]).T
    e0, e1 = lerp(A0, np.linspace(0, 1, mm)), lerp(A1, np.linspace(0, 1, mm))
    tp = np.array([sg * .062, J('upperarm01.R')[1] - .012, 0])
    top_z = B.rays([[tp[0], tp[1], 2.]], [[0, 0, -1.]], 0, 3)[0][0]
    apex = np.stack([sg * np.linspace(.040, .084, mm), np.full(mm, tp[1]), np.full(mm, 2 - top_z + .01)], 1)
    rows = []
    for k in np.linspace(0, 1, nn):
        p = ((1 - k) ** 2 * e0 + 2 * k * (1 - k) * (2 * apex - (e0 + e1) / 2) + k ** 2 * e1)
        rows.append(p)
    P1 = np.array(rows)
    for _ in range(6):
        dd, ii = tree.query(P1.reshape(-1, 3))
        nn_ = vn[ii]
        h = ((P1.reshape(-1, 3) - v[ii]) * nn_).sum(1)
        tgt = .0052 + .0022 * np.sin(np.tile(np.linspace(0, 14, mm), nn) + np.repeat(np.linspace(0, 9, nn), mm))
        k_ = np.repeat(np.clip(np.minimum(np.arange(nn), nn - 1 - np.arange(nn)) / 2, 0, 1), mm)
        P1 = P1 + ((tgt - h)[:, None] * nn_ * k_[:, None]).reshape(nn, mm, 3)
        P1[1:-1] = (P1[:-2] + 2 * P1[1:-1] + P1[2:]) / 4
    xs = P1.reshape(-1, 3)
    F_ = grid_faces(nn, mm, False)
    Fo = outward(F_, xs)
    uu, vv = np.meshgrid(np.linspace(0, .16, mm), np.linspace(0, .8, nn))
    U_ = np.stack([uu, vv], -1).reshape(-1, 2)[Fo]
    wb = body_weights(xs, 10)
    for b_ in ('upperarm01.', 'upperarm02.'):
        for q in 'RL':
            wb[:, bones.index('clavicle.' + q)] += wb[:, bones.index(b_ + q)]
            wb[:, bones.index(b_ + q)] = 0
    piece('strap' + ('R' if sg > 0 else 'L'), xs, Fo, U_, wb, np.full((len(xs), 3), .9) * [1, .96, .86])
