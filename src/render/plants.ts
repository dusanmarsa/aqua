// Aquatic plants. A plant is a set of leaves described by an arc (lean, curl, length); the vertex
// shader bends each leaf along its arc and moves everything in one shared current field.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { WetMaterial } from './wet';
import { clamp, lerp, rng, smooth, type Rng } from './rand';
import type { Water } from './water';
import { PLANTS } from '../data/plants';
import { passDetail } from './detail';

const { attribute, positionGeometry, normalGeometry, uv, vec3, float, sign, sin, cos, mix, max, min, abs, smoothstep, varying, transformNormalToView, faceDirection, normalize, normalWorld, Fn, uniform, pow, positionWorld, fract, step } = tsl;

interface Leaf {
  x: number; y: number; z: number; yaw: number;
  lean: number; curl: number; len: number; width: number;
  hue: number; flex: number;
}
type Part = 'leaf' | 'stem' | 'root';

/** A leaf blade: `w(t)` half width, `cup` lengthwise fold, `ruffle` wavy margins. */
function blade(seg: number, across: number, w: (t: number) => number, cup = 0.12, ruffle = 0, waves = 5, sweep = 0): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= across; j++) {
    const t = i / seg, s = (j / across) * 2 - 1, half = w(t);
    pos.push(s * half, t + s * s * half * sweep, Math.abs(s) * half * cup + Math.sin(t * waves * 6.28 + (s > 0 ? 0.9 : 0)) * ruffle * s * s * Math.sqrt(half + 0.001));
    uvs.push(s * 0.5 + 0.5, t);
  }
  // The full blade, then a light one over every other vertex for mirrors and shadows.
  const add = (step: number, side: number) => { for (let i = 0; i < seg; i += step) for (let j = 0; j < across; j += side) { const a = i * (across + 1) + j, b = Math.min(seg, i + step) * (across + 1) + j; idx.push(a, a + side, b, b, a + side, b + side); } };
  add(1, 1); const full = idx.length; if (seg >= 12) add(2, across % 2 ? 1 : 2);
  return finish(pos, uvs, idx, full);
}

/** A stalk that widens smoothly into a pointed blade. */
const lance = (stalk: number, thin: number, wide: number, peak: number, tip: number) => (t: number) => { const x = clamp((t - stalk) / (1 - stalk)); return thin * (1 - x * 0.7) + wide * Math.pow(Math.sin(Math.PI * Math.pow(x, peak)), tip) * smooth(-0.04, 0.3, x) + 0.0015; };

function finish(pos: number[], uvs: number[], idx: number[], full = idx.length): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // Normals come from the full mesh alone.
  g.setIndex(idx.slice(0, full)); g.computeVertexNormals(); g.setIndex(idx); g.userData.full = full;
  return g;
}

/** Several small leaflets placed on one axis, used for moss fronds, carpets and roots. */
function sprig(items: { x: number; y: number; z: number; a: number; tilt: number; len: number; w: number; t: number }[], round: boolean): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [], n = round ? 5 : 2;
  for (const q of items) {
    const base = pos.length / 3, ca = Math.cos(q.a), sa = Math.sin(q.a), ct = Math.cos(q.tilt), st = Math.sin(q.tilt);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
      const t = i / n, half = q.w * (round ? Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))) : 1 - t * 0.85), along = t * q.len;
      // Local frame: `a` turns around the axis, `tilt` leans away from it.
      const ox = along * st, oy = along * ct, sx = s * half;
      pos.push(q.x + ox * ca - sx * sa, q.y + oy, q.z + ox * sa + sx * ca); uvs.push(s * 0.5 + 0.5, lerp(q.t, 1, t * 0.5));
    }
    for (let i = 0; i < n; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  // The light version keeps every other leaflet.
  const each = n * 6, full = idx.length; for (let q = 0; q < items.length; q += 2) for (let i = 0; i < each; i++) idx.push(idx[q * each + i]);
  return finish(pos, uvs, idx, full);
}

interface Look {
  young: number; mature: number; under: number;
  /** Vein count, 0 for parallel veins. */ veins: number;
  rib: number; gloss: number; glow: number;
}

interface Kind {
  leaf: () => THREE.BufferGeometry;
  look: Look;
  /** Leaves of one plant at a given size; coordinates are relative to its crown. */
  grow: (size: number, r: Rng, put: (part: Part, l: Leaf) => void, level: number) => void;
}

/** Emits `n` leaves of which only the oldest `size` share is unfolded; the newest are still small. */
function unfold(n: number, size: number, each: (i: number, age: number) => void) {
  const shown = n * clamp(0.25 + size * 0.85, 0, 1.15);
  for (let i = 0; i < Math.min(n, shown); i++) each(i, smooth(0, 1, clamp((shown - i) / (n * 0.22))));
}

const TAU = Math.PI * 2, GOLD = 2.39996;

const KINDS: Record<string, Kind> = {
  sword: {
    leaf: () => blade(36, 6, lance(0.2, 0.013, 0.108, 0.86, 1.05), 0.25, 0.03, 3),
    look: { young: 0x9bc24a, mature: 0x3f7a24, under: 0x6f9a3c, veins: 7, rib: 0.6, gloss: 0.5, glow: 0.5 },
    grow: (size, r, put) => unfold(26, size, (i, age) => {
      const inner = i / 26, len = lerp(2.7, 3.5, r()) * size * age * lerp(0.72, 1, 1 - inner * 0.4);
      put('leaf', { x: (r() - 0.5) * 0.1, y: 0, z: (r() - 0.5) * 0.1, yaw: i * GOLD + r() * 0.4, lean: lerp(0.62, 0.1, inner) + r() * 0.14, curl: lerp(0.95, 0.35, inner) + r() * 0.35, len, width: len * lerp(0.9, 1.15, r()), hue: inner * 0.8 + r() * 0.2, flex: 0.5 });
    }),
  },
  vallisneria: {
    leaf: () => blade(28, 2, (t) => 0.0135 * (1 - Math.pow(t, 5) * 0.94) * (0.82 + 0.18 * smooth(0, 0.2, t)), 0.34, 0.006, 4),
    look: { young: 0xa3cc55, mature: 0x5c9a34, under: 0x79ad45, veins: 0, rib: 0.25, gloss: 0.45, glow: 0.75 },
    grow: (size, r, put) => unfold(54, size, (i, age) => {
      const c = Math.floor(i / 9), ca = c * 1.9, cr = c === 0 ? 0 : 0.26 + c * 0.05, len = lerp(3.6, 6.4, r()) * size * age;
      put('leaf', { x: Math.cos(ca) * cr + (r() - 0.5) * 0.1, y: 0, z: Math.sin(ca) * cr + (r() - 0.5) * 0.1, yaw: r() * TAU, lean: 0.03 + r() * 0.1, curl: r() * 0.22, len, width: 2.9 * (0.7 + r() * 0.5), hue: r(), flex: 1.0 });
    }),
  },
  crypt: {
    leaf: () => blade(44, 6, lance(0.22, 0.014, 0.128, 0.78, 0.95), 0.2, 0.05, 6),
    look: { young: 0xa7a04a, mature: 0x5d5527, under: 0x7d4a34, veins: 6, rib: 0.6, gloss: 0.55, glow: 0.4 },
    grow: (size, r, put) => unfold(24, size, (i, age) => {
      const inner = i / 24, len = lerp(1.15, 1.7, r()) * size * age;
      put('leaf', { x: (r() - 0.5) * 0.16, y: 0, z: (r() - 0.5) * 0.16, yaw: i * GOLD + r() * 0.5, lean: lerp(0.95, 0.2, inner) + r() * 0.15, curl: 0.35 + r() * 0.7, len, width: len * 1.05, hue: r(), flex: 0.35 });
    }),
  },
  anubias: {
    leaf: () => blade(30, 6, lance(0.27, 0.015, 0.205, 0.68, 0.85), 0.16, 0.012, 2),
    look: { young: 0x7fb03c, mature: 0x1f4d1c, under: 0x3f6b2c, veins: 8, rib: 0.45, gloss: 0.3, glow: 0.22 },
    grow: (size, r, put) => {
      const turn = r() * TAU, span = 0.85 * size;
      put('stem', { x: -Math.cos(turn) * span * 0.5, y: 0.05, z: -Math.sin(turn) * span * 0.5, yaw: turn, lean: 1.45, curl: 0.05, len: span, width: 1.5, hue: 0.7, flex: 0 });
      unfold(17, size, (i, age) => {
        const s = i / 17 - 0.5, len = lerp(0.62, 1.0, r()) * (0.4 + size * 0.6) * age;
        put('leaf', { x: Math.cos(turn) * s * span, y: 0.06, z: Math.sin(turn) * s * span, yaw: i * GOLD + r(), lean: 0.3 + r() * 0.6, curl: 0.55 + r() * 0.6, len, width: len, hue: r() * (i > 13 ? 0.4 : 1), flex: 0.1 });
      });
    },
  },
  fern: {
    leaf: () => blade(34, 4, lance(0.04, 0.008, 0.08, 0.72, 0.95), 0.22, 0.034, 4),
    look: { young: 0x9fbf45, mature: 0x33661f, under: 0x5a7f30, veins: 11, rib: 0.85, gloss: 0.55, glow: 0.38 },
    grow: (size, r, put) => {
      const turn = r() * TAU, span = 0.7 * size;
      put('stem', { x: -Math.cos(turn) * span * 0.5, y: 0.04, z: -Math.sin(turn) * span * 0.5, yaw: turn, lean: 1.5, curl: 0, len: span, width: 1.1, hue: 1, flex: 0 });
      unfold(24, size, (i, age) => {
        const s = i / 24 - 0.5, len = lerp(1.3, 2.4, r()) * size * age;
        put('leaf', { x: Math.cos(turn) * s * span + (r() - 0.5) * 0.12, y: 0.03, z: Math.sin(turn) * s * span + (r() - 0.5) * 0.12, yaw: r() * TAU, lean: 0.08 + r() * 0.62, curl: 0.25 + r() * 0.85, len, width: len * (0.8 + r() * 0.4), hue: r(), flex: 0.45 });
      });
    },
  },
  wisteria: {
    leaf: () => blade(64, 2, (t) => { const env = Math.sin(Math.PI * Math.pow(clamp(t * 0.95 + 0.05), 0.7)), lobe = Math.pow(Math.abs(Math.sin(t * Math.PI * 7.5)), 0.85); return 0.012 + 0.25 * env * smooth(0.05, 0.16, t) * (0.14 + 0.86 * lobe); }, 0.16, 0.014, 3, 0.42),
    look: { young: 0xb2d957, mature: 0x5fa335, under: 0x86b84e, veins: 7, rib: 0.4, gloss: 0.6, glow: 0.7 },
    grow: (size, r, put, level) => {
      for (let s = 0; s < 6; s++) {
        const a = s * 1.05 + r() * 0.5, d = s === 0 ? 0 : 0.2 + r() * 0.22, bx = Math.cos(a) * d, bz = Math.sin(a) * d;
        const tall = Math.min(lerp(2.6, 4.1, r()) * size, Math.max(0.3, level - 0.15)), yaw = a, lean = 0.05 + r() * 0.09;
        put('stem', { x: bx, y: 0, z: bz, yaw, lean, curl: 0, len: tall, width: 1.15, hue: 0.2, flex: 1 });
        const nodes = Math.max(2, Math.round(tall / 0.3));
        for (let k = 1; k <= nodes; k++) {
          const f = k / nodes, h = tall * f, out = Math.sin(lean) * h, y = Math.cos(lean) * h, young = smooth(1, 0.72, f), low = smooth(0, 0.22, f);
          for (let q = 0; q < 2; q++) { const len = (0.3 + 0.62 * young) * (0.55 + 0.45 * low) * (0.8 + r() * 0.35); put('leaf', { x: bx + Math.cos(yaw) * out, y, z: bz + Math.sin(yaw) * out, yaw: k * 1.57 + q * Math.PI + r() * 0.35, lean: lerp(0.35, 1.12, young) + r() * 0.15, curl: 0.45 + r() * 0.3, len, width: len, hue: 1 - f + r() * 0.15, flex: 1 }); }
        }
      }
    },
  },
  moss: {
    leaf: () => { const r = rng(4), q = []; for (let i = 0; i < 26; i++) { const t = i / 26; q.push({ x: 0, y: t * 0.95, z: 0, a: (i % 2 ? 0 : Math.PI) + (r() - 0.5) * 0.9, tilt: 0.8 + r() * 0.3, len: 0.36 * (1 - t * 0.75) * (0.7 + r() * 0.5), w: 0.032, t }); } q.push({ x: 0, y: 0, z: 0, a: 0, tilt: 0, len: 1, w: 0.02, t: 0 }); return sprig(q, false); },
    look: { young: 0x8fbf3a, mature: 0x31641c, under: 0x4f8228, veins: -1, rib: 0, gloss: 0.8, glow: 0.42 },
    grow: (size, r, put) => {
      const n = Math.round(420 * clamp(size, 0.1, 1.15));
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.78 * size, dome = Math.sqrt(Math.max(0, 1 - Math.pow(d / (0.8 * size + 0.01), 2)));
        put('leaf', { x: Math.cos(a) * d, y: -0.06 + dome * 0.24 * size * r(), z: Math.sin(a) * d * 0.8, yaw: a + (r() - 0.5) * 1.6, lean: 0.35 + (d / size) * 0.9 + r() * 0.3, curl: 0.3 + r() * 0.8, len: 0.2 + r() * 0.24, width: 0.34, hue: r() * (0.4 + dome * 0.6), flex: 0.35 });
      }
    },
  },
  montecarlo: {
    leaf: () => { const r = rng(9), q = []; for (let i = 0; i < 9; i++) { const t = 0.12 + (i / 9) * 0.85; q.push({ x: 0, y: t, z: 0, a: i * 1.9 + r() * 0.5, tilt: 1.05 + r() * 0.4, len: 0.42, w: 0.2, t: 0.3 + t * 0.6 }); } return sprig(q, true); },
    look: { young: 0xb6de4c, mature: 0x69ad2b, under: 0x86bf45, veins: -1, rib: 0, gloss: 0.5, glow: 0.55 },
    grow: (size, r, put) => {
      const n = Math.round(820 * clamp(size * size, 0.05, 1.2));
      for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 1.5 * size * (0.9 + 0.12 * Math.sin(a * 3 + 1)); put('leaf', { x: Math.cos(a) * d, y: 0, z: Math.sin(a) * d, yaw: r() * TAU, lean: r() * 0.7, curl: r() * 0.5, len: (0.13 + r() * 0.13) * (0.75 + 0.35 * smooth(1.5, 0.3, d / size)), width: 0.2, hue: r(), flex: 0.12 }); }
    },
  },
  hairgrass: {
    leaf: () => blade(6, 1, (t) => 0.011 * (1 - t * 0.75), 0, 0, 1),
    look: { young: 0xa8d650, mature: 0x5b9b2c, under: 0x7bb440, veins: -1, rib: 0, gloss: 0.5, glow: 0.6 },
    grow: (size, r, put) => {
      const n = Math.round(1250 * clamp(size * size, 0.05, 1.2));
      for (let i = 0; i < n; i++) { const t = (i / 7) | 0, q = rng(t * 7 + 3), a = q() * TAU, d = Math.sqrt(q()) * 1.38 * size; put('leaf', { x: Math.cos(a) * d + (r() - 0.5) * 0.09, y: 0, z: Math.sin(a) * d + (r() - 0.5) * 0.09, yaw: r() * TAU, lean: 0.04 + r() * 0.34, curl: 0.15 + r() * 0.75, len: 0.3 + r() * 0.38, width: 1.15, hue: r(), flex: 0.5 }); }
    },
  },
  frogbit: {
    leaf: () => blade(12, 6, (t) => 0.47 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(t), 0.86))), 0.55) + 0.004, 0.14, 0.012, 2),
    look: { young: 0xa9d455, mature: 0x5d9c33, under: 0x8dbb58, veins: 5, rib: 0.3, gloss: 0.35, glow: 0.8 },
    grow: (size, r, put) => {
      const pads = Math.max(1, Math.round(7 * size));
      for (let p = 0; p < pads; p++) {
        const a = p * GOLD, d = p === 0 ? 0 : 0.36 * Math.sqrt(p) * (0.9 + r() * 0.2), x = Math.cos(a) * d, z = Math.sin(a) * d, leaves = 4 + ((r() * 3) | 0);
        for (let i = 0; i < leaves; i++) { const len = 0.19 + r() * 0.11; put('leaf', { x, y: 0.012, z, yaw: (i / leaves) * TAU + r() * 0.3, lean: 1.42 + r() * 0.1, curl: 0.02 + r() * 0.12, len, width: len * 0.92, hue: r() * 0.7, flex: 0 }); }
        for (let i = 0; i < 6; i++) put('root', { x: x + (r() - 0.5) * 0.05, y: 0, z: z + (r() - 0.5) * 0.05, yaw: r() * TAU, lean: Math.PI - 0.12 + r() * 0.24, curl: (r() - 0.5) * 0.4, len: (0.45 + r() * 0.95) * (0.5 + size * 0.5), width: 0.34, hue: r(), flex: 1 });
      }
    },
  },
};

export interface PlantState { item: { id: number; kind: string; seed: number; x: number; y: number; z: number; turn: number }; size: number; health: number }

const CAPACITY: Record<string, number> = { moss: 9000, montecarlo: 16000, hairgrass: 24000 };

class Batch {
  readonly mesh: THREE.Mesh;
  private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private d: THREE.InstancedBufferAttribute;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, material: THREE.Material, readonly cap: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, geo.attributes[k]);
    const make = () => { const t = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); t.setUsage(THREE.DynamicDrawUsage); return t; };
    this.a = make(); this.b = make(); this.c = make(); this.d = make();
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c); g.setAttribute('iD', this.d);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, material); passDetail(this.mesh, geo.userData.full);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  begin() { this.n = 0; }
  put(x: number, y: number, z: number, l: Leaf, phase: number, health: number, rootY: number) {
    if (this.n >= this.cap) return;
    const i = this.n++ * 4;
    this.a.array.set([x, y, z, l.yaw], i); this.b.array.set([l.lean, l.curl, l.len, l.width], i); this.c.array.set([phase, l.hue, l.flex, health], i); this.d.array.set([rootY, 0, 0, 0], i);
  }
  end() {
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; this.mesh.visible = this.n > 0;
    for (const t of [this.a, this.b, this.c, this.d]) { t.clearUpdateRanges(); t.addUpdateRange(0, this.n * 4); t.needsUpdate = true; }
  }
}

export class Plants {
  readonly group = new THREE.Group();
  readonly sway = uniform(1) as N;
  readonly algae = uniform(0) as N;
  private batches = new Map<string, Batch>();
  private drawn = new Map<number, string>();
  private stamp = '';

  constructor(private water: Water) {}

  private material(look: Look, part: Part, small: boolean): THREE.MeshStandardNodeMaterial {
    const m = new WetMaterial({ side: THREE.DoubleSide, roughness: look.gloss, metalness: 0 });
    const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4'), D = attribute('iD', 'vec4');
    const w = this.water, time = w.time, floats = look === KINDS.frogbit.look;
    const nrm = varying(vec3(0, 1, 0), `vPlantN_${part}`), over = varying(vec3(1, 0, 0), `vPlantS_${part}`), root = varying(D.x);
    m.positionNode = Fn(() => {
      const p = positionGeometry, t = p.y.toVar();
      const flutter = sin(time.mul(1.9).add(C.x.mul(6.3))).mul(0.05).add(sin(time.mul(0.83).add(C.x.mul(17))).mul(0.07)).mul(C.z).mul(this.sway);
      const curl = B.y.add(flutter.mul(1.4)).add(0.001), lean = B.x.add(flutter.mul(0.5));
      const ang = lean.add(curl.mul(t));
      const out = cos(lean).sub(cos(ang)).div(curl).mul(B.z), up = sin(ang).sub(sin(lean)).div(curl).mul(B.z);
      // Frame of the leaf at this point: `f` outwards, `r` sideways, `n` off the blade.
      const cy = cos(A.w), sy = sin(A.w);
      const f = vec3(cy, 0, sy), side = vec3(sy.negate(), 0, cy);
      const axis = f.mul(sin(ang)).add(vec3(0, 1, 0).mul(cos(ang)));
      const nn = f.mul(cos(ang)).sub(vec3(0, 1, 0).mul(sin(ang)));
      const q = A.xyz.add(f.mul(out)).add(vec3(0, up, 0)).add(side.mul(p.x.mul(B.w))).add(nn.mul(p.z.mul(B.w))).toVar();
      const g = normalGeometry;
      over.assign(side); nrm.assign(normalize(side.mul(g.x).add(axis.mul(g.y)).add(nn.mul(g.z))));
      // Shared current field, so leaves stay attached to the stems that carry them.
      const h = max(q.y.sub(D.x), 0);
      const k = h.mul(h).mul(0.026).div(h.mul(0.16).add(1)).mul(min(C.z.mul(2), 1)).mul(this.sway);
      const s1 = sin(time.mul(0.62).add(q.x.mul(0.55)).add(q.z.mul(0.4))), s2 = sin(time.mul(1.31).add(q.x.mul(1.4)).sub(q.z.mul(0.9)));
      q.x.addAssign(k.mul(s1.mul(0.8).add(s2.mul(0.3)).add(0.35)));
      q.z.addAssign(k.mul(cos(time.mul(0.5).add(q.x.mul(0.7))).mul(0.6)));
      if (part !== 'root') {
        // Leaves that reach the surface lie along it.
        const ceil = w.level.sub(0.035), above = max(q.y.sub(ceil), 0);
        q.y.subAssign(above); q.x.addAssign(above.mul(0.92).mul(cos(A.w.mul(0.35)))); q.z.addAssign(above.mul(0.4).mul(sin(A.w)));
      }
      // Leaves that touch the glass fold back along it. The slight return keeps layers apart.
      const past = max(q.xz.abs().sub(w.half.sub(0.04)), 0).mul(1.08);
      q.x.subAssign(past.x.mul(sign(q.x))); q.z.subAssign(past.y.mul(sign(q.z)));
      return q;
    })() as N;
    // Floating plants ride the waves.
    if (part !== 'stem' && look === KINDS.frogbit.look) {
      const base = m.positionNode as N;
      m.positionNode = base.add(vec3(0, w.surfaceAt(A.xz).x.add(w.level), 0));
    }
    // The leaf frame (side, axis, blade normal) is left-handed, so front and back faces trade places.
    const u = uv();
    // Relief: a sunken midrib, tissue swelling between the side veins, and a slight cockle.
    const across = u.x.sub(0.5).mul(2), slant = look.veins > 0 ? u.y.mul(look.veins * 1.6).sub(abs(across).mul(0.88)).mul(Math.PI * 2) : across.mul(Math.PI * 5);
    const groove = across.mul(-9).mul(pow(max(across.mul(across).mul(-14).add(1), 0), 2)).mul(look.rib * 0.55), swell = look.veins > 0 ? sin(slant).mul(0.2) : float(0), ribs = look.veins === 0 ? sin(slant).mul(0.22) : float(0);
    const n0 = normalize(nrm), along = tsl.cross(n0, normalize(over)), bent = part === 'leaf' && look.veins >= 0 ? normalize(n0.add(over.mul(groove.add(ribs))).add(along.mul(swell))) : n0;
    m.normalNode = normalize(transformNormalToView(bent)).mul(faceDirection.negate()) as N;

    const c = (hex: number) => { const k = new THREE.Color(hex); return vec3(k.r, k.g, k.b); };
    if (part === 'root') { m.colorNode = mix(c(0x9a8f6a), c(0x5c5c3c), C.y); m.roughness = 0.9; w.submerge(m); return m; }
    const age = clamp01(C.y.mul(0.75).add(u.y.oneMinus().mul(0.2)));
    let col: N = mix(c(look.young), c(look.mature), age);
    if (part === 'stem') col = mix(c(look.mature), c(0x6a5a2e), 0.4);
    else if (look.veins >= 0) {
      const x = abs(u.x.sub(0.5)).mul(2);
      const rib = smoothstep(0.1, 0.015, x).mul(look.rib);
      const v = look.veins ? abs(fract(u.y.mul(look.veins).sub(x.mul(0.55)).mul(1.6)).sub(0.5)).mul(2) : abs(fract(x.mul(2.5)).sub(0.5)).mul(2);
      const vein = smoothstep(0.86, 0.99, v).mul(0.3);
      col = mix(col, col.mul(1.5).add(vec3(0.03, 0.04, 0.0)), max(rib, vein));
      col = col.mul(x.mul(x).mul(-0.16).add(1.04));
    } else if (small) col = col.mul(u.y.mul(0.75).add(0.42));
    // No two leaves match: tone per leaf, soft mottling, tired tips on old growth, and shade towards the crown.
    const own = fract(C.x.mul(7.31)), mottle = sin(u.y.mul(19).add(C.x.mul(9))).mul(sin(u.x.mul(8).add(C.x.mul(5)).add(u.y.mul(11)))).mul(0.5).add(0.5);
    col = col.mul(mix(vec3(0.8, 0.86, 0.82), vec3(1.12, 1.08, 0.94), own)).mul(mottle.mul(0.16).add(0.92));
    if (part === 'leaf' && look.veins >= 0) { const worn = smoothstep(0.72, 1.05, C.y.mul(0.55).add(own.mul(0.2)).add(u.y.mul(0.32)).add(abs(u.x.sub(0.5)).mul(0.16)).add(mottle.mul(0.12))); col = mix(col, vec3(0.2, 0.13, 0.035), worn.mul(0.7)); }
    const shade = floats ? float(1) : mix(float(small ? 0.42 : 0.5), float(1), smoothstep(-0.02, small ? 0.34 : 1.5, positionWorld.y.sub(root)));
    col = col.mul(shade);
    // Undersides are paler; poor health turns leaves yellow, then brown and glassy.
    col = mix(col, c(look.under).mul(0.85), step(faceDirection, 0).mul(0.55));
    const sick = C.w.oneMinus();
    col = mix(col, vec3(0.42, 0.33, 0.06), smoothstep(0.15, 0.6, sick).mul(u.y.mul(0.6).add(0.4)));
    col = mix(col, vec3(0.13, 0.085, 0.035), smoothstep(0.55, 0.95, sick));
    col = mix(col, vec3(0.05, 0.085, 0.02), this.algae.mul(age).mul(0.5));
    m.colorNode = col;
    // Light passing through the blade: strongest when we look at the side turned away from the lamp.
    const through = max(normalWorld.y.negate(), 0).mul(1.05).add(0.14);
    m.emissiveNode = pow(max(col, 0), vec3(0.85)).mul(vec3(1.05, 1.15, 0.5)).mul(w.lightColor()).mul(through).mul(look.glow * 0.62).mul(positionWorld.y.div(w.level).mul(0.7).add(0.45)) as N;
    w.submerge(m);
    return m;
  }

  private batch(kind: string, part: Part): Batch {
    const key = `${kind}:${part}`;
    let b = this.batches.get(key);
    if (b) return b;
    const k = KINDS[kind];
    let geo: THREE.BufferGeometry;
    if (part === 'leaf') geo = k.leaf();
    else if (part === 'root') geo = (() => { const r = rng(3), q = []; for (let i = 0; i < 34; i++) q.push({ x: 0, y: (i / 34) * 0.96, z: 0, a: r() * TAU, tilt: 1.1 + r() * 0.5, len: 0.13 * (1 - i / 50), w: 0.007, t: i / 34 }); q.push({ x: 0, y: 0, z: 0, a: 0, tilt: 0, len: 1, w: 0.012, t: 0 }); return sprig(q, false); })();
    else geo = stemGeometry();
    b = new Batch(geo, this.material(k.look, part, !!CAPACITY[kind]), part === 'leaf' ? CAPACITY[kind] ?? 3200 : part === 'root' ? 1600 : 400);
    b.mesh.name = `plants-${key}`;
    this.batches.set(key, b); this.group.add(b.mesh);
    return b;
  }

  /** Rebuilds only the species whose plants changed visibly since the last call. */
  update(list: PlantState[], level: number, force = false) {
    const dirty = new Set<string>(), seen = new Set<number>();
    for (const p of list) {
      seen.add(p.item.id);
      const s = `${p.item.kind}|${p.size.toFixed(2)}|${p.health.toFixed(1)}|${p.item.x.toFixed(3)}|${p.item.y.toFixed(3)}|${p.item.z.toFixed(3)}|${p.item.turn.toFixed(2)}`;
      if (force || this.drawn.get(p.item.id) !== s) { dirty.add(p.item.kind); this.drawn.set(p.item.id, s); }
    }
    const kinds = [...seen].sort().join();
    if (kinds !== this.stamp) { for (const b of this.batches.keys()) dirty.add(b.split(':')[0]); for (const id of this.drawn.keys()) if (!seen.has(id)) this.drawn.delete(id); this.stamp = kinds; }
    for (const kind of dirty) {
      const used = new Map<Part, Batch>();
      const get = (part: Part) => { let b = used.get(part); if (!b) { b = this.batch(kind, part); b.begin(); used.set(part, b); } return b; };
      get('leaf');
      for (const part of ['stem', 'root'] as Part[]) if (this.batches.has(`${kind}:${part}`)) get(part);
      for (const p of list) {
        if (p.item.kind !== kind) continue;
        const r = rng(p.item.seed * 7919 + 13), floats = !!PLANTS.find((q) => q.id === kind)?.floating, ct = Math.cos(p.item.turn), st = Math.sin(p.item.turn);
        const y0 = floats ? 0 : p.item.y;
        KINDS[kind].grow(p.size, r, (part, l) => {
          const x = p.item.x + l.x * ct - l.z * st, z = p.item.z + l.x * st + l.z * ct;
          get(part).put(x, y0 + l.y, z, { ...l, yaw: l.yaw + p.item.turn }, (l.yaw * 3.7 + l.len + p.item.seed) % 1000, p.health, y0);
        }, level - y0);
      }
      for (const b of used.values()) b.end();
    }
  }

  leafCount(): number { let n = 0; for (const b of this.batches.values()) n += (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount; return n; }
}

const clamp01 = (x: N) => x.clamp(0, 1);

function stemGeometry(): THREE.BufferGeometry {
  const seg = 14, side = 6, pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= side; j++) { const a = (j / side) * TAU, r = 0.024 * (1 - (i / seg) * 0.45); pos.push(Math.cos(a) * r, i / seg, Math.sin(a) * r); uvs.push(j / side, i / seg); }
  for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) { const a = i * (side + 1) + j, b = a + side + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  return finish(pos, uvs, idx);
}


/** A plain copy of one plant with per-vertex colour, for catalogue pictures. */
export function plantPreview(kind: string): { pos: number[]; col: number[]; idx: number[] } {
  const out = { pos: [] as number[], col: [] as number[], idx: [] as number[] }, k = KINDS[kind], leaf = k.leaf(), stem = stemGeometry(), a = new THREE.Color(k.look.young), b = new THREE.Color(k.look.mature), c = new THREE.Color();
  let skip = 0;
  k.grow(0.8, rng(21), (part, l) => {
    if ((kind === 'hairgrass' || kind === 'montecarlo') && skip++ % 2) return;
    const g = part === 'leaf' ? leaf : stem, p = g.attributes.position, uv = g.attributes.uv, base = out.pos.length / 3, curl = l.curl + 0.001, cy = Math.cos(l.yaw), sy = Math.sin(l.yaw);
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i), ang = l.lean + curl * t, o = ((Math.cos(l.lean) - Math.cos(ang)) / curl) * l.len, u = ((Math.sin(ang) - Math.sin(l.lean)) / curl) * l.len, sx = p.getX(i) * l.width, nz = p.getZ(i) * l.width, nf = Math.cos(ang) * nz, nu = -Math.sin(ang) * nz;
      out.pos.push(l.x + cy * (o + nf) - sy * sx, l.y + u + nu, l.z + sy * (o + nf) + cy * sx);
      c.lerpColors(a, b, clamp(l.hue * 0.75 + (1 - uv.getY(i)) * 0.2)); const rib = part === 'leaf' && k.look.rib ? 1 + 0.5 * smooth(0.16, 0.03, Math.abs(uv.getX(i) - 0.5)) * k.look.rib : 1;
      out.col.push(c.r * rib, c.g * rib, c.b * rib);
    }
    for (let i = 0; i < g.userData.full; i++) out.idx.push(base + g.index!.getX(i));
  }, 4.4);
  return out;
}
