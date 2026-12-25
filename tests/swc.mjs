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
  await test('AMD and UMD', async () => {
    // The same module in Node, with an AMD loader and on a page without either; then minified, and `export =`.
    const src = "import d, { a as b } from './dep';\nimport * as ns from '@s/other-lib';\nimport 'side';\nimport type { T } from 't';\nexport let n: number = b + d + ns.q;\nexport function up() { n++ }\nexport default class K {}\nexport { a as z } from './dep';\nexport * from 'all';\nexport const later = () => import('lazy');\nexport const where = () => { throwing() };\n";
    const mods = { './dep': { __esModule: true, a: 1, default: 10 }, '@s/other-lib': { q: 100 }, side: {}, all: { x: 5, default: 6 }, lazy: { l: 7 } }, ran = [];
    const load = (code, how) => {
      const box = { Reflect, console }, m = { exports: {} }; let names, out;
      if (how === 'node') { vm.runInNewContext(`(function (exports, require, module) {${code}\n})`, box)(m.exports, (k) => (ran.push(k), mods[k]), m); return m.exports; }
      if (how === 'page') { Object.assign(box, { dep: mods['./dep'], OTHER: { Lib: mods['@s/other-lib'] }, side: {}, all: mods.all }); vm.runInNewContext(code, box); return box.myFile; }
      const need = (list, ok) => ok(...list.map((k) => mods[k]));
      box.define = (...a) => { if (typeof a[0] === 'string') ran.push('id ' + a.shift()); names = a[0]; const e = {}; out = a[1](...names.map((k) => k === 'exports' ? e : k === 'require' ? need : (ran.push(k), mods[k]))) || e; }; box.define.amd = {};
      vm.runInNewContext(code, box); return out;
    };
    const seen = (e) => { const was = e.n; e.up(); return [was, e.n, typeof e.default, e.z, e.x, Object.keys(e).sort().join(), e.__esModule]; }, want = [111, 112, 'function', 1, 5, 'default,later,n,up,where,x,z', true];
    const make = (type, more = {}, jsc = {}) => go(src, jsc, { filename: 'my-file.ts', module: { type, globals: { '@s/other-lib': 'OTHER.Lib' }, ...more }, sourceMaps: true });
    for (const small of [{}, { minify: { compress: true, mangle: true } }]) for (const [type, how] of [['umd', 'node'], ['umd', 'amd'], ['umd', 'page'], ['amd', 'amd']]) {
      const o = make(type, {}, small), bad = is(seen(load(o.code, how)), want); if (bad) return `${type} in ${how} ${JSON.stringify(small)}: ${bad}\n${o.code}`;
      const at = o.code.indexOf('throwing()'), up = o.code.slice(0, at), line = up.split('\n').length - 1, found = new SourceMap(JSON.parse(o.map)).findEntry(line, at - up.lastIndexOf('\n') - 1); if (found.originalLine !== 10) return `${type}: throwing() is mapped to line ${found.originalLine + 1}\n${o.code}`;
    }
    const lazy = await load(make('amd', { moduleId: 'the/id' }).code, 'amd').later(), eq = (type, how) => load(go('class A { x = 1 }\nexport = A;', {}, { filename: 'my-file.ts', module: { type } }).code, how).name;
    return is([lazy.l, lazy.default.l, ran.includes('id the/id'), ran.includes('side')], [7, 7, true, true]) || is([eq('umd', 'node'), eq('umd', 'amd'), eq('umd', 'page'), eq('amd', 'amd')], ['A', 'A', 'A', 'A'])
      || is([make('umd', { strict: true }).code.includes('__esModule", {'), make('commonjs', { ignoreDynamic: true }).code.includes("import('lazy')"), go("require('own'); import a from 'a'; a()", {}, { module: { type: 'umd' } }).code.includes("require('own')")], [false, true, true]);
  });
  await test('module.lazy', () => {
    const src = "import a, { x } from 'a'; import * as ns from 'ns'; import 'side'; import { r } from './rel'; import both, * as all from 'both'; import 'a'; export { z } from 'zz'; export * from 'star'; export const s = 1\nexport const f = (k = ns) => {\n  const o = { ns, x: ns.v }\n  ns.go()\n  return [a, x, o.ns.v, o.x, new ns.K().q, new k.K().q, typeof ns, all.b, both, ((ns) => ns)(3)]\n}; export const other = () => { const ns_1 = 1; return r + ns_1 };";
    const mods = { a: { __esModule: true, default: 1, x: 2 }, ns: { __esModule: true, v: 3, go() {}, K: class { q = 4 } }, side: {}, './rel': { r: 5 }, both: { __esModule: true, default: 6, b: 7 }, zz: { z: 8 }, star: { t: 9 } };
    const loads = (lazy, more = {}) => { const code = go(src, more, { module: { type: 'commonjs', lazy } }).code, m = { exports: {} }, seen = []; vm.runInNewContext(`(function (exports, require, module) {${code}\n})`, { console })(m.exports, (k) => (seen.push(k), mods[k]), m);
      const first = seen.join(), f = JSON.stringify(m.exports.f()); return [first, f, m.exports.other(), m.exports.z, m.exports.t, m.exports.s, seen.length === new Set(seen).size]; };
    const all = '[1,2,3,3,4,4,"object",7,6,3]', rest = [all, 6, 8, 9, 1];
    return is(loads(true), ['side,./rel,a,star', ...rest, false]) || is(loads(['ns', './rel']), ['a,side,both,a,zz,star', ...rest, false]) || is(loads(true, { minify: { compress: true, mangle: true } }), ['side,./rel,a,star', ...rest, false]);
  });
  await test('names that CommonJS has', () => {
    const at = (src, more) => run(go(src, {}, more).code, { e: { x: 9, exports: 8 } }), out = [];
    for (const n of ['exports', 'require']) out.push(at(`var ${n} = 5; const o = { ${n}, a: { ${n}: 2 } }, { ${n}: z } = o; class C { ${n} = 3; m() { return this.${n} + ${n} } } export { ${n} }; export const b = ${n} + z + o.a.${n} + new C().m(), r = /["'${n}]/.test('"');`),
      at(`export const ${n} = 1, c = ${n} + 1;`), at(`export function ${n}() { return 4 }\nexport const d = ${n}();`).d, at(`export const f = ({ ${n} }, q = ${n}) => { let k = { ${n} }; return k.${n} + q }; const ${n} = 6;`).f({ [n]: 1 }), at(`import { x as ${n} } from 'e'; export const g = ${n}`).g);
    out.push(at("import t from 'e'; const { __importDefault, x: exports } = { x: 3, __importDefault: 4 }; export { __importDefault, exports }; export const s = t.x + exports"));
    out.push(at("import { exports } from 'e'; export const h = exports; export * as require from 'e'"));
    const sorted = (x) => x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x;
    return is(out.map(sorted), [{ exports: 5, b: 20, r: true }, { exports: 1, c: 2, exports1: 1 }, 4, 2, 9, { require: 5, b: 20, r: true }, { require: 1, c: 2, require1: 1 }, 4, 2, 9, { __importDefault: 4, exports: 3, s: 12 }, { h: 8, require: { x: 9, exports: 8, default: { x: 9, exports: 8 } } }].map(sorted));
  });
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
  for (const [what, jsc, more] of [['es5', { target: 'es5' }], ['plugins', { experimental: { plugins: [['x', {}]] } }], ['env.mode', { target: undefined }, { env: { targets: { chrome: '100' }, mode: 'usage' } }], ['needs ES5', { target: undefined }, { env: { targets: { ie: '11' } } }], ['is not known', { target: undefined }, { env: { targets: { rhino: '1' } } }], ['together', {}, { env: { targets: { node: '18' } } }], ['systemjs', {}, { module: { type: 'systemjs' } }]]) await test('refuses ' + what, () => refuses(what, () => go('1', jsc, more)));
  await test('refuses the rest', async () => { const said = []; for (const k of ['parse', 'bundle', 'print']) await swc[k]('a').catch((e) => said.push(e.message.includes('not supported'))); return is(said, [true, true, true]) || refuses('not supported', () => swc.parseSync('a')); });
  return res;
}
