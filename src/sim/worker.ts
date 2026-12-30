// Runs the Blood simulation core. The worker owns the module's memory; the page only sees copies.
import * as L from './layout';
import { CAP, MOTION_CAP, type FromWorker, type ToWorker } from './protocol';

interface Exports {
  memory: WebAssembly.Memory;
  blood_alloc(len: number, align: number): number;
  aq_step(...a: number[]): void;
  aq_eco(...a: number[]): void;
  aq_spawn(...a: number[]): number;
  aq_refresh(p: number, n: number): void;
}

class Table {
  constructor(private x: Exports, readonly ptr: number, readonly len: number, private f32 = false) {}
  get view(): Float64Array | Float32Array {
    return this.f32 ? new Float32Array(this.x.memory.buffer, this.ptr, this.len) : new Float64Array(this.x.memory.buffer, this.ptr, this.len);
  }
  get args(): [number, number] { return [this.ptr, this.len]; }
}

let x: Exports;
let w: Table, fish: Table, plants: Table, food: Table, sch: Table, ev: Table, sp: Table, ps: Table, grid: Table, hmap: Table, hides: Table;
let ecoDebt = 0;
let skipping = false;

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
const alloc = (n: number, f32 = false) => new Table(x, x.blood_alloc(n * (f32 ? 4 : 8), 16) >>> 0, n, f32);

function init(m: Extract<ToWorker, { t: 'init' }>) {
  const mod = new WebAssembly.Module(m.wasm);
  x = new WebAssembly.Instance(mod, {}).exports as unknown as Exports;
  w = alloc(L.W_STRIDE); fish = alloc(CAP.fish * L.F_STRIDE); plants = alloc(CAP.plants * L.P_STRIDE);
  food = alloc(CAP.food * L.FD_STRIDE); sch = alloc((m.sp.length / L.SP_STRIDE) * 8); ev = alloc(L.EV_MAX * L.EV_STRIDE);
  sp = alloc(m.sp.length); ps = alloc(m.ps.length);
  grid = alloc(CAP.grid, true); hmap = alloc(CAP.hmap, true); hides = alloc(CAP.hides * 4);
  sp.view.set(m.sp); ps.view.set(m.ps); grid.view.fill(9); hmap.view.fill(0.4); hides.view.fill(0); ev.view.fill(0);
  const s = m.state;
  for (const [t, v] of [[w, s.w], [fish, s.fish], [plants, s.plants], [food, s.food], [sch, s.sch]] as const) { t.view.fill(0); t.view.set(v.subarray(0, t.len)); }
  x.aq_refresh(...w.args);
  post({ t: 'ready' });
}

function eco(hours: number, skip: boolean) {
  x.aq_eco(...w.args, ...fish.args, ...plants.args, ...food.args, ...ev.args, ...sp.args, ...ps.args, hours, skip ? 1 : 0);
}

function takeEvents(): Float64Array {
  const v = w.view;
  const e = ev.view.slice(0, v[L.W_EVN] * L.EV_STRIDE) as Float64Array;
  v[L.W_EVN] = 0;
  return e;
}

function frame(dt: number, speed: number, pace: number) {
  const t0 = performance.now();
  if (speed > 0 && !skipping) {
    x.aq_step(...w.args, ...fish.args, ...food.args, ...sch.args, ...ev.args, ...sp.args, ...grid.args, ...hmap.args, ...hides.args, dt * Math.min(speed, MOTION_CAP));
    ecoDebt += (dt * speed * pace) / 3600;
    if (ecoDebt > 0.00005) { eco(ecoDebt, false); ecoDebt = 0; }
  } else {
    // Lamp and settings still respond while paused.
    x.aq_refresh(...w.args);
  }
  sendFrame(performance.now() - t0);
}

function sendFrame(ms: number) {
  const events = takeEvents();
  const m = { t: 'frame' as const, w: w.view.slice() as Float64Array, fish: fish.view.slice() as Float64Array, food: food.view.slice() as Float64Array, plants: plants.view.slice() as Float64Array, events, ms };
  post(m, [m.w.buffer, m.fish.buffer, m.food.buffer, m.plants.buffer, events.buffer]);
}

function freeSlot(t: Table, stride: number, at: number): number {
  const v = t.view;
  for (let b = 0; b < v.length; b += stride) if (v[b + at] === 0) return b;
  return -1;
}

function skip(total: number) {
  skipping = true;
  let done = 0;
  const chunk = () => {
    const until = performance.now() + 40;
    while (done < total && performance.now() < until) { const h = Math.min(2, total - done); eco(h, true); done += h; }
    post({ t: 'skip', done, total });
    if (done < total) setTimeout(chunk, 0);
    else skipping = false;
  };
  chunk();
}

function handle(m: ToWorker) {
  switch (m.t) {
    case 'init': return init(m);
    case 'frame': return frame(m.dt, m.speed, m.pace);
    case 'terrain': {
      const { dims, hdims, cell } = m.terrain;
      grid.view.set(m.terrain.grid); hmap.view.set(m.terrain.hmap); hides.view.fill(0); hides.view.set(m.terrain.hides.subarray(0, hides.len));
      const v = w.view;
      [v[L.W_GNX], v[L.W_GNY], v[L.W_GNZ]] = dims; v[L.W_GCELL] = cell;
      [v[L.W_HNX], v[L.W_HNZ]] = hdims; v[L.W_NHIDE] = Math.min(CAP.hides, m.terrain.hides.length / 4);
      return;
    }
    case 'set': { const v = w.view; for (const [k, n] of m.pairs) v[k] = n; x.aq_refresh(...w.args); return; }
    case 'add': { const v = w.view; for (const [k, n] of m.pairs) v[k] = Math.max(0, v[k] + n); x.aq_refresh(...w.args); return; }
    case 'spawn': {
      const slot = x.aq_spawn(...w.args, ...fish.args, ...sp.args, m.sp, m.x, m.y, m.z, m.size);
      if (slot < CAP.fish && m.sex !== undefined) fish.view[slot * L.F_STRIDE + L.F_SEX] = m.sex;
      return;
    }
    case 'removeFish': {
      const v = fish.view;
      for (let b = 0; b < v.length; b += L.F_STRIDE) if (v[b + L.F_ALIVE] !== 0 && m.ids.includes(v[b + L.F_ID])) v[b + L.F_ALIVE] = 0;
      return;
    }
    case 'food':
      for (const f of m.items) {
        const b = freeSlot(food, L.FD_STRIDE, L.FD_KIND);
        if (b < 0) break;
        const v = food.view;
        v.fill(0, b, b + L.FD_STRIDE);
        v[b + L.FD_KIND] = f.kind; v[b + L.FD_X] = f.x; v[b + L.FD_Y] = f.y; v[b + L.FD_Z] = f.z;
        v[b + L.FD_MASS] = v[b + L.FD_MASS0] = f.mass; v[b + L.FD_SOAK] = f.soak; v[b + L.FD_SEED] = Math.random();
      }
      return;
    case 'netFood': { const v = food.view; for (let b = 0; b < v.length; b += L.FD_STRIDE) if (v[b + L.FD_KIND] !== 5) v[b + L.FD_KIND] = 0; return; }
    case 'plant': {
      const v = plants.view, b = m.slot * L.P_STRIDE;
      if (m.clear) v.fill(0, b, b + L.P_STRIDE);
      for (const [k, n] of m.values) v[b + k] = n;
      return;
    }
    case 'skip': return skip(m.hours);
    case 'snapshot':
      return post({ t: 'snapshot', id: m.id, state: { w: w.view.slice() as Float64Array, fish: fish.view.slice() as Float64Array, plants: plants.view.slice() as Float64Array, food: food.view.slice() as Float64Array, sch: sch.view.slice() as Float64Array } });
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  try { handle(e.data); } catch (err) { post({ t: 'error', message: err instanceof Error ? err.message : String(err) }); }
};
