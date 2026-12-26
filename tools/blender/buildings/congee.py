"""Roadside congee (โจ๊ก) shop: steel-post tarpaulin roof, worn floor, steel-topped cooking counter with the
porridge pot, zinc windbreak with a shelf, two tables, drinks stand, washing-up corner, kerb of old tyres.
Origin = middle of the footprint, +Z to the road: the taxi's bay is z 3.6..5.6, the floor z -4.3..1.3.
Anchors are repeated in src/props/congee/index.js."""
from tb import *
from parts import *
from salas import slab

TB, TBD = 0xb8a48c, 0x9c8872
ALU, INOX = 0xc4c0b8, 0xb8b8b4
CZ = -2.05  # counter centre
TOP = .80


def scuff(k=.5, f=9.0, s=1):
    return lambda P, C: C * (1 - k * np.clip(noise(P * [f, f * .4, f], 1.0, s) * 1.6 + .1, 0, 1))[:, None]


def soot(y0, y1, k=.7):
    return lambda P, C: C * (1 - k * smooth(y1, y0, P[:, 1] + noise(P, 9) * .04))[:, None]


def tin(b, p, r=.037, h=.08, col=0xc8c2b4, lid=False, inside=None):
    """Bare tin with rolled seams"""
    pr = [[0, .002], [r - .002, .002], [r, 0], [r + .0015, .003], [r, .006]] + [[r + (.0009 if i % 2 else 0), .02 + i * (h - .04) / 8] for i in range(9)] + [[r, h - .006], [r + .0015, h - .003], [r, h], [r - .002, h - .002]]
    pr += [[r - .003, h - .004], [0, h - .004]] if lid else [[r - .002, .006], [0, .006]]
    b.add('g:inox', lathe(pr, 28), p, b.u(0, 6), col=col, tint=scuff(.45, 30))
    if inside is not None:
        b.add('g:ceramic', lathe([[0, h * .72], [r - .002, h * .70]], 20), p, col=inside, dirt=0)


def tumbler(b, p, r=None, down=False):
    """Pressed metal drinking cup, rolled lip"""
    pr = [[0, .003], [.022, .0028], [.026, .001], [.028, 0], [.0296, .001], [.0304, .004], [.0325, .026], [.0346, .050], [.0357, .066], [.0364, .0672], [.0360, .0688], [.0364, .0704], [.0361, .0716], [.0368, .086], [.0376, .0884], [.0384, .0900], [.0380, .0918], [.0370, .0922], [.0361, .0905], [.0354, .080], [.0338, .050], [.0296, .007], [.026, .0045], [0, .0045]]
    b.add('g:inox', lathe(pr, 48), p, (PI, b.u(0, 6), 0) if down else (r or 0), col=srgb([0xc2beb4, 0xb4b6b8][int(b.u(0, 2))]), tint=scuff(.28, 40), deform=dents(.0006, 34))


def steel_bowl(b, p, r=.12, h=.07, col=INOX, fill=None, lvl=.8):
    pr = [[0, .004], [r * .55, .004], [r * .62, 0], [r * .68, .006], [r * .9, h * .55], [r, h], [r + .006, h + .002], [r + .005, h - .003], [r - .003, h - .004], [r * .88, h * .55], [r * .64, .008], [0, .006]]
    b.add('g:inox', lathe(pr, 36), p, b.u(0, 6), col=col, tint=scuff(.3, 20))
    if fill:
        fill(p[0], p[1] + h * lvl, p[2], r * (.72 + .22 * lvl))


def shreds(b, col, n, L, w, hump=.02, mat='g:flower'):
    """A heap of cut vegetables: thin curved strips"""
    def f(x, y, z, r):
        for i in range(n):
            a, q = b.u(0, 2 * PI), r * math.sqrt(b.u()) * .92
            yy = y - .012 + hump * (1 - (q / r) ** 2) + b.u(0, .008)
            d, t = b.u(0, 2 * PI), b.u(-.35, .35)
            k = L * b.u(.6, 1.2) / 2
            u = np.array([math.cos(d), t, math.sin(d)])
            c = np.array([x + math.cos(a) * q, yy, z + math.sin(a) * q])
            P = np.array([c - u * k, c + [0, L * .10, 0], c + u * k])
            b.add(mat, tube(curve(P, 3), w * b.u(.7, 1.2), 4), col=srgb(col) * b.u(.7, 1.25), ao=.5, dirt=0)
    return f


def rings(b, n):
    """Chopped spring onion"""
    def f(x, y, z, r):
        for i in range(n):
            a, q = b.u(0, 2 * PI), r * math.sqrt(b.u()) * .92
            R = b.u(.0028, .0048)
            pr = [[R * .62, 0], [R, 0], [R, .0035], [R * .62, .0035], [R * .62, 0]]
            c = srgb([0x5c7c34, 0x7d9a4c, 0xb8c48c, 0x46662a][i % 4]) * b.u(.7, 1.1)
            b.add('g:flower', lathe(pr, 6), (x + math.cos(a) * q, y - .01 + .022 * (1 - (q / r) ** 2) + b.u(0, .006), z + math.sin(a) * q), (b.u(-1.3, 1.3), b.u(0, 6), b.u(-1.3, 1.3)), col=c, ao=.5, dirt=0)
    return f


def pot(b, p, r, h, soup=None, lid=False, sooty=True):
    """Beaten aluminium stock pot: rolled rim, riveted loop handles, soot and boiled-over streaks"""
    pr = [[0, .012], [r * .86, .008], [r * .97, .022], [r, .05], [r * 1.003, h * .35], [r, h * .7], [r, h - .02], [r + .010, h - .012], [r + .014, h - .004], [r + .010, h + .002], [r + .001, h - .001], [r - .004, h - .02], [r - .004, h * .5], [r - .006, .03], [0, .024]]
    b.add('g:inox', lathe(pr, 52), p, b.u(0, 6), col=ALU, deform=lambda V: V + noise(V, 11, 2)[:, None] * V * [.010, 0, .010],
          tint=lambda P, C: soot(p[1] - .02, p[1] + h * .55, .8 if sooty else .3)(P, scuff(.35, 14, 4)(P, C)))
    for s in (-1, 1):
        with b.at(p, (0, .35 + PI / 2 * (1 - s), 0)):
            b.add('steel', tube(curve([(r - .002, h * .74, -.055), (r + .035, h * .77, -.05), (r + .046, h * .78, 0), (r + .035, h * .77, .05), (r - .002, h * .74, .055)], 16), .0065, 8), col=0x9a948a)
            for z in (-.055, .055):
                b.add('g:inox', box(.004, .045, .030, .002, 1), (r + .001, h * .74 - .022, z), col=0xb0aca4)
    if soup is not None:
        b.add('g:ceramic', lathe([[0, h * .8], [r - .005, h * .8]], 30), p, col=soup, dirt=0, ao=.4)
    if lid:
        b.add('g:inox', lathe([[0, .052], [.014, .050], [.018, .040], [.010, .034], [.012, .028], [r * .5, .022], [r * .94, .006], [r + .008, 0], [r + .008, -.010], [r + .004, -.010]], 44), (p[0], p[1] + h + .004, p[2]), (.02, b.u(0, 6), .015), col=ALU, double=True, tint=scuff(.35, 12))


def burner(b, p, r=.20):
    b.add('steel', lathe([[r * .55, 0], [r, 0], [r, .012], [r * .9, .02], [r * .6, .03], [r * .55, .03]], 28), p, col=0x4a443e)
    for i in range(4):
        with b.at(p, (0, i * PI / 2 + .4, 0)):
            b.add('steel', box(.10, .012, .010, .002), (r * .78, .085, 0), col=0x3a3632)
            b.beam((r * .95, .01, 0), (r * .92, .09, 0), .010, .010, 'steel', 0x3a3632, warp=0)
    b.add('steel', lathe([[0, .02], [.05, .02], [.055, .04], [.045, .055], [0, .055]], 20), p, col=0x6a5a48)


def ladle(b, p, r, L=.34, bowl=.042):
    """Hook-ended kitchen ladle, handle up"""
    with b.at(p, r):
        b.add('g:inox', lathe([[0, -.024], [bowl * .55, -.020], [bowl * .88, -.008], [bowl, .004], [bowl + .002, .005], [bowl - .001, .006], [bowl * .84, -.006], [bowl * .5, -.017], [0, -.021]], 22), col=INOX, double=True)
        b.add('steel', tube(curve([(bowl * .9, .0, 0), (bowl + .012, .03, 0), (bowl + .016, L * .5, 0), (bowl + .014, L * .93, 0), (bowl - .004, L, 0), (bowl - .018, L * .96, 0)], 22), .0032, 6, flat=1.5), col=0xb4b0a8)


def counter(b):
    """Cooking counter: old teak frame, painted boards, stainless top with a rolled front edge"""
    W, D = 2.5, .74
    with b.at((-.15, .02, CZ)):
        for x in (-1.2, -.02, 1.2):
            for z in (-.31, .31):
                b.beam((x, 0, z), (x, TOP - .05, z), .06, .06, 'wood', TBD, warp=.002)
        for z in (-.31, .31):
            b.beam((-1.22, TOP - .07, z), (1.22, TOP - .07, z), .04, .07, 'wood', TB)
        for x in (-1.2, -.02, 1.2):
            b.beam((x, .22, -.31), (x, .22, .31), .04, .05, 'wood', TBD)
        for i in range(5):  # slatted lower shelf
            b.beam((-1.22, .26, -.27 + i * .135), (1.22, .26 + b.u(-.004, .004), -.27 + i * .135), .11, .018, 'wood', TB, vary=.2)
        x, i = -1.215, 0
        while x < 1.18:  # front boards, uneven widths, one replaced
            w = [.17, .15, .19, .16, .14][i % 5]
            if not .10 < x < .30:
                b.beam((x + w / 2, .20 + b.u(0, .02), .345), (x + w / 2, TOP - .035, .345), w - .006, .016, 'paintwood' if i % 6 else 'wood', [0x8c9aa2, 0x7c8c96, 0x94a0a4][i % 3] if i % 6 else TBD, up=(0, 0, 1), warp=.003, vary=.18)
            x += w
            i += 1
        t = [(-D / 2 - .02, -.03), (-D / 2 - .026, .0), (-D / 2 - .02, .012), (0, .010), (D / 2 + .02, .012), (D / 2 + .032, .004), (D / 2 + .034, -.03), (D / 2 + .028, -.032), (D / 2 + .024, .0), (0, .004), (-D / 2 - .014, .002)]
        b.add('g:inox', sweep([(-q[0], q[1]) for q in t], np.stack([np.linspace(-W / 2, W / 2, 26), np.full(26, TOP - .012), np.zeros(26)], 1)), col=INOX,
              deform=lambda V: V + noise(V, 2.2, 5)[:, None] * [0, .006, 0], tint=scuff(.55, 7, 3))
        b.leak('drip', .35, .5, (-.75, TOP - .04, .356), 0, 0x4a3828)
        b.leak('run_a', .5, .55, (.55, TOP - .04, .356), 0, 0x4a3828)


def noodle_table(b, x, z, r, col, W=.95, D=.62, H=.70):
    """Folding table: chipped laminate with an aluminium edge on bent-tube legs"""
    with b.at((x, .02, z), r):
        for i in range(5):  # five old boards, no two the same
            b.beam((-W / 2, H - .011, (i - 2) * D / 5), (W / 2, H - .011 + b.u(-.001, .001), (i - 2) * D / 5), D / 5 - .003, .020, 'paintwood' if (i + int(x > 0)) % 3 else 'wood', col, warp=.0006, vary=.16)
        for s in (-1, 1):
            b.beam((-W / 2, H - .011, s * (D / 2 + .002)), (W / 2, H - .011, s * (D / 2 + .002)), .004, .026, 'steel', 0xa8a49c, warp=0)
            b.beam((s * (W / 2 + .002), H - .011, -D / 2), (s * (W / 2 + .002), H - .011, D / 2), .004, .026, 'steel', 0xa8a49c, warp=0)
            xx = s * (W / 2 - .10)
            L = curve([(xx, H - .03, -D / 2 + .05), (xx, .30, -D / 2 + .045), (xx + s * .02, .015, -D / 2 + .035), (xx + s * .024, .012, 0), (xx + s * .02, .015, D / 2 - .035), (xx, .30, D / 2 - .045), (xx, H - .03, D / 2 - .05)], 40)
            b.add('steel', tube(L, .0115, 10), col=0x7e7a74)
            b.pipe((xx, H * .55, -D / 2 + .046), (xx, H * .55, D / 2 - .046), .007, 6, 'steel', 0x7e7a74)
            b.pipe((xx, H * .55, 0), (s * .10, H - .03, 0), .006, 6, 'steel', 0x7e7a74)


def caddy(b, p, r=0):
    """Four glass jars in a wire tray: sugar, chilli flakes, chilli vinegar, white pepper"""
    with b.at(p, r):
        b.add('g:inox', box(.158, .004, .158, .002, .2), (0, .002, 0), col=INOX)
        for s in (-1, 1):
            b.wire([(s * .08, .035, -.08), (s * .08, .035, .08)], .0016, 5, col=0xa8a49c, mat='steel')
            b.wire([(-.08, .035, s * .08), (.08, .035, s * .08)], .0016, 5, col=0xa8a49c, mat='steel')
        b.add('steel', tube(curve([(0, .004, 0), (0, .10, 0), (.012, .135, 0), (0, .155, 0), (-.012, .135, 0), (0, .118, 0)], 24), .002, 6), col=0xa8a49c)
        for x, z in ((-.04, -.04), (.04, -.04), (-.04, .04), (.04, .04)):  # (their contents: src/props/congee/index.js)
            b.add('g:glass', lathe([[0, .001], [.028, .0008], [.0322, .003], [.0335, .008], [.0338, .032], [.0335, .054], [.0322, .061], [.0305, .066], [.0302, .069], [.0314, .0705], [.0312, .073]], 40), (x, .003, z), col=0xb8c0bc)
            b.add('g:inox', lathe([[0, .013], [.008, .012], [.009, .006], [.034, .003], [.036, -.001], [.036, -.006]], 24), (x, .078, z), b.u(0, 6), col=INOX)


def sauce(b, p, col=0x140a06, cap=0x7a1c14, s=1.0):
    """Refilled sauce bottle: thick clear glass, the sauce standing in it, a squeeze cap"""
    w = b.u(.082, .112)
    b.add('g:liquid', lathe([[0, .007], [.026, .007], [.0292, .011], [.0298, .020], [.0298, w - .001], [.0302, w + .0008], [.0285, w], [0, w]], 36), p, None, s, col=col, dirt=0, ao=.2)
    pr = [[0, .003], [.024, .0025], [.028, .0008], [.0306, 0], [.0326, .0022], [.0332, .007], [.0332, .118], [.0322, .131], [.0292, .145], [.0240, .158], [.0186, .169], [.0150, .180], [.0134, .192], [.0131, .206], [.0148, .208], [.0150, .213], [.0138, .215]]
    b.add('g:glass', lathe(pr, 44), p, b.u(0, 6), s, col=0xb4bcb0, dirt=.25)
    b.add('g:plastic', lathe([[.0158, -.004], [.0168, -.003], [.0172, .001], [.0168, .014], [.0150, .018], [.0098, .023], [.0066, .031], [.0046, .046], [.0040, .050], [.0026, .051], [0, .0505]], 28), (p[0], p[1] + .206 * s, p[2]), None, s, col=cap)


def kettle(b, p, r=0, s=1.0):
    """Dented aluminium kettle, swan-neck spout, arched handle"""
    with b.at(p, r, s):
        b.add('g:inox', lathe([[0, .006], [.085, .002], [.105, .014], [.112, .05], [.106, .10], [.082, .145], [.058, .160], [.060, .166], [.056, .170], [.030, .182], [.012, .186], [.010, .196], [.014, .206], [.008, .214], [0, .215]], 40), col=ALU, tint=lambda P, C: soot(p[1] - .02, p[1] + .08, .75)(P, scuff(.4, 16)(P, C)), deform=lambda V: V + noise(V, 14)[:, None] * V * [.03, 0, .03])
        P = curve([(.095, .055, 0), (.135, .080, 0), (.150, .125, 0), (.178, .165, 0)], 14)
        b.add('g:inox', tube(P, np.linspace(.019, .009, 15), 12), col=ALU)
        b.add('steel', tube(curve([(-.066, .150, 0), (-.085, .215, 0), (-.045, .275, 0), (.045, .275, 0), (.085, .215, 0), (.066, .150, 0)], 26), .0045, 8), col=0x8a847a)


def cooler(b, p, r=0):
    """Round plastic water cooler (กระติก) with a tap and a rope handle"""
    with b.at(p, r):
        pr = [[0, 0], [.165, 0], [.172, .008], [.174, .05], [.168, .056], [.178, .30], [.186, .305], [.188, .33], [.182, .335], [.0, .335]]
        b.add('g:plastic', lathe(pr, 44), col=0x8c3424, tint=scuff(.3, 5))
        b.add('g:plastic', lathe([[.186, 0], [.188, .012], [.184, .03], [.14, .045], [.05, .050], [.045, .062], [.02, .066], [0, .066]], 44), (0, .334, 0), col=0xc8c0ae, tint=scuff(.35, 6))
        b.add('g:plastic', lathe([[0, 0], [.016, 0], [.017, .022], [.010, .026], [.009, .045], [0, .045]], 14), (0, .06, .170), rot(PI / 2, 0, 0), col=0xc8c0ae)
        b.rope([(-.185, .30, 0), (-.20, .40, 0), (-.08, .47, 0), (.08, .47, 0), (.20, .40, 0), (.185, .30, 0)], .006, 0x9a8a70, 30)


def roof(b):
    """Weathered woven tarpaulin on a rusty pipe frame, tied with rope, rainwater belly at the back"""
    X, Z0, Z1, H0, H1 = 3.0, -4.05, 1.45, 2.18, 2.62
    for sx in (-1, 1):
        for z, h in ((Z0, H0), (Z1, H1)):
            b.pipe((sx * X, -.1, z), (sx * X * .995, h, z), .024, 12, 'steel', 0x8a6a54)
            # foot cast in a cement-filled paint tin
            b.add('zinc', lathe([[0, 0], [.125, 0], [.128, .01], [.127, .22], [.131, .232], [.124, .234], [.120, .215], [0, .22]], 26), (sx * X, .015, z), b.u(0, 6), col=0x8c8478, tint=scuff(.6, 8))
        b.pipe((sx * X, H0, Z0 - .2), (sx * X, H1, Z1 + .25), .021, 10, 'steel', 0x7c6250)
    for z in (Z0, -1.3, Z1):
        h = H0 + (H1 - H0) * (z - Z0) / (Z1 - Z0)
        b.pipe((-X - .15, h + .02, z), (X + .15, h + .02, z), .021, 10, 'steel', 0x7c6250, sag=.02)
    us, vs = np.linspace(-1, 1, 61), np.linspace(0, 1, 45)

    def tp(U, V):
        x, z = U * (X + .22), Z0 - .28 + V * (Z1 - Z0 + .62)
        y = H0 + (H1 - H0) * (z - Z0) / (Z1 - Z0) + .045
        bay = np.where(z < -1.3, (z - Z0) / (-1.3 - Z0), (z + 1.3) / (Z1 + 1.3))
        y -= np.clip(np.sin(np.clip(bay, 0, 1) * PI), 0, 1) * np.where(z < -1.3, .17, .09) * (1 - np.abs(U) ** 3) * (1 + .35 * noise(np.stack([x * .8, z * 0, x * 0], 1)))
        y -= smooth(.955, 1, V) * (.17 + .05 * np.sin(U * 19 + 1)) + smooth(.05, 0, V) * .15 + smooth(.965, 1, np.abs(U)) * (.13 + .03 * np.sin(V * 23))
        y += noise(np.stack([x * 4, z * 1.4, x * 0], 1)) * .018 + noise(np.stack([x * 11, z * 11, x * 0], 1)) * .005
        # creases fan out from the ties
        for s in np.linspace(-1, 1, 7):
            y += np.exp(-((U - s) / .035) ** 2) * smooth(.75, 1, V) * .035
        return np.stack([x, y, z], 1)

    def tc(P):
        n = fbm(P, .9, 4)
        band = (np.floor((P[:, 0] + 9) / .62) % 2)[:, None]
        c = srgb(0x5b7288) * band + srgb(0x9a9686) * (1 - band)
        belly = np.exp(-((P[:, 2] + 2.7) / .7) ** 2)
        return c * np.clip(.80 + n * .9 - .30 * belly, .25, 1.4)[:, None] * np.stack([1 + belly * .15, np.ones(len(P)), 1 - belly * .15], 1)
    V, F, UV = surf(us, vs, tp, lambda U, W: np.stack([U * 3.0, W * 2.9], 1))
    b.add('g:cloth_static', (V, F[:, ::-1], UV[:, ::-1]), col=tc, double=True, ao=.6)
    for s in np.linspace(-1, 1, 7):
        x = s * X
        b.rope([(x, H1 + .06, Z1 + .02), (x + .02, H1 - .03, Z1 + .05), (x - .01, H1 - .02, Z1 - .04), (x + .01, H1 + .05, Z1 - .01), (x + .03, H1 - .14, Z1 + .03)], .0045, 0x8a7a60, 18)
    # guy ropes down to stakes behind
    for sx in (-1, 1):
        b.rope([(sx * X, H0, Z0 - .1), (sx * (X + .25), 1.1, Z0 - .5), (sx * (X + .42), .06, Z0 - .95)], .005, 0x7a6a54, 16)


def back(b):
    """Zinc windbreak on timber, long shelf with crockery, hooks with ladles and carrier bags"""
    z = -3.98
    for i in range(8):
        b.sheet(10, 1.72, (-2.62 + i * .70, .05, z - .03 + (i % 2) * .012), rot(-.02, 0, b.u(-.015, .015)), col=[0xa49a8c, 0x9c8672, 0xb0a698, 0x8a6a54, 0xaca294, 0x94806c, 0xb4aa9c, 0x9a7a64][i], rust=.4 + .35 * b.u(), segl=.25, ppw=5, bend=.03, ragged=.04, dents=.05)
    for x in (-2.95, -1.4, .15, 1.7, 2.9):
        b.beam((x, -.1, z - .08), (x, 1.82, z - .08), .05, .07, 'wood', TBD, warp=.008)
    for y in (.4, 1.55):
        b.beam((-3.0, y, z + .03), (3.0, y, z + .03), .03, .06, 'wood', TB, sag=.008)
    b.beam((-1.6, 1.12, z + .17), (1.6, 1.12, z + .17), .24, .022, 'wood', TB, sag=.012)
    for x in (-1.45, 0, 1.45):
        bracket(b, (x, 1.10, z + .05), 0, .20, .18, 0x5a5048)
    for i in range(3):
        ladle(b, (-.95 + i * .16, 1.55 - .36, z + .10), (b.u(-.1, .1), .4 + b.u(-.4, .4), b.u(-.06, .06)), .34, [.042, .036, .05][i])
    # a strainer and a bunch of carrier bags on nails
    with b.at((.55, 1.28, z + .10), (0, .2, .05)):
        b.add('zinc', lathe([[0, -.05], [.05, -.04], [.075, -.01], [.080, 0], [.077, .002], [.07, -.008], [.046, -.035], [0, -.045]], 26), rot(0, 0, 0) @ np.array([0, 0, 0.0]), rot(PI / 2, 0, 0), col=INOX, double=True)
        b.pipe((0, .075, 0), (0, .25, 0), .006, 6, 'wood', TB)
    for i in range(4):
        def bag(U, V, i=i):
            w = .03 + .11 * V ** .6
            return np.stack([U * w + .02 * np.sin(V * 5 + i), -.34 * V, (.012 + .035 * V) * np.cos(U * 2.4 + i) + noise(np.stack([U * 3, V * 5, U * 0 + i * 3], 1)) * .018], 1)
        b.add('g:plastic', surf(np.linspace(-1, 1, 13), np.linspace(0, 1, 12), bag), (1.05 + i * .045, 1.52, z + .08 + i * .012), b.u(-.3, .3), col=[0xc8c4bc, 0xb8a49c, 0xccc8c0, 0xb0b0b0][i], double=True, ao=.5)


def washing(b):
    """Two rinse tubs' stand, wet floor drain and a hose (the tubs are scans, added in the game)"""
    b.wire([(-2.9, .75, -3.7), (-2.88, .2, -3.55), (-2.7, .04, -3.2), (-2.25, .035, -3.45), (-2.05, .035, -3.1), (-2.45, .035, -2.85), (-2.5, .30, -2.75), (-2.42, .33, -2.7)], .009, 8, 60, 0x4a6a80, 'g:plastic')
    b.pipe((-2.9, -.05, -3.72), (-2.9, .82, -3.72), .012, 8, 'steel', 0x8a8278)
    b.add('steel', lathe([[0, 0], [.012, 0], [.013, .03], [.02, .034], [.02, .04], [0, .042]], 12), (-2.9, .82, -3.72), col=0xa08850)
    for (x, z, r) in ((-2.35, -2.72, .31),):
        b.add('zinc', lathe([[0, .23], [.02, .23], [.02, .0], [.03, 0], [.03, .24], [0, .245]], 10), (x, .02, z), col=0x8a8478)


def kerb(b):
    """Half-buried tyres, whitewashed long ago: where the bay ends and the feet begin"""
    for i, x in enumerate((-3.3, -2.35, 2.35, 3.3)):
        a = np.linspace(0, PI, 25)
        R, r = .27, .085
        P = np.stack([np.cos(a) * R, np.sin(a) * R - .02, a * 0], 1)
        prof = [(math.cos(q) * r * (1 if abs(math.cos(q)) < .8 else .92), math.sin(q) * r * .82) for q in np.linspace(0, 2 * PI, 15)[:-1]]
        b.add('g:rubber', sweep(prof, P, up=(0, 0, 1), caps=False), (x, 0, 2.32 + b.u(-.04, .04)), b.u(-.12, .12),
              col=lambda W: srgb(0x9c978c) * smooth(-.1, .5, fbm(W, 6, 3 + i))[:, None] * .8 + srgb(0x2a2826))


def small_things(b):
    b.group = 'detail'
    y = TOP + .022
    zc = CZ + .02
    # ---- cooking: congee pot (its porridge is the game's own surface), broth pot, tubs, board
    burner(b, (-.98, y - .02, zc), .19)
    pot(b, (-.98, y + .075, zc), .235, .33)
    burner(b, (-.42, y - .02, zc - .02), .15)
    pot(b, (-.42, y + .075, zc - .02), .165, .22, 0x5a3a1c, lid=True)
    # paddle across the pot
    with b.at((-1.06, y + .415, zc + .05), (0, .5, .10)):
        b.beam((-.30, 0, 0), (.36, .02, 0), .024, .014, 'wood', TBD, warp=.002)
        b.beam((-.42, -.004, 0), (-.29, 0, 0), .075, .010, 'wood', TBD, warp=.002)
    for i, (f, h) in enumerate(((shreds(b, 0xd2b878, 110, .030, .0009), .055), (rings(b, 120), .055), (None, .06))):
        steel_bowl(b, (.02 + i * .235, y, CZ + .20 - (i % 2) * .02), .105, h, fill=f, lvl=.85)
    steel_bowl(b, (.16, y, CZ - .13), .15, .075)
    tin(b, (.86, y, CZ + .22), .040, .085, inside=0xe6d8b4)
    tin(b, (.95, y, CZ + .14), .040, .085, lid=True)
    # coffee: kettle, cloth filter in its enamel jug, powder jar, glasses upside down on a tray
    kettle(b, (.72, y, CZ - .15), 2.6)
    b.add('g:glaze', lathe([[0, .002], [.05, .002], [.055, .008], [.060, .14], [.064, .146], [.060, .148], [.056, .14], [.05, .01], [0, .008]], 32), (.93, y, CZ - .12), col=0xb8b4a4)
    b.add('g:cloth_static', lathe([[.064, .152], [.060, .158], [.052, .14], [.04, .03], [.02, .012], [0, .010]], 26), (.93, y, CZ - .12), col=0x3a2010, double=True)
    b.add('steel', tube(curve([(.055, .152, 0), (.12, .16, 0), (.17, .165, 0)], 8), .004, 6), (.93, y, CZ - .12), .8, col=0x8a847a)
    b.add('g:glass', lathe([[0, 0], [.040, 0], [.043, .01], [.043, .10], [.034, .118], [.036, .125]], 26), (1.05, y, CZ - .02), col=0xb8c0bc)
    b.add('g:ash', lathe([[0, .004], [.039, .004], [.040, .07], [0, .076]], 22), (1.05, y, CZ - .02), col=0x1c0e06, dirt=0)
    b.add('g:inox', lathe([[0, .014], [.030, .012], [.040, .010], [.040, -.006]], 24), (1.05, y + .122, CZ - .02), col=INOX)
    # ---- shelf at the back
    s = -3.98 + .17
    for i in range(4):
        jx = -.62 + i * .13
        b.add('g:glass', lathe([[0, 0], [.044, 0], [.047, .01], [.047, .12], [.036, .14], [.038, .15]], 24), (jx, 1.142, s), col=0xb8c0bc)
        b.add('g:ash', lathe([[0, .004], [.043, .004], [.043, .05 + .02 * (i % 3)], [0, .055 + .02 * (i % 3)]], 18), (jx, 1.142, s), col=[0x8a5a2c, 0xcabfa4, 0x5a1c10, 0x3a2a1c][i], dirt=0)
        b.add('g:inox', lathe([[0, .014], [.030, .012], [.042, .010], [.042, -.006]], 22), (jx, 1.290, s), col=0xb8a888)
    for i, (x, c, k) in enumerate(((.02, 0x120804, 0x7a1c14), (.10, 0x3a1c08, 0xb8a060), (.19, 0x120804, 0x20303c), (1.1, 0x5a2c10, 0x7a1c14))):
        sauce(b, (x, 1.142, s + b.u(-.03, .03)), c, k)
    tin(b, (1.24, 1.142, s), .05, .13, 0xb0a48c, True)
    tin(b, (1.36, 1.142, s + .02), .05, .13, 0xa89c88, True)
    # ---- tables
    ty = .02 + .70
    caddy(b, (-1.42, ty, -.10), .2)
    sauce(b, (-1.26, ty, -.20))
    b.add('g:inox', lathe([[0, .003], [.031, .0025], [.0345, 0], [.0362, .003], [.0368, .012], [.0382, .092], [.0376, .0936], [.0384, .0952], [.0386, .107], [.0398, .1095], [.0396, .1118], [.0382, .1120], [.0372, .110], [.0352, .012], [0, .006]], 52), (-.70, ty, -.16), col=INOX, tint=scuff(.25, 30), deform=dents(.0007, 30))
    caddy(b, (1.62, ty, -.42), -.3)
    sauce(b, (1.78, ty, -.36), 0x3a1c08, 0xb8a060)
    # ---- drinks stand: cooler on a crate, water jug and cups on a tray at the counter end
    cooler(b, (2.35, .32, CZ - .80), .25)
    # water jug on the player's table and three cups
    jug(b, (-.86, ty, -.17), -.7)
    tumbler(b, (-.98, ty + .093, -.24), down=True)
    tumbler(b, (-1.07, ty + .093, -.21), down=True)
    # power cord: from the post along the beam to the lamp, then down to the fan
    b.wire([(-3.0, 2.30, 1.40), (-2.9, 2.40, -1.28), (-1.5, 2.36, -1.31), (-.8, 2.42, -.4), (-.42, 2.46, .12), (-.42, 1.99, .12)], .0045, 5, 36)
    b.wire([(-.42, 2.46, .12), (.4, 2.38, -1.31), (2.4, 2.30, -1.36), (2.97, 2.1, -3.9), (2.93, 1.3, -3.88)], .0045, 5, 36)
    # the lamp's enamel shade
    b.add('steel', lathe([[.022, .075], [.026, .070], [.030, .055], [.060, .040], [.120, .012], [.150, -.012], [.155, -.016], [.152, -.019], [.118, .006], [.058, .034], [.026, .048]], 40), (-.42, 1.94, .12), (.05, 0, -.04), col=0x5c6468, double=True)
    # scraps on the floor, a mat under the sleeper's chair
    b.add('g:cloth_static', surf(np.linspace(-1, 1, 14), np.linspace(-1, 1, 10), lambda U, V: np.stack([U * .46, .008 + np.maximum(0, noise(np.stack([U * 2, V * 2, U * 0], 1))) * .014, V * .34], 1)), (1.62, .022, -1.15), .12, col=0x6a4a40, double=True, vary=.1)
    b.group = 'main'


def dents(k=.0007, f=26):
    """Knocks and hand-worn waves in thin sheet metal"""
    return lambda V: V + noise(V, f, 7)[:, None] * k * V / np.maximum(np.linalg.norm(V, axis=1, keepdims=True), .02)


def jug(b, p, r=0):
    """Two-litre stainless water jug: spun body, a spout pulled out of the lip, a hollow strap handle"""
    def spout(V):
        V = dents(.0011, 21)(V)
        g = np.exp(-(np.arctan2(V[:, 2], V[:, 0]) / .40) ** 2) * smooth(.146, .201, V[:, 1])
        return V + np.stack([g * .027, g * .009, V[:, 2] * g * -.16], 1)
    with b.at(p, r):
        b.add('g:inox', lathe([[0, .006], [.044, .005], [.050, .0015], [.056, 0], [.0595, .002], [.0615, .008], [.0628, .020], [.0640, .050], [.0641, .072], [.0633, .0735], [.0641, .075], [.0636, .100], [.0614, .126], [.0572, .148], [.0530, .163], [.0512, .174],
                               [.0514, .185], [.0534, .195], [.0552, .1995], [.0560, .2008], [.0552, .2022], [.0538, .2012], [.0520, .195], [.0500, .185], [.0498, .174], [.0516, .163], [.0558, .148], [.0600, .126], [.0622, .100], [.0626, .050], [.0600, .010], [0, .008]], 72), col=INOX, tint=scuff(.22, 30), deform=spout)
        b.add('g:liquid', lathe([[0, .118], [.0610, .118]], 40), col=0x10161a, dirt=0, ao=.3)
        P = curve([(-.049, .186, 0), (-.066, .194, 0), (-.088, .186, 0), (-.099, .158, 0), (-.098, .118, 0), (-.086, .080, 0), (-.068, .062, 0), (-.061, .060, 0)], 34)
        b.add('g:inox', tube(P, .0048, 14, flat=2.3), col=INOX, tint=scuff(.2, 40))
        for y, x in ((.186, -.0525), (.061, -.0632)):
            b.add('g:inox', box(.0022, .026, .024, .001, 1), (x, y - .013, 0), col=INOX)


def build(n='congee'):
    b = Builder(83)
    slab(b, 6.5, 5.6, .02, .16, seed=8, cz=-1.5, col=0xa49a8a)
    crack(b, (-2.9, .8), (.2, -.9), .010, 26, .18, .026)
    crack(b, (1.1, 1.2), (3.0, -.5), .008, 18, .14, .026)
    roof(b)
    back(b)
    counter(b)
    noodle_table(b, -1.05, -.05, .06, 0x85745e)
    noodle_table(b, 1.75, -.30, -.10, 0x707c80)
    washing(b)
    kerb(b)
    small_things(b)
    return b.finish(near=.12, far=1.1, rays=16, ground=-.02)
