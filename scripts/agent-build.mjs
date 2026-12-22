// Bundles the voice worker into agent/dist/ for the voice VM (infra/agent/).
// App code (lib/, the round engine) is bundled in; npm packages stay
// external and are installed on the VM from agent/package.json. The build
// fails if the bundle needs a package that agent/package.json doesn't list.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.rmSync('agent/dist', { recursive: true, force: true });
const result = await build({
  entryPoints: ['agent/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  // 'server-only' throws outside React Server Components; the worker is server code.
  // 'next/server' is only used for after() in lib/analytics/server.ts; the worker has no
  // request scope, so a stub keeps the whole Next package out of the VM.
  alias: {
    'server-only': path.resolve('test/server-only-stub.ts'),
    'next/server': path.resolve('agent/next-server-stub.ts'),
  },
  outfile: 'agent/dist/main.mjs',
  metafile: true,
  logLevel: 'warning',
});

const pkg = JSON.parse(fs.readFileSync('agent/package.json', 'utf8'));
const listed = new Set(Object.keys(pkg.dependencies));
const packageName = (spec) =>
  spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
const needed = new Set();
for (const output of Object.values(result.metafile.outputs)) {
  for (const imp of output.imports) {
    if (imp.external && !imp.path.startsWith('node:')) needed.add(packageName(imp.path));
  }
}
const missing = [...needed].filter((p) => !listed.has(p));
if (missing.length) {
  console.error(`agent/package.json is missing: ${missing.join(', ')}`);
  process.exit(1);
}

// Keep versions in step with the root package.json.
const root = JSON.parse(fs.readFileSync('package.json', 'utf8')).dependencies;
for (const name of listed) {
  if (root[name] && root[name] !== pkg.dependencies[name]) {
    console.error(
      `${name}: agent/package.json has ${pkg.dependencies[name]}, root has ${root[name]}`,
    );
    process.exit(1);
  }
}
fs.copyFileSync('agent/package.json', 'agent/dist/package.json');
console.log(`built agent/dist/main.mjs (externals: ${[...needed].sort().join(', ')})`);
