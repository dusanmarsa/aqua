import { render } from 'preact';
import '@fontsource-variable/hanken-grotesk';
import './ui/style.css';
import { Session } from './session';
import { App } from './ui/app';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const session = new Session();
render(<App s={session} />, document.getElementById('app')!);
document.getElementById('boot')?.remove();
void session.boot(canvas);

if (import.meta.env.DEV) {
  const times: number[] = []; let last = 0; const tick = (t: number) => { times.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  Object.assign(window, { s: session, times, frames: () => (session.loading.value === null ? 99 : 0) });
  Object.defineProperties(window, { aqua: { get: () => session.aqua }, stage: { get: () => session.stage } });
}
