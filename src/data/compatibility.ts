import { SPECIES, type Species } from './species';

export type Level = 'ok' | 'caution' | 'danger';
export interface Reason { level: 'caution' | 'danger'; text: string }
export interface Verdict { level: Level; reasons: Reason[] }

export interface TankFacts {
  litres: number;
  temp: number;
  ph: number;
  gh: number;
  ammonia: number;
  nitrite: number;
  sharpSubstrate: boolean;
  /** Living animals per species index, with the largest and smallest relative size present. */
  stock: Map<number, { count: number; min: number; max: number }>;
}

const range = (r: [number, number], unit = '') => `${r[0]}–${r[1]}${unit}`;

/** Judges adding `count` of a species. Adult sizes are used, because juveniles grow up. */
export function judge(s: Species, count: number, t: TankFacts): Verdict {
  const reasons: Reason[] = [];
  const add = (level: Reason['level'], text: string) => reasons.push({ level, text });
  const self = SPECIES.indexOf(s);
  const already = t.stock.get(self)?.count ?? 0;
  const total = already + count;

  if (t.litres < s.minLitres * 0.55) add('danger', `Needs at least ${s.minLitres} L as an adult (${s.adultCm} cm). This tank holds ${Math.round(t.litres)} L.`);
  else if (t.litres < s.minLitres * 0.95) add('caution', `Prefers ${s.minLitres} L or more. This tank holds ${Math.round(t.litres)} L.`);

  const outside = (v: number, r: [number, number], soft: number) => (v < r[0] ? r[0] - v : v > r[1] ? v - r[1] : 0) / soft;
  const water: [string, number, [number, number], number, string][] = [
    ['temperature', t.temp, s.temp, 3, ' °C'], ['pH', t.ph, s.ph, 0.8, ''], ['hardness', t.gh, s.gh, 6, ' dGH'],
  ];
  for (const [name, v, r, soft, unit] of water) {
    const o = outside(v, r, soft);
    if (o > 1) add('danger', `Water ${name} is ${v.toFixed(1)}${unit}; it needs ${range(r, unit)}.`);
    else if (o > 0.12) add('caution', `Water ${name} is ${v.toFixed(1)}${unit}; it prefers ${range(r, unit)}.`);
  }
  if (t.ammonia > 0.05 || t.nitrite > 0.5) add('danger', 'The tank is not cycled: toxic ammonia or nitrite is present.');

  if (total < s.group) add('caution', `Best in a group: ${s.groupNote.charAt(0).toLowerCase()}${s.groupNote.slice(1)}.`);
  if (s.sim.rivalry > 0.6 && total > 1) add('danger', `Males fight. ${s.groupNote}.`);
  else if (s.sim.rivalry > 0.28 && total > 1 && total < 5) add('caution', `Males may fight over territory. ${s.groupNote}.`);

  let mass = 0;
  for (const [i, st] of t.stock) mass += SPECIES[i].massG * st.count;
  mass += s.massG * count;
  const load = (mass / t.litres) * 100;
  if (load > 260) add('danger', 'Adult fish would overload the filter and crowd the tank.');
  else if (load > 120) add('caution', 'Heavy stocking once everything is grown. Plan larger water changes.');

  for (const [i, st] of t.stock) {
    if (!st.count || i === self) continue;
    const o = SPECIES[i];
    if (s.sim.gapeCm >= o.adultCm * 0.98) add('danger', `Adults eat ${o.name.toLowerCase()}.`);
    else if (s.sim.gapeCm >= o.adultCm * 0.42) add('caution', `May eat young ${o.name.toLowerCase()}.`);
    if (o.sim.gapeCm >= s.adultCm * 0.98) add('danger', `Would be eaten by adult ${o.name.toLowerCase()}.`);
    else if (o.sim.gapeCm >= s.adultCm * 0.42) add('caution', `${o.name} may eat its young.`);
    const longFins = ['guppy', 'betta', 'angelfish', 'gourami'];
    if ((s.id === 'betta' && ['guppy', 'gourami'].includes(o.id)) || (o.id === 'betta' && ['guppy', 'gourami'].includes(s.id)))
      add('danger', `Betta and ${(s.id === 'betta' ? o : s).name.toLowerCase()} are likely to fight.`);
    else if (s.id === 'danio' && longFins.includes(o.id)) add('caution', `Restless; may stress slow, long-finned ${o.name.toLowerCase()}.`);
    else if (o.id === 'danio' && longFins.includes(s.id)) add('caution', 'Zebra danios may stress this slow, long-finned fish.');
    const share = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
    if (share(s.temp, o.temp) < 1 || share(s.ph, o.ph) < 0.2 || share(s.gh, o.gh) < 1) add('caution', `Shares little common water with ${o.name.toLowerCase()}.`);
  }
  if (s.id === 'cory' && t.sharpSubstrate) add('caution', 'Coarse substrate wears down its barbels. Sand is better.');

  const level: Level = reasons.some((r) => r.level === 'danger') ? 'danger' : reasons.length ? 'caution' : 'ok';
  reasons.sort((a, b) => (a.level === b.level ? 0 : a.level === 'danger' ? -1 : 1));
  return { level, reasons };
}
