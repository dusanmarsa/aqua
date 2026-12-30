export const CAP = { fish: 220, plants: 96, food: 420, hides: 48, grid: 64 * 40 * 40, hmap: 2 * 96 * 64 } as const;

/** Swimming never runs faster than this, however fast the ecosystem clock runs. */
export const MOTION_CAP = 3;

export interface SimState {
  w: Float64Array;
  fish: Float64Array;
  plants: Float64Array;
  food: Float64Array;
  sch: Float64Array;
}

export interface Terrain {
  /** Distance to the nearest hardscape surface, dm. */
  grid: Float32Array;
  dims: [number, number, number];
  cell: number;
  /** Standing height with hardscape, then the bare substrate. */
  hmap: Float32Array;
  hdims: [number, number];
  /** x, y, z, quality */
  hides: Float64Array;
}

export type ToWorker =
  | { t: 'init'; wasm: ArrayBuffer; sp: Float64Array; ps: Float64Array; state: SimState }
  | { t: 'frame'; dt: number; speed: number; pace: number; recycle?: ArrayBuffer }
  | { t: 'terrain'; terrain: Terrain }
  | { t: 'set'; pairs: [number, number][] }
  | { t: 'add'; pairs: [number, number][] }
  | { t: 'spawn'; sp: number; x: number; y: number; z: number; size: number; sex?: number }
  | { t: 'removeFish'; ids: number[] }
  | { t: 'food'; items: { kind: number; x: number; y: number; z: number; mass: number; soak: number }[] }
  | { t: 'netFood' }
  | { t: 'plant'; slot: number; values: [number, number][]; clear?: boolean }
  | { t: 'skip'; hours: number }
  | { t: 'snapshot'; id: number };

export interface FrameMsg { t: 'frame'; w: Float64Array; fish: Float64Array; food: Float64Array; plants: Float64Array; events: Float64Array; ms: number }
export type FromWorker =
  | { t: 'ready' }
  | FrameMsg
  | { t: 'skip'; done: number; total: number }
  | { t: 'snapshot'; id: number; state: SimState }
  | { t: 'error'; message: string };
