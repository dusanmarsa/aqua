// Application state and every action the interface can take.
import { loadFishAssets } from './render/fishAssets';
import { batch, signal } from '@preact/signals';
import * as THREE from 'three/webgpu';
import * as L from './sim/layout';
import { PLANTS, plantIndex } from './data/plants';
import { SPECIES } from './data/species';
import { judge, type TankFacts } from './data/compatibility';
import { Aquarium, type FoodKind, type TankEvent } from './aquarium';
import { RECIPES, TANK_SIZES, type Recipe, type SavedAquarium, type TankSize } from './presets';
import { recommend } from './render/probe';
import { Stage } from './render/stage';
import { QUALITY, waterline, type Item, type QualityId } from './render/types';
import { Tools } from './tools';
import { deleteSlot, listSlots, loadSlot, pref, saveSlot, setPref, type SlotInfo } from './store';

export type PanelId = 'build' | 'water' | 'care' | 'life' | 'tank';
export type Status = 'ok' | 'caution' | 'danger';
export interface Reading { id: string; label: string; value: string; unit: string; status: Status; note: string; raw: number }
export interface Animal { id: number; sp: number; dead: boolean; health: number; stress: number; hunger: number; ill: number; state: number; cause: number; age: number; size: number; male: boolean }
export interface PlantInfo { item: number; kind: number; size: number; health: number; light: number; limit: number; rate: number; age: number }
export interface Snapshot { day: number; hour: number; w: Float64Array; readings: Reading[]; animals: Animal[]; plants: PlantInfo[]; fish: number; inverts: number; litres: number }
export interface Toast { id: number; text: string; tone: Status; action?: { label: string; run: () => void } }
export interface Sample { t: number; v: Record<string, number> }

export const STATES = ['Swimming', 'Exploring', 'Feeding', 'Hiding', 'Resting', 'Chasing a rival', 'Fleeing', 'Grazing', 'Hunting', 'Breathing at the surface', 'Dead'];
export const CAUSES = ['', 'Water temperature', 'pH', 'Water hardness', 'Ammonia', 'Nitrite', 'Nitrate', 'Low oxygen', 'Too few of its own kind', 'Crowding', 'Being chased', 'Hunger', 'Old age', 'Illness', 'Predation'];
export const LIMITS = ['Nothing', 'Light', 'CO₂', 'Nitrogen', 'Phosphate', 'Trace nutrients'];
export const SPEEDS = [1, 2, 5, 10, 50];
/** Test kits report whole ions; the model counts nitrogen. */
export const TO_ION = { ammonia: 1.22, nitrite: 3.28, nitrate: 4.43 };

export const animalCount = (n: number, name: string) => `${n} ${n === 1 ? name.toLowerCase() : plural(name)}`;
export function plural(name: string): string { const n = name.toLowerCase(); if (/(pleco|gourami|betta|barb|danio|tetra|guppy|snail|rasbora)$/.test(n)) return n.endsWith('guppy') ? n.replace(/y$/, 'ies') : `${n}s`; return /(fish|shrimp|corydoras|otocinclus)$/.test(n) ? n : `${n}s`; }

export class Session {
  stage!: Stage; tools!: Tools; aqua: Aquarium | null = null;
  readonly loading = signal<string | null>('Preparing the renderer');
  /** How far loading has come, from 0 to 1, and how many milliseconds the bar takes to get there. */
  readonly progress = signal({ at: 0.1, ms: 300 });
  readonly failed = signal<string | null>(null);
  readonly name = signal('');
  readonly panel = signal<PanelId | null>(null);
  readonly paused = signal(false);
  readonly speed = signal(1);
  /** Tank hours per real hour at 1×. */
  readonly pace = signal(pref('pace', 1));
  readonly snap = signal<Snapshot | null>(null);
  readonly history = signal<Sample[]>([]);
  readonly fish = signal<number | null>(null);
  readonly following = signal(false);
  readonly item = signal<number | null>(null);
  readonly itemRev = signal(0);
  readonly placing = signal<{ type: Item['type']; kind: string } | null>(null);
  readonly placed = signal(0);
  readonly dragging = signal(false);
  readonly observing = signal(false);
  readonly cinematic = signal(false);
  readonly toasts = signal<Toast[]>([]);
  readonly skipping = signal<number | null>(null);
  readonly slots = signal<SlotInfo[]>([]);
  readonly quality = signal<QualityId>(pref<QualityId>('quality', 'high'));
  /** Whether the graphics check chose the quality, not the keeper. */
  readonly autoQuality = signal(pref<string | null>('quality', null) === null);
  readonly depthBlur = signal(pref('blur', false));
  readonly substrate = signal('sand'); readonly backdrop = signal('mist');
  readonly newTank = signal(false);
  readonly fps = signal(0);
  slot = 'auto';
  private last = 0; private uiClock = 0; private saveClock = 0; private sampleAt = -1; private toastId = 1; private frames = 0; private fpsClock = 0;
  private skipTotal = 0; private lastDeath = new Map<string, { n: number; t: number }>();
  marker: HTMLElement | null = null;

  async boot(canvas: HTMLCanvasElement) {
    try {
      const q = new URLSearchParams(location.search);
      let checked = false, share = 0; const models = () => { if (checked) this.step('Loading the fish', 0.3 + share * 0.25); };
      const assets = loadFishAssets((x) => { share = x; models(); });
      this.stage = await Stage.create(canvas, q.has('webgl'));
      // The keeper's own choice always wins over the check.
      if (this.autoQuality.value) { this.step('Checking your graphics', 0.3, 600); this.quality.value = await recommend(this.stage.renderer); }
      checked = true; models(); await assets; this.step('Setting up the aquarium', 0.65); await painted();
      this.stage.resize(window.innerWidth, window.innerHeight); this.stage.setDepthBlur(this.depthBlur.value ? 0.6 : 0);
      this.tools = new Tools(canvas, this.stage, () => this.aqua, {
        fish: (id) => this.selectFish(id), item: (id) => this.selectItem(id), placed: () => { this.placed.value++; }, full: () => this.toast('The tank has no room for more plants. Remove one first.', 'caution'),
        moving: (on) => { this.dragging.value = on; if (!on) this.itemRev.value++; },
      });
      window.addEventListener('resize', () => this.stage.resize(window.innerWidth, window.innerHeight));
      document.addEventListener('visibilitychange', () => { if (document.hidden) void this.autosave(); else this.last = performance.now(); });
      window.addEventListener('pagehide', () => void this.autosave());
      canvas.addEventListener('pointerdown', () => this.stage.cancelGlide()); canvas.addEventListener('wheel', () => this.stage.cancelGlide(), { passive: true });
      let saved: SavedAquarium | null = null;
      if (!q.has('fresh')) try { saved = await loadSlot('auto'); } catch { this.toast('This browser blocks storage, so the aquarium cannot be saved.', 'caution'); }
      const recipe = RECIPES.find((r) => r.id === q.get('r')) ?? RECIPES[0];
      await this.open(saved ?? { recipe, size: TANK_SIZES.find((s) => s.id === recipe.size)!, name: recipe.name });
      this.last = performance.now(); this.stage.renderer.setAnimationLoop(this.loop);
      await this.settled(); if (!q.has('still')) this.opening(); this.loaded();
      void this.refreshSlots();
    } catch (e) { console.error(e); this.failed.value = e instanceof Error ? e.message : String(e); }
  }

  /** Opens on one of the fish and pulls back to the whole tank. Any input ends it. */
  private opening() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = this.aqua, f = a?.frame?.fish; if (!a || !f) return;
    let id = -1, best = -Infinity;
    for (let b = 0; b < f.length; b += L.F_STRIDE) {
      if (f[b + L.F_ALIVE] !== 1 || SPECIES[f[b + L.F_SP]].kind !== 'fish') continue;
      const y = f[b + L.F_Y] / a.dims.h, score = f[b + L.F_Z] / a.dims.d - Math.abs(f[b + L.F_X]) / a.dims.w - (y < 0.25 || y > 0.75 ? 1 : 0);
      if (score > best) { best = score; id = f[b + L.F_ID]; }
    }
    if (id < 0) return;
    const p = new THREE.Vector3(), end = () => { document.documentElement.classList.remove('opening'); window.removeEventListener('keydown', stop); }, stop = () => this.stage.cancelGlide();
    document.documentElement.classList.add('opening'); window.addEventListener('keydown', stop);
    this.stage.reveal(() => { const s = a.slotOf(id); if (s < 0) return null; const v = a.pose ?? a.frame!.fish; return p.set(v[s + L.F_X], v[s + L.F_Y], v[s + L.F_Z]); }, end);
  }

  private step(text: string, at: number, ms = 300) { batch(() => { this.loading.value = text; this.progress.value = { at, ms }; }); }
  private loaded() { batch(() => { this.loading.value = null; this.progress.value = { at: 1, ms: 300 }; }); }

  /** Waits until the animals are in and the graphics card has compiled and drawn everything. */
  private async settled() {
    const from = this.total, wait = () => new Promise((r) => setTimeout(r, 30)), t0 = performance.now();
    while (this.total < from + 6 && performance.now() - t0 < 60000) await wait();
    const dev = (this.stage.renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device;
    if (dev?.queue) for (let i = 0; i < 2; i++) { await dev.queue.onSubmittedWorkDone(); await wait(); }
  }
  total = 0;

  private async open(src: SavedAquarium | { recipe: Recipe; size: TankSize; name: string }) {
    const q = QUALITY[this.quality.value], old = this.aqua; this.tools.stop(); this.tools.select(null); this.aqua = null;
    let next: Aquarium;
    try { next = 'recipe' in src ? await Aquarium.create(this.stage, src.recipe, src.size.dims, src.name, q) : await Aquarium.restore(this.stage, src, q); } catch (e) { this.aqua = old; throw e; }
    old?.dispose();
    next.onEvent = (e) => this.event(e); next.sim.onSkip = (d, t) => this.skipped(d, t); next.sim.onError = (m) => { console.error('simulation:', m); this.toast('The simulation hit an error. Reload to continue from the last save.', 'danger'); };
    // The next frame compiles the shaders, which blocks and reports no progress, so the bar starts first and slows towards the end.
    this.step('Filling the tank', 0.96, 12000); await painted();
    batch(() => { this.aqua = next; this.name.value = next.name; this.substrate.value = next.substrateKind; this.backdrop.value = next.backdrop; this.fish.value = null; this.item.value = null; this.placing.value = null; this.following.value = false; this.history.value = []; this.snap.value = null; });
    this.sampleAt = -1; this.stage.follow = null;
  }

  /** `now` is when the display shows this frame, which is steadier than the moment the code runs. */
  private loop = (now: number) => {
    const dt = Math.min(0.1, Math.max(0, now - this.last) / 1000); this.last = now; const a = this.aqua; if (!a) return;
    const speed = this.paused.value || this.skipping.value !== null ? 0 : this.speed.value;
    a.sim.tick(dt, speed, this.pace.value); a.animate(dt, speed); this.tools.frame(); this.stage.frame(dt); this.mark(); this.stage.render(); if (a.frame) this.total++;
    this.frames++; this.fpsClock += dt; if (this.fpsClock > 1) { this.fps.value = Math.round(this.frames / this.fpsClock); this.keepUp(); this.frames = 0; this.fpsClock = 0; }
    this.uiClock -= dt; if (this.uiClock <= 0) { this.uiClock = 0.25; this.publish(); }
    this.saveClock += dt; if (this.saveClock > 45) { this.saveClock = 0; void this.autosave(); }
  };

  /** Five slow seconds in a row lower the resolution one step. Hidden or loading time does not count. */
  private slow = 0;
  private keepUp() { if (this.loading.value !== null || document.hidden || this.skipping.value !== null) { this.slow = 0; return; } this.slow = this.fps.value < 48 ? this.slow + 1 : 0; if (this.slow >= 5) { this.slow = 0; this.stage.adapt(true); } }

  /** Moves the name tag of the selected animal without going through the UI framework. */
  private v = new THREE.Vector3();
  private mark() {
    const el = this.marker, a = this.aqua, id = this.fish.value; if (!el || !a) return; const b = id === null ? -1 : a.slotOf(id); if (b < 0 || this.observing.value) { el.style.opacity = '0'; return; }
    const f = a.pose ?? a.frame!.fish, len = (SPECIES[f[b + L.F_SP]].adultCm / 10) * f[b + L.F_SIZE]; this.v.set(f[b + L.F_X], f[b + L.F_Y] + Math.max(0.16, len * 0.34), f[b + L.F_Z]).project(this.stage.camera);
    el.style.opacity = this.v.z < 1 ? '1' : '0'; el.style.transform = `translate(${((this.v.x + 1) / 2) * window.innerWidth}px, ${((1 - this.v.y) / 2) * window.innerHeight}px)`;
  }

  // ---- Readings ---------------------------------------------------------------------------

  private publish() {
    const a = this.aqua, f = a?.frame; if (!a || !f) return; const w = f.w, animals: Animal[] = [], plants: PlantInfo[] = [];
    for (let b = 0; b < f.fish.length; b += L.F_STRIDE) { const v = f.fish; if (v[b + L.F_ALIVE] === 0) continue; animals.push({ id: v[b + L.F_ID], sp: v[b + L.F_SP], dead: v[b + L.F_ALIVE] === 2, health: v[b + L.F_HEALTH], stress: v[b + L.F_STRESS], hunger: v[b + L.F_HUNGER], ill: v[b + L.F_ILL], state: v[b + L.F_STATE], cause: v[b + L.F_CAUSE], age: v[b + L.F_AGE], size: v[b + L.F_SIZE], male: v[b + L.F_SEX] === 1 }); }
    for (const i of a.items) if (i.type === 'plant') { const b = i.slot! * L.P_STRIDE, p = f.plants; if (p[b + L.P_ALIVE]) plants.push({ item: i.id, kind: p[b + L.P_KIND], size: p[b + L.P_SIZE], health: p[b + L.P_HEALTH], light: p[b + L.P_LIGHT], limit: p[b + L.P_LIMIT], rate: p[b + L.P_RATE], age: p[b + L.P_AGE] }); }
    const fish = animals.filter((x) => !x.dead && SPECIES[x.sp].kind === 'fish').length;
    this.snap.value = { day: Math.floor(w[L.W_AGE] / 24) + 1, hour: w[L.W_HOUR], w, readings: readings(w, animals), animals, plants, fish, inverts: animals.filter((x) => !x.dead).length - fish, litres: w[L.W_VOL] };
    if (this.fish.value !== null && !animals.some((x) => x.id === this.fish.value)) this.selectFish(null);
    if (this.item.value !== null && !a.item(this.item.value)) this.selectItem(null);
    const t = w[L.W_AGE]; if (this.sampleAt < 0 || t - this.sampleAt >= 0.5 || t < this.sampleAt) { this.sampleAt = t; this.record(t, w); }
  }
  private record(t: number, w: Float64Array) { const v = { temp: w[L.W_TEMP], ph: w[L.W_PH], ammonia: w[L.W_TAN] * TO_ION.ammonia, nitrite: w[L.W_NO2] * TO_ION.nitrite, nitrate: w[L.W_NO3] * TO_ION.nitrate, oxygen: w[L.W_O2] }; this.history.value = [...this.history.value.filter((s) => s.t < t).slice(-335), { t, v }]; }

  facts(): TankFacts {
    const s = this.snap.value, w = s?.w, a = this.aqua, stock: TankFacts['stock'] = new Map(); if (!s || !w || !a) return { litres: 0, temp: 25, ph: 7, gh: 6, ammonia: 0, nitrite: 0, sharpSubstrate: false, stock };
    for (const x of s.animals) { if (x.dead) continue; const e = stock.get(x.sp) ?? { count: 0, min: 9, max: 0 }; e.count++; e.min = Math.min(e.min, x.size); e.max = Math.max(e.max, x.size); stock.set(x.sp, e); }
    return { litres: s.litres, temp: w[L.W_TEMP], ph: w[L.W_PH], gh: w[L.W_GH], ammonia: w[L.W_NH3], nitrite: w[L.W_NO2], sharpSubstrate: ['gravel', 'volcanic', 'coarse'].includes(this.substrate.value), stock };
  }

  // ---- Notices ----------------------------------------------------------------------------

  toast(text: string, tone: Status = 'ok', action?: Toast['action']) { const id = this.toastId++; this.toasts.value = [...this.toasts.value.slice(-2), { id, text, tone, action }]; setTimeout(() => this.dismiss(id), tone === 'ok' ? 4200 : 8000); }
  dismiss(id: number) { this.toasts.value = this.toasts.value.filter((t) => t.id !== id); }
  label(id: number, sp: number) { return this.aqua?.names.get(id) ?? SPECIES[sp].name; }

  private event(e: TankEvent) {
    const s = SPECIES[e.species];
    if (e.kind === L.EV_WATERDONE) { this.toast('Water change finished.'); return; }
    if (e.kind === L.EV_BIRTH && s) { this.group(`b${e.species}`, (n) => this.toast(n > 1 ? `${n} young ${plural(s.name)} were born.` : `A young ${s.name.toLowerCase()} was born.`)); return; }
    if (!s) return; const who = this.aqua?.names.get(e.id) ?? `A ${s.name.toLowerCase()}`, why = CAUSES[e.cause]?.toLowerCase();
    if (e.kind === L.EV_DEATH) this.group(`d${e.species}${e.cause}`, (n) => this.toast(`${n > 1 ? `${n} ${plural(s.name)}` : who} died${why ? `: ${why}` : ''}.${this.aqua?.dead().length ? ' Remove what is left before it fouls the water.' : ''}`, 'danger', this.aqua?.dead().length ? { label: 'Remove', run: () => this.removeDead() } : undefined));
    else if (e.kind === L.EV_EATEN) this.toast(`${who} was eaten.`, 'danger');
    else if (e.kind === L.EV_ILL) this.group(`i${e.species}`, (n) => this.toast(`${n > 1 ? `${n} ${plural(s.name)} are` : `${who} is`} showing signs of illness.`, 'caution'));
  }
  /** Joins events of one sort that arrive together into one message. */
  private group(key: string, show: (n: number) => void) { const g = this.lastDeath.get(key); if (g) { g.n++; return; } const e = { n: 1, t: 0 }; this.lastDeath.set(key, e); setTimeout(() => { this.lastDeath.delete(key); show(e.n); }, 700); }

  // ---- Selection and building --------------------------------------------------------------

  selectFish(id: number | null) { batch(() => { this.fish.value = id; if (id !== null) { this.item.value = null; this.tools.select(null); } else this.follow(false); }); }
  selectItem(id: number | null) { batch(() => { this.item.value = id; this.tools.select(id); if (id !== null && this.fish.value !== null) this.selectFish(null); }); }
  follow(on: boolean) {
    this.following.value = on; if (!on) { this.stage.follow = null; return; } if (this.cinematic.value) this.setCinematic(false); const p = new THREE.Vector3();
    this.stage.follow = () => { const a = this.aqua, id = this.fish.value; if (!a || id === null) return null; const b = a.slotOf(id); if (b < 0) return null; const f = a.pose ?? a.frame!.fish; return p.set(f[b + L.F_X], f[b + L.F_Y], f[b + L.F_Z]); };
    const a = this.aqua, b = a && this.fish.value !== null ? a.slotOf(this.fish.value) : -1; if (a && b >= 0) this.stage.approach(Math.max(4.4, a.dims.d * 0.5 + 2.6));
  }

  place(type: Item['type'], kind: string) { this.selectFish(null); this.selectItem(null); this.placed.value = 0; this.placing.value = { type, kind }; this.tools.start({ type, kind, seed: type === 'hardscape' ? 0 : (Math.random() * 1e4) | 0, turn: Math.random() * 6.28, scale: 1 }); }
  stopPlacing() { this.placing.value = null; this.tools.stop(); }
  editItem(f: (a: Aquarium, i: Item) => void) { const a = this.aqua, i = this.item.value === null ? undefined : a?.item(this.item.value); if (a && i) { f(a, i); this.itemRev.value++; } }
  removeItem() {
    const a = this.aqua, id = this.item.value, i = id === null ? undefined : a?.item(id); if (!a || !i) return; const riders = i.type === 'hardscape' ? a.riders(i.id) : [];
    for (const r of riders) { a.update(r.id, { y: a.restY('plant', r.kind, r.x, r.z, i.id) }); }
    const { id: _id, slot: _slot, ...again } = i; a.remove(i.id); this.selectItem(null); this.toast(`${this.itemName(i)} removed.`, 'ok', { label: 'Undo', run: () => { this.aqua?.add(again); } });
  }
  itemName(i: Item) { return i.type === 'plant' ? PLANTS[plantIndex(i.kind)].name : i.type === 'airstone' ? 'Air stone' : NAMES[i.kind] ?? i.kind; }

  verdict(sp: number, n: number) { return judge(SPECIES[sp], n, this.facts()); }
  addAnimals(sp: number, n: number) { const s = SPECIES[sp], room = 220 - (this.snap.value?.animals.length ?? 0); if (room <= 0) { this.toast('The tank holds as many animals as the model can track.', 'caution'); return; } const k = Math.min(room, n); this.aqua?.addAnimals(s.id, k); this.toast(`${animalCount(k, s.name)} added.`); }
  removeAnimal(id: number) { this.aqua?.removeAnimals([id]); this.selectFish(null); }
  removeDead() { const d = this.aqua?.dead() ?? []; if (d.length) { this.aqua!.removeAnimals(d); this.toast(d.length === 1 ? 'Body removed.' : `${d.length} bodies removed.`); } }
  rename(id: number, name: string) { const a = this.aqua; if (!a) return; if (name.trim()) a.names.set(id, name.trim().slice(0, 32)); else a.names.delete(id); this.itemRev.value++; }

  setSubstrate(k: string) { this.substrate.value = k; this.aqua?.setSubstrate(k as never); }
  setBackdrop(k: string) { this.backdrop.value = k; this.aqua?.setBackdrop(k as never); }
  set(k: number, v: number) { this.aqua?.set([[k, v]]); }
  airstone(on: boolean) { const a = this.aqua; if (!a) return; if (on) { const x = -a.dims.w * 0.32, z = -a.dims.d * 0.3; a.add({ type: 'airstone', kind: 'airstone', seed: 0, x, z, y: a.restY('airstone', '', x, z), turn: 0, scale: 1 }); } else for (const i of a.items.filter((q) => q.type === 'airstone')) a.remove(i.id); }
  feed(kind: FoodKind, portion: number) { this.aqua?.feed(kind, portion); }

  // ---- Time -------------------------------------------------------------------------------

  setSpeed(s: number) { this.speed.value = s; this.paused.value = false; }
  setPace(p: number) { this.pace.value = p; setPref('pace', p); }
  skip(hours: number) { if (this.skipping.value !== null || !this.aqua) return; this.skipTotal = hours; this.skipping.value = 0; this.aqua.sim.send({ t: 'skip', hours }); }
  private skipped(done: number, total: number) { this.skipping.value = done / total; if (done >= total) { this.skipping.value = null; const d = this.skipTotal / 24; this.toast(`${d >= 7 ? `${d / 7} ${d === 7 ? 'week' : 'weeks'}` : `${d} ${d === 1 ? 'day' : 'days'}`} passed. An automatic feeder kept the animals fed.`); } }

  // ---- Camera -----------------------------------------------------------------------------

  setCinematic(on: boolean) { if (on) { this.following.value = false; this.stage.follow = null; } this.cinematic.value = on; this.stage.setMode(on ? 'cinematic' : 'free'); }
  home() { this.setCinematic(false); this.follow(false); this.stage.home(); }
  observe(on: boolean) { if (on) { this.stopPlacing(); this.selectItem(null); this.panel.value = null; } this.observing.value = on; this.tools.enabled = !on; this.setCinematic(on); this.stage.setDepthBlur(on || this.depthBlur.value ? 0.6 : 0); if (on) void document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) void document.exitFullscreen(); }
  fullscreen() { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => this.toast('Full screen is not available here.', 'caution')); }
  setQuality(q: QualityId) { this.quality.value = q; this.autoQuality.value = false; setPref('quality', q); this.slow = 0; this.stage.adapt(false); this.aqua?.setQuality(QUALITY[q]); }
  setDepthBlur(on: boolean) { this.depthBlur.value = on; setPref('blur', on); this.stage.setDepthBlur(on ? 0.6 : 0); }

  // ---- Saving -----------------------------------------------------------------------------

  private info(id: string, d: SavedAquarium): SlotInfo { return { id, name: d.name, savedAt: d.savedAt, litres: Math.round(d.sim.w[L.W_VOL]), animals: this.snap.value ? this.snap.value.fish + this.snap.value.inverts : 0, plants: d.items.filter((i) => i.type === 'plant').length }; }
  private saving = false;
  async autosave() { if (!this.aqua || this.saving || this.loading.value) return; this.saving = true; try { const d = await this.aqua.save(); await saveSlot(this.info('auto', d), d); } catch { /* Storage may be blocked; the keeper was told at start. */ } finally { this.saving = false; } }
  async refreshSlots() { try { this.slots.value = await listSlots(); } catch { this.slots.value = []; } }
  async saveAs() { const a = this.aqua; if (!a) return; try { const d = await a.save(), same = this.slots.value.find((s) => s.id !== 'auto' && s.name === d.name), id = same?.id ?? `t${Date.now()}`; await saveSlot(this.info(id, d), d); await this.refreshSlots(); this.toast(`“${d.name}” saved.`); } catch (e) { console.error(e); this.toast('Saving failed. The browser may be blocking storage or out of space.', 'danger'); } }
  async load(id: string) { try { const d = await loadSlot(id); if (!d) throw new Error('missing'); await this.switchTo(d); this.toast(`“${d.name}” loaded.`); } catch (e) { console.error(e); this.loading.value = null; this.toast('This aquarium could not be loaded.', 'danger'); } }
  async remove(id: string) { await deleteSlot(id); await this.refreshSlots(); }
  async create(recipe: Recipe, size: TankSize, name: string) { this.newTank.value = false; await this.switchTo({ recipe, size, name }); }
  private async switchTo(src: Parameters<Session['open']>[0]) { this.step('Setting up the aquarium', 0, 0); this.panel.value = null; await painted(); this.step('Setting up the aquarium', 0.5); await new Promise((r) => setTimeout(r, 260)); await this.open(src); this.home(); this.stage.home(true); await this.settled(); this.loaded(); }
  setName(n: string) { const v = n.trim().slice(0, 40) || 'My aquarium'; this.name.value = v; if (this.aqua) this.aqua.name = v; }
}

/** Lets the browser draw the interface before heavy work blocks it. Hidden tabs draw nothing, so they do not wait. */
const painted = () => new Promise<void>((r) => { if (document.hidden) r(); else { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); } });

const NAMES: Record<string, string> = { dragon: 'Dragon stone', seiryu: 'Seiryu stone', lava: 'Lava rock', slate: 'Slate', river: 'River stones', cave: 'Rock cave', ceramic: 'Ceramic pipe', driftwood: 'Driftwood', spider: 'Spider wood', branch: 'Branch', roots: 'Root arch' };
export const waterHeight = (a: Aquarium) => waterline(a.dims);

function readings(w: Float64Array, animals: Animal[]): Reading[] {
  const kinds = [...new Set(animals.filter((a) => !a.dead).map((a) => a.sp))].map((i) => SPECIES[i]);
  const fit = (v: number, pick: (s: (typeof SPECIES)[number]) => [number, number], soft: number, unit: string): [Status, string] => {
    let worst = 0, who = ''; for (const s of kinds) { const [a, b] = pick(s), o = (v < a ? a - v : v > b ? v - b : 0) / soft; if (o > worst) { worst = o; who = `${s.name} needs ${a}–${b}${unit}`; } }
    return worst > 1 ? ['danger', who] : worst > 0.12 ? ['caution', who] : ['ok', kinds.length ? 'Suits everyone in the tank' : 'No animals yet'];
  };
  const level = (v: number, caution: number, danger: number, notes: [string, string, string]): [Status, string] => (v >= danger ? ['danger', notes[2]] : v >= caution ? ['caution', notes[1]] : ['ok', notes[0]]);
  const [ts, tn] = fit(w[L.W_TEMP], (s) => s.temp, 3, ' °C'), [ps, pn] = fit(w[L.W_PH], (s) => s.ph, 0.8, ''), [gs, gn] = fit(w[L.W_GH], (s) => s.gh, 6, ' dGH');
  const nh = w[L.W_TAN] * TO_ION.ammonia, n2 = w[L.W_NO2] * TO_ION.nitrite, n3 = w[L.W_NO3] * TO_ION.nitrate, ox = w[L.W_O2];
  const [as, an] = level(Math.max(nh / 0.25, w[L.W_NH3] / 0.02), 1, 2.5, ['Bacteria keep up with waste', 'Building up. Feed less and change water', 'Toxic. Change water now']);
  const [is, inn] = level(n2, 0.25, 1, ['Bacteria keep up with waste', 'The filter is still maturing', 'Toxic. Change water now']);
  const [ns, nn] = level(n3, 40, 80, ['Within a normal range', 'High. A water change is due', 'Very high. Change water']);
  const [os, on]: [Status, string] = ox < 4 ? ['danger', 'Animals are short of oxygen. Add air'] : ox < 5.8 ? ['caution', 'Low. More flow or an air stone helps'] : ['ok', `${Math.round((ox / w[L.W_O2SAT]) * 100)} % saturated`];
  const r = (id: string, label: string, raw: number, digits: number, unit: string, status: Status, note: string): Reading => ({ id, label, value: raw.toFixed(digits), unit, status, note, raw });
  return [r('temp', 'Temperature', w[L.W_TEMP], 1, '°C', ts, tn), r('ph', 'pH', w[L.W_PH], 1, '', ps, pn), r('ammonia', 'Ammonia', nh, 2, 'mg/L', as, an), r('nitrite', 'Nitrite', n2, 2, 'mg/L', is, inn), r('nitrate', 'Nitrate', n3, 0, 'mg/L', ns, nn), r('oxygen', 'Oxygen', ox, 1, 'mg/L', os, on), r('gh', 'Hardness', w[L.W_GH], 1, 'dGH', gs, gn), r('kh', 'Carbonates', w[L.W_KH], 1, 'dKH', w[L.W_KH] < 1 ? 'caution' : 'ok', w[L.W_KH] < 1 ? 'Too low to hold the pH steady' : 'Holds the pH steady'), r('co2', 'CO₂', w[L.W_CO2], 0, 'mg/L', w[L.W_CO2] > 45 ? 'danger' : w[L.W_CO2] > 32 ? 'caution' : 'ok', w[L.W_CO2] > 32 ? 'Too much for animals. Lower the dose' : w[L.W_CO2] < 6 ? 'Demanding plants would like more' : 'Comfortable for plants and animals'), r('po4', 'Phosphate', w[L.W_PO4] * 3.07, 2, 'mg/L', w[L.W_PO4] * 3.07 > 3 ? 'caution' : 'ok', w[L.W_PO4] * 3.07 > 3 ? 'High. Feeds algae' : w[L.W_PO4] < 0.03 ? 'Plants may run short' : 'Enough for plants'), r('fe', 'Trace nutrients', w[L.W_FE], 2, 'mg/L', 'ok', w[L.W_FE] < 0.03 ? 'Plants may run short' : 'Enough for plants')];
}
