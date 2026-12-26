#!/usr/bin/env python3
"""Fictional banknotes of "ธนาคารพนาวัน" composed from public-domain engravings and paper scans.
usage: python3 -I tools/economy/build_notes.py <raw dir> <out dir>
raw: met/<objectID>.jpg (Cyrus Durand lathe-work proofs, Met Open Access CC0), mouhot/*.jpg (H. Mouhot 1864, PD),
     acg/{Paper003,Leather014}/ (ambientCG CC0). Text is set in the game fonts. Sources: docs/credits/props.md
notes.webp 2048x4032, 2 x 9 cells of 1024x448: rows 0-4 = 20 50 100 500 1000 (front, back); row 5 joss paper (face, plain);
row 6 bloodied hundred (front, back); row 7 burnt hundred (front, back); row 8 prescription slip.
Alpha: 0 = no paper; 0.5..1 = how much light comes through (the watermark; real notes only).
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
RAW, OUT = sys.argv[1], sys.argv[2]
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
A = REPO + '/public/assets/'
W, H = 1024, 480
F = REPO + '/node_modules/@fontsource/'

def ink(path, box=None, lo=6, hi=82, pad=0):
    """Printed ink 0..1 of a scan, the sheet's own tone taken as white. box = fractions."""
    im = Image.open(RAW + '/' + path).convert('L')
    if box: im = im.crop([int(b * s) for b, s in zip(box, (im.width, im.height) * 2)])
    a = np.asarray(im, np.float32)
    p0, p1 = np.percentile(a, lo), np.percentile(a, hi)
    return Image.fromarray((np.clip((p1 - a) / max(1, p1 - p0), 0, 1) * 255).astype(np.uint8))

def trim(m, t=60):
    b = np.asarray(m) > t
    ys, xs = np.where(b.mean(1) > .02)[0], np.where(b.mean(0) > .02)[0]
    return m.crop((xs[0], ys[0], xs[-1] + 1, ys[-1] + 1))

def oval(m, soft=.012):
    """keep only what is inside the medallion's own outline"""
    k = Image.new('L', m.size, 0)
    ImageDraw.Draw(k).ellipse((1, 1, m.width - 2, m.height - 2), fill=255)
    k = k.filter(ImageFilter.GaussianBlur(m.width * soft))
    return Image.fromarray((np.asarray(m, np.float32) * np.asarray(k, np.float32) / 255).astype(np.uint8))

def font(family, weight, size):
    return [ImageFont.truetype(f'{F}{family}/files/{family}-{s}-{weight}-normal.woff', size, layout_engine=ImageFont.Layout.RAQM) for s in ('thai', 'latin')]

def text(s, family, weight, size):
    """mixed Thai / Latin line as a mask"""
    th, la = font(family, weight, size)
    runs = []
    for ch in s:
        f = th if '\u0e00' <= ch <= '\u0e7f' else la
        if runs and (runs[-1][0] is f): runs[-1][1] += ch
        else: runs.append([f, ch])
    w = int(sum(f.getlength(t) for f, t in runs)) + 6
    m = Image.new('L', (w, int(size * 1.9)), 0)
    d, x = ImageDraw.Draw(m), 3
    for f, t in runs:
        d.text((x, size * 1.35), t, 255, font=f, anchor='ls')
        x += f.getlength(t)
    b = m.getbbox()
    return m.crop((0, b[1], w, b[3]))

class Face:
    def __init__(s, paper, tint):
        s.c = np.asarray(paper, np.float32) / 255 * np.array(tint, np.float32)
        s.a = np.ones((H, W), np.float32)
    def print(s, mask, x, y, col, k=1.0, w=None, h=None, anchor='c'):
        """multiply ink on the paper (x, y in cell pixels, anchor c / l / r)"""
        if w or h:
            w = w or round(mask.width * h / mask.height); h = h or round(mask.height * w / mask.width)
            mask = mask.resize((max(1, int(w)), max(1, int(h))), Image.LANCZOS)
        x0 = int(x - (mask.width / 2 if anchor == 'c' else mask.width if anchor == 'r' else 0)); y0 = int(y - mask.height / 2)
        full = Image.new('L', (W, H), 0); full.paste(mask, (x0, y0))
        m = np.asarray(full, np.float32)[..., None] / 255 * k
        s.c = s.c * (1 - m) + s.c * np.array(col, np.float32) * m
    def clear(s, mask, x, y, w, h, k):
        """lighten under a medallion so its engraving reads"""
        full = Image.new('L', (W, H), 0); full.paste(mask.resize((w, h), Image.LANCZOS), (int(x - w / 2), int(y - h / 2)))
        s.keep = np.asarray(full, np.float32)[..., None] / 255 * k
    def image(s):
        return Image.fromarray((np.dstack([np.clip(s.c, 0, 1), s.a]) * 255).astype(np.uint8), 'RGBA')

paper_all = Image.open(RAW + '/acg/Paper003/Paper003_1K-JPG_Color.jpg').convert('L')
pa = np.asarray(paper_all, np.float32); pa = pa / pa.mean()
old = np.asarray(Image.open(A + 'ui/paper_sheet.webp').convert('RGB').crop((160, 200, 1240, 1750)), np.float32) / 255
old = old / old.reshape(-1, 3).mean(0)
def stock(i, age=.6):
    """creased paper x the stains and folds of a real old sheet, a different part each time"""
    r = np.random.RandomState(40 + i)
    x, y = r.randint(0, 1), r.randint(0, 1024 - 480)
    cr = 1 + (np.repeat(pa[y:y + H, x:x + W, None], 3, 2) - 1) * 2.0
    ys = r.randint(0, old.shape[0] - 500)
    o = np.asarray(Image.fromarray((np.clip(old[ys:ys + 500] * .6, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS), np.float32) / 255 / .6
    if i % 2: o = o[:, ::-1]
    return Image.fromarray((np.clip(cr * (1 + (o - 1) * age) * .86, 0, 1) * 255).astype(np.uint8))

band = trim(ink('met/393955.jpg', (.17, .2, .86, .8)))
lattice = trim(ink('met/393965.jpg', (.1, .14, .9, .88)))
waves = trim(ink('met/393990.jpg', (.12, .1, .92, .9), 2, 70))
rose = oval(trim(ink('met/393973.jpg', (.02, .02, .98, .98))))
small = oval(trim(ink('met/393985.jpg', (.18, .26, .72, .8))))
panel = trim(ink('met/393961.jpg', (.18, .24, .8, .74)))
num = {20: ink('met/393969.jpg', (.1, .21, .85, .87)), 50: ink('met/393970.jpg', (.05, .05, .95, .95)), 100: ink('met/393971.jpg', (.17, .12, .95, .86)), 500: ink('met/393967.jpg', (.14, .12, .86, .87), 4, 75)}
for k in (20, 50, 100): num[k] = oval(num[k], .02)
num[500] = oval(num[500], .05)
def vignette(name, box, edge=.15):
    m = ink('mouhot/' + name, box, 3, 88)
    a = np.asarray(m, np.float32)
    y, x = np.mgrid[0:m.height, 0:m.width]
    u, v = abs(x / m.width * 2 - 1), abs(y / m.height * 2 - 1)
    d = (1 - (u ** 5 + v ** 5) ** .2) * .5
    return Image.fromarray((a * np.clip(d / edge, 0, 1) ** .8).astype(np.uint8))
V = {'bath': vignette('zill_t124h.jpg', (.02, .2, .98, .99)), 'river': vignette('t036h.jpg', (.02, .2, .98, .95)), 'caravan': vignette('zill_t127h.jpg', (.02, .02, .98, .98)),
     'house': vignette('zill_t092h.jpg', (.03, .26, .97, .93)), 'rice': vignette('t247h.jpg', (.03, .04, .97, .95)), 'village': vignette('zill_t067h.jpg', (.01, .02, .99, .97)),
     'cart': vignette('t200h.jpg', (.03, .3, .97, .97)), 'gulf': vignette('t039h.jpg', (.02, .1, .98, .97))}

# the watermark: one elephant of the caravan as thick and thin paper (its engraved tone, smoothed as wet pulp does)
e = Image.open(RAW + '/mouhot/zill_t127h.jpg').convert('L')
e = e.crop((int(.485 * e.width), int(.42 * e.height), int(.715 * e.width), int(.9 * e.height))).filter(ImageFilter.GaussianBlur(3.2))
e = np.asarray(e.resize((210, round(210 * e.height / e.width)), Image.LANCZOS), np.float32)
e = np.clip((e - e.min()) / (np.percentile(e, 95) - e.min()), 0, 1)
yy, xx = np.mgrid[0:e.shape[0], 0:e.shape[1]]
fade = np.clip((1 - np.hypot(xx / e.shape[1] * 2 - 1, (yy / e.shape[0] * 2 - 1) * .96)) / .34, 0, 1) ** .8

NOTE = {  # tint of the stock, dark ink, light ink, front, back, words, first serial
    20: ((.86, .93, .84), (.05, .22, .13), (.42, .68, .47), 'bath', 'village', 'ยี่สิบบาท', '๒๐', 'ข๓ ๔๑๗๐๒๘'),
    50: ((.85, .90, .95), (.05, .13, .34), (.42, .58, .80), 'river', 'gulf', 'ห้าสิบบาท', '๕๐', 'ค๑ ๒๐๙๕๖๓'),
    100: ((.96, .86, .82), (.36, .06, .06), (.84, .48, .42), 'caravan', 'cart', 'หนึ่งร้อยบาท', '๑๐๐', 'ก๗ ๘๘๑๓๔๕'),
    500: ((.92, .86, .94), (.24, .08, .30), (.66, .48, .74), 'house', 'river', 'ห้าร้อยบาท', '๕๐๐', 'ง๒ ๑๑๖๔๗๙'),
    1000: ((.94, .90, .83), (.24, .14, .07), (.70, .56, .40), 'rice', 'house', 'หนึ่งพันบาท', '๑๐๐๐', 'จ๕ ๐๓๓๗๙๑'),
}
RED = (.62, .10, .08)
def underprint(f, lt, i):
    f.print(lattice, 660, 240, lt, .34, w=760, h=520)
    f.print(waves, 420 + 30 * i, 230, lt, .55, w=900, h=560)
    f.print(rose, 640, 250, lt, .5, w=430)
def medal(f, d, dk, x, y, h):
    if d in num: f.print(num[d], x, y, dk, .96, h=h if d != 500 else h * 1.12)
    else:
        f.print(rose, x, y, dk, .8, h=h)
        t = text('1000', 'trirong', 800, 92)
        halo = t.filter(ImageFilter.MaxFilter(13))
        full = Image.new('L', (W, H), 0); full.paste(halo, (int(x - halo.width / 2), int(y - halo.height / 2)))
        k = np.asarray(full, np.float32)[..., None] / 255 * .9
        f.c = f.c * (1 - k) + np.array((.90, .84, .74), np.float32) * k
        f.print(t, x, y, dk, 1)
def front(d, i, age=.55):
    tint, dk, lt, v, _, words, th, ser = NOTE[d]
    f = Face(stock(i, age), tint)
    underprint(f, lt, i)
    vw, vh = V[v].size
    h = 262 if vw > vh else 330
    f.print(V[v], 668, 262, dk, .97, h=h, w=min(500, h * vw / vh))
    f.print(band, 512, 26, dk, .9, w=985, h=34); f.print(band, 512, 455, dk, .9, w=985, h=34)
    medal(f, d, dk, 208, 232, 214)
    f.print(text('ธนาคารพนาวัน', 'trirong', 800, 44), 668, 82, dk, 1)
    f.print(text('ใช้แลกเปลี่ยนได้ในเขตพนาวันและหมู่บ้านใกล้เคียง', 'niramit', 500, 17), 668, 119, dk, .95)
    f.print(text(words, 'trirong', 600, 36), 208, 374, dk, 1)
    f.print(text(th, 'trirong', 800, 46), 978, 82, dk, 1, anchor='r')
    f.print(text(ser, 'niramit', 700, 27), 60, 82, RED, .95, anchor='l'); f.print(text(ser, 'niramit', 700, 27), 962, 413, RED, .95, anchor='r')
    f.print(text('ผู้จัดการคลัง', 'niramit', 500, 15), 430, 422, dk, .9); f.print(text('บุญมา พนาวัน', 'charm', 400, 28), 430, 396, dk, .9)
    return f
def back(d, i, age=.55):
    tint, dk, lt, _, v, words, th, ser = NOTE[d]
    f = Face(stock(i + 9, age), tint)
    underprint(f, lt, i + 1)
    vw, vh = V[v].size
    h = 250 if vw < vh * 2 else 178
    f.print(V[v], 430, 246, dk, .95, h=h, w=min(560, h * vw / vh))
    f.print(panel, 860, 240, dk, .85, w=230, h=150)
    f.print(band, 512, 26, dk, .85, w=985, h=34); f.print(band, 512, 455, dk, .85, w=985, h=34)
    f.print(text('ธนาคารพนาวัน', 'trirong', 600, 34), 430, 86, dk, 1)
    f.print(text(str(d), 'trirong', 800, 60), 860, 372, dk, 1); f.print(text(words, 'trirong', 600, 26), 430, 408, dk, 1)
    f.print(small, 80, 240, dk, .85, h=120)
    return f
def seal(f, x):  # thickness: alpha .5 .. 1
    f.a = np.full((H, W), .74, np.float32)
    y0, x0 = 236 - e.shape[0] // 2, x - e.shape[1] // 2
    f.a[y0:y0 + e.shape[0], x0:x0 + e.shape[1]] += (e - .5) * .5 * fade
def edge(f, char=False, seed=3):
    """edges and holes of a really torn sheet (the alpha of the old paper's scan); char = burnt along them"""
    al = Image.open(A + 'ui/paper_sheet.webp').getchannel('A')
    al = al.crop((0, 0, 1400, 660) if seed % 2 else (0, 1265, 1400, 1925)).resize((W, H), Image.LANCZOS)
    m = np.asarray(al, np.float32) / 255
    if char:
        n = np.asarray(paper_all.resize((W, W)).crop((0, 0, W, H)).filter(ImageFilter.GaussianBlur(5)), np.float32)
        n = (n - n.mean()) / n.std()
        y, x = np.mgrid[0:H, 0:W]
        d = np.hypot((x - 1010) / 1.25, y - 470) - 285 + n * 26   # the lower right corner went into the flame
        d = np.minimum(d, np.hypot(x - 300, (y + 30) * 1.1) - 96 + n * 18)
        m = m * (d > 0)
        s = np.clip(d / 95, 0, 1)[..., None]
        f.c = f.c * (.035 + .965 * s ** 1.15) * np.array((1, .93 + .07 * 1, .86 + .14 * 1)) ** (1 - s)
    f.a = f.a * (m > .5)
def alpha_over(f, im, k=1):
    q = np.asarray(im, np.float32) / 255
    a = q[..., 3:] * k
    f.c = f.c * (1 - a) + q[..., :3] * a

CH = 448  # cell height in the file (the mesh gives the 15 x 7 cm back)
sheet = Image.new('RGBA', (W * 2, CH * 9))
def put(f, c, r): sheet.paste(f.image().resize((W, CH), Image.LANCZOS), (c * W, r * CH))
for i, d in enumerate(NOTE):
    f, b = front(d, i), back(d, i); seal(f, 420 if d != 500 else 440); seal(b, W - (420 if d != 500 else 440)); b.a[:, :] = f.a[:, ::-1]
    put(f, 0, i); put(b, 1, i)
def scan(a, m, box): return np.asarray(Image.open(RAW + f'/acg/{a}/{a}_1K-JPG_{m}.jpg').convert('RGB').crop(box).resize((W, H), Image.LANCZOS), np.float32) / 255
def smooth(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
fib = scan('Paper006', 'Color', (0, 0, 640, 300)); fib = 1 + (fib / fib.mean((0, 1)) - 1) * 1.7   # coarse bamboo paper: its own fibres
f = Face(stock(20, .7), (.93, .78, .52)); f.c = f.c * fib
gold = scan('Foil002', 'Color', (100, 200, 700, 480)); gold = gold.mean(2, keepdims=True) / gold.mean() * np.array((.80, .56, .20))
wear = scan('Leather014', 'Displacement', (200, 100, 840, 400))[..., 0]; wear = (wear - wear.mean()) / wear.std()
grain = fib.mean(2); grain = (grain - grain.mean()) / grain.std()
y, x = np.mgrid[0:H, 0:W]; blob = smooth((wear * .18 + .5), 14) - .5
d = np.minimum(1 - abs((x - 506) / 236 + blob * .5), 1 - abs((y - 244 - (x - 506) * .02) / 150 + blob * .7))   # leaf laid by hand, not square
fn = scan('Foil002', 'NormalGL', (100, 200, 700, 480)); gold = gold * np.clip(1 + (fn[..., :1] - fn[..., :1].mean()) * 2.1 + (fn[..., 1:2] - fn[..., 1:2].mean()) * 1.6, .45, 1.55)
rub = np.clip(wear, -2, 3) * .30 + np.clip(-grain, -2, 3) * .20 + (smooth(np.clip(wear * .2 + .5, 0, 1), 7) - .5) * 1.5   # lost where the sheet was handled
g = np.clip((np.minimum(d * 2.6, .62) - rub) * 7, 0, 1)[..., None] * .95
f.c = f.c * (1 - g) + gold * g * (.86 + .14 * fib); f.a[:] = .66; edge(f, seed=2); put(f, 0, 5)
f = Face(stock(21, 1.0), (.92, .77, .52)); f.c = f.c * fib[:, ::-1]; f.a[:] = .66; edge(f, seed=2); f.a = f.a[:, ::-1]; put(f, 1, 5)
bl = Image.new('RGBA', (W, H))
for n, s_, x, y in (('blood_pool_1', 760, 520, 60), ('blood_pool_2', 300, 60, -110), ('blood_pool_0', 90, 330, 330)):  # soaked in from the corner, by its own drying edge
    b_ = Image.open(A + f'textures/decals/{n}.webp').convert('RGBA').resize((s_, s_), Image.LANCZOS)
    t_ = Image.new('RGBA', (W, H)); t_.paste(b_, (x, y)); bl = Image.alpha_composite(bl, t_)
for c, fn in ((0, front), (1, back)):
    f = fn(100, 2, 1.1); f.a[:] = .6
    alpha_over(f, bl if c == 0 else bl.transpose(Image.FLIP_LEFT_RIGHT), .93); put(f, c, 6)
f = Face(stock(30, 1.5), (.98, .92, .78)); f.a[:] = .7
g = (.10, .11, .22)
f.print(text('โรงพยาบาลพนาวัน', 'trirong', 600, 40), 512, 62, (.12, .20, .30), .9); f.print(text('ใบสั่งยา   ตึก ๓', 'niramit', 500, 24), 512, 112, (.12, .20, .30), .85)
for y, s in ((190, 'พาราเซตามอล ๕๐๐ มก.  ๒๐ เม็ด'), (248, 'น้ำยาล้างแผล  ๑ ขวด'), (306, 'ยาแก้ไฟไหม้ ทาวันละ ๓ ครั้ง')): f.print(text(s, 'charm', 700, 36), 120, y, g, .85, anchor='l')
f.print(text('๔ พ.ย. ๒๕๒๘', 'charm', 700, 32), 900, 395, g, .85, anchor='r'); edge(f, seed=3); put(f, 0, 8)
f = front(100, 2, 1.0); f.a[:] = .6; edge(f, True, 2); put(f, 0, 7); k_ = f.a[:, ::-1]
b = back(100, 2, 1.0); b.c, b.a = b.c[:, ::-1], np.full((H, W), .6, np.float32); edge(b, True, 2); b.c, b.a = b.c[:, ::-1], k_; put(b, 1, 7)
lf = Image.open(A + 'textures/foliage/leaf_tropical.webp'); lf.convert('RGB').resize((300, 300)).save(RAW + '/../leaf_preview.jpg')
os.makedirs(OUT, exist_ok=True)
sheet.save(OUT + '/notes.webp', quality=86, alpha_quality=88, method=6, exact=True)

# coins: the rosette and the set numerals pressed into metal -> normal map, 4 cells of 512
def coin(txt, word, src):
    h = np.zeros((512, 512), np.float32)
    y, x = np.mgrid[0:512, 0:512]; r = np.hypot(x - 255.5, y - 255.5) / 256
    m = src.resize((400, 400), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.6)); h[56:456, 56:456] = np.asarray(m, np.float32) / 255 * .45
    flat = np.clip((.40 - r) / .02, 0, 1); h = h * (1 - flat)
    def stamp(s, size, cy, k):
        nonlocal h
        t = text(s, 'trirong', 800, size).filter(ImageFilter.GaussianBlur(1.5)); im = Image.new('L', (512, 512)); im.paste(t, (256 - t.width // 2, int(cy - t.height / 2)))
        h = np.maximum(h, np.asarray(im, np.float32) / 255 * k)
    stamp(txt, 150 if len(txt) < 2 else 128, 232, 1); stamp(word, 42, 330, .8)
    h = h * (r < .90) + 1.05 * np.clip((r - .90) / .03, 0, 1)
    rs = np.random.RandomState(len(txt) * 7)
    im = Image.fromarray((np.clip(h, 0, 1) * 200).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1))
    sc = np.asarray(Image.open(RAW + '/acg/Leather014/Leather014_1K-JPG_Displacement.jpg').convert('L').crop((0, 0, 512, 512)), np.float32); sc = (sc - sc.mean()) / sc.std()
    k = rs.randint(0, 400)
    sc2 = np.asarray(Image.open(RAW + '/acg/Leather014/Leather014_1K-JPG_Displacement.jpg').convert('L').rotate(90 * (len(word) + len(txt)) % 360).crop((k, k, k + 512, k + 512)), np.float32); sc2 = (sc2 - sc2.mean()) / sc2.std()
    h = np.asarray(im, np.float32) / 200
    top = np.asarray(Image.fromarray((np.clip(h, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), np.float32) / 255
    h = h * (1 - .30 * np.clip(top - .35, 0, 1)) + sc * .020 - np.clip(-sc2 - .9, 0, 2) * .075   # high places rubbed flat, knocks and scratches
    gy, gx = np.gradient(h * 9)
    n = np.dstack([-gx, gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8)), np.clip(h, 0, 1) * 255
flower = oval(trim(ink('met/393974.jpg', (.18, .2, .8, .82))))
co = Image.new('RGB', (2048, 1024))  # lower half: the same coins as grime in the low places, wear on the high ones
for i, (t, u_, s) in enumerate((('1', 'บาท', flower), ('5', 'บาท', small), ('10', 'บาท', rose.resize((1000, 1000), Image.LANCZOS)), ('๑', 'สลึง', small))): 
    c_, hh = coin(t, u_, s); co.paste(c_, (i * 512, 0))
    sp = np.asarray(Image.open(RAW + '/acg/Leather014/Leather014_1K-JPG_Color.jpg').convert('L').crop((512 * (i % 2), 500, 512 * (i % 2) + 512, 1012)), np.float32); sp = np.clip(sp / sp.mean(), .5, 1.35)
    hf = np.asarray(Image.fromarray(np.clip(hh, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)), np.float32)
    dirt = np.clip((hf - hh) / 60 + .55 - hh / 255 * .9, 0, 1) * np.clip(1.5 - sp * .55, .3, 1.2)   # grime sits beside the relief and in the field
    co.paste(Image.fromarray((np.clip((.80 - .62 * dirt) * sp ** 1.1, 0, 1) * 255).astype(np.uint8)), (i * 512, 512))
co.save(OUT + '/coins.webp', quality=92, method=6)
# leather: colour with its height in alpha is not needed; colour and normal as they are
for s, n in (('Color', 'leather'), ('NormalGL', 'leather_normal')):
    Image.open(RAW + f'/acg/Leather014/Leather014_1K-JPG_{s}.jpg').convert('RGB').save(OUT + f'/{n}.webp', quality=84 if s == 'Color' else 90, method=6)
for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(OUT + '/' + f) // 1024, 'KB')
sheet.crop((0, CH * 6, W * 2, CH * 8)).convert('RGB').resize((1000, 438)).save(RAW + '/../notes_preview.jpg', quality=90)
