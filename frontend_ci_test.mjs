import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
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
if ((html.match(/<script(?:\s|>)/g) || []).length !== (html.match(/<\/script>/g) || []).length) throw new Error('Unclosed frontend script tag');
if (!html.includes("connect-src 'self' https://transformer-fsp-api.onrender.com")) throw new Error('Live API blocked by content security policy');
if (html.includes('admin@tfsp.com') || html.includes('hq@tfsp.com') || html.includes('eng@tfsp.com')) throw new Error('Browser demo credentials remain published');
if (!html.includes('transformer-fsp-api.onrender.com/portal')) throw new Error('Live account portal link is missing');
if (!source.includes("text.textContent = String(msg ?? '')")) throw new Error('Toast rendering is not text-safe');
if (!source.includes('${esc(p.title)}') || !source.includes('${esc(t.tagNumber)}')) throw new Error('Stored project/transformer fields are not escaped');
if (!source.includes('FspIntelligence') || !source.includes('765 kV Indian equipment')) throw new Error('Engineering fool-proofing rules are not wired into the frontend');
const escSource = source.match(/function esc\(v\) \{[\s\S]*?\n\}/)?.[0];
if (!escSource) throw new Error('HTML escape helper is missing');
const esc = Function(`${escSource}; return esc;`)();
if (esc('<img src=x onerror=alert(1)>') !== '&lt;img src=x onerror=alert(1)&gt;') throw new Error('HTML escape regression');
const isolatedAuth = runInNewContext(readFileSync(join(root, 'js/auth.js'), 'utf8') + '\nAuth', {});
if ((await isolatedAuth.login('admin@tfsp.com', 'anything')).ok !== false) throw new Error('Insecure browser context accepted login');
let insecureHashRejected = false;
try { await isolatedAuth.hashPassword('test'); } catch { insecureHashRejected = true; }
if (!insecureHashRejected) throw new Error('Password hashing fell back to plaintext');
execFileSync(process.execPath, [join(root, 'scripts/build_frontend.mjs')], { cwd: root });
if (existsSync(join(root, 'frontend-dist/autologin.html'))) throw new Error('Auto-login page was published');
const headers = readFileSync(join(root, 'frontend-dist/_headers'), 'utf8');
if (!headers.includes("frame-ancestors 'none'") || !headers.includes('X-Frame-Options: DENY')) throw new Error('Clickjacking protection missing from Pages bundle');
console.log(`Frontend static checks: PASS (${scripts.length} script assets, secret scan, accessibility markers)`);
