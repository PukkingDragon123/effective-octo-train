"""The player's own eyelids seen from inside: modelled lid margins with rows of lashes -> public/assets/ui/eyelids.webp
(upper half: upper lid with its rim at 34 % of that half; lower half: lower lid, rim at 71 %; RGBA).
  blender -b --factory-startup -P tools/blender/eyelids.py -- <workdir>  then  python3 tools/blender/eyelids.py <workdir> <out.webp>"""
import math
import random
import sys

W, H = 1536, 480
if 'bpy' in sys.modules or sys.argv[0].endswith(('blender', 'blender.exe')):
    import bpy
    wd = sys.argv[sys.argv.index('--') + 1]

    def lid(name, upper):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        R = random.Random(5 if upper else 9)
        sc = bpy.context.scene
        X = 16.0  # mm, half width
        # margin: a rounded lip swept across, its shape wandering a little; the inner side goes up out of the picture
        n, prof = 160, [(0, 9), (-.05, 5), (-.1, 2.2), (-.05, 1.0), (.12, .38), (.42, .08), (.8, 0), (1.25, .10), (1.62, .42), (1.85, 1.0), (2.2, 2.4), (2.9, 5), (3.8, 9)]
        vs, fs = [], []
        for i in range(n + 1):
            x = -X * 1.15 + 2.3 * X * i / n
            w = .10 * math.sin(x * .9 + 1) + .05 * math.sin(x * 2.3) + .03 * math.sin(x * 5.1 + 2)
            for (d, h) in prof:
                k = 1 + .06 * math.sin(x * 3.7 + h * 2)
                vs.append((x, d * k, h + w))
        m = len(prof)
        for i in range(n):
            for j in range(m - 1):
                a = i * m + j
                fs.append((a, a + m, a + m + 1, a + 1))
        me = bpy.data.meshes.new('lid')
        me.from_pydata(vs, [], fs)
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new('lid', me)
        sc.collection.objects.link(ob)
        ob.modifiers.new('s', 'SUBSURF').render_levels = 2
        mt = bpy.data.materials.new('skin')
        mt.use_nodes = True
        nt = mt.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (.42, .17, .12, 1)
        b.inputs['Subsurface Weight'].default_value = 1
        b.inputs['Subsurface Radius'].default_value = (2.4, .7, .35)
        b.inputs['Subsurface Scale'].default_value = .6
        b.inputs['Roughness'].default_value = .32
        # mottled skin: vessels and tiny glands
        tc = nt.nodes.new('ShaderNodeTexCoord')
        no = nt.nodes.new('ShaderNodeTexNoise')
        no.inputs['Scale'].default_value = 1.6
        no.inputs['Detail'].default_value = 9
        no.inputs['Distortion'].default_value = 1.3
        ra = nt.nodes.new('ShaderNodeValToRGB')
        ra.color_ramp.elements[0].position, ra.color_ramp.elements[0].color = .34, (.20, .045, .035, 1)
        ra.color_ramp.elements[1].position, ra.color_ramp.elements[1].color = .66, (.52, .25, .17, 1)
        bu = nt.nodes.new('ShaderNodeBump')
        bu.inputs['Strength'].default_value, bu.inputs['Distance'].default_value = .35, .12
        n2 = nt.nodes.new('ShaderNodeTexNoise')
        n2.inputs['Scale'].default_value, n2.inputs['Detail'].default_value = 7, 6
        for q in (no, n2):
            nt.links.new(tc.outputs['Object'], q.inputs['Vector'])
        nt.links.new(no.outputs['Fac'], ra.inputs['Fac'])
        nt.links.new(ra.outputs['Color'], b.inputs['Base Color'])
        nt.links.new(n2.outputs['Fac'], bu.inputs['Height'])
        nt.links.new(bu.outputs['Normal'], b.inputs['Normal'])
        me.materials.append(mt)
        # lashes: three uneven rows rooted on the outer edge of the margin, clumped, curving out and away
        hm = bpy.data.materials.new('hair')
        hm.use_nodes = True
        h = hm.node_tree.nodes['Principled BSDF']
        h.inputs['Base Color'].default_value = (.012, .008, .006, 1)
        h.inputs['Roughness'].default_value = .38
        cu = bpy.data.curves.new('lash', 'CURVE')
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = '3D', .075, 1, 7
        cu.materials.append(hm)
        count = 125 if upper else 74
        for i in range(count):
            t = (i + R.random() * .8) / count
            x = -X * 1.05 + 2.1 * X * t
            clump = math.sin(t * 60 + 2 * math.sin(t * 17)) * .7
            L = (R.uniform(6.2, 9.2) if upper else R.uniform(3.0, 5.2)) * (.72 + .28 * math.sin(max(0, min(1, t)) * math.pi))
            if R.random() < .12:
                L *= .5
            fan, d0, z0 = x * .055 + clump * .35 + R.uniform(-.25, .25), R.uniform(1.0, 1.75), .12
            s = cu.splines.new('BEZIER')
            s.bezier_points.add(2)
            P = [(x, d0, z0), (x + fan * L * .10, d0 + L * .34, z0 - L * .40), (x + fan * L * .24, d0 + L * .78, z0 - L * (.50 if upper else .62))]
            for bp, p, r in zip(s.bezier_points, P, (1.0, .72, .10)):
                bp.co, bp.radius = p, r
                bp.handle_left_type = bp.handle_right_type = 'AUTO'
        sc.collection.objects.link(bpy.data.objects.new('lash', cu))

        def light(kind, loc, rot, e, col, size):
            l = bpy.data.lights.new(kind, 'AREA')
            l.energy, l.color, l.size = e, col, size
            o = bpy.data.objects.new(kind, l)
            o.location, o.rotation_euler = loc, rot
            sc.collection.objects.link(o)
        light('out', (3, 34, -4), (math.radians(98), 0, math.pi), 9000, (1, .86, .7), 22)
        light('in', (-4, -14, -10), (math.radians(60), 0, 0), 500, (1, .7, .55), 12)
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        cam.data.lens_unit = 'MILLIMETERS'
        cam.location = (0, -30, -1.0)
        cam.rotation_euler = (math.radians(90), 0, 0)
        cam.data.angle = 2 * math.atan(X / 30)
        cam.data.shift_y = -.02 if upper else -.035
        cam.data.dof.use_dof = True
        cam.data.dof.focus_distance = 31.2
        cam.data.dof.aperture_fstop = 1.1
        cam.data.clip_start = .1
        sc.collection.objects.link(cam)
        sc.camera = cam
        sc.world = bpy.data.worlds.new('w')
        sc.world.use_nodes = True
        sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.02, .018, .017, 1)
        sc.render.engine = 'CYCLES'
        sc.cycles.samples, sc.cycles.use_denoising = 28, True
        sc.render.film_transparent = True
        sc.render.resolution_x, sc.render.resolution_y = W, H
        sc.render.image_settings.file_format, sc.render.image_settings.color_mode = 'PNG', 'RGBA'
        sc.view_settings.view_transform = 'Standard'
        sc.render.filepath = f'{wd}/{name}.png'
        bpy.ops.render.render(write_still=True)
    lid('upper', True)
    lid('lower', False)
    sys.exit(0)

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
wd, out = sys.argv[1:3]
S = Image.new('RGBA', (W, 2 * H))
S.paste(Image.open(f'{wd}/upper.png'), (0, 0))
S.paste(Image.open(f'{wd}/lower.png').transpose(Image.FLIP_TOP_BOTTOM), (0, H))
S = S.resize((1536, 960), Image.LANCZOS)
S.save(out, 'WEBP', quality=84, method=6)
a = np.asarray(S)[..., 3] / 255
for n, q in (('upper', a[:480]), ('lower', a[480:])):
    print(n, 'coverage by row', [round(float(q[r].mean()), 2) for r in range(0, 480, 40)])
