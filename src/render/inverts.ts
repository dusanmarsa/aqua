// Shrimp and snails: vertex coloured meshes with simple procedural leg and tentacle motion.
// Local frame: +x forward, +y away from the surface, origin on the surface; body length is 1.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { clamp, fbm, lerp, noise3, smooth } from './rand';
import type { Water } from './water';

const { attribute, positionGeometry, normalGeometry, vec3, float, sin, mix, varying, transformNormalToView, normalize, Fn, cross, dot, select, equal, max, step } = tsl;

const KIND = { body: 0, leg: 1, feeler: 2, tail: 3, eye: 4 } as const;
export interface Invert { geometry: THREE.BufferGeometry; gloss: number; clear: number }

class Builder {
  pos: number[] = []; col: number[] = []; part: number[] = []; idx: number[] = [];
  private c = new THREE.Color();
  vert(p: THREE.Vector3, rgb: [number, number, number], kind: number, root: THREE.Vector3): number {
    this.pos.push(p.x, p.y, p.z); this.c.setRGB(clamp(rgb[0]), clamp(rgb[1]), clamp(rgb[2]), THREE.SRGBColorSpace); this.col.push(this.c.r, this.c.g, this.c.b); this.part.push(kind, root.x, root.y, root.z);
    return this.pos.length / 3 - 1;
  }
  /** Sweeps an elliptical section along a path. */
  tube(path: THREE.Vector3[], radius: (t: number) => [number, number], seg: number, color: (t: number, a: number) => [number, number, number], kind: number, root?: THREE.Vector3) {
    const base = this.pos.length / 3, n = path.length - 1, up = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      T.subVectors(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)]).normalize(); S.crossVectors(T, Math.abs(T.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize(); U.crossVectors(S, T);
      const t = i / n, [rs, ru] = radius(t);
      for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2; p.copy(path[i]).addScaledVector(S, Math.sin(a) * rs).addScaledVector(U, Math.cos(a) * ru); this.vert(p, color(t, a), kind, root ?? path[0]); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; this.idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  ball(c: THREE.Vector3, r: [number, number, number], color: (y: number) => [number, number, number], kind: number, seg = 10) {
    const base = this.pos.length / 3, p = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= seg * 2; j++) { const f = (i / seg) * Math.PI, a = (j / (seg * 2)) * Math.PI * 2; p.set(c.x + Math.sin(f) * Math.cos(a) * r[0], c.y + Math.cos(f) * r[1], c.z + Math.sin(f) * Math.sin(a) * r[2]); this.vert(p, color(Math.cos(f)), kind, c); }
    const w = seg * 2 + 1; for (let i = 0; i < seg; i++) for (let j = 0; j < seg * 2; j++) { const a = base + i * w + j, b = a + w; this.idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 4));
    g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const curve = (pts: THREE.Vector3[], n: number) => new THREE.CatmullRomCurve3(pts).getPoints(n);

function shrimp(paint: (t: number, side: number) => [number, number, number], leg: [number, number, number]): THREE.BufferGeometry {
  const b = new Builder();
  const spine = curve([V(0.5, 0.215, 0), V(0.42, 0.205, 0), V(0.28, 0.195, 0), V(0.1, 0.205, 0), V(-0.08, 0.215, 0), V(-0.24, 0.175, 0), V(-0.36, 0.115, 0), V(-0.41, 0.09, 0)], 70);
  b.tube(spine, (t) => {
    const carapace = t < 0.4 ? smooth(0, 0.22, t) * 0.078 + 0.004 : 0, k = (t - 0.4) / 0.6;
    const plate = t >= 0.4 ? lerp(0.08, 0.026, Math.pow(k, 1.15)) * (1 + 0.075 * (1 - ((k * 6) % 1))) : 0, r = Math.max(carapace, plate);
    return [r * 0.72, r];
  }, 18, (t, a) => paint(t, Math.abs(a / Math.PI - 1)), KIND.body);
  // Rostrum and stalked eyes.
  b.tube([V(0.44, 0.235, 0), V(0.52, 0.245, 0), V(0.59, 0.262, 0)], (t) => [0.008 * (1 - t), 0.013 * (1 - t) + 0.001], 6, () => paint(0.05, 0.2), KIND.body);
  for (const s of [1, -1]) {
    b.ball(V(0.462, 0.222, s * 0.042), [0.017, 0.017, 0.017], () => [0.02, 0.02, 0.025], KIND.eye, 7);
    for (let i = 0; i < 5; i++) {
      const x = 0.33 - i * 0.055, root = V(x, 0.14, s * 0.035), knee = V(x + 0.05 - i * 0.03, 0.115, s * (0.11 + i * 0.008)), foot = V(x + 0.055 - i * 0.055, 0.004, s * (0.135 + i * 0.012));
      b.tube(curve([root, knee, foot], 8), (t) => [0.0075 * (1 - t * 0.6), 0.0075 * (1 - t * 0.6)], 5, () => leg, KIND.leg, root);
    }
    for (let i = 0; i < 5; i++) { const x = 0.06 - i * 0.066, root = V(x, 0.14 - i * 0.009, s * 0.026); b.tube([root, V(x - 0.022, 0.1 - i * 0.008, s * 0.032), V(x - 0.045, 0.062 - i * 0.004, s * 0.028)], (t) => [0.004, 0.017 * (1 - t * 0.5)], 6, () => leg, KIND.leg, root); }
    b.tube(curve([V(0.485, 0.212, s * 0.022), V(0.72, 0.29, s * 0.14), V(0.92, 0.27, s * 0.34), V(0.98, 0.18, s * 0.56)], 18), (t) => [0.0036 * (1 - t * 0.75), 0.0036 * (1 - t * 0.75)], 4, () => leg, KIND.feeler);
    b.tube(curve([V(0.485, 0.222, s * 0.012), V(0.66, 0.34, s * 0.05), V(0.8, 0.4, s * 0.1)], 12), (t) => [0.003 * (1 - t * 0.7), 0.003 * (1 - t * 0.7)], 4, () => leg, KIND.feeler);
    for (const w of [0.018, 0.05]) b.tube([V(-0.4, 0.092, s * 0.006), V(-0.45, 0.076, s * w), V(-0.51, 0.062, s * w * 1.5)], (t) => [0.024 * Math.sin(0.5 + t * 2.4), 0.004], 7, () => paint(0.98, 0.4), KIND.tail);
  }
  b.tube([V(-0.4, 0.096, 0), V(-0.46, 0.086, 0), V(-0.5, 0.076, 0)], (t) => [0.017 * (1 - t * 0.5), 0.006], 7, () => paint(0.98, 0.3), KIND.tail);
  return b.build();
}

function snail(o: { turns: number; growth: number; rise: number; fat: number; tilt: number; color: (whorl: number, around: number, along: number) => [number, number, number]; foot: [number, number, number]; tentacle: number }): THREE.BufferGeometry {
  const b = new Builder(), n = 190, seg = 26, total = o.turns * Math.PI * 2, base = b.pos.length / 3, axis = V(0, 0, 1).applyAxisAngle(V(1, 0, 0), -o.tilt), P = V(0, 0, 0), R = V(0, 0, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), axis);
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * total, k = Math.exp((th - total) * o.growth), ring = 0.235 * k, tube = 0.235 * o.fat * k;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, ridge = 1 + noise3(th * 5, a, 1) * 0.012;
      const f = total - th - 0.3; R.set(Math.cos(f) * (ring + Math.cos(a) * tube * ridge), Math.sin(f) * (ring + Math.cos(a) * tube * ridge), Math.sin(a) * tube * ridge * 1.05 - (1 - k) * o.rise);
      P.copy(R).applyQuaternion(q).add(V(-0.08, 0.235, 0.02)); b.vert(P, o.color(i / n, a, th), KIND.body, V(0, 0, 0));
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, c = a + seg + 1; b.idx.push(a, a + 1, c, c, a + 1, c + 1); }
  const f = o.foot, skin = (y: number): [number, number, number] => { const l = 0.8 + y * 0.25; return [f[0] * l, f[1] * l, f[2] * l]; };
  b.ball(V(0.02, 0.02, 0), [0.44, 0.05, 0.17], skin, KIND.body, 18); b.ball(V(0.35, 0.07, 0), [0.13, 0.06, 0.08], skin, KIND.body, 14); b.ball(V(0.1, 0.07, 0), [0.3, 0.11, 0.14], skin, KIND.body, 14);
  for (const s of [1, -1]) b.tube(curve([V(0.38, 0.12, s * 0.04), V(0.46, 0.15, s * 0.09), V(0.46 + o.tentacle, 0.14, s * (0.12 + o.tentacle * 0.55))], 12), (t) => [0.011 * (1 - t * 0.8), 0.011 * (1 - t * 0.8)], 6, () => skin(0.5), KIND.feeler);
  return b.build();
}

export function buildInvert(id: string): Invert {
  switch (id) {
    case 'amano': return { gloss: 0.35, clear: 0.55, geometry: shrimp((t, s) => { const dash = smooth(0.45, 0.7, Math.sin(t * 62) * smooth(0.05, 0.2, band(s, 0.42, 0.56))) + smooth(0.6, 0.85, Math.sin(t * 90 + 1) * band(s, 0.62, 0.72)), l = 0.94 + fbm(t * 20, s * 5, 1, 2) * 0.15, k = clamp(dash) * 0.7, line = smooth(0.06, 0.0, s) * 0.3; return [lerp(0.58 * l + line, 0.3, k), lerp(0.58 * l + line, 0.16, k), lerp(0.44 * l + line, 0.1, k)]; }, [0.62, 0.6, 0.46]) };
    case 'cherryshrimp': return { gloss: 0.32, clear: 0.42, geometry: shrimp((t, s) => { const n = fbm(t * 16, s * 6, 3, 3), clearPatch = smooth(0.15, 0.4, n) * smooth(0.5, 0.95, s), saddle = band(t, 0.2, 0.34) * smooth(0.25, 0.05, s) * 0.35; return [lerp(0.8, 0.72, clearPatch) + saddle * 0.2, lerp(0.05, 0.3, clearPatch) + saddle * 0.55, lerp(0.035, 0.22, clearPatch) + saddle * 0.2]; }, [0.76, 0.16, 0.12]) };
    case 'nerite': return { gloss: 0.24, clear: 0.05, geometry: snail({ turns: 2.3, growth: 0.27, rise: 0.12, fat: 0.98, tilt: 0.5, foot: [0.32, 0.3, 0.24], tentacle: 0.12, color: (_w, a, th) => { const z = Math.sin(th * 13 + Math.sin(a * 3) * 1.6 + noise3(th * 2, a * 2, 1) * 1.4), k = smooth(-0.1, 0.25, z); return [lerp(0.09, 0.72, k), lerp(0.07, 0.54, k), lerp(0.05, 0.2, k)]; } }) };
    default: return { gloss: 0.3, clear: 0.12, geometry: snail({ turns: 3.4, growth: 0.235, rise: 0.3, fat: 1.02, tilt: 0.35, foot: [0.68, 0.55, 0.4], tentacle: 0.3, color: (_w, a, th) => { const s = smooth(0.3, 0.8, Math.sin(a * 6)) * 0.22, l = 0.92 + noise3(th * 9, a, 2) * 0.08; return [(0.86 - s) * l, (0.63 - s * 1.1) * l, (0.24 - s * 0.6) * l]; } }) };
  }
}
const band = (x: number, a: number, b: number) => smooth(a - 0.03, a + 0.03, x) * (1 - smooth(b - 0.03, b + 0.03, x));

const spin = Fn(([v, q]: N[]) => { const t = cross(q.xyz, v).mul(2); return v.add(t.mul(q.w)).add(cross(q.xyz, t)); });

export function invertMaterial(v: Invert, water: Water): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: v.gloss, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
  const P = attribute('part', 'vec4'), I = attribute('iPos', 'vec4'), R = attribute('iRot', 'vec4'), M = attribute('iMove', 'vec4'), L = attribute('iLook', 'vec4');
  const nrm = varying(vec3(0, 1, 0), 'vInvertN');
  m.positionNode = Fn(() => {
    const p = positionGeometry.toVar(), root = P.yzw, d = p.sub(root), side = step(0, root.z).mul(2).sub(1), reach = max(float(0.14).sub(p.y), 0).mul(7);
    const gait = sin(M.x.add(root.x.mul(46)).add(side.mul(1.57))), still = sin(water.time.mul(6).add(root.x.mul(30)).add(L.x.mul(50))).mul(0.18);
    p.assign(select(equal(P.x, float(KIND.leg)), p.add(vec3(gait.mul(M.y).add(still.mul(M.y.oneMinus())).mul(0.03), max(gait.mul(M.y), 0).mul(0.012), 0).mul(reach)), p));
    const r = d.x.mul(d.x).add(d.z.mul(d.z));
    const wave = sin(water.time.mul(1.3).add(L.x.mul(40)).add(side));
    p.assign(select(equal(P.x, float(KIND.feeler)), p.add(vec3(0, wave.mul(0.22), sin(water.time.mul(0.9).add(L.x.mul(70))).mul(0.2)).mul(r)), p));
    nrm.assign(spin(normalGeometry, R));
    return spin(p.mul(I.w), R).add(I.xyz);
  })() as N;
  m.normalNode = transformNormalToView(normalize(nrm)).mul(tsl.faceDirection) as N;
  const look = varying(L), base = attribute('color', 'vec3').mul(look.x.sub(0.5).mul(0.24).add(1)), g = dot(base, vec3(0.3, 0.55, 0.15));
  const col = mix(base, vec3(g).mul(0.9).add(0.05), look.y);
  m.colorNode = col as N;
  m.emissiveNode = col.mul(water.lightColor()).mul(v.clear * 0.5) as N;
  return water.submerge(m);
}
