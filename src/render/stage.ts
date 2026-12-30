// Renderer, camera, lights and the post-processing chain.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { tsl, type N } from './tsl';
import { environmentScene } from './tank';
import type { Quality, TankDims } from './types';
import type { Water } from './water';
import { view } from './detail';

const { Fn, exp, abs, screenSize, perspectiveDepthToViewZ, pass, mrt, output, normalView, uniform, vec2, vec3, vec4, float, screenUV, getViewPosition, rtt, mix, renderOutput, smoothstep, length, dot, max, interleavedGradientNoise, screenCoordinate, packNormalToRGB, unpackRGBToNormal, sample } = tsl;

/** Brings the noisy half-resolution effects to full size without bleeding across silhouettes. */
function resolve(color: N, depth: N, occlusion: N, rays: N, camera: THREE.PerspectiveCamera): N {
  const near = float(camera.near), far = float(camera.far), z = (at: N) => perspectiveDepthToViewZ(depth.sample(at).r, near, far).negate();
  return Fn(() => {
    const at = screenUV, here = z(at).toVar(), px = vec2(1).div(screenSize), sum = vec4(0).toVar(), total = float(0).toVar();
    for (const [x, y] of [[-3, -1], [-1, -3], [1, -1], [3, -3], [-3, 3], [-1, 1], [1, 3], [3, 1]]) {
      const p = at.add(px.mul(vec2(x, y))), w = exp(abs(z(p).sub(here)).div(here.mul(0.012)).negate()).add(0.0004).toVar();
      sum.addAssign(vec4(rays ? rays.sample(p).rgb : vec3(0), occlusion ? occlusion.sample(p).r : 1).mul(w)); total.addAssign(w);
    }
    const v = sum.div(total).toVar();
    return color.mul(mix(vec3(1), vec3(v.w).mul(vec3(0.95, 1, 1)).add(vec3(0, 0.008, 0.01)), 0.9)).add(v.rgb);
  })();
}

export type CameraMode = 'free' | 'cinematic';

/** Frees pipelines with every pass they contain; Three.js itself only frees the final material. */
function free(...pipelines: (THREE.RenderPipeline | undefined)[]) {
  const seen = new Set<N>(), plain = THREE.Node.prototype.dispose;
  for (const p of pipelines) { if (!p) continue; (p.outputNode as N).traverse((n: N) => { if (n.dispose !== plain) seen.add(n); }); p.dispose(); }
  for (const n of seen) n.dispose();
}

export class Stage {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.08, 220);
  readonly controls: OrbitControls;
  readonly sun = new THREE.DirectionalLight(0xffffff, 6.8);
  readonly fill = new THREE.HemisphereLight(0x9ad4d6, 0x5a4a30, 0.55);
  private focus = uniform(16) as N; private blur = uniform(0) as N; private exposure = uniform(1) as N; private night = uniform(0) as N;
  private projInv = uniform(new THREE.Matrix4()) as N; private camWorld = uniform(new THREE.Matrix4()) as N; private eye = uniform(new THREE.Vector3()) as N;
  mode: CameraMode = 'free';
  private shot = { t: 0, dur: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), aim0: new THREE.Vector3(), aim1: new THREE.Vector3(), fov0: 30, fov1: 30, i: 0 };
  /** Position the camera should follow, if any. */
  follow: (() => THREE.Vector3 | null) | null = null;
  private wantFov = 30; private quality!: Quality; private width = 1; private height = 1;
  private dims!: TankDims;

  private constructor(canvas: HTMLCanvasElement, webgl: boolean) {
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: webgl, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.06, rotateSpeed: 0.55, zoomSpeed: 0.7, panSpeed: 0.6, minDistance: 0.7, maxDistance: 46, maxPolarAngle: 1.72 });
    view.camera = this.camera;
    this.scene.add(this.sun, this.sun.target, this.fill);
  }

  static async create(canvas: HTMLCanvasElement, webgl: boolean): Promise<Stage> {
    const s = new Stage(canvas, webgl);
    await s.renderer.init();
    return s;
  }

  get backend(): 'WebGPU' | 'WebGL2' { return (this.renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2'; }

  private env?: { room: THREE.Texture; tank: THREE.Texture };
  environments(): { room: THREE.Texture; tank: THREE.Texture } {
    if (this.env) return this.env;
    const g = new THREE.PMREMGenerator(this.renderer);
    const room = g.fromScene(environmentScene('room'), 0.03).texture, tank = g.fromScene(environmentScene('tank'), 0.05).texture;
    this.scene.environment = tank;
    g.dispose(); return (this.env = { room, tank });
  }

  setup(dims: TankDims, water: Water, q: Quality) {
    this.dims = dims; this.quality = q;
    const dir = water.lightDir.value as THREE.Vector3, mid = new THREE.Vector3(0, dims.h / 2, 0);
    // Shadows use the refracted direction inside the water.
    const wet = new THREE.Vector3(dir.x / 1.33, dir.y, dir.z / 1.33).normalize();
    this.sun.position.copy(mid).addScaledVector(wet, -dims.h * 2.4); this.sun.target.position.copy(mid);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera, r = dims.w * 0.56, t = Math.max(dims.d, dims.h) * 0.66;
    c.left = -r; c.right = r; c.top = t; c.bottom = -t; c.up.set(0, 0, -1); c.near = 0.5; c.far = dims.h * 4; c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.018; this.sun.shadow.radius = 3.2;
    (this.sun as N).colorNode = water.lightColor();
    this.setQuality(q, water); this.home(true);
  }

  setQuality(q: Quality, water: Water) {
    this.quality = q;
    this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    const scenePass = pass(this.scene, this.camera, { samples: q.msaa }) as N;
    if (q.ao) { const targets = mrt({ output, normal: vec4(packNormalToRGB(normalView), 1) }) as N; targets.setBlendMode('normal', new THREE.BlendMode(THREE.NormalBlending)); scenePass.setMRT(targets); }
    const depth = scenePass.getTextureNode('depth');
    let color: N = scenePass.getTextureNode('output').rgb;
    let occlusion: N = null, rays: N = null; const passes: N[] = [scenePass];
    if (q.ao) {
      const packed = scenePass.getTextureNode('normal'), normal = sample((at: N) => unpackRGBToNormal(packed.sample(at)));
      const g = ao(depth, normal, this.camera) as N; g.resolutionScale = 0.5; g.radius.value = 0.32; g.thickness.value = 0.35; g.scale.value = 1.15; occlusion = g.getTextureNode(); passes.push(g);
    }
    if (q.shaftSteps) {
      const view = getViewPosition(screenUV, depth.sample(screenUV).r, this.projInv), world = this.camWorld.mul(vec4(view, 1)).xyz;
      rays = rtt(water.shafts(this.eye, world, q.shaftSteps), null, null, { resolutionScale: 0.5, type: THREE.HalfFloatType, depthBuffer: false }); passes.push(rays);
    }
    if (occlusion || rays) color = resolve(color, depth, occlusion, rays, this.camera);
    const viewZ = scenePass.getViewZNode();
    free(this.sharp, this.soft); for (const p of this.passes) p.dispose(); this.passes = passes; this.soft = undefined; this.sharp = this.grade(color, q);
    // Depth of field costs several passes, so its pipeline is only built and run while it shows.
    this.buildSoft = q.ao ? () => this.grade((dof(vec4(color, 1), viewZ, this.focus, float(7), this.blur) as N).rgb, q) : null;
    this.resize(this.width, this.height, true);
  }
  /** Passes the resolve step reads, which the pipeline graph does not lead to. */
  private passes: N[] = [];
  private sharp?: THREE.RenderPipeline; private soft?: THREE.RenderPipeline; private buildSoft: (() => THREE.RenderPipeline) | null = null;

  /** Glow, tone mapping and colour grading. */
  private grade(color: N, q: Quality): THREE.RenderPipeline {
    const c = vec4(color, 1), glow = bloom(c, 0.3, 0.7, 0.88) as N;
    let out: N = c.rgb.add(glow.rgb).mul(this.exposure);
    out = renderOutput(vec4(out, 1)).rgb;
    // Grade: cool shadows, warm highlights, a little more colour and a soft vignette.
    const luma = dot(out, vec3(0.2126, 0.7152, 0.0722));
    out = mix(vec3(luma), out, mix(float(1.24), float(0.86), this.night));
    out = out.add(vec3(-0.008, 0.004, 0.01).mul(smoothstep(0.45, 0, luma))).add(vec3(0.016, 0.008, -0.012).mul(smoothstep(0.45, 1, luma)));
    out = max(out.sub(0.012), 0).mul(1.045); out = mix(out, out.mul(out).mul(vec3(3).sub(out.mul(2))), 0.42);
    const v = length(screenUV.sub(0.5).mul(vec2(1.05, 0.92))); out = out.mul(smoothstep(0.98, 0.32, v).mul(0.34).add(0.66));
    let final: N = vec4(out, 1);
    if (!q.msaa) final = fxaa(final);
    final = final.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(1 / 170));
    const p = new THREE.RenderPipeline(this.renderer); p.outputColorTransform = false; p.outputNode = final; return p;
  }

  resize(w: number, h: number, force = false) {
    if (!force && w === this.width && h === this.height) return;
    this.width = Math.max(1, w); this.height = Math.max(1, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality?.pixelRatio ?? 1) * this.scale); this.renderer.setSize(this.width, this.height, false);
    if (!force) { this.camera.clearViewOffset(); this.inset = 0; } this.camera.aspect = this.width / this.height; this.camera.updateProjectionMatrix();
  }

  /** Keeps the scene centred in what the interface leaves free on the left. */
  setInset(px: number) { this.insetWant = px; }
  private insetWant = 0; private inset = 0;
  private applyInset(dt: number) {
    if (Math.abs(this.inset - this.insetWant) < 0.3) { if (this.inset === this.insetWant) return; this.inset = this.insetWant; } else this.inset += (this.insetWant - this.inset) * (1 - Math.exp(-dt * 7));
    const W = this.width, H = this.height, k = 1 - (this.inset / W) * 0.72, cx = (W + this.inset) / 2;
    if (this.inset === 0) this.camera.clearViewOffset(); else this.camera.setViewOffset(W, H, W / 2 - cx / k, H / 2 - H / 2 / k, W / k, H / k);
    this.camera.updateProjectionMatrix();
  }

  /** The framing that fits the whole tank. */
  home(jump = false) {
    if (this.opening) this.cancelGlide();
    const { w, h } = this.dims, a = Math.max(0.6, this.camera.aspect), half = Math.tan((30 * Math.PI) / 360);
    const dist = Math.max((h * 0.62) / half, (w * 0.54) / (half * a)) + this.dims.d / 2;
    const at = new THREE.Vector3(0, h * 0.47, 0), eye = new THREE.Vector3(dist * 0.1, h * 0.53, dist * 0.99);
    this.wantFov = 30;
    if (jump) { this.camera.position.copy(eye); this.controls.target.copy(at); this.camera.fov = 30; this.camera.updateProjectionMatrix(); this.controls.update(); } else this.glide = { eye, at };
  }
  private glide: { eye: THREE.Vector3; at: THREE.Vector3 } | null = null;
  /** Moves closer to whatever the camera follows. */
  approach(distance: number) { this.near = distance; }
  private near = 0;
  /** The opening shot: starts beside an animal and pulls back until the whole tank is in frame. */
  reveal(subject: () => THREE.Vector3 | null, done: () => void) {
    const at = subject(); if (!at) { done(); return; }
    this.home(true); const start = at.clone();
    this.opening = { t: 0, subject, done, last: start, from: new THREE.Vector3(start.x + 0.55, start.y + 0.12, start.z + 1.5), eye: this.camera.position.clone(), at: this.controls.target.clone() };
  }
  private opening: { t: number; subject: () => THREE.Vector3 | null; done: () => void; last: THREE.Vector3; from: THREE.Vector3; eye: THREE.Vector3; at: THREE.Vector3 } | null = null;
  private open(dt: number) {
    const o = this.opening!, cam = this.camera, HOLD = 1.1, MOVE = 4.6; o.t += dt;
    const p = o.subject(); if (p) o.last.lerp(p, 1 - Math.exp(-dt * 5));
    const x = Math.min(1, Math.max(0, (o.t - HOLD) / MOVE)), k = x * x * x * (x * (x * 6 - 15) + 10);
    cam.position.lerpVectors(o.from, o.eye, k); cam.position.y += Math.sin(k * Math.PI) * -0.25; cam.position.x += Math.sin(o.t * 0.5) * 0.06 * (1 - k);
    this.controls.target.lerpVectors(o.last, o.at, k); cam.lookAt(this.controls.target);
    if (x >= 1) this.cancelGlide();
  }
  cancelGlide() { const o = this.opening; this.opening = null; o?.done(); this.near = 0;  this.glide = null; }

  setMode(m: CameraMode) { if (this.opening) this.cancelGlide(); if (m === this.mode) return; this.mode = m; this.controls.enabled = m === 'free'; if (m === 'cinematic') this.nextShot(true); else { this.controls.target.copy(this.aim); this.wantFov = 30; } }
  private aim = new THREE.Vector3();

  private nextShot(first = false) {
    const { w, h, d } = this.dims, s = this.shot, a = Math.max(0.7, this.camera.aspect), half = Math.tan((30 * Math.PI) / 360), wide = Math.max((h * 0.56) / half, (w * 0.46) / (half * a)) + d / 2;
    if (first) { s.i = 0; this.aim.copy(this.controls.target); }
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), side = s.i % 2 ? 1 : -1;
    const shots: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, number, number, number][] = [
      [V(-w * 0.16, h * 0.5, wide), V(w * 0.16, h * 0.44, wide * 0.93), V(-w * 0.04, h * 0.45, 0), V(w * 0.04, h * 0.45, 0), 30, 29, 34],
      [V(side * w * 0.42, h * 0.3, wide * 0.52), V(side * w * 0.1, h * 0.36, wide * 0.47), V(side * w * 0.22, h * 0.36, 0), V(side * w * 0.04, h * 0.42, 0), 27, 25, 30],
      [V(-side * w * 0.72, h * 0.46, wide * 0.6), V(-side * w * 0.5, h * 0.4, wide * 0.68), V(-side * w * 0.06, h * 0.4, 0), V(0, h * 0.42, 0), 30, 28, 32],
      [V(side * w * 0.2, h * 0.2, wide * 0.42), V(-side * w * 0.14, h * 0.27, wide * 0.44), V(side * w * 0.12, h * 0.5, 0), V(-side * w * 0.08, h * 0.52, 0), 31, 31, 34],
    ];
    const [p0, p1, a0, a1, f0, f1, dur] = shots[s.i % shots.length];
    // Each shot starts where the last one ended, so the camera never cuts.
    s.from.copy(first ? this.camera.position : s.to); s.aim0.copy(first ? this.aim : s.aim1); s.fov0 = first ? this.camera.fov : s.fov1;
    s.to.copy(s.i % 2 === 0 || first ? p0 : p1); s.aim1.copy(s.i % 2 === 0 || first ? a0 : a1); s.fov1 = s.i % 2 ? f1 : f0; s.dur = first ? 9 : dur * 0.8; s.t = 0; s.i++;
  }

  setExposure(e: number, night: number) { this.exposure.value = e; this.night.value = night; }
  setDepthBlur(v: number) { this.blurWant = v; }
  private blurWant = 0;

  frame(dt: number) {
    const cam = this.camera; this.applyInset(dt);
    if (this.opening) { this.open(dt); this.aim.copy(this.controls.target); }
    else if (this.mode === 'cinematic') {
      const s = this.shot; s.t += dt; let k = Math.min(1, s.t / s.dur); k = k * k * k * (k * (k * 6 - 15) + 10);
      cam.position.lerpVectors(s.from, s.to, k); this.aim.lerpVectors(s.aim0, s.aim1, k);
      cam.position.y += Math.sin(performance.now() * 0.00021) * 0.05; cam.fov = s.fov0 + (s.fov1 - s.fov0) * k; cam.lookAt(this.aim); cam.updateProjectionMatrix();
      if (s.t >= s.dur) this.nextShot();
    } else {
      const f = this.follow?.();
      if (f) { const e = 1 - Math.exp(-dt * 2.2), before = this.controls.target.clone(); this.controls.target.lerp(f, e); cam.position.add(this.controls.target).sub(before); if (this.near) { const off = cam.position.clone().sub(this.controls.target), l = off.length(); if (l <= this.near + 0.05) this.near = 0; else cam.position.copy(this.controls.target).addScaledVector(off, (l + (this.near - l) * e) / l); } }
      else if (this.glide) { const e = 1 - Math.exp(-dt * 3.2); cam.position.lerp(this.glide.eye, e); this.controls.target.lerp(this.glide.at, e); if (cam.position.distanceTo(this.glide.eye) < 0.02) this.glide = null; }
      if (Math.abs(cam.fov - this.wantFov) > 0.01) { cam.fov += (this.wantFov - cam.fov) * (1 - Math.exp(-dt * 3)); cam.updateProjectionMatrix(); }
      this.controls.update(dt);
      // Never look from below the cabinet top or from inside the ground.
      cam.position.y = Math.max(0.35, cam.position.y); this.aim.copy(this.controls.target);
    }
    this.blur.value += (this.blurWant - this.blur.value) * (1 - Math.exp(-dt * 1.5));
    this.focus.value += (cam.position.distanceTo(this.aim) - this.focus.value) * (1 - Math.exp(-dt * 3));
    cam.updateMatrixWorld(); this.projInv.value.copy(cam.projectionMatrixInverse); this.camWorld.value.copy(cam.matrixWorld); this.eye.value.copy(cam.position);
  }

  render() {
    if (this.buildSoft && (this.blur.value > 0.015 || this.blurWant > 0)) (this.soft ??= this.buildSoft()).render(); else this.sharp!.render();
  }

  /** Lowers the internal resolution when the graphics card cannot keep up. Returns false at the limit. */
  private scale = 1;
  adapt(slower: boolean): boolean { const next = slower ? Math.max(0.6, this.scale - 0.12) : 1; if (next === this.scale) return false; this.scale = next; this.resize(this.width, this.height, true); return true; }
}
