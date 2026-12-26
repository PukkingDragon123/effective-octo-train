#!/usr/bin/env python3
"""Assemble Ah Kong's old folded sheet from real CC0 scans (nothing is painted here).

Sources, all from freestocktextures.com (CC0), full-size JPEGs named <id>.jpg in the folder argv[1]:
  1648 White Paper Sheet Wrinkled      the sheet itself: a page folded in a grid, creases and shading
  692  Paper Cover Old                 alpha (worn corners, torn binding edge) and browning at the rim
  1503 Sheet of Paper With Tea Stains  the tea rings
  1483 Old Paper                       foxing along old folds
usage: build_sheet.py <folder> <out.webp>
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 1400, 1925


def load(n, box=None, rot=0):
    im = Image.open(f'{SRC}/{n}.jpg').convert('RGB')
    if rot:
        im = im.transpose({90: Image.ROTATE_90, 270: Image.ROTATE_270, 180: Image.ROTATE_180}[rot])
    if box:
        w, h = im.size
        im = im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
    return np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255


def low(a, r):
    if a.ndim == 2:
        return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
    return np.stack([low(a[..., i], r) for i in range(3)], -1)


lum = lambda a: a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# the folded sheet: the crop puts one vertical and one horizontal crease in the middle of the page
sheet = lum(load(1648, (0.222, 0.255, 0.792, 1.0)))
sheet = sheet / low(sheet, 260) # take out the photo's overall falloff, keep the folds' own shading
sheet = 1 + (sheet - 1) * 1.45

# silhouette: the blue channel separates the paper from its white background
old = load(692, None, 90)
blue = old[..., 2]
a = 1 - ss(0.80, 0.90, blue)
# only the background that reaches the border is outside (pale scratches in the page stay)
m = Image.fromarray(((a > 0.5) * 255).astype(np.uint8))
from collections import deque
q, bg = deque(), np.zeros((H, W), bool)
s = np.asarray(m) == 0
for x in range(W):
    for y in (0, H - 1):
        q.append((y, x))
for y in range(H):
    for x in (0, W - 1):
        q.append((y, x))
while q:
    y, x = q.popleft()
    if 0 <= y < H and 0 <= x < W and s[y, x] and not bg[y, x]:
        bg[y, x] = True
        q.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
near = np.asarray(Image.fromarray((bg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
alpha = np.where(near, a, 1.0)
rim = low(bg.astype(np.float32), 9) # how close to the torn edge
rim2 = low(bg.astype(np.float32), 70)

# aged tone
mid = old[H // 3:2 * H // 3, W // 3:2 * W // 3].reshape(-1, 3).mean(0)
brown = np.clip(old / mid, 0.25, 1.25)
brown = brown / np.maximum(lum(brown)[..., None], 1e-3) ** 0.35
tone = np.array([0.862, 0.808, 0.702], np.float32)
col = tone * sheet[..., None]
# browning at the rim, less orange than the source: this is cheap 1990s paper, not parchment
brown = lum(brown)[..., None] * 0.45 + brown * 0.55
col = col * (1 + (brown - 1) * np.clip(0.12 + rim2 * 0.95, 0, 0.55)[..., None])
# the real rim: chips, fibres and cracks of the scanned edge
detail = np.clip(lum(old) / np.maximum(low(lum(old), 12), 1e-3), 0.5, 1.35)
col *= (1 + (detail - 1) * np.clip(rim * 2.2, 0.12, 0.9))[..., None]
# tea rings and foxing: multiply by the stain's own colour ratio
def stain(n, box, rot, k, cap=1.0):
    t = load(n, box, rot)
    r = t / np.maximum(np.stack([np.percentile(low(t[..., i], 30), 90) * np.ones((H, W), np.float32) for i in range(3)], -1), 1e-3)
    return np.clip(1 + (np.minimum(r, 1.02) - 1) * k, 0.35, cap + 0.02)
col *= stain(1503, (0.02, 0.2, 0.56, 0.98), 180, 0.8)
col *= stain(1483, (0.0, 0.02, 1, 1), 90, 0.38)
col = np.clip(col, 0, 1)

img = np.dstack([col, alpha])
im = Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGBA')
im.save(OUT, 'WEBP', quality=86, alpha_quality=95, method=6)
print(im.size, 'mean', (col[alpha > 0.5].mean(0) * 255).round())
