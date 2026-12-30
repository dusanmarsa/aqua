"""Quick studio renders of the high-detail body with its skin, to judge anatomy before it goes into the app."""
import bpy, math
import numpy as np
from mathutils import Matrix, Vector


VIEWS = ['side', 'head', 'quarter']


def tex(nt, im, uv):
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; nt.links.new(uv, n.inputs[0]); return n


def render(folder, name, high, body, fins, skin, mask, fc, fd, S):
    sc = bpy.context.scene; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = 1300, 720; sc.view_settings.view_transform = 'AgX'
    def img(arr, srgb):
        im = bpy.data.images.new('p', arr.shape[1], arr.shape[0]); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        im.pixels.foreach_set(np.dstack([np.clip(arr, 0, 1), np.ones(arr.shape[:2])]).astype('f4').ravel()); im.pack(); return im
    def mat(label): m = bpy.data.materials.new(label); m.use_nodes = True; nt = m.node_tree; return m, nt, nt.nodes['Principled BSDF']
    m, nt, b = mat('skin'); uv = nt.nodes.new('ShaderNodeUVMap').outputs[0]
    # The left half sits 1.5 further along u.
    w = nt.nodes.new('ShaderNodeVectorMath'); w.operation = 'WRAP'; w.inputs[1].default_value = (1.5, 2, 1); w.inputs[2].default_value = (0, -.5, -1); nt.links.new(uv, w.inputs[0])
    nt.links.new(tex(nt, img(skin, True), w.outputs[0]).outputs[0], b.inputs['Base Color']); sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex(nt, img(mask, False), w.outputs[0]).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs['Roughness']); k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 0.5; nt.links.new(sep.outputs[0], k.inputs[0]); nt.links.new(k.outputs[0], b.inputs['Metallic'])
    high.data.materials.clear(); high.data.materials.append(m)
    for o in sc.collection.objects:
        if o.name.startswith('low'): o.hide_render = True
    def add(label, arr, material, keep=None):
        P, _, U, R, I, _ = arr; T = I.reshape(-1, 3)
        if keep is not None: T = T[R[T[:, 0], 0] == keep]
        me = bpy.data.meshes.new(label); me.from_pydata(P.tolist(), [], T.tolist()); me.uv_layers.new().data.foreach_set('uv', U[T.ravel()].astype('f4').ravel())
        if material is fm: # shift each fin to its atlas column
            col = {1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 7: 5, 8: 5}; q = U[T.ravel()].copy(); c = np.array([col[int(x)] for x in R[T.ravel(), 0]]); q[:, 0] = (c + 7 / 192 + q[:, 0] * (1 - 14 / 192)) / 6; me.uv_layers[0].data.foreach_set('uv', q.astype('f4').ravel())
        me.polygons.foreach_set('use_smooth', np.ones(len(T), bool)); me.materials.append(material); sc.collection.objects.link(bpy.data.objects.new(label, me))
    fm, nt, b = mat('fin'); uv = nt.nodes.new('ShaderNodeUVMap').outputs[0]; nt.links.new(tex(nt, img(fc, True), uv).outputs[0], b.inputs['Base Color']); sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex(nt, img(fd, False), uv).outputs[0], sep.inputs[0]); nt.links.new(sep.outputs[1], b.inputs['Alpha'])
    add('fins', fins, fm)
    em, nt, b = mat('eye'); b.inputs['Roughness'].default_value = 0.05; uv = nt.nodes.new('ShaderNodeUVMap').outputs[0]; sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uv, sx.inputs[0]); r = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(sx.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color'])
    e = r.color_ramp.elements; e[0].position, e[0].color = 0.50, (0, 0, 0, 1); e[1].position, e[1].color = 0.53, (.6, .55, .35, 1); q = e.new(0.62); q.color = (.12, .26, .32, 1); q = e.new(0.97); q.color = (.01, .01, .01, 1)
    add('eyes', body, em, 6)
    sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (.10, .2, .23, 1); bg.inputs[1].default_value = 0.8
    def look(ob, at, to, up=Vector((0, 1, 0))): z = (Vector(at) - Vector(to)).normalized(); x = up.cross(z).normalized(); ob.matrix_world = Matrix.Translation(at) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
    for at, e, size in (((.3, 2, .6), 45, .8), ((1.2, .6, 1.8), 12, 1.2)):
        l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA')); l.data.energy = e; l.data.size = size; sc.collection.objects.link(l); look(l, at, (0, 0, 0), Vector((0, 0, 1)))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.lens = 85; cam.data.clip_start = 0.01; sc.collection.objects.link(cam); sc.camera = cam
    for label, at, to in (('side', (0, .03, 2.7), (0, 0, 0)), ('head', (.55, .1, .85), (.36, 0, 0)), ('quarter', (1.5, .35, 1.7), (.05, 0, 0))):
        if label not in VIEWS: continue
        look(cam, at, to); sc.render.filepath = f'{folder}/{name}-{label}.png'; sc.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
