// Procedural tiling textures, generated once on the CPU.
import * as THREE from 'three/webgpu';
import { clamp, fbm, hash3, noise3, smooth } from './rand';
import type { SubstrateId } from './types';

type RGB = [number, number, number];

function dataTexture(data: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Tangent space normals from a tiling height field; alpha keeps the height. */
function normalsFrom(h: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    out[i] = (-dx * l * 0.5 + 0.5) * 255; out[i + 1] = (-dy * l * 0.5 + 0.5) * 255; out[i + 2] = (l * 0.5 + 0.5) * 255;
    out[i + 3] = clamp(at(x, y)) * 255;
  }
  return out;
}

export interface GrainStyle {
  /** Side of one texture tile, dm. */ tile: number;
  /** Grain diameter, dm. */ grain: number;
  palette: RGB[];
  /** Height variation inside a grain. */ rough: number;
  bump: number;
  roughness: number;
}

export const GRAINS: Record<SubstrateId, GrainStyle> = {
  sand: { tile: 0.95, grain: 0.0068, palette: [[214, 192, 156], [226, 208, 176], [198, 172, 134], [236, 222, 196], [178, 150, 114]], rough: 0.1, bump: 1.6, roughness: 0.92 },
  coarse: { tile: 1.6, grain: 0.02, palette: [[196, 176, 146], [214, 200, 176], [166, 142, 110], [228, 218, 200], [138, 118, 94], [186, 160, 124]], rough: 0.15, bump: 2.6, roughness: 0.85 },
  gravel: { tile: 2.6, grain: 0.085, palette: [[142, 132, 118], [176, 164, 146], [112, 104, 96], [196, 186, 168], [128, 108, 88], [92, 88, 86], [160, 138, 112]], rough: 0.2, bump: 5, roughness: 0.62 },
  volcanic: { tile: 2.0, grain: 0.04, palette: [[46, 42, 42], [62, 54, 52], [34, 32, 34], [78, 62, 56], [54, 50, 52]], rough: 0.55, bump: 3.6, roughness: 0.95 },
  soil: { tile: 2.0, grain: 0.042, palette: [[58, 42, 32], [72, 53, 40], [44, 32, 25], [84, 62, 46], [52, 40, 33]], rough: 0.25, bump: 4, roughness: 0.94 },
};

interface Grain { map: THREE.DataTexture; normal: THREE.DataTexture }
const grains = new Map<SubstrateId, Grain>();
/** Painted once per substrate and shared by every tank after that. */
export function grainTextures(id: SubstrateId): Grain { let g = grains.get(id); if (!g) grains.set(id, (g = paintGrain(id))); return g; }

function paintGrain(id: SubstrateId, size = 1024): Grain {
  const g = GRAINS[id];
  const n = Math.max(8, Math.round(g.tile / g.grain));
  const seed = id.length * 31;
  const cells = n * n;
  const px = new Float32Array(cells), py = new Float32Array(cells), pr = new Float32Array(cells), pl = new Float32Array(cells), pc = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    const x = i % n, y = (i / n) | 0;
    px[i] = hash3(x, y, seed) * 0.86 + 0.07; py[i] = hash3(x, y, seed + 1) * 0.86 + 0.07;
    pr[i] = 0.52 + hash3(x, y, seed + 2) * 0.42; pl[i] = 0.78 + hash3(x, y, seed + 3) * 0.44;
    pc[i] = (hash3(x, y, seed + 4) * g.palette.length) | 0;
  }
  const color = new Uint8Array(size * size * 4), h = new Float32Array(size * size);
  const step = n / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * step, v = y * step, cx = u | 0, cy = v | 0;
    let best = 0, top = -Infinity;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = ((cy + j + n) % n) * n + ((cx + i + n) % n);
      const dx = cx + i + px[c] - u, dy = cy + j + py[c] - v;
      const r = pr[c], d = (dx * dx + dy * dy) / (r * r);
      // The grain whose dome is highest here hides the others.
      const dome = d < 1 ? Math.sqrt(1 - d) * r + pl[c] * 0.25 : -d;
      if (dome > top) { top = dome; best = c; }
    }
    const o = (y * size + x) * 4;
    const hh = clamp(top / 1.2) + noise3(u * 3, v * 3, seed) * g.rough * 0.25;
    h[y * size + x] = hh;
    const p = g.palette[pc[best]], shade = pl[best] * (0.42 + 0.58 * smooth(-0.1, 0.6, hh)) * (1 + noise3(u * 2.3, v * 2.3, 4) * g.rough * 0.5);
    color[o] = clamp(p[0] * shade, 0, 255); color[o + 1] = clamp(p[1] * shade, 0, 255); color[o + 2] = clamp(p[2] * shade, 0, 255); color[o + 3] = 255;
  }
  return { map: dataTexture(color, size, true), normal: dataTexture(normalsFrom(h, size, g.bump * (size / 1024)), size, false) };
}

let rock: THREE.DataTexture | undefined;
/** Mineral micro relief: r fine height, g pores, b speckle. */
export function rockDetail(): THREE.DataTexture {
  if (rock) return rock;
  const size = 512, d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * 8, v = (y / size) * 8, i = (y * size + x) * 4;
    d[i] = clamp(fbm(u, v, 3, 5, 0.62, 8) * 0.8 + 0.5) * 255;
    d[i + 1] = clamp(fbm(u * 2, v * 2, 9, 3, 0.5, 16) * 0.9 + 0.5) * 255;
    d[i + 2] = hash3(x >> 1, y >> 1, 5) * 255;
    d[i + 3] = 255;
  }
  return (rock = dataTexture(d, size, false));
}

let bark: THREE.DataTexture | undefined;
/** Weathered wood grain; the texture's v axis runs along the branch. */
export function woodDetail(): THREE.DataTexture {
  if (bark) return bark;
  const size = 512, d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * 16, v = (y / size) * 4, i = (y * size + x) * 4;
    const warp = fbm(u * 0.5, v, 2, 3, 0.5, 8) * 0.9;
    const wrapU = (((u + warp) % 16) + 16) % 16;
    const line = Math.abs(noise3(wrapU * 2, v * 0.5, 7, 32));
    const fine = noise3(wrapU * 6, v, 3, 96);
    d[i] = clamp(0.25 + smooth(0, 0.35, line) * 0.6 + fine * 0.16) * 255;
    d[i + 1] = clamp(fbm(u * 0.5, v * 2, 11, 3, 0.5, 8) * 0.7 + 0.5) * 255;
    d[i + 2] = hash3(x, y >> 3, 5) * 255; d[i + 3] = 255;
  }
  return (bark = dataTexture(d, size, false));
}

let scales: THREE.DataTexture | undefined;
/** Overlapping fish scales, one per tile row pair: rg slope, b edge darkness, a sheen variation. */
export function scaleTile(): THREE.DataTexture {
  if (scales) return scales;
  const size = 256, rep = 4, h = new Float32Array(size * size), d = new Uint8Array(size * size * 4), id = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * rep, v = (y / size) * rep;
    // Rows overlap like roof tiles: the free edge points to the tail (+u).
    let top = -1, who = 0;
    for (let row = -1; row <= 2; row++) for (let col = -2; col <= 1; col++) {
      const r = Math.floor(v * 2) / 2 + row * 0.5, odd = Math.round(r * 2) & 1;
      const cu = Math.floor(u) + col + (odd ? 0.5 : 0), dx = u - cu, dy = (v - r) * 1.7;
      if (dx < 0 || dx > 1.15) continue;
      const e = Math.hypot(Math.max(0, dx - 0.45) / 0.68, dy);
      if (e < 1) { const z = 2 - dx * 0.8 - e * e * 0.25; if (z > top) { top = z; who = hash3(((Math.floor(cu) % rep) + rep) % rep, ((Math.round(r * 2) % 8) + 8) % 8, 3); } }
    }
    h[y * size + x] = top < 0 ? 0.4 : top * 0.5; id[y * size + x] = who;
  }
  const nm = normalsFrom(h, size, 5);
  for (let i = 0; i < size * size; i++) {
    d[i * 4] = nm[i * 4]; d[i * 4 + 1] = nm[i * 4 + 1];
    d[i * 4 + 2] = clamp(h[i] * 1.05) * 255; d[i * 4 + 3] = id[i] * 255;
  }
  return (scales = dataTexture(d, size, false));
}

