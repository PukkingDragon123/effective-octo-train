# thin white hair scraped back into a small knot, half of it come loose
top = scalp * (v[:, 2] > lm('jawR')[2] + .015)
bun = headc + np.array([0, -.102, .012])
j = idx[np.argmin(((v[idx] - bun) ** 2).sum(1))]
bun = v[j] + vn[j] * .012


def tob(p, t):
    d = bun - p
    return unit(d) * (.55 if np.linalg.norm(d) > .03 else 1.2)


# every card is a few single hairs wide (a fifth of the picture), combed the same way as its neighbours
for lay, (n, lift, tile, wd) in enumerate(((120, .0016, 2, .0062), (95, .0032, 2, .0056), (60, .0055, 3, .0100))):
    for k, i in enumerate(roots(n, top * (scalp > (.86 if lay else .95)), seed=3 + lay)):
        p, nn = v[i], vn[i]
        d = unit(bun - p)
        L = np.linalg.norm(bun - p) * 1.35 + .01
        if L < .03:
            continue
        P = grow(p - nn * .0008, unit(d - (d @ nn) * nn), L, lift * R.uniform(.7, 1.3), ds=.009, gravity=.0, wander=.012 + .012 * lay, seed=100 * lay + k, field=tob)
        e = np.argmin(np.linalg.norm(P - bun, axis=1))
        P = P[:max(4, e + 1)]
        q = R.uniform(.05, .70)
        card(P, wd * R.uniform(.7, 1.3), tile, segs=7, taper=.35, flip=R.rand() < .5, curve=.10, wroot=.12, across=2, span=(q, q + (.24 if tile == 2 else .5)))
# the hairline: single hairs that begin on the skin of the forehead and temples, sparser toward the face
hl = v[:, 1] - headc[1]
for k, i in enumerate(roots(190, top * (scalp < .95) * (scalp > .20), seed=21)):
    p, nn = v[i], vn[i]
    d = unit(bun - p) + np.array([R.normal(0, .12), 0, R.normal(0, .10)])
    P = grow(p - nn * .0005, unit(d - (d @ nn) * nn), R.uniform(.05, .13), .0024, ds=.008, gravity=.0, wander=.05, seed=900 + k, field=tob)
    q = R.uniform(.05, .75)
    card(P, R.uniform(.0022, .0045), 2, segs=6, taper=.3, flip=R.rand() < .5, wroot=.12, across=2, span=(q, q + .16))
# the knot: strands wound round and round
nb = unit(vn[j] + np.array([0, -.4, .25]))
a1 = unit(np.cross(nb, [1, 0, 0]))
a2 = np.cross(nb, a1)
for k in range(16):
    ph, tl = R.rand() * 6.28, R.normal(0, .5)
    rr = R.uniform(.011, .022)
    t = np.linspace(0, R.uniform(3.2, 5.4), 26)
    ax = unit(nb + a1 * R.normal(0, .55) + a2 * R.normal(0, .55))
    u1 = unit(np.cross(ax, a1 + .01))
    u2 = np.cross(ax, u1)
    P = bun + nb * .010 + (u1 * np.cos(t + ph)[:, None] + u2 * np.sin(t + ph)[:, None]) * (rr * (1 + .08 * np.sin(3 * t + k)))[:, None] + ax * (.012 * np.sin(t * .5 + k))[:, None]
    V0 = len(V)
    q, _ = resample(P, 11)
    card(P, .015, 0 if k % 2 else 1, segs=11, taper=.9, curve=.25, normal=ax, twist=1.5708)
# what came loose: temples, nape, crown
for k, i in enumerate(roots(26, top * ((v[:, 2] < lm('browR')[2] + .05) | (v[:, 1] > headc[1] + .05)), seed=51)):
    p, nn = v[i], vn[i]
    P = grow(p, unit(nn * .30 + np.array([0, -.8, R.uniform(-.7, .3)])), R.uniform(.06, .15), .005, ds=.008, gravity=.10, wander=.10, seed=700 + k)
    card(P, R.uniform(.008, .013), 3, segs=8, taper=.4, wroot=.12, across=2, twist=R.normal(0, .6))
chains = []
extra = dict(bun=bun)
