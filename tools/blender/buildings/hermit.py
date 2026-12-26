"""The gilded old man of the Ma Ruay altar: a MakeHuman (CC0) body seated by hermit_pose.py and dressed by the
cloth simulation in hermit_cloth.py (data/hermit.npz). Origin = centre of the seat surface, front +Z, life size."""
import os
from tb import *
from parts import *


def boxuv(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    k = np.argmax(np.abs(n), 1)
    ax = np.array([[2, 1], [0, 2], [0, 1]])[k]
    P = V[F]
    return np.stack([np.take_along_axis(P, ax[:, None, None, 0].repeat(3, 1), 2)[..., 0], np.take_along_axis(P, ax[:, None, None, 1].repeat(3, 1), 2)[..., 0]], -1)


def cloth(d, k):
    X, U, per = d[k].astype(float), d[k + '_uv'].astype(float), float(d[k + '_per'])
    nv, nu = X.shape[:2]
    i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu if per else nu - 1), indexing='ij')
    j2 = (j + 1) % nu
    a, b, c, e = i * nu + j, i * nu + j2, (i + 1) * nu + j2, (i + 1) * nu + j
    F = np.concatenate([np.stack([a, e, c], -1).reshape(-1, 3), np.stack([a, c, b], -1).reshape(-1, 3)])
    uv = U.reshape(-1, 2)[F]
    if per:
        w = uv[:, :, 0]
        uv[:, :, 0] = np.where(w.max(1, keepdims=True) - w > per / 2, w + per, w)
    if bool(d[k + '_flip']):
        F, uv = F[:, ::-1], uv[:, ::-1]
    return X.reshape(-1, 3), F, uv


def body(d, lo, hi):
    """faces whose weight to the head bone lies in lo..hi (body and head overlap down the neck)"""
    V, F, w = d['V'].astype(float), d['F'].astype(int), d['w_head']
    y = V[F][:, :, 1].max(1)
    m = (w[F].min(1) <= hi) & (w[F].max(1) >= lo) & ~((y > -.29) & (y < -.05))  # the shins end well under the cloth
    u, i = np.unique(F[m], return_inverse=True)
    return V[u], i.reshape(-1, 3)


def head(d):
    """The head on its own, origin at the neck joint: it can turn"""
    b = Builder(12)
    o = d['headpos'].astype(float)
    V, F = body(d, .04, 1)
    b.add('gilt', (V - o, F, boxuv(V, F)), ao=.9, dirt=.8)
    for e in ('eyeL', 'eyeR'):
        c = d[e]
        a = np.linspace(0, PI, 9)
        b.add('gilt', lathe(np.stack([np.sin(a) * c[3], -np.cos(a) * c[3]], 1).tolist(), 14), c[:3] - o, ao=.4)
    return b.finish(angle=70, near=.05, far=.35, strength=.95)


def build(n=None):
    d = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'hermit.npz'))
    if n == 'hermit_head':
        return head(d)
    b = Builder(11)
    V, F = body(d, 0, .9)
    b.add('gilt', (V, F, boxuv(V, F)), ao=.9, dirt=.8)

    def worn(hem):  # sun-bleached on top, sooty and hand-dirty where it hangs
        def f(P, C):
            n1 = fbm(P, 3.1, 4)
            k = np.clip(.88 + n1 * .5 + .10 * smooth(-.1, .25, P[:, 1]), .55, 1.12)
            h = (1 - smooth(hem, hem + .13, P[:, 1] + n1 * .08)) * .42
            C = C * (k * (1 - h))[:, None]
            return C
        return f
    b.add('g:cloth_static', cloth(d, 'lap'), col=0xb07a20, double=True, tint=worn(-.46), ao=.5, dirt=.25, uvs=2.2)
    b.add('g:cloth_static', cloth(d, 'band'), col=0x6e2418, double=True, tint=worn(-9), ao=.6, dirt=.3, uvs=2.2)
    b.add('g:cloth_static', cloth(d, 'sash'), col=0xc08a2c, double=True, tint=worn(-9), ao=.6, dirt=.25, uvs=2.2)
    # a root for a staff: knots, a hooked top polished by hands
    S = d['staff'].astype(float)
    S[0, 1] = -.5
    P = curve(np.r_[S, [S[-1] + [.03, .045, .012], S[-1] + [.085, .035, .02], S[-1] + [.105, -.015, .02]]], 70)
    r = lambda t: .0135 * (1 + .16 * np.sin(np.asarray(t) * 41) ** 6 + .10 * np.sin(np.asarray(t) * 97 + 1) ** 8 - .18 * np.asarray(t))
    b.add('wood', tube(P, r, 9), col=0x8a6648, vary=0, ao=.6, dirt=.5, deform=lambda V: V + noise(V, 26)[:, None] * [.0018, 0, .0018])
    return b.finish(angle=70, near=.10, far=.7, strength=.95)
