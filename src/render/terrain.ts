// Turns the hardscape meshes into what the simulation needs: a distance field and height maps.
import * as THREE from 'three/webgpu';
import { CAP, type Terrain } from '../sim/protocol';
import { substrateHeight } from './substrate';
import type { TankDims } from './types';

const GX = 64, GY = 40, GZ = 40, HX = 96, HZ = 64;
const FAR = 1e6;

/** Exact 1D squared distance transform (Felzenszwalb and Huttenlocher), in place along a stride. */
function pass(f: Float32Array, start: number, stride: number, n: number, v: Int32Array, z: Float32Array, tmp: Float32Array) {
  for (let i = 0; i < n; i++) tmp[i] = f[start + i * stride];
  let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (tmp[q] + q * q - (tmp[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (tmp[q] + q * q - (tmp[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; f[start + q * stride] = (q - v[k]) * (q - v[k]) + tmp[v[k]]; }
}

export function buildTerrain(t: TankDims, solids: { mesh: THREE.Mesh; hollow: boolean }[], leafy: { x: number; y: number; z: number; q: number }[]): Terrain {
  const cell = Math.max(t.w / GX, t.h / GY, t.d / GZ);
  const dims: [number, number, number] = [Math.min(GX, Math.ceil(t.w / cell)), Math.min(GY, Math.ceil(t.h / cell)), Math.min(GZ, Math.ceil(t.d / cell))];
  const [nx, ny, nz] = dims, d = new Float32Array(nx * ny * nz).fill(FAR);
  const hmap = new Float32Array(CAP.hmap), layer = HX * HZ;
  for (let j = 0; j < HZ; j++) for (let i = 0; i < HX; i++) {
    const h = substrateHeight(t, (i / (HX - 1) - 0.5) * t.w, (j / (HZ - 1) - 0.5) * t.d);
    hmap[j * HX + i] = h; hmap[layer + j * HX + i] = h;
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hides: number[] = [];
  const mark = (x: number, y: number, z: number) => {
    const i = Math.floor((x + t.w / 2) / cell), j = Math.floor(y / cell), k = Math.floor((z + t.d / 2) / cell);
    if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) d[(k * ny + j) * nx + i] = 0;
    const u = Math.round((x / t.w + 0.5) * (HX - 1)), v = Math.round((z / t.d + 0.5) * (HZ - 1));
    if (u >= 0 && v >= 0 && u < HX && v < HZ && y > hmap[v * HX + u]) hmap[v * HX + u] = Math.min(y, t.h - 1);
  };
  const spacing = Math.min(cell, t.w / HX, t.d / HZ) * 0.8;
  for (const { mesh, hollow } of solids) {
    mesh.updateMatrixWorld(true);
    const g = mesh.geometry, p = g.attributes.position, ix = g.index!, m = mesh.matrixWorld;
    const world = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).applyMatrix4(m); world.set([a.x, a.y, a.z], i * 3); }
    for (let f = 0; f < ix.count; f += 3) {
      a.fromArray(world, ix.getX(f) * 3); b.fromArray(world, ix.getX(f + 1) * 3); c.fromArray(world, ix.getX(f + 2) * 3);
      const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / spacing));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; mark(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v); }
    }
    const box = new THREE.Box3().setFromObject(mesh), mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const ground = substrateHeight(t, mid.x, mid.z);
    if (hollow) hides.push(mid.x, ground + size.y * 0.32, mid.z, 1.4);
    else if (size.y > 0.7) {
      const back = Math.max(-t.d / 2 + 0.35, box.min.z - 0.25);
      hides.push(mid.x, ground + size.y * 0.3, back, 0.8, mid.x + size.x * 0.3, ground + 0.35, mid.z, 0.6);
    }
  }
  // Whatever open water cannot reach is the inside of a stone.
  const open = new Uint8Array(d.length), queue = new Int32Array(d.length);
  let head = 0, tail = 0;
  const visit = (i: number) => { if (!open[i] && d[i] !== 0) { open[i] = 1; queue[tail++] = i; } };
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) visit((k * ny + ny - 1) * nx + i);
  while (head < tail) {
    const q = queue[head++], i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / (nx * ny));
    if (i > 0) visit(q - 1); if (i < nx - 1) visit(q + 1);
    if (j > 0) visit(q - nx); if (j < ny - 1) visit(q + nx);
    if (k > 0) visit(q - nx * ny); if (k < nz - 1) visit(q + nx * ny);
  }
  for (let i = 0; i < d.length; i++) if (!open[i]) d[i] = 0;
  const most = Math.max(nx, ny, nz) + 1, v = new Int32Array(most), z = new Float32Array(most + 1), tmp = new Float32Array(most);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) pass(d, (k * ny + j) * nx, 1, nx, v, z, tmp);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) pass(d, k * ny * nx + i, nx, ny, v, z, tmp);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pass(d, j * nx + i, nx * ny, nz, v, z, tmp);
  const grid = new Float32Array(CAP.grid);
  for (let i = 0; i < d.length; i++) grid[i] = Math.min(6, Math.sqrt(d[i]) * cell - cell * 0.35);
  for (const p of leafy) hides.push(p.x, p.y, p.z, p.q);
  return { grid, dims, cell, hmap, hdims: [HX, HZ], hides: new Float64Array(hides.slice(0, CAP.hides * 4)) };
}
