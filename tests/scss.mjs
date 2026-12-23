// Compares ternts' SCSS with dart-sass: node tests/scss.mjs [--sass DIR] FILE.scss...
// (DIR: a node_modules/sass). Both outputs are compared with whitespace and equal forms unified.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
const args = process.argv.slice(2);
let dir = 'sass';
if (args[0] === '--sass') { dir = path.resolve(args[1]); args.splice(0, 2); }
const sass = createRequire(import.meta.url)(dir);
const bin = process.env.TERNTS || path.join(import.meta.dirname, '..', 'ternts');
const norm = (s) => s.replace(/@charset "UTF-8";|\uFEFF/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/'/g, '"').replace(/\s+/g, ' ').replace(/ ?([{};:,>()+~/]) ?/g, '$1').replace(/;+}/g, '}').replace(/url\("([^"]*)"\)/g, 'url($1)').replace(/(^|[^\d])0\./g, '$1.')
  .replace(/=("?)([\w-]+)\1\]/g, '=$2]').replace(/,calc\(([^()]*)\)/g, ',$1')
  .replace(/\\([0-9a-fA-F]{2,6}) ?/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/}/g, '}\n').replace(/;(?=@|\.)/g, ';\n').trim()
  .replace(/(^|[{}\n])([^{}@\n]+)(?=\{)/g, (_, h, sel) => h + sel.split(/,(?![^(]*\))/).sort().join());   // (a selector list's order says nothing)
let bad = 0;
for (const f of args) {
  let want, got;
  try { want = norm(sass.compile(f, { logger: sass.Logger?.silent, quietDeps: true, loadPaths: [] }).css); } catch (e) { want = 'error: ' + e.message.split('\n')[0]; }
  const r = spawnSync(bin, ['--scss', f], { encoding: 'utf8' });
  got = r.status === 0 ? norm(r.stdout) : 'error: ' + r.stderr;
  if (want === got) continue;
  bad++;
  const a = want.split('\n'), b = got.split('\n');
  const k = a.findIndex((l, i) => l !== b[i]);
  console.log(`${f}: line ${k + 1}\n  sass:   ${a[k]}\n  ternts: ${b[k]}`);
}
console.log(`${args.length - bad} of ${args.length} the same`);
process.exit(bad ? 1 : 0);
