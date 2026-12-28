import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const files = ['index.html', ...execFileSync('rg', ['--files', 'js', '-g', '*.js'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean)];
const styles = new Map();
const stylePattern = /\sstyle\s*=\s*"([^"]*)"/gi;
for (const file of files) {
  for (const match of readFileSync(file, 'utf8').matchAll(stylePattern)) {
    if (match[1].includes('${')) continue;
    const hash = createHash('sha1').update(match[1]).digest('hex').slice(0, 10);
    styles.set(match[1], `csp-style-${hash}`);
  }
}

function extractTag(tag) {
  const style = tag.match(/\sstyle\s*=\s*"([^"]*)"/i);
  if (!style) return tag;
  if (style[1].includes('${')) return tag.replace(style[0], ` data-csp-style="${style[1]}"`);
  const className = styles.get(style[1]);
  let result = tag.replace(style[0], '');
  const classAttr = result.match(/\sclass\s*=\s*"([^"]*)"/i);
  if (classAttr) result = result.replace(classAttr[0], ` class="${classAttr[1]} ${className}"`);
  else result = result.replace(/^(<[^\s/>]+)/, `$1 class="${className}"`);
  return result;
}

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const transformed = source.replace(/<[A-Za-z][^>]*>/g, extractTag)
    .replace(stylePattern, (_, declaration) => ` data-csp-style="${declaration}"`);
  if (transformed !== source) writeFileSync(file, transformed, 'utf8');
}

const css = [...styles.entries()].map(([declaration, className]) => `.${className}{${declaration}}`).join('\n');
writeFileSync('styles.csp.css', `/* Extracted static inline declarations. */\n${css}\n`, 'utf8');
console.log(`Extracted ${styles.size} static inline style declarations.`);
