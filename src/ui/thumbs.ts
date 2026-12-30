// Catalogue pictures, drawn on the CPU from the same meshes and skins the tank uses.
import * as THREE from 'three/webgpu';
import { FISH_MODELS, FIN_COLUMNS, PART, buildFish, paintFins, paintSkin } from '../render/fishModels';
import { fishAsset } from '../render/fishAssets';
import { buildInvert } from '../render/inverts';
import { hardscapeGeometry } from '../render/hardscape';
import { plantPreview } from '../render/plants';
import { GRAINS } from '../render/textures';
import type { SubstrateId } from '../render/types';

type Shade = (i0: number, i1: number, i2: number, a: number, b: number, c: number, out: Float32Array) => void;
interface Mesh { pos: ArrayLike<number>; idx: ArrayLike<number>; shade: Shade; soft?: boolean; flat?: boolean }
const W = 168, H = 104, SS = 2;

/** Orthographic z-buffered rasteriser. Colours are linear; alpha blends in submission order. */
function raster(meshes: Mesh[], yaw: number, pitch: number, pad = 0.08): HTMLCanvasElement {
  const w = W * SS, h = H * SS, rgb = new Float32Array(w * h * 4), depth = new Float32Array(w * h).fill(-1e9), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const view = meshes.map((m) => { const n = m.pos.length / 3, v = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], x1 = x * cy + z * sy, z1 = -x * sy + z * cy; v[i * 3] = x1; v[i * 3 + 1] = y * cp - z1 * sp; v[i * 3 + 2] = y * sp + z1 * cp; } return v; });
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const v of view) for (let i = 0; i < v.length; i += 3) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); }
  const k = Math.min((w * (1 - pad * 2)) / (x1 - x0), (h * (1 - pad * 2)) / (y1 - y0)), ox = w / 2 - ((x0 + x1) / 2) * k, oy = h / 2 + ((y0 + y1) / 2) * k, out = new Float32Array(4);
  meshes.forEach((m, mi) => {
    const v = view[mi];
    for (let t = 0; t < m.idx.length; t += 3) {
      const i = m.idx[t], j = m.idx[t + 1], l = m.idx[t + 2], ax = v[i * 3] * k + ox, ay = oy - v[i * 3 + 1] * k, bx = v[j * 3] * k + ox, by = oy - v[j * 3 + 1] * k, dx = v[l * 3] * k + ox, dy = oy - v[l * 3 + 1] * k;
      const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay); if (Math.abs(area) < 1e-6) continue;
      const ex = v[j * 3] - v[i * 3], ey = v[j * 3 + 1] - v[i * 3 + 1], ez = v[j * 3 + 2] - v[i * 3 + 2], fx = v[l * 3] - v[i * 3], fy = v[l * 3 + 1] - v[i * 3 + 1], fz = v[l * 3 + 2] - v[i * 3 + 2];
      let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const light = m.flat ? 1 : 0.34 + Math.max(0, ny * 0.82 + nz * 0.42 - nx * 0.22) * 0.95;
      const minX = Math.max(0, Math.floor(Math.min(ax, bx, dx))), maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, dx))), minY = Math.max(0, Math.floor(Math.min(ay, by, dy))), maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, dy)));
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5, c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area, b = ((px - ax) * (dy - ay) - (dx - ax) * (py - ay)) / area, a = 1 - b - c;
        if (a < -0.001 || b < -0.001 || c < -0.001) continue;
        const z = v[i * 3 + 2] * a + v[j * 3 + 2] * b + v[l * 3 + 2] * c, q = y * w + x; if (z < depth[q]) continue;
        m.shade(i, j, l, a, b, c, out); const al = out[3]; if (al < 0.01) continue;
        if (!m.soft) depth[q] = z;
        for (let e = 0; e < 3; e++) rgb[q * 4 + e] = out[e] * light * al + rgb[q * 4 + e] * (1 - al); rgb[q * 4 + 3] = al + rgb[q * 4 + 3] * (1 - al);
      }
    }
  });
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, im = g.createImageData(W, H), s = (x: number) => 255 * Math.pow(Math.min(1, Math.max(0, x)), 1 / 2.2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, gg = 0, b = 0, a = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const q = ((y * SS + j) * w + x * SS + i) * 4; r += rgb[q]; gg += rgb[q + 1]; b += rgb[q + 2]; a += rgb[q + 3]; }
    const o = (y * W + x) * 4; if (a > 0) { im.data[o] = s(r / a); im.data[o + 1] = s(gg / a); im.data[o + 2] = s(b / a); im.data[o + 3] = (a / (SS * SS)) * 255; }
  }
  g.putImageData(im, 0, 0); return cv;
}

const byVertex = (col: ArrayLike<number>, gain = 1): Shade => (i, j, l, a, b, c, o) => { for (let e = 0; e < 3; e++) o[e] = (col[i * 3 + e] * a + col[j * 3 + e] * b + col[l * 3 + e] * c) * gain; o[3] = 1; };
const lin = (x: number) => Math.pow(x / 255, 2.2);

/** Reads a loaded texture back at a given size. */
function texels(t: THREE.Texture, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(t.image as CanvasImageSource, 0, 0, w, h); return g.getImageData(0, 0, w, h).data;
}

function fish(id: string): HTMLCanvasElement {
  const m = FISH_MODELS[id], a = fishAsset(id), g = a ?? buildFish(m);
  let sd: ArrayLike<number>, fd: ArrayLike<number>;
  if (a) { sd = texels(a.skin, 256, 96); const c = texels(a.paint, 384, 64), r = texels(a.rays, 384, 64); for (let i = 0; i < c.length; i += 4) c[i + 3] = r[i + 1]; fd = c; } else { sd = paintSkin(m, 256, 96).image.data as Uint8Array; fd = paintFins(m, 384, 64).image.data as Uint8Array; }
  const full = (geo: THREE.BufferGeometry) => (geo.index!.array as Uint32Array).subarray(0, geo.userData.full ?? geo.index!.count);
  const look = (geo: THREE.BufferGeometry, f: (u: number, v: number, part: number, o: Float32Array) => void): Shade => { const uv = geo.attributes.uv.array, part = geo.attributes.part.array; return (i, j, l, a, b, c, o) => f(uv[i * 2] * a + uv[j * 2] * b + uv[l * 2] * c, uv[i * 2 + 1] * a + uv[j * 2 + 1] * b + uv[l * 2 + 1] * c, part[i * 4], o); };
  const at = (w: number, h: number, u: number, v: number) => (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))) * 4;
  const iris = new THREE.Color(m.eye.iris), columns: Record<number, number> = { [PART.caudal]: 0, [PART.dorsal]: 1, [PART.anal]: 2, [PART.pectoral]: 3, [PART.pelvic]: 4, [PART.barbel]: 4, [PART.adipose]: 5 };
  const body = look(g.body, (u, v, part, o) => { if (part === PART.eye) { const k = u < 0.45 ? 0.01 : u < 0.8 ? 1 : 0.05; o[0] = iris.r * k; o[1] = iris.g * k; o[2] = iris.b * k; } else { const q = at(256, 96, u, v); o[0] = lin(sd[q]) * 1.35; o[1] = lin(sd[q + 1]) * 1.35; o[2] = lin(sd[q + 2]) * 1.35; } o[3] = 1; });
  const fin = look(g.fins, (u, v, part, o) => { const q = at(384, 64, ((columns[part] ?? 5) + u * 0.92 + 0.04) / FIN_COLUMNS, v); o[0] = lin(fd[q]) * 1.2; o[1] = lin(fd[q + 1]) * 1.2; o[2] = lin(fd[q + 2]) * 1.2; o[3] = Math.min(1, (fd[q + 3] / 255) * 1.2); });
  const B = { pos: g.body.attributes.position.array, idx: full(g.body), shade: body }, F = { pos: g.fins.attributes.position.array, idx: full(g.fins), shade: fin, soft: true, flat: true };
  return raster([B, F], 0.22, 0.1, 0.05);
}

const plain = (g: THREE.BufferGeometry, yaw: number, pitch: number, gain: number) => { const n = g.attributes.position.count; return raster([{ pos: g.attributes.position.array, idx: g.index ? g.index.array : Array.from({ length: n }, (_, i) => i), shade: byVertex(g.attributes.color.array, gain) }], yaw, pitch); };

function draw(kind: string, id: string): HTMLCanvasElement {
  if (kind === 'animal') return FISH_MODELS[id] ? fish(id) : plain(buildInvert(id).geometry, 0.35, 0.2, 1.5);
  if (kind === 'hardscape') return plain(hardscapeGeometry(id, 1), 0.4, 0.28, 2.1);
  const p = plantPreview(id); return raster([{ pos: p.pos, idx: p.idx, shade: byVertex(p.col, 1.25) }], 0.5, id === 'montecarlo' || id === 'frogbit' ? 0.6 : 0.16);
}

const done = new Map<string, string>(), queue: [string, (url: string) => void][] = []; let running = false;
function pump() {
  const job = queue.shift(); if (!job) { running = false; return; }
  running = true; const [key, ok] = job;
  if (!done.has(key)) { const [k, id] = key.split('/'); done.set(key, draw(k, id).toDataURL()); }
  ok(done.get(key)!); setTimeout(pump, 12);
}
/** One picture at a time, so opening a catalogue never stalls the tank. */
export function thumb(kind: 'animal' | 'plant' | 'hardscape', id: string, ok: (url: string) => void): string | undefined { const key = `${kind}/${id}`, hit = done.get(key); if (!hit) { queue.push([key, ok]); if (!running) { running = true; setTimeout(pump, 0); } } return hit; }

export function swatch(id: SubstrateId): string { const p = GRAINS[id].palette, c = (i: number, a = 1) => `rgb(${p[i % p.length].map((x) => Math.round(x * a)).join(' ')})`; return `radial-gradient(circle at 30% 35%, ${c(1)} 0 18%, transparent 19%) 0 0/9px 9px, radial-gradient(circle at 70% 60%, ${c(3)} 0 20%, transparent 21%) 0 0/7px 7px, radial-gradient(circle at 55% 25%, ${c(2)} 0 22%, transparent 23%) 0 0/11px 11px, ${c(0, 0.85)}`; }
