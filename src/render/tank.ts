// The glass box, the water surface, its internal reflections, and the quiet room around it.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { seeThrough } from './wet';
import { substrateHeight } from './substrate';
import { FREEBOARD, waterline, type BackdropId, type Quality, type TankDims } from './types';
import type { Water } from './water';

const { Fn, vec2, vec3, vec4, float, uniform, positionWorld, positionLocal, cameraPosition, normalize, dot, max, abs, mix, smoothstep, pow, exp, length, reflector, pmremTexture, reflect, varying, transformNormalToView, mx_noise_float, uv, sin } = tsl;

const BACKDROPS: Record<BackdropId, { top: number; mid: number; low: number }> = {
  mist: { top: 0x4c9da6, mid: 0x11485a, low: 0x03141c },
  black: { top: 0x0a1417, mid: 0x050b0d, low: 0x020405 },
  daylight: { top: 0xd9f0ee, mid: 0x9fd0d2, low: 0x4d8d92 },
};

/** Surroundings used for reflections: a dim room with a window, or the lit inside of the tank. */
export function environmentScene(kind: 'room' | 'tank'): THREE.Scene {
  const s = new THREE.Scene(), box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, k: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  if (kind === 'room') {
    s.background = new THREE.Color(0x0b0d0f);
    box(0.1, 5, 3.2, -9, 1.5, 3, 0xa9c4dd, 2.6); box(0.1, 5, 3.2, -9, 1.5, 7, 0xa9c4dd, 2.2); box(3, 0.1, 3, 5, 6, 6, 0xffd9a8, 1.6); box(30, 0.1, 30, 0, -5, 0, 0x2a211a, 0.5);
  } else {
    s.background = new THREE.Color(0x0a2a30);
    box(9, 0.1, 4, 0, 5, 0, 0xeaf6f2, 6); box(30, 0.1, 30, 0, 8, 0, 0x7fb9bd, 0.9); box(30, 0.1, 30, 0, -4, 0, 0x6b5c44, 0.45); box(0.1, 6, 20, 9, 0, 0, 0x1d5a62, 0.6); box(0.1, 6, 20, -9, 0, 0, 0x1d5a62, 0.6);
  }
  return s;
}

export class Tank {
  readonly group = new THREE.Group();
  readonly film = uniform(0) as N;
  readonly wipe = uniform(-2) as N;
  private top = uniform(new THREE.Color()) as N; private mid = uniform(new THREE.Color()) as N; private low = uniform(new THREE.Color()) as N;
  private mirrors: THREE.Object3D[] = [];
  private plainCeiling!: THREE.Mesh; private mirrorCeiling?: THREE.Mesh;
  private surfaceGeo: THREE.PlaneGeometry;
  readonly surfaceMeshes: THREE.Object3D[] = [];
  readonly level: THREE.Group = new THREE.Group();
  readonly outflow = new THREE.Vector3();
  private lampFace = uniform(1) as N;

  constructor(private dims: TankDims, private water: Water, private roomEnv: THREE.Texture, private eye: THREE.Camera) {
    this.surfaceGeo = new THREE.PlaneGeometry(dims.w, dims.d, 150, Math.round((150 * dims.d) / dims.w)); this.surfaceGeo.rotateX(-Math.PI / 2);
    this.group.add(this.level);
    this.backdrop(); this.glass(); this.surface(); this.room(); this.pipes(); this.setBackdrop('mist');
  }

  setBackdrop(id: BackdropId) { const b = BACKDROPS[id]; this.top.value.set(b.top); this.mid.value.set(b.mid); this.low.value.set(b.low); }

  private backdrop() {
    const { w, h, d } = this.dims, m = new THREE.NodeMaterial();
    const y = positionWorld.y.div(h), x = positionWorld.x.div(w);
    const glow = exp(x.mul(x).mul(-5)).mul(0.78).add(0.32);
    const c = mix(mix(this.low, this.mid, smoothstep(0, 0.5, y)), this.top, smoothstep(0.42, 1.08, y));
    const n = mx_noise_float(vec3(positionWorld.xy.mul(0.35), this.water.time.mul(0.04))).mul(0.12).add(1);
    m.colorNode = Fn(() => { const wet = c.mul(glow).mul(n).mul(this.water.lamp.mul(0.95)).add(vec3(0.004, 0.0125, 0.021).mul(glow).mul(smoothstep(-0.2, 1.1, y).mul(1.5).add(0.25))), lit = this.drained(wet); return vec4(mix(lit, lit.mul(vec3(0.95, 0.72, 0.4)), this.water.tannin.mul(0.7)).mul(this.water.turbidity.mul(-0.35).add(1)), 1); })() as N;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.2, h), m); p.position.set(0, h / 2, -d / 2 - 0.09); p.name = 'backdrop'; this.group.add(p);
  }

  /** Above the waterline there is no water to glow: only a dim, dry pane. */
  private drained(c: N): N { return mix(c, vec3(dot(c, vec3(0.25, 0.5, 0.25))).mul(vec3(0.2, 0.26, 0.28)), smoothstep(0, 0.02, positionWorld.y.sub(this.water.level))); }

  private glass() {
    const { w, h, d } = this.dims, T = 0.1;
    // Panes only add what glass adds: a Fresnel reflection of the room, a faint tint and any algae.
    const pane = (width: number, x: number, z: number, ry: number) => {
      const m = new THREE.NodeMaterial(); seeThrough(m);
      const n = vec3(Math.sin(ry), 0, Math.cos(ry)), V = normalize(positionWorld.sub(cameraPosition)), cos = max(dot(V, n).negate(), 0);
      const f = pow(cos.oneMinus(), 5).mul(0.96).add(0.04);
      const sky = pmremTexture(this.roomEnv, reflect(V, n), float(0.12)).rgb;
      const p = positionWorld, at = vec3(p.x.add(p.z), p.y, 1.5);
      const blot = mx_noise_float(at.mul(0.9)).mul(0.55).add(mx_noise_float(at.mul(3.1)).mul(0.3)).add(mx_noise_float(at.mul(11)).mul(0.16)).add(0.5);
      const swept = smoothstep(this.wipe.sub(0.35), this.wipe, p.x.div(w).add(0.5));
      const grown = smoothstep(float(1.08).sub(this.film), float(1.5).sub(this.film.mul(0.75)), blot).mul(this.film.mul(1.25)).clamp(0, 0.92).mul(smoothstep(0.2, 0.6, p.y)).mul(smoothstep(0.02, -0.12, p.y.sub(this.water.level))).mul(swept);
      const green = mix(vec3(0.03, 0.055, 0.014), vec3(0.06, 0.1, 0.025), blot).mul(this.water.lamp.mul(0.85).add(0.05));
      const a = f.mul(0.85).add(grown).clamp(0, 1);
      m.colorNode = vec4(sky.mul(f).mul(0.85).add(green.mul(grown)).div(max(a, 0.001)), a) as N;
      const g = new THREE.Mesh(new THREE.PlaneGeometry(width, h), m); g.position.set(x, h / 2, z); g.rotation.y = ry; g.renderOrder = 20; g.name = 'glass'; this.group.add(g);
    };
    pane(w + T * 2, 0, d / 2 + T, 0); pane(w + T * 2, 0, -d / 2 - T, Math.PI); pane(d + T * 2, w / 2 + T, 0, Math.PI / 2); pane(d + T * 2, -w / 2 - T, 0, -Math.PI / 2);

    // Low-iron edges catch the lamp and glow pale green.
    const edge = new THREE.NodeMaterial(); seeThrough(edge);
    const V = normalize(positionWorld.sub(cameraPosition)), streak = mx_noise_float(vec3(positionWorld.x.add(positionWorld.z).mul(7), positionWorld.y.mul(0.35), 3)).mul(0.5).add(0.5);
    edge.colorNode = vec4(mix(vec3(0.03, 0.12, 0.1), vec3(0.42, 0.78, 0.68), streak.mul(positionWorld.y.div(h).mul(0.7).add(0.2))).mul(this.water.lamp.mul(0.75).add(0.05)).add(pmremTexture(this.roomEnv, V, float(0.3)).rgb.mul(0.12)), 0.5) as N;
    const bar = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); b.position.set(x, y, z); b.renderOrder = 19; this.group.add(b); return b; };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(T, h, T, sx * (w / 2 + T / 2), h / 2, sz * (d / 2 + T / 2), edge);
    for (const sz of [-1, 1]) bar(w, 0.05, T, 0, h + 0.002, sz * (d / 2 + T / 2), edge);
    for (const sx of [-1, 1]) bar(T, 0.05, d, sx * (w / 2 + T / 2), h + 0.002, 0, edge);
    const silicone = new THREE.NodeMaterial(); silicone.colorNode = vec4(vec3(0.012, 0.018, 0.018).mul(this.water.lamp.mul(0.9).add(0.1)), 1) as N;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const b = bar(0.045, h, 0.045, sx * (w / 2 - 0.012), h / 2, sz * (d / 2 - 0.012), silicone); b.rotation.y = Math.PI / 4; b.renderOrder = 0; }
    const base = bar(w + T * 2, T, d + T * 2, 0, -T / 2, 0, silicone); base.renderOrder = 0;
  }

  private surface() {
    const w = this.water;
    // From above: a thin, bright, reflective skin.
    const topMat = new THREE.NodeMaterial(); seeThrough(topMat); topMat.side = THREE.FrontSide;
    const s = varying(w.surfaceAt(positionLocal.xz)), n = normalize(vec3(s.y.negate(), 1, s.z.negate())), V = normalize(positionWorld.sub(cameraPosition));
    topMat.positionNode = positionLocal.add(vec3(0, w.surfaceAt(positionLocal.xz).x, 0));
    const f = pow(max(dot(V, n).negate(), 0).oneMinus(), 5).mul(0.97).add(0.025), R = reflect(V, n), glint = pow(max(dot(R, vec3(0, 1, 0)), 0), 60).mul(2.2);
    topMat.colorNode = vec4(mix(vec3(0.03, 0.14, 0.15).mul(w.lamp), pmremTexture(this.roomEnv, R, float(0.05)).rgb.add(vec3(0.85, 1, 0.98).mul(glint).mul(w.lamp)), f.add(glint.mul(0.3)).clamp(0, 1)), f.mul(1.1).add(glint.mul(0.45)).add(0.16).clamp(0, 1)) as N;
    const top = new THREE.Mesh(this.surfaceGeo, topMat); top.renderOrder = 8; top.name = 'surface'; this.level.add(top); this.surfaceMeshes.push(top);
    this.plainCeiling = this.ceiling(null); this.level.add(this.plainCeiling); this.surfaceMeshes.push(this.plainCeiling);
    // A bright meniscus line where water meets glass.
    const line = new THREE.NodeMaterial(); seeThrough(line); line.colorNode = vec4(vec3(0.62, 0.85, 0.83).mul(w.lamp.mul(0.9).add(0.03)), 0.5) as N;
    const { w: W, d: D } = this.dims, rod = (sx: number, sz: number, x: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.022, sz), line); m.position.set(x, 0, z); m.renderOrder = 9; this.level.add(m); };
    rod(W, 0.02, 0, D / 2 - 0.01); rod(W, 0.02, 0, -D / 2 + 0.01); rod(0.02, D, W / 2 - 0.01, 0); rod(0.02, D, -W / 2 + 0.01, 0);
  }

  /** The underside of the surface: beyond the critical angle it mirrors the tank. */
  private ceiling(mirror: N | null): THREE.Mesh {
    const w = this.water, m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    const s = varying(w.surfaceAt(positionLocal.xz));
    m.positionNode = positionLocal.add(vec3(0, w.surfaceAt(positionLocal.xz).x.mul(1.2), 0));
    const n = normalize(vec3(s.y.negate(), 1, s.z.negate()));
    const d = normalize(positionWorld.sub(cameraPosition).mul(vec3(1, 1, 1.25)));
    const up = max(dot(d, n), 0), window = smoothstep(0.6, 0.76, up);
    const inside = mix(this.low, this.mid, 0.6).mul(w.lamp.mul(0.7).add(0.02));
    const image = mirror ? mirror.rgb : inside.mul(mx_noise_float(vec3(positionWorld.xz.mul(1.4), 1)).mul(0.2).add(1));
    const sky = vec3(0.72, 0.9, 0.9).mul(w.lamp.mul(1.35).add(0.01));
    const sparkle = pow(max(length(s.yz).mul(1.9), 0), 2.2).mul(0.42).mul(w.lamp);
    m.colorNode = mix(image.mul(0.93), sky, window).add(vec3(0.6, 0.85, 0.85).mul(sparkle)) as N;
    w.submerge(m);
    const mesh = new THREE.Mesh(this.surfaceGeo, m); mesh.name = 'ceiling'; mesh.renderOrder = 1;
    return mesh;
  }

  /** Mirror pictures belong to the reflectors, not to the materials that show them. */
  private reflectors: N[] = [];
  freeMirrors() { for (const r of this.reflectors) r.dispose(); this.reflectors = []; }

  /** Builds or removes the planar mirrors for the surface underside and the side panes. */
  setQuality(q: Quality) {
    this.freeMirrors();
    for (const o of this.mirrors) { o.removeFromParent(); if (o.name === 'side') (o as THREE.Mesh).geometry.dispose(); (o as THREE.Mesh).material && ((o as THREE.Mesh).material as THREE.Material).dispose(); }
    this.mirrors = []; this.mirrorCeiling = undefined; this.plainCeiling.visible = true;
    const { w: W, h: H, d: D } = this.dims, w = this.water;
    if (q.surfaceMirror > 0) {
      const r = reflector({ resolutionScale: q.surfaceMirror, bounces: false, generateMipmaps: false, samples: q.msaa }) as N, s = varying(w.surfaceAt(positionLocal.xz)); this.reflectors.push(r);
      r.target.rotateX(Math.PI / 2); this.level.add(r.target); r.uvNode = r.uvNode.add(vec2(s.y, s.z).mul(0.16));
      this.mirrorCeiling = this.ceiling(r); this.level.add(this.mirrorCeiling); this.plainCeiling.visible = false; this.mirrors.push(r.target, this.mirrorCeiling);
    }
    for (const side of [-1, 1]) {
      const m = new THREE.MeshBasicNodeMaterial(), inside = mix(this.low, this.mid, positionWorld.y.div(H).mul(1.1)).mul(w.lamp.mul(0.8).add(0.02));
      let image: N = inside;
      if (q.sideMirror > 0) { const r = reflector({ resolutionScale: q.sideMirror, bounces: false, samples: q.msaa }) as N; this.reflectors.push(r); r.target.rotateY((-side * Math.PI) / 2); r.target.position.set((side * W) / 2, H / 2, 0); this.group.add(r.target); this.mirrors.push(r.target); 
        // Mirrors seen in other mirrors have no picture of their own; show plain water instead.
        const nested = (uniform(0) as N).onObjectUpdate(({ camera }: { camera: THREE.Camera }) => (camera === this.eye ? 0 : 1));
        image = mix(r.rgb.mul(0.86), inside, nested); }
      m.colorNode = this.drained(image); w.submerge(m);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(D, H - FREEBOARD), m); p.position.set((side * W) / 2 - side * 0.002, (H - FREEBOARD) / 2, 0); p.rotation.y = (-side * Math.PI) / 2; p.name = 'side'; this.group.add(p); this.mirrors.push(p);
    }
  }

  private room() {
    const { w, h, d } = this.dims, lamp = this.water.lamp;
    // Light spilling from the tank onto the furniture and wall, without lighting them for real.
    const spill = (p: N, reach: number) => exp(max(max(abs(p.x).sub(w / 2), abs(p.z).sub(d / 2)), 0).mul(-reach)).mul(lamp).mul(vec3(0.42, 0.72, 0.72)).add(vec3(0.055, 0.06, 0.07));
    const oak = new THREE.NodeMaterial(), p = positionWorld;
    const grain = mx_noise_float(vec3(p.x.mul(0.5), p.y.mul(6), p.z.mul(9))).mul(0.3).add(mx_noise_float(vec3(p.x.mul(1.3), p.y.mul(20), p.z.mul(32))).mul(0.18)).add(0.75);
    const V = normalize(p.sub(cameraPosition)), nrm = tsl.normalWorld, fr = pow(max(dot(V, nrm).negate(), 0).oneMinus(), 5).mul(0.5).add(0.03);
    const onTop = smoothstep(0.5, 0.9, nrm.y);
    oak.colorNode = vec4(vec3(0.085, 0.056, 0.037).mul(grain).mul(spill(p, 0.55)).mul(onTop.mul(1.6).add(smoothstep(-7, 0, p.y).mul(0.45))).add(pmremTexture(this.roomEnv, reflect(V, nrm), float(0.4)).rgb.mul(fr).mul(0.22)), 1) as N;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 7, d + 0.8), oak); cab.position.set(0, -3.6, 0); cab.name = 'cabinet'; this.group.add(cab);
    const wall = new THREE.NodeMaterial(), q = positionWorld;
    const halo = exp(length(vec2(q.x.div(w * 0.9), q.y.sub(h * 0.62).div(h * 1.1))).mul(-1.5));
    wall.colorNode = vec4(vec3(0.05, 0.056, 0.06).mul(mx_noise_float(vec3(q.xy.mul(2.4), 1)).mul(0.05).add(1)).mul(0.22).add(vec3(0.05, 0.092, 0.097).mul(halo).mul(lamp)), 1) as N;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(160, 90), wall); back.position.set(0, 8, -d / 2 - 3.4); back.name = 'wall'; this.group.add(back);

    const metal = new THREE.NodeMaterial(), mv = normalize(positionWorld.sub(cameraPosition));
    metal.colorNode = vec4(pmremTexture(this.roomEnv, reflect(mv, tsl.normalWorld), float(0.35)).rgb.mul(0.7).add(0.012), 1) as N;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.2, 1.1), metal); bar.position.set(0, h + 1.5, -d * 0.05); bar.name = 'lamp';
    const face = new THREE.NodeMaterial(), cells = pow(abs(sin(uv().x.mul(Math.PI * 24))), 0.35).mul(pow(abs(sin(uv().y.mul(Math.PI * 3))), 0.35));
    face.colorNode = vec4(vec3(1, 0.97, 0.92).mul(cells.mul(5).add(0.3)).mul(lamp).mul(this.lampFace), 1) as N;
    const led = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, 1), face); led.rotation.x = Math.PI / 2; led.position.set(0, h + 1.395, -d * 0.05);
    this.group.add(bar, led);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.05), metal); leg.position.set(s * w * 0.41, h + 0.72, -d / 2 - 0.05); this.group.add(leg); }
  }

  /** Glass filter pipes hung over the back corner. */
  private pipes() {
    const { w, d } = this.dims, y = waterline(this.dims), x = w / 2 - 0.55, z = -d / 2 + 0.36;
    const m = new THREE.NodeMaterial(); seeThrough(m);
    const V = normalize(positionWorld.sub(cameraPosition)), n = tsl.normalWorld, k = pow(abs(dot(V, n)).oneMinus(), 2.4);
    m.colorNode = vec4(pmremTexture(this.roomEnv, reflect(V, n), float(0.1)).rgb.mul(0.4).add(vec3(0.55, 0.85, 0.82).mul(k).mul(this.water.lamp.mul(0.6).add(0.04))), k.mul(0.62).add(0.05)) as N;
    m.side = THREE.DoubleSide;
    const tube = (pts: [number, number, number][], r: number) => { const g = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.25), 80, r, 16), m); g.renderOrder = 5; g.name = 'pipe'; this.group.add(g); };
    tube([[x, y + 0.9, z - 0.62], [x, y + 0.95, z - 0.3], [x, y + 0.75, z], [x, y + 0.1, z], [x - 0.12, y - 0.42, z], [x - 0.42, y - 0.42, z + 0.05]], 0.075);
    const bell = new THREE.Mesh(new THREE.LatheGeometry([[0.075, 0], [0.09, 0.08], [0.17, 0.2], [0.25, 0.42], [0.24, 0.46]].map(([a, b]) => new THREE.Vector2(a, b)), 30), m); bell.position.set(x - 0.4, y - 0.42, z + 0.05); bell.rotation.set(0, -0.12, Math.PI / 2 - 0.2); bell.renderOrder = 5; this.group.add(bell);
    const low = substrateHeight(this.dims, x + 0.24, z) + 0.45; tube([[x + 0.26, y + 0.9, z - 0.62], [x + 0.26, y + 0.95, z - 0.3], [x + 0.26, y + 0.75, z], [x + 0.26, y * 0.6, z], [x + 0.26, low, z]], 0.07);
    this.outflow.set(x - 0.7, y - 0.35, z); this.water.outlet.value.set(x - 0.8, z + 0.1);
  }

  setLevel(y: number) { this.level.position.y = y; }
}

/** A small ceramic air diffuser on its hose. */
export function airstoneMesh(water: Water): THREE.Group {
  const g = new THREE.Group(), m = new THREE.MeshStandardNodeMaterial({ color: 0x6f7f86, roughness: 0.95 }); m.colorNode = mix(vec3(0.16, 0.2, 0.22), vec3(0.32, 0.37, 0.39), mx_noise_float(positionLocal.mul(60)).mul(0.5).add(0.5)) as N; m.normalNode = transformNormalToView(tsl.normalLocal) as N; water.submerge(m);
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.1, 28), m); s.position.y = 0.05; s.castShadow = s.receiveShadow = true;
  const hose = new THREE.MeshStandardNodeMaterial({ color: 0x20282b, roughness: 0.5 }); water.submerge(hose);
  const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.12, 0.05, 0], [0.28, 0.06, -0.05], [0.4, 0.05, -0.3]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), 20, 0.018, 7), hose);
  g.add(s, t); return g;
}
