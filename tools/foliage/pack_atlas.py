# Packs the baked cards into the shipped world foliage atlas and writes its slot table.
#   python3 -I pack_atlas.py <cards dir> <repo root>
# Per card: crop to the alpha bounds, resize to a target density (px per metre), depth-based occlusion between the
# leaves, a restrained grade, colour bled under the alpha. Out: foliage_world.webp + _normal.webp (half size),
# the manifest entries and src/world/foliageSlots.js (uv rect, metres, anchor).
import sys, json, os
import numpy as np
from PIL import Image

SRC, ROOT = sys.argv[1:3]
AW, AH, PAD = 4096, 2048, 6
# px per metre in the atlas (trees are seen from 5 m and further, verge plants from 2-3 m)
DENS = dict(rainA=235, rainB=235, figA=235, figB=235, diptA=215, diptB=215, teakA=215, teakB=215, smallA=290, smallB=290, kapok=215,
            bambooA=270, bambooB=235, shrubA=330, shrubB=300, lush=240, matA=370, matB=390, herb=520, hangA=230, hangB=230, roots=150,
            fernA=430, fernB=430, treefern=230, coco=190, cocoDead=150, fan=260, fanDead=240, bananaA=300, bananaB=300, bananaDead=230,
            taroA=430, taroB=430, ginger=560, cogon=270, tuftA=420, tuftB=440, twigsA=190, twigsB=200, litterA=420, litterB=420, litterC=330)
TOP = ('hangA', 'hangB', 'roots')  # anchored at the top edge
SAT = .92
SCALE = 1.08  # global density factor (fills the sheet)
GAIN = dict(tuftA=.72, tuftB=.62, cogon=.66, bananaA=.9, bananaB=.9, litterA=.8, litterB=.8, litterC=.75)  # x 1.15
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - .055)

def box1(a, r):
    p = np.pad(a.astype(np.float64), ((r + 1, r), (0, 0)), 'edge').cumsum(0); return (p[2 * r + 1:] - p[:-2 * r - 1]) / (2 * r + 1)
def blur(a, r):
    for _ in range(2): a = box1(box1(a, r).T, r).T
    return a.astype(np.float32)

def resize(ch, w, h):
    return np.asarray(Image.fromarray(ch.astype(np.float32), 'F').resize((w, h), Image.BOX if ch.shape[1] >= 2 * w else Image.LANCZOS))

def bleed(c, a, n=7):
    """Colour under transparent texels = local average of the opaque ones (no halos in the mips)."""
    acc = c * a[..., None]; w = a.copy(); out = np.where(a[..., None] > .02, c, 0); have = a > .02
    for k in range(n):
        r = 2 ** k; ww = blur(w, r); cc = np.stack([blur(acc[..., i], r) for i in range(3)], -1); m = (~have) & (ww > 1e-4)
        out[m] = cc[m] / ww[m][:, None]; have |= m
    mean = acc.reshape(-1, 3).sum(0) / max(1e-6, w.sum()); out[~have] = mean
    return out

def largest(a):
    """Only the piece connected to the middle of the card (single-leaf cards: drops slivers of neighbouring scans)."""
    m = np.pad(a > .35, 1); k = np.zeros_like(m); h, w = m.shape; k[int(h * .45):int(h * .55), int(w * .45):int(w * .55)] = True; k &= m
    while True:
        g = k.copy(); g[1:] |= k[:-1]; g[:-1] |= k[1:]; g[:, 1:] |= g[:, :-1]; g[:, :-1] |= g[:, 1:]; g &= m
        if (g == k).all(): break
        k = g
    k = k[1:-1, 1:-1]; return a * (blur(k.astype(np.float32), 1) > .05)

items = []
for f in sorted(os.listdir(SRC)):
    if not f.endswith('.json') or f[:-5] not in DENS: continue
    n = f[:-5]; m = json.load(open(f'{SRC}/{n}.json')); im = np.asarray(Image.open(f'{SRC}/{n}_c.png').convert('RGBA')).astype(np.float32) / 255
    nr = np.asarray(Image.open(f'{SRC}/{n}_n.png').convert('RGB')).astype(np.float32) / 255; z = np.asarray(Image.open(f'{SRC}/{n}_z.png').convert('RGB')).astype(np.float32)[..., 0] / 255
    h, w = im.shape[:2]; a = largest(im[..., 3]) if n in ('taroA', 'taroB', 'ginger') else im[..., 3]; ys, xs = np.where(a > .08); x0, x1, y0, y1 = max(0, xs.min() - 2), min(w, xs.max() + 3), max(0, ys.min() - 2), min(h, ys.max() + 3)
    c = lin(im[..., :3]); ppm = w / m['m'][0]
    if n.startswith('twigs') or n in TOP: a = np.clip(np.maximum(a, blur(a, max(1, int(.0035 * ppm))) * 2.2), 0, 1)  # bare twigs and vine stems must survive the mips
    # occlusion: how far this texel lies behind its neighbourhood (metres), at three radii
    zz = np.where(a > .3, z - .5, 0); occ = np.zeros_like(z); wa = (a > .3).astype(np.float32)
    for rad, k in ((.012, 9.), (.035, 5.), (.09, 3.)):
        r = max(1, int(rad * ppm)); q = blur(zz * wa, r) / np.maximum(blur(wa, r), .05); occ += np.clip(q - zz, 0, .12) * k
    dens = blur(wa, max(2, int(.10 * ppm)))
    ao = np.clip(1 - occ, .32, 1) * (1 - .22 * np.clip(dens - .45, 0, 1))
    lum = (c * [.25, .62, .13]).sum(-1, keepdims=True); c = np.clip(lum + (c - lum) * SAT * (.75 if n in ('tuftA', 'tuftB', 'cogon') else 1), 0, 1) * ao[..., None] * GAIN.get(n, 1) * 1.15
    c = bleed(c, a); nr = bleed(nr, a)
    c = c[y0:y1, x0:x1]; nr = nr[y0:y1, x0:x1]; a = a[y0:y1, x0:x1]
    s = min(1, DENS[n] * SCALE / ppm); W = max(8, int(round((x1 - x0) * s))); H = max(8, int(round((y1 - y0) * s)))
    a2 = resize(a, W, H); c2 = np.stack([resize(c[..., i], W, H) for i in range(3)], -1); n2 = np.stack([resize(nr[..., i], W, H) for i in range(3)], -1)
    cov = float((a > .5).mean()); k = 1.0  # keep the coverage of the full-resolution scan
    for _ in range(12):
        d = cov - float((np.clip(a2 * k, 0, 1) > .5).mean()); k *= 1 + d * 1.5
        if abs(d) < .002: break
    base = 1.0 - m['base']  # frame fraction from the top where the plant's origin sits
    ay = (y1 - base * h) / (y1 - y0) if n not in TOP else 1.0
    items.append(dict(n=n, w=W, h=H, a=np.clip(a2 * k, 0, 1), c=np.clip(c2, 0, 1), nr=n2, m=((x1 - x0) / ppm, (y1 - y0) / ppm), ax=(w / 2 - x0) / (x1 - x0), ay=ay, cov=cov, k=k))

# shelf-free skyline packing
items.sort(key=lambda i: (-i['h'], -i['w'])); sky = [(0, 0, AW)]
for it in items:
    w, h = it['w'] + 2 * PAD, it['h'] + 2 * PAD; best = None
    for i in range(len(sky)):
        x = sky[i][0]
        if x + w > AW: continue
        y = 0; j = i; rem = w
        while rem > 0: y = max(y, sky[j][1]); rem -= sky[j][2]; j += 1
        if y + h <= AH and (best is None or (y, x) < best[:2]): best = (y, x)
    if best is None: sys.exit(f'atlas full at {it["n"]}')
    y, x = best; it['x'], it['y'] = x + PAD, y + PAD; new = []
    for sx, sy, sw in sky:
        if sx + sw <= x or sx >= x + w: new.append((sx, sy, sw)); continue
        if sx < x: new.append((sx, sy, x - sx))
        if sx + sw > x + w: new.append((x + w, sy, sx + sw - x - w))
    new.append((x, y + h, w)); new.sort(); sky = []
    for q in new:
        if sky and sky[-1][1] == q[1]: sky[-1] = (sky[-1][0], q[1], sky[-1][2] + q[2])
        else: sky.append(q)
print('packed to height', max(i['y'] + i['h'] for i in items), 'fill %.2f' % (sum(i['w'] * i['h'] for i in items) / AW / AH))

C = np.zeros((AH, AW, 3), np.float32); A = np.zeros((AH, AW), np.float32); NN = np.zeros((AH, AW, 3), np.float32) + .5; NN[..., 2] = 1
slots = {}
for it in items:
    x, y, w, h = it['x'], it['y'], it['w'], it['h']
    C[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(it['c'], ((PAD, PAD), (PAD, PAD), (0, 0)), 'edge')
    NN[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(it['nr'], ((PAD, PAD), (PAD, PAD), (0, 0)), 'edge'); A[y:y + h, x:x + w] = it['a']
    slots[it['n']] = [round(x / AW, 5), round(1 - (y + h) / AH, 5), round((x + w) / AW, 5), round(1 - y / AH, 5), round(it['m'][0], 3), round(it['m'][1], 3), round(it['ax'], 3), round(it['ay'], 3)]
rgba = np.dstack([np.clip(srgb(C), 0, 1), A]); im = Image.fromarray((rgba * 255 + .5).astype(np.uint8), 'RGBA')
d = f'{ROOT}/public/assets/textures/foliage'; f1 = f'{d}/foliage_world.webp'; f2 = f'{d}/foliage_world_normal.webp'
im.save(f1, quality=86, alpha_quality=92, method=6, exact=True)
nm = Image.fromarray((np.clip(NN, 0, 1) * 255 + .5).astype(np.uint8)).resize((AW // 2, AH // 2), Image.BOX); nm.save(f2, quality=84, method=6)
mp = f'{ROOT}/public/assets/textures/manifest.json'; raw = open(mp).read(); M = json.loads(raw); T = M['textures']
old = T['foliage_world']['bytes'] + T['foliage_world_normal']['bytes']
T['foliage_world'] = {'alpha': True, 'bytes': os.path.getsize(f1), 'file': 'foliage/foliage_world.webp', 'size': [AW, AH], 'srgb': True, 'wrap': 'clamp'}
T['foliage_world_normal'] = {**T['foliage_world_normal'], 'bytes': os.path.getsize(f2), 'size': [AW // 2, AH // 2]}
if 'totalBytes' in M: M['totalBytes'] += os.path.getsize(f1) + os.path.getsize(f2) - old
ind = 1
open(mp, 'w').write(json.dumps(M, indent=ind, sort_keys=list(json.loads(raw)) == sorted(json.loads(raw)), ensure_ascii=False, separators=None if ind else (',', ':')) + ('\n' if raw.endswith('\n') else ''))
# mean colour per card (linear) for far representations
with open(f'{ROOT}/src/world/foliageSlots.js', 'w') as fo:
    fo.write('// Generated by tools/foliage/pack_atlas.py. Card table of public/assets/textures/foliage/foliage_world.webp:\n// name: [u0, v0, u1, v1, width m, height m, anchor x 0..1, anchor y 0..1]\nexport const CARDS = {\n')
    for n in sorted(slots): fo.write(f'  {n}: {json.dumps(slots[n])},\n')
    fo.write('};\n')
print('bytes', os.path.getsize(f1), os.path.getsize(f2)); print({i['n']: (i['w'], i['h'], round(i['k'], 2)) for i in items})
