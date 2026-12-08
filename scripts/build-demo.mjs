import { build } from 'esbuild';

await build({
  entryPoints: ['demo/entry.ts'],
  outfile: 'demo/bundle.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  logLevel: 'warning',
});

console.log('demo bundle written to demo/bundle.mjs');
