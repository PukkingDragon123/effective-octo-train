# scan darkness -> liquid height: a sessile drop stands higher the wider it is, up to the capillary length,
# so the height follows the distance to the scanned outline. usage: dome.py spatter.png prints.png outdir
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
def dome(a, d0):
    m = a > 0.07
    d = nd.gaussian_filter(nd.distance_transform_edt(m), 1.0) * m
    h = 1 - np.exp(-d / d0)
    return np.clip(h * (0.55 + 0.45 * a) + 0.10 * a * m, 0, 1)
sp, pr, out = sys.argv[1:4]
A = np.asarray(Image.open(sp).convert('L')).astype(np.float32) / 255
for j in range(2):
    for i in range(2):
        s = np.s_[j * 1024:(j + 1) * 1024, i * 1024:(i + 1) * 1024]
        A[s] = dome(A[s], 6.5 if (j, i) != (1, 1) else 5.0)
Image.fromarray((A * 255).astype(np.uint8)).convert('RGB').save(out + '/spatter.webp', quality=84, method=6)
B = np.asarray(Image.open(pr).convert('L')).astype(np.float32) / 255
s = np.s_[1024:, 1024:]
B[s] = dome(B[s], 26.0)
Image.fromarray((B * 255).astype(np.uint8)).convert('RGB').save(out + '/prints.webp', quality=84, method=6)
