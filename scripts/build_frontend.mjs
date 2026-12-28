import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url);
const output = new URL('../frontend-dist/', import.meta.url);
const files = [
  'index.html',
  '_headers',
  'manifest.webmanifest',
  'styles.css',
  'styles.enterprise.css',
  'styles.csp.css',
  'sw.js',
];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of files) await cp(new URL(`../${file}`, import.meta.url), new URL(file, output));
await cp(new URL('../js', import.meta.url), new URL('js', output), { recursive: true });
console.log('Frontend bundle ready in frontend-dist/');
