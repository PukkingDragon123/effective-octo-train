# กระสือ: a head that drifts like something hung in water. Hair and entrails move by springs in the game; the clips lead them.
jaw = lambda r, d: r.rot('jaw', RX(-d))


def eyes(r, yaw=0, pitch=0):
    for q in 'RL':
        r.rot('eye_' + q, RX(pitch), RZ(yaw))


def head(r, yaw=0, pitch=0, roll=0, k=.5):
    for b, f in (('neck01', .16), ('neck02', .17), ('neck03', .17), ('head', .5)):
        r.rot(b, RY(roll * f), RX(pitch * f), RZ(yaw * f))


def drift(r, t):
    T = 8.0
    r.move('neck01', [.030 * loopn(t, T, 1), .015 * loopn(t, T, 2), .035 * loopn(t, T, 3, 2)])
    head(r, 12 * loopn(t, T, 4), -4 + 5 * loopn(t, T, 5), 9 * loopn(t, T, 6))
    eyes(r, 7 * loopn(t, T, 7, 5), 3 * loopn(t, T, 8, 5))
    jaw(r, 1.5 + 1.5 * loopn(t, T, 9, 4))


def sniff(r, t):
    """searching, the eyes closed: short breaths through the nose, the face lifted and turned"""
    T = 3.6
    s_ = [(.15, .32), (.55, .72), (.95, 1.2), (2.05, 2.25), (2.5, 2.8)]
    p = sum(np.exp(-((t - (a + b) / 2) / .10) ** 2) for a, b in s_)
    head(r, keyed(t, [(0, 0), (.9, 22), (1.5, 24), (2.4, -20), (3.0, -16), (3.6, 0)]), 6 + 5 * p, keyed(t, [(0, 0), (1.0, -10), (2.4, 12), (3.6, 0)]))
    r.move('neck01', [0, .02 * p, .012 * p])
    jaw(r, 1 + 2 * p)


def notice(r, t):
    """goes quite still, then the face comes round and tips over"""
    a, b = ease(t, .25, .42), ease(t, .9, 2.0)
    head(r, 0, -7 * a, 24 * b - 3 * a)
    r.move('neck01', [0, .05 * a, .03 * a - .02 * b])
    jaw(r, 5 * b)
    eyes(r, 0, 5 * a)


def lunge(r, t):
    """draws back, chin down, then flies at the glass with the mouth coming open"""
    w = ease(t, 0, .45) * (1 - ease(t, .45, .60))
    g = ease(t, .48, .70)
    r.move('neck01', [0, -.20 * w + .42 * g, .05 * w - .02 * g])
    head(r, 5 * w, -24 * w + 14 * g, 9 * w - 7 * g)
    jaw(r, 4 * w + 34 * g * (1 + .06 * np.sin(t * 60)))
    eyes(r, 0, 12 * w - 8 * g)


def scream(r, t):
    k = ease(t, .05, .28) * (1 - ease(t, 1.9, 2.5))
    s_ = np.sin(t * 53) + .7 * np.sin(t * 83)
    jaw(r, 37 * k + 1.2 * s_ * k)
    head(r, 5 * k * np.sin(t * 7.1) + s_ * .7 * k, 13 * k + s_ * .4 * k, 7 * k * np.sin(t * 5.2 + 1))
    r.rot('tongue02', RX(10 * k))
    r.rot('tongue03', RX(14 * k + 3 * s_ * k))
    r.move('neck01', [0, .05 * k, 0])


write_clip('drift', 8.0, drift, fps=12)
write_clip('sniff', 3.6, sniff, fps=20)
write_clip('notice', 2.4, notice, fps=24, loop=False)
write_clip('lunge', 1.0, lunge, fps=30, loop=False)
write_clip('scream', 2.5, scream, fps=30, loop=False)
