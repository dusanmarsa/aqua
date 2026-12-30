// One aquarium: owns the scene objects, talks to the simulation and applies the keeper's actions.
import * as THREE from 'three/webgpu';
import * as L from './sim/layout';
import { Playback } from './sim/playback';
import { SimClient } from './sim/client';
import { CAP, type FrameMsg } from './sim/protocol';
import { PLANTS, plantIndex } from './data/plants';
import { SPECIES, speciesIndex } from './data/species';
import { SpeciesBatch } from './render/fish';
import { hardscapeGeometry, hardscapeInfo, HardscapeMaterials } from './render/hardscape';
import { Bubbles, FoodView, Motes } from './render/particles';
import { Plants, type PlantState } from './render/plants';
import { Substrate, substrateHeight } from './render/substrate';
import { airstoneMesh, Tank } from './render/tank';
import { buildTerrain } from './render/terrain';
import { waterline, type BackdropId, type Item, type Quality, type SubstrateId, type TankDims } from './render/types';
import { Water } from './render/water';
import type { Stage } from './render/stage';
import type { Recipe, SavedAquarium } from './presets';
import { freshSim, residents } from './presets';

export type FoodKind = 1 | 2 | 3 | 4 | 5;
/** Particles per serving, nitrogen per particle (mg) and seconds afloat. */
const FOODS: Record<FoodKind, { n: number; mass: number; soak: number; spread: number }> = {
  1: { n: 26, mass: 0.2, soak: 14, spread: 0.55 }, 2: { n: 14, mass: 0.36, soak: 0, spread: 0.4 }, 3: { n: 1, mass: 14, soak: 0, spread: 0.1 }, 4: { n: 18, mass: 0.22, soak: 2, spread: 0.3 }, 5: { n: 24, mass: 0.08, soak: 0, spread: 0.6 },
};

export interface TankEvent { kind: number; species: number; id: number; cause: number }

export class Aquarium {
  readonly root = new THREE.Group();
  readonly water: Water; readonly tank: Tank; readonly substrate: Substrate; readonly plants: Plants; readonly bubbles: Bubbles; readonly food: FoodView; readonly motes: Motes; readonly materials: HardscapeMaterials;
  readonly solids = new THREE.Group();
  private proxies = new THREE.Group();
  private meshes = new Map<number, THREE.Object3D>(); private proxyOf = new Map<number, THREE.Mesh>();
  private batches = new Map<number, SpeciesBatch>();
  items: Item[] = [];
  names = new Map<number, string>();
  private nextItem = 1;
  /** The newest state of the simulation. Use `pose` for where the animals appear on screen. */
  frame: FrameMsg | null = null;
  private playback = new Playback();
  get pose(): Float64Array | null { return this.playback.fish; }
  onEvent: (e: TankEvent) => void = () => {};
  private terrainTimer = 0; private plantClock = 0; private wiping = -1;
  /** A plant that follows the pointer while it is being placed. */
  preview: PlantState | null = null;

  private constructor(readonly stage: Stage, readonly sim: SimClient, public name: string, readonly dims: TankDims, private subKind: SubstrateId, public backdrop: BackdropId, private quality: Quality) {
    this.water = new Water(dims);
    const env = stage.environments();
    this.tank = new Tank(dims, this.water, env.room, stage.camera); this.substrate = new Substrate(dims, this.water); this.plants = new Plants(this.water); this.bubbles = new Bubbles(this.water); this.food = new FoodView(this.water); this.motes = new Motes(dims, this.water); this.materials = new HardscapeMaterials(this.water);
    this.root.add(this.tank.group, this.substrate.group, this.solids, this.plants.group, this.bubbles.mesh, this.food.group, this.motes.mesh);
    stage.scene.add(this.root);
    this.water.level.value = waterline(dims); this.tank.setLevel(waterline(dims));
    this.setBackdrop(backdrop); this.setQuality(quality, true); stage.setup(dims, this.water, quality);
    sim.onFrame = (f) => { this.frame = f; this.playback.push(f); this.receive(f); };
  }

  static async create(stage: Stage, r: Recipe, dims: TankDims, name: string, q: Quality): Promise<Aquarium> {
    const a = new Aquarium(stage, await SimClient.start(freshSim(dims, r)), name, dims, r.substrate, r.backdrop, q);
    for (const [type, kind, x, z, turn, scale, seed] of r.items) {
      const px = (x * dims.w) / 2, pz = (z * dims.d) / 2, s = scale * Math.min(type === 'hardscape' ? 1.25 : 1, dims.h / 5);
      a.add({ type, kind, seed, x: px, z: pz, y: a.restY(type, kind, px, pz), turn, scale: s });
    }
    a.rebuildTerrain();
    for (const [id, n] of residents(r, dims)) a.addAnimals(id, n);
    return a;
  }

  static async restore(stage: Stage, s: SavedAquarium, q: Quality): Promise<Aquarium> {
    const a = new Aquarium(stage, await SimClient.start(s.sim), s.name, s.dims, s.substrate, s.backdrop, q);
    a.names = new Map(s.names); for (const i of s.items) a.show(i); a.items = s.items.map((i) => ({ ...i })); a.nextItem = s.nextItem;
    a.syncAir(); a.rebuildTerrain();
    return a;
  }

  async save(): Promise<SavedAquarium> {
    return { version: 1, name: this.name, savedAt: Date.now(), dims: this.dims, substrate: this.subKind, backdrop: this.backdrop, items: this.items.map((i) => ({ ...i })), nextItem: this.nextItem, names: [...this.names], sim: await this.sim.snapshot() };
  }

  dispose() {
    window.clearTimeout(this.terrainTimer); this.sim.dispose(); this.stage.scene.remove(this.root);
    this.root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose(); });
    this.tank.freeMirrors(); this.water.caustics.dispose();
  }

  // ---- Building ---------------------------------------------------------------------------

  get substrateKind() { return this.subKind; }
  setSubstrate(k: SubstrateId) { this.subKind = k; this.substrate.setKind(k, this.quality.grains); this.sim.send({ t: 'set', pairs: [[L.W_SOIL, k === 'soil' ? 1 : 0], [L.W_SOILN, k === 'soil' ? 1 : 0]] }); }
  setBackdrop(b: BackdropId) { this.backdrop = b; this.tank.setBackdrop(b); }
  setQuality(q: Quality, first = false) { this.quality = q; this.tank.setQuality(q); this.motes.setCount(q.motes); this.substrate.setKind(this.subKind, q.grains); if (!first) this.stage.setQuality(q, this.water); }

  /** Where something placed at (x, z) comes to rest. Epiphytes and small stones sit on hardscape. */
  restY(type: Item['type'], kind: string, x: number, z: number, ignore?: number): number {
    const base = substrateHeight(this.dims, x, z);
    const plant = type === 'plant' ? PLANTS[plantIndex(kind)] : undefined;
    if (plant?.floating) return waterline(this.dims);
    if (plant && !plant.epiphyte) return base - 0.03;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, this.dims.h, z), new THREE.Vector3(0, -1, 0));
    this.solids.updateMatrixWorld(true);
    const hit = plant?.epiphyte ? ray.intersectObjects(this.solids.children.filter((o) => o.userData.item !== ignore), true)[0] : undefined;
    return hit && hit.point.y > base ? hit.point.y - 0.02 : type === 'hardscape' ? base - 0.06 : base;
  }

  add(i: Omit<Item, 'id'>): Item | null {
    const item: Item = { ...i, id: this.nextItem++ };
    if (i.type === 'plant') {
      const used = new Set(this.items.map((q) => q.slot)); let slot = 0; while (used.has(slot)) slot++;
      if (slot >= CAP.plants) return null;
      item.slot = slot; const p = PLANTS[plantIndex(i.kind)];
      this.sim.send({ t: 'plant', slot, clear: true, values: [[L.P_ALIVE, 1], [L.P_KIND, plantIndex(i.kind)], [L.P_X, i.x], [L.P_Y, i.y], [L.P_Z, i.z], [L.P_SIZE, p.startSize * i.scale], [L.P_HEALTH, 1], [L.P_SCALE, i.scale]] });
    }
    this.items.push(item); this.show(item);
    if (i.type !== 'plant') this.changed();
    if (i.type === 'airstone') this.syncAir();
    return item;
  }

  private show(i: Item) {
    if (i.type === 'plant') {
      const p = PLANTS[plantIndex(i.kind)], m = new THREE.Mesh(new THREE.CylinderGeometry(p.radius * 0.8, p.radius * 0.6, p.floating ? 0.25 : p.height * 0.9, 10)); m.userData.item = i.id; m.geometry.translate(0, p.floating ? 0 : p.height * 0.45, 0);
      this.proxies.add(m); this.proxyOf.set(i.id, m); this.place(i); return;
    }
    let o: THREE.Object3D;
    if (i.type === 'airstone') { o = airstoneMesh(this.water); const pick = new THREE.Mesh(new THREE.SphereGeometry(0.3)); pick.visible = false; o.add(pick); }
    else { const m = new THREE.Mesh(hardscapeGeometry(i.kind, i.seed), this.materials.for(i.kind)); m.castShadow = m.receiveShadow = true; o = m; }
    o.traverse((q) => { q.userData.item = i.id; });
    this.meshes.set(i.id, o); this.solids.add(o); this.place(i);
  }

  private place(i: Item) { const o = this.meshes.get(i.id) ?? this.proxyOf.get(i.id); if (!o) return; o.position.set(i.x, i.y, i.z); o.rotation.y = i.turn; o.scale.setScalar(i.scale); o.updateMatrixWorld(true); }

  mesh(id: number) { return this.meshes.get(id); }
  item(id: number) { return this.items.find((i) => i.id === id); }

  /** Epiphytes growing on an item travel with it. */
  riders(id: number): Item[] {
    const o = this.meshes.get(id); if (!o) return [];
    const box = new THREE.Box3().setFromObject(o).expandByScalar(0.08);
    return this.items.filter((p) => p.type === 'plant' && PLANTS[plantIndex(p.kind)].epiphyte && p.y > substrateHeight(this.dims, p.x, p.z) + 0.05 && box.containsPoint(new THREE.Vector3(p.x, p.y, p.z)));
  }

  update(id: number, v: Partial<Pick<Item, 'x' | 'y' | 'z' | 'turn' | 'scale'>>) {
    const i = this.item(id); if (!i) return;
    const mx = this.dims.w / 2 - 0.15, mz = this.dims.d / 2 - 0.15, grow = v.scale !== undefined ? v.scale / i.scale : 1;
    Object.assign(i, v); i.x = THREE.MathUtils.clamp(i.x, -mx, mx); i.z = THREE.MathUtils.clamp(i.z, -mz, mz);
    this.place(i);
    if (i.type === 'plant') {
      const values: [number, number][] = [[L.P_X, i.x], [L.P_Y, i.y], [L.P_Z, i.z], [L.P_SCALE, i.scale]], f = this.frame;
      if (grow !== 1 && f) values.push([L.P_SIZE, f.plants[i.slot! * L.P_STRIDE + L.P_SIZE] * grow]);
      this.sim.send({ t: 'plant', slot: i.slot!, values }); this.plantClock = 0;
    } else this.changed();
    if (i.type === 'airstone') this.syncAir();
  }

  remove(id: number) {
    const i = this.item(id); if (!i) return;
    if (i.type === 'plant') this.sim.send({ t: 'plant', slot: i.slot!, clear: true, values: [] });
    this.items = this.items.filter((q) => q.id !== id);
    this.meshes.get(id)?.removeFromParent(); this.meshes.delete(id); this.proxyOf.get(id)?.removeFromParent(); this.proxyOf.delete(id);
    if (i.type !== 'plant') this.changed(); if (i.type === 'airstone') this.syncAir();
    this.plantClock = 0;
  }

  private syncAir() {
    const s = this.items.find((i) => i.type === 'airstone');
    this.sim.send({ t: 'set', pairs: [[L.W_AIR, s ? 1 : 0], [L.W_AIRX, s?.x ?? 0], [L.W_AIRZ, s?.z ?? 0]] }); (this.water.air.value as THREE.Vector3).set(s?.x ?? 0, s?.z ?? 0, s ? 1 : 0);
  }

  private changed() { window.clearTimeout(this.terrainTimer); this.terrainTimer = window.setTimeout(() => this.rebuildTerrain(), 180); }
  private rebuildTerrain() {
    const solids = this.items.filter((i) => i.type === 'hardscape').map((i) => ({ mesh: this.meshes.get(i.id) as THREE.Mesh, hollow: !!hardscapeInfo(i.kind).hollow }));
    const leafy = this.items.filter((i) => i.type === 'plant').flatMap((i) => { const p = PLANTS[plantIndex(i.kind)]; return p.height > 1.2 ? [{ x: i.x, y: i.y + p.height * 0.3, z: i.z, q: 0.7 }] : []; });
    this.sim.send({ t: 'terrain', terrain: buildTerrain(this.dims, solids, leafy) });
    this.sim.send({ t: 'set', pairs: [[L.W_WOOD, this.items.reduce((s, i) => s + (i.type === 'hardscape' ? hardscapeInfo(i.kind).wood * i.scale : 0), 0) * (225 / (this.dims.w * this.dims.h * this.dims.d)) * 0.5]] });
  }

  // ---- Care -------------------------------------------------------------------------------

  addAnimals(id: string, n: number) {
    const k = speciesIndex(id), s = SPECIES[k], { w, d } = this.dims, top = waterline(this.dims), cx = (Math.random() - 0.5) * w * 0.5;
    for (let i = 0; i < n; i++) {
      const crawl = s.kind !== 'fish', y = crawl ? 1.2 : top * (0.25 + 0.6 * Math.random() * Math.max(0.2, s.band[1]));
      this.sim.send({ t: 'spawn', sp: k, x: THREE.MathUtils.clamp(cx + (Math.random() - 0.5) * 3, -w / 2 + 0.5, w / 2 - 0.5), y, z: (Math.random() - 0.5) * (d - 1.2), size: s.sim.introSize * (0.88 + Math.random() * 0.14), sex: s.sim.rivalry > 0.6 ? 1 : undefined });
    }
  }
  removeAnimals(ids: number[]) { this.sim.send({ t: 'removeFish', ids }); }

  feed(kind: FoodKind, servings = 1, at?: { x: number; z: number }) {
    const f = FOODS[kind], { w, d } = this.dims, x = at?.x ?? (Math.random() - 0.5) * w * 0.5, z = at?.z ?? (Math.random() - 0.2) * d * 0.4, items = [], top = waterline(this.dims) * (this.frame?.w[L.W_LEVEL] ?? 1);
    for (let i = 0; i < Math.round(f.n * servings); i++) items.push({ kind, x: THREE.MathUtils.clamp(x + (Math.random() - 0.5) * 2 * f.spread * (1 + servings * 0.3), -w / 2 + 0.1, w / 2 - 0.1), y: top + 0.35 + Math.random() * 0.5, z: THREE.MathUtils.clamp(z + (Math.random() - 0.5) * 2 * f.spread, -d / 2 + 0.1, d / 2 - 0.1), mass: f.mass * (0.8 + Math.random() * 0.4), soak: f.soak * (0.3 + Math.random() * 1.6) });
    this.sim.send({ t: 'food', items }); this.water.ring(x, z, 1);
  }

  set(pairs: [number, number][]) { this.sim.send({ t: 'set', pairs }); }
  addTo(pairs: [number, number][]) { this.sim.send({ t: 'add', pairs }); }
  changeWater(frac: number, w: { temp: number; kh: number; gh: number }) { if (this.frame && this.frame.w[L.W_WCPHASE] > 0) return; this.set([[L.W_WCFRAC, frac], [L.W_WCTEMP, w.temp], [L.W_WCKH, w.kh], [L.W_WCGH, w.gh], [L.W_WCNO3, 0.8], [L.W_WCPHASE, 1]]); }
  cleanGlass() { if (this.wiping < 0) this.wiping = 0; }
  scrubAlgae() { this.set([[L.W_ALGSURF, (this.frame?.w[L.W_ALGSURF] ?? 0) * 0.25]]); this.addTo([[L.W_TURB, 0.05]]); }
  vacuum() { const w = this.frame?.w; if (!w) return; this.set([[L.W_DETRITUS, w[L.W_DETRITUS] * 0.35]]); this.sim.send({ t: 'netFood' }); this.removeAnimals(this.dead()); }
  /** Rinsing removes debris but also some of the bacteria living in the media. */
  cleanFilter() { const w = this.frame?.w; if (!w) return; this.set([[L.W_CLOG, w[L.W_CLOG] * 0.1], [L.W_AOB, w[L.W_AOB] * 0.8], [L.W_NOB, w[L.W_NOB] * 0.8]]); }
  fertilize() { this.addTo([[L.W_FE, 0.1], [L.W_PO4, 0.12], [L.W_NO3, 2]]); }
  trim(id?: number) {
    const f = this.frame; if (!f) return 0; let n = 0;
    for (const i of this.items) { if (i.type !== 'plant' || (id !== undefined && i.id !== id)) continue; const s = f.plants[i.slot! * L.P_STRIDE + L.P_SIZE]; if (id !== undefined || s > i.scale * 0.72) { this.sim.send({ t: 'plant', slot: i.slot!, values: [[L.P_SIZE, s * 0.62]] }); n++; } }
    this.plantClock = 0; return n;
  }
  dead(): number[] { const f = this.frame?.fish, out: number[] = []; if (f) for (let b = 0; b < f.length; b += L.F_STRIDE) if (f[b + L.F_ALIVE] === 2) out.push(f[b + L.F_ID]); return out; }

  // ---- Per frame --------------------------------------------------------------------------

  private q = new THREE.Quaternion(); private m = new THREE.Matrix4(); private p = new THREE.Vector3(); private f = new THREE.Vector3(); private u = new THREE.Vector3(); private r = new THREE.Vector3();

  /** Draws the animals and the food where they are at this moment. */
  private draw(dt: number) {
    this.playback.advance(dt, this.sim.ahead);
    const { fish, food } = this.playback; if (!fish || !food) return;
    for (const b of this.batches.values()) b.begin();
    for (let b = 0; b < fish.length; b += L.F_STRIDE) {
      const alive = fish[b + L.F_ALIVE]; if (alive === 0) continue;
      const k = fish[b + L.F_SP]; let batch = this.batches.get(k);
      if (!batch) { batch = new SpeciesBatch(SPECIES[k].id, this.water, CAP.fish); batch.begin(); this.batches.set(k, batch); this.root.add(batch.group); }
      const len = (SPECIES[k].adultCm / 10) * fish[b + L.F_SIZE];
      this.orient(fish, b);
      this.p.set(fish[b + L.F_X], fish[b + L.F_Y], fish[b + L.F_Z]);
      if (batch.lift && fish[b + L.F_SURF] !== L.SF_NONE) this.p.addScaledVector(this.u, batch.lift * len);
      const asleep = fish[b + L.F_STATE] === L.ST_REST ? 0.3 : 0, pale = alive === 2 ? 0.85 : Math.min(0.9, Math.max(0, fish[b + L.F_STRESS] - 0.2) * 0.75 + fish[b + L.F_ILL] * 0.5 + asleep);
      const bite = fish[b + L.F_BITE] > 0 ? Math.sin(Math.min(1, fish[b + L.F_BITE] / 0.35) * Math.PI) : 0;
      batch.put(this.p, len, this.q, fish[b + L.F_PHASE], fish[b + L.F_AMP], fish[b + L.F_BEND], fish[b + L.F_TRAIL], fish[b + L.F_FIN], fish[b + L.F_SEED], pale, bite, fish[b + L.F_SEX]);
    }
    for (const b of this.batches.values()) b.end();
    this.food.update(food);
  }

  private receive(msg: FrameMsg) {
    const e = msg.events, w = msg.w; for (let i = 0; i < e.length; i += L.EV_STRIDE) this.onEvent({ kind: e[i], species: e[i + 1], id: e[i + 2], cause: e[i + 3] });
    if (w[L.W_FEEDDUE] > 0) { this.set([[L.W_FEEDDUE, 0]]); this.autoFeed(msg); }
  }

  private orient(fish: Float64Array, b: number) {
    const yaw = fish[b + L.F_YAW], pitch = fish[b + L.F_PITCH], c = Math.cos(pitch);
    this.f.set(Math.cos(yaw) * c, Math.sin(pitch), Math.sin(yaw) * c); this.u.set(fish[b + L.F_UX], fish[b + L.F_UY], fish[b + L.F_UZ]);
    this.r.crossVectors(this.f, this.u); if (this.r.lengthSq() < 1e-6) this.r.set(-Math.sin(yaw), 0, Math.cos(yaw)); this.r.normalize(); this.u.crossVectors(this.r, this.f);
    this.q.setFromRotationMatrix(this.m.makeBasis(this.f, this.u, this.r));
  }

  /** A ration sized to what the animals can eat, split between foods they accept. */
  private autoFeed(msg: FrameMsg) {
    let mid = 0, low = 0;
    for (let b = 0; b < msg.fish.length; b += L.F_STRIDE) if (msg.fish[b + L.F_ALIVE] === 1) { const s = SPECIES[msg.fish[b + L.F_SP]], need = msg.fish[b + L.F_HUNGER] * 2.1 * s.massG * Math.pow(msg.fish[b + L.F_SIZE], 3) * 0.7; if (s.band[1] <= 0.4 || s.sim.mode === 'grazer') low += need; else mid += need; }
    if (mid > 0.05) this.feed(1, Math.min(4, mid / 5.2)); if (low > 1.5) this.feed(3, Math.min(3, Math.max(1, Math.round(low / 14))));
  }

  animate(dt: number, motion: number) {
    this.draw(dt);
    const w = this.frame?.w; this.water.time.value += dt * Math.min(1, motion);
    if (w) {
      const lamp = w[L.W_LIGHTNOW] / 0.75, level = waterline(this.dims) * w[L.W_LEVEL], W = this.water;
      W.lamp.value += (lamp - W.lamp.value) * (1 - Math.exp(-dt * 2)); W.level.value = level; this.tank.setLevel(level);
      const e = 1 - Math.exp(-dt * 0.8); W.turbidity.value += (w[L.W_TURB] - W.turbidity.value) * e; W.tannin.value += (w[L.W_TANNIN] - W.tannin.value) * e; W.algae.value = w[L.W_ALGSURF] * 0.4;
      W.agitation.value += (0.42 + w[L.W_FILTER] * (1 - 0.6 * w[L.W_CLOG]) * 0.95 - W.agitation.value) * e; this.plants.sway.value = 0.35 + w[L.W_FILTER] * 1.05;
      this.materials.algae.value = w[L.W_ALGSURF]; this.substrate.setAlgae(w[L.W_ALGSURF]); this.plants.algae.value = w[L.W_ALGSURF] * 0.5; this.tank.film.value = w[L.W_ALGGLASS];
      const l = W.lamp.value, night = Math.max(0, 1 - l * 2.2); this.stage.scene.environmentIntensity = 0.24 * l + 0.03; this.stage.fill.intensity = 0.3 * l + 0.09; this.stage.setExposure(1.06 + night * 1.1, night);
      if (this.wiping >= 0) { this.wiping += dt * 0.42; this.tank.wipe.value = this.wiping * 1.5 - 0.1; if (this.wiping > 1) { this.wiping = -1; this.set([[L.W_ALGGLASS, w[L.W_ALGGLASS] * 0.08]]); this.wipeReset = 0.4; } }
      if (this.wipeReset > 0) { this.wipeReset -= dt; if (this.wipeReset <= 0) this.tank.wipe.value = -2; }
      this.plantClock -= this.preview ? 1 : dt;
      if (this.plantClock <= 0) { this.plantClock = 0.12; this.plants.update(this.plantStates(), waterline(this.dims)); this.reap(); }
      const rich = Math.max(0, w[L.W_O2] / w[L.W_O2SAT] - 0.98) * 6, pearls = rich > 0 ? this.items.filter((i) => i.type === 'plant' && !PLANTS[plantIndex(i.kind)].floating).map((i) => { const p = PLANTS[plantIndex(i.kind)], a = Math.random() * 6.28, d = Math.random() * p.radius * 0.6; return { x: i.x + Math.cos(a) * d, y: Math.min(level - 0.3, i.y + p.height * (0.2 + Math.random() * 0.6)), z: i.z + Math.sin(a) * d }; }) : [];
      this.bubbles.step(dt * Math.min(2, motion), level, this.items.filter((i) => i.type === 'airstone'), pearls, Math.min(2, rich));
    }
    this.water.render(this.stage.renderer);
  }
  private wipeReset = 0;

  private plantStates(): PlantState[] { const f = this.frame!.plants, list: PlantState[] = this.items.filter((i) => i.type === 'plant' && f[i.slot! * L.P_STRIDE + L.P_ALIVE] > 0).map((i) => ({ item: i, size: Math.round(f[i.slot! * L.P_STRIDE + L.P_SIZE] * 50) / 50, health: f[i.slot! * L.P_STRIDE + L.P_HEALTH] })); if (this.preview) list.push(this.preview); return list; }
  /** Drops items whose plant has died and dissolved. */
  private reap() { const f = this.frame!.plants; for (const i of this.items) if (i.type === 'plant' && f[i.slot! * L.P_STRIDE + L.P_KIND] === plantIndex(i.kind) && f[i.slot! * L.P_STRIDE + L.P_AGE] > 0.5 && f[i.slot! * L.P_STRIDE + L.P_ALIVE] === 0) { this.remove(i.id); break; } }

  // ---- Picking ----------------------------------------------------------------------------

  slotOf(id: number): number { const f = this.frame?.fish; if (f) for (let b = 0; b < f.length; b += L.F_STRIDE) if (f[b + L.F_ALIVE] !== 0 && f[b + L.F_ID] === id) return b; return -1; }

  pickAnimal(ray: THREE.Ray): number | null {
    const f = this.pose; if (!f) return null; let best = Infinity, id: number | null = null; const c = new THREE.Vector3();
    for (let b = 0; b < f.length; b += L.F_STRIDE) { if (f[b + L.F_ALIVE] === 0) continue; const len = (SPECIES[f[b + L.F_SP]].adultCm / 10) * f[b + L.F_SIZE]; c.set(f[b + L.F_X], f[b + L.F_Y], f[b + L.F_Z]); const miss = ray.distanceToPoint(c), reach = Math.max(0.16, len * 0.42); if (miss < reach) { const s = miss / reach + ray.origin.distanceTo(c) * 0.02; if (s < best) { best = s; id = f[b + L.F_ID]; } } }
    return id;
  }

  pickItem(ray: THREE.Raycaster): { id: number; point: THREE.Vector3 } | null {
    this.proxies.updateMatrixWorld(true);
    const solid = ray.intersectObjects(this.solids.children, true)[0], leaf = ray.intersectObjects(this.proxies.children, false)[0];
    const hit = solid && leaf ? (leaf.distance < solid.distance + 0.25 ? leaf : solid) : solid ?? leaf;
    return hit ? { id: hit.object.userData.item as number, point: hit.point } : null;
  }

  /** The point on the ground, or on hardscape for epiphytes, under the pointer. */
  pointAt(ray: THREE.Raycaster, onSolid: boolean, ignore?: number): THREE.Vector3 | null {
    const targets: THREE.Object3D[] = [this.substrate.mesh]; if (onSolid) targets.push(...this.solids.children.filter((o) => o.userData.item !== ignore));
    return ray.intersectObjects(targets, true)[0]?.point ?? null;
  }
  surfacePoint(ray: THREE.Ray): THREE.Vector3 | null { return ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterline(this.dims)), new THREE.Vector3()); }
}
