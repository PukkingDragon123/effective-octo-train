# a few dozen strings of hair left on a bare skull, long as the arms, matted at the ends
top = scalp * (v[:, 2] > lm('browR')[2] + .01)


def comb(p, n):
    d = np.array([np.sign(p[0]) * .45 + p[0] * 2, -.45, -.6])
    if p[1] < headc[1] - .02:
        d = np.array([p[0] * 5, -.6, -1.])
    d = d - (d @ n) * n
    return unit(d) + n * .02


def side(p, t):
    if p[2] > lm('mouthR')[2] - .05 and p[1] > headc[1] + .03:
        return np.array([np.sign(p[0]) * .10, -.12, 0])


for lay, (n, lift, tile, wd, L0, L1) in enumerate(((56, .0025, 2, .017, .35, .75), (56, .004, 3, .020, .45, 1.0), (40, .007, 2, .013, .4, 1.05), (24, .010, 1, .012, .5, 1.1))):
    for k, i in enumerate(roots(n, top, seed=3 + lay, gap=.8)):
        p, nn = v[i], vn[i]
        P = grow(p - nn * .001, comb(p, nn), R.uniform(L0, L1), lift, gravity=R.uniform(.09, .15), wander=.02 + .01 * lay, seed=100 * lay + k, field=side)
        card(P, wd * R.uniform(.7, 1.3), tile, segs=12, taper=R.uniform(.3, .6), flip=R.rand() < .5, twist=R.normal(0, .5), wroot=.5, both=True, across=2, dense=1.7)
z0 = lm('jawR')[2]
chains = [(f'hair{k}', np.array([[x, y, z0], [x * 1.05, y - .02, z0 - .25], [x * 1.1, y - .03, z0 - .62]])) for k, (x, y) in enumerate(((0, headc[1] - .09), (-.075, headc[1] - .02), (.075, headc[1] - .02)))]
chain_top, chain_r, chain_n = z0 + .02, .07, 5
