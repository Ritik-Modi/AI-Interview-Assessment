// Bundles the executor service into executor/dist/ for the VM.
// Dependencies stay external (executor/package.json lists them); the harness
// files sit next to the bundle because backend.ts reads them at runtime.
import { build } from 'esbuild';
import fs from 'node:fs';

fs.rmSync('executor/dist', { recursive: true, force: true });
await build({
  entryPoints: ['executor/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  outfile: 'executor/dist/server.mjs',
});
fs.cpSync('executor/harness', 'executor/dist/harness', { recursive: true });
fs.copyFileSync('executor/package.json', 'executor/dist/package.json');
console.log('built executor/dist/server.mjs');
