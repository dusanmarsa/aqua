import * as L from '../sim/layout';

export interface PlantSpecies {
  id: string;
  name: string;
  scientific: string;
  light: 'Low' | 'Medium' | 'High';
  pace: 'Slow' | 'Moderate' | 'Fast';
  notes: string;
  /** Grows attached to rock or wood instead of in the substrate. */
  epiphyte?: boolean;
  floating?: boolean;
  /** Mature height and radius, dm. */
  height: number;
  radius: number;
  /** Largest relative growth per day. */
  growth: number;
  massG: number;
  /** Light half saturation (0..1 of the lamp) and CO2 half saturation (mg/L). */
  ik: number;
  kc: number;
  /** Share of nutrients taken up by roots. */
  root: number;
  startSize: number;
}

export const PLANTS: PlantSpecies[] = [
  { id: 'moss', name: 'Java moss', scientific: 'Taxiphyllum barbieri', light: 'Low', pace: 'Slow', notes: 'Clings to rock and wood. Shelter for fry and shrimp.', epiphyte: true, height: 0.45, radius: 0.75, growth: 0.022, massG: 1.2, ik: 0.08, kc: 0.8, root: 0, startSize: 0.7 },
  { id: 'anubias', name: 'Anubias', scientific: 'Anubias barteri var. nana', light: 'Low', pace: 'Slow', notes: 'Thick, dark leaves. Keep the rhizome above the substrate.', epiphyte: true, height: 0.95, radius: 0.7, growth: 0.008, massG: 3, ik: 0.06, kc: 0.6, root: 0.1, startSize: 0.75 },
  { id: 'fern', name: 'Java fern', scientific: 'Leptochilus pteropus', light: 'Low', pace: 'Slow', notes: 'Hardy epiphyte. New plantlets grow on old leaves.', epiphyte: true, height: 2.1, radius: 0.9, growth: 0.012, massG: 3.4, ik: 0.08, kc: 0.7, root: 0, startSize: 0.7 },
  { id: 'sword', name: 'Amazon sword', scientific: 'Echinodorus grisebachii', light: 'Medium', pace: 'Moderate', notes: 'A heavy root feeder that shades what grows beneath it.', height: 3.2, radius: 1.7, growth: 0.03, massG: 6, ik: 0.18, kc: 1.4, root: 0.8, startSize: 0.62 },
  { id: 'vallisneria', name: 'Vallisneria', scientific: 'Vallisneria spiralis', light: 'Medium', pace: 'Fast', notes: 'Ribbon leaves reach the surface and trail in the current.', height: 4.6, radius: 0.6, growth: 0.045, massG: 3.4, ik: 0.16, kc: 0.8, root: 0.6, startSize: 0.62 },
  { id: 'crypt', name: 'Cryptocoryne', scientific: 'Cryptocoryne wendtii', light: 'Low', pace: 'Slow', notes: 'Bronze, ruffled leaves. May shed them after sudden changes.', height: 1.3, radius: 0.9, growth: 0.014, massG: 2.6, ik: 0.1, kc: 1, root: 0.8, startSize: 0.72 },
  { id: 'montecarlo', name: 'Monte Carlo', scientific: 'Micranthemum tweediei', light: 'High', pace: 'Moderate', notes: 'A bright carpet that needs strong light and CO2.', height: 0.28, radius: 1.5, growth: 0.034, massG: 1.6, ik: 0.34, kc: 4, root: 0.5, startSize: 0.62 },
  { id: 'hairgrass', name: 'Dwarf hairgrass', scientific: 'Eleocharis acicularis', light: 'High', pace: 'Moderate', notes: 'A lawn of fine blades that spreads by runners.', height: 0.62, radius: 1.35, growth: 0.032, massG: 1.6, ik: 0.3, kc: 3.2, root: 0.6, startSize: 0.62 },
  { id: 'wisteria', name: 'Water wisteria', scientific: 'Hygrophila difformis', light: 'Medium', pace: 'Fast', notes: 'Fast stem plant with lacy leaves. Strips nitrate from the water.', height: 3.6, radius: 0.85, growth: 0.075, massG: 4, ik: 0.2, kc: 1.8, root: 0.3, startSize: 0.58 },
  { id: 'frogbit', name: 'Amazon frogbit', scientific: 'Limnobium laevigatum', light: 'Medium', pace: 'Fast', notes: 'Floats, shades the tank and trails feathery roots.', floating: true, height: 0.9, radius: 0.75, growth: 0.085, massG: 1.8, ik: 0.2, kc: 0.1, root: 0, startSize: 0.7 },
];

export const plantIndex = (id: string) => PLANTS.findIndex((p) => p.id === id);

export function plantTable(): Float64Array {
  const t = new Float64Array(PLANTS.length * L.PS_STRIDE);
  PLANTS.forEach((p, i) => {
    const b = i * L.PS_STRIDE;
    t[b + L.PS_GROWTH] = p.growth; t[b + L.PS_MASS] = p.massG;
    t[b + L.PS_HEIGHT] = p.height; t[b + L.PS_RADIUS] = p.radius;
    t[b + L.PS_IK] = p.ik; t[b + L.PS_KC] = p.kc;
    t[b + L.PS_ROOT] = p.root; t[b + L.PS_FLOAT] = p.floating ? 1 : 0;
  });
  return t;
}
