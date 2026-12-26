# นางตานี: hangs in the air as if from a thread; every gesture is slow, graceful and slightly too long.
ARM = {q: np.linalg.norm(rig0.h[rig0.i['lowerarm01_' + q]] - rig0.h[rig0.i['upperarm01_' + q]]) + np.linalg.norm(rig0.h[rig0.i['wrist_' + q]] - rig0.h[rig0.i['lowerarm01_' + q]]) for q in 'RL'}
SG = {'R': 1, 'L': -1}
jaw = lambda r, d: r.rot('jaw', RX(-d))
nrm = lambda a: np.asarray(a, float) / np.linalg.norm(a)


def eyes(r, yaw=0, pitch=0):
    for q in 'RL':
        r.rot('eye_' + q, RX(pitch), RZ(yaw))


def hangbody(r, t, T, amp=1.0):
    a, b, c = loopn(t, T, 1) * amp, loopn(t, T, 2) * amp, loopn(t, T, 3, 2) * amp
    r.move('root', [.012 * a, .010 * b, .018 * c])
    r.rot('root', RY(1.6 * a), RX(1.2 * b))
    r.spine(bend=-3 + 1.2 * c, side=-3.0 * a, turn=3 * loopn(t, T, 4) * amp)
    # legs together, trailing a little; the feet hang by their own weight
    for q, s in SG.items():
        r.rot('upperleg01_' + q, RX(-3 + 1.5 * loopn(t, T, 5) * amp + (1.5 if q == 'L' else 0)))
        r.rot('lowerleg01_' + q, RX(-5 - (2.5 if q == 'L' else 0) - 1.5 * loopn(t, T, 6) * amp))
        r.rot('foot_' + q, RX(-46 - (4 if q == 'L' else 0) + 2 * loopn(t, T, 7) * amp), RY(-s * 5))
        r.rot('toe1-1_' + q, RX(-10))
        r.rot('toe3-1_' + q, RX(-13))


def side_arm(r, q, t, T, k=1.0, out=.055, fwd=.045):
    s = SG[q]
    r.solve()
    p = r.pos('upperarm01_' + q) + np.array([s * out, fwd + .012 * loopn(t, T, 11 + s), -ARM[q] * .975])
    return p, np.array([s * .6, -1, 0]), np.array([s * .05, .22, -1]), np.array([s, .30, 0])


def fingers(r, q, base=(16, 13, 15, 20), spread=2, thumb=14):
    r.curl(q, list(base), spread=spread, thumb=thumb, joints=(1.1, .8, .5))


def rest_arm(r, q, t, T):
    p, pole, f, b = side_arm(r, q, t, T)
    r.arm(q, p, pole, f, b)
    fingers(r, q)


def face(r, yaw, pitch, roll):
    r.solve()
    r.head_world(yaw, pitch, roll, share=.5)


def idle(r, t):
    T = 9.0
    hangbody(r, t, T)
    face(r, 5 * loopn(t, T, 21), -5 + 1.5 * loopn(t, T, 22), 4 + 3 * loopn(t, T, 23))
    for q in 'RL':
        rest_arm(r, q, t, T)
    eyes(r, 1.5 * loopn(t, T, 24, 4), 3)


def beckon(r, t):
    """the Thai way: arm out at the height of the breast, palm down, the four fingers folding toward her"""
    T = 4.6
    hangbody(r, t, 9.0, .5)
    a = ease(t, 0, 1.2) * (1 - ease(t, 3.7, 4.6))
    w = [np.clip(max(np.exp(-((t - c - .06 * i) / .17) ** 2) for c in (1.55, 2.25, 2.95)), 0, 1) for i in range(4)]
    m = np.mean(w)
    r.spine(bend=3 * a, turn=4 * a)
    face(r, 2 * a, -4 - 3 * a - 2 * m * a, 4 + 10 * a)
    rest_arm(r, 'L', t, 9.0)
    p, pole, f, b = side_arm(r, 'R', t, 9.0)
    sh = r.pos('upperarm01_R')
    h1 = sh + np.array([.055, .40 + .018 * m, -.085 + .030 * m])
    k = smooth(a)
    p = p * (1 - k) + h1 * k + np.array([.07, .07, 0]) * np.sin(np.pi * k)
    f1 = nrm([-.10, 1, .10 - .55 * m])
    b1 = nrm([.10, .10 + .55 * m, 1])
    r.arm('R', p, nrm(pole * (1 - k) + np.array([.75, -.3, -.9]) * k), nrm(f * (1 - k) + f1 * k), nrm(b * (1 - k) + b1 * k))
    cu = [16 * (1 - k) + k * (3 + 52 * x) for x in w]
    r.curl('R', cu, spread=2 + 2 * k, thumb=14, joints=(1.15, .8, .45))
    eyes(r, 0, 3)


def tilt(r, t):
    """the head goes over, and goes on going over"""
    hangbody(r, t, 9.0, .3)
    k = ease(t, .2, 2.6)
    k2 = ease(t, 2.9, 3.05)
    face(r, 0, -4 - 3 * k, 4 + 26 * k + 11 * k2)
    r.spine(side=5 * k)
    for q in 'RL':
        rest_arm(r, q, t, 9.0)
    eyes(r, 0, 3)


def change(r, t):
    """played on top: the chin sinks, two small snaps, the mouth comes open behind the smile"""
    a, b, c = ease(t, .1, 1.1), ease(t, 1.25, 1.31), ease(t, 1.72, 1.78)
    r.rot('head', RY(9 * b - 15 * c), RX(-11 * a + 4 * b), RZ(4 * b - 6 * c))
    r.rot('neck02', RX(-5 * a), RY(4 * b - 7 * c))
    jaw(r, 3 * a + 6 * b + 9 * c)
    eyes(r, 0, 9 * a)


def wai(r, t):
    """palms together before the face, and a deep slow bow of the head"""
    hangbody(r, t, 9.0, .3)
    a = ease(t, 0, 1.3) * (1 - ease(t, 3.3, 4.4))
    n = ease(t, 1.1, 1.9) * (1 - ease(t, 2.6, 3.4))
    r.spine(bend=5 * a + 13 * n)
    face(r, 0, -4 - 6 * a - 30 * n, 4 * (1 - a))
    r.solve()
    c = r.pos('spine01')
    hd = r.pos('head')
    for q, s in SG.items():
        p, pole, f, b = side_arm(r, q, t, 9.0)
        k = smooth(a)
        h1 = np.array([s * .030, hd[1] + .115, hd[2] - .175])
        p = p * (1 - k) + h1 * k + np.array([s * .10, .06, 0]) * np.sin(np.pi * k)
        f1, b1 = nrm([-s * .05, .26, 1]), nrm([s, -.02, .05])
        r.arm(q, p, nrm(pole * (1 - k) + np.array([s * .9, -.1, -.8]) * k), nrm(f * (1 - k) + f1 * k + np.array([0, .8, 0]) * np.sin(np.pi * k)), nrm(b * (1 - k) + b1 * k))
        r.curl(q, [x * (1 - k) + 1.5 * k for x in (16, 13, 15, 20)], spread=2 * (1 - k), thumb=14 * (1 - k) + 4 * k, joints=(1.1, .8, .5))
    eyes(r, 0, -10 * n + 2)


def claw(r, t):
    """both hands come up, far too quickly, for a face"""
    hangbody(r, t, 9.0, .3)
    k = ease(t, 0, .45)
    r.spine(bend=10 * k)
    face(r, 0, -2 - 4 * k, 4 + 8 * k)
    r.solve()
    for q, s in SG.items():
        p, pole, f, b = side_arm(r, q, t, 9.0)
        sh = r.pos('upperarm01_' + q)
        h1 = sh + np.array([-s * .02, .44, .10])
        r.arm(q, p * (1 - k) + h1 * k, nrm(pole * (1 - k) + np.array([s * 1.1, -.2, -.5]) * k), nrm(f * (1 - k) + np.array([-s * .25, 1, .55]) * k), nrm(b * (1 - k) + np.array([s * .55, -.45, .8]) * k))
        r.curl(q, [16 * (1 - k) + x * k for x in (30, 26, 28, 34)], spread=2 + 12 * k, thumb=20, joints=(.35, 1.1, 1))
    jaw(r, 5 * k)


def scream(r, t):
    k = ease(t, .04, .25) * (1 - ease(t, 1.9, 2.6))
    s_ = np.sin(t * 49) + .7 * np.sin(t * 77)
    jaw(r, 36 * k + s_ * k)
    r.neck(bend=-8 * k, side=6 * k * np.sin(t * 6), turn=s_ * .8 * k, head=.5)
    r.rot('tongue02', RX(10 * k))


write_clip('idle', 9.0, idle, fps=12)
write_clip('beckon', 4.6, beckon, fps=24, loop=False)
write_clip('tilt', 3.6, tilt, fps=20, loop=False)
write_clip('change', 2.2, change, fps=30, loop=False)
write_clip('wai', 4.4, wai, fps=20, loop=False)
write_clip('claw', .6, claw, fps=30, loop=False)
write_clip('scream', 2.6, scream, fps=30, loop=False)
