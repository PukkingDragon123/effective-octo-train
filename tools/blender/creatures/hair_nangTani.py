# black hair to the waist, oiled and combed, tucked behind the ears; one heavy lock brought forward over the shoulder
top = scalp * (v[:, 2] > lm('jawR')[2] + .015)
ear = (lm('tempR') + lm('jawR')) / 2


hl = v[:, 1] - headc[1]


def comb(p, n):
    side = np.sign(p[0]) or 1
    fr = np.clip((p[1] - headc[1]) / .09, -1, 1)
    d = np.array([side * (.65 + .2 * max(0, fr)), -.8, -.30 + .30 * max(0, fr)])
    if fr < -.2:
        d = np.array([p[0] * 3, -.4, -1.])
    d = d - (d @ n) * n
    return unit(d) + n * .03


sh = J('upperarm01.R')[2]


def back(p, t):
    if p[2] > sh + .02 and p[1] > ear[1] - .02:
        return np.array([-np.sign(p[0]) * .04 * (p[2] < sh + .14), -.30, 0])
    if p[2] < sh + .10 and p[1] > J('neck01')[1] + .01:      # never across the throat
        return np.array([np.sign(p[0]) * .25, -.55, 0])
    if p[2] < sh + .10 and p[2] > sh - .12:      # over the shoulders to the back, drawn together
        return np.array([-p[0] * 2.6, -.22 if p[1] > J('neck01')[1] - .03 else 0, 0])
    if p[2] < sh - .12:
        return np.array([-p[0] * .5, .02, 0])


for lay, (n, lift, tile, wd, L0, L1) in enumerate(((56, .005, 0, .058, .70, .84), (50, .011, 0, .052, .74, .92), (22, .016, 2, .040, .74, .96))):
    for k, i in enumerate(roots(n, top * ((scalp > .97) | (hl < .03)), seed=3 + lay)):
        p, nn = v[i], vn[i]
        P = grow(p - nn * .002, comb(p, nn), R.uniform(L0, L1), lift * R.uniform(.8, 1.2), gravity=R.uniform(.09, .14), wander=.006 + .005 * lay, seed=100 * lay + k, field=back)
        # hair rests on the cloth, not on the skin under it
        body_ = sstep(sh + .03, sh - .03, P[:, 2])[:, None]
        P = P + np.array([0, -.016, 0]) * body_
        card(P, wd * R.uniform(.85, 1.15), tile, segs=12, taper=R.uniform(.5, .8), flip=R.rand() < .5, twist=R.normal(0, .15), wroot=.8, dense=1.7)
parting(0, comb, 13, (.70, .88), .046, 0, .006, gravity=.11, wander=.006, field=back)
for k, i in enumerate(roots(46, top * (hl > .02) * (scalp < .97), seed=21)):
    p, nn = v[i], vn[i]
    P = grow(p - nn * .001, comb(p, nn), R.uniform(.18, .30), .0048, gravity=.09, wander=.01, seed=900 + k, field=back)
    card(P, R.uniform(.014, .024), 2 if k % 3 else 3, segs=9, taper=.6, flip=R.rand() < .5, wroot=.8, both=True)


def front(p, t):
    if p[2] > sh + .05:
        return np.array([.05 if abs(p[0]) < .075 else -.02, -.05 if p[1] > ear[1] - .01 else .03, 0])
    return np.array([-.035, .10 if p[1] < J('neck01')[1] + .06 else 0, 0])


for k, i in enumerate(roots(13, top * (v[:, 0] > .055) * (np.abs(v[:, 1] - ear[1]) < .035), seed=31)):
    P = grow(v[i], np.array([.3, .1, -1.]), R.uniform(.52, .66), .007 + .003 * (k % 3), gravity=.13, wander=.008, seed=500 + k, field=front)
    P = P + np.array([0, .012, 0]) * sstep(sh, sh - .06, P[:, 2])[:, None]
    card(P, R.uniform(.034, .046), k % 2, segs=11, taper=.55, wroot=.8)
# single strands along the front of the lock: the edge beside the face is hair, not a cut line
for k, i in enumerate(roots(16, top * (v[:, 0] > .045) * (v[:, 1] - ear[1] > .018) * (v[:, 1] - ear[1] < .060), seed=37)):
    P = grow(v[i], np.array([.3, -.2, -1.]), R.uniform(.22, .58), .006 + .003 * (k % 4), gravity=.12, wander=.014, seed=700 + k, field=front)
    P = P + np.array([0, .012, 0]) * sstep(sh, sh - .06, P[:, 2])[:, None]
    card(P, R.uniform(.007, .013), 1, segs=10, taper=.3, wroot=.7, span=((k % 5) * .13 + .2, (k % 5) * .13 + .36))
for k, i in enumerate(roots(8, top * (hl < .02), seed=77)):
    p, nn = v[i], vn[i]
    P = grow(p, comb(p, nn) + nn * .15, R.uniform(.5, .9), .016, gravity=.09, wander=.025, seed=300 + k, field=back)
    card(P, .045, 3, segs=9, taper=.9)
yb = J('spine01')[1]
chains = []
for k, x in enumerate((0, -.075, .075)):
    q = v[idx][np.argmin(np.abs(v[idx][:, 0] - x) + np.abs(v[idx][:, 2] - sh + .02) + 3 * (v[idx][:, 1] > yb))]
    chains.append((f'hair{k}', np.array([[x * .8, headc[1] - .07, sh + .09], [x, q[1] - .03, sh - .05], [x * .8, q[1] - .03, sh - .30], [x * .6, q[1] - .01, sh - .52]])))
fl = V[-13:-12]
chains.append(('hairF', np.array([[.085, ear[1], sh + .07], [.10, .06, sh + .01], [.09, .10, sh - .12], [.08, .115, sh - .32]])))
chain_top, chain_r, chain_n = sh + .10, .05, 5
