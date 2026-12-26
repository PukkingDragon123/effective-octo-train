# hair.py <work dir>: hair as strand cards. Guides grow from the scalp (comb field, gravity, stiffness, head and shoulder
# collision), each becomes a ribbon mapped on one shared strand atlas that is rasterised from modelled strands.
#   work/hair_atlas.webp  R strand tone, G strand id, A coverage; 8 columns: 0-1 dense, 2-3 medium, 4 sparse, 5 flyaway, 6-7 short tufts
#   work/hair_<style>.npz pos uv tris bi bw si sw   (added to the pack by pack.py)
import sys, numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as G
from PIL import Image
from mhdata import *
F = sys.argv[1]; only = sys.argv[2:]; p = Pack(); rng = np.random.default_rng(3)
S, CW = 1024, 128
def atlas():
    cov, idm = np.zeros((S, S), np.float32), np.zeros((S, S), np.float32); tone = np.zeros((S, S), np.float32)
    spec = [(150, .97, 1.5, .55), (120, .95, 1.6, .75), (62, .9, 1.7, .9), (54, .86, 1.7, .9), (20, .8, 1.6, 1.), (5, .75, 1.4, 1.), (36, .85, 1.5, .85), (16, .85, 1.4, .95)]
    for c, (n, spread, wd, br) in enumerate(spec):
        A, B = [], []; short = c > 5; clumps = rng.uniform(-.8, .8, 5 if c < 2 else 4)
        for i in range(n):
            x0 = rng.uniform(-1, 1) * spread; k = clumps[np.argmin(np.abs(clumps - x0 * .9))]; t = np.linspace(0, 1, 26); L = rng.uniform(.72, 1.0) if not short else rng.uniform(.3, 1.0)
            conv = (.55 if c < 4 else .2) * t ** 1.8 * rng.uniform(.4, 1.1); x = x0 * (1 - conv) + k * conv * .9 + .05 * np.sin(t * rng.uniform(3, 9) + rng.uniform(0, 6)) * t + rng.normal(0, .06) * t ** 2 + (rng.normal(0, .3) * t ** 1.5 if short or c == 5 else 0)
            px = c * CW + CW / 2 + np.clip(x, -1, 1) * (CW / 2 - 5); w = wd * rng.uniform(.75, 1.25) * (1 - .8 * t ** 3); z = rng.random(); tn = br * (.25 + .75 * z) * rng.uniform(.7, 1.15) * (.72 + .28 * np.clip(t * 5, 0, 1)); y = 3 + t * L * (S - 8)
            A.append(np.c_[px, y, w, np.clip(tn, 0, 1), np.full(26, z)]); B.append(np.c_[px, y, w, np.full(26, rng.random()), np.full(26, z)])
        c0, t0, _ = strands(A, S, S); c1, t1, _ = strands(B, S, S); cov = np.maximum(cov, c0); tone = np.where(c0 > 0, t0, tone); idm = np.where(c1 > 0, t1, idm)
    fill = lambda a: np.where(cov > .02, a, sum(G(a * cov, s) for s in (2, 8, 30)) / (sum(G(cov, s) for s in (2, 8, 30)) + 1e-4))
    im = np.dstack([fill(tone), fill(idm), np.zeros((S, S)), np.clip(cov, 0, 1)]); Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8), 'RGBA').save(F + '/work/hair_atlas.webp', quality=86, alpha_quality=90, method=6, exact=True)
if not only: atlas()
# ------------------------------------------------------------------ scalp and collision surface (metres, body B0)
b0 = p.b0; T0 = p.base; br = b0[p.lm['brow']]; top = b0[p.lm['top']]; ear = b0[p.lm['earL']]
t2, P2, _ = loop_sub(T0, b0, b0); P2[:len(b0)] = b0; N2 = vnormals(P2, t2); kv = (P2[:, 1] > 1.05) & (np.abs(P2[:, 0]) < .165);  # no arms: they hang down in the game
P2, N2 = P2[kv], N2[kv]; kd = cKDTree(P2)
# the head without its ears: combed-back hair lies on the skull behind and over them, it does not climb the ear
_q = np.linalg.norm(P2 * [0, 1, 1] - ear * [0, 1, 1], axis=1) < .052; _k = ~(_q & (np.abs(P2[:, 0]) > .0745)); P2_, N2_, kd_ = P2, N2, kd; P3 = P2[_k]
N3 = np.where(_q[_k][:, None], np.c_[np.sign(P3[:, 0]), np.zeros(len(P3)), np.full(len(P3), -.12)], N2[_k]); N3 = N3 / (np.linalg.norm(N3, axis=1, keepdims=True) + 1e-9); kd3 = cKDTree(P3)
def surf(x):
    d, j = kd.query(x, k=5, workers=4); w = 1 / (d + .001); w /= w.sum(1, keepdims=True); n = (N2[j] * w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; return ((x[:, None] - P2[j]) * n[:, None]).sum(2)[np.arange(len(x)), 0], n
z = np.load(F + '/work/head_uvh.npz'); uvh, vid = z['uvh'], z['vid']; hd = np.load(F + '/work/hairline.npy'); H, W = hd.shape; ti = np.load(F + '/work/head_uv.npz')['ti']; tb, tr = T0[ti], p.tris[ti]
def roots(space, lo=0., hi=1e9, n=26000):
    """scalp points with about the given spacing (m); lo..hi = mm inside the hairline"""
    A = b0[tb]; ar = np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1); f = rng.choice(len(tb), n, p=ar / ar.sum()); r = rng.random((n, 2)); s = np.sqrt(r[:, 0]); bw = np.c_[1 - s, s * (1 - r[:, 1]), s * r[:, 1]]
    u = np.einsum('nk,nkc->nc', bw, uvh[tr[f]]); h = hd[np.clip((u[:, 1] * H).astype(int), 0, H - 1), np.clip((u[:, 0] * W).astype(int), 0, W - 1)]; k = (h > lo) & (h < hi); f, bw, h = f[k], bw[k], h[k]; x = np.einsum('nk,nkc->nc', bw, b0[tb[f]])
    t = cKDTree(x); dead = np.zeros(len(x), bool); keep = []
    for i, nb in enumerate(t.query_ball_point(x, space * .82)):
        if not dead[i]: keep.append(i); dead[nb] = True
    k = np.array(keep); return x[k], tb[f[k]], bw[k], h[k]
nrm = lambda a: a / (np.linalg.norm(a, axis=1, keepdims=True) + 1e-12); tang = lambda v, n: nrm(v - n * (v * n).sum(1, keepdims=True))
CROWN = top + [.012, -.010, -.045]; UP = np.array([0, 1., 0]); Zm = b0[p.lm['noseTip']][2]
def comb(kind, r, n):
    q = (r - br) * 1000
    if not isinstance(kind, str): d = np.array(kind) - r
    elif kind == 'whorl': d = r - CROWN; d[:, 1] -= .5 * np.linalg.norm(d, axis=1); d += np.c_[np.where(q[:, 1] > 55, .03, 0), np.zeros(len(r)), np.zeros(len(r))]
    elif kind == 'swept': f = np.clip((q[:, 2] + 120) / 60, 0, 1) * np.clip((q[:, 1] - 25) / 30, 0, 1); d = r - CROWN; d[:, 1] -= .6 * np.linalg.norm(d, axis=1); d = nrm(d) * (1 - f[:, None]) + f[:, None] * np.c_[np.full(len(r), -.9), np.full(len(r), .15), np.full(len(r), -.35)]
    elif kind in ('part', 'partc'):
        x0 = .0 if kind == 'partc' else .022; s = np.tanh((r[:, 0] - x0) / .0012); f = np.clip((q[:, 2] + 150) / 40, 0, 1); d = np.c_[s * (.55 + .5 * f), -.55 - .3 * (1 - f), -.18 - .3 * (1 - f)]
    else: raise ValueError(kind)
    return tang(d, n)
def grow(r, t, n, L, N, clear, grav, lift, noise, stick, wave=0., cut=None, attract=None):
    m = len(r); d = nrm(t + lift[:, None] * n); x = r - n * .0003; pts = [x]; nn = [n]; wg = np.r_[.25, np.linspace(.45, 1.65, N - 1)] if N >= 6 else np.ones(N); wg = np.array([.25, .42, .6, .7, .75, .82, .9, 1.5, 1.7, 1.7, 1.66]) if N == 11 and np.median(L) > .4 else wg; wph = rng.uniform(0, 6.3, m); sd0 = np.cross(t, n)
    for i in range(N):
        ds = L / N * wg[i]; s = L / N * wg[:i + 1].sum(); g = grav * np.clip(s / .04, .25, 1.5); d = d + UP * -(g * ds / .02 * .22)[:, None] + rng.normal(0, 1, (m, 3)) * (noise * np.sqrt(ds / .02))[:, None] + sd0 * (wave * np.cos(wph + s / .045) * .25)[:, None]
        if attract is not None: a, k = attract; k = k if np.isscalar(k) else k[min(i, len(k) - 1)]; v = a - x; d = d * (1 - k) + nrm(v) * k
        sd, ns = surf(x); d = d - ns * ((d * ns).sum(1) * stick * np.exp(-np.maximum(sd - clear, 0) / .02) * (sd < .05))[:, None]; d = nrm(d); xn = x + d * ds[:, None]; sd, ns = surf(xn); c = clear * np.clip(s / (.05 if stick > .7 and N > 4 else .012), .12, 1) + .032 * sm(br[1] - .08, br[1] - .27, xn[:, 1]); push = np.maximum(c - sd, 0); xn = xn + ns * push[:, None]
        if stick >= .7: xn -= ns * (np.maximum(sd - c, 0) * .8 * (sd < .03) * (xn[:, 1] > br[1] - .02))[:, None]  # combed hair lies on the skull
        if cut is not None: xn = x + (xn - x) * np.clip((x[:, 1] - cut) / np.maximum(x[:, 1] - xn[:, 1], 1e-6), 0, 1)[:, None] * (x[:, 1] > cut)[:, None]  # cut blunt, one length
        ex = np.abs(xn[:, 0]) - .098 + .02 * np.sin(wph); xn[:, 0] -= np.sign(xn[:, 0]) * np.maximum(ex, 0) * .7 * sm(br[1] - .02, br[1] - .12, xn[:, 1])  # long hair falls before and behind the shoulders, not over them
        if attract is not None: far = np.linalg.norm(xn - a, axis=1) < .02; xn[far] = a + (xn[far] - a) * .9
        d = nrm(xn - x); pts.append(xn); nn.append(ns); x = xn
    return np.stack(pts, 1), np.stack(nn, 1)
BONE = {n: 65 + i for i, n in enumerate(['eye_l', 'eye_r', 'hair_1', 'hair_2', 'hair_3', 'hairL_1', 'hairL_2', 'hairR_1', 'hairR_2'])}; HEAD = p.names.index('Head'); J = p.arr(p.m['b0joints']).reshape(-1, 3); hp = J[HEAD]
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
class Out:
    def __init__(s): s.V, s.U, s.T, s.B, s.W, s.n, s.first = [], [], [], [], [], 0, 0
    def cards(s, pts, nn, wid, cols, bi, bw, v0=0., v1=1., roll=None, taper=.25, wbase=None):
        m, N = pts.shape[:2]; t = np.gradient(pts, axis=1); t /= np.linalg.norm(t, axis=2, keepdims=True) + 1e-9; side = np.cross(t, nn); side /= np.linalg.norm(side, axis=2, keepdims=True) + 1e-9
        for i in range(1, N): f = np.sign((side[:, i] * side[:, i - 1]).sum(1))[:, None]; side[:, i] = nrm(side[:, i] * f * .6 + side[:, i - 1] * .4)
        if roll is not None: up = np.cross(side, t); side = side * np.cos(roll)[:, None, None] + up * np.sin(roll)[:, None, None]
        u = np.linspace(0, 1, N); w = wid[:, None] * (1 - taper * u ** 2) * (.42 + .58 * np.clip(u * 7, 0, 1)); L = pts - side * w[..., None] / 2; R = pts + side * w[..., None] / 2; V = np.stack([L, R], 2).reshape(m, -1, 3)
        c0 = cols * (1 / 8) + 3 / 1024; c1 = (cols + 1) / 8 - 3 / 1024; fl = rng.random(m) < .5; a, b = np.where(fl, c1, c0), np.where(fl, c0, c1); v = v0 + (v1 - v0) * u; Uv = np.stack([np.stack([np.repeat(a[:, None], N, 1), np.repeat(v[None], m, 0)], 2), np.stack([np.repeat(b[:, None], N, 1), np.repeat(v[None], m, 0)], 2)], 2).reshape(m, -1, 2)
        i = np.arange(N - 1) * 2; tri = np.r_[np.c_[i, i + 2, i + 1], np.c_[i + 1, i + 2, i + 3]]; nf = np.cross(V[:, 2] - V[:, 0], V[:, 1] - V[:, 0]); bad = (nf * nn[:, 0]).sum(1) < 0
        for k in range(m): q = tri[:, [0, 2, 1]] if bad[k] else tri; s.T.append(q + s.n); s.n += 2 * N
        s.first = s.first or 2 * m * (N - 1); s.V.append(V.reshape(-1, 3)); s.U.append(Uv.reshape(-1, 2)); s.B.append(np.repeat(bi, 2 * N, 0)); s.W.append(np.repeat(bw, 2 * N, 0))
    def save(s, name, hang):
        V, U, T, B, W_ = map(np.concatenate, (s.V, s.U, s.T, s.B, s.W)); si = np.zeros((len(V), 4), int); sw = np.zeros((len(V), 4)); si[:, 0] = HEAD; sw[:, 0] = 1
        if hang:
            y = V[:, 1] - hp[1]; sidew = sm(.045, .075, np.abs(V[:, 0])) * sm(-.075, -.03, V[:, 2] - hp[2]) if hang == 'loose' else np.zeros(len(V)); lf = V[:, 0] > 0; w2 = sm(-.02, -.12, y); w3 = sm(-.12, -.26, y)
            sl = [('hair_2', w2 * (1 - w3) * (1 - sidew)), ('hair_3', w2 * w3 * (1 - sidew)), ('hairL_2', w2 * sidew)]; si[:, 1], si[:, 2] = BONE['hair_2'], BONE['hair_3']; si[:, 3] = np.where(lf, BONE['hairL_2'], BONE['hairR_2'])
            if hang == 'tail': w1 = sm(.10, .06, y) * sm(-.095, -.125, V[:, 2] - hp[2]); w2 = sm(.0, -.08, y); w3 = sm(-.14, -.26, y); sl = [('hair_1', w1 * (1 - w2)), ('hair_2', w1 * w2 * (1 - w3)), ('hair_3', w1 * w3)]; si[:, 1:] = [BONE['hair_1'], BONE['hair_2'], BONE['hair_3']]
            for k in range(3): sw[:, k + 1] = sl[k][1]
            sw[:, 0] = np.clip(1 - sw[:, 1:].sum(1), 0, 1)
        q = np.round(sw * 255).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); np.savez(f'{F}/work/hair_{name}.npz', pos=V, uv=U, tris=T, bi=B, bw=W_, si=si, sw=q / 255., lod=s.first); print(name, len(V), 'verts', len(T), 'tris', V.min(0).round(2), V.max(0).round(2))
def layer(o, space, kind, L, N, clear, cols, wid, grav=.5, lift=.3, noise=.06, stick=.6, lo=0, hi=1e9, wave=0., cut=None, v1=1., roll=.25, flt=None, attract=None, curl=0.):
    r, bi, bw, h = roots(space, lo, hi)
    if flt is not None: k = flt(r); r, bi, bw, h = r[k], bi[k], bw[k], h[k]
    n = surf(r)[1]; m = len(r); q = (r - br) * 1000; Ln = (L(r, q, h) if callable(L) else np.full(m, L)) * rng.uniform(.82, 1.12, m); lf = (lift(r, q, h) if callable(lift) else np.full(m, lift)) * rng.uniform(.6, 1.4, m)
    pts, nn = grow(r, comb(kind, r.copy(), n), n, Ln, N, clear * rng.uniform(.6, 1.4, m), np.full(m, grav), lf, np.full(m, noise), stick, wave, cut, attract)
    if attract is not None or (isinstance(kind, str) and kind in ('part', 'partc')):  # no lock across the face
        fly = ((surf(pts.reshape(-1, 3))[0].reshape(m, -1) > .017) & (pts[..., 1] > br[1] - .05)).any(1)  # nor one that stands off the head
        k = ~fly & ~((np.abs(pts[..., 0]) < .058) & (pts[..., 1] < br[1] + .035) & (pts[..., 2] > br[2] - .045)).any(1); pts, nn, bi, bw, m = pts[k], nn[k], bi[k], bw[k], int(k.sum())
    if curl:
        t = nrm(pts[:, -1] - pts[:, 0]); a = tang(np.tile([.3, 1., .2], (m, 1)), t); b = np.cross(t, a); u = np.linspace(0, 1, N + 1); ph = rng.uniform(0, 6.3, m)[:, None] + u[None] * rng.uniform(7, 11, m)[:, None] * rng.choice([-1, 1], m)[:, None]; rr = curl * np.clip(u * 3, 0, 1)[None]; pts = pts + (np.cos(ph) * rr)[..., None] * a[:, None] + (np.sin(ph) * rr)[..., None] * b[:, None]
    o.cards(pts, nn, wid * rng.uniform(.75, 1.2, m), rng.choice(cols, m).astype(float), bi, bw, v1=v1, roll=rng.normal(0, roll, m))
def anchor(pt):  # binding of free-standing parts (buns, tails): the scalp triangle nearest to a point
    r, bi, bw, _ = roots(.004, 0); j = np.argmin(np.linalg.norm(r - pt, axis=1)); return bi[j], bw[j], r[j]
topf = lambda q: sm(15, 60, q[:, 1]); frontf = lambda q: sm(-120, -60, q[:, 2])
ST = {}
def man(name, Ltop, Lside, kind, lift, noise, wave=0., sp=1., curl=0.):
    o = Out(); L = lambda r, q, h: Lside + (Ltop - Lside) * topf(q); e = lambda r, q, h: L(r, q, h) * np.clip(.45 + h / 26, .45, 1); lf = lambda r, q, h: lift * (.06 + .94 * topf(q) * (.4 + .6 * frontf(q))); a = max(Ltop, Lside); N = 2 if a < .045 else 3; sp *= 1.12 if a > .03 else 1.05
    if curl: N = 6
    # many thin cards of a few hairs each, lying along the skull; single hairs fade into forehead and temples
    n1 = noise * .6; layer(o, .0082 * sp, kind, e, N, .0009, [6], .0085, .35, lambda r, q, h: .4 * lf(r, q, h), n1, .85, lo=.5, wave=wave, curl=curl * .5, roll=.1); layer(o, .0074 * sp, kind, L, N, .0018, [6, 6, 7], .0078, .3, lambda r, q, h: .7 * lf(r, q, h), n1, .72, lo=3, wave=wave, curl=curl, roll=.15)
    layer(o, .0088 * sp, kind, lambda r, q, h: 1.1 * L(r, q, h), N, .0030, [7, 6, 4], .0072, .3, lf, noise, .6 if a > .03 else .75, lo=5, wave=wave, curl=curl, roll=.2); layer(o, .0050, kind, lambda r, q, h: (.4 + .3 * rng.random(len(r))) * L(r, q, h) + .004, 2, .0006, [7, 4, 4], .0058, .3, .10, n1, .85, lo=-3.5, hi=5, roll=.1)
    layer(o, .030, kind, lambda r, q, h: 1.25 * L(r, q, h), N, .004, [5], .012, .3, lambda r, q, h: .05 + lf(r, q, h), noise * 1.5, .5, lo=4, curl=curl); o.save(name, None)
ST['crop'] = lambda: man('crop', .020, .012, 'whorl', .14, .06)
ST['short'] = lambda: man('short', .040, .017, 'swept', .2, .06)
ST['swept'] = lambda: man('swept', .066, .026, 'swept', .5, .06, .2)
ST['messy'] = lambda: man('messy', .056, .030, 'whorl', .4, .14, .4)
ST['shag'] = lambda: man('shag', .085, .085, 'whorl', .2, .08, .4)
ST['curls'] = lambda: man('curls', .060, .052, 'whorl', 1.1, .14, .3, sp=1.3, curl=.0065)
def woman(name, kind, L, cut, clear=.004, vol=1., N=9, wave=.25, hang='loose', fringe=False):
    o = Out(); lf = lambda r, q, h: .12 + .1 * topf(q); far = lambda r: np.abs(r[:, 0] - (.022 if kind == 'part' else 0)) > .0012
    layer(o, .0158, kind, L, N, .002 * vol, [0, 0, 1], .027, .9, .08, .03, .75, lo=2, wave=wave * .5, cut=cut, roll=.1); layer(o, .0190, kind, L, N, clear * vol, [1, 1, 2], .027, .8, lf, .03, .72, lo=3, wave=wave, cut=cut, roll=.18, flt=far)
    layer(o, .026, kind, L, N, clear * 1.7 * vol, [2, 3], .020, .75, lf, .035, .74, lo=4, wave=wave, cut=cut, flt=far); layer(o, .036, kind, L, N, clear * 2.0 * vol, [4, 5], .018, .8, .06, .04, .74, lo=2, wave=wave, cut=cut)
    layer(o, .0075, kind, lambda r, q, h: .035 + .02 * rng.random(len(r)), 3, .001, [4, 7, 5], .010, .5, .15, .1, .8, lo=-2.5, hi=6)
    x0 = .022 if kind == 'part' else 0; layer(o, .0050, kind, L * .55, 6, .0014, [0, 1], .013, .9, .05, .02, .85, lo=0, cut=cut, flt=lambda r: np.abs(r[:, 0] - x0) < .016)  # dense along the parting
    if fringe: layer(o, .010, [0, br[1] - .02, br[2] + .06], lambda r, q, h: np.full(len(r), .062), 5, .004, [2, 3, 1], .018, .8, .35, .05, .4, lo=0, hi=22, flt=lambda r: (r[:, 2] > br[2] - .06) & (np.abs(r[:, 0]) < .045))
    o.save(name, hang)
ST['long'] = lambda: woman('long', 'partc', .52, None, N=11, wave=.3)
ST['bob'] = lambda: woman('bob', 'part', .19, br[1] - .125, vol=1.0, N=8, wave=.08)
ST['bobPlain'] = lambda: woman('bobPlain', 'part', .17, br[1] - .092, vol=1.2, N=7, wave=.1)
ST['bobShort'] = lambda: woman('bobShort', 'part', .125, br[1] - .070, vol=2.2, N=6, wave=.6)
def back(name, g, tail, kind='partc'):
    # tied at the back: from the parting down over the temples and the tops of the ears, then back to the knot; a few loose strands frame the face
    global P2, N2, kd
    P2, N2, kd = P3, N3, kd3; o = Out(); g = np.array(g); ln = lambda r, q, h: np.linalg.norm(r - g, axis=1) * 1.22; fr = lambda r: r[:, 2] > br[2] - .105; bk = lambda r: r[:, 2] < br[2] - .085; lp = lambda r, q, h: np.linalg.norm(r - g, axis=1) * 1.45 + .01
    x0 = .022 if kind == 'part' else 0; far = lambda r: fr(r) & (np.abs(r[:, 0] - x0) > .0004); P_ = dict(attract=(g, np.r_[.10, .16, .24, .34, .44, .54, .64, .72, .8]))
    layer(o, .0110, kind, lp, 11, .0030, [0, 0, 1], .024, .12, .08, .02, .85, lo=1.5, flt=far, roll=.08, **P_); layer(o, .0130, kind, lp, 11, .0062, [1, 1, 2], .022, .12, .14, .03, .78, lo=2, wave=.12, flt=far, roll=.12, **P_)
    layer(o, .021, kind, lp, 11, .0085, [2, 3, 4], .015, .12, .16, .035, .74, lo=2, wave=.2, flt=far, roll=.15, **P_); layer(o, .0075, kind, lambda r, q, h: .035 + .02 * rng.random(len(r)), 3, .001, [4, 7, 5], .010, .5, .15, .1, .8, lo=-2.5, hi=6, flt=fr)
    layer(o, .0050, kind, .09, 6, .0014, [0, 1], .013, .9, .05, .02, .85, lo=0, flt=lambda r: fr(r) & (np.abs(r[:, 0] - x0) < .016))
    layer(o, .0105, kind, lambda r, q, h: .15 + .07 * rng.random(len(r)), 8, .003, [5, 6, 4], .0085, .75, .3, .05, .35, lo=0, hi=9, wave=.45, flt=lambda r: (np.abs(r[:, 0]) > .046) & (r[:, 2] > br[2] - .055) & (r[:, 1] > br[1] - .005) & (rng.random(len(r)) < .9))
    layer(o, .0128, g, ln, 9, .0016, [0, 0, 1], .025, .1, .06, .02, .9, lo=2, attract=(g, .16), roll=.08, flt=bk); layer(o, .0175, g, ln, 9, .0026, [1, 2, 2], .019, .1, .1, .03, .8, lo=2, attract=(g, .16), roll=.1, flt=bk)
    layer(o, .029, g, ln, 9, .0034, [3, 4], .014, .1, .06, .02, .8, lo=3, attract=(g, .16), flt=bk); layer(o, .0070, g, lambda r, q, h: .03 + .025 * rng.random(len(r)), 4, .0010, [4, 5, 7], .010, .15, .06, .04, .85, lo=-2.5, hi=5, flt=bk)
    bi, bw, r = anchor(g); one = lambda P, nn, w, cols, **k: o.cards(P, nn, w, cols, np.repeat(bi[None], len(P), 0), np.repeat(bw[None], len(P), 0), **k)
    if tail == 'bun':  # a coil: strands wound round a flattened ball, three layers
        c = g + [0, .004, -.022]; m = 120; ax = nrm(np.c_[rng.normal(0, .55, m), rng.normal(0, .55, m), np.ones(m)]); e1 = nrm(np.cross(ax, [0, 1, .1])); e2 = np.cross(ax, e1); ph = rng.uniform(0, 6.3, m)[:, None] + np.linspace(0, 2.4, 9)[None]; h = rng.uniform(-.85, .85, m)[:, None]; R = np.repeat([.026, .029, .031], m // 3)[:, None]
        d = (np.cos(ph)[..., None] * e1[:, None] + np.sin(ph)[..., None] * e2[:, None]) * np.sqrt(1 - h ** 2)[..., None] + (h * .8)[..., None] * ax[:, None]; P = c + d * R[..., None] * [1.15, 1.05, .85]; one(P, d, rng.uniform(.012, .018, m), rng.choice([0, 1, 1, 2, 3], m).astype(float), taper=0.)
        m = 14; a = rng.uniform(0, 6.3, m); d = np.c_[np.cos(a), np.sin(a), np.full(m, -.3)]; P = c + d[:, None] * np.linspace(.024, .06, 5)[None, :, None] + np.array([0, -.02, 0]) * np.linspace(0, 1, 5)[None, :, None] ** 2; one(P, np.repeat(np.cross(d, [0, 0, 1.])[:, None], 5, 1), np.full(m, .014), np.full(m, 5.))
    elif tail == 'pony':
        m = 90; a = rng.uniform(0, 6.3, m); rad = rng.uniform(.2, 1, m); N = 9; u = np.linspace(0, 1, N); L = rng.uniform(.22, .31, m); off = np.c_[np.cos(a), np.sin(a) * .7, np.sin(a) * .5] * rad[:, None]; P = g + off[:, None] * (.008 + .020 * np.sin(np.clip(u * 1.5, 0, 1) * np.pi * .5) - .012 * u ** 3)[None, :, None]; P[..., 2] -= (.055 * np.sin(np.clip(u * 3, 0, 1) * 1.57) + .012 * u); P[..., 1] += .012 * np.sin(np.clip(u * 5, 0, 1) * 3.14) - (L[:, None] * np.clip(u - .06, 0, 1))
        nn = np.repeat(nrm(off + [0, 0, -1e-3])[:, None], N, 1); one(P, nn, rng.uniform(.014, .02, m), rng.choice([0, 1, 1, 2, 2, 3, 4], m).astype(float), roll=rng.normal(0, .3, m))
    else:  # three-strand braid
        N = 30; u = np.linspace(0, 1, N); L = .30; k = u * L / .062 * np.pi * 2
        for j in range(3):
            f = k + j * 2.094; c = g + np.c_[.0125 * np.sin(f), -u * L, -.012 - .014 * np.clip(u * 6, 0, 1) - .007 * np.sin(2 * f)] * np.c_[1 - .5 * u, np.ones(N), np.ones(N)]
            for a in np.linspace(0, 6.283, 6)[:-1]: d = np.c_[np.full(N, np.cos(a)), np.zeros(N), np.full(N, np.sin(a))]; P = c + d * (.0075 * (1 - .45 * u))[:, None]; one(P[None], d[None], np.full(1, .0125), np.array([float(rng.choice([1, 0, 1]))]), taper=.4)
        m = 10; P = c[-1] + np.c_[rng.normal(0, .004, m), np.zeros(m), rng.normal(0, .004, m)][:, None] + (np.c_[rng.normal(0, .014, m), np.full(m, -.045), rng.normal(0, .008, m)])[:, None] * np.linspace(0, 1, 4)[None, :, None]; one(P, np.tile([0, 0, -1.], (m, 4, 1)), np.full(m, .014), rng.choice([2, 3], m).astype(float))
    o.save(name, 'tail' if tail != 'bun' else None); P2, N2, kd = P2_, N2_, kd_
ST['ponytail'] = lambda: back('ponytail', br + np.array([0, .004, -.182]), 'pony', 'part')
ST['bun'] = lambda: back('bun', br + np.array([0, -.030, -.172]), 'bun')
ST['braid'] = lambda: back('braid', br + np.array([0, -.040, -.170]), 'braid')
for k, f in ST.items():
    if not only or k in only: rng = np.random.default_rng(hash(k) % 97 if False else sum(map(ord, k))); f()
