"""Scanned goods for the congee shop -> one GLB with one 2K atlas (see docs/credits/props.md, "Congee shop").
 1) blender -b --factory-startup -P tools/blender/congee_goods.py -- <dir with <uid>.glb files> <workdir> [names...]
 2) python3 tools/blender/congee_goods.py <workdir> <dir with the food photos> <out.glb>
 3) npx gltfpack@0.21.0 -i out.glb -o public/assets/props/congee/goods.glb -cc -kn -km -vp 15 -vtf"""
import json
import math
from math import pi as PI
import os
import struct
import sys
import numpy as np

# name: (uid, longest side in metres, triangles, up axis fix (euler), [mesh name filter], atlas tile (x, y, size))
GOODS = {
    'cg_ginger': ('a5923998', .115, 1300, None, None),
    'cg_egg': ('a1c8580c', .058, 420, None, None),
    'cg_basin': ('1524f04f', .50, 2600, None, None),
    'cg_spoon': ('e55af322', .165, 2500, None, None),
    'cg_pepper': ('5f2adebd', .105, 1500, None, 'Peeper'),
    'cg_fan': ('0815782d', .52, 9000, None, '!propel'),
    'cg_fan_blades': ('0815782d', .52, 1400, None, 'propel'),
    'cg_mug': ('15418a90', .099, 3824, None, None),
    'cg_tangerine': ('e5015b22', .062, 900, None, None),
    'cg_banana': ('e0c2951a', .13, 700, None, None),
}
TILES = {'e55af322': (1024, 0, 512), 'a5923998': (1536, 0, 512), '1524f04f': (1024, 512, 512), 'a1c8580c': (1536, 512, 256), '5f2adebd': (1792, 512, 256), '0815782d': (0, 1024, 1024),
         '15418a90': (0, 0, 512), 'e5015b22': (512, 0, 512), 'e0c2951a': (0, 512, 512)}

if 'bpy' in sys.modules or os.path.basename(sys.argv[0]).startswith('blender'):
    import bpy
    import mathutils
    a = sys.argv[sys.argv.index('--') + 1:]
    src, wd, only = a[0], a[1], a[2:]
    os.makedirs(wd, exist_ok=True)
    info = json.load(open(f'{wd}/info.json')) if only else {}
    for name, (uid, size, tris, eul, filt) in GOODS.items():
        if only and name not in only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        f = [x for x in os.listdir(src) if x.startswith(uid)][0]
        bpy.ops.import_scene.gltf(filepath=os.path.join(src, f))
        ms = [o for o in bpy.data.objects if o.type == 'MESH']
        P = np.array([o.matrix_world @ v.co for o in ms for v in o.data.vertices])
        lo, hi = P.min(0), P.max(0)
        k = size / (hi - lo).max()
        c = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
        if filt and filt[0] == '!':
            ms = [o for o in ms if filt[1:] not in o.name]
        elif filt:
            ms = [o for o in ms if filt in o.name]
        if name.startswith('cg_pepper'):  # one shaker of the pair, stood on its own foot
            Q = np.array([o.matrix_world @ v.co for o in ms for v in o.data.vertices])
            lo, hi = Q.min(0), Q.max(0)
            k = size / (hi - lo).max()
            c = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
        total = sum(len(p.vertices) - 2 for o in ms for p in o.data.polygons)
        out = dict(P=[], N=[], UV=[], M=[])
        mats = []
        for o in ms:
            r = min(1, tris / total)
            if r < .98:
                d = o.modifiers.new('d', 'DECIMATE')
                d.ratio = r
            me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            me.calc_loop_triangles()
            mt = o.data.materials[0] if o.data.materials else None
            key = mt.name if mt else 'none'
            if key not in mats:
                mats.append(key)
            R = o.matrix_world.to_3x3().inverted().transposed()
            uv = me.uv_layers.active
            for t in me.loop_triangles:
                for li, vi, n in zip(t.loops, t.vertices, t.split_normals):
                    p = (np.array(o.matrix_world @ me.vertices[vi].co) - c) * k
                    q = (R @ mathutils.Vector(n)).normalized()
                    out['P'].append((p[0], p[2], -p[1]))
                    out['N'].append((q[0], q[2], -q[1]))
                    u = uv.data[li].uv if uv else (0, 0)
                    out['UV'].append((u[0], 1 - u[1]))
                    out['M'].append(mats.index(key))
        np.savez(f'{wd}/{name}.npz', **{q: np.array(v, np.float32) for q, v in out.items()})
        info[name] = dict(uid=uid, mats=[])
        for m in mats:
            e = dict(name=m)
            nt = bpy.data.materials[m].node_tree if m in bpy.data.materials else None
            bs = next((x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'), None) if nt else None
            if bs:
                def trace(sock):
                    todo = [l.from_node for l in sock.links]
                    while todo:
                        nd = todo.pop()
                        if nd.type == 'TEX_IMAGE' and nd.image:
                            fn = f'{uid}_{nd.image.name}'.replace('/', '_').replace(' ', '_') + '.png'
                            if not os.path.exists(f'{wd}/{fn}'):
                                im = nd.image.copy()
                                if max(im.size) > 1024:
                                    im.scale(int(im.size[0] * 1024 / max(im.size)), int(im.size[1] * 1024 / max(im.size)))
                                im.filepath_raw = f'{wd}/{fn}'
                                im.file_format = 'PNG'
                                im.save()
                            return fn
                        todo += [l.from_node for i in nd.inputs for l in i.links]
                    return None
                e.update(col=trace(bs.inputs['Base Color']), nor=trace(bs.inputs['Normal']), rgh=trace(bs.inputs['Roughness']), base=list(bs.inputs['Base Color'].default_value)[:3], rough=bs.inputs['Roughness'].default_value, metal=bs.inputs['Metallic'].default_value, alpha=bs.inputs['Alpha'].default_value)
            elif nt:  # unlit scans
                im = next((x.image for x in nt.nodes if x.type == 'TEX_IMAGE' and x.image), None)
                if im:
                    fn = f'{uid}_col.png'
                    im = im.copy()
                    if max(im.size) > 1024:
                        im.scale(1024, 1024)
                    im.filepath_raw, im.file_format = f'{wd}/{fn}', 'PNG'
                    im.save()
                    e.update(col=fn, base=[.8, .8, .8], rough=.5, metal=0)
            if not e.get('col') and nt:  # specular-glossiness scans: colour first, relief second
                for q, im in zip(('col', 'nor'), sorted((i for i in bpy.data.images if i.size[0]), key=lambda i: i.name)):
                    e[q] = f'{uid}_{q}.png'
                    im.filepath_raw, im.file_format = f'{wd}/{e[q]}', 'PNG'
                    im.save()
                e.update(base=[.8, .8, .8], rough=.5, metal=0)
            info[name]['mats'].append(e)
        U = np.array(out['UV'])
        print(name, len(out['P']) // 3, 'tris; uv', U.min(0).round(2), U.max(0).round(2), info[name]['mats'])
    json.dump(info, open(f'{wd}/info.json', 'w'))
    sys.exit(0)

# ------------------------------------------------------------------ 2) atlas, food photos, GLB (system python)
import io  # noqa: E402
from PIL import Image, ImageOps, ImageFilter  # noqa: E402

wd, food, dst = sys.argv[1:4]
info = json.load(open(f'{wd}/info.json'))
S = 2048
col, nor, orm = np.full((S, S, 3), .4, np.float32), np.full((S, S, 3), .5, np.float32), np.zeros((S, S, 3), np.float32)
nor[..., 2] = 1
orm[..., 0], orm[..., 1] = 1, .6


def img(p, n, mode='RGB'):
    return np.asarray((Image.open(p) if isinstance(p, str) else p).convert(mode).resize((n, n), Image.LANCZOS), np.float32) / 255


def bump(h, k, r=1.2):
    """Tangent normals (OpenGL) from a height picture"""
    f = np.asarray(Image.fromarray((np.clip(h, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
    dx, dy = np.gradient(f, axis=1) * k, np.gradient(f, axis=0) * k
    n = np.stack([-dx, dy, np.ones_like(f)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def lum(a):
    return a @ np.array([.3, .59, .11], np.float32)


# look per source: roughness (flat, or scale of the scan's own), relief from the photo when the scan has no normals
LOOK = {'a5923998': dict(rough=.72, bump=5), 'a1c8580c': dict(rough=.46, bump=2, gain=1.35), '5f2adebd': dict(rough=.35), '0815782d': dict(gain=.9), '1524f04f': dict(gain=.8),
        '15418a90': dict(gain=1.05), 'e5015b22': dict(rough=.42), 'e0c2951a': dict(rough=.5, bump=2, gain=1.05)}
rects = {}
for name, q in info.items():
    X, Y, W = TILES[q['uid']]
    n = 6 if q['uid'] == '0815782d' else 2 if q['uid'] == '5f2adebd' else 1
    L = LOOK.get(q['uid'], {})
    for i, m in enumerate(q['mats']):
        j = 35 if name == 'cg_fan_blades' else i
        w = W // n
        x, y = X + (j % n) * w, Y + (j // n) * w
        rects[name, i] = (x, y, w)
        if q['uid'] == 'e0c2951a':  # a shop's sticker on the scanned banana: the peel above it is laid over it
            a = np.asarray(Image.open(f"{wd}/{m['col']}").convert('RGB'), np.float32)
            f = np.clip(np.minimum(np.arange(160), np.arange(160)[::-1]) / 18, 0, 1)[:, None, None]
            a[516:676] = a[356:516][::-1] * f + a[516:676] * (1 - f)
            m['col'] = 'banana_clean.png'
            Image.fromarray(a.astype(np.uint8)).save(f"{wd}/{m['col']}")
        c = img(f"{wd}/{m['col']}", w) if m.get('col') else np.tile(np.array(m['base'], np.float32) ** (1 / 2.2), (w, w, 1))
        col[y:y + w, x:x + w] = np.clip(c * L.get('gain', 1), 0, 1)
        if m.get('nor'):
            nor[y:y + w, x:x + w] = img(f"{wd}/{m['nor']}", w)
        elif m.get('col') and L.get('bump'):
            nor[y:y + w, x:x + w] = bump(lum(c), L['bump'])
        if m.get('rgh'):
            orm[y:y + w, x:x + w] = img(f"{wd}/{m['rgh']}", w)
            orm[y:y + w, x:x + w, 0] = 1
        else:
            orm[y:y + w, x:x + w] = (1, L.get('rough', m['rough']), min(m['metal'], .9))
        orm[y:y + w, x:x + w, 1] = np.maximum(orm[y:y + w, x:x + w, 1], .16)


def photo(n):
    return Image.open(f"{food}/{n}.jpg").convert('RGB')


# fried dough: one twin stick of the photo, its outline traced by hand in the photo's own pixels
D0 = (930, 760, 1360, 1280)  # crop
c = np.asarray(photo('youtiao').crop(D0).resize((512, 512), Image.LANCZOS), np.float32) / 255
m = ((lum(c) > .37) & (c[..., 0] > c[..., 2] * 1.35)).astype(np.float32)  # what is not dough takes the colour of the dough next to it
fz = lambda a, r: np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
for r in (6, 20, 60):
    q = fz(m, r)[..., None]
    f = np.stack([fz(c[..., i] * m, r) for i in range(3)], -1) / np.maximum(q, 1e-4)
    n = (m < .5) & (q[..., 0] > .12)
    c = np.where(n[..., None], f, c)
    m = np.maximum(m, n)
g = lum(c)
col[1024:1536, 1024:1536] = np.clip(c ** 1.12 * [.92, .90, .92], 0, 1)
nor[1024:1536, 1024:1536] = bump(g - .8 * np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(22)), np.float32) / 255 + .4, 5)
orm[1024:1536, 1024:1536] = (1, .48, 0)
# the whole egg, square round its middle (white to the edge of the tile, yolk to .54 of it)
col[512:1024, 512:1024] = np.asarray(photo('egg').crop((1112, 844, 2752, 2484)).resize((512, 512), Image.LANCZOS), np.float32) / 255 * [.97, .96, .95]
nor[512:1024, 512:1024] = bump(lum(col[512:1024, 512:1024]), 1.2, 2)
orm[512:1024, 512:1024] = (1, .14, 0)


def clean_patch(im, n, bad, sharp=0):
    """The n px square of a photo with the least of what does not belong in it"""
    a = np.asarray(im, np.float32) / 255
    g = lum(a)
    e = np.abs(np.diff(g, axis=0, append=g[-1:])) + np.abs(np.diff(g, axis=1, append=g[:, -1:]))  # and the most of what is in focus
    c = np.pad(np.cumsum(np.cumsum(bad(a).astype(np.float32) - sharp * np.minimum(e, .12), 0), 1), ((1, 0), (1, 0)))
    q = c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]
    y, x = np.unravel_index(np.argmin(q), q.shape)
    print('  patch', x, y, q.min() / n / n)
    return a[y:y + n, x:x + n]


def tile(a, n):
    return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((n, n), Image.LANCZOS), np.float32) / 255


def lay(x, y, n, a, rough, k):
    col[y:y + n, x:x + n], nor[y:y + n, x:x + n], orm[y:y + n, x:x + n] = a, bump(lum(a), k, .8), (1, rough, 0)


# boiled minced pork, chilli flakes, sugar
pk = photo('pork').crop((1300, 1900, 2900, 3500))
lay(1792, 1024, 256, tile(clean_patch(pk, 230, lambda a: (a[..., 1] > a[..., 0] * .97) | (lum(a) > .74) | (a[..., 0] > a[..., 2] * 1.55), 9) * [1.55, 1.46, 1.36], 256), .3, 5)
ch = photo('chilli').crop((800, 1620, 2160, 2480))
lay(1536, 1280, 256, tile(clean_patch(ch, 760, lambda a: (lum(a) < .06) | (a[..., 0] - a[..., 2] < .12)), 256), .55, 4)
lay(1792, 1280, 256, tile(np.asarray(photo('sugar').crop((0, 0, 512, 512)), np.float32) / 255 * [.98, .95, .88], 256), .4, 3)


def dough(L=.112, nv=26, nu=14):
    """Twin lobes under the traced outline; the photo is laid on from the front and from the back"""
    px = lambda a: np.array([((250 + x * 1.5 - D0[0]) / (D0[2] - D0[0]), (750 + y * 1.5 - D0[1]) / (D0[3] - D0[1])) for x, y in a])
    ys = np.linspace(30, 326, nv)
    f = lambda pts: np.interp(ys, [p[1] for p in pts], [p[0] for p in pts])
    xl = f([(28, 25), (566, 30), (548, 60), (538, 110), (533, 160), (522, 205), (504, 250), (494, 300), (492, 330)][1:])
    xr = f([(690, 30), (704, 52), (714, 80), (712, 140), (700, 190), (692, 250), (680, 300), (674, 330)])
    xg = f([(640, 30), (640, 70), (634, 120), (628, 170), (630, 230), (612, 280), (600, 330)])
    P, UV, I = [], [], []
    k = L / 296
    n = 2 * nu
    for j, y in enumerate(ys):
        e = math.sqrt(max(0, 1 - max(0, abs(j / (nv - 1) * 2 - 1) - .82) ** 2 / .18 ** 2)) * .985 + .015
        for i in range(n):
            a = i / nu  # 0..1 front, 1..2 back
            t = a if a <= 1 else 2 - a
            x = xl[j] + (xr[j] - xl[j]) * t
            lo, hi = (xl[j], xg[j]) if x < xg[j] else (xg[j], xr[j])
            u = np.clip((x - lo) / max(hi - lo, 1e-6) * 2 - 1, -1, 1)
            outer = (u < 0) == (x < xg[j])
            h = math.sqrt(max(0, 1 - u * u)) if outer else math.sqrt(max(0, 1 - (u * .86) ** 2))
            z = (hi - lo) * .5 * .86 * h * (1 if a <= 1 else -1)
            cx = 600
            P.append(((x - cx) * k * (.9 + .1 * e), z * k * e, (y - 178) * k))
            q = px([(x + (600 - x) * .09 * (1 - h) * 2, 30 + (y - 30) * .92 + 18)])[0]
            UV.append((.5 + np.clip(q[0], .02, .98) * .25, .5 + np.clip(q[1], .02, .98) * .25))
    for j in range(nv - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            I += [(a, b, a + n), (b, b + n, a + n)]
    for j, s in ((0, 1), (nv - 1, -1)):
        m = len(P)
        P.append(tuple(np.mean(P[j * n:(j + 1) * n], 0)))
        UV.append(tuple(np.mean(UV[j * n:(j + 1) * n], 0)))
        for i in range(n):
            I.append((m, j * n + (i + 1) % n, j * n + i)[::s])
    P = np.array(P, np.float32)
    P[:, 1] -= P[:, 1].min()
    return P, np.array(UV, np.float32), np.array(I)


def smooth_normals(P, I):
    N = np.zeros_like(P)
    fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    for c in range(3):
        np.add.at(N, I[:, c], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)


# porridge: a clean patch of the rice-porridge photo made to repeat; the swollen grains keep their own light and dark
c = np.asarray(photo('kanji').crop((1250, 1950, 2250, 2950)).resize((1024, 1024), Image.LANCZOS), np.float32) / 255
low = np.stack([np.asarray(Image.fromarray((c[..., i] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(70)), np.float32) / 255 for i in range(3)], -1)
c = np.clip(.74 + (c / np.maximum(low, .05) - 1) * 1.45, 0, 1)
w = np.clip((np.abs(np.linspace(-1, 1, 1024)) - .62) / .3, 0, 1)
w = (w * w * (3 - 2 * w))[None, :, None]
for _ in range(2):
    c = c * (1 - w) + np.roll(c, 512, 1) * w
    c = c.transpose(1, 0, 2)
rice = np.clip(c * [1.0, .985, .945], 0, 1)
g = np.minimum(lum(rice), .86)  # (the photo's own sparkles are no relief)
rn = bump(np.clip((g - .72) * 1.9 + .5, 0, 1), 10, 1.5)
h = np.clip((g - .62) / .2, 0, 1)
rr = np.stack([np.ones_like(h), .10 + .20 * h, np.zeros_like(h)], -1)  # rice water between the grains is wet

# stainless steel / aluminium: a scratched steel's relief and gloss, colour from the vertices
sn = np.asarray(Image.open(f'{food}/steel_nor.jpg').convert('RGB'), np.float32) / 255
sn[..., :2] = np.clip(.5 + (sn[..., :2] - sn[..., :2].mean((0, 1))) * 2.2, 0, 1)  # kitchen steel: years of scouring
sg = lum(np.asarray(Image.open(f'{food}/steel_rgh.jpg').convert('RGB'), np.float32) / 255)
ss = np.stack([np.ones_like(sg), np.clip(.31 + (sg - sg.mean()) * 2.6, .12, .8), np.ones_like(sg)], -1)


def hand_of_bananas(P, UV, I):
    """One scanned banana nine times: two rows grown together at the crown"""
    Q = P - P.mean(0)
    v = np.linalg.eigh(Q.T @ Q)[1][:, ::-1]
    L = Q @ v
    if L[np.argmin(L[:, 0]), 1] < 0:
        v[:, 1] *= -1
    v[:, 2] = np.cross(v[:, 0], v[:, 1])
    L = Q @ v
    s = L[np.argsort(L[:, 0])[:40]].mean(0)  # the stem's end is the origin, the fruit runs along +x
    L = (L - s) * [1, 1, 1.12]
    out, rng = [], np.random.default_rng(4)
    for row, n in ((0, 5), (1, 4)):
        for i in range(n):
            t = i - (n - 1) / 2
            a, b, c, k = -t * .13 + rng.normal(0, .02), -.10 + row * .20 + rng.normal(0, .02), rng.normal(0, .10), 1 + rng.normal(0, .035) - row * .05
            Rx = np.array([[1, 0, 0], [0, math.cos(c), -math.sin(c)], [0, math.sin(c), math.cos(c)]])
            Rz = np.array([[math.cos(b), -math.sin(b), 0], [math.sin(b), math.cos(b), 0], [0, 0, 1]])
            Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
            out.append((L * k) @ (Ry @ Rz @ Rx).T + [0, row * .012, t * .0165])
    base = UV[np.argsort(L[:, 0])[0]]  # (the black of the cut stem)
    # the crown: a gnarled strip of cut stem the necks grow out of
    m, r = 12, 10
    C = np.array([[(-.004 + .010 * math.cos(q) * (1 + .15 * math.sin(j * 1.7 + q))), .006 + .013 * math.sin(q) * (1 + .12 * math.cos(j * 2.3)), (j / (m - 1) - .5) * .086] for j in range(m) for q in np.linspace(0, 2 * PI, r, endpoint=False)], np.float32)
    C[:r, :2] = C[:r, :2] * .5
    C[-r:, :2] = C[-r:, :2] * .5
    F = []
    for j in range(m - 1):
        for i in range(r):
            a, b = j * r + i, j * r + (i + 1) % r
            F += [(a, a + r, b), (b, a + r, b + r)]
    F += [(0, i, i + 1) for i in range(1, r - 1)] + [((m - 1) * r, (m - 1) * r + i + 1, (m - 1) * r + i) for i in range(1, r - 1)]
    n = len(P)
    V = np.concatenate(out + [C]).astype(np.float32)
    J = np.concatenate([I + i * n for i in range(9)] + [np.array(F) + 9 * n])
    U = np.concatenate([UV] * 9 + [np.tile(base, (len(C), 1)) + rng.normal(0, .0016, (len(C), 2))]).astype(np.float32)
    V[:, 0] -= V[:, 0].mean()
    V[:, 1] -= V[:, 1].min()
    return V, U, J


def pork(seed, r=1.0):
    """A pinch of minced pork: crumbs that hold together"""
    u, v = 20, 13
    P, UV, I = [], [], []
    rng = np.random.default_rng(seed)
    K = rng.normal(0, 1, (22, 3))
    K /= np.linalg.norm(K, axis=1, keepdims=True)
    for j in range(v + 1):
        for i in range(u):
            a, b = i / u * 2 * PI, j / v * PI
            d = np.array([math.sin(b) * math.cos(a), math.cos(b), math.sin(b) * math.sin(a)])
            q = .74 + .30 * np.max(np.exp((K @ d - 1) * 13)) + .05 * math.sin(d[0] * 21 + seed) * math.sin(d[2] * 23)
            P.append(d * q * [1, .72, .86])
            UV.append(((1792 + 128 + d[0] * 118) / S, (1024 + 128 + d[2] * 118) / S))
    for j in range(v):
        for i in range(u):
            a, b = j * u + i, j * u + (i + 1) % u
            I += [(a, b, a + u), (b, b + u, a + u)]
    return np.array(P, np.float32) * r, np.array(UV, np.float32), np.array(I)


def heap(x, y, r=.0288, h=.022, seed=0):
    """What stands in a condiment jar: side and heaped top from the same photo"""
    n, rows = 28, ((1, 0), (1, .5), (1, 1), (.8, 1.13), (.5, 1.24), (.2, 1.28))
    P, UV, I = [], [], []
    for k, (q, t) in enumerate(rows):
        for i in range(n):
            a = i / n * 2 * PI
            P.append((math.cos(a) * r * q, h * t + (0 if k < 2 else .0016 * math.sin(a * 2 + seed) + .0008 * math.sin(a * 5 + k)), math.sin(a) * r * q))
            w = q if k > 1 else 1 + (2 - k) * .16
            UV.append(((x + 128 + math.cos(a) * w * 92) / S, (y + 128 + math.sin(a) * w * 92) / S))
    for k in range(len(rows) - 1):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            I += [(a, a + n, b), (b, a + n, b + n)]
    m = (len(rows) - 1) * n
    I += [(m, m + i + 1, m + i) for i in range(1, n - 1)]
    return np.array(P, np.float32), np.array(UV, np.float32), np.array(I)


meshes = []
blade_c = None
for name, q in info.items():
    z = np.load(f'{wd}/{name}.npz')
    P, N, UV, M = z['P'], z['N'], z['UV'].copy(), z['M'].astype(int)
    for i in range(len(q['mats'])):
        x, y, w = rects[name, i]
        k = M == i
        UV[k] = (np.array([x, y]) + 2 + np.clip(UV[k], 0, 1) * (w - 4)) / S
    if name == 'cg_fan_blades':
        blade_c = ((P.max(0) + P.min(0)) / 2).tolist()
    key = np.concatenate([np.round(P * 1e5), np.round(N * 90), np.round(UV * 8192)], 1).astype(np.int64)
    _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    P, N, UV, I = P[f], N[f], UV[f], inv.ravel().reshape(-1, 3)
    if name == 'cg_mug':  # stands on the axis of its body, the handle to +x
        b = P[(P[:, 1] > P[:, 1].max() * .04) & (P[:, 1] < P[:, 1].max() * .12)]
        P = P - np.float32([(b[:, 0].min() + b[:, 0].max()) / 2, 0, 0])
        print('mug', P.min(0), P.max(0))
    if name == 'cg_banana':
        P, UV, I = hand_of_bananas(P, UV, I)
        N, name = smooth_normals(P, I), 'cg_bananas'
    meshes.append((name, 'goods', P, N, UV, I))
P, UV, I = dough()
meshes.append(('cg_dough', 'goods', P, smooth_normals(P, I), UV, I))
for name, (P, UV, I) in dict(cg_pork=pork(3), cg_chilli=heap(1536, 1280), cg_sugar=heap(1792, 1280, seed=2)).items():
    meshes.append((name, 'goods', P, smooth_normals(P, I), UV, I))
g1 = np.array([(-.5, 0, -.5), (.5, 0, -.5), (.5, 0, .5), (-.5, 0, .5)], np.float32)  # carries the porridge material (and the steel)
for name, m in (('cg_inox', 'inox'), ('cg_rice', 'rice')):
    meshes.append((name, m, g1, np.tile(np.float32([0, 1, 0]), (4, 1)), g1[:, [0, 2]] + .5, np.array([(0, 2, 1), (0, 3, 2)])))
print('blade centre', blade_c)

J = dict(asset=dict(version='2.0', generator='congee_goods'), extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'], scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987)], materials=[])
blob = bytearray()


def view(b, **k):
    while len(blob) % 4:
        blob.append(0)
    J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **k))
    blob.extend(b)
    return len(J['bufferViews']) - 1


def image(a, name, q=82):
    f = io.BytesIO()
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f, 'WEBP', quality=q, method=6)
    J['images'].append(dict(bufferView=view(f.getvalue()), mimeType='image/webp', name=name))
    J['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(J['images']) - 1))))
    print(f'  {name:10s} {len(f.getvalue()) / 1024:6.0f} KB')
    return dict(index=len(J['textures']) - 1)


J['materials'] += [dict(name='goods', normalTexture=image(nor, 'goods_nor'), pbrMetallicRoughness=dict(baseColorTexture=image(col, 'goods_col'), metallicRoughnessTexture=image(orm, 'goods_orm', 70))),
                   dict(name='rice', normalTexture=image(rn, 'rice_nor'), pbrMetallicRoughness=dict(baseColorTexture=image(rice, 'rice_col', 86), metallicRoughnessTexture=image(rr, 'rice_orm', 70), metallicFactor=0)),
                   dict(name='inox', normalTexture=image(sn, 'inox_nor', 80), pbrMetallicRoughness=dict(metallicRoughnessTexture=image(ss, 'inox_orm', 80)))]


def acc(a, t, typ, tgt, mm=False):
    d = dict(bufferView=view(a.tobytes(), target=tgt), componentType=t, count=a.size if typ == 'SCALAR' else len(a), type=typ)
    if mm:
        d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
    J['accessors'].append(d)
    return len(J['accessors']) - 1


for name, m, P, N, UV, I in meshes:
    J['meshes'].append(dict(name=name, primitives=[dict(material=dict(goods=0, rice=1, inox=2)[m], indices=acc(I.astype(np.uint32), 5125, 'SCALAR', 34963), attributes=dict(POSITION=acc(P.astype(np.float32), 5126, 'VEC3', 34962, True), NORMAL=acc(N.astype(np.float32), 5126, 'VEC3', 34962), TEXCOORD_0=acc(UV.astype(np.float32), 5126, 'VEC2', 34962)))]))
    J['nodes'].append(dict(name=name, mesh=len(J['meshes']) - 1))
    J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
while len(blob) % 4:
    blob.append(0)
J['buffers'] = [dict(byteLength=len(blob))]
js = json.dumps(J, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
with open(dst, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
print(dst, round((28 + len(js) + len(blob)) / 1e6, 2), 'MB')
if '--sheet' in sys.argv:
    Image.fromarray((np.clip(np.concatenate([col, np.concatenate([rice, rn])], 1), 0, 1) * 255).astype(np.uint8)).resize((1500, 1000)).save(sys.argv[-1])
