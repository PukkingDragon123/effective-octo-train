# เปรต: five and a half metres of bones that take a long time to move. Positions in metres of the finished model.
SC = SCALE
ARM = {q: np.linalg.norm(rig0.h[rig0.i['lowerarm01_' + q]] - rig0.h[rig0.i['upperarm01_' + q]]) + np.linalg.norm(rig0.h[rig0.i['wrist_' + q]] - rig0.h[rig0.i['lowerarm01_' + q]]) for q in 'RL'}
SG = {'R': 1, 'L': -1}
foot0 = {q: rig0.h[rig0.i['foot_' + q]].copy() for q in 'RL'}
jaw = lambda r, d: r.rot('jaw', RX(-d))


def eyes(r, yaw=0, pitch=0):
    for q in 'RL':
        r.rot('eye_' + q, RX(pitch), RZ(yaw))


def feet(r, drop=0, back=0, wide=.72, knee=.35, off=None):
    for q, s in SG.items():
        p = foot0[q] * [wide, 1, 1] + np.array(off[q] if off else (0, 0, 0))
        r.leg(q, p, (s * knee, 1, 0), toe=(s * .22, 1, 0))


def hang(r, q, out=.05, fwd=.02, k=.985, curl=22, turn=0.0, t=0):
    """an arm that hangs plumb from wherever the shoulder is"""
    s = SG[q]
    r.solve()
    p = r.pos('upperarm01_' + q) + np.array([s * out * SC, fwd * SC, -ARM[q] * k])
    r.arm(q, p, (s * .5, -1, .1), (s * .10, .12, -1), (s, .35 + turn, 0))
    r.curl(q, [curl, curl * 1.2, curl * 1.35, curl * 1.5], spread=3, thumb=curl * .7)


def base(r, t, T, sway=1.0, bend=17):
    a, b = loopn(t, T, 1) * sway, loopn(t, T, 2) * sway
    br = np.sin(2 * np.pi * t / T * round(T / 4.5))
    r.move('root', [a * .035 * SC, (.012 + .010 * b) * SC, -.030 * SC])
    r.rot('root', RY(a * 1.3))
    r.spine(bend=bend + 1.2 * br + 1.5 * b, side=-a * 3.2, turn=3 * loopn(t, T, 3))
    for q, s in SG.items():
        r.rot('clavicle_' + q, RY(s * (7 + 1.2 * br)), RZ(-s * 6))        # shoulders dropped and pulled forward


def idle(r, t):
    T = 9.0
    base(r, t, T)
    r.neck(bend=10 + 3 * loopn(t, T, 5), side=5 * loopn(t, T, 6), turn=9 * loopn(t, T, 7), head=.2)
    r.rot('head', RX(16 + 3 * loopn(t, T, 8)), RY(5 * loopn(t, T, 9)))
    feet(r)
    for i, q in enumerate('RL'):
        tw = max(0, loopn(t, T, 20 + i, 5) - .75) * 60
        hang(r, q, fwd=.03 + .02 * loopn(t, T, 30 + i), curl=20 + 9 * loopn(t, T, 40 + i) + tw)
    eyes(r, 4 * loopn(t, T, 50, 4), 2 * loopn(t, T, 51, 4))


def turn(r, t):
    """shifting his weight from foot to foot while the whole height comes round"""
    T = 5.0
    p = t / T
    a = np.sin(2 * np.pi * p)
    base(r, t, T, .5, 20)
    r.move('root', [a * .060 * SC, 0, -.02 * SC * abs(a)])
    r.spine(side=-a * 5, turn=8)
    r.neck(bend=14, turn=14, side=-a * 4, head=.3)
    r.rot('head', RX(14))
    up_ = lambda x: max(0, np.sin(2 * np.pi * x)) ** 1.5
    feet(r, off={'R': (0, .05 * SC * up_(p + .5), .085 * SC * up_(p + .5)), 'L': (0, .05 * SC * up_(p), .085 * SC * up_(p))})
    for q, s in SG.items():
        hang(r, q, out=.06, fwd=.03 + s * a * .035, curl=24)


def walk(r, t):
    T = 5.2
    p = t / T
    ph = 2 * np.pi * p
    r.move('root', [-np.sin(ph) * .045 * SC, .02 * SC, (-.050 + .018 * np.cos(2 * ph)) * SC])
    r.rot('root', RZ(5 * np.cos(ph)), RY(-2.5 * np.sin(ph)))
    r.spine(bend=24 + 2 * np.cos(2 * ph), side=3.5 * np.sin(ph), turn=-9 * np.cos(ph))
    for q, s in SG.items():
        r.rot('clavicle_' + q, RY(s * 7), RZ(-s * 6))
    r.neck(bend=16 + 3 * np.cos(2 * ph + .6), turn=4 * np.cos(ph + .5), head=.2)
    r.rot('head', RX(30))

    def step(x):
        x %= 1
        if x < .62:
            k = x / .62
            return (.26 - .52 * k), 0.0, 1 - 0 * k
        k = (x - .62) / .38
        return -.26 + .52 * smooth(k), np.sin(np.pi * k) ** 1.2 * .13, 1

    for q, s in SG.items():
        y, z, _ = step(p + (0 if q == 'R' else .5))
        x = p + (0 if q == 'R' else .5)
        x %= 1
        pit = (-38 * smooth((x - .48) / .16) * (1 - smooth((x - .66) / .14)) + 16 * np.exp(-((x - .97) / .05) ** 2) + 16 * np.exp(-((x + .03) / .05) ** 2))
        toe = RX(pit) @ np.array([s * .15, 1, 0])
        r.leg(q, foot0[q] * [.62, 1, 1] + np.array([0, y, z + max(0, -pit) * .0020]) * SC, (s * .25, 1, 0), toe=toe, up=RX(pit) @ np.array([0, 0, 1.]))
    for q, s in SG.items():
        sw = np.cos(ph + (np.pi if q == 'R' else 0) - .5)
        hang(r, q, out=.05, fwd=.03 + .13 * sw, k=.97, curl=20 + 6 * sw)


def bow(r, t):
    """folds down until the head is at a car window: knees out, one hand on the road, the other on its own knee"""
    k = ease(t, .3, 5.6)
    k2 = ease(t, 0, 3.6)
    kh = ease(t, 2.2, 6.6)
    br = loopn(t, 7.0, 3) * .3
    r.move('root', np.array([.02 * k, -.30 * k2 + .012 * (1 - k), -.030 - .40 * k]) * SC)
    r.rot('root', RX(-22 * k))
    r.spine(bend=17 + 58 * k + br, side=-5 * k, turn=6 * k * (1 - kh))
    for q, s in SG.items():
        r.rot('clavicle_' + q, RY(s * (7 - 12 * k)), RZ(-s * (6 + 10 * k)))
    r.neck(bend=10 + 26 * k - 34 * kh, side=4 * k, turn=0, head=.1)
    r.solve()
    r.head_world(yaw=0, pitch=-8 * k + 14 * (1 - k), roll=10 * np.sin(np.pi * k) + 7 * kh, k=.35 + .65 * k, share=.25)
    feet(r, wide=.72 + .35 * k, knee=.35 + .9 * k)
    # the left hand comes down on the road, the right settles on the knee
    r.solve()
    for q, s in SG.items():
        r.solve()
        sh = r.pos('upperarm01_' + q)
        h0 = sh + np.array([s * .05 * SC, .03 * SC, -ARM[q] * .985])
        if q == 'L':
            h1 = np.array([-.34 * SC, .34 * SC, .055 * SC])
            f1, b1, c1 = np.array([-.25, 1, -.18]), np.array([0, .18, 1]), [2, 0, 2, 6]
        else:
            r.solve()
            kn = r.pos('lowerleg01_R')
            h1 = kn + np.array([.02, .05, .050]) * SC
            f1, b1, c1 = np.array([.1, .75, -.8]), np.array([.35, .75, .7]), [30, 34, 38, 40]
        a = ease(t, 1.0 if q == 'L' else 1.6, 5.0)
        p = h0 * (1 - a) + h1 * a + np.array([s * .10, .06, .05]) * SC * np.sin(np.pi * a)
        fd = np.array([s * .10, .12, -1]) * (1 - a) + f1 * a
        bk = np.array([s, .35, 0]) * (1 - a) + b1 * a
        r.arm(q, p, (s * (.5 + .8 * a), -1 + .6 * a, .1 + .7 * a), fd, bk)
        c0 = np.array([22, 26, 30, 33])
        r.curl(q, (c0 * (1 - a) + np.array(c1) * a).tolist(), spread=3 + 9 * a, thumb=15 * (1 - a))


def reach(r, t):
    """from the bow: the hand comes off the knee and opens in front of the glass"""
    bow(r, 7.0)
    a, o = ease(t, .2, 2.6), ease(t, 1.6, 3.2)
    r.solve()
    sh = r.pos('upperarm01_R')
    h0 = r.pos('wrist_R')
    h1 = sh + np.array([.02 * SC, ARM['R'] * .80, -.05 * SC])
    p = h0 * (1 - a) + h1 * a + np.array([.12, -.05, .06]) * SC * np.sin(np.pi * a)
    f = np.array([.1, .75, -.8]) * (1 - a) + np.array([-.10, 1, .05 + .35 * o]) * a
    b = np.array([.35, .75, .7]) * (1 - a) + np.array([.15, -.35, 1]) * a
    r.arm('R', p, (1.2, -.4, .5), f, b)
    # undo the curl of the bow, then open and hook the fingers
    for i in range(1, 6):
        for j in range(1, 4):
            r.D[r.i[f'finger{i}-{j}_R']] = np.eye(3)
    g = 34 * (1 - a) + 24 * a * (1 - o) + 10 * o
    r.curl('R', [g, g * .8, g, g * 1.3], spread=4 + 12 * o, thumb=6)


def scream(r, t):
    """played on top of any pose"""
    k = ease(t, .10, .55) * (1 - ease(t, 2.6, 3.4))
    pre = ease(t, 0, .18) * (1 - ease(t, .18, .4))
    sh = np.sin(t * 47) * .9 + np.sin(t * 71) * .6
    jaw(r, 46 * k)
    r.neck(bend=-16 * k + 12 * pre, side=3 * k * np.sin(t * 9) + sh * .5 * k, turn=5 * k * np.sin(t * 6.3), head=.45)
    r.spine(bend=-6 * k)
    for q, s in SG.items():
        r.rot('clavicle_' + q, RY(-s * 9 * k))
        r.rot('upperarm01_' + q, RY(-s * 14 * k), RX(6 * k))
        r.rot('lowerarm01_' + q, RX(9 * k + sh * k))
        r.curl(q, [-12 * k, -14 * k, -12 * k, -10 * k], spread=10 * k)
    for n in ('tongue02', 'tongue03'):
        r.rot(n, RX(12 * k + sh * 2 * k))


write_clip('idle', 9.0, idle, fps=12)
write_clip('turn', 5.0, turn, fps=15)
write_clip('walk', 5.2, walk, fps=18)
write_clip('bow', 7.0, bow, fps=12, loop=False)
write_clip('reach', 3.4, reach, fps=14, loop=False)
write_clip('scream', 3.4, scream, fps=30, loop=False)
