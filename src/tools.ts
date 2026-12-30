// Pointer tools: selecting animals and objects, placing new ones and dragging what is there.
import * as THREE from 'three/webgpu';
import { PLANTS, plantIndex } from './data/plants';
import { hardscapeGeometry } from './render/hardscape';
import type { Item } from './render/types';
import type { Aquarium } from './aquarium';
import type { Stage } from './render/stage';

export interface Placing { type: Item['type']; kind: string; seed: number; turn: number; scale: number }
export interface ToolEvents { fish: (id: number | null) => void; item: (id: number | null) => void; placed: () => void; full: () => void; moving: (on: boolean) => void }

export class Tools {
  placing: Placing | null = null;
  selected: number | null = null;
  enabled = true;
  private ray = new THREE.Raycaster(); private mouse = new THREE.Vector2();
  private ring: THREE.Mesh; private ghost: THREE.Mesh | null = null;
  private down: { x: number; y: number; item: number | null; moved: boolean } | null = null;
  private drag: { id: number; dx: number; dz: number; riders: { id: number; ox: number; oy: number; oz: number }[] } | null = null;
  private last: PointerEvent | null = null;

  constructor(private canvas: HTMLCanvasElement, private stage: Stage, private aqua: () => Aquarium | null, private on: ToolEvents) {
    const m = new THREE.MeshBasicNodeMaterial({ color: 0xbdf2e6, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72).rotateX(-Math.PI / 2), m); this.ring.renderOrder = 30; this.ring.visible = false; stage.scene.add(this.ring);
    canvas.addEventListener('pointerdown', this.pressed); canvas.addEventListener('pointermove', this.moved); window.addEventListener('pointerup', this.released); canvas.addEventListener('pointerleave', () => { this.last = null; if (this.placing) this.hideGhost(); });
  }

  private aim(e: PointerEvent) { const r = this.canvas.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); this.ray.setFromCamera(this.mouse, this.stage.camera); return this.ray; }

  start(p: Placing) { this.stop(); this.placing = p; this.select(null); this.canvas.style.cursor = 'crosshair'; }
  stop() { this.placing = null; this.dropGhost(); this.canvas.style.cursor = ''; const a = this.aqua(); if (a) a.preview = null; }
  select(id: number | null) { this.selected = id; if (id === null) this.ring.visible = false; }
  turn(by: number) { if (this.placing) { this.placing.turn += by; if (this.last) this.hover(this.last); } else if (this.selected !== null) { const a = this.aqua(), i = a?.item(this.selected); if (a && i) this.rotate(a, i, i.turn + by); } }

  rotate(a: Aquarium, i: Item, turn: number) {
    const d = turn - i.turn, c = Math.cos(d), s = Math.sin(d), riders = i.type === 'hardscape' ? a.riders(i.id) : [];
    a.update(i.id, { turn }); for (const r of riders) { const x = r.x - i.x, z = r.z - i.z; a.update(r.id, { x: i.x + x * c + z * s, z: i.z - x * s + z * c, turn: r.turn + d }); }
  }
  resize(a: Aquarium, i: Item, scale: number) {
    const k = scale / i.scale, riders = i.type === 'hardscape' ? a.riders(i.id) : [];
    a.update(i.id, { scale }); for (const r of riders) a.update(r.id, { x: i.x + (r.x - i.x) * k, y: i.y + (r.y - i.y) * k, z: i.z + (r.z - i.z) * k });
  }

  private spot(a: Aquarium, type: Item['type'], kind: string, ignore?: number): THREE.Vector3 | null {
    const p = type === 'plant' ? PLANTS[plantIndex(kind)] : undefined, hit = p?.floating ? a.surfacePoint(this.ray.ray) : a.pointAt(this.ray, !!p?.epiphyte, ignore); if (!hit) return null;
    const mx = a.dims.w / 2 - 0.2, mz = a.dims.d / 2 - 0.2, x = THREE.MathUtils.clamp(hit.x, -mx, mx), z = THREE.MathUtils.clamp(hit.z, -mz, mz);
    return new THREE.Vector3(x, p?.epiphyte && hit.y > a.restY('airstone', '', x, z) + 0.05 ? hit.y - 0.02 : a.restY(type, kind, x, z, ignore), z);
  }

  private hover(e: PointerEvent) {
    const a = this.aqua(), p = this.placing; if (!a || !p) return; this.aim(e); const at = this.spot(a, p.type, p.kind);
    if (!at) { this.hideGhost(); return; }
    if (p.type === 'plant') a.preview = { item: { id: -1, kind: p.kind, seed: p.seed, x: at.x, y: at.y, z: at.z, turn: p.turn }, size: PLANTS[plantIndex(p.kind)].startSize * p.scale, health: 1 };
    else if (p.type === 'hardscape') {
      if (!this.ghost) { this.ghost = new THREE.Mesh(hardscapeGeometry(p.kind, p.seed), a.materials.for(p.kind)); this.ghost.castShadow = this.ghost.receiveShadow = true; this.stage.scene.add(this.ghost); }
      this.ghost.visible = true; this.ghost.position.copy(at); this.ghost.rotation.y = p.turn; this.ghost.scale.setScalar(p.scale);
    }
    this.circle(at, p.type === 'plant' ? PLANTS[plantIndex(p.kind)].radius * 0.6 * p.scale : p.type === 'airstone' ? 0.3 : this.reach(this.ghost!) * p.scale);
  }
  private reach(m: THREE.Mesh) { const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox!; return Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z) * 0.92; }
  private circle(at: THREE.Vector3, r: number) { this.ring.visible = true; this.ring.position.set(at.x, at.y + 0.08, at.z); this.ring.scale.set(r, 1, r); }
  private hideGhost() { this.ring.visible = false; if (this.ghost) this.ghost.visible = false; const a = this.aqua(); if (a) a.preview = null; }
  private dropGhost() { this.ring.visible = false; this.ghost?.removeFromParent(); this.ghost = null; }

  private pressed = (e: PointerEvent) => {
    const a = this.aqua(); if (!a || !this.enabled || e.button !== 0 || !e.isPrimary) return;
    const item = this.placing ? null : a.pickItem(this.aim(e))?.id ?? null; this.down = { x: e.clientX, y: e.clientY, item, moved: false };
    if (item !== null && item === this.selected && a.pickAnimal(this.ray.ray) === null) {
      const i = a.item(item)!, at = i.type === 'plant' && PLANTS[plantIndex(i.kind)].floating ? a.surfacePoint(this.ray.ray) : a.pointAt(this.ray, false);
      if (at) { this.drag = { id: item, dx: i.x - at.x, dz: i.z - at.z, riders: i.type === 'hardscape' ? a.riders(item).map((r) => ({ id: r.id, ox: r.x - i.x, oy: r.y - i.y, oz: r.z - i.z })) : [] }; this.stage.controls.enabled = false; this.canvas.setPointerCapture(e.pointerId); }
    }
  };

  private moved = (e: PointerEvent) => {
    const a = this.aqua(); if (!a || !this.enabled) return; this.last = e;
    if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 5) this.down.moved = true;
    if (this.drag && this.down?.moved) {
      const i = a.item(this.drag.id); if (!i) return; this.on.moving(true); this.aim(e);
      const epi = i.type === 'plant' && PLANTS[plantIndex(i.kind)].epiphyte;
      if (epi) { const at = this.spot(a, i.type, i.kind, i.id); if (at) a.update(i.id, { x: at.x, y: at.y, z: at.z }); return; }
      const at = i.type === 'plant' && PLANTS[plantIndex(i.kind)].floating ? a.surfacePoint(this.ray.ray) : a.pointAt(this.ray, false); if (!at) return;
      const x = at.x + this.drag.dx, z = at.z + this.drag.dz; a.update(i.id, { x, z }); a.update(i.id, { y: a.restY(i.type, i.kind, i.x, i.z, i.id) });
      for (const r of this.drag.riders) a.update(r.id, { x: i.x + r.ox, y: i.y + r.oy, z: i.z + r.oz });
    } else if (this.placing) this.hover(e);
    else if (!this.down) { const r = this.aim(e); this.canvas.style.cursor = a.pickAnimal(r.ray) !== null ? 'pointer' : this.selected !== null && a.pickItem(r)?.id === this.selected ? 'grab' : ''; }
  };

  private released = (e: PointerEvent) => {
    const a = this.aqua(), d = this.down; this.down = null; const dragged = this.drag; this.drag = null;
    if (dragged) { this.stage.controls.enabled = this.stage.mode === 'free'; this.on.moving(false); }
    if (!a || !d || d.moved || !this.enabled) return;
    if (this.placing) {
      const p = this.placing; this.aim(e); const at = this.spot(a, p.type, p.kind); if (!at) return;
      if (!a.add({ type: p.type, kind: p.kind, seed: p.seed, x: at.x, y: at.y, z: at.z, turn: p.turn, scale: p.scale })) { this.on.full(); return; }
      this.dropGhost(); a.preview = null; p.seed = p.type === 'hardscape' ? (p.seed + 1) % 6 : (Math.random() * 1e4) | 0; p.turn = Math.random() * 6.28; this.on.placed(); return;
    }
    this.aim(e); const fish = a.pickAnimal(this.ray.ray); if (fish !== null) { this.on.fish(fish); return; }
    if (d.item !== null) this.on.item(d.item); else { this.on.item(null); this.on.fish(null); }
  };

  /** Keeps the selection ring under the selected object. */
  frame() {
    const a = this.aqua(); if (!a || this.placing) return; const i = this.selected === null ? undefined : a.item(this.selected); if (!i) { this.ring.visible = false; return; }
    const f = a.frame, size = i.type === 'plant' && f ? f.plants[i.slot! * 16 + 5] : i.scale, r = i.type === 'plant' ? PLANTS[plantIndex(i.kind)].radius * Math.max(0.3, size) * 0.8 : i.type === 'airstone' ? 0.32 : this.reach(a.mesh(i.id) as THREE.Mesh) * i.scale;
    this.circle(new THREE.Vector3(i.x, i.y, i.z), r);
  }
}
