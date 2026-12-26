# Step 3c (python3): fabrics from CC0 scans (Poly Haven), dyed and worn.   python3 hfabric.py <work> <fabric dir>
import sys, numpy as np
from PIL import Image
work, fab = sys.argv[1:3]
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
rd = lambda n, s=1024: np.asarray(Image.open(f'{fab}/{n}_2k.jpg').convert('RGB').resize((s, s), Image.LANCZOS), np.float32) / 255
hexl = lambda h: lin(np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255)
sv = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{work}/fab_{n}.png')
lum = lambda a: (lin(a) @ np.array([.2126, .7152, .0722]))[..., None]


def dyed(src, name, lo, hi, gain=1.0, sat=0.0, rough=(.55, .9), diff='diff', k=None):
    c = rd(f'{src}_{diff}')
    L = lum(c)
    L = L / L.mean() * gain
    t = np.clip((L - .55) / .9, 0, 1)
    o = (hexl(lo) * (1 - t) + hexl(hi) * t) * np.clip(L, .4, 1.6) ** .5
    if sat:
        o = o * (1 - sat) + lin(c) * k * sat
    arm = rd(f'{src}_arm')
    sv(srgb(o), name + '_col')
    sv(rd(f'{src}_nor_gl'), name + '_nor')
    sv(np.dstack([arm[..., 0], rough[0] + (rough[1] - rough[0]) * arm[..., 1], arm[..., 0] * 0]), name + '_orm')


dyed('quatrefoil_jacquard_fabric', 'green', '16241b', '44573c', 1.0, rough=(.35, .92))
dyed('rough_linen', 'linen', '655b49', 'a3987f', 1.0, rough=(.5, 1.0))
dyed('rough_linen', 'rag', '2c2219', '6b5842', 1.0, rough=(.5, 1.0))
c = rd('fabric_pattern_07_col_1')
print('plaid mean', c.mean((0, 1)))
p = lin(c)
L = p @ np.array([.2126, .7152, .0722])
g = L[..., None]
o = (g + (p - g) * .45) * np.array([.40, .33, .36])          # faded maroon check, washed a thousand times
o = o * .75 + hexl('2f2c3a') * .25
sv(srgb(o), 'plaid_col')
sv(rd('fabric_pattern_07_nor_gl'), 'plaid_nor')
arm = rd('fabric_pattern_07_arm')
sv(np.dstack([arm[..., 0], .45 + .5 * arm[..., 1], arm[..., 0] * 0]), 'plaid_orm')
# gold thread border: jacquard relief decides where the metal thread floats over the green ground
j = rd('floral_jacquard_diff', 2048)
f = lum(j)[..., 0]
from scipy.ndimage import gaussian_filter
f = f / gaussian_filter(f, 60)
q = rd('quatrefoil_jacquard_fabric_disp', 2048)[..., 0]
s = rd('crepe_satin_nor_gl', 2048)
H, W = 512, 2048
fj = np.asarray(Image.fromarray(f[200:200 + 700]).resize((W, H), Image.LANCZOS))
qj = np.asarray(Image.fromarray(q[:512]).resize((W, H), Image.LANCZOS))
qj = (qj - qj.min()) / np.ptp(qj)
v = np.linspace(0, 1, H)[:, None] * np.ones(W)
edge = ((v < .10) | (v > .90) | ((v > .15) & (v < .19)) | ((v > .81) & (v < .85))).astype(float)
m = np.clip((fj - 1.02) * 5 + .5, 0, 1) * .9
m = np.clip(np.maximum(m * (edge == 0), edge * (.75 + .25 * qj)), 0, 1)
wear = np.clip(gaussian_filter(np.random.RandomState(4).rand(H, W), 14, mode='wrap') * 40 - 19.4, 0, 1)
m = m * (1 - .75 * wear)
thread = .75 + .25 * qj
gold = (hexl('a8884c') * (1 - .3 * wear[..., None])) * thread[..., None]
ground = hexl('1c2a1f') * (.7 + .6 * qj)[..., None]
sv(srgb(ground * (1 - m[..., None]) + gold * m[..., None]), 'gold_col')
h = gaussian_filter(m, 1.0) * 2.2 + qj * .9
gy, gx = np.gradient(h, axis=0), np.gradient(h, axis=1)
n = np.dstack([-gx * 1.6, gy * 1.6, np.ones_like(h)])
sv(n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5, 'gold_nor')
sv(np.dstack([.75 + .25 * qj, .62 - .24 * m + .12 * (1 - qj), m * .85]), 'gold_orm')
print('fabrics ok')
