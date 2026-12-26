# Step 3b (python3): eye, mouth (teeth + tongue + cavity) and lash pictures from the CC0 MakeHuman photos, graded per monster.
#   python3 hparts.py <work> <packs>
import sys, numpy as np
from PIL import Image, ImageFilter
work, packs = sys.argv[1:3]
A = packs + '/makehuman_system_assets_cc0/'
rd = lambda p, m='RGB': np.asarray(Image.open(p).convert(m), np.float32) / 255
sv = lambda a, p: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
g = lambda a: a.mean(-1, keepdims=True)
# one eyeball of the pair, iris in the middle
eye = rd(A + 'eyes/materials/brown_eye.png')
H = eye.shape[0]
cx, cy, r = .292 * H, .709 * H, .275 * H
im = Image.fromarray((eye * 255).astype(np.uint8)).crop((int(cx - r), int(cy - r), int(cx + r), int(cy + r))).resize((512, 512), Image.LANCZOS)
im = im.filter(ImageFilter.UnsharpMask(2, 90, 0))
E = np.asarray(im, np.float32) / 255
y, x = np.mgrid[:512, :512]
R = np.hypot(x - 255.5, y - 255.5) / 256
IR = .395                       # iris radius in the picture
inI = ss(IR + .025, IR - .025, R)
pup = ss(.155, .115, R)
fib = np.clip(g(E) / .20, 0, 2.2)     # iris fibres
red = np.clip((E[..., :1] - E[..., 1:2]) * 4.5, 0, 1) * (1 - inI[..., None])
C = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


def eyeball(name, sclera, iris, pupil, blood, limb=.5, milk=0.0, milkc='b8bcb4', pup_r=1.0):
    scl = g(E) ** 1.3 * C(sclera) * 1.15
    scl = scl * (1 - red * blood * np.array([.15, .8, .8]))
    scl = scl * (1 - .55 * ss(.62, 1.0, R)[..., None] * np.array([.55, .9, .9]))    # redder and darker toward the back
    p = ss(.155 * pup_r + .02, .155 * pup_r - .02, R)[..., None]
    ir = np.clip(fib, .25, 2.2) * C(iris)
    ir = ir * (1 - limb * ss(IR * .72, IR, R)[..., None])
    ir = ir * (1 - p) + C(pupil) * p
    ir = ir * (1 - milk) + C(milkc) * (.75 + .25 * g(E)) * milk
    sv(scl * (1 - inI[..., None]) + ir * inI[..., None], f'{work}/{name}_eye.png')


eyeball('yaiSpeed', 'cbb58c', '4a3826', '0c0908', 1.6, .4, .42, '97948c')
eyeball('pret', 'b39a6e', '5e4a2e', '060404', 2.0, .6, .10, '9c9078', .85)
eyeball('krasue', 'e6ddd2', '6e4528', '050303', .9, .5, 0, 'ffffff', .85)
eyeball('nangTani', 'dcd8cc', '64401f', '020202', .35, .6, 0, 'ffffff', 1.15)

T = rd(A + 'teeth/teeth_base/teeth.png', 'RGBA')
K = rd(A + 'tongue/tongue01/tongue01_diffuse.png')
SK = rd(A + 'skins/young_asian_female/young_lightskinned_female_diffuse3.png')


def mouth(name, tooth, gum, tongue, cavity, plaque=.6):
    N = 1024
    o = np.zeros((N, N, 3), np.float32)
    t = np.asarray(Image.fromarray((T * 255).astype(np.uint8)).resize((614, 614), Image.LANCZOS), np.float32) / 255
    isg = np.clip((t[..., :1] - t[..., 1:2]) * 4, 0, 1)
    L = g(t[..., :3])
    te = np.clip(L / .72, 0, 1.2) ** (1 + plaque) * C(tooth)
    gu = np.clip(L / .42, 0, 1.7) * C(gum)
    a = te * (1 - isg) + gu * isg
    o[:614, 410:] = a
    k = np.asarray(Image.fromarray((K * 255).astype(np.uint8)).resize((410, 410), Image.LANCZOS), np.float32) / 255
    o[:410, :410] = np.clip(g(k) / .62, 0, 1.4) ** 1.8 * C(tongue)
    h, w = SK.shape[:2]
    c = SK[int((1 - .012 - .1665) * h):int((1 - .012) * h), int(.758 * w):int((.758 + .1665) * w)]
    c = np.asarray(Image.fromarray((c * 255).astype(np.uint8)).resize((410, 410), Image.LANCZOS), np.float32) / 255
    if name == 'krasue':      # raw flesh for the torn neck (the photographed inside of the mouth)
        fl_ = c[40:370, 40:370]
        fl_ = np.concatenate([np.concatenate([fl_, fl_[:, ::-1]], 1), np.concatenate([fl_[::-1], fl_[::-1, ::-1]], 1)], 0)
        sv(np.clip(fl_, 0, 1), work + '/krasue_flesh.png')
    o[1024 - 20 - 410:1004, :410] = np.clip(g(c) / .42, .3, 1.6) * C(cavity)
    o[o.sum(-1) == 0] = C(cavity)
    sv(o, f'{work}/{name}_mouth.png')


mouth('yaiSpeed', '1a0d0a', '5a2a26', '6e3a34', '3a1614', 1.2)
mouth('pret', '8f7a4c', '4a2420', '4b2a2a', '260f0e', 1.4)
mouth('krasue', 'cfc0a4', '8a3230', '9a4440', '5c1b1a', .7)
mouth('nangTani', 'd9cfbb', '6e2c2c', '7c3a3a', '1c0908', .6)
b = np.asarray(Image.open(A + 'eyebrows/eyebrow010/eyebrow010.png').convert('RGBA').resize((1024, 1024), Image.LANCZOS))
l = np.asarray(Image.open(A + 'eyelashes/eyelashes01/eyelashes01.png').convert('RGBA').resize((1024, 1024), Image.LANCZOS))
o = np.concatenate([b, l], 1).copy()
o[..., :3] = 255
o[..., 3] = np.clip(o[..., 3] * 1.25, 0, 255)
Image.fromarray(o).save(work + '/lash.png')
print('parts ok')
