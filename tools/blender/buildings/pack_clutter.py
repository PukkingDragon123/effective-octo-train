"""blender -b --factory-startup -P pack_clutter.py -- <src dir> <out.glb>
Packs downloaded CC0 / CC BY furniture, tools and figures into one GLB: one mesh node per model,
decimated, baked to metres, origin bottom centre, 512 px textures. Credits: docs/credits/props.md"""
import math
import sys
import bpy
import mathutils

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
# id: (file, target tris, scale, yaw deg, texture px, drop materials)
M = {
    'old_military_compressor': ('mod/old_military_compressor/old_military_compressor.gltf', 13000, 1, 0, 512, 'glass'),
    'old_drill_press': ('mod/old_drill_press/old_drill_press.gltf', 7000, 1, 0, 512, ''),
    'portable_welding_cart': ('mod/portable_welding_cart/portable_welding_cart.gltf', 10000, 1, 0, 512, 'glass'),
    'wooden_ladder': ('mod/wooden_ladder/wooden_ladder.gltf', 3000, 1, 0, 512, ''),
    'wooden_broom': ('mod/wooden_broom/wooden_broom.gltf', 5000, 1, 0, 512, ''),
    'rusted_wheel_rim_02': ('mod/rusted_wheel_rim_02/rusted_wheel_rim_02.gltf', 4000, 1, 0, 512, ''),
    'planter_pot_clay': ('mod/planter_pot_clay/planter_pot_clay.gltf', 1400, 1, 0, 512, ''),
    'old_engine': ('obj/c9130ed48cee420186e06b83c4c880af/c9130ed48cee420186e06b83c4c880af.glb', 4000, .0062, 0, 1024, ''),
    'zebra_statue': ('obj/ff2875fb1a5b4771805a5fd35c8fe7bb/ff2875fb1a5b4771805a5fd35c8fe7bb.glb', 6000, 1 / 29.58, 0, 512, ''),
    'zebra_statue_lo': ('obj/ff2875fb1a5b4771805a5fd35c8fe7bb/ff2875fb1a5b4771805a5fd35c8fe7bb.glb', 1300, 1 / 29.58, 0, 512, ''),
    'naga_hood': ('obj/3234244c7aac4e6ea7b0b9763140a1be/3234244c7aac4e6ea7b0b9763140a1be.glb', 7000, 1, 0, 1024, ''),
    'statue_kneel': ('obj/108c23f4da0447268e0a7e15732e536b/108c23f4da0447268e0a7e15732e536b.glb', 5200, 1, 0, 512, '.003'),
    'statue_lady': ('obj/85a7ec2cc3f844d9bb02c5dae0f29b70/85a7ec2cc3f844d9bb02c5dae0f29b70.glb', 3600, 1, 0, 512, ''),
    'statue_buddha': ('obj/2d214e38f3bf4735a6757ea8cef3ae48/2d214e38f3bf4735a6757ea8cef3ae48.glb', 16000, 1, 0, 1024, ''),
}
SCRAPS = {'naga_hood'}
REBAKE = {'statue_kneel'}  # the scan's own UVs are thousands of loose crumbs: new UVs, colour and relief baked from the full scan


def rebake(o, hi, px):
    me = o.data
    me.materials.clear()
    m = bpy.data.materials.new(o.name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    me.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for q in list(me.uv_layers):
        me.uv_layers.remove(q)
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.012)
    bpy.ops.object.mode_set(mode='OBJECT')
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 4
    size = max(o.dimensions)
    b = sc.render.bake
    b.use_selected_to_active, b.cage_extrusion, b.max_ray_distance, b.margin = True, size * .02, size * .05, 6
    b.use_pass_direct = b.use_pass_indirect = False
    b.use_pass_color = True
    for q in hi.data.materials:  # the colour pass of a metallic surface is black
        for nd in (q.node_tree.nodes if q and q.use_nodes else []):
            if nd.type == 'BSDF_PRINCIPLED':
                for ln in list(nd.inputs['Metallic'].links):
                    q.node_tree.links.remove(ln)
                nd.inputs['Metallic'].default_value = 0
    hi.select_set(True)
    for kind, nm, cs in (('DIFFUSE', 'col', 'sRGB'), ('NORMAL', 'nrm', 'Non-Color')):
        im = bpy.data.images.new(f'{o.name}_{nm}', px, px)
        im.colorspace_settings.name = cs
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = im
        nt.nodes.active = t
        bpy.ops.object.bake(type=kind)
        if nm == 'col':
            nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        else:
            n = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(t.outputs['Color'], n.inputs['Color'])
            nt.links.new(n.outputs['Normal'], bsdf.inputs['Normal'])
        im.pack()
    bpy.data.objects.remove(hi)
    print('rebaked', o.name)


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
done = {}
for name, (f, tris, sc, yaw, px, drop) in M.items():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{f}')
    new = [o for o in bpy.data.objects if o not in before]
    ms = [o for o in new if o.type == 'MESH' and not (drop and all(drop in (m.name if m else '') for m in o.data.materials))]
    bpy.context.view_layer.update()
    for o in ms:
        mw = o.matrix_world.copy()
        o.parent = None
        o.shape_key_clear()
        o.data = o.data.copy()
        o.data.transform(mw)
        o.matrix_world = mathutils.Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms:
        o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    if drop:
        idx = [i for i, m in enumerate(o.data.materials) if m and drop in m.name]
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in idx], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
        for i in reversed(idx):
            o.data.materials.pop(index=i)
    for q in new:
        try:
            if q != o:
                bpy.data.objects.remove(q)
        except ReferenceError:
            pass
    if name == 'statue_kneel':  # exported as loose triangles: weld them or the decimation shreds the figure
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(o.data)
        sz = max(v.co.length for v in bm.verts)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=sz * 2e-5)
        bm.to_mesh(o.data)
        bm.free()
    if name in SCRAPS:  # photogrammetry crumbs: keep the largest island only
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.verts.ensure_lookup_table()
        seen, best = set(), []
        for v in bm.verts:
            if v.index in seen:
                continue
            st, isl = [v], []
            seen.add(v.index)
            while st:
                q = st.pop()
                isl.append(q)
                for e in q.link_edges:
                    w = e.other_vert(q)
                    if w.index not in seen:
                        seen.add(w.index)
                        st.append(w)
            if len(isl) > len(best):
                best = isl
        keep = set(best)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS')
        bm.to_mesh(o.data)
        bm.free()
    o.data.calc_loop_triangles()
    n = len(o.data.loop_triangles)
    hi = None
    if name in REBAKE:
        hi = o.copy()
        hi.data = o.data.copy()
        bpy.context.scene.collection.objects.link(hi)
    if n > tris:
        md = o.modifiers.new('d', 'DECIMATE')
        md.ratio = tris / n
        md.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='d')
    if hi:
        o.name = name
        rebake(o, hi, px)
    V = [v.co for v in o.data.vertices]
    lo = [min(v[k] for v in V) for k in range(3)]
    hi = [max(v[k] for v in V) for k in range(3)]
    T = mathutils.Matrix.Rotation(math.radians(yaw), 4, 'Z') @ mathutils.Matrix.Scale(sc, 4) @ mathutils.Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    o.data.transform(T)
    o.name = o.data.name = name
    for i, m in enumerate(o.data.materials):
        key = (f, m.name.split('.')[0])
        if key in done:
            o.data.materials[i] = done[key]
            continue
        done[key] = m
        m.name = name + (f'_{i}' if i else '')
        if m.use_nodes:
            for nd in m.node_tree.nodes:
                if nd.type == 'TEX_IMAGE' and nd.image and nd.image.size[0] > px:
                    nd.image.scale(px, int(px * nd.image.size[1] / nd.image.size[0]))
    o.data.calc_loop_triangles()
    print(name, n, '->', len(o.data.loop_triangles), [round((hi[k] - lo[k]) * sc, 3) for k in range(3)])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='WEBP', export_image_quality=78, export_yup=True, export_animations=False, export_extras=False, export_vertex_color='NONE')
