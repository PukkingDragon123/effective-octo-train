# a strip of rotten cloth still knotted round the hips
hz, zw, kn, an = J('upperleg01.R')[2], J('spine05')[2] + .012, J('lowerleg01.R')[2], J('foot.R')[2]
nu, nv = 96, 24
G = skirt(zw, hz - .33, nu, nv, ease_=.010, pleats=5, pdepth=.016, pspan=.5, flare=1.0, spare=1.04, hipz=hz + .02, pin=2, steps=300, thick=.006)
x = G.x.copy()
base = grid_faces(nv, nu, True)
Fo = outward(base, x)
UV = skirt_uv(G, x, 1, (.27, .27))
UV = UV if (Fo == base).all() else UV[:, ::-1]
a = np.linspace(-np.pi, np.pi, nu, endpoint=False)
a = np.tile(np.roll(a, nu // 2), nv - 1)              # 0 = front
rk = np.repeat(np.arange(nv - 1) / (nv - 1), nu)
q = np.stack([np.cos(a) * 2.2, np.sin(a) * 2.2, rk * .7], 1)
tear = .42 + .36 * gauss(a, .50) + .25 * gauss(np.abs(a) - np.pi, .55) + .30 * fbm(q, 1.6, 4, .6, 3)
hole = fbm(np.stack([np.cos(a) * 3, np.sin(a) * 3, rk * 5], 1), 1.5, 3, .5, 9)
keep_ = (rk < tear) & ~((hole > .34) & (rk > .15))
# long rips upward
rip = np.isin(np.tile(np.arange(nu), nv - 1), R.choice(nu, 13, False)) & (rk > .16 + .3 * R.rand((nv - 1) * nu))
keep_ &= ~rip
Fo, UV = Fo[keep_], UV[keep_]
x = fray(x, Fo, 4, .55, .005, 3, below=zw - .03)
shade = np.clip(.75 + .6 * fbm(x, 12, 4, seed=8) - .3 * np.repeat(np.linspace(0, 1, nv), nu), .2, 1.1)
piece('rag', x, Fo, UV, skirt_weights(x, hz + .05, kn, an, .06), np.c_[shade, shade * .93, shade * .82])
n, seg = 72, 7
wr = section(zw - .002, n, .012)
ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
rad = .010 * (1 + .8 * gauss(np.minimum(ang, 2 * np.pi - ang) - .15, .16) + .2 * np.sin(ang * 7))
c = np.array([wr[:, 0].mean(), wr[:, 1].mean(), 0])
d = unit_rows((wr - c) * [1, 1, 0])
t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
ring = wr[:, None] + (d[:, None] * np.cos(t)[None, :, None] * .7 + np.array([0, 0, 1.3]) * np.sin(t)[None, :, None]) * rad[:, None, None] * (1 + .25 * np.sin(t[None, :, None] * 3 + ang[:, None, None] * 11))
x = ring.reshape(-1, 3)
i, j = np.meshgrid(np.arange(n), np.arange(seg), indexing='ij')
q = lambda a, b: (a % n) * seg + b % seg
F_ = np.stack([q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)], -1).reshape(-1, 4)
F_ = outward(F_, x, ref=np.repeat(wr, seg, 0).reshape(n, seg, 3)[i, j].reshape(-1, 3))
uvf = lambda a, b: np.stack([a * .012 / .27 + b * .03, b * .01 / .27], -1)
piece('roll', x, F_, np.stack([uvf(i, j), uvf(i, j + 1), uvf(i + 1, j + 1), uvf(i + 1, j)], 2).reshape(-1, 4, 2), body_weights(x), np.full((len(x), 3), .7) * [1, .93, .82])
