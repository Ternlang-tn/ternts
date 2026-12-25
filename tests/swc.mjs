// swc.mjs: js/swc.cjs, which stands in for @swc/core: how it reads .swcrc files and options, what comes out when that runs,
// what minify() gives, and that what it can't do is refused. (It was compared with @swc/core 1.15.32 itself in Jest, NestJS's builder, webpack,
// Vite, @swc-node/register, ts-node and @swc/cli.)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire, SourceMap } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT, tmpdir, wasmState, Results } from './lib.mjs';
import { CASES } from './es5.mjs';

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
  await test('comments that tools read stay', () => {
    const src = "/*! licence\n * two lines */\n// @license X\nimport type { T } from './t'; // gone 1\n/** gone 2 */\nexport const a = /*#__PURE__*/ make<T>(1 /* gone 3 */);\nexport const b = () => import(/* webpackChunkName: \"b\" */ './b'), c = import(/* @vite-ignore */ a);\n/* istanbul ignore next */\nif (a) b();\n", es = { module: { type: 'es6' } }, found = (c) => c.match(/\/\*[^]*?\*\/|\/\/.*/g) || [];
    const few = ['/*! licence\n * two lines */', '/* @license X */'], all = [...few, '/*#__PURE__*/', '/* webpackChunkName: "b" */', '/* @vite-ignore */', '/* istanbul ignore next */'];
    return is(found(go(src, {}, es).code), all) || is(found(go(src, {}, { ...es, minify: true }).code), few) || is(found(go(src, { minify: { compress: true, mangle: true } }, { ...es, minify: true }).code), []) || is(/import\(\/\* webpackChunkName: "b" \*\/ '.\/b'\)/.test(go(src, {}, es).code), true);
  });
  await test('UMD and AMD', () => {
    const dep = { __esModule: true, default: 'd', x: (v) => [v] }, fn = () => 'called', mods = { './dep': dep, 'some-lib/fn': fn };
    const run = (type, host, src, more) => {                     // as Node, an AMD loader or a page without either has it
      const code = go(src, { transform: { react: {} } }, { filename: 'src/my-mod.ts', module: { type, ...more } }).code, g = { console }, need = (id, then) => Array.isArray(id) ? then(...id.map((k) => mods[k])) : mods[id];
      let made;
      if (host === 'node') Object.assign(g, { module: { exports: {} }, require: need }), g.exports = g.module.exports;
      if (host === 'amd') (g.define = (...a) => { const f = a.pop(), e = {}; made = f(...a.pop().map((d) => d === 'exports' ? e : d === 'require' ? need : mods[d])) || e; if (a[0]) made.id = a[0]; }).amd = {};
      if (host === 'page') Object.assign(g, { dep, fn, Other: { fn: () => 'other' } });
      vm.runInNewContext(code, g);
      return host === 'node' ? g.module.exports : host === 'amd' ? made : g.myMod;
    };
    const src = 'import d, { x as q } from "./dep"; import f from "some-lib/fn"; export { x } from "./dep"; const _dep = 1; export const all = [d, q(_dep), f(), typeof this];', want = '["d",[1],"called","undefined"]';
    for (const [type, host] of [['umd', 'node'], ['umd', 'amd'], ['umd', 'page'], ['amd', 'amd']]) for (const minify of [false, true]) {
      const m = run(type, host, src, {}), bad = is([JSON.stringify(m.all), Object.keys(m).sort(), m.x === dep.x], [want, ['all', 'x'], true]) || is(run(type, host, 'import f = require("some-lib/fn"); export = { f }', {}).f === fn, true);
      if (bad) return `${type} as ${host}: ${bad}`;
    }
    return is([run('umd', 'page', src, { globals: { 'some-lib/fn': 'Other.fn' } }).all[2], run('amd', 'amd', '/// <amd-module name="A"/>\nexport const a = 1', {}).id, run('amd', 'amd', 'export const a = 1', { moduleId: 'B' }).id], ['other', 'A', 'B'])
      || is(['umd', 'amd', 'commonjs'].map((type) => /import\("x"\)/.test(go('import("x")', {}, { module: { type, ignoreDynamic: type === 'commonjs' } }).code)), [true, false, true]);
  });
  await test('the #! line stays first', () => {
    const src = '#!/usr/bin/env node\nimport a from "a"; a();';
    const first = (o, more) => go(src, o, { module: { type: 'commonjs' }, ...more }).code.split('\n')[0];
    return is([first({}), first({}, { minify: true }), first({}, { module: { type: 'es6' } })], Array(3).fill('#!/usr/bin/env node'));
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

  // minify(): what is on by default and what each option does were compared with @swc/core 1.16.12
  const min = (src, o) => swc.minifySync(src, o).code, SRC = 'function big(first) { const second = first(); return second * second } class Klass {} var unused = 1; console.log(big(() => 3), Klass); debugger;';
  const all = (o, ...cases) => { for (const [src, want, more] of cases) { const bad = is(min(src, { ...o, ...more }), want); if (bad) return bad; } return ''; };
  await test('minify: a script keeps its top level', () => is(min(SRC), 'function big(e){let t=e();return t*t}class Klass{}var unused=1;console.log(big(()=>3),Klass);'));
  await test('minify: module, toplevel', () => { const want = 'class e{}console.log(function(e){let t=e();return t*t}(()=>3),e);'; return is([{ module: true }, { toplevel: true }].map((o) => min(SRC, o)), [want, want]) || is(min(SRC, { compress: { toplevel: true } }).includes('unused') || !min(SRC, { compress: { toplevel: true } }).includes('Klass'), false) || is([/unused|big/.test(min(SRC, { mangle: { toplevel: true } })), min('var a1 = 1', { mangle: { toplevel: true } }), min('var a1 = 1', { module: true, compress: { toplevel: false }, mangle: { toplevel: false } })], [false, 'var e=1;', 'var a1=1;']); });
  await test("minify: module 'unknown'", () => all({ module: 'unknown' }, ['with (a) { b }', 'with(a)b;'], ['var long = 1; export { long as b }', 'var e=1;export{e as b};'], ['var long = await x; f(long, long)', 'var e=await x;f(e,e);']) || refuses('only work in a module', () => min('export const a = 1')));
  await test('minify: compress, mangle off', () => all({}, ['function f(aa) { const bb = aa; debugger; return bb + bb } ', 'function f(e){const t=e;debugger;return t+t}', { compress: false }], ['function f(aa) { const bb = aa(); return bb + bb }', 'function f(aa){let bb=aa();return bb+bb}', { mangle: false }], ['x( 1 );\ny()', 'x(1);y();', { compress: false, mangle: false }]));
  await test('minify: names kept', () => all({}, ['f(function () { class Aa {} function bb() {} return [Aa, Aa, bb, bb] })', 'f(function(){class Aa{}function e(){}return[Aa,Aa,e,e]});', { keep_classnames: true }], ['f(function () { class Aa {} function bb() {} return [Aa, Aa, bb, bb] })', 'f(function(){class e{}function bb(){}return[e,e,bb,bb]});', { keep_fnames: true }], ['f(function name() {})', 'f(function name(){});', { keep_fnames: true }], ['function f(one, two) { return one + two }', 'function f(one,e){return one+e}', { mangle: { reserved: ['one'] } }], ['var stays = 1, goes = 2', 'var e=1;', { toplevel: true, compress: { top_retain: ['stays'] } }]));
  await test('minify: compress options', () => all({}, ['if (DEBUG) x(); y(process.env.X, AT, O.a, typeof window)', 'y("s",foo.bar,{a:1}.a,"object");', { compress: { global_defs: { DEBUG: false, 'process.env.X': 's', '@AT': 'foo.bar', O: { a: 1 }, 'typeof window': 'object' } } }], ['console.log(a()); b(console.log.bind(console)); console.warn(1)', 'b(function(){});', { compress: { drop_console: true } }], ['foo(x()); a.b(2); var r = foo(3); a.c(1)', 'x();var r=foo(3);a.c(1);', { compress: { pure_funcs: ['foo', 'a.b'] } }], ['debugger; x()', 'debugger;x();', { compress: { drop_debugger: false } }]) || refuses("can't read a +", () => min('A', { compress: { global_defs: { '@A': 'a +' } } })));
  await test('minify: comments', () => { const s = '/*! a */ x(); // @license b\n y(); /* c */ function f() { /* d */ return 1 } z("/* c */")', c = (comments) => (min(s, { format: { comments } }).replace(/z\(.*?\)/, '').match(/\/\*.*?\*\/|\/\/.*/g) || []).join(); return is([c(undefined), c(false), c('some'), c('all'), c({ regex: '^ [cd] ' })], ['', '', '/*! a */,// @license b', '/*! a */,// @license b,/* c */,/* d */', '/* c */,/* d */']) || is([true, 'all', { regex: 'lic' }].map((extractComments) => swc.minifySync(s, { extractComments }).extractedComments), [['/*! a */', '// @license b'], ['/*! a */', '// @license b', '/* c */', '/* d */'], ['// @license b']]); });
  await test('minify: format', () => all({}, ['x("\u00e9")', 'x("\\u00e9");', { format: { asciiOnly: true } }], ['#!/usr/bin/env node\nx()', '#!/usr/bin/env node\n/* hi */\nx();', { format: { preamble: '/* hi */' } }], ['x("</script><!--")', 'x("<\\/script>\\x3c!--");'], ['', '']));
  await test('minify: source map', () => {
    const src = 'function f(first) {\n  return first.there;\n}', r = swc.minifySync(src, { sourceMap: true, format: { preamble: '/* 1 */' } }), m = JSON.parse(r.map), e = new SourceMap(m).findEntry(1, r.code.split('\n')[1].indexOf('e.there'));
    return is([m.sources, m.sourcesContent, e.originalLine, e.originalColumn, e.name], [['<anon>'], [src], 1, 9, 'first']) || is(['sourcesContent' in JSON.parse(swc.minifySync(src, { sourceMap: true, inlineSourcesContent: false }).map), JSON.parse(swc.minifySync({ 'a.js': src }, { sourceMap: true }).map).sources, 'map' in swc.minifySync(src)], [false, ['a.js'], false]);
  });
  await test('minify: async, Buffer, Compiler', async () => is([(await swc.minify(Buffer.from('x( 1 )'))).code, new swc.Compiler().minifySync('x( 1 )').code], ['x(1);', 'x(1);']));
  for (const [what, o, extras] of [['needs a `regex`', { mangle: { props: {} } }], ['compress.foo', { compress: { foo: 1 } }], ['`foo`', { foo: 1 }], ['mangleNameCache', {}, { mangleNameCache: {} }], ['sourceMap', { sourceMap: { content: '' } }]]) await test('minify refuses ' + what, () => refuses(what, () => swc.minifySync('x', o, extras)));
  await test('transform with minify', () => {
    const s = 'const long: number = 1; export function f(first: number) { return first + long + long } class Aa {} x(Aa, Aa)', m = (jsc, more) => go(s, jsc, { module: { type: 'es6' }, minify: true, ...more }).code, on = { minify: { compress: true, mangle: true } };
    return is([m({}), m({ minify: {} }), m({ minify: { mangle: true } }), m(on), m({ minify: { ...on.minify, keep_classnames: true } }), m(on, { minify: false })],
      ['const long=1;export function f(first){return first+long+long}class Aa{}x(Aa,Aa);', 'const long=1;export function f(first){return first+long+long}class Aa{}x(Aa,Aa);', 'const e=1;export function f(t){return t+e+e}class t{}x(t,t);', 'export function f(e){return e+1+1}class e{}x(e,e);', 'export function f(e){return e+1+1}class Aa{}x(Aa,Aa);', 'export function f(e){return e+1+1}class e{}x(e,e);']);
  });
  await test('transform with minify: CommonJS, scripts', () => {
    const on = { minify: { compress: true, mangle: true } }, c = go('export const long = 2; const other = 3; export default () => long + other', on, { minify: true }).code, e = run(c);
    return is([e.long, e.default(), c.includes('other')], [2, 5, false]) || is(['var long = 1', 'var long = 1; export {}'].map((s) => go(s, on, { minify: true, isModule: 'unknown', module: { type: 'es6' } }).code.includes('long')), [true, false]);
  });
  await test('transform with minify: source map', () => {
    const src = 'interface A { b: number }\nexport function f(first: A) {\n  return first.b;\n}', r = go(src, { minify: { compress: true, mangle: true } }, { minify: true, sourceMaps: true, module: { type: 'es6' } }), e = new SourceMap(JSON.parse(r.map)).findEntry(0, r.code.indexOf('e.b'));
    return is([e.originalLine, e.originalColumn, JSON.parse(r.map).sources], [2, 9, ['a.ts']]);
  });
  for (const [what, jsc, more] of [['es4', { target: 'es4' }], ['plugins', { experimental: { plugins: [['x', {}]] } }], ['env.mode', { target: undefined }, { env: { targets: { chrome: '100' }, mode: 'usage' } }], ['is not known', { target: undefined }, { env: { targets: { rhino: '1' } } }], ['together', {}, { env: { targets: { node: '18' } } }]]) await test('refuses ' + what, () => refuses(what, () => go('1', jsc, more)));
  await test('imports of a JavaScript file stay', () => is(["a.js", "a.ts"].map((filename) => /from "y"/.test(swc.transformSync('import {x} from "y"; let a = 1', { filename, swcrc: false }).code)), [true, false]));
  await test('minify: mangle.props', () => {
    const src = 'class A{_one=1;two=2;_get(o){return this._one+o.two+this["_one"]+(o?._opt??0)}static _s=3;get length(){return 5}}const {_one,_one:z,_d=1}=new A,_short=7,o={_one:1,"_quoted":3,_short,_opt:4,two:2};Object.defineProperty(o,"_dd",{value:8});out=[new A()._get(o),A._s,_one,z,_d,o._quoted,o._short,"_one"in o,o._dd,o.two,new A().length,o.__proto__===Object.prototype]';
    const run = (code) => { const c = vm.createContext({}); vm.runInContext(code, c); return JSON.parse(JSON.stringify(c.out)); }, want = run(src);
    const all = [{}, { compress: false }].map((o) => min(src, { ...o, mangle: { props: { regex: '^_' } } })), kept = min(src, { mangle: { props: { regex: /^_/, reserved: ['_dd'], keep_quoted: true } } });
    return is([...all, kept].map(run), [want, want, want]) || is([...all.map((c) => /_(get|opt|quoted|dd)\b/.test(c)), /_one/.test(kept), /_get|_opt/.test(kept), /_dd/.test(kept)], [false, false, true, false, true]);
  });
  await test('minify: names of properties shared by files', () => { const mangleNameCache = swc.experimental_newMangleNameCache(), go2 = (s) => swc.minifySync(s, { mangle: { props: { regex: '^_' } } }, { mangleNameCache }).code; return is([go2('a._x = 1; a._y = a._y'), go2('b(c._new, c._y, c._x)')], ['a.t=1,a.e=a.e;', 'b(c.n,c.e,c.t);']); });
  await test('module.lazy', () => {
    const src = "import { one } from 'one'; import two from './two'; import * as three from 'three'; import 'side'; export { four } from 'four'; import { unused } from 'gone';\nlog('begun');\nexport function f() { return [one(), one.name, { three }.three.x, typeof two]; }\nexport { two };";
    const ran = (lazy, more = {}) => { const order = [], m = { exports: {} }, mods = { one: { one: function one() { return this === undefined; } }, './two': { __esModule: true, default: 2 }, three: { x: 3 }, side: {}, four: { four: 4 } }; vm.runInNewContext(`"use strict";(function(exports,require){${go(src, more.jsc || {}, { module: { type: 'commonjs', lazy }, ...more.top }).code}\n})`, { log: (x) => order.push(x) })(m.exports, (x) => { order.push(x); return mods[x]; }); order.push('-'); return [JSON.parse(JSON.stringify([m.exports.f(), m.exports.f()[2], m.exports.four, m.exports.two])), order]; };
    const values = [[true, 'one', 3, 'number'], 3, 4, 2], short = { jsc: { minify: { compress: true, mangle: true } }, top: { minify: true } };
    return is([ran(true), ran(true, short), ran(['./two']), ran(false)], [[values, ['./two', 'side', 'begun', '-', 'one', 'three', 'four']], [values, ['./two', 'side', 'begun', '-', 'one', 'three', 'four']], [values, ['one', 'three', 'side', 'four', 'begun', '-', './two']], [values, ['one', './two', 'three', 'side', 'four', 'begun', '-']]]);
  });
  await test('loose class fields are assigned', () => { const src = 'class P { set x(v) { this.seen = true; } seen = false; } class C extends P { x = 1; } export const c = new C().seen;'; return is([{ loose: true }, { assumptions: { setPublicClassFields: true } }, { loose: true, target: 'es2022' }, {}].map((o) => run(go(src, o).code).c), [true, true, true, false]); });
  await test('transform.constModules', () => {
    const o = { transform: { constModules: { globals: { '@f': { A: 'true', N: '-1', S: "'x'" } } } } }, src = "import { A, N as n, S } from '@f';\nimport * as f from '@f';\nlet r; if (A) r = { S, n: 2 ** (n + 3), A: 1, t: f.S, s: ((A) => A)(5) };\nexport const all: typeof r = r;";
    const refused = (s) => { try { go(s, o); return null; } catch (e) { return /@f has no `B`/.test(e.message); } };
    return is(run(go(src, o).code).all, { S: 'x', n: 4, A: 1, t: 'x', s: 5 }) || is([/@f/.test(go(src, o).code), refused("import { B } from '@f'; B"), refused("import * as f from '@f'; f.B")], [false, true, true]);
  });
  await test('env.mode: core-js', () => {
    const dir = tmpdir('swc-corejs'), pkg = path.join(dir, 'node_modules/core-js-compat');
    try {
      fs.mkdirSync(pkg, { recursive: true });
      fs.writeFileSync(path.join(pkg, 'index.js'), "module.exports = (o) => ({ list: ['es.array.at', 'es.array.iterator', 'es.promise', 'es.promise.any', 'es.object.from-entries', 'es.string.at'].filter((x) => o.targets.chrome === '60' && o.version === '3.30') });");
      fs.writeFileSync(path.join(pkg, 'entries.json'), JSON.stringify({ 'core-js/stable': ['es.array.at', 'es.promise'], 'core-js/stable/instance/at': ['es.array.at', 'es.string.at'], 'core-js/stable/promise': ['es.promise', 'es.promise.any'], 'core-js/stable/promise/any': ['es.promise', 'es.promise.any'], 'core-js/stable/object/from-entries': ['es.object.from-entries'] }));
      const made = (src, more = {}, top = {}) => [...swc.transformSync(src, { filename: path.join(dir, 'a.ts'), cwd: dir, swcrc: false, env: { mode: 'usage', coreJs: '3.30', targets: 'chrome 60', ...more }, jsc: { parser: { syntax: 'typescript' } }, ...top }).code.matchAll(/(import|require\()\s*"core-js\/modules\/(.*?)\.js"/g)].map((m) => (m[1] === 'import' ? '' : 'r:') + m[2]).join(' ');
      return is([made('x.at(1)'), made("const { at } = x; Object.fromEntries(y)"), made('Promise.any(x)'), made('let p: Promise<1>; function f(Promise) { new Promise(); }'), made('async () => { for (const a of b); }'), made('x["at"]', { exclude: ['es.string.at'] }), made("import 'core-js/stable'; y()", { mode: 'entry' }), made('x.at(1)', {}, { isModule: false })],
        ['es.array.at es.string.at', 'es.array.at es.object.from-entries es.string.at', 'es.promise es.promise.any', '', 'es.array.iterator es.promise', 'es.array.at', 'es.array.at es.promise', 'r:es.array.at r:es.string.at']);
    } finally { fs.rmSync(dir, { recursive: true }); }
  });
  // ---- .d.ts files, against TypeScript's own
  const dts = (src) => JSON.parse(swc.transformSync(src, { filename: 'a.ts', swcrc: false, jsc: { target: 'es2022', parser: { syntax: 'typescript', decorators: true }, experimental: { emitIsolatedDts: true } } }).output).__swc_isolated_declarations__;
  const tsc5 = createRequire(path.join(ROOT, 'harness/package.json'))('ts5');
  const plainly = (code) => { const t = swc.parseSync(code, { syntax: 'typescript' }), v = (n) => { if (n.type === 'StringLiteral') delete n.raw; for (const k in n) if (n[k] && typeof n[k] === 'object') v(n[k]); }; v(t); return swc.printSync(t).code; };
  for (const [what, src] of [
    ['literals', "export const a = 1, b = 'x', c = `t`, d = -1, e = 1n, f = true, g = null; export let l1 = 1, l2 = 'x', l3 = `a${1}`, l4 = undefined, l5: string; export const t = [1, 'x', , { y: -1 }] as const, u = 1 as any as Foo, o = { a: 1, 'q-r': 'x', f(a: number): void {}, g: (x: number, y = 1): string => '', get h(): number { return 1 }, set i(v: string) {}, async j(this: X): Promise<1> { return 1 } };"],
    ['functions', "export function f(a = 1, b: string = 'x', c?: number, ...r: X[]): void {} export function g(b: string = 'x', c: number): void {} export function o(a: string): void; export function o(a: any) {} export const h = async <T,>(x: T): Promise<T> => x, one = () => ({ a: 1 }); export function* i({ a, b: { c } }: X, [q, , ...r]: Y): Generator<1> {} export function j() { foo(); return 1 }"],
    ['classes', "export abstract class A<T> extends B<T> implements C { private a = 1; private b(): void {} private get d() { return 1 } private set d(v) {} #e = 1; protected g = 'x'; static readonly i = 1; readonly k: number = 1; n!: string; static { foo(); } constructor(private p: number, public readonly q = 1, r?: string, protected s?: number) { super() } get t(): string { return '' } set t(v) {} static async *aa(): AsyncGenerator<1> {} accessor bb = 1; over(a: string): void; over(a: any) {} override cc(): void {} abstract x: string; [k: string]: any; ff = (a: number): void => {} } export class P { private constructor(a: X, private b: Y) {} } @dec export class D { @dec() x: string; @dec m(@p a: string): void {} }"],
    ['what is named stays', "function used(): Kept { return 1 } function unused(): Drop { return 1 } interface Kept { a: Also } type Also = typeof used2; const used2 = 1, used3 = 2; type Drop = 1; import { U1, U2 } from 'u'; import D, * as N from 'n'; import type { Q } from 'q'; import 'side'; import E = N.x; export type R = Kept | U1 | N.z;"],
    ['a type parameter is not the import', "import { T, U } from 't'; export class A<T> { a: T } export type F = <U>(u: U) => U;"],
    ['nothing exported', "import { U } from 'u'; const a = 1;"], ['a script', 'const a = 1; function f(): void {} class B {}'],
    ['export default 1', 'const _default = 1; export default [1] as const;'.slice(20)], ['export default function', 'export default function (a = 1): void {}'], ['export =', 'export = { a: 1 };'], ['export default name', "const q: string = ''; export default q;"],
    ['enums', "export enum E { A, B, C = 5, D, E = 'x', F = 1 << 2, G = A | F, J = E.B, 'q r' = 3, K = -1, L, N = ~1, O = 'a' + 'b', P = `${O}c` } export const enum CE { A = 1, B = A * 2 } declare enum DE { A } export { DE };"],
    ['namespaces', "export namespace N { export const a = 1; const b = 2; export function f(): X { return 1 } type X = 1; type Y = 2; export namespace M.P { export let z = 1 } } namespace Unused { export const a = 1 } namespace P { export const a = 1 } export type X = typeof P; declare global { interface Window { a: 1 } }"],
  ]) await test('emitIsolatedDts: ' + what, () => { const r = tsc5.transpileDeclaration(src, { fileName: 'a.ts', reportDiagnostics: true, compilerOptions: { isolatedDeclarations: true, declaration: true, target: 99, strict: true } }); return is([plainly(dts(src)), r.diagnostics.length], [plainly(r.outputText), 0]); });
  await test('emitIsolatedDts: comments', () => is(dts("/** a\n   * b */\nexport class C { /** x */ x = 1; /* no */ y = 2; }\n/** gone */ const z = 1;"), '/** a\n * b */\nexport declare class C {\n    /** x */\n    x: number;\n    y: number;\n}\n'));
  await test('emitIsolatedDts: what is refused', () => {
    const errors = (src) => { try { return dts(src); } catch (e) { return e.message.split('\n').map((l) => /^a\.ts:(\d+:\d+: TS\d+)/.exec(l)[1]); } };
    return is([errors('const hidden = foo();\nexport const a = foo(), b = [1];\nexport function f(a) {}'), errors('export class A { m() {} p; constructor(public x?: X) {} }'), errors('export function f(): void {} f.a = 1; export const { q } = r;')], [['2:18: TS9010', '2:29: TS9017', '3:19: TS9011', '3:17: TS9007'], ['1:18: TS9008', '1:25: TS9012', '1:40: TS9025'], ['1:54: TS9019', '1:30: TS9023']]);
  });
  // ---- SystemJS, with as much of a loader as that takes
  const systemjs = async (files, more = {}) => {
    const made = {}, order = [];
    const load = (name) => made[name] ??= (() => {
      const ns = {}, to = [], m = { ns, to };
      const out = (k, v) => { const all = typeof k === 'object' ? k : { [k]: v }; for (const x in all) ns[x] = all[x]; for (const f of to) f(ns); return typeof k === 'object' ? k : v; };
      vm.runInNewContext(swc.transformSync(files[name], { filename: name + '.ts', swcrc: false, module: { type: 'systemjs' }, jsc: { target: 'es2022', parser: ts, transform: { legacyDecorator: true } }, ...more }).code, { log: (x) => order.push(x), Promise, System: { register: (deps, f) => {
        const { setters, execute } = f(out, { import: async (x) => { const d = load(x); await d.run(); return d.ns; }, meta: { url: 'at:' + name } });
        const all = deps.map((x, i) => { const d = load(x); d.to.push(setters[i]); setters[i](d.ns); return d; });
        m.run = () => m.done ??= (async () => { for (const d of all) await d.run(); await execute(); })();
      } } });
      return m;
    })();
    const top = load('main');
    await top.run();
    return [JSON.parse(JSON.stringify(top.ns)), order];
  };
  const PARTS = {
    main: `import first, { count, more as add, type T } from 'a';\nimport * as all from 'a';\nexport * from 'b';\nexport { count as seen, default as again } from 'a';\nimport 'c';\nlog('main');\nadd();\nexport const [one, { two = 2, ...rest }] = [1, { x: 3 }] as any, live = count;\nexport let up = 1, post = up++, plus = up += 2; ({ up } = { up: up * 2 });\nvar é = 'é'; for (var i = 0, gone; i < 2; i++) { var inner = i }\nexport { inner, i as times, é as "a-b", hoisted as fn };\nfunction hoisted() { return up }\nexport let looped; for (looped of [1, 2]) log(looped)\nexport class K { static self = K.name } let L = K; (K as any) = null;\nexport enum E { A } export namespace N { export const v = hoisted() }\nexport const nested = (await import('b')).own, url = import.meta.url, self = this === undefined, sum = all.count + first(), l = L.self;\nexport default () => 1;`,
    a: `log('a'); export let count = 0; export function more() { count++ } export default function () { return 10 } export type T = 1;`,
    b: `log('b'); export const own = 'b', live = 'not this'; export default 1;`, c: `log('c')`,
  };
  const SYSTEM = [{ own: 'b', live: 1, seen: 1, one: 1, two: 2, rest: { x: 3 }, up: 8, post: 1, plus: 4, inner: 1, times: 2, 'a-b': 'é', looped: 2, K: null, E: { 0: 'A', A: 0 }, N: { v: 8 }, nested: 'b', url: 'at:main', self: true, sum: 11, l: 'K' }, ['a', 'b', 'c', 'main', 1, 2]];
  const sorted = ([o, order]) => [Object.entries(o).sort((a, b) => a[0] < b[0] ? -1 : 1), order];
  await test('SystemJS', async () => is(sorted(await systemjs(PARTS)), sorted(SYSTEM)));
  await test('SystemJS, minified', async () => is(sorted(await systemjs(PARTS, { minify: true, jsc: { target: 'es2022', parser: ts, minify: { compress: true, mangle: { keep_classnames: true } } } })), sorted(SYSTEM)));
  await test("SystemJS: source maps", () => {
    const src = 'import { a } from "x";\n\nexport function f(é: string) {\n  return a(é);\n}\nexport const b: number = f("1");';
    return is([false, true].map((minify) => { const r = swc.transformSync(src, { filename: 'a.ts', swcrc: false, minify, sourceMaps: true, module: { type: 'systemjs' }, jsc: { target: 'es2022', parser: ts } }), map = new SourceMap(JSON.parse(r.map)); return ['return', '"1"'].map((x) => { const at = r.code.indexOf(x), l = r.code.slice(0, at).split('\n').length - 1, e = map.findEntry(l, at - r.code.lastIndexOf('\n', at) - 1); return [e.originalLine, e.originalColumn]; }); }), [[[3, 2], [5, 27]], [[3, 2], [5, 25]]]);
  });
  // ---- the syntax tree, against SWC's own
  const real = createRequire(import.meta.url)('../harness/node_modules/@swc/core'), plain = (t) => JSON.stringify(t);
  const CODE = [
    ['typescript', `import a, { type b, c as d } from 'x' with { type: 'json' };\nexport abstract class A<T extends object = {}> extends B<T> implements C, D.E { @dec() private readonly x?: number = 1; static { y } constructor(public z: string) { super() } get [k](): T { return this.#p } #p; [i: string]: any; }\nenum E { A = 1, 'b' }\nnamespace N.M { export const x = <T,>(y: T): y is T & {} => y! as any }\ntype F = { readonly [K in keyof T as \`a\${K}\`]-?: T[K] extends infer U ? [a: U, b?: 1, ...c: U[]] : never };\ninterface I<in out T> { (a: 1): b; new (): c; m?(): void }\ndeclare global { let g: typeof import('y').z<1> }\nexport = N;`],
    ['ecmascript', `#!/usr/bin/env node\n'use strict';\nlabel: for (const [a, , { b = 1, ...c }] of d) if (a) continue label; else break;\nfor await (x of y);\nconst é = "é\\u{1F600}'", re = /[/]\\/a/gi, n = 0xff + 1_000 + 1e21 + 10n - -a, t = tag\`a\${b}c\`;\na?.b?.[c]?.(d).e; (a?.b).c; new (f())(); new a.b; (function () {})(); ({}).x; x = async (a, ...b) => ({ ...a, get b() { return 1 }, async *[c]() { yield* d } });\nswitch (a) { case 1: { b } default: c }\ntry { a } catch { b } finally { c }\ndo x++; while (y)\nif (a) { if (b) c } else d;\n<A.b c="d&amp;" {...e}>&nbsp;{f}{}<></></A.b>;`],
  ];
  for (const [syntax, src] of CODE) {
    const o = { syntax, jsx: true, decorators: true };
    await test('parse: ' + syntax, () => is(plain(swc.parseSync(src, o)), plain(real.parseSync(src, o))));
    await test('print: ' + syntax, () => is(swc.printSync(swc.parseSync(src, o)).code.replace('<T,>(', '<T>('), real.printSync(real.parseSync(src, o), {}).code));
    await test('print, short: ' + syntax, () => { const bare = (t) => plain(t).replace(/"(start|end|ctxt|bodyCtxt)":\d+|"raw":("(\\.|[^"\\])*"|null)/g, '').replace(/"arguments":null/g, '"arguments":[]'), t = swc.parseSync(src, o); return is(bare(swc.parseSync(swc.printSync(t, { minify: true }).code, o)), bare(t)); });
  }
  await test('print: parentheses where a changed tree needs them', () => {
    const e = (s) => swc.parseSync(s).body[0].expression, out = (expression) => swc.printSync({ type: 'Script', span: {}, body: [{ type: 'ExpressionStatement', span: {}, expression }], interpreter: null }).code.trim();
    const times = e('a * b'), arrow = e('a => b'), chain = e('a.b'), call = e('f()'), made = e('new C()');
    return is([out({ ...times, left: e('c + d') }), out({ ...times, right: e('c, d') }), out({ ...arrow, body: e('({})').expression }), out({ ...chain, object: e('x?.y') }), out({ ...chain, object: e('5') }), out({ ...call, callee: arrow }), out({ ...made, callee: call }), out({ ...e('a ?? b'), left: e('c || d') }), out({ ...e('a ** b'), left: e('-c') })],
      ['(c + d) * b;', 'a * (c, d);', '(a)=>({});', '(x?.y).b;', '5..b;', '((a)=>b)();', 'new (f())();', '(c || d) ?? b;', '(-c) ** b;']);
  });
  await test('a tree in place of the source, `plugin`, and their source maps', () => {
    const src = 'const gone = 1;\nexport function f(first: A) {\n  return first.there;\n}', o = { filename: 'a.ts', swcrc: false, sourceMaps: true, jsc: { target: 'es2022', parser: { syntax: 'typescript' } } };
    const a = swc.transformSync(src, { ...o, plugin: swc.plugins([(m) => ({ ...m, body: m.body.slice(1) }), (m) => m]) }), b = swc.transformSync(swc.parseSync(src, o.jsc.parser), o), p = swc.printSync(swc.parseSync(src, o.jsc.parser), { sourceMaps: true });
    const at = (r) => { const l = r.code.split('\n').findIndex((x) => x.includes('first.there')), m = JSON.parse(r.map), e = new SourceMap(m).findEntry(l, r.code.split('\n')[l].indexOf('first.')); return [e.originalLine, e.originalColumn, m.sourcesContent[0] === src]; };
    return is([at(a), at(b), at(p), /gone/.test(a.code), /gone/.test(b.code), /: A/.test(b.code)], [[2, 9, true], [2, 9, true], [2, 9, true], false, true, false]);
  });
  // ---- ES5
  const acorn = createRequire(import.meta.url)('../harness/node_modules/acorn'), five = (code, sourceType = 'script') => { acorn.parse(code, { ecmaVersion: 5, sourceType, allowReturnOutsideFunction: true }); return code; };
  const outOf = async (code) => { const c = vm.createContext({}); vm.runInContext('var out;' + code, c); await new Promise(setImmediate); return JSON.stringify(c.out); };
  await test('ES5 does the same', async () => {
    const bad = [];
    for (const s of CASES) {
      const src = `(function () {${s}\n})()`, want = await outOf(src);
      for (const minify of [false, true]) {
        let got;
        try { got = await outOf(five(swc.transformSync(src, { filename: 'a.js', swcrc: false, isModule: false, minify, jsc: { target: 'es5', minify: { compress: minify, mangle: minify, keep_fnames: true } } }).code)); } catch (e) { got = String(e); }
        if (got !== want) bad.push(`${s.slice(0, 80)}${minify ? ' (minified)' : ''}: ${got}, not ${want}`);
      }
    }
    return bad.join('\n');
  });
  await test('ES5: when, in modules, source maps', () => {
    const src = "import a, { b } from 'x';\nexport class C {}\nexport const f = (q = a) => {\n  return b(q);\n};", code = (more, jsc = {}) => swc.transformSync(src, { filename: 'a.js', swcrc: false, ...more, jsc }).code;
    const plain = (c) => c.replace(/^(im|ex)port (default )?/gm, '').replace(/^(\w|\{).*from .*$/gm, '').replace(/export\s*\{.*?\};?/g, '');
    for (const c of [code({}), code({ env: { targets: { ie: '11' } } }), code({ env: { targets: 'chrome 40' } }), code({ env: { targets: 'chrome 100', forceAllTransforms: true } }), code({}, { target: 'es3' })]) five(plain(c));
    for (const type of ['commonjs', 'umd', 'amd', 'systemjs']) for (const minify of [false, true]) five(code({ module: { type }, minify }, minify ? { minify: { compress: true, mangle: true } } : {}));
    const used = run(code({ module: { type: 'commonjs' } }), { x: { default: 2, b: (x) => x * 2, __esModule: true } });
    const at = [false, true].map((minify) => { const r = swc.transformSync(src, { filename: 'a.js', swcrc: false, minify, sourceMaps: true, jsc: { minify: { compress: minify, mangle: minify } } }), i = r.code.lastIndexOf('return'), l = r.code.slice(0, i).split('\n'), e = new SourceMap(JSON.parse(r.map)).findEntry(l.length - 1, l[l.length - 1].length); return [e.originalLine, e.originalColumn]; });
    return is([used.f(), used.f(3), used.C.name, ...at, /=>/.test(code({ env: { targets: 'chrome 100' } }))], [4, 6, 'C', [3, 2], [3, 2], true]);
  });
  await test('tightly written source, where what stands there gets another beginning', () => {
    const bad = [], all = ['{...z}', '[a]**b', '(a)**b', '"x"**2', '<any>x', '{...z}.c', '+a**1', '(a as any)?.b', '(<any>a)?.b', '<b/>', '<></>'], after = { return: (e) => `function f(){${e}}`, typeof: (e) => e, throw: (e) => e, case: (e) => `switch(q){${e}:}`, in: (e) => `q=y ${e}`, of: (e) => `for(k ${e});`, yield: (e) => `function*f(){${e}}`, await: (e) => `async function f(){${e}}`, default: (e) => `export ${e}` };
    const pairs = all.flatMap((x) => Object.entries(after).map(([w, f]) => [f(w + x), f(`${w} ${x}`), x]));
    pairs.push(...[['let{a,...b}=c;', 'let {a,...b}=c;'], ['const{...b}=c,{...d}=b;', 'const {...b}=c,{...d}=b;'], ['for(let{...a}of b)a;', 'for(let {...a} of b)a;'], ['for({...a}of b)a;', 'for({...a} of b)a;'], ['async function*f(){}', 'async function* f(){}'], ['let y=x!in z', 'let y=x! in z'], ['export@dec class A{}', 'export @dec class A{}'], ['export const{a,...b}=c', 'export const {a,...b}=c']]);
    for (const target of ['es2015', 'es2017', 'es2022']) for (const [tight, loose, x] of pairs) {
      const [a, b] = [tight, loose].map((s) => { const c = go(s, { target, parser: { ...ts, tsx: x === '<b/>' || x === '<></>' }, transform: { legacyDecorator: true } }, { module: { type: 'es6' }, filename: x === '<b/>' || x === '<></>' ? 'a.tsx' : 'a.ts' }).code; return JSON.stringify(swc.parseSync(c), (k, v) => k === 'raw' || typeof v === 'number' && /^(start|end|ctxt)$/.test(k) ? undefined : v); });
      if (a !== b) bad.push(`${tight} (${target})`);
    }
    return bad.join(', ');
  });
  await test('fields and static super below ES2022', () => {
    const src = 'class B { constructor(x) { this.x = x; } } class C extends B { y = this.x + 1; #z = 2; constructor(a) { if (a) super(a); else super(5); } z() { return this.#z; } } class D extends B { z = this.x; constructor(public q = 3) { super(1), this.w = this.z; } } const E = class { static f = () => super.toString === Function.prototype.toString; }; export const out = [new C(2).y, new C(0).y, new C(1).z(), new D().w, new D().q, E.f()];';
    return is(['es2015', 'es2020', 'es2021', 'es2022'].map((target) => vm.runInNewContext(`var exports = {}; ${go(src, { target }).code}; Array.from(exports.out)`)).map((x) => [...x]), Array(4).fill([3, 6, 2, 1, 3, true]));
  });
  await test('print: a backslash before u00e9, and characters past U+FFFF', () => { const s = String.raw`x = '\u{1F600}\\u00e9\\\\u00e9\\\u00e9'`, c = swc.printSync(swc.parseSync(s)).code, t = swc.transformSync(s, { swcrc: false, isModule: false, jsc: { target: 'es5' } }).code; const v = (k) => vm.runInNewContext(k); return is([v(c), v(t)], [v(s), v(s)]); });
  await test('refuses the rest', async () => { const said = []; for (const k of ['bundle', 'experimental_analyze']) await swc[k]('a').catch((e) => said.push(e.message.includes('not supported'))); return is(said, [true, true]); });
  return res;
}
