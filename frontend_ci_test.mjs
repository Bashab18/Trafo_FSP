import { existsSync, readFileSync, readdirSync } from 'node:fs';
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

const viewScripts = [];
function collectJs(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) collectJs(path);
    else if (entry.name.endsWith('.js')) viewScripts.push(path);
  }
}
collectJs(join(root, 'js'));
const source = readFileSync(join(root, 'index.html'), 'utf8') + scripts
  .filter(s => !/^https?:\/\//i.test(s))
  .map(s => readFileSync(join(root, s), 'utf8')).join('\n') +
  viewScripts.map(path => readFileSync(path, 'utf8')).join('\n');
for (const pattern of [/BEGIN (?:RSA|OPENSSH) PRIVATE KEY/, /ghp_[A-Za-z0-9]{20,}/, /sk-[A-Za-z0-9]{20,}/]) {
  if (pattern.test(source)) throw new Error(`Potential secret pattern found: ${pattern}`);
}
if (!html.includes('aria-live="polite"')) throw new Error('Missing live-region accessibility affordance');
if (!html.includes('id="login-form"')) throw new Error('Login form is missing');
if (!source.includes("text.textContent = String(msg ?? '')")) throw new Error('Toast rendering is not text-safe');
if (!source.includes('${esc(p.title)}') || !source.includes('${esc(t.tagNumber)}')) throw new Error('Stored project/transformer fields are not escaped');
if (!source.includes('FspIntelligence') || !source.includes('765 kV Indian equipment')) throw new Error('Engineering fool-proofing rules are not wired into the frontend');
const escSource = source.match(/function esc\(v\) \{[\s\S]*?\n\}/)?.[0];
if (!escSource) throw new Error('HTML escape helper is missing');
const esc = Function(`${escSource}; return esc;`)();
if (esc('<img src=x onerror=alert(1)>') !== '&lt;img src=x onerror=alert(1)&gt;') throw new Error('HTML escape regression');
console.log(`Frontend static checks: PASS (${scripts.length} script assets, secret scan, accessibility markers)`);
