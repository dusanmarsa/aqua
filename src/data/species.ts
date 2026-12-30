// Species database. Care ranges are conservative hobby and FishBase style figures for captive
// animals; behaviour numbers are tuned to match how each species is usually described.

export type SwimMode = 'swimmer' | 'hoverer' | 'bottom' | 'grazer' | 'shrimp' | 'snail';
const MODES: SwimMode[] = ['swimmer', 'hoverer', 'bottom', 'grazer', 'shrimp', 'snail'];

export interface Species {
  id: string;
  name: string;
  scientific: string;
  kind: 'fish' | 'shrimp' | 'snail';
  /** Adult length in centimetres. */
  adultCm: number;
  massG: number;
  temp: [number, number];
  ph: [number, number];
  gh: [number, number];
  /** Smallest sensible tank in litres for a proper group of adults. */
  minLitres: number;
  group: number;
  groupNote: string;
  diet: string;
  temperament: string;
  habitat: string;
  /** Upper and lower edge of the preferred band, as a share of the water column. */
  band: [number, number];
  lifeYears: number;
  notes: string;
  sim: {
    mode: SwimMode;
    /** dm/s */ cruise: number;
    /** dm/s */ burst: number;
    turn: number;
    school: number;
    space: number;
    /** Territory radius, dm. */ territory: number;
    aggression: number;
    /** Aggression between males of the species. */ rivalry: number;
    nocturnal: boolean;
    o2Min: number;
    sensitivity: number;
    /** flake, pellet, wafer, frozen, live, algae */
    appetite: [number, number, number, number, number, number];
    /** Longest animal it can swallow, cm. */ gapeCm: number;
    breeds: 0 | 1 | 2;
    airBreather: boolean;
    /** How strongly it alternates bursts and glides. */ intermittent: number;
    /** Size when introduced, relative to an adult. */ introSize: number;
  };
}

export const SPECIES: Species[] = [
  {
    id: 'neon', name: 'Neon tetra', scientific: 'Paracheirodon innesi', kind: 'fish', adultCm: 3.5, massG: 0.35,
    temp: [21, 26], ph: [5.0, 7.5], gh: [1, 10], minLitres: 60, group: 8, groupNote: 'Shoal of 8 or more',
    diet: 'Omnivore: small flakes, frozen and live foods', temperament: 'Peaceful, timid when alone',
    habitat: 'Shaded blackwater streams of the western Amazon', band: [0.28, 0.66], lifeYears: 5,
    notes: 'Its blue stripe is structural colour and dims at night.',
    sim: { mode: 'swimmer', cruise: 0.62, burst: 4.2, turn: 5.2, school: 0.82, space: 1.9, territory: 0, aggression: 0, rivalry: 0.02, nocturnal: false, o2Min: 5, sensitivity: 1.25, appetite: [1, 0.55, 0.05, 1, 1, 0], gapeCm: 0.5, breeds: 0, airBreather: false, intermittent: 0.85, introSize: 0.9 },
  },
  {
    id: 'cardinal', name: 'Cardinal tetra', scientific: 'Paracheirodon axelrodi', kind: 'fish', adultCm: 4.5, massG: 0.6,
    temp: [23, 29], ph: [4.5, 7.0], gh: [1, 8], minLitres: 80, group: 8, groupNote: 'Shoal of 8 or more',
    diet: 'Omnivore: small flakes, frozen and live foods', temperament: 'Peaceful shoaler',
    habitat: 'Soft, acidic forest streams of the Orinoco and Rio Negro', band: [0.32, 0.7], lifeYears: 5,
    notes: 'Red runs the full length of the body, unlike the neon tetra.',
    sim: { mode: 'swimmer', cruise: 0.68, burst: 4.6, turn: 5, school: 0.88, space: 1.8, territory: 0, aggression: 0, rivalry: 0.02, nocturnal: false, o2Min: 5, sensitivity: 1.3, appetite: [1, 0.6, 0.05, 1, 1, 0], gapeCm: 0.6, breeds: 0, airBreather: false, intermittent: 0.8, introSize: 0.9 },
  },
  {
    id: 'guppy', name: 'Guppy', scientific: 'Poecilia reticulata', kind: 'fish', adultCm: 4.5, massG: 0.7,
    temp: [20, 28], ph: [6.8, 8.4], gh: [8, 25], minLitres: 50, group: 4, groupNote: 'Small group; two or three females per male',
    diet: 'Omnivore with a taste for algae', temperament: 'Peaceful, males court constantly',
    habitat: 'Warm streams and pools of northern South America', band: [0.5, 0.95], lifeYears: 2,
    notes: 'A livebearer. Healthy females produce fry about every four weeks.',
    sim: { mode: 'swimmer', cruise: 0.55, burst: 3.2, turn: 5.5, school: 0.3, space: 1.4, territory: 0, aggression: 0, rivalry: 0.06, nocturnal: false, o2Min: 4.5, sensitivity: 0.9, appetite: [1, 0.6, 0.2, 1, 1, 0.3], gapeCm: 0.7, breeds: 1, airBreather: false, intermittent: 0.35, introSize: 0.9 },
  },
  {
    id: 'betta', name: 'Betta', scientific: 'Betta splendens', kind: 'fish', adultCm: 6.5, massG: 2.4,
    temp: [24, 30], ph: [6.0, 7.6], gh: [1, 15], minLitres: 30, group: 1, groupNote: 'One male per tank',
    diet: 'Carnivore: insect-based pellets, frozen and live foods', temperament: 'Males fight each other and may attack long-finned fish',
    habitat: 'Still, plant-choked shallows and paddies of central Thailand', band: [0.5, 0.96], lifeYears: 3.5,
    notes: 'Breathes air at the surface with its labyrinth organ.',
    sim: { mode: 'hoverer', cruise: 0.34, burst: 3, turn: 3.6, school: 0, space: 3, territory: 2.6, aggression: 0.12, rivalry: 1, nocturnal: false, o2Min: 2.5, sensitivity: 0.8, appetite: [0.5, 1, 0.05, 1, 1, 0], gapeCm: 1.4, breeds: 0, airBreather: true, intermittent: 0.6, introSize: 0.95 },
  },
  {
    id: 'angelfish', name: 'Angelfish', scientific: 'Pterophyllum scalare', kind: 'fish', adultCm: 13, massG: 26,
    temp: [24, 30], ph: [6.0, 7.5], gh: [1, 12], minLitres: 200, group: 1, groupNote: 'Alone, as a pair, or a group of five or more',
    diet: 'Omnivore leaning carnivore; adults eat small fish', temperament: 'Calm but territorial, especially pairs',
    habitat: 'Slow, wooded flood plains of the Amazon basin', band: [0.35, 0.78], lifeYears: 10,
    notes: 'An adult can swallow a neon tetra. Needs a tall tank.',
    sim: { mode: 'hoverer', cruise: 0.42, burst: 4, turn: 2.1, school: 0.12, space: 1.5, territory: 3, aggression: 0.12, rivalry: 0.3, nocturnal: false, o2Min: 4.8, sensitivity: 1.05, appetite: [0.8, 1, 0.2, 1, 1, 0], gapeCm: 3.6, breeds: 0, airBreather: false, intermittent: 0.5, introSize: 0.62 },
  },
  {
    id: 'danio', name: 'Zebra danio', scientific: 'Danio rerio', kind: 'fish', adultCm: 4.5, massG: 0.65,
    temp: [18, 26], ph: [6.2, 8.0], gh: [2, 20], minLitres: 70, group: 6, groupNote: 'Shoal of 6 or more',
    diet: 'Omnivore: takes anything at the surface', temperament: 'Peaceful but restless; can unsettle slow fish',
    habitat: 'Streams and rice fields of the Ganges basin', band: [0.55, 0.95], lifeYears: 4,
    notes: 'Rarely stops swimming. Prefers cooler water than most tropicals.',
    sim: { mode: 'swimmer', cruise: 1.55, burst: 6.5, turn: 6.5, school: 0.72, space: 1.8, territory: 0, aggression: 0.015, rivalry: 0.06, nocturnal: false, o2Min: 5.5, sensitivity: 0.75, appetite: [1, 0.8, 0.05, 1, 1, 0.05], gapeCm: 0.8, breeds: 0, airBreather: false, intermittent: 0.3, introSize: 0.9 },
  },
  {
    id: 'cory', name: 'Bronze corydoras', scientific: 'Corydoras aeneus', kind: 'fish', adultCm: 6.5, massG: 4.5,
    temp: [22, 27], ph: [6.0, 7.8], gh: [2, 15], minLitres: 90, group: 6, groupNote: 'Group of 6 or more',
    diet: 'Omnivore: sinking wafers, pellets and frozen foods', temperament: 'Peaceful and sociable',
    habitat: 'Sandy stream margins across tropical South America', band: [0, 0.12], lifeYears: 9,
    notes: 'Sifts sand with its barbels; sharp gravel wears them down. Dashes up for gulps of air.',
    sim: { mode: 'bottom', cruise: 0.75, burst: 4.5, turn: 5, school: 0.6, space: 1.1, territory: 0, aggression: 0, rivalry: 0, nocturnal: false, o2Min: 4, sensitivity: 1, appetite: [0.5, 1, 1, 1, 0.7, 0], gapeCm: 0.4, breeds: 0, airBreather: true, intermittent: 0, introSize: 0.85 },
  },
  {
    id: 'oto', name: 'Otocinclus', scientific: 'Otocinclus macrospilus', kind: 'fish', adultCm: 4, massG: 0.7,
    temp: [21, 26], ph: [6.0, 7.5], gh: [2, 12], minLitres: 70, group: 5, groupNote: 'Group of 5 or more',
    diet: 'Herbivore: soft algae and biofilm, algae wafers', temperament: 'Peaceful and shy',
    habitat: 'Vegetated river margins of the upper Amazon', band: [0, 1], lifeYears: 4,
    notes: 'Starves in very clean tanks. Add it to mature aquariums only.',
    sim: { mode: 'grazer', cruise: 0.9, burst: 3.6, turn: 5, school: 0.4, space: 1.5, territory: 0, aggression: 0, rivalry: 0, nocturnal: false, o2Min: 5.2, sensitivity: 1.4, appetite: [0, 0.1, 0.9, 0.2, 0, 1], gapeCm: 0, breeds: 0, airBreather: false, intermittent: 0, introSize: 0.9 },
  },
  {
    id: 'cherrybarb', name: 'Cherry barb', scientific: 'Puntius titteya', kind: 'fish', adultCm: 5, massG: 1.3,
    temp: [22, 27], ph: [6.0, 7.8], gh: [2, 15], minLitres: 80, group: 6, groupNote: 'Group of 6 or more, mostly females',
    diet: 'Omnivore: flakes, frozen foods, some algae', temperament: 'Peaceful; males display to each other',
    habitat: 'Shaded rainforest streams of Sri Lanka', band: [0.12, 0.5], lifeYears: 5,
    notes: 'Males turn deep red when settled and well fed.',
    sim: { mode: 'swimmer', cruise: 0.6, burst: 4.2, turn: 4.8, school: 0.42, space: 2.4, territory: 0, aggression: 0, rivalry: 0.12, nocturnal: false, o2Min: 5, sensitivity: 0.95, appetite: [1, 0.8, 0.3, 1, 1, 0.15], gapeCm: 0.7, breeds: 0, airBreather: false, intermittent: 0.6, introSize: 0.9 },
  },
  {
    id: 'harlequin', name: 'Harlequin rasbora', scientific: 'Trigonostigma heteromorpha', kind: 'fish', adultCm: 4.5, massG: 0.85,
    temp: [22, 27], ph: [5.0, 7.5], gh: [1, 12], minLitres: 70, group: 8, groupNote: 'Shoal of 8 or more',
    diet: 'Omnivore: small flakes, frozen and live foods', temperament: 'Peaceful shoaler',
    habitat: 'Peat swamp streams of the Malay Peninsula and Sumatra', band: [0.42, 0.82], lifeYears: 6,
    notes: 'Holds a looser, slower shoal than most tetras.',
    sim: { mode: 'swimmer', cruise: 0.72, burst: 4.4, turn: 5, school: 0.78, space: 1.7, territory: 0, aggression: 0, rivalry: 0.04, nocturnal: false, o2Min: 5, sensitivity: 1, appetite: [1, 0.7, 0.05, 1, 1, 0], gapeCm: 0.6, breeds: 0, airBreather: false, intermittent: 0.6, introSize: 0.9 },
  },
  {
    id: 'gourami', name: 'Dwarf gourami', scientific: 'Trichogaster lalius', kind: 'fish', adultCm: 7.5, massG: 6,
    temp: [22, 28], ph: [6.0, 7.5], gh: [2, 15], minLitres: 80, group: 1, groupNote: 'One male, alone or with females',
    diet: 'Omnivore: flakes, pellets, frozen foods, algae', temperament: 'Shy, but males are territorial with each other',
    habitat: 'Densely planted slow waters of India and Bangladesh', band: [0.45, 0.9], lifeYears: 4,
    notes: 'Explores with thread-like pelvic fins and breathes air at the surface.',
    sim: { mode: 'hoverer', cruise: 0.38, burst: 3.2, turn: 3.2, school: 0.05, space: 2.4, territory: 2.6, aggression: 0.05, rivalry: 0.65, nocturnal: false, o2Min: 2.8, sensitivity: 1, appetite: [1, 1, 0.2, 1, 1, 0.2], gapeCm: 1.2, breeds: 0, airBreather: true, intermittent: 0.6, introSize: 0.9 },
  },
  {
    id: 'pleco', name: 'Common pleco', scientific: 'Pterygoplichthys pardalis', kind: 'fish', adultCm: 40, massG: 750,
    temp: [22, 28], ph: [6.0, 7.8], gh: [3, 18], minLitres: 700, group: 1, groupNote: 'One per tank',
    diet: 'Herbivore leaning omnivore: algae, wafers, vegetables, wood', temperament: 'Peaceful with others, territorial with its own kind',
    habitat: 'Large lowland rivers of the Amazon', band: [0, 1], lifeYears: 15,
    notes: 'Sold at 8 cm but grows past 40 cm. It outgrows almost every home aquarium.',
    sim: { mode: 'grazer', cruise: 1, burst: 5, turn: 2.6, school: 0, space: 2, territory: 3, aggression: 0.03, rivalry: 0.5, nocturnal: true, o2Min: 4, sensitivity: 0.7, appetite: [0, 0.4, 1, 0.5, 0, 1], gapeCm: 0, breeds: 0, airBreather: true, intermittent: 0, introSize: 0.27 },
  },
  {
    id: 'amano', name: 'Amano shrimp', scientific: 'Caridina multidentata', kind: 'shrimp', adultCm: 5, massG: 1.3,
    temp: [20, 26], ph: [6.5, 7.8], gh: [3, 15], minLitres: 40, group: 3, groupNote: 'Three or more',
    diet: 'Algae, biofilm and leftovers', temperament: 'Peaceful; steals food',
    habitat: 'Clear coastal streams of Japan and Taiwan', band: [0, 0.4], lifeYears: 3,
    notes: 'A strong algae eater. Its larvae need brackish water, so it will not breed here.',
    sim: { mode: 'shrimp', cruise: 0.95, burst: 4, turn: 4, school: 0, space: 1, territory: 0, aggression: 0, rivalry: 0, nocturnal: false, o2Min: 5, sensitivity: 1.5, appetite: [0.8, 1, 1, 1, 0, 0.9], gapeCm: 0, breeds: 0, airBreather: false, intermittent: 0, introSize: 0.85 },
  },
  {
    id: 'cherryshrimp', name: 'Cherry shrimp', scientific: 'Neocaridina davidi', kind: 'shrimp', adultCm: 2.8, massG: 0.3,
    temp: [18, 28], ph: [6.5, 8.0], gh: [4, 20], minLitres: 20, group: 6, groupNote: 'Colony of 6 or more',
    diet: 'Biofilm, algae and leftovers', temperament: 'Peaceful',
    habitat: 'Weedy streams and ponds of Taiwan and eastern China', band: [0, 0.4], lifeYears: 1.6,
    notes: 'Breeds readily in a mature, planted tank without predators.',
    sim: { mode: 'shrimp', cruise: 0.62, burst: 3, turn: 4, school: 0, space: 1, territory: 0, aggression: 0, rivalry: 0, nocturnal: false, o2Min: 5, sensitivity: 1.4, appetite: [0.8, 1, 1, 1, 0, 0.8], gapeCm: 0, breeds: 2, airBreather: false, intermittent: 0, introSize: 0.85 },
  },
  {
    id: 'nerite', name: 'Nerite snail', scientific: 'Vittina natalensis', kind: 'snail', adultCm: 2.4, massG: 3,
    temp: [20, 28], ph: [7.0, 8.5], gh: [6, 25], minLitres: 20, group: 1, groupNote: 'Fine alone',
    diet: 'Algae and biofilm', temperament: 'Peaceful',
    habitat: 'Coastal rivers and mangroves of East Africa', band: [0, 1], lifeYears: 3,
    notes: 'The best glass cleaner here. Soft, acidic water erodes its shell.',
    sim: { mode: 'snail', cruise: 0.022, burst: 0.03, turn: 0.4, school: 0, space: 1, territory: 0, aggression: 0, rivalry: 0, nocturnal: false, o2Min: 4, sensitivity: 0.8, appetite: [0.1, 0.2, 0.6, 0.1, 0, 1], gapeCm: 0, breeds: 0, airBreather: false, intermittent: 0, introSize: 0.9 },
  },
  {
    id: 'mystery', name: 'Mystery snail', scientific: 'Pomacea bridgesii', kind: 'snail', adultCm: 4.6, massG: 14,
    temp: [20, 28], ph: [7.0, 8.4], gh: [8, 25], minLitres: 40, group: 1, groupNote: 'Fine alone',
    diet: 'Leftovers, wafers, soft algae and dying leaves', temperament: 'Peaceful',
    habitat: 'Slow, warm waters of South America', band: [0, 1], lifeYears: 1.5,
    notes: 'Breathes air through a siphon. Needs calcium-rich water for its shell.',
    sim: { mode: 'snail', cruise: 0.05, burst: 0.06, turn: 0.5, school: 0, space: 1, territory: 0, aggression: 0, rivalry: 0, nocturnal: false, o2Min: 3, sensitivity: 0.8, appetite: [0.4, 0.6, 1, 0.5, 0, 0.5], gapeCm: 0, breeds: 0, airBreather: true, intermittent: 0, introSize: 0.85 },
  },
];

export const speciesIndex = (id: string) => SPECIES.findIndex((s) => s.id === id);

import * as L from '../sim/layout';

/** Flattens the database into the table the simulation reads. Centimetres become decimetres. */
export function speciesTable(): Float64Array {
  const t = new Float64Array(SPECIES.length * L.SP_STRIDE);
  SPECIES.forEach((s, i) => {
    const b = i * L.SP_STRIDE;
    const m = s.sim;
    const set = (k: number, v: number) => { t[b + k] = v; };
    set(L.SP_LEN, s.adultCm / 10); set(L.SP_MASS, s.massG);
    set(L.SP_CRUISE, m.cruise); set(L.SP_BURST, m.burst); set(L.SP_TURN, m.turn);
    set(L.SP_MODE, MODES.indexOf(m.mode));
    set(L.SP_YLO, s.band[0]); set(L.SP_YHI, s.band[1]);
    set(L.SP_SCHOOL, m.school); set(L.SP_SPACE, m.space); set(L.SP_GROUP, s.group);
    set(L.SP_TERR, m.territory); set(L.SP_AGGR, m.aggression); set(L.SP_RIVAL, m.rivalry);
    set(L.SP_NOCT, m.nocturnal ? 1 : 0);
    set(L.SP_TLO, s.temp[0]); set(L.SP_THI, s.temp[1]);
    set(L.SP_PLO, s.ph[0]); set(L.SP_PHI, s.ph[1]);
    set(L.SP_GLO, s.gh[0]); set(L.SP_GHI, s.gh[1]);
    set(L.SP_O2LO, m.o2Min); set(L.SP_SENS, m.sensitivity);
    m.appetite.forEach((v, k) => set(L.SP_EFLAKE + k, v));
    set(L.SP_GAPE, m.gapeCm / 10); set(L.SP_LIFE, s.lifeYears * 365);
    set(L.SP_BREED, m.breeds); set(L.SP_AIRBR, m.airBreather ? 1 : 0);
    set(L.SP_INTER, m.intermittent); set(L.SP_FISH, s.kind === 'fish' ? 1 : 0);
  });
  return t;
}
