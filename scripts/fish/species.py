"""Anatomy and colouring per species. Skin colours are sRGB; the mask holds (iridescence, roughness, translucency)."""
import numpy as np
from nputil import band, fbm, mix, smooth


def tri(length, back):
    return lambda t: length * np.where(t < 0.16, smooth(-0.07, 0.16, t), 1 + (back - 1) * (np.clip(t - 0.16, 0, 1) / 0.84) ** 0.7)


def fork(length, depth):
    def f(t):
        e = np.abs(t * 2 - 1); return length * (1 - depth * (1 - e ** 1.35)) * (1 - 0.2 * smooth(0.86, 1, e))
    return f


def tetra_skin(neon):
  def paint(u, v, c):
      n = fbm(u * 34, v * 16, 4, 3); fine = fbm(u * 150, v * 70, 3, 9); cover, rnd, edge = c['cover'], c['rnd'], c['edge']
      vv = v + n * 0.012 + (rnd - 0.5) * 0.007 * cover                      # scale-by-scale edges, not ruler lines
      back = mix([0.25, 0.23, 0.12], [0.41, 0.36, 0.2], smooth(0.0, 0.3, v)); col = mix(back, [0.66, 0.6, 0.5], smooth(0.42, 0.55, v)); col = mix(col, [0.9, 0.88, 0.86], smooth(0.72, 0.9, v))
      col = mix(col, [0.13, 0.11, 0.06], (edge * 0.38 * cover + smooth(0.1, 0.45, fine) * 0.3) * (1 - smooth(0.26, 0.36, v)))
      sheen = 0.18 + 0.4 * smooth(0.7, 0.9, v)
      # Red: from behind the gill cover, filling the whole lower flank towards the tail.
      low = 0.80 + 0.17 * smooth(0.36, 0.6, u) + n * 0.02
      red = (smooth(0.47, 0.56, u + n * 0.03) if neon else smooth(-0.004, 0.022, c['gill'])) * smooth(0.44, 0.52, vv) * (1 - smooth(low - 0.05, low + 0.05, v))
      r = mix([0.80, 0.035, 0.03], [0.95, 0.13, 0.07], np.clip(0.45 + (rnd - 0.5) * 0.7 * cover + n * 0.5, 0, 1)); r = mix(r, [0.55, 0.01, 0.02], edge * cover * 0.22); r = mix(r, [0.93, 0.33, 0.24], smooth(low - 0.14, low, v) * 0.5)
      col = mix(col, r, red); sheen = sheen * (1 - red) + 0.3 * red
      if neon:
          flank = smooth(0.5, 0.6, v) * (1 - red) * cover; col = mix(col, [0.86, 0.88, 0.88], flank * 0.85); sheen = np.maximum(sheen, flank * 0.7)
      # Silver cheeks and gill cover, blushed with red.
      head = 1 - smooth(-0.012, 0.004, c['gill']); cheek = head * smooth(0.44, 0.56, v) * smooth(0.03, 0.08, u)
      col = mix(col, mix([0.80, 0.77, 0.74], [0.86, 0.42, 0.34], np.clip(0.32 + n * 0.7, 0, 1) * smooth(0.1, 0.2, u) * band(v, 0.48, 0.8, 0.08)), cheek * 0.92); sheen = np.maximum(sheen, cheek * 0.75)
      col = mix(col, [0.2, 0.18, 0.11], head * (1 - smooth(0.36, 0.5, v)) * 0.75); col = mix(col, [0.27, 0.23, 0.16], (1 - smooth(0.015, 0.05, u)) * 0.6)
      # The neon stripe: guanine platelets, so it varies per scale and fades out at its margins.
      mid = 0.392 + 0.014 * np.sin(u * 5) - 0.02 * (1 - smooth(0.05, 0.2, u)); wide = 0.078 * smooth(0.0, 0.12, u) * (1 - 0.42 * smooth(0.6, 0.97, u)) + 0.012
      d = np.abs(vv - mid) / wide; stripe = (1 - smooth(0.78, 1.08, d)) * smooth(0.012, 0.04, u) * (1 - smooth(0.86, 0.9, u) if neon else 1 - smooth(0.95, 0.985, u))
      blue = mix([0.05, 0.72, 0.86], [0.02, 0.42, 0.88], np.clip(smooth(-0.6, 0.9, (vv - mid) / wide) + (rnd - 0.5) * 0.5 * cover, 0, 1)); blue = mix(blue, [0.45, 0.95, 0.93], np.clip(1 - d * 1.7, 0, 1) * (0.25 + 0.35 * rnd * cover)); blue = mix(blue, [0.01, 0.24, 0.5], edge * cover * 0.25)
      col = mix(col, blue, stripe); sheen = sheen * (1 - stripe) + stripe * (0.86 + 0.14 * rnd)
      # A dark line where the stripe meets the back, then the shared creases.
      col = mix(col, [0.07, 0.07, 0.05], np.exp(-((vv - mid + wide * 1.16) / 0.012) ** 2) * 0.6 * cover)
      col = mix(col, [0.12, 0.07, 0.05], c['mouth'] * 0.55); col = mix(col, [0.3, 0.05, 0.05], np.exp(-((c['gill'] - 0.006) / 0.005) ** 2) * band(v, 0.3, 0.88, 0.06) * 0.4)
      col = mix(col, [0.06, 0.06, 0.05], np.exp(-((c['eye'] - 1.03) / 0.09) ** 2) * 0.7)
      col = col * (1 + fine[..., None] * 0.1)
      clear = 0.18 + 0.5 * band(v, 0.62, 1.1, 0.12) * smooth(0.55, 0.8, u) + 0.15 * smooth(0.8, 1, u)
      return col, np.dstack([np.clip(sheen, 0, 1), np.clip(0.44 - 0.16 * sheen + 0.12 * edge * cover + fine * 0.05, 0.1, 1), clear])
  return paint


def cardinal_fin_color(part, t, k, ray):
    c = mix([0.83, 0.87, 0.86], [0.96, 0.95, 0.9], ray)
    if part == 'caudal': c = mix(c, [0.85, 0.16, 0.12], (1 - smooth(0.08, 0.5, k)) * 0.85)
    if part in ('dorsal', 'anal', 'pelvic'): c = mix(c, [0.98, 0.98, 0.95], 1 - smooth(0.03, 0.14, t)); c = mix(c, [0.88, 0.4, 0.33], (1 - smooth(0.0, 0.4, k)) * 0.4)
    return c


def cardinal_fin_alpha(part, t, k, ray):
    a = 0.13 + ray * (0.46 - 0.16 * k) + 0.2 * (1 - smooth(0, 0.25, k))
    if part in ('dorsal', 'anal', 'pelvic'): a = a + 0.4 * (1 - smooth(0.02, 0.12, t))
    if part == 'pectoral': a = a * 0.7
    return a


def tetra_fin(part, t, k, ray):
    return cardinal_fin_color(part, t, k, ray), cardinal_fin_alpha(part, t, k, ray)


def neon_fin(part, t, k, ray):
    c = mix([0.86, 0.89, 0.87], [0.97, 0.97, 0.93], ray); return c, cardinal_fin_alpha(part, t, k, ray) * 0.9


# ---- Shared painting for the other species: four channels, the last one being iridescence ----

def counter(v, back, flank, belly, a=0.3, b=0.72):
    """Countershading from the back (v = 0) to the belly (1)."""
    return np.where((v < a)[..., None], mix(back, flank, smooth(0, a, v)), mix(flank, belly, smooth(b - 0.18, b + 0.12, v)))


def painted(fn, clear=0.1, edge=0.35, rough=0.5, jitter=0.006, tone=0.2):
    """Adds what all skins share: scale-by-scale variation, dark scale margins, creases, sheen on the gill cover."""
    def skin(u, v, c):
        n = fbm(u * 34, v * 16, 4, 3); fine = fbm(u * 150, v * 70, 3, 9); cover, rnd, e = c['cover'], c['rnd'], c['edge']
        q = fn(u, v + n * 0.01 + (rnd - 0.5) * jitter * cover, c); col, sheen = q[..., :3], q[..., 3]
        col = col * (1 + ((rnd - 0.5) * tone * cover + n * 0.09 + fine * 0.13)[..., None]); col = mix(col, col * 0.42, e * cover * edge)
        plate = smooth(-0.075, -0.02, c['gill']) * (1 - smooth(-0.004, 0.004, c['gill'])) * band(v, 0.4, 0.85, 0.08)
        sheen = np.clip(sheen + plate * 0.2 + (rnd - 0.5) * 0.25 * cover * sheen, 0, 1)
        crease = np.maximum(np.exp(-((c['gill'] - 0.005) / 0.005) ** 2) * band(v, 0.3, 0.88, 0.06) * 0.55, c['mouth'] * 0.6); crease = np.maximum(crease, np.exp(-((c['eye'] - 1.03) / 0.09) ** 2) * 0.65)
        col = mix(col, col * 0.18, crease)
        return np.clip(col, 0, 1), np.dstack([sheen, np.clip(rough - 0.2 * sheen + 0.1 * e * cover + fine * 0.05, 0.12, 1), clear * (0.6 + 0.8 * smooth(0.55, 0.95, v))])
    return skin


def membrane(rgb, alpha, t, k, ray):
    base = np.asarray(rgb, float); return mix(base * 0.94, np.minimum(base * 1.1 + 0.03, 1), ray), alpha * (0.38 + ray * 1.15) * (1 - k * 0.32)


def guppy(u, v, c):
    q = counter(v, [.33, .33, .2, .35], [.55, .55, .42, .6], [.8, .8, .74, .5])
    q = mix(q, [.95, .42, .06, .45], smooth(.05, .22, fbm(u * 5, v * 2.4, 2, 4)) * smooth(.3, .5, u)); q = mix(q, [.06, .55, .85, 1], smooth(.05, .22, fbm(u * 4.2 + 9, v * 2.2, 2, 1)) * smooth(.25, .45, u))
    q = mix(q, [.1, .8, .6, 1], smooth(.12, .3, fbm(u * 7 + 3, v * 4, 2, 5)) * smooth(.25, .4, u) * .7); return mix(q, [.05, .05, .08, .2], smooth(.2, .3, fbm(u * 6 + 3, v * 3, 2, 7)))


def guppy_fin(part, t, k, ray):
    if part in ('pectoral', 'pelvic', 'anal'): return membrane([.85, .85, .75], .34, t, k, ray)
    c = mix([.92, .3, .04], [1, .7, .1], smooth(-.2, .35, fbm(t * 5 + 2, k * 4, 3, 6))); c = mix(c, [.03, .1, .38], smooth(.04, .18, fbm(t * 9, k * 8 + 4, 3, 2)) * .9)
    c = mix(c, [.03, .45, .8], (1 - smooth(.05, .32, k)) * .75); return c * (0.78 + .34 * ray)[..., None], .74 + ray * .2 - smooth(.9, 1, k) * .25


def betta(u, v, c):
    head = 1 - smooth(-.03, .02, c['gill']); n = fbm(u * 8, v * 5, 3, 2)
    q = mix([.01, .07, .4, .95], [.03, .22, .68, 1], np.clip(.45 + n + (c['rnd'] - .5) * .5, 0, 1)); q = mix(q, [.05, .55, .72, 1], smooth(0, .35, n) * .55 * band(v, .2, .75, .15)); q = mix(q, [.045, .03, .045, .25], head * .88)
    return mix(q, [.42, .02, .05, .35], band(v, .5, .8, .08) * band(c['gill'], -.05, -.015, .02) * .8)


def betta_fin(part, t, k, ray):
    if part == 'pectoral': return membrane([.6, .66, .8], .32, t, k, ray)
    n = fbm(t * 6, k * 3, 3, 3); red = np.clip(smooth(.32, .8, k + n * .3) * (1.4 if part == 'pelvic' else 1), 0, 1)
    c = mix([.015, .11, .55], [.66, .015, .06], red); c = mix(c, [.05, .5, .85], (1 - smooth(.1, .5, k)) * .35 * (1 - ray)); return c * (.62 + ray * .62)[..., None], .84 - k * .16 + ray * .14


def angelfish(u, v, c):
    q = counter(v, [.52, .47, .33, .5], [.76, .77, .72, .85], [.88, .88, .84, .75], .34, .8); q = mix(q, [.74, .52, .16, .45], (1 - smooth(.05, .3, v)) * band(u, .05, .5, .1) * .6); w = fbm(u * 3, v * 3, 3, 5) * .03
    bar = lambda at, wide: band(u + w, at - wide, at + wide, .012); dark = np.maximum.reduce([bar(.155 + (v - .45) * .05, .016), bar(.46, .032) * .96, bar(.745, .038), bar(.96, .02)])
    return mix(q, [.03, .032, .042, .35], dark)


def angelfish_fin(part, t, k, ray):
    if part == 'pelvic': return mix([.8, .84, .87], [.95, .97, 1], ray), 0 * t + .92
    if part == 'pectoral': return membrane([.9, .9, .88], .28, t, k, ray)
    s = .32 * smooth(.6, .9, np.sin(k * 14)) if part == 'caudal' else band(t, .5, .78, .07) * .9 + .24 * smooth(.5, .9, np.sin(k * 26 + t * 6)); l = .78 + (.05 - .78) * s
    return np.dstack([l, l * .99, l * .95]), .46 + ray * .3 + s * .3 - k * .14


def danio(u, v, c):
    q = counter(v, [.4, .36, .17, .45], [.9, .8, .46, .9], [.92, .91, .86, .75], .2, .86); s = np.sin((v - .17) * np.pi * 2 * 5.1)
    q = mix(q, [.03, .07, .34, .7], smooth(-.15, .3, s) * smooth(.12, .24, u) * band(v, .16, .83, .03)); return mix(q, [.8, .78, .74, .85], (1 - smooth(-.03, 0, c['gill'])) * smooth(.4, .6, v) * .7)


def danio_fin(part, t, k, ray):
    if part not in ('caudal', 'anal'): return membrane([.88, .86, .7], .36, t, k, ray)
    s = smooth(-.1, .35, np.sin(t * np.pi * 9) if part == 'caudal' else np.sin(k * np.pi * 5 + 1)); return mix([.92, .82, .48], [.05, .1, .38], s), .4 + s * .26 + ray * .2 - k * .12


def cory(u, v, c):
    q = counter(v, [.24, .2, .12, .4], [.56, .44, .28, .55], [.84, .69, .56, .2], .28, .7); q = mix(q, [.2, .4, .24, 1], band(v, .14, .52, .14) * band(u, .22, .78, .14) * .62); q = mix(q, [.8, .4, .16, .55], (1 - smooth(.1, .2, v)) * band(u, .18, .4, .05) * .85)
    return mix(q, [.12, .1, .06, .2], smooth(.1, .5, fbm(u * 60, v * 26, 3, 4)) * .35 * (1 - smooth(.55, .7, v)))


def oto(u, v, c):
    q = counter(v, [.42, .36, .22, .2], [.62, .54, .36, .3], [.93, .9, .83, .2], .3, .62); q = mix(q, [.09, .07, .045, .1], band(v + fbm(u * 9, v, 2, 3) * .04, .42, .56, .03) * smooth(.02, .1, u)); q = mix(q, [.1, .08, .05, .1], band(u, .94, 1, .02) * band(v, .2, .8, .1))
    return mix(q, [.17, .135, .075, .1], smooth(.02, .3, fbm(u * 16, v * 9, 4, 8)) * (1 - smooth(.36, .46, v)) * .75)


def cherrybarb(u, v, c):
    n = fbm(u * 6, v * 4, 3, 3); q = counter(v, [.36, .08, .05, .35], [.82, .09, .05, .5], [.9, .32, .2, .45], .3, .86); q = mix(q, [.09, .025, .025, .2], band(v + n * .06, .4, .52, .035) * smooth(.02, .06, u) * .84); return mix(q, [.95, .6, .3, .7], band(v, .3, .38, .03) * .45)


def harlequin(u, v, c):
    q = counter(v, [.6, .25, .1, .4], [.94, .48, .26, .7], [.95, .8, .7, .65], .3, .8); q = mix(q, [.9, .76, .62, .85], (1 - smooth(.12, .34, u)) * band(v, .3, .9, .1) * .8); t = np.clip((u - .47) / .5, 0, 1); top = .24 + .19 * t; low = .8 - .24 * t ** .7
    q = mix(q, [1, .62, .3, .8], band(v, top - .06, low + .05, .05) * band(u, .42, .9, .06) * .45); return mix(q, [.02, .026, .06, .55], band(v, top, low, .02) * smooth(.455, .478, u + (v - .5) * .09))


def harlequin_fin(part, t, k, ray):
    if part not in ('caudal', 'dorsal', 'anal'): return membrane([.92, .84, .74], .32, t, k, ray)
    c = mix([.98, .3, .1], [1, .62, .34], smooth(.2, .9, k)); edge = (1 - smooth(.04, .16, np.minimum(t, 1 - t))) if part == 'caudal' else 1 - smooth(.04, .16, t)
    c = mix(c, [.85, .12, .06], edge * .6); return c, .34 + ray * .34 - k * .2 + edge * .16


def gourami(u, v, c):
    s = np.sin((u * 13.5 - np.abs(v - .45) * 2.6 + fbm(u * 4, v * 4, 3, 3) * .7) * np.pi * 2); q = mix([.84, .14, .035, .45], [.08, .62, .8, 1], smooth(-.05, .4, s + (c['rnd'] - .5) * .5 * c['cover']))
    q = mix(q, [.35, .14, .07, .35], (1 - smooth(.05, .2, v)) * .55); q = mix(q, [.05, .42, .72, 1], (1 - smooth(-.03, .02, c['gill'])) * smooth(.5, .66, v) * .9); return mix(q, [.74, .22, .08, .4], (1 - smooth(-.07, 0, c['gill'])) * (1 - smooth(.45, .6, v)) * .8)


def gourami_fin(part, t, k, ray):
    if part == 'pelvic': return mix([.92, .34, .08], [1, .55, .2], k), 0 * t + .95
    if part == 'pectoral': return membrane([.9, .85, .8], .26, t, k, ray)
    s = smooth(0, .45, np.sin(t * 60 + k * 14 + fbm(t * 8, k * 5, 2, 3) * 3)); c = mix([.12, .5, .72], [.92, .17, .035], np.clip(s + smooth(.84, .95, k), 0, 1)); return c * (.82 + .26 * ray)[..., None], .6 + ray * .28


def spots(x, y, seed=0):
    """Distances to the nearest and second nearest of scattered points."""
    i, j = np.floor(x), np.floor(y); a = np.full(x.shape, 9.); b = a.copy()
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            p, q = i + di, j + dj; h = lambda s: np.mod(np.sin(p * 127.1 + q * 311.7 + s + seed) * 43758.5453, 1); d = np.hypot(p + h(0) - x, q + h(19.3) - y); b = np.where(d < a, a, np.minimum(b, d)); a = np.minimum(a, d)
    return a, b


def pleco(u, v, c):
    a, b = spots(u * 17, v * 9, 2); n = fbm(u * 5, v * 5, 3, 3); q = mix([.5, .39, .21, .1], [.12, .09, .055, .14], smooth(.04, .26, b - a)); return mix(mix(q, [.22, .17, .1, .06], np.clip(.25 + n * .8, 0, .8)), [.64, .55, .4, .05], smooth(.62, .8, v) * .6)


def pleco_fin(part, t, k, ray):
    a, _ = spots(t * 8, k * 8, 4); d = smooth(.5, .24, a); return mix([.46, .36, .2], [.1, .075, .045], d) * (.86 + ray * .3)[..., None], 0 * t + .94


def barred(light, dark, freq, tilt, alpha):
    def f(part, t, k, ray): s = smooth(.05, .55, np.sin(k * freq + t * tilt)); return mix(light, dark, s), alpha + ray * .3 + s * .16 - k * .12
    return f


flat = lambda s: 0 * s
even = lambda length, r=0.12: lambda t: length * (1 - r * np.abs(t * 2 - 1) ** 3)
fins = lambda **k: k


def mk(**k):
    d = dict(droop=flat, scale_height=0.0008, mouth=dict(v=0.45, slope=1.4, len=0.04), gill=0.236); d.update(k); return d


_tetra = dict(caudal=dict(spread=0.60, len=fork(0.225, 0.56)), adipose=0.84, pectoral=dict(s=0.262, y=-0.05, len=0.12, width=0.52, down=0.42, at=0.82, out=0.34), pelvic=dict(s=0.47, len=0.095, width=0.55, down=0.72, at=0.3, out=0.16), rays=dict(caudal=19, dorsal=11, anal=24, pectoral=11, pelvic=8, adipose=1), dorsal=dict(a=0.49, b=0.62, len=tri(0.135, 0.4), sweep=(0.42, 0.95)), anal=dict(a=0.62, b=0.86, len=tri(0.105, 0.3), sweep=(0.55, 0.95)))
_snout = lambda s: 0.004 * (1 - smooth(0, 0.16, s))
_rays = lambda c, d, a, p=11, v=7: dict(caudal=c, dorsal=d, anal=a, pectoral=p, pelvic=v, adipose=1)

SPECIES = {
    'cardinal': mk(trunk=0.8, section=2.12, droop=_snout, scales=(34, 11), mouth=dict(v=0.43, slope=1.5, len=0.04),
        profile=[[0, .008, .009, .007], [.012, .0215, .021, .0165], [.035, .0365, .034, .0265], [.08, .055, .051, .037], [.14, .072, .070, .0455], [.22, .088, .089, .051], [.33, .100, .105, .054], [.45, .101, .109, .0515], [.58, .088, .094, .043], [.72, .063, .064, .030], [.84, .045, .043, .0195], [.93, .0385, .036, .0135], [1, .042, .0395, .008]],
        eye=dict(s=0.112, y=0.012, r=0.031, bulge=0.36), skin=tetra_skin(False), fin=tetra_fin, **_tetra),
    'neon': mk(trunk=0.8, section=2.1, droop=_snout, scales=(33, 10), mouth=dict(v=0.43, slope=1.5, len=0.04),
        profile=[[0, .008, .009, .007], [.012, .0225, .021, .017], [.035, .039, .035, .027], [.08, .058, .052, .037], [.14, .076, .070, .045], [.22, .091, .088, .051], [.34, .102, .105, .055], [.48, .102, .107, .052], [.64, .081, .081, .038], [.8, .051, .048, .022], [.92, .038, .036, .014], [1, .042, .04, .008]],
        eye=dict(s=0.114, y=0.013, r=0.0315, bulge=0.36), skin=tetra_skin(True), fin=neon_fin, **_tetra),
    'guppy': mk(trunk=0.6, section=2.15, scales=(27, 9), gill=0.25, mouth=dict(v=0.3, slope=1.6, len=0.035),
        profile=[[0, .012, .004, .006], [.04, .026, .02, .02], [.14, .044, .042, .034], [.28, .058, .066, .041], [.42, .063, .07, .04], [.58, .055, .053, .031], [.76, .044, .04, .02], [1, .04, .038, .009]],
        eye=dict(s=0.13, y=0.011, r=0.02, bulge=0.36), caudal=dict(spread=0.88, len=lambda t: 0.4 * (1 - 0.1 * np.abs(t * 2 - 1) ** 2), ruffle=0.022, rise=1.15, curl=0.05), dorsal=dict(a=0.5, b=0.62, len=lambda t: 0.13 * (0.65 + t * 0.75), sweep=(0.9, 1.25), ruffle=0.008), anal=dict(a=0.56, b=0.66, len=tri(0.07, 0.5), sweep=(0.7, 0.9)),
        pectoral=dict(s=0.27, y=-0.008, len=0.08, width=0.65, down=0.2, at=0.9, out=0.34), pelvic=dict(s=0.42, len=0.055, width=0.5, down=0.7, at=0.3, out=0.16), rays=_rays(22, 8, 8), skin=painted(guppy, 0.25), fin=guppy_fin),
    'betta': mk(trunk=0.56, section=2.2, scales=(29, 10), gill=0.255, scale_height=0.0011, mouth=dict(v=0.36, slope=1.7, len=0.04),
        profile=[[0, .012, .006, .008], [.04, .026, .024, .024], [.14, .044, .046, .038], [.3, .062, .066, .044], [.46, .068, .068, .042], [.64, .064, .06, .034], [.82, .054, .05, .023], [1, .05, .048, .011]],
        eye=dict(s=0.135, y=0.009, r=0.0165, bulge=0.36), caudal=dict(spread=1.28, len=lambda t: 0.44 * (0.94 + 0.06 * np.sin(t * 9)), ruffle=0.03, rise=0.9, curl=-0.05), dorsal=dict(a=0.5, b=0.8, len=lambda t: 0.2 * (0.55 + 0.75 * np.sin(t * 2.2)), sweep=(0.55, 1.05), ruffle=0.017), anal=dict(a=0.36, b=0.97, len=lambda t: 0.13 + 0.17 * t ** 0.8, sweep=(0.35, 0.95), ruffle=0.02),
        pectoral=dict(s=0.29, y=-0.012, len=0.085, width=0.65, down=0.2, at=0.9, out=0.34), pelvic=dict(s=0.27, len=0.19, width=0.14, down=0.95, at=0.32, out=0.16, thread=0.5), rays=_rays(17, 11, 24, 11, 3), skin=painted(betta, 0.05, 0.5, 0.46), fin=betta_fin),
    'angelfish': mk(trunk=0.72, section=1.75, scales=(40, 21), gill=0.262, scale_height=0.0007, mouth=dict(v=0.42, slope=1.2, len=0.05),
        profile=[[0, .01, .01, .006], [.04, .045, .035, .018], [.12, .105, .09, .034], [.24, .19, .165, .046], [.38, .265, .24, .05], [.52, .28, .262, .046], [.66, .225, .215, .036], [.8, .125, .125, .023], [.9, .07, .07, .015], [1, .066, .064, .008]],
        eye=dict(s=0.155, y=0.02, r=0.028, bulge=0.34), caudal=dict(spread=0.55, len=lambda t: 0.26 * (1 + 0.28 * np.abs(t * 2 - 1) ** 6), rise=1.1, curl=0.04),
        dorsal=dict(a=0.36, b=0.87, len=lambda t: np.where(t < .62, .09 + .33 * np.clip(t / .62, 0, 1) ** 1.5, .42 - .29 * smooth(.62, 1, t)), sweep=(0.55, 1.1)), anal=dict(a=0.42, b=0.88, len=lambda t: np.where(t < .55, .1 + .36 * np.clip(t / .55, 0, 1) ** 1.4, .46 - .33 * smooth(.55, 1, t)), sweep=(0.5, 1.1)),
        pectoral=dict(s=0.33, y=-0.03, len=0.13, width=0.5, down=0.25, at=0.9, out=0.34), pelvic=dict(s=0.34, len=0.5, width=0.035, down=0.95, at=0.3, out=0.1, thread=0.9), rays=_rays(17, 26, 28, 11, 1), skin=painted(angelfish, 0.08, 0.2, 0.44), fin=angelfish_fin),
    'danio': mk(trunk=0.81, section=2.15, scales=(33, 9), gill=0.22, mouth=dict(v=0.34, slope=2.0, len=0.035),
        profile=[[0, .01, .003, .005], [.04, .024, .022, .018], [.14, .045, .05, .034], [.28, .062, .076, .043], [.44, .068, .084, .043], [.6, .063, .07, .036], [.78, .048, .048, .024], [.92, .036, .035, .014], [1, .038, .037, .008]],
        eye=dict(s=0.105, y=0.007, r=0.023, bulge=0.36), caudal=dict(spread=0.56, len=fork(0.2, 0.44)), dorsal=dict(a=0.56, b=0.69, len=tri(0.1, 0.55), sweep=(0.65, 0.95)), anal=dict(a=0.6, b=0.83, len=tri(0.09, 0.42), sweep=(0.5, 0.85)), barbels=[(0.03, -0.014, 0.012, 0.05, -0.6, -0.8)],
        pectoral=dict(s=0.24, y=-0.03, len=0.11, width=0.48, down=0.35, at=0.85, out=0.34), pelvic=dict(s=0.46, len=0.075, width=0.5, down=0.7, at=0.3, out=0.16), rays=_rays(19, 9, 15), skin=painted(danio, 0.08, 0.2, 0.44), fin=danio_fin),
    'cory': mk(trunk=0.8, section=2.4, belly=0.55, scales=(24, 2), scale_height=0.0022, gill=0.25, mouth=dict(v=0.66, slope=0.6, len=0.035),
        profile=[[0, .012, .012, .012], [.04, .05, .035, .036], [.12, .1, .06, .07], [.24, .148, .078, .092], [.36, .165, .085, .094], [.52, .134, .082, .077], [.7, .096, .068, .05], [.86, .064, .052, .027], [1, .062, .056, .011]],
        eye=dict(s=0.16, y=0.062, r=0.023, bulge=0.4), caudal=dict(spread=0.6, len=fork(0.2, 0.4)), dorsal=dict(a=0.3, b=0.5, len=tri(0.185, 0.36), sweep=(0.38, 0.95)), anal=dict(a=0.68, b=0.8, len=tri(0.095, 0.5), sweep=(0.6, 0.9)), adipose=0.86, barbels=[(0.012, -0.012, 0.014, 0.075, 0.35, -1), (0.02, -0.014, 0.022, 0.06, -0.2, -1)],
        pectoral=dict(s=0.24, y=-0.05, len=0.155, width=0.5, down=0.5, at=0.85, out=0.42), pelvic=dict(s=0.46, len=0.09, width=0.6, down=0.7, at=0.4, out=0.5), rays=_rays(14, 8, 7, 9, 6), skin=painted(cory, 0.03, 0.5, 0.5, 0.012, 0.28), fin=barred([.82, .66, .46], [.62, .46, .3], 11, 2, .3)),
    'oto': mk(trunk=0.82, section=2.3, belly=0.8, scales=(26, 4), scale_height=0.0013, gill=0.24, mouth=dict(v=0.7, slope=0.4, len=0.03),
        profile=[[0, .01, .018, .022], [.04, .034, .03, .045], [.14, .068, .036, .064], [.28, .092, .042, .071], [.42, .093, .043, .064], [.6, .07, .04, .045], [.8, .044, .034, .024], [1, .038, .034, .009]],
        eye=dict(s=0.17, y=0.032, r=0.021, bulge=0.42), caudal=dict(spread=0.5, len=fork(0.18, 0.24)), dorsal=dict(a=0.36, b=0.5, len=tri(0.145, 0.4), sweep=(0.4, 0.95)), anal=dict(a=0.62, b=0.7, len=tri(0.07, 0.6), sweep=(0.6, 0.9)),
        pectoral=dict(s=0.25, y=-0.034, len=0.14, width=0.5, down=0.25, at=0.88, out=0.42), pelvic=dict(s=0.42, len=0.09, width=0.55, down=0.7, at=0.4, out=0.5), rays=_rays(14, 8, 6, 8, 6), skin=painted(oto, 0.08, 0.4, 0.56, 0.01, 0.24), fin=barred([.8, .72, .52], [.22, .17, .1], 15, 3, .3)),
    'cherrybarb': mk(trunk=0.8, section=2.2, scales=(23, 8), scale_height=0.0012, mouth=dict(v=0.48, slope=1.3, len=0.035),
        profile=[[0, .008, .006, .005], [.04, .03, .026, .021], [.14, .062, .057, .04], [.28, .092, .087, .052], [.42, .104, .096, .053], [.58, .092, .084, .044], [.76, .062, .056, .028], [.9, .044, .041, .016], [1, .046, .043, .009]],
        eye=dict(s=0.125, y=0.014, r=0.024, bulge=0.36), caudal=dict(spread=0.6, len=fork(0.205, 0.46)), dorsal=dict(a=0.42, b=0.58, len=tri(0.15, 0.55), sweep=(0.45, 0.85)), anal=dict(a=0.66, b=0.77, len=tri(0.1, 0.55), sweep=(0.5, 0.85)), barbels=[(0.02, -0.012, 0.012, 0.03, -0.5, -0.9)],
        pectoral=dict(s=0.25, y=-0.04, len=0.105, width=0.5, down=0.35, at=0.85, out=0.34), pelvic=dict(s=0.46, len=0.095, width=0.55, down=0.7, at=0.3, out=0.16), rays=_rays(18, 9, 7), skin=painted(cherrybarb, 0.08, 0.5, 0.48), fin=barred([.92, .16, .08], [.74, .06, .04], 5, 2, .42)),
    'harlequin': mk(trunk=0.79, section=2.05, scales=(26, 10), mouth=dict(v=0.42, slope=1.4, len=0.04),
        profile=[[0, .006, .006, .004], [.04, .034, .03, .02], [.13, .078, .07, .038], [.26, .118, .112, .05], [.4, .14, .132, .053], [.55, .124, .118, .045], [.72, .08, .078, .029], [.88, .046, .045, .015], [1, .046, .044, .008]],
        eye=dict(s=0.125, y=0.014, r=0.0285, bulge=0.36), caudal=dict(spread=0.62, len=fork(0.215, 0.52)), dorsal=dict(a=0.44, b=0.57, len=tri(0.16, 0.45), sweep=(0.5, 0.95)), anal=dict(a=0.62, b=0.76, len=tri(0.11, 0.45), sweep=(0.55, 0.9)),
        pectoral=dict(s=0.26, y=-0.045, len=0.11, width=0.48, down=0.4, at=0.85, out=0.34), pelvic=dict(s=0.47, len=0.09, width=0.5, down=0.7, at=0.3, out=0.16), rays=_rays(19, 9, 11), skin=painted(harlequin, 0.14, 0.22, 0.46), fin=harlequin_fin),
    'gourami': mk(trunk=0.79, section=1.85, scales=(29, 14), scale_height=0.001, gill=0.262, mouth=dict(v=0.38, slope=1.5, len=0.04),
        profile=[[0, .01, .008, .006], [.04, .042, .04, .02], [.13, .092, .098, .038], [.26, .142, .16, .05], [.4, .168, .188, .052], [.56, .158, .178, .046], [.74, .122, .13, .034], [.9, .076, .078, .019], [1, .066, .066, .009]],
        eye=dict(s=0.13, y=0.018, r=0.026, bulge=0.36), caudal=dict(spread=0.72, len=even(0.21, 0.14), curl=0.05), dorsal=dict(a=0.3, b=0.93, len=lambda t: .07 + .105 * t ** .9 * (1 - .5 * smooth(.86, 1, t)), sweep=(0.5, 1.05), ruffle=0.004), anal=dict(a=0.3, b=0.95, len=lambda t: .055 + .09 * t ** .9 * (1 - .5 * smooth(.86, 1, t)), sweep=(0.4, 1.0), ruffle=0.004),
        pectoral=dict(s=0.27, y=-0.02, len=0.125, width=0.5, down=0.2, at=0.9, out=0.34), pelvic=dict(s=0.25, len=0.46, width=0.02, down=0.95, at=0.3, out=0.16, thread=1), rays=_rays(16, 24, 28, 10, 1), skin=painted(gourami, 0.04, 0.4, 0.46, 0.01), fin=gourami_fin),
    'pleco': mk(trunk=0.76, section=2.35, belly=0.88, scales=(27, 5), scale_height=0.0024, gill=0.27, mouth=dict(v=0.8, slope=0.2, len=0.02),
        profile=[[0, .008, .018, .026], [.05, .04, .03, .065], [.16, .082, .036, .098], [.3, .112, .04, .108], [.44, .106, .042, .092], [.62, .076, .042, .06], [.8, .05, .036, .034], [.92, .04, .032, .02], [1, .042, .034, .011]],
        eye=dict(s=0.2, y=0.062, r=0.0135, bulge=0.45), caudal=dict(spread=0.62, len=lambda t: 0.24 * (0.7 + 0.42 * t - 0.25 * np.sin(t * np.pi)), rise=1.1, curl=0.05), dorsal=dict(a=0.32, b=0.62, len=lambda t: 0.215 * (0.95 - t * 0.38), sweep=(0.42, 1.0)), anal=dict(a=0.72, b=0.78, len=tri(0.08, 0.6), sweep=(0.7, 0.95)), adipose=0.88,
        pectoral=dict(s=0.25, y=-0.03, len=0.21, width=0.5, down=0.12, at=0.9, out=0.42), pelvic=dict(s=0.46, len=0.13, width=0.6, down=0.7, at=0.4, out=0.5), rays=_rays(16, 12, 5, 7, 6), skin=painted(pleco, 0, 0.5, 0.66, 0.012, 0.3), fin=pleco_fin),
}
