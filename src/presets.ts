import * as L from './sim/layout';
import { CAP, type SimState } from './sim/protocol';
import { SPECIES } from './data/species';
import { waterline, type BackdropId, type Item, type SubstrateId, type TankDims } from './render/types';

export interface SavedAquarium {
  version: 1;
  name: string;
  savedAt: number;
  dims: TankDims;
  substrate: SubstrateId;
  backdrop: BackdropId;
  items: Item[];
  nextItem: number;
  names: [number, string][];
  sim: SimState;
}

export interface TankSize { id: string; label: string; note: string; dims: TankDims }
export const TANK_SIZES: TankSize[] = [
  { id: 'nano', label: '60 × 36 × 34 cm', note: '73 L, a compact nano tank', dims: { w: 6, h: 3.6, d: 3.4 } },
  { id: 'medium', label: '100 × 50 × 45 cm', note: '225 L, room for a community', dims: { w: 10, h: 5, d: 4.5 } },
  { id: 'large', label: '150 × 60 × 55 cm', note: '495 L, tall and wide', dims: { w: 15, h: 6, d: 5.5 } },
];

export interface Recipe {
  id: string; name: string; note: string; size: string; substrate: SubstrateId; backdrop: BackdropId;
  water: { temp: number; kh: number; gh: number; no3: number; light: number; co2: number };
  /** Mature filter bacteria from day one. */
  cycled: boolean;
  fish: [string, number][];
  /** Residents for tanks too small for the usual ones. */
  small?: [string, number][];
  /** type, kind, x, z, turn, scale, seed; positions are shares of the half width and depth. */
  items: [Item['type'], string, number, number, number, number, number][];
}

export const RECIPES: Recipe[] = [
  {
    id: 'community', name: 'Forest stream', note: 'A planted community of soft-water fish, already mature', size: 'medium', substrate: 'sand', backdrop: 'mist', cycled: true,
    water: { temp: 25.5, kh: 3.2, gh: 6, no3: 2.6, light: 0.75, co2: 0.42 },
    fish: [['cardinal', 16], ['harlequin', 9], ['cory', 6], ['oto', 5], ['gourami', 1], ['amano', 5]], small: [['neon', 8], ['cherryshrimp', 6], ['amano', 3]],
    items: [
      ['hardscape', 'driftwood', -0.2, -0.22, 0.32, 1.02, 1], ['hardscape', 'spider', -0.44, -0.3, 1.2, 0.86, 2],
      ['hardscape', 'dragon', -0.62, 0.02, 0.5, 1.12, 0], ['hardscape', 'dragon', -0.36, 0.3, 2.4, 0.62, 1], ['hardscape', 'dragon', 0.52, -0.12, 1.1, 0.88, 2], ['hardscape', 'dragon', 0.7, 0.2, 3.6, 0.5, 3], ['hardscape', 'river', 0.16, 0.36, 0.4, 0.62, 1],
      ['plant', 'vallisneria', -0.86, -0.72, 0, 1, 3], ['plant', 'vallisneria', -0.7, -0.82, 1, 1, 4], ['plant', 'vallisneria', -0.93, -0.38, 2, 0.95, 5],
      ['plant', 'wisteria', 0.84, -0.74, 0.4, 1, 6], ['plant', 'wisteria', 0.66, -0.82, 1.7, 0.95, 7], ['plant', 'wisteria', 0.93, -0.42, 2.7, 0.85, 8],
      ['plant', 'sword', 0.34, -0.6, 0.7, 0.95, 9], ['plant', 'crypt', 0.33, -0.02, 0, 1, 10], ['plant', 'crypt', 0.8, -0.04, 1, 0.95, 11], ['plant', 'crypt', -0.84, 0.3, 2, 0.9, 12], ['plant', 'crypt', 0.52, 0.34, 2.2, 0.75, 13],
      ['plant', 'anubias', -0.3, -0.04, 0.3, 0.9, 14], ['plant', 'anubias', -0.58, 0.1, 1.9, 0.85, 15], ['plant', 'fern', -0.05, -0.22, 0.6, 0.85, 16], ['plant', 'fern', -0.5, -0.32, 2.6, 0.9, 17],
      ['plant', 'moss', -0.2, -0.16, 0.2, 0.75, 18], ['plant', 'moss', 0.52, -0.1, 1.2, 0.7, 19],
      ['plant', 'hairgrass', -0.1, 0.55, 0, 0.85, 20], ['plant', 'hairgrass', -0.56, 0.68, 1, 0.8, 21], ['plant', 'montecarlo', 0.78, 0.62, 0.3, 0.75, 22],
      ['plant', 'frogbit', -0.7, -0.1, 0, 0.7, 23],
    ],
  },
  {
    id: 'stones', name: 'Mountain valley', note: 'Seiryu stone and a lawn, with open water above', size: 'medium', substrate: 'soil', backdrop: 'daylight', cycled: true,
    water: { temp: 23.5, kh: 4, gh: 8, no3: 2.4, light: 0.88, co2: 0.62 },
    fish: [['danio', 12], ['cherrybarb', 7], ['cherryshrimp', 10], ['nerite', 2]], small: [['neon', 8], ['cherryshrimp', 10], ['nerite', 1]],
    items: [
      ['hardscape', 'seiryu', -0.4, -0.22, 0.3, 1.75, 0], ['hardscape', 'seiryu', -0.1, -0.08, 1.8, 1.05, 1], ['hardscape', 'seiryu', -0.68, 0.06, 2.6, 0.95, 2], ['hardscape', 'seiryu', 0.5, -0.24, 0.9, 1.3, 3], ['hardscape', 'seiryu', 0.72, 0.05, 4, 0.7, 0], ['hardscape', 'seiryu', 0.12, 0.32, 5, 0.42, 2], ['hardscape', 'seiryu', -0.42, 0.42, 1, 0.46, 1],
      ['plant', 'hairgrass', -0.75, 0.5, 0, 1, 1], ['plant', 'hairgrass', -0.3, 0.68, 1, 1, 2], ['plant', 'hairgrass', 0.2, 0.62, 2, 1, 3], ['plant', 'hairgrass', 0.68, 0.55, 3, 1, 4], ['plant', 'montecarlo', 0.26, 0.05, 0, 0.95, 5], ['plant', 'montecarlo', 0.88, -0.1, 0, 0.8, 6], ['plant', 'hairgrass', 0.12, -0.66, 0, 1, 7], ['plant', 'hairgrass', 0.8, -0.66, 0, 1, 8], ['plant', 'hairgrass', -0.8, -0.62, 0, 1, 9],
      ['plant', 'hairgrass', -0.52, 0.72, 0.6, 0.95, 10], ['plant', 'hairgrass', -0.06, 0.72, 1.6, 0.95, 11], ['plant', 'hairgrass', 0.44, 0.74, 2.6, 0.95, 12], ['plant', 'hairgrass', 0.88, 0.66, 3.4, 0.9, 13], ['plant', 'hairgrass', -0.92, 0.12, 4, 0.95, 14], ['plant', 'hairgrass', -0.4, -0.76, 4.6, 1, 15], ['plant', 'hairgrass', 0.46, -0.76, 5.2, 1, 16], ['plant', 'montecarlo', -0.12, 0.3, 1, 0.85, 17], ['plant', 'montecarlo', 0.5, 0.26, 2, 0.85, 18],
    ],
  },
  { id: 'empty', name: 'Empty tank', note: 'Glass, water and sand. The filter still has to mature', size: 'medium', substrate: 'sand', backdrop: 'mist', cycled: false, water: { temp: 25, kh: 4, gh: 7, no3: 0.8, light: 0.75, co2: 0 }, fish: [], items: [] },
];

export const litresOf = (d: TankDims) => d.w * waterline(d) * d.d * 0.92;

/** Who moves in with a recipe: another group in a small tank, larger shoals in a big one. */
export function residents(r: Recipe, d: TankDims): [string, number][] {
  const litres = litresOf(d); if (litres < 120 && r.small) return r.small;
  const more = Math.min(1.5, Math.max(1, litres / 195));
  return r.fish.map(([id, n]) => [id, n > 1 ? Math.round(n * more) : n]);
}

export function freshSim(dims: TankDims, r: Recipe): SimState {
  const w = new Float64Array(L.W_STRIDE), litres = litresOf(dims), x = r.water;
  const set: [number, number][] = [
    [L.W_VOL, litres], [L.W_TEMP, x.temp], [L.W_TSET, x.temp], [L.W_TROOM, 21], [L.W_O2, 7.6], [L.W_CO2, x.co2 ? 11 : 3], [L.W_KH, x.kh], [L.W_GH, x.gh], [L.W_NO3, x.no3], [L.W_PO4, r.cycled ? 0.5 : 0.05], [L.W_FE, r.cycled ? 0.14 : 0.02],
    [L.W_LIGHT, x.light], [L.W_LIGHTNOW, x.light], [L.W_HOUR, 11], [L.W_DAWN, 9], [L.W_DUSK, 20], [L.W_AUTOLIGHT, 1], [L.W_FILTER, 0.6], [L.W_CO2INJ, x.co2], [L.W_AOB, r.cycled ? litres * 0.008 : 0.01], [L.W_NOB, r.cycled ? litres * 0.008 : 0.008], [L.W_DETRITUS, r.cycled ? litres * 0.08 : 0],
    [L.W_LEVEL, 1], [L.W_WCTEMP, x.temp], [L.W_WCKH, x.kh], [L.W_WCGH, x.gh], [L.W_WCNO3, 0.8], [L.W_TX, dims.w / 2], [L.W_TY, waterline(dims)], [L.W_TZ, dims.d / 2], [L.W_FLOWX, dims.w / 2 - 1.2], [L.W_RNG, (Math.random() * 4e9) >>> 0], [L.W_NEXTID, 1], [L.W_AUTOFEED, r.cycled ? 1 : 0], [L.W_SOIL, r.substrate === 'soil' ? 1 : 0], [L.W_SOILN, r.substrate === 'soil' ? 1 : 0], [L.W_ALGSURF, r.cycled ? 0.06 : 0],
  ];
  for (const [k, v] of set) w[k] = v;
  return { w, fish: new Float64Array(CAP.fish * L.F_STRIDE), plants: new Float64Array(CAP.plants * L.P_STRIDE), food: new Float64Array(CAP.food * L.FD_STRIDE), sch: new Float64Array(SPECIES.length * 8) };
}
