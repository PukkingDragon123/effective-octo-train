# Foliage card baker (headless Blender 4.2, Cycles CPU).
# Builds real 3D sprays of single scanned leaves (ambientCG / Poly Haven CC0 scans cut into sprites by
# cut_sprites.py) at true metric scale, and renders each one flat-lit from the front:
#   <card>_c.png  albedo + coverage alpha,  <card>_n.png  view-space normal,  <card>_z.png  depth
# pack_atlas.py turns them into public/assets/textures/foliage/foliage_world*.webp + src/world/foliageSlots.js.
#   blender -b --factory-startup -P bake_cards.py -- <sprites.json> <outdir> [card,card,...]
import bpy, sys, json, math, os, random
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
SPR = json.load(open(argv[0])); OUT = argv[1]; ONLY = argv[2].split(',') if len(argv) > 2 else None
os.makedirs(OUT, exist_ok=True)
V = Vector
BANANA = os.path.join(os.path.dirname(os.path.abspath(argv[0])), 'banana_blade.png')  # cut-free half blade of the project's banana photo
srgb = lambda *c: [(v / 255 / 12.92 if v <= 10 else ((v / 255 + .055) / 1.055) ** 2.4) for v in c]

# ------------------------------------------------------------------ mesh accumulator
class Acc:
    def __init__(s):
        s.v = []; s.f = []; s.uv = []; s.col = []; s.mi = []; s.mats = []
    def mat(s, k):
        if k not in s.mats: s.mats.append(k)
        return s.mats.index(k)
    def quadgrid(s, P, UV, col, mat):  # P[i][j], UV[i][j]
        b = len(s.v); ni = len(P); nj = len(P[0]); m = s.mat(mat)
        for r in P: s.v.extend(tuple(p) for p in r)
        for i in range(ni - 1):
            for j in range(nj - 1):
                s.f.append((b + i * nj + j, b + i * nj + j + 1, b + (i + 1) * nj + j + 1, b + (i + 1) * nj + j))
                s.uv.extend([UV[i][j], UV[i][j + 1], UV[i + 1][j + 1], UV[i + 1][j]]); s.col.extend([col] * 4); s.mi.append(m)

def rv(r, k=1.0): return V((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1))) * k

def leaf(A, r, setk, idx, base, d, n, L, target, jit=.28, wk=1.0, curl=.25, fold=.12, hue=.06, na=4, ac=2, tw=0.0):
    """One scanned leaf: base point, direction, up normal, length (m), target mean linear colour."""
    S = SPR[setk]; sp = S['sprites'][idx % len(S['sprites'])]
    d = d.normalized(); n = (n - d * n.dot(d)); n = n.normalized() if n.length > 1e-4 else d.orthogonal().normalized()
    s = d.cross(n).normalized()
    bx, by = sp['b']; tx, ty = sp['t']; hw = sp['hw']
    ax = (tx - bx, ty - by); ln = math.hypot(*ax); ux, uy = ax[0] / ln, ax[1] / ln
    px, py = -uy, ux  # right-hand perpendicular in image space (y down)
    W = L * hw / ln * wk
    c = curl * r.uniform(.5, 1.5) * (1 if r.random() < .8 else -.6); fo = fold * r.uniform(.3, 1.6); twa = tw * r.uniform(-1, 1)
    P = []; UV = []; p = base.copy(); dd = d.copy(); nn = n.copy()
    for i in range(na + 1):
        t = i / na; row = []; ur = []
        sd = Matrix.Rotation(twa * t, 3, dd) @ s if twa else s
        for j in range(ac + 1):
            f = j / ac * 2 - 1
            row.append(p + sd * (W * f) + nn * (abs(f) * W * fo))
            U = bx + ax[0] * t + px * hw * f; Vv = by + ax[1] * t + py * hw * f
            ur.append((U, 1 - Vv / S['ar']))
        P.append(row); UV.append(ur)
        a = -c / na; nd = dd * math.cos(a) + nn * math.sin(a); nn = nn * math.cos(a) - dd * math.sin(a); dd = nd
        p = p + dd * (L / na)
    m = sp['mean']; k = r.uniform(1 - jit, 1 + jit)
    lr = (target[0] * .3 + target[1] * .6 + target[2] * .1) / (m[0] * .3 + m[1] * .6 + m[2] * .1)
    g = [max(.45 * lr, min(1.9 * lr, target[q] / max(m[q], .002))) * k for q in range(3)]  # keep the scan's own hue noise
    h = r.uniform(-hue, hue); g[0] *= 1 + h * 2.2; g[2] *= 1 - h
    A.quadgrid(P, UV, (g[0], g[1], g[2], 1), ('leaf', setk))
    return p

def tube(A, r, pts, r0, r1, col, seg=6, mat=('stem',)):
    n = len(pts); P = []; UV = []; acc = 0
    for i, p in enumerate(pts):
        t = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized(); o = t.orthogonal().normalized(); b = t.cross(o)
        rad = r0 + (r1 - r0) * i / (n - 1); acc += (p - pts[i - 1]).length if i else 0
        P.append([p + (o * math.cos(a) + b * math.sin(a)) * rad for a in [k / seg * math.tau for k in range(seg + 1)]])
        UV.append([(k / seg * .6, acc * 4) for k in range(seg + 1)])
    A.quadgrid(P, UV, (*col, 1), mat)

def path(r, p, d, L, n, wob=.12, bend=None):
    pts = [p.copy()]; d = d.normalized()
    for i in range(n):
        d = d + rv(r, wob)
        if bend: d = d + bend * (1 / n)
        d.normalize(); p = p + d * (L / n); pts.append(p.copy())
    return pts

def at(pts, t):
    f = max(0, min(.9999, t)) * (len(pts) - 1); i = int(f); return pts[i].lerp(pts[i + 1], f - i), (pts[i + 1] - pts[i]).normalized()

Z = V((0, 0, 1))
def spray(A, r, H, W, leafsets, L, target, spacing, levels=2, nsub=9, ang=50, bark=(.10, .085, .065), zj=.35, droop=0., jit=.3, dead=.04,
          t0=.04, along=True, pair=False, whorl=0, curl=.25, wk=1., stem=.008, hue=.06, lfn=None, yellow=(.20, .165, .055), subk=1., fold=.12):
    """Planar leafy branch in XY, base at the origin, growing +Y; leaves alternate along the last two orders."""
    def put(p, d, side, scale=1.):
        k, idx = r.choice(leafsets); a = math.radians(ang * r.uniform(.75, 1.25)) * side
        dd = Matrix.Rotation(a, 3, 'Z') @ d; dd = V((dd.x, dd.y, dd.z * .5 + r.uniform(-zj, zj) - droop * r.random()))
        dd.y -= droop * r.uniform(.3, 1)
        n = (Z + rv(r, .55)).normalized(); tg = target
        q = r.random()
        if q < dead: tg = yellow
        leaf(A, r, k, idx, p + rv(r, .004), dd, n, L * scale * r.uniform(.7, 1.15), tg, jit=jit, curl=curl, wk=wk, hue=hue, fold=fold)
    def rec(p, d, ln, lev, rad):
        n = max(4, int(ln / .06)); pts = path(r, p, d, ln, min(n, 14), .10, V((0, .25 - droop, 0)))
        tube(A, r, pts, rad, max(.0012, rad * .4), [c * r.uniform(.7, 1.2) for c in bark], 5)
        if lev > 0:
            ns = max(2, int(round(nsub * (ln / H) ** .6)) if lev == levels else max(3, nsub - 3))
            for i in range(ns):
                t = t0 + (1 - t0) * (i + r.uniform(.1, .6)) / ns; q, dd = at(pts, t); sd = 1 if i % 2 else -1
                a = math.radians(r.uniform(34, 62)) * sd; nd = Matrix.Rotation(a, 3, 'Z') @ dd; nd.z += r.uniform(-zj, zj) * .8
                reach = W * .5 if lev == levels else W * .24
                sl = reach * (1.15 - .55 * t) * r.uniform(.75, 1.15) / max(.5, abs(math.sin(a)) + .15) * subk
                rec(q, nd, sl, lev - 1, rad * .55)
        if lev <= 1 or along:
            s = (.35 if lev == levels else .06) * ln; i = 0
            while s < ln:
                q, dd = at(pts, s / ln)
                if pair: put(q, dd, 1); put(q, dd, -1)
                else: put(q, dd, 1 if i % 2 else -1)
                s += spacing * r.uniform(.6, 1.4); i += 1
        q, dd = at(pts, .999)
        for w in (range(whorl) if whorl else [0]): put(q, dd, (r.uniform(-.5, .5) if not whorl else (w - (whorl - 1) / 2) * .9))
    rec(V((0, 0, 0)), V((r.uniform(-.1, .1), 1, 0)), H, levels, stem)

idx = lambda k, *i: [(k, j) for j in (i or range(len(SPR[k]['sprites'])))]
C = {}  # name -> (px w, px h, builder)
def card(name, w, h):
    def deco(fn): C[name] = (w, h, fn); return fn
    return deco

RAIN = srgb(86, 97, 56); FIG = srgb(66, 82, 42); DIP = srgb(88, 102, 56); TEAK = srgb(98, 108, 62); SMALL = srgb(88, 101, 54)
KAP = srgb(76, 98, 50); BAM = srgb(108, 116, 68); CRE = srgb(74, 95, 46); COCO = srgb(88, 99, 52); BAN = srgb(92, 116, 54)

for nm, sd in (('rainA', 11), ('rainB', 12)):
    @card(nm, 512, 512)
    def _(A, sd=sd):
        r = random.Random(sd)
        spray(A, r, 1.35, 1.7, idx('jacaranda'), .34, RAIN, .085, levels=1, nsub=11, ang=48, zj=.4, wk=1.0, curl=.5, jit=.3, stem=.011, hue=.05, dead=.03)
for nm, sd in (('figA', 21), ('figB', 22)):
    @card(nm, 512, 512)
    def _(A, sd=sd):
        r = random.Random(sd)
        spray(A, r, 1.15, 1.35, idx('island', 0, 1, 3, 4) + idx('LeafSet022', 1, 2, 5), .105, FIG, .034, levels=2, nsub=9, ang=55, zj=.5, curl=.35, dead=.03)
for nm, sd in (('diptA', 31), ('diptB', 32)):
    @card(nm, 512, 512)
    def _(A, sd=sd):
        r = random.Random(sd)
        spray(A, r, 1.4, 1.7, idx('LeafSet014') + idx('LeafSet024', 0, 1, 2, 4, 5), .17, DIP, .062, levels=2, nsub=7, ang=52, zj=.45, curl=.35, dead=.05, wk=.88)
for nm, sd in (('teakA', 41), ('teakB', 42)):
    @card(nm, 512, 512)
    def _(A, sd=sd):
        r = random.Random(sd)
        spray(A, r, 1.35, 1.5, idx('LeafSet018', 0, 1, 2), .34, TEAK, .15, levels=1, nsub=6, ang=62, zj=.45, curl=.55, pair=True, wk=1.0, dead=.05, stem=.012, yellow=srgb(126, 108, 66))
for nm, sd in (('smallA', 51), ('smallB', 52)):
    @card(nm, 512, 512)
    def _(A, sd=sd):
        r = random.Random(sd)
        spray(A, r, .98, 1.15, idx('LeafSet024'), .06, SMALL, .021, levels=2, nsub=10, ang=55, zj=.5, curl=.3, dead=.05, stem=.006)
@card('kapok', 512, 512)
def _(A):
    r = random.Random(61)
    def lf(): pass
    H = 1.2
    pts = path(r, V((0, 0, 0)), V((.05, 1, 0)), H, 10, .08); tube(A, r, pts, .011, .004, (.12, .1, .08), 6)
    for i in range(13):
        q, d = at(pts, .15 + .85 * i / 12); sd = 1 if i % 2 else -1; a = math.radians(r.uniform(30, 65)) * sd
        nd = Matrix.Rotation(a, 3, 'Z') @ d; nd.z += r.uniform(-.4, .4); ln = r.uniform(.25, .62) * (1.15 - i / 26)
        s = path(r, q, nd, ln, 6, .08); tube(A, r, s, .006, .002, (.12, .1, .08), 5)
        for t in (.45, .75, 1.):
            p, dd = at(s, t); pd = (dd + rv(r, .8)).normalized(); e = p + pd * r.uniform(.06, .14); tube(A, r, [p, p.lerp(e, .5), e], .0018, .0012, (.1, .12, .05), 4)
            # palmate leaf: sprite centre is the petiole, so draw it as two halves (up and mirrored down)
            n = (Z + rv(r, .5)).normalized(); u = (pd + V((0, .2, 0))).normalized(); palm(A, r, e, u, n, r.uniform(.17, .24), KAP)
def palm(A, r, c, u, n, R, target):
    S = SPR['pachira']; sp = S['sprites'][r.randrange(3)]; n = (n - u * n.dot(u)).normalized(); s = u.cross(n)
    cx, cy = sp['b']; k = r.uniform(.75, 1.3); g = [target[q] / max((.040, .078, .022)[q], .004) * k for q in range(3)]
    ext = (cy - sp['t'][1]); sc = R / ext; P = []; UV = []
    for i in range(4):  # polar disc around the petiole: never reaches the neighbouring scans
        row = []; ur = []
        for j in range(15):
            a = j / 14 * math.tau; rr = i / 3 * ext * 1.0; x = math.sin(a) * rr * .70; y = math.cos(a) * rr * (1.03 if math.cos(a) > 0 else .47)
            q = c + s * (x * sc) + u * (y * sc) - n * ((x * x + y * y) * sc * sc / R * .45)
            row.append(q); ur.append((cx + x, 1 - (cy - y)))
        P.append(row); UV.append(ur)
    A.quadgrid(P, UV, (*g, 1), ('leaf', 'pachira'))
for nm, sd in (('bambooA', 71), ('bambooB', 72)):
    @card(nm, 512, 512)
    def _(A, sd=sd):
        r = random.Random(sd); sets = idx('LeafSet013', 3, 4) + idx('shrub02', 3, 4, 5) + idx('Foliage006', 1, 2)
        for b in range(5):  # a node throws several thin arching branchlets with drooping leaves in fans
            a = (b - 2) * .3 + r.uniform(-.1, .1); s = path(r, V((0, 0, 0)), V((math.sin(a), math.cos(a), r.uniform(-.3, .3))), r.uniform(.75, 1.1), 12, .05, V((0, -.25, 0)))
            tube(A, r, s, .0035, .0012, (.2, .2, .09), 4)
            for i in range(14):
                q, d = at(s, .1 + .9 * i / 13); sd2 = 1 if i % 2 else -1
                nd = Matrix.Rotation(math.radians(r.uniform(20, 50)) * sd2, 3, 'Z') @ d; w = path(r, q, nd, r.uniform(.08, .2), 3, .05); tube(A, r, w, .0014, .0008, (.2, .2, .09), 3)
                for k in range(6):
                    p, dd = at(w, k / 5); ld = Matrix.Rotation(math.radians(r.uniform(-45, 45)), 3, 'Z') @ dd; ld.y -= r.uniform(.3, 1.0); ld.z += r.uniform(-.3, .3)
                    st, ii = r.choice(sets); leaf(A, r, st, ii, p, ld, (Z + rv(r, .6)), r.uniform(.13, .23), BAM if r.random() > .07 else srgb(150, 134, 80), jit=.3, curl=.4, wk=.52 if st == 'LeafSet013' else .85)
for nm, sd, st, L, tg in (('shrubA', 81, 'shrub04', .06, srgb(84, 96, 56)), ('shrubB', 82, 'LeafSet022', .10, srgb(74, 92, 46))):
    @card(nm, 512, 512)
    def _(A, sd=sd, st=st, L=L, tg=tg):
        r = random.Random(sd); sets = idx('shrub04', 0, 1, 4, 5, 6, 7) if st == 'shrub04' else idx('LeafSet022', 1, 2, 3, 5)
        for b in range(4):
            r2 = random.Random(sd * 7 + b); B = Acc(); spray(B, r2, .8, .55, sets, L, tg, L * .36, levels=1, nsub=8, ang=50, zj=.5, dead=.06, stem=.005)
            M = Matrix.Rotation((b - 1.5) * -.38, 3, 'Z'); off = V(((b - 1.5) * .05, 0, r2.uniform(-.08, .08)))
            B.v = [tuple(M @ V(v) + off) for v in B.v]; o = len(A.v); remap = [A.mat(m) for m in B.mats]
            A.v += B.v; A.f += [tuple(i + o for i in f) for f in B.f]; A.uv += B.uv; A.col += B.col; A.mi += [remap[m] for m in B.mi]
@card('lush', 512, 512)
def _(A):
    r = random.Random(91); spray(A, r, 1.15, 1.35, idx('LeafSet022') + idx('island', 2, 5), .14, srgb(82, 98, 48), .05, levels=2, nsub=7, ang=52, zj=.45, curl=.35, dead=.1, wk=.95)

def mat_card(A, sd, w, h, n, L, sets, tg, lift=.12):
    r = random.Random(sd); pts = []
    for s in range(9):  # runners
        y0 = r.uniform(-.1, 1) * h; p = V((r.uniform(-.5, .5) * w * .7, y0 * .8, r.uniform(0, .03))); a = r.uniform(0, math.tau)
        q = path(r, p, V((math.cos(a), math.sin(a), 0)), r.uniform(.5, 1.0) * w * .7, 16, .22); q = [V((v.x, v.y, r.uniform(0, .03))) for v in q if math.hypot(v.x / w * 2, v.y / h * 2 - 1) < .95]
        if len(q) < 4: continue
        tube(A, r, q, .0028, .0016, (.11, .1, .045), 4); pts += q
    for i in range(n):
        for _ in range(30):
            x = r.uniform(-.5, .5); y = r.uniform(0, 1); d = math.hypot(x * 2, y * 2 - 1); a = math.atan2(y * 2 - 1, x * 2)
            if d < .8 + .13 * math.sin(a * 3 + sd) + .09 * math.sin(a * 7 + sd * 2) - r.random() * .18: break
        z = r.random() ** 1.5 * lift; k, ii = r.choice(sets); a = r.uniform(0, math.tau)
        ld = V((math.cos(a), math.sin(a) - .55, r.uniform(-.15, .35))); q = V((x * w, y * h, z))
        leaf(A, r, k, ii, q, ld, Z + rv(r, .45), L * r.uniform(.55, 1.2), tg if r.random() > .025 else srgb(122, 106, 58), jit=.32, curl=.3, fold=.18)
@card('matA', 512, 512)
def _(A): mat_card(A, 101, 1.25, 1.25, 300, .115, idx('LeafSet023') + idx('LeafSet004'), CRE)
@card('matB', 512, 512)
def _(A): mat_card(A, 105, 1.1, 1.1, 420, .07, idx('LeafSet004') + idx('LeafSet024'), srgb(80, 92, 48), .09)
@card('herb', 512, 512)
def _(A): mat_card(A, 109, .7, .7, 420, .042, idx('LeafSet004', 0, 1, 2, 5) + idx('LeafSet024', 0, 1, 2), srgb(72, 88, 44), .06)

def hang(A, sd, w, h, n, L, sets, tg, dens):
    r = random.Random(sd)
    for s in range(n):
        x = (s + r.uniform(.2, .8)) / n - .5; ln = h * (r.uniform(.45, 1.) if abs(x) > .25 else r.uniform(.75, 1.))
        p = path(r, V((x * w * .9, h, r.uniform(-.1, .1))), V((r.uniform(-.06, .06), -1, 0)), ln, 26, .07, V((0, -.8, 0)))
        tube(A, r, p, .004, .0015, (.09, .075, .05), 4); st = r.uniform(0, .1) * ln
        k = 0
        while st < ln:
            q, d = at(p, st / ln); sd2 = 1 if k % 2 else -1; se, ii = r.choice(sets)
            ld = V((sd2 * r.uniform(.4, 1.1), -r.uniform(.3, 1.), r.uniform(-.2, .5)))
            leaf(A, r, se, ii, q + V((sd2 * .01, 0, 0)), ld, Z + rv(r, .5), L * r.uniform(.55, 1.15) * (1.1 - .45 * st / ln), tg if r.random() > .025 else srgb(122, 106, 58), jit=.32, curl=.35)
            st += dens * r.uniform(.5, 1.5); k += 1
@card('hangA', 512, 1024)
def _(A): hang(A, 121, 1.1, 2.3, 12, .10, idx('LeafSet023') + idx('LeafSet004'), CRE, .045)
@card('hangB', 512, 1024)
def _(A): hang(A, 125, 1.1, 2.4, 10, .055, idx('LeafSet024') + idx('shrub04', 0, 5, 6), srgb(82, 92, 50), .035)
@card('roots', 256, 1024)
def _(A):  # banyan aerial roots: bundles of thin tapering fibres
    r = random.Random(131); w, h = .75, 3.0
    for s in range(26):
        x = (r.random() - .5) * w * .8; ln = h * r.uniform(.35, 1) ** .7
        p = path(r, V((x, h, r.uniform(-.1, .1))), V((0, -1, 0)), ln, 22, .035, V((0, -.6, 0))); k = r.uniform(.7, 1.3)
        tube(A, r, p, r.uniform(.004, .011), .002, (.15 * k, .12 * k, .088 * k), 5)
        if r.random() < .7:
            for q in range(r.randint(2, 5)):
                a, d = at(p, r.uniform(.4, .98)); tube(A, r, path(r, a, V((r.uniform(-.3, .3), -1, 0)), r.uniform(.1, .5), 8, .06), .0025, .001, (.17 * k, .12 * k, .08 * k), 4)

for nm, i in (('fernA', 3), ('fernB', 0)):
    @card(nm, 256, 1024)
    def _(A, i=i):
        r = random.Random(i); leaf(A, r, 'fern', i, V((0, 0, 0)), V((0, 1, 0)), Z, .85, srgb(74, 92, 44), jit=0, curl=0, fold=0, hue=0, na=6)
@card('treefern', 512, 1024)
def _(A):  # Cyathea frond: bipinnate, pinnae are small scanned fronds
    r = random.Random(141); H = 1.9; p = [V((0, H * i / 20, 0)) for i in range(21)]; tube(A, r, p, .012, .003, (.10, .08, .04), 6)
    n = 26
    for i in range(n):
        t = .1 + .9 * i / n; q = V((0, H * t, 0)); prof = math.sin(min(1, t * 1.05 + .12) * math.pi) ** .6
        for sd in (-1, 1):
            leaf(A, r, 'fern', r.choice([0, 2, 3]), q, V((sd, .38 + t * .5, r.uniform(-.12, .05))), Z + V((0, .2, 0)), .5 * prof * r.uniform(.92, 1.06) + .04, srgb(78, 96, 46), jit=.15, curl=.35, wk=1.25, hue=.03, na=5)
def frond(A, sd, H, LL, n, tg, dead=False):
    r = random.Random(sd); p = [V((0, H * i / 30, 0)) for i in range(31)]
    tube(A, r, p, .026, .005, srgb(140, 134, 78) if not dead else srgb(120, 92, 60), 7)
    for i in range(n):
        t = .1 + .895 * i / n; prof = min(1, .45 + t * 2.2) * (1 - max(0, t - .55) / .45 * .62)
        for sd2 in (-1, 1):
            if r.random() < (.03 if not dead else .25): continue
            ang = math.radians(62 - 34 * t + r.uniform(-5, 5)); d = V((sd2 * math.sin(ang), math.cos(ang), r.uniform(-.25, .12)))
            if dead: d = V((sd2 * math.sin(ang) * r.uniform(.25, .9), math.cos(ang) * .6 + r.uniform(-.1, .3), r.uniform(-.4, .4)))
            st, ii = r.choice(idx('Foliage001', 0, 1, 2, 4, 5) + idx('Foliage008', 0, 3, 4))
            q = V((sd2 * .012, H * t, 0)); L = LL * prof * r.uniform(.88, 1.08)
            leaf(A, r, st, ii, q, d, Z + rv(r, .35), L, tg if r.random() > .06 else srgb(150, 130, 72), jit=.25, curl=.45 if not dead else .9, wk=2.0 if st == 'Foliage001' else 1.15, fold=.35, hue=.05, na=6, tw=.5 if not dead else 2.)
@card('coco', 512, 2048)
def _(A): frond(A, 151, 4.4, .92, 112, COCO)
@card('cocoDead', 256, 1024)
def _(A): frond(A, 155, 3.4, .62, 58, srgb(128, 100, 66), True)
def fan(A, sd, R, n, tg, dead):
    """Borassus blade: folded segments fused for the inner half, free tapering tips; vein photo runs along each segment."""
    r = random.Random(sd); st = srgb(120, 116, 66) if not dead else srgb(110, 86, 58)
    tube(A, r, [V((0, -.5 * R + .5 * R * i / 6, -.01)) for i in range(7)], .024, .015, st, 7); span = math.radians(292)
    for i in range(n):
        a0 = (i / n - .5) * span; a1 = ((i + 1) / n - .5) * span; am = (a0 + a1) / 2; L = R * (1.02 - .16 * (abs(am) / 2.55) ** 2) * r.uniform(.93, 1.05); split = r.uniform(.42, .56)
        nr = 13; P = []; UV = []; bend = r.gauss(0, .10) + (r.uniform(-.5, .9) if dead else 0); dz = r.uniform(-.05, .08) - (r.uniform(.1, .5) if dead else 0); u = r.uniform(.05, .8); tip = r.uniform(.8, 1.0)
        for q in range(nr + 1):
            t = q / nr; rr = .012 + t * L; wd = (a1 - a0) / 2 * 1.01
            if t > split: k = (t - split) / (1 - split); wd = max(.0008 / rr, wd * split / t * (1 - k ** 1.7) * .97)
            row = []; ur = []
            bk = max(0, t - split) ** 1.6
            for j in (-1, 0, 1):
                a = am + j * wd + bend * bk; z = (.016 if j == 0 else -.004) * min(1, t * 3) - dz * bk * R - .10 * t * t * R
                row.append(V((math.sin(a) * rr, math.cos(a) * rr - (bk * R * .8 * abs(bend) if dead else 0), z))); ur.append((.03 + .9 * t * tip, u + (j + 1) * .06))
            P.append(row); UV.append(ur)
        k = r.uniform(.8, 1.2); g = [tg[c] / MEANB[c] * k for c in range(3)]
        if r.random() < .07: g = [g[0] * 1.5, g[1] * 1.05, g[2]]
        A.quadgrid(P, UV, (*g, 1), ('banana',))
        tube(A, r, [P[q][1] + V((0, 0, .001)) for q in range(0, nr, 2)], .0028, .0008, [c * k for c in srgb(126, 128, 84)] if not dead else st, 4)
@card('fan', 1024, 1024)
def _(A): fan(A, 161, .82, 54, srgb(84, 98, 60), False)
@card('fanDead', 512, 512)
def _(A): fan(A, 165, .75, 40, srgb(122, 98, 68), True)

def pp(x): x = x % 2.; return x if x < 1 else 2 - x
def banana(A, sd, H, W, tears, dead):
    """Musa blade: long oblong outline, midrib, torn along the lateral veins into drooping strips."""
    r = random.Random(sd); tg = BAN if not dead else srgb(118, 90, 58)
    prof = lambda t: W * .5 * min(1, (max(0, t) / .16) ** .5) * min(1, (max(0, 1.0 - t) / .34) ** .62) * (1 - .06 * abs(t - .45))
    rib = [V((.01 * math.sin(i * .16), H * i / 40, .006)) for i in range(41)]; tube(A, r, rib, .014, .003, srgb(138, 142, 88) if not dead else srgb(110, 84, 54), 7)
    for sd2 in (-1, 1):
        cuts = [0]; t = 0
        while t < 1:
            t += (r.uniform(.05, .2) if r.random() > tears else r.uniform(.007, .035)); cuts.append(min(1, t))
        for a, b in zip(cuts, cuts[1:]):
            if dead and r.random() < .12: continue
            w = b - a; nar = w < .045; drop = r.uniform(-.02, .05) * (1.5 if nar else .5) + (r.uniform(0, .3) if dead else 0); lift = r.uniform(-.04, .01)
            short = r.uniform(.7, 1) if (nar and r.random() < .5) or dead else r.uniform(.93, 1.0)
            nx = 10; ny = max(2, int(w * 70)); P = []; UV = []; gap = min(.0035, w * .12); pinch = r.uniform(.2, .8) if nar else r.uniform(.0, .12); u0 = r.random() * 2; ph = r.random() * 6
            for i in range(ny + 1):
                e = i / ny; tt = a + gap + (w - 2 * gap) * e; row = []; ur = []
                for j in range(nx + 1):
                    f = j / nx; te = tt + ((a + b) / 2 - tt) * pinch * f ** 3  # strips taper toward the torn end
                    mg = 1 + (.03 * math.sin(tt * 47 + ph) + .02 * math.sin(tt * 113 + ph)) * f
                    x = f * prof(te) * short * mg; y = H * te + x * .28 - drop * f * f * H * .25 + (te - (a + b) / 2) * H * -(.05 + .2 * nar) * f
                    z = lift * f * f + .02 * math.sin(f * 3.1) * (1 if not dead else -2) + (.05 * math.sin(tt * 60) * f if dead else .006 * math.sin(tt * 90) * f)
                    row.append(V((sd2 * x, y, z))); ur.append((.01 + f * .97 * (prof(te) / (W * .5)) , 1 - (.01 + .98 * pp(u0 + (tt - a) * H / .75))))
                P.append(row); UV.append(ur)
            k = r.uniform(.8, 1.18); g = [tg[q] / MEANB[q] * k for q in range(3)]
            if not dead and r.random() < .1: g = [g[0] * 1.45, g[1] * 1.08, g[2] * .9]
            A.quadgrid(P, UV, (*g, 1), ('banana',))
@card('bananaA', 512, 1536)
def _(A): banana(A, 171, 2.35, .66, .30, False)
@card('bananaB', 512, 1536)
def _(A): banana(A, 175, 2.2, .62, .72, False)
@card('bananaDead', 512, 1024)
def _(A): banana(A, 179, 1.8, .5, .8, True)
for nm, i in (('taroA', 0), ('taroB', 3)):
    @card(nm, 512, 512)
    def _(A, i=i):
        r = random.Random(i); leaf(A, r, 'potted', {0: 0, 3: 3}[i], V((0, 0, 0)), V((0, 1, 0)), Z, .62, srgb(78, 98, 54), jit=0, curl=0, fold=0, hue=0)
@card('ginger', 256, 1024)
def _(A):
    r = random.Random(5); leaf(A, r, 'LeafSet018', 2, V((0, 0, 0)), V((0, 1, 0)), Z, .42, srgb(82, 102, 48), jit=0, curl=0, fold=0, hue=0, wk=.55)

def tuft(A, sd, w, h, n, tg, seeds=0, dry=.12, broad=1.):
    r = random.Random(sd); sets = idx('Foliage001') + idx('Foliage006', 1, 2, 4, 5, 6) + idx('Foliage008', 2, 3)
    for i in range(n):
        x = max(-.55, min(.55, r.gauss(0, .3))) * w * .42; a = x / w * 1.5 + r.gauss(0, .24); L = h * r.uniform(.45, 1.08); k, ii = r.choice(sets)
        d = V((math.sin(a), math.cos(a), r.uniform(-.25, .25)))
        q = r.random(); t = tg if q > dry else srgb(148, 128, 84)
        leaf(A, r, k, ii, V((x * .6, -.02, r.uniform(-.06, .06))), d, Z + rv(r, .7), L, t, jit=.35, curl=r.uniform(.1, 1.0), wk=(1.5 if k != 'Foliage008' else .8) * broad, fold=.3, na=7, hue=.08, tw=.9)
    for i in range(seeds):
        x = r.gauss(0, .25) * w * .4; a = x / w * 1.2 + r.gauss(0, .15)
        leaf(A, r, 'Foliage002', r.randrange(4), V((x * .6, 0, r.uniform(-.05, .05))), V((math.sin(a), math.cos(a), 0)), Z, h * r.uniform(.85, 1.15), srgb(156, 140, 104), jit=.2, curl=.35, na=6)
@card('cogon', 1024, 1024)
def _(A): tuft(A, 181, 1.35, 1.35, 210, srgb(94, 104, 58), 9, .2, .8)
@card('tuftA', 512, 512)
def _(A): tuft(A, 185, .6, .5, 130, srgb(84, 98, 50), 0, .14, .75)
@card('tuftB', 512, 512)
def _(A): tuft(A, 189, .55, .42, 120, srgb(98, 100, 60), 4, .35, .7)
def twigs(A, sd):
    r = random.Random(sd)
    def rec(p, d, ln, rad, lev):
        s = path(r, p, d, ln, 9, .16); tube(A, r, s, rad, rad * .35, [c * r.uniform(.8, 1.2) for c in (.16, .14, .115)], 5)
        if lev:
            for i in range(6 if lev == 2 else 4):
                q, dd = at(s, .2 + .75 * (i + r.random() * .7) / (6 if lev == 2 else 4)); a = math.radians(r.uniform(28, 65)) * (1 if i % 2 else -1)
                nd = Matrix.Rotation(a, 3, 'Z') @ dd; nd.z += r.uniform(-.3, .3); rec(q, nd, ln * r.uniform(.38, .62), rad * .55, lev - 1)
        elif r.random() < .12:
            leaf(A, r, 'LeafSet011', r.randrange(6), s[-1], V((0, -1, .2)), Z + rv(r, .5), .08, srgb(110, 80, 56), jit=.3, curl=.8)
    rec(V((0, 0, 0)), V((.05, 1, 0)), 1.3, .013, 3 if sd % 2 else 2)
@card('twigsA', 512, 512)
def _(A): twigs(A, 191)
@card('twigsB', 512, 512)
def _(A): twigs(A, 197)
def litter(A, sd, w, n, pw=.55):
    r = random.Random(sd)
    for i in range(n):
        a = r.uniform(0, math.tau); q = r.random() ** pw; q *= 1 + .18 * math.sin(a * 3 + sd) + .1 * math.sin(a * 5)
        p = V((math.cos(a) * q * w * .42, math.sin(a) * q * w * .42 + w / 2, r.uniform(0, .05))); b = r.uniform(0, math.tau)
        big = r.random() < .16; k, ii = r.choice(idx('LeafSet018')) if big else r.choice(idx('LeafSet011') + idx('LeafSet008') + idx('weed'))
        t = r.choice([srgb(112, 78, 52), srgb(92, 66, 46), srgb(130, 98, 62), srgb(76, 58, 44), srgb(120, 100, 74)])
        leaf(A, r, k, ii, p, V((math.cos(b), math.sin(b), r.uniform(-.1, .2))), Z + rv(r, .35), (r.uniform(.2, .28) if big else r.uniform(.07, .13)), t, jit=.3, curl=r.uniform(-.7, .9), wk=.8 if big else 1)
    for i in range(int(n * .09)):
        p = V((r.uniform(-.36, .36) * w, r.uniform(.14, .86) * w, .05)); b = r.uniform(0, math.tau)
        tube(A, r, path(r, p, V((math.cos(b), math.sin(b), 0)), r.uniform(.1, .32), 7, .14), .004, .0015, (.13, .105, .08), 5)
@card('litterA', 1024, 1024)
def _(A): litter(A, 201, 1.3, 330)
@card('litterB', 512, 512)
def _(A): litter(A, 207, .8, 70)
@card('litterC', 512, 512)
def _(A): litter(A, 213, 1.5, 34, .45)  # scattered single leaves for the tarmac

# ------------------------------------------------------------------ render
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 16; sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False
sc.cycles.transparent_max_bounces = 96; sc.cycles.max_bounces = 0; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.25
sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
sc.world = bpy.data.worlds.new('w')
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.type = 'ORTHO'; sc.collection.objects.link(cam); sc.camera = cam
_im = {}
def img(p, cs):
    if (p, cs) not in _im:
        i = bpy.data.images.load(p); i.colorspace_settings.name = cs; i.alpha_mode = 'CHANNEL_PACKED'; _im[(p, cs)] = i
    return _im[(p, cs)]
b = img(BANANA, 'sRGB'); px = np.array(b.pixels[:], np.float32).reshape(b.size[1], b.size[0], 4); s = b.size[0]
q = px[..., :3]; MEANB = [float(v) for v in (np.where(q <= .04045, q / 12.92, ((q + .055) / 1.055) ** 2.4)).mean((0, 1))]
print('banana mean', MEANB)
def material(key, mode):
    m = bpy.data.materials.new(f'{key}_{mode}'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links; N.clear()
    out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'uv'
    tex = None; alpha = None
    if key[0] == 'leaf':
        S = SPR[key[1]]; tex = N.new('ShaderNodeTexImage'); tex.image = img(S['color'], 'sRGB'); al = N.new('ShaderNodeTexImage'); al.image = img(S['alpha'], 'Non-Color')
        for t in (tex, al): t.extension = 'CLIP'; Lk.new(uv.outputs[0], t.inputs[0])
        alpha = al.outputs[0]
    elif key[0] == 'banana':
        tex = N.new('ShaderNodeTexImage'); tex.image = img(BANANA, 'sRGB'); Lk.new(uv.outputs[0], tex.inputs[0])
    if mode == 'c':
        vc = N.new('ShaderNodeVertexColor'); vc.layer_name = 'col'
        if tex:
            mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; Lk.new(tex.outputs[0], mx.inputs[6]); Lk.new(vc.outputs[0], mx.inputs[7]); Lk.new(mx.outputs[2], em.inputs[0])
        else:
            nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 60; r = N.new('ShaderNodeMapRange'); r.inputs[3].default_value = .55; r.inputs[4].default_value = 1.5
            tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs[3].default_value = (1, .12, 1); Lk.new(tc.outputs['Object'], mp.inputs[0]); Lk.new(mp.outputs[0], nz.inputs[0]); Lk.new(nz.outputs[0], r.inputs[0])
            mx = N.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; Lk.new(vc.outputs[0], mx.inputs[0]); Lk.new(r.outputs[0], mx.inputs['Scale']); Lk.new(mx.outputs[0], em.inputs[0])
    elif mode == 'n':
        g = N.new('ShaderNodeNewGeometry'); src = g.outputs['Normal']
        if key[0] == 'leaf' and os.path.exists(SPR[key[1]]['normal']):
            nm = N.new('ShaderNodeNormalMap'); nm.uv_map = 'uv'; nm.inputs[0].default_value = .8; t2 = N.new('ShaderNodeTexImage'); t2.image = img(SPR[key[1]]['normal'], 'Non-Color'); Lk.new(uv.outputs[0], t2.inputs[0]); Lk.new(t2.outputs[0], nm.inputs[1]); src = nm.outputs[0]
        # orthographic front view: camera axes = world axes; face the camera
        sx = N.new('ShaderNodeSeparateXYZ'); Lk.new(src, sx.inputs[0]); sg = N.new('ShaderNodeMath'); sg.operation = 'SIGN'; Lk.new(sx.outputs[2], sg.inputs[0])
        v1 = N.new('ShaderNodeVectorMath'); v1.operation = 'SCALE'; Lk.new(src, v1.inputs[0]); Lk.new(sg.outputs[0], v1.inputs['Scale'])
        v2 = N.new('ShaderNodeVectorMath'); v2.operation = 'MULTIPLY_ADD'; v2.inputs[1].default_value = (.5, .5, .5); v2.inputs[2].default_value = (.5, .5, .5); Lk.new(v1.outputs[0], v2.inputs[0]); Lk.new(v2.outputs[0], em.inputs[0])
    else:
        g = N.new('ShaderNodeNewGeometry'); sx = N.new('ShaderNodeSeparateXYZ'); Lk.new(g.outputs['Position'], sx.inputs[0]); r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = -.5; r.inputs[2].default_value = .5; Lk.new(sx.outputs[2], r.inputs[0]); Lk.new(r.outputs[0], em.inputs[0])
    if alpha:
        tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader'); Lk.new(alpha, mix.inputs[0]); Lk.new(tr.outputs[0], mix.inputs[1]); Lk.new(em.outputs[0], mix.inputs[2]); Lk.new(mix.outputs[0], out.inputs[0])
    else: Lk.new(em.outputs[0], out.inputs[0])
    return m
_mc = {}
def getmat(k, mode):
    if (k, mode) not in _mc: _mc[(k, mode)] = material(k, mode)
    return _mc[(k, mode)]
meta = {}
for name, (w, h, fn) in C.items():
    if ONLY and name not in ONLY: continue
    A = Acc(); fn(A); vs = np.array([tuple(v) for v in A.v], np.float32)
    lo = vs.min(0); hi = vs.max(0); pad = 1 + 8 / min(w, h) * 1.5
    bw = max(hi[0], -lo[0]) * 2 * pad; y0 = lo[1]; bh = (hi[1] - lo[1]) * pad; asp = w / h
    W = max(bw, bh * asp); H = W / asp; cy = (lo[1] + hi[1]) / 2
    if hi[1] > .2 and lo[1] > -.12 * (hi[1]): cy = lo[1] - .006 * H + H / 2 if H > (hi[1] - lo[1]) * pad else cy
    me = bpy.data.meshes.new(name); me.from_pydata(A.v, [], A.f); u = me.uv_layers.new(name='uv'); u.data.foreach_set('uv', np.array(A.uv, np.float32).ravel())
    ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.array(A.col, np.float32).ravel())
    me.polygons.foreach_set('material_index', A.mi); me.polygons.foreach_set('use_smooth', [True] * len(A.f)); ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    cam.location = (0, cy, 5); cam.data.ortho_scale = max(W, H); sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.resolution_percentage = 100
    for mode in 'cnz':
        me.materials.clear()
        for k in A.mats: me.materials.append(getmat(k, mode))
        me.polygons.foreach_set('material_index', A.mi)
        sc.view_settings.view_transform = 'Standard' if mode == 'c' else 'Raw'; sc.render.filepath = f'{OUT}/{name}_{mode}.png'; bpy.ops.render.render(write_still=True)
    meta[name] = dict(px=[w, h], m=[round(W, 4), round(H, 4)], base=round((0 - (cy - H / 2)) / H, 4)); json.dump(meta[name], open(f'{OUT}/{name}.json', 'w'))
    bpy.data.objects.remove(ob); print('CARD', name, len(A.f), 'faces', meta[name], flush=True)
