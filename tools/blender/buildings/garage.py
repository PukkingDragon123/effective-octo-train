"""อู่ of old Ah Kong: rendered block shophouse workshop, timber roof, patched zinc, everything he built himself.
Geometry contract (src/props/garage.js): W 8.4, D 7.2, roof 3.7 front / 3.15 back, floor 0.02, open front +z."""
from tb import *
from parts import *

W, D, HF, HB = 8.4, 7.2, 3.7, 3.15
zF, zB, xL, xR = D / 2, -D / 2, -W / 2, W / 2
FY = 0.02
TIMBER, TIMBER_D, STEEL = 0xc4b09a, 0xa6927c, 0x8a8478


def roofy(z):
    return HB + (z - zB) / D * (HF - HB)


def bolt_row(b, pts, nrm, r=.011):
    b.nails(pts, nrm, r, 0x4a3a30)


def pebbles(b, n, x0, x1, z, y, spread, size=(.008, .022)):
    for _ in range(n):
        s = b.u(*size)
        V, F, UV = lathe([[0, 0], [.7, .12], [1, .5], [.75, .88], [0, 1]], 7)
        V = V * (1 + noise(V + b.u(0, 90), 1.7)[:, None] * .7) * s
        b.add('conc', (V, F, UV * s), (b.u(x0, x1), y + b.u(-.02, .012), z + b.u(-spread, spread)), (b.u(0, 6), b.u(0, 6), 0), col=0x9a9488 if b.u() < .6 else 0x6e665c, vary=.4, ao=.8)


def shell(b):
    # ---------------------------------------------------------------- floor: trowelled slab in four bays
    def floorz(U, Wz):
        P = np.stack([U, Wz * 0, Wz], 1)
        y = noise(P, .55, 3) * .010 + noise(P, 2.2, 5) * .003
        # hollow where cars were jacked for thirty years
        y -= .012 * np.exp(-(((U - 1.3) / 1.1) ** 2 + ((Wz - .4) / 1.6) ** 2))
        return FY + y * .55
    xs = lines(xL - .1, xR + .1, .3)
    zs = lines(zB, zF + .16, .3, [(zF + .02, zF + .16, .035)])

    def fl(U, Wv):
        y = floorz(U, Wv)
        k = smooth(zF + .05, zF + .16, Wv)
        e = noise(np.stack([U * 2.3, U * 0, U * 0 + 4], 1)) * .06 + noise(np.stack([U * 9, U * 0, U * 0 + 4], 1)) * .02
        return np.stack([U, y - k * (.03 + np.abs(e) * .3), Wv + k * e], 1)
    oil = [(1.4, .2, .75), (.7, -1.1, .4), (2.0, 1.2, .35), (-.2, -2.0, .55), (-1.6, -2.4, .4), (3.2, -1.2, .4), (1.0, 2.2, .25)]

    def fcol(P):
        c = np.tile(srgb(0xd8d0c4), (len(P), 1))
        n = fbm(P, 1.1, 2)
        k = np.zeros(len(P))
        for x, z, r in oil:
            d = np.hypot(P[:, 0] - x, P[:, 2] - z) / r + n * .9
            k = np.maximum(k, 1 - smooth(.35, 1.25, d))
        c = c * (1 - .74 * k)[:, None] * np.stack([1 - k * .02, 1 - k * .06, 1 - k * .12], 1)
        # walked path from the front to the table and bench is polished lighter, corners are black with dust
        corner = np.maximum(smooth(.9, 0, P[:, 0] - xL), np.maximum(smooth(1.0, 0, xR - P[:, 0]), smooth(1.1, 0, P[:, 2] - zB)))
        return c * (1 - .5 * corner * (.8 + n))[:, None] * (1 + n * .5)[:, None]
    V, F, UV = surf(xs, zs, fl)
    b.add('floor', (V, F[:, ::-1], UV[:, ::-1]), col=fcol, dirt=.8)
    b.add('conc', surf(xs, np.linspace(0, 1, 5), lambda U, t: np.stack([U, FY - .03 - t * .14 + noise(np.stack([U * 8, t * 3, U * 0], 1)) * .01, zF + .16 + noise(np.stack([U * 2.3, U * 0, U * 0 + 4], 1)) * .06 - (1 - t) * 0 - t * .02 + noise(np.stack([U * 9, U * 0, U * 0 + 4], 1)) * .02], 1))[0:1]
          + (surf(xs, np.linspace(0, 1, 5), lambda U, t: np.stack([U, t, t], 1))[1][:, ::-1], surf(xs, np.linspace(0, 1, 5), lambda U, t: np.stack([U, t, t], 1))[2][:, ::-1]), col=0x8a8276)
    # saw joints and settlement cracks
    for x in (-1.35, 1.5):
        b.add('conc', surf([x - .006, x + .006], np.linspace(zB + .1, zF + .03, 30), lambda U, Z: np.stack([U + noise(np.stack([Z * 2, Z * 0, Z * 0 + x], 1)) * .008, floorz(U, Z) + .0016, Z], 1), None)[0:1]
              + tuple(q[:, ::-1] for q in surf([x - .006, x + .006], np.linspace(zB + .1, zF + .03, 30), lambda U, Z: np.stack([U, Z, Z], 1))[1:]), col=0x12100e, ao=0, dirt=0)
    for a, c, w in (((1.5, .4), (3.9, 1.7), .010), ((-1.35, .9), (.9, 2.6), .008), ((-1.35, -.9), (-3.4, .2), .007), ((1.5, -1.0), (.3, -2.4), .006), ((2.0, 3.6), (2.7, 1.4), .010)):
        crack(b, a, c, w, 30, .16, FY + .004)
    pebbles(b, 90, xL, xR, zF + .16, FY - .05, .05)
    pebbles(b, 40, 1.6, 3.6, zF + .2, FY - .06, .09)
    # apron: a separate later pour, tilted, one corner sunk
    def apron(U, Z):
        t = (Z - zF - .18) / 1.0
        y = -.035 - t * .05 - np.maximum(0, (U - 2.2)) * .018 + noise(np.stack([U, Z, U * 0], 1), 1.3) * .012
        e = noise(np.stack([U * 1.7, U * 0, U * 0 + 9], 1)) * .16
        return np.stack([U, y - smooth(.86, 1, t) * .06, Z + smooth(.6, 1, t) * e], 1)
    V, F, UV = surf(np.linspace(xL - .2, xR + .2, 34), lines(zF + .18, zF + 1.18, .13), apron)
    b.add('conc', (V, F[:, ::-1], UV[:, ::-1]), col=0xa89e90, dirt=.6)
    crack(b, (-3.0, zF + .2), (-2.4, zF + 1.15), .012, 16, .1, -.05)
    crack(b, (2.3, zF + .2), (3.1, zF + 1.1), .014, 16, .1, -.06)

    # ---------------------------------------------------------------- concrete frame
    PC = 0xb8b0a2
    def post(x, z, h, s=.2):
        def df(V):
            V[:, 0] += noise(V, 2.2, x) * .006
            V[:, 2] += noise(V, 2.2, z + 3) * .006
            return V
        b.add('conc', box(s, h, s, .012, (.2, .22, .2), 1), (x, 0, z), col=PC, deform=df, tint=lambda P, C: C * (.5 + .5 * smooth(0, .8, P[:, 1] + noise(P, 3) * .3))[:, None])
    posts = [(xL + .02, zF - .1), (xR - .02, zF - .1), (xL + .02, zB + .06), (xR - .02, zB + .06), (.32, zB + .04), (xL + .02, -.1), (xR - .02, -.1)]
    for x, z in posts:
        post(x, z, roofy(z) - .14)
    # chipped corner with rebar showing on the front right post
    b.pipe((xR - .115, .55, zF - .006), (xR - .112, 1.02, zF - .008), .006, 6, 'steel', 0x5a2e1a)
    b.pipe((xR - .118, .62, zF - .02), (xR - .03, .62, zF - .004), .004, 5, 'steel', 0x5a2e1a)
    # ring beam on the walls
    for a, c in (((xL + .02, zB + .02), (xR - .02, zB + .02)),):
        b.beam((a[0], HB - .14, a[1]), (c[0], HB - .14, c[1]), .16, .2, 'conc', PC, warp=.002, r=.01)

    # ---------------------------------------------------------------- walls (inner and outer faces)
    CREAM, TEAL, OUT = 0xf0e4c6, 0xe2ece4, 0xe6dfd2
    wx0, wx1, wy0, wy1 = 2.3, 3.4, 1.28, 2.28  # louvre window, back wall right
    topc = lambda x: np.full_like(np.asarray(x, float), HB - .02)
    wall_face(b, W - .1, HB - .02, (xL + .05, 0, zB + .10), 0, topc, 1.08, ('wall', CREAM), ('lime', TEAL), holes=[(wx0 - xL - .05, wx1 - xL - .05, wy0, wy1)],
              patches=[(4.95, .42, .34, .3), (7.2, 2.62, .5, .2), (.55, 2.55, .3, .28)], seed=1)
    wall_face(b, W + .2, HB - .02, (xR + .1, 0, zB - .06), PI, topc, None, ('moss', OUT), holes=[(xR + .1 - wx1, xR + .1 - wx0, wy0, wy1)],
              patches=[(2.2, .5, .5, .35), (6.5, 1.9, .4, .3)], seed=2, grime=.9)
    lt = lambda x: HF - .02 - np.asarray(x, float) / D * (HF - HB)  # x=0 at the front
    wall_face(b, D, HF - .02, (xL + .08, 0, zF), PI / 2, lt, 1.08, ('wall', CREAM), ('lime', TEAL), patches=[(3.05, .5, .42, .34), (.5, 1.25, .22, .3), (5.9, 2.8, .45, .2)], seed=3)
    ot = lambda x: HB - .02 + np.asarray(x, float) / D * (HF - HB)
    wall_face(b, D, HF - .02, (xL - .08, 0, zB), -PI / 2, ot, None, ('moss', OUT), patches=[(5.6, .45, .6, .4), (2.0, 1.7, .4, .3)], seed=4, grime=.9)
    # reveals of the window opening
    for (x, y, w, h, r) in ((wx0, wy0, .16, wy1 - wy0, 0), (wx1, wy0, .16, wy1 - wy0, 0)):
        b.add('wall', box(.004, h, w, .001, .5), (x, y, zB + .02), col=0xb0a898)
    for y in (wy0, wy1):
        b.add('wall', box(wx1 - wx0, .004, .16, .001, .5), ((wx0 + wx1) / 2, y - .002, zB + .02), col=0xa89e8c)
    louvre(b, wx1 - wx0, wy1 - wy0, ((wx0 + wx1) / 2, wy0, zB + .02), 0, missing=(3, 7), frame=0x6a5644)
    # plaster drip sill outside
    b.beam((wx0 - .1, wy0 - .03, zB - .1), (wx1 + .1, wy0 - .03, zB - .1), .14, .05, 'conc', PC, warp=.001)
    # right side: dwarf wall of blocks, timber studs, zinc nailed from outside
    wall_face(b, D, 1.24, (xR - .08, 0, zB), -PI / 2, lambda x: np.full_like(np.asarray(x, float), 1.24), None, ('brickpl', 0xf0e6d8), patches=(), seed=5)
    wall_face(b, D, 1.24, (xR + .08, 0, zF), PI / 2, lambda x: np.full_like(np.asarray(x, float), 1.24), None, ('moss', OUT), patches=[(1.6, .4, .5, .35)], seed=6)
    b.add('conc', box(.18, .05, D - .1, .012, (.2, .1, .3), grain='z'), (xR, 1.23, 0), col=0xa09888, dirt=1.2)
    for z in np.linspace(zB + .5, zF - .45, 7):
        b.beam((xR - .02, 1.28, z), (xR - .02, roofy(z) - .16, z), .045, .09, 'wood', TIMBER_D, up=(1, 0, 0))
    for y in (1.36, 2.15, 2.95):
        b.beam((xR + .02, y, zB + .2), (xR + .02, y, zF - .2), .04, .06, 'wood', TIMBER_D, sag=.006)
    zc = [0xb8b2a4, 0x9c8878, 0xc4beb0, 0x8a7060, 0xb0a89a]
    z, i = zB - .05, 0
    while z < zF - .1:
        n = 10
        top = roofy(min(z + .36, zF)) - .06
        # vertical sheets, waves across z, outside face +x
        R = np.stack([(0, 0, -1), (0, 1, 0), (1, 0, 0)], 1).astype(float)
        b.sheet(n, top - 1.16 + b.u(-.03, .04), (xR + .06 + (i % 2) * .006, 1.16 + b.u(-.03, .02), z + .36), R, col=zc[i % 5], rust=.42 + .2 * (i % 3), segl=.32, ppw=5, bend=.02, ragged=.04, vary=.1)
        for y in (1.36, 2.15, 2.95):
            b.nails([(xR + .078, y, z + .36 + q) for q in (-.3, 0, .3)], (1, 0, 0))
        z += .69
        i += 1

    # ---------------------------------------------------------------- roof
    for x in (xL + .1, -2.1, .32, 2.3, xR - .1):
        b.beam((x, roofy(zB - .35) - .115, zB - .35), (x, roofy(zF + .3) - .115, zF + .3), .055, .15, 'wood', TIMBER, sag=.02, warp=.008)
    pz = np.linspace(zB - .3, zF + .25, 10)
    for i, z in enumerate(pz):
        j = b.u(-.5, .5)
        for x0, x1 in ((xL - .32, .4 + j), (.1 + j, xR + .32)):
            b.beam((x0, roofy(z) - .015 + (.0 if x0 < 0 else .004), z + (0 if x0 < 0 else .05)), (x1, roofy(z) - .015, z + (0 if x0 < 0 else .05)), .075, .042, 'wood', TIMBER if i % 3 else TIMBER_D, sag=.014, warp=.008)
    th = math.atan2(HF - HB, D)
    d = np.array([0, -math.sin(th), -math.cos(th)])
    nrm = np.array([0, math.cos(th), -math.sin(th)])
    R = np.stack([(1, 0, 0), d, nrm], 1)
    nsh = 14
    pitch = (W + .72) / nsh
    # back to front so the upper sheet laps over the lower one
    zr = [(zF + .42, 2.9), (zF + .42 - 2.66, 2.9), (zF + .42 - 5.32, 2.95)]
    fib = {(0, 3), (0, 10), (1, 7), (2, 3)}
    for r, (z0, L) in enumerate(zr):
        for i in range(nsh):
            x = xL - .36 + (i + .5) * pitch
            q = (2 - r) * .014 + (i % 2) * .005
            p = np.array([x, roofy(z0) + .024, z0]) + nrm * q
            yaw = b.u(-.006, .006)
            if (r, i) in fib:
                b.sheet(9, L, p, R @ rot(0, 0, yaw), col=0xc0b49c, mat='g:plastic', rust=.05, segl=.6, ppw=5, bend=.02)
            else:
                c = [0xc0bab0, 0xa89a8a, 0x907a68, 0xccc6ba, 0xb4aa9c][int(b.u(0, 5))]
                b.sheet(9, L + b.u(-.02, .05), p, R @ rot(0, 0, yaw), col=c, rust=b.u(.3, .72), segl=.36, ppw=5, bend=.028, curl=.05 if (r == 2 and b.u() < .4) else 0, ragged=.05 if r == 2 else 0, vary=.12)
    for z in pz[::2]:
        b.nails([np.array([xL - .3 + k * .32, roofy(z) + .055, z]) for k in range(28)], nrm, .013)
    # what holds the roof down in a storm
    for (x, z) in ((-2.9, -1.4), (2.6, -.6), (.8, 1.9)):
        c = np.array([x, roofy(z) + .06, z])
        a = np.linspace(0, 2 * PI, 33)
        prof = curve([(.095, 0), (.09, .05), (.05, .085), (-.02, .09), (-.045, .07), (-.02, .06), (.03, .055), (.055, .03), (.055, -.03), (.03, -.055), (-.02, -.06), (-.045, -.07), (-.02, -.09), (.05, -.085), (.09, -.05)], 30, True)
        ring = np.stack([np.cos(a) * .21, np.zeros(33), np.sin(a) * .21], 1)
        T = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        VV = (T[:, None] * (.21 + prof[:, 0])[None, :, None] + np.array([0, 1, 0]) * prof[:, 1][None, :, None])
        VV = np.concatenate([VV, VV[:, :1]], 1).reshape(-1, 3)
        F = _grid_(30, 32)
        b.add('g:rubber', (VV, F[:, ::-1], np.stack([VV[:, 0], VV[:, 2]], 1)[F[:, ::-1]]), c + nrm * .085, rot(-th, b.u(0, 3), 0), col=0x3a3632, dirt=.6)
    for (x, z) in ((-1.0, -2.6), (3.4, 2.4), (-3.7, 1.0), (1.6, -2.9)):
        b.add('conc', box(.39, .09, .19, .01), (x, roofy(z) + .045, z), rot(-th, b.u(-.6, .6), 0), col=0x908678)

    # ---------------------------------------------------------------- front: beam, slatted transom, folding gate, awning
    b.beam((xL + .1, 2.98, zF - .1), (xR - .1, 2.98, zF - .1), .17, .22, 'conc', PC, warp=.003, r=.012, sag=.012)
    for i, x in enumerate(np.arange(xL + .2, xR - .16, .118)):
        if i in (13, 41, 42):
            continue
        b.beam((x, 3.09, zF - .08 + b.u(-.004, .004)), (x + b.u(-.008, .008), roofy(zF) - .06, zF - .08), .092, .018, 'paintwood', 0xb6b4a4, up=(0, 0, 1), warp=.003, vary=.2)
    b.beam((xL + .1, 3.34, zF - .11), (xR - .1, 3.34, zF - .11), .035, .06, 'wood', TIMBER_D)
    # accordion gate, bunched to the left: channel uprights, lattice, hanging track with rollers
    b.sheet
    b.add('steel', sweep([(-.03, 0), (-.03, .045), (.03, .045), (.03, 0), (.012, 0), (.012, .005), (.025, .005), (.025, .04), (-.025, .04), (-.025, .005), (-.012, .005), (-.012, 0)][::-1], [(xL + .12, 2.82, zF - .18), (xR - .12, 2.82, zF - .18)]), col=STEEL)
    b.add('steel', sweep([(-.02, 0), (.02, 0), (.02, .012), (-.02, .012)], [(xL + .12, FY - .002, zF - .18), (xR - .12, FY - .002, zF - .18)]), col=0x6a5a4a)
    gx = [xL + .24 + i * .062 + b.u(-.006, .006) for i in range(11)]
    for i, x in enumerate(gx):
        b.beam((x, FY + .03, zF - .18), (x + b.u(-.006, .006), 2.80, zF - .18), .022, .034, 'steel', 0x8fa09a, up=(0, 0, 1), warp=.002, vary=.1)
        if i < len(gx) - 1:
            for q in np.arange(.2, 2.7, .30):
                for s in (0, 1):
                    y0, y1 = (q, q + .27) if s else (q + .27, q)
                    b.add('steel', tube([(x, y0, zF - .158 + s * .006), (gx[i + 1], y1, zF - .158 + s * .006)], .0065, 4, flat=.35), col=0x86968f, ao=.6)
    b.add('steel', box(.05, .16, .035, .006), (gx[-1] + .02, 1.0, zF - .16), col=0x5a5048)
    chain(b, (gx[-1] + .02, 1.02, zF - .135), (gx[-3], .72, zF - .13), .034, .0036, 0x6a5a4a, .14)
    # awning on bent brackets
    ax0, ax1 = xL - .3, 2.3
    ath = math.atan2(.36, 1.12)
    ad = np.array([0, -math.sin(ath), math.cos(ath)])
    an = np.array([0, math.cos(ath), math.sin(ath)])
    AR = np.stack([(-1, 0, 0), ad, an], 1)
    for x in np.linspace(ax0 + .15, ax1 - .15, 5):
        b.beam((x, 2.975, zF + .0), (x, 2.975 - .36 - .01, zF + 1.13), .04, .07, 'wood', TIMBER_D, sag=.0)
        b.beam((x, 2.42, zF - .0), (x, 2.70, zF + .82), .032, .045, 'steel', 0x6a6258, warp=.002)
    for t in (.12, .55, .96):
        b.beam((ax0, 3.02 - .36 * t, zF + .02 + 1.1 * t), (ax1, 3.02 - .36 * t, zF + .02 + 1.1 * t), .06, .035, 'wood', TIMBER, sag=.012)
    n = 9
    for i in range(n):
        x = ax0 + (i + .5) * (ax1 - ax0) / n
        b.sheet(10, 1.26 + b.u(-.03, .03), np.array([x, 3.075, zF - .02]) + an * (.004 + (i % 2) * .006), AR @ rot(0, 0, b.u(-.01, .01)), col=[0xb4a898, 0x92785e, 0xc0b8aa, 0x9c8a78][i % 4], rust=.55 + .3 * b.u(), segl=.2, ppw=6, bend=.03,
                curl=.09 if i in (2, 8) else 0, ragged=.06, dents=.05)
        for t in (.12, .55, .96):
            b.nails([(x + q, 3.10 - .36 * t, zF + .02 + 1.1 * t) for q in (-.25, .05, .3)], an)
    # flashing strip between awning and beam
    b.add('zinc', sweep([(-.004, 0), (.10, -.03), (.10, -.032), (-.004, -.004)][::-1], [(ax0, 3.12, zF + .0), (ax1, 3.115, zF + .0)]), col=0x8a7c6c, double=True)
    gutter(b, (ax0 - .04, 2.665, zF + 1.2), (.35, 2.64, zF + 1.2))
    gutter(b, (.42, 2.62, zF + 1.21), (ax1 + .02, 2.47, zF + 1.25), bracket=2.0)  # this half has come loose
    downpipe(b, [(ax0 + .06, 2.61, zF + 1.2), (ax0 + .05, 2.5, zF + 1.18), (ax0 - .12, 2.3, zF + .75), (ax0 - .28, 2.1, zF + .5), (ax0 - .3, 1.6, zF + .48), (ax0 - .3, 1.28, zF + .48)])
    b.rope([(ax0 - .24, 1.7, zF + .47), (xL - .06, 1.74, zF + .2)], .005, 0x5a5048, 6)


def _grid_(a, c):
    from tb import _grid
    return _grid(a, c)


def stains(b):
    zi, xi = zB + .10, xL + .08
    b.leak('run_a', 1.5, 1.5, (-3.2, HB - .15, zi), 0, 0x5a4e40)
    b.leak('run_b', 1.7, 1.9, (1.35, HB - .1, zi), 0, 0x4a4034)
    b.leak('run_a', 1.1, 1.2, (3.7, HB - .05, zi), 0, 0x55483a, flip=True)
    b.leak('drip', .5, .95, ((2.3 + 3.4) / 2 - .3, 1.24, zi), 0, 0x6a5038)
    b.leak('rustrun', .16, .6, (2.42, 1.24, zi + .001), 0, 0x7a4424)
    b.leak('damp_low', 2.6, .75, (-2.4, .75, zi), 0, 0x4a4438)
    b.leak('damp_low2', 2.6, .62, (2.6, .62, zi), 0, 0x4a4438)
    for z, w, h, n in ((2.4, 1.3, 1.6, 'run_b'), (.3, 1.5, 1.8, 'run_a'), (-2.2, 1.6, 1.5, 'run_b')):
        b.leak(n, w, h, (xi, roofy(z) - .15, z), PI / 2, 0x54483a)
    b.leak('damp_low', 3.0, .8, (xi, .8, 1.8), PI / 2, 0x4a4438, flip=True)
    b.leak('damp_low2', 3.2, .7, (xi, .7, -1.6), PI / 2, 0x4a4438)
    # hands on the wall by the switch, soot over the kettle corner
    b.leak('soot', .5, .9, (xi + .002, 1.9, 2.98), PI / 2, 0x2a241e)
    for x, w, n in ((-3.1, 2.2, 'run_a'), (0, 2.4, 'run_b'), (2.6, 2.4, 'run_a')):
        b.leak(n, w, 2.0, (x, HB - .1, zB - .06), PI, 0x3c362c)
    b.leak('damp_low', 4, 1.0, (-2, 1.0, zB - .061), PI, 0x4a4a38)
    b.leak('damp_low2', 4, 1.0, (2, 1.0, zB - .061), PI, 0x4a4a38)
    for z, w, n in ((2.0, 2.4, 'run_a'), (-.6, 2.4, 'run_b'), (-2.6, 1.8, 'run_a')):
        b.leak(n, w, 2.2, (xL - .08, roofy(z) - .1, z), -PI / 2, 0x3c362c)
    b.leak('damp_low', 3.4, .9, (xL - .081, .9, 1.6), -PI / 2, 0x4a4a38)
    b.leak('damp_low2', 3.4, .9, (xL - .081, .9, -1.8), -PI / 2, 0x4a4a38)


def workbench(b):
    """Ah Kong's bench: rough sawn, iron-hard, one plate of steel where he hammers. Top 0.895"""
    bx, bz, T, L, d = -1.6, zB + .47, .895, 2.6, .74
    with b.at((bx, 0, bz)):
        for i, (w, c) in enumerate(((.26, 0xb09a80), (.24, 0x9a8670), (.23, 0xb8a288))):
            z = -d / 2 + .125 + i * .247
            def df(V, s=i):
                V[:, 1] += noise(np.stack([V[:, 0] * 1.6, V[:, 2] * 5, V[:, 0] * 0 + s * 7], 1)) * .006 + (np.abs(V[:, 2]) / .13) ** 2 * .003
                return V
            b.add('wood', box(L + b.u(-.03, .03), .052, w, .007, (.13, .1, .05), 1, True, 'x'), (0, T - .052, z), (0, b.u(-.003, .003), 0), col=c, deform=df,
                  tint=lambda P, C: C * (1 - .55 * smooth(.05, .45, fbm(P, 2.2, 6) + .12))[:, None])
        for sx in (-1, 1):
            for sz in (-1, 1):
                b.beam((sx * 1.16, FY, sz * .29), (sx * 1.16, T - .05, sz * .29), .09, .09, 'wood', 0xa8947c, up=(0, 0, 1), r=.008)
            b.beam((sx * 1.16, .16, -.29), (sx * 1.16, .16, .29), .05, .09, 'wood', TIMBER_D)
            b.beam((sx * 1.16, T - .10, -.33), (sx * 1.16, T - .10, .33), .05, .09, 'wood', TIMBER_D)
        b.beam((-1.2, .2, -.26), (1.2, .2, -.26), .045, .1, 'wood', TIMBER_D)
        b.beam((-1.2, .78, .315), (1.2, .78, .315), .035, .12, 'wood', 0xa8947c, sag=.006)
        b.beam((-1.14, .22, .30), (-.55, .76, .30), .04, .07, 'wood', TIMBER_D)
        for i in range(4):  # lower shelf boards
            b.beam((-1.2, .235, -.22 + i * .145), (1.2, .235, -.22 + i * .145), .125, .02, 'wood', TIMBER_D, sag=.012, warp=.006)
        b.add('steel', box(.62, .005, .5, .002, .2), (-1.0, T, .05), (0, .02, 0), col=0x6e665e)
        bolt_row(b, [(-1.27, T + .004, .26), (-.72, T + .004, .27), (-1.27, T + .004, -.17), (-.72, T + .004, -.16)], (0, 1, 0), .008)
        # drawer, half open, with a bent wire pull
        b.beam((.25, .74, .37), (.85, .74, .37), .02, .11, 'wood', 0x8a7460)
        b.beam((.27, .69, .05), (.27, .69, .37), .012, .09, 'wood', TIMBER_D)
        b.beam((.83, .69, .05), (.83, .69, .37), .012, .09, 'wood', TIMBER_D)
        b.pipe((.48, .73, .40), (.62, .73, .40), .004, 5, 'steel', 0x5a4a3a)
    # tongue boards behind the bench, black where tools hang
    for i in range(13):
        x = bx - .9 + i * .15
        b.beam((x, .94 + b.u(-.01, .01), zB + .118), (x + b.u(-.004, .004), 1.60 + b.u(-.012, .02), zB + .118), .143, .018, 'paintwood', 0x9aa89c if i % 5 else 0xb8a084, up=(0, 0, 1), warp=.002, vary=.2)
    for y in (1.02, 1.5):
        b.nails([(bx - .9 + i * .15, y + b.u(-.01, .01), zB + .129) for i in range(13)], (0, 0, 1), .005)
    # bottle shelf over it, sagging in the middle
    b.beam((bx - 1.12, 1.715, zB + .235), (bx + 1.12, 1.715, zB + .235), .235, .03, 'wood', 0x86725c, sag=.018, r=.004)
    for x in (-1.0, .05, 1.0):
        bracket(b, (bx + x, 1.70, zB + .105), 0, .2, .2)


def shelves(b):
    """Two home-made plank shelf units on the left wall (shelf heights: garage.js SHELF_Y)"""
    for u, zc_ in enumerate((-2.6, -1.25)):
        with b.at((xL + .33, 0, zc_), PI / 2):
            w, dd, h = 1.27, .42, 2.05 + .12 * u
            for sx in (-1, 1):
                for sz in (-1, 1):
                    b.beam((sx * w / 2, FY, sz * (dd / 2 - .02)), (sx * w / 2 + b.u(-.01, .01), h + b.u(-.05, .05), sz * (dd / 2 - .02)), .045, .045, 'wood', TIMBER if sx > 0 else TIMBER_D, warp=.006)
            for j, y in enumerate((.14, .56, .98, 1.40, 1.82)):
                b.beam((-w / 2, y - .045, dd / 2 - .02), (w / 2, y - .045, dd / 2 - .02), .02, .05, 'wood', TIMBER_D)
                b.beam((-w / 2, y - .045, -dd / 2 + .02), (w / 2, y - .045, -dd / 2 + .02), .02, .05, 'wood', TIMBER_D)
                for i in range(3):
                    b.beam((-w / 2 - .03 + b.u(-.02, .02), y - .011, -.14 + i * .14), (w / 2 + .03 + b.u(-.02, .02), y - .011, -.14 + i * .14), .13, .02, 'paintwood' if (i + j) % 4 == 0 else 'wood', 0x9a866e, sag=.012, warp=.004)
            b.beam((-w / 2, .3, -dd / 2 - .005), (w / 2, 1.7, -dd / 2 - .005), .02, .06, 'wood', TIMBER_D, up=(0, 0, 1))


def services(b):
    """Cables on ceramic cleats, cutout switch, conduit, hose, belts, hooks, hoist, water tap"""
    zi, xi = zB + .10, xL + .08
    # surface wiring: a pair of black wires on white knobs along the left wall, over to the lamp
    y0 = 2.62
    run = [(xi + .03, y0 + b.u(-.01, .01), z) for z in np.linspace(3.0, -.1, 8)]
    for s in (0, 1):
        b.wire([(xi + .03, 1.78, 3.0 + s * .03), (xi + .03, y0 - .02 + s * .03, 3.0 + s * .03)] + [(p[0], p[1] + s * .034 - (.012 if i % 2 else 0), p[2]) for i, p in enumerate(run)], .0042, 5, 60)
    for p in run:
        b.add('g:ceramic', lathe([[0, 0], [.016, 0], [.017, .012], [.010, .016], [.010, .024], [.016, .028], [.014, .036], [0, .038]], 10), (xi, p[1] + .016, p[2]), rot(0, 0, -PI / 2), col=0xcfc6b4, ao=.4)
    lx, lz = .3, -.2
    for s in (0, 1):
        b.wire([(xi + .03, y0 + s * .03, -.1), (xi + .12, 3.0, -.14), (-2.1, roofy(-.2) - .20, -.17 + s * .03), (-.9, roofy(-.2) - .21, -.18 + s * .03), (lx - .05, roofy(-.2) - .17, lz + s * .03)], .0042, 5, 40)
    # wooden switch board
    b.beam((xi + .012, 1.22, 2.98), (xi + .012, 1.80, 2.98), .36, .022, 'wood', 0x7a6248, up=(1, 0, 0))
    b.add('g:ceramic', box(.055, .16, .10, .012, .05, 2), (xi + .022, 1.52, 2.9), col=0xc8bca6)
    b.add('g:dark', box(.02, .05, .03, .006, .05, 2), (xi + .09, 1.60, 2.9), (0, 0, -.5), col=0x1a1612)
    for z in (3.03, 3.10):
        b.add('g:plastic', box(.026, .075, .05, .006, .05, 2), (xi + .022, 1.60, z), col=0xb8ae98, dirt=1.6)
        b.add('g:dark', box(.012, .024, .018, .003, .05, 1, base=False), (xi + .05, 1.638, z), (0, 0, .25), col=0x2a221c)
    b.add('g:plastic', box(.03, .07, .07, .006, .05, 2), (xi + .022, 1.32, 3.05), col=0xaca28c, dirt=1.6)
    # galvanised water pipe with a brass tap over the drum, on the right wall
    b.pipe((xR - .10, .0, 2.95), (xR - .10, 1.02, 2.95), .013, 8, 'g:galv', 0x9a968c)
    b.pipe((xR - .10, 1.02, 2.95), (xR - .22, 1.02, 2.95), .013, 8, 'g:galv', 0x9a968c)
    b.add('g:bronze', tube(curve([(xR - .22, 1.02, 2.95), (xR - .28, 1.02, 2.95), (xR - .31, 1.0, 2.95), (xR - .315, .96, 2.95)], 10), lambda t: .013 - .003 * t, 8), col=0xa8823c)
    b.add('g:bronze', lathe([[0, 0], [.010, 0], [.010, .03], [.018, .034], [.018, .04], [0, .042]], 8), (xR - .25, 1.03, 2.95), col=0xa8823c)
    b.add('g:bronze', box(.07, .008, .012, .003), (xR - .25, 1.072, 2.95), (0, .5, 0), col=0xa8823c)
    # coiled hose on a hook
    for k in range(5):
        a = np.linspace(0, 2 * PI, 33)
        r = .19 + k * .010 + b.u(-.006, .006)
        P = np.stack([np.full(33, xR - .13 - k * .012), 1.52 + np.sin(a) * r * 1.12 - k * .012, 2.2 + np.cos(a) * r], 1)
        b.add('g:plastic', tube(P, .0095, 7, caps=False), col=0x3e5244, ao=.7)
    b.wire([(xR - .15, 1.35, 2.38), (xR - .16, 1.0, 2.5), (xR - .2, .5, 2.7), (xR - .24, .1, 2.8), (xR - .3, .03, 2.6)], .0095, 7, 24, 0x3e5244, 'g:plastic')
    b.beam((xR - .19, 1.70, 2.2), (xR - .06, 1.70, 2.2), .016, .016, 'steel', 0x5a4a3a)
    # fan belts and gasket rings on nails, back wall
    for i, (x, y, rx, ry) in enumerate(((1.98, 1.78, .10, .20), (2.04, 1.74, .09, .24), (1.86, 1.86, .08, .15), (2.12, 1.80, .075, .17))):
        tyre_belt(b, (x, y, zi + .02 + i * .008), (0, 0, b.u(-.08, .08)), rx, ry)
    b.nails([(1.98, 2.0, zi + .012), (1.86, 2.02, zi + .012)], (0, 0, 1), .012)
    # chain hoist on the middle rafters
    hx, hz = -.2 + .45, zB + 1.5
    yb = roofy(hz) - .24
    b.pipe((-2.12, yb, hz), (2.32, yb, hz), .045, 14, 'steel', 0x7a6a58)
    for q in np.linspace(0, 2 * PI, 4)[:-1]:
        a = np.linspace(0, 2 * PI, 17)
        b.add('steel', tube(np.stack([hx + a * 0 + (q - 2) * .012, yb + np.cos(a) * .052, hz + np.sin(a) * .052], 1), .005, 5, caps=False), col=0x5a5048)
    b.add('steel', lathe([[0, 0], [.05, 0], [.085, .02], [.092, .05], [.092, .075], [.085, .105], [.05, .125], [0, .125]], 20), (hx - .0625, yb - .28, hz), rot(0, 0, -PI / 2), col=0x7c3a24)
    b.add('steel', lathe([[.06, 0], [.074, .004], [.074, .016], [.06, .02]], 20), (hx + .065, yb - .28, hz), rot(0, 0, -PI / 2), col=0x5a5048)
    chain(b, (hx, yb - .06, hz), (hx, yb - .19, hz), .05, .006, 0x55504a)
    chain(b, (hx + .02, yb - .36, hz), (hx + .02, 1.42, hz), .038, .0045, 0x4a443e)
    chain(b, (hx + .075, yb - .30, hz + .07), (hx + .085, 1.1, hz + .09), .03, .003, 0x6a6258)
    chain(b, (hx + .075, yb - .30, hz - .07), (hx + .085, 1.1, hz + .09), .03, .003, 0x6a6258)
    hook = curve([(0, .06), (0, .02), (.012, -.01), (.045, -.035), (.05, -.075), (.02, -.10), (-.02, -.095), (-.04, -.065)], 24)
    b.add('steel', tube(np.concatenate([hook, hook[:, :1] * 0], 1), lambda t: .010 + .006 * math.sin(min(1, t * 1.3) * PI), 8), (hx + .02, 1.38, hz), (0, .6, 0), col=0x6a5a4a)


def small(b):
    # rainwater jar outside under the downpipe, one inside by the door, a cracked one
    jar(b, (xL - .62, -.02, zF + .46), 1.0, 0x4e2c1c, None, True)
    jar(b, (xL + .60, FY, zF - .62), .92, 0x5a3420, 0x8a7a68)
    # bamboo bed against the right wall, folded blanket and a flat pillow
    with b.at((xR - .56, FY, 1.55), PI / 2 + .03):
        bamboo_bed(b, 1.75, .82, .42)
        pillow(b, (-.62, .44, 0), (0, PI / 2 + .1, 0), .40, .24, .085, 0x7a6a62)
        folded_cloth(b, (.55, .44, .05), (0, .15, 0), .5, .34, 4, .024, 0x5e4038, 0x7a6a58)
    # rags drying on a line across the corner
    A, B_ = np.array([-4.12, 2.52, -.57]), np.array([-1.95, 2.50, zB + .13])
    b.rope([A, (A * .75 + B_ * .25) - [0, .05, 0], (A + B_) / 2 - [0, .075, 0], (A * .25 + B_ * .75) - [0, .05, 0], B_], .0035, 0x8a7e68, 24)
    yw = math.atan2(-(B_ - A)[2], (B_ - A)[0])
    for i, (t, w, f, k, c) in enumerate(((.26, .34, .40, .26, 0x5a6068), (.44, .30, .24, .36, 0x8a7a60), (.63, .42, .46, .40, 0x6a4a40))):
        hung_cloth(b, A + (B_ - A) * t - [0, .075 * 4 * t * (1 - t), 0], (0, yw, 0), w, f, k, c, i + 1, .65)
    # skid of oil-black sleepers under the engine
    with b.at((-.2, FY, zB + 1.5), .12):
        for x in (-.42, 0, .42):
            b.beam((x, .05, -.36), (x, .05, .36), .10, .10, 'wood', 0x5a4a3c, r=.01)
        for i in range(5):
            b.beam((-.55 + b.u(-.02, .02), .115, -.3 + i * .15), (.55 + b.u(-.02, .02), .115, -.3 + i * .15), .13, .028, 'wood', 0x6a5848, warp=.006)
    # off-cuts of zinc and planks leaning in the back right corner
    for i in range(3):
        b.sheet(8, 1.5 + i * .15, (xR - .35 - i * .05, .02, zB + .62 + i * .05), rot(-.20, .06, .02), col=[0x9a8676, 0xb4aa9c, 0x8a6a54][i], rust=.6, segl=.3, ppw=5)
    # cardboard flattened as a creeper by the bench
    b.add('g:paper', box(1.5, .006, .8, .002, .1, grain='x'), (1.45, FY + .006, 1.15), (0, .25, 0), col=0x8a7050, deform=lambda V: V + np.stack([V[:, 0] * 0, np.abs(noise(V, 2.2, 3)) * .03 * smooth(.2, .7, np.abs(V[:, 0])), V[:, 0] * 0], 1), dirt=1.4)


def build():
    b = Builder(9)
    shell(b)
    stains(b)
    workbench(b)
    shelves(b)
    b.group = 'detail'
    services(b)
    small(b)
    b.group = 'main'
    return b.finish(ground=-.06, far=1.8, rays=18)
