import { useEffect, useRef, useState } from 'preact/hooks';
import { Activity, Aperture, ChevronDown, ChevronUp, Crosshair, Eye, FastForward, Hammer, HeartPulse, House, Maximize, Pause, Play, RotateCcw, RotateCw, Save, Scissors, SlidersHorizontal, Trash2, Waves, X } from 'lucide-preact';
import { PLANTS, plantIndex } from '../data/plants';
import { SPECIES, speciesIndex } from '../data/species';
import { RECIPES, residents, TANK_SIZES } from '../presets';
import { CAUSES, LIMITS, SPEEDS, STATES, type PanelId, type Session } from '../session';
import { pref, setPref } from '../store';
import { Build, Care, Life, TankPanel, Water } from './panels';
import { Meter, Segments, Slider } from './parts';

type P = { s: Session };
const TABS: [PanelId, string, typeof Hammer, (p: P) => preact.VNode | null][] = [['build', 'Build', Hammer, Build], ['water', 'Environment', SlidersHorizontal, Water], ['care', 'Care', HeartPulse, Care], ['life', 'Residents', Activity, Life], ['tank', 'Aquarium', Waves, TankPanel]];

export function App({ s }: P) {
  const hidden = s.observing.value, open = TABS.find((t) => t[0] === s.panel.value);
  useKeys(s);
  useEffect(() => { const f = () => s.stage?.setInset(open && !hidden && window.innerWidth > 1000 ? 442 : 0); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, [open?.[0], hidden]);
  return <><div class={`ui ${hidden ? 'hidden' : ''} ${s.dragging.value ? 'dragging' : ''}`} inert={hidden || s.loading.value !== null}>
      <nav class="rail" aria-label="Tools">{TABS.map(([id, name, Icon]) => <button key={id} type="button" aria-pressed={s.panel.value === id} onClick={() => { s.stopPlacing(); s.panel.value = s.panel.value === id ? null : id; if (id === 'tank') void s.refreshSlots(); }}><Icon size={20} strokeWidth={1.75} /><span>{name}</span></button>)}</nav>
      {open && <aside class="panel" key={open[0]} aria-label={open[1]}><header class="panel-head"><h2>{open[1]}</h2><button type="button" class="icon" aria-label="Close panel" onClick={() => { s.stopPlacing(); s.panel.value = null; }}><X size={18} /></button></header><div class="panel-body">{(() => { const C = open[3]; return <C s={s} />; })()}</div></aside>}
      <div class="right"><Monitor s={s} />{s.fish.value !== null && <Inspector s={s} key={s.fish.value} />}</div>
      <Marker s={s} />
      <div class="foot"><ItemBar s={s} /><PlaceBar s={s} /><TimeBar s={s} /></div>
      <CameraBar s={s} />
    </div>
    <div class="toasts" role="status" aria-live="polite">{!hidden && s.toasts.value.map((t) => <div key={t.id} class={`toast ${t.tone}`}><p>{t.text}</p>{t.action && <button type="button" onClick={() => { t.action!.run(); s.dismiss(t.id); }}>{t.action.label}</button>}<button type="button" class="icon" aria-label="Dismiss" onClick={() => s.dismiss(t.id)}><X size={15} /></button></div>)}</div>
    {hidden && <Observing s={s} />}{s.newTank.value && <NewTank s={s} />}{s.skipping.value !== null && <div class="skip" role="status"><p>Letting time pass</p><div class="track"><i class="ok" style={{ transform: `scaleX(${s.skipping.value})` }} /></div></div>}<Cover s={s} /></>;
}

function useKeys(s: Session) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (e.metaKey || e.ctrlKey || e.altKey || s.loading.value !== null || s.newTank.value) { if (e.key === 'Escape') s.newTank.value = false; return; }
      if (el.matches?.('input:not([type=range])')) { if (e.key === 'Escape' || e.key === 'Enter') el.blur(); return; }
      const k = e.key.toLowerCase(), i = '12345'.indexOf(k);
      if (k === 'escape') { if (s.observing.value) s.observe(false); else if (s.placing.value) s.stopPlacing(); else if (s.item.value !== null) s.selectItem(null); else if (s.fish.value !== null) s.selectFish(null); else s.panel.value = null; }
      else if (k === ' ' && !el.matches?.('button')) { e.preventDefault(); s.paused.value = !s.paused.value; }
      else if (k === 'o') s.observe(!s.observing.value);
      else if (s.observing.value) return;
      else if (i >= 0 && k !== '') s.setSpeed(SPEEDS[i]); else if (k === 'f') s.fullscreen(); else if (k === 'h') s.home(); else if (k === 'c') s.setCinematic(!s.cinematic.value);
      else if (k === 'q' || k === 'e') { s.tools.turn(k === 'q' ? 0.2 : -0.2); s.itemRev.value++; } else if ((k === 'delete' || k === 'backspace') && s.item.value !== null) s.removeItem();
    };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, []);
}

function Monitor({ s }: P) {
  const [open, set] = useState(pref('monitor', window.innerWidth > 760)), v = s.snap.value; if (!v) return null; const main = v.readings.slice(0, 6), bad = main.filter((r) => r.status !== 'ok'), toggle = () => { setPref('monitor', !open); set(!open); };
  return <section class="monitor" aria-label="Live monitor"><button type="button" class="monitor-head" aria-expanded={open} onClick={toggle}><span>{s.name.value}</span>{open ? <ChevronUp size={15} /> : <><b class={bad.some((r) => r.status === 'danger') ? 'danger' : bad.length ? 'caution' : 'ok'}>{bad.length ? bad.map((r) => r.label).join(', ') : 'All readings fine'}</b><ChevronDown size={15} /></>}</button>
    {open && <dl>{main.map((r) => <div key={r.id} class={r.status} title={r.note}><dt>{r.label}</dt><dd>{r.value}<span>{r.unit}</span></dd></div>)}<div class="gap"><dt>Fish</dt><dd>{v.fish}<span /></dd></div>{v.inverts > 0 && <div><dt>Shrimp and snails</dt><dd>{v.inverts}<span /></dd></div>}<div><dt>Plants</dt><dd>{v.plants.length}<span /></dd></div></dl>}</section>;
}

function Inspector({ s }: P) {
  const v = s.snap.value, a = v?.animals.find((x) => x.id === s.fish.value), [more, setMore] = useState(false); void s.itemRev.value; if (!v || !a) return null; const sp = SPECIES[a.sp], tone = (x: number, c: number, d: number) => (x >= d ? 'danger' : x >= c ? 'caution' : 'ok') as 'ok' | 'caution' | 'danger', worry = !a.dead && (a.stress > 0.3 || a.health < 0.7) ? CAUSES[a.cause] : '';
  return <section class="inspector" aria-label="Selected animal"><header><div><input aria-label="Name" value={s.aqua?.names.get(a.id) ?? ''} placeholder={sp.name} maxLength={32} onChange={(e) => s.rename(a.id, e.currentTarget.value)} /><em>{sp.scientific}</em></div><button type="button" class="icon" aria-label="Close" onClick={() => s.selectFish(null)}><X size={17} /></button></header>
    <p class="doing">{STATES[a.state]}{worry && <span class="caution">Troubled by {worry.replace(/^[A-Z][a-z]/, (x) => x.toLowerCase())}</span>}</p>
    {!a.dead && <div class="meters"><Meter label="Health" value={a.health} tone={tone(1 - a.health, 0.35, 0.6)} show={a.health > 0.8 ? 'Good' : a.health > 0.5 ? 'Fair' : 'Poor'} /><Meter label="Stress" value={a.stress} tone={tone(a.stress, 0.3, 0.6)} show={a.stress < 0.3 ? 'Calm' : a.stress < 0.6 ? 'Uneasy' : 'High'} /><Meter label="Hunger" value={a.hunger} tone={tone(a.hunger, 0.7, 0.92)} show={a.hunger < 0.3 ? 'Full' : a.hunger < 0.7 ? 'Peckish' : 'Hungry'} />{a.ill > 0.05 && <Meter label="Illness" value={a.ill} tone={tone(a.ill, 0.1, 0.5)} show={a.ill > 0.5 ? 'Severe' : 'Mild'} />}</div>}
    <dl class="facts"><div><dt>Length</dt><dd>{(sp.adultCm * a.size).toFixed(1)} cm</dd></div><div><dt>Age</dt><dd>{a.age < 60 ? `${Math.floor(a.age)} days` : `${(a.age / 30.4).toFixed(0)} months`}</dd></div>{sp.kind === 'fish' && <div><dt>Sex</dt><dd>{a.male ? 'Male' : 'Female'}</dd></div>}</dl>
    {more && <><dl class="facts"><div><dt>Temperature</dt><dd>{sp.temp[0]}–{sp.temp[1]} °C</dd></div><div><dt>pH</dt><dd>{sp.ph[0]}–{sp.ph[1]}</dd></div><div><dt>Hardness</dt><dd>{sp.gh[0]}–{sp.gh[1]} dGH</dd></div><div><dt>Lifespan</dt><dd>{sp.lifeYears} years</dd></div><div class="wide"><dt>Group</dt><dd>{sp.groupNote}</dd></div><div class="wide"><dt>Diet</dt><dd>{sp.diet}</dd></div><div class="wide"><dt>Temperament</dt><dd>{sp.temperament}</dd></div><div class="wide"><dt>Habitat</dt><dd>{sp.habitat}</dd></div></dl><p class="note">{sp.notes}</p></>}
    <div class="pair">{!a.dead && <button type="button" class="button" aria-pressed={s.following.value} onClick={() => s.follow(!s.following.value)}><Crosshair size={15} />{s.following.value ? 'Following' : 'Follow'}</button>}<button type="button" class="button" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less' : 'Species'}</button><button type="button" class="icon" aria-label={a.dead ? 'Remove body' : 'Remove from tank'} title={a.dead ? 'Remove body' : 'Remove from tank'} onClick={() => s.removeAnimal(a.id)}><Trash2 size={16} /></button></div></section>;
}

function Marker({ s }: P) {
  const ref = useRef<HTMLDivElement>(null); useEffect(() => { s.marker = ref.current; return () => { s.marker = null; }; }, []); const id = s.fish.value, a = s.snap.value?.animals.find((x) => x.id === id); void s.itemRev.value;
  return <div class="marker" ref={ref} aria-hidden="true">{a && <span>{s.label(a.id, a.sp)}</span>}</div>;
}

function ItemBar({ s }: P) {
  const id = s.item.value, a = s.aqua; void s.itemRev.value; void s.snap.value; const i = id === null ? undefined : a?.item(id); if (!a || !i || s.placing.value) return null; const plant = i.type === 'plant' ? s.snap.value?.plants.find((p) => p.item === i.id) : undefined, epi = i.type === 'plant' && PLANTS[plantIndex(i.kind)].epiphyte;
  return <div class="bar item-bar"><div class="item-name"><strong>{s.itemName(i)}</strong><small>{plant ? `${plant.health > 0.7 ? 'Healthy' : plant.health > 0.4 ? 'Struggling' : 'Dying'}${plant.limit ? `, held back by ${LIMITS[plant.limit].replace(/^[A-Z][a-z]/, (x) => x.toLowerCase())}` : ''}` : `Drag it to move${epi ? ' onto rock or wood' : ''}`}</small></div>
    {i.type !== 'airstone' && <><div class="group"><button type="button" class="icon" aria-label="Turn left" title="Turn left (Q)" onClick={() => { s.tools.turn(0.3); s.itemRev.value++; }}><RotateCcw size={17} /></button><button type="button" class="icon" aria-label="Turn right" title="Turn right (E)" onClick={() => { s.tools.turn(-0.3); s.itemRev.value++; }}><RotateCw size={17} /></button></div>
      <Slider label="Size" value={i.scale} min={0.4} max={2} step={0.02} show={`${Math.round(i.scale * 100)} %`} onInput={(v) => s.editItem((aq, it) => s.tools.resize(aq, it, v))} /></>}
    {plant && <button type="button" class="button" onClick={() => { a.trim(i.id); s.toast('Trimmed.'); }}><Scissors size={15} />Trim</button>}<button type="button" class="button" onClick={() => s.removeItem()}><Trash2 size={15} />Remove</button><button type="button" class="icon" aria-label="Deselect" onClick={() => s.selectItem(null)}><X size={17} /></button></div>;
}

function PlaceBar({ s }: P) {
  const p = s.placing.value; if (!p) return null; const plant = p.type === 'plant' ? PLANTS[plantIndex(p.kind)] : undefined;
  return <div class="bar place-bar"><span><strong>{plant?.name ?? s.itemName({ id: 0, seed: 0, x: 0, y: 0, z: 0, turn: 0, scale: 1, ...p })}</strong><small>{plant?.floating ? 'Click the water surface' : plant?.epiphyte ? 'Click rock, wood or the ground' : 'Click the ground'}. Q and E turn it.</small></span><button type="button" class="button primary" onClick={() => s.stopPlacing()}>{s.placed.value ? `Done, ${s.placed.value} placed` : 'Cancel'}</button></div>;
}

const PACES: [number, string, string][] = [[1, 'Real time', 'One tank hour takes one hour'], [60, 'Time-lapse', 'One tank hour takes a minute'], [720, 'Fast time-lapse', 'One tank day takes two minutes']];
function TimeBar({ s }: P) {
  const [menu, setMenu] = useState(false), v = s.snap.value, ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!menu) return; const f = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); }; window.addEventListener('pointerdown', f); return () => window.removeEventListener('pointerdown', f); }, [menu]);
  if (!v) return null; const h = Math.floor(v.hour), m = Math.floor((v.hour % 1) * 60);
  return <div class="bar time-bar" ref={ref}><button type="button" class="icon play" aria-label={s.paused.value ? 'Resume' : 'Pause'} title="Space" onClick={() => { s.paused.value = !s.paused.value; }}>{s.paused.value ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}</button>
    <Segments label="Speed" value={s.paused.value ? 0 : s.speed.value} options={SPEEDS.map((x) => [x, `${x}×`] as [number, string])} onChange={(x) => s.setSpeed(x)} />
    <button type="button" class="clock" aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu(!menu)}><span>Day {v.day}</span><b>{String(h).padStart(2, '0')}:{String(m).padStart(2, '0')}</b><FastForward size={15} /></button>
    {menu && <div class="menu"><h3>Ecosystem pace at 1×</h3>{PACES.map(([p, n, d]) => <button key={p} type="button" aria-pressed={s.pace.value === p} onClick={() => s.setPace(p)}><strong>{n}</strong><small>{d}</small></button>)}<h3>Skip ahead</h3><div class="skips">{([[24, '1 day'], [168, '1 week'], [672, '4 weeks']] as [number, string][]).map(([hrs, n]) => <button key={hrs} type="button" class="button" onClick={() => { setMenu(false); s.skip(hrs); }}>{n}</button>)}</div><p class="note">Skipping calculates growth and water chemistry. An automatic feeder looks after the animals.</p></div>}</div>;
}

function CameraBar({ s }: P) {
  return <div class="bar camera-bar"><button type="button" class="icon" aria-label="Save aquarium" title="Save" onClick={() => void s.saveAs()}><Save size={17} /></button><button type="button" class="icon" aria-label="Show the whole tank" title="Whole tank (H)" onClick={() => s.home()}><House size={17} /></button><button type="button" class="icon" aria-pressed={s.cinematic.value} aria-label="Cinematic camera" title="Cinematic camera (C)" onClick={() => s.setCinematic(!s.cinematic.value)}><Aperture size={17} /></button><button type="button" class="icon" aria-label="Full screen" title="Full screen (F)" onClick={() => s.fullscreen()}><Maximize size={17} /></button><button type="button" class="button observe" title="O" onClick={() => s.observe(true)}><Eye size={16} />Observe</button></div>;
}

/** Nothing but the tank; a way out fades in when the pointer moves. */
function Observing({ s }: P) {
  const [show, set] = useState(true); useEffect(() => { let t = window.setTimeout(() => set(false), 2600); const f = () => { set(true); clearTimeout(t); t = window.setTimeout(() => set(false), 1800); }; window.addEventListener('pointermove', f); window.addEventListener('pointerdown', f); const q = () => { if (!document.fullscreenElement && s.observing.value) s.observe(false); }; document.addEventListener('fullscreenchange', q); return () => { clearTimeout(t); window.removeEventListener('pointermove', f); window.removeEventListener('pointerdown', f); document.removeEventListener('fullscreenchange', q); document.body.classList.remove('still'); }; }, []);
  useEffect(() => { document.body.classList.toggle('still', !show); }, [show]);
  return <button type="button" class={`leave ${show ? 'on' : ''}`} onClick={() => s.observe(false)}>Leave observation <kbd>Esc</kbd></button>;
}

function NewTank({ s }: P) {
  const [r, setR] = useState(RECIPES[0]), [size, setSize] = useState(RECIPES[0].size), [name, setName] = useState(''), ref = useRef<HTMLDialogElement>(null), dims = TANK_SIZES.find((t) => t.id === size)!, who = residents(r, dims.dims);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} class="dialog" aria-labelledby="new-title" onClose={() => { s.newTank.value = false; }}><form method="dialog" onSubmit={(e) => { e.preventDefault(); void s.create(r, dims, name.trim() || r.name); }}><h2 id="new-title">New aquarium</h2>
    <fieldset><legend>Start with</legend>{RECIPES.map((x) => <label key={x.id} class="choice"><input type="radio" name="recipe" checked={x === r} onChange={() => { setR(x); setSize(x.size); }} /><span><strong>{x.name}</strong><small>{x.note}</small></span></label>)}</fieldset>
    <fieldset><legend>Size</legend>{TANK_SIZES.map((x) => <label key={x.id} class="choice"><input type="radio" name="size" checked={x.id === size} onChange={() => setSize(x.id)} /><span><strong>{x.label}</strong><small>{x.note}</small></span></label>)}</fieldset>
    {who.length > 0 && <p class="note">Moves in with {who.map(([id, n]) => `${n} ${SPECIES[speciesIndex(id)].name.toLowerCase()}`).join(', ')}.</p>}
    <label class="text-field">Name<input value={name} maxLength={40} placeholder={r.name} onInput={(e) => setName(e.currentTarget.value)} /></label>
    <p class="note">This replaces the aquarium on screen. Save it first if you want to keep it.</p>
    <div class="pair"><button type="button" class="button" onClick={() => ref.current?.close()}>Cancel</button><button type="submit" class="button primary">Set up aquarium</button></div></form></dialog>;
}

function Cover({ s }: P) {
  const text = s.loading.value, bar = s.progress.value, err = s.failed.value, [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (text === null) return; const t = setTimeout(() => setSlow(true), 5000); return () => clearTimeout(t); }, [text === null]);
  return <div class={`cover ${text === null && !err ? 'gone' : ''}`} role={err ? 'alert' : 'status'}><div><svg viewBox="0 0 96 48" aria-hidden="true"><path d="M14 24c14-19 39-20 54-4l14-12v32L68 28C53 44 28 43 14 24z" /><circle cx="29" cy="21" r="2.4" /></svg>
    {err ? <><h1>Aqua could not start</h1><p>{err}</p><p>Aqua needs a browser with WebGPU or WebGL 2 and hardware acceleration switched on.</p><button type="button" class="button primary" onClick={() => { location.search = '?fresh'; }}>Start with a fresh aquarium</button></> : <><h1>Aqua</h1><p class="step">{text ?? ''}</p><div class="track" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bar.at * 100)}><i style={{ transform: `scaleX(${bar.at})`, '--ms': `${bar.ms}ms` }} /></div><p class={`slow ${slow ? 'on' : ''}`}>The first start takes longer while the graphics card prepares its shaders.</p></>}</div></div>;
}
