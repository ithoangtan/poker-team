import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const walk = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [`${dir}${e.name}`]));
const files = ['index.html', 'icon.svg', 'app.webmanifest', ...['css/', 'js/', 'vendor/', 'img/'].flatMap(walk)].filter((f) => !/LICENSE|\.DS_Store/.test(f)).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
const stamp = hash.digest('hex').slice(0, 12);
const template = readFileSync(new URL('tools/sw.template.js', root), 'utf8');
const output = template.replace('__STAMP__', stamp).replace('__FILES__', JSON.stringify(['./', ...files], null, 2));
if (process.argv.includes('--check')) {
  if (readFileSync(new URL('sw.js', root), 'utf8') !== output) { console.error('sw.js cũ, chạy: npm run stamp'); process.exit(1); }
} else writeFileSync(new URL('sw.js', root), output);
console.log(stamp, files.length, 'tệp');
