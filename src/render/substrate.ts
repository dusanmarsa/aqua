import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { WetMaterial } from './wet';
import { fbm, rng, smooth } from './rand';
import { GRAINS, grainTextures } from './textures';
import type { SubstrateId, TankDims } from './types';
import type { Water } from './water';
import { passDetail, view } from './detail';

const { texture, positionWorld, vec2, float, mix, normalMap, mx_noise_float, vec3, uniform, attribute, color } = tsl;

/** Height of the bare substrate: banked towards the back, with low dunes. */
export function substrateHeight(t: TankDims, x: number, z: number): number {
  const back = smooth(t.d * 0.42, -t.d * 0.5, z);
  const dunes = fbm(x * 0.42 + 3, z * 0.5, 1.7, 3) * 0.16;
  const slope = (x / t.w) * 0.1;
  return 0.42 + back * t.h * 0.1 + dunes * (0.4 + back) + slope;
}

export class Substrate {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private stones?: THREE.InstancedMesh;
  private algae = uniform(0) as N;
  private cache = new Map<SubstrateId, THREE.MeshStandardNodeMaterial>();
  kind: SubstrateId = 'sand';

  constructor(private dims: TankDims, private water: Water) {
    this.mesh = new THREE.Mesh(this.buildGeometry());
    this.mesh.receiveShadow = true;
    this.mesh.name = 'substrate';
    this.group.add(this.mesh);
  }

  private buildGeometry(): THREE.BufferGeometry {
    const { w, d } = this.dims, nx = 220, nz = Math.round((220 * d) / w);
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const e = 0.01, hw = w / 2 - e, hd = d / 2 - e;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = -hw + (2 * hw * i) / nx, z = -hd + (2 * hd * j) / nz;
      pos.push(x, substrateHeight(this.dims, x, z), z); uv.push(x, z);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    // The cut face you see through each pane.
    const skirt = (n: number, at: (k: number) => [number, number], flip: boolean) => {
      const base = pos.length / 3;
      for (let k = 0; k <= n; k++) {
        const [x, z] = at(k / n), y = substrateHeight(this.dims, x, z), along = Math.abs(x) >= hw ? z : x;
        pos.push(x, y, z, x, 0.001, z); uv.push(along, y + 7, along, 7);
      }
      for (let k = 0; k < n; k++) { const a = base + k * 2; if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    };
    skirt(nx, (k) => [-hw + 2 * hw * k, hd], false);
    skirt(nx, (k) => [-hw + 2 * hw * k, -hd], true);
    skirt(nz, (k) => [hw, -hd + 2 * hd * k], true);
    skirt(nz, (k) => [-hw, -hd + 2 * hd * k], false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  private material(kind: SubstrateId): THREE.MeshStandardNodeMaterial {
    const hit = this.cache.get(kind);
    if (hit) return hit;
    const g = GRAINS[kind], t = grainTextures(kind);
    const m = new WetMaterial({ roughness: g.roughness, metalness: 0 });
    const uv = tsl.uv().div(g.tile);
    const other = vec2(uv.y.mul(0.73).add(0.31), uv.x.mul(-0.73).add(0.17));
    const pick = mx_noise_float(vec3(positionWorld.xz.mul(1.3), 2)).mul(1.6).add(0.5).clamp(0, 1);
    const base = mix(texture(t.map, uv).rgb, texture(t.map, other).rgb, pick);
    const patch = mx_noise_float(vec3(positionWorld.xz.mul(0.7), 5)).mul(0.13).add(1);
    // The cut face behind the front pane gets darker and damper with depth.
    const cut = tsl.normalGeometry.y.oneMinus().clamp(0, 1).mul(mix(float(0.5), float(0.22), tsl.smoothstep(0.55, 0.05, positionWorld.y)));
    const tone = float(0.86).mul(cut.mul(1.5).oneMinus().max(0.3));
    m.colorNode = mix(base.mul(patch).mul(tone), base.mul(vec3(0.5, 0.62, 0.32)), this.algae.mul(0.35)) as N;
    m.normalNode = normalMap(mix(texture(t.normal, uv), texture(t.normal, other), pick), vec2(1, 1)) as N;
    this.water.submerge(m);
    this.cache.set(kind, m);
    return m;
  }

  setKind(kind: SubstrateId, amount: number) {
    this.kind = kind;
    this.mesh.material = this.material(kind);
    this.scatterStones(amount);
  }

  setAlgae(v: number) { this.algae.value = v; }

  /** Loose grains on top give the surface a real silhouette. */
  private scatterStones(amount: number) {
    if (this.stones) { this.group.remove(this.stones); this.stones.geometry.dispose(); (this.stones.material as THREE.Material).dispose(); this.stones.dispose(); this.stones = undefined; }
    const g = GRAINS[this.kind], r = rng(99), { w, d } = this.dims;
    const fine = this.kind === 'sand', size = fine ? 0.03 : g.grain;
    const count = Math.round(amount * Math.min(9000, (w * d * (fine ? 5 : this.kind === 'gravel' ? 130 : 170))));
    if (!count) return;
    // A rounded pebble, then a rough one for mirrors and the view from further away.
    const round = new THREE.IcosahedronGeometry(0.5, 1).attributes.position.array, rough = new THREE.IcosahedronGeometry(0.5, 0).attributes.position.array, all = new Float32Array(round.length + rough.length); all.set(round); all.set(rough, round.length);
    const geo = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(all, 3), v = new THREE.Vector3(); geo.setAttribute('position', p);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + fbm(v.x * 2, v.y * 2, v.z * 2, 2) * 0.3); p.setXYZ(i, v.x, v.y * 0.72, v.z); }
    // Pebbles are smooth: their normals point away from the middle.
    const normals = new Float32Array(all.length); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.y *= 1.9; v.normalize().toArray(normals, i * 3); } geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    const tint = new Float32Array(count * 3), c = new THREE.Color();
    const m = new WetMaterial({ roughness: g.roughness * 0.9 });
    const mesh = new THREE.InstancedMesh(geo, m, count);
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const x = (r() - 0.5) * (w - 0.08), z = (r() - 0.5) * (d - 0.08), s = size * (0.55 + r() * r() * (fine ? 2.4 : 1.1));
      o.position.set(x, substrateHeight(this.dims, x, z) + s * 0.12, z);
      o.rotation.set(r() * 6, r() * 6, r() * 6); o.scale.set(s, s * (0.7 + r() * 0.5), s * (0.7 + r() * 0.5)); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const q = g.palette[(r() * g.palette.length) | 0], l = 0.75 + r() * 0.4;
      c.setRGB((q[0] / 255) * l, (q[1] / 255) * l, (q[2] / 255) * l, THREE.SRGBColorSpace);
      tint.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    m.colorNode = mix(attribute('tint', 'vec3'), attribute('tint', 'vec3').mul(color(0x7f9e52)), this.algae.mul(float(0.35))) as N;
    this.water.submerge(m);
    mesh.receiveShadow = true; passDetail(mesh, round.length / 3, () => view.camera!.position.z < d / 2 + 5);
    this.stones = mesh;
    this.group.add(mesh);
  }
}
