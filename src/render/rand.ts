// Deterministic randomness and value noise for procedural geometry and textures.

export type Rng = () => number;

export function rng(seed: number): Rng {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise in [-1, 1]. A positive `wrap` makes x and y tile with that period. */
export function noise3(x: number, y: number, z: number, wrap = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const m = (n: number) => (wrap ? ((n % wrap) + wrap) % wrap : n);
  const x0 = m(xi), x1 = m(xi + 1), y0 = m(yi), y1 = m(yi + 1);
  const a = lerp(lerp(hash3(x0, y0, zi), hash3(x1, y0, zi), u), lerp(hash3(x0, y1, zi), hash3(x1, y1, zi), u), v);
  const b = lerp(lerp(hash3(x0, y0, zi + 1), hash3(x1, y0, zi + 1), u), lerp(hash3(x0, y1, zi + 1), hash3(x1, y1, zi + 1), u), v);
  return lerp(a, b, w) * 2 - 1;
}

export function fbm(x: number, y: number, z: number, octaves = 4, gain = 0.5, wrap = 0): number {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise3(x, y, z + i * 17.3, wrap); n += a;
    x *= 2; y *= 2; z *= 2; a *= gain; wrap *= 2;
  }
  return s / n;
}

/** Ridged noise in [0, 1], sharp along its crests. */
export function ridged(x: number, y: number, z: number, octaves = 4): number {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < octaves; i++) {
    const r = 1 - Math.abs(noise3(x, y, z + i * 9.1));
    s += a * r * r; n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5;
  }
  return s / n;
}

/** Cellular noise: distance to the nearest and second nearest feature point. */
export function worley(x: number, y: number, z: number): [number, number] {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let f1 = 9, f2 = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, cz = zi + k;
    const dx = cx + hash3(cx, cy, cz) - x, dy = cy + hash3(cx + 71, cy, cz) - y, dz = cz + hash3(cx, cy + 37, cz) - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [Math.sqrt(f1), Math.sqrt(f2)];
}
