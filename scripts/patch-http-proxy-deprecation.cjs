/**
 * http-proxy@1.18.x usa util._extend (DEP0060 en Node 20+).
 * Sustituye por Object.assign (misma firma) para silenciar el warning en ng serve.
 */
const fs = require('fs');
const path = require('path');

const roots = [
  path.join(__dirname, '..', 'node_modules', 'http-proxy'),
  path.join(
    __dirname,
    '..',
    'node_modules',
    'webpack-dev-server',
    'node_modules',
    'http-proxy'
  ),
];

const relFiles = [
  path.join('lib', 'http-proxy', 'common.js'),
  path.join('lib', 'http-proxy', 'index.js'),
];

let patched = 0;
for (const root of roots) {
  for (const rel of relFiles) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    const next = src.replace(/require\(['"]util['"]\)\._extend/g, 'Object.assign');
    if (next !== src) {
      fs.writeFileSync(file, next);
      patched += 1;
    }
  }
}

if (patched) {
  console.log(`[patch-http-proxy] replaced util._extend → Object.assign (${patched} file(s))`);
}
