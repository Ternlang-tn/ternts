// swc.mjs: js/swc.cjs, which stands in for @swc/core: how it reads .swcrc files and options, what comes out when that runs,
// and that what it can't do is refused. (It was compared with @swc/core 1.15.32 itself in Jest, NestJS's builder, webpack,
// Vite, @swc-node/register, ts-node and @swc/cli.)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire, SourceMap } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT, tmpdir, wasmState, Results } from './lib.mjs';

const FILE = path.join(ROOT, 'js/swc.cjs');
const ts = { syntax: 'typescript', decorators: true }, cjs = { type: 'commonjs' };

export async function runSwc() {
  const res = new Results('swc'), state = wasmState('ternts.wasm');
  if (state) { res.skip('all', `js/ternts.wasm is ${state} (--build-wasm)`); return res; }
  const swc = createRequire(import.meta.url)(FILE);
  const run = (code, mods = {}) => { const m = { exports: {} }; vm.runInNewContext(`(function (exports, require, module, __filename) {${code}\n})`, { Reflect: { metadata: (k, v) => () => { (run.meta ??= []).push([k, v]); } }, console })(m.exports, (k) => mods[k] ?? createRequire(FILE)(k), m, '/a/b.js'); return m.exports; };
  const go = (src, jsc = {}, more = {}) => swc.transformSync(src, { filename: 'a.ts', swcrc: false, module: cjs, ...more, jsc: { target: 'es2022', parser: ts, ...jsc } });
  const test = async (name, f) => { try { const bad = await f(); if (bad) res.fail(name, String(bad)); else res.pass(name); } catch (e) { res.fail(name, e.stack); } };
  const is = (got, want) => JSON.stringify(got) === JSON.stringify(want) ? '' : `got ${JSON.stringify(got)}, not ${JSON.stringify(want)}`;
  const refuses = (what, f) => { try { f(); } catch (e) { return e.message.includes(what) ? '' : `says ${e.message}`; } return `${what} isn't refused`; };

  await test('names for import', async () => { const m = await import(pathToFileURL(FILE)); return is(['transform', 'transformSync', 'minify', 'parseSync', 'Compiler', 'version', 'DEFAULT_EXTENSIONS'].filter((k) => !(k in m)), []); });
  await test('modules', () => is([run(go("import d, { a as b } from 'x'; export const n = d + b; export default 1; export enum E { A = 'q' }").code, { x: { a: 2, default: 3, __esModule: true } }), go("import type { T } from 'x'; export const a: T = 1", {}, { module: { type: 'es6' } }).code.includes('export const a = 1')], [{ n: 5, E: { A: 'q' }, default: 1 }, true]));
  await test('interop', () => is([run(go("import d from 'x'; export const n = d").code, { x: 7 }).n, run(go("import d from 'x'; export const n = d", {}, { module: { type: 'commonjs', noInterop: true } }).code, { x: { default: 8 } }).n], [7, 8]));
  await test('class fields', () => { const src = 'class P { set x(v: number) { this.seen = true; } seen = false; } class C extends P { x = 1; } export const c = new C().seen;'; return is([run(go(src).code).c, run(go(src, { target: 'es2021' }).code).c, run(go(src, { transform: { useDefineForClassFields: false } }).code).c], [false, false, true]); });
  await test('decorators', () => { run.meta = []; run(go('const D: any = () => () => {}; class K {} class S { @D() a: string | null; @D() b: K; @D() c: number; }', { transform: { legacyDecorator: true, decoratorMetadata: true } }).code); return is(run.meta.map(([, v]) => v.name), ['Object', 'K', 'Number']); });
  await test('jsx', () => { const x = (react, parser = {}) => go('export const a = <b/>', { parser: { syntax: 'typescript', ...parser }, transform: { react } }, { filename: 'a.tsx' }).code; return is([/React\.createElement\("b"/.test(x()), /h\("b"/.test(x({ pragma: 'h' })), /preact\/jsx-runtime/.test(x({ runtime: 'automatic', importSource: 'preact' })), /jsx-dev-runtime/.test(x({ runtime: 'automatic', development: true })), /<b\/>/.test(x({ runtime: 'preserve' }))], [true, true, true, true, true]); });
  await test('jest and import.meta', () => { const c = go("import x from './x'; jest.mock('./x'); x(import.meta.url);", { transform: { hidden: { jest: true } } }).code; return is([c.indexOf('jest.mock') < c.indexOf('require("./x")'), c.includes('import.meta')], [true, false]); });
  await test('source maps', () => { const a = go('let a: number = 1', {}, { sourceMaps: true }), b = go('let a = 1', {}, { sourceMaps: 'inline' }), m = JSON.parse(a.map); return is([m.sources, m.sourcesContent, 'map' in b, /sourceMappingURL=data:application\/json;base64,/.test(b.code), 'map' in go('1')], [['a.ts'], ['let a: number = 1'], false, true, false]); });
  await test('where an import that fails is', () => {
    const src = "import type { T } from './t';\nimport {\n  a,\n  b,\n} from './two';\nimport c from \"./three\";\nimport './four';\nexport * from './five';\njest.mock('./three');\nconst makesNoSense = [a, b, c];\nthrowing(makesNoSense);\n";
    const o = go(src, { transform: { hidden: { jest: true } } }, { sourceMaps: true }), map = new SourceMap(JSON.parse(o.map)), at = (text) => { const l = o.code.split('\n').findIndex((x) => x.includes(text)); return l < 0 ? text : map.findEntry(l, Math.max(0, o.code.split('\n')[l].indexOf('require'))).originalLine + 1; };
    return is(['require("./two")', 'require("./three")', 'require("./four")', 'require("./five")', 'jest.mock', 'makesNoSense =', 'throwing('].map(at), [5, 6, 7, 8, 9, 10, 11]);
  });
  await test('.swcrc', () => {
    const dir = tmpdir('swc'), deep = path.join(dir, 'src/deep'); fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(dir, '.swcrc'), '[{ // by file\n "test": ".*\\\\.ts$", "exclude": ["skip"], "jsc": { "parser": { "syntax": "typescript" }, "target": "es2022" }, "module": { "type": "commonjs" }, }, { "test": "\\\\.mjs$", "jsc": { "target": "es2015" } }]');
    const t = (file, more) => { fs.writeFileSync(path.join(deep, file), 'export const a = 1 ** 2'); return swc.transformFileSync(path.join(deep, file), { cwd: dir, ...more }).code; };
    return is([t('a.ts').includes('exports.a = 1 ** 2'), t('b.mjs').includes('export const a = Math.pow(1, 2)'), t('a.ts', { module: { type: 'es6' } }).includes('export const a = 1 ** 2')], [true, true, true]) || refuses('ignored by .swcrc', () => t('skip.ts'));
  });
  await test('jsc.paths', () => {
    const dir = tmpdir('swc-paths'), put = (f, text = 'export const v = 1;') => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
    for (const f of ['src/app/one.ts', 'src/lib/index.ts', 'src/lib/two.ts', 'src/util/three.tsx', 'src/util/dir/index.ts', 'src/app/data.json']) put(f);
    put('.swcrc', JSON.stringify({ jsc: { target: 'es2022', parser: { syntax: 'typescript' }, baseUrl: './src', paths: { '@app/*': ['app/*'], '@lib': ['lib/index.ts'], '@lib/*': ['lib/*'], 'u/*': ['none/*', 'util/*'] } }, module: { type: 'commonjs' }, sourceMaps: true }));
    const names = (src, more) => Array.from(swc.transformSync(src, { filename: path.join(dir, 'src/app/main.ts'), cwd: dir, ...more }).code.matchAll(/(?:require\(|import\(|from |import )["']([^"']+)["']/g), (m) => m[1]);
    const src = "import '@app/one'; import '@lib'; import '@lib/two.js'; import 'u/three'; import 'u/dir'; import 'util/dir'; import '@app/later'; import '@app/data.json'; import 'react'; import './rel'; export const f = () => import('@app/one'), s = '@app/one';";
    const near = ['./one', '../lib', '../lib/two.js', '../util/three', '../util/dir', '../util/dir', './later', './data.json', 'react', './rel', './one'], full = ['./one.js', '../lib/index.js', '../lib/two.js', '../util/three.js', '../util/dir/index.js', '../util/dir/index.js', './later', './data.json', 'react', './rel', './one.js'];
    const r = swc.transformSync("import { v } from '@app/one';\nexport const s = '@app/one', t = v;\nthrowing();", { filename: path.join(dir, 'src/app/main.ts'), cwd: dir }), at = r.code.split('\n').findIndex((l) => l.startsWith('throwing')), found = new SourceMap(JSON.parse(r.map)).findEntry(at, 0);
    return is(names(src), near) || is(names(src, { module: { type: 'es6', resolveFully: true } }), full) || is([r.code.includes("'@app/one'"), found.originalLine], [true, 2]);
  });
  await test('env', () => {
    const dir = tmpdir('swc-env'), kept = (targets, more) => { const c = go('class A { b = a?.c; static { a ||= b ** 2; } }', { target: undefined }, { cwd: dir, env: { targets, ...more } }).code; return ['static {', '||=', '?.', '**'].filter((x) => c.includes(x)).length; };
    const got = [kept({ node: '18' }), kept({ chrome: '91' }), kept({ chrome: '80' }), kept('chrome 60, firefox 60'), kept(['node >= 20']), kept({ node: 'current' }), kept({ chrome: '100', safari: '13' }), kept(undefined)];
    const has = [dir, path.dirname(FILE)].some((d) => { try { return !!createRequire(FILE).resolve('browserslist', { paths: [d] }); } catch { return false; } });
    fs.writeFileSync(path.join(dir, '.browserslistrc'), 'chrome 60'); return is(got, [4, 3, 1, 1, 4, 4, 1, 4]) || (has ? is([kept('last 2 chrome versions'), kept(undefined, { debug: false })], [4, 1]) : refuses('npm install -D browserslist', () => kept('last 2 chrome versions')) || refuses('npm install -D browserslist', () => kept(undefined, { debug: false })));
  });
  await test('React refresh', () => {
    // The runtime as far as it matters: what is registered, with which hooks, and that signatures are there when components run.
    const make = (src, type, react) => go(src, { parser: { syntax: 'typescript', tsx: true }, transform: { react: { runtime: 'automatic', development: true, refresh: true, ...react } } }, { filename: 'a.tsx', module: { type } }).code;
    const src = "'use client';\nimport { useState, memo } from 'react';\nexport const Memo = memo(function X() { useState(1); return null });\nfunction useOwn() { return useState(2) }\nconst Inner = () => { useOwn(); return null };\nconst helper = () => 1, API = 5;\nexport default () => { useOwn(); return null }";
    const code = make(src, 'commonjs'), regs = {}, keys = {}, ran = [];
    vm.runInNewContext(`(function (exports, require) {${code}\nexports.Memo(); exports.default(); Inner() })`, { $RefreshReg$: (t, id) => { regs[id] = typeof t; }, $RefreshSig$: () => (t, key, force, own) => { if (t) keys[key] = own ? own().map((f) => f.name) : []; else ran.push(1); } })({}, () => ({ useState: () => [], memo: (f) => f }));
    const es = make(src, 'es6'), lines = (x) => x.split('\n').findIndex((l) => l.includes('Inner ='));
    return is([regs, keys, ran.length], [{ Memo: 'function', Inner: 'function', '%default%': 'function' }, { 'useState(1)\n': [], 'useState(2)\n': [], 'useOwn\n': ['useOwn'] }, 5])
      || is([es.includes('as default }'), es.includes('export default'), lines(es) - lines(make(src, 'es6', { refresh: false }))], [true, false, 0])
      || is([make(src, 'es6', { development: false }).includes('$Refresh'), make('export const a = 1', 'es6').includes('$Refresh'), make(src, 'es6', { refresh: { refreshReg: 'my.reg', refreshSig: 'my.sig' } }).includes('=my.sig();')], [false, false, true]);
  });
  await test('mistakes', () => refuses('a.ts:2', () => go('let a = 1;\nlet b = ;')));
  for (const [what, jsc, more] of [['es5', { target: 'es5' }], ['plugins', { experimental: { plugins: [['x', {}]] } }], ['env.mode', { target: undefined }, { env: { targets: { chrome: '100' }, mode: 'usage' } }], ['needs ES5', { target: undefined }, { env: { targets: { ie: '11' } } }], ['is not known', { target: undefined }, { env: { targets: { rhino: '1' } } }], ['together', {}, { env: { targets: { node: '18' } } }], ['umd', {}, { module: { type: 'umd' } }]]) await test('refuses ' + what, () => refuses(what, () => go('1', jsc, more)));
  await test('refuses the rest', async () => { const said = []; for (const k of ['parse', 'bundle', 'print']) await swc[k]('a').catch((e) => said.push(e.message.includes('not supported'))); return is(said, [true, true, true]) || refuses('not supported', () => swc.parseSync('a')); });
  return res;
}
