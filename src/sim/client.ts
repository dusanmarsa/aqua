import wasmUrl from './aqua.wasm?url';
import { speciesTable } from '../data/species';
import { plantTable } from '../data/plants';
import { MOTION_CAP, type FrameMsg, type FromWorker, type SimState, type ToWorker } from './protocol';

/** Page-side handle on the simulation worker. */
export class SimClient {
  private worker: Worker;
  private busy = false;
  private owed = 0;
  private sent = 0;
  /** Motion time, in seconds, that has been asked for but has not arrived. */
  ahead = 0;
  private waiting = new Map<number, (s: SimState) => void>();
  private nextId = 1;
  latest: FrameMsg | null = null;
  onFrame: (f: FrameMsg) => void = () => {};
  onSkip: (done: number, total: number) => void = () => {};
  onError: (message: string) => void = (m) => console.error('simulation:', m);

  private constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  }

  static async start(state: SimState): Promise<SimClient> {
    const c = new SimClient();
    const wasm = await (await fetch(wasmUrl)).arrayBuffer();
    await new Promise<void>((ok, fail) => {
      c.worker.onerror = (e) => fail(new Error(e.message || 'The simulation worker failed to start'));
      c.worker.onmessage = (e: MessageEvent<FromWorker>) => {
        if (e.data.t === 'ready') ok();
        else if (e.data.t === 'error') fail(new Error(e.data.message));
      };
      c.send({ t: 'init', wasm, sp: speciesTable(), ps: plantTable(), state });
    });
    c.worker.onmessage = (e: MessageEvent<FromWorker>) => c.receive(e.data);
    return c;
  }

  private receive(m: FromWorker) {
    switch (m.t) {
      case 'frame': this.busy = false; this.latest = m; this.onFrame(m); break;
      case 'skip': this.onSkip(m.done, m.total); break;
      case 'snapshot': this.waiting.get(m.id)?.(m.state); this.waiting.delete(m.id); break;
      case 'error': this.busy = false; this.onError(m.message); break;
    }
  }

  send(m: ToWorker) { this.worker.postMessage(m); }

  /** Asks for the next frame. If the worker is still busy, the time is carried over. */
  tick(dt: number, speed: number, pace: number) {
    const rate = Math.min(speed, MOTION_CAP);
    this.owed = Math.min(this.owed + dt, 0.12);
    if (!this.busy) {
      this.busy = true;
      this.send({ t: 'frame', dt: this.owed, speed, pace });
      this.sent = this.owed * rate;
      this.owed = 0;
    }
    this.ahead = this.sent + this.owed * rate;
  }

  snapshot(): Promise<SimState> {
    const id = this.nextId++;
    return new Promise((ok) => { this.waiting.set(id, ok); this.send({ t: 'snapshot', id }); });
  }

  dispose() { this.worker.terminate(); }
}
