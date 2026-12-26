"""Thai temple / spirit house joinery and ornament: tiered roofs with chofa, bai raka and hang hong,
redented plinths and mouldings, lotus petals, kranok scroll work, glass mosaic. Game frame, metres."""
import numpy as np
from tb import *
from parts import *

GOLD = 0xffffff  # the 'gilt' photo already carries the colour

# ------------------------------------------------------------------ silhouettes (height 1, +x = away from the gable)
CHOFA = [(-.13, -.02), (-.10, .10), (-.055, .20), (-.035, .30), (-.05, .40), (-.055, .50), (-.045, .60), (-.02, .70), (.02, .80), (.075, .90), (.145, 1.0),
         (.115, .885), (.085, .79), (.062, .70), (.055, .625), (.075, .585), (.135, .565), (.215, .575), (.165, .53), (.105, .495), (.085, .45), (.11, .39), (.165, .31), (.18, .21), (.15, .11), (.10, .03), (.08, -.02)]
RAKA = [(-.30, 0), (-.36, .18), (-.33, .36), (-.20, .52), (-.02, .66), (.13, .82), (.26, 1.04), (.27, .80), (.24, .62), (.27, .44), (.32, .28), (.30, .12), (.24, 0)]
HONG = [(-.42, -.06), (-.18, -.13), (.10, -.15), (.36, -.10), (.55, .04), (.65, .24), (.66, .46), (.60, .66), (.62, .84), (.74, 1.04), (.56, .94), (.44, .78), (.41, .60), (.38, .47), (.30, .52), (.29, .68), (.34, .80), (.20, .70), (.13, .54), (.12, .38), (.04, .34), (.02, .46), (-.08, .36), (-.12, .22), (-.26, .14), (-.42, .10)]
FLAME = [(-.5, 0), (-.56, .12), (-.44, .24), (-.40, .36), (-.27, .42), (-.24, .56), (-.12, .64), (-.06, .82), (0, 1.0), (.06, .82), (.12, .64), (.24, .56), (.27, .42), (.40, .36), (.44, .24), (.56, .12), (.5, 0)]


def ornament(b, outline, h, p, r, mat='gilt', col=GOLD, th=.09, n=None, mirror=False, res=1, **kw):
    """Carved finial cut from a traced silhouette, edges rounded, thickest in the belly, thin at the tip"""
    P = curve(np.array(outline), n or max(22, int(len(outline) * 2.2)), closed=True)
    if mirror:
        P = P * [-1, 1]
        P = P[::-1]
    V, F, UV = plate(P.tolist(), th, th * .34, res=res)
    y = V[:, 1]
    V[:, 2] *= np.clip(1.25 - .85 * y, .28, 1.2)
    b.add(mat, (V * h, F, UV * h), p, r, col=col, **kw)


# ------------------------------------------------------------------ plan polygons and mouldings
def redent(hx, hz, s=0.0, n=1):
    """Rectangle with n stepped-in corners of size s (ย่อมุม), counter-clockwise seen from above (+x -> -z ...)"""
    q = []
    for i in range(n + 1):
        q.append((hx - s * i, hz - s * (n - i)))
        if i < n:
            q.append((hx - s * (i + 1), hz - s * (n - i)))
    if s == 0:
        q = [(hx, hz)]
    # quadrant (+x,+z) runs from the +x side to the +z side
    a = q
    bq = [(-x, z) for x, z in a[::-1]]
    c = [(-x, -z) for x, z in a]
    d = [(x, -z) for x, z in a[::-1]]
    return np.array(a + bq + c + d)


def mould(b, mat, poly, prof, p=(0, 0, 0), r=None, col=0xffffff, seg=.25, cap=True, deform=None, **kw):
    """Run a moulding profile [(outset, y)] (bottom to top) round a plan polygon with true mitres"""
    P = np.asarray(poly, float)
    n = len(P)
    # outward normals of the edges (polygon runs +x -> +z -> -x: clockwise from above; outward = (dz, -dx) flipped)
    e = np.roll(P, -1, 0) - P
    L = np.linalg.norm(e, axis=1)
    nr = np.stack([e[:, 1], -e[:, 0]], 1) / L[:, None]
    if np.sum(nr * (P + e / 2)) < 0:
        nr = -nr
    prev = np.roll(nr, 1, 0)
    m = (nr + prev) / (1 + np.sum(nr * prev, 1))[:, None]
    # subdivide long edges for vertex colours
    pts, mit, uu = [], [], [0.0]
    for i in range(n):
        j = (i + 1) % n
        k = max(1, int(L[i] / seg))
        for q in range(k):
            t = q / k
            pts.append(P[i] * (1 - t) + P[j] * t)
            mit.append(m[i] if q == 0 else nr[i])
            uu.append(uu[-1] + L[i] / k)
    pts, mit = np.array(pts), np.array(mit)
    pr = np.asarray(prof, float)
    N = len(pts)
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    V, T = [], []
    for k, (o, y) in enumerate(pr):
        q = pts + mit * o
        q = np.concatenate([q, q[:1]])
        V.append(np.stack([q[:, 0], np.full(N + 1, y), q[:, 1]], 1))
        T.append(np.stack([np.array(uu), np.full(N + 1, -ln[k])], 1))
    V, T = np.concatenate(V), np.concatenate(T)
    F = _g(N, len(pr) - 1)
    nn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    c = V[F].mean(1)
    side = np.sum(nn[:, [0, 2]] * c[:, [0, 2]])
    if side < 0:
        F = F[:, ::-1]
    VV, FF, UU = [V], [F], [T[F]]
    if cap:
        from mathutils.geometry import tessellate_polygon
        for row, up in ((len(pr) - 1, 1), (0, -1)):
            ring = V[row * (N + 1):row * (N + 1) + N]
            tri = np.array(tessellate_polygon([[Vector((x, z, 0)) for x, _, z in ring]]))
            nz = np.cross(ring[tri[:, 1]] - ring[tri[:, 0]], ring[tri[:, 2]] - ring[tri[:, 0]])[:, 1]
            tri = np.where((nz * up < 0)[:, None], tri[:, ::-1], tri)
            off = sum(len(v) for v in VV)
            VV.append(ring)
            FF.append(tri + off)
            UU.append(ring[:, [0, 2]][tri])
    b.add(mat, (np.concatenate(VV), np.concatenate(FF), np.concatenate(UU)), p, r, col=col, deform=deform, **kw)


def _g(a, c):
    from tb import _grid
    return _grid(a, c)


# classic base (ฐานปัทม์ / ฐานสิงห์) and cornice, height 1, outset in the same units
BASE = [(.30, 0), (.30, .16), (.24, .18), (.22, .24), (.26, .30), (.20, .40), (.10, .47), (.06, .50), (.06, .60), (.10, .62), (.10, .70), (.05, .73), (.04, .82), (.07, .86), (.07, .94), (0, 1)]
CORN = [(0, 0), (.04, .04), (.04, .14), (.02, .18), (.03, .30), (.10, .46), (.20, .58), (.22, .66), (.18, .70), (.28, .78), (.30, .90), (.30, 1.0)]


def sc(prof, w, h):
    return [(o * w, y * h) for o, y in prof]


def petals(b, poly, y, h, w, flare, mat='gilt', col=GOLD, up=True, p=(0, 0, 0)):
    """Row of lotus petals (กลีบบัว) standing on every edge of a plan polygon"""
    P = np.asarray(poly, float)
    n = len(P)
    us = np.linspace(-1, 1, 5)
    vs = np.linspace(0, 1, 6)

    def fn(U, W):
        wd = np.sqrt(np.clip(1 - W ** 2.6, 0, 1)) * (.82 + .3 * W * (1 - W))
        bul = (1 - U ** 2) * .22 * np.sin(np.clip(W * 1.1, 0, 1) * PI) + W ** 2 * .10
        return np.stack([U * wd * w / 2, W * h * (1 if up else -1), flare * W ** 1.6 + bul * w], 1)
    base = surf(us, vs, fn, lambda U, W: np.stack([U * w / 2, W * h], 1))
    if not up:
        base = (base[0], base[1][:, ::-1], base[2][:, ::-1])
    for i in range(n):
        a, c = P[i], P[(i + 1) % n]
        L = np.linalg.norm(c - a)
        if L < w * .6:
            continue
        k = max(1, int(round(L / w)))
        d = (c - a) / L
        nr = np.array([d[1], -d[0]])
        if np.dot(nr, a + c) < 0:
            nr = -nr
        yaw = math.atan2(nr[0], nr[1])
        for q in range(k):
            m = a + (c - a) * (q + .5) / k
            b.add(mat, base, (p[0] + m[0], p[1] + y, p[2] + m[1]), yaw, (L / k / w * .98, 1, 1), col=col, vary=.12, double=True)


def baluster(b, p, h, r, mat='moss', col=0xe8e2d6, n=10):
    pr = [(.9, 0), (.9, .06), (.55, .10), (.5, .14), (.85, .30), (.95, .42), (.7, .55), (.42, .66), (.38, .74), (.6, .80), (.85, .86), (.9, .94), (.9, 1)]
    b.add(mat, lathe([(x * r, y * h) for x, y in pr], n), p, col=col, vary=.1)


def lotus_bud(b, p, h, r, mat='gilt', col=GOLD, n=12):
    pr = [(0, 0), (.8, 0), (.85, .05), (.5, .10), (.45, .15), (.75, .20), (.98, .32), (1, .42), (.85, .58), (.55, .74), (.25, .87), (.07, .95), (0, 1)]
    b.add(mat, lathe([(x * r, y * h) for x, y in pr], n), p, col=col)


# ------------------------------------------------------------------ roof
def section(w, h, sag=.16):
    """Concave Thai roof section: s 0 (ridge) .. 1 (eave) -> x, y"""
    def f(s):
        s = np.asarray(s, float)
        return s * w, h * (1 - s) - sag * h * np.sin(np.clip(s, 0, 1) * PI) * (.55 + .45 * s)
    return f


def tiles(b, f, s0, s1, za, zb, side, courses, tw, col=0xffffff, th=.012, mat='clay', p=(0, 0, 0), rough=1.0, tint=None, seed=0, edge=None):
    """Tiled slope between sections s0..s1 of f and z za..zb. One quad (+ lip) per tile, photo rows aligned."""
    nt = max(2, int(round(abs(zb - za) / tw)))
    zs = np.linspace(za, zb, nt + 1)
    rg = np.random.default_rng(seed + int(side) + 7)
    r0 = int(rg.integers(8))
    VV, FF, UU, off = [], [], [], 0
    ss = np.linspace(s0, s1, courses + 1)
    X, Y = f(ss)
    for i in range(courses):
        a, c = np.array([X[i], Y[i]]), np.array([X[i + 1], Y[i + 1]])
        d = (c - a) / np.linalg.norm(c - a)
        nr = np.array([-d[1], d[0]])
        if nr[1] < 0:
            nr = -nr
        row = (i + r0) % 8
        sh = .5 if row % 2 else 0
        c0 = int(rg.integers(12))
        for j in range(nt):
            z0, z1 = zs[j], zs[j + 1]
            lift = th * (1.0 + rg.random() ** 4 * .9 * rough)
            slip = rg.random() ** 7 * .5 * np.linalg.norm(c - a) * rough
            g = (z1 - z0) * .012
            top, bot = a + nr * th * .15 - d * th, c + nr * lift + d * slip
            low = bot - nr * th
            Q = [top, bot, low]
            P = []
            for q in Q:
                for z in (z0 + g, z1 - g):
                    P.append([q[0] * side, q[1], z])
            f_ = np.array([[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4]])
            if side < 0:
                f_ = f_[:, ::-1]
            f_ = f_[:, ::-1]
            u0, u1 = (c0 + j + sh) / 12, (c0 + j + 1 + sh) / 12
            va, vb = (row + .06) / 8, (row + 1) / 8 - .010
            uv = np.array([[u0, va], [u1, va], [u0, vb], [u1, vb], [u0, vb + .006], [u1, vb + .006]])
            VV.append(P)
            FF.append(f_ + off)
            UU.append(uv[f_])
            off += 6
    b.add(mat, (np.concatenate(VV), np.concatenate(FF), np.concatenate(UU)), p, None, col=col, uvkeep=True, tint=tint)


def gable_trim(b, f, s0, s1, z, dz, k, mat='gilt', col=GOLD, chofa=1.0, raka=True, hong=True, mosaic=True, step=None, p=(0, 0, 0), board=0xffffff):
    """Bargeboard (ลำยอง) down both slopes of a gable at z, outward dz (+1/-1), with bai raka, hang hong, chofa.
    k: ornament scale in metres (bargeboard height ~ .30 k)"""
    n = 26
    s = np.linspace(s0, s1, n)
    X, Y = f(s)
    # naga undulation (นาคสะดุ้ง)
    d = np.stack([np.gradient(X), np.gradient(Y)], 1)
    d /= np.linalg.norm(d, axis=1)[:, None]
    nr = np.stack([-d[:, 1], d[:, 0]], 1)
    nr[nr[:, 1] < 0] *= -1
    t = np.linspace(0, 1, n)
    wob = (np.sin(t * 2 * PI * 1.5) * .10 * smooth(.25, .6, t)) * k * .4
    C = np.stack([X, Y], 1) + nr * (.05 * k + wob)[:, None]
    for sd in (1, -1):
        path = np.stack([C[:, 0] * sd, C[:, 1], np.full(n, z)], 1)
        up = None
        # rounded moulding section with a raised spine
        prof = [(-.055, -.13), (.055, -.13), (.075, -.09), (.06, -.05), (.075, 0), (.06, .05), (.075, .10), (.05, .14), (-.05, .14), (-.075, .10), (-.06, .05), (-.075, 0), (-.06, -.05), (-.075, -.09)]
        b.add(mat, sweep([(x * k, y * k) for x, y in prof], path, up=(0, 1, 0), caps=True), (p[0], p[1], p[2] + dz * .05 * k), col=col)
        if raka:
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
            q = .10 * k
            pitch = step or .20 * k
            m = int((L[-1] - q - .22 * k) / pitch)
            for i in range(m):
                l = q + (i + .5) * pitch
                x, y = np.interp(l, L, C[:, 0]), np.interp(l, L, C[:, 1])
                dx, dy = np.interp(l, L, d[:, 0]), np.interp(l, L, d[:, 1])
                nx, ny = np.interp(l, L, nr[:, 0]), np.interp(l, L, nr[:, 1])
                ang = math.atan2(-nx, ny)  # stand on the board
                h = k * (.34 - .08 * i / max(1, m - 1))
                R = rot(0, 0, ang * sd)
                ornament(b, RAKA, h, (p[0] + (x + nx * .12 * k) * sd, p[1] + y + ny * .12 * k, p[2] + z + dz * .05 * k), R, mat, col, th=.16, n=13, mirror=sd > 0, res=0, ao=.8)
        if hong:
            x, y = C[-1]
            ang = math.atan2(d[-1, 1], d[-1, 0])
            R = rot(0, 0, ang * .35 * sd)
            ornament(b, HONG, k * .78, (p[0] + (x + .16 * k) * sd, p[1] + y + .02 * k, p[2] + z + dz * .05 * k), R, mat, col, th=.13, mirror=sd < 0)
        if mosaic:
            chips(b, [(path[i][0] + p[0], path[i][1] + p[1], z + p[2] + dz * (.128 * k)) for i in range(1, n - 1)], .030 * k, dz)
    if chofa:
        y0 = f(0)[1]
        h = chofa * k * 1.25
        R = rot(0, -PI / 2 if dz > 0 else PI / 2, 0)
        ornament(b, CHOFA, h, (p[0], p[1] + y0 + .06 * k, p[2] + z + dz * .04 * k), R, mat, col, th=.085)


def chips(b, pts, s, dz=1, cols=(0x2a6a5a, 0x2a4a8a, 0x9a2a2a, 0xb8c0c0, 0xc8a040), per=1):
    """Glass mosaic (กระจกเกรียบ): cut mirror chips, each set a little out of true; some have dropped out"""
    P = np.asarray(pts, float)
    VV, FF, CC, off = [], [], [], 0
    for q, o in enumerate(P):
        if b.u() < .16:
            continue
        ta, tb_ = b.u(-.16, .16), b.u(-.16, .16)
        a = np.array([[-1, 0], [0, -1.35], [1, 0], [0, 1.35]]) * s
        V = np.stack([a[:, 0], a[:, 1], a[:, 0] * ta + a[:, 1] * tb_], 1)
        V[:, 2] *= dz
        VV.append(V + o + [0, 0, dz * s * .12])
        f = np.array([[0, 1, 2], [0, 2, 3]])
        FF.append((f if dz > 0 else f[:, ::-1]) + off)
        c = srgb(cols[int(b.u(0, len(cols)))]) * b.u(.6, 1.3)
        CC.append(np.tile(c, (4, 1)))
        off += 4
    if not VV:
        return
    V, F, C = np.concatenate(VV), np.concatenate(FF), np.concatenate(CC)
    b.add('mosaic', (V, F, V[F][:, :, :2]), col=lambda W: C, ao=.5, dirt=.8)


def chip_field(b, p, r, w, h, s, cols, mask=None, gap=1.12):
    """Wall panel of square mosaic chips, local xy plane, +z out"""
    nx, ny = int(w / (s * gap)), int(h / (s * gap))
    VV, FF, CC, off = [], [], [], 0
    for i in range(nx):
        for j in range(ny):
            x, y = (i + .5 - nx / 2) * s * gap, (j + .5) * h / ny
            if (mask and not mask(x, y)) or b.u() < .07:
                continue
            ta, tb_ = b.u(-.10, .10), b.u(-.10, .10)
            a = np.array([[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) * s
            VV.append(np.stack([a[:, 0] + x, a[:, 1] + y, a[:, 0] * ta + a[:, 1] * tb_ + .002], 1))
            FF.append(np.array([[0, 1, 2], [0, 2, 3]]) + off)
            c = cols((i, j)) if callable(cols) else cols[int(b.u(0, len(cols)))]
            CC.append(np.tile(srgb(c) * b.u(.65, 1.25), (4, 1)))
            off += 4
    if VV:
        V, F, C = np.concatenate(VV), np.concatenate(FF), np.concatenate(CC)
        b.add('mosaic', (V, F, V[F][:, :, :2]), p, r, col=lambda W: C, ao=.6, dirt=.8)


# ------------------------------------------------------------------ kranok scroll work
def vine(b, P, r, p, R, mat='gilt', col=GOLD, leaves=True, flat=.8, lite=False):
    """Tapering tendril with flame leaves on its outer side (curve in the local xy plane)"""
    P = np.asarray(P, float)
    Q = np.stack([P[:, 0], P[:, 1], np.zeros(len(P))], 1)
    b.add(mat, tube(Q, lambda t: r * (1 - .72 * t), 4 if lite else 6, flat=flat, up=(0, 0, 1)), p, R, col=col)
    if leaves:
        for i in range(2, len(P) - 2, 3):
            d = P[i + 1] - P[i - 1]
            d /= np.linalg.norm(d)
            t = i / len(P)
            # outside of the curl
            c = P[-1] - P[i]
            nrm = np.array([-d[1], d[0]])
            if np.dot(nrm, c) > 0:
                nrm = -nrm
            h = r * (6.2 - 3.6 * t)
            a = math.atan2(-(nrm[0] * .8 + d[0] * .6), nrm[1] * .8 + d[1] * .6)
            V, F, UV = plate((curve(np.array(RAKA) * [.9, 1], 8 if lite else 12, True)).tolist(), .22, 0 if lite else .07, res=0)
            b.add(mat, (V * h, F, UV * h), M_(p, R, (P[i][0], P[i][1], 0)), np.asarray(R3(R)) @ rot(0, 0, a), col=col, ao=.7)


def R3(R):
    if R is None:
        return np.eye(3)
    if np.isscalar(R):
        return rot(0, R, 0)
    return np.asarray(R) if np.ndim(R) == 2 else rot(*R)


def M_(p, R, q):
    return np.asarray(p, float) + R3(R) @ np.asarray(q, float)


def spiral(c, r0, turns, a0, sgn=1, n=24, lead=None):
    a = a0 + sgn * np.linspace(0, turns * 2 * PI, n)
    r = r0 * (1 - np.linspace(0, 1, n) * .88) ** 1.05
    S = np.stack([c[0] + np.cos(a) * r, c[1] + np.sin(a) * r], 1)
    if lead is not None:
        L = curve([lead, (np.array(lead) + S[0]) / 2 + np.array([-(S[0] - lead)[1], (S[0] - lead)[0]]) * .16 * -sgn, S[0]], 8)
        S = np.concatenate([L[:-1], S])
    return S


def pediment(b, w, h, p, R, k=None, bg=0x8a2a1c, mat='gilt', col=GOLD, bgmat='g:lacquer', rows=2, centre='lotus', lite=False):
    """หน้าบัน: triangular tympanum, dark red ground, mirrored kranok scrolls growing from a central lotus/deva"""
    k = k or w * .05
    # ground board
    b.add(bgmat, plate([(-w, 0), (w, 0), (w * .9, h * .09), (0, h), (-w * .9, h * .09)], .02 * w), p, R, col=bg)
    # bottom rail
    b.add(mat, sweep([(-.03 * w, -.02 * w), (.03 * w, -.02 * w), (.03 * w, .02 * w), (-.03 * w, .02 * w)], [(-w * .96, .03 * w, .02 * w), (w * .96, .03 * w, .02 * w)]), p, R, col=col)
    for sd in (1, -1):
        def m(P):
            P = np.asarray(P) * [sd, 1]
            return P
        for (cx, cy, r0, t, a0, sg, ld) in (((.27, .30, .17, 1.5, 2.6, -1, (.02, .08))), ((.55, .20, .12, 1.4, 2.7, -1, (.30, .08))), ((.77, .125, .07, 1.2, 2.7, -1, (.60, .07))), ((.13, .60, .10, 1.4, 3.4, -1, (.03, .42)))):
            S = spiral((cx * w, cy * h), r0 * min(w, h), t, a0, sg, 13 if lite else 22, (ld[0] * w, ld[1] * h))
            vine(b, m(S), k * (.42 if r0 > .1 else .3), M_(p, R, (0, 0, .02 * w)), R, mat, col, lite=lite)
    # centre: lotus bud on stacked petals
    for i, (y, q) in enumerate(((.10, .16), (.20, .13), (.30, .10))):
        for a in (-.8, -.4, 0, .4, .8):
            ornament(b, FLAME, q * h, M_(p, R, (a * .05 * w, y * h, .03 * w + i * .004 * w)), R3(R) @ rot(0, 0, -a * .8), mat, col, th=.2, n=9 if lite else 16, res=0, ao=.7)
    ornament(b, FLAME, .34 * h, M_(p, R, (0, .40 * h, .035 * w)), R3(R), mat, col, th=.16, n=14 if lite else 26, res=0 if lite else 1)
