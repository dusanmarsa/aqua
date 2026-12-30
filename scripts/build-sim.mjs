// Compiles the Blood simulation core to WebAssembly and generates the matching TypeScript layout.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const local = join(homedir(), '.blood/bin/blood');
const blood = process.env.BLOOD ?? (existsSync(local) ? local : 'blood');
const out = join(root, 'src/sim');
mkdirSync(out, { recursive: true });

const run = (...args) => execFileSync(blood, args, { cwd: join(root, 'sim'), stdio: 'inherit' });
run('check');
run('build', 'aqua.root', '-o', join(out, 'aqua.wasm'), '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown');

const layout = readFileSync(join(root, 'sim/layout.blood'), 'utf8');
const lines = ['// Generated from sim/layout.blood by `npm run build:sim`. Do not edit.', ''];
let doc = '';
for (const line of layout.split('\n')) {
  if (line.startsWith('/// ')) doc = line.slice(4);
  else if (line.startsWith('// ')) lines.push('', line);
  const m = line.match(/^pub const (\w+): u64 = (\d+)$/);
  if (m) {
    if (doc) lines.push(`/** ${doc} */`);
    lines.push(`export const ${m[1]} = ${m[2]};`);
  }
  if (!line.startsWith('/// ')) doc = '';
}
writeFileSync(join(out, 'layout.ts'), lines.join('\n') + '\n');
console.log(`aqua.wasm ${(statSync(join(out, 'aqua.wasm')).size / 1024).toFixed(1)} KB, layout.ts written`);
