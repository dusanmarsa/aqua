// Fish anatomy: body profiles, fins and painted skin for each species.
// Local frame: +x towards the snout, +y dorsal, +z the fish's right side; total length is 1.
import * as THREE from 'three/webgpu';
import { clamp, fbm, lerp, noise3, smooth, worley } from './rand';

/** Part codes stored per vertex; the shader moves each part its own way. */
export const PART = { body: 0, caudal: 1, dorsal: 2, anal: 3, pectoral: 4, pelvic: 5, eye: 6, barbel: 7, adipose: 8 } as const;

type Px = [r: number, g: number, b: number, sheen: number];
type FinPx = [r: number, g: number, b: number, alpha: number];

interface FinShape {
  /** Base from body station `a` to `b` (0 snout, 1 tail base). */
  a: number; b: number;
  /** Ray length along the base, 0..1 from front to back. */
  len: (t: number) => number;
  /** Backward sweep of the rays, radians from vertical, front and back. */
  sweep: [number, number];
}

export interface FishModel {
  /** Share of the total length taken by the body without the tail fin. */
  trunk: number;
  /** Rows of [station, dorsal height, ventral depth, half width], all relative to total length. */
  profile: [number, number, number, number][];
  /** 2 is an ellipse; larger is boxier, smaller is keeled. */
  section: number;
  /** Flattens the underside, for bottom dwellers. */
  belly?: number;
  eye: { s: number; y: number; r: number; iris: number; out?: number };
  caudal: { spread: number; len: (t: number) => number; ruffle?: number; rise?: number };
  dorsal: FinShape & { ruffle?: number };
  anal?: FinShape & { ruffle?: number };
  pectoral: { s: number; y: number; len: number; width: number; down: number };
  pelvic: { s: number; len: number; width: number; thread?: number };
  adipose?: number;
  barbels?: { s: number; y: number; z: number; len: number; dx: number; dy: number }[];
  scales: [number, number];
  scaleDepth: number;
  /** Tail beat envelope: head sway, tail sweep, waves along the body. */
  swim: [number, number, number];
  gloss: number;
  /** Share of light that passes through the body. */
  clear: number;
  skin: (u: number, v: number) => Px;
  fin: (part: number, ray: number, along: number) => FinPx;
}

const mix4 = (a: Px, b: Px | FinPx, t: number): Px => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
const band = (x: number, lo: number, hi: number, soft: number) => smooth(lo - soft, lo + soft, x) * (1 - smooth(hi - soft, hi + soft, x));
/** Countershading: `v` runs from the back (0) to the belly (1). */
const counter = (v: number, back: Px, flank: Px, belly: Px, a = 0.3, b = 0.72): Px => (v < a ? mix4(back, flank, smooth(0, a, v)) : mix4(flank, belly, smooth(b - 0.18, b + 0.12, v)));
const speck = (u: number, v: number, f = 60) => noise3(u * f, v * f * 0.5, 3);
/** Clear membrane with darker rays. */
const clearFin = (c: [number, number, number], alpha: number) => (_p: number, ray: number, along: number): FinPx => { const r = Math.pow(Math.abs(Math.sin(ray * Math.PI * 12)), 6); return [c[0], c[1], c[2], alpha * (0.5 + r * 0.5) * (1 - along * 0.45)]; };
const rays = (ray: number, n: number) => Math.pow(Math.abs(Math.cos(ray * Math.PI * n)), 5);

const fork = (depth: number, len: number, round = 0) => (t: number) => { const e = Math.abs(t * 2 - 1); return len * (1 - depth * (1 - Math.pow(e, 1.5)) - round * Math.pow(e, 4)); };
const fan = (len: number, round = 0.12) => (t: number) => len * (1 - round * Math.pow(Math.abs(t * 2 - 1), 3));
const tri = (len: number, back = 0.35) => (t: number) => len * (t < 0.16 ? smooth(-0.06, 0.16, t) : lerp(1, back, Math.pow((t - 0.16) / 0.84, 0.75)));

const tetraFins = (tall: number): Pick<FishModel, 'dorsal' | 'anal' | 'pectoral' | 'pelvic' | 'adipose' | 'caudal'> => ({
  caudal: { spread: 0.62, len: fork(0.52, 0.215) },
  dorsal: { a: 0.5, b: 0.63, len: tri(tall, 0.42), sweep: [0.5, 0.9] },
  anal: { a: 0.62, b: 0.88, len: tri(0.095, 0.28), sweep: [0.55, 0.85] },
  pectoral: { s: 0.27, y: -0.035, len: 0.105, width: 0.5, down: 0.45 },
  pelvic: { s: 0.47, len: 0.085, width: 0.42 }, adipose: 0.84,
});

export const FISH_MODELS: Record<string, FishModel> = {
  neon: {
    trunk: 0.8, section: 2.1, ...tetraFins(0.115),
    profile: [[0, 0.004, 0.004, 0.003], [0.03, 0.026, 0.022, 0.018], [0.1, 0.056, 0.048, 0.036], [0.2, 0.082, 0.078, 0.049], [0.34, 0.1, 0.104, 0.055], [0.48, 0.104, 0.108, 0.052], [0.64, 0.083, 0.082, 0.038], [0.8, 0.052, 0.049, 0.022], [0.92, 0.038, 0.036, 0.014], [1, 0.042, 0.04, 0.008]],
    eye: { s: 0.115, y: 0.014, r: 0.029, iris: 0x7fd8e8 }, scales: [30, 9], scaleDepth: 0.35, swim: [0.018, 0.085, 0.95], gloss: 0.34, clear: 0.4,
    skin: (u, v) => {
      let c = counter(v, [0.3, 0.3, 0.17, 0.25], [0.5, 0.5, 0.42, 0.45], [0.82, 0.84, 0.82, 0.55]);
      c = mix4(c, [0.8, 0.84, 0.86, 0.7], band(u, 0.12, 0.5, 0.06) * smooth(0.52, 0.66, v));
      c = mix4(c, [0.85, 0.045, 0.035, 0.3], smooth(0.46, 0.56, u) * band(v, 0.5, 0.93, 0.05));
      const y = 0.395 + Math.sin(u * 3) * 0.012;
      c = mix4(c, [0.02, 0.72, 0.98, 1], band(v, y - 0.105, y + 0.095, 0.022) * band(u, 0.04, 0.88, 0.025));
      return mix4(c, [0.12, 0.12, 0.1, 0], smooth(0.35, 0.8, speck(u, v)) * 0.35 * (1 - smooth(0.2, 0.34, v)));
    },
    fin: clearFin([0.86, 0.88, 0.84], 0.34),
  },
  cardinal: {
    trunk: 0.8, section: 2.1, ...tetraFins(0.12),
    profile: [[0, 0.004, 0.004, 0.003], [0.03, 0.026, 0.023, 0.018], [0.1, 0.055, 0.05, 0.036], [0.2, 0.08, 0.08, 0.048], [0.34, 0.097, 0.103, 0.053], [0.5, 0.1, 0.106, 0.05], [0.66, 0.08, 0.08, 0.036], [0.82, 0.05, 0.048, 0.021], [0.93, 0.038, 0.036, 0.013], [1, 0.042, 0.04, 0.008]],
    eye: { s: 0.112, y: 0.012, r: 0.028, iris: 0x6fd0f0 }, scales: [32, 9], scaleDepth: 0.35, swim: [0.018, 0.085, 0.95], gloss: 0.32, clear: 0.34,
    skin: (u, v) => {
      let c = counter(v, [0.26, 0.24, 0.13, 0.25], [0.45, 0.42, 0.34, 0.4], [0.84, 0.8, 0.78, 0.5], 0.3, 0.86);
      c = mix4(c, [0.9, 0.04, 0.03, 0.35], smooth(0.1, 0.2, u) * band(v, 0.5, 0.84 + smooth(0.4, 0.6, u) * 0.12, 0.05));
      c = mix4(c, [0.03, 0.62, 1, 1], band(v, 0.285, 0.485, 0.022) * band(u, 0.03, 0.95, 0.02));
      return c;
    },
    fin: (p, ray, along) => { const c = clearFin([0.9, 0.86, 0.84], 0.32)(p, ray, along); if (p === PART.caudal && along < 0.3) return [0.85, 0.12, 0.1, 0.5 * (1 - along * 3)]; return c; },
  },
  guppy: {
    trunk: 0.6, section: 2.15,
    profile: [[0, 0.012, 0.004, 0.006], [0.04, 0.026, 0.02, 0.02], [0.14, 0.044, 0.042, 0.034], [0.28, 0.058, 0.066, 0.041], [0.42, 0.063, 0.07, 0.04], [0.58, 0.055, 0.053, 0.031], [0.76, 0.044, 0.04, 0.02], [1, 0.04, 0.038, 0.009]],
    eye: { s: 0.13, y: 0.01, r: 0.019, iris: 0xd8d2a0 }, scales: [26, 9], scaleDepth: 0.5, swim: [0.02, 0.075, 1.05], gloss: 0.32, clear: 0.32,
    caudal: { spread: 0.88, len: (t) => 0.4 * (1 - 0.1 * Math.pow(Math.abs(t * 2 - 1), 2)), ruffle: 0.026, rise: 1.15 },
    dorsal: { a: 0.5, b: 0.62, len: (t) => 0.13 * (0.65 + t * 0.75), sweep: [0.9, 1.25], ruffle: 0.01 },
    anal: { a: 0.56, b: 0.66, len: tri(0.07, 0.5), sweep: [0.7, 0.9] },
    pectoral: { s: 0.27, y: -0.008, len: 0.075, width: 0.6, down: 0.2 }, pelvic: { s: 0.42, len: 0.05, width: 0.4 },
    skin: (u, v) => {
      let c = counter(v, [0.33, 0.33, 0.2, 0.35], [0.55, 0.55, 0.42, 0.6], [0.8, 0.8, 0.74, 0.5]);
      const n = fbm(u * 5, v * 2.4, 4.2, 2), m = fbm(u * 4.2 + 9, v * 2.2, 1.7, 2);
      c = mix4(c, [0.95, 0.42, 0.06, 0.4], smooth(0.12, 0.3, n) * smooth(0.3, 0.5, u));
      c = mix4(c, [0.1, 0.55, 0.85, 1], smooth(0.12, 0.32, m) * smooth(0.25, 0.45, u));
      c = mix4(c, [0.06, 0.06, 0.09, 0.2], smooth(0.32, 0.42, fbm(u * 6 + 3, v * 3, 7, 2)));
      return c;
    },
    fin: (p, ray, along) => {
      if (p === PART.pectoral || p === PART.pelvic || p === PART.anal) return clearFin([0.85, 0.85, 0.75], 0.3)(p, ray, along);
      const n = fbm(ray * 5 + 2, along * 4, 6, 3), r = rays(ray, 14);
      let c: Px = mix4([0.92, 0.34, 0.05, 0], [0.98, 0.68, 0.12, 0], smooth(-0.2, 0.4, n));
      c = mix4(c, [0.05, 0.13, 0.4, 0], smooth(0.1, 0.26, fbm(ray * 7, along * 6 + 4, 2, 2)) * 0.85); c = mix4(c, [0.05, 0.4, 0.75, 0], (1 - smooth(0.05, 0.3, along)) * 0.7);
      return [c[0], c[1], c[2], 0.72 + r * 0.2 - smooth(0.9, 1, along) * 0.35];
    },
  },
  betta: {
    trunk: 0.56, section: 2.2,
    profile: [[0, 0.012, 0.006, 0.008], [0.04, 0.026, 0.024, 0.024], [0.14, 0.044, 0.046, 0.038], [0.3, 0.062, 0.066, 0.044], [0.46, 0.068, 0.068, 0.042], [0.64, 0.064, 0.06, 0.034], [0.82, 0.054, 0.05, 0.023], [1, 0.05, 0.048, 0.011]],
    eye: { s: 0.135, y: 0.008, r: 0.0155, iris: 0x2f7f94 }, scales: [28, 10], scaleDepth: 0.75, swim: [0.022, 0.06, 1.1], gloss: 0.3, clear: 0.08,
    caudal: { spread: 1.28, len: (t) => 0.44 * (1 - 0.05 * Math.cos(t * 40)) * (0.94 + 0.06 * Math.sin(t * 9)), ruffle: 0.042, rise: 0.9 },
    dorsal: { a: 0.5, b: 0.8, len: (t) => 0.2 * (0.55 + 0.75 * Math.sin(t * 2.2)), sweep: [0.55, 1.05], ruffle: 0.022 },
    anal: { a: 0.36, b: 0.97, len: (t) => 0.13 + 0.17 * Math.pow(t, 0.8), sweep: [0.35, 0.95], ruffle: 0.028 },
    pectoral: { s: 0.29, y: -0.012, len: 0.085, width: 0.62, down: 0.2 }, pelvic: { s: 0.27, len: 0.19, width: 0.13, thread: 0.5 },
    skin: (u, v) => {
      const head = 1 - smooth(0.12, 0.24, u), n = fbm(u * 8, v * 5, 2, 3);
      let c: Px = [0.02, 0.08 + n * 0.05, 0.42 + n * 0.16, 0.95];
      c = mix4(c, [0.05, 0.42, 0.66, 1], smooth(0.0, 0.4, n) * 0.6 * band(v, 0.2, 0.75, 0.15)); c = mix4(c, [0.05, 0.035, 0.05, 0.2], head * 0.9);
      return mix4(c, [0.35, 0.02, 0.05, 0.3], band(v, 0.55, 0.8, 0.08) * band(u, 0.17, 0.24, 0.03) * 0.8);
    },
    fin: (p, ray, along) => {
      if (p === PART.pectoral) return clearFin([0.6, 0.66, 0.8], 0.28)(p, ray, along);
      const r = rays(ray, p === PART.caudal ? 15 : 12), n = fbm(ray * 6, along * 3, 3, 3);
      const red = smooth(0.35, 0.85, along + n * 0.25) * (p === PART.pelvic ? 1.4 : 1);
      const c = mix4([0.02, 0.1, 0.5, 0], [0.55, 0.02, 0.07, 0], clamp(red)), k = 0.75 + r * 0.55;
      return [c[0] * k, c[1] * k, c[2] * k, 0.86 - along * 0.18 + r * 0.1];
    },
  },
  angelfish: {
    trunk: 0.72, section: 1.75,
    profile: [[0, 0.01, 0.01, 0.006], [0.04, 0.045, 0.035, 0.018], [0.12, 0.105, 0.09, 0.034], [0.24, 0.19, 0.165, 0.046], [0.38, 0.265, 0.24, 0.05], [0.52, 0.28, 0.262, 0.046], [0.66, 0.225, 0.215, 0.036], [0.8, 0.125, 0.125, 0.023], [0.9, 0.07, 0.07, 0.015], [1, 0.066, 0.064, 0.008]],
    eye: { s: 0.155, y: 0.02, r: 0.0265, iris: 0xd23a22 }, scales: [38, 20], scaleDepth: 0.32, swim: [0.01, 0.045, 0.8], gloss: 0.3, clear: 0.12,
    caudal: { spread: 0.55, len: (t) => 0.26 * (1 + 0.28 * Math.pow(Math.abs(t * 2 - 1), 6)), rise: 1.1 },
    dorsal: { a: 0.36, b: 0.87, len: (t) => (t < 0.62 ? lerp(0.09, 0.42, Math.pow(t / 0.62, 1.5)) : lerp(0.42, 0.13, smooth(0.62, 1, t))), sweep: [0.55, 1.1] },
    anal: { a: 0.42, b: 0.88, len: (t) => (t < 0.55 ? lerp(0.1, 0.46, Math.pow(t / 0.55, 1.4)) : lerp(0.46, 0.13, smooth(0.55, 1, t))), sweep: [0.5, 1.1] },
    pectoral: { s: 0.33, y: -0.03, len: 0.13, width: 0.42, down: 0.25 }, pelvic: { s: 0.34, len: 0.5, width: 0.05, thread: 0.9 },
    skin: (u, v) => {
      let c = counter(v, [0.52, 0.47, 0.33, 0.5], [0.72, 0.73, 0.68, 0.8], [0.86, 0.86, 0.82, 0.7], 0.34, 0.8);
      c = mix4(c, [0.7, 0.52, 0.2, 0.4], (1 - smooth(0.05, 0.3, v)) * band(u, 0.05, 0.5, 0.1) * 0.55);
      const wob = fbm(u * 3, v * 3, 5, 2) * 0.02, bar = (at: number, w: number) => band(u + wob, at - w, at + w, 0.012);
      const dark = Math.max(bar(0.155 + (v - 0.45) * 0.05, 0.016), bar(0.46, 0.03) * 0.96, bar(0.745, 0.036), bar(0.96, 0.02));
      return mix4(mix4(c, [0.04, 0.04, 0.05, 0.25], dark), [0.2, 0.2, 0.18, 0.2], smooth(0.45, 0.8, speck(u, v, 40)) * 0.18);
    },
    fin: (p, ray, along) => {
      const r = rays(ray, p === PART.caudal ? 10 : 18);
      if (p === PART.pelvic) return [0.8, 0.82, 0.84, 0.9];
      if (p === PART.pectoral) return clearFin([0.9, 0.9, 0.88], 0.25)(p, ray, along);
      const stripe = p === PART.caudal ? 0.3 * smooth(0.6, 0.9, Math.sin(along * 14)) : band(ray, 0.5, 0.78, 0.07) * 0.9 + 0.22 * smooth(0.5, 0.9, Math.sin(along * 26 + ray * 6));
      const l = lerp(0.74, 0.07, stripe);
      return [l, l * 0.99, l * 0.95, 0.5 + r * 0.24 + stripe * 0.3 - along * 0.16];
    },
  },
  danio: {
    trunk: 0.81, section: 2.15,
    profile: [[0, 0.01, 0.003, 0.005], [0.04, 0.024, 0.022, 0.018], [0.14, 0.045, 0.05, 0.034], [0.28, 0.062, 0.076, 0.043], [0.44, 0.068, 0.084, 0.043], [0.6, 0.063, 0.07, 0.036], [0.78, 0.048, 0.048, 0.024], [0.92, 0.036, 0.035, 0.014], [1, 0.038, 0.037, 0.008]],
    eye: { s: 0.105, y: 0.006, r: 0.0215, iris: 0xd8c27a }, scales: [30, 8], scaleDepth: 0.35, swim: [0.022, 0.1, 1.15], gloss: 0.28, clear: 0.12,
    caudal: { spread: 0.56, len: fork(0.42, 0.2) }, dorsal: { a: 0.56, b: 0.69, len: tri(0.1, 0.55), sweep: [0.65, 0.95] }, anal: { a: 0.6, b: 0.83, len: tri(0.09, 0.42), sweep: [0.5, 0.85] },
    pectoral: { s: 0.24, y: -0.03, len: 0.11, width: 0.42, down: 0.35 }, pelvic: { s: 0.46, len: 0.07, width: 0.4 },
    barbels: [{ s: 0.03, y: -0.014, z: 0.012, len: 0.05, dx: -0.6, dy: -0.8 }],
    skin: (u, v) => {
      let c = counter(v, [0.4, 0.36, 0.17, 0.45], [0.86, 0.78, 0.48, 0.85], [0.9, 0.89, 0.84, 0.7], 0.2, 0.86);
      const s = Math.sin((v - 0.17) * Math.PI * 2 * 5.1), on = smooth(0.12, 0.24, u) * band(v, 0.16, 0.83, 0.03);
      c = mix4(c, [0.05, 0.09, 0.32, 0.55], smooth(-0.15, 0.35, s) * on);
      return mix4(c, [0.75, 0.74, 0.7, 0.8], (1 - smooth(0.13, 0.22, u)) * smooth(0.4, 0.6, v) * 0.7);
    },
    fin: (p, ray, along) => {
      const striped = p === PART.caudal || p === PART.anal;
      if (!striped) return clearFin([0.88, 0.86, 0.7], 0.32)(p, ray, along);
      const s = p === PART.caudal ? Math.sin(ray * Math.PI * 9) : Math.sin(along * Math.PI * 5 + 1), k = smooth(-0.1, 0.4, s);
      return [lerp(0.88, 0.08, k), lerp(0.8, 0.12, k), lerp(0.5, 0.36, k), 0.46 + k * 0.28 - along * 0.12];
    },
  },
  cory: {
    trunk: 0.8, section: 2.5, belly: 0.55,
    profile: [[0, 0.012, 0.012, 0.012], [0.04, 0.05, 0.035, 0.036], [0.12, 0.1, 0.06, 0.07], [0.24, 0.148, 0.078, 0.092], [0.36, 0.165, 0.085, 0.094], [0.52, 0.134, 0.082, 0.077], [0.7, 0.096, 0.068, 0.05], [0.86, 0.064, 0.052, 0.027], [1, 0.062, 0.056, 0.011]],
    eye: { s: 0.16, y: 0.062, r: 0.0215, iris: 0xc99a4a }, scales: [24, 2], scaleDepth: 1, swim: [0.02, 0.085, 0.9], gloss: 0.36, clear: 0.05,
    caudal: { spread: 0.6, len: fork(0.38, 0.2) }, dorsal: { a: 0.3, b: 0.5, len: tri(0.185, 0.36), sweep: [0.38, 0.95] }, anal: { a: 0.68, b: 0.8, len: tri(0.095, 0.5), sweep: [0.6, 0.9] },
    pectoral: { s: 0.24, y: -0.05, len: 0.155, width: 0.4, down: 0.5 }, pelvic: { s: 0.46, len: 0.09, width: 0.5 }, adipose: 0.86,
    barbels: [{ s: 0.012, y: -0.012, z: 0.014, len: 0.075, dx: 0.35, dy: -1 }, { s: 0.02, y: -0.014, z: 0.022, len: 0.06, dx: -0.2, dy: -1 }],
    skin: (u, v) => {
      let c = counter(v, [0.24, 0.2, 0.12, 0.4], [0.52, 0.42, 0.28, 0.5], [0.8, 0.66, 0.54, 0.2], 0.28, 0.7);
      c = mix4(c, [0.24, 0.36, 0.22, 0.95], band(v, 0.14, 0.52, 0.14) * band(u, 0.22, 0.74, 0.14) * 0.6); c = mix4(c, [0.72, 0.4, 0.2, 0.5], (1 - smooth(0.1, 0.2, v)) * band(u, 0.18, 0.4, 0.05) * 0.8);
      // Two rows of overlapping bony plates.
      const seam = u > 0.3 ? smooth(0.12, 0.02, Math.abs(((u * 24 + Math.abs(v - 0.46) * 3) % 1) - 0.5) * 0.9) * 0.24 + smooth(0.02, 0.0, Math.abs(v - 0.46)) * 0.3 : 0;
      return mix4(c, [0.14, 0.11, 0.07, 0.2], seam + smooth(0.3, 0.7, speck(u, v, 50)) * 0.14);
    },
    fin: (p, ray, along) => { const r = rays(ray, p === PART.caudal ? 9 : 6); return [0.76, 0.62, 0.44, 0.34 + r * 0.42 - along * 0.14]; },
  },
  oto: {
    trunk: 0.82, section: 2.3, belly: 0.8,
    profile: [[0, 0.01, 0.018, 0.022], [0.04, 0.034, 0.03, 0.045], [0.14, 0.068, 0.036, 0.064], [0.28, 0.092, 0.042, 0.071], [0.42, 0.093, 0.043, 0.064], [0.6, 0.07, 0.04, 0.045], [0.8, 0.044, 0.034, 0.024], [1, 0.038, 0.034, 0.009]],
    eye: { s: 0.17, y: 0.032, r: 0.0195, iris: 0xb9a06a }, scales: [24, 4], scaleDepth: 0.6, swim: [0.02, 0.09, 1.0], gloss: 0.5, clear: 0.1,
    caudal: { spread: 0.5, len: fork(0.22, 0.18) }, dorsal: { a: 0.36, b: 0.5, len: tri(0.145, 0.4), sweep: [0.4, 0.95] }, anal: { a: 0.62, b: 0.7, len: tri(0.07, 0.6), sweep: [0.6, 0.9] },
    pectoral: { s: 0.25, y: -0.034, len: 0.14, width: 0.42, down: 0.25 }, pelvic: { s: 0.42, len: 0.09, width: 0.45 },
    skin: (u, v) => {
      let c = counter(v, [0.42, 0.36, 0.22, 0.2], [0.6, 0.53, 0.36, 0.3], [0.9, 0.87, 0.8, 0.2], 0.3, 0.62);
      c = mix4(c, [0.12, 0.09, 0.06, 0.1], band(v + fbm(u * 9, v, 3, 2) * 0.03, 0.42, 0.56, 0.03) * smooth(0.02, 0.1, u)); c = mix4(c, [0.1, 0.08, 0.05, 0.1], band(u, 0.94, 1, 0.02) * band(v, 0.2, 0.8, 0.1));
      return mix4(c, [0.2, 0.16, 0.09, 0.1], smooth(0.05, 0.4, fbm(u * 16, v * 9, 8, 3)) * (1 - smooth(0.36, 0.46, v)) * 0.7);
    },
    fin: (_part, ray, along) => { const s = smooth(0.1, 0.6, Math.sin(along * 15 + ray * 3)); return [lerp(0.75, 0.25, s), lerp(0.68, 0.2, s), lerp(0.5, 0.12, s), 0.36 + rays(ray, 7) * 0.24 + s * 0.14]; },
  },
  cherrybarb: {
    trunk: 0.8, section: 2.2,
    profile: [[0, 0.008, 0.006, 0.005], [0.04, 0.03, 0.026, 0.021], [0.14, 0.062, 0.057, 0.04], [0.28, 0.092, 0.087, 0.052], [0.42, 0.104, 0.096, 0.053], [0.58, 0.092, 0.084, 0.044], [0.76, 0.062, 0.056, 0.028], [0.9, 0.044, 0.041, 0.016], [1, 0.046, 0.043, 0.009]],
    eye: { s: 0.125, y: 0.014, r: 0.0225, iris: 0xd9a24c }, scales: [22, 8], scaleDepth: 0.85, swim: [0.02, 0.085, 0.95], gloss: 0.38, clear: 0.1,
    caudal: { spread: 0.6, len: fork(0.44, 0.205) }, dorsal: { a: 0.42, b: 0.58, len: tri(0.15, 0.55), sweep: [0.45, 0.85] }, anal: { a: 0.66, b: 0.77, len: tri(0.1, 0.55), sweep: [0.5, 0.85] },
    pectoral: { s: 0.25, y: -0.04, len: 0.105, width: 0.45, down: 0.35 }, pelvic: { s: 0.46, len: 0.095, width: 0.45 },
    barbels: [{ s: 0.02, y: -0.012, z: 0.012, len: 0.03, dx: -0.5, dy: -0.9 }],
    skin: (u, v) => {
      const n = fbm(u * 6, v * 4, 3, 3);
      let c = counter(v, [0.36, 0.1, 0.07, 0.3], [0.74, 0.115, 0.075, 0.42], [0.86, 0.32, 0.22, 0.4], 0.3, 0.86);
      c = mix4(c, [0.1, 0.03, 0.03, 0.2], band(v + n * 0.05, 0.4, 0.52, 0.035) * band(u, 0.02, 0.98, 0.02) * 0.82); c = mix4(c, [0.88, 0.55, 0.3, 0.6], band(v, 0.3, 0.38, 0.03) * 0.42);
      return c;
    },
    fin: (_part, ray, along) => { const r = rays(ray, 9); return [0.8, 0.13, 0.08, 0.5 + r * 0.34 - along * 0.22]; },
  },
  harlequin: {
    trunk: 0.79, section: 2.05,
    profile: [[0, 0.006, 0.006, 0.004], [0.04, 0.034, 0.03, 0.02], [0.13, 0.078, 0.07, 0.038], [0.26, 0.118, 0.112, 0.05], [0.4, 0.14, 0.132, 0.053], [0.55, 0.124, 0.118, 0.045], [0.72, 0.08, 0.078, 0.029], [0.88, 0.046, 0.045, 0.015], [1, 0.046, 0.044, 0.008]],
    eye: { s: 0.125, y: 0.014, r: 0.0265, iris: 0xe3c07a }, scales: [25, 10], scaleDepth: 0.45, swim: [0.018, 0.08, 0.92], gloss: 0.32, clear: 0.2,
    caudal: { spread: 0.62, len: fork(0.5, 0.215) }, dorsal: { a: 0.44, b: 0.57, len: tri(0.16, 0.45), sweep: [0.5, 0.95] }, anal: { a: 0.62, b: 0.76, len: tri(0.11, 0.45), sweep: [0.55, 0.9] },
    pectoral: { s: 0.26, y: -0.045, len: 0.11, width: 0.42, down: 0.4 }, pelvic: { s: 0.47, len: 0.09, width: 0.4 },
    skin: (u, v) => {
      let c = counter(v, [0.56, 0.25, 0.12, 0.35], [0.88, 0.48, 0.3, 0.6], [0.92, 0.78, 0.68, 0.6], 0.3, 0.8);
      c = mix4(c, [0.86, 0.72, 0.6, 0.75], (1 - smooth(0.12, 0.34, u)) * band(v, 0.3, 0.9, 0.1) * 0.8);
      // The lambchop: a wedge that starts at mid-body and tapers into the tail.
      const t = clamp((u - 0.47) / 0.5), top = lerp(0.24, 0.43, t), low = lerp(0.8, 0.56, Math.pow(t, 0.7));
      return mix4(c, [0.035, 0.04, 0.075, 0.45], band(v, top, low, 0.022) * smooth(0.455, 0.48, u + (v - 0.5) * 0.09));
    },
    fin: (p, ray, along) => { const r = rays(ray, 9), warm = p === PART.caudal || p === PART.dorsal || p === PART.anal; const c = warm ? [0.93, 0.36, 0.16] : [0.9, 0.8, 0.7]; return [c[0], c[1], c[2], (warm ? 0.44 : 0.24) + r * 0.24 - along * 0.24]; },
  },
  gourami: {
    trunk: 0.79, section: 1.85,
    profile: [[0, 0.01, 0.008, 0.006], [0.04, 0.042, 0.04, 0.02], [0.13, 0.092, 0.098, 0.038], [0.26, 0.142, 0.16, 0.05], [0.4, 0.168, 0.188, 0.052], [0.56, 0.158, 0.178, 0.046], [0.74, 0.122, 0.13, 0.034], [0.9, 0.076, 0.078, 0.019], [1, 0.066, 0.066, 0.009]],
    eye: { s: 0.13, y: 0.018, r: 0.0245, iris: 0xd8432a }, scales: [28, 14], scaleDepth: 0.55, swim: [0.014, 0.055, 0.85], gloss: 0.32, clear: 0.06,
    caudal: { spread: 0.72, len: fan(0.21, 0.14) },
    dorsal: { a: 0.3, b: 0.93, len: (t) => 0.07 + 0.105 * Math.pow(t, 0.9) * (1 - 0.5 * smooth(0.86, 1, t)), sweep: [0.5, 1.05] },
    anal: { a: 0.3, b: 0.95, len: (t) => 0.055 + 0.09 * Math.pow(t, 0.9) * (1 - 0.5 * smooth(0.86, 1, t)), sweep: [0.4, 1.0] },
    pectoral: { s: 0.27, y: -0.02, len: 0.125, width: 0.45, down: 0.2 }, pelvic: { s: 0.25, len: 0.46, width: 0.022, thread: 1 },
    skin: (u, v) => {
      const wob = fbm(u * 4, v * 4, 3, 2) * 0.5, s = Math.sin((u * 13.5 - Math.abs(v - 0.45) * 2.6 + wob) * Math.PI * 2);
      let c = mix4([0.78, 0.15, 0.05, 0.35], [0.12, 0.56, 0.74, 1], smooth(-0.1, 0.45, s));
      c = mix4(c, [0.35, 0.16, 0.09, 0.3], (1 - smooth(0.05, 0.2, v)) * 0.55); c = mix4(c, [0.1, 0.42, 0.66, 1], (1 - smooth(0.17, 0.27, u)) * smooth(0.5, 0.66, v) * 0.9); c = mix4(c, [0.7, 0.24, 0.1, 0.35], (1 - smooth(0.13, 0.22, u)) * (1 - smooth(0.45, 0.6, v)) * 0.8);
      return c;
    },
    fin: (p, ray, along) => {
      if (p === PART.pelvic) return [0.9, 0.38, 0.12, 0.95];
      if (p === PART.pectoral) return clearFin([0.9, 0.85, 0.8], 0.22)(p, ray, along);
      const s = smooth(0, 0.5, Math.sin(ray * 44 + along * 12)), edge = smooth(0.84, 0.95, along);
      const c = mix4([0.18, 0.46, 0.64, 0], [0.86, 0.2, 0.06, 0], clamp(s + edge)); return [c[0], c[1], c[2], 0.66 + rays(ray, 14) * 0.2];
    },
  },
  pleco: {
    trunk: 0.76, section: 2.35, belly: 0.88,
    profile: [[0, 0.008, 0.018, 0.026], [0.05, 0.04, 0.03, 0.065], [0.16, 0.082, 0.036, 0.098], [0.3, 0.112, 0.04, 0.108], [0.44, 0.106, 0.042, 0.092], [0.62, 0.076, 0.042, 0.06], [0.8, 0.05, 0.036, 0.034], [0.92, 0.04, 0.032, 0.02], [1, 0.042, 0.034, 0.011]],
    eye: { s: 0.2, y: 0.062, r: 0.0125, iris: 0xb07a34 }, scales: [26, 5], scaleDepth: 1.1, swim: [0.02, 0.095, 0.95], gloss: 0.62, clear: 0,
    caudal: { spread: 0.62, len: (t) => 0.24 * (0.7 + 0.42 * t - 0.25 * Math.sin(t * Math.PI)), rise: 1.1 },
    dorsal: { a: 0.32, b: 0.62, len: (t) => 0.215 * (0.95 - t * 0.38), sweep: [0.42, 1.0] }, anal: { a: 0.72, b: 0.78, len: tri(0.08, 0.6), sweep: [0.7, 0.95] },
    pectoral: { s: 0.25, y: -0.03, len: 0.21, width: 0.42, down: 0.12 }, pelvic: { s: 0.46, len: 0.13, width: 0.5 }, adipose: 0.88,
    skin: (u, v) => {
      const [a, b] = worley(u * 17, v * 9, 2), net = smooth(0.04, 0.26, b - a), n = fbm(u * 5, v * 5, 3, 3);
      const c = mix4([0.44, 0.35, 0.2, 0.08], [0.13, 0.1, 0.065, 0.1], net); return mix4(mix4(c, [0.22, 0.17, 0.1, 0.05], clamp(0.3 + n * 0.6)), [0.62, 0.54, 0.4, 0.05], smooth(0.62, 0.8, v) * 0.6);
    },
    fin: (_p, ray, along) => { const [a] = worley(ray * 8, along * 8, 4), d = smooth(0.5, 0.24, a), r = rays(ray, 8); return [lerp(0.44, 0.12, d) + r * 0.06, lerp(0.35, 0.09, d) + r * 0.05, lerp(0.2, 0.05, d) + r * 0.02, 0.92]; },
  },
};

/** Monotone interpolation of the profile rows, so outlines never overshoot. */
function profileAt(m: FishModel, s: number): [number, number, number] {
  const p = m.profile;
  let i = 0;
  while (i < p.length - 2 && s > p[i + 1][0]) i++;
  const h = p[i + 1][0] - p[i][0], t = clamp((s - p[i][0]) / h), out: [number, number, number] = [0, 0, 0];
  const slope = (k: number, c: number) => {
    if (k <= 0) return (p[1][c] - p[0][c]) / (p[1][0] - p[0][0]) * 1.4;
    if (k >= p.length - 1) return 0;
    const a = (p[k][c] - p[k - 1][c]) / (p[k][0] - p[k - 1][0]), b = (p[k + 1][c] - p[k][c]) / (p[k + 1][0] - p[k][0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  for (let c = 1; c <= 3; c++) {
    const a = p[i][c], b = p[i + 1][c], ma = slope(i, c) * h, mb = slope(i + 1, c) * h, t2 = t * t, t3 = t2 * t;
    out[c - 1] = Math.max(0.0005, (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb);
  }
  return out;
}

class Mesher {
  pos: number[] = []; uv: number[] = []; part: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, u: number, v: number, part: number, rx = x, ry = y, rz = z): number { this.pos.push(x, y, z); this.uv.push(u, v); this.part.push(part, rx, ry, rz); return this.pos.length / 3 - 1; }
  grid(base: number, rows: number, cols: number, flip = false) { for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = base + i * (cols + 1) + j, b = a + cols + 1; if (flip) this.idx.push(a, b, a + 1, a + 1, b, b + 1); else this.idx.push(a, a + 1, b, b, a + 1, b + 1); } }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 4));
    g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}

/** Body and eyes in one mesh, fins in another because they are translucent. */
export function buildFish(m: FishModel): { body: THREE.BufferGeometry; fins: THREE.BufferGeometry } {
  const X = (s: number) => 0.5 - s * m.trunk;
  const b = new Mesher(), rings = 64, seg = 36;
  for (let i = 0; i <= rings; i++) {
    // Denser rings around the head, where the shape changes fastest.
    const s = Math.pow(i / rings, 1.25), [top, low, wide] = profileAt(m, s);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = 2 / m.section;
      let y = Math.sign(c) * Math.pow(Math.abs(c), e) * (c > 0 ? top : low), z = Math.sign(q) * Math.pow(Math.abs(q), e) * wide;
      if (m.belly && c < 0) { y = -low * Math.pow(Math.abs(c), lerp(e, 0.32, m.belly)); z *= 1 + m.belly * 0.12 * Math.abs(c); }
      // Gill covers stand slightly proud of the shoulder.
      const v = Math.abs(((j / seg) * 2) % 2 > 1 ? 2 - (j / seg) * 2 : (j / seg) * 2);
      z *= 1 + 0.07 * band(s, 0.17, 0.235, 0.018) * band(v, 0.3, 0.85, 0.12);
      b.vert(X(s), y, z, s, v, PART.body);
    }
  }
  b.grid(0, rings, seg, true);
  // Close the mouth.
  const nose = b.vert(0.5 + 0.002, 0, 0, 0, 0.5, PART.body);
  for (let j = 0; j < seg; j++) b.idx.push(nose, j, j + 1);

  const [et, el, ew] = profileAt(m, m.eye.s), ey = m.eye.y, ez = ew * Math.pow(Math.max(0.05, 1 - Math.pow(Math.abs(ey) / (ey > 0 ? et : el), m.section)), 1 / m.section);
  for (const side of [1, -1]) {
    const base = b.pos.length / 3, n = 10, k = 18, r = m.eye.r, ex = X(m.eye.s);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) {
      const f = (i / n) * Math.PI * 0.56, a = (j / k) * Math.PI * 2, sr = Math.sin(f) * r;
      b.vert(ex + Math.cos(a) * sr, ey + Math.sin(a) * sr, side * (ez - r * 0.36 + Math.cos(f) * r * 0.8), i / n, j / k, PART.eye);
    }
    b.grid(base, n, k, side > 0);
  }
  const body = b.build();
  // Weld the shading seam along the back.
  const nn = body.attributes.normal, v3 = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) { const a = i * (seg + 1), c = a + seg; v3.set(nn.getX(a) + nn.getX(c), nn.getY(a) + nn.getY(c), nn.getZ(a) + nn.getZ(c)).normalize(); nn.setXYZ(a, v3.x, v3.y, v3.z); nn.setXYZ(c, v3.x, v3.y, v3.z); }

  const f = new Mesher(), along = 9;
  const median = (shape: FinShape & { ruffle?: number }, sign: 1 | -1, part: number) => {
    const n = 26, base = f.pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = lerp(shape.a, shape.b, t), [top, low] = profileAt(m, s), x = X(s), y0 = sign * (sign > 0 ? top : low) * 0.93, sw = lerp(shape.sweep[0], shape.sweep[1], t), len = shape.len(t);
      for (let j = 0; j <= along; j++) {
        const k = j / along, bent = sw + k * 0.14, wave = Math.sin(t * 21) * (shape.ruffle ?? 0) * k * k;
        f.vert(x - Math.sin(bent) * len * k, y0 + sign * Math.cos(bent) * len * k, wave, t, k, part, x, y0, 0);
      }
    }
    f.grid(base, n, along);
  };
  median(m.dorsal, 1, PART.dorsal);
  if (m.anal) median(m.anal, -1, PART.anal);
  {
    const n = 34, base = f.pos.length / 3, [top, low] = profileAt(m, 1), x0 = X(0.985), c = m.caudal;
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = t * 2 - 1, ang = e * c.spread, len = c.len(t), y0 = e > 0 ? e * top * 0.92 : e * low * 0.92;
      for (let j = 0; j <= along + 3; j++) {
        const k = j / (along + 3), wave = Math.sin(t * 24 + 0.6) * (c.ruffle ?? 0) * k * k;
        f.vert(x0 - Math.cos(ang) * len * k, y0 + Math.sin(ang) * len * k * (c.rise ?? 1), wave, t, k, PART.caudal, x0, y0, 0);
      }
    }
    f.grid(base, n, along + 3);
  }
  const paired = (part: number, s: number, y: number, len: number, width: number, down: number, out: number, thread: number, side: number) => {
    const [, , w] = profileAt(m, s), n = thread ? 3 : 10, base = f.pos.length / 3, x = X(s), z = side * w * (part === PART.pelvic ? 0.32 : 0.9);
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = t * 2 - 1;
      for (let j = 0; j <= along; j++) {
        const k = j / along, reach = len * k * (1 - 0.32 * e * e), half = thread ? width * len * 0.5 * (1 - k * 0.9) : width * len * Math.pow(k, 0.75) * 0.5;
        const px = -Math.cos(down) * reach + Math.sin(down) * e * half, py = -Math.sin(down) * reach - Math.cos(down) * e * half - thread * k * k * len * 0.12;
        f.vert(x + px, y + py, z + side * out * reach, t, k, part, x, y, z);
      }
    }
    f.grid(base, n, along, side < 0);
  };
  for (const side of [1, -1]) {
    paired(PART.pectoral, m.pectoral.s, m.pectoral.y, m.pectoral.len, m.pectoral.width * 1.6, m.pectoral.down, 0.34, 0, side);
    const [, low] = profileAt(m, m.pelvic.s);
    paired(PART.pelvic, m.pelvic.s, -low * 0.9, m.pelvic.len, m.pelvic.width * 1.5, m.pelvic.thread ? 0.95 : 0.7, m.belly ? 0.55 : 0.16, m.pelvic.thread ?? 0, side);
    for (const q of m.barbels ?? []) {
      const base = f.pos.length / 3, x = X(q.s), z = side * q.z, l = Math.hypot(q.dx, q.dy);
      for (let i = 0; i <= 1; i++) for (let j = 0; j <= along; j++) { const k = j / along, w = 0.0035 * (1 - k * 0.7) * (i ? 1 : -1); f.vert(x + (q.dx / l) * q.len * k + w, q.y + (q.dy / l) * q.len * k, z + side * q.len * k * 0.35, 0.5, k * 0.3, PART.barbel, x, q.y, z); }
      f.grid(base, 1, along);
    }
  }
  if (m.adipose) median({ a: m.adipose, b: m.adipose + 0.04, len: (t) => 0.042 * Math.sin(Math.PI * clamp(t * 0.7 + 0.15)), sweep: [1, 1.2] }, 1, PART.adipose);
  return { body, fins: f.build() };
}

/** Skin: rgb colour with sheen in alpha. Rows run from back to belly. */
export function paintSkin(m: FishModel, W = 640, H = 256): THREE.DataTexture {
  const d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4, c = m.skin(u, v);
    // Shared anatomy: gill slit, mouth line and a soft shadow behind the eye.
    const gx = 0.225 + Math.pow(v - 0.55, 2) * -0.22, gill = smooth(0.011, 0.002, Math.abs(u - gx)) * band(v, 0.3, 0.86, 0.08) * 0.5;
    const mouth = smooth(0.03, 0.0, Math.abs(v - 0.53 - u * 0.9)) * (1 - smooth(0.02, 0.045, u)) * 0.6;
    const k = (1 - gill) * (1 - mouth) * (1 + fbm(u * 60, v * 30, 5, 3) * 0.07);
    d[i] = clamp(c[0] * k) * 255; d[i + 1] = clamp(c[1] * k) * 255; d[i + 2] = clamp(c[2] * k) * 255; d[i + 3] = clamp(c[3]) * 255;
  }
  return skinTexture(d, W, H);
}

/** Fin atlas: one column per fin kind. */
export const FIN_COLUMNS = 6;
export function paintFins(m: FishModel, W = 768, H = 128): THREE.DataTexture {
  const d = new Uint8Array(W * H * 4), cell = W / FIN_COLUMNS, parts = [PART.caudal, PART.dorsal, PART.anal, PART.pectoral, PART.pelvic, PART.adipose];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const col = Math.floor(x / cell), ray = clamp(((x % cell) - 4) / (cell - 8)), along = (y + 0.5) / H, i = (y * W + x) * 4, c = m.fin(parts[col], ray, along);
    const n = noise3(ray * 40, col * 9, 2), tatter = 1 - smooth(0.9 + n * 0.05, 0.99, along) * 0.75, seg = 1 - 0.08 * smooth(0.6, 1, Math.sin(along * 90 + ray * 9));
    d[i] = clamp(c[0] * seg) * 255; d[i + 1] = clamp(c[1] * seg) * 255; d[i + 2] = clamp(c[2] * seg) * 255; d[i + 3] = clamp(c[3] * tatter) * 255;
  }
  return skinTexture(d, W, H);
}

function skinTexture(d: Uint8Array, W: number, H: number): THREE.DataTexture {
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
