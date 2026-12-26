# Blender, headless: blender -b --factory-startup -P render.py -- heights.f32 out.npy key=value...
# Renders the range with a transparent sky; grade.py adds sky, stars and tone. Fog lives in the material, by distance and height.
import bpy, sys, math, numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
o = dict(w=720, h=780, spp=24, step=2, az=200, dist=7000, up=620, zs=1.3, fov=40, side=.17, lift=.06, sunaz=70, sunel=16, near=0, far=0, fog=1.0, sea=1.6, seah=6.5, bare=.66)
o.update({k: float(v) for k, v in (x.split('=') for x in a[2:])})
S = int(o['step']); raw = open(a[0], 'rb'); nx, ny = np.fromfile(raw, 'i4', 2); cell, x0, y0 = np.fromfile(raw, 'f4', 3)
h = np.fromfile(raw, 'f4').reshape(ny, nx)[::S, ::S] * o['zs']; ny, nx = h.shape; d = float(cell) * S
X, Y = np.meshgrid(x0 + np.arange(nx) * d, y0 + np.arange(ny) * d)
co = np.stack([X, Y, h], -1).astype('f4').reshape(-1, 3) / 1000
i = (np.arange(ny - 1)[:, None] * nx + np.arange(nx - 1)[None]).ravel()
quads = np.stack([i, i + 1, i + nx + 1, i + nx], -1).astype('i4').ravel()
for ob in list(bpy.data.objects): bpy.data.objects.remove(ob)
me = bpy.data.meshes.new('range'); me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel())
me.loops.add(len(quads)); me.loops.foreach_set('vertex_index', quads); me.polygons.add(len(i)); me.polygons.foreach_set('loop_start', np.arange(len(i), dtype='i4') * 4)
me.update(); me.polygons.foreach_set('use_smooth', np.ones(len(i), bool)); me.validate()
ob = bpy.data.objects.new('range', me); sc = bpy.context.scene; sc.collection.objects.link(ob)

mat = bpy.data.materials.new('m'); mat.use_nodes = True; t = mat.node_tree; t.nodes.clear(); L = t.links.new
def N(kind, **k):
    q = t.nodes.new(kind)
    for a_, b_ in k.items():
        if a_.startswith('i'): q.inputs[int(a_[1:])].default_value = b_
        else: setattr(q, a_, b_)
    return q
def M(op, x, y=None, c=False):
    q = N('ShaderNodeMath', operation=op, use_clamp=c)
    for k, v in enumerate((x, y)):
        if v is None: continue
        if isinstance(v, (int, float)): q.inputs[k].default_value = v
        else: L(v, q.inputs[k])
    return q.outputs[0]
geo = N('ShaderNodeNewGeometry'); pos = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], pos.inputs[0])
tn = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], tn.inputs[0])
big = N('ShaderNodeTexNoise', i2=5.0, i3=9.0, i4=.62); L(geo.outputs['Position'], big.inputs[0])
fine = N('ShaderNodeTexNoise', i2=70.0, i3=8.0, i4=.66); L(geo.outputs['Position'], fine.inputs[0])
strata = N('ShaderNodeTexNoise', i2=1.0, i3=6.0, i4=.6); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (12, 12, 46); L(geo.outputs['Position'], mp.inputs[0]); L(mp.outputs[0], strata.inputs[0])
bump = N('ShaderNodeBump', i0=.75); bump.inputs['Distance'].default_value = .016; L(M('ADD', fine.outputs[0], M('MULTIPLY', strata.outputs[0], .35)), bump.inputs['Height'])
# snow holds on gentle ground and, higher up, on steeper ground too
hold = M('ADD', M('MULTIPLY', tn.outputs[2], 1.0), M('MULTIPLY', pos.outputs[2], .16)); hold = M('ADD', hold, M('MULTIPLY', M('SUBTRACT', big.outputs[0], .5), .55)); hold = M('ADD', hold, M('MULTIPLY', M('SUBTRACT', fine.outputs[0], .5), .42))
snow = M('MULTIPLY', M('SUBTRACT', hold, o['bare']), 9.0, True)
col = N('ShaderNodeMix', data_type='RGBA'); col.inputs['A'].default_value = (.030, .036, .052, 1); col.inputs['B'].default_value = (.70, .79, .94, 1); L(snow, col.inputs['Factor'])
bs = N('ShaderNodeBsdfPrincipled'); L(col.outputs['Result'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .62; L(bump.outputs[0], bs.inputs['Normal'])
cam = N('ShaderNodeCameraData'); dist = cam.outputs['View Distance']
haze = M('SUBTRACT', 1.0, M('EXPONENT', M('MULTIPLY', dist, -.040 * o['fog'])))
low = M('EXPONENT', M('MULTIPLY', pos.outputs[2], -o['seah'])); wisps = N('ShaderNodeTexNoise', i2=.9, i3=5.0, i4=.55); L(geo.outputs['Position'], wisps.inputs[0])
sea = M('SUBTRACT', 1.0, M('EXPONENT', M('MULTIPLY', M('MULTIPLY', M('MULTIPLY', dist, low), M('ADD', M('MULTIPLY', wisps.outputs[0], 1.6), -.25)), -o['sea'])))
f = M('SUBTRACT', 1.0, M('MULTIPLY', M('SUBTRACT', 1.0, haze), M('SUBTRACT', 1.0, sea)), True)
lp = N('ShaderNodeLightPath'); f = M('MULTIPLY', f, lp.outputs['Is Camera Ray'])
fc = N('ShaderNodeMix', data_type='RGBA'); fc.inputs['A'].default_value = (.030, .080, .27, 1); fc.inputs['B'].default_value = (.055, .150, .50, 1); L(M('MULTIPLY', pos.outputs[2], .55, True), fc.inputs['Factor'])
em = N('ShaderNodeEmission'); L(fc.outputs['Result'], em.inputs[0]); mx = N('ShaderNodeMixShader'); L(f, mx.inputs[0]); L(bs.outputs[0], mx.inputs[1]); L(em.outputs[0], mx.inputs[2])
out = N('ShaderNodeOutputMaterial'); L(mx.outputs[0], out.inputs[0]); me.materials.append(mat)

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.10, .22, .62, 1); bg.inputs[1].default_value = .16
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.6; sun.angle = math.radians(1.2); sun.color = (.74, .86, 1.0); so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
az = math.radians(o['az']); top = h.max() / 1000
eye = Vector((math.cos(az) * o['dist'] / 1000, math.sin(az) * o['dist'] / 1000, 0))
gx = min(max(int((eye.x * 1000 - x0) / d), 1), nx - 2); gy = min(max(int((eye.y * 1000 - y0) / d), 1), ny - 2)
eye.z = max(h[gy - 1:gy + 2, gx - 1:gx + 2].max() / 1000 + .05, o['up'] / 1000)
view = Vector((-eye.x, -eye.y, 0)).normalized(); s = az + math.pi + math.radians(o['sunaz']); el = math.radians(o['sunel'])
to = Vector((math.cos(s) * math.cos(el), math.sin(s) * math.cos(el), math.sin(el))); so.rotation_euler = to.to_track_quat('Z', 'Y').to_euler()
c = bpy.data.cameras.new('c'); co_ = bpy.data.objects.new('c', c); sc.collection.objects.link(co_); sc.camera = co_
co_.location = eye; co_.rotation_euler = view.to_track_quat('-Z', 'Y').to_euler(); c.sensor_fit = 'VERTICAL'; c.angle = math.radians(o['fov'])
c.shift_x = -o['side']; c.shift_y = o['lift'] - .5 * 0; c.clip_start = max(o['near'], .02); c.clip_end = o['far'] or 60
sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
for q in p.devices: q.use = True
sc.cycles.device = 'GPU'; sc.cycles.samples = int(o['spp']); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3; sc.render.film_transparent = True
sc.render.resolution_x = int(o['w']); sc.render.resolution_y = int(o['h']); sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'
exr = a[1].replace('.npy', '.exr'); sc.render.filepath = exr; bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(exr); im.colorspace_settings.name = 'Non-Color'; px = np.empty(im.size[0] * im.size[1] * 4, 'f4'); im.pixels.foreach_get(px)
np.save(a[1], px.reshape(im.size[1], im.size[0], 4)[::-1]); print('EYE', eye, 'PEAK', top)
