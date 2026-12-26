"""The wishing shrine at the fork: a small Thai viharn, limewashed walls, three telescoped roofs in old
clay tile, gilded gable, open porch. Local frame: z 0 = front edge of the platform, y 0 = ground
(src/props/maruay.js places it at the setback). Platform .42 high, hall 6.2 x 4.6, columns at z -.9."""
from tb import *
from parts import *
from thai import *

WHITE = 0xe8e2d6
Y0 = .42
HW, HD, WH = 6.2, 4.6, 3.4
HZ, HF_ = -4.5, -2.2


def grime(y0=Y0, k=.85, soot=0):
    def f(P, C):
        n = noise(P * [3.2, .45, 3.2], 1.0, 3) + .6 * noise(P * [9, .9, 9], 1.0, 8)
        g = np.clip(n * 1.7 + .08, 0, 1) * k
        low = (1 - smooth(y0, y0 + .9, P[:, 1] + n * .3)) * .6
        C = C * (1 - np.clip(g * .55 + low, 0, .85))[:, None]
        if soot:
            s = smooth(1.4, 3.6, P[:, 1] + n * .5) * soot
            C = C * (1 - .75 * s)[:, None]
        return C
    return f


def platform(b):
    G = grime(-.1)
    P = redent(5.25, 4.1, .22)
    with b.at((0, 0, -4.1)):
        mould(b, 'moss', P, [(.10, -.1), (.10, .07), (.06, .09), (.05, .12), (.085, .16), (.05, .20), (0, .225), (0, .29), (.035, .30), (.035, .335), (.07, .36), (.085, .385), (.085, .415), (0, .42)], col=WHITE, seg=.28, cap=False, tint=G)
    V, F, UV = surf(np.linspace(-5.3, 5.3, 36), np.linspace(-8.25, .05, 28), lambda U, Z: np.stack([U, Y0 + noise(np.stack([U, U * 0, Z], 1), .7) * .008 - .004 * smooth(.6, 0, np.abs(U)) * smooth(-3, 0, Z), Z], 1))

    def fcol(Q):
        n = fbm(Q, .9, 3)
        path = np.exp(-(Q[:, 0] / 1.0) ** 2) * smooth(-7, -1, Q[:, 2])
        edge = smooth(1.2, 0, np.minimum(5.25 - np.abs(Q[:, 0]), np.minimum(-Q[:, 2] + .1, Q[:, 2] + 8.2)))
        return np.tile(srgb(0xc4b8a4), (len(Q), 1)) * (.85 + n * .5 + path * .25 - edge * .35)[:, None]
    b.add('floor', (V, F[:, ::-1], UV[:, ::-1]), col=fcol)
    for a, c in (((-4, -.6), (-1.6, -2.1)), ((2.0, -.3), (4.6, -1.7)), ((-.9, -.1), (.6, -1.9))):
        crack(b, a, c, .008, 24, .2, Y0 + .006)
    # steps, hollowed by feet
    for i in range(3):
        sz, sh, sw = .36 * (2 - i) + .18, Y0 * (i + 1) / 3, 3.2 - i * .1

        def df(V, y=sh):
            w = np.exp(-(V[:, 0] / .7) ** 2) * smooth(0, .18, V[:, 2] + .1)
            V[:, 1] -= smooth(y * .6, y, V[:, 1]) * w * .022
            return V + noise(V, 3, i)[:, None] * [.0, .006, .008]
        b.add('conc', box(sw, sh + .05, .37, .018, (.12, .07, .07), 2), (0, -.05, sz), col=0xb4a896, deform=df, dirt=1.2)
    b.leak('damp_low', 3.0, .34, (0, .30, .02), None, 0x2a2820)
    # balustrade: rendered piers with lotus buds, glazed vase balusters
    for s in (-1, 1):
        for i in range(4):
            x = s * (1.95 + i)
            mould(b, 'moss', redent(.11, .11, .02), [(.02, 0), (.02, .05), (0, .07), (0, .55), (.02, .58), (.035, .60), (.035, .64), (0, .66)], (x, Y0, -.12), col=WHITE, seg=.12, tint=grime())
            lotus_bud(b, (x, Y0 + .655, -.12), .24, .075, 'moss', WHITE, 16)
            if i < 3:
                x0, x1 = x + s * .11, x + s * .89
                for y, h, d in ((0, .09, .16), (.47, .08, .17)):
                    b.add('moss', box(abs(x1 - x0) + .02, h, d, .012, (.15, .1, .1), 1), ((x0 + x1) / 2, Y0 + y, -.12), col=WHITE, tint=grime())
                for j in range(5):
                    if s > 0 and i == 1 and j in (2, 3):
                        continue
                    baluster(b, (x0 + (x1 - x0) * (j + .5) / 5, Y0 + .085, -.12), .39, .062, 'g:ceramic', 0x4a6a56)
        b.add('g:ceramic', lathe([(.05, 0), (.03, .05), (.055, .12), (.058, .17), (.04, .22), (.03, .24)], 10), (3.5, Y0 + .055, -.45), rot(PI / 2 - .1, .7, 0), col=0x4a6a56, double=True) if s > 0 else None


def column(b, x, z, h, w=.15):
    G = grime(Y0, .8)
    P = redent(w, w, .035)
    with b.at((x, Y0, z)):
        mould(b, 'moss', P, sc(BASE, .30, .30), col=WHITE, seg=.1, tint=G)
        mould(b, 'moss', P, [(.0 - .018 * t, .30 + (h - .30) * t) for t in np.linspace(0, 1, 12)], col=WHITE, seg=.12, cap=False, tint=G)
        mould(b, 'gilt', P, sc([(0, 0), (.03, .1), (.03, .3), (.012, .45), (.03, .7), (.03, .9), (0, 1)], 1, .09), (0, .34, 0), seg=.2)
        # mirror-glass lozenges up the lower shaft
        for q, R, o in ((0, 0, (0, 0, w + .002)), (1, PI / 2, (w + .002, 0, 0)), (2, -PI / 2, (-w - .002, 0, 0))):
            chip_field(b, (o[0], .46, o[2]), (0, R, 0), .20, .62, .0185, lambda ij: 0x1e3a62 if (ij[0] + ij[1]) % 6 == 0 or (ij[0] - ij[1]) % 6 == 0 else (0x9a8a5c if (ij[0] % 6, ij[1] % 6) in ((3, 0), (0, 3)) else 0x24503e), None, 1.09)
        petals(b, redent(w - .02, w - .02, .03), h - .34, .34, .105, .10)
        petals(b, redent(w - .015, w - .015, .03), h - .34, .16, .08, .055)
        mould(b, 'gilt', redent(w + .05, w + .05, .03), sc(CORN, .14, .10), (0, h - .02, 0), seg=.3)


def walls(b):
    G = grime(Y0, .9)
    GI = grime(Y0, .7, .8)
    T = .125
    xw, zb = HW / 2, HZ - HD / 2
    flat = lambda h: (lambda x: np.full_like(np.asarray(x, float), h))
    H = WH + .02
    # back
    wall_face(b, HW + .25, H, (xw + T, Y0, zb - T), PI, flat(H), None, ('moss', WHITE), patches=[(1.4, .6, .5, .4), (4.8, 1.9, .5, .3)], under='brick', seed=11, tint=G)
    wall_face(b, HW - .25, H, (-xw + T, Y0, zb + T), 0, flat(H), None, ('wall', 0xc8b08a), seed=12, tint=GI)
    ww, wy, wh = .62, 1.0, 1.35  # side windows
    for sd in (-1, 1):
        hol = [(HD / 2 + q * 1.15 - ww / 2 + .125, HD / 2 + q * 1.15 + ww / 2 + .125, wy, wy + wh) for q in (-1, 1)]
        out = (sd * (xw + T), Y0, HZ + (-sd) * -(HD / 2 + T) * 1)
        # outer face: +z local -> outward
        wall_face(b, HD + .25, H, (sd * (xw + T), Y0, HZ + sd * (HD / 2 + T)), sd * PI / 2, flat(H), None, ('moss', WHITE), holes=hol, patches=[(1.0 if sd > 0 else 3.6, .55, .45, .35)], under='brick', seed=13 + sd, tint=G)
        hol2 = [(a - .125, c - .125, y0, y1) for a, c, y0, y1 in hol]
        wall_face(b, HD, H, (sd * (xw - T), Y0, HZ - sd * HD / 2), -sd * PI / 2, flat(H), None, ('wall', 0xc8b08a), holes=hol2, seed=15 + sd, tint=GI)
        for q in (-1, 1):
            zc = HZ + q * 1.15
            with b.at((sd * xw, Y0 + wy, zc), sd * PI / 2):
                for sx in (-1, 1):
                    b.add('moss', box(.006, wh, .25, .001, .3), (sx * ww / 2, 0, 0), col=WHITE)
                    # teak shutters, shut, gilt studs
                    b.beam((sx * ww / 4, .01, .02), (sx * ww / 4, wh - .02, .02), ww / 2 - .012, .035, 'wood', 0xb89878, up=(0, 0, 1), warp=.002)
                    for y in (.12, wh / 2, wh - .14):
                        b.beam((sx * .02, y, .045), (sx * (ww / 2 - .03), y, .045), .05, .018, 'wood', 0xa88868, warp=.0)
                window_frame(b, ww, wh)
    # front wall with the doorway
    dw = 2.4
    wall_face(b, HW + .25, H, (-xw - T, Y0, HF_ + T), 0, flat(H), None, ('moss', WHITE), holes=[(xw + T - dw / 2, xw + T + dw / 2, 0, WH - .6)], patches=[(.9, .6, .4, .4)], under='brick', seed=19, tint=G)
    wall_face(b, HW - .25, H, (xw - T, Y0, HF_ - T), PI, flat(H), None, ('wall', 0xc8b08a), holes=[(xw - T - dw / 2, xw - T + dw / 2, 0, WH - .6)], seed=20, tint=GI)
    for sx in (-1, 1):
        b.add('moss', box(.006, WH - .6, .25, .001, .3), (sx * dw / 2, Y0, HF_), col=WHITE, tint=G)
        with b.at((sx * dw / 2, Y0, HF_ - .10), sx * 1.75):
            for i in range(4):
                b.beam((-sx * (.15 + i * .28), .02, 0), (-sx * (.15 + i * .28), WH - .68, 0), .275, .045, 'wood', 0xb49470, up=(0, 0, 1), warp=.003)
            for y in (.3, 1.4, 2.5):
                b.beam((-sx * .03, y, .035), (-sx * 1.12, y, .035), .12, .03, 'wood', 0xa48462, warp=.002)
    b.add('moss', box(dw, .006, .25, .001, .3), (0, Y0 + WH - .605, HF_), col=WHITE)
    with b.at((0, Y0, HF_ + T)):
        window_frame(b, dw, WH - .6, .16)
    # string course under the eaves
    for sd in (-1, 1):
        b.beam((sd * (xw + T + .03), Y0 + WH - .12, HZ - HD / 2 - .15), (sd * (xw + T + .03), Y0 + WH - .12, HF_ + .15), .06, .10, 'gilt', 0xffffff, warp=0)
    for (x, z, r, n, w) in ((-1.6, HZ - HD / 2 - T, PI, 'run_a', 2.4), (1.7, HZ - HD / 2 - T, PI, 'run_b', 2.4), (-xw - T, HZ + 1.2, -PI / 2, 'run_b', 2.0), (-xw - T, HZ - 1.2, -PI / 2, 'run_a', 2.0), (xw + T, HZ + 1.0, PI / 2, 'run_a', 2.2), (xw + T, HZ - 1.3, PI / 2, 'run_b', 1.8), (-2.2, HF_ + T, 0, 'run_a', 1.6), (2.2, HF_ + T, 0, 'run_b', 1.6)):
        b.leak(n, w, 2.6, (x, Y0 + WH - .2, z), r, 0x2a261e, .006)
    # floor boards inside are laid cement tiles; ceiling: boards on beams, black with incense
    V, F, UV = surf(np.linspace(-xw + T, xw - T, 9), np.linspace(HZ - HD / 2 + T, HF_ - T, 7), lambda U, Z: np.stack([U, U * 0 + Y0 + WH - .02, Z], 1))
    b.add('wood', (V, F, UV), col=0x5a4636)
    for x in np.linspace(-2.5, 2.5, 5):
        b.beam((x, Y0 + WH - .11, HZ - HD / 2), (x, Y0 + WH - .11, HF_), .16, .18, 'wood', 0x7a5c44, sag=.01)


def window_frame(b, w, h, t=.09):
    """ซุ้ม: gilt jambs on a stepped sill, flaming arch with mirror glass"""
    for sx in (-1, 1):
        mould(b, 'gilt', redent(t * .5, t * .4, t * .12), [(.02, -.10), (.02, -.05), (.005, -.03), (0, 0), (0, h * .97), (.012, h), (.03, h + .03), (.03, h + .07), (0, h + .08)], (sx * (w / 2 + t * .3), 0, .13), seg=.4)
        chips(b, [(sx * (w / 2 + t * .3), y, .13 + t * .4 + .002) for y in np.arange(.06, h * .94, .055)], t * .17, 1)
    b.beam((-w / 2 - t, -.09, .14), (w / 2 + t, -.09, .14), .14, .07, 'gilt', 0xffffff, warp=0)
    b.beam((-w / 2 - t, h + .06, .14), (w / 2 + t, h + .06, .14), .10, .07, 'gilt', 0xffffff, warp=0)
    for q, (s, z) in enumerate(((1.0, .13), (.70, .165), (.42, .195))):
        ornament(b, FLAME, w * .62 * s, (0, h + .09, z), None, th=.09, n=40)
    chips(b, [(x, h + .06, .195) for x in np.linspace(-w / 2, w / 2, max(6, int(w / .06)))], t * .16, 1)


def roof(b):
    """Three telescoped gable roofs (ซ้อนชั้น) with lean-to skirts, ridge along z"""
    TC = 0xc88464
    GR = 0x6a7a5a
    tt = lambda P, C: C * (.58 + .55 * smooth(-.3, .3, fbm(P, 1.6, 5)))[:, None]
    yE = 3.62
    secs = [  # z0, z1, lift, gables (+z, -z)
        (-2.75, -.12, 0.0, (1, 0)), (-7.35, -1.95, .46, (1, 1)), (-6.0, -3.2, .92, (1, 1))]
    for si, (z0, z1, up, gb) in enumerate(secs):
        zc, L = (z0 + z1) / 2, z1 - z0
        y = yE + up
        hu, wu = 1.98, 2.42
        fu = section(wu, hu, .15)          # upper slope: ridge to the break
        fl = section(1.62, .74, .10)       # skirt
        F_up = lambda s, a=y + .86: (fu(s)[0], fu(s)[1] + a)
        F_lo = lambda s, a=y: (fl(s)[0] + 2.28, fl(s)[1] + a)
        for sd in (1, -1):
            for f, n, sg in ((F_up, 17, 0), (F_lo, 11, 1)):
                tiles(b, f, .015 if not sg else 0, .86, z0, z1, sd, n - 2, .165, TC, .013, seed=si * 7 + sg, tint=tt)
                tiles(b, f, .86, 1.0, z0, z1, sd, 2, .165, GR, .013, seed=si * 7 + sg + 3, tint=tt)  # green glazed border
                s = np.linspace(0, 1, 9)
                b.add('wood', surf(s, np.linspace(z0 + .03, z1 - .03, 6), lambda U, Z: np.stack([f(U)[0] * sd, f(U)[1] - .035, Z], 1)), col=0x9a6a50, double=True)
                X, Y = f(np.array([1.0]))
                b.beam((sd * (X[0] - .01), Y[0] - .055, z0), (sd * (X[0] - .01), Y[0] - .055, z1), .035, .11, 'gilt', 0xffffff, warp=.004)
                for zz in np.arange(z0 + .3, z1 - .1, .6):  # rafters under the eave
                    a, c = f(.45), f(.99)
                    b.beam((sd * a[0], a[1] - .09, zz), (sd * c[0], c[1] - .09, zz), .06, .09, 'wood', 0xa87a5c, warp=.003)
        b.add('conc', sweep([(-.075, -.08), (.075, -.08), (.07, 0), (.045, .05), (0, .065), (-.045, .05), (-.07, 0)], [(0, y + .86 + hu + .03, z0 + .04), (0, y + .86 + hu + .02, zc), (0, y + .86 + hu + .03, z1 - .04)]), col=0xc0b8a8, tint=grime(5, .9))
        for dz, on in ((1, gb[0]), (-1, gb[1])):
            if not on:
                continue
            z = z1 if dz > 0 else z0
            gable_trim(b, F_up, .015, 1.0, z, dz, .60, chofa=1.0, step=.112)
            gable_trim(b, F_lo, .0, 1.0, z, dz, .50, chofa=0, step=.105)
            # tympanum
            yb = y + .86
            if si == 0:
                pediment(b, 2.02, 1.52, (0, yb + .06, z - dz * .22), (0, 0 if dz > 0 else PI, 0), .085)
                mould(b, 'gilt', redent(2.36, .10, .02), sc(CORN, .10, .16), (0, yb - .10, z - dz * .24), seg=.4)
                petals(b, np.array([(2.36, .12), (-2.36, .12)]), yb - .10, .10, .115, .05, up=False, p=(0, 0, z - dz * .24))
            else:
                b.add('g:lacquer', plate([(-2.2, 0), (2.2, 0), (1.9, .18), (0, 1.62), (-1.9, .18)], .03), (0, yb + .02, z - dz * .18), (0, 0 if dz > 0 else PI, 0), col=0x7a2a1e)
                for s2 in (1, -1):
                    for q, (cx, cy, r0) in enumerate(((.5, .55, .30), (1.15, .34, .19))):
                        S = spiral((cx * s2, cy), r0, 1.4, 2.6 if s2 > 0 else .54, -s2, 20, (.05 * s2 + (.5 * s2 if q else 0), .16))
                        vine(b, S, .034, (0, yb + .02, z - dz * .14), (0, 0 if dz > 0 else PI, 0))
                ornament(b, FLAME, .62, (0, yb + .35, z - dz * .13), None, th=.10, n=30)
            # skirt ends: boarded triangle
            for sd in (1, -1):
                V = [(2.28, y + .70), (2.28, y + .02), (3.8, y - .02)]
                P = [(sd * a, c) for a, c in V]
                if sd > 0:
                    P = P[::-1]
                b.add('wood', plate(P, .02), (0, 0, z - dz * .16), col=0x9a5a44)
            # wall between skirt top and upper eave
        for sd in (1, -1):
            b.add('moss', box(.06, .30, L - .3, .005, (.1, .1, .4)), (sd * 2.24, y + .68, zc), col=WHITE, tint=grime(4, .7))
    # crossbeam over the porch with a pierced pelmet (รวงผึ้ง) between the columns
    zc = -.9
    b.beam((-3.3, 3.93, zc), (3.3, 3.93, zc), .20, .24, 'g:lacquer', 0x7a3024, warp=.004)
    mould(b, 'gilt', redent(3.32, .12, .01), sc(CORN, .10, .10), (0, 4.03, zc), seg=.5)
    for x0, x1, n in ((-2.6, -1.1, 6), (-1.1, 1.1, 9), (1.1, 2.6, 6)):
        a, c = x0 + .24, x1 - .24
        for i in range(n):
            t = (i + .5) / n
            h = .20 + .26 * abs(2 * t - 1) ** 2
            ornament(b, FLAME, h, (a + (c - a) * t, 3.82, zc), rot(0, 0, PI), th=.10, n=26, ao=.8)
        b.beam((x0 + .2, 3.79, zc), (x1 - .2, 3.79, zc), .05, .05, 'gilt', 0xffffff, warp=0)
    # eave brackets (คันทวย)
    for x in (-2.6, 2.6):
        ornament(b, HONG, .62, (x + (.33 if x > 0 else -.33), 3.12, zc), rot(0, 0, 0), th=.10, mirror=x < 0)
    for sd in (-1, 1):
        for z in (-3.0, -4.5, -6.0):
            ornament(b, HONG, .58, (sd * (HW / 2 + .42), 3.05, z), None, th=.10, mirror=sd < 0)


def inside(b):
    dz = HZ - HD / 2 + .75
    D = .55
    with b.at((0, Y0, dz)):
        P = redent(1.02, .54, .06)
        mould(b, 'gilt', P, sc(BASE, .28, D - .06), seg=.2)
        mould(b, 'gilt', P, [(.02, 0), (.06, .02), (.06, .06), (0, .06)], (0, D - .06, 0), seg=.2)
        petals(b, redent(1.03, .55, .06), D - .19, .12, .10, .05)
        chip_field(b, (0, .13, .655), 0, 1.9, .07, .034, (0x2a5a4a, 0x8a2a24, 0x2a3a6a, 0xb8a050), None, 1.1)
        # lotus seat
        s = 1.3
        Q = redent(.50, .40, .05)
        mould(b, 'gilt', Q, [(.06, 0), (.06, .06), (.02, .09), (-.03, .22), (-.03, .34), (.02, .44), (.05, .50), (.05, .58), (.02, .62), (0, .50 * s)], (0, D, 0), seg=.15)
        petals(b, redent(.46, .36, .05), D + .34, .22, .10, .10)
        petals(b, redent(.50, .40, .05), D + .26, .17, .10, .05, up=False)
        # ซุ้มเรือนแก้ว: arch of flames behind the figure
        A = curve([(-.62, .55), (-.64, 1.2), (-.60, 1.75), (-.44, 2.10), (-.18, 2.26), (0, 2.52), (.18, 2.26), (.44, 2.10), (.60, 1.75), (.64, 1.2), (.62, .55)], 60)
        path = np.stack([A[:, 0], A[:, 1], np.full(len(A), -.44)], 1)
        b.add('gilt', sweep([(-.03, -.045), (.03, -.045), (.045, 0), (.03, .045), (-.03, .045), (-.045, 0)], path, up=(0, 0, 1)))
        for i in range(2, len(A) - 2, 2):
            d = A[i + 1] - A[i - 1]
            d /= np.linalg.norm(d)
            n = np.array([-d[1], d[0]])
            a = math.atan2(-n[0], n[1])
            h = .14 + .10 * smooth(1.2, 2.4, A[i][1])
            ornament(b, RAKA, h, (A[i][0] + n[0] * .03, A[i][1] + n[1] * .03, -.44), rot(0, 0, a), th=.13, n=14, mirror=A[i][0] < 0, ao=.6)
        chips(b, [(x, y, -.44 + .048) for x, y in A[1:-1]], .016, 1)
        # soot-black hanging behind
        b.add('g:cloth_static', surf(np.linspace(-1.0, 1.0, 30), np.linspace(.4, 2.9, 8), lambda U, W: np.stack([U, W, -.60 + np.sin(U * 26) * .018], 1)), col=0x5a2a20, double=True)
    # altar table: carved apron, cabriole legs (top .95)
    with b.at((0, Y0, dz + 1.35)):
        b.beam((-1.32, .925, 0), (1.32, .925, 0), .82, .05, 'wood', 0xb08a68, warp=.002)
        mould(b, 'gilt', redent(1.27, .37, .02), sc(CORN, .10, .10), (0, .80, 0), seg=.3)
        b.add('gilt', box(2.46, .16, .70, .008, .3), (0, .64, 0))
        petals(b, redent(1.245, .36, .02), .80, .07, .075, .02, up=False)
        chip_field(b, (0, .665, .355), 0, 2.3, .075, .026, (0x2a5a4a, 0x8a2a24, 0xb8a050), None, 1.12)
        for sx in (-1, 1):
            for sz in (-1, 1):
                C = np.array([(sx * 1.14, .66, sz * .27), (sx * 1.20, .50, sz * .33), (sx * 1.15, .28, sz * .29), (sx * 1.13, .12, sz * .27), (sx * 1.20, .02, sz * .34)])
                b.add('gilt', tube(curve(C, 16), lambda t: .075 - .11 * t + .10 * t * t, 8))
        for i in range(9):
            ornament(b, FLAME, .16 + .05 * abs(i - 4) / 4, (-1.0 + i * .25, .645, .34), rot(0, 0, PI), th=.12, n=26)
        b.add('g:cloth_static', surf(np.linspace(-.55, .55, 24), np.linspace(0, 1, 8), lambda U, t: np.stack([U * (1 + .0 * t), .955 - t * .42, .415 + .02 * np.sin(U * 22) * t], 1)), col=0x8a6a34, double=True)


def forecourt(b):
    # laid paving, sunk and mossed
    V, F, UV = surf(np.linspace(-6.25, 6.25, 40), np.linspace(.05, 7.4, 26), lambda U, Z: np.stack([U, .005 + noise(np.stack([U, U * 0, Z], 1), .8, 3) * .016 - .02 * smooth(6.6, 7.4, Z + noise(np.stack([U, U * 0, U * 0], 1), 1.2) * .9) - .02 * smooth(5.6, 6.25, np.abs(U)), Z], 1))
    b.add('floor', (V, F[:, ::-1], UV[:, ::-1]), col=lambda P: np.tile(srgb(0xb0a48e), (len(P), 1)) * (.8 + fbm(P, .8, 6) * .7)[:, None])
    # plinths of the two big zebras
    for s in (-1, 1):
        with b.at((s * 2.2, 0, .6), 0):
            mould(b, 'moss', redent(.33, .54, .05), sc(BASE, .32, .84), (0, -.03, 0), col=WHITE, seg=.12, tint=grime(0))
            mould(b, 'moss', redent(.33, .54, .05), [(0, 0), (.06, .02), (.06, .08), (.03, .10), (0, .10)], (0, .80, 0), col=WHITE, seg=.12, tint=grime(.6))
            petals(b, redent(.34, .55, .05), .72, .10, .09, .05, 'moss', WHITE)
    # incense basin: cast cement lotus bowl on a stepped foot, black lip
    with b.at((0, 0, 2.3)):
        mould(b, 'moss', redent(.62, .62, .14), sc(BASE, .55, .52), (0, -.02, 0), col=WHITE, seg=.14, tint=grime(0))
        pr = [(.0, .48), (.34, .48), (.36, .54), (.30, .60), (.27, .68), (.36, .76), (.52, .90), (.66, 1.08), (.72, 1.24), (.74, 1.36), (.79, 1.39), (.80, 1.43), (.76, 1.45), (.70, 1.43), (.68, 1.36), (.67, 1.33)]
        P = np.array(pr)
        P = np.concatenate([P[:4], curve(P[3:], 26)[1:]])
        b.add('conc', lathe(P, 40), col=0xc0b098, tint=lambda Q, C: C * (1 - .7 * smooth(1.15, 1.42, Q[:, 1] + noise(Q, 5) * .12))[:, None])
        a = np.linspace(0, 2 * PI, 17)[:-1]
        for r0, y, h, w, fl in ((.40, .74, .30, .155, .26), (.30, .66, .20, .12, .16)):
            ring = np.stack([np.cos(a) * r0, np.sin(a) * r0], 1)
            petals(b, ring, y, h, w, fl, 'conc', 0xb8a88e)
        b.add('g:ash', lathe([(.68, 1.355), (.5, 1.375), (.3, 1.385), (0, 1.38)][::-1], 30), col=0xb8b0a4, deform=lambda V: V + noise(V, 7)[:, None] * [0, .03, 0], double=True)
        for i in range(5):
            b.leak('run_a' if i % 2 else 'run_b', .4, .45, (0, 1.38, 0), 0, 0x1a1612) if False else None
    # old brick stove for burning dead garlands and incense stubs
    with b.at((4.3, 0, 1.8), -.4):
        b.add('brickpl', box(1.02, 1.16, .92, .03, (.1, .1, .1), 1), (0, -.03, 0), col=0xd0a890, deform=lambda V: V + noise(V, 3.2, 6)[:, None] * [.02, .0, .02], tint=lambda P, C: C * (1 - .7 * smooth(.35, 1.1, P[:, 1] + noise(P, 3) * .3))[:, None])
        b.add('g:dark', box(.42, .36, .03, .004), (0, .34, .46), col=0x0a0806)
        for i in range(9):
            t = -1.15 + i * 2.3 / 8
            b.add('brickpl', box(.07, .15, .10, .006), (math.sin(t) * .27, .52 + math.cos(t) * .22, .46), (0, 0, -t), col=0xb8806a, vary=.2)
        b.add('conc', lathe([(.0, .40), (.18, .38), (.36, .28), (.50, .10), (.54, 0)][::-1], 24), (0, 1.12, 0), (0, .2, 0), (1, 1, .9), col=0xb0a490, deform=lambda V: V + noise(V, 4)[:, None] * .02, tint=lambda P, C: C * (.35 + .4 * noise(P, 2)[:, None] ** 2))
        b.add('zinc', tube([(0, 1.42, -.05), (.01, 1.9, -.05), (.05, 2.42, -.06)], .10, 16, caps=False), col=0x8a6a54, double=True)
        b.add('zinc', lathe([(.20, 0), (.0, .13)], 16), (.05, 2.48, -.06), (.1, 0, .06), col=0x8a6a54, double=True)
        for q in (0, 2.1, 4.2):
            b.beam((.05 + math.cos(q) * .10, 2.38, -.06 + math.sin(q) * .10), (.05 + math.cos(q) * .10, 2.52, -.06 + math.sin(q) * .10), .012, .004, 'steel', 0x6a4a34)
    # candle rack: angle iron, a trough of water, years of wax
    with b.at((-3.5, 0, 1.75), .22):
        for sx in (-1, 1):
            for sz in (-1, 1):
                b.beam((sx * .62, -.02, sz * .17), (sx * .60, .92, sz * .15), .03, .03, 'steel', 0x7a5a44, warp=.003)
            b.beam((sx * .61, .3, -.16), (sx * .61, .3, .16), .02, .03, 'steel', 0x7a5a44)
        b.add('steel', sweep([(-.19, .07), (-.17, 0), (.17, 0), (.19, .07), (.18, .07), (.16, .012), (-.16, .012), (-.18, .07)], [(-.68, .86, 0), (.68, .86, 0)]), col=0x8a6a50)
        for z in (-.09, .0, .09):
            b.beam((-.64, .955, z), (.64, .955, z), .022, .006, 'steel', 0x6a5040, sag=.004)
        for i in range(26):  # drips
            x, z = b.u(-.62, .62), b.u(-1, 1) * .02 + [-.09, 0, .09][i % 3]
            L = b.u(.03, .16)
            b.add('g:ceramic', tube([(x, .955, z), (x + .003, .955 - L * .6, z), (x + .002, .955 - L, z)], lambda t: .010 * (1 - t) ** .5 + .002, 6), col=0xd8b878 if i % 4 else 0xa8542c, vary=.2)
        b.add('g:ceramic', surf(np.linspace(-.64, .64, 24), np.linspace(-.12, .12, 7), lambda U, Z: np.stack([U, .90 + .030 * np.abs(noise(np.stack([U * 6, Z * 9, U * 0], 1))) - .02, -Z], 1)), col=0xc8a468)
    # poles that carry the lamp strings
    for s in (-1, 1):
        b.beam((s * 5.2, -.3, 4.2), (s * 5.12, 5.2, 4.2), .12, .12, 'wood', 0xb8a48c, up=(0, 0, 1), warp=.03, r=.02, tint=lambda P, C: C * (.45 + .55 * smooth(0, 1.2, P[:, 1]))[:, None])


def build():
    b = Builder(77)
    platform(b)
    for x in (-2.6, -1.1, 1.1, 2.6):
        column(b, x, -.9, 3.42)
    walls(b)
    roof(b)
    inside(b)
    forecourt(b)
    return b.finish(near=.16, far=1.6, rays=16, ground=-.02)
