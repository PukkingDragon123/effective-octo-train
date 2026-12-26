# Step 4a (python3): the hair card picture: real strand geometry (a thousand tapered hairs in four locks) ray-cast from the front.
#   python3 hhairtex.py <out.png> [size]
import sys, numpy as np
from PIL import Image
from hlib import *
out, N = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1024
R = np.random.RandomState(7)
V, F, C_ = [], [], []
nv = 0
# four locks side by side, root at the top: dense, ropy wet, thin, a few stray hairs
LOCKS = [(620, .108, .5, .10, 1.0), (340, .080, 2.4, .22, 1.0), (130, .088, 1.0, .20, .95), (24, .09, .8, .35, .85)]
for k, (n, w, clump, stray, fat) in enumerate(LOCKS):
    cx = (k + .5) / 4
    sub = R.uniform(-1, 1, (9 if k != 1 else 6, 1)) * w
    ph = R.rand(9) * 6.28
    for i in range(n):
        x0 = R.uniform(-1, 1) * w * (1 - .15 * R.rand())
        c = np.argmin(np.abs(sub[:, 0] - x0))
        L = R.uniform(.70, .995) if R.rand() < .75 else R.uniform(.35, .8)
        t = np.linspace(0, 1, 18)
        pull = (1 - np.exp(-t * 1.6 * clump)) * min(1, .55 + .2 * clump)
        x = x0 * (1 - pull) + (sub[c, 0] * (1 - .35 * t) + .014 * np.sin(t * 5 + ph[c]) * t) * pull
        x = x + R.normal(0, .006) * t + stray * .05 * np.sin(t * R.uniform(3, 9) + R.rand() * 6.28) * t * R.normal()
        x = np.clip(x, -.118, .118)
        z = R.uniform(-.03, .03) + .012 * np.sin(t * 6 + ph[c])
        r = .00105 * fat * R.uniform(.6, 1.3) * (1 - .7 * t ** 3)
        P = np.stack([cx + x, 1.0 - t * L, z], 1)
        T = np.gradient(P, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        S = np.stack([T[:, 1], -T[:, 0], T[:, 0] * 0], 1)
        ring = np.stack([P - S * r[:, None], P + np.array([0, 0, 1]) * r[:, None], P + S * r[:, None]], 1)
        a = np.arange(17)
        for q in (0, 1):
            b = nv + a * 3 + q
            F += [np.stack([b, b + 1, b + 3], 1), np.stack([b + 1, b + 4, b + 3], 1)]
        V.append(ring.reshape(-1, 3))
        C_.append(np.repeat(((R.uniform(.30, 1.0) ** 1.2) * (.72 + .28 * t))[:, None], 3, 1).reshape(-1))
        nv += len(P) * 3
V, F, C_ = np.concatenate(V), np.concatenate(F), np.concatenate(C_)
b = BVH(V, F)
SS = 4
acc, al, an = np.zeros((N * N, 3)), np.zeros(N * N), np.zeros((N * N, 3))
rj = np.random.RandomState(1)
for s in range(SS * SS):
    ox, oy = ((s % SS) + .5) / SS, ((s // SS) + .5) / SS
    X, Y = np.meshgrid((np.arange(N) + ox) / N, 1 - (np.arange(N) + oy) / N)
    o = np.stack([X.ravel(), Y.ravel(), np.full(N * N, 1.)], 1)
    t, i = b.rays(o, np.tile([0, 0, -1.], (N * N, 1)), 0, 3)
    h = i >= 0
    tr = F[i[h]]
    n = np.cross(V[tr[:, 1]] - V[tr[:, 0]], V[tr[:, 2]] - V[tr[:, 0]])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    n *= np.sign(n[:, 2:3])
    z = 1 - t[h]
    lit = .55 + .45 * np.clip(n @ np.array([-.5, .1, .86]), 0, 1)
    c = C_[tr].mean(1) * lit * (.55 + .45 * np.clip((z + .035) / .07, 0, 1))     # deeper hairs sit in the shade of the others
    acc[h] += c[:, None]
    al[h] += 1
    an[h] += n
rgb = acc / np.maximum(al, 1)[:, None]
a = al / (SS * SS)
rgb = rgb.reshape(N, N, 3)
m = al.reshape(N, N) > 0
rgb = dilate(rgb, m)
# keep thin hairs alive through the alpha test and the mip levels
a = np.clip(a.reshape(N, N) * 1.7, 0, 1)
Image.fromarray((np.dstack([np.clip(rgb, 0, 1) ** .4545, a]) * 255 + .5).astype(np.uint8)).save(out)
n = an.reshape(N, N, 3)
n = dilate(n / np.maximum(al.reshape(N, N), 1)[..., None], m)
n[..., :2] *= .62
n[..., 2] = np.maximum(n[..., 2], .35)
n /= np.linalg.norm(n, axis=-1, keepdims=True)
Image.fromarray(((n * .5 + .5) * 255 + .5).astype(np.uint8)).save(out.replace('.png', '_nor.png'))
print('HAIRTEX', out, 'cover', a.mean().round(3))
