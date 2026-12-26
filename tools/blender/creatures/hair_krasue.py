# long wet black hair, parted off centre, heavy, roped together by water; nothing below the neck to rest on
idx = idx[v[idx][:, 2] > J('neck01')[2] + .005]
tree = cKDTree(v[idx])
REACH = .035
top = scalp * (v[:, 2] > lm('jawR')[2] + .02)
PX = -.012
ear = (lm('tempR') + lm('jawR')) / 2


def comb(p, n):
    side = np.sign(p[0] - PX) or 1
    fr = np.clip((p[1] - headc[1]) / .09, -1, 1)          # 1 at the hairline, -1 at the back
    d = np.array([side * (.60 + .35 * max(0, fr)), -.50 - .30 * max(0, fr), -.55 + .45 * max(0, fr)])
    if fr < -.2:
        d = np.array([p[0] * 4, -.5, -1.])
    d = d - (d @ n) * n
    return unit(d) + n * .03


def back(p, t):
    """strands over the face are swept to the side of it, all of them hang behind the ears"""
    if p[2] > lm('mouthR')[2] - .02 and p[1] > ear[1] - .015 and abs(p[0]) < .085:
        return np.array([np.sign(p[0] - PX) * .10, -.10, 0])
    if p[2] < lm('pog')[2] and p[1] > J('neck02')[1] - .01:
        return np.array([0, -.05, 0])


parting(PX, comb, 13, (.50, .72), .044, 0, .005, gravity=.13, wander=.012, field=back)
parting(PX, comb, 9, (.44, .66), .036, 1, .009, gravity=.13, wander=.02, field=back)
hl = v[:, 1] - headc[1]
for lay, (n, lift, tile, wd, L0, L1) in enumerate(((60, .004, 0, .050, .46, .66), (56, .008, 1, .036, .52, .76), (24, .011, 2, .030, .48, .80))):
    for k, i in enumerate(roots(n, top * ((scalp > .97) | (hl < .03)), seed=3 + lay)):
        p, nn = v[i], vn[i]
        L = R.uniform(L0, L1)
        P = grow(p - nn * .002, comb(p, nn), L, lift * R.uniform(.7, 1.25), gravity=R.uniform(.09, .16), wander=.012 + .012 * lay, seed=100 * lay + k, field=back)
        card(P, wd * R.uniform(.8, 1.2), tile, segs=12, taper=R.uniform(.45, .8), flip=R.rand() < .5, twist=R.normal(0, .35), wroot=.75, dense=1.7)
# the hairline: small locks lying close, so the forehead never ends in a hard edge
for k, i in enumerate(roots(64, top * (hl > .02) * (scalp < .97), seed=21)):
    p, nn = v[i], vn[i]
    P = grow(p - nn * .001, comb(p, nn), R.uniform(.20, .42), .0040, gravity=.10, wander=.02, seed=900 + k, field=back)
    card(P, R.uniform(.014, .024), 2 if k % 3 else 3, segs=9, taper=.6, flip=R.rand() < .5, wroot=.8, both=True)
# wet strands that stick to the forehead, cheek and mouth
for k, (x, z, dx, L) in enumerate(((-.040, .098, -.16, .25), (.044, .092, -.10, .30), (.052, .085, .05, .30), (-.050, .088, -.06, .34), (.018, .104, .16, .20))):
    p = np.array([x, .2, lm('glab')[2] + z * .62])
    f = v[idx]
    j = idx[np.argmin(((f - p) ** 2) @ np.array([1, .05, 1]) + 10 * (f[:, 1] < headc[1]))]
    P = grow(v[j], np.array([dx, .1, -1.]), L, .0016, gravity=.14, wander=.035, seed=50 + k)
    card(P, (.0062, .0040, .0052, .0044, .0034)[k], 1, segs=13, taper=.22, curve=.0, wroot=.8, flip=k % 2 == 0, span=(.36, .62))
    P2 = P + np.array([.0045 * (1 if k % 2 else -1), 0, 0]) * np.linspace(.4, 1.6, len(P))[:, None]
    card(P2, .0022, 1, segs=13, taper=.2, curve=.0, wroot=.8, span=(.36, .52), vr=(.05, .97))
for k, i in enumerate(roots(12, top * (hl < .02), seed=77)):
    p, nn = v[i], vn[i]
    P = grow(p, comb(p, nn) + nn * .04, R.uniform(.4, .7), .013, gravity=.09, wander=.05, seed=300 + k, field=back)
    card(P, .034, 3, segs=12, taper=.9, twist=R.normal(0, .8))
z0 = lm('jawR')[2]
chains = [(f'hair{k}', np.array([[x, y, z0], [x * 1.05, y - .012, z0 - .28], [x * 1.0, y - .02, z0 - .60]])) for k, (x, y) in enumerate(((0, headc[1] - .085), (-.055, headc[1] - .06), (.055, headc[1] - .06), (-.088, headc[1] - .005), (.088, headc[1] - .005)))]
chain_top, chain_r, chain_n = z0 + .01, .05, 5
