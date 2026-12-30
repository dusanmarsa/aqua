// Everything small in the water: suspended motes, rising bubbles and food.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { WetMaterial, seeThrough } from './wet';
import * as L from '../sim/layout';
import { rng } from './rand';
import { waterline, type TankDims } from './types';
import type { Water } from './water';

const { attribute, positionGeometry, vec3, float, sin, fract, smoothstep, length, cameraViewMatrix, normalize, max, Fn, pow, dot, uv, positionWorld } = tsl;

/** Billboard corner offset in world space. */
const corner = (size: N): N => { const V = cameraViewMatrix; const right = vec3(V.element(0).x, V.element(1).x, V.element(2).x), up = vec3(V.element(0).y, V.element(1).y, V.element(2).y); return right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(size); };

function quads(cap: number, names: string[]): { geo: THREE.InstancedBufferGeometry; data: THREE.InstancedBufferAttribute[] } {
  const p = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.index = p.index; geo.setAttribute('position', p.attributes.position); geo.setAttribute('uv', p.attributes.uv); geo.setAttribute('normal', p.attributes.normal);
  const data = names.map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; });
  geo.instanceCount = cap;
  return { geo, data };
}

export class Motes {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  constructor(dims: TankDims, water: Water, cap = 700) {
    const { geo, data } = quads(cap, ['iMote']), r = rng(5);
    for (let i = 0; i < cap; i++) data[0].setXYZW(i, r(), r(), r(), r());
    const m = new THREE.NodeMaterial(), A = attribute('iMote', 'vec4'), t = water.time;
    seeThrough(m); m.blending = THREE.AdditiveBlending;
    const size = vec3(dims.w - 0.1, waterline(dims) - 0.5, dims.d - 0.1);
    m.positionNode = Fn(() => {
      const drift = vec3(t.mul(0.006).mul(A.w.add(0.4)), t.mul(-0.0035).mul(A.w), t.mul(0.003).mul(A.x.sub(0.5)));
      const f = fract(A.xyz.add(drift)), wob = vec3(sin(t.mul(0.4).add(A.w.mul(40))), sin(t.mul(0.31).add(A.x.mul(40))), sin(t.mul(0.27).add(A.y.mul(40)))).mul(0.07);
      const at = f.sub(vec3(0.5, 0, 0.5)).mul(size).add(vec3(0, 0.45, 0)).add(wob);
      return at.add(corner(A.w.mul(A.w).mul(0.016).add(0.0055)));
    })() as N;
    const d = length(uv().sub(0.5)).mul(2);
    m.colorNode = tsl.vec4(water.causticAt(positionWorld, 1.5).mul(0.6).add(0.3).mul(water.lamp).mul(vec3(0.8, 0.95, 0.85)).mul(smoothstep(1, 0.1, d)).mul(water.turbidity.mul(0.35).add(0.16)), 1) as N;
    this.geo = geo; this.mesh = new THREE.Mesh(geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  setCount(n: number) { this.geo.instanceCount = n; this.mesh.visible = n > 0; }
}

interface Bubble { x: number; y: number; z: number; r: number; v: number; s: number }

export class Bubbles {
  readonly mesh: THREE.Mesh;
  private list: Bubble[] = [];
  private data: THREE.InstancedBufferAttribute; private geo: THREE.InstancedBufferGeometry;
  private debt = 0;
  constructor(private water: Water, private cap = 420) {
    const { geo, data } = quads(cap, ['iBubble']);
    this.geo = geo; this.data = data[0]; geo.instanceCount = 0;
    const m = new THREE.NodeMaterial(), A = attribute('iBubble', 'vec4');
    seeThrough(m); m.positionNode = A.xyz.add(corner(A.w.mul(2)));
    const p = uv().sub(0.5).mul(2), d = length(p), z = max(float(1).sub(dot(p, p)), 0).sqrt(), n = vec3(p.x, p.y, z);
    // A bubble in water: dark-bright rim from total internal reflection, clear middle, two glints.
    const rim = smoothstep(0.62, 0.93, d).mul(smoothstep(1, 0.95, d)), glint = pow(max(dot(n, normalize(vec3(-0.25, 0.8, 0.55))), 0), 42).mul(2.6), low = pow(max(dot(n, normalize(vec3(0.3, -0.75, 0.55))), 0), 14).mul(0.5);
    const tone = vec3(0.68, 0.88, 0.9).mul(rim.mul(n.y.mul(0.45).add(0.62)).add(low)).add(vec3(glint)).mul(water.lamp.mul(0.95).add(0.06));
    m.colorNode = tsl.vec4(tone, rim.mul(0.62).add(glint).add(low.mul(0.4)).add(0.035).clamp(0, 1).mul(smoothstep(1, 0.96, d))) as N;
    this.mesh = new THREE.Mesh(geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
  }
  add(x: number, y: number, z: number, r: number) { if (this.list.length < this.cap) this.list.push({ x, y, z, r, v: 0.3, s: Math.random() * 40 }); }
  step(dt: number, level: number, stones: { x: number; y: number; z: number }[], pearls: { x: number; y: number; z: number }[], pearling: number) {
    this.debt += dt * 46 * (stones.length ? 1 : 0);
    while (this.debt > 1) { this.debt--; const s = stones[(Math.random() * stones.length) | 0]; this.add(s.x + (Math.random() - 0.5) * 0.24, s.y + 0.1, s.z + (Math.random() - 0.5) * 0.12, 0.009 + Math.random() * Math.random() * 0.028); }
    if (pearls.length && Math.random() < dt * 6 * pearling) { const p = pearls[(Math.random() * pearls.length) | 0]; this.add(p.x, p.y, p.z, 0.004 + Math.random() * 0.004); }
    const a = this.data.array as Float32Array;
    let n = 0;
    for (const b of this.list) {
      // Terminal speed grows with size; the path spirals; pressure drop lets it swell.
      b.v += ((0.75 + b.r * 46) - b.v) * Math.min(1, dt * 6); b.y += b.v * dt; b.s += dt * 9; b.r *= 1 + dt * 0.035;
      const k = Math.min(1, b.r * 40) * 0.17; b.x += Math.sin(b.s) * k * dt; b.z += Math.cos(b.s * 0.9) * k * dt;
      if (b.y > level - b.r) { if (b.r > 0.02 && Math.random() < 0.05) this.water.ring(b.x, b.z, 0.35); continue; }
      this.list[n] = b; a.set([b.x, b.y, b.z, b.r], n * 4); n++;
    }
    this.list.length = n; this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) { this.data.clearUpdateRanges(); this.data.addUpdateRange(0, n * 4); this.data.needsUpdate = true; }
  }
  clear() { this.list.length = 0; }
}

export class FoodView {
  readonly group = new THREE.Group();
  private kinds: THREE.InstancedMesh[] = [];
  private o = new THREE.Object3D(); private c = new THREE.Color();
  constructor(water: Water, private cap = 420) {
    const flake = new THREE.CircleGeometry(0.5, 7), fp = flake.attributes.position, r = rng(2);
    for (let i = 1; i < fp.count; i++) { const k = 0.65 + r() * 0.5; fp.setXYZ(i, fp.getX(i) * k, fp.getY(i) * k, (r() - 0.5) * 0.16); }
    flake.computeVertexNormals();
    const worm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.5, 0, 0), new THREE.Vector3(-0.2, 0.2, 0.1), new THREE.Vector3(0.15, -0.12, 0), new THREE.Vector3(0.5, 0.1, -0.1)]), 14, 0.07, 6), wafer = new THREE.CylinderGeometry(0.5, 0.5, 0.26, 28);
    const live = new THREE.SphereGeometry(0.5, 10, 8); live.scale(1, 0.72, 0.5);
    const make = (g: THREE.BufferGeometry, rough: number) => {
      const m = new WetMaterial({ roughness: rough, side: THREE.DoubleSide });
      water.submerge(m);
      const mesh = new THREE.InstancedMesh(g, m, cap); mesh.count = 0; mesh.castShadow = true; mesh.frustumCulled = false;
      mesh.setColorAt(0, this.c.set(0xffffff)); this.group.add(mesh); this.kinds.push(mesh);
    };
    make(flake, 0.8); make(new THREE.SphereGeometry(0.5, 12, 9), 0.75); make(wafer, 0.9); make(worm, 0.45); make(live, 0.4);
  }
  private static SIZE = [0.075, 0.05, 0.26, 0.13, 0.036];
  private static TONES = [[0xb5532a, 0xc98f2e, 0x6d7d35, 0xa8402c, 0xd1a24a], [0x7a4a2a, 0x6a3f26, 0x8a5a34], [0x4a5a30, 0x55612f], [0x8f1d1a, 0xa52a20, 0x7a1816], [0xc9b79a, 0xb79c82]];
  update(food: Float64Array) {
    const n = [0, 0, 0, 0, 0];
    for (let b = 0; b < food.length; b += L.FD_STRIDE) {
      const k = food[b + L.FD_KIND] - 1; if (k < 0) continue;
      const s = food[b + L.FD_SEED], left = Math.cbrt(Math.max(0.05, food[b + L.FD_MASS] / food[b + L.FD_MASS0])), age = food[b + L.FD_AGE], rest = food[b + L.FD_REST] > 0.5, mesh = this.kinds[k], i = n[k]++;
      if (i >= this.cap) continue;
      const size = FoodView.SIZE[k] * (0.7 + ((s * 7) % 1) * 0.6) * left;
      this.o.position.set(food[b + L.FD_X], food[b + L.FD_Y] + (k === 2 && rest ? size * 0.13 : 0), food[b + L.FD_Z]);
      const spin = rest ? 0 : age;
      if (k === 0) this.o.rotation.set(-1.57 + (rest ? 0.2 : Math.sin(spin * 2 + s * 9) * 0.7), Math.cos(spin * 1.7 + s * 20) * (rest ? 0.1 : 0.6), s * 6.28); else if (k === 2) this.o.rotation.set(rest ? 0.08 : spin * 0.9, s * 6, rest ? 0 : 0.5); else this.o.rotation.set(s * 6, spin * 0.6 + s * 5, s * 3 + (k === 4 ? Math.sin(age * 14) * 0.4 : 0));
      this.o.scale.setScalar(size); this.o.updateMatrix(); mesh.setMatrixAt(i, this.o.matrix);
      const tones = FoodView.TONES[k]; mesh.setColorAt(i, this.c.set(tones[Math.floor(s * tones.length)]));
    }
    this.kinds.forEach((m, k) => { m.count = Math.min(n[k], this.cap); m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } });
  }
}
