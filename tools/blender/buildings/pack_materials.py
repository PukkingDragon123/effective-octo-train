"""Packs the building photo sets (Poly Haven / ambientCG, CC0) into one GLB with WebP textures.
usage: python3 pack_materials.py <dir with the downloaded maps> <out.glb>
Sources and licences: docs/credits/props.md (Building materials)."""
import io
import json
import struct
import sys
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
L = Image.LANCZOS


def load(p, size, mode='RGB'):
    return np.asarray(Image.open(f'{SRC}/{p}').convert(mode).resize((size, size), L), np.float32) / 255


def lum(a):
    return a @ np.array([.3, .59, .11], np.float32)


def sat(a, s, b=1.0, c=1.0):
    l = lum(a)[..., None]
    return np.clip(((l + (a - l) * s) - .5) * c + .5, 0, 1) * b


def even(col, k, r=.09):
    """Take part of the big blotches out of a photo (k 0..1) so its repeat does not show; fine detail stays"""
    h, w, _ = col.shape
    f = np.fft.fftfreq(h)[:, None] ** 2 + np.fft.fftfreq(w)[None] ** 2
    g = np.exp(-f * (r * w) ** 2 * 2 * np.pi ** 2)
    low = np.stack([np.fft.ifft2(np.fft.fft2(col[..., i]) * g).real for i in range(3)], -1)
    return np.clip(col * (1 - k + k * low.mean((0, 1)) / np.maximum(low, .02)), 0, 1).astype(np.float32)


def ph(n, size, arm=512, s=1.0, b=1.0, c=1.0, fn=None):
    col = load(f'{n}_diff.jpg', size)
    col = np.clip(sat(col, s, b, c), 0, 1)
    if fn:
        col = fn(col)
    a = load(f'{n}_arm.jpg', arm)
    # bake the photo's own cavity shading into the colour a little (no aoMap in the game)
    ao = np.asarray(Image.fromarray((a[..., 0] * 255).astype(np.uint8)).resize((size, size), L), np.float32) / 255
    col = col * (0.55 + .45 * ao)[..., None]
    return col, load(f'{n}_nor.jpg', size), a


def plain(a, rough=None, metal=0.0):
    o = a.copy()
    if rough is not None:
        o[..., 1] = np.clip(o[..., 1] * rough[0] + rough[1], 0, 1)
    o[..., 2] = metal
    return o


sets = {}
q = {}
c, n, a = ph('worn_plaster_wall', 2048, 1024, s=.62, b=1.16, fn=lambda x: even(x, .72, .05))
sets['wall'] = (c, n, plain(a))
c, n, a = ph('concrete_floor_damaged_01', 2048, 1024, s=.55, b=1.45, fn=lambda x: even(x, .5))
sets['floor'] = (c, n, plain(a, (.9, 0)))
c, n, a = ph('blue_plaster_weathered', 1024, s=.62, b=.95)
sets['lime'] = (c, n, plain(a))
# mould-stained render: the green moss of the photo is pulled to brown-black (no green tint)
def demoss(col):
    g = np.clip((col[..., 1] - np.maximum(col[..., 0], col[..., 2])) * 14 + .1, 0, 1)[..., None]
    l = lum(col)[..., None]
    return col * (1 - g) + l * np.array([.86, .80, .66], np.float32) * g
c, n, a = ph('worn_mossy_plasterwall', 1024, s=.55, b=1.12, fn=lambda x: even(demoss(x), .45))
sets['moss'] = (c, n, plain(a))
c, n, a = ph('damaged_plaster', 1024, s=.8, b=1.0)
sets['brickpl'] = (c, n, plain(a))
c, n, a = ph('dirty_concrete', 1024, s=.7, b=1.12)
sets['conc'] = (c, n, plain(a))
c, n, a = ph('weathered_brown_planks', 1024, s=.72, b=1.25)
sets['wood'] = (c, n, plain(a))
c, n, a = ph('worn_planks', 1024, s=.7, b=1.05)
sets['paintwood'] = (c, n, plain(a))
c, n, a = ph('clay_roof_tiles_03', 1024, s=.72, b=.92)
sets['clay'] = (c, n, plain(a, (.8, 0)))
# painted steel with rust, and the same photo regraded as gilding worn through to red lacquer
c, n, a = ph('rusty_metal_04', 1024, s=.8, b=1.1)
sets['steel'] = (c, n, plain(a, (.9, .05), .25))
raw = load('rusty_metal_04_diff.jpg', 1024)
m = np.clip((lum(raw) - .17) / .17, 0, 1)
d = np.clip(lum(raw) / np.maximum(.25 + .33 * m, .01), .6, 1.35)[..., None]
gold = np.array([.86, .62, .27], np.float32) * d
lac = np.array([.36, .11, .07], np.float32) * d
mm = m[..., None]
gilt = np.clip(gold * mm + lac * (1 - mm), 0, 1)
g = np.zeros((512, 512, 3), np.float32)
m5 = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((512, 512), L), np.float32) / 255
g[..., 0] = 1
g[..., 1] = .66 - .26 * m5
g[..., 2] = .55 * m5
sets['gilt'] = (gilt, 'steel', g)
# galvanised roofing sheet with rust patches (no corrugation in the photo: the waves are modelled)
z = load('Metal041B/Metal041B_2K-JPG_Color.jpg', 1024)
za = np.zeros((512, 512, 3), np.float32)
za[..., 0] = 1
za[..., 1] = np.clip(load('Metal041B/Metal041B_2K-JPG_Roughness.jpg', 512, 'L') * .8 + .2, 0, 1)
za[..., 2] = load('Metal041B/Metal041B_2K-JPG_Metalness.jpg', 512, 'L') * .45
sets['zinc'] = (np.clip(sat(z, .7, .86), 0, 1), load('Metal041B/Metal041B_2K-JPG_NormalGL.jpg', 1024), za)

# stain atlas (colour + opacity from the ambientCG leak photos), rects must match glb.DECALS
S = 1024
at = np.zeros((S, S, 4), np.float32)
at[..., :3] = .5


def put(idn, res, x0, y0, x1, y1, crop=(0, 0, 1, 1), gain=1.0):
    p = f'{SRC}/{idn}/{idn}_{res}-PNG_'
    co, op = Image.open(p + 'Color.png').convert('RGB'), Image.open(p + 'Opacity.png').convert('L')
    W, H = co.size
    bx = tuple(int(v * (W if i % 2 == 0 else H)) for i, v in enumerate(crop))
    w, h = int((x1 - x0) * S), int((y1 - y0) * S)
    c = np.asarray(co.crop(bx).resize((w, h), L), np.float32) / 255
    o = np.asarray(op.crop(bx).resize((w, h), L), np.float32) / 255
    l = lum(c)[..., None]
    c = l + (c - l) * .35
    c = np.clip(c / max(float((c * o[..., None]).sum() / max(o.sum() * 3, 1)), .02) * .62, 0, 1)
    e = 5  # feather so neighbours in the atlas never bleed
    f = np.minimum(np.minimum(np.arange(w), np.arange(w)[::-1]) / e, 1)[None] * np.minimum(np.arange(h)[::-1] / e, 1)[:, None]
    X, Y = int(x0 * S), int(y0 * S)
    at[Y:Y + h, X:X + w, :3] = c
    at[Y:Y + h, X:X + w, 3] = np.clip(o * gain, 0, 1) * f


put('Leaking001', '2K', 0, 0, .5, .5)
put('Leaking003', '2K', .5, 0, 1, .5)
put('Leaking007', '2K', 0, .5, .5, .75, gain=1.5)
put('Leaking008', '2K', 0, .75, .5, 1, gain=1.5)
put('Leaking006', '1K', .5, .5, .75, 1)
put('Leaking010A', '1K', .75, .5, .875, 1, crop=(.42, .02, .58, .75), gain=1.3)
put('Leaking004', '2K', .875, .5, 1, 1, crop=(.1, 0, .35, 1))

J = dict(asset=dict(version='2.0', generator='pack_materials'), extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)],
         images=[], textures=[], materials=[], bufferViews=[], buffers=[])
blob = bytearray()


def image(a, quality, name):
    f = io.BytesIO()
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f, 'WEBP', quality=quality, method=6, alpha_quality=80)
    b = f.getvalue()
    while len(blob) % 4:
        blob.append(0)
    J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b)))
    blob.extend(b)
    J['images'].append(dict(bufferView=len(J['bufferViews']) - 1, mimeType='image/webp', name=name))
    J['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(J['images']) - 1))))
    print(f'  {name:16s} {len(b) / 1024:7.0f} KB')
    return len(J['textures']) - 1


nor = {}
for k, (c, n, a) in sets.items():
    tc = image(c, 80, k + '_col')
    if isinstance(n, str):
        tn = nor[n]
    else:
        tn = nor[k] = image(n, 82, k + '_nor')
    ta = image(a, 72, k + '_orm')
    J['materials'].append(dict(name=k, normalTexture=dict(index=tn), pbrMetallicRoughness=dict(baseColorTexture=dict(index=tc), metallicRoughnessTexture=dict(index=ta))))
J['materials'].append(dict(name='stain', alphaMode='BLEND', pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.85, baseColorTexture=dict(index=image(at, 80, 'stain')))))
J['buffers'] = [dict(byteLength=len(blob))]
js = json.dumps(J, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
while len(blob) % 4:
    blob.append(0)
with open(OUT, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
    f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
print('total', round((28 + len(js) + len(blob)) / 1e6, 2), 'MB')
