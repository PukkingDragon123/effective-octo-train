#!/usr/bin/env python3
# Texture compositor for the beasts: works on the float maps baked by *_build.py (position, normals, AO, masks) and only ever
# projects / grades photographs and scans (see docs/credits/creatures.md). Usage: python3 -I beast_tex.py hand|tiger|buffalo|kongkoi
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
W = os.environ.get('BEASTS', '/tmp/claude-0/-home-user-effective-octo-train/a0910a86-1464-533c-bd6b-3f5c3909f33b/scratchpad/beasts')
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
Image.MAX_IMAGE_PIXELS = None


def bk(d, n, size=None):
    a = np.load(f'{W}/{d}/{n}.npy')
    if size and a.shape[0] != size: a = np.stack([nd.zoom(a[..., i], size / a.shape[0], order=1) for i in range(a.shape[2])], -1)
    return a.astype(np.float32)


def lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
def photo(path, size=None):
    m = Image.open(path).convert('RGB')
    if size: m = m.resize((size, size) if isinstance(size, int) else size, Image.LANCZOS)
    return lin(np.asarray(m, np.float32) / 255).astype(np.float32)
def gray(path, size=None):
    m = Image.open(path); m = m.convert('I') if m.mode.startswith('I') else m.convert('L')
    if size: m = m.resize((size, size), Image.LANCZOS)
    a = np.asarray(m, np.float32); return a / max(a.max(), 1)
def lum(a): return a[..., 0] * .2126 + a[..., 1] * .7152 + a[..., 2] * .0722
def blur(a, s): return nd.gaussian_filter(a, (s, s, 0) if a.ndim == 3 else s, mode='nearest')
def mblur(a, m, s):
    """blur that ignores texels outside the islands"""
    k = blur(m, s) + 1e-4; return blur(a * (m[..., None] if a.ndim == 3 else m), s) / (k[..., None] if a.ndim == 3 else k)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, k): k = k[..., None] if (np.ndim(a) == 3 and np.ndim(k) == 2) else k; return a + (b - a) * k
def norm01(a, lo=2, hi=98): l, h = np.percentile(a[::7, ::7], [lo, hi]); return np.clip((a - l) / (h - l + 1e-6), 0, 1)


def wrap_sample(img, u, v):
    """bilinear tiling lookup; img HxW[xC], u,v in tiles"""
    H, Wd = img.shape[:2]; x = (u % 1) * Wd - .5; y = (v % 1) * H - .5; x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = (x - x0); fy = (y - y0)
    if img.ndim == 3: fx = fx[..., None]; fy = fy[..., None]
    a = img[y0 % H, x0 % Wd]; b = img[y0 % H, (x0 + 1) % Wd]; c = img[(y0 + 1) % H, x0 % Wd]; d = img[(y0 + 1) % H, (x0 + 1) % Wd]
    return ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy).astype(np.float32)


def triplanar(img, pos, nrm, tile, sharp=5.0, off=(0, 0, 0)):
    """scan texture on the model through its baked rest position (metres per tile)"""
    p = pos[..., :3] / tile + np.asarray(off, np.float32); w = np.abs(nrm[..., :3]) ** sharp; w /= w.sum(-1, keepdims=True) + 1e-6; ex = (lambda a: a[..., None]) if img.ndim == 3 else (lambda a: a)
    return ex(w[..., 0]) * wrap_sample(img, p[..., 1], -p[..., 2]) + ex(w[..., 1]) * wrap_sample(img, p[..., 0], -p[..., 2]) + ex(w[..., 2]) * wrap_sample(img, p[..., 0], p[..., 1])


def h2n(h, k):
    """height (texture space, y down) -> tangent normal offsets (OpenGL, +Y up)"""
    gx = nd.sobel(h, 1, mode='nearest') / 8; gy = nd.sobel(h, 0, mode='nearest') / 8; return np.stack([-gx * k, gy * k], -1)
def add_detail(n, d):
    """n: tangent normal in -1..1, d: xy offsets"""
    r = n.copy(); r[..., :2] += d; return r / np.linalg.norm(r, axis=-1, keepdims=True)
def dilate(a, mask, it=24):
    """bleed colours past the island borders (mip safety)"""
    i = nd.distance_transform_edt(~mask, return_distances=False, return_indices=True); return a[i[0], i[1]]


def save(path, a, srgb_=True):
    a = srgb(a) if srgb_ else np.clip(a, 0, 1); Image.fromarray((a * 255 + .5).astype(np.uint8)).save(path); print('wrote', path, a.shape)


# ------------------------------------------------------------------------------------------------ the hand
def hand():
    D = W + '/hand/'; S = 2048; d = bk('hand', 'diff'); mask = d[..., 3] > .5; c = np.clip(d[..., :3], 0, 1); m = mask.astype(np.float32)
    # the emission bake stores the picture in scene-linear already
    pos = bk('hand', 'pos')[..., :3]; on = bk('hand', 'on')[..., :3] * 2 - 1; ao = bk('hand', 'ao', S)[..., 0]; vein = bk('hand', 'vein', S)[..., 0]; nail = bk('hand', 'nail', S)[..., 0]; nr = bk('hand', 'nrm')[..., :3] * 2 - 1
    isn = sstep(.02, .045, nail); under = sstep(.7, .9, nail)
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]; L = lum(c)
    lo = mblur(L, m, 60); c = c / (np.maximum(lo, .02)[..., None] ** .62) * .42 ** .62     # take most of the studio light out of the photo
    L = lum(c); g = L[..., None]
    # dead: blood gone out of it, ochre-grey, with the photo's own mottling pushed
    red = c[..., 0] - c[..., 1]; rm = mblur(red, m, 6); rr = np.clip((rm - mblur(red, m, 90)) * 7, -1, 1)
    base = mix(c, g * np.array([1.02, 1.0, .93], np.float32), np.full(L.shape, .60, np.float32)) * .74
    fine = L - mblur(L, m, 5); med = mblur(L, m, 5) - mblur(L, m, 40)
    base = base * (1 + np.clip(fine * 3.2, -.42, .35) + np.clip(med * 2.0, -.40, .30))[..., None]
    base = mix(base, base * np.array([.86, .66, .72], np.float32), np.clip(rr, 0, 1) * .8); base = mix(base, base * np.array([.92, .98, .93], np.float32), np.clip(-rr, 0, 1) * .5)
    # lividity: dark, wine-grey fingertips and heel; bloodless knuckles
    tip = sstep(1.55, 2.35, z) * (1 - isn); tip = np.maximum(tip, sstep(.9, 1.4, z) * sstep(.55, .85, x)); tip = np.maximum(tip, sstep(1.45, 1.85, z) * sstep(-.38, -.46, x))
    gr1 = gray(W + '/acg/SurfaceImperfections010/SurfaceImperfections010_2K-JPG_Color.jpg', 1024) if os.path.exists(W + '/acg/SurfaceImperfections010') else np.random.RandomState(1).rand(8, 8)
    lk = gray(W + '/acg/Leaking012A/Leaking012A_2K-JPG_Displacement.jpg', 1024); soil = photo(W + '/acg/Ground054/Ground054_2K-JPG_Color.jpg', 1024)
    mott = triplanar(norm01(blur(gr1, 3)), pos, on, 1.3); mott2 = triplanar(norm01(gr1), pos, on, .55, off=(.3, .1, .7))
    base = mix(base, base * np.array([.40, .29, .31], np.float32), np.clip(tip * (.55 + .6 * mott), 0, 1)); base = mix(base, base * np.array([.72, .58, .64], np.float32), sstep(.45, .8, mott) * .55 * (1 - tip))
    # veins: cold, dark, slightly spread under the skin
    vs = np.clip(blur(vein, 5) * .75 + vein * .5, 0, 1); base = mix(base, base * np.array([.50, .53, .66], np.float32), vs * .85)
    # earth: caught in creases, rubbed into fingertips and the heel, thicker toward the forearm that comes out of the ground
    crease = np.clip(-(fine * 9 + med * 2.2), 0, 1); so = triplanar(soil, pos, on, 1.1) * .42
    dirt = np.clip(crease * .9 + (1 - ao) * 1.6 + sstep(.15, -.55, z) * (.35 + .75 * mott2) + tip * .35 * mott2 + sstep(.62, .85, mott2) * .35, 0, 1) * (1 - isn); base = mix(base, so, dirt * .82)
    # nails: scanned horn, yellowed, black earth and old blood packed under the plate and at the root
    horn = photo(W + '/acg/horn.png', 1024); ht = triplanar(horn, pos, on, 1.4); ht = ht / lum(ht).mean() * .15; nb = mix(ht, ht * .32, np.clip(sstep(.40, .06, nail) * .9 + mott2 * .4, 0, 1)); nb = mix(nb, so * .45, np.maximum(under, sstep(.75, .3, ao) * .8)); base = mix(base, nb * np.array([1.05, .93, .72], np.float32), isn)
    blood = np.array([.055, .010, .008], np.float32); bz = np.clip((sstep(1.75, 2.35, z) + sstep(1.2, 1.4, z) * sstep(.8, .95, x) + sstep(1.65, 1.9, z) * sstep(-.45, -.5, x)) * sstep(.42, .68, triplanar(norm01(lk), pos, on, .9)) + under * .4, 0, 1); base = mix(base, blood * (1 + 2 * mott2[..., None]), bz * .85)
    base = base * (.45 + .55 * np.clip(ao, 0, 1))[..., None]
    rough = np.clip(.64 + .10 * dirt - .10 * tip - np.clip(fine * 1.5, -.12, .12), .3, 1); rough = mix(rough, .44, isn); rough = mix(rough, .30, bz)
    # pores and lines straight from the photograph at texel resolution
    hh = mblur(L, m, .8) - mblur(L, m, 9); det = h2n(np.clip(hh, -.1, .1), 7.5) * (1 - isn)[..., None] + h2n(mott2 * .5, .35) * dirt[..., None]; nr = add_detail(nr, det * m[..., None])
    base = dilate(base, mask); rough = dilate(rough, mask); save(D + 'base.png', base); save(D + 'normal.png', nr * .5 + .5, False); save(D + 'orm.png', np.stack([np.clip(ao, 0, 1), rough, np.zeros_like(rough)], -1), False)


if __name__ == '__main__': globals()[sys.argv[1]]()
