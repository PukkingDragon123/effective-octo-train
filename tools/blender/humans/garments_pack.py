# garments_pack.py <work dir>: bakes the relief of every garment (g/*_hi -> g/*_low), binds it to the body and adds it to the
# pack as proxies gar_<name> (part 7) with aux = weave coordinates (m), looseness, angle; relief maps go to mh/tex/gar_<name>.webp
import sys, os, glob, json, numpy as np
from scipy.ndimage import gaussian_filter as G
from scipy.spatial import cKDTree
from PIL import Image
from mhdata import *
F = sys.argv[1]; p = Pack(); m = p.m; b0, T0 = p.b0, p.base; JN = {n: i for i, n in enumerate(p.names)}; J = p.arr(m['b0joints']).reshape(-1, 3).astype(float); jn = lambda n: J[JN[n]]; S = 768
W0 = np.zeros((len(b0), len(p.names))); np.add.at(W0, (np.arange(len(b0))[:, None], p.si), p.sw); n0 = vnormals(b0, T0); cen = cKDTree(b0[T0].mean(1)); kb = cKDTree(b0); sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
for n in p.names:  # clothes ride the forearm and the shin, never the fingers or the foot
    for sd in 'lr':
        if n.endswith('_' + sd) and n.split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky'): W0[:, JN['lowerarm_' + sd]] += W0[:, JN[n]]; W0[:, JN[n]] = 0
        if n.endswith('_' + sd) and n.split('_')[0] in ('foot', 'ball'): W0[:, JN['calf_' + sd]] += W0[:, JN[n]]; W0[:, JN[n]] = 0
yP, yK, yA, xS = jn('pelvis')[1], jn('calf_l')[1], jn('foot_l')[1], jn('upperarm_l')[0]; names = []
for f in sorted(glob.glob(F + '/g/*_low.npz')):
    name = os.path.basename(f)[:-8]; lo, hi = np.load(f), np.load(f.replace('_low', '_hi')); v, t, uv, fs = lo['v'], lo['t'], lo['uv'].copy(), lo['slot']; uv[..., 1] = 1 - uv[..., 1]; hv, ht = hi['v'], hi['t']; tube = name in ('sarong', 'skirt', 'gown'); leg = name in ('trousers', 'shorts')
    hn = vnormals(hv, ht); kh = cKDTree(hv); j = kh.query(v)[1]; loose = hi['loose'][j]; vs = hi['slot'][j]; fslot = np.where(fs == 3, 3, np.array([np.bincount(vs[q][vs[q] < 3], minlength=1).argmax() if (vs[q] < 3).any() else 0 for q in t])); vn = vnormals(v, t)
    # weave: metres around / along each tube of cloth, per face so wraps and sleeve seams do not smear
    c = v[t].mean(1); arm = (np.abs(c[:, 0]) > xS + .035) & (c[:, 1] > yP + .12) & (not tube) & (not leg); sg = np.sign(c[:, 0]); X = v[t]
    if leg: ax = sg[:, None] * np.interp(X[..., 1], [yA, yP - .08], [abs(jn('foot_l')[0]), abs(jn('thigh_l')[0])]); th = np.arctan2(X[..., 0] - ax, X[..., 2] - jn('calf_l')[2]); R = .078; al = X[..., 1]
    else: th = np.where(arm[:, None], np.arctan2(X[..., 2] - jn('lowerarm_l')[2], X[..., 1] - jn('upperarm_l')[1]), np.arctan2(X[..., 0], X[..., 2] - .01)); R = np.where(arm, .055, .155)[:, None]; al = np.where(arm[:, None], X[..., 0], X[..., 1])
    th = np.where((np.ptp(th, axis=1) > np.pi)[:, None] & (th < 0), th + 2 * np.pi, th); wv = np.stack([th * R, al], 2) if not (leg and False) else None
    key = np.c_[t.reshape(-1), np.round(uv.reshape(-1, 2) * 8192), np.round(wv.reshape(-1, 2) * 300), np.repeat(fslot, 3)].astype(np.int64); _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); T = inv.reshape(-1, 3); src = t.reshape(-1)[fi]; P, U, Wv, Sl = v[src], uv.reshape(-1, 2)[fi], wv.reshape(-1, 2)[fi], np.repeat(fslot, 3)[fi]; N = vn[src]
    # ---- relief
    a3 = np.r_[np.c_[ht[:, 0], ht[:, 1]], np.c_[ht[:, 1], ht[:, 2]], np.c_[ht[:, 2], ht[:, 0]]]; A = csr_matrix((np.ones(len(a3) * 2), (np.r_[a3[:, 0], a3[:, 1]], np.r_[a3[:, 1], a3[:, 0]])), (len(hv),) * 2); dg = np.asarray(A.sum(1)).ravel()[:, None] + 1e-9; h1 = hv.copy(); ms = np.linalg.norm(hv[ht[:, 0]] - hv[ht[:, 1]], axis=1).mean()
    for _ in range(int(min(120, (.012 / ms) ** 2 * 4))): h1 = .5 * h1 + .5 * (A @ h1) / dg
    cav = np.clip(((hv - h1) * hn).sum(1) / .004, -1, 1)
    q = U * S; pid, bc, _ = rast(np.c_[q, np.zeros(len(q))], T, S, S); ii = np.where(pid >= 0); I, bx = T[pid[ii]], bc[ii]; at = lambda a: np.einsum('nk,nkc->nc', bx, a[I]); E1, E2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]; qq = q[T]; a, b = qq[:, 1] - qq[:, 0], qq[:, 2] - qq[:, 0]; fn = np.cross(E1, E2); A2 = (fn ** 2).sum(1, keepdims=True) + 1e-20
    gu = (a[:, :1] * np.cross(E2, fn) + b[:, :1] * np.cross(fn, E1)) / A2; gv = (a[:, 1:] * np.cross(E2, fn) + b[:, 1:] * np.cross(fn, E1)) / A2; Q, Nq = at(P), at(N); Nq /= np.linalg.norm(Nq, axis=1, keepdims=True); fq = pid[ii]; Tu, Tv = gu[fq], gv[fq]; Tu = Tu - Nq * (Tu * Nq).sum(1, keepdims=True); Tv = Tv - Nq * (Tv * Nq).sum(1, keepdims=True); mx = np.maximum(np.linalg.norm(Tu, axis=1), np.linalg.norm(Tv, axis=1))[:, None] + 1e-20; Tu, Tv = Tu / mx, Tv / mx
    d, k = kh.query(Q, k=6, workers=4); w = np.exp(-(d / (ms * .9)) ** 2) * ((hn[k] * Nq[:, None]).sum(2) > .25); w = w + 1e-9; w /= w.sum(1, keepdims=True); ns = (hn[k] * w[..., None]).sum(1); dz = np.clip((ns * Nq).sum(1), .4, 2); cv = (cav[k] * w).sum(1)
    im = np.zeros((S, S, 3), np.float32) + .5; im[ii] = np.clip(np.c_[(ns * Tu).sum(1) / dz / 2.4 + .5, (ns * Tv).sum(1) / dz / 2.4 + .5, cv * .5 + .5], 0, 1); mk = (pid >= 0).astype(np.float32); o = im * mk[..., None]; out = im.copy()
    for s in (1.5, 5): g = G(mk, s); out = np.where((mk > 0)[..., None], im, np.where((g > .02)[..., None], np.dstack([G(o[..., c_], s) for c_ in range(3)]) / (g[..., None] + 1e-5), out))
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(f'{PACK}/tex/gar_{name}.webp', quality=88, method=6)
    # ---- binding: nearest body triangle, smoothed skin weights
    kk = cen.query(P, k=8)[1]; best = np.full(len(P), 9.); bi = np.zeros((len(P), 3), int); bw = np.zeros((len(P), 3))
    for r in range(8):
        tt = T0[kk[:, r]]; A_, B_, C_ = b0[tt[:, 0]], b0[tt[:, 1]], b0[tt[:, 2]]; e0, e1, e2 = B_ - A_, C_ - A_, P - A_; d00, d01, d11, d20, d21 = [(x * y).sum(1) for x, y in ((e0, e0), (e0, e1), (e1, e1), (e2, e0), (e2, e1))]; de = d00 * d11 - d01 ** 2 + 1e-20; y = (d11 * d20 - d01 * d21) / de; z_ = (d00 * d21 - d01 * d20) / de; bb = np.clip(np.c_[1 - y - z_, y, z_], 0, 1); bb /= bb.sum(1, keepdims=True); dd = np.linalg.norm(P - np.einsum('nk,nkc->nc', bb, b0[tt]), axis=1); g = dd < best; best[g] = dd[g]; bi[g] = tt[g]; bw[g] = bb[g]
    dn, jn_ = kb.query(v, k=10); w = 1 / (dn + .006) ** 2; w /= w.sum(1, keepdims=True); W = (W0[jn_] * w[..., None]).sum(1)
    if tube:
        W[:] = 0; l = sm(-.10, .10, v[:, 0]); th_ = sm(yP - .0, yP - .19, v[:, 1]); ca = sm(yK + .10, yK - .10, v[:, 1])
        for sd, s_ in (('l', l), ('r', 1 - l)): W[:, JN['thigh_' + sd]] = th_ * (1 - ca) * s_; W[:, JN['calf_' + sd]] = th_ * ca * s_
        W[:, JN['pelvis']] = 1 - th_
    if name == 'sabai':
        tl = loose > .001; W[tl] = 0; W[tl, JN['spine_03']] = 1; f_ = np.where(tl, 0, 1)
    e = np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]; A = csr_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v),) * 2); dg = np.asarray(A.sum(1)).ravel()[:, None] + 1e-9
    for _ in range(3): W = np.where(dg > .5, .5 * W + .5 * (A @ W) / dg, W)
    if (fs == 3).any():
        bv = np.zeros(len(v), bool); bv[t[fs == 3]] = True; lab = connected_components(A)[1]; ko = cKDTree(v[~bv]); Wo = W[~bv]
        for l_ in np.unique(lab[bv]): q_ = lab == l_; W[q_] = Wo[ko.query(v[q_].mean(0))[1]]
    si = np.argsort(-W, 1)[:, :4]; sw = np.take_along_axis(W, si, 1); sw /= sw.sum(1, keepdims=True) + 1e-9
    # ---- body triangles that the garment covers completely
    ed = np.sort(e, 1); _, i_, c_ = np.unique(ed, axis=0, return_index=True, return_counts=True); bd = np.unique(ed[i_[c_ == 1]]); hide = []
    if not tube:
        cl = np.setdiff1d(np.unique(t[fs != 3]), []); d1, j1 = cKDTree(v[cl]).query(b0); dB = cKDTree(v[bd]).query(b0)[0] if len(bd) else np.full(len(b0), 9.); cov = (d1 < .055) & (dB > .034) & ((n0 * (v[cl][j1] - b0)).sum(1) > -.004); bandy = cov[T0].all(1); hide = np.where(bandy)[0]
    aux = np.c_[np.round(Wv * 8000), np.round(loose[src] * 30000), np.round((np.arctan2(P[:, 0], P[:, 2] - .01) / (2 * np.pi) % 1) * 30000)]
    q_ = put(np.round(U * 65535), 'u16'); pr = proxy(p, 'garment', 7, P, U, T, bi, bw, si[src], sw[src], weld=src, extra={'pairs': m['proxies']['shell_top_t']['pairs'] if 'shell_top_t' in m['proxies'] else m['garPairs']['pairs'], 'ref': m['proxies']['shell_top_t']['ref'] if 'shell_top_t' in m['proxies'] else m['garPairs']['ref'], 'aux': put(aux, 'i16'), 'slot': put(Sl, 'u8'), 'hide': put(hide, 'u16'), 'layer': len(names)}); m['garPairs'] = {'pairs': pr['pairs'], 'ref': pr['ref']}; m['proxies']['gar_' + name] = pr; names.append(name); print(name, 'verts', len(P), 'tris', len(T), 'hides', len(hide))
m['garments'] = names; save(p)
man = json.load(open(PACK + '/tex/manifest.json')); man['garments'] = [f'gar_{n}.webp' for n in names]; json.dump(man, open(PACK + '/tex/manifest.json', 'w'), indent=1)
