// cuts.mjs FILE-OR-DIR... [--most N]: half-typed code. Every file cut off at up to N places, and with a piece missing there.
// An error message is right; a crash isn't (in `ternts serve` it would take the server with it). Prints one of each kind.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { transpiler } = createRequire(import.meta.url)('../js/wasm.cjs');
const args = process.argv.slice(2), i = args.indexOf('--most'), MOST = i < 0 ? 60 : Number(args.splice(i, 2)[1]);
const files = [];
const add = (p) => { if (fs.statSync(p).isDirectory()) { for (const f of fs.readdirSync(p)) if (f !== 'node_modules') add(path.join(p, f)); } else if (/\.[cm]?[jt]sx?$/.test(p) && !/\.d\.[cm]?ts$/.test(p)) files.push(p); };
args.forEach(add);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuts-'));
function trace(src, f, o) {      // where, as the native program says (TERNTS_BIN)
  if (!process.env.TERNTS_BIN) return;
  fs.writeFileSync(path.join(dir, 'a' + path.extname(f)), src); fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { ...o, outDir: 'out' }, include: ['*'] }));
  const r = spawnSync(process.env.TERNTS_BIN, ['build', '-p', path.join(dir, 'tsconfig.json')], { encoding: 'utf8', timeout: 5000 });
  console.log('   ', (r.stderr + r.stdout).trim().split('\n').slice(-3).join('\n    ').slice(0, 600), r.error ? 'NEVER ENDS' : '');
}
let seed = 7, tried = 0, done = 0, refused = 0; const made = {}; const kinds = new Map(), random = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  if (s.length > 200000) continue;
  for (let k = 0; k < Math.min(MOST, s.length); k++) {
    const at = s.length <= MOST ? k : random(s.length), cut = k % 3 === 2 ? s.slice(0, at) + s.slice(at + 1 + random(12)) : s.slice(0, at);
    tried++;
    const opts = { target: 'esnext', module: k % 2 ? 'esnext' : 'commonjs', jsx: ['react-jsx', 'react', 'react-jsxdev', 'preserve'][k % 4], experimentalDecorators: k % 2 === 0, sourceMap: k % 5 === 0 };
    {
      const t = Date.now(); let what = '';
      try { (made[JSON.stringify(opts)] ??= transpiler({ compilerOptions: opts })).transform(cut, f, { sourceMap: opts.sourceMap }); done++; } catch (e) { if (e instanceof SyntaxError) refused++; else what = String(e.message || e).replace(/(index|length) \d+/g, '#').slice(0, 160); }
      if (Date.now() - t > 2000) what ||= 'takes longer than 2 s';
      if (what && !kinds.has(what)) { kinds.set(what, 0); console.log(what, '\n   ', path.basename(f), JSON.stringify(cut.slice(Math.max(0, k % 3 === 2 ? at - 40 : cut.length - 60), k % 3 === 2 ? at + 20 : undefined))); trace(cut, f, opts); }
      if (what) kinds.set(what, kinds.get(what) + 1);
    }
  }
}
console.log(`${files.length} files, ${tried} cuts (${done} compiled, ${refused} refused): ${[...kinds.values()].reduce((a, b) => a + b, 0)} crashes of ${kinds.size} kinds`);
process.exit(kinds.size ? 1 : 0);
