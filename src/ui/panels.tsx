import { useState } from 'preact/hooks';
import { Check, ChevronDown, Droplets, Fan, Flower2, Leaf, Minus, Plus, Scissors, Shell, Sparkles, Trash2, TriangleAlert, Wind, X, Fish as FishIcon } from 'lucide-preact';
import * as L from '../sim/layout';
import { PLANTS } from '../data/plants';
import { SPECIES } from '../data/species';
import { HARDSCAPE } from '../render/hardscape';
import type { FoodKind } from '../aquarium';
import { LIMITS, STATES, animalCount, plural, type Session } from '../session';
import type { BackdropId, QualityId, SubstrateId } from '../render/types';
import { Meter, Section, Segments, Slider, Switch, Thumb, Trend } from './parts';
import { swatch } from './thumbs';

type P = { s: Session };
const pct = (v: number) => `${Math.round(v * 100)} %`;
const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

// ---- Build ----------------------------------------------------------------------------------

type BuildTab = 'animals' | 'plants' | 'rocks' | 'wood' | 'ground';
let lastTab: BuildTab = 'animals';
export function Build({ s }: P) {
  const [tab, setTab] = useState<BuildTab>(lastTab); const go = (t: BuildTab) => { lastTab = t; s.stopPlacing(); setTab(t); };
  return <><Segments label="Catalogue" value={tab} options={[['animals', 'Animals'], ['plants', 'Plants'], ['rocks', 'Rocks'], ['wood', 'Wood'], ['ground', 'Ground']]} onChange={go} />
    {tab === 'animals' && <Animals s={s} />}{tab === 'plants' && <PlantList s={s} />}{(tab === 'rocks' || tab === 'wood') && <Hardscape s={s} group={tab === 'rocks' ? 'rock' : 'wood'} />}{tab === 'ground' && <Ground s={s} />}</>;
}

function Animals({ s }: P) {
  const [open, setOpen] = useState<number | null>(null), [n, setN] = useState(1); const facts = s.snap.value ? s.facts() : null;
  return <ul class="catalog">{SPECIES.map((sp, i) => {
    const have = facts?.stock.get(i)?.count ?? 0, first = Math.max(1, sp.sim.rivalry > 0.6 ? 1 : sp.group - have), v = s.verdict(i, open === i ? n : first), on = open === i;
    return <li key={sp.id} class={on ? 'open' : ''}>
      <button type="button" class="card" aria-expanded={on} onClick={() => { setOpen(on ? null : i); setN(first); }}><Thumb kind="animal" id={sp.id} /><span class="card-text"><strong>{sp.name}</strong><em>{sp.scientific}</em><small class={`verdict ${v.level}`}>{v.level === 'ok' ? <Check size={13} /> : <TriangleAlert size={13} />}{v.level === 'ok' ? 'Suits this tank' : v.level === 'caution' ? 'Possible, with care' : 'Not suitable'}{have > 0 && <span class="have">{have} in tank</span>}</small></span><ChevronDown size={16} class="chev" /></button>
      {on && <div class="card-more">
        {v.reasons.length > 0 && <ul class="reasons">{v.reasons.map((r) => <li key={r.text} class={r.level}>{r.text}</li>)}</ul>}
        <dl class="facts"><Fact k="Adult size" v={`${sp.adultCm} cm`} /><Fact k="Temperature" v={`${sp.temp[0]}–${sp.temp[1]} °C`} /><Fact k="pH" v={`${sp.ph[0]}–${sp.ph[1]}`} /><Fact k="Hardness" v={`${sp.gh[0]}–${sp.gh[1]} dGH`} /><Fact k="Tank" v={`${sp.minLitres} L or more`} /><Fact k="Group" v={sp.groupNote} wide /><Fact k="Diet" v={sp.diet} wide /><Fact k="Temperament" v={sp.temperament} wide /><Fact k="Habitat" v={sp.habitat} wide /></dl>
        <p class="note">{sp.notes}</p>
        <div class="add-row"><div class="stepper"><button type="button" aria-label="One fewer" disabled={n <= 1} onClick={() => setN(n - 1)}><Minus size={15} /></button><output>{n}</output><button type="button" aria-label="One more" disabled={n >= 30} onClick={() => setN(n + 1)}><Plus size={15} /></button></div>
          <button type="button" class={v.level === 'danger' ? 'button risk' : 'button primary'} onClick={() => s.addAnimals(i, n)}>{v.level === 'danger' ? 'Add anyway' : `Add ${animalCount(n, sp.name)}`}</button></div>
      </div>}</li>;
  })}</ul>;
}
const Fact = ({ k, v, wide }: { k: string; v: string; wide?: boolean }) => <div class={wide ? 'wide' : ''}><dt>{k}</dt><dd>{v}</dd></div>;

function PlantList({ s }: P) {
  const on = s.placing.value; return <ul class="catalog">{PLANTS.map((p) => <li key={p.id} class={on?.kind === p.id ? 'active' : ''}><button type="button" class="card" aria-pressed={on?.kind === p.id} onClick={() => (on?.kind === p.id ? s.stopPlacing() : s.place('plant', p.id))}><Thumb kind="plant" id={p.id} /><span class="card-text"><strong>{p.name}</strong><em>{p.scientific}</em><small>{p.light} light, {p.pace.toLowerCase()} growth</small></span></button><p class="note card-note">{p.notes}</p></li>)}</ul>;
}

function Hardscape({ s, group }: P & { group: 'rock' | 'wood' }) {
  const on = s.placing.value; return <ul class="tiles">{HARDSCAPE.filter((h) => h.group === group).map((h) => <li key={h.id}><button type="button" class="tile" aria-pressed={on?.kind === h.id} onClick={() => (on?.kind === h.id ? s.stopPlacing() : s.place('hardscape', h.id))}><Thumb kind="hardscape" id={h.id} /><strong>{h.name}</strong><small>{h.note}</small></button></li>)}</ul>;
}

const GROUNDS: [SubstrateId, string, string][] = [['sand', 'Fine sand', 'Kind to barbels'], ['coarse', 'Coarse sand', 'Mixed grains'], ['gravel', 'Natural gravel', 'Rounded pebbles'], ['volcanic', 'Volcanic', 'Dark and porous'], ['soil', 'Planted soil', 'Feeds roots, lowers pH']];
function Ground({ s }: P) {
  return <><Section title="Substrate"><ul class="swatches">{GROUNDS.map(([id, name, note]) => <li key={id}><button type="button" aria-pressed={s.substrate.value === id} onClick={() => s.setSubstrate(id)}><i style={{ background: swatch(id) }} /><span><strong>{name}</strong><small>{note}</small></span></button></li>)}</ul></Section>
    <Section title="Backdrop"><Segments<BackdropId> label="Backdrop" value={s.backdrop.value as BackdropId} options={[['mist', 'Blue mist'], ['black', 'Black'], ['daylight', 'Daylight']]} onChange={(b) => s.setBackdrop(b)} /></Section></>;
}

// ---- Environment ----------------------------------------------------------------------------

export function Water({ s }: P) {
  const v = s.snap.value; if (!v) return null; const w = v.w, auto = w[L.W_AUTOLIGHT] > 0, air = w[L.W_AIR] > 0, co2 = w[L.W_CO2INJ];
  return <><Section title="Temperature"><Slider label="Thermostat" value={w[L.W_TSET]} min={18} max={32} step={0.5} show={`${w[L.W_TSET].toFixed(1)} °C`} note={`Water is ${w[L.W_TEMP].toFixed(1)} °C and changes slowly, as ${Math.round(v.litres)} L would.`} onInput={(x) => s.set(L.W_TSET, x)} /></Section>
    <Section title="Lighting"><Slider label="Brightness" value={w[L.W_LIGHT]} min={0} max={1} step={0.01} show={pct(w[L.W_LIGHT])} onInput={(x) => s.set(L.W_LIGHT, x)} />
      <Switch label="Follow a day cycle" on={auto} note={auto ? `On from ${clock(w[L.W_DAWN])} to ${clock(w[L.W_DUSK])}. Lamp now ${pct(w[L.W_LIGHTNOW])}` : 'The lamp stays at this brightness'} onChange={(x) => s.set(L.W_AUTOLIGHT, x ? 1 : 0)} />
      {auto && <><Slider label="Lights on" value={w[L.W_DAWN]} min={4} max={13} step={0.5} show={clock(w[L.W_DAWN])} onInput={(x) => s.set(L.W_DAWN, x)} /><Slider label="Lights off" value={w[L.W_DUSK]} min={14} max={23.5} step={0.5} show={clock(w[L.W_DUSK])} note={w[L.W_DUSK] - w[L.W_DAWN] > 11 ? 'More than 11 hours of light encourages algae.' : undefined} onInput={(x) => s.set(L.W_DUSK, x)} /></>}</Section>
    <Section title="Filtration"><Slider label="Filter flow" value={w[L.W_FILTER]} min={0} max={1} step={0.01} show={pct(w[L.W_FILTER])} note={w[L.W_FILTER] < 0.1 ? 'With almost no flow, filter bacteria starve of oxygen.' : `Media ${pct(w[L.W_CLOG])} clogged`} onInput={(x) => s.set(L.W_FILTER, x)} />
      <Switch label="Air stone" on={air} note="Adds oxygen and drives off CO₂" onChange={(x) => s.airstone(x)} /><Slider label="CO₂ dosing" value={co2} min={0} max={1} step={0.01} show={co2 < 0.005 ? 'Off' : pct(co2)} note={`${w[L.W_CO2].toFixed(0)} mg/L dissolved`} onInput={(x) => s.set(L.W_CO2INJ, x)} /></Section>
    <Section title="Water parameters"><table class="params"><tbody>{v.readings.map((r) => <tr key={r.id} class={r.status}><th scope="row">{r.label}<small>{r.note}</small></th><td class="spark"><Trend data={s.history.value} id={r.id} span={SPAN[r.id] ?? 1} status={r.status} /></td><td>{r.value}<span>{r.unit}</span></td></tr>)}</tbody></table></Section></>;
}
const SPAN: Record<string, number> = { temp: 1.5, ph: 0.4, ammonia: 0.2, nitrite: 0.2, nitrate: 10, oxygen: 1.5 };

// ---- Care -----------------------------------------------------------------------------------

const FOODS: [FoodKind, string, string][] = [[1, 'Flakes', 'Float, then sink'], [2, 'Pellets', 'Sink slowly'], [3, 'Wafer', 'For the bottom'], [4, 'Frozen', 'Bloodworm'], [5, 'Live', 'Daphnia']];
export function Care({ s }: P) {
  const [portion, setPortion] = useState(1), [frac, setFrac] = useState(0.3), v = s.snap.value; if (!v) return null; const w = v.w, busy = w[L.W_WCPHASE], alive = v.animals.filter((a) => !a.dead), hungry = alive.length ? alive.reduce((x, a) => x + a.hunger, 0) / alive.length : 0, dead = v.animals.length - alive.length;
  const tall = v.plants.filter((p) => p.size > 0.72).length;
  return <><Section title="Feed" aside={<span class="aside">{alive.length === 0 ? 'No animals' : hungry > 0.6 ? 'Hungry' : hungry > 0.3 ? 'Ready to eat' : 'Well fed'}</span>}>
      <Segments label="Portion" value={portion} options={[[0.5, 'Small'], [1, 'Normal'], [2, 'Large']]} onChange={setPortion} />
      <div class="foods">{FOODS.map(([k, n, d]) => <button key={k} type="button" onClick={() => s.feed(k, portion)}><i class={`food f${k}`} aria-hidden="true" /><strong>{n}</strong><small>{d}</small></button>)}</div>
      <p class="note">What nobody eats decays into ammonia.</p><Switch label="Automatic feeder" on={w[L.W_AUTOFEED] > 0} note="Two measured meals a day" onChange={(x) => s.set(L.W_AUTOFEED, x ? 1 : 0)} /></Section>
    <Section title="Water change">{busy > 0 ? <div class="progress"><span>{busy === 1 ? 'Draining' : 'Refilling'}</span><div class="track"><i class="ok" style={{ transform: `scaleX(${busy === 1 ? (1 - w[L.W_LEVEL]) / Math.max(0.01, w[L.W_WCFRAC]) : 1 - (1 - w[L.W_LEVEL]) / Math.max(0.01, w[L.W_WCFRAC])})` }} /></div></div>
      : <><Slider label="Amount" value={frac} min={0.1} max={0.8} step={0.05} show={`${pct(frac)}, ${Math.round(frac * v.litres)} L`} note={frac > 0.5 ? 'A large change can stress animals if the water differs a lot.' : 'New water is matched to the thermostat, 4 dKH and 7 dGH.'} onInput={setFrac} /><button type="button" class="button primary full" onClick={() => s.aqua?.changeWater(frac, { temp: w[L.W_TSET], kh: 4, gh: 7 })}><Droplets size={16} />Change {pct(frac)} of the water</button></>}</Section>
    <Section title="Maintenance"><ul class="jobs">
      <Job icon={<Sparkles size={17} />} name="Clean the glass" state={w[L.W_ALGGLASS] < 0.08 ? 'Clear' : `${pct(w[L.W_ALGGLASS])} covered in algae`} run={() => s.aqua?.cleanGlass()} />
      <Job icon={<Leaf size={17} />} name="Scrub algae" state={w[L.W_ALGSURF] < 0.08 ? 'Hardscape is clean' : `${pct(w[L.W_ALGSURF])} on rocks and wood`} run={() => { s.aqua?.scrubAlgae(); s.toast('Algae brushed off rocks and wood.'); }} />
      <Job icon={<Scissors size={17} />} name="Trim plants" state={tall ? `${tall} of ${v.plants.length} overgrown` : 'Nothing needs trimming'} run={() => { const n = s.aqua?.trim() ?? 0; s.toast(n ? `${n} ${n === 1 ? 'plant' : 'plants'} trimmed.` : 'Nothing needs trimming yet.'); }} />
      <Job icon={<Shell size={17} />} name="Vacuum the substrate" state={`${w[L.W_DETRITUS] < 40 ? 'Little' : w[L.W_DETRITUS] < 200 ? 'Some' : 'A lot of'} waste${dead ? `, ${dead} dead` : ''}`} run={() => { s.aqua?.vacuum(); s.toast('Waste and leftovers siphoned out.'); }} />
      <Job icon={<Fan size={17} />} name="Rinse the filter" state={`${pct(w[L.W_CLOG])} clogged`} run={() => { s.aqua?.cleanFilter(); s.toast('Filter rinsed. About a fifth of its bacteria went with the dirt.'); }} />
      <Job icon={<Flower2 size={17} />} name="Dose fertiliser" state={`Trace nutrients ${w[L.W_FE].toFixed(2)} mg/L`} run={() => { s.aqua?.fertilize(); s.toast('Fertiliser dosed.'); }} /></ul></Section></>;
}
const Job = (p: { icon: preact.ComponentChildren; name: string; state: string; run: () => void }) => <li><button type="button" onClick={p.run}>{p.icon}<span><strong>{p.name}</strong><small>{p.state}</small></span></button></li>;

// ---- Life -----------------------------------------------------------------------------------

export function Life({ s }: P) {
  const [open, setOpen] = useState<number | null>(null), v = s.snap.value; if (!v) return null; const w = v.w; void s.itemRev.value;
  const groups = SPECIES.map((sp, i) => ({ sp, i, list: v.animals.filter((a) => a.sp === i) })).filter((g) => g.list.length), mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0), waste = (w[L.W_AOB] / Math.max(1, v.litres)) * 1000;
  return <><Section title="Residents" aside={<span class="aside">{v.fish} fish, {v.inverts} other</span>}>{groups.length === 0 && <p class="empty"><FishIcon size={18} />No animals yet. Let the filter mature first, then add them from Build.</p>}
      <ul class="residents">{groups.map((g) => { const live = g.list.filter((a) => !a.dead), health = mean(live.map((a) => a.health)), stress = mean(live.map((a) => a.stress)), on = open === g.i; return <li key={g.sp.id}><button type="button" class="res-head" aria-expanded={on} onClick={() => setOpen(on ? null : g.i)}><Thumb kind="animal" id={g.sp.id} /><span><strong>{live.length} {live.length === 1 ? g.sp.name.toLowerCase() : plural(g.sp.name)}</strong><small class={stress > 0.55 || health < 0.5 ? 'danger' : stress > 0.3 ? 'caution' : ''}>{live.length === 0 ? 'None alive' : health < 0.5 ? 'In poor health' : stress > 0.55 ? 'Very stressed' : stress > 0.3 ? 'Uneasy' : 'Doing well'}</small></span><ChevronDown size={16} class="chev" /></button>
        {on && <ul class="individuals">{g.list.map((a, k) => <li key={a.id}><button type="button" aria-pressed={s.fish.value === a.id} onClick={() => s.selectFish(a.id)}><span>{s.aqua?.names.get(a.id) ?? `No. ${k + 1}`}</span><small>{a.dead ? 'Dead' : STATES[a.state]}</small><i class={a.dead || a.health < 0.5 ? 'danger' : a.stress > 0.35 ? 'caution' : 'ok'} /></button></li>)}</ul>}</li>; })}</ul></Section>
    <Section title="Plants" aside={<span class="aside">{v.plants.length} growing</span>}>{v.plants.length === 0 && <p class="note">Plants take up ammonia and nitrate and add oxygen.</p>}<ul class="plant-stats">{PLANTS.map((p, i) => { const list = v.plants.filter((x) => x.kind === i); if (!list.length) return null; const limit = list.reduce((m, x) => m.set(x.limit, (m.get(x.limit) ?? 0) + 1), new Map<number, number>()), top = [...limit].sort((a, b) => b[1] - a[1])[0][0], rate = mean(list.map((x) => x.rate)); return <li key={p.id}><span>{list.length} × {p.name}</span><small>{mean(list.map((x) => x.age)) < 0.05 ? 'Newly planted' : rate < -0.001 ? 'Declining' : rate < 0.002 ? 'Holding' : `+${(rate * 100).toFixed(1)} % a day`}{top > 0 && `, held back by ${LIMITS[top].replace(/^[A-Z][a-z]/, (x) => x.toLowerCase())}`}</small></li>; })}</ul></Section>
    <Section title="Ecosystem"><Meter label="Stocking" value={w[L.W_CROWD] / 260} tone={w[L.W_CROWD] > 260 ? 'danger' : w[L.W_CROWD] > 140 ? 'caution' : 'ok'} show={`${w[L.W_CROWD].toFixed(0)} g/100 L`} /><Meter label="Filter bacteria" value={waste / 12} tone={waste < 1 && alive(v) > 2 ? 'caution' : 'ok'} show={waste < 1 ? 'Immature' : waste < 5 ? 'Growing' : 'Mature'} /><Meter label="Surface shaded" value={w[L.W_COVER]} tone={w[L.W_COVER] > 0.7 ? 'caution' : 'ok'} show={pct(w[L.W_COVER])} /><Meter label="Algae" value={w[L.W_ALGSURF]} tone={w[L.W_ALGSURF] > 0.5 ? 'caution' : 'ok'} show={pct(w[L.W_ALGSURF])} /><Meter label="Cloudiness" value={w[L.W_TURB]} tone={w[L.W_TURB] > 0.4 ? 'caution' : 'ok'} show={pct(w[L.W_TURB])} /></Section></>;
}
const alive = (v: { fish: number; inverts: number }) => v.fish + v.inverts;

// ---- Aquarium: saves, quality, model ---------------------------------------------------------

export function TankPanel({ s }: P) {
  const [ask, setAsk] = useState<string | null>(null), list = s.slots.value;
  return <><Section title="This aquarium"><label class="text-field">Name<input value={s.name.value} maxLength={40} onChange={(e) => s.setName(e.currentTarget.value)} /></label><div class="pair"><button type="button" class="button primary" onClick={() => void s.saveAs()}>Save</button><button type="button" class="button" onClick={() => { s.newTank.value = true; }}>New aquarium</button></div><p class="note">The aquarium also saves itself every 45 seconds in this browser.</p></Section>
    {list.length > 0 && <Section title="Saved"><ul class="saves">{list.map((x) => <li key={x.id}><span><strong>{x.id === 'auto' ? 'Autosave' : x.name}</strong><small>{x.id === 'auto' ? `${x.name}, ` : ''}{x.litres} L, {x.animals} animals, {new Date(x.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span>{ask === x.id ? <><button type="button" class="button risk" onClick={() => { setAsk(null); void s.remove(x.id); }}>Delete</button><button type="button" class="icon" aria-label="Keep" onClick={() => setAsk(null)}><X size={16} /></button></> : <><button type="button" class="button" onClick={() => void s.load(x.id)}>Load</button>{x.id !== 'auto' && <button type="button" class="icon" aria-label={`Delete ${x.name}`} onClick={() => setAsk(x.id)}><Trash2 size={16} /></button>}</>}</li>)}</ul></Section>}
    <Section title="Graphics" aside={<span class="aside">{s.stage.backend}, {s.fps.value} fps</span>}><Segments<QualityId> label="Quality" value={s.quality.value} options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]} onChange={(q) => s.setQuality(q)} /><p class="note">{s.autoQuality.value ? 'Chosen for this device by a quick check at the start. ' : ''}High and Ultra add ambient occlusion and reflections in the side glass.</p><Switch label="Depth of field" on={s.depthBlur.value} note={['low', 'medium'].includes(s.quality.value) ? 'Available on High and Ultra' : 'Softens what the camera is not looking at'} onChange={(x) => s.setDepthBlur(x)} /></Section>
    <Section title="About the model"><p class="prose">Water chemistry, growth and behaviour are simplified. Rates come from published ranges and hobby practice, but one filter, one water body and one average per species cannot predict a real tank. Test your own water and check a species’ needs before buying animals.</p><p class="prose"><Wind size={14} /> Swimming never plays faster than 3×, even when the ecosystem runs faster.</p></Section></>;
}
