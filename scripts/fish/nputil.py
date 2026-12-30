import numpy as np


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (np.asarray(b, float) - a), 0, 1); return t * t * (3 - 2 * t)


def band(x, lo, hi, soft):
    return smooth(lo - soft, lo + soft, x) * (1 - smooth(hi - soft, hi + soft, x))


def mix(a, b, t):
    t = np.asarray(t, float); t = t[..., None] if t.ndim == 2 else t
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


def noise(x, y, seed=0):
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); i, j = np.floor(x), np.floor(y); f, g = x - i, y - j
    h = lambda a, b: np.mod(np.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453, 1)
    f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
    return ((h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g) * 2 - 1


def fbm(x, y, octaves=3, seed=0):
    s, a = 0, 0.5
    for o in range(octaves): s = s + a * noise(x * 2 ** o, y * 2 ** o, seed + o); a *= 0.5
    return s


def pchip(xs, ys, x):
    """Monotone cubic interpolation, so outlines never overshoot."""
    h = np.diff(xs); d = np.diff(ys) / h; m = np.zeros(len(xs)); m[0] = d[0] * 1.3; same = d[:-1] * d[1:] > 0
    m[1:-1][same] = 2 * d[:-1][same] * d[1:][same] / (d[:-1][same] + d[1:][same])
    x = np.clip(x, xs[0], xs[-1]); i = np.clip(np.searchsorted(xs, x, side='right') - 1, 0, len(h) - 1); t = (x - xs[i]) / h[i]
    return (2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h[i] * m[i] + (3 * t**2 - 2 * t**3) * ys[i + 1] + (t**3 - t**2) * h[i] * m[i + 1]
