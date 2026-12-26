"""Spirit houses. spirit_thai: cast-cement ศาลพระภูมิ on a post, limewash gone grey, gilding worn to the
red lacquer (deck 1.55, front edge +.51). spirit_twin: two teak houses on one platform (deck 1.01).
spirit_chinese keeps its old key but is a low teak ศาลเจ้าที่ on a block plinth (deck .32), no Chinese look."""
from tb import *
from parts import *
from thai import *

WHITE = 0xcfc8b8


def mould_dirt(P, C, y0=0.0, k=.8):
    """black algae running down from every ledge of old limewash, thickest low down and under the roof"""
    n = noise(P * [9, 1.2, 9], 1.0, 3) + .6 * noise(P * [22, 2.5, 22], 1.0, 8)
    g = np.clip(n * 1.6 + .10, 0, 1) * k
    low = (1 - smooth(y0, y0 + .5, P[:, 1] + n * .1)) * .55
    return C * (1 - np.clip(g * .6 + low, 0, .85))[:, None] * np.stack([1 - g * .02, 1 - g * .02, 1 - g * .08], 1)


def spirit_thai():
    b = Builder(21)
    DK = 1.55
    # ---- footing: broken poured block, old floor tiles laid round it
    b.add('conc', box(.86, .10, .86, .015, .08), (0, -.04, 0), (0, .02, 0), col=0xb0a696, deform=lambda V: V + noise(V, 5, 2)[:, None] * [.02, .012, .02], dirt=1.3)
    mould(b, 'moss', redent(.24, .24, .05), sc(BASE, .16, .22), (0, .055, 0), col=WHITE, seg=.06, tint=mould_dirt)
    # ---- post: tapered, redented, plaster lost on one corner
    P0 = redent(.105, .105, .028)
    ys = np.linspace(0, 1, 9)
    mould(b, 'moss', P0, [(.012 - .02 * t, t * .98) for t in ys], (0, .27, 0), col=WHITE, seg=.05, cap=False, tint=mould_dirt, deform=lambda V: V + noise(V, 6, 1)[:, None] * [.003, 0, .003])
    b.add('conc', plate(curve(np.array([(-.03, 0), (.03, .02), (.035, .10), (.01, .19), (-.02, .16), (-.035, .07)]), 18, True).tolist(), .006, .002), (.03, .62, .1035), (0, 0, .1), col=0x8a8276)
    for y in (.30, .92):
        mould(b, 'gilt', P0, sc([(0, 0), (.02, .1), (.02, .3), (.012, .4), (.022, .6), (.022, .85), (0, 1)], 1, .05), (0, y, 0), seg=.05)
    petals(b, redent(.10, .10, .02), .33, .10, .052, .03)
    # ---- lotus capital swelling into the deck
    mould(b, 'moss', redent(.11, .11, .028), sc([(0, 0), (.03, .10), (.02, .16), (.05, .3), (.13, .55), (.24, .8), (.30, .95), (.30, 1)], 1, .24), (0, 1.235, 0), col=WHITE, seg=.08, tint=lambda P, C: mould_dirt(P, C, 1.0, .9))
    petals(b, redent(.15, .15, .04), 1.27, .12, .07, .07)
    petals(b, redent(.23, .23, .05), 1.345, .10, .085, .07)
    # ---- deck: slab with a cornice, redented corners
    D0 = redent(.45, .45, .06)
    mould(b, 'moss', D0, sc(CORN, .20, .085), (0, 1.455, 0), col=WHITE, seg=.07, tint=lambda P, C: mould_dirt(P, C, 1.2, .9))
    b.add('floor', surf(np.linspace(-.5, .5, 9), np.linspace(-.5, .5, 9), lambda U, W: np.stack([U, U * 0 + .001, -W], 1)), (0, DK - .010, 0), col=0xb0a494, uvs=2)
    mould(b, 'gilt', D0, sc([(0, 0), (.02, .15), (.02, .5), (.03, .7), (.03, 1), (0, 1)], .6, .030), (0, 1.532 - .012, 0), seg=.1, cap=False) if False else None
    chips_line = [(x, 1.508, .502) for x in np.linspace(-.44, .44, 34)]
    chips(b, chips_line, .0085, 1)
    # balustrade: turned balusters, lotus posts, gap in front
    R = .455
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.add('moss', box(.042, .115, .042, .004), (sx * R, DK - .01, sz * R), col=WHITE, tint=lambda P, C: mould_dirt(P, C, 1.4))
            lotus_bud(b, (sx * R, DK + .10, sz * R), .065, .023)
        b.add('moss', box(.036, .10, .036, .004), (sx * .19, DK - .01, R), col=WHITE)
        lotus_bud(b, (sx * .19, DK + .088, R), .05, .019)

    def rail(a, c):
        a, c = np.array(a, float), np.array(c, float)
        n = int(np.linalg.norm(c - a) / .052)
        b.add('moss', sweep([(-.013, 0), (.013, 0), (.016, .008), (.012, .018), (-.012, .018), (-.016, .008)], [a + [0, .078, 0], (a + c) / 2 + [0, .077, 0], c + [0, .078, 0]]), col=WHITE, tint=lambda P, C: mould_dirt(P, C, 1.4))
        for i in range(1, n):
            if b.u() < .05:
                continue
            baluster(b, a + (c - a) * i / n, .080, .0135, 'moss', WHITE, 6)
    y = DK - .005
    rail((-R, y, -R), (-R, y, R))
    rail((R, y, -R), (R, y, R))
    rail((-R, y, -R), (R, y, -R))
    rail((-R, y, R), (-.19, y, R))
    rail((.19, y, R), (R, y, R))
    # ---- the house: stepped base, redented body, porch
    bz = -.10
    with b.at((0, DK - .01, bz)):
        HB_ = redent(.235, .22, .03)
        mould(b, 'moss', HB_, sc(BASE, .15, .115), (0, 0, 0), col=WHITE, seg=.05, tint=lambda P, C: mould_dirt(P, C, 1.45))
        mould(b, 'gilt', redent(.245, .23, .03), [(0, 0), (.012, .004), (.012, .012), (0, .016)], (0, .050, 0), seg=.2)
        petals(b, redent(.243, .228, .03), .113, .040, .034, .012)
        # body: walls with a door opening in front
        b0 = .112
        hh = .36
        wx, wz = .205, .19
        for sd in (-1, 1):
            b.add('wall', box(.012, hh, wz * 2, .003, (.1, .06, .06)), (sd * wx, b0, 0), col=0xcfc0a4, tint=lambda P, C: mould_dirt(P, C, 1.5, .7))
            b.add('wall', box(wx - .062, hh, .012, .003, (.05, .06, .1)), (sd * (wx + .062) / 2, b0, wz), col=0xcfc0a4, tint=lambda P, C: mould_dirt(P, C, 1.5, .7))
        b.add('wall', box(wx * 2, hh, .012, .003, (.06, .06, .1)), (0, b0, -wz), col=0xcfc0a4, tint=lambda P, C: mould_dirt(P, C, 1.5, .7))
        b.add('wall', box(.13, .06, .012, .003), (0, b0 + hh - .06, wz), col=0xcfc0a4)
        b.add('g:lacquer', box(wx * 2 - .02, .006, wz * 2 - .02, .001), (0, b0, 0), col=0x7a2418)
        # corner pilasters with mirror glass, lotus caps
        for sx in (-1, 1):
            for sz in (-1, 1):
                q = redent(.024, .024, .007)
                mould(b, 'gilt', q, [(.006, 0), (.006, .02), (0, .028), (0, hh - .05), (.004, hh - .04), (.012, hh - .02), (.012, hh)], (sx * (wx + .004), b0, sz * (wz + .004)), seg=.2)
                if sz > 0:
                    chips(b, [(sx * (wx + .004), b0 + .05 + i * .021, sz * (wz + .004) + .0245) for i in range(12)], .0075, 1)
            # small windows with a pointed frame
            ornament(b, [(-.3, 0), (-.3, .62), (-.2, .74), (0, 1), (.2, .74), (.3, .62), (.3, 0)], .19, (sx * (wx + .008), b0 + .09, 0), (0, sx * PI / 2, 0), 'gilt', th=.05, n=20)
            b.add('g:dark', box(.05, .10, .004, .001), (sx * (wx + .0145), b0 + .102, 0), (0, PI / 2, 0), col=0x100a08)
            for i in range(3):
                b.add('gilt', box(.004, .10, .004, .001), (sx * (wx + .018), b0 + .102, (i - 1) * .015))
        # doorway: gilt posts, flaming arch
        for sx in (-1, 1):
            mould(b, 'gilt', redent(.012, .010, .003), [(.004, 0), (.004, .02), (0, .026), (0, .235), (.006, .25), (.006, .262)], (sx * .067, b0, wz + .014), seg=.2)
            b.add('g:lacquer', box(.052, .215, .006, .002), (sx * .088, b0 + .004, wz + .030), (0, sx * -1.05, 0), col=0x8a2a1c)
        ornament(b, FLAME, .135, (0, b0 + .246, wz + .016), None, 'gilt', th=.10, n=34)
        ornament(b, FLAME, .09, (0, b0 + .252, wz + .024), None, 'gilt', th=.12, n=34)
        chips(b, [(x, b0 + .256, wz + .031) for x in np.linspace(-.06, .06, 8)], .006, 1)
        # cornice
        mould(b, 'gilt', redent(wx + .012, wz + .012, .012), sc(CORN, .14, .055), (0, b0 + hh - .02, 0), seg=.08)
        petals(b, redent(wx + .03, wz + .03, .012), b0 + hh + .028, .03, .03, .014, up=False)
        # ---- roof: skirt (ปีกนก), two telescoped tiers, chofa / bai raka / hang hong
        ry = b0 + hh + .03
        roofcol = 0xb8765a
        rt = lambda P, C: C * (.62 + .5 * smooth(-.25, .3, noise(P, 7, 5)))[:, None]
        def tier(w, h, y, L, k, courses, ch=1.0, gab=True, col=roofcol):
            f = section(w, h, .17)
            for sd in (1, -1):
                tiles(b, f, .02, 1.0, -L / 2, L / 2, sd, courses, .034, col, .006, p=(0, y, 0), seed=int(L * 100), tint=rt)
                # soffit board
                X, Y = f(np.linspace(0, 1, 9))
                V, F, UV = surf(np.linspace(0, 1, 9), [-L / 2 + .004, L / 2 - .004], lambda U, Z: np.stack([np.interp(U, np.linspace(0, 1, 9), X) * sd, np.interp(U, np.linspace(0, 1, 9), Y) - .014, Z], 1))
                b.add('wood', (V, F, UV), (0, y, 0), col=0xa89078, double=True)
                # eave fascia
                b.add('gilt', box(.008, .020, L, .002, .1), (sd * (X[-1] - .004), y + Y[-1] - .022, 0))
            for dz in (1, -1):
                gable_trim(b, f, .02, 1.0, dz * (L / 2 + .002), dz, k, chofa=ch, p=(0, y, 0), step=.19 * k)
                if gab:
                    pediment(b, w * .80, h * .80, (0, y + .004, dz * (L / 2 - .024)), (0, 0 if dz > 0 else PI, 0), lite=True)
            # ridge cap
            b.add('conc', sweep([(-.010, -.010), (.010, -.010), (.009, .006), (0, .012), (-.009, .006)], [(0, h + .002, -L / 2 + .01), (0, h + .002, L / 2 - .01)]), (0, y, 0), col=0xb0a490)
        # lean-to skirt on the sides
        for sd in (1, -1):
            f2 = section(.13, .075, .10)
            tiles(b, lambda s: (f2(s)[0] + .195, f2(s)[1]), 0, 1, -.27, .27, sd, 5, .034, roofcol, .006, p=(0, ry - .03, 0), seed=3 + sd, tint=rt)
            b.add('gilt', box(.008, .018, .54, .002, .1), (sd * .322, ry - .052, 0))
            for dz in (1, -1):
                ornament(b, HONG, .075, (sd * .335, ry - .022, dz * .272), None, th=.12, mirror=sd < 0, n=34)
        tier(.285, .285, ry, .60, .13, 11, 1.0)
        tier(.215, .235, ry + .125, .40, .115, 9, 1.05)
        # porch gable standing on two posts, over the offering space
        with b.at((0, 0, .265)):
            for sx in (-1, 1):
                mould(b, 'gilt', redent(.012, .012, .003), [(.006, 0), (.006, .015), (0, .022), (0, .29), (.008, .31), (.008, .325)], (sx * .125, b0 - .05, .035), seg=.2)
            f3 = section(.185, .17, .16)
            for sd in (1, -1):
                tiles(b, f3, .02, 1, -.09, .085, sd, 7, .034, roofcol, .006, p=(0, ry - .085, 0), seed=11 + sd, tint=rt)
                X, Y = f3(np.array([.02, 1.0]))
                b.add('wood', surf([0, 1], [-.088, .08], lambda U, Z: np.stack([(X[0] + (X[1] - X[0]) * U) * sd, f3(U)[1] - .014, Z], 1)), (0, ry - .085, 0), col=0xa89078, double=True)
            gable_trim(b, f3, .02, 1, .087, 1, .105, p=(0, ry - .085, 0), step=.02)
            pediment(b, .150, .135, (0, ry - .080, .070), None, lite=True)
        # slender finial on the ridge
        b.add('gilt', lathe([(.03, 0), (.032, .012), (.02, .02), (.026, .035), (.016, .045), (.021, .058), (.012, .068), (.017, .08), (.009, .092), (.012, .104), (.006, .118), (.008, .13), (.004, .16), (.002, .23), (0, .24)], 12), (0, ry + .125 + .235, 0))
    # ---- lichen crust in the plan corners, wax run down the front edge
    for i in range(4):
        b.leak('run_b' if i % 2 else 'run_a', .20, .7, (0, 1.24, .106) if i == 0 else [(.106, 1.24, 0), (0, 1.24, -.106), (-.106, 1.24, 0)][i - 1], (0, i * PI / 2, 0), 0x24221c)
    return b.finish(near=.05, far=.45, rays=20, ground=-.02)


def teak_house(b, w, d, h, rh, seed=0):
    """Miniature เรือนไทย: posts leaning in, ฝาปะกน panel walls, curved bargeboards (ปั้นลม) with fish-tail ends"""
    TK, TD = 0xb09a80, 0x8e7a64
    lean = .02
    for sx in (-1, 1):
        for sz in (-1, 0, 1):
            b.beam((sx * w / 2, 0, sz * d / 2), (sx * (w / 2 - lean), h, sz * (d / 2 - lean * .4)), .022, .022, 'wood', TD, warp=.001, vary=.15)
    b.beam((-w / 2 - .03, .012, d / 2 + .06), (w / 2 + .03, .012, d / 2 + .06), .02, .024, 'wood', TD, warp=.001)
    for i in range(7):
        b.beam((-w / 2 - .03 + b.u(-.006, .006), .028, -d / 2 - .02 + (i + .5) * (d + .10) / 7), (w / 2 + .03 + b.u(-.006, .006), .028, -d / 2 - .02 + (i + .5) * (d + .10) / 7), (d + .10) / 7 - .003, .011, 'wood', TK, warp=.0015, vary=.2)

    def panel(W, H, p, r, door=False):
        with b.at(p, r):
            b.beam((-W / 2, .012, 0), (W / 2, .012, 0), .014, .022, 'wood', TD, warp=0)
            b.beam((-W / 2, H - .01, 0), (W / 2, H - .01, 0), .014, .020, 'wood', TD, warp=0)
            nx = max(2, int(round(W / .075)))
            for i in range(nx + 1):
                x = -W / 2 + W * i / nx
                if door and abs(x) < .045:
                    continue
                b.beam((x, .02, .002), (x, H - .015, .002), .008, .013, 'wood', TD, up=(0, 0, 1), warp=0)
            for j in range(3):
                y0, y1 = .024 + (H - .044) * j / 3, .024 + (H - .044) * (j + 1) / 3
                for i in range(nx):
                    x0, x1 = -W / 2 + W * i / nx, -W / 2 + W * (i + 1) / nx
                    if door and abs((x0 + x1) / 2) < .055 and j < 2:
                        continue
                    b.beam(((x0 + x1) / 2, y0, -.003), ((x0 + x1) / 2, y1, -.003), x1 - x0 - .006, .004, 'wood', TK, up=(0, 0, 1), warp=0, vary=.25)
                if j:
                    b.beam((-W / 2, y0, .001) if not (door and j < 2) else (.05, y0, .001), (W / 2, y0, .001), .008, .008, 'wood', TD, warp=0)
                    if door and j < 2:
                        b.beam((-W / 2, y0, .001), (-.05, y0, .001), .008, .008, 'wood', TD, warp=0)
    a = math.atan2(lean, h)
    with b.at((0, .034, 0)):
        panel(w - .02, h - .034, (0, 0, d / 2 - .012), (-a * .4, 0, 0), True)
        panel(w - .02, h - .034, (0, 0, -d / 2 + .012), (a * .4, PI, 0))
        for sd in (-1, 1):
            panel(d - .02, h - .034, (sd * (w / 2 - .008), 0, 0), rot(0, sd * PI / 2, 0) @ rot(-a, 0, 0))
        for sx in (-1, 1):  # open shutters
            b.beam((sx * .058, .02, d / 2 + .004), (sx * .058, .02 + (h - .1) * .8, d / 2 + .004), .004, .042, 'wood', TK, up=(0, 0, 1), warp=0)
    f = section(w / 2 + .075, rh, .20)
    L = d + .13
    for sd in (1, -1):
        tiles(b, f, .01, 1, -L / 2, L / 2, sd, 9, .040, 0xa08a78, .006, 'wood' if False else 'clay', (0, h - .03, 0), 1.6, lambda P, C: C * (.5 + .45 * smooth(-.3, .3, noise(P, 6, seed)))[:, None], seed)
        b.add('wood', surf(np.linspace(0, 1, 7), [-L / 2 + .003, L / 2 - .003], lambda U, Z: np.stack([f(U)[0] * sd, f(U)[1] - .012, Z], 1)), (0, h - .03, 0), col=TD, double=True)
        s = np.linspace(0, 1.03, 15)
        X, Y = f(s)
        Y = Y + .014 + .05 * smooth(.8, 1.03, s) * rh / .2
        for dz in (1, -1):  # ปั้นลม
            pts = np.stack([X * sd, Y, np.full(15, dz * (L / 2 + .004))], 1)
            b.add('wood', sweep([(-.006, -.030), (.006, -.030), (.006, .012), (-.006, .012)], pts, up=(0, 1, 0), scale=lambda t: 1 - .15 * t), (0, h - .03, 0), col=TK)
    for dz in (1, -1):
        b.beam((0, h - .03 + rh * .70, dz * (L / 2 + .004)), (0, h - .03 + rh + .055, dz * (L / 2 + .004)), .010, .018, 'wood', TD, up=(0, 0, 1), warp=0)
        # sun-ray gable boards
        gw = w / 2 + .03
        V = [(-gw, .0), (gw, .0), (0, rh * .86)]
        b.add('wood', plate(V, .006), (0, h - .025, dz * (d / 2 + .02)), col=TD)
        for q in np.linspace(-.8, .8, 7):
            b.beam((q * gw * .15, .012 + h - .025, dz * (d / 2 + .026)), (q * gw * .92 * .78, h - .025 + rh * .86 * (1 - abs(q) * .8) * .82, dz * (d / 2 + .026)), .006, .005, 'wood', TK, up=(0, 0, 1), warp=0)
    b.beam((0, h - .03 + rh + .004, -L / 2), (0, h - .03 + rh + .004, L / 2), .020, .012, 'wood', TD, warp=.002)


def spirit_twin():
    b = Builder(33)
    DK = 1.01
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.beam((sx * .48, -.05, sz * .26), (sx * .475, DK - .06, sz * .255), .085, .085, 'conc', 0xb8b0a0, warp=.004, r=.01, tint=lambda P, C: mould_dirt(P, C, 0))
        b.beam((sx * .478, DK - .085, -.36), (sx * .478, DK - .085, .37), .05, .06, 'wood', 0xa08c76)
    for z in (-.26, .26):
        b.beam((-.62, DK - .05, z), (.62, DK - .05, z), .045, .05, 'wood', 0xa08c76)
    for i in range(6):
        z = -.31 + i * .127
        b.beam((-.60 + b.u(-.02, .02), DK - .012, z), (.60 + b.u(-.02, .02), DK - .012, z + b.u(-.004, .004)), .118, .024, 'wood', 0xb09c84, warp=.005, sag=.006, vary=.2)
    b.nails([(sx * .478 + b.u(-.01, .01), DK + .001, -.31 + i * .127 + q) for sx in (-1, 1) for i in range(6) for q in (-.03, .03)], (0, 1, 0), .004)
    # low rail
    for x in (-.57, -.2, .2, .57):
        b.beam((x, DK, .385), (x, DK + .10, .385), .020, .020, 'wood', 0x9a866e, warp=.001)
    for x0, x1 in ((-.57, -.2), (.2, .57)):
        b.beam((x0 - .02, DK + .092, .385), (x1 + .02, DK + .092, .385), .016, .022, 'wood', 0xa8947c, warp=.002)
    for sx in (-1, 1):
        for z0 in (-.31,):
            b.beam((sx * .585, DK + .092, -.33), (sx * .585, DK + .092, .385), .016, .022, 'wood', 0xa8947c, warp=.002)
            b.beam((sx * .585, DK, -.33), (sx * .585, DK + .10, -.33), .020, .020, 'wood', 0x9a866e, warp=.001)
    for i, sx in enumerate((-1, 1)):
        with b.at((sx * .29, DK, -.10), sx * -.05):
            teak_house(b, .34, .30, .27, .25, i * 5)
    # a ladder for the old couple
    with b.at((0, 0, .36), (-.16, 0, 0)):
        for sx in (-1, 1):
            b.beam((sx * .07, 0, .10), (sx * .06, DK + .02, .10), .020, .028, 'wood', 0x9a866e, warp=.004)
        for i in range(7):
            b.beam((-.085, .09 + i * .135, .10), (.085, .09 + i * .135 + b.u(-.006, .006), .10), .014, .018, 'wood', 0xa8947c, warp=.002)
    return b.finish(near=.05, far=.5, rays=20, ground=-.02)


def spirit_chinese():
    b = Builder(44)
    DK = .32
    # block plinth, rendered once, now open at one corner
    for j in range(2):
        for i in range(3):
            if (j, i) == (1, 2):
                continue
            b.add('conc', box(.27, .145, .19, .008, .1), (-.28 + i * .28 + (j % 2) * .01, j * .15 - .01, .26), (0, b.u(-.02, .02), 0), col=0xa89e90, vary=.15)
            b.add('conc', box(.27, .145, .19, .008, .1), (-.28 + i * .28, j * .15 - .01, -.26), (0, b.u(-.02, .02), 0), col=0xa89e90, vary=.15)
    for sx in (-1, 1):
        b.add('conc', box(.19, .29, .34, .008, .1), (sx * .32, -.01, 0), col=0x9c9284)
    b.add('moss', box(.96, .045, .84, .010, .07), (0, DK - .045, .02), col=0xd8d0c2, deform=lambda V: V + noise(V, 6, 4)[:, None] * [.006, .006, .006], tint=lambda P, C: mould_dirt(P, C, .1))
    crack(b, (-.3, .43), (.05, -.1), .005, 20, .06, DK + .002)
    pc = lambda P, C: mould_dirt(P, C, .2)
    with b.at((0, DK, -.10), .03):
        teak_house(b, .52, .42, .40, .36, 3)
    for sx in (-1, 1):  # low threshold rail in front
        b.beam((sx * .44, DK, .40), (sx * .44, DK + .09, .40), .026, .026, 'wood', 0x9a866e, warp=.001)
    b.leak('damp_low', .9, .28, (0, .29, .357), None, 0x3a382c)
    return b.finish(near=.06, far=.5, rays=20, ground=-.02)


def build(n):
    return globals()[n]()
