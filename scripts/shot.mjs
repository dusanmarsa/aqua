// Dev tool: opens the app in the installed Chrome, runs optional page code, and saves screenshots.
// node scripts/shot.mjs <outDir> '<query>' name[:js] ...
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const [out, query, ...steps] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', ...(process.env.FREE ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const page = await browser.newPage({ viewport: { width: +(process.env.W ?? 1440), height: +(process.env.H ?? 810) }, deviceScaleFactor: +(process.env.DPR ?? 1) });
const seen = new Map();
const log = (s) => { const k = s.slice(0, 1200), n = seen.get(k) ?? 0; seen.set(k, n + 1); if (!n) console.log(k); };
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || process.env.V) log(`[${m.type()}] ${m.text()}`); });
let crash; const crashed = new Promise((r) => { crash = r; });
page.on('pageerror', (e) => { log('[pageerror] ' + (e.stack ?? e)); crash('page error before first frames'); });
const t0 = Date.now();
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/${query}`);
const failed = await Promise.race([crashed, page.waitForFunction(() => window.frames instanceof Function && window.frames() > 30, null, { timeout: 40000 }).then(() => 0, () => 'timeout waiting for frames')]);
if (failed) { console.log('FAILED:', failed); await page.screenshot({ path: `${out}/failed.png` }); await browser.close(); process.exit(1); }
console.log('ready after', Date.now() - t0, 'ms');
for (const s of steps) {
  const i = s.indexOf(':'), name = i < 0 ? s : s.slice(0, i), js = i < 0 ? '' : s.slice(i + 1);
  if (js) { try { const r = await page.evaluate(`(async()=>{${js}})()`); if (r !== undefined) console.log(name, JSON.stringify(r)); } catch (e) { console.log(name, 'FAILED', e.message); } }
  if (!name.startsWith('_')) await page.screenshot({ path: `${out}/${name}.png` });
}
for (const [k, n] of seen) if (n > 1) console.log(`x${n}`, k.slice(0, 90));
await browser.close();
