// Water optics. One analytic wave field drives the visible surface, the caustics cast on the
// scene and the light shafts, so what you see on the sand really is the surface above it.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { rng } from './rand';
import type { TankDims } from './types';

const {
  Fn, vec2, vec3, vec4, float, uniform, uniformArray, texture, positionWorld, positionGeometry, cameraPosition, output, exp, mix, max, min,
  smoothstep, varying, dFdx, dFdy, length, refract, normalize, abs, clamp, pow, Loop, interleavedGradientNoise, screenCoordinate, mx_noise_float,
} = tsl;

export const RINGS = 6;

/** Focal depths (dm) baked into the red, green and blue channels of the caustic map. */
const FOCUS = [1.1, 2.7, 4.8];

export class Water {
  readonly time = uniform(0) as N;
  readonly half = uniform(new THREE.Vector2()) as N;
  readonly level = uniform(4) as N;
  readonly lamp = uniform(1) as N;
  readonly lampColor = uniform(new THREE.Color(1, 0.96, 0.9)) as N;
  readonly moon = uniform(new THREE.Color(0.05, 0.085, 0.16)) as N;
  readonly turbidity = uniform(0) as N;
  readonly tannin = uniform(0) as N;
  readonly algae = uniform(0) as N;
  readonly agitation = uniform(1) as N;
  readonly outlet = uniform(new THREE.Vector2(4, -1.4)) as N;
  readonly air = uniform(new THREE.Vector3(0, 0, 0)) as N;
  readonly rayStrength = uniform(1) as N;
  readonly lightDir = uniform(new THREE.Vector3(0.16, -1, -0.1).normalize()) as N;
  private rings: THREE.Vector4[] = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -100, 0));
  private ringNode = uniformArray(this.rings, 'vec4') as N;
  private nextRing = 0;
  readonly caustics: THREE.RenderTarget;
  private causticScene = new THREE.Scene();
  private causticCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private waves: { kx: number; kz: number; a: number; w: number; p: number }[] = [];
  /** Extent of the caustic map beyond the tank footprint. */
  private readonly pad = 1.35;

  constructor(dims: TankDims) {
    this.half.value.set(dims.w / 2, dims.d / 2);
    const r = rng(7);
    // Mostly short ripples from the filter, over a couple of slow sloshing waves.
    const lengths = [4.6, 2.9, 1.9, 1.45, 1.12, 0.93, 0.78, 0.66, 0.55];
    lengths.forEach((l, i) => {
      const k = (Math.PI * 2) / l;
      const angle = Math.PI + (r() - 0.5) * 2.5 + (i % 3 === 0 ? 1.1 : 0);
      // Gravity-capillary dispersion in decimetres and seconds, slowed a little for calm viewing.
      const w = Math.sqrt(98.1 * k + 0.0728 * k * k * k) * 0.3;
      this.waves.push({ kx: Math.cos(angle) * k, kz: Math.sin(angle) * k, a: 0.036 / Math.pow(k, 1.12), w, p: r() * 6.28 });
    });
    this.caustics = new THREE.RenderTarget(1024, Math.round((1024 * dims.d) / dims.w / 32) * 32 || 512, {
      type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
    });
    this.buildCaustics(dims);
  }

  /** Surface height offset (x) and its slope (y, z) at a world xz position. */
  readonly surfaceAt = Fn(([p]: N[]) => {
    const h = float(0).toVar(), gx = float(0).toVar(), gz = float(0).toVar();
    const t = this.time;
    const near = exp(length(p.sub(this.outlet)).mul(-0.28)).mul(1.1).add(0.62).mul(this.agitation);
    for (const w of this.waves) {
      const ph = p.x.mul(w.kx).add(p.y.mul(w.kz)).sub(t.mul(w.w)).add(w.p);
      const s = ph.sin(), c = ph.cos();
      h.addAssign(s.mul(w.a));
      gx.addAssign(c.mul(w.a * w.kx));
      gz.addAssign(c.mul(w.a * w.kz));
    }
    h.mulAssign(near); gx.mulAssign(near); gz.mulAssign(near);
    // Rings from drops, food and rising bubbles.
    Loop(RINGS, ({ i }: N) => {
      const ring = this.ringNode.element(i);
      const age = max(t.sub(ring.z), 0);
      const d = p.sub(ring.xy);
      const rr = max(length(d), 0.02);
      const x = rr.sub(age.mul(2.6));
      const env = exp(x.mul(x).mul(-5)).mul(exp(age.mul(-1.5))).mul(ring.w);
      h.addAssign(x.mul(9).sin().mul(env).mul(0.03));
      const g = x.mul(9).cos().mul(env).mul(0.27).div(rr);
      gx.addAssign(d.x.mul(g)); gz.addAssign(d.y.mul(g));
    });
    // Constant boiling above the air stone.
    const da = p.sub(this.air.xy);
    const ra = max(length(da), 0.03);
    const ea = exp(ra.mul(-1.5)).mul(this.air.z);
    const pa = ra.mul(11).sub(t.mul(13));
    h.addAssign(pa.sin().mul(ea).mul(0.03));
    const ga = pa.cos().mul(ea).mul(0.33).div(ra);
    gx.addAssign(da.x.mul(ga)); gz.addAssign(da.y.mul(ga));
    return vec3(h, gx, gz);
  });

  ring(x: number, z: number, strength: number) {
    this.rings[this.nextRing].set(x, z, this.time.value, strength);
    this.nextRing = (this.nextRing + 1) % RINGS;
  }

  private buildCaustics(dims: TankDims) {
    const geo = new THREE.PlaneGeometry(2, 2, 300, Math.max(90, Math.round((300 * dims.d) / dims.w)));
    const flat = refract(this.lightDir, vec3(0, 1, 0), float(1 / 1.333));
    FOCUS.forEach((depth, channel) => {
      const m = new THREE.NodeMaterial();
      const at = positionGeometry.xy.mul(this.half).mul(this.pad);
      const s = this.surfaceAt(at);
      const n = normalize(vec3(s.y.negate(), 1, s.z.negate()));
      const r = refract(this.lightDir, n, float(1 / 1.333));
      const bent = at.add(r.xz.div(abs(r.y)).sub(flat.xz.div(abs(flat.y))).mul(depth));
      const before = varying(at), after = varying(bent);
      m.vertexNode = vec4(bent.div(this.half.mul(this.pad)).mul(vec2(1, -1)), 0, 1);
      // Light per area: how much the refracted patch shrank compared with the surface above it.
      const old = abs(dFdx(before.x).mul(dFdy(before.y)).sub(dFdx(before.y).mul(dFdy(before.x))));
      const now = max(abs(dFdx(after.x).mul(dFdy(after.y)).sub(dFdx(after.y).mul(dFdy(after.x)))), 1e-7);
      const e = min(old.div(now), 14);
      m.fragmentNode = vec4(channel === 0 ? e : 0, channel === 1 ? e : 0, channel === 2 ? e : 0, 1);
      m.blending = THREE.AdditiveBlending;
      m.transparent = true; m.depthTest = false; m.depthWrite = false; m.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = false;
      this.causticScene.add(mesh);
    });
  }

  /** Relative brightness (about 1 on average) of lamp light reaching world position `p`. */
  readonly causticAt = Fn(([p, blur]: N[]) => {
    const depth = max(this.level.sub(p.y), 0);
    const flat = refract(this.lightDir, vec3(0, 1, 0), float(1 / 1.333));
    const base = p.xz.sub(flat.xz.div(abs(flat.y)).mul(depth));
    const at = base.div(this.half.mul(this.pad)).mul(0.5).add(0.5);
    const c = texture(this.caustics.texture, at).level(blur).rgb;
    const a = mix(c.r, c.g, smoothstep(FOCUS[0], FOCUS[1], depth));
    const b = mix(a, c.b, smoothstep(FOCUS[1], FOCUS[2], depth));
    return mix(float(1), b, smoothstep(0, 0.5, depth));
  });

  /** Absorption per decimetre. Red goes first; tannins take the blues, algae and murk take all. */
  readonly sigma = Fn(() =>
    vec3(0.052, 0.017, 0.012)
      .add(vec3(0.012, 0.055, 0.15).mul(this.tannin))
      .add(vec3(0.2, 0.17, 0.19).mul(this.turbidity))
      .add(vec3(0.05, 0.012, 0.05).mul(this.algae)),
  );

  readonly scatter = Fn(([y]: N[]) => {
    const clear = vec3(0.008, 0.05, 0.058);
    const c = mix(clear, vec3(0.095, 0.062, 0.018), this.tannin.mul(0.75)).add(vec3(0.1, 0.12, 0.085).mul(this.turbidity));
    const up = y.div(this.level).clamp(0, 1);
    return c.mul(this.lamp.mul(mix(0.36, 1.3, up))).add(vec3(0.0011, 0.0034, 0.0056));
  });

  /** Colour for the key light: lamp, caustics and the loss on the way down. */
  lightColor(): N {
    return Fn(() => {
      const p = positionWorld;
      const depth = max(this.level.sub(p.y), 0);
      const inside = smoothstep(0.02, 0, max(abs(p.x).sub(this.half.x), abs(p.z).sub(this.half.y)));
      const soft = this.turbidity.mul(3.2);
      // Slightly different refraction per wavelength gives the fringes on bright lines.
      const g = this.causticAt(p, soft);
      const r = this.causticAt(p.add(vec3(0.009, 0, 0.006)), soft);
      const b = this.causticAt(p.sub(vec3(0.009, 0, 0.006)), soft);
      const c = pow(max(vec3(r, g, b), 0), vec3(1.5)).mul(0.86).add(0.13);
      const lit = mix(vec3(1), c, inside.mul(0.92));
      return this.lampColor.mul(this.lamp).add(this.moon.mul(1.5)).mul(lit).mul(exp(this.sigma().mul(depth).mul(inside).negate()));
    })();
  }

  /** Length of the view ray inside the water for the current fragment. */
  private readonly wetPath = Fn(([p]: N[]) => {
    const o = cameraPosition;
    const d = p.sub(o);
    const lo = vec3(this.half.x.negate(), 0, this.half.y.negate());
    const hi = vec3(this.half.x, this.level, this.half.y);
    const inv = vec3(1).div(d.add(vec3(1e-5)));
    const a = lo.sub(o).mul(inv), b = hi.sub(o).mul(inv);
    const near = min(a, b);
    const enter = clamp(max(max(near.x, near.y), near.z), 0, 1);
    return length(d).mul(float(1).sub(enter));
  });

  /** Applies absorption and scattering between the glass and the surface being shaded. */
  submerge<M extends THREE.NodeMaterial>(m: M): M {
    m.outputNode = Fn(() => {
      const p = positionWorld;
      const t = exp(this.sigma().mul(this.wetPath(p)).negate());
      const wet = output.rgb.mul(t).add(this.scatter(p.y).mul(vec3(1).sub(t)));
      return vec4(wet, output.a);
    })() as N;
    return m;
  }

  /** Light scattered towards the eye along a view ray, for the shaft pass. */
  shafts(eye: N, world: N, steps: number): N {
    return Fn(() => {
      const o = eye;
      const d = world.sub(o);
      const lo = vec3(this.half.x.negate(), 0.2, this.half.y.negate());
      const hi = vec3(this.half.x, this.level, this.half.y);
      const inv = vec3(1).div(d.add(vec3(1e-5)));
      const a = lo.sub(o).mul(inv), b = hi.sub(o).mul(inv);
      const n = min(a, b), f = max(a, b);
      const enter = clamp(max(max(n.x, n.y), n.z), 0, 1);
      const leave = clamp(min(min(f.x, f.y), f.z), 0, 1);
      const span = max(leave.sub(enter), 0);
      const step = span.div(steps);
      const sum = vec3(0).toVar();
      const t = enter.add(step.mul(interleavedGradientNoise(screenCoordinate.xy))).toVar();
      const sigma = this.sigma();
      const flat = refract(this.lightDir, vec3(0, 1, 0), float(1 / 1.333));
      Loop(steps, () => {
        const p = o.add(d.mul(t));
        const depth = max(this.level.sub(p.y), 0);
        const at = p.xz.sub(flat.xz.div(abs(flat.y)).mul(depth));
        // Broad beams from slow swell, sharpened by the caustic map.
        const beam = mx_noise_float(vec3(at.mul(vec2(1.7, 0.9)), this.time.mul(0.1))).mul(0.5).add(0.5);
        const fine = this.causticAt(p, 3.2);
        const i = smoothstep(0.54, 0.84, beam.mul(0.72).add(fine.mul(0.2))).mul(smoothstep(0, 0.7, depth));
        sum.addAssign(exp(sigma.mul(depth.mul(1.9)).negate()).mul(i));
        t.addAssign(step);
      });
      const dist = length(d).mul(span);
      const calm = mix(float(0.35), float(1), smoothstep(3, 14, length(d.mul(leave))));
      return vec4(sum.div(steps).mul(dist).mul(calm).mul(this.rayStrength).mul(this.lamp).mul(this.turbidity.mul(0.05).add(0.034)).mul(vec3(0.62, 0.95, 0.92)), 1);
    })();
  }

  render(renderer: THREE.WebGPURenderer) {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(this.caustics);
    renderer.render(this.causticScene, this.causticCam);
    renderer.setRenderTarget(target);
  }

}
