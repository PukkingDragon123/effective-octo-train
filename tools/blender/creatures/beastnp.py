# numpy side of the beast monsters: mesh topology helpers, SDF merging, decimation, UV atlas, and a native high->low baker whose
# tangent frame is exactly the one three.js derives in the fragment shader (surface gradients of u and v, one common scale).
import os, sys, json
W = os.environ.get('BEASTS', '/tmp/claude-0/-home-user-effective-octo-train/a0910a86-1464-533c-bd6b-3f5c3909f33b/scratchpad/beasts')
os.environ.setdefault('HBAKE_SO', W + '/lib/hbake.so')
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]
import numpy as np, scipy.sparse as sp
from scipy.spatial import cKDTree
from hlib import BVH, fbm, worley, TPS, raster, dilate as hdilate
from beast_tex import lin, srgb, photo, gray, lum, blur, mblur, sstep, mix, norm01, wrap_sample, triplanar, h2n, add_detail, save
def mix(a, b, k):
    k = np.asarray(k); nd_ = max(np.ndim(a), np.ndim(b)); k = k[..., None] if 0 < k.ndim < nd_ and k.ndim == nd_ - 1 else k; return a + (b - a) * k
gauss = lambda d, s: np.exp(-0.5 * (d / s) ** 2)
def tri(F): return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F
def fnormals(V, F): return np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
def vnormals(V, F):
    fn = fnormals(V, F); n = np.zeros((len(V), 3))
    for k in range(3):
        for a in range(3): n[:, a] += np.bincount(F[:, k], fn[:, a], len(V))
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-20)
def adj(F, n):
    a = np.concatenate([F.ravel(), np.roll(F, 1, 1).ravel()]); b = np.concatenate([np.roll(F, 1, 1).ravel(), F.ravel()]); M = sp.csr_matrix((np.ones(len(a)), (a, b)), (n, n)); M.data[:] = 1
    return sp.diags(1 / np.maximum(1, np.asarray(M.sum(1)).ravel())) @ M
def smooth(A, x, it=1, k=.5, mask=None):
    m = k if mask is None else k * (mask[:, None] if x.ndim == 2 else mask)
    for _ in range(it): x = x + m * (A @ x - x)
    return x
def relax_fold(V, F, c, r, side=1):
    """smooths a torn or folded patch away: every vertex within r of c that hangs together with the outermost one is solved for least bending"""
    import scipy.sparse.linalg as sla
    A = adj(F, len(V)); V = V.copy(); B = np.linalg.norm(V - np.array(c) * [side, 1, 1], axis=1) < r; i0 = np.nonzero(B)[0]; i0 = i0[np.argmax(V[i0, 0] * side)]; S = np.zeros(len(V), bool); S[i0] = 1; n = 0
    while S.sum() != n: n = S.sum(); S = (A @ S.astype(float) > 0) & B | S
    L = sp.identity(len(V), format='csr') - A; Q = (L.T @ L).tocsr(); I, O = np.nonzero(S)[0], np.nonzero(~S)[0]; V[I] = sla.spsolve(Q[I][:, I].tocsc(), -(Q[I][:, O] @ V[O])); return V
def seg(p, a, b):
    a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[:, None] * d, axis=1), t
def polyline(p, pts):
    """distance to a polyline and arc parameter 0..1"""
    pts = np.asarray(pts, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; D = np.full(len(p), 1e9); S = np.zeros(len(p))
    for i in range(len(pts) - 1):
        d, t = seg(p, pts[i], pts[i + 1]); m = d < D; D[m] = d[m]; S[m] = (L[i] + t[m] * (L[i + 1] - L[i])) / L[-1]
    return D, S
def interp(x, xy): xy = np.asarray(xy, float); return np.interp(x, xy[:, 0], xy[:, 1])
def spline(x, xy):
    from scipy.interpolate import PchipInterpolator
    xy = np.asarray(xy, float); return PchipInterpolator(xy[:, 0], xy[:, 1], extrapolate=True)(np.clip(x, xy[0, 0], xy[-1, 0]))
def weld(V, F, eps=1e-5, attrs=()):
    q, first, ix = np.unique(np.round(V / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True); F = ix.ravel()[F]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); return (V[first], F[ok]) + tuple(a[first] for a in attrs)
def compact(V, F, *attrs):
    k = np.unique(F); r = -np.ones(len(V), int); r[k] = np.arange(len(k)); return (V[k], r[F]) + tuple(a[k] for a in attrs)
def subdiv(V, F, attrs=(), loop=True, mask=None):
    """one Loop subdivision; mask (per face) limits it to a region (neighbours are split without cracks)"""
    n = len(V); E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); nf = len(F); opp = np.concatenate([F[:, 2], F[:, 0], F[:, 1]])
    key = E[:, 0].astype(np.int64) * n + E[:, 1]; uk, fi, inv, cnt = np.unique(key, return_index=True, return_inverse=True, return_counts=True); inv = inv.ravel(); e = E[fi]; m = len(uk)
    use = np.ones(m, bool)
    if mask is not None: use[:] = False; use[inv[np.concatenate([mask] * 3)]] = True
    so = np.stack([np.bincount(inv, V[opp, a], m) for a in range(3)], 1); inn = cnt == 2
    P = (V[e[:, 0]] + V[e[:, 1]]) / 2
    if loop: P[inn] = V[e[inn, 0]] * .375 + V[e[inn, 1]] * .375 + so[inn] * .125
    ids = -np.ones(m, int); ids[use] = n + np.arange(use.sum()); V0 = V
    if loop:
        A = adj(F, n); deg = np.bincount(F.ravel(), minlength=n); be = e[~inn]; bd = np.zeros(n, bool); bd[be.ravel()] = True; b = np.where(deg == 3, 3 / 16., 3 / (8. * np.maximum(deg, 1))) * deg; b[bd] = 0
        if mask is not None: vm = np.ones(n, bool); vm[F[~mask].ravel()] = False; b[~vm] = 0
        V0 = V * (1 - b[:, None]) + (A @ V) * b[:, None]
    ea, eb, ec = ids[inv[:nf]], ids[inv[nf:2 * nf]], ids[inv[2 * nf:]]; a, b_, c = F.T; out = []
    c3 = (ea >= 0) & (eb >= 0) & (ec >= 0); s = c3; out += [np.stack(x, 1)[s] for x in ((a, ea, ec), (ea, b_, eb), (ec, eb, c), (ea, eb, ec))]
    c0 = (ea < 0) & (eb < 0) & (ec < 0); out.append(F[c0])
    for (p, q, r, x, y, z) in ((a, b_, c, ea, eb, ec), (b_, c, a, eb, ec, ea), (c, a, b_, ec, ea, eb)):
        s = (x >= 0) & (y < 0) & (z < 0); out += [np.stack([p, x, r], 1)[s], np.stack([x, q, r], 1)[s]]
        s = (x >= 0) & (y >= 0) & (z < 0); out += [np.stack([x, q, y], 1)[s], np.stack([p, x, y], 1)[s], np.stack([p, y, r], 1)[s]]
    AT = tuple(np.concatenate([t, (t[e[use, 0]] + t[e[use, 1]]) / 2]) for t in attrs); return (np.concatenate([V0, P[use]]), np.concatenate(out)) + AT
def sdist(V, F, P, N=None):
    """signed distance (positive outside) from dense meshes: nearest sample + its normal"""
    N = vnormals(V, F) if N is None else N; d, i = cKDTree(V).query(P, workers=2); s = ((P - V[i]) * N[i]).sum(1); return np.where(d < 1e-9, 0, np.sign(s) * np.where(np.abs(s) > d * .3, np.abs(s) * .5 + d * .5, d))
def mcubes(fn, lo, hi, h, r=4):
    """marching cubes of fn(points); a coarse pass finds the band around the surface, only that band is evaluated finely"""
    from skimage.measure import marching_cubes
    from scipy.ndimage import map_coordinates
    lo = np.asarray(lo, float); n = (np.ceil((np.asarray(hi) - lo) / (h * r)).astype(int)) * r + 1; g = lambda k: np.stack(np.meshgrid(*[np.arange(0, m, k) for m in n], indexing='ij'), -1); c = g(r); v = fn(c.reshape(-1, 3) * h + lo).reshape(c.shape[:3]); f = g(1).reshape(-1, 3); w = map_coordinates(v, (f / r).T, order=1); k = np.abs(w) < h * r * 1.8; w[k] = fn(f[k] * h + lo)
    V, F, _, _ = marching_cubes(w.reshape(n), 0.0, spacing=(h, h, h)); V = V + lo; return V, F[:, [0, 2, 1]] if np.mean((vnormals(V, F) * (V - V.mean(0))).sum(1)) < 0 else F
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def decimate(V, F, n, sx=None):
    """quadric simplification to n triangles; sx = [(y, scale)...] enlarges stretches of the body while simplifying, so they keep more triangles"""
    import fast_simplification as fs
    if sx is not None:
        yy = np.linspace(V[:, 1].min() - 1e-3, V[:, 1].max() + 1e-3, 2000); s = np.maximum(interp(yy, sx), 1e-3); Y = np.r_[0, np.cumsum((s[1:] + s[:-1]) / 2 * np.diff(yy))]; k = np.interp(V[:, 1], yy, s); Q = np.stack([V[:, 0] * k, np.interp(V[:, 1], yy, Y), V[:, 2] * k], 1)
    else: Q = V
    v, f = fs.simplify(Q.astype(np.float32), F.astype(np.int32), target_count=int(n), agg=4); v = v.astype(float)
    if sx is not None: y = np.interp(v[:, 1], Y, yy); k = np.interp(y, yy, s); v = np.stack([v[:, 0] / k, y, v[:, 2] / k], 1)
    f = f.astype(int); return compact(v, f)
def atlas(V, F, N=None, res=2048, pad=6, scale=None, rot=True, cost=4.0, it=4, ndw=1.0, nsw=.3):
    """xatlas charts; returns vmap, F2, UV. scale: per-vertex size factor for texel density (use on separate parts)"""
    import xatlas
    P = V * (scale[:, None] if scale is not None else 1); a = xatlas.Atlas(); N = vnormals(V, F) if N is None else N; a.add_mesh(P.astype(np.float32), F.astype(np.uint32), N.astype(np.float32)); co = xatlas.ChartOptions(); co.max_cost = cost; co.normal_deviation_weight = ndw; co.normal_seam_weight = nsw; co.max_iterations = it
    po = xatlas.PackOptions(); po.resolution = res; po.padding = pad; po.bilinear = True; po.create_image = False; po.rotate_charts = rot; a.generate(co, po); m, f, uv = a[0]; print('atlas', a.width, a.height, 'charts', a.chart_count, 'util', round(float(a.utilization), 3)); return m.astype(int), f.astype(int), uv.astype(float)
def bary(V, F, ti, P):
    A, B, C = V[F[ti, 0]], V[F[ti, 1]], V[F[ti, 2]]; a, b, c = B - A, C - A, P - A; d00 = (a * a).sum(1); d01 = (a * b).sum(1); d11 = (b * b).sum(1); d20 = (c * a).sum(1); d21 = (c * b).sum(1); dn = d00 * d11 - d01 * d01 + 1e-30; v = (d11 * d20 - d01 * d21) / dn; w = (d00 * d21 - d01 * d20) / dn; return np.stack([1 - v - w, v, w], 1)
def bake(Vl, Fl, UV, Nl, Vh, Fh, S=2048, cage=.03, attrs=None, ao=0, ao_dist=.35, extra=None, Nhi=None):
    """bakes the high mesh into the low UVs -> dict(mask,pos,on,nrm,ao,<attrs>) with tangent normals for three.js"""
    fn = fnormals(Vl, Fl); gi = np.repeat(np.arange(len(Fl)), 3); n = len(Fl); fv = Fl.ravel(); e1, e2 = Vl[Fl[:, 1]] - Vl[Fl[:, 0]], Vl[Fl[:, 2]] - Vl[Fl[:, 0]]; u = UV[Fl]; du1, du2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; ar = (fn * fn).sum(1, keepdims=True) + 1e-30
    gu = (du1[:, :1] * np.cross(e2, fn) + du2[:, :1] * np.cross(fn, e1)) / ar; gv = (du1[:, 1:] * np.cross(e2, fn) + du2[:, 1:] * np.cross(fn, e1)) / ar
    cor = np.concatenate([Vl[fv], Nl[fv], gu[gi], gv[gi]], 1).astype(np.float32); im, m = raster(UV[Fl], cor, np.arange(len(fv)).reshape(-1, 3), S); yx = np.nonzero(m); q = im[yx].astype(np.float64); p, N, T, B = q[:, :3], q[:, 3:6], q[:, 6:9], q[:, 9:]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-20
    bv = BVH(Vh, Fh); o = p + N * cage; t, ti = bv.rays(o, -N, 0., cage * 2.2); miss = ti < 0; Nh = vnormals(Vh, Fh) if Nhi is None else Nhi; hp = o - N * t[:, None]
    if miss.any():
        ce = Vh[Fh].mean(1); _, j = cKDTree(ce).query(p[miss], workers=2); ti[miss] = j; hp[miss] = p[miss]
    b = np.clip(bary(Vh, Fh, ti, hp), 0, 1); b /= b.sum(1, keepdims=True); ip = lambda a: (a[Fh[ti]] * (b[:, :, None] if a.ndim == 2 else b)).sum(1); nh = ip(Nh); nh /= np.linalg.norm(nh, axis=1, keepdims=True) + 1e-20; ph = ip(Vh)
    # three.js frame: T, B orthogonal to the interpolated normal, one common scale
    T -= N * (T * N).sum(1, keepdims=True); B -= N * (B * N).sum(1, keepdims=True); s = 1 / np.sqrt(np.maximum((T * T).sum(1), (B * B).sum(1)) + 1e-30)[:, None]; T *= s; B *= s; a, bb, c = (T * T).sum(1), (T * B).sum(1), (B * B).sum(1); dt = a * c - bb * bb; dt = np.where(np.abs(dt) < 1e-6, 1e-6, dt); x, y, z = (nh * T).sum(1), (nh * B).sum(1), (nh * N).sum(1); tn = np.stack([(c * x - bb * y) / dt, (a * y - bb * x) / dt, np.maximum(z, .05)], 1); tn /= np.linalg.norm(tn, axis=1, keepdims=True)
    def put(a, fill=0): r = np.full((S, S) + a.shape[1:], fill, np.float32); r[yx] = a; return r
    out = dict(mask=m, pos=put(ph), on=put(nh), nrm=put(tn)); print('bake', S, 'texels', len(p), 'miss', round(float(miss.mean()), 4), 'cover', round(float(m.mean()), 3))
    if ao:
        k = max(1, S // 1024); sub = (yx[0] % k == 0) & (yx[1] % k == 0); bb_ = bv if extra is None else BVH(*extra); v = bb_.ao(ph[sub], nh[sub], ao, 2e-3, ao_dist); g = np.zeros((S // k, S // k), np.float32); w = g.copy(); g[yx[0][sub] // k, yx[1][sub] // k] = v; w[yx[0][sub] // k, yx[1][sub] // k] = 1; g = blur(g, 1.2) / (blur(w, 1.2) + 1e-4)
        from scipy.ndimage import zoom
        out['ao'] = zoom(g, k, order=1) if k > 1 else g
    for n_, a_ in (attrs or {}).items(): out[n_] = put(ip(a_))
    return out
def warp2(src, dst, x):
    """2D thin-plate warp of points x (N,2): src landmarks -> dst landmarks"""
    a = np.asarray(src, float); r2 = lambda d: np.where(d > 0, d * d * np.log(d + 1e-12), 0); K = r2(np.linalg.norm(a[:, None] - a[None], axis=2)); Q = np.c_[np.ones(len(a)), a]; w = np.linalg.solve(np.block([[K + 1e-6 * np.eye(len(a)), Q], [Q.T, np.zeros((3, 3))]]), np.r_[np.asarray(dst, float), np.zeros((3, 2))]); o = np.empty((len(x), 2))
    for i in range(0, len(x), 200000): q = x[i:i + 200000]; o[i:i + 200000] = r2(np.linalg.norm(q[:, None] - a[None], axis=2)) @ w[:-3] + np.c_[np.ones(len(q)), q] @ w[-3:]
    return o
def sample(img, x, y):
    """bilinear, clamped, pixel coordinates"""
    H, Wd = img.shape[:2]; x = np.clip(x, 0, Wd - 1.001); y = np.clip(y, 0, H - 1.001); x0, y0 = x.astype(int), y.astype(int); fx, fy = (x - x0), (y - y0)
    if img.ndim == 3: fx, fy = fx[..., None], fy[..., None]
    return ((img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx) * (1 - fy) + (img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx) * fy).astype(np.float32)
def skin(V, F, bones, smooth_it=10, power=5., limit=4, fix=None):
    """bones: {name: [(a, b, radius)...]}; fix(D, names) edits the distance table"""
    names = list(bones); D = np.full((len(V), len(names)), 1e3)
    for i, n in enumerate(names):
        for a, b, r in bones[n]: D[:, i] = np.minimum(D[:, i], seg(V, a, b)[0] / r)
    if fix: D = fix(D, names)
    w = 1 / np.maximum(D, 1e-4) ** power; w /= w.sum(1, keepdims=True); A = adj(F, len(V)); w = smooth(A, w, smooth_it); return names, trim(w, limit)
def trim(w, limit=4):
    if w.shape[1] > limit: t = np.sort(w, 1)[:, -limit][:, None]; w = np.where(w >= t, w, 0)
    w = np.where(w < .01, 0, w); return w / np.maximum(w.sum(1, keepdims=True), 1e-9)
def mirror4(a): a = np.concatenate([a, a[:, ::-1]], 1); return np.concatenate([a, a[::-1]], 0)
def tilecrop(img, x0, y0, w, h=None):
    """a crop made seamless by mirroring, its slow light gradients removed"""
    c = img[y0:y0 + (h or w), x0:x0 + w]; lo = blur(c, w / 6); return mirror4(c / (lo + 1e-4) * c.mean((0, 1)))
def fill_bg(img, bg, grow=3):
    """replace background pixels of a photograph by the nearest pixel of the animal, so an outline never bleeds in"""
    from scipy import ndimage as nd
    m = nd.binary_dilation(bg, iterations=grow); i = nd.distance_transform_edt(m, return_distances=False, return_indices=True); return img[i[0], i[1]]
def cards(P, N, D, L, Wd, seg=3, droop=.35, lift=.35, curl=.15, rng=None, ucells=4, uw=.25, cells=None):
    """hair cards: roots P, surface normals N, growth directions D, lengths L, widths Wd -> V, F, UV, root index. v runs from the root (top of the picture) to the tip"""
    rng = rng or np.random.RandomState(0); n = len(P); T = D - N * (D * N).sum(1, keepdims=True); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9; B = np.cross(N, T); B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-9; V, F, UV, R = [], [], [], []
    tw = rng.uniform(-.6, .6, n)[:, None]; cell = rng.randint(0, ucells, n) if cells is None else rng.choice(ucells, n, p=np.array(cells) / sum(cells)); B2 = B * np.cos(tw) + N * np.sin(tw); u0 = cell * (1 / ucells) + rng.uniform(0, 1 / ucells - uw if uw < 1 / ucells else 0, n); fl = rng.rand(n) < .5; cu = rng.uniform(-curl, curl, n)[:, None]; p = P - N * (.006 * 0 + L[:, None] * .04); d = T * np.cos(lift) + N * np.sin(lift); vid = 0
    for k in range(seg + 1):
        t = k / seg; w = Wd[:, None] * (1 - .55 * t ** 1.5) * .5
        for s in (-1, 1): V.append(p + B2 * w * s); UV.append(np.stack([np.where(fl, u0 + uw * (s * .5 + .5), u0 + uw * (.5 - s * .5)), np.full(n, .945 - .90 * t)], 1)); R.append(np.arange(n))      # the roots are at the top of the picture (v = 1 in Blender); stays off both ends, so tips never blend with roots
        d = d + np.array([0, 0, -1.]) * droop / seg + B * cu / seg - N * .18 / seg; d /= np.linalg.norm(d, axis=1, keepdims=True); p = p + d * (L[:, None] / seg)
    i = np.arange(n)
    for k in range(seg): a, b_, c, e = i + 2 * k * n, i + (2 * k + 1) * n, i + (2 * k + 3) * n, i + (2 * k + 2) * n; F += [np.stack([a, c, b_], 1), np.stack([a, e, c], 1)]     # front face = outward, or double-sided shading flips the normals black
    return np.concatenate(V), np.concatenate(F), np.concatenate(UV), np.concatenate(R)
def scatter(V, F, dens, n, rng):
    """n random surface points, probability ~ area x per-vertex density -> points, face index, bary"""
    fn = fnormals(V, F); a = np.linalg.norm(fn, axis=1) * dens[F].mean(1); c = np.cumsum(a); i = np.searchsorted(c, rng.rand(n) * c[-1]).clip(0, len(F) - 1); s, t = rng.rand(n), rng.rand(n); m = s + t > 1; s[m], t[m] = 1 - s[m], 1 - t[m]; b = np.stack([1 - s - t, s, t], 1); return (V[F[i]] * b[:, :, None]).sum(1), i, b


def eye_maps(src, out, iris, sclera=(.80, .72, .58), S=512, grow=1.0, redness=.0, rough=.10):
    """recolour a photographed eyeball sheet (two eyes): iris = linear rgb of its brightest fibres; writes base, emis (iris + pupil mask for eye-shine) and orm"""
    from PIL import Image
    im = np.asarray(Image.open(src).convert('RGB').resize((S, S), Image.LANCZOS), np.float32) / 255; lin = im ** 2.2; yy, xx = np.mgrid[0:S, 0:S] / S; E = np.zeros((S, S)); o = lin * np.array(sclera, np.float32)
    for cx, cy in ((.705, .298), (.290, .710)):
        r = np.hypot(xx - cx, yy - cy); R0 = .117; m = 1 - np.clip((r - R0 * .97) / .006, 0, 1); lum = lin.max(-1); L_ = np.clip(lum / np.percentile(lum[m > .9], 92), 0, 1.15) ** .75; fib = L_ * np.where(r < R0 * .62, 1.25, .95); p = np.clip((r - .036 * grow) / .006, 0, 1); col = fib[..., None] * np.array(iris, np.float32) * p[..., None]; o = o * (1 - m[..., None]) + col * m[..., None]; E = np.maximum(E, m * (.35 + .65 * (1 - np.clip((r - .045) / .05, 0, 1))))
        ring = np.clip((r - .12) / .07, 0, 1) * (r < .29); o *= (1 - ring[..., None] * np.array([.25, .55, .6]) * (.5 + redness))
    s8 = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); s8(np.clip(o, 0, 1) ** (1 / 2.2)).save(out + '_base.png'); s8(np.repeat(E[..., None], 3, 2)).save(out + '_emis.png'); s8(np.dstack([np.ones((S, S)), np.full((S, S), rough), np.zeros((S, S))])).resize((64, 64)).save(out + '_orm.png')
