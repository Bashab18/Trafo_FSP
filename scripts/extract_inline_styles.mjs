import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
function collect(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? collect(path) : entry.name.endsWith('.js') ? [path] : [];
  });
}

// Keep existing rules, since their declarations are no longer present in the templates.
const cssPath = join(root, 'styles.csp.css');
let css = readFileSync(cssPath, 'utf8');
const rules = new Set([...css.matchAll(/\.csp-style-([a-f0-9]{10})\s*\{/g)].map(match => match[1]));
const sources = [join(root, 'index.html'), ...collect(join(root, 'js'))];
for (const file of sources) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)) {
    const declaration = match[1];
    if (declaration.includes('${')) continue;
    const hash = createHash('sha1').update(declaration).digest('hex').slice(0, 10);
    if (!rules.has(hash)) {
      css += `\n.csp-style-${hash}{${declaration}}\n`;
      rules.add(hash);
    }
  }
}
const missing = new Set();
for (const file of sources) {
  for (const match of readFileSync(file, 'utf8').matchAll(/\bcsp-style-([a-f0-9]{10})\b/g)) {
    if (!rules.has(match[1])) missing.add(match[1]);
  }
}
if (missing.size) throw new Error(`Missing extracted CSS rules: ${[...missing].join(', ')}`);
if (css !== readFileSync(cssPath, 'utf8')) {
  if (process.argv.includes('--check')) throw new Error('Extracted CSS is out of date');
  writeFileSync(cssPath, css);
}
console.log(`Extracted CSS verified (${rules.size} rules).`);
