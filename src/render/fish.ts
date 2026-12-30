// Draws every fish of a species with two instanced meshes and animates them in the vertex shader.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { seeThrough } from './wet';
import { buildFish, FIN_COLUMNS, FISH_MODELS, PART, paintFins, paintSkin, type FishModel } from './fishModels';
import { buildInvert, invertMaterial } from './inverts';
import { scaleTile } from './textures';
import { fishAsset, type FishAsset } from './fishAssets';
import { passDetail, view } from './detail';
import type { Water } from './water';

const { attribute, positionGeometry, normalGeometry, uv, vec2, vec3, float, sin, cos, mix, max, abs, smoothstep, varying, transformNormalToView, normalize, texture, Fn, cross, dot, pow, step, select, cameraPosition, positionWorld, faceDirection, equal } = tsl;

/** Rotates `v` by quaternion `q`. */
export const rotate = Fn(([v, q]: N[]) => { const t = cross(q.xyz, v).mul(2); return v.add(t.mul(q.w)).add(cross(q.xyz, t)); });

/** The last instance value holds the sex and the curvature of the rear body, which stays well inside -4 to 4. */
const pack = (look: number, trail: number) => (look > 0.5 ? 12 : 4) + trail;
const lookOf = (v: N): N => step(8, v);
const trailOf = (v: N): N => v.sub(lookOf(v).mul(8)).sub(4);

export class SpeciesBatch {
  readonly group = new THREE.Group();
  private data: THREE.InstancedBufferAttribute[] = [];
  private geos: THREE.InstancedBufferGeometry[] = [];
  private n = 0;
  /** Distance from a clinging animal's surface to its body axis, in body lengths. */
  readonly lift: number;

  constructor(id: string, water: Water, readonly cap: number) {
    for (let i = 0; i < 4; i++) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.data.push(a); }
    const m = FISH_MODELS[id];
    if (m) {
      const a = fishAsset(id), { body, fins } = a ?? buildFish(m);
      this.add(body, a ? sculptedBody(m, a, water) : bodyMaterial(m, water), `fish-${id}`, true); this.add(fins, a ? sculptedFins(m, a, water) : finMaterial(m, water), `fins-${id}`, false);
      this.lift = m.belly ? 0.045 : 0;
    } else {
      const v = buildInvert(id);
      this.add(v.geometry, invertMaterial(v, water), `invert-${id}`, true);
      this.lift = 0;
    }
  }

  private add(g: THREE.BufferGeometry, material: THREE.Material, name: string, solid: boolean) {
    const q = new THREE.InstancedBufferGeometry();
    q.index = g.index; for (const k of Object.keys(g.attributes)) q.setAttribute(k, g.attributes[k]);
    ['iPos', 'iRot', 'iMove', 'iLook'].forEach((k, i) => q.setAttribute(k, this.data[i])); q.instanceCount = 0; this.geos.push(q);
    const mesh = new THREE.Mesh(q, material);
    mesh.castShadow = mesh.receiveShadow = solid; mesh.renderOrder = solid ? 0 : 3; mesh.frustumCulled = false; mesh.name = name;
    if (g.userData.full) passDetail(mesh, g.userData.full, () => this.nearest < 11);
    this.group.add(mesh);
  }

  /** Distance from the camera to the closest animal, in body lengths. */
  private nearest = 0;
  begin() { this.n = 0; this.nearest = Infinity; }
  put(pos: THREE.Vector3, len: number, rot: THREE.Quaternion, phase: number, amp: number, bend: number, trail: number, fin: number, seed: number, pale: number, bite: number, look: number) {
    if (this.n >= this.cap) return;
    if (view.camera) this.nearest = Math.min(this.nearest, view.camera.position.distanceTo(pos) / len);
    const i = this.n++ * 4, [p, r, m, l] = this.data.map((d) => d.array as Float32Array);
    p[i] = pos.x; p[i + 1] = pos.y; p[i + 2] = pos.z; p[i + 3] = len; r[i] = rot.x; r[i + 1] = rot.y; r[i + 2] = rot.z; r[i + 3] = rot.w;
    m[i] = phase; m[i + 1] = amp; m[i + 2] = bend; m[i + 3] = fin; l[i] = seed; l[i + 1] = pale; l[i + 2] = bite; l[i + 3] = pack(look, trail);
  }
  end() {
    for (const g of this.geos) g.instanceCount = this.n;
    this.group.visible = this.n > 0;
    if (this.n) for (const d of this.data) { d.clearUpdateRanges(); d.addUpdateRange(0, this.n * 4); d.needsUpdate = true; }
  }
}

const skins = new Map<FishModel, THREE.DataTexture>();
const fins = new Map<FishModel, THREE.DataTexture>();
const finsOf = (m: FishModel) => { let t = fins.get(m); if (!t) fins.set(m, (t = paintFins(m))); return t; };
const skinOf = (m: FishModel) => { let t = skins.get(m); if (!t) skins.set(m, (t = paintSkin(m))); return t; };

/** Shared motion: returns the world position and writes the world normal and tangent. */
function motion(m: FishModel, key: string, time: N): { position: N; normal: N; tangent: N } {
  const normal = varying(vec3(0, 1, 0), `vFishN_${key}`), tangent = varying(vec3(1, 0, 0), `vFishT_${key}`);
  const [head, tail, waves] = m.swim;
  const P = attribute('part', 'vec4'), I = attribute('iPos', 'vec4'), R = attribute('iRot', 'vec4'), M = attribute('iMove', 'vec4'), L = attribute('iLook', 'vec4');
  const position = Fn(() => {
    const p = positionGeometry.toVar(), n = normalGeometry.toVar(), root = P.yzw, kind = P.x, ph = M.x, amp = M.y, bend = M.z, fin = M.w;
    const k = uv().y;
    const is = (v: number) => equal(kind, float(v));
    // Median fins fold back when the fish sprints or is unwell.
    const open = mix(float(0.42), float(1.04), fin);
    const median = is(PART.dorsal).or(is(PART.anal));
    const d = p.sub(root);
    const folded = root.add(vec3(d.x.sub(abs(d.y).mul(open.oneMinus()).mul(0.5)), d.y.mul(open), d.z.add(sin(ph.mul(0.5).add(uv().x.mul(5)).sub(k.mul(1.6))).mul(k).mul(k).mul(abs(d.y).add(0.02)).mul(0.16))));
    p.assign(select(median, folded, p));
    // The tail fin trails the body wave and its lobes close with speed.
    const lag = sin(ph.sub(k.mul(1.5)).sub(waves * 5.4));
    const flick = lag.mul(amp.mul(0.75).add(0.25)).mul(k).mul(k).mul(abs(d.x).add(0.01)).mul(0.3);
    p.assign(select(is(PART.caudal), root.add(vec3(d.x, d.y.mul(mix(float(0.66), float(1.05), fin)), d.z.add(flick))), p));
    // Pectorals scull, in turn, and tuck in during fast swimming.
    const side = step(0, root.z).mul(2).sub(1);
    const beat = sin(ph.mul(1).add(time.mul(9)).add(side.mul(0.7)).add(L.x.mul(20)));
    const swing = side.mul(beat.mul(0.42).add(0.25)).mul(fin.mul(0.85).add(0.15));
    const cs = cos(swing), ss = sin(swing);
    const twist = beat.mul(0.25).mul(d.y);
    p.assign(select(is(PART.pectoral), root.add(vec3(d.x.mul(cs).add(d.z.mul(ss)).add(twist), d.y, d.z.mul(cs).sub(d.x.mul(ss)))), p));
    const drift = sin(ph.mul(0.375).add(k.mul(2.2)).add(side)).mul(k).mul(k);
    p.assign(select(is(PART.pelvic).or(is(PART.barbel)), p.add(vec3(drift.mul(0.02), 0, drift.mul(0.03)).mul(1 + (m.pelvic.thread ?? 0) * 2.4)), p));
    // Jaw drop while feeding.
    const s = float(0.5).sub(p.x);
    const jaw = smoothstep(0.055, 0, s).mul(step(p.y, 0.002)).mul(L.z).mul(is(PART.body).select(1, 0));
    p.y.subAssign(jaw.mul(0.022)); p.x.addAssign(jaw.mul(0.008));
    // Travelling body wave whose amplitude grows towards the tail, plus the turning bend.
    const env = float(head).sub(s.mul(head * 1.6)).add(s.mul(s).mul(tail + head * 0.6));
    const wave = ph.sub(s.mul(waves * 6.283));
    const sway = env.mul(sin(wave)).mul(amp);
    // The front bends into a turn first; the tail trails it.
    const curve = s.sub(0.34), arc = select(s.greaterThan(0.34), trailOf(L.w), bend);
    const offset = sway.add(arc.mul(curve).mul(curve).mul(0.72));
    const slope = env.mul(cos(wave)).mul(waves * 6.283).mul(amp).sub(sin(wave).mul(amp).mul(s.mul(2 * (tail + head * 0.6)).sub(head * 1.6))).sub(arc.mul(curve).mul(1.44));
    p.z.addAssign(offset);
    n.assign(normalize(vec3(n.x.sub(slope.mul(n.z)), n.y, n.z)));
    normal.assign(rotate(n, R)); tangent.assign(rotate(normalize(vec3(1, 0, slope)), R));
    return rotate(p.mul(I.w), R).add(I.xyz);
  })();
  return { position, normal, tangent };
}

function shade(water: Water) {
  const L = attribute('iLook', 'vec4');
  return {
    seed: varying(L.x), pale: varying(L.y), look: varying(lookOf(L.w)),
    /** Sick, frightened and sleeping fish lose their colour. */
    fade: (c: N, pale: N) => { const g = dot(c, vec3(0.3, 0.55, 0.15)); return mix(c, vec3(g).mul(vec3(0.95, 0.94, 0.86)).mul(0.9).add(0.03), pale); },
    light: water.lightColor(),
  };
}

function bodyMaterial(m: FishModel, water: Water): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial({ roughness: m.gloss, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.22 });
  const mv = motion(m, 'body', water.time), s = shade(water), u = uv(), kind = varying(attribute('part', 'vec4').x);
  mat.positionNode = mv.position;
  const eye = step(PART.eye - 0.5, kind).mul(step(kind, PART.eye + 0.5));
  const skin = texture(skinOf(m), u), scale = texture(scaleTile(), vec2(u.x.mul(m.scales[0] / 4), u.y.mul(m.scales[1] / 2)));
  const covered = smoothstep(0.16, 0.27, u.x).mul(eye.oneMinus()).mul(m.scaleDepth);
  const nW = normalize(mv.normal), tW = normalize(mv.tangent), bW = normalize(cross(nW, tW));
  const tilt = scale.rg.sub(0.5).mul(2).mul(covered).mul(1.05);
  const bumped = normalize(nW.sub(tW.mul(tilt.x)).add(bW.mul(tilt.y)));
  mat.normalNode = transformNormalToView(bumped) as N;
  // The coat would otherwise use the normals of the mesh before it is turned and bent.
  mat.clearcoatNormalNode = transformNormalToView(nW) as N;

  const view = normalize(cameraPosition.sub(positionWorld)), facing = max(dot(bumped, view), 0);
  const individual = s.seed.sub(0.5).mul(0.16).add(1);
  // Structural colour: shifts with angle and flashes per scale.
  const flash = pow(facing, float(1.6)).mul(scale.a.mul(0.5).add(0.72));
  const shift = mix(vec3(0.75, 1.02, 1.2), vec3(1.1, 1.02, 0.86), facing);
  let col: N = skin.rgb.mul(individual).mul(scale.b.mul(0.62).add(0.5).mul(covered).add(covered.oneMinus()));
  col = mix(col, col.mul(shift).mul(1.28), skin.a.mul(0.65));
  const iris = new THREE.Color(m.eye.iris), r = u.x;
  const ring = smoothstep(0.40, 0.45, r).mul(smoothstep(0.86, 0.78, r));
  const eyeCol = mix(vec3(0.004), vec3(iris.r, iris.g, iris.b).mul(sin(u.y.mul(120)).mul(0.1).add(0.95)), ring).add(vec3(0.03).mul(smoothstep(0.8, 0.95, r)));
  col = col.mul(smoothstep(-0.9, 0.75, bumped.y).mul(0.5).add(0.68));
  col = mix(s.fade(col, s.pale), eyeCol, eye);
  mat.colorNode = col;
  mat.roughnessNode = mix(float(m.gloss).sub(skin.a.mul(0.1)), float(0.06), eye) as N;
  mat.metalnessNode = skin.a.mul(0.34).mul(eye.oneMinus()) as N;
  mat.clearcoatNode = mix(float(0.35), float(1), eye) as N;
  // Light through thin flesh, and the glow of reflective stripes.
  const thin = max(bumped.y.negate().mul(0.5).add(0.5), 0.2).mul(m.clear * 0.5);
  mat.emissiveNode = col.mul(s.light).mul(thin.add(skin.a.mul(flash).mul(0.13)).mul(eye.oneMinus())).mul(s.pale.mul(-0.7).add(1)) as N;
  return water.submerge(mat);
}

function finMaterial(m: FishModel, water: Water): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0, side: THREE.DoubleSide }); seeThrough(mat);
  const mv = motion(m, 'fin', water.time), s = shade(water), u = uv(), kind = varying(attribute('part', 'vec4').x);
  mat.positionNode = mv.position;
  mat.normalNode = transformNormalToView(normalize(mv.normal)).mul(faceDirection) as N;
  // Atlas column for each fin part.
  const col = select(kind.lessThan(PART.caudal + 0.5), 0, select(kind.lessThan(PART.dorsal + 0.5), 1, select(kind.lessThan(PART.anal + 0.5), 2, select(kind.lessThan(PART.pectoral + 0.5), 3, select(kind.lessThan(PART.barbel + 0.5), 4, 5)))));
  const at = vec2(float(col).add(u.x.mul(0.92).add(0.04)).div(FIN_COLUMNS), u.y);
  const t = texture(finsOf(m), at);
  // The fleshy, scaled root of the tail fin carries on the pattern of the body.
  const root = smoothstep(0.2, 0.02, u.y).mul(step(kind, PART.caudal + 0.5));
  const flesh = texture(skinOf(m), vec2(0.975, u.x.oneMinus())).rgb;
  const c = s.fade(mix(t.rgb, flesh, root).mul(s.seed.sub(0.5).mul(0.2).add(1)), s.pale);
  mat.colorNode = c;
  mat.opacityNode = max(t.a, root) as N;
  // Membranes glow when the lamp is behind them.
  mat.emissiveNode = c.mul(s.light).mul(0.3) as N;
  return water.submerge(mat);
}

/** Skin for models built in Blender (scripts/fish): baked relief and occlusion, painted colour, and platelets that shift with angle. */
function sculptedBody(m: FishModel, a: FishAsset, water: Water): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 });
  const mv = motion(m, 'body', water.time), s = shade(water), u = uv(), kind = varying(attribute('part', 'vec4').x), side = varying(positionGeometry.z.sign());
  mat.positionNode = mv.position;
  const eye = step(PART.eye - 0.5, kind), flesh = eye.oneMinus();
  const skin = texture(a.skin, u).rgb, mask = texture(a.mask, u), detail = texture(a.detail, u);
  const nW = normalize(mv.normal), tW = normalize(mv.tangent), belly = normalize(cross(nW, tW)).mul(side).negate();
  const relief = detail.xy.mul(2).sub(1).mul(flesh).mul(1.25), occluded = mix(float(1), detail.z, flesh);
  const bumped = normalize(nW.sub(tW.mul(relief.x)).add(belly.mul(relief.y)));
  mat.normalNode = transformNormalToView(bumped) as N;
  // The coat would otherwise use the normals of the mesh before it is turned and bent.
  mat.clearcoatNormalNode = transformNormalToView(nW) as N;

  const view = normalize(cameraPosition.sub(positionWorld)), facing = max(dot(bumped, view), 0), sheen = mask.x.mul(flesh);
  // Guanine platelets turn from green to violet as the flank turns away.
  const shift = mix(vec3(0.62, 0.78, 1.25), vec3(0.95, 1.12, 1), smoothstep(0.25, 0.95, facing));
  let col: N = skin.mul(s.seed.sub(0.5).mul(0.14).add(1));
  col = mix(col, col.mul(shift).mul(1.22), sheen.mul(0.8)).mul(occluded.mul(0.6).add(0.4));
  col = col.mul(smoothstep(-0.9, 0.75, bumped.y).mul(0.42).add(0.74));

  // Eye: black pupil, a thin bright rim, a mottled metallic iris that darkens above, and a dark limbus.
  const iris = new THREE.Color(m.eye.iris), r = u.x, turn = u.y.mul(Math.PI * 2), grain = sin(turn.mul(37)).mul(sin(turn.mul(23).add(r.mul(9)))).mul(0.16).add(0.92);
  const tone = mix(vec3(0.5, 0.52, 0.46), vec3(iris.r, iris.g, iris.b), 0.45).mul(grain).mul(mix(float(0.85), float(0.34), smoothstep(-0.2, 0.95, sin(turn))));
  let ball: N = mix(vec3(0.003), tone, smoothstep(0.49, 0.53, r)); ball = mix(ball, vec3(0.72, 0.66, 0.42), smoothstep(0.49, 0.525, r).mul(smoothstep(0.59, 0.54, r)).mul(0.7));
  ball = mix(ball, vec3(0.012, 0.014, 0.014), smoothstep(0.82, 0.97, r));
  col = mix(s.fade(col, s.pale), ball, eye);
  mat.colorNode = col;
  mat.roughnessNode = mix(mask.y, float(0.07), eye) as N;
  mat.metalnessNode = sheen.mul(0.42) as N;
  mat.clearcoatNode = mix(float(0.3), float(1), eye) as N; mat.clearcoatRoughnessNode = mix(float(0.28), float(0.04), eye) as N;
  const through = max(bumped.y.negate().mul(0.5).add(0.5), 0.2).mul(mask.z).mul(0.42), glint = pow(facing, float(2)).mul(sheen).mul(0.17);
  mat.emissiveNode = col.mul(s.light).mul(through.add(glint)).mul(flesh).mul(s.pale.mul(-0.7).add(1)) as N;
  return water.submerge(mat);
}

/** Fins with forked rays: the membrane lets light through, the rays catch it. */
function sculptedFins(m: FishModel, a: FishAsset, water: Water): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }); seeThrough(mat); mat.forceSinglePass = true;
  const mv = motion(m, 'fin', water.time), s = shade(water), u = uv(), kind = varying(attribute('part', 'vec4').x);
  mat.positionNode = mv.position;
  const tail = step(kind, PART.caudal + 0.5), column = select(kind.lessThan(PART.pelvic + 0.5), kind.sub(1).add(0.5).floor(), 5);
  const at = vec2(column.add(u.x.mul(1 - 14 / 192).add(7 / 192)).div(FIN_COLUMNS), u.y);
  const paint = texture(a.paint, at).rgb, rays = texture(a.rays, at);
  const nW = normalize(mv.normal), tW = normalize(mv.tangent), across = mix(tW, normalize(cross(nW, tW)), tail);
  mat.normalNode = transformNormalToView(normalize(nW.sub(across.mul(rays.x.sub(0.5)).mul(1.5)))).mul(faceDirection) as N;
  // The skin of the tail base runs out over the first rays instead of ending in a line.
  const root = smoothstep(0.34, 0.02, u.y.add(rays.z.mul(-0.09))).mul(tail), flesh = texture(a.skin, vec2(0.972, u.x.oneMinus())).rgb;
  const c = s.fade(mix(paint, flesh, root), s.pale);
  mat.colorNode = c; mat.opacityNode = max(rays.y, root) as N; mat.roughnessNode = mix(float(0.5), float(0.3), rays.z) as N;
  mat.emissiveNode = c.mul(s.light).mul(rays.z.mul(0.22).add(0.2)) as N;
  return water.submerge(mat);
}
