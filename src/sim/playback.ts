import * as L from './layout';
import type { FrameMsg } from './protocol';

/** Longest guess past the newest frame, in seconds, before motion waits for the simulation. */
const GUESS = 0.05;
const SMOOTH = [L.F_X, L.F_Y, L.F_Z, L.F_PITCH, L.F_UX, L.F_UY, L.F_UZ, L.F_AMP, L.F_BEND, L.F_TRAIL, L.F_FIN, L.F_BITE];
const PHASE = Math.PI * 2 * 64;
const near = (d: number, turn: number) => d - turn * Math.round(d / turn);

/**
 * Plays the simulation back at the pace of the display. Frames arrive from the worker late and at uneven intervals;
 * drawing them as they come makes the animals stutter. This stays a fraction of a frame behind and blends between them.
 */
export class Playback {
  private frames: FrameMsg[] = [];
  private lag = 0.02; private delay = 0.02; private head = -Infinity;
  /** The animals and the food as they should be drawn now. */
  fish: Float64Array | null = null; food: Float64Array | null = null;

  push(f: FrameMsg) {
    const q = this.frames, last = q[q.length - 1];
    if (last && f.w[L.W_TIME] <= last.w[L.W_TIME]) q[q.length - 1] = f; else q.push(f);
    if (q.length > 6) q.shift();
  }

  /** `ahead` is the motion time that was asked for but has not arrived yet. */
  advance(dt: number, ahead: number) {
    const q = this.frames, n = q.length; if (!n) return;
    const newest = q[n - 1], time = (i: number) => q[i].w[L.W_TIME];
    if (ahead > 0) { this.lag = Math.max(ahead, this.lag + (ahead - this.lag) * (1 - Math.exp(-dt * 0.5))); this.delay += (this.lag * 1.1 - this.delay) * (1 - Math.exp(-dt * 3)); }
    this.head = Math.max(this.head, time(n - 1) + ahead - this.delay);
    let i = n - 2; while (i > 0 && time(i) > this.head) i--;
    if (!this.fish || !this.food) { this.fish = newest.fish.slice(); this.food = newest.food.slice(); } else { this.fish.set(newest.fish); this.food.set(newest.food); }
    if (i < 0) return;
    const a = q[i], b = q[i + 1], span = time(i + 1) - time(i), k = Math.min(1 + GUESS / span, Math.max(0, (this.head - time(i)) / span));
    this.blend(a.fish, b.fish, k); this.blendFood(a.food, b.food, k);
  }

  private blend(a: Float64Array, b: Float64Array, k: number) {
    const o = this.fish!;
    for (let s = 0; s < o.length; s += L.F_STRIDE) {
      // An animal that has just arrived, or has moved to another surface, has nothing to blend from.
      const id = o[s + L.F_ID]; if (o[s + L.F_ALIVE] === 0 || a[s + L.F_ID] !== id || b[s + L.F_ID] !== id || a[s + L.F_SURF] !== b[s + L.F_SURF]) continue;
      if (Math.abs(a[s + L.F_X] - b[s + L.F_X]) + Math.abs(a[s + L.F_Y] - b[s + L.F_Y]) + Math.abs(a[s + L.F_Z] - b[s + L.F_Z]) > 2) continue;
      for (const f of SMOOTH) o[s + f] = a[s + f] + (b[s + f] - a[s + f]) * k;
      o[s + L.F_YAW] = a[s + L.F_YAW] + near(b[s + L.F_YAW] - a[s + L.F_YAW], Math.PI * 2) * k;
      o[s + L.F_PHASE] = a[s + L.F_PHASE] + near(b[s + L.F_PHASE] - a[s + L.F_PHASE], PHASE) * k;
    }
  }

  private blendFood(a: Float64Array, b: Float64Array, k: number) {
    const o = this.food!;
    for (let s = 0; s < o.length; s += L.FD_STRIDE) {
      if (o[s] === 0 || a[s + L.FD_SEED] !== o[s + L.FD_SEED] || b[s + L.FD_SEED] !== o[s + L.FD_SEED]) continue;
      for (const f of [L.FD_X, L.FD_Y, L.FD_Z]) o[s + f] = a[s + f] + (b[s + f] - a[s + f]) * k;
    }
  }
}
