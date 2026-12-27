"""The two spirit houses with what stands on them, small enough for a phone-sized budget:
  phum  ศาลพระภูมิ  one slim cement post, a railed terrace, a little temple hall on a moulded base
  yai   ศาลตายาย    a small teak house on four thin legs
Each: 'near' (few materials, all offerings on one 1K atlas) and 'far' (one vertex-coloured mesh).
 1) blender -b --factory-startup -P tools/blender/shrines.py -- <scans.json> <workdir>
    scans.json: {id: [{P, N, U, I}]} of zebra_statue_lo, statue_kneel, statue_lady (buildings/clutter.glb) and cg_tangerine (congee/goods.glb)
 2) python3 tools/blender/shrines.py <workdir> <picture dir> <out.glb>
 3) npx gltfpack@0.21.0 -i out.glb -o public/assets/props/shrines/shrines.glb -cc -kn -km -vp 15 -vtf -vc 10
Game frame, metres at size 1 (the game sets them at .75-.95)."""
import json
import os
import sys
import numpy as np

S, SH = 1024, 768  # atlas width, height
# atlas tiles in pixels: x, y, size
T = {'rice': (0, 0, 512), 'zebra': (512, 0, 256), 'kneel': (768, 0, 256), 'lady': (512, 256, 256), 'weave': (768, 256, 256), 'brass': (0, 512, 256), 'petal': (256, 512, 256),
     'ceramic': (512, 512, 256), 'orange': (768, 512, 128), 'ash': (896, 512, 128), 'plain': (768, 640, 128)}
IN_BLENDER = os.path.basename(sys.argv[0]).startswith('blender') or 'bpy' in sys.modules


def tile_uv(name, UV, pad=5):
    x, y, n = T[name]
    return (np.array([x, y]) + pad + np.clip(UV, 0, 1) * (n - 2 * pad)) / [S, SH]


def pingpong(t):
    return 1 - np.abs(np.mod(t, 2) - 1)


if IN_BLENDER:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'buildings'))
    import pickle
    import bpy
    from tb import *  # noqa: F403
    from tb import _grid
    from thai import *  # noqa: F403

    LIME, TK, TD = 0xcfc8b8, 0xb09a80, 0x8e7a64
    scans, WD = sys.argv[sys.argv.index('--') + 1:][:2]
    SCAN = json.load(open(scans))
    os.makedirs(WD, exist_ok=True)

    class B(Builder):
        def add(self, mat, shape, *a, **k):
            """'gilt' keeps to the part of the photo where the gold leaf is still whole; '@tile' = a tile of the offerings atlas"""
            V, F, UV = shape
            if mat == 'gilt' and not k.get('uvkeep'):
                o = self.rng.random(2)
                UV = np.stack([.05 + .24 * pingpong(UV[..., 0] / .19 + o[0]), .08 + .36 * pingpong(UV[..., 1] / .29 + o[1])], -1)
                k.update(uvkeep=True, double=True)
            elif mat[0] == '@':
                m = k.pop('m', .10)  # metres one tile covers
                if not k.get('uvkeep'):
                    UV = pingpong(np.asarray(UV) / m + self.rng.random(2))
                UV = tile_uv(mat[1:], UV)
                mat = 'goods'
                k.update(uvkeep=True, double=True)
            return super().add(mat, (V, F, UV), *a, **k)

    def scan(name, h, tris, c=(1, 1, 1)):
        """A decimated scan: height h, foot at the origin"""
        q = SCAN[name][0]
        P, U, I = np.array(q['P']).reshape(-1, 3), np.array(q['U']).reshape(-1, 2), np.array(q['I']).reshape(-1, 3)
        tr = {'zebra_statue_lo': ((.0128987972, .0282000303), (15.4739599, 15.3424292)), 'statue_kneel': ((.00851539336, .00851547718), (15.7006769, 15.7311058)), 'statue_lady': ((.00102700002, 2.57492065e-05), (15.9857063, 15.6163788))}.get(name)
        U = U * tr[1] + tr[0] if tr else (U * 2048 - (512, 0)) / 512
        _, a, inv = np.unique(np.round(P * 1e5), axis=0, return_index=True, return_inverse=True)
        me = bpy.data.meshes.new(name)
        F = inv.ravel()[I]
        ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        F, I = F[ok], I[ok]
        me.from_pydata(P[a].tolist(), [], F.tolist())
        uv = me.uv_layers.new(name='u')
        uv.data.foreach_set('uv', U[I].ravel())
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        d = ob.modifiers.new('d', 'DECIMATE')
        d.ratio = min(1, tris / len(F))
        e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        V, F = mesh_arrays(e)
        lp = np.empty(len(e.loop_triangles) * 3, int)
        e.loop_triangles.foreach_get('loops', lp)
        uu = np.empty(len(e.loops) * 2)
        e.uv_layers[0].data.foreach_get('uv', uu)
        bpy.data.objects.remove(ob)
        V = (V - [0, V[:, 1].min(), 0]) * (h / np.ptp(V[:, 1]))
        return V, F, uu.reshape(-1, 2)[lp].reshape(-1, 3, 2)

    def algae(y0, k=.8):
        def f(P, C):
            n = noise(P * [9, 1.2, 9], 1.0, 3) + .6 * noise(P * [22, 2.5, 22], 1.0, 8)
            g = np.clip(n * 1.6 + .10, 0, 1) * k
            low = (1 - smooth(y0, y0 + .5, P[:, 1] + n * .1)) * .55
            return C * (1 - np.clip(g * .6 + low, 0, .85))[:, None] * np.stack([1 - g * .02, 1 - g * .02, 1 - g * .08], 1)
        return f

    box4 = lambda x, z: [(-x, -z), (x, -z), (x, z), (-x, z)]

    def leaves(b, poly, y, h, w, flare, p=(0, 0, 0), up=True):
        """กลีบบัว: a row of pointed lotus petals round a plan"""
        us, vs = np.linspace(-1, 1, 3), np.array([0, .55, 1.0])
        V, F, UV = surf(us, vs, lambda U, W: np.stack([U * w / 2 * np.interp(W, vs, [.88, .96, .02]), W * h * (1 if up else -1), flare * W ** 1.6 + (1 - U * U) * .20 * w * np.sin(np.clip(W * 1.1, 0, 1) * PI)], 1), lambda U, W: np.stack([U * w / 2, W * h], 1))
        if not up:
            F, UV = F[:, ::-1], UV[:, ::-1]
        P = np.asarray(poly, float)
        for i in range(len(P)):
            a, c = P[i], P[(i + 1) % len(P)]
            L = np.linalg.norm(c - a)
            if L < w * .6:
                continue
            k, d = max(1, int(round(L / w))), (c - a) / L
            nr = np.array([d[1], -d[0]])
            nr = -nr if np.dot(nr, a + c) < 0 else nr
            for q in range(k):
                m = a + (c - a) * (q + .5) / k
                b.add('gilt', (V, F, UV), (p[0] + m[0], p[1] + y, p[2] + m[1]), math.atan2(nr[0], nr[1]), (L / k / w * .97, 1, 1), vary=.14)

    def barge(b, f, y, z, dz, k, teeth):
        """ลำยอง: bargeboard, its flame teeth (ใบระกา) and the turned-up end (หางหงส์) sawn from one board"""
        s = np.linspace(.0, 1.0, 4 * teeth + 1)
        X, Y = f(s)
        d = np.stack([np.gradient(X), np.gradient(Y)], 1)
        d /= np.linalg.norm(d, axis=1)[:, None]
        nr = np.stack([-d[:, 1], d[:, 0]], 1)
        nr[nr[:, 1] < 0] *= -1
        C = np.stack([X, Y], 1)
        out = [C[i] - nr[i] * k * .13 for i in range(0, len(s), 2)]
        e, t, n = C[-1], d[-1], nr[-1]
        out += [e + t * k * a + n * k * c for a, c in ((.18, -.16), (.40, -.10), (.55, .08), (.58, .30), (.50, .52), (.62, .78), (.40, .60), (.36, .38), (.30, .22), (.16, .16), (.0, .12))]
        for i in range(teeth - 1, -1, -1):
            a = 4 * i
            out += [C[a + 3] + nr[a + 3] * k * .13, C[a + 2] + nr[a + 2] * k * .24, C[a + 1] + nr[a + 1] * k * .44 - d[a + 1] * k * .10, C[a + 1] + nr[a + 1] * k * .20 - d[a + 1] * k * .02, C[a] + nr[a] * k * .11]
        P = np.array(out)
        for sd in (1, -1):
            Q = P * [sd, 1]
            V, F, UV = plate((Q if sd > 0 else Q[::-1]).tolist(), .016 * (k / .1) ** .5)
            b.add('gilt', (V, F, UV), (0, y, z + dz * .006))
        ornament(b, CHOFA, k * 1.45, (0, y + f(0.)[1] - k * .10, z + dz * .008), (0, -PI / 2 if dz > 0 else PI / 2, 0), th=.10, n=20, res=0)

    def roof(b, w, h, L, y, zc, courses, teeth, k, front=True, back=True, tw=.040, col=0xb8765a, seed=0, sag=.17, lip=0x6a7a5a):
        f = section(w, h, sag)
        rt = lambda P, C: C * (.62 + .5 * smooth(-.25, .3, noise(P, 7, 5)))[:, None]
        for sd in (1, -1):
            tiles(b, f, .02, 1.0, zc - L / 2, zc + L / 2, sd, courses, tw, col, .007, p=(0, y, 0), seed=seed + int(L * 100), tint=rt)
            s = np.linspace(0, 1, 5)
            V, F, UV = surf(s, [zc - L / 2 + .003, zc + L / 2 - .003], lambda U, Z: np.stack([f(U)[0] * sd, f(U)[1] - .016, Z], 1))
            b.add('gilt', (V, F, UV), (0, y, 0), col=0x8a7a68)
            X, Y = f(1.)
            b.add('gilt', box(.007, .020, L, 0), (sd * (X - .003), y + Y - .024, zc), col=0xe8dcc8)
        for dz, on in ((1, front), (-1, back)):
            if on:
                barge(b, f, y, zc + dz * L / 2, dz, k, teeth)
        b.add('clay', sweep([(-.011, -.012), (.011, -.012), (.008, .006), (0, .011), (-.008, .006)], [(0, h + .004, zc - L / 2 + .004), (0, h + .004, zc + L / 2 - .004)]), (0, y, 0), col=0x9a6a52)
        return f

    def gable(b, w, h, y, z, dz, rich=True):
        """หน้าบัน: limewashed panel, gilt scroll work round a flame"""
        b.add('moss', plate([(-w, 0), (w, 0), (w * .47, h * .42), (0, h), (-w * .47, h * .42)], .010), (0, y, z), col=0xb8b0a0, tint=lambda P, C: C * .8)
        if rich:
            g = lambda *a, **k: ornament(b, *a, res=0, n=17, **k)
            g(FLAME, h * .60, (0, y + h * .05, z + dz * .008), None, th=.12)
            for sd in (-1, 1):
                g(HONG, w * .34, (sd * w * .42, y + h * .09, z + dz * .008), None, th=.14, mirror=sd < 0)
        b.add('gilt', box(w * 2.06, .016, .018, 0), (0, y - .012, z + dz * .002))

    # ------------------------------------------------------------------------------- what stands on the deck
    def lath(prof, n):
        return lathe(prof, n)

    def censer(b, p, r=.055, seed=1):
        """กระถางธูป: turned brass pot on three feet, ash, sticks at every stage of burning"""
        rg = np.random.default_rng(seed)
        with b.at(p):
            pr = [(0, .017), (.50, .015), (.78, .022), (.97, .040), (1.0, .058), (.93, .074), (.84, .082), (.90, .088), (1.04, .092), (1.05, .097), (.97, .099), (.90, .095), (.80, .080)]
            b.add('@brass', lath([(x * r, y) for x, y in pr], 14), col=0xd8c8a0, dirt=1.4)
            for i in range(3):
                a = i / 3 * 2 * PI + PI / 6
                c, s_ = math.sin(a), math.cos(a)
                b.add('@brass', tube(curve([(c * r * .62, .022, s_ * r * .62), (c * r * .86, .014, s_ * r * .86), (c * r * .80, 0, s_ * r * .80)], 3), [.009, .0085, .007, .0085], 5), col=0xc8b890)
            b.add('@ash', lath([(r * .86, .083), (r * .6, .089), (r * .25, .094), (0, .095)], 12), col=0xc8c2b6, m=.08, deform=lambda V: V + noise(V, 60, 2)[:, None] * [0, .006, 0])
            for i in range(15):
                a, q = rg.random() * 2 * PI, math.sqrt(rg.random()) * r * .66
                x, z = math.sin(a) * q, math.cos(a) * q
                burnt = rg.random() < .7
                L = rg.uniform(.05, .10) if burnt else rg.uniform(.16, .24)
                lx, lz = x * 1.6 + rg.normal(0, .012), z * 1.6 + rg.normal(0, .012)
                top = np.array([x + lx * L / .2, .092 + L, z + lz * L / .2])
                b.add('@plain', tube([(x, .086, z), top], .0011, 3, caps=False), col=0x9a2430, ao=.4, dirt=.2)
                if not burnt:
                    base = np.array([x, .086, z]) * .62 + top * .38
                    b.add('@plain', tube([base, top], .0021, 4), col=0x6e4c30, ao=.4, dirt=.2)

    def wax(b, p, h, col, seed):
        rg = np.random.default_rng(seed)
        r = .0085
        with b.at(p):
            b.add('@brass', lath([(0, .001), (.020, 0), (.024, .004), (.022, .0055), (.011, .004), (.0105, .012), (.0085, .012)], 12), col=0xc8b48a)
            V, F, UV = lath([(r * 1.5, .0045), (r * 1.12, .010), (r, h * .55), (r * 1.02, h * .93), (r * .84, h), (r * .30, h - .003), (0, h - .003)], 9)
            V[:, [0, 2]] *= (1 + .16 * noise(V * [1, .35, 1], 90, seed))[:, None]
            b.add('@plain', (V, F, UV), col=col)
            for i in range(2):  # what ran down
                a, y = rg.random() * 6.3, h * rg.uniform(.35, .7)
                b.add('@plain', tube([(math.sin(a) * r * .95, h - .004, math.cos(a) * r * .95), (math.sin(a) * r * 1.08, y + .012, math.cos(a) * r * 1.08), (math.sin(a) * r * 1.1, y, math.cos(a) * r * 1.1)], [.0016, .0022, .0030], 4), col=col)
            b.add('@plain', tube([(0, h - .004, 0), (.0004, h + .005, .0005), (.0014, h + .008, .001)], .0008, 3), col=0x1a1410, ao=0)

    def rice_bowl(b, p, r=.052, seed=2, col=0xe4ded0, grains=56, seg=17):
        """ข้าวสวย: a pressed, uneven heap in a small footed bowl; loose grains lie on it, two or three on the rim"""
        rg = np.random.default_rng(seed)
        prof = [(0, .004), (.40, .003), (.44, 0), (.50, .001), (.48, .010), (.62, .017), (.84, .034), (.96, .052), (1.02, .064), (1.0, .0665), (.965, .064), (.90, .050)]
        with b.at(p):
            b.add('@ceramic', lath([(x * r, y) for x, y in prof], seg), col=col, m=.16)
            # a faded blue line under the lip, as on every market bowl
            b.add('@ceramic', lath([(r * 1.004, .0575), (r * 1.022, .0612)], seg), col=0x4a5a86, m=.16)
            top = lambda x, z: .056 + .033 * np.clip(1 - (np.hypot(x + .004, z - .003) / (r * .99)) ** 2.3, 0, 1) + .0042 * noise(np.stack([x, x * 0, z], -1).reshape(-1, 3), 52, seed).reshape(np.shape(x)) + .0018 * noise(np.stack([x, x * 0, z], -1).reshape(-1, 3), 170, 4).reshape(np.shape(x))
            U, W = np.meshgrid(np.linspace(0, 2 * PI, 21), np.array([1.0, .93, .78, .55, .3, .0]))
            U, W = U.ravel(), W.ravel()
            x, z = np.sin(U) * W * r * .955, np.cos(U) * W * r * .955
            y = np.where(W > .99, .055, top(x, z))
            b.add('@rice', (np.stack([x, y, z], 1), _grid(20, 5), (np.stack([x, z], 1) / .092 + .5)[_grid(20, 5)]), col=0xfffaf0, uvkeep=True, ao=.6, dirt=0)
            # one cooked grain: plump, longer than wide, a little bent
            g = 4
            gv = [(0, 0, -1)] + [(math.cos(i / g * 2 * PI) * w, math.sin(i / g * 2 * PI) * w + .12 * (1 - zz * zz), zz) for zz, w in ((-.45, .92), (.5, .95)) for i in range(g)] + [(0, .02, 1)]
            gf = [(0, 1 + (i + 1) % g, 1 + i) for i in range(g)] + [q for i in range(g) for q in ((1 + i, 1 + (i + 1) % g, 5 + (i + 1) % g), (1 + i, 5 + (i + 1) % g, 5 + i))] + [(9, 5 + i, 5 + (i + 1) % g) for i in range(g)]
            gv, gf = np.array(gv), np.array(gf)
            for i in range(grains):
                a, q = rg.random() * 2 * PI, math.sqrt(rg.random()) * r * .93
                x, z = math.sin(a) * q, math.cos(a) * q
                on_rim = i < 3
                if on_rim:
                    x, z = math.sin(a) * r * 1.0, math.cos(a) * r * 1.0
                y = .0675 if on_rim else float(top(np.array([x]), np.array([z]))[0]) + .0005
                s = np.array([.00118, .00112, .0034]) * rg.uniform(.85, 1.15)
                slope = np.hypot(x, z) / r
                R = rot(0, rg.random() * 2 * PI, 0) @ rot(rg.normal(0, .35), 0, 0)
                tilt = look((0, 0, 0), (x * slope * 12, 1 - slope * .2, z * slope * 12) if not on_rim else (0, 1, 0)) if slope > .15 else np.eye(3)
                V = gv * s
                b.add('@rice', (V, gf, (rg.uniform(.1, .9, 2) + gv[:, [0, 2]] * [.012, .034])[gf]), (x, y, z), tilt @ R, col=0xfffaf0, uvkeep=True, vary=.05, ao=.35, dirt=0)

    def fruit(b, p, seed=3):
        rg = np.random.default_rng(seed)
        r = .068
        with b.at(p):
            b.add('@brass', lath([(0, .004), (r * .52, .003), (r * .56, 0), (r * .62, .002), (r * .84, .010), (r * .99, .021), (r, .023), (r * .96, .022), (r * .8, .0125), (r * .6, .0055), (0, .0055)], 18), col=0xc8c0b0)
            tan = scan('cg_tangerine', 1, 110)
            k = .043 / max(np.ptp(tan[0][:, 0]), np.ptp(tan[0][:, 2]))
            for i, (x, y, z) in enumerate([(-.026, .006, .012), (.024, .006, .017), (.002, .006, -.027), (.001, .036, .001)]):
                b.add('@orange', tan, (x, y, z), (rg.normal(0, .25), rg.random() * 6, rg.normal(0, .25)), k * rg.uniform(.94, 1.05), col=0xffe8d0, uvkeep=True, vary=.12)

    def petals_fallen(b, spots, col, seed=5):
        rg = np.random.default_rng(seed)
        for x, y, z in spots:
            V, F, UV = surf([-1, 0, 1], [0, .4, .8, 1], lambda U, W: np.stack([U * .0045 * np.interp(W, [0, .4, .8, 1], [.35, 1, .8, .1]), .0014 + .0035 * U * U + .002 * W, W * .017], 1), lambda U, W: np.stack([U * .5 + .5, W], 1))
            b.add('@petal', (V, F, UV), (x, y, z), rg.random() * 6.3, col=col, uvkeep=True, vary=.2)

    def figures(b, dk, spots):
        for name, tile, h, tris, p, yaw, col in spots:
            b.add('@' + tile, scan(name, h, tris), (p[0], dk + p[1], p[2]), yaw, col=col, uvkeep=True, dirt=1.2)

    # ------------------------------------------------------------------------------- ศาลพระภูมิ
    DK, HF = 1.50, 1.79  # terrace, floor of the house

    def phum():
        b = B(21)
        dirt = algae(0)
        # broken footing slab, two steps, moulded base
        b.add('moss', box(.62, .10, .62, .012, .11), (0, -.04, 0), (0, .04, 0), col=0xa8a090, deform=lambda V: V + noise(V, 5, 2)[:, None] * [.016, .010, .016], dirt=1.4, tint=dirt)
        mould(b, 'moss', redent(.225, .225, .04), sc(BASE, .15, .20), (0, .055, 0), col=LIME, seg=.12, tint=dirt)
        # the post: one, slim, tapered, chamfered corners; lime lost in patches
        c, w = .018, .058
        oct_ = np.array([(w, w - c), (w - c, w), (-(w - c), w), (-w, w - c), (-w, -(w - c)), (-(w - c), -w), (w - c, -w), (w, -(w - c))])
        ys = np.linspace(0, 1, 7)
        mould(b, 'moss', oct_, [(.004 - .008 * t, t * 1.04) for t in ys], (0, .25, 0), col=LIME, seg=.06, cap=False, tint=dirt, deform=lambda V: V + noise(V, 7, 1)[:, None] * [.003, 0, .003])
        for y, h in ((.25, .05), (1.185, .035)):
            mould(b, 'gilt', oct_, sc([(0, 0), (.02, .12), (.02, .45), (.010, .6), (.018, .8), (0, 1)], 1, h), (0, y, 0), seg=.3, cap=False)
        # lotus capital opening under the terrace
        q = redent(.060, .060, .012)
        mould(b, 'moss', q, [(0, 0), (.010, .012), (.012, .030), (.045, .060), (.110, .110), (.150, .150), (.150, .165)], (0, 1.27, 0), col=LIME, seg=.10, cap=False, tint=dirt)
        leaves(b, redent(.068, .068, .012), 1.278, .085, .046, .072)
        leaves(b, redent(.135, .135, .02), 1.345, .075, .062, .070)
        # terrace: cornice, slab, gilt lip
        R, Z = .455, .435
        mould(b, 'moss', redent(R, Z, .035), [(-.24, -.105), (-.20, -.090), (-.12, -.070), (-.10, -.055), (-.02, -.040), (0, -.030), (0, -.006), (-.006, 0)], (0, DK, 0), col=0xc8bfae, seg=.12, tint=algae(DK - .5, .7), deform=lambda V: V + noise(V, 6, 4)[:, None] * [.002, .002, .002])
        mould(b, 'gilt', redent(R, Z, .035), [(.001, -.030), (.006, -.027), (.006, -.014), (.001, -.010)], (0, DK, 0), seg=.2, cap=False)
        # low rail, open in front of the censer
        rail = lambda a, c, n: (b.add('moss', sweep([(-.013, 0), (.013, 0), (.015, .008), (.009, .016), (-.009, .016), (-.015, .008)], [(a[0], DK + .074, a[1]), (c[0], DK + .074, c[1])], caps=False), col=LIME, tint=algae(DK - .2, .6)),
                               [b.add('moss', lathe([(.0125, 0), (.0068, .012), (.0125, .036), (.0062, .056), (.0115, .076)], 5), (a[0] + (c[0] - a[0]) * i / n, DK - .001, a[1] + (c[1] - a[1]) * i / n), col=LIME, vary=.1, tint=algae(DK - .2, .5)) for i in range(1, n)])
        rx, rz, g = R - .035, Z - .035, .185
        for a, c, n in (((-rx, -rz), (-rx, rz), 6), ((rx, -rz), (rx, rz), 6), ((-rx, -rz), (rx, -rz), 6), ((-rx, rz), (-g, rz), 3), ((g, rz), (rx, rz), 3)):
            rail(a, c, n)
        for x, z in ((-rx, -rz), (rx, -rz), (-rx, rz), (rx, rz), (-g, rz), (g, rz)):
            b.add('moss', box(.034, .094, .034, 0), (x, DK - .001, z), col=LIME, tint=algae(DK - .2, .6))
            b.add('gilt', lathe([(.020, 0), (.022, .006), (.0115, .013), (.019, .026), (.0185, .038), (.010, .052), (0, .068)], 7), (x, DK + .093, z))
        # ---- the hall: two moulded bases, walls, a doorway with the golden figure
        bz = -.125
        with b.at((0, 0, bz)):
            P1, P2 = redent(.225, .225, .03), redent(.190, .190, .025)
            mould(b, 'moss', P1, sc(BASE, .09, .155), (0, DK - .004, 0), col=LIME, seg=.16, tint=algae(DK - .1))
            mould(b, 'gilt', P1, [(.006, .078), (.012, .082), (.012, .092), (.006, .096)], (0, DK - .004, 0), seg=.2, cap=False)
            leaves(b, redent(.200, .200, .025), DK + .150, .050, .038, .020)
            mould(b, 'moss', P2, sc(BASE, .06, .140), (0, HF - .140, 0), col=LIME, seg=.16, tint=algae(DK))
            wx, h = .160, .250
            wall = lambda sx, sz, x, z, y=0, hh=h: b.add('moss', box(sx, hh, sz, 0, .09), (x, HF + y - .002, z), col=0xd8ccb0, tint=algae(HF - .25, .7))
            wall(.012, wx * 2, -wx, 0), wall(.012, wx * 2, wx, 0), wall(wx * 2, .012, 0, -wx)
            for sd in (-1, 1):
                wall(.088, .012, sd * (wx - .046), wx)
            wall(.150, .012, 0, wx, .190, .060)
            b.add('moss', box(wx * 2 - .01, .006, wx * 2 - .01, 0), (0, HF, 0), col=0x4a3a30)
            for sx in (-1, 1):
                for sz in (-1, 1):
                    mould(b, 'gilt', box4(.020, .020), [(.006, 0), (.006, .016), (0, .024), (0, h - .045), (.010, h - .018), (.010, h)], (sx * (wx + .002), HF, sz * (wx + .002)), seg=.3, cap=False)
                # window: dark, two bars, pointed frame
                b.add('@plain', box(.004, .100, .056, 0), (sx * (wx + .0065), HF + .085, 0), col=0x0c0a08)
                for i in (-1, 1):
                    b.add('gilt', box(.004, .100, .005, 0), (sx * (wx + .009), HF + .085, i * .010))
                    b.add('gilt', box(.008, .118, .010, 0), (sx * (wx + .010), HF + .076, i * .033))
                ornament(b, FLAME, .058, (sx * (wx + .010), HF + .190, 0), (0, sx * PI / 2, 0), th=.12, n=17, res=0)
                b.add('gilt', box(.011, .010, .084, 0), (sx * (wx + .010), HF + .072, 0))
                # doorway posts
                mould(b, 'gilt', box4(.010, .009), [(.004, 0), (.004, .014), (0, .020), (0, .172), (.006, .186), (.006, .196)], (sx * .071, HF, wx + .010), seg=.3, cap=False)
            ornament(b, FLAME, .100, (0, HF + .190, wx + .012), None, th=.10, n=30, res=0)
            mould(b, 'gilt', redent(wx + .010, wx + .010, .010), sc(CORN, .11, .040), (0, HF + h - .012, 0), seg=.2)
            b.add('@lady', scan('statue_lady', .165, 430), (0, HF + .012, .055), 0, col=0xffc868, uvkeep=True)
            b.add('gilt', lathe([(.036, 0), (.036, .006), (.028, .010), (.030, .014)], 10), (0, HF, .055))
            # ---- roof: lean-to at the sides, two telescoped steep tiers, a porch gable in front
            ry = HF + h + .012
            for sd in (1, -1):
                f2 = section(.105, .062, .10)
                rt = lambda P, C: C * (.62 + .5 * smooth(-.25, .3, noise(P, 7, 5)))[:, None]
                tiles(b, lambda s: (f2(s)[0] + .172, f2(s)[1]), 0, 1, -.205, .205, sd, 3, .041, 0x9a7a58, .006, p=(0, ry - .034, 0), seed=3 + sd, tint=rt)
                b.add('gilt', box(.007, .018, .412, 0), (sd * .275, ry - .056, 0))
                V, F, UV = surf([.150, .275], [-.203, .203], lambda U, Zz: np.stack([U * sd, np.interp(U, [.150, .275], [.014, -.050]), Zz], 1))
                b.add('gilt', (V, F, UV), (0, ry - .010, 0), col=0x8a7a68)
            roof(b, .232, .300, .440, ry, 0, 7, 5, .110)
            gable(b, .176, .222, ry + .004, .208, 1), gable(b, .176, .222, ry + .004, -.208, -1, False)
            roof(b, .186, .262, .300, ry + .115, 0, 6, 4, .100, seed=4)
            gable(b, .140, .190, ry + .120, .140, 1, False), gable(b, .140, .190, ry + .120, -.140, -1, False)
            pz, py = .222, ry - .058
            for sx in (-1, 1):
                mould(b, 'gilt', box4(.0095, .0095), [(.005, 0), (.005, .012), (0, .018), (0, .150), (.006, .170), (.006, .190)], (sx * .098, HF, .190), seg=.3, cap=False)
            roof(b, .140, .185, .110, py, pz - .015, 5, 4, .080, back=False, tw=.037, seed=9)
            gable(b, .104, .135, py + .004, pz + .024, 1)
        # ---- offerings
        censer(b, (0, DK, .345))
        wax(b, (-.115, DK, .372), .085, 0xd8ccac, 1), wax(b, (.115, DK, .372), .100, 0xd8ccac, 2)
        rice_bowl(b, (.225, DK, .225))
        fruit(b, (.335, DK, .085))
        figures(b, DK, [('statue_kneel', 'kneel', .125, 470, (-.330, 0, .115), .5, 0xffffff), ('statue_lady', 'lady', .150, 430, (-.345, 0, -.070), .9, 0xd8c8a8),
                        ('zebra_statue_lo', 'zebra', .125, 360, (.350, 0, -.115), -.35, 0xe8e0d0), ('zebra_statue_lo', 'zebra', .105, 300, (.352, 0, -.300), -.10, 0xd8cfc0)])
        petals_fallen(b, [(-.05, DK, .28), (.06, DK, .27), (-.22, DK, .36), (.16, DK, .31), (.30, DK, .33), (-.29, DK, .24)], 0xf0c050)
        return b.finish(near=.05, far=.45, rays=20, ground=-.02)

    # ------------------------------------------------------------------------------- ศาลตายาย
    DY = 1.00

    def yai():
        b = B(33)
        big = lambda a, c, w, h, col=TD, **k: b.beam(a, c, w, h, 'wood', col, r=.004, warp=.003, vary=.12, **k)

        def bar(a, c, w, h, col=TD, up=(0, 1, 0)):
            a, c = np.asarray(a, float), np.asarray(c, float)
            L = np.linalg.norm(c - a)
            d = (c - a) / L
            u = np.asarray(up, float)
            u = np.array([0, 0, 1.0]) if abs(np.dot(u, d)) > .98 else u
            x = np.cross(d, u)
            x /= np.linalg.norm(x)
            b.add('wood', box(w, L, h, 0, (w, .5, h)), a, np.stack([x, d, np.cross(x, d)], 1), col=col, vary=.16)
        rot_foot = lambda P, C: C * (.45 + .55 * smooth(0, .35, P[:, 1] + noise(P, 9, 2) * .12))[:, None] * np.where(P[:, 1:2] < .25, [[.92, 1.0, .86]], [[1, 1, 1]])
        for sx in (-1, 1):
            for sz in (-1, 1):  # four thin legs, a little splayed, standing on a flat stone each
                big((sx * .325, -.03, sz * .275), (sx * .295, DY - .045, sz * .245), .042, .042, tint=rot_foot)
                b.add('moss', box(.13, .05, .12, .012, .07), (sx * .325, -.03, sz * .275), (0, b.u(-1, 1), 0), col=0x9a9284, deform=lambda V: V + noise(V, 14, 3 + sx + sz)[:, None] * [.010, .006, .010])
            big((sx * .317, .30, -.31), (sx * .317, .30, .31), .018, .030)
            big((sx * .295, DY - .060, -.35), (sx * .295, DY - .060, .37), .034, .042)
        big((-.35, .335, -.268), (.35, .335, -.268), .018, .030)
        for z in (-.25, .25):
            big((-.42, DY - .030, z), (.42, DY - .030, z), .030, .034)
        for i in range(6):
            z = -.300 + i * .126
            big((-.415 + b.u(-.012, .012), DY - .009, z), (.415 + b.u(-.012, .012), DY - .009, z + b.u(-.003, .003)), .119, .018, TK, sag=.003)
        # low rail
        for x, z in ((-.40, -.34), (.40, -.34), (-.40, .375), (.40, .375), (-.17, .375), (.17, .375)):
            bar((x, DY, z), (x, DY + .085, z), .018, .018, up=(0, 0, 1))
        for a, c in (((-.40, -.35), (-.40, .385)), ((.40, -.35), (.40, .385)), ((-.41, -.34), (.41, -.34)), ((-.41, .375), (-.16, .375)), ((.16, .375), (.41, .375))):
            bar((a[0], DY + .080, a[1]), (c[0], DY + .080, c[1]), .017, .013, TK)
            bar((a[0], DY + .042, a[1]), (c[0], DY + .042, c[1]), .011, .010, TD)
        # ladder for the old couple
        for sx in (-1, 1):
            big((sx * .070, 0, .580), (sx * .058, DY + .02, .400), .018, .026)
        for i in range(6):
            t = (i + .7) / 6.6
            bar((-.080, t * DY, .580 - .18 * t), (.080, t * DY + b.u(-.005, .005), .580 - .18 * t), .014, .016, TK)
        # ---- the house (เรือนไทย): posts leaning in, ฝาปะกน walls, steep roof with curved bargeboards
        w, d, h, rh, lean = .40, .30, .235, .285, .020
        with b.at((0, DY, -.115), .02):
            for sx in (-1, 1):
                for sz in (-1, 1):
                    bar((sx * w / 2, 0, sz * d / 2), (sx * (w / 2 - lean), h + .01, sz * (d / 2 - .008)), .020, .020, up=(0, 0, 1))
            big((0, .012, -d / 2 - .02), (0, .012, d / 2 + .06), w + .05, .016, TK)

            def panel(W, H, p, r, nx, door=False):
                with b.at(p, r):
                    V, F, UV = surf([-W / 2, 0, W / 2] if not door else [-W / 2, -.048], [0, H], lambda U, Y: np.stack([U, Y, U * 0 - .003], 1))
                    b.add('wood', (V, F, UV), col=TK)
                    if door:
                        V, F, UV = surf([.048, W / 2], [0, H], lambda U, Y: np.stack([U, Y, U * 0 - .003], 1))
                        b.add('wood', (V, F, UV), col=TK)
                        V, F, UV = surf([-.048, .048], [H * .76, H], lambda U, Y: np.stack([U, Y, U * 0 - .003], 1))
                        b.add('wood', (V, F, UV), col=TK)
                    for i in range(nx + 1):
                        x = -W / 2 + W * i / nx
                        if not (door and abs(x) < .04):
                            bar((x, 0, .002), (x, H, .002), .009, .012, TD, up=(0, 0, 1))
                    for j, y in enumerate((.007, H * .38, H * .76, H - .006)):
                        if door and j < 2:
                            bar((-W / 2, y, .002), (-.05, y, .002), .009, .010, TD), bar((.05, y, .002), (W / 2, y, .002), .009, .010, TD)
                        else:
                            bar((-W / 2, y, .002), (W / 2, y, .002), .009, .010, TD)
            a = math.atan2(lean, h)
            with b.at((0, .020, 0)):
                H = h - .020
                panel(w - .024, H, (0, 0, d / 2 - .006), (-a * .3, 0, 0), 6, True)
                panel(w - .024, H, (0, 0, -d / 2 + .006), (a * .3, PI, 0), 5)
                for sd in (-1, 1):
                    panel(d - .02, H, (sd * (w / 2 - .006), 0, 0), rot(0, sd * PI / 2, 0) @ rot(-a, 0, 0), 4)
                for sx in (-1, 1):  # door leaves folded back
                    bar((sx * .072, .004, d / 2 + .006), (sx * .072, H * .74, d / 2 + .006), .046, .005, 0xa08a70, up=(0, 0, 1))
                b.add('@plain', box(.092, H * .75, .003, 0), (0, .002, d / 2 - .07), col=0x080706)
            f, L, y = section(w / 2 + .070, rh, .20), d + .150, h - .035
            for sd in (1, -1):
                tiles(b, f, .01, 1, -L / 2, L / 2, sd, 8, .042, 0xa08a78, .007, 'clay', (0, y, 0), 1.6, lambda P, C: C * (.5 + .45 * smooth(-.3, .3, noise(P, 6, 5)))[:, None], 7)
                V, F, UV = surf(np.linspace(0, 1, 5), [-L / 2 + .003, L / 2 - .003], lambda U, Zz: np.stack([f(U)[0] * sd, f(U)[1] - .014, Zz], 1))
                b.add('wood', (V, F[:, ::-sd] if sd < 0 else F, UV[:, ::-sd] if sd < 0 else UV), (0, y, 0), col=TD)
                b.add('wood', (V + [0, -.001, 0], F if sd < 0 else F[:, ::-1], UV if sd < 0 else UV[:, ::-1]), (0, y, 0), col=TD)
                s = np.linspace(0, 1.03, 11)
                X, Y = f(s)
                Y = Y + .014 + .06 * smooth(.80, 1.03, s) * rh / .2
                for dz in (1, -1):  # ปั้นลม, its foot turned up
                    pts = np.stack([X * sd, Y, np.full(11, dz * (L / 2 + .004))], 1)
                    b.add('wood', sweep([(-.006, -.028), (.006, -.028), (.006, .012), (-.006, .012)], pts, up=(0, 1, 0), scale=lambda t: 1.12 - .35 * t), (0, y, 0), col=TK)
            for dz in (1, -1):
                bar((0, y + rh * .72, dz * (L / 2 + .005)), (0, y + rh + .062, dz * (L / 2 + .005)), .011, .018, up=(0, 0, 1))
                gw = w / 2 + .02
                b.add('wood', plate([(-gw, 0), (gw, 0), (gw * .48, rh * .40), (0, rh * .86), (-gw * .48, rh * .40)], .006), (0, y + .012, dz * (d / 2 + .020)), col=TD)
                for q in (-.72, -.36, 0, .36, .72):
                    bar((q * gw * .18, y + .016, dz * (d / 2 + .026)), (q * gw * .80, y + .012 + rh * .84 * (1 - abs(q) * .86), dz * (d / 2 + .026)), .007, .005, TK, up=(0, 0, 1))
            bar((0, y + rh + .006, -L / 2), (0, y + rh + .006, L / 2), .022, .013, TD)
        # ---- offerings
        censer(b, (0, DY, .300), .052, 4)
        wax(b, (-.110, DY, .325), .075, 0xd8b868, 3), wax(b, (.110, DY, .325), .060, 0xd8b868, 4)
        rice_bowl(b, (.215, DY, .235), .050, 6)
        fruit(b, (.310, DY, .110), 8)
        figures(b, DY, [('statue_kneel', 'kneel', .140, 470, (-.095, 0, .150), .12, 0xffffff), ('statue_kneel', 'kneel', .130, 470, (.095, 0, .148), -.14, 0xf0dcc0),
                        ('zebra_statue_lo', 'zebra', .120, 360, (-.320, 0, .060), .45, 0xe0d8c8), ('zebra_statue_lo', 'zebra', .105, 300, (-.325, 0, -.130), .15, 0xd8cfc0)])
        petals_fallen(b, [(-.05, DY, .24), (.16, DY, .31), (-.17, DY, .33), (.05, DY, .355), (.28, DY, .30)], 0xf0c050)
        return b.finish(near=.05, far=.5, rays=20, ground=-.02)

    # ------------------------------------------------------------------------------- from fifteen metres on: one mesh, vertex colours only
    MEAN = {'moss': (.290, .276, .246), 'clay': (.164, .073, .039), 'wood': (.165, .113, .075), 'gilt': (.34, .17, .035)}

    def far(kind):
        b = Builder(5)
        def add(m, shape, p=(0, 0, 0), r=None, col=0xffffff, k=1.0, **kw):
            b.add('far', shape, p, r, col=srgb(col) * MEAN[m] * k if m else srgb(col), uvkeep=True, **kw)
        sq = lambda x, z: np.array([(x, z), (-x, z), (-x, -z), (x, -z)])

        def prism(m, x, z, prof, p, col, k=1.0, cap=True):
            q = []
            class C:
                def add(self, mat, shape, p=(0, 0, 0), r=None, col=0, deform=None, **kw):
                    q.append(shape)
            mould(C(), m, sq(x, z), prof, seg=9, cap=cap)
            add(m, q[0], p, None, col, k)

        def rf(m, w, h, L, y, z, col, trim=None, sag=.17):
            f = section(w, h, sag)
            for sd in (1, -1):
                s = np.linspace(0, 1, 4)
                V, F, UV = surf(s, [z - L / 2, z + L / 2], lambda U, Zz: np.stack([f(U)[0] * sd, f(U)[1], Zz], 1))
                F = F if sd < 0 else F[:, ::-1]
                add(m, (V, F, UV), (0, y, 0), None, col, .8)
                add(m, (V - [0, .02, 0], F[:, ::-1], UV), (0, y, 0), None, col, .35)
                if trim:
                    X, Y = f(np.array([0, .33, .66, 1.0]))
                    for dz in (1, -1):
                        o = np.concatenate([np.stack([X * sd, Y + .030], 1), [[X[-1] * sd * 1.12, Y[-1] + .075]], np.stack([X * sd, Y - .014], 1)[::-1]])
                        add(trim[0], plate((o if sd < 0 else o[::-1]).tolist(), .012), (0, y, z + dz * L / 2), None, trim[1])
        if kind == 'phum':
            L_ = LIME
            prism('moss', .31, .31, [(0, 0), (0, .06), (-.02, .06), (-.05, .14), (-.08, .20), (-.05, .25)], (0, 0, 0), 0xa8a090, .7)
            prism('moss', .052, .052, [(.006, 0), (0, 1.05)], (0, .24, 0), L_, .8, False)
            prism('gilt', .062, .062, [(0, 0), (.02, .02), (.10, .10), (.14, .13)], (0, 1.27, 0), 0xffffff, .75, False)
            prism('moss', .455, .435, [(-.24, -.10), (-.02, -.035), (0, -.03), (0, 0)], (0, DK, 0), L_, .8)
            for x, z, sx, sz in ((-.42, 0, .02, .80), (.42, 0, .02, .80), (0, -.40, .84, .02), (-.30, .40, .24, .02), (.30, .40, .24, .02)):
                add('moss', box(sx, .018, sz, 0), (x, DK + .072, z), None, L_, .8)
                n = 5 if max(sx, sz) > .5 else 2
                for i in range(n):
                    t = (i + .5) / n - .5
                    add('moss', box(.018, .075, .018, 0, faces='xXzZ'), (x + (t * sx if sx > sz else 0), DK, z + (t * sz if sz > sx else 0)), None, L_, .7)
            prism('moss', .225, .225, [(.03, 0), (.02, .06), (0, .09), (.01, .15), (-.03, .16), (-.03, .22), (-.04, .29)], (0, DK, -.125), L_, .75)
            prism('moss', .160, .160, [(0, 0), (0, .25)], (0, HF, -.125), 0xd8ccb0, .75)
            add('moss', box(.13, .19, .006, 0), (0, HF, .038), None, 0x141008)
            add('gilt', box(.040, .150, .010, 0), (0, HF, .042))
            for sx in (-1, 1):
                add('gilt', box(.026, .25, .026, 0, faces='xXzZ'), (sx * .160, HF, .036)), add('gilt', box(.018, .19, .018, 0, faces='xXzZ'), (sx * .098, HF, .064))
            ry = HF + .262
            for sd in (1, -1):
                add('clay', surf([.165, .275], [-.33, .08], lambda U, Z: np.stack([U * sd, np.interp(U, [.165, .275], [.028, -.034]), Z], 1) if sd < 0 else np.stack([U * sd, np.interp(U, [.165, .275], [.028, -.034]), -.25 - Z], 1)), (0, ry - .034, 0), None, 0x9a7a58, .8)
            rf('clay', .232, .300, .440, ry, -.125, 0xb8765a, ('gilt', 0xffffff)), rf('clay', .186, .262, .300, ry + .115, -.125, 0xb8765a, ('gilt', 0xffffff)), rf('clay', .140, .185, .110, ry - .058, .082, 0xb8765a, ('gilt', 0xffffff))
            for w, h, y, z in ((.176, .222, ry, .083), (.140, .190, ry + .118, .015), (.104, .135, ry - .055, .123)):
                add('gilt', plate([(-w, 0), (w, 0), (0, h)], .01), (0, y, z), None, 0xffffff, .7), add('moss', plate([(-w, 0), (w, 0), (0, h)], .01), (0, y, -.25 - z if z < .1 else -.2), None, 0xb8b0a0, .6)
            for y, z in ((ry + .27, .10), (ry + .27, -.35), (ry + .355, .03), (ry + .355, -.28)):
                add('gilt', box(.012, .13, .022, 0), (0, y, z))
            dk, pot, red = DK, .345, ((.17, .30), (.40, .33))
        else:
            for sx in (-1, 1):
                for sz in (-1, 1):
                    a, c = np.array((sx * .325, -.03, sz * .275)), np.array((sx * .295, DY - .04, sz * .245))
                    add('wood', box(.042, float(np.linalg.norm(c - a)), .042, 0, faces='xXzZ'), a, look(a, c), TD, .8)
                add('wood', box(.026, .034, .62, 0), (sx * .317, .285, 0), None, TD, .8)
                add('wood', box(.024, .022, .74, 0), (sx * .40, DY + .070, .02), None, TK, .8)
                add('wood', box(.24, .022, .022, 0), (sx * .285, DY + .070, .375), None, TK, .8)
                add('wood', box(.020, 1.03, .026, 0), (sx * .065, 0, .580), (-.176, 0, 0), TD, .8)
            for i in range(6):
                add('wood', box(.15, .016, .016, 0), (0, (i + .7) / 6.6 * DY, .580 - .18 * (i + .7) / 6.6), None, TK, .8)
            add('wood', box(.83, .060, .74, 0), (0, DY - .060, .015), None, TK, .7)
            prism('wood', .200, .150, [(0, 0), (-.018, .24)], (0, DY, -.115), TK, .7)
            add('wood', box(.094, .16, .006, 0), (0, DY + .02, .036), None, 0x100c08)
            y = DY + .200
            rf('clay', .270, .285, .450, y, -.115, 0xa08a78, ('wood', TK), .20)
            for dz in (1, -1):
                add('wood', plate([(-.21, 0), (.21, 0), (0, .25)], .01), (0, y, -.115 + dz * .17), None, TD, .7)
            dk, pot, red = DY, .300, ((-.17, .30), (.38, .30))
        add(None, lathe([(.03, 0), (.055, .04), (.05, .10), (0, .095)], 6), (0, dk, pot), None, 0x6a5630)
        add(None, tube([(0, .09, 0), (.004, .28, 0)], .012, 4), (0, dk, pot), None, 0x5a2a28)
        add(None, lathe([(.025, 0), (.053, .06), (.02, .09), (0, .092)], 6), (.22, dk, .23), None, 0xc8c2b4)
        for x, z in red:
            add(None, lathe([(.026, 0), (.027, .15), (.011, .19), (.011, .24)], 6), (x, dk, z), None, 0x5a0a10)
        for sx in (-1, 1):
            add(None, box(.05, .12, .06, 0), (sx * .33, dk, .0), None, 0x7a7468)
        # the three-coloured cloth round the post / rail, the garland on its corner
        if kind == 'phum':
            for i, c in enumerate((0xb8486a, 0xb89a3a, 0x2f7a50)):
                add(None, lathe([(.076, 0), (.080, .035), (.076, .070)], 8), (0, 1.02 + i * .062, 0), None, c, .8)
                add(None, box(.045, .30 + i * .03, .008, 0), ((i - 1) * .035, .78 - i * .03, .085), (0, 0, (i - 1) * .08), c)
        add(None, tube(curve([(.0, .01, 0), (.03, -.07, .012), (.0, -.16, .015), (-.03, -.07, .012), (.0, .01, 0)], 10), .013, 5), (.42 if kind == 'phum' else .40, dk + .09, .40), None, 0xc8c0a8)
        return b.finish(near=.06, far=.5, rays=20, ground=-.02)

    out = {'phum|near': phum()['main'], 'yai|near': yai()['main'], 'phum|far': far('phum')['main'], 'yai|far': far('yai')['main']}
    b = B(3)  # pieces the game places itself: a bowl of rice on its own
    rice_bowl(b, (0, 0, 0), .055, 2, grains=330, seg=30)
    out['rice|near'] = b.finish(near=.03, far=.2, rays=20)['main']
    pickle.dump(out, open(f'{WD}/shrines.pkl', 'wb'))
    sys.exit(0)

# ----------------------------------------------------------------------------------- 2) atlas and GLB (system python)
import io  # noqa: E402
import pickle  # noqa: E402
import struct  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402

wd, pic, dst = sys.argv[1:4]
col, nor, orm = np.full((SH, S, 3), .5, np.float32), np.zeros((SH, S, 3), np.float32), np.zeros((SH, S, 3), np.float32)
nor[:] = (.5, .5, 1)
orm[:] = (1, .7, 0)
lum = lambda a: a @ np.array([.3, .59, .11], np.float32)


def img(name, n, box=None):
    p = Image.open(f'{pic}/{name}').convert('RGB')
    return np.asarray((p.crop(box) if box else p).resize((n, n), Image.LANCZOS), np.float32) / 255


def blur(a, r):
    return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def bump(h, k, r=.8):
    f = blur(h, r)
    n = np.stack([-np.gradient(f, axis=1) * k, np.gradient(f, axis=0) * k, np.ones_like(f)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def lay(t, c=None, n=None, rough=.7, metal=0.):
    x, y, s = T[t]
    q = np.s_[y:y + s, x:x + s]
    if c is not None:
        col[q] = np.clip(c, 0, 1)
    if n is not None:
        nor[q] = n
    orm[q] = np.stack(np.broadcast_arrays(np.float32(1), np.asarray(rough, np.float32), np.asarray(metal, np.float32)) if np.ndim(rough) == 0 and np.ndim(metal) == 0 else [np.ones((s, s)), np.broadcast_to(rough, (s, s)), np.broadcast_to(metal, (s, s))], -1)


# cooked rice at its real size (a grain of 8 mm), the shade between the grains deepened
full = lambda f: np.tile(img(f, 1024), (2, 2, 1))[:1280, :1280].reshape(1280, 1280, 3)
half = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS), np.float32) / 255
c = half(full('rice_col.png'))
lit = blur(c.mean(-1), 1.5)
gap = np.clip((lit - blur(lit, 14)) * 5 + .86, .5, 1.08)[..., None]
lay('rice', (.80 + (c - c.mean((0, 1))) * 1.3) * gap * [1.0, .985, .955], np.clip(.5 + (half(full('rice_nor.png')) - [.5, .5, 1]) * [1.5, 1.5, 1] + [0, 0, .5], 0, 1), .5)
lay('zebra', .10 + .80 * img('zebra_statue_col.png', 256) ** .9 * [1, .97, .90], None, .5)
k = img('statue_kneel_col.png', 256)
g = lum(k)
lay('kneel', np.clip(.20 + g * 1.9, 0, .92)[..., None] * [1, .90, .74], img('statue_kneel_nor.png', 256), .62)
lay('lady', np.clip(img('statue_lady_col.png', 256) * [1, .97, .90], 0, .92), img('statue_lady_nor.png', 256), .44, .35)
w = img('silk.png', 256, (0, 0, 300, 300))
w = w / w.mean((0, 1)) * .80
lay('weave', w, np.clip(.5 + (img('silk_nor.png', 256, (0, 0, 300, 300)) - [.5, .5, 1]) * [1.6, 1.6, 1] + [0, 0, .5], 0, 1), .56)
b_ = (30, 110, 330, 410)  # where the leaf is whole
lay('brass', img('m_gilt_col.png', 256, b_) * [.80, .84, .95], img('m_gilt_nor.png', 256, b_), np.clip(img('m_gilt_rgh.png', 256, tuple(v // 2 for v in b_))[..., 1] * .9, .28, 1), np.clip(img('m_gilt_rgh.png', 256, tuple(v // 2 for v in b_))[..., 2], 0, .8))
# one scanned petal, straightened, its own colour taken out: the vertices give the flower's
p = Image.open(f'{pic}/petal.jpg').convert('RGB').rotate(-6, Image.BICUBIC, expand=False)
p = np.asarray(p.crop((78, 50, 190, 82)).rotate(90, expand=True).resize((256, 256), Image.LANCZOS), np.float32) / 255
h = p[..., 1] / np.maximum(blur(p[..., 1], 40), .05)
lay('petal', np.repeat(np.clip(.84 + (h - 1) * .9, 0, 1)[..., None], 3, -1), bump(np.clip(h - .5, 0, 1), 3), .52)
c = img('ceramic.png', 256)
c = c / c.mean((0, 1)) * .84
lay('ceramic', c, None, .20)
lay('orange', img('goods_col.png', 128, (512, 0, 1024, 512)), img('goods_nor.png', 128, (512, 0, 1024, 512)), .45)
a = img('ash.png', 128)
lay('ash', a / a.mean() * .62, bump(lum(a), 4), .95)
lay('plain', np.full((128, 128, 3), .92, np.float32), None, .55)

J = dict(asset=dict(version='2.0', generator='shrines.py'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], buffers=[], images=[], textures=[], extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'])
blob = bytearray()


def view(b, **k):
    while len(blob) % 4:
        blob.append(0)
    J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **k))
    blob.extend(b)
    return len(J['bufferViews']) - 1


def acc(a, comp, typ, target, **k):
    J['accessors'].append(dict(bufferView=view(a.tobytes(), target=target), componentType=comp, count=a.size if typ == 'SCALAR' else len(a), type=typ, **k))
    return len(J['accessors']) - 1


for name, a, q in (('col', col, 86), ('nor', nor, 88), ('orm', orm, 80)):
    f = io.BytesIO()
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    im.save(f'{wd}/shrines_{name}.png')
    (im if name != 'orm' else im.resize((S // 2, SH // 2), Image.LANCZOS)).save(f, 'WEBP', quality=q, method=6)
    J['images'].append(dict(name='shrines_' + name, bufferView=view(f.getvalue()), mimeType='image/webp'))
    J['textures'].append(dict(extensions=dict(EXT_texture_webp=dict(source=len(J['images']) - 1))))
    print(name, len(f.getvalue()))
mats = {}
for node, ms in pickle.load(open(f'{wd}/shrines.pkl', 'rb')).items():
    prims = []
    for m, x in ms.items():
        key = m + ('|2' if x['double'] else '')
        if key not in mats:
            mats[key] = len(J['materials'])
            J['materials'].append(dict(name=key, doubleSided=bool(x['double']), pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), **(dict(metallicRoughnessTexture=dict(index=2)) if m == 'goods' else {})), **(dict(normalTexture=dict(index=1)) if m == 'goods' else {})))
        C = np.concatenate([x['C'], np.ones((len(x['C']), 1))], 1)
        prims.append(dict(material=mats[key], indices=acc(x['I'].astype(np.uint32), 5125, 'SCALAR', 34963), attributes=dict(
            POSITION=acc(x['P'].astype(np.float32), 5126, 'VEC3', 34962, min=x['P'].min(0).tolist(), max=x['P'].max(0).tolist()), NORMAL=acc(x['N'].astype(np.float32), 5126, 'VEC3', 34962),
            TEXCOORD_0=acc(x['UV'].astype(np.float32), 5126, 'VEC2', 34962), COLOR_0=acc((np.clip(C, 0, 1) * 65535 + .5).astype(np.uint16), 5123, 'VEC4', 34962, normalized=True))))
    print(node, {m: len(x['I']) for m, x in ms.items()}, sum(len(x['I']) for x in ms.values()))
    J['meshes'].append(dict(name=node, primitives=prims))
    J['nodes'].append(dict(name=node, mesh=len(J['meshes']) - 1))
    J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
while len(blob) % 4:
    blob.append(0)
J['buffers'] = [dict(byteLength=len(blob))]
js = json.dumps(J, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
with open(dst, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
