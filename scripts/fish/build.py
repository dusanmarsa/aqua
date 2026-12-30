"""Builds a fish in Blender: a dense anatomical model, a light in-game mesh, and maps baked from one to the other.

blender -b --factory-startup --python scripts/fish/build.py -- <species> <asset dir> [preview dir]

Local frame matches src/render/fishModels.ts: +x snout, +y dorsal, +z the fish's right; total length 1.
Skin coordinates: u runs snout to tail base, v from the back (0) to the belly (1), shared by both sides.
"""
import bpy, json, math, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from species import SPECIES
from nputil import band, fbm, mix, pchip, smooth

T0 = time.time()
name, out, *rest = sys.argv[sys.argv.index('--') + 1:]
S = SPECIES[name]
PART = dict(body=0, caudal=1, dorsal=2, anal=3, pectoral=4, pelvic=5, eye=6, barbel=7, adipose=8)
MAP_W, MAP_H = 1024, 512
X = lambda s: 0.5 - s * S['trunk']
prof = np.array(S['profile'], float)
if prof[1, 0] > 0.02:   # round off the snout of sparse profiles
    prof = np.vstack([prof[:1], [[prof[1, 0] * f, *(prof[1, 1:] * g)] for f, g in ((0.12, 0.38), (0.38, 0.66))], prof[1:]])


def outline(s):
    return [np.maximum(pchip(prof[:, 0], prof[:, c], s), 5e-4) for c in (1, 2, 3)]


# ---- Relief ---------------------------------------------------------------------------------

def gill_edge(v):
    """Station of the rear edge of the gill cover: a rounded flap, furthest back at mid height."""
    return S['gill'] - 0.30 * (v - 0.53) ** 2


def eye_space(s, v):
    """Distance from the eye centre in eye radii, measured on the flank."""
    top, low, _ = outline(s)
    c = np.cos(np.pi * v)
    y = np.sign(c) * np.abs(c) ** (2 / S['section']) * np.where(c > 0, top, low)
    return np.hypot((s - S['eye']['s']) * S['trunk'], y - S['eye']['y']) / S['eye']['r']


def mouth_line(s, v):
    """Signed distance across the closed mouth, and how much of it exists at this station."""
    return v - (S['mouth']['v'] + s * S['mouth']['slope']), 1 - smooth(S['mouth']['len'] * 0.75, S['mouth']['len'], s)


def scales(s, v):
    """Overlapping scales. Returns height 0..1, a random value per scale and nearness to the free edge."""
    nu, nv = S['scales']
    gx, gy = s * nu, v * nv
    best = np.full(s.shape, 1e9); h = np.zeros(s.shape); rnd = np.zeros(s.shape); edge = np.zeros(s.shape)
    row0 = np.floor(gy)
    for dr in (-1, 0, 1):
        row = row0 + dr; shift = np.mod(row, 2) * 0.5; col0 = np.floor(gx - shift)
        for dc in (-1, 0, 1):
            cx = col0 + dc + shift; dx, dy = gx - cx, (gy - row - 0.5) / 0.98
            r = np.hypot(dx / 1.12, dy); hit = (r < 1) & (dx > -0.2) & (cx < best)   # the scale in front lies on top
            best = np.where(hit, cx, best); h = np.where(hit, np.clip(0.25 + dx * 0.68, 0, 1), h)
            edge = np.where(hit, smooth(0.74, 0.97, r) * smooth(0, 0.4, dx), edge)
            rnd = np.where(hit, np.mod(np.sin(cx * 127.1 + row * 311.7) * 43758.5, 1), rnd)
    return h, rnd, edge


def coverage(s, v):
    return smooth(0.0, 0.03, s - gill_edge(v)) * (1 - 0.6 * smooth(0.93, 1, s))


def relief(s, v, fine):
    g = gill_edge(v); on = band(v, 0.2, 0.93, 0.08)
    # Gill cover: swells towards its edge, then drops into the gill opening.
    h = 0.0036 * smooth(g - 0.085, g - 0.012, s) * (1 - smooth(g - 0.004, g + 0.004, s)) * on
    h -= 0.0012 * np.exp(-((s - g - 0.006) / 0.004) ** 2) * on
    cheek = g - 0.062 + 0.05 * (v - 0.5)
    h += 0.0012 * smooth(cheek - 0.006, cheek + 0.003, s) * (1 - smooth(cheek + 0.02, g, s)) * band(v, 0.42, 0.88, 0.05)
    e = eye_space(s, v)
    h += -0.006 * (1 - smooth(0.7, 1.02, e)) + 0.0016 * np.exp(-((e - 1.14) / 0.12) ** 2)
    d, m = mouth_line(s, v)
    h += (-0.0042 * np.exp(-(d / 0.02) ** 2) + 0.0016 * np.exp(-((np.abs(d) - 0.075) / 0.04) ** 2)) * m * smooth(0, 0.006, s)
    # Rear edge of the upper jaw.
    ml = S['mouth']['len']; h += 0.0012 * np.exp(-((s - ml * 0.92) / 0.006) ** 2) * band(d, -0.1, 0.13, 0.04)
    if fine:
        for ds, dv in ((0.0, 0.0), (0.013, 0.012)):
            h -= 0.0022 * np.exp(-((s - S['eye']['s'] * 0.52 - ds) / 0.0045) ** 2 - ((v - 0.27 - dv) / 0.016) ** 2)
        sh, _, se = scales(s, v); cover = coverage(s, v)
        h += S['scale_height'] * (sh - 0.5 * se) * cover
        lat = np.abs(v - 0.5 - 0.05 * np.sin(s * 5)); h -= 0.00025 * np.exp(-(lat / 0.006) ** 2) * cover * smooth(0.45, 0.55, sh)
        h += 0.00035 * np.sin((s * 34 + np.abs(v - 0.48) * 9) * 2 * np.pi) * cover * 0.5
        h += 0.0005 * fbm(s * 70, v * 34, 4) * (1 - cover) * smooth(1.0, 1.2, e)
        # Fine rays under the skin of the gill cover.
        h += 0.00025 * np.sin(np.arctan2(v - 0.42, s - cheek + 0.03) * 34) * smooth(cheek, cheek + 0.02, s) * (1 - smooth(g - 0.02, g, s)) * on
    return h


def surface(ss, seg, fine):
    """Closed rings of points around the body, one ring per station."""
    a = np.arange(seg) / seg * 2 * np.pi
    s, a = np.meshgrid(ss, a, indexing='ij'); v = np.where(a > np.pi, 2 - a / np.pi, a / np.pi)
    top, low, wide = outline(s); c, q, e = np.cos(a), np.sin(a), 2 / S['section']
    y, z = np.sign(c) * np.abs(c) ** e * np.where(c > 0, top, low), np.sign(q) * np.abs(q) ** e * wide
    if S.get('belly'):   # bottom dwellers rest on a flat underside
        y = np.where(c < 0, -low * np.abs(c) ** (e + (0.32 - e) * S['belly']), y); z = z * np.where(c < 0, 1 + S['belly'] * 0.12 * np.abs(c), 1)
    P = np.stack([X(s), y + S['droop'](s), z], -1)
    N = np.cross(np.roll(P, -1, 1) - np.roll(P, 1, 1), np.gradient(P, axis=0)); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-12
    if (N[..., 2] * np.sign(P[..., 2])).sum() < 0: N = -N
    return P + N * relief(s, v, fine)[..., None], N


def body_mesh(label, rings, seg, power, fine):
    ss = (np.arange(rings + 1) / rings) ** power
    P, _ = surface(ss, seg, fine); n = (rings + 1) * seg
    verts = np.vstack([P.reshape(-1, 3), [[X(0) + 0.003, (P[0, :, 1]).mean(), 0]], [P[-1].mean(0)]])
    i, j = np.meshgrid(np.arange(rings), np.arange(seg), indexing='ij'); k = (j + 1) % seg
    quads = np.stack([i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k, i * seg + k], -1).reshape(-1, 4)
    jj = np.arange(seg); kk = (jj + 1) % seg
    tris = np.vstack([np.stack([np.full(seg, n), jj, kk], -1), np.stack([np.full(seg, n + 1), rings * seg + kk, rings * seg + jj], -1)])
    me = bpy.data.meshes.new(label); me.from_pydata(verts.tolist() if n < 50000 else verts, [], quads.tolist() + tris.tolist())
    # Each side gets its own copy of the skin space while baking, so the halves do not overwrite each other.
    side = (j >= seg // 2).reshape(-1); J = j.reshape(-1); I = i.reshape(-1)
    def uv(ring, col, left): t = col / seg * 2; return np.stack([ss[ring] + left * 1.5, np.where(left, 2 - t, t)], -1)
    q = np.stack([uv(I, J, side), uv(I + 1, J, side), uv(I + 1, J + 1, side), uv(I, J + 1, side)], 1).reshape(-1, 2)
    sj = jj >= seg // 2
    t1 = np.stack([uv(jj * 0, jj + .5, sj), uv(jj * 0, jj, sj), uv(jj * 0, jj + 1, sj)], 1).reshape(-1, 2)
    t2 = np.stack([uv(jj * 0 + rings, jj + .5, sj), uv(jj * 0 + rings, jj + 1, sj), uv(jj * 0 + rings, jj, sj)], 1).reshape(-1, 2)
    layer = me.uv_layers.new(name='skin'); layer.data.foreach_set('uv', np.vstack([q, t1, t2]).astype('f4').ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update()
    ob = bpy.data.objects.new(label, me); bpy.context.scene.collection.objects.link(ob)
    return ob, ss


# ---- Bake -----------------------------------------------------------------------------------

def image(label, w, h, data=None, srgb=False):
    im = bpy.data.images.new(label, w, h, float_buffer=data is None); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    if data is not None: im.pixels.foreach_set(np.dstack([np.clip(data, 0, 1), np.ones(data.shape[:2])]).astype('f4').ravel())
    return im


def pixels(im):
    p = np.empty(im.size[0] * im.size[1] * 4, 'f4'); im.pixels.foreach_get(p); return p.reshape(im.size[1], im.size[0], 4)[..., :3]


def save(arr, path, kind, srgb=False):
    """Row 0 of the file is v = 0, so textures load without flipping."""
    im = image(os.path.basename(path), arr.shape[1], arr.shape[0], arr[::-1], srgb)
    st = bpy.context.scene.render.image_settings; st.file_format = kind; st.color_mode = 'RGB'; st.quality = 92 if kind == 'WEBP' else 90
    im.filepath_raw = path; im.file_format = kind; im.save(quality=92) if kind == 'WEBP' else im.save()


def bake(high, low):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = d.type == 'METAL'
    sc.cycles.device = 'GPU'
    mat = bpy.data.materials.new('bake'); mat.use_nodes = True; node = mat.node_tree.nodes.new('ShaderNodeTexImage'); mat.node_tree.nodes.active = node
    low.data.materials.append(mat); high.data.materials.append(bpy.data.materials.new('plain'))
    bpy.ops.object.select_all(action='DESELECT'); high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    got = {}
    for kind, samples in (('NORMAL', 4), ('AO', 32)):
        im = image('bake_' + kind, MAP_W, MAP_H); node.image = im; sc.cycles.samples = samples
        if sc.world is None: sc.world = bpy.data.worlds.new('w')
        sc.world.light_settings.distance = 0.05
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.012, max_ray_distance=0.03, margin=6)
        got[kind] = pixels(im).copy()
    return got['NORMAL'], got['AO'][..., 0]


# ---- Fins -----------------------------------------------------------------------------------

class Mesher:
    def __init__(self): self.pos, self.uv, self.part, self.idx, self.low, self.n = [], [], [], [], [], 0
    def grid(self, P, U, V, part, root, flip=False):
        r, c = P.shape[:2]; base = self.n; self.n += r * c
        self.pos.append(P.reshape(-1, 3)); self.uv.append(np.stack([U, V], -1).reshape(-1, 2))
        self.part.append(np.concatenate([np.full((r * c, 1), part), np.broadcast_to(root, P.shape).reshape(-1, 3)], 1))
        # The light version for mirrors, shadows and distance skips rows and columns of the same vertices.
        for out, thin in ((self.idx, 1), (self.low, 2)):
            pick = lambda n: np.arange(n) if n < 5 else np.unique(np.append(np.arange(0, n, thin), n - 1))
            R, C = base + pick(r) * c, pick(c); a, b = R[:-1, None] + C[None, :-1], R[1:, None] + C[None, :-1]; a1, b1 = R[:-1, None] + C[None, 1:], R[1:, None] + C[None, 1:]
            out.append(np.stack([a, b, a1, a1, b, b1] if flip else [a, a1, b, b, a1, b1], -1).reshape(-1))
    def arrays(self):
        P, I = np.vstack(self.pos), np.concatenate(self.idx); T = I.reshape(-1, 3)
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
        for k in range(3): np.add.at(N, T[:, k], fn)
        return P, N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12), np.vstack(self.uv), np.vstack(self.part), I, np.concatenate(self.low)


def build_fins():
    f = Mesher(); K = 14
    def median(shape, sign, part, n=None):
        ruffle = shape.get('ruffle', 0); n = n or (56 if ruffle else 30)
        t, k = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, K + 1), indexing='ij'); s = shape['a'] + (shape['b'] - shape['a']) * t
        top, low, _ = outline(s); y0 = sign * (top if sign > 0 else low) * 0.95 + S['droop'](s); ang = shape['sweep'][0] + (shape['sweep'][1] - shape['sweep'][0]) * t + k * k * 0.2; L = shape['len'](t)
        P = np.stack([X(s) - np.sin(ang) * L * k, y0 + sign * np.cos(ang) * L * k, 0.004 * np.sin(t * 9) * k * k + ruffle * (np.sin(t * 21) + 0.4 * np.sin(t * 47 + 2)) * k ** 1.6], -1)
        f.grid(P, t, k, part, np.stack([X(s), y0, 0 * s], -1))
    median(S['dorsal'], 1, PART['dorsal']); 'anal' in S and median(S['anal'], -1, PART['anal'])
    if 'adipose' in S: a = S['adipose']; median(dict(a=a, b=a + 0.03, len=lambda t: 0.04 * np.sin(np.pi * np.clip(t * 0.7 + 0.15, 0, 1)), sweep=(1.0, 1.25)), 1, PART['adipose'], 8)
    c = S['caudal']; t, k = np.meshgrid(np.linspace(0, 1, 89 if c.get('ruffle') else 49), np.linspace(0, 1, K + 5), indexing='ij'); e = t * 2 - 1
    top, low, _ = outline(np.array(1.0)); x0 = X(0.982); y0 = np.where(e > 0, e * top, e * low) * 0.95; L = c['len'](t)
    ang = e * c['spread'] * (1 - c.get('curl', 0.16) * k * k)     # outer rays curve back in towards the lobe tips
    f.grid(np.stack([x0 - np.cos(ang) * L * k, y0 + np.sin(ang) * L * k * c.get('rise', 1), 0.005 * np.sin(t * 11) * k * k + c.get('ruffle', 0) * (np.sin(t * 24 + .6) + 0.35 * np.sin(t * 55 + k * 3)) * k ** 1.6], -1), t, k, PART['caudal'], np.stack([0 * t + x0, y0, 0 * t], -1))
    for side in (1, -1):
        for part, q in ((PART['pectoral'], S['pectoral']), (PART['pelvic'], S['pelvic'])):
            top, low, w = outline(np.array(q['s'])); x = X(q['s']); y = q.get('y', -low * 0.93); z = side * w * q['at']
            thread = q.get('thread', 0)
            t, k = np.meshgrid(np.linspace(0, 1, 5 if thread else 15), np.linspace(0, 1, K + 1), indexing='ij'); e = t * 2 - 1
            reach = q['len'] * k * (1 if thread else 1 - 0.42 * np.clip(e, 0, 1) ** 1.5 - 0.12 * e * e); half = q['width'] * q['len'] * ((1 - 0.85 * k) if thread else (0.12 + 0.88 * k ** 0.8)) * 0.5; d = q['down']
            P = np.stack([x - math.cos(d) * reach + math.sin(d) * e * half, y - math.sin(d) * reach - math.cos(d) * e * half - thread * k * k * q['len'] * 0.12, z + side * (q['out'] * reach + 0.012 * np.sin(k * 3) * (1 - e * e))], -1)
            f.grid(P, t, k, part, np.array([x, y, z]), side < 0)
        for s, y, z, length, dx, dy in S.get('barbels', []):
            a, k = np.meshgrid(np.linspace(0, 2 * np.pi, 5), np.linspace(0, 1, 10), indexing='ij'); l = math.hypot(dx, dy); r = 0.0042 * (1 - k * 0.8); bend = k * k * length * 0.25
            P = np.stack([X(s) + dx / l * length * k - bend + np.cos(a) * r, y + dy / l * length * k, side * (z + length * k * 0.35 + np.sin(a) * r)], -1)
            f.grid(P, 0 * a + 0.5, k * 0.3, PART['barbel'], np.array([X(s), y, side * z]), side < 0)
    return f.arrays()


def paint_fins():
    """Atlas with one column per fin. Colour, and a detail map of (ray slope, opacity, ray thickness)."""
    cell, H = 192, 256; cols = ['caudal', 'dorsal', 'anal', 'pectoral', 'pelvic', 'adipose']; color, detail = [], []
    for ci, part in enumerate(cols):
        t, k = np.meshgrid(np.clip((np.arange(cell) + .5 - 7) / (cell - 14), 0, 1), (np.arange(H) + .5) / H); n = S['rays'][part]
        x = np.mod(t * n, 1) - 0.5; rid = np.floor(t * n); ray = np.zeros_like(t)
        # Soft rays fork twice on their way out; the first few stay whole.
        whole = (rid < 2) | (rid > n - 3) if part == 'caudal' else rid < 2
        s1, s2 = 0.17 * smooth(0.34, 0.62, k), 0.085 * smooth(0.66, 0.9, k)
        for o1 in (-1, 1):
            for o2 in (-1, 1):
                c = np.where(whole, 0, o1 * s1 + o2 * s2); w = np.where(whole, 0.2, 0.15) * (1 - 0.62 * k)
                ray = np.maximum(ray, np.exp(-((x - c) / w) ** 2))
        joints = 1 - 0.22 * smooth(0.72, 0.95, np.sin(k * 92 + rid)) * smooth(0.25, 0.4, k)
        scallop = 0.045 * np.abs(x) ** 1.5 * 2.8 + 0.014 * fbm(t * 19 + ci * 7, 0 * t, 2)
        rgb, a = S['fin'](part, t, k, ray * joints); a = a * (1 - smooth(0.965 - scallop, 0.99 - scallop, k))
        color.append(rgb); detail.append(np.dstack([np.clip(np.gradient(ray, axis=1) * 2.6 * (1 - k * 0.4), -1, 1) * 0.5 + 0.5, np.clip(a, 0, 1), ray * joints]))
    return np.concatenate(color, 1), np.concatenate(detail, 1)


# ---- Assemble -------------------------------------------------------------------------------

def eyes():
    """Shallow domes set into the sockets, tilted with the head."""
    m = Mesher(); E = S['eye']; ds = 0.02; s0 = np.array(E['s'])
    top, low, w = outline(s0); e2 = S['section']; side_z = lambda s: outline(np.array(s))[2] * max(0.05, 1 - abs(E['y'] / float(outline(np.array(s))[0])) ** e2) ** (1 / e2)
    z0 = float(side_z(E['s'])); slope = float(side_z(E['s'] + ds) - side_z(E['s'] - ds)) / (2 * ds * S['trunk'])
    ty = -E['y'] / float(top) * 0.5
    for side in (1, -1):
        f, a = np.meshgrid(np.linspace(0, 1, 15) * np.pi / 2, np.linspace(0, 2 * np.pi, 33), indexing='ij'); r = E['r']
        dx, dy = np.cos(a) * np.sin(f) * r, np.sin(a) * np.sin(f) * r; z = z0 - 0.0035 + np.cos(f) * r * E['bulge'] - dx * slope + dy * ty
        P = np.stack([X(E['s']) + dx, E['y'] + dy + float(S['droop'](s0)), side * z], -1)
        m.grid(P, np.sin(f), a / (2 * np.pi), PART['eye'], P, side > 0)
    return m.arrays()


def write(path, meshes):
    head, blobs, at = {}, [], 0
    for label, (P, N, U, R, I, low) in meshes.items():
        info = {'full': len(I)}
        for key, arr, size in (('position', P, 3), ('normal', N, 3), ('uv', U, 2), ('part', R, 4), ('index', np.concatenate([I, low]), 1)):
            b = arr.astype('<u4' if key == 'index' else '<f4').tobytes(); info[key] = [at, arr.size, size]; blobs.append(b); at += len(b)
        head[label] = info
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4)
    with open(path, 'wb') as f: f.write(len(h).to_bytes(4, 'little') + h + b''.join(blobs))


for o in list(bpy.data.objects): bpy.data.objects.remove(o)
RINGS, SEG = 76, 40
high, _ = body_mesh('high', 1500, 800, 1.2, True)
low, ss = body_mesh('low', RINGS, SEG, 1.35, False)
nrm, ao = bake(high, low)
u, v = np.meshgrid((np.arange(MAP_W) + .5) / MAP_W, (np.arange(MAP_H) + .5) / MAP_H)
sh, rnd, edge = scales(u, v); d, m = mouth_line(u, v)
ctx = dict(cover=coverage(u, v), scale=sh, rnd=rnd, edge=edge, eye=eye_space(u, v), gill=u - gill_edge(v), mouth=np.exp(-(d / 0.02) ** 2) * m)
skin, mask = S['skin'](u, v, ctx)
save(skin, f'{out}/{name}.skin.webp', 'WEBP', True); save(mask, f'{out}/{name}.mask.webp', 'WEBP')
save(np.dstack([nrm[..., 0], nrm[..., 1], ao]), f'{out}/{name}.detail.png', 'PNG')
fc, fd = paint_fins(); save(fc, f'{out}/{name}.fins.webp', 'WEBP', True); save(fd, f'{out}/{name}.rays.png', 'PNG')

me = low.data; nv = (RINGS + 1) * SEG; co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); no = np.empty_like(co); me.vertices.foreach_get('normal', no)
co, no = co.reshape(-1, 3), no.reshape(-1, 3); wrap = np.arange(SEG + 1) % SEG
Pb, Nb = co[:nv].reshape(RINGS + 1, SEG, 3)[:, wrap], no[:nv].reshape(RINGS + 1, SEG, 3)[:, wrap]
j = np.arange(SEG + 1) / SEG * 2; V = np.where(j > 1, 2 - j, j); b = Mesher()
b.grid(Pb, np.repeat(ss[:, None], SEG + 1, 1), np.repeat(V[None], RINGS + 1, 0), PART['body'], Pb, True)
P, _, U, R, I, Il = b.arrays(); N = Nb.reshape(-1, 3)
nose = len(P); P = np.vstack([P, co[nv]]); N = np.vstack([N, [1, 0, 0]]); U = np.vstack([U, [0, 0.5]]); R = np.vstack([R, [0, *co[nv]]])
cap = np.stack([np.full(SEG, nose), np.arange(SEG), np.arange(SEG) + 1], -1).ravel(); I = np.concatenate([I, cap]); Il = np.concatenate([Il, cap])
E = eyes(); body = [np.vstack([a, b]) for a, b in zip((P, N, U, R), E[:4])] + [np.concatenate([I, E[4] + len(P)]), np.concatenate([Il, E[5] + len(P)])]
fins = build_fins(); write(f'{out}/{name}.bin', dict(body=body, fins=fins))
print(f'BUILT low {len(body[5]) // 3}+{len(fins[5]) // 3} in {time.time() - T0:.0f}s', name, 'body tris', len(body[4]) // 3, 'fin tris', len(fins[4]) // 3)

if rest:
    import preview
    preview.VIEWS = rest[1].split(',') if len(rest) > 1 else preview.VIEWS
    preview.render(rest[0], name, high, body, fins, skin, mask, fc, fd, S)
