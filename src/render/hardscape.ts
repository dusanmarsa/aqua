// Procedural rocks, wood and shelters. Each builder returns indexed geometry with baked colour.
import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { tsl, type N } from './tsl';
import { WetMaterial } from './wet';
import { clamp, fbm, lerp, noise3, ridged, rng, smooth, worley, type Rng } from './rand';
import { rockDetail, woodDetail } from './textures';
import type { HardscapeId } from './types';
import type { Water } from './water';

const { texture, positionLocal, positionView, normalView, normalLocal, normalWorld, vec3, float, mix, uniform, attribute, uv, Fn, dFdx, dFdy, abs, pow, sign, cross, dot, normalize, mx_noise_float, smoothstep, faceDirection } = tsl;

export interface HardscapeInfo { id: HardscapeId; name: string; group: 'rock' | 'wood'; note: string; wood: number; hollow?: boolean }
export const HARDSCAPE: HardscapeInfo[] = [
  { id: 'dragon', name: 'Dragon stone', group: 'rock', note: 'Clay rock with deep pits', wood: 0 },
  { id: 'seiryu', name: 'Seiryu stone', group: 'rock', note: 'Blue-grey with calcite veins', wood: 0 },
  { id: 'lava', name: 'Lava rock', group: 'rock', note: 'Porous, good for bacteria', wood: 0 },
  { id: 'slate', name: 'Slate', group: 'rock', note: 'Flat, layered plates', wood: 0 },
  { id: 'river', name: 'River stones', group: 'rock', note: 'Smooth, tumbled group', wood: 0 },
  { id: 'cave', name: 'Rock cave', group: 'rock', note: 'A hollow fish can enter', wood: 0, hollow: true },
  { id: 'ceramic', name: 'Ceramic pipe', group: 'rock', note: 'Terracotta hiding place', wood: 0, hollow: true },
  { id: 'driftwood', name: 'Driftwood', group: 'wood', note: 'Heavy trunk, tints water', wood: 1 },
  { id: 'spider', name: 'Spider wood', group: 'wood', note: 'Wiry, branching roots', wood: 0.6 },
  { id: 'branch', name: 'Branch', group: 'wood', note: 'One long, forked limb', wood: 0.45 },
  { id: 'roots', name: 'Root arch', group: 'wood', note: 'Arching roots to swim under', wood: 0.8 },
];
export const hardscapeInfo = (id: string) => HARDSCAPE.find((h) => h.id === id)!;

type Shade = (x: number, y: number, z: number, relief: number) => [number, number, number];

function sphere(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  return mergeVertices(g, 1e-5);
}

/** Pushes a sphere along its radius by `radius`, scales it, then paints it. */
function sculpt(detail: number, size: [number, number, number], radius: (x: number, y: number, z: number) => [number, number], shade: Shade): THREE.BufferGeometry {
  const g = sphere(detail), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), [r, relief] = radius(x, y, z);
    p.setXYZ(i, x * r * size[0], y * r * size[1], z * r * size[2]);
    const s = shade(x * r, y * r, z * r, relief);
    c.setRGB(clamp(s[0]), clamp(s[1]), clamp(s[2]), THREE.SRGBColorSpace); col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const rockBuilders: Record<string, (r: Rng, s: number) => THREE.BufferGeometry> = {
  dragon: (r, s) => sculpt(44, [0.78 + r() * 0.3, 0.72 + r() * 0.35, 0.58 + r() * 0.2], (x, y, z) => {
    const big = fbm(x * 1.2 + s, y * 1.2, z * 1.2, 3) * 0.42;
    const [a] = worley(x * 2.3 + s, y * 2.3, z * 2.3), [b] = worley(x * 5.2, y * 5.2 + s, z * 5.2);
    const pit = smooth(0.5, 0.12, a) * 0.3 + smooth(0.42, 0.12, b) * 0.1;
    return [1 + big - pit + fbm(x * 7, y * 7, z * 7 + s, 3) * 0.05, pit * 3];
  }, (x, y, z, pit) => {
    const n = fbm(x * 2.2 + s, y * 2.2, z * 2.2, 4), l = 0.95 - pit * 0.55 + n * 0.25;
    return [lerp(0.56, 0.5, smooth(-0.2, 0.4, n)) * l, lerp(0.41, 0.44, smooth(-0.2, 0.4, n)) * l, lerp(0.25, 0.33, smooth(-0.2, 0.4, n)) * l];
  }),
  seiryu: (r, s) => sculpt(44, [0.82 + r() * 0.35, 0.72 + r() * 0.5, 0.58 + r() * 0.2], (x, y, z) => {
    const lean = y * 0.6 + x * 0.35;
    const a = ridged(x * 1.05 + s, y * 0.8, z * 1.05, 4), layers = Math.abs(noise3(lean * 6 + s, x * 0.8, z * 0.8));
    const edge = 1 - Math.max(Math.abs(x + 0.2 * z), Math.abs(y * 0.9), Math.abs(z - 0.2 * x)) * 0.3;
    const rel = a * 0.55 - layers * 0.1;
    return [edge * (0.72 + rel * 0.95) + fbm(x * 8, y * 8, z * 8, 2) * 0.03, a];
  }, (x, y, z, a) => {
    const vein = smooth(0.05, 0.0, Math.abs(noise3(x * 2.1 + s, y * 2.6 + x, z * 2.1))) * smooth(-0.1, 0.25, noise3(x + s, y, z + 5));
    const l = 0.6 + a * 0.62 + fbm(x * 4, y * 4, z * 4 + s, 3) * 0.24;
    return [lerp(0.33 * l, 0.8, vein), lerp(0.375 * l, 0.81, vein), lerp(0.415 * l, 0.8, vein)];
  }),
  lava: (r, s) => sculpt(46, [0.72 + r() * 0.25, 0.62 + r() * 0.3, 0.62 + r() * 0.2], (x, y, z) => {
    const [a] = worley(x * 4.4 + s, y * 4.4, z * 4.4), [b] = worley(x * 8.6, y * 8.6 + s, z * 8.6);
    const pore = smooth(0.46, 0.16, a) * 0.11 + smooth(0.44, 0.15, b) * 0.055;
    return [1 + fbm(x * 1.5 + s, y * 1.5, z * 1.5, 3) * 0.5 - pore, pore * 8];
  }, (x, y, z, pore) => {
    const red = smooth(-0.25, 0.35, fbm(x * 1.6, y * 1.6 + s, z * 1.6, 3)), l = 1 - pore * 0.6 + fbm(x * 9, y * 9, z * 9, 2) * 0.25;
    return [lerp(0.22, 0.4, red) * l, lerp(0.19, 0.2, red) * l, lerp(0.19, 0.16, red) * l];
  }),
  slate: (r, s) => {
    const plates: THREE.BufferGeometry[] = [], n = 3 + ((r() * 3) | 0);
    let y = 0;
    for (let k = 0; k < n; k++) {
      const th = 0.09 + r() * 0.09, sx = (1.15 - k * 0.14) * (0.8 + r() * 0.35), sz = (0.78 - k * 0.09) * (0.8 + r() * 0.3), q = s + k * 7;
      const g = sculpt(30, [sx, th, sz], (x, yy, z) => {
        const flat = Math.pow(Math.pow(Math.abs(x), 3.2) + Math.pow(Math.abs(yy), 7) + Math.pow(Math.abs(z), 3.2), -1 / 4.2);
        const rim = fbm(Math.atan2(z, x) * 1.6 + q, 0.5, 2, 4) * 0.24 + noise3(yy * 9 + q, x * 2, z * 2) * 0.035;
        const cleft = Math.floor((fbm(x * 1.4 + q, z * 1.4, 3, 2) + 1) * 4) * 0.02;
        return [flat * (1 + rim * (1 - Math.abs(yy) * 0.6)) + cleft * Math.abs(yy), cleft];
      }, (x, yy, z) => { const l = 0.82 + fbm(x * 3 + q, yy * 8, z * 3, 4) * 0.42; return [0.235 * l, 0.265 * l, 0.29 * l]; });
      g.rotateX((r() - 0.5) * 0.14); g.rotateZ((r() - 0.5) * 0.16); g.rotateY((r() - 0.5) * 1.1);
      g.translate((r() - 0.5) * 0.3, y + th * 0.8, (r() - 0.5) * 0.2);
      y += th * 1.72; plates.push(g);
    }
    return mergeGeometries(plates)!;
  },
  river: (r, s) => {
    const parts: THREE.BufferGeometry[] = [], n = 5 + ((r() * 4) | 0);
    const tones: [number, number, number][] = [[0.46, 0.44, 0.41], [0.56, 0.5, 0.42], [0.36, 0.37, 0.38], [0.62, 0.58, 0.52], [0.42, 0.34, 0.29], [0.3, 0.33, 0.32]];
    for (let k = 0; k < n; k++) {
      const size = k === 0 ? 0.55 : 0.16 + r() * 0.26, q = s + k * 13, tone = tones[(r() * tones.length) | 0], band = r() < 0.4;
      const g = sculpt(18, [size * (1 + r() * 0.4), size * (0.55 + r() * 0.2), size * (0.8 + r() * 0.3)], (x, y, z) => [1 + fbm(x * 0.9 + q, y * 0.9, z * 0.9, 2) * 0.24, 0], (x, y, z) => {
        const l = 0.9 + fbm(x * 3 + q, y * 3, z * 3, 3) * 0.24 + noise3(x * 22, y * 22, z * 22) * 0.1, b = band ? smooth(0.07, 0.02, Math.abs(y * 0.8 + x * 0.3 + fbm(x + q, y, z, 2) * 0.2 - 0.1)) * 0.35 : 0;
        return [tone[0] * l + b, tone[1] * l + b, tone[2] * l + b];
      });
      const a = r() * 6.28, d = k === 0 ? 0 : 0.42 + r() * 0.55;
      g.rotateY(r() * 6); g.rotateZ((r() - 0.5) * 0.3); g.translate(Math.cos(a) * d, size * 0.3, Math.sin(a) * d * 0.75); parts.push(g);
    }
    return mergeGeometries(parts)!;
  },
  ceramic: (_r, s) => {
    const len = 1.7, R = 0.56, th = 0.075, pts: THREE.Vector2[] = [];
    const push = (rad: number, y: number) => pts.push(new THREE.Vector2(rad, y));
    for (let i = 0; i <= 26; i++) push(R - th, len / 2 - (len * i) / 26);
    for (let i = 1; i < 8; i++) { const a = (i / 8) * Math.PI; push(R - th / 2 - Math.cos(a) * th / 2, -len / 2 - Math.sin(a) * th * 0.5); }
    for (let i = 0; i <= 26; i++) push(R + (i < 3 || i > 23 ? 0.035 : 0), -len / 2 + (len * i) / 26);
    for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI; push(R - th / 2 + Math.cos(a) * th / 2, len / 2 + Math.sin(a) * th * 0.5); }
    const g = mergeVertices(new THREE.LatheGeometry(pts, 72).deleteAttribute('uv').deleteAttribute('normal'), 1e-4), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + fbm(x * 3 + s, y * 3, z * 3, 3) * 0.018; p.setXYZ(i, x * k, y, z * k);
      const l = 0.92 + fbm(x * 2 + s, y * 2, z * 2, 4) * 0.35, pale = smooth(0.1, 0.5, fbm(x * 1.4, y * 1.4 + s, z * 1.4, 3)) * 0.25;
      c.setRGB(clamp(0.6 * l + pale * 0.3), clamp(0.31 * l + pale * 0.4), clamp(0.2 * l + pale * 0.4), THREE.SRGBColorSpace); col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.rotateX(Math.PI / 2); g.translate(0, R * 0.72, 0); g.computeVertexNormals();
    return g;
  },
  cave: (_r, s) => nets([64, 44, 56], [-1.5, -0.25, -1.25], [1.5, 1.45, 1.25], (x, y, z) => {
    const rough = fbm(x * 1.3 + s, y * 1.3, z * 1.3, 4) * 0.2 - ridged(x * 1.1, y * 1.4 + s, z * 1.1, 3) * 0.14;
    const outer = (Math.hypot(x / 1.2, (y + 0.1) / 1.12, z / 0.95) - 1) * 0.95 + rough + 0.05;
    const inner = (Math.hypot(x / 0.72, (y + 0.05) / 0.66, (z - 0.25) / 0.72) - 1) * 0.66 - rough * 0.4;
    const door = (Math.hypot((x - 0.1) / 0.5, (y + 0.05) / 0.56) - 1) * 0.5 + rough * 0.4;
    const cut = Math.min(inner, Math.max(door, -z));
    return Math.max(outer, -cut);
  }, (x, y, z) => {
    const n = fbm(x * 2 + s, y * 2, z * 2, 4), l = 0.85 + n * 0.45 + ridged(x * 2, y * 2, z * 2, 3) * 0.2;
    return [0.36 * l, 0.345 * l, 0.31 * l];
  }),
};

/** Naive surface nets over a signed distance function. */
function nets(n: [number, number, number], lo: number[], hi: number[], f: (x: number, y: number, z: number) => number, shade: (x: number, y: number, z: number) => [number, number, number]): THREE.BufferGeometry {
  const [nx, ny, nz] = n, sx = (hi[0] - lo[0]) / (nx - 1), sy = (hi[1] - lo[1]) / (ny - 1), sz = (hi[2] - lo[2]) / (nz - 1);
  const v = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const rim = i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1;
    v[at(i, j, k)] = rim ? 1 : f(lo[0] + i * sx, lo[1] + j * sy, lo[2] + k * sz);
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let px = 0, py = 0, pz = 0, m = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, w = (e >> 1) & 1;
      const a = ax === 0 ? [0, u, w] : ax === 1 ? [u, 0, w] : [u, w, 0], b = [a[0] + (ax === 0 ? 1 : 0), a[1] + (ax === 1 ? 1 : 0), a[2] + (ax === 2 ? 1 : 0)];
      const va = v[at(i + a[0], j + a[1], k + a[2])], vb = v[at(i + b[0], j + b[1], k + b[2])];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb); px += a[0] + (b[0] - a[0]) * t; py += a[1] + (b[1] - a[1]) * t; pz += a[2] + (b[2] - a[2]) * t; m++;
    }
    if (!m) continue;
    const x = lo[0] + (i + px / m) * sx, y = lo[1] + (j + py / m) * sy, z = lo[2] + (k + pz / m) * sz, q = shade(x, y, z);
    id[at(i, j, k)] = pos.length / 3; pos.push(x, y, z); c.setRGB(clamp(q[0]), clamp(q[1]), clamp(q[2]), THREE.SRGBColorSpace); col.push(c.r, c.g, c.b);
  }
  const quad = (a: number, b: number, d: number, e: number, flip: boolean) => { if (Math.min(a, b, d, e) < 0) return; if (flip) idx.push(a, b, d, a, d, e); else idx.push(a, d, b, a, e, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

interface Limb { pts: THREE.Vector3[]; r0: number; r1: number }

/** A wandering limb: direction drifts with noise and is pulled towards `bias`. */
function grow(r: Rng, from: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, r1: number, twist: number, bias: THREE.Vector3): Limb {
  const n = Math.max(8, Math.round(len * 14)), step = len / n, p = from.clone(), d = dir.clone().normalize(), pts = [p.clone()], q = r() * 100, f = 1.5 / Math.max(0.6, len) + 0.6;
  for (let i = 1; i <= n; i++) {
    const t = i * step * f;
    d.x += noise3(t, q, 0) * twist * step * 6 + bias.x * step; d.y += noise3(t, q, 9) * twist * step * 6 + bias.y * step; d.z += noise3(t, q, 21) * twist * step * 6 + bias.z * step;
    d.normalize(); p.addScaledVector(d, step); pts.push(p.clone());
  }
  return { pts, r0, r1 };
}

function sweep(l: Limb, seed: number, tone: [number, number, number], gnarl: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(l.pts), len = curve.getLength(), rings = Math.max(10, Math.round(len * 26)), seg = Math.max(9, Math.min(30, Math.round(l.r0 * 95) + 7));
  const frames = curve.computeFrenetFrames(rings), pos: number[] = [], uvs: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(), v = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, p = curve.getPointAt(t), N2 = frames.normals[i], B = frames.binormals[i];
    const flare = 1 + 0.55 * Math.exp(-t * len * 5), tip = Math.sqrt(clamp((1 - t) * len / (l.r1 * 1.6 + 0.01)));
    const base = lerp(l.r0, l.r1, Math.pow(t, 0.8)) * flare * tip;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), along = t * len;
      const twistA = a + along * 0.7;
      const groove = Math.abs(noise3(Math.cos(twistA) * 2.6 + seed, Math.sin(twistA) * 2.6, along * 0.9));
      const lump = fbm(ca * 0.9 + seed, sa * 0.9, along * 1.7, 3);
      const rad = base * (1 + lump * gnarl - (0.35 - Math.min(0.35, groove)) * 0.5);
      v.copy(p).addScaledVector(N2, ca * rad).addScaledVector(B, sa * rad);
      pos.push(v.x, v.y, v.z); uvs.push(Math.abs((2 * j) / seg - 1) * (0.12 + l.r0 * 1.5), along * 0.3);
      const s = (0.72 + smooth(0, 0.3, groove) * 0.42 + fbm(v.x * 2, v.y * 2, v.z * 2 + seed, 3) * 0.36);
      c.setRGB(clamp(tone[0] * s), clamp(tone[1] * s), clamp(tone[2] * s), THREE.SRGBColorSpace); col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // Close the shading seam where the ring meets itself.
  const nn = g.attributes.normal;
  for (let i = 0; i <= rings; i++) { const a = i * (seg + 1), b = a + seg; v.set(nn.getX(a) + nn.getX(b), nn.getY(a) + nn.getY(b), nn.getZ(a) + nn.getZ(b)).normalize(); nn.setXYZ(a, v.x, v.y, v.z); nn.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const at = (l: Limb, t: number) => l.pts[Math.min(l.pts.length - 1, Math.floor(t * (l.pts.length - 1)))].clone();
const heading = (l: Limb, t: number) => { const i = Math.min(l.pts.length - 2, Math.floor(t * (l.pts.length - 1))); return l.pts[i + 1].clone().sub(l.pts[i]).normalize(); };

/** A limb along a curve with natural wobble, for shapes that must reach a certain place. */
function arc(r: Rng, a: THREE.Vector3, bend: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, wobble: number): Limb {
  const c = new THREE.QuadraticBezierCurve3(a, bend, b), pts: THREE.Vector3[] = [], n = 9, k = r() * 100;
  for (let i = 0; i <= n; i++) { const t = i / n, w = wobble * Math.sin(Math.PI * Math.min(1, t * 1.4)); pts.push(c.getPoint(t).add(V(noise3(t * 4, k, 1) * w, noise3(t * 4, k, 7) * w, noise3(t * 4, k, 13) * w))); }
  return { pts, r0, r1 };
}

const woodBuilders: Record<string, (r: Rng, s: number) => THREE.BufferGeometry> = {
  driftwood: (r, s) => {
    const trunk = grow(r, V(-1.7, 0.12, 0), V(1, 0.34, (r() - 0.5) * 0.4), 3.6, 0.36, 0.13, 0.8, V(0, -0.02, 0)), limbs = [trunk];
    for (let i = 0; i < 6; i++) {
      const t = 0.18 + (i / 6) * 0.72, d = heading(trunk, t), side = V(d.x * 0.5 + (r() - 0.5) * 0.5, 0.35 + r() * 0.75, (i % 2 ? 1 : -1) * (0.45 + r() * 0.5));
      const l = grow(r, at(trunk, t), side, 0.7 + r() * 1.3, 0.15 - t * 0.05, 0.035, 1.5, V(0, 0.12, 0)); limbs.push(l);
      if (r() < 0.6) limbs.push(grow(r, at(l, 0.5), heading(l, 0.5).add(V((r() - 0.5) * 1.6, 0.3, (r() - 0.5) * 1.4)), 0.4 + r() * 0.5, 0.05, 0.016, 1.8, V(0, 0, 0)));
    }
    for (let i = 0; i < 3; i++) limbs.push(grow(r, at(trunk, 0.04 + i * 0.05), V(-0.5 + i * 0.2, -0.3, (i - 1) * 1.1), 0.8 + r() * 0.4, 0.17, 0.04, 1.2, V(0, -0.5, 0)));
    return mergeGeometries(limbs.map((l, i) => sweep(l, s + i, [0.4, 0.285, 0.19], i ? 0.22 : 0.42)))!;
  },
  spider: (r, s) => {
    const limbs: Limb[] = [], n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + r() * 0.5, up = i < 3 ? 1.1 + r() * 0.8 : 0.1 + r() * 0.7;
      const l = grow(r, V((r() - 0.5) * 0.25, 0.3 + r() * 0.15, (r() - 0.5) * 0.2), V(Math.cos(a), up, Math.sin(a) * 0.8), 1.5 + r() * 1.5, 0.12 + r() * 0.05, 0.018, 2.1, V(0, i < 3 ? 0.12 : -0.22, 0)); limbs.push(l);
      const twigs = 1 + ((r() * 3) | 0);
      for (let k = 0; k < twigs; k++) { const t = 0.35 + r() * 0.45; limbs.push(grow(r, at(l, t), heading(l, t).add(V((r() - 0.5) * 1.6, (r() - 0.2) * 0.9, (r() - 0.5) * 1.6)), 0.5 + r() * 0.8, 0.045, 0.01, 2.4, V(0, -0.05, 0))); }
    }
    return mergeGeometries(limbs.map((l, i) => sweep(l, s + i, [0.5, 0.34, 0.215], 0.28)))!;
  },
  branch: (r, s) => {
    const main = arc(r, V(-1.6, -0.05, 0.1), V(-0.5, 0.75 + r() * 0.3, 0.2 * (r() - 0.5)), V(1.7, 1.35 + r() * 0.5, (r() - 0.5) * 0.7), 0.17, 0.035, 0.16), limbs = [main];
    for (let i = 0; i < 6; i++) { const t = 0.2 + i * 0.12, l = grow(r, at(main, t), heading(main, t).add(V(0, 0.4 + r() * 0.5, (i % 2 ? 1 : -1) * (0.7 + r() * 0.4))), 0.6 + r() * 1.0, 0.075 - t * 0.04, 0.012, 1.5, V(0, 0.1, 0)); limbs.push(l); if (r() < 0.7) limbs.push(grow(r, at(l, 0.55), heading(l, 0.5).add(V((r() - 0.5), 0.2, (r() - 0.5))), 0.35 + r() * 0.4, 0.025, 0.007, 1.8, V(0, 0, 0))); }
    return mergeGeometries(limbs.map((l, i) => sweep(l, s + i, [0.36, 0.25, 0.17], 0.2)))!;
  },
  roots: (r, s) => {
    const top = V(0, 1.55, 0), stem = arc(r, V(-0.35, 1.45, 0), V(0.1, 1.75, 0), V(0.75, 2.2, -0.1), 0.24, 0.13, 0.05), limbs = [stem], n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + r() * 0.4, c = Math.cos(a), q = Math.sin(a) * 0.7, R = 1.15 + r() * 0.75;
      const l = arc(r, top.clone().add(V(c * 0.08 - 0.1, (r() - 0.5) * 0.12, q * 0.08)), V(c * R * 0.85, 1.75 - r() * 0.3, q * R * 0.85), V(c * R * 1.1, -0.3, q * R * 1.1), 0.13 + r() * 0.04, 0.035, 0.13); limbs.push(l);
      if (r() < 0.75) { const b = at(l, 0.45 + r() * 0.15), e = V(b.x + (r() - 0.5) * 0.9 + c * 0.35, -0.25, b.z + (r() - 0.5) * 0.8); limbs.push(arc(r, b, b.clone().lerp(e, 0.4).add(V(c * 0.2, 0.18, q * 0.2)), e, 0.055, 0.014, 0.1)); }
    }
    return mergeGeometries(limbs.map((l, i) => sweep(l, s + i, [0.39, 0.265, 0.175], 0.3)))!;
  },
};

const VARIANTS = 4;
const cache = new Map<string, THREE.BufferGeometry>();
export function hardscapeGeometry(kind: string, seed: number): THREE.BufferGeometry {
  const v = Math.floor(seed) % VARIANTS, key = `${kind}:${v}`;
  let g = cache.get(key);
  if (!g) {
    g = (rockBuilders[kind] ?? woodBuilders[kind])(rng(v * 101 + kind.length * 17 + 5), v * 11.7 + kind.length);
    g.computeBoundingBox(); g.computeBoundingSphere(); cache.set(key, g);
  }
  return g;
}

/** Tilts the shading normal by a height value, using screen derivatives. */
const bump = Fn(([h, k]: N[]) => {
  const px = dFdx(positionView), py = dFdy(positionView), nn = normalView;
  const r1 = cross(py, nn), r2 = cross(nn, px), det = dot(px, r1).mul(faceDirection);
  const g = sign(det).mul(dFdx(h).mul(r1).add(dFdy(h).mul(r2))).mul(k);
  return normalize(abs(det).mul(nn).sub(g));
});

export class HardscapeMaterials {
  readonly algae = uniform(0) as N;
  readonly rock: THREE.MeshStandardNodeMaterial;
  readonly wood: THREE.MeshStandardNodeMaterial;

  constructor(water: Water) {
    const film = (base: N, amount: N): N => {
      const n = mx_noise_float(positionLocal.mul(2.6)).mul(0.6).add(0.5);
      const cover = smoothstep(float(1).sub(this.algae), float(1.35).sub(this.algae), n.mul(0.55).add(normalWorld.y.mul(0.5).add(0.5).mul(0.6))).mul(amount);
      return mix(base, vec3(0.05, 0.11, 0.022).mul(n.mul(0.6).add(0.7)), cover);
    };
    const tex = rockDetail();
    const w0 = pow(abs(normalLocal), vec3(5)), w = w0.div(w0.x.add(w0.y).add(w0.z));
    const tri = (s: number) => texture(tex, positionLocal.zy.mul(s)).mul(w.x).add(texture(tex, positionLocal.xz.mul(s)).mul(w.y)).add(texture(tex, positionLocal.xy.mul(s)).mul(w.z));
    const d = tri(0.9), fine = tri(3.1);
    this.rock = new WetMaterial({ roughness: 0.86, metalness: 0 });
    const height = d.r.mul(0.65).add(fine.r.mul(0.35)).add(fine.g.mul(0.2)).toVar();
    const tone = d.r.mul(0.6).add(fine.g.mul(0.5)).add(0.46).mul(fine.b.mul(0.12).add(0.94));
    this.rock.colorNode = film(attribute('color', 'vec3').mul(tone), float(0.85));
    this.rock.normalNode = bump(height, float(0.045)) as N;
    this.rock.roughnessNode = d.g.mul(0.25).add(0.68) as N;
    water.submerge(this.rock);

    const grain = texture(woodDetail(), uv());
    this.wood = new WetMaterial({ roughness: 0.82, metalness: 0 });
    this.wood.colorNode = film(attribute('color', 'vec3').mul(grain.r.mul(0.95).add(0.42)).mul(grain.g.mul(0.4).add(0.8)), float(0.7));
    this.wood.roughnessNode = grain.g.mul(0.2).add(0.7) as N;
    water.submerge(this.wood);
  }

  for(kind: string): THREE.MeshStandardNodeMaterial { return hardscapeInfo(kind).group === 'wood' ? this.wood : this.rock; }
}
