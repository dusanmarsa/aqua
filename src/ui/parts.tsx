import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import type { Sample, Status } from '../session';
import { thumb } from './thumbs';

export function Slider(p: { label: string; value: number; min: number; max: number; step: number; show: string; note?: string; onInput: (v: number) => void }) {
  const id = useId(), share = ((p.value - p.min) / (p.max - p.min)) * 100;
  return <div class="field"><div class="field-head"><label for={id}>{p.label}</label><output for={id}>{p.show}</output></div>
    <input id={id} type="range" min={p.min} max={p.max} step={p.step} value={p.value} style={{ '--share': `${Math.max(0, Math.min(100, share))}%` }} onInput={(e) => p.onInput(+e.currentTarget.value)} />
    {p.note && <p class="note">{p.note}</p>}</div>;
}

export function Switch(p: { label: string; on: boolean; note?: string; onChange: (v: boolean) => void }) {
  const id = useId();
  return <div class="field switch-field"><div><label for={id}>{p.label}</label>{p.note && <p class="note">{p.note}</p>}</div>
    <button id={id} type="button" role="switch" aria-checked={p.on} class="switch" onClick={() => p.onChange(!p.on)}><span /></button></div>;
}

export function Segments<T extends string | number>(p: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div class="segments" role="group" aria-label={p.label}>{p.options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === p.value} onClick={() => p.onChange(v)}>{l}</button>)}</div>;
}

export function Section(p: { title: string; children: ComponentChildren; aside?: ComponentChildren }) { return <section class="section"><header><h3>{p.title}</h3>{p.aside}</header>{p.children}</section>; }

export function Meter(p: { label: string; value: number; tone: Status; show: string }) {
  return <div class="meter"><span>{p.label}</span><div class="track" role="meter" aria-label={p.label} aria-valuenow={Math.round(p.value * 100)} aria-valuemin={0} aria-valuemax={100}><i class={p.tone} style={{ transform: `scaleX(${Math.max(0, Math.min(1, p.value))})` }} /></div><b>{p.show}</b></div>;
}

export function Thumb(p: { kind: 'animal' | 'plant' | 'hardscape'; id: string }) {
  const [url, set] = useState<string | undefined>(undefined);
  useEffect(() => { let live = true; const hit = thumb(p.kind, p.id, (u) => live && set(u)); if (hit) set(hit); return () => { live = false; }; }, [p.kind, p.id]);
  return <span class="thumb" aria-hidden="true">{url && <img src={url} alt="" width={84} height={52} draggable={false} />}</span>;
}

/** Recent course of one reading; the scale never shrinks below `span`, so noise stays flat. */
export function Trend(p: { data: Sample[]; id: string; span: number; status: Status }) {
  const pts = p.data.filter((s) => s.v[p.id] !== undefined); if (pts.length < 3) return <svg class="trend" aria-hidden="true" />;
  const v = pts.map((s) => s.v[p.id]), lo = Math.min(...v), hi = Math.max(...v), mid = (lo + hi) / 2, half = Math.max((hi - lo) / 2, p.span / 2), t0 = pts[0].t, t1 = pts[pts.length - 1].t, X = (t: number) => 1 + ((t - t0) / Math.max(0.01, t1 - t0)) * 62, Y = (y: number) => 9 - ((y - mid) / half) * 7;
  return <svg class={`trend ${p.status}`} viewBox="0 0 64 18" aria-hidden="true"><polyline points={pts.map((s) => `${X(s.t).toFixed(1)},${Y(s.v[p.id]).toFixed(1)}`).join(' ')} /></svg>;
}
