# ยายสปีด: three ways of running, each less human than the one before; elbows that bend the wrong way, a neck that does not care.
SC = SCALE
ARM = {q: np.linalg.norm(rig0.h[rig0.i['lowerarm01_' + q]] - rig0.h[rig0.i['upperarm01_' + q]]) + np.linalg.norm(rig0.h[rig0.i['wrist_' + q]] - rig0.h[rig0.i['lowerarm01_' + q]]) for q in 'RL'}
SG = {'R': 1, 'L': -1}
foot0 = {q: rig0.h[rig0.i['foot_' + q]].copy() for q in 'RL'}
jaw = lambda r, d: r.rot('jaw', RX(-d))
nrm = lambda a: np.asarray(a, float) / np.linalg.norm(a)
TAU = 2 * np.pi


def eyes(r, yaw=0, pitch=0):
    for q in 'RL':
        r.rot('eye_' + q, RX(pitch), RZ(yaw))


def cyc(x, duty, reach, lift, back=None):
    """a foot (or hand) over the cycle: planted and dragged back, then whipped forward; returns y, z, pitch of the sole"""
    x %= 1
    back = reach if back is None else back
    if x < duty:
        k = x / duty
        return reach - (reach + back) * k, 0.0, -34 * smooth((k - .60) / .4) + 10 * (1 - smooth(k / .2))
    k = (x - duty) / (1 - duty)
    y = -back + (reach + back) * smooth(k) + .05 * np.sin(np.pi * k)
    z = lift * np.sin(np.pi * min(1, k * 1.08)) ** .9
    return y, z, -34 * (1 - k) ** 1.0 - 48 * np.sin(np.pi * min(1, k * 1.35)) * (k < .74) + 10 * smooth((k - .6) / .4)


def legs(r, p, duty, reach, lift, back=None, wide=.8, knee=.3, gallop=None):
    for q, s in SG.items():
        y, z, pit = cyc(p + (0 if q == 'R' else (.5 if gallop is None else gallop)), duty, reach, lift, back)
        toe = RX(pit) @ np.array([s * .25, 1, 0])
        r.leg(q, foot0[q] * [wide, 0, 1] + np.array([0, y, z + max(0, -pit) * .0011]) * SC, (s * knee, 1, .1), toe=toe, up=RX(pit) @ np.array([0, 0, 1.]))
        r.rot('toe3-1_' + q, RX(max(0, -pit) * .7))
        r.rot('toe1-1_' + q, RX(max(0, -pit) * .7))


def run1(r, t):
    """a bent old woman, trotting much too fast: short steps, arms held up like a bird's"""
    T = .60
    p = t / T
    ph = TAU * p
    r.move('root', np.array([.010 * np.sin(ph), 0, -.045 + .018 * np.cos(2 * ph + .6)]) * SC)
    r.rot('root', RX(-12), RZ(7 * np.cos(ph)), RY(3 * np.sin(ph)))
    r.spine(bend=34 + 3 * np.cos(2 * ph), side=4 * np.sin(ph), turn=-15 * np.cos(ph))
    r.solve()
    r.head_world(4 * np.sin(ph), 4 + 3 * np.sin(2 * ph), 7 * np.sin(ph + .7), share=.5)
    legs(r, p, .36, .20, .15, .22)
    r.solve()
    for q, s in SG.items():
        sw = np.cos(ph + (np.pi if q == 'R' else 0))
        sh = r.pos('upperarm01_' + q)
        h = sh + np.array([s * (.05 + .02 * sw), .17 + .13 * sw, -.13 + .07 * sw]) * SC
        r.arm(q, h, (s * .9, -1, .25), nrm([-s * .25, .8, -.55 + .3 * sw]), nrm([s * .55, .4, .75]))
        r.curl(q, [38 + 8 * sw, 44, 50, 54], spread=2, thumb=24)
    jaw(r, 5)


def run2(r, t):
    """down low: the trunk level with the road, arms thrown up behind her with the elbows turned inside out"""
    T = .44
    p = t / T
    ph = TAU * p
    r.move('root', np.array([.014 * np.sin(ph), -.02, -.115 + .026 * np.cos(2 * ph + .4)]) * SC)
    r.rot('root', RX(-34), RZ(10 * np.cos(ph)), RY(5 * np.sin(ph)))
    r.spine(bend=36 + 5 * np.cos(2 * ph), side=7 * np.sin(ph), turn=-18 * np.cos(ph))
    r.solve()
    r.head_world(3 * np.sin(ph), 6 + 4 * np.sin(2 * ph), 13 * np.sin(ph + .6), share=.62)
    legs(r, p, .30, .30, .20, .30, wide=1.05, knee=.75)
    r.solve()
    for q, s in SG.items():
        sw = np.cos(ph + (np.pi if q == 'R' else 0))
        sh = r.pos('upperarm01_' + q)
        h = sh + nrm([s * .55, -.55 + .55 * sw, .60 - .35 * sw]) * ARM[q] * (.86 + .06 * sw)
        r.arm(q, h, (s * .3, .5, -1), nrm([s * .5, -.6 + .5 * sw, -.5]), nrm([s * .2, .5, .9]))
        r.curl(q, [12, 20 + 10 * sw, 26, 30], spread=9, thumb=5)
    jaw(r, 9 + 3 * np.sin(2 * ph))


def run3(r, t):
    """on all fours, faster than a dog: hands and feet in a gallop, the elbows above the back, the head upright"""
    T = .36
    p = t / T
    ph = TAU * p
    fl = np.cos(ph)
    r.move('root', np.array([0, -.06, -.235 + .045 * np.cos(ph + 2.4)]) * SC)
    r.rot('root', RX(-58 - 9 * np.cos(ph + 1.0)), RY(4 * np.sin(ph)))
    r.spine(bend=16 + 20 * np.cos(ph + 1.0), side=5 * np.sin(ph), turn=4 * np.sin(ph + .5))
    r.solve()
    r.head_world(4 * np.sin(ph * 1 + .3), 7 + 5 * np.sin(ph), 10 * np.sin(ph + .6), share=.72)
    legs(r, p + .02, .26, .40, .17, .22, wide=1.55, knee=1.1, gallop=.13)
    r.solve()
    for q, s in SG.items():
        y, z, pit = cyc(p + (.50 if q == 'R' else .62), .28, .20, .17, .30)
        sh = r.pos('upperarm01_' + q)
        h = np.array([s * .16 * SC, sh[1] + (y + .02) * SC, (.045 + z) * SC])
        r.arm(q, h, (s * 1.0, -.7, 1.0), nrm([s * .15, 1, -.25 - z * 4]), nrm([0, .3 + z * 2, 1]))
        r.curl(q, [4 + z * 160, 2 + z * 190, 4 + z * 200, 8 + z * 200], spread=11, thumb=0)
    jaw(r, 13 + 5 * np.sin(ph))


def overtake(r, t):
    """one long bound, everything stretched out, then back into the gallop"""
    run3(r, t % .36)
    k = ease(t, .10, .38) * (1 - ease(t, .62, .90))
    if k > 0:
        P = [m.copy() for m in r.D]
        T0 = [x.copy() for x in r.T]
        r.reset()
        r.move('root', np.array([0, .10, -.06]) * SC)
        r.rot('root', RX(-66))
        r.spine(bend=-6)
        r.solve()
        r.head_world(0, 10, 0, share=.7)
        for q, s in SG.items():
            r.solve()
            r.leg(q, r.pos('upperleg01_' + q) + np.array([s * .08, -.40, .04]) * SC, (s * .6, .4, -1), toe=(s * .1, -.9, -.5), up=(0, -.5, .9))
            r.solve()
            r.arm(q, r.pos('upperarm01_' + q) + np.array([s * .10, .34, .05]) * SC, (s, .1, .8), (s * .1, 1, .1), (0, 0, 1))
            r.curl(q, 8, spread=14, thumb=0)
        r.D = [slerpm(a, b, k) for a, b in zip(P, r.D)]
        r.T = [a * (1 - k) + b * k for a, b in zip(T0, r.T)]
        r.solve()
        jaw(r, 18 * k)


def headturn(r, t):
    """on top of a run: the head goes round to the back, one bone at a time"""
    k = [ease(t, .00, .30), ease(t, .10, .42), ease(t, .20, .55), ease(t, .28, .70)]
    for b, w, x in (('neck01', 38, k[0]), ('neck02', 44, k[1]), ('neck03', 40, k[2]), ('head', 56, k[3])):
        r.rot(b, RZ(-w * x))
    r.rot('head', RY(8 * k[3] * np.sin(t * 30) * (1 - ease(t, .7, 1.0))))


def grin(r, t):
    k = ease(t, 0, .5)
    jaw(r, 8 * k + 1.2 * np.sin(t * 40) * k)
    r.rot('head', RX(-7 * k), RY(9 * k))


def hoodpose(r, t, T, k=1.0, land=0.0):
    """squatting on the bonnet like a frog, both palms on the glass, the face between them (the glass is in front of her)"""
    a, b = loopn(t, T, 1), loopn(t, T, 2)
    r.move('root', np.array([.012 * a, -.10 + .012 * b, -.350 - .10 * land]) * SC)
    r.rot('root', RX(-24 - 16 * land), RY(2 * a))
    r.spine(bend=32 + 2 * b + 16 * land, side=6 * a, turn=5 * loopn(t, T, 3))
    r.solve()
    r.head_world(7 * loopn(t, T, 4, 5), -2 + 4 * loopn(t, T, 5, 4) + 8 * land, 16 * loopn(t, T, 6, 4), share=.6)
    for q, s in SG.items():
        r.leg(q, np.array([s * .20, -.02, foot0[q][2] / SC + .005]) * SC, (s * 1.3, 1, .5), toe=(s * .55, 1, 0))
    r.solve()
    for i, (q, s) in enumerate(SG.items()):
        sl = max(0, loopn(t, T, 30 + i, 3)) * .05
        h = np.array([s * .165, .300, .66 - sl - .05 * land]) * SC
        r.arm(q, h, (s * 1.2, -.1, .55), nrm([s * .16, .12, 1]), nrm([s * .1, -1, .15]))
        r.curl(q, [5, 2, 4, 7], spread=12, thumb=0)
    jaw(r, 9 + 4 * loopn(t, T, 9, 5))


def land(r, t):
    """from the leap: arms and knees wide, down on all fours, the palms hit the glass"""
    k, h = ease(t, .30, .44), ease(t, .52, .66)
    hoodpose(r, 0, 3.0, land=np.sin(np.pi * np.clip((t - .36) / .4, 0, 1)) * 1.0)
    P, T0 = [m.copy() for m in r.D], [x.copy() for x in r.T]
    r.reset()
    r.move('root', np.array([0, 0, -.05]) * SC)
    r.rot('root', RX(-20))
    r.spine(bend=-8)
    r.solve()
    r.head_world(0, 4, 12, share=.5)
    for q, s in SG.items():
        r.solve()
        r.leg(q, r.pos('upperleg01_' + q) + np.array([s * .20, .10, -.24]) * SC, (s, 1, .2), toe=(s * .3, .8, -.6), up=(0, .5, .9))
        r.solve()
        r.arm(q, r.pos('upperarm01_' + q) + np.array([s * .26, .16, .14]) * SC, (s * .3, -1, -.3), nrm([s * .4, .5, .8]), nrm([s * .3, -.8, .5]))
        r.curl(q, 14, spread=15, thumb=0)
    r.D = [slerpm(a, b, k) for a, b in zip(r.D, P)]
    r.T = [a * (1 - k) + b * k for a, b in zip(r.T, T0)]
    r.solve()
    jaw(r, 20 * (1 - k))


def hood(r, t):
    hoodpose(r, t, 3.0)


def thrown(r, t):
    """flung off: the limbs go wherever the air takes them"""
    T = .8
    ph = TAU * t / T
    r.spine(bend=-14 + 22 * np.sin(ph), side=16 * np.cos(ph), turn=18 * np.sin(ph + 1))
    r.neck(bend=-20 * np.sin(ph + .8), side=24 * np.cos(ph + .5), turn=20 * np.sin(ph), head=.4)
    for q, s in SG.items():
        o = ph + (0 if q == 'R' else 2.1)
        r.solve()
        r.leg(q, r.pos('upperleg01_' + q) + np.array([s * (.16 + .08 * np.sin(o)), .20 * np.cos(o), -.26 + .08 * np.sin(o)]) * SC, (s * .8, np.sin(o + 1), .4), toe=(s * .3, .6, -.7), up=(0, .7, .7))
        r.solve()
        r.arm(q, r.pos('upperarm01_' + q) + np.array([s * (.24 + .06 * np.cos(o)), .18 * np.sin(o + 1), .20 * np.cos(o + .6)]) * SC, (s * .2, np.cos(o), -.8), nrm([s, np.sin(o), np.cos(o)]), nrm([0, np.cos(o), 1]))
        r.curl(q, 20 + 16 * np.sin(o), spread=12, thumb=0)
    jaw(r, 24)


def scream(r, t):
    k = ease(t, .04, .22) * (1 - ease(t, 1.7, 2.3))
    s_ = np.sin(t * 57) + .7 * np.sin(t * 91)
    jaw(r, 40 * k + 1.5 * s_ * k)
    r.neck(bend=-9 * k, side=8 * k * np.sin(t * 8), turn=1.4 * s_ * k, head=.5)
    r.rot('tongue02', RX(8 * k))
    r.rot('tongue03', RX(14 * k + 3 * s_ * k))


def idle(r, t):
    T = 6.0
    a, b = loopn(t, T, 1), loopn(t, T, 2)
    r.move('root', np.array([.010 * a, 0, -.030]) * SC)
    r.rot('root', RX(-8), RY(1.5 * a))
    r.spine(bend=42 + 1.5 * b, side=-4 * a, turn=4 * loopn(t, T, 3))
    r.solve()
    r.head_world(9 * loopn(t, T, 4), 0 + 3 * loopn(t, T, 5), 10 * loopn(t, T, 6), share=.5)
    for q, s in SG.items():
        r.leg(q, foot0[q] * [.7, 1, 1], (s * .4, 1, 0), toe=(s * .3, 1, 0))
        r.solve()
        r.arm(q, r.pos('upperarm01_' + q) + np.array([s * .05, .10 + .012 * loopn(t, T, 7 + s), 0]) * SC + np.array([0, 0, -ARM[q] * .90]), (s * .7, -1, 0), nrm([-s * .15, .35, -1]), nrm([s, .5, .2]))
        r.curl(q, [28, 32, 36, 40], spread=1, thumb=18)
    jaw(r, 4 + 2 * loopn(t, T, 9, 5))


write_clip('idle', 6.0, idle, fps=12)
write_clip('run1', .60, run1, fps=30)
write_clip('run2', .44, run2, fps=36)
write_clip('run3', .36, run3, fps=42)
write_clip('overtake', 1.08, overtake, fps=36, loop=False)
write_clip('headturn', 1.0, headturn, fps=30, loop=False)
write_clip('grin', .8, grin, fps=24, loop=False)
write_clip('land', .8, land, fps=36, loop=False)
write_clip('hood', 3.0, hood, fps=20)
write_clip('thrown', .8, thrown, fps=24)
write_clip('scream', 2.3, scream, fps=30, loop=False)
