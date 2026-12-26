"""Roadside salas, bus shelter, village shelter, noodle stall. Dimensions follow src/props/sala.js and roadside.js."""
from tb import *
from parts import *
from thai import section, tiles, redent, mould, sc, BASE, CORN

LIME = 0xe4dccb
TB, TBD = 0xc0ac94, 0xa28e78


def damp(y0=0.0, k=.8):
    def f(P, C):
        n = noise(P * [3.2, .5, 3.2], 1.0, 3) + .6 * noise(P * [10, 1, 10], 1.0, 8)
        g = np.clip(n * 1.7 + .05, 0, 1) * k
        low = (1 - smooth(y0, y0 + .8, P[:, 1] + n * .3)) * .6
        return C * (1 - np.clip(g * .55 + low, 0, .85))[:, None]
    return f


def slab(b, W, D, y, th=.22, col=0xc8beac, seed=1, cz=0.0, mat='floor', broken=True):
    """Poured floor with worn arrises, chipped edges"""
    us = lines(-W / 2, W / 2, .22)
    vs = lines(-D / 2, D / 2, .22, [(D / 2 - .10, D / 2, .03)])

    def top(U, V):
        e = np.minimum(W / 2 - np.abs(U), D / 2 - np.abs(V))
        n = noise(np.stack([U * 2.4, V * 2.4, U * 0 + seed], 1)) + .5 * noise(np.stack([U * 8, V * 8, U * 0 + seed], 1))
        chip = smooth(.10, 0, e) * np.clip(n * 2 + .2, 0, 1) * (.05 if broken else .012)
        return y + noise(np.stack([U, V, U * 0 + seed], 1), .8) * .008 - chip
    V, F, UV = surf(us, vs, lambda U, Z: np.stack([U, top(U, Z), Z], 1))

    def fc(P):
        n = fbm(P, 1.3, seed)
        e = np.minimum(W / 2 - np.abs(P[:, 0]), D / 2 - np.abs(P[:, 2] - cz))
        return np.tile(srgb(col), (len(P), 1)) * (.82 + n * .7 - .35 * smooth(.5, 0, e) * (.6 + n))[:, None]
    b.add(mat, (V, F[:, ::-1], UV[:, ::-1]), (0, 0, cz), col=fc)
    # sides
    for (L, p, r) in ((W, (0, 0, D / 2 + cz), 0), (W, (0, 0, -D / 2 + cz), PI), (D, (W / 2, 0, cz), PI / 2), (D, (-W / 2, 0, cz), -PI / 2)):
        xs = lines(-L / 2, L / 2, .2)

        def sd(U, t):
            n = noise(np.stack([U * 3, t * 2, U * 0 + p[0]], 1))
            return np.stack([U, y - .012 - t * th, .0 + n * .012 + .012 * t], 1)
        V, F, UV = surf(xs, np.linspace(0, 1, 4), sd)
        b.add('conc', (V, F[:, ::-1], UV[:, ::-1]), p, r, col=0xa89e8e, dirt=1.3)


def bench(b, x, z, w, d, r, y, legs=3, fh=.16):
    """In-situ concrete bench: rounded nose polished by use, bullnosed legs"""
    with b.at((x, 0, z), r):
        def df(V):
            V[:, 1] += noise(V, 1.6, x) * .006 - np.exp(-((V[:, 0] - .2 * w) / .25) ** 2) * .004
            return V
        b.add('conc', box(w, .075, d, .018, (.16, .1, .08), 2), (0, y - .075, 0), col=0xc8bca8, deform=df, tint=lambda P, C: C * (.8 + .5 * fbm(P, 2.2, 4))[:, None])
        for i in range(legs):
            lx = -w / 2 + .16 + i / max(1, legs - 1) * (w - .32)
            b.add('conc', box(.13, y - .07 - fh + .01, d * .78, .012, (.1, .1, .1)), (lx, fh - .01, 0), col=0xa89e8e, dirt=1.3)


def pillar(b, x, z, h, y0, w=.24, spall=False, col=LIME):
    G = damp(y0, .85)
    P = np.array([(w / 2, w / 2), (-w / 2, w / 2), (-w / 2, -w / 2), (w / 2, -w / 2)])
    with b.at((x, y0, z), (0, 0, b.u(-.004, .004))):
        mould(b, 'moss', P, [(.045, -.03), (.045, .13), (.03, .15), (.012, .17), (0, .19)] + [(0, t) for t in np.linspace(.35, h - .30, 7)] + [(0, h - .26), (.018, h - .24), (.018, h - .20), (.006, h - .18), (.02, h - .10), (.045, h - .06), (.045, h)], col=col, seg=.08, tint=G, deform=lambda V: V + noise(V, 4, x)[:, None] * [.005, 0, .005])
        # painted dado of old signal colours is long gone; bumpers of taxis chipped the corner instead
        if spall:
            for q in range(3):
                b.pipe((w / 2 - .012, .42 + q * .001, w / 2 - .012), (w / 2 - .010, .98, w / 2 - .012), .006, 6, 'steel', 0x6a3018) if q == 0 else None
            b.add('conc', plate(curve(np.array([(-.045, 0), (.02, -.03), (.05, .12), (.045, .40), (.0, .52), (-.04, .34)]), 26, True).tolist(), .012, .003), (w / 2 - .035, .43, w / 2 - .003), col=0x7a7266)
            b.add('conc', plate(curve(np.array([(-.04, 0), (.03, -.02), (.05, .15), (.04, .36), (.0, .46), (-.04, .30)]), 26, True).tolist(), .012, .003), (w / 2 - .003, .46, w / 2 - .035), (0, PI / 2, 0), col=0x7a7266)


def sala(b, variant):
    v1 = variant == 1
    W, D = (4.4, 3.0) if v1 else (5.4, 3.3)
    FH, PH, RH = .16, 2.55, 1.45 if v1 else 1.1
    px, pz = W / 2 - .2, D / 2 - .2
    slab(b, W + .3, D + .3, FH, .30, seed=variant)
    b.add('conc', box(1.5, .12, .42, .02, (.12, .06, .08), 2), (0 if v1 else .8, -.05, D / 2 + .36), (0, .015, 0), col=0xa89e8e, deform=lambda V: V + noise(V, 4, 2)[:, None] * .01, dirt=1.2)
    for a, c in (((-W * .4, D * .3), (-.3, -D * .1)), ((.2, D * .5), (W * .35, -.1))):
        crack(b, a, c, .008, 22, .15, FH + .006)
    pxs = [-px, px] if v1 else [-px, 0, px]
    for i, x in enumerate(pxs):
        for z in (-pz, pz):
            pillar(b, x, z, PH - .14, FH, .24, spall=(x > 0 and z > 0))
    by = FH + PH
    for z in (-pz, pz):
        b.add('moss', box(W - .1, .24, .19, .012, (.2, .1, .1)), (0, by - .16, z), col=LIME, tint=damp(-5, .9))
    for x in pxs:
        b.add('moss', box(.19, .24, D - .1, .012, (.1, .1, .2)), (x, by - .165, 0), col=LIME, tint=damp(-5, .9))
    # ---- timber roof: trusses, purlins, battens
    ovX, ovZ = .55, .6
    roofY = by + .10
    hd = D / 2 + ovZ
    tr = pxs if v1 else [-px, -px / 2, 0, px / 2, px]
    f = section(hd, RH + .1, .05 if v1 else 0)
    for x in tr:
        b.beam((x, roofY + .03, -pz - .2), (x, roofY + .03, pz + .2), .05, .10, 'wood', TB)
        b.beam((x, roofY + .05, 0), (x, roofY + RH - .02, 0), .05, .10, 'wood', TB, up=(0, 0, 1))
        for s in (-1, 1):
            b.beam((x, roofY + RH + .02, s * .02), (x, roofY - .10, s * (hd - .06)), .05, .10, 'wood', TB, sag=.01)
            b.beam((x, roofY + .12, s * .06), (x, roofY + RH * .50, s * hd * .42), .04, .07, 'wood', TBD)
    L = W / 2 + ovX
    np_ = 6
    for s in (-1, 1):
        for i in range(np_):
            t = .04 + .92 * i / (np_ - 1)
            q, y = f(np.array([t]))
            b.beam((-L + .06, roofY + y[0] - .055 - .03, s * q[0]), (L - .06, roofY + y[0] - .055 - .03, s * q[0]), .07, .045, 'wood', TB if i % 2 else TBD, sag=.02, warp=.01)
    # the roof runs with its ridge on x: build in a frame turned a quarter
    with b.at((0, roofY, 0), PI / 2):
        if v1:
            tt = lambda P, C: C * (.50 + .62 * smooth(-.3, .3, fbm(P, 1.4, 5)))[:, None]
            for sd in (1, -1):
                tiles(b, f, .01, 1.0, -L, L, sd, 14, .15, 0xb88470, .014, seed=3, tint=tt, rough=1.6)
                # battens seen from below
                for i in range(13):
                    q, y = f(np.array([(i + .8) / 14]))
                    b.beam((sd * q[0], y[0] - .028, -L + .03), (sd * q[0], y[0] - .028, L - .03), .03, .02, 'wood', TBD, warp=.003)
                X, Y = f(np.array([1.0]))
                b.beam((sd * (X[0] + .005), Y[0] - .05, -L), (sd * (X[0] + .005), Y[0] - .05, L), .022, .14, 'paintwood', 0x9a7a6a, warp=.006, sag=.015)
            b.add('conc', sweep([(-.10, -.075), (.10, -.075), (.09, -.02), (.05, .04), (0, .06), (-.05, .04), (-.09, -.02)], [(0, RH + .115 + noise(np.array([[z, 0, 0]]))[0] * .01, z) for z in np.linspace(-L + .02, L - .02, 9)]), col=0xb0a490, tint=damp(-5, .9))
            for dz in (1, -1):
                for sd in (1, -1):
                    s = np.linspace(0, 1.04, 14)
                    X, Y = f(s)
                    b.add('paintwood', sweep([(-.014, -.10), (.014, -.10), (.014, .06), (-.014, .06)], np.stack([X * sd, Y + .01, np.full(14, dz * (L + .012))], 1), up=(0, 1, 0)), col=0xa08070)
        else:
            th = math.atan2(RH + .1, hd)
            for sd in (1, -1):
                d = np.array([sd * math.cos(th), -math.sin(th), 0])
                n = np.array([sd * math.sin(th), math.cos(th), 0])
                R = np.stack([np.cross(d, n), d, n], 1)
                sl = math.hypot(hd, RH + .1)
                ns = 10
                pw = 2 * L / ns
                for j, (o, ln) in enumerate(((sl * .47, sl * .53 + .06), (0, sl * .56))):
                    for i in range(ns):
                        if (sd, j, i) == (1, 0, 7):
                            continue
                        p = np.array([0, RH + .1, -L + (i + .5) * pw]) + d * o + n * (.004 + j * .014 + (i % 2) * .005)
                        c = [0xb8b0a2, 0x9a7a64, 0x8a6650, 0xc0b8aa][int(b.u(0, 4))]
                        b.sheet(9, ln, p, R @ rot(0, 0, b.u(-.012, .012)), col=c, rust=b.u(.45, .85), segl=.26, ppw=5, bend=.03, curl=.10 if (j == 0 and i in (2, 8)) else 0, ragged=.05 if j == 0 else 0, dents=.05, vary=.12)
                for i in range(6):
                    t = .06 + .9 * i / 5
                    b.nails([np.array([0, RH + .1, -L + (q + .5) * pw]) + d * t * sl + n * .032 for q in range(ns)], n, .012)
            b.add('zinc', sweep([(-.17, -.105), (-.10, -.05), (-.03, .0), (.03, .0), (.10, -.05), (.17, -.105)][::-1], [(0, RH + .15, z) for z in np.linspace(-L, L, 7)], closed=False), col=0x9a8672, double=True)
    # gable ends: boards with gaps, one gone
    for sx in (-1, 1):
        x = sx * (W / 2 - .02)
        n = int(2 * hd * .82 / .135)
        for i in range(n):
            z = -hd * .82 + (i + .5) * 2 * hd * .82 / n
            if i in ((5,) if sx > 0 else (11, 12)):
                continue
            top = roofY + (RH + .1) * (1 - abs(z) / hd) - .10
            if top - (roofY + .09) < .06:
                continue
            b.beam((x, roofY + .09, z), (x + b.u(-.004, .004), top, z), .122, .016, 'paintwood', 0xa8b0a0 if v1 else 0xa89078, up=(1, 0, 0), warp=.003, vary=.22)
    # ---- back wall and benches
    wh = 1.5 if v1 else .95
    with b.at((0, 0, 0)):
        WL = W - .4
        tp = lambda x: np.full_like(np.asarray(x, float), wh) - (0 if v1 else .10 * smooth(.35, .0, np.abs(np.asarray(x) - WL * .72) / 1.0) * (1 + noise(np.stack([np.asarray(x) * 7, np.asarray(x) * 0, np.asarray(x) * 0], 1))))
        wall_face(b, WL, wh, (-WL / 2, FH, -pz + .06), 0, tp, .55, ('wall', 0xe0d8c0), ('lime', 0xc8d8cc), patches=[(WL * .82, .35, .32, .22), (WL * .3, wh * .75, .25, .16)], seed=31 + variant, under='brick')
        wall_face(b, WL, wh, (WL / 2, FH, -pz - .06), PI, lambda x: tp(WL - np.asarray(x)), None, ('moss', LIME), patches=[(WL * .25, .4, .4, .3)], seed=33 + variant, under='brick')
        b.add('conc', box(WL, .05, .17, .012, (.2, .1, .1)), (0, FH + wh - .005, -pz), col=0xa89e8e, deform=lambda V: V - np.stack([V[:, 0] * 0, (wh - tp(V[:, 0] + WL / 2)), V[:, 0] * 0], 1), dirt=1.2)
        b.leak('run_a', 1.6, wh * .9, (-WL * .25, FH + wh, -pz + .06), 0, 0x3a3428)
        b.leak('run_b', 1.4, wh * .8, (WL * .22, FH + wh, -pz + .06), 0, 0x3a3428)
        b.leak('damp_low', 2.4, .5, (-WL * .2, FH + .5, -pz + .06), 0, 0x4a4438)
        b.leak('run_b', 2.4, wh, (0, FH + wh, -pz - .06), PI, 0x2e2a20)
    bw = W - .9
    bench(b, 0, -pz + .30, bw, .40, 0, FH + .42, 4)
    bench(b, (-px + .32) if v1 else (px - .32), .15, D - 1.3, .36, PI / 2, FH + .42, 3)
    # wiring clipped along the beam to the lamp; a jar of water with a coconut dipper (น้ำใจ)
    b.group = 'detail'
    b.wire([(px + .02, 1.2, -pz + .13), (px + .02, by - .3, -pz + .13), (px - .2, by - .19, -pz + .12), (.3, by - .185, -pz + .115), (0, by - .16, -pz + .3), (0, by - .03, 0)], .004, 5, 40)
    b.beam((W / 2 + .26, 0, -.55), (W / 2 + .26, .30, -.55), .42, .42, 'conc', 0xa89e8e)
    jar(b, (W / 2 + .26, .30, -.55), .62, 0x54301e, 0x9a8a72)
    b.group = 'main'


def sala1():
    b = Builder(51)
    sala(b, 1)
    return b.finish(near=.16, far=1.5, rays=16, ground=-.02)


def sala2():
    b = Builder(52)
    sala(b, 2)
    return b.finish(near=.16, far=1.5, rays=16, ground=-.02)


def busstop():
    """Abandoned shelter: angle-iron frame, zinc roof torn open, block back wall half fallen"""
    b = Builder(61)
    W, D, H = 3.2, 1.4, 2.45
    slab(b, W + .6, D + .6, .10, .20, seed=5, cz=.1)
    crack(b, (-1.7, .7), (.2, -.3), .010, 24, .15, .105)
    ST = 0x7e98a0
    for x in (-W / 2, W / 2):
        for z in (-D / 2, D / 2):
            hh = H if z < 0 else H - .25
            lean = .05 if (x > 0 and z > 0) else 0
            b.beam((x, .08, z), (x + lean, .1 + hh, z), .06, .06, 'steel', ST, up=(0, 0, 1), r=.005, warp=.003)
            b.add('steel', box(.15, .008, .15, .002), (x, .10, z), col=0x7a6050)
            b.nails([(x + a, .108, z + c) for a in (-.055, .055) for c in (-.055, .055)], (0, 1, 0), .010, 0x5a3a28)
        b.beam((x, .1 + H - .06, -D / 2 - .25), (x + (.05 if x > 0 else 0), .1 + H - .06 - .30, D / 2 + .30), .05, .06, 'steel', ST)
        b.beam((x, 1.95, -D / 2), (x, 1.95 - .0, D / 2), .04, .04, 'steel', ST)
        # side: three slats left of the boarding
        for i, y in enumerate((.55, .73, .91, 1.09, 1.27, 1.45, 1.63)):
            if (x > 0 and i in (2, 5)) or (x < 0 and i == 4):
                continue
            tl = b.u(-.012, .012) + (.22 if (x > 0 and i == 4) else 0)
            b.beam((x - .035 * np.sign(x), y, -D / 2 + .02), (x - .035 * np.sign(x), y + tl, D / 2 - .02 - (.3 if (x > 0 and i == 4) else 0)), .016, .145, 'paintwood', 0x9ab0b0, warp=.006, vary=.25)
    for z, y in ((-D / 2, .1 + H - .04), (0, .1 + H - .175), (D / 2, .1 + H - .31)):
        b.beam((-W / 2 - .2, y, z), (W / 2 + .22, y - .02, z), .045, .05, 'wood', TB, sag=.02, warp=.01)
    th = math.atan2(.25, D)
    d = np.array([0, -math.sin(th), math.cos(th)])
    n = np.array([0, math.cos(th), math.sin(th)])
    R = np.stack([np.cross(d, n), d, n], 1)
    for i in range(6):
        if i == 3:
            continue
        c = [0x9a7258, 0xb0a494, 0x8a6048, 0xa89482, 0xb8ac9c, 0x7c5640][i]
        p = np.array([-W / 2 - .02 + i * .655, .1 + H + .03, -D / 2 - .28]) + n * (i % 2) * .008
        b.sheet(9, 2.05, p, R @ rot(0, 0, b.u(-.02, .02) + (.10 if i == 4 else 0)), col=c, rust=.6 + .3 * b.u(), segl=.22, ppw=5, bend=.05, curl=.16 if i in (0, 5) else 0, ragged=.10, dents=.12)
    b.sheet(9, 1.9, (1.0, .14, .95), rot(-1.35, .5, .1) @ rot(0, 0, 0), col=0x8a6048, rust=.85, segl=.25, ppw=5, bend=.09, ragged=.1)
    # block back wall, top courses gone
    tp = lambda x: 1.45 - .55 * smooth(1.6, 2.9, np.asarray(x)) - .10 * (np.floor(np.asarray(x) * 2.5) % 2) * smooth(1.2, 1.6, np.asarray(x))
    wall_face(b, W - .1, 1.45, (-W / 2 + .05, .1, -D / 2 + .05), 0, tp, .5, ('wall', 0xd8d4c4), ('lime', 0xc0d4d0), patches=[(1.5, .75, .45, .30), (2.75, .25, .28, .25)], seed=41)
    wall_face(b, W - .1, 1.45, (W / 2 - .05, .1, -D / 2 - .05), PI, lambda x: tp(W - .1 - np.asarray(x)), None, ('moss', LIME), seed=42, patches=[(1.9, .6, .5, .4)])
    b.add('conc', surf(np.linspace(0, W - .1, 32), [0, 1], lambda U, t: np.stack([-W / 2 + .05 + U, .1 + tp(U) - .004, -D / 2 + .05 - .1 * t], 1)), col=0x9a9082, double=True)
    b.leak('run_a', 1.6, 1.2, (-.7, 1.5, -D / 2 + .05), 0, 0x36302a)
    b.leak('damp_low', 2.8, .55, (0, .65, -D / 2 + .05), 0, 0x46402f)
    for i in range(7):
        b.add('conc', box(.39 * b.u(.4, 1), .19 * b.u(.5, 1), .09, .012, .1), (1.0 + b.u(-.5, .6), .10 + b.u(0, .05), -D / 2 - .35 + b.u(-.15, .15)), (b.u(-.3, .3), b.u(0, 6), b.u(-.3, .3)), col=0xa09686, vary=.2)
    # bench: angle iron, two planks of three
    for x in (-1.1, 0, 1.1):
        b.beam((x, .1, -D / 2 + .22), (x, .50, -D / 2 + .22), .04, .04, 'steel', 0x8a7a6a)
        b.beam((x, .1, -D / 2 + .56), (x, .50, -D / 2 + .56), .04, .04, 'steel', 0x8a7a6a)
        b.beam((x, .485, -D / 2 + .18), (x, .485, -D / 2 + .60), .04, .03, 'steel', 0x8a7a6a)
    b.beam((-1.32, .515, -D / 2 + .25), (1.30, .515, -D / 2 + .25), .115, .035, 'wood', TB, warp=.008, sag=.01)
    b.beam((-1.30, .515, -D / 2 + .50), (1.33, .51, -D / 2 + .52), .115, .035, 'wood', TBD, warp=.012, sag=.016)
    b.beam((.2, .14, -D / 2 + .78), (1.35, .12, .35), .115, .035, 'wood', TBD, warp=.012)
    # the route plate is long gone: a bent pipe with two clamps
    P0, P1 = np.array([W / 2 + .6, -.05, D / 2 + .2]), np.array([W / 2 + .74, 2.62, D / 2 + .29])
    b.add('steel', tube(curve([P0, P0 + [.004, .42, .004], P0 + (P1 - P0) * .3 + [-.012, 0, 0], P0 + (P1 - P0) * .7, P1], 14), .024, 12), col=0xa09a90)
    with b.at(P0 + (P1 - P0) * .865 + [0, 0, .03], rot(.04, .25, -.09)):
        a = np.linspace(0, 2 * PI, 41)
        b.add('steel', tube(np.stack([np.cos(a) * .225, np.sin(a) * .225 * (1 - .05 * (np.cos(a) > .6)), .010 * np.sin(a * 2)], 1), .009, 7, caps=False), col=0x9a8a78)
        for y in (-.13, .13):
            b.beam((-.185, y, 0), (.185, y + .004, 0), .026, .005, 'steel', 0x8a7a68, up=(0, 1, 0))
            b.add('steel', tube(np.array([[-.028, y, -.055], [-.03, y, -.03], [-.028, y, .004], [.028, y, .004], [.03, y, -.03], [.028, y, -.055]]), .004, 5), col=0x7a6a5a)
    return b.finish(near=.14, far=1.3, rays=16, ground=-.02)


def village():
    """Small shelter at the village turn-off (posts of the existing prop, shx 1.6) and bamboo fence"""
    b = Builder(71)
    sx0 = 1.6
    for s in (-1, 1):
        for z in (-.5, .4):
            b.beam((sx0 + s * .9, -.1, z), (sx0 + s * .9 + b.u(-.03, .03), 2.26 + (.10 if z > 0 else -.0), z), .085, .085, 'wood', TB, up=(0, 0, 1), warp=.02, r=.02)
        b.beam((sx0 + s * .9, 2.17, -.85), (sx0 + s * .9, 2.36, .80), .05, .08, 'wood', TBD)
    for z in (-.75, -.05, .68):
        y = 2.25 + (z + .85) / 1.65 * .19
        b.beam((sx0 - 1.18, y, z), (sx0 + 1.18, y, z), .05, .04, 'wood', TB, sag=.015, warp=.01)
    th = math.atan2(.19, 1.65)
    d = np.array([0, -math.sin(th), -math.cos(th)])
    n = np.array([0, math.cos(th), -math.sin(th)])
    R = np.stack([np.cross(d, n), d, n], 1)
    for i in range(4):
        b.sheet(9, 1.8, np.array([sx0 - 1.0 + i * .655, 2.50, .92]) + n * (i % 2) * .008, R @ rot(0, 0, b.u(-.02, .02)), col=[0x9a7258, 0xb8ac9c, 0x8a6048, 0xa89482][i], rust=.5 + .4 * b.u(), segl=.2, ppw=5, bend=.04, curl=.10 if i == 0 else 0, ragged=.06, dents=.06)
    for i in range(3):
        b.beam((sx0 - .82, .455, -.42 + i * .125), (sx0 + .84, .455 + b.u(-.004, .004), -.42 + i * .125), .115, .035, 'wood', TB, warp=.008, sag=.008)
    for s in (-1, 1):
        for z in (-.42, -.17):
            b.beam((sx0 + s * .62, -.05, z), (sx0 + s * .62, .44, z), .07, .07, 'wood', TBD, warp=.006)
        b.beam((sx0 + s * .62, .41, -.47), (sx0 + s * .62, .41, -.10), .05, .06, 'wood', TBD)
    for i in range(9):  # split boards behind the bench
        b.beam((sx0 - .84 + i * .21, .30 + b.u(-.03, .03), -.52), (sx0 - .84 + i * .21 + b.u(-.01, .01), 1.35 + b.u(-.05, .05), -.53), .19, .016, 'paintwood', 0xb0a08a, up=(0, 0, 1), warp=.004, vary=.25)
    for y in (.5, 1.15):
        b.beam((sx0 - .92, y, -.545), (sx0 + .92, y, -.545), .03, .06, 'wood', TBD)
    # bamboo fence
    fz = -2.2
    for i in range(26):
        x = -6 + i * .5
        if -.6 < x < .6:
            continue
        bamboo(b, (x, -.15, fz + b.u(-.04, .04)), (x + b.u(-.06, .06), 1.2 + b.u(-.1, .14), fz + b.u(-.06, .06)), .030, 0x9a8a62, 8)
    for y in (.42, .95):
        for s in (-1, 1):
            bamboo(b, (s * .62, y, fz + .04), (s * 3.4, y + b.u(-.05, .05), fz + .05), .024, 0xa09066, 8)
            bamboo(b, (s * 3.1, y + .05, fz - .04), (s * 6.1, y + b.u(-.05, .05), fz - .03), .024, 0x948456, 8)
    return b.finish(near=.12, far=1.0, rays=14, ground=0)


def noodle():
    """Night noodle stall: bamboo frame, patched tarpaulin and zinc, old timber cart with bicycle wheels"""
    b = Builder(81)
    slab(b, 6.2, 5.0, .02, .14, seed=8, cz=.2, col=0xa89e8c)
    crack(b, (-2.6, 1.8), (.3, .1), .010, 26, .18, .026)
    tw, td, th = 5.6, 4.4, 2.45
    for sx in (-1, 1):
        for sz in (-1, 1):
            bamboo(b, (sx * tw / 2, -.1, .1 + sz * td / 2), (sx * tw / 2 - sx * .05, th + .22, .1 + sz * td / 2), .042, 0xb0a070, 12)
            b.rope([(sx * (tw / 2 - .05), th - .05 + i * .02, .1 + sz * td / 2 + (.05 if i % 2 else -.05)) for i in range(6)], .006, 0x6a5a44, 20)
    for sz in (-1, 1):
        bamboo(b, (-tw / 2 - .25, th + .03, .1 + sz * (td / 2 + .03)), (tw / 2 + .3, th + .01, .1 + sz * (td / 2 + .03)), .036, 0xa89868, 11)
    for x in (-tw / 2, 0, tw / 2):
        bamboo(b, (x + .05, th + .08 + (.10 if x == 0 else 0), .1 - td / 2 - .2), (x, th + .08 + (.10 if x == 0 else 0), .1 + td / 2 + .25), .032, 0xb0a070, 10)
    # tarpaulin: heavy woven PE, sagging between the poles, brown water in the belly
    us, vs = np.linspace(-1, 1, 45), np.linspace(-1, 1, 35)

    def tp(U, V):
        x, z = U * (tw / 2 + .22), V * (td / 2 + .22)
        y = th + .10 + .11 * np.maximum(0, 1 - np.abs(U) * 3) - .16 * np.cos(np.clip((np.abs(U) - .5) * PI, -PI / 2, PI / 2)) * np.cos(V * PI / 2) ** .7
        y -= smooth(.93, 1, np.abs(V)) * (.10 + .05 * np.sin(U * 23)) + smooth(.95, 1, np.abs(U)) * .07
        y += noise(np.stack([x * 3.5, z * 1.3, x * 0], 1)) * .022 + noise(np.stack([x * 9, z * 9, x * 0], 1)) * .006
        return np.stack([x, y, .1 + z], 1)
    def tc(P):
        n = fbm(P, 1.1, 4)
        c = np.where((P[:, 0] < -.9)[:, None], srgb(0x6a7c84), np.where((P[:, 0] < 1.4)[:, None], srgb(0x5a6e7c), srgb(0x8a8678)))
        belly = smooth(th + .06, th - .06, P[:, 1])
        return c * (.8 + n * .8 - .45 * belly)[:, None] * np.stack([1 + belly * .25, 1 + belly * .05, 1 - belly * .15], 1)
    V, F, UV = surf(us, vs, tp, lambda U, W: np.stack([U * 2.8, W * 2.3], 1))
    b.add('g:cloth_static', (V, F[:, ::-1], UV[:, ::-1]), col=tc, double=True, ao=.6)
    # windbreak of old zinc behind the cart
    for i in range(5):
        b.sheet(10, 1.75, (-1.7 + i * .70, .03, -2.02 + (i % 2) * .012), rot(-.03, 0, b.u(-.015, .015)), col=[0x9a7a64, 0xb0a698, 0x8a6048, 0xa89482, 0xb8ac9c][i], rust=.55 + .3 * b.u(), segl=.25, ppw=5, bend=.04, ragged=.05, dents=.06)
    for x in (-2.0, -.3, 1.4):
        b.beam((x, -.1, -2.08), (x, 1.85, -2.08), .05, .07, 'wood', TBD, warp=.01)
    for y in (.35, 1.6):
        b.beam((-2.08, y, -2.05), (1.5, y, -2.05), .03, .05, 'wood', TBD, sag=.01)
    # ---- cart (origin -.4, 0, -1.1; counter .87)
    with b.at((-.4, .02, -1.1)):
        for sx in (-1, 1):
            for sz in (-1, 1):
                b.beam((sx * .84, .0 if sz > 0 else .24, sz * .34), (sx * .84, .85, sz * .34), .045, .045, 'paintwood', 0x9a5a48, warp=.001)
        for y in (.14, .80):
            for z in (-.34, .34):
                b.beam((-.84, y, z), (.84, y, z), .03, .055, 'wood', TBD, warp=.002)
        for z, m in ((.345, 'f'), (-.345, 'k')):
            for i in range(11):
                if m == 'k' and i in (3, 4, 5, 6):
                    continue
                b.beam((-.765 + i * .153, .15, z), (-.765 + i * .153, .80, z), .148, .014, 'paintwood', 0xb06a56 if i % 4 else 0x9a8a72, up=(0, 0, 1), warp=.002, vary=.2)
        for sx in (-1, 1):
            for i in range(4):
                b.beam((sx * .845, .15, -.255 + i * .17), (sx * .845, .80, -.255 + i * .17), .165, .014, 'paintwood', 0xb06a56, up=(1, 0, 0), warp=.002, vary=.2)
        b.add('zinc', box(1.80, .022, .80, .004, (.2, .05, .2)), (0, .843, 0), col=0xd8d4cc, deform=lambda V: V + noise(V, 3, 2)[:, None] * [0, .004, 0], tint=lambda P, C: C * (.75 + .4 * smooth(-.2, .3, fbm(P, 4, 3)))[:, None])
        b.leak('drip', .3, .5, (-.35, .84, .354), 0, 0x5a4028)
        # wheels: rim, tyre, crossed spokes, hub
        for sx in (-1, 1):
            with b.at((sx * .60, .27, -.43), PI / 2):
                a = np.linspace(0, 2 * PI, 33)
                C = lambda r: np.stack([np.cos(a) * r, np.sin(a) * r, a * 0], 1)
                b.add('g:rubber', tube(C(.262), .016, 8, caps=False), col=0x201c1a)
                b.add('steel', sweep([(-.012, -.004), (.012, -.004), (.010, .006), (-.010, .006)], C(.243), up=(0, 0, 1), caps=False), col=0x9a9088)
                b.add('steel', lathe([[0, -.045], [.014, -.045], [.024, -.032], [.024, -.028], [.012, -.02], [.012, .02], [.024, .028], [.024, .032], [.014, .045], [0, .045]], 12), (0, 0, 0), rot(PI / 2, 0, 0), col=0x8a8078)
                for i in range(20):
                    q = i / 20 * 2 * PI
                    s = 1 if i % 2 else -1
                    b.add('steel', tube([(math.cos(q + .5 * (1 if i % 4 < 2 else -1)) * .022, math.sin(q + .5 * (1 if i % 4 < 2 else -1)) * .022, s * .03), (math.cos(q) * .24, math.sin(q) * .24, 0)], .0016, 4, caps=False), col=0xa8a098, ao=.3)
        b.pipe((-.70, .27, -.43), (.70, .27, -.43), .011, 8, 'steel', 0x7a6a5a)
        for sx in (-1, 1):
            b.beam((sx * .5, .80, -.36), (sx * .5, .83, -.92), .036, .036, 'wood', TB)
        bamboo(b, (-.60, .835, -.90), (.60, .835, -.90), .018, 0xb0a070, 9)
        # display case: timber glazing bars, sheet glass, tin roof
        with b.at((.2, .867, 0)):
            for sx in (-1, 1):
                for sz in (-1, 1):
                    b.beam((sx * .60, 0, sz * .30), (sx * .60, .63, sz * .30), .028, .028, 'paintwood', 0x9ab0a8, warp=0)
                for y in (.014, .31, .615):
                    b.beam((sx * .60, y, -.30), (sx * .60, y, .30), .022, .026, 'paintwood', 0x9ab0a8, warp=0)
                b.add('g:glass', box(.003, .58, .56, .0005, 2, base=False), (sx * .60, .32, 0), col=0xc0c8c0)
            for y in (.014, .31, .615):
                b.beam((-.60, y, .30), (.60, y, .30), .022, .026, 'paintwood', 0x9ab0a8, warp=0)
                b.beam((-.60, y, -.30), (.60, y, -.30), .022, .026, 'paintwood', 0x9ab0a8, warp=0)
            b.add('g:glass', box(1.16, .58, .003, .0005, 2, base=False), (0, .32, .30), col=0xc0c8c0)
            b.add('zinc', box(1.17, .006, .56, .001), (0, .30, 0), col=0xc8c4bc)
            b.add('zinc', box(1.30, .010, .70, .003, .2), (0, .635, 0), col=0xb8b0a4, deform=lambda V: V + noise(V, 4)[:, None] * [0, .006, 0])
        # broth pot on a cast ring, lid ajar, ladle
        with b.at((-.55, .865, .05)):
            b.add('steel', lathe([[.13, 0], [.21, 0], [.20, .03], [.17, .05], [.17, .10], [.21, .115], [.21, .125], [.15, .125], [.13, .05]], 20), col=0x4a4440)
            pr = [[0, .125], [.215, .125], [.232, .14], [.236, .20], [.236, .50], [.246, .515], [.250, .525], [.244, .532], [.232, .525], [.228, .50], [.228, .46], [0, .455]]
            b.add('zinc', lathe(pr, 36), col=0xdcd8d0, tint=lambda P, C: C * (1 - .75 * smooth(1.18, 1.0, P[:, 1] + noise(P, 7) * .06))[:, None], double=True)
            for s in (-1, 1):
                b.add('steel', tube(curve([(s * .234, .43, -.05), (s * .275, .44, -.03), (s * .275, .44, .03), (s * .234, .43, .05)], 10), .007, 6), col=0xa8a098)
            b.add('zinc', lathe([[0, .062], [.02, .06], [.022, .045], [.10, .036], [.22, .010], [.245, 0], [.247, -.012], [.242, -.012]], 32), (-.02, .56, -.17), rot(-.95, 0, 0), col=0xd0ccc4, double=True)
            b.add('g:ceramic', lathe([[0, .470], [.227, .470]], 28), col=0x5a3418, dirt=0)
            b.add('steel', tube(curve([(.06, .40, .05), (.10, .56, .08), (.15, .74, .12), (.17, .80, .135), (.16, .805, .15)], 14), .005, 6), col=0xb0a8a0)
    return b.finish(near=.12, far=1.2, rays=16, ground=-.02)


def build(n):
    return globals()[n]()
