// Picks the starting graphics quality: a short timed drawing test, read together with what the browser says about the device.
import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';
import { QUALITY, type QualityId } from './types';
import { pref, setPref } from '../store';

const { Fn, Loop, uniform, uv, vec3, vec4, float, sin, dot, fract } = tsl;

const SIZE = 512, STEPS = 4000, ROUNDS = 4, LIMIT = 2500;

interface Gpu { name: string; software: boolean; webgpu: boolean }
interface Nav extends Navigator { deviceMemory?: number; userAgentData?: { mobile: boolean } }

function identify(renderer: THREE.WebGPURenderer): Gpu {
  const b = renderer.backend as unknown as { isWebGPUBackend?: boolean; device?: { adapterInfo?: { vendor: string; architecture: string; description: string; isFallbackAdapter?: boolean } }; gl?: WebGL2RenderingContext };
  let name = '', fallback = false;
  if (b.isWebGPUBackend) { const i = b.device?.adapterInfo; if (i) { name = `${i.vendor} ${i.architecture} ${i.description}`.trim(); fallback = !!i.isFallbackAdapter; } }
  else if (b.gl) { const x = b.gl.getExtension('WEBGL_debug_renderer_info'); name = String(b.gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : b.gl.RENDERER)); }
  return { name, software: fallback || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name), webgpu: !!b.isWebGPUBackend };
}

/** Milliseconds the graphics card needs for a fixed amount of shading, without the cost of reading it back. */
async function shadingTime(renderer: THREE.WebGPURenderer): Promise<number> {
  const steps = uniform(1, 'int') as N, material = new THREE.MeshBasicNodeMaterial(), target = new THREE.RenderTarget(SIZE, SIZE, { depthBuffer: false });
  material.colorNode = Fn(() => {
    const p = vec3(uv(), 0.5).toVar(), sum = float(0).toVar();
    Loop(steps, () => { p.assign(fract(p.mul(1.7).add(sin(p.yzx.mul(3.1))))); sum.addAssign(dot(p, vec3(0.3, 0.5, 0.2))); });
    return vec4(vec3(fract(sum)), 1);
  })();
  const quad = new THREE.QuadMesh(material);
  const time = async (n: number) => {
    steps.value = n; const t = performance.now(), before = renderer.getRenderTarget();
    renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(before);
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1); return performance.now() - t;
  };
  try {
    await time(1); // Compiles the shader.
    // A tenth of the work first, so a weak card is recognised without making it do all of it.
    const taste = (await time(STEPS / 10)) - (await time(1)); if (taste > 60) return taste * 10;
    let idle = Infinity, busy = Infinity;
    // The best round counts: the first ones often run before the card has left its power-saving clock.
    for (let i = 0; i < ROUNDS; i++) { idle = Math.min(idle, await time(1)); busy = Math.min(busy, await time(STEPS)); if (busy > 120) break; }
    return Math.max(0.1, busy - idle);
  } finally { target.dispose(); material.dispose(); }
}

/** Frame time per million pixels, as a share of the shading time. Measured on an Apple M1 Pro with the starter tank. */
const COST = { webgpu: { high: 0.26, medium: 0.12 }, webgl: { high: 0.38, medium: 0.2 } };
/** Longest acceptable estimate in milliseconds. `Stage.adapt` brings a frame of this length up to speed in two steps. */
const FRAME = 30;

function pick(gpu: Gpu, shading: number): QualityId {
  const nav = navigator as Nav, memory = nav.deviceMemory ?? 8, cost = COST[gpu.webgpu ? 'webgpu' : 'webgl'];
  // The whole screen counts, because observation mode fills it.
  const frame = (id: 'high' | 'medium') => { const r = Math.min(window.devicePixelRatio, QUALITY[id].pixelRatio); return (shading * cost[id] * screen.width * screen.height * r * r) / 1e6; };
  if (memory <= 2 || frame('medium') > FRAME) return 'low';
  // High has far more shader code. WebGL2, phones and small processors take too long to compile it.
  const phone = nav.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(nav.userAgent);
  if (!gpu.webgpu || phone || memory <= 4 || (nav.hardwareConcurrency ?? 8) <= 4) return 'medium';
  return frame('high') > FRAME ? 'medium' : 'high';
}

/** The recommended quality. The answer is kept, so the test runs again only when the graphics card or screen changes. */
export async function recommend(renderer: THREE.WebGPURenderer): Promise<QualityId> {
  const gpu = identify(renderer); if (gpu.software) return 'low';
  const key = [1, gpu.webgpu, gpu.name, screen.width, screen.height, window.devicePixelRatio].join('|');
  const known = pref<{ key: string; id: QualityId } | null>('detected', null); if (known?.key === key && known.id in QUALITY) return known.id;
  try {
    const shading = await Promise.race([shadingTime(renderer), new Promise<null>((r) => setTimeout(() => r(null), LIMIT))]);
    // A hidden tab is throttled, so its timing says little about the card: start safe and test again next time.
    if (shading === null || document.hidden) return gpu.webgpu ? 'medium' : 'low';
    const id = pick(gpu, shading); setPref('detected', { key, id }); return id;
  } catch (e) { console.warn('The graphics check failed', e); return 'medium'; }
}
