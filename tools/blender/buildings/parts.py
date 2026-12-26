"""Bigger construction pieces shared by the buildings (walls with fallen render, windows, gutters,
roof coverings, chains, jars, bamboo bed ...). All use tb.Builder, game frame, metres."""
import numpy as np
from tb import *


def lines(a, b, step, fine=(), fstep=0.035):
    """Grid lines a..b, `step` apart, with finer spacing inside the given ranges and hits on their ends"""
    xs = list(np.linspace(a, b, max(1, int(round((b - a) / step))) + 1))
    for f in fine:
        lo, hi, st = (f + (fstep,))[:3]
        lo, hi = max(lo, a), min(hi, b)
        if hi <= lo:
            continue
        xs = [x for x in xs if x < lo - 1e-6 or x > hi + 1e-6]
        xs += list(np.linspace(lo, hi, max(1, int(round((hi - lo) / st))) + 1))
    xs = np.unique(np.round(xs, 5))
    keep = [xs[0]]
    for x in xs[1:]:
        if x - keep[-1] > 0.006:
            keep.append(x)
    keep[-1] = xs[-1]
    return np.array(keep)


def clip(V, F, f):
    """Part of a triangle mesh where f > 0 (per vertex). -> V2, F2, src (a, b, t) and the cut edges"""
    V = list(map(tuple, V))
    src = [(i, i, 0.0) for i in range(len(V))]
    cache, out, cut = {}, [], []
    P = V

    def mid(i, j):
        k = (min(i, j), max(i, j))
        if k not in cache:
            i, j = k
            t = f[i] / (f[i] - f[j])
            cache[k] = len(P)
            P.append(tuple(np.asarray(P[i]) * (1 - t) + np.asarray(P[j]) * t))
            src.append((i, j, t))
        return cache[k]
    for tri in F.tolist():
        s = [f[i] > 0 for i in tri]
        n = sum(s)
        if n == 3:
            out.append(tri)
        elif n:
            for r in range(3):
                a, b, c = tri[r], tri[(r + 1) % 3], tri[(r + 2) % 3]
                sa, sb, sc = f[a] > 0, f[b] > 0, f[c] > 0
                if n == 1 and sa:
                    ab, ac = mid(a, b), mid(a, c)
                    out.append([a, ab, ac])
                    cut.append((ab, ac))
                    break
                if n == 2 and not sa:
                    ab, ac = mid(a, b), mid(a, c)
                    out += [[ab, b, c], [ab, c, ac]]
                    cut.append((ac, ab))
                    break
    return np.array(P), np.array(out, int).reshape(-1, 3), src, cut


def wall_face(b, L, H, p, r, top=None, split=None, up=('wall', 0xe8dcc0), low=('lime', 0xd8e4dc), holes=(), patches=(), thick=0.016,
              under='block', step=0.24, rough=0.004, tint=None, seed=1, grime=0.7, lowfade=0.5, fine=.035):
    """One rendered face of a block / brick wall. Local: x 0..L, y up, +z = the face.
    top(x) -> wall height, split = height of the painted dado, holes [(x0, x1, y0, y1)],
    patches [(cx, cy, rx, ry)] = render fallen off, showing the real blocks behind."""
    top = top or (lambda x: np.full_like(x, H))
    fx = [(c[0] - c[2] * 1.5, c[0] + c[2] * 1.5) for c in patches]
    fy = [(c[1] - c[3] * 1.5, c[1] + c[3] * 1.5) for c in patches]
    xs = lines(0, L, step, fx + [(h[0], h[1], step) for h in holes], fine)
    ys = lines(0, 1, step / H, [(max(0, a) / H, min(H, c) / H, fine / H) for a, c in fy] + [(h[2] / H, h[3] / H, step / H) for h in holes] + ([(split / H - .0005, split / H, 1)] if split else []))
    hm = top(xs).min()

    def fn(U, W):
        y = W * H
        k = smooth(hm - .5, H, y)
        y = np.where(y > hm - .5, (hm - .5) + (y - hm + .5) / (H - hm + .5) * (top(U) - hm + .5), y) if H - hm > .02 else y
        z = noise(np.stack([U * 1.3, y * 1.3, np.full_like(U, seed)], 1)) * rough * 1.5 + noise(np.stack([U * 7, y * 7, np.full_like(U, seed)], 1)) * rough * .5
        return np.stack([U, y, z], 1)
    V, F, _ = surf(xs, ys, fn)
    cen = V[F].mean(1)
    ok = np.ones(len(F), bool)
    for x0, x1, y0, y1 in holes:
        ok &= ~((cen[:, 0] > x0) & (cen[:, 0] < x1) & (cen[:, 1] > y0) & (cen[:, 1] < y1))
    F = F[ok]
    f = np.ones(len(V))
    for i, (cx, cy, rx, ry) in enumerate(patches):
        d = np.sqrt(((V[:, 0] - cx) / rx) ** 2 + ((V[:, 1] - cy) / ry) ** 2)
        f = np.minimum(f, d - 1 + fbm(np.stack([V[:, 0], V[:, 1], np.full(len(V), seed + i * 5.0)], 1), 3.2, 2) * 1.5 + noise(np.stack([V[:, 0], V[:, 1], np.full(len(V), seed + i * 5.0 + 2)], 1), 14) * .16)
    P, F2, src, cut = clip(V, F, f)
    uv = P[:, :2].copy()
    if seed % 2:
        uv[:, 0] *= -1
    uv[:, 1] *= -1  # photos hang the right way up (glTF v runs down)

    def shade(W, C, loc=P):
        n = fbm(W, .8, seed + 3)
        C = C * (1 + n * .35)[:, None]
        g = (1 - smooth(0, .55 + n * .5, loc[:, 1])) * grime
        C = C * (1 - g * .6)[:, None]
        t = smooth(0, .8, top(loc[:, 0]) - loc[:, 1] + n * .5)
        return C * (.62 + .38 * t)[:, None]
    u0 = (b.u(), b.u())
    c2 = P[F2].mean(1)
    sel = c2[:, 1] < split if split else np.zeros(len(F2), bool)
    for (mat, col), m in ((up, ~sel), (low, sel)):
        if not m.any():
            continue
        b.add(mat, (P, F2[m], uv[F2[m]]), p, r, col=col, uvo=u0, tint=(lambda W, C: tint(W, shade(W, C)) if tint else shade(W, C)))
    # broken edge of the render + the blockwork behind
    if len(cut):
        E = np.array(cut)
        n = len(E)
        A, B = P[E[:, 0]], P[E[:, 1]]
        d = np.array([0, 0, -thick * 1.4])
        VV = np.concatenate([A, B, B + d, A + d])
        k = np.arange(n)
        FF = np.concatenate([np.stack([k, k + n, k + 2 * n], 1), np.stack([k, k + 2 * n, k + 3 * n], 1)])
        b.add('conc', (VV, FF, np.stack([VV[:, 0], VV[:, 1] + VV[:, 2]], 1)[FF]), p, r, col=0xd0c8b8, double=True, ao=.35, dirt=.3)
    bw, bh, jt = (.39, .19, .012) if under == 'block' else (.155, .062, .012)
    with b.at(p, r):
        for cx, cy, rx, ry in patches:
            x0, x1, y0, y1 = max(0, cx - rx * 1.6), min(L, cx + rx * 1.6), max(0, cy - ry * 1.6), min(H, cy + ry * 1.6)
            b.add('conc', surf([x0, x1], [y0, y1], lambda U, W: np.stack([U, W, np.full_like(U, -thick - .012)], 1)), col=0x8a847a, ao=.3, dirt=.3)
            for j in range(int(y0 // (bh + jt)), int(y1 // (bh + jt)) + 1):
                o = (j % 2) * (bw + jt) / 2
                for i in range(int((x0 - o) // (bw + jt)), int((x1 - o) // (bw + jt)) + 1):
                    x, y = o + i * (bw + jt) + bw / 2, j * (bh + jt)
                    if x - bw / 2 < x0 - .02 or x + bw / 2 > x1 + .02 or y < y0 - .1 or y + bh > y1 + .1 or ((x - cx) / rx) ** 2 + ((y + bh / 2 - cy) / ry) ** 2 > 2.9:
                        continue
                    b.add('conc' if under == 'block' else 'moss', box(bw, bh, .03, .005 if fine < .05 else 0, .4, faces='xXyYZ'), (x, y, -thick - .012 + b.u(-.003, .003)), (b.u(-.02, .02), 0, 0),
                          col=0xc0bab0 if under == 'block' else (0xb85a3a if b.u() < .7 else 0x9a4a34), vary=.2, ao=.45, dirt=.5)


def crack(b, a, c, w=.006, n=26, wob=.12, y=0.0, col=0x0e0c0a, branch=2, nrm='y'):
    """Hairline crack: dark ragged ribbon on a floor (nrm y) or a wall (nrm z)"""
    a, c = np.asarray(a, float), np.asarray(c, float)
    t = np.linspace(0, 1, n)
    P = a + (c - a) * t[:, None]
    d = (c - a) / np.linalg.norm(c - a)
    s = np.array([-d[1], d[0]])
    se = b.u(0, 99)
    o = noise(np.stack([t * 4, np.full(n, se), t * 0], 1)) * wob + noise(np.stack([t * 17, np.full(n, se), t * 0], 1)) * wob * .25
    P = P + s * o[:, None]
    ww = w * (.35 + np.abs(noise(np.stack([t * 9, np.full(n, se + 4), t * 0], 1))) * 2) * np.sin(np.clip(t * 1.05, 0, 1) * PI) ** .4
    A, B = P + s * ww[:, None], P - s * ww[:, None]
    V2 = np.concatenate([A, B])
    V = np.stack([V2[:, 0], np.full(len(V2), y), V2[:, 1]], 1) if nrm == 'y' else np.stack([V2[:, 0], V2[:, 1], np.full(len(V2), y)], 1)
    k = np.arange(n - 1)
    F = np.concatenate([np.stack([k, k + n, k + 1], 1), np.stack([k + 1, k + n, k + n + 1], 1)])
    b.add('conc', (V, F, V2[F]), col=col, ao=0, dirt=0, double=True)
    for _ in range(branch):
        i = int(b.u(.2, .8) * n)
        L = np.linalg.norm(c - a) * b.u(.15, .4)
        an = math.atan2(d[1], d[0]) + (1 if b.u() < .5 else -1) * b.u(.4, 1.1)
        crack(b, P[i], P[i] + np.array([math.cos(an), math.sin(an)]) * L, w * .7, max(6, n // 2), wob * .6, y, col, 0, nrm)


def chain(b, a, c, link=.032, r=.0035, col=0x55504a, sag=0.0, mat='steel'):
    a, c = np.asarray(a, float), np.asarray(c, float)
    n = max(2, int(np.linalg.norm(c - a) / (link * .78)))
    t = np.linspace(0, 1, n + 1)[:, None]
    P = a + (c - a) * t
    P[:, 1] -= (4 * t * (1 - t))[:, 0] * sag
    an = np.linspace(0, 2 * PI, 11)
    ring = np.stack([np.cos(an) * link * .3, np.sign(np.sin(an)) * np.abs(np.sin(an)) ** .8 * link * .5, an * 0], 1)
    for i in range(n):
        R = look(P[i], P[i + 1]) @ rot(0, (i % 2) * PI / 2 + .3, 0)
        b.add(mat, tube(ring, r, 4, caps=False), (P[i] + P[i + 1]) / 2, R, col=col, vary=.2, ao=.4)


def gutter(b, a, c, r=.055, col=0x8a8478, bracket=.9, mat='zinc', rust=.6):
    """Half-round zinc gutter with rolled lip and strap brackets"""
    a, c = np.asarray(a, float), np.asarray(c, float)
    n = 12
    an = np.linspace(0, PI, 9)
    pr = [(-math.cos(x) * r, -math.sin(x) * r) for x in an] + [(r + .006, .006), (r - .002, .010)]
    t = np.linspace(0, 1, n + 1)
    P = a + (c - a) * t[:, None]
    se = b.u(0, 50)
    P[:, 1] += noise(np.stack([t * 4, t * 0 + se, t * 0], 1)) * .02
    P[:, 2] += noise(np.stack([t * 5, t * 0 + se + 7, t * 0], 1)) * .015
    b.add(mat, sweep(pr, P, closed=False), col=col, double=True, vary=.1)
    L = np.linalg.norm(c - a)
    d = (c - a) / L
    s = np.cross(d, [0, 1, 0])
    for q in np.arange(.2, L, bracket):
        o = a + d * q
        ring = [o + s * (-math.cos(x) * (r + .003)) + np.array([0, -math.sin(x) * (r + .003), 0]) for x in np.linspace(0, PI, 8)]
        ring = [o - s * r * 0 + s * (-(r + .003)) + np.array([0, .06, 0])] + ring
        b.add('steel', sweep([(-.011, -.0012), (.011, -.0012), (.011, .0012), (-.011, .0012)], ring, up=tuple(d)), col=0x5a4a3a, ao=.5)


def downpipe(b, pts, r=.036, col=0x8a8478, mat='zinc'):
    P = curve(pts, len(pts) * 6)
    b.add(mat, tube(P, r, 12), col=col)
    for q in (2, len(P) // 2, len(P) - 4):
        b.add('steel', lathe([[r + .001, 0], [r + .005, .002], [r + .005, .024], [r + .001, .026]], 12), P[q], look(P[q], P[q + 1]), col=0x5a4a3a)


def jar(b, p, s=1.0, col=0x4a2a1c, lid=None, water=False):
    """Glazed earthenware water jar (โอ่ง): thrown profile, rolled rim, glaze run, raised bands"""
    pr = [[0, 0], [.19, 0], [.205, .02], [.26, .14], [.325, .3], [.355, .45], [.345, .6], [.29, .72], [.235, .775], [.222, .80], [.238, .815], [.262, .83], [.266, .85], [.25, .862], [.225, .855], [.215, .82], [.21, .78], [.0, .70 if water else .4]]
    pr = np.array(pr)
    C = curve(pr[:-1], 46)
    C = np.concatenate([C, pr[-1:]])
    # potter's ridges + three combed bands
    t = C[:, 1]
    C[:-6, 0] += np.sin(t[:-6] * 170) * .0012 + np.exp(-((t[:-6] - .60) / .012) ** 2) * .008 + np.exp(-((t[:-6] - .66) / .008) ** 2) * .005 + np.exp(-((t[:-6] - .33) / .008) ** 2) * .004
    base = srgb(col)

    def cf(P):
        y = (P[:, 1] - W0) / s
        run = .34 + noise(P, 9, 3) * .10 + noise(P, 2.5, 8) * .12
        glaze = smooth(run - .02, run + .03, y)[:, None]
        dirt = (1 - smooth(0, .3, y))[:, None] * .5
        c = base * glaze + srgb(0x8a6448) * (1 - glaze)
        c = c * (1 + noise(P, 6, 1)[:, None] * .5)
        return c * (1 - dirt)
    W0 = (b.stack[-1] @ np.array([*p, 1]))[1]
    b.add('g:ceramic', lathe(C, 40), p, b.u(0, 6), s, col=cf)
    if water:
        b.add('g:glass_bottle', lathe([[0, 0], [.215, 0]], 20), (p[0], p[1] + .74 * s, p[2]), None, s, col=0x141a18, ao=.3)
    if lid:
        b.add('zinc', lathe([[0, .045], [.05, .043], [.06, .03], [.24, .012], [.285, 0], [.287, -.012], [.283, -.014]], 28), (p[0], p[1] + .865 * s, p[2]), (b.u(-.03, .03), b.u(0, 6), b.u(-.05, .05)), s, col=lid, double=True)


def bamboo(b, a, c, r=.022, col=0xb09a68, n=9):
    """Bamboo pole: swollen nodes every ~28 cm, slight bend"""
    a, c = np.asarray(a, float), np.asarray(c, float)
    L = np.linalg.norm(c - a)
    ts, k = [0], b.u(.1, .28)
    rr = [1]
    while k < L - .05:
        ts += [k - .012, k - .004, k, k + .005, k + .02]
        rr += [1, 1.13, 1.0, 1.10, 1]
        k += b.u(.24, .34)
    ts.append(L)
    rr.append(1)
    t = np.array(ts) / L
    P = a + (c - a) * t[:, None]
    P[:, 1] += np.sin(t * PI) * b.u(-.01, .012)
    base = srgb(col)
    b.add('g:flower', tube(P, np.array(rr) * r * (1 - .15 * t), n), col=lambda W: base * (1 + noise(W, 5, 2)[:, None] * .6), vary=.15, ao=.8)


def bamboo_bed(b, w=1.75, d=.85, h=.42):
    """แคร่ไม้ไผ่: split-bamboo slats on a pole frame. Origin floor centre, long side along x"""
    for sx in (-1, 1):
        for sz in (-1, 1):
            bamboo(b, (sx * (w / 2 - .1), 0, sz * (d / 2 - .07)), (sx * (w / 2 - .1), h - .04, sz * (d / 2 - .07)), .036, 0x7a683f)
    for sz in (-1, 1):
        bamboo(b, (-w / 2, h - .06, sz * (d / 2 - .07)), (w / 2, h - .06, sz * (d / 2 - .07)), .03, 0x7e6c46)
        bamboo(b, (-w / 2 + .1, .14, sz * (d / 2 - .07)), (w / 2 - .1, .14, sz * (d / 2 - .07)), .02, 0x746138)
    for x in np.linspace(-w / 2 + .12, w / 2 - .12, 5):
        bamboo(b, (x, h - .022, -d / 2), (x, h - .022, d / 2), .017, 0x7a683f)
    n = int(d / .032)
    for i in range(n):
        z = -d / 2 + (i + .5) * d / n
        an = np.linspace(-.9, .9, 4)
        rr = .019
        pr = [(math.sin(x) * rr, math.cos(x) * rr - rr * .62 + .006) for x in an] + [(.013, -.001), (-.013, -.001)]
        k = b.u(-.012, .012)
        P = np.array([[-w / 2 + k, h, z], [-w / 4, h + b.u(-.002, .003), z], [0, h + b.u(-.004, .002), z + b.u(-.002, .002)], [w / 4, h + b.u(-.002, .003), z], [w / 2 + k, h, z]])
        b.add('g:flower', sweep(pr[::-1], P), col=0x8a7750, vary=.28, ao=.9)


def pillow(b, p, r, w=.42, d=.26, h=.10, col=0x8a6a5a):
    def fn(U, W):
        x, z = U, W
        k = np.clip((1 - np.abs(x) ** 3.2), 0, 1) ** .55 * np.clip((1 - np.abs(z) ** 3.2), 0, 1) ** .55
        wr = noise(np.stack([x * 2.6, z * 1.8, x * 0], 1), 1.0, 2) * .22 + noise(np.stack([x * 7, z * 5, x * 0], 1), 1.0, 4) * .06
        return np.stack([x * w / 2 * (1 - .05 * np.abs(z)), h * k * (1 + wr) - .02 * smooth(.6, 0, np.hypot(x, z)), z * d / 2 * (1 - .06 * np.abs(x))], 1)
    us = np.sin(np.linspace(-1, 1, 21) * PI / 2)
    V, F, UV = surf(us, us, fn, lambda U, W: np.stack([U * w / 2, W * d / 2], 1))
    b.add('g:cloth_static', (V, F[:, ::-1], UV[:, ::-1]), p, r, col=col, double=True)


def folded_cloth(b, p, r, w=.5, d=.34, n=4, t=.022, col=0x6a4a3a, col2=None):
    """Blanket folded into a stack: each layer a slab with a rolled front fold"""
    y = 0
    for i in range(n):
        ww, dd = w * b.u(.94, 1), d * b.u(.95, 1)
        pr = []
        for a in np.linspace(PI / 2, 3 * PI / 2, 7):
            pr.append((-dd / 2 + math.cos(a) * t * .5, math.sin(a) * t * .5))
        pr = pr[::-1]
        prof = [(dd / 2, t / 2 * .8), (dd / 2, -t / 2 * .8)] + pr[::1][::-1][::-1]
        prof = [(dd / 2, -t * .45), (dd / 2, t * .45)] + [(-dd / 2 + math.cos(a) * t * .5, math.sin(a) * t * .5) for a in np.linspace(PI / 2, 3 * PI / 2, 7)]
        xs = np.linspace(-ww / 2, ww / 2, 14)
        P = np.stack([xs, y + t / 2 + noise(np.stack([xs * 5, xs * 0 + i * 3.1, xs * 0], 1)) * .007 - (np.abs(xs) / (ww / 2)) ** 6 * .006, xs * 0], 1)
        b.add('g:cloth_static', sweep(prof, P), p, r, col=(col2 if (i % 2 and col2) else col), vary=.08)
        y += t * .95


def louvre(b, w, h, p, r=0, blades=None, frame=0x5a4a3c, glass=0x9fb0a8, missing=(), bars=True, depth=.12):
    """Louvre (glass-slat) window in a wall opening: timber frame, aluminium clips, tilted panes, iron bars.
    Local: origin bottom centre of the opening, +z = room side"""
    with b.at(p, r):
        t = .045
        for sx in (-1, 1):
            b.beam((sx * (w / 2 - t / 2), 0, 0), (sx * (w / 2 - t / 2), h, 0), depth, t, 'wood', frame, up=(1, 0, 0), warp=.001)
        for y in (t / 2, h - t / 2):
            b.beam((-w / 2, y, 0), (w / 2, y, 0), depth, t, 'wood', frame, warp=.001)
        b.beam((-w / 2 - .06, -.02, .03), (w / 2 + .06, -.02, .03), depth + .07, .035, 'wood', frame, warp=.001)
        n = blades or int(h / .095)
        for sx in (-1, 1):
            b.add('g:galv', box(.012, h - 2 * t, .03, .001), (sx * (w / 2 - t - .006), t, 0), col=0x8a8880)
        for i in range(n):
            y = t + (i + .5) * (h - 2 * t) / n
            a = -.75 + b.u(-.12, .12)
            for sx in (-1, 1):
                b.add('g:galv', box(.004, .014, .085, .001, base=False), (sx * (w / 2 - t - .014), y, 0), (a, 0, 0), col=0x7a7870, ao=.4)
            if i in missing:
                continue
            q = w - 2 * t - .036
            b.add('g:glass_dirty', box(q, .005, .10, .001, base=False), (0, y, 0), (a + .0, 0, b.u(-.004, .004)), col=glass, vary=.12, ao=.5, dirt=.6)
        if bars:  # wrought bars outside
            for x in np.linspace(-w / 2 + .1, w / 2 - .1, max(3, int(w / .13))):
                b.add('steel', box(.012, h, .012, .001, 1), (x, 0, -depth / 2 - .02), col=0x4a3a30, ao=.4)
            for y in (h * .28, h * .72):
                b.add('steel', box(w, .004, .022, .001, base=False), (0, y, -depth / 2 - .02), (PI / 2, 0, 0), col=0x4a3a30, ao=.4)


def bracket(b, p, r=0, a=.22, h=.22, col=0x4a4038):
    """Pressed / flat-bar shelf bracket, along +z"""
    with b.at(p, r):
        b.add('steel', box(.028, h, .005, .001), (0, -h, .003), col=col)
        b.add('steel', box(.028, .005, a, .001), (0, -.005, a / 2), col=col)
        b.add('steel', box(.006, math.hypot(a, h) * .82, .02, .001), (0, -h * .9, .006), look((0, -h * .9, .006), (0, -.01, a * .9)), col=col)


def tyre_belt(b, p, r, rx=.11, ry=.2, col=0x181818):
    a = np.linspace(0, 2 * PI, 25)
    P = np.stack([np.cos(a) * rx * (1 + .12 * np.sin(a)), np.sin(a) * ry, np.sin(a * 2) * .008], 1)
    b.add('g:rubber', sweep([(-.006, -.004), (.006, -.004), (.004, .004), (-.004, .004)], P, up=(0, 0, 1), caps=False), p, r, col=col, ao=.4)


def clay_roof(b, W, L, p, r, courses=None, tile=.135, col=0xffffff, missing=.012, slip=.03, seed=1, mat='clay', lipcol=0x8a4a34, moss=.5, tint=None):
    """Clay tile slope. Local: x across, y DOWN the slope 0..L, +z out. Every course is a strip of
    single tiles (photo scan aligned to the tile rows) overlapping the course below; some slipped or lost."""
    ch = .148
    n = courses or int(round(L / ch))
    ch = L / n
    T = 1.18  # photo: 8 courses / 12 tiles per repeat
    nt = int(round(W / tile))
    tw = W / nt
    rg = np.random.default_rng(seed)
    q0 = rg.integers(8)
    for i in range(n):
        y0, y1 = i * ch, (i + 1) * ch
        VV, FF, UU = [], [], []
        off = 0
        row = (i + q0) % 8
        sh = [0.083, .037][row % 2] * tw / .083 if False else (tw * .5 if row % 2 else 0)
        c0 = rg.integers(12)
        for j in range(-1, nt + 1):
            x0, x1 = -W / 2 + j * tw + sh, -W / 2 + (j + 1) * tw + sh
            cx0, cx1 = max(x0, -W / 2), min(x1, W / 2)
            if cx1 - cx0 < .012:
                continue
            if rg.random() < missing and 1 < i < n - 1:
                continue
            sl = rg.random() ** 6 * slip
            lift = rg.random() ** 3 * .006
            tl = (rg.random() - .5) * .02
            z0, z1 = .004, .018 + lift
            ya, yb = y0 - .03 + sl, y1 + sl + (rg.random() - .5) * .006
            th = .013
            g = .0012
            P = np.array([[cx0 + g, ya, z0], [cx1 - g, ya, z0], [cx1 - g, yb + tl * .5, z1], [cx0 + g, yb - tl * .5, z1],
                          [cx0 + g, yb - tl * .5, z1 - th], [cx1 - g, yb + tl * .5, z1 - th], [cx0 + g, ya, z0 - th], [cx1 - g, ya, z0 - th]])
            f = np.array([[0, 3, 2], [0, 2, 1], [3, 4, 5], [3, 5, 2], [0, 6, 4], [0, 4, 3], [1, 2, 5], [1, 5, 7]])
            u0, u1 = (c0 + j + (.5 if row % 2 else 0)) / 12.0, (c0 + j + 1 + (.5 if row % 2 else 0)) / 12.0
            if cx0 > x0:
                u0 += (cx0 - x0) / tw / 12
            if cx1 < x1:
                u1 -= (x1 - cx1) / tw / 12
            va, vb = (row + .015) / 8 + .0, (row + 1) / 8 - .012
            uv = np.array([[u0, va], [u1, va], [u1, vb], [u0, vb], [u0, vb + .004], [u1, vb + .004], [u0, va], [u1, va]])
            VV.append(P)
            FF.append(f + off)
            UU.append(uv[f])
            off += 8
        if not VV:
            continue
        V, F, U = np.concatenate(VV), np.concatenate(FF), np.concatenate(UU)
        # +y runs down the slope: mirror to keep x right-handed
        b.add(mat, (V, F, U), p, r, col=col, uvkeep=True, tint=tint)


def hung_cloth(b, p, r, w, front, back, col, seed=0, stain=.5):
    """Work rag thrown over a line: pinched where it hangs, folds opening downwards, frayed uneven hem"""
    us = np.linspace(-.5, .5, 26)
    vs = np.concatenate([np.linspace(-1, -.04, 12), np.linspace(-.03, .03, 5), np.linspace(.04, 1, 14)])

    def fn(U, S):
        L = np.where(S > 0, front, back)
        t = np.abs(S)
        hem = 1 + .06 * noise(np.stack([U * 5, U * 0 + seed, U * 0], 1)) + .03 * U * (1 if seed % 2 else -1)
        a = np.minimum(t * L / .012, PI / 2)
        y = -np.maximum(0, t * L * hem - .012) + .006 * np.cos(a)
        z = np.sign(S) * .007 * np.sin(a)
        f = (np.sin(U * 21 + seed * 2.1 + t * 1.2) * .6 + np.sin(U * 37 + seed) * .3 + noise(np.stack([U * 6, t * 2, U * 0 + seed], 1)) * 1.2)
        z = z + f * .022 * t ** .6 + np.sign(S) * .010 * t
        x = U * w * (.80 + .16 * t) + noise(np.stack([U * 4, t * 3, U * 0 + seed + 5], 1)) * .012 * t
        return np.stack([x, y, z], 1)

    def cf(P):
        c = np.tile(srgb(col), (len(P), 1))
        n = noise(P, 14, seed) + .5 * noise(P, 40, seed)
        return c * (1 - stain * smooth(-.05, .35, n))[:, None] * (.85 + .3 * noise(P, 5, seed + 2))[:, None]
    b.add('g:cloth_static', surf(us, vs, fn), p, r, col=cf, double=True, ao=.8, dirt=.4)
