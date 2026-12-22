import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1].split('?')[0]);
if (!scripts.length) throw new Error('No frontend scripts found in index.html');
for (const script of scripts) {
  if (/^https?:\/\//i.test(script)) continue;
  if (!existsSync(join(root, script))) throw new Error(`Missing frontend asset: ${script}`);
}

const source = readFileSync(join(root, 'index.html'), 'utf8') + scripts
  .filter(s => !/^https?:\/\//i.test(s))
  .map(s => readFileSync(join(root, s), 'utf8')).join('\n');
for (const pattern of [/BEGIN (?:RSA|OPENSSH) PRIVATE KEY/, /ghp_[A-Za-z0-9]{20,}/, /sk-[A-Za-z0-9]{20,}/]) {
  if (pattern.test(source)) throw new Error(`Potential secret pattern found: ${pattern}`);
}
if (!html.includes('aria-live="polite"')) throw new Error('Missing live-region accessibility affordance');
if (!html.includes('id="login-form"')) throw new Error('Login form is missing');
console.log(`Frontend static checks: PASS (${scripts.length} script assets, secret scan, accessibility markers)`);
