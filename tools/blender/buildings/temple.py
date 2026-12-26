"""Abandoned forest monastery: naga stairs, corbelled brick gate, overgrown terrace, roofless hall.
Same plan as src/props/temple.js: stairs z -.6..-4.2, gate line z -4.8, terrace 15 x 15 at y 1.2."""
from tb import *
from parts import *
from thai import *

PY, ZG, PZ, BZ, PW, PD = 1.2, -4.8, -11.9, -14.3, 15.0, 15.0
LAT = 0xb08a72   # laterite
BRK = [0x94584a, 0x80483a, 0x6c3c32, 0x9c6a58]
STU = 0xd8d0be   # lime stucco


def wet(P, C, y0=0.0, k=1.0, h=.8):
    """algae black at the foot and in runs, moss green-grey on what faces up"""
    n = fbm(P * [1, .5, 1], 2.2, 5)
    low = (1 - smooth(y0, y0 + h, P[:, 1] + n * .5)) * .55 * k
    run = np.clip(noise(P * [4, .5, 4], 1.0, 9) * 1.8, 0, 1) * .45 * k
    C = C * (1 - np.clip(low + run, 0, .85))[:, None]
    g = np.clip(n * 2.2 + .1, 0, 1)[:, None] * .45 * k
    return C * (1 - g) + g * srgb(0x5a6038)


def brick(b, p, r=None, L=.24, h=.062, d=.115, col=None, ch=.006):
    b.add('conc', box(L, h, d, ch, 1), p, r, col=col if col is not None else BRK[int(b.u(0, 4))], vary=.2, dirt=.6, ao=.8)


def ruin(b, L, H, T, p, r, seed, lo=.35, face='moss'):
    """Brick wall, lime render gone at the top, crumbled down course by course. Local x -L/2..L/2"""
    ch = .072

    def h(x):
        x = np.asarray(x, float)
        q = np.floor(x / .25) * .25
        n = noise(np.stack([q * .55, q * 0 + seed, q * 0], 1)) * 1.5 + noise(np.stack([q * 2.1, q * 0 + seed, q * 0 + 3], 1)) * .5
        return np.round(H * np.clip(.68 + n * .62, lo, 1.0) / ch) * ch
    with b.at(p, r):
        for s, ry in ((1, 0), (-1, PI)):
            f = (lambda x: h(np.asarray(x) - L / 2)) if s > 0 else (lambda x: h(L / 2 - np.asarray(x)))
            pt = [(b.u(.8, L - .8), b.u(.3, H * .6), b.u(.35, .8), b.u(.2, .45)) for _ in range(max(1, int(L / 4)))]
            # rendered part stops two courses under the broken top
            wall_face(b, L, H, (-s * L / 2, 0, s * T / 2), ry, lambda x: np.maximum(f(x) - .16 - .12 * np.abs(noise(np.stack([np.asarray(x) * 3, np.asarray(x) * 0 + seed, np.asarray(x) * 0], 1))), .1), None, (face, STU), patches=pt, seed=seed * 3 + s, under='brick', tint=lambda P, C: wet(P, C, PY), step=.35, fine=.085)
        # stepped courses at the top, brick by brick, two wythes and the rubble core
        for i in range(int(L / .25)):
            x = -L / 2 + (i + .5) * .25
            t = float(h(np.array([x + .01]))[0])
            for w in (-1, 1):
                for j in range(4):
                    if j == 0 and b.u() < .35:
                        continue
                    brick(b, (x + b.u(-.012, .012) + (.06 if j % 2 else 0), t - ch * (j + 1) + .004, w * (T / 2 - .062)), (b.u(-.03, .03), b.u(-.05, .05), b.u(-.02, .02)), ch=0)
            b.add('g:soil', box(.27, .16, T - .2, .03, .5), (x, t - ch * b.u(1.6, 2.6) - .1, 0), (0, b.u(-.1, .1), b.u(-.1, .1)), col=0x6a5a44, vary=.2)


def steps(b):
    n, L, w = 8, 3.6, 2.4
    for i in range(n):
        y, z = (i + 1) / n * PY, -.6 - (i + .5) / n * L
        x = -w / 2
        while x < w / 2 - .05:
            q = min(b.u(.42, .66), w / 2 - x)
            if w / 2 - x - q < .2:
                q = w / 2 - x

            def df(V, z=z):
                wr = np.exp(-(V[:, 0] / .55) ** 2)
                V[:, 1] -= smooth(-.05, .0, V[:, 1] - y) * wr * smooth(-.1, .22, V[:, 2] - z) * .035
                return V + noise(V, 3.5, 3)[:, None] * [.008, .012, .012] + noise(V, 11, 3)[:, None] * .004
            b.add('conc', box(q - .008, .17, L / n + .05, .014, (.14, .17, .12), 2), (x + q / 2, y - .17, z), (0, 0, b.u(-.012, .012)), col=LAT, vary=.14, tint=lambda P, C: wet(P, C, y - .16, .8, .2), deform=(lambda V, x0=x + q / 2: (lambda W: W - [x0, y - .17, z])(df(V + [x0, y - .17, z]))))
            x += q
    # stringer walls the nagas lie on
    for s in (-1, 1):
        x = s * 1.45
        pr = [(-.2, 0), (.2, 0), (.2, .24), (.24, .26), (.24, .32), (.18, .35), (-.18, .35), (-.24, .32), (-.24, .26), (-.2, .24)]
        b.add('moss', sweep(pr, [(x, .25 + t * PY, -.45 - t * 3.95) for t in np.linspace(0, 1, 16)], up=(0, 1, 0)), col=STU, deform=lambda V: V + noise(V, 3, 6)[:, None] * [.012, .012, .0], tint=lambda P, C: wet(P, C, 0))
        b.add('moss', box(.40, 1.3, 3.8, .01, (.2, .2, .2)), (x, -.39, -2.4), rot(math.atan2(PY, 3.95), 0, 0), col=STU, tint=lambda P, C: wet(P, C, 0))
        mould(b, 'moss', redent(.27, .42, .05), [(.05, -.1), (.05, .10), (.02, .13), (0, .18), (0, .40), (.03, .44), (.06, .50), (.06, .56), (0, .60)], (x, 0, -.30), col=STU, seg=.12, tint=lambda P, C: wet(P, C, 0), deform=lambda V: V + noise(V, 5, 2)[:, None] * .012)


def terrace(b):
    # front retaining wall: laterite blocks, header course, a bulge where the roots push
    for s in (-1, 1):
        x0, x1 = (1.68, 7.5) if s > 0 else (-7.5, -1.68)
        for j in range(4):
            x = x0 - (j % 2) * .22
            while x < x1:
                q = b.u(.42, .62)
                a, c = max(x, x0), min(x + q, x1)
                x += q
                if c - a < .12 or b.u() < .015:
                    continue
                out = b.u(-.012, .018) + .05 * math.exp(-((a - s * 4.6) / 1.0) ** 2) * (j > 1)
                b.add('conc', box(c - a - .012, .285, .32, .020, (.13, .12, .3), 1, faces='xXyYZ'), ((a + c) / 2, j * .295 - .01, -4.40 + .40 - .16 + out - .4), (b.u(-.012, .012), b.u(-.015, .015), 0), col=LAT, vary=.18,
                      deform=lambda V: V + noise(V + a, 5, j)[:, None] * [.0, .008, .014] + np.clip(noise(V + a, 17, j), 0, 1)[:, None] * [0, 0, -.03], tint=lambda P, C: wet(P, C, 0, 1, 1.0))
        b.add('g:soil', surf([x0, x1], [-.1, 1.18], lambda U, W: np.stack([U, W, U * 0 - 4.66], 1)), col=0x3a3024)
    for (L, p, r) in ((PD, (PW / 2, -.05, PZ + PD / 2), PI / 2), (PD, (-PW / 2, -.05, PZ - PD / 2), -PI / 2), (PW, (PW / 2, -.05, PZ - PD / 2), PI)):
        wall_face(b, L, PY + .05, p, r, None, None, ('moss', LAT), seed=int(abs(p[0]) + abs(p[2])), step=.5, tint=lambda P, C: wet(P, C, 0, 1, 1.1))
    # deck: soil and moss with the remains of terracotta paving
    def top(U, Z):
        n = noise(np.stack([U * .5, U * 0, Z * .5], 1)) * .05 + noise(np.stack([U * 2.2, U * 0, Z * 2.2], 1)) * .02
        return PY + n - .035 - .03 * smooth(.5, 0, np.minimum(PW / 2 - np.abs(U), PD / 2 - np.abs(Z - PZ)))
    V, F, UV = surf(np.linspace(-7.5, 7.5, 46), np.linspace(PZ - 7.5, PZ + 7.5, 46), lambda U, Z: np.stack([U, top(U, Z), Z], 1))

    def gc(P):
        n = fbm(P, .6, 4)
        m = np.clip(n * 2 + .45, 0, 1)[:, None]
        return srgb(0x7a6a52) * (1 - m) + m * srgb(0x5c6238)
    b.add('g:soil', (V, F[:, ::-1], UV[:, ::-1]), col=gc, dirt=.4)
    t = .30
    for i in range(int(6.6 / t)):
        for j in range(int(14 / t)):
            x, z = -3.3 + (i + .5) * t, -5.1 - (j + .5) * t
            keep = noise(np.array([[x * .55, 3.3, z * .55]]))[0] - .34 * smooth(1.2, 3.3, abs(x)) + .30
            if keep < b.u(0, .16) or (abs(x) < 1.75 and abs(z - BZ) < 1.4):
                continue
            y = float(top(np.array([x]), np.array([z]))[0])
            b.add('conc', box(t - .012, .035, t - .012, 0, .4, faces='xXYzZ'), (x + b.u(-.004, .004), y - .012 + b.u(0, .018), z), (b.u(-.03, .03), b.u(-.02, .02), b.u(-.03, .03)), col=[0xb07a5c, 0x9a6448, 0xa87050, 0x8a5a44][int(b.u(0, 4))], vary=.15, tint=lambda P, C: wet(P, C, 0, .8))


def gate(b):
    ch = .072
    T = .75
    for s in (-1, 1):
        H = 3.4 if s < 0 else 2.3
        with b.at((s * 1.65, PY, ZG)):
            P = redent(T / 2, T / 2, .07, 2)
            tt = lambda P_, C: wet(P_, C, PY)
            top = lambda V: V + noise(V, 4, s)[:, None] * [.010, .004, .010]
            mould(b, 'moss', P, sc(BASE, .30, .62), (0, -.03, 0), col=STU, seg=.10, tint=tt, deform=top)
            # shaft: stucco survives on the lower part, naked brickwork above
            hs = 1.75 if s < 0 else 1.15
            mould(b, 'moss', P, [(0, .58)] + [(0, y) for y in np.linspace(.75, hs, 7)], col=STU, seg=.10, tint=tt, cap=False, deform=lambda V: np.stack([V[:, 0], V[:, 1] + smooth(hs - .5, hs, V[:, 1]) * noise(np.stack([np.arctan2(V[:, 0], V[:, 2]) * 2.2, V[:, 0] * 0 + s, V[:, 0] * 0], 1)) * .55, V[:, 2]], 1) * [1.0, 1, 1.0])
            for j in range(int((hs - .75) / ch), int((H - .02) / ch) + 1):
                y = .55 + (j - int(.55 / ch)) * ch if False else j * ch
                if y < hs - .55:
                    continue
                e = T / 2 - .055
                crum = smooth(H - .45, H, y)
                if y > H * .82 and s < 0:
                    e += .035 * min(3, int((y - H * .82) / (ch * 2)))  # corbelled capital
                n = 3
                for side in range(4):
                    for i in range(n):
                        if b.u() < crum * (.55 if s > 0 else .15):
                            continue
                        a = (i - (n - 1) / 2) * .245 + (.06 if j % 2 else -.06)
                        q = [(a, e, 0), (e, -a, PI / 2), (-a, -e, 0), (-e, a, PI / 2)][side]
                        brick(b, (q[0] + b.u(-.006, .006), y, q[1] + b.u(-.006, .006)), (b.u(-.012, .012), q[2] + b.u(-.02, .02), b.u(-.012, .012)))
            b.add('g:soil', box(T - .24, H - hs + .5, T - .24, .03, .15), (0, hs - .55, 0), col=0x6a5038)
            if s > 0:
                for i in range(16):
                    brick(b, (b.u(-.25, .25), H + b.u(-.02, .06), b.u(-.25, .25)), (b.u(-.4, .4), b.u(0, 3), b.u(-.4, .4)))
    # what is left of the corbelled arch: every course steps further into the opening, three wythes deep
    y0 = PY + 3.4 - .07
    for j in range(13):
        reach = -1.65 + .44 + .052 * j + .0045 * j * j
        back = -1.65 - .42 - .03 * min(j, 4) + max(0, j - 7) * .10
        x = back
        o = .12 if j % 2 else 0
        while x < reach - .06:
            q = min(.245, reach - x)
            for w in range(4):
                if j > 9 and b.u() < (j - 9) * .22:
                    continue
                if q > .1:
                    brick(b, (x + q / 2 + b.u(-.006, .006), y0 + j * ch, ZG - .21 + w * .14 + b.u(-.006, .006)), (b.u(-.012, .012), b.u(-.02, .02), b.u(-.01, .01) - .004 * j), L=q - .008, d=.13)
            x += .25 if x > back else .25 - o
    # stucco flame antefix still clinging to the haunch
    ornament(b, FLAME, .62, (-1.72, y0 + 13 * ch - .08, ZG), rot(0, 0, .10), 'moss', STU, th=.34, n=34, tint=lambda P, C: wet(P, C, 4))
    ornament(b, RAKA, .42, (-2.12, y0 + 4 * ch, ZG), rot(0, .0, .3), 'moss', STU, th=.36, n=24, mirror=True, tint=lambda P, C: wet(P, C, 4))
    # the fallen half: one corbelled lump still bonded, then loose bricks, all in the leaf litter
    with b.at((2.75, PY + .02, ZG - 1.0), rot(.28, .7, .42)):
        for j in range(5):
            for i in range(4 - (j > 3)):
                for w in range(3):
                    brick(b, (-.4 + i * .25 + (.12 if j % 2 else 0), j * ch, -.15 + w * .125), (b.u(-.02, .02), b.u(-.03, .03), 0))
    for i in range(70):
        a, q = b.u(0, 2 * PI), abs(b.rng.normal()) * .75
        x, z = 2.45 + math.cos(a) * q * 1.3, ZG - .8 + math.sin(a) * q
        brick(b, (x, PY - .035 + .13 * math.exp(-q * 2.2) * b.u(.2, 1.4), z), (b.u(-.5, .5) * (q < .8), b.u(0, 6), b.u(-.45, .45) * (q < .8)), L=b.u(.12, .24))


def hall(b):
    cols = [(s * 3.4, z) for s in (-1, 1) for z in (BZ + 3.4, BZ + .8, BZ - 1.8)]
    hs = [2.9, 1.5, 3.3, 1.0, 2.5, 2.1]
    for (x, z), h in zip(cols, hs):
        with b.at((x, PY, z), (b.u(-.02, .02), b.u(-.12, .12), b.u(-.025, .025))):
            mould(b, 'conc', redent(.33, .33, .05), [(.06, -.05), (.06, .10), (.02, .14), (0, .20)], col=LAT, seg=.12, tint=lambda P, C: wet(P, C, PY))
            y = .18
            while y < h:
                q = b.u(.26, .38)
                a = np.linspace(0, 2 * PI, 9)[:-1] + PI / 8
                r0 = .30 + b.u(-.01, .012)
                pr = [(0, 0), (r0 - .02, 0), (r0, .02), (r0 + .004, q / 2), (r0, q - .025), (r0 - .02, q - .006), (0, q - .006)]
                b.add('conc', lathe(pr, 24), (b.u(-.018, .018), y, b.u(-.018, .018)), (0, b.u(0, 6), 0), col=LAT, vary=.14, deform=lambda V, y=y: V + noise(V + [x, y, z], 4.5)[:, None] * [.03, .004, .03] + np.clip(noise(V + [x, y, z], 15), 0, 1)[:, None] * V * [-.10, 0, -.10], tint=lambda P, C: wet(P, C, PY, .9))
                y += q
            if h > 2:  # a scab of stucco still on the lower drums
                b.add('moss', lathe([(.335, .22), (.335, .8), (.33, 1.25)], 20, -.9, 1.5), col=STU, double=True, deform=lambda V: np.stack([V[:, 0], V[:, 1] + smooth(.7, 1.25, V[:, 1]) * noise(V * [3, 0, 3]) * .5, V[:, 2]], 1), tint=lambda P, C: wet(P, C, PY))
    # pedestal: ฐานสิงห์ in stucco over brick, two redented corners, broken at the right front
    with b.at((0, PY, BZ)):
        P = redent(1.40, 1.02, .10, 2)

        def dmg(V):
            d = np.exp(-(((V[:, 0] - 1.45) / .45) ** 2 + ((V[:, 2] - 1.05) / .45) ** 2 + ((V[:, 1] - .8) / .5) ** 2))
            return V * (1 - np.stack([d * .16, d * .10, d * .16], 1)) + noise(V, 4, 3)[:, None] * [.010, .006, .010]
        mould(b, 'moss', P, sc(BASE, 1.0, .72), (0, -.03, 0), col=STU, seg=.09, tint=lambda P_, C: wet(P_, C, PY), deform=dmg)
        mould(b, 'moss', P, [(.04, 0), (.10, .03), (.10, .08), (.16, .12), (.16, .18), (0, .21)], (0, .69, 0), col=STU, seg=.09, tint=lambda P_, C: wet(P_, C, PY + .5), deform=dmg)
        petals(b, redent(1.44, 1.06, .10, 2), .70, .10, .13, .05, 'moss', STU, p=(0, 0, 0))
        # lotus seat under the bronze: a row of petals turned down, a row turned up, their tips chipped
        cir = lambda r, n: [(r * math.cos(t), -r * math.sin(t)) for t in np.linspace(0, 2 * PI, n, endpoint=False)]
        SEAT = 0xa89e8c
        mould(b, 'moss', cir(.92, 36), [(.12, .88), (.22, .88), (.23, .93), (.16, .96), (.05, 1.08), (0, 1.15), (.03, 1.20), (.14, 1.36), (.17, 1.40), (.17, 1.45), (-.15, 1.45)], (0, 0, 0), col=SEAT, seg=.2, deform=lambda V: V + noise(V, 5, 8)[:, None] * [.012, .006, .012])
        petals(b, cir(.95, 22), 1.16, .22, .272, .17, 'moss', SEAT, up=False)
        petals(b, cir(.93, 22), 1.15, .24, .265, .15, 'moss', SEAT)
        for i in range(14):
            brick(b, (1.45 + b.u(-.2, .35), b.u(0, .10), 1.35 + b.u(-.1, .35)), (b.u(-.4, .4), b.u(0, 6), b.u(-.4, .4)), L=b.u(.1, .22))


SEMA = [(-.17, 0), (-.20, .10), (-.235, .30), (-.225, .46), (-.15, .60), (-.06, .70), (0, .82), (.06, .70), (.15, .60), (.225, .46), (.235, .30), (.20, .10), (.17, 0), (.08, -.03), (-.08, -.03)]


def semas(b):
    S = [[-5.2, BZ + 4.6], [0, BZ + 5.2], [5.2, BZ + 4.6], [-5.6, BZ], [5.6, BZ], [-5.2, BZ - 3.4], [0, BZ - 3.9], [5.2, BZ - 3.4]]
    for i, (x, z) in enumerate(S):
        t = b.u(-.10, .10) + (.25 if i == 4 else 0)
        with b.at((x, PY - (.14 if i % 3 == 0 else .02), z), rot(t, math.atan2(x, z - BZ) + PI, t * .6)):
            mould(b, 'conc', redent(.21, .13, .03), sc(BASE, .16, .30), col=0xa89c8a, seg=.1, tint=lambda P, C: wet(P, C, PY), deform=lambda V: V + noise(V, 6)[:, None] * .01)
            V, F, UV = plate(curve(np.array(SEMA), 40, True).tolist(), .10, .022, res=2)
            b.add('conc', (V, F, UV), (0, .33, 0), col=0xb0a692, deform=lambda V: V + noise(V, 6, i)[:, None] * [.008, .008, .006], tint=lambda P, C: wet(P, C, PY))
            for s in (-1, 1):  # raised central rib and scroll
                b.add('conc', sweep([(-.018, 0), (.018, 0), (.010, .014), (-.010, .014)], [(0, y, s * .048) for y in np.linspace(.36, .98, 6)], up=(0, 0, s)), col=0xb0a692, tint=lambda P, C: wet(P, C, PY))
                for sx in (-1, 1):
                    vine(b, spiral((sx * .085, .28), .075, 1.2, PI / 2, sx, 18, None), .014, (0, .33, s * .050), (0, 0 if s > 0 else PI, 0), 'conc', 0xb0a692, leaves=False)


def belfry(b):
    with b.at((4.6, PY, -7.8), -.3):
        for s in (-1, 1):
            b.beam((s * .80, -.15, 0), (s * .77, 2.62, 0), .15, .15, 'wood', 0xa89480, up=(0, 0, 1), warp=.015, r=.015, tint=lambda P, C: C * (.45 + .55 * smooth(PY, PY + .9, P[:, 1]))[:, None])
            mould(b, 'conc', redent(.16, .16, .02), [(.04, -.06), (.04, .12), (0, .16)], (s * .8, 0, 0), col=LAT, seg=.1, tint=lambda P, C: wet(P, C, PY))
            b.beam((s * .77, 2.05, 0), (s * .28, 2.56, 0), .07, .09, 'wood', 0x9a8672)
        b.beam((-1.05, 2.63, 0), (1.05, 2.60, .01), .13, .16, 'wood', 0xa89480, warp=.01, sag=.015)
        f = section(.72, .62, .10)
        with b.at((0, 2.78, 0), PI / 2):
            tt = lambda P, C: C * (.45 + .6 * smooth(-.3, .3, fbm(P, 2, 5)))[:, None]
            for sd in (1, -1):
                tiles(b, f, .02, 1.0, -1.25, 1.25, sd, 6, .13, 0xb07a62, .013, seed=sd + 5, tint=tt, rough=2.0)
                b.add('wood', surf(np.linspace(0, 1, 6), np.linspace(-1.2, 1.2, 5), lambda U, Z: np.stack([f(U)[0] * sd, f(U)[1] - .03, Z], 1)), col=0x7a6654, double=True)
            b.add('conc', sweep([(-.05, -.05), (.05, -.05), (.04, .02), (0, .045), (-.04, .02)], [(0, .64, z) for z in np.linspace(-1.24, 1.24, 6)]), col=0x9a8e7c)
            for dz in (1, -1):
                gable_trim(b, f, .01, 1.0, dz * 1.25, dz, .34, 'wood', 0xa08a74, chofa=.9 if dz > 0 else 0, mosaic=False, step=.09, board=0xa08a74)
                b.add('wood', plate([(-.58, .06), (.58, .06), (0, .56)], .018), (0, 0, dz * 1.14), col=0x8a7460)
        # temple bell, green with verdigris, rope of nailed iron and the striking log
        pr = [(0, .64), (.07, .635), (.125, .60), (.165, .53), (.185, .42), (.20, .30), (.222, .16), (.255, .05), (.275, .015), (.275, 0), (.245, -.004), (.225, .03), (.17, .30), (.13, .5), (0, .56)]
        gb = lambda P, C: C * (1 - .55 * np.clip(noise(P * [6, 1.2, 6], 1, 4) * 2 + .3, 0, 1))[:, None] + np.clip(noise(P, 7, 2) * 2, 0, 1)[:, None] * srgb(0x4a7a64) * .6
        b.add('g:bronze', lathe(np.concatenate([curve(np.array(pr[:9]), 24), np.array(pr[9:])])[::-1], 36), (0, 1.72, 0), col=0x7a6a48, double=True, tint=gb)
        for y in (.10, .13, .40, .43):
            a = np.linspace(0, 2 * PI, 33)
            rr = np.interp(y, [.05, .16, .30, .42], [.257, .224, .202, .187])
            b.add('g:bronze', tube(np.stack([np.cos(a) * rr, a * 0 + y, np.sin(a) * rr], 1), .007, 6, caps=False), (0, 1.72, 0), col=0x7a6a48, tint=gb)
        b.add('g:bronze', tube(curve([(-.05, .62, 0), (-.045, .70, 0), (0, .74, 0), (.045, .70, 0), (.05, .62, 0)], 12), .014, 8), (0, 1.72, 0), col=0x7a6a48, tint=gb)
        chain(b, (0, 2.45, 0), (0, 2.58, 0), .036, .005, 0x5a4a3c)
        bamboo(b, (-.72, 1.86, .03), (-.34, 1.88, .02), .035, 0x9a8a62, 9)
        for x in (-.64, -.42):
            b.rope([(x, 1.88, .025), (x, 2.2, .01), (x - .01, 2.60, 0)], .006, 0x6a5a44, 20)


def build():
    b = Builder(91)
    steps(b)
    terrace(b)
    gate(b)
    for s in (-1, 1):
        ruin(b, PD - 1.0, 1.8, .45, (s * (PW / 2 - .3), PY - .04, PZ), PI / 2, 3 + s, face='moss')
        ruin(b, PW / 2 - 2.6, 1.6, .45, (s * (PW / 4 + 1.0), PY - .04, ZG), 0, 8 + s)
    ruin(b, PW - .6, 2.2, .45, (0, PY - .04, PZ - PD / 2 + .4), 0, 12)
    hall(b)
    semas(b)
    belfry(b)
    return b.finish(near=.2, far=1.8, rays=14, ground=0)
