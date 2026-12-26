# The giant hand at the shrine, step 1 (system python): the hand sculpt by cgspektor (CC BY, sketchfab b043f35a...) straightened, starved
# and elongated on the hand skeleton of src/creatures/hand.js, with its own anatomy (tendons, knuckles, creases) drawn out and veins added.
# unit = palm length, wrist at the origin, fingers +Z, palm -Y (glTF +Z), thumb +X. Writes <work>/hand/sculpt.npz + joints2.json
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
D = W + '/hand'; q = np.load(W + '/cghand.npz'); V, F = weld(q['V'].astype(float), q['F'].astype(np.int64), 1e-5)
keep = (V[:, 2] < .488)[F].all(1); V, F = compact(V, F[keep]); V = V * [1, -1, -1]                       # cut the closed wrist cap, fingers up, palm to -Y
HJ = {'i': [(.085, .100), (.105, .255), (.122, .335), (.136, .425)], 'm': [(-.010, .110), (-.012, .285), (-.012, .395), (-.010, .490)], 'r': [(-.100, .100), (-.135, .260), (-.146, .365), (-.152, .445)],
      'p': [(-.178, .070), (-.235, .200), (-.262, .285), (-.280, .352)], 't': [(.050, -.130), (.140, -.030), (.205, .020), (.280, .070)]}
LEN = {'i': 1.30, 'm': 1.23, 'r': 1.30, 'p': 1.42, 't': 1.16}; bv = BVH(V, F); K = 1 / .310
def rotm(ax, a):
    ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def mid(x, z): o = np.array([[x, -1, z], [x, 1, z]]); t, _ = bv.rays(o, np.array([[0, 1., 0], [0, -1., 0]]), 0, 3); return np.array([x, (-1 + t[0] + 1 - t[1]) / 2, z])
J = {f: [mid(*k) for k in v[:3]] + [mid(v[3][0] * .75 + v[2][0] * .25, v[3][1] * .75 + v[2][1] * .25)] for f, v in HJ.items()}
for f in J: J[f][3] = J[f][2] + (J[f][3] - J[f][2]) / .75
wr = mid(-.065, -.200); el = mid(-.070, -.470)
bones = {'arm': [(el, wr, 1.6)], 'wrist': [(wr, J[f][0], 1.2) for f in 'imrp'] + [(wr, J['t'][0], 1.2)]}
for f in J:
    for k in range(3): bones[f + str(k + 1)] = [(J[f][k], J[f][k + 1], .9 if f != 't' else 1.1)]
names, w = skin(V, F, bones, 30, 6); M = {'arm': np.eye(4), 'wrist': np.eye(4)}; N = {}
def turn(a, b): ax = np.cross(a, b); s = np.linalg.norm(ax); return rotm(ax, np.arctan2(s, a @ b)) if s > 1e-7 else np.eye(3)
for f, v in J.items():
    d0 = v[3] - v[0]; base = d0 / np.linalg.norm(d0)
    if f != 't': base = np.array([base[0] * .80, -.055, 1.]); base /= np.linalg.norm(base)              # curl 0 = straight in the palm plane
    h = v[0].copy(); N[f] = [h.copy()]
    for k in range(3):
        u = v[k + 1] - v[k]; L = np.linalg.norm(u); u /= L; tg = base if f != 't' else u * .6 + base * .4; tg = tg / np.linalg.norm(tg); s = 1 + (LEN[f] - 1) * (1.0 if k else .85)
        S = np.eye(3) * .97 + (s - .97) * np.outer(u, u); R = turn(u, tg); m = np.eye(4); m[:3, :3] = R @ S; m[:3, 3] = h - R @ S @ v[k]; M[f + str(k + 1)] = m; h = h + tg * L * s; N[f].append(h.copy())
MM = np.stack([M[n] for n in names]); V = np.einsum('ij,jkl,il->ik', w, MM, np.c_[V, np.ones(len(V))])[:, :3]
T_ = lambda p: (np.asarray(p) - wr) * K; V = T_(V); J = {f: np.array([T_(p) for p in v]) for f, v in N.items()}; A = adj(F, len(V)); print({f: v.round(3).tolist() for f, v in J.items()})
# ---- draw out what the sculptor put there: two bands of its own relief (tendons and knuckles; folds and creases)
Nn = vnormals(V, F); s1, s2, s3 = smooth(A, V, 6, .6), smooth(A, V, 40, .6), smooth(A, V, 260, .6); b1, b2 = ((V - s1) * Nn).sum(1), ((s1 - s2) * Nn).sum(1); b3 = ((s2 - s3) * Nn).sum(1); print('bands', np.std(b1), np.std(b2), np.std(b3))
WEB = lambda V: np.max([np.exp(-(np.linalg.norm((V - (J[a][0] * .56 + J[a][1] * .44 + J[b][0] * .56 + J[b][1] * .44) / 2) * [1, .6, .8], axis=1) / .15) ** 4) for a, b in ('im', 'mr', 'rp')], 0)
V = V + Nn * (1 - WEB(V))[:, None] * (np.clip(b1, -.006, .006) * .5 + np.clip(b2, -.02, .02) * .75 + np.clip(b3, -.03, .03) * .35)[:, None]
V, F, w = subdiv(V, F, (w,)) if len(F) < 260000 else (V, F, w); w = w[0] if isinstance(w, (list, tuple)) else w; A = adj(F, len(V)); print('mesh', len(V), len(F))
Nn = vnormals(V, F); Ns = smooth(A, Nn, 20); back = sstep(.10, .60, Ns[:, 1]); palm = sstep(.10, .60, -Ns[:, 1]); x, y, z = V.T; h = np.zeros(len(V)); xz = V[:, [0, 2]]
G = lambda d, s: np.exp(-(d / s) ** 2)
def path(pts, p=None):
    p = xz if p is None else p; pts = np.asarray(pts, float); d = np.full(len(p), 9.); t = np.zeros(len(p)); n = len(pts) - 1
    for i in range(n): di, ti = seg(p, pts[i], pts[i + 1])[:2]; k = di < d; d = np.where(k, di, d); t = np.where(k, (i + ti) / n, t)
    return d, t
def curve(pts, n=40):
    from scipy.interpolate import CubicSpline; pts = np.asarray(pts, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; return CubicSpline(t, pts)(np.linspace(0, t[-1], n))
j2 = {f: v[:, [0, 2]] for f, v in J.items()}
# extensor tendons: taut cords from the middle of the wrist to each knuckle, sunken between; they stand proud where the hand is starved
for f in 'imrp':
    c = curve([(-.02 + .10 * j2[f][0][0], -.06), (j2[f][0][0] * .62, .50), j2[f][0], j2[f][0] * .72 + j2[f][1] * .28]); d, t = path(c); h += back * .034 * G(d, .030) * sstep(-.02, .18, t) * (1 - .55 * sstep(.86, 1., t))
for a, b in ('im', 'mr', 'rp'):
    k = (j2[a][0] + j2[b][0]) / 2; d, t = path(curve([(k[0] * .45, .22), (k[0] * .82, .60), (k[0], .90)])); h -= back * .050 * G(d, .050) * sstep(0, .25, t) * (1 - .5 * sstep(.8, 1, t))
d, t = path([j2['t'][1] * .45 + j2['i'][0] * .55, j2['t'][0] * .75 + j2['i'][0] * .25]); h -= back * .060 * G(d, .085)                       # wasted muscle between thumb and forefinger
d, t = path(curve([(.12, -.12), (.33, .18), j2['t'][1], j2['t'][2]])); h += .022 * G(d, .026) * back                                              # the thumb's long tendon
h += .050 * G(np.linalg.norm(V - [-.25, .16, -.10], axis=1), .085) + .022 * G(np.linalg.norm(V - [.235, .06, -.08], axis=1), .08)                   # wrist bones
for x0, x1 in ((-.10, -.16), (.03, -.02), (.13, .10)): d, t = path(curve([(x0 * .6, .02), (x0, -.35), (x1, -1.0)])); h += back * .020 * G(d, .030) * sstep(.0, .3, t)
for x0, x1 in ((-.03, -.05), (.045, .02)): d, t = path(curve([(x0 * .8, .02), (x0, -.35), (x1, -1.0)])); h += palm * .034 * G(d, .028) * sstep(0, .2, t)
h -= .030 * sstep(-.12, -.40, z)
# joints: broad bony knuckles, wasted flesh between them; a real finger is narrowest in the middle of each bone
for f, v in J.items():
    up = np.array([0, 1., 0]) if f != 't' else np.array([.30, .88, .25]); rs = 1 if f != 'p' else .85
    h += .030 * rs * G(np.linalg.norm(V - v[0] - up * .13, axis=1), .085) * (f != 't')
    for j, a_, s_ in ((1, .016, .085), (2, .010, .065)): h += a_ * rs * (1 - .55 * palm) * G(np.linalg.norm((V - v[j]), axis=1), s_ * 1.35)
    for k in range(3):
        d, t = seg(V, v[k], v[k + 1])[:2]; own = np.exp(-(d / .17) ** 6); h -= (.022, .019, .004)[k] * rs * own * (1 - .6 * palm) * np.sin(np.clip(t, 0, 1) * np.pi) ** 1.3 * (1 if f != 't' or k else .3)
    # skin gathered over the back of each joint: an irregular fan of folds, deepest on the middle joint; one clean crease on the palm side
    for j, (n_, wd, dp) in enumerate(((3, .10, .010), (4, .062, .021), (3, .042, .013))):
        ax = v[min(j + 1, 3)] - v[max(j - 1, 0)]; ax = ax / np.linalg.norm(ax); r = V - v[j] - (up * .10 if j == 0 else 0); al = r @ ax; sd_ = r @ np.cross(ax, up); own = G(np.linalg.norm(r - al[:, None] * ax, axis=1), .20); al = al + .016 * fbm(V, 9, 3, seed=11 + j) + .55 * sd_ ** 2 * np.sign(al)
        m = back * own * np.exp(-(np.abs(al) / wd) ** 3) * (1 if j else .8); h += m * dp * .55; h -= m * dp * np.maximum(0, np.cos(al / wd * np.pi * n_ / 2 * .92)) ** 2.5 * (1 + .6 * fbm(V, 14, 3, seed=31 + j))
        if j: h -= palm * own * dp * (.75 * G(al, .010) + .35 * G(al - .040, .007))
# loose, crepey skin on the back; long life lines in the palm come from the sculpt itself
cr = fbm(V * [1.0, 1.0, 2.6], 9, 4, seed=8); h -= .012 * np.maximum(0, cr) * back * sstep(1.05, .85, z); cr2 = fbm(V * [1, 1, .35], 13, 4, seed=9); h -= .008 * np.maximum(0, cr2) * palm * sstep(1.2, .9, z); h -= palm * .040 * G(np.linalg.norm(xz - np.array([-.02, .52]), axis=1), .24)
# veins: a branching net over the tendons, onto the wrist and up the forearm
vein = np.zeros(len(V)); wp = np.c_[fbm(V, 4, 3, seed=5), fbm(V, 4, 3, seed=6)] * .030; q2 = xz + wp
VN = [(.024, [(.02, -1.5), (.06, -.9), (.15, -.45), (.20, -.10), (.17, .25), (.24, .55), (.24, .86)]), (.020, [(.17, .25), (.03, .42), (.00, .62), (-.02, .88)]), (.018, [(.03, .42), (-.14, .36), (-.24, .58), (-.26, .84)]), (.021, [(-.14, .36), (-.24, .10), (-.27, -.30), (-.22, -.8), (-.16, -1.5)]),
      (.016, [(.17, .25), (.32, .36), (.40, .62)]), (.014, [(.06, -.9), (-.08, -.62), (-.20, -.42)]), (.013, [(.15, -.45), (.24, -.62), (.26, -1.0)]), (.012, [(-.24, .58), (-.34, .66), (-.38, .80)]), (.012, [(.24, .55), (.13, .70), (.09, .88)])]
for w0, pts in VN: d, t = path(curve(pts, 60), q2); g = G(d, w0); h += back * w0 * .85 * g * (1 - .6 * sstep(.8, 1, t)); vein = np.maximum(vein, back * g)
for f in 'imrp':
    for sg in (-1, 1): a, b, c = J[f][0][[0, 2]], J[f][1][[0, 2]], J[f][2][[0, 2]]; o = np.array([.055 * sg, 0]); d, t = path(curve([a * .8 + b * .2 + o * .8, a * .45 + b * .55 + o * .7, b + o * 1.1, b * .5 + c * .5 + o * .6]), xz + wp * .5); g = G(d, .011); h += back * .0075 * g * np.sin(np.pi * np.clip(t, 0, 1)); vein = np.maximum(vein, back * g * .7)
V = V + Nn * (smooth(A, h, 2) * (1 - WEB(V)))[:, None]; V = smooth(A, V, 2, .35)
# webs that stretched when the fingers were drawn apart
for a, b in ('im', 'mr', 'rp'): c = (J[a][0] * .62 + J[a][1] * .38 + J[b][0] * .62 + J[b][1] * .38) / 2; V = smooth(A, V, 5, .5, np.clip(1.4 * G(np.linalg.norm((V - c) * [1, .6, 1], axis=1), .075), 0, 1))
# the forearm is longer than the sculpt's: most of it stays under the ground
lo = V[:, 2] < -.62; V[lo, 2] = -.62 + (V[lo, 2] + .62) * (1.72 / max(1e-3, -.62 - V[:, 2].min())); print('z', V[:, 2].min(), V[:, 2].max())
json.dump(dict(J={f: v.tolist() for f, v in J.items()}, arm=[T_(el)[0], 0, float(V[:, 2].min())]), open(D + '/joints2.json', 'w'))
np.savez(D + '/sculpt.npz', V=V, F=F, w=w, names=np.array(names), vein=vein)
